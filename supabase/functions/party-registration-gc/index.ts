import { json, secretKey as readSecretKey, serve } from '../_shared/http.ts';

function constEq(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

const USER_PAGE_SIZE = 200;
const MAX_PAGES_PER_RUN = 25;
const MAX_DELETES_PER_RUN = 100;
const MIN_AGE_MS = 24 * 60 * 60 * 1000;
const PURPOSE = 'party_email_verification';
const RELATED_TABLES = ['aym_org_members', 'aym_party_auth_links', 'aym_party_password_accounts'];

type AuthUser = {
  id?: string;
  created_at?: string;
  last_sign_in_at?: string | null;
  user_metadata?: Record<string, unknown> | null;
};

async function loadNextPage(url: string, serviceKey: string): Promise<number> {
  const endpoint = new URL('/rest/v1/aym_party_registration_gc_state', url);
  endpoint.searchParams.set('select', 'next_page');
  endpoint.searchParams.set('id', 'eq.1');
  endpoint.searchParams.set('limit', '1');
  const response = await fetch(endpoint, {
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('cursor_lookup_failed');
  const rows = await response.json().catch(() => null);
  if (!Array.isArray(rows) || rows.length > 1) throw new Error('cursor_lookup_failed');
  const page = rows.length ? Number(rows[0]?.next_page) : 1;
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

async function saveNextPage(url: string, serviceKey: string, page: number): Promise<void> {
  const endpoint = new URL('/rest/v1/aym_party_registration_gc_state', url);
  endpoint.searchParams.set('on_conflict', 'id');
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: 'Bearer ' + serviceKey,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({ id: 1, next_page: page, updated_at: new Date().toISOString() }),
  });
  if (!response.ok) throw new Error('cursor_save_failed');
}

async function hasRelatedAccount(url: string, serviceKey: string, userId: string): Promise<boolean> {
  for (const table of RELATED_TABLES) {
    const endpoint = new URL('/rest/v1/' + table, url);
    endpoint.searchParams.set('select', 'auth_user_id');
    endpoint.searchParams.set('auth_user_id', 'eq.' + userId);
    endpoint.searchParams.set('limit', '1');
    const response = await fetch(endpoint, {
      headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('related_account_lookup_failed');
    const rows = await response.json().catch(() => null);
    if (!Array.isArray(rows)) throw new Error('related_account_lookup_failed');
    if (rows.length) return true;
  }
  return false;
}

async function handle(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  let url = String(Deno.env.get('SUPABASE_URL') || '');
  while (url.endsWith('/')) url = url.slice(0, -1);
  const serviceKey = readSecretKey();
  if (!url || !serviceKey) return json({ error: 'function_not_configured' }, 500);
  const authHeader = request.headers.get('authorization') || '';
  const apiHeader = request.headers.get('apikey') || '';
  if (!constEq(authHeader, 'Bearer ' + serviceKey) || !constEq(apiHeader, serviceKey)) {
    return json({ error: 'unauthorized' }, 401);
  }

  const cutoff = Date.now() - MIN_AGE_MS;
  const candidates: string[] = [];
  let scannedPages = 0;
  try {
    const startPage = await loadNextPage(url, serviceKey);
    let nextPage = startPage;
    for (let offset = 0; offset < MAX_PAGES_PER_RUN && candidates.length < MAX_DELETES_PER_RUN; offset += 1) {
      const page = startPage + offset;
      scannedPages += 1;
      const endpoint = new URL('/auth/v1/admin/users', url);
      endpoint.searchParams.set('page', String(page));
      endpoint.searchParams.set('per_page', String(USER_PAGE_SIZE));
      const response = await fetch(endpoint, {
        headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('auth_user_list_failed');
      const payload = await response.json().catch(() => null);
      const users: AuthUser[] = Array.isArray(payload?.users) ? payload.users : Array.isArray(payload) ? payload : null;
      if (!users) throw new Error('auth_user_list_failed');

      for (const user of users) {
        const createdAt = Date.parse(String(user?.created_at || ''));
        if (!user?.id || user.user_metadata?.account_purpose !== PURPOSE || user.last_sign_in_at ||
            !Number.isFinite(createdAt) || createdAt > cutoff) continue;
        if (await hasRelatedAccount(url, serviceKey, user.id)) continue;
        candidates.push(user.id);
        if (candidates.length >= MAX_DELETES_PER_RUN) break;
      }

      /* A short page is the end of the current list. Restart at page 1 next time.
         If the delete cap stopped us partway through a full page, revisit that page
         so entries after the cap are not skipped. Otherwise advance the durable cursor. */
      if (candidates.length >= MAX_DELETES_PER_RUN) {
        nextPage = page;
        break;
      }
      if (users.length < USER_PAGE_SIZE) {
        nextPage = 1;
        break;
      }
      nextPage = page + 1;
    }

    let deleted = 0;
    for (const userId of candidates) {
      const endpoint = new URL('/auth/v1/admin/users/' + encodeURIComponent(userId), url);
      const response = await fetch(endpoint, {
        method: 'DELETE',
        headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
      });
      if (!response.ok && response.status !== 404) throw new Error('auth_user_delete_failed');
      if (response.ok) deleted += 1;
    }
    await saveNextPage(url, serviceKey, nextPage);
    return json({ deleted, scanned_pages: scannedPages, next_page: nextPage }, 200);
  } catch (_) {
    return json({ error: 'registration_cleanup_failed' }, 500);
  }
}

serve(handle);
