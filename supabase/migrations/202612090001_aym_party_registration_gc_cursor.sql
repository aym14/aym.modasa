-- Persist the Auth Admin list page between bounded daily GC runs so users
-- beyond the first 5,000 are eventually scanned as well.
begin;

create table if not exists public.aym_party_registration_gc_state (
  id smallint primary key check (id = 1),
  next_page integer not null default 1 check (next_page >= 1),
  updated_at timestamptz not null default now()
);

alter table public.aym_party_registration_gc_state enable row level security;
revoke all on public.aym_party_registration_gc_state from public, anon, authenticated;
grant select, insert, update on public.aym_party_registration_gc_state to service_role;

insert into public.aym_party_registration_gc_state (id, next_page)
values (1, 1)
on conflict (id) do nothing;

comment on table public.aym_party_registration_gc_state is
  'Private cursor for the scheduled provisional Party Auth user cleanup; service_role only.';

commit;
