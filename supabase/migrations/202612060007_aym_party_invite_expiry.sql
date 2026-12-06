-- Newly issued Party registration invites expire after seven days.
-- Existing invites are intentionally left untouched so the migration does not
-- invalidate links already handed to members; the Admin may revoke/re-issue them.
begin;

create or replace function public.aym_create_party_registration_invite(
  p_organization_id uuid, p_sync_key text, p_token_hash text
) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare expiry timestamptz;
begin
  if auth.uid() is null or not exists (
    select 1 from public.aym_org_members m
    where m.organization_id=p_organization_id and m.auth_user_id=(select auth.uid())
      and m.role='admin' and m.is_active
  ) then raise exception 'Active Admin sign-in required.' using errcode='42501'; end if;
  if length(btrim(coalesce(p_sync_key,''))) not between 1 and 80
     or coalesce(p_token_hash,'') !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid registration invite.' using errcode='22023';
  end if;
  if not exists(select 1 from public.aym_cloud_ledger_snapshots s
    where s.organization_id=p_organization_id and s.sync_key=p_sync_key) then
    raise exception 'Ledger not found.' using errcode='22023';
  end if;
  update public.aym_party_registration_invites
    set revoked_at=now()
    where organization_id=p_organization_id and sync_key=p_sync_key and revoked_at is null;
  expiry := now() + interval '7 days';
  insert into public.aym_party_registration_invites(
    organization_id,sync_key,token_hash,created_by,expires_at
  ) values(p_organization_id,p_sync_key,p_token_hash,(select auth.uid()),expiry);
  return expiry;
end;
$$;
revoke all on function public.aym_create_party_registration_invite(uuid,text,text) from public, anon;
grant execute on function public.aym_create_party_registration_invite(uuid,text,text) to authenticated;

commit;
