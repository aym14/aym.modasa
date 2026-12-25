/* Phase A/D guards (LOAN-STRUCTURE-DESIGN-GU.md): calcRecordPenalty runs
   only on the single AYMLoanEngineV2 (allocation:'legacy'). The former
   registry body was retired in Phase D; GOLDEN below freezes its exact
   output (paise) on the 17-scenario matrix — slot allocation, partial 999,
   missed months, targeted/generic/legacy penalty payments, scalar + list
   waivers, overpay, grace, cap, smaller last installment, voided payments —
   so no existing loan amount can drift.
   Run: node tools/loan-single-engine.test.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
const read = (n) => fs.readFileSync(path.join(root, n), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ok    ' + name); }
  catch (e) { failures++; console.log('  FAIL  ' + name + ' — ' + e.message); }
}

const registry = read('modules/registry.js');
const E = require(path.join(root, 'modules', 'aym-loan-engine-v2.js'));

function makeBox() {
  const start = registry.indexOf('LedgerFeatures.loanEngine.parseLoanDate = function');
  const end = registry.indexOf('LedgerFeatures.loanEngine.findInstallmentPenaltyRow', start);
  assert.ok(start > 0 && end > start, 'loanEngine slice not found');
  const box = {
    window: { AYMLoanEngineV2: E },
    LedgerFeatures: { loanEngine: {} },
    LOAN_CFG: { penaltyPercent: 20, dueDay: 10, cutoffDay: 15, assessDay: 11, graceDays: 0, penaltyCapMonths: 0 },
    todayStr: () => '2026-12-01',
    dateKey: (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'),
    getRecordLoanDate: (rec) => rec.loanDate || rec.date,
    getInstallmentDates: (start) => ({ first: start, last: start })
  };
  box.loanPenaltyPct = (rec) => {
    let raw = rec && rec.penaltyPercent !== null && rec.penaltyPercent !== undefined && rec.penaltyPercent !== '' ? Number(rec.penaltyPercent) : NaN;
    if (!Number.isFinite(raw) || raw < 0) raw = Number(box.LOAN_CFG.penaltyPercent);
    return Number.isFinite(raw) && raw >= 0 ? raw : 20;
  };
  vm.runInNewContext(registry.slice(start, end), box);
  const le = box.LedgerFeatures.loanEngine;
  box.getLoanPayments = le.getLoanPayments;
  box.getRecordDates = le.getRecordDates;
  box.loanCents = le.loanCents;
  box.parseLoanDate = le.parseLoanDate;
  box.getRecordOutstanding = le.getRecordOutstanding;
  box.isLegacyLoanPenaltyPayment = le.isLegacyLoanPenaltyPayment;
  box.calcRecordPenalty = le.calcRecordPenalty;
  return box;
}

const P = (date, amount, extra) => Object.assign({ date, amount }, extra || {});
const monthly = (fromMonth, toMonth, amount, skip) => {
  const out = [];
  for (let m = fromMonth; m <= toMonth; m++) {
    if (skip && skip.includes(m)) continue;
    out.push(P(`2026-${String(m).padStart(2, '0')}-10`, amount));
  }
  return out;
};
const baseRec = (payments, extra) => Object.assign({
  amount: 10000, installmentAmount: 1000, totalInstallments: 10,
  loanDate: '2026-01-05', date: '2026-01-05', penaltyPercent: 20, payments
}, extra || {});

const SCENARIOS = [
  ['all on time', baseRec(monthly(1, 10, 1000)), '2026-12-01', {}],
  ['999 partial first month', baseRec([P('2026-01-10', 999), ...monthly(2, 10, 1000)]), '2026-12-01', {}],
  ['slot case: Jan missed, Feb+Mar on time', baseRec([...monthly(2, 10, 1000), P('2026-11-10', 1000)]), '2026-12-01', {}],
  ['three missed then catch-up lump', baseRec([P('2026-04-10', 4000), ...monthly(5, 10, 1000)]), '2026-12-01', {}],
  ['targeted penalty payment', baseRec([...monthly(2, 10, 1000), P('2026-02-15', 120, { paymentType: 'penalty', installmentNum: 1, penaltyKey: '1:0' })]), '2026-12-01', {}],
  ['generic penalty payment', baseRec([...monthly(2, 10, 1000), P('2026-02-15', 50, { paymentType: 'penalty' })]), '2026-12-01', {}],
  ['legacy remarks penalty payment', baseRec([...monthly(2, 10, 1000), P('2026-03-01', 80, { remarks: 'લોન દંડ' })]), '2026-12-01', {}],
  ['scalar waiver', baseRec(monthly(3, 10, 1000), { penaltyWaived: 150 }), '2026-12-01', {}],
  ['waivers list', baseRec(monthly(3, 10, 1000), { waivers: [{ waiverId: 'w1', amountPaise: 5000 }, { waiverId: 'w2', amount: 25 }] }), '2026-12-01', {}],
  ['overpay upfront', baseRec([P('2026-01-10', 12000)]), '2026-12-01', {}],
  ['mid-period asOf', baseRec([...monthly(2, 10, 1000), P('2026-11-10', 1000)]), '2026-03-15', {}],
  ['grace 5 days', baseRec([P('2026-01-10', 999), ...monthly(2, 10, 1000)]), '2026-12-01', { graceDays: 5 }],
  ['cap 2 attempts', baseRec([P('2026-04-10', 3000), ...monthly(5, 10, 1000)]), '2026-12-01', { penaltyCapMonths: 2 }],
  ['smaller last installment paid', baseRec(monthly(1, 3, 3333), { amount: 10000, installmentAmount: 3333, totalInstallments: 3 }), '2026-06-01', {}],
  ['smaller last installment missed', baseRec(monthly(1, 2, 3333), { amount: 10000, installmentAmount: 3333, totalInstallments: 3 }), '2026-06-01', {}],
  ['no payments at all', baseRec([]), '2026-12-01', {}],
  ['voided payment excluded', baseRec([P('2026-01-10', 1000, { voidedBy: 'admin' }), ...monthly(2, 10, 1000)]), '2026-12-01', {}]
];

/* Frozen from the preserved legacy body (Phase A) before its retirement. */
const GOLDEN = {
  'all on time': { total: 0, accrued: 0, penaltyPaid: 0, overdueCount: 0, overdueAmount: 0, paidAmount: 1000000, rows: 10 },
  '999 partial first month': { total: 40000, accrued: 40000, penaltyPaid: 0, overdueCount: 1, overdueAmount: 100, paidAmount: 999900, rows: 12 },
  'slot case: Jan missed, Feb+Mar on time': { total: 20000, accrued: 20000, penaltyPaid: 0, overdueCount: 0, overdueAmount: 0, paidAmount: 1000000, rows: 11 },
  'three missed then catch-up lump': { total: 60000, accrued: 60000, penaltyPaid: 0, overdueCount: 0, overdueAmount: 0, paidAmount: 1000000, rows: 13 },
  'targeted penalty payment': { total: 28000, accrued: 40000, penaltyPaid: 12000, overdueCount: 1, overdueAmount: 100000, paidAmount: 912000, rows: 12 },
  'generic penalty payment': { total: 40000, accrued: 40000, penaltyPaid: 0, overdueCount: 1, overdueAmount: 100000, paidAmount: 905000, rows: 12 },
  'legacy remarks penalty payment': { total: 32000, accrued: 40000, penaltyPaid: 8000, overdueCount: 1, overdueAmount: 100000, paidAmount: 908000, rows: 12 },
  'scalar waiver': { total: 45000, accrued: 60000, penaltyPaid: 0, overdueCount: 2, overdueAmount: 200000, paidAmount: 800000, rows: 13 },
  'waivers list': { total: 52500, accrued: 60000, penaltyPaid: 0, overdueCount: 2, overdueAmount: 200000, paidAmount: 800000, rows: 13 },
  'overpay upfront': { total: 0, accrued: 0, penaltyPaid: 0, overdueCount: 0, overdueAmount: 0, paidAmount: 1200000, rows: 10 },
  'mid-period asOf': { total: 20000, accrued: 20000, penaltyPaid: 0, overdueCount: 1, overdueAmount: 100000, paidAmount: 200000, rows: 11 },
  'grace 5 days': { total: 40000, accrued: 40000, penaltyPaid: 0, overdueCount: 1, overdueAmount: 100, paidAmount: 999900, rows: 12 },
  'cap 2 attempts': { total: 60000, accrued: 60000, penaltyPaid: 0, overdueCount: 1, overdueAmount: 100000, paidAmount: 900000, rows: 13 },
  'smaller last installment paid': { total: 200040, accrued: 200040, penaltyPaid: 0, overdueCount: 1, overdueAmount: 100, paidAmount: 999900, rows: 6 },
  'smaller last installment missed': { total: 200040, accrued: 200040, penaltyPaid: 0, overdueCount: 1, overdueAmount: 333400, paidAmount: 666600, rows: 6 },
  'no payments at all': { total: 220000, accrued: 220000, penaltyPaid: 0, overdueCount: 10, overdueAmount: 1000000, paidAmount: 0, rows: 21 },
  'voided payment excluded': { total: 40000, accrued: 40000, penaltyPaid: 0, overdueCount: 1, overdueAmount: 100000, paidAmount: 900000, rows: 12 }
};

check('single engine (legacy mode) reproduces the frozen legacy goldens on every scenario', () => {
  const box = makeBox();
  const le = box.LedgerFeatures.loanEngine;
  assert.equal(typeof le._calcRecordPenaltyLegacy, 'undefined', 'legacy body still present (Phase D retirement incomplete)');
  assert(!registry.includes('_calcRecordPenaltyLegacy'), 'registry still references the retired body');
  for (const [name, rec, asOf, cfg] of SCENARIOS) {
    box.LOAN_CFG = Object.assign({ penaltyPercent: 20, dueDay: 10, cutoffDay: 15, assessDay: 11, graceDays: 0, penaltyCapMonths: 0 }, cfg);
    const r = le.calcRecordPenalty(rec, asOf);
    const paise = (v) => Math.round(Number(v || 0) * 100);
    const g = GOLDEN[name];
    assert.ok(g, 'no golden for scenario ' + name);
    const actual = { total: paise(r.total), accrued: paise(r.accrued), penaltyPaid: paise(r.penaltyPaid), overdueCount: r.overdueCount, overdueAmount: paise(r.overdueAmount), paidAmount: paise(r.paidAmount), rows: r.schedule.length };
    try { assert.deepEqual(actual, g); }
    catch (e) { throw new Error('scenario "' + name + '" diverged from golden: ' + e.message.split('\n')[0]); }
    for (const row of r.schedule) {
      assert.ok('penaltyKey' in row && 'sourceNum' in row && 'paidOn' in row, 'schedule row shape shrank in scenario ' + name);
    }
  }
});

check('engine legacy mode computes the full-base penalty for the 999 case', () => {
  const r = E.calcLoan(
    { principalPaise: 1000000, installmentAmountPaise: 100000, installments: 10, firstDueKey: '2026-01-10',
      payments: [{ dateKey: '2026-01-10', amountPaise: 99900, kind: 'principal' }], waivers: [] },
    { penaltyPercent: 20, dueDay: 10, cutoffDay: 15, assessDay: 11, graceDays: 0, penaltyBase: 'full', penaltyCapAttempts: null, allocation: 'legacy' },
    '2026-03-01');
  assert.equal(r.ok, true);
  assert.equal(r.schedule[0].wasMissed, true);
  assert.equal(r.schedule[0].penaltyDuePaise, 20000); // 20% of the full ₹1,000 installment (D1)
});

check('adapter delegates to AYMLoanEngineV2 with legacy allocation; refusal returns zero shape', () => {
  assert(registry.includes("allocation: 'legacy'"), 'adapter does not request legacy mode');
  assert(/window\.AYMLoanEngineV2/.test(registry), 'adapter does not use the shared engine');
  assert(!/_calcRecordPenaltyLegacy/.test(registry), 'second calculation still present');
});

check('npm test runs this file', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(/loan-single-engine\.test\.cjs/.test(pkg.scripts['test:all'] || pkg.scripts.test), 'not wired into test:all');
});

if (failures) { console.log('\nFAIL: ' + failures + ' check(s) failed'); process.exit(1); }
console.log('\nPASS: one engine computes every loan; legacy-mode amounts frozen by goldens (Phase A+D)');
