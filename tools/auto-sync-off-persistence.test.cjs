'use strict';
/* Auto Sync opt-out must survive the sync engine's automatic re-enable.
   Bug: turning Auto Sync off and saving was reverted within seconds by
   nsEnableAutoSyncOnLogin() (called from a 4s session tick and after every
   boot pull), which flips a false autoSync back to true and saves it.
   Fix: an explicit user-intent latch (cloudCfg.autoSyncUserOff) written by
   the settings Save handler is respected everywhere auto sync would be
   re-enabled; only provisioning acts (join-link adoption, live-link apply,
   settings Save with the box checked, full config clear) may clear it.

   The guards are tested against the real shipped code: the functions are
   sliced out of modules/ (same source that ships) and driven directly. */
const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');

function slice(src, start, end) {
  const a = src.indexOf(start);
  const b = src.indexOf(end, a);
  assert.ok(a > 0 && b > a, 'slice not found: ' + start);
  return src.slice(a, b);
}

/* ---------- Part A: sync engine guards (modules/ns2026-topnav-js.js) ---------- */
const topnav = fs.readFileSync('modules/ns2026-topnav-js.js', 'utf8');
const enableFn = slice(topnav, 'function nsEnableAutoSyncOnLogin(){', '\n  var nsLastPullTs');
const liveFn = slice(topnav, 'function nsEnsureLiveLinkSync(){', '\n  function nsApplyJoinQrText');
const adoptFn = slice(topnav, 'function nsAdoptCloudCfg(incoming, force){', '\n  /* Compact Join Link (v2)');
const completeFn = slice(topnav, 'function nsConfigComplete(cfg){', '\n  function nsAdoptCloudCfg');

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(`
  var cloudCfg = null;
  var saves = 0, toasts = '';
  var LIVE_LINK_KEY = 'fm_live_link_v1';
  var store = {};
  var localStorage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; }
  };
  var nsCloudConfigured = function () { return !!(cloudCfg && (cloudCfg.apiKey && cloudCfg.binId || cloudCfg.supabaseUrl && cloudCfg.supabaseAnonKey)); };
  var nsAdminOn = function () { return !!cloudCfg.__admin; };
  var saveCloudConfig = function (c) { saves++; return true; };
  var updateCloudUI = function () {};
  var showToast = function (m) { toasts += m; };
  var nsSetPill = function () {};
  var nsAutoPullCheck = function () {};
  var setTimeout = function () {};
`, sandbox);
vm.runInContext(completeFn + '\n' + enableFn + '\n' + adoptFn + '\n' + liveFn, sandbox);

const run = code => vm.runInContext(code, sandbox);

/* onboarding behaviour is kept: a provisioned device without the latch gets
   Auto Sync switched on */
run(`cloudCfg = { provider: 'jsonbin', apiKey: 'k', binId: 'b', autoSync: false }; saves = 0; toasts='';`);
run('nsEnableAutoSyncOnLogin();');
assert.equal(run('cloudCfg.autoSync'), true, 'fresh provisioned device still auto-enables');
assert.ok(run('saves') >= 1, 'auto-enable persists the config');
assert.ok(run('toasts').includes('Auto Sync ચાલુ થયું'));

/* the bug fix: an explicit opt-out is never silently overridden */
run(`cloudCfg = { provider: 'jsonbin', apiKey: 'k', binId: 'b', autoSync: false, autoSyncUserOff: true }; saves = 0; toasts='';`);
run('nsEnableAutoSyncOnLogin();');
assert.equal(run('cloudCfg.autoSync'), false, 'user opt-out wins — Auto Sync stays off');
assert.equal(run('saves'), 0, 'no config write happened');
assert.equal(run('toasts'), '', 'no "Auto Sync ચાલુ થયું" toast');

/* pre-existing guard intact: supabase needs an admin session */
run(`cloudCfg = { provider: 'supabase', supabaseUrl: 'https://x', supabaseAnonKey: 'k', autoSync: false };`);
run('nsEnableAutoSyncOnLogin();');
assert.equal(run('cloudCfg.autoSync'), false, 'supabase without an admin session does not enable');

/* live-link devices: re-assert still works fresh, respects the opt-out after */
run(`cloudCfg = { provider: 'jsonbin', apiKey: 'k', binId: 'b', autoSync: false }; store['fm_live_link_v1'] = '1'; saves = 0;`);
run('nsEnsureLiveLinkSync();');
assert.equal(run('cloudCfg.autoSync'), true, 'provisioned live-link device re-asserts sync');
run(`cloudCfg = { provider: 'jsonbin', apiKey: 'k', binId: 'b', autoSync: false, autoSyncUserOff: true }; saves = 0;`);
run('nsEnsureLiveLinkSync();');
assert.equal(run('cloudCfg.autoSync'), false, 'live-link re-assert respects the explicit opt-out');

/* provisioning act clears a stale opt-out */
run(`cloudCfg = { provider: 'jsonbin', apiKey: '', binId: '', autoSync: false, autoSyncUserOff: true }; saves = 0;`);
run(`var ok = nsAdoptCloudCfg({ provider: 'jsonbin', apiKey: 'k2', binId: 'b2' }, true);`);
assert.equal(run('ok'), true, 'join-link adoption succeeds');
assert.equal(run('cloudCfg.autoSync'), true, 'new provisioning enables Auto Sync');
assert.equal(run('cloudCfg.autoSyncUserOff'), false, 'stale opt-out cleared by provisioning');

/* ---------- Part B: the settings Save handler writes the latch (registry.js) ---------- */
(async () => {
  const { JSDOM } = require('jsdom');
  const registry = fs.readFileSync('modules/registry.js', 'utf8');
  const saveFn = slice(registry, 'LedgerFeatures.cloud.saveCloudSettings = function () {', '\nLedgerFeatures.cloud.clearCloudSettings');
  const clearFn = slice(registry, 'LedgerFeatures.cloud.clearCloudSettings = function () {', '\nLedgerFeatures.cloud.setSyncStatus');

  const dom = new JSDOM('<!doctype html><input type="checkbox" id="cloudAutoSync">', { url: 'https://aym.test/', runScripts: 'dangerously' });
  const win = dom.window;
  win.eval(`
    var LedgerFeatures = { cloud: {} };
    var cloudCfg = { provider: 'supabase', supabaseUrl: 'https://x', supabaseAnonKey: 'k', supabaseOrganizationId: 'o', autoSync: true };
    var saved = null, saves = 0;
    function saveCloudConfig(c) { saved = JSON.parse(JSON.stringify(c)); saves++; return true; }
    function loadCloudConfig() { return cloudCfg; }
    function isAdmin() { return true; }
    function showToast() {}
    function updateCloudUI() {}
    function setSyncStatus() {}
    function appendSyncLog() {}
    function supabaseLoadSession() { return { user: { id: 'u' } }; }
    function supabaseClearSession() {}
  `);
  win.eval(saveFn);
  win.eval(clearFn);

  const box = win.document.getElementById('cloudAutoSync');

  /* save with the box UNchecked → off AND latched */
  box.checked = false;
  win.LedgerFeatures.cloud.saveCloudSettings();
  assert.equal(win.cloudCfg.autoSync, false, 'Save honours the unchecked box');
  assert.equal(win.cloudCfg.autoSyncUserOff, true, 'Save records the explicit opt-out');
  assert.equal(win.saved.autoSyncUserOff, true, 'the latch reaches localStorage via saveCloudConfig');

  /* save with the box checked → on AND unlatched */
  box.checked = true;
  win.LedgerFeatures.cloud.saveCloudSettings();
  assert.equal(win.cloudCfg.autoSync, true);
  assert.equal(win.cloudCfg.autoSyncUserOff, false, 'Save records the explicit opt-in');

  /* full clear resets the latch too */
  win.cloudCfg.autoSyncUserOff = true;
  win.confirm = () => true;
  win.LedgerFeatures.cloud.clearCloudSettings();
  assert.equal(win.cloudCfg.autoSyncUserOff, false, 'clearing the cloud settings resets the latch');

  /* ---------- Part C: recovery flow and mirrors ---------- */
  const recovery = fs.readFileSync('admin-account-recovery.js', 'utf8');
  assert.match(recovery, /cfg\.autoSyncUserOff = !previousAutoSync/, 'account-recovery restores the latch with the previous state');
  for (const f of ['modules/registry.js', 'modules/ns2026-topnav-js.js', 'admin-account-recovery.js']) {
    assert.equal(fs.readFileSync(f, 'utf8'), fs.readFileSync('site/' + f, 'utf8'), f + ' must mirror into site/');
  }

  console.log('PASS: auto-sync opt-out persists — sync-engine guards, save-handler latch, recovery, mirrors');
})().catch(err => { console.error(err); process.exit(1); });
