import {
  clientIp,
  createLimiter,
  ipKey,
  json,
  publishableKey,
  secretKey,
  serve,
} from '../_shared/http.ts';

/* Permanent delete for what an Admin removed from the ledger.

   WHY
     A delete in the app takes the record out of the live ledger snapshot and
     leaves a delete mark (kind:id → time) in `data.deleted`. Everything else
     that belonged to a Party kept living in Supabase: the password account,
     the Auth user, the membership rows, the Party's own requests/forms, and
     the copy of the Party that a backup snapshot still carried. "Delete"
     therefore meant "hidden", not "gone".

   WHAT THIS DOES
     The app calls this right after a sync that removed a Party. It reads the
     delete marks of the LIVE snapshots — the caller never sends an id, so a
     caller cannot name somebody else's Party — and, for every Party that no
     live snapshot carries any more:
       * deletes the password account, the auth link and the membership rows;
       * deletes the Party's Auth user, which cascades to that user's
         requests, forms and push subscriptions;
       * deletes the identity the Party used for an e-mail OTP, when that
         identity exists only for this purpose;
       * deletes any portal row left under any sync key.
     Backup snapshots (`*_presync*`, `*_prezero*`) are removed as a whole: the
     ledger policy is one live row per sync name, and a backup row is never
     rewritten in place because the write clock would make it look like the
     newest ledger.

   WHAT IT DOES NOT DO
     It never touches a Party a live snapshot still carries, and it never
     deletes an Auth user that is not a Party login. Delete marks stay in the
     live row: a device that has not synced yet still holds the record, and
     without its mark the next sync would bring it back. */
const tooMany = createLimiter();

const BACKUP_KEY_RE = /_(presync|prezero)/i;
const PARTY_MARK_RE = /^parties:(.+)$/;
/* A device that lost its ledger once marked everything as deleted. Purging
   fifty Parties on one call without the Admin saying so would make that
   mistake permanent, so a larger backlog needs `confirm: true`. */
const MAX_PARTIES_WITHOUT_CONFIRM = 50;

type SnapshotRow = { sync_key: string; updated_at: string; data: Record<string, unknown> | null };

type PurgeResult = {
  ok: true;
  backup_rows_deleted: number;
  parties_purged: number;
  auth_users_deleted: number;
  account_rows_deleted: number;
  portal_rows_deleted: number;
  auth_users_left_alone: number;
};

function authHeaders(serviceKey: string): Record<string, string> {
  return { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey };
}

async function serviceGet(url: string, serviceKey: string, path: string): Promise<unknown[] | null> {
  const response = await fetch(url + '/rest/v1/' + path, {
    headers: authHeaders(serviceKey),
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const body = await response.json().catch(() => null);
  return Array.isArray(body) ? body : null;
}

async function serviceDelete(url: string, serviceKey: string, path: string): Promise<boolean> {
  const response = await fetch(url + '/rest/v1/' + path, {
    method: 'DELETE',
    headers: authHeaders(serviceKey),
    cache: 'no-store',
  });
  return response.ok;
}

/* Only a signed-in Admin of the organization may purge. The caller proves who
   they are with their own session token; the membership table decides. */
async function adminOrganization(
  request: Request,
  url: string,
  serviceKey: string,
  publishable: string,
  requested: string,
): Promise<string> {
  const token = String(request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return '';
  const userResponse = await fetch(url + '/auth/v1/user', {
    headers: { apikey: publishable, Authorization: 'Bearer ' + token },
    cache: 'no-store',
  });
  if (!userResponse.ok) return '';
  const user = await userResponse.json().catch(() => null);
  const uid = String(user?.id || '');
  if (!uid) return '';
  const rows = await serviceGet(
    url, serviceKey,
    'aym_org_members?select=organization_id&auth_user_id=eq.' + encodeURIComponent(uid) +
      '&role=eq.admin&is_active=eq.true&limit=10',
  );
  const orgs = (rows || []).map((row) => String((row as { organization_id?: string })?.organization_id || '')).filter(Boolean);
  if (requested) return orgs.includes(requested) ? requested : '';
  /* An Admin of several Mandals has to name the one to purge. */
  return orgs.length === 1 ? orgs[0] : '';
}

async function readSnapshots(url: string, serviceKey: string, org: string): Promise<SnapshotRow[]> {
  const all: SnapshotRow[] = [];
  const pageSize = 200;
  for (let offset = 0; offset < 5000; offset += pageSize) {
    const response = await fetch(
      url + '/rest/v1/aym_cloud_ledger_snapshots?select=sync_key,updated_at,data&organization_id=eq.' + encodeURIComponent(org) +
        '&order=updated_at.desc&limit=' + pageSize + '&offset=' + offset,
      { headers: authHeaders(serviceKey), cache: 'no-store' },
    );
    if (!response.ok) throw new Error('snapshot_lookup_failed');
    const rows = await response.json().catch(() => null);
    if (!Array.isArray(rows)) throw new Error('snapshot_lookup_failed');
    for (const row of rows) {
      const r = row as { sync_key?: unknown; updated_at?: unknown; data?: unknown };
      const syncKey = String(r?.sync_key || '');
      if (!syncKey) continue;
      all.push({
        sync_key: syncKey,
        updated_at: String(r?.updated_at || ''),
        data: r?.data && typeof r.data === 'object' ? (r.data as Record<string, unknown>) : null,
      });
    }
    if (rows.length < pageSize) break;
  }
  return all;
}

function partyRefsOf(row: SnapshotRow): string[] {
  const parties = row.data?.parties;
  if (!Array.isArray(parties)) return [];
  return parties.map((party) => String((party as { id?: unknown })?.id || '').trim()).filter(Boolean);
}

function partyMarksOf(row: SnapshotRow): Map<string, number> {
  const marks = new Map<string, number>();
  const deleted = row.data?.deleted;
  if (!deleted || typeof deleted !== 'object') return marks;
  for (const [key, value] of Object.entries(deleted as Record<string, unknown>)) {
    const match = PARTY_MARK_RE.exec(key);
    if (!match) continue;
    const ref = match[1].trim();
    if (ref) marks.set(ref, Math.max(marks.get(ref) || 0, Number(value) || 0));
  }
  return marks;
}

async function findAuthUserByEmail(url: string, serviceKey: string, email: string): Promise<string> {
  const wanted = String(email || '').trim().toLowerCase();
  if (!wanted) return '';
  for (let page = 1; page <= 10; page += 1) {
    const response = await fetch(url + '/auth/v1/admin/users?page=' + page + '&per_page=200', {
      headers: authHeaders(serviceKey),
      cache: 'no-store',
    });
    if (!response.ok) return '';
    const body = await response.json().catch(() => null);
    const users = Array.isArray(body) ? body : (Array.isArray(body?.users) ? body.users : []);
    if (!users.length) return '';
    for (const user of users) {
      if (String(user?.email || '').trim().toLowerCase() === wanted && user?.id) return String(user.id);
    }
    if (users.length < 200) return '';
  }
  return '';
}

type AuthUser = {
  id?: unknown;
  email?: unknown;
  app_metadata?: unknown;
  user_metadata?: unknown;
};

function authUserRecord(body: unknown): AuthUser {
  const wrapped = (body as { user?: unknown })?.user;
  return (wrapped && typeof wrapped === 'object' ? wrapped : body) as AuthUser;
}

/* A Party login: the alias account party-password-auth issues. */
function isPartyLogin(record: AuthUser): boolean {
  const meta = record?.app_metadata && typeof record.app_metadata === 'object' ? record.app_metadata as { aym_party_login?: unknown } : {};
  return meta.aym_party_login === true || String(record?.email || '').trim().toLowerCase().endsWith('@login.aym.invalid');
}

/* The identity an e-mail OTP was sent to, created by party-mobile-registration
   or party-mobile-email-otp for exactly that purpose. */
function isVerificationIdentity(record: AuthUser): boolean {
  const meta = record?.user_metadata && typeof record.user_metadata === 'object' ? record.user_metadata as { account_purpose?: unknown } : {};
  return String(meta.account_purpose || '') === 'party_email_verification';
}

/* Delete one Auth user, but only when it is the kind of account the caller
   expects. An Admin's own account must never be removed by a purge, whatever
   the mapping says. */
async function removeAuthUser(
  url: string,
  serviceKey: string,
  id: string,
  isAllowed: (record: AuthUser) => boolean,
): Promise<'deleted' | 'gone' | 'kept'> {
  const path = url + '/auth/v1/admin/users/' + encodeURIComponent(id);
  const read = await fetch(path, { headers: authHeaders(serviceKey), cache: 'no-store' });
  if (!read.ok) return 'gone';
  const user = await read.json().catch(() => null);
  if (!isAllowed(authUserRecord(user))) return 'kept';
  const removed = await fetch(path, { method: 'DELETE', headers: authHeaders(serviceKey) });
  return removed.ok ? 'deleted' : 'kept';
}

/* A Party that verified an e-mail address owns one more Auth user: the
   identity the OTP was sent to. It has no password and no membership, so
   nothing links it to the Party except the address in the portal row. Remove
   it only when it was created for exactly that purpose and still belongs to
   nobody. */
async function verificationIdentities(url: string, serviceKey: string, org: string, ref: string): Promise<string[]> {
  const rows = await serviceGet(
    url, serviceKey,
    'aym_party_portal?select=data&organization_id=eq.' + encodeURIComponent(org) + '&party_ref=eq.' + encodeURIComponent(ref),
  );
  const mails = new Set<string>();
  for (const row of rows || []) {
    const data = (row as { data?: unknown })?.data;
    const parties = data && typeof data === 'object' ? (data as { parties?: unknown }).parties : null;
    if (!Array.isArray(parties)) continue;
    for (const party of parties) {
      const mail = String((party as { email?: unknown })?.email || '').trim().toLowerCase();
      if (mail && !mail.endsWith('@login.aym.invalid')) mails.add(mail);
    }
  }
  const ids: string[] = [];
  for (const mail of mails) {
    const id = await findAuthUserByEmail(url, serviceKey, mail);
    if (!id || ids.includes(id)) continue;
    /* Somebody may have started using that address as an Admin since: a
       membership row means the account is theirs now, so leave it alone. */
    const members = await serviceGet(url, serviceKey, 'aym_org_members?select=id&auth_user_id=eq.' + encodeURIComponent(id) + '&limit=1');
    if (members && members.length) continue;
    ids.push(id);
  }
  return ids;
}

async function purgeParty(url: string, serviceKey: string, org: string, ref: string, result: PurgeResult): Promise<void> {
  const scope = 'organization_id=eq.' + encodeURIComponent(org) + '&party_ref=eq.' + encodeURIComponent(ref);
  const authUserIds = new Set<string>();
  for (const path of [
    'aym_party_password_accounts?select=auth_user_id&' + scope,
    'aym_party_auth_links?select=auth_user_id&' + scope,
    'aym_org_members?select=auth_user_id&' + scope + '&role=eq.party',
  ]) {
    for (const row of (await serviceGet(url, serviceKey, path)) || []) {
      const id = String((row as { auth_user_id?: unknown })?.auth_user_id || '');
      if (id) authUserIds.add(id);
    }
  }
  /* Read the portal row before it is deleted: the verification address lives
     nowhere else. */
  const verificationIds = await verificationIdentities(url, serviceKey, org, ref);
  for (const id of authUserIds) {
    const outcome = await removeAuthUser(url, serviceKey, id, isPartyLogin);
    if (outcome === 'deleted') result.auth_users_deleted += 1;
    else if (outcome === 'kept') result.auth_users_left_alone += 1;
  }
  for (const id of verificationIds) {
    const outcome = await removeAuthUser(url, serviceKey, id, isVerificationIdentity);
    if (outcome === 'deleted') result.auth_users_deleted += 1;
    else if (outcome === 'kept') result.auth_users_left_alone += 1;
  }
  /* Whatever the cascade left behind (a mapping that pointed at another user,
     a row written after the user was read). */
  for (const path of [
    'aym_party_password_accounts?' + scope,
    'aym_party_auth_links?' + scope,
    'aym_org_members?' + scope + '&role=eq.party',
  ]) {
    if (await serviceDelete(url, serviceKey, path)) result.account_rows_deleted += 1;
  }
  if (await serviceDelete(url, serviceKey, 'aym_party_portal?' + scope)) result.portal_rows_deleted += 1;
  result.parties_purged += 1;
}

async function handle(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const url = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const serviceKey = secretKey();
  const publishable = publishableKey();
  if (!url || !serviceKey || !publishable) return json({ error: 'function_not_configured' }, 500);

  let input: { organization_id?: unknown; confirm?: unknown } = {};
  try { input = await request.json(); } catch (_) { /* an empty body is a valid call */ }

  try {
    const org = await adminOrganization(request, url, serviceKey, publishable, String(input?.organization_id || '').trim());
    if (!org) return json({ error: 'admin_required' }, 403);
    if (tooMany('purge-org:' + org, 10, 15 * 60_000) || tooMany('purge-ip:' + ipKey(clientIp(request)), 30, 15 * 60_000)) {
      return json({ error: 'too_many_attempts' }, 429);
    }

    const rows = await readSnapshots(url, serviceKey, org);
    const live = rows.filter((row) => !BACKUP_KEY_RE.test(row.sync_key));
    const backups = rows.filter((row) => BACKUP_KEY_RE.test(row.sync_key));

    const liveRefs = new Set<string>();
    const marks = new Map<string, number>();
    for (const row of live) {
      for (const ref of partyRefsOf(row)) liveRefs.add(ref);
      for (const [ref, at] of partyMarksOf(row)) marks.set(ref, Math.max(marks.get(ref) || 0, at));
    }
    /* A mark only means "deleted" while no live snapshot carries the Party. */
    const purgeRefs = [...marks.keys()].filter((ref) => !liveRefs.has(ref)).sort();
    if (purgeRefs.length > MAX_PARTIES_WITHOUT_CONFIRM && input?.confirm !== true) {
      return json({ ok: false, needs_confirm: true, parties: purgeRefs.length }, 409);
    }

    const result: PurgeResult = {
      ok: true,
      backup_rows_deleted: 0,
      parties_purged: 0,
      auth_users_deleted: 0,
      account_rows_deleted: 0,
      portal_rows_deleted: 0,
      auth_users_left_alone: 0,
    };
    for (const ref of purgeRefs) await purgeParty(url, serviceKey, org, ref, result);
    for (const row of backups) {
      const path = 'aym_cloud_ledger_snapshots?organization_id=eq.' + encodeURIComponent(org) + '&sync_key=eq.' + encodeURIComponent(row.sync_key);
      if (await serviceDelete(url, serviceKey, path)) result.backup_rows_deleted += 1;
    }
    return json(result);
  } catch (_) {
    /* Never echo an id, an address or a token back to the caller. */
    return json({ error: 'purge_failed' }, 500);
  }
}

serve(handle);
