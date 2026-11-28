/* Set AYM_ALLOWED_ORIGINS (comma separated, e.g. https://aym14.github.io) to lock CORS; unset keeps "*". */
function corsFor(request: Request): Record<string, string> {
  const base: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
  const allowed = String(Deno.env.get('AYM_ALLOWED_ORIGINS') || '').split(',').map((v) => v.trim().replace(/\/+$/, '')).filter(Boolean);
  if (!allowed.length) return { ...base, 'Access-Control-Allow-Origin': '*' };
  const origin = String(request.headers.get('Origin') || '').replace(/\/+$/, '');
  return allowed.includes(origin) ? { ...base, 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : { ...base, Vary: 'Origin' };
}

function envKey(name: string): string {
  const raw = Deno.env.get(name) || '';
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'string' ? parsed : String(parsed.default || '');
  } catch (_) {
    return raw;
  }
}

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function handle(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const url = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const publishableKey = envKey('SUPABASE_PUBLISHABLE_KEYS') || envKey('SUPABASE_ANON_KEY');
  if (!url || !publishableKey) return json(500, { error: 'function_not_configured' });

  const authorization = request.headers.get('Authorization') || '';
  const accessToken = authorization.replace(/^Bearer\s+/i, '').trim();
  if (!accessToken) return json(401, { error: 'authentication_required' });

  let organizationId = '';
  try {
    const body = await request.json();
    organizationId = typeof body?.organization_id === 'string' ? body.organization_id.trim() : '';
  } catch {
    return json(400, { error: 'invalid_json' });
  }

  if (!UUID_RE.test(organizationId)) {
    return json(400, { error: 'invalid_organization_id' });
  }

  const userResp = await fetch(url + '/auth/v1/user', {
    headers: {
      apikey: publishableKey,
      Authorization: 'Bearer ' + accessToken,
    },
    cache: 'no-store',
  });
  const user = await userResp.json().catch(() => null);
  if (!userResp.ok || !user?.id) {
    return json(401, { error: 'invalid_session' });
  }

  // Query with the caller's JWT so RLS strictly enforces membership ownership.
  const memberQuery =
    url +
    '/rest/v1/aym_org_members?select=organization_id,role,party_ref,is_active&organization_id=eq.' +
    encodeURIComponent(organizationId) +
    '&is_active=eq.true&limit=1';
  const memberResp = await fetch(memberQuery, {
    headers: {
      apikey: publishableKey,
      Authorization: 'Bearer ' + accessToken,
    },
    cache: 'no-store',
  });
  if (!memberResp.ok) {
    return json(500, { error: 'membership_lookup_failed' });
  }
  const rows = await memberResp.json().catch(() => null);
  const membership = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  if (!membership) return json(403, { error: 'organization_access_denied' });

  return json(200, {
    organization_id: membership.organization_id,
    role: membership.role,
    party_ref: membership.party_ref ?? null,
  });
}

Deno.serve(async (request) => {
  const cors = corsFor(request);
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  let response: Response;
  try {
    response = await handle(request);
  } catch (_) {
    response = json(500, { error: 'internal_error' });
  }
  for (const [k, v] of Object.entries(cors)) response.headers.set(k, v);
  return response;
});
