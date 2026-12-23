#!/usr/bin/env node
/*
 * tools/party-registration-email-required.test.cjs
 *
 * The Party registration form used to say "ઈમેલ આઇડી (વૈકલ્પિક)" and the server
 * answered `{ ok: true, email: '', skip_otp: true }` — a Party could set a Party
 * password with no address anybody had verified, so a forgotten password had
 * nowhere to go and the Admin had to repair the record by hand.
 *
 * v1.2.179 makes the address a required field of the same three-step flow:
 *   1. mobile verified,
 *   2. form with name, father, birth date, address, occupation AND e-mail,
 *   3. e-mail OTP verified and only then the Party's own password.
 *
 * These checks are structural on purpose (no DOM, no network): they pin the
 * three places that have to agree — the browser, the Edge Function and the SQL
 * RPC — so the skip path cannot quietly come back through one of them.
 *
 * Run: node tools/party-registration-email-required.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, 'site');

let failures = 0;
function check(name, fn) {
  try {
    const detail = fn();
    console.log('  ok    ' + name + (detail ? ' — ' + detail : ''));
  } catch (error) {
    failures += 1;
    console.log('  FAIL  ' + name + ' — ' + error.message);
  }
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const login = read('party-mobile-email-login.js');
const edge = read('supabase/functions/party-mobile-registration/index.ts');
const migrations = fs.readdirSync(path.join(ROOT, 'supabase', 'migrations')).filter((n) => n.endsWith('.sql')).sort();

console.log('Party registration — the e-mail is required, the password comes after its OTP');

/* ------------------------------------------------------------------ 1. the form */

check('the registration form asks for the e-mail as a required field', () => {
  assert(/<label for="aymRegEmail">ઈમેલ આઇડી \*<\/label>/.test(login), 'the e-mail label lost its * (required mark)');
  assert(!/ઈમેલ આઇડી \(વૈકલ્પિક\)|ઈમેલ આઇડી \(ફરજિયાત નથી\)/.test(login), 'the form still calls the e-mail optional');
  const field = login.slice(login.indexOf('id="aymRegEmail"'), login.indexOf('id="aymRegEmail"') + 260);
  assert(/required/.test(field), 'the <input id="aymRegEmail"> is not marked required');
  assert(/type="email"/.test(field), 'the field is not type="email"');
  return 'label + required + type=email';
});

check('an empty or malformed address is refused before the server is called', () => {
  assert(/if\(!email\)\{showError\(root,'ઈમેલ આઇડી ફરજિયાત છે/.test(login), 'an empty address is not refused with its own message');
  assert(/\^\[\^\\s@\]\+@\[\^\\s@\]\+\\\.\[\^\\s@\]\+\$/.test(login), 'the address is not format-checked on the phone');
  const at = login.indexOf('async function submitRegistrationFormStep');
  const body = login.slice(at, login.indexOf('function renderRegistrationPasswordStep', at));
  const guardAt = body.search(/if\(!email\)/);
  const callAt = body.indexOf("action:'submit_form'");
  assert(guardAt > 0 && callAt > guardAt, 'the empty-address guard must run before submit_form is sent');
  return 'refused on the phone';
});

check('there is no skip-the-OTP path left in the registration flow', () => {
  assert(!/skipOtp/.test(login), 'party-mobile-email-login.js still carries a skipOtp branch');
  assert(!/skip_otp/.test(login), 'the client still reads a skip_otp reply');
  const at = login.indexOf('function renderRegistrationPasswordStep');
  const body = login.slice(at, login.indexOf('async function completeRegistrationStep', at));
  assert(/id="aymRegOtp"/.test(body), 'step 3 has no OTP field');
  assert(/id="aymRegNewPw"/.test(body) && /id="aymRegConfirmPw"/.test(body), 'step 3 has no password fields');
  assert(!/ઈમેલની જરૂર નથી/.test(body), 'step 3 still says the e-mail is not needed');
  return 'OTP + password, always';
});

check('the password is only written together with a 6–10 digit OTP', () => {
  const at = login.indexOf('async function completeRegistrationStep');
  const body = login.slice(at, login.indexOf('/* ======', at));
  assert(/if\(token\.length<6\|\|token\.length>10\)/.test(body), 'the OTP length is not always enforced');
  assert(!/f\.email&&\(token\.length/.test(body), 'the OTP is still only checked when an e-mail happens to be present');
  assert(/action:'complete_registration'[\s\S]{0,400}token:token[\s\S]{0,120}password:pw/.test(body), 'the request no longer carries both the token and the password');
  return 'one call, both halves';
});

/* ------------------------------------------------------------------ 2. the server */

check('the Edge Function refuses a blank address for every form action', () => {
  const at = edge.indexOf('function validateFormFields');
  const body = edge.slice(at, edge.indexOf('async function handle', at));
  assert(/!email \|\| !EMAIL_RE\.test\(email\)/.test(body), 'validateFormFields still allows an empty e-mail (expected `!email || !EMAIL_RE.test(email)`)');
  assert(!/email !== '' &&/.test(body), 'the old "only check it when non-empty" shape is back');
  assert(!/skip_otp/.test(edge), 'the function can still reply skip_otp');
  return 'blank is invalid_registration_fields';
});

check('the Edge Function always verifies the OTP before creating the password', () => {
  assert(!/emailNeedsProof/.test(edge), 'the e-mail proof is still conditional');
  assert(/if \(token\.length < 6 \|\| token\.length > 10 \|\| password\.length < 8/.test(edge), 'a missing token is not refused at the door');
  const verifyAt = edge.indexOf("url + '/auth/v1/verify'");
  const ledgerAt = edge.indexOf('aym_complete_party_mobile_registration');
  const authAt = edge.indexOf("'/auth/v1/token?grant_type=password'");
  assert(verifyAt > 0 && ledgerAt > verifyAt && authAt > ledgerAt, 'the order must be: verify OTP -> write ledger -> create the password account');
  return 'verify → write → password';
});

/* ------------------------------------------------------------------ 3. the database */

const emailRequired = migrations.filter((name) => /party_registration_email_required/.test(name));
check('a migration makes the registration RPC refuse a blank address', () => {
  assert(emailRequired.length === 1, 'expected exactly one *party_registration_email_required*.sql migration, found ' + emailRequired.length);
  const sql = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', emailRequired[0]), 'utf8');
  assert(/if nullif\(v_email, ''\) is null then[\s\S]{0,120}invalid_email/.test(sql), 'the RPC still accepts an empty e-mail');
  assert(/p_birth_date date default null/.test(sql), 'the ten-argument signature was changed');
  assert(/grant execute on function public\.aym_complete_party_mobile_registration\(uuid, text, text, text, text, text, text, text, text, date\) to service_role/.test(sql),
    'execute must stay restricted to service_role');
  assert(/v_result_email/.test(sql), 'the reply must still resolve its own e-mail (202612050001)');
  return emailRequired[0];
});

/* ------------------------------------------------------------------ 4. the mirrors */

check('the site/ mirrors carry the same registration module', () => {
  const a = fs.readFileSync(path.join(ROOT, 'party-mobile-email-login.js'));
  const b = fs.readFileSync(path.join(SITE, 'party-mobile-email-login.js'));
  assert(a.equals(b), 'party-mobile-email-login.js differs between the root and site/ — run node tools/build-site.cjs');
  assert(fs.readFileSync(path.join(ROOT, 'index.html')).equals(fs.readFileSync(path.join(SITE, 'index.html'))), 'index.html differs between the root and site/');
  return 'root == site';
});

check('package.json runs this file as part of npm test', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(String(pkg.scripts && (pkg.scripts['test:all'] || pkg.scripts.test) || '').includes('party-registration-email-required.test.cjs'),
    'npm test does not run tools/party-registration-email-required.test.cjs');
  return 'wired in';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' registration e-mail check(s) failed');
  process.exit(1);
}
console.log('PASS: Party registration requires a verified e-mail before the Party sets his own password');
