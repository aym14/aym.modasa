#!/usr/bin/env node
'use strict';

/* Execute the real Party auth/token/reset/sync functions with controlled I/O.
 * A continuation that began for login A must not write credentials, reset local
 * state, apply rows, emit status, or unlock work belonging to login B. */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'party-cloud.js'), 'utf8');
const start = source.indexOf("  var PARTY_AUTH_KEY='aym_phone_auth_v1';");
const end = source.indexOf('  /* ---- Party wake-up signal', start);
assert.ok(start >= 0 && end > start, 'the real Party token/reset/sync block must stay extractable');
const block = source.slice(start, end) + `
;globalThis.partyTest = {
  partyToken: partyToken,
  syncLive: syncLive,
  checkPartyGlobalReset: checkPartyGlobalReset,
  partySyncIdentity: partySyncIdentity,
  state: partySyncState,
  get cache() { return verifiedCache; },
  installDoubles: function (d) {
    if (d.token) partyToken = function () { return d.token.apply(null, arguments); };
    if (d.reset) checkPartyGlobalReset = function () { return d.reset.apply(null, arguments); };
    if (d.meta) fetchPartySyncState = function () { return d.meta.apply(null, arguments); };
    if (d.rows) rows = function () { return d.rows.apply(null, arguments); };
  }
};`;

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
class Store {
  constructor(entries = {}) { this.data = new Map(Object.entries(entries)); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
function reply(data, ok = true) {
  return { ok, status: ok ? 200 : 401, json: async () => data };
}
async function until(predicate, label) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  throw new Error('Timed out waiting for ' + label);
}
function identity(label, org = ORG_A, syncKey = 'main', partyRef = 'p1', loggedAt = 'login-' + label) {
  const authUserId = 'auth-' + label;
  return {
    session: {
      role: 'party', userId: 'cloud:' + org + ':' + syncKey + ':' + partyRef,
      partyId: partyRef, loggedAt, authUserId
    },
    auth: {
      portal: true, user_id: authUserId, email: label.toLowerCase() + '@example.com', phone: '',
      access_token: 'access-' + label, refresh_token: 'refresh-' + label,
      expires_at: Date.now() + 3600000, supabaseUrl: 'https://party.test', publishableKey: 'key'
    }
  };
}
function stateFor(id) {
  return {
    cfg: { url: id.auth.supabaseUrl, key: id.auth.publishableKey },
    auth: { access_token: id.auth.access_token, refresh_token: id.auth.refresh_token },
    user: { id: id.auth.user_id }, saved: Object.assign({}, id.auth)
  };
}
function stateForSession(session) {
  return {
    cfg: { url: 'https://party.test', key: 'key' },
    auth: { access_token: 'token-' + session.authUserId, refresh_token: 'refresh-' + session.authUserId },
    user: { id: session.authUserId }, saved: {}
  };
}
function rowFor(session, updatedAt = 'same') {
  const parts = String(session.userId || '').split(':');
  return {
    organization_id: parts[1], sync_key: parts.slice(2, -1).join(':'),
    party_ref: parts[parts.length - 1], updated_at: updatedAt, data: { parties: [] }
  };
}

function harness(id) {
  const tab = new Store({ aym_phone_auth_v1: JSON.stringify(id.auth) });
  const local = new Store();
  const sb = {
    console, Promise, Date, JSON, Math, String, Number,
    setTimeout, clearTimeout,
    localStorage: local, sessionStorage: tab,
    currentSession: id.session,
    aymPartyReadOnlyCloud: true,
    __aymSessionTransitionBlocked: false,
    location: { reload: () => { sb.calls.reloads++; } },
    document: { dispatchEvent: () => { sb.calls.statusEvents++; } },
    CustomEvent: function (type) { this.type = type; },
    showToast: () => { sb.calls.toasts++; },
    partyPushKnock: () => { sb.calls.knocks++; },
    AYMPO: {
      applyPartyLiveRow: row => { sb.calls.applied.push(row); return true; },
      clearAfterGlobalReset: () => { sb.calls.clears++; }
    },
    calls: { tokenFetches: 0, userFetches: 0, resets: 0, metas: 0, rows: 0, applied: [], clears: 0, reloads: 0, toasts: 0, knocks: 0, statusEvents: 0 },
    fetchImpl: () => Promise.reject(new Error('unexpected fetch')),
    rowsImpl: () => Promise.resolve([])
  };
  sb.window = sb;
  sb.CS = () => sb.currentSession;
  sb.fetch = (...args) => sb.fetchImpl(...args);
  sb.rows = (...args) => sb.rowsImpl(...args);
  vm.createContext(sb);
  vm.runInContext(block, sb);
  sb.api = sb.partyTest;
  sb.tab = tab;
  sb.local = local;
  return sb;
}
function useIdentity(sb, id) {
  sb.currentSession = id.session;
  sb.tab.setItem('aym_phone_auth_v1', JSON.stringify(id.auth));
  sb.local.removeItem('aym_phone_auth_v1');
}
function savedAuth(sb) { return JSON.parse(sb.tab.getItem('aym_phone_auth_v1') || 'null'); }

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('a current identity can refresh, persist, and verify its token', async () => {
  const id = identity('A'); id.auth.expires_at = Date.now() - 1000;
  const sb = harness(id);
  sb.fetchImpl = async url => {
    if (url.includes('/auth/v1/token')) { sb.calls.tokenFetches++; return reply({ access_token: 'access-A2', refresh_token: 'refresh-A2', expires_in: 3600 }); }
    if (url.includes('/auth/v1/user')) {
      sb.calls.userFetches++;
      return reply({ id: 'auth-A', email: id.auth.email, email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: { aym_party_login: true } });
    }
    throw new Error('unexpected URL ' + url);
  };
  const state = await sb.api.partyToken(false);
  assert.equal(state.auth.access_token, 'access-A2');
  assert.equal(savedAuth(sb).access_token, 'access-A2');
  assert.equal(savedAuth(sb).refresh_token, 'refresh-A2');
  assert.equal(sb.api.cache.token, 'access-A2');
  assert.equal(sb.calls.userFetches, 1);
});

test('saved auth for a different Auth user is refused before token network work', async () => {
  const a = identity('A'), sb = harness(a);
  sb.tab.setItem('aym_phone_auth_v1', JSON.stringify(Object.assign({}, a.auth, { user_id: 'auth-other', access_token: 'access-other' })));
  let fetches = 0; sb.fetchImpl = () => { fetches++; return Promise.resolve(reply({})); };
  await assert.rejects(sb.api.partyToken(false), /session changed/i);
  assert.equal(fetches, 0);
});

test('refresh A resolving after B logs in cannot overwrite B auth or verify A', async () => {
  const a = identity('A'), b = identity('B', ORG_B, 'private', 'p2');
  a.auth.expires_at = Date.now() - 1000;
  const sb = harness(a), pending = deferred();
  sb.fetchImpl = url => {
    if (url.includes('/auth/v1/token')) { sb.calls.tokenFetches++; return pending.promise; }
    sb.calls.userFetches++; return Promise.resolve(reply({}));
  };
  const work = sb.api.partyToken(false);
  await until(() => sb.calls.tokenFetches === 1, 'A token request');
  useIdentity(sb, b);
  pending.resolve(reply({ access_token: 'access-A2', refresh_token: 'refresh-A2', expires_in: 3600 }));
  await assert.rejects(work, /session changed/i);
  assert.deepEqual(savedAuth(sb), b.auth);
  assert.equal(sb.calls.userFetches, 0);
  assert.equal(sb.api.cache.token, '');
});

test('an older refresh cannot overwrite a newer rotation for the same login', async () => {
  const a = identity('A'); a.auth.expires_at = Date.now() - 1000;
  const sb = harness(a), pending = deferred();
  sb.fetchImpl = () => { sb.calls.tokenFetches++; return pending.promise; };
  const work = sb.api.partyToken(false);
  await until(() => sb.calls.tokenFetches === 1, 'token start');
  const newer = Object.assign({}, a.auth, { access_token: 'access-newer', refresh_token: 'refresh-newer', expires_at: Date.now() + 3600000 });
  sb.tab.setItem('aym_phone_auth_v1', JSON.stringify(newer));
  pending.resolve(reply({ access_token: 'access-old-response', refresh_token: 'refresh-old-response', expires_in: 3600 }));
  await assert.rejects(work, /session changed/i);
  assert.deepEqual(savedAuth(sb), newer);
});

test('syncLive rechecks identity after token acquisition and snapshots mutable session state', async () => {
  const a = identity('A'), b = identity('B', ORG_B, 'private', 'p2');
  const sb = harness(a), pending = deferred();
  sb.api.installDoubles({
    token: () => pending.promise,
    reset: () => { sb.calls.resets++; return Promise.resolve(false); },
    rows: () => { sb.calls.rows++; return Promise.resolve([]); }
  });
  const work = sb.api.syncLive(true, true);
  await until(() => sb.api.state.busy, 'A sync start');
  /* Mutate the same object rather than replacing it; the primitive snapshot must still win. */
  Object.assign(sb.currentSession, b.session);
  sb.tab.setItem('aym_phone_auth_v1', JSON.stringify(b.auth));
  sb.local.removeItem('aym_phone_auth_v1');
  pending.resolve(stateFor(a));
  assert.equal(await work, false);
  assert.equal(sb.calls.resets, 0);
  assert.equal(sb.calls.rows, 0);
  assert.equal(sb.calls.applied.length, 0);
  assert.equal(sb.api.state.busy, false);
});

test('syncLive rechecks identity after the global-reset await', async () => {
  const a = identity('A'), b = identity('B', ORG_B, 'private', 'p2');
  const sb = harness(a), pending = deferred();
  sb.api.installDoubles({
    token: () => Promise.resolve(stateFor(a)),
    reset: () => { sb.calls.resets++; return pending.promise; },
    meta: () => { sb.calls.metas++; return Promise.resolve(null); },
    rows: () => { sb.calls.rows++; return Promise.resolve([]); }
  });
  const work = sb.api.syncLive(false, true, true);
  await until(() => sb.calls.resets === 1, 'reset await');
  useIdentity(sb, b);
  pending.resolve(false);
  assert.equal(await work, false);
  assert.equal(sb.calls.metas, 0);
  assert.equal(sb.calls.rows, 0);
  assert.equal(sb.calls.applied.length, 0);
});

test('syncLive rechecks identity after metadata and before counts or status events', async () => {
  const a = identity('A'), b = identity('B', ORG_B, 'private', 'p2');
  const sb = harness(a), pending = deferred();
  sb.api.installDoubles({
    token: () => Promise.resolve(stateFor(a)),
    reset: () => Promise.resolve(false),
    meta: () => { sb.calls.metas++; return pending.promise; },
    rows: () => { sb.calls.rows++; return Promise.resolve([]); }
  });
  const work = sb.api.syncLive(false, false, true);
  await until(() => sb.calls.metas === 1, 'metadata await');
  useIdentity(sb, b);
  pending.resolve({ portal_updated_at: 'portal-A', forms_updated_at: 'forms-A', requests_updated_at: 'requests-A', forms_count: 4, requests_count: 3 });
  assert.equal(await work, false);
  assert.equal(sb.calls.rows, 0);
  assert.equal(sb.aymPartySubmissionCounts, undefined);
  assert.equal(sb.calls.toasts, 0);
  assert.equal(sb.calls.statusEvents, 0);
});

test('syncLive rechecks identity after row fetch and before applying A data to B', async () => {
  const a = identity('A'), b = identity('B', ORG_B, 'private', 'p2');
  const sb = harness(a), pending = deferred();
  sb.api.installDoubles({
    token: () => Promise.resolve(stateFor(a)),
    reset: () => Promise.resolve(false),
    rows: () => { sb.calls.rows++; return pending.promise; }
  });
  const work = sb.api.syncLive(true, false);
  await until(() => sb.calls.rows === 1, 'row await');
  useIdentity(sb, b);
  pending.resolve([rowFor(a.session, 'portal-A'), rowFor(b.session, 'portal-B')]);
  assert.equal(await work, false);
  assert.equal(sb.calls.applied.length, 0);
  assert.equal(sb.aymPartyLastLiveSyncAt, undefined);
  assert.equal(sb.calls.toasts, 0);
  assert.equal(sb.calls.knocks, 0);
});

test('a stale reset response cannot write its epoch, clear B, or reload B', async () => {
  const a = identity('A'), b = identity('B', ORG_B, 'private', 'p2');
  const sb = harness(a), pending = deferred();
  sb.fetchImpl = () => pending.promise;
  const work = sb.api.checkPartyGlobalReset(stateFor(a), sb.api.partySyncIdentity(a.session));
  useIdentity(sb, b);
  pending.resolve(reply('epoch-A'));
  assert.equal(await work, false);
  assert.equal(sb.local.getItem('aym_global_reset_seen_v1:' + ORG_A), null);
  assert.equal(sb.local.getItem('aym_global_reset_seen_v1:' + ORG_B), null);
  assert.equal(sb.calls.clears, 0);
  assert.equal(sb.calls.reloads, 0);
});

test('a current identity still honors a real global reset', async () => {
  const a = identity('A'), sb = harness(a);
  sb.fetchImpl = async () => reply('epoch-A');
  const changed = await sb.api.checkPartyGlobalReset(stateFor(a), sb.api.partySyncIdentity(a.session));
  assert.equal(changed, true);
  assert.equal(sb.local.getItem('aym_global_reset_seen_v1:' + ORG_A), 'epoch-A');
  assert.equal(sb.calls.clears, 1);
  assert.equal(sb.calls.reloads, 1);
});

test('cloud row selection requires exact org, sync key, and Party even for a single row', async () => {
  const a = identity('A'), sb = harness(a);
  const wrong = rowFor(a.session); wrong.sync_key = 'another-ledger';
  sb.api.installDoubles({
    token: () => Promise.resolve(stateFor(a)), reset: () => Promise.resolve(false),
    rows: () => Promise.resolve([wrong])
  });
  await sb.api.syncLive(true, true);
  assert.equal(sb.calls.applied.length, 0);
  assert.equal(sb.aymPartyLastLiveSyncAt, undefined);
});

test('B cannot inherit A boot state and skip its first read when timestamps match', async () => {
  const a = identity('A'), b = identity('B', ORG_B, 'private', 'p2');
  const sb = harness(a);
  sb.api.installDoubles({
    token: () => Promise.resolve(stateForSession(sb.currentSession)),
    reset: () => Promise.resolve(false),
    meta: () => Promise.resolve({ portal_updated_at: 'same', forms_updated_at: 'forms-same', requests_updated_at: 'requests-same', forms_count: 1, requests_count: 1 }),
    rows: () => { sb.calls.rows++; return Promise.resolve([rowFor(sb.currentSession)]); }
  });
  await sb.api.syncLive(false, true, true);
  useIdentity(sb, b);
  await sb.api.syncLive(false, true, true);
  assert.equal(sb.calls.rows, 2);
  assert.deepEqual(sb.calls.applied.map(row => row.party_ref), ['p1', 'p2']);
});

test('A finally cannot clear the busy owner of a newer B sync', async () => {
  const a = identity('A'), b = identity('B', ORG_B, 'private', 'p2');
  const sb = harness(a), pending = [];
  sb.api.installDoubles({
    token: () => { const d = deferred(); pending.push(d); return d.promise; },
    reset: () => Promise.resolve(false),
    rows: () => Promise.resolve([])
  });
  const workA = sb.api.syncLive(true, true);
  await until(() => pending.length === 1, 'A token');
  useIdentity(sb, b);
  /* Model a session transition resetting the old lock while A is still away. */
  sb.api.state.busy = false; sb.api.state.owner = null;
  const workB = sb.api.syncLive(true, true);
  await until(() => pending.length === 2, 'B token');
  const ownerB = sb.api.state.owner;
  pending[0].resolve(stateFor(a));
  assert.equal(await workA, false);
  assert.equal(sb.api.state.busy, true);
  assert.equal(sb.api.state.owner, ownerB);
  pending[1].resolve(stateFor(b));
  assert.equal(await workB, true);
  assert.equal(sb.api.state.busy, false);
  assert.equal(sb.api.state.owner, null);
});

(async () => {
  let failures = 0;
  for (const { name, fn } of tests) {
    try { await fn(); console.log('PASS: ' + name); }
    catch (error) { failures++; console.error('FAIL: ' + name + '\n  ' + (error && error.stack || error)); }
  }
  if (failures) process.exitCode = 1;
  else console.log('PASS: Party async identity, reset, token, row, and finally ownership contracts');
})();
