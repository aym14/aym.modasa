/* AYM DISTRIBUTION FIXPACK — P0 + P1 + tron-tab hisab vibhag
   Extracted from index.html inline block id="aym-dist-fixpack" (monolith
   extraction slice 17). Self-contained IIFE; wraps existing globals. */

/* =====================================================================
   AYM DISTRIBUTION FIXPACK — P0 + P1 + ત્રણ-ટૅબ હિસાબ વિભાગ
   Loaded last (after the loan fixpack). Wraps existing globals, never
   rewrites the original feature files. Data keys stay untouched; the only
   schema addition is module.kind === 'distribution' and record.history.
   ===================================================================== */
(function () {
  'use strict';
  if (window.__aymDistFix) return;
  window.__aymDistFix = true;

  var LS_SEED = 'fm_dist_seed_v1';
  var VERSION = '1.0.0';

  /* ---------------------------------------------------------------- *
   * 0) helpers                                                        *
   * ---------------------------------------------------------------- */
  function mods() { try { return customModules; } catch (e) { return []; } }
  function recs() { try { return moduleRecords; } catch (e) { return []; } }
  function ents() { try { return entries; } catch (e) { return []; } }
  function cats() { try { return categories; } catch (e) { return []; } }
  function partiesArr() { try { return parties; } catch (e) { return []; } }
  function loanFormsArr() { try { return loanForms; } catch (e) { return []; } }
  function getMod(id) { return mods().find(function (m) { return m && m.id === id; }) || null; }
  function getCatX(id) { return cats().find(function (c) { return c && c.id === id; }) || null; }
  function getPartyX(id) { return partiesArr().find(function (p) { return p && p.id === id; }) || null; }
  function persist() { try { persistAll(); } catch (e) { console.warn('[dist] persist', e); } }
  function toast(m) { try { showToast(m); } catch (e) { console.log(m); } }
  function esc2(v) { try { return esc(v); } catch (e) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); } }
  function money(n) { try { return '₹' + fmtAmt(n); } catch (e) { return '₹' + Number(n || 0).toFixed(2); } }
  function num(n) { try { return fmtAmt(n); } catch (e) { return Number(n || 0).toFixed(2); } }
  function fdate(v) { try { return fmtDate(v); } catch (e) { return v || '—'; } }
  function today() { try { return todayStr(); } catch (e) { return new Date().toISOString().slice(0, 10); } }
  function uid2() { try { return uid(); } catch (e) { return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); } }
  function isAdminRole() { try { return isAdmin(); } catch (e) { return false; } }
  function isPartyRole() { try { return isParty() || isViewer(); } catch (e) { return false; } }
  function myPid() { try { return getCurrentPartyId() || ''; } catch (e) { return ''; } }
  function who() { try { return (currentSession && (currentSession.name || currentSession.username || currentSession.role)) || '—'; } catch (e) { return '—'; } }
  function hasPerm(k) { try { return !!(window.aymPerm && window.aymPerm(k)); } catch (e) { return false; } }
  function canManage() { return isAdminRole() || hasPerm('dist.manage'); }
  function canCollect() { return isAdminRole() || hasPerm('dist.collect'); }
  function canSeeAll() { return !!currentSession && (isAdminRole() || (!isPartyRole() && (hasPerm('dist.view.all') || hasPerm('view.all')))); }

  /* distribution detection — flag first, legacy name only as fallback */
  var DIST_RE = /વિતરણ|વિતરન|distribut/i;
  function isDistModule(m) {
    if (!m) return false;
    if (m.isLoanModule) return false;
    if (m.distBehaviour === true || m.distBehaviour === 1 || m.distBehaviour === '1') return true;
    if (m.kind === 'distribution') return true;
    if (m.kind) return false;                 /* explicit other kind → never guess */
    return DIST_RE.test(String(m.name || ''));
  }
  function isDistRec(r) { return !!(r && isDistModule(getMod(r.moduleId))); }
  function distModules() { return mods().filter(isDistModule); }

  function paidOf(r) { try { return getRecordPaid(r); } catch (e) { return 0; } }
  function outOf(r) { try { return getRecordOutstanding(r); } catch (e) { return 0; } }
  function isClosed(r) { return outOf(r) <= 0.005; }
  function sumBy(list, fn) { return list.reduce(function (s, x) { return s + Number(fn(x) || 0); }, 0); }

  function nowISO() { return new Date().toISOString(); }
  function pushHistory(r, action, note) {
    if (!r) return;
    if (!Array.isArray(r.history)) r.history = [];
    r.history.push({ at: nowISO(), by: who(), action: action, note: note || '' });
    if (r.history.length > 60) r.history = r.history.slice(-60);
  }

  /* ---------------------------------------------------------------- *
   * 1) i18n — our own table (containers are marked data-no-i18n)      *
   * ---------------------------------------------------------------- */
  var TR = {
    en: {
      'વિતરણ': 'Distribution', 'વિતરણનો હિસાબ': 'Distribution Ledger',
      'સારાંશ': 'Summary', 'સભ્ય ફી': 'Member fee', 'લોન': 'Loan',
      'બધા લેજર': 'All ledgers', 'લેજર': 'Ledger', 'પ્રકાર': 'Type',
      'વિભાગ લેજર': 'Section ledger', 'જમા લેજર': 'Income ledger', 'જાવક લેજર': 'Expense ledger',
      'જમા / વસૂલ': 'Income / Recovered', 'જાવક / આપેલ': 'Expense / Given', 'બાકી / ચોખ્ખું': 'Outstanding / Net',
      'ખોલો': 'Open', 'બધું જુઓ': 'View all', 'ટૂંકાવો': 'Collapse',
      'ચાલુ': 'Active', 'પૂર્ણ': 'Completed', 'બંધ': 'Close', 'બધા સભ્યો': 'All members',
      'પ્રિન્ટ': 'Print', 'Excel': 'Excel', 'રિપોર્ટ': 'Report', 'સાફ': 'Clear',
      'સભ્ય શોધો': 'Search member', 'તારીખ': 'Date', 'સભ્ય': 'Member', 'કાર્યક્રમ': 'Programme',
      'રકમ': 'Amount', 'ચૂકવેલ': 'Paid', 'બાકી': 'Outstanding', 'સ્થિતિ': 'Status',
      'કુલ આપેલ': 'Total given', 'કુલ વસૂલ': 'Total recovered', 'કુલ બાકી': 'Total outstanding',
      'રેકોર્ડ': 'Records', 'વિગત': 'Detail', 'નોંધ': 'Remarks', 'કુલ સભ્ય ફી': 'Total member fee',
      'નવો રેકોર્ડ': 'New record', 'સંપાદિત કરો': 'Edit', 'ડિલીટ કરો': 'Delete',
      'ચુકવણી ઉમેરો': 'Add payment', 'રસીદ': 'Receipt', 'બંધ કરો': 'Close',
      'હપ્તામાં આપવાનું છે?': 'Given in instalments?', 'કુલ હપ્તા': 'Total instalments',
      'હપ્તાની રકમ': 'Instalment amount', 'પહેલી તારીખ': 'First date', 'છેલ્લી તારીખ': 'Last date',
      'આપવાની કેટેગરી': 'Given category', 'વસૂલાતની કેટેગરી': 'Recovery category',
      'ચુકવણી': 'Payment', 'ચુકવણીની રીત': 'Payment mode', 'રકમ *': 'Amount *', 'તારીખ *': 'Date *',
      'સભ્ય *': 'Member *', 'નોંધ (વૈકલ્પિક)': 'Remarks (optional)', 'સેવ': 'Save',
      'વિતરણની વિગત': 'Distribution detail', 'લોનની વિગત': 'Loan detail', 'જુઓ': 'View',
      'કોઈ નોંધ નથી': 'No records', 'કુલ': 'Total', 'ઇતિહાસ': 'History', 'ક્રિયા': 'Action',
      'પૂર્ણ થયેલ': 'Completed', 'ઓર્ફન': 'Orphan', 'ફિલ્ટર': 'Filter', 'થી': 'From', 'સુધી': 'To', 'ઉમેરો': 'Add', 'ચેક': 'Check'
    },
    hi: {
      'વિતરણ': 'वितरण', 'વિતરણનો હિસાબ': 'वितरण का हिसाब',
      'સારાંશ': 'सारांश', 'સભ્ય ફી': 'सदस्य फीस', 'લોન': 'लोन',
      'બધા લેજર': 'सभी लेज़र', 'લેજર': 'लेज़र', 'પ્રકાર': 'प्रकार',
      'વિભાગ લેજર': 'विभाग लेज़र', 'જમા લેજર': 'जमा लेज़र', 'જાવક લેજર': 'जावक लेज़र',
      'જમા / વસૂલ': 'जमा / वसूल', 'જાવક / આપેલ': 'जावक / दिया', 'બાકી / ચોખ્ખું': 'बाकी / शुद्ध',
      'ખોલો': 'खोलें', 'બધું જુઓ': 'सभी देखें', 'ટૂંકાવો': 'संक्षिप्त करें',
      'ચાલુ': 'चालू', 'પૂર્ણ': 'पूर्ण', 'બંધ': 'बंद', 'બધા સભ્યો': 'सभी सदस्य',
      'પ્રિન્ટ': 'प्रिंट', 'Excel': 'एक्सेल', 'રિપોર્ટ': 'रिपोर्ट', 'સાફ': 'साफ',
      'સભ્ય શોધો': 'सदस्य खोजें', 'તારીખ': 'तारीख', 'સભ્ય': 'सदस्य', 'કાર્યક્રમ': 'कार्यक्रम',
      'રકમ': 'रकम', 'ચૂકવેલ': 'चुकाया', 'બાકી': 'बाकी', 'સ્થિતિ': 'स्थिति',
      'કુલ આપેલ': 'कुल दिया', 'કુલ વસૂલ': 'कुल वसूल', 'કુલ બાકી': 'कुल बाकी',
      'રેકોર્ડ': 'रिकॉर्ड', 'વિગત': 'विवरण', 'નોંધ': 'नोट', 'કુલ સભ્ય ફી': 'कुल सदस्य फीस',
      'નવો રેકોર્ડ': 'नया रिकॉर्ड', 'સંપાદિત કરો': 'संपादित करें', 'ડિલીટ કરો': 'डिलीट करें',
      'ચુકવણી ઉમેરો': 'भुगतान जोड़ें', 'રસીદ': 'रसीद', 'બંધ કરો': 'बंद करें',
      'હપ્તામાં આપવાનું છે?': 'किस्तों में दिया?', 'કુલ હપ્તા': 'कुल किस्तें',
      'હપ્તાની રકમ': 'किस्त रकम', 'પહેલી તારીખ': 'पहली तारीख', 'છેલ્લી તારીખ': 'आखिरी तारीख',
      'આપવાની કેટેગરી': 'देय श्रेणी', 'વસૂલાતની કેટેગરી': 'वसूली श्रेणी',
      'ચુકવણી': 'भुगतान', 'ચુકવણીની રીત': 'भुगतान माध्यम', 'રકમ *': 'रकम *', 'તારીખ *': 'तारीख *',
      'સભ્ય *': 'सदस्य *', 'નોંધ (વૈકલ્પિક)': 'नोट (वैकल्पिक)', 'સેવ': 'सेव',
      'વિતરણની વિગત': 'वितरण विवरण', 'લોનની વિગત': 'लोन विवरण', 'જુઓ': 'देखें',
      'કોઈ નોંધ નથી': 'कोई रिकॉर्ड नहीं', 'કુલ': 'कुल', 'ઇતિહાસ': 'इतिहास', 'ક્રિયા': 'कार्य',
      'પૂર્ણ થયેલ': 'पूर्ण', 'ઓર્ફન': 'ऑर्फन', 'ફિલ્ટર': 'फ़िल्टर', 'થી': 'से', 'સુધી': 'तक', 'ઉમેરો': 'जोड़ें', 'ચેક': 'जाँच'
    }
  };
  function lang() { try { return (window.aymGetLang && window.aymGetLang()) || 'gu'; } catch (e) { return 'gu'; } }
  function T(s) {
    var l = lang();
    if (l === 'gu') return s;
    var d = TR[l];
    var hit = d && d[s];
    if (hit) return hit;
    /* ટેબલમાં ન હોય તેવું લખાણ એપના મુખ્ય શબ્દકોશમાંથી લો — નહીં તો
 આ પેનલ (data-no-i18n હોવાથી સામાન્ય વૉકર છોડી દે છે) અંગ્રેજી/હિંદીમાં
 ગુજરાતી બતાવે. */
    if (typeof window.aymTranslate === 'function') {
      try { var g = window.aymTranslate(s); if (g && g !== s) return g; } catch (e) {}
    }
    return s;
  }

  /* ---------------------------------------------------------------- *
   * 2) CSS                                                            *
   * ---------------------------------------------------------------- */
  function injectCss() {
    if (document.getElementById('aym-dist-css')) return;
    var st = document.createElement('style');
    st.id = 'aym-dist-css';
    st.textContent = [
      '.aym-dbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:2px 0 10px;}',
      '.aym-dtabs{display:inline-flex;background:#F1F3F1;border:1px solid #DDE3DE;border-radius:9px;padding:2px;gap:2px;}',
      '.aym-dtab{border:0;background:transparent;padding:6px 12px;border-radius:7px;font:600 .74rem var(--font,system-ui);color:#54655C;cursor:pointer;}',
      '.aym-dtab .c{display:inline-block;min-width:18px;padding:0 5px;margin-inline-start:5px;border-radius:9px;background:#E2E7E2;font-size:.62rem;}',
      '.aym-dtab.active{background:#fff;color:#0F2E22;box-shadow:0 1px 2px rgba(0,0,0,.12);}',
      '.aym-dtab.active .c{background:#0F6B45;color:#fff;}',
      '.aym-dtools{display:flex;flex-wrap:wrap;gap:6px;align-items:center;flex:1 1 340px;min-width:0;}',
      '#aymDistBar .aym-dtools input,#aymDistBar .aym-dtools select{min-height:32px;height:32px;font-size:.72rem;padding:3px 7px;border:1px solid #D8DFD9;border-radius:7px;background:#fff;width:auto;flex:0 0 auto;}',
      '#aymDistBar .aym-dtools input[type=date]{width:136px;}',
      '#aymDistBar .aym-dtools input[type=search]{width:170px;flex:1 1 140px;max-width:240px;}',
      '.aym-dbtn{border:1px solid #D8DFD9;background:#fff;color:#26402F;border-radius:7px;padding:6px 10px;font:600 .72rem var(--font,system-ui);cursor:pointer;display:inline-flex;gap:5px;align-items:center;}',
      '.aym-dbtn:hover{background:#F4F7F4;}',
      '.aym-dbtn.pri{background:#0F6B45;border-color:#0F6B45;color:#fff;}',
      '.aym-dbtn.pri:hover{background:#0B5537;}',
      '.aym-dsum{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;}',
      '.aym-dsum span{padding:4px 9px;border-radius:999px;font-size:.68rem;font-weight:700;border:1px solid;font-family:var(--font-mono,monospace);}',
      '.aym-dsum .g{background:#FFF6E5;color:#8A5B00;border-color:#E7C97A;}',
      '.aym-dsum .p{background:#EAF6EE;color:#0B6B33;border-color:#A9D4B7;}',
      '.aym-dsum .o{background:#FDECEC;color:#B3261E;border-color:#E6A8A4;}',
      '.aym-dsum .n{background:#EEF2F7;color:#28425E;border-color:#B9C7D6;}',
      '.aym-badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:.62rem;font-weight:700;border:1px solid;}',
      '.aym-badge.ok{background:#EAF6EE;color:#0B6B33;border-color:#A9D4B7;}',
      '.aym-badge.act{background:#FFF6E5;color:#8A5B00;border-color:#E7C97A;}',
      '.aym-badge.warn{background:#FDECEC;color:#B3261E;border-color:#E6A8A4;}',
      '.aym-hint{font-size:.68rem;color:#6B7C72;margin-top:8px;line-height:1.6;}',
      '.aym-pa-tabs{display:flex;gap:4px;border-bottom:1px solid #DDE3DE;margin:2px 0 10px;overflow-x:auto;}',
      '.aym-pa-tab{border:0;background:transparent;padding:8px 12px;font:700 .75rem var(--font,system-ui);color:#5A6B60;border-bottom:3px solid transparent;cursor:pointer;white-space:nowrap;}',
      '.aym-pa-tab.active{color:#0F2E22;border-bottom-color:#0F6B45;}',
      '.aym-pa-tab .c{font-size:.62rem;color:#8A9A90;margin-inline-start:4px;}',
      '.aym-pa-toolbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px;}',
      '.aym-pa-toolbar__input{min-height:32px;font-size:.72rem;padding:3px 6px;border:1px solid #D8DFD9;border-radius:7px;}',
      '.aym-pa-toolbar__search{padding:3px 8px;min-width:130px;}',
      '.aym-pa-table__empty-cell{text-align:center;padding:16px;}',
      '.aym-pa-open-module-action{display:flex;justify-content:flex-end;margin-bottom:8px;}',
      '.aym-pa-party-pick-wrap{flex:1 1 220px;min-width:150px;}',
      '.aym-pa-topbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px;}',
      '.aym-pa-party-pick-select{width:100%;min-height:38px;}',
      '.aym-pa-party-pick-select--compact{min-height:36px;}',
      '.aym-pa-modal{max-width:760px;}',
      '.aym-pa-modal-actions{display:flex;gap:6px;justify-content:flex-end;}',
      '.aym-pa-modal-close-button{color:var(--gray-600);border-color:var(--gray-300);}',
      '.aym-pa-print-host{position:fixed;left:-10000px;top:0;width:760px;background:#fff;}',
      '.aym-pa-print-title{text-align:center;font-weight:800;font-size:1rem;margin-bottom:2px;}',
      '.aym-pa-print-subtitle{text-align:center;font-size:.72rem;color:#555;margin-bottom:10px;}',
      '.aym-pa-card{border:1px solid #E1E7E2;border-radius:10px;padding:10px 12px;margin-bottom:10px;background:#fff;}',
      '.aym-pa-card h4{margin:0 0 6px;font-size:.78rem;color:#28402F;display:flex;justify-content:space-between;align-items:center;}',
      '.aym-pa-card h4 b{font-family:var(--font-mono,monospace);font-size:.8rem;}',
      '.aym-pa-row{display:flex;justify-content:space-between;gap:10px;font-size:.72rem;padding:3px 0;border-bottom:1px dashed #EDF1ED;}',
      '.aym-pa-row:last-child{border-bottom:0;}',
      '.aym-pa-row .m{color:#6B7C72;}',
      '.aym-pa-empty{padding:16px;text-align:center;color:#7C8B82;font-size:.75rem;}',
      '.aym-pa-empty--unlinked{padding:26px;}',
      '.aym-hist{display:flex;flex-direction:column;gap:4px;font-size:.68rem;color:#5B6B61;}',
      '.aym-hist .h{display:flex;gap:8px;align-items:baseline;}',
      '.aym-hist time{font-family:var(--font-mono,monospace);color:#8A9A90;white-space:nowrap;}',
      '.aym-switch{display:flex;align-items:center;gap:8px;font-size:.74rem;font-weight:600;color:#28402F;margin:6px 0 8px;cursor:pointer;}',
      '.aym-switch input{width:18px;height:18px;min-height:18px;accent-color:#0F6B45;}',
      '.aym-entry-box{border:1.5px solid #9CC9AE;background:#F3FAF5;border-radius:8px;padding:8px 10px;margin-bottom:8px;font-size:.72rem;}',
      '.aym-entry-box .hd{font-weight:800;color:#0B6B33;margin-bottom:4px;font-size:.7rem;letter-spacing:.02em;}',
      '.aym-entry-box .r{display:flex;flex-wrap:wrap;gap:8px;align-items:center;}',
      '.aym-entry-box select{min-height:28px;font-size:.7rem;padding:1px 5px;}',
      '@media(max-width:700px){.aym-dbar{flex-direction:column;align-items:stretch}.aym-dtools{justify-content:flex-start}#aymDistBar .aym-dtools input[type=search]{flex:1 1 100%;max-width:none}}',
      '#paTabBody .aym-pa-toolbar input{width:auto;flex:0 0 auto;}',
      '#paTabBody .aym-pa-toolbar input[type=date]{width:136px;}',
      '#paTabBody .aym-pa-toolbar input[type=search]{width:170px;flex:1 1 140px;max-width:240px;}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------------------------------------------------------------- *
   * 3) migration + orphan reconcile                                   *
   * ---------------------------------------------------------------- */
  function reconcileOrphans() {
    var changed = false;
    var have = {};
    ents().forEach(function (e) { if (e && e.id) have[e.id] = 1; });
    recs().forEach(function (r) {
      if (!isDistRec(r)) return;
      var missing = !r.expenseEntryId || !have[r.expenseEntryId];
      if (missing && !r.orphaned) { r.orphaned = true; r.orphanedAt = nowISO(); changed = true; }
      else if (!missing && r.orphaned) { r.orphaned = false; delete r.orphanedAt; changed = true; }
    });
    return changed;
  }

  function migrate() {
    var changed = false;
    mods().forEach(function (m) {
      if (!m) return;
      var want = m.isLoanModule ? 'loan' : (m.kind === 'distribution' || (!m.kind && DIST_RE.test(String(m.name || ''))) ? 'distribution' : (m.kind || 'general'));
      if (m.kind !== want) { m.kind = want; changed = true; }
    });
    recs().forEach(function (r) {
      if (!isDistRec(r)) return;
      if (Number(r.penaltyPercent) !== 0) { r.penaltyPercent = 0; changed = true; }
      if (!Array.isArray(r.history)) { r.history = []; changed = true; }
      if (typeof r.amount !== 'number') { r.amount = Number(r.amount) || 0; }
      /* વિતરણમાં દંડ નથી — જૂની "દંડ" ચુકવણી પણ મૂળ રકમમાં ગણાય */
      (r.payments || []).forEach(function (pay) {
        if (pay && pay.paymentType === 'penalty') { pay.paymentType = 'auto'; pay.penaltyKey = null; pay.installmentNum = null; changed = true; }
      });
    });
    if (reconcileOrphans()) changed = true;
    if (changed) persist();
    return changed;
  }

  /* ---------------------------------------------------------------- *
   * 4) default distribution programme (P1 #7)                         *
   * ---------------------------------------------------------------- */
  function ensureDefaultModule() {
    try {
      if (localStorage.getItem(LS_SEED) === '1') return true;
      if (!isAdminRole()) return false;
      if (!Array.isArray(mods()) || !Array.isArray(cats())) return false;
      if (!mods().length && !cats().length) return false;
      localStorage.setItem(LS_SEED, '1');
      if (distModules().length) return true;
      var g = cats().find(function (c) { return c.type === 'expense' && DIST_RE.test(String(c.name || '')); });
      var r = cats().find(function (c) { return c.type === 'income' && DIST_RE.test(String(c.name || '')); });
      var made = false;
      if (!g) { g = { id: 'cat_' + uid2(), name: 'વિતરણ આપેલ', type: 'expense' }; cats().push(g); made = true; }
      if (!r) { r = { id: 'cat_' + uid2(), name: 'વિતરણ વસૂલાત', type: 'income' }; cats().push(r); made = true; }
      mods().push({
        id: 'mod_' + uid2(), name: 'વિતરણનો હિસાબ', icon: 'fa-gift',
        kind: 'distribution', givenCatId: g.id, recoveryCatId: r.id
      });
      persist();
      try { renderSidebarModules(); } catch (e) {}
      try { refreshEntryModulePanel(); } catch (e) {}
      toast('✅ વિતરણનો હિસાબ બની ગયો — સેટિંગ → હિસાબના વિભાગમાંથી બદલી શકાય');
      return true;
    } catch (e) { console.warn('[dist] seed', e); return false; }
  }
  var seedTries = 0;
  function seedTick() {
    seedTries++;
    var done = false;
    try { done = ensureDefaultModule(); } catch (e) {}
    if (!done && seedTries < 14) setTimeout(seedTick, 700);
  }

  /* ---------------------------------------------------------------- *
   * 5) distribution module screen — table, tabs, filters, export       *
   * ---------------------------------------------------------------- */
  var UI = {};
  function uiOf(mid) { if (!UI[mid]) UI[mid] = { tab: 'active', from: '', to: '', q: '' }; return UI[mid]; }

  function visibleRecs(mid) {
    var list = recs().filter(function (r) { return r && r.moduleId === mid; });
    if (!canSeeAll()) { var pid = myPid(); list = pid ? list.filter(function (r) { return r.partyId === pid; }) : []; }
    return list;
  }
  function applyFilters(list, s) {
    return list.filter(function (r) {
      var d = String(r.date || r.loanDate || '');
      if (s.from && (!d || d < s.from)) return false;
      if (s.to && (!d || d > s.to)) return false;
      if (s.q) {
        var p = getPartyX(r.partyId), hay = ((p && p.name) || '') + ' ' + (r.remarks || '');
        if (hay.toLowerCase().indexOf(String(s.q).toLowerCase()) === -1) return false;
      }
      return true;
    }).sort(function (a, b) { return String(b.date || b.loanDate || '').localeCompare(String(a.date || a.loanDate || '')); });
  }

  function selectedDistRecords(mid) {
    var s = uiOf(mid);
    return applyFilters(visibleRecs(mid), s).filter(function (r) { return s.tab === 'closed' ? isClosed(r) : !isClosed(r); });
  }
  window.aymDistPrintRows = function (mid) {
    var m = getMod(mid);
    return currentSession && isDistModule(m) ? selectedDistRecords(mid) : null;
  };
  window.aymDistPrintFilterText = function (mid) {
    if (!isDistModule(getMod(mid))) return '';
    var s = uiOf(mid), parts = [s.tab === 'closed' ? 'પૂર્ણ' : 'ચાલુ'];
    if (s.from) parts.push('થી: ' + s.from);
    if (s.to) parts.push('સુધી: ' + s.to);
    if (s.q) parts.push('શોધ: ' + s.q);
    return parts.join(' | ');
  };
  function distReportAccessKey() {
    if (!currentSession) return '';
    return JSON.stringify([currentSession.userId || '', currentSession.role, myPid(), currentSession.loggedAt || '', canSeeAll()]);
  }

  function moduleStats(mid) {
    var all = visibleRecs(mid);
    return {
      n: all.length,
      given: sumBy(all, function (r) { return r.amount; }),
      paid: sumBy(all, paidOf),
      out: sumBy(all, outOf),
      active: all.filter(function (r) { return !isClosed(r); }).length,
      closed: all.filter(isClosed).length
    };
  }

  var ORIG_THEAD = null;
  function captureOrigThead() {
    if (ORIG_THEAD) return;
    var tr = document.querySelector('#customModuleTable thead tr');
    if (tr) ORIG_THEAD = tr.innerHTML;
  }
  function cleanDistChrome() {
    var bar = document.getElementById('aymDistBar');
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
    captureOrigThead();
    var tr = document.querySelector('#customModuleTable thead tr');
    if (tr && ORIG_THEAD && tr.innerHTML !== ORIG_THEAD) tr.innerHTML = ORIG_THEAD;
    var sum = document.getElementById('customModuleSummaryLine');
    if (sum) { sum.removeAttribute('data-no-i18n'); sum.classList.remove('is-hidden'); }
    var note = document.getElementById('customModuleNote');
    if (note) note.removeAttribute('data-no-i18n');
    var feePanel = document.getElementById('nsMemberFeePanel');
    if (feePanel) feePanel.classList.add('is-hidden');
  }

  function ensureBar(view, m) {
    var bar = document.getElementById('aymDistBar');
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
    bar = document.createElement('div');
    bar.id = 'aymDistBar';
    bar.className = 'aym-dbar';
    bar.setAttribute('data-no-i18n', '');
    var s = uiOf(m.id);
    var st = moduleStats(m.id);
    bar.innerHTML =
      '<div class="aym-dtabs">' +
      '<button type="button" class="aym-dtab' + (s.tab === 'active' ? ' active' : '') + '" data-tab="active">' + T('ચાલુ') + '<span class="c">' + st.active + '</span></button>' +
      '<button type="button" class="aym-dtab' + (s.tab === 'closed' ? ' active' : '') + '" data-tab="closed">' + T('પૂર્ણ') + '<span class="c">' + st.closed + '</span></button>' +
      '</div>' +
      '<div class="aym-dtools">' +
      '<input type="date" data-f="from" value="' + esc2(s.from) + '" title="' + T('થી') + '">' +
      '<input type="date" data-f="to" value="' + esc2(s.to) + '" title="' + T('સુધી') + '">' +
      '<input type="search" data-f="q" value="' + esc2(s.q) + '" placeholder="' + T('સભ્ય શોધો') + '">' +
      '<button type="button" class="aym-dbtn" data-a="clear"><i class="fas fa-filter-circle-xmark"></i> ' + T('સાફ') + '</button>' +
      '<button type="button" class="aym-dbtn" data-a="csv"><i class="fas fa-file-excel"></i> ' + T('Excel') + '</button>' +
      '<button type="button" class="aym-dbtn" data-a="check"><i class="fas fa-stethoscope"></i> ' + T('ચેક') + '</button>' +
      '<button type="button" class="aym-dbtn pri" data-a="report"><i class="fas fa-chart-simple"></i> ' + T('રિપોર્ટ') + '</button>' +
      '</div>';
    var wrap = view.querySelector('.table-wrapper');
    if (wrap && wrap.parentNode) wrap.parentNode.insertBefore(bar, wrap);
    else view.querySelector('.card').appendChild(bar);

    bar.addEventListener('click', function (ev) {
      var tb = ev.target.closest('[data-tab]');
      if (tb) { s.tab = tb.getAttribute('data-tab'); renderDistModule(m); return; }
      var b = ev.target.closest('[data-a]');
      if (!b) return;
      var a = b.getAttribute('data-a');
      if (a === 'clear') { s.from = ''; s.to = ''; s.q = ''; renderDistModule(m); }
      if (a === 'csv') exportDistCsv(m, true);
      if (a === 'report') openDistReport(m);
      if (a === 'check') distDataCheck(m.id);
    });
    bar.addEventListener('change', function (ev) {
      var f = ev.target.getAttribute && ev.target.getAttribute('data-f');
      if (!f) return;
      s[f] = ev.target.value;
      renderDistModule(m);
    });
    bar.addEventListener('input', function (ev) {
      if (ev.target.getAttribute && ev.target.getAttribute('data-f') === 'q') {
        s.q = ev.target.value;
        clearTimeout(bar.__qT);
        bar.__qT = setTimeout(function () { renderDistModule(m, true); }, 260);
      }
    });
  }

  function renderDistModule(m, keepFocus) {
    var view = document.getElementById('viewCustomModule');
    if (!view) return;
    try { if (reconcileOrphans()) persist(); } catch (e) {}
    var active = document.activeElement, focusSel = null;
    if (keepFocus && active && active.getAttribute && active.getAttribute('data-f') === 'q') focusSel = 'q';
    var t = document.getElementById('customModuleTitle');
    if (t) t.textContent = m.name;
    var ic = document.getElementById('customModuleIcon');
    if (ic) ic.className = 'fas ' + (m.icon || 'fa-gift');
    var note = document.getElementById('customModuleNote');
    var gc = getCatX(m.givenCatId), rc = getCatX(m.recoveryCatId);
    if (note) {
      note.setAttribute('data-no-i18n', '');
      note.innerHTML = '<i class="fas fa-info-circle custom-module-note__icon"></i> ' + T('આપવાની કેટેગરી') + ': <b>' + esc2(gc ? gc.name : '—') + '</b> · ' + T('વસૂલાતની કેટેગરી') + ': <b>' + esc2(rc ? rc.name : '—') + '</b>';
    }
    var feePanel = document.getElementById('nsMemberFeePanel');
    if (feePanel) feePanel.classList.add('is-hidden');
    var addBtn = document.getElementById('addCustomModuleRecordBtn');
    if (addBtn) {
      addBtn.classList.toggle('is-hidden', !canManage());
      var lbl = addBtn.querySelector('.label');
      if (lbl && lbl.textContent.trim() !== 'ઉમેરો') lbl.textContent = 'ઉમેરો';
    }

    var s = uiOf(m.id), st = moduleStats(m.id), selected = selectedDistRecords(m.id);
    var shown = { n: selected.length, given: sumBy(selected, function(r) { return r.amount; }), paid: sumBy(selected, paidOf), out: sumBy(selected, outOf) };
    var sumEl = document.getElementById('customModuleSummaryLine');
    if (sumEl) {
      sumEl.classList.remove('is-hidden');
      sumEl.setAttribute('data-no-i18n', '');
      sumEl.innerHTML =
        '<span class="summary-item exp">' + T('કુલ આપેલ') + ': ' + money(shown.given) + '</span>' +
        '<span class="summary-item inc">' + T('કુલ વસૂલ') + ': ' + money(shown.paid) + '</span>' +
        '<span class="summary-item total-net">' + T('કુલ બાકી') + ': ' + money(shown.out) + '</span>' +
        '<span class="summary-item">' + T('રેકોર્ડ') + ': ' + shown.n + '</span>';
    }
    ensureBar(view, m);

    var table = document.getElementById('customModuleTable');
    if (table) {
      var head = table.querySelector('thead tr');
      if (head) head.innerHTML =
        '<th><i class="fas fa-user"></i> ' + T('સભ્ય') + '</th>' +
        '<th><i class="fas fa-calendar-alt"></i> ' + T('તારીખ') + '</th>' +
        '<th><i class="fas fa-rupee-sign"></i> ' + T('રકમ') + '</th>' +
        '<th><i class="fas fa-check-circle"></i> ' + T('ચૂકવેલ') + '</th>' +
        '<th><i class="fas fa-hourglass-half"></i> ' + T('બાકી') + '</th>' +
        '<th><i class="fas fa-circle-info"></i> ' + T('સ્થિતિ') + '</th>';
    }
    var tbody = document.getElementById('customModuleTableBody');
    if (!tbody) return;
    var pool = visibleRecs(m.id);
    var list = selected;
    if (!list.length) {
      var noFilter = !s.from && !s.to && !s.q;
      var anyClosed = pool.some(function (r) { return isClosed(r); });
      var msg = s.tab === 'closed'
        ? (anyClosed ? 'આ ફિલ્ટરમાં કોઈ રેકોર્ડ નથી.' : 'હજુ કોઈ પૂર્ણ થયેલો રેકોર્ડ નથી.')
        : (noFilter && anyClosed ? 'બધું વિતરણ પૂર્ણ — કોઈ બાકી રેકોર્ડ નથી.' : (pool.length ? 'આ ફિલ્ટરમાં કોઈ રેકોર્ડ નથી.' : 'હજુ કોઈ રેકોર્ડ નથી.'));
      tbody.innerHTML = '<tr class="no-data"><td colspan="6">' + (s.tab === 'closed' ? '📦 ' : '✅ ') + esc2(msg) + (canManage() ? ' “ઉમેરો” દબાવીને નવો રેકોર્ડ બનાવો.' : '') + '</td></tr>';
      return;
    }
    tbody.innerHTML = list.map(function (r) {
      var p = getPartyX(r.partyId), closed = isClosed(r);
      return `<tr class="party-group-row" data-aym-click="b3d58d65" data-aym-args="${encodeURIComponent(JSON.stringify([r.id]))}">` +
        '<td><i class="fas fa-chevron-right party-chevron"></i><strong>' + esc2(p ? p.name : '—') + '</strong>' +
        (r.orphaned ? ' <span class="aym-badge warn" title="લેજર એન્ટ્રી સાથે જોડાયેલી નથી">⚠ ' + T('ઓર્ફન') + '</span>' : '') + '</td>' +
        '<td>' + fdate(r.date || r.loanDate) + '</td>' +
        '<td class="amount-expense">' + money(r.amount) + '</td>' +
        '<td class="amount-income">' + money(paidOf(r)) + '</td>' +
        '<td class="module-record-outstanding ' + (closed ? 'module-record-outstanding--closed' : 'module-record-outstanding--due') + '">' + money(outOf(r)) + '</td>' +
        '<td><span class="aym-badge ' + (closed ? 'ok' : 'act') + '">' + (closed ? '✓ ' + T('પૂર્ણ') : T('ચાલુ')) + '</span></td>' +
        '</tr>';
    }).join('');
    if (focusSel === 'q') {
      var q = document.querySelector('#aymDistBar [data-f="q"]');
      if (q) { q.focus(); var v = q.value; q.value = ''; q.value = v; }
    }
  }

  function csvCell(v) {
    return LedgerFeatures.reports.csvCell(v);
  }
  function downloadCsv(filename, rows) {
    try {
      var text = '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
      var blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename.replace(/[\\/:*?"<>|]/g, '_') + '.csv';
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      toast('📥 ' + a.download + ' ડાઉનલોડ થયું');
    } catch (e) { toast('⚠️ એક્સપોર્ટ થઈ શક્યો નહીં'); }
  }

  function exportDistCsv(m, currentTabOnly) {
    var pool = visibleRecs(m.id);
    var list = currentTabOnly ? selectedDistRecords(m.id) : pool.slice();
    var rows = [['કાર્યક્રમ', 'સભ્ય', 'મોબાઇલ', 'તારીખ', 'રકમ', 'ચૂકવેલ', 'બાકી', 'સ્થિતિ', 'નોંધ']];
    list.forEach(function (r) {
      var p = getPartyX(r.partyId);
      rows.push([m.name, p ? p.name : '', p && p.mobile || '', r.date || r.loanDate || '', Number(r.amount || 0).toFixed(2), Number(paidOf(r)).toFixed(2), Number(outOf(r)).toFixed(2), isClosed(r) ? 'પૂર્ણ' : 'ચાલુ', r.remarks || '']);
    });
    var tot = { a: 0, p: 0, o: 0 };
    list.forEach(function (r) { tot.a += Number(r.amount || 0); tot.p += paidOf(r); tot.o += outOf(r); });
    rows.push([]);
    rows.push(['કુલ', '', '', '', tot.a.toFixed(2), tot.p.toFixed(2), tot.o.toFixed(2), '', '']);
    downloadCsv('વિતરણ_' + m.name + '_' + today(), rows);
  }

  function openDistReport(m) {
    if (!currentSession) return;
    var all = selectedDistRecords(m.id);
    var by = Object.create(null);
    all.forEach(function (r) {
      var k = r.partyId || '—';
      if (!by[k]) by[k] = { pid: k, n: 0, given: 0, paid: 0, out: 0 };
      by[k].n++; by[k].given += Number(r.amount || 0); by[k].paid += paidOf(r); by[k].out += outOf(r);
    });
    var rows = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.out - a.out; });
    var tot = { n: rows.length, given: sumBy(rows, function (x) { return x.given; }), paid: sumBy(rows, function (x) { return x.paid; }), out: sumBy(rows, function (x) { return x.out; }) };
    var body = rows.map(function (x) {
      var p = getPartyX(x.pid);
      return '<tr><td><strong>' + esc2(p ? p.name : '—') + '</strong></td><td class="aym-dist-report-count-cell">' + x.n + '</td>' +
        '<td class="aym-dist-report-number-cell">' + money(x.given) + '</td><td class="aym-dist-report-number-cell aym-dist-report-paid-cell">' + money(x.paid) + '</td>' +
        '<td class="aym-dist-report-number-cell aym-dist-report-outstanding-cell">' + money(x.out) + '</td></tr>';
    }).join('');
    var summary = document.createElement('div');
    summary.className = 'aym-dsum';
    summary.setAttribute('data-no-i18n', '');
    summary.innerHTML = '<span class="g">' + T('કુલ આપેલ') + ': ' + money(tot.given) + '</span><span class="p">' + T('કુલ વસૂલ') + ': ' + money(tot.paid) + '</span><span class="o">' + T('કુલ બાકી') + ': ' + money(tot.out) + '</span><span class="n">' + T('સભ્ય') + ': ' + tot.n + '</span>';
    var wrap = document.createElement('div');
    wrap.setAttribute('data-no-i18n', '');
    wrap.innerHTML = '<div class="table-wrapper aym-dist-report-table-wrap"><table class="pa-table aym-dist-report-table"><thead><tr>' +
      '<th scope="col">' + T('સભ્ય') + '</th><th scope="col">' + T('રેકોર્ડ') + '</th><th scope="col" class="aym-dist-report-number-heading">' + T('કુલ આપેલ') + '</th><th scope="col" class="aym-dist-report-number-heading">' + T('કુલ વસૂલ') + '</th><th scope="col" class="aym-dist-report-number-heading">' + T('કુલ બાકી') + '</th></tr></thead><tbody>' +
      (body || '<tr><td colspan="5" class="aym-dist-report-empty">કોઈ રેકોર્ડ નથી.</td></tr>') + '</tbody></table></div>';

    var modal = document.getElementById('aymDistReportModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'aymDistReportModal';
      modal.className = 'modal-overlay is-hidden';
      modal.innerHTML = '<div class="modal aym-dist-report-modal"><button class="modal-close" data-x="1"><i class="fas fa-times"></i></button>' +
        '<h3 data-no-i18n><i class="fas fa-chart-simple"></i> <span id="aymDistReportTitle"></span></h3>' +
        '<div id="aymDistReportBody"></div>' +
        '<div class="modal-actions aym-dist-report-actions">' +
        '<button class="btn" data-a="csv"><i class="fas fa-file-excel"></i> Excel</button>' +
        '<button class="btn" data-a="print"><i class="fas fa-print"></i> પ્રિન્ટ</button>' +
        '<button class="btn btn-ghost aym-dist-report-close" data-x="1"><i class="fas fa-times"></i> બંધ કરો</button></div></div>';
      document.body.appendChild(modal);
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal || ev.target.closest('[data-x]')) { modal.classList.add('is-hidden'); return; }
        var b = ev.target.closest('[data-a]');
        if (!b) return;
        var a = b.getAttribute('data-a');
        if (!currentSession || modal.__session !== currentSession || modal.__accessKey !== distReportAccessKey()) { modal.classList.add('is-hidden'); return; }
        if (a === 'print') {
          var conf = { title: modal.__title || 'વિતરણનો રિપોર્ટ', subtitle: modal.__sub || '', sources: [modal.querySelector('#aymDistReportBody')], officialForm: false };
          try { window.LedgerPrintCore ? window.LedgerPrintCore.runPrint(conf) : window.print(); } catch (e) { window.print(); }
        }
        if (a === 'csv' && modal.__csv) modal.__csv();
      });
    }
    document.getElementById('aymDistReportTitle').textContent = m.name + ' — ' + T('રિપોર્ટ');
    var bodyEl = document.getElementById('aymDistReportBody');
    bodyEl.innerHTML = '';
    bodyEl.appendChild(summary);
    bodyEl.appendChild(wrap);
    modal.__session = currentSession; modal.__accessKey = distReportAccessKey();
    modal.__title = m.name + ' — વિતરણ રિપોર્ટ';
    modal.__sub = T('તારીખ') + ': ' + fdate(today()) + ' | ' + window.aymDistPrintFilterText(m.id);
    modal.__csv = function () {
      var out = [['સભ્ય', 'રેકોર્ડ', 'કુલ આપેલ', 'કુલ વસૂલ', 'કુલ બાકી']];
      rows.forEach(function (x) { var p = getPartyX(x.pid); out.push([p ? p.name : '—', x.n, x.given.toFixed(2), x.paid.toFixed(2), x.out.toFixed(2)]); });
      out.push([]); out.push(['કુલ', tot.n, tot.given.toFixed(2), tot.paid.toFixed(2), tot.out.toFixed(2)]);
      downloadCsv('વિતરણ_રિપોર્ટ_' + m.name + '_' + today(), out);
    };
    modal.classList.remove('is-hidden');
  }

  /* ---------------------------------------------------------------- *
   * 6) record form (create / edit) — no loan language, no penalty      *
   * ---------------------------------------------------------------- */
  function setFieldLabel(inputId, text) {
    var el = document.getElementById(inputId);
    if (!el) return;
    var g = el.closest('.form-group');
    if (!g) return;
    var lab = g.querySelector('label');
    if (!lab) return;
    var icon = lab.querySelector('i');
    lab.innerHTML = '';
    if (icon) { lab.appendChild(icon); lab.appendChild(document.createTextNode(' ' + text)); }
    else lab.textContent = text;
  }

  function splitLoanFields() {
    var toggle = document.getElementById('aymDistInstToggle');
    var wrap = document.getElementById('aymDistLoanFields');
    if (toggle && wrap) return { toggle: toggle, wrap: wrap };
    var amount = document.getElementById('moduleAmount');
    var remarks = document.getElementById('moduleRemarks');
    if (!amount || !remarks) return null;
    var amountGroup = amount.closest('.form-group');
    var remarksGroup = remarks.closest('.form-group');
    if (!amountGroup || !remarksGroup) return null;
    wrap = document.createElement('div');
    wrap.id = 'aymDistLoanFields';
    wrap.classList.add('is-hidden');
    var node = amountGroup.nextElementSibling, moving = [];
    while (node && node !== remarksGroup) { moving.push(node); node = node.nextElementSibling; }
    var lab = document.createElement('label');
    lab.className = 'aym-switch';
    lab.id = 'aymDistInstToggleWrap';
    lab.innerHTML = '<input type="checkbox" id="aymDistInstToggle"> <span></span>';
    remarksGroup.parentNode.insertBefore(lab, remarksGroup);
    remarksGroup.parentNode.insertBefore(wrap, remarksGroup);
    moving.forEach(function (el) { wrap.appendChild(el); });
    toggle = document.getElementById('aymDistInstToggle');
    toggle.addEventListener('change', function () {
      wrap.classList.toggle('is-hidden', !toggle.checked);
      if (toggle.checked) { try { recalcModuleInstallment(); } catch (e) {} }
    });
    /* the loan-only explanation + penalty never apply to distribution */
    var penGroup = document.getElementById('modulePenalty') ? document.getElementById('modulePenalty').closest('.form-group') : null;
    if (penGroup) penGroup.classList.add('is-hidden');
    var installmentHelp = wrap.querySelector('.module-installment-help');
    if (installmentHelp) installmentHelp.classList.add('is-hidden');
    return { toggle: toggle, wrap: wrap };
  }

  function p2pad(n) { return (n < 10 ? '0' : '') + n; }
  function distInstOn() {
    var t = document.getElementById('aymDistInstToggle');
    return !!(t && t.checked);
  }
  function distInstDates(startDate, total) {
    var out = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(startDate || '')) || !(total > 0)) return out;
    var f = '';
    try { f = (getInstallmentDates(startDate, total) || {}).first || ''; } catch (e) { f = ''; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return out;
    var y = Number(f.slice(0, 4)), mo = Number(f.slice(5, 7)) - 1, d = Number(f.slice(8, 10));
    for (var i = 0; i < total; i++) {
      var dt = new Date(y, mo + i, d);
      out.push(dt.getFullYear() + '-' + p2pad(dt.getMonth() + 1) + '-' + p2pad(dt.getDate()));
    }
    return out;
  }
  function distFormNote() {
    var remarks = document.getElementById('moduleRemarks');
    if (!remarks) return null;
    var g = remarks.closest('.form-group');
    if (!g || !g.parentNode) return null;
    var el = document.getElementById('aymDistFormNote');
    if (!el) {
      el = document.createElement('div');
      el.id = 'aymDistFormNote';
      el.className = 'module-distribution-form-note';
      el.setAttribute('data-no-i18n', '');
      g.parentNode.insertBefore(el, g);
    }
    return el;
  }
  function distFormSchedule(show) {
    var remarks = document.getElementById('moduleRemarks');
    if (!remarks) return;
    var g = remarks.closest('.form-group');
    if (!g || !g.parentNode) return;
    var box = document.getElementById('aymDistFormSchedule');
    if (!box) {
      box = document.createElement('div');
      box.id = 'aymDistFormSchedule';
      box.className = 'module-distribution-form-schedule is-hidden';
      box.setAttribute('data-no-i18n', '');
      g.parentNode.insertBefore(box, g);
    }
    if (!show) { box.innerHTML = ''; box.classList.add('is-hidden'); return; }
    box.classList.remove('is-hidden');
    var total = Number((document.getElementById('moduleTotalInst') || {}).value) || 0;
    var per = parseFloat((document.getElementById('moduleInstAmount') || {}).value) || 0;
    var last = parseFloat((document.getElementById('moduleLastAmount') || {}).value) || 0;
    var date = (document.getElementById('moduleDate') || {}).value || '';
    var dates = distInstDates(date, total);
    if (!dates.length) { box.innerHTML = '<div class="module-distribution-form-schedule__empty">તારીખ અને હપ્તાની સંખ્યા ભરો — પત્રક અહીં દેખાશે.</div>'; return; }
    var rows = dates.map(function (d, i) {
      var amt = (i === dates.length - 1) ? (last > 0 ? last : Math.max(0, per)) : per;
      return '<tr><td class="module-distribution-form-schedule__cell">' + (i + 1) + '</td><td class="module-distribution-form-schedule__cell">' + fdate(d) + '</td><td class="module-distribution-form-schedule__cell module-distribution-form-schedule__cell--amount">' + money(amt) + '</td></tr>';
    }).join('');
    box.innerHTML = '<div class="module-distribution-form-schedule__panel">' +
      '<div class="module-distribution-form-schedule__heading">હપ્તા પત્રક <span class="module-distribution-form-schedule__count">(' + dates.length + ' હપ્તા)</span></div>' +
      '<div class="module-distribution-form-schedule__scroll"><table class="module-distribution-form-schedule__table"><thead><tr class="module-distribution-form-schedule__header-row"><th scope="col" class="module-distribution-form-schedule__header-cell">#</th><th scope="col" class="module-distribution-form-schedule__header-cell">તારીખ</th><th scope="col" class="module-distribution-form-schedule__header-cell module-distribution-form-schedule__header-cell--amount">રકમ</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }
  function distApplyFormLang(m, inst) {
    var titleEl = document.getElementById('moduleFormTitle');
    var editing = (document.getElementById('moduleEditId') || {}).value;
    if (titleEl) titleEl.textContent = m.name + ' — ' + (editing ? T('સંપાદિત કરો') : (inst ? 'હપ્તાવાળું વિતરણ' : 'એકસાથે વિતરણ'));
    setFieldLabel('moduleDate', (inst ? 'પહેલી હપ્તાની તારીખ' : 'વિતરણની તારીખ') + ' *');
    setFieldLabel('modulePartyInput', T('સભ્ય') + ' *');
    setFieldLabel('moduleAmount', (inst ? 'કુલ રકમ' : 'રકમ (આખી)') + ' *');
    setFieldLabel('moduleTotalInst', 'કુલ હપ્તા *');
    setFieldLabel('moduleInstAmount', 'હપ્તાની રકમ *');
    setFieldLabel('moduleInstStart', 'પહેલી ચૂકવણી તારીખ');
    setFieldLabel('moduleInstEnd', 'છેલ્લી ચૂકવણી તારીખ');
    setFieldLabel('moduleLastAmount', 'છેલ્લો હપ્તો (આપોઆપ)');
    setFieldLabel('moduleRemarks', T('નોંધ (વૈકલ્પિક)'));
    var note = distFormNote();
    if (note) {
      note.classList.toggle('module-distribution-form-note--installments', !!inst);
      note.classList.toggle('module-distribution-form-note--lump-sum', !inst);
      if (inst) {
        note.innerHTML = '<b>🎯 હપ્તાવાળું વિતરણ</b> — નીચેના પત્રક મુજબ હપ્તા ગણાશે. હપ્તો મોડો થાય તો પણ <b>દંડ લાગશે નહીં</b>, ફક્ત “બાકી” દેખાશે. (લોન વિભાગમાં જ દંડ રહેશે.)';
      } else {
        note.innerHTML = '<b>⚡ આખી રકમ એક જ વારમાં</b> આપવાની — હપ્તા, તારીખ કે દંડની કોઈ ગણતરી નહીં. લેજરમાં <b>એક જ જાવક એન્ટ્રી</b> બનશે.';
      }
    }
    distFormSchedule(inst);
    var save = document.querySelector('#moduleFormModal .modal-actions .btn');
    if (save) save.innerHTML = '<i class="fas fa-save"></i> ' + (inst ? 'હપ્તાવાળું વિતરણ સેવ કરો' : 'એકસાથે વિતરણ સેવ કરો');
    var pen = document.getElementById('modulePenalty');
    if (pen) pen.value = '0';
    var gc = getCatX(m.givenCatId);
    var catNote = document.getElementById('moduleFormCatNote');
    if (catNote) {
      catNote.setAttribute('data-no-i18n', '');
      catNote.innerHTML = '<i class="fas fa-info-circle module-form-category-note__icon"></i> ' + T('આપવાની કેટેગરી') + ': <b class="module-form-category-note__category--expense">' + esc2(gc ? gc.name : '—') + '</b> — સેવ કરતાં જાવક એન્ટ્રી આપોઆપ બનશે.';
    }
  }
  function distEntryCandidates(m) {
    var out = [];
    var gc = m.givenCatId, rc = m.recoveryCatId;
    ents().forEach(function (e) {
      if (!e || !e.id) return;
      if (e.categoryId !== gc && (!rc || e.categoryId !== rc)) return;
      out.push(e);
    });
    out.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    return out;
  }
  function distFillFrom(entryId) {
    var hid = document.getElementById('moduleFormLinkEntry');
    var note = document.getElementById('aymDistFillNote');
    if (!entryId) {
      if (hid) hid.value = '';
      if (note) note.innerHTML = '';
      return;
    }
    var e = ents().find(function (x) { return x.id === entryId; });
    if (!e) return;
    var p = getPartyX(e.partyId);
    var pi = document.getElementById('modulePartyInput');
    if (pi) pi.value = p ? p.name : '';
    var am = document.getElementById('moduleAmount');
    if (am) am.value = String(Number(e.amount) || '');
    var dt = document.getElementById('moduleDate');
    if (dt && /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || ''))) dt.value = e.date;
    var rm = document.getElementById('moduleRemarks');
    if (rm) {
      var txt = String(e.remarks || '');
      ['🎁', '🏦', '💰', '📦'].forEach(function (em) { if (txt.indexOf(em) === 0) txt = txt.slice(em.length).trim(); });
      var cn = (getCatX(e.categoryId) || {}).name || '';
      if (cn && txt.indexOf(cn) === 0) txt = txt.slice(cn.length).replace(/^\s*[—-]\s*/, '').trim();
      rm.value = txt;
    }
    var mm = getMod((document.getElementById('moduleFormModuleId') || {}).value);
    var isGiven = !(mm && mm.recoveryCatId && e.categoryId === mm.recoveryCatId);
    var linkable = !e.linkedRecordId && isGiven;
    if (hid) hid.value = linkable ? e.id : '';
    if (note) {
      if (!isGiven) {
        note.innerHTML = '<span class="module-distribution-fill-note__status--warning"><i class="fas fa-left-long"></i> આ <b>વસૂલાતની</b> એન્ટ્રી છે — વિગત ભરાઈ ગઈ, પણ નવો રેકોર્ડ બનાવવા “આપેલી” એન્ટ્રી પસંદ કરો.</span>';
      } else if (linkable) {
        note.innerHTML = '<span class="module-distribution-fill-note__status--success"><i class="fas fa-link"></i> <b>બાકી એન્ટ્રી</b> પરથી ભર્યું — સેવ કરતાં નવી એન્ટ્રી નહીં બને; <b>એ જ એન્ટ્રી રેકોર્ડ સાથે જોડાશે</b> (બમણી ગણતરી નહીં).</span>';
      } else {
        note.innerHTML = '<span class="module-distribution-fill-note__status--warning"><i class="fas fa-circle-check"></i> આ એન્ટ્રીનો રેકોર્ડ <b>પહેલેથી બની ગયો છે</b> — સેવ કરશો તો બીજો બનશે. ' +
          `<button type="button" class="aym-dbtn module-distribution-fill-note__record-link" data-aym-click="718957a9" data-aym-args="${encodeURIComponent(JSON.stringify([e.linkedRecordId]))}"><i class="fas fa-up-right-from-square"></i> જૂનો રેકોર્ડ ખોલો</button></span>`;
      }
    }
    try { recalcModuleInstallment(); } catch (err) {}
    if (mm && isDistModule(mm)) distApplyFormLang(mm, distInstOn());
  }
  function distFillUi(m, isEdit) {
    var modal = document.getElementById('moduleFormModal');
    if (!modal || !m) return;
    if (m.isLoanModule) {
      var lTitle = document.getElementById('moduleFormTitle');
      if (lTitle) lTitle.textContent = m.name + ' — ' + (isEdit ? 'સંપાદિત કરો' : 'નવો રેકોર્ડ');
    }
    var dateEl = document.getElementById('moduleDate');
    var dg = dateEl ? dateEl.closest('.form-group') : null;
    if (!dg || !dg.parentNode) return;
    var hid = document.getElementById('moduleFormLinkEntry');
    if (!hid) {
      hid = document.createElement('input');
      hid.type = 'hidden';
      hid.id = 'moduleFormLinkEntry';
      hid.value = '';
      dg.parentNode.insertBefore(hid, dg);
    }
    var box = document.getElementById('aymDistFillWrap');
    if (!box) {
      box = document.createElement('div');
      box.id = 'aymDistFillWrap';
      box.className = 'module-distribution-fill-wrap is-hidden';
      box.setAttribute('data-no-i18n', '');
      dg.parentNode.insertBefore(box, dg);
      box.addEventListener('change', function (ev) {
        if (ev.target && ev.target.id === 'aymDistFillPick') { try { distFillFrom(ev.target.value); } catch (e) {} }
      });
      box.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-fillclear]');
        if (!b) return;
        var sel = document.getElementById('aymDistFillPick');
        if (sel) sel.value = '';
        distFillFrom('');
        var pi = document.getElementById('modulePartyInput'); if (pi) pi.value = '';
        var am = document.getElementById('moduleAmount'); if (am) am.value = '';
        var dt = document.getElementById('moduleDate'); if (dt) dt.value = today();
        var rm = document.getElementById('moduleRemarks'); if (rm) rm.value = '';
        var mm = getMod((document.getElementById('moduleFormModuleId') || {}).value);
        if (mm && isDistModule(mm)) distApplyFormLang(mm, distInstOn());
        else distFillHide();
      });
    }
    if (isEdit) { box.classList.add('is-hidden'); if (hid) hid.value = ''; return; }
    box.classList.remove('is-hidden');
    var list = distEntryCandidates(m);
    var opts = '<option value="">— લેજરની એન્ટ્રી પરથી ભરો —</option>' + list.slice(0, 40).map(function (e) {
      var p = getPartyX(e.partyId);
      var tag = e.linkedRecordId ? ' · ✓ જોડાયેલી' : ' · બાકી';
      if (m.recoveryCatId && e.categoryId === m.recoveryCatId) tag += ' · વસૂલાત';
      return '<option value="' + esc2(e.id) + '">' + esc2((p ? p.name : '—') + ' · ' + fdate(e.date) + ' · ' + money(e.amount)) + tag + '</option>';
    }).join('');
    box.innerHTML = '<div class="module-distribution-fill-controls">' +
      '<select id="aymDistFillPick" class="module-distribution-fill-picker">' + opts + '</select>' +
      '<button type="button" class="btn btn-sm module-distribution-fill-clear-button" data-fillclear title="ખાલી કરો"><i class="fas fa-eraser"></i></button></div>' +
      '<div id="aymDistFillNote" class="module-distribution-fill-note"></div>';
    var sel = document.getElementById('aymDistFillPick');
    var note = document.getElementById('aymDistFillNote');
    var catName = (getCatX(m.givenCatId) || {}).name || '';
    var given = list.filter(function (e) { return !(m.recoveryCatId && e.categoryId === m.recoveryCatId); });
    var pick = null;
    given.forEach(function (e) { if (!pick && !e.linkedRecordId) pick = e; });
    if (!pick) pick = given[0] || null;
    if (!pick) list.forEach(function (e) { if (!pick && !e.linkedRecordId) pick = e; });
    if (!pick) pick = list[0] || null;
    if (pick) {
      if (sel) sel.value = pick.id;
      distFillFrom(pick.id);
    } else {
      if (sel) sel.value = '';
      if (note) {
        note.innerHTML = m.givenCatId
          ? '<span class="module-distribution-fill-note__warning"><i class="fas fa-circle-info"></i> લેજરમાં <b>' + esc2(catName || '—') + '</b> કેટેગરીની કોઈ એન્ટ્રી નથી — વિગત જાતે ભરો અથવા પહેલાં એન્ટ્રી કરો.</span>'
          : '<span class="module-distribution-fill-note__warning"><i class="fas fa-triangle-exclamation"></i> આ વિભાગ સાથે <b>આપવાની કેટેગરી જોડાયેલી નથી</b> — સેટિંગ → વિભાગોમાં જોડો. <button type="button" class="aym-dbtn module-distribution-fill-note__settings-link" data-aym-click="161e5cc3"><i class="fas fa-sliders"></i> સેટિંગ ખોલો</button></span>';
      }
    }
  }

  function distFillHide() {
    var box = document.getElementById('aymDistFillWrap');
    if (box) box.classList.add('is-hidden');
    var hid = document.getElementById('moduleFormLinkEntry');
    if (hid) hid.value = '';
  }
  function loanFillAfterSave(m, before) {
    var hid = document.getElementById('moduleFormLinkEntry');
    var linkId = hid ? hid.value : '';
    if (hid) hid.value = '';
    if (!linkId) return;
    var e = ents().find(function (x) { return x.id === linkId; });
    if (!e || e.linkedRecordId) return;
    var rec = null;
    recs().forEach(function (x) { if (x && x.moduleId === m.id && !before[x.id]) rec = x; });
    if (!rec) return;
    if (rec.expenseEntryId && rec.expenseEntryId !== e.id) {
      var old = ents().find(function (x) { return x.id === rec.expenseEntryId; });
      if (old && old.linkedRecordId === rec.id) {
        entries = ents().filter(function (x) { return x.id !== old.id; });
      }
    }
    e.linkedRecordId = rec.id;
    e.linkedType = 'module_given';
    e.linkedModuleId = m.id;
    e.amount = Number(rec.amount) || Number(e.amount) || 0;
    e.date = rec.date || e.date;
    e.partyId = rec.partyId || e.partyId;
    e.categoryId = m.givenCatId;
    e.type = 'expense';
    rec.expenseEntryId = e.id;
    rec.orphaned = false;
    persist();
    try { refreshEntryViews(); } catch (err) {}
    try { if (currentModuleId === m.id) renderCustomModuleTable(); } catch (err) {}
    toast('✅ બાકી એન્ટ્રી લોન રેકોર્ડ સાથે જોડાઈ');
  }

  function distFormChrome(m) {
    var parts = splitLoanFields();
    var totalEl = document.getElementById('moduleTotalInst');
    var hasInst = parts ? Number(totalEl && totalEl.value) > 0 : false;
    if (parts) {
      parts.toggle.checked = hasInst;
      parts.wrap.classList.toggle('is-hidden', !hasInst);
      var span = parts.toggle.parentNode ? parts.toggle.parentNode.querySelector('span') : null;
      if (span) span.textContent = hasInst ? 'હપ્તાવાળું વિતરણ ચાલુ છે' : 'હપ્તામાં આપવાનું છે?';
      if (!parts.toggle.__aymP2) {
        parts.toggle.__aymP2 = 1;
        parts.toggle.addEventListener('change', function () {
          var span2 = parts.toggle.parentNode ? parts.toggle.parentNode.querySelector('span') : null;
          if (span2) span2.textContent = parts.toggle.checked ? 'હપ્તાવાળું વિતરણ ચાલુ છે' : 'હપ્તામાં આપવાનું છે?';
          var mm = getMod((document.getElementById('moduleFormModuleId') || {}).value);
          if (mm) distApplyFormLang(mm, parts.toggle.checked);
        });
      }
      ['moduleAmount', 'moduleTotalInst', 'moduleInstAmount', 'moduleDate'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el && !el.__aymP2) {
          el.__aymP2 = 1;
          el.addEventListener('input', function () {
            if (!distInstOn()) return;
            var mm = getMod((document.getElementById('moduleFormModuleId') || {}).value);
            if (mm) { setTimeout(function () { distFormSchedule(true); }, 60); }
          });
        }
      });
    }
    distApplyFormLang(m, hasInst);
    try { distFillUi(m, !!(document.getElementById('moduleEditId') || {}).value); } catch (e) { console.warn('[dist] fill', e); }
  }

  function saveDistRecord() {
    if (!canManage()) return toast('🔒 વિતરણ રેકોર્ડ બદલવાની પરવાનગી નથી');
    var moduleId = document.getElementById('moduleFormModuleId').value;
    var m = getMod(moduleId);
    if (!m || !isDistModule(m)) return toast('⚠️ વિભાગ મળ્યો નથી');
    var editId = document.getElementById('moduleEditId').value;
    var date = document.getElementById('moduleDate').value;
    var partyVal = (document.getElementById('modulePartyInput').value || '').trim();
    var amt = parseFloat(document.getElementById('moduleAmount').value);
    var remarks = (document.getElementById('moduleRemarks').value || '').trim();
    var toggle = document.getElementById('aymDistInstToggle');
    var instMode = !!(toggle && toggle.checked);
    var totalInst = instMode ? Number(document.getElementById('moduleTotalInst').value) : 0;
    var instAmt = instMode ? (parseFloat(document.getElementById('moduleInstAmount').value) || 0) : 0;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return toast('⚠️ તારીખ પસંદ કરો');
    if (!partyVal) return toast('⚠️ સભ્ય જરૂરી');
    if (!amt || amt <= 0) return toast('⚠️ રકમ જરૂરી');
    if (instMode && (!Number.isInteger(totalInst) || totalInst < 1 || instAmt <= 0)) return toast('⚠️ હપ્તાની સંખ્યા અને રકમ તપાસો');
    if (instMode && instAmt * totalInst < amt - 0.005) return toast('⚠️ હપ્તાની કુલ રકમ વિતરણની રકમ કરતાં ઓછી છે');
    var partyId = '';
    try { var p0 = findParty(partyVal); partyId = p0 ? p0.id : ''; } catch (e) {}
    if (!partyId) {
      var np = { id: uid2(), name: partyVal, mobile: '' };
      partiesArr().push(np);
      partyId = np.id;
      persist();
      try { populatePartyList(); } catch (e) {}
    }
    var dates = instMode ? (function () { try { return getInstallmentDates(date, totalInst); } catch (e) { return { first: '', last: '' }; } })() : { first: '', last: '' };
    var lastAmt = instMode ? Math.max(0, Math.round((amt - (totalInst - 1) * instAmt) * 100) / 100) : 0;
    var gc = getCatX(m.givenCatId);
    var expRemarks = '🎁 ' + (gc ? gc.name : m.name) + (remarks ? ' — ' + remarks : '');

    if (editId) {
      var r = recs().find(function (x) { return x.id === editId; });
      if (!r) return;
      var alreadyPaid = paidOf(r);
      if (amt < alreadyPaid - 0.005) return toast('⚠️ રકમ ચૂકવેલી રકમ કરતાં ઓછી છે');
      r.date = date; r.loanDate = date; r.partyId = partyId; r.amount = amt; r.remarks = remarks;
      r.totalInstallments = totalInst; r.installmentAmount = instAmt;
      r.instStartDate = dates.first; r.instEndDate = dates.last;
      r.lastInstallmentAmount = lastAmt; r.penaltyPercent = 0;
      if (r.expenseEntryId) {
        var ee = ents().find(function (e) { return e.id === r.expenseEntryId; });
        if (ee) { ee.date = date; ee.partyId = partyId; ee.amount = amt; ee.categoryId = m.givenCatId; ee.type = 'expense'; ee.remarks = expRemarks; }
      }
      pushHistory(r, 'edit', 'રકમ ₹' + num(amt));
      toast('✅ અપડેટ થયું');
    } else {
      var dupR = recs().find(function (x) {
        return x && x.moduleId === moduleId && x.partyId === partyId &&
          String(x.date || x.loanDate) === String(date) && Math.abs((Number(x.amount) || 0) - amt) < 0.005;
      });
      if (dupR && confirm('આ જ સભ્ય, તારીખ અને રકમ (' + money(amt) + ') નો રેકોર્ડ પહેલેથી છે.\n\nOK = જૂનો રેકોર્ડ ખોલો\nCancel = તેમ છતાં નવો બનાવો')) {
        try { closeModuleForm(); } catch (e) {}
        try { openDistDetail(dupR); } catch (e) {}
        return;
      }
      var recId = uid2();
      var linkEl = document.getElementById('moduleFormLinkEntry');
      var linkId = linkEl ? linkEl.value : '';
      var linkE = linkId ? ents().find(function (x) { return x.id === linkId; }) : null;
      var entryId;
      if (linkE && !linkE.linkedRecordId) {
        /* લેજરની બાકી એન્ટ્રી પરથી — નવી એન્ટ્રી નહીં, એ જ એન્ટ્રી જોડાય */
        entryId = linkE.id;
        linkE.date = date; linkE.partyId = partyId; linkE.amount = amt; linkE.categoryId = m.givenCatId;
        linkE.type = 'expense'; linkE.remarks = expRemarks;
        linkE.linkedRecordId = recId; linkE.linkedType = 'module_given'; linkE.linkedModuleId = moduleId;
      } else {
        linkE = null;
        entryId = uid2();
        ents().push({
          id: entryId, date: date, partyId: partyId, type: 'expense', categoryId: m.givenCatId,
          amount: amt, accountType: 'cash', paymentMode: 'Cash', voucherNo: '', remarks: expRemarks,
          linkedRecordId: recId, linkedType: 'module_given', linkedModuleId: moduleId
        });
      }
      var rec = {
        id: recId, moduleId: moduleId, partyId: partyId, date: date, amount: amt, remarks: remarks,
        payments: [], expenseEntryId: entryId, fileChargeEntryId: null,
        loanDate: date, fileCharge: 0,
        totalInstallments: totalInst, installmentAmount: instAmt,
        instStartDate: dates.first, instEndDate: dates.last, lastInstallmentAmount: lastAmt,
        penaltyPercent: 0, kind: 'distribution', history: [], orphaned: false
      };
      pushHistory(rec, 'create', '₹' + num(amt) + (remarks ? ' · ' + remarks : '') + (linkE ? ' · લેજર એન્ટ્રી જોડાઈ' : ''));
      recs().push(rec);
      if (linkEl) linkEl.value = '';
      toast(linkE ? '✅ રેકોર્ડ બન્યો અને બાકી એન્ટ્રી જોડાઈ' : '✅ રેકોર્ડ ઉમેરાયો');
    }
    persist();
    try { closeModuleForm(); } catch (e) {}
    try { if (currentModuleId === moduleId) renderDistModule(m); } catch (e) {}
    try { refreshEntryViews(); } catch (e) {}
    try { if (isPartyRole()) updatePartyDashboard(); } catch (e) {}
    try { if (typeof updateUserBadge === 'function') updateUserBadge(); } catch (e) {}
  }

  /* ---------------------------------------------------------------- *
   * 7) payment (recovery)                                             *
   * ---------------------------------------------------------------- */
  function openDistPay(r) {
    var m = getMod(r.moduleId);
    if (!m) return;
    if (!canCollect()) return toast('🔒 વિતરણની ચુકવણી જમા કરવાની પરવાનગી નથી');
    var out = outOf(r);
    if (out <= 0.005) return toast('✅ પહેલેથી પૂર્ણ છે');
    document.getElementById('modulePayRecordId').value = r.id;
    document.getElementById('modulePayDate').value = today();
    document.getElementById('modulePayAmount').value = '';
    document.getElementById('modulePayMode').value = 'Cash';
    document.getElementById('modulePayRemarks').value = '';
    var target = document.getElementById('modulePayTarget');
    target.innerHTML = '<option value="auto">' + T('સામાન્ય ચુકવણી') + '</option>';
    target.value = 'auto';
    var info = document.getElementById('modulePayTargetInfo');
    if (info) info.textContent = '';
    var p = getPartyX(r.partyId);
    var box = document.getElementById('modulePayInfo');
    box.setAttribute('data-no-i18n', '');
    box.innerHTML = '<div class="module-pay-info__party">' + esc2(p ? p.name : '—') + '</div>' +
      '<div class="module-pay-info__summary">' +
      '<span>' + T('રકમ') + ': ' + money(r.amount) + '</span>' +
      '<span class="module-pay-info__paid">' + T('ચૂકવેલ') + ': ' + money(paidOf(r)) + '</span>' +
      '<span class="module-pay-info__due">' + T('બાકી') + ': ' + money(out) + '</span></div>';
    var h3 = document.querySelector('#modulePayModal h3');
    if (h3) { h3.setAttribute('data-no-i18n', ''); h3.innerHTML = '<i class="fas fa-plus-circle"></i> ' + T('ચુકવણી ઉમેરો'); }
    var saveBtn = document.querySelector('#modulePayModal .modal-actions .btn');
    if (saveBtn) saveBtn.innerHTML = '<i class="fas fa-check"></i> ' + T('સેવ');
    try { updateModulePayCatNote(); } catch (e) {}
    var note = document.getElementById('modulePayCatNote');
    if (note) {
      var rc = getCatX(m.recoveryCatId);
      note.setAttribute('data-no-i18n', '');
      note.innerHTML = '<i class="fas fa-info-circle module-form-category-note__icon"></i> ' + T('વસૂલાતની કેટેગરી') + ': <b class="module-form-category-note__category--income">' + esc2(rc ? rc.name : '—') + '</b> — આવક એન્ટ્રી આપોઆપ બનશે.';
    }
    document.getElementById('modulePayModal').classList.remove('is-hidden');
    setTimeout(function () { try { document.getElementById('modulePayAmount').focus(); } catch (e) {} }, 80);
  }

  function saveDistPayment() {
    if (!canCollect()) return toast('🔒 ચુકવણી જમા કરવાની પરવાનગી નથી');
    var recId = document.getElementById('modulePayRecordId').value;
    var r = recs().find(function (x) { return x.id === recId; });
    if (!r) return;
    var m = getMod(r.moduleId);
    if (!m) return;
    var date = document.getElementById('modulePayDate').value;
    var amt = parseFloat(document.getElementById('modulePayAmount').value);
    var mode = document.getElementById('modulePayMode').value;
    var remarks = (document.getElementById('modulePayRemarks').value || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return toast('⚠️ માન્ય ચુકવણી તારીખ પસંદ કરો');
    if (!amt || amt <= 0) return toast('⚠️ યોગ્ય રકમ નાખો');
    var out = outOf(r);
    if (amt > out + 0.005) {
      if (!confirm('⚠️ રકમ ' + money(amt) + ' બાકી ' + money(out) + ' થી વધારે છે.\nછતાં ચાલુ રાખવું?')) return;
    }
    var rc = getCatX(m.recoveryCatId);
    if (!rc) return toast('⚠️ વસૂલાતની કેટેગરી મળી નથી');
    if (!Array.isArray(r.payments)) r.payments = [];
    var payId = uid2(), incId = uid2();
    ents().push({
      id: incId, date: date, partyId: r.partyId, type: 'income', categoryId: rc.id, amount: amt,
      accountType: mode === 'Cash' ? 'cash' : 'bank', paymentMode: mode, voucherNo: '',
      remarks: '🎁 ' + rc.name + (remarks ? ' — ' + remarks : ''),
      linkedRecordId: r.id, linkedPaymentId: payId, linkedType: 'module_recovery', linkedModuleId: r.moduleId
    });
    r.payments.push({ id: payId, date: date, amount: amt, paymentMode: mode, remarks: remarks, paymentType: 'auto', installmentNum: null, penaltyKey: null, incomeEntryId: incId });
    pushHistory(r, 'payment', money(amt) + ' · ' + mode);
    persist();
    try { autoSendEntrySMS(r.partyId, [{ categoryId: rc.id, amount: amt }], { date: date, voucherNo: '', paymentMode: mode, accountType: mode === 'Cash' ? 'cash' : 'bank', remarks: remarks }, 'new'); } catch (e) {}
    try { closeModulePaymentForm(); } catch (e) {}
    try { if (currentModuleId === r.moduleId) renderDistModule(m); } catch (e) {}
    try { refreshEntryViews(); } catch (e) {}
    try { if (isPartyRole()) updatePartyDashboard(); } catch (e) {}
    toast(outOf(r) <= 0.005 ? '✅ સંપૂર્ણ ચૂકવાઈ ગયું' : '✅ ચુકવણી જમા થઈ');
  }

  /* ---------------------------------------------------------------- *
   * 8) record detail (distribution flavour)                           *
   * ---------------------------------------------------------------- */
  function rowHtml(label, value, valueClass) {
    return '<div class="view-entry-row"><span class="vr-label">' + esc2(label) + '</span><span class="vr-value mono' + (valueClass ? ' ' + valueClass : '') + '">' + value + '</span></div>';
  }

  function distMonthsFrom(first, total) {
    var out = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(first || '')) || !(total > 0)) return out;
    var y = Number(first.slice(0, 4)), mo = Number(first.slice(5, 7)) - 1, d = Number(first.slice(8, 10));
    for (var i = 0; i < total; i++) {
      var dt = new Date(y, mo + i, d);
      out.push(dt.getFullYear() + '-' + p2pad(dt.getMonth() + 1) + '-' + p2pad(dt.getDate()));
    }
    return out;
  }
  function distRecInstDates(r, total) {
    /* record already stores the first due date — use it as-is (no cutoff shift) */
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(r.instStartDate || ''))) {
      var list = distMonthsFrom(r.instStartDate, total);
      if (list.length) return list;
    }
    try { return distInstDates(r.instStartDate || r.date || r.loanDate, total); } catch (e) { return []; }
  }
  function distRecScheduleHtml(r) {
    var total = Number(r.totalInstallments) || 0;
    if (!(total > 0)) return '';
    var dates = distRecInstDates(r, total);
    if (!dates.length) return '';
    var per = Number(r.installmentAmount) || 0;
    var last = Number(r.lastInstallmentAmount) || 0;
    var pays = (r.payments || []).slice().sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')); });
    var pool = sumBy(pays, function (p) { return p.amount; });
    var t = today();
    var rows = dates.map(function (d, i) {
      var amt = (i === dates.length - 1) ? (last > 0 ? last : per) : per;
      var take = Math.min(pool, amt);
      pool -= take;
      var st, statusClass;
      if (take >= amt - 0.005) { st = '✓ ભરાયો'; statusClass = 'module-detail-schedule-payment-status--paid'; }
      else if (take > 0.005) { st = 'આંશિક ' + money(take); statusClass = 'module-detail-schedule-payment-status--partial'; }
      else if (String(d) < t) { st = 'બાકી'; statusClass = 'module-detail-schedule-payment-status--due'; }
      else { st = 'આવનાર'; statusClass = 'module-detail-schedule-payment-status--upcoming'; }
      return '<tr><td class="module-detail-schedule-cell">' + (i + 1) + '</td>' +
        '<td class="module-detail-schedule-cell">' + fdate(d) + '</td>' +
        '<td class="module-detail-schedule-cell module-detail-schedule-cell--amount">' + money(amt) + '</td>' +
        '<td class="module-detail-schedule-cell module-detail-schedule-payment-status ' + statusClass + '">' + st + '</td></tr>';
    }).join('');
    return '<section class="module-detail-schedule-section"><div class="module-detail-payment-heading"><i class="fas fa-calendar-check"></i> હપ્તા પત્રક</div>' +
      '<div class="module-detail-schedule-table-wrap"><table class="module-detail-schedule-table"><thead><tr class="module-detail-schedule-header-row"><th scope="col" class="module-detail-schedule-header-cell">હપ્તો</th><th scope="col" class="module-detail-schedule-header-cell">તારીખ</th><th scope="col" class="module-detail-schedule-header-cell module-detail-schedule-header-cell--amount">રકમ</th><th scope="col" class="module-detail-schedule-header-cell">સ્થિતિ</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>';
  }

  function openDistDetail(r) {
    if (!LedgerFeatures.accounts.canViewModuleRecord(r)) return;
    var m = getMod(r.moduleId);
    if (!m) return;
    try { if (reconcileOrphans()) persist(); } catch (e) {}
    var p = getPartyX(r.partyId);
    var paid = paidOf(r), out = outOf(r), closed = out <= 0.005;
    var inst = Number(r.totalInstallments) > 0;
    var payments = (r.payments || []).slice().sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    var title = document.getElementById('moduleDetailTitle');
    if (title) title.textContent = m.name + ' — ' + T('વિગત');
    var payRows = payments.map(function (pay) {
      return '<tr><td>' + fdate(pay.date) + '</td><td class="amount-income module-detail-payment-amount">' + money(pay.amount) + '</td>' +
        '<td>' + esc2(pay.paymentMode || '—') + '</td><td>' + esc2(pay.remarks || '') + '</td>' +
        (canManage() ? `<td class="module-detail-payment-actions"><button class="btn btn-danger btn-xs" data-aym-click="f725c08c" data-aym-args="${encodeURIComponent(JSON.stringify([r.id, pay.id]))}"><i class="fas fa-times"></i></button></td>` : '') + '</tr>';
    }).join('');
    var payHtml = payments.length
      ? '<div class="module-detail-payment-list module-detail-payment-list--distribution"><table class="module-detail-payment-table"><thead><tr><th scope="col">' + T('તારીખ') + '</th><th scope="col" class="module-detail-payment-amount">' + T('રકમ') + '</th><th scope="col">' + T('ચુકવણીની રીત') + '</th><th scope="col">' + T('નોંધ') + '</th>' + (canManage() ? '<th scope="col"></th>' : '') + '</tr></thead><tbody>' + payRows + '</tbody></table></div>'
      : '<p class="no-data module-detail-no-payments">હજુ કોઈ ચુકવણી નથી.</p>';
    var hist = (r.history || []).slice(-8).reverse().map(function (h) {
      var d = '';
      try { d = new Date(h.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { d = h.at; }
      return '<div class="h"><time>' + esc2(d) + '</time><span><b>' + esc2(h.action) + '</b> · ' + esc2(h.by) + (h.note ? ' — ' + esc2(h.note) : '') + '</span></div>';
    }).join('');
    var histHtml = hist ? '<section class="module-detail-history-section"><div class="module-detail-history-heading"><i class="fas fa-clock-rotate-left"></i> ' + T('ઇતિહાસ') + '</div><div class="aym-hist">' + hist + '</div></section>' : '';

    var instRows = '';
    if (inst) {
      instRows = rowHtml('રીત', 'હપ્તાવાળું') +
        rowHtml(T('કુલ હપ્તા'), esc2(String(r.totalInstallments))) +
        rowHtml(T('હપ્તાની રકમ'), money(r.installmentAmount)) +
        (r.instEndDate ? rowHtml('છેલ્લી હપ્તાની તારીખ', fdate(r.instEndDate)) : '');
    } else {
      instRows = rowHtml('રીત', 'એકસાથે') + rowHtml('વિતરણની તારીખ', fdate(r.date || r.loanDate));
    }

    document.getElementById('moduleDetailContent').innerHTML =
      '<div class="view-entry-header-card">' +
      '<span class="ve-type-badge ' + (closed ? 'inc' : 'exp') + '">' + (closed ? '✅ ' + T('પૂર્ણ') : '👐 ' + T('ચાલુ')) + '</span>' +
      '<div class="ve-amount ' + (closed ? 'inc' : 'exp') + '">₹ ' + num(r.amount) + '</div>' +
      '<div class="ve-cat">' + esc2(p ? p.name : '—') + (p && p.mobile ? ' · ' + esc2(p.mobile) : '') + '</div></div>' +
      (r.orphaned ? '<div class="module-detail-orphan-warning"><b>⚠ ' + T('ઓર્ફન') + ':</b> આ રેકોર્ડની લેજર એન્ટ્રી નથી. ' + (canManage() ? `<button class="btn btn-xs btn-primary module-detail-orphan-relink" data-aym-click="0ed24556" data-aym-args="${encodeURIComponent(JSON.stringify([r.id]))}">એન્ટ્રી ફરી જોડો</button>` : '') + '</div>' : '') +
      '<div class="view-entry-rows">' +
      (inst ? rowHtml('પહેલી હપ્તાની તારીખ', fdate(r.date || r.loanDate)) : rowHtml(T('તારીખ'), fdate(r.date || r.loanDate))) +
      rowHtml(T('રકમ'), money(r.amount)) +
      instRows +
      rowHtml(T('ચૂકવેલ'), money(paid), 'module-detail-row-value--paid') +
      rowHtml(T('બાકી'), money(out), closed ? 'module-detail-row-value--paid' : 'module-detail-row-value--due') +
      (r.remarks ? rowHtml(T('નોંધ'), esc2(r.remarks)) : '') +
      '</div>' +
      distRecScheduleHtml(r) +
      '<div class="module-detail-payment-section"><div class="module-detail-payment-heading"><i class="fas fa-list"></i> ' + T('ચુકવણી') + ' (' + payments.length + ')</div>' + payHtml + '</div>' +
      histHtml +
      '<div class="view-entry-actions">' +
      (canCollect() && !closed ? `<button class="btn btn-success btn-sm" data-aym-click="9a40b4cb" data-aym-args="${encodeURIComponent(JSON.stringify([r.id]))}"><i class="fas fa-plus"></i> ` + T('ચુકવણી ઉમેરો') + '</button>' : '') +
      `<button class="btn btn-primary btn-sm" data-aym-click="b82161a3" data-aym-args="${encodeURIComponent(JSON.stringify([r.id]))}"><i class="fas fa-receipt"></i> ` + T('રસીદ') + '</button>' +
      (canManage() ? `<button class="btn btn-edit btn-sm" data-aym-click="e200991e" data-aym-args="${encodeURIComponent(JSON.stringify([r.id]))}"><i class="fas fa-pen"></i> ` + T('સંપાદિત કરો') + '</button>' : '') +
      (canManage() ? `<button class="btn btn-danger btn-sm" data-aym-click="37d7cfd2" data-aym-args="${encodeURIComponent(JSON.stringify([r.id]))}"><i class="fas fa-trash"></i> ` + T('ડિલીટ કરો') + '</button>' : '') +
      '<button class="btn btn-ghost btn-sm module-detail-close-button" data-aym-click="8d24acb9"><i class="fas fa-times"></i> ' + T('બંધ કરો') + '</button>' +
      '</div>';
    document.getElementById('moduleDetailModal').dataset.recordId = r.id;
    document.getElementById('moduleDetailModal').classList.remove('is-hidden');
  }

  function printDistReceipt(recOrId) {
    var r = typeof recOrId === 'string' ? recs().find(function (x) { return x.id === recOrId; }) : recOrId;
    if (!LedgerFeatures.accounts.canViewModuleRecord(r)) return;
    var m = getMod(r.moduleId);
    if (!m) return;
    var p = getPartyX(r.partyId);
    var paid = paidOf(r), out = outOf(r);
    var inst = Number(r.totalInstallments) > 0;
    var total = Number(r.totalInstallments) || 0;
    var covered = 0;
    if (inst) {
      var pool = sumBy(r.payments || [], function (x) { return x.amount; });
      var per = Number(r.installmentAmount) || 0;
      if (per > 0) covered = Math.min(total, Math.floor((pool + 0.005) / per));
    }
    var head = inst ? 'હપ્તા વિતરણ રસીદ' : T('વિતરણ રસીદ');
    var sub = inst ? head + ' · ' + T('હપ્તો') + ' ' + Math.min(total, covered + (out > 0.005 ? 1 : 0)) + '/' + total : head;
    var div = document.createElement('div');
    div.className = 'aym-dist-receipt';
    div.setAttribute('data-no-i18n', '');
    div.innerHTML =
      '<div class="aym-dist-receipt__header"><div class="aym-dist-receipt__title">' + esc2(m.name) + '</div>' +
      '<div class="aym-dist-receipt__subtitle">' + esc2(sub) + ' · ' + fdate(today()) + '</div></div>' +
      '<table class="aym-dist-receipt__table"><tbody>' +
      '<tr><td class="aym-dist-receipt__cell aym-dist-receipt__cell--label">' + T('સભ્ય') + '</td><td class="aym-dist-receipt__cell">' + esc2(p ? p.name : '—') + (p && p.mobile ? ' · ' + esc2(p.mobile) : '') + '</td></tr>' +
      '<tr><td class="aym-dist-receipt__cell aym-dist-receipt__cell--label">' + (inst ? 'પહેલી હપ્તાની તારીખ' : T('તારીખ')) + '</td><td class="aym-dist-receipt__cell">' + fdate(r.date || r.loanDate) + '</td></tr>' +
      '<tr><td class="aym-dist-receipt__cell aym-dist-receipt__cell--label">' + (inst ? 'કુલ રકમ' : T('રકમ')) + '</td><td class="aym-dist-receipt__cell">' + money(r.amount) + '</td></tr>' +
      (inst ? '<tr><td class="aym-dist-receipt__cell aym-dist-receipt__cell--label">હપ્તા</td><td class="aym-dist-receipt__cell">' + esc2(String(total)) + ' × ' + money(r.installmentAmount) + (r.instEndDate ? ' · છેલ્લો ' + fdate(r.instEndDate) : '') + '</td></tr>' : '') +
      '<tr><td class="aym-dist-receipt__cell aym-dist-receipt__cell--label">' + T('ચૂકવેલ') + '</td><td class="aym-dist-receipt__cell">' + money(paid) + '</td></tr>' +
      '<tr><td class="aym-dist-receipt__cell aym-dist-receipt__cell--label">' + T('બાકી') + '</td><td class="aym-dist-receipt__cell aym-dist-receipt__cell--outstanding">' + money(out) + '</td></tr>' +
      (r.remarks ? '<tr><td class="aym-dist-receipt__cell aym-dist-receipt__cell--label">' + T('નોંધ') + '</td><td class="aym-dist-receipt__cell">' + esc2(r.remarks) + '</td></tr>' : '') +
      '</tbody></table>' +
      '<div class="aym-dist-receipt__signatures"><span>____________________<br>' + T('સભ્યની સહી') + '</span><span>____________________<br>' + T('મંડળની સહી') + '</span></div>';
    var holder = document.createElement('div');
    holder.className = 'aym-dist-receipt-print-source';
    holder.appendChild(div);
    document.body.appendChild(holder);
    try {
      if (window.LedgerPrintCore && window.LedgerPrintCore.runPrint) {
        window.LedgerPrintCore.runPrint({ title: m.name + ' — ' + head, subtitle: '', sources: [div], officialForm: false });
      } else { window.print(); }
    } catch (e) { try { window.print(); } catch (e2) {} }
    setTimeout(function () { try { holder.remove(); } catch (e) {} }, 6000);
  }

  function reconnectOrphan(recOrId) {
    if (!canManage()) return;
    var r = typeof recOrId === 'string' ? recs().find(function (x) { return x.id === recOrId; }) : recOrId;
    if (!r) return;
    var m = getMod(r.moduleId);
    if (!m) return;
    var gc = getCatX(m.givenCatId);
    if (!gc) return toast('⚠️ આપવાની કેટેગરી મળી નથી');
    var entryId = uid2();
    ents().push({
      id: entryId, date: r.date || r.loanDate || today(), partyId: r.partyId, type: 'expense', categoryId: gc.id,
      amount: Number(r.amount) || 0, accountType: 'cash', paymentMode: 'Cash', voucherNo: '',
      remarks: '🎁 ' + gc.name + (r.remarks ? ' — ' + r.remarks : ''),
      linkedRecordId: r.id, linkedType: 'module_given', linkedModuleId: r.moduleId
    });
    r.expenseEntryId = entryId;
    r.orphaned = false;
    delete r.orphanedAt;
    pushHistory(r, 'reconnect', 'લેજર એન્ટ્રી ફરી જોડાઈ');
    persist();
    toast('✅ એન્ટ્રી ફરી જોડાઈ');
    try { refreshEntryViews(); } catch (e) {}
    try { openDistDetail(r); } catch (e) {}
  }

  function deleteDistRecord(r) {
    if (!canManage()) return toast('🔒 ફક્ત એડમિન');
    var p = getPartyX(r.partyId);
    var nPay = (r.payments || []).length;
    if (!confirm((p ? p.name : '—') + ' નો વિતરણ રેકોર્ડ (' + money(r.amount) + ') ડિલીટ કરવો?\n\nસાથે 1 જાવક એન્ટ્રી + ' + nPay + ' આવક એન્ટ્રી જશે.')) return;
    var kill = {};
    if (r.expenseEntryId) kill[r.expenseEntryId] = 1;
    (r.payments || []).forEach(function (pay) { if (pay.incomeEntryId) kill[pay.incomeEntryId] = 1; });
    entries = ents().filter(function (e) { return !kill[e.id] && e.linkedRecordId !== r.id; });
    moduleRecords = recs().filter(function (x) { return x.id !== r.id; });
    persist();
    try { closeModuleDetail(); } catch (e) {}
    try { if (currentModuleId === r.moduleId) renderDistModule(getMod(r.moduleId)); } catch (e) {}
    try { refreshEntryViews(); } catch (e) {}
    try { if (isPartyRole()) updatePartyDashboard(); } catch (e) {}
    toast('🗑️ ડિલીટ થયું');
  }

  /* ---------------------------------------------------------------- *
   * 9) entry form — pre-flight choice + preview (P1 #8)                *
   * ---------------------------------------------------------------- */
  function distPickModule(catId) {
    var sel = document.querySelector('#aymDistEntryBox select[data-cat="' + catId + '"]');
    if (sel && sel.value) { var m = getMod(sel.value); if (m) return m; }
    return null;
  }
  function distSkipCat(catId) {
    var cb = document.querySelector('#aymDistEntryBox input.aym-dist-mk[data-cat="' + catId + '"]');
    return !!(cb && !cb.checked);
  }

  function decorateEntryPanel() {
    var panel = document.getElementById('entryLoanPanel');
    var wrap = document.getElementById('entryLoanPanelWrap');
    if (!panel || !wrap) return;
    var old = document.getElementById('aymDistEntryBox');
    if (old) old.parentNode.removeChild(old);
    var rows = Array.prototype.slice.call(document.querySelectorAll('#categoryAmountRows .category-amount-row'));
    var items = [];
    rows.forEach(function (row) {
      var sel = row.querySelector('.cat-select');
      var catId = sel && sel.value;
      if (!catId) return;
      var amt = parseFloat((row.querySelector('.amt-input') || {}).value) || 0;
      var gs = mods().filter(function (m) { return isDistModule(m) && m.givenCatId === catId; });
      var rs = mods().filter(function (m) { return isDistModule(m) && m.recoveryCatId === catId; });
      if (gs.length) items.push({ catId: catId, kind: 'given', list: gs, amt: amt });
      else if (rs.length) items.push({ catId: catId, kind: 'recovery', list: rs, amt: amt });
    });
    if (!items.length) return;
    var editing = !!document.getElementById('editId').value;
    var box = document.createElement('div');
    box.id = 'aymDistEntryBox';
    box.className = 'aym-entry-box';
    box.setAttribute('data-no-i18n', '');
    box.innerHTML = '<div class="hd"><i class="fas fa-gift"></i> ' + T('વિતરણ') + '</div>' + items.map(function (it) {
      var pick = it.list.length > 1
        ? '<select data-cat="' + esc2(it.catId) + '">' + it.list.map(function (m) { return '<option value="' + esc2(m.id) + '">' + esc2(m.name) + '</option>'; }).join('') + '</select>'
        : '<b>' + esc2(it.list[0].name) + '</b>';
      var label = it.kind === 'given' ? 'આપેલ રકમનો રેકોર્ડ બનાવો' : 'ચુકવણી રેકોર્ડ સાથે જોડો';
      var preview = it.kind === 'given'
        ? '<span class="m">' + money(it.amt) + ' · ' + T('કુલ હપ્તા') + ': 0</span>'
        : '<span class="m">' + money(it.amt) + ' → ' + T('બાકી') + ' ઘટશે</span>';
      return '<div class="r aym-entry-box__row">' + pick +
        '<label class="aym-entry-box__label"><input type="checkbox" class="aym-dist-mk aym-entry-box__checkbox" data-cat="' + esc2(it.catId) + '" checked> ' + label + '</label>' +
        preview + (editing ? '<span class="m aym-entry-box__edit-note">(એડિટ મોડ)</span>' : '') + '</div>';
    }).join('') +
      '<div class="aym-entry-box__help">ચેક કાઢો તો ફક્ત લેજર એન્ટ્રી બનશે — વિભાગમાં રેકોર્ડ નહીં.</div>';
    panel.insertBefore(box, panel.firstChild);
    box.addEventListener('change', function (ev) {
      var cb = ev.target.closest('.aym-dist-mk');
      if (cb) { var r = cb.closest('.aym-entry-box__row'); if (r) r.classList.toggle('is-unchecked', !cb.checked); }
    });
    wrap.classList.remove('is-hidden');
  }

  function installFinderGuards() {
    var ACC = null;
    try { ACC = (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.accounts) || null; } catch (e) { ACC = null; }
    if (!ACC) return;
    var og = ACC.findModuleByGivenCat, orc = ACC.findModuleByRecoveryCat;
    if (typeof og === 'function' && !og.__aymDist) {
      var wg = function (catId) {
        try {
          if (distSkipCat(catId)) return null;
          var pick = distPickModule(catId);
          if (pick && pick.givenCatId === catId) return pick;
        } catch (e) {}
        return og.apply(this, arguments);
      };
      wg.__aymDist = true;
      ACC.findModuleByGivenCat = wg;
    }
    if (typeof orc === 'function' && !orc.__aymDist) {
      var wr = function (catId) {
        try {
          if (distSkipCat(catId)) return null;
          var pick = distPickModule(catId);
          if (pick && pick.recoveryCatId === catId) return pick;
        } catch (e) {}
        return orc.apply(this, arguments);
      };
      wr.__aymDist = true;
      ACC.findModuleByRecoveryCat = wr;
    }
  }

  /* ---------------------------------------------------------------- *
   * 10) entry delete ↔ distribution record (P1 #11)                    *
   * ---------------------------------------------------------------- */
  function removeEntryOnly(e) {
    entries = ents().filter(function (x) { return x.id !== e.id; });
    persist();
    try { refreshEntryViews(); } catch (err) {}
    try { if (isPartyRole()) updatePartyDashboard(); } catch (err) {}
    try { if (typeof updateUserBadge === 'function') updateUserBadge(); } catch (err) {}
    toast('એન્ટ્રી ડિલીટ થઈ');
  }
  function deleteDistRecordSilent(r) {
    var kill = {};
    if (r.expenseEntryId) kill[r.expenseEntryId] = 1;
    (r.payments || []).forEach(function (p) { if (p.incomeEntryId) kill[p.incomeEntryId] = 1; });
    entries = ents().filter(function (e) { return !kill[e.id] && e.linkedRecordId !== r.id; });
    moduleRecords = recs().filter(function (x) { return x.id !== r.id; });
    persist();
    try { refreshEntryViews(); } catch (e) {}
    try { if (currentModuleId) renderCustomModuleTable(); } catch (e) {}
  }

  function installDeleteGuard() {
    var prev = window.deleteEntry;
    if (typeof prev !== 'function' || prev.__aymDist) return;
    var w = function (id) {
      var e = ents().find(function (x) { return x.id === id; });
      var rec = e && e.linkedRecordId ? recs().find(function (r) { return r.id === e.linkedRecordId; }) : null;
      if (e && rec && isDistRec(rec) && e.linkedType === 'module_given') {
        var p = getPartyX(rec.partyId), nPay = (rec.payments || []).length;
        var delRec = confirm('આ એન્ટ્રી "' + (p ? p.name : '') + '" ના વિતરણ રેકોર્ડ સાથે જોડાયેલી છે.\n\nOK = રેકોર્ડ પણ ડિલીટ કરો' + (nPay ? ' (' + nPay + ' ચુકવણી પણ જશે)' : '') + '\nCancel = ફક્ત એન્ટ્રી ડિલીટ કરો — રેકોર્ડ ઓર્ફન થશે');
        if (delRec) { deleteDistRecordSilent(rec); toast('🗑️ રેકોર્ડ અને એન્ટ્રી ડિલીટ થયા'); return; }
        removeEntryOnly(e);
        setTimeout(function () { if (reconcileOrphans()) persist(); if (currentModuleId) { try { renderCustomModuleTable(); } catch (x) {} } }, 200);
        return;
      }
      var out = prev.apply(this, arguments);
      setTimeout(function () {
        if (reconcileOrphans()) { persist(); try { if (currentModuleId) renderCustomModuleTable(); } catch (x) {} }
      }, 320);
      return out;
    };
    w.__aymDist = true;
    window.deleteEntry = w;
  }

  /* ---------------------------------------------------------------- *
   * 11) settings — default module, shared categories (P1 #7)           *
   * ---------------------------------------------------------------- */
  function fillModuleCatSelects() {
    var g = document.getElementById('newModuleGivenCat'), r = document.getElementById('newModuleRecoveryCat');
    if (!g || !r) return;
    var usedG = {}, usedR = {};
    mods().forEach(function (m) { if (m.givenCatId) usedG[m.givenCatId] = m.name; if (m.recoveryCatId) usedR[m.recoveryCatId] = m.name; });
    var keepG = g.value, keepR = r.value;
    g.innerHTML = '<option value="">-- આપવાની કેટેગરી (જાવક) --</option>' + cats().filter(function (c) { return c.type === 'expense'; }).map(function (c) {
      return '<option value="' + esc2(c.id) + '">' + esc2(c.name) + (usedG[c.id] ? ' · 🔗 ' + esc2(usedG[c.id]) : '') + '</option>';
    }).join('');
    r.innerHTML = '<option value="">-- વસૂલાતની કેટેગરી (આવક) --</option>' + cats().filter(function (c) { return c.type === 'income'; }).map(function (c) {
      return '<option value="' + esc2(c.id) + '">' + esc2(c.name) + (usedR[c.id] ? ' · 🔗 ' + esc2(usedR[c.id]) : '') + '</option>';
    }).join('');
    g.value = keepG; r.value = keepR;
    /* વિભાગનો પ્રકાર — સામાન્ય કે વિતરણ (P0 #2: નામ પરથી નહીં, ફ્લેગ પરથી) */
    var box = document.getElementById('newModuleKind');
    if (!box) {
      box = document.createElement('select');
      box.id = 'newModuleKind';
      box.className = 'module-kind-select';
      box.innerHTML = window.aymKindOptionsHtml ? window.aymKindOptionsHtml('general') : '<option value="general">સામાન્ય વિભાગ</option><option value="distribution">વિતરણ વિભાગ</option>';
      var btn = g.parentNode.querySelector('button.btn-primary');
      if (btn && btn.parentNode) btn.parentNode.insertBefore(box, btn);
      else g.parentNode.appendChild(box);
      /* AYM FIX: name-based auto-selection of 'distribution' removed.
         The user chooses the kind; typing a name never changes it. */
    }
    if (window.aymKindValid ? !window.aymKindValid(box.value) : (box.value !== 'distribution' && box.value !== 'general')) box.value = 'general';
  }

  function installSettingsHooks() {
    var prev = window.renderSettingsModules;
    if (typeof prev === 'function' && !prev.__aymDist) {
      var w = function () { var x = prev.apply(this, arguments); try { fillModuleCatSelects(); } catch (e) {} return x; };
      w.__aymDist = true;
      window.renderSettingsModules = w;
    }
    window.addCustomModule = function () {
      if (!isAdminRole()) return toast('🔒 ફક્ત એડમિન');
      var name = (document.getElementById('newModuleName').value || '').trim();
      var icon = (document.getElementById('newModuleIcon').value || '').trim() || 'fa-layer-group';
      var givenCatId = document.getElementById('newModuleGivenCat').value;
      var recoveryCatId = document.getElementById('newModuleRecoveryCat').value;
      if (!name) return toast('⚠️ વિભાગનું નામ જરૂરી');
      if (!givenCatId) return toast('⚠️ આપવાની કેટેગરી પસંદ કરો');
      if (!recoveryCatId) return toast('⚠️ વસૂલાતની કેટેગરી પસંદ કરો');
      if (mods().some(function (m) { return String(m.name || '').trim().toLowerCase() === name.toLowerCase(); })) return toast('⚠️ આ નામ પહેલેથી છે');
      var gc = getCatX(givenCatId), rc = getCatX(recoveryCatId);
      if (!gc || gc.type !== 'expense') return toast('⚠️ આપવાની કેટેગરી જાવક હોવી જોઈએ');
      if (!rc || rc.type !== 'income') return toast('⚠️ વસૂલાતની કેટેગરી આવક હોવી જોઈએ');
      var shared = mods().filter(function (m) { return m.givenCatId === givenCatId || m.recoveryCatId === recoveryCatId; });
      if (shared.length && !confirm('આ કેટેગરી "' + shared[0].name + '" માં પણ વપરાય છે.\nબંને વિભાગ એક જ કેટેગરી વાપરશે — ચાલુ રાખવું?')) return;
      var kindEl = document.getElementById('newModuleKind');
      var kind = kindEl && kindEl.value ? kindEl.value : 'general'; /* AYM FIX: dropdown wins, no name guess */
      mods().push({ id: 'mod_' + uid2(), name: name, icon: icon, givenCatId: givenCatId, recoveryCatId: recoveryCatId, kind: kind });
      persist();
      try { renderSettingsModules(); } catch (e) {}
      try { renderSidebarModules(); } catch (e) {}
      try { refreshEntryModulePanel(); } catch (e) {}
      document.getElementById('newModuleName').value = '';
      document.getElementById('newModuleGivenCat').value = '';
      document.getElementById('newModuleRecoveryCat').value = '';
      document.getElementById('newModuleIcon').value = 'fa-layer-group';
      toast('✅ વિભાગ "' + name + '" બની ગયો');
    };
    wrapWin('startEditModule', function (p) {
      return function (id) {
        var r = p.apply(this, arguments);
        try {
          var m = getMod(id);
          var li = document.getElementById('module-item-' + id);
          if (m && li && !m.isLoanModule && !document.getElementById('em_kind_' + id)) {
            var sel = document.createElement('select');
            sel.id = 'em_kind_' + id;
            sel.className = 'module-kind-edit-select';
            sel.innerHTML = window.aymKindOptionsHtml ? window.aymKindOptionsHtml(m.kind || 'general') : '<option value="general">સામાન્ય વિભાગ</option><option value="distribution">વિતરણ વિભાગ</option>';
            sel.value = m.kind || 'general';
            var wrapEl = li.firstElementChild;
            if (wrapEl) wrapEl.insertBefore(sel, wrapEl.querySelector('.module-settings-actions'));
          }
        } catch (e) {}
        return r;
      };
    });
    window.saveEditModule = function (id) {
      if (!isAdminRole()) return toast('🔒 ફક્ત એડમિન');
      var m = getMod(id);
      if (!m) return;
      var nm = (document.getElementById('em_name_' + id) || {}).value || m.name;
      var ic = (document.getElementById('em_icon_' + id) || {}).value || 'fa-layer-group';
      var givenCatId = (document.getElementById('em_given_' + id) || {}).value || '';
      var recoveryCatId = (document.getElementById('em_rec_' + id) || {}).value || '';
      if (!givenCatId) return toast('⚠️ આપેલ (જાવક) કેટેગરી જરૂરી');
      if (!recoveryCatId) return toast('⚠️ જમા (આવક) કેટેગરી જરૂરી');
      var gc = getCatX(givenCatId), rc = getCatX(recoveryCatId);
      if (!gc || gc.type !== 'expense') return toast('⚠️ આપેલ કેટેગરી જાવક હોવી જોઈએ');
      if (!rc || rc.type !== 'income') return toast('⚠️ જમા કેટેગરી આવક હોવી જોઈએ');
      var shared = mods().filter(function (x) { return x.id !== id && (x.givenCatId === givenCatId || x.recoveryCatId === recoveryCatId); });
      if (shared.length && !confirm('આ કેટેગરી "' + shared[0].name + '" માં પણ વપરાય છે — ચાલુ રાખવું?')) return;
      m.name = nm.trim() || m.name;
      m.icon = ic;
      m.givenCatId = givenCatId;
      m.recoveryCatId = recoveryCatId;
      if (!m.isLoanModule) {
        var kEl = document.getElementById('em_kind_' + id);
        m.kind = kEl && kEl.value ? kEl.value : (m.kind || 'general'); /* AYM FIX: dropdown wins */
      }
      persist();
      try { renderSettingsModules(); } catch (e) {}
      try { renderSidebarModules(); } catch (e) {}
      try { refreshEntryModulePanel(); } catch (e) {}
      try { if (currentModuleId === id) renderCustomModuleTable(); } catch (e) {}
      toast('✅ વિભાગ અપડેટ થયો');
    };
  }

  function fixSidebarLabels() {
    var box = document.getElementById('sidebarCustomModules');
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('button'), function (btn) {
      var id = (btn.id || '').replace('navModule_', '');
      var m = id ? getMod(id) : null;
      if (!m || !isDistModule(m)) return;
      btn.classList.remove('is-hidden');
      var icon = btn.querySelector('i');
      var want = m.name;
      var cur = (btn.textContent || '').trim();
      if (cur !== want) {
        btn.textContent = '';
        if (icon) btn.appendChild(icon);
        btn.appendChild(document.createTextNode(' ' + want));
      }
    });
  }

  /* ================================================================ *
   * 12) હિસાબ વિભાગ — લેજર પ્રમાણે હિસાબો (ફક્ત લેજર અને એન્ટ્રીઓ)
   * ================================================================ */
  var PA = { pid: '', tab: 'summary', from: '', to: '', q: '', all: false };

  function paExcluded(e) {
    try { if (typeof aymExcludedFromTotals === 'function' && aymExcludedFromTotals(e)) return true; } catch (_) {}
    return false;
  }
  function paLedgers() {
    var list = [], childCatIds = {};
    mods().forEach(function (m) {
      if (!m || !m.id) return;
      if (m.givenCatId) childCatIds[m.givenCatId] = m.id;
      if (m.recoveryCatId) childCatIds[m.recoveryCatId] = m.id;
      if (m.penaltyCatId) childCatIds[m.penaltyCatId] = m.id;
      list.push({
        key: 'mod:' + m.id,
        kind: 'module',
        id: m.id,
        name: String(m.name || 'લેજર').trim(),
        icon: m.icon || (m.isLoanModule ? 'fa-landmark' : isDistModule(m) ? 'fa-gift' : 'fa-layer-group'),
        mod: m
      });
    });
    cats().forEach(function (c) {
      if (!c || !c.id || childCatIds[c.id]) return;
      list.push({
        key: 'cat:' + c.id,
        kind: 'category',
        id: c.id,
        name: String(c.name || 'લેજર').trim(),
        type: c.type || 'income',
        icon: c.type === 'income' ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down',
        cat: c
      });
    });
    return list;
  }
  function paLedgerByKey(key) {
    var all = paLedgers();
    if (!key || key === 'summary') return null;
    if (key === 'fee') return all.find(function (l) { return l.kind === 'category' && String(l.name || '').replace(/\s+/g, '').indexOf('સભ્યફી') !== -1; }) || null;
    if (key === 'dist') return all.find(function (l) { return l.kind === 'module' && isDistModule(l.mod); }) || null;
    if (key === 'loan') return all.find(function (l) { return l.kind === 'module' && l.mod && l.mod.isLoanModule; }) || null;
    return all.find(function (l) { return l.key === key; }) || null;
  }
  function paNormalizeTab(tab) {
    if (!tab || tab === 'summary') return 'summary';
    var l = paLedgerByKey(tab);
    return l ? l.key : 'summary';
  }
  function paModuleRows(mod, pid) {
    if (!mod) return [];
    var out = [];
    recs().forEach(function (r) {
      if (!r || r.moduleId !== mod.id) return;
      if (pid && r.partyId !== pid) return;
      var pen = 0;
      if (!isDistModule(mod)) { try { pen = Number((calcRecordPenalty(r) || {}).total) || 0; } catch (_) { pen = 0; } }
      out.push({
        kind: 'record',
        rec: r,
        date: r.loanDate || r.date || '',
        partyId: r.partyId,
        amount: Number(r.amount) || 0,
        paid: paidOf(r),
        out: outOf(r),
        penalty: pen,
        mod: mod,
        remarks: r.remarks || '',
        label: r.remarks || mod.name || ''
      });
    });
    ents().forEach(function (e) {
      if (!e || e.linkedRecordId || paExcluded(e)) return;
      if (e.categoryId !== mod.givenCatId && e.categoryId !== mod.recoveryCatId && e.categoryId !== mod.penaltyCatId) return;
      if (pid && e.partyId !== pid) return;
      var given = e.categoryId === mod.givenCatId;
      out.push({
        kind: 'entry',
        entry: e,
        date: e.date || '',
        partyId: e.partyId,
        amount: given ? (Number(e.amount) || 0) : 0,
        paid: given ? 0 : (Number(e.amount) || 0),
        out: 0,
        penalty: 0,
        mod: mod,
        remarks: e.remarks || '',
        label: e.remarks || mod.name || ''
      });
    });
    return out.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
  }
  function paCategoryRows(cat, pid) {
    if (!cat) return [];
    return ents().filter(function (e) {
      if (!e || paExcluded(e)) return false;
      if (e.categoryId !== cat.id) return false;
      if (pid && e.partyId !== pid) return false;
      return true;
    }).map(function (e) {
      return {
        kind: 'entry',
        entry: e,
        date: e.date || '',
        partyId: e.partyId,
        type: e.type || cat.type || 'income',
        amount: Number(e.amount) || 0,
        paymentMode: e.paymentMode || '',
        remarks: e.remarks || '',
        label: e.remarks || cat.name || ''
      };
    }).sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
  }
  function paRowsForLedger(ledger, pid) {
    if (!ledger) return [];
    return ledger.kind === 'module' ? paModuleRows(ledger.mod, pid) : paCategoryRows(ledger.cat, pid);
  }
  function paFilterByDate(list, getD) {
    return list.filter(function (x) {
      var d = String(getD(x) || '');
      if (PA.from && d && d < PA.from) return false;
      if (PA.to && d && d > PA.to) return false;
      if (PA.q) {
        var p = getPartyX(x.partyId);
        var hay = ((p && p.name) || '') + ' ' + (x.remarks || '') + ' ' + (x.label || '');
        if (hay.toLowerCase().indexOf(PA.q.toLowerCase()) === -1) return false;
      }
      return true;
    });
  }
  function paPid() { return isPartyRole() ? myPid() : PA.pid; }
  function paPartyName(id) { var p = getPartyX(id); return p ? p.name : '—'; }

  function paTable(heads, rows, totalRow) {
    return '<div class="table-wrapper aym-pa-table-wrap"><table class="pa-table aym-pa-table"><thead><tr>' +
      heads.map(function (h) { return '<th scope="col"' + (h.align ? ' class="aym-pa-table__numeric-heading"' : '') + '>' + h.t + '</th>'; }).join('') +
      '</tr></thead><tbody>' + rows.join('') + '</tbody>'
      + (totalRow ? '<tfoot><tr class="aym-pa-table__total-row">' + totalRow + '</tr></tfoot>' : '') +
      '</table></div>';
  }
  function paMoneyCell(n, cls) {
    var tone = cls === '#0B6B33' ? ' aym-pa-table__money-cell--income' : cls === '#B3261E' ? ' aym-pa-table__money-cell--expense' : '';
    return '<td class="aym-pa-table__money-cell' + tone + '">' + money(n) + '</td>';
  }

  var PA_PAGE = 25;
  function paSlice(list) { return PA.all ? list : list.slice(0, PA_PAGE); }
  function paPager(list, shown) {
    if (list.length <= PA_PAGE) return '';
    return '<div data-noprint class="aym-pa-pager">' +
      '<span>બતાવે છે <b>1–' + shown + '</b> / ' + list.length + '</span>' +
      '<button type="button" class="aym-dbtn" data-pa="all">' + (PA.all ? 'ટૂંકાવો' : 'બધું જુઓ') + '</button></div>';
  }
  function paChev() { return '<td class="aym-pa-table__chevron-cell"><i class="fas fa-chevron-right"></i></td>'; }

  function paSummaryHtml(pid) {
    var ledgers = paLedgers();
    if (!ledgers.length) return '<div class="aym-pa-empty">હજુ કોઈ લેજર નથી.</div>';
    if (!pid) {
      var ledgerRows = [], totIn = 0, totOut = 0, totBal = 0;
      ledgers.forEach(function (l) {
        var rows = paRowsForLedger(l, '');
        if (!rows.length) {
          ledgerRows.push('<tr class="aym-pa-table__interactive-row" data-pa="tab" data-tab="' + esc2(l.key) + '"><td><strong><i class="fas ' + esc2(l.icon) + ' aym-pa-ledger-icon"></i>' + esc2(l.name) + '</strong></td>' +
            '<td><span class="aym-badge">' + (l.kind === 'module' ? T('વિભાગ લેજર') : (l.type === 'income' ? T('જમા લેજર') : T('જાવક લેજર'))) + '</span></td>' +
            '<td class="aym-pa-table__count-cell">0</td>' + paMoneyCell(0, '#0B6B33') + paMoneyCell(0, '#B3261E') + paMoneyCell(0) +
            '<td class="aym-pa-table__action-cell"><button type="button" class="btn btn-primary btn-xs" data-pa="tab" data-tab="' + esc2(l.key) + '"><i class="fas fa-eye"></i> ' + T('જુઓ') + '</button></td></tr>');
          return;
        }
        var inc = 0, exp = 0, bal = 0;
        if (l.kind === 'module') {
          exp = sumBy(rows, function (x) { return x.amount; });
          inc = sumBy(rows, function (x) { return x.paid; });
          bal = sumBy(rows, function (x) { return x.out; });
        } else {
          inc = sumBy(rows, function (x) { return x.type === 'income' ? x.amount : 0; });
          exp = sumBy(rows, function (x) { return x.type !== 'income' ? x.amount : 0; });
          bal = Math.abs(inc - exp);
        }
        totIn += inc; totOut += exp; totBal += (l.kind === 'module' ? bal : 0);
        ledgerRows.push('<tr class="aym-pa-table__interactive-row" data-pa="tab" data-tab="' + esc2(l.key) + '"><td><strong><i class="fas ' + esc2(l.icon) + ' aym-pa-ledger-icon"></i>' + esc2(l.name) + '</strong></td>' +
          '<td><span class="aym-badge ' + (l.kind === 'module' ? 'act' : 'ok') + '">' + (l.kind === 'module' ? T('વિભાગ લેજર') : (l.type === 'income' ? T('જમા લેજર') : T('જાવક લેજર'))) + '</span></td>' +
          '<td class="aym-pa-table__count-cell">' + rows.length + '</td>' +
          paMoneyCell(inc, '#0B6B33') + paMoneyCell(exp, '#B3261E') + paMoneyCell(l.kind === 'module' ? bal : (inc - exp)) +
          '<td class="aym-pa-table__action-cell"><button type="button" class="btn btn-primary btn-xs" data-pa="tab" data-tab="' + esc2(l.key) + '"><i class="fas fa-eye"></i> ' + T('જુઓ') + '</button></td></tr>');
      });
      return paTable(
        [{ t: T('લેજર') }, { t: T('પ્રકાર') }, { t: T('નોંધ'), align: 1 }, { t: T('જમા / વસૂલ'), align: 1 }, { t: T('જાવક / આપેલ'), align: 1 }, { t: T('બાકી / ચોખ્ખું'), align: 1 }, { t: '' }],
        ledgerRows,
        '<td colspan="3">' + T('કુલ') + '</td>' + paMoneyCell(totIn, '#0B6B33') + paMoneyCell(totOut, '#B3261E') + paMoneyCell(totBal) + '<td></td>'
      );
    }
    var p = getPartyX(pid) || {};
    var cards = ledgers.map(function (l) {
      var rows = paRowsForLedger(l, pid);
      if (!rows.length) return '';
      var total = l.kind === 'module'
        ? sumBy(rows, function (x) { return x.amount; })
        : sumBy(rows, function (x) { return x.amount; });
      var subTotal = l.kind === 'module'
        ? (' · ' + T('બાકી') + ' ' + money(sumBy(rows, function (x) { return x.out; })))
        : '';
      var rHtml = rows.slice(0, 20).map(function (x) {
        var openAttr = x.rec ? ('data-pa="openrec" data-id="' + esc2(x.rec.id) + '"') : (x.entry ? ('data-pa="openent" data-id="' + esc2(x.entry.id) + '"') : '');
        var midText = l.kind === 'module'
          ? (x.kind === 'record' ? (T('ચૂકવેલ') + ' ' + money(x.paid) + ' · ' + T('બાકી') + ' ' + money(x.out)) : esc2(x.remarks || l.name))
          : esc2(x.remarks || l.name);
        return '<div class="aym-pa-row aym-pa-card__row" ' + openAttr + '><span>' + fdate(x.date) + '</span><span class="m">' + midText + '</span><span>' + money(x.amount) + '</span></div>';
      });
      return '<div class="aym-pa-card"><h4><span><i class="fas ' + esc2(l.icon) + ' aym-pa-ledger-icon"></i>' + esc2(l.name) + '</span><b>' + money(total) + esc2(subTotal) + '</b></h4>' +
        rHtml.join('') +
        '<div class="aym-pa-card__view-all"><button type="button" class="aym-pa-card__view-all-button" data-pa="tab" data-tab="' + esc2(l.key) + '">બધું જુઓ (' + rows.length + ') <i class="fas fa-arrow-right"></i></button></div>' +
        '</div>';
    }).filter(Boolean);
    return '<div class="pa-head aym-pa-summary__header"><div class="pa-name aym-pa-summary__name">' + esc2(p.name || '—') + '</div>' +
      '<div class="pa-sub aym-pa-summary__subtitle">' + esc2([p.mobile, p.fatherName || p.guardianName, p.occupation].filter(Boolean).join(' · ')) + '</div></div>' +
      (cards.length ? cards.join('') : '<div class="aym-pa-empty">આ સભ્યનો હજુ કોઈ લેજર હિસાબ નથી.</div>');
  }

  function paLedgerDetailHtml(ledger, pid) {
    if (!ledger) return paSummaryHtml(pid);
    var raw = paRowsForLedger(ledger, pid);
    var list = paFilterByDate(raw, function (x) { return x.date; });
    var shown = paSlice(list);
    var feeCardHtml = '';
    if (pid && window.AYM_MEMBER_FEE && typeof window.AYM_MEMBER_FEE.renderPartyAccountsCardHtml === 'function' &&
        typeof window.AYM_MEMBER_FEE.isMemberFeeName === 'function' && window.AYM_MEMBER_FEE.isMemberFeeName(ledger.name)) {
      feeCardHtml = window.AYM_MEMBER_FEE.renderPartyAccountsCardHtml(pid);
    }
    var openModBtn = ledger.kind === 'module'
      ? '<div data-noprint class="aym-pa-open-module-action"><button type="button" class="aym-dbtn pri" data-pa="openmod" data-id="' + esc2(ledger.id) + '"><i class="fas fa-arrow-up-right-from-square"></i> ' + esc2(ledger.name) + ' ' + T('ખોલો') + '</button></div>'
      : '';
    if (ledger.kind === 'module') {
      var rows = shown.map(function (x) {
        var openAttr = x.rec ? ('data-pa="openrec" data-id="' + esc2(x.rec.id) + '"') : (x.entry ? ('data-pa="openent" data-id="' + esc2(x.entry.id) + '"') : '');
        var st = x.kind === 'entry'
          ? '<span class="aym-badge act">એન્ટ્રી</span>'
          : (x.out <= 0.005 ? '<span class="aym-badge ok">' + T('પૂર્ણ') + '</span>' : '<span class="aym-badge act">' + T('ચાલુ') + '</span>');
        return '<tr class="aym-pa-table__interactive-row" ' + openAttr + '><td>' + fdate(x.date) + '</td>' +
          (pid ? '' : '<td>' + esc2(paPartyName(x.partyId)) + '</td>') +
          '<td>' + esc2(x.remarks || ledger.name) + '</td>' +
          paMoneyCell(x.amount, '#B3261E') + paMoneyCell(x.paid, '#0B6B33') + paMoneyCell(x.out) +
          '<td>' + st + '</td>' + paChev() + '</tr>';
      });
      var heads = [{ t: T('તારીખ') }].concat(pid ? [] : [{ t: T('સભ્ય') }], [{ t: T('વિગત') }, { t: T('રકમ'), align: 1 }, { t: T('ચૂકવેલ'), align: 1 }, { t: T('બાકી'), align: 1 }, { t: T('સ્થિતિ') }, { t: '' }]);
      var tg = sumBy(list, function (x) { return x.amount; }), tp = sumBy(list, function (x) { return x.paid; }), to = sumBy(list, function (x) { return x.out; });
      return openModBtn + feeCardHtml + paTable(heads, rows.length ? rows : ['<tr class="no-data"><td class="aym-pa-table__empty-cell" colspan="' + heads.length + '">આ લેજરમાં કોઈ નોંધ નથી.</td></tr>'],
        '<td colspan="' + (heads.length - 5) + '">' + T('કુલ') + ' (' + list.length + ')</td>' + paMoneyCell(tg) + paMoneyCell(tp) + paMoneyCell(to) + '<td></td><td></td>') +
        paPager(list, shown.length);
    }
    var cRows = shown.map(function (x) {
      var col = x.type === 'income' ? '#0B6B33' : '#B3261E';
      return '<tr class="aym-pa-table__interactive-row" data-pa="openent" data-id="' + esc2(x.entry ? x.entry.id : '') + '"><td>' + fdate(x.date) + '</td>' +
        (pid ? '' : '<td>' + esc2(paPartyName(x.partyId)) + '</td>') +
        '<td>' + esc2(x.remarks || ledger.name) + '</td>' +
        '<td>' + esc2(x.paymentMode || '—') + '</td>' +
        paMoneyCell(x.amount, col) + paChev() + '</tr>';
    });
    var cHeads = [{ t: T('તારીખ') }].concat(pid ? [] : [{ t: T('સભ્ય') }], [{ t: T('વિગત') }, { t: T('ચુકવણી') }, { t: T('રકમ'), align: 1 }, { t: '' }]);
    var cTotal = sumBy(list, function (x) { return x.amount; });
    return feeCardHtml + paTable(cHeads, cRows.length ? cRows : ['<tr class="no-data"><td class="aym-pa-table__empty-cell" colspan="' + cHeads.length + '">આ લેજરમાં કોઈ નોંધ નથી.</td></tr>'],
      '<td colspan="' + (cHeads.length - 2) + '">' + T('કુલ') + ' (' + list.length + ')</td>' + paMoneyCell(cTotal) + '<td></td>') +
      paPager(list, shown.length);
  }

  function paTabLabel(tab) {
    if (!tab || tab === 'summary') return T('બધા લેજર');
    var l = paLedgerByKey(tab);
    return l ? esc2(l.name) : T('લેજર');
  }
  function paTitle() {
    var l = paLedgerByKey(PA.tab);
    return 'હિસાબ વિભાગ — ' + (l ? l.name : T('બધા લેજર'));
  }
  function paSubtitle() {
    var pid = paPid();
    var who = pid ? paPartyName(pid) : T('બધા સભ્યો');
    var rng = (PA.from || PA.to) ? ' · ' + (PA.from ? fdate(PA.from) : '…') + ' — ' + (PA.to ? fdate(PA.to) : '…') : '';
    return who + ' · ' + fdate(today()) + rng;
  }

  function paToolbarHtml() {
    return '<div class="aym-pa-toolbar" data-noprint>' +
      '<input type="date" class="aym-pa-toolbar__input" data-pa="from" value="' + esc2(PA.from) + '" title="' + T('થી') + '">' +
      '<input type="date" class="aym-pa-toolbar__input" data-pa="to" value="' + esc2(PA.to) + '" title="' + T('સુધી') + '">' +
      '<input type="search" class="aym-pa-toolbar__input aym-pa-toolbar__search" data-pa="q" value="' + esc2(PA.q) + '" placeholder="' + T('સભ્ય શોધો') + '">' +
      '<button type="button" class="aym-dbtn" data-pa="csv"><i class="fas fa-file-excel"></i> ' + T('Excel') + '</button>' +
      '<button type="button" class="aym-dbtn pri" data-pa="print"><i class="fas fa-print"></i> ' + T('પ્રિન્ટ') + '</button></div>';
  }

  function paRender() {
    if (!paMount()) return;
    PA.tab = paNormalizeTab(PA.tab);
    var admin = !isPartyRole();
    var pickWrap = document.getElementById('paPartyPickWrap');
    var pick = document.getElementById('paPartyPick');
    var allBtn = document.getElementById('paAllBtn');
    var pid = paPid();
    if (pickWrap) pickWrap.classList.toggle('is-hidden', !admin);
    if (allBtn) allBtn.classList.toggle('is-hidden', !admin);
    if (admin) {
      if (pick) {
        pick.innerHTML = '<option value="">— ' + T('બધા સભ્યો') + ' —</option>' + partiesArr().map(function (p) {
          return '<option value="' + esc2(p.id) + '">' + esc2(p.name) + (p.mobile ? ' · ' + esc2(p.mobile) : '') + '</option>';
        }).join('');
        pick.value = PA.pid;
      }
    }
    var ledgers = paLedgers();
    var bar = document.getElementById('paTabBar');
    if (bar) {
      bar.setAttribute('data-no-i18n', '');
      var tabsHtml = '<button type="button" class="aym-pa-tab' + (PA.tab === 'summary' ? ' active' : '') + '" data-tab="summary">' + T('બધા લેજર') +
        '<span class="c">' + ledgers.length + '</span></button>';
      tabsHtml += ledgers.map(function (l) {
        var n = paRowsForLedger(l, pid).length;
        return '<button type="button" class="aym-pa-tab' + (PA.tab === l.key ? ' active' : '') + '" data-tab="' + esc2(l.key) + '">' +
          esc2(l.name) + '<span class="c">' + n + '</span></button>';
      }).join('');
      bar.innerHTML = tabsHtml;
    }
    var body = document.getElementById('paTabBody');
    if (!body) return;
    body.setAttribute('data-no-i18n', '');
    if (isPartyRole() && !pid) {
      body.innerHTML = '<div class="aym-pa-empty aym-pa-empty--unlinked">તમારું સભ્ય ખાતું આ લોગિન સાથે જોડાયેલું નથી — એડમિનને પૂછો.</div>';
      return;
    }
    if (PA.tab === 'summary') body.innerHTML = paSummaryHtml(pid);
    else body.innerHTML = paToolbarHtml() + paLedgerDetailHtml(paLedgerByKey(PA.tab), pid);
  }

  function paMount() {
    var modal = document.getElementById('partyAccountsModal');
    if (!modal) return false;
    var inner = modal.querySelector('.modal');
    if (!inner) return false;
    if (inner.dataset.aymPa === '1') return true;
    inner.dataset.aymPa = '1';
    var legacy = document.getElementById('partyAccountsBody');
    if (legacy) { legacy.id = 'paLegacyBody'; legacy.classList.add('is-hidden'); }
    var top = document.getElementById('paTopBar');
    if (!top) return false;
    top.setAttribute('data-no-i18n', '');
    top.innerHTML =
      '<div id="paPartyPickWrap" class="aym-pa-party-pick-wrap is-hidden">' +
      '<select id="paPartyPick" class="aym-pa-party-pick-select aym-pa-party-pick-select--compact"><option value="">— બધા સભ્યો —</option></select></div>' +
      '<button type="button" class="btn btn-sm is-hidden" id="paAllBtn"><i class="fas fa-users"></i> ' + T('બધા સભ્યો') + '</button>' +
      '<button type="button" class="btn btn-sm" id="paCsvBtn" title="Excel"><i class="fas fa-file-excel"></i> ' + T('Excel') + '</button>' +
      '<button type="button" class="btn btn-sm" id="paPrintBtn" title="' + T('પ્રિન્ટ') + '"><i class="fas fa-print"></i> ' + T('પ્રિન્ટ') + '</button>';
    var tabs = document.createElement('div');
    tabs.className = 'aym-pa-tabs';
    tabs.id = 'paTabBar';
    tabs.setAttribute('data-no-i18n', '');
    var body = document.createElement('div');
    body.id = 'paTabBody';
    top.parentNode.insertBefore(tabs, top.nextSibling);
    top.parentNode.insertBefore(body, tabs.nextSibling);
    top.addEventListener('change', function (ev) {
      if (ev.target && ev.target.id === 'paPartyPick') { PA.pid = ev.target.value || ''; PA.all = false; paRender(); }
    });
    top.addEventListener('click', function (ev) {
      var b = ev.target.closest('button');
      if (!b) return;
      if (b.id === 'paAllBtn') { PA.pid = ''; PA.all = false; paRender(); }
      if (b.id === 'paPrintBtn') paPrint();
      if (b.id === 'paCsvBtn') paCsv();
    });
    tabs.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-tab]');
      if (!b) return;
      PA.tab = b.getAttribute('data-tab');
      PA.all = false;
      paRender();
    });
    body.addEventListener('click', function (ev) {
      if (window.AYM_MEMBER_FEE && typeof window.AYM_MEMBER_FEE.handleScopedClick === 'function' &&
          window.AYM_MEMBER_FEE.handleScopedClick(ev, function () { paRender(); })) {
        return;
      }
      var b = ev.target.closest('[data-pa]');
      if (!b) return;
      var a = b.getAttribute('data-pa');
      if (a === 'print') paPrint();
      if (a === 'csv') paCsv();
      if (a === 'all') { PA.all = !PA.all; paRender(); }
      if (a === 'tab') { PA.tab = b.getAttribute('data-tab') || 'summary'; PA.all = false; paRender(); }
      if (a === 'openrec') {
        var rid = b.getAttribute('data-id');
        if (rid && typeof openModuleDetail === 'function') { try { openModuleDetail(rid); } catch (_) {} }
      }
      if (a === 'openent') {
        var eid = b.getAttribute('data-id');
        if (eid && typeof viewEntryDetail === 'function') { try { viewEntryDetail(eid); } catch (_) {} }
      }
      if (a === 'openmod') {
        var mid = b.getAttribute('data-id');
        if (mid) {
          try { if (typeof closePartyAccounts === 'function') closePartyAccounts(); } catch (_) {}
          try { if (typeof sidebarAction === 'function') sidebarAction('module:' + mid); } catch (_) {}
        }
      }
    });
    body.addEventListener('change', function (ev) {
      var f = ev.target.getAttribute && ev.target.getAttribute('data-pa');
      if (f === 'from' || f === 'to') { PA[f] = ev.target.value; paRender(); }
    });
    body.addEventListener('input', function (ev) {
      if (ev.target.getAttribute && ev.target.getAttribute('data-pa') === 'q') {
        PA.q = ev.target.value;
        clearTimeout(body.__qT);
        body.__qT = setTimeout(function () { paRender(); var q = document.querySelector('#paTabBody [data-pa="q"]'); if (q) { q.focus(); var v = q.value; q.value = ''; q.value = v; } }, 280);
      }
    });
    return true;
  }

  function paPrint() {
    var src = document.getElementById('paTabBody');
    if (!src) return;
    var clone = src.cloneNode(true);
    Array.prototype.forEach.call(clone.querySelectorAll('[data-noprint],button'), function (el) { el.remove(); });
    var host = document.createElement('div');
    host.className = 'aym-pa-print-host';
    host.setAttribute('data-no-i18n', '');
    host.innerHTML = '<div class="aym-pa-print-title">' + esc2(paTitle()) + '</div>' +
      '<div class="aym-pa-print-subtitle">' + esc2(paSubtitle()) + '</div>';
    host.appendChild(clone);
    document.body.appendChild(host);
    try {
      if (window.LedgerPrintCore && window.LedgerPrintCore.runPrint) window.LedgerPrintCore.runPrint({ title: paTitle(), subtitle: paSubtitle(), sources: [clone], officialForm: false });
      else window.print();
    } catch (e) { try { window.print(); } catch (e2) {} }
    setTimeout(function () { try { host.remove(); } catch (e) {} }, 8000);
  }

  function paCsv() {
    var pid = paPid();
    var rows = [];
    if (PA.tab === 'summary') {
      rows.push(['લેજર', 'પ્રકાર', 'નોંધ', 'જમા / વસૂલ', 'જાવક / આપેલ', 'બાકી']);
      paLedgers().forEach(function (l) {
        var list = paRowsForLedger(l, pid);
        if (!list.length) return;
        var inc = l.kind === 'module'
          ? sumBy(list, function (x) { return x.paid; })
          : sumBy(list, function (x) { return x.type === 'income' ? x.amount : 0; });
        var exp = l.kind === 'module'
          ? sumBy(list, function (x) { return x.amount; })
          : sumBy(list, function (x) { return x.type !== 'income' ? x.amount : 0; });
        var bal = l.kind === 'module' ? sumBy(list, function (x) { return x.out; }) : (inc - exp);
        rows.push([l.name, l.kind === 'module' ? 'વિભાગ લેજર' : (l.type === 'income' ? 'જમા લેજર' : 'જાવક લેજર'), String(list.length), inc.toFixed(2), exp.toFixed(2), bal.toFixed(2)]);
      });
      downloadCsv('હિસાબ_લેજર_સારાંશ_' + today(), rows);
      return;
    }
    var ledger = paLedgerByKey(PA.tab);
    if (!ledger) return;
    var filtered = paFilterByDate(paRowsForLedger(ledger, pid), function (x) { return x.date; });
    if (ledger.kind === 'module') {
      rows.push(['તારીખ', 'સભ્ય', 'વિગત', 'રકમ', 'ચૂકવેલ', 'બાકી', 'સ્થિતિ']);
      filtered.forEach(function (x) {
        rows.push([x.date || '', paPartyName(x.partyId), x.remarks || ledger.name, x.amount.toFixed(2), x.paid.toFixed(2), x.out.toFixed(2), x.out <= 0.005 ? 'પૂર્ણ' : 'ચાલુ']);
      });
      rows.push([]);
      rows.push(['કુલ', '', '', sumBy(filtered, function (x) { return x.amount; }).toFixed(2), sumBy(filtered, function (x) { return x.paid; }).toFixed(2), sumBy(filtered, function (x) { return x.out; }).toFixed(2), '']);
    } else {
      rows.push(['તારીખ', 'સભ્ય', 'વિગત', 'ચુકવણી', 'રકમ']);
      filtered.forEach(function (x) {
        rows.push([x.date || '', paPartyName(x.partyId), x.remarks || ledger.name, x.paymentMode || '', x.amount.toFixed(2)]);
      });
      rows.push([]);
      rows.push(['કુલ', '', '', '', sumBy(filtered, function (x) { return x.amount; }).toFixed(2)]);
    }
    downloadCsv('હિસાબ_' + String(ledger.name || 'લેજર').replace(/\s+/g, '_') + '_' + today(), rows);
  }

  /* ---------------------------------------------------------------- *
   * 14) ડેટા-ચેક — વિતરણની તપાસ (P2 #15)                              *
   * ---------------------------------------------------------------- */
  var DC = { scope: '', data: null };

  function dcInScope(scope) {
    var mids = {};
    distModules().forEach(function (m) { if (!scope || m.id === scope) mids[m.id] = 1; });
    return recs().filter(function (r) { return r && mids[r.moduleId]; });
  }

  function dcBuild(scope) {
    var R = dcInScope(scope);
    var E = ents();
    var byId = {};
    E.forEach(function (e) { if (e && e.id) byId[e.id] = e; });
    var modsIn = {};
    distModules().forEach(function (m) { if (!scope || m.id === scope) modsIn[m.id] = m; });
    var tests = [];

    /* 1. ઓર્ફન રેકોર્ડ */
    var orphan = R.filter(function (r) { return !r.expenseEntryId || !byId[r.expenseEntryId]; });
    tests.push({
      key: 'orphan', level: 'danger', icon: 'fa-unlink',
      title: 'ઓર્ફન રેકોર્ડ — લેજર એન્ટ્રી નથી',
      hint: 'વિભાગમાં રેકોર્ડ દેખાય છે પણ લેજરમાં એની જાવક એન્ટ્રી નથી — હિસાબ મળતો નથી.',
      items: orphan.map(function (r) {
        return {
          id: r.id, party: (getPartyX(r.partyId) || {}).name || '—', date: r.date || r.loanDate, amount: Number(r.amount) || 0,
          mod: (getMod(r.moduleId) || {}).name || '',
          btns: [
            { label: 'એન્ટ્રી ફરી જોડો', icon: 'fa-link', cls: 'pri', fix: ['orphan', r.id, ''] },
            { label: 'ડિલીટ કરો', icon: 'fa-trash', fix: ['delrec', r.id, ''] }
          ]
        };
      })
    });

    /* 2. દંડ ઘૂસ્યો */
    var pen = R.filter(function (r) {
      return Number(r.penaltyPercent || 0) > 0 || Number(r.fileCharge || 0) > 0 || r.fileChargeEntryId ||
        (r.payments || []).some(function (p) { return p && (p.paymentType === 'penalty' || p.penaltyKey); });
    });
    tests.push({
      key: 'penalty', level: 'warn', icon: 'fa-gavel',
      title: 'દંડ કે લોન-ફી વિતરણમાં ઘૂસ્યાં',
      hint: 'વિતરણમાં દંડ (20%) કે ફાઇલ ચાર્જ લાગુ ન પડે — એ ફક્ત લોનમાં જ રહે.',
      items: pen.map(function (r) {
        var pct = Number(r.penaltyPercent || 0);
        var penPays = (r.payments || []).filter(function (p) { return p && (p.paymentType === 'penalty' || p.penaltyKey); }).length;
        return {
          id: r.id, party: (getPartyX(r.partyId) || {}).name || '—', date: r.date || r.loanDate, amount: Number(r.amount) || 0,
          extra: [pct ? 'દંડ ' + pct + '%' : '', penPays ? penPays + ' દંડ ચુકવણી' : '', Number(r.fileCharge || 0) > 0 ? 'ફાઇલ ચાર્જ ' + money(r.fileCharge) : ''].filter(Boolean).join(' · '),
          btns: [
            { label: 'દંડ/ફી 0 કરો', icon: 'fa-broom', cls: 'pri', fix: ['nopenalty', r.id, ''] },
            { label: 'વિગત', icon: 'fa-eye', fix: ['open', r.id, ''] }
          ]
        };
      })
    });

    /* 3. બમણી ગણતરી */
    var byCat = {};
    Object.keys(modsIn).forEach(function (k) {
      var m = modsIn[k];
      if (m.givenCatId) byCat[m.givenCatId] = m;
      if (m.recoveryCatId) byCat[m.recoveryCatId] = m;
    });
    var dbl = [];
    E.forEach(function (e) {
      if (!e || e.linkedRecordId || !byCat[e.categoryId]) return;
      var hit = R.find(function (r) {
        return r.partyId === e.partyId && String(r.date || r.loanDate) === String(e.date) && Math.abs((Number(r.amount) || 0) - (Number(e.amount) || 0)) < 0.005;
      });
      if (hit) dbl.push({ e: e, r: hit, m: byCat[e.categoryId] });
    });
    tests.push({
      key: 'double', level: 'warn', icon: 'fa-clone',
      title: 'બમણી ગણતરી — રેકોર્ડ + એન્ટ્રી બંને ગણાય',
      hint: 'આપવાની કેટેગરીની એન્ટ્રી રેકોર્ડ સાથે જોડાયેલી નથી, એટલે રકમ બે વાર ગણાય છે.',
      items: dbl.map(function (x) {
        return {
          id: x.e.id, recId: x.r.id, party: (getPartyX(x.e.partyId) || {}).name || '—', date: x.e.date, amount: Number(x.e.amount) || 0,
          extra: x.m.name,
          btns: [
            { label: 'રેકોર્ડ સાથે જોડો', icon: 'fa-link', cls: 'pri', fix: ['relink', x.e.id, x.r.id] },
            { label: 'એન્ટ્રી ડિલીટ કરો', icon: 'fa-trash', fix: ['delentry', x.e.id, ''] }
          ]
        };
      })
    });

    /* 4. કેટેગરી ખૂટે */
    var missCat = [];
    Object.keys(modsIn).forEach(function (k) {
      var m = modsIn[k];
      if (m.givenCatId && !getCatX(m.givenCatId)) missCat.push({ m: m, kind: 'given' });
      if (m.recoveryCatId && !getCatX(m.recoveryCatId)) missCat.push({ m: m, kind: 'recovery' });
    });
    tests.push({
      key: 'cat', level: 'danger', icon: 'fa-tags',
      title: 'કેટેગરી ખૂટે છે',
      hint: 'વિભાગ સાથે જોડાયેલી કેટેગરી ડિલીટ થઈ ગઈ — નવી એન્ટ્રી બની શકશે નહીં.',
      items: missCat.map(function (x) {
        return {
          id: x.m.id, kind: x.kind, party: x.m.name, extra: (x.kind === 'given' ? 'આપવાની' : 'વસૂલાતની') + ' કેટેગરી મળતી નથી',
          btns: [
            { label: 'કેટેગરી ફરી બનાવો', icon: 'fa-wand-magic-sparkles', cls: 'pri', fix: ['mkat', x.m.id, x.kind] },
            { label: 'વિભાગ બદલો', icon: 'fa-sliders', fix: ['settings', '', ''] }
          ]
        };
      })
    });

    /* 5. સમાન રકમ + તારીખ */
    var dup = [];
    R.forEach(function (r, i) {
      R.slice(i + 1).forEach(function (r2) {
        if (r.partyId === r2.partyId && String(r.date || r.loanDate) === String(r2.date || r2.loanDate) && Math.abs((Number(r.amount) || 0) - (Number(r2.amount) || 0)) < 0.005) {
          dup.push([r, r2]);
        }
      });
    });
    tests.push({
      key: 'same', level: 'info', icon: 'fa-copy',
      title: 'સમાન રકમ અને તારીખ',
      hint: 'એક જ સભ્યને એ જ દિવસે એ જ રકમ — ખોટી રીતે બે વાર નોંધાઈ હોઈ શકે.',
      items: dup.map(function (pair) {
        var r = pair[0], r2 = pair[1];
        return {
          id: r.id, id2: r2.id, party: (getPartyX(r.partyId) || {}).name || '—', date: r.date || r.loanDate, amount: Number(r.amount) || 0,
          extra: '×2',
          btns: [
            { label: 'તપાસો', icon: 'fa-eye', cls: 'pri', fix: ['open', r.id, ''] },
            { label: 'બીજો ડિલીટ કરો', icon: 'fa-trash', fix: ['delrec', r2.id, ''] }
          ]
        };
      })
    });

    /* 6. રકમ 0 / નકારાત્મક */
    var badAmt = R.filter(function (r) {
      return !(Number(r.amount) > 0) || (r.payments || []).some(function (p) { return p && !(Number(p.amount) > 0); });
    });
    tests.push({
      key: 'amount', level: 'danger', icon: 'fa-circle-exclamation',
      title: 'રકમ 0 કે નકારાત્મક',
      hint: 'રકમ 0 કે ઋણ હોય તો રેકોર્ડ/ચુકવણી ખોટી ગણાય.',
      items: badAmt.map(function (r) {
        return {
          id: r.id, party: (getPartyX(r.partyId) || {}).name || '—', date: r.date || r.loanDate, amount: Number(r.amount) || 0,
          btns: [{ label: 'તપાસો', icon: 'fa-eye', cls: 'pri', fix: ['open', r.id, ''] }]
        };
      })
    });

    /* 7. વધારે ચૂકવેલ */
    var over = R.filter(function (r) { return paidOf(r) > (Number(r.amount) || 0) + 0.005; });
    tests.push({
      key: 'over', level: 'warn', icon: 'fa-arrow-trend-up',
      title: 'બાકી કરતાં વધારે ચૂકવેલ',
      hint: 'ચૂકવેલ રકમ કુલ રકમ કરતાં વધારે છે — ચુકવણી ખોટી નોંધાઈ હોઈ શકે.',
      items: over.map(function (r) {
        return {
          id: r.id, party: (getPartyX(r.partyId) || {}).name || '—', date: r.date || r.loanDate, amount: Number(r.amount) || 0,
          extra: 'ચૂકવેલ ' + money(paidOf(r)),
          btns: [{ label: 'તપાસો', icon: 'fa-eye', cls: 'pri', fix: ['open', r.id, ''] }]
        };
      })
    });

    /* 8. રસીદ વગરની ચુકવણી */
    var noRec = [];
    R.forEach(function (r) {
      (r.payments || []).forEach(function (p) {
        if (p && (!p.incomeEntryId || !byId[p.incomeEntryId])) noRec.push({ r: r, p: p });
      });
    });
    tests.push({
      key: 'receipt', level: 'danger', icon: 'fa-receipt',
      title: 'રસીદ વગરની ચુકવણી',
      hint: 'ચુકવણી નોંધાઈ છે પણ લેજરમાં એની આવક એન્ટ્રી નથી.',
      items: noRec.map(function (x) {
        return {
          id: x.r.id, pid: x.p.id, party: (getPartyX(x.r.partyId) || {}).name || '—', date: x.p.date || x.r.date, amount: Number(x.p.amount) || 0,
          btns: [
            { label: 'આવક એન્ટ્રી બનાવો', icon: 'fa-file-invoice', cls: 'pri', fix: ['mkreceipt', x.r.id, x.p.id] },
            { label: 'જુઓ', icon: 'fa-eye', fix: ['open', x.r.id, ''] }
          ]
        };
      })
    });

    var attn = tests.filter(function (t) { return t.items.length; }).length;
    return { tests: tests, records: R.length, passed: tests.length - attn, attn: attn, fixes: tests.reduce(function (s, t) { return s + t.items.length; }, 0) };
  }

  function dcChip(txt, tone) {
    return '<span class="aym-dist-check-chip aym-dist-check-chip--' + tone + '">' + txt + '</span>';
  }
  function dcTestHtml(t) {
    var tone = t.level === 'danger' ? 'danger' : t.level === 'warn' ? 'warn' : 'info';
    var icon = tone === 'info' ? 'i' : '⚠';
    var rows = t.items.map(function (it) {
      var bits = '<b>' + esc2(it.party || '—') + '</b>';
      if (it.date) bits += ' · ' + fdate(it.date);
      if (it.amount) bits += ' · ' + money(it.amount);
      if (it.extra) bits += ' · ' + esc2(it.extra);
      var btns = (it.btns || []).map(function (b) {
        var f = b.fix || ['', '', ''];
        return `<button type="button" class="aym-dbtn${b.cls === 'pri' ? ' pri' : ''}" data-aym-click="5bb41f55" data-aym-args="${encodeURIComponent(JSON.stringify([f[0], f[1], f[2]]))}"><i class="fas ${b.icon}"></i> ${b.label}</button>`;
      }).join('');
      return '<div class="aym-dist-check-test__item">' +
        '<div class="aym-dist-check-test__detail">' + bits + '</div>' +
        '<div class="aym-dist-check-test__actions">' + btns + '</div></div>';
    }).join('');
    return '<div class="aym-dist-check-test" data-dc="' + t.key + '">' +
      '<div class="aym-dist-check-test__header">' +
      '<span class="aym-dist-check-test__icon aym-dist-check-test__icon--' + tone + '">' + icon + '</span>' +
      '<div class="aym-dist-check-test__content"><div class="aym-dist-check-test__title">' + esc2(t.title) +
      ' <span class="aym-dist-check-test__count aym-dist-check-test__count--' + tone + '">' + t.items.length + ' રેકોર્ડ</span></div>' +
      '<div class="aym-dist-check-test__hint">' + esc2(t.hint) + '</div></div></div>' +
      rows + '</div>';
  }

  function dcRender() {
    if (!canManage() || !canSeeAll()) return;
    var D = dcBuild(DC.scope);
    DC.data = D;
    var box = document.getElementById('aymCheckBody');
    var chips = document.getElementById('aymCheckChips');
    if (!box) return;
    if (chips) chips.innerHTML =
      dcChip('કુલ રેકોર્ડ ' + D.records, 'records') +
      dcChip('✓ ચેક પાસ ' + D.passed, 'passed') +
      dcChip('ધ્યાન આપો ' + D.attn, 'attention') +
      dcChip('સુધારો સૂચવ્યો ' + D.fixes, 'fixes');
    var bad = D.tests.filter(function (t) { return t.items.length; });
    var good = D.tests.filter(function (t) { return !t.items.length; });
    box.innerHTML = (bad.length ? bad.map(dcTestHtml).join('')
      : '<div class="aym-dist-check-empty">✅ બધા 8 ચેક પાસ — વિતરણનો ડેટા સાફ છે.</div>') +
      (good.length ? '<div class="aym-dist-check-passed-list"><b>પાસ થયેલા:</b> ' +
        good.map(function (t) { return esc2(t.title.split(' — ')[0]); }).join(' · ') + '</div>' : '') +
      '<div class="aym-dist-check-footer">' +
      '<b>ચેક શું જુએ છે:</b> ① ઓર્ફન રેકોર્ડ ② દંડ ઘૂસ્યો ③ બમણી ગણતરી ④ કેટેગરી ખૂટે ⑤ સમાન રકમ–તારીખ ⑥ રકમ 0 કે નકારાત્મક ⑦ વધારે ચૂકવેલ ⑧ રસીદ વગરની ચુકવણી.<br>' +
      '<b>ક્યાં મળશે:</b> સેટિંગ → ડેટા અને બેકઅપ → “ડેટા ચેક”, અથવા વિતરણ વિભાગની ઉપરની પટ્ટીમાં “ચેક”.</div>';
  }

  function dcModal() {
    var ov = document.getElementById('aymCheckModal');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.className = 'modal-overlay is-hidden';
    ov.id = 'aymCheckModal';
    ov.innerHTML = '<div class="modal aym-dist-check-modal" data-no-i18n>' +
      '<button class="modal-close" data-aym-click="8457ada1"><i class="fas fa-times"></i></button>' +
      '<h3 class="aym-dist-check-modal__heading"><i class="fas fa-stethoscope"></i> ડેટા ચેક — વિતરણ વિભાગ</h3>' +
      '<div class="aym-dist-check-modal__intro">ઓર્ફન, દંડ, બમણી ગણતરી, કેટેગરી, રકમ અને રસીદ — બધું એક જગ્યાએ.<span id="aymCheckScope" class="aym-dist-check-modal__scope"></span></div>' +
      '<div id="aymCheckChips" class="aym-dist-check-modal__chips"></div>' +
      '<div id="aymCheckBody" class="aym-dist-check-modal__body"></div>' +
      '<div class="modal-actions aym-dist-check-modal__actions">' +
      '<button type="button" class="btn btn-sm" data-aym-click="862f8478"><i class="fas fa-rotate"></i> ફરી તપાસો</button>' +
      '<button type="button" class="btn btn-sm" data-aym-click="4c9cb285"><i class="fas fa-file-excel"></i> Excel</button>' +
      '<button type="button" class="btn btn-sm" data-aym-click="5226feba"><i class="fas fa-print"></i> પ્રિન્ટ</button>' +
      '<button type="button" class="btn btn-ghost btn-sm aym-dist-check-modal__close" data-aym-click="8457ada1">બંધ કરો</button>' +
      '</div></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (ev) { if (ev.target === ov) ov.classList.add('is-hidden'); });
    return ov;
  }

  function dcOpen(scope) {
    if (!canManage() || !canSeeAll()) return toast('🔒 ફક્ત એડમિન');
    DC.scope = scope || '';
    var ov = dcModal();
    var sc = document.getElementById('aymCheckScope');
    if (sc) sc.textContent = scope ? ' · ' + ((getMod(scope) || {}).name || '') : ' · બધા વિભાગ';
    dcRender();
    ov.classList.remove('is-hidden');
  }

  function dcAfterChange() {
    persist();
    try { if (currentModuleId) { var m = getMod(currentModuleId); if (isDistModule(m)) renderDistModule(m); } } catch (e) {}
    try { if (document.getElementById('paTabBody')) paRender(); } catch (e) {}
    try { refreshEntryViews(); } catch (e) {}
    dcRender();
  }

  function dcFix(kind, a, b) {
    if (!canManage()) return toast('🔒 ફક્ત એડમિન');
    if (kind === 'open') { return dcOpen2(a); }
    if (kind === 'settings') {
      try { document.getElementById('aymCheckModal').classList.add('is-hidden'); } catch (e) {}
      try { openSettings(); } catch (e) {}
      return;
    }
    if (kind === 'orphan') {
      var r = recs().find(function (x) { return x.id === a; });
      if (!r) return;
      reconnectOrphan(r);
      setTimeout(dcAfterChange, 120);
      return;
    }
    if (kind === 'delrec') {
      var r2 = recs().find(function (x) { return x.id === a; });
      if (!r2) return;
      deleteDistRecord(r2);
      setTimeout(dcAfterChange, 200);
      return;
    }
    if (kind === 'nopenalty') {
      var r3 = recs().find(function (x) { return x.id === a; });
      if (!r3) return;
      r3.penaltyPercent = 0;
      r3.fileCharge = 0;
      if (r3.fileChargeEntryId) {
        entries = ents().filter(function (e) { return e.id !== r3.fileChargeEntryId; });
        r3.fileChargeEntryId = null;
      }
      (r3.payments || []).forEach(function (p) { if (p && (p.paymentType === 'penalty' || p.penaltyKey)) { p.paymentType = 'auto'; p.penaltyKey = null; p.installmentNum = null; } });
      pushHistory(r3, 'cleanup', 'દંડ/ફી દૂર કરી');
      dcAfterChange();
      toast('🧹 દંડ/ફી 0 કરી');
      return;
    }
    if (kind === 'relink') {
      var e1 = ents().find(function (x) { return x.id === a; });
      var r4 = recs().find(function (x) { return x.id === b; });
      if (!e1 || !r4) return;
      var real = r4.expenseEntryId && ents().some(function (x) { return x.id === r4.expenseEntryId; });
      if (real && r4.expenseEntryId !== e1.id) {
        entries = ents().filter(function (x) { return x.id !== e1.id; });
        toast('🗑️ બમણી એન્ટ્રી ડિલીટ થઈ');
      } else {
        e1.linkedRecordId = r4.id; e1.linkedType = 'module_given'; e1.linkedModuleId = r4.moduleId;
        r4.expenseEntryId = e1.id; r4.orphaned = false; delete r4.orphanedAt;
        pushHistory(r4, 'reconnect', 'એન્ટ્રી ફરી જોડાઈ');
        toast('🔗 એન્ટ્રી રેકોર્ડ સાથે જોડાઈ');
      }
      dcAfterChange();
      return;
    }
    if (kind === 'delentry') {
      var e2 = ents().find(function (x) { return x.id === a; });
      if (!e2) return;
      if (!confirm('આ એન્ટ્રી ડિલીટ કરવી?')) return;
      entries = ents().filter(function (x) { return x.id !== e2.id; });
      dcAfterChange();
      toast('🗑️ એન્ટ્રી ડિલીટ થઈ');
      return;
    }
    if (kind === 'mkat') {
      var m0 = getMod(a);
      if (!m0) return;
      var nm = (b === 'given' ? m0.name + ' આપેલ' : m0.name + ' વસૂલાત');
      var cat = { id: uid2(), name: nm, type: b === 'given' ? 'expense' : 'income' };
      cats().push(cat);
      if (b === 'given') m0.givenCatId = cat.id; else m0.recoveryCatId = cat.id;
      persist();
      try { renderSettingsCategories(); } catch (e) {}
      dcAfterChange();
      toast('✅ કેટેગરી “' + nm + '” બની અને જોડાઈ');
      return;
    }
    if (kind === 'mkreceipt') {
      var r5 = recs().find(function (x) { return x.id === a; });
      var pay = r5 && (r5.payments || []).find(function (x) { return x.id === b; });
      if (!r5 || !pay) return;
      var m1 = getMod(r5.moduleId);
      var rc = m1 && getCatX(m1.recoveryCatId);
      if (!rc) return toast('⚠️ વસૂલાતની કેટેગરી મળી નથી');
      var incId = uid2();
      ents().push({
        id: incId, date: pay.date || today(), partyId: r5.partyId, type: 'income', categoryId: rc.id, amount: Number(pay.amount) || 0,
        accountType: (pay.paymentMode && pay.paymentMode !== 'Cash') ? 'bank' : 'cash', paymentMode: pay.paymentMode || 'Cash', voucherNo: '',
        remarks: '🎁 ' + rc.name + (pay.remarks ? ' — ' + pay.remarks : ''),
        linkedRecordId: r5.id, linkedPaymentId: pay.id, linkedType: 'module_recovery', linkedModuleId: r5.moduleId
      });
      pay.incomeEntryId = incId;
      pushHistory(r5, 'repair', 'ચુકવણીની આવક એન્ટ્રી ફરી બની');
      dcAfterChange();
      toast('🧾 આવક એન્ટ્રી બની');
      return;
    }
  }
  function dcOpen2(id) {
    try { document.getElementById('aymCheckModal').classList.add('is-hidden'); } catch (e) {}
    try { openModuleDetail(id); } catch (e) { toast('⚠️ રેકોર્ડ મળ્યો નથી'); }
  }

  function dcCsvRows() {
    var D = DC.data || dcBuild(DC.scope);
    var rows = [['ચેક', 'સ્થિતિ', 'સભ્ય/વિભાગ', 'તારીખ', 'રકમ', 'વિગત']];
    D.tests.forEach(function (t) {
      if (!t.items.length) { rows.push([t.title, 'પાસ', '', '', '', '']); return; }
      t.items.forEach(function (it) {
        rows.push([t.title, 'ધ્યાન આપો', it.party || '', it.date || '', it.amount ? Number(it.amount).toFixed(2) : '', it.extra || '']);
      });
    });
    rows.push([]);
    rows.push(['કુલ રેકોર્ડ', D.records, 'ચેક પાસ', D.passed, 'ધ્યાન આપો', D.attn]);
    return rows;
  }
  function dcCsv() { if (!canManage() || !canSeeAll()) return; downloadCsv('ડેટા_ચેક_' + today(), dcCsvRows()); }
  function dcPrint() {
    if (!canManage() || !canSeeAll()) return;
    var body = document.getElementById('aymCheckBody');
    if (!body) return;
    var clone = body.cloneNode(true);
    Array.prototype.forEach.call(clone.querySelectorAll('button'), function (b) { b.remove(); });
    var host = document.createElement('div');
    host.className = 'aym-dist-check-print-source';
    host.setAttribute('data-no-i18n', '');
    host.innerHTML = '<div class="aym-dist-check-print-title">ડેટા ચેક — વિતરણ વિભાગ</div>' +
      '<div class="aym-dist-check-print-subtitle">' + fdate(today()) + (DC.scope ? ' · ' + esc2((getMod(DC.scope) || {}).name || '') : ' · બધા વિભાગ') + '</div>';
    host.appendChild(clone);
    document.body.appendChild(host);
    try {
      if (window.LedgerPrintCore && window.LedgerPrintCore.runPrint) window.LedgerPrintCore.runPrint({ title: 'ડેટા ચેક — વિતરણ', subtitle: fdate(today()), sources: [clone], officialForm: false });
      else window.print();
    } catch (e) { try { window.print(); } catch (e2) {} }
    setTimeout(function () { try { host.remove(); } catch (e) {} }, 7000);
  }

  function installDataCheckCard() {
    var host = document.querySelector('#settingsData .settings-panel-scroll');
    if (!host || document.getElementById('aymDataCheckCard')) return;
    var card = document.createElement('div');
    card.className = 'preference-card aym-dist-check-settings-card';
    card.id = 'aymDataCheckCard';
    card.innerHTML = '<h3><i class="fas fa-stethoscope aym-dist-check-settings-card__icon"></i> ડેટા ચેક — વિતરણ</h3>' +
      '<p>ઓર્ફન રેકોર્ડ, દંડ ઘૂસ્યો, બમણી ગણતરી, કેટેગરી ખૂટે, સમાન રકમ–તારીખ, રકમ 0, વધારે ચૂકવેલ અને રસીદ વગરની ચુકવણી — એક ક્લિકે તપાસો અને સુધારો.</p>' +
      '<div class="aym-dist-check-settings-card__actions">' +
      '<button type="button" class="btn btn-primary btn-sm" data-aym-click="21ddf905"><i class="fas fa-stethoscope"></i> ડેટા ચેક ચલાવો</button></div>';
    host.insertBefore(card, host.firstChild);
  }

  function installDataCheckHooks() {
    try { installDataCheckCard(); } catch (e) {}
    wrapWin('openSettings', function (p) {
      return function () { var r = p.apply(this, arguments); setTimeout(function () { try { installDataCheckCard(); } catch (e) {} }, 80); return r; };
    });
    try {
      var sm = document.getElementById('settingsModal');
      if (sm && !sm.__aymDC) {
        sm.__aymDC = 1;
        sm.addEventListener('click', function () { setTimeout(function () { try { installDataCheckCard(); } catch (e) {} }, 60); });
      }
    } catch (e) {}
    setTimeout(function () { try { installDataCheckCard(); } catch (e) {} }, 1400);
  }

  window.aymDistCheck = function (mid) { dcOpen(mid || ''); };
  window.aymDistCheckRun = function () { dcRender(); toast('🔄 ફરી તપાસ્યું'); };
  window.aymDistCheckClose = function () { try { document.getElementById('aymCheckModal').classList.add('is-hidden'); } catch (e) {} };
  window.aymDistCheckCsv = dcCsv;
  window.aymDistCheckPrint = dcPrint;
  window.aymDistCheckFix = dcFix;

  function distDataCheck(mid) { dcOpen(mid || ""); }

  /* ---------------------------------------------------------------- *
   * 13) hooks + boot                                                  *
   * ---------------------------------------------------------------- */
  function wrapWin(name, make) {
    var prev = window[name];
    if (typeof prev !== 'function') return;
    var w = make(prev);
    w.__aymDist = true;
    window[name] = w;
  }

  function installModuleHooks() {
    var ACC = null;
    try { ACC = (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.accounts) || null; } catch (e) { ACC = null; }
    if (ACC && typeof ACC.renderCustomModuleTable === 'function' && !ACC.renderCustomModuleTable.__aymDist) {
      var origTable = ACC.renderCustomModuleTable;
      var wt = function () {
        var m = null;
        try { m = getMod(currentModuleId); } catch (e) {}
        if (isDistModule(m)) { try { renderDistModule(m); } catch (e) { console.warn('[dist] table', e); } return; }
        try { cleanDistChrome(); } catch (e) {}
        return origTable.apply(this, arguments);
      };
      wt.__aymDist = true;
      ACC.renderCustomModuleTable = wt;
    }
    if (ACC && typeof ACC.refreshEntryModulePanel === 'function' && !ACC.refreshEntryModulePanel.__aymDist) {
      var origPanel = ACC.refreshEntryModulePanel;
      var wp = function () {
        var r = origPanel.apply(this, arguments);
        try { decorateEntryPanel(); } catch (e) {}
        return r;
      };
      wp.__aymDist = true;
      ACC.refreshEntryModulePanel = wp;
    }
    wrapWin('openModuleForm', function (p) {
      return function () {
        var r = p.apply(this, arguments);
        try {
          var m = getMod(document.getElementById('moduleFormModuleId').value);
          if (isDistModule(m)) distFormChrome(m);
          else if (m && m.isLoanModule) distFillUi(m, false);
          else distFillHide();
        } catch (e) {}
        return r;
      };
    });
    wrapWin('editModuleRecord', function (p) {
      return function (id) {
        var r = p.apply(this, arguments);
        try {
          var rec = recs().find(function (x) { return x.id === id; });
          var m = rec && getMod(rec.moduleId);
          if (isDistModule(m)) distFormChrome(m);
          else if (m && m.isLoanModule) distFillUi(m, true);
          else distFillHide();
        } catch (e) {}
        return r;
      };
    });
    wrapWin('saveModuleRecord', function (p) {
      return function () {
        var m = null;
        try { m = getMod(document.getElementById('moduleFormModuleId').value); } catch (e) {}
        if (isDistModule(m)) return saveDistRecord();
        if (m && m.isLoanModule) {
          try {
            var pv = (document.getElementById('modulePartyInput').value || '').trim();
            var av = parseFloat(document.getElementById('moduleAmount').value);
            var dv = document.getElementById('moduleDate').value;
            var edt = (document.getElementById('moduleEditId').value || '');
            var pp = null;
            if (pv) { try { pp = findParty(pv); } catch (e) { pp = null; } }
            if (pp && av > 0 && !edt) {
              var dupL = recs().find(function (x) {
                return x && x.moduleId === m.id && x.partyId === pp.id &&
                  String(x.date || x.loanDate) === String(dv) && Math.abs((Number(x.amount) || 0) - av) < 0.005;
              });
              if (dupL && confirm('આ જ સભ્ય, તારીખ અને રકમ (' + money(av) + ') નો લોન રેકોર્ડ પહેલેથી છે.\n\nOK = જૂનો રેકોર્ડ ખોલો\nCancel = તેમ છતાં નવો બનાવો')) {
                try { closeModuleForm(); } catch (e) {}
                try { openModuleDetail(dupL.id); } catch (e) {}
                return;
              }
            }
          } catch (e) { console.warn('[loan-dup]', e); }
          var before = {};
          recs().forEach(function (x) { if (x && x.id) before[x.id] = 1; });
          var out = p.apply(this, arguments);
          try { loanFillAfterSave(m, before); } catch (e) { console.warn('[loan-fill]', e); }
          return out;
        }
        return p.apply(this, arguments);
      };
    });
    wrapWin('openModulePaymentForm', function (p) {
      return function (recordId) {
        var r = recs().find(function (x) { return x.id === recordId; });
        if (r && isDistRec(r)) return openDistPay(r);
        return p.apply(this, arguments);
      };
    });
    wrapWin('refreshModulePaymentTarget', function (p) {
      return function () {
        var el = document.getElementById('modulePayRecordId');
        var r = el ? recs().find(function (x) { return x.id === el.value; }) : null;
        if (r && isDistRec(r)) { var i = document.getElementById('modulePayTargetInfo'); if (i) i.textContent = ''; return; }
        return p.apply(this, arguments);
      };
    });
    wrapWin('saveModulePayment', function (p) {
      return function () {
        var el = document.getElementById('modulePayRecordId');
        var r = el ? recs().find(function (x) { return x.id === el.value; }) : null;
        if (r && isDistRec(r)) return saveDistPayment();
        return p.apply(this, arguments);
      };
    });
    wrapWin('openModuleDetail', function (p) {
      return function (id) {
        var r = recs().find(function (x) { return x.id === id; });
        if (r && isDistRec(r)) return openDistDetail(r);
        return p.apply(this, arguments);
      };
    });
    wrapWin('deleteModuleRecord', function (p) {
      return function (id) {
        var r = recs().find(function (x) { return x.id === id; });
        if (r && isDistRec(r)) return deleteDistRecord(r);
        return p.apply(this, arguments);
      };
    });
    /* keep the globally captured delete entry in sync (it is a direct ref) */
    installDeleteGuard();
  }

  function installPaHooks() {
    window.partyAccountsSelect = function (pid, tab) {
      PA.pid = pid || '';
      PA.all = false;
      if (tab) PA.tab = paNormalizeTab(tab);
      paRender();
    };
    window.openPartyAccounts = function (pid, tab) {
      try {
        PA.pid = pid || '';
        PA.all = false;
        PA.tab = tab ? paNormalizeTab(tab) : 'summary';
        var m = document.getElementById('partyAccountsModal');
        if (m) m.classList.remove('is-hidden');
        paRender();
        var sc = m && m.querySelector('.modal');
        if (sc) sc.scrollTop = 0;
      } catch (e) { console.warn('[dist] pa', e); }
    };
  }

  function installMiscHooks() {
    function dataChangeOwner() {
      try { return window.AYMSessionTransaction && typeof window.AYMSessionTransaction.active === 'function' ? window.AYMSessionTransaction.active() : null; }
      catch (e) { return null; }
    }
    function dataChangeCallbackValid(owner) {
      try {
        /* A data:changed event emitted by a login persist must not migrate or
           render after that login commits, rolls back, or yields to a newer one. */
        if (window.AYMSessionTransaction && typeof window.AYMSessionTransaction.active === 'function' && window.AYMSessionTransaction.active() !== owner) return false;
        if (owner || window.__aymSessionTransitionBlocked === true) return false;
        if (typeof window.aymPartySyncBlocked === 'function' && window.aymPartySyncBlocked()) return false;
        return true;
      } catch (e) { return false; }
    }
    try {
      if (window.LedgerEvents && LedgerEvents.on) {
        LedgerEvents.on('data:changed', function () {
          var owner = dataChangeOwner();
          setTimeout(function () { if (!dataChangeCallbackValid(owner)) return; try { migrate(); } catch (e) {} }, 60);
          setTimeout(function () {
            if (!dataChangeCallbackValid(owner)) return;
            var m = document.getElementById('partyAccountsModal');
            if (m && !m.classList.contains('is-hidden')) { try { paRender(); } catch (e) {} }
            try { var mod = getMod(currentModuleId); if (isDistModule(mod)) renderDistModule(mod); } catch (e) {}
          }, 180);
        });
      }
    } catch (e) {}
    wrapWin('aymSetLang', function (p) {
      return function () {
        var r = p.apply(this, arguments);
        setTimeout(function () {
          try { if (document.getElementById('paTabBody')) paRender(); } catch (e) {}
          try { var m = getMod(currentModuleId); if (isDistModule(m)) renderDistModule(m); } catch (e) {}
        }, 90);
        return r;
      };
    });
    if (typeof window.renderSidebarModules === 'function') {
      wrapWin('renderSidebarModules', function (p) {
        return function () { var r = p.apply(this, arguments); try { fixSidebarLabels(); } catch (e) {} return r; };
      });
    }
  }

  function boot() {
    try { injectCss(); } catch (e) {}
    try { captureOrigThead(); } catch (e) {}
    try { migrate(); } catch (e) { console.warn('[dist] migrate', e); }
    try { installModuleHooks(); } catch (e) { console.warn('[dist] hooks', e); }
    try { installFinderGuards(); } catch (e) { console.warn('[dist] finders', e); }
    try { installSettingsHooks(); } catch (e) { console.warn('[dist] settings', e); }
    try { installPaHooks(); } catch (e) { console.warn('[dist] pa hooks', e); }
    try { installMiscHooks(); } catch (e) { console.warn('[dist] misc', e); }
    try { installDataCheckHooks(); } catch (e) { console.warn('[dist] check', e); }
    try { seedTick(); } catch (e) {}
    try { fixSidebarLabels(); } catch (e) {}
    try {
      var mod = getMod(currentModuleId);
      if (isDistModule(mod)) setTimeout(function () { renderDistModule(mod); }, 300);
    } catch (e) {}
  }

  window.aymDistReconnect = reconnectOrphan;
  window.aymDistReceipt = printDistReceipt;
  window.aymDistVersion = VERSION;
  window.aymDistReset = function () { try { localStorage.removeItem(LS_SEED); return true; } catch (e) { return false; } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 260); });
  else setTimeout(boot, 260);
  setTimeout(function () { try { seedTick(); fixSidebarLabels(); } catch (e) {} }, 2600);
})();

