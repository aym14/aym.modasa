-- tools/db-bootstrap.sql — make a BARE PostgreSQL cluster look enough like
-- Supabase for supabase/migrations/*.sql and supabase/tests/*.sql to run.
--
-- tools/db-tests.cjs runs this before the migrations. It creates only what the
-- repository's SQL actually references (verified by grep, keep it that way):
--
--   * the three grantee roles the migrations GRANT to (anon, authenticated,
--     service_role) — Supabase creates these in every project;
--   * auth.uid() reading the JWT claim GUCs the tests set with set_config(),
--     with the same coalesce order as the real function (claim.sub, then the
--     JSON claims object);
--   * auth.users with every column the migrations and tests touch
--     (id, email, email_confirmed_at, deleted_at, banned_until,
--      raw_app_meta_data, created_at) and the FK target for
--     aym_org_members.auth_user_id / aym_party_requests.submitted_by;
--   * the extensions schema with pgcrypto — 202612010001 calls
--     extensions.digest() for the portal mobile-identity key.
--
-- Nothing here invents behaviour: if the migrations need something else, this
-- file must grow with them, and the failure mode is a loud error, not a
-- silently different database.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
end $$;

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  email_confirmed_at timestamptz,
  banned_until timestamptz,
  deleted_at timestamptz,
  raw_app_meta_data jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function auth.uid()
returns uuid
language sql stable
set search_path = ''
as $$
  select nullif(coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  ), '')::uuid
$$;
grant execute on function auth.uid() to public;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
grant usage on schema extensions to public;
