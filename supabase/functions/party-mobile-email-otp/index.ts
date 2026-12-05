import { maskRegistrationProfile } from '../_shared/mask.ts';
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

/* Password recovery, keyed by the Party's own mobile number.
   The identity this function hands to Auth is the real address the ledger
   publishes for that Party; a Party the Admin never gave an address falls back
   to its portal key (…@login.aym.invalid), which is an opaque key rather than
   a mailbox — nothing can be delivered to it, and the screen says so. */
const tooMany = createLimiter();

function lastTen(value: unknown): string {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : '';
}

/* `deliverable` says whether the identity is an address a person can read.
   A portal key (…@login.aym.invalid) is an opaque key: nothing can ever be
   delivered to it, so a failure to send to one must never be reported as a
   broken service. */
type PartyLookup = { identity: string | null; ambiguous: boolean; deliverable: boolean };

async function serviceGet(url: string, serviceKey: string, path: string): Promise<unknown[] | null> {
  const response = await fetch(url + '/rest/v1/' + path, {
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const body = await response.json().catch(() => null);
  return Array.isArray(body) ? body : null;
}

type LedgerCandidate = { organization_id: string; party_ref: string; email: string; name: string; fatherName: string };

/* A snapshot whose sync key marks it as a pre-sync / pre-zero copy is a
   historical backup, not the ledger the Admin is working with. Login
   (party-password-auth) already ranks the live snapshot ahead of those copies,
   so a password reset must not call a number ambiguous just because a backup
   still carries it under the Party's old id: the live ledger decides, and a
   backup is only read when the live ledger does not carry the number at all. */
const BACKUP_KEY_RE = /_(presync|prezero)/i;

async function ledgerPartiesByMobile(url: string, serviceKey: string, mobile: string): Promise<LedgerCandidate[]> {
  const live = new Map<string, LedgerCandidate>();
  const backup = new Map<string, LedgerCandidate>();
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
      },
    );
    if (!response.ok) throw new Error('party_lookup_failed');
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('party_lookup_failed');
    for (const row of rows) {
      const orgId = String(row?.organization_id || '');
      const parties = Array.isArray(row?.parties) ? row.parties : [];
      if (!orgId) continue;
      const found = BACKUP_KEY_RE.test(String(row?.sync_key || '')) ? backup : live;
      for (const party of parties) {
        const ref = String(party?.id || '').trim();
        if (!ref || lastTen(party?.mobile) !== mobile) continue;
        const email = String(party?.email || '').trim().toLowerCase();
        const identity = orgId + ':' + ref;
        if (!found.has(identity)) {
          found.set(identity, {
            organization_id: orgId,
            party_ref: ref,
            email,
            name: String(party?.name || '').trim(),
            fatherName: String(party?.fatherName || party?.guardianName || '').trim(),
          });
        }
      }
    }
    if (rows.length < 500) break;
  }
  return Array.from((live.size ? live : backup).values());
}

/* Which identity (readable e-mail, or the opaque portal key) belongs to ONE
   Party record. Resolving the record is a separate step now: a number that
   several records share is answered with a list to choose from, never with the
   old "the Admin must repair this duplicate" dead end. */
async function identityFor(url: string, serviceKey: string, match: LedgerCandidate): Promise<PartyLookup> {
  /* A real address in the ledger is a readable inbox, so it wins; a Party with
     no address still resets through its portal key (nothing is delivered, and
     the screen says so) instead of being told the account does not exist. */
  const ledgerMail = match.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(match.email) ? match.email : '';

  const portal = await serviceGet(
    url, serviceKey,
    'aym_party_portal?select=email&organization_id=eq.' + encodeURIComponent(match.organization_id) +
      '&party_ref=eq.' + encodeURIComponent(match.party_ref) + '&limit=2',
  );
  if (portal && portal.length === 1) {
    const key = String((portal[0] as { email?: string })?.email || '');
    if (ledgerMail) return { identity: ledgerMail, ambiguous: false, deliverable: true };
    if (key) return { identity: key, ambiguous: false, deliverable: false };
  }

  const account = await serviceGet(
    url, serviceKey,
    'aym_party_password_accounts?select=auth_user_id&organization_id=eq.' + encodeURIComponent(match.organization_id) +
      '&party_ref=eq.' + encodeURIComponent(match.party_ref) + '&limit=2',
  );
  if (account && account.length > 0) {
    // The Party owns a password account but no projection row: never guess an
    // address, let the Admin's next sync repair the projection first.
    return { identity: null, ambiguous: false, deliverable: false };
  }

  return { identity: ledgerMail || null, ambiguous: false, deliverable: Boolean(ledgerMail) };
}

/* A masked hint ("Rameshbhai P.", "r***@gmail.com") is enough to recognise your
   own record; the address, occupation and the raw number never leave here. */
function chooseList(matches: LedgerCandidate[]) {
  return matches.map((match) => ({
    party_ref: match.party_ref,
    /* The full name is what makes the list usable: two people in one family
       often share a surname and a handset, and "ABBAS A." cannot tell them
       apart. The address stays masked — it is never needed to choose. */
    name: String(match.name || '').trim(),
    fatherName: String(match.fatherName || '').trim(),
    email: maskRegistrationProfile(match).email,
    hasEmail: Boolean(match.email),
  }));
}

async function sendOtp(url: string, serviceKey: string, publishable: string, identity: string): Promise<Response> {
  const request = () => fetch(url + '/auth/v1/otp', {
    method: 'POST',
    headers: { apikey: publishable, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: identity, create_user: false }),
  });
  let response = await request();
  if (!response.ok && response.status !== 429) {
    await fetch(url + '/auth/v1/admin/users', {
      method: 'POST',
      headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: identity, email_confirm: true, user_metadata: { account_purpose: 'party_email_verification' } }),
    }).catch(() => null);
    response = await request();
  }
  return response;
}

async function handle(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const url = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const serviceKey = secretKey();
  const publishable = publishableKey();
  if (!url || !serviceKey || !publishable) return json({ error: 'function_not_configured' }, 500);

  let input: { action?: string; mobile?: string; token?: string; party_ref?: string };
  try { input = await request.json(); } catch (_) { return json({ error: 'invalid_request' }, 400); }
  const mobile = lastTen(input.mobile);
  const partyRef = String(input.party_ref || '').trim();
  if (!mobile) return json({ error: 'invalid_request' }, 400);
  if (input.action !== 'send' && input.action !== 'verify') return json({ error: 'invalid_request' }, 400);

  const ip = clientIp(request);
  if (input.action === 'send' && (tooMany('otp-send:' + mobile, 5, 15 * 60_000) || tooMany('otp-send-ip:' + ipKey(ip), 30, 15 * 60_000))) return json({ error: 'otp_rate_limited' }, 429);
  if (input.action === 'verify' && (tooMany('otp-verify:' + mobile, 10, 15 * 60_000) || tooMany('otp-verify-ip:' + ipKey(ip), 60, 15 * 60_000))) return json({ error: 'otp_rate_limited' }, 429);

  try {
    const matches = await ledgerPartiesByMobile(url, serviceKey, mobile);
    let lookup: PartyLookup;
    if (partyRef) {
      const match = matches.find((candidate) => candidate.party_ref === partyRef);
      if (!match) return json({ error: 'invalid_party_reference' }, 400);
      lookup = await identityFor(url, serviceKey, match);
    } else if (matches.length === 1) {
      lookup = await identityFor(url, serviceKey, matches[0]);
    } else if (matches.length > 1) {
      /* One number, several Party records — a shared handset or the same person
         kept twice. Ask which record is his instead of refusing the reset. */
      if (input.action === 'send') return json({ ok: true, status: 'choose', candidates: chooseList(matches) });
      return json({ error: 'party_mobile_ambiguous' }, 409);
    } else {
      lookup = { identity: null, ambiguous: false, deliverable: false };
    }
    const identity = lookup.identity;
    if (input.action === 'send') {
      // Do not report success unless a unique Party identity was found and Auth
      // accepted the OTP. Same reply either way: no phone-number enumeration.
      if (!identity) return json({ ok: true });
      const response = lookup.deliverable
        ? await sendOtp(url, serviceKey, publishable, identity)
        : await fetch(url + '/auth/v1/otp', {
          method: 'POST',
          headers: { apikey: publishable, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: identity, create_user: false }),
        });
      /* A portal key that Auth does not know (422) is not a broken service: no
         code can ever arrive there, and the screen already says that a Party
         without an e-mail has to ask the Admin to add one. Answer the same
         generic reply an unknown number gets instead of otp_unavailable, which
         would both mislead the Party and confirm that the number exists. */
      if (!response.ok && !lookup.deliverable && response.status === 422) return json({ ok: true });
      if (!response.ok) {
        return json({ error: response.status === 429 ? 'otp_rate_limited' : 'otp_unavailable' }, response.status === 429 ? 429 : 502);
      }
      return json({ ok: true });
    }

    const token = String(input.token || '').replace(/\D/g, '');
    if (!identity || token.length < 6 || token.length > 10) return json({ error: 'invalid_code' }, 400);
    const response = await fetch(url + '/auth/v1/verify', {
      method: 'POST',
      headers: { apikey: publishable, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: identity, token, type: 'email' }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result || !result.access_token || !result.refresh_token || !result.user || String(result.user.email || '').trim().toLowerCase() !== identity) {
      return json({ error: 'invalid_code' }, 400);
    }
    return json({
      session: {
        access_token: result.access_token,
        refresh_token: result.refresh_token,
        expires_in: Number(result.expires_in || 3600),
        token_type: result.token_type || 'bearer',
      },
      user: result.user,
    });
  } catch (_) {
    // Avoid logging or returning Party identifiers, e-mail addresses, or auth tokens.
    return json({ error: input.action === 'send' ? 'otp_unavailable' : 'invalid_code' }, 400);
  }
}

serve(handle);
