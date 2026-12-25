-- Admin Member list said "લોગિન નથી" (Not logged in) for a Party who had
-- already completed self-registration.
--
-- Why: the Admin badge only looked at the Admin device's local `users` store
-- (fm_users_v3). A Party's self-registration never writes there -- it creates
-- the account on the server (aym_party_password_accounts +
-- aym_party_auth_links + an active `party` row in aym_org_members) and only
-- the Party's own device gets a local `users` entry (via adoptPartyRow).
-- So the Admin saw the stale local answer and showed "Not logged in" next to
-- a member who could sign in perfectly well.
--
-- This RPC is the server-truth the Admin list was missing. It is callable
-- only by an ACTIVE ADMIN member of the very organization it is asked about,
-- and it returns only party_ref + booleans + a timestamp: no auth_user_id,
-- no phone, no email, nothing a member list does not already show.
--
-- has_login is the union of the three server rows a completed registration
-- writes:
--   * aym_party_password_accounts -- mobile + password self-registration
--   * aym_party_auth_links        -- the same flow's Auth identity link
--   * aym_org_members (party)     -- invite registration + the same flow
-- Any one of them means a registration finished; none of them is written by
-- merely adding a Party row in Settings.
--
-- Idempotent (create or replace). Safe to re-apply.

begin;

create or replace function public.aym_admin_party_login_status(
  p_organization_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  listed jsonb;
begin
  if p_organization_id is null then
    raise exception 'Organization is required.' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.aym_org_members m
    where m.organization_id = p_organization_id
      and m.auth_user_id = (select auth.uid())
      and m.role = 'admin'
      and m.is_active
  ) then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'party_ref', x.party_ref,
           'has_login', true,
           'has_password_login', x.has_password_login,
           'updated_at', x.updated_at::text
         ) order by x.party_ref), '[]'::jsonb)
    into listed
  from (
    select refs.party_ref,
           exists (
             select 1 from public.aym_party_password_accounts pa
             where pa.organization_id = p_organization_id
               and pa.party_ref = refs.party_ref
           ) as has_password_login,
           greatest(
             (select max(pa.updated_at) from public.aym_party_password_accounts pa
               where pa.organization_id = p_organization_id
                 and pa.party_ref = refs.party_ref),
             (select max(l.created_at) from public.aym_party_auth_links l
               where l.organization_id = p_organization_id
                 and l.party_ref = refs.party_ref),
             (select max(m.created_at) from public.aym_org_members m
               where m.organization_id = p_organization_id
                 and m.party_ref = refs.party_ref
                 and m.role = 'party')
           ) as updated_at
    from (
      select pa.party_ref from public.aym_party_password_accounts pa
       where pa.organization_id = p_organization_id
      union
      select l.party_ref from public.aym_party_auth_links l
       where l.organization_id = p_organization_id
      union
      select m.party_ref from public.aym_org_members m
       where m.organization_id = p_organization_id
         and m.role = 'party'
         and m.is_active
    ) refs
    where nullif(btrim(refs.party_ref), '') is not null
  ) x;

  return listed;
end;
$$;

revoke all on function public.aym_admin_party_login_status(uuid) from public, anon;
grant execute on function public.aym_admin_party_login_status(uuid) to authenticated;

commit;
