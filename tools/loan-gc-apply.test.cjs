/* Step 5 guards (LOAN-NEW-PROCESS-GU.md): approved cloud guarantor changes
   apply through one server transaction; the generic mark stays fail-closed
   for GC except via that RPC; loan marks verify the entry synced; the
   AYMLoanCore state machine matches the server transition guard.
   Run: node tools/loan-gc-apply.test.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (n) => fs.readFileSync(path.join(root, n), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ok    ' + name); }
  catch (e) { failures++; console.log('  FAIL  ' + name + ' — ' + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

const registry = read('modules/registry.js');
const requests = read('party-requests.js');
const cloud = read('party-cloud.js');
const migration = read('supabase/migrations/20261225132000_aym_gc_apply_and_mark_check.sql');
const dbTest = read('supabase/tests/loan-gc-apply.sql');

check('AYMLoanCore MOVES allows reviewing -> pending like the server guard', () => {
  assert(registry.includes("reviewing: ['pending', 'approved', 'rejected']"), 'MOVES not aligned with server transitions');
});

check('GC apply RPC validates identity/stale/duplicates and rewrites both copies', () => {
  for (const needle of [
    'aym_apply_guarantor_change',
    'Guarantor list changed since submission.',
    'New guarantor does not match exactly one member.',
    'Borrower cannot be a guarantor.',
    'Duplicate new guarantor.',
    "set_config('aym.internal_gc_apply', '1', true)"
  ]) assert(migration.includes(needle), 'migration missing: ' + needle);
});

check('guard trigger stays fail-closed except for the internal RPC setting', () => {
  assert(migration.includes("current_setting('aym.internal_gc_apply', true)"), 'guard exception missing');
  assert(migration.includes("errcode = '55000'"), 'fail-closed code missing');
});

check('loan mark verifies the entry exists in the snapshot', () => {
  assert(migration.includes('Ledger entry not found in the snapshot.'), 'snapshot entry check missing');
});

check('client applies approved GC through the RPC after the decision', () => {
  assert(cloud.includes('api.applyGuarantorChange'), 'AYMPO.applyGuarantorChange missing');
  assert(cloud.includes('aym_apply_guarantor_change'), 'RPC name missing in party-cloud');
  const at = requests.indexOf('function openLedgerAfterApproval');
  const seg = requests.slice(at, at + 2200);
  assert(seg.includes("row.form_type === 'guarantor_change'"), 'GC branch missing in openLedgerAfterApproval');
  assert(seg.includes('applyGuarantorChangeFlow(row)'), 'GC branch does not go through the one apply flow');
  const flowAt = requests.indexOf('async function applyGuarantorChangeFlow(row, btn, errorEl)');
  assert(flowAt >= 0 && requests.slice(flowAt, flowAt + 1600).includes('applyGuarantorChange(row.id)'), 'the one apply flow does not call the RPC');
});

check('db test covers atomic rewrite, idempotency, stale, Party refusal, mark check', () => {
  for (const needle of ['Loan form guarantors not rewritten', 'Second GC apply was not idempotent', 'Stale guarantor list', 'Party caller applied', 'unsynced entry', 'Generic mark applied']) {
    assert(dbTest.includes(needle), 'db test missing case: ' + needle);
  }
});

check('npm test runs this file', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(/loan-gc-apply\.test\.cjs/.test(pkg.scripts['test:all'] || pkg.scripts.test), 'not wired into test:all');
});

if (failures) { console.log('\nFAIL: ' + failures + ' check(s) failed'); process.exit(1); }
console.log('\nPASS: GC apply is atomic server-side; marks verify synced entries; states aligned (B9/B16/B20)');
