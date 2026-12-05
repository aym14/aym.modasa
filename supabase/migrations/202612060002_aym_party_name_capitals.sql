-- A Party's English name is kept in capitals.
--
-- The ledger is read at a glance and searched by name: "Ramesh Patel", "RAMESH
-- PATEL" and "ramesh patel" are one person written three times, and the third
-- spelling is how a duplicate is born. So an English name is stored in capitals.
--
-- The rule is deliberately narrow, and it lives in one place:
--
--   public.aym_party_name_capital(text)
--     · pure ASCII with at least one Latin letter  -> UPPER
--     · Gujarati (no case at all)                  -> unchanged
--     · a mix of the two                           -> unchanged, because only
--                                                     the person who wrote it
--                                                     knows which half is the name
--
-- Three things use it: the two functions that write a Party's name, and a
-- one-time repair of the rows written before the rule existed. The repair does
-- not touch `updated_at`, so it can never win a sync race against a device that
-- is holding newer edits; the snapshot trigger still rebuilds the Party's
-- projection, so a Party sees the capital name immediately.
--
-- The client applies the same rule as the name is typed, and repairs an older
-- local ledger on load, so a device that has not synced yet behaves the same.

begin;

create or replace function public.aym_party_name_capital(p_name text)
 returns text
 language sql
 immutable
 set search_path = ''
as $$
  select case
    when btrim(coalesce(p_name,'')) ~ '^[[:ascii:]]+$'
     and btrim(coalesce(p_name,'')) ~ '[A-Za-z]'
      then upper(btrim(p_name))
    else btrim(coalesce(p_name,''))
  end
$$;
revoke all on function public.aym_party_name_capital(text) from public, anon;
grant execute on function public.aym_party_name_capital(text) to authenticated;

/* ---- the rows written before the rule ---------------------------------- */

update public.aym_cloud_ledger_snapshots s
  set data = jsonb_set(s.data,'{parties}',(
      select jsonb_agg(
               case when p->>'name' is not null
                     and public.aym_party_name_capital(p->>'name') <> (p->>'name')
                    then jsonb_set(p,'{name}', to_jsonb(public.aym_party_name_capital(p->>'name')))
                    else p end
               order by t.o)
        from jsonb_array_elements(s.data->'parties') with ordinality as t(p,o)
    ), true)
 where jsonb_typeof(s.data->'parties') = 'array'
   and exists (
     select 1 from jsonb_array_elements(s.data->'parties') p
      where p->>'name' is not null
        and public.aym_party_name_capital(p->>'name') <> (p->>'name')
   );

update public.aym_party_forms
   set party_name = public.aym_party_name_capital(party_name)
 where party_name is not null
   and party_name <> public.aym_party_name_capital(party_name);

/* ---- registration: the ledger row is written in capitals --------------- */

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
    'id',party_ref,'name',public.aym_party_name_capital(p_name),'mobile','+91'||digits,
    'email',verified_email,'fatherName',btrim(p_father_name),
    'guardianName',btrim(p_father_name),'address',btrim(p_address),
    'occupation',btrim(coalesce(p_occupation,'')),'registeredAt',now()
  );
  if p_birth_date is not null then
    party_data := party_data || jsonb_build_object('birthDate', to_char(p_birth_date,'YYYY-MM-DD'));
  end if;
  ledger := jsonb_set(ledger,'{parties}',parties||jsonb_build_array(party_data),true);
  update public.aym_cloud_ledger_snapshots s
    set data=ledger,updated_at=now(),updated_by=(select auth.uid())
    where s.organization_id=invite.organization_id and s.sync_key=invite.sync_key;
  update public.aym_party_registration_invites set use_count=use_count+1 where id=invite.id;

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

/* ---- a Party editing his own profile ----------------------------------- */

create or replace function public.aym_update_my_party_profile(
  p_organization_id uuid,
  p_sync_key text,
  p_party_ref text,
  p_name text,
  p_father_name text,
  p_address text,
  p_occupation text
)
 returns jsonb
 language plpgsql
 security definer
 set search_path = ''
as $$
declare verified_email text; snapshot_data jsonb; updated_parties jsonb; found_party boolean:=false;
begin
 verified_email:=public.aym_verified_email();
  if auth.uid() is null or verified_email is null then raise exception 'Verified email sign-in required.' using errcode='42501'; end if;
   if length(btrim(coalesce(p_name,''))) not between 1 and 160 or length(btrim(coalesce(p_father_name,'')))>160 or length(btrim(coalesce(p_address,'')))>300 or length(btrim(coalesce(p_occupation,'')))>120 then raise exception 'Profile details are invalid.' using errcode='22023'; end if;
    if not exists(select 1 from public.aym_party_portal pp join public.aym_org_members m on m.organization_id=pp.organization_id and m.auth_user_id=(select auth.uid()) and m.role='party' and m.party_ref=pp.party_ref and m.is_active where pp.organization_id=p_organization_id and pp.sync_key=p_sync_key and pp.party_ref=p_party_ref and pp.email=verified_email) then raise exception 'Party account is not linked to this ledger.' using errcode='42501'; end if;
     select s.data into snapshot_data from public.aym_cloud_ledger_snapshots s where s.organization_id=p_organization_id and s.sync_key=p_sync_key for update;
      if not found then raise exception 'Ledger not found.' using errcode='22023'; end if;
       select coalesce(jsonb_agg(case when item.value->>'id'=p_party_ref then item.value||jsonb_build_object('name',left(public.aym_party_name_capital(p_name),160),'fatherName',left(btrim(coalesce(p_father_name,'')),160),'guardianName',left(btrim(coalesce(p_father_name,'')),160),'address',left(btrim(coalesce(p_address,'')),300),'occupation',left(btrim(coalesce(p_occupation,'')),120)) else item.value end order by item.ordinality),'[]'::jsonb) into updated_parties from jsonb_array_elements(coalesce(snapshot_data->'parties','[]'::jsonb)) with ordinality as item(value,ordinality);
        select exists(select 1 from jsonb_array_elements(coalesce(snapshot_data->'parties','[]'::jsonb)) p where p->>'id'=p_party_ref) into found_party;
         if not found_party then raise exception 'Party profile not found.' using errcode='22023'; end if;
          update public.aym_cloud_ledger_snapshots s set data=jsonb_set(snapshot_data,'{parties}',updated_parties,true),updated_at=now(),updated_by=(select auth.uid()) where s.organization_id=p_organization_id and s.sync_key=p_sync_key;
           return jsonb_build_object('ok',true);
           end;
$$;
revoke all on function public.aym_update_my_party_profile(uuid,text,text,text,text,text,text) from public, anon;
grant execute on function public.aym_update_my_party_profile(uuid,text,text,text,text,text,text) to authenticated;

commit;
