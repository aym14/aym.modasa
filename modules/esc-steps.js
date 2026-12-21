
/* =====================================================================
   Esc — સ્ટેપ બાય સ્ટેપ પાછળ (આખી એપ માટે)
 દર વખતે Esc દબાવો કે એક જ પગથિયું પાછળ જાય — કંઈ પણ એક જ વારમાં
 બંધ થઈને ડેટા ખોવાય નહીં. નીચે પટ્ટીમાં “શું થયું” દેખાય.
   ===================================================================== */
(function () {
  'use strict';

  function el(id) { return document.getElementById(id); }
  /* position:fixed પોપઅપમાં offsetParent null હોય — એટલે માપ/સ્ટાઇલ પરથી ચકાસીએ */
  function shown(node) {
    try {
      if (!node) return false;
      var cs = getComputedStyle(node);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      var r = node.getBoundingClientRect();
      return (r.width > 0 && r.height > 0) || cs.position === 'fixed';
    } catch (e) { return false; }
  }
  function hasClass(sel, cls) { var n = document.querySelector(sel); return !!n && n.classList.contains(cls); }

  /* ---------- નાની પટ્ટી: કયું પગથિયું થયું ---------- */
  var chip = null, chipTimer = null;
  function pill(text) {
    try {
      if (!chip) {
        chip = document.createElement('div');
        chip.id = 'laEscChip';
        chip.className = 'la-esc-chip';
        chip.setAttribute('role', 'status');
        chip.setAttribute('aria-live', 'polite');
        document.body.appendChild(chip);
      }
      chip.innerHTML = '<span class="la-esc-chip__key">Esc</span>' + text;
      requestAnimationFrame(function () {
        chip.classList.add('is-visible');
      });
      clearTimeout(chipTimer);
      chipTimer = setTimeout(function () {
        if (!chip) return;
        chip.classList.remove('is-visible');
      }, 1600);
    } catch (e) {}
  }

  /* ==================================================================
     1. સેટિંગ — ચાર પગથિયાં
     ================================================================== */
  function settingsOpen() { return shown(el('settingsModal')); }
  function searchText() { var i = el('settingsSearch'); return i ? String(i.value || '').trim() : ''; }
  function navMenuOpen() { return hasClass('#settingsNav', 'ws-menu-open'); }
  function homeShown() { var h = el('wsSettingsHome'); return !!h && !h.hidden; }
  function backShown() { var b = el('wsSettingsBack'); return !!b && !b.hidden; }
  function anyPanelShown() {
    var list = document.querySelectorAll('#settingsModal .settings-panel-section');
    for (var i = 0; i < list.length; i++) { if (shown(list[i])) return true; }
    return false;
  }
  /* ખાતાં બનાવવાના 5 પગલાં */
  function wizStep() {
    try {
      if (!shown(el('settingsAccounts'))) return 0;
      var form = el('acctForm');
      if (!form || !form.open) return 0;
      var on = document.querySelector('#wizSteps li.on');
      if (!on) return 0;
      var n = 0;
      try { n = parseInt(on.querySelector('.num').textContent, 10) || 0; } catch (e) { n = 0; }
      return n;
    } catch (e) { return 0; }
  }

  function settingsStep() {
    /* 1. શોધમાં લખેલું હોય → ભૂંસો */
    if (searchText()) {
      var inp = el('settingsSearch');
      inp.value = '';
      try { if (typeof window.filterSettingsNavigation === 'function') window.filterSettingsNavigation(''); } catch (e) {}
      var nav = el('settingsNav');
      if (nav) nav.classList.remove('ws-menu-open');
      try { inp.blur(); } catch (e) {}
      return 'શોધ ખાલી કરી';
    }
    /* 2. ખાતાં બનાવવાના પગલામાં હોય → પાછલું પગલું */
    var w = wizStep();
    if (w > 1) {
      try { window.aymWizBack(); } catch (e) {}
      return 'પગલું ' + w + ' → પગલું ' + (w - 1);
    }
    /* 3. વિભાગ-મેનુ ખુલ્લું હોય → બંધ */
    if (navMenuOpen()) {
      el('settingsNav').classList.remove('ws-menu-open');
      var m = el('wsSettingsMenu');
      if (m) m.setAttribute('aria-expanded', 'false');
      return 'વિભાગ-મેનુ બંધ કર્યું';
    }
    /* 4. અંદરના વિભાગમાં હોય → “બધા વિકલ્પો” પર પાછા */
    if (!homeShown() && backShown()) {
      el('wsSettingsBack').click();
      return 'બધા વિકલ્પો પર પાછા';
    }
    /* 5. હોમ પર હોય → સેટિંગ બંધ */
    if (homeShown() || anyPanelShown()) {
      try { if (typeof window.closeSettings === 'function') window.closeSettings(); } catch (e) {}
      return 'સેટિંગ બંધ કર્યું';
    }
    return null;
  }

  /* ==================================================================
     2. ફોર્મ / પોપઅપ — લખ્યું હોય તો પૂછે, નહીં તો એક પગથિયું બંધ
     ================================================================== */
  var LAYERS = [
    /* id, નામ, બંધ કરવાનું કામ, (વૈકલ્પિક) પોતાનું પાછળનું પગલું */
    ['entryPenaltyPicker', 'દંડ પસંદ કરવાનું', function () { window.closeEntryPenaltyPicker && window.closeEntryPenaltyPicker(); }],
    ['viewEntryModal', 'એન્ટ્રીની વિગત', function () { window.closeViewEntry && window.closeViewEntry(); }],
    ['modulePayModal', 'હપ્તાની ચુકવણી', function () { window.closeModulePaymentForm && window.closeModulePaymentForm(); }],
    ['moduleFormModal', 'હિસાબનું ફોર્મ', function () { window.closeModuleForm && window.closeModuleForm(); }],
    ['moduleDetailModal', 'હિસાબની વિગત', function () { window.closeModuleDetail && window.closeModuleDetail(); }],
    ['loanAcceptModal', 'લોન સ્વીકાર', function () { window.closeLoanAcceptModal && window.closeLoanAcceptModal(); }],
    ['entryFormModal', 'એન્ટ્રીનું ફોર્મ', function () { window.closeEntryForm && window.closeEntryForm(); }],
    ['quickPartyModal', 'નવો સભ્ય', function () { window.closeQuickParty && window.closeQuickParty(); }],
    ['quickCategoryModal', 'નવું ખાતું', function () { window.closeQuickCategory && window.closeQuickCategory(); }],
    ['profileModal', 'પ્રોફાઇલ', function () { window.closeProfile && window.closeProfile(); }],
    ['loginHistoryModal', 'લોગિન ઇતિહાસ', function () { window.closeLoginHistory && window.closeLoginHistory(); }],
    ['joinQrModal', 'Join QR', function () { window.closeJoinQr && window.closeJoinQr(); }],
    ['memberPassbookModal', 'સભ્યની પાસબુક', function () { window.closeMemberPassbook && window.closeMemberPassbook(); }],
    ['qrScannerModal', 'QR સ્કેનર', function () { window.closeQrScanner && window.closeQrScanner(); }],
    ['partyAccountsModal', 'સભ્યનાં ખાતાં', function () { window.closePartyAccounts && window.closePartyAccounts(); }],
    ['aymPartyRequestModal', 'પાર્ટી અરજીઓ', function () { var m = el('aymPartyRequestModal'); if (m) m.remove(); window.__aymprOpenScreen = null; }],
    ['aymCheckModal', 'ડેટા ચેક', function () { window.aymDistCheckClose && window.aymDistCheckClose(); }]
  ];

  /* ફોર્મ ખૂલે ત્યારે જે મૂલ્યો હોય એ “શરૂઆતની” નકલ — પછી લખ્યું હોય તો જ પૂછીએ */
  var SNAP = {};
  function fieldsOf(root) {
    return root ? root.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]),textarea,select') : [];
  }
  function takeSnap(id, root) {
    var f = fieldsOf(root), out = [];
    for (var i = 0; i < f.length; i++) out.push(String(f[i].value == null ? '' : f[i].value));
    SNAP[id] = out;
  }
  function hasTyped(id, root) {
    var snap = SNAP[id], f = fieldsOf(root);
    if (!snap || snap.length !== f.length) return false;
    for (var i = 0; i < f.length; i++) {
      if (String(f[i].value == null ? '' : f[i].value) !== snap[i]) return true;
    }
    return false;
  }
  function watchForms() {
    LAYERS.forEach(function (L) {
      var root = el(L[0]);
      if (!root) return;
      var open = shown(root);
      if (open && !SNAP[L[0]]) takeSnap(L[0], root);
      if (!open && SNAP[L[0]]) delete SNAP[L[0]];
    });
  }
  setInterval(watchForms, 400);

  function confirmClose(id, name) {
    var root = el(id);
    if (!hasTyped(id, root)) return true;
    try { return window.confirm(name + 'માં લખેલું સચવાયું નથી.\nબંધ કરવું છે?'); } catch (e) { return true; }
  }

  function layerStep() {
    for (var i = 0; i < LAYERS.length; i++) {
      var id = LAYERS[i][0], name = LAYERS[i][1], fn = LAYERS[i][2];
      var root = el(id);
      if (!shown(root)) continue;
      if (!confirmClose(id, name)) return name + ' ખુલ્લું રાખ્યું';
      try { fn(); } catch (e) {}
      if (shown(root)) { root.classList.add('is-hidden'); }   /* કોઈ ફંક્શન ન મળે તો પણ બંધ */
      delete SNAP[id];
      return name + ' બંધ કરી';
    }
    return null;
  }

  /* ==================================================================
     3. નીચેથી ખુલતી શીટ (મોબાઇલ “વિભાગો”)
     ================================================================== */
  function stepSheet() {
    var sh = el('nsModuleSheet');
    if (sh && sh.classList.contains('open')) {
      if (typeof window.nsCloseModuleSheet === 'function') { try { window.nsCloseModuleSheet(); } catch (e) {} }
      else sh.classList.remove('open');
      var bd = el('nsSheetBackdrop'); if (bd) bd.classList.remove('open');
      document.body.classList.remove('ns-fullscreen-module-sheet');
      return 'વિભાગોની શીટ બંધ કરી';
    }
    return null;
  }

  /* ==================================================================
     4. મોબાઇલ ડ્રોઅર / ડ્રોપડાઉન / મેનુ
     ================================================================== */
  function stepDrawer() {
    if (document.body.classList.contains('ns-fullscreen-menu-open')) {
      try { if (typeof window.aymCloseFullscreenMenu === 'function') window.aymCloseFullscreenMenu(); else document.body.classList.remove('ns-fullscreen-menu-open'); } catch (e) {}
      return 'મેનુ બંધ કર્યું';
    }
    if (document.body.classList.contains('sidebar-open')) {
      try { if (typeof window.closeSidebar === 'function') window.closeSidebar(); else document.body.classList.remove('sidebar-open'); } catch (e) {}
      return 'બાજુનું મેનુ બંધ કર્યું';
    }
    var menu = el('evmPartyMenu');
    if (menu && menu.classList.contains('open')) {
      var btn = document.querySelector('[data-evm-menu],#evmPartyBtn');
      if (btn) { try { btn.click(); } catch (e) {} }
      menu.classList.remove('open');
      return 'સભ્યનું મેનુ બંધ કર્યું';
    }
    var openDrop = document.querySelector('[data-drop][aria-expanded="true"], [data-drop-btn][aria-expanded="true"], .ns-drop.open');
    if (openDrop) {
      if (typeof window.aymCloseFullscreenMenu === 'function' && document.body.classList.contains('ns-fullscreen-menu-open')) {
        try { window.aymCloseFullscreenMenu(); } catch (e) {}
      } else {
        try { openDrop.click(); } catch (e) {}
      }
      return 'ડ્રોપડાઉન બંધ કર્યું';
    }
    return null;
  }

  /* ==================================================================
     5. પાનું પાછળ (એન્ટ્રી / રિપોર્ટ / સંદેશ વગેરે)
     ================================================================== */
  function stepView() {
    var active = document.querySelector('.view-section.active');
    var id = active ? active.id : '';
    if (!id || id === 'viewHome' || id === 'viewPartyDashboard') return null;
    try {
      var back = active.querySelector('.ns-pagebar-back');
      if (back) { back.click(); return 'પાછલા પાના પર'; }
      if (typeof window.switchView === 'function') { window.switchView('home'); return 'મુખ્ય પાના પર'; }
    } catch (e) {}
    return null;
  }

  /* ==================================================================
     0. લોગિન પાનાના ઓવરલે / સબ-પેનલ (લોગિન પહેલાં પણ Esc ચાલે)
     ================================================================== */
  function blockOpen(node) {
    if (!node) return false;
    try { return getComputedStyle(node).display !== 'none' && getComputedStyle(node).visibility !== 'hidden'; }
    catch (e) { return !node.classList.contains('is-hidden'); }
  }
  function stepLogin() {
    var otpOv = el('aymMobileEmailOtpOverlay');
    if (otpOv) { otpOv.remove(); return 'ડાયલોગ બંધ કર્યો'; }
    var poOv = el('aympoOverlay');
    if (poOv && poOv.classList.contains('on')) {
      var x = el('aympoClose');
      if (x) { try { x.click(); } catch (e) { poOv.classList.remove('on'); } }
      else poOv.classList.remove('on');
      return 'ડાયલોગ બંધ કર્યો';
    }
    var loginOv = el('loginOverlay');
    if (!blockOpen(loginOv)) return null;
    if (blockOpen(el('verifyMobileBlock')) && blockOpen(el('verifyStep2'))) {
      try { if (typeof window.showVerifyMobileForm === 'function') { window.showVerifyMobileForm(); return 'મોબાઇલ ચકાસણી પર પાછા'; } } catch (e) {}
    }
    var subIds = ['signupFormBlock', 'forgotFormBlock', 'verifyMobileBlock', 'adminRecoveryBlock'];
    for (var i = 0; i < subIds.length; i++) {
      if (blockOpen(el(subIds[i]))) {
        try { if (typeof window.showLoginForm === 'function') window.showLoginForm(); } catch (e) {}
        return 'લોગિન પર પાછા';
      }
    }
    var qrDet = loginOv.querySelector('details.ns-party-qr-details[open]');
    if (qrDet) { qrDet.open = false; return 'Party QR બંધ કર્યો'; }
    return null;
  }

  /* ==================================================================
 મુખ્ય Esc
     ================================================================== */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' && e.key !== 'Esc') return;
    /* ⌘K વાળું શોધ-પેલેટ ખુલ્લું હોય તો એનો પોતાનો નિયમ ચાલે */
    var pal = el('wsSearchDialog');
    if (pal && pal.open) return;

    var label = stepLogin();
    if (!label && settingsOpen()) label = settingsStep(); /* સેટિંગ પહેલું */
    if (!label) label = layerStep();                     /* પછી ફોર્મ/પોપઅપ */
    if (!label) label = stepSheet();                      /* પછી શીટ */
    if (!label) label = stepDrawer();                     /* પછી ડ્રોઅર/મેનુ */
    if (!label) label = stepView();                       /* પછી પાનું */
    if (!label) return;                                   /* કંઈ ખુલ્લું નથી → બ્રાઉઝર પોતે નક્કી કરે */

    e.preventDefault();
    e.stopImmediatePropagation();
    e.stopPropagation();
    pill(label);
  }, true);

  /* બહારથી ચકાસવા/વાપરવા માટે */
  window.aymEscStep = function () {
    var label = stepLogin();
    if (!label && settingsOpen()) label = settingsStep();
    if (!label) label = layerStep();
    if (!label) label = stepSheet();
    if (!label) label = stepDrawer();
    if (!label) label = stepView();
    if (label) pill(label);
    return label;
  };
  window.aymEscWhere = function () {   /* ક્યાં ક્યાં કામ કરે છે એ યાદી */
    return {
      settings: settingsOpen(), wizStep: wizStep(), layers: LAYERS.map(function (L) { return L[0]; }),
      sheet: !!(el('nsModuleSheet') && el('nsModuleSheet').classList.contains('open')),
      drawer: document.body.classList.contains('sidebar-open'),
      view: (function () { var a = document.querySelector('.view-section.active'); return a ? a.id : ''; })()
    };
  };
})();

