/* v1.2.211 — ledger-change push notices: the new event kinds, the ON default, the
   untouched-device self-heal, and the wiring that makes every REAL cloud push send one.
 *
 * The bug this pins down: nsFullPush() is the only function that actually writes the ledger
 * to the cloud (button push, auto-sync beat, retry loop all funnel into it), and it never
 * called aymPushNotify.send — the send lived in the original syncPushToCloud body, which the
 * topnav wrapper replaces at load. So ledger-change notices never went out at all.
 *
 * Runs the real push-notify.js module in a vm sandbox with captured fetch, plus text-level
 * wiring guards on the four files this change touches. Cross-realm objects are never deep-
 * compared: assertions read primitives only.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
let failures = 0;
function ok(cond, label) {
  if (cond) { console.log('  PASS ' + label); }
  else { failures++; console.log('  FAIL ' + label); }
}

function subStub(endpoint) {
  return {
    endpoint,
    toJSON() { return { endpoint, keys: { p256dh: 'k'.repeat(87), auth: 'a'.repeat(22) } }; },
    unsubscribe: async () => true
  };
}
function regStub(endpoint) {
  return { pushManager: { getSubscription: async () => subStub(endpoint) } };
}

function makeSandbox(opts) {
  opts = opts || {};
  const calls = [];
  const store = {};
  if (opts.prefs) store['aym_push_prefs_v1'] = JSON.stringify(opts.prefs);
  const sandbox = {
    console, Date, Math,
    /* self-boot schedules a repair; a stub that never runs keeps load quiet and the calls
       list clean - every rpc below is one the tests asked for. */
    setTimeout() { return 0; },
    clearTimeout() {}, clearInterval() {}, setInterval() { return 0; },
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    fetch: async function (url, init) {
      const body = init && init.body ? JSON.parse(init.body) : {};
      calls.push({ url: String(url), body });
      let result = {};
      if (url.indexOf('/rest/v1/rpc/aym_push_prefs') >= 0) {
        result = opts.prefsResult || { subscribed: true, this_device: true, devices: 1, role: 'admin', reply: true, request: true, ledger: false };
      } else if (url.indexOf('/rest/v1/rpc/aym_push_register') >= 0) {
        result = { ok: true, role: 'admin' };
      } else if (url.indexOf('/functions/v1/push-send') >= 0) {
        result = { ok: true, kind: body.kind, recipients: 1, sent: 1 };
      }
      return { ok: true, status: 200, json: async () => result };
    },
    Notification: Object.assign(function Notification() {}, { permission: 'granted' }),
    PushManager: function PushManager() {},
    crypto: { subtle: {} },
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    navigator: {
      userAgent: 'push-ledger-kinds-test',
      serviceWorker: { addEventListener() {}, getRegistration: async () => (opts.reg === undefined ? null : opts.reg) }
    }
  };
  sandbox.__calls = calls;
  sandbox.__store = store;
  return sandbox;
}

function loadKit(sandbox) {
  const src = fs.readFileSync(path.join(ROOT, 'push-notify.js'), 'utf8');
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'push-notify.js' });
  return sandbox.aymPushNotify;
}

function sendCalls(calls) { return calls.filter((c) => c.url.indexOf('/functions/v1/push-send') >= 0); }
function registerCalls(calls) { return calls.filter((c) => c.url.indexOf('/rest/v1/rpc/aym_push_register') >= 0); }

(async function main() {
  console.log('push-notify-ledger-kinds.test.cjs');

  /* ---- 1. defaults: ledger notices are opt-out ON, like reply and request ---- */
  {
    const sb = makeSandbox();
    const kit = loadKit(sb);
    const p = kit.prefs();
    ok(p.on === false && p.ledger === true && p.reply === true && p.request === true,
      'fresh device: ledger default ON with push off');
    sb.__store['aym_push_prefs_v1'] = JSON.stringify({ on: true, ledger: false, at: 1 });
    ok(kit.prefs().ledger === false, 'explicit OFF choice survives the new default');
    sb.__store['aym_push_prefs_v1'] = JSON.stringify({ on: true, at: 1 });
    ok(kit.prefs().ledger === true, 'untouched device reads as ON');
  }

  /* ---- 2. send() names its own endpoint and passes the event kind through ---- */
  {
    const sb = makeSandbox({
      prefs: { on: true, endpoint: 'https://push.example/ep1', at: 1 },
    });
    sb.aymPushAdminCreds = function () { return { base: 'https://sb.example', key: 'anon', token: 'tok' }; };
    const kit = loadKit(sb);
    await kit.send('ledger_add');
    await kit.send('ledger_edit');
    const sc = sendCalls(sb.__calls);
    ok(sc.length === 2, 'two distinct kinds, no cooldown collision');
    ok(sc[0].body.kind === 'ledger_add' && sc[0].body.id === null, 'ledger_add leaves with no row id');
    ok(sc[0].body.endpoint === 'https://push.example/ep1', 'send names its own endpoint');
    ok(sc[1].body.kind === 'ledger_edit', 'ledger_edit passes through');
    const again = sendCalls(sb.__calls).length;
    await kit.send('ledger_add');
    ok(sendCalls(sb.__calls).length === again, 'same kind inside the cooldown stays quiet');
  }

  /* ---- 3. repair(): a never-touched device with an old OFF row picks the new default ---- */
  {
    const sb = makeSandbox({
      prefs: { on: true, endpoint: 'https://push.example/ep1', at: 1 },
      reg: regStub('https://push.example/ep1'),
      prefsResult: { subscribed: true, this_device: true, devices: 1, role: 'admin', reply: true, request: true, ledger: false }
    });
    sb.aymPushAdminCreds = function () { return { base: 'https://sb.example', key: 'anon', token: 'tok' }; };
    const kit = loadKit(sb);
    const r = await kit.repair();
    ok(r && r.thisDevice === true, 'repair recognises this device');
    const reg = registerCalls(sb.__calls);
    ok(reg.length === 1 && reg[0].body.p_ledger === true, 'untouched row self-heals to ledger ON');
    ok(JSON.parse(sb.__store['aym_push_prefs_v1']).ledger === true, 'local choice now recorded as ON');
  }
  {
    /* an owner who chose OFF keeps OFF - the self-heal must never override it */
    const sb = makeSandbox({
      prefs: { on: true, endpoint: 'https://push.example/ep1', ledger: false, at: 1 },
      reg: regStub('https://push.example/ep1'),
      prefsResult: { subscribed: true, this_device: true, devices: 1, role: 'admin', reply: true, request: true, ledger: false }
    });
    sb.aymPushAdminCreds = function () { return { base: 'https://sb.example', key: 'anon', token: 'tok' }; };
    const kit = loadKit(sb);
    await kit.repair();
    ok(registerCalls(sb.__calls).length === 0, 'deliberate OFF choice is left alone');
    ok(JSON.parse(sb.__store['aym_push_prefs_v1']).ledger === false, 'OFF stays OFF');
  }
  {
    /* server already agrees - nothing to write */
    const sb = makeSandbox({
      prefs: { on: true, endpoint: 'https://push.example/ep1', at: 1 },
      reg: regStub('https://push.example/ep1'),
      prefsResult: { subscribed: true, this_device: true, devices: 1, role: 'admin', reply: true, request: true, ledger: true }
    });
    sb.aymPushAdminCreds = function () { return { base: 'https://sb.example', key: 'anon', token: 'tok' }; };
    const kit = loadKit(sb);
    await kit.repair();
    ok(registerCalls(sb.__calls).length === 0, 'no re-register when the server already says ON');
  }

  /* ---- 4. wiring: every REAL cloud push sends one notice, with the right kind ---- */
  {
    const topnav = fs.readFileSync(path.join(ROOT, 'modules', 'ns2026-topnav-js.js'), 'utf8');
    ok(topnav.includes('var rounds = 0, merged = null, localLast = null, verified = false, wrote = false;'),
      'nsFullPush tracks whether it actually wrote');
    ok((topnav.match(/\bwrote = true;/g) || []).length === 2, 'both write-verified paths set wrote');
    ok(topnav.includes("if (wrote && (cloudCfg.provider || 'jsonbin') === 'supabase'"),
      'notice gated on a real Supabase write');
    ok(topnav.includes("aymPushNotify.send(nsLedgerOp === 'add' ? 'ledger_add' : nsLedgerOp === 'edit' ? 'ledger_edit' : 'ledger')"),
      'success path picks the kind from the recorded op');
    ok(topnav.includes("window.aymLastLedgerOp = '';"), 'the op marker is consumed after the send');

    const registry = fs.readFileSync(path.join(ROOT, 'modules', 'registry.js'), 'utf8');
    ok(registry.includes("try { window.aymLastLedgerOp = 'add'; } catch (e) {}"), 'entry ADD records its op');
    ok(registry.includes("try { window.aymLastLedgerOp = 'edit'; } catch (e) {}"), 'entry EDIT records its op');
    ok(registry.includes("peLedgerOp === 'add' ? 'ledger_add' : peLedgerOp === 'edit' ? 'ledger_edit' : 'ledger'"),
      'the legacy push body picks the same kinds');

    const edge = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'push-send', 'index.ts'), 'utf8');
    ok(edge.includes("'ledger', 'ledger_add', 'ledger_edit'"), 'edge accepts the new kinds');
    ok(edge.includes('p_endpoint: senderEndpoint'), 'edge forwards the sender endpoint for exclusion');
    ok(edge.includes("body.endpoint.startsWith('https://')"), 'sender endpoint is validated before use');

    const migPath = path.join(ROOT, 'supabase', 'migrations', '20261224120000_aym_push_ledger_kinds.sql');
    const mig = fs.readFileSync(migPath, 'utf8');
    ok(mig.includes("p_kind in ('reply', 'ledger', 'ledger_add', 'ledger_edit')"), 'recipients fn knows all three ledger kinds');
    ok(mig.includes('not (s.auth_user_id = v_uid and s.endpoint = p_endpoint)'), 'exclusion narrows to the saving device only');
    ok(mig.includes('alter column notify_ledger set default true'), 'column default flips to opt-out ON');
    ok(mig.includes('હિસાબમાં નવી એન્ટ્રી ઉમેરવામાં આવી છે') && mig.includes('હિસાબમાં સુધારો થયો છે'),
      'fixed add / edit sentences present');
    ok(mig.indexOf('₹') === -1, 'no figure ever travels in the copy');
    ok(mig.includes('drop function if exists public.aym_push_recipients(text, uuid)'), 'old two-arg overload dropped');

    const pn = fs.readFileSync(path.join(ROOT, 'push-notify.js'), 'utf8');
    ok(pn.includes("endpoint: String(readPrefs().endpoint || '')"), 'client send names its own endpoint');
  }

  console.log(failures ? 'FAIL (' + failures + ')' : 'PASS');
  process.exitCode = failures ? 1 : 0;
})().catch((e) => { console.log('FAIL: ' + (e && e.message)); process.exitCode = 1; });
