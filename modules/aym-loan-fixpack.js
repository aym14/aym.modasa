
/* =====================================================================
   AYM LOAN FIXPACK — P0…P3 (loaded last, after every other script)
   Works with the app's existing state (top-level let/const bindings are
   reachable by name from this script) and wraps existing functions rather
   than rewriting them.
   ===================================================================== */
(function () {
  'use strict';

  /* ---------- small helpers ---------- */
  var C;
  try { C = aymLoanCfg(); } catch (e) { C = {}; }
  function cfg() { try { return aymLoanCfg(); } catch (e) { return C; } }
  function saveCfg() { try { aymLoanSaveCfg(); } catch (e) {} }
  function uid2() { try { return uid(); } catch (e) { return 'lx' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); } }
  function esc2(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(m) { try { showToast(m); } catch (e) {} }
  function persist() { try { persistAll(); } catch (e) {} }
  function today() { try { return todayStr(); } catch (e) { return new Date().toISOString().slice(0, 10); } }
  function nowISO() { return new Date().toISOString(); }
  function money(n) { try { return '₹' + fmtAmt(n); } catch (e) { return '₹' + (Number(n) || 0); } }
  function dstr(v) { try { return fmtDate(v); } catch (e) { return v || '—'; } }
  function loanModule() { try { return customModules.find(function (x) { return x.isLoanModule; }) || null; } catch (e) { return null; } }
  function forms() { try { return loanForms; } catch (e) { return []; } }
  function recs() { try { return moduleRecords; } catch (e) { return []; } }
  function ents() { try { return entries; } catch (e) { return []; } }
  function cats() { try { return categories; } catch (e) { return []; } }
  function plans() { try { return LOAN_PLANS; } catch (e) { return []; } }
  function pname(id) { var p = (function () { try { return parties.find(function (x) { return x.id === id; }); } catch (e) { return null; } })(); return p ? p.name : '—'; }
  function who() { try { return currentSession ? (currentSession.name || currentSession.role) : ''; } catch (e) { return ''; } }
  function partyIdOf(name) { try { var p = findParty(name); return p ? p.id : ''; } catch (e) { return ''; } }
  function me() { try { return (currentSession && currentSession.role) || ''; } catch (e) { return ''; } }
  function isAdminRole() { return me() === 'admin'; }

  function wrap(obj, name, before, after) {
    if (!obj || typeof obj[name] !== 'function' || obj[name].__aymLoanFixed) return;
    var orig = obj[name];
    var w = function () {
      var args = arguments;
      if (before) { var ok = before.apply(this, args); if (ok === false) return undefined; }
      var r = orig.apply(this, args);
      if (after) { try { after.call(this, r, args); } catch (e) { console.warn('[loanfix] ' + name + ' after:', e); } }
      return r;
    };
    w.__aymLoanFixed = true;
    obj[name] = w;
  }

  /* =================================================================
     1) ONE-TIME MIGRATION — categories, module, slabs, guarantors
     ================================================================= */
  function migrate() {
    var changed = false;
    var cs = cats();
    if (!cs || !cs.length) return;
    var norm = function (n) { return String(n || '').replace(/\s+/g, '').replace(/ુ/g, 'ૂ'); };

    /* duplicate recovery (income) categories — spelling mismatch */
    var recCats = cs.filter(function (c) { return c.type === 'income' && norm(c.name) === 'લોનવસૂલાત'; });
    if (recCats.length > 1) {
      var keep = recCats.find(function (c) { return c.name === 'લોન વસૂલાત'; }) || recCats[0];
      recCats.forEach(function (c) {
        if (c === keep) return;
        ents().forEach(function (e) { if (e.categoryId === c.id) e.categoryId = keep.id; });
        try { customModules.forEach(function (m) { if (m.recoveryCatId === c.id) m.recoveryCatId = keep.id; if (m.penaltyCatId === c.id) m.penaltyCatId = keep.id; }); } catch (e) {}
        var i = cs.indexOf(c); if (i >= 0) cs.splice(i, 1);
        changed = true;
      });
    }
    /* duplicate loan expense categories */
    var expCats = cs.filter(function (c) { return c.type === 'expense' && (String(c.name).trim() === 'લોન' || String(c.name).trim() === 'લોન આપેલ'); });
    if (expCats.length > 1) {
      var keepE = expCats.find(function (c) { return c.name === 'લોન'; }) || expCats[0];
      keepE.name = 'લોન';
      expCats.forEach(function (c) {
        if (c === keepE) return;
        ents().forEach(function (e) { if (e.categoryId === c.id) e.categoryId = keepE.id; });
        try { customModules.forEach(function (m) { if (m.givenCatId === c.id) m.givenCatId = keepE.id; }); } catch (e) {}
        var i = cs.indexOf(c); if (i >= 0) cs.splice(i, 1);
        changed = true;
      });
    }
    /* dedicated penalty income category */
    var pen = cs.find(function (c) { return c.type === 'income' && String(c.name).trim() === 'લોન દંડ'; });
    if (!pen) { pen = { id: uid2(), name: 'લોન દંડ', type: 'income' }; cs.push(pen); changed = true; }
    var lm = loanModule();
    if (lm) {
      if (lm.penaltyCatId !== pen.id) { lm.penaltyCatId = pen.id; changed = true; }
      if (lm.name === 'લોન હિસાબ') { lm.name = 'લોનનો હિસાબ'; changed = true; }
      if (!lm.givenCatId || !cs.find(function (c) { return c.id === lm.givenCatId; })) {
        var g = cs.find(function (c) { return c.type === 'expense' && String(c.name).trim() === 'લોન'; });
        if (g) { lm.givenCatId = g.id; changed = true; }
      }
      if (!lm.recoveryCatId || !cs.find(function (c) { return c.id === lm.recoveryCatId; })) {
        var r = cs.find(function (c) { return c.type === 'income' && norm(c.name) === 'લોનવસૂલાત'; });
        if (r) { lm.recoveryCatId = r.id; changed = true; }
      }
    }
    /* stable slab ids + fix legacy arithmetic */
    plans().forEach(function (p, i) {
      if (!p.slabId) { p.slabId = 'slab_' + (i + 1) + '_' + p.amount; changed = true; }
      var n = Number(p.installments) || 0, ia = Number(p.installmentAmount) || 0, amt = Number(p.amount) || 0;
      if (n > 0 && ia > 0 && amt > 0) {
        var should = Math.max(0, Math.round((amt - (n - 1) * ia) * 100) / 100);
        if (!Number(p.lastAmount) || Math.abs(Number(p.lastAmount) - should) > 0.01) { p.lastAmount = should; changed = true; }
      }
    });
    /* existing forms: guarantor ids, snapshot, statusHistory */
    forms().forEach(function (f) {
      if (!f) return;
      if (Array.isArray(f.guarantors)) f.guarantors.forEach(function (g) {
        if (g && g.name && !g.partyId) { var id = partyIdOf(g.name); if (id) { g.partyId = id; changed = true; } }
      });
      if (!f.statusHistory) { f.statusHistory = []; changed = true; }
      if (f.planIdx >= 0 && plans()[f.planIdx]) {
        if (!f.slabId) { f.slabId = plans()[f.planIdx].slabId; changed = true; }
        if (!f.planSnapshot) { f.planSnapshot = Object.assign({}, plans()[f.planIdx]); changed = true; }
      }
    });
    /* remove stale "Pending" ledger entries (no entry before acceptance) */
    ents().slice().forEach(function (e) {
      if (!e || !e.loanFormId || !/Pending/i.test(String(e.remarks || ''))) return;
      var f = forms().find(function (x) { return x.id === e.loanFormId; });
      if (!f || f.status === 'rejected') {
        var i = ents().indexOf(e); if (i >= 0) ents().splice(i, 1);
        if (f) f.entryId = null;
        changed = true;
      }
    });
    if (changed) persist();
  }

  /* =================================================================
     2) FORM META — snapshot, photo, guarantor partyId, status history
     ================================================================= */
  function ensureFormMeta(f) {
    if (!f) return;
    var plan = (f.planIdx >= 0) ? plans()[f.planIdx] : null;
    if (plan) {
      f.slabId = plan.slabId || f.slabId;
      f.planSnapshot = Object.assign({}, plan);
    } else if (f.planSnapshot) {
      var ps = f.planSnapshot;
      f.amount = Number(ps.amount) || f.amount;
      f.fileCharge = Number(ps.fileCharge) || 0;
      f.fileFee = f.fileCharge;
      f.installments = Number(ps.installments) || 0;
      f.installmentAmount = Number(ps.installmentAmount) || 0;
      f.lastAmount = Number(ps.lastAmount) || 0;
      f.land = ps.land || '';
      if (!f.guarantorsCount) f.guarantorsCount = Number(ps.guarantors) || 2;
    }
    if (!f.photo) {
      var box = document.getElementById('lfPhotoBox');
      var img = box && box.querySelector('img');
      if (img) f.photo = img.getAttribute('src');
    }
    if (Array.isArray(f.guarantors)) f.guarantors.forEach(function (g) {
      if (g && g.name && !g.partyId) { var id = partyIdOf(g.name); if (id) g.partyId = id; }
    });
    if (!f.statusHistory) f.statusHistory = [];
  }
  function pushHistory(f, action, note) {
    if (!f) return;
    if (!f.statusHistory) f.statusHistory = [];
    f.statusHistory.push({ at: nowISO(), action: action, by: who(), note: note || '' });
  }

  /* =================================================================
     3) SETTINGS UI (injected into સેટિંગ → લોન શરતો અને હપ્તા)
     ================================================================= */
  function buildSettings() {
    var scroll = document.querySelector('#settingsLoan .settings-panel-scroll');
    if (!scroll || document.getElementById('aymLoanSettingsBox')) return;
    var c = cfg();
    var num = function (id, label, val, min, max, step) {
      return '<div class="form-group loan-settings-number-field"><label class="loan-settings-label">' + label + '</label>' +
        '<input type="number" id="' + id + '" value="' + esc2(val) + '" min="' + min + '" max="' + max + '" step="' + step + '" class="loan-settings-number-input"></div>';
    };
    var html = '<details class="entry-options" id="aymLoanSettingsBox" open><summary>⚙️ દંડ, હપ્તા અને અન્ય સેટિંગ્સ</summary><div class="entry-options-body">' +
      '<p class="loan-settings-description">અહીં બદલેલા નિયમો તરત જ નવી લોન, હપ્તા પત્રક, દંડ અને રિમાઇન્ડરમાં લાગુ થશે. જૂના રેકોર્ડનો પોતાનો દંડ દર યથાવત રહેશે.</p>' +
      '<div class="loan-settings-number-grid">' +
      num('lsPenaltyPct', 'દંડ દર (%)', c.penaltyPercent, 0, 100, '0.01') +
      num('lsDueDay', 'હપ્તાની તારીખ', c.dueDay, 1, 28, '1') +
      num('lsCutoffDay', 'કટ-ઓફ તારીખ', c.cutoffDay, 1, 28, '1') +
      num('lsAssessDay', 'દંડ આકારણી તારીખ', c.assessDay, 1, 28, '1') +
      num('lsGraceDays', 'ગ્રેસ દિવસ', c.graceDays, 0, 28, '1') +
      num('lsPenaltyCap', 'દંડ મહિના કેપ (0=અમર્યાદિત)', c.penaltyCapMonths, 0, 120, '1') +
      num('lsMinGuarantors', 'ન્યૂનતમ જામીન', c.minGuarantors, 1, 10, '1') +
      num('lsReminderDays', 'રિમાઇન્ડર (દિવસ)', c.reminderDays, 1, 30, '1') +
      '</div>' +
      '<div class="loan-settings-checkboxes">' +
      '<label><input type="checkbox" id="lsOneLoan"' + (c.oneLoanPerMember ? ' checked' : '') + '> એક સભ્યને એક સમયે એક જ ચાલુ લોન</label>' +
      '<label><input type="checkbox" id="lsReminders"' + (c.reminders ? ' checked' : '') + '> હપ્તા રિમાઇન્ડર બતાવો</label></div>' +
      '<div class="form-group" id="lsFileChargeManualNote"><label class="loan-settings-file-charge-label">ફાઇલ ચાર્જ એન્ટ્રી</label><div class="loan-settings-file-charge-note"><strong class="loan-settings-file-charge-note__strong">મેન્યુઅલ (ઓટો એન્ટ્રી બંધ)</strong> — ફાઇલ ચાર્જની આવક તમારી ફાઇલ ચાર્જ આવક કેટેગરીમાં અલગથી નોંધો.</div></div>' +
      '<div class="form-group loan-settings-note-field"><label class="loan-settings-note-label">લોન ફોર્મ — ખાસ નોંધ</label><textarea id="lsInterestNote" class="loan-settings-note-textarea" rows="2">' + esc2(c.interestNote) + '</textarea></div>' +
      '<div class="form-group"><label class="loan-settings-note-label">લોન ફોર્મ — નીચેની નોંધ</label><textarea id="lsFormNote" class="loan-settings-note-textarea" rows="2">' + esc2(c.formNote) + '</textarea></div>' +
      '<div class="loan-settings-actions">' +
      '<button class="btn btn-primary btn-sm" id="aymLoanSettingsSave"><i class="fas fa-save"></i> સેટિંગ્સ સેવ</button>' +
      '<button class="btn btn-sm" id="aymLoanReportBtn"><i class="fas fa-chart-pie"></i> લોન રિપોર્ટ</button>' +
      '<button class="btn btn-sm" id="aymLoanExportBtn"><i class="fas fa-file-excel"></i> Excel / CSV</button>' +
      '<button class="btn btn-sm" id="aymLoanCheckBtn"><i class="fas fa-shield-halved"></i> લોન ડેટા ચકાસો</button>' +
      '<button class="btn btn-ghost btn-sm" id="aymLoanSettingsReset"><i class="fas fa-undo-alt"></i> ડિફોલ્ટ</button>' +
      '</div></div></details>';
    scroll.insertAdjacentHTML('beforeend', html);

    document.getElementById('aymLoanSettingsSave').onclick = function () {
      var c2 = cfg();
      var g = function (id) { var el = document.getElementById(id); return el ? el.value : null; };
      var n = function (id, def) { var v = Number(g(id)); return isFinite(v) ? v : def; };
      c2.penaltyPercent = Math.min(100, Math.max(0, n('lsPenaltyPct', 20)));
      c2.dueDay = Math.min(28, Math.max(1, Math.round(n('lsDueDay', 10))));
      c2.cutoffDay = Math.min(28, Math.max(1, Math.round(n('lsCutoffDay', 15))));
      c2.assessDay = Math.min(28, Math.max(1, Math.round(n('lsAssessDay', 11))));
      c2.graceDays = Math.min(28, Math.max(0, Math.round(n('lsGraceDays', 0))));
      c2.penaltyCapMonths = Math.max(0, Math.round(n('lsPenaltyCap', 0)));
      c2.minGuarantors = Math.max(1, Math.round(n('lsMinGuarantors', 2)));
      c2.reminderDays = Math.max(1, Math.round(n('lsReminderDays', 3)));
      c2.oneLoanPerMember = document.getElementById('lsOneLoan').checked ? 1 : 0;
      c2.reminders = document.getElementById('lsReminders').checked ? 1 : 0;
      c2.fileChargeCatId = '';
      c2.interestNote = g('lsInterestNote') || '';
      c2.formNote = g('lsFormNote') || '';
      saveCfg(); persist();
      applyNotes(); applyRuleText(); buildReminder();
      toast('✅ લોન સેટિંગ્સ સેવ થઈ');
    };
    document.getElementById('aymLoanSettingsReset').onclick = function () {
      try {
        var d = DEFAULT_LOAN_CFG;
        Object.keys(d).forEach(function (k) { cfg()[k] = d[k]; });
        saveCfg(); persist(); buildSettingsResetValues(); applyNotes(); buildReminder(); toast('🔄 ડિફોલ્ટ પર');
      } catch (e) {}
    };
    document.getElementById('aymLoanReportBtn').onclick = openLoanReport;
    document.getElementById('aymLoanExportBtn').onclick = exportLoanCSV;
    document.getElementById('aymLoanCheckBtn').onclick = function () {
      try { if (typeof aymRunDataCheck === 'function') aymRunDataCheck(); } catch (e) {}
      try { if (typeof switchSettingsTab === 'function') switchSettingsTab('update'); } catch (e) {}
    };
  }
  function buildSettingsResetValues() {
    var c = cfg();
    var map = { lsPenaltyPct: c.penaltyPercent, lsDueDay: c.dueDay, lsCutoffDay: c.cutoffDay, lsAssessDay: c.assessDay, lsGraceDays: c.graceDays, lsPenaltyCap: c.penaltyCapMonths, lsMinGuarantors: c.minGuarantors, lsReminderDays: c.reminderDays, lsInterestNote: c.interestNote, lsFormNote: c.formNote };
    Object.keys(map).forEach(function (id) { var el = document.getElementById(id); if (el) el.value = map[id]; });
    var a = document.getElementById('lsOneLoan'); if (a) a.checked = !!c.oneLoanPerMember;
    var b = document.getElementById('lsReminders'); if (b) b.checked = !!c.reminders;
  }

  /* =================================================================
     4) Configurable document text + organisation name
     ================================================================= */
  function applyRuleText() {
    var c = cfg();
    var due = Number(c.dueDay) || 10, cut = Number(c.cutoffDay) || 15,
        ad = Number(c.assessDay) || 11, pen = (typeof loanPenaltyPct === 'function' ? loanPenaltyPct(c) : ((c.penaltyPercent !== null && c.penaltyPercent !== undefined && c.penaltyPercent !== '' && Number.isFinite(Number(c.penaltyPercent)) && Number(c.penaltyPercent) >= 0) ? Number(c.penaltyPercent) : 20));
    var txt = 'લોન 1–' + cut + ' તારીખે → આવતા મહિનાની ' + due + ' તારીખ; ' + (cut + 1) + '–31 તારીખે → બીજા મહિનાની ' + due +
      ' તારીખ. પછી દર મહિને ' + due + ' તારીખે હપ્તો. ' + due + 'મી પૂરી થયા પછી ' + ad + 'મીથી અધૂરા હપ્તા પર ' + pen + '% દંડ.';
    try {
      var tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null), n, list = [];
      while ((n = tw.nextNode())) if (/લોન 1–15 તારીખે/.test(n.nodeValue)) list.push(n);
      list.forEach(function (node) { node.nodeValue = node.nodeValue.replace(/લોન 1–15 તારીખે[\s\S]*$/, txt); });
    } catch (e) {}
  }
  function applyNotes() {
    var c = cfg();
    applyRuleText();
    var sp = document.getElementById('lfSpecialNote');
    if (sp && c.interestNote) {
      var icon = sp.querySelector('i');
      sp.textContent = c.interestNote;
      if (icon) sp.insertBefore(icon, sp.firstChild);
    }
    var fn = document.getElementById('lfFormNote'); if (fn && c.formNote) fn.textContent = c.formNote;
    var title = '';
    try { title = (logoSettings && logoSettings.title) || ''; } catch (e) {}
    if (title) {
      ['lfOrgTitle', 'gcOrgTitle'].forEach(function (id) { var el = document.getElementById(id); if (el) el.textContent = title; });
    }
  }

  /* =================================================================
     5) Function wrappers — workflow, accounting, guarantors, slabs
     ================================================================= */
  function installWrappers() {
    var L = (typeof LedgerFeatures !== 'undefined') ? LedgerFeatures : (window.LedgerFeatures || {});
    var LF = L.loanForms, GF = L.guarantors, AC = L.accounts;
    if (!LF) return;

    /* persistent, never-reused form number */
    LF.nextLoanComNo = function () {
      var key = 'fm_loan_com_seq_v1', n = 0;
      try { n = parseInt(localStorage.getItem(key) || '0', 10) || 0; } catch (e) {}
      var mx = (forms() || []).reduce(function (a, f) { return Math.max(a, parseInt(String(f && f.comNo).replace(/\D/g, '')) || 0); }, 0);
      n = Math.max(n, mx) + 1;
      try { localStorage.setItem(key, String(n)); } catch (e) {}
      return 'AYM-' + String(n).padStart(4, '0');
    };

    /* one active loan per member */
    wrap(LF, 'startNewLoanForm', function () {
      if (!cfg().oneLoanPerMember) return;
      try {
        var pid = (typeof getCurrentPartyId === 'function') ? getCurrentPartyId() : null;
        if (!pid) return;
        var active = (recs() || []).some(function (r) {
          return r.partyId === pid && Number(r.totalInstallments) > 0 && (typeof getRecordTotalDue === 'function' ? getRecordTotalDue(r) : 0) > 0.005;
        });
        if (active) { toast('⚠️ તમારી ચાલુ લોન બાકી છે — નવી અરજી શક્ય નથી'); return false; }
      } catch (e) {}
    }, null);

    /* collect: snapshot / photo / guarantor ids */
    wrap(LF, 'collectLoanFormFromUI', null, function (r) { ensureFormMeta(r); });

    /* plan selection: snapshot + dynamic guarantor count */
    wrap(LF, 'selectLoanPlan', null, function (r, args) {
      var p = plans()[args[0]]; if (!p) return;
      try { if (typeof editingLoanForm !== 'undefined' && editingLoanForm) { editingLoanForm.planSnapshot = Object.assign({}, p); editingLoanForm.slabId = p.slabId; } } catch (e) {}
      var want = Math.max(1, Number(p.guarantors) || Number(cfg().minGuarantors) || 2);
      try { if (typeof canFillLoanForm === 'function' && canFillLoanForm() && typeof renderGuarantorSlots === 'function') renderGuarantorSlots(want); } catch (e) {}
    });

    /* declaration follows actual guarantor count */
    wrap(LF, 'updateLoanDeclaration', null, function () {
      try {
        var n = Math.max(1, (typeof loanFormGuarantorCount !== 'undefined') ? Number(loanFormGuarantorCount) || 1 : 2);
        var phrase = n === 1 ? 'એક સભ્યને' : (n === 2 ? 'બે સભ્યોને' : n + ' સભ્યોને');
        var borrowerDec = document.querySelector('#loanFormPaper .loan-declaration');
        if (borrowerDec) borrowerDec.innerHTML = borrowerDec.innerHTML.replace(/એક સભ્યને|(?:બે|\d+)\s*સભ્યોને/g, phrase);

        Object.assign(DICT.en, {
          'અમો જણાવેલ બંને જામીનદાર': 'we, the two named guarantors',
          'અમો જણાવેલ તમામ જામીનદારો': 'we, the named guarantors',
          'અમો બંને જામીનદારની': 'the two guarantors’',
          'અમો બંને જામીનદારો કોઈ વાંધો કે તકરાર લઈશું નહીં': 'we, the two guarantors, will have no objection or dispute',
          'અમો બંને જામીનદારોએ અન્સાર યુવા મંડળની લોનની શરતો વાંચીને સમજીને લોન લેનારના જામીન થઈએ છીએ': 'we, the two guarantors, have read and understood Ansar Yuva Mandal’s loan terms and stand as guarantors for the borrower',
          'અમો બંને જામીનદાર ઉપર': 'against the two guarantors',
          'અમો બંને જામીનદારને': 'acceptable to the two guarantors'
        });
        Object.assign(DICT.hi, {
          'અમો જણાવેલ બંને જામીનદાર': 'हम, दोनों नामित जमानतदार',
          'અમો બંને જામીનદારની': 'हम दोनों जमानतदारों की',
          'અમો બંને જામીનદારો કોઈ વાંધો કે તકરાર લઈશું નહીં': 'हम दोनों जमानतदारों को कोई आपत्ति या विवाद नहीं होगा',
          'અમો બંને જામીનદારોએ અન્સાર યુવા મંડળની લોનની શરતો વાંચીને સમજીને લોન લેનારના જામીન થઈએ છીએ': 'हम दोनों जमानतदारों ने अंसार युवा मंडल की ऋण शर्तें पढ़कर समझ ली हैं और ऋण लेने वाले के जमानतदार बनते हैं',
          'અમો બંને જામીનદાર ઉપર': 'हम दोनों जमानतदारों के विरुद्ध',
          'અમો બંને જામીનદારને': 'हम दोनों जमानतदारों को'
        });
        function setText(id, value) {
          var node = document.getElementById(id);
          if (node) node.textContent = typeof window.aymTranslate === 'function' ? window.aymTranslate(value) : value;
        }
        var isSingle = n === 1;
        var isPair = n === 2;
        var guarantorDeclaration = document.querySelector('#loanFormPaper #lfGuarantorDeclarationSection .loan-declaration');
        if (guarantorDeclaration && window.aymGetLang && window.aymGetLang() === 'en' && guarantorDeclaration.firstChild && guarantorDeclaration.firstChild.nodeType === 3) {
          guarantorDeclaration.firstChild.nodeValue = guarantorDeclaration.firstChild.nodeValue.replace(/^We hereby\s*/, 'Hereby, ');
        }
        setText('lfGDecCollective', isSingle ? 'હું જણાવેલ જામીનદાર' : (isPair ? 'અમો જણાવેલ બંને જામીનદાર' : 'અમો જણાવેલ તમામ જામીનદારો'));
        setText('lfGDecPromise', isSingle ? 'બાહેધરી આપું છું' : 'બાહેધરી આપીએ છીએ');
        setText('lfGDecFee', isSingle ? 'મારી' : (isPair ? 'અમો બંને જામીનદારની' : 'અમો તમામ જામીનદારોની'));
        setText('lfGDecNoObjection', isSingle ? 'હું કોઈ વાંધો કે તકરાર લઈશ નહીં' : (isPair ? 'અમો બંને જામીનદારો કોઈ વાંધો કે તકરાર લઈશું નહીં' : 'અમો તમામ જામીનદારો કોઈ વાંધો કે તકરાર લઈશું નહીં'));
        setText('lfGDecAgreement', isSingle ? 'મેં અન્સાર યુવા મંડળની લોનની શરતો વાંચીને સમજીને લોન લેનારની જામીનગીરી સ્વીકારી છે' : (isPair ? 'અમો બંને જામીનદારોએ અન્સાર યુવા મંડળની લોનની શરતો વાંચીને સમજીને લોન લેનારના જામીન થઈએ છીએ' : 'અમો તમામ જામીનદારોએ અન્સાર યુવા મંડળની લોનની શરતો વાંચીને સમજીને લોન લેનારના જામીન થઈએ છીએ'));
        setText('lfGDecAction', isSingle ? 'મારા ઉપર' : (isPair ? 'અમો બંને જામીનદાર ઉપર' : 'અમો તમામ જામીનદારો ઉપર'));
        setText('lfGDecAccept', isSingle ? 'મને' : (isPair ? 'અમો બંને જામીનદારને' : 'અમો તમામ જામીનદારોને'));

        var names = [];
        for (var i = 1; i <= n; i++) {
          var input = document.getElementById('lfG' + i + 'Name');
          names.push(input && input.value.trim() ? input.value.trim() : '.......................');
        }
        var firstName = document.getElementById('lfGDecG1Name');
        if (firstName) firstName.textContent = names[0];
        var extraNames = document.getElementById('lfGDecExtraNames');
        if (extraNames) {
          extraNames.replaceChildren();
          for (var j = 1; j < names.length; j++) {
            extraNames.appendChild(document.createTextNode(j === names.length - 1 ? ' અને ' : ', '));
            var strong = document.createElement('strong');
            if (j === 1) strong.id = 'lfGDecG2Name';
            strong.setAttribute('data-no-i18n', '');
            strong.textContent = names[j];
            extraNames.appendChild(strong);
          }
        }
        var signatureBox = document.getElementById('lfGuarantorSignatures');
        if (signatureBox) {
          signatureBox.replaceChildren();
          for (var k = 1; k <= n; k++) {
            var sign = document.createElement('div');
            sign.className = 'loan-sign-box';
            sign.textContent = 'જામીનદાર નં. ' + String(k).replace(/\d/g, function (digit) { return '૦૧૨૩૪૫૬૭૮૯'.charAt(Number(digit)); }) + ' ની સહી';
            signatureBox.appendChild(sign);
          }
        }
      } catch (e) {}
    });

    /* slab validation (add + edit) */
    var validateSlab = function (amt, n, ia, la) {
      if (!(amt > 0)) { toast('⚠️ રકમ જરૂરી'); return false; }
      if (!(n >= 1) || n !== Math.floor(n)) { toast('⚠️ હપ્તાની સંખ્યા 1 કે વધુ પૂર્ણાંક હોવી જોઈએ'); return false; }
      if (!(ia > 0)) { toast('⚠️ હપ્તાની રકમ જરૂરી'); return false; }
      if (Math.abs((n - 1) * ia + la - amt) > 0.01) { toast('⚠️ (હપ્તા−1)×હપ્તા રકમ + છેલ્લો હપ્તો = કુલ રકમ હોવું જોઈએ'); return false; }
      return true;
    };
    wrap(LF, 'addLoanSlab', function () {
      var g = function (id) { var el = document.getElementById(id); return parseFloat(el && el.value) || 0; };
      return validateSlab(g('nsAmount'), g('nsInstallments'), g('nsInstAmt'), g('nsLastAmt'));
    }, function () {
      plans().forEach(function (p, i) { if (!p.slabId) p.slabId = 'slab_' + (i + 1) + '_' + p.amount + '_' + uid2().slice(-4); });
      persist();
    });
    wrap(LF, 'deleteLoanSlab', function (i) {
      var p = plans()[i]; if (!p) return;
      var used = (forms() || []).some(function (f) {
        return f && (f.slabId === p.slabId || (f.planSnapshot && Number(f.planSnapshot.amount) === Number(p.amount) && f.status === 'accepted'));
      });
      if (used) { toast('⚠️ આ સ્લેબ કોઈ લોન ફોર્મમાં વપરાયેલ છે — ડિલીટ નહીં'); return false; }
    }, null);
    wrap(LF, 'saveEditLoanSlab', function (i) {
      var g = function (id) { var el = document.getElementById(id); return parseFloat(el && el.value) || 0; };
      return validateSlab(g('es_amt_' + i), g('es_inst_' + i), g('es_iamt_' + i), g('es_last_' + i));
    }, function () {
      plans().forEach(function (p, i) { if (!p.slabId) p.slabId = 'slab_' + (i + 1) + '_' + p.amount + '_' + uid2().slice(-4); });
      persist();
    });

    /* draft / submit: no pending expense entry, audit trail */
    wrap(LF, 'saveLoanFormDraft', null, function () {
      var f = (typeof editingLoanForm !== 'undefined') ? editingLoanForm : null;
      ensureFormMeta(f);
      if (f && f.status === 'draft') pushHistory(f, 'draft-saved', f.comNo || '');
      persist();
    });
    wrap(LF, 'submitLoanForm', function () {
      var el = document.getElementById('lfComNo');
      if (!el) return;
      var val = String(el.value || '').trim();
      if (!val) return;
      var curId = '';
      try { curId = (typeof editingLoanForm !== 'undefined' && editingLoanForm) ? editingLoanForm.id : ''; } catch (e) {}
      var dup = (forms() || []).some(function (f) { return f && f.id !== curId && String(f.comNo || '').trim() === val; });
      if (dup) { var n = LF.nextLoanComNo(); el.value = n; toast('⚠️ ફોર્મ નંબર ડુપ્લિકેટ હતો — ' + n + ' આપ્યો'); }
    }, function () {
      var f = (typeof editingLoanForm !== 'undefined') ? editingLoanForm : null;
      if (!f) return;
      ensureFormMeta(f);
      if (f.status === 'pending' && f.entryId) {
        var arr = ents(); var i = arr.findIndex(function (e) { return e.id === f.entryId; });
        if (i >= 0 && /Pending/i.test(String(arr[i].remarks || ''))) { arr.splice(i, 1); f.entryId = null; }
      }
      if (f.status === 'pending' && (!f.statusHistory || !f.statusHistory.length || f.statusHistory[f.statusHistory.length - 1].action !== 'submitted')) pushHistory(f, 'submitted', f.comNo || '');
      f.updatedAt = nowISO();
      persist();
      try { if (typeof refreshEntryViews === 'function') refreshEntryViews(); } catch (e) {}
    });

    /* accept modal: penalty from settings */
    wrap(LF, 'acceptLoanForm', null, function () {
      var el = document.getElementById('loanAcceptPenalty'); if (el) el.value = cfg().penaltyPercent;
    });

    /* accept: per-loan penalty + notification (ફાઇલ ચાર્જ એન્ટ્રી સંપૂર્ણ મેન્યુઅલ છે) */
    wrap(LF, 'confirmLoanAccept', function () {
      var el = document.getElementById('loanAcceptPenalty');
      window.__aymLoanPenaltyVal = el ? Number(el.value) : Number(cfg().penaltyPercent);
    }, function () {
      var f = (typeof editingLoanForm !== 'undefined') ? editingLoanForm : null;
      if (!f || f.status !== 'accepted') return;
      var rec = (recs() || []).find(function (r) { return r.id === f.moduleRecordId; });
      var pen = Number(window.__aymLoanPenaltyVal);
      if (!isFinite(pen) || pen < 0) pen = Number(cfg().penaltyPercent);
      if (rec) {
        rec.penaltyPercent = pen;
        rec.penaltyWaived = 0;
        rec.waivers = [];
        rec.updatedAt = nowISO();
      }
      pushHistory(f, 'accepted', '₹' + (f.amount || 0));
      f.updatedAt = nowISO();
      persist();
      notifyApplicant(f, 'accepted');
    });

    /* reject: custom modal, removes pending entry, notifies applicant */
    LF.banLoanForm = function () {
      var f = (typeof editingLoanForm !== 'undefined') ? editingLoanForm : null;
      if (!f || f.status !== 'pending') { toast('⚠️ ફક્ત Pending ફોર્મ'); return; }
      try { if (typeof canApproveLoanForm === 'function' && !canApproveLoanForm(f)) { toast('🔒 પરવાનગી નથી'); return; } } catch (e) {}
      openRejectModal(f);
    };

    /* keep GC selection in the model so async re-renders don't drop it */
    if (GF) {
      var origRGO = GF.renderGcLoanOptions;
      if (typeof origRGO === 'function' && !origRGO.__aymLoanFixed) {
        var rgo = function (selectedId) {
          var sel = document.getElementById('gcLoanSelect');
          var cur = sel ? sel.value : '';
          var id = selectedId || cur || ((typeof editingGcForm !== 'undefined' && editingGcForm) ? editingGcForm.loanRecordId : '');
          var r = origRGO.call(this, id);
          if (sel && id && sel.value !== id) { try { sel.value = id; } catch (e) {} }
          return r;
        };
        rgo.__aymLoanFixed = true; GF.renderGcLoanOptions = rgo;
      }
    }
    if (GF) wrap(GF, 'onGcLoanSelect', null, function () {
      try {
        if (typeof editingGcForm !== 'undefined' && editingGcForm) {
          var g = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
          editingGcForm.loanRecordId = g('gcLoanSelect');
          editingGcForm.applicantName = g('gcApplicantName');
          editingGcForm.loanDate = g('gcLoanDate');
          editingGcForm.loanAmount = g('gcLoanAmount');
          editingGcForm.paidInstallments = g('gcPaidInstallments');
          editingGcForm.paidAmount = g('gcPaidAmount');
          editingGcForm.outstanding = g('gcOutstanding');
        }
      } catch (e) {}
    });

    /* A party's guarantor-change request must remain pending until an admin approves it. */
    if (GF) wrap(GF, 'saveGuarantorChangeForm', function () {
      /* async re-renders can blank the auto-filled applicant block — restore it */
      try {
        var gf = (typeof editingGcForm !== 'undefined') ? editingGcForm : null;
        var sel = document.getElementById('gcLoanSelect');
        var rid = (sel && sel.value) || (gf && gf.loanRecordId) || '';
        if (!rid) return;
        if (sel && sel.value !== rid) sel.value = rid;
        if (gf) gf.loanRecordId = rid;
        var rec = (recs() || []).find(function (r) { return r.id === rid; });
        if (!rec) return;
        var p = null;
        try { p = parties.find(function (x) { return x.id === rec.partyId; }) || null; } catch (e) {}
        var set = function (id, v) { var el = document.getElementById(id); if (el && !String(el.value || '').trim()) el.value = v == null ? '' : v; };
        set('gcApplicantName', p ? p.name : ((gf && gf.applicantName) || ''));
        if (gf && p) gf.applicantName = p.name;
        set('gcLoanDate', rec.loanDate || rec.date || gf.loanDate || '');
        set('gcLoanAmount', '₹' + (Number(rec.amount) || 0));
        set('gcApplicantMobile', p ? (p.mobile || '') : '');
        set('gcApplicantAddress', p ? (p.address || '') : '');
      } catch (e) {}
    }, function (result) {
      if (result !== true) return;
      var current = (typeof editingGcForm !== 'undefined') ? editingGcForm : null;
      if (!current) return;
      var saved = null;
      try { saved = (typeof guarantorChangeForms !== 'undefined') && guarantorChangeForms.find(function (x) { return x.id === current.id; }); } catch (e) {}
      if (!saved) return;
      if (!isAdmin()) {
        saved.status = 'pending';
        saved.submittedAt = nowISO();
        saved.updatedAt = nowISO();
        delete saved.approvedAt; delete saved.approvedBy; delete saved.rejectedAt; delete saved.rejectedBy; delete saved.rejectionNote;
        persist();
      }
      try { renderGcFormList(); } catch (e) {}
      if (!isAdmin()) toast('✅ અરજી એડમીનની મંજૂરી માટે મોકલાઈ');
    });

    /* Admin-only approval is the sole path that applies a requested guarantor change. */
    window.approveGcById = function (id) {
      if (!isAdmin()) return toast('🔒 ફક્ત એડમીન મંજૂરી આપી શકે');
      var gf = (typeof guarantorChangeForms !== 'undefined' ? guarantorChangeForms : []).find(function (x) { return x.id === id; });
      if (!gf || gf.status === 'approved' || gf.status === 'rejected') return toast('⚠️ ફક્ત બાકી અરજી મંજૂર કરી શકાય');
      var lf = (forms() || []).find(function (x) { return x.moduleRecordId === gf.loanRecordId; });
      var rec = (recs() || []).find(function (x) { return x.id === gf.loanRecordId; });
      if (!lf || !rec || !Array.isArray(lf.guarantors)) return toast('⚠️ જોડાયેલ લોન/જામીન રેકોર્ડ મળ્યો નથી');
      if (!window.AYMGuarantorAtomicCore) return toast('⚠️ જામીન ચકાસણી ઉપલબ્ધ નથી — પેજ ફરી ખોલો');
      var prepared = window.AYMGuarantorAtomicCore.prepare(
        {parties: parties, moduleRecords: recs(), loanForms: forms()},
        {id: gf.id, form_type: 'guarantor_change', status: gf.status || 'pending', party_ref: rec.partyId,
          payload: {form_data: {loanRecordId: gf.loanRecordId, oldGuarantors: gf.oldGuarantors, newGuarantors: gf.newGuarantors}}},
        function (_, candidate, loan, otherIds) {
          return isPartyAvailableAsGuarantor(candidate.id, loan.id, null, loan.partyId, new Set(otherIds));
        }
      );
      if (!prepared.ok) return toast('⚠️ જામીન વિગતો બદલાઈ છે અથવા પાત્ર નથી — ફરી તપાસો (' + prepared.error + ')');
      if (!confirm('આ જામીન બદલવાની અરજી મંજૂર કરીને લોનમાં લાગુ કરવી?')) return;
      lf.guarantors = prepared.guarantors;
      lf.updatedAt = nowISO();
      pushHistory(lf, 'guarantor-change', gf.comNo || '');
      rec.guarantors = lf.guarantors.map(function (g) { return Object.assign({}, g); });
      rec.updatedAt = nowISO();
      gf.status = 'approved'; gf.approvedAt = nowISO(); gf.approvedBy = currentSession && currentSession.userId || ''; gf.updatedAt = nowISO();
      persist();
      try { renderGcFormList(); } catch (e) {}
      try { if (typeof renderAvailableGuarantorsView === 'function') renderAvailableGuarantorsView(); } catch (e) {}
      toast('✅ જામીન બદલાવ મંજૂર કરીને લોનમાં લાગુ કર્યો');
    };
    window.rejectGcById = function (id) {
      if (!isAdmin()) return toast('🔒 ફક્ત એડમીન નામંજૂર કરી શકે');
      var gf = (typeof guarantorChangeForms !== 'undefined' ? guarantorChangeForms : []).find(function (x) { return x.id === id; });
      if (!gf || gf.status === 'approved' || gf.status === 'rejected') return toast('⚠️ ફક્ત બાકી અરજી નામંજૂર કરી શકાય');
      var reason = prompt('નામંજૂરીનું કારણ (વૈકલ્પિક):', '');
      if (reason === null) return;
      gf.status = 'rejected'; gf.rejectionNote = String(reason).trim(); gf.rejectedAt = nowISO(); gf.rejectedBy = currentSession && currentSession.userId || ''; gf.updatedAt = nowISO();
      persist();
      try { renderGcFormList(); } catch (e) {}
      toast('❌ જામીન બદલવાની અરજી નામંજૂર થઈ');
    };
    if (GF && typeof GF.renderGcFormList === 'function' && !GF.renderGcFormList.__aymReview) {
      var originalGcList = GF.renderGcFormList;
      var reviewedGcList = function () {
        var result = originalGcList.apply(this, arguments);
        var body = document.getElementById('gcTbody');
        if (!body) return result;
        body.querySelectorAll('tr').forEach(function (row) {
          var rowId = row.getAttribute('data-gc-form-id');
          var f = (typeof guarantorChangeForms !== 'undefined' ? guarantorChangeForms : []).find(function (x) { return String(x.id) === rowId; });
          if (!f || !row.cells || !row.cells.length) return;
          var cell = row.cells[row.cells.length - 1];
          var status = document.createElement('span');
          var reviewState = f.status === 'approved' ? 'approved' : f.status === 'rejected' ? 'rejected' : 'pending';
          status.className = 'gc-review-status gc-review-status--' + reviewState;
          status.textContent = f.status === 'approved' ? 'મંજૂર' : f.status === 'rejected' ? 'નામંજૂર' : 'મંજૂરી બાકી';
          cell.appendChild(status);
          if (isAdmin() && f.status !== 'approved' && f.status !== 'rejected') {
            [['મંજૂર', 'approveGcById', 'gc-review-action--approve'], ['નામંજૂર', 'rejectGcById', 'gc-review-action--reject']].forEach(function (item) {
              var b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-xs gc-review-action ' + item[2]; b.textContent = item[0];
              b.onclick = function () { window[item[1]](f.id); };
              cell.appendChild(b);
            });
          }
        });
        return result;
      };
      reviewedGcList.__aymReview = true;
      GF.renderGcFormList = reviewedGcList;
      window.renderGcFormList = reviewedGcList;
    }

    /* module record edit: honour penalty % field */
    if (AC) {
      wrap(AC, 'saveModuleRecord', function () {
        var el = document.getElementById('modulePenalty');
        window.__aymPenaltyFormVal = el ? Number(el.value) : NaN;
        window.__aymModuleEditId = (document.getElementById('moduleEditId') || {}).value || '';
      }, function () {
        var v = Number(window.__aymPenaltyFormVal);
        if (!isFinite(v) || v < 0) return;
        var id = window.__aymModuleEditId;
        var r = id ? (recs() || []).find(function (x) { return x.id === id; }) : null;
        if (r) r.penaltyPercent = v;
        (recs() || []).forEach(function (x) { if (x && x.penaltyPercent == null) x.penaltyPercent = v; });
        persist();
      });
      wrap(AC, 'startEditModule', null, function (r, args) {
        var el = document.getElementById('modulePenalty');
        var rec = (recs() || []).find(function (x) { return x.id === args[0]; });
        if (el) el.value = rec && rec.penaltyPercent != null ? rec.penaltyPercent : cfg().penaltyPercent;
      });
      wrap(AC, 'openModuleForm', null, function () {
        var el = document.getElementById('modulePenalty');
        if (el) el.value = cfg().penaltyPercent;
      });
      wrap(AC, 'openModuleDetail', null, function () {
        var modal = document.getElementById('moduleDetailModal');
        var id = modal && modal.dataset.recordId;
        var rec = id ? (recs() || []).find(function (r) { return r.id === id; }) : null;
        if (!rec) return;
        var actions = modal.querySelector('.view-entry-actions');
        if (!actions || actions.querySelector('#aymLoanReceiptBtn')) return;
        var span = document.createElement('span');
        span.innerHTML = '<button class="btn btn-sm" id="aymLoanReceiptBtn"><i class="fas fa-receipt"></i> રસીદ</button> ' +
          '<button class="btn btn-sm" id="aymLoanWaiveBtn"><i class="fas fa-dove"></i> દંડ માફી</button>';
        actions.insertBefore(span, actions.firstChild);
        document.getElementById('aymLoanReceiptBtn').onclick = function () { printLoanReceipt(rec); };
        document.getElementById('aymLoanWaiveBtn').onclick = function () { waivePenalty(rec); };
      });
    }

    /* loan list: filters, archive, report shortcuts */
    wrap(LF, 'renderLoanFormsList', null, function () { buildLoanListTools(); applyLoanFilter(); });

    syncGlobals();
  }

  /* Many handlers are stored as window.X = LedgerFeatures… (direct references
     taken BEFORE this fixpack runs). Re-point them at the wrapped methods so
     inline onclick="…()" and window.X() both get the improved behaviour. */
  function syncGlobals() {
    var L = (typeof LedgerFeatures !== 'undefined') ? LedgerFeatures : (window.LedgerFeatures || {});
    var groups = [L.loanForms, L.guarantors, L.accounts];
    groups.forEach(function (g) {
      if (!g) return;
      Object.keys(g).forEach(function (name) {
        if (typeof g[name] !== 'function') return;
        if (g[name].__aymLoanFixed || name === 'banLoanForm') {
          try { window[name] = g[name]; } catch (e) {}
        }
      });
    });
    try { window.banLoanForm = L.loanForms.banLoanForm; } catch (e) {}
    try { window.nextLoanComNo = L.loanForms.nextLoanComNo; } catch (e) {}
  }

  /* global wrappers that were copied by reference (not method lookups) */
  function installGlobalWrappers() {
    var setLang = window.aymSetLang;
    if (typeof setLang === 'function' && !setLang.__aymLoanFixed) {
      var w3 = function () {
        var r = setLang.apply(this, arguments);
        setTimeout(function () { applyLoanI18n(); applyNotes(); applyRuleText(); }, 0);
        return r;
      };
      w3.__aymLoanFixed = true; window.aymSetLang = w3;
    }
  }

  /* =================================================================
     6) Reject modal (instead of native prompt/confirm)
     ================================================================= */
  function openRejectModal(f) {
    var m = document.getElementById('aymLoanRejectModal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'aymLoanRejectModal'; m.className = 'modal-overlay is-hidden';
      m.innerHTML = '<div class="modal loan-reject-modal"><h3><i class="fas fa-ban"></i> લોન અરજી નામંજૂર</h3>' +
        '<p id="aymRejectInfo" class="loan-reject-info"></p>' +
        '<div class="form-group"><label>નામંજૂરનું કારણ (વૈકલ્પિક)</label><textarea id="aymRejectNote" class="loan-reject-note" rows="3"></textarea></div>' +
        '<div class="modal-actions loan-reject-actions"><button class="btn btn-ghost" id="aymRejectCancel">રદ કરો</button><button class="btn btn-danger" id="aymRejectOk"><i class="fas fa-ban"></i> નામંજૂર કરો</button></div></div>';
      document.body.appendChild(m);
    }
    document.getElementById('aymRejectInfo').textContent = f.borrowerName + ' · ફોર્મ ' + (f.comNo || '') + ' · ' + money(f.amount);
    document.getElementById('aymRejectNote').value = '';
    m.classList.remove('is-hidden');
    document.getElementById('aymRejectCancel').onclick = function () { m.classList.add('is-hidden'); };
    document.getElementById('aymRejectOk').onclick = function () {
      var note = document.getElementById('aymRejectNote').value.trim();
      f.status = 'rejected'; f.reviewNote = note;
      f.rejectedBy = currentSession && currentSession.userId || '';
      f.rejectedByName = who();
      f.acceptedBy = f.rejectedBy;
      f.acceptedByName = f.rejectedByName;
      f.rejectedAt = nowISO(); f.updatedAt = f.rejectedAt;
      pushHistory(f, 'rejected', note);
      if (f.entryId) {
        var arr = ents(); var i = arr.findIndex(function (e) { return e.id === f.entryId; });
        if (i >= 0 && /Pending/i.test(String(arr[i].remarks || ''))) arr.splice(i, 1);
        f.entryId = null;
      }
      var idx = (forms() || []).findIndex(function (x) { return x.id === f.id; });
      if (idx >= 0) forms()[idx] = f;
      persist();
      notifyApplicant(f, 'rejected', note);
      try {
        if (typeof refreshLoanFormReadonlyBanner === 'function') refreshLoanFormReadonlyBanner();
        if (typeof renderLoanFormsList === 'function') renderLoanFormsList();
        if (typeof updateLoanFormBadge === 'function') updateLoanFormBadge();
        if (typeof refreshEntryViews === 'function') refreshEntryViews();
      } catch (e) {}
      m.classList.add('is-hidden');
      toast('❌ અરજી નામંજૂર થઈ');
      try { if (typeof window.aymSyncNow === 'function') setTimeout(window.aymSyncNow, 250); } catch (e) {}
      setTimeout(function () {
        try { if (typeof backToLoanFormList === 'function') backToLoanFormList(); } catch (e) {}
      }, 300);
    };
  }

  function notifyApplicant(f, status, note) {
    /* લોન ફોર્મની મંજૂરી/નામંજૂરી હવે ફોર્મ સ્ટેટસમાં જ રહે છે — Messages માં નહીં */
    return;
  }

  /* =================================================================
     7) Receipt + penalty waiver
     ================================================================= */
  function printLoanReceipt(rec) {
    var last = (rec.payments || []).filter(function (p) { return !p.voidedBy; }).slice().sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); })[0];
    if (!last) { toast('⚠️ કોઈ ચુકવણી નથી'); return; }
    window.__aymLoanReceiptEntry = last;
    var org = ''; try { org = (logoSettings && logoSettings.title) || ''; } catch (e) {}
    window.__aymLoanReceipt =
      '<div class="aym-loan-receipt">' +
      '<h2 class="aym-loan-receipt__org">' + esc2(org || 'Ansar Yuva Mandal') + '</h2>' +
      '<div class="aym-loan-receipt__subtitle">લોન હપ્તાની રસીદ</div>' +
      '<table class="aym-loan-receipt__table">' +
      '<tr><td class="aym-loan-receipt__cell">સભ્ય</td><td class="aym-loan-receipt__cell"><b>' + esc2(pname(rec.partyId)) + '</b></td></tr>' +
      '<tr><td class="aym-loan-receipt__cell">તારીખ</td><td class="aym-loan-receipt__cell">' + esc2(dstr(last.date)) + '</td></tr>' +
      '<tr><td class="aym-loan-receipt__cell">રકમ</td><td class="aym-loan-receipt__cell"><b>' + esc2(money(last.amount)) + '</b></td></tr>' +
      '<tr><td class="aym-loan-receipt__cell">પ્રકાર</td><td class="aym-loan-receipt__cell">' + (last.paymentType === 'penalty' ? 'લોન દંડ' : 'હપ્તો') + '</td></tr>' +
      '<tr><td class="aym-loan-receipt__cell">ચુકવણી રીત</td><td class="aym-loan-receipt__cell">' + esc2(last.paymentMode || 'Cash') + '</td></tr>' +
      '<tr><td class="aym-loan-receipt__cell">હાલ બાકી (મૂળ + દંડ)</td><td class="aym-loan-receipt__cell">' + esc2(money((last && last.balanceAfterPaise != null) ? last.balanceAfterPaise / 100 : (typeof getRecordTotalDue === 'function') ? getRecordTotalDue(rec) : 0)) + '</td></tr>' +
      '</table><div class="aym-loan-receipt__signature">સહી: ____________________</div></div>';
    try { printLedger('loan-receipt'); } catch (e) { toast('⚠️ પ્રિન્ટ શક્ય નથી'); }
  }
  function waivePenalty(rec) {
    var pen = 0;
    try { pen = calcRecordPenalty(rec).total; } catch (e) {}
    if (!(pen > 0.005)) { toast('✅ દંડ બાકી નથી'); return; }
    var wReason = window.prompt(money(pen) + ' દંડ માફ કરવો?\nકારણ લખો (ફરજિયાત):');
    if (wReason === null) return;
    if (!String(wReason).trim()) { toast('⚠️ માફી માટે કારણ જરૂરી છે'); return; }
    if (!rec.waivers) rec.waivers = [];
    rec.waivers.push({ waiverId: uid2(), date: new Date().toISOString().slice(0, 10), amountPaise: Math.round(pen * 100), amount: pen, by: who(), reason: String(wReason).trim() });
    rec.penaltyWaived = (Number(rec.penaltyWaived) || 0) + pen;
    rec.updatedAt = nowISO();
    if (!rec.audit) rec.audit = [];
    rec.audit.push({ at: nowISO(), by: who(), action: 'penalty-waiver', amount: pen });
    persist();
    try { closeModuleDetail(); openModuleDetail(rec.id); } catch (e) {}
    toast('🕊️ દંડ માફ થયો');
  }

  /* =================================================================
     8) Loan list tools: form-only filters + search
     ================================================================= */
  function buildLoanListTools() {
    var card = document.querySelector('#loanFormListView .card');
    if (!card || document.getElementById('aymLoanListTools')) return;
    var tw = card.querySelector('.table-wrapper');
    var div = document.createElement('div');
    div.id = 'aymLoanListTools';
    div.className = 'aym-loan-list-tools';
    div.innerHTML =
      '<select id="aymLoanStatusFilter" class="aym-loan-status-filter"><option value="">બધી સ્થિતિ</option><option value="pending">બાકી</option><option value="accepted">મંજૂર</option><option value="rejected">નામંજૂર</option><option value="draft">ડ્રાફ્ટ</option></select>' +
      '<input id="aymLoanSearch" class="aym-loan-search" type="search" placeholder="નામ / ફોર્મ નં શોધો">';
    if (tw) card.insertBefore(div, tw); else card.appendChild(div);
    document.getElementById('aymLoanStatusFilter').onchange = applyLoanFilter;
    document.getElementById('aymLoanSearch').oninput = applyLoanFilter;
  }
  function applyLoanFilter() {
    var sel = document.getElementById('aymLoanStatusFilter');
    var q = document.getElementById('aymLoanSearch');
    var tb = document.getElementById('loanFormsTbody');
    if (!tb) return;
    var st = sel ? sel.value : '', needle = q ? String(q.value || '').trim().toLowerCase() : '';
    var matchMap = {
      pending: ['બાકી', 'pending', 'લંબિત', 'तपास', 'તપાસ', 'waiting', 'review'],
      accepted: ['મંજૂર', 'લેજરમાં', 'હપ્તા', 'પૂરી', 'accepted', 'approved', 'booked', 'repaying', 'closed', 'स्वीकृत'],
      rejected: ['નામંજૂર', 'પાછી', 'rejected', 'withdrawn', 'अस्वीकृत'],
      draft: ['ડ્રાફ્ટ', 'draft', 'ड्राफ्ट']
    };
    Array.prototype.forEach.call(tb.querySelectorAll('tr'), function (tr) {
      if (tr.classList.contains('no-data')) return;
      var cells = tr.querySelectorAll('td');
      var status = cells[4] ? String(cells[4].textContent || '').toLowerCase() : '';
      var okS = !st || (matchMap[st] ? matchMap[st].some(function (w) { return status.indexOf(w) >= 0; }) : status.indexOf(st) >= 0);
      var okQ = !needle || String(tr.textContent || '').toLowerCase().indexOf(needle) >= 0;
      tr.classList.toggle('is-hidden', !(okS && okQ));
    });
  }

  /* =================================================================
     9) Loan dashboard / report + CSV export
     ================================================================= */
  function loanStats() {
    var rs = (recs() || []).filter(function (r) { return Number(r.totalInstallments) > 0; });
    var total = 0, paid = 0, penalty = 0, overdueCount = 0, closed = 0, upcoming = [];
    rs.forEach(function (r) {
      total += Number(r.amount) || 0;
      try {
        paid += getRecordPrincipalPaid(r);
        var pen = calcRecordPenalty(r);
        penalty += pen.total;
        if (pen.overdueCount > 0) overdueCount++;
        if (getRecordTotalDue(r) <= 0.005) closed++;
        var nx = pen.schedule.find(function (s) { return s.isFuture && s.dueStr; });
        if (nx) upcoming.push({ name: pname(r.partyId), date: nx.dueStr, amount: nx.amount });
      } catch (e) {}
    });
    upcoming.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    return { count: rs.length, total: total, paid: paid, outstanding: Math.max(0, total - paid), penalty: penalty, overdueCount: overdueCount, closed: closed, upcoming: upcoming };
  }
  function openLoanReport() {
    var m = document.getElementById('aymLoanReportModal');
    if (!m) {
      m = document.createElement('div'); m.id = 'aymLoanReportModal'; m.className = 'modal-overlay is-hidden';
      m.innerHTML = '<div class="modal loan-report-modal"><button class="modal-close" id="aymLoanReportClose"><i class="fas fa-times"></i></button><h3><i class="fas fa-chart-pie"></i> લોન ડેશબોર્ડ / રિપોર્ટ</h3><div id="aymLoanReportBody"></div></div>';
      document.body.appendChild(m);
      document.getElementById('aymLoanReportClose').onclick = function () { m.classList.add('is-hidden'); };
    }
    var st = loanStats();
    var rows = (recs() || []).filter(function (r) { return Number(r.totalInstallments) > 0; }).map(function (r) {
      var pen = { total: 0, overdueCount: 0, schedule: [] };
      try { pen = calcRecordPenalty(r); } catch (e) {}
      var due = 0; try { due = getRecordTotalDue(r); } catch (e) {}
      var nx = pen.schedule.find(function (s) { return s.isFuture && s.dueStr; });
      return '<tr><td>' + esc2(pname(r.partyId)) + '</td><td>' + esc2(dstr(getRecordLoanDate ? getRecordLoanDate(r) : r.date)) + '</td>' +
        '<td class="loan-report-number-cell">' + esc2(money(r.amount)) + '</td>' +
        '<td class="loan-report-number-cell">' + esc2(money(getRecordPrincipalPaid ? getRecordPrincipalPaid(r) : 0)) + '</td>' +
        '<td class="loan-report-outstanding-cell">' + esc2(money(getRecordOutstanding ? getRecordOutstanding(r) : 0)) + '</td>' +
        '<td class="loan-report-penalty-cell">' + esc2(money(pen.total)) + '</td>' +
        '<td class="loan-report-number-cell"><b>' + esc2(money(due)) + '</b></td>' +
        '<td>' + esc2(nx ? dstr(nx.dueStr) : '—') + '</td>' +
        '<td>' + (pen.overdueCount ? '<span class="loan-report-overdue-count">⚠️ ' + pen.overdueCount + '</span>' : (due <= 0.005 ? '✅ પૂર્ણ' : 'ચાલુ')) + '</td></tr>';
    }).join('');
    document.getElementById('aymLoanReportBody').innerHTML =
      '<div class="loan-report-kpi-row">' +
      kpi('કુલ લોન', money(st.total), 'income') + kpi('વસૂલ થયેલ', money(st.paid), 'paid') +
      kpi('બાકી મૂળ', money(st.outstanding), 'outstanding') + kpi('દંડ બાકી', money(st.penalty), 'penalty') +
      kpi('ઓવરડ્યુ સભ્યો', st.overdueCount, 'outstanding') + kpi('પૂર્ણ લોન', st.closed, 'income') +
      '</div>' +
      (st.upcoming.length ? '<div class="loan-report-upcoming">📅 આગામી હપ્તા: ' +
        st.upcoming.slice(0, 5).map(function (u) { return esc2(u.name) + ' · ' + esc2(dstr(u.date)) + ' · ' + esc2(money(u.amount)); }).join(' &nbsp;|&nbsp; ') + '</div>' : '') +
      '<div class="loan-report-table-wrap"><table class="loan-report-table"><thead><tr><th scope="col">સભ્ય</th><th scope="col">લોન તારીખ</th><th scope="col">રકમ</th><th scope="col">ભરેલ</th><th scope="col">બાકી મૂળ</th><th scope="col">દંડ</th><th scope="col">કુલ બાકી</th><th scope="col">આગામી હપ્તો</th><th scope="col">સ્થિતિ</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="9" class="loan-report-empty">કોઈ લોન રેકોર્ડ નથી.</td></tr>') + '</tbody></table></div>' +
      '<div class="modal-actions loan-report-actions"><button class="btn btn-sm" id="aymLoanReportExport"><i class="fas fa-file-excel"></i> Excel / CSV</button><button class="btn btn-sm" id="aymLoanReportPrint"><i class="fas fa-print"></i> પ્રિન્ટ</button></div>';
    m.classList.remove('is-hidden');
    document.getElementById('aymLoanReportExport').onclick = exportLoanCSV;
    document.getElementById('aymLoanReportPrint').onclick = function () { if (typeof window.printNow === 'function') window.printNow(); else window.print(); };
  }
  function kpi(label, val, tone) {
    return '<div class="loan-report-kpi"><div class="loan-report-kpi-label">' + esc2(label) + '</div><div class="loan-report-kpi-value loan-report-kpi-value--' + tone + '">' + esc2(val) + '</div></div>';
  }
  function exportLoanCSV() {
    var head = ['Form No', 'Party', 'Loan Date', 'Amount', 'File Charge', 'Installments', 'Installment Amt', 'Paid', 'Outstanding', 'Penalty Due', 'Total Due', 'Penalty %', 'Status'];
    var lines = [head.join(',')];
    (recs() || []).filter(function (r) { return Number(r.totalInstallments) > 0; }).forEach(function (r) {
      var f = (forms() || []).find(function (x) { return x.moduleRecordId === r.id; }) || {};
      var pen = 0; try { pen = calcRecordPenalty(r).total; } catch (e) {}
      var out = 0, paid = 0, due = 0;
      try { out = getRecordOutstanding(r); paid = getRecordPrincipalPaid(r); due = getRecordTotalDue(r); } catch (e) {}
      var row = [f.comNo || r.loanComNo || '', pname(r.partyId), (getRecordLoanDate ? getRecordLoanDate(r) : r.date) || '', r.amount, r.fileCharge || 0, r.totalInstallments, r.installmentAmount, paid, out, pen, due, (r.penaltyPercent != null ? r.penaltyPercent : cfg().penaltyPercent), due <= 0.005 ? 'Closed' : (pen > 0.005 ? 'Overdue' : 'Active')];
      lines.push(row.map(function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }).join(','));
    });
    try {
      var blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'loan_register_' + today() + '.csv'; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
      toast('📥 લોન રજિસ્ટર ડાઉનલોડ થયું');
    } catch (e) { toast('⚠️ એક્સપોર્ટ શક્ય નથી'); }
  }

  /* =================================================================
     10) Due / overdue reminder banner
     ================================================================= */
  function buildReminder() {
    var host = document.getElementById('dashboardContainer') || document.getElementById('viewHome');
    var el = document.getElementById('aymLoanReminder');
    if (!host) return;
    if (!el) { el = document.createElement('div'); el.id = 'aymLoanReminder'; el.className = 'payment-reminder-banner is-hidden'; host.insertBefore(el, host.firstChild); }
    if (!cfg().reminders) { el.classList.add('is-hidden'); return; }
    var soon = [], over = [], days = Number(cfg().reminderDays) || 3;
    (recs() || []).filter(function (r) { return Number(r.totalInstallments) > 0; }).forEach(function (r) {
      try {
        var pen = calcRecordPenalty(r);
        if (pen.overdueCount > 0 || pen.total > 0.005) over.push({ name: pname(r.partyId), amt: pen.total });
        var nx = pen.schedule.find(function (s) { return s.isFuture && s.dueStr; });
        if (nx) {
          var diff = Math.ceil((new Date(nx.dueStr + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
          if (diff >= 0 && diff <= days) soon.push({ name: pname(r.partyId), date: nx.dueStr, amt: nx.amount });
        }
      } catch (e) {}
    });
    if (!soon.length && !over.length) { el.classList.add('is-hidden'); return; }
    el.classList.remove('is-hidden');
    el.innerHTML = '<div class="pr-icon">🏦</div><div class="pr-info"><div class="pr-title">લોન હપ્તા — ' + soon.length + ' આવતા ' + days + ' દિવસમાં · ' + over.length + ' ઓવરડ્યુ</div>' +
      '<div class="pr-amount loan-reminder-amount">' +
      (soon.length ? '📅 ' + soon.slice(0, 3).map(function (u) { return esc2(u.name) + ' (' + esc2(dstr(u.date)) + ' · ' + esc2(money(u.amt)) + ')'; }).join(', ') : '') +
      (over.length ? '<br>⚠️ ' + over.slice(0, 3).map(function (u) { return esc2(u.name) + ' ' + esc2(money(u.amt)); }).join(', ') : '') +
      '</div></div><div class="pr-actions"><button class="btn btn-sm" id="aymLoanReminderBtn">રિપોર્ટ જુઓ</button></div>';
    document.getElementById('aymLoanReminderBtn').onclick = openLoanReport;
  }

  /* =================================================================
     11) Loan-screen i18n (English labels → ગુજરાતી / हिंदी)
     ================================================================= */
  var MAP = {
    'Save Draft': ['ડ્રાફ્ટ સેવ', 'Save Draft', 'ड्राफ्ट सेव करें'],
    'Submit': ['સબમિટ', 'Submit', 'जमा करें'],
    'Accept': ['મંજૂર', 'Accept', 'स्वीकार'],
    'Reject': ['નામંજૂર', 'Reject', 'अस्वीकार'],
    'Cancel': ['રદ કરો', 'Cancel', 'रद्द करें'],
    'Delete': ['ડિલીટ', 'Delete', 'हटाएँ'],
    'Official Loan Application': ['સત્તાવાર લોન અરજી', 'Official Loan Application', 'आधिकारिक लोन आवेदन'],
    'Guarantor Change Form': ['જામીન બદલવાનું ફોર્મ', 'Guarantor Change Form', 'जमानतदार बदलने का फॉर्म'],
    'Available Guarantors': ['ઉપલબ્ધ જામીનદાર', 'Available Guarantors', 'उपलब्ध जमानतदार'],
    'Penalty Rate': ['દંડ દર', 'Penalty Rate', 'दंड दर'],
    'Total Installments': ['કુલ હપ્તા', 'Total Installments', 'कुल किस्तें'],
    'Installment Amount': ['હપ્તાની રકમ', 'Installment Amount', 'किस्त राशि'],
    'First Due Date': ['પહેલી કિસ્ત તારીખ', 'First Due Date', 'पहली किस्त तारीख'],
    'Last Due Date': ['છેલ્લી કિસ્ત તારીખ', 'Last Due Date', 'अंतिम किस्त तारीख'],
    'Outstanding': ['બાકી', 'Outstanding', 'बकाया'],
    'Penalty Due': ['દંડ બાકી', 'Penalty Due', 'दंड बकाया'],
    'Total Due': ['કુલ બાકી', 'Total Due', 'कुल बकाया'],
    'Record Date': ['રેકોર્ડ તારીખ', 'Record Date', 'रिकॉर्ड तारीख'],
    'Total Paid': ['કુલ ભરેલ', 'Total Paid', 'कुल भुगतान'],
    'Remarks': ['નોંધ', 'Remarks', 'टिप्पणी'],
    'Add Installment': ['હપ્તો ઉમેરો', 'Add Installment', 'किस्त जोड़ें'],
    'Installments Paid': ['ભરેલા હપ્તા', 'Installments Paid', 'भरी गई किस्तें'],
    'Active': ['ચાલુ', 'Active', 'सक्रिय'],
    'Closed': ['પૂર્ણ', 'Closed', 'बंद'],
    'No installments paid yet.': ['હજુ કોઈ હપ્તો ભરાયો નથી.', 'No installments paid yet.', 'अभी तक कोई किस्त नहीं भरी गई।'],
    'Pending': ['બાકી', 'Pending', 'लंबित'],
    'Accepted': ['મંજૂર', 'Accepted', 'स्वीकृत'],
    'Rejected': ['નામંજૂર', 'Rejected', 'अस्वीकृत'],
    'Draft': ['ડ્રાફ્ટ', 'Draft', 'ड्राफ्ट'],
    'Date': ['તારીખ', 'Date', 'तारीख'],
    'Amount': ['રકમ', 'Amount', 'राशि'],
    'Mode': ['રીત', 'Mode', 'माध्यम'],
    'Penalty % / installment': ['દંડ % / હપ્તો', 'Penalty % / installment', 'दंड % / किस्त'],
    'File Charge': ['ફાઇલ ચાર્જ', 'File Charge', 'फाइल शुल्क'],
    'Cheque No': ['ચેક નં.', 'Cheque No', 'चेक नं.'],
    'Photo': ['ફોટો', 'Photo', 'फोटो'],
    'Loan Application Form': ['લોન અરજી ફોર્મ', 'Loan Application Form', 'लोन आवेदन फॉर्म']
  };
  var baseText = new WeakMap();
  var i18nBusy = false;
  function langIdx() { var l = 'gu'; try { l = (window.aymGetLang && window.aymGetLang()) || 'gu'; } catch (e) {} return l === 'hi' ? 2 : l === 'en' ? 1 : 0; }
  function applyLoanI18n() {
    if (i18nBusy) return; i18nBusy = true;
    try {
      var idx = langIdx();
      var roots = ['viewLoanForm', 'viewGuarantorChange', 'viewCustomModule',
        'loanAcceptModal', 'moduleDetailModal', 'moduleFormModal', 'modulePayModal',
        'entryPenaltyPicker', 'settingsLoan', 'aymLoanReportModal', 'aymLoanRejectModal'];
      roots.forEach(function (id) {
        var root = document.getElementById(id); if (!root) return;
        var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
        var n, list = [];
        while ((n = tw.nextNode())) list.push(n);
        list.forEach(function (node) {
          var base = baseText.get(node);
          if (base === undefined) { base = node.nodeValue; baseText.set(node, base); }
          var t = String(base).trim();
          if (!t || !MAP[t]) return;
          var out = MAP[t][idx];
          var next = String(base).replace(t, out);
          if (node.nodeValue !== next) node.nodeValue = next;
        });
      });
    } catch (e) {} finally { i18nBusy = false; }
  }

  /* =================================================================
     12) Boot
     ================================================================= */
  var bootTimer = null;
  function boot() {
    try { migrate(); } catch (e) { console.warn('[loanfix] migrate', e); }
    installWrappers();
    installGlobalWrappers();
    buildSettings();
    applyNotes();
    applyLoanI18n();
    buildLoanListTools();
    applyLoanFilter();
    buildReminder();
    try { if (typeof renderSidebarModules === 'function') renderSidebarModules(); } catch (e) {}
    try { if (typeof renderLoanFormsList === 'function') renderLoanFormsList(); } catch (e) {}
    try { if (typeof renderAvailableGuarantorsView === 'function') renderAvailableGuarantorsView(); } catch (e) {}
    /* re-apply on dynamic UI */
    document.addEventListener('click', function () { clearTimeout(bootTimer); bootTimer = setTimeout(function () { applyLoanI18n(); applyNotes(); applyRuleText(); buildLoanListTools(); buildReminder(); }, 180); }, true);
    /* quiet auto-save of draft forms */
    var autoT = null;
    document.addEventListener('input', function (e) {
      if (!e.target || !e.target.closest || !e.target.closest('#loanFormPaper')) return;
      clearTimeout(autoT);
      autoT = setTimeout(function () {
        try {
          var f = (typeof editingLoanForm !== 'undefined') ? editingLoanForm : null;
          if (!f || f.status !== 'draft') return;
          var data = (typeof collectLoanFormFromUI === 'function') ? collectLoanFormFromUI() : null;
          if (!data) return;
          ensureFormMeta(data); data.updatedAt = nowISO();
          var arr = forms(); var i = arr.findIndex(function (x) { return x.id === data.id; });
          if (i >= 0) arr[i] = data; else arr.push(data);
          persist();
        } catch (err) {}
      }, 900);
    }, true);
  }
  window.aymLoanReport = openLoanReport;
  window.aymLoanExport = exportLoanCSV;
  window.aymLoanRemind = buildReminder;
  window.aymLoanApplyRuleText = applyRuleText;
  window.aymLoanMigrate = migrate;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 60); });
  else setTimeout(boot, 60);
})();

