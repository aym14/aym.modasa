/* Restore the local Admin login from the protected Supabase ledger snapshot. */
(function () {
  'use strict';

  var boxId = 'adminRecoveryBlock';
  var buttonId = 'aymAdminRecoveryButton';

  function config() {
    try {
      if (typeof loadCloudConfig === 'function') return loadCloudConfig() || {};
      return JSON.parse(localStorage.getItem('fm_cloud_config_v1') || '{}') || {};
    } catch (_) { return {}; }
  }

  function save(value) {
    if (typeof saveCloudConfig !== 'function') throw new Error('Cloud settings are unavailable. Reload the page.');
    if (typeof cloudCfg !== 'undefined' && cloudCfg && typeof cloudCfg === 'object') {
      Object.assign(cloudCfg, value);
      value = cloudCfg;
    }
    if (saveCloudConfig(value) === false) throw new Error('Cloud settings આ deviceમાં સેવ થઈ શકાયાં નહીં. Storage space તપાસો અને ફરી પ્રયાસ કરો.');
  }

  function explain(error) {
    var message = String(error && error.message || '');
    if (/failed to fetch|network|load failed/i.test(message)) return 'Supabase સાથે જોડાઈ શકાતું નથી. ઇન્ટરનેટ તપાસો.';
    return message || 'Admin account restore થઈ શક્યું નહીં.';
  }

  /* Paint the injected link in the chosen language. `window.aymTranslate` is the page's one
     entry point; when it is missing (another page embeds this file) the Gujarati text stays. */
  var painting = false;

  function paint(button) {
    if (!button || painting) return;
    var label = button.querySelector('.aym-recovery-label');
    if (!label) return;
    var source = label.getAttribute('data-aym-source');
    if (!source) { source = label.textContent; label.setAttribute('data-aym-source', source); }
    var out = source;
    try { if (typeof window.aymTranslate === 'function') out = window.aymTranslate(source) || source; } catch (e) {}
    /* `addUi` runs from a MutationObserver that watches attributes, so writing the label would
       call it again — and an unconditional write would loop forever. Write only on a real change,
       and never run `addUi` from here. */
    if (label.textContent === out) return;
    painting = true;
    try { label.textContent = out; } finally { painting = false; }
  }

  /* ભાષા બદલાય ત્યારે આ લિંક પોતાની જાતે ફરી રંગાય — પાનું ફરી લોડ કરવાની જરૂર નહીં. */
  function watchLanguage() {
    if (watchLanguage.done) return;
    watchLanguage.done = true;
    var repaint = function () { paint(document.getElementById(buttonId)); };
    try {
      document.addEventListener('aym:languagechange', repaint);
      window.addEventListener('aym:languagechange', repaint);
    } catch (e) {}
  }

  function addUi() {
    if (painting) return;
    var existingBtn = document.getElementById(buttonId);
    var loginOverlay = document.getElementById('loginOverlay');
    if (existingBtn && !existingBtn.hidden && loginOverlay && loginOverlay.classList.contains('is-hidden')) return;
    document.querySelectorAll('[data-login-role]').forEach(function (tab) {
      if (tab.dataset.aymRecoveryWatch) return;
      tab.dataset.aymRecoveryWatch = '1';
      tab.addEventListener('click', function () { window.setTimeout(addUi, 0); });
    });
    var login = document.getElementById('loginFormBlock');
    if (!login) return;
    var button = document.getElementById(buttonId);
    if (!button) {
      button = document.createElement('button');
      button.id = buttonId;
      button.type = 'button';
      /* v1.2.124: this used to be a full-width box above LOG IN, which made the single login
         card look like it offered a second login. It is one option among the help links now —
         same size and colour as the Party pair, with a divider between them. */
      /* v1.2.127 — the label is the page's own sentence, painted through the translator, so an
         English or Hindi card shows this link in English or Hindi like every other help link.
         Built here once; a later language switch repaints it through `aymApplyLang` below. */
      var label = document.createElement('span');
      label.className = 'aym-recovery-label';
      label.textContent = 'Admin ખાતું પાછું લાવવું છે? ઈમેલ OTPથી રિસ્ટોર કરો';
      button.appendChild(document.createElement('i')).className = 'fas fa-key';
      button.lastChild.setAttribute('aria-hidden', 'true');
      button.appendChild(label);
      paint(button);
      var links = login.querySelector('.login-links');
      /* The Admin-restore option sits at the END of the help row: `Set / Reset Party Password`,
         `Need help?` and `Forgot password?` keep the top, so the row reads password → help →
         admin restore. It is still one option among the help links, only in the last slot. */
      if (links) links.appendChild(button);
      else login.appendChild(button);
      button.addEventListener('click', openPanel);
      wireBox();
    }
    /* the card no longer switches the identity field to a tel box in Party mode, so the older
       "hide this while Party login is showing" test never fired — and an Admin who cannot find
       their account is exactly who needs this, whatever the field holds */
    button.hidden = false;
  }

  /* v1.2.127: the box is the login card's own markup (`#adminRecoveryBlock`, right beside
     `#forgotFormBlock`), so opening it is the same visibility changes `showForgotForm()` does, and
     the box's own `લોગિન પર પાછા` link closes it through `showLoginForm()`. Nothing is built here
     any more — the labels are on the page before boot finishes, and the card's field, button and
     link-row styles reach the box without a rule of its own. The `?v=` pin in index.html is what
     keeps this file and that markup in step. */
  function openPanel() {
    var box = document.getElementById(boxId);
    if (!box) return;
    var loginForm = document.getElementById('loginFormBlock');
    if (loginForm) loginForm.classList.add('is-hidden');
    ['signupFormBlock', 'forgotFormBlock', 'verifyMobileBlock'].forEach(function (id) {
      var other = document.getElementById(id);
      if (other) other.classList.add('is-hidden');
    });
    box.classList.remove('is-hidden');
    var email = document.getElementById('aymAdminRecoveryEmail');
    var otp = document.getElementById('aymAdminRecoveryOtp');
    var wrap = document.getElementById('aymAdminRecoveryOtpWrap');
    var send = document.getElementById('aymAdminRecoverySend');
    var verify = document.getElementById('aymAdminRecoveryVerify');
    if (otp) otp.value = '';
    if (wrap && !wrap.hidden) wrap.hidden = true;
    if (verify && !verify.hidden) verify.hidden = true;
    if (send && send.hidden) send.hidden = false;
    if (email) email.value = String(config().supabaseAdminEmail || '').trim();
    setStatus('', false);
    if (email) email.focus();
  }

  function wireBox() {
    var send = document.getElementById('aymAdminRecoverySend');
    var verify = document.getElementById('aymAdminRecoveryVerify');
    if (send && !send.dataset.aymRecoveryWire) {
      send.dataset.aymRecoveryWire = '1';
      send.addEventListener('click', sendOtp);
    }
    if (verify && !verify.dataset.aymRecoveryWire) {
      verify.dataset.aymRecoveryWire = '1';
      verify.addEventListener('click', verifyOtp);
    }
  }

  function setStatus(message, isError) {
    var status = document.getElementById('aymAdminRecoveryStatus');
    if (!status) return;
    var out = message || '';
    try { if (out && typeof window.aymTranslate === 'function') out = window.aymTranslate(out) || out; } catch (_) {}
    if (status.textContent !== out) status.textContent = out;
    /* the card's error look is a class, and this module's own observer watches class — so the class
       is written only when the state actually changes, the same rule that stopped the boot loop */
    if (status.classList.contains('login-error') !== isError) status.classList.toggle('login-error', isError);
  }

  async function sendOtp() {
    var cfg = config();
    var email = String(document.getElementById('aymAdminRecoveryEmail').value || '').trim().toLowerCase();
    if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
      setStatus('Cloud configuration નથી. જૂના Admin deviceમાંથી વિશ્વાસપાત્ર Join QRથી આ device જોડો.', true);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatus('નોંધાયેલ Admin email સાચું લખો.', true);
      return;
    }
    var send = document.getElementById('aymAdminRecoverySend');
    send.disabled = true;
    try {
      var response = await fetch(String(cfg.supabaseUrl).replace(/\/+$/, '') + '/auth/v1/otp', {
        method: 'POST',
        headers: { apikey: cfg.supabaseAnonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, create_user: false })
      });
      var result = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(result.msg || result.message || 'Email OTP મોકલી શકાયો નહીં (' + response.status + ').');
      cfg.provider = 'supabase';
      cfg.supabaseAdminEmail = email;
      save(cfg);
      document.getElementById('aymAdminRecoveryOtpWrap').hidden = false;
      document.getElementById('aymAdminRecoveryVerify').hidden = false;
      setStatus('OTP મોકલ્યો. emailમાંથી code દાખલ કરો.', false);
      document.getElementById('aymAdminRecoveryOtp').focus();
    } catch (error) {
      setStatus(explain(error), true);
    } finally {
      send.disabled = false;
    }
  }

  async function verifyOtp() {
    var cfg = config();
    var previousAutoSync = null;
    var email = String(document.getElementById('aymAdminRecoveryEmail').value || '').trim().toLowerCase();
    var otp = String(document.getElementById('aymAdminRecoveryOtp').value || '').replace(/\D/g, '');
    if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
      setStatus('Cloud configuration નથી. જૂના Admin deviceમાંથી વિશ્વાસપાત્ર Join QRથી આ device જોડો.', true);
      return;
    }
    if (!/^\d{6,10}$/.test(otp)) { setStatus('Emailમાં આવેલો 6 થી 10 અંકનો OTP દાખલ કરો.', true); return; }
    var verify = document.getElementById('aymAdminRecoveryVerify');
    verify.disabled = true;
    try {
      var response = await fetch(String(cfg.supabaseUrl).replace(/\/+$/, '') + '/auth/v1/verify', {
        method: 'POST',
        headers: { apikey: cfg.supabaseAnonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, token: otp, type: 'email' })
      });
      var auth = await response.json().catch(function () { return {}; });
      if (!response.ok || !auth.access_token || !auth.user || !auth.user.id) throw new Error(auth.msg || auth.message || 'OTP ચકાસણી નિષ્ફળ. ફરી પ્રયાસ કરો.');
      if (String(auth.user.email || '').trim().toLowerCase() !== email) throw new Error('OTP ચકાસાયેલ email સાથે મેળ ખાતો નથી. ફરી પ્રયાસ કરો.');
      if (typeof supabaseSaveSession !== 'function' || typeof supabaseEnsureAdmin !== 'function' || typeof supabaseFetchRow !== 'function') {
        throw new Error('Admin cloud restore service ઉપલબ્ધ નથી. પેજ ફરી લોડ કરો.');
      }
      supabaseSaveSession(auth);
      var admin = await supabaseEnsureAdmin();
      cfg = config();
      previousAutoSync = !!cfg.autoSync;
      cfg.provider = 'supabase';
      cfg.autoSync = true;
      cfg.supabaseAdminEmail = email;
      cfg.supabaseOrganizationId = admin.organizationId;
      cfg.supabaseTable = cfg.supabaseTable || 'aym_cloud_ledger_snapshots';
      save(cfg);
      var row = await supabaseFetchRow();
      if (!row || !row.data) throw new Error('Supabase Admin membership ચકાસાઈ, પરંતુ આ organizationની “main” sync key માટે cloud Ledger snapshot નથી. જૂના Admin deviceમાં સેટિંગ → Cloud ખોલી Auto Sync ચાલુ કરો અને Sync Now સફળ થાય તેની ખાતરી કરો. ત્યારબાદ અહીં OTPથી ફરી account restore કરો.');
      if (typeof window.aymLoginCloudPull !== 'function' || !await window.aymLoginCloudPull()) {
        throw new Error('Ledger snapshot મળ્યો, પણ આ device પર account restore ન થઈ શક્યું. જૂના Admin deviceનું Cloud Sync તપાસો.');
      }
      var usersList = typeof users !== 'undefined' && Array.isArray(users) ? users : [];
      if (!usersList.some(function (user) { return user && user.role === 'admin'; })) {
        throw new Error('Cloud data restore થયું, પણ તેમાં Admin login account નથી. જૂના Admin device પર sync ચલાવો.');
      }
      document.getElementById('aymAdminRecoveryOtp').value = '';
      setStatus('✅ Admin access અને login accounts restore થયા. હવે તમારું પહેલાંનું Admin username/password નાખીને Log in કરો.', false);
      /* the password box's last step leaves one way forward, and so does this: no second attempt
         after a restore, just `લોગિન પર પાછા` under the message */
      var sendDone = document.getElementById('aymAdminRecoverySend');
      if (sendDone && !sendDone.hidden) sendDone.hidden = true;
      var loginError = document.getElementById('loginError');
      if (loginError) loginError.textContent = '';
    } catch (error) {
      if (previousAutoSync !== null) {
        try { cfg = config(); cfg.autoSync = previousAutoSync; cfg.autoSyncUserOff = !previousAutoSync; save(cfg); } catch (_) {}
      }
      if (typeof supabaseClearSession === 'function') supabaseClearSession();
      setStatus(explain(error), true);
    } finally {
      verify.disabled = false;
    }
  }

  addUi();
  watchLanguage();
  document.addEventListener('DOMContentLoaded', addUi, { once: true });
  window.setTimeout(addUi, 250);
  window.setTimeout(addUi, 1000);
  var observerOpts = { childList: true, subtree: true, attributes: true, attributeFilter: ['type', 'class', 'aria-selected'] };
  var observerTarget = document.getElementById('loginOverlay') || document.body;
  var recoveryObserver = new MutationObserver(function () {
    var overlay = document.getElementById('loginOverlay');
    if (overlay && observerTarget !== overlay) {
      recoveryObserver.disconnect();
      observerTarget = overlay;
      recoveryObserver.observe(overlay, observerOpts);
    }
    addUi();
  });
  recoveryObserver.observe(observerTarget, observerOpts);
})();
