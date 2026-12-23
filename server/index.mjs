import http from 'node:http';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { brotliCompress as brotliCallback, constants as zlibConstants, gzip as gzipCallback } from 'node:zlib';
import { promisify } from 'node:util';
import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';

const gzipAsync = promisify(gzipCallback);
const brotliAsync = promisify(brotliCallback);
const scryptAsync = promisify(crypto.scrypt);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function loadDotEnvFile(envPath) {
  try {
    if (!fsSync.existsSync(envPath)) return;
    const content = fsSync.readFileSync(envPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = val;
    }
  } catch (_) {}
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function sha256Buffer(value) {
  return crypto.createHash('sha256').update(String(value || ''), 'utf8').digest();
}

function safeTokenEquals(expected, candidate) {
  if (!expected || !candidate) return false;
  return crypto.timingSafeEqual(sha256Buffer(expected), sha256Buffer(candidate));
}

async function hashSecret(secret, saltHex = crypto.randomBytes(16).toString('hex')) {
  const derived = (await scryptAsync(String(secret), Buffer.from(saltHex, 'hex'), 64)).toString('hex');
  return `${saltHex}:${derived}`;
}

const DUMMY_PASSWORD_HASH = '00000000000000000000000000000000:' + '0'.repeat(128);

async function verifySecret(stored, candidate) {
  if (typeof stored !== 'string' || !stored.includes(':') || typeof candidate !== 'string') return false;
  const [saltHex, expectedHex] = stored.split(':');
  if (!saltHex || !expectedHex) return false;
  const actual = await scryptAsync(candidate, Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function parseCookies(cookieHeader) {
  const out = Object.create(null);
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch (_) {
      out[k] = v;
    }
  }
  return out;
}

function normalizeMobile(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 13) return null;
  return { digits, mobile10: digits.slice(-10) };
}

/* ------------------------------------------------------------------ masking
 * The registration prefill is served before the caller proves it owns the
 * number, so it must not be a directory entry. Kept identical to
 * supabase/functions/_shared/mask.ts — tools/security-headers.test.cjs asserts
 * the two agree, because a divergence here is a silent privacy bug.
 */

const EMAIL_RE_FULL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** "Rameshbhai Kumar Patel" -> "Rameshbhai P."; a one-word name is kept. */
function maskName(value) {
  const words = String(value || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  if (words.length === 1) return words[0].slice(0, 40);
  return words[0].slice(0, 40) + ' ' + words[words.length - 1].charAt(0).toUpperCase() + '.';
}

/** "ramesh.patel@gmail.com" -> "r***@gmail.com" */
function maskEmail(value) {
  const text = String(value || '').trim().toLowerCase();
  if (!EMAIL_RE_FULL.test(text)) return '';
  const at = text.lastIndexOf('@');
  const local = text.slice(0, at);
  const domain = text.slice(at + 1);
  if (!local) return '***@' + domain;
  return local.charAt(0) + '***@' + domain;
}

/** The Party's own name in full (he must be able to recognise his record), the
    address masked, and nothing he could copy into a form. */
function previewProfile(party) {
  const masked = maskRegistrationProfile(party);
  return {
    name: String((party && party.name) || '').trim(),
    fatherName: String((party && party.fatherName) || '').trim(),
    address: '',
    occupation: '',
    email: masked.email,
  };
}

/** What verify_mobile may show: enough to say "this is you", not enough to collect. */
function maskRegistrationProfile(party) {
  return {
    name: maskName(party && party.name),
    fatherName: maskName(party && party.fatherName),
    address: '',
    occupation: '',
    email: maskEmail(party && party.email),
  };
}

const VALID_DATA_KEY = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;

/* The same policy the page carries in its <meta http-equiv>, sent as a real response header —
   a header is strictly stronger than meta (it cannot be edited by anything already on the page).
   Kept in step with site/index.html by tools/csp-policy.test.cjs. */
export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; " + "script-src 'self'; " +
  "style-src 'self'; " + "img-src 'self' data: blob:; " +
  "font-src 'self' data:; " + "connect-src 'self' https: wss:; " +
  "object-src 'none'; " + "base-uri 'self'; " +
  "form-action 'self'";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_JSON_BYTES = 25 * 1024 * 1024;

export function createAppServer(options = {}) {
  const dataDir = path.resolve(options.dataDir || process.env.DATA_DIR || path.join(__dirname, 'data'));
  const staticDir = path.resolve(options.staticDir || process.env.STATIC_DIR || path.join(REPO_ROOT, 'site'));
  const getAccessToken = () => String(options.accessToken ?? process.env.ACCESS_TOKEN ?? '').trim();
  const getAllowedOrigins = () =>
    String(options.allowedOrigins ?? process.env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const trustProxy = options.trustProxy === true || String(options.trustProxy ?? process.env.TRUST_PROXY ?? '').trim().toLowerCase() === 'true';

  const sessions = new Map(); // tokenHashHex -> { username, name, expiresAt }
  const rateLimits = new Map(); // key -> { count, resetAt }
  const dataWriteTails = new Map(); // syncKey -> promise tail; serializes CAS + atomic rename
  const sseTickets = new Map(); // sha256(ticket) -> { syncKey, expiresAt }; one-use, 60 seconds

  async function withDataWriteLock(syncKey, work) {
    const previous = dataWriteTails.get(syncKey) || Promise.resolve();
    let release;
    const tail = new Promise((resolve) => { release = resolve; });
    dataWriteTails.set(syncKey, tail);
    await previous.catch(() => {});
    try {
      return await work();
    } finally {
      release();
      if (dataWriteTails.get(syncKey) === tail) dataWriteTails.delete(syncKey);
    }
  }

  function tooMany(key, limit, windowMs) {
    const now = Date.now();
    if (rateLimits.size >= 5000) {
      for (const [k, v] of rateLimits) if (v.resetAt <= now) rateLimits.delete(k);
    }
    const cur = rateLimits.get(key);
    if (!cur || cur.resetAt <= now) {
      if (rateLimits.size >= 5000) return true;
      rateLimits.set(key, { count: 1, resetAt: now + windowMs });
      return false;
    }
    cur.count += 1;
    return cur.count > limit;
  }

  /* Forwarded client addresses are only trusted behind an explicitly configured
     reverse proxy. Otherwise every request can supply its own X-Forwarded-For.
     When enabled, validate the leaf hop (the address appended by our proxy). */
  function clientIp(req) {
    if (trustProxy) {
      const hops = String(req.headers['x-forwarded-for'] || '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
      const leaf = hops[hops.length - 1] || '';
      if (isIP(leaf)) return leaf;
    }
    return String(req.socket?.remoteAddress || '').trim() || 'unknown';
  }

  /* ------------------------------------------------------------------ CORS
   * This used to reflect ANY origin back with Allow-Credentials: true whenever
   * ALLOWED_ORIGINS was empty (the documented default), and buildSessionCookie()
   * then switched the session cookie to SameSite=None for that same cross-site
   * request. Those two together are the textbook CSRF shape: a third-party page
   * could make a credentialed call, and the only thing standing in the way was
   * the browser's own preflight.
   *
   * The rule now:
   *   * no Origin header at all  -> not a browser cross-origin request (curl, a
   *     same-origin navigation, a service worker): no CORS headers are needed;
   *   * Origin is same-origin    -> allow it, no credentials wildcard involved;
   *   * Origin is allow-listed   -> allow it with credentials;
   *   * anything else            -> no Access-Control-Allow-Origin, i.e. the
   *     browser refuses to hand the response to the page.
   */
  function originOf(req) {
    return String(req.headers.origin || '').trim().replace(/\/+$/, '');
  }

  function isSameOrigin(req, origin) {
    if (!origin) return false;
    const host = String(req.headers.host || '').trim().toLowerCase();
    if (!host) return false;
    try {
      return new URL(origin).host.toLowerCase() === host;
    } catch (_) {
      return false;
    }
  }

  function corsHeaders(req) {
    const origin = originOf(req);
    const allowed = getAllowedOrigins();
    const base = {
      'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Access-Key, Authorization',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    };
    if (!origin) return base;

    const permitted =
      isSameOrigin(req, origin) || (allowed.length > 0 && allowed.includes(origin));
    if (!permitted) return { ...base, Vary: 'Origin' };

    return {
      ...base,
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      Vary: 'Origin',
    };
  }

  /* ------------------------------------------------------------------ CSRF
   * The session cookie is a bearer credential in cookie form, so a state-changing
   * request must prove it came from our own page. Sec-Fetch-Site is sent by every
   * current browser and cannot be set by a page; an absent header means a
   * non-browser client (curl, a test), which is also fine because those have to
   * present X-Access-Key or a Bearer token anyway. Only an explicit cross-site
   * request is refused.
   */
  const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

  function crossSiteWriteRefused(req) {
    if (!STATE_CHANGING.has(String(req.method || '').toUpperCase())) return false;
    const site = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
    if (!site) return false;
    if (site === 'same-origin' || site === 'same-site' || site === 'none') return false;
    // A cross-site request is only acceptable when it is not riding a cookie:
    // X-Access-Key or Authorization means the caller supplied its own credential.
    return !req.headers['x-access-key'] && !req.headers.authorization;
  }

  function sendJson(req, res, status, body, extraHeaders = {}) {
    const payload = JSON.stringify(body);
    res.writeHead(status, {
      ...corsHeaders(req),
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload),
      'Cache-Control': 'no-store',
      ...extraHeaders,
    });
    res.end(req.method === 'HEAD' ? undefined : payload);
  }

  async function readJsonBody(req, maxBytes = MAX_JSON_BYTES) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let total = 0;
      let done = false;
      req.on('data', (chunk) => {
        if (done) return;
        total += chunk.length;
        if (total > maxBytes) {
          done = true;
          const err = new Error('payload_too_large');
          err.statusCode = 413;
          reject(err);
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (done) return;
        done = true;
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        if (!raw) return resolve({});
        try {
          resolve(JSON.parse(raw));
        } catch (_) {
          const err = new Error('invalid_json');
          err.statusCode = 400;
          reject(err);
        }
      });
      req.on('error', (err) => {
        if (!done) {
          done = true;
          reject(err);
        }
      });
    });
  }

  async function ensureDataDir() {
    await fs.mkdir(dataDir, { recursive: true });
  }

  async function writeJsonAtomic(filePath, data, mode = 0o600) {
    await ensureDataDir();
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    try {
      await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), { mode });
      await fs.rename(tmpPath, filePath);
    } catch (err) {
      await fs.unlink(tmpPath).catch(() => {});
      throw err;
    }
  }

  const adminsFile = path.join(dataDir, '_admins.json');
  const partyAccountsFile = path.join(dataDir, '_party_accounts.json');
  const pendingPartyOtps = new Map(); // mobile10 -> { email, codeHash, expiresAt, attempts }
  const metaCache = new Map(); // syncKey -> { updatedAt, entryCount, partyCount }
  const sseSubscribers = new Map(); // syncKey -> Set(res)

  function updateMetaAndNotify(syncKey, record, updatedAt) {
    const meta = {
      updatedAt: updatedAt || null,
      entryCount: Array.isArray(record?.entries) ? record.entries.length : 0,
      partyCount: Array.isArray(record?.parties) ? record.parties.length : 0,
    };
    metaCache.set(syncKey, meta);
    const subs = sseSubscribers.get(syncKey);
    if (subs && subs.size > 0) {
      const payload = `event: sync\ndata: ${JSON.stringify({ syncKey, ...meta })}\n\n`;
      for (const clientRes of subs) {
        try {
          clientRes.write(payload);
        } catch (_) {
          subs.delete(clientRes);
        }
      }
    }
  }

  async function loadAdmins() {
    try {
      const raw = await fs.readFile(adminsFile, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (err) {
      if (err && err.code === 'ENOENT') return {};
      throw err;
    }
  }

  async function loadPartyAccounts() {
    try {
      const raw = await fs.readFile(partyAccountsFile, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (err) {
      if (err && err.code === 'ENOENT') return {};
      throw err;
    }
  }

  /* A data file whose key marks it as a pre-sync / pre-zero copy is a historical
     backup, not the ledger the Admin is working with. The same rule the
     Supabase Edge Functions follow: the live file decides, and a backup is only
     read when no live file carries the number. Without it a Party the Admin
     deleted and re-added (new id in the live file, old id in the backup) could
     neither register nor log in — it was reported as a duplicate number. */
  const BACKUP_KEY_RE = /_(presync|prezero)/i;
  const ledgerPartyIndex = new Map(); // filePath -> { key, syncKey, isBackup, parties, emails }

  async function scanLocalLedgersForMobile(mobile10) {
    await ensureDataDir();
    const files = await fs.readdir(dataDir).catch(() => []);
    const live = [];
    const backup = [];
    const liveEmails = new Map(); // email -> Set("syncKey:partyId")
    const backupEmails = new Map();
    const seenPaths = new Set();

    for (const file of files) {
      if (!file.endsWith('.json') || file.startsWith('_')) continue;
      const syncKey = file.slice(0, -5);
      if (!VALID_DATA_KEY.test(syncKey)) continue;
      const filePath = path.join(dataDir, file);
      const stat = await fs.stat(filePath).catch(() => null);
      if (!stat || !stat.isFile()) continue;
      seenPaths.add(filePath);

      const cacheKey = `${stat.size}:${Math.trunc(stat.mtimeMs)}`;
      let indexed = ledgerPartyIndex.get(filePath);
      if (!indexed || indexed.key !== cacheKey) {
        const raw = await fs.readFile(filePath, 'utf8').catch(() => '');
        if (!raw) {
          ledgerPartyIndex.delete(filePath);
          continue;
        }
        let parsed = null;
        try {
          parsed = JSON.parse(raw);
        } catch (_) {
          ledgerPartyIndex.delete(filePath);
          continue;
        }
        const isBackup = BACKUP_KEY_RE.test(syncKey);
        const parties = [];
        const emails = [];
        const rawParties = Array.isArray(parsed?.record?.parties) ? parsed.record.parties : [];
        for (const p of rawParties) {
          const ref = String(p?.id || '').trim();
          if (!ref) continue;
          const idKey = `${syncKey}:${ref}`;
          const pMail = String(p?.email || '').trim().toLowerCase();
          if (pMail) emails.push([pMail, idKey]);
          const m = normalizeMobile(p?.mobile);
          if (m) {
            parties.push({
              mobile10: m.mobile10,
              syncKey,
              filePath,
              party_ref: ref,
              name: String(p?.name || '').trim(),
              fatherName: String(p?.fatherName || p?.guardianName || '').trim(),
              address: String(p?.address || '').trim(),
              occupation: String(p?.occupation || '').trim(),
              email: pMail,
            });
          }
        }
        indexed = { key: cacheKey, syncKey, isBackup, parties, emails };
        ledgerPartyIndex.set(filePath, indexed);
      }

      const matches = indexed.isBackup ? backup : live;
      const emailOwners = indexed.isBackup ? backupEmails : liveEmails;
      for (const [pMail, idKey] of indexed.emails) {
        if (!emailOwners.has(pMail)) emailOwners.set(pMail, new Set());
        emailOwners.get(pMail).add(idKey);
      }
      for (const entry of indexed.parties) {
        if (entry.mobile10 === mobile10) {
          matches.push({
            syncKey: entry.syncKey,
            filePath: entry.filePath,
            party_ref: entry.party_ref,
            name: entry.name,
            fatherName: entry.fatherName,
            address: entry.address,
            occupation: entry.occupation,
            email: entry.email,
          });
        }
      }
    }

    for (const cachedPath of ledgerPartyIndex.keys()) {
      if (!seenPaths.has(cachedPath)) ledgerPartyIndex.delete(cachedPath);
    }

    /* Which files own an address follows the file the Party was found in. Once
       a live file carries the number it is the whole truth, so an address only
       a backup still publishes is that Party's history, not a second owner. A
       Party found only in a backup registers into that backup, so there every
       other Party in it still counts. */
    const fromBackup = live.length === 0;
    return {
      matches: fromBackup ? backup : live,
      emailOwners: fromBackup ? mergeEmailOwners(liveEmails, backupEmails) : liveEmails,
    };
  }

  function mergeEmailOwners(...maps) {
    const merged = new Map();
    for (const map of maps) {
      for (const [mail, ids] of map) {
        if (!merged.has(mail)) merged.set(mail, new Set());
        for (const id of ids) merged.get(mail).add(id);
      }
    }
    return merged;
  }

  async function dispatchEmailOtp(email, otpCode, partyName) {
    if (typeof options.sendEmailOtp === 'function') {
      await options.sendEmailOtp({ email, code: otpCode, name: partyName });
      return { ok: true };
    }
    const webhookUrl = String(options.emailOtpWebhookUrl ?? process.env.EMAIL_OTP_WEBHOOK_URL ?? '').trim();
    const webhookSecret = String(options.emailOtpWebhookSecret ?? process.env.EMAIL_OTP_WEBHOOK_SECRET ?? '').trim();
    let webhook;
    try { webhook = new URL(webhookUrl); } catch (_) { return { ok: false, status: 503, error: 'otp_unavailable' }; }
    if (webhook.protocol !== 'https:' || webhook.username || webhook.password) {
      return { ok: false, status: 503, error: 'otp_unavailable' };
    }
    const headers = { 'Content-Type': 'application/json' };
    if (webhookSecret) headers['X-Webhook-Secret'] = webhookSecret;
    const resp = await fetchImpl(webhook.toString(), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
      headers,
      body: JSON.stringify({
        to: email,
        code: otpCode,
        name: partyName,
        subject: 'AYM Smart Ledger — Party Email OTP',
        message: `તમારો AYM Smart Ledger Party Registration OTP કોડ: ${otpCode}`,
      }),
    });
    if (!resp.ok) return { ok: false, status: 502, error: 'otp_unavailable' };
    return { ok: true };
  }

  function extractSessionTokens(req) {
    const tokens = [];
    const auth = String(req.headers.authorization || '').trim();
    if (/^Bearer\s+/i.test(auth)) {
      const bearer = auth.replace(/^Bearer\s+/i, '').trim();
      if (bearer) tokens.push(bearer);
    }
    const cookies = parseCookies(req.headers.cookie);
    if (cookies.aym_admin_sid) tokens.push(cookies.aym_admin_sid);
    return tokens;
  }

  function getActiveSession(req) {
    const now = Date.now();
    for (const token of extractSessionTokens(req)) {
      const hashHex = sha256Buffer(token).toString('hex');
      const entry = sessions.get(hashHex);
      if (!entry) continue;
      if (entry.expiresAt <= now) {
        sessions.delete(hashHex);
        continue;
      }
      return { token, hashHex, ...entry };
    }
    return null;
  }

  function buildSessionCookie(req, value, maxAgeSeconds) {
    const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
    const isHttps = proto === 'https' || Boolean(req.socket?.encrypted);
    /* SameSite=None is only ever needed for a cross-site front end that we have
     * explicitly allow-listed. It used to be set for any cross-site Origin header,
     * which handed the CSRF surface to whoever sent one. */
    const origin = originOf(req);
    const allowed = getAllowedOrigins();
    const isAllowedCrossSite = isHttps && origin && !isSameOrigin(req, origin) && allowed.includes(origin);
    const sameSite = isAllowedCrossSite ? 'None' : 'Lax';
    const parts = [
      `aym_admin_sid=${encodeURIComponent(value)}`,
      'HttpOnly',
      'Path=/',
      `Max-Age=${maxAgeSeconds}`,
      `SameSite=${sameSite}`,
    ];
    if (isHttps) parts.push('Secure');
    return parts.join('; ');
  }

  function getSmsConfig() {
    const preferred = String(options.smsProvider ?? process.env.SMS_PROVIDER ?? '').trim().toLowerCase();
    const webhookUrl = String(options.smsWebhookUrl ?? process.env.SMS_WEBHOOK_URL ?? '').trim();
    const webhookSecret = String(options.smsWebhookSecret ?? process.env.SMS_WEBHOOK_SECRET ?? '').trim();
    const msg91Key = String(options.msg91AuthKey ?? process.env.MSG91_AUTH_KEY ?? '').trim();
    const msg91Template = String(options.msg91TemplateId ?? process.env.MSG91_TEMPLATE_ID ?? '').trim();
    const msg91Sender = String(options.msg91SenderId ?? process.env.MSG91_SENDER_ID ?? '').trim();
    const fast2smsKey = String(options.fast2smsApiKey ?? process.env.FAST2SMS_API_KEY ?? '').trim();
    const fast2smsRoute = String(options.fast2smsRoute ?? process.env.FAST2SMS_ROUTE ?? 'q').trim() || 'q';
    const provider = preferred || (webhookUrl ? 'webhook' : msg91Key ? 'msg91' : fast2smsKey ? 'fast2sms' : '');
    return { provider, webhookUrl, webhookSecret, msg91Key, msg91Template, msg91Sender, fast2smsKey, fast2smsRoute };
  }

  async function dispatchSms(to, message) {
    const cfg = getSmsConfig();
    if (!cfg.provider) return { ok: false, status: 503, error: 'sms_provider_not_configured' };

    if (cfg.provider === 'webhook') {
      let webhook;
      try { webhook = new URL(cfg.webhookUrl); } catch (_) { return { ok: false, status: 503, error: 'sms_provider_not_configured' }; }
      if (webhook.protocol !== 'https:' || webhook.username || webhook.password) return { ok: false, status: 503, error: 'sms_provider_not_configured' };
      const headers = { 'Content-Type': 'application/json' };
      if (cfg.webhookSecret) headers['X-Webhook-Secret'] = cfg.webhookSecret;
      const resp = await fetchImpl(webhook.toString(), {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        headers,
        body: JSON.stringify({
          to: '+' + (to.digits.length === 10 ? '91' + to.mobile10 : to.digits),
          mobile: to.mobile10,
          message,
          sender: cfg.msg91Sender,
        }),
      });
      if (!resp.ok) return { ok: false, status: 502, error: 'sms_gateway_failed' };
      return { ok: true, provider: 'webhook' };
    }

    if (cfg.provider === 'msg91') {
      if (!cfg.msg91Key) return { ok: false, status: 503, error: 'sms_provider_not_configured' };
      const resp = await fetchImpl('https://control.msg91.com/api/v5/flow/', {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: { 'Content-Type': 'application/json', authkey: cfg.msg91Key },
        body: JSON.stringify({
          template_id: cfg.msg91Template,
          sender: cfg.msg91Sender,
          recipients: [{ mobiles: to.digits.length === 10 ? '91' + to.mobile10 : to.digits, MESSAGE: message }],
        }),
      });
      if (!resp.ok) return { ok: false, status: 502, error: 'sms_gateway_failed' };
      return { ok: true, provider: 'msg91' };
    }

    if (cfg.provider === 'fast2sms') {
      if (!cfg.fast2smsKey) return { ok: false, status: 503, error: 'sms_provider_not_configured' };
      const resp = await fetchImpl('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: { authorization: cfg.fast2smsKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          route: cfg.fast2smsRoute,
          message,
          language: 'unicode',
          flash: 0,
          numbers: to.mobile10,
        }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || (data && data.return === false)) {
        return { ok: false, status: 502, error: 'sms_gateway_failed' };
      }
      return { ok: true, provider: 'fast2sms' };
    }

    return { ok: false, status: 400, error: 'unsupported_sms_provider' };
  }

  async function handleApi(req, res, pathname, searchParams) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders(req));
      res.end();
      return;
    }

    if (crossSiteWriteRefused(req)) {
      return sendJson(req, res, 403, { error: 'cross_site_write_refused' });
    }

    if (pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
      const configuredToken = getAccessToken();
      const suppliedToken = String(req.headers['x-access-key'] || '').trim();
      const smsCfg = getSmsConfig();
      const body = {
        ok: true,
        service: 'aym-smart-ledger-server',
        authProtected: Boolean(configuredToken),
        smsConfigured: Boolean(smsCfg.provider),
        timestamp: new Date().toISOString(),
      };
      if (suppliedToken) {
        if (!configuredToken) return sendJson(req, res, 503, { error: 'server_access_token_not_configured' });
        if (!safeTokenEquals(configuredToken, suppliedToken)) return sendJson(req, res, 401, { error: 'invalid_access_token' });
        body.tokenValid = true;
      }
      return sendJson(req, res, 200, body);
    }

    if (pathname.startsWith('/api/data/')) {
      const configuredToken = getAccessToken();
      if (!configuredToken) return sendJson(req, res, 503, { error: 'server_access_token_not_configured' });
      const suppliedToken = String(req.headers['x-access-key'] || '').trim();
      if (!safeTokenEquals(configuredToken, suppliedToken)) {
        if (tooMany(`auth-fail:${clientIp(req)}`, 30, 15 * 60_000)) {
          return sendJson(req, res, 429, { error: 'too_many_attempts' });
        }
        return sendJson(req, res, 401, { error: 'invalid_access_token' });
      }

      let syncKey = '';
      try {
        syncKey = decodeURIComponent(pathname.slice('/api/data/'.length));
      } catch (_) {
        return sendJson(req, res, 400, { error: 'invalid_sync_key' });
      }
      if (!VALID_DATA_KEY.test(syncKey)) {
        return sendJson(req, res, 400, { error: 'invalid_sync_key' });
      }

      const filePath = path.join(dataDir, `${syncKey}.json`);
      if (req.method === 'GET') {
        const metaOnly = searchParams && searchParams.get('meta') === '1';
        if (metaOnly && metaCache.has(syncKey)) {
          return sendJson(req, res, 200, metaCache.get(syncKey));
        }
        try {
          const raw = await fs.readFile(filePath, 'utf8');
          const stored = JSON.parse(raw);
          if (!stored || typeof stored.record !== 'object') {
            return sendJson(req, res, 404, { error: 'not_found' });
          }
          const meta = {
            updatedAt: stored.updatedAt || null,
            entryCount: Array.isArray(stored.record?.entries) ? stored.record.entries.length : 0,
            partyCount: Array.isArray(stored.record?.parties) ? stored.record.parties.length : 0,
          };
          metaCache.set(syncKey, meta);
          if (metaOnly) return sendJson(req, res, 200, meta);
          return sendJson(req, res, 200, {
            record: stored.record,
            updatedAt: stored.updatedAt || null,
          });
        } catch (err) {
          if (err && err.code === 'ENOENT') return sendJson(req, res, 404, { error: 'not_found' });
          console.error('[AYM Smart Ledger Server] GET /api/data storage_read_failed:', err && err.stack ? err.stack : err);
          return sendJson(req, res, 500, { error: 'storage_read_failed' });
        }
      }

      if (req.method === 'PUT') {
        const body = await readJsonBody(req);
        if (!body || typeof body.record !== 'object' || body.record === null || Array.isArray(body.record)) {
          return sendJson(req, res, 400, { error: 'invalid_record' });
        }

        return await withDataWriteLock(syncKey, async () => {
          let currentUpdatedAt = null;
          try {
            const raw = await fs.readFile(filePath, 'utf8');
            const existing = JSON.parse(raw);
            currentUpdatedAt = existing?.updatedAt || null;
          } catch (err) {
            if (!err || err.code !== 'ENOENT') {
              console.error('[AYM Smart Ledger Server] PUT /api/data storage_read_failed:', err && err.stack ? err.stack : err);
              return sendJson(req, res, 500, { error: 'storage_read_failed' });
            }
          }
          if ('expectedUpdatedAt' in body) {
            const expected = body.expectedUpdatedAt || null;
            if (currentUpdatedAt !== expected) {
              return sendJson(req, res, 409, { error: 'conflict', updatedAt: currentUpdatedAt });
            }
          }

          const priorMs = currentUpdatedAt ? Date.parse(currentUpdatedAt) : 0;
          const updatedAt = new Date(Math.max(Date.now(), Number.isFinite(priorMs) ? priorMs + 1 : 0)).toISOString();
          await writeJsonAtomic(filePath, { record: body.record, updatedAt });
          updateMetaAndNotify(syncKey, body.record, updatedAt);
          return sendJson(req, res, 200, { ok: true, updatedAt });
        });
      }

      return sendJson(req, res, 405, { error: 'method_not_allowed' });
    }

    if (pathname.startsWith('/api/events-ticket/') && req.method === 'POST') {
      const configuredToken = getAccessToken();
      if (!configuredToken) return sendJson(req, res, 503, { error: 'server_access_token_not_configured' });
      const suppliedToken = String(req.headers['x-access-key'] || '').trim();
      if (!safeTokenEquals(configuredToken, suppliedToken)) {
        if (tooMany(`auth-fail:${clientIp(req)}`, 30, 15 * 60_000)) {
          return sendJson(req, res, 429, { error: 'too_many_attempts' });
        }
        return sendJson(req, res, 401, { error: 'invalid_access_token' });
      }
      let syncKey = '';
      try {
        syncKey = decodeURIComponent(pathname.slice('/api/events-ticket/'.length));
      } catch (_) {
        return sendJson(req, res, 400, { error: 'invalid_sync_key' });
      }
      if (!VALID_DATA_KEY.test(syncKey)) {
        return sendJson(req, res, 400, { error: 'invalid_sync_key' });
      }
      if (tooMany(`sse-ticket:${clientIp(req)}`, 60, 60_000)) {
        return sendJson(req, res, 429, { error: 'too_many_attempts' });
      }
      const now = Date.now();
      if (sseTickets.size > 1000) {
        for (const [hash, item] of sseTickets) if (item.expiresAt <= now) sseTickets.delete(hash);
      }
      const ticket = crypto.randomBytes(32).toString('base64url');
      sseTickets.set(sha256Buffer(ticket).toString('hex'), { syncKey, expiresAt: now + 60_000 });
      return sendJson(req, res, 200, { ticket, expiresIn: 60 });
    }

    if (pathname.startsWith('/api/events/') && req.method === 'GET') {
      let syncKey = '';
      try {
        syncKey = decodeURIComponent(pathname.slice('/api/events/'.length));
      } catch (_) {
        return sendJson(req, res, 400, { error: 'invalid_sync_key' });
      }
      if (!VALID_DATA_KEY.test(syncKey)) {
        return sendJson(req, res, 400, { error: 'invalid_sync_key' });
      }
      const rawTicket = String((searchParams && searchParams.get('ticket')) || '');
      const ticketHash = rawTicket ? sha256Buffer(rawTicket).toString('hex') : '';
      const ticket = ticketHash ? sseTickets.get(ticketHash) : null;
      if (!ticket || ticket.syncKey !== syncKey || ticket.expiresAt <= Date.now()) {
        if (ticketHash) sseTickets.delete(ticketHash);
        return sendJson(req, res, 401, { error: 'invalid_or_expired_event_ticket' });
      }
      sseTickets.delete(ticketHash);
      res.writeHead(200, {
        ...corsHeaders(req),
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ syncKey, ok: true })}\n\n`);
      if (!sseSubscribers.has(syncKey)) sseSubscribers.set(syncKey, new Set());
      const subs = sseSubscribers.get(syncKey);
      subs.add(res);
      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch (_) {}
      }, 25_000);
      req.on('close', () => {
        clearInterval(keepAlive);
        subs.delete(res);
      });
      return;
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      for (const token of extractSessionTokens(req)) {
        sessions.delete(sha256Buffer(token).toString('hex'));
      }
      return sendJson(req, res, 200, { ok: true }, { 'Set-Cookie': buildSessionCookie(req, '', 0) });
    }

    if (pathname === '/api/auth/session' && req.method === 'GET') {
      const session = getActiveSession(req);
      if (!session) return sendJson(req, res, 401, { authenticated: false });
      return sendJson(req, res, 200, {
        authenticated: true,
        username: session.username,
        name: session.name,
        role: 'admin',
        expiresAt: new Date(session.expiresAt).toISOString(),
      });
    }

    if (pathname === '/api/auth/signup' && req.method === 'POST') {
      const ip = clientIp(req);
      if (tooMany(`signup:${ip}`, 15, 15 * 60_000)) {
        return sendJson(req, res, 429, { error: 'too_many_attempts' });
      }
      const configuredToken = getAccessToken();
      if (!configuredToken) return sendJson(req, res, 503, { error: 'server_access_token_not_configured' });
      const suppliedToken = String(req.headers['x-access-key'] || '').trim();
      if (!safeTokenEquals(configuredToken, suppliedToken)) {
        return sendJson(req, res, 401, { error: 'invalid_access_token' });
      }

      const body = await readJsonBody(req, 64 * 1024);
      const username = String(body?.username || '').trim();
      const password = String(body?.password || '');
      const name = String(body?.name || username).trim().slice(0, 120);
      const securityQuestion = String(body?.securityQuestion || '').trim().slice(0, 240);
      const securityAnswer = String(body?.securityAnswer || '').trim();
      if (username.length < 2 || username.length > 80 || password.length < 8 || password.length > 128 || !securityQuestion || !securityAnswer) {
        return sendJson(req, res, 400, { error: 'invalid_signup_fields' });
      }

      const existed = await withDataWriteLock('_admins', async () => {
        const admins = await loadAdmins();
        const key = username.toLowerCase();
        const alreadyExists = Boolean(admins[key]);
        admins[key] = {
          username,
          name,
          role: 'admin',
          passwordHash: await hashSecret(password),
          securityQuestion,
          securityAnswerHash: await hashSecret(securityAnswer),
          updatedAt: new Date().toISOString(),
        };
        await writeJsonAtomic(adminsFile, admins);
        return alreadyExists;
      });
      return sendJson(req, res, existed ? 200 : 201, { ok: true, created: !existed, updated: existed });
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const ip = clientIp(req);
      const body = await readJsonBody(req, 64 * 1024);
      const username = String(body?.username || '').trim();
      const password = String(body?.password || '');
      const key = username.toLowerCase();
      if (!username || !password) return sendJson(req, res, 400, { error: 'invalid_request' });

      if (tooMany(`login:${ip}:${key}`, 10, 15 * 60_000) || tooMany(`login-ip:${ip}`, 30, 15 * 60_000)) {
        return sendJson(req, res, 429, { error: 'too_many_attempts' });
      }

      const admins = await loadAdmins();
      const account = admins[key];
      const passwordOk = await verifySecret(account ? account.passwordHash : DUMMY_PASSWORD_HASH, password);
      if (!account || !passwordOk) {
        return sendJson(req, res, 401, { error: 'invalid_credentials' });
      }

      if (sessions.size > 2000) {
        const now = Date.now();
        for (const [k, v] of sessions) if (v.expiresAt <= now) sessions.delete(k);
      }

      const sessionToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = Date.now() + SESSION_TTL_MS;
      sessions.set(sha256Buffer(sessionToken).toString('hex'), {
        username: account.username,
        name: account.name || account.username,
        expiresAt,
      });

      return sendJson(
        req,
        res,
        200,
        {
          ok: true,
          sessionToken,
          expiresAt: new Date(expiresAt).toISOString(),
          user: { username: account.username, name: account.name || account.username, role: 'admin' },
        },
        { 'Set-Cookie': buildSessionCookie(req, sessionToken, Math.floor(SESSION_TTL_MS / 1000)) }
      );
    }

    if (pathname === '/api/sms/send' && req.method === 'POST') {
      const session = getActiveSession(req);
      if (!session) return sendJson(req, res, 401, { error: 'authentication_required' });

      const ip = clientIp(req);
      if (tooMany(`sms:${session.username}`, 30, 5 * 60_000) || tooMany(`sms-ip:${ip}`, 60, 15 * 60_000)) {
        return sendJson(req, res, 429, { error: 'sms_rate_limited' });
      }

      const body = await readJsonBody(req, 64 * 1024);
      const recipient = normalizeMobile(body?.to);
      const message = String(body?.message || '').trim();
      if (!recipient || !message || message.length > 1600) {
        return sendJson(req, res, 400, { error: 'invalid_sms_request' });
      }

      const sent = await dispatchSms(recipient, message);
      if (!sent.ok) return sendJson(req, res, sent.status || 502, { error: sent.error || 'sms_gateway_failed' });
      return sendJson(req, res, 200, { ok: true, provider: sent.provider });
    }

    if (pathname === '/api/party-registration' && req.method === 'POST') {
      const ip = clientIp(req);
      const body = await readJsonBody(req, 64 * 1024);
      const action = String(body?.action || '');
      const mob = normalizeMobile(body?.mobile);
      if (!mob || mob.mobile10.length !== 10 || !['verify_mobile', 'submit_form', 'complete_registration'].includes(action)) {
        return sendJson(req, res, 400, { error: 'invalid_request' });
      }
      const mobile = mob.mobile10;

      if (action === 'verify_mobile') {
        if (tooMany(`preg-vm:${ip}`, 30, 15 * 60_000) || tooMany(`preg-vm-m:${mobile}`, 15, 15 * 60_000)) {
          return sendJson(req, res, 429, { error: 'too_many_attempts' });
        }
        const { matches } = await scanLocalLedgersForMobile(mobile);
        if (matches.length === 0) return sendJson(req, res, 404, { error: 'party_mobile_not_found' });
        if (matches.length > 1) return sendJson(req, res, 409, { error: 'party_mobile_ambiguous' });
        const target = matches[0];
        const accounts = await loadPartyAccounts();
        if (accounts[`${target.syncKey}:${target.party_ref}`]) {
          return sendJson(req, res, 409, { error: 'party_already_registered' });
        }
        // Same rule as the Edge Function: this reply happens before the caller
        // has proved it owns the number. The name is shown in full so he can
        // recognise his record; address and occupation are withheld on purpose.
        return sendJson(req, res, 200, {
          ok: true,
          status: 'eligible',
          masked: true,
          party: previewProfile(target),
        });
      }

      const name = String(body?.name || '').trim();
      const fatherName = String(body?.fatherName || '').trim();
      const birthDate = String(body?.birthDate || '').trim();
      const address = String(body?.address || '').trim();
      const occupation = String(body?.occupation || '').trim();
      const email = String(body?.email || '').trim().toLowerCase();
      const isValidBirthDate = (v) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
        const [y, m, d] = v.split('-').map(Number);
        if (y < 1900 || m < 1 || m > 12 || d < 1 || d > 31) return false;
        const dt = new Date(Date.UTC(y, m - 1, d));
        if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return false;
        return v <= new Date().toISOString().slice(0, 10);
      };
      if (
        name.length < 3 || name.length > 160 ||
        fatherName.length < 2 || fatherName.length > 160 ||
        !isValidBirthDate(birthDate) ||
        address.length < 2 || address.length > 300 ||
        occupation.length > 120 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ) {
        return sendJson(req, res, 400, { error: 'invalid_registration_fields' });
      }

      const { matches, emailOwners } = await scanLocalLedgersForMobile(mobile);
      if (matches.length === 0) return sendJson(req, res, 404, { error: 'party_mobile_not_found' });
      if (matches.length > 1) return sendJson(req, res, 409, { error: 'party_mobile_ambiguous' });
      const target = matches[0];
      const identityKey = `${target.syncKey}:${target.party_ref}`;
      const accounts = await loadPartyAccounts();
      if (accounts[identityKey]) {
        return sendJson(req, res, 409, { error: 'party_already_registered' });
      }
      const owners = emailOwners.get(email);
      if (owners) {
        for (const owner of owners) {
          if (owner !== identityKey) return sendJson(req, res, 409, { error: 'party_email_taken' });
        }
      }

      if (action === 'submit_form') {
        if (tooMany(`preg-sf-m:${mobile}`, 6, 15 * 60_000) || tooMany(`preg-sf-e:${email}`, 6, 15 * 60_000) || tooMany(`preg-sf-ip:${ip}`, 25, 15 * 60_000)) {
          return sendJson(req, res, 429, { error: 'otp_rate_limited' });
        }
        const now = Date.now();
        if (pendingPartyOtps.size > 1000) {
          for (const [k, item] of pendingPartyOtps) if (item.expiresAt <= now) pendingPartyOtps.delete(k);
        }
        const otpCode = String(crypto.randomInt(100000, 1000000));
        pendingPartyOtps.set(mobile, {
          email,
          codeHash: await hashSecret(otpCode),
          expiresAt: now + 10 * 60_000,
          attempts: 0,
        });
        const sent = await dispatchEmailOtp(email, otpCode, name);
        if (!sent.ok) {
          pendingPartyOtps.delete(mobile);
          return sendJson(req, res, sent.status || 502, { error: sent.error || 'otp_unavailable' });
        }
        return sendJson(req, res, 200, { ok: true, email });
      }

      const token = String(body?.token || '').replace(/\D/g, '');
      const password = String(body?.password || '');
      if (token.length < 6 || token.length > 10 || password.length < 8 || password.length > 64) {
        return sendJson(req, res, 400, { error: 'invalid_request' });
      }
      const pending = pendingPartyOtps.get(mobile);
      if (!pending || pending.expiresAt <= Date.now() || pending.email !== email) {
        pendingPartyOtps.delete(mobile);
        return sendJson(req, res, 400, { error: 'invalid_code' });
      }
      pending.attempts += 1;
      if (pending.attempts > 5 || !(await verifySecret(pending.codeHash, token))) {
        if (pending.attempts >= 5) pendingPartyOtps.delete(mobile);
        return sendJson(req, res, 400, { error: 'invalid_code' });
      }
      pendingPartyOtps.delete(mobile);

      const passwordHash = await hashSecret(password);
      const alreadyRegistered = await withDataWriteLock('_party_accounts', async () => {
        const latestAccounts = await loadPartyAccounts();
        if (latestAccounts[identityKey]) return true;
        let nowIso = new Date().toISOString();
        await withDataWriteLock(target.syncKey, async () => {
          const rawLedger = JSON.parse(await fs.readFile(target.filePath, 'utf8'));
          if (!rawLedger || typeof rawLedger.record !== 'object' || rawLedger.record === null) {
            throw new Error('storage_read_failed');
          }
          const priorMs = rawLedger?.updatedAt ? Date.parse(rawLedger.updatedAt) : NaN;
          nowIso = new Date(Math.max(Date.now(), Number.isFinite(priorMs) ? priorMs + 1 : 0)).toISOString();
          rawLedger.record.parties = (rawLedger.record.parties || []).map((p) => {
            if (String(p?.id || '') !== target.party_ref) return p;
            return {
              ...p,
              name,
              mobile: '+91' + mobile,
              email,
              fatherName,
              guardianName: fatherName,
              birthDate,
              address,
              occupation,
              registeredAt: nowIso,
              updatedAt: nowIso,
            };
          });
          rawLedger.updatedAt = nowIso;
          await writeJsonAtomic(target.filePath, rawLedger);
          updateMetaAndNotify(target.syncKey, rawLedger.record, nowIso);
        });
        latestAccounts[identityKey] = {
          syncKey: target.syncKey,
          party_ref: target.party_ref,
          mobile: '+91' + mobile,
          email,
          passwordHash,
          updatedAt: nowIso,
        };
        await writeJsonAtomic(partyAccountsFile, latestAccounts);
        return false;
      });
      if (alreadyRegistered) {
        return sendJson(req, res, 409, { error: 'party_already_registered' });
      }

      return sendJson(req, res, 200, {
        ok: true,
        party: {
          syncKey: target.syncKey,
          party_ref: target.party_ref,
          email,
          mobile: '+91' + mobile,
        },
      });
    }

    if (pathname === '/api/party-auth/login' && req.method === 'POST') {
      const ip = clientIp(req);
      const body = await readJsonBody(req, 64 * 1024);
      const mob = normalizeMobile(body?.mobile);
      const password = String(body?.password || '');
      if (!mob || mob.mobile10.length !== 10 || !password) {
        return sendJson(req, res, 400, { error: 'invalid_request' });
      }
      if (tooMany(`plogin:${ip}:${mob.mobile10}`, 10, 15 * 60_000) || tooMany(`plogin-ip:${ip}`, 30, 15 * 60_000)) {
        return sendJson(req, res, 429, { error: 'too_many_attempts' });
      }
      const { matches } = await scanLocalLedgersForMobile(mob.mobile10);
      if (matches.length !== 1) {
        return sendJson(req, res, 401, { error: 'invalid_party_credentials' });
      }
      const target = matches[0];
      const accounts = await loadPartyAccounts();
      const acct = accounts[`${target.syncKey}:${target.party_ref}`];
      const passwordOk = await verifySecret(acct ? acct.passwordHash : DUMMY_PASSWORD_HASH, password);
      if (!acct || !passwordOk) {
        return sendJson(req, res, 401, { error: 'invalid_party_credentials' });
      }
      return sendJson(req, res, 200, {
        ok: true,
        party: {
          syncKey: target.syncKey,
          party_ref: target.party_ref,
          email: acct.email,
          mobile: '+91' + mob.mobile10,
        },
      });
    }

    return sendJson(req, res, 404, { error: 'not_found' });
  }

  const staticAssetCache = new Map(); // filePath -> { key, etag, br, gzip }
  const COMPRESSIBLE_EXT = /\.(?:html|js|mjs|json|css|svg|txt|webmanifest)$/i;
  let cachedRealStaticDir = null;

  async function getRealStaticDir() {
    if (!cachedRealStaticDir) cachedRealStaticDir = await fs.realpath(staticDir);
    return cachedRealStaticDir;
  }

  async function handleStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    let decoded = '/';
    try {
      decoded = decodeURIComponent(pathname || '/');
    } catch (_) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    if (decoded.includes('\0')) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    const relPath = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
    const resolved = path.resolve(staticDir, relPath);
    if (resolved !== staticDir && !resolved.startsWith(staticDir + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    try {
      const realStaticDir = await getRealStaticDir();
      const stat = await fs.stat(resolved);
      const finalFile = stat.isDirectory() ? path.join(resolved, 'index.html') : resolved;
      const realFinalFile = await fs.realpath(finalFile);
      if (realFinalFile !== realStaticDir && !realFinalFile.startsWith(realStaticDir + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }
      const finalStat = finalFile === resolved ? stat : await fs.stat(finalFile);
      const ext = path.extname(finalFile).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const cacheControl = /\.(?:png|jpg|jpeg|svg|ico)$/i.test(ext) ? 'public, max-age=3600' : 'no-cache';
      const cacheKey = `${finalStat.size}:${Math.trunc(finalStat.mtimeMs)}`;
      const etag = `W/"${finalStat.size.toString(16)}-${Math.trunc(finalStat.mtimeMs).toString(16)}"`;
      const baseHeaders = {
        'Content-Type': contentType,
        'Cache-Control': cacheControl,
        ETag: etag,
        Vary: 'Accept-Encoding',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Content-Security-Policy': CONTENT_SECURITY_POLICY,
      };
      const inm = String(req.headers['if-none-match'] || '');
      if (inm && inm.split(',').some((t) => t.trim() === etag || t.trim() === '*')) {
        res.writeHead(304, baseHeaders);
        res.end();
        return;
      }
      const acceptEncoding = String(req.headers['accept-encoding'] || '');
      const acceptsBrotli = /\bbr\b/i.test(acceptEncoding);
      const acceptsGzip = /\bgzip\b/i.test(acceptEncoding);
      const canCompress = (acceptsBrotli || acceptsGzip) && finalStat.size >= 1024 && COMPRESSIBLE_EXT.test(ext);
      if (canCompress) {
        let cached = staticAssetCache.get(finalFile);
        if (!cached || cached.key !== cacheKey) {
          cached = { key: cacheKey, etag, br: null, gzip: null };
          if (staticAssetCache.size >= 200) staticAssetCache.delete(staticAssetCache.keys().next().value);
          staticAssetCache.set(finalFile, cached);
        } else {
          staticAssetCache.delete(finalFile);
          staticAssetCache.set(finalFile, cached);
        }
        const encoding = acceptsBrotli ? 'br' : 'gzip';
        let compressed = cached[encoding];
        if (!compressed) {
          const raw = await fs.readFile(finalFile);
          compressed = encoding === 'br'
            ? await brotliAsync(raw, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 } })
            : await gzipAsync(raw, { level: 6 });
          cached[encoding] = compressed;
        }
        res.writeHead(200, {
          ...baseHeaders,
          'Content-Encoding': encoding,
          'Content-Length': compressed.length,
        });
        if (req.method === 'HEAD') res.end();
        else res.end(compressed);
        return;
      }
      const data = await fs.readFile(finalFile);
      res.writeHead(200, {
        ...baseHeaders,
        'Content-Length': data.length,
      });
      if (req.method === 'HEAD') res.end();
      else res.end(data);
    } catch (_) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      const parsed = new URL(req.url || '/', 'http://localhost');
      const pathname = parsed.pathname;
      if (pathname === '/api' || pathname.startsWith('/api/')) {
        await handleApi(req, res, pathname, parsed.searchParams);
      } else {
        await handleStatic(req, res, pathname);
      }
    } catch (err) {
      const status = Number(err?.statusCode) || 500;
      const code = status === 400 ? 'invalid_json' : status === 413 ? 'payload_too_large' : 'internal_error';
      /* Never answer a 500 silently: this file used to log only the startup
         line, so a production operator had nothing to diagnose a failed sync
         with. Log the method, the path (never the query string — it can carry
         a one-time SSE ticket) and the error itself; response bodies are
         unchanged. */
      if (status >= 500) {
        const safePath = String(req.url || '').split('?')[0];
        console.error(
          `[AYM Smart Ledger Server] ${req.method} ${safePath} -> ${status} ${code}:`,
          err && err.stack ? err.stack : err,
        );
      }
      if (!res.headersSent) sendJson(req, res, status, { error: code });
      else res.end();
    }
  });

  return server;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  loadDotEnvFile(path.join(__dirname, '.env'));
  const host = String(process.env.HOST || '0.0.0.0').trim() || '0.0.0.0';
  const port = Number(process.env.PORT || 3000);
  const server = createAppServer();
  server.listen(port, host, () => {
    const tokenConfigured = Boolean(String(process.env.ACCESS_TOKEN || '').trim());
    console.log(`[AYM Smart Ledger Server] Listening on http://${host}:${port}`);
    if (!tokenConfigured) {
      console.warn('[AYM Smart Ledger Server] WARNING: ACCESS_TOKEN is not set. Set ACCESS_TOKEN in server/.env to enable /api/data and /api/auth/signup.');
    }
  });
}
