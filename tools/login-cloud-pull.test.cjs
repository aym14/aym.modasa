#!/usr/bin/env node
/**
 * Login-time cloud bootstrap contract.
 *
 * A second device (a new phone, a reinstalled laptop) has the cloud coordinates
 * from a Join link — GitHub repo + token, a sync server, or Supabase — but no
 * Auto Sync switch yet. Ledger + user accounts must still arrive there, so a
 * brand-new device can log in and immediately show the latest data.
 *
 * Rules pinned here:
 *   1. A pull (read-only) is allowed as soon as the provider is configured;
 *      it must NOT depend on `cloudCfg.autoSync`.
 *   2. A push (writes to the shared cloud) still requires Auto Sync + a session,
 *      and for Supabase still requires the Admin role.
 *   3. A device whose merged data equals the cloud copy publishes nothing, so a
 *      bootstrap pull cannot create a no-op GitHub commit.
 *   4. The gates are wired at every call site: the login-screen pull, the
 *      periodic check, and the doLogin retry wrapper.
 *
 * Functions are read verbatim out of site/index.html, so renaming or re-gating
 * one of them fails this test instead of silently breaking fresh devices.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'site', 'index.html');
const html = fs.readFileSync(file, 'utf8');

const cut = (from, to, label) => {
  const start = html.indexOf(from);
  const end = html.indexOf(to, start + from.length);
  if (start < 0 || end < 0) throw new Error(`${label} must stay extractable from site/index.html`);
  return html.slice(start, end);
};

const configBlock = cut(
  '  function nsCloudConfigured(){',
  '  function nsCloudReady(){',
  'the provider configuration check'
);
const gateBlock = configBlock + '\n' + cut(
  '  function nsCloudEnabled(){',
  '  /* Sync user accounts + messages too',
  'the cloud gate helpers'
);

const failures = [];
const check = (name, ok) => { if (!ok) failures.push(name); };

/* ---- 1. behaviour: what may run without Auto Sync ---- */
const sandbox = {
  cloudCfg: null,
  // Only the leaf helpers are stubbed; nsCloudConfigured / nsCloudEnabled /
  // nsCloudPullReady themselves are the shipped code.
  supabaseLoadSession: () => sandbox.__supabaseSession,
  nsServerReady: () => sandbox.__serverReady,
  nsGhReady: () => sandbox.__ghReady,
  isAdmin: () => sandbox.__admin
};
vm.createContext(sandbox);
vm.runInContext(`${gateBlock}\nthis.n = { nsCloudConfigured, nsCloudEnabled, nsCloudPullReady, nsAdminOn };`, sandbox);

// every case starts from "everything the provider needs is present"
const DEFAULTS = { __supabaseSession: true, __serverReady: true, __ghReady: true, __admin: true };
const CLOUD_BASE = { supabaseUrl: 'https://example.supabase.co', supabaseAnonKey: 'anon', apiKey: 'k', binId: 'b' };
const setup = (provider, autoSync, flags) => {
  Object.assign(sandbox, DEFAULTS, flags || {});
  sandbox.cloudCfg = Object.assign({ provider, autoSync: !!autoSync }, CLOUD_BASE);
  const run = fn => vm.runInContext(`n.${fn}()`, sandbox);
  return { configured: run('nsCloudConfigured'), pull: run('nsCloudPullReady'), push: run('nsCloudEnabled') };
};

check('a fresh device with GitHub config may pull but not push',
  (() => { const r = setup('github', false); return r.configured && r.pull && !r.push; })());
check('the same device may push once Auto Sync is on',
  (() => { const r = setup('github', true); return r.pull && r.push; })());
check('JSONBin coordinates behave the same way',
  (() => { const r = setup('jsonbin', false); return r.pull && !r.push; })());
check('a sync server behaves the same way',
  (() => { const r = setup('server', false); return r.pull && !r.push; })());
check('Supabase without a local session may neither pull nor push',
  (() => { const r = setup('supabase', true, { __supabaseSession: false }); return !r.configured && !r.pull && !r.push; })());
check('Supabase Admin with a session may pull and push',
  (() => { const r = setup('supabase', true); return r.pull && r.push; })());
check('nothing is reachable without cloud configuration',
  (() => { const r = setup('github', true, { __ghReady: false }); return !r.configured && !r.pull && !r.push; })());
check('a missing provider key or bin id closes every path',
  (() => { sandbox.cloudCfg = { provider: 'jsonbin', autoSync: true };
            const r = { configured: vm.runInContext('n.nsCloudConfigured()', sandbox),
                        pull: vm.runInContext('n.nsCloudPullReady()', sandbox) };
            return !r.configured && !r.pull; })());
check('the pull helper keeps its read-only rationale comment',
  /read-only/.test(gateBlock));

/* ---- 2. wiring: the gates are used at every call site ---- */
check('the login-screen pull is gated on the pull helper, not Auto Sync',
  /async function nsLoginCloudPull\(\)\{\s*\n\s*if \(nsSyncBusy \|\| !nsCloudPullReady\(\)\) return false;/.test(html));
check('the periodic check keeps running for the login screen without Auto Sync',
  /if \(!nsCloudEnabled\(\) && !nsCloudPullReady\(\)\) return;/.test(html));
check('a logged-in device still only auto-pulls with Auto Sync, while a forced pull always runs',
  /if \(!nsCloudEnabled\(\) && forceFull !== true\) return;/.test(html));
check('a failed first login on a fresh device pulls the accounts',
  /if \(!logged && nsCloudPullReady\(\)\)/.test(html));
check('a successful login fetches the newest ledger immediately',
  /\} else if \(logged\) \{[\s\S]{0,400}nsEnableAutoSyncOnLogin\(\);[\s\S]{0,300}nsAutoPullCheck\(true\);/.test(html));
check('the cloud fetch is retried against the pulled accounts',
  /var got = await nsLoginCloudPull\(\);[\s\S]{0,260}if \(!logged && got\) r = await nsOrigDoLogin\.apply\(this, arguments\);/.test(html));
check('the failure hint tells the user which side to check',
  /ક્લાઉડમાંથી પણ લવી શકાયું નહીં/.test(html));
check('a normal push still needs Auto Sync and a session',
  /if \(nsSyncBusy \|\| !nsSessionOn\(\) \|\| \(!force && !nsCloudEnabled\(\)\)\) return false;/.test(html));
check('a push with nothing of its own publishes no revision',
  /if \(got && got\.record && nsFingerprint\(merged\) === nsFingerprint\(got\.record\)\) \{/.test(html));
check('user accounts ride along in the synced payload (fresh device must be able to log in)',
  /d\.users = users/.test(html));

check('the login screen offers a one-tap cloud fetch',
  /id="loginCloudPullLink"[^>]*window\.aymLoginScreenPull\?window\.aymLoginScreenPull\(\)/.test(html));
check('that fetch only needs the provider to be configured',
  /window\.aymLoginScreenPull = async function\(\)\{[\s\S]{0,260}if \(!nsCloudConfigured\(\)\) \{/.test(html));
check('it tells a Supabase device to verify the email OTP first',
  /Supabaseમાં Email OTP ચકાસ્યા પછી ડેટા આપોઆપ લવાશે/.test(html));
check('it tells a GitHub/JSONBin device without settings to use the Join link',
  /Admin device નો Join link ખોલો અથવા Repo \+ Token ભરો/.test(html));
check('it reports what arrived so a stale device is obvious',
  /'✅ ક્લાઉડથી ' \+ entryCount \+ ' એન્ટ્રી અને ' \+ accountCount \+ ' એકાઉન્ટ લવાયાં — હવે લોગીન કરો\.'/.test(html));
check('a verified Supabase Admin session pulls immediately',
  /showToast\('✅ Supabase Admin જોડાયું'\);\s*\/\*[\s\S]{0,420}await window\.aymLoginScreenPull\(\);/.test(html));
check('an already-logged-in device uses the full forced pull instead',
  /if \(typeof currentSession !== 'undefined' && currentSession\) return await nsAutoPullCheck\(true\);/.test(html));

if (failures.length) {
  console.error('FAIL: login-time cloud bootstrap');
  failures.forEach(f => console.error('  - ' + f));
  process.exit(1);
}
console.log('PASS: a configured device pulls the cloud ledger and accounts before and right after login, without Auto Sync');
