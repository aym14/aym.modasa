#!/usr/bin/env node
/*
 * tools/party-directory.test.cjs — the names a Party's phone may ask for.
 *
 * A Party's device holds a projection of its own record only, so the guarantor
 * datalist that the Admin fills from `parties` was empty on a Party's phone:
 * every guarantor had to be typed in full, with the mobile and the address.
 * v1.2.168 adds one narrow server function — public.aym_party_directory(uuid,
 * text) — that returns name, mobile and address of the ledger's parties to an
 * active Party of that same ledger, and nothing else.
 *
 * Run: node tools/party-directory.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');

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

const migrations = fs.readdirSync(path.join(ROOT, 'supabase', 'migrations'))
  .filter((f) => f.endsWith('_aym_party_directory.sql'));
const sql = migrations.length ? read(path.join('supabase', 'migrations', migrations[0])) : '';
const cloud = read('party-cloud.js');
const siteCloud = read('site/party-cloud.js');
const requests = read('party-requests.js');
const siteRequests = read('site/party-requests.js');

check('both copies of each side-car are one file', () => {
  assert(cloud === siteCloud, 'site/party-cloud.js drifted');
  assert(requests === siteRequests, 'site/party-requests.js drifted');
  return 'party-cloud.js + party-requests.js';
});

check('the function exists as a migration', () => {
  assert(migrations.length === 1, 'expected exactly one *_aym_party_directory.sql, found ' + migrations.length);
  assert(/create or replace function public\.aym_party_directory\(\s*p_organization_id uuid,\s*p_sync_key text\s*\) returns jsonb/i.test(sql),
    'the signature is not (uuid, text) → jsonb');
  return migrations[0];
});

check('it runs as the database, not as the caller', () => {
  assert(/security definer/.test(sql), 'it must be security definer to read the snapshot at all');
  assert(/set search_path = ''/.test(sql), 'search_path must be empty (the house rule)');
  assert(/stable/.test(sql), 'it only reads');
});

check('a verified email is required before anything is read', () => {
  assert(/aym_verified_email\(\)/.test(sql), 'the verified email is not consulted');
  assert(/Verified email sign-in required\./.test(sql), 'the refusal is missing');
});

check('only an active Party of that same ledger may ask', () => {
  assert(/join public\.aym_org_members m/.test(sql), 'membership is not checked');
  assert(/m\.role = 'party'/.test(sql) && /m\.is_active/.test(sql), 'the membership must be an active party');
  assert(/m\.auth_user_id = \(select auth\.uid\(\)\)/.test(sql), 'the membership must belong to the caller');
  assert(/pp\.email = verified_email/.test(sql), 'the projection must be the caller\'s own');
  assert(/Party account is not linked to this ledger\./.test(sql), 'the refusal is missing');
});

check('exactly three fields leave the server', () => {
  const fields = (sql.match(/'name', btrim|'mobile', btrim|'address', btrim/g) || []).length;
  assert(fields === 3, 'expected name + mobile + address, found ' + fields);
  for (const leak of ["'email'", "'occupation'", "'fatherName'", "'createdAt'", "'entries'", "'loanForms'", "'moduleRecords'"]) {
    assert(sql.indexOf(leak) < 0, 'the directory must never return ' + leak);
  }
  return 'name · mobile · address';
});

check('the answer is ordered, capped and free of deleted rows', () => {
  assert(/order by lower\(btrim\(coalesce\(p ->> 'name', ''\)\)\)/.test(sql), 'the list is not sorted by name');
  assert(/limit 500/.test(sql), 'the answer is not capped');
  assert(/deletedAt/.test(sql) && /'deleted'/.test(sql), 'a soft-deleted party would still be listed');
  assert(/nullif\(btrim\(coalesce\(p ->> 'name', ''\)\), ''\) is not null/.test(sql), 'nameless rows must be skipped');
});

check('only a signed-in user may call it', () => {
  assert(/revoke all on function public\.aym_party_directory\(uuid, text\) from public, anon;/.test(sql), 'anon still holds the grant');
  assert(/grant execute on function public\.aym_party_directory\(uuid, text\) to authenticated;/.test(sql), 'authenticated cannot call it');
});

check('the client asks through the same identity it already uses', () => {
  assert(/api\.listPartyDirectory=async function\(\)/.test(cloud), 'party-cloud has no listPartyDirectory');
  assert(/\/rest\/v1\/rpc\/aym_party_directory/.test(cloud), 'the RPC is not called');
  assert(/p_organization_id:parts\[1\],p_sync_key:parts\.slice\(2,-1\)\.join\(':'\)/.test(cloud),
    'the ledger is not derived from the session id the way submitPartyForm derives it');
  assert(/Array\.isArray\(result\)\?result:\[\]/.test(cloud), 'a non-array answer must not become a crash');
  return 'org + sync_key from cloud:<org>:<key>:<ref>';
});

check('the phone caches the list and fills the guarantor picker', () => {
  assert(/aym_party_directory_v1/.test(requests), 'the cache key is missing');
  assert(/DIRECTORY_TTL = 6 \* 60 \* 60 \* 1000/.test(requests), 'the cache never expires');
  assert(/saved\.owner !== draftOwner\(\)/.test(requests), 'one Party could read another Party\'s cache');
  assert(/loanFormGuarantorList/.test(requests), 'the picker is not touched');
  assert(/applyGuarantorDirectory\(\)/.test(requests), 'the list is never applied');
});

check('picking a name fills the mobile and the address — never overwrites typing', () => {
  const body = requests.slice(requests.indexOf('function applyGuarantorDirectory'), requests.indexOf('function paintPartyApplications'));
  assert(/!mobileEl\.value\.trim\(\)/.test(body), 'an existing mobile would be overwritten');
  assert(/!addressEl\.value\.trim\(\)/.test(body), 'an existing address would be overwritten');
  assert(/function tenDigits\(/.test(requests), 'a +91 mobile is not reduced to ten digits');
  assert(/fireField\(mobileEl\)/.test(body), 'the filled field does not announce itself (draft, declaration)');
  assert(/if \(applyingDirectory\) return 0/.test(body), 'the fill could loop on its own input events');
});

check('the form never waits for the server', () => {
  const prepare = requests.slice(requests.indexOf('function prepareLoanFormUx'), requests.indexOf('function wireLoanDraftAutosave'));
  assert(/applyGuarantorDirectory\(\);/.test(prepare), 'the cached list is not applied first');
  assert(/if \(!directoryFresh\(\)\) loadPartyDirectory\(\)/.test(prepare), 'a refresh is not requested when the cache is stale');
  assert(/\.catch\(function \(\) \{\}\)/.test(prepare), 'a failed fetch must not break the form');
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' check(s)');
  process.exit(1);
}
console.log('\nPASS: the Party directory (name · mobile · address, nothing else)');
