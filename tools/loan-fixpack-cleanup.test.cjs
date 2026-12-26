/* Step 7 guards (LOAN-NEW-PROCESS-GU.md): fixpack harmful wraps removed —
   one record edit never re-stamps every loan's penalty % (B6), an
   application creates no ledger entry before booking (pending-entry hack),
   form numbers are never reused (B10), and slabId rides the form + booked
   record instead of a bare plan index (B19).
   Run: node tools/loan-fixpack-cleanup.test.cjs */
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

check('B6: saving one record never propagates penalty % to other loans', () => {
  assert(!fixpack.includes('x.penaltyPercent == null) x.penaltyPercent = v'), 'retroactive % propagation still present');
  const at = fixpack.indexOf("wrap(AC, 'saveModuleRecord'");
  const seg = fixpack.slice(at, at + 900);
  assert(seg.includes('if (r) r.penaltyPercent = v'), 'edited record no longer honoured');
});

check('pending-entry hack removed: submit creates no ledger entry', () => {
  assert(!registry.includes("remarks: 'લોન ફોર્મ ' + f.comNo + ' · Pending'"), 'Pending entry creation still in registry');
  assert(registry.includes('staleIdx'), 'stale Pending cleanup missing on submit path');
  assert(registry.includes('f.entryId = null'), 'stale entryId not cleared');
  /* legacy sweep stays for entries older data already wrote */
  assert(fixpack.includes('remove stale "Pending" ledger entries'), 'legacy Pending sweep removed');
});

check('B10: form numbers come from a persistent never-reused counter', () => {
  const start = registry.indexOf('LedgerFeatures.loanForms.nextLoanComNo = function');
  const end = registry.indexOf('LedgerFeatures.loanForms.startNewLoanForm', start);
  assert(start > 0 && end > start, 'nextLoanComNo slice not found');
  const store = new Map();
  const box = {
    LedgerFeatures: { loanForms: {} },
    loanForms: [{ comNo: 'AYM-0041' }],
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, v)
    }
  };
  vm.runInNewContext(registry.slice(start, end), box);
  const next = box.LedgerFeatures.loanForms.nextLoanComNo;
  assert(next() === 'AYM-0042', 'counter did not pass the current max');
  box.loanForms = [];
  assert(next() === 'AYM-0043', 'deleted form number was reused');
  assert(store.get('fm_loan_com_seq_v1') === '43', 'counter not persisted');
});

check('B19: slabId + planSnapshot stamped on collect and on booked record', () => {
  const collectAt = registry.indexOf('collectLoanFormFromUI = function');
  const collectSeg = registry.slice(collectAt, collectAt + 1800);
  assert(collectSeg.includes('f.slabId = plan'), 'collect does not stamp slabId');
  assert(collectSeg.includes('f.planSnapshot = Object.assign({}, plan)'), 'collect does not snapshot the plan');
  const bookAt = registry.indexOf('bookLoanForm = function');
  const bookEnd = registry.indexOf('LedgerFeatures.loanForms.commitLoanBooking = function', bookAt);
  const bookSeg = registry.slice(bookAt, bookEnd > bookAt ? bookEnd : undefined);
  assert(bookSeg.includes("slabId: form.slabId || ''"), 'booked record carries no slabId');
});

check('npm test runs this file', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(/loan-fixpack-cleanup\.test\.cjs/.test(pkg.scripts['test:all'] || pkg.scripts.test), 'not wired into test:all');
});

if (failures) { console.log('\nFAIL: ' + failures + ' check(s) failed'); process.exit(1); }
console.log('\nPASS: penalty % stays per-loan, no pre-booking entries, numbers never reused, slabId everywhere (B6/B10/B19)');
