import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadEdgeFunction } from './lib/load-edge-function.mjs';

const migration = fs.readFileSync(new URL('../supabase/migrations/202612090001_aym_party_registration_gc_cursor.sql', import.meta.url), 'utf8');
assert.match(migration, /create table if not exists public\.aym_party_registration_gc_state/i);
assert.match(migration, /enable row level security/i);
assert.match(migration, /revoke all .* from public, anon, authenticated/i);
assert.match(migration, /grant select, insert, update .* to service_role/i);
assert.match(migration, /values \(1, 1\)/i, 'the durable page cursor is seeded at page one');

const now = Date.UTC(2026, 11, 9, 12);
const serviceKey = 'service-role-test-key';
const env = {
  SUPABASE_URL: 'https://project.example.test',
  SUPABASE_SERVICE_ROLE_KEY: serviceKey,
};
globalThis.Deno = { env: { get: (name) => env[name] } };
const { handler } = await loadEdgeFunction('party-registration-gc');
const oldDate = new Date(now - 48 * 60 * 60 * 1000).toISOString();
const recentDate = new Date(now - 12 * 60 * 60 * 1000).toISOString();
const users = [
  { id: 'safe-orphan', created_at: oldDate, last_sign_in_at: null, user_metadata: { account_purpose: 'party_email_verification' } },
  { id: 'too-recent', created_at: recentDate, last_sign_in_at: null, user_metadata: { account_purpose: 'party_email_verification' } },
  { id: 'already-used', created_at: oldDate, last_sign_in_at: oldDate, user_metadata: { account_purpose: 'party_email_verification' } },
  { id: 'wrong-purpose', created_at: oldDate, last_sign_in_at: null, user_metadata: { account_purpose: 'other' } },
  { id: 'has-member', created_at: oldDate, last_sign_in_at: null, user_metadata: { account_purpose: 'party_email_verification' } },
  { id: 'has-auth-link', created_at: oldDate, last_sign_in_at: null, user_metadata: { account_purpose: 'party_email_verification' } },
  { id: 'has-password-account', created_at: oldDate, last_sign_in_at: null, user_metadata: { account_purpose: 'party_email_verification' } },
];
const related = new Map([
  ['aym_org_members:has-member', true],
  ['aym_party_auth_links:has-auth-link', true],
  ['aym_party_password_accounts:has-password-account', true],
]);
const deleted = [];
const listPageCalls = [];
let cursor = 1;
let mode = 'normal';
let lookupFails = false;
let cursorLookupFails = false;
let cursorSaveFails = false;
globalThis.fetch = async (input, options = {}) => {
  const requestUrl = new URL(String(input));
  if (requestUrl.pathname === '/rest/v1/aym_party_registration_gc_state') {
    if (!options.method && cursorLookupFails) return Response.json({ error: 'db unavailable' }, { status: 503 });
    if (!options.method) return Response.json([{ id: 1, next_page: cursor }]);
    if (options.method === 'POST') {
      if (cursorSaveFails) return Response.json({ error: 'db unavailable' }, { status: 503 });
      cursor = Number(JSON.parse(options.body).next_page);
      return new Response(null, { status: 204 });
    }
  }
  if (requestUrl.pathname === '/auth/v1/admin/users' && !options.method) {
    const page = Number(requestUrl.searchParams.get('page'));
    listPageCalls.push(page);
    if (mode === 'walk') {
      if (page >= 26 && page <= 50) {
        return Response.json({ users: Array.from({ length: 200 }, (_, i) => ({
          id: 'ineligible-' + page + '-' + i,
          created_at: oldDate,
          last_sign_in_at: oldDate,
          user_metadata: { account_purpose: 'party_email_verification' },
        })) });
      }
      return Response.json({ users: [] });
    }
    if (mode === 'cap') {
      return Response.json({ users: Array.from({ length: 101 }, (_, i) => ({
        id: 'cap-orphan-' + i,
        created_at: oldDate,
        last_sign_in_at: null,
        user_metadata: { account_purpose: 'party_email_verification' },
      })) });
    }
    if (mode === 'cap-tail') {
      return Response.json({ users: [{
        id: 'cap-orphan-tail',
        created_at: oldDate,
        last_sign_in_at: null,
        user_metadata: { account_purpose: 'party_email_verification' },
      }] });
    }
    return Response.json({ users: page === 1 ? users : [] });
  }
  if (requestUrl.pathname.startsWith('/rest/v1/')) {
    const table = requestUrl.pathname.split('/').pop();
    const userId = String(requestUrl.searchParams.get('auth_user_id') || '').replace(/^eq\./, '');
    if (lookupFails && userId === 'safe-orphan') return Response.json({ error: 'db unavailable' }, { status: 503 });
    return Response.json(related.get(table + ':' + userId) ? [{ auth_user_id: userId }] : []);
  }
  if (requestUrl.pathname.startsWith('/auth/v1/admin/users/') && options.method === 'DELETE') {
    deleted.push(decodeURIComponent(requestUrl.pathname.split('/').pop()));
    return new Response(null, { status: 204 });
  }
  throw new Error('unexpected request: ' + options.method + ' ' + requestUrl.href);
};

const originalNow = Date.now;
Date.now = () => now;
const authorizedPost = () => handler(new Request('https://function.test/', {
  method: 'POST', headers: { authorization: 'Bearer ' + serviceKey, apikey: serviceKey }, body: '{}',
}));
try {
  const unauthorized = await handler(new Request('https://function.test/', { method: 'POST' }));
  assert.equal(unauthorized.status, 401, 'the service-role bearer is required');
  assert.equal(deleted.length, 0, 'unauthorized calls perform no deletion');

  const wrongMethod = await handler(new Request('https://function.test/', {
    method: 'GET', headers: { authorization: 'Bearer ' + serviceKey, apikey: serviceKey },
  }));
  assert.equal(wrongMethod.status, 405, 'only POST is accepted');

  cursorLookupFails = true;
  const failedCursorRead = await authorizedPost();
  assert.equal(failedCursorRead.status, 500, 'a missing/unavailable cursor table fails closed');
  assert.deepEqual(listPageCalls, [], 'the Auth directory is not scanned if the cursor cannot be read');
  cursorLookupFails = false;

  const response = await authorizedPost();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { deleted: 1, scanned_pages: 1, next_page: 1 });
  assert.deepEqual(deleted, ['safe-orphan'], 'only old, unused, purpose-marked provisional users are deleted');
  assert.equal(cursor, 1, 'a short final page wraps the persisted cursor to page 1');

  deleted.length = 0;
  lookupFails = true;
  const failedLookup = await authorizedPost();
  assert.equal(failedLookup.status, 500, 'an uncertain relationship lookup fails closed');
  assert.deepEqual(deleted, [], 'no user is deleted when a safety lookup fails');
  lookupFails = false;

  cursor = 26;
  mode = 'walk';
  listPageCalls.length = 0;
  const longScan = await authorizedPost();
  assert.equal(longScan.status, 200);
  assert.deepEqual(await longScan.json(), { deleted: 0, scanned_pages: 25, next_page: 51 });
  assert.deepEqual(listPageCalls, Array.from({ length: 25 }, (_, i) => 26 + i),
    'each bounded run starts at the saved page and advances across the 5,000-user window');
  assert.equal(cursor, 51, 'the next page is persisted for the next scheduled run');

  listPageCalls.length = 0;
  const reachedEnd = await authorizedPost();
  assert.equal(reachedEnd.status, 200);
  assert.deepEqual(await reachedEnd.json(), { deleted: 0, scanned_pages: 1, next_page: 1 });
  assert.deepEqual(listPageCalls, [51], 'an empty page marks the end and wraps the cursor');
  assert.equal(cursor, 1);

  mode = 'cap';
  const capResponse = await authorizedPost();
  assert.equal(capResponse.status, 200);
  assert.deepEqual(await capResponse.json(), { deleted: 100, scanned_pages: 1, next_page: 1 });
  assert.equal(deleted.length, 100, 'per-run deletion remains capped');
  assert.equal(cursor, 1, 'when the deletion cap is reached mid-page, that page is retried next run');

  mode = 'cap-tail';
  listPageCalls.length = 0;
  const tailResponse = await authorizedPost();
  assert.equal(tailResponse.status, 200);
  assert.deepEqual(await tailResponse.json(), { deleted: 1, scanned_pages: 1, next_page: 1 });
  assert.deepEqual(listPageCalls, [1], 'the remaining users on the capped page are revisited');

  cursorSaveFails = true;
  mode = 'walk';
  cursor = 26;
  const failedCursorWrite = await authorizedPost();
  assert.equal(failedCursorWrite.status, 500, 'a cursor write failure is reported so the workflow retries');
  assert.equal(cursor, 26, 'a failed cursor save leaves the durable position unchanged');
} finally {
  Date.now = originalNow;
}

console.log('PASS: provisional registration cleanup is fail-closed and resumes bounded Auth pagination safely');
