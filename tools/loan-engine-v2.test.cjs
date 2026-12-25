/* Golden tests for modules/aym-loan-engine-v2.js (Step 1 of LOAN-NEW-PROCESS-GU.md).
   Run: node tools/loan-engine-v2.test.cjs */
'use strict';
const path = require('path');
const E = require(path.join(__dirname, '..', 'modules', 'aym-loan-engine-v2.js'));

let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ok    ' + name); }
  catch (e) { failures++; console.log('  FAIL  ' + name + ' — ' + e.message); }
}
function eq(actual, expected, what) {
  if (actual !== expected) throw new Error((what || 'value') + ': expected ' + expected + ', got ' + actual);
}

const RULE = { penaltyPercent: 20, dueDay: 10, cutoffDay: 15, assessDay: 11, graceDays: 0, penaltyBase: 'remaining', penaltyCapAttempts: null };
const BASE = { principalPaise: 300000, installmentAmountPaise: 100000, installments: 3, loanDateKey: '2026-01-05' };
const pay = (dateKey, rupees, extra) => Object.assign({ dateKey, amountPaise: Math.round(rupees * 100) }, extra || {});

check('first due: loan day <= cutoff -> next month; after cutoff -> month+2', () => {
  eq(E.firstDueKey('2026-01-15', 15, 10), '2026-02-10');
  eq(E.firstDueKey('2026-01-16', 15, 10), '2026-03-10');
});

check('on-time full payment closes with zero penalty', () => {
  const r = E.calcLoan({ ...BASE, payments: [pay('2026-02-10', 1000), pay('2026-03-10', 1000), pay('2026-04-10', 1000)] }, RULE, '2026-04-15');
  eq(r.ok, true); eq(r.penaltyGrossPaise, 0); eq(r.principalDuePaise, 0); eq(r.totalDuePaise, 0); eq(r.closed, true);
});

check('B4 golden (remaining base): 999/1000 on time — penalty is 20% of the Rs 1 remainder per attempt', () => {
  const may = E.calcLoan({ ...BASE, payments: [pay('2026-02-10', 999), pay('2026-03-10', 1000), pay('2026-04-10', 1000)] }, RULE, '2026-05-20');
  eq(may.principalDuePaise, 100, 'principal still short by Rs 1 only');
  eq(may.penaltyGrossPaise, 80, 'four missed attempts (original + 3 extensions) x 20 paise');
  const mar = E.calcLoan({ ...BASE, payments: [pay('2026-02-10', 999)] }, RULE, '2026-03-20');
  eq(mar.penaltyGrossPaise, 20040, 'Rs1 attempt (20p) + 2nd installment full miss (20000p) + extension (20p)');
});

check('B4 legacy comparison (full base): same facts give Rs 200 per attempt', () => {
  const rule = { ...RULE, penaltyBase: 'full' };
  const may = E.calcLoan({ ...BASE, payments: [pay('2026-02-10', 999), pay('2026-03-10', 1000), pay('2026-04-10', 1000)] }, rule, '2026-05-20');
  eq(may.penaltyGrossPaise, 80000, '4 attempts x Rs 200');
});

check('penalty cap: attempts stop after cap, principal extension continues', () => {
  const rule = { ...RULE, penaltyCapAttempts: 2 };
  const may = E.calcLoan({ ...BASE, payments: [pay('2026-02-10', 999), pay('2026-03-10', 1000), pay('2026-04-10', 1000)] }, rule, '2026-05-20');
  eq(may.penaltyGrossPaise, 40, 'attempts 0 and 1 penalized, attempts 2+ capped');
  eq(may.principalDuePaise, 100, 'Rs 1 principal still due via extension');
});

check('grace days move the assess date (late within grace is not missed)', () => {
  const rule = { ...RULE, graceDays: 2 };
  const r = E.calcLoan({ ...BASE, payments: [pay('2026-02-10', 1000), pay('2026-03-12', 1000)] }, rule, '2026-03-20');
  eq(r.penaltyGrossPaise, 0);
  eq(r.schedule[1].wasMissed, false);
});

check('targeted penalty payment reduces only that row penalty', () => {
  const r = E.calcLoan({ ...BASE, payments: [pay('2026-02-15', 50, { kind: 'penalty', penaltyKey: '1:0' })] }, RULE, '2026-02-20');
  eq(r.schedule[0].penaltyGrossPaise || r.schedule[0].penaltyPaise, 20000);
  eq(r.schedule[0].penaltyDuePaise, 15000);
  eq(r.penaltyDuePaise, 15000);
  eq(r.totalDuePaise, 315000);
});

check('waiver reduces penalty to floor zero, principal untouched', () => {
  const r = E.calcLoan({ ...BASE, payments: [pay('2026-02-15', 50, { kind: 'penalty', penaltyKey: '1:0' })], waivers: [{ amountPaise: 20000 }] }, RULE, '2026-02-20');
  eq(r.penaltyDuePaise, 0);
  eq(r.totalDuePaise, 300000);
});

check('all-late single payment: overpay beyond principal credits penalties oldest first', () => {
  const r = E.calcLoan({ ...BASE, payments: [pay('2026-04-10', 3100)] }, RULE, '2026-04-20');
  eq(r.principalDuePaise, 0);
  eq(r.penaltyGrossPaise, 60000, 'three penalized attempts at Rs 200 (remaining = full amounts)');
  eq(r.penaltyPaidPaise, 10000, 'Rs 100 overpay credited to penalties');
  eq(r.penaltyDuePaise, 50000);
  eq(r.overpayCreditPaise, 0, 'overpay pool fully used');
  eq(r.closed, false, 'penalty still due');
});

check('targeted principal payment exempts its installment even while earlier one is missed', () => {
  const r = E.calcLoan({ ...BASE, payments: [pay('2026-03-10', 1000, { targetKey: '2:0' })] }, RULE, '2026-03-20');
  eq(r.schedule[0].wasMissed, true);
  eq(r.schedule[1].wasMissed, false);
  eq(r.schedule[1].allocatedPaise, 100000);
});

check('out-of-order payment array is sorted; payments after asOf ignored', () => {
  const a = E.calcLoan({ ...BASE, payments: [pay('2026-03-10', 1000), pay('2026-02-10', 1000)] }, RULE, '2026-03-20');
  eq(a.penaltyGrossPaise, 0);
  const b = E.calcLoan({ ...BASE, payments: [pay('2026-02-10', 1000), pay('2026-12-10', 1000)] }, RULE, '2026-02-20');
  eq(b.principalPaidPaise, 100000, 'future payment not counted');
});

check('invalid slab arithmetic and bad dates are rejected', () => {
  eq(E.buildBaseAmounts(200000, 100000, 3).ok, false);
  eq(E.calcLoan(BASE, RULE, '2026-13-40').ok, false);
  eq(E.calcLoan({ ...BASE, payments: [{ dateKey: 'bad', amountPaise: 100 }] }, RULE, '2026-03-20').ok, false);
});

if (failures) { console.log('\nFAIL: ' + failures + ' check(s) failed'); process.exit(1); }
console.log('\nPASS: loan engine v2 golden cases (remaining-base, cap, grace, targeted, waiver, overpay)');
