
/* =====================================================================
   Entry View Mode — વિકલ્પ A (હેડર ટૉગલ) + વિકલ્પ E (કાયમી ડિફૉલ્ટ સેટિંગ)
   Data model, IDs, filters, print, backup, cloud, roles — બધું યથાવત.
   ===================================================================== */
(function () {
  'use strict';
  if (window.__evmInstalled) return;
  window.__evmInstalled = true;

  var KEY_DEF = 'fm_entry_view_default_v1';
  var KEY_VIEW = 'fm_entry_view_mode_v1';
  var VALID = ['expand', 'flat', 'menu', 'passbook', 'none'];
  var state = { def: 'expand', behavior: 'expand', view: 'grouped', passbookPid: '', partyFilter: '' };
  var busy = false;
  var hooksInstalled = false;
  var origRenderTable = null;
  var origGroups = null;
  var menuPid = '';

  /* ---------- small safe helpers ---------- */
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function id(x) { return document.getElementById(x); }
  function E(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function A(v) { try { return fmtAmt(v); } catch (e) { return Number(v || 0).toLocaleString('en-IN'); } }
  function D(v) { try { return fmtDate(v); } catch (e) { return String(v || '—'); } }
  function P(x) { try { return getParty(x); } catch (e) { return null; } }
  function C(x) { try { return getCat(x); } catch (e) { return null; } }
  function staff() { try { return !!(isAdmin() || isViewer()); } catch (e) { return false; } }
  function admin() { try { return !!isAdmin(); } catch (e) { return false; } }
  function toast(m) { try { showToast(m); } catch (e) {} }
  function pend(e) { try { return aymPendingBadge(e) || ''; } catch (x) { return ''; } }
  function excluded(e) { try { return !!aymExcludedFromTotals(e); } catch (x) { return false; } }
  function sortKey() { try { return sortState.key || 'date'; } catch (e) { return 'date'; } }
  function sortDir() { try { return sortState.direction || 'desc'; } catch (e) { return 'desc'; } }
  /* LedgerFeatures is a top-level `const` in the host script — it is NOT a window property. */
  function getLF() { try { return LedgerFeatures; } catch (e) { return window.LedgerFeatures || null; } }

  function loadState() {
    var d = lsGet(KEY_DEF); if (VALID.indexOf(d) < 0) d = 'expand';
    var v = lsGet(KEY_VIEW);
    state.def = d;
    state.behavior = (d === 'flat') ? 'expand' : d;
    state.view = (v === 'flat' || v === 'grouped') ? v : (d === 'flat' ? 'flat' : 'grouped');
  }

  /* ---------- flat table ---------- */
  var COLS = [
    { k: 'date', l: 'તારીખ', i: 'fa-calendar-day' },
    { k: 'party', l: 'સભ્ય', i: 'fa-user' },
    { k: 'category', l: 'કેટેગરી', i: 'fa-tag' },
    { k: 'type', l: 'પ્રકાર', i: 'fa-arrow-right-arrow-left' },
    { k: 'amount', l: 'રકમ', i: 'fa-indian-rupee-sign' },
    { k: 'paymentMode', l: 'ચુકવણી', i: 'fa-credit-card' },
    { k: 'voucherNo', l: 'વાઉચર', i: 'fa-file-lines' },
    { k: 'remarks', l: 'નોંધ', i: 'fa-comment' }
  ];

  function headHtml() {
    var k = sortKey(), dir = sortDir();
    return '<tr>' + COLS.map(function (c) {
      var on = (k === c.k);
      var arrow = on ? (dir === 'asc' ? '▲' : '▼') : '▽';
      return `<th scope="col" tabindex="0" data-aym-click="ed02f2c7" data-aym-args="${encodeURIComponent(JSON.stringify([c.k]))}" title="આ કૉલમથી સૉર્ટ કરો">` +
        '<i class="fas ' + c.i + '"></i> ' + c.l +
        ' <span class="evm-sort-ind' + (on ? ' on' : '') + '">' + arrow + '</span></th>';
    }).join('') + '</tr>';
  }

  function rowHtml(e) {
    var p = P(e.partyId), c = C(e.categoryId);
    var inc = (e.type === 'income');
    return '<tr tabindex="0" class="evm-row" data-entry-id="' + E(e.id) + '">' +
      '<td>' + D(e.date) + '</td>' +
      '<td class="evm-strong user-content">' + E(p && p.name ? p.name : '—') + '</td>' +
      '<td class="user-content">' + E(c && c.name ? c.name : '—') + '</td>' +
      '<td><span class="evm-type ' + (inc ? 'evm-inc' : 'evm-exp') + '">' + (inc ? 'આવક' : 'ખર્ચ') + '</span></td>' +
      '<td class="' + (inc ? 'amount-income' : 'amount-expense') + ' evm-amount">₹' + A(e.amount) + '</td>' +
      '<td class="user-content">' + E(e.paymentMode || '—') + '</td>' +
      '<td class="user-content">' + (e.voucherNo ? '#' + E(e.voucherNo) : '—') + '</td>' +
      '<td class="evm-remarks"><span class="user-content">' + E(e.remarks || '—') + '</span>' + pend(e) + '</td>' +
      '</tr>';
  }

  function flatRows() {
    var arr = [];
    try { arr = getFiltered() || []; } catch (e) { arr = []; }
    if (state.passbookPid) arr = arr.filter(function (e) { return e.partyId === state.passbookPid; });
    return arr;
  }

  function breadcrumb(arr, inc, exp) {
    var wrap = id('evmBreadcrumb');
    if (!state.passbookPid || !staff()) { if (wrap) wrap.classList.add('is-hidden'); return; }
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'evmBreadcrumb';
      wrap.className = 'evm-breadcrumb is-hidden';
      var tw = document.querySelector('#reportSection .table-wrapper');
      if (!tw || !tw.parentNode) return;
      tw.parentNode.insertBefore(wrap, tw);
    }
    var p = P(state.passbookPid);
    wrap.classList.remove('is-hidden');
    wrap.innerHTML =
      '<button type="button" class="evm-bc-back" data-aym-click="3da453c0"><i class="fas fa-arrow-left"></i> પાછળ</button>' +
      '<span>સભ્ય પાસબુક · <b class="user-content">' + E(p && p.name ? p.name : '—') + '</b></span>' +
      '<span class="evm-bc-metrics"><span>' + arr.length + ' એન્ટ્રી</span>' +
      '<span class="evm-bc-metric-income">આવક ₹' + A(inc) + '</span>' +
      '<span class="evm-bc-metric-expense">ખર્ચ ₹' + A(exp) + '</span>' +
      '<span>ચોખ્ખું ₹' + A(inc - exp) + '</span></span>';
  }

  function renderFlat() {
    var arr = flatRows();
    var table = id('mainTable');
    if (table) table.classList.add('evm-flat-table');
    var head = id('mainTableHead');
    if (head) head.innerHTML = headHtml();
    var body = id('tableBody');
    if (body) {
      body.setAttribute('data-evm-flat', '1');
      body.innerHTML = arr.length
        ? arr.map(rowHtml).join('')
        : '<tr class="no-data"><td colspan="8">કોઈ એન્ટ્રી મળી નથી.</td></tr>';
    }
    var pset = {}, inc = 0, exp = 0;
    arr.forEach(function (e) {
      if (e.partyId) pset[e.partyId] = 1;
      if (!excluded(e)) {
        if (e.type === 'income') inc += parseFloat(e.amount) || 0;
        else exp += parseFloat(e.amount) || 0;
      }
    });
    var pc = Object.keys(pset).length;
    var rc = id('resultCount');
    if (rc) rc.textContent = arr.length + ' entr' + (arr.length > 1 ? 'ies' : 'y') + ' · ' +
      pc + ' part' + (pc > 1 ? 'ies' : 'y') + ' · આવક ₹' + A(inc) + ' · ખર્ચ ₹' + A(exp);
    breadcrumb(arr, inc, exp);
  }

  /* Later boot scripts may wrap LedgerFeatures.entries.renderTable (role/scope
     dispatch). Keep using whatever is current — never lose that behaviour. */
  function currentRenderTable() {
    try {
      var lf = getLF();
      if (lf && lf.entries && typeof lf.entries.renderTable === 'function' &&
          lf.entries.renderTable !== evmDispatcher) return lf.entries.renderTable;
    } catch (e) {}
    return origRenderTable;
  }
  function renderGrouped() {
    var table = id('mainTable');
    if (table) table.classList.remove('evm-flat-table');
    var body = id('tableBody');
    if (body) body.removeAttribute('data-evm-flat');
    breadcrumb([], 0, 0);
    try { var lf = getLF(); if (lf && lf.entries) lf.entries.renderAdminTableHead(); } catch (e) {}
    var rt = currentRenderTable();
    if (typeof rt === 'function') rt();
  }

  function applyHint() {
    var h = id('desktopHint');
    if (!h || !staff()) return;
    var m = '<i class="fas fa-lightbulb"></i> ';
    if (state.passbookPid) m += 'સભ્ય પાસબુક · એન્ટ્રી પર ક્લિક → સંપૂર્ણ વિગત · “પાછળ” દબાવો → યાદી';
    else if (state.view === 'flat') m += 'એન્ટ્રી પર ક્લિક → સંપૂર્ણ વિગત · કૉલમ હેડર પર ક્લિક → સૉર્ટ';
    else if (state.behavior === 'menu') m += 'સભ્યના નામ પર ક્લિક → મેનુ ખુલશે · Esc → બંધ';
    else if (state.behavior === 'passbook') m += 'સભ્યના નામ પર ક્લિક → પાસબુક ખુલશે · Esc → પાછળ';
    else if (state.behavior === 'none') m += 'નામ પર ક્લિક નિષ્ક્રિય છે · કૉલમ હેડરથી સૉર્ટ કરો';
    else m += 'સભ્યના નામ પર ક્લિક કરો → કેટેગરી મુજબ એન્ટ્રી ખુલશે · Esc દબાવો → બધા બંધ';
    h.innerHTML = m;
  }

  function afterRender() {
    try { updateDashboard(); } catch (e) {}
    try { updateCategorySummary(); } catch (e) {}
    try { updateTotalEntriesCount(); } catch (e) {}
    applyHint();
    setTimeout(applyHint, 0);
    setTimeout(applyHint, 400);
  }

  function updateToggle() {
    var wrap = id('evmViewToggleWrap');
    if (!wrap) return;
    wrap.classList.toggle('is-hidden', !staff());
    var isFlat = (state.view === 'flat' && !state.passbookPid);
    var isGrouped = (!isFlat && !state.passbookPid);
    var g = id('evmBtnGrouped'), f = id('evmBtnFlat');
    if (g) { g.classList.toggle('active', isGrouped); g.setAttribute('aria-pressed', isGrouped ? 'true' : 'false'); }
    if (f) { f.classList.toggle('active', isFlat); f.setAttribute('aria-pressed', isFlat ? 'true' : 'false'); }
  }

  function render() {
    if (busy || !origRenderTable) return;
    if (!id('viewEntries') || !id('mainTableHead') || !id('tableBody')) return;
    busy = true;
    try {
      updateToggle();
      if (!staff()) {
        var t0 = id('mainTable');
        if (t0) t0.classList.remove('evm-flat-table');
        breadcrumb([], 0, 0);
        origRenderTable();
      } else if (state.view === 'flat' || state.passbookPid) {
        renderFlat();
      } else {
        renderGrouped();
      }
      afterRender();
    } catch (err) {
      try { console.warn('[evm] render fallback', err); } catch (e) {}
      try { origRenderTable(); } catch (e2) {}
    } finally {
      busy = false;
    }
  }

  /* ---------- settings radios ---------- */
  function syncRadios() {
    try {
      Array.prototype.forEach.call(document.querySelectorAll('input[name="evmDefault"]'), function (r) {
        r.checked = (r.value === state.def);
      });
      window.evmMarkDefault(state.def);
    } catch (e) {}
  }
  window.evmMarkDefault = function (v) {
    try {
      Array.prototype.forEach.call(document.querySelectorAll('.evm-radio'), function (l) {
        l.classList.toggle('selected', l.getAttribute('data-v') === v);
      });
    } catch (e) {}
  };
  window.evmSaveDefaultView = function () {
    var sel = document.querySelector('input[name="evmDefault"]:checked');
    var v = sel ? sel.value : 'expand';
    if (VALID.indexOf(v) < 0) v = 'expand';
    state.def = v; lsSet(KEY_DEF, v);
    state.behavior = (v === 'flat') ? 'expand' : v;
    state.view = (v === 'flat') ? 'flat' : 'grouped';
    state.passbookPid = '';
    state.partyFilter = '';
    lsSet(KEY_VIEW, state.view);
    hideMenu(); syncRadios();
    try { var pi = id('partySearchInput'); if (pi) pi.value = ''; } catch (e) {}
    try { activeFilters.partyName = ''; } catch (e) {}
    render();
    var m = id('evmSaveMsg');
    if (m) { m.textContent = '✓ સેવ થયું'; setTimeout(function () { m.textContent = ''; }, 2800); }
    toast('✓ ડિફૉલ્ટ દૃશ્ય સેવ થયું');
  };
  /* the settings tab is now reached through the normal settings menu — keep radios in sync */
  try {
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('#tabReports') || t.closest('[data-aym-click="4de2e5f1"]') || t.closest('[data-aym-click="34306362"]')) {
        setTimeout(syncRadios, 60);
        setTimeout(syncRadios, 300);
      }
    }, true);
  } catch (e) {}
  window.evmGetDefaultView = function () { return state.def; };
  window.evmGetState = function () {
    return { def: state.def, behavior: state.behavior, view: state.view, passbookPid: state.passbookPid, partyFilter: state.partyFilter };
  };
  /* cloud / backup restore — only the DEFAULT syncs, never the per-device runtime toggle */
  window.evmRestoreDefault = function (v) {
    if (VALID.indexOf(v) < 0) return;
    var hadOverride = !!lsGet(KEY_VIEW);
    state.def = v; lsSet(KEY_DEF, v);
    state.behavior = (v === 'flat') ? 'expand' : v;
    if (!hadOverride) {
      state.view = (v === 'flat') ? 'flat' : 'grouped';
      state.passbookPid = '';
    }
    syncRadios();
    if (staff()) render();
  };

  /* ---------- public view API ---------- */
  window.evmSetView = function (v) {
    if (v !== 'flat' && v !== 'grouped') return;
    hideMenu();
    state.view = v;
    state.passbookPid = '';
    lsSet(KEY_VIEW, v);
    render();
    toast(v === 'flat' ? '▦ બધી એન્ટ્રી' : '▣ સભ્ય મુજબ');
  };
  window.evmSortFlat = function (k) {
    try {
      if (sortState.key === k) sortState.direction = (sortState.direction === 'asc' ? 'desc' : 'asc');
      else { sortState.key = k; sortState.direction = (k === 'date') ? 'desc' : 'asc'; }
    } catch (e) {}
    render();
  };
  window.evmOpenPassbook = function (pid) {
    if (!pid) return;
    hideMenu();
    state.passbookPid = pid;
    state.partyFilter = '';
    render();
  };
  window.evmClosePassbook = function () { state.passbookPid = ''; render(); };

  /* ---------- party action menu ---------- */
  function menuEl() {
    var m = id('evmPartyMenu');
    if (!m) {
      m = document.createElement('div');
      m.id = 'evmPartyMenu';
      m.className = 'evm-menu';
      m.setAttribute('role', 'menu');
      document.body.appendChild(m);
      m.addEventListener('click', function (e) {
        var b = (e.target && e.target.closest) ? e.target.closest('button[data-act]') : null;
        if (!b) return;
        var act = b.getAttribute('data-act'), pid = menuPid;
        hideMenu();
        menuAction(act, pid);
      });
    }
    return m;
  }
  function hideMenu() {
    var m = id('evmPartyMenu');
    if (m) m.classList.remove('open');
    menuPid = '';
  }
  window.evmHideMenu = hideMenu;
  window.evmShowPartyMenu = function (pid, ev) {
    var p = P(pid), m = menuEl();
    menuPid = pid;
    m.innerHTML = '<div class="evm-menu-head"><i class="fas fa-user"></i> <span class="user-content">' + E(p && p.name ? p.name : '—') + '</span></div>' +
      '<button type="button" data-act="expand"><i class="fas fa-angle-right"></i> કેટેગરી મુજબ expand</button>' +
      '<button type="button" data-act="flat"><i class="fas fa-table-list"></i> બધી એન્ટ્રી (ફ્લેટ)</button>' +
      '<button type="button" data-act="passbook"><i class="fas fa-book-open"></i> સભ્યની પાસબુક</button>' +
      '<button type="button" data-act="filter"><i class="fas fa-filter"></i> ફક્ત આ સભ્ય ફિલ્ટર</button>' +
      (admin() ? '<button type="button" data-act="edit"><i class="fas fa-pen"></i> નામ સુધારો</button>' : '') +
      '<button type="button" data-act="share"><i class="fas fa-share-nodes"></i> છેલ્લી રસીદ શેર</button>';
    m.classList.add('open');
    var x = (ev && ev.clientX) || 0, y = (ev && ev.clientY) || 0;
    var w = 250, h = m.offsetHeight || 250;
    var vw = window.innerWidth || 1200, vh = window.innerHeight || 800;
    if (x + w > vw) x = Math.max(4, vw - w - 8);
    if (y + h > vh) y = Math.max(4, vh - h - 8);
    m.style.left = Math.max(4, x) + 'px';
    m.style.top = Math.max(4, y) + 'px';
  };

  function menuAction(act, pid) {
    if (!pid) return;
    if (act === 'expand') {
      if (state.view === 'flat' || state.passbookPid) { state.passbookPid = ''; window.evmSetView('grouped'); }
      expandParty(pid);
    } else if (act === 'flat') {
      window.evmSetView('flat');
    } else if (act === 'passbook') {
      window.evmOpenPassbook(pid);
    } else if (act === 'filter') {
      filterParty(pid);
    } else if (act === 'edit') {
      editParty(pid);
    } else if (act === 'share') {
      shareLatest(pid);
    }
  }
  function expandParty(pid) {
    var rows = document.querySelectorAll('#tableBody .party-group-row');
    var row = null;
    Array.prototype.forEach.call(rows, function (r) { if (r.getAttribute('data-party-id') === pid) row = r; });
    if (row) { try { togglePartyGroupExpand(pid, row); } catch (e) {} }
  }
  function filterParty(pid) {
    var p = P(pid), nm = (p && p.name) ? p.name : '';
    state.partyFilter = pid;
    try { var pi = id('partySearchInput'); if (pi) pi.value = nm; } catch (e) {}
    try { activeFilters.partyName = nm; } catch (e) {}
    try { updatePartyFilterInfo(); } catch (e) {}
    render();
    toast('🔍 ' + (nm || 'સભ્ય') + ' — ફિલ્ટર લાગુ');
  }
  function editParty(pid) {
    if (!admin()) { toast('🔒 ફક્ત એડમિન'); return; }
    try { openSettings(); window.switchSettingsTab('parties'); } catch (e) {}
    setTimeout(function () {
      try { if (typeof startEditParty === 'function') startEditParty(pid); }
      catch (e2) { toast('⚠️ સેટિંગ → સભ્યો ખોલો'); }
    }, 220);
  }
  function shareLatest(pid) {
    var arr = [];
    try { arr = getFiltered() || []; } catch (e) { arr = []; }
    var mine = arr.filter(function (e) { return e.partyId === pid; })
      .sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    if (!mine.length) { toast('⚠️ આ સભ્યની કોઈ એન્ટ્રી નથી'); return; }
    try { shareEntryReceipt(mine[0].id); } catch (e) { toast('⚠️ રસીદ ખુલી નહીં'); }
  }

  /* ---------- events ---------- */
  function installEvents() {
    var body = id('tableBody');
    if (body) {
      body.addEventListener('click', function (e) {
        if (!staff()) return;
        var tgt = e.target;
        var grp = (tgt && tgt.closest) ? tgt.closest('.party-group-row') : null;
        if (grp) {
          if (state.view !== 'grouped' || state.passbookPid) return;
          if (state.behavior === 'expand') return; /* original inline handler keeps working */
          e.preventDefault(); e.stopPropagation();
          var pid = grp.getAttribute('data-party-id');
          if (state.behavior === 'none') { toast('🔒 નામ પર ક્લિક નિષ્ક્રિય છે'); return; }
          if (state.behavior === 'menu') { window.evmShowPartyMenu(pid, e); return; }
          if (state.behavior === 'passbook') { window.evmOpenPassbook(pid); return; }
          return;
        }
        var frow = (tgt && tgt.closest) ? tgt.closest('tr.evm-row') : null;
        if (frow && (state.view === 'flat' || state.passbookPid)) {
          e.stopPropagation();
          try { window.viewEntryDetail(frow.getAttribute('data-entry-id')); } catch (err) {}
        }
      }, true);
    }
    document.addEventListener('click', function (e) {
      var m = id('evmPartyMenu');
      if (m && m.classList.contains('open') && !m.contains(e.target)) hideMenu();
    }, true);
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var m = id('evmPartyMenu');
      if (m && m.classList.contains('open')) hideMenu();
      else if (state.passbookPid && staff()) window.evmClosePassbook();
    }, true);
  }

  /* ---------- hooks into the existing render pipeline ---------- */
  function evmDispatcher() {
    try { render(); }
    catch (e) {
      try { console.warn('[evm] dispatcher fallback', e); } catch (x) {}
      try { origRenderTable.apply(this, arguments); } catch (x2) {}
    }
  }
  /* A later "view scope" boot script calls renderPartyGroupsTable() directly,
     bypassing renderTable(). Hook the grouped renderer too, so a flat view can
     never be overwritten by grouped rows. */
  function groupWrapper() {
    if (!busy && staff() && (state.view === 'flat' || state.passbookPid) &&
        id('mainTableHead') && id('tableBody')) {
      try { renderFlat(); return; } catch (e) {}
    }
    return origGroups.apply(this, arguments);
  }
  function installGroupHook() {
    try {
      var lf = getLF();
      if (!lf || !lf.settings || typeof lf.settings.renderPartyGroupsTable !== 'function') return false;
      if (lf.settings.renderPartyGroupsTable === groupWrapper) return true;
      origGroups = lf.settings.renderPartyGroupsTable;
      lf.settings.renderPartyGroupsTable = groupWrapper;
      return true;
    } catch (e) { return false; }
  }

  function installHooks() {
    var lf = getLF();
    if (!lf || !lf.entries || typeof lf.entries.renderTable !== 'function') return false;
    if (!origRenderTable) origRenderTable = lf.entries.renderTable;
    if (!hooksInstalled) {
      lf.entries.renderTable = evmDispatcher;
      hooksInstalled = true;
    }
    installGroupHook();

    /* single-party filter from the action menu works for viewer too */
    if (typeof window.getFiltered === 'function' && !window.getFiltered.__evm) {
      var og = window.getFiltered;
      var wf = function () {
        var a = og.apply(this, arguments);
        if (state.partyFilter && a && a.filter) {
          a = a.filter(function (e) { return e.partyId === state.partyFilter; });
        }
        return a;
      };
      wf.__evm = true;
      window.getFiltered = wf;
    }
    if (typeof window.clearAllReportFilters === 'function' && !window.clearAllReportFilters.__evm) {
      var oc = window.clearAllReportFilters;
      var wc = function () { state.partyFilter = ''; return oc.apply(this, arguments); };
      wc.__evm = true;
      window.clearAllReportFilters = wc;
    }
    return true;
  }

  function ensureView() {
    try {
      installGroupHook();
      updateToggle(); syncRadios();
      if (!staff() || !origRenderTable) return;
      var head = id('mainTableHead');
      if (!head) return;
      var needFlat = (state.view === 'flat' || !!state.passbookPid);
      var hasFlat = !!head.querySelector('th[data-aym-click="ed02f2c7"]');
      if (needFlat !== hasFlat || state.passbookPid) render();
      else applyHint();
    } catch (e) {}
  }

  /* ---------- boot ---------- */
  loadState();
  syncRadios();
  installHooks();
  installEvents();
  function schedule() {
    setTimeout(ensureView, 30);
    setTimeout(ensureView, 950);
    setTimeout(ensureView, 2600);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule);
  else schedule();
})();

