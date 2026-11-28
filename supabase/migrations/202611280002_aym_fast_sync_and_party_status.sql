-- Fast lightweight sync-state RPCs for Admin <-> Party real-time feel, plus
-- Party own-submission SELECT policies so Parties see live status/notes on
-- their submitted forms & requests and include them in latest Party backups.
begin;

grant select on table public.aym_party_forms to authenticated;
grant select on table public.aym_party_requests to authenticated;

drop policy if exists aym_party_forms_party_read on public.aym_party_forms;
create policy aym_party_forms_party_read on public.aym_party_forms
for select to authenticated using (
  (
    submitted_by = (select auth.uid())
    or lower(btrim(party_email)) = (select public.aym_verified_email())
  )
  and exists (
    select 1 from public.aym_org_members m
    where m.organization_id = aym_party_forms.organization_id
      and m.auth_user_id = (select auth.uid())
      and m.role = 'party'
      and m.party_ref = aym_party_forms.party_ref
      and m.is_active
  )
);

drop policy if exists aym_party_requests_party_read on public.aym_party_requests;
create policy aym_party_requests_party_read on public.aym_party_requests
for select to authenticated using (
  (
    submitted_by = (select auth.uid())
    or lower(btrim(party_email)) = (select public.aym_verified_email())
  )
  and exists (
    select 1 from public.aym_org_members m
    where m.organization_id = aym_party_requests.organization_id
      and m.auth_user_id = (select auth.uid())
      and m.role = 'party'
      and m.party_ref = aym_party_requests.party_ref
      and m.is_active
  )
);

create index if not exists aym_party_forms_org_party_updated_idx
  on public.aym_party_forms (organization_id, party_ref, updated_at desc);

create index if not exists aym_party_requests_org_party_updated_idx
  on public.aym_party_requests (organization_id, party_ref, updated_at desc);

create or replace function public.aym_my_party_sync_state()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'portal_updated_at', (select max(pp.updated_at) from public.aym_party_portal pp),
    'forms_updated_at', (select max(f.updated_at) from public.aym_party_forms f),
    'forms_count', (select count(*) from public.aym_party_forms f),
    'requests_updated_at', (select max(r.updated_at) from public.aym_party_requests r),
    'requests_count', (select count(*) from public.aym_party_requests r)
  );
$$;

revoke all on function public.aym_my_party_sync_state() from public, anon;
grant execute on function public.aym_my_party_sync_state() to authenticated;

create or replace function public.aym_admin_sync_state(
  p_organization_id uuid,
  p_sync_key text default 'main'
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'snapshot_updated_at', (
      select s.updated_at
      from public.aym_cloud_ledger_snapshots s
      where s.organization_id = p_organization_id
        and s.sync_key = coalesce(nullif(btrim(p_sync_key), ''), 'main')
      limit 1
    ),
    'pending_forms', (
      select count(*)
      from public.aym_party_forms f
      where f.organization_id = p_organization_id
        and f.status in ('pending', 'reviewing')
    ),
    'new_requests', (
      select count(*)
      from public.aym_party_requests r
      where r.organization_id = p_organization_id
        and r.status in ('new', 'reviewing')
    ),
    'latest_inbox_at', greatest(
      (select max(f.updated_at) from public.aym_party_forms f where f.organization_id = p_organization_id),
      (select max(r.updated_at) from public.aym_party_requests r where r.organization_id = p_organization_id)
    )
  );
$$;

revoke all on function public.aym_admin_sync_state(uuid, text) from public, anon;
grant execute on function public.aym_admin_sync_state(uuid, text) to authenticated;

commit;
