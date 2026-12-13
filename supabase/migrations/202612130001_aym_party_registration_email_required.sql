-- Party self-registration now REQUIRES an e-mail address.
--
-- WHY
--   v1.2.178 and earlier let a Party register with only a mobile number: the
--   form said "email (optional)", party-mobile-registration answered
--   `{ ok: true, email: '', skip_otp: true }`, and step 3 let him set a Party
--   password WITHOUT any OTP.  The Party ended up with a working login and no
--   address anybody had verified — so "પાસવર્ડ ભૂલાયો?" had nowhere to send a
--   code, and the Admin had to repair the record by hand.
--
-- WHAT THIS CHANGES
--   1. The browser (party-mobile-email-login.js) marks the e-mail field with *
--      and refuses a blank / malformed address before it calls the server, and
--      step 3 is always "verify the e-mail OTP, then set your password".
--   2. The Edge Function party-mobile-registration refuses a blank address in
--      validateFormFields() and always requires a 6-10 digit token in
--      complete_registration, so an old cached page cannot take the skip path.
--   3. This migration is the last line of defence: the RPC that writes the
--      registration refuses a blank p_email, so the ledger can never be given a
--      registered Party without an address even if some future caller forgets.
--
-- NOT CHANGED ON PURPOSE
--   * The signature stays exactly (uuid, text, text, text, text, text, text,
--     text, text, date) — no overload, so PostgREST never has two candidates.
--   * The empty-address branches of 202612010002 (``nullif(v_email, '') is not
--     null``, ``case when v_email = '' then ... end``) are KEPT, not deleted.
--     They are what makes the write safe if a Party object in the ledger already
--     carries no address, and deleting them is what broke the reply in
--     202612050001.  Only the entry guard changed: '' is now refused outright.
--   * Everything below the guard — advisory locks, party_already_registered /
--     party_email_taken / party_mobile_not_found, the birth-date check, the
--     ledger write and the narrow service_role grant — is the deployed function
--     from 202612080001, field for field.

begin;

create or replace function public.aym_complete_party_mobile_registration(
  p_organization_id uuid,
  p_sync_key text,
  p_party_ref text,
  p_mobile text,
  p_email text,
  p_name text,
  p_father_name text,
  p_address text,
  p_occupation text default '',
  p_birth_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_digits text;
  v_email text;
  v_result_email text;
  v_name text;
  v_father text;
  v_address text;
  v_occupation text;
  v_snapshot jsonb;
  v_parties jsonb;
  v_updated_parties jsonb;
  v_target_party jsonb;
  v_now_iso text;
begin
  v_digits := regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g');
  if length(v_digits) >= 10 then
    v_digits := right(v_digits, 10);
  end if;
  v_email := lower(btrim(coalesce(p_email, '')));
  v_name := btrim(coalesce(p_name, ''));
  v_father := btrim(coalesce(p_father_name, ''));
  v_address := btrim(coalesce(p_address, ''));
  v_occupation := btrim(coalesce(p_occupation, ''));

  if p_organization_id is null
     or length(btrim(coalesce(p_sync_key, ''))) not between 1 and 80
     or length(btrim(coalesce(p_party_ref, ''))) not between 1 and 120 then
    raise exception 'invalid_party_target' using errcode = '22023';
  end if;

  if length(v_digits) <> 10 then
    raise exception 'invalid_mobile' using errcode = '22023';
  end if;

  -- An e-mail address is a required part of the registration (20261213): the
  -- password this call is paired with may only exist for an address the Party
  -- proved. A real address must also look like one, and the opaque portal key is
  -- never a Party's address.
  if nullif(v_email, '') is null then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or v_email like '%@login.aym.invalid' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;

  if length(v_name) not between 3 and 160
     or length(v_father) not between 2 and 160
     or length(v_address) not between 2 and 300
     or length(v_occupation) > 120 then
    raise exception 'invalid_registration_fields' using errcode = '22023';
  end if;

  if p_birth_date is not null
     and (p_birth_date > current_date or p_birth_date < date '1900-01-01') then
    raise exception 'invalid_birth_date' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('reg-mobile:' || v_digits, 0));
  perform pg_advisory_xact_lock(hashtextextended('reg-email:' || v_email, 0));

  if exists (
    select 1 from public.aym_party_password_accounts pa
    where pa.organization_id = p_organization_id
      and pa.party_ref = p_party_ref
  ) then
    raise exception 'party_already_registered' using errcode = '23505';
  end if;

  if exists (
    select 1 from public.aym_party_portal pp
    where nullif(v_email, '') is not null and lower(btrim(pp.email)) = v_email
      and not (pp.organization_id = p_organization_id and pp.party_ref = p_party_ref)
  ) then
    raise exception 'party_email_taken' using errcode = '23505';
  end if;

  select s.data into v_snapshot
  from public.aym_cloud_ledger_snapshots s
  where s.organization_id = p_organization_id
    and s.sync_key = p_sync_key
  for update;

  if not found or v_snapshot is null then
    raise exception 'ledger_not_found' using errcode = '22023';
  end if;

  v_parties := case
    when jsonb_typeof(v_snapshot->'parties') = 'array' then v_snapshot->'parties'
    else '[]'::jsonb
  end;

  if exists (
    select 1
    from jsonb_array_elements(v_parties) p
    where coalesce(p->>'id', '') <> p_party_ref
      and nullif(v_email, '') is not null and lower(btrim(coalesce(p->>'email', ''))) = v_email
  ) then
    raise exception 'party_email_taken' using errcode = '23505';
  end if;

  select p into v_target_party
  from jsonb_array_elements(v_parties) p
  where p->>'id' = p_party_ref
    and right(regexp_replace(coalesce(p->>'mobile', ''), '\D', '', 'g'), 10) = v_digits
  limit 1;

  if v_target_party is null then
    raise exception 'party_mobile_not_found' using errcode = '22023';
  end if;

  v_result_email := case
    when v_email = '' then coalesce(v_target_party->>'email', '')
    else v_email
  end;

  v_now_iso := to_jsonb(now()) #>> '{}';

  select coalesce(
    jsonb_agg(
      case
        when item.value->>'id' = p_party_ref then
          item.value || jsonb_build_object(
            'name', v_name,
            'mobile', '+91' || v_digits,
            'email', case when v_email = '' then coalesce(item.value->>'email', '') else v_email end,
            'fatherName', v_father,
            'guardianName', v_father,
            'address', v_address,
            'occupation', v_occupation,
            'registeredAt', v_now_iso,
            'updatedAt', v_now_iso
          ) || case
            when p_birth_date is not null then jsonb_build_object('birthDate', to_char(p_birth_date, 'YYYY-MM-DD'))
            else '{}'::jsonb
          end
        else item.value
      end
      order by item.ordinality
    ),
    '[]'::jsonb
  )
  into v_updated_parties
  from jsonb_array_elements(v_parties) with ordinality as item(value, ordinality);

  update public.aym_cloud_ledger_snapshots s
  set data = jsonb_set(v_snapshot, '{parties}', v_updated_parties, true),
      updated_at = now()
  where s.organization_id = p_organization_id
    and s.sync_key = p_sync_key;

  return jsonb_build_object(
    'ok', true,
    'organization_id', p_organization_id,
    'sync_key', p_sync_key,
    'party_ref', p_party_ref,
    'email', v_result_email,
    'mobile', '+91' || v_digits
  );
end;
$$;

revoke all on function public.aym_complete_party_mobile_registration(uuid, text, text, text, text, text, text, text, text, date) from public, anon, authenticated;
grant execute on function public.aym_complete_party_mobile_registration(uuid, text, text, text, text, text, text, text, text, date) to service_role;

-- Guards: one definition only, a blank address refused at the door, and the
-- reply still resolving its own e-mail (the shape 202612050001 had to fix).
do $$
declare
  body text;
  tail text;
  cnt int;
begin
  select count(*) into cnt
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'aym_complete_party_mobile_registration';

  if cnt <> 1 then
    raise exception 'expected exactly 1 overload of aym_complete_party_mobile_registration, found %', cnt;
  end if;

  select p.prosrc into body
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'aym_complete_party_mobile_registration';

  if position('if nullif(v_email, '''') is null then' in body) = 0 then
    raise exception 'the blank-address guard is missing from aym_complete_party_mobile_registration';
  end if;

  tail := substr(body, position('update public.aym_cloud_ledger_snapshots' in body));
  if position('item.value' in tail) > 0 then
    raise exception 'the reply still names the aggregate alias "item" outside the UPDATE';
  end if;
  if position('v_result_email' in tail) = 0 then
    raise exception 'the reply does not publish v_result_email';
  end if;
end $$;

commit;
