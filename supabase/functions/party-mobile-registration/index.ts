import {
  clientIp,
  createLimiter,
  envKey,
  ipKey,
  json,
  publishableKey,
  secretKey,
  serve,
} from '../_shared/http.ts';
import { maskRegistrationProfile } from '../_shared/mask.ts';

/* One limiter instance per function; the old copy-pasted Map per file is what let
   the throttles drift apart. */
const tooMany = createLimiter();

function mobile10(value: unknown): string {
  const d = String(value || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : '';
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

/* A snapshot whose sync key marks it as a pre-sync / pre-zero copy is a
   historical backup, not the ledger the Admin is working with.
   party-password-auth already ranks the live snapshot ahead of those copies
   when a mobile number appears in both, and registration has to agree.

   WHY: when an Admin deletes and re-adds a Party — or restores the ledger from
   a backup — the same mobile number stays behind in the backup under the old
   party id. Counting that copy as a second Party refused the real Party's
   registration with `party_mobile_ambiguous` and told them to ask the Admin to
   fix a duplicate that does not exist in the live ledger.

   Two LIVE Parties that really share a number are a different matter: a family
   handset, or one person kept twice by the Admin, is ordinary data and not
   something the Party can repair. Those calls are answered with a short masked
   list to choose from (status: 'choose'), and the chosen record is bound to the
   rest of the flow by `party_ref` — the e-mail OTP still has to arrive in the
   record's own inbox before anything is written. */
const BACKUP_KEY_RE = /_(presync|prezero)/i;

/* email -> set of "org:party_ref", one map per kind of snapshot. */
function mergeEmailOwners(...maps: Map<string, Set<string>>[]): Map<string, Set<string>> {
  const merged = new Map<string, Set<string>>();
  for (const map of maps) {
    for (const [email, identities] of map) {
      if (!merged.has(email)) merged.set(email, new Set<string>());
      for (const identity of identities) merged.get(email)!.add(identity);
    }
  }
  return merged;
}

async function findPartiesByMobile(url: string, serviceKey: string, mobile: string): Promise<{ matches: SnapshotCandidate[]; emailSet: Map<string, Set<string>>; fromBackup: boolean }> {
  const live = new Map<string, SnapshotCandidate>();
  const backup = new Map<string, SnapshotCandidate>();
  const liveEmails = new Map<string, Set<string>>();
  const backupEmails = new Map<string, Set<string>>();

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

      const isBackup = BACKUP_KEY_RE.test(syncKey);
      const byIdentity = isBackup ? backup : live;
      const emailSet = isBackup ? backupEmails : liveEmails;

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

  /* The live ledger decides; a backup is only read when the live ledger does
     not carry the number at all.

     Which copies own an address follows the copy the Party was found in. Once
     the live ledger carries the number it is the whole truth, so an address
     only a backup still publishes is that Party's history, not a second owner.
     A Party found only in a backup registers into that backup, so there every
     other Party in it still counts. */
  const fromBackup = live.size === 0;
  return {
    matches: Array.from((fromBackup ? backup : live).values()),
    emailSet: fromBackup ? mergeEmailOwners(liveEmails, backupEmails) : liveEmails,
    fromBackup,
  };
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

/* An e-mail published by the ledger is what makes a Party reachable, so the
   search runs over the ledger's own Party objects. The portal key is not an
   address and is never matched: every Party now has one. Backup snapshots are
   skipped unless the Party itself was found in one (includeBackup): a backup
   copy of an address is history, not an owner. */
async function isEmailTakenInPortal(url: string, serviceKey: string, email: string, ownIdentity: string, includeBackup: boolean): Promise<boolean> {
  /* An empty address is nobody's address. Without this, '' matched every Party
     with a blank e-mail and refused the registration of a Party that only has a
     mobile number. */
  if (!email) return false;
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
    if (!response.ok) throw new Error('portal_lookup_failed');
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('portal_lookup_failed');
    for (const row of rows) {
      if (!includeBackup && BACKUP_KEY_RE.test(String(row?.sync_key || ''))) continue;
      const parties = Array.isArray(row?.parties) ? row.parties : [];
      for (const party of parties) {
        const ref = String(party?.id || '').trim();
        if (!ref) continue;
        const published = String(party?.email || '').trim().toLowerCase();
        if (published !== email) continue;
        if (String(row?.organization_id || '') + ':' + ref !== ownIdentity) return true;
      }
    }
    if (rows.length < 500) break;
  }
  return false;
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

/**
 * Find an Auth user by address, scanning a bounded number of admin pages.
 * Used when creating the Party alias fails: an address that already exists (a
 * leftover from an interrupted sign-up, or from a reset) must be reused, not
 * reported as an internal error.
 */
async function findAuthUserByEmail(url: string, serviceKey: string, email: string): Promise<string> {
  const wanted = String(email || '').trim().toLowerCase();
  if (!wanted) return '';
  for (let page = 1; page <= 10; page += 1) {
    const response = await fetch(url + '/auth/v1/admin/users?page=' + page + '&per_page=200', {
      headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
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

/**
 * One number, several records.
 *
 * A family can share a mobile, and an Admin can keep the same person twice —
 * one number in two Party records is normal data, not corruption. Refusing the
 * Party with "ask the Admin to fix the duplicate" leaves him with no way in at
 * all, so the reply is a short list he can recognise himself in: a masked name,
 * a masked father's name (never the address or the occupation, exactly as the
 * single-record reply is masked), a masked e-mail, and whether that record
 * already has an account.
 *
 * The list is only a choice, never a claim: whatever he picks is proved by an
 * OTP sent to that record's own e-mail (or, when the record publishes none, by
 * a unique e-mail he can receive) before anything is written.
 */
/* What the caller may see before any OTP arrives: his own name in full, so he
   can recognise his record in a list or in the form's placeholder, but never the
   address, the occupation, or an address he could collect. The e-mail stays
   masked — one letter and the domain is enough to say "yes, that is my inbox". */
function previewProfile(party: { name?: string; fatherName?: string; email?: string }) {
  const masked = maskRegistrationProfile(party);
  return {
    name: String(party?.name || '').trim(),
    fatherName: String(party?.fatherName || '').trim(),
    address: '',
    occupation: '',
    email: masked.email,
  };
}

type Candidate = { party_ref: string; name: string; fatherName: string; email: string; hasEmail: boolean; registered: boolean };

async function candidateList(url: string, serviceKey: string, matches: SnapshotCandidate[]): Promise<Candidate[]> {
  const out: Candidate[] = [];
  for (const match of matches) {
    const shown = previewProfile(match);
    out.push({
      party_ref: match.party_ref,
      name: shown.name,
      fatherName: shown.fatherName,
      email: shown.email,
      hasEmail: !!match.email,
      registered: await isAlreadyRegistered(url, serviceKey, match.organization_id, match.party_ref),
    });
  }
  return out;
}

/** The record the caller chose, or the only one there is. */
function pickTarget(matches: SnapshotCandidate[], partyRef: string): SnapshotCandidate | null {
  if (!matches.length) return null;
  if (partyRef) return matches.find((m) => m.party_ref === partyRef) || null;
  return matches.length === 1 ? matches[0] : null;
}

function isValidBirthDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (y < 1900 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return false;
  const todayIso = new Date().toISOString().slice(0, 10);
  return value <= todayIso;
}

function validateFormFields(input: Record<string, unknown>) {
  const name = String(input.name || '').trim();
  const fatherName = String(input.fatherName || '').trim();
  const birthDate = String(input.birthDate || '').trim();
  const address = String(input.address || '').trim();
  const occupation = String(input.occupation || '').trim();
  const email = String(input.email || '').trim().toLowerCase();

  if (
    name.length < 3 || name.length > 160 ||
    fatherName.length < 2 || fatherName.length > 160 ||
    !isValidBirthDate(birthDate) ||
    address.length < 2 || address.length > 300 ||
    occupation.length > 120 ||
    (email !== '' && (!EMAIL_RE.test(email) || email.endsWith('@login.aym.invalid')))
  ) {
    return null;
  }
  return { name, fatherName, birthDate, address, occupation, email };
}

async function handle(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const url = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const serviceKey = secretKey();
  const publishable = publishableKey();
  if (!url || !serviceKey || !publishable) return json({ error: 'function_not_configured' }, 500);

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
      if (tooMany('reg-vm-ip:' + ipKey(ip), 30, 15 * 60_000) || tooMany('reg-vm-mob:' + mobile, 15, 15 * 60_000)) {
        return json({ error: 'too_many_attempts' }, 429);
      }

      const partyRef = String(input?.party_ref || '').trim();
      const { matches } = await findPartiesByMobile(url, serviceKey, mobile);
      if (matches.length === 0) return json({ error: 'party_mobile_not_found' }, 404);

      /* Several records, none chosen: hand back the list to choose from. The
         refusals below only apply once there is one record in hand. */
      if (matches.length > 1 && !partyRef) {
        return json({ ok: true, status: 'choose', candidates: await candidateList(url, serviceKey, matches) });
      }
      const target = pickTarget(matches, partyRef);
      if (!target) return json({ error: 'invalid_party_reference' }, 400);
      if (await isAlreadyRegistered(url, serviceKey, target.organization_id, target.party_ref)) {
        return json({ error: 'party_already_registered' }, 409);
      }

      /* This reply happens BEFORE any proof that the caller owns the number, so
         it must not be a directory entry. maskRegistrationProfile() keeps just
         enough to recognise your own record ("Rameshbhai P.", "r***@gmail.com")
         and blanks the address, occupation and everything else. The real values
         are only needed once the OTP for that email has been accepted. */
      return json({
        ok: true,
        status: 'eligible',
        masked: true,
        party: Object.assign(previewProfile(target), { ref: target.party_ref }),
        party_ref: target.party_ref,
      });
    }

    const fields = validateFormFields(input);
    if (!fields) return json({ error: 'invalid_registration_fields' }, 400);

    if (action === 'submit_form') {
      if (
        tooMany('reg-sf-mob:' + mobile, 6, 15 * 60_000) ||
        (fields.email !== '' && tooMany('reg-sf-mail:' + fields.email, 6, 15 * 60_000)) ||
        tooMany('reg-sf-ip:' + ipKey(ip), 25, 15 * 60_000)
      ) {
        return json({ error: 'otp_rate_limited' }, 429);
      }

      const partyRef = String(input?.party_ref || '').trim();
      const { matches, emailSet, fromBackup } = await findPartiesByMobile(url, serviceKey, mobile);
      if (matches.length === 0) return json({ error: 'party_mobile_not_found' }, 404);
      if (matches.length > 1 && !partyRef) return json({ error: 'party_mobile_ambiguous' }, 409);

      const target = pickTarget(matches, partyRef);
      if (!target) return json({ error: 'invalid_party_reference' }, 400);
      const ownIdentity = target.organization_id + ':' + target.party_ref;
      if (await isAlreadyRegistered(url, serviceKey, target.organization_id, target.party_ref)) {
        return json({ error: 'party_already_registered' }, 409);
      }

      /* No e-mail is required any more: the Party's mobile number is the
         identity. An admin can add an e-mail later from the ledger. */
      if (!fields.email) return json({ ok: true, email: '', skip_otp: true });

      /* An address this record already publishes is this Party's own address,
         even when another record copies it: he chose the record, and the OTP
         still has to arrive in that inbox before anything is written. */
      const ownAddress = String(target.email || '').trim().toLowerCase();
      const ownersInLedger = emailSet.get(fields.email);
      if (ownersInLedger && fields.email !== ownAddress) {
        for (const id of ownersInLedger) {
          if (id !== ownIdentity) return json({ error: 'party_email_taken' }, 409);
        }
      }
      if (fields.email !== ownAddress && await isEmailTakenInPortal(url, serviceKey, fields.email, ownIdentity, fromBackup)) {
        return json({ error: 'party_email_taken' }, 409);
      }

      const otpResp = await sendRegistrationEmailOtp(url, serviceKey, publishable, fields.email);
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
    /* A token is only needed when the Party chose to publish an e-mail. */
    const emailNeedsProof = String(fields.email || '') !== '';
    if ((emailNeedsProof && (token.length < 6 || token.length > 10)) || password.length < 8 || password.length > 64) {
      return json({ error: 'invalid_request' }, 400);
    }

    if (
      tooMany('reg-cr-mob:' + mobile, 10, 15 * 60_000) ||
      tooMany('reg-cr-ip:' + ipKey(ip), 30, 15 * 60_000)
    ) {
      return json({ error: 'too_many_attempts' }, 429);
    }

    const partyRef = String(input?.party_ref || '').trim();
    const { matches, emailSet, fromBackup } = await findPartiesByMobile(url, serviceKey, mobile);
    if (matches.length === 0) return json({ error: 'party_mobile_not_found' }, 404);
    if (matches.length > 1 && !partyRef) return json({ error: 'party_mobile_ambiguous' }, 409);

    const target = pickTarget(matches, partyRef);
    if (!target) return json({ error: 'invalid_party_reference' }, 400);
    const ownIdentity = target.organization_id + ':' + target.party_ref;
    if (await isAlreadyRegistered(url, serviceKey, target.organization_id, target.party_ref)) {
      return json({ error: 'party_already_registered' }, 409);
    }

    if (emailNeedsProof) {
      const ownAddress = String(target.email || '').trim().toLowerCase();
      const ownersInLedger = emailSet.get(fields.email);
      if (ownersInLedger && fields.email !== ownAddress) {
        for (const id of ownersInLedger) {
          if (id !== ownIdentity) return json({ error: 'party_email_taken' }, 409);
        }
      }
      if (fields.email !== ownAddress && await isEmailTakenInPortal(url, serviceKey, fields.email, ownIdentity, fromBackup)) {
        return json({ error: 'party_email_taken' }, 409);
      }

      // Verify OTP sent to the Party's entered Email ID.
      const verifyResp = await fetch(url + '/auth/v1/verify', {
        method: 'POST',
        headers: { apikey: publishable, 'Content-Type': 'application/json' },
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

      // Revoke the temporary e-mail OTP token: the Party signs in with the
      // separate internal password account, never with this session.
      fetch(url + '/auth/v1/logout', {
        method: 'POST',
        headers: { apikey: publishable, Authorization: 'Bearer ' + verified.access_token },
      }).catch(() => {});
    }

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
        p_birth_date: fields.birthDate,
      }),
    });
    const rpcResult = await rpcResp.json().catch(() => null);
    if (!rpcResp.ok) {
      const msg = String(rpcResult?.message || rpcResult?.error || '');
      if (msg.includes('party_already_registered')) return json({ error: 'party_already_registered' }, 409);
      if (msg.includes('party_email_taken')) return json({ error: 'party_email_taken' }, 409);
      if (msg.includes('party_mobile_not_found')) return json({ error: 'party_mobile_not_found' }, 404);
      if (msg.includes('invalid_birth_date')) return json({ error: 'invalid_registration_fields' }, 400);
      return json({ error: 'registration_save_failed' }, 500);
    }

    // Create separate Party password Auth identity & link membership.
    const aliasEmail = await partyAlias(target.organization_id, target.party_ref);
    let partyAuthUserId = '';
    let createdUser: { id?: string; user?: { id?: string } } | null = null;
    try {
      createdUser = await authAdmin(url, serviceKey, 'POST', '', {
        email: aliasEmail,
        password,
        email_confirm: true,
        user_metadata: { account_type: 'party' },
      });
    } catch (_) {
      /* "A user with this email address has already been registered" is not a
         failure of this sign-up: the party's address was left behind by an
         interrupted attempt. It is looked up below and reused. */
      createdUser = null;
    }
    partyAuthUserId = String(createdUser?.id || createdUser?.user?.id || '');
    if (!partyAuthUserId) {
      /* The address already exists — a sign-up that was interrupted after the
         ledger was written, or a reset that kept its account row. Reuse it
         rather than failing the whole registration; the PUT below is what
         actually gives it the Party flag and the password. */
      partyAuthUserId = await findAuthUserByEmail(url, serviceKey, aliasEmail);
      if (!partyAuthUserId) throw new Error('party_auth_lookup_failed');
      createdUser = null;
    }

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
        apikey: publishable,
        Authorization: 'Bearer ' + publishable,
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

serve(handle);
