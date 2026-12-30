/* AYM Smart Ledger — `push-send`: one event, one notification, no ledger content.
 *
 * The browser that just saved (an Admin answering a request, a Party submitting one) calls
 * this once, fire-and-forget. It asks the database who should hear about it — aym_push_recipients
 * decides that from the row ids and row level membership, never from a list sent by the client —
 * then hand-delivers a small JSON blob to each device through its push service.
 *
 * What is deliberately NOT here: any amount, name or note. The push service (FCM/APNS) is a
 * third party, so the payload is a fixed sentence like "તમારી વિનંતી પર એડમિનનો જવાબ આવ્યો છે"
 * and nothing else. Opening it is what pulls the real data, through the same read-only path.
 *
 * The Web Push crypto (RFC 8291 aes128gcm + VAPID ES256) is written out below on WebCrypto
 * rather than imported, so the function has no third-party dependency to audit or lose. The
 * repo's test suite (tools/push-send.test.mjs) feeds this same code fixed keys and a fixed
 * salt and compares the bytes to the reference `http_ece` implementation, so "hand-written"
 * is not the same as "unverified".
 *
 * Secrets (Supabase Dashboard → Settings → Edge Functions → Secrets):
 *   VAPID_PUBLIC_KEY   the P-256 public point, base64url, 87 chars — the same string that is
 *                      baked into site/push-notify.js, and public by design: it is what a browser
 *                      presents when it subscribes, so a push service can check the sender.
 *   VAPID_PRIVATE_KEY  the 32-byte scalar, base64url. Only ever here. Rotate by generating a
 *                      new pair, updating both this secret and the client constant, and
 *                      re-enabling on each device (an old subscription then fails with 401 and
 *                      the browser re-registers on its own).
 *   VAPID_SUBJECT      contact URL/email the push services ask for, e.g. https://example.org
 *   AYM_ALLOWED_ORIGINS  comma-separated site origins to lock CORS (unset keeps "*").
 */

import {
  clientIp,
  corsFor,
  createLimiter,
  envKey,
  ipKey,
  publishableKey,
  secretKey,
} from '../_shared/http.ts';

type Dict = Record<string, unknown>;

const tooMany = createLimiter();

const PUSH_TTL_SECONDS = 3600;
const RECORD_SIZE = 4096;
const MAX_RECIPIENTS = 30;
const SEND_TIMEOUT_MS = 8000;

/* ------------------------------------------------------------------ plumbing
   Shared with every other function: one env resolver, one throttle, one CORS
   policy, one definition of "where did this request come from". */

/* ------------------------------------------------------------------ base64url + byte helpers */

/* Every trim in this file is written with string methods rather than a regex, and no string
   literal uses a backslash escape: the function is deployed as a JSON string payload, where an
   escape sequence is the one thing that can survive one round trip and not the next, and a
   mangled escape inside a key schedule encrypts happily to garbage. */
function trimTrailing(text: string, char: string): string {
  let out = String(text);
  while (out.endsWith(char)) out = out.slice(0, -1);
  return out;
}

function b64uFromBytes(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return trimTrailing(btoa(bin).split('+').join('-').split('/').join('_'), '=');
}

function bytesFromB64u(text: string): Uint8Array {
  const norm = String(text).split('-').join('+').split('_').join('/');
  const bin = atob(norm + '='.repeat((4 - (norm.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function ascii(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/* ------------------------------------------------------------------ the key schedule, written out
   RFC 5869 in two visible halves, because WebCrypto HKDF does extract+expand as one step and the
   Web Push schedule needs each half separately:
     extract(salt, ikm) = HMAC-SHA-256(key = salt, data = ikm)
     expand(prk, info)  = HMAC-SHA-256(key = prk, data = info || 0x01)   for L <= 32 (always here) */

/* The three info strings of the Web Push key schedule: a label and one explicit zero byte. */
const INFO_ICEK = concatBytes([ascii('WebPush: info'), new Uint8Array([0])]);
const INFO_CEK = concatBytes([ascii('Content-Encoding: aes128gcm'), new Uint8Array([0])]);
const INFO_NONCE = concatBytes([ascii('Content-Encoding: nonce'), new Uint8Array([0])]);

async function hmacSha256(keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', keyBytes as unknown as ArrayBuffer, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, data as unknown as ArrayBuffer));
}

async function hkdfExpand(prkBytes: Uint8Array, info: Uint8Array, lengthBytes: number): Promise<Uint8Array> {
  // T(1) = HMAC(PRK, info || 0x01); every length this scheme asks for fits in one block.
  const out = await hmacSha256(prkBytes, concatBytes([info, new Uint8Array([1])]));
  if (lengthBytes > out.length) throw new Error('hkdf: request longer than one block');
  return out.slice(0, lengthBytes);
}

async function hkdf(saltBytes: Uint8Array, ikm: Uint8Array, info: Uint8Array, lengthBytes: number): Promise<Uint8Array> {
  return hkdfExpand(await hmacSha256(saltBytes, ikm), info, lengthBytes);
}

async function importEcdhPublic(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw as unknown as ArrayBuffer, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
}

function jwkPrivate(privateB64u: string, publicRaw: Uint8Array): Dict {
  // exactly the five members a P-256 private JWK needs: `ext`/`key_ops` are what make browsers
  // and Node disagree, and a non-extractable key has no use for them.
  return { kty: 'EC', crv: 'P-256', x: b64uFromBytes(publicRaw.slice(1, 33)), y: b64uFromBytes(publicRaw.slice(33, 65)), d: privateB64u };
}

async function deriveShared(privateKey: CryptoKey, peerRaw: Uint8Array): Promise<Uint8Array> {
  const peer = await importEcdhPublic(peerRaw);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, privateKey, 256));
}

/* ------------------------------------------------------------------ payload encryption (RFC 8291) */

export type PushCiphertext = { body: Uint8Array; salt: Uint8Array; asPublic: Uint8Array };

/**
 * Encrypt `plaintext` for one subscription. `opts` exists so a test can pin the sender key and
 * the salt and compare the bytes with a reference implementation; production calls omit it.
 */
export async function encryptPush(
  p256dh: string, authSecret: string, plaintext: string,
  opts?: { salt?: Uint8Array; privateKeyJwk?: Dict }
): Promise<PushCiphertext> {
  const uaPublic = bytesFromB64u(p256dh);
  if (uaPublic.length !== 65) throw new Error('p256dh is not a raw P-256 point');
  const uaAuth = bytesFromB64u(authSecret);
  if (uaAuth.length !== 16) throw new Error('auth secret is not 16 bytes');

  let asKey: { privateKey: CryptoKey; publicKey: CryptoKey };
  const seam = opts && opts.privateKeyJwk;
  if (seam) {
    // test seam only: a pinned sender key and salt, so the bytes can be compared with a
    // reference implementation instead of trusting this file alone
    const jwk = opts!.privateKeyJwk as Dict;
    const rawPublic = concatBytes([new Uint8Array([4]), bytesFromB64u(String(jwk.x)), bytesFromB64u(String(jwk.y))]);
    asKey = {
      privateKey: await crypto.subtle.importKey('jwk', jwkPrivate(String(jwk.d), rawPublic) as unknown as JsonWebKey, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']),
      publicKey: await importEcdhPublic(rawPublic),
    };
  } else {
    asKey = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as unknown as { privateKey: CryptoKey; publicKey: CryptoKey };
  }
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', asKey.publicKey));

  const shared = await deriveShared(asKey.privateKey, uaPublic);
  // eae_prk = HMAC(auth_secret, ecdh_key); ICEK = expand(eae_prk, "WebPush: info" + 0x00, ua, as)
  const eaePrk = await hmacSha256(uaAuth, shared);
  const icek = await hkdfExpand(eaePrk, concatBytes([INFO_ICEK, uaPublic, asPublic]), 32);

  const salt = (opts && opts.salt) ? opts.salt : crypto.getRandomValues(new Uint8Array(16));
  // the record layer is plain RFC 8188 aes128gcm: the key info is the encoding name and a NUL,
  // and "P-256" belongs to the older aesgcm profile, not here (that suffix is a classic
  // hand-written-Web-Push bug - it encrypts fine and decrypts nowhere)
  const cek = await hkdf(salt, icek, INFO_CEK, 16);
  const nonce = await hkdf(salt, icek, INFO_NONCE, 12);

  // one record: the payload plus the 0x02 "last record" delimiter, never longer than rs - 17
  const plain = ascii(plaintext);
  if (plain.length + 1 > RECORD_SIZE - 16 - 1) throw new Error('payload too large for one record');
  const aesKey = await crypto.subtle.importKey('raw', cek as unknown as ArrayBuffer, { name: 'AES-GCM', length: 128 }, false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as unknown as ArrayBuffer }, aesKey,
    concatBytes([plain, new Uint8Array([2])]) as unknown as ArrayBuffer));

  const header = new Uint8Array(16 + 4 + 1);
  header.set(salt, 0);
  const view = new DataView(header.buffer);
  view.setUint32(16, RECORD_SIZE);
  header[20] = asPublic.length;
  return { body: concatBytes([header, asPublic, ciphertext]), salt, asPublic };
}

/* ------------------------------------------------------------------ VAPID (RFC 8292, ES256) */

async function importVapidPrivate(privateB64u: string, publicB64u: string): Promise<CryptoKey> {
  const raw = bytesFromB64u(publicB64u);
  if (raw.length !== 65 || raw[0] !== 0x04) throw new Error('VAPID public key is not an uncompressed P-256 point');
  return crypto.subtle.importKey('jwk', jwkPrivate(privateB64u, raw) as unknown as JsonWebKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

/** The `Authorization: vapid t=…, k=…` value for one push-service origin. */
export async function vapidAuthorization(endpointOrigin: string, publicKey: string, privateKey: string, subject: string, nowSeconds: number): Promise<string> {
  const header = b64uFromBytes(ascii(JSON.stringify({ alg: 'ES256', typ: 'JWT' })));
  const claims = b64uFromBytes(ascii(JSON.stringify({ aud: endpointOrigin, exp: nowSeconds + 43200, sub: subject })));
  const signingInput = header + '.' + claims;
  const key = await importVapidPrivate(privateKey, publicKey);
  // WebCrypto signs ECDSA as raw r||s, which is exactly what JWS ES256 wants - no DER rework.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, ascii(signingInput) as unknown as ArrayBuffer));
  return 'vapid t=' + signingInput + '.' + b64uFromBytes(sig) + ', k=' + publicKey;
}

/* ------------------------------------------------------------------ where we are willing to send */

/* Refuse any endpoint that would resolve to a machine the sender has no business reaching from
   inside the edge network: loopback, RFC 1918, link-local (the cloud metadata address lives
   there). Written with string comparisons, per the note above the base64url helpers. */
function isPrivateHost(hostname: string): boolean {
  let host = String(hostname).toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  if (host.includes(':')) return true;                                 // any IPv6 literal, ::1 included
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  const labels = host.split('.');
  if (labels.some((v) => !v)) return true;                             // "10." or a trailing dot
  if (labels.length !== 4) return false;
  const octets = labels.map((v) => Number(v));
  if (!octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) return false;
  const a = octets[0];
  const b = octets[1];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;                             // link-local
  if (a === 100 && b >= 64 && b <= 127) return true;                   // CGNAT RFC 6598
  if (a === 192 && b === 0 && octets[2] === 0) return true;            // IETF protocol assignments
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

export function isPublicPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try { url = new URL(endpoint); } catch (_) { return false; }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  if (isPrivateHost(url.hostname)) return false;
  return url.hostname.includes('.');
}

/* ------------------------------------------------------------------ one delivery */

/** A handful of PUTs at a time: FCM accepts concurrent uploads, and a slow provider endpoint
    must not turn a busy organization's save into a serial queue that outlives the request. */
async function mapLimit<T>(items: T[], limit: number, fn: (item: T, index: number) => Promise<string>): Promise<string[]> {
  const out: string[] = new Array(items.length);
  let at = 0;
  async function worker() {
    while (at < items.length) {
      const i = at++;
      out[i] = await fn(items[i], i);
    }
  }
  const runners: Promise<void>[] = [];
  for (let i = 0; i < Math.max(1, Math.min(limit, items.length)); i++) runners.push(worker());
  await Promise.all(runners);
  return out;
}

async function deliverOne(row: Dict, kind: string, publicKey: string, privateKey: string, subject: string): Promise<string> {
  const endpoint = String(row.endpoint || '');
  if (!isPublicPushEndpoint(endpoint)) return 'skipped';
  const payload = JSON.stringify({
    k: kind,
    t: String(row.title || 'AYM Ledger'),
    b: String(row.body || ''),
    // the tag lets the browser replace an unread notice of the same kind instead of stacking
    g: 'aym-' + kind + '-' + String(row.sub_id || '').slice(0, 8),
    ts: Date.now(),
  });
  const sealed = await encryptPush(String(row.p256dh || ''), String(row.auth_secret || ''), payload);
  let auth = '';
  try {
    auth = await vapidAuthorization(new URL(endpoint).origin, publicKey, privateKey, subject, Math.floor(Date.now() / 1000));
  } catch (_) {
    return 'bad-key';
  }
  const response = await fetch(endpoint, {
    method: 'POST',
    /* Manual redirects: isPublicPushEndpoint() vets the URL we were given, but a
       push service that answers 30x would move the request to a host that was
       never vetted — including the cloud metadata address the guard exists to
       block. A redirect is a failed delivery, not a second attempt. */
    redirect: 'manual',
    headers: {
      'TTL': String(PUSH_TTL_SECONDS),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      'Authorization': auth,
      'User-Agent': 'aym-smart-ledger-push/1',
    },
    body: sealed.body as unknown as BodyInit,
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
  if (response.status === 404 || response.status === 410) return 'gone';
  if (response.status >= 300 && response.status < 400) return 'failed';
  if (!response.ok) return 'failed';
  return 'sent';
}

/* ------------------------------------------------------------------ the caller must be this app's own signed-in user */

async function whoAmI(url: string, apikey: string, bearer: string): Promise<string> {
  const response = await fetch(url + '/auth/v1/user', { headers: { apikey, Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' }, cache: 'no-store' });
  if (!response.ok) return '';
  const user = await response.json().catch(() => ({} as Dict));
  return String((user as Dict).id || (user as Dict).sub || '') || '';
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsFor(request) });
  const cors = corsFor(request);
  const done = (body: Dict, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

  if (request.method !== 'POST') return done({ error: 'use_post' }, 405);
  const url = trimTrailing(envKey('SUPABASE_URL'), '/');
  // The secret key, and ONLY the secret key. The old chain ended in the publishable
  // key, so a missing secret silently downgraded the sender: every call then failed
  // at aym_push_failed (service_role only) with an opaque 403 instead of the clear
  // "not configured" answer below. Note the order now matches the other functions.
  const apikey = secretKey();
  const publicKey = envKey('VAPID_PUBLIC_KEY');
  const privateKey = envKey('VAPID_PRIVATE_KEY');
  const subject = envKey('VAPID_SUBJECT') || 'https://github.com/aym14/aym.modasa';
  if (!url || !apikey) {
    return done({ error: 'supabase_not_configured', hint: 'set the SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEYS) secret — the publishable key is not enough to send push' }, 501);
  }
  if (!publicKey || !privateKey) return done({ error: 'push_not_configured', hint: 'set the VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY secrets' }, 501);
  if (tooMany('ip:' + ipKey(clientIp(request)), 40, 60000)) return done({ error: 'too_many_requests' }, 429);

  // the token is simply the last space-separated part of `Authorization: Bearer <jwt>`
  const bearer = String(request.headers.get('authorization') || '').split(' ').filter(Boolean).pop() || '';
  if (!bearer) return done({ error: 'unauthorized' }, 401);
  const uid = await whoAmI(url, apikey, bearer);
  if (!uid) return done({ error: 'unauthorized' }, 401);

  let body: Dict = {};
  try { body = await request.json() as Dict; } catch (_) { return done({ error: 'bad_json' }, 400); }
  const kind = String(body.kind || '');
  /* every kind this app can ask for. A kind is an event, not a message: the copy and the
     recipients both come from the database, so adding one here adds no text to the wire.
     v1.2.211: ledger_add and ledger_edit join the generic ledger kind, so a notice can say
     whether a new entry was added or an existing one was corrected (never with figures). */
  const KINDS = ['new_request', 'reply', 'ledger', 'ledger_add', 'ledger_edit', 'party_form_new', 'party_form_decision'];
  if (!KINDS.includes(kind)) return done({ error: 'bad_kind' }, 400);
  const rawId = String(body.id || '');
  const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawId) ? rawId : null;
  /* v1.2.211: the sender may name its OWN endpoint, so the database can leave exactly the
     saving device quiet while the same account's other devices still hear the change. It is
     used only as an exclusion against the caller's own rows - a caller cannot mute anybody
     else, and a device that sends nothing here keeps the old account-wide silence. */
  const senderEndpoint = typeof body.endpoint === 'string' && body.endpoint.startsWith('https://') && body.endpoint.length <= 2048 ? body.endpoint : null;
  /* a kind that is about one row cannot name its recipients without that row */
  if (kind === 'reply' && !id) return done({ error: 'reply_needs_id' }, 400);
  if ((kind === 'party_form_new' || kind === 'party_form_decision') && !id) return done({ error: 'form_needs_id' }, 400);

  // who is told is decided by the database, from the caller's own token - never from this body
  let rows: Dict[] = [];
  try {
    const rpcApiKey = publishableKey() || apikey;
    const lookup = await fetch(url + '/rest/v1/rpc/aym_push_recipients', {
      method: 'POST',
      headers: { apikey: rpcApiKey, Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
      // only an answer is about a row; a submission report carries no identifier at all, so
      // there is nothing here for a caller to point at another member's data with
      body: JSON.stringify({
        p_kind: kind,
        p_id: (kind === 'reply' || kind === 'party_form_new' || kind === 'party_form_decision') ? id : null,
        p_endpoint: senderEndpoint,
      }),
      cache: 'no-store',
    });
    if (!lookup.ok) {
      const detail = await lookup.text().catch(() => '');
      const message = /not an active|not signed in|not in your organization|no such request|no such application|unknown kind|needs the request|needs its application|only the Party who sent|only the Admin or a reviewer/.test(detail) ? detail.slice(0, 200) : 'recipient_lookup_failed';
      return done({ error: 'not_allowed', status: lookup.status, message }, lookup.status === 401 ? 403 : 400);
    }
    rows = await lookup.json() as Dict[];
  } catch (_) {
    return done({ error: 'recipient_lookup_unreachable' }, 502);
  }
  if (!Array.isArray(rows)) rows = [];
  rows = rows.slice(0, MAX_RECIPIENTS);

  const report = async (row: Dict, gone: boolean) => {
    await fetch(url + '/rest/v1/rpc/aym_push_failed', {
      method: 'POST',
      headers: { apikey, Authorization: 'Bearer ' + apikey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_sub: row.sub_id, p_gone: gone }),
    }).catch(() => {});
  };
  const results = await mapLimit(rows, 8, async (row) => {
    let outcome = 'error';
    try {
      outcome = await deliverOne(row, kind, publicKey, privateKey, subject);
    } catch (_) {
      outcome = 'failed';
    }
    /* 404/410 means the device is gone for good: let the database forget it, so a phone that
       uninstalled the app stops being retried on every save. Anything else is only counted -
       after 8 counted failures aym_push_recipients stops offering the row, which keeps a
       provider outage from silently unsubscribing somebody. */
    if (outcome === 'gone') await report(row, true);
    else if (outcome !== 'sent' && outcome !== 'skipped') await report(row, false);
    return outcome;
  });

  const sent = results.filter((x) => x === 'sent').length;
  return done({
    ok: true, kind,
    recipients: rows.length,
    sent,
    dead: results.filter((x) => x === 'gone').length,
    failed: results.filter((x) => x !== 'sent' && x !== 'gone' && x !== 'skipped').length,
    skipped: results.filter((x) => x === 'skipped').length,
  });
});
