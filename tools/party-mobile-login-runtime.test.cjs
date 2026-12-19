#!/usr/bin/env node
'use strict';

/* Runtime coverage for the mobile Party dialog's handoff and failure paths.
 * The main-card sync regression lives in party-login-sync-isolation.test.cjs;
 * this file keeps the dialog itself from disappearing before a session exists. */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const rootDir = process.env.AYM_TEST_SITE ? path.resolve(process.env.AYM_TEST_SITE) : path.join(__dirname, '..');
const source = fs.readFileSync(path.join(rootDir, 'party-mobile-email-login.js'), 'utf8');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(predicate, label, timeout = 2500) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (predicate()) return;
    await wait(20);
  }
  throw new Error('Timed out waiting for ' + label);
}
function reply(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}
const validAuth = {
  session: { access_token: 'party-access', refresh_token: 'party-refresh', expires_in: 3600 },
  user: { id: 'auth-p1', email: 'party@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: { aym_party_login: true } },
  party: { organization_id: 'org1', party_ref: 'p1', mobile: '9876543210', email: 'party@example.com' }
};
const partyRow = {
  organization_id: 'org1', party_ref: 'p1', sync_key: 'main', updated_at: '2026-01-01T00:00:00Z',
  data: { parties: [{ id: 'p1', name: 'Test Party', mobile: '9876543210', email: 'party@example.com' }], entries: [], users: [] }
};

async function world(options = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<!doctype html><html><body><div id="loginOverlay"><div id="loginError"></div></div><div id="app" class="is-hidden"></div></body></html>', {
    url: 'https://example.test/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole
  });
  const w = dom.window;
  const calls = { party: 0, admin: 0, rpc: 0, restore: 0, push: 0, sync: 0 };
  w.fetch = async (input, init = {}) => {
    const url = String(input && input.url || input);
    if (url.includes('licensing-config.json')) return reply(200, { supabaseUrl: 'https://party.test', publishableKey: 'key' });
    if (url.includes('/functions/v1/party-password-auth')) {
      calls.party++;
      return options.partyReply ? options.partyReply() : reply(401, { error: 'invalid_party_credentials' });
    }
    if (url.includes('/functions/v1/admin-password-auth')) {
      calls.admin++;
      return options.adminReply ? options.adminReply() : reply(401, { error: 'invalid_admin_credentials' });
    }
    if (url.includes('/rest/v1/rpc/aym_my_party_data')) {
      calls.rpc++;
      return options.rpcReply ? options.rpcReply() : reply(200, [partyRow]);
    }
    return reply(200, {});
  };
  w.AYMPO = {
    loginWithPhone() {},
    restorePartyCloud(...args) {
      calls.restore++;
      return options.restorePartyCloud ? options.restorePartyCloud(...args) : Promise.resolve(false);
    },
    adoptPartyRow(row, auth, config) {
      // Match the real API: it consumes a row factory inside the transition,
      // then commits the validated row. Tests can replace only the commit.
      return Promise.resolve().then(() => typeof row === 'function' ? row() : row).then(resolved => {
        if (options.adoptPartyRow) return options.adoptPartyRow(resolved, auth, config);
        const party = resolved && resolved.data && resolved.data.parties && resolved.data.parties[0] || {};
        const saved = {
          access_token: auth.access_token, refresh_token: auth.refresh_token,
          expires_at: Number(auth.expires_at) || Date.now() + Number(auth.expires_in || 3600) * 1000,
          user_id: auth.user.id, phone: party.mobile || '', email: party.email || '',
          portal: true, authMode: auth.authMode, supabaseUrl: config.url, publishableKey: config.key
        };
        w.sessionStorage.setItem('aym_phone_auth_v1', JSON.stringify(saved));
        w.localStorage.removeItem('aym_phone_auth_v1');
        w.localStorage.setItem('aym_login_door_v1', 'party');
        return true;
      });
    }
  };
  if (options.noAdoption) delete w.AYMPO.adoptPartyRow;
  w.AYMPartyCloud = { pushConnect() { calls.push++; }, syncLive() { calls.sync++; } };
  if (options.savedAuth) w.sessionStorage.setItem('aym_phone_auth_v1', JSON.stringify(options.savedAuth));
  if (options.restoreStarted) w.__aymPartyPasswordRestoreStarted = true;
  w.aymCompleteCloudAdminLogin = options.completeAdmin || (async () => false);
  w.addEventListener('error', event => errors.push(String(event.error || event.message)));
  w.addEventListener('unhandledrejection', event => errors.push(String(event.reason)));
  w.eval(source);
  return { dom, w, calls, errors };
}
function openDialog(w, mobile = '9876543210') {
  const root = w.AYMPartyPasswordLogin.open(mobile);
  const mobileInput = root.querySelector('#aymMobile');
  // open() is also allowed to be called without a prefill by older callers.
  if (!mobileInput.value) mobileInput.value = mobile;
  root.querySelector('#aymPartyPassword').value = 'password123';
  return { root, button: root.querySelector('[data-main]') };
}
function appVisible(w) { return !w.document.getElementById('app').classList.contains('is-hidden'); }
function loginVisible(w) { return !w.document.getElementById('loginOverlay').classList.contains('is-hidden'); }

async function dialogPrefill() {
  const mobile = await world();
  try {
    const root = mobile.w.AYMPartyPasswordLogin.open('98765 43210');
    assert.strictEqual(root.querySelector('#aymMobile').value, '9876543210', 'a mobile invite must prefill the mobile dialog');
    assert.strictEqual(root.querySelector('#aymPartyEmail'), null, 'a mobile invite must not open the email dialog');
  } finally { mobile.dom.window.close(); }
  const email = await world();
  try {
    const root = email.w.AYMPartyPasswordLogin.open('Party@Example.com');
    assert.strictEqual(root.querySelector('#aymPartyEmail').value, 'party@example.com', 'an email invite must prefill the email dialog');
    assert.strictEqual(root.querySelector('#aymMobile'), null, 'an email invite must not put an email in the mobile field');
  } finally { email.dom.window.close(); }
}

async function failedLogin() {
  const x = await world();
  try {
    const { root, button } = openDialog(x.w);
    button.click();
    await waitFor(() => x.calls.admin === 1 && !button.disabled, 'failed login to finish');
    assert(root.isConnected, 'a failed login must keep the mobile dialog open');
    assert(root.querySelector('.error').textContent.length > 0, 'the failure must be visible inside the dialog');
    assert.strictEqual(x.w.document.getElementById('loginError').textContent, '', 'the dialog must not hide its error behind the main card');
    assert(loginVisible(x.w) && !appVisible(x.w), 'a failed login must not hand off to the app');
    assert.deepStrictEqual(x.errors, [], 'a failed login must not produce an unhandled page error');
  } finally { x.dom.window.close(); }
}

async function partyDataError() {
  const x = await world({ partyReply: () => reply(200, validAuth), rpcReply: () => reply(403, { message: 'no access' }) });
  try {
    const { root, button } = openDialog(x.w);
    button.click();
    await waitFor(() => x.calls.rpc === 1 && !button.disabled, 'Party data failure to finish');
    assert(root.isConnected, 'a Party data error must leave a usable dialog');
    assert(root.querySelector('.error').textContent.includes('Party ledger access'), 'the Party data error must be shown in the dialog');
    assert.strictEqual(x.calls.admin, 0, 'a valid Party login with an RLS error must not fall back to Admin');
    assert(loginVisible(x.w) && !appVisible(x.w), 'a data error must not expose an empty app shell');
  } finally { x.dom.window.close(); }
}

async function adoptionFailure(returnFalse) {
  const x = await world({
    partyReply: () => reply(200, validAuth),
    adoptPartyRow: () => {
      if (returnFalse) return false;
      throw new Error('adoption exploded');
    }
  });
  try {
    const { root, button } = openDialog(x.w);
    button.click();
    await waitFor(() => x.calls.rpc === 1 && !button.disabled, 'adoption failure to finish');
    assert(root.isConnected, 'an adoption failure must not remove the only visible login UI');
    assert(root.querySelector('.error').textContent.length > 0, 'an adoption failure must be reported in the dialog');
    assert.strictEqual(x.w.sessionStorage.getItem('aym_phone_auth_v1'), null, 'a failed adoption must not leave saved Party auth');
    assert.strictEqual(x.w.localStorage.getItem('aym_login_door_v1'), null, 'a failed adoption must not leave a Party door');
    assert(loginVisible(x.w) && !appVisible(x.w), 'a failed adoption must not look like a successful login');
  } finally { x.dom.window.close(); }
}

async function rootRollbackFailureStaysClosed() {
  const previousAuth = JSON.stringify({ portal: false, access_token: 'previous-access', refresh_token: 'previous-refresh' });
  let adoptionCalls = 0;
  const x = await world({
    partyReply: () => reply(200, validAuth),
    adoptPartyRow: () => {
      adoptionCalls++;
      // Model the root transaction's uncertain-rollback result. The mobile
      // layer must not apply its older, smaller snapshot over this outcome.
      x.w.__aymSessionTransitionBlocked = true;
      const error = new Error('root rollback failed');
      error.code = 'party_session_rollback_failed';
      error.rollbackFailed = true;
      throw error;
    }
  });
  try {
    x.w.sessionStorage.setItem('aym_phone_auth_v1', previousAuth);
    x.w.localStorage.setItem('aym_login_door_v1', 'admin');
    x.w.aymPartyReadOnlyCloud = false;
    x.w.__aymSessionTransitionBlocked = false;
    const { root, button } = openDialog(x.w);
    button.click();
    await waitFor(() => adoptionCalls === 1 && !button.disabled, 'root rollback failure to finish');
    assert(root.isConnected, 'a root rollback failure must keep the dialog available');
    assert.strictEqual(x.w.__aymSessionTransitionBlocked, true, 'mobile cleanup must not reopen providers after an uncertain root rollback');
    assert.strictEqual(x.w.sessionStorage.getItem('aym_phone_auth_v1'), previousAuth, 'mobile cleanup must not rewrite root-owned storage');
    assert.strictEqual(x.w.localStorage.getItem('aym_login_door_v1'), 'admin', 'mobile cleanup must not replace the root rollback door');
    assert.strictEqual(x.calls.admin, 0, 'a Party transaction failure must not fall back to Admin login');
  } finally { x.dom.window.close(); }
}

async function storageFailureIsReported() {
  let adoptionCalls = 0;
  const x = await world({
    partyReply: () => reply(200, validAuth),
    adoptPartyRow: (row, auth, config) => {
      adoptionCalls++;
      // The real shared commit writes only after the scoped row arrives.
      x.w.sessionStorage.setItem('aym_phone_auth_v1', JSON.stringify({ access_token: auth.access_token, refresh_token: auth.refresh_token, portal: true }));
      x.w.localStorage.setItem('aym_login_door_v1', 'party');
      return true;
    }
  });
  try {
    const original = x.w.Storage.prototype.setItem;
    x.w.Storage.prototype.setItem = function (key, value) {
      if (this === x.w.sessionStorage && key === 'aym_phone_auth_v1') throw new x.w.DOMException('blocked', 'SecurityError');
      return original.call(this, key, value);
    };
    const { root, button } = openDialog(x.w);
    button.click();
    await waitFor(() => !button.disabled && root.querySelector('.error').textContent.length > 0, 'storage failure to finish');
    assert.strictEqual(adoptionCalls, 1, 'the scoped row may be read before the checked commit refuses storage');
    assert.strictEqual(x.w.sessionStorage.getItem('aym_phone_auth_v1'), null, 'a refused auth write must not leave a partial session');
    assert.strictEqual(x.w.localStorage.getItem('aym_login_door_v1'), null, 'a refused auth write must not leave a Party door');
    assert(root.isConnected, 'a storage refusal must leave a usable dialog');
  } finally { x.dom.window.close(); }
}

async function fallbackRollbackFailureStaysClosed() {
  const x = await world({ partyReply: () => reply(200, validAuth), noAdoption: true });
  let runtimeWrites = 0;
  x.w.LedgerRuntime = {
    read: () => ({ userId: 'admin1', role: 'admin' }),
    write: () => { runtimeWrites++; return false; }
  };
  try {
    x.w.sessionStorage.setItem('aym_phone_auth_v1', JSON.stringify({ portal: false, access_token: 'previous-access' }));
    x.w.localStorage.setItem('aym_login_door_v1', 'admin');
    x.w.__aymSessionTransitionBlocked = false;
    const { root, button } = openDialog(x.w);
    const original = x.w.Storage.prototype.setItem;
    x.w.Storage.prototype.setItem = function (key, value) {
      if (this === x.w.localStorage && key === 'aym_login_door_v1') throw new x.w.DOMException('blocked', 'SecurityError');
      return original.call(this, key, value);
    };
    button.click();
    await waitFor(() => !button.disabled && root.querySelector('.error').textContent.length > 0, 'legacy rollback failure to finish');
    assert(root.isConnected, 'a legacy rollback failure must leave a usable dialog');
    assert.strictEqual(x.w.__aymSessionTransitionBlocked, true, 'a failed legacy restoration must not restore an old false guard');
    assert.strictEqual(runtimeWrites, 0, 'the legacy mobile fallback must not overwrite a runtime session it never changed');
    assert.strictEqual(x.calls.admin, 0, 'a legacy Party rollback failure must not fall back to Admin');
  } finally { x.dom.window.close(); }
}

async function emailAdoptionFailure() {
  const x = await world({ partyReply: () => reply(200, validAuth), adoptPartyRow: () => false });
  try {
    const root = x.w.AYMPartyPasswordLogin.open('party@example.com');
    const button = root.querySelector('[data-email-main]');
    root.querySelector('#aymPartyEmailPassword').value = 'password123';
    button.click();
    await waitFor(() => x.calls.rpc === 1 && !button.disabled, 'email adoption failure to finish');
    assert(root.isConnected, 'an email adoption failure must keep the email dialog open');
    assert(root.querySelector('.error').textContent.includes('Party ખાતું'), 'the email dialog must show the adoption error');
    assert.strictEqual(x.w.sessionStorage.getItem('aym_phone_auth_v1'), null, 'an email adoption failure must not leave saved Party auth');
    assert.strictEqual(x.w.localStorage.getItem('aym_login_door_v1'), null, 'an email adoption failure must not leave a Party door');
    assert(loginVisible(x.w) && !appVisible(x.w), 'an email adoption failure must not expose a blank app');
  } finally { x.dom.window.close(); }
}

async function adminFallback() {
  let completionCalls = 0;
  const x = await world({
    adminReply: () => reply(200, { session: { access_token: 'admin-access', refresh_token: 'admin-refresh' }, user: { id: 'admin1' }, admin: { organization_id: 'org1' } })
  });
  x.w.aymCompleteCloudAdminLogin = async () => {
    completionCalls++;
    x.w.document.getElementById('loginOverlay').classList.add('is-hidden');
    x.w.document.getElementById('app').classList.remove('is-hidden');
    return true;
  };
  try {
    const { root, button } = openDialog(x.w);
    button.click();
    await waitFor(() => completionCalls === 1 && appVisible(x.w), 'Admin fallback handoff');
    assert.strictEqual(root.isConnected, false, 'Admin fallback must close the Party dialog');
    assert(!loginVisible(x.w) && appVisible(x.w), 'Admin fallback must leave the Admin app visible');
    assert.strictEqual(x.w.sessionStorage.getItem('aym_phone_auth_v1'), null, 'Admin fallback must not save Party auth');
  } finally { x.dom.window.close(); }
}

async function successfulAdoption() {
  let sawDialogAtAdoption = false;
  let x;
  x = await world({
    partyReply: () => reply(200, validAuth),
    adoptPartyRow: (row, auth) => {
      sawDialogAtAdoption = !!x && !!x.w.document.getElementById('aymMobileEmailOtpOverlay');
      x.w.sessionStorage.setItem('aym_phone_auth_v1', JSON.stringify({ access_token: auth.access_token, refresh_token: auth.refresh_token, portal: true }));
      x.w.localStorage.setItem('aym_login_door_v1', 'party');
      x.w.aymPartyReadOnlyCloud = true;
      x.w.document.getElementById('loginOverlay').classList.add('is-hidden');
      x.w.document.getElementById('app').classList.remove('is-hidden');
      return true;
    }
  });
  try {
    const { root, button } = openDialog(x.w);
    button.click();
    await waitFor(() => appVisible(x.w) && !root.isConnected, 'successful Party adoption');
    assert(sawDialogAtAdoption, 'the dialog must remain until adoption commits');
    assert(!loginVisible(x.w) && appVisible(x.w), 'successful Party adoption must expose the app');
    assert.strictEqual(x.w.aymPartyReadOnlyCloud, true, 'the scoped Party flag must survive handoff');
    const saved = JSON.parse(x.w.sessionStorage.getItem('aym_phone_auth_v1') || 'null');
    assert(saved && saved.portal === true && saved.access_token === 'party-access' && saved.refresh_token === 'party-refresh', 'successful adoption must persist the Party password session');
    assert.strictEqual(x.w.localStorage.getItem('aym_login_door_v1'), 'party', 'successful adoption must persist the Party door');
  } finally { x.dom.window.close(); }
}

async function restoreFlagOwnership() {
  const noAuth = await world();
  try {
    assert.strictEqual(noAuth.calls.restore, 0, 'mobile install must not restore without saved Party auth');
    assert.notStrictEqual(noAuth.w.__aymPartyPasswordRestoreStarted, true, 'no-auth install must not latch the restore flag');
  } finally { noAuth.dom.window.close(); }

  const cloudOwned = await world({
    savedAuth: { portal: true, access_token: 'saved', refresh_token: 'refresh' },
    restoreStarted: true,
    restorePartyCloud: () => Promise.resolve(true)
  });
  try {
    await wait(550);
    assert.strictEqual(cloudOwned.calls.restore, 0, 'mobile install must not duplicate a Party-cloud-owned restore');
    assert.strictEqual(cloudOwned.calls.push, 0, 'the mobile caller must not attach a second follow-up when it does not own the flag');
    assert.strictEqual(cloudOwned.calls.sync, 0, 'the mobile caller must not schedule a second sync when it does not own the flag');
  } finally { cloudOwned.dom.window.close(); }
}

async function mobileRestoreFulfillment() {
  let settle;
  const pending = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  const x = await world({
    savedAuth: { portal: true, access_token: 'saved', refresh_token: 'refresh' },
    restorePartyCloud: () => pending
  });
  try {
    assert.strictEqual(x.calls.restore, 1, 'mobile install must start one saved-Party restore');
    assert.strictEqual(x.w.__aymPartyPasswordRestoreStarted, true, 'mobile install must latch its started flag before settlement');

    /* Run the real Party-cloud boot caller after mobile owns the flag. Its timer
       must join/no-op without becoming the only owner of the success follow-up. */
    const cloud = fs.readFileSync(path.join(rootDir, 'party-cloud.js'), 'utf8');
    const start = cloud.indexOf("  setTimeout(function(){\n    if(!location.hash.includes('access_token=')");
    const end = cloud.indexOf('  },800);', start);
    assert(start >= 0 && end > start, 'the Party-cloud restore boot caller must stay extractable');
    const bootSource = cloud.slice(start, end) + '\n  },800);';
    const originalSetTimeout = x.w.setTimeout;
    let boot;
    x.w.setTimeout = function (fn, ms, ...args) {
      if (ms === 800) { boot = fn; return 987654; }
      return originalSetTimeout.call(x.w, fn, ms, ...args);
    };
    try { x.w.eval(bootSource); } finally { x.w.setTimeout = originalSetTimeout; }
    assert.strictEqual(typeof boot, 'function', 'the real Party-cloud boot timer must be captured');
    boot();
    assert.strictEqual(x.calls.restore, 1, 'the suppressed Party-cloud timer must not start a second restore');

    settle.resolve(true);
    await waitFor(() => x.calls.push === 1 && x.calls.sync === 1, 'mobile-owned truthy restore follow-up');
    await wait(550);
    assert.strictEqual(x.calls.restore, 1, 'the install interval must not repeat a latched restore');
    assert.strictEqual(x.calls.push, 1, 'a truthful mobile-owned restore must connect the beat once');
    assert.strictEqual(x.calls.sync, 1, 'a truthful mobile-owned restore must run its delayed scoped sync once');
    assert.deepStrictEqual(x.errors, [], 'a mobile-owned restore must not produce an unhandled page error');
  } finally { x.dom.window.close(); }
}

async function mobileRestoreRefusals() {
  for (const mode of ['false', 'reject']) {
    let settle;
    const pending = new Promise((resolve, reject) => { settle = { resolve, reject }; });
    const x = await world({
      savedAuth: { portal: true, access_token: 'saved', refresh_token: 'refresh' },
      restorePartyCloud: () => pending
    });
    try {
      if (mode === 'false') settle.resolve(false);
      else settle.reject(new Error('expected handled restore rejection'));
      await wait(550);
      assert.strictEqual(x.calls.restore, 1, mode + ' restore must remain latched rather than retrying every install interval');
      assert.strictEqual(x.calls.push, 0, mode + ' restore must not connect the Party beat');
      assert.strictEqual(x.calls.sync, 0, mode + ' restore must not schedule Party sync');
      assert.strictEqual(x.w.__aymPartyPasswordRestoreStarted, true, mode + ' restore must not reopen an automatic retry loop');
      assert.deepStrictEqual(x.errors, [], mode + ' restore must be handled without an unhandled page error');
    } finally { x.dom.window.close(); }
  }
}

async function dismissalPaths() {
  const x = await world();
  try {
    for (const kind of ['cancel', 'escape', 'backdrop']) {
      const { root } = openDialog(x.w);
      if (kind === 'cancel') root.querySelector('[data-cancel]').click();
      else if (kind === 'escape') root.querySelector('#aymMobile').dispatchEvent(new x.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      else root.dispatchEvent(new x.w.MouseEvent('click', { bubbles: true }));
      assert.strictEqual(root.isConnected, false, kind + ' must close only the mobile dialog');
      assert(loginVisible(x.w) && !appVisible(x.w), kind + ' must return to the ordinary login card');
    }
  } finally { x.dom.window.close(); }
}

(async () => {
  await dialogPrefill();
  await failedLogin();
  await partyDataError();
  await adoptionFailure(true);
  await adoptionFailure(false);
  await rootRollbackFailureStaysClosed();
  await storageFailureIsReported();
  await fallbackRollbackFailureStaysClosed();
  await emailAdoptionFailure();
  await adminFallback();
  await successfulAdoption();
  await restoreFlagOwnership();
  await mobileRestoreFulfillment();
  await mobileRestoreRefusals();
  await dismissalPaths();
  console.log('PASS: mobile/email Party login preserves prefill, visible errors, and safe overlay handoffs');
})().catch(error => {
  console.error('FAIL:', error && error.stack || error);
  process.exitCode = 1;
});
