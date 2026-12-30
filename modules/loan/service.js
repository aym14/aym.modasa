/* AYM Loan Service — first-class loan actions (Structure v2 Phase B).
   Moved here from aym-loan-fixpack.js: installment receipt print,
   penalty waiver (mandatory reason, append-only) and the reject modal.
   Fixpack's remaining UI wrappers call these globals at click time.
   Loaded after registry.js; every helper resolves registry globals at
   call time, so load order never matters for behaviour. */
(function () {
  'use strict';
  function esc2(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid2() {
    try { return uid(); } catch (e) {
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        var b = new Uint8Array(6); crypto.getRandomValues(b);
        return 'lx' + Date.now().toString(36) + Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
      }
      return 'lx' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }
  }
  function toast(m) { try { showToast(m); } catch (e) {} }
  function persist() { try { persistAll(); } catch (e) {} }
  function nowISO() { return new Date().toISOString(); }
  function money(n) { try { return '₹' + fmtAmt(n); } catch (e) { return '₹' + (Number(n) || 0); } }
  function dstr(v) { try { return fmtDate(v); } catch (e) { return v || '—'; } }
  function pname(id) { var p = (function () { try { return parties.find(function (x) { return x.id === id; }); } catch (e) { return null; } })(); return p ? p.name : '—'; }
  function who() { try { return currentSession ? (currentSession.name || currentSession.role) : ''; } catch (e) { return ''; } }
  function forms() { try { return loanForms; } catch (e) { return []; } }
  function ents() { try { return entries; } catch (e) { return []; } }
  function pushHistory(f, action, note) {
    if (typeof window.aymLoanPushHistory === 'function') { window.aymLoanPushHistory(f, action, note); return; }
    if (!f) return;
    if (!f.statusHistory) f.statusHistory = [];
    f.statusHistory.push({ at: nowISO(), action: action, by: who(), note: note || '' });
  }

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
function applyWaiver(rec, penPaise, reason) {
  var clean = String(reason || '').trim();
  if (!clean) { toast('⚠️ માફી માટે કારણ જરૂરી છે'); return false; }
  var pen = penPaise / 100;
  if (!rec.waivers) rec.waivers = [];
  rec.waivers.push({ waiverId: uid2(), date: new Date().toISOString().slice(0, 10), amountPaise: Math.round(pen * 100), amount: pen, by: who(), reason: clean });
  var totalPaise = rec.waivers.reduce(function (s, w) {
    var p = w && w.amountPaise != null ? Math.round(Number(w.amountPaise) || 0) : Math.floor(((Number(w && w.amount) || 0) * 100) + 0.5 + 1e-9);
    return s + (Number.isFinite(p) && p > 0 ? p : 0);
  }, 0);
  rec.penaltyWaived = totalPaise / 100;
  rec.updatedAt = nowISO();
  if (!rec.audit) rec.audit = [];
  rec.audit.push({ at: nowISO(), by: who(), action: 'penalty-waiver', amount: pen });
  persist();
  try { closeModuleDetail(); openModuleDetail(rec.id); } catch (e) {}
  toast('🕊️ દંડ માફ થયો');
  return true;
}
function waivePenalty(rec) {
  var pen = 0;
  try { pen = Number(calcRecordPenalty(rec).total) || 0; } catch (e) {}
  if (!Number.isFinite(pen) || !(pen > 0.005)) { toast('✅ દંડ બાકી નથી'); return; }
  var penPaise = Math.round(pen * 100);
  if (!(penPaise > 0)) { toast('✅ દંડ બાકી નથી'); return; }
  if (typeof document === 'undefined' || !document.createElement) {
    if (typeof window !== 'undefined' && typeof window.prompt === 'function') {
      applyWaiver(rec, penPaise, window.prompt('દંડ માફી માટે કારણ (ફરજિયાત):'));
    }
    return;
  }
  var m = document.getElementById('aymLoanWaiveModal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'aymLoanWaiveModal'; m.className = 'modal-overlay is-hidden';
    m.innerHTML = '<div class="modal loan-reject-modal"><h3><i class="fas fa-hand-holding-heart"></i> દંડ માફી</h3>' +
      '<p id="aymWaiveInfo" class="loan-reject-info"></p>' +
      '<div class="form-group"><label for="aymWaiveReason">માફી માટે કારણ (ફરજિયાત)</label><textarea id="aymWaiveReason" class="loan-reject-note" rows="3" maxlength="500"></textarea></div>' +
      '<div class="modal-actions loan-reject-actions"><button type="button" class="btn btn-ghost" id="aymWaiveCancel">રદ કરો</button><button type="button" class="btn btn-primary" id="aymWaiveOk">દંડ માફ કરો</button></div></div>';
    document.body.appendChild(m);
  }
  document.getElementById('aymWaiveInfo').textContent = money(penPaise / 100) + ' દંડ માફ કરવો?';
  var input = document.getElementById('aymWaiveReason');
  input.value = '';
  m.classList.remove('is-hidden');
  try { input.focus(); } catch (e) {}
  document.getElementById('aymWaiveCancel').onclick = function () { m.classList.add('is-hidden'); };
  document.getElementById('aymWaiveOk').onclick = function () {
    if (applyWaiver(rec, penPaise, input.value)) m.classList.add('is-hidden');
  };
}


  window.printLoanReceipt = printLoanReceipt;
  window.waivePenalty = waivePenalty;
  window.openRejectModal = openRejectModal;
})();
