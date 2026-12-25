'use strict';

/* Regression: a Cloud Party must keep its authenticated, scoped projection.
 * The generic Admin ledger sync used to finish after login and replace that
 * projection, then push it back to the shared Admin ledger. Besides blanking
 * the Party dashboard, that could expose one member's books to another. */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM, VirtualConsole } = require('jsdom');
const LocalResourceLoader = require('./local-resource-loader.cjs');

const root = process.env.AYM_TEST_SITE || path.join(__dirname, '..', 'site');
const authUser = {
  id: 'auth-p1',
  email: 'party@example.com',
  email_confirmed_at: '2026-01-01T00:00:00Z',
  app_metadata: { aym_party_login: true }
};
const partyRow = {
  organization_id: 'org1',
  sync_key: 'main',
  party_ref: 'p1',
  updated_at: '2026-01-01T00:00:00Z',
  data: {
    parties: [{ id: 'p1', name: 'Test Party', mobile: '9876543210', email: 'party@example.com' }],
    entries: [{ id: 'e1', partyId: 'p1', type: 'income', amount: 100, date: '2026-01-01', categoryId: 'c1' }],
    categories: [{ id: 'c1', name: 'General', type: 'income' }],
    messages: [], loanForms: [], moduleRecords: [], customModules: [], guarantorChangeForms: []
  }
};
const secondPartyRow = {
  organization_id: 'org1', sync_key: 'main', party_ref: 'p2', updated_at: '2026-01-02T00:00:00Z',
  data: {
    parties: [{ id: 'p2', name: 'Second Party', mobile: '9876543211', email: 'party@example.com' }],
    entries: [{ id: 'e2', partyId: 'p2', type: 'income', amount: 200, date: '2026-01-02', categoryId: 'c2' }],
    categories: [{ id: 'c2', name: 'Second category', type: 'income' }],
    messages: [], loanForms: [], moduleRecords: [], customModules: [], guarantorChangeForms: []
  }
};
const adminRecord = {
  entries: [{ id: 'admin-secret', partyId: 'other', type: 'expense', amount: 99999, date: '2026-01-01' }],
  parties: [{ id: 'other', name: 'Other Party', mobile: '9999999999' }],
  categories: [],
  users: [{ id: 'admin1', role: 'admin', username: '9999999999', name: 'Admin' }],
  messages: [], moduleRecords: [], customModules: [], loanForms: [], guarantorChangeForms: [],
  _meta: { exportedAt: '2026-01-02T00:00:00Z' }
};

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => data,
    text: async () => JSON.stringify(data)
  };
}

function wait(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
async function waitFor(predicate, label, timeout = 5000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (predicate()) return;
    await wait(25);
  }
  throw new Error('Timed out waiting for ' + label);
}

function sourceBlock(html, from, to) {
  /* ns2026-topnav block moved into modules/ns2026-topnav-js.js (slice 19):
     audit page + module — the same content set the single html source had. */
  const src = html + '\n' + fs.readFileSync(path.join(root, 'modules', 'ns2026-topnav-js.js'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'modules', 'aympoScript.js'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'modules', 'aymAccountsScript.js'), 'utf8');
  const start = src.indexOf(from);
  // A missing start supports the intentional unfixed-baseline A/B run. Once a
  // block exists, however, a missing terminator is a broken test extraction and
  // must fail rather than silently skipping every assertion in that block.
  if (start < 0) return null;
  const end = src.indexOf(to, start + from.length);
  if (end <= start) throw new Error('missing source terminator for: ' + from);
  return src.slice(start, end);
}

function verifySavedPortalGuard(html) {
  const source = sourceBlock(html, '  function nsPartyPortalOn(){', '  function nsCloudReady(){');
  const shared = sourceBlock(html, 'window.aymPartySyncBlocked = function () {', 'LedgerFeatures.cloud.loadCloudConfig');
  assert(source, 'the shared Party portal guard must be present');
  assert(shared, 'the shared low-level Party sync guard must be present');
  const values = {
    'aym_login_door_v1': 'party',
    'aym_phone_auth_v1': JSON.stringify({ portal: true, access_token: 'access' })
  };
  const sandbox = {
    window: { aymPartyReadOnlyCloud: false },
    cloudCfg: { provider: 'jsonbin', apiKey: 'key', binId: 'bin' },
    localStorage: { getItem: key => values[key] || null },
    sessionStorage: { getItem: key => values[key] || null }
  };
  vm.createContext(sandbox);
  vm.runInContext(shared + '\n' + source + '\nthis.portalOn = () => nsPartyPortalOn(); this.configured = () => nsCloudConfigured();', sandbox);
  assert.strictEqual(sandbox.portalOn(), true, 'saved Party auth must block generic sync during restoration');
  assert.strictEqual(sandbox.configured(), false, 'saved Party auth must close the generic cloud configuration');
  values.aym_login_door_v1 = 'admin';
  assert.strictEqual(sandbox.portalOn(), false, 'stale Party auth must not override an explicit Admin door');
  assert.strictEqual(sandbox.configured(), true, 'an Admin door with stale Party auth must retain Admin bootstrap');
  sandbox.window.aymPartyReadOnlyCloud = true;
  assert.strictEqual(sandbox.portalOn(), true, 'an active Party projection must still override the Admin door');
  sandbox.window.aymPartyReadOnlyCloud = false;
  delete values.aym_phone_auth_v1;
  assert.strictEqual(sandbox.portalOn(), false, 'an Admin door without Party auth must keep Admin sync available');
  assert.strictEqual(sandbox.configured(), true, 'an Admin door must retain cloud bootstrap');
  values.aym_login_door_v1 = 'party';
  delete values.aym_phone_auth_v1;
  assert.strictEqual(sandbox.portalOn(), true, 'a Party door without readable Party auth must not reopen Admin sync');
  assert.strictEqual(sandbox.configured(), false, 'an incomplete Party handoff must retain fail-closed isolation');
  values.aym_phone_auth_v1 = '{broken json';
  assert.strictEqual(sandbox.portalOn(), true, 'malformed Party auth must not fall through to the generic Admin provider');
  assert.strictEqual(sandbox.configured(), false, 'malformed Party auth must keep the generic provider closed');
  sandbox.window.aymPartyReadOnlyCloud = true;
  assert.strictEqual(sandbox.portalOn(), true, 'the active Party flag must block generic sync');
  assert.strictEqual(sandbox.configured(), false, 'the active Party flag must close generic cloud configuration');
}

function verifyAdminRoleBoundary(html) {
  const source = sourceBlock(html, 'LedgerFeatures.identity.isAdmin = function () {', '\n};');
  assert(source, 'the Admin role boundary must be present');
  const sandbox = {
    window: { aymPartySyncBlocked: () => true },
    currentSession: { role: 'admin' },
    LedgerFeatures: { identity: {} }
  };
  vm.createContext(sandbox);
  vm.runInContext(source + '\n};', sandbox);
  assert.strictEqual(sandbox.LedgerFeatures.identity.isAdmin(), false, 'a stale Admin session must not reopen Admin callers in Party mode');
  sandbox.window.aymPartySyncBlocked = () => false;
  assert.strictEqual(sandbox.LedgerFeatures.identity.isAdmin(), true, 'the ordinary Admin role must remain available');
}

async function verifyLatePushCancelled(html) {
  const source = sourceBlock(html, '  async function nsFullPush(force){', '  /* A Party email is OTP identity data');
  assert(source, 'the generic push function must be present');
  let releaseFetch = null;
  let puts = 0, payloadReads = 0, pendingRetries = 0, errorPills = 0;
  const sandbox = {
    console, JSON, Date, Promise, Error,
    portal: false,
    cloudCfg: { provider: 'jsonbin' },
    nsSyncBusy: false,
    nsSessionOn: () => true,
    nsCloudEnabled: () => true,
    nsFetchCloudRecord: () => new Promise(resolve => { releaseFetch = () => resolve({ record: adminRecord }); }),
    getCloudDataPayload: () => { payloadReads++; return { entries: [{ id: 'local' }], parties: [] }; },
    nsMerge3: (local, cloud) => Object.assign({}, local, {
      entries: cloud && cloud.entries || local.entries,
      mergedByAdminPush: true
    }),
    nsBaseLoad: () => null,
    nsFingerprint: value => JSON.stringify(value),
    nsApplyDataLocal: () => true,
    nsHasOwnLedger: () => true,
    nsPutCloudRecord: async () => { puts++; return { casVerified: true, updatedAt: 'now' }; },
    nsBaseSave() {}, nsNoteSynced() {}, nsPendingClear() {},
    nsPendingSet() { pendingRetries++; }, nsPushRetrySchedule() { pendingRetries++; },
    nsSetPill(state) { if (state === 'error') errorPills++; },
    nsRecordBackgroundSyncError() { errorPills++; },
    setSyncStatus() {}, appendSyncLog() {}, showToast() {},
    setTimeout, clearTimeout
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext('function nsPartyPortalOn(){ return globalThis.portal === true; }\n' + source + '\nthis.startPush = () => nsFullPush(true);', sandbox);
  const pushing = sandbox.startPush();
  assert.strictEqual(typeof releaseFetch, 'function', 'the Admin push must be waiting for its fetch');
  sandbox.portal = true; // Party login completes while the Admin request is in flight.
  releaseFetch();
  const result = await pushing;
  assert.strictEqual(result, false, 'a late Admin push must be cancelled');
  assert.strictEqual(payloadReads, 0, 'a late push must not read the new Party projection');
  assert.strictEqual(puts, 0, 'a late push must not write the shared Admin ledger');
  assert.strictEqual(pendingRetries, 0, 'a cancelled Party-transition push must not arm a retry');
  assert.strictEqual(errorPills, 0, 'a cancelled Party-transition push must not show a sync error');
  assert.strictEqual(sandbox.nsSyncBusy, false, 'cancellation must release the sync busy flag');
}

function verifyDirectApplyGuard(html) {
  const source = sourceBlock(html, '      var nsWrappedApply = function(data){', '      nsWrappedApply.__nsWrapped = true;');
  assert(source, 'the shared cloud apply wrapper must be present');
  let applications = 0;
  const sandbox = {
    portal: true, nsSuppressUntil: 0, nsCloudPersistPending: false,
    nsOrigApply: () => { applications++; return true; }, window: {},
    nsPartyPortalOn: () => sandbox.portal
  };
  vm.createContext(sandbox);
  vm.runInContext(source + '\nthis.applyCloud = data => nsWrappedApply(data);', sandbox);
  assert.strictEqual(sandbox.applyCloud({ entries: [] }), false, 'a direct cloud apply must be refused in Party mode');
  assert.strictEqual(applications, 0, 'a refused direct apply must not reach the legacy writer');
  sandbox.portal = false;
  assert.strictEqual(sandbox.applyCloud({}), true, 'Admin cloud apply must remain available');
  assert.strictEqual(applications, 1, 'the Admin apply path must still call the legacy writer');
}

async function verifyPartyEntryRestore(html) {
  const source = sourceBlock(html, '  function nsPartyEntering(){', '    window.aymRefreshLatestNow');
  assert(source, 'the Party-entry restore path must be present');
  let restores = 0, genericCalls = 0, releaseRestore = null;
  const sandbox = {
    Promise, Date,
    window: {
      aymPartyReadOnlyCloud: false,
      aymPhoneAuthPeek: () => ({ portal: true, access_token: 'saved' }),
      aymPhoneAuthRead: () => { throw new Error('Party entry must not migrate auth before its transaction'); },
      AYMPO: { restorePartyCloud: () => {
        restores++;
        return new Promise(resolve => {
          releaseRestore = () => { sandbox.window.aymPartyReadOnlyCloud = true; resolve(); };
        });
      } }
    },
    sessionStorage: { getItem: () => null },
    nsSessionOn: () => false,
    nsSyncBusy: false,
    nsCloudPullReady: () => { genericCalls++; return false; },
    nsFullPull: () => { genericCalls++; return Promise.resolve(true); },
    nsLastPullTs: 0,
    nsFingerprint: () => { genericCalls++; return ''; },
    getCloudDataPayload: () => { genericCalls++; return null; },
    showToast: () => { genericCalls++; }
  };
  vm.createContext(sandbox);
  vm.runInContext(source + '\nthis.enter = () => nsPartyEnterPull();', sandbox);
  const pending = sandbox.enter();
  assert.strictEqual(restores, 1, 'Party entry must start the scoped restore');
  assert.strictEqual(genericCalls, 0, 'Party entry must not touch the generic Admin pull path');
  releaseRestore();
  assert.strictEqual(await pending, true, 'Party entry must report the committed scoped session');
  assert.strictEqual(sandbox.enter(), false, 'an already-open Party portal must not restore twice');
  assert.strictEqual(restores, 1, 'an already-open Party portal must not start another restore');
}

async function verifyPartyCloudRestoreCaller() {
  const sourceText = fs.readFileSync(path.join(root, 'party-cloud.js'), 'utf8');
  const source = sourceBlock(sourceText, "  setTimeout(function(){\n    if(!location.hash.includes('access_token=')", '  },800);');
  assert(source, 'the Party cloud restore boot caller must be present');
  async function run(restored, reject) {
    const timers = [];
    let beats = 0, syncs = 0;
    const window = { AYMPO: { restorePartyCloud: () => reject ? Promise.reject(new Error('handled restore failure')) : Promise.resolve(restored) } };
    const sandbox = {
      window, location: { hash: '' }, Promise, Error,
      beat: { badUntil: 10 }, beatConnect: () => { beats++; }, syncLive: () => { syncs++; },
      setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }
    };
    vm.createContext(sandbox);
    vm.runInContext(source + '\n  },800);', sandbox);
    const outer = timers.shift();
    assert(outer && outer.ms === 800, 'the restore boot timer must be captured');
    outer.fn();
    await wait(0); await wait(0);
    return { timers, window, get beats() { return beats; }, get syncs() { return syncs; } };
  }
  const refused = await run(false, false);
  assert.strictEqual(refused.beats, 0, 'a false restore must not connect the Party beat');
  assert.strictEqual(refused.timers.length, 0, 'a false restore must not schedule Party sync');
  const failed = await run(false, true);
  assert.strictEqual(failed.beats, 0, 'a rejected restore must be handled without connecting the beat');
  assert.strictEqual(failed.timers.length, 0, 'a rejected restore must not schedule Party sync');
  const restored = await run(true, false);
  assert.strictEqual(restored.beats, 1, 'a truthy restore must connect the Party beat');
  assert.strictEqual(restored.timers.length, 1, 'a truthy restore must schedule one scoped sync');
  restored.timers.shift().fn();
  assert.strictEqual(restored.syncs, 1, 'the scheduled scoped sync must run after a truthy restore');
  console.log('PASS: Party cloud boot callers require a truthy restore before beat or sync work');
}

async function verifySharedPartyRestore(html) {
  const source = sourceBlock(html, '  var aymPartyRestoreOriginal = window.AYMPO.restorePartyCloud;', '  setTimeout(handlePartyEmailLink, 1000);');
  assert(source, 'the shared Party restore wrapper must be present');
  let calls = 0;
  const releases = [];
  const sandbox = {
    Promise,
    window: { AYMPO: { restorePartyCloud: () => {
      calls++;
      return new Promise(resolve => releases.push(resolve));
    } } }
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  const restore = sandbox.window.AYMPO.restorePartyCloud;
  const first = restore();
  const second = restore();
  assert.strictEqual(first, second, 'concurrent Party restores must share one promise');
  await wait(0);
  assert.strictEqual(calls, 1, 'concurrent Party restores must call the RPC path once');
  releases[0]();
  await first;
  await wait(0);
  const third = restore();
  assert.notStrictEqual(third, first, 'a later Party refresh must be allowed after the prior restore settles');
  await wait(0);
  assert.strictEqual(calls, 2, 'a later Party refresh must call the RPC path again');
  releases[1]();
  await third;
}

async function verifyLowLevelCloudBoundary(html) {
  const source = sourceBlock(html, '  async function nsFetchCloudRecord(){', '  /* Merge-push:');
  assert(source, 'the shared low-level cloud read/write boundary must be present');
  let reads = 0, writes = 0, releaseRead = null, releaseWrite = null;
  const sandbox = {
    console, JSON, Date, Promise, Error, portal: true,
    cloudCfg: { provider: 'jsonbin', apiKey: 'key', binId: 'bin' },
    nsPartyPortalOn: () => sandbox.portal,
    fetch: (url, options = {}) => {
      if (String(options.method || 'GET').toUpperCase() === 'PUT') {
        writes++;
        return new Promise(resolve => { releaseWrite = () => resolve({ ok: true, status: 200 }); });
      }
      reads++;
      return new Promise(resolve => { releaseRead = () => resolve({ ok: true, status: 200, json: async () => ({ record: adminRecord }) }); });
    },
    nsGhGetRecord: async () => null, nsServerCfg: () => ({}), supabaseFetchRow: async () => null,
    nsB64Encode: value => value, nsGhCfg: () => ({}), nsGhUrl: () => '', nsGhHeaders: () => ({}),
    supabaseUpsert: async () => { writes++; return []; }
  };
  vm.createContext(sandbox);
  vm.runInContext(source + '\nthis.readCloud = () => nsFetchCloudRecord(); this.writeCloud = record => nsPutCloudRecord(record, "", null);', sandbox);

  await assert.rejects(sandbox.readCloud(), /Party portal sync stopped/, 'Party mode must refuse the exported low-level read');
  await assert.rejects(sandbox.writeCloud({ entries: [] }), /Party portal sync stopped/, 'Party mode must refuse the low-level write');
  assert.strictEqual(reads, 0, 'a refused Party read must not reach the network');
  assert.strictEqual(writes, 0, 'a refused Party write must not reach the network');

  sandbox.portal = false;
  const adminRead = sandbox.readCloud();
  assert.strictEqual(typeof releaseRead, 'function', 'the Admin read should be in flight');
  sandbox.portal = true; // Party entry wins while the Admin response is pending.
  releaseRead();
  await assert.rejects(adminRead, /Party portal sync stopped/, 'a late Admin response must not be returned to Party code');
  assert.strictEqual(reads, 1, 'the already-started Admin request is the only read');

  sandbox.portal = false;
  const adminWrite = sandbox.writeCloud({ entries: [] });
  assert.strictEqual(typeof releaseWrite, 'function', 'the Admin write should be in flight');
  sandbox.portal = true;
  releaseWrite();
  await assert.rejects(adminWrite, /Party portal sync stopped/, 'a late Admin write must not report success in Party mode');
  assert.strictEqual(writes, 1, 'the already-started Admin request is the only write');

  // The metadata peek and server event ticket are also generic Admin traffic.
  const peekSource = sourceBlock(html, '  async function nsPeekCloudNeedsPull(){', '  async function nsAutoPullCheck');
  assert(peekSource, 'the metadata peek must be present');
  const peekSandbox = { portal: true, nsPartyPortalOn: () => peekSandbox.portal, cloudCfg: { provider: 'jsonbin' } };
  vm.createContext(peekSandbox);
  vm.runInContext(peekSource + '\nthis.peek = () => nsPeekCloudNeedsPull();', peekSandbox);
  assert.strictEqual(await peekSandbox.peek(), false, 'Party mode must not perform a generic metadata peek');
}

async function verifyLegacySupabaseTransition(html) {
  const helper = sourceBlock(html, 'window.aymPartySyncBlocked = function () {', 'LedgerFeatures.cloud.loadCloudConfig');
  const source = sourceBlock(html, 'LedgerFeatures.cloud.supabaseUpsert = async function', '  /* ---- Which row');
  assert(helper && source, 'the shared Party boundary and legacy Supabase writer must be present');
  let releaseAuth = null, gateAuth = true, writes = 0, reads = 0;
  const auth = { organizationId: 'org1', user: { id: 'admin1' }, session: { access_token: 'admin-access' } };
  const sandbox = {
    console, JSON, Date, Promise, Error,
    window: { aymPartyReadOnlyCloud: false },
    localStorage: { getItem: () => null }, sessionStorage: { getItem: () => null },
    LedgerFeatures: { cloud: {} },
    cloudCfg: { supabaseUrl: 'https://admin.test', supabaseAnonKey: 'key', supabaseOrganizationId: 'org1', supabaseTable: 'aym_cloud_ledger_snapshots' },
    supabaseEnsureAdmin: () => gateAuth ? new Promise(resolve => { releaseAuth = () => resolve(auth); }) : Promise.resolve(auth),
    nsCheckGlobalResetEpoch: async () => { reads++; },
    nsResolveSupabaseSyncKey: async () => 'main',
    supabaseFetchRow: async () => { reads++; return { updated_at: 'r1', data: { entries: [] } }; },
    supabaseBaseUrl: () => 'https://admin.test', supabaseHeaders: () => ({ apikey: 'key' }), saveCloudConfig() {},
    fetch: async (url, options = {}) => {
      if (String(options.method || 'GET').toUpperCase() !== 'GET') writes++;
      return { ok: true, status: 200, json: async () => [{ updated_at: 'r2' }] };
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(helper + '\n' + source, sandbox);
  const pending = sandbox.LedgerFeatures.cloud.supabaseUpsert({ entries: [] });
  assert.strictEqual(typeof releaseAuth, 'function', 'the legacy Admin write must be waiting for authentication');
  sandbox.window.aymPartyReadOnlyCloud = true;
  releaseAuth();
  await assert.rejects(pending, /Party portal sync stopped/, 'Party entry must cancel the legacy Supabase writer');
  assert.strictEqual(writes, 0, 'a cancelled legacy writer must not PATCH/POST the Admin ledger');
  assert.strictEqual(reads, 0, 'a cancelled legacy writer must not continue to ledger reads');

  // Admin behavior remains available when no Party portal is active.
  gateAuth = false;
  sandbox.window.aymPartyReadOnlyCloud = false;
  await sandbox.LedgerFeatures.cloud.supabaseUpsert({ entries: [] }, 'r1');
  assert.strictEqual(writes, 1, 'the Admin control write must still run');
}

async function verifyLegacyApplyCallers(html) {
  const pullSource = sourceBlock(html, 'LedgerFeatures.cloud.syncPullFromCloud = async function (silent) {', 'LedgerFeatures.cloud.selectCloudProvider = function');
  assert(pullSource, 'the legacy JSONBin pull must be present');
  let pullPersists = 0;
  const pullSandbox = {
    window: {},
    LedgerFeatures: { cloud: {} }, cloudCfg: { provider: 'jsonbin', apiKey: 'key', binId: 'bin' },
    isAdmin: () => true, applyCloudData: () => false, persistAll: () => { pullPersists++; },
    fetch: async () => ({ ok: true, json: async () => ({ record: { entries: [] } }) }),
    setSyncStatus() {}, appendSyncLog() {}, updateCloudUI() {}, saveCloudConfig() {}, showToast() {},
    applyLogo() {}, populatePartyList() {}, refreshAllSelects() {}, refreshEntryViews() {}, renderSidebarModules() {},
    renderSettingsModules() {}, renderSettingsLoan() {}, renderLoanTermsList() {}, renderLoanPlansTable() {},
    renderLoanFormsList() {}, updateLoanFormBadge() {}, renderGcFormList() {}, renderGcTermsList() {}, aymLog() {}
  };
  vm.createContext(pullSandbox);
  vm.runInContext(pullSource, pullSandbox);
  await assert.rejects(pullSandbox.LedgerFeatures.cloud.syncPullFromCloud(true), /Invalid/, 'a refused JSONBin apply must not be reported as a successful pull');
  assert.strictEqual(pullPersists, 0, 'a refused JSONBin apply must not persist or mark the Party projection as cloud data');
  pullSandbox.applyCloudData = () => true;
  await pullSandbox.LedgerFeatures.cloud.syncPullFromCloud(true);
  assert.strictEqual(pullPersists, 1, 'a normal Admin JSONBin apply must still persist');

  const pushSource = sourceBlock(html, 'LedgerFeatures.cloud.syncPushToCloud = async function () {', 'LedgerFeatures.cloud.syncPullFromCloud = async function (silent) {');
  assert(pushSource, 'the legacy Supabase push must be present');
  let conflictPersists = 0;
  const pushSandbox = {
    LedgerFeatures: { cloud: {} }, cloudCfg: { provider: 'supabase', supabaseUrl: 'https://party.test', supabaseAnonKey: 'key', supabaseOrganizationId: 'org1' },
    isAdmin: () => true, getCloudDataPayload: () => ({ _meta: {} }),
    supabaseUpsert: async () => { throw { syncConflict: true }; },
    supabaseFetchRow: async () => ({ data: { entries: [] } }), applyCloudData: () => false,
    persistAll: () => { conflictPersists++; }, setSyncStatus() {}, appendSyncLog() {}, showToast() {},
    updateCloudUI() {}, saveCloudConfig() {}, refreshEntryViews() {}, window: {}
  };
  vm.createContext(pushSandbox);
  vm.runInContext(pushSource, pushSandbox);
  await assert.rejects(pushSandbox.LedgerFeatures.cloud.syncPushToCloud(), /Cloud apply was refused/, 'a refused conflict apply must stop the legacy push retry');
  assert.strictEqual(conflictPersists, 0, 'a refused conflict apply must not persist the Party projection');
}

async function verifyRetryScheduler(html) {
  const source = sourceBlock(html, '  function nsPushRetrySchedule(){', '  var nsLastBackgroundSyncError');
  assert(source, 'the pending-push retry scheduler must be present');
  const timers = [];
  let pushes = 0;
  const sandbox = {
    console, Promise, navigator: { onLine: true }, portal: false,
    nsPushPending: true, nsPushRetryTimer: null, nsPushRetryCount: 0, NS_RETRY_MS: [5, 10],
    setTimeout: (fn, ms) => { timers.push({ fn, ms, cancelled: false }); return timers.length; },
    clearTimeout: id => { if (timers[id - 1]) timers[id - 1].cancelled = true; },
    nsFullPush: () => { pushes++; return Promise.resolve(false); }
  };
  vm.createContext(sandbox);
  vm.runInContext('function nsPartyPortalOn(){ return globalThis.portal === true; }\n' + source + '\nthis.schedule = () => nsPushRetrySchedule();', sandbox);

  // Login can happen after the timer was armed but before it fires.
  sandbox.schedule();
  const armed = timers[0];
  sandbox.portal = true;
  armed.fn();
  await wait(0);
  assert.strictEqual(pushes, 0, 'a Party transition must stop an already-armed Admin retry');
  assert.strictEqual(timers.length, 1, 'a cancelled retry must not arm another timer');

  // The same guard clears a timer when a caller tries to schedule during Party mode.
  sandbox.portal = false;
  sandbox.schedule();
  const existing = timers[1];
  sandbox.portal = true;
  sandbox.schedule();
  assert.strictEqual(existing.cancelled, true, 'Party mode must clear an older retry timer');
  assert.strictEqual(sandbox.nsPushRetryTimer, null, 'clearing a Party retry must release its handle');

  // Admin behavior is unchanged when no Party portal is active.
  sandbox.portal = false;
  sandbox.nsPushRetryCount = 0;
  sandbox.schedule();
  const adminTimer = timers[2];
  adminTimer.fn();
  await wait(0);
  assert.strictEqual(pushes, 1, 'an Admin retry must still run');
  assert.strictEqual(timers.length, 4, 'a failed Admin push must still schedule its normal retry');
}

async function verifySessionTransaction(html) {
  const source = sourceBlock(html, 'window.AYMSessionTransaction = (function () {', '\n</script>');
  assert(source, 'the shared session transaction must be present');
  class Store {
    constructor(values = {}) { this.data = new Map(Object.entries(values)); this.failRead = false; this.failWrite = null; }
    getItem(key) { if (this.failRead) throw new Error('blocked read'); return this.data.has(key) ? this.data.get(key) : null; }
    setItem(key, value) { if (this.failWrite === key) throw new Error('blocked write'); this.data.set(key, String(value)); }
    removeItem(key) { this.data.delete(key); }
  }
  function harness() {
    const state = {
      S: { session: 'fm_session_v1', entries: 'fm_entries_v20' },
      currentSession: { userId: 'admin1', role: 'admin' }, entries: [{ id: 'admin-entry' }],
      activeFilters: { partyName: 'Admin filter' }
    };
    const local = new Store({
      fm_session_v1: 'admin-session', fm_entries_v20: '["admin-entry"]',
      aym_supabase_ledger_session_v1: 'admin-supabase', aym_login_door_v1: 'admin', fm_push_pending_v1: '1'
    });
    const tab = new Store({ aym_phone_auth_v1: 'old-tab-auth' });
    const window = {
      aymPartyReadOnlyCloud: false, aymSupabaseLedgerAuth: { access_token: 'admin-access' },
      aymSupabaseCloudAuthorized: true, aymGuarantorDirectory: { admin: true },
      aymAccounts: [{ id: 'admin-account' }], aymSectionKinds: [], __aymSessionTransitionBlocked: false
    };
    const sandbox = {
      window, localStorage: local, sessionStorage: tab, console, Promise, Error, Date, JSON, Object, Set, Map,
      LedgerRuntime: {
        read(name, fallback) { return Object.prototype.hasOwnProperty.call(state, name) ? state[name] : fallback; },
        write(name, value) { state[name] = value; return true; }
      }
    };
    vm.createContext(sandbox);
    vm.runInContext(source + '\nthis.api = window.AYMSessionTransaction;', sandbox);
    return { api: sandbox.api, state, local, tab, window };
  }

  const h = harness();
  let privateState = { value: 'before' };
  const tx = h.api.begin({
    code: 'party_session_adoption_failed', rollbackCode: 'party_session_rollback_failed',
    capture: () => ({ value: privateState.value }),
    restore: saved => { privateState = { value: saved.value }; }
  });
  const pending = h.api.run(tx, () => {
    h.api.write(h.tab, 'aym_phone_auth_v1', 'partial-party-auth');
    h.api.remove(h.local, 'fm_session_v1');
    h.api.remove(h.local, 'fm_push_pending_v1');
    h.api.write(h.local, 'aym_login_door_v1', 'party');
    h.state.currentSession = { userId: 'party1', role: 'party' };
    h.state.entries = [{ id: 'party-entry' }];
    h.window.aymPartyReadOnlyCloud = true;
    h.window.aymSupabaseLedgerAuth = null;
    privateState = { value: 'during' };
    throw new Error('injected partial commit');
  });
  await assert.rejects(pending, error => error && error.code === 'party_session_adoption_failed' && !error.rollbackFailed);
  assert.strictEqual(h.state.currentSession.role, 'admin', 'runtime session rollback must restore the Admin role');
  assert.strictEqual(h.state.entries[0].id, 'admin-entry', 'runtime ledger rollback must restore the prior projection');
  assert.strictEqual(h.local.getItem('fm_session_v1'), 'admin-session', 'storage rollback must restore the Admin session');
  assert.strictEqual(h.local.getItem('fm_push_pending_v1'), '1', 'storage rollback must restore pending Admin work');
  assert.strictEqual(h.local.getItem('aym_login_door_v1'), 'admin', 'storage rollback must restore the Admin door');
  assert.strictEqual(h.tab.getItem('aym_phone_auth_v1'), 'old-tab-auth', 'storage rollback must restore tab auth');
  assert.strictEqual(h.window.aymSupabaseLedgerAuth.access_token, 'admin-access', 'rollback must restore in-memory Supabase auth');
  assert.strictEqual(h.window.aymPartyReadOnlyCloud, false, 'rollback must restore the Party flag');
  assert.strictEqual(h.window.__aymSessionTransitionBlocked, false, 'successful rollback must release the transition guard');
  assert.strictEqual(privateState.value, 'before', 'private OTP state must be restored');
  assert.strictEqual(h.api.active(), null, 'successful rollback must release the transaction');
  const stale = h.api.begin();
  h.api.complete(stale);
  let staleWork = false;
  await assert.rejects(h.api.run(stale, () => { staleWork = true; }), error => error && error.code === 'session_transition_in_progress');
  assert.strictEqual(staleWork, false, 'a completed transaction must never execute more commit work');

  const failed = harness();
  const failedTx = failed.api.begin({ code: 'party_session_adoption_failed', rollbackCode: 'party_session_rollback_failed' });
  failed.local.failWrite = 'fm_session_v1';
  const failedPending = failed.api.run(failedTx, () => {
    failed.local.data.set('fm_session_v1', 'partial-session');
    failed.state.currentSession = { userId: 'party1', role: 'party' };
    throw new Error('commit failed before rollback');
  });
  await assert.rejects(failedPending, error => error && error.code === 'party_session_rollback_failed' && error.rollbackFailed === true);
  assert.strictEqual(failed.window.__aymSessionTransitionBlocked, true, 'an uncertain rollback must keep generic providers closed');
  assert.strictEqual(failed.api.active(), failedTx, 'an uncertain rollback must not open another transition');
  assert.throws(() => failed.api.begin(), error => error && error.code === 'session_transition_in_progress');

  const guarded = harness();
  guarded.window.__aymSessionTransitionBlocked = true;
  assert.throws(() => guarded.api.begin(), error => error && error.code === 'session_transition_in_progress');
  assert.strictEqual(guarded.api.active(), null, 'an existing fail-closed guard must not gain a new transaction owner');
  assert.strictEqual(guarded.window.__aymSessionTransitionBlocked, true, 'a refused transition must not clear the existing guard');

  const unreadable = harness();
  unreadable.local.failRead = true;
  assert.throws(() => unreadable.api.begin(), error => error && error.code === 'session_snapshot_failed');
  assert.strictEqual(unreadable.api.active(), null, 'an unreadable snapshot must not start a transition');
  assert.strictEqual(unreadable.window.__aymSessionTransitionBlocked, false, 'a failed snapshot must not alter the prior guard');
}

(async () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(root, 'modules', 'registry.js'), 'utf8') + '</script>');
  verifySavedPortalGuard(html);
  verifyAdminRoleBoundary(html);
  await verifySessionTransaction(html);
  await verifyLoginGenerationGuard(html);
  verifyDataChangeTransitionCallback(html);
  await verifySmsHandoffTransaction(html);
  verifyDirectApplyGuard(html);
  await verifyPartyEntryRestore(html);
  await verifyPartyCloudRestoreCaller();
  await verifySharedPartyRestore(html);
  await verifyLowLevelCloudBoundary(html);
  await verifyLegacySupabaseTransition(html);
  await verifyLegacyApplyCallers(html);
  await verifyLatePushCancelled(html);
  await verifyRetryScheduler(html);
  await runPartyBootScenario(html, false);
  await runPartyBootScenario(html, true, { checkRestoreResult: true });
  await runPartyBootScenario(html, true, { existingSession: { userId: 'local-p1', role: 'party', partyId: 'p1', authProvider: 'supabase-phone', loggedAt: '2026-01-01T00:00:00.000Z', via: 'SMS OTP' } });
  await runPartyBootScenario(html, true, { existingSession: { userId: 'local-p2', role: 'party', partyId: 'p2', authProvider: 'supabase-phone', loggedAt: '2026-01-01T00:00:00.000Z', via: 'SMS OTP' }, expectExistingPartyRefusal: true });
  await runPartyBootScenario(html, true, { existingSession: { userId: 'cloud:org2:main:p1', role: 'party', partyId: 'p1', authProvider: 'supabase-party-cloud', loggedAt: '2026-01-01T00:00:00.000Z', via: 'Email Cloud' }, expectExistingPartyRefusal: true });
  await runPartyBootScenario(html, false, { failDoor: true });
  await runPartyBootScenario(html, false, { preserveAdmin: true });
  await runPartyBootScenario(html, true, { expiredRestore: true });
  await runPartyBootScenario(html, true, { malformedRestore: true });
  await runPartyBootScenario(html, true, { multipleRows: true, failFirstChoice: true });
  await runPartyBootScenario(html, true, { multipleRows: true, cancelChoice: true });
})().catch(error => {
  console.error('FAIL:', error && error.stack || error);
  process.exitCode = 1;
});

async function verifyLoginGenerationGuard(html) {
  const source = sourceBlock(html, '  function loginAs(u, via) {', '  function stepForgot(prefill)');
  assert(source, 'the shared login initializer must be present');
  let currentSession = null, initCalls = 0;
  const frames = [], timers = [];
  const initApp = () => { initCalls++; };
  const sandbox = {
    window: { aymPartyReadOnlyCloud: true }, console, Promise, Date, JSON, Object, String,
    S: { phoneAuth: null },
    SET: (name, value) => { if (name === 'currentSession') currentSession = value; return true; },
    G: (name, fallback) => {
      if (name === 'currentSession') return currentSession;
      if (name === 'initApp') return initApp;
      return fallback;
    },
    call: () => {}, q: () => null, qa: () => [], toast: () => {}, loginText: value => value,
    partyById: () => null, switchView: () => {}, updatePartyDashboard: () => {},
    refreshPartyViews: () => {}, showToast: () => {}, aymLog: () => {},
    document: { body: { classList: { remove() {} } }, getElementById: () => null },
    requestAnimationFrame: callback => { frames.push(callback); return frames.length; },
    setTimeout: callback => { timers.push(callback); return timers.length; }
  };
  vm.createContext(sandbox);
  vm.runInContext(source + '\nthis.loginForTest = loginAs;', sandbox);
  const user = { id: 'cloud:org:main:p1', role: 'party', partyId: 'p1', name: 'Party' };
  const drain = () => {
    while (frames.length) frames.shift()();
    while (timers.length) timers.shift()();
  };
  sandbox.loginForTest(user, 'Email Cloud');
  assert.strictEqual(frames.length, 1, 'Party startup must yield through the animation-frame path');
  currentSession = null;
  sandbox.window.aymPartyReadOnlyCloud = false;
  drain();
  assert.strictEqual(initCalls, 0, 'a rolled-back/logged-out login must not run queued initialization');

  sandbox.window.aymPartyReadOnlyCloud = true;
  sandbox.loginForTest(user, 'Email Cloud');
  drain();
  assert.strictEqual(initCalls, 1, 'the same queued initialization must run for the still-active login control');
}

function verifyDataChangeTransitionCallback(html) {
  /* installMiscHooks moved into modules/aym-dist-fixpack.js (monolith
     extraction slice 17): audit the site/ mirror of the module source
     (this test's root is the site/ build output). */
  const distMod = fs.readFileSync(path.join(root, 'modules', 'aym-dist-fixpack.js'), 'utf8');
  const source = sourceBlock(distMod, '  function installMiscHooks() {', "    wrapWin('aymSetLang'");
  assert(source, 'the distribution data-change listener must be present');
  const timers = [];
  let listener = null, active = null, blocked = false, party = false;
  let migrations = 0, panelRenders = 0, moduleRenders = 0;
  const tx = { name: 'login-transaction' };
  const transaction = { active: () => active };
  const LedgerEvents = { on(name, fn) { if (name === 'data:changed') listener = fn; } };
  const modal = { classList: { contains: () => false } };
  const window = {
    LedgerEvents, AYMSessionTransaction: transaction, __aymSessionTransitionBlocked: false,
    aymPartySyncBlocked: () => party
  };
  const sandbox = {
    window, LedgerEvents, console, document: { getElementById: id => id === 'partyAccountsModal' ? modal : null },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    migrate: () => { migrations++; }, paRender: () => { panelRenders++; },
    getMod: () => ({}), currentModuleId: 'module1', isDistModule: () => true,
    renderDistModule: () => { moduleRenders++; }
  };
  vm.createContext(sandbox);
  vm.runInContext(source + '\n}\nthis.install = installMiscHooks;', sandbox);
  sandbox.install();
  assert.strictEqual(typeof listener, 'function', 'the real data-change listener must register');
  const drain = () => { while (timers.length) timers.shift().fn(); };
  const reset = () => { timers.length = 0; migrations = 0; panelRenders = 0; moduleRenders = 0; };
  const assertCancelled = label => {
    drain();
    assert.strictEqual(migrations, 0, label + ': delayed migration must be cancelled');
    assert.strictEqual(panelRenders, 0, label + ': delayed panel rendering must be cancelled');
    assert.strictEqual(moduleRenders, 0, label + ': delayed module rendering must be cancelled');
    reset();
  };

  active = null; blocked = false; party = false; window.__aymSessionTransitionBlocked = false;
  listener(); drain();
  assert.strictEqual(migrations, 1, 'an ordinary Admin data change must still migrate');
  assert.strictEqual(panelRenders, 1, 'an ordinary Admin data change must still render its open panel');
  assert.strictEqual(moduleRenders, 1, 'an ordinary Admin data change must still render its module');
  reset();

  party = true; listener(); assertCancelled('Party mode'); party = false;

  active = tx; blocked = true; window.__aymSessionTransitionBlocked = true;
  listener();
  active = null; blocked = false; window.__aymSessionTransitionBlocked = false;
  assertCancelled('committed or rolled-back login transaction');

  active = null; window.__aymSessionTransitionBlocked = false;
  listener();
  active = tx; window.__aymSessionTransitionBlocked = true;
  assertCancelled('newer login transaction');

  active = tx; window.__aymSessionTransitionBlocked = true;
  listener(); assertCancelled('still-pending or uncertain transaction');
  active = null; window.__aymSessionTransitionBlocked = false;

  transaction.active = () => { throw new Error('unreadable transaction'); };
  listener(); assertCancelled('unreadable transaction owner');
  console.log('PASS: data-change work cannot outlive its Admin login transaction or run in Party mode');
}

async function verifySmsHandoffTransaction(html) {
  const sources = [
    sourceBlock(html, 'window.AYMSessionTransaction = (function () {', '\n</script>'),
    sourceBlock(html, "  var PHONE_AUTH_KEY = 'aym_phone_auth_v1';", '  function loginLang()'),
    sourceBlock(html, '  function savePhoneAuthSession(asParty) {', '  function signOutPhone()'),
    sourceBlock(html, '  function partyHandoffError(code,message){', '  function commitPartyCloud(row,auth,config,tx)'),
    sourceBlock(html, '  function loginAs(u, via) {', '  function stepForgot(prefill)'),
    sourceBlock(html, '  async function loginWithPhoneCandidate(candidate) {', '  function stepLoginOtp(prefill)'),
    /* Execute the real legacy writers too. Their return values and raw bytes,
       not a test double's idea of persistence, are part of the handoff contract. */
    sourceBlock(html, 'const save = (k, d) => {', 'let entries ='),
    sourceBlock(html, 'LedgerFeatures.identity.recordLogin = function (user) {', 'LedgerFeatures.identity.getLoginRole'),
    sourceBlock(html, 'LedgerFeatures.identity.persistSession = function () {', '// SOURCE: src/features/settings.js'),
    sourceBlock(html, 'LedgerFeatures.storage.persistAll = function () {', '// SOURCE: src/core/compatibility.js'),
    /* Execute the real post-write accounts adapter and persistAll wrapper too. */
    sourceBlock(html, '  function metaMap() {', '  function refreshApp() {'),
    sourceBlock(html, '  /* wrap the base save so EVERY write keeps the unified list in sync */', '  migrate();')
  ];
  sources.forEach((source, index) => assert(source, 'SMS transaction source block ' + index + ' must be present'));

  function harness() {
    class Store {
      constructor(values = {}) { this.data = new Map(Object.entries(values)); this.failSet = null; this.noopSet = null; this.failRemove = null; }
      getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
      setItem(key, value) {
        if (this.failSet === key) throw new Error('injected write refusal: ' + key);
        if (this.noopSet === key) return; // a silent storage failure: save() must be read back by the handoff
        this.data.set(key, String(value));
      }
      removeItem(key) { if (this.failRemove === key) throw new Error('injected removal refusal: ' + key); this.data.delete(key); }
    }
    const storageKeys = {
      entries: 'fm_entries_v20', parties: 'fm_parties_v19', categories: 'fm_categories_v19',
      logo: 'fm_logo_v10', reportCols: 'fm_report_cols_v10', users: 'fm_users_v3',
      session: 'fm_session_v1', messages: 'fm_messages_v1', loginHistory: 'fm_login_history_v1',
      moduleRecords: 'fm_module_records_v1', customModules: 'fm_custom_modules_v2', accounts: 'fm_accounts_v1',
      loanForms: 'fm_loan_forms_v1', loanPlans: 'fm_loan_plans_v1', loanTerms: 'fm_loan_terms_v1',
      guarantorChangeForms: 'fm_guarantor_change_forms_v1', guarantorTerms: 'fm_guarantor_terms_v1',
      loanTombstones: 'fm_loan_tombstones_v1'
    };
    const state = {
      currentSession: null,
      users: [{ id: 'local-p1', role: 'party', partyId: 'p1', username: '9876543210', name: 'Local Party', email: 'old@example.com' }],
      parties: [{ id: 'p1', name: 'Local Party', mobile: '9876543210', email: 'old@example.com' }],
      loginHistory: [], entries: [], messages: [], categories: [{ id: 'category-before', name: 'Before', type: 'income' }],
      logoSettings: { title: 'Before', image: null }, reportColSettings: { date: true },
      moduleRecords: [], customModules: [], loanForms: [], guarantorChangeForms: [], loanTombstones: [],
      LOAN_PLANS: [], LOAN_TERMS: [], GC_TERMS: [],
      activeFilters: { partyName: 'Before filter', categories: new Set(['category-before']), accountType: 'all' }
    };
    const local = new Store({ aym_login_door_v1: null, aym_supabase_ledger_session_v1: null });
    const runtimeKeyNames = {
      entries: 'entries', parties: 'parties', categories: 'categories', logo: 'logoSettings',
      reportCols: 'reportColSettings', users: 'users', messages: 'messages', loginHistory: 'loginHistory',
      moduleRecords: 'moduleRecords', customModules: 'customModules', loanForms: 'loanForms',
      loanPlans: 'LOAN_PLANS', loanTerms: 'LOAN_TERMS', guarantorChangeForms: 'guarantorChangeForms',
      guarantorTerms: 'GC_TERMS', loanTombstones: 'loanTombstones'
    };
    Object.keys(runtimeKeyNames).forEach(name => local.data.set(storageKeys[name], JSON.stringify(state[runtimeKeyNames[name]])));
    local.data.set(storageKeys.session, 'null');
    local.data.set(storageKeys.accounts, JSON.stringify([{ id: 'account-before', name: 'Before account' }]));
    local.data.set('aym_phone_auth_v1', JSON.stringify({ portal: false, access_token: 'legacy-before' }));
    // Map entries cannot represent a missing key with a null value.
    local.data.delete('aym_login_door_v1');local.data.delete('aym_supabase_ledger_session_v1');
    const tab = new Store();
    const behavior = { persistCalls: 0, closeCalls: 0, initCalls: 0, failPersist: false, failSession: false, failRecord: false, flagDuringPersist: null };
    const frames = [], timers = [];
    const window = {
      aymPartyReadOnlyCloud: false, __aymSessionTransitionBlocked: false, aymSupabaseLedgerAuth: null,
      aymSupabaseCloudAuthorized: false, aymAccounts: [{ id: 'account-before', name: 'Before account' }], aymSectionKinds: []
    };
    window.localStorage = local;window.sessionStorage = tab;
    const S = {
      email: 'party@example.com', mobile: '9876543210', phoneAccountCreated: false,
      phoneAuth: { access_token: 'sms-access', refresh_token: 'sms-refresh', expires_in: 3600, user: { id: 'auth-p1' } },
      phoneAuthConfig: { url: 'https://party.test', key: 'key' }
    };
    /* The extracted legacy writers normally close over the app's global storage
       key table. Supply those keys on the OTP state object in this combined VM. */
    Object.assign(S, storageKeys);
    let sandbox;
    function writeRuntime(name, value) { state[name] = value; if (sandbox) sandbox[name] = value; return true; }
    sandbox = {
      window, localStorage: local, sessionStorage: tab, console, Promise, Date, JSON, Object, Array, String, Number, Set, Map, Error,
      S, ...state,
      KEY: storageKeys.accounts, META: ['note', 'color', 'order', 'createdAt', 'updatedAt', 'hidden', 'primarySide', 'groupName'],
      uiDirty: false, lastSig: '', cats: () => sandbox.categories, mods: () => sandbox.customModules,
      LedgerFeatures: { identity: {}, storage: {} },
      LedgerEvents: { emit() {} },
      LedgerRuntime: {
        read(name, fallback) {
          if (name === 'S') return storageKeys;
          if (name === 'initApp') return () => { behavior.initCalls++; };
          return Object.prototype.hasOwnProperty.call(state, name) ? state[name] : fallback;
        },
        write(name, value) { return writeRuntime(name, value); }
      },
      SET(name, value) { return writeRuntime(name, value); },
      G(name, fallback) {
        if (name === 'S') return storageKeys;
        if (name === 'initApp') return () => { behavior.initCalls++; };
        if (name === 'persistSession') return () => sandbox.call('persistSession');
        if (name === 'recordLogin') return user => sandbox.call('recordLogin', user);
        return Object.prototype.hasOwnProperty.call(state, name) ? state[name] : fallback;
      },
      call(name, arg) {
        try {
          if (name === 'persistAll') {
            behavior.persistCalls++;behavior.flagDuringPersist = window.aymPartyReadOnlyCloud;
            if (behavior.failPersist || window.aymPartyReadOnlyCloud) return false;
            /* This is the real base writer plus the real accounts wrapper; any
               reconciliation write/read-back failure follows the production return path. */
            return sandbox.LedgerFeatures.storage.persistAll();
          }
          if (name === 'persistSession') {
            if (behavior.failSession) return false;
            return sandbox.LedgerFeatures.identity.persistSession();
          }
          if (name === 'recordLogin') {
            if (behavior.failRecord) return false;
            return sandbox.LedgerFeatures.identity.recordLogin(arg);
          }
          return undefined;
        } catch (_) { return undefined; }
      },
      q: () => null, qa: () => [], $: () => null, render: () => {}, toast: () => {}, loginText: value => value, err: () => {},
      partyById: id => state.parties.find(party => party.id === id) || null,
      switchView: () => {}, updatePartyDashboard: () => {}, refreshPartyViews: () => {}, showToast: () => {}, aymLog: () => {},
      document: { body: { classList: { remove() {} } }, getElementById: () => null },
      requestAnimationFrame: callback => { frames.push(callback); return frames.length; },
      setTimeout: callback => { timers.push(callback); return timers.length; }, clearInterval: () => {},
      close: () => { behavior.closeCalls++; }
    };
    vm.createContext(sandbox);
    vm.runInContext(sources.join('\n') + '\nthis.smsLogin = loginWithPhoneCandidate;', sandbox);
    const candidate = { user: state.users[0], party: state.parties[0] };
    return { sandbox, state, local, tab, window, behavior, candidate, storageKeys };
  }

  function handoffSnapshot(h) {
    const runtime = Object.assign({}, h.state);
    delete runtime.activeFilters;
    return {
      local: Object.fromEntries(h.local.data), tab: Object.fromEntries(h.tab.data),
      runtime: JSON.stringify(runtime), filterName: h.state.activeFilters.partyName,
      filterCategories: Array.from(h.state.activeFilters.categories), filterAccountType: h.state.activeFilters.accountType,
      accounts: JSON.stringify(h.window.aymAccounts), partyFlag: h.window.aymPartyReadOnlyCloud,
      supabaseAuth: JSON.stringify(h.window.aymSupabaseLedgerAuth), supabaseAuthorized: h.window.aymSupabaseCloudAuthorized
    };
  }
  function assertHandoffRolledBack(h, before, label) {
    const after = handoffSnapshot(h);
    Object.keys(before).forEach(key => assert.deepStrictEqual(after[key], before[key], label + ': ' + key));
    assert.strictEqual(h.behavior.closeCalls, 0, label + ': the OTP panel must stay open');
    assert.strictEqual(h.behavior.initCalls, 0, label + ': a rolled-back login must not initialize the app');
    assert.strictEqual(h.window.__aymSessionTransitionBlocked, false, label + ': a certain rollback releases its own guard');
    assert.strictEqual(h.window.AYMSessionTransaction.active(), null, label + ': a certain rollback releases its transaction');
  }

  const success = harness();
  await success.sandbox.smsLogin(success.candidate);
  assert.strictEqual(success.behavior.persistCalls, 1, 'the SMS candidate must be persisted once');
  assert.strictEqual(success.behavior.flagDuringPersist, false, 'persistAll must run before the Party projection flag is set');
  assert.strictEqual(success.behavior.closeCalls, 1, 'a fully verified SMS session must close the OTP panel');
  assert.strictEqual(success.state.currentSession.userId, 'local-p1', 'the SMS active session must be committed');
  assert.strictEqual(JSON.parse(success.local.getItem('fm_session_v1')).loggedAt, success.state.currentSession.loggedAt, 'the persisted SMS session must match the active login generation');
  assert.strictEqual(JSON.parse(success.tab.getItem('aym_phone_auth_v1')).portal, true, 'the SMS auth must be tab-scoped Party auth');
  assert.strictEqual(success.local.getItem('aym_login_door_v1'), 'party', 'the SMS Party door must be checked and persisted');
  assert.strictEqual(success.state.loginHistory.length, 1, 'the SMS login history must be recorded');
  assert(success.window.aymAccounts.some(account => account.id === 'category-before'), 'the real post-write accounts reconciliation must run');
  assert.strictEqual(success.local.getItem(success.storageKeys.accounts), JSON.stringify(success.window.aymAccounts), 'the real reconciliation must persist its derived accounts');
  assert.strictEqual(success.window.__aymSessionTransitionBlocked, false, 'a successful SMS handoff must release the guard');

  const admin = harness();
  admin.state.currentSession = { userId: 'admin1', role: 'admin', loggedAt: 'before' };
  admin.local.setItem('fm_session_v1', JSON.stringify(admin.state.currentSession));admin.local.setItem('aym_login_door_v1', 'admin');
  await assert.rejects(admin.sandbox.smsLogin(admin.candidate), error => error && error.code === 'party_session_requires_logout');
  assert.strictEqual(admin.state.currentSession.userId, 'admin1', 'SMS Party login must preserve an active Admin session');
  assert.strictEqual(admin.local.getItem('aym_login_door_v1'), 'admin', 'SMS refusal must preserve the Admin door');
  assert.strictEqual(admin.behavior.persistCalls, 0, 'SMS refusal must happen before candidate persistence');
  assert.strictEqual(admin.behavior.closeCalls, 0, 'SMS refusal must leave the OTP panel open');

  const persistFailure = harness();persistFailure.local.failSet = persistFailure.storageKeys.users;
  const persistBefore = handoffSnapshot(persistFailure);
  const originalUsers = persistFailure.local.getItem('fm_users_v3');
  await assert.rejects(persistFailure.sandbox.smsLogin(persistFailure.candidate), error => error && error.code === 'party_session_commit_failed' && !error.rollbackFailed);
  assert.strictEqual(persistFailure.local.getItem('fm_users_v3'), originalUsers, 'a persistAll failure must restore the prior ledger bytes');
  assert.strictEqual(persistFailure.state.users[0].email, 'old@example.com', 'a persistAll failure must restore the prior runtime identity');
  assert.strictEqual(persistFailure.tab.getItem('aym_phone_auth_v1'), null, 'a persistAll failure must not write Party auth');
  assertHandoffRolledBack(persistFailure, persistBefore, 'real persistAll write refusal');

  const authFailure = harness();authFailure.tab.failSet = 'aym_phone_auth_v1';
  const authBefore = handoffSnapshot(authFailure);
  await assert.rejects(authFailure.sandbox.smsLogin(authFailure.candidate), error => error && error.code === 'party_session_storage_failed' && !error.rollbackFailed);
  assert.strictEqual(authFailure.local.getItem('aym_login_door_v1'), null, 'an auth write refusal must roll back the already-written Party door');
  assert.strictEqual(authFailure.state.currentSession, null, 'an auth write refusal must not expose an active session');
  assert.strictEqual(authFailure.window.aymPartyReadOnlyCloud, false, 'an auth write refusal must restore the prior Party flag');
  assertHandoffRolledBack(authFailure, authBefore, 'Party auth write refusal');

  const lateFailure = harness();lateFailure.behavior.failSession = true;
  const lateBefore = handoffSnapshot(lateFailure);
  await assert.rejects(lateFailure.sandbox.smsLogin(lateFailure.candidate), error => error && error.code === 'party_session_commit_failed' && !error.rollbackFailed);
  assert.strictEqual(lateFailure.state.currentSession, null, 'a late persisted-session failure must roll back the active runtime session');
  assert.strictEqual(lateFailure.state.loginHistory.length, 0, 'a late failure must roll back in-memory login history');
  assert.strictEqual(lateFailure.local.getItem('fm_login_history_v1'), '[]', 'a late failure must roll back persisted login history');
  assert.strictEqual(lateFailure.local.getItem('fm_session_v1'), 'null', 'a late failure must restore the exact prior session bytes');
  assert.strictEqual(lateFailure.tab.getItem('aym_phone_auth_v1'), null, 'a late failure must remove the new Party auth');
  assert.strictEqual(lateFailure.local.getItem('aym_login_door_v1'), null, 'a late failure must remove the new Party door');
  assertHandoffRolledBack(lateFailure, lateBefore, 'late persisted-session failure');

  const recordFailure = harness();
  recordFailure.local.failSet = recordFailure.storageKeys.loginHistory;
  const recordBefore = handoffSnapshot(recordFailure);
  await assert.rejects(recordFailure.sandbox.smsLogin(recordFailure.candidate), error => error && error.code === 'party_session_commit_failed' && !error.rollbackFailed);
  assertHandoffRolledBack(recordFailure, recordBefore, 'real login-history refusal after reconciliation');

  const reconcileFailure = harness();
  reconcileFailure.local.failSet = reconcileFailure.storageKeys.accounts;
  const reconcileBefore = handoffSnapshot(reconcileFailure);
  await assert.rejects(reconcileFailure.sandbox.smsLogin(reconcileFailure.candidate), error => error && error.code === 'party_session_commit_failed' && !error.rollbackFailed);
  assert.strictEqual(reconcileFailure.behavior.persistCalls, 1, 'the base write and its real reconciliation wrapper must both run');
  assert.strictEqual(reconcileFailure.tab.getItem('aym_phone_auth_v1'), null, 'a reconciliation write refusal must not commit Party auth');
  assertHandoffRolledBack(reconcileFailure, reconcileBefore, 'real post-write reconciliation refusal');

  const reconcileNoop = harness();
  reconcileNoop.local.noopSet = reconcileNoop.storageKeys.accounts;
  const reconcileNoopBefore = handoffSnapshot(reconcileNoop);
  await assert.rejects(reconcileNoop.sandbox.smsLogin(reconcileNoop.candidate), error => error && error.code === 'party_session_commit_failed' && !error.rollbackFailed);
  assert.strictEqual(reconcileNoop.tab.getItem('aym_phone_auth_v1'), null, 'a silent reconciliation write refusal must not commit Party auth');
  assertHandoffRolledBack(reconcileNoop, reconcileNoopBefore, 'silent real post-write reconciliation refusal');

  const historyNoop = harness();historyNoop.local.noopSet = historyNoop.storageKeys.loginHistory;
  const historyNoopBefore = handoffSnapshot(historyNoop);
  await assert.rejects(historyNoop.sandbox.smsLogin(historyNoop.candidate), error => error && error.code === 'party_session_commit_failed' && !error.rollbackFailed);
  assertHandoffRolledBack(historyNoop, historyNoopBefore, 'silent login-history write refusal');

  const sessionNoop = harness();sessionNoop.local.noopSet = sessionNoop.storageKeys.session;
  const sessionNoopBefore = handoffSnapshot(sessionNoop);
  await assert.rejects(sessionNoop.sandbox.smsLogin(sessionNoop.candidate), error => error && error.code === 'party_session_commit_failed' && !error.rollbackFailed);
  assertHandoffRolledBack(sessionNoop, sessionNoopBefore, 'silent persisted-session write refusal');

  const identityNoop = harness();identityNoop.local.noopSet = identityNoop.storageKeys.users;
  const identityNoopBefore = handoffSnapshot(identityNoop);
  await assert.rejects(identityNoop.sandbox.smsLogin(identityNoop.candidate), error => error && error.code === 'party_session_commit_failed' && !error.rollbackFailed);
  assertHandoffRolledBack(identityNoop, identityNoopBefore, 'silent Party identity write refusal');
  console.log('PASS: real SMS writers commit read-backs and roll back storage, history, filters, and reconciliation on failure');
}

async function runPartyBootScenario(html, restoreSavedParty, options = {}) {
  const requests = [];
  const pageErrors = [];
  let releaseFirstAdminPull = null;
  let firstAdminPullStarted = false;
  let loginCompletedAt = 0;
  let savedPartyAuthReleased = false;
  let expectedSavedRaw = null;
  let expectedExistingSessionRaw = null;
  let releaseSavedPartyAuth = null;
  const savedPartyAuthGate = new Promise(resolve => { releaseSavedPartyAuth = resolve; });
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => {
    if (!/getContext|matchMedia|Not implemented/.test(String(error.message))) pageErrors.push(error.message);
  });
  virtualConsole.on('error', (...args) => pageErrors.push(args.join(' ')));

  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    resources: LocalResourceLoader(root),
    pretendToBeVisual: true,
    virtualConsole,
    url: 'https://example.invalid/aym.modasa/index.html',
    beforeParse(window) {
      window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      window.scrollTo = () => {};
      if (options.failDoor || options.failFirstChoice) {
        const originalSet = window.Storage.prototype.setItem;
        window.Storage.prototype.setItem = function (key, value) {
          if (window.__failNextDoorWrite && this === window.localStorage && key === 'aym_login_door_v1') {
            window.__failNextDoorWrite = false; // allow the rollback write to succeed
            throw new window.DOMException('injected door failure', 'QuotaExceededError');
          }
          return originalSet.call(this, key, value);
        };
      }
      window.localStorage.setItem('fm_cloud_config_v1', JSON.stringify({
        provider: 'jsonbin', apiKey: 'test-master', binId: 'test-bin', autoSync: true, realtime: false
      }));
      window.localStorage.setItem('aym_supabase_primary_v1281', '1');
      if (restoreSavedParty) {
        window.localStorage.setItem('aym_login_door_v1', 'party');
        expectedSavedRaw = options.malformedRestore ? '{broken json' : JSON.stringify({
          portal: true, access_token: 'access', refresh_token: 'refresh',
          expires_at: options.expiredRestore ? Date.now() - 3600000 : Date.now() + 3600000,
          user_id: authUser.id, email: authUser.email,
          supabaseUrl: 'https://party.test', publishableKey: 'test-key'
        });
        window.sessionStorage.setItem('aym_phone_auth_v1', expectedSavedRaw);
      }
      if (options.existingSession) {
        expectedExistingSessionRaw = JSON.stringify(options.existingSession);
        window.localStorage.setItem('fm_session_v1', expectedExistingSessionRaw);
        window.localStorage.setItem('fm_users_v3', JSON.stringify(options.existingUsers || [{ id: options.existingSession.userId, role: 'party', partyId: options.existingSession.partyId, name: 'Existing Party' }]));
        window.localStorage.setItem('fm_parties_v19', JSON.stringify(options.existingParties || [{ id: options.existingSession.partyId, name: 'Existing Party', mobile: '9876543210', email: 'party@example.com' }]));
        window.localStorage.setItem('fm_entries_v20', JSON.stringify(options.existingEntries || [{ id: 'local-entry', partyId: options.existingSession.partyId, type: 'income', amount: 50, date: '2026-01-01' }]));
      }
      window.fetch = async (input, init = {}) => {
        const url = String(input && input.url || input);
        const method = String(init.method || input && input.method || 'GET').toUpperCase();
        requests.push({ url, method, at: Date.now() });
        if (url.includes('licensing-config.json')) return response({ supabaseUrl: 'https://party.test', publishableKey: 'test-key' });
        if (url.includes('api.jsonbin.io/v3/b/test-bin')) {
          if (restoreSavedParty) {
            pageErrors.push('saved Party auth allowed a generic cloud request: ' + method + ' ' + url);
            return response({}, 403);
          }
          if (window.aymPartyReadOnlyCloud === true) {
            pageErrors.push('a generic cloud request ran with the Party projection active: ' + method + ' ' + url);
            return response({}, 403);
          }
          if (method === 'PUT') return response({ ok: true });
          if (!firstAdminPullStarted) {
            firstAdminPullStarted = true;
            return new Promise(resolve => { releaseFirstAdminPull = () => resolve(response({ record: adminRecord })); });
          }
          return response({ record: adminRecord });
        }
        if (url.includes('/functions/v1/party-password-auth')) return response({
          session: { access_token: 'access', refresh_token: 'refresh', expires_in: 3600 },
          user: authUser,
          party: { organization_id: 'org1', party_ref: 'p1', mobile: '9876543210', email: 'party@example.com' }
        });
        if (url.includes('/rest/v1/rpc/aym_my_party_data')) return response(options.multipleRows ? [partyRow, secondPartyRow] : [partyRow]);
        /* Keep restoration pending across the normal 250 ms boot-pull timer.
           Saved auth must isolate that boot pull even before the Party flag is set. */
        if (restoreSavedParty && url.includes('/auth/v1/user') && !savedPartyAuthReleased) await savedPartyAuthGate;
        if (url.includes('/auth/v1/user')) return response(authUser);
        if (url.includes('/rest/v1/rpc/aym_my_party_sync_state')) return response({});
        /* PostgREST returns the scalar reset epoch as JSON, not an empty
           object. An object here coerces to "[object Object]" and incorrectly
           triggers the Party global-reset logout in this boot harness. */
        if (url.includes('/rest/v1/rpc/aym_read_ledger_reset_epoch')) return response(null);
        if (url.includes('/auth/v1/token')) {
          if (options.expiredRestore) return response({ error: 'invalid_grant', message: 'refresh token expired' }, 400);
          return response({ access_token: 'access2', refresh_token: 'refresh2', expires_in: 3600, user: authUser });
        }
        if (url.includes('sync-config.json')) return response({}, 404);
        return response({});
      };
      window.addEventListener('error', event => pageErrors.push(String(event.error && event.error.stack || event.message)));
      window.addEventListener('unhandledrejection', event => pageErrors.push(String(event.reason && event.reason.stack || event.reason)));
    }
  });

  try {
    const window = dom.window;
    const document = window.document;
    await waitFor(() => window.AYMPartyPasswordLogin && window.AYMPO && window.LedgerRuntime, 'Party login APIs');
    if (options.preserveAdmin) {
      const adminSession = { userId: 'admin1', username: '9999999999', name: 'Admin', role: 'admin', partyId: undefined };
      const adminUser = { id: 'admin1', role: 'admin', username: '9999999999', name: 'Admin' };
      window.LedgerRuntime.write('users', [adminUser]);
      window.LedgerRuntime.write('currentSession', adminSession);
      window.localStorage.setItem('fm_session_v1', JSON.stringify(adminSession));
      window.localStorage.setItem('aym_login_door_v1', 'admin');
      window.localStorage.setItem('aym_supabase_ledger_session_v1', JSON.stringify({ access_token: 'admin-access', refresh_token: 'admin-refresh' }));
      window.aymSupabaseLedgerAuth = { access_token: 'admin-access', refresh_token: 'admin-refresh' };
      window.aymPartyReadOnlyCloud = false;
      const stalePartyAuth = JSON.stringify({ portal: true, access_token: 'stale-party-access', refresh_token: 'stale-party-refresh' });
      window.sessionStorage.setItem('aym_phone_auth_v1', stalePartyAuth);
      assert.strictEqual(window.isAdmin(), true, 'stale Party auth must not disable an explicit Admin session');
      assert.strictEqual(window.aymPartySyncBlocked(), false, 'the explicit Admin door must keep Admin providers available');
      const auth = { access_token: 'new-party-access', refresh_token: 'new-party-refresh', expires_in: 3600, user: authUser };
      await assert.rejects(
        window.AYMPO.adoptPartyRow(partyRow, auth, { url: 'https://party.test', key: 'test-key' }),
        error => error && error.code === 'party_session_requires_logout'
      );
      assert.strictEqual(window.LedgerRuntime.read('currentSession', null).userId, 'admin1', 'Party adoption must not replace a valid Admin session');
      assert.strictEqual(window.LedgerRuntime.read('users', [])[0].id, 'admin1', 'Party adoption must not replace Admin users on refusal');
      assert.strictEqual(window.localStorage.getItem('fm_session_v1'), JSON.stringify(adminSession), 'the persisted Admin session must survive refusal');
      assert.strictEqual(window.localStorage.getItem('aym_login_door_v1'), 'admin', 'the Admin door must survive refusal');
      assert.strictEqual(window.sessionStorage.getItem('aym_phone_auth_v1'), stalePartyAuth, 'a refused Party adoption must not replace the prior auth bytes');
      assert.strictEqual(window.aymSupabaseLedgerAuth.access_token, 'admin-access', 'the in-memory Admin auth must survive refusal');
      assert.strictEqual(window.aymPartyReadOnlyCloud, false, 'rollback must restore the Admin Party flag');
      assert.strictEqual(window.isAdmin(), true, 'the preserved Admin role must be usable after rollback');
      assert.strictEqual(window.aymPartySyncBlocked(), false, 'rollback must not leave the Admin providers blocked by stale auth');
      assert.strictEqual(await window.AYMPO.restorePartyCloud(), false, 'the public restore contract must fulfill false behind an Admin door');
      assert.strictEqual(window.LedgerRuntime.read('currentSession', null).userId, 'admin1', 'a false Admin-door restore must preserve the Admin session');
      console.log('PASS: Party adoption refuses to replace a valid Admin session and preserves its runtime/storage state');
      return;
    }
    if (options.failDoor) {
      const previousAuth = JSON.stringify({ portal: false, access_token: 'previous-admin-access', refresh_token: 'previous-admin-refresh' });
      const previousLedger = JSON.stringify({ userId: 'previous-admin', role: 'admin' });
      const previousSupabase = JSON.stringify({ access_token: 'previous-supabase-access', refresh_token: 'previous-supabase-refresh' });
      window.sessionStorage.setItem('aym_phone_auth_v1', previousAuth);
      window.localStorage.setItem('fm_session_v1', previousLedger);
      window.localStorage.setItem('aym_supabase_ledger_session_v1', previousSupabase);
      window.localStorage.setItem('aym_login_door_v1', 'admin');
      window.aymSupabaseLedgerAuth = { access_token: 'previous-supabase-access', refresh_token: 'previous-supabase-refresh' };
      window.aymSupabaseCloudAuthorized = true;
      const previousPartyFlag = window.aymPartyReadOnlyCloud;
      window.__failNextDoorWrite = true;
      document.getElementById('loginUsername').value = '9876543210';
      document.getElementById('loginPassword').value = 'password123';
      document.getElementById('loginSubmitBtn').click();
      await waitFor(() => document.getElementById('loginError').textContent.length > 0 && !document.getElementById('loginSubmitBtn').disabled, 'the injected adoption failure');
      assert.strictEqual(window.sessionStorage.getItem('aym_phone_auth_v1'), previousAuth, 'a partial real commit must restore the prior tab auth byte-for-byte');
      assert.strictEqual(window.localStorage.getItem('fm_session_v1'), previousLedger, 'a partial real commit must restore the prior ledger session');
      assert.strictEqual(window.localStorage.getItem('aym_supabase_ledger_session_v1'), previousSupabase, 'a partial real commit must restore the prior Supabase session');
      assert.strictEqual(window.localStorage.getItem('aym_login_door_v1'), 'admin', 'a partial real commit must restore the prior door');
      assert.strictEqual(window.aymSupabaseLedgerAuth.access_token, 'previous-supabase-access', 'rollback must restore in-memory Supabase auth');
      assert.strictEqual(window.aymSupabaseCloudAuthorized, true, 'rollback must restore the Supabase authorization flag');
      assert.strictEqual(window.aymPartyReadOnlyCloud, previousPartyFlag, 'rollback must restore the exact prior Party flag');
      assert.strictEqual(window.LedgerRuntime.read('currentSession', null), null, 'rollback must restore the prior active session');
      assert.deepStrictEqual(pageErrors, [], 'a handled adoption failure must not produce an unhandled page error');
      console.log('PASS: real partial Party adoption rolls back persisted and in-memory session state');
      return;
    }
    if (options.expiredRestore || options.malformedRestore) {
      await wait(1400);
      assert.strictEqual(await window.AYMPO.restorePartyCloud(), false, 'the public restore contract must fulfill false for invalid saved auth');
      assert.strictEqual(window.LedgerRuntime.read('currentSession', null), null, 'an invalid saved Party session must not open a dashboard');
      assert.strictEqual(window.sessionStorage.getItem('aym_phone_auth_v1'), expectedSavedRaw, 'a failed restore must not silently rewrite or delete the prior auth evidence');
      assert.strictEqual(window.localStorage.getItem('aym_login_door_v1'), 'party', 'a failed Party restore must retain the fail-closed Party door');
      assert.strictEqual(JSON.parse(window.localStorage.getItem('fm_session_v1') || 'null'), null, 'a failed Party restore must not create an Admin session');
      assert(document.getElementById('app').classList.contains('is-hidden'), 'a failed restore must not expose the app shell');
      assert(document.getElementById('loginOverlay') && !document.getElementById('loginOverlay').classList.contains('is-hidden'), 'the login dialog must remain usable after a failed restore');
      const generic = requests.filter(request => request.url.includes('api.jsonbin.io'));
      assert.deepStrictEqual(generic, [], 'expired/malformed Party auth must not fall through to generic Admin reads');
      assert.deepStrictEqual(pageErrors, [], 'a handled expired/malformed restore must not produce an unhandled page error');
      console.log(options.expiredRestore
        ? 'PASS: expired Party refresh fails closed without generic Admin restoration'
        : 'PASS: malformed Party storage fails closed without generic Admin restoration');
      return;
    }
    if (!restoreSavedParty) {
      await waitFor(() => firstAdminPullStarted && releaseFirstAdminPull, 'the pre-login Admin pull');
      document.getElementById('loginUsername').value = '9876543210';
      document.getElementById('loginPassword').value = 'password123';
      // Exercise the actual delegated main-card action, not AYMPartyPasswordLogin.login directly.
      document.getElementById('loginSubmitBtn').click();
    } else {
      // Exercise the bfcache/Party-entry branch while restoration is pending.
      // It must not fall back to nsFullPull; AYMPO.restorePartyCloud owns the
      // authenticated, scoped read and is already in flight here.
      const pageShow = new window.Event('pageshow');
      Object.defineProperty(pageShow, 'persisted', { value: true });
      window.dispatchEvent(pageShow);
      await wait(900);
      savedPartyAuthReleased = true;
      releaseSavedPartyAuth();
    }
    if (options.multipleRows) {
      try { await waitFor(() => document.querySelector('[data-cloud-party="1"]'), 'the multi-ledger chooser'); }
      catch (error) {
        console.error('Chooser diagnostics:', JSON.stringify({ requests, pageErrors, text: document.body.textContent.replace(/\s+/g, ' ').slice(-1200), session: window.LedgerRuntime.read('currentSession', null), transition: window.__aymSessionTransitionBlocked, active: !!window.AYMSessionTransaction.active() }));
        throw error;
      }
      assert.strictEqual(window.LedgerRuntime.read('currentSession', null), null, 'choosing a ledger must not expose a session early');
      assert.strictEqual(window.__aymSessionTransitionBlocked, true, 'the generic providers must stay closed while the chooser is pending');
      const second = document.querySelector('[data-cloud-party="1"]');
      if (options.cancelChoice) {
        document.getElementById('aympoClose').click();
        await waitFor(() => !window.AYMSessionTransaction.active(), 'chooser cancellation to roll back');
        assert.strictEqual(window.LedgerRuntime.read('currentSession', null), null, 'cancelling the chooser must not create a session');
        assert.strictEqual(window.sessionStorage.getItem('aym_phone_auth_v1'), expectedSavedRaw, 'cancelling the chooser must restore the original auth bytes');
        assert.strictEqual(window.localStorage.getItem('aym_login_door_v1'), 'party', 'cancelling the chooser must restore the prior door');
        assert.notStrictEqual(window.__aymSessionTransitionBlocked, true, 'cancelling the chooser must release its own transition guard');
        assert(!document.getElementById('aympoOverlay').classList.contains('on'), 'cancelling must dismiss the chooser');
        assert.deepStrictEqual(requests.filter(request => request.url.includes('api.jsonbin.io')), [], 'a cancelled Party chooser must not fall through to Admin traffic');
        assert.deepStrictEqual(pageErrors, [], 'chooser cancellation must be handled without a page error');
        console.log('PASS: closing the multi-ledger chooser cancels and rolls back its pending transaction');
        return;
      }
      if (options.failFirstChoice) {
        window.__failNextDoorWrite = true;
        second.click();
        await waitFor(() => !second.disabled && document.getElementById('aympoErr') && document.getElementById('aympoErr').textContent.length > 0, 'the refused ledger selection');
        assert.strictEqual(window.sessionStorage.getItem('aym_phone_auth_v1'), expectedSavedRaw, 'a refused selection must restore the original auth bytes before retry');
        assert.strictEqual(window.LedgerRuntime.read('currentSession', null), null, 'a refused selection must restore the prior runtime session');
        assert.strictEqual(window.localStorage.getItem('aym_login_door_v1'), 'party', 'a refused selection must restore the prior door');
        assert(window.AYMSessionTransaction.active(), 'a retryable selection failure must keep its own transaction pending');
        assert.strictEqual(window.__aymSessionTransitionBlocked, true, 'a retryable selection failure must not reopen generic providers');
      }
      second.click();
      await waitFor(() => {
        const session = window.LedgerRuntime.read('currentSession', null);
        return session && session.role === 'party' && session.partyId === 'p2';
      }, 'the retried second ledger selection');
      await wait(400);
      assert.strictEqual(window.AYMSessionTransaction.active(), null, 'the successful retry must release its transaction');
      assert.strictEqual(window.__aymSessionTransitionBlocked, false, 'the successful retry must release the transition guard');
      assert.deepStrictEqual(Array.from(window.LedgerRuntime.read('entries', []), entry => entry.id), ['e2'], 'the retried selection must expose only the chosen Party projection');
      assert.strictEqual(window.LedgerRuntime.read('users', [])[0].id, 'cloud:org1:main:p2', 'the retried selection must commit the chosen Party identity');
      assert(!document.getElementById('aympoOverlay').classList.contains('on'), 'the successful retry must dismiss the chooser');
      assert.deepStrictEqual(requests.filter(request => request.url.includes('api.jsonbin.io')), [], 'the chooser and retry must not fall through to generic Admin traffic');
      assert.deepStrictEqual(pageErrors, [], 'a handled selection failure and retry must not produce a page error');
      console.log('PASS: multi-ledger selection rolls back a partial failure and retries without losing isolation');
      return;
    }
    if (options.expectExistingPartyRefusal) {
      await waitFor(() => requests.some(request => request.url.includes('/rest/v1/rpc/aym_my_party_data')) && !window.AYMSessionTransaction.active() && !window.__aymPartyCloudRestorePromise && window.__aymSessionTransitionBlocked !== true, 'the existing-Party refusal to finish');
      const current = window.LedgerRuntime.read('currentSession', null);
      assert.deepStrictEqual(JSON.parse(JSON.stringify(current)), options.existingSession, 'a refused restore must preserve the complete prior runtime session');
      assert.strictEqual(window.localStorage.getItem('fm_session_v1'), expectedExistingSessionRaw, 'a refused restore must preserve the prior persisted session bytes');
      assert.strictEqual(window.sessionStorage.getItem('aym_phone_auth_v1'), expectedSavedRaw, 'a refused restore must preserve the prior auth bytes');
      assert.strictEqual(window.LedgerRuntime.read('users', [])[0].id, options.existingSession.userId, 'a refused restore must not replace the prior Party user');
      assert.deepStrictEqual(Array.from(window.LedgerRuntime.read('entries', []), entry => entry.id), ['local-entry'], 'a refused restore must not apply the other Party projection');
      assert.strictEqual(window.localStorage.getItem('aym_login_door_v1'), 'party', 'a refused Party restore must retain its fail-closed door');
      assert.deepStrictEqual(requests.filter(request => request.url.includes('api.jsonbin.io')), [], 'an existing-Party refusal must not fall through to generic Admin traffic');
      assert.deepStrictEqual(pageErrors, [], 'a handled existing-Party refusal must not produce a page error');
      console.log('PASS: restore preserves a different existing Party identity (' + options.existingSession.userId + ') without applying the returned row');
      return;
    }
    await waitFor(() => {
      const session = window.LedgerRuntime.read('currentSession', null);
      return session && session.role === 'party' && session.partyId === 'p1';
    }, restoreSavedParty ? 'the saved Party session restoration' : 'the Party session from the main-card click');
    loginCompletedAt = Date.now();

    const dashboard = document.getElementById('viewPartyDashboard');
    assert(dashboard.classList.contains('active'), 'the Party dashboard must be active immediately after login');
    assert(!document.getElementById('app').classList.contains('is-hidden'), 'the app shell must be visible');
    assert(document.getElementById('loginOverlay').classList.contains('is-hidden'), 'the login overlay must be dismissed');

    // Finish the Admin request that was already in flight when Party login began.
    if (releaseFirstAdminPull) releaseFirstAdminPull();
    await wait(1800);

    const entries = window.LedgerRuntime.read('entries', []);
    const users = window.LedgerRuntime.read('users', []);
    const parties = window.LedgerRuntime.read('parties', []);
    assert.deepStrictEqual(Array.from(entries, entry => entry.id), ['e1'], 'an old Admin pull must not replace the Party entries');
    assert.deepStrictEqual(Array.from(users, user => user.id), ['cloud:org1:main:p1'], 'an old Admin pull must not replace the Party identity');
    assert(!parties.some(party => party.id === 'other'), 'another Party must not be merged into this member portal');
    assert(dashboard.classList.contains('active'), 'delayed sync must not navigate away from the Party dashboard');
    assert.notStrictEqual(window.getComputedStyle(dashboard).display, 'none', 'the Party dashboard must remain visible');

    if (restoreSavedParty) {
      const allGenericRequests = requests.filter(request => request.url.includes('api.jsonbin.io'));
      assert.deepStrictEqual(allGenericRequests, [], 'saved Party auth must block generic cloud traffic from the first boot task');
    }
    const genericWrites = requests.filter(request => request.at >= loginCompletedAt && request.url.includes('api.jsonbin.io') && request.method !== 'GET');
    assert.deepStrictEqual(genericWrites, [], 'a read-only Party portal must never push to the shared Admin ledger');
    const newGenericReads = requests.filter(request => request.at >= loginCompletedAt && request.url.includes('api.jsonbin.io') && request.method === 'GET');
    assert.deepStrictEqual(newGenericReads, [], 'Party startup must not start more generic Admin-ledger pulls');
    assert.deepStrictEqual(pageErrors, [], 'Party login must not produce a page error');
    if (options.checkRestoreResult) {
      assert.strictEqual(await window.AYMPO.restorePartyCloud(), true, 'the public restore contract must fulfill true after a committed scoped refresh');
      await wait(400);
      assert.strictEqual(window.LedgerRuntime.read('currentSession', null).partyId, 'p1', 'a truthy restore must retain the same Party identity');
      assert.deepStrictEqual(Array.from(window.LedgerRuntime.read('entries', []), entry => entry.id), ['e1'], 'a truthy refresh must retain only the scoped projection');
      assert.deepStrictEqual(pageErrors, [], 'a truthy restore must not produce a page error');
    }

    console.log(restoreSavedParty
      ? 'PASS: saved Party restoration keeps its scoped data and blocks generic cloud traffic from boot'
      : 'PASS: main-card Party login keeps the scoped dashboard and blocks late Admin pulls/pushes');
    if (options.existingSession) console.log('PASS: the same local Party upgraded to its scoped cloud identity without merging another ledger');
  } finally {
    savedPartyAuthReleased = true;
    if (releaseSavedPartyAuth) releaseSavedPartyAuth();
    if (releaseFirstAdminPull) releaseFirstAdminPull();
    dom.window.close();
  }
}
