-- Restore the active-membership half of the Party write authorization.
--
-- History of a regression:
--   202611120001  aym_submit_party_request  = verified email + active `party`
--                                              membership + matching party_ref
--   202611120002  dropped the membership test on purpose (portal sign-in by
--                 email alone)
--   202611280004  clamped party_name and kept the relaxed test: the only guard
--                 is now "the projection row exists for this email"
--
-- That left two sibling SECURITY DEFINER functions in one file disagreeing
-- about what "authorized" means: aym_submit_party_request trusted an email
-- string, while aym_update_my_party_profile (same file, ~line 77) still joins
-- aym_org_members on role = 'party' and is_active. A revoked Party kept the
-- ability to file requests; the profile save it cannot make.
--
-- This migration makes the write path agree with the read policy
-- (aym_party_own_projection) and with the sibling function: verified email AND
-- the projection row AND an active `party` membership for that party_ref.
--
-- Signature, SECURITY DEFINER, empty search_path and grants are unchanged, so
-- privileges carry over from the replace. No table, column or policy changes.

begin;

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
  if verified_email is null then
    raise exception 'Verified email sign-in required.' using errcode = '42501';
  end if;

  if length(btrim(coalesce(p_subject,''))) not between 2 and 120 then
    raise exception 'Subject must be 2 to 120 characters.' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_message,''))) not between 2 and 4000 then
    raise exception 'Message must be 2 to 4000 characters.' using errcode = '22023';
  end if;

  -- The projection row is the label an Admin inbox reads; the display name is
  -- clamped because aym_party_requests.party_name carries a 1-160 CHECK and an
  -- Admin may legitimately type a longer Party name in the ledger.
  select coalesce(nullif(btrim(pp.data -> 'parties' -> 0 ->> 'name'), ''),
                  nullif(btrim(coalesce(p_party_ref, '')), ''),
                  'Party')
    into party_name
    from public.aym_party_portal pp
   where pp.organization_id = p_organization_id
     and pp.sync_key = p_sync_key
     and pp.party_ref = p_party_ref
     and pp.email = verified_email;

  -- Authorization is not "a name came back": it is a projection row for this
  -- verified email AND a live `party` membership for the same party_ref. A
  -- Party the Admin deactivated keeps readable history but files nothing new.
  if party_name is null or not exists (
    select 1 from public.aym_org_members m
     where m.organization_id = p_organization_id
       and m.auth_user_id = (select auth.uid())
       and m.role = 'party'
       and m.party_ref = p_party_ref
       and m.is_active
  ) then
    raise exception 'Party account is not linked to this ledger.' using errcode = '42501';
  end if;

  party_name := left(party_name, 160);

  insert into public.aym_party_requests(
    organization_id, sync_key, party_ref, submitted_by, party_name, party_email, subject, message
  ) values (
    p_organization_id, p_sync_key, p_party_ref, (select auth.uid()),
    party_name, verified_email, btrim(p_subject), btrim(p_message)
  ) returning id into request_id;

  return request_id;
end;
$$;

revoke all on function public.aym_submit_party_request(uuid, text, text, text, text) from public, anon;
grant execute on function public.aym_submit_party_request(uuid, text, text, text, text) to authenticated;

commit;
