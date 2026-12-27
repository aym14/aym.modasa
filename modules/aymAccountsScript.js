
/* ===== unified accounts model: one list, legacy-ID adapters ===== */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function v(id) { var e = $(id); return e ? String(e.value == null ? '' : e.value).trim() : ''; }
  function setV(id, x) { var e = $(id); if (e) e.value = x; }
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function q(id) { return esc(JSON.stringify(String(id))); }
  function toast(t) { try { if (typeof window.showToast === 'function') { window.showToast(t); return; } } catch (e) {} }
  function msg(t, ok) { var e = $('acctMsg'); if (e) { e.textContent = t; e.classList.toggle('acct-msg--success', !!ok); e.classList.toggle('acct-msg--error', !ok); } if (t) toast(t); }
  function newId() { try { return uid(); } catch (e) { return 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); } }
  function cats() { try { return (typeof categories !== 'undefined' && Array.isArray(categories)) ? categories : []; } catch (e) { return []; } }
  function mods() { try { return (typeof customModules !== 'undefined' && Array.isArray(customModules)) ? customModules : []; } catch (e) { return []; } }
  function ents() { try { return (typeof entries !== 'undefined' && Array.isArray(entries)) ? entries : []; } catch (e) { return []; } }
  function recs() { try { return (typeof moduleRecords !== 'undefined' && Array.isArray(moduleRecords)) ? moduleRecords : []; } catch (e) { return []; } }
  function admin() { try { return typeof isAdmin === 'function' ? !!isAdmin() : true; } catch (e) { return true; } }
  function now() { return new Date().toISOString(); }

  var KEY = (typeof S !== 'undefined' && S.accounts) ? S.accounts : 'fm_accounts_v1';
  var KINDS_KEY = 'fm_section_kinds_v1';
  var META = ['note', 'color', 'order', 'createdAt', 'updatedAt', 'hidden', 'primarySide', 'groupName'];
  var BUILTIN_KINDS = [{ id: 'general', name: 'સામાન્ય વિભાગ' }, { id: 'distribution', name: 'વિતરણ વિભાગ' }, { id: 'loan', name: 'લોન વિભાગ' }];
  window.aymAccounts = [];
  var uiDirty = false, lastSig = '', filter = 'all', query = '', mode = 'type', migrated = false;

  /* ===== user-managed section kinds (no more fixed distribution) ===== */
  function loadKinds() {
    var out = BUILTIN_KINDS.map(function (k) { return { id: k.id, name: k.name }; });
    try {
      var raw = localStorage.getItem(KINDS_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (Array.isArray(p)) p.forEach(function (k) {
          if (!k || !k.id || !k.name || k.id === 'general' || k.id === 'distribution' || k.id === 'loan') return;
          if (out.some(function (x) { return x.id === k.id || x.name.toLocaleLowerCase() === k.name.toLocaleLowerCase(); })) return;
          out.push({ id: String(k.id), name: String(k.name) });
        });
      }
    } catch (e) {}
    return out;
  }
  window.aymSectionKinds = loadKinds();
  function kinds() { return window.aymSectionKinds || BUILTIN_KINDS; }
  function saveKinds() {
    var custom = kinds().filter(function (k) { return k.id !== 'general' && k.id !== 'distribution' && k.id !== 'loan'; });
    try { localStorage.setItem(KINDS_KEY, JSON.stringify(custom)); } catch (e) {}
  }
  function kindName(id) {
    var k = kinds().find(function (x) { return x.id === id; });
    return k ? k.name : 'સામાન્ય વિભાગ';
  }
  function kindValid(id) { return kinds().some(function (k) { return k.id === id; }); }
  function kindOptions(sel) {
    return kinds().map(function (k) {
      return '<option value="' + esc(k.id) + '"' + (k.id === sel ? ' selected' : '') + '>' + esc(k.name) + '</option>';
    }).join('');
  }
  window.aymKindOptionsHtml = kindOptions;
  window.aymKindValid = kindValid;
  window.aymKindName = kindName;
  function kindHint() {
    var h = $('acctKindHint'), sel = $('acctKind');
    if (h && sel) h.textContent = 'પસંદ: ' + kindName(sel.value || 'general') + ' · બદલવા ડ્રોપડાઉન ખોલો';
    var db = $('acctDistBehaviour');
    if (db && sel) { if (sel.value === 'distribution') db.checked = true; if (sel.value === 'loan') db.checked = false; }
    var pen = $('acctPenaltyWrap'); if (pen) pen.hidden = !sel || sel.value !== 'loan';
  }
  window.aymKindHint = kindHint;
  function refreshKindSelects() {
    var s1 = $('acctKind');
    if (s1) {
      var keep = kindValid(s1.value) ? s1.value : 'general';
      s1.innerHTML = kindOptions(keep);
      s1.value = keep;
      kindHint();
    }
    var s2 = $('newModuleKind');
    if (s2) { var k2 = kindValid(s2.value) ? s2.value : 'general'; s2.innerHTML = kindOptions(k2); s2.value = k2; }
    var aq = $('aqKind');
    if (aq) { var kq = kindValid(aq.value) ? aq.value : 'general'; aq.innerHTML = kindOptions(kq); aq.value = kq; }
    Array.prototype.forEach.call(document.querySelectorAll('select[id^="ae_kind_"],select[id^="em_kind_"]'), function (s) {
      var k = kindValid(s.value) ? s.value : 'general';
      s.innerHTML = kindOptions(k); s.value = k;
    });
  }
  window.aymKindRefresh = refreshKindSelects;
  var kindAddTarget = 'new';
  window.aymKindTargetNew = function () { kindAddTarget = 'new'; };
  window.aymKindAdd = function (from) {
    kindAddTarget = from || 'new';
    var box = $('acctKindAddBox'), inp = $('acctNewKindName');
    if (box) {
      box.classList.remove('is-hidden');
      var form = $('acctForm'); if (form) form.open = true;
      try { box.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    }
    if (inp) { inp.value = ''; inp.focus(); }
    msg('નવા પ્રકારનું નામ લખી “✅ ઉમેરો” દબાવો', true);
    return true;
  };
  window.aymKindCancel = function () {
    var box = $('acctKindAddBox'); if (box) box.classList.add('is-hidden');
    var inp = $('acctNewKindName'); if (inp) inp.value = '';
  };
  window.aymKindConfirm = function () {
    var name = v('acctNewKindName');
    if (!name) { msg('⚠️ પહેલા નામ લખો', false); return false; }
    if (kinds().some(function (k) { return k.name.toLocaleLowerCase() === name.toLocaleLowerCase(); })) {
      msg('⚠️ આ પ્રકાર પહેલેથી છે', false); return false;
    }
    var id = 'k_' + newId();
    window.aymSectionKinds.push({ id: id, name: name });
    saveKinds(); refreshKindSelects();
    var sel = kindAddTarget === 'new' ? $('acctKind') : $('ae_kind_' + kindAddTarget);
    if (!sel) sel = $('acctKind');
    if (sel) { sel.value = id; }
    kindHint();
    window.aymKindCancel();
    msg('✅ નવો પ્રકાર "' + name + '" ઉમેરાયો અને પસંદ થયો', true);
    return true;
  };
  window.aymKindDelete = function (from) {
    var sel = from === 'new' ? $('acctKind') : $('ae_kind_' + from);
    if (!sel) return false;
    var id = sel.value;
    if (id === 'general' || id === 'distribution' || id === 'loan') { msg('⚠️ સામાન્ય / વિતરણ / લોન પ્રકાર ડિલીટ ન થાય', false); return false; }
    var used = (window.aymAccounts || []).filter(function (a) { return a.mode === 'section' && a.kind === id; }).length;
    if (used) { msg('⚠️ આ પ્રકાર ' + used + ' વિભાગમાં વપરાય છે — પહેલાં એ બદલો', false); return false; }
    if (!window.confirm('"' + kindName(id) + '" પ્રકાર ડિલીટ કરવો?')) return false;
    window.aymSectionKinds = kinds().filter(function (k) { return k.id !== id; });
    saveKinds(); refreshKindSelects();
    msg('🗑️ પ્રકાર ડિલીટ થયો', true);
    return true;
  };
  window.aymKindReset = function (from) {
    var sel = from === 'new' ? $('acctKind') : $('ae_kind_' + from);
    if (sel) { sel.value = 'general'; kindHint(); }
    msg('↺ સામાન્ય વિભાગ પસંદ થયો', true);
    return true;
  };
  window.aymKindsRestore = function (arr) {
    if (!Array.isArray(arr)) return;
    var base = BUILTIN_KINDS.map(function (k) { return { id: k.id, name: k.name }; });
    arr.forEach(function (k) {
      if (!k || !k.id || !k.name || k.id === 'general' || k.id === 'distribution' || k.id === 'loan') return;
      if (base.some(function (x) { return x.id === k.id || x.name.toLocaleLowerCase() === String(k.name).toLocaleLowerCase(); })) return;
      base.push({ id: String(k.id), name: String(k.name) });
    });
    window.aymSectionKinds = base;
    saveKinds(); refreshKindSelects();
  };

  /* --- adapters: accounts <-> legacy categories / customModules ---------- */
  function metaMap() {
    var m = {}; (window.aymAccounts || []).forEach(function (a) { if (a && a.id) m[a.id] = a; }); return m;
  }
  function fromLegacy() {
    var old = metaMap(), list = [];
    cats().forEach(function (c) {
      if (!c || !c.id) return;
      var o = Object.assign({}, c), prev = old[c.id];
      if (prev) META.forEach(function (k) { if (prev[k] !== undefined) o[k] = prev[k]; });
      o.mode = 'type'; list.push(o);
    });
    mods().forEach(function (m) {
      if (!m || !m.id) return;
      var o = Object.assign({}, m), prev = old[m.id];
      if (prev) META.forEach(function (k) { if (prev[k] !== undefined) o[k] = prev[k]; });
      o.mode = 'section'; list.push(o);
    });
    window.aymAccounts = list;
  }
  function toLegacy() {
    var C = [], M = [];
    (window.aymAccounts || []).forEach(function (a) {
      if (!a || !a.id) return;
      var o = Object.assign({}, a);
      delete o.mode; META.forEach(function (k) { delete o[k]; });
      if (a.mode === 'section') M.push(o); else C.push(o);
    });
    var ca = cats(), ma = mods();
    ca.length = 0; C.forEach(function (x) { ca.push(x); });
    ma.length = 0; M.forEach(function (x) { ma.push(x); });
  }
  function saveAccounts() {
    try {
      var serialized = JSON.stringify(window.aymAccounts || []);
      localStorage.setItem(KEY, serialized);
      return localStorage.getItem(KEY) === serialized;
    } catch (e) { return false; }
  }
  function sig() {
    return JSON.stringify((window.aymAccounts || []).map(function (a) {
      return [a.id, a.name, a.type, a.mode, a.givenCatId, a.recoveryCatId, a.penaltyCatId, a.kind, a.icon, a.note || '', a.groupName || '', !!a.distBehaviour, a.isLoanModule, !!a.loanPrimary, a.loanSelectionAt || ''];
    }));
  }
  function panelVisible() { var p = $('settingsAccounts'); return !!(p && p.classList.contains('active')); }
  function status(mig) {
    var el = $('acctStatus'); if (!el) return;
    var t = 0, s = 0;
    (window.aymAccounts || []).forEach(function (a) { if (a.mode === 'section') s++; else t++; });
    el.innerHTML = '✅ <b>' + (t + s) + '</b> ખાતાં — ' + t + ' પ્રકાર + ' + s + ' વિભાગ · જૂના ID સેવ કરેલા' + (mig ? ' · પહેલી વાર માઇગ્રેશન થયું' : '');
  }
  function reconcile(force) {
    if (uiDirty) { toLegacy(); uiDirty = false; }
    else fromLegacy();
    var sg = sig(), changed = sg !== lastSig, saved = true;
    /* Keep lastSig unchanged after a refused write so a later pass retries. */
    if (changed) { saved = saveAccounts(); if (saved) lastSig = sg; }
    else if (force) saved = saveAccounts();
    if (force || (changed && panelVisible())) render();
    status();
    return saved;
  }
  function refreshApp() {
    try { refreshAllSelects(); } catch (e) {}
    /* New ledger categories must immediately be selectable when assigning a
       default category to a member (both the settings form and quick-add modal). */
    try { LedgerFeatures.settings.updatePartyCategoryOptions('settingsParty'); } catch (e) {}
    try { LedgerFeatures.settings.updatePartyCategoryOptions('quickParty'); } catch (e) {}
    try { renderCategoryMultiDropdown(); } catch (e) {}
    try { renderSettingsCategories(); } catch (e) {}
    try { renderSettingsModules(); } catch (e) {}
    try { renderSidebarModules(); } catch (e) {}
    try { refreshEntryModulePanel(); } catch (e) {}
    try { refreshEntryViews(); } catch (e) {}
    try { updateAllScrollHints(); } catch (e) {}
  }
  function commit() {
    if (!admin()) { msg('🔒 ફક્ત એડમિન ફેરફાર કરી શકે', false); return false; }
    uiDirty = true;
    /* Update the legacy arrays BEFORE persistAll saves them. The persistAll
       wrapper reconciles accounts after saving, so reversing this order would
       write the previous categories/modules and resurrect deleted rows on reload. */
    try {
      toLegacy();
      uiDirty = false;
      var persisted = persistAll();
      if (persisted === false) saveAccounts();
    } catch (e) {
      toLegacy();
      uiDirty = false;
      saveAccounts();
    }
    reconcile(true);
    refreshApp();
    render();
    return true;
  }

  /* --- rendering: ONE list, sections with their type children ------------- */
  var KLABEL = ['આપેલ (જાવક)', 'વસૂલાત (આવક)', 'દંડ (આવક)'];
  var KKEY = ['givenCatId', 'recoveryCatId', 'penaltyCatId'];
  function childIdsOf() {
    var map = {};
    (window.aymAccounts || []).forEach(function (a) {
      if (a.mode !== 'section') return;
      KKEY.forEach(function (k) { if (a[k]) map[a[k]] = a.id; });
    });
    return map;
  }
  function usage(id, isSection) {
    if (isSection) return recs().filter(function (r) { return r.moduleId === id; }).length;
    return ents().filter(function (e) { return e.categoryId === id; }).length;
  }
  function acts(id) {
    return `<span class="acct-actions"><button type="button" data-aym-click="511e18a8" data-aym-args="${encodeURIComponent(JSON.stringify([id]))}" title="બદલો">✎</button><button type="button" class="del" data-aym-click="938f90e7" data-aym-args="${encodeURIComponent(JSON.stringify([id]))}" title="ડિલીટ">🗑</button></span>`;
  }
  function rowSection(a) {
    var n = usage(a.id, true);
    return '<div class="acct-row group" id="acct-row-' + esc(a.id) + '">' +
      '<span class="acct-ic">▣</span>' +
      '<span class="acct-name"><b>' + esc(a.name) + '</b><span class="acct-badge sec">વિભાગ</span>' +
      (loanAccount(a) ? ' <span class="acct-badge loan">' + (a.loanPrimary ? 'પસંદ કરેલ લોન' : 'લોન વિભાગ') + '</span>' : '') +
      ((a.kind === 'distribution' || a.distBehaviour) ? ' <span class="acct-badge dist">વિતરણ</span>' : (a.kind && a.kind !== 'general' && a.kind !== 'loan' ? ' <span class="acct-badge custom">' + esc(kindName(a.kind)) + '</span>' : '')) +
      (a.note ? ' <span class="acct-badge link">' + esc(a.note) + '</span>' : '') +
      '<small>' + n + ' રેકર્ડ · ID ' + esc(a.id) + '</small></span>' +
      '<span class="acct-use">' + n + '</span>' + acts(a.id) + '</div>';
  }
  function rowType(c, isChild, label) {
    var n = usage(c.id, false);
    return '<div class="acct-row' + (isChild ? ' child' : '') + '" id="acct-row-' + esc(c.id) + '">' +
      '<span class="acct-ic">' + (isChild ? '└' : '•') + '</span>' +
      '<span class="acct-name">' + (isChild ? '<span class="acct-branch">↳</span> ' : '') + '<b>' + esc(c.name) + '</b>' +
      ' <span class="acct-badge ' + (c.type === 'income' ? 'inc">આવક' : 'exp">જાવક') + '</span>' +
      (isChild ? ' <span class="acct-badge link">' + esc(label) + '</span>' : '') +
      (c.note ? ' <span class="acct-badge link">' + esc(c.note) + '</span>' : '') +
      (c.groupName ? '<small class="acct-parent-label">એકાઉન્ટ જૂથ: ' + esc(c.groupName) + '</small>' : '') +
      '<small>' + n + ' એન્ટ્રી · ID ' + esc(c.id) + '</small></span>' +
      '<span class="acct-use">' + n + '</span>' + acts(c.id) + '</div>';
  }
  function rowMissing(sectionId, key, label) {
    return '<div class="acct-row child"><span class="acct-ic">⚠</span>' +
      '<span class="acct-name">આ પ્રકારની કેટેગરી મળી નહીં (' + esc(label) + ')</span>' +
      '<span class="acct-use">—</span><span class="acct-actions">' +
      `<button type="button" data-aym-click="7030d558" data-aym-args="${encodeURIComponent(JSON.stringify([sectionId, key]))}">ફરી બનાવો</button></span></div>`;
  }
  function render() {
    var host = $('accountsList'); if (!host) return;
    refreshKindSelects();
    if (typeof aqRefreshGroups === 'function') aqRefreshGroups();
    var list = (window.aymAccounts || []).slice();
    var byId = {}; list.forEach(function (a) { if (a.mode === 'type') byId[a.id] = a; });
    var sections = list.filter(function (a) { return a.mode === 'section'; });
    var childIds = childIdsOf();
    var qq = query.toLocaleLowerCase();
    function match(a) { return !qq || String(a.name || '').toLocaleLowerCase().indexOf(qq) >= 0; }
    var html = '';
    sections.forEach(function (sec) {
      var allKids = KKEY.map(function (k, i) { return { id: sec[k], key: k, label: KLABEL[i] }; });
      var kids = allKids.filter(function (x) {
        if (filter !== 'income' && filter !== 'expense') return true;
        var c = x.id && byId[x.id];
        return c && c.type === filter;
      });
      if ((filter === 'income' || filter === 'expense') && !kids.length && !match(sec)) return;
      var anyMatch = match(sec) || allKids.some(function (x) { return x.id && byId[x.id] && match(byId[x.id]); });
      if (qq && !anyMatch) return;
      html += rowSection(sec);
      kids.forEach(function (x) {
        if (!x.id) return;
        html += byId[x.id] ? rowType(byId[x.id], true, x.label) : rowMissing(sec.id, x.key, x.label);
      });
    });
    if (filter !== 'section') {
      list.forEach(function (c) {
        if (c.mode !== 'type' || childIds[c.id]) return;
        if (filter === 'income' && c.type !== 'income') return;
        if (filter === 'expense' && c.type !== 'expense') return;
        if (!match(c)) return;
        html += rowType(c, false, '');
      });
    }
    if (!html) html = '<div class="acct-empty">કોઈ ખાતું મળ્યું નહીં. ઉપર “નવું ખાતું” માંથી બનાવો.</div>';
    host.innerHTML = html;
    status();
  }

  /* --- CRUD on the single accounts model --------------------------------- */
  function find(id) { return (window.aymAccounts || []).find(function (a) { return a.id === id; }) || null; }
  function dup(name, except) {
    var n = String(name || '').trim().toLocaleLowerCase();
    return (window.aymAccounts || []).some(function (a) { return a.id !== except && String(a.name || '').trim().toLocaleLowerCase() === n; });
  }
  function loanAccount(a) { return !!(a && a.mode === 'section' && (a.isLoanModule === true || (a.isLoanModule !== false && (a.kind === 'loan' || (typeof window.aymIsLoanModule === 'function' && window.aymIsLoanModule(a)))))); }
  function loanCategoryType(id) {
    var types = [];
    (window.aymAccounts || []).forEach(function (a) { if (!loanAccount(a)) return; if (a.givenCatId === id) types.push('expense'); if (a.recoveryCatId === id || a.penaltyCatId === id) types.push('income'); });
    return types.length && types.every(function (t) { return t === types[0]; }) ? types[0] : (types.length ? 'conflict' : '');
  }
  function accountKind(a) { return loanAccount(a) ? 'loan' : (a && a.kind === 'loan' && a.isLoanModule === false ? 'general' : (a && a.kind) || 'general'); }
  function loanNorm(name) { return String(name || '').trim().replace(/\s+/g, '').replace(/ુ/g, 'ૂ').toLocaleLowerCase(); }
  function loanAliases(name, type) {
    var n = loanNorm(name);
    if (type === 'expense' && (n === 'લોન' || n === 'લોનઆપેલ')) return ['લોન', 'લોનઆપેલ'];
    if (type === 'income' && n === 'લોનવસૂલાત') return [n];
    if (type === 'income' && n === 'લોનદંડ') return [n];
    return [];
  }
  function loanSectionNameAvailable(name, except) {
    var n = String(name || '').trim().toLocaleLowerCase();
    if (!n) return false;
    return !(window.aymAccounts || []).some(function (a) {
      if (!a || a.id === except || String(a.name || '').trim().toLocaleLowerCase() !== n) return false;
      var owner = childIdsOf()[a.id];
      return a.mode !== 'type' || !(n === 'લોન' && a.type === 'expense' && (!owner || (except && owner === except)));
    });
  }
  function loanCategory(name, type) {
    var n = String(name || '').trim().toLocaleLowerCase(), aliases = loanAliases(name, type), list = window.aymAccounts || [];
    var exact = list.find(function (a) { return a && String(a.name || '').trim().toLocaleLowerCase() === n; });
    if (!exact && aliases.length) exact = list.find(function (a) { return a && a.mode === 'type' && a.type === type && loanNorm(a.name) === loanNorm(name); });
    var found = exact;
    if (!found && aliases.length) found = list.find(function (a) { return a && a.mode === 'type' && a.type === type && aliases.indexOf(loanNorm(a.name)) >= 0 && !childIdsOf()[a.id]; }) || list.find(function (a) { return a && a.mode === 'type' && a.type === type && aliases.indexOf(loanNorm(a.name)) >= 0; });
    if (!found) return { id: null };
    if (found.mode !== 'type' || found.type !== type || childIdsOf()[found.id]) return { conflict: true };
    return { id: found.id };
  }
  function loanNamesValid(nm, given, recovery, penalty) {
    var section = String(nm || '').trim().toLocaleLowerCase(), names = [given, recovery, penalty].map(function (n) { return String(n || '').trim().toLocaleLowerCase(); });
    if (!loanSectionNameAvailable(nm) || names.some(function (n) { return !n; }) || new Set(names).size !== names.length) return false;
    if (section === names[0] && !(section === 'લોન' && loanCategory(given, 'expense').id)) return false;
    if (section === names[1] || section === names[2]) return false;
    return !loanCategory(given, 'expense').conflict && !loanCategory(recovery, 'income').conflict && !loanCategory(penalty, 'income').conflict;
  }
  function addLoanCategories(given, recovery, penalty) {
    var ids = {}, made = [];
    [[given, 'expense', 'givenCatId'], [recovery, 'income', 'recoveryCatId'], [penalty, 'income', 'penaltyCatId']].forEach(function (item) {
      var existing = loanCategory(item[0], item[1]);
      ids[item[2]] = existing.id || newId();
      if (!existing.id) { var c = { id: ids[item[2]], name: item[0], type: item[1], mode: 'type', createdAt: now() }; window.aymAccounts.push(c); made.push(c); }
    });
    return { ids: ids, made: made };
  }
  function selectLoanAccount(id) {
    return typeof window.aymApplyLoanSelection === 'function' && window.aymApplyLoanSelection(window.aymAccounts || [], id, true);
  }
  /* ===== new-account wizard: ONE name, 5 steps =========================== */
  var wiz = { step: 1, type: '', sec: '', last: null };
  function wizTaken(n, allowLoanCategory) {
    var x = String(n || '').trim().toLocaleLowerCase();
    if (!x) return false;
    if (allowLoanCategory && x === 'લોન' && loanSectionNameAvailable(n)) return false;
    return (window.aymAccounts || []).some(function (a) {
      return String(a.name || '').trim().toLocaleLowerCase() === x;
    });
  }
  function wizPlaceholders() {
    var n = v('acctName') || 'નામ';
    var g = $('acctGivenName'), r = $('acctRecName'), p = $('acctPenaltyName'), d = $('wizDispName');
    if (g) g.placeholder = 'આપોઆપ: ' + n + ' આપેલ';
    if (r) r.placeholder = 'આપોઆપ: ' + n + ' વસૂલાત';
    if (p) p.placeholder = 'આપોઆપ: ' + n + ' દંડ';
    if (d) d.textContent = v('acctName') || '—';
  }
  window.aymWizExistingChips = function () {
    var el = $('wizExisting'); if (!el) return;
    var uniq = [];
    (window.aymAccounts || []).forEach(function (a) {
      var n = String(a.name || '').trim();
      if (n && uniq.indexOf(n) < 0) uniq.push(n);
    });
    var show = uniq.slice(0, 14);
    var h = '<span class="wiz-chip">હાલનાં ખાતાં: ' + uniq.length + '</span>';
    show.forEach(function (n) { h += '<span class="wiz-chip">' + esc(n) + '</span>'; });
    if (uniq.length > show.length) h += '<span class="wiz-chip">…+' + (uniq.length - show.length) + '</span>';
    el.innerHTML = h;
  };
  window.aymWizLiveName = function () {
    var n = v('acctName'), h = $('wizNameHint');
    if (h) {
      if (!n) { h.className = 'wiz-hint'; h.textContent = 'નામ લખો — સિંગલ હોય તો પ્રકારનું નામ, આવક+જાવક વાળું હોય તો વિભાગનું નામ બનશે.'; }
      else if (wizTaken(n, true)) { h.className = 'wiz-hint bad'; h.textContent = '⚠️ આ નામ પહેલેથી છે — બીજું નામ આપો.'; }
      else { h.className = 'wiz-hint ok'; h.textContent = '✅ “' + n + '” ઉપલબ્ધ છે — આ એક જ નામ આખા ફોર્મમાં વપરાશે.'; }
    }
    wizPlaceholders();
  };
  window.aymWizType = function (t) {
    wiz.type = (t === 'income') ? 'income' : 'expense';
    setV('acctType', wiz.type);
    var a = $('wizTypeIncome'), b = $('wizTypeExpense');
    if (a) a.classList.toggle('on', wiz.type === 'income');
    if (b) b.classList.toggle('on', wiz.type === 'expense');
    msg('');
  };
  window.aymWizSec = function (s) {
    wiz.sec = (s === 'pair') ? 'pair' : 'single';
    mode = (wiz.sec === 'pair') ? 'section' : 'type';
    var a = $('wizSecSingle'), b = $('wizSecPair');
    if (a) a.classList.toggle('on', wiz.sec === 'single');
    if (b) b.classList.toggle('on', wiz.sec === 'pair');
    msg('');
  };
  window.aymWizGo = function (n) {
    wiz.step = n;
    Array.prototype.forEach.call(document.querySelectorAll('.acct-form .wiz-pane'), function (p) {
      p.classList.toggle('on', Number(p.getAttribute('data-wstep')) === n);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#wizSteps li'), function (li, i) {
      li.classList.toggle('on', i + 1 === n);
      li.classList.toggle('done', i + 1 < n);
    });
    var sub = $('wizStepSub');
    if (sub) sub.textContent = n <= 5 ? ('પગલું ' + n + ' / 5') : 'પરિણામ';
    var bk = $('wizBack'), nx = $('acctAddBtn'), ed = $('wizEdit'), ft = $('wizFoot');
    if (bk) bk.disabled = (n === 1 || n === 6);
    if (nx) { nx.classList.toggle('is-hidden', n === 6); nx.textContent = (n === 5 ? '✅ ઉમેરો (Add)' : 'આગળ ➡️'); }
    if (ed) ed.classList.toggle('is-hidden', n !== 5);
    if (ft) ft.classList.toggle('is-hidden', n === 6);
    if (n === 4) wizSetupDetails();
    if (n === 5) wizSummary();
    wizPlaceholders();
    window.aymWizExistingChips();
    msg('');
    try { var p = $('accountsScroll'); if (p) p.scrollTop = 0; } catch (e) {}
  };
  function wizSetupDetails() {
    var pair = wiz.sec === 'pair';
    var p = $('wizPairOnly'), so = $('wizSingleOnly');
    if (p) p.classList.toggle('is-hidden', !pair);
    if (so) so.classList.toggle('is-hidden', pair);
    var h = $('wizDetailTitle'), sub = $('wizDetailSub');
    if (h) h.textContent = pair ? '4️⃣ વિભાગની વિગત ભરો' : '4️⃣ પ્રકારની વિગત ભરો';
    if (sub) sub.textContent = pair
      ? 'પગલું 3 માં “આવક+જાવક વાળું” પસંદ કર્યું છે — નામ ફરીથી પૂછાતું નથી.'
      : 'પગલું 3 માં “સિંગલ” પસંદ કર્યું છે — ફક્ત વૈકલ્પિક નોંધ સિવાય કંઈ પૂછાતું નથી.';
    try { window.aymKindRefresh(); } catch (e) {}
    try { window.aymKindHint(); } catch (e) {}
    wizPlaceholders();
  }
  function wizTypeName() { return wiz.type === 'income' ? '📈 આવક (Income)' : '📉 જાવક (Expense)'; }
  function wizSummary() {
    var nm = v('acctName'), pair = wiz.sec === 'pair', rows = [];
    rows.push(['1. Category / નામ', nm || '—']);
    rows.push(['2. Type', wizTypeName()]);
    rows.push(['3. વિભાગ', pair ? '📦 આવક + જાવક વાળું (જોડી)' : '🏷️ સિંગલ (એક પ્રકાર)']);
    if (pair) {
      rows.push(['આપવાની (જાવક)', v('acctGivenName') || (nm + ' આપેલ')]);
      rows.push(['વસૂલાત (આવક)', v('acctRecName') || (nm + ' વસૂલાત')]);
      if (v('acctKind') === 'loan') rows.push(['દંડ (આવક)', v('acctPenaltyName') || (nm + ' દંડ')]);
      rows.push(['વિભાગનો પ્રકાર', kindName(v('acctKind') || 'general')]);
      rows.push(['વિતરણ ગણતરી', (v('acctKind') === 'distribution' || ($('acctDistBehaviour') && $('acctDistBehaviour').checked)) ? 'હા' : 'ના']);
      rows.push(['આઇકન', v('acctIcon') || 'fa-layer-group']);
      rows.push(['મુખ્ય દિશા', wizTypeName()]);
    } else {
      rows.push(['નોંધ', v('acctNote') || '—']);
    }
    var box = $('wizSum');
    if (box) box.innerHTML = rows.map(function (r) {
      return '<div class="r"><b>' + esc(r[0]) + '</b><span>' + esc(r[1]) + '</span></div>';
    }).join('');
    var c = $('wizSumCount');
    if (c) c.innerHTML = pair
      ? (v('acctKind') === 'loan' ? '📦 લોન વિભાગ + આપેલ / વસૂલાત / દંડ કેટેગરી; હાલનાં નામનો ID જળવાશે.' : '📦 ઉમેરતાં <b>3 રેકોર્ડ</b> બનશે: 1 વિભાગ (નામ: ' + esc(nm) + ') + 2 પ્રકાર.')
      : '🏷️ ઉમેરતાં <b>1 રેકોર્ડ</b> બનશે: પ્રકાર (નામ: ' + esc(nm) + ').';
  }
  function wizValidate(n) {
    var nm = v('acctName');
    if (n === 1) {
      if (!nm) { msg('⚠️ ખાતાનું નામ લખો', false); return false; }
      if (wizTaken(nm, true)) { msg('⚠️ આ નામ પહેલેથી છે — બીજું નામ આપો', false); return false; }
    }
    if (n === 2 && !wiz.type) { msg('⚠️ આવક કે જાવક પસંદ કરો', false); return false; }
    if (n === 3 && !wiz.sec) { msg('⚠️ સિંગલ કે આવક+જાવક વાળું — એક પસંદ કરો', false); return false; }
    if (n === 4) {
      if (!nm || (v('acctKind') === 'loan' && wiz.sec === 'pair' ? !loanSectionNameAvailable(nm) : wizTaken(nm))) { msg('⚠️ નામ બદલવા પગલું 1 પર જાઓ', false); window.aymWizGo(1); return false; }
      var box = $('acctKindAddBox');
      if (box && !box.classList.contains('is-hidden') && v('acctNewKindName')) {
        try { window.aymKindTargetNew(); } catch (e) {}
        if (!window.aymKindConfirm()) return false;
      } else { try { window.aymKindCancel(); } catch (e) {} }
      if (wiz.sec === 'pair') {
        var gn = v('acctGivenName') || (nm + ' આપેલ');
        var rn = v('acctRecName') || (nm + ' વસૂલાત');
        var pn = v('acctPenaltyName') || (nm + ' દંડ');
        if (v('acctKind') === 'loan') {
          if (!loanNamesValid(nm, gn, rn, pn)) { msg('⚠️ લોન કેટેગરીનાં નામ અલગ રાખો; જોડાયેલ કેટેગરી માટે હાલનો વિભાગ પસંદ કરો.', false); return false; }
        } else {
          if (gn.toLocaleLowerCase() === rn.toLocaleLowerCase()) { msg('⚠️ બંને પ્રકારનાં નામ અલગ રાખો', false); return false; }
          var nlow = nm.toLocaleLowerCase();
          if (gn.toLocaleLowerCase() === nlow || rn.toLocaleLowerCase() === nlow || wizTaken(gn) || wizTaken(rn)) {
            msg('⚠️ આ પ્રકારનું નામ પહેલેથી છે — બીજું નામ આપો', false); return false;
          }
        }
      }
    }
    return true;
  }
  window.aymWizNext = function () {
    if (wiz.step === 5) { window.aymAccountCreate(); return; }
    if (!wizValidate(wiz.step)) return;
    window.aymWizGo(wiz.step + 1);
  };
  window.aymWizBack = function () { if (wiz.step > 1) window.aymWizGo(wiz.step - 1); };
  window.aymWizRestart = function () {
    wiz.type = ''; wiz.sec = ''; wiz.last = null; mode = 'type';
    ['acctName', 'acctGivenName', 'acctRecName', 'acctPenaltyName', 'acctNote', 'acctNewKindName'].forEach(function (id) { setV(id, ''); });
    setV('acctType', 'expense');
    var kg = $('acctKind'); if (kg) kg.value = 'general';
    var db0 = $('acctDistBehaviour'); if (db0) db0.checked = false;
    try { window.aymKindCancel(); } catch (e) {}
    ['wizTypeIncome', 'wizTypeExpense', 'wizSecSingle', 'wizSecPair'].forEach(function (id) {
      var e = $(id); if (e) e.classList.remove('on');
    });
    window.aymWizLiveName();
    window.aymWizGo(1);
  };
  function wizResult(L) {
    var okEl = $('wizOk'), tr = $('wizTree');
    if (okEl) okEl.innerHTML = '✅ <b>' + esc(L.name) + '</b> — ' +
      (L.pair ? (L.items.some(loanAccount) ? 'લોન વિભાગ' : 'વિભાગ + 2 પ્રકાર') : 'સિંગલ પ્રકાર') + ' બની ગયું. કુલ <b>' + L.items.length +
      '</b> રેકોર્ડ ઉમેરાયા. નીચે “હિસાબનાં ખાતાં” યાદીમાં પણ દેખાશે.';
    if (tr) {
      var h = '<span class="root">📁 હિસાબનાં ખાતાં — એક જ યાદી</span><span class="wz-tag root">name</span><ul>';
      var sec = L.items.filter(function (x) { return x.mode === 'section'; })[0];
      if (sec) {
        h += '<li>📦 <b>' + esc(sec.name) + '</b><span class="wz-tag sec">વિભાગ</span>' +
          '<span class="wz-tag k">' + esc(kindName(sec.kind)) + '</span><ul>';
        var children = loanAccount(sec) ? [find(sec.givenCatId), find(sec.recoveryCatId), find(sec.penaltyCatId)].filter(Boolean) : L.items.filter(function (x) { return x.mode === 'type'; });
        children.forEach(function (t) {
          h += '<li>' + esc(t.name) + '<span class="wz-tag ' + (t.type === 'income' ? 'inc">આવક' : 'exp">જાવક') + '</span></li>';
        });
        h += '</ul></li>';
      } else {
        L.items.forEach(function (t) {
          h += '<li>🏷️ <b>' + esc(t.name) + '</b><span class="wz-tag ' + (t.type === 'income' ? 'inc">આવક' : 'exp">જાવક') + '</span></li>';
        });
      }
      tr.innerHTML = h + '</ul>';
    }
    window.aymWizGo(6);
  }

  /* --- CRUD on the single accounts model (wizard-driven create) ----------- */
  window.aymAccountCreate = function () {
    if (!admin()) { msg('🔒 ફક્ત એડમિન', false); return false; }
    if (!wizValidate(4)) { if (wiz.step !== 1) window.aymWizGo(4); return false; }
    var nm = v('acctName'), pair = wiz.sec === 'pair', made = [], okText;
    if (!pair) {
      var rec = { id: newId(), name: nm, type: (wiz.type || v('acctType') || 'expense'),
        mode: 'type', createdAt: now() };
      var note = v('acctNote'); if (note) rec.note = note;
      window.aymAccounts.push(rec); made.push(rec);
      okText = '✅ પ્રકાર "' + nm + '" બન્યો — એક જ નામથી 1 રેકોર્ડ';
    } else {
      var gn = v('acctGivenName') || (nm + ' આપેલ');
      var rn = v('acctRecName') || (nm + ' વસૂલાત');
      var pn = v('acctPenaltyName') || (nm + ' દંડ');
      var kind = kindValid(v('acctKind')) ? v('acctKind') : 'general', isLoan = kind === 'loan';
      var sid = 'mod_' + newId(), ids, children;
      if (isLoan) { var catsMade = addLoanCategories(gn, rn, pn); ids = catsMade.ids; children = catsMade.made; }
      else { var gid = newId(), rid = newId(); ids = { givenCatId: gid, recoveryCatId: rid }; children = [{ id: gid, name: gn, type: 'expense', mode: 'type', createdAt: now() }, { id: rid, name: rn, type: 'income', mode: 'type', createdAt: now() }]; window.aymAccounts.push.apply(window.aymAccounts, children); }
      var selectedIcon = v('acctIcon');
      var sec = { id: sid, name: nm, icon: isLoan && (!selectedIcon || selectedIcon === 'fa-layer-group') ? 'fa-hand-holding-usd' : (selectedIcon || 'fa-layer-group'),
        kind: kind, isLoanModule: isLoan,
        distBehaviour: (kind === 'distribution' || (kind !== 'loan' && !!($('acctDistBehaviour') && $('acctDistBehaviour').checked))),
        givenCatId: ids.givenCatId, recoveryCatId: ids.recoveryCatId, primarySide: (wiz.type || 'expense'),
        mode: 'section', createdAt: now() };
      if (isLoan) sec.penaltyCatId = ids.penaltyCatId;
      window.aymAccounts.push(sec); if (isLoan) selectLoanAccount(sid);
      made.push(sec); made = made.concat(children);
      okText = isLoan ? '✅ લોન વિભાગ "' + nm + '" મેન્યુઅલ બન્યો.' : '✅ વિભાગ "' + nm + '" + 2 પ્રકાર બન્યાં — એક જ નામથી 3 રેકોર્ડ';
    }
    commit();
    wiz.last = { name: nm, pair: pair, items: made };
    wizResult(wiz.last);
    ['acctName', 'acctGivenName', 'acctRecName', 'acctPenaltyName', 'acctNote'].forEach(function (id) { setV(id, ''); });
    msg(okText, true);
    return true;
  };
  window.aymAccountClearForm = function () { window.aymWizRestart(); };
  window.aymAccountMode = function (m) { window.aymWizSec(m === 'section' ? 'pair' : 'single'); };
  window.aymAccountToggleForm = function () {
    var p = $('acctQuick');
    if (p) { p.scrollIntoView({ behavior: 'smooth', block: 'start' }); var n = $('aqName'); if (n) n.focus({ preventScroll: true }); }
  };
  function aqTr(text) {
    try { return typeof window.aymTranslate === 'function' ? window.aymTranslate(text) : text; } catch (_) { return text; }
  }
  function aqGroupList() {
    var seen = {}, out = [];
    (window.aymAccounts || []).forEach(function (a) {
      var cand = a && a.mode === 'section' ? String(a.name || '').trim() : String((a && a.groupName) || '').trim();
      if (!cand) return;
      var k = cand.toLocaleLowerCase();
      if (!seen[k]) { seen[k] = true; out.push(cand); }
    });
    return out;
  }
  function aqExistingSection(name) {
    var n = String(name || '').trim().toLocaleLowerCase();
    return (window.aymAccounts || []).find(function (a) { return a && a.mode === 'section' && String(a.name || '').trim().toLocaleLowerCase() === n; }) || null;
  }
  var aqGroupSig = '';
  function aqRefreshGroups() {
    var sel = $('aqGroupSelect');
    if (!sel) return;
    var groups = aqGroupList();
    var langKey = 'gu';
    try { if (typeof window.aymGetLang === 'function') langKey = window.aymGetLang() || 'gu'; } catch (_) {}
    var sig = langKey + '|' + groups.join('\x1f');
    var name = String(($('aqName') || {}).value || '').trim();
    var customNew = String(($('aqAccountName') || {}).value || '').trim();
    var autoName = customNew || name;
    var newLabel = autoName
      ? (aqTr('＋ નવો વિભાગ બનાવો') + ' (' + aqTr('આપોઆપ') + ': ' + autoName + ')')
      : aqTr('＋ નવો વિભાગ બનાવો');
    if (sig !== aqGroupSig) {
      var prev = sel.value || '__new__';
      var html = '<option value="__new__">' + esc(newLabel) + '</option>';
      if (groups.length) {
        html += '<optgroup label="' + esc(aqTr('હાલનાં વિભાગો / જૂથો')) + '">' +
          groups.map(function (g) { return '<option value="' + esc(g) + '">' + esc(g) + '</option>'; }).join('') +
          '</optgroup>';
      }
      sel.innerHTML = html;
      sel.value = (prev !== '__new__' && groups.indexOf(prev) >= 0) ? prev : '__new__';
      aqGroupSig = sig;
    } else if (sel.options && sel.options[0] && sel.options[0].textContent !== newLabel) {
      sel.options[0].textContent = newLabel;
    }
  }
  function aqUpdate() {
    var name = String(($('aqName') || {}).value || '').trim();
    var sel = $('aqGroupSelect');
    var acctInp = $('aqAccountName');
    var isNewGroup = !sel || !sel.value || sel.value === '__new__';
    if (isNewGroup && acctInp && acctInp.dataset.aqManual !== '1' && acctInp.value !== name) {
      acctInp.value = name;
    }
    aqRefreshGroups();
    isNewGroup = !sel || !sel.value || sel.value === '__new__';
    var group = isNewGroup ? (String((acctInp || {}).value || '').trim() || name) : String(sel.value || '').trim();
    var pair = !!(document.querySelector('input[name="aqShape"]:checked') && document.querySelector('input[name="aqShape"]:checked').value === 'pair');
    var type = (document.querySelector('input[name="aqType"]:checked') || {}).value || 'income';
    var box = $('aqPairFields'), note = $('aqNoteWrap');
    if (box) box.hidden = !pair;
    if (note) note.hidden = pair;
    var newWrap = $('aqNewGroupWrap'), newOpts = $('aqNewSecOpts'), exHint = $('aqExistingHint'), autoBadge = $('aqAutoBadge');
    if (newWrap) newWrap.hidden = !isNewGroup;
    if (newOpts) newOpts.hidden = !isNewGroup;
    if (exHint) exHint.hidden = isNewGroup;
    if (autoBadge) autoBadge.hidden = !(isNewGroup && (!acctInp || acctInp.dataset.aqManual !== '1'));
    var existing = !isNewGroup && aqExistingSection(group), exLoan = $('aqExistingLoanWrap'), loanCheck = $('aqExistingLoan');
    if (exLoan) exLoan.hidden = !existing;
    if (loanCheck && !existing) loanCheck.checked = false;
    var selectExisting = !!(existing && loanCheck && loanCheck.checked), categoryFields = $('aqCategoryFields');
    if (categoryFields) categoryFields.hidden = selectExisting;
    if (exHint) exHint.hidden = isNewGroup || selectExisting;
    var loanKind = !!($('aqKind') && $('aqKind').value === 'loan'), loanOpts = $('aqLoanOptions'), distWrap = $('aqDistributionWrap'), dist = $('aqDistribution');
    if (loanOpts) loanOpts.hidden = !loanKind;
    if (distWrap) distWrap.hidden = loanKind;
    if (dist && loanKind) dist.checked = false;
    var create = $('aqCreate'); if (create) create.textContent = aqTr(existing && loanCheck && loanCheck.checked ? 'લોન વિભાગ તરીકે પસંદ કરો' : 'ખાતું બનાવો');
    var gInp = $('aqGiven'), rInp = $('aqRecovery');
    if (gInp) {
      var gPh = name ? (aqTr('આપોઆપ') + ': ' + name + ' ' + aqTr('આપેલ')) : aqTr('આપોઆપ: [નામ] આપેલ');
      if (gInp.placeholder !== gPh) gInp.placeholder = gPh;
    }
    if (rInp) {
      var rPh = name ? (aqTr('આપોઆપ') + ': ' + name + ' ' + aqTr('વસૂલાત')) : aqTr('આપોઆપ: [નામ] વસૂલાત');
      if (rInp.placeholder !== rPh) rInp.placeholder = rPh;
    }
    var givenVal = String((gInp || {}).value || '').trim();
    var recVal = String((rInp || {}).value || '').trim();
    var penInp = $('aqPenalty'), penVal = String((penInp || {}).value || '').trim();
    if (penInp) { var penPh = name ? (aqTr('આપોઆપ') + ': ' + name + ' ' + aqTr('દંડ')) : aqTr('આપોઆપ: [નામ] દંડ'); if (penInp.placeholder !== penPh) penInp.placeholder = penPh; }
    var givenDisp = givenVal || (name ? name + ' ' + aqTr('આપેલ') : aqTr('આપેલ કેટેગરી'));
    var recDisp = recVal || (name ? name + ' ' + aqTr('વસૂલાત') : aqTr('વસૂલાત કેટેગરી'));
    var penDisp = penVal || (name ? name + ' ' + aqTr('દંડ') : aqTr('દંડની કેટેગરી'));
    var tree = $('aqTree'), count = $('aqPreviewCount');
    if (tree) tree.innerHTML = selectExisting
      ? '<div class="aq-node aq-root"><span>📁 ' + esc(existing.name) + '</span><small class="aq-sec-tag">' + esc(aqTr('લોન વિભાગ')) + '</small></div><div class="aq-children">' + KKEY.map(function (k, i) { var c = find(existing[k]); return c ? '<div class="aq-node"><span>↳ ' + esc(c.name) + '</span><small class="' + (i === 0 ? 'aq-exp' : 'aq-inc') + '">' + esc(aqTr(i === 0 ? 'જાવક' : 'આવક')) + '</small></div>' : ''; }).join('') + '</div>'
      : (!name
        ? '<div class="aq-placeholder">' + esc(aqTr('કેટેગરીનું નામ લખતાં જ પૂર્વાવલોકન દેખાશે.')) + '</div>'
        : (pair
          ? '<div class="aq-node aq-root"><span>📁 ' + esc(group || name) + '</span><small class="aq-sec-tag">' + esc(aqTr(isNewGroup ? 'વિભાગ' : 'હાલનું જૂથ')) + '</small></div><div class="aq-children"><div class="aq-node"><span>↳ ' + esc(givenDisp) + '</span><small class="aq-exp">' + esc(aqTr('જાવક')) + '</small></div><div class="aq-node"><span>↳ ' + esc(recDisp) + '</span><small class="aq-inc">' + esc(aqTr('આવક')) + '</small></div>' + (isNewGroup && loanKind ? '<div class="aq-node"><span>↳ ' + esc(penDisp) + '</span><small class="aq-inc">' + esc(aqTr('આવક')) + '</small></div>' : '') + '</div>'
          : '<div class="aq-node aq-root"><span>' + (type === 'income' ? '↗ ' : '↙ ') + esc(name) + '</span><small class="' + (type === 'income' ? 'aq-inc' : 'aq-exp') + '">' + esc(aqTr(type === 'income' ? 'આવક' : 'જાવક')) + '</small></div>'));
    if (count) {
      var cText = selectExisting ? aqTr('હાલનો વિભાગ પસંદ થશે — કોઈ નવો ID બનશે નહીં') : (!name
        ? aqTr('આપમેળે રચનાનો નમૂનો')
        : (pair ? aqTr(isNewGroup ? (loanKind ? 'લોન વિભાગ + આપેલ / વસૂલાત / દંડ કેટેગરી' : 'બનશે: 1 વિભાગ + 2 કેટેગરી') : 'ઉમેરાશે: 2 કેટેગરી (હાલના જૂથમાં)') : aqTr('બનશે: 1 આવક/જાવક કેટેગરી')));
      if (count.textContent !== cText) count.textContent = cText;
    }
  }
  window.aymQuickAccountRefresh = function () { aqGroupSig = ''; aqUpdate(); };
  window.aymQuickAccountCreate = function () {
    var categoryName = String(($('aqName') || {}).value || '').trim();
    var pair = !!(document.querySelector('input[name="aqShape"]:checked') && document.querySelector('input[name="aqShape"]:checked').value === 'pair');
    var sel = $('aqGroupSelect');
    var isNewGroup = !sel || !sel.value || sel.value === '__new__';
    var accountName = pair
      ? (isNewGroup ? (String(($('aqAccountName') || {}).value || '').trim() || categoryName) : String(sel.value || '').trim())
      : categoryName;
    var type = (document.querySelector('input[name="aqType"]:checked') || {}).value || 'income';
    var message = $('aqMessage');
    function fail(text) { if (message) { message.textContent = aqTr(text); message.className = 'error'; } return false; }
    if (!admin()) return fail('🔒 ફક્ત એડમિન ખાતું બનાવી શકે.');
    var existing = pair && !isNewGroup ? aqExistingSection(accountName) : null;
    var selectExisting = existing && $('aqExistingLoan') && $('aqExistingLoan').checked;
    if (selectExisting) {
      var existingGiven = find(existing.givenCatId), existingRecovery = find(existing.recoveryCatId);
      if (!existingGiven || existingGiven.type !== 'expense' || !existingRecovery || existingRecovery.type !== 'income') return fail('⚠️ પહેલાં હાલના વિભાગમાં આપેલ (જાવક) અને વસૂલાત (આવક) કેટેગરી જોડો.');
      if (!selectLoanAccount(existing.id)) return fail('⚠️ ઉપયોગમાં રહેલા વિતરણ વિભાગને લોનમાં બદલી શકાતો નથી.');
      commit(); if (message) { message.textContent = aqTr('✅ હાલનો વિભાગ લોન લેજર તરીકે પસંદ થયો.'); message.className = 'ok'; } return true;
    }
    if (!categoryName) return fail('⚠️ કેટેગરી / ખાતાનું નામ લખો.');
    if (pair && !accountName) return fail('⚠️ વિભાગ માટે એકાઉન્ટ / જૂથનું નામ લખો.');
    var given = String(($('aqGiven') || {}).value || '').trim() || (categoryName + ' આપેલ');
    var recovery = String(($('aqRecovery') || {}).value || '').trim() || (categoryName + ' વસૂલાત');
    var penalty = String(($('aqPenalty') || {}).value || '').trim() || (categoryName + ' દંડ');
    var loanKind = pair && isNewGroup && $('aqKind') && $('aqKind').value === 'loan';
    if (pair && isNewGroup) {
      var names = [accountName, given, recovery].map(function (x) { return x.trim().toLocaleLowerCase(); });
      if (loanKind ? !loanNamesValid(accountName, given, recovery, penalty) : (names[0] === names[1] || names[0] === names[2] || names[1] === names[2] || dup(accountName) || dup(given) || dup(recovery)))
        return fail(loanKind ? '⚠️ લોન કેટેગરીનાં નામ અલગ રાખો; જોડાયેલ કેટેગરી માટે હાલનો વિભાગ પસંદ કરો.' : '⚠️ વિભાગ અથવા તેની કેટેગરીનું નામ પહેલેથી છે/એકસરખું છે. નામ બદલો.');
    } else if (pair && !isNewGroup) {
      var gLow = given.trim().toLocaleLowerCase(), rLow = recovery.trim().toLocaleLowerCase();
      if (gLow === rLow || dup(given) || dup(recovery))
        return fail('⚠️ આ કેટેગરીનું નામ પહેલેથી છે/એકસરખું છે. નામ બદલો.');
    } else if (dup(categoryName)) return fail('⚠️ આ કેટેગરીનું નામ પહેલેથી છે. બીજું નામ આપો.');

    setV('acctName', accountName);
    setV('acctGivenName', given); setV('acctRecName', recovery);
    setV('acctNote', ($('aqNote') || {}).value || ''); setV('acctType', type);
    if ($('acctKind') && $('aqKind')) $('acctKind').value = $('aqKind').value || 'general';
    if ($('acctDistBehaviour') && $('aqDistribution')) $('acctDistBehaviour').checked = !!$('aqDistribution').checked;
    window.aymWizType(type); window.aymWizSec(pair ? 'pair' : 'single');
    var made = [];
    if (!pair) {
      var rec = { id: newId(), name: categoryName, type: type, mode: 'type', createdAt: now() };
      var note = String(($('aqNote') || {}).value || '').trim(); if (note) rec.note = note;
      window.aymAccounts.push(rec); made.push(rec);
    } else if (!isNewGroup) {
      var egid = newId(), erid = newId();
      var eg = { id: egid, name: given, type: 'expense', mode: 'type', groupName: accountName, createdAt: now() };
      var er = { id: erid, name: recovery, type: 'income', mode: 'type', groupName: accountName, createdAt: now() };
      window.aymAccounts.push(eg, er); made.push(eg, er);
    } else {
      var sid = 'mod_' + newId(), kind = kindValid(($('aqKind') || {}).value) ? $('aqKind').value : 'general', ids, children;
      if (loanKind) { var catsMade = addLoanCategories(given, recovery, penalty); ids = catsMade.ids; children = catsMade.made; }
      else { var gid = newId(), rid = newId(); ids = { givenCatId: gid, recoveryCatId: rid }; children = [{ id: gid, name: given, type: 'expense', mode: 'type', createdAt: now() }, { id: rid, name: recovery, type: 'income', mode: 'type', createdAt: now() }]; window.aymAccounts.push.apply(window.aymAccounts, children); }
      var selectedIcon = $('acctIcon') && $('acctIcon').value;
      var sec = { id: sid, name: accountName, icon: loanKind && (!selectedIcon || selectedIcon === 'fa-layer-group') ? 'fa-hand-holding-usd' : (selectedIcon || 'fa-layer-group'),
        kind: kind, isLoanModule: loanKind,
        distBehaviour: (kind === 'distribution' || (kind !== 'loan' && !!($('aqDistribution') && $('aqDistribution').checked))),
        givenCatId: ids.givenCatId, recoveryCatId: ids.recoveryCatId, primarySide: type, mode: 'section', createdAt: now() };
      if (loanKind) sec.penaltyCatId = ids.penaltyCatId;
      window.aymAccounts.push(sec); if (loanKind) selectLoanAccount(sid);
      made.push(sec); made = made.concat(children);
    }
    commit();
    wiz.last = { name: pair ? accountName : categoryName, pair: pair, items: made };
    if (message) { message.textContent = aqTr('✅ ખાતું ઉમેરાયું.'); message.className = 'ok'; }
    aqGroupSig = '';
    render(); status(); aqUpdate();
    return true;
  };
  window.aymQuickAccountClear = function () {
    ['aqAccountName','aqName','aqGiven','aqRecovery','aqPenalty','aqNote'].forEach(function (id) { if ($(id)) $(id).value = ''; });
    if ($('aqAccountName')) $('aqAccountName').dataset.aqManual = '';
    if ($('aqGroupSelect')) $('aqGroupSelect').value = '__new__';
    if ($('aqKind')) $('aqKind').value = 'general';
    if ($('aqExistingLoan')) $('aqExistingLoan').checked = false;
    if ($('aqDistribution')) $('aqDistribution').checked = false;
    var income = document.querySelector('input[name="aqType"][value="income"]'), single = document.querySelector('input[name="aqShape"][value="single"]');
    if (income) income.checked = true; if (single) single.checked = true;
    if ($('aqMessage')) $('aqMessage').textContent = '';
    aqGroupSig = '';
    aqUpdate();
  };
  (function initQuickAccount() {
    try { window.aymKindRefresh(); } catch (e) {}
    var source = $('acctKind'), target = $('aqKind');
    if (source && target) { target.innerHTML = source.innerHTML; target.value = source.value || 'general'; }
    var acctInp = $('aqAccountName');
    if (acctInp) {
      acctInp.addEventListener('input', function () {
        var v = String(acctInp.value || '').trim();
        var n = String(($('aqName') || {}).value || '').trim();
        acctInp.dataset.aqManual = (v && v !== n) ? '1' : '';
        aqUpdate();
      });
    }
    var gSel = $('aqGroupSelect');
    if (gSel) {
      gSel.addEventListener('change', function () {
        if ($('aqExistingLoan')) $('aqExistingLoan').checked = false;
        if (gSel.value === '__new__' && acctInp && acctInp.dataset.aqManual !== '1') {
          acctInp.value = String(($('aqName') || {}).value || '').trim();
        }
        aqUpdate();
      });
    }
    ['aqName','aqGiven','aqRecovery','aqPenalty','aqNote','aqKind','aqDistribution','aqExistingLoan'].forEach(function (id) { if ($(id)) $(id).addEventListener('input', aqUpdate); if ($(id)) $(id).addEventListener('change', aqUpdate); });
    Array.prototype.forEach.call(document.querySelectorAll('input[name="aqType"],input[name="aqShape"]'), function (el) { el.addEventListener('change', aqUpdate); });
    if ($('aqCreate')) $('aqCreate').addEventListener('click', window.aymQuickAccountCreate);
    if ($('aqClear')) $('aqClear').addEventListener('click', window.aymQuickAccountClear);
    aqRefreshGroups();
    aqUpdate();
  })();
  window.aymAccountSearch = function (x) { query = String(x || ''); render(); };
  window.aymAccountFilter = function (f, btn) {
    filter = f;
    Array.prototype.forEach.call(document.querySelectorAll('.acct-chip'), function (b) { b.classList.remove('on'); });
    if (btn) btn.classList.add('on');
    render();
  };
  window.aymAccountEdit = function (id) {
    var a = find(id); var row = $('acct-row-' + id);
    if (!a || !row) return;
    var isSec = a.mode === 'section';
    var opts = '';
    if (isSec) {
      var types = (window.aymAccounts || []).filter(function (x) { return x.mode === 'type'; });
      ['givenCatId', 'recoveryCatId', 'penaltyCatId'].forEach(function (k, i) {
        var label = ['આપવાની (જાવક)', 'વસૂલાત (આવક)', 'દંડ (આવક)'][i], type = i ? 'income' : 'expense';
        opts += '<label' + (i === 2 ? ' id="ae_penalty_wrap_' + esc(id) + '"' + (loanAccount(a) ? '' : ' hidden') : '') + '>' + label + ' પ્રકાર<select id="ae_' + k + '_' + id + '"><option value="">— પસંદ કરો —</option>' +
          types.filter(function (t) { return t.type === type; }).map(function (t) { return '<option value="' + esc(t.id) + '"' + (a[k] === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') +
          '</select></label>';
      });
    }
    row.innerHTML = '<div class="acct-edit">' +
      '<div class="acct-grid">' +
      '<label>નામ<input type="text" id="ae_name_' + esc(id) + '" value="' + esc(a.name) + '"></label>' +
      (isSec
        ? '<label>આઇકન<input type="text" id="ae_icon_' + esc(id) + '" value="' + esc(a.icon || 'fa-layer-group') + '"></label>' +
          '<label>વિભાગનો પ્રકાર<div class="acct-kindrow"><select id="ae_kind_' + esc(id) + '">' + kindOptions(accountKind(a)) + '</select>' +
            `<button type="button" class="acct-mini" title="નવો પ્રકાર ઉમેરો" data-aym-click="a6c36186" data-aym-args="${encodeURIComponent(JSON.stringify([id]))}">➕</button>` +
            `<button type="button" class="acct-mini del" title="પ્રકાર ડિલીટ" data-aym-click="54a062fa" data-aym-args="${encodeURIComponent(JSON.stringify([id]))}">🗑</button></div></label>` + opts
        : '<label>એકાઉન્ટ જૂથ<input type="text" id="ae_groupName_' + esc(id) + '" value="' + esc(a.groupName || '') + '"></label><label>પ્રકાર<select id="ae_type_' + esc(id) + '"><option value="income"' + (a.type === 'income' ? ' selected' : '') + '>આવક</option><option value="expense"' + (a.type === 'expense' ? ' selected' : '') + '>જાવક</option></select></label>') +
      (isSec ? '<label class="acct-edit-distribution"><input type="checkbox" id="ae_dist_' + esc(id) + '"' + (a.distBehaviour ? ' checked' : '') + '> વિતરણ ગણતરી</label>' : '') +
      '<label>નોંધ (optional)<input type="text" id="ae_note_' + esc(id) + '" value="' + esc(a.note || '') + '" placeholder="દા.ત. 2026 થી ચાલુ"></label>' +
      '</div><div class="acct-edit-actions">' +
      `<button type="button" class="acct-btn" data-aym-click="6b4b2c95" data-aym-args="${encodeURIComponent(JSON.stringify([id]))}">💾 સેવ</button>` +
      '<button type="button" class="acct-btn gray" data-aym-click="975f9084">રદ</button></div></div>';
    var kindSel = $('ae_kind_' + id), penWrap = $('ae_penalty_wrap_' + id), dist = $('ae_dist_' + id);
    if (kindSel) kindSel.addEventListener('change', function () {
      var loan = kindSel.value === 'loan'; if (penWrap) penWrap.hidden = !loan;
      if (dist && loan) dist.checked = false;
    });
  };
  window.aymAccountCancel = function () { render(); };
  window.aymAccountSave = function (id) {
    var a = find(id); if (!a) return;
    var wasLoan = loanAccount(a), nm = v('ae_name_' + id);
    if (!nm) { msg('⚠️ નામ જરૂરી', false); return; }
    var selectedKind = a.mode === 'section' ? (kindValid(v('ae_kind_' + id)) ? v('ae_kind_' + id) : accountKind(a)) : '';
    if (selectedKind === 'loan' ? !loanSectionNameAvailable(nm, id) : dup(nm, id)) { msg('⚠️ આ નામ પહેલેથી છે', false); return; }
    if (a.mode === 'section') {
      var g = v('ae_givenCatId_' + id), r = v('ae_recoveryCatId_' + id), p = v('ae_penaltyCatId_' + id);
      var childMap = childIdsOf(), gc = find(g), rc = find(r), pc = find(p), history = loanAccount(a) && window.aymLoanSectionHasHistory && window.aymLoanSectionHasHistory(a);
      if (g && childMap[g] && childMap[g] !== id || r && childMap[r] && childMap[r] !== id || p && childMap[p] && childMap[p] !== id) { msg('⚠️ પસંદ કરેલો પ્રકાર બીજા વિભાગ સાથે જોડાયેલો છે', false); return; }
      if (g && r && g === r || p && (p === g || p === r)) { msg('⚠️ આપવાની, વસૂલાત અને દંડની કેટેગરી અલગ રાખો', false); return; }
      if (g && (!gc || gc.type !== 'expense') || r && (!rc || rc.type !== 'income') || p && (!pc || pc.type !== 'income')) { msg('⚠️ કેટેગરીનો આવક/જાવક પ્રકાર તપાસો', false); return; }
      if (selectedKind === 'loan' && (!g || !r)) { msg('⚠️ લોન માટે આપેલ (જાવક) અને વસૂલાત (આવક) કેટેગરી જરૂરી છે.', false); return; }
      if (history && (a.givenCatId && g !== a.givenCatId || a.recoveryCatId && r !== a.recoveryCatId || a.penaltyCatId && p !== a.penaltyCatId)) { msg('⚠️ જૂના લોન રેકોર્ડ માટે કેટેગરીના ID બદલાય નહીં. બીજા વિભાગને લોન તરીકે પસંદ કરો.', false); return; }
      if (loanAccount(a) && selectedKind !== 'loan' && history) { msg('⚠️ આ વિભાગમાં જૂના લોન રેકોર્ડ છે — લોન પ્રકાર જળવાશે.', false); return; }
      if (selectedKind === 'loan' && !loanAccount(a) && !selectLoanAccount(id)) { msg('⚠️ ઉપયોગમાં રહેલા વિતરણ વિભાગને લોનમાં બદલી શકાતો નથી.', false); return; }
      a.name = nm; a.note = v('ae_note_' + id); a.updatedAt = now(); a.icon = v('ae_icon_' + id) || a.icon;
      var dbox = $('ae_dist_' + id);
      a.distBehaviour = selectedKind !== 'loan' && !!(dbox && dbox.checked);
      a.kind = selectedKind;
      a.givenCatId = g || (selectedKind === 'loan' ? '' : a.givenCatId); a.recoveryCatId = r || (selectedKind === 'loan' ? '' : a.recoveryCatId);
      if (selectedKind === 'loan') { a.penaltyCatId = p; if (wasLoan) selectLoanAccount(id); }
      else if (wasLoan && window.aymApplyLoanSelection) window.aymApplyLoanSelection(window.aymAccounts || [], id, false);
      else a.isLoanModule = false;
    } else {
      a.name = nm; a.note = v('ae_note_' + id); a.updatedAt = now();
      a.groupName = v('ae_groupName_' + id) || '';
      var nt = v('ae_type_' + id) || a.type;
      var loanType = loanCategoryType(id);
      if (nt !== a.type && loanType && loanType !== nt) { msg('⚠️ લોન સાથે જોડાયેલ કેટેગરીનો આવક/જાવક પ્રકાર બદલાય નહીં.', false); return; }
      if (nt !== a.type) {
        a.type = nt;
        var changed = 0;
        ents().forEach(function (e) { if (e.categoryId === id) { e.type = nt; changed++; } });
        if (changed) toast('🔄 ' + changed + ' એન્ટ્રી અપડેટ થઈ');
      }
    }
    commit();
    msg('✅ સેવ થયું', true);
  };
  window.aymAccountDelete = function (id) {
    var a = find(id); if (!a) return;
    if (!admin()) { msg('🔒 ફક્ત એડમિન', false); return; }
    var n = usage(id, a.mode === 'section');
    var childIds = childIdsOf();
    if (loanAccount(a) && window.aymLoanSectionHasHistory && window.aymLoanSectionHasHistory(a)) { msg('⚠️ આ વિભાગમાં જૂના લોન રેકોર્ડ છે — ડિલીટ નહીં થાય. નામ બદલી શકો છો.', false); return; }
    if (a.mode === 'type') {
      if (childIds[id]) {
        var owner = find(childIds[id]);
        msg('⚠️ આ પ્રકાર વિભાગ "' + (owner ? owner.name : '—') + '" સાથે જોડાયેલો છે — પહેલાં વિભાગ ડિલીટ કરો', false);
        return;
      }
      if (n && !confirm('આ પ્રકારની ' + n + ' એન્ટ્રી છે. છતાં ડિલીટ કરવું?')) return;
    } else {
      if (!confirm('વિભાગ "' + a.name + '" ડિલીટ કરવો?\n\n' + n + ' રેકર્ડ છે. એની બે કેટેગરી અલગ પ્રકાર તરીકે રહેશે — એન્ટ્રી કે રેકર્ડ ડિલીટ નહીં થાય.')) return;
    }
    /* Record an explicit delete before syncing. Without this tombstone an older
       cloud snapshot can merge the same category/module back into the ledger. */
    try {
      var tombKind = a.mode === 'section' ? 'customModules' : 'categories';
      var tombRecord = {}; tombRecord[tombKind + ':' + id] = Date.now();
      if (typeof window.aymTombMerge === 'function') window.aymTombMerge(tombRecord);
      else if (window.AYM_TOMB) { window.AYM_TOMB[tombKind + ':' + id] = Date.now(); if (window.aymTombSave) window.aymTombSave(); }
      /* Deleting an initial/default category is an intentional choice; never
         seed the standard list over that choice on a later login. */
      if (a.mode !== 'section') localStorage.setItem('fm_seed_cats_v1', '1');
    } catch (_) {}
    window.aymAccounts = (window.aymAccounts || []).filter(function (x) { return x.id !== id; });
    commit();
    msg('🗑️ ડિલીટ થયું', true);
  };
  window.aymAccountRepair = function (sectionId, key) {
    var sec = find(sectionId); if (!sec || sec.mode !== 'section' || KKEY.indexOf(key) < 0) return;
    if (!admin()) { msg('🔒 ફક્ત એડમિન', false); return; }
    var nm = sec.name + (key === 'givenCatId' ? ' આપેલ' : key === 'recoveryCatId' ? ' વસૂલાત' : ' દંડ');
    var wantType = key === 'givenCatId' ? 'expense' : 'income', isLoan = loanAccount(sec), knownId = sec[key], known = knownId && find(knownId);
    if (isLoan && known) {
      if (known.type !== wantType) { msg('⚠️ લોન સાથે જોડાયેલ કેટેગરીનો આવક/જાવક પ્રકાર તપાસો.', false); return; }
      return;
    }
    var existing = !isLoan || !knownId ? (window.aymAccounts || []).find(function (a) {
      return a.mode === 'type' && a.type === wantType && String(a.name).trim().toLocaleLowerCase() === nm.trim().toLocaleLowerCase() && (!isLoan || !childIdsOf()[a.id] || childIdsOf()[a.id] === sectionId);
    }) : null;
    var id = existing ? existing.id : (isLoan && knownId ? knownId : newId());
    if (isLoan && knownId) {
      var linked = ents().find(function (e) { return e && e.categoryId === knownId && (e.linkedModuleId === sectionId || recs().some(function (r) { return r && r.moduleId === sectionId && (e.linkedRecordId === r.id || r.expenseEntryId === e.id || (Array.isArray(r.payments) && r.payments.some(function (p) { return p && p.incomeEntryId === e.id; }))); })); });
      if (linked && typeof linked.categoryName === 'string' && linked.categoryName.trim()) nm = linked.categoryName.trim();
    }
    if (!existing) window.aymAccounts.push({ id: id, name: nm, type: wantType, mode: 'type', createdAt: now() });
    sec[key] = id;
    commit();
    msg('✅ ખૂટતો પ્રકાર ફરી બન્યો', true);
  };
  window.aymAccountRebuild = function () {
    fromLegacy(); saveAccounts(); lastSig = sig(); render(); refreshApp();
    msg('🔄 જૂની categories / customModules માંથી accounts ફરી બનાવ્યાં', true);
  };
  window.aymAccountDownload = function () {
    try {
      var blob = new Blob([JSON.stringify(window.aymAccounts || [], null, 2)], { type: 'application/json' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = 'accounts_' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      msg('⬇️ ડાઉનલોડ થયું', true);
    } catch (e) { msg('⚠️ ડાઉનલોડ ન થયું', false); }
  };

  /* --- backup / cloud hooks ---------------------------------------------- */
  window.aymAccountsRestore = function (arr) {
    if (!Array.isArray(arr)) return;
    window.aymAccounts = arr.filter(function (a) { return a && a.id && (a.mode === 'type' || a.mode === 'section'); })
      .map(function (a) { return Object.assign({}, a); });
    toLegacy(); saveAccounts(); lastSig = sig(); render(); status();
  };
  window.aymAccountsAdopt = function (arr) {
    if (!Array.isArray(arr)) return;
    fromLegacy();
    var by = {}; arr.forEach(function (a) { if (a && a.id) by[a.id] = a; });
    (window.aymAccounts || []).forEach(function (a) {
      var src = by[a.id]; if (!src) return;
      META.forEach(function (k) { if (src[k] !== undefined) a[k] = src[k]; });
      if (src.distBehaviour !== undefined) a.distBehaviour = (src.distBehaviour === true || src.distBehaviour === 1 || src.distBehaviour === '1');
    });
    toLegacy();
    saveAccounts(); lastSig = sig(); status();
  };
  window.aymRenderAccounts = function () { try { refreshKindSelects(); reconcile(true); } catch (e) {} };

  /* --- migration + continuous sync --------------------------------------- */
  function migrate() {
    if (migrated) return; migrated = true;
    var stored = null;
    try { var raw = localStorage.getItem(KEY); if (raw) { var p = JSON.parse(raw); if (Array.isArray(p) && p.length) stored = p; } } catch (e) {}
    if (stored) window.aymAccounts = stored;   // metadata carried by fromLegacy()
    fromLegacy();                              // legacy IDs remain the structural truth
    saveAccounts(); lastSig = sig();
    status(true);
  }

  /* wrap the base save so EVERY write keeps the unified list in sync */
  try {
    var basePersist = LedgerFeatures.storage.persistAll;
    LedgerFeatures.storage.persistAll = function () {
      var r = basePersist.apply(this, arguments), reconciled = false;
      try { reconciled = reconcile(); } catch (e) { reconciled = false; }
      /* Ordinary Admin saves keep reconciliation best-effort. A login handoff,
         however, must not commit after its post-write derived-state save failed;
         returning false sends the whole transition through its snapshot rollback. */
      if (window.__aymSessionTransitionBlocked === true && reconciled === false) return false;
      return r;
    };
  } catch (e) {}

  migrate();
  refreshKindSelects();
  try { window.aymWizRestart(); } catch (e) {}
  var ks = $('acctKind');
  if (ks && !ks.__aymCh) { ks.__aymCh = 1; ks.addEventListener('change', kindHint); }
  setInterval(function () { try { reconcile(); } catch (e) {} }, 1500);
  setTimeout(function () { try { reconcile(true); } catch (e) {} }, 1200);
  setTimeout(function () { try { reconcile(true); } catch (e) {} }, 3200);
  window.aymAccountsCommit = commit;
  window.aymAccountsFromLegacy = fromLegacy;
  window.aymAccountsToLegacy = toLegacy;
})();
