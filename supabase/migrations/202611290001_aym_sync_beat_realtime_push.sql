-- Thin "beat" rows so a device can be woken up instead of asking every 3.5s.
-- Realtime pushes ONLY these ids + timestamps: no ledger data, no payload.
-- The client still pulls through the same merge-pull path, and the polling
-- peek stays in place as the fallback, so nothing is lost when a tab is
-- closed, a proxy blocks websockets, or the token expires.
-- Apply after 202611280002_aym_fast_sync_and_party_status.sql.
begin;

create table if not exists public.aym_sync_beat (
  organization_id uuid not null references public.aym_organizations(id) on delete cascade,
  scope text not null default 'ledger' check (scope in ('ledger', 'party')),
  sync_key text not null default ''::text,
  party_ref text not null default ''::text,
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  primary key (organization_id, scope, sync_key, party_ref),
  -- ledger beats key on the snapshot sync_key, party beats key on the party
  check (
    (scope = 'ledger' and party_ref = ''::text and length(btrim(sync_key)) between 1 and 80)
    or (scope = 'party' and sync_key = ''::text and length(btrim(party_ref)) between 1 and 120)
  )
);

-- A beat row is a signal, not a record: it must stay tiny, so the table is
-- pruned by hand rather than growing forever (one row per org/scope/key).
create index if not exists aym_sync_beat_org_updated_idx
  on public.aym_sync_beat (organization_id, updated_at desc);

alter table public.aym_sync_beat enable row level security;
revoke all on public.aym_sync_beat from anon, authenticated;
-- read only: clients never write a beat themselves, the triggers below do it
grant select on public.aym_sync_beat to authenticated;

drop policy if exists aym_sync_beat_admin_read on public.aym_sync_beat;
create policy aym_sync_beat_admin_read
  on public.aym_sync_beat for select to authenticated
  using (
    exists (
      select 1 from public.aym_org_members m
      where m.organization_id = aym_sync_beat.organization_id
        and m.auth_user_id = (select auth.uid())
        and m.role = 'admin'
        and m.is_active = true
    )
  );

-- Parties (if a later round subscribes them) see only their own beat, and only
-- the party scope — never the ledger beat of the organization.
drop policy if exists aym_sync_beat_party_read on public.aym_sync_beat;
create policy aym_sync_beat_party_read
  on public.aym_sync_beat for select to authenticated
  using (
    scope = 'party'
    and exists (
      select 1 from public.aym_org_members m
      where m.organization_id = aym_sync_beat.organization_id
        and m.auth_user_id = (select auth.uid())
        and m.role = 'party'
        and m.party_ref = aym_sync_beat.party_ref
        and m.is_active = true
    )
  );

/* The trigger writes as the function owner (postgres, which bypasses row level
   security), so no client-writable policy is needed on this table. */
create or replace function public.aym_bump_sync_beat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_scope text;
  v_sync_key text := '';
  v_party_ref text := '';
  v_updated_by uuid;
begin
  if TG_TABLE_NAME = 'aym_cloud_ledger_snapshots' then
    v_scope := 'ledger';
    v_sync_key := NEW.sync_key;
    v_updated_by := NEW.updated_by;
  else
    v_scope := 'party';
    v_party_ref := coalesce(btrim(NEW.party_ref), '');
    v_updated_by := NEW.submitted_by;
    if v_party_ref = '' then
      return NEW;
    end if;
  end if;

  insert into public.aym_sync_beat as b (organization_id, scope, sync_key, party_ref, revision, updated_at, updated_by)
  values (NEW.organization_id, v_scope, v_sync_key, v_party_ref, 1, clock_timestamp(), v_updated_by)
  on conflict (organization_id, scope, sync_key, party_ref)
  do update set
    revision = b.revision + 1,
    -- strictly increasing even when two writes land in the same clock tick
    updated_at = greatest(clock_timestamp(), b.updated_at + interval '1 microsecond'),
    updated_by = excluded.updated_by;

  return NEW;
end;
$$;

alter function public.aym_bump_sync_beat() owner to postgres;
revoke all on function public.aym_bump_sync_beat() from public, anon, authenticated;

-- Ledger: only a real data change bumps a beat (a no-op save stays silent).
drop trigger if exists aym_sync_beat_ledger_insert on public.aym_cloud_ledger_snapshots;
create trigger aym_sync_beat_ledger_insert
after insert on public.aym_cloud_ledger_snapshots
for each row execute function public.aym_bump_sync_beat();

drop trigger if exists aym_sync_beat_ledger_update on public.aym_cloud_ledger_snapshots;
create trigger aym_sync_beat_ledger_update
after update of data on public.aym_cloud_ledger_snapshots
for each row when (NEW.data is distinct from OLD.data)
execute function public.aym_bump_sync_beat();

-- Party inbox: a submission, and a status/note change by the Admin (the touch
-- triggers move updated_at), both wake the organization up. INSERT and UPDATE
-- are kept as separate triggers so OLD is never read inside an INSERT trigger.
drop trigger if exists aym_sync_beat_party_requests_insert on public.aym_party_requests;
create trigger aym_sync_beat_party_requests_insert
after insert on public.aym_party_requests
for each row execute function public.aym_bump_sync_beat();

drop trigger if exists aym_sync_beat_party_requests_update on public.aym_party_requests;
create trigger aym_sync_beat_party_requests_update
after update on public.aym_party_requests
for each row when (NEW.updated_at is distinct from OLD.updated_at)
execute function public.aym_bump_sync_beat();

drop trigger if exists aym_sync_beat_party_forms_insert on public.aym_party_forms;
create trigger aym_sync_beat_party_forms_insert
after insert on public.aym_party_forms
for each row execute function public.aym_bump_sync_beat();

drop trigger if exists aym_sync_beat_party_forms_update on public.aym_party_forms;
create trigger aym_sync_beat_party_forms_update
after update on public.aym_party_forms
for each row when (NEW.updated_at is distinct from OLD.updated_at)
execute function public.aym_bump_sync_beat();

/* The Realtime publication is what turns those rows into a push. Guarded so
   the migration can be re-run on a project that already has the table there. */
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'aym_sync_beat'
     ) then
    execute 'alter publication supabase_realtime add table public.aym_sync_beat';
  end if;
end;
$$;

-- Realtime authorizes a subscription through its own tenant role; keep it in
-- step with the projects that were created without a grant on new tables.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_realtime_admin') then
    execute 'grant select on public.aym_sync_beat to supabase_realtime_admin';
  end if;
end;
$$;

commit;
