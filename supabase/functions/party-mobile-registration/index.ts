const attempts = new Map<string, { count: number; resetAt: number }>();

function tooMany(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (attempts.size > 5000) {
    for (const [k, v] of attempts) if (v.resetAt <= now) attempts.delete(k);
  }
  const cur = attempts.get(key);
  if (!cur || cur.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  cur.count += 1;
  return cur.count > limit;
}

function clientIp(request: Request): string {
  return (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
}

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

function mobile10(value: unknown): string {
  const d = String(value || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : '';
}

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

type SnapshotCandidate = {
  organization_id: string;
  sync_key: string;
  party_ref: string;
  name: string;
  fatherName: string;
  address: string;
  occupation: string;
  email: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function findPartiesByMobile(url: string, serviceKey: string, mobile: string): Promise<{ matches: SnapshotCandidate[]; emailSet: Map<string, Set<string>> }> {
  const byIdentity = new Map<string, SnapshotCandidate>();
  const emailSet = new Map<string, Set<string>>(); // email -> set of "org:party_ref"

  for (let offset = 0; offset < 10000; offset += 500) {
    const response = await fetch(
      url + '/rest/v1/aym_cloud_ledger_snapshots?select=organization_id,sync_key,parties:data->parties&order=organization_id.asc,sync_key.asc&limit=500',
      {
        headers: {
          apikey: serviceKey,
          Authorization: 'Bearer ' + serviceKey,
          Range: offset + '-' + (offset + 499),
          'Range-Unit': 'items',
        },
        cache: 'no-store',
      }
    );
    if (!response.ok) throw new Error('ledger_lookup_failed');
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('ledger_lookup_failed');

    for (const row of rows) {
      const orgId = String(row?.organization_id || '');
      const syncKey = String(row?.sync_key || '');
      const parties = Array.isArray(row?.parties) ? row.parties : [];
      if (!orgId || !syncKey) continue;

      for (const p of parties) {
        const ref = String(p?.id || '').trim();
        if (!ref) continue;
        const identity = orgId + ':' + ref;
        const pMail = String(p?.email || p?.partyEmail || p?.emailAddress || '').trim().toLowerCase();
        if (pMail) {
          if (!emailSet.has(pMail)) emailSet.set(pMail, new Set<string>());
          emailSet.get(pMail)!.add(identity);
        }
        if (mobile10(p?.mobile) === mobile) {
          if (!byIdentity.has(identity)) {
            byIdentity.set(identity, {
              organization_id: orgId,
              sync_key: syncKey,
              party_ref: ref,
              name: String(p?.name || '').trim(),
              fatherName: String(p?.fatherName || p?.guardianName || '').trim(),
              address: String(p?.address || '').trim(),
              occupation: String(p?.occupation || '').trim(),
              email: pMail,
            });
          }
        }
      }
    }
    if (rows.length < 500) break;
  }

  return { matches: Array.from(byIdentity.values()), emailSet };
}

async function isAlreadyRegistered(url: string, serviceKey: string, orgId: string, partyRef: string): Promise<boolean> {
  const path =
    'aym_party_password_accounts?select=auth_user_id&organization_id=eq.' +
    encodeURIComponent(orgId) +
    '&party_ref=eq.' +
    encodeURIComponent(partyRef) +
    '&limit=1';
  const resp = await fetch(url + '/rest/v1/' + path, {
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
    cache: 'no-store',
  });
  if (!resp.ok) throw new Error('registration_check_failed');
  const rows = await resp.json();
  return Array.isArray(rows) && rows.length > 0;
}

async function isEmailTakenInPortal(url: string, serviceKey: string, email: string, ownIdentity: string): Promise<boolean> {
  const path = 'aym_party_portal?select=organization_id,party_ref&email=eq.' + encodeURIComponent(email) + '&limit=5';
  const resp = await fetch(url + '/rest/v1/' + path, {
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
    cache: 'no-store',
  });
  if (!resp.ok) throw new Error('portal_lookup_failed');
  const rows = await resp.json();
  if (!Array.isArray(rows)) return false;
  return rows.some((r) => String(r?.organization_id || '') + ':' + String(r?.party_ref || '') !== ownIdentity);
}

async function sendRegistrationEmailOtp(url: string, serviceKey: string, publishableKey: string, email: string): Promise<Response> {
  // First try sending Magic Link OTP to an existing Auth user (uses the {{ .Token }} template).
  let otpResp = await fetch(url + '/auth/v1/otp', {
    method: 'POST',
    headers: { apikey: publishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, create_user: false }),
  });
  if (otpResp.ok || otpResp.status === 429) return otpResp;

  // Brand-new email: create an OTP-ready Auth record so GoTrue sends the numeric Magic Link OTP
  // instead of a link-only signup confirmation mail, without granting any organization/portal role.
  await fetch(url + '/auth/v1/admin/users', {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: 'Bearer ' + serviceKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      email_confirm: true,
      user_metadata: { account_purpose: 'party_email_verification' },
    }),
  }).catch(() => null);

  otpResp = await fetch(url + '/auth/v1/otp', {
    method: 'POST',
    headers: { apikey: publishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, create_user: false }),
  });
  return otpResp;
}

async function partyAlias(orgId: string, partyRef: string): Promise<string> {
  const input = new TextEncoder().encode(orgId + ':' + partyRef);
  const digest = await crypto.subtle.digest('SHA-256', input);
  const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return 'party-' + hex.slice(0, 32) + '@login.aym.invalid';
}

async function authAdmin(url: string, serviceKey: string, method: string, path: string, body?: unknown) {
  const response = await fetch(url + '/auth/v1/admin/users' + path, {
    method,
    headers: {
      apikey: serviceKey,
      Authorization: 'Bearer ' + serviceKey,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error('party_auth_update_failed');
  return data;
}

async function restUpsert(url: string, serviceKey: string, path: string, body: unknown) {
  const response = await fetch(url + '/rest/v1/' + path, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: 'Bearer ' + serviceKey,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('party_mapping_update_failed');
}

function validateFormFields(input: Record<string, unknown>) {
  const name = String(input.name || '').trim();
  const fatherName = String(input.fatherName || '').trim();
  const address = String(input.address || '').trim();
  const occupation = String(input.occupation || '').trim();
  const email = String(input.email || '').trim().toLowerCase();

  if (
    name.length < 3 || name.length > 160 ||
    fatherName.length < 2 || fatherName.length > 160 ||
    address.length < 2 || address.length > 300 ||
    occupation.length > 120 ||
    !EMAIL_RE.test(email) ||
    email.endsWith('@login.aym.invalid')
  ) {
    return null;
  }
  return { name, fatherName, address, occupation, email };
}

async function handle(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const url = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const serviceKey = envKey('SUPABASE_SECRET_KEYS') || envKey('SUPABASE_SERVICE_ROLE_KEY');
  const publishableKey = envKey('SUPABASE_PUBLISHABLE_KEYS') || envKey('SUPABASE_ANON_KEY');
  if (!url || !serviceKey || !publishableKey) return json({ error: 'function_not_configured' }, 500);

  let input: Record<string, unknown>;
  try {
    input = await request.json();
  } catch (_) {
    return json({ error: 'invalid_request' }, 400);
  }

  const action = String(input?.action || '');
  const mobile = mobile10(input?.mobile);
  if (!mobile || !['verify_mobile', 'submit_form', 'complete_registration'].includes(action)) {
    return json({ error: 'invalid_request' }, 400);
  }

  const ip = clientIp(request);

  try {
    if (action === 'verify_mobile') {
      if (tooMany('reg-vm-ip:' + ip, 30, 15 * 60_000) || tooMany('reg-vm-mob:' + mobile, 15, 15 * 60_000)) {
        return json({ error: 'too_many_attempts' }, 429);
      }

      const { matches } = await findPartiesByMobile(url, serviceKey, mobile);
      if (matches.length === 0) return json({ error: 'party_mobile_not_found' }, 404);
      if (matches.length > 1) return json({ error: 'party_mobile_ambiguous' }, 409);

      const target = matches[0];
      if (await isAlreadyRegistered(url, serviceKey, target.organization_id, target.party_ref)) {
        return json({ error: 'party_already_registered' }, 409);
      }

      return json({
        ok: true,
        status: 'eligible',
        party: {
          name: target.name,
          fatherName: target.fatherName,
          address: target.address,
          occupation: target.occupation,
          email: target.email,
        },
      });
    }

    const fields = validateFormFields(input);
    if (!fields) return json({ error: 'invalid_registration_fields' }, 400);

    if (action === 'submit_form') {
      if (
        tooMany('reg-sf-mob:' + mobile, 6, 15 * 60_000) ||
        tooMany('reg-sf-mail:' + fields.email, 6, 15 * 60_000) ||
        tooMany('reg-sf-ip:' + ip, 25, 15 * 60_000)
      ) {
        return json({ error: 'otp_rate_limited' }, 429);
      }

      const { matches, emailSet } = await findPartiesByMobile(url, serviceKey, mobile);
      if (matches.length === 0) return json({ error: 'party_mobile_not_found' }, 404);
      if (matches.length > 1) return json({ error: 'party_mobile_ambiguous' }, 409);

      const target = matches[0];
      const ownIdentity = target.organization_id + ':' + target.party_ref;
      if (await isAlreadyRegistered(url, serviceKey, target.organization_id, target.party_ref)) {
        return json({ error: 'party_already_registered' }, 409);
      }

      const ownersInLedger = emailSet.get(fields.email);
      if (ownersInLedger) {
        for (const id of ownersInLedger) {
          if (id !== ownIdentity) return json({ error: 'party_email_taken' }, 409);
        }
      }
      if (await isEmailTakenInPortal(url, serviceKey, fields.email, ownIdentity)) {
        return json({ error: 'party_email_taken' }, 409);
      }

      const otpResp = await sendRegistrationEmailOtp(url, serviceKey, publishableKey, fields.email);
      if (!otpResp.ok) {
        return json(
          { error: otpResp.status === 429 ? 'otp_rate_limited' : 'otp_unavailable' },
          otpResp.status === 429 ? 429 : 502
        );
      }

      return json({ ok: true, email: fields.email });
    }

    // action === 'complete_registration'
    const token = String(input?.token || '').replace(/\D/g, '');
    const password = String(input?.password || '');
    if (token.length < 6 || token.length > 10 || password.length < 8 || password.length > 64) {
      return json({ error: 'invalid_request' }, 400);
    }

    if (
      tooMany('reg-cr-mob:' + mobile, 10, 15 * 60_000) ||
      tooMany('reg-cr-ip:' + ip, 30, 15 * 60_000)
    ) {
      return json({ error: 'too_many_attempts' }, 429);
    }

    const { matches, emailSet } = await findPartiesByMobile(url, serviceKey, mobile);
    if (matches.length === 0) return json({ error: 'party_mobile_not_found' }, 404);
    if (matches.length > 1) return json({ error: 'party_mobile_ambiguous' }, 409);

    const target = matches[0];
    const ownIdentity = target.organization_id + ':' + target.party_ref;
    if (await isAlreadyRegistered(url, serviceKey, target.organization_id, target.party_ref)) {
      return json({ error: 'party_already_registered' }, 409);
    }

    const ownersInLedger = emailSet.get(fields.email);
    if (ownersInLedger) {
      for (const id of ownersInLedger) {
        if (id !== ownIdentity) return json({ error: 'party_email_taken' }, 409);
      }
    }
    if (await isEmailTakenInPortal(url, serviceKey, fields.email, ownIdentity)) {
      return json({ error: 'party_email_taken' }, 409);
    }

    // Verify OTP sent to the Party's entered Email ID.
    const verifyResp = await fetch(url + '/auth/v1/verify', {
      method: 'POST',
      headers: { apikey: publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: fields.email, token, type: 'email' }),
    });
    const verified = await verifyResp.json().catch(() => null);
    if (
      !verifyResp.ok ||
      !verified?.access_token ||
      !verified?.user?.id ||
      String(verified.user.email || '').trim().toLowerCase() !== fields.email
    ) {
      return json({ error: 'invalid_code' }, 400);
    }

    // Revoke temporary email OTP token (Party uses separate internal password account).
    fetch(url + '/auth/v1/logout', {
      method: 'POST',
      headers: { apikey: publishableKey, Authorization: 'Bearer ' + verified.access_token },
    }).catch(() => {});

    // Persist profile + verified email into the ledger snapshot atomically (rebuilds portal projection).
    const rpcResp = await fetch(url + '/rest/v1/rpc/aym_complete_party_mobile_registration', {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: 'Bearer ' + serviceKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_organization_id: target.organization_id,
        p_sync_key: target.sync_key,
        p_party_ref: target.party_ref,
        p_mobile: mobile,
        p_email: fields.email,
        p_name: fields.name,
        p_father_name: fields.fatherName,
        p_address: fields.address,
        p_occupation: fields.occupation,
      }),
    });
    const rpcResult = await rpcResp.json().catch(() => null);
    if (!rpcResp.ok) {
      const msg = String(rpcResult?.message || rpcResult?.error || '');
      if (msg.includes('party_already_registered')) return json({ error: 'party_already_registered' }, 409);
      if (msg.includes('party_email_taken')) return json({ error: 'party_email_taken' }, 409);
      if (msg.includes('party_mobile_not_found')) return json({ error: 'party_mobile_not_found' }, 404);
      return json({ error: 'registration_save_failed' }, 500);
    }

    // Create separate Party password Auth identity & link membership.
    const aliasEmail = await partyAlias(target.organization_id, target.party_ref);
    let partyAuthUserId = '';
    const createdUser = await authAdmin(url, serviceKey, 'POST', '', {
      email: aliasEmail,
      password,
      email_confirm: true,
      user_metadata: { account_type: 'party' },
    });
    partyAuthUserId = String(createdUser?.id || createdUser?.user?.id || '');
    if (!partyAuthUserId) throw new Error('party_auth_create_failed');

    try {
      await authAdmin(url, serviceKey, 'PUT', '/' + encodeURIComponent(partyAuthUserId), {
        email: aliasEmail,
        email_confirm: true,
        password,
        app_metadata: { aym_party_login: true },
      });
      await restUpsert(url, serviceKey, 'aym_party_auth_links', {
        organization_id: target.organization_id,
        auth_user_id: partyAuthUserId,
        party_ref: target.party_ref,
      });
      await restUpsert(url, serviceKey, 'aym_org_members', {
        organization_id: target.organization_id,
        auth_user_id: partyAuthUserId,
        role: 'party',
        party_ref: target.party_ref,
        is_active: true,
      });
      await restUpsert(url, serviceKey, 'aym_party_password_accounts', {
        organization_id: target.organization_id,
        party_ref: target.party_ref,
        auth_user_id: partyAuthUserId,
        phone: '+91' + mobile,
        updated_at: new Date().toISOString(),
      });
    } catch (linkErr) {
      try {
        await fetch(
          url + '/rest/v1/aym_party_auth_links?organization_id=eq.' + encodeURIComponent(target.organization_id) + '&auth_user_id=eq.' + encodeURIComponent(partyAuthUserId),
          { method: 'DELETE', headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey } }
        );
      } catch (_) {}
      try {
        await fetch(
          url + '/rest/v1/aym_org_members?organization_id=eq.' + encodeURIComponent(target.organization_id) + '&auth_user_id=eq.' + encodeURIComponent(partyAuthUserId) + '&role=eq.party&party_ref=eq.' + encodeURIComponent(target.party_ref),
          { method: 'DELETE', headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey } }
        );
      } catch (_) {}
      try {
        await authAdmin(url, serviceKey, 'DELETE', '/' + encodeURIComponent(partyAuthUserId));
      } catch (_) {}
      throw linkErr;
    }

    // Sign in immediately so the Party lands directly in their dashboard.
    const authResponse = await fetch(url + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: {
        apikey: publishableKey,
        Authorization: 'Bearer ' + publishableKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: aliasEmail, password }),
      cache: 'no-store',
    });
    const auth = await authResponse.json().catch(() => null);
    if (!authResponse.ok || !auth?.access_token || !auth?.refresh_token) {
      return json({ ok: true, requires_login: true, mobile });
    }

    return json({
      ok: true,
      session: auth,
      user: auth.user,
      party: {
        organization_id: target.organization_id,
        party_ref: target.party_ref,
        email: fields.email,
        mobile: '+91' + mobile,
      },
    });
  } catch (_) {
    return json({ error: 'registration_service_failed' }, 500);
  }
}

Deno.serve(async (request) => {
  const cors = corsFor(request);
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  let response: Response;
  try {
    response = await handle(request);
  } catch (_) {
    response = json({ error: 'internal_error' }, 500);
  }
  for (const [k, v] of Object.entries(cors)) response.headers.set(k, v);
  return response;
});
