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
 *   7. Supabase devices may additionally hold a Realtime channel open: it carries one thin
 *      “aym_sync_beat row changed” signal per organization, and its handler only arms the same
 *      quiet merge-pull - never a push. The 3.5s peek and the 60s check stay as the fallback.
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


/* ---- 7. the Supabase wake-up signal: it may only make a pull happen sooner ---- */
const ORG = '723f7d44-4f56-49b8-8b15-e298abf68475';
const beatBlock = cut('  var nsBeatSocket = null,', '  async function nsPeekCloudNeedsPull(){', 'the cloud beat client');
/* the confirmation wording is the shipped one, never retyped here */
const cloudToast = (idleTick.match(/showToast\('([^']*?)' \+ '([^']*?)'\);/) || [null, null, ''])[2];

function beatSandbox(flags) {
  const f = flags || {};
  const sb = {
    console, Date, JSON, Math, Promise, String, Number, encodeURIComponent,
    setTimeout: (fn, ms) => { sb.__timers.push({ fn, ms }); return sb.__timers.length; },
    clearTimeout: () => {},
    setInterval: (fn, ms) => { sb.__intervals.push(ms); return 7; },
    clearInterval: () => {},
    document: { hidden: false, getElementById: () => null },
    cloudCfg: Object.assign({
      provider: 'supabase', realtime: true, autoSync: true,
      supabaseUrl: 'https://acme.supabase.co', supabaseAnonKey: 'pk-anon',
      supabaseOrganizationId: ORG, supabaseSyncKey: 'default'
    }, f.cloudCfg || {}),
    supabaseBaseUrl: () => sb.cloudCfg.supabaseUrl,
    supabaseLoadSession: () => (f.session === false ? null : { access_token: 'tok', expires_at: Date.now() + 3600000 }),
    supabaseRefreshSession: () => Promise.resolve({ access_token: 'tok2' }),
    WebSocket: function (url) {
      const s = this;
      s.url = url; s.readyState = 1; s.frames = [];
      s.send = (t) => { s.frames.push(JSON.parse(t)); };
      s.close = () => { sb.__closed.push(url); };
      sb.__sockets.push(s);
    },
    nsAdminOn: () => f.admin !== false,
    appendSyncLog: (message, kind) => sb.__log.push(String(message) + '|' + String(kind)),
    showToast: (t) => sb.__toasts.push(t),
    nsSyncBusy: !!f.busy, nsSyncTimer: f.timer || null, nsLastPullTs: 0,
    nsFingerprint: (x) => (x && x.tag) || '',
    getCloudDataPayload: () => sb.__payload,
    nsFullPull: async function () { sb.__pulls.push(1); sb.__payload = { tag: 'b' }; return true; },
    nsPeekCloudNeedsPull: async function () { sb.__peeks.push(1); return false; },
    nsSchedulePush: () => sb.__pushes.push(1),
    __sockets: [], __closed: [], __toasts: [], __pulls: [], __peeks: [], __pushes: [],
    __timers: [], __intervals: [], __payload: { tag: 'a' }, __log: []
  };
  if (f.noWebSocket) sb.WebSocket = undefined;
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(beatBlock +
    '\nthis.b = { nsBeatCfg, nsBeatConnect, nsBeatHeart, nsBeatHandle, nsBeatDrain, nsBeatMessage };', sb);
  return sb;
}
const beatRun = (sb, code) => vm.runInContext(code, sb);
const beatConnected = (sb) => { beatRun(sb, 'b.nsBeatConnect()'); sb.__sockets[0].onopen(); return sb.__sockets[0]; };
const beatRec = (over) => Object.assign({ organization_id: ORG, scope: 'ledger', sync_key: 'default', party_ref: '', revision: 1 }, over || {});
const beatMsg = (payload) => JSON.stringify(payload);
/* a websocket hands the handler a MessageEvent whose data is the JSON text */
const beatFrame = (sb, msg) => beatRun(sb, 'b.nsBeatMessage({ data: ' + JSON.stringify(JSON.stringify(msg)) + ' })');

/* ---- gates: who is allowed to hold a channel open ---- */
check('a signed-in Supabase Admin with the switch on gets a wss:// endpoint for the beat table',
  (() => {
    const c = beatRun(beatSandbox(), 'b.nsBeatCfg()');
    return !!c && c.ws.indexOf('wss://acme.supabase.co/realtime/v1/websocket?apikey=pk-anon') === 0 &&
      c.topic === 'realtime:aym_beat_' + ORG.slice(0, 8) && c.syncKey === 'default';
  })());
check('the signal is refused for every other provider, and while the switch is off',
  (() => {
    const off = beatRun(beatSandbox({ cloudCfg: { realtime: false } }), 'b.nsBeatCfg()');
    const jb = beatRun(beatSandbox({ cloudCfg: { provider: 'jsonbin' } }), 'b.nsBeatCfg()');
    const sv = beatRun(beatSandbox({ cloudCfg: { provider: 'server' } }), 'b.nsBeatCfg()');
    const gh = beatRun(beatSandbox({ cloudCfg: { provider: 'github' } }), 'b.nsBeatCfg()');
    return !off && !jb && !sv && !gh;
  })());
check('no organization, no session, no websocket constructor - no channel',
  (() => {
    const ref = beatRun(beatSandbox({ cloudCfg: { supabaseOrganizationId: 'ixpigzyecddpzxkedlso' } }), 'b.nsBeatCfg()');
    const noSess = beatRun(beatSandbox({ session: false }), 'b.nsBeatCfg()');
    const noWs = beatRun(beatSandbox({ noWebSocket: true }), 'b.nsBeatCfg()');
    return !ref && !noSess && !noWs;
  })());
check('the channel is only ever opened by a logged-in Admin session',
  !beatRun(beatSandbox({ admin: false }), 'b.nsBeatCfg()'));
check('a plain http cloud URL never becomes a websocket',
  !beatRun(beatSandbox({ cloudCfg: { supabaseUrl: 'http://acme.supabase.co' } }), 'b.nsBeatCfg()'));

/* ---- the frame the server is asked for ---- */
check('the subscription watches one org-scoped row set, privately, with no broadcast relay',
  (() => {
    const sock = beatConnected(beatSandbox());
    const f = sock.frames[0];
    const pc = f.payload.config.postgres_changes;
    return f.event === 'phx_join' && /^realtime:aym_beat_/.test(f.topic) &&
      Array.isArray(pc) && pc.length === 1 && pc[0].table === 'aym_sync_beat' &&
      pc[0].schema === 'public' && pc[0].filter === 'organization_id=eq.' + ORG &&
      pc[0].event === '*' && f.payload.config.private === false &&
      f.payload.config.broadcast.ack === false && f.payload.access_token === 'tok';
  })());
check('the bearer token goes in the join payload, never in the URL',
  (() => {
    const sb = beatSandbox();
    const sock = beatConnected(sb);
    return sb.__sockets[0].url.indexOf('access_token') < 0 &&
      sb.__sockets[0].url.indexOf('apikey=pk-anon') > 0 && sock.frames[0].payload.access_token === 'tok';
  })());
check('one channel per signature, a 25s heartbeat, and a phoenix-topic ping',
  (() => {
    const sb = beatSandbox();
    beatConnected(sb);
    beatRun(sb, 'b.nsBeatConnect()');
    const opened = sb.__sockets.length;
    beatRun(sb, 'b.nsBeatHeart()');
    const hb = sb.__sockets[0].frames.filter((f) => f.event === 'heartbeat');
    return opened === 1 && hb.length === 1 && hb[0].topic === 'phoenix' && sb.__intervals[0] === 25000;
  })());

/* ---- what a beat may do ---- */
check('a beat for this org wakes the device once, on a 220 ms debounce',
  (() => {
    const sb = beatSandbox();
    beatConnected(sb);
    const first = beatRun(sb, 'b.nsBeatHandle({data:' + beatMsg({ type: 'UPDATE', record: beatRec({}) }) + '})');
    const same = beatRun(sb, 'b.nsBeatHandle({data:' + beatMsg({ type: 'UPDATE', record: beatRec({}) }) + '})');
    const burst = beatRun(sb, 'b.nsBeatHandle({data:' + beatMsg({ type: 'UPDATE', record: beatRec({ revision: 2 }) }) + '})');
    return first === true && same === false && burst === true &&
      sb.__timers.length === 1 && sb.__timers[0].ms === 220;
  })());
check('a row of another organization, or of another Sync Key, is not news here',
  (() => {
    const sb = beatSandbox();
    beatConnected(sb);
    const other = beatRun(sb, 'b.nsBeatHandle({data:' + beatMsg({ record: beatRec({ organization_id: '00000000-0000-4000-8000-000000000000' }) }) + '})');
    const otherKey = beatRun(sb, 'b.nsBeatHandle({data:' + beatMsg({ record: beatRec({ sync_key: 'second' }) }) + '})');
    return other === false && otherKey === false && sb.__timers.length === 0;
  })());
check('a postgres_changes frame - old or new shape - reaches that same handler',
  (() => {
    const sb = beatSandbox();
    beatConnected(sb);
    beatFrame(sb, { event: 'postgres_changes', payload: { data: { type: 'INSERT', record: beatRec({ revision: 7 }) } } });
    const sb2 = beatSandbox();
    beatConnected(sb2);
    beatFrame(sb2, { event: 'channel', payload: { type: 'postgres_changes', data: { type: 'INSERT', record: beatRec({ revision: 8 }) } } });
    return sb.__timers.length === 1 && sb2.__timers.length === 1;
  })());
check('an accepted join flips the state to live and logs that once',
  (() => {
    const sb = beatSandbox();
    const sock = beatConnected(sb);
    beatFrame(sb, { event: 'phx_reply', ref: sock.frames[0].ref, payload: { status: 'ok', response: { postgres_changes: [{ id: 1 }] } } });
    return beatRun(sb, 'window.aymCloudPushStatus()') === 'live' && sb.__log.length === 1 &&
      beatRun(sb, 'nsBeatHits') === 0;
  })());

check('a beat with no socket behind it is ignored',
  (() => beatRun(beatSandbox(), 'b.nsBeatHandle({data:' + beatMsg({ record: beatRec({}) }) + '})') === false)());

/* ---- the async half: what the drain calls ---- */
const setRawTimeout = setTimeout;   /* the sandbox stubs setTimeout; the harness may not */

const beatChecks = async () => {
  const led = beatSandbox();
  await beatRun(led, 'b.nsBeatDrain("ledger")');
  check('the ledger beat forces one quiet pull and schedules no push of its own',
    led.__pulls.length === 1 && led.__pushes.length === 0 && led.__peeks.length === 0);
  check('the report only comes when the payload really moved, in the shipped wording',
    led.__toasts.length === 1 && !!cloudToast && led.__toasts[0].indexOf(cloudToast) > 0);
  check('the pull stamp is refreshed so the poll does not repeat it',
    led.nsLastPullTs > 0);

  const quiet = beatSandbox();
  quiet.nsFullPull = async function () { quiet.__pulls.push(1); return true; };
  await beatRun(quiet, 'b.nsBeatDrain("ledger")');
  check('an unchanged merge stays silent', quiet.__toasts.length === 0 && quiet.__pulls.length === 1);

  const busy = beatSandbox({ busy: true });
  await beatRun(busy, 'b.nsBeatDrain("ledger")');
  check('a device already syncing or mid-schedule is left alone', busy.__pulls.length === 0);

  const par = beatSandbox();
  await beatRun(par, 'b.nsBeatDrain("party")');
  check('a Party beat only refreshes the inbox count - no ledger pull, no push',
    par.__peeks.length === 1 && par.__pulls.length === 0 && par.__pushes.length === 0);

  const refused = beatSandbox();
  const sock = beatConnected(refused);
  beatFrame(refused, { event: 'phx_reply', ref: sock.frames[0].ref, payload: { status: 'error', response: { error: 'unauthorized' } } });
  beatFrame(refused, { event: 'system', payload: { status: 'ok', message: 'connected to tenant' } });
  check('a refused join closes the socket and stops knocking for ten minutes',
    refused.__closed.length === 1 && !beatRun(refused, 'b.nsBeatCfg()'));

  const renew = beatSandbox();
  renew.supabaseLoadSession = () => ({ access_token: 'tok', expires_at: Date.now() + 60000 });
  const sock3 = beatConnected(renew);
  beatRun(renew, 'b.nsBeatHeart()');
  await new Promise((r) => setRawTimeout(r, 5));
  check('a session about to expire is refreshed and the ping keeps beating',
    renew.__sockets[0].frames.some((f) => f.event === 'access_token' && f.payload.access_token === 'tok2') &&
    sock3.frames.length === 3);

  const dropped = beatSandbox();
  const s2 = beatConnected(dropped);
  s2.readyState = 3;
  if (s2.onclose) s2.onclose();
  const before = dropped.__sockets.length;
  beatRun(dropped, 'b.nsBeatHeart()');
  check('a dropped channel backs off (2s first) instead of reconnecting in a loop',
    dropped.__sockets.length === before && beatRun(dropped, 'nsBeatNextTryAt') > Date.now());
};

/* ---- static pins: the poll paths and the DB contract ---- */
check('the polling wake-ups stay in place beside the channel - 3.5s peek and 60s idle check',
  /setInterval\(function\(\)\{ nsAutoPullCheck\(false\); \}, 3500\);/.test(html) &&
  /setInterval\(function\(\)\{ nsIdlePullTick\(\); \}, 60000\);/.test(html));
check('the signal cannot write: no push path appears anywhere in the beat client',
  !/nsSchedulePush|syncPushToCloud|supabaseUpsert|nsPersistNow/.test(beatBlock));
check('the channel is wired from the peek, so it re-opens after a sleep',
  /var auth = await supabaseEnsureAdmin\(\);\s*\n\s*try \{ nsBeatConnect\(\); \}/.test(html));
const setupFn = (html.match(/setupRealtimeSync = function \(\) \{[\s\S]*?\n\};/) || [''])[0];
check('the old force-off of the switch is gone from setupRealtimeSync',
  setupFn.length > 200 && !/^\s*cloudCfg\.realtime = false;$/m.test(setupFn));
check('setup now hands the decision to the channel helper - admin + Supabase only',
  /setupRealtimeSync = function \(\) \{[\s\S]*?cloudCfg\.provider === 'supabase' && cloudCfg\.realtime === true && isAdmin\(\)/.test(html));
check('the settings row exists, is admin-toggled, and shows the live state',
  /id="cloudRealtime"[^>]*onchange="toggleRealtimeSync\(this\)"/.test(html) &&
  /id="cloudRealtimeState"/.test(html) &&
  /realtimeInput\.checked = provider === 'supabase' && cfg\.realtime === true && isAdmin\(\)/.test(html));
check('realtime defaults on for a new config, with a one-time upgrade for stored ones',
  /autoBackup: false,\s*realtime: true,/.test(html) && /aym_cloud_push_v1118/.test(html));
check('the server-side signal is read-only, and only the triggers may write it',
  (() => {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '202611290001_aym_sync_beat_realtime_push.sql'), 'utf8');
    return /revoke all on public\.aym_sync_beat from anon, authenticated;/.test(sql) &&
      /grant select on public\.aym_sync_beat to authenticated;/.test(sql) &&
      !/grant (insert|update)[^;]*to authenticated/.test(sql) &&
      /alter publication supabase_realtime add table public\.aym_sync_beat'/.test(sql) &&
      /security definer[\s\S]{0,40}set search_path = ''/.test(sql) &&
      /enable row level security/.test(sql) &&
      /scope = 'party'/.test(sql) &&
      /organization_id, scope, sync_key, party_ref/.test(sql);
  })());

function report() {
  if (failures.length) {
    console.error('FAIL: login-time cloud bootstrap');
    failures.forEach(f => console.error('  - ' + f));
    process.exit(1);
  }
  console.log('PASS: a configured device pulls the cloud ledger and accounts before and right after login, without Auto Sync - a page left open keeps refreshing itself, and a Supabase beat makes that happen the moment a row changes')
}
beatChecks().then(report, (e) => { failures.push('beat harness: ' + (e && e.message)); report(); });
