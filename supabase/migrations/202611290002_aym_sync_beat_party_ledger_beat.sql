-- v1.2.119: the Party portal may also hear the organization's ledger beat.
--
-- Why this round needs it: when an Admin saves, ONE upsert rewrites the organization
-- snapshot row and every member's snapshot row, and the trigger of 202611290001 records
-- that as a single row of scope='ledger'. A scope='party' beat only fires from
-- aym_party_requests / aym_party_forms. So with the round-14 policy as it stands, an Admin
-- ANSWER to a request or form reaches a Party phone at once, but an Admin ledger edit that
-- changes what that member is allowed to see still waits for the 3.5s poll - the exact
-- "Admin નો જવાબ 3.5 સેકન્ડ પછી દેખાય" the Party side was complaining about.
--
-- What this widens, exactly: the beat table holds ids only (no data column, see the round-14
-- file), so a member learning "the ledger of MY organization moved at revision N" learns no
-- content. The row is still readable only by an ACTIVE 'party' member of that same
-- organization, and the content itself still arrives through the member's own read-only
-- projection (security definer RPC aym_my_party_data), which is unchanged. No write path is
-- added anywhere: clients keep `revoke all` plus `grant select` on this table.
--
-- Apply with the Supabase MCP create_migration tool, in the same one-call style as the
-- round-14 file (one statement batch, so nothing downstream can be silently skipped).

drop policy if exists aym_sync_beat_party_read on public.aym_sync_beat;

create policy aym_sync_beat_party_read
  on public.aym_sync_beat for select to authenticated
  using (
    -- the member's own party row: an Admin moved a request or a form that belongs to them
    (
      scope = 'party'
      and exists (
        select 1 from public.aym_org_members m
        where m.organization_id = aym_sync_beat.organization_id
          and m.auth_user_id = (select auth.uid())
          and m.role = 'party'
          and m.party_ref = aym_sync_beat.party_ref
          and m.is_active = true
      )
    )
    or
    -- the organization ledger row: an Admin saved, and that save is what rewrote this
    -- member's own snapshot. Same membership test, without the party_ref equality,
    -- because a ledger beat belongs to the organization and not to one member.
    (
      scope = 'ledger'
      and exists (
        select 1 from public.aym_org_members m
        where m.organization_id = aym_sync_beat.organization_id
          and m.auth_user_id = (select auth.uid())
          and m.role = 'party'
          and m.is_active = true
      )
    )
  );
