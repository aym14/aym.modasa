/* Step 4 guards (LOAN-NEW-PROCESS-GU.md): one booking door for the manual
   form, cloud apply and direct entry; slab guarantor count + one-active-loan
   (reasoned Admin exception D3) enforced at booking; ruleSnapshot +
   engineVersion stamped on every new loan (D5).
   Run: node tools/loan-booking-core.test.cjs */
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
const index = read('index.html');
const E = require(path.join(root, 'modules', 'aym-loan-engine-v2.js'));

check('engine v2 loads before registry.js in index.html', () => {
  const a = index.indexOf('aym-loan-engine-v2.js'), b = index.indexOf('id="registry"');
  assert(a > 0 && b > a, 'script order wrong');
});

check('helpers stamp rule snapshot and detect active records (functional)', () => {
  const start = registry.indexOf('window.aymLoanRuleSnapshot');
  const end = registry.indexOf('LedgerFeatures.loanForms.bookLoanForm', start);
  assert(start > 0 && end > start, 'helper slice not found');
  let legacyDue = 10;
  const box = {
    window: { AYMLoanEngineV2: E, AYMLoanStore: require(path.join(root, 'modules', 'loan', 'store.js')) },
    loanPenaltyPct: () => 8,
    LOAN_CFG: { dueDay: 10, cutoffDay: 15, assessDay: 11, graceDays: 1, penaltyCapMonths: 0, cfgVersion: 7, oneLoanPerMember: 1 },
    moduleRecords: [],
    loanCents: (v) => Math.round(Number(v || 0) * 100),
    getRecordTotalDue: () => legacyDue,
    todayStr: () => '2026-04-20'
  };
  vm.runInNewContext(registry.slice(start, end), box);
  const snap = box.window.aymLoanRuleSnapshot();
  assert(snap.engineVersion === 2 && snap.penaltyBase === 'full', 'snapshot base/version (D1: full installment)');
  assert(snap.penaltyPercent === 8 && snap.cfgVersion === 7 && snap.graceDays === 1, 'snapshot values');
  assert(snap.penaltyCapAttempts === null, 'cfg cap 0 stays unlimited per loan until D2 is decided');

  const legacy = { id: 'l1', partyId: 'p1', totalInstallments: 3, amount: 3000, installmentAmount: 1000, payments: [] };
  box.moduleRecords = [legacy];
  assert(box.window.aymLoanIsActiveRecord(legacy) === true, 'legacy active record not detected');
  legacyDue = 0;
  assert(box.window.aymLoanIsActiveRecord(legacy) === false, 'settled legacy record still active');

  const v2rec = {
    id: 'v1', partyId: 'p1', engineVersion: 2, totalInstallments: 3, amount: 3000, installmentAmount: 1000,
    loanDate: '2026-01-05', penaltyPercent: 20, payments: [
      { date: '2026-02-10', amount: 1000 }, { date: '2026-03-10', amount: 1000 }, { date: '2026-04-10', amount: 1000 }
    ],
    ruleSnapshot: { engineVersion: 2, penaltyBase: 'remaining', penaltyPercent: 20, dueDay: 10, cutoffDay: 15, assessDay: 11, graceDays: 0, penaltyCapAttempts: null }
  };
  assert(box.window.aymLoanIsActiveRecord(v2rec) === false, 'fully paid v2 record must be inactive');
  v2rec.payments = v2rec.payments.slice(0, 2);
  assert(box.window.aymLoanIsActiveRecord(v2rec) === true, 'v2 record with principal due must be active');
  assert(box.window.aymLoanActiveRecordFor('p1', 'v1') === null, 'excluded record must not block itself');
});

check('bookLoanForm enforces guarantor count and active-loan exception, stamps snapshot', () => {
  const at = registry.indexOf('LedgerFeatures.loanForms.bookLoanForm = function');
  const body = registry.slice(at, registry.indexOf('LedgerFeatures.loanForms.confirmLoanAccept', at));
  for (const needle of ['જામીનદાર જરૂરી છે', 'Exception માટે કારણ નોંધો', 'aymLoanActiveRecordFor', 'engineVersion: 2', 'ruleSnapshot: _ruleSnapshot', 'bookingException']) {
    assert(body.includes(needle), 'bookLoanForm missing: ' + needle);
  }
});

check('direct-entry loan goes through the same active-loan guard and stamps', () => {
  const at = registry.indexOf("if (loanCents(r.amount) !== loanCents(LOAN_PLANS[pi].amount))");
  const seg = registry.slice(at, at + 2600);
  assert(seg.includes('aymLoanActiveRecordFor'), 'direct entry lacks active-loan guard');
  assert(seg.includes('Exception માટે કારણ નોંધો'), 'direct entry lacks exception reason');
  const createAt = registry.indexOf("directEntry: !!_plan,");
  const createSeg = registry.slice(createAt, createAt + 700);
  assert(createSeg.includes('ruleSnapshot: _plan ? window.aymLoanRuleSnapshot() : null'), 'direct record not stamped');
  assert(createSeg.includes('bookingException:'), 'direct record lacks exception stamp');
});

check('cloud apply still delegates to the one booking writer (no second writer)', () => {
  const at = registry.indexOf('LedgerFeatures.loanForms.applyPartyForm = async function');
  const body = registry.slice(at, registry.indexOf('window.aymApplyPartyForm', at));
  assert(body.includes('bookLoanFormAsync(form, startDate)'), 'applyPartyForm must delegate to the server-first booking door');
  assert(!/moduleRecords\.push/.test(body), 'applyPartyForm must not write records itself');
});

check('npm test runs this file', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(/loan-booking-core\.test\.cjs/.test(pkg.scripts['test:all'] || pkg.scripts.test), 'not wired into test:all');
});

if (failures) { console.log('\nFAIL: ' + failures + ' check(s) failed'); process.exit(1); }
console.log('\nPASS: booking core guards + rule snapshot stamps on every door (D3/D4/D5)');
