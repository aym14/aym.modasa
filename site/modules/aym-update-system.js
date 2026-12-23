
/* ================= એપ અપડેટ સિસ્ટમ =================
   1) વેબ/PWA: Service Worker નવું વર્ઝન લાવે → "અપડેટ કરો" (રિલોડ)
   2) version.json તપાસ: નવો code મળે તો પટ્ટી
      • Android એપમાં → નવું APK ડાઉનલોડ + ઇન્સ્ટોલર
      • વેબમાં → ફક્ત રિલોડ
   3) સેટિંગ્સ → અપડેટ માં જાતે તપાસી શકાય + લિંક સેટ કરી શકાય
 બધું try/catch માં — એપના બીજા કામમાં દખલ નહીં. */
(function () {
var APP = { version: '1.2.206', code: 206 };
  window.AYM_APP = APP;
  /* Android એપમાં મૂળ લિંક મૂકવી હોય તો અહીં લખો (ખાલી = એપ જ્યાં છે ત્યાં version.json) */
  window.AYM_UPDATE_URL = '';

  var K_URL = 'fm_update_url_v1', K_SEEN = 'fm_update_seen_v1',
      K_AUTO = 'fm_update_auto_v1', K_TRIED = 'fm_update_tried_v1';
  var remote = null, bar = null, swBarShown = false, reloading = false;

  /* ઓટો અપડેટ: ડિફોલ્ટ ચાલુ — પૂછ્યા વગર જ અપડેટ થાય */
  function autoOn() {
    try { var v = localStorage.getItem(K_AUTO); return v === null ? true : v === '1'; } catch (e) { return true; }
  }
  function setAuto(on) { lsSet(K_AUTO, on ? '1' : '0'); }

  function ls(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function native() { try { return window.AndroidBridge || null; } catch (e) { return null; } }
  function toast(m) { try { if (typeof showToast === 'function') showToast(m); } catch (e) {} }
  function updateUrl() {
    var u = (ls(K_URL) || window.AYM_UPDATE_URL || '').trim();
    /* Real sibling version.json first. check() already falls back to the
       embedded aymVersionJson when that request fails (single-file/offline). */
    if (!u) u = './version.json';
    return u;
  }
  function abs(path, base) { try { return new URL(path, base).href; } catch (e) { return path; } }

  /* ---------- પટ્ટી ---------- */
  function removeBar() {
    if (!bar) return;
    bar.classList.remove('in');
    var b = bar; bar = null;
    setTimeout(function () { if (b && b.parentNode) b.parentNode.removeChild(b); }, 200);
  }
  function showBar(opts) {
    removeBar();
    if (bar) return;
    bar = document.createElement('div');
    bar.id = 'aymUpdateBar';
    var notes = (opts.notes || '').trim();
    if (notes.length > 120) notes = notes.slice(0, 118) + '…';
    var btns = opts.quiet ? '' :
      '<div class="au-btns"><button type="button" class="au-go">' + (opts.action || 'અપડેટ કરો') + '</button>' +
      '<button type="button" class="au-no">પછી</button></div>';
    bar.innerHTML =
      '<div class="au-ic">🔄</div>' +
      '<div class="au-tx"><b>' + (opts.title || 'નવું વર્ઝન ઉપલબ્ધ છે') + '</b>' +
      '<span>' + (opts.text || '') + '</span>' +
      (notes ? '<small>' + notes + '</small>' : '') + '</div>' + btns;
    if (opts.quiet) bar.classList.add('au-quiet');
    document.body.appendChild(bar);
    requestAnimationFrame(function () { if (bar) bar.classList.add('in'); });
    var go = bar.querySelector('.au-go'), no = bar.querySelector('.au-no');
    if (go) go.addEventListener('click', function () {
      if (opts.onAction) opts.onAction(); else doUpdate();
    });
    if (no) no.addEventListener('click', function () {
      if (opts.remember !== false && opts.version) lsSet(K_SEEN, String(opts.version));
      removeBar();
    });
    if (opts.quiet && opts.hideAfter) setTimeout(removeBar, opts.hideAfter);
  }

  /* ---------- અપડેટ ક્રિયા ---------- */
  function doUpdate() {
    var n = native();
    var apk = remote && remote.apk ? abs(remote.apk, remote.base) : '';
    if (n && apk) {
      try {
        if (typeof n.installUpdate === 'function') {
          n.installUpdate(apk);
          toast('⬇️ નવું વર્ઝન ડાઉનલોડ થાય છે…');
          return;
        }
      } catch (e) {}
      try { window.open(apk, '_blank', 'noopener,noreferrer'); return; } catch (e) {}
    }
    /* વેબ / PWA — નવી ફાઇલ મેળવીને રિલોડ */
    reloading = true;
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.getRegistration().then(function (r) {
          if (r && r.waiting) { r.waiting.postMessage('skip-waiting'); }
          setTimeout(function () { location.reload(); }, 350);
        }).catch(function () { location.reload(); });
        setTimeout(function () { location.reload(); }, 1200);
      } else {
        location.reload();
      }
    } catch (e) { location.reload(); }
  }

  /* ---------- ઓટો અપડેટ (પૂછ્યા વગર) ---------- */
  var pendingReload = false, reloadTries = 0;

  /* વાપરનાર કંઈ લખતો હોય કે પોપઅપ ખુલ્લું હોય તો રિલોડ ન કરવો (ડેટા બચે) */
  function safeToReload() {
    try {
      if (document.visibilityState !== 'visible') return true;
      var el = document.activeElement;
      if (el) {
        var tag = (el.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;
        if (el.isContentEditable) return false;
      }
      var overlays = [].slice.call(document.querySelectorAll('.modal-overlay'));
      for (var i = 0; i < overlays.length; i++) {
        var cs = getComputedStyle(overlays[i]);
        if (cs.display !== 'none' && cs.visibility !== 'hidden') return false;
      }
      return true;
    } catch (e) { return true; }
  }

  function silentReload() {
    if (pendingReload) return;
    pendingReload = true;
    setTimeout(function tick() {
      reloadTries++;
      if (safeToReload() || reloadTries > 60) {   /* ~3 મિનિટ પછી ગમે તે થાય */
        reloading = true;
        try { location.reload(); } catch (e) {}
        return;
      }
      setTimeout(tick, 3000);
    }, 2500);
  }

  /* એક જ વર્ઝન વારંવાર ડાઉનલોડ ન થાય (6 કલાકમાં એક વાર) */
  function alreadyTried(version, windowMs) {
    try {
      var raw = localStorage.getItem(K_TRIED) || '';
      var parts = raw.split('|');
      if (parts[0] !== String(version)) return false;
      var w = windowMs || (6 * 60 * 60 * 1000);
      return (Date.now() - (parseInt(parts[1], 10) || 0)) < w;
    } catch (e) { return false; }
  }
  function markTried(version) { lsSet(K_TRIED, String(version) + '|' + Date.now()); }

  function autoApply(r) {
    var n = native();
    var apk = r && r.apk ? abs(r.apk, r.base) : '';
    /* Android એપ: APK આપમેળે ડાઉનલોડ → ઇન્સ્ટોલર ખૂલે (Android ની મંજૂરી જ સામે આવે) */
    if (n && apk && typeof n.installUpdate === 'function') {
      if (alreadyTried(r.version)) return;
      markTried(r.version);
      showBar({ quiet: true, hideAfter: 12000, title: 'નવું વર્ઝન મળ્યું — v' + r.version,
                text: 'આપમેળે ડાઉનલોડ થાય છે… પછી ઇન્સ્ટોલરમાં “Update” દબાવવું પડશે.' });
      try { n.installUpdate(apk); } catch (e) {}
      return;
    }
    /* વેબ / PWA: નવી ફાઇલ આપમેળે લોડ થાય (કામ અટકે નહીં એટલે યોગ્ય સમયે)
 નોંધ: એ જ વર્ઝન માટે 15 મિનિટમાં ફરી રિલોડ નહીં — જેથી લૂપ ન બને. */
    if (alreadyTried(r.version, 15 * 60 * 1000)) return;
    markTried(r.version);
    showBar({ quiet: true, hideAfter: 9000, title: 'નવું વર્ઝન મળ્યું — v' + r.version,
              text: 'આપમેળે અપડેટ થશે…' });
    silentReload();
  }

  /* ---------- Service Worker નવું વર્ઝન ---------- */
  function watchSW() {
    if (window.__AYM_SINGLE_FILE_NO_SW || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (reloading) { reloading = false; try { location.reload(); } catch (e) {} }
    });
    navigator.serviceWorker.getRegistration().then(function (reg) {
      if (!reg) return;
      function waiting(reg) {
        if (!reg.waiting || !navigator.serviceWorker.controller || swBarShown) return;
        swBarShown = true;
        if (autoOn()) {
          /* પૂછ્યા વગર: નવું SW સક્રિય કરો અને યોગ્ય સમયે રિલોડ */
          try { reg.waiting.postMessage('skip-waiting'); } catch (e) {}
          showBar({ quiet: true, hideAfter: 8000, title: 'એપ અપડેટ થઈ રહી છે', text: 'આપમેળે નવું વર્ઝન લાગુ થાય છે…' });
          silentReload();
          return;
        }
        showBar({
          version: 'new-sw',
          title: 'નવું વર્ઝન ડાઉનલોડ થઈ ગયું છે',
          text: 'અપડેટ કરવા એપ ફરી ખોલો.',
          action: 'અપડેટ કરો',
          onAction: function () {
            try { reg.waiting.postMessage('skip-waiting'); } catch (e) {}
            reloading = true;
            setTimeout(function () { location.reload(); }, 300);
          }
        });
      }
      waiting(reg);
      reg.addEventListener('updatefound', function () { setTimeout(function () { waiting(reg); }, 1200); });
      try { reg.update(); } catch (e) {}
      setInterval(function () { try { reg.update(); } catch (e) {} }, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') { try { reg.update(); } catch (e) {} }
      });
    }).catch(function () {});
  }

  /* ---------- version.json તપાસ ---------- */
  function currentCode() {
    var n = native();
    try { if (n && typeof n.appVersionCode === 'function') { var c = parseInt(n.appVersionCode(), 10); if (c > 0) return c; } } catch (e) {}
    return APP.code;
  }
  function currentName() {
    var n = native();
    try { if (n && typeof n.appVersionName === 'function') { var v = n.appVersionName(); if (v) return String(v); } } catch (e) {}
    return APP.version;
  }
  function setStatus(txt, ok) {
    var el = document.getElementById('auStatus');
    if (!el) return;
    el.textContent = txt;
    el.classList.remove('au-status-neutral', 'au-status-error', 'au-status-success');
    el.classList.add(ok === false ? 'au-status-error' : (ok === true ? 'au-status-success' : 'au-status-neutral'));
  }
  function fillAuto() {
    var c = document.getElementById('auAutoToggle');
    var h = document.getElementById('auAutoHint');
    var hasRemoteVersionUrl = !!(ls(K_URL) || window.AYM_UPDATE_URL || '').trim();
    if (window.__AYM_SINGLE_FILE_BUILD && !hasRemoteVersionUrl) {
      if (c) { c.checked = false; c.disabled = true; }
      if (h) h.textContent = 'આ એક HTML ફાઇલ છે. નવું વર્ઝન મેળવવા નવી HTML ફાઇલથી બદલો.';
      return;
    }
    if (c) { c.disabled = false; c.checked = autoOn(); }
    if (!h) return;
    h.innerHTML = autoOn()
      ? 'ચાલુ છે: Android એપમાં નવું APK <b>આપમેળે ડાઉનલોડ</b> થશે અને Android નો ઇન્સ્ટોલર ખૂલશે (ત્યાં ફક્ત <b>“Update”</b> દબાવવું પડે — એ Android ની પોતાની મંજૂરી છે). વેબ/PWA માં એપ જાતે નવું વર્ઝન લોડ કરી લેશે.'
      : 'બંધ છે: નવું વર્ઝન આવે તો નીચે પટ્ટી આવશે અને તમે પસંદ કરીને અપડેટ કરી શકશો.';
  }
  function fillPanel() {
    fillAuto();
    var lc = document.getElementById('auLastCheck');
    if (lc) {
      var ts = 0;
      try { ts = parseInt(localStorage.getItem('fm_update_checked_v1') || '0', 10) || 0; } catch (e) {}
      lc.textContent = ts ? ('છેલ્લે તપાસ્યું: ' + new Date(ts).toLocaleString('gu-IN')) : 'હજી તપાસ્યું નથી — “અપડેટ તપાસો” દબાવો.';
    }
    var nl = document.getElementById('auNeedLink');
    if (nl) {
      var configured = '';
      try { configured = (ls(K_URL) || window.AYM_UPDATE_URL || '').trim(); } catch (e) {}
      nl.classList.toggle('is-hidden', !(native() && !configured));
    }
    var cur = document.getElementById('auCurrentVer');
    if (cur) cur.textContent = 'v' + currentName();
    var inp = document.getElementById('auUrlInput');
    if (inp && document.activeElement !== inp) inp.value = ls(K_URL);
  }
  function check(silent) {
    /* Android એપમાં અપડેટ લિંક સેટ કરેલી ન હોય તો શાંતિથી ચૂપ રહો */
    var n = native();
    var configured = (ls(K_URL) || window.AYM_UPDATE_URL || '').trim();
    if (n && !configured) {
      setStatus('અપડેટ લિંક સેટ કરેલી નથી', null);
      if (!silent) toast('ℹ️ પહેલાં નીચે અપડેટ લિંક સેવ કરો');
      return Promise.resolve(null);
    }
    if (window.__AYM_SINGLE_FILE_BUILD && !configured) {
      var embeddedVersionEl = document.getElementById('aymVersionJson');
      try {
        var embeddedVersion = embeddedVersionEl ? JSON.parse(embeddedVersionEl.textContent) : null;
        if (embeddedVersion) {
          remote = { version: String(embeddedVersion.version || currentName()), code: parseInt(embeddedVersion.code || embeddedVersion.versionCode || currentCode(), 10) || currentCode(), notes: String(embeddedVersion.notes || ''), apk: '', base: '' };
          window.__aymRemote = remote;
          setStatus('એક HTML ફાઇલ — અપડેટ માટે નવી HTML ફાઇલ મૂકો', true);
          return Promise.resolve(remote);
        }
      } catch (e) {}
    }    var url = updateUrl();
    if (!silent) setStatus('તપાસી રહ્યા છીએ…', null);
    return fetch(url + (url.indexOf('?') >= 0 ? '&' : '?') + '_=' + Date.now(), { cache: 'no-store' })
      .catch(function (err) { return { ok: false, __err: err }; })
      .then(function (r) {
        if (r && r.ok) return r;
        var el = document.getElementById('aymVersionJson');
        if (el) return { ok: true, json: function () { return JSON.parse(el.textContent); } };
        if (r && r.__err) throw r.__err;
        return r; })
      .then(function (r) {
        if (!r.ok) { try { aymLog('update', 'version.json HTTP ' + r.status, updateUrl()); } catch (e) {} throw new Error('HTTP ' + r.status); }
        return r.json();
      })
      .then(function (j) {
        try { localStorage.setItem('fm_update_checked_v1', String(Date.now())); } catch (e) {}
        remote = {
          version: String(j.version || ''),
          code: parseInt(j.code || j.versionCode || 0, 10) || 0,
          notes: String(j.notes || ''),
          apk: String(j.apk || ''),
          base: abs(url, location.href)
        };
        window.__aymRemote = remote;
        var cur = currentCode();
        if (remote.code > cur) {
          setStatus('નવું વર્ઝન ઉપલબ્ધ: v' + remote.version, false);
          if (autoOn()) {
            /* પૂછ્યા વગર જ અપડેટ */
            autoApply(remote);
            if (!silent) toast('🔄 આપમેળે અપડેટ થાય છે… (v' + remote.version + ')');
            return remote;
          }
          if (ls(K_SEEN) !== String(remote.version)) {
            showBar({
              version: remote.version,
              title: 'નવું વર્ઝન ઉપલબ્ધ છે — v' + remote.version,
              text: native() && remote.apk ? 'અપડેટ કરતાં ડેટા જળવાય રહેશે.' : 'અપડેટ કરવા એપ ફરી ખોલો.',
              notes: remote.notes,
              action: native() && remote.apk ? 'ડાઉનલોડ કરો' : 'અપડેટ કરો'
            });
          }
          if (!silent) toast('🔄 નવું વર્ઝન ઉપલબ્ધ: v' + remote.version);
        } else {
          setStatus('તમારી એપ તાજી છે', true);
          if (!silent) toast('✅ તમારી એપ તાજી છે (v' + currentName() + ')');
        }
        return remote;
      })
      .catch(function (e) {
        try { localStorage.setItem('fm_update_checked_v1', String(Date.now())); } catch (e2) {}
        setStatus('તપાસી શકાયું નહીં', false);
        if (!silent) toast('⚠️ અપડેટ તપાસી શકાયું નહીં — લિંક/ઇન્ટરનેટ તપાસો');
        return null;
      });
  }

  /* ---------- જાહેર API ---------- */
  window.aymUpdateSetAuto = function (on) {
    setAuto(!!on);
    fillAuto();
    toast(on ? '✅ ઓટો અપડેટ ચાલુ' : '⚙️ ઓટો અપડેટ બંધ — હવે પટ્ટી આવશે');
    if (on) check(true);
  };
  window.aymUpdateCheck = function () { fillPanel(); return check(false); };
  window.aymUpdateSaveUrl = function () {
    var inp = document.getElementById('auUrlInput');
    lsSet(K_URL, inp ? inp.value.trim() : '');
    toast('✅ અપડેટ લિંક સેવ થઈ');
    check(true);
  };
  window.aymUpdateInfo = function () { return { current: currentName(), code: currentCode(), remote: remote, url: updateUrl() }; };

  /* સેટિંગ્સ ટૅબ ખૂલે ત્યારે પેનલ ભરો */
  try {
    if (typeof window.switchSettingsTab === 'function' && !window.switchSettingsTab.__aymUpd) {
      var origTab = window.switchSettingsTab;
      var wrapped = function () {
        var out = origTab.apply(this, arguments);
        try { if (arguments[0] === 'update') { fillPanel(); setTimeout(fillPanel, 60); } } catch (e) {}
        return out;
      };
      wrapped.__aymUpd = true;
      window.switchSettingsTab = wrapped;
    }
  } catch (e) {}

  /* શરૂઆતમાં જ તપાસ (એપ ખૂલ્યાના 4 સેકન્ડ પછી) + દર 30 મિનિટે */
  setTimeout(function () { fillPanel(); watchSW(); check(true); }, 4000);
  setInterval(function () { check(true); }, 30 * 60 * 1000);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      if (pendingReload && safeToReload()) { reloading = true; try { location.reload(); } catch (e) {} return; }
      if (!remote) check(true);
    }
  });
})();
