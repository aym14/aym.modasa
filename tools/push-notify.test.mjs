// Behaviour tests for the shared phone-notice client (site/push-notify.js), run in a fake browser.
// Nothing here needs a browser: the file is a plain script, so it is evaluated against stubs for
// the handful of platform objects it touches, and the assertions are about which calls it makes —
// that a switch cannot subscribe anybody until the permission exists, that the endpoint and keys
// are the only credential it uploads, that a flood collapses, and that this device's own choices
// never mute whom it notifies.
// Run: node tools/push-notify.test.mjs   (Node 22.7+)
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* CSP પછી markup પર `onchange=` નહીં, ફક્ત data-aym આઈડી છે — એટલે handler પરખવા
   એક જ સાધન (જૂનું સ્વરૂપ પણ સમજે છે). */
const handlersModule = createRequire(import.meta.url)('./html-handlers.cjs');
/* objects that came out of the vm sandbox have the sandboxes prototypes, so they are compared as
   plain data - the assertion is about the fields, not about which realm built them */
const plain = (v) => JSON.parse(JSON.stringify(v));

/* ------------------------------------------------------------------ the fake browser */
function makeWorld(opts = {}) {
  const store = new Map(Object.entries(opts.storage || {}));
  const calls = { fetch: [], subscribe: [], unsubscribe: 0, vibrate: [], badge: [], permissionAsked: 0, osc: [] };
  const sub = {
    endpoint: 'https://push.test/device-77',
    toJSON() { return { endpoint: sub.endpoint, keys: { p256dh: opts.p256dh || 'BF7yoChP94-Pp_hNeluWN6eUdOXMpAur8yXmd2AXadb-lCl5R7GTxXQz_tnaJRuI5VnsiMSsBpPhCQHzooso388', auth: opts.auth || 'UVJTVFVWV1hZWltcXV5fYA' } }; },
    async unsubscribe() { calls.unsubscribe++; return true; },
  };
  const world = {
    console, JSON, Math, Date, Object, Array, String, Number, Boolean, RegExp, Error, Promise, atob: globalThis.atob, btoa: globalThis.btoa,
    Uint8Array, ArrayBuffer, TextEncoder, isNaN, parseInt, parseFloat, setTimeout, clearTimeout,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    crypto: { subtle: {} },
    Notification: opts.noNotification ? undefined : { permission: opts.permission || 'default', async requestPermission() { calls.permissionAsked++; return opts.grantResult || 'granted'; } },
    PushManager: opts.noPushManager ? undefined : function PushManager() {},
    AudioContext: function FakeAudioContext() {
      this.state = opts.audioSuspended ? 'suspended' : 'running';
      this.currentTime = 1.5;
      this.destination = { name: 'destination' };
      this.resume = () => { this.resumed = true; return Promise.resolve(); };
      this.createOscillator = () => { const o = { type: '', frequency: { setValueAtTime: (v) => { o.freq = v; } }, connect: () => {}, start: (t) => { o.start = t; }, stop: (t) => { o.stop = t; } }; calls.osc.push(o); return o; };
      this.createGain = () => ({ gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} }, connect: () => {} });
    },
    CustomEvent: function (name, init) { this.type = name; this.detail = init && init.detail; },
    dispatchEvent(ev) { (world._events ||= []).push(ev); return true; },
    navigator: {
      userAgent: 'Mozilla/5.0 (Test) AYM/1',
      vibrate: (pattern) => { calls.vibrate.push(pattern); return true; },
      setAppBadge: (n) => { calls.badge.push(n); return Promise.resolve(); },
      clearAppBadge: () => { calls.badge.push(0); return Promise.resolve(); },
      serviceWorker: {
        _reg: opts.noRegistration ? null : { pushManager: { async getSubscription() { return opts.subscribed === false ? null : sub; }, async subscribe(init) { calls.subscribe.push(init); return sub; } } },
        async getRegistration() { return this._reg || null; },
        addEventListener(type, fn) { (world._swListeners ||= {})[type] = fn; },
      },
    },
    aymPushAdminCreds: () => (opts.noSession ? null : { base: 'https://x.supabase.co', key: 'pub-key', token: 'tok-admin', role: 'admin' }),
    AYMPartyCloud: { syncs: [], async syncLive(a, b) { this.syncs.push([a, b]); } },
    aymPullNow() { world._pulled = (world._pulled || 0) + 1; },
  };
  world.window = world;
  calls.rpc = (p) => p && p.replace('/rest/v1/rpc/', '');
  globalThis.__fetchRouter = async (u, o) => {
    const url = String(u);
    calls.fetch.push({ url, method: o && o.method, headers: (o && o.headers) || {}, body: o && o.body ? JSON.parse(o.body) : null });
    if (url.includes('/rpc/aym_push_prefs')) return new Response(JSON.stringify(opts.prefs === undefined ? { subscribed: false, devices: 0 } : Object.assign({ subscribed: true, this_device: true, devices: 2, role: 'admin', reply: true, request: true, ledger: false }, opts.prefs)));
    if (url.includes('/rpc/aym_push_register')) return new Response(JSON.stringify({ ok: true, role: 'admin' }));
    if (url.includes('/rpc/aym_push_unregister')) return new Response(JSON.stringify(1));
    if (url.includes('/functions/v1/push-send')) return new Response(JSON.stringify({ ok: true, recipients: 2, sent: 2, dead: 0, failed: 0, skipped: 0 }));
    return new Response(JSON.stringify({ error: 'unexpected ' + url }), { status: 599 });
  };
  world.fetch = globalThis.__fetchRouter;
  const sandbox = vm.createContext(world);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'site/push-notify.js'), 'utf8'), sandbox, { filename: 'site/push-notify.js' });
  return { kit: world.aymPushNotify, world, calls, sub, store };
}

/* ------------------------------------------------------------------ 1. the shape of what is stored */
{
  const w = makeWorld();
  const internal = w.kit._internal;
  const fresh = internal.readPrefs();
  assert.deepEqual(plain(fresh), { on: false, reply: true, request: true, ledger: true, endpoint: '', at: 0 }, 'a new device: nothing opted in, all three notices on (v1.2.211 ledger defaults on)');
  internal.writePrefs({ on: true, ledger: true });
  assert.equal(internal.readPrefs().on, true);
  assert.equal(internal.readPrefs().reply, true, 'an unrelated write must not flip another flag');
  assert.equal(w.store.get('aym_push_prefs_v1').includes('"ledger":true'), true);
  console.log('PASS: defaults — reply/request/ledger on (ledger defaults on since v1.2.211), stored per device');
}

/* ------------------------------------------------------------------ 2. enable() asks, then subscribes, then registers */
{
  const w = makeWorld({ permission: 'default', subscribed: false });
  assert.equal(w.kit.supports(), true);
  const out = await w.kit.enable();
  assert.equal(out.ok, true);
  assert.equal(w.calls.permissionAsked, 1, 'the permission is asked for, never assumed');
  assert.equal(w.calls.subscribe.length, 1, 'exactly one subscription attempt');
  const init = w.calls.subscribe[0];
  assert.equal(init.userVisibleOnly, true, 'a silent push to this device is not allowed');
  const key = init.applicationServerKey;
  assert.ok(key instanceof Uint8Array, 'applicationServerKey must be bytes');
  assert.equal(key.length, 65, 'a raw uncompressed P-256 point');
  assert.equal(key[0], 4, 'with the 0x04 prefix');
  assert.equal(Buffer.from(key).toString('base64url'), w.kit.VAPID_PUBLIC_KEY, 'and it is the projects own public key');
  assert.equal(w.calls.fetch.length, 1);
  const reg = w.calls.fetch[0];
  assert.equal(reg.url, 'https://x.supabase.co/rest/v1/rpc/aym_push_register');
  assert.equal(reg.headers.apikey, 'pub-key');
  assert.equal(reg.headers.Authorization, 'Bearer tok-admin', 'registered with the users own token, so the database knows whose device it is');
  assert.equal(reg.body.p_endpoint, 'https://push.test/device-77');
  assert.equal(reg.body.p_p256dh.length, 87, 'the register function pins this length');
  assert.equal(reg.body.p_auth.length, 22, 'and this one');
  assert.equal(reg.body.p_reply, true);
  assert.equal(reg.body.p_request, true);
  assert.equal(reg.body.p_ledger, true, 'v1.2.211: ledger notices ride along enabled by default');
  assert.equal(reg.body.p_ua, 'Mozilla/5.0 (Test) AYM/1');
  assert.equal(w.kit.prefs().on, true);
  console.log('PASS: enable() asks permission, subscribes with the pinned VAPID key, and registers only endpoint + keys + flags');
}

/* ------------------------------------------------------------------ 3. a refusal leaves nothing behind */
for (const [label, opts, expect] of [
  ['permission refused', { permission: 'default', grantResult: 'denied' }, 'denied'],
  ['browser without push', { noPushManager: true }, 'unsupported'],
  ['browser without notifications', { noNotification: true }, 'unsupported'],
  ['realtime switched off', { permission: 'default', storage: { fm_cloud_config_v1: JSON.stringify({ provider: 'supabase', realtime: false }) } }, 'realtime-off'],
]) {
  const w = makeWorld(Object.assign({ subscribed: false }, opts));
  const out = await w.kit.enable();
  assert.equal(out.error, expect, label + ' → ' + JSON.stringify(out));
  assert.equal(w.kit.prefs().on, false, label + ' must not leave the switch looking on');
  assert.equal(w.calls.subscribe.length, 0, label + ' must not subscribe anything');
  assert.equal(w.calls.fetch.length, 0, label + ' must not register anything');
}
{
  const w = makeWorld({ permission: 'default', storage: { fm_cloud_config_v1: JSON.stringify({ provider: 'supabase', realtime: false }) } });
  assert.equal(w.kit._internal.realtimeOff(), true, 'the kill switch is read from the same key the beat clients use');
  const w2 = makeWorld({ permission: 'default', storage: { fm_cloud_config_v1: JSON.stringify({ provider: 'supabase', realtime: true }) } });
  assert.equal(w2.kit._internal.realtimeOff(), false);
  const w3 = makeWorld({ permission: 'default', storage: { fm_cloud_config_v1: '{"provider":"supabase"' } });
  assert.equal(w3.kit._internal.realtimeOff(), false, 'broken json must not disable a feature silently');
}
console.log('PASS: a refused, unsupported or switched-off device ends up with nothing subscribed and nothing stored');

/* ------------------------------------------------------------------ 4. flags update the same row */
{
  const w = makeWorld({ permission: 'granted' });
  await w.kit.enable();
  w.calls.fetch.length = 0;
  w.calls.subscribe.length = 0;
  await w.kit.setFlags({ ledger: true });
  assert.equal(w.calls.subscribe.length, 0, 'turning one notice on must not mint a second subscription');
  assert.equal(w.calls.unsubscribe, 0);
  assert.equal(w.calls.fetch.length, 1, 'one call, with the new flags');
  const reg = w.calls.fetch[0];
  assert.equal(reg.url.endsWith('/aym_push_register'), true);
  assert.equal(reg.body.p_endpoint, 'https://push.test/device-77', 'the same endpoint, so the row is updated in place');
  assert.equal(reg.body.p_ledger, true);
  assert.equal(w.kit.prefs().ledger, true);
  // a device that is not subscribed yet stores the choice and defers the call
  const w2 = makeWorld({ permission: 'granted', noRegistration: true });
  const res = await w2.kit.setFlags({ reply: false });
  assert.equal(res.deferred, true);
  assert.equal(w2.calls.fetch.length, 0, 'nothing to update on a device with no subscription');
  assert.equal(w2.kit.prefs().reply, false, 'the choice is remembered for the next enable()');
}
console.log('PASS: setFlags reuses the endpoint, and defers quietly when there is no subscription yet');

/* ------------------------------------------------------------------ 5. sending is not this device s business to mute */
{
  const w = makeWorld({ permission: 'granted' });
  const a = await w.kit.send('new_request');
  assert.equal(a.ok, true);
  const sent = w.calls.fetch[0];
  assert.equal(sent.url, 'https://x.supabase.co/functions/v1/push-send');
  assert.equal(sent.method, 'POST');
  assert.equal(sent.headers.Authorization, 'Bearer tok-admin', 'the sender authenticates as the user, never with a privileged key');
  assert.deepEqual(sent.body, { kind: 'new_request', id: null, endpoint: '' }, 'v1.2.211: the device names its own endpoint (empty before a subscription exists) so the database can quiet exactly this device');
  const b = await w.kit.send('new_request');
  assert.deepEqual(plain(b), { skipped: 'cooldown' }, 'a second submission in the same window is one notice, not two');
  assert.equal(w.calls.fetch.length, 1);
  const c = await w.kit.send('reply', 'cccc0000-0000-4000-8000-00000000000a');
  assert.equal(c.ok, true, 'a different event is not blocked by another events cooldown');
  assert.deepEqual(w.calls.fetch[1].body, { kind: 'reply', id: 'cccc0000-0000-4000-8000-00000000000a', endpoint: '' }, 'the row id is what lets the database find the owner');
  const d = await w.kit.send('nonsense_kind');
  assert.equal(d.ok, true, 'an unknown kind is still just forwarded: the database is the one that refuses it');
  // the local switches stay off-triggers for other people:
  await w.kit.disable();
  assert.equal(w.kit.prefs().on, false, 'this device muted itself');
  const e = await w.kit.send('ledger');
  assert.equal(plain(e).ok, true, 'a muted device still reports what it did, or nobody would hear about it');
  console.log('PASS: one notice per event per window, and muting yourself does not mute whom you notify');

  const w2 = makeWorld({ permission: 'granted', noSession: true });
  assert.deepEqual(plain(await w2.kit.send('new_request')), { skipped: 'no-session' }, 'no session, no call at all');
  assert.equal(w2.calls.fetch.length, 0);
}

/* ------------------------------------------------------------------ 6. the offline path stays quiet */
{
  const w = makeWorld({ permission: 'granted' });
  w.world.fetch = async () => { throw new TypeError('Failed to fetch'); };
  const out = await w.kit.send('ledger');
  assert.deepEqual(plain(out), { error: 'unreachable' }, 'a network failure is a value, never an exception the caller has to catch');
  const w2 = makeWorld({ permission: 'granted' });
  w2.world.fetch = async () => new Response('<html>502 bad gateway', { status: 502 });
  const out2 = await w2.kit.send('reply', 'cccc0000-0000-4000-8000-00000000000a');
  assert.equal(out2.ok, false, 'a non-json error response is reported as not-ok, not thrown');
}

/* ------------------------------------------------------------------ 7. status() believes the database, not the cache */
{
  const w = makeWorld({ permission: 'granted', prefs: { this_device: true, devices: 3, role: 'party', reply: false, request: true, ledger: true } });
  const st = await w.kit.status();
  assert.equal(st.subscribed, true);
  assert.equal(st.devices, 3);
  assert.equal(st.role, 'party');
  assert.equal(st.flagsFromServer, true);
  assert.equal(st.reply, false, 'the stored choice wins over what this device remembers');
  assert.equal(st.ledger, true);
  assert.equal(w.calls.fetch[0].url, 'https://x.supabase.co/rest/v1/rpc/aym_push_prefs');
  assert.deepEqual(w.calls.fetch[0].body, { p_endpoint: 'https://push.test/device-77' }, 'and only the endpoint is asked about');

  const w2 = makeWorld({ permission: 'granted', prefs: { this_device: false, devices: 1, role: 'admin', reply: true, request: true, ledger: false } });
  const st2 = await w2.kit.status();
  assert.equal(st2.flagsFromServer, false, 'a subscription the database has never seen is not presented as a working one');
}

/* ------------------------------------------------------------------ 8. repair() re-does what the platform undid */
{
  const w = makeWorld({ permission: 'granted', subscribed: false, storage: { aym_push_prefs_v1: JSON.stringify({ on: true, reply: true, request: true, ledger: false, endpoint: 'https://push.test/device-77', at: Date.now() }) } });
  const out = await w.kit.repair();
  assert.equal(out.ok, true, 'the missing subscription is rebuilt');
  assert.equal(w.calls.subscribe.length, 1);
  assert.equal(w.calls.fetch.some((f) => f.url.includes('aym_push_register')), true, 'and re-registered, because the row was left behind');

  const w2 = makeWorld({ permission: 'granted', prefs: { this_device: false, devices: 0 } });
  w2.kit._internal.writePrefs({ on: true });
  const out2 = await w2.kit.repair();
  assert.equal(out2.ok, true, 'a row the database does not have triggers enable() again');

  const w3 = makeWorld({ permission: 'granted', prefs: { this_device: true, devices: 1 } });
  w3.kit._internal.writePrefs({ on: true });
  assert.deepEqual(plain(await w3.kit.repair()), { ok: true, thisDevice: true }, 'a healthy device repairs nothing, which is one small read and no writes');
  const w4 = makeWorld({ permission: 'granted' });
  assert.deepEqual(plain(await w4.kit.repair()), { skipped: true }, 'and a device that never opted in is left alone');
}

/* ------------------------------------------------------------------ 9. disable() takes the row with it */
{
  const w = makeWorld({ permission: 'granted' });
  const out = await w.kit.disable();
  assert.equal(out.ok, true);
  assert.equal(w.calls.unsubscribe, 1, 'the browser subscription goes away, not only the flag');
  const un = w.calls.fetch[0];
  assert.equal(un.url.endsWith('/aym_push_unregister'), true);
  assert.deepEqual(un.body, { p_endpoint: 'https://push.test/device-77' }, 'only this device is removed, the others stay');
  assert.equal(w.kit.prefs().on, false);
}

/* ------------------------------------------------------------------ 10. the in-app half */
{
  const w = makeWorld({});
  assert.equal(w.kit.alert('reply', 2), true);
  assert.deepEqual(plain(w.calls.vibrate), [[14, 45, 14]], 'a phone buzzes once');
  assert.deepEqual(plain(w.calls.badge), [2], 'and the icon shows the waiting count');
  const replyFreqs = w.calls.osc.map((o) => o.freq);
  assert.deepEqual(plain(replyFreqs), [659.25, 988.875], 'two notes a fifth apart, not a chord');
  const w2 = makeWorld({});
  w2.kit.alert('new_request', 0);
  const reqFreqs = w2.calls.osc.map((o) => o.freq);
  assert.notDeepEqual(plain(reqFreqs), plain(replyFreqs), 'an incoming request sounds different from an answer, which is the whole point of two tones');
  assert.deepEqual(plain(reqFreqs), [523.25, 392.4375]);
  assert.deepEqual(plain(w2.calls.badge), [0], 'a count of zero clears the badge instead of showing nothing');
  const w3 = makeWorld({ audioSuspended: true });
  w3.kit.chime('reply');
  assert.equal(w3.calls.osc.length, 2, 'a suspended context is resumed and the notes are still queued');
  const w4 = makeWorld({});
  delete w4.world.AudioContext;
  w4.world.webkitAudioContext = undefined;
  assert.equal(w4.kit.chime('reply'), false, 'no audio support is a false, not an exception on the users save path');
  console.log('PASS: chime, buzz and badge — two different tones, and every missing platform feature degrades to a no-op');
}

/* ------------------------------------------------------------------ 11. a tap forces the pull */
{
  const w = makeWorld({});
  w.kit._internal.pullAfterTap('reply');
  assert.deepEqual(plain(w.world.AYMPartyCloud.syncs), [[true, false]], 'a Party tap asks for a forced, non-silent pull');
  assert.equal(w.world._pulled, 1, 'and the Admin hook is called too, whoever is listening');
  assert.equal(w.world._events[0].type, 'aym-push-tap');
  assert.deepEqual(plain(w.world._events[0].detail), { kind: 'reply' });
  w.kit._internal.pullAfterTap('');
  assert.equal(w.world.AYMPartyCloud.syncs.length, 1, 'an unknown kind still pulls once, and does not double-notify');
  // through the service-worker message channel, which is how it really arrives: the module wires
  // this listener during its own load, because the page cannot wire it before the file has run
  const listener = w.world._swListeners && w.world._swListeners.message;
  assert.equal(typeof listener, 'function', 'the load-time boot installed the listener');
  const before = w.world._pulled;
  const syncsBefore = w.world.AYMPartyCloud.syncs.length;
  listener({ data: { type: 'aym-notify-tap', kind: 'ledger' } });
  assert.equal(w.world._pulled, before + 1, 'the message from sw.js reaches the same pull path');
  assert.equal(w.world.AYMPartyCloud.syncs.length, syncsBefore, 'a ledger tap does not force the Party pull twice');
  listener({ data: { type: 'aym-notify-tap', kind: 'reply' } });
  assert.equal(w.world.AYMPartyCloud.syncs.length, syncsBefore + 1, 'a reply tap does');
  listener({ data: { type: 'something-else' } });
  listener({ data: 'a string' });
  listener({});
  assert.equal(w.world._pulled, before + 2, 'any other message is ignored');
  const w5 = makeWorld({ permission: 'granted', storage: { aym_push_prefs_v1: JSON.stringify({ on: true, reply: true, request: true, ledger: false, endpoint: 'e', at: 1 }) }, subscribed: false });
  w5.world._swListeners.message({ data: { type: 'aym-notify-renew' } });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(w5.calls.subscribe.length, 1, 'a rotated subscription is renewed by the page, which is the only place with a session');
}

/* ------------------------------------------------------------------ 12. the module never touches data it should not
   Every fetch it can make is one of four fixed paths, so "no new door" can be checked by reading
   the file rather than by trusting the intent. */
{
  const w = makeWorld({ permission: 'granted' });
  for (const f of w.calls.fetch) assert.ok(/\/rest\/v1\/rpc\/aym_push_(register|unregister|prefs)$/.test(f.url.split('?')[0]) || /\/functions\/v1\/push-send$/.test(f.url), 'unexpected url: ' + f.url);
  const src = fs.readFileSync(path.join(ROOT, 'site/push-notify.js'), 'utf8');
  for (const forbidden of ['/rest/v1/aym_push_subscriptions', 'aym_cloud_ledger_snapshots', 'aym_party_requests?', 'aym_party_forms?', 'service_role', 'SUPABASE_SERVICE'])
    assert.ok(!src.includes(forbidden), 'the client must never reference ' + forbidden);
  assert.match(src, /applicationServerKey: urlB64ToBytes\(VAPID_PUBLIC_KEY\)/);
  assert.match(src, /aym_push_recipients/ , 'the file says out loud that the recipient list is not its business');
  console.log('PASS: the client speaks to four fixed endpoints and to no table of its own');
}


/* ------------------------------------------------------------------ 12. the pages actually wire it up
   A pin here is only worth what the region it looks at is worth, so each one grabs a named
   function body first — "somewhere in index.html" would pass even if the call sat in the wrong
   handler, which is exactly the mistake these files have made before. */
{
  const bodyOf = (src, name, until) => {
    const at = src.indexOf(name);
    assert.ok(at >= 0, 'missing ' + name);
    const end = until ? src.indexOf(until, at) : src.indexOf('\n  };', at);
    assert.ok(end > at, 'unterminated ' + name);
    return src.slice(at, end);
  };

  const party = fs.readFileSync(path.join(ROOT, 'site/party-cloud.js'), 'utf8');
  for (const [fn, needle, why] of [
    ['api.submitPartyRequest=', "partyPushSend('new_request')", 'a Party request must wake the Admin devices'],
    ['api.submitPartyForm=', "partyPushSend('party_form_new', result)", 'a Party loan or guarantor form announces itself, with its row id'],
    ['api.updateAdminPartyForm=', "partyPushSend('party_form_decision', id)", 'a decision wakes that one Party member, and says it is a decision'],
    ['api.updateAdminPartyRequest=', "partyPushSend('reply', id)", 'and so must a request status change'],
  ]) {
    const body = bodyOf(party, fn, '\n    };');
    assert.ok(body.includes(needle), why + ' — ' + fn);
  }
  assert.match(party, /window\.aymPushPartyCreds = function \(\)[\s\S]{0,500}partyAuthRead\(\)/, 'the Party half lends the tab-scoped portal session, and only that');
  assert.match(party, /notifyCreds: window\.aymPushPartyCreds/, 'exported for the console, so a quiet phone can be diagnosed');
  assert.ok(bodyOf(party, 'if (statusChanged && !silent)', '}').includes("partyPushKnock('reply')"), 'an answer heard in this tab still chimes');

  const html = fs.readFileSync(path.join(ROOT, 'site/index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(ROOT, 'site/modules/registry.js'), 'utf8') + '</script>');
/* ns2026-topnav block moved into modules/ns2026-topnav-js.js (slice 19). */
const tnSrc = html + '\n' + fs.readFileSync(path.join(ROOT, 'site/modules/ns2026-topnav-js.js'), 'utf8');
  const handlers = handlersModule; const table = handlers.handlersTable(html + '\n' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'delegated-events-i18n.js'), 'utf8'));
  const admin = bodyOf(tnSrc, 'window.aymPushAdminCreds = function', '\n  };');
  assert.match(admin, /cloudCfg\.provider !== 'supabase'/, 'no creds, no push, on a JSONBin or server device');
  assert.match(admin, /supabaseLoadSession\(\)/, 'the Admin accessor reads the session the cloud panel already keeps');
  assert.ok(!/access_token\s*,\s*$/.test(admin) && admin.includes('token: sess.access_token'), 'it hands over the access token and nothing else');
  /* CSP પછી `onchange=` markup પર નથી — ટેબલમાં છે. નિયમ એ જ: દરેક સ્વિચ પોતાનો
     handler બોલાવે (એટલે `this` એ સ્વિચ જ રહે). */
  const pushRow = html.match(/<input type="checkbox" id="cloudPushNotify"[^>]*>/);
  assert.ok(pushRow && /toggleCloudPushNotify\s*\(\s*this\s*\)/.test(handlers.codeOf(pushRow[0], table)), 'the master switch exists and names its handler');
  const ledgerRow = html.match(/<input type="checkbox" id="cloudPushLedger"[^>]*>/);
  assert.ok(ledgerRow && /toggleCloudPushLedger\s*\(\s*this\s*\)/.test(handlers.codeOf(ledgerRow[0], table)), 'the ledger opt-in is a switch of its own');
  assert.match(html, /<script src="\.\/push-notify\.js\?v=push-notify-1"><\/script>\n<script src="\.\/party-cloud\.js\?v=party-chat-cas-\d+">/, 'the module loads before the code that calls it');
  const drain = bodyOf(tnSrc, 'async function nsBeatDrain(scope)', '\n  }');
  assert.ok(drain.includes("kit.alert('new_request'"), 'a Party beat chimes in the open tab');
  const push = bodyOf(html, 'LedgerFeatures.cloud.syncPushToCloud = async function', '\n};');
  assert.ok(push.includes("aymPushNotify.send(peLedgerOp === 'add' ? 'ledger_add' : peLedgerOp === 'edit' ? 'ledger_edit' : 'ledger')"), 'a ledger save tells the other Admin devices — with the add-vs-edit kind named (v1.2.211)');
  assert.ok(bodyOf(html, 'LedgerFeatures.cloud.toggleRealtimeSync = function', '\n};').includes('aymCloudPushPaint'), 'the existing switch still repaints, and the push rows ride on updateCloudUI');
  assert.ok(html.includes("if (typeof window.aymPushPaint === 'function') window.aymPushPaint()"), 'the rows are painted from the browser and the database, not from a guess');

  const req = fs.readFileSync(path.join(ROOT, 'site/party-requests.js'), 'utf8');
  assert.ok(bodyOf(req, 'async function showPartyMyStatus()', '\n  }').includes('mountPartyNotifySwitch(wrap)'), 'the Party switch lives on the card the notice is about');
  assert.ok(bodyOf(req, 'async function refreshAdminInboxCount()', '\n  }').includes('window.aymPushNotify.badge(pending + open)'), 'the waiting count goes on the icon');
  assert.ok(bodyOf(req, 'async function showAdminInbox(embeddedWrap)', '\n  }').includes('window.aymPushNotify.badge(0)'), 'and comes off when the Admin looks at them');

  const sw = fs.readFileSync(path.join(ROOT, 'site/sw.js'), 'utf8');
  // The cache name must carry the CURRENT version, read from package.json, so a
  // release can never leave the shell cached under the previous build. Pinning a
  // literal here only moved the drift into the test.
  const appVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  assert.ok(
    sw.includes("const CACHE_NAME = CACHE_PREFIX + 'v" + appVersion),
    'the service-worker cache name must carry v' + appVersion + ' so the shell is re-cached for this build'
  );
  assert.ok(sw.includes("'./push-notify.js'"), 'the module is part of the app shell');
  const pushHandler = bodyOf(sw, "self.addEventListener('push', (event) => {", '\n});');
  assert.ok(pushHandler.includes('event.data.json()') && pushHandler.includes('catch (_) { payload = {}; }'), 'a malformed payload is dropped, not shown as junk');
  assert.ok(pushHandler.includes('tag') && pushHandler.includes('showNotification'), 'one replaceable notice per kind');
  assert.ok(!/fetch\(/.test(pushHandler), 'the push handler reads nothing');
  const click = bodyOf(sw, "self.addEventListener('notificationclick', (event) => {", '\n});');
  assert.ok(click.includes('event.notification.close()'), 'tapping dismisses it');
  assert.ok(click.includes("'aym-notify-tap'") && click.includes('client.postMessage'), 'and hands the pull to the page');
  assert.ok(click.includes('openWindow'), 'with nothing open it opens the app');
  assert.ok(!/fetch\(/.test(click) && !/aym_sync_beat/.test(click), 'the worker never reads the beat table itself');
  assert.match(sw, /addEventListener\('pushsubscriptionchange'/, 'a rotated subscription is announced to the page');
  console.log('PASS: the pages, the Party client and the worker are wired to the module, each in its own handler');
}

console.log('PASS: push-notify (client) — the module and every page that uses it');
