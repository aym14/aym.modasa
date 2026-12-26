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
const html = fs.readFileSync(file, 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(__dirname, '..', 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
/* ns2026-topnav block moved into modules/ns2026-topnav-js.js (monolith
   extraction slice 19): assert the wiring, then check page + module — the
   same content set the single html source had. */
if(!html.includes('<script id="ns2026-topnav-js" src="./modules/ns2026-topnav-js.js"></script>')) throw new Error('ns2026-topnav module must stay wired into the page');
const tnSrc = html + '\n' + fs.readFileSync(path.join(__dirname, '..', 'site', 'modules', 'ns2026-topnav-js.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, '..', 'site', 'modules', 'aympoScript.js'), 'utf8');
/* CSP પછી markup પર `onchange=` નહીં — handler ટોચના ટેબલમાં છે. એટલે handler
   પરખવા એક જ સાધન (જૂનું સ્વરૂપ પણ સમજે છે, એટલે નિયમ એ જ રહે). */
const handlers = require('./html-handlers.cjs');
const table = handlers.handlersTable(html + '\n' + fs.readFileSync('site/modules/delegated-events-i18n.js', 'utf8'));

const cut = (from, to, label) => {
  const start = tnSrc.indexOf(from);
  const end = tnSrc.indexOf(to, start + from.length);
  if (start < 0 || end < 0) throw new Error(`${label} must stay extractable from site/index.html (page + ns2026-topnav-js)`);
  return tnSrc.slice(start, end);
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
  /async function nsLoginCloudPull\(\)\{\s*\n\s*if \(nsSyncBusy \|\| !nsCloudPullReady\(\)\) return false;/.test(tnSrc));
check('the periodic check keeps running for the login screen without Auto Sync',
  /if \(!nsCloudEnabled\(\) && !nsCloudPullReady\(\)\) return;/.test(tnSrc));
/* the rule changed in v1.2.136: reading is safe (a merge that writes nothing), so
   a logged-in device follows the cloud with the switch on OR off; only pushing
   still needs Auto Sync, and nsFullPush keeps that guard of its own */
check('a logged-in device follows the cloud whether or not Auto Sync is on',
  /var shouldPull = forceFull === true \? true : await nsPeekCloudNeedsPull\(\);/.test(tnSrc) &&
  !/if \(!nsCloudEnabled\(\) && forceFull !== true\) return;/.test(html));
check('…and the read is never a write: the push keeps its own Auto Sync guard',
  /if \(nsSyncBusy \|\| !nsSessionOn\(\) \|\| \(!force && !nsCloudEnabled\(\)\)\) return false;/.test(tnSrc));
check('…and a read that brought real data says so, instead of looking like nothing happened',
  /showToast\('☁️ ક્લાઉડનો નવો ડેટા આવી ગયો'\)/.test(tnSrc));
check('a failed first login on a fresh device pulls the accounts',
  /if \(!logged && nsCloudPullReady\(\)\)/.test(tnSrc));
check('a successful login re-arms the boot pull and reads the newest ledger immediately',
  /\} else if \(logged\) \{[\s\S]{0,600}nsEnableAutoSyncOnLogin\(\);[\s\S]{0,600}nsBootArm\(\); setTimeout\(function\(\)\{ try \{ nsBootPull\(\); \}[\s\S]{0,200}nsAutoPullCheck\(true\);/.test(tnSrc));
check('…and a pull left over from before the login cannot swallow it',
  /nsBootArm\(\); setTimeout\(function\(\)\{ try \{ nsBootPull\(\); \}/.test(tnSrc));
check('the cloud fetch is retried against the pulled accounts',
  /var got = await nsLoginCloudPull\(\);[\s\S]{0,260}if \(!logged && got\) r = await nsOrigDoLogin\.apply\(this, arguments\);/.test(tnSrc));
check('the failure hint tells the user which side to check',
  /ક્લાઉડમાંથી પણ લવી શકાયું નહીં/.test(tnSrc));
check('a normal push still needs Auto Sync and a session',
  /if \(nsSyncBusy \|\| !nsSessionOn\(\) \|\| \(!force && !nsCloudEnabled\(\)\)\) return false;/.test(tnSrc));
check('a push with nothing of its own publishes no revision',
  /if \(got && got\.record && nsFingerprint\(merged\) === nsFingerprint\(got\.record\)\) \{/.test(tnSrc));
check('user accounts ride along in the synced payload (fresh device must be able to log in)',
  /d\.users = users/.test(tnSrc));

const bootBlock = cut('  async function nsBootPull(){', '  window.aymRefreshLatestNow', 'the boot pull');
const gateAt = bootBlock.indexOf('if (!nsAdminOn())');
const preLoginAt = bootBlock.indexOf('if (!nsSessionOn())');
check('the boot pull reaches the login screen before the Admin-only gate',
  preLoginAt >= 0 && gateAt >= 0 && preLoginAt < gateAt);
check('so the login card no longer needs a one-tap cloud fetch',
  !/id="loginCloudPullLink"/.test(html));
check('the Party tab, the public QR and a Party cloud session stay out of it',
  /function nsLoginScreenPullAllowed\(\)\{[\s\S]{0,520}get\('login'\) === 'party'\) return false;[\s\S]{0,300}dataset\.role === 'party'\) return false;[\s\S]{0,160}aymPartyReadOnlyCloud/.test(tnSrc));
check('a pre-login pull that brought accounts says so out loud',
  /if \(nsAcctsNow > nsAcctsBefore\) showToast\('/.test(bootBlock));
const modeFn = cut('LedgerFeatures.identity.setLoginFormMode = function (mode) {',
  'LedgerFeatures.identity.showAdminLoginForm', 'the login-mode switch');
check('choosing the Admin tab re-arms that pull instead of waiting for a failed login',
  /window\.aymArmLoginScreenPull\(\)/.test(modeFn) &&
  /if \(role === 'admin' && !\(typeof currentSession !== 'undefined' && currentSession\)\)/.test(modeFn));
check('that fetch only needs the provider to be configured',
  /window\.aymLoginScreenPull = async function\(\)\{[\s\S]{0,260}if \(!nsCloudConfigured\(\)\) \{/.test(tnSrc));
check('it tells a Supabase device to verify the email OTP first',
  /Supabaseમાં Email OTP ચકાસ્યા પછી ડેટા આપોઆપ લવાશે/.test(tnSrc));
check('it tells a GitHub/JSONBin device without settings to use the Join link',
  /Admin device નો Join link ખોલો અથવા Repo \+ Token ભરો/.test(tnSrc));
check('it reports what arrived so a stale device is obvious',
  /'✅ ક્લાઉડથી ' \+ entryCount \+ ' એન્ટ્રી અને ' \+ accountCount \+ ' એકાઉન્ટ લવાયાં — હવે લોગીન કરો\.'/.test(tnSrc));
check('a verified Supabase Admin session pulls immediately',
  /showToast\('✅ Supabase Admin જોડાયું'\);\s*\/\*[\s\S]{0,420}await window\.aymLoginScreenPull\(\);/.test(html));
check('an already-logged-in device uses the full forced pull instead',
  /if \(typeof currentSession !== 'undefined' && currentSession\) return await nsAutoPullCheck\(true\);/.test(tnSrc));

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
  /* one report per branch: pre-login + logged-in Admin. The Party-entry read that
     follows nsBootPull carries a toast of its own, so it is cut away first. */
  bootFns.slice(0, bootFns.indexOf('  function nsPartyEntering()')).split('showToast(').length - 1 === 2);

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
const idleTick = (tnSrc.match(/async function nsIdlePullTick\(\)\{[\s\S]*?\n {2}\}/) || [''])[0];
check('the slow check forces a quiet pull and never schedules a push',
  /await nsFullPull\(true, true\)/.test(idleTick) && !/nsSchedulePush/.test(idleTick));
check('…and the report only comes when the payload really changed',
  /nsIdleBefore !== nsIdleAfter/.test(idleTick) && idleTick.split('showToast(').length - 1 === 1);
check('it is wired to a 60-second heartbeat',
  /setInterval\(function\(\)\{ nsIdlePullTick\(\); \}, 60000\);/.test(tnSrc));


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

/* ---- 8. the same wake-up signal on the Party side (party-cloud.js, run verbatim) -----
   v1.2.119: an Admin's reply should reach the Party phone the moment it is saved, not on
   the next 3.5s poll. The channel may only ARM the read-only pull that already exists - it
   may never write, never force, and never decide that a member's ledger is up to date. */
const PCL_SRC = fs.readFileSync(path.join(__dirname, '..', 'site', 'party-cloud.js'), 'utf8');
const PARTY_REF = '1012587415';
const partyBeatBlock = (() => {
  const start = PCL_SRC.indexOf('  /* ---- Party wake-up signal');
  const end = PCL_SRC.indexOf('  window.AYMPartyCloud =');
  if (start < 0 || end <= start) throw new Error('the Party wake-up signal block cannot be sliced out of party-cloud.js');
  return PCL_SRC.slice(start, end) +
    '\nthis.b = { beatCreds, beatConnect, beatHeart, beatMessage, beatHandle, beatStatus, beatClose, beatSend, beat: beat };';
})();

function partySandbox(flags) {
  const f = flags || {};
  const tabStore = new Map();
  const sb = {
    console, Date, JSON, Math, Promise, String, Number, encodeURIComponent,
    setTimeout: (fn, ms) => { sb.__timers.push({ fn, ms }); return sb.__timers.length; },
    setInterval: (fn, ms) => { sb.__intervals.push(ms); return 9; },
    clearInterval: () => {},
    document: { hidden: false },
    localStorage: {
      getItem: (k) => k === 'fm_cloud_config_v1' ? (f.cfgRaw !== undefined ? f.cfgRaw : (f.cfg ? JSON.stringify(f.cfg) : null))
        : (k === 'aym_phone_auth_v1' && !f.noStore) ? JSON.stringify(Object.assign({
        supabaseUrl: 'https://acme.supabase.co', publishableKey: 'pk-anon', portal: ORG,
        user_id: '11111111-1111-4111-8111-111111111111',
        access_token: 'tok-party', expires_at: f.expired ? Date.now() - 1 : Date.now() + 3600000
      }, f.saved || {})) : null,
      setItem: () => {}, removeItem: () => {},
    },
    sessionStorage: {
      getItem: (k) => tabStore.has(k) ? tabStore.get(k) : null,
      setItem: (k, v) => tabStore.set(k, String(v)),
      removeItem: (k) => tabStore.delete(k),
    },
    WebSocket: function (url) {
      const s = this;
      s.url = url; s.readyState = 1; s.frames = [];
      s.send = (t) => { s.frames.push(JSON.parse(t)); };
      s.close = () => { s.readyState = 3; sb.__closed.push(url); };
      sb.__sockets.push(s);
    },
    window: null,
    session: () => (f.role === undefined || f.role === 'party'
      ? { role: 'party', id: PARTY_REF, userId: f.userId === undefined ? ('cloud:' + ORG + ':default:' + PARTY_REF) : f.userId }
      : (f.role === null ? null : { role: f.role, id: PARTY_REF, userId: 'cloud:' + ORG + ':default:' + PARTY_REF })),
    config: () => ({ url: 'https://acme.supabase.co', key: 'pk-anon' }),
    partyAuthRead: () => { try { return JSON.parse(tabStore.get('aym_phone_auth_v1') || sb.localStorage.getItem('aym_phone_auth_v1') || 'null'); } catch (_) { return null; } },
    partyToken: async () => {
      sb.__tokens.push(1);
      if (f.tokenFail) throw new Error('gone');
      /* The real helper checks partyAuthWrite(saved) before it fulfills. */
      f.saved = Object.assign({}, f.saved || {}, { access_token: 'tok-rotated' });
      return { auth: { access_token: 'tok-rotated' } };
    },
    broadcastChange: (tag) => { sb.__bc.push(String(tag)); },
    syncLive: (force, silent, wake) => { sb.__live.push({ force, silent, wake }); return Promise.resolve(false); },
    __sockets: [], __closed: [], __live: [], __bc: [], __tokens: [], __timers: [], __intervals: [],
  };
  if (!f.noBridge) sb.aymPartyReadOnlyCloud = () => true;
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(partyBeatBlock, sb);
  return sb;
}
const partyConnect = (sb) => { beatRun(sb, 'b.beatConnect()'); const s = sb.__sockets[0]; if (s && s.onopen) s.onopen(); return s; };
const partyFlush = (sb) => sb.__timers.splice(0).forEach((t) => t.fn());
const partyFrame = (sb, msg) => beatRun(sb, 'b.beatMessage({ data: ' + JSON.stringify(JSON.stringify(msg)) + ' })');
const partyRec = (over) => Object.assign({ scope: 'party', organization_id: ORG, party_ref: PARTY_REF, revision: 1 }, over || {});
const partyBeat = (sb, over) => partyFrame(sb, { event: 'postgres_changes', payload: { data: { record: partyRec(over) } } });
const makePartyIdentity = (syncKey, partyRef, authUser, token, expiresAt, loggedAt) => ({
  session: { role: 'party', id: partyRef, partyId: partyRef, userId: 'cloud:' + ORG + ':' + syncKey + ':' + partyRef, loggedAt: loggedAt || 'login-1' },
  auth: {
    supabaseUrl: 'https://acme.supabase.co', publishableKey: 'pk-anon', portal: ORG,
    user_id: authUser, access_token: token, refresh_token: 'refresh-' + token, expires_at: expiresAt
  }
});
const usePartyIdentity = (sb, identity) => {
  sb.session = () => identity.session;
  sb.partyAuthRead = () => identity.auth;
};

check('a Party session gets its own wss endpoint, keyed by its party_ref',
  (() => {
    const c = beatRun(partySandbox(), 'b.beatCreds()');
    return !!c && c.org === ORG && c.partyRef === PARTY_REF &&
      c.ws === 'wss://acme.supabase.co/realtime/v1/websocket?apikey=pk-anon&vsn=1.0.0&log_level=warn' &&
      c.topic === 'realtime:aym_party_beat_' + PARTY_REF;
  })());
check('the Party half watches both beats that can mean news for it, and nothing else',
  (() => {
    const sock = partyConnect(partySandbox());
    const pc = sock.frames[0].payload.config.postgres_changes;
    return sock.frames[0].event === 'phx_join' && Array.isArray(pc) && pc.length === 2 &&
      pc.every((x) => x.table === 'aym_sync_beat' && x.schema === 'public' && x.event === '*') &&
      pc[0].filter === 'party_ref=eq.' + PARTY_REF &&
      pc[1].filter === 'organization_id=eq.' + ORG + '&scope=eq.ledger&sync_key=eq.default' &&
      sock.frames[0].payload.config.private === false &&
      sock.frames[0].payload.config.broadcast.ack === false;
  })());
check('the party token authorizes the join and never appears in the URL',
  (() => {
    const sock = partyConnect(partySandbox());
    return sock.frames[0].payload.access_token === 'tok-party' && !/tok-party/.test(sock.url);
  })());
check('the per-device switch turns the Party channel off as well',
  (() => {
    const off = partySandbox({ cfg: { provider: 'supabase', realtime: false } });
    const on = partySandbox({ cfg: { provider: 'supabase', realtime: true } });
    const other = partySandbox({ cfg: { provider: 'jsonbin', realtime: false } });
    const junk = partySandbox({ cfgRaw: 'not json' });
    return !beatRun(off, 'b.beatCreds()') && !!beatRun(on, 'b.beatCreds()') &&
      !!beatRun(other, 'b.beatCreds()') && !!beatRun(junk, 'b.beatCreds()') &&
      /localStorage\.setItem\(CLOUD_CFG_KEY|const CLOUD_CFG_KEY = 'fm_cloud_config_v1'/.test(html);
  })());
check('a socket, a session or a bridge that is not there means no channel - and no throw',
  (() => {
    const noSess = beatRun(partySandbox({ role: null }), 'b.beatCreds()');
    const admin = beatRun(partySandbox({ role: 'admin' }), 'b.beatCreds()');
    const noBridge = beatRun(partySandbox({ noBridge: true }), 'b.beatCreds()');
    const noStore = beatRun(partySandbox({ noStore: true }), 'b.beatCreds()');
    const expired = beatRun(partySandbox({ expired: true }), 'b.beatCreds()');
    const localId = beatRun(partySandbox({ userId: 'phone-9825000000' }), 'b.beatCreds()');
    const junkOrg = beatRun(partySandbox({ userId: 'cloud:ixpigzyecddpzxkedlso:default:' + PARTY_REF }), 'b.beatCreds()');
    const customKey = beatRun(partySandbox({ userId: 'cloud:' + ORG + ':name with spaces:' + PARTY_REF }), 'b.beatCreds()');
    const wrongPortal = beatRun(partySandbox({ saved: { portal: '00000000-0000-4000-8000-000000000000' } }), 'b.beatCreds()');
    const currentPortal = beatRun(partySandbox({ saved: { portal: true } }), 'b.beatCreds()');
    const wrongKey = beatRun(partySandbox({ saved: { publishableKey: 'pk-other' } }), 'b.beatCreds()');
    const noAuthUser = beatRun(partySandbox({ saved: { user_id: '' } }), 'b.beatCreds()');
    const httpUrl = (() => {
      const sb = partySandbox({ saved: { supabaseUrl: 'http://acme.supabase.co' } });
      sb.config = () => ({ url: 'http://acme.supabase.co', key: 'pk-anon' });
      return beatRun(sb, 'b.beatCreds()');
    })();
    const noWs = (() => { const sb = partySandbox(); sb.WebSocket = undefined; return beatRun(sb, 'b.beatConnect()'); })();
    return !noSess && !admin && !noBridge && !noStore && !expired && !localId && !junkOrg && !customKey &&
      !wrongPortal && !!currentPortal && !wrongKey && !noAuthUser && !httpUrl && noWs === false;
  })());
check('the state the Party screen can read goes off - retry - live without anyone touching it',
  (() => {
    const sb = partySandbox();
    const off = beatRun(sb, 'b.beatStatus()');   /* creds but no socket yet: waiting, not off */
    const sock = partyConnect(sb);
    const beforeJoin = beatRun(sb, 'b.beatStatus()');
    partyFrame(sb, { event: 'phx_reply', ref: sock.frames[0].ref, payload: { status: 'ok', response: {} } });
    const live = beatRun(sb, 'b.beatStatus()');
    sb.b.beat.joined = false; sock.readyState = 3;
    return off === 'waiting' && beatRun(partySandbox({ role: null }), 'b.beatStatus()') === 'off' &&
      beforeJoin === 'retry' && live === 'live' &&
      beatRun(sb, 'b.beatStatus()') === 'retry' && sb.__intervals[0] === 25000;
  })());
check('an Admin answer pulls once - debounced, unforced, and told to the other tabs',
  (() => {
    const sb = partySandbox(); partyConnect(sb);
    partyBeat(sb, { revision: 4 });
    const during = sb.__live.length;
    partyFlush(sb);
    return during === 0 && sb.__live.length === 1 && sb.__live[0].force === false &&
      sb.__live[0].silent === false && sb.__live[0].wake === true && sb.__bc[0] === 'party_beat';
  })());
check('the same revision twice is not news, and two beats in one frame are one pull',
  (() => {
    const sb = partySandbox(); partyConnect(sb);
    partyBeat(sb, { revision: 4 });
    partyBeat(sb, { revision: 4 });
    partyFlush(sb);
    partyBeat(sb, { revision: 5 });
    partyBeat(sb, { revision: 6 });
    partyFlush(sb);
    return sb.__live.length === 2;
  })());
check('a ledger-scope beat is the member own snapshot moving, so it pulls too',
  (() => {
    const sb = partySandbox(); partyConnect(sb);
    partyBeat(sb, { scope: 'ledger', party_ref: '', sync_key: 'default', revision: 9 });
    partyFlush(sb);
    return sb.__live.length === 1 && sb.b.beat.seen.indexOf('ledger|') === 0;
  })());
check('another member, organization, sync key, malformed composite key, or unknown scope cannot make this phone work',
  (() => {
    const sb = partySandbox(); partyConnect(sb);
    partyBeat(sb, { party_ref: '999999' });
    partyBeat(sb, { organization_id: '00000000-0000-4000-8000-000000000000' });
    partyBeat(sb, { scope: 'ledger', party_ref: '', sync_key: 'default', organization_id: '00000000-0000-4000-8000-000000000000' });
    partyBeat(sb, { scope: 'ledger', party_ref: '', sync_key: 'private', revision: 10 });
    partyBeat(sb, { scope: 'ledger', party_ref: PARTY_REF, sync_key: 'default', revision: 11 });
    partyBeat(sb, { scope: 'party', party_ref: PARTY_REF, sync_key: 'default', revision: 12 });
    partyBeat(sb, { scope: 'other' });
    partyFrame(sb, { event: 'postgres_changes', payload: { data: { record: { scope: 'party', organization_id: ORG, party_ref: '999999', revision: 3 } } } });
    partyFrame(sb, { event: 'phx_reply', ref: 99, payload: { status: 'ok' } });
    partyFlush(sb);
    return sb.__live.length === 0;
  })());
check('a beat for this member with no revision stamp is still taken as a reason to look',
  (() => {
    const sb = partySandbox(); partyConnect(sb);
    beatRun(sb, 'b.beatMessage({ data: ' + JSON.stringify(JSON.stringify({ event: 'postgres_changes', payload: { data: { record: { scope: 'party', organization_id: ORG, party_ref: PARTY_REF } } } })) + ' })');
    partyFlush(sb);
    return sb.__live.length === 1 && sb.__live[0].force === false;
  })());
check('nothing is written to a socket that is not open, and a beat still lands',
  (() => {
    const sb = partySandbox(); const sock = partyConnect(sb); const before = sock.frames.length;
    sock.readyState = 3;
    partyBeat(sb, { revision: 20 });
    partyFlush(sb);
    beatRun(sb, 'b.beatHeart()');
    return sock.frames.length === before && sb.__live.length === 1;
  })());
check('a socket that is not open is never written to, and nothing throws',
  (() => {
    const sb = partySandbox(); const sock = partyConnect(sb); const before = sock.frames.length;
    sock.readyState = 3;
    const r = beatRun(sb, 'b.beatSend("phoenix", "heartbeat", {})');
    return r === false && sock.frames.length === before;
  })());
check('the frame is never trusted for content - only the revision stamp is read from it',
  (() => {
    const sb = partySandbox(); partyConnect(sb);
    partyBeat(sb, { revision: 7, data: { amount: 999999 } });
    partyFlush(sb);
    const handled = beatRun(sb, 'b.beatHandle({ data: { record: { scope: "party", organization_id: "' + ORG +
      '", party_ref: "' + PARTY_REF + '", revision: 8, data: { x: 1 } } } })');
    partyFlush(sb);
    return handled === true && sb.__live.length === 2 && !/999999/.test(JSON.stringify(sb.__live));
  })());
check('a refused join quarantines for ten minutes instead of knocking',
  (() => {
    const sb = partySandbox(); const sock = partyConnect(sb);
    partyFrame(sb, { event: 'phx_reply', ref: sock.frames[0].ref, payload: { status: 'error', response: { error: 'unauthorized' } } });
    const before = sb.__sockets.length;
    beatRun(sb, 'b.beatConnect()');
    return sb.__closed.length === 1 && sb.__sockets.length === before && sb.b.beat.badUntil > Date.now() + 590000;
  })());
check('a dropped channel backs off (2s first) and the socket is not left half open',
  (() => {
    const sb = partySandbox(); const sock = partyConnect(sb);
    sock.readyState = 3; if (sock.onclose) sock.onclose();
    const before = sb.__sockets.length;
    beatRun(sb, 'b.beatConnect()');
    return sb.__sockets.length === before && sb.b.beat.nextTryAt > Date.now() && sb.b.beat.nextTryAt <= Date.now() + 3000;
  })());

const partyBeatChecks = async () => {
  const sb = partySandbox({ saved: { expires_at: Date.now() + 60000 } }); const sock = partyConnect(sb);
  beatRun(sb, 'b.beatHeart()');
  await new Promise((r) => setRawTimeout(r, 5));
  check('a party session about to expire is re-authorized on the live socket, and the token is not re-verified twice',
    sock.frames.some((x) => x.event === 'access_token' && x.payload.access_token === 'tok-rotated') &&
      sock.frames.filter((x) => x.event === 'heartbeat').length === 1 && sb.__tokens.length === 1);

  const dead = partySandbox({ tokenFail: true, saved: { expires_at: Date.now() + 60000 } });
  partyConnect(dead);
  beatRun(dead, 'b.beatHeart()');
  await new Promise((r) => setRawTimeout(r, 5));
  check('a session that cannot be renewed closes the channel and stops for ten minutes',
    dead.__closed.length === 1 && dead.b.beat.badUntil > Date.now() + 590000 && beatRun(dead, 'b.beatConnect()') === false);

  const hidden = partySandbox(); const sock3 = partyConnect(hidden);
  hidden.document.hidden = true; hidden.b.beat.hiddenSince = Date.now() - 60000;
  beatRun(hidden, 'b.beatHeart()');
  const kept = sock3.readyState;
  hidden.b.beat.hiddenSince = Date.now() - 1800001;
  beatRun(hidden, 'b.beatHeart()');
  check('a phone in a pocket gives the socket slot back after half an hour',
    kept === 1 && sock3.readyState === 3 && hidden.__closed.length === 1);
  check('the heartbeat interval is a single one, and a second caller does not open a second channel',
    (() => {
      const sb2 = partySandbox(); const s2 = partyConnect(sb2);
      const before = sb2.__sockets.length;
      beatRun(sb2, 'b.beatConnect()');
      return sb2.__intervals[0] === 25000 &&
        sb2.__sockets.length === before && s2.frames.length === 1;
    })());

  const burst = partySandbox(); const sock4 = partyConnect(burst);
  for (let i = 1; i <= 6; i++) partyBeat(burst, { revision: 100 + i });
  partyFlush(burst);
  check('six beats in one breath are still exactly one read-only pull', burst.__live.length === 1 && sock4.frames.length === 1);

  async function refreshRace(rejectStale) {
    const race = partySandbox();
    let identity = makePartyIdentity('default', PARTY_REF, '11111111-1111-4111-8111-111111111111', 'tok-a', Date.now() + 60000);
    usePartyIdentity(race, identity);
    let settle;
    race.partyToken = () => new Promise((resolve, reject) => { settle = { resolve, reject }; });
    partyConnect(race);
    beatRun(race, 'b.beatHeart()');
    if (!settle) return false;
    identity = makePartyIdentity('private', '2022587415', '22222222-2222-4222-8222-222222222222', 'tok-b', Date.now() + 3600000);
    usePartyIdentity(race, identity);
    beatRun(race, 'b.beatConnect()');
    const socketB = race.__sockets[1];
    if (!socketB || !socketB.onopen) return false;
    socketB.onopen();
    if (rejectStale) settle.reject(new Error('stale A refresh'));
    else settle.resolve({ auth: { access_token: 'tok-a-rotated' } });
    await new Promise((r) => setRawTimeout(r, 5));
    return race.__sockets.length === 2 && socketB.readyState === 1 && race.__closed.length === 1 &&
      race.b.beat.badUntil === 0 && !socketB.frames.some((x) => x.event === 'access_token');
  }
  check('refresh A fulfilling after B connects cannot write A credentials to B',
    await refreshRace(false));
  check('refresh A rejecting after B connects cannot close or quarantine B',
    await refreshRace(true));

  const rotations = partySandbox();
  const rotationIdentity = makePartyIdentity('default', PARTY_REF, '11111111-1111-4111-8111-111111111111', 'tok-old', Date.now() + 60000, 'login-R');
  usePartyIdentity(rotations, rotationIdentity);
  const rotationSock = partyConnect(rotations), refreshes = [];
  rotations.partyToken = () => {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    refreshes.push({ promise, resolve, reject });
    return promise;
  };
  beatRun(rotations, 'b.beatHeart()'); beatRun(rotations, 'b.beatHeart()');
  Object.assign(rotationIdentity.auth, { access_token: 'tok-new', refresh_token: 'refresh-new', expires_at: Date.now() + 3600000 });
  refreshes[0].resolve({ auth: { access_token: 'tok-new' }, saved: rotationIdentity.auth });
  await new Promise((r) => setRawTimeout(r, 5));
  refreshes[1].reject(new Error('stale same-login refresh'));
  await new Promise((r) => setRawTimeout(r, 5));
  check('a stale same-login refresh rejection cannot close a socket renewed by a newer rotation',
    refreshes.length === 2 && rotationSock.readyState === 1 && rotations.__closed.length === 0 && rotations.b.beat.badUntil === 0 &&
      rotationSock.frames.filter((x) => x.event === 'access_token' && x.payload.access_token === 'tok-new').length === 1);

  const keyed = partySandbox(), keyedIdentity = makePartyIdentity('default', PARTY_REF, '11111111-1111-4111-8111-111111111111', 'tok-key', Date.now() + 3600000, 'login-K');
  let configKey = 'pk-anon';
  usePartyIdentity(keyed, keyedIdentity);
  keyed.config = () => ({ url: 'https://acme.supabase.co', key: configKey });
  partyConnect(keyed);
  Object.assign(keyedIdentity.auth, { publishableKey: 'pk-new' }); configKey = 'pk-new';
  beatRun(keyed, 'b.beatConnect()');
  check('a publishable-key rotation replaces the socket and invalidates the old configuration signature',
    keyed.__sockets.length === 2 && keyed.__closed.length === 1 && /apikey=pk-new/.test(keyed.__sockets[1].url) && /pk-new$/.test(keyed.b.beat.cfg.sig));

  const relogin = partySandbox();
  let reloginIdentity = makePartyIdentity('default', PARTY_REF, '11111111-1111-4111-8111-111111111111', 'tok-same', Date.now() + 3600000, 'login-A');
  usePartyIdentity(relogin, reloginIdentity);
  partyConnect(relogin);
  reloginIdentity = makePartyIdentity('default', PARTY_REF, '11111111-1111-4111-8111-111111111111', 'tok-same', Date.now() + 3600000, 'login-B');
  usePartyIdentity(relogin, reloginIdentity);
  beatRun(relogin, 'b.beatConnect()');
  check('a new login generation replaces the socket even for the same Party and auth user',
    relogin.__sockets.length === 2 && relogin.__closed.length === 1 && relogin.b.beat.cfg.sig.indexOf('login-B') !== -1);

  const stale = partySandbox();
  let staleIdentity = makePartyIdentity('default', PARTY_REF, '11111111-1111-4111-8111-111111111111', 'tok-a', Date.now() + 3600000);
  usePartyIdentity(stale, staleIdentity);
  const socketA = partyConnect(stale);
  const oldMessage = socketA.onmessage, oldOpen = socketA.onopen;
  oldMessage({ data: JSON.stringify({ event: 'postgres_changes', payload: { data: { record: partyRec({ revision: 201 }) } } }) });
  const oldDelayed = stale.__timers.find((t) => t.ms === 220);
  staleIdentity = makePartyIdentity('private', '2022587415', '22222222-2222-4222-8222-222222222222', 'tok-b', Date.now() + 3600000);
  usePartyIdentity(stale, staleIdentity);
  beatRun(stale, 'b.beatConnect()');
  const currentB = stale.__sockets[1];
  if (currentB && currentB.onopen) currentB.onopen();
  oldMessage({ data: JSON.stringify({ event: 'postgres_changes', payload: { data: { record: partyRec({ revision: 202 }) } } }) });
  if (oldOpen) oldOpen();
  if (oldDelayed) oldDelayed.fn();
  check('stale socket open/message handlers and delayed work cannot act for replacement identity B',
    !!oldDelayed && stale.__sockets.length === 2 && stale.__live.length === 0 && stale.__bc.length === 0 &&
      currentB.frames.length === 1 && currentB.frames[0].event === 'phx_join');
  currentB.onmessage({ data: JSON.stringify({ event: 'postgres_changes', payload: { data: { record: partyRec({ party_ref: '2022587415', revision: 203 }) } } }) });
  partyFlush(stale);
  check('the replacement identity still receives its own beat after stale callbacks are rejected',
    stale.__live.length === 1 && stale.__bc.length === 1);
};

check('the Party poll feeds the socket too, so a channel lost in a call comes back by itself',
  /document\.hidden\) \{ syncLive\(false, false\); try \{ beatConnect\(\); \} catch \(e\) \{\} \}/.test(PCL_SRC));
check('focus, unlock and reconnect all re-arm the channel and clear its quarantine',
  /beat\.hiddenSince = document\.hidden \? Date\.now\(\) : 0;[\s\S]{0,220}beat\.badUntil = 0; beat\.fails = 0;[\s\S]{0,120}beatConnect\(\)/.test(PCL_SRC) &&
  /window\.addEventListener\('online', function \(\) \{[\s\S]{0,160}beat\.badUntil = 0; beat\.nextTryAt = 0;/.test(PCL_SRC));
/* the poll compares portal/form/request stamps only - the ledger stamp is not in
   aym_my_party_sync_state(), so one forced read a minute has to cover it */
check('the Party portal re-reads the ledger on a slow timer the stamps cannot fake',
  /\}, 60000\);/.test(PCL_SRC) && /setInterval\(function \(\) \{[\s\S]{0,120}syncLive\(true, true\)[\s\S]{0,40}\}, 60000\);/.test(PCL_SRC));
check('that slow read is read-only: it never submits, never broadcasts a write',
  (() => {
    const slow = PCL_SRC.slice(PCL_SRC.indexOf('syncLive(true, true)'), PCL_SRC.indexOf('}, 60000);'));
    return !/submit|broadcastChange|partyPushSend/.test(slow);
  })());
/* nsFullPull owns nsSyncBusy (it refuses to run while the flag is up), so a caller
   that pre-sets it turns its own pull into a no-op - this is exactly the bug the
   first cut of the Party-entry read shipped */
check('the Party-entry read never pre-sets the busy flag it needs cleared',
  (() => {
    const enter = (tnSrc.match(/function nsPartyEnterPull\(\)\{[\s\S]*?\n {2}\}/) || [''])[0];
    return enter.length > 0 && !/nsSyncBusy\s*=\s*true/.test(enter);
  })());
check('a Party device that is already inside does not pull twice',
  /if \(window\.aymPartyReadOnlyCloud\) return false;/.test(html) &&
  /\(nsPartyEntering\(\)\) nsPartyEnterPull\(\); else nsBootPull\(\);/.test(tnSrc));
check('the Party-entry read uses scoped restoration, never the generic Admin pull',
  (() => {
    const enter = (tnSrc.match(/function nsPartyEnterPull\(\)\{[\s\S]*?\n {2}\}/) || [''])[0];
    return enter.length > 0 && /nsPartyEntering\(\)/.test(enter) &&
      /window\.AYMPO\.restorePartyCloud\(\)/.test(enter) &&
      !/nsFullPull|nsCloudPullReady|getCloudDataPayload|showToast/.test(enter);
  })());
check('the Party portal keeps its own 3.5s poll beside the channel',
  /\}, 3500\);/.test(PCL_SRC) && /setInterval\(function \(\) \{[\s\S]{0,40}document\.hidden[\s\S]{0,80}\}, 3500\);/.test(PCL_SRC));
check('the Party side never gains a write path from the signal',
  (() => {
    const region = PCL_SRC.slice(PCL_SRC.indexOf('Party wake-up signal'), PCL_SRC.indexOf('window.AYMPartyCloud ='));
    return !/fetch\(|method:|Prefer|insert|upsert|PATCH|POST|PUT/.test(region) &&
      !/rest\/v1\/aym_sync_beat/.test(PCL_SRC);
  })());
check('the side-car carries a fresh cache tag, and the service worker still precaches it unversioned',
  /party-cloud\.js\?v=party-chat-cas-\d+/.test(html) && /'\.\/party-cloud\.js'/.test(fs.readFileSync(path.join(__dirname, '..', 'site', 'sw.js'), 'utf8')));

/* ---- static pins: the poll paths and the DB contract ---- */
check('the polling wake-ups stay in place beside the channel - 3.5s peek and 60s idle check',
  /setInterval\(function\(\)\{ nsAutoPullCheck\(false\); \}, 3500\);/.test(tnSrc) &&
  /setInterval\(function\(\)\{ nsIdlePullTick\(\); \}, 60000\);/.test(tnSrc));
check('the signal cannot write: no push path appears anywhere in the beat client',
  !/nsSchedulePush|syncPushToCloud|supabaseUpsert|nsPersistNow/.test(beatBlock));
check('the channel is wired from the peek, so it re-opens after a sleep',
  /var auth = await supabaseEnsureAdmin\(\);\s*\n\s*try \{ nsBeatConnect\(\); \}/.test(tnSrc));
const setupFn = (html.match(/setupRealtimeSync = function \(\) \{[\s\S]*?\n\};/) || [''])[0];
check('the old force-off of the switch is gone from setupRealtimeSync',
  setupFn.length > 200 && !/^\s*cloudCfg\.realtime = false;$/m.test(setupFn));
check('setup now hands the decision to the channel helper - admin + Supabase only',
  /setupRealtimeSync = function \(\) \{[\s\S]*?cloudCfg\.provider === 'supabase' && cloudCfg\.realtime === true && isAdmin\(\)/.test(html));
check('the settings row exists, is admin-toggled, and shows the live state',
  (() => {
    const row = (html.match(/<input[^>]*id="cloudRealtime"[^>]*>/) || [''])[0];
    return !!row && /toggleRealtimeSync\s*\(\s*this\s*\)/.test(handlers.codeOf(row, table));
  })() &&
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

/* ---- 8. one door: the account decides which dashboard opens, not a tab ----
   The resolver is lifted out of the shipped doLogin and executed, because the whole point of this
   round is that the card has no Admin/Party switch left to get wrong. */
function oneDoorChecks() {
  let resolver;
  try {
    resolver = cut("  const unEl = $('#loginUsername'), pwEl = $('#loginPassword');",
      "  if (!aymPwMatches(u.password, pw)) {", 'the one-door resolver');
  } catch (e) { failures.push('one-door resolver not found: ' + e.message); return; }

  const ADMIN = { id: 'a1', username: 'mandaladmin', name: 'Mandal Admin', role: 'admin', mobile: '+91 98765 43210' };
  const PARTY = { id: 'p1', username: '8765432109', name: 'Party A', role: 'party', mobile: '+91 87654 32109' };

  function run(fields, users, withService) {
    /* one field, so every case below types a single identity into #loginUsername */
    const box = {
      '#loginUsername': { value: fields.username || '' },
      '#loginPassword': { value: fields.password || '' },
      '#loginError': { textContent: '' },
      '#loginSubmitBtn': { innerHTML: 'x', disabled: false },
    };
    const seen = { mode: null, party: null };
    const win = {};
    if (withService !== false) {
      win.AYMPartyPasswordLogin = { login: (m, pw, btn) => { seen.party = { mobile: m, password: pw, button: !!btn }; return 'party-handoff'; } };
    }
    const ctx = vm.createContext({
      $: (sel) => box[sel] || null,
      users, window: win,
      setLoginFormMode: (m) => { seen.mode = m; },
      document: { getElementById: () => null },
    });
    const out = vm.runInNewContext('(function () {' + resolver + '\nreturn u;\n})()', ctx);
    return { out, seen, error: box['#loginError'].textContent };
  }

  const byUsername = run({ username: 'mandaladmin', password: 'pw' }, [PARTY, ADMIN]);
  check('an Admin username opens the Admin door', byUsername.out === ADMIN && byUsername.seen.party === null);
  const byMobile = run({ username: '98765 43210', password: 'pw' }, [PARTY, ADMIN]);
  check('the same Admin is found when the mobile number is typed in that field instead', byMobile.out === ADMIN);
  const partyCloud = run({ username: '87654 32109', password: 'pw' }, [ADMIN, PARTY]);
  check('a Party account is handed to the cloud Party service with its mobile',
    partyCloud.out === 'party-handoff' && partyCloud.seen.party && partyCloud.seen.party.mobile === '8765432109');
  check('and the card reveals the Party links for that door', partyCloud.seen.mode === 'party');
  /* a name from one account and a mobile from another must not open the Admin door — but the
     mobile still gets its chance at the Party service, since a Party record may not be on this
     device yet (that is the fresh-phone case the retry wrappers exist for) */
  /* a name that belongs to a Party must not open the Admin door; and since the Party service
     authenticates by mobile, the card asks for the number rather than guess at it */
  const mixed = run({ username: 'Party A', password: 'pw' }, [ADMIN, PARTY]);
  check('a Party name never opens the Admin door and asks for the mobile number',
    mixed.out !== ADMIN && !mixed.seen.party && /મોબાઇલ નંબર લખો/.test(mixed.error), 'got ' + JSON.stringify(mixed.error));
  const noservice = run({ username: '8765432109', password: 'pw' }, [ADMIN, PARTY], false);
  check('without the Party service it says so instead of throwing',
    /સેવા ઉપલબ્ધ નથી/.test(noservice.error), 'got ' + JSON.stringify(noservice.error));
  const empty = run({ password: 'pw' }, [ADMIN, PARTY]);
  check('an empty card asks for the identity field', /ઈમેલ, મોબાઇલ નંબર કે યુઝરનેમ લખો\./.test(empty.error));
  const unknown = run({ username: 'nobody', password: 'pw' }, [ADMIN, PARTY]);
  /* an unrecognised account keeps saying "મળ્યું નથી", so the cloud-pull-and-retry wrappers engage */
  check('an unknown account keeps the "not found" wording the retry wrapper looks for',
    /મળ્યું નથી/.test(unknown.error), 'got ' + JSON.stringify(unknown.error));

  // one session per browser: the door is recorded, and the Party half refuses the Admin door
  check('a successful login records which door this browser is behind',
    /localStorage\.setItem\('aym_login_door_v1', u\.role === 'admin' \? 'admin' : 'party'\)/.test(html));
  check('an Admin login clears the Party session it would otherwise inherit',
    /window\.aymPartyReadOnlyCloud = false;[\s\S]{0,180}window\.aymPhoneAuthRemove/.test(html));
  check('a Party restore refuses to run while the Admin door is the last one used',
    /if\(localStorage\.getItem\('aym_login_door_v1'\)==='admin'\)return Promise\.resolve\(false\);/.test(tnSrc));
  check('log-out follows the session role, not a page flag left behind by an adoption',
    /var partyDoor = !!\(window\.aymPartyReadOnlyCloud && typeof currentSession !== 'undefined' && currentSession && currentSession\.role === 'party'\);/.test(html));
  check('the Party registration link stays visible through the shared visibility class',
    !/id="loginRegisterPartyLink"[^>]*style=/.test(html) && /if \(registerPartyLink\) registerPartyLink\.classList\.remove\('is-hidden'\);/.test(html));
  /* v1.2.126: the help row separates its options in CSS alone.  The painter that used to add a
     class per repaint is what hung the page — admin-account-recovery.js watches every class change
     under <body>, so painting re-armed that observer forever.  The shipped paint function is run
     here twice over a card whose labels are already right: it must not touch the DOM the
     second time. */
  let paintSrc;
  try {
    /* paintLoginCopy moved into modules/login-language-qr.js (monolith
       extraction slice 10): slice it there, with a wiring assertion. */
    if (!html.includes('<script id="aym-login-language-qr-js-v1-2-56" src="./modules/login-language-qr.js">'))
      throw new Error('login-language-qr module must stay wired into site/index.html');
    const loginQrMod = fs.readFileSync('site/modules/login-language-qr.js', 'utf8');
    { const ps = loginQrMod.indexOf('  function paintLoginCopy(language){');
      const pe = loginQrMod.indexOf('\n  }\n', ps);
      if (ps < 0 || pe < 0) throw new Error('the login copy painter must stay extractable');
      paintSrc = loginQrMod.slice(ps, pe) + '\n  }'; }
  } catch (e) { failures.push('painter not found: ' + e.message); paintSrc = null; }
  if (paintSrc) {
    const writes = [];
    const el = (name, text, attrs) => ({
      name, textContent: text, attrs: Object.assign({}, attrs),
      getAttribute: function (k) { return this.attrs[k]; },
      setAttribute: function (k, v) { writes.push(name + ':' + k + '=' + v); this.attrs[k] = v; },
      set placeholder(v) { writes.push(name + ':placeholder=' + v); this._ph = v; },
      get placeholder() { return this._ph; },
      classList: { contains: () => false, add() {}, remove() {}, toggle() {} },
    });
    const box = {
      '#loginUsername': el('user', '', { placeholder: 'Enter your registered email, mobile or username' }),
      '#loginPassword': el('pass', '', { placeholder: 'Enter your password' }),
    };
    let valueWrites = 0;
    /* the button label: already right, so a repaint must not write it again */
    const keyed = el('label', 'LOG IN', { 'data-aym-login-copy': 'adminLoginButton' });
    Object.defineProperty(keyed, 'textContent', {
      get() { return 'LOG IN'; },
      set(v) { valueWrites++; this._v = v; },
    });
    const ctx = {
      COPY: { en: { adminLoginButton: 'LOG IN',
        adminUsernamePlaceholder: 'Enter your registered email, mobile or username',
        adminPasswordPlaceholder: 'Enter your password', language: 'Language' } },
      document: {
        getElementById: (id) => box[id] || null,
        querySelectorAll: (sel) => (sel === '[data-aym-login-copy]' ? [keyed] : []),
      },
      currentLang: () => 'en',
    };
    ctx.window = {};
    const paint = vm.runInNewContext('(function () {' + paintSrc + '\nreturn paintLoginCopy;\n})()', ctx);
    paint('en');
    paint('en');
    check('a repaint with nothing changed writes no text and no placeholder — a class/attribute-watching observer has nothing to re-arm',
      valueWrites === 0 && writes.length === 0, 'wrote ' + JSON.stringify({ valueWrites, writes }));
    check('and the row is painted by CSS only', !/aymDivideLoginLinks|ns-link-divided/.test(html));
  }
  check('the card has no second door to click into',
    !/<button class="login-tab/.test(html) && !/id="loginMobile"/.test(html));
  /* the wording round 22 was about: one identity box, and a button that does not name a door */
  check('the card asks for an identity once',
    (html.match(/id="loginUsername"/g) || []).length === 1 && !/id="loginMobile"/.test(html));
  check('the button reads "લોગિન કરો" for both doors and never "પાર્ટી પાસવર્ડથી લોગિન"',
    /const buttonCopy = 'adminLoginButton';/.test(html)
    && !/submitLabel\.textContent = window\.aymLoginCopy \? window\.aymLoginCopy\(buttonCopy\) : \(isPartyLogin/.test(html));
}
oneDoorChecks();

(async function driftChecks() {
/* ---- 8. the row a device names vs the row a ledger actually sits on ----------
 * A regression seen in the field: the cloud held one row under 'default' while
 * the app defaulted to 'main'. The peek then asked about 'main', was told there
 * was no ledger, and no pull ever ran — data present, invisible. These cases run
 * the shipped resolver and the shipped push guard, and assert both the rescue and
 * the two ways it must stay quiet. */
const driftBlock = cut('  /* ---- Which row is this ledger on? ---', 'LedgerFeatures.cloud.supabaseFetchRow = async function () {', 'the sync-key resolver');
const pushBlock = cut('  function nsHasOwnLedger(payload){', '  async function nsFullPush(force){', 'the own-ledger test');
/* nsFullPush itself, up to the next top-level function in the same closure */
const fullPushFn = (() => {
  const start = tnSrc.indexOf('  async function nsFullPush(force){');
  const end = tnSrc.indexOf('  function nsPullAfterPush', start) > 0 ? tnSrc.indexOf('  function nsPullAfterPush', start) : tnSrc.indexOf('\n  function ', start + 40);
  return tnSrc.slice(start, end > start ? end : start + 6000);
})();

function driftSandbox(rows, cfg) {
  const sb = {
    console, Date, JSON, Math, Promise, String, Number, encodeURIComponent,
    localStorage: (() => {
      const m = {};
      return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, __m: m };
    })(),
    cloudCfg: Object.assign({
      provider: 'supabase', supabaseUrl: 'https://acme.supabase.co', supabaseAnonKey: 'pk',
      supabaseTable: 'aym_cloud_ledger_snapshots', supabaseOrganizationId: ORG
    }, (cfg && cfg.cloudCfg) || {}),
    supabaseBaseUrl: () => sb.cloudCfg.supabaseUrl,
    supabaseHeaders: () => ({ apikey: 'pk' }),
    saveCloudConfig: (c) => { sb.__saves.push(JSON.parse(JSON.stringify(c))); },
    showToast: (t) => sb.__toasts.push(String(t)),
    appendSyncLog: (t, k) => sb.__log.push(String(t) + '|' + String(k)),
    fetch: async (url) => {
      sb.__urls.push(String(url));
      if (!Array.isArray(rows)) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => rows };
    },
    setSyncStatus: () => {},
    nsSetPill: () => {},
    nsSessionOn: () => true,
    getCloudDataPayload: () => sb.__payload,
    nsFetchCloudRecord: async () => sb.__cloud,
    nsBaseLoad: () => null,
    nsMerge3: (l, c) => ({ tag: ((l && l.tag) || '') + '|' + ((c && c.tag) || '') }),
    nsFingerprint: (x) => (x && x.tag) || '',
    nsPutCloudRecord: async () => { sb.__puts.push(1); return { casVerified: true, updatedAt: 'now' }; },
    nsApplyDataLocal: () => true,
    nsNoteSynced: () => {},
    nsBaseSave: () => {},
    nsCloudEnabled: () => true,
    nsSyncBusy: false, nsSyncTimer: null, nsAdminOn: () => true, nsCloudReady: () => true,
    nsLastKnownCloudUpdatedAt: '',
    __payload: { tag: 'local' }, __cloud: null,
    __saves: [], __toasts: [], __log: [], __urls: [], __puts: []
  };
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(driftBlock + '\n' + pushBlock + '\n' + fullPushFn +
    '\nthis.d = { nsResolveSupabaseSyncKey, nsSyncKeyFor, nsHasOwnLedger, nsFullPush, nsSyncKeyWanted };', sb);
  return sb;
}
const runD = (sb, code) => vm.runInContext(code, sb);
const ledger = (n) => ({ _meta: { recordCount: n }, entries: n ? [{ id: 'e1' }] : [] });

/* the rescue: 'main' is empty, the ledger sits under 'default' */
{
  const sb = driftSandbox([
    { sync_key: 'default', data: ledger(4), updated_at: '2026-11-28T14:15:41Z' },
    { sync_key: 'main', data: ledger(0), updated_at: '2026-11-20T00:00:00Z' }
  ], { cloudCfg: { supabaseSyncKey: 'main' } });
  const used = await runD(sb, 'd.nsResolveSupabaseSyncKey({ organizationId: ' + JSON.stringify(ORG) + ' })');
  check('a device told "main" finds the ledger that actually sits under "default"', used === 'default');
  check('…and the resolved name is written back once, with a reason on screen',
    sb.__saves.length === 1 && sb.__saves[0].supabaseSyncKey === 'default' && sb.__toasts.length === 1 &&
    /default/.test(sb.__toasts[0]));
  check('…so every later read, write and peek uses that same name', runD(sb, 'd.nsSyncKeyFor()') === 'default');
}

/* a name that already holds a ledger is left completely alone */
{
  const sb = driftSandbox([
    { sync_key: 'main', data: ledger(7), updated_at: '2026-11-29T00:00:00Z' },
    { sync_key: 'default', data: ledger(4), updated_at: '2026-11-28T14:15:41Z' }
  ], { cloudCfg: { supabaseSyncKey: 'main' } });
  const used = await runD(sb, 'd.nsResolveSupabaseSyncKey({ organizationId: ' + JSON.stringify(ORG) + ' })');
  check('a name that already holds a ledger never follows another row', used === 'main' && sb.__saves.length === 0 && sb.__toasts.length === 0);
}

/* no rows at all (a first push on a fresh project) keeps the old behaviour */
{
  const sb = driftSandbox([], { cloudCfg: { supabaseSyncKey: 'main' } });
  const used = await runD(sb, 'd.nsResolveSupabaseSyncKey({ organizationId: ' + JSON.stringify(ORG) + ' })');
  check('an organization with no row at all resolves to the stored name and says nothing', used === 'main' && sb.__toasts.length === 0);
}

/* "nothing found" is not an answer to keep: the ledger may be created later, elsewhere */
for (const [label, first] of [['an empty organization', []], ['a failed lookup', null]]) {
  const sb = driftSandbox(first, { cloudCfg: { supabaseSyncKey: 'main' } });
  const resolve = () => runD(sb, 'd.nsResolveSupabaseSyncKey({ organizationId: ' + JSON.stringify(ORG) + ' })');
  await resolve();
  sb.fetch = async () => ({ ok: true, status: 200, json: async () => [{ sync_key: 'default', data: ledger(2), updated_at: '2026-12-23T00:00:00Z' }] });
  check('a ledger created under another name after ' + label + ' is found without a reload', await resolve() === 'default');
}

/* an unreadable table must not change the name either */
{
  const sb = driftSandbox(null, { cloudCfg: { supabaseSyncKey: 'main' } });
  const used = await runD(sb, 'd.nsResolveSupabaseSyncKey({ organizationId: ' + JSON.stringify(ORG) + ' })');
  check('a failed lookup falls back to the stored name instead of guessing', used === 'main');
}

/* the name the Admin saved is a choice, and it outranks an implicit default */
{
  const sb = driftSandbox([], { cloudCfg: { supabaseSyncKey: 'main', supabaseOrganizationId: ORG } });
  sb.localStorage.setItem('aym_sync_key_chosen_v1:' + ORG, 'default');
  sb.fetch = async () => ({ ok: true, status: 200, json: async () => ([{ sync_key: 'default', data: ledger(0), updated_at: '2026-12-01T00:00:00Z' }, { sync_key: 'main', data: ledger(0), updated_at: '2026-11-20T00:00:00Z' }]) });
  const used = await runD(sb, 'd.nsResolveSupabaseSyncKey({ organizationId: ' + JSON.stringify(ORG) + ' })');
  check('a row under the name the Admin saved wins over the app default, even while both are empty',
    used === 'default' && sb.__saves.length === 1 && sb.__saves[0].supabaseSyncKey === 'default');
}

/* a row that somehow carries no name must never become the name */
{
  const sb = driftSandbox([{ data: ledger(3), updated_at: '2026-12-01T00:00:00Z' }], { cloudCfg: { supabaseSyncKey: 'main' } });
  const used = await runD(sb, 'd.nsResolveSupabaseSyncKey({ organizationId: ' + JSON.stringify(ORG) + ' })');
  check('a row with no usable sync_key is ignored instead of becoming the name "undefined"',
    used === 'main' && sb.__saves.length === 0);
}

/* what counts as "this device owns a ledger" */
{
  const sb = driftSandbox([]);
  check('starter categories alone do not make a device the owner of a ledger',
    runD(sb, 'd.nsHasOwnLedger({ entries: [], parties: [], categories: [{ id: "c1" }] })') === false);
  check('one real entry does', runD(sb, 'd.nsHasOwnLedger({ entries: [{ id: "e1" }] })') === true);
  check('a party list does too', runD(sb, 'd.nsHasOwnLedger({ entries: [], parties: [{ id: "p1" }] })') === true);
  check('and an unreadable payload is never treated as owning one', runD(sb, 'd.nsHasOwnLedger(null)') === false);
}

/* the push guard: an empty device must never be the one to fill an empty slot */
{
  const sb = driftSandbox([]);
  sb.__cloud = null;                      /* no ledger in the cloud */
  sb.__payload = { tag: 'starter', entries: [], parties: [], categories: [{ id: 'c1' }] };
  const effects = [];
  sb.cloudCfg.githubBackupEnabled = true;
  sb.aymGitHubBackup = async () => { effects.push('github backup'); };
  sb.aymBroadcastLiveSync = () => { effects.push('broadcast'); };
  sb.nsNoteSynced = () => { effects.push('last synced'); };
  sb.nsBaseSave = () => { effects.push('base snapshot'); };
  sb.nsPendingClear = () => { sb.__pendingCleared = true; };
  sb.nsNoteEmptyCloud = () => { sb.__emptyNoted = true; };
  sb.setSyncStatus = (state) => { sb.__status = state; };
  const pushed = await runD(sb, 'd.nsFullPush(true)');
  check('an empty device leaves an empty cloud slot empty instead of publishing its starter data',
    sb.__puts.length === 0 && sb.__log.some((l) => /પુશ ટાળ્યો/.test(l)));
  check('…and a push that wrote nothing records nothing as synced and never empties the GitHub backup (' + effects.join(', ') + ')',
    effects.length === 0 && sb.__status === 'idle');
  check('…while the queue is released and nothing is left to retry',
    pushed === true && sb.nsSyncBusy === false && sb.__pendingCleared === true && sb.__emptyNoted === true);
}
{
  const sb = driftSandbox([]);
  sb.__cloud = null;
  sb.__payload = { tag: 'real', entries: [{ id: 'e1' }] };
  await runD(sb, 'd.nsFullPush(true)');
  check('a device that does hold a ledger still creates the first snapshot', sb.__puts.length === 1);
}
{
  const sb = driftSandbox([]);
  sb.__cloud = { tag: 'cloud', record: { tag: 'cloud', entries: [{ id: 'e1' }] }, updatedAt: 't1' };
  sb.__payload = { tag: 'starter', entries: [], parties: [] };
  await runD(sb, 'd.nsFullPush(true)');
  check('a slot that already holds a ledger stays writable by a device that merged into it',
    sb.__puts.length === 1 && !sb.__log.some((l) => /પુશ ટાળ્યો/.test(l)));
}

})().then(function(){}, function(e){ failures.push("sync-name drift: " + (e && e.message)); });

function anyDeviceMobileCloudLoginChecks() {
  const partyJs = fs.readFileSync(path.join(__dirname, '..', 'site', 'party-mobile-email-login.js'), 'utf8');
  check('mobile+password login falls back to admin-password-auth when party-password-auth refuses',
    /\/functions\/v1\/admin-password-auth/.test(partyJs) &&
    /window\.aymTryCloudAdminLogin=tryCloudAdminLogin/.test(partyJs) &&
    /tryCloudAdminLogin\(\{mobile:mobile\},password,button/.test(partyJs));
  check('mobile-only Party login does not require party.email',
    !/!party\.email\)/.test(partyJs) &&
    /pickLivePartyRow\(matches\)/.test(partyJs));
  check('authenticated Party session adopts live cloud data immediately when AYMPO.adoptPartyRow is available',
    /adopted=await window\.AYMPO\.adoptPartyRow\(rowFactory,fullAuth,c\)/.test(partyJs) &&
    /adoptPartyRow:\s*function\(row,auth,config\)/.test(tnSrc));
  check('cloud Admin login pulls and merges the full ledger immediately before opening the dashboard',
    /window\.aymCompleteCloudAdminLogin\s*=\s*async function/.test(tnSrc) &&
    /var row = await supabaseFetchRow\(\);[\s\S]{0,160}await nsMergeApply\(row\.data\);/.test(tnSrc) &&
    /window\.aymTryCloudAdminLogin\(/.test(html));
  check('finishPartyCloudLogin filters backup snapshots so a Party opens its live ledger directly',
    /var liveRecords=records\.filter\(function\(r\)\{return r&&!\/_\(presync\|prezero\)\/i\.test\(String\(r\.sync_key\|\|''\)\);\}\);/.test(tnSrc));
}
anyDeviceMobileCloudLoginChecks();

function report() {
  if (failures.length) {
    console.error('FAIL: login-time cloud bootstrap');
    failures.forEach(f => console.error('  - ' + f));
    process.exit(1);
  }
  console.log('PASS: a configured device pulls the cloud ledger and accounts before and right after login, without Auto Sync - a page left open keeps refreshing itself, and a Supabase beat makes that happen the moment a row changes')
}
beatChecks()
  .then(partyBeatChecks, (e) => { failures.push('beat harness: ' + (e && e.message)); })
  .then(report, (e) => { failures.push('party beat harness: ' + (e && e.message)); report(); });
