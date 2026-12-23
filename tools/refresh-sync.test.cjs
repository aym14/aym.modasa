#!/usr/bin/env node
/*
 * tools/refresh-sync.test.cjs — "પેજ ખોલીએ અને રીફ્રેશ કરીએ તો લેટેસ્ટ ડેટા આવી જાય"
 *
 * ખોલ્યા પછી તરત તાજું ડેટા લેવાનું કામ પહેલાં એક જ 900ms ની કોશિશ પર આધારિત હતું, અને એ
 * (ક) તે વખતે કોઈ push/pull ચાલતું હોય તો ચૂપચાપ છોડી દેતી, (ખ) Auto Sync બંધ હોય તો pull
 * થતો જ નહીં, (ગ) ક્લાઉડ પર slot ખાલી હોય (બીજું ડિવાઇસ બીજું Sync name વાપરતું હોય) તો
 * "કંઈ નવું નથી" જાહેર થતું. હવે boot pull re-tries કરે છે, read-only pull Auto Sync માંગતો
 * નથી, અને દરેક "શા માટે ન આવ્યું" ઉપર પટ્ટી દેખાય છે.
 *
 * The test runs the SHIPPED block from site/index.html (the real nsBootPull / nsFullPull /
 * nsPeekCloudNeedsPull, sliced out verbatim) against stubs only at the module boundary:
 *
 *   1. a busy moment re-arms the attempt instead of dropping it
 *   2. the boot pull forces a quiet pull even with Auto Sync off, and publishes local extras
 *   3. an empty cloud slot raises the "empty-slot" notice when this device holds a ledger (or the
 *      provider cannot list other names), and stays quiet when the ledger is simply new or reset
 *   4. a missing Supabase Admin sign-in says so (that is what silently freezes a device)
 *   5. peek returns true only when the remote revision differs, and never poisons the marker
 *   6. a successful pull clears the notice again
 *   7. the read orders by updated_at desc, and bfcache (pageshow) re-arms the boot pull
 *
 * Run: node tools/refresh-sync.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
/* ns2026-topnav block moved into modules/ns2026-topnav-js.js (monolith
   extraction slice 19): assert the wiring, then check page + module — the
   same content set the single html source had. */
assert(html.includes('<script id="ns2026-topnav-js" src="./modules/ns2026-topnav-js.js"></script>'), 'ns2026-topnav module must stay wired into the page');
const tnSrc = html + '\n' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'ns2026-topnav-js.js'), 'utf8');

const START = '  /* ---------- "ક્લાઉડ સાથે વાત થઈ નથી" સ્પષ્ટ કહો ----------';
const END = '  async function nsAutoPullCheck(forceFull){';

let passed = 0;
const failures = [];
const checks = [];
function check(name, fn) { checks.push({ name, fn }); }
function assert(condition, message) { if (!condition) throw new Error(message); }

function extractSyncBlock() {
  const start = tnSrc.indexOf(START);
  if (start < 0) throw new Error('the boot-sync block is missing from site/index.html');
  const end = tnSrc.indexOf(END, start);
  if (end < 0) throw new Error('the boot-sync block has no end anchor');
  const slice = tnSrc.slice(start, end);
  for (const must of ['async function nsBootPull()', 'async function nsFullPull(force, quiet)',
                      'function nsSetCloudAttention(state, detail)', 'async function nsPeekCloudNeedsPull()',
                      "'aymSyncAttention'", "window.aymRefreshLatestNow"])
    assert(slice.includes(must), 'the shipped block should contain ' + must);
  return slice;
}

const BLOCK = extractSyncBlock();

/* The boot-sync block resolves the Supabase row name before it reads (a stored
   name can point at an empty row while the ledger sits one name away). That
   resolver is shipped code, declared a little above the block, so it is cut out
   and prepended rather than stubbed: the wording, the fallback order and the
   write-back are all the real ones. */
const RESOLVER = (() => {
  const start = html.indexOf('  var NS_SYNC_KEY_RE =');
  const end = html.indexOf('LedgerFeatures.cloud.supabaseFetchRow = async function () {', start);
  if (start < 0 || end < start) throw new Error('the sync-name resolver is missing from site/index.html');
  const slice = html.slice(start, end);
  for (const must of ['function nsSyncKeyWanted', 'function nsResolveSupabaseSyncKey', 'async function nsResolveSupabaseSyncKey'])
    if (!slice.includes(must)) throw new Error('the resolver should contain ' + must);
  return slice;
})();

/* "does this device hold a ledger of its own?" decides whether an empty slot is a
   problem; it is declared above the block, so it is cut out the same way. */
const OWN_LEDGER = (() => {
  const start = tnSrc.indexOf('  function nsHasOwnLedger(payload){');
  const end = tnSrc.indexOf('  async function nsFullPush(force){', start);
  if (start < 0 || end < start) throw new Error('nsHasOwnLedger is missing from the shipped module');
  return tnSrc.slice(start, end);
})();

/* ------------------------------------------------------------------ *
 * The shipped block, on top of stubs at the module boundary           *
 * ------------------------------------------------------------------ */

function makeEnv(options) {
  const o = options || {};
  const elements = new Map();
  const mk = (tag) => {
    const el = {
      tagName: String(tag).toUpperCase(), id: '', textContent: '', style: {}, attrs: {}, children: [],
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; },
      appendChild(c) { this.children.push(c); return c; },
      addEventListener(type, fn) { (this.listeners = this.listeners || {})[type] = fn; },
      remove() { if (this.id) elements.delete(this.id); },
    };
    return el;
  };
  const timers = [];
  const toasts = [];
  const logs = [];
  let attention = null;

  const sb = {
    console,
    document: {
      hidden: !!o.hidden,
      readyState: 'complete',
      body: { appendChild(el) { if (el.id) elements.set(el.id, el); return el; } },
      getElementById(id) { return elements.get(id) || null; },
      createElement: mk,
      querySelectorAll() { return []; },
      addEventListener() {},
    },
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {},
    setInterval() { return 0; },
    showToast(t) { toasts.push(String(t)); },
    appendSyncLog(message, kind) { logs.push({ message: String(message), kind }); },
    setSyncStatus() {},
    sidebarAction() {},
    /* boundary stubs the block expects to already exist in the IIFE */
    nsAdminOn: () => o.admin !== false,
    nsSessionOn: () => !!o.session,
    nsCloudPullReady: () => !!o.pullReady,
    nsCloudConfigured: () => !!o.configured,
    nsCloudEnabled: () => !!o.autoSync,
    nsCloudReady: () => !!o.cloudReady,
    nsServerMode: () => (sb.cloudCfg.provider || 'jsonbin') === 'server',
    nsServerReady: () => false,
    nsServerCfg: () => ({ url: '', key: 'default', token: '' }),
    nsGhReady: () => false,
    supabaseBaseUrl: () => 'https://x.supabase.co',
    supabaseHeaders: () => ({ apikey: 'anon' }),
    supabaseEnsureAdmin: async () => ({ organizationId: 'org-1' }),
    supabaseLoadSession: () => (o.supabaseSession === undefined ? { access_token: 't' } : o.supabaseSession),
    nsLoginCloudPull: async () => { sb.__loginPulls++; return true; },
    nsFetchCloudRecord: async () => o.cloudRecord,
    nsMergeApply: async (rec) => { sb.__mergeApplied = rec; return true; },
    nsPutCloudRecord: async () => ({ ok: true, casVerified: true, updatedAt: 'X2' }),
    nsApplyDataLocal: () => true,
    nsBaseLoad: () => null,
    nsBaseSave() {},
    nsFingerprint: (d) => (d && d.__fp) || (d ? 'fp:' + JSON.stringify(d).length : ''),
    nsNoteSynced() { sb.__noted++; },
    nsSetPill(s) { sb.__pill = s; },
    nsSchedulePush() { sb.__pushes++; },
    nsRecordBackgroundSyncError() {},
    getCloudDataPayload: () => ({ entries: o.localEntries || [], __fp: 'local-fp' }),
    window: null,
  };
  sb.window = sb;
  sb.globalThis = sb;
  sb.self = sb;
  sb.cloudCfg = Object.assign({ provider: o.provider || 'supabase', autoSync: !!o.autoSync }, o.cloudCfg || {});
  sb.aymPartyReadOnlyCloud = !!o.partyReadOnly;
  sb.__loginPulls = 0; sb.__pushes = 0; sb.__noted = 0; sb.__mergeApplied = null;
  /* declared outside the slice in the app — the block reads and writes them */
  sb.nsSyncBusy = false;
  sb.nsSyncTimer = null;
  sb.nsInCloudPersist = false;

  /* the block keeps its own closure state; expose it for assertions */
  const tail = `
;Object.assign(globalThis, {
  __boot: {
    isDone: () => nsBootPullDone,
    tries: () => nsBootTries,
    arm: nsBootArm,
    pull: () => nsBootPull(),
    attention: () => nsSyncAttention,
    clear: () => nsClearCloudAttention(),
    knownTs: () => nsLastKnownCloudUpdatedAt,
    setKnownTs: (v) => { nsLastKnownCloudUpdatedAt = v; },
    peek: () => nsPeekCloudNeedsPull(),
    fullPull: (force, quiet) => nsFullPull(force, quiet),
    setBusy: (v) => { nsSyncBusy = v; },
    setTimer: (v) => { nsSyncTimer = v; },
  },
});`;
  vm.createContext(sb);
  vm.runInContext(RESOLVER, sb, { filename: 'sync-key.js' });
  vm.runInContext(OWN_LEDGER, sb, { filename: 'own-ledger.js' });
  vm.runInContext('(function(){\n' + BLOCK + tail + '\n})();', sb, { filename: 'boot-sync.js' });
  return { sb, timers, toasts, logs, elements, attentionGet: () => sb.__boot.attention() };
}

/* ------------------------------------------------------------------ *
 * 1 — a busy moment must not swallow the only attempt                 *
 * ------------------------------------------------------------------ */

check('busy at boot re-arms the attempt instead of dropping it', () => {
  const env = makeEnv({ session: true, pullReady: true, cloudRecord: { record: { __fp: 'c' }, updatedAt: 'R1' } });
  env.sb.__boot.setBusy(true);
  const out = env.timers.length;
  return Promise.resolve(env.sb.__boot.pull()).then(() => {
    assert(out === 0, 'nothing should run while a pull is busy');
    assert(env.sb.__boot.tries() === 1, 'one retry should be scheduled, tries=' + env.sb.__boot.tries());
    assert(env.timers.length === 1, 'the retry must be a real timer, got ' + env.timers.length);
    assert(env.sb.__boot.isDone() === false, 'the boot pull must stay open until it actually ran');
  });
});

/* ------------------------------------------------------------------ *
 * 2 — Auto Sync off must not block a read-only pull                   *
 * ------------------------------------------------------------------ */

check('the boot pull pulls even when Auto Sync is off (and stays quiet)', async () => {
  const env = makeEnv({
    session: true, pullReady: true, autoSync: false, cloudReady: true,
    cloudRecord: { record: { entries: [{ id: 'e1' }], __fp: 'cloud-fp' }, updatedAt: 'R9' },
  });
  await env.sb.__boot.pull();
  assert(env.sb.__mergeApplied, 'the cloud record must be merged into this device');
  assert(env.sb.__boot.knownTs() === 'R9', 'the revision marker must follow the fetched row, got ' + env.sb.__boot.knownTs());
  assert(env.toasts.length === 0, 'a boot pull must not toast, got ' + JSON.stringify(env.toasts));
  assert(env.sb.__pushes === 1, 'local extras are published after the pull (nsSchedulePush once), got ' + env.sb.__pushes);
  assert(env.sb.__boot.attention() === null, 'a successful pull leaves no notice');
  assert(env.sb.__boot.isDone() === true, 'a completed boot pull is not repeated every tick');
});

/* ------------------------------------------------------------------ *
 * 3 — an empty cloud slot is a config problem, not "up to date"       *
 * ------------------------------------------------------------------ */

const MINE = [{ id: 'mine' }];

check('an empty cloud slot raises the notice instead of looking current', async () => {
  const env = makeEnv({ session: true, pullReady: true, autoSync: true, cloudRecord: null, localEntries: MINE });
  await env.sb.__boot.pull();
  const note = env.sb.__boot.attention();
  assert(note && note.state === 'empty-slot', 'expected the empty-slot notice, got ' + JSON.stringify(note));
  assert(env.logs.some((l) => /Sync Key/.test(l.message)), 'the sync log should carry the reason too');
  assert(env.toasts.length === 0, 'a background boot pull must not shout with a toast');
  /* and the peek must stop pretending: no full download every 3.5s, no poisoned marker */
  env.sb.__boot.setKnownTs('');
  env.sb.fetch = async () => ({ ok: true, json: async () => ({ pending_forms: 0, new_requests: 0, snapshot_updated_at: null }) });
  const needs = await env.sb.__boot.peek();
  assert(needs === false, 'the peek must not trigger a full pull every tick for a missing snapshot');
  assert(env.sb.__boot.knownTs() === '', 'the peek must not write a fake revision marker');
});

/* The field report behind v1.2.207: Global Reset removed the only snapshot row, the
   Admin's device was empty too, and the "same Sync name" strip came back on every page
   open and after every ✕. There was no other name and nothing missing. */
check('a new or just-reset ledger (cloud and device both empty) is not a warning', async () => {
  const env = makeEnv({ session: true, pullReady: true, autoSync: true, cloudReady: true, cloudRecord: null });
  await env.sb.__boot.pull();
  assert(env.sb.__boot.attention() === null, 'the boot pull must stay quiet, got ' + JSON.stringify(env.sb.__boot.attention()));
  env.sb.fetch = async () => ({ ok: true, json: async () => ({ pending_forms: 0, new_requests: 0, snapshot_updated_at: null }) });
  assert(await env.sb.__boot.peek() === false, 'nothing to download');
  assert(env.sb.__boot.attention() === null, 'and the 3.5s peek must not raise it either');
  assert(!env.logs.some((l) => l.kind === 'err'), 'no error in the sync log, got ' + JSON.stringify(env.logs));
});

check('a provider that cannot list other names still warns an empty device', async () => {
  const env = makeEnv({ provider: 'server', session: true, pullReady: true, autoSync: true, cloudReady: true, cloudRecord: null });
  await env.sb.__boot.pull();
  const note = env.sb.__boot.attention();
  assert(note && note.state === 'empty-slot', 'a wrong name is still possible there, got ' + JSON.stringify(note));
});

check('a first upload gets its chance before the notice, and a failed one is still named', async () => {
  const env = makeEnv({ session: true, pullReady: true, autoSync: true, cloudReady: true, cloudRecord: null, localEntries: MINE });
  await env.sb.__boot.pull();
  assert(env.sb.__pushes === 1, 'the upload is scheduled right after the pull');
  assert(env.sb.__boot.attention() === null, 'no strip flashes while that upload is on its way');
  env.sb.fetch = async () => ({ ok: true, json: async () => ({ snapshot_updated_at: null }) });
  await env.sb.__boot.peek();
  const note = env.sb.__boot.attention();
  assert(note && note.state === 'empty-slot', 'the row is still missing at the next peek: say so, got ' + JSON.stringify(note));
});

check('a row that disappears (Global Reset elsewhere) is read once, then left alone', async () => {
  const env = makeEnv({ session: true, pullReady: true, autoSync: true, cloudRecord: null });
  env.sb.fetch = async () => ({ ok: true, json: async () => ({ snapshot_updated_at: null }) });
  env.sb.__boot.setKnownTs('R7');
  assert(await env.sb.__boot.peek() === true, 'the missing row must trigger the read that applies the reset');
  await env.sb.__boot.fullPull(false);
  assert(env.sb.__boot.knownTs() === '', 'the read clears the old revision marker');
  assert(await env.sb.__boot.peek() === false, 'so the next peek does not download again');
});

/* ------------------------------------------------------------------ *
 * 4 — a dead Supabase sign-in says so                                 *
 * ------------------------------------------------------------------ */

check('no Supabase Admin sign-in is reported, not silently skipped', async () => {
  const env = makeEnv({
    session: true, pullReady: false, configured: true, supabaseSession: null,
    cloudCfg: { supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon-key' },
  });
  await env.sb.__boot.pull();
  const note = env.sb.__boot.attention();
  assert(note && note.state === 'no-session', 'expected the no-session notice, got ' + JSON.stringify(note));
  assert(env.sb.__mergeApplied === null, 'nothing can be merged without a sign-in');
});

/* ------------------------------------------------------------------ *
 * 5 — peek diffs revisions, and the notice clears on success          *
 * ------------------------------------------------------------------ */

async function peekWith(snapshotUpdatedAt, knownTs) {
  const env = makeEnv({ session: true, pullReady: true, autoSync: true });
  env.sb.fetch = async () => ({ ok: true, json: async () => ({ pending_forms: 1, new_requests: 0, latest_inbox_at: null, snapshot_updated_at: snapshotUpdatedAt }) });
  env.sb.__boot.setKnownTs(knownTs);
  const needs = await env.sb.__boot.peek();
  return { env, needs, note: env.sb.__boot.attention(), badge: env.sb.aymAdminInboxCount };
}

check('the peek pulls when the cloud revision differs', async () => {
  const a = await peekWith('2026-11-28T14:15:41.2+00:00', '2026-11-28T10:00:00+00:00');
  assert(a.needs === true, 'a newer cloud row must trigger a pull');
  assert(a.note === null, 'a reachable snapshot is not a problem to report');
  const b = await peekWith('2026-11-28T14:15:41.2+00:00', '2026-11-28T14:15:41.2+00:00');
  assert(b.needs === false, 'the same revision must not download again');
  assert(b.badge === 1, 'the peek still feeds the inbox count (' + b.badge + ')');
});

check('a successful sync clears the notice again', async () => {
  const env = makeEnv({ session: true, pullReady: true, autoSync: true, cloudRecord: null, localEntries: MINE });
  await env.sb.__boot.pull();
  assert(env.sb.__boot.attention(), 'setup: the empty-slot notice should be up');
  /* same device, now with a snapshot to read (Sync name fixed, or the other device pushed) */
  env.sb.nsFetchCloudRecord = async () => ({ record: { entries: [{ id: 'e1' }], __fp: 'cloud-fp' }, updatedAt: 'R2' });
  await env.sb.__boot.fullPull(true, true);
  assert(env.sb.__boot.attention() === null, 'the notice must be gone once the cloud answered');
  assert(env.logs.some((l) => l.kind === 'err'), 'the earlier problem stays readable in the log');
});

/* ------------------------------------------------------------------ *
 * 6 — wiring in the page itself                                       *
 * ------------------------------------------------------------------ */

check('refresh / bfcache / tab-return all re-arm the boot pull', () => {
  assert(/if \(document\.readyState === 'loading'\) document\.addEventListener\('DOMContentLoaded', function\(\)\{ setTimeout\(nsBootPull, 250\); \}\);/.test(tnSrc),
    'a page open must schedule the boot pull right away');
  assert(tnSrc.includes("else setTimeout(nsBootPull, 250);"), 'a DOMContentLoaded that already happened must not lose the pull');
  assert(tnSrc.includes("window.addEventListener('pageshow', function(ev){"), 'bfcache restore (back button) must re-arm the pull');
  /* only a restored page needs the re-arm. Both handlers now route a Party phone
     entering the portal to the party-entry read first (its own poll compares portal
     stamps that say nothing about the ledger), and fall back to the boot pull. */
  assert(/if \(ev && ev\.persisted\) \{ nsBootArm\(\); setTimeout\(function\(\)\{ if \(nsPartyEntering\(\)\) nsPartyEnterPull\(\); else nsBootPull\(\); \}, 120\); \}/.test(tnSrc),
    'only a restored page needs the re-arm');
  assert(tnSrc.includes('if (nsBootPullDone) nsAutoPullCheck(false); else if (nsPartyEntering()) nsPartyEnterPull(); else nsBootPull();'),
    'returning to a hidden-at-boot tab finishes the boot pull');
  assert(!/nsAutoPullCheck\(false\); else if \(nsPartyEntering\(\)\) nsBootPull\(\);/.test(html),
    'a Party phone entering must not take the Admin boot pull it would refuse');
  assert(!html.includes("setTimeout(function(){ nsAutoPullCheck(true); }, 900);"), 'the old single 900ms attempt must be gone');
});

check('the ledger read takes the newest row and the Party device stays quiet', () => {
  assert(html.includes("&order=updated_at.desc&limit=1'"), 'supabaseFetchRow must read the newest row for the slot');
  assert(/if \(!nsAdminOn\(\)\) \{ nsBootPullDone = true; return false; \}/.test(tnSrc),
    'Party devices keep their own projection poll; the forced boot pull is Admin-side');
});

/* ------------------------------------------------------------------ */

(async () => {
  for (const { name, fn } of checks) {
    try { await fn(); passed++; console.log('  \u2713 ' + name); }
    catch (error) { failures.push(name); console.log('  \u2717 ' + name + '\n      ' + (error && error.message)); }
  }
  if (failures.length) { console.error('\n' + failures.length + ' check(s) failed: ' + failures.join(', ')); process.exitCode = 1; }
  else console.log('\n\u2713 all ' + passed + ' checks passed');
})();
