// End-to-end integration tests for the optional Self-Hosted Node.js Backend Server.
// Run: node tools/server.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../server/index.mjs';

const tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aym-srv-test-'));
const smsSent = [];
const emailOtpsSent = [];

const server = createAppServer({
  dataDir: tmpDataDir,
  accessToken: 'super-secret-sync-token',
  fast2smsApiKey: 'mock-fast2sms-key',
  sendEmailOtp: async (payload) => {
    emailOtpsSent.push(payload);
  },
  fetchImpl: async (url, opts) => {
    smsSent.push({ url, body: JSON.parse(opts.body) });
    return new Response(JSON.stringify({ return: true }), { status: 200 });
  },
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

try {
  // 1. Static PWA hosting
  const homeResp = await fetch(`${baseUrl}/`);
  assert.equal(homeResp.status, 200);
  const homeHtml = await homeResp.text();
  assert.ok(homeHtml.includes('Smart Ledger'), 'root serves site/index.html');
  assert.ok(!homeHtml.includes('aym_srv_session_token_v1') && !homeHtml.includes('aymGetServerSessionToken'), 'the self-hosted Admin bearer token must not persist in web storage or have a public getter');
  const bugResp = await fetch(`${baseUrl}/modules/aym-bugfix-pack.js`);
  const bugHtml = bugResp.status === 200 ? await bugResp.text() : '';
  assert.ok(bugHtml.includes('window.aymServerFetch=(function(){var sessionToken=\"\"'), 'the fallback bearer token is page-memory-only for cross-origin servers without cookie access');
  /* The event-ticket client moved into modules/ns2026-topnav-js.js (slice 19). */
  const topnavResp = await fetch(`${baseUrl}/modules/ns2026-topnav-js.js`);
  const topnavHtml = topnavResp.status === 200 ? await topnavResp.text() : '';
  assert.ok((homeHtml + topnavHtml).includes('/api/events-ticket/') && (homeHtml + topnavHtml).includes('?ticket='), 'the browser uses short-lived event tickets');
  assert.ok(!homeHtml.includes('access_key='), 'the browser never places the long-lived server key in the SSE URL');

  // 2. Health check + token verification
  const badHealth = await fetch(`${baseUrl}/api/health`, { headers: { 'X-Access-Key': 'wrong' } });
  assert.equal(badHealth.status, 401);
  const okHealth = await fetch(`${baseUrl}/api/health`, { headers: { 'X-Access-Key': 'super-secret-sync-token' } });
  assert.equal(okHealth.status, 200);
  const healthJson = await okHealth.json();
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.tokenValid, true);
  assert.equal(healthJson.smsConfigured, true);

  // 3. Cloud Data Sync (/api/data/:key) + optimistic concurrency
  const unauthGet = await fetch(`${baseUrl}/api/data/main`);
  assert.equal(unauthGet.status, 401);

  const missingGet = await fetch(`${baseUrl}/api/data/main`, {
    headers: { 'X-Access-Key': 'super-secret-sync-token' },
  });
  assert.equal(missingGet.status, 404);

  const put1 = await fetch(`${baseUrl}/api/data/main`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Access-Key': 'super-secret-sync-token' },
    body: JSON.stringify({ record: { entries: [{ id: 'e1', amount: 500 }] }, expectedUpdatedAt: null }),
  });
  assert.equal(put1.status, 200);
  const { updatedAt: ts1 } = await put1.json();
  assert.ok(ts1);

  // Stale expectedUpdatedAt must return 409 Conflict
  const stalePut = await fetch(`${baseUrl}/api/data/main`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Access-Key': 'super-secret-sync-token' },
    body: JSON.stringify({ record: { entries: [] }, expectedUpdatedAt: '1999-01-01T00:00:00.000Z' }),
  });
  assert.equal(stalePut.status, 409);

  // Matching expectedUpdatedAt succeeds
  const put2 = await fetch(`${baseUrl}/api/data/main`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Access-Key': 'super-secret-sync-token' },
    body: JSON.stringify({ record: { entries: [{ id: 'e1', amount: 500 }, { id: 'e2', amount: 1000 }] }, expectedUpdatedAt: ts1 }),
  });
  assert.equal(put2.status, 200);

  const get2 = await fetch(`${baseUrl}/api/data/main`, {
    headers: { 'X-Access-Key': 'super-secret-sync-token' },
  });
  assert.equal(get2.status, 200);
  const data2 = await get2.json();
  assert.equal(data2.record.entries.length, 2);

  const casSeed = await fetch(`${baseUrl}/api/data/cas-race`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Access-Key': 'super-secret-sync-token' },
    body: JSON.stringify({ record: { winner: 'seed' }, expectedUpdatedAt: null }),
  });
  const { updatedAt: casTs } = await casSeed.json();
  const raceWrites = await Promise.all(['first', 'second'].map((winner) => fetch(`${baseUrl}/api/data/cas-race`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Access-Key': 'super-secret-sync-token' },
    body: JSON.stringify({ record: { winner }, expectedUpdatedAt: casTs }),
  })));
  assert.deepEqual(raceWrites.map((r) => r.status).sort(), [200, 409], 'only one concurrent compare-and-swap may win');

  // 4. Admin Auth (/api/auth/signup, /api/auth/login, /api/auth/session, /api/auth/logout) & SMS (/api/sms/send)
  const loginBeforeSignup = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin1', password: 'StrongPassword123', role: 'admin' }),
  });
  assert.equal(loginBeforeSignup.status, 401);

  const unauthSignup = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'admin1',
      password: 'StrongPassword123',
      name: 'Main Admin',
      securityQuestion: 'City?',
      securityAnswer: 'Modasa',
    }),
  });
  assert.equal(unauthSignup.status, 401);

  const okSignup = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Access-Key': 'super-secret-sync-token' },
    body: JSON.stringify({
      username: 'admin1',
      password: 'StrongPassword123',
      name: 'Main Admin',
      securityQuestion: 'City?',
      securityAnswer: 'Modasa',
    }),
  });
  assert.equal(okSignup.status, 201);

  const okLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin1', password: 'StrongPassword123', role: 'admin' }),
  });
  assert.equal(okLogin.status, 200);
  const loginData = await okLogin.json();
  assert.ok(loginData.sessionToken);

  const sessResp = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Authorization: `Bearer ${loginData.sessionToken}` },
  });
  assert.equal(sessResp.status, 200);

  // Unauthenticated SMS is rejected
  const unauthSms = await fetch(`${baseUrl}/api/sms/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to: '+919876543210', message: 'Test Entry Receipt' }),
  });
  assert.equal(unauthSms.status, 401);

  // Authenticated Admin SMS succeeds
  const okSms = await fetch(`${baseUrl}/api/sms/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginData.sessionToken}` },
    body: JSON.stringify({ to: '+919876543210', message: 'Test Entry Receipt' }),
  });
  assert.equal(okSms.status, 200);
  assert.equal(smsSent.length, 1);
  assert.equal(smsSent[0].body.numbers, '9876543210');

  // Logout revokes token
  await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${loginData.sessionToken}` },
  });
  const sessAfterLogout = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Authorization: `Bearer ${loginData.sessionToken}` },
  });
  assert.equal(sessAfterLogout.status, 401);

  // 5. Mobile-First Party Registration (/api/party-registration) + Party Login (/api/party-auth/login)
  await fetch(`${baseUrl}/api/data/main`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Access-Key': 'super-secret-sync-token' },
    body: JSON.stringify({
      record: {
        parties: [{ id: 'party-101', name: 'Sureshbhai Shah', mobile: '9988776655' }],
        entries: [{ id: 'e1', partyId: 'party-101', amount: 1500 }],
      },
    }),
  });

  const vmUnknown = await fetch(`${baseUrl}/api/party-registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'verify_mobile', mobile: '9111111111' }),
  });
  assert.equal(vmUnknown.status, 404);

  const vmOk = await fetch(`${baseUrl}/api/party-registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'verify_mobile', mobile: '9988776655' }),
  });
  assert.equal(vmOk.status, 200);
  const vmJson = await vmOk.json();
  // Pre-OTP prefill: the name is the Party's own and is shown in full so he can
  // recognise his record, but this answers before the caller proves he owns the
  // number, so no address, occupation or full e-mail may come back here.
  assert.equal(vmJson.status, 'eligible');
  assert.equal(vmJson.masked, true, 'the self-hosted prefill is flagged as masked');
  assert.equal(vmJson.party.name, 'Sureshbhai Shah');
  assert.equal(vmJson.party.address, '', 'address must not leak before verification');
  assert.equal(vmJson.party.occupation, '', 'occupation must not leak before verification');
  assert.ok(!JSON.stringify(vmJson).includes('Modasa Bazaar'), 'no address anywhere in the reply');

  // Missing / invalid birthDate rejected -> 400
  for (const badDob of ['', '1899-12-31', '2099-01-01', '2000-02-30']) {
    const badDobResp = await fetch(`${baseUrl}/api/party-registration`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'submit_form',
        mobile: '9988776655',
        name: 'Sureshbhai Shah',
        fatherName: 'Manibhai Shah',
        birthDate: badDob,
        address: 'Modasa Bazaar',
        occupation: 'Trader',
        email: 'suresh@example.com',
      }),
    });
    assert.equal(badDobResp.status, 400, `rejects invalid birthDate: ${JSON.stringify(badDob)}`);
  }

  const sfResp = await fetch(`${baseUrl}/api/party-registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'submit_form',
      mobile: '9988776655',
      name: 'Sureshbhai Shah',
      fatherName: 'Manibhai Shah',
      birthDate: '1992-05-14',
      address: 'Modasa Bazaar',
      occupation: 'Trader',
      email: 'suresh@example.com',
    }),
  });
  assert.equal(sfResp.status, 200);
  assert.equal(emailOtpsSent.length, 1);
  assert.equal(emailOtpsSent[0].email, 'suresh@example.com');
  const sentCode = emailOtpsSent[0].code;
  assert.match(sentCode, /^\d{6}$/);

  const badOtpResp = await fetch(`${baseUrl}/api/party-registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'complete_registration',
      mobile: '9988776655',
      name: 'Sureshbhai Shah',
      fatherName: 'Manibhai Shah',
      birthDate: '1992-05-14',
      address: 'Modasa Bazaar',
      occupation: 'Trader',
      email: 'suresh@example.com',
      token: '000000',
      password: 'PartySecretPassword1',
    }),
  });
  assert.equal(badOtpResp.status, 400);

  const goodOtpResp = await fetch(`${baseUrl}/api/party-registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'complete_registration',
      mobile: '9988776655',
      name: 'Sureshbhai Shah',
      fatherName: 'Manibhai Shah',
      birthDate: '1992-05-14',
      address: 'Modasa Bazaar',
      occupation: 'Trader',
      email: 'suresh@example.com',
      token: sentCode,
      password: 'PartySecretPassword1',
    }),
  });
  assert.equal(goodOtpResp.status, 200);

  // Re-registration blocked once password account is created
  const vmAgain = await fetch(`${baseUrl}/api/party-registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'verify_mobile', mobile: '9988776655' }),
  });
  assert.equal(vmAgain.status, 409);

  // Updated Party profile + email persisted in ledger
  const updatedLedgerResp = await fetch(`${baseUrl}/api/data/main`, {
    headers: { 'X-Access-Key': 'super-secret-sync-token' },
  });
  const updatedLedger = await updatedLedgerResp.json();
  assert.equal(updatedLedger.record.parties[0].email, 'suresh@example.com');
  assert.equal(updatedLedger.record.parties[0].fatherName, 'Manibhai Shah');

  // Party password login works
  const partyLoginOk = await fetch(`${baseUrl}/api/party-auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mobile: '9988776655', password: 'PartySecretPassword1' }),
  });
  assert.equal(partyLoginOk.status, 200);

  // Fast metadata endpoint (?meta=1) & Server-Sent Events (/api/events/:key)
  const metaResp = await fetch(`${baseUrl}/api/data/main?meta=1`, {
    headers: { 'X-Access-Key': 'super-secret-sync-token' },
  });
  assert.equal(metaResp.status, 200);
  const metaJson = await metaResp.json();
  assert.equal(metaJson.entryCount, 1);
  assert.equal(metaJson.partyCount, 1);
  assert.ok(metaJson.updatedAt);

  const legacySse = await fetch(`${baseUrl}/api/events/main?access_key=super-secret-sync-token`);
  assert.equal(legacySse.status, 401, 'the long-lived access key is no longer accepted in the event URL');

  const ticketResp = await fetch(`${baseUrl}/api/events-ticket/main`, {
    method: 'POST',
    headers: { 'X-Access-Key': 'super-secret-sync-token' },
  });
  assert.equal(ticketResp.status, 200);
  const { ticket, expiresIn } = await ticketResp.json();
  assert.equal(expiresIn, 60);
  assert.ok(ticket && !ticket.includes('super-secret-sync-token'));

  const sseAbort = new AbortController();
  const sseResp = await fetch(`${baseUrl}/api/events/main?ticket=${encodeURIComponent(ticket)}`, {
    signal: sseAbort.signal,
  });
  assert.equal(sseResp.status, 200);
  assert.match(sseResp.headers.get('content-type') || '', /text\/event-stream/);
  const reader = sseResp.body.getReader();
  const firstChunk = new TextDecoder().decode((await reader.read()).value);
  assert.match(firstChunk, /event: connected/);
  sseAbort.abort();
  const replayedTicket = await fetch(`${baseUrl}/api/events/main?ticket=${encodeURIComponent(ticket)}`);
  assert.equal(replayedTicket.status, 401, 'event tickets are one-use');

  /* A Party the Admin deleted and re-added: the live file carries the new id,
     a pre-sync backup still carries the old one under the same mobile number
     and the same address. That is one Party, not a duplicate — the live file
     decides, so registration and login must both keep working. */
  const putLive = await fetch(`${baseUrl}/api/data/main`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Access-Key': 'super-secret-sync-token' },
    body: JSON.stringify({
      record: {
        parties: [
          { id: 'party-101', name: 'Sureshbhai Shah', mobile: '9988776655', email: 'suresh@example.com' },
          { id: 'party-102', name: 'Kiranbhai Parmar', mobile: '9988776656' },
        ],
        entries: [{ id: 'e1', partyId: 'party-101', amount: 1500 }],
      },
    }),
  });
  assert.equal(putLive.status, 200);
  const putBackup = await fetch(`${baseUrl}/api/data/main_presync_backup_20261130`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Access-Key': 'super-secret-sync-token' },
    body: JSON.stringify({
      record: {
        parties: [
          { id: 'party-001', name: 'Sureshbhai Shah', mobile: '9988776655', email: 'suresh@example.com' },
          { id: 'party-002', name: 'Kiranbhai Parmar', mobile: '9988776656', email: 'kiran@example.com' },
        ],
      },
    }),
  });
  assert.equal(putBackup.status, 200);

  const vmBackup = await fetch(`${baseUrl}/api/party-registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'verify_mobile', mobile: '9988776656' }),
  });
  assert.equal(vmBackup.status, 200, 'a backup copy of the same number is not a duplicate');
  assert.equal((await vmBackup.json()).party.name, 'Kiranbhai Parmar', 'the full name is shown so the Party recognises the record');

  const sfBackup = await fetch(`${baseUrl}/api/party-registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'submit_form',
      mobile: '9988776656',
      name: 'Kiranbhai Parmar',
      fatherName: 'Rameshbhai Parmar',
      birthDate: '1989-11-23',
      address: 'Modasa',
      occupation: 'Farmer',
      email: 'kiran@example.com',
    }),
  });
  assert.equal(sfBackup.status, 200, 'the backup copy of the same address is not a second owner');

  const crBackup = await fetch(`${baseUrl}/api/party-registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'complete_registration',
      mobile: '9988776656',
      name: 'Kiranbhai Parmar',
      fatherName: 'Rameshbhai Parmar',
      birthDate: '1989-11-23',
      address: 'Modasa',
      occupation: 'Farmer',
      email: 'kiran@example.com',
      token: emailOtpsSent[emailOtpsSent.length - 1].code,
      password: 'PartySecretPassword1',
    }),
  });
  assert.equal(crBackup.status, 200);
  assert.equal((await crBackup.json()).party.syncKey, 'main', 'the registration is written to the live file, never the backup');

  const loginBackup = await fetch(`${baseUrl}/api/party-auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mobile: '9988776656', password: 'PartySecretPassword1' }),
  });
  assert.equal(loginBackup.status, 200, 'a backup copy of the same number does not break login');

  const vmRegistered = await fetch(`${baseUrl}/api/party-registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'verify_mobile', mobile: '9988776655' }),
  });
  assert.equal(vmRegistered.status, 409);
  assert.equal((await vmRegistered.json()).error, 'party_already_registered', 'a registered Party with a backup copy is not reported as a duplicate number');
  console.log('PASS: a pre-sync backup copy of the same mobile is not a duplicate (registration + login)');

  /* ---------------------------------------------------------------- CSRF / CORS
     The session cookie is a bearer credential, and the old code reflected ANY
     origin back with Allow-Credentials:true when ALLOWED_ORIGINS was empty — the
     documented default — while switching the cookie to SameSite=None for the same
     request. These four cases pin the fix. */

  // (a) A cross-site browser write is refused outright.
  const csrf = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site', Origin: 'https://evil.example' },
    body: JSON.stringify({ username: 'admin', password: 'whatever' }),
  });
  assert.equal(csrf.status, 403, 'a cross-site write must be refused');
  assert.equal((await csrf.json()).error, 'cross_site_write_refused');

  // (b) The same write is fine when it comes from our own page.
  const sameOrigin = await fetch(`${baseUrl}/api/party-registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', Origin: baseUrl },
    body: JSON.stringify({ action: 'verify_mobile', mobile: '9111111111' }),
  });
  assert.notEqual(sameOrigin.status, 403, 'a same-origin write must not be blocked');

  // (c) An origin that is not allow-listed gets no Access-Control-Allow-Origin,
  //     so the browser refuses to hand the response to that page.
  const evil = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(evil.headers.get('access-control-allow-origin'), null,
    'an unlisted origin must not be reflected');
  assert.notEqual(evil.headers.get('access-control-allow-credentials'), 'true',
    'credentials must not be advertised to an unlisted origin');

  // (d) No origin header at all (curl, a test, a same-origin navigation) still works.
  const plain = await fetch(`${baseUrl}/api/health`);
  assert.equal(plain.status, 200, 'a request without an Origin must still answer');

  console.log('PASS: cross-site writes are refused and unlisted origins are not reflected');

  console.log('PASS: Self-hosted Node.js server (static PWA, health, /api/data CAS + ?meta=1 + SSE, /api/auth/*, /api/party-registration, /api/sms/send)');
} finally {
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(tmpDataDir, { recursive: true, force: true });
}

// Rate-limit IPs come from the socket unless a trusted proxy is explicitly enabled.
async function proxyRateLimitProbe(trustProxy, expectIpRotation) {
  const probeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aym-proxy-test-'));
  const probe = createAppServer({ dataDir: probeDir, accessToken: 'probe-secret', trustProxy });
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const address = `http://127.0.0.1:${probe.address().port}`;
  try {
    const statuses = [];
    for (let i = 1; i <= 31; i++) {
      const response = await fetch(`${address}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': `198.51.100.${i}`,
        },
        body: JSON.stringify({ username: `invalid-${i}`, password: 'not-a-password' }),
      });
      statuses.push(response.status);
    }
    if (expectIpRotation) {
      assert.ok(statuses.every((status) => status === 401), 'trusted proxy mode must use validated forwarded leaf IPs');
    } else {
      assert.equal(statuses[30], 429, 'untrusted forwarded IPs must not bypass the socket-IP limit');
    }
  } finally {
    await new Promise((resolve) => probe.close(resolve));
    await fs.rm(probeDir, { recursive: true, force: true });
  }
}
await proxyRateLimitProbe(false, false);
await proxyRateLimitProbe(true, true);
console.log('PASS: X-Forwarded-For is ignored by default and used only with explicit TRUST_PROXY');

async function unsafeWebhookProbe() {
  const probeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aym-webhook-test-'));
  const outbound = [];
  const settings = {
    dataDir: probeDir,
    accessToken: 'webhook-setup-secret',
    smsProvider: 'webhook',
    smsWebhookUrl: 'http://127.0.0.1:9/collect',
    fetchImpl: async (url, options) => { outbound.push({ url, options }); return new Response('ok'); },
  };
  const probe = createAppServer(settings);
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const address = `http://127.0.0.1:${probe.address().port}`;
  try {
    const signup = await fetch(`${address}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Access-Key': 'webhook-setup-secret' },
      body: JSON.stringify({ username: 'hookadmin', password: 'StrongPassword123', name: 'Hook Admin', securityQuestion: 'City?', securityAnswer: 'Modasa' }),
    });
    assert.equal(signup.status, 201);
    const login = await fetch(`${address}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'hookadmin', password: 'StrongPassword123' }),
    });
    const { sessionToken } = await login.json();
    const response = await fetch(`${address}/api/sms/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify({ to: '+919876543210', message: 'probe' }),
    });
    assert.equal(response.status, 503, 'plain HTTP webhook must be refused');
    assert.equal(outbound.length, 0, 'the server must not dial the HTTP destination');

    settings.smsWebhookUrl = 'https://sms.example.test/collect';
    const secureResponse = await fetch(`${address}/api/sms/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify({ to: '+919876543210', message: 'probe' }),
    });
    assert.equal(secureResponse.status, 200);
    assert.equal(outbound.length, 1);
    assert.equal(outbound[0].options.redirect, 'error', 'webhook redirects must fail instead of forwarding message data');
    assert.ok(outbound[0].options.signal instanceof AbortSignal, 'webhook delivery must have a timeout signal');
  } finally {
    await new Promise((resolve) => probe.close(resolve));
    await fs.rm(probeDir, { recursive: true, force: true });
  }
}
await unsafeWebhookProbe();
console.log('PASS: self-hosted SMS refuses HTTP webhooks and protects HTTPS delivery from redirects/timeouts');
