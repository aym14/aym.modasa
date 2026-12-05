-- The Party registration form now asks for a birth date.
--
-- A Party is identified in this ledger by name, mobile, father's name and
-- address - and now by the date he was born, which is the one field that does
-- not change and does not clash. It rides on the ledger's own party object as
-- `birthDate` (YYYY-MM-DD), so the snapshot projection puts it in front of the
-- Admin exactly like every other party field, and nothing else has to be
-- taught about it.
--
-- The function is replaced rather than overloaded: a second signature with a
-- defaulted argument would make every six-argument call ambiguous. Old cached
-- pages that still send six arguments keep working, because the birth date is
-- the last argument and carries a default - the column is simply left null
-- until that party fills it in.
--
-- Validation is deliberately narrow and speaks in plain terms: a date in the
-- future, or one before 1900, is a typo and is refused rather than stored.

begin;

drop function if exists public.aym_register_party_by_invite(text,text,text,text,text,text);

create or replace function public.aym_register_party_by_invite(
  p_token_hash text,
  p_name text,
  p_mobile text,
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
  verified_email text;
  invite public.aym_party_registration_invites%rowtype;
  ledger jsonb;
  parties jsonb;
  party_ref text;
  digits text;
  party_data jsonb;
begin
  verified_email := public.aym_verified_email();
  if auth.uid() is null or verified_email is null then
    raise exception 'Verified email sign-in required.' using errcode='42501';
  end if;
  if coalesce(p_token_hash,'') !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid registration invite.' using errcode='22023';
  end if;
  if length(btrim(coalesce(p_name,''))) not between 3 and 160
     or length(btrim(coalesce(p_father_name,''))) not between 2 and 160
     or length(btrim(coalesce(p_address,''))) not between 2 and 300
     or length(btrim(coalesce(p_occupation,''))) > 120 then
    raise exception 'Party details are incomplete or invalid.' using errcode='22023';
  end if;
  if p_birth_date is not null
     and (p_birth_date > current_date or p_birth_date < date '1900-01-01') then
    raise exception 'Enter a valid birth date.' using errcode='22023';
  end if;
  digits := regexp_replace(coalesce(p_mobile,''), '\D', '', 'g');
  if length(digits)=12 and left(digits,2)='91' then digits := right(digits,10); end if;
  if length(digits)=11 and left(digits,1)='0' then digits := right(digits,10); end if;
  if length(digits) <> 10 then raise exception 'Enter a valid 10 digit mobile.' using errcode='22023'; end if;

  select * into invite from public.aym_party_registration_invites i
    where i.token_hash=p_token_hash and i.revoked_at is null and i.expires_at>now()
      and i.use_count<1 for update;
  if not found then raise exception 'Invite is invalid or expired.' using errcode='42501'; end if;
  -- Serialize registrations sharing either identity across different ledger invites.
  perform pg_advisory_xact_lock(hashtextextended('email:'||verified_email,0));
  perform pg_advisory_xact_lock(hashtextextended('mobile:'||digits,0));
  select s.data into ledger from public.aym_cloud_ledger_snapshots s
    where s.organization_id=invite.organization_id and s.sync_key=invite.sync_key for update;
  if not found then raise exception 'Ledger not found.' using errcode='22023'; end if;
  if exists (
    select 1 from public.aym_party_portal pp
    where lower(btrim(pp.email))=verified_email
       or exists (
         select 1 from jsonb_array_elements(coalesce(pp.data->'parties','[]'::jsonb)) p
         where right(regexp_replace(coalesce(p->>'mobile',''), '\D', '', 'g'),10)=digits
       )
  ) then raise exception 'Party mobile or email already exists in a ledger.' using errcode='23505'; end if;
  parties := case when jsonb_typeof(ledger->'parties')='array' then ledger->'parties' else '[]'::jsonb end;
  if exists (
    select 1 from jsonb_array_elements(parties) p
    where right(regexp_replace(coalesce(p->>'mobile',''), '\D', '', 'g'),10)=digits
       or lower(btrim(coalesce(p->>'email',''))) = verified_email
  ) then raise exception 'Party mobile or email already exists in this ledger.' using errcode='23505'; end if;

  party_ref := gen_random_uuid()::text;
  party_data := jsonb_build_object(
    'id',party_ref,'name',btrim(p_name),'mobile','+91'||digits,
    'email',verified_email,'fatherName',btrim(p_father_name),
    'guardianName',btrim(p_father_name),'address',btrim(p_address),
    'occupation',btrim(coalesce(p_occupation,'')),'registeredAt',now()
  );
  -- The birth date is written only when it was actually given, so an old page
  -- that never asked for it leaves the field absent instead of empty.
  if p_birth_date is not null then
    party_data := party_data || jsonb_build_object('birthDate', to_char(p_birth_date,'YYYY-MM-DD'));
  end if;
  ledger := jsonb_set(ledger,'{parties}',parties||jsonb_build_array(party_data),true);
  update public.aym_cloud_ledger_snapshots s
    set data=ledger,updated_at=now(),updated_by=(select auth.uid())
    where s.organization_id=invite.organization_id and s.sync_key=invite.sync_key;
  update public.aym_party_registration_invites set use_count=use_count+1 where id=invite.id;

  -- The membership the write functions require, written in the same transaction
  -- as the ledger row. An existing Admin row for this auth user is never turned
  -- into a Party row.
  insert into public.aym_org_members as m (organization_id, auth_user_id, role, party_ref, is_active)
  values (invite.organization_id, (select auth.uid()), 'party', party_ref, true)
  on conflict (organization_id, auth_user_id) do update
    set role = 'party', party_ref = excluded.party_ref, is_active = true
    where m.role = 'party';

  return jsonb_build_object('ok',true,'party_ref',party_ref,'organization_id',invite.organization_id,'sync_key',invite.sync_key);
end;
$$;
revoke all on function public.aym_register_party_by_invite(text,text,text,text,text,text,date) from public, anon;
grant execute on function public.aym_register_party_by_invite(text,text,text,text,text,text,date) to authenticated;

commit;
