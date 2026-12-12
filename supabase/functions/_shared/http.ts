/* Shared plumbing for every AYM Edge Function — imports are relative on purpose:
 * `supabase functions deploy` bundles each function directory on its own, so a
 * `_shared/` module inside `functions/` is included without extra steps, while a
 * bare specifier (jsr:/npm:) would add a dependency to audit.
 *
 * Why this file exists: tooMany / clientIp / corsFor / envKey were copy-pasted
 * into six functions and had already drifted —
 *   * envKey() had a different precedence in push-send (anon key last) than in
 *     the other five, which is how a missing service key could silently
 *     downgrade push delivery instead of failing loudly.
 *   * party-bootstrap had no tooMany at all.
 *   * every clientIp() read the FIRST x-forwarded-for hop, which is a header the
 *     caller writes, so every IP-keyed limit could be evaded and a stripped
 *     header collapsed all callers into one bucket.
 *
 * Nothing here imports a third party. Everything is pure and testable.
 */

/* ------------------------------------------------------------------ responses */

/** JSON with no CORS headers; the wrapper adds them so preflight cannot miss. */
export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/* ------------------------------------------------------------------ CORS */

/**
 * Set AYM_ALLOWED_ORIGINS (comma separated, e.g. https://aym14.github.io) to lock
 * CORS. Unset keeps the historical "*" for existing deployments, but marks every
 * response with an explicit warning header so the permissive setting is observable.
 */
export function corsFor(request: Request, env: (name: string) => string = envKey): Record<string, string> {
  const base: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Expose-Headers': 'X-AYM-CORS-Warning',
  };
  const allowed = env('AYM_ALLOWED_ORIGINS')
    .split(',')
    .map((value) => trimTrailing(value.trim(), '/'))
    .filter(Boolean);
  if (!allowed.length) return { ...base, 'Access-Control-Allow-Origin': '*', 'X-AYM-CORS-Warning': 'AYM_ALLOWED_ORIGINS_unset' };
  const origin = trimTrailing(String(request.headers.get('Origin') || ''), '/');
  return allowed.includes(origin)
    ? { ...base, 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    : { ...base, Vary: 'Origin' };
}

/* ------------------------------------------------------------------ env */

/**
 * Read one environment value. Supabase injects the newer plural secrets
 * (SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS) as a JSON object with a
 * `default` member, and the legacy ones as a plain string.
 */
export function envKey(name: string): string {
  const raw = Deno.env.get(name) || '';
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'string' ? parsed : String((parsed as Record<string, unknown>).default || '');
  } catch (_) {
    return raw;
  }
}

/** The secret (service) key, or '' — never falls back to the publishable key. */
export function secretKey(env: (name: string) => string = envKey): string {
  return env('SUPABASE_SECRET_KEYS') || env('SUPABASE_SERVICE_ROLE_KEY');
}

/** The publishable (anon) key, or ''. */
export function publishableKey(env: (name: string) => string = envKey): string {
  return env('SUPABASE_PUBLISHABLE_KEYS') || env('SUPABASE_ANON_KEY');
}

/* ------------------------------------------------------------------ caller ip */

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const IPV6ISH = /^[0-9a-f:.]+$/i;

/**
 * The caller's address, or '' when nothing trustworthy is available.
 *
 * Supabase terminates TLS and appends the real peer to x-forwarded-for, so the
 * LEAF we trust is the LAST entry: everything before it is whatever the client
 * sent. Reading the first entry (the old behaviour) let any caller mint a new
 * rate-limit bucket per request.
 *
 * When no forwarding header exists at all the address is unknowable, and ''
 * says so. Callers must then key their limits on the ACCOUNT and not on an
 * address, because 'unknown' would put every anonymous caller in one bucket
 * where one attacker can lock everybody out.
 */
export function clientIp(request: Request): string {
  const forwarded = String(request.headers.get('x-forwarded-for') || '');
  const hops = forwarded.split(',').map((value) => value.trim()).filter(Boolean);
  if (hops.length) {
    const leaf = hops[hops.length - 1];
    if (IPV4.test(leaf) || (leaf.includes(':') && IPV6ISH.test(leaf))) return leaf;
  }
  const real = String(request.headers.get('x-real-ip') || '').trim();
  if (IPV4.test(real) || (real.includes(':') && IPV6ISH.test(real))) return real;
  return '';
}

/** Rate-limit key suffix: the address when known, otherwise a single shared bucket. */
export function ipKey(ip: string): string {
  return ip || 'shared';
}

/* ------------------------------------------------------------------ throttle */

const WINDOW_CAP = 5000;

/**
 * Best-effort per-instance throttle. Supabase Auth keeps the global limits; this
 * only stops one instance from hammering a gateway. A hard global limit would
 * need a counter table (see supabase/README-GU.md).
 */
export function createLimiter() {
  const attempts = new Map<string, { count: number; resetAt: number }>();
  return function tooMany(key: string, limit: number, windowMs: number): boolean {
    const now = Date.now();
    let cur = attempts.get(key);
    if (cur && cur.resetAt <= now) {
      attempts.delete(key);
      cur = undefined;
    }
    if (!cur) {
      if (attempts.size >= WINDOW_CAP) {
        for (const [k, v] of attempts) if (v.resetAt <= now) attempts.delete(k);
        if (attempts.size >= WINDOW_CAP) return true;
      }
      attempts.set(key, { count: 1, resetAt: now + windowMs });
      return false;
    }
    cur.count += 1;
    return cur.count > limit;
  };
}

/* ------------------------------------------------------------------ small helpers */

export function trimTrailing(text: string, char: string): string {
  let out = String(text);
  while (out.endsWith(char)) out = out.slice(0, -1);
  return out;
}

/** Throw if a required env value is missing, so a function fails loudly. */
export function requireEnv(names: string[], env: (name: string) => string = envKey): Record<string, string> {
  const out: Record<string, string> = {};
  const missing: string[] = [];
  for (const name of names) {
    const value = env(name);
    if (!value) missing.push(name);
    else out[name] = value;
  }
  if (missing.length) throw new Error('missing_env:' + missing.join(','));
  return out;
}

/* ------------------------------------------------------------------ wrapper */

/**
 * Wrap a handler with CORS, method preflight and a JSON 500 instead of a stack
 * trace. Every function used to spell this out by hand.
 */
export function serve(handle: (request: Request) => Promise<Response>): void {
  Deno.serve(async (request: Request) => {
    const cors = corsFor(request);
    if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
    let response: Response;
    try {
      response = await handle(request);
    } catch (_) {
      response = json({ error: 'internal_error' }, 500);
    }
    for (const [key, value] of Object.entries(cors)) response.headers.set(key, value);
    return response;
  });
}
