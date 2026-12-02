-- Re-bind orphaned Party password accounts whose party_ref was removed from the
-- live ledger when the Admin re-added the same Party under a new id with the
-- exact same mobile number in the same organization.
--
-- WHY
--   aym_party_password_accounts carries a UNIQUE constraint on phone. When an
--   Admin deletes and re-adds a Party with the same mobile number, the new
--   Party gets a new party_ref, leaving the old password account pointing at a
--   deleted party_ref. That locked the Party out of both login (party_ref
--   mismatch) and re-registration (phone unique constraint).
--
-- SAFETY
--   * Only touches rows whose old party_ref no longer appears in ANY live
--     (non-backup) ledger snapshot of that organization.
--   * Only re-binds when there is EXACTLY ONE live Party with that 10-digit
--     mobile in that organization and no password account already exists for
--     that live party_ref.
--   * Never touches Admin memberships (only role = 'party').

do $$
declare
  rec record;
  rebound int := 0;
begin
  for rec in
    with live_parties as (
      select distinct on (s.organization_id, p->>'id')
        s.organization_id,
        p->>'id' as party_ref,
        right(regexp_replace(coalesce(p->>'mobile', ''), '[^0-9]', '', 'g'), 10) as mobile10
      from public.aym_cloud_ledger_snapshots s,
           jsonb_array_elements(coalesce(s.data->'parties', '[]'::jsonb)) p
      where s.sync_key !~* '_(presync|prezero)'
        and nullif(btrim(coalesce(p->>'id', '')), '') is not null
      order by s.organization_id, p->>'id', s.updated_at desc
    ),
    unique_live_mobile as (
      select organization_id, mobile10, min(party_ref) as new_party_ref
      from live_parties
      where length(mobile10) = 10
      group by organization_id, mobile10
      having count(distinct party_ref) = 1
    )
    select a.organization_id, a.party_ref as old_party_ref, a.auth_user_id, u.new_party_ref
    from public.aym_party_password_accounts a
    join unique_live_mobile u
      on u.organization_id = a.organization_id
     and u.mobile10 = right(regexp_replace(coalesce(a.phone, ''), '[^0-9]', '', 'g'), 10)
    where a.party_ref <> u.new_party_ref
      and not exists (
        select 1 from live_parties lp
        where lp.organization_id = a.organization_id
          and lp.party_ref = a.party_ref
      )
      and not exists (
        select 1 from public.aym_party_password_accounts existing
        where existing.organization_id = a.organization_id
          and existing.party_ref = u.new_party_ref
      )
  loop
    update public.aym_party_password_accounts
    set party_ref = rec.new_party_ref, updated_at = now()
    where organization_id = rec.organization_id
      and party_ref = rec.old_party_ref
      and auth_user_id = rec.auth_user_id;

    update public.aym_party_auth_links
    set party_ref = rec.new_party_ref
    where organization_id = rec.organization_id
      and auth_user_id = rec.auth_user_id
      and party_ref = rec.old_party_ref;

    update public.aym_org_members
    set party_ref = rec.new_party_ref, is_active = true
    where organization_id = rec.organization_id
      and auth_user_id = rec.auth_user_id
      and role = 'party'
      and party_ref = rec.old_party_ref;

    rebound := rebound + 1;
  end loop;

  raise notice 'party orphaned ref repair: % account(s) rebound to live party_ref', rebound;
end $$;
