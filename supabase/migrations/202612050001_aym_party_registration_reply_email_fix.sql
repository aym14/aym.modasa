-- Step 3 of Party self-registration answered HTTP 500 on EVERY attempt:
-- the save function's reply referenced a column that no longer exists there.
--
-- WHY
--   202612010002 section 4 stopped a blank e-mail from overwriting an address
--   an Admin had already typed into the ledger. It rewrote one JSON pair inside
--   the UPDATE of aym_complete_party_mobile_registration:
--     'email', case when v_email = '' then coalesce(item.value->>'email','') else v_email end,
--   That is correct inside the UPDATE, where `item` is the alias of the
--   jsonb_array_elements(...) WITH ORDINALITY ... AS item(value, ordinality).
--   The same anchor, however, also matched the `return jsonb_build_object(...)`
--   at the end of the function, where no FROM clause is in scope. PostgreSQL
--   accepts the definition (the expression is only resolved when that RETURN is
--   executed) and then fails on every single call:
--       42P01  missing FROM-clause entry for table "item"
--   The whole call is rolled back: the ledger keeps the old Party object, no
--   aym_party_password_accounts row is written and no Auth identity is created.
--   party-mobile-registration maps the failure to registration_save_failed and
--   the Party is told "રજિસ્ટ્રેશન પૂર્ણ કરવામાં ભૂલ (500) આવી." — after the
--   e-mail OTP has already been accepted, so the attempt is burnt and the
--   Party has to start over.
--
-- WHAT THIS CHANGES
--   The reply's e-mail is resolved once, into v_result_email: the submitted
--   address when one was given, otherwise the address the Party object already
--   carries. Everything else — the e-mail guard, the length guards, the two
--   advisory locks, party_already_registered / party_email_taken /
--   party_mobile_not_found, the blank-address handling, the ledger write and
--   the grants — is the shipped function unchanged.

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
  p_occupation text default ''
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

  -- An empty address is "no address"; a real one must look like one and the
  -- opaque portal key is never a Party's address.
  if (nullif(v_email, '') is not null and v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
     or (v_email <> '' and v_email like '%@login.aym.invalid') then
    raise exception 'invalid_email' using errcode = '22023';
  end if;

  if length(v_name) not between 3 and 160
     or length(v_father) not between 2 and 160
     or length(v_address) not between 2 and 300
     or length(v_occupation) > 120 then
    raise exception 'invalid_registration_fields' using errcode = '22023';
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

  -- The address this call ends up publishing: the one just submitted, or the
  -- one the Party object already carries when none was submitted. Resolved
  -- here, where the target Party is in hand, so the reply below never has to
  -- reach back into an aggregate alias that only exists inside the UPDATE.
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
          )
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

revoke all on function public.aym_complete_party_mobile_registration(uuid, text, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.aym_complete_party_mobile_registration(uuid, text, text, text, text, text, text, text, text) to service_role;

-- Guard against the exact shape that broke this function: nothing after the
-- ledger write may name the aggregate alias, because only the UPDATE has one.
do $$
declare
  body text;
  tail text;
begin
  select p.prosrc into body
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'aym_complete_party_mobile_registration';

  if body is null then
    raise exception 'aym_complete_party_mobile_registration is missing';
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
