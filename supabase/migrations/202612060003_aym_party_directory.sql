-- The guarantor picker on a Party's phone needs names, and nothing else.
--
-- A Party's device holds a projection of its own record only (aym_party_portal),
-- so the datalist that the Admin fills from `parties` was empty on a Party's
-- phone: every guarantor had to be typed in full, and the mobile and the
-- address with it. This function gives a signed-in Party exactly three fields
-- of every party in the ledger they belong to — name, mobile, address — and
-- refuses everything else: no email, no occupation, no ledger, no amounts.
--
-- Run once. Idempotent (create or replace), safe to re-apply.
begin;

create or replace function public.aym_party_directory(
  p_organization_id uuid,
  p_sync_key text
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  verified_email text;
  linked boolean;
  listed jsonb;
begin
  verified_email := public.aym_verified_email();
  if verified_email is null then
    raise exception 'Verified email sign-in required.' using errcode = '42501';
  end if;
  if p_organization_id is null or nullif(btrim(coalesce(p_sync_key, '')), '') is null then
    raise exception 'Invalid ledger.' using errcode = '22023';
  end if;

  /* The caller must be an active Party of this very ledger, and still the party
     whose verified email the portal projection was written for. */
  select exists (
    select 1
    from public.aym_party_portal pp
    join public.aym_org_members m
      on m.organization_id = pp.organization_id
     and m.party_ref = pp.party_ref
     and m.auth_user_id = (select auth.uid())
     and m.role = 'party'
     and m.is_active
    where pp.organization_id = p_organization_id
      and pp.sync_key = p_sync_key
      and pp.email = verified_email
  ) into linked;

  if not coalesce(linked, false) then
    raise exception 'Party account is not linked to this ledger.' using errcode = '42501';
  end if;

  /* Three fields, live parties only, in the order a picker wants them. The
     snapshot is read directly — no portal row, no ledger, no money. */
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', btrim(coalesce(p ->> 'name', '')),
           'mobile', btrim(coalesce(p ->> 'mobile', '')),
           'address', btrim(coalesce(p ->> 'address', ''))
         ) order by lower(btrim(coalesce(p ->> 'name', '')))), '[]'::jsonb)
    into listed
  from (
    select p
    from public.aym_cloud_ledger_snapshots s
    cross join lateral jsonb_array_elements(public.aym_arr(s.data, 'parties')) p
    where s.organization_id = p_organization_id
      and s.sync_key = p_sync_key
      and nullif(btrim(coalesce(p ->> 'name', '')), '') is not null
      and coalesce(nullif(btrim(coalesce(p ->> 'deletedAt', '')), ''), '0') = '0'
      and lower(coalesce(p ->> 'deleted', 'false')) not in ('true', '1', 'yes')
    order by lower(btrim(coalesce(p ->> 'name', '')))
    limit 500
  ) live;

  return listed;
end;
$$;

revoke all on function public.aym_party_directory(uuid, text) from public, anon;
grant execute on function public.aym_party_directory(uuid, text) to authenticated;

commit;
