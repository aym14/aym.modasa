#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const registry = read('modules/registry.js');
const store = require(path.join(root, 'modules/loan/store.js'));
const cloudId = '11111111-1111-4111-8111-111111111111';
const secondId = '22222222-2222-4222-8222-222222222222';
let failures = 0;
async function check(name, fn) { try { await fn(); console.log('  ok    ' + name); } catch (e) { failures++; console.log('  FAIL  ' + name + ' — ' + e.message); } }
function slice(start, end) { const a = registry.indexOf(start), b = registry.indexOf(end, a); assert.ok(a >= 0 && b > a, start + ' slice missing'); return registry.slice(a, b); }

function fixture() {
  return {
    entries: [
      { id: 'income', date: '2026-12-25', type: 'income', amount: 29800, partyId: 'p1', categoryId: 'income' },
      { id: 'void-entry', date: '2026-12-25', type: 'expense', amount: 10000, partyId: 'p1', categoryId: 'loan', loanFormId: 'void-form', linkedRecordId: 'void-record', voucherNo: 'AYM-0003' },
      { id: 'active-entry', date: '2026-12-25', type: 'expense', amount: 10000, partyId: 'p1', categoryId: 'loan', loanFormId: 'active-form', linkedRecordId: 'active-record', voucherNo: 'AYM-0003' }
    ],
    loanForms: [
      { id: 'void-form', cloudFormId: cloudId, status: 'accepted', moduleRecordId: 'void-record', entryId: 'void-entry', comNo: 'AYM-0003', acceptedAt: '2026-12-25T17:04:37Z', voided: true },
      { id: 'active-form', cloudFormId: cloudId, status: 'accepted', moduleRecordId: 'active-record', entryId: 'active-entry', comNo: 'AYM-0003', acceptedAt: '2026-12-25T17:05:34Z' }
    ],
    moduleRecords: [
      { id: 'void-record', loanFormId: 'void-form', partyId: 'p1', amount: 10000, status: 'void', voided: true },
      { id: 'active-record', loanFormId: 'active-form', partyId: 'p1', amount: 10000 }
    ],
    parties: [{ id: 'p1', name: 'Member' }], categories: [{ id: 'income', name: 'Income' }, { id: 'loan', name: 'Loan' }]
  };
}

function accountingBox(data) {
  const box = Object.assign({ window: { AYMLoanStore: store }, LOAN_CFG: { excludePendingTotals: 0 } }, data || {});
  vm.runInNewContext(slice('function aymSanitizeLoanPayload', 'window.aymPurgeLocalLoanData') + '\n' + slice('function aymLoanVoidFlag', 'function loanPenaltyPct') + '\n' + slice('function aymSummarizeBackupPayload', 'window.aymSyncBeforeBackup'), box);
  return box;
}

function bookingBox(serverImpl, data) {
  let seq = 0;
  const box = Object.assign({
    LedgerFeatures: { loanForms: {} }, window: {
      aymCapitalName: n => n,
      aymLoanRuleSnapshot: () => ({ cfgVersion: 3, dueDay: 10 }),
      aymLoanActiveRecordFor: () => null,
      AYMLoanCore: { canBook: () => ({ ok: true }) },
      AYMPO: serverImpl ? { bookLoanServer: serverImpl } : undefined
    },
    navigator: { onLine: true },
    getInstallmentDates: () => ({ first: '2026-05-10', last: '2027-02-10' }),
    parseLoanDate: v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null,
    loanPenaltyPct: () => 20, loanCents: v => Math.round(Number(v || 0) * 100),
    ensureLoanModule: () => ({ id: 'mod-loan', givenCatId: 'cat-given', recoveryCatId: 'cat-recovery' }),
    getCat: id => ({ 'cat-given': { id: 'cat-given', type: 'expense' }, 'cat-recovery': { id: 'cat-recovery', type: 'income' } }[id] || null),
    findParty: () => null, parties: [{ id: 'p1', name: 'Member' }],
    LOAN_PLANS: [{ amount: 10000, guarantors: 2, installments: 10, installmentAmount: 1000, lastAmount: 1000, fileCharge: 0 }],
    LOAN_CFG: { oneLoanPerMember: 1, minGuarantors: 2 }, moduleRecords: [], entries: [], loanForms: [],
    uid: () => 'random-' + (++seq), isAdmin: () => true, isParty: () => false, isViewer: () => false,
    prompt: () => 'exception', currentSession: { userId: 'admin', name: 'Admin' }, currentModuleId: '',
    persistAll: () => {}, renderSidebarModules: () => {}, refreshLoanFormReadonlyBanner: () => {}, renderLoanFormsList: () => {},
    closeLoanAcceptModal: () => {}, showToast: () => {}, updateLoanFormBadge: () => {}, fmtDate: v => v, fmtAmt: v => String(v),
    sanitizePlanIdx: v => Number(v), todayStr: () => '2026-04-01'
  }, data || {});
  vm.runInNewContext(slice('LedgerFeatures.loanForms.bookLoanForm = function', 'LedgerFeatures.loanForms.confirmLoanAccept') + '\n' +
    slice('window.aymprBookedLoanFor = function', 'LedgerFeatures.loanForms.applyPartyForm') + '\n' +
    slice('LedgerFeatures.loanForms.applyPartyForm = async function', 'window.aymApplyPartyForm'), box);
  return box;
}
function form(id = 'local', cloud = cloudId) {
  return { id, cloudFormId: cloud, comNo: 'AYM-0003', partyId: 'p1', borrowerName: 'Member', amount: 10000, fileCharge: 0,
    installments: 10, installmentAmount: 1000, lastAmount: 1000, guarantors: [{ name: 'G One' }, { name: 'G Two' }],
    planSnapshot: { guarantors: 2 }, planIdx: 0, slabId: 'slab-1', status: 'pending', date: '2026-04-01' };
}
function serverReply(p) { return { ok: true, already: false, com_no: 'AYM-0003', record_id: p.record.id, entry_id: p.entry.id, form_id: p.form.id }; }

(async () => {
  await check('legacy duplicate: the voided loan and entry are physically purged; the distinct active copy survives', () => {
    const data = fixture(), box = accountingBox(data);
    assert.equal(box.aymIsVoidedLoanEntry(data.entries[1]), true);
    assert.equal(box.aymIsVoidedLoanEntry(data.entries[2]), false);
    assert.equal(box.aymExcludedFromTotals(data.entries[1]), true, 'Void must be excluded even when pending totals are enabled');
    assert.equal(box.aymPendingBadge(data.entries[1]), '');
    assert.equal(box.aymPendingBadge(data.entries[2]), '');
    const summary = box.aymSummarizeBackupPayload(data);
    assert.equal(summary.entryCount, 2); assert.equal(summary.totalCredit, 29800); assert.equal(summary.totalDebit, 10000); assert.equal(summary.netBalance, 19800);
    const clean = store.sanitizeLoanData(data);
    assert.deepEqual(clean.entries.map(e => e.id), ['income', 'active-entry']);
    assert.deepEqual(clean.loanForms.map(f => f.id), ['active-form']);
    assert.deepEqual(clean.moduleRecords.map(r => r.id), ['active-record']);
    assert.equal(clean.loanTombstones.some(t => t.kind === 'application' && t.id === cloudId), false, 'shared cloud application belongs to the active copy');
    assert.equal(clean.loanTombstones.some(t => t.kind === 'entry' && t.id === 'void-entry'), true);
  });
  await check('physical deletion removes repayments, GC, cloud applications and stale copies but keeps standalone GC', () => {
    const data = fixture();
    data.loanForms = data.loanForms.filter(f => f.id !== 'active-form'); data.moduleRecords = data.moduleRecords.filter(r => r.id !== 'active-record'); data.entries = data.entries.filter(e => e.id !== 'active-entry');
    data.moduleRecords[0].payments = [{ id: 'p', incomeEntryId: 'repayment' }]; data.moduleRecords[0].fileChargeEntryId = 'fee';
    data.entries.push({ id: 'repayment', type: 'income', linkedRecordId: 'void-record', amount: 1000 }, { id: 'fee', type: 'income', amount: 100 });
    data.guarantorChangeForms = [{ id: 'linked-gc', loanRecordId: 'void-record' }, { id: 'standalone-gc', status: 'withdrawn' }];
    data.onlineForms = [{ id: cloudId, form_type: 'loan_application', status: 'approved' }, { id: secondId, form_type: 'guarantor_change', status: 'withdrawn', payload: { form_data: { loanRecordId: 'void-record' } } }];
    const box = accountingBox(data); const clean = box.aymSanitizeLoanPayload(data);
    assert.deepEqual(Array.from(clean.entries, e => e.id), ['income']); assert.equal(clean.loanForms.length, 0); assert.equal(clean.moduleRecords.length, 0);
    assert.deepEqual(Array.from(clean.guarantorChangeForms, g => g.id), ['standalone-gc']); assert.equal(clean.onlineForms.length, 0);
    assert.equal(clean.loanTombstones.some(t => t.kind === 'application' && t.id === cloudId && t.entryId === 'void-entry'), true);
    assert.equal(clean.loanTombstones.some(t => t.kind === 'entry' && t.id === 'repayment'), true);
    assert.equal(clean.loanTombstones.some(t => t.kind === 'entry' && t.id === 'fee'), true);
    const stale = fixture(); stale.loanForms[0].voided = false; stale.moduleRecords[0].voided = false; stale.moduleRecords[0].status = 'active';
    const again = store.sanitizeLoanData(stale, clean.loanTombstones);
    assert.equal(again.entries.some(e => e.id === 'void-entry'), false); assert.equal(again.loanForms.some(f => f.id === 'void-form'), false);
  });
  await check('Void resolves from form, record, entry, or a voided linked payment', () => {
    const box = accountingBox({ entries: [], loanForms: [{ id: 'f', voided: 'true' }], moduleRecords: [
      { id: 'r', loanFormId: 'f' }, { id: 'r2', status: 'void' }, { id: 'r3', payments: [{ id: 'p', incomeEntryId: 'pay-entry', voidedBy: 'admin' }] }
    ] });
    assert.equal(box.aymIsVoidedLoanEntry({ id: 'e', loanFormId: 'f' }), true);
    assert.equal(box.aymIsVoidedLoanEntry({ id: 'e2', linkedRecordId: 'r2' }), true);
    assert.equal(box.aymIsVoidedLoanEntry({ id: 'e3', voided: true }), true);
    assert.equal(box.aymIsVoidedLoanEntry({ id: 'pay-entry', linkedRecordId: 'r3' }), true);
    assert.equal(box.aymIsVoidedLoanEntry({ id: 'plain', linkedRecordId: 'missing' }), false);
  });
  await check('Void is monotonic across records, forms and entries in both merge directions', () => {
    const oldVoid = { id: 'same', updatedAt: '2026-01-01', voided: true, status: 'void' };
    const newLive = { id: 'same', updatedAt: '2026-02-01', status: 'accepted' };
    for (const fn of ['mergeRecords', 'mergeEntries', 'mergeById']) {
      assert.equal(store[fn]([oldVoid], [newLive])[0].voided, true, fn + ' lost local void');
      assert.equal(store[fn]([newLive], [oldVoid])[0].voided, true, fn + ' lost remote void');
    }
  });
  await check('local lookup prefers the active legacy copy, and never rebooks a void-only application', async () => {
    const data = fixture(); let calls = 0;
    const box = bookingBox(async () => { calls++; return {}; }, data);
    const known = box.window.aymprBookedLoanFor(cloudId);
    assert.equal(known.id, 'active-form'); assert.equal(known.entryId, 'active-entry'); assert.equal(known.voided, false);
    const replay = await box.LedgerFeatures.loanForms.bookLoanFormAsync(form(), '2026-04-01');
    assert.equal(replay.error, 'already'); assert.equal(replay.entryId, 'active-entry'); assert.equal(calls, 0);
    box.loanForms.splice(1, 1); box.moduleRecords.splice(1, 1); box.entries.splice(2, 1);
    const voidOnly = box.window.aymprBookedLoanFor(cloudId);
    assert.equal(voidOnly.voided, true); assert.equal(voidOnly.entryId, 'void-entry');
  });
  await check('Void-only form without row IDs blocks retry; partial legacy links resolve the entry', async () => {
    const data = fixture(); let calls = 0;
    const box = bookingBox(async () => { calls++; return {}; }, data);
    box.loanForms.splice(0, box.loanForms.length, { id: 'void-only', cloudFormId: cloudId, status: ' Void ' });
    box.moduleRecords.splice(0, box.moduleRecords.length); box.entries.splice(0, box.entries.length);
    const known = box.window.aymprBookedLoanFor(cloudId);
    assert.equal(known.id, 'void-only'); assert.equal(known.voided, true); assert.equal(known.entryId, '');
    assert.equal((await box.LedgerFeatures.loanForms.bookLoanFormAsync(form(), '2026-04-01')).error, 'already'); assert.equal(calls, 0);
    box.loanForms.splice(0, box.loanForms.length, { id: 'partial', cloudFormId: cloudId, status: 'accepted', moduleRecordId: 'partial-record' });
    box.moduleRecords.push({ id: 'partial-record', loanFormId: 'partial' });
    box.entries.push({ id: 'partial-entry', linkedRecordId: 'partial-record', type: 'expense' });
    const partial = box.window.aymprBookedLoanFor(cloudId);
    assert.equal(partial.entryId, 'partial-entry'); assert.equal(partial.recordId, 'partial-record');
  });
  await check('cloud retries with different local IDs use canonical IDs and pull, never commit', async () => {
    let pulls = 0; const box = bookingBox(async () => ({ ok: true, already: true, record_id: 'legacy-record', entry_id: 'legacy-entry', form_id: 'legacy-form', com_no: 'AYM-0003' }));
    box.window.aymPullNow = async () => { pulls++; };
    const out = await box.LedgerFeatures.loanForms.bookLoanFormAsync(form('fresh'), '2026-04-01');
    assert.equal(out.error, 'already'); assert.equal(out.recordId, 'legacy-record'); assert.equal(out.entryId, 'legacy-entry'); assert.equal(out.formId, 'legacy-form');
    assert.equal(pulls, 1); assert.equal(box.moduleRecords.length, 0); assert.equal(box.entries.length, 0); assert.equal(box.loanForms.length, 0);
  });
  await check('voided server replay never revives local rows, even with matching IDs', async () => {
    let pulls = 0; const box = bookingBox(async p => ({ ok: true, already: true, voided: true, record_id: p.record.id, entry_id: p.entry.id, form_id: p.form.id, com_no: 'AYM-0003' }));
    box.window.aymPullNow = async () => { pulls++; };
    const out = await box.LedgerFeatures.loanForms.bookLoanFormAsync(form(), '2026-04-01');
    assert.equal(out.error, 'already'); assert.equal(out.voided, true); assert.equal(pulls, 1); assert.equal(box.entries.length, 0);
  });
  await check('one cloud application is stable and concurrent taps share one server call', async () => {
    let calls = 0; const box = bookingBox(async p => { calls++; await new Promise(r => setTimeout(r, 5)); return serverReply(p); });
    const a = form('first'), b = form('second');
    const p1 = box.LedgerFeatures.loanForms.bookLoanFormAsync(a, '2026-04-01');
    const p2 = box.LedgerFeatures.loanForms.bookLoanFormAsync(b, '2026-04-01');
    assert.equal(p1, p2); const [one, two] = await Promise.all([p1, p2]);
    assert.equal(one, two); assert.equal(one.ok, true); assert.equal(calls, 1); assert.equal(box.entries.length, 1); assert.equal(box.moduleRecords.length, 1); assert.equal(box.loanForms.length, 1);
    assert.equal(a.id, 'party-loan-' + cloudId); assert.equal(box.entries[0].id, 'party-loan-entry-' + cloudId); assert.equal(box.moduleRecords[0].id, 'party-loan-record-' + cloudId);
    assert.equal(box.entries[0].cloudFormId, cloudId); assert.equal(box.moduleRecords[0].cloudFormId, cloudId);
    const again = await box.LedgerFeatures.loanForms.bookLoanFormAsync(form('third'), '2026-04-01');
    assert.equal(again.error, 'already'); assert.equal(calls, 1); assert.equal(box.entries.length, 1);
  });
  await check('linked applications fail closed offline or on transport failure; manual loans retain fallback', async () => {
    const offline = bookingBox(null); offline.navigator.onLine = false;
    assert.equal((await offline.LedgerFeatures.loanForms.bookLoanFormAsync(form(), '2026-04-01')).error, 'cloud_unavailable');
    assert.equal(offline.entries.length, 0); assert.equal(offline.LedgerFeatures.loanForms.bookLoanForm(form(), '2026-04-01').error, 'cloud_required');
    const failed = bookingBox(async () => { throw new TypeError('network'); });
    assert.equal((await failed.LedgerFeatures.loanForms.bookLoanFormAsync(form(), '2026-04-01')).error, 'cloud_unavailable'); assert.equal(failed.entries.length, 0);
    const manual = bookingBox(async () => { throw new TypeError('network'); }); const local = form('manual', '');
    assert.equal((await manual.LedgerFeatures.loanForms.bookLoanFormAsync(local, '2026-04-01')).ok, true); assert.equal(manual.entries.length, 1);
    assert.equal((await manual.LedgerFeatures.loanForms.bookLoanFormAsync(form('bad', 'not-a-uuid'), '2026-04-01')).error, 'invalid_cloud_id');
  });
  await check('one-tap apply builds deterministic IDs and never calls uid for a cloud application', async () => {
    let calls = 0; const box = bookingBox(async p => { calls++; return serverReply(p); });
    box.window.aymprLoanFormFromApplication = row => form('random-from-builder', row.id);
    const row = { id: secondId, form_type: 'loan_application', status: 'approved', party_ref: 'p1', payload: { amount: 10000 } };
    const out = await box.LedgerFeatures.loanForms.applyPartyForm(row);
    assert.equal(out.ok, true); assert.equal(box.loanForms[0].id, 'party-loan-' + secondId); assert.equal(box.entries[0].id, 'party-loan-entry-' + secondId); assert.equal(calls, 1);
    assert.equal((await box.LedgerFeatures.loanForms.applyPartyForm(row)).error, 'already'); assert.equal(calls, 1);
  });
  await check('a cloud application reuses its existing draft instead of adding another form', async () => {
    const draft = { id: 'existing-draft', cloudFormId: cloudId, status: 'pending' };
    const box = bookingBox(async p => serverReply(p), { loanForms: [draft] });
    box.window.aymprLoanFormFromApplication = row => form('random-from-builder', row.id);
    const row = { id: cloudId, form_type: 'loan_application', status: 'approved', party_ref: 'p1', payload: { amount: 10000 } };
    const out = await box.LedgerFeatures.loanForms.applyPartyForm(row);
    assert.equal(out.ok, true); assert.equal(box.loanForms.length, 1); assert.equal(box.loanForms[0].id, 'existing-draft'); assert.equal(box.entries.length, 1);
  });
  if (failures) { console.log('\nFAIL: ' + failures + ' check(s) failed'); process.exit(1); }
  console.log('\nPASS: application identity, canonical retries, Void accounting and sync monotonicity');
})();
