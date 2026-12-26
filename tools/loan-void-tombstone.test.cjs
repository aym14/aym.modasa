/* Step 6 guards (LOAN-NEW-PROCESS-GU.md): tombstone sync (delete never
   resurrects), payments/waivers union merge (no device loses money rows),
   booked loans voided instead of hard-deleted, loan-linked entries cannot
   be deleted from the entry screen, every payment stamps balanceAfterPaise
   for a stable receipt, and the loan list total counts active loans only.
   Run: node tools/loan-void-tombstone.test.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (n) => fs.readFileSync(path.join(root, n), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ok    ' + name); }
  catch (e) { failures++; console.log('  FAIL  ' + name + ' — ' + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

const registry = read('modules/registry.js');
const fixpack = read('modules/aym-loan-fixpack.js');
const E = require(path.join(root, 'modules', 'aym-loan-engine-v2.js'));

function makeBox() {
  const start = registry.indexOf('window.aymLoanRuleSnapshot');
  const end = registry.indexOf('LedgerFeatures.loanForms.bookLoanForm', start);
  assert(start > 0 && end > start, 'helper slice not found');
  const box = {
    window: { AYMLoanEngineV2: E, AYMLoanStore: require(path.join(root, 'modules', 'loan', 'store.js')) },
    loanPenaltyPct: () => 20,
    LOAN_CFG: { dueDay: 10, cutoffDay: 15, assessDay: 11, graceDays: 0, penaltyCapMonths: 0, cfgVersion: 1 },
    moduleRecords: [],
    loanTombstones: [],
    loanCents: (v) => Math.round(Number(v || 0) * 100),
    getRecordTotalDue: () => 250.5,
    todayStr: () => '2026-04-20'
  };
  vm.runInNewContext(registry.slice(start, end), box);
  return box;
}

check('two devices: payments and waivers union, voided marker wins', () => {
  const box = makeBox();
  const local = [{
    id: 'r1', updatedAt: '2026-01-01T00:00:00Z', penaltyWaived: 50,
    payments: [{ id: 'p1', date: '2026-02-10', amount: 1000, voidedBy: 'admin' }],
    waivers: [{ waiverId: 'w1', amountPaise: 5000, reason: 'a' }]
  }];
  const remote = [{
    id: 'r1', updatedAt: '2026-02-01T00:00:00Z', penaltyWaived: 25,
    payments: [
      { id: 'p1', date: '2026-02-10', amount: 1000 },
      { id: 'p2', date: '2026-03-10', amount: 1000 }
    ],
    waivers: [{ waiverId: 'w2', amountPaise: 2500, reason: 'b' }]
  }];
  const merged = box.window.aymLoanMergeRecords(local, remote);
  assert(merged.length === 1, 'record count changed');
  const ids = merged[0].payments.map(p => p.id).sort();
  assert(ids.join(',') === 'p1,p2', 'payments did not union: ' + ids.join(','));
  assert(merged[0].payments.find(p => p.id === 'p1').voidedBy === 'admin', 'void marker lost in merge');
  assert(merged[0].waivers.length === 2, 'waivers did not union');
  assert(merged[0].penaltyWaived === 75, 'penaltyWaived scalar not rebuilt from waivers: ' + merged[0].penaltyWaived);
});

check('tombstones dedupe, sync-merge and remain permanent after 90 days', () => {
  const box = makeBox();
  box.loanTombstones.push({ kind: 'form', id: 'old1', deletedAt: new Date(Date.now() - 100 * 864e5).toISOString() });
  box.window.aymLoanTombstone('form', 'f1');
  box.window.aymLoanTombstone('form', 'f1');
  const ids = box.window.aymLoanTombstoneIds('form');
  assert(ids.f1, 'fresh tombstone missing');
  assert(ids.old1, 'permanent tombstone was pruned');
  assert(box.loanTombstones.filter(t => t.id === 'f1').length === 1, 'tombstone duplicated');
});

check('voided loan is never active and physical deletion keeps only identifiers', () => {
  const box = makeBox();
  const rec = { id: 'r1', totalInstallments: 3, amount: 3000, installmentAmount: 1000, payments: [] };
  box.moduleRecords = [rec]; box.loanForms = []; box.entries = [];
  const form = { id: 'f1', moduleRecordId: 'r1', status: 'accepted' };
  box.loanForms.push(form);
  box.window.aymLoanVoidForm(form, 'ભૂલથી બુક થઈ');
  assert(box.loanForms.length === 0 && box.moduleRecords.length === 0, 'linked rows were retained');
  assert(box.window.aymLoanTombstoneIds('form').f1 && box.window.aymLoanTombstoneIds('record').r1, 'permanent IDs missing');
  assert(box.window.aymLoanIsActiveRecord(rec) === false, 'deleted record still reads active');
});

check('payment balance stamps: legacy stub and engine v2 agree', () => {
  const box = makeBox();
  const legacy = { id: 'l1', payments: [] };
  const lp = { id: 'lp1', date: '2026-04-20', amount: 100 };
  legacy.payments.push(lp);
  box.window.aymLoanStampPaymentBalance(legacy, lp);
  assert(lp.balanceAfterPaise === 25050, 'legacy balanceAfterPaise wrong: ' + lp.balanceAfterPaise);

  const v2 = {
    id: 'v1', engineVersion: 2, totalInstallments: 3, amount: 3000, installmentAmount: 1000,
    loanDate: '2026-01-05', penaltyPercent: 20,
    payments: [{ id: 'vp1', date: '2026-02-10', amount: 1000 }],
    waivers: [],
    ruleSnapshot: { engineVersion: 2, penaltyBase: 'remaining', penaltyPercent: 20, dueDay: 10, cutoffDay: 15, assessDay: 11, graceDays: 0, penaltyCapAttempts: null }
  };
  const pay = { id: 'vp2', date: '2026-02-10', amount: 500 };
  v2.payments.push(pay);
  box.window.aymLoanStampPaymentBalance(v2, pay);
  const expected = E.calcLoan(
    { principalPaise: 300000, installmentAmountPaise: 100000, installments: 3, loanDateKey: '2026-01-05',
      payments: [{ dateKey: '2026-02-10', amountPaise: 100000 }, { dateKey: '2026-02-10', amountPaise: 50000 }], waivers: [] },
    { penaltyPercent: 20, dueDay: 10, cutoffDay: 15, assessDay: 11, graceDays: 0, penaltyBase: 'remaining', penaltyCapAttempts: null },
    '2026-02-10'
  );
  assert(pay.balanceAfterPaise === expected.totalDuePaise, 'v2 balanceAfterPaise mismatch: ' + pay.balanceAfterPaise + ' vs ' + expected.totalDuePaise);
});

check('every payment door stamps, every delete door voids or tombstones', () => {
  const stamps = registry.split('aymLoanStampPaymentBalance(').length - 1;
  assert(stamps >= 3, 'payment stamp call sites missing (3 doors): ' + stamps);
  const delForm = registry.slice(registry.indexOf('deleteLoanForm = function'), registry.indexOf('deleteLoanForm = function') + 2600);
  assert(delForm.includes('aymLoanVoidForm'), 'deleteLoanForm does not void booked loans');
  const delRec = registry.slice(registry.indexOf('deleteModuleRecord = function'), registry.indexOf('deleteModuleRecord = function') + 2200);
  assert(delRec.includes('aymLoanVoidRecord'), 'deleteModuleRecord does not void loan records');
  assert(registry.includes("window.aymLoanTombstone('form', fid)"), 'cleanup does not tombstone the form');
  assert(registry.includes('pay.voidedBy'), 'payment void marker missing');
  assert(registry.includes('આ એન્ટ્રી લોન સાથે જોડાયેલી છે'), 'loan-linked entry guard missing');
});

check('cloud payload carries tombstones; apply filters them on all three kinds', () => {
  const payloadAt = registry.indexOf('getCloudDataPayload = function');
  assert(registry.slice(payloadAt, payloadAt + 1400).includes('loanTombstones'), 'payload missing loanTombstones');
  for (const kind of ["aymLoanTombstoneIds('record')", "aymLoanTombstoneIds('form')", "aymLoanTombstoneIds('gc')"]) {
    assert(registry.includes(kind), 'applyCloudData does not filter kind: ' + kind);
  }
  assert(registry.includes('aymLoanMergeRecords(moduleRecords'), 'records do not union-merge on apply');
});

check('loan list total counts active booked loans only (B18)', () => {
  const at = registry.indexOf('renderLoanFormsList = function');
  const seg = registry.slice(at, at + 1600);
  assert(seg.includes("f.status !== 'accepted' || aymLoanVoidFlag(f)"), 'list total still sums voided forms');
  assert(seg.includes('aymLoanIsActiveRecord(rec)'), 'list total does not check record activity');
});

check('service waiver appends waivers[] with reason; receipt uses stamped balance', () => {
  const service = read('modules/loan/service.js');
  assert(service.includes('rec.waivers.push'), 'waiver does not append to waivers[]');
  assert(service.includes('amountPaise: Math.round(pen * 100)'), 'waiver amountPaise missing');
  assert(service.includes('last.balanceAfterPaise / 100'), 'receipt does not use balanceAfterPaise');
  assert((fixpack + registry).includes('rec.waivers = []'), 'booking reset does not clear waivers[]');
  assert(!/function waivePenalty/.test(fixpack) && !/function printLoanReceipt/.test(fixpack), 'waiver/receipt still defined in fixpack (Phase B move incomplete)');
});

check('npm test runs this file', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(/loan-void-tombstone\.test\.cjs/.test(pkg.scripts['test:all'] || pkg.scripts.test), 'not wired into test:all');
});

if (failures) { console.log('\nFAIL: ' + failures + ' check(s) failed'); process.exit(1); }
console.log('\nPASS: deletes tombstone/void and sync, money rows union, receipts stable, list total active-only (B3/B8/B17/B18)');
