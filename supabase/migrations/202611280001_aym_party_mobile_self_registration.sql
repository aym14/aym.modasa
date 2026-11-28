-- Mobile-first Party self-registration for Parties whose mobile number was
-- added by an Admin in the cloud ledger snapshot. Callable only by service_role
-- after the Edge Function has verified Email OTP ownership.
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
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_digits text;
  v_email text;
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

  -- Serialize concurrent registration attempts for the same mobile or email.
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
    where lower(btrim(pp.email)) = v_email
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
      and lower(btrim(coalesce(p->>'email', ''))) = v_email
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

  v_now_iso := to_jsonb(now()) #>> '{}';

  select coalesce(
    jsonb_agg(
      case
        when item.value->>'id' = p_party_ref then
          item.value || jsonb_build_object(
            'name', v_name,
            'mobile', '+91' || v_digits,
            'email', v_email,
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
    'email', v_email,
    'mobile', '+91' || v_digits
  );
end;
$$;

revoke all on function public.aym_complete_party_mobile_registration(uuid, text, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.aym_complete_party_mobile_registration(uuid, text, text, text, text, text, text, text, text) to service_role;

commit;
