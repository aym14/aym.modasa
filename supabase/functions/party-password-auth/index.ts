import {
  clientIp,
  corsFor,
  createLimiter,
  envKey,
  ipKey,
  json,
  serve,
  secretKey,
  publishableKey,
} from '../_shared/http.ts';

const tooMany = createLimiter();

function digits(value: unknown): string { return String(value || '').replace(/\D/g, ''); }
function looksLikeEmail(value: unknown): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim()); }
function mobile10(value: unknown): string {
  const d = digits(value);
  return d.length >= 10 ? d.slice(-10) : '';
}
type Target = { organization_id: string; party_ref: string; email: string; mobile: string };

/* The Party's own identity in the ledger is its mobile number, so that is what
   login is keyed on now: the ledger snapshot is searched instead of the portal
   projection. A Party that an Admin has never given an e-mail address can sign
   in, and the projection stays a read-side detail. Rows are read in bounded
   pages of 500 so a large Mandal never returns a partial directory. */
type LedgerParty = {
  organization_id: string; sync_key: string; party_ref: string;
  name: string; mobile: string; email: string;
};

async function ledgerParties(url: string, serviceKey: string): Promise<LedgerParty[]> {
  const out: LedgerParty[] = [];
  for (let offset = 0; offset < 10000; offset += 500) {
    const response = await fetch(
      url + '/rest/v1/aym_cloud_ledger_snapshots?select=organization_id,sync_key,parties:data->parties&order=organization_id.asc,sync_key.asc&limit=500',
      {
        headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, Range: offset + '-' + (offset + 499), 'Range-Unit': 'items' },
        cache: 'no-store',
      },
    );
    if (!response.ok) throw new Error('party_lookup_failed');
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('party_lookup_failed');
    for (const row of rows) {
      const orgId = String(row?.organization_id || '');
      const syncKey = String(row?.sync_key || '');
      const parties = Array.isArray(row?.parties) ? row.parties : [];
      if (!orgId || !syncKey) continue;
      for (const party of parties) {
        const ref = String(party?.id || '').trim();
        if (!ref) continue;
        out.push({
          organization_id: orgId, sync_key: syncKey, party_ref: ref,
          name: String(party?.name || '').trim(),
          mobile: '+91' + mobile10(party?.mobile),
          email: String(party?.email || '').trim().toLowerCase(),
        });
      }
    }
    if (rows.length < 500) break;
  }
  return out;
}

const BACKUP_KEY_RE = /_(presync|prezero)/i;

/* One mobile may legitimately appear twice (a real handset and, say, the mobile
   an Admin used as a placeholder). A login is only allowed when exactly one
   ledger Party carries it AND it owns a password account, otherwise the answer
   is the same generic refusal. Live snapshots always rank ahead of backup
   snapshots so a party signs into its current ledger rather than a pre-sync copy. */
async function findTarget(url: string, serviceKey: string, mobile: string, allParties?: LedgerParty[]): Promise<Target[]> {
  const parties = allParties || await ledgerParties(url, serviceKey);
  const live = new Map<string, Target>();
  const backup = new Map<string, Target>();
  for (const party of parties) {
    if (mobile10(party.mobile) !== mobile) continue;
    const key = party.organization_id + ':' + party.party_ref;
    const target: Target = {
      organization_id: party.organization_id,
      party_ref: party.party_ref,
      email: party.email,
      mobile: party.mobile,
    };
    if (BACKUP_KEY_RE.test(party.sync_key)) backup.set(key, target);
    else live.set(key, target);
  }
  if (live.size > 0) return Array.from(live.values());
  return Array.from(backup.values());
}

/* Email login is a secondary route. It is only safe when exactly one Party
   record owns the address; shared addresses must use the Party's mobile. */
async function findTargetByEmail(url: string, serviceKey: string, email: string): Promise<Target[]> {
  const parties = await ledgerParties(url, serviceKey);
  const live = new Map<string, Target>();
  const backup = new Map<string, Target>();
  for (const party of parties) {
    if (String(party.email || '').trim().toLowerCase() !== email) continue;
    const key = party.organization_id + ':' + party.party_ref;
    const target: Target = {
      organization_id: party.organization_id,
      party_ref: party.party_ref,
      email: party.email,
      mobile: party.mobile,
    };
    if (BACKUP_KEY_RE.test(party.sync_key)) backup.set(key, target);
    else live.set(key, target);
  }
  return live.size ? Array.from(live.values()) : Array.from(backup.values());
}

async function rebindOrphanedPartyAccount(
  url: string,
  serviceKey: string,
  oldOrgId: string,
  oldPartyRef: string,
  authUserId: string,
  target: Target,
): Promise<void> {
  await rest(
    url,
    serviceKey,
    'aym_party_password_accounts?organization_id=eq.' + encodeURIComponent(oldOrgId) + '&party_ref=eq.' + encodeURIComponent(oldPartyRef) + '&auth_user_id=eq.' + encodeURIComponent(authUserId),
    'PATCH',
    { party_ref: target.party_ref, phone: target.mobile, updated_at: new Date().toISOString() },
  );
  await rest(
    url,
    serviceKey,
    'aym_party_auth_links?organization_id=eq.' + encodeURIComponent(oldOrgId) + '&auth_user_id=eq.' + encodeURIComponent(authUserId),
    'PATCH',
    { party_ref: target.party_ref },
  );
  await rest(
    url,
    serviceKey,
    'aym_org_members?organization_id=eq.' + encodeURIComponent(oldOrgId) + '&auth_user_id=eq.' + encodeURIComponent(authUserId) + '&role=eq.party',
    'PATCH',
    { party_ref: target.party_ref, is_active: true },
  );
}

type OwnResult = { target: Target } | { ambiguous: true } | null;

/* Which Party record does this verified identity own?
   An e-mail address and a mobile number are no longer unique in this ledger: a
   family shares a handset, the same person is kept under two refs, or several
   records were registered from one address. So "exactly one row or nothing" is
   gone. The typed mobile narrows the rows; the chosen `party_ref` picks one when
   the Party picked one on the chooser screen. Two rows that still fit means the
   caller has to choose — that is a question, not a data-repair job for the Admin. */
async function ownParty(
  url: string,
  serviceKey: string,
  identity: string,
  partyRef: string,
  mobile: string,
): Promise<OwnResult> {
  if (!identity) return null;
  const path = 'aym_party_portal?select=organization_id,sync_key,party_ref,parties:data->parties&email=eq.' + encodeURIComponent(identity) + '&limit=20';
  const response = await fetch(url + '/rest/v1/' + path, {
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey }, cache: 'no-store',
  });
  if (!response.ok) return null;
  const rows = await response.json().catch(() => null);
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const matches: Target[] = [];
  for (const row of rows) {
    const ref = String(row?.party_ref || '');
    const parties = Array.isArray(row?.parties) ? row.parties : [];
    const party = parties.find((p: { id?: string }) => String(p?.id || '') === ref);
    if (!party) continue;
    if (partyRef && ref !== partyRef) continue;
    if (mobile && mobile10(party?.mobile) !== mobile) continue;
    matches.push({
      organization_id: String(row.organization_id), party_ref: ref,
      email: String(row.email), mobile: '+91' + mobile10(party?.mobile),
    });
  }
  if (matches.length === 1) return { target: matches[0] };
  if (matches.length > 1) return { ambiguous: true };
  return null;
}

async function partyAlias(target: Target): Promise<string> {
  const input = new TextEncoder().encode(target.organization_id + ':' + target.party_ref);
  const digest = await crypto.subtle.digest('SHA-256', input);
  const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return 'party-' + hex.slice(0, 32) + '@login.aym.invalid';
}

async function passwordGrant(url: string, publishable: string, alias: string, password: string) {
  const response = await fetch(url + '/auth/v1/token?grant_type=password', {
    method: 'POST',
    headers: { apikey: publishable, Authorization: 'Bearer ' + publishable, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: alias, password }),
    cache: 'no-store',
  });
  const auth = await response.json().catch(() => null);
  return { ok: response.ok, auth };
}

/** A real Party session: same user, a session, and the Party flag set. */
function isPartySession(grant: { ok: boolean; auth: any }, authUserId: string): boolean {
  const auth = grant && grant.auth;
  return !!(
    grant.ok &&
    auth &&
    auth.access_token &&
    auth.refresh_token &&
    String(auth.user?.id || '') === authUserId &&
    auth.user?.app_metadata?.aym_party_login === true
  );
}

async function authAdmin(url: string, serviceKey: string, method: string, path: string, body?: unknown) {
  const response = await fetch(url + '/auth/v1/admin/users' + path, {
    method,
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error('party_auth_update_failed');
  return data;
}

async function rest(url: string, serviceKey: string, path: string, method: string, body?: unknown) {
  const headers: Record<string, string> = { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' };
  if (method.toUpperCase() === 'POST') headers.Prefer = 'resolution=merge-duplicates,return=minimal';
  const response = await fetch(url + '/rest/v1/' + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const table = path.split('?')[0];
    const failure = table === 'aym_party_auth_links' ? 'party_auth_link_write_failed'
      : table === 'aym_org_members' ? 'party_membership_write_failed'
      : table === 'aym_party_password_accounts' ? 'party_password_account_write_failed'
      : 'party_mapping_update_failed';
    throw new Error(failure);
  }
}

async function handle(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const url = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const serviceKey = secretKey();
  const publishable = publishableKey();
  const authorization = request.headers.get('Authorization') || '';
  const accessToken = authorization.replace(/^Bearer\s+/i, '').trim();
  if (!url || !serviceKey || !publishable) return json({ error: 'function_not_configured' }, 500);

  let input: { action?: string; mobile?: string; email?: string; password?: string; party_ref?: string };
  try { input = await request.json(); } catch (_) { return json({ error: 'invalid_request' }, 400); }
  const mobile = mobile10(input.mobile);
  const email = String(input.email || '').trim().toLowerCase();
  const partyRef = String(input.party_ref || '').trim();
  const password = String(input.password || '');
  const action = String(input.action || '');
  const validPasswordLength = action === 'set_password'
    ? password.length >= 8 && password.length <= 64
    : action === 'login' && password.length >= 6 && password.length <= 128;
  /* Mobile is the primary identity. A unique registered email is accepted only
     as the legacy secondary path; shared addresses must use mobile instead. */
  const validLoginIdentity = !!mobile || looksLikeEmail(email);
  if (!validPasswordLength || !['set_password', 'login'].includes(action) || (action === 'set_password' && !mobile) || (action === 'login' && !validLoginIdentity)) {
    return json({ error: 'invalid_request' }, 400);
  }

  try {
    if (input.action === 'login') {
      const loginKey = mobile ? 'mobile:' + mobile : 'email:' + email;
      if (tooMany('pw-login:' + loginKey + ':' + clientIp(request), 10, 15 * 60_000) || tooMany('pw-login-identity:' + loginKey, 30, 15 * 60_000)) return json({ error: 'too_many_attempts' }, 429);
      const targets = mobile ? await findTarget(url, serviceKey, mobile) : await findTargetByEmail(url, serviceKey, email);
      if (!mobile && targets.length !== 1) return json({ error: 'invalid_party_credentials' }, 401);
      /* One mobile can be stored more than once — the same person under a second
         sync key, or an Admin re-adding a Party. Refusing every duplicate would
         lock that holder out for good, so instead the password decides: each
         candidate Party that owns a password account is tried, and the first
         one the password opens is the caller. Nothing is revealed about which
         Parties exist, because a wrong password fails all of them.
         A single candidate keeps the old, cheaper path. */
      if (targets.length === 0) return json({ error: 'invalid_party_credentials' }, 401);
      if (targets.length > 1 && tooMany('pw-login-multi:' + mobile, 10, 15 * 60_000)) return json({ error: 'too_many_attempts' }, 429);
      let livePartyRefs: Set<string> | null = null;
      for (const target of targets) {
        const accountPath = 'aym_party_password_accounts?select=auth_user_id&organization_id=eq.' + encodeURIComponent(target.organization_id) + '&party_ref=eq.' + encodeURIComponent(target.party_ref);
        const accountResponse = await fetch(url + '/rest/v1/' + accountPath, { headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey }, cache: 'no-store' });
        const accounts = await accountResponse.json().catch(() => null);
        if (accountResponse.ok && Array.isArray(accounts) && accounts.length === 1 && accounts[0]?.auth_user_id) {
          const authUserId = String(accounts[0].auth_user_id);
          const alias = await partyAlias(target);
          let grant = await passwordGrant(url, publishable, alias, password);
          if (!isPartySession(grant, authUserId)) {
            /* Only repair alias mapping if the password grant did NOT fail for plain wrong password,
               and strictly rate-limit repairs per Auth user so wrong-password floods cannot write DB. */
            const gAuth = grant && grant.auth;
            const grantErr = String((gAuth && (gAuth.error_description || gAuth.msg || gAuth.error)) || '').toLowerCase();
            const needsRepair = grantErr.includes('not_found') || grantErr.includes('user not found');
            if (!needsRepair || tooMany('pw-alias-repair:' + authUserId, 2, 15 * 60_000)) continue;
            try {
              await authAdmin(url, serviceKey, 'PUT', '/' + encodeURIComponent(authUserId), {
                email: alias, email_confirm: true,
                app_metadata: { aym_party_login: true },
              });
            } catch (_) { continue; }
            grant = await passwordGrant(url, publishable, alias, password);
            if (!isPartySession(grant, authUserId)) continue;
          }
          return json({ session: grant.auth, user: grant.auth.user, party: { organization_id: target.organization_id, party_ref: target.party_ref, email: target.email, mobile: target.mobile } });
        }

        /* If the Admin deleted and re-added this Party under a new party_ref,
           the password account may still point at the removed party_ref for the
           same phone in the same organization. Verify the password FIRST against
           the existing Auth user; only after verification succeeds, re-bind the
           orphaned mapping to the live party_ref so the Party lands directly in
           its live cloud ledger. */
        const targetMobile = mobile || mobile10(target.mobile);
        if (!targetMobile) continue;
        const byPhonePath = 'aym_party_password_accounts?select=auth_user_id,party_ref,phone&organization_id=eq.' + encodeURIComponent(target.organization_id) + '&phone=eq.' + encodeURIComponent('+91' + targetMobile);
        const byPhoneResp = await fetch(url + '/rest/v1/' + byPhonePath, { headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey }, cache: 'no-store' });
        const byPhoneRows = await byPhoneResp.json().catch(() => null);
        if (!byPhoneResp.ok || !Array.isArray(byPhoneRows) || byPhoneRows.length !== 1 || !byPhoneRows[0]?.auth_user_id) continue;
        const orphan = byPhoneRows[0];
        const oldRef = String(orphan.party_ref || '');
        if (!livePartyRefs) {
          livePartyRefs = new Set<string>();
          for (const lp of await ledgerParties(url, serviceKey)) {
            if (!BACKUP_KEY_RE.test(lp.sync_key)) livePartyRefs.add(lp.organization_id + ':' + lp.party_ref);
          }
        }
        if (!oldRef || oldRef === target.party_ref || livePartyRefs.has(target.organization_id + ':' + oldRef)) continue;
        const authUserId = String(orphan.auth_user_id);
        let authUserData: { email?: string; user?: { email?: string } } | null = null;
        try { authUserData = await authAdmin(url, serviceKey, 'GET', '/' + encodeURIComponent(authUserId)); } catch (_) { continue; }
        const currentAlias = String(authUserData?.email || authUserData?.user?.email || '').trim().toLowerCase();
        if (!currentAlias) continue;
        let grant = await passwordGrant(url, publishable, currentAlias, password);
        if (!isPartySession(grant, authUserId)) continue;
        const newAlias = await partyAlias(target);
        try {
          await rebindOrphanedPartyAccount(url, serviceKey, target.organization_id, oldRef, authUserId, target);
          if (currentAlias !== newAlias) {
            await authAdmin(url, serviceKey, 'PUT', '/' + encodeURIComponent(authUserId), {
              email: newAlias, email_confirm: true,
              app_metadata: { aym_party_login: true },
            });
            const refreshed = await passwordGrant(url, publishable, newAlias, password);
            if (isPartySession(refreshed, authUserId)) grant = refreshed;
          }
        } catch (_) { continue; }
        return json({ session: grant.auth, user: grant.auth.user, party: { organization_id: target.organization_id, party_ref: target.party_ref, email: target.email, mobile: target.mobile } });
      }
      return json({ error: 'invalid_party_credentials' }, 401);
    }
    if (!accessToken) return json({ error: 'email_verification_required' }, 401);
    if (tooMany('pw-set:' + ipKey(clientIp(request)), 20, 15 * 60_000)) return json({ error: 'too_many_attempts' }, 429);
    const userResponse = await fetch(url + '/auth/v1/user', {
      headers: { apikey: publishable, Authorization: 'Bearer ' + accessToken }, cache: 'no-store',
    });
    const verifiedUser = await userResponse.json().catch(() => null);
    const verifiedEmail = String(verifiedUser?.email || '').trim().toLowerCase();
    if (!userResponse.ok || !verifiedUser?.id || !verifiedUser?.email_confirmed_at || !verifiedEmail) {
      return json({ error: 'email_verification_required' }, 401);
    }

    /* A Party password is only ever issued for a Party the caller already
       proved they are: their verified identity must own a projection row and
       the mobile they typed must be that Party's own number. */
    /* The database is the single authority on "which Party is this": a real
       e-mail published in the ledger and a portal key both resolve to the same
       Party key, so set_password accepts either session. */
    const identityResp = await fetch(url + '/rest/v1/rpc/aym_party_identity', {
      method: 'POST',
      headers: { apikey: publishable, Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
      body: '{}', cache: 'no-store',
    });
    if (!identityResp.ok) return json({ error: 'party_identity_lookup_failed' }, 502);
    const resolvedIdentity = await identityResp.json().catch(() => null);
    if (typeof resolvedIdentity !== 'string' || !resolvedIdentity.trim()) {
      return json({ error: 'party_identity_unavailable' }, 401);
    }
    const identity = resolvedIdentity.trim().toLowerCase();
    const own = await ownParty(url, serviceKey, identity, partyRef, mobile);
    if (!own || ('ambiguous' in own)) {
      return json({ error: own ? 'party_mobile_ambiguous' : 'party_email_mobile_mismatch' }, 409);
    }
    const target: Target = own.target;
    const accountPath = 'aym_party_password_accounts?select=auth_user_id,phone&organization_id=eq.' + encodeURIComponent(target.organization_id) + '&party_ref=eq.' + encodeURIComponent(target.party_ref);
    const accountResponse = await fetch(url + '/rest/v1/' + accountPath, {
      headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey }, cache: 'no-store',
    });
    if (!accountResponse.ok) throw new Error('party_mapping_lookup_failed');
    const accounts = await accountResponse.json();
    if (!Array.isArray(accounts) || accounts.length > 1) throw new Error('party_mapping_lookup_failed');

    let partyAuthUserId = accounts[0]?.auth_user_id || '';
    let created = false;
    const aliasEmail = await partyAlias(target);
    if (!partyAuthUserId) {
      const createdUser = await authAdmin(url, serviceKey, 'POST', '', {
        email: aliasEmail, password, email_confirm: true,
        user_metadata: { account_type: 'party' },
      });
      partyAuthUserId = String(createdUser?.id || createdUser?.user?.id || '');
      if (!partyAuthUserId) throw new Error('party_auth_create_failed');
      created = true;
    }

    /* Make the scoped DB mappings idempotently before changing an existing
       password. A mapping failure must not report failure after silently
       changing the Party's password in Auth. */
    try {
      await rest(url, serviceKey, 'aym_party_auth_links?on_conflict=organization_id,auth_user_id,party_ref', 'POST', {
        organization_id: target.organization_id, auth_user_id: partyAuthUserId, party_ref: target.party_ref,
      });
      await rest(url, serviceKey, 'aym_org_members?on_conflict=organization_id,auth_user_id', 'POST', {
        organization_id: target.organization_id, auth_user_id: partyAuthUserId,
        role: 'party', party_ref: target.party_ref, is_active: true,
      });
      await rest(url, serviceKey, 'aym_party_password_accounts?on_conflict=organization_id,party_ref', 'POST', {
        organization_id: target.organization_id, party_ref: target.party_ref,
        auth_user_id: partyAuthUserId, phone: target.mobile, updated_at: new Date().toISOString(),
      });
      await authAdmin(url, serviceKey, 'PUT', '/' + encodeURIComponent(partyAuthUserId), {
        email: aliasEmail, email_confirm: true, password,
        app_metadata: { aym_party_login: true },
      });
    } catch (error) {
      if (created) {
        try { await rest(url, serviceKey, 'aym_org_members?organization_id=eq.' + encodeURIComponent(target.organization_id) + '&auth_user_id=eq.' + encodeURIComponent(partyAuthUserId), 'DELETE'); } catch (_) {}
        try { await rest(url, serviceKey, 'aym_party_auth_links?organization_id=eq.' + encodeURIComponent(target.organization_id) + '&auth_user_id=eq.' + encodeURIComponent(partyAuthUserId) + '&party_ref=eq.' + encodeURIComponent(target.party_ref), 'DELETE'); } catch (_) {}
        try { await rest(url, serviceKey, 'aym_party_password_accounts?organization_id=eq.' + encodeURIComponent(target.organization_id) + '&party_ref=eq.' + encodeURIComponent(target.party_ref), 'DELETE'); } catch (_) {}
        try { await authAdmin(url, serviceKey, 'DELETE', '/' + encodeURIComponent(partyAuthUserId)); } catch (_) {}
      }
      throw error;
    }
    return json({ ok: true });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    const safeCodes = new Set([
      'party_password_setup_failed', 'party_mapping_lookup_failed', 'party_auth_create_failed',
      'party_auth_update_failed', 'party_auth_link_write_failed', 'party_membership_write_failed',
      'party_password_account_write_failed', 'party_mapping_update_failed',
    ]);
    return json({ error: safeCodes.has(code) ? code : 'party_password_setup_failed' }, 400);
  }
}

serve(handle);
