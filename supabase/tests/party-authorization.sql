-- Runs in CI via `npm run test:db` (or in the SQL Editor as project owner, like
-- party-portal.sql). Self-contained fixture; all sample data is rolled back.
--
-- Guards the authorization regression fixed by 202611300001:
--   aym_submit_party_request must require a verified email AND the projection
--   row AND an active `party` membership for that party_ref.
--
-- Before that migration the function accepted an email with no membership at
-- all, so a deactivated Party could still file requests. Each case below is a
-- negative test; the last one proves the happy path still works.

begin;

do $$
declare
  org uuid;
  subject_user uuid;
  subject_email text;
  other uuid;
  request_id uuid;
  raised boolean;
  cases integer := 0;
begin
  -- Self-contained fixture: one confirmed Auth user created inside this
  -- transaction, so the trailing rollback removes it. The script used to pick
  -- whatever confirmed user already existed (and failed on a fresh database),
  -- which is why it could never run in CI.
  insert into auth.users (id, email, email_confirmed_at, created_at, updated_at)
  values (gen_random_uuid(), 'aym-authorization-test@example.invalid', now(), now(), now())
  returning id, lower(email) into subject_user, subject_email;

  insert into public.aym_organizations(name)
  values ('AYM authorization test - rollback only')
  returning id into org;

  perform set_config('request.jwt.claim.sub', subject_user::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', subject_user, 'role', 'authenticated')::text, true);

  -- A ledger snapshot with exactly one Party carrying the verified email.
  insert into public.aym_cloud_ledger_snapshots(organization_id, sync_key, data, updated_by)
  values (
    org, 'authorization-test',
    replace($fixture${
      "parties": [
        {"id": "p-authz", "name": "Authorization Sample", "email": "__AYM_TEST_EMAIL__", "mobile": "+919000000001"}
      ],
      "entries": []
    }$fixture$::text, '__AYM_TEST_EMAIL__', subject_email)::jsonb,
    subject_user
  );

  ---------------------------------------------------------------- 1. no membership
  -- Projection row exists, membership does not: must be refused.
  raised := false;
  begin
    perform public.aym_submit_party_request(
      org, 'authorization-test', 'p-authz', 'Subject one', 'Message one');
  exception when others then
    raised := true;
    if sqlstate <> '42501' then
      raise exception 'Expected errcode 42501 for a missing membership, got %', sqlstate;
    end if;
  end;
  if not raised then
    raise exception 'FAIL: a Party with no active membership could submit a request.';
  end if;
  cases := cases + 1;

  ---------------------------------------------------------------- 2. deactivated membership
  insert into public.aym_org_members(organization_id, auth_user_id, role, party_ref, is_active)
  values (org, subject_user, 'party', 'p-authz', false);

  raised := false;
  begin
    perform public.aym_submit_party_request(
      org, 'authorization-test', 'p-authz', 'Subject two', 'Message two');
  exception when others then
    raised := true;
    if sqlstate <> '42501' then
      raise exception 'Expected errcode 42501 for a deactivated membership, got %', sqlstate;
    end if;
  end;
  if not raised then
    raise exception 'FAIL: a deactivated Party could submit a request.';
  end if;
  cases := cases + 1;

  ---------------------------------------------------------------- 3. membership for a different party_ref
  update public.aym_org_members
     set is_active = true, party_ref = 'some-other-party'
   where organization_id = org and auth_user_id = subject_user;

  raised := false;
  begin
    perform public.aym_submit_party_request(
      org, 'authorization-test', 'p-authz', 'Subject three', 'Message three');
  exception when others then
    raised := true;
    if sqlstate <> '42501' then
      raise exception 'Expected errcode 42501 for a mismatched party_ref, got %', sqlstate;
    end if;
  end;
  if not raised then
    raise exception 'FAIL: a membership for another party_ref authorized this one.';
  end if;
  cases := cases + 1;

  ---------------------------------------------------------------- 4. active membership: happy path
  update public.aym_org_members
     set party_ref = 'p-authz'
   where organization_id = org and auth_user_id = subject_user;

  request_id := public.aym_submit_party_request(
    org, 'authorization-test', 'p-authz', 'Subject four', 'Message four');
  if request_id is null then
    raise exception 'FAIL: an active Party membership could not submit a request.';
  end if;

  -- The row must be bound to the caller and carry the clamped display name.
  -- `party_email` is deliberately '': since 202612010001 the guards compare
  -- portal keys, and the aym_hide_portal_key_email_requests trigger blanks the
  -- key on insert so neither the real address nor the synthetic key is stored.
  if not exists (
    select 1 from public.aym_party_requests r
     where r.id = request_id
       and r.organization_id = org
       and r.party_ref = 'p-authz'
       and r.submitted_by = subject_user
       and r.party_email = ''
       and r.party_name = 'Authorization Sample'
  ) then
    raise exception 'FAIL: the stored request does not match the authorized identity.';
  end if;
  cases := cases + 1;

  ---------------------------------------------------------------- 5. message length guard still applies
  raised := false;
  begin
    perform public.aym_submit_party_request(
      org, 'authorization-test', 'p-authz', 'ok', repeat('x', 4001));
  exception when others then
    raised := true;
  end;
  if not raised then
    raise exception 'FAIL: an over-long message was accepted.';
  end if;
  cases := cases + 1;

  raise notice 'PASS: party request authorization (% cases)', cases;
end;
$$;

rollback;
