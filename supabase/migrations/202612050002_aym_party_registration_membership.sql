-- A newly invited Party could read, but could not write.
--
-- aym_register_party_by_invite() built the ledger row, and the snapshot trigger
--   aym_rebuild_party_portal() projected it, so the Party's dashboard appeared.
-- But every write function in this project - aym_submit_party_request(),
--   aym_submit_party_form(), aym_update_my_party_profile() - demands an ACTIVE
--   `party` row in aym_org_members for that party_ref, and no function, trigger
--   or policy ever inserted one. A freshly registered Party therefore saw the
--   books and was refused every message, request, loan application and profile
--   save with "Party account is not linked to this ledger."
--
-- Two things are fixed here, nothing else:
--   1. registration now writes that membership row itself (idempotent, and it
--      never demotes an existing Admin row for the same auth user);
--   2. every Party that already registered before this migration gets the row it
--      was missing, matched on the portal row's email and a confirmed auth user.
--
-- No table, column, policy, grant or signature changes, so the privilege set of
-- the replaced function carries over. The read path is untouched: a Party's
-- projection is still chosen by row level security alone.

begin;

create or replace function public.aym_register_party_by_invite(
  p_token_hash text,
  p_name text,
  p_mobile text,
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
  ledger := jsonb_set(ledger,'{parties}',parties||jsonb_build_array(party_data),true);
  update public.aym_cloud_ledger_snapshots s
    set data=ledger,updated_at=now(),updated_by=(select auth.uid())
    where s.organization_id=invite.organization_id and s.sync_key=invite.sync_key;
  update public.aym_party_registration_invites set use_count=use_count+1 where id=invite.id;

  -- THE FIX: the membership the write functions already require, written in the
  -- same transaction as the ledger row. An existing Admin row for this auth user
  -- is never turned into a Party row.
  insert into public.aym_org_members as m (organization_id, auth_user_id, role, party_ref, is_active)
  values (invite.organization_id, (select auth.uid()), 'party', party_ref, true)
  on conflict (organization_id, auth_user_id) do update
    set role = 'party', party_ref = excluded.party_ref, is_active = true
    where m.role = 'party';

  return jsonb_build_object('ok',true,'party_ref',party_ref,'organization_id',invite.organization_id,'sync_key',invite.sync_key);
end;
$$;
revoke all on function public.aym_register_party_by_invite(text,text,text,text,text,text) from public, anon;
grant execute on function public.aym_register_party_by_invite(text,text,text,text,text,text) to authenticated;

-- Parties that registered before this migration: give them the row they were
-- missing. Matched on the projection's email and a confirmed auth user; an
-- existing Admin row for that auth user is left exactly as it is.
insert into public.aym_org_members as m (organization_id, auth_user_id, role, party_ref, is_active)
select pp.organization_id, u.id, 'party', pp.party_ref, true
  from public.aym_party_portal pp
  join auth.users u on lower(btrim(u.email)) = lower(btrim(pp.email))
 where u.email_confirmed_at is not null
   and nullif(btrim(pp.party_ref),'') is not null
on conflict (organization_id, auth_user_id) do update
  set role = 'party', party_ref = excluded.party_ref, is_active = true
  where m.role = 'party';

commit;
