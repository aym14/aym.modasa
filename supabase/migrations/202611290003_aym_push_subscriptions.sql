-- v1.2.120: push notification subscriptions — Admin AND Party, one table, no client read.
--
-- What this is for: the Realtime beat channel (v1.2.118/119) can only wake a device that
-- still has an open tab. A notification is the other half: an Admin sees "પાર્ટીએ નવી
-- વિનંતી મોકલી" and a Party member sees "એડમિનનો જવાબ આવ્યો" even when the app is closed.
--
-- Design rules this file keeps:
--   * The table is unreadable and unwritable for anon AND authenticated. The browser cannot
--     insert a subscription with someone else's user id, cannot list who else subscribed, and
--     cannot use the table as a message channel. Registration, removal and recipient lookup go
--     through the three security-definer functions below, which read auth.uid() themselves.
--   * A notification never carries ledger content. The body strings are the fixed templates in
--     aym_push_recipients(); the push service (FCM/APNS) therefore sees only "someone answered
--     you", and reading the answer still needs the app and row level security.
--   * Recipients are derived by the database from the row ids the caller passes, never from a
--     list the caller sends. So an Admin cannot push to a member of another organization, and a
--     Party account cannot push to whom it likes: it can only report "I submitted", and the
--     organization's own active admins receive it.
--   * An endpoint is a bearer credential (anyone holding endpoint+keys can notify that device),
--     so rows are keyed to their own owner and the sender drops rows the push service reports as
--     gone (404/410) or that keep failing.

create table if not exists public.aym_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'party')),
  endpoint text not null,
  p256dh text not null,
  auth_secret text not null,
  notify_reply boolean not null default true,
  notify_request boolean not null default true,
  notify_ledger boolean not null default false,
  user_agent text not null default '',
  failed_count integer not null default 0 check (failed_count >= 0 and failed_count <= 999),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint aym_push_subscriptions_owner_endpoint unique (auth_user_id, endpoint)
);

create index if not exists aym_push_subscriptions_user_idx
  on public.aym_push_subscriptions (auth_user_id, role);
create index if not exists aym_push_subscriptions_endpoint_idx
  on public.aym_push_subscriptions (endpoint);

alter table public.aym_push_subscriptions enable row level security;
-- deliberately NO policy: no client role reads or writes this table at all.
revoke all on public.aym_push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.aym_push_subscriptions to service_role;

/* Register (or refresh) this device for the signed-in user. Called with the user's own token,
   so auth_user_id is never trusted from the client. p256dh is a 65-byte raw P-256 point and
   auth_secret 16 bytes - both fixed here, because the sender later feeds them straight into
   ECDH/HKDF and a junk value is a wasted request. */
create or replace function public.aym_push_register(
  p_endpoint text, p_p256dh text, p_auth text,
  p_reply boolean default null, p_request boolean default null, p_ledger boolean default null,
  p_ua text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := null;
begin
  if v_uid is null then
    raise exception 'aym_push: not signed in' using errcode = '42501';
  end if;
  if p_endpoint is null or length(p_endpoint) < 20 or length(p_endpoint) > 2048
     or p_endpoint !~ '^https://[^[:space:]]+$' or p_endpoint ~* '@' then
    raise exception 'aym_push: endpoint must be one https url' using errcode = '22023';
  end if;
  if p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{87}={0,1}$' then
    raise exception 'aym_push: p256dh must be 65 raw bytes' using errcode = '22023';
  end if;
  if p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{22}={0,2}$' then
    raise exception 'aym_push: auth must be 16 bytes' using errcode = '22023';
  end if;

  select 'admin' into v_role from public.aym_org_members m
    where m.auth_user_id = v_uid and m.role = 'admin' and m.is_active = true limit 1;
  if v_role is null then
    select 'party' into v_role from public.aym_org_members m
      where m.auth_user_id = v_uid and m.role = 'party' and m.is_active = true limit 1;
  end if;
  if v_role is null then
    raise exception 'aym_push: no active membership for this account' using errcode = '42501';
  end if;

  insert into public.aym_push_subscriptions as s
    (auth_user_id, role, endpoint, p256dh, auth_secret, notify_reply, notify_request, notify_ledger, user_agent)
    values (v_uid, v_role, p_endpoint, p_p256dh, p_auth,
            coalesce(p_reply, true), coalesce(p_request, true), coalesce(p_ledger, false),
            left(coalesce(p_ua, ''), 200))
  on conflict (auth_user_id, endpoint) do update set
    p256dh = excluded.p256dh,
    auth_secret = excluded.auth_secret,
    role = excluded.role,
    notify_reply = coalesce(p_reply, s.notify_reply),
    notify_request = coalesce(p_request, s.notify_request),
    notify_ledger = coalesce(p_ledger, s.notify_ledger),
    user_agent = excluded.user_agent,
    failed_count = 0,
    updated_at = now();

  return jsonb_build_object('ok', true, 'role', v_role);
end;
$$;

/* Drop this device (or, with no endpoint, every device of this account). */
create or replace function public.aym_push_unregister(p_endpoint text default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_left integer := 0;
begin
  if v_uid is null then
    raise exception 'aym_push: not signed in' using errcode = '42501';
  end if;
  delete from public.aym_push_subscriptions
    where auth_user_id = v_uid and (p_endpoint is null or endpoint = p_endpoint);
  select count(*) into v_left from public.aym_push_subscriptions where auth_user_id = v_uid;
  return v_left;
end;
$$;

/* The only lookup the sender needs. The caller may not name recipients - it names the EVENT
   (and the row it is about), and membership + the row's own owner decide who is told. */
create or replace function public.aym_push_recipients(p_kind text, p_id uuid default null)
returns table (sub_id uuid, endpoint text, p256dh text, auth_secret text, title text, body text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org uuid := null;
  v_pending bigint := 0;
  v_target uuid := null;
  v_row_org uuid := null;
begin
  if v_uid is null then
    raise exception 'aym_push: not signed in' using errcode = '42501';
  end if;

  if p_kind = 'new_request' then
    -- only a Party member of an organization may report "I just submitted"
    select m.organization_id into v_org from public.aym_org_members m
      where m.auth_user_id = v_uid and m.role = 'party' and m.is_active = true limit 1;
    if v_org is null then
      raise exception 'aym_push: caller is not an active Party member' using errcode = '42501';
    end if;
    select count(*) into v_pending from public.aym_party_requests r
      where r.organization_id = v_org and r.status = 'new';
    return query
      select s.id, s.endpoint, s.p256dh, s.auth_secret,
             'પાર્ટીની નવી વિનંતી',
             'પાર્ટી તરફથી નવી વિનંતી આવી છે'
               || (case when v_pending > 1 then ' (હજુ ' || v_pending::text || ' નવી)' else '' end)
               || '. "પાર્ટી અરજીઓ" tile માં જુઓ.'
        from public.aym_push_subscriptions s
       where s.role = 'admin' and s.notify_request and s.failed_count < 8
         and s.auth_user_id <> v_uid
         and exists (select 1 from public.aym_org_members m
                      where m.organization_id = v_org and m.auth_user_id = s.auth_user_id
                        and m.role = 'admin' and m.is_active = true);
    return;
  end if;

  if p_kind in ('reply', 'ledger') then
    -- only an Admin of an organization may report an answer or a save
    select m.organization_id into v_org from public.aym_org_members m
      where m.auth_user_id = v_uid and m.role = 'admin' and m.is_active = true limit 1;
    if v_org is null then
      raise exception 'aym_push: caller is not an active Admin' using errcode = '42501';
    end if;

    if p_kind = 'reply' then
      if p_id is null then
        raise exception 'aym_push: a reply needs the request or form id' using errcode = '22023';
      end if;
      -- the recipient is whoever the row belongs to, read from the row itself
      select r.submitted_by, r.organization_id into v_target, v_row_org
        from public.aym_party_requests r where r.id = p_id;
      if v_target is null then
        select f.submitted_by, f.organization_id into v_target, v_row_org
          from public.aym_party_forms f where f.id = p_id;
      end if;
      if v_target is null then
        raise exception 'aym_push: no such request or form' using errcode = 'no_data_found';
      end if;
      if v_row_org <> v_org then
        raise exception 'aym_push: that row is not in your organization' using errcode = '42501';
      end if;
      return query
        select s.id, s.endpoint, s.p256dh, s.auth_secret,
               'એડમિનનો જવાબ',
               'તમારી વિનંતી પર એડમિનનો જવાબ આવ્યો છે. "મારી અરજીઓની સ્થિતિ" માં જુઓ.'
          from public.aym_push_subscriptions s
         where s.auth_user_id = v_target and s.notify_reply and s.failed_count < 8
           and exists (select 1 from public.aym_org_members m
                        where m.organization_id = v_org and m.auth_user_id = s.auth_user_id
                          and m.role = 'party' and m.is_active = true);
      return;
    end if;

    -- opt-in only (notify_ledger defaults false), and never back to the device that saved
    return query
      select s.id, s.endpoint, s.p256dh, s.auth_secret,
             'હિસાબમાં ફેરફાર',
             'બીજા ડિવાઇસ પરથી હિસાબમાં ફેરફાર થયો છે. એપ ખુલ્લી હોય તો તરત દેખાશે.'
        from public.aym_push_subscriptions s
       where s.notify_ledger and s.failed_count < 8 and s.auth_user_id <> v_uid
         and exists (select 1 from public.aym_org_members m
                      where m.organization_id = v_org and m.auth_user_id = s.auth_user_id
                        and m.is_active = true);
    return;
  end if;

  raise exception 'aym_push: unknown kind' using errcode = '22023';
end;
$$;

alter function public.aym_push_register(text, text, text, boolean, boolean, boolean, text) owner to postgres;
alter function public.aym_push_unregister(text) owner to postgres;
alter function public.aym_push_recipients(text, uuid) owner to postgres;

revoke all on function public.aym_push_register(text, text, text, boolean, boolean, boolean, text) from public, anon;
revoke all on function public.aym_push_unregister(text) from public, anon;
revoke all on function public.aym_push_recipients(text, uuid) from public, anon;
grant execute on function public.aym_push_register(text, text, text, boolean, boolean, boolean, text) to authenticated, service_role;
grant execute on function public.aym_push_unregister(text) to authenticated, service_role;
grant execute on function public.aym_push_recipients(text, uuid) to authenticated, service_role;
