import {
  clientIp,
  createLimiter,
  json,
  publishableKey,
  secretKey,
  serve,
} from '../_shared/http.ts';

const tooMany = createLimiter();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BACKUP_KEY_RE = /_(presync|prezero)/i;

function digits(value: unknown): string { return String(value || '').replace(/\D/g, ''); }
function mobile10(value: unknown): string {
  const d = digits(value);
  return d.length >= 10 ? d.slice(-10) : '';
}

type SnapshotRow = {
  organization_id: string;
  sync_key: string;
  updated_at: string;
  users: Array<{
    id?: string;
    role?: string;
    username?: string;
    name?: string;
    mobile?: string;
    email?: string;
  }>;
};

type AdminCandidate = {
  organization_id: string;
  sync_key: string;
  email: string;
  mobile: string;
  user_id: string;
  username: string;
  name: string;
};

function sortSnapshots(rows: SnapshotRow[]): SnapshotRow[] {
  return rows.slice().sort((a, b) => {
    const aBak = BACKUP_KEY_RE.test(a.sync_key) ? 1 : 0;
    const bBak = BACKUP_KEY_RE.test(b.sync_key) ? 1 : 0;
    if (aBak !== bBak) return aBak - bBak;
    return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
  });
}

async function fetchLedgerSnapshots(url: string, serviceKey: string): Promise<SnapshotRow[]> {
  const out: SnapshotRow[] = [];
  for (let offset = 0; offset < 10000; offset += 500) {
    const response = await fetch(
      url + '/rest/v1/aym_cloud_ledger_snapshots?select=organization_id,sync_key,updated_at,users:data->users&order=organization_id.asc,sync_key.asc&limit=500',
      {
        headers: {
          apikey: serviceKey,
          Authorization: 'Bearer ' + serviceKey,
          Range: offset + '-' + (offset + 499),
          'Range-Unit': 'items',
        },
        cache: 'no-store',
      },
    );
    if (!response.ok) throw new Error('admin_lookup_failed');
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('admin_lookup_failed');
    for (const row of rows) {
      const orgId = String(row?.organization_id || '').trim();
      const syncKey = String(row?.sync_key || '').trim();
      if (!orgId || !syncKey) continue;
      out.push({
        organization_id: orgId,
        sync_key: syncKey,
        updated_at: String(row?.updated_at || ''),
        users: Array.isArray(row?.users) ? row.users : [],
      });
    }
    if (rows.length < 500) break;
  }
  return sortSnapshots(out);
}

async function fetchOrgAdminEmails(url: string, serviceKey: string, orgId: string): Promise<string[]> {
  const path =
    'aym_org_members?select=auth_user_id&organization_id=eq.' +
    encodeURIComponent(orgId) +
    '&role=eq.admin&is_active=eq.true&limit=5';
  const resp = await fetch(url + '/rest/v1/' + path, {
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
    cache: 'no-store',
  });
  if (!resp.ok) return [];
  const members = await resp.json().catch(() => []);
  if (!Array.isArray(members)) return [];
  const emails: string[] = [];
  for (const m of members) {
    const uid = String(m?.auth_user_id || '').trim();
    if (!uid) continue;
    const uResp = await fetch(url + '/auth/v1/admin/users/' + encodeURIComponent(uid), {
      headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
      cache: 'no-store',
    });
    if (!uResp.ok) continue;
    const u = await uResp.json().catch(() => null);
    const mail = String(u?.email || u?.user?.email || '').trim().toLowerCase();
    if (EMAIL_RE.test(mail) && !mail.endsWith('@login.aym.invalid')) emails.push(mail);
  }
  return emails;
}

async function passwordGrant(url: string, publishable: string, email: string, password: string) {
  const response = await fetch(url + '/auth/v1/token?grant_type=password', {
    method: 'POST',
    headers: {
      apikey: publishable,
      Authorization: 'Bearer ' + publishable,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
    cache: 'no-store',
  });
  const auth = await response.json().catch(() => null);
  return { ok: response.ok, auth };
}

function revokeToken(url: string, publishable: string, token: string): void {
  if (!token) return;
  fetch(url + '/auth/v1/logout', {
    method: 'POST',
    headers: { apikey: publishable, Authorization: 'Bearer ' + token },
  }).catch(() => {});
}

async function verifyAdminMembership(url: string, serviceKey: string, authUserId: string, preferredOrgId: string): Promise<string> {
  const path =
    'aym_org_members?select=organization_id,role,is_active&auth_user_id=eq.' +
    encodeURIComponent(authUserId) +
    '&role=eq.admin&is_active=eq.true';
  const resp = await fetch(url + '/rest/v1/' + path, {
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
    cache: 'no-store',
  });
  if (!resp.ok) return '';
  const rows = await resp.json().catch(() => []);
  if (!Array.isArray(rows) || !rows.length) return '';
  if (preferredOrgId) {
    const exact = rows.find((r) => String(r?.organization_id || '') === preferredOrgId);
    if (exact) return preferredOrgId;
  }
  return String(rows[0]?.organization_id || '').trim();
}

function bestSyncKeyFor(snapshots: SnapshotRow[], orgId: string): string {
  const live = snapshots.find((s) => s.organization_id === orgId && !BACKUP_KEY_RE.test(s.sync_key));
  if (live) return live.sync_key;
  const anyRow = snapshots.find((s) => s.organization_id === orgId);
  return anyRow ? anyRow.sync_key : 'main';
}

async function handle(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const url = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const serviceKey = secretKey();
  const publishable = publishableKey();
  if (!url || !serviceKey || !publishable) return json({ error: 'function_not_configured' }, 500);

  let input: { action?: string; mobile?: string; email?: string; password?: string };
  try { input = await request.json(); } catch (_) { return json({ error: 'invalid_request' }, 400); }

  const action = String(input.action || '');
  const mobile = mobile10(input.mobile);
  const rawEmail = String(input.email || '').trim().toLowerCase();
  const email = EMAIL_RE.test(rawEmail) ? rawEmail : '';
  const password = String(input.password || '');

  if (action !== 'login' || (!mobile && !email) || password.length < 6 || password.length > 128) {
    return json({ error: 'invalid_request' }, 400);
  }

  const loginKey = mobile ? 'mobile:' + mobile : 'email:' + email;
  const ipPart = clientIp(request) || 'unknown';
  if (
    tooMany('admin-pw-login:' + loginKey + ':' + ipPart, 10, 15 * 60_000) ||
    tooMany('admin-pw-login-identity:' + loginKey, 30, 15 * 60_000)
  ) {
    return json({ error: 'too_many_attempts' }, 429);
  }

  try {
    const snapshots = await fetchLedgerSnapshots(url, serviceKey);
    const candidates: AdminCandidate[] = [];
    const seenKeys = new Set<string>();
    const blankEmailOrgs = new Map<string, AdminCandidate>();

    const pushCandidate = (c: AdminCandidate) => {
      if (!c.email || !EMAIL_RE.test(c.email) || c.email.endsWith('@login.aym.invalid')) return;
      const k = c.organization_id + ':' + c.email;
      if (seenKeys.has(k)) return;
      seenKeys.add(k);
      candidates.push(c);
    };

    for (const snap of snapshots) {
      for (const u of snap.users) {
        if (!u || String(u.role || '').toLowerCase() !== 'admin') continue;
        const uMobile = mobile10(u.mobile) || mobile10(u.username);
        const uEmail = String(u.email || '').trim().toLowerCase();
        const matchesMobile = !!mobile && uMobile === mobile;
        const matchesEmail = !!email && uEmail === email;
        if (!matchesMobile && !matchesEmail) continue;

        const base: AdminCandidate = {
          organization_id: snap.organization_id,
          sync_key: bestSyncKeyFor(snapshots, snap.organization_id),
          email: uEmail,
          mobile: uMobile ? '+91' + uMobile : (mobile ? '+91' + mobile : ''),
          user_id: String(u.id || '').trim(),
          username: String(u.username || '').trim(),
          name: String(u.name || '').trim(),
        };
        if (EMAIL_RE.test(uEmail)) {
          pushCandidate(base);
        } else if (matchesMobile && !blankEmailOrgs.has(snap.organization_id)) {
          blankEmailOrgs.set(snap.organization_id, base);
        }
      }
    }

    for (const [orgId, base] of blankEmailOrgs) {
      const orgEmails = await fetchOrgAdminEmails(url, serviceKey, orgId);
      for (const orgEmail of orgEmails) {
        pushCandidate({ ...base, email: orgEmail });
      }
    }

    if (email) {
      pushCandidate({
        organization_id: '',
        sync_key: '',
        email,
        mobile: mobile ? '+91' + mobile : '',
        user_id: '',
        username: '',
        name: '',
      });
    }

    if (!candidates.length) return json({ error: 'invalid_admin_credentials' }, 401);

    for (const candidate of candidates) {
      const grant = await passwordGrant(url, publishable, candidate.email, password);
      const auth = grant.auth;
      const user = auth && auth.user;
      if (!grant.ok || !auth?.access_token || !auth?.refresh_token || !user?.id) continue;
      if (!user.email_confirmed_at || user.app_metadata?.aym_party_login === true) {
        revokeToken(url, publishable, auth.access_token);
        continue;
      }
      const orgId = await verifyAdminMembership(url, serviceKey, String(user.id), candidate.organization_id);
      if (!orgId) {
        revokeToken(url, publishable, auth.access_token);
        continue;
      }
      const syncKey = candidate.sync_key || bestSyncKeyFor(snapshots, orgId);
      let userId = candidate.user_id;
      let username = candidate.username;
      let name = candidate.name;
      let resolvedMobile = candidate.mobile;
      if (!userId) {
        const snap = snapshots.find((s) => s.organization_id === orgId && s.sync_key === syncKey) || snapshots.find((s) => s.organization_id === orgId);
        const match = snap?.users.find((u) => u && String(u.role || '').toLowerCase() === 'admin' && (
          String(u.email || '').trim().toLowerCase() === candidate.email ||
          (mobile && (mobile10(u.mobile) === mobile || mobile10(u.username) === mobile))
        ));
        if (match) {
          userId = String(match.id || '').trim();
          username = String(match.username || '').trim();
          name = String(match.name || '').trim();
          const m = mobile10(match.mobile) || mobile10(match.username);
          if (m) resolvedMobile = '+91' + m;
        }
      }
      return json({
        session: auth,
        user,
        admin: {
          organization_id: orgId,
          sync_key: syncKey,
          email: String(user.email || candidate.email).trim().toLowerCase(),
          mobile: resolvedMobile,
          user_id: userId,
          username,
          name,
        },
      });
    }

    return json({ error: 'invalid_admin_credentials' }, 401);
  } catch (_) {
    return json({ error: 'invalid_admin_credentials' }, 401);
  }
}

serve(handle);
