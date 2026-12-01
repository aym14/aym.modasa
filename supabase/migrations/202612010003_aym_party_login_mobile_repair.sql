-- The Party password door must never answer "internal error" for a whole account,
-- and an Admin must never be bound to a Party login.
--
-- WHY
--   Two live leftovers were found while testing the mobile door:
--     a) aym_party_password_accounts and aym_party_auth_links carried a row for
--        party `mwfao46v_unw546` pointing at the ADMIN's own auth user, and an
--        aym_org_members row with role 'party' for that same pairing. mwfao46v
--        is in no ledger: the Party was removed, the login binding stayed.
--        Deleting the Admin was the obvious "fix" and is exactly the wrong one —
--        it is the Admin's own sign-in.
--     b) the surviving Party account owns the alias party-a6a85129… while
--        party-password-auth computes party-924d6a9d… for its party_ref, so the
--        password grant is rejected as "user not found" and the door answered
--        500 for every attempt. That half is repaired by the deploy of
--        party-password-auth v11 (it re-points an existing alias instead of
--        assuming one); it cannot be repaired from SQL, because an alias lives
--        in auth.users AND auth.identities and only the Admin API keeps the two
--        in step.
--
-- WHAT THIS CHANGES
--   1. Party login rows bound to an auth user who is an ADMIN of that
--      organization are removed: the account row, the auth link, and the 'party'
--      membership. The Auth user itself is never touched.
--   2. A trigger stops the same pairing from being re-created: a
--      aym_party_password_accounts row may not name an address that already
--      signs in as an admin of that organization.
--   3. Every surviving account's `phone` follows the mobile the ledger holds for
--      that Party (a collision is left alone).
--   4. Verification: no account or link is bound to an admin of its org.

do $$
declare
  stale record;
  pruned int := 0;
  aligned int := 0;
begin
  -- 1. Party login rows that actually belong to an admin of the organization.
  for stale in
    select a.organization_id, a.party_ref, a.auth_user_id
    from public.aym_party_password_accounts a
    where exists (
      select 1 from public.aym_org_members m
      where m.organization_id = a.organization_id
        and m.auth_user_id = a.auth_user_id
        and m.role <> 'party'
    )
  loop
    delete from public.aym_party_auth_links l
    where l.organization_id = stale.organization_id
      and l.auth_user_id = stale.auth_user_id
      and l.party_ref = stale.party_ref;

    delete from public.aym_org_members m
    where m.organization_id = stale.organization_id
      and m.auth_user_id = stale.auth_user_id
      and m.role = 'party'
      and m.party_ref = stale.party_ref;

    delete from public.aym_party_password_accounts a
    where a.organization_id = stale.organization_id
      and a.auth_user_id = stale.auth_user_id;

    pruned := pruned + 1;
  end loop;

  -- 1b. The same pairing can exist as a link with no account row.
  delete from public.aym_party_auth_links l
  where exists (
    select 1 from public.aym_org_members m
    where m.organization_id = l.organization_id
      and m.auth_user_id = l.auth_user_id
      and m.role <> 'party'
  );

  delete from public.aym_org_members m
  where m.role = 'party'
    and exists (
      select 1 from public.aym_org_members admin_m
      where admin_m.organization_id = m.organization_id
        and admin_m.auth_user_id = m.auth_user_id
        and admin_m.role <> 'party'
    );

  -- 2. The stored phone follows the ledger, preferring the live sync key.
  for stale in
    select a.organization_id, a.party_ref,
           '+91' || right(regexp_replace(coalesce(t.p->>'mobile', ''), '[^0-9]', '', 'g'), 10) as ledger_phone
    from public.aym_party_password_accounts a
    join lateral (
      select p
      from public.aym_cloud_ledger_snapshots s,
           jsonb_array_elements(coalesce(s.data->'parties', '[]'::jsonb)) p
      where s.organization_id = a.organization_id
        and (p->>'id') = a.party_ref
        and length(regexp_replace(coalesce(p->>'mobile', ''), '[^0-9]', '', 'g')) >= 10
      order by (s.sync_key ~ '_(presync|prezero)') asc, s.updated_at desc
      limit 1
    ) t on true
    where a.phone is distinct from
          '+91' || right(regexp_replace(coalesce(t.p->>'mobile', ''), '[^0-9]', '', 'g'), 10)
  loop
    begin
      update public.aym_party_password_accounts a
      set phone = stale.ledger_phone, updated_at = now()
      where a.organization_id = stale.organization_id
        and a.party_ref = stale.party_ref;
      aligned := aligned + 1;
    exception when unique_violation then
      null;
    end;
  end loop;

  raise notice 'party login repair: % admin-bound login(s) removed, % phone(s) aligned', pruned, aligned;
end $$;

-- ---------------------------------------------------------------------------
-- 2. The same pairing cannot come back.
-- ---------------------------------------------------------------------------
create or replace function public.aym_party_account_not_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.aym_org_members m
    where m.organization_id = NEW.organization_id
      and m.auth_user_id = NEW.auth_user_id
      and m.role <> 'party'
  ) then
    raise exception 'party_login_is_admin' using errcode = '22023';
  end if;
  return NEW;
end;
$$;
revoke all on function public.aym_party_account_not_admin() from public, anon, authenticated;

drop trigger if exists aym_party_account_not_admin on public.aym_party_password_accounts;
create trigger aym_party_account_not_admin
before insert or update on public.aym_party_password_accounts
for each row execute function public.aym_party_account_not_admin();

-- ---------------------------------------------------------------------------
-- 3. Verification.
-- ---------------------------------------------------------------------------
do $$
declare
  bad int;
begin
  select count(*) into bad
  from public.aym_party_password_accounts a
  where exists (
    select 1 from public.aym_org_members m
    where m.organization_id = a.organization_id
      and m.auth_user_id = a.auth_user_id
      and m.role <> 'party'
  );
  if bad > 0 then
    raise exception 'a Party login is still bound to an admin of its organization';
  end if;

  select count(*) into bad
  from public.aym_party_auth_links l
  where exists (
    select 1 from public.aym_org_members m
    where m.organization_id = l.organization_id
      and m.auth_user_id = l.auth_user_id
      and m.role <> 'party'
  );
  if bad > 0 then
    raise exception 'an auth link still binds an admin to a Party';
  end if;

  select count(*) into bad
  from public.aym_org_members m
  where m.role = 'party'
    and exists (
      select 1 from public.aym_org_members admin_m
      where admin_m.organization_id = m.organization_id
        and admin_m.auth_user_id = m.auth_user_id
        and admin_m.role <> 'party'
    );
  if bad > 0 then
    raise exception 'an admin still holds a party membership row';
  end if;
end $$;
