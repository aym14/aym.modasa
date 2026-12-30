/* બગ-ફિક્સ: સર્વર (SMS/લોગિન) API ફક્ત ત્યારે જ કૉલ કરો જ્યારે સેલ્ફ-હોસ્ટેડ સર્વર કોન્ફિગર થયેલું હોય.
 નહીં તો સાદા GitHub Pages / એપમાં ./api/auth/... કૉલ થઈ 404/501 એરર આવે. */
/* ---------- ડિબગિંગ લેયર: ભૂલો ચૂપચાપ ન ગુમાય, વપરાશકર્તાને ન બગડે ---------- */
window.AYM_DIAG = { startedAt: new Date().toISOString(), errors: [], max: 80, on: true };
window.aymLog = function (level, msg, extra) {
  try {
    var D = window.AYM_DIAG;
    if (!D || !D.on) return;
    var rec = { t: new Date().toISOString(), level: String(level || 'info'), msg: String(msg == null ? '' : msg).slice(0, 400) };
    if (extra !== undefined) {
      try { rec.extra = typeof extra === 'string' ? extra.slice(0, 400) : JSON.stringify(extra).slice(0, 400); }
      catch (e) { rec.extra = '[unserializable]'; }
    }
    D.errors.push(rec);
    while (D.errors.length > D.max) D.errors.shift();
  } catch (e) {}
};
/* ---------- સામાન્ય કેટેગરી: ફક્ત સ્પષ્ટ મેન્યુઅલ વિનંતી પર ---------- */
window.aymSeedDefaultCategories = function (explicit) {
  try {
    if (explicit !== true || (typeof isAdmin === 'function' && !isAdmin())) return false;
    if (localStorage.getItem('fm_seed_cats_v1')) return false;
    /* જૂની ઇન્સ્ટોલમાં પહેલેથી પોતાની કેટેગરી હોય તો કંઈ ઉમેરવું નહીં */
    if (Array.isArray(categories) && categories.filter(c => c && !c.hidden).length > 3) {
      try { localStorage.setItem('fm_seed_cats_v1', '1'); } catch (e) {}
      return false;
    }
    const base = [
      ['માંડળી ફી', 'income'],
      ['દાન / સહયોગ', 'income'],
      ['લોન વસૂલાત', 'income'],
      ['ચા-પાણી', 'expense'],
      ['સભા ખર્ચ', 'expense'],
      ['સ્ટેશનરી', 'expense'],
      ['લોન આપેલ', 'expense']
    ];
    let added = 0;
    base.forEach(([name, type]) => {
      if (categories.some(c => String(c.name || '').trim() === name)) return;
      categories.push({ id: uid(), name, type });
      added++;
    });
    localStorage.setItem('fm_seed_cats_v1', '1');
    if (added) { save(S.categories, categories); refreshAllSelects(); }
    return added > 0;
  } catch (e) { return false; }
};
/* ---------- ગુજરાતી/દેવનાગરી અંક → અંગ્રેજી અંક ---------- */
(function () {
  function toAscii(ch) {
    var c = ch.charCodeAt(0);
    if (c >= 0x0AE6 && c <= 0x0AEF) return String(c - 0x0AE6);   /* ૦-૯ */
    if (c >= 0x0966 && c <= 0x096F) return String(c - 0x0966);   /* ०-९ */
    if (c >= 0x0660 && c <= 0x0669) return String(c - 0x0660);   /* ٠-٩ */
    return ch;
  }
  function convert(str) {
    var out = '', i;
    for (i = 0; i < str.length; i++) out += toAscii(str[i]);
    return out;
  }
  document.addEventListener('beforeinput', function (e) {
    try {
      if (!e.data) return;
      var t = e.target;
      if (!t || !(t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (!/[૦-૯०-९٠-٩]/.test(e.data)) return;
      e.preventDefault();
      var fixed = convert(e.data);
      var start = t.selectionStart == null ? String(t.value || '').length : t.selectionStart;
      var end = t.selectionEnd == null ? start : t.selectionEnd;
      if (typeof t.setRangeText === 'function') t.setRangeText(fixed, start, end, 'end');
      else t.value = String(t.value || '') + fixed;
      t.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (err) {}
  }, true);
})();
/* ---------- પાસવર્ડ સુરક્ષા: SHA-256 (base64 ને બદલે) ---------- */
window.aymSha256 = function (str) {
  function rr(n, x) { return (x >>> n) | (x << (32 - n)); }
  var K = [], H = [], i, j;
  function isPrime(n) { if (n < 2) return false; for (var k = 2; k * k <= n; k++) if (n % k === 0) return false; return true; }
  for (i = 0, j = 2; i < 64; j++) if (isPrime(j)) { if (i < 8) H[i] = (Math.pow(j, 0.5) * 4294967296) | 0; K[i] = (Math.pow(j, 1 / 3) * 4294967296) | 0; i++; }
  var bytes = new TextEncoder().encode(String(str));
  var l = bytes.length, words = [], k;
  for (k = 0; k < l; k++) words[k >> 2] = (words[k >> 2] || 0) | (bytes[k] << (24 - (k % 4) * 8));
  words[l >> 2] = (words[l >> 2] || 0) | (0x80 << (24 - (l % 4) * 8));
  var total = (((l + 8) >> 6) + 1) * 16;
  words[total - 1] = l * 8;
  var w = [], a, b, c, d, e, f, g, h;
  for (i = 0; i < total; i += 16) {
    a = H[0]; b = H[1]; c = H[2]; d = H[3]; e = H[4]; f = H[5]; g = H[6]; h = H[7];
    for (j = 0; j < 64; j++) {
      if (j < 16) w[j] = words[i + j] | 0;
      else {
        var s0 = rr(7, w[j - 15]) ^ rr(18, w[j - 15]) ^ (w[j - 15] >>> 3);
        var s1 = rr(17, w[j - 2]) ^ rr(19, w[j - 2]) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
      }
      var S1 = rr(6, e) ^ rr(11, e) ^ rr(25, e);
      var ch = (e & f) ^ (~e & g);
      var t1 = (h + S1 + ch + K[j] + w[j]) | 0;
      var S0 = rr(2, a) ^ rr(13, a) ^ rr(22, a);
      var mj = (a & b) ^ (a & c) ^ (b & c);
      var t2 = (S0 + mj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
};
/* નવો પાસવર્ડ → સોલ્ટ સાથે હેશ. જૂનો base64 પાસવર્ડ લોગિન વખતે જાતે બદલાઈ જશે. */
window.aymUtf8B64 = function (str) {
  var s = String(str == null ? '' : str);
  try { return btoa(s); } catch (e) {
    try { return btoa(unescape(encodeURIComponent(s))); } catch (e2) { return ''; }
  }
};
window.aymMakeHash = function (plain) {
  var salt = '';
  var ab = new Uint8Array(16);
  if (window.crypto && crypto.getRandomValues) {
    crypto.getRandomValues(ab);
  } else {
    throw new Error('Secure random generator unavailable for password hashing');
  }
  for (var j = 0; j < ab.length; j++) salt += ('0' + ab[j].toString(16)).slice(-2);
  return 's2:sha256:' + salt + ':' + aymSha256(salt + '|' + String(plain == null ? '' : plain));
};
window.aymIsHashedPw = function (v) { return String(v || '').indexOf('s2:sha256:') === 0; };
function aymConstEq(a, b) {
  var x = String(a == null ? '' : a), y = String(b == null ? '' : b);
  var diff = x.length ^ y.length;
  var len = Math.max(x.length, y.length);
  for (var i = 0; i < len; i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}
window.aymPwMatches = function (stored, plain) {
  stored = String(stored == null ? '' : stored);
  var p = String(plain == null ? '' : plain);
  if (window.aymIsHashedPw(stored)) {
    var parts = stored.split(':');
    if (parts.length !== 4 || !parts[2] || !parts[3]) return false;
    return aymConstEq(aymSha256(parts[2] + '|' + p), parts[3]);
  }
  try { if (stored && aymConstEq(stored, btoa(p))) return true; } catch (e) {}
  try { if (stored && aymConstEq(stored, btoa(unescape(encodeURIComponent(p))))) return true; } catch (e2) {}
  return false;
};
/* ---------- સંગ્રહ નિષ્ફળતાની ચેતવણી પટ્ટી ---------- */
window.aymStorageWarn = function (key) {
  try {
    if (typeof aymLog === 'function') aymLog('storage', 'save failed (banner): ' + key);
    if (document.getElementById('aymStorageWarn')) return;
    var el = document.createElement('div');
    el.id = 'aymStorageWarn';
    el.className = 'aym-storage-warn';
    el.setAttribute('role', 'alert');
    el.innerHTML = '<i class="fas fa-triangle-exclamation aym-storage-warn__icon"></i><span class="aym-storage-warn__message">ફોનની મેમરી ભરાઈ ગઈ છે — <b>નવો ડેટા સચવાઈ રહ્યો નથી</b>. પહેલા બેકઅપ લો, પછી જૂની એન્ટ્રી કાઢો.</span><button type="button" class="aym-storage-warn__backup">બેકઅપ લો</button><button type="button" class="aym-storage-warn__dismiss" aria-label="બંધ કરો">✕</button>';
    var btns = el.querySelectorAll('button');
    /* પાર્ટી ડિવાઇસ પોતાનો બેકઅપ લઈ શકે નહીં, એટલે એ બટન એને બતાવવાનું કારણ નથી. */
    if (window.aymPartyBackupBlocked && window.aymPartyBackupBlocked()) {
      btns[0].hidden = true;
      btns[0].onclick = null;
    } else {
      btns[0].onclick = function () { try { if (typeof cloudBackup === 'function') cloudBackup(); else if (typeof backupData === 'function') backupData(); } catch (e) {} };
    }
    btns[1].onclick = function () { el.remove(); };
    document.body.appendChild(el);
  } catch (e) {}
};
window.aymStorageWarnClear = function () {
  try {
    var el = document.getElementById('aymStorageWarn');
    if (el) el.remove();
    window.__aymSaveFailCount = 0;
  } catch (e) {}
};
/* ---------- આઇકન-બટન અને ફોર્મ ખાનાંને નામ આપો (સ્ક્રીન-રીડર માટે) ---------- */
window.aymA11yAutoFix = function () {
  try {
    var ICON = {
      'fa-trash': 'ડિલીટ કરો', 'fa-trash-alt': 'ડિલીટ કરો', 'fa-trash-can': 'ડિલીટ કરો',
      'fa-pen': 'સુધારો', 'fa-edit': 'સુધારો', 'fa-pen-to-square': 'સુધારો',
      'fa-eye': 'જુઓ', 'fa-plus': 'ઉમેરો', 'fa-times': 'બંધ કરો', 'fa-xmark': 'બંધ કરો',
      'fa-check': 'પસંદ કરો', 'fa-print': 'પ્રિન્ટ કરો', 'fa-download': 'ડાઉનલોડ કરો',
      'fa-upload': 'અપલોડ કરો', 'fa-search': 'શોધો', 'fa-qrcode': 'QR કોડ', 'fa-copy': 'કોપી કરો',
      'fa-file-pdf': 'PDF બનાવો', 'fa-file-excel': 'એક્સેલ બનાવો', 'fa-share': 'શેર કરો',
      'fa-sync': 'સિંક કરો', 'fa-undo': 'પાછું લાવો', 'fa-bell': 'સૂચના', 'fa-mobile-alt': 'મોબાઇલ',
      'fa-phone': 'ફોન', 'fa-whatsapp': 'WhatsApp', 'fa-image': 'ફોટો', 'fa-file': 'ફાઇલ'
    };
    function guess(el) {
      var oc = String(el.getAttribute('onclick') || '').toLowerCase();
      if (/delete|remove|delitem|del\(/.test(oc)) return 'ડિલીટ કરો';
      if (/edit|update|startedit/.test(oc)) return 'સુધારો';
      if (/^open|show|view|toggle/.test(oc)) return 'જુઓ';
      var i = el.querySelector('i,span[class*="fa-"]');
      if (i) {
        var cls = String(i.className || '').split(/\s+/);
        for (var k = 0; k < cls.length; k++) { if (ICON[cls[k]]) return ICON[cls[k]]; }
      }
      var t = String(el.getAttribute('title') || '').trim();
      return t;
    }
    /* 1) આઇકન-બટન */
    var btns = document.querySelectorAll('button, [role="button"], a[onclick]');
    for (var b = 0; b < btns.length; b++) {
      var el = btns[b];
      if (el.getAttribute('aria-label') || el.getAttribute('title')) continue;
      var txt = String(el.textContent || '').replace(/\s+/g, '').trim();
      if (txt) continue;
      var name = guess(el);
      if (name) el.setAttribute('aria-label', name);
    }
    /* 2) select / input — પાસેના label પરથી નામ */
    var fields = document.querySelectorAll('select, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea');
    for (var f = 0; f < fields.length; f++) {
      var fld = fields[f];
      if (fld.getAttribute('aria-label') || fld.getAttribute('title')) continue;
      if (fld.labels && fld.labels.length) continue;
      var g = fld.closest('.form-group, .field-row, .pref-row, .filter-section, .settings-content, .entry-modal-body');
      var lab = g ? g.querySelector('label') : null;
      var nm = lab ? String(lab.textContent || '').replace(/\s+/g, ' ').trim() : '';
      if (!nm) nm = String(fld.getAttribute('placeholder') || '').trim();
      if (!nm && fld.id) nm = fld.id.replace(/[_-]+/g, ' ').trim();
      if (nm) fld.setAttribute('aria-label', nm.slice(0, 70));
    }
  } catch (e) {}
};
(function () {
  var t = 0;
  function later() { clearTimeout(t); t = setTimeout(function () { window.aymA11yAutoFix(); }, 220); }
  window.addEventListener('load', later);
  document.addEventListener('click', later, true);
  document.addEventListener('change', later, true);
  try {
    var mo = new MutationObserver(later);
    var start = function () { try { mo.observe(document.body, { childList: true, subtree: true }); } catch (e) {} };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  } catch (e) {}
})();
/* ---------- સ્ક્રોલ થતા ખાનાં કીબોર્ડથી પણ પહોંચે ---------- */
window.aymFixScrollFocus = function () {
  try {
    var nodes = document.querySelectorAll('.is-scrollable, .settings-panel-scroll, .table-wrapper');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el || el.tabIndex >= 0) continue;
      /* સ્ક્રોલ થતું ખાનું હોય તો કીબોર્ડથી પણ પહોંચે */
      el.setAttribute('tabindex', '0');
    }
  } catch (e) {}
};
(function () {
  var t = 0;
  function later() { clearTimeout(t); t = setTimeout(function () { window.aymFixScrollFocus(); }, 260); }
  window.addEventListener('load', later);
  document.addEventListener('click', later, true);
  document.addEventListener('change', later, true);
})();
/* ---------- બેકઅપની યાદ (7 દિવસે એક વાર) ---------- */
window.aymBackupRemind = function () {
  try {
    var LAST = 'fm_last_backup_v1', DAY = 86400000;
    var last = Number(localStorage.getItem(LAST) || 0);
    var hasData = false;
    try { hasData = (JSON.parse(localStorage.getItem('fm_entries_v20') || '[]') || []).length > 0; } catch (e) {}
    if (!hasData) return;
    if (window.aymPartyBackupBlocked && window.aymPartyBackupBlocked()) return;
    if (last && Date.now() - last < 7 * DAY) return;
    if (document.getElementById('aymBackupBar')) return;
    var openModal = null;
    try {
      var mm = document.querySelectorAll('.modal-overlay, .entry-modal-overlay');
      for (var mi = 0; mi < mm.length; mi++) { if (getComputedStyle(mm[mi]).display !== 'none') { openModal = mm[mi]; break; } }
    } catch (e) {}
    if (openModal) return;
    var bar = document.createElement('div');
    bar.id = 'aymBackupBar';
    bar.className = 'aym-backup-reminder';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'બેકઅપ યાદ');
    bar.innerHTML = '<i class="fas fa-cloud-arrow-down"></i><span class="aym-backup-reminder__message">' + (last ? 'છેલ્લું બેકઅપ 7 દિવસથી વધુ જૂનું છે.' : 'હજી એક વાર પણ બેકઅપ લીધું નથી.') + ' આજે એક બેકઅપ લઈ લો.</span><button type="button" class="aym-backup-reminder__backup">બેકઅપ લો</button><button type="button" class="aym-backup-reminder__dismiss" aria-label="બંધ કરો">✕</button>';
    var b = bar.querySelectorAll('button');
    b[0].onclick = function () {
      if (typeof isAdmin === 'function' && !isAdmin()) {
        try { if (typeof cloudBackup === 'function') cloudBackup(); } catch (e) {}
        bar.remove();
        return;
      }
      if (typeof cloudBackup !== 'function') return;
      try { cloudBackup(); } catch (e) { return; }
    };
    b[1].onclick = function () { bar.remove(); };
    document.body.appendChild(bar);
  } catch (e) {}
};
/* ---------- હોમ-સ્ક્રીન શોર્ટકટ (#new-entry, #reports) ---------- */
window.aymApplyBootHash = function () {
  try {
    var h = String(window.__AYM_BOOT_HASH || location.hash || '').replace('#', '').toLowerCase();
    if (!h) return;
    if (h === 'new-entry' || h === 'newentry' || h === 'entry') {
      if (typeof isAdmin === 'function' && !isAdmin()) return;
      setTimeout(function () { try { if (typeof openEntryForm === 'function') openEntryForm(); } catch (e) {} }, 500);
      return;
    }
    if (h === 'reports' || h === 'report') {
      if (typeof isViewer === 'function' && isViewer()) return;
      setTimeout(function () { try { if (typeof sidebarAction === 'function') sidebarAction('reports'); } catch (e) {} }, 500);
      return;
    }
    if (h === 'loan' || h === 'loanform') {
      setTimeout(function () { try { if (typeof sidebarAction === 'function') sidebarAction('loanForm'); } catch (e) {} }, 500);
      return;
    }
    if (h === 'entries') {
      setTimeout(function () { try { if (typeof sidebarAction === 'function') sidebarAction('entries'); } catch (e) {} }, 500);
    }
  } catch (e) {}
};
window.aymMarkBackupDone = function () {
  try { localStorage.setItem('fm_last_backup_v1', String(Date.now())); } catch (e) {}
  try { var bar = document.getElementById('aymBackupBar'); if (bar) bar.remove(); } catch (e) {}
};
window.addEventListener('error', function (ev) {
  try {
    if (ev && ev.message) aymLog('error', ev.message, (ev.filename || '') + ':' + (ev.lineno || 0) + ':' + (ev.colno || 0));
  } catch (e) {}
  try {
    if (!window.__aymErrToastAt || Date.now() - window.__aymErrToastAt > 10000) {
      window.__aymErrToastAt = Date.now();
      setTimeout(function () { try { if (typeof window.showToast === 'function') window.showToast('⚠️ કંઈક ભૂલ થઈ — ફરી પ્રયત્ન કરો'); } catch (e) {} }, 600);
    }
  } catch (e) {}
});
window.addEventListener('unhandledrejection', function (ev) {
  try {
    var r = ev && ev.reason;
    aymLog('promise', (r && (r.message || r)) || 'unhandled rejection', r && r.stack ? String(r.stack).split('\n')[0] : '');
  } catch (e) {}
});
/* સાધન-માહિતી: સંસ્કરણ, સ્ટોરેજ, ગણતરી અને છેલ્લી ભૂલો — સપોર્ટ માટે */
window.aymDiag = function () {
  var out = { app: null, platform: 'web', storage: {}, counts: {}, errors: [], ua: navigator.userAgent };
  try {
    var _A = window.AYM_APP || window.APP || {};
    out.app = { version: _A.version || '', code: _A.code || 0 };
    try { if (window.AndroidBridge && AndroidBridge.appVersionName) out.app.installed = AndroidBridge.appVersionName() + ' (' + AndroidBridge.appVersionCode() + ')'; } catch (e) {}
  } catch (e) {}
  try { if (window.AndroidBridge && AndroidBridge.platform) out.platform = 'android ' + AndroidBridge.appVersionName() + ' (' + AndroidBridge.appVersionCode() + ')'; } catch (e) {}
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!k) continue;
      var v = localStorage.getItem(k) || '';
      out.storage[k] = { b: v.length, kb: Math.round(v.length / 1024 * 10) / 10 };
    }
  } catch (e) { out.storage = { error: String(e && e.message || e) }; }
  /* નોંધ: એપના ડેટા ટોપ-લેવલ let માં છે (window પર નહીં) — એટલે નામથી સીધું વાંચીએ. */
  var __cnt = function (v) { try { return (typeof v !== 'undefined' && v && typeof v.length === 'number') ? v.length : 0; } catch (e) { return 0; } };
  try {
    out.counts = {
      entries: __cnt(entries), parties: __cnt(parties), categories: __cnt(categories),
      users: __cnt(users), modules: __cnt(customModules), loanForms: __cnt(loanForms),
      moduleRecords: __cnt(moduleRecords), messages: __cnt(messages)
    };
  } catch (e) { out.counts = { error: String(e && e.message || e) }; }
  try { out.errors = (window.AYM_DIAG && window.AYM_DIAG.errors) || []; } catch (e) {}
  /* ઝડપ: પેજ કેટલી ઝડપથી તૈયાર થયું (સ્ટાર્ટઅપ સુધારવા માટે માપ) */
  try {
    var nav = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || null;
    if (nav) out.timing = {
      ttfb: Math.round(nav.responseStart), domReady: Math.round(nav.domContentLoadedEventEnd),
      load: Math.round(nav.loadEventEnd || nav.duration), interactive: Math.round(nav.domInteractive)
    };
    var paints = (performance.getEntriesByType && performance.getEntriesByType('paint')) || [];
    out.paints = {};
    for (var pi = 0; pi < paints.length; pi++) out.paints[paints[pi].name] = Math.round(paints[pi].startTime);
  } catch (e) {}
  try { out.startedAt = window.AYM_DIAG && window.AYM_DIAG.startedAt; } catch (e) {}
  out.now = new Date().toISOString();
  return out;
};
window.aymDiagText = function () {
  var d = aymDiag();
  var L = [];
  L.push('ANSAR YUVA MANDAL — Smart Ledger · ડાયગ્નોસ્ટિક રિપોર્ટ');
  L.push('બન્યો: ' + d.now);
  L.push('એપ વર્ઝન: ' + (d.app && d.app.version) + ' (code ' + (d.app && d.app.code) + ')');
  L.push('પ્લેટફોર્મ: ' + d.platform);
  L.push('શરૂ થયું: ' + (d.startedAt || ''));
  L.push('');
  L.push('— ડેટા —');
  Object.keys(d.counts || {}).forEach(function (k) { L.push('  ' + k + ': ' + d.counts[k]); });
  L.push('');
  L.push('— સ્ટોરેજ (કી: સાઇઝ) —');
  Object.keys(d.storage || {}).forEach(function (k) { L.push('  ' + k + ': ' + (d.storage[k].kb || 0) + ' KB'); });
  L.push('');
  L.push('— છેલ્લી ભૂલો (' + (d.errors || []).length + ') —');
  (d.errors || []).forEach(function (e) { L.push('  ' + e.t + ' [' + e.level + '] ' + e.msg + (e.extra ? ' | ' + e.extra : '')); });
  if (!(d.errors || []).length) L.push(' કોઈ ભૂલ નથી ✅');
  L.push('');
  L.push('— ઝડપ (મિલિસેકન્ડ) —');
  var tm = d.timing || {};
  L.push(' ટેબ કરેલું: ' + (d.paints && d.paints['first-contentful-paint'] ? d.paints['first-contentful-paint'] : '-') +
    ' · DOM તૈયાર: ' + (tm.domReady || '-') + ' · લોડ: ' + (tm.load || '-'));
  L.push('');
  L.push('— સિસ્ટમ —');
  L.push('  UA: ' + d.ua);
  L.push(' સ્ક્રીન: ' + screen.width + '×' + screen.height + ' @' + (window.devicePixelRatio || 1) + 'x');
  L.push(' ભાષા: ' + navigator.language + ' · ઓનલાઇન: ' + (navigator.onLine ? 'હા' : 'ના'));
  return L.join('\n');
};
window.aymDownloadDiag = function () {
  try {
    var txt = aymDiagText();
    var blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    var url = URL.createObjectURL(blob);
    a.href = url;
    a.download = 'aym-diagnostic-' + new Date().toISOString().slice(0, 10) + '.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 3000);
    if (typeof window.showToast === 'function') window.showToast('🧪 ડાયગ્નોસ્ટિક રિપોર્ટ સેવ થયો');
  } catch (e) {
    aymLog('error', 'diag download failed', e && e.message);
    if (typeof window.showToast === 'function') window.showToast('⚠️ રિપોર્ટ બની શક્યો નહીં');
  }
};
/* ડેટા સ્વ-ચકાસણી: હિસાબમાં કંઈ ખોટું/તૂટેલું છે કે નહીં — વપરાશકર્તા જાતે ચલાવી શકે */
window.aymDataCheck = function () {
  var issues = [];
  function add(level, msg) { issues.push({ level: level, msg: msg }); }
  function arr(v) { try { return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function safe(fn) { try { return fn(); } catch (e) { return []; } }
  var E = safe(function () { return arr(entries); }),
    P = safe(function () { return arr(parties); }),
    C = safe(function () { return arr(categories); }),
    U = safe(function () { return arr(users); }),
    R = safe(function () { return arr(moduleRecords); }),
    F = safe(function () { return arr(loanForms); });
  function dupIds(list, label) {
    var seen = Object.create(null);
    list.forEach(function (x) {
      if (!x || !x.id) { add('warn', label + ': આઈડી વગરનો રેકોર્ડ'); return; }
      if (seen[x.id]) add('error', label + ': એક જ આઈડી બે વાર (' + x.id + ')');
      seen[x.id] = 1;
    });
  }
  dupIds(E, 'એન્ટ્રી'); dupIds(P, 'સભ્ય'); dupIds(C, 'કેટેગરી'); dupIds(U, 'યુઝર');
  var pids = Object.create(null), cids = Object.create(null);
  P.forEach(function (p) { if (p && p.id) pids[p.id] = 1; });
  C.forEach(function (c) { if (c && c.id) cids[c.id] = 1; });
  E.forEach(function (e) {
    if (!e) return;
    var amt = Number(e.amount);
    if (!isFinite(amt) || amt <= 0) add('error', 'એન્ટ્રી ' + (e.date || '') + ': રકમ ખોટી (' + e.amount + ')');
    if (e.partyId && !pids[e.partyId]) add('warn', 'એન્ટ્રી ' + (e.date || '') + ': સભ્ય મળ્યો નથી');
    if (e.categoryId && !cids[e.categoryId]) add('warn', 'એન્ટ્રી ' + (e.date || '') + ': કેટેગરી મળી નથી');
    if (e.date && !/^\d{4}-\d{2}-\d{2}$/.test(String(e.date))) add('warn', 'એન્ટ્રીની તારીખ ખોટી: ' + e.date);
  });
  U.forEach(function (u) { if (u && u.partyId && !pids[u.partyId]) add('warn', 'યુઝર ' + (u.username || '') + ': સભ્ય મળ્યો નથી'); });
  var byName = Object.create(null), byMobile = Object.create(null);
  P.forEach(function (p) {
    if (!p) return;
    var n = String(p.name || '').trim().toLowerCase();
    if (n) { if (byName[n]) add('warn', 'એક જ નામના બે સભ્ય: ' + p.name); byName[n] = 1; }
    var m = String(p.mobile || '').replace(/\D/g, '');
    if (m && m.length >= 10) { if (byMobile[m]) add('warn', 'એક જ મોબાઇલ બે સભ્યમાં: ' + p.mobile); byMobile[m] = 1; }
  });
  R.forEach(function (r) {
    if (!r) return;
    if (r.partyId && !pids[r.partyId]) add('warn', 'લોન રેકોર્ડ: સભ્ય મળ્યો નથી');
    var pay = Array.isArray(r.payments) ? r.payments : [];
    pay.forEach(function (p) { if (!p || !isFinite(Number(p.amount)) || Number(p.amount) <= 0) add('error', 'લોન રેકોર્ડમાં ખોટી ચુકવણી'); });
  });
  var comSeen = Object.create(null);
  F.forEach(function (f) {
    if (!f) return;
    if (f.status === 'accepted' && !(Number(f.amount) > 0)) add('error', 'મંજૂર લોન ફોર્મમાં રકમ ખોટી');
    if (U.length && f.status === 'accepted' && f.partyId && !pids[f.partyId]) add('warn', 'લોન ફોર્મ: સભ્ય મળ્યો નથી');
    if (f.comNo) { if (comSeen[f.comNo]) add('warn', 'લોન ફોર્મ નંબર ડુપ્લિકેટ: ' + f.comNo); comSeen[f.comNo] = 1; }
    if (f.status === 'accepted') {
      if (!f.moduleRecordId || !R.some(function(r){ return r.id === f.moduleRecordId; })) add('error', 'લોન ફોર્મ ' + (f.comNo || '') + ': હિસાબ રેકોર્ડ મળ્યો નથી');
      if (f.entryId && !E.some(function(e){ return e.id === f.entryId; })) add('warn', 'લોન ફોર્મ ' + (f.comNo || '') + ': એન્ટ્રી મળી નથી');
      if (Array.isArray(f.guarantors)) f.guarantors.forEach(function(g, gi){
        if (g && g.name && String(g.name).trim().toLowerCase() === String(f.borrowerName || '').trim().toLowerCase())
          add('error', 'લોન ફોર્મ ' + (f.comNo || '') + ': જામીનદાર નં.' + (gi + 1) + ' લોન લેનાર જ છે');
      });
    }
  });
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!k || k.indexOf('fm_') !== 0) continue;
      try { JSON.parse(localStorage.getItem(k) || 'null'); }
      catch (e) { add('error', 'સંગ્રહિત ડેટા તૂટેલો છે: ' + k); }
    }
  } catch (e) {}
  try {
    var plans = (typeof LOAN_PLANS !== 'undefined') ? LOAN_PLANS : [];
    plans.forEach(function (pl, pi) {
      var n = Number(pl.installments) || 0, ia = Number(pl.installmentAmount) || 0,
          la = Number(pl.lastAmount) || 0, amt = Number(pl.amount) || 0;
      if (n < 1 || ia <= 0 || amt <= 0 || Math.abs((n - 1) * ia + la - amt) > 0.01)
        add('warn', 'લોન સ્લેબ #' + (pi + 1) + ' (₹' + amt + '): હપ્તાનો સરવાળો કુલ રકમ સાથે મળતો નથી');
    });
  } catch (e) {}
  var errors = issues.filter(function (x) { return x.level === 'error'; }).length;
  return { ok: errors === 0 && issues.length === 0, errors: errors, warnings: issues.length - errors, issues: issues, at: new Date().toISOString() };
};
window.aymRunDataCheck = function () {
  var box = document.getElementById('aymDataCheckBox');
  var r = { ok: false, issues: [] };
  try { r = aymDataCheck(); } catch (e) { r = { ok: false, errors: 1, warnings: 0, issues: [{ level: 'error', msg: 'ચકાસણી ચાલી નહીં: ' + (e && e.message) }] }; }
  try { if (typeof aymLog === 'function') aymLog(r.ok ? 'info' : 'check', 'data check: ' + (r.issues || []).length + ' issue(s)'); } catch (e) {}
  if (box) {
    box.classList.remove('is-hidden', 'is-success', 'is-warning', 'is-error');
    if (r.ok) {
      box.classList.add('is-success');
      box.textContent = '✅ બધો હિસાબ ચોખ્ખો છે — કોઈ ભૂલ કે તૂટેલો રેકોર્ડ મળ્યો નથી.';
    } else {
      box.classList.add(r.errors ? 'is-error' : 'is-warning');
      box.textContent = (r.errors ? '❌ ' + r.errors + ' ભૂલ, ' : '⚠️ ') + r.warnings + ' ચેતવણી\n\n' +
        (r.issues || []).map(function (x) { return (x.level === 'error' ? '❌ ' : '⚠️ ') + x.msg; }).join('\n');
    }
  }
  try { if (typeof showToast === 'function') showToast(r.ok ? '✅ હિસાબ ચોખ્ખો છે' : (r.errors ? '❌ ' + r.errors + ' ભૂલ મળી' : '⚠️ ' + r.warnings + ' ચેતવણી')); } catch (e) {}
  return r;
};
window.aymShowErrorLog = function () {
  try {
    var box = document.getElementById('aymErrorLogBox');
    if (!box) return;
    if (!box.classList.contains('is-hidden')) { box.classList.add('is-hidden'); return; }
    var errs = (window.AYM_DIAG && window.AYM_DIAG.errors) || [];
    box.textContent = errs.length
      ? errs.map(function (e) { return e.t.slice(11, 19) + ' [' + e.level + '] ' + e.msg + (e.extra ? '\n    ' + e.extra : ''); }).join('\n')
      : 'કોઈ ભૂલ નથી ✅';
    box.classList.remove('is-hidden');
  } catch (e) {}
};
window.aymClearLog = function () {
  try { window.AYM_DIAG.errors = []; } catch (e) {}
  if (typeof window.showToast === 'function') window.showToast('🧹 એરર લોગ ખાલી કર્યો');
};
window.aymServerBaseUrl=function(){try{if(/^(file|content):$/.test(location.protocol))return"";var c=(typeof cloudCfg!=="undefined"&&cloudCfg)||JSON.parse(localStorage.getItem("fm_cloud_config_v1")||"null");if(!c||c.provider!=="server")return"";var u=String(c.serverUrl||"").trim().replace(/\/+$/,"");return /^https?:\/\//i.test(u)?u:"";}catch(e){return"";}};
window.nsServerApiOn=function(){return!!window.aymServerBaseUrl();};
window.aymServerFetch=(function(){var sessionToken="";window.aymSetServerSessionToken=function(tok){sessionToken=String(tok||"");};return function(path,opts){var base=window.aymServerBaseUrl();if(!base)return Promise.reject(new Error("Server URL is not configured"));var clean="/"+String(path||"").replace(/^(?:\.\/|\/)+/,"");var url=base+clean;var o=Object.assign({},opts||{});var h=Object.assign({},o.headers||{});if(sessionToken&&!h.Authorization)h.Authorization="Bearer "+sessionToken;o.headers=h;if(!o.credentials){try{o.credentials=new URL(url,location.href).origin===location.origin?"same-origin":"include";}catch(e){o.credentials="same-origin";}}return fetch(url,o);};})();
window.aymDialog=(function(){function openModal(opts){if(typeof document==="undefined"||!document.createElement||!document.body)return Promise.resolve(opts.mode==="confirm"?false:null);return new Promise(function(resolve){var done=false;var overlay=document.createElement("div");overlay.className="modal-overlay aym-dialog-overlay";overlay.setAttribute("role","dialog");overlay.setAttribute("aria-modal","true");var card=document.createElement("div");card.className="modal loan-reject-modal aym-dialog-card";var titleEl=document.createElement("h3");titleEl.textContent=opts.title||(opts.mode==="confirm"?"પુષ્ટિ કરો":"માહિતી દાખલ કરો");var msgEl=document.createElement("p");msgEl.className="loan-reject-info";msgEl.textContent=String(opts.message||"");card.appendChild(titleEl);if(opts.message)card.appendChild(msgEl);var inputEl=null;if(opts.mode==="prompt"){var fg=document.createElement("div");fg.className="form-group";if(opts.label){var lbl=document.createElement("label");lbl.textContent=String(opts.label);fg.appendChild(lbl);}inputEl=opts.multiline?document.createElement("textarea"):document.createElement("input");if(opts.multiline){inputEl.rows=3;inputEl.className="loan-reject-note";}else{inputEl.type=opts.inputType||"text";inputEl.className="form-control";}inputEl.maxLength=opts.maxLength||500;inputEl.value=opts.defaultValue==null?"":String(opts.defaultValue);if(opts.placeholder)inputEl.placeholder=String(opts.placeholder);fg.appendChild(inputEl);card.appendChild(fg);}var actions=document.createElement("div");actions.className="modal-actions loan-reject-actions";var cancelBtn=document.createElement("button");cancelBtn.type="button";cancelBtn.className="btn btn-ghost";cancelBtn.textContent=opts.cancelText||"રદ કરો";var okBtn=document.createElement("button");okBtn.type="button";okBtn.className="btn btn-primary";okBtn.textContent=opts.okText||(opts.mode==="confirm"?"હા":"ઠીક છે");actions.appendChild(cancelBtn);actions.appendChild(okBtn);card.appendChild(actions);overlay.appendChild(card);function close(val){if(done)return;done=true;document.removeEventListener("keydown",onKey,true);if(overlay.parentNode)overlay.parentNode.removeChild(overlay);resolve(val);}function onKey(ev){if(ev.key==="Escape"){ev.preventDefault();close(opts.mode==="confirm"?false:null);}else if(ev.key==="Enter"&&opts.mode==="prompt"&&inputEl&&!opts.multiline){ev.preventDefault();close(inputEl.value);}}cancelBtn.onclick=function(){close(opts.mode==="confirm"?false:null);};okBtn.onclick=function(){close(opts.mode==="confirm"?true:(inputEl?inputEl.value:""));};overlay.onclick=function(ev){if(ev.target===overlay)close(opts.mode==="confirm"?false:null);};document.addEventListener("keydown",onKey,true);document.body.appendChild(overlay);try{(inputEl||okBtn).focus();}catch(e){}});}return{confirm:function(message,opts){return openModal(Object.assign({},opts||{},{mode:"confirm",message:message}));},prompt:function(message,defaultValue,opts){return openModal(Object.assign({},opts||{},{mode:"prompt",message:message,defaultValue:defaultValue}));}};})();