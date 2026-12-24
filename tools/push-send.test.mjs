// Behaviour tests for the push sender (supabase/functions/push-send), mocked network, no Deno.
// The important assertions are the boring ones: who is told is decided by the database and not by
// the request body, the bytes that reach a push service decrypt to a sentence with no figures in
// it, and a dead subscription is reported instead of retried forever.
// Run: node tools/push-send.test.mjs   (Node 22.7+)
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadEdgeFunction, REPO_ROOT } from './lib/load-edge-function.mjs';

const root = REPO_ROOT;

/* ---------------------------------------------------------------- fake environment */
// A throwaway VAPID pair for the test; the shipped project has its own in the secrets store.
const vapid = crypto.createECDH('prime256v1');
vapid.setPrivateKey(Buffer.from('0b1c2d3e4f5061728394a5b6c7d8e9f0112233445566778899aabbccddeeff00', 'hex'));
const VAPID_PUBLIC = vapid.getPublicKey('buffer').toString('base64url');
const VAPID_PRIVATE = vapid.getPrivateKey('buffer').toString('base64url');

const env = {
  SUPABASE_URL: 'https://x.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'svc',
  SUPABASE_ANON_KEY: 'pub',
  VAPID_PUBLIC_KEY: VAPID_PUBLIC,
  VAPID_PRIVATE_KEY: VAPID_PRIVATE,
  VAPID_SUBJECT: 'https://example.org/aym',
  AYM_ALLOWED_ORIGINS: 'https://aym14.github.io',
};
globalThis.Deno = { env: { get: (k) => env[k] } };
const ns = await loadEdgeFunction('push-send');
const handler = ns.handler;

/* ---------------------------------------------------------------- fake Supabase + push service */
const CALLER = 'party-uid-1';
const rowsFixture = [];
let rpcCalls = [];
let failedCalls = [];
let providerCalls = [];
let providerStatus = '201';
let authOk = true;
let ipSeq = 0;

// the subscriber's own key material: the test plays the browser, so it can open what the sender sent
const ua = crypto.createECDH('prime256v1');
ua.setPrivateKey(Buffer.from('404e4d4c4b4a494847464544434241400102030405060708090a0b0c0d0e0f10', 'hex'));
const UA_PUB = ua.getPublicKey('buffer').toString('base64url');
const UA_AUTH = Buffer.from('112233445566778899aabbccddeeff00', 'hex').toString('base64url');

globalThis.fetch = async (u, opts = {}) => {
  const url = String(u);
  if (url.includes('/auth/v1/user')) {
    const header = String(opts.headers && opts.headers.Authorization || '');
    if (!authOk || header !== 'Bearer ' + CALLER) return new Response(JSON.stringify({ message: 'invalid JWT' }), { status: 401 });
    return new Response(JSON.stringify({ id: CALLER, email: 'party-a6a85129@login.aym.invalid', email_confirmed_at: 'x' }));
  }
  if (url.includes('/rest/v1/rpc/aym_push_recipients')) {
    rpcCalls.push({ url, headers: opts.headers, body: JSON.parse(opts.body || '{}') });
    return new Response(JSON.stringify(rowsFixture), { status: 200 });
  }
  if (url.includes('/rest/v1/rpc/aym_push_failed')) {
    failedCalls.push(JSON.parse(opts.body || '{}'));
    return new Response('null', { status: 200 });
  }
  if (url.startsWith('https://push.test/')) {
    const body = Buffer.from(await new Response(opts.body).arrayBuffer());
    providerCalls.push({ url, headers: opts.headers, body, redirect: opts.redirect });
    if (providerStatus === 'throw') throw new Error('socket hang up');
    return new Response(providerStatus === '201' ? '' : 'nope', { status: Number(providerStatus) });
  }
  throw new Error('unexpected fetch in test: ' + url);
};

async function post(body, headers = {}) {
  return handler(new Request('https://x.supabase.co/functions/v1/push-send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.' + (++ipSeq), ...headers },
    body: JSON.stringify(body),
  }));
}

function resetRows(n) {
  rowsFixture.length = 0;
  for (let i = 0; i < n; i++) {
    rowsFixture.push({
      sub_id: 'aaaa0000-0000-4000-8000-00000000000' + (i % 10),
      endpoint: 'https://push.test/device-' + i,
      p256dh: UA_PUB, auth_secret: UA_AUTH,
      title: 'પાર્ટીની નવી વિનંતી',
      body: 'પાર્ટી તરફથી નવી વિનંતી આવી છે. "પાર્ટી અરજીઓ" tile માં જુઓ.',
    });
  }
}

const bearer = { authorization: 'Bearer ' + CALLER };

/* ---------------------------------------------------------------- 1. the doors */
let r = await handler(new Request('https://x.supabase.co/functions/v1/push-send', { method: 'GET' }));
assert.equal(r.status, 405);
r = await handler(new Request('https://x.supabase.co/functions/v1/push-send', { method: 'OPTIONS', headers: { Origin: 'https://aym14.github.io' } }));
assert.equal(r.status, 200);
assert.equal(r.headers.get('access-control-allow-origin'), 'https://aym14.github.io', 'only the app origin is allowed');
r = await handler(new Request('https://x.supabase.co/functions/v1/push-send', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }));
assert.equal(r.headers.get('access-control-allow-origin'), null, 'another origin gets no CORS grant');
r = await post({ kind: 'new_request' }, { Origin: 'https://evil.example' });
assert.equal(r.status, 401, 'a foreign origin still needs a session of its own');
r = await post({ kind: 'new_request' });
assert.deepEqual(await r.json(), { error: 'unauthorized' }, 'a call with no session is refused before any network use');
assert.equal(r.status, 401);
authOk = false;
r = await post({ kind: 'new_request' }, bearer);
assert.equal(r.status, 401, 'a token the auth server rejects is refused');
assert.equal(rpcCalls.length, 0, 'a caller that is not who it says must not reach the recipient lookup');
authOk = true;

r = await post({ kind: 'all_my_data' }, bearer);
assert.equal(r.status, 400);
assert.equal((await r.json()).error, 'bad_kind');
r = await post({ kind: 'reply' }, bearer);
assert.equal(r.status, 400);
assert.equal((await r.json()).error, 'reply_needs_id', 'an answer without a row id cannot name a recipient');
r = await post({ kind: 'reply', id: 'not-a-uuid' }, bearer);
assert.equal((await r.json()).error, 'reply_needs_id', 'a row id has to look like one before it is passed on');
r = await post({ kind: 'party_form_new' }, bearer);
assert.equal(r.status, 400);
assert.equal((await r.json()).error, 'form_needs_id', 'a submitted application cannot be announced without its row');
r = await post({ kind: 'party_form_decision', id: 'not-a-uuid' }, bearer);
assert.equal((await r.json()).error, 'form_needs_id', 'and a decision needs the same honest id');
console.log('PASS: push-send refuses without a session, without a valid kind, and without a row id');

/* ---------------------------------------------------------------- 2. an unset VAPID pair is a clear 501 */
const keepPublic = env.VAPID_PUBLIC_KEY;
delete env.VAPID_PUBLIC_KEY;
r = await post({ kind: 'new_request' }, bearer);
assert.equal(r.status, 501);
assert.equal((await r.json()).error, 'push_not_configured');
env.VAPID_PUBLIC_KEY = keepPublic;
console.log('PASS: push-send says "set the VAPID secrets" instead of failing silently');

/* ---------------------------------------------------------------- 3. who is told comes from the database */
resetRows(2);
r = await post({ kind: 'new_request' }, bearer);
assert.equal(r.status, 200);
const body1 = await r.json();
assert.deepEqual(body1, { ok: true, kind: 'new_request', recipients: 2, sent: 2, dead: 0, failed: 0, skipped: 0 });
assert.equal(providerCalls.length, 2, 'one PUT per row the database returned');
assert.deepEqual(rpcCalls[0].body, { p_kind: 'new_request', p_id: null, p_endpoint: null }, 'the lookup is called with the event and the sender-exclusion hint, nothing else');
assert.equal(rpcCalls[0].headers.Authorization, 'Bearer ' + CALLER, 'the lookup runs as the caller, so auth.uid() is the caller');
assert.match(rpcCalls[0].url, /\/rest\/v1\/rpc\/aym_push_recipients$/);
assert.equal(failedCalls.length, 0, 'a delivered notice is not a failure');

// a caller that tries to name its own recipients, or write its own copy, changes nothing
providerCalls.length = 0; rpcCalls.length = 0;
r = await post({
  kind: 'new_request', id: 'aaaa1111-0000-4000-8000-000000000001',
  recipients: [{ endpoint: 'https://push.test/victim', title: 'MONEY', body: '₹ 99,99,999' }],
  title: '₹ 99,99,999', body: '₹ 99,99,999', to: 'victim', organization_id: 'other-org',
}, bearer);
assert.equal(r.status, 200);
assert.deepEqual(rpcCalls[0].body, { p_kind: 'new_request', p_id: null, p_endpoint: null }, 'the body is not a channel for recipients or copy');
assert.equal(providerCalls.length, 2, 'still only the rows the database returned');
assert.ok(!providerCalls.some((c) => c.url.includes('victim')), 'an endpoint named by the caller is never contacted');
console.log('PASS: recipients, title and body all come from the database, never from the request');

/* ---------------------------------------------------------------- 4. what the push service can read */
{
  const call = providerCalls[0];
  assert.equal(call.headers['Content-Encoding'], 'aes128gcm');
  assert.equal(call.headers['TTL'], '3600');
  assert.equal(call.headers['User-Agent'], 'aym-smart-ledger-push/1');
  const auth = String(call.headers.Authorization);
  const m = auth.match(/^vapid t=([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+), k=([A-Za-z0-9_-]+)$/);
  assert.ok(m, 'Authorization is "vapid t=<jwt>, k=<key>": ' + auth.slice(0, 46));
  const [ , head64, claims64, sig64, keySent ] = m;
  assert.equal(keySent, VAPID_PUBLIC, 'k= is the project public key the browser was given');
  assert.deepEqual(JSON.parse(Buffer.from(head64, 'base64url').toString('utf8')), { alg: 'ES256', typ: 'JWT' });
  const claims = JSON.parse(Buffer.from(claims64, 'base64url').toString('utf8'));
  const now = Math.floor(Date.now() / 1000);
  assert.equal(claims.aud, 'https://push.test', 'the audience is the push service origin, not anything else');
  assert.equal(claims.sub, 'https://example.org/aym', 'and the contact address is the configured subject');
  assert.ok(claims.exp > now && claims.exp - now <= 43200, 'exp is a horizon, not an hourglass: ' + (claims.exp - now) + 's');
  // a push service checks exactly this: the raw ES256 signature over "<header>.<claims>"
  const vapidKey = await crypto.subtle.importKey('raw', Buffer.from(VAPID_PUBLIC, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const okSig = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vapidKey, Buffer.from(sig64, 'base64url'), Buffer.from(head64 + '.' + claims64));
  assert.ok(okSig, 'the VAPID signature verifies (a push service would accept it)');
}

async function openPayload(encrypted, receiverPriv, receiverAuth) {
  const salt = encrypted.subarray(0, 16);
  const rs = encrypted.readUInt32BE(16);
  const idLen = encrypted[20];
  assert.equal(rs, 4096, 'record size');
  assert.equal(idLen, 65, 'a raw P-256 point follows');
  const asPublic = encrypted.subarray(21, 21 + idLen);
  const ciphertext = encrypted.subarray(21 + idLen);
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(Buffer.from(receiverPriv || ua.getPrivateKey('buffer').toString('base64url'), 'base64url'));
  const shared = ecdh.computeSecret(asPublic);
  const authSecret = Buffer.from(receiverAuth || UA_AUTH, 'base64url');
  /* An independent reader, written from the RFC rather than from the sender: this is what a
     browser does with the bytes, so matching it is the proof the payload is well formed. */
  const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
  const expand = (prk, label, len) => hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: ' + label + '\0'), Buffer.from([1])])).subarray(0, len);
  const icek = hmac(hmac(authSecret, shared), Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), asPublic, Buffer.from([1])])).subarray(0, 32);
  const prk = hmac(salt, icek);
  const cekKey = expand(prk, 'aes128gcm', 16);
  const nonce = expand(prk, 'nonce', 12);
  const decipher = crypto.createDecipheriv('aes-128-gcm', cekKey, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const plain = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);
  assert.equal(plain[plain.length - 1], 2, 'the last-record delimiter is there for the browser to strip');
  return JSON.parse(plain.subarray(0, plain.length - 1).toString('utf8'));
}

for (const call of providerCalls) {
  const payload = await openPayload(call.body);
  assert.deepEqual(Object.keys(payload).sort(), ['b', 'g', 'k', 't', 'ts']);
  assert.equal(payload.k, 'new_request');
  assert.equal(payload.t, 'પાર્ટીની નવી વિનંતી');
  assert.equal(payload.b, 'પાર્ટી તરફથી નવી વિનંતી આવી છે. "પાર્ટી અરજીઓ" tile માં જુઓ.');
  assert.match(payload.g, /^aym-new_request-[0-9a-f-]{8}$/);
  const text = payload.t + ' ' + payload.b;
  assert.ok(!/₹|\d/.test(text), 'no amount and no digit in what the push service can read: ' + text);
  assert.ok(text.length < 200);
}
console.log('PASS: the encrypted body decrypts to the fixed sentence, with no figure in it');
/* ------------------------------------------------- 3b. the sender-exclusion endpoint (v1.2.211) */
// the sender may name its own endpoint so the database can leave exactly the saving device
// quiet: it reaches the lookup untouched when it looks like a url, and is dropped when it
// does not. It is only ever an exclusion against the caller's own rows - the rows delivered
// are still the ones the database returned.
providerCalls.length = 0; rpcCalls.length = 0;
r = await post({ kind: 'ledger_add', endpoint: 'https://push.test/self-ep' }, bearer);
assert.equal(r.status, 200);
assert.deepEqual(rpcCalls[0].body, { p_kind: 'ledger_add', p_id: null, p_endpoint: 'https://push.test/self-ep' },
  'ledger_add is a valid kind and the endpoint hint rides along');
providerCalls.length = 0; rpcCalls.length = 0;
r = await post({ kind: 'ledger_edit', endpoint: 'http://insecure.test/ep' }, bearer);
assert.equal(r.status, 200);
assert.equal(rpcCalls[0].body.p_endpoint, null, 'a non-https endpoint is dropped, not forwarded');
assert.deepEqual(rpcCalls[0].body, { p_kind: 'ledger_edit', p_id: null, p_endpoint: null });
console.log('PASS: ledger_add / ledger_edit and the sender-exclusion endpoint behave');

/* ---------------------------------------------------------------- 5. an oversized or junk row is refused, not half-sent */
providerCalls.length = 0;
resetRows(1);
rowsFixture[0].body = 'બ' .repeat(4000);
r = await post({ kind: 'new_request' }, bearer);
assert.equal(r.status, 200);
assert.deepEqual(await r.json(), { ok: true, kind: 'new_request', recipients: 1, sent: 0, dead: 0, failed: 1, skipped: 0 }, 'a payload too big for one record is a failure, not a silent truncation');
assert.equal(providerCalls.length, 0);
assert.deepEqual(failedCalls, [{ p_sub: rowsFixture[0].sub_id, p_gone: false }], 'and it counts against the device');
failedCalls.length = 0;

rowsFixture.length = 0;
rowsFixture.push({ sub_id: 'bbbb0000-0000-4000-8000-000000000001', endpoint: 'http://push.test/insecure', p256dh: UA_PUB, auth_secret: UA_AUTH, title: 'x', body: 'y' });
rowsFixture.push({ sub_id: 'bbbb0000-0000-4000-8000-000000000002', endpoint: 'https://169.254.169.254/latest/meta-data', p256dh: UA_PUB, auth_secret: UA_AUTH, title: 'x', body: 'y' });
rowsFixture.push({ sub_id: 'bbbb0000-0000-4000-8000-000000000003', endpoint: 'https://push.test/device-broken-keys', p256dh: 'junk', auth_secret: 'junk', title: 'x', body: 'y' });
r = await post({ kind: 'new_request' }, bearer);
assert.deepEqual(await r.json(), { ok: true, kind: 'new_request', recipients: 3, sent: 0, dead: 0, failed: 1, skipped: 2 }, 'plain http and the link-local metadata address are never dialed');
assert.equal(providerCalls.length, 0, 'a row with unusable keys is dropped before anything leaves the function');
assert.equal(failedCalls.length, 1, 'and it is counted, so eight of them retire the row instead of retrying forever');
assert.equal(failedCalls[0].p_sub, 'bbbb0000-0000-4000-8000-000000000003');
assert.ok(failedCalls[0].p_gone === false, 'a broken key is not the device saying goodbye');
failedCalls.length = 0;
console.log('PASS: plain-http, link-local and broken-key rows never make the sender dial out')

/* ---------------------------------------------------------------- 6. gone subscriptions are deleted, not counted */
providerStatus = '410';
resetRows(3);
r = await post({ kind: 'new_request' }, bearer);
assert.deepEqual(await r.json(), { ok: true, kind: 'new_request', recipients: 3, sent: 0, dead: 3, failed: 0, skipped: 0 });
assert.equal(failedCalls.length, 3);
assert.ok(failedCalls.every((c) => c.p_gone === true), '404/410 means "forget this device"');
failedCalls.length = 0;

providerStatus = '429';
r = await post({ kind: 'new_request' }, bearer);
assert.equal((await r.json()).failed, 3);
assert.ok(failedCalls.every((c) => c.p_gone === false), 'a provider that is merely busy must not unsubscribe anybody');
failedCalls.length = 0;

providerStatus = 'throw';
r = await post({ kind: 'new_request' }, bearer);
assert.equal((await r.json()).failed, 3, 'a socket error is a failure, and it is still reported');
assert.equal(failedCalls.length, 3);
failedCalls.length = 0;
providerStatus = '201';
console.log('PASS: 410 drops the device, 429 and transport errors only count');

/* ---------------------------------------------------------------- 7. one reply row, one member, and no authority of its own */
providerCalls.length = 0;
rpcCalls.length = 0;
failedCalls.length = 0;
resetRows(2);
r = await post({ kind: 'reply', id: 'cccc0000-0000-4000-8000-00000000000a' }, bearer);
assert.equal((await r.json()).sent, 2);
assert.deepEqual(rpcCalls[rpcCalls.length - 1].body, { p_kind: 'reply', p_id: 'cccc0000-0000-4000-8000-00000000000a', p_endpoint: null }, 'the row id is passed through so the database can find its owner');
r = await post({ kind: 'ledger' }, bearer);
assert.deepEqual(rpcCalls[rpcCalls.length - 1].body, { p_kind: 'ledger', p_id: null, p_endpoint: null });
r = await post({ kind: 'party_form_new', id: 'dddd0000-0000-4000-8000-00000000000b' }, bearer);
assert.deepEqual(rpcCalls[rpcCalls.length - 1].body, { p_kind: 'party_form_new', p_id: 'dddd0000-0000-4000-8000-00000000000b', p_endpoint: null },
  'the submitted application names its own row, so the database can find its owner');
r = await post({ kind: 'party_form_decision', id: 'eeee0000-0000-4000-8000-00000000000c' }, bearer);
assert.deepEqual(rpcCalls[rpcCalls.length - 1].body, { p_kind: 'party_form_decision', p_id: 'eeee0000-0000-4000-8000-00000000000c', p_endpoint: null },
  'and a decision does the same');

// the database refusing a caller (wrong role, other organization) is surfaced, not swallowed
rpcCalls.length = 0;
const dialedBefore = providerCalls.length;
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, opts = {}) => {
  if (String(u).includes('aym_push_recipients')) return new Response(JSON.stringify({ message: 'aym_push: caller is not an active Admin', code: '42501', hint: null, details: null }), { status: 400 });
  return realFetch(u, opts);
};
r = await post({ kind: 'reply', id: 'cccc0000-0000-4000-8000-00000000000a' }, bearer);
assert.equal(r.status, 400);
const denied = await r.json();
assert.equal(denied.error, 'not_allowed');
assert.match(denied.message, /not an active Admin/, 'the database reason is passed through so the app can say something true');
assert.equal(providerCalls.length, dialedBefore, 'nothing is sent when the lookup refuses');
globalThis.fetch = async (u, opts = {}) => {
  if (String(u).includes('aym_push_recipients')) return new Response(JSON.stringify({ message: 'permission denied for function aym_push_recipients', code: '42501' }), { status: 401 });
  return realFetch(u, opts);
};
r = await post({ kind: 'new_request' }, bearer);
assert.equal(r.status, 403, 'a caller whose grants do not include the lookup is told 403');
globalThis.fetch = realFetch;
console.log('PASS: the sender carries no authority of its own — the database decides, and its refusal is what the app sees');

/* ---------------------------------------------------------------- 8. fan-out cap and flood window */
resetRows(40);
providerCalls.length = 0;
r = await post({ kind: 'ledger' }, bearer);
assert.equal((await r.json()).recipients, 30, 'one save never addresses more than 30 devices');
assert.equal(providerCalls.length, 30, 'and every one of them is a real attempt');

const flood = () => handler(new Request('https://x.supabase.co/functions/v1/push-send', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.77', authorization: 'Bearer ' + CALLER },
  body: JSON.stringify({ kind: 'ledger' }),
}));
let refusedAt = 0;
for (let i = 1; i <= 46; i++) {
  const rr = await flood();
  if (rr.status === 429) {
    assert.deepEqual(await rr.json(), { error: 'too_many_requests' });
    refusedAt = i;
    break;
  }
}
assert.equal(refusedAt, 41, 'the same address is limited after 40 calls a minute');
providerCalls.length = 0;
failedCalls.length = 0;
await flood();
assert.equal(providerCalls.length, 0, 'a refused call sends nothing at all');
console.log('PASS: the fan-out is capped at 30 devices, and the 41st call in a minute does no work');

/* ---------------------------------------------------------------- 9. the reference vectors of the crypto */
{
  const { encryptPush, isPublicPushEndpoint } = ns;
  const b64u = (b) => Buffer.from(b).toString('base64url');
  const plaintext = JSON.stringify({ k: 'reply', t: 'એડમિનનો જવાબ', b: 'તમારી વિનંતી પર એડમિનનો જવાબ આવ્યો છે. "મારી અરજીઓની સ્થિતિ" માં જુઓ.', g: 'aym-reply-11111111', ts: 1780000000000 });
  // Known-answer vector produced once by the reference implementation (npm http_ece 1.2.1, MIT)
  // with exactly these inputs: a pinned sender key, a pinned salt, aes128gcm, rs 4096, no padding.
  // If the key schedule or the header layout in index.ts drifts, this comparison stops matching —
  // which is the whole point: the sender is hand-written to avoid a dependency, not to avoid a check.
  const KAT = {
    asPrivate: 'AQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyA',
    asPublic: 'BFFcPW6545a5BNP-yn9U_c0MwemXvzddylFa0KbDtANfRTa-OlDzGPv5pUdZAqIhUCvvDVfgjFOyzApW8X2fk1Q',
    salt: 'QUJDREVGR0hJSktMTU5PUA',
    // the subscriber half the vector was made against, so the test can open it too
    uaPrivate: 'ISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0-P0A',
    uaPublic: 'BB8UAUa_sbJR-E9N2-DUzc_Xev2YSpUg41eUAh-DErue7JlaCLH6dwTfPcwLUKlmUmP7dxH5X5-KRJxQluR8iSs',
    uaAuth: 'UVJTVFVWV1hZWltcXV5fYA',
    expected: 'QUJDREVGR0hJSktMTU5PUAAAEABBBFFcPW6545a5BNP+yn9U/c0MwemXvzddylFa0KbDtANfRTa+OlDzGPv5pUdZAqIhUCvvDVfgjFOyzApW8X2fk1ThBAHXSmT5AMvA5QeukHVVt/33qXwUTvnd/5lWiJtAAPTw7ZdtUTXNNqil/AGfhmZUlDRxCiUgm0Sb0I/gQj4aR+FrfGTcgdNUadFW3Z6vjsZUg7qY83byFnQ30HRPT6pfnio2qsFQnNF4I+TLyZRhNLTWiZmxDbRPrT81c9QRemK2SB5cwjERvvrEXcKOJPMgPjLInxBDApfyGNdMY6Ytyon314C53vUvkm/MsUZ4lh2B39nEwEBhaQEf0f9n9zSl7j0zua2ykLhVos3mgmgfpKieNZi3fg8otWRWc4PJeLBGOzC8EqQ1BQGDlyy5iwLu3dspnRIvAJRW4Q9vf3Q29CtxpkCOQLrhMoB7JQCK+KH0DTN4KWc7gsQIBx0IH3N8QPpgx49NtlhvsO0A',
  };
  const x = Buffer.from(KAT.asPublic, 'base64url').subarray(1, 33).toString('base64url');
  const y = Buffer.from(KAT.asPublic, 'base64url').subarray(33, 65).toString('base64url');
  const sealed = await encryptPush(KAT.uaPublic, KAT.uaAuth, plaintext, {
    salt: Buffer.from(KAT.salt, 'base64url'),
    privateKeyJwk: { kty: 'EC', crv: 'P-256', x, y, d: KAT.asPrivate },
  });
  assert.equal(Buffer.from(sealed.body).toString('base64'), KAT.expected, 'byte-for-byte identical to the reference encryptor');
  assert.deepEqual(Object.keys(await openPayload(Buffer.from(sealed.body), KAT.uaPrivate, KAT.uaAuth)).sort(), ['b', 'g', 'k', 't', 'ts'], 'and the pinned receiver opens it');
  console.log('PASS: aes128gcm output matches the reference implementation byte for byte');

  /* the real push services must keep passing, since the guard is hand-written arithmetic now
     rather than one regex - the three provider hosts below are what a subscription really holds */
  for (const good of ['https://fcm.googleapis.com/fcm/send/abc', 'https://notify.example.co.uk/1/x',
    'https://web.push.apple.com/3eYxQ7', 'https://updates.push.services.mozilla.com/wpush/v2/aa.bb',
    'https://notify.android.com/_/Fcm/push/tokens/abc',
    'https://172.4.5.6/x'])
    assert.equal(isPublicPushEndpoint(good), true, 'must accept ' + good);
  // 172.4.x is public and belongs in the list above, not here: only 172.16-172.31 is private
  for (const bad of ['http://x.test/a', 'https://localhost/a', 'https://10.0.0.5/a', 'https://127.0.0.1/a',
    'https://192.168.0.9/x', 'https://172.20.5.5/x', 'https://172.31.255.1/x', 'https://0.0.0.0/x',
    'https://10./x', 'https://svc.local/x', 'https://[::1]/a', 'https://[fd00::21]/a',
    'https://169.254.169.254/latest/meta-data', 'https://a@b.test/c', 'ftp://x.test', '', 'x'])
    assert.equal(isPublicPushEndpoint(bad), false, 'must refuse ' + bad);
  console.log('PASS: endpoint guard');
}

/* ---------------------------------------------------------------- redirects are not followed
   isPublicPushEndpoint() vets the URL we were given. Without `redirect: 'manual'`
   a 302 from an attacker's endpoint would make a SECOND request to a host that was
   never vetted - including 169.254.169.254, the address the guard exists to block.
   The assertion is on the option the sender passes, because Node's fetch would
   happily follow it and the test mock cannot model that. */
{
  resetRows(1);
  providerStatus = '302';
  try {
    await post({ kind: 'new_request' }, bearer);
  } finally {
    providerStatus = '201';
  }
  const delivery = providerCalls[providerCalls.length - 1];
  assert.ok(delivery, 'the sender must attempt a delivery');
  assert.equal(delivery.redirect, 'manual',
    'delivery must pass redirect: manual so a 30x cannot move the request to an unvetted host');
  console.log('PASS: a redirect is a failed delivery, never a second request');
}

/* ---------------------------------------------------------------- no publishable-key fallback
   The old chain ended in SUPABASE_ANON_KEY, so a project missing the service-role
   secret silently downgraded: every push then died at aym_push_failed (service_role
   only) with an opaque 403. It must say so instead. */
{
  const saved = env.SUPABASE_SERVICE_ROLE_KEY;
  const savedSecretKeys = env.SUPABASE_SECRET_KEYS;
  delete env.SUPABASE_SERVICE_ROLE_KEY;
  delete env.SUPABASE_SECRET_KEYS;
  env.SUPABASE_ANON_KEY = 'publishable-but-useless-here';
  let body; let status;
  try {
    const response = await handler(new Request('https://f/', {
      method: 'POST',
      headers: { authorization: 'Bearer tok', 'x-forwarded-for': '1.2.3.5' },
      body: JSON.stringify({ kind: 'new_request' }),
    }));
    body = await response.json();
    status = response.status;
  } finally {
    env.SUPABASE_SERVICE_ROLE_KEY = saved;
    if (savedSecretKeys !== undefined) env.SUPABASE_SECRET_KEYS = savedSecretKeys;
  }
  assert.equal(status, 501, 'a missing service key is a configuration error, not a silent downgrade');
  assert.equal(body.error, 'supabase_not_configured');
  assert.match(String(body.hint || ''), /service/i, 'the hint names the secret that is missing');
  console.log('PASS: push-send never falls back to the publishable key');
}

/* the sender must never read or write the subscription table itself, and it must stay a file
   that survives being handed to the edge runtime as a JSON string. A backslash escape is the only
   thing in that round trip that can silently change meaning - and the crypto here is exactly the
   kind of code where "the info string gained a backslash" still encrypts and never decrypts. The
   fix is structural: no backslashes anywhere, so there is nothing to mistranslate. */
const senderSrc = fs.readFileSync(path.join(root, 'supabase/functions/push-send/index.ts'), 'utf8');
assert.ok(!senderSrc.includes('aym_push_subscriptions'), 'the sender talks to the table only through the two RPCs');
assert.ok(!senderSrc.includes('select * from'), 'no table reads dressed up as an RPC call');
assert.ok(!senderSrc.includes('SUPABASE_SERVICE_ROLE_KEY') || senderSrc.includes("'Bearer ' + apikey"),
  'the service key, if mentioned at all, is only used on the write that needs it');
assert.equal((senderSrc.match(/" + chr(92) + "/g) || []).length, 0, 'no backslash escapes in the deployed source');
assert.ok(!/[^']" + chr(92) + "u[0-9a-fA-F]{4}/.test(senderSrc), 'no unicode escape inside a string literal');
assert.match(senderSrc, /rpc\/aym_push_recipients/);
assert.match(senderSrc, /rpc\/aym_push_failed/);
assert.match(senderSrc, /\/auth\/v1\/user/, 'the caller is verified against the auth server');
console.log('PASS: sender touches only aym_push_recipients, aym_push_failed and /auth/v1/user');
