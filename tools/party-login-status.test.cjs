#!/usr/bin/env node
/*
 * tools/party-login-status.test.cjs — the Admin Member list must not call a
 * self-registered Party "લોગિન નથી" (Not logged in).
 *
 * The badge used to read only the Admin device's local `users`: a Party who
 * registered on their own phone has a server account
 * (aym_party_password_accounts / aym_party_auth_links / aym_org_members) but
 * no local entry on the Admin's device, so the list showed "Not logged in"
 * next to a member whose login worked.
 *
 * The fix has three layers, and this test pins each one:
 *   1. a server RPC (20261225120000) returns the org's logged-in party_refs
 *      to ACTIVE ADMIN callers only;
 *   2. registry.js fetches it (window.__aymPartyLoginStatus), also accepts
 *      the synced party record's registeredAt stamp, and uses that for both
 *      the "લોગિન નથી" badge and the create-login key button;
 *   3. look-a.js (the la-tag in the screenshot) and aympoScript.js (the
 *      email-line badge) honour the same server truth.
 *
 * Run: node tools/party-login-status.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
/* Tests normally run against the built site/ mirror; fall back to the
   canonical root modules so this file also works before a build. */
function readModule(name) {
  const sitePath = path.join(ROOT, 'site', name);
  return fs.existsSync(sitePath) ? fs.readFileSync(sitePath, 'utf8') : read(name);
}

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

const migration = read('supabase/migrations/20261225120000_aym_admin_party_login_status.sql');
const registry = readModule('modules/registry.js');
const lookA = readModule('modules/look-a.js');
const aympo = readModule('modules/aympoScript.js');
const sqlTest = read('supabase/tests/admin-party-login-status.sql');

console.log('Party login status — Admin list must see server registrations');

/* ------------------------------------------------------------------ 1. RPC */
check('the RPC is admin-gated inside SQL, not just hidden in the UI', () => {
  assert(/create\s+or\s+replace\s+function\s+public\.aym_admin_party_login_status/i.test(migration), ' RPC function missing');
  assert(/security\s+definer/i.test(migration), 'RPC must be security definer (the source tables are service-role only)');
  assert(/m\.role\s*=\s*'admin'/i.test(migration), 'RPC must require an admin membership');
  assert(/m\.is_active/i.test(migration), 'RPC must require an active membership');
  assert(/auth\.uid\(\)/i.test(migration), 'RPC must scope to the caller (auth.uid())');
  return 'admin + active + auth.uid()';
});

check('the RPC unions the three server rows a finished registration writes', () => {
  ['aym_party_password_accounts', 'aym_party_auth_links', 'aym_org_members'].forEach((t) => {
    assert(migration.includes(t), 'RPC does not consult ' + t);
  });
  assert(/revoke all on function public\.aym_admin_party_login_status\(uuid\) from public, anon/i.test(migration), 'RPC must be revoked from public/anon');
  assert(/grant execute on function public\.aym_admin_party_login_status\(uuid\) to authenticated/i.test(migration), 'RPC must be granted to authenticated');
  return 'password account + auth link + party membership';
});

check('the payload carries no auth_user_id', () => {
  assert(!/auth_user_id'\s*,/.test(migration.replace(/m\.auth_user_id/g, '')), 'payload build_object must not include auth_user_id');
  return 'party_ref + booleans only';
});

check('the SQL test covers admin / party / foreign-org callers', () => {
  assert(sqlTest.includes('aym_admin_party_login_status'), 'SQL test does not call the RPC');
  assert(/42501/.test(sqlTest), 'SQL test does not assert the refusal errcode');
  assert(/p-never-registered/.test(sqlTest), 'SQL test does not cover a party with no server login');
  return 'all three caller kinds';
});

/* -------------------------------------------------------------- 2. registry */
check('registry fetches the RPC and caches it on window', () => {
  assert(registry.includes('/rest/v1/rpc/aym_admin_party_login_status'), 'registry does not call the RPC');
  assert(registry.includes('__aymPartyLoginStatus'), 'registry does not cache the result where look-a/aympo can read it');
  assert(registry.includes('p_organization_id'), 'RPC call must pass the organization id');
  return 'window.__aymPartyLoginStatus';
});

check('a synced registeredAt stamp counts as logged in', () => {
  assert(/function aymPartyHasServerLogin/.test(registry), 'registry helper aymPartyHasServerLogin is missing');
  assert(/p\.registeredAt/.test(registry), 'registry helper does not check registeredAt');
  return 'registeredAt OR server map';
});

check('the "લોગિન નથી" badge and the create-login button both honour server login', () => {
  assert(/if \(!hasLogin && isAdmin\(\)\)/.test(registry), '"લોગિન નથી" badge is not gated by hasLogin');
  assert(/\$\{hasLogin \? '' : `<button class="btn btn-xs settings-party-create-login-button"/.test(registry),
    'create-login key button is not gated by hasLogin (local users only)');
  return 'badge + button';
});

/* ---------------------------------------------------------------- 3. look-a */
check('look-a tag honours the server map and registeredAt', () => {
  assert(lookA.includes('__aymPartyLoginStatus'), 'look-a does not consult the server status map');
  assert(lookA.includes('registeredAt'), 'look-a does not consult the registeredAt stamp');
  assert(/var loggedIn = serverLogin \? true :/.test(lookA), 'look-a loggedIn does not prefer the server truth');
  return 'la-tag';
});

/* ----------------------------------------------------------------- 4. aympo */
check('aympo badge no longer equates "no local user" with "no login"', () => {
  assert(/function serverLoginOf\(p\)/.test(aympo), 'aympo serverLoginOf helper is missing');
  assert(/if \(!u && serverLogin\) return \{ cls: 'ok', label: 'લોગિન છે'/.test(aympo),
    'badgeOf must report a server login when there is no local user');
  assert(/if \(!u && !serverLogin\) return \{ cls: 'none', label: 'લોગિન નથી'/.test(aympo),
    'badgeOf must still report no-login when neither exists');
  return 'badgeOf(u, email, serverLogin)';
});

console.log('');
if (failures) {
  console.log('party-login-status: ' + failures + ' FAILED');
  process.exit(1);
}
console.log('party-login-status: all green');
