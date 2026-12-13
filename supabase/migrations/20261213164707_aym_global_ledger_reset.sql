-- Organization-wide ledger reset with an epoch fence.
-- Admin accounts, organization membership and client-side settings are deliberately retained.
begin;

create table if not exists public.aym_ledger_reset_epochs (
  organization_id uuid primary key references public.aym_organizations(id) on delete cascade,
  reset_epoch uuid not null,
  reset_at timestamptz not null,
  reset_by uuid references auth.users(id) on delete set null,
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object')
);

alter table public.aym_ledger_reset_epochs enable row level security;
revoke all on public.aym_ledger_reset_epochs from public, anon, authenticated;
grant select on public.aym_ledger_reset_epochs to authenticated;
drop policy if exists aym_ledger_reset_epochs_admin_read on public.aym_ledger_reset_epochs;
create policy aym_ledger_reset_epochs_admin_read on public.aym_ledger_reset_epochs
  for select to authenticated using (
    exists (
      select 1 from public.aym_org_members m
      where m.organization_id = aym_ledger_reset_epochs.organization_id
        and m.auth_user_id = (select auth.uid())
        and m.role = 'admin'
        and m.is_active = true
    )
  );

-- Party devices may learn only the opaque reset epoch so that an already-open
-- portal can erase its local read-only projection after the Party membership is
-- removed. No settings or ledger data are returned by this function.
create or replace function public.aym_read_ledger_reset_epoch(p_organization_id uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select e.reset_epoch from public.aym_ledger_reset_epochs e
  where e.organization_id = p_organization_id and (select auth.uid()) is not null
$$;
revoke all on function public.aym_read_ledger_reset_epoch(uuid) from public, anon;
grant execute on function public.aym_read_ledger_reset_epoch(uuid) to authenticated;

-- A legacy/offline client must not recreate the pre-reset snapshot after the
-- reset has completed. New clients attach the current epoch to each snapshot.
create or replace function public.aym_guard_snapshot_reset_epoch()
returns trigger language plpgsql security definer set search_path = '' as $$
declare current_epoch uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(NEW.organization_id::text, 0));
  select e.reset_epoch into current_epoch
    from public.aym_ledger_reset_epochs e
    where e.organization_id = NEW.organization_id;
  if current_epoch is not null and coalesce(NEW.data->'_meta'->>'globalResetEpoch', '') <> current_epoch::text then
    raise exception 'This device has pre-reset ledger data. Refresh or reconnect so it can receive the reset before syncing.'
      using errcode = '40001';
  end if;
  return NEW;
end;
$$;
revoke all on function public.aym_guard_snapshot_reset_epoch() from public, anon, authenticated;
drop trigger if exists aym_guard_snapshot_reset_epoch on public.aym_cloud_ledger_snapshots;
create trigger aym_guard_snapshot_reset_epoch
  before insert or update of data on public.aym_cloud_ledger_snapshots
  for each row execute function public.aym_guard_snapshot_reset_epoch();

-- The only destructive entry point. The authenticated caller must still be an
-- active Admin of the exact organization supplied. One transaction clears every
-- sync-key snapshot and its organization-scoped Party data while preserving the
-- organization, Admin memberships, Supabase Auth identities and settings.
create or replace function public.aym_global_ledger_reset(p_organization_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  new_epoch uuid := gen_random_uuid();
  now_at timestamptz := clock_timestamp();
  snapshot_count integer := 0;
  request_count integer := 0;
  form_count integer := 0;
  party_member_count integer := 0;
  invite_count integer := 0;
  preserved_settings jsonb := '{}'::jsonb;
begin
  if actor is null or p_organization_id is null or not exists (
    select 1 from public.aym_org_members m
    where m.organization_id = p_organization_id
      and m.auth_user_id = actor
      and m.role = 'admin'
      and m.is_active = true
  ) then
    raise exception 'Active organization Admin access is required.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text, 0));

  select jsonb_strip_nulls(jsonb_build_object(
    'logoSettings', s.data->'logoSettings',
    'reportColSettings', s.data->'reportColSettings',
    'entryViewDefault', s.data->'entryViewDefault',
    'memberFeeConfig', s.data->'memberFeeConfig',
    'loanPlans', s.data->'loanPlans',
    'loanTerms', s.data->'loanTerms',
    'guarantorTerms', s.data->'guarantorTerms'
  )) into preserved_settings
  from public.aym_cloud_ledger_snapshots s
  where s.organization_id = p_organization_id
  order by s.updated_at desc
  limit 1;
  preserved_settings := coalesce(preserved_settings, '{}'::jsonb);

  delete from public.aym_party_requests where organization_id = p_organization_id;
  get diagnostics request_count = row_count;
  delete from public.aym_party_forms where organization_id = p_organization_id;
  get diagnostics form_count = row_count;
  delete from public.aym_party_form_counters where organization_id = p_organization_id;
  delete from public.aym_party_registration_invites where organization_id = p_organization_id;
  get diagnostics invite_count = row_count;
  delete from public.aym_party_password_accounts where organization_id = p_organization_id;
  delete from public.aym_party_auth_links where organization_id = p_organization_id;
  delete from public.aym_org_members
    where organization_id = p_organization_id and role = 'party';
  get diagnostics party_member_count = row_count;
  delete from public.aym_sync_beat where organization_id = p_organization_id;
  delete from public.aym_cloud_ledger_snapshots where organization_id = p_organization_id;
  get diagnostics snapshot_count = row_count;

  insert into public.aym_ledger_reset_epochs(organization_id, reset_epoch, reset_at, reset_by, settings)
    values (p_organization_id, new_epoch, now_at, actor, preserved_settings)
    on conflict (organization_id) do update
      set reset_epoch = excluded.reset_epoch,
          reset_at = excluded.reset_at,
          reset_by = excluded.reset_by,
          settings = excluded.settings;

  return jsonb_build_object(
    'organization_id', p_organization_id,
    'reset_epoch', new_epoch,
    'reset_at', now_at,
    'settings', preserved_settings,
    'snapshots_deleted', snapshot_count,
    'party_requests_deleted', request_count,
    'party_forms_deleted', form_count,
    'party_memberships_deleted', party_member_count,
    'registration_invites_deleted', invite_count
  );
end;
$$;
revoke all on function public.aym_global_ledger_reset(uuid) from public, anon;
grant execute on function public.aym_global_ledger_reset(uuid) to authenticated;

commit;
