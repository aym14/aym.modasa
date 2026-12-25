-- Runs in CI via `npm run test:db`. Self-contained fixture; rolled back.
--
-- Guards 20261225120000 (aym_admin_party_login_status):
--   * an ACTIVE ADMIN of the organization gets the party_refs that have a
--     server login (password account, auth link, or active party membership)
--   * a Party caller is refused (42501) -- this is Admin-only truth
--   * an admin of a DIFFERENT organization is refused for this org
--   * a party with no server rows is simply absent from the list (the app
--     then correctly shows "no login" for them)
-- The Admin Member list badge previously read only the Admin device's local
-- `users`, so a Party who self-registered on their own phone still showed
-- "લોગિન નથી" there.

begin;

do $$
declare
  org uuid;
  other_org uuid;
  admin_user uuid;
  other_admin uuid;
  party_pw_user uuid;
  party_invite_user uuid;
  result jsonb;
  raised boolean;
  cases integer := 0;
begin
  insert into auth.users (id, email, email_confirmed_at, created_at, updated_at)
  values (gen_random_uuid(), 'aym-login-status-admin@example.invalid', now(), now(), now())
  returning id into admin_user;
  insert into auth.users (id, email, email_confirmed_at, created_at, updated_at)
  values (gen_random_uuid(), 'aym-login-status-other-admin@example.invalid', now(), now(), now())
  returning id into other_admin;
  insert into auth.users (id, email, email_confirmed_at, created_at, updated_at)
  values (gen_random_uuid(), 'aym-login-status-party-pw@example.invalid', now(), now(), now())
  returning id into party_pw_user;
  insert into auth.users (id, email, email_confirmed_at, created_at, updated_at)
  values (gen_random_uuid(), 'aym-login-status-party-invite@example.invalid', now(), now(), now())
  returning id into party_invite_user;

  insert into public.aym_organizations(name) values ('AYM login status test - rollback only') returning id into org;
  insert into public.aym_organizations(name) values ('AYM login status other org - rollback only') returning id into other_org;

  insert into public.aym_org_members(organization_id, auth_user_id, role, party_ref, is_active)
  values (org, admin_user, 'admin', null, true),
         (other_org, other_admin, 'admin', null, true),
         (org, party_pw_user, 'party', 'p-login-status-pw', true),
         (org, party_invite_user, 'party', 'p-login-status-invite', true);

  -- Self-registered (mobile + password) Party: password account + auth link.
  insert into public.aym_party_password_accounts(organization_id, party_ref, auth_user_id, phone)
  values (org, 'p-login-status-pw', party_pw_user, '+919000000002');
  insert into public.aym_party_auth_links(organization_id, auth_user_id, party_ref)
  values (org, party_pw_user, 'p-login-status-pw');
  -- 'p-login-status-invite' has only the active party membership (invite flow).
  -- 'p-never-registered' deliberately has no server rows at all.

  ---------------------------------------------------------------- 1. admin of this org
  perform set_config('request.jwt.claim.sub', admin_user::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', admin_user, 'role', 'authenticated')::text, true);

  result := public.aym_admin_party_login_status(org);
  if not (result @> '[{"party_ref":"p-login-status-pw","has_login":true,"has_password_login":true}]'::jsonb) then
    raise exception 'FAIL: password-registered party missing or wrong, got %', result;
  end if;
  cases := cases + 1;
  if not (result @> '[{"party_ref":"p-login-status-invite","has_login":true,"has_password_login":false}]'::jsonb) then
    raise exception 'FAIL: invite-registered party missing or wrong, got %', result;
  end if;
  cases := cases + 1;
  if result @> '[{"party_ref":"p-never-registered"}]'::jsonb then
    raise exception 'FAIL: a party with no server login was reported as logged in, got %', result;
  end if;
  cases := cases + 1;
  -- The payload must stay minimal: no auth user ids leak to the browser.
  if result::text like '%' || party_pw_user::text || '%' then
    raise exception 'FAIL: auth_user_id leaked into the login-status payload';
  end if;
  cases := cases + 1;

  ---------------------------------------------------------------- 2. party caller refused
  perform set_config('request.jwt.claim.sub', party_pw_user::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', party_pw_user, 'role', 'authenticated')::text, true);
  raised := false;
  begin
    perform public.aym_admin_party_login_status(org);
  exception when others then
    raised := true;
    if sqlstate <> '42501' then
      raise exception 'Expected errcode 42501 for a party caller, got %', sqlstate;
    end if;
  end;
  if not raised then
    raise exception 'FAIL: a Party caller could read Admin login status.';
  end if;
  cases := cases + 1;

  ---------------------------------------------------------------- 3. admin of another org refused
  perform set_config('request.jwt.claim.sub', other_admin::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', other_admin, 'role', 'authenticated')::text, true);
  raised := false;
  begin
    perform public.aym_admin_party_login_status(org);
  exception when others then
    raised := true;
    if sqlstate <> '42501' then
      raise exception 'Expected errcode 42501 for a foreign-org admin, got %', sqlstate;
    end if;
  end;
  if not raised then
    raise exception 'FAIL: an admin of another organization could read this org status.';
  end if;
  cases := cases + 1;

  raise notice 'PASS: admin party login status (% cases)', cases;
end;
$$;

rollback;
