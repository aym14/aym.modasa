
/* =====================================================================
   AYM PartyOnboard v1 — પાર્ટી રજિસ્ટ્રેશન + ઇમેલ OTP + પાસવર્ડ + રીસેટ
   ---------------------------------------------------------------------
 ફ્લો:
     1) એડમિને ઉમેરેલો મોબાઇલ નાખો → પાર્ટી મળે
     2) વિગત ફોર્મ — ઇમેલ આઇડી ફરજિયાત
      3) એ ઇમેલ પર 8 અંકનો OTP → વેરિફાય
     4) પાર્ટી પોતાનો પાસવર્ડ સેટ કરે → એકાઉન્ટ બને
     5) લોગિન: પાસવર્ડ થી કે ઇમેલ-OTP થી
     6) પાસવર્ડ ભૂલી જાય → મોબાઇલ/ઇમેલ + ઇમેલ OTP → નવો પાસવર્ડ
ઇમેલ વેરિફિકેશન માટે Supabase Auth જરૂરી છે; ગોઠવણી ન હોય તો કોડ મોકલાશે નહીં.
   ===================================================================== */
(function () {
  'use strict';
  if (window.AYMPO) return;

  /* ---------- globals (એપના let સ્કોપમાં પણ) ---------- */
  /* એપની મુખ્ય સ્ક્રિપ્ટ પરથી આવતું સ્પષ્ટ bridge (window.LedgerRuntime).
     આ બ્લોક પોતાના <script> માં ચાલે છે, એટલે એ સ્ક્રિપ્ટના `let` સીધા દેખાતા નથી.
     પહેલાં એ કામ eval કરતું હતું — એ CSP સાથે મેળ ખાતું નહોતું, અને ખોટું નામ
     આપો તો ફંક્શન પણ ચૂપચાપ બદલાઈ જતું. હવે નામની યાદી bridge માં જ છે. */
  var RT = window.LedgerRuntime || { read: function (n, d) { return d; }, write: function () { return false; } };
  function G(n, d) { return RT.read(n, d); }
  function SET(n, v) { return RT.write(n, v); }
  function call(n, a, b, c) { try { var f = G(n); if (typeof f === 'function') return f(a, b, c); } catch (e) {} }
  function q(s, r) { try { return (r || document).querySelector(s); } catch (e) { return null; } }
  function qa(s, r) { try { return Array.prototype.slice.call((r || document).querySelectorAll(s)); } catch (e) { return []; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function toast(m) { try { var f = G('showToast'); if (typeof f === 'function') return f(m); } catch (e) {} }
  function P() { var a = G('parties', []); return Array.isArray(a) ? a : []; }
  function U() { var a = G('users', []); return Array.isArray(a) ? a : []; }
  function persist() { call('persistAll'); }
  function nMob(v) {
    try { var f = G('normalizeMobile'); if (typeof f === 'function') { var m = f(v); if (m) return m; } } catch (e) {}
    var d = String(v || '').replace(/\D/g, ''); return d ? '+91' + d.slice(-10) : '';
  }
  function nMail(v) { return String(v || '').trim().toLowerCase(); }
  function isEmail(v) { return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(v || '').trim()); }
  function uid() {
    var existing = call('uid');
    if (existing) return existing;
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      var b = new Uint8Array(6); crypto.getRandomValues(b);
      return 'po' + Date.now().toString(36) + Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    }
    return 'po' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function hashPw(pw) {
    var f = G('aymMakeHash');
    if (typeof f !== 'function') throw new Error('Password hashing helper is unavailable.');
    return f(pw);
  }
  function partyByMobile(m) { m = nMob(m); return P().filter(function (p) { return nMob(p.mobile) === m; })[0] || null; }
  function partyById(id) { return P().filter(function (p) { return p.id === id; })[0] || null; }
  function userOfParty(pid) { return U().filter(function (u) { return u && u.partyId === pid && u.role === 'party'; })[0] || null; }
  /* A Party who registered on their own phone has a server login but no
     local users entry on the Admin device. Display helpers ask this instead
     of treating "no local user" as "no login". It never creates a user. */
  function serverLoginOf(p) {
    if (!p) return false;
    if (p.registeredAt) return true;
    try {
      var m = window.__aymPartyLoginStatus;
      var hit = m && m[String(p.id || '')];
      return !!(hit && hit.has_login !== false);
    } catch (e) { return false; }
  }
  function userByEmail(em) { em = nMail(em); return U().filter(function (u) { return u && nMail(u.email) === em; })[0] || null; }
  function userByMobile(m) {
    m = nMob(m);
    return U().filter(function (u) { return u && nMob(u.mobile || u.username) === m; })[0] || null;
  }

  /* ---------- ઇમેલ કોન્ફિગ (Supabase) ---------- */
  var CFG_KEY = 'aym_sb_cfg_v1';
  function cfg() {
    var saved = {}, cloud = {}, license = {};
    try { saved = JSON.parse(localStorage.getItem(CFG_KEY) || '{}') || {}; } catch (e) {}
    try { cloud = JSON.parse(localStorage.getItem('fm_cloud_config_v1') || '{}') || {}; } catch (e) {}
    try { license = JSON.parse(localStorage.getItem('aym_license_config_v1') || '{}') || {}; } catch (e) {}
    function migrateProjectValues(obj, urlField, keyField) {
      var changed = false;
      if (obj && obj[urlField] === 'https://hdwzjmguxvdwukvyngfo.supabase.co') { obj[urlField] = 'https://ixpigzyecddpzxkedlso.supabase.co'; obj[keyField] = 'sb_publishable_dsiepRZjyOJDzHiHRqip1A_FDEJqyfS'; changed = true; }
      if (obj && obj[urlField] === 'https://sgyhltlhnpalnxogshhm.supabase.co') { obj[urlField] = 'https://ixpigzyecddpzxkedlso.supabase.co'; changed = true; }
      if (obj && obj[keyField] === 'sb_publishable_SeRkIoF1PDDBZaeYs-eFnQ_NkyFiP1e') { obj[keyField] = 'sb_publishable_dsiepRZjyOJDzHiHRqip1A_FDEJqyfS'; changed = true; }
      return changed;
    }
    try { if (migrateProjectValues(saved, 'url', 'key')) localStorage.setItem(CFG_KEY, JSON.stringify(saved)); } catch (e) {}
    try { if (migrateProjectValues(cloud, 'supabaseUrl', 'supabaseAnonKey')) localStorage.setItem('fm_cloud_config_v1', JSON.stringify(cloud)); } catch (e) {}
    try { if (migrateProjectValues(license, 'supabaseUrl', 'publishableKey')) localStorage.setItem('aym_license_config_v1', JSON.stringify(license)); } catch (e) {}
    var url = license.supabaseUrl || cloud.supabaseUrl || saved.url || 'https://ixpigzyecddpzxkedlso.supabase.co';
    var key = license.publishableKey || cloud.supabaseAnonKey || saved.key || 'sb_publishable_dsiepRZjyOJDzHiHRqip1A_FDEJqyfS';
    return { url: String(url).trim().replace(/\/+$/, ''), key: String(key).trim() };
  }
  function live() { var c = cfg(); return !!(c.url && c.key); }

  /* Native Supabase Phone Auth: OTPs are generated and verified by Supabase,
     never generated in this browser. A phone must match a local Party record. */
  var PHONE_AUTH_KEY = 'aym_phone_auth_v1';
  function phoneAuthPeek(){
    var value=null,raw=null;
    try{raw=sessionStorage.getItem(PHONE_AUTH_KEY);value=raw===null?null:JSON.parse(raw);}catch(e){return null;}
    if(value)return value;
    try{raw=localStorage.getItem(PHONE_AUTH_KEY);value=raw===null?null:JSON.parse(raw);}catch(e){return null;}
    return value;
  }
  function phoneAuthRead(){
    var value=null,tabRaw=null,localRaw=null;
    try{tabRaw=sessionStorage.getItem(PHONE_AUTH_KEY);localRaw=localStorage.getItem(PHONE_AUTH_KEY);}catch(e){return null;}
    try{value=tabRaw===null?null:JSON.parse(tabRaw);}catch(e){return null;}
    if(value){
      try{localStorage.removeItem(PHONE_AUTH_KEY);if(localStorage.getItem(PHONE_AUTH_KEY)!==null)return null;}catch(e){return null;}
      return value;
    }
    /* JSON "null" is not a tab session; it must not hide a legacy value. */
    try{value=localRaw===null?null:JSON.parse(localRaw);}catch(e){return null;}
    if(!value)return null;
    try{
      var serialized=JSON.stringify(value);
      sessionStorage.setItem(PHONE_AUTH_KEY,serialized);localStorage.removeItem(PHONE_AUTH_KEY);
      if(sessionStorage.getItem(PHONE_AUTH_KEY)!==serialized||localStorage.getItem(PHONE_AUTH_KEY)!==null)return null;
    }catch(e){return null;}
    return value;
  }
  function phoneAuthWrite(value){
    var serialized;try{serialized=JSON.stringify(value);sessionStorage.setItem(PHONE_AUTH_KEY,serialized);if(sessionStorage.getItem(PHONE_AUTH_KEY)!==serialized)return false;localStorage.removeItem(PHONE_AUTH_KEY);if(localStorage.getItem(PHONE_AUTH_KEY)!==null)return false;return true;}catch(e){return false;}
  }
  function phoneAuthRemove(){var ok=true;try{sessionStorage.removeItem(PHONE_AUTH_KEY);if(sessionStorage.getItem(PHONE_AUTH_KEY)!==null)ok=false;}catch(e){ok=false;}try{localStorage.removeItem(PHONE_AUTH_KEY);if(localStorage.getItem(PHONE_AUTH_KEY)!==null)ok=false;}catch(e){ok=false;}return ok;}
  window.aymPhoneAuthPeek=phoneAuthPeek;window.aymPhoneAuthRead=phoneAuthRead;window.aymPhoneAuthRemove=phoneAuthRemove;
  function loginLang() {
    try { var v = localStorage.getItem('aym_lang_v1') || 'en'; return v === 'gu' || v === 'hi' ? v : 'en'; }
    catch (e) { return 'en'; }
  }
  function loginText(en, gu, hi) { var l = loginLang(); return l === 'gu' ? gu : (l === 'hi' ? hi : en); }
  function phoneAuthMessage(e) {
    var m = String(e && e.message || '');
    if (/failed to fetch|network|load failed/i.test(m)) return loginText('Could not reach Supabase. Check your internet connection.', 'Supabase સુધી પહોંચી શકાયું નથી. ઇન્ટરનેટ તપાસો.', 'Supabase तक नहीं पहुँच पाए। इंटरनेट जाँचें।');
    if (/provider.*disabled|phone.*disabled|email.*disabled|sms.*provider|sms provider/i.test(m)) return loginText('Phone or Email OTP is not enabled in Supabase Auth.', 'Supabase Authમાં Phone અથવા Email OTP સક્રિય નથી.', 'Supabase Auth में Phone या Email OTP चालू नहीं है।');
    if (/rate limit|too many|429/i.test(m)) return loginText('Too many attempts. Wait a little and try again.', 'ઘણા પ્રયાસ થયા. થોડી વાર પછી ફરી પ્રયાસ કરો.', 'बहुत प्रयास हुए। थोड़ी देर बाद फिर कोशिश करें।');
    if (/invalid|expired|token/i.test(m)) return loginText('The code is incorrect or expired. Request a new code.', 'કોડ ખોટો છે અથવા સમય પૂરો થયો છે. નવો કોડ મંગાવો.', 'कोड गलत है या समय समाप्त हुआ। नया कोड मँगाएँ।');
    return m || loginText('Could not complete phone sign-in.', 'મોબાઇલથી લોગિન થઈ શક્યું નહીં.', 'मोबाइल से साइन-in पूरा नहीं हुआ।');
  }
  async function phoneAuthConfig() {
    var bundled = {};
    try { var r = await fetch('./licensing-config.json', { cache: 'no-store' }); if (r.ok) bundled = await r.json(); } catch (e) {}
    var saved = {}, legacy = cfg();
    try { saved = JSON.parse(localStorage.getItem('aym_license_config_v1') || '{}') || {}; } catch (e) {}
    var url = String(saved.supabaseUrl || bundled.supabaseUrl || legacy.url || 'https://ixpigzyecddpzxkedlso.supabase.co').trim().replace(/\/+$/, '');
    var key = String(saved.publishableKey || bundled.publishableKey || legacy.key || legacy.supabaseAnonKey || 'sb_publishable_dsiepRZjyOJDzHiHRqip1A_FDEJqyfS').trim();
    if (!/^https:\/\//i.test(url) || !key) throw new Error(loginText('Supabase URL and publishable key are missing. Configure licensing-config.json first.', 'Supabase URL અને publishable key મળ્યાં નથી. પહેલાં licensing-config.json ગોઠવો.', 'Supabase URL और publishable key नहीं मिले। पहले licensing-config.json कॉन्फ़िगर करें।'));
    return { url: url, key: key };
  }
  async function phoneAuthRequest(config, path, payload) {
    var response = await fetch(config.url + '/auth/v1/' + path, {
      method: 'POST', headers: { apikey: config.key, Authorization: 'Bearer ' + config.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    });
    var data = null; try { data = await response.json(); } catch (e) {}
    if (!response.ok) {
      var message = data && (data.msg || data.error_description || data.error || data.message) || ('HTTP ' + response.status);
      var error = new Error(message); error.status = response.status; throw error;
    }
    return data || {};
  }
  function phoneCandidates(mobile) {
    var out = [], seen = {};
    U().forEach(function (u) {
      if (!u || u.role === 'admin' || !u.partyId || nMob(u.mobile || u.username) !== mobile) return;
      var key = 'u:' + u.id; if (!seen[key]) { seen[key] = 1; out.push({ user: u, party: partyById(u.partyId) }); }
    });
    P().forEach(function (p) {
      if (!p || nMob(p.mobile) !== mobile) return;
      var linked = U().filter(function (u) { return u && u.role !== 'admin' && u.partyId === p.id; })[0] || null;
      var key = linked ? 'u:' + linked.id : 'p:' + p.id;
      if (!seen[key]) { seen[key] = 1; out.push({ user: linked, party: p }); }
    });
    return out;
  }
  function savePhoneAuthSession(asParty) {
    var a = S.phoneAuth, c = S.phoneAuthConfig;
    if (!a || !a.access_token || !a.refresh_token || !c) return false;
    /* `portal` decides whether the Party half of the app may restore this session, so the flow
       that is signing in states it — a page-global left over from an earlier adoption used to
       make an Admin session look like a Party one (and the reverse lost a Party session). */
    var isPartyDoor = asParty === true || asParty === false ? asParty === true : !!window.aymPartyReadOnlyCloud;
    var saved={access_token: a.access_token, refresh_token: a.refresh_token,
      expires_at: Number(a.expires_at)||Date.now() + Number(a.expires_in || 3600) * 1000,
      user_id: a.user && a.user.id || '', phone: S.mobile, email:S.email, portal:isPartyDoor, supabaseUrl: c.url, publishableKey: c.key};
    if(a.authMode)saved.authMode=a.authMode;
    return phoneAuthWrite(saved);
  }
  function signOutPhone() {
    var saved = null;
    try { saved = phoneAuthRead(); phoneAuthRemove(); } catch (e) {}
    if (!saved || !saved.supabaseUrl || !saved.publishableKey) return;
    var config = { url: saved.supabaseUrl, key: saved.publishableKey };
    var endSession = async function () {
      var access = saved.access_token || '';
      if (saved.refresh_token && (!saved.expires_at || saved.expires_at <= Date.now() + 15000)) {
        try {
          var refreshed = await phoneAuthRequest(config, 'token?grant_type=refresh_token', { refresh_token: saved.refresh_token });
          access = refreshed.access_token || access;
        } catch (e) {}
      }
      if (access) await fetch(config.url + '/auth/v1/logout', { method: 'POST', headers: { apikey: config.key, Authorization: 'Bearer ' + access } });
    };
    endSession().catch(function () {});
  }

  /* ---------- SMS કોન્ફિગ (Fast2SMS / MSG91 / કસ્ટમ વેબહૂક) ---------- */
  var SMS_KEY = 'aym_sms_cfg_v1';
  function smsCfg() {
    try {
      var raw = (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(SMS_KEY) : null);
      if (raw) return JSON.parse(raw) || {};
      var legacy = localStorage.getItem(SMS_KEY);
      if (legacy) {
        var parsed = JSON.parse(legacy) || {};
        try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(SMS_KEY, legacy); localStorage.removeItem(SMS_KEY); } catch (_) {}
        return parsed;
      }
      return {};
    } catch (e) { return {}; }
  }
  function smsLive() { var c = smsCfg(); return !!((c.key && c.provider) || c.url); }
  function saveSmsCfg(o) {
    try {
      var data = JSON.stringify(o || {});
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(SMS_KEY, data);
      localStorage.removeItem(SMS_KEY);
    } catch (e) {}
  }
  function maskMob(m) { m = String(m || '').replace(/\D/g, ''); return m ? '••••' + m.slice(-4) : ''; }
  function maskEmail(value) {
    var parts = nMail(value).split('@');
    if (parts.length !== 2) return '';
    return (parts[0].slice(0, 1) || '*') + '•••@' + parts[1];
  }
  function partyCandidateEmail(candidate) {
    return nMail(candidate && candidate.user && candidate.user.email || candidate && candidate.party && candidate.party.email || '');
  }

  async function sendSmsTo(mobile, code) {
    var c = smsCfg();
    var num = String(mobile || '').replace(/\D/g, '').slice(-10);
    if (!num) return { ok: false, msg: 'મોબાઇલ નંબર નથી' };
    if (!smsLive()) return { ok: false, msg: 'SMS ગેટવે સેટ નથી. પહેલાં કાર્યરત ગેટવે ગોઠવો.' };
    var msg = 'AYM Smart Ledger — તમારો વેરિફિકેશન કોડ: ' + code + ' (10 મિનિટ માન્ય). કોઈને ન કહો.';
    var timeoutOpt = (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') ? AbortSignal.timeout(10000) : undefined;
    try {
      if (c.provider === 'custom') {
        var gateway;
        try { gateway = new URL(String(c.url || '')); }
        catch (_) { return { ok: false, msg: 'કસ્ટમ SMS ગેટવે માટે માન્ય HTTPS URL જરૂરી છે.' }; }
        var host = String(gateway.hostname || '').toLowerCase();
        var isPrivate = host === 'localhost' || host === '127.0.0.1' || host === '::1' || /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
        if (gateway.protocol !== 'https:' || !host || isPrivate || gateway.username || gateway.password) {
          return { ok: false, msg: 'કસ્ટમ SMS ગેટવે માટે માન્ય HTTPS URL જરૂરી છે.' };
        }
        var r = await fetch(gateway.href, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mobile: num, code: code, message: msg, sender: c.sender || '' }),
          redirect: 'error',
          signal: timeoutOpt
        });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return { ok: true };
      }
      if (c.provider === 'msg91') {
        var r2 = await fetch('https://control.msg91.com/api/v5/flow/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', authkey: c.key },
          body: JSON.stringify({ template_id: c.template || '', sender: c.sender || '', recipients: [{ mobiles: '91' + num, CODE: code }] }),
          signal: timeoutOpt
        });
        if (!r2.ok) throw new Error('HTTP ' + r2.status);
        return { ok: true };
      }
      /* ડિફોલ્ટ: Fast2SMS */
      var r3 = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: { authorization: c.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ route: 'q', message: msg, language: 'unicode', flash: 0, numbers: num }),
        signal: timeoutOpt
      });
      var d = null; try { d = await r3.json(); } catch (e) {}
      if (!r3.ok || (d && d.return === false)) throw new Error((d && d.message) || ('HTTP ' + r3.status));
      return { ok: true };
    } catch (e) {
      return { ok: false, msg: String(e && e.message || e) };
    }
  }

  /* ---------- OTP સ્ટેટ ---------- */
  var S = {
    step: '',            // register | otp | password | done | loginOtp | resetOtp | resetPw
    mode: 'register',    // register | login | reset
    mobile: '', email: '', partyId: '', partyName: '', userId: '',
    name: '', father: '', address: '', occupation: '',
    otp: '', expireAt: 0, resendAt: 0, tries: 0, timer: null, cbNext: null,
    channel: 'email',    // email | sms | supabase_sms
    phoneCandidates: [], phoneAuth: null, phoneAuthConfig: null, phoneSelectedCandidate: null, emailAuth: null,
    newEmail: '',        // ઇમેલ બદલવાનો ફ્લો
    backTo: ''           // ક્યાંથી આવ્યા
  };

  /* =====================================================================
     UI shell
     ===================================================================== */
  function ensureShell() {
    var ov = q('#aympoOverlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'aympoOverlay';
    ov.className = 'aympo-overlay';
    ov.innerHTML = '<div class="aympo-card" role="dialog" aria-modal="true" aria-label="પાર્ટી રજિસ્ટ્રેશન">' +
      '<div class="aympo-head">' +
        '<div class="aympo-brand"><span class="aympo-mark"><i class="fas fa-id-card"></i></span>' +
        '<div><b id="aympoTitle">પાર્ટી રજિસ્ટ્રેશન</b><small id="aympoSub">એડમિને ઉમેરેલા નંબરથી શરૂ કરો</small></div></div>' +
        '<button type="button" class="aympo-x" id="aympoClose" aria-label="બંધ કરો">&times;</button>' +
      '</div>' +
      '<div class="aympo-steps" id="aympoSteps"></div>' +
      '<div class="aympo-body" id="aympoBody"></div>' +
      '</div>';
    document.body.appendChild(ov);
    q('#aympoClose', ov).addEventListener('click', close);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && q('#aympoOverlay')) close(); });
    return ov;
  }
  function open(htmlTitle, sub) {
    var ov = ensureShell();
    ov.classList.add('on');
    q('#aympoTitle').textContent = htmlTitle || 'પાર્ટી રજિસ્ટ્રેશન';
    q('#aympoSub').textContent = sub || '';
    document.body.classList.add('aym-scroll-locked');
    return q('#aympoBody');
  }
  function close() {
    var handoffCancel=S.handoffCancel;S.handoffCancel=null;
    var ov = q('#aympoOverlay');
    if (ov) ov.classList.remove('on');
    clearInterval(S.timer);
    document.body.classList.remove('aym-scroll-locked');
    /* Closing a multi-ledger chooser cancels its pending transaction. The
       successful commit clears this callback before calling close(). */
    if(handoffCancel){try{handoffCancel();}catch(_){}}
  }
  function body() { return q('#aympoBody'); }
  function setSteps(list, activeIdx) {
    var el = q('#aympoSteps');
    if (!el) return;
    el.innerHTML = list.map(function (t, i) {
      return '<span class="aympo-step' + (i === activeIdx ? ' on' : '') + (i < activeIdx ? ' done' : '') + '">' +
        '<i>' + (i < activeIdx ? '✓' : (i + 1)) + '</i>' + esc(t) + '</span>';
    }).join('<span class="aympo-stepbar"></span>');
  }
  function err(msg) {
    var el = q('#aympoErr');
    if (!el) return;
    el.replaceChildren();
    if (!msg) { el.className = 'aympo-err'; return; }
    el.className = 'aympo-err on';
    var icon = document.createElement('i');
    icon.className = 'fas fa-circle-exclamation';
    icon.setAttribute('aria-hidden', 'true');
    var text = document.createElement('span');
    var value = String(msg);
    text.textContent = typeof window.aymTranslate === 'function' ? window.aymTranslate(value) : value;
    el.appendChild(icon);
    el.appendChild(text);
  }
  function ok(msg) {
    var el = q('#aympoErr');
    if (!el) return;
    el.className = 'aympo-ok on';
    el.replaceChildren();
    var icon = document.createElement('i');
    icon.className = 'fas fa-circle-check';
    icon.setAttribute('aria-hidden', 'true');
    var text = document.createElement('span');
    var value = String(msg);
    text.textContent = typeof window.aymTranslate === 'function' ? window.aymTranslate(value) : value;
    el.appendChild(icon);
    el.appendChild(text);
  }
  function btnBusy(b, on, label) {
    if (!b) return;
    if (on) { b._h = b.innerHTML; b.disabled = true; b.innerHTML = '<span class="aympo-spin"></span>' + (label || 'રાહ જુઓ…'); }
    else { b.disabled = false; if (b._h) b.innerHTML = b._h; }
  }
  /* A birth date that is empty, in the future, or before 1900 is a typo: the
     form says so in Gujarati rather than letting the server refuse in English. */
  function validBirth(value){
    var v=String(value||'').trim();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
    var d=new Date(v+'T00:00:00');
    if(isNaN(d.getTime()))return false;
    var today=new Date();today.setHours(0,0,0,0);
    return d<=today && d>=new Date('1900-01-01T00:00:00');
  }
  function field(label, id, attrs) {
    return '<div class="aympo-field"><label for="' + id + '">' + label + '</label>' +
      '<input id="' + id + '" ' + (attrs || '') + '></div>';
  }

  /* =====================================================================
     1) મોબાઇલ ચકાસો
     ===================================================================== */
  function stepMobile(prefill) {
    S.mode = 'register'; S.channel = 'email'; S.otp = ''; S.registrationInvite='';
    setSteps(['મોબાઇલ', 'વિગત + ઇમેલ', 'OTP', 'ખાતું'], 0);
    var b = open('પાર્ટી રજિસ્ટ્રેશન', 'એડમિને ઉમેરેલો નંબર નાખો');
    b.innerHTML =
      '<p class="aympo-lead">એડમિને તમારો મોબાઇલ નંબર સભ્ય યાદીમાં ઉમેર્યો હશે. એ જ નંબર નાખો — પછી ઇમેલ વેરિફાય કરીને તમારો પાસવર્ડ સેટ કરશો.</p>' +
      field('મોબાઇલ નંબર', 'aympoMobile', 'type="tel" inputmode="numeric" autocomplete="tel" placeholder="10 અંકનો નંબર" value="' + esc(prefill || '') + '"') +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoGo">આગળ વધો <i class="fas fa-arrow-right"></i></button>' +
      '<div class="aympo-foot"><a data-go="login">પહેલેથી એકાઉન્ટ છે? લોગિન કરો</a></div>';
    var inp = q('#aympoMobile');
    inp.addEventListener('input', function () { this.value = this.value.replace(/[^\d+\s-]/g, ''); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') q('#aympoGo').click(); });
    q('#aympoGo').addEventListener('click', function () { checkMobile(this); });
    q('[data-go="login"]', b).addEventListener('click', function () { close(); stepPhoneLogin(S.mobile.replace('+91', '')); });
    if (prefill) setTimeout(function () { inp.focus(); }, 120); else setTimeout(function () { inp.focus(); }, 200);
  }

  function startPartyRegistration(){
    var params=new URLSearchParams(location.search),invite=params.get('party_invite')||'';
    if(!invite){stepMobile();return;}
    S.registrationInvite=invite;
    params.delete('party_invite');var clean=location.pathname+(params.toString()?'?'+params.toString():'')+location.hash;
    history.replaceState(null,'',clean);
    stepInviteRegistration();
  }
  function stepInviteRegistration(){
    S.mode='register';S.channel='email';S.otp='';S.partyId='';S.emailAuth=null;S.tries=0;S.userId='';
    setSteps(['વિગતો','ઈમેલ OTP','પાસવર્ડ'],0);
    var b=open('નવું Party રજિસ્ટ્રેશન','ઈમેલ ચકાસ્યા પછી વિગતો Admin ledgerમાં આપમેળે સેવ થશે');
    b.innerHTML=field('પૂરું નામ <em>*</em>','aympoName','type="text" autocomplete="name" maxlength="160" placeholder="પાર્ટીનું પૂરું નામ"')+
      field('મોબાઇલ નંબર <em>*</em>','aympoMobile','type="tel" inputmode="numeric" autocomplete="tel" maxlength="14" placeholder="10 અંકનો મોબાઇલ"')+
      field('પિતાનું નામ <em>*</em>','aympoFather','type="text" maxlength="160" placeholder="પિતાનું પૂરું નામ"')+
      field('જન્મ તારીખ <em>*</em>','aympoBirth','type="date" min="1900-01-01" max="' + new Date().toISOString().slice(0,10) + '" autocomplete="bday"')+
      field('સરનામું <em>*</em>','aympoAddress','type="text" maxlength="300" placeholder="ગામ / શેરી / વિસ્તાર"')+
      field('વ્યવસાય','aympoOcc','type="text" maxlength="120" placeholder="વ્યવસાય (વૈકલ્પિક)"')+
      field('ઈમેલ આઈડી <em>*</em>','aympoEmail','type="email" inputmode="email" autocomplete="email" maxlength="254" placeholder="name@example.com"')+
      '<p class="aympo-note">ઈમેલ OTPથી ચકાસ્યા પછી તમારો Party પાસવર્ડ બનાવશો. આ વિગતો સીધી આમંત્રિત Admin ledgerમાં સેવ થશે.</p><div class="aympo-err" id="aympoErr"></div><button type="button" class="aympo-btn" id="aympoInviteSend">ઈમેલ OTP મોકલો</button>';
    q('#aympoInviteSend').onclick=function(){submitInviteRegistration(this);};
    setTimeout(function(){q('#aympoName').focus();},120);
  }
  function submitInviteRegistration(btn){
    var name=(q('#aympoName').value||'').trim(),mobile=nMob(q('#aympoMobile').value),father=(q('#aympoFather').value||'').trim(),address=(q('#aympoAddress').value||'').trim(),occupation=(q('#aympoOcc').value||'').trim(),email=nMail(q('#aympoEmail').value),birth=(q('#aympoBirth')?q('#aympoBirth').value:'').trim();
    err('');
    if(name.length<3)return err('પાર્ટીનું પૂરું નામ લખો.');
    if(!mobile)return err('યોગ્ય 10 અંકનો મોબાઇલ નંબર નાખો.');
    if(father.length<2)return err('પિતાનું નામ લખો.');
    if(!validBirth(birth))return err('જન્મ તારીખ નાખો — ભવિષ્યની કે 1900 પહેલાંની તારીખ ન ચાલે.');
    if(address.length<2)return err('સરનામું લખો.');
    if(!isEmail(email))return err('યોગ્ય ઈમેલ આઈડી લખો.');
    S.name=window.aymCapitalName(name);S.mobile=mobile;S.father=father;S.address=address;S.occupation=occupation;S.email=email;S.birth=birth;S.mode='register';S.channel='email';
    sendOtp(btn);
  }

  function checkMobile(btn) {
    var inp = q('#aympoMobile');
    var m = nMob(inp.value);
    err('');
    if (!m) return err('યોગ્ય 10 અંકનો મોબાઇલ નંબર નાખો.');
    var party = partyByMobile(m);
    if (!party) return err('આ નંબર સભ્ય યાદીમાં નથી. એડમિનને કહો કે પહેલા તમને પાર્ટી તરીકે ઉમેરે.');
    var ex = userOfParty(party.id) || userByMobile(m);
    if (ex) {
      S.mobile = m; S.partyId = party.id; S.userId = ex.id; S.email = nMail(ex.email || party.email || '');
      err('આ નંબરનું એકાઉન્ટ પહેલેથી બનેલું છે.');
      var errorText = q('#aympoErr span');
      if (errorText) {
        errorText.appendChild(document.createTextNode(' '));
        var loginLink = document.createElement('a');
        loginLink.href = '#'; loginLink.textContent = typeof window.aymTranslate === 'function' ? window.aymTranslate('લોગિન કરો') : 'લોગિન કરો';
        loginLink.addEventListener('click', function (event) {
          event.preventDefault(); close();
          if (S.email && window.AYMPartyPasswordLogin) window.AYMPartyPasswordLogin.open(S.email);
          else stepPhoneLogin(S.mobile.replace('+91', ''));
        });
        errorText.appendChild(loginLink);
        errorText.appendChild(document.createTextNode(' ' + (typeof window.aymTranslate === 'function' ? window.aymTranslate('કે પાસવર્ડ ભૂલી ગયા છો?') : 'કે પાસવર્ડ ભૂલી ગયા છો?') + ' '));
        var resetLink = document.createElement('a');
        resetLink.href = '#'; resetLink.textContent = typeof window.aymTranslate === 'function' ? window.aymTranslate('પાસવર્ડ રીસેટ કરો') : 'પાસવર્ડ રીસેટ કરો';
        resetLink.addEventListener('click', function (event) { event.preventDefault(); stepForgot(S.mobile.replace('+91', '')); });
        errorText.appendChild(resetLink);
      }
      return;
    }
    S.mobile = m; S.partyId = party.id; S.partyName = party.name || '';
    stepForm(party);
  }

  /* =====================================================================
     2) વિગત ફોર્મ — ઇમેલ ફરજિયાત
     ===================================================================== */
  function stepForm(party) {
    setSteps(['મોબાઇલ', 'વિગત + ઇમેલ', 'OTP', 'ખાતું'], 1);
    var b = open('તમારી વિગત ભરો', 'ઇમેલ ચકાસ્યા પછી લોગિન માટે મોબાઇલ અને ઇમેલ બંને કોડ જરૂરી રહેશે');
    b.innerHTML =
      '<div class="aympo-chip"><i class="fas fa-phone"></i> ' + esc(S.mobile) + ' <b>સભ્ય યાદીમાં છે</b></div>' +
      field('પૂરું નામ <em>*</em>', 'aympoName', 'type="text" autocomplete="name" value="' + esc(party.name || '') + '"') +
      field('પિતાનું નામ <em>*</em>', 'aympoFather', 'type="text" value="' + esc(party.fatherName || party.guardianName || '') + '"') +
      field('જન્મ તારીખ <em>*</em>', 'aympoBirth', 'type="date" min="1900-01-01" max="' + new Date().toISOString().slice(0,10) + '" autocomplete="bday" value="' + esc(party.birthDate || '') + '"') +
      field('સરનામું <em>*</em>', 'aympoAddress', 'type="text" placeholder="ગામ / શેરી" value="' + esc(party.address || '') + '"') +
      field('વ્યવસાય', 'aympoOcc', 'type="text" value="' + esc(party.occupation || '') + '"') +
      '<div class="aympo-field aympo-hi"><label for="aympoEmail">ઇમેલ આઇડી <em>*</em> <span class="aympo-req">ફરજિયાત</span></label>' +
        '<input id="aympoEmail" type="email" inputmode="email" autocomplete="email" placeholder="name@gmail.com" spellcheck="false">' +
        '<span class="aympo-hint"><i class="fas fa-envelope"></i> 8 અંકનો કોડ આ જ ઇમેલ પર જશે. સાચો ઇમેલ લખો — પાસવર્ડ ભૂલાય તો આ જ ઇમેલ કામ આવશે.</span></div>' +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoSend">ઇમેલ પર OTP મોકલો <i class="fas fa-paper-plane"></i></button>' +
      '<div class="aympo-foot"><a data-go="back">← મોબાઇલ બદલો</a></div>';
    q('[data-go="back"]', b).addEventListener('click', function () { stepMobile(S.mobile.replace('+91', '')); });
    q('#aympoSend').addEventListener('click', function () { submitForm(this); });
    setTimeout(function () { var n = q('#aympoName'); if (n && !n.value) n.focus(); }, 150);
  }

  function submitForm(btn) {
    var name = (q('#aympoName').value || '').trim();
    var father = (q('#aympoFather').value || '').trim();
    var addr = (q('#aympoAddress').value || '').trim();
    var occ = (q('#aympoOcc').value || '').trim();
    var email = nMail(q('#aympoEmail').value);
    var birth = (q('#aympoBirth').value || '').trim();
    err('');
    if (name.length < 3) return err('પૂરું નામ લખો.');
    if (father.length < 2) return err('પિતાનું નામ લખો.');
    if (!validBirth(birth)) return err('જન્મ તારીખ નાખો — ભવિષ્યની કે 1900 પહેલાંની તારીખ ન ચાલે.');
    if (addr.length < 2) return err('સરનામું લખો.');
    if (!email) return err('ઇમેલ આઇડી ફરજિયાત છે — વગર ઇમેલ OTP મોકલી શકાય નહીં.');
    if (!isEmail(email)) return err('ઇમેલ સાચો નથી લાગતો (દા.ત. name@gmail.com).');
    if (userByEmail(email)) return err('આ ઇમેલ પહેલેથી બીજા એકાઉન્ટમાં વપરાયેલો છે.');
    S.name = window.aymCapitalName(name); S.father = father; S.address = addr; S.occupation = occ; S.email = email; S.birth = birth;
    S.mode = 'register';
    sendOtp(btn);
  }

  /* =====================================================================
     3) OTP (ઇમેલ)
     ===================================================================== */
  function randomCode() {
    var a = new Uint32Array(1);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return String(100000 + (a[0] % 900000));
  }

  async function sbPost(path, body, key) {
    var c = cfg();
    var res = await fetch(String(c.url).replace(/\/+$/, '') + '/auth/v1' + path, {
      method: 'POST',
      headers: { apikey: c.key, Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    });
    var data = null; try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      var msg = (data && (data.msg || data.error_description || data.error || data.message)) || ('HTTP ' + res.status);
      var e2 = new Error(msg); e2.status = res.status; throw e2;
    }
    return data;
  }

  function mailError(e) {
    var m = String(e && e.message || '');
    if (e && e.status === 0) return 'ઇન્ટરનેટ સમસ્યા — કનેક્શન ચેક કરો.';
    if (/only request this after|rate limit/i.test(m) || e && e.status === 429) {
      var s = m.match(/(\d+)\s*second/i);
      return 'થોડી વાર પછી ફરી પ્રયત્ન કરો' + (s ? ' (' + s[1] + ' સેકન્ડ)' : '') + '.';
    }
    if (/signups not allowed|signup is disabled/i.test(m)) return 'પ્રોજેક્ટમાં નવું રજિસ્ટ્રેશન બંધ છે (Supabase → Authentication → Providers).';
    if (/invalid|expired/i.test(m)) return 'કોડ ખોટો કે સમય પૂરો — ફરી મોકલો.';
    if (/unable to validate email/i.test(m)) return 'ઇમેલ સાચો નથી.';
    return m || 'ઇમેલ મોકલી શકાયો નહીં.';
  }

  async function sendOtp(btn) {
    err('');
    if (!live()) return err('Supabase ઇમેલ OTP ગોઠવાયેલું નથી. કોડ મોકલી શકાયો નથી — એડમિનનો સંપર્ક કરો.');
    btnBusy(btn, true, 'OTP મોકલી રહ્યું છે…');
    try {
      emailPendingSave();
      await sbPost('/otp?redirect_to=' + encodeURIComponent(emailRedirect()), { email: S.email, create_user: true, data: { full_name: S.name, phone: S.mobile } });
      S.otp = '';
      S.expireAt = Date.now() + 10 * 60 * 1000;
      S.resendAt = Date.now() + 45 * 1000;
      S.tries = 0;
      btnBusy(btn, false);
      stepOtp();
    } catch (e) {
      btnBusy(btn, false);
      err(mailError(e));
    }
  }

  function stepOtp() {
    var isReset = S.mode === 'reset';
    var isLogin = S.mode === 'login';
    setSteps(isReset ? ['ઓળખ', 'OTP', 'નવો પાસવર્ડ'] : (isLogin ? ['ઇમેલ', 'OTP'] : ['મોબાઇલ', 'વિગત + ઇમેલ', 'OTP', 'પાસવર્ડ']),
      isReset || isLogin ? 1 : 2);
    var digitCount = S.channel === 'sms' ? 6 : 8;
    var digitInputs = '';
    for (var digit = 0; digit < digitCount; digit++) digitInputs += '<input inputmode="numeric" maxlength="1" aria-label="' + (digit + 1) + '">';
    var b = open(isReset ? 'પાસવર્ડ રીસેટ — OTP' : (isLogin ? 'OTP થી લોગિન' : 'ઇમેલ ચકાસો'), digitCount + ' અંકનો કોડ મોકલ્યો છે');
    b.innerHTML =
      '<div class="aympo-mailto"><i class="fas fa-' + (S.channel === 'sms' ? 'comment-sms' : 'envelope-open-text') + '"></i>' +
        '<span>' + esc(S.channel === 'sms' ? (S.mobile || '') : S.email) + '</span>' +
        '<a data-go="chg" href="#">બદલો</a></div>' +
      '<p class="aympo-note">વેરિફિકેશન કોડ મોકલાયો છે. ઇમેલ અથવા SMS તપાસો.</p>' +
      '<div class="aympo-chan"><span class="aympo-chan-l">કોડ ન મળ્યો?</span>' +
        '<button type="button" class="aympo-chan-b" id="aympoChEmail"><i class="fas fa-envelope"></i> ઇમેલ પર ફરી</button>' +
        '<button type="button" class="aympo-chan-b" id="aympoChSms"><i class="fas fa-comment-sms"></i> SMS પર મોકલો</button></div>' +
      '<div class="aympo-otp" id="aympoOtpBoxes">' + digitInputs + '</div>' +
      '<div class="aympo-meta"><span id="aympoTimer"><i class="fas fa-clock"></i> 10:00</span><span id="aympoResend" class="off">ફરી મોકલો (45s)</span></div>' +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoVerify">વેરિફાય કરો <i class="fas fa-circle-check"></i></button>' +
      '<div class="aympo-foot"><a data-go="back">← પાછળ</a></div>';
    var boxes = qa('#aympoOtpBoxes input');
    boxes.forEach(function (box, i) {
      box.addEventListener('input', function () {
        box.value = box.value.replace(/\D/g, '').slice(-1);
        if (box.value && i < boxes.length - 1) boxes[i + 1].focus();
        if (boxes.every(function (x) { return x.value; })) setTimeout(function () { verify(null); }, 90);
      });
      box.addEventListener('keydown', function (e) {
        if (e.key === 'Backspace' && !box.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ''; }
        if (e.key === 'Enter') verify(null);
      });
      box.addEventListener('paste', function (e) {
        e.preventDefault();
        var t = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '').slice(0, boxes.length);
        t.split('').forEach(function (ch, k) { if (boxes[k]) boxes[k].value = ch; });
        if (t.length === 6) setTimeout(function () { verify(null); }, 120);
      });
    });
    setTimeout(function () { boxes[0].focus(); }, 150);
    q('#aympoVerify').addEventListener('click', function () { verify(this); });
    q('#aympoResend').addEventListener('click', function () {
      if (Date.now() < S.resendAt) return;
      sendOtp(this);
    });
    q('#aympoChEmail').addEventListener('click', function () { resendEmail(this); });
    q('#aympoChSms').addEventListener('click', function () { sendViaSms(this); });
    q('[data-go="chg"]', b).addEventListener('click', function () {
      if (S.mode === 'register') stepForm(partyById(S.partyId) || { name: S.name });
      else if (S.mode === 'login') stepLoginOtp();
      else if (S.mode === 'email') stepChangeEmail();
      else if (S.mode === 'passwd') stepChangePassword();
      else stepForgot();
    });
    q('[data-go="back"]', b).addEventListener('click', backFromFlow);
    startTimer();
  }

  function startTimer() {
    clearInterval(S.timer);
    var tEl = q('#aympoTimer'), rEl = q('#aympoResend');
    function tick() {
      var left = Math.max(0, S.expireAt - Date.now());
      var mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
      if (tEl) tEl.innerHTML = '<i class="fas fa-clock"></i> ' + mm + ':' + (ss < 10 ? '0' : '') + ss;
      if (tEl) tEl.classList.toggle('warn', left < 60000);
      var rl = Math.ceil((S.resendAt - Date.now()) / 1000);
      if (rEl) {
        if (rl > 0) { rEl.textContent = 'ફરી મોકલો (' + rl + 's)'; rEl.classList.add('off'); }
        else { rEl.textContent = 'ફરી મોકલો'; rEl.classList.remove('off'); }
      }
      if (left <= 0) { clearInterval(S.timer); err('કોડનો સમય પૂરો થયો — “ફરી મોકલો” દબાવો.'); }
    }
    tick();
    S.timer = setInterval(tick, 500);
  }

  async function verify(btn) {
    var boxes = qa('#aympoOtpBoxes input');
    var code = boxes.map(function (b) { return b.value; }).join(''), verified = null;
    err('');
    var expectedDigits = S.channel === 'sms' ? 6 : 8;
    if (code.length !== expectedDigits) return err('પૂરા ' + expectedDigits + ' અંક ભરો.');
    if (S.tries >= 5) { S.otp = ''; return err('બહુ વાર ખોટો કોડ — “ફરી મોકલો” દબાવો.'); }
    S.tries++;
    btnBusy(btn, true, 'ચેક કરી રહ્યું છે…');
    try {
      if (S.channel === 'sms') {
        /* SMS કોડ આપણે જ બનાવ્યો છે — સ્થાનિક ચકાસણી */
        await new Promise(function (r) { setTimeout(r, 600); });
        if (Date.now() > S.expireAt) throw new Error('expired');
        if (code !== S.otp) throw new Error('invalid');
      } else if (live()) {
        try {
          verified = await sbPost('/verify', { type: 'email', email: S.email, token: code });
        } catch (e1) {
          if (e1 && (e1.status === 429 || e1.status === 403 || /invalid|expired/i.test(e1.message || ''))) throw e1;
          verified = await sbPost('/verify', { type: 'signup', email: S.email, token: code });
        }
      } else {
        throw new Error('Supabase email OTP is not configured');
      }
      clearInterval(S.timer);
      btnBusy(btn, false);
      if(S.mode==='register'&&verified)S.emailAuth=verified;
      if (S.mode === 'register') stepPassword();
      else if (S.mode === 'login') doOtpLogin();
      else if (S.mode === 'email') applyEmailChange();
      else if (S.mode === 'passwd') stepProfilePassword();
      else if (S.mode === 'verify') markVerified();
      else stepResetPassword();
    } catch (e) {
      btnBusy(btn, false);
      markBad();
      err(S.tries >= 5 ? 'બહુ વાર ખોટો કોડ — ફરી મોકલો.' : esc(mailError(e)) + ' (' + (5 - S.tries) + ' પ્રયત્ન બાકી)');
    }
  }
  function markBad() {
    var boxes = qa('#aympoOtpBoxes input');
    boxes.forEach(function (b) { b.classList.add('bad'); });
    setTimeout(function () { boxes.forEach(function (b) { b.classList.remove('bad'); }); }, 800);
  }

  /* =====================================================================
     4) પાર્ટી પોતાનો પાસવર્ડ સેટ કરે
     ===================================================================== */
  function pwStrength(v) {
    var s = 0;
    if (v.length >= 8) s++;
    if (v.length >= 10) s++;
    if (/[A-Z]/.test(v) && /[a-z]/.test(v)) s++;
    if (/\d/.test(v)) s++;
    if (/[^A-Za-z0-9]/.test(v)) s++;
    return Math.min(s, 4);
  }
  var strengthLabel = ['ખૂબ નબળો', 'નબળો', 'ઠીક', 'સારો', 'મજબૂત'];

  function stepPassword() {
    setSteps(['મોબાઇલ', 'વિગત + ઇમેલ', 'OTP', 'ખાતું'], 3);
    var b = open('પાર્ટી ખાતું પૂરું કરો', 'ઇમેલ ચકાસાઈ ગયો — હવે ખાતું બનાવો');
    if(S.registrationInvite){
      b.innerHTML='<div class="aympo-tick"><i class="fas fa-circle-check"></i> ઈમેલ વેરિફાય થઈ ગયો: <b>'+esc(S.email)+'</b></div><p class="aympo-lead">તમારો Party પાસવર્ડ બનાવો. વિગતો સીધી Admin ledgerમાં સેવ અને sync થશે.</p>'+field('નવો Party પાસવર્ડ <em>*</em>','aympoInvitePw','type="password" autocomplete="new-password" minlength="8" maxlength="64" placeholder="ઓછામાં ઓછા 8 અક્ષર"')+field('પાસવર્ડ ફરી લખો <em>*</em>','aympoInvitePw2','type="password" autocomplete="new-password" minlength="8" maxlength="64" placeholder="એ જ પાસવર્ડ ફરી લખો"')+'<div class="aympo-err" id="aympoErr"></div><button type="button" class="aympo-btn" id="aympoCreate">રજિસ્ટ્રેશન અને પાસવર્ડ સેવ કરો</button>';
      q('#aympoCreate').onclick=function(){completeInviteRegistration(this);};return;
    }
    b.innerHTML =
      '<div class="aympo-tick"><i class="fas fa-circle-check"></i> ઇમેલ વેરિફાય થઈ ગયો: <b>' + esc(S.email) + '</b></div>' +
      '<p class="aympo-lead">પાર્ટી લોગિનમાં તમારા નોંધાયેલા ઇમેલથી verification કરવાનું રહેશે. SMS જરૂરી નથી.</p>' +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoCreate">પાર્ટી ખાતું બનાવો <i class="fas fa-flag-checkered"></i></button>';
    q('#aympoCreate').addEventListener('click', function () { createAccount(this, true); });
  }

  async function completeInviteRegistration(btn){
    var password=String(q('#aympoInvitePw').value||''),confirm=String(q('#aympoInvitePw2').value||'');err('');
    if(password.length<8||password.length>64)return err('પાસવર્ડ 8 થી 64 અક્ષરનો હોવો જોઈએ.');
    if(password!==confirm)return err('બંને પાસવર્ડ સરખા નથી.');
    if(!S.emailAuth||!S.emailAuth.access_token)return err('ઈમેલ verification session મળ્યું નથી. ઈમેલ OTP ફરી verify કરો.');
    btnBusy(btn,true,'સેવ કરી રહ્યું છે…');
    try{
      var digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(S.registrationInvite));
      var tokenHash=Array.from(new Uint8Array(digest)).map(function(x){return x.toString(16).padStart(2,'0');}).join('');
      var aymInvite=await window.AYMPO.registerPartyByInvite(tokenHash,{name:S.name,mobile:S.mobile,fatherName:S.father,address:S.address,occupation:S.occupation,birthDate:S.birth},S.emailAuth);
      var config=await phoneAuthConfig(),response=await fetch(config.url+'/functions/v1/party-password-auth',{method:'POST',headers:{apikey:config.key,Authorization:'Bearer '+S.emailAuth.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'set_password',mobile:S.mobile,password:password,party_ref:String(aymInvite&&aymInvite.party_ref||'')})});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok||!result||result.ok!==true){var failure=new Error(result&&result.error||'party_password_setup_failed');failure.saved=true;throw failure;}
      localStorage.removeItem(EMAIL_PENDING_KEY);stepInviteDone();
    }catch(e){
      var message=e&&e.saved?'તમારી વિગતો Admin ledgerમાં સેવ થઈ ગઈ છે, પણ પાસવર્ડ સેટ ન થયો. Party Loginમાં “પાસવર્ડ ભૂલાયો?” થી ફરી પ્રયાસ કરો.':(e&&e.message==='Party mobile or email already exists in this ledger.'?'આ મોબાઇલ અથવા ઈમેલ આ ledgerમાં પહેલેથી છે. Party Loginમાં લોગિન અથવા પાસવર્ડ રીસેટ કરો.':(e&&e.message||'રજિસ્ટ્રેશન સેવ થઈ શક્યું નહીં. Invite link અને ઈન્ટરનેટ તપાસો.'));
      err(message);btnBusy(btn,false);
    }
  }
  function stepInviteDone(){
    S.registrationInvite='';setSteps(['વિગતો','ઈમેલ OTP','પાસવર્ડ'],3);
    var b=open('Party રજિસ્ટ્રેશન પૂર્ણ થયું','તમારી વિગતો સીધી Admin ledgerમાં સેવ થઈ ગઈ');
    b.innerHTML='<div class="aympo-tick"><i class="fas fa-circle-check"></i> Email verify અને Party password set થઈ ગયું.</div><div class="aympo-kv"><div><span>Party</span><b>'+esc(S.name)+'</b></div><div><span>મોબાઇલ</span><b>'+esc(S.mobile)+'</b></div><div><span>ઈમેલ</span><b>'+esc(S.email)+'</b></div>'+(S.birth?'<div><span>જન્મ તારીખ</span><b>'+esc(S.birth)+'</b></div>':'')+'</div><p class="aympo-note">Adminનું app online હોય તો Auto Sync ચાલુ હોવાથી નવી Party ટૂંક સમયમાં ત્યાં દેખાશે. Admin app બંધ હોય તો તે online થાય ત્યારે sync થશે.</p><button type="button" class="aympo-btn" id="aympoInviteLogin">Party Login પર જાઓ</button>';
    q('#aympoInviteLogin').onclick=function(){close();if(window.AYMPartyPasswordLogin)window.AYMPartyPasswordLogin.open(S.mobile);};
  }

  function createAccount(btn, skipPw) {
    var pw = skipPw ? '' : (q('#aympoPw').value || '');
    var pw2 = skipPw ? '' : (q('#aympoPw2').value || '');
    err('');
    if (!skipPw) {
      if (pw.length < 8 || pw.length > 64) return err('પાસવર્ડ 8 થી 64 અક્ષરનો રાખો.');
      if (pw !== pw2) return err('બંને પાસવર્ડ મળતા નથી.');
    }
    var party = partyById(S.partyId);
    if (!party) return err('પાર્ટી મળી નથી — ફરી શરૂ કરો.');
    if (userOfParty(party.id)) return err('આ પાર્ટીનું એકાઉન્ટ પહેલેથી બનેલું છે.');

    btnBusy(btn, true, 'એકાઉન્ટ બની રહ્યું છે…');
    var user = {
      id: uid(),
      username: S.mobile,
      password: skipPw ? '' : hashPw(pw),
      name: window.aymCapitalName(S.name || party.name),
      role: 'party',
      partyId: party.id,
      mobile: S.mobile,
      email: S.email,
      emailVerified: true,
      emailVerifiedAt: new Date().toISOString(),
      createdAt: new Date().toISOString()
    };
    try {
      var users = U();
      users.push(user);
      /* પાર્ટી રેકોર્ડ પર પણ વિગત અને ઇમેલ સચવો */
      party.name = window.aymCapitalName(S.name || party.name);
      party.fatherName = S.father || party.fatherName || '';
      party.guardianName = S.father || party.guardianName || '';
      party.address = S.address || party.address || '';
      party.occupation = S.occupation || party.occupation || '';
      party.birthDate = S.birth || party.birthDate || '';
      party.email = S.email;
      party.mobile = S.mobile;
      party.registeredAt = new Date().toISOString();
      persist();
      btnBusy(btn, false);
      stepDone();
    } catch (e) {
      btnBusy(btn, false);
      err('એકાઉન્ટ બન્યું નહીં — ફરી પ્રયત્ન કરો.');
    }
  }

  function stepDone() {
    setSteps(['મોબાઇલ', 'વિગત + ઇમેલ', 'OTP', 'ખાતું'], 4);
    var b = open('એકાઉન્ટ તૈયાર 🎉', 'હવે લોગિન કરી શકો છો');
    b.innerHTML =
      '<div class="aympo-done"><span class="aympo-done-ring"><i class="fas fa-check"></i></span>' +
      '<b>' + esc(S.name) + '</b><small>' + esc(S.mobile) + ' · ' + esc(S.email) + '</small></div>' +
      '<div class="aympo-kv"><div><span>લોગિન રીત</span><b>મોબાઇલ + ઇમેલ OTP — બંને ફરજિયાત</b></div>' +
      '<div><span>પાર્ટી પાસવર્ડ</span><b>જરૂરી નથી</b></div>' +
      '<div><span>એડમિન પાસે</span><b>તમારો નંબર + ઇમેલ નોંધાયેલ હોવા જોઈએ</b></div></div>' +
      '<button type="button" class="aympo-btn" id="aympoLoginNow">OTPથી લોગિન ચાલુ કરો <i class="fas fa-right-to-bracket"></i></button>' +
      '<p class="aympo-note">એડમિનને કહો કે તમારું રજિસ્ટ્રેશન પૂરું થયું છે — પછી તમે પોતાની પાસબુક પણ જોઈ શકશો.</p>';
    q('#aympoLoginNow').addEventListener('click', function () {
      close();
      try { call('showLoginForm'); call('showPartyLoginForm'); } catch (e) {}
      var u = q('#loginUsername'); if (u) { u.value = S.mobile; }
      if (window.AYMPO && window.AYMPO.loginWithPhone) window.AYMPO.loginWithPhone(S.mobile);
    });
  }

  /* =====================================================================
     5) ઇમેલ OTP થી લોગિન
     ===================================================================== */

  /* Party sign-in: the Admin links an email to the Party record, but login OTP is sent only by SMS to the registered mobile. The Party record is resolved locally after SMS verification. */
  function stepPhoneLogin(prefill, intent) {
    S.mode = 'phoneLogin'; S.channel = 'supabase_sms'; S.otp = ''; S.phoneAuth = null; S.phoneIntent = intent === 'signup' ? 'signup' : 'login'; S.phoneAccountCreated = false;
    S.phoneCandidates = []; S.phoneAuthConfig = null; S.phoneSelectedCandidate = null; S.emailAuth = null; S.email = ''; S.tries = 0;
    setSteps([loginText('Mobile', 'મોબાઇલ', 'मोबाइल'), 'OTP'], 0);
    var isSignup = S.phoneIntent === 'signup';
    var b = open(isSignup ? loginText('Create Party account', 'પાર્ટી ખાતું બનાવો', 'पार्टी खाता बनाएँ') : loginText('Party sign-in', 'પાર્ટી લોગિન', 'पार्टी लॉगिन'), loginText('We will send separate codes to your registered mobile and email. Both are required.', 'તમારા નોંધાયેલા મોબાઇલ અને ઇમેલ પર અલગ કોડ આવશે. લોગિન માટે બંને જરૂરી છે.', 'आपके दर्ज मोबाइल और ईमेल पर अलग कोड भेजे जाएँगे। लॉगिन के लिए दोनों ज़रूरी हैं।'));
    b.innerHTML =
      '<p class="aympo-lead">' + esc(isSignup ? loginText('Enter the mobile number your Admin added to the Party list. Add your email during account setup; both channels are required for later sign-in.', 'એડમિને Party યાદીમાં ઉમેરેલો મોબાઇલ નંબર નાખો. ખાતું બનાવતી વખતે ઇમેલ ઉમેરો; પછી લોગિન માટે બંને માધ્યમ જરૂરી રહેશે.', 'Admin ने Party सूची में जोड़ा मोबाइल नंबर डालें। खाता बनाते समय ईमेल जोड़ें; आगे लॉगिन के लिए दोनों माध्यम ज़रूरी होंगे।') : loginText('Enter your registered mobile number. The app will send one code by SMS and another to the email on your Party account.', 'નોંધાયેલો મોબાઇલ નંબર નાખો. SMSથી એક અને Party ખાતાના ઇમેલ પર બીજો કોડ આવશે.', 'दर्ज मोबाइल नंबर डालें। SMS से एक और Party खाते के ईमेल पर दूसरा कोड आएगा।')) + '</p>' +
      field(loginText('Mobile number', 'મોબાઇલ નંબર', 'मोबाइल नंबर'), 'aympoPhoneLoginMobile', 'type="tel" inputmode="numeric" autocomplete="tel" placeholder="' + esc(loginText('10 digits', '10 અંક', '10 अंक')) + '" value="' + esc(prefill || '') + '"') +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoPhoneLoginSend">' + esc(isSignup ? loginText('Send sign-up code', 'સાઇન-અપ કોડ મોકલો', 'साइन-अप कोड भेजें') : loginText('Send sign-in code', 'લોગિન કોડ મોકલો', 'लॉगिन कोड भेजें')) + ' <i class="fas fa-comment-sms"></i></button>' +
       '<div class="aympo-foot">' + (isSignup ? '<a data-go="signin" href="#">' + esc(loginText('Already have a Party login? Sign in', 'પહેલેથી Party લોગિન છે? લોગિન કરો', 'पहले से Party लॉगिन है? साइन इन करें')) + '</a>' : '<a data-go="signup" href="#">' + esc(loginText('New Party member? Create an account', 'નવા Party સભ્ય? ખાતું બનાવો', 'नए Party सदस्य? खाता बनाएँ')) + '</a>') + '</div>';
    var mobileInput = q('#aympoPhoneLoginMobile');
    mobileInput.addEventListener('input', function () { this.value = this.value.replace(/[^\d+\s-]/g, ''); });
    mobileInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') q('#aympoPhoneLoginSend').click(); });
    q('#aympoPhoneLoginSend').addEventListener('click', function () { sendPhoneLoginOtp(this); });
    var signUpLink = q('[data-go="signup"]', b), signInLink = q('[data-go="signin"]', b);
     if (signUpLink) signUpLink.addEventListener('click', function (e) { e.preventDefault(); stepMobile(mobileInput.value); });
    if (signInLink) signInLink.addEventListener('click', function (e) { e.preventDefault(); stepPhoneLogin(mobileInput.value, 'login'); });
    setTimeout(function () { if (mobileInput) mobileInput.focus(); }, 140);
  }

  function normalizePhoneLoginMobile(value) {
    var digits = String(value || '').replace(/\D/g, '');
    if (digits.length === 10) return '+91' + digits;
    if (digits.length === 12 && digits.slice(0, 2) === '91') return '+' + digits;
    var normalized = nMob(value);
    return normalized && /^\+91\d{10}$/.test(normalized) ? normalized : '';
  }

  async function sendPhoneLoginOtp(btn) {
    err('');
    var mobile = normalizePhoneLoginMobile(q('#aympoPhoneLoginMobile') && q('#aympoPhoneLoginMobile').value);
    if (!mobile) return err(loginText('Enter a valid 10-digit Indian mobile number.', 'યોગ્ય 10 અંકનો ભારતીય મોબાઇલ નંબર નાખો.', 'भारत का सही 10 अंकों का मोबाइल नंबर डालें।'));
    var allCandidates = phoneCandidates(mobile).filter(function (candidate) { return candidate && candidate.party; });
    if (S.phoneIntent === 'signup') { stepMobile(mobile.replace('+91', '')); return; }
    var candidates = allCandidates.filter(function (candidate) { return candidate.user && isEmail(partyCandidateEmail(candidate)); });
    if (!allCandidates.length) return err(loginText('This number is not linked to a Party in this ledger. Ask your Admin to add it.', 'આ નંબર આ હિસાબની Party સાથે જોડાયેલો નથી. એડમિનને ઉમેરવા કહો.', 'यह नंबर इस ledger की किसी Party से जुड़ा नहीं है। Admin से जोड़ने को कहें।'));
    if (!candidates.length) return err(loginText('A registered email is required for two-channel sign-in. Ask your Admin to add your email to your Party login.', 'બંને માધ્યમથી લોગિન માટે નોંધાયેલ ઇમેલ જરૂરી છે. એડમિનને Party લોગિનમાં તમારો ઇમેલ ઉમેરવા કહો.', 'दोनों माध्यमों से लॉगिन के लिए दर्ज ईमेल ज़रूरी है। Admin से Party लॉगिन में ईमेल जोड़ने को कहें।'));
    try {
      S.mobile = mobile;
      S.phoneCandidates = candidates;
      S.phoneAuthConfig = await phoneAuthConfig();
      if (candidates.length > 1) stepPhoneAccountChoice();
      else await beginDualPartyOtp(candidates[0], btn);
    } catch (e) {
      err(phoneAuthMessage(e));
    }
  }

  async function beginDualPartyOtp(candidate, btn) {
    if (!candidate || !candidate.party || !candidate.user || !isEmail(partyCandidateEmail(candidate))) {
      return err(loginText('This Party needs an email on its record. Ask your Admin to add it.', 'આ Partyના રેકોર્ડમાં ઈમેલ નથી. એડમિનને ઉમેરવા કહો.', 'इस Party रिकॉर्ड में ईमेल नहीं है। Admin से जोड़ने को कहें.'));
    }
    S.phoneSelectedCandidate = candidate;
    S.phoneCandidates = [candidate];
    S.email = partyCandidateEmail(candidate); // linked Party detail; OTP destination remains the mobile below
    S.userId = candidate.user.id;
    S.phoneAuth = null;
    S.emailAuth = null;
    S.tries = 0;
    btnBusy(btn, true, loginText('Sending SMS code…', 'SMS કોડ મોકલાઈ રહ્યો છે…', 'SMS कोड भेजा जा रहा है…'));
    try {
      S.phoneAuthConfig = S.phoneAuthConfig || await phoneAuthConfig();
      await phoneAuthRequest(S.phoneAuthConfig, 'otp', { phone: S.mobile, create_user: true });
      S.expireAt = Date.now() + 10 * 60 * 1000;
      S.resendAt = Date.now() + 60 * 1000;
      btnBusy(btn, false);
      stepPhoneOtp();
    } catch (e) {
      btnBusy(btn, false);
      err(loginText('Could not send the mobile OTP. Check the Supabase SMS Auth provider and try again. ', 'મોબાઇલ OTP મોકલી શકાયો નથી. Supabase SMS Auth provider તપાસીને ફરી પ્રયાસ કરો. ', 'मोबाइल OTP नहीं भेजा जा सका। Supabase SMS Auth provider जाँचें और फिर कोशिश करें।') + phoneAuthMessage(e));
    }
  }

  function stepPhoneOtp() {
    setSteps([loginText('Mobile', 'મોબાઇલ', 'मोबाइल'), 'OTP'], 1);
    var b = open(loginText('Verify mobile OTP', 'મોબાઇલ OTP ચકાસો', 'मोबाइल OTP सत्यापित करें'), loginText('Enter the code sent by SMS to your registered mobile.', 'નોંધાયેલા મોબાઇલ પર SMSથી આવેલો OTP નાખો.', 'दर्ज मोबाइल पर SMS से आया OTP डालें।'));
    b.innerHTML =
      '<div class="aympo-dual-target"><span><i class="fas fa-comment-sms"></i> ' + esc(maskMob(S.mobile)) + '</span><a data-go="chg" href="#">' + esc(loginText('Change mobile', 'મોબાઇલ બદલો', 'मोबाइल बदलें')) + '</a></div>' +
      '<div class="aympo-dual-code"><b><i class="fas fa-comment-sms"></i> ' + esc(loginText('SMS code', 'SMS OTP', 'SMS OTP')) + '</b><div class="aympo-otp" id="aympoPhoneOtpBoxes">' + otpInputsHtml('SMS') + '</div></div>' +
      '<div class="aympo-meta"><span id="aympoTimer"><i class="fas fa-clock"></i></span><button type="button" id="aympoResend" class="off">' + esc(loginText('Resend code', 'OTP ફરી મોકલો', 'OTP फिर भेजें')) + '</button></div>' +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoVerify">' + esc(loginText('Verify and sign in', 'ચકાસીને લોગિન કરો', 'सत्यापित करके लॉगिन करें')) + ' <i class="fas fa-circle-check"></i></button>' +
      '<div class="aympo-foot"><a data-go="back" href="#">← ' + esc(loginText('Back to login', 'લોગિન પર પાછા', 'लॉगिन पर वापस')) + '</a></div>';
    bindPhoneOtpInputs('#aympoPhoneOtpBoxes');
    q('#aympoVerify').addEventListener('click', function () { verifyPhoneLoginOtp(this); });
    q('#aympoResend').addEventListener('click', function () { if (Date.now() >= S.resendAt) sendPhoneLoginOtpFromState(this); });
    q('[data-go="chg"]', b).addEventListener('click', function () { stepPhoneLogin(S.mobile.replace('+91', '')); });
    q('[data-go="back"]', b).addEventListener('click', function () { clearInterval(S.timer); close(); call('showPartyLoginForm'); });
    startPhoneResendTimer();
    setTimeout(function () { var first = q('#aympoPhoneOtpBoxes input'); if (first) first.focus(); }, 120);
  }

  function otpInputsHtml(label, count) {
    var html = '';
    for (var i = 0; i < (count || 8); i++) html += '<input inputmode="numeric" maxlength="1" aria-label="' + label + ' code digit ' + (i + 1) + '">';
    return html;
  }

  function bindPhoneOtpInputs(selector) {
    var boxes = qa(selector + ' input');
    boxes.forEach(function (box, i) {
      box.addEventListener('input', function () {
        box.value = box.value.replace(/\D/g, '').slice(-1);
        if (box.value && i < boxes.length - 1) boxes[i + 1].focus();
      });
      box.addEventListener('keydown', function (e) {
        if (e.key === 'Backspace' && !box.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ''; }
        if (e.key === 'Enter') verifyPhoneLoginOtp(null);
      });
      box.addEventListener('paste', function (e) {
        e.preventDefault();
        var pasted = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '').slice(0, boxes.length);
        pasted.split('').forEach(function (digit, k) { if (boxes[k]) boxes[k].value = digit; });
      });
    });
  }

  function startPhoneResendTimer() {
    clearInterval(S.timer);
    var timer = q('#aympoTimer'), resend = q('#aympoResend');
    function tick() {
      var seconds = Math.max(0, Math.ceil((S.resendAt - Date.now()) / 1000));
      if (timer) timer.innerHTML = '<i class="fas fa-clock"></i> ' + (seconds ? loginText('Resend in ', 'ફરી મોકલવા ', 'फिर भेजने में ') + seconds + 's' : '');
      if (resend) { resend.disabled = seconds > 0; resend.classList.toggle('off', seconds > 0); }
      if (!seconds) clearInterval(S.timer);
    }
    tick();
    S.timer = setInterval(tick, 500);
  }

  async function sendPhoneLoginOtpFromState(btn) {
    err('');
    if (!S.phoneSelectedCandidate || !isEmail(S.email)) return err(loginText('The Party email is missing. Ask your Admin to update this Party record.', 'Party રેકોર્ડમાં ઈમેલ નથી. એડમિનને અપડેટ કરવા કહો.', 'Party रिकॉर्ड में ईमेल नहीं है। Admin से अपडेट करने को कहें।'));
    btnBusy(btn, true, loginText('Sending SMS code…', 'SMS OTP મોકલાઈ રહ્યો છે…', 'SMS OTP भेजा जा रहा है…'));
    try {
      await phoneAuthRequest(S.phoneAuthConfig, 'otp', { phone: S.mobile, create_user: true });
      S.expireAt = Date.now() + 10 * 60 * 1000;
      S.resendAt = Date.now() + 60 * 1000;
      S.tries = 0; S.phoneAuth = null;
      btnBusy(btn, false);
      qa('#aympoPhoneOtpBoxes input').forEach(function (box) { box.value = ''; });
      startPhoneResendTimer();
    } catch (e) { btnBusy(btn, false); err(loginText('Could not resend the mobile OTP. ', 'મોબાઇલ OTP ફરી મોકલી શકાયો નથી. ', 'मोबાઇલ OTP फिर नहीं भेजा जा सका। ') + phoneAuthMessage(e)); }
  }

  async function verifyPhoneLoginOtp(btn) {
    var phoneCode = qa('#aympoPhoneOtpBoxes input').map(function (box) { return box.value; }).join('');
    err('');
    if (phoneCode.length !== 8) return err(loginText('Enter the 8-digit SMS code.', '8 અંકનો SMS OTP નાખો.', '8 अंकों का SMS OTP डालें।'));
    if (Date.now() > S.expireAt) return err(loginText('The code expired. Request it again.', 'OTPનો સમય પૂરો થયો. ફરી મંગાવો.', 'OTP का समय पूरा हुआ। फिर मँगाएँ।'));
    if (S.tries >= 5) return err(loginText('Too many incorrect codes. Request a new one.', 'ખોટા કોડના ઘણા પ્રયાસ થયા. નવો OTP મંગાવો.', 'गलत OTP के बहुत प्रयास हुए। नया OTP मँगाएँ।'));
    S.tries++;
    btnBusy(btn, true, loginText('Checking…', 'ચકાસી રહ્યા છીએ…', 'जाँच रहे हैं…'));
    try {
      if (!S.phoneAuth) {
        var phoneResult = await phoneAuthRequest(S.phoneAuthConfig, 'verify', { phone: S.mobile, token: phoneCode, type: 'sms' });
        if (!phoneResult || !phoneResult.access_token || !phoneResult.refresh_token || !phoneResult.user) throw new Error('SMS verification did not return an authenticated session.');
        if (phoneResult.user.phone && normalizePhoneLoginMobile(phoneResult.user.phone) !== S.mobile) throw new Error('Verified phone does not match the sign-in number.');
        S.phoneAuth = phoneResult;
      }
      clearInterval(S.timer); btnBusy(btn, false);
      await loginWithPhoneCandidate(S.phoneSelectedCandidate || S.phoneCandidates[0]);
    } catch (e) {
      btnBusy(btn, false);
      qa('#aympoPhoneOtpBoxes input').forEach(function (box) { box.classList.add('bad'); });
      setTimeout(function () { qa('#aympoPhoneOtpBoxes input').forEach(function (box) { box.classList.remove('bad'); }); }, 800);
      err(phoneAuthMessage(e) + ' (' + Math.max(0, 5 - S.tries) + ')');
    }
  }

  function stepPhoneAccountChoice() {
    setSteps([loginText('Mobile', 'મોબાઇલ', 'मोबाइल'), loginText('Account', 'ખાતું', 'खाता'), 'OTP'], 1);
    var rows = S.phoneCandidates.map(function (candidate, i) {
      var name = candidate.user && candidate.user.name || candidate.party && candidate.party.name || S.mobile;
      return '<label class="aympo-opt"><input type="radio" name="aympoPhoneAccount" value="' + i + '"' + (i === 0 ? ' checked' : '') + '><span><b>' + esc(name) + '</b><small>' + esc(maskEmail(partyCandidateEmail(candidate))) + '</small></span></label>';
    }).join('');
    var b = open(loginText('Choose your Party account', 'તમારું Party ખાતું પસંદ કરો', 'अपना Party खाता चुनें'), loginText('Both codes will be sent to the mobile and email shown for that account.', 'પસંદ કરેલા ખાતાના મોબાઇલ અને ઇમેલ પર બંને કોડ મોકલાશે.', 'चुने गए खाते के मोबाइल और ईमेल पर दोनों कोड भेजे जाएँगे।'));
    b.innerHTML = '<div class="aympo-picks">' + rows + '</div><div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoPhoneAccountGo">' + esc(loginText('Send mobile OTP', 'મોબાઇલ OTP મોકલો', 'मोबाइल OTP भेजें')) + ' <i class="fas fa-arrow-right"></i></button>';
    q('#aympoPhoneAccountGo').addEventListener('click', function () {
      var selected = q('input[name="aympoPhoneAccount"]:checked');
      var candidate = S.phoneCandidates[selected ? Number(selected.value) : 0];
      beginDualPartyOtp(candidate, this);
    });
  }

  async function loginWithPhoneCandidate(candidate) {
    if (!candidate || !candidate.party) return err(loginText('Party record was not found on this device. Ask the Admin to sync the Party list.', 'આ ડિવાઇસમાં Partyની વિગત નથી. એડમિનને Party યાદી sync કરવા કહો.', 'इस डिवाइस पर Party रिकॉर्ड नहीं मिला। Admin से Party सूची sync करने को कहें।'));
    var user = candidate.user;
    if (!user) return err(loginText('A Party login is not set up for this member. Ask your Admin to create it first.', 'આ સભ્યનું Party લોગિન તૈયાર નથી. એડમિનને પહેલાં લોગિન બનાવવાનું કહો.', 'इस सदस्य का Party लॉगिन तैयार नहीं है। Admin से पहले लॉगिन बनाने को कहें।'));
    var tx=beginPartyHandoff();
    return window.AYMSessionTransaction.run(tx,function(){
      var existing=G('currentSession',null);
      if(existing&&existing.role==='admin')throw partyHandoffError('party_session_requires_logout','Sign out of the Admin account before opening a Party account.');
      if(existing&&existing.role==='party'&&String(existing.userId||'')!==String(user.id||''))throw partyHandoffError('party_session_requires_logout','Sign out of this Party account before opening another Party account.');
      user.email = S.email;
      // Admin-provided email is linked contact data, not proof of mailbox ownership.
      user.authProvider = 'supabase-phone';
      user.authUserId = S.phoneAuth && S.phoneAuth.user && S.phoneAuth.user.id || '';
      // Email verification does not verify ownership of a mobile number.
      candidate.party.email = S.email;
      var storageKeys=G('S',{})||{};
      /* persistAll() refuses Party-projection writes. The transition guard is
         already closed, so temporarily clear only the projection flag while
         saving the candidate, then restore it before loginAs(). */
      window.aymPartyReadOnlyCloud=false;
      if(call('persistAll')!==true)throw partyHandoffError('party_session_commit_failed','Party ledger state could not be persisted.');
      var identityReadBack=false;
      try{
        var persistedUsers=JSON.parse(localStorage.getItem(storageKeys.users||'fm_users_v3')||'null');
        var persistedParties=JSON.parse(localStorage.getItem(storageKeys.parties||'fm_parties_v19')||'null');
        identityReadBack=JSON.stringify(persistedUsers)===JSON.stringify(G('users',[]))&&JSON.stringify(persistedParties)===JSON.stringify(G('parties',[]));
      }catch(e){}
      if(!identityReadBack)throw partyHandoffError('party_session_commit_failed','Party ledger read-back did not match.');
      S.userId = user.id;
      window.aymPartyReadOnlyCloud = true;
      window.AYMSessionTransaction.write(localStorage,'aym_login_door_v1','party');
      if(!savePhoneAuthSession(true))throw partyHandoffError('party_session_storage_failed','Party session storage could not be committed.');
      // Keep the OTP panel visible until every active/persisted session
      // read-back succeeds. run() restores the snapshot on any failure.
      loginAs(user, 'SMS OTP');
      var active=G('currentSession',null);
      if(!active||active.role!=='party'||String(active.userId||'')!==String(user.id||''))throw partyHandoffError('party_session_commit_failed','Party active session read-back did not match.');
      var sessionKey=storageKeys.session||'fm_session_v1',persistedSession=null;
      try{persistedSession=JSON.parse(localStorage.getItem(sessionKey)||'null');}catch(e){throw partyHandoffError('party_session_commit_failed','Party persisted session could not be read.');}
      if(!persistedSession||persistedSession.role!=='party'||String(persistedSession.userId||'')!==String(user.id||'')||persistedSession.loggedAt!==active.loggedAt)throw partyHandoffError('party_session_commit_failed','Party persisted session read-back did not match.');
      var historyReadBack=false;
      try{
        var runtimeHistory=G('loginHistory',[]),persistedHistory=JSON.parse(localStorage.getItem(storageKeys.loginHistory||'fm_login_history_v1')||'null');
        var latestHistory=Array.isArray(runtimeHistory)?runtimeHistory[runtimeHistory.length-1]:null;
        historyReadBack=Array.isArray(runtimeHistory)&&Array.isArray(persistedHistory)&&!!latestHistory&&String(latestHistory.userId||'')===String(user.id||'')&&latestHistory.role==='party'&&JSON.stringify(persistedHistory)===JSON.stringify(runtimeHistory);
      }catch(e){}
      if(!historyReadBack)throw partyHandoffError('party_session_commit_failed','Party login history read-back did not match.');
      close();
      return true;
    });
  }

  function stepLoginOtp(prefill) {
    return stepPhoneLogin(prefill || '');
    /* Legacy email-only sign-in is intentionally unreachable: Party login now needs both channels. */
    S.mode = 'login'; S.channel = 'email'; S.otp = '';
    setSteps(['ઇમેલ', 'OTP'], 0);
    var b = open('OTP થી લોગિન', 'પાસવર્ડ યાદ ન હોય તો આ રસ્તો');
    b.innerHTML =
    '<p class="aympo-lead">તમારું રજિસ્ટર્ડ ઇમેલ નાખો — 8 અંકનો કોડ મોકલશું. કોડ નાખો એટલે લોગિન થઈ જશે, પાસવર્ડની જરૂર નહીં.</p>' +
      field('ઇમેલ આઇડી', 'aympoEmail', 'type="email" inputmode="email" placeholder="name@gmail.com" value="' + esc(prefill || '') + '"') +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoGo">કોડ મોકલો <i class="fas fa-paper-plane"></i></button>' +
      '<div class="aympo-foot"><a data-go="pw">પાસવર્ડ થી લોગિન કરવું છે</a> · <a data-go="reg">પહેલી વાર રજિસ્ટ્રેશન</a></div>';
    q('#aympoGo').addEventListener('click', function () {
      var em = nMail(q('#aympoEmail').value);
      err('');
      if (!isEmail(em)) return err('યોગ્ય ઇમેલ નાખો.');
      var u = userByEmail(em);
      if (!u) return err('આ ઇમેલ સાથે કોઈ એકાઉન્ટ નથી. પહેલા રજિસ્ટ્રેશન કરો.');
      S.email = em; S.userId = u.id;
      sendOtp(this);
    });
    q('[data-go="pw"]', b).addEventListener('click', function () { close(); call('showPartyLoginForm'); });
    q('[data-go="reg"]', b).addEventListener('click', function () { stepMobile(); });
    setTimeout(function () { var i = q('#aympoEmail'); if (i) i.focus(); }, 150);
  }

  function doOtpLogin() {
    var u = U().filter(function (x) { return x.id === S.userId; })[0];
    if (!u) { err('એકાઉન્ટ મળ્યું નથી.'); return; }
    close();
    loginAs(u, 'OTP');
  }

  /* એપમાં લોગિન કરાવો (doLogin જેવું જ, પણ OTP માટે) */
  function loginAs(u, via) {
    var cs = {
      userId: u.id, username: u.username, name: u.name, role: u.role,
      partyId: u.partyId, loggedAt: new Date().toISOString(), via: via || 'password', authProvider: via === 'Email Cloud' ? 'supabase-party-cloud' : via === 'Email OTP' ? 'supabase-email' : via === 'SMS + Email OTP' ? 'supabase-phone-email' : (via === 'SMS OTP' ? 'supabase-phone' : undefined), authUserId: S.phoneAuth && S.phoneAuth.user ? S.phoneAuth.user.id : undefined, verifiedMobile: via === 'SMS + Email OTP' || via === 'SMS OTP' ? S.mobile : undefined, verifiedEmail: via === 'Email Cloud' || via === 'Email OTP' || via === 'SMS + Email OTP' ? S.email : undefined
    };
    var sessionWrite = SET('currentSession', cs);
    if (sessionWrite === false) throw new Error('Active session could not be committed.');
    if (via === 'Email Cloud') {
      var committedSession = G('currentSession', null);
      if (!committedSession || committedSession.role !== 'party' || String(committedSession.userId || '') !== String(u.id || '')) throw new Error('Party active session read-back did not match.');
    }
    function runSmsWriter(name, arg, message) {
      /* call() intentionally swallows legacy login errors, but the transactional
         SMS handoff must not mistake a refused session/history write for success. */
      try {
        var writer = G(name);
        if (typeof writer !== 'function' || writer(arg) === false) throw new Error(message);
      } catch (e) { throw partyHandoffError('party_session_commit_failed', message); }
    }
    if (via !== 'Email Cloud') {
      if (via === 'SMS OTP') runSmsWriter('persistSession', undefined, 'Party session storage could not be committed.');
      else call('persistSession');
    }
    if (via !== 'Email Cloud') {
      if (via === 'SMS OTP') runSmsWriter('recordLogin', u, 'Party login history could not be committed.');
      else { try { call('recordLogin', u); } catch (e) {} }
    }
    var ov = q('#loginOverlay'); if (ov) ov.classList.add('is-hidden');
    var app = q('#app'); if (app) app.classList.remove('is-hidden');
    document.body.classList.remove('aym-scroll-locked');
    call('updateUserBadge'); call('updateAdminButtons');
    function runAppInitializer() {
      if (u.role === 'party') {
        var activePartySession = G('currentSession');
        /* Check even when rollback restored the Party flag to false. Otherwise
           a stale Party callback could fall through and initialize as Admin. */
        if (window.aymPartyReadOnlyCloud !== true || !activePartySession || activePartySession.role !== 'party' || String(activePartySession.userId || '') !== String(u.id || '') || activePartySession.loggedAt !== cs.loggedAt) return;
      }
      try {
        // Do not route this through call(): its compatibility wrapper swallows
        // exceptions, which would hide the exact startup failure and skip recovery.
        var initAppNow = G('initApp');
        if (typeof initAppNow !== 'function') throw new Error('Party app initializer is unavailable.');
        initAppNow();
        // Reassert the Party landing view after startup hooks finish: a successful
        // init can still leave another view selected without throwing.
        if (u.role === 'party') {
          try { if (typeof switchView === 'function') switchView('home'); } catch (_) {}
          var partyDash = document.getElementById('viewPartyDashboard');
          var homeDash = document.getElementById('viewHome');
          if (partyDash) partyDash.classList.add('active');
          if (homeDash) homeDash.classList.remove('active');
          try { if (typeof updatePartyDashboard === 'function') updatePartyDashboard(); } catch (_) {}
        }
      } catch (bootError) {
        // A Party must not be left on a blank screen if an optional panel fails to
        // render during startup. The authenticated projection is already adopted;
        // reopen the Party home/dashboard through the smallest safe render path.
        try { if (typeof aymLog === 'function') aymLog('party-dashboard', String(bootError && (bootError.stack || bootError.message) || bootError), 'initApp'); } catch (_) {}
        if (u.role === 'party' && window.aymPartyReadOnlyCloud) {
          try { if (typeof switchView === 'function') switchView('home'); } catch (_) {}
          try { if (typeof updatePartyDashboard === 'function') updatePartyDashboard(); } catch (_) {}
          try { if (typeof refreshPartyViews === 'function') refreshPartyViews(); } catch (_) {}
          try { if (typeof showToast === 'function') showToast('⚠️ ડેશબોર્ડનો એક ભાગ લોડ ન થયો; ડેશબોર્ડ ફરી ખોલ્યો છે.'); } catch (_) {}
        } else {
          throw bootError;
        }
      }
    }
    if (u.role === 'party' && window.aymPartyReadOnlyCloud) {
      // Paint the authenticated Party dashboard before optional legacy startup
      // work runs. On a phone, a slow synchronous init otherwise prevents the
      // browser from painting anything after OTP verification.
      var immediatePartyDash = document.getElementById('viewPartyDashboard');
      var immediateHome = document.getElementById('viewHome');
      if (immediatePartyDash) immediatePartyDash.classList.add('active');
      if (immediateHome) immediateHome.classList.remove('active');
      // Let the browser paint the active dashboard before the legacy initializer
      // traverses all local entry tables. Its dashboard render runs afterward.
      var schedulePartyInit = function () { setTimeout(runAppInitializer, 0); };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(schedulePartyInit);
      else setTimeout(schedulePartyInit, 50);
    } else {
      runAppInitializer();
    }
    try {
      var af = G('activeFilters', null);
      var p = u.partyId ? partyById(u.partyId) : null;
      if (af && p && !(u.role === 'party' && window.aymPartyReadOnlyCloud)) {
        af.partyName = p.name;
        var inp = q('#partySearchInput');
        if (inp) { inp.value = p.name; inp.disabled = true; inp.classList.add('party-search-readonly'); }
        call('updatePartyFilterInfo');
        call('renderTable');
      }
    } catch (e) {}
    toast(S.phoneAccountCreated ? loginText('✅ Party account created. Welcome, ', '✅ Party ખાતું બની ગયું. સ્વાગત છે, ', '✅ Party खाता बन गया। स्वागत है, ') + (u.name || u.username) : '✅ સ્વાગત છે, ' + (u.name || u.username) + '! (' + (via === 'SMS + Email OTP' ? 'SMS + Email OTP' : (via === 'SMS OTP' ? 'SMS OTP' : (via === 'OTP' ? 'ઇમેલ OTP' : 'પાસવર્ડ'))) + ' થી લોગિન)');
    // Mobile browsers may finish delayed startup/view-restoration work after
    // initApp returns. Reassert the landing page after those tasks too, guarded
    // to the same still-active Party session so it cannot override a later logout.
    if (u.role === 'party') {
      [0, 250].forEach(function (delay) {
        setTimeout(function () {
          try {
            var activeSession = G('currentSession');
            if (!activeSession || activeSession.role !== 'party' || String(activeSession.userId || '') !== String(u.id || '') || activeSession.loggedAt !== cs.loggedAt || window.aymPartyReadOnlyCloud !== true) return;
            var appRoot = document.getElementById('app'), loginRoot = document.getElementById('loginOverlay');
            if (appRoot) appRoot.classList.remove('is-hidden');
            if (loginRoot) loginRoot.classList.add('is-hidden');
            document.body.classList.remove('aym-scroll-locked');
            if (typeof switchView === 'function') switchView('home');
            var dashboard = document.getElementById('viewPartyDashboard');
            var home = document.getElementById('viewHome');
            if (dashboard) dashboard.classList.add('active');
            if (home) home.classList.remove('active');
            if (typeof updatePartyDashboard === 'function') updatePartyDashboard();
          } catch (_) {}
        }, delay);
      });
    }
    S.phoneAccountCreated = false;
  }

  /* =====================================================================
     6) પાસવર્ડ ભૂલી ગયા → ઇમેલ OTP → નવો પાસવર્ડ
     ===================================================================== */
  function stepForgot(prefill) {
    S.mode = 'reset'; S.channel = 'email'; S.otp = '';
    setSteps(['ઓળખ', 'OTP', 'નવો પાસવર્ડ'], 0);
    var b = open('પાસવર્ડ ભૂલી ગયા?', 'મોબાઇલ કે ઇમેલ નાખો — OTP થી નવો પાસવર્ડ બનાવો');
    b.innerHTML =
      '<p class="aympo-lead">તમારો મોબાઇલ નંબર <b>અથવા</b> રજિસ્ટર્ડ ઇમેલ નાખો. આપણે એ ઇમેલ પર કોડ મોકલીશું — એ કોડ નાખીને નવો પાસવર્ડ સેટ કરી શકશો. જૂનો પાસવર્ડ યાદ હોવો જરૂરી નથી.</p>' +
      field('મોબાઇલ અથવા ઇમેલ', 'aympoId', 'type="text" placeholder="9876543210 કે name@gmail.com" value="' + esc(prefill || '') + '"') +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoGo">OTP મોકલો <i class="fas fa-paper-plane"></i></button>' +
      '<div class="aympo-foot"><a data-go="login">← લોગિન પર પાછા</a></div>';
    q('#aympoGo').addEventListener('click', function () {
      var raw = (q('#aympoId').value || '').trim();
      err('');
      var u = null;
      if (raw.indexOf('@') > -1) {
        if (!isEmail(raw)) return err('ઇમેલ સાચો નથી.');
        u = userByEmail(raw);
      } else {
        var m = nMob(raw);
        if (!m) return err('મોબાઇલ નંબર સાચો નથી.');
        u = userByMobile(m);
      }
      if (!u) return err('આ મોબાઇલ/ઇમેલ સાથે કોઈ એકાઉન્ટ મળ્યું નથી.');
      if (!isEmail(u.email)) return err('આ એકાઉન્ટમાં ઇમેલ નથી — એડમિનને મળો, તેઓ પાસવર્ડ રીસેટ કરી શકશે.');
      S.userId = u.id; S.email = nMail(u.email);
      sendOtp(this);
    });
    q('[data-go="login"]', b).addEventListener('click', backFromFlow);
    setTimeout(function () { var i = q('#aympoId'); if (i) i.focus(); }, 150);
  }

  function stepResetPassword() {
    setSteps(['ઓળખ', 'OTP', 'નવો પાસવર્ડ'], 2);
    var b = open('નવો પાસવર્ડ સેટ કરો', 'ઇમેલ વેરિફાય થઈ ગયો');
    b.innerHTML =
      '<div class="aympo-tick"><i class="fas fa-circle-check"></i> ઓળખ ચકાસાઈ: <b>' + esc(S.email) + '</b></div>' +
      field('નવો પાસવર્ડ <em>*</em>', 'aympoPw', 'type="password" autocomplete="new-password" placeholder="ઓછામાં ઓછા 6 અક્ષર"') +
      '<div class="aympo-meter"><span id="aympoBar"></span></div><div class="aympo-mlabel" id="aympoMlabel">પાસવર્ડ લખો</div>' +
      field('પાસવર્ડ ફરી લખો <em>*</em>', 'aympoPw2', 'type="password" autocomplete="new-password" placeholder="એ જ પાસવર્ડ ફરી"') +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoSave">પાસવર્ડ સેવ કરો <i class="fas fa-key"></i></button>';
    var pw = q('#aympoPw');
    pw.addEventListener('input', function () {
      var s = pwStrength(pw.value);
      var bar = q('#aympoBar'), lbl = q('#aympoMlabel');
      if (bar) { bar.dataset.s = s; }
      if (lbl) lbl.textContent = pw.value ? strengthLabel[s] : 'પાસવર્ડ લખો';
    });
    q('#aympoSave').addEventListener('click', async function () {
      var p1 = q('#aympoPw').value || '', p2 = q('#aympoPw2').value || '';
      err('');
      if (p1.length < 6) return err('ઓછામાં ઓછા 6 અક્ષરનો પાસવર્ડ રાખો.');
      if (p1 !== p2) return err('બંને પાસવર્ડ મળતા નથી.');
      var u = U().filter(function (x) { return x.id === S.userId; })[0];
      if (!u) return err('એકાઉન્ટ મળ્યું નથી.');
      if (window.aymPartyReadOnlyCloud && u.role === 'party') {
        if (p1.length < 8) return err('ઓછામાં ઓછા 8 અક્ષરનો પાસવર્ડ રાખો.');
        var saveButton=q('#aympoSave'); if(saveButton){saveButton.disabled=true;saveButton.textContent='સચવાઈ રહ્યું છે…';}
        try {
          await window.AYMPO.changePartyPassword(p1);
          u.passwordChangedAt=new Date().toISOString();u.passwordChangedVia=S.viaPw||(S.otp?'ઇમેલ OTP':'પાસવર્ડ');
          close();toast('✅ Supabase ખાતાનો પાસવર્ડ અપડેટ થયો. હવે નવા પાસવર્ડથી લોગિન કરો.');
        } catch(e) { err(e.message||'પાસવર્ડ સચવાયો નથી.');if(saveButton){saveButton.disabled=false;saveButton.innerHTML='પાસવર્ડ બદલો <i class="fas fa-key"></i>';} }
        return;
      }
      u.password = hashPw(p1);
      u.passwordChangedAt = new Date().toISOString();
      persist();
      close();
      call('showLoginForm'); call('showPartyLoginForm');
      var lu = q('#loginUsername'); if (lu) lu.value = u.username || '';
      var lp = q('#loginPassword'); if (lp) lp.focus();
      toast('✅ પાસવર્ડ બદલાઈ ગયો — હવે નવા પાસવર્ડ થી લોગિન કરો');
    });
    setTimeout(function () { pw.focus(); }, 150);
  }

  function backFromFlow() {
    close();
    try { call('showPartyLoginForm') || call('showLoginForm'); } catch (e) {}
  }

  /* =====================================================================
     7) ચેનલ: ઇમેલ ફરી મોકલો / SMS થી પણ મોકલો
     ===================================================================== */
  function me() {
    var cs = G('currentSession', null);
    if (!cs || !cs.userId) return null;
    return U().filter(function (u) { return u.id === cs.userId; })[0] || null;
  }
  function newCodeWindow() {
    S.expireAt = Date.now() + 10 * 60 * 1000;
    S.resendAt = Date.now() + 45 * 1000;
    S.tries = 0;
  }

  function resendEmail(btn) {
    err('');
    S.channel = 'email';
    if (!live()) return err('Supabase ઇમેલ OTP ગોઠવાયેલું નથી. કોડ ફરી મોકલી શકાયો નથી.');
    sendOtp(btn);
  }

  function mobileForFlow() {
    if (S.mobile) return S.mobile;
    var u = me() || (S.userId ? U().filter(function (x) { return x.id === S.userId; })[0] : null);
    if (u) return nMob(u.mobile || u.username);
    var p = partyById(S.partyId); if (p) return nMob(p.mobile);
    return '';
  }

  async function sendViaSms(btn) {
    err('');
    if (!smsLive()) return err('SMS ગેટવે ગોઠવાયેલું નથી અથવા અધૂરું છે. ઇમેલથી કોડ લો.');
    var mob = mobileForFlow();
    if (!mob) return err('આ એકાઉન્ટમાં મોબાઇલ નંબર નથી — ઇમેલ પર જ કોડ લો.');
    S.mobile = mob;
    S.channel = 'sms';
    S.otp = randomCode();
    newCodeWindow();
    var r = await sendSmsTo(mob, S.otp);
    if (r && r.ok) { stepOtp(); toast('📩 SMS મોકલાયો ' + maskMob(mob) + ' પર'); }
    else { S.otp = ''; S.channel = 'email'; err('SMS મોકલાયો નથી' + (r && r.msg ? ': ' + r.msg : '') + ' — ઇમેલથી કોડ લો.'); }
  }

  function stepSmsSettings() {
    if (!call('isAdmin')) { toast('🔒 ફક્ત એડમિન'); return; }
    close();
    var c = smsCfg();
    setSteps(['SMS ગેટવે'], 0);
    var b = open('SMS ગેટવે સેટિંગ', 'OTP SMS થી પણ મોકલવા માટે (એડમિન)');
    b.innerHTML =
      '<p class="aympo-lead">SMS મોકલવા માન્ય ગેટવેની API કી અને જરૂરી વિગતો ફરજિયાત છે. ગેટવે વગર OTP મોકલાશે નહીં.</p>' +
      '<div class="aympo-field"><label for="aymSmsProvider">ગેટવે</label><select id="aymSmsProvider" class="aympo-sel">' +
        ['fast2sms', 'msg91', 'custom'].map(function (v) {
          var t = v === 'fast2sms' ? 'Fast2SMS (ડિફોલ્ટ)' : (v === 'msg91' ? 'MSG91' : 'કસ્ટમ વેબહૂક');
          return '<option value="' + v + '"' + ((c.provider || 'fast2sms') === v ? ' selected' : '') + '>' + t + '</option>';
        }).join('') + '</select></div>' +
      field('API કી / Auth કી', 'aymSmsKey', 'type="password" autocomplete="off" placeholder="key" value="' + esc(c.key || '') + '"') +
      field('સેન્ડર ID (વૈકલ્પિક)', 'aymSmsSender', 'type="text" placeholder="AYMSLD" value="' + esc(c.sender || '') + '"') +
      field('કસ્ટમ વેબહૂક URL (વૈકલ્પિક)', 'aymSmsUrl', 'type="url" placeholder="https://…/send-otp" value="' + esc(c.url || '') + '"') +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aymSmsSave">સેવ કરો</button>' +
      '<div class="aympo-foot"><a data-go="test">ટેસ્ટ SMS મોકલો</a> · <a data-go="clr">સેટિંગ ખાલી કરો</a></div>' +
      '<p class="aympo-note">SMS માં ફક્ત 6 અંકનો કોડ જાય છે — તમારો ડેટા નહીં.</p>';
    q('#aymSmsSave').addEventListener('click', function () {
      saveSmsCfg({
        provider: q('#aymSmsProvider').value,
        key: (q('#aymSmsKey').value || '').trim(),
        sender: (q('#aymSmsSender').value || '').trim(),
        url: (q('#aymSmsUrl').value || '').trim()
      });
      toast(smsLive() ? '✅ SMS ગેટવે સેવ થયો' : 'સેટિંગ સેવ થયું; SMS માટે માન્ય ગેટવે જરૂરી છે.');
      err(''); ok('સેવ થયું.');
    });
    q('[data-go="test"]', b).addEventListener('click', async function () {
      var mob = mobileForFlow() || (me() ? nMob(me().mobile) : '');
      if (!mob) return err('પહેલા મોબાઇલ નંબર જોઈએ (લોગિન કરો).');
      var code = randomCode();
      var r = await sendSmsTo(mob, code);
      if (r && r.ok) ok('ટેસ્ટ SMS મોકલાયો ' + maskMob(mob) + ' પર.');
      else err('ટેસ્ટ SMS મોકલાયો નથી' + (r && r.msg ? ': ' + esc(r.msg) : '') + '.');
    });
    q('[data-go="clr"]', b).addEventListener('click', function () { saveSmsCfg({}); toast('SMS સેટિંગ ખાલી કરી'); stepSmsSettings(); });
  }

  /* =====================================================================
     8) પાર્ટી પોતાનું ઇમેલ બદલે — નવા ઇમેલ પર OTP
     ===================================================================== */
  function stepChangeEmail() {
    close();
    var u = me();
    if (!u) return err('પહેલા લોગિન કરો.');
    S.mode = 'email'; S.channel = 'email'; S.userId = u.id;
    S.mobile = nMob(u.mobile || u.username);
    var cur = nMail(u.email);
    setSteps(['નવું ઇમેલ', 'OTP', 'સેવ'], 0);
    var b = open('ઇમેલ આઇડી બદલો', 'નવા ઇમેલ પર OTP જરૂરી');
    b.innerHTML =
      '<div class="aympo-mailto"><i class="fas fa-at"></i><span>' + (cur ? esc(cur) : 'હાલ ઇમેલ નથી') + '</span>' +
        (cur ? '<em class="aympa-badge ' + (u.emailVerified ? 'ok' : 'pend') + '">' + (u.emailVerified ? 'વેરિફાઇડ' : 'બાકી') + '</em>' : '') + '</div>' +
      '<p class="aympo-lead">નવી ઇમેલ આઇડી નાખો — એના પર 8 અંકનો કોડ જશે. કોડ નાખ્યા પછી જ ઇમેલ બદલાશે, એટલે ખોટી ઇમેલ નાખવાથી ખાતું બગડે નહીં.</p>' +
      field('નવી ઇમેલ આઇડી <em>*</em>', 'aympoNewEmail', 'type="email" inputmode="email" placeholder="name@gmail.com" spellcheck="false"') +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoSend">નવી ઇમેલ પર OTP મોકલો <i class="fas fa-paper-plane"></i></button>' +
      '<div class="aympo-foot"><a data-go="back">← પ્રોફાઇલ પર પાછા</a></div>';
    q('#aympoSend').addEventListener('click', function () {
      var em = nMail(q('#aympoNewEmail').value);
      err('');
      if (!isEmail(em)) return err('યોગ્ય ઇમેલ આઇડી નાખો (દા.ત. name@gmail.com).');
      if (em === cur) return err('આ તો તમારી હાલની ઇમેલ જ છે.');
      var other = userByEmail(em);
      if (other && other.id !== u.id) return err('આ ઇમેલ પાર્ટીના બીજા એકાઉન્ટમાં વપરાયેલી છે.');
      S.newEmail = em; S.email = em;
      sendOtp(this);
    });
    q('[data-go="back"]', b).addEventListener('click', function () { close(); call('openProfile'); });
    setTimeout(function () { var i = q('#aympoNewEmail'); if (i) i.focus(); }, 150);
  }

  function applyEmailChange() {
    var u = me();
    if (!u) return;
    var old = nMail(u.email);
    var now = new Date().toISOString();
    u.email = S.newEmail;
    u.emailVerified = true;
    u.emailVerifiedAt = now;
    u.emailChangedAt = now;
    u.emailHistory = (u.emailHistory || []).concat([{ from: old, to: S.newEmail, at: now }]);
    var p = u.partyId ? partyById(u.partyId) : null;
    if (p) p.email = S.newEmail;
    persist();
    close();
    toast('✅ ઇમેલ બદલાઈ અને વેરિફાય થઈ: ' + S.newEmail);
    var pm = q('#profileModal');
    if (pm && !pm.classList.contains('is-hidden')) { closeProfileBox(); call('openProfile'); }
  }

  /* =====================================================================
     9) પાર્ટી પોતાનો પાસવર્ડ બદલે — જૂનો પાસવર્ડ કે ઇમેલ OTP
     ===================================================================== */
  function stepChangePassword() {
    close();
    S.otp = ''; S.viaPw = '';
    var u = me();
    if (!u) return;
    S.mode = 'passwd'; S.channel = 'email'; S.userId = u.id;
    S.mobile = nMob(u.mobile || u.username);
    S.email = nMail(u.email);
    if (!u.password) {
      /* પાસવર્ડ જ નથી — સીધું OTP થી */
      if (!S.email) { toast('⚠️ ઇમેલ નથી — એડમિનને મળો'); return; }
      setSteps(['OTP', 'નવો પાસવર્ડ'], 0);
      var bb = open('પાસવર્ડ સેટ કરો', 'પહેલા ઇમેલ ચકાસીએ');
      bb.innerHTML = '<p class="aympo-lead">તમારા એકાઉન્ટમાં પાસવર્ડ સેટ નથી. ઇમેલ પર કોડ મોકલીએ છીએ — કોડ નાખો પછી નવો પાસવર્ડ બનાવશો.</p>' +
        '<div class="aympo-mailto"><i class="fas fa-envelope-open-text"></i><span>' + esc(S.email) + '</span></div>' +
        '<div class="aympo-err" id="aympoErr"></div>' +
        '<button type="button" class="aympo-btn" id="aympoSend">OTP મોકલો <i class="fas fa-paper-plane"></i></button>' +
        '<div class="aympo-foot"><a data-go="back">← પ્રોફાઇલ પર પાછા</a></div>';
      q('#aympoSend').addEventListener('click', function () { sendOtp(this); });
      q('[data-go="back"]', bb).addEventListener('click', function () { close(); call('openProfile'); });
      return;
    }
    setSteps(['ચકાસણી', 'નવો પાસવર્ડ'], 0);
    var b = open('પાસવર્ડ બદલો', 'પહેલા ખાતરી કે તમે જ છો');
    b.innerHTML =
      '<p class="aympo-lead">હાલનો પાસવર્ડ લખો. યાદ ન હોય તો નીચે <b>ઇમેલ OTP થી બદલો</b> દબાવો — ઇમેલ પર કોડ આવશે.</p>' +
      field('હાલનો પાસવર્ડ <em>*</em>', 'aympoOldPw', 'type="password" autocomplete="current-password" placeholder="હાલનો પાસવર્ડ"') +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoNext">આગળ વધો <i class="fas fa-arrow-right"></i></button>' +
      '<div class="aympo-foot"><a data-go="otp"><i class="fas fa-envelope"></i> જૂનો પાસવર્ડ યાદ નથી? ઇમેલ OTP થી બદલો</a></div>';
    q('#aympoNext').addEventListener('click', function () {
      var v = q('#aympoOldPw').value || '';
      err('');
      if (!v) return err('હાલનો પાસવર્ડ લખો.');
      var matched = false;
      try { matched = (typeof window.aymPwMatches === 'function') ? window.aymPwMatches(u.password, v) : (u.password === hashPw(v)); } catch (e) { matched = false; }
      if (!matched) return err('પાસવર્ડ ખોટો છે. ફરી પ્રયત્ન કરો કે ઇમેલ OTP વાપરો.');
      S.viaPw = 'જૂનો પાસવર્ડ';
      stepProfilePassword();
    });
    q('[data-go="otp"]', b).addEventListener('click', function () {
      if (!S.email) return err('એકાઉન્ટમાં ઇમેલ નથી — પહેલા ઇમેલ ઉમેરો.');
      S.viaPw = 'ઇમેલ OTP';
      sendOtp(null);
    });
    setTimeout(function () { var i = q('#aympoOldPw'); if (i) i.focus(); }, 150);
  }

  function stepProfilePassword() {
    setSteps(['ચકાસણી', 'નવો પાસવર્ડ'], 1);
    var b = open('નવો પાસવર્ડ બનાવો', 'હવે પાસવર્ડ સેટ કરો');
    b.innerHTML =
      '<div class="aympo-tick"><i class="fas fa-circle-check"></i> ઓળખ ચકાસાઈ ગઈ</div>' +
      field('નવો પાસવર્ડ <em>*</em>', 'aympoPw', 'type="password" autocomplete="new-password" placeholder="ઓછામાં ઓછા 6 અક્ષર"') +
      '<div class="aympo-meter"><span id="aympoBar"></span></div><div class="aympo-mlabel" id="aympoMlabel">પાસવર્ડ લખો</div>' +
      field('પાસવર્ડ ફરી લખો <em>*</em>', 'aympoPw2', 'type="password" autocomplete="new-password" placeholder="એ જ પાસવર્ડ ફરી"') +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoSave">પાસવર્ડ બદલો <i class="fas fa-key"></i></button>';
    var pw = q('#aympoPw');
    pw.addEventListener('input', function () {
      var s = pwStrength(pw.value);
      var bar = q('#aympoBar'), lbl = q('#aympoMlabel');
      if (bar) { bar.dataset.s = s; }
      if (lbl) lbl.textContent = pw.value ? strengthLabel[s] : 'પાસવર્ડ લખો';
    });
    q('#aympoSave').addEventListener('click', function () {
      var p1 = q('#aympoPw').value || '', p2 = q('#aympoPw2').value || '';
      err('');
      if (p1.length < 6) return err('ઓછામાં ઓછા 6 અક્ષરનો પાસવર્ડ રાખો.');
      if (p1 !== p2) return err('બંને પાસવર્ડ મળતા નથી.');
      var u = me();
      if (!u) return err('એકાઉન્ટ મળ્યું નથી.');
      u.password = hashPw(p1);
      u.passwordChangedAt = new Date().toISOString();
      u.passwordChangedVia = S.viaPw || (S.channel === 'sms' ? 'SMS OTP' : (S.otp ? 'ઇમેલ OTP' : 'જૂનો પાસવર્ડ'));
      persist();
      close();
      toast('✅ પાસવર્ડ બદલાઈ ગયો — હવે નવા પાસવર્ડ થી લોગિન કરો');
      var pm = q('#profileModal');
      if (pm && !pm.classList.contains('is-hidden')) { closeProfileBox(); call('openProfile'); }
    });
    setTimeout(function () { pw.focus(); }, 150);
  }

  /* =====================================================================
     10) એડમિન: પાર્ટી યાદીમાં ઇમેલ + વેરિફાઇડ બેજ
     ===================================================================== */
  function badgeOf(u, email, serverLogin) {
    if (!u && !serverLogin) return { cls: 'none', label: 'લોગિન નથી', tip: 'આ પાર્ટીનું લોગિન હજી બન્યું નથી' };
    if (!u && serverLogin) return { cls: 'ok', label: 'લોગિન છે', tip: 'સર્વર પર આ પાર્ટીનું લોગિન બનેલું છે' };
    if (email && u.emailVerified) return { cls: 'ok', label: 'વેરિફાઇડ', tip: 'ઇમેલ OTP થી ચકાસાયેલ' };
    if (email) return { cls: 'pend', label: 'બાકી', tip: 'ઇમેલ છે પણ OTP થી ચકાસાયેલ નથી' };
    return { cls: 'none', label: 'ઇમેલ નથી', tip: 'આ એકાઉન્ટમાં ઇમેલ નથી' };
  }

  function decoratePartyList() {
    var list = q('#partySettingsList');
    if (!list) return;
    qa('li[id^="party-item-"]', list).forEach(function (li) {
      var id = String(li.id).replace('party-item-', '');
      var p = partyById(id); if (!p) return;
      var u = userOfParty(p.id) || userByMobile(p.mobile) || null;
      var email = nMail((u && u.email) || p.email || '');
      var serverLogin = serverLoginOf(p);
      var b = badgeOf(u, email, serverLogin);

      /* ઇમેલ + બેજ નામની નીચે જ એક નાની લાઇનમાં — કોઈ નવો કોલમ/કોષ ઉમેરતા નથી,
 જેથી એપનું લેઆઉટ કદી બગડે નહીં.
         (ફક્ત એપની નવી “la-” પંક્તિ પર જ — જૂની માર્કઅપ પર લખીએ તો એપનું રેન્ડરર
 એ લખાણને નામ સાથે ભેળવી દે છે.) */
      if (li.dataset.laRow !== '1') return;
      var tagEl = q('.la-tag', li);
      if (tagEl && tagEl.parentNode && tagEl.parentNode !== li) tagEl.parentNode.classList.add('la-status');
      var host = q('.la-name', li);
      if (!host) return;
      var line = q('.aympa-line', host);
      if (!line) {
        line = document.createElement('span');
        line.className = 'aympa-line';
        line.title = 'એકાઉન્ટ માહિતી જુઓ';
        line.addEventListener('click', function (e) { e.stopPropagation(); adminInfo(id); });
        host.appendChild(line);
      }
      var html = '<i class="fas fa-at"></i><span class="aympa-mail' + (email ? '' : ' off') + '">' +
        (email ? esc(email) : 'ઇમેલ નથી') + '</span>' +
        ((u || serverLogin) && email ? '<em class="aympa-badge ' + b.cls + '" title="' + esc(b.tip) + '">' + b.label + '</em>' : '');
      if (line.dataset.sig !== html) { line.innerHTML = html; line.dataset.sig = html; }

      var ds = li.getAttribute('data-search') || '';
      if (email && ds.indexOf(email) < 0) li.setAttribute('data-search', ds + ' ' + email);
    });
  }

  function lastLoginOf(u) {
    try {
      var h = G('loginHistory', []) || [];
      var rows = h.filter(function (x) { return x && (x.userId === u.id); });
      if (!rows.length) return '—';
      var t = rows[rows.length - 1].time;
      return new Date(t).toLocaleString('gu-IN');
    } catch (e) { return '—'; }
  }

  function adminInfo(pid) {
    var p = partyById(pid); if (!p) return;
    var u = userOfParty(p.id) || userByMobile(p.mobile) || null;
    var email = nMail((u && u.email) || p.email || '');
    var serverLogin = serverLoginOf(p);
    var b = badgeOf(u, email, serverLogin);
    setSteps(['એકાઉન્ટ'], 0);
    var bx = open('પાર્ટીનું ખાતું', p.name || '');
    bx.innerHTML =
      '<div class="aympo-kv">' +
        '<div><span>મોબાઇલ</span><b>' + esc(p.mobile || '—') + '</b></div>' +
        '<div><span>ઇમેલ</span><b>' + (email ? esc(email) : '—') + '</b></div>' +
        '<div><span>ઇમેલ સ્થિતિ</span><b><em class="aympa-badge ' + b.cls + '">' + b.label + '</em></b></div>' +
        '<div><span>લોગિન એકાઉન્ટ</span><b>' + (u ? (u.password ? 'છે — પાસવર્ડ સેટ' : 'છે — ફક્ત OTP') : (serverLogin ? 'છે — ક્લાઉડ લોગિન' : 'નથી')) + '</b></div>' +
        '<div><span>છેલ્લું લોગિન</span><b>' + esc(u ? lastLoginOf(u) : '—') + '</b></div>' +
      '</div>' +
      field('ઇમેલ આઇડી (એડમિન થી સુધારો)', 'aympoAdminEmail', 'type="email" value="' + esc(email) + '" placeholder="name@gmail.com"') +
      '<div class="aympo-err" id="aympoErr"></div>' +
      '<button type="button" class="aympo-btn" id="aympoAdminSave">ઇમેલ સેવ કરો</button>' +
      (email ? '<div class="aympo-foot"><a data-go="verify"><i class="fas fa-envelope-circle-check"></i> વેરિફિકેશન કોડ મોકલો</a></div>' : '') +
      '<p class="aympo-note">એડમિને ઇમેલ બદલો તો સ્થિતિ “બાકી” થઈ જશે — પાર્ટીએ પોતાની પ્રોફાઇલમાંથી OTP થી ચકાસવું પડશે.</p>';
    q('#aympoAdminSave').addEventListener('click', function () {
      var em = nMail(q('#aympoAdminEmail').value);
      err('');
      if (em && !isEmail(em)) return err('યોગ્ય ઇમેલ નાખો.');
      var other = em ? userByEmail(em) : null;
      if (other && (!u || other.id !== u.id)) return err('આ ઇમેલ બીજા એકાઉન્ટમાં વપરાયેલી છે.');
      p.email = em;
      if (u) {
        if (nMail(u.email) !== em) { u.email = em; u.emailVerified = false; u.emailChangedAt = new Date().toISOString(); }
      }
      persist();
      toast('✅ પાર્ટીની ઇમેલ સેવ થઈ');
      decoratePartyList();
      adminInfo(pid);
    });
    var vg = q('[data-go="verify"]', bx);
    if (vg) vg.addEventListener('click', function () {
      if (!u) return err(serverLoginOf(p) ? 'આ લોગિન પાર્ટીના પોતાના ફોન પર બન્યું છે — ચકાસણી ત્યાંથી જ થશે.' : 'પહેલા પાર્ટીનું લોગિન બનાવો.');
      S.mode = 'verify'; S.channel = 'email';
      S.userId = u.id; S.email = email; S.mobile = nMob(p.mobile);
      sendOtp(null);
    });
  }

  function markVerified() {
    var u = U().filter(function (x) { return x.id === S.userId; })[0];
    if (!u) return;
    u.emailVerified = true;
    u.emailVerifiedAt = new Date().toISOString();
    persist();
    close();
    toast('✅ ઇમેલ વેરિફાઇડ થઈ ગઈ: ' + (u.email || ''));
    decoratePartyList();
  }

  /* =====================================================================
     11) પ્રોફાઇલ મોડલમાં “લોગિન અને ઇમેલ” બ્લોક
     ===================================================================== */
  function closeProfileBox() {
    var box = q('#aympaProfileBox');
    if (box) box.parentNode.removeChild(box);
  }

  function ensureProfileBox() {
    var pm = q('#profileModal');
    if (!pm || pm.classList.contains('is-hidden')) return;
    var u = me();
    if (!u) return;
    var box = q('#aympaProfileBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'aympaProfileBox';
      box.className = 'aympa-box';
      var acts = q('.modal-actions', pm);
      if (acts) acts.parentNode.insertBefore(box, acts); else q('.modal', pm).appendChild(box);
      box.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('[data-acc]') : null;
        if (!t) return;
        var k = t.getAttribute('data-acc');
        if (k === 'email') stepChangeEmail();
        if (k === 'pw') stepChangePassword();
        if (k === 'sms') stepSmsSettings();
      });
    }
    var email = nMail(u.email);
    var b = badgeOf(u, email);
    var html =
      '<div class="aympa-box-h"><i class="fas fa-shield-halved"></i> લોગિન અને ઇમેલ</div>' +
      '<div class="aympa-row"><span><i class="fas fa-at"></i> ઇમેલ આઇડી</span>' +
        '<b>' + (email ? esc(email) : 'નથી') + '</b>' +
        (email ? '<em class="aympa-badge ' + b.cls + '">' + b.label + '</em>' : '') + '</div>' +
      '<div class="aympa-row"><span><i class="fas fa-arrow-right-to-bracket"></i> લોગિન રીત</span>' +
        '<b>' + (u.password ? 'પાસવર્ડ કે ઇમેલ OTP' : 'ફક્ત ઇમેલ OTP') + '</b></div>' +
      (u.passwordChangedAt ? '<div class="aympa-row"><span><i class="fas fa-clock-rotate-left"></i> પાસવર્ડ બદલ્યો</span><b>' + esc(new Date(u.passwordChangedAt).toLocaleDateString('gu-IN')) + '</b></div>' : '') +
      '<div class="aympa-acts">' +
        '<button type="button" class="aympa-btn" data-acc="email"><i class="fas fa-envelope-circle-check"></i> ઇમેલ બદલો (OTP)</button>' +
        '<button type="button" class="aympa-btn" data-acc="pw"><i class="fas fa-key"></i> પાસવર્ડ બદલો</button>' +
      '</div>' +
      '<small class="aympa-note">ઇમેલ બદલવા માટે નવી ઇમેલ પર OTP ફરજિયાત — એટલે કોઈ બીજું તમારું ખાતું લઈ ન શકે.</small>';
    if (box.dataset.sig !== html) { box.innerHTML = html; box.dataset.sig = html; }
  }

  function refreshProfileBox() { closeProfileBox(); ensureProfileBox(); }

  /* =====================================================================
 એન્ટ્રી પોઈન્ટ + એપ સાથે જોડાણ
     ===================================================================== */
  /* v1.2.128: the card's static options carry role="button" + tabindex="0" + their own Enter/Space
     handler in the markup.  These two links are built here instead, so they get the same contract
     from one helper — a role-less <a> with a click listener is invisible to Tab and to a screen
     reader, which is the whole reason the cursor had to be pinned by hand a release ago. */
  function makeActivate(el) {
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); }
    });
  }

  function injectLinks() {
    try {
      var box = q('#loginFormBlock .login-links');
      if (!box) return;
      /* એક જ દરવાજો: કાર્ડનો #loginRegisterPartyLink પોતે mobile → ઈમેલ OTP →
         પાસવર્ડ વિઝર્ડ ખોલે છે, એટલે અહીં બીજી registration લિંક વાળવી પડતી નથી. */
      if (!q('#aympoLinkOtp')) {
        var a2 = document.createElement('a');
        a2.id = 'aympoLinkOtp';
        a2.innerHTML = '<i class="fas fa-shield-halved"></i> ઇમેલ OTP થી લોગિન';
        a2.addEventListener('click', function (e) { e.preventDefault(); stepLoginOtp(); });
        makeActivate(a2);
        box.appendChild(a2);
      }
      var sms = q('#aympoLinkPhoneOtp');
      if (!sms) {
        sms = document.createElement('a');
        sms.id = 'aympoLinkPhoneOtp';
        sms.setAttribute('data-no-i18n', '');
        sms.addEventListener('click', function (e) {
          e.preventDefault();
          var username = q('#loginUsername');
          stepPhoneLogin(username ? username.value : '');
        });
        makeActivate(sms);
        box.insertBefore(sms, box.firstChild);
      }
      sms.innerHTML = '<i class="fas fa-mobile-screen-button"></i> ' + esc(loginText('Sign in with SMS code', 'SMS OTPથી લોગિન', 'SMS OTP से लॉगिन'));
      var form = q('#loginFormBlock'), partyMode = form && form.dataset.role === 'party';
      var emailOtp = q('#aympoLinkOtp');
      if (emailOtp) emailOtp.classList.add('is-hidden');
      sms.classList.add('is-hidden');
      var oldForgot = box.querySelector('#loginForgotLink, a[data-aym-click="1cfc381a"]');
      if (oldForgot) oldForgot.classList.toggle('is-hidden', partyMode);
    } catch (e) {}
  }

  function hookApp() {
    /* જૂની “મોબાઇલ ચકાસો” જગ્યાએ નવો ફ્લો (ઇમેલ ફરજિયાત સાથે) */
    try {
      var idn = (G('LedgerFeatures', null) || {}).identity;

      if (idn && typeof idn.setLoginFormMode === 'function' && !idn.setLoginFormMode.__aympoLinks) {
        var oldMode = idn.setLoginFormMode;
        var newMode = function () { var r = oldMode.apply(this, arguments); setTimeout(injectLinks, 0); return r; };
        newMode.__aympoLinks = true;
        idn.setLoginFormMode = newMode;
      }
      document.addEventListener('aym:languagechange', injectLinks);

      if (idn && typeof idn.showVerifyMobileForm === 'function' && !idn.showVerifyMobileForm.__aympo) {
        var orig = idn.showVerifyMobileForm;
        var wrapped = function () { stepMobile(); };
        wrapped.__aympo = true;
        wrapped.__orig = orig;
        idn.showVerifyMobileForm = wrapped;
      }
      /* “પાસવર્ડ ભૂલી ગયા?” → ઇમેલ OTP વાળો રસ્તો (જૂનો સુરક્ષા-પ્રશ્ન ફોલબેક રહે) */
      if (idn && typeof idn.showForgotForm === 'function' && !idn.showForgotForm.__aympo) {
        var origF = idn.showForgotForm;
        var wrappedF = function () {
          var u = U().filter(function (x) { return x && isEmail(x.email); })[0];
          if (u && live()) return stepForgot();
          return origF.apply(this, arguments);
        };
        wrappedF.__aympo = true;
        idn.showForgotForm = wrappedF;
      }
    } catch (e) {}
  }

  // Email-only Party verification. A mobile is an account lookup, never an SMS factor.
  var EMAIL_PENDING_KEY = 'aym_party_email_pending_v1';
  function emailPendingSave() {
    localStorage.setItem(EMAIL_PENDING_KEY, JSON.stringify({email:S.email,mobile:S.mobile,userId:S.userId,mode:S.mode,partyId:S.partyId,name:S.name,father:S.father,address:S.address,occupation:S.occupation,registrationInvite:S.registrationInvite||'',at:Date.now()}));
  }
  function emailRedirect() { var u = new URL(location.href); u.hash=''; u.search=''; return u.href; }
  function stepPhoneLogin(prefill, intent) {
    S.mode='phoneLogin'; S.phoneIntent=intent==='signup'?'signup':'login'; S.phoneAuth=null; S.emailAuth=null; S.tries=0;
    var b=open(loginText('Party email sign-in','ઇમેલથી Party લોગિન','ईमेल से Party लॉगिन'),loginText('Verify your registered email. No SMS is required.','તમારો નોંધાયેલ ઇમેલ ચકાસો. SMS જરૂરી નથી.','अपना दर्ज ईमेल सत्यापित करें। SMS आवश्यक नहीं है।'));
    b.innerHTML=field(loginText('Registered mobile or email','નોંધાયેલ મોબાઇલ અથવા ઇમેલ','दर्ज मोबाइल या ईमेल'),'aympoPhoneLoginMobile','type="text" autocomplete="username" value="'+esc(prefill||'')+'"')+
      '<div class="aympo-err" id="aympoErr"></div><button type="button" class="aympo-btn" id="aympoPhoneLoginSend">'+esc(loginText('Send verification email','વેરીફિકેશન ઇમેલ મોકલો','सत्यापन ईमेल भेजें'))+'</button><div class="aympo-foot"><a href="#" data-go="signup">'+esc(loginText('Create Party account','Party ખાતું બનાવો','Party खाता बनाएँ'))+'</a></div>';
    q('#aympoPhoneLoginSend').onclick=function(){sendPhoneLoginOtp(this);};
    q('#aympoPhoneLoginMobile').onkeydown=function(e){if(e.key==='Enter')sendPhoneLoginOtp(q('#aympoPhoneLoginSend'));};
    q('[data-go="signup"]',b).onclick=function(e){e.preventDefault();startPartyRegistration();};
  }
  async function sendPhoneLoginOtp(btn) {
    err('');
    var value=String(q('#aympoPhoneLoginMobile').value||'').trim(), email=nMail(value), mobile=normalizePhoneLoginMobile(value);
    var candidates=isEmail(email)?U().filter(function(u){return u&&u.role==='party'&&nMail(u.email)===email&&partyById(u.partyId);}).map(function(u){return {user:u,party:partyById(u.partyId)};}):phoneCandidates(mobile).filter(function(c){return c&&c.user&&c.user.role==='party'&&c.party&&isEmail(partyCandidateEmail(c));});
    if(!candidates.length && isEmail(email)) candidates=[{user:{id:'pending-cloud',role:'party',email:email},party:{id:'pending-cloud'},cloud:true}];
    if(!candidates.length)return err(loginText('Enter your registered email to load your Party data on this phone.','આ ફોનમાં તમારો Party ડેટા મેળવવા નોંધાયેલ ઇમેલ નાખો.','इस फोन पर अपना Party डेटा पाने के लिए दर्ज ईमेल डालें।'));
    S.phoneCandidates=candidates;
    if(candidates.length>1)return stepPhoneAccountChoice();
    return beginDualPartyOtp(candidates[0],btn);
  }
  async function beginDualPartyOtp(candidate,btn) {
    if(!candidate||!candidate.user||candidate.user.role!=='party'||!candidate.party||!isEmail(partyCandidateEmail(candidate)))return err('Registered Party email required.');
    S.mode='phoneLogin';S.phoneSelectedCandidate=candidate;S.email=partyCandidateEmail(candidate);S.userId=candidate.user.id;S.mobile=normalizePhoneLoginMobile(candidate.user.mobile||candidate.party.mobile);S.phoneAuth=null;S.emailAuth=null;S.tries=0;
    btnBusy(btn,true);
    try {S.phoneAuthConfig=await phoneAuthConfig();emailPendingSave();await phoneAuthRequest(S.phoneAuthConfig,'otp?redirect_to='+encodeURIComponent(emailRedirect()),{email:S.email,create_user:true});S.expireAt=Date.now()+3600000;S.resendAt=Date.now()+60000;btnBusy(btn,false);stepPhoneOtp();}
    catch(e){btnBusy(btn,false);err(phoneAuthMessage(e));}
  }
  function stepPhoneOtp() {
    var b=open(loginText('Check your email','તમારો ઇમેલ તપાસો','अपना ईमेल देखें'),maskEmail(S.email));
    b.innerHTML='<p>'+esc(loginText('Open the newest confirmation/sign-in link in this browser. If the email contains a code, enter it below. Keep this tab open.','નવી ઇમેલની confirmation/login લિંક આ જ browserમાં ખોલો. કોડ હોય તો નીચે નાખો. આ tab ખુલ્લો રાખો.','नई ईमेल की confirmation/login लिंक इसी browser में खोलें। कोड मिले तो नीचे डालें। यह tab खुला रखें।'))+'</p><div class="aympo-otp" id="aympoEmailOtpBoxes">'+otpInputsHtml('Email')+'</div><div class="aympo-err" id="aympoErr"></div><button type="button" id="aympoVerify" class="aympo-btn">'+esc(loginText('Verify email code','ઇમેલ કોડ ચકાસો','ईमेल कोड जाँचें'))+'</button><div class="aympo-meta"><span id="aympoTimer"></span><button type="button" id="aympoResend">'+esc(loginText('Resend email','ઇમેલ ફરી મોકલો','ईमेल फिर भेजें'))+'</button></div>';
    bindPhoneOtpInputs('#aympoEmailOtpBoxes');q('#aympoVerify').onclick=function(){verifyPhoneLoginOtp(this);};q('#aympoResend').onclick=function(){if(Date.now()>=S.resendAt)sendPhoneLoginOtpFromState(this);};startPhoneResendTimer();
  }
  async function sendPhoneLoginOtpFromState(btn){return beginDualPartyOtp(S.phoneSelectedCandidate,btn);}
  function stepPhoneAccountChoice(){
    var b=open(loginText('Choose Party account','Party ખાતું પસંદ કરો','Party खाता चुनें'),loginText('Verification goes to the registered email.','નોંધાયેલ ઇમેલ પર verification આવશે.','दर्ज ईमेल पर सत्यापन आएगा।'));
    b.innerHTML=S.phoneCandidates.map(function(c,i){return '<label class="aympo-opt"><input type="radio" name="aympoPhoneAccount" value="'+i+'"'+(i===0?' checked':'')+'><span>'+esc(c.user.name||c.party.name)+' · '+esc(maskEmail(partyCandidateEmail(c)))+'</span></label>';}).join('')+'<div class="aympo-err" id="aympoErr"></div><button type="button" id="aympoPhoneAccountGo" class="aympo-btn">Send verification email</button>';
    q('#aympoPhoneAccountGo').onclick=function(){var selected=q('input[name="aympoPhoneAccount"]:checked');beginDualPartyOtp(S.phoneCandidates[selected?Number(selected.value):0],this);};
  }
  function isSeparatePartyAuth(auth){return !!(auth&&auth.user&&auth.user.email_confirmed_at&&auth.user.app_metadata&&auth.user.app_metadata.aym_party_login===true);}
  function partyEmailIdentity(auth,email){return !!(auth&&auth.access_token&&auth.refresh_token&&auth.user&&auth.user.email_confirmed_at&&nMail(auth.user.email)===nMail(email))||isSeparatePartyAuth(auth);}
  async function verifyPhoneLoginOtp(btn){
    var code=qa('#aympoEmailOtpBoxes input').map(function(b){return b.value;}).join('');err('');
    if(code.length!==8)return err('Enter the complete 8-digit email code.');
    if(S.tries>=5)return err('Request a new email before trying again.');
    S.tries++;btnBusy(btn,true);
    try{var auth=await phoneAuthRequest(S.phoneAuthConfig,'verify',{email:S.email,token:code,type:'email'});if(!partyEmailIdentity(auth,S.email))throw new Error('Verified email does not match the Party account.');S.emailAuth=auth;S.phoneAuth=auth;await finishPartyCloudLogin(auth);localStorage.removeItem(EMAIL_PENDING_KEY);}
    catch(e){err(phoneAuthMessage(e));}finally{btnBusy(btn,false);}
  }
  async function handlePartyEmailLink(){
    var hash=new URLSearchParams(location.hash.slice(1)),access=hash.get('access_token'),refresh=hash.get('refresh_token');
    if(!access||!refresh)return;
    var pending;try{pending=JSON.parse(localStorage.getItem(EMAIL_PENDING_KEY)||'null');}catch(e){}
    if(!pending||Date.now()-pending.at>3600000){history.replaceState(null,'',location.pathname+location.search);toast('Open the verification link in the browser where you requested it.');return;}
    history.replaceState(null,'',location.pathname+location.search);
    try{
      var config=await phoneAuthConfig(),r=await fetch(config.url+'/auth/v1/user',{headers:{apikey:config.key,Authorization:'Bearer '+access},cache:'no-store'}),user=await r.json();
      var auth={access_token:access,refresh_token:refresh,user:user,expires_in:Number(hash.get('expires_in')||3600)};
      if(!r.ok||!partyEmailIdentity(auth,pending.email))throw new Error('Email verification could not be confirmed. Request a new email.');
      Object.assign(S,pending);S.phoneAuthConfig=config;S.emailAuth=auth;S.phoneAuth=auth;
      if(pending.mode==='register') {if(!pending.registrationInvite&&!partyById(pending.partyId))throw new Error('Party record missing on this device.');stepPassword();}
      else {await finishPartyCloudLogin(auth);}
      if(!(pending.mode==='register'&&pending.registrationInvite))localStorage.removeItem(EMAIL_PENDING_KEY);
    }catch(e){toast(e.message||'Email verification failed.');}
  }

  async function finishPartyCloudLogin(auth,existingTx){
    var tx=existingTx,owned=!tx;
    if(owned)tx=beginPartyHandoff();
    var work=async function(){
      if(!window.AYMPartyCloud) throw new Error('Party cloud module unavailable. Reload online.');
      var config=S.phoneAuthConfig;
      var records=await window.AYMPartyCloud.rows(config,auth);
      if(!records.length) throw new Error('આ લોગિન સાથે કોઈ Party હિસાબ જોડાયેલો નથી. એડમિને તમારી Party વિગતો Sync કરવી પડશે.');
      var liveRecords=records.filter(function(r){return r&&!/_(presync|prezero)/i.test(String(r.sync_key||''));});
      if(liveRecords.length)records=liveRecords;
      if(records.length>1){
        var byParty={};
        records.forEach(function(r){
          var k=String(r.organization_id||'')+':'+String(r.party_ref||'');
          if(!byParty[k]||String(r.updated_at||'')>String(byParty[k].updated_at||''))byParty[k]=r;
        });
        records=Object.keys(byParty).map(function(k){return byParty[k];});
      }
      if(records.length===1)return commitPartyCloud(records[0],auth,config,tx);
      return new Promise(function(resolve,reject){
        var b=open('Choose your Party ledger','Only ledgers authorized for your verified email are listed.');
        b.innerHTML=records.map(function(r,i){var p=r.data&&r.data.parties&&r.data.parties[0]||{};return '<button type="button" class="aympo-btn" data-cloud-party="'+i+'">'+esc(p.name||r.party_ref)+'</button>';}).join('')+'<div class="aympo-err" id="aympoErr"></div>';
        var buttons=qa('[data-cloud-party]',b);
        var cancelSelection=function(){reject(partyHandoffError('party_session_adoption_cancelled','Party ledger selection was cancelled.'));};
        S.handoffCancel=cancelSelection;
        buttons.forEach(function(button){button.onclick=function(){
          if(window.AYMSessionTransaction.active()!==tx)return;
          S.handoffCancel=null;buttons.forEach(function(b){b.disabled=true;});err('');
          try{resolve(commitPartyCloud(records[Number(this.dataset.cloudParty)],auth,config,tx));}
          catch(e){
            /* Keep the chooser usable, but only after the partial selection has
               been rolled back. The original run() remains pending for retry. */
            try{window.AYMSessionTransaction.reset(tx,e);}catch(resetFailure){reject(resetFailure);return;}
            buttons.forEach(function(b){b.disabled=false;});S.handoffCancel=cancelSelection;
    err(phoneAuthMessage(e));
          }
        };});
      });
    };
    return owned?window.AYMSessionTransaction.run(tx,work):work();
  }
  /* A Cloud Party projection is the complete truth for that member: their own
     entries, their loan applications with the guarantor block, the loan payment
     schedule, their inbox, their guarantor-change requests, plus the Mandal's
     shared loan slabs, terms, letterhead and the privacy-safe guarantor
     directory. Nothing may be dropped here — an empty list on a Party phone
     used to read as "no records" even when the Admin already had the data. */
  function applyPartyProjection(data){
    data=data&&typeof data==='object'?data:{};
    /* `customModules` પણ અહીં છે કારણ કે પહેલાં એ પણ લખાતું હતું; bridge ની યાદીમાં
       ન હોય તો એ ચૂપચાપ ખોવાઈ જાય (Party ફોન પર વિભાગો ગાયબ થાય). */
    ['entries','parties','categories','loanForms','moduleRecords','customModules'].forEach(function(k){SET(k,Array.isArray(data[k])?data[k]:[]);});
    var cloudMsgs=Array.isArray(data.messages)?data.messages:[];
    var ownId=data.parties&&data.parties[0]&&data.parties[0].id;
    var local=G('messages',[]);
    var pending=(Array.isArray(local)?local:[]).filter(function(m){
      /* keep a reply this device already sent if the cloud has not echoed it back */
      return m&&m.__aymPartySent&&(!ownId||String(m.partyId)===String(ownId))&&!cloudMsgs.some(function(c){return c&&String(c.id)===String(m.id);});
    });
    SET('messages',cloudMsgs.concat(pending));
    SET('guarantorChangeForms',Array.isArray(data.guarantorChangeForms)?data.guarantorChangeForms:[]);
    if(Array.isArray(data.loanPlans)&&data.loanPlans.length)SET('LOAN_PLANS',data.loanPlans.filter(function(p){return p&&typeof p==='object';}));
    if(data.memberFeeConfig&&typeof data.memberFeeConfig==='object'&&window.AYM_MEMBER_FEE&&typeof window.AYM_MEMBER_FEE.adoptConfig==='function')window.AYM_MEMBER_FEE.adoptConfig(data.memberFeeConfig);
    if(Array.isArray(data.loanTerms))SET('LOAN_TERMS',data.loanTerms.filter(function(t){return typeof t==='string';}));
    if(Array.isArray(data.guarantorTerms))SET('GC_TERMS',data.guarantorTerms.filter(function(t){return typeof t==='string';}));
    var curLogo=G('logoSettings',null)||{};
    if(data.logoSettings&&typeof data.logoSettings==='object'){
      SET('logoSettings',{title:String(data.logoSettings.title||curLogo.title||''),image:data.logoSettings.image||curLogo.image||null});
      call('applyLogo');
    }
    if(data.reportColSettings&&typeof data.reportColSettings==='object')SET('reportColSettings',Object.assign({},G('reportColSettings',null)||{},data.reportColSettings));
    var dir=data.guarantorDirectory;
    window.aymGuarantorDirectory=(dir&&typeof dir==='object'&&!Array.isArray(dir))?dir:null;
    window.aymAccounts=[];window.aymSectionKinds=[];
  }
  function refreshPartyViews(){
    /* A view that has not loaded yet must never break the login it follows. */
    ['populatePartyList','refreshAllSelects','refreshEntryViews','renderSidebarModules','updateUserBadge','loadMessages','updateUnreadBadge','updatePartyDashboard','renderAvailableGuarantorsView','renderLoanFormsList','renderGcFormList','renderGcLoanOptions','updateGcAvailablePartyDatalist','updateLoanFormGuarantorDatalist'].forEach(function(n){
      try { var f=window[n]; if (typeof f==='function') f(); } catch(_){}
    });
    try{if(typeof setSyncStatus==='function')setSyncStatus('synced','Live Sync');}catch(_){}
    try{if(window.aymUpdateSimpleBackupStatus)window.aymUpdateSimpleBackupStatus();}catch(_){}
  }
  function partyHandoffError(code,message){
    var e=new Error(message||code);e.code=code;return e;
  }
  function partyHandoffOptions(){
    var names=['step','mode','mobile','email','partyId','partyName','userId','name','father','address','occupation','otp','expireAt','resendAt','tries','channel','phoneCandidates','phoneAuth','phoneAuthConfig','phoneSelectedCandidate','emailAuth','newEmail','backTo','phoneIntent','phoneAccountCreated','handoffCancel'];
    return {
      code:'party_session_adoption_failed',rollbackCode:'party_session_rollback_failed',
      capture:function(){var out={};names.forEach(function(n){out[n]=window.AYMSessionTransaction.copy(S[n]);});return out;},
      restore:function(saved){if(!saved)throw new Error('Party OTP snapshot missing.');names.forEach(function(n){S[n]=window.AYMSessionTransaction.copy(saved[n]);});}
    };
  }
  function beginPartyHandoff(){
    var tx=window.AYMSessionTransaction.begin(partyHandoffOptions());
    /* begin() closes generic providers through the transition guard. The Party
       projection flag itself is set only by commit, after the scoped row and
       session read-backs succeed; persistAll() must remain usable before then. */
    S.handoffCancel=null;
    return tx;
  }
  function commitPartyCloud(row,auth,config,tx){
    if(!tx||tx.done||window.AYMSessionTransaction.active()!==tx)throw partyHandoffError('party_session_adoption_failed','Party session transition is not active.');
    var data=row&&row.data,parties=data&&Array.isArray(data.parties)?data.parties:[];
    var p=parties.find(function(item){return item&&String(item.id)===String(row&&row.party_ref||'');});
    var separate=isSeparatePartyAuth(auth);
    /* `aym_party_portal.email` is the Party's portal KEY, not an address: the
       identity check is the RLS row that reached us (its party_ref) plus the
       Party id inside it. A Party no longer needs an e-mail to sign in. */
    var ownMail=nMail(p&&p.email);
    if(!row||!row.organization_id||!row.sync_key||!row.party_ref||!auth||!auth.access_token||!auth.refresh_token||!auth.user||!auth.user.id||!auth.user.email_confirmed_at||!p)throw partyHandoffError('party_identity_mismatch','Party identity mismatch.');
    if(!config||!config.url||!config.key)throw partyHandoffError('party_session_config_missing','Party cloud configuration is missing.');
    var userId='cloud:'+row.organization_id+':'+row.sync_key+':'+row.party_ref;
    var existing=G('currentSession',null);
    /* A valid Admin (or a different Party) must be explicitly logged out before
       a new identity can replace it. A failed login therefore cannot destroy a
       valid existing session, and two Party projections cannot be merged. */
    if(existing&&existing.role==='admin')throw partyHandoffError('party_session_requires_logout','Sign out of the Admin account before opening a Party account.');
    if(existing&&existing.role==='party'&&String(existing.userId||'')!==userId){
      /* SMS/Email OTP originally created a local Party id. Restoration may
         upgrade that same local partyId to its scoped cloud identity, but two
         different parties (or two different cloud ledgers) are never merged. */
      var localId=String(existing.userId||'');
      var sameLocalParty=localId.indexOf('cloud:')!==0&&String(existing.partyId||'')===String(p.id||'');
      if(!sameLocalParty)throw partyHandoffError('party_session_requires_logout','Sign out of this Party account before opening another Party account.');
    }
    var expiresAt=Number(auth.expires_at)||Date.now()+Number(auth.expires_in||3600)*1000;
    var savedAuth={access_token:auth.access_token,refresh_token:auth.refresh_token,expires_at:expiresAt,user_id:auth.user.id,phone:p.mobile||'',email:ownMail,portal:true,supabaseUrl:String(config.url).replace(/\/+$/,''),publishableKey:config.key};
    if(auth.authMode)savedAuth.authMode=auth.authMode;else if(separate)savedAuth.authMode='party_password';
    var transaction=window.AYMSessionTransaction;
    /* All operations in this block are checked and synchronous. If any one
       fails, run() restores the complete snapshot before the dialog reopens. */
    transaction.remove(localStorage,'fm_session_v1');
    transaction.remove(localStorage,'aym_supabase_ledger_session_v1');
    window.aymSupabaseLedgerAuth=null;window.aymSupabaseCloudAuthorized=false;
    transaction.write(sessionStorage,'aym_phone_auth_v1',JSON.stringify(savedAuth));
    transaction.remove(localStorage,'aym_phone_auth_v1');
    transaction.write(localStorage,'aym_login_door_v1','party');
    S.email=ownMail;S.phoneAuthConfig=config;S.phoneAuth=auth;S.emailAuth=auth;S.mobile=p.mobile||'';
    applyPartyProjection(data);
    var user={id:userId,role:'party',partyId:p.id,name:p.name||'Party',username:p.mobile||S.email,email:S.email,authProvider:'supabase-party-cloud',emailVerified:true};
    if(SET('users',[user])===false)throw partyHandoffError('party_session_commit_failed','Party user state could not be committed.');
    window.aymPartyReadOnlyCloud=true;
    var pwField=q('#loginPassword');if(pwField)pwField.value='';
    var errField=q('#loginError');if(errField)errField.textContent='';
    /* Verify the persisted shape before exposing the app shell. Email Cloud
       intentionally has no fm_session_v1: its tab-scoped auth is the restore
       credential, while the active in-memory session is checked by loginAs. */
    var persisted=JSON.parse(sessionStorage.getItem('aym_phone_auth_v1')||'null');
    if(!persisted||persisted.portal!==true||persisted.access_token!==savedAuth.access_token||persisted.refresh_token!==savedAuth.refresh_token||persisted.user_id!==savedAuth.user_id||localStorage.getItem('aym_login_door_v1')!=='party'||localStorage.getItem('fm_session_v1')!==null||localStorage.getItem('aym_supabase_ledger_session_v1')!==null)throw partyHandoffError('party_session_commit_failed','Party session read-back did not match.');
    // Do not dismiss the verified-email dialog until the Party session has been
    // committed and the app shell is visible. If session setup fails, the OTP
    // verifier still has a live dialog in which to report the error.
    S.handoffCancel=null;
    loginAs(user,'Email Cloud');
    var active=G('currentSession',null);
    if(!active||active.role!=='party'||String(active.userId||'')!==userId)throw partyHandoffError('party_session_commit_failed','Party active session read-back did not match.');
    /* Every session read-back is complete before the verified-email dialog is
       dismissed. Delayed initializers also carry this exact login generation. */
    close();
    var loginGeneration=active.loggedAt;
    /* A Cloud Party reads their own books; only the write path is hidden.
       Messages and the guarantor-change form are served by the projection and
       the secured online inbox, so both stay reachable. */
    ['fabAddEntry'].forEach(function(id){var el=q('#'+id);if(el)el.classList.add('is-hidden');});
    var messagesNav=q('#navMessages');
    if(messagesNav&&messagesNav.querySelector('span'))messagesNav.querySelector('span').textContent='સંદેશ / વિનંતી';
    // Keep the OTP task short so the browser can paint the newly opened app.
    // Refresh secondary Party panels after the dashboard is on screen.
    setTimeout(function(){
      var active=G('currentSession');
      if(active&&active.role==='party'&&String(active.userId||'')===String(user.id||'')&&active.loggedAt===loginGeneration)refreshPartyViews();
    },250);
    toast('તમારો પોતાનો cloud હિસાબ મળ્યો. આ view ફક્ત વાંચવા માટે છે.');
    return true;
  }
  function adoptPartyCloud(row,auth){
    var config=arguments[2],tx=arguments[3],owned=!tx;
    try{if(!tx)tx=beginPartyHandoff();}catch(e){return Promise.reject(e);}
    var work=function(){return Promise.resolve().then(function(){return typeof row==='function'?row():row;}).then(function(resolved){return commitPartyCloud(resolved,auth,config||S.phoneAuthConfig,tx);});};
    /* A caller that already owns a transaction (restore/OTP) wraps this work in
       AYMSessionTransaction.run itself; the public API owns one otherwise. */
    return owned?window.AYMSessionTransaction.run(tx,work):work();
  }
  window.AYMPO = {
    adoptPartyRow: function(row,auth,config){
      return adoptPartyCloud(row,auth,config);
    },
    createPartyRegistrationInvite: async function(tokenHash){
      if(typeof isAdmin!=='function'||!isAdmin())throw new Error('Admin sign-in required.');
      var auth=await supabaseEnsureAdmin(),syncKey=String(cloudCfg.supabaseSyncKey||'main').trim()||'main';
      var response=await fetch(supabaseBaseUrl()+'/rest/v1/rpc/aym_create_party_registration_invite',{
        method:'POST',headers:Object.assign({},supabaseHeaders(),{'Content-Type':'application/json'}),
        body:JSON.stringify({p_organization_id:auth.organizationId,p_sync_key:syncKey,p_token_hash:String(tokenHash||'')})
      });
      var result=await response.json().catch(function(){return null;});
      if(!response.ok)throw new Error(result&&result.message||'Party registration link could not be created ('+response.status+').');
      return result;
    },
    registerPartyByInvite: async function(tokenHash,profile,emailSession){
      if(!emailSession||!emailSession.access_token)throw new Error('Email OTP verification is required.');
      var config=await phoneAuthConfig();
      var response=await fetch(config.url+'/rest/v1/rpc/aym_register_party_by_invite',{
        method:'POST',headers:{apikey:config.key,Authorization:'Bearer '+emailSession.access_token,'Content-Type':'application/json'},
        body:JSON.stringify({p_token_hash:String(tokenHash||''),p_name:profile.name,p_mobile:profile.mobile,p_father_name:profile.fatherName,p_address:profile.address,p_occupation:profile.occupation||'',p_birth_date:profile.birthDate||null})
      });
      var result=await response.json().catch(function(){return null;});
      if(!response.ok){
        var aymRegMsg=result&&result.message||('Party registration failed ('+response.status+').');
        throw new Error(typeof window.aymPartyErrorText==='function'?window.aymPartyErrorText(aymRegMsg):aymRegMsg);
      }
      return result;
    },
    submitPartyRequest: async function(subject,message){
      var current=CS();
      if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)throw new Error('Party cloud sign-in required.');
      var saved;try{saved=phoneAuthRead();}catch(e){}
      if(!saved||!saved.refresh_token)throw new Error('Please sign in again to submit a request.');
      var config=await phoneAuthConfig();
      if(saved.supabaseUrl!==config.url||saved.publishableKey!==config.key)throw new Error('Cloud configuration changed. Please sign in again.');
      var auth=S.phoneAuth||{access_token:saved.access_token,refresh_token:saved.refresh_token,expires_in:Math.max(1,Math.floor(((saved.expires_at||0)-Date.now())/1000))};
      var refreshed=!saved.expires_at||saved.expires_at<Date.now()+60000;
      if(refreshed)auth=await phoneAuthRequest(config,'token?grant_type=refresh_token',{refresh_token:saved.refresh_token});
      var authResponse=await fetch(config.url+'/auth/v1/user',{headers:{apikey:config.key,Authorization:'Bearer '+auth.access_token},cache:'no-store'});
      var authUser=await authResponse.json().catch(function(){return null;});
      if(!authResponse.ok||!partyEmailIdentity(Object.assign({},auth,{user:authUser}),authUser&&authUser.email))throw new Error('Verified session expired. Sign in again.');
      auth.user=authUser;S.phoneAuth=auth;S.emailAuth=auth;S.phoneAuthConfig=config;S.email=nMail(authUser.email);if(refreshed&&!savePhoneAuthSession())throw new Error('Party session could not be saved. Sign in again.');
      var identity=String(current.userId||'').split(':');
      if(identity.length<4||identity[0]!=='cloud')throw new Error('Party ledger identity is invalid.');
      var org=identity[1],partyRef=identity[identity.length-1],syncKey=identity.slice(2,-1).join(':');
      var response=await fetch(config.url+'/rest/v1/rpc/aym_submit_party_request',{method:'POST',headers:{apikey:config.key,Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_organization_id:org,p_sync_key:syncKey,p_party_ref:partyRef,p_subject:String(subject||''),p_message:String(message||'')})});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok)throw new Error(result&&result.message||'Request submit failed ('+response.status+').');
      return result;
    },
    listAdminPartyRequests: async function(){
      if(typeof isAdmin!=='function'||!isAdmin())throw new Error('Admin sign-in required.');
      var auth=await supabaseEnsureAdmin();
      var response=await fetch(supabaseBaseUrl()+'/rest/v1/aym_party_requests?select=id,organization_id,sync_key,party_ref,party_name,party_email,subject,message,status,created_at,updated_at&organization_id=eq.'+encodeURIComponent(auth.organizationId)+'&order=created_at.desc&limit=100',{headers:supabaseHeaders(),cache:'no-store'});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok||!Array.isArray(result))throw new Error(result&&result.message||'Could not load Party requests ('+response.status+').');
      return result;
    },
    updateAdminPartyRequest: async function(id,status){
      if(typeof isAdmin!=='function'||!isAdmin())throw new Error('Admin sign-in required.');
      if(['new','reviewing','resolved'].indexOf(status)<0)throw new Error('Invalid request status.');
      var auth=await supabaseEnsureAdmin();
      var response=await fetch(supabaseBaseUrl()+'/rest/v1/aym_party_requests?id=eq.'+encodeURIComponent(id)+'&organization_id=eq.'+encodeURIComponent(auth.organizationId),{method:'PATCH',headers:Object.assign({},supabaseHeaders(),{Prefer:'return=minimal'}),body:JSON.stringify({status:status})});
      if(!response.ok){var result=await response.json().catch(function(){return null;});throw new Error(result&&result.message||'Could not update request ('+response.status+').');}
      return true;
    },
    restorePartyCloud: function(){
      var existingSession=G('currentSession',null);
      /* Keep Admin sessions untouched, but refresh an already-open Party portal
         from the authenticated RPC on every app launch. This prevents a QR-opened
         app from continuing to show yesterday's local Party snapshot. */
      if(existingSession&&existingSession.role!=='party')return Promise.resolve(false);
      var saved;try{saved=phoneAuthPeek();}catch(e){saved=null;}
      if(!saved||!saved.portal)return Promise.resolve(false);
      /* an Admin signed in on this browser: their session must not open a Party dashboard */
      try{if(localStorage.getItem('aym_login_door_v1')==='admin')return Promise.resolve(false);}catch(de){return Promise.resolve(false);}
      var tx;
      try{tx=beginPartyHandoff();}catch(e){return Promise.reject(e);}
      return window.AYMSessionTransaction.run(tx,async function(){
        /* The migrating read is inside the snapshot boundary. */
        saved=phoneAuthRead();
        if(!saved||!saved.portal)throw partyHandoffError('party_session_storage_failed','Party session storage could not be read.');
        var config=await phoneAuthConfig();
        if(saved.supabaseUrl!==config.url||saved.publishableKey!==config.key)throw partyHandoffError('party_session_config_changed','Party cloud configuration changed. Sign in again.');
        var auth=saved;
        if(!saved.expires_at||saved.expires_at<Date.now()+60000)auth=await phoneAuthRequest(config,'token?grant_type=refresh_token',{refresh_token:saved.refresh_token});
        var during=G('currentSession',null);
        if(during&&during.role!=='party')throw partyHandoffError('party_session_requires_logout','The active account changed during Party restoration.');
        var response=await fetch(config.url+'/auth/v1/user',{headers:{apikey:config.key,Authorization:'Bearer '+auth.access_token},cache:'no-store'}),user=await response.json().catch(function(){return null;});
        if(!response.ok||!user){var expired=partyHandoffError('party_session_expired','Session expired. Sign in again.');expired.status=response.status;throw expired;}
        auth.user=user;
        if(!partyEmailIdentity(auth,user.email))throw partyHandoffError('party_identity_mismatch','Verified email required.');
        var beforeCommit=G('currentSession',null);
        if(beforeCommit&&beforeCommit.role!=='party')throw partyHandoffError('party_session_requires_logout','The active account changed during Party restoration.');
        S.email=nMail(user.email);S.phoneAuthConfig=config;S.phoneAuth=auth;S.emailAuth=auth;
        return finishPartyCloudLogin(auth,tx);
      }).catch(function(e){
        var msg=String(e&&e.message||'');
        /* GoTrue answers a dead refresh token in its own English ("Invalid Refresh Token: …") — API text, never member copy. A refused session says so in the login card's language; a drop keeps its own wording; anything else falls through raw. */
        if((e&&e.code==='party_session_expired')||(e&&e.status>=400&&e.status<500&&/refresh[_ ]?token|invalid[_ ]?grant|session expired|not found|revoked/i.test(msg))){
          toast(loginText('Your session has ended — sign in again.','તમારું સેશન સમાપ્ત થયું છે — ફરી લોગિન કરો.','आपका सत्र समाप्त हो गया — फिर से लॉगिन करें।'));
        }else if(/failed to fetch|network|load failed/i.test(msg)){
          toast(phoneAuthMessage(e));
        }else{
          toast(msg||'Party cloud sign-in failed.');
        }
        return false;
      });
    },
    clearAfterGlobalReset: function(){
      ['entries','parties','categories','loanForms','moduleRecords','customModules','messages','guarantorChangeForms'].forEach(function(k){ SET(k, []); });
      SET('users', (G('users', []) || []).filter(function(u){ return u && u.role === 'admin'; }));
      loginHistory = [];
      try { if (window.aymTombReset) window.aymTombReset(); } catch(e) {}
      try { if (window.aymRecycleReset) window.aymRecycleReset(); } catch(e) {}
      try { persistAll(); } catch(e) {}
      window.aymGuarantorDirectory = null;
      window.aymPartyReadOnlyCloud = false;
      try { phoneAuthRemove(); } catch(e) {}
      try { var storageKeys=G('S',{}); if(storageKeys.session)localStorage.removeItem(storageKeys.session); } catch(e) {}
      try { window.dispatchEvent(new CustomEvent('aym:global-reset')); } catch(e) {}
      return true;
    },
    applyPartyLiveRow: function(row){
      var cs=G('currentSession');
      if(window.__aymSessionTransitionBlocked===true||!cs||cs.role!=='party'||!window.aymPartyReadOnlyCloud||!row||!row.data)return false;
      var parts=String(cs.userId||cs.id||'').split(':');
      if(parts[0]==='cloud'){
        if(parts.length<4||String(row.organization_id||'')!==parts[1]||String(row.sync_key||'')!==parts.slice(2,-1).join(':')||String(row.party_ref||'')!==parts[parts.length-1])return false;
      }else if(!cs.partyId||String(cs.partyId)!==String(row.party_ref||''))return false;
      var data=row.data,parties=Array.isArray(data.parties)?data.parties:[],p=parties.find(function(item){return item&&String(item.id)===String(row.party_ref||'');});
      if(!p)return false;
      applyPartyProjection(data);
      cs.name=p.name||cs.name;
      window.aymPartyLastLiveSyncAt=row.updated_at||new Date().toISOString();
      refreshPartyViews();
      return true;
    },
    version: '1.1',
    start: function () { startPartyRegistration(); },
    forgot: function () { stepForgot(); },
    loginWithOtp: function (mobile) { stepPhoneLogin(mobile || ''); },
    loginWithPhone: function (mobile) { stepPhoneLogin(mobile); },
    signOutPhone: signOutPhone,
    changeEmail: function () { stepChangeEmail(); },
    changePassword: function () { stepChangePassword(); },
    smsSettings: function () { stepSmsSettings(); },
    accountInfo: function (pid) { adminInfo(pid); },
    decorate: function () { decoratePartyList(); },
    profileBox: function () { ensureProfileBox(); },
    loginAs: loginAs,
    live: live,
    smsLive: smsLive
  };

  /* Boot, bfcache and visibility handlers can all ask for the same Party
     restoration. Share the in-flight promise so a slow auth/RPC read cannot
     be duplicated and an older response cannot win a race with a newer one. */
  var aymPartyRestoreOriginal = window.AYMPO.restorePartyCloud;
  window.AYMPO.restorePartyCloud = function () {
    if (window.__aymPartyCloudRestorePromise) return window.__aymPartyCloudRestorePromise;
    var self = this, args = arguments, promise;
    /* Invoke the original now, not in a later microtask: its transaction must
       close generic providers before any boot timer or visibility handler runs. */
    try { promise = Promise.resolve(aymPartyRestoreOriginal.apply(self, args)); }
    catch (e) { promise = Promise.reject(e); }
    window.__aymPartyCloudRestorePromise = promise;
    var clear = function () {
      if (window.__aymPartyCloudRestorePromise === promise) window.__aymPartyCloudRestorePromise = null;
    };
    promise.then(clear, clear);
    return promise;
  };

  setTimeout(handlePartyEmailLink, 1000);
  setTimeout(function(){if(new URLSearchParams(location.search).has('party_invite'))startPartyRegistration();},1800);
  function boot() { injectLinks(); hookApp(); decoratePartyList(); ensureProfileBox(); }
  boot();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  window.addEventListener('load', function () { boot(); setTimeout(boot, 800); });
  [200, 900, 2000, 4000].forEach(function (ms) { setTimeout(function () { try { boot(); } catch (e) {} }, ms); });
  setInterval(function () { try { injectLinks(); } catch (e) {} }, 2500);
  setInterval(function () { try { decoratePartyList(); ensureProfileBox(); } catch (e) {} }, 1200);
})();

