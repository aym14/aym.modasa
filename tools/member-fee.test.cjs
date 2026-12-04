'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'index.html'), 'utf8');
const marker = 'AYM Monthly Member Fee Allocation & Ledger Engine';
const idx = html.indexOf(marker);
assert(idx !== -1, 'AYM_MEMBER_FEE script block not found in site/index.html');
const start = html.lastIndexOf('<script>', idx) + '<script>'.length;
const end = html.indexOf('</script>', idx);
const code = html.slice(start, end);

const storage = new Map();
const sandbox = {
  window: {},
  document: {
    readyState: 'complete',
    getElementById: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {}
  },
  localStorage: {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v))
  },
  MutationObserver: function () { this.observe = () => {}; },
  categories: [{ id: 'cat-fee', name: 'સભ્ય ફી', type: 'income' }],
  parties: [{ id: 'p1', name: 'રમેશભાઈ', feeStartMonth: '2025-01' }],
  entries: []
};
sandbox.window = sandbox;
vm.runInNewContext(code, sandbox);

const mf = sandbox.window.AYM_MEMBER_FEE;
assert(mf, 'window.AYM_MEMBER_FEE must be defined');

const plain = (x) => JSON.parse(JSON.stringify(x));

// 1. User's exact example:
// Jan-Mar 2025 paid (600), Apr-Jun unpaid (600), July 2025 pays 400
// -> 200 to July 2025, 200 to April 2025; May & June 2025 remain due (400)
const entries1 = [
  { id: 'e1', partyId: 'p1', categoryId: 'cat-fee', type: 'income', date: '2025-01-10', amount: 200 },
  { id: 'e2', partyId: 'p1', categoryId: 'cat-fee', type: 'income', date: '2025-02-10', amount: 200 },
  { id: 'e3', partyId: 'p1', categoryId: 'cat-fee', type: 'income', date: '2025-03-10', amount: 200 }
];
const beforeJuly = mf.computePartyFeeLedger('p1', { entries: entries1, asOfMonth: '2025-06' });
assert.strictEqual(beforeJuly.totalDue, 600, 'Apr-Jun due should be 600');
assert.deepStrictEqual(plain(beforeJuly.dueMonths.map(d => d.month)), ['2025-04', '2025-05', '2025-06']);

const julyAllocs = mf.autoAllocatePayment(400, '2025-07', beforeJuly.startMonth, beforeJuly.paidByMonth, beforeJuly.rateFn);
assert.deepStrictEqual(plain(julyAllocs), [
  { month: '2025-04', amount: 200 },
  { month: '2025-07', amount: 200 }
], 'July 400 payment must allocate 200 to April 2025 and 200 to July 2025');

entries1.push({ id: 'e4', partyId: 'p1', categoryId: 'cat-fee', type: 'income', date: '2025-07-05', amount: 400, feeAllocations: julyAllocs });
const afterJuly = mf.computePartyFeeLedger('p1', { entries: entries1, asOfMonth: '2025-07' });
assert.strictEqual(afterJuly.totalDue, 400, 'Remaining due should be 400');
assert.deepStrictEqual(plain(afterJuly.dueMonths.map(d => d.month)), ['2025-05', '2025-06'], 'Only May and June 2025 should remain due');

// 2. Partial payment: 300 in July -> 200 to July, 100 to April (100 partial due)
const partialAllocs = mf.autoAllocatePayment(300, '2025-07', beforeJuly.startMonth, beforeJuly.paidByMonth, beforeJuly.rateFn);
assert.deepStrictEqual(plain(partialAllocs), [
  { month: '2025-04', amount: 100 },
  { month: '2025-07', amount: 200 }
]);

// 3. Advance payment: 600 when Jan-Jun all paid -> Jul, Aug, Sep
const paidAll = { '2025-01': 200, '2025-02': 200, '2025-03': 200, '2025-04': 200, '2025-05': 200, '2025-06': 200 };
const advAllocs = mf.autoAllocatePayment(600, '2025-07', '2025-01', paidAll, () => 200);
assert.deepStrictEqual(plain(advAllocs), [
  { month: '2025-07', amount: 200 },
  { month: '2025-08', amount: 200 },
  { month: '2025-09', amount: 200 }
]);

// 4. Manual override: user picks May + July instead of April + July
const manualAllocs = mf.allocateToSelectedMonths(400, ['2025-05', '2025-07'], beforeJuly.paidByMonth, beforeJuly.rateFn);
assert.deepStrictEqual(plain(manualAllocs), [
  { month: '2025-05', amount: 200 },
  { month: '2025-07', amount: 200 }
]);

// 5. Rate history: 200 until 2025-06, 300 from 2025-07
const cfg = { defaultRate: 300, rateHistory: [{ fromMonth: '2000-01', amount: 200 }, { fromMonth: '2025-07', amount: 300 }] };
assert.strictEqual(mf.getRateForMonth('2025-06', null, cfg), 200);
assert.strictEqual(mf.getRateForMonth('2025-07', null, cfg), 300);

console.log('✓ member-fee.test.cjs: all 5 scenarios passed (exact user example, partial, advance, manual override, rate history)');
