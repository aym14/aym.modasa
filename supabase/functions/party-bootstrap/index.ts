import {
  clientIp,
  corsFor,
  createLimiter,
  ipKey,
  json,
  publishableKey,
  serve,
} from '../_shared/http.ts';

/* This was the only function with no throttle at all. It is unauthenticated up to
   the bearer check and it fans out to /auth/v1/user plus a REST query per call. */
const tooMany = createLimiter();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function handle(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (tooMany('bootstrap:' + ipKey(clientIp(request)), 120, 60_000)) {
    return json({ error: 'too_many_requests' }, 429);
  }

  const url = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const publishable = publishableKey();
  if (!url || !publishable) return json({ error: 'function_not_configured' }, 500);

  const authorization = request.headers.get('Authorization') || '';
  const accessToken = authorization.replace(/^Bearer\s+/i, '').trim();
  if (!accessToken) return json({ error: 'authentication_required' }, 401);

  let organizationId = '';
  try {
    const body = await request.json();
    organizationId = typeof body?.organization_id === 'string' ? body.organization_id.trim() : '';
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  if (!UUID_RE.test(organizationId)) {
    return json({ error: 'invalid_organization_id' }, 400);
  }

  const userResp = await fetch(url + '/auth/v1/user', {
    headers: {
      apikey: publishable,
      Authorization: 'Bearer ' + accessToken,
    },
    cache: 'no-store',
  });
  const user = await userResp.json().catch(() => null);
  if (!userResp.ok || !user?.id || !user?.email_confirmed_at) {
    return json({ error: 'invalid_session' }, 401);
  }

  // Query with the caller's JWT so RLS strictly enforces membership ownership.
  const memberQuery =
    url +
    '/rest/v1/aym_org_members?select=organization_id,role,party_ref,is_active&organization_id=eq.' +
    encodeURIComponent(organizationId) +
    '&is_active=eq.true&limit=1';
  const memberResp = await fetch(memberQuery, {
    headers: {
      apikey: publishable,
      Authorization: 'Bearer ' + accessToken,
    },
    cache: 'no-store',
  });
  if (!memberResp.ok) {
    return json({ error: 'membership_lookup_failed' }, 500);
  }
  const rows = await memberResp.json().catch(() => null);
  const membership = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  if (!membership) return json({ error: 'organization_access_denied' }, 403);

  return json({
    organization_id: membership.organization_id,
    role: membership.role,
    party_ref: membership.party_ref ?? null,
  }, 200);
}

serve(handle);
