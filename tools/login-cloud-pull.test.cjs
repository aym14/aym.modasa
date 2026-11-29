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
 *   5. Opening the page runs that login-screen pull by itself (nsBootPull), so the
 *      card needs no manual link — but a Party device must still be left out.
 *   6. A page that stays open is kept fresh too: a 60-second read-only check covers a
 *      signed-in device whose Auto Sync is off (the 3.5s peek refuses those), it pulls
 *      and never pushes, and a boot pull that found the line busy retries once more
 *      after 60 seconds instead of waiting for the next refresh.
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

const bootBlock = cut('  async function nsBootPull(){', '  window.aymRefreshLatestNow', 'the boot pull');
const gateAt = bootBlock.indexOf('if (!nsAdminOn())');
const preLoginAt = bootBlock.indexOf('if (!nsSessionOn())');
check('the boot pull reaches the login screen before the Admin-only gate',
  preLoginAt >= 0 && gateAt >= 0 && preLoginAt < gateAt);
check('so the login card no longer needs a one-tap cloud fetch',
  !/id="loginCloudPullLink"/.test(html));
check('the Party tab, the public QR and a Party cloud session stay out of it',
  /function nsLoginScreenPullAllowed\(\)\{[\s\S]{0,520}get\('login'\) === 'party'\) return false;[\s\S]{0,300}dataset\.role === 'party'\) return false;[\s\S]{0,160}aymPartyReadOnlyCloud/.test(html));
check('a pre-login pull that brought accounts says so out loud',
  /if \(nsAcctsNow > nsAcctsBefore\) showToast\('/.test(bootBlock));
const modeFn = cut('LedgerFeatures.identity.setLoginFormMode = function (mode) {',
  'LedgerFeatures.identity.showAdminLoginForm', 'the login-mode switch');
check('choosing the Admin tab re-arms that pull instead of waiting for a failed login',
  /window\.aymArmLoginScreenPull\(\)/.test(modeFn) &&
  /if \(role === 'admin' && !\(typeof currentSession !== 'undefined' && currentSession\)\)/.test(modeFn));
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

/* ---- 3. behaviour: run the shipped boot pull, don't just read it ----
   The order of the gates inside nsBootPull is the whole point of the round, so the
   functions are executed with stubs and we watch whether the login-screen pull is
   attempted.  nsBootPull only awaits after the attempt, so this stays synchronous. */
const bootFns = cut('  function nsLoginScreenPullAllowed(){', '  window.aymRefreshLatestNow', 'the boot pull');
let pulls = 0, toasts = [];
const bootSandbox = {
  document: { hidden: false, getElementById: (id) => (id === 'loginFormBlock' ? bootSandbox.__form : null) },
  location: { search: '' },
  URLSearchParams: globalThis.URLSearchParams,
  nsCloudPullReady: () => bootSandbox.__pullReady !== false,
  nsSessionOn: () => !!bootSandbox.__session,
  nsAdminOn: () => !!bootSandbox.__admin,
  nsSyncBusy: false, nsSyncTimer: null, nsBootTries: 0, nsBootPullDone: false,
  users: [],
  showToast: (m) => { toasts.push(m); },
  nsLoginCloudPull: () => {
    pulls++;
    if (bootSandbox.__arrive) bootSandbox.users = (bootSandbox.users || []).concat([{ id: 'u1' }]);
    return true;
  }
};
vm.createContext(bootSandbox);
bootSandbox.window = bootSandbox;   /* the guard reads window.aymPartyReadOnlyCloud */
vm.runInContext(bootFns + '\nthis.boot = () => nsBootPull(); this.reset = () => { nsBootPullDone = false; };', bootSandbox);

const runBoot = (state) => {
  pulls = 0; toasts = [];
  Object.assign(bootSandbox, { __pullReady: true, __session: null, __admin: false, __form: null, __arrive: false, location: { search: '' } }, state);
  bootSandbox.users = [];
  vm.runInContext('nsSyncBusy = false; nsSyncTimer = null; nsBootTries = 0;', bootSandbox);
  vm.runInContext('reset();', bootSandbox);
  vm.runInContext('boot();', bootSandbox);
  return { pulls, toasts };
};

check('a fresh Admin-tab device with no session pulls accounts at open',
  runBoot({ __session: null, __admin: false }).pulls === 1);
check('the Party tab is not asked to pull the Admin ledger',
  runBoot({ __session: null, __form: { dataset: { role: 'party' } } }).pulls === 0);
check('the public Party QR (?login=party) is not either',
  runBoot({ __session: null, location: { search: '?login=party&ref=AB12' } }).pulls === 0);
check('a device whose provider is not configured pulls nothing',
  runBoot({ __session: null, __pullReady: false }).pulls === 0);
check('a logged-in Party device still stands down (projection polling does it)',
  runBoot({ __session: { role: 'party' }, __admin: false }).pulls === 0);
/* the report itself lands after an await, so it cannot be watched in a synchronous
   harness — pin the guard that keeps a silent pull silent instead */
check('and it stays quiet unless the pull really brought accounts',
  /if \(nsGotLogin\) \{[\s\S]{0,260}if \(nsAcctsNow > nsAcctsBefore\) showToast\('/.test(bootFns) &&
  bootFns.split('showToast(').length - 1 === 2);   /* one report per branch: pre-login + logged-in Admin */

/* ---- 4. the two round-11 gaps: the slow read-only check, and one late retry ----
   nsIdlePullAllowed is the shipped function, executed with stubs, so re-gating it
   fails here instead of silently leaving an Auto Sync–off device stale. */
const idleFns = cut('  function nsIdlePullAllowed(){', '  async function nsIdlePullTick(){', 'the slow read-only gate');
const idleSandbox = { document: { hidden: false } };
vm.createContext(idleSandbox);
vm.runInContext(`${idleFns}\nthis.allow = () => nsIdlePullAllowed();`, idleSandbox);
const idle = (o) => {
  Object.assign(idleSandbox, { nsSyncBusy: false, nsSyncTimer: null, document: { hidden: false },
    nsSessionOn: () => true, nsCloudEnabled: () => false, nsCloudPullReady: () => true }, o || {});
  return vm.runInContext('allow()', idleSandbox);
};
check('a signed-in device with Auto Sync OFF gets the 60-second read',
  idle() === true);
check('with Auto Sync ON the 3.5s peek owns it, so nothing is pulled twice',
  idle({ nsCloudEnabled: () => true }) === false);
check('a signed-out device is the login-screen pull’s job, not this one',
  idle({ nsSessionOn: () => false }) === false);
check('a hidden tab waits until it is seen again',
  idle({ document: { hidden: true } }) === false);
check('a device mid-sync or mid-schedule is left alone',
  idle({ nsSyncBusy: true }) === false && idle({ nsSyncTimer: 7 }) === false);
check('without a provider to read from it says nothing',
  idle({ nsCloudPullReady: () => false }) === false);

/* the busy branch of nsBootPull, run verbatim: what does it queue? */
function runBusy(tries, lateFlag) {
  const timers = [];
  const sb = {
    document: { hidden: false, getElementById: () => null },
    nsCloudPullReady: () => true, nsSessionOn: () => true, nsAdminOn: () => true,
    nsSyncBusy: true, nsSyncTimer: null, nsBootTries: tries, nsBootPullDone: false,
    nsBootLateQueued: lateFlag, users: [],
    setTimeout: (fn, ms) => { timers.push(ms); return 0; },
    nsBootArm: () => {}, showToast: () => {}, nsLoginCloudPull: () => true
  };
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(bootFns, sb);
  vm.runInContext('nsBootPull();', sb);
  return { timers, late: sb.nsBootLateQueued, done: sb.nsBootPullDone };
}
check('eight busy tries still get one more shot, 60 seconds later',
  (() => { const r = runBusy(8, false); return r.timers.length === 1 && r.timers[0] === 60000 && r.late === true && r.done === true; })());
check('that late shot is queued once per page, not every minute',
  (() => runBusy(8, true).timers.length === 0)());
check('while the line is busy it keeps waiting at 900 ms first',
  (() => { const r = runBusy(3, false); return r.timers.length === 1 && r.timers[0] === 900 && r.late === false; })());

/* the idle tick may read, but it must never write */
const idleTick = (html.match(/async function nsIdlePullTick\(\)\{[\s\S]*?\n {2}\}/) || [''])[0];
check('the slow check forces a quiet pull and never schedules a push',
  /await nsFullPull\(true, true\)/.test(idleTick) && !/nsSchedulePush/.test(idleTick));
check('…and the report only comes when the payload really changed',
  /nsIdleBefore !== nsIdleAfter/.test(idleTick) && idleTick.split('showToast(').length - 1 === 1);
check('it is wired to a 60-second heartbeat',
  /setInterval\(function\(\)\{ nsIdlePullTick\(\); \}, 60000\);/.test(html));


if (failures.length) {
  console.error('FAIL: login-time cloud bootstrap');
  failures.forEach(f => console.error('  - ' + f));
  process.exit(1);
}
console.log('PASS: a configured device pulls the cloud ledger and accounts before and right after login, without Auto Sync — and a page left open keeps refreshing itself')
