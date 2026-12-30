// Regression tests for all 6 Supabase Edge Functions (mocked network, no Deno needed).
// Run: node tools/edge-functions.test.mjs   (Node 22.7+)
import assert from 'node:assert/strict';
import { loadEdgeFunction, FUNCTIONS_DIR } from './lib/load-edge-function.mjs';

const root = FUNCTIONS_DIR;
const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc', SUPABASE_ANON_KEY: 'pub' };
let handler;
let sentOtp = 0;
let accountExists = false;
let isAdminMember = true;
let fast2smsCalls = 0;
let webhookCalls = 0;
let lastWebhookOpts = null;
let regRpcCalls = 0;
let regRpcBodies = [];
let otpFirstAttempt422 = false;
/* status the Auth OTP endpoint answers with (0 = 200); the portal key the
   projection row carries for the Party the OTP suite is exercising */
let otpStatus = 0;
let otpPortalRows = null;
let adminUsersCreated = 0;
let aliasCreateFails = false;
let authUsersOnDisk = [];
/* what the database says this session is (aym_party_identity); a real address
   for a legacy Party, a portal key for every other one */
let ownIdentity = 'a@b.in';

globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
const rows = [{ organization_id: 'o1', party_ref: 'p1', email: 'a@b.in', parties: [{ id: 'p1', mobile: '+919999999999', email: 'a@b.in' }] }];
let snapshotRows = [];
let firstGrantFails = false;
let tokenGrants = 0;
let adminUsersUpdated = 0;
let passwordSetupWriteOrder = [];
let orphanPhoneRow = null;
let orphanRebindPatches = 0;
let adminGrantEmail = '';
let adminGrantPassword = '';
let adminMemberRows = [];
let adminTokenIsParty = false;
/* who /auth/v1/user says the caller is (the purge asks it before anything else) */
let currentUser = { id: 'u1', email: 'a@b.in', email_confirmed_at: 'x' };
/* ledger-purge: the rows and Auth users a purge is allowed to reach, and a
   record of everything it removed */
let purgeFixture = null;

globalThis.fetch = async (u, opts = {}) => {
  if (u.includes('fast2sms.com/dev/bulkV2')) {
    fast2smsCalls++;
    return new Response(JSON.stringify({ return: true }));
  }
  if (u.includes('sms.example.test')) {
    webhookCalls++;
    lastWebhookOpts = opts;
    return new Response('{}');
  }
  if (purgeFixture) {
    const P = purgeFixture;
    const method = opts.method || 'GET';
    const partyRef = u.includes('party_ref=eq.') ? decodeURIComponent(u.split('party_ref=eq.')[1].split('&')[0]) : '';
    const userId = u.includes('auth_user_id=eq.') ? decodeURIComponent(u.split('auth_user_id=eq.')[1].split('&')[0]) : '';
    if (u.includes('/auth/v1/admin/users/')) {
      const id = u.split('/auth/v1/admin/users/')[1].split('?')[0];
      const user = P.authUsers[id];
      if (method === 'DELETE') {
        if (!user) return new Response('{}', { status: 404 });
        P.deletedUsers.push(id);
        delete P.authUsers[id];
        return new Response('{}');
      }
      if (!user) return new Response('{}', { status: 404 });
      return new Response(JSON.stringify(user));
    }
    if (u.includes('aym_org_members?select=auth_user_id&organization_id=eq.')) return new Response(JSON.stringify(P.members[partyRef] || []));
    if (u.includes('aym_org_members?select=id&auth_user_id=eq.')) return new Response(JSON.stringify(P.userMembers[userId] || []));
    if (u.includes('aym_party_password_accounts?select=auth_user_id&organization_id=eq.')) return new Response(JSON.stringify(P.accounts[partyRef] || []));
    if (u.includes('aym_party_auth_links?select=auth_user_id&organization_id=eq.')) return new Response(JSON.stringify(P.links[partyRef] || []));
    if (u.includes('aym_party_portal?select=data&organization_id=eq.')) return new Response(JSON.stringify(P.portals[partyRef] || []));
    if (method === 'DELETE') {
      if (u.includes('aym_cloud_ledger_snapshots?organization_id=eq.')) {
        P.deletedSnapshots.push(decodeURIComponent(u.split('sync_key=eq.')[1].split('&')[0]));
        return new Response(null, { status: 204 });
      }
      for (const table of ['aym_party_password_accounts', 'aym_party_auth_links', 'aym_org_members', 'aym_party_portal']) {
        if (u.includes(table + '?organization_id=eq.')) {
          P.deletedRows.push(table + ':' + partyRef);
          return new Response(null, { status: 204 });
        }
      }
    }
  }
  if (u.includes('/auth/v1/otp')) {
    if (otpFirstAttempt422) {
      otpFirstAttempt422 = false;
      return new Response(JSON.stringify({ msg: 'Signups not allowed for otp' }), { status: 422 });
    }
    if (otpStatus) return new Response('{}', { status: otpStatus });
    sentOtp++;
    return new Response('{}');
  }
  if (u.includes('/auth/v1/verify')) {
    const body = JSON.parse(opts.body || '{}');
    if (body.token === '123456') {
      return new Response(JSON.stringify({
        access_token: 'temp-email-tok',
        refresh_token: 'temp-ref',
        user: { id: 'email-u1', email: body.email },
      }));
    }
    return new Response(JSON.stringify({ error: 'Token has expired or is invalid' }), { status: 400 });
  }
  if ((opts.method || 'GET') === 'POST' && u.includes('/rest/v1/aym_party_auth_links?on_conflict=')) passwordSetupWriteOrder.push('auth_link');
  if ((opts.method || 'GET') === 'POST' && u.includes('/rest/v1/aym_org_members?on_conflict=')) passwordSetupWriteOrder.push('membership');
  if ((opts.method || 'GET') === 'POST' && u.includes('/rest/v1/aym_party_password_accounts?on_conflict=')) passwordSetupWriteOrder.push('password_account');
  if (u.includes('/auth/v1/admin/users/') && (opts.method || 'GET') === 'PUT' && JSON.parse(opts.body || '{}').password) passwordSetupWriteOrder.push('password_update');
  if (u.includes('/auth/v1/logout')) return new Response('', { status: 204 });
  if (u.includes('/auth/v1/user')) return new Response(JSON.stringify(currentUser));
  if (u.includes('/rest/v1/aym_party_password_accounts?') && (opts.method || 'GET') === 'PATCH') { orphanRebindPatches++; return new Response(null, { status: 204 }); }
  if (u.includes('/rest/v1/aym_party_auth_links?') && (opts.method || 'GET') === 'PATCH') { orphanRebindPatches++; return new Response(null, { status: 204 }); }
  if (u.includes('/rest/v1/aym_org_members?') && (opts.method || 'GET') === 'PATCH') { orphanRebindPatches++; return new Response(null, { status: 204 }); }
  if (u.includes('aym_org_members?select=')) {
    if (u.includes('role=eq.admin')) {
      if (adminMemberRows.length) return new Response(JSON.stringify(adminMemberRows));
      return new Response(JSON.stringify(isAdminMember ? [{ organization_id: '11111111-1111-4111-8111-111111111111', role: 'admin', is_active: true }] : []));
    }
    if (u.includes('11111111-1111-4111-8111-111111111111')) {
      return new Response(JSON.stringify([{ organization_id: '11111111-1111-4111-8111-111111111111', role: 'party', party_ref: 'p1', is_active: true }]));
    }
    return new Response('[]');
  }
  if (u.includes('/rest/v1/rpc/aym_complete_party_mobile_registration')) {
    regRpcCalls++;
    regRpcBodies.push(JSON.parse(opts.body || '{}'));
    return new Response(JSON.stringify({ ok: true }));
  }
  if (u.includes('aym_party_portal')) {
    if (otpPortalRows && u.includes('select=email&organization_id=')) return new Response(JSON.stringify(otpPortalRows));
    if (u.includes('email=eq.taken%40b.in')) {
      return new Response(JSON.stringify([{ organization_id: 'o99', party_ref: 'other' }]));
    }
    if (u.includes('email=eq.newmember%40gmail.com')) {
      return new Response('[]');
    }
    return new Response(JSON.stringify(rows));
  }
  if (u.includes('aym_cloud_ledger_snapshots')) return new Response(JSON.stringify(snapshotRows));
  if (u.includes('/rest/v1/rpc/aym_party_identity')) return new Response(JSON.stringify(ownIdentity));
  if (u.includes('aym_party_password_accounts?select')) {
    if (u.includes('phone=eq.')) return new Response(JSON.stringify(orphanPhoneRow ? [orphanPhoneRow] : []));
    return new Response(JSON.stringify(accountExists ? [{ auth_user_id: 'au1' }] : []));
  }
  if (u.includes('/auth/v1/admin/users')) {
    if ((opts.method || 'GET') === 'POST') {
      if (aliasCreateFails) {
        return new Response(JSON.stringify({ code: 422, msg: 'A user with this email address has already been registered' }), { status: 422 });
      }
      adminUsersCreated++;
    }
    if ((opts.method || 'GET') === 'GET' && u.includes('/admin/users?page=')) {
      return new Response(JSON.stringify({ users: authUsersOnDisk, aud: 'authenticated' }));
    }
    if ((opts.method || 'GET') === 'GET' && u.includes('/admin/users/au-orphan')) {
      return new Response(JSON.stringify({ id: 'au-orphan', email: 'party-oldalias@login.aym.invalid' }));
    }
    if ((opts.method || 'GET') === 'PUT') adminUsersUpdated++;
    return new Response(JSON.stringify({ id: 'au1' }));
  }
  if (u.includes('/auth/v1/token')) {
    const body = JSON.parse(opts.body || '{}');
    if (adminGrantEmail) {
      if (String(body.email || '').toLowerCase() === adminGrantEmail && body.password === adminGrantPassword) {
        tokenGrants++;
        return new Response(JSON.stringify({
          access_token: 'adm-tok',
          refresh_token: 'adm-ref',
          expires_in: 3600,
          user: { id: 'adm-u1', email: adminGrantEmail, email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: adminTokenIsParty ? { aym_party_login: true } : {} },
        }));
      }
      return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
    }
    /* An alias the account does not own is rejected by GoTrue: "user not found".
       The handler must re-point the user once and still sign in. */
    if (firstGrantFails) {
      /* The stored alias is not the computed one, so GoTrue says "user not
         found"; after the Admin-API re-point the same grant succeeds. */
      firstGrantFails = false;
      return new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'User not found' }), { status: 400 });
    }
    tokenGrants++;
    const uid = orphanPhoneRow && body.email === 'party-oldalias@login.aym.invalid' ? 'au-orphan' : (orphanPhoneRow ? 'au-orphan' : 'au1');
    return new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r', user: { id: uid, app_metadata: { aym_party_login: true } } }));
  }
  return new Response('', { status: 201 });
};

/**
 * Load one Edge Function with a fresh module graph. `globalThis.Deno.serve` is
 * what captures the handler; ./lib/load-edge-function.mjs does the TypeScript
 * stripping and keeps the `../_shared/` import graph intact.
 */
async function load(name) {
  aliasCreateFails = false;
  authUsersOnDisk = [];
  const ns = await loadEdgeFunction(name);
  handler = ns.handler;
  return ns.handler;
}

const post = (h, body, headers = {}) => h(new Request('https://f/', { method: 'POST', headers: { 'x-forwarded-for': '9.9.9.9', ...headers }, body: JSON.stringify(body) }));

/* The OTP door is keyed on the ledger's own mobile number now, so a Party that
   has one — with or without an e-mail — is reachable. */
snapshotRows = [{ organization_id: 'o1', sync_key: 'main', parties: [{ id: 'p1', name: 'A B', mobile: '+919999999999', email: 'a@b.in' }] }];
let h = await load('party-mobile-email-otp');
let r = await post(h, { action: 'send', mobile: '9999999999' });
assert.equal(r.status, 200); assert.equal(sentOtp, 1);
r = await post(h, { action: 'send', mobile: '8888888888' });
assert.equal(r.status, 200); assert.equal(sentOtp, 1, 'unknown number must not trigger an email');
assert.deepEqual(await r.json(), { ok: true }, 'no phone-number enumeration');
for (let i = 0; i < 6; i++) r = await post(h, { action: 'send', mobile: '9999999999' });
assert.equal(r.status, 429, 'OTP send is rate limited');

/* A number that also sits in a pre-sync BACKUP snapshot under the Party's old
   id is one Party, not two. The live ledger decides, so the reset must reach
   the live Party instead of answering "ambiguous" and silently sending nothing
   (the caller is told a code was sent, and no code ever arrives). */
snapshotRows = [
  { organization_id: 'o1', sync_key: 'default', parties: [{ id: 'p-live', name: 'A B', mobile: '+919016674770', email: 'abbas@example.com' }] },
  { organization_id: 'o1', sync_key: 'default_presync_backup_20261130', parties: [{ id: 'p-old', name: 'A B', mobile: '+919016674770', email: 'abbas@example.com' }] },
];
let otpBeforeBackup = sentOtp;
r = await post(h, { action: 'send', mobile: '9016674770' });
assert.equal(r.status, 200);
assert.equal(sentOtp, otpBeforeBackup + 1, 'a backup copy of the same number must not make the live Party unreachable');
r = await post(h, { action: 'verify', mobile: '9016674770', token: '123456' });
assert.equal(r.status, 200, 'the reset code verifies against the live Party');

/* Two LIVE Parties that really share a number are no longer a dead end: the
   reset answers with a short MASKED list and the Party picks his own record.
   Nothing is sent until he has picked, and a code is only ever verified for a
   record he named. */
snapshotRows = [{
  organization_id: 'o1', sync_key: 'default',
  parties: [
    { id: 'p-a', name: 'A B', mobile: '+919016674771', email: 'a@example.com' },
    { id: 'p-b', name: 'C D', mobile: '+919016674771', email: 'b@example.com' },
  ],
}];
otpBeforeBackup = sentOtp;
r = await post(h, { action: 'send', mobile: '9016674771' });
assert.equal(r.status, 200);
const otpChoose = await r.json();
assert.equal(otpChoose.status, 'choose', 'a shared number asks which record it is');
assert.deepEqual(otpChoose.candidates.map((c) => c.party_ref), ['p-a', 'p-b']);
assert.equal(otpChoose.candidates[0].email, 'a***@example.com', 'only a masked address is shown');
assert.deepEqual(otpChoose.candidates.map((c) => c.name), ['A B.', 'C D.'], 'the reset chooser masks names before verification');
assert.ok(!JSON.stringify(otpChoose).includes('9016674771'), 'the raw number never comes back');
assert.ok(!JSON.stringify(otpChoose).includes('a@example.com'), 'no full address comes back');
assert.equal(sentOtp, otpBeforeBackup, 'nothing is sent before the Party picks a record');
r = await post(h, { action: 'send', mobile: '9016674771', party_ref: 'p-b' });
assert.equal(r.status, 200);
assert.equal(sentOtp, otpBeforeBackup + 1, 'the code goes to the record he picked');
r = await post(h, { action: 'verify', mobile: '9016674771', token: '123456' });
assert.equal(r.status, 409);
assert.equal((await r.json()).error, 'party_mobile_ambiguous', 'a code is only accepted for a named record');
r = await post(h, { action: 'verify', mobile: '9016674771', token: '123456', party_ref: 'p-b' });
assert.equal(r.status, 200, 'the code verifies against the record he picked');
r = await post(h, { action: 'send', mobile: '9016674771', party_ref: 'p-zzz' });
assert.equal(r.status, 400);
assert.equal((await r.json()).error, 'invalid_party_reference');

/* An address the Admin adds to a Party AFTER its password account was created
   has no Auth user yet, and Auth will not send a one-time code to an address
   that has none (create_user:false → 422). The reset used to die there with
   otp_unavailable, which left the Admin no way to repair it from the app. The
   identity is registered once and the code goes out. */
h = await load('party-mobile-email-otp');
snapshotRows = [{ organization_id: 'o1', sync_key: 'default', parties: [{ id: 'p-late', name: 'A B', mobile: '+919016674772', email: 'abbas.new@example.com' }] }];
otpPortalRows = [{ email: 'party-key@login.aym.invalid' }];
otpFirstAttempt422 = true; adminUsersCreated = 0; sentOtp = 0;
r = await post(h, { action: 'send', mobile: '9016674772' });
assert.equal(r.status, 200, 'a real address without an Auth user still gets its code');
assert.deepEqual(await r.json(), { ok: true });
assert.equal(adminUsersCreated, 1, 'the address is registered exactly once');
assert.equal(sentOtp, 1, 'the code is sent on the retry');

/* Auth's own rate limit is passed through, and never answered by registering
   anything. */
otpStatus = 429; adminUsersCreated = 0; sentOtp = 0;
r = await post(h, { action: 'send', mobile: '9016674772' });
assert.equal(r.status, 429);
assert.equal((await r.json()).error, 'otp_rate_limited');
assert.equal(adminUsersCreated, 0, 'a throttled send registers nothing');
otpStatus = 0;

/* A portal key is not an address. Auth not knowing it means nothing can be
   delivered — the same as an unknown number, so the reply is the same generic
   one and no Auth user is ever created for a key. */
snapshotRows = [{ organization_id: 'o1', sync_key: 'default', parties: [{ id: 'p-noMail', name: 'A B', mobile: '+919016674773' }] }];
otpFirstAttempt422 = true; adminUsersCreated = 0; sentOtp = 0;
r = await post(h, { action: 'send', mobile: '9016674773' });
assert.equal(r.status, 200, 'a Party without an address is not told the service is broken');
assert.deepEqual(await r.json(), { ok: true });
assert.equal(adminUsersCreated, 0, 'a portal key never becomes an Auth user');
assert.equal(sentOtp, 0);
otpPortalRows = null;
console.log('PASS: party-mobile-email-otp (generic reply, rate limit, live snapshot wins over backup, shared number chooser, late address, portal key)');

h = await load('party-password-auth');
snapshotRows = [{ organization_id: 'o1', sync_key: 'main', parties: [{ id: 'p1', name: 'A B', mobile: '+919999999999', email: 'a@b.in' }] }];
passwordSetupWriteOrder = [];
r = await post(h, { action: 'set_password', mobile: '9999999999', password: '12345678' }, { authorization: 'Bearer t' });
assert.equal(r.status, 200, 'set_password with 8 chars works');
assert.deepEqual(passwordSetupWriteOrder, ['auth_link', 'membership', 'password_account', 'password_update'], 'all idempotent mappings are written before changing the Auth password');
r = await post(h, { action: 'set_password', mobile: '9999999999', password: '123456' }, { authorization: 'Bearer t' });
assert.equal(r.status, 400, 'new passwords shorter than 8 are refused');

/* An e-mail address and a mobile number are not unique per Party any more: two
   records may carry both. The verified mailbox still proves who is calling, but
   when two records fit, the caller has to say which one, and that choice decides
   where the password lands. */
rows.push({
  organization_id: 'o1', party_ref: 'p2', email: 'a@b.in',
  parties: [{ id: 'p2', name: 'C D', mobile: '+919999999999', email: 'a@b.in' }],
});
r = await post(h, { action: 'set_password', mobile: '9999999999', password: '12345678' }, { authorization: 'Bearer t' });
assert.equal(r.status, 409);
assert.equal((await r.json()).error, 'party_mobile_ambiguous', 'two records that fit must ask, never guess');
r = await post(h, { action: 'set_password', mobile: '9999999999', password: '12345678', party_ref: 'p2' }, { authorization: 'Bearer t' });
assert.equal(r.status, 200, 'the chosen record is the one that gets the password');
r = await post(h, { action: 'set_password', mobile: '9999999999', password: '12345678', party_ref: 'p-nope' }, { authorization: 'Bearer t' });
assert.equal(r.status, 409);
assert.equal((await r.json()).error, 'party_email_mobile_mismatch', 'an unknown ref cannot borrow a shared identity');
r = await post(h, { action: 'set_password', mobile: '9000000000', password: '12345678', party_ref: 'p2' }, { authorization: 'Bearer t' });
assert.equal(r.status, 409, 'the number typed must still belong to the chosen record');
rows.pop();
accountExists = true;
snapshotRows = [{ organization_id: 'o1', sync_key: 'main', parties: [{ id: 'p1', name: 'A B', mobile: '+919999999999' }] }];
r = await post(h, { action: 'login', mobile: '9999999999', password: '12345678' });
assert.equal(r.status, 200, 'a Party with only a mobile number (no e-mail anywhere) can log in');
const mobileLogin = await r.json();
assert.equal(mobileLogin.party.party_ref, 'p1');
assert.equal(mobileLogin.party.mobile, '+919999999999');
assert.equal(mobileLogin.session.access_token, 'a', 'session must carry access_token directly (not wrapped in { ok, auth })');
assert.equal(mobileLogin.session.refresh_token, 'r', 'session must carry refresh_token directly');
assert.equal(mobileLogin.user.id, 'au1', 'top-level user.id must be present');
snapshotRows[0].parties[0].email = 'a@b.in';
r = await post(h, { action: 'login', email: 'a@b.in', password: '12345678' });
assert.equal(r.status, 200, 'a unique registered Party email supports the advertised secondary login route');
assert.equal((await r.json()).party.party_ref, 'p1', 'email login resolves to its one matching Party record');
snapshotRows = [
  { organization_id: 'o1', sync_key: 'main', parties: [{ id: 'p1', name: 'A B', mobile: '+919999999999', email: 'a@b.in' }] },
  { organization_id: 'o1', sync_key: 'main', parties: [{ id: 'p2', name: 'C D', mobile: '+919999999998', email: 'a@b.in' }] },
];
r = await post(h, { action: 'login', email: 'a@b.in', password: '12345678' });
assert.equal(r.status, 401, 'a shared Party email is rejected rather than opening an arbitrary account');
snapshotRows = [{ organization_id: 'o1', sync_key: 'main', parties: [{ id: 'p1', name: 'A B', mobile: '+919999999999', email: 'a@b.in' }] }];
r = await post(h, { action: 'login', mobile: '8888888888', password: '12345678' });
assert.equal(r.status, 401); assert.equal((await r.json()).error, 'invalid_party_credentials');
/* One mobile stored twice must not lock its holder out: the password decides
   which Party it opens, and a duplicate without a password account is skipped. */
snapshotRows = [
  { organization_id: 'o1', sync_key: 'main', parties: [{ id: 'p1', name: 'A B', mobile: '+919999999999' }] },
  { organization_id: 'o1', sync_key: 'main_presync_backup', parties: [{ id: 'p2', name: 'A B', mobile: '+919999999999' }] },
];
/* An account whose stored alias predates the derived one: the first grant is
   rejected as "user not found", the handler re-points the user, and the second
   grant succeeds instead of answering 500. */
firstGrantFails = true;
tokenGrants = 0; adminUsersUpdated = 0;
r = await post(h, { action: 'login', mobile: '9999999999', password: '12345678' });
assert.equal(r.status, 200, 'a stale alias is re-pointed instead of failing (never a 500)');
assert.equal(adminUsersUpdated, 1, 'the auth user is re-pointed exactly once');
assert.equal(tokenGrants, 1, 'the password grant is retried after the re-point');
r = await post(h, { action: 'login', mobile: '9999999999', password: '12345678' });
assert.equal(r.status, 200, 'a duplicated mobile still logs in');
assert.equal((await r.json()).party.party_ref, 'p1', 'the Party that owns the password account is the one signed in');
/* An orphaned password account pointing at a deleted party_ref for the same
   mobile is verified FIRST, then safely re-bound to the live party_ref. */
accountExists = false;
orphanPhoneRow = { auth_user_id: 'au-orphan', party_ref: 'p-deleted', phone: '+919999999999' };
orphanRebindPatches = 0;
snapshotRows = [{ organization_id: 'o1', sync_key: 'default', parties: [{ id: 'p-live', name: 'A B', mobile: '+919999999999' }] }];
r = await post(h, { action: 'login', mobile: '9999999999', password: '12345678' });
assert.equal(r.status, 200, 'an orphaned party_ref is rebound after verifying password');
const reboundBody = await r.json();
assert.equal(reboundBody.party.party_ref, 'p-live');
assert.equal(reboundBody.session.access_token, 'a');
assert.equal(reboundBody.user.id, 'au-orphan');
assert.equal(orphanRebindPatches, 3, 'password_accounts, auth_links and org_members are all rebound');
orphanPhoneRow = null;
accountExists = true;
for (let i = 0; i < 12; i++) r = await post(h, { action: 'login', mobile: '9999999999', password: 'wrong-pass' });
assert.equal(r.status, 429, 'login is rate limited');
console.log('PASS: party-password-auth (login, set_password, shared e-mail chooser, orphan rebind, enumeration, rate limit)');

h = await load('party-bootstrap');
const preflight = await h(new Request('https://f/', { method: 'OPTIONS' }));
assert.equal(preflight.status, 200, 'party-bootstrap supports CORS preflight');
r = await post(h, { organization_id: '11111111-1111-4111-8111-111111111111' });
assert.equal(r.status, 401, 'party-bootstrap requires bearer token');
r = await post(h, { organization_id: 'not-a-uuid' }, { authorization: 'Bearer t' });
assert.equal(r.status, 400, 'party-bootstrap validates UUID');
r = await post(h, { organization_id: '11111111-1111-4111-8111-111111111111' }, { authorization: 'Bearer t' });
assert.equal(r.status, 200);
assert.deepEqual(await r.json(), { organization_id: '11111111-1111-4111-8111-111111111111', role: 'party', party_ref: 'p1' });
r = await post(h, { organization_id: '22222222-2222-4222-8222-222222222222' }, { authorization: 'Bearer t' });
assert.equal(r.status, 403);
console.log('PASS: party-bootstrap (CORS, auth, RLS membership lookup)');

h = await load('entry-sms');
r = await post(h, { to: '+919999999999', message: 'Receipt #1' });
assert.equal(r.status, 401, 'entry-sms requires auth');
isAdminMember = false;
r = await post(h, { to: '+919999999999', message: 'Receipt #1' }, { authorization: 'Bearer t' });
assert.equal(r.status, 403, 'entry-sms rejects non-admin users');
isAdminMember = true;
r = await post(h, { to: '+919999999999', message: 'Receipt #1' }, { authorization: 'Bearer t' });
assert.equal(r.status, 503, 'entry-sms reports sms_provider_not_configured when no SMS key set');
assert.equal((await r.json()).error, 'sms_provider_not_configured');
env.FAST2SMS_API_KEY = 'f2s-secret';
r = await post(h, { to: '+919999999999', message: 'Receipt #1' }, { authorization: 'Bearer t' });
assert.equal(r.status, 200, 'entry-sms dispatches via configured Fast2SMS key');
assert.equal(fast2smsCalls, 1);

// webhook rules — the same ones the self-hosted server enforces (server/index.mjs).
env.AYM_SMS_PROVIDER = 'webhook';
env.AYM_SMS_WEBHOOK_URL = 'http://sms.example.test/collect';
r = await post(h, { to: '+919999999999', message: 'Receipt #2' }, { authorization: 'Bearer t' });
assert.equal(r.status, 503, 'entry-sms must refuse a plain-HTTP webhook exactly like the self-hosted server');
assert.equal(webhookCalls, 0, 'the HTTP destination must not be dialled');
assert.equal((await r.json()).error, 'sms_provider_not_configured');

env.AYM_SMS_WEBHOOK_URL = 'https://user:pass@sms.example.test/collect';
r = await post(h, { to: '+919999999999', message: 'Receipt #3' }, { authorization: 'Bearer t' });
assert.equal(r.status, 503, 'credentials embedded in the webhook URL must be refused');
assert.equal(webhookCalls, 0, 'the credential URL must not be dialled');

env.AYM_SMS_WEBHOOK_URL = 'https://sms.example.test/collect';
r = await post(h, { to: '+919999999999', message: 'Receipt #4' }, { authorization: 'Bearer t' });
assert.equal(r.status, 200, 'entry-sms dispatches via an HTTPS webhook');
assert.equal(webhookCalls, 1, 'the HTTPS destination is dialled exactly once');
assert.equal(lastWebhookOpts.redirect, 'error', 'webhook redirects must fail instead of forwarding the message body and X-Webhook-Secret');
assert.ok(lastWebhookOpts.signal instanceof AbortSignal, 'webhook delivery must carry a timeout signal');
assert.equal(lastWebhookOpts.headers['X-Webhook-Secret'], undefined, 'no secret is configured, so no secret header is sent');
delete env.AYM_SMS_PROVIDER;
delete env.AYM_SMS_WEBHOOK_URL;
console.log('PASS: entry-sms (Admin auth, unconfigured notice, Fast2SMS dispatch, HTTPS-only webhook with redirect/timeout guards)');

// 5. Mobile-First Party Self-Registration (verify_mobile -> submit_form -> complete_registration)
h = await load('party-mobile-registration');
snapshotRows = [{
  organization_id: '11111111-1111-4111-8111-111111111111',
  sync_key: 'main',
  parties: [
    { id: 'p-new', name: 'Rameshbhai Patel', mobile: '9876543210' },
    { id: 'p-other', name: 'Other Member', mobile: '9123456789', email: 'taken@b.in' },
  ],
}];
accountExists = false;

// Unknown mobile -> 404
r = await post(h, { action: 'verify_mobile', mobile: '9000000001' });
assert.equal(r.status, 404);
assert.equal((await r.json()).error, 'party_mobile_not_found');

// Already registered -> 409
accountExists = true;
r = await post(h, { action: 'verify_mobile', mobile: '9876543210' });
assert.equal(r.status, 409);
assert.equal((await r.json()).error, 'party_already_registered');

// Unregistered Admin-synced mobile -> 200 eligible, but MASKED: this reply comes
// before any OTP, so it must not be a directory entry (regression: it used to
// return name + father name + address + occupation + email for any typed number).
accountExists = false;
snapshotRows[0].parties.push({
  id: 'p-pii', name: 'Rameshbhai Kumar Patel', mobile: '9765432100',
  email: 'ramesh.patel@gmail.com', fatherName: 'Manibhai Patel',
  address: 'Modasa Bazaar', occupation: 'Farmer',
});
r = await post(h, { action: 'verify_mobile', mobile: '9765432100' });
assert.equal(r.status, 200);
const vmBody = await r.json();
assert.equal(vmBody.status, 'eligible');
assert.equal(vmBody.masked, true, 'the pre-OTP reply is flagged as masked');
assert.equal(vmBody.party.name, 'Rameshbhai P.', 'name is masked before OTP verification');
assert.equal(vmBody.party.fatherName, 'Manibhai P.', 'father name is masked before OTP verification');
assert.equal(vmBody.party.email, 'r***@gmail.com', 'email keeps one letter and the domain');
assert.equal(vmBody.party.address, '', 'address must not leak before verification');
assert.equal(vmBody.party.occupation, '', 'occupation must not leak before verification');
assert.ok(!JSON.stringify(vmBody).includes('Modasa Bazaar'), 'no address anywhere in the reply');
assert.ok(!JSON.stringify(vmBody).includes('ramesh.patel'), 'no full email anywhere in the reply');

// A number with no email on record stays eligible with an empty masked email,
// which is what tells the client "registration still needed".
r = await post(h, { action: 'verify_mobile', mobile: '9876543210' });
assert.equal(r.status, 200);
const vmNoMail = await r.json();
assert.equal(vmNoMail.status, 'eligible');
assert.equal(vmNoMail.party.email, '', 'a party without an email offers no prefill');
assert.equal(vmNoMail.party.name, 'Rameshbhai P.', 'a name without an e-mail is also masked before verification');

// Missing / invalid birthDate rejected -> 400 invalid_registration_fields
for (const badDob of ['', '1899-12-31', '2099-01-01', '2000-02-30']) {
  r = await post(h, {
    action: 'submit_form',
    mobile: '9876543210',
    name: 'Rameshbhai Patel',
    fatherName: 'Kantibhai Patel',
    birthDate: badDob,
    address: 'Modasa',
    occupation: 'Business',
    email: 'newmember@gmail.com',
  });
  assert.equal(r.status, 400, `missing/invalid birthDate refused: ${JSON.stringify(badDob)}`);
}

// Duplicate email rejected -> 409 party_email_taken
r = await post(h, {
  action: 'submit_form',
  mobile: '9876543210',
  name: 'Rameshbhai Patel',
  fatherName: 'Kantibhai Patel',
  birthDate: '1990-08-15',
  address: 'Modasa',
  occupation: 'Business',
  email: 'taken@b.in',
});
assert.equal(r.status, 409);
assert.equal((await r.json()).error, 'party_email_taken');

// Brand-new email creates confirmed Auth OTP user on 422 and sends Magic Link OTP
const otpBefore = sentOtp;
const adminBefore = adminUsersCreated;
otpFirstAttempt422 = true;
r = await post(h, {
  action: 'submit_form',
  mobile: '9876543210',
  name: 'Rameshbhai Patel',
  fatherName: 'Kantibhai Patel',
  birthDate: '1990-08-15',
  address: 'Modasa',
  occupation: 'Business',
  email: 'newmember@gmail.com',
});
assert.equal(r.status, 200);
assert.equal(adminUsersCreated, adminBefore + 1, 'creates OTP-ready confirmed email user when brand-new');
assert.equal(sentOtp, otpBefore + 1, 'dispatches numeric OTP email');

// Wrong OTP cannot create password or write ledger
r = await post(h, {
  action: 'complete_registration',
  mobile: '9876543210',
  name: 'Rameshbhai Patel',
  fatherName: 'Kantibhai Patel',
  birthDate: '1990-08-15',
  address: 'Modasa',
  occupation: 'Business',
  email: 'newmember@gmail.com',
  token: '000000',
  password: 'MyPartyPassword123',
});
assert.equal(r.status, 400);
assert.equal((await r.json()).error, 'invalid_code');
assert.equal(regRpcCalls, 0, 'ledger RPC must NOT be called when OTP fails');

// Correct OTP saves registration to ledger, creates Party password account, and returns session
r = await post(h, {
  action: 'complete_registration',
  mobile: '9876543210',
  name: 'Rameshbhai Patel',
  fatherName: 'Kantibhai Patel',
  birthDate: '1990-08-15',
  address: 'Modasa',
  occupation: 'Business',
  email: 'newmember@gmail.com',
  token: '123456',
  password: 'MyPartyPassword123',
});
assert.equal(r.status, 200);
const crBody = await r.json();
assert.equal(crBody.ok, true);
assert.equal(regRpcCalls, 1, 'calls atomic ledger registration RPC after OTP verification');
assert.equal(regRpcBodies[regRpcBodies.length - 1].p_birth_date, '1990-08-15', 'forwards birthDate to ledger RPC');
assert.equal(crBody.party.email, 'newmember@gmail.com');
assert.equal(crBody.session.access_token, 'a');
console.log('PASS: party-mobile-registration (verify_mobile, submit_form OTP, OTP-gated password creation)');

// 5b. The e-mail is now a REQUIRED field: a registration without one is refused
//     for both actions, no OTP is invented and nothing is written to the ledger.
snapshotRows[0].parties.push({ id: 'p-mobile-only', name: 'Kishanbhai Solanki', mobile: '9700000001' });
accountExists = false;
const rpcBefore = regRpcCalls;
const adminBeforeMobileOnly = adminUsersCreated;
const otpBeforeMobileOnly = sentOtp;
r = await post(h, {
  action: 'submit_form', mobile: '9700000001',
  name: 'Kishanbhai Solanki', fatherName: 'Bharatbhai Solanki', birthDate: '1988-03-21', address: 'Modasa',
  occupation: 'Farmer', email: '',
});
assert.equal(r.status, 400, 'submit_form refuses a blank e-mail');
assert.equal((await r.json()).error, 'invalid_registration_fields');
assert.equal(sentOtp, otpBeforeMobileOnly, 'no OTP is dispatched for a blank address');
assert.equal(adminUsersCreated, adminBeforeMobileOnly, 'no throw-away Auth user is created for an empty address');

r = await post(h, {
  action: 'complete_registration', mobile: '9700000001',
  name: 'Kishanbhai Solanki', fatherName: 'Bharatbhai Solanki', birthDate: '1988-03-21', address: 'Modasa',
  occupation: 'Farmer', email: '', token: '', password: 'MyPartyPassword123',
});
assert.equal(r.status, 400, 'complete_registration refuses a blank e-mail too');
assert.equal(regRpcCalls, rpcBefore, 'the ledger is never written without a verified address');

// The address that IS given has to be proved, and a missing OTP is refused.
r = await post(h, {
  action: 'complete_registration', mobile: '9700000001',
  name: 'Kishanbhai Solanki', fatherName: 'Bharatbhai Solanki', birthDate: '1988-03-21', address: 'Modasa',
  occupation: 'Farmer', email: 'kishan@gmail.com', token: '', password: 'MyPartyPassword123',
});
assert.equal(r.status, 400, 'an address without an OTP is refused');
assert.equal((await r.json()).error, 'invalid_request');

// ...and with the OTP the whole registration completes with a real address.
r = await post(h, {
  action: 'submit_form', mobile: '9700000001',
  name: 'Kishanbhai Solanki', fatherName: 'Bharatbhai Solanki', birthDate: '1988-03-21', address: 'Modasa',
  occupation: 'Farmer', email: 'kishan@gmail.com',
});
assert.equal(r.status, 200, 'a filled form with an address sends its OTP');
assert.equal((await r.json()).email, 'kishan@gmail.com');
assert.equal(sentOtp, otpBeforeMobileOnly + 1, 'exactly one OTP goes to the address');

// 5c. An address that already exists in Auth (an interrupted sign-up, or a reset
//     that kept its account) must be reused, not reported as an internal error.
aliasCreateFails = true;
/* The address the registration will compute for (org, party_ref). */
const aliasBytes = new TextEncoder().encode(String(snapshotRows[0].organization_id) + ':p-mobile-only');
const aliasHex = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', aliasBytes)))
  .map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
const aliasOfTarget = 'party-' + aliasHex + '@login.aym.invalid';
authUsersOnDisk = [{ id: 'leftover-u1', email: aliasOfTarget }];
r = await post(h, {
  action: 'complete_registration', mobile: '9700000001',
  name: 'Kishanbhai Solanki', fatherName: 'Bharatbhai Solanki', birthDate: '1988-03-21', address: 'Modasa',
  occupation: 'Farmer', email: 'kishan@gmail.com', token: '123456', password: 'MyPartyPassword123',
});
assert.equal(r.status, 200, 'an existing Auth address does not fail the registration');
assert.equal((await r.json()).ok, true);
aliasCreateFails = false;
console.log('PASS: party-mobile-registration (e-mail is required and OTP-proved, no mobile-only path)');

/* 5d. The same mobile in the live snapshot AND in a pre-sync / pre-zero backup
   is ONE Party, not a duplicate. Regression: the ledger was re-created, the
   backup kept the Party's old id, and every registration step answered
   `party_mobile_ambiguous` — "ask the admin to fix the duplicate number" — for
   a number the live ledger holds exactly once. Login already ranked the live
   snapshot first; registration has to agree. */
snapshotRows = [
  { organization_id: 'o1', sync_key: 'default', parties: [{ id: 'p-live', name: 'Abbas Gulmohammed Ansari', mobile: '+919016674770', email: 'abbas@example.com' }] },
  { organization_id: 'o1', sync_key: 'default_presync_backup_20261130', parties: [{ id: 'p-old', name: 'Abbas Gulmohammed Ansari', mobile: '+919016674770', email: 'abbas@example.com' }] },
  { organization_id: 'o1', sync_key: 'default_prezero_20261201', parties: [] },
];
accountExists = false;
r = await post(h, { action: 'verify_mobile', mobile: '9016674770' });
assert.equal(r.status, 200, 'a backup copy of the same number is not a duplicate');
const liveWinsBody = await r.json();
assert.equal(liveWinsBody.status, 'eligible');
assert.equal(liveWinsBody.party.name, 'Abbas A.', 'the live record is the one offered, masked before verification');

/* The backup copy of the same address is that Party's history, so it must not
   turn the Party's own address into "already used by another Party". */
r = await post(h, {
  action: 'submit_form', mobile: '9016674770',
  name: 'Abbas Gulmohammed Ansari', fatherName: 'Gulmohammed Ansari', birthDate: '1985-06-10', address: 'Modasa',
  occupation: 'Business', email: 'abbas@example.com',
});
assert.equal(r.status, 200, 'the backup copy of the same address is not a second owner');

r = await post(h, {
  action: 'complete_registration', mobile: '9016674770',
  name: 'Abbas Gulmohammed Ansari', fatherName: 'Gulmohammed Ansari', birthDate: '1985-06-10', address: 'Modasa',
  occupation: 'Business', email: 'abbas@example.com', token: '123456', password: 'MyPartyPassword123',
});
assert.equal(r.status, 200, 'the whole registration completes against the live Party');
const liveWinsRpc = regRpcBodies[regRpcBodies.length - 1];
assert.equal(liveWinsRpc.p_sync_key, 'default', 'the registration is written to the live snapshot, never the backup');
assert.equal(liveWinsRpc.p_party_ref, 'p-live', 'and to the live party id');
assert.equal(liveWinsRpc.p_birth_date, '1985-06-10', 'and carries birthDate');

/* Two LIVE Parties that really share a number: a family handset, or one person
   kept twice. The Party is shown the records and picks his own — the old 409 told
   him to go and fix a duplicate that only the Admin can see. */
snapshotRows = [{
  organization_id: 'o1', sync_key: 'default',
  parties: [
    { id: 'p-a', name: 'A B', mobile: '+919016674771' },
    { id: 'p-b', name: 'C D', mobile: '+919016674771' },
  ],
}];
accountExists = false;
r = await post(h, { action: 'verify_mobile', mobile: '9016674771' });
assert.equal(r.status, 200, 'a shared number is a choice, not a dead end');
const shared = await r.json();
assert.equal(shared.status, 'choose');
assert.equal(shared.candidates.length, 2, 'both records are offered');
assert.deepEqual(shared.candidates.map((c) => c.party_ref).sort(), ['p-a', 'p-b']);
assert.equal(shared.candidates[0].address, undefined, 'the chooser never publishes an address');
assert.deepEqual(shared.candidates.map((c) => c.name).sort(), ['A B.', 'C D.'], 'each record carries a masked name before verification');
assert.ok(!JSON.stringify(shared.candidates).includes('+919016674771'), 'and never the raw number');

r = await post(h, { action: 'verify_mobile', mobile: '9016674771', party_ref: 'p-b' });
assert.equal(r.status, 200);
assert.equal((await r.json()).party_ref, 'p-b', 'the chosen record is the one verified');

r = await post(h, { action: 'verify_mobile', mobile: '9016674771', party_ref: 'p-zzz' });
assert.equal(r.status, 400, 'a record that is not among them is refused');
assert.equal((await r.json()).error, 'invalid_party_reference');

/* A stale page that never learned to choose is still answered the old way. */
r = await post(h, { action: 'submit_form', mobile: '9016674771', name: 'A B', fatherName: 'X Y', birthDate: '1991-01-01', address: 'Modasa', email: '' });
assert.equal(r.status, 400, 'a blank e-mail is refused before the ambiguity is even considered');
assert.equal((await r.json()).error, 'invalid_registration_fields');
r = await post(h, { action: 'submit_form', mobile: '9016674771', name: 'A B', fatherName: 'X Y', birthDate: '1991-01-01', address: 'Modasa', email: 'ab@example.com' });
assert.equal(r.status, 409, 'without a choice the write is still ambiguous');
assert.equal((await r.json()).error, 'party_mobile_ambiguous');

/* ...and the chosen record is the one the registration writes, through every
   step: the ledger row must carry p-b and nothing else, and the address the
   Party types there is proved by OTP like any other. */
const beforeChoice = regRpcBodies.length;
r = await post(h, { action: 'submit_form', mobile: '9016674771', party_ref: 'p-b', name: 'C D', fatherName: 'X Y', birthDate: '1993-04-12', address: 'Modasa', email: 'cd@example.com' });
assert.equal(r.status, 200, 'the chosen record submits');
assert.equal((await r.json()).email, 'cd@example.com');
r = await post(h, {
  action: 'complete_registration', mobile: '9016674771', party_ref: 'p-b',
  name: 'C D', fatherName: 'X Y', birthDate: '1993-04-12', address: 'Modasa', email: 'cd@example.com', token: '123456', password: 'MyPartyPassword123',
});
assert.equal(r.status, 200, 'and completes against the chosen record');
const chosenWrite = regRpcBodies[regRpcBodies.length - 1];
assert.equal(chosenWrite.p_party_ref, 'p-b', 'never the record that happened to be first');
assert.equal(chosenWrite.p_birth_date, '1993-04-12', 'forwards chosen birthDate');
assert.equal(regRpcBodies.length, beforeChoice + 1);

/* A number only a backup carries is still reachable. An address only a backup
   publishes is history, not an owner, so a live Party may take it; but a Party
   registering INTO a backup must still respect every other Party in it. */
snapshotRows = [
  {
    organization_id: 'o1', sync_key: 'default',
    parties: [
      { id: 'p-live', name: 'Abbas', mobile: '+919016674773' },
      { id: 'p-live2', name: 'Other', mobile: '+919016674774', email: 'live@example.com' },
    ],
  },
  {
    organization_id: 'o1', sync_key: 'default_presync_backup_20261130',
    parties: [
      { id: 'p-old', name: 'Abbas', mobile: '+919016674772' },
      { id: 'p-old2', name: 'Deleted', mobile: '+919016674779', email: 'old@example.com' },
    ],
  },
];
r = await post(h, { action: 'verify_mobile', mobile: '9016674772' });
assert.equal(r.status, 200, 'a number only a backup carries is still reachable');
r = await post(h, {
  action: 'submit_form', mobile: '9016674773',
  name: 'Abbas Ansari', fatherName: 'Gulmohammed Ansari', birthDate: '1986-09-05', address: 'Modasa',
  occupation: '', email: 'old@example.com',
});
assert.equal(r.status, 200, 'an address only a backup publishes is not an owner for a live Party');
r = await post(h, {
  action: 'submit_form', mobile: '9016674772',
  name: 'Abbas Ansari', fatherName: 'Gulmohammed Ansari', birthDate: '1986-09-05', address: 'Modasa',
  occupation: '', email: 'old@example.com',
});
assert.equal(r.status, 409);
assert.equal((await r.json()).error, 'party_email_taken', 'inside a backup, another Party of that backup still owns its address');
r = await post(h, {
  action: 'submit_form', mobile: '9016674772',
  name: 'Abbas Ansari', fatherName: 'Gulmohammed Ansari', birthDate: '1986-09-05', address: 'Modasa',
  occupation: '', email: 'live@example.com',
});
assert.equal(r.status, 409);
assert.equal((await r.json()).error, 'party_email_taken', 'and so does a live Party');
console.log('PASS: party-mobile-registration (live snapshot wins over backup, a shared number is a choice)');

// 6. admin-password-auth: any-device Admin login via mobile OR email + password.
h = await load('admin-password-auth');
snapshotRows = [
  {
    organization_id: 'org-live',
    sync_key: 'default_presync_backup_20261130',
    updated_at: '2026-12-02T10:00:00Z',
    users: [{ id: 'old-adm', role: 'admin', username: '+919426674770', mobile: '+919426674770', email: 'modasa.aym@gmail.com', name: 'Old Backup' }],
  },
  {
    organization_id: 'org-live',
    sync_key: 'default',
    updated_at: '2026-12-01T10:00:00Z',
    users: [{ id: 'adm-1', role: 'admin', username: '+919426674770', mobile: '+919426674770', email: 'modasa.aym@gmail.com', name: 'ANSAR YUVA MANDAL' }],
  },
];
adminGrantEmail = 'modasa.aym@gmail.com';
adminGrantPassword = 'AdminSecretPassword99';
adminMemberRows = [{ organization_id: 'org-live', role: 'admin', is_active: true }];
adminTokenIsParty = false;

r = await post(h, { action: 'login', mobile: '9426674770', password: 'AdminSecretPassword99' });
assert.equal(r.status, 200, 'Admin mobile + password succeeds');
const adminMobBody = await r.json();
assert.equal(adminMobBody.session.access_token, 'adm-tok');
assert.equal(adminMobBody.session.refresh_token, 'adm-ref');
assert.equal(adminMobBody.user.id, 'adm-u1');
assert.equal(adminMobBody.admin.organization_id, 'org-live');
assert.equal(adminMobBody.admin.sync_key, 'default', 'live snapshot wins over backup snapshot');
assert.equal(adminMobBody.admin.email, 'modasa.aym@gmail.com');

r = await post(h, { action: 'login', email: 'modasa.aym@gmail.com', password: 'AdminSecretPassword99' });
assert.equal(r.status, 200, 'Admin email + password also succeeds');
assert.equal((await r.json()).admin.sync_key, 'default');

r = await post(h, { action: 'login', mobile: '9426674770', password: 'WrongPassword99' });
assert.equal(r.status, 401, 'wrong password is refused');
assert.equal((await r.json()).error, 'invalid_admin_credentials');

r = await post(h, { action: 'login', mobile: '8888888888', password: 'AdminSecretPassword99' });
assert.equal(r.status, 401, 'unknown mobile returns identical generic refusal');
assert.equal((await r.json()).error, 'invalid_admin_credentials');

adminTokenIsParty = true;
r = await post(h, { action: 'login', mobile: '9426674770', password: 'AdminSecretPassword99' });
assert.equal(r.status, 401, 'a Party auth user can never log in through admin-password-auth');
adminTokenIsParty = false;

adminMemberRows = [];
isAdminMember = false;
r = await post(h, { action: 'login', mobile: '9426674770', password: 'AdminSecretPassword99' });
assert.equal(r.status, 401, 'a user without an active admin membership is refused');
adminMemberRows = [{ organization_id: 'org-live', role: 'admin', is_active: true }];

for (let i = 0; i < 12; i++) r = await post(h, { action: 'login', mobile: '9426674770', password: 'wrong-pass' });
assert.equal(r.status, 429, 'admin-password-auth is rate limited');
adminGrantEmail = '';
adminGrantPassword = '';
adminMemberRows = [];
console.log('PASS: admin-password-auth (mobile/email login, live snapshot priority, party/member guard, rate limit)');

/* ---------------------------------------------------------------------------
   ledger-purge — a delete in the app must leave nothing of a Party behind.
   The live snapshot says which Parties were deleted (its delete marks); the
   caller names nobody, so a caller cannot aim the purge at a Party that is
   still in the ledger. ------------------------------------------------------ */
h = await load('ledger-purge');
authUsersOnDisk = [{ id: 'au-verify', email: 'old@example.com' }];
/* ledger-purge reads the snapshot row itself (`data`), like PostgREST returns
   it for `select=sync_key,updated_at,data`. */
snapshotRows = [
  {
    organization_id: 'o1', sync_key: 'default',
    data: {
      parties: [{ id: 'p-live', name: 'Live', mobile: '+919016674770' }],
      /* p-live carries a mark too, but a live snapshot still has it: the record
         won over the mark, so its account must survive. */
      deleted: { 'parties:p-old': 1796148755762, 'parties:p-live': 1700000000000, 'entries:e1': 1796148755762 },
    },
  },
  { organization_id: 'o1', sync_key: 'default_presync_backup_20261130', data: { parties: [{ id: 'p-old', name: 'Old', mobile: '+919016674770' }] } },
];
adminMemberRows = [{ organization_id: 'o1', role: 'admin', is_active: true }];
currentUser = { id: 'adm-u1', email: 'admin@example.com', email_confirmed_at: 'x' };
purgeFixture = {
  accounts: { 'p-old': [{ auth_user_id: 'au-old' }], 'p-live': [{ auth_user_id: 'au-live' }] },
  links: { 'p-old': [{ auth_user_id: 'au-old' }, { auth_user_id: 'adm-u1' }] },
  members: { 'p-old': [{ auth_user_id: 'au-old' }] },
  portals: { 'p-old': [{ data: { parties: [{ id: 'p-old', email: 'old@example.com' }] } }] },
  authUsers: {
    'au-old': { id: 'au-old', email: 'party-old@login.aym.invalid', app_metadata: { aym_party_login: true }, user_metadata: { account_type: 'party' } },
    'au-live': { id: 'au-live', email: 'party-live@login.aym.invalid', app_metadata: { aym_party_login: true }, user_metadata: { account_type: 'party' } },
    'au-verify': { id: 'au-verify', email: 'old@example.com', app_metadata: {}, user_metadata: { account_purpose: 'party_email_verification' } },
    'adm-u1': { id: 'adm-u1', email: 'admin@example.com', app_metadata: {}, user_metadata: {} },
  },
  userMembers: {},
  deletedUsers: [], deletedSnapshots: [], deletedRows: [],
};

r = await post(h, {});
assert.equal(r.status, 403, 'no session, no purge');
assert.equal((await r.json()).error, 'admin_required');

adminMemberRows = [];
r = await post(h, {}, { authorization: 'Bearer party-token' });
assert.equal(r.status, 403, 'a signed-in user without an active Admin membership cannot purge');
adminMemberRows = [{ organization_id: 'o1', role: 'admin', is_active: true }];

r = await post(h, {}, { authorization: 'Bearer adm-token' });
assert.equal(r.status, 200, 'an Admin purges what the ledger says was deleted');
assert.deepEqual(await r.json(), {
  ok: true,
  backup_rows_deleted: 1,
  parties_purged: 1,
  auth_users_deleted: 2,
  account_rows_deleted: 3,
  portal_rows_deleted: 1,
  auth_users_left_alone: 1,
});
assert.deepEqual(purgeFixture.deletedUsers.slice().sort(), ['au-old', 'au-verify'], 'the Party login and its e-mail-OTP identity are gone');
assert.ok(purgeFixture.authUsers['au-live'], 'a Party a live snapshot still carries keeps its account');
assert.ok(purgeFixture.authUsers['adm-u1'], 'an Admin Auth user is never deleted by a purge');
assert.deepEqual(purgeFixture.deletedSnapshots, ['default_presync_backup_20261130'], 'the backup copy of the deleted Party is gone');
assert.deepEqual(
  purgeFixture.deletedRows.slice().sort(),
  ['aym_org_members:p-old', 'aym_party_auth_links:p-old', 'aym_party_password_accounts:p-old', 'aym_party_portal:p-old'],
  'every mapping row of the deleted Party is removed',
);

/* A device that lost its ledger once marked everything as deleted. Purging a
   large backlog needs the Admin to say so. */
const manyMarks = {};
for (let i = 0; i < 51; i++) manyMarks['parties:gone-' + i] = 1796148755762;
snapshotRows = [{ organization_id: 'o1', sync_key: 'default', data: { parties: [], deleted: manyMarks } }];
r = await post(h, {}, { authorization: 'Bearer adm-token' });
assert.equal(r.status, 409, 'a large backlog is not purged on a silent call');
assert.deepEqual(await r.json(), { ok: false, needs_confirm: true, parties: 51 });
r = await post(h, { confirm: true }, { authorization: 'Bearer adm-token' });
assert.equal(r.status, 200, 'confirming purges it');
assert.equal((await r.json()).parties_purged, 51);

/* A backup row is never rewritten in place (the write clock would make it look
   like the newest ledger); it is removed, and nothing else in the ledger is
   touched. */
snapshotRows = [
  { organization_id: 'o1', sync_key: 'default', data: { parties: [{ id: 'p-live', name: 'Live' }], deleted: {} } },
  { organization_id: 'o1', sync_key: 'default_prezero_20261201', data: { parties: [] } },
];
r = await post(h, {}, { authorization: 'Bearer adm-token' });
assert.equal(r.status, 200);
assert.deepEqual(await r.json(), {
  ok: true, backup_rows_deleted: 1, parties_purged: 0, auth_users_deleted: 0,
  account_rows_deleted: 0, portal_rows_deleted: 0, auth_users_left_alone: 0,
});
assert.deepEqual(purgeFixture.deletedSnapshots, ['default_presync_backup_20261130', 'default_prezero_20261201']);

purgeFixture = null;
currentUser = { id: 'u1', email: 'a@b.in', email_confirmed_at: 'x' };
adminMemberRows = [];
console.log('PASS: ledger-purge (admin only, marked Parties only, backup rows removed, large backlog needs confirm)');
