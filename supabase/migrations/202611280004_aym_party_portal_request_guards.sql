-- Party-side guards on the two RPCs a Cloud Party calls for itself.
--
-- (1) aym_submit_party_request copied parties[].name straight into
--     aym_party_requests.party_name, which carries a 1-160 CHECK. A ledger whose
--     party name is longer than 160 characters (an Admin is allowed to type one)
--     made EVERY request from that Party die with 23514 - and PostgREST only
--     shows the constraint text, so the Party saw an unreadable failure.
--     The name is now clamped, and the authorization test is the projection row
--     itself rather than "the name happened to be non-null".
--
-- (2) aym_update_my_party_profile demanded 3-160 characters for the name while
--     the ledger accepts 1-160, so a Party whose Admin-set name is one or two
--     characters could never save its own profile (father name, address, ...).
--
-- No table, column, policy or grant changes; both functions keep their existing
-- signature, SECURITY DEFINER and empty search_path, so their privileges carry
-- over from the replace.

create or replace function public.aym_submit_party_request(
  p_organization_id uuid,
  p_sync_key text,
  p_party_ref text,
  p_subject text,
  p_message text
)
 returns uuid
 language plpgsql
 security definer
 set search_path = ''
as $$
declare verified_email text; party_name text; request_id uuid;
begin
  verified_email := public.aym_verified_email();
  if verified_email is null then raise exception 'Verified email sign-in required.' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_subject,''))) not between 2 and 120 then raise exception 'Subject must be 2 to 120 characters.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_message,''))) not between 2 and 4000 then raise exception 'Message must be 2 to 4000 characters.' using errcode = '22023'; end if;
  -- The projection row (organization + sync key + party ref + verified email) is
  -- the authorization; the display name is only the label the Admin inbox reads.
  select coalesce(nullif(btrim(pp.data -> 'parties' -> 0 ->> 'name'), ''),
                  nullif(btrim(coalesce(p_party_ref, '')), ''), 'Party')
    into party_name
    from public.aym_party_portal pp
   where pp.organization_id=p_organization_id
     and pp.sync_key=p_sync_key
     and pp.party_ref=p_party_ref
     and pp.email=verified_email;
  if party_name is null then raise exception 'Party account is not linked to this ledger.' using errcode = '42501'; end if;
  party_name := left(party_name, 160);
  insert into public.aym_party_requests(organization_id,sync_key,party_ref,submitted_by,party_name,party_email,subject,message)
    values(p_organization_id,p_sync_key,p_party_ref,(select auth.uid()),party_name,verified_email,btrim(p_subject),btrim(p_message))
    returning id into request_id;
  return request_id;
end;
$$;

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
   -- 1-160, not 3-160: the Admin ledger happily stores a short member name, so a
   -- Party must never be locked out of saving the rest of its own profile.
   if length(btrim(coalesce(p_name,''))) not between 1 and 160 or length(btrim(coalesce(p_father_name,'')))>160 or length(btrim(coalesce(p_address,'')))>300 or length(btrim(coalesce(p_occupation,'')))>120 then raise exception 'Profile details are invalid.' using errcode='22023'; end if;
    if not exists(select 1 from public.aym_party_portal pp join public.aym_org_members m on m.organization_id=pp.organization_id and m.auth_user_id=(select auth.uid()) and m.role='party' and m.party_ref=pp.party_ref and m.is_active where pp.organization_id=p_organization_id and pp.sync_key=p_sync_key and pp.party_ref=p_party_ref and pp.email=verified_email) then raise exception 'Party account is not linked to this ledger.' using errcode='42501'; end if;
     select s.data into snapshot_data from public.aym_cloud_ledger_snapshots s where s.organization_id=p_organization_id and s.sync_key=p_sync_key for update;
      if not found then raise exception 'Ledger not found.' using errcode='22023'; end if;
       select coalesce(jsonb_agg(case when item.value->>'id'=p_party_ref then item.value||jsonb_build_object('name',left(btrim(p_name),160),'fatherName',left(btrim(coalesce(p_father_name,'')),160),'guardianName',left(btrim(coalesce(p_father_name,'')),160),'address',left(btrim(coalesce(p_address,'')),300),'occupation',left(btrim(coalesce(p_occupation,'')),120)) else item.value end order by item.ordinality),'[]'::jsonb) into updated_parties from jsonb_array_elements(coalesce(snapshot_data->'parties','[]'::jsonb)) with ordinality as item(value,ordinality);
        select exists(select 1 from jsonb_array_elements(coalesce(snapshot_data->'parties','[]'::jsonb)) p where p->>'id'=p_party_ref) into found_party;
         if not found_party then raise exception 'Party profile not found.' using errcode='22023'; end if;
          update public.aym_cloud_ledger_snapshots s set data=jsonb_set(snapshot_data,'{parties}',updated_parties,true),updated_at=now(),updated_by=(select auth.uid()) where s.organization_id=p_organization_id and s.sync_key=p_sync_key;
           return jsonb_build_object('ok',true);
           end;
$$;
