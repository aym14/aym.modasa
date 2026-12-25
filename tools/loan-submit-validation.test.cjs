/* Step 3 guards (LOAN-NEW-PROCESS-GU.md): Party payload takes its guarantor
   count from the slab (no hard-coded max-2), carries an idempotency key and
   thins an oversized signature; the server migration enforces the same rules
   and party-cloud maps each refusal to Gujarati.
   Run: node tools/loan-submit-validation.test.cjs */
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

const requests = read('party-requests.js');
const cloud = read('party-cloud.js');
const migration = read('supabase/migrations/20261225131000_aym_loan_submit_validation.sql');
const dbTest = read('supabase/tests/loan-submit-validation.sql');

check('client guarantor count comes from the slab, hard-coded max-2 removed', () => {
  assert(!requests.includes('વધુમાં વધુ બે જામીનદાર'), 'old max-2 refusal still present');
  assert(requests.includes('requiredGuarantors'), 'slab-derived required count missing');
  assert(requests.includes('loanGuarantors.length !== requiredGuarantors'), 'exact-count check missing');
});

check('client payload carries a stable idempotency key', () => {
  assert(requests.includes("idempotencyKey: 'loan-' + String(form.id || form.comNo"), 'idempotencyKey missing from payload');
});

check('oversized signature is thinned before submit', () => {
  assert(requests.includes('function thinSignatureToFit'), 'thinning helper missing');
  assert(requests.includes('payloadUtf8Bytes(payload) > 11500'), 'byte guard missing');
  assert(requests.includes('thinSignatureToFit(payload);'), 'payload not passed through the guard');
});

check('server migration enforces slab, count, terms, mobile, active loan, idempotency', () => {
  for (const needle of [
    'Loan slab does not match the requested amount.',
    'Loan guarantor count does not match the slab.',
    'Loan terms are not accepted.',
    'Loan application has an invalid mobile number.',
    'You already have an active loan.',
    "f.payload->>'idempotencyKey' = v_idem"
  ]) assert(migration.includes(needle), 'migration missing: ' + needle);
});

check('party-cloud maps every new refusal to Gujarati', () => {
  for (const needle of ['loan slab does not match', 'guarantor count does not match', 'loan terms are not accepted', 'already have an active loan']) {
    assert(cloud.includes(needle), 'error mapping missing: ' + needle);
  }
});

check('db test covers happy path, idempotent retry and each refusal', () => {
  for (const needle of ['Idempotent retry', 'Non-slab amount', 'Short guarantor count', 'Terms-less', 'Short mobile', 'active loan was accepted']) {
    assert(dbTest.includes(needle), 'db test missing case: ' + needle);
  }
});

check('npm test runs this file', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(/loan-submit-validation\.test\.cjs/.test(pkg.scripts['test:all'] || pkg.scripts.test), 'not wired into test:all');
});

if (failures) { console.log('\nFAIL: ' + failures + ' check(s) failed'); process.exit(1); }
console.log('\nPASS: submit validation is enforced client + server + Gujarati errors (B7/B15)');
