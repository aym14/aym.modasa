-- v1.2.211: ledger-change notices finally fire — and they say whether it was a new entry or
-- an edit (સુધારો / વધારો). Still no figures ever: the fixed sentences below are the whole
-- message, the same privacy rule the first push migration wrote down.
--
-- Three things change here:
--   1. aym_push_recipients() grows two event kinds, ledger_add and ledger_edit, beside the
--      generic ledger kind. All three share one switch (notify_ledger) and one recipient
--      rule; only the sentence differs. The app picks the kind at save time, because the
--      entry form knows whether it just added or edited.
--   2. The "never back to the device that saved" rule narrows from the whole account to the
--      one device. The caller may pass its own endpoint (p_endpoint); only that endpoint of
--      the caller's OWN rows is excluded, so an Admin's second phone hears the change too
--      and the org's Party devices keep hearing it. The endpoint can never mute anybody
--      else's row, and a null endpoint keeps the old account-wide silence, so old clients
--      keep working unchanged.
--   3. notify_ledger follows its siblings: default true (opt-out), like notify_reply and
--      notify_request were from day one. Subscriptions whose owner never touched that
--      switch pick the new default up on their next registration; a device that chose OFF
--      keeps OFF.

alter table public.aym_push_subscriptions
  alter column notify_ledger set default true;

create or replace function public.aym_push_recipients(p_kind text, p_id uuid default null, p_endpoint text default null)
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

  if p_kind in ('reply', 'ledger', 'ledger_add', 'ledger_edit') then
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

    -- opt-in by default now (notify_ledger), and never back to the device that saved:
    -- p_endpoint is an exclusion the caller can only aim at its own row, so muting anybody
    -- else is impossible; with a null endpoint the account-wide silence of the old rule
    -- stands. The sentence says which event happened - add vs edit vs changed - and never
    -- a figure, a name or a note.
    return query
      select s.id, s.endpoint, s.p256dh, s.auth_secret,
             case p_kind
               when 'ledger_add' then 'હિસાબમાં નવી એન્ટ્રી'
               when 'ledger_edit' then 'હિસાબમાં સુધારો'
               else 'હિસાબમાં ફેરફાર'
             end,
             case p_kind
               when 'ledger_add' then 'હિસાબમાં નવી એન્ટ્રી ઉમેરવામાં આવી છે. એપ ખોલીને જુઓ.'
               when 'ledger_edit' then 'હિસાબમાં સુધારો થયો છે — રકમ વધારવામાં કે ઘટાડવામાં આવી હોઈ શકે છે. એપ ખોલીને જુઓ.'
               else 'બીજા ડિવાઇસ પરથી હિસાબમાં ફેરફાર થયો છે. એપ ખુલ્લી હોય તો તરત દેખાશે.'
             end
        from public.aym_push_subscriptions s
       where s.notify_ledger and s.failed_count < 8
         and not (s.auth_user_id = v_uid and s.endpoint = p_endpoint)
         and exists (select 1 from public.aym_org_members m
                      where m.organization_id = v_org and m.auth_user_id = s.auth_user_id
                        and m.is_active = true);
    return;
  end if;

  raise exception 'aym_push: unknown kind' using errcode = '22023';
end;
$$;

-- the two-argument predecessor stays only until this file replaces it: the edge function
-- names its arguments, so the new three-argument signature is what it resolves to.
drop function if exists public.aym_push_recipients(text, uuid);

alter function public.aym_push_recipients(text, uuid, text) owner to postgres;
revoke all on function public.aym_push_recipients(text, uuid, text) from public, anon;
grant execute on function public.aym_push_recipients(text, uuid, text) to authenticated, service_role;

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
            coalesce(p_reply, true), coalesce(p_request, true), coalesce(p_ledger, true),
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

alter function public.aym_push_register(text, text, text, boolean, boolean, boolean, text) owner to postgres;

create or replace function public.aym_push_prefs(p_endpoint text default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text;
  v_devices integer := 0;
  v_reply boolean;
  v_request boolean;
  v_ledger boolean;
  v_found boolean := false;
begin
  if v_uid is null then
    raise exception 'aym_push: not signed in' using errcode = '42501';
  end if;

  select count(*) into v_devices from public.aym_push_subscriptions where auth_user_id = v_uid;
  if v_devices = 0 then
    return jsonb_build_object('subscribed', false, 'devices', 0);
  end if;

  -- role of the account, for the label on the card ("એડમિન" vs "પાર્ટી")
  select 'admin' into v_role from public.aym_org_members m
    where m.auth_user_id = v_uid and m.role = 'admin' and m.is_active = true limit 1;
  if v_role is null then
    select 'party' into v_role from public.aym_org_members m
      where m.auth_user_id = v_uid and m.role = 'party' and m.is_active = true limit 1;
  end if;

  if p_endpoint is not null and length(p_endpoint) > 0 then
    select true, notify_reply, notify_request, notify_ledger
      into v_found, v_reply, v_request, v_ledger
      from public.aym_push_subscriptions
      where auth_user_id = v_uid and endpoint = p_endpoint
      limit 1;
    -- `select into` leaves every target null when no row matched, so the miss has to be tested
    -- through coalesce: a bare `if not v_found` is null and would skip this branch silently.
    if not coalesce(v_found, false) then
      -- a subscription the database has never seen: the switches start at the defaults a
      -- fresh registration would store, so the screen matches what would be written.
      -- v1.2.211: ledger now defaults on, like reply and request.
      return jsonb_build_object('subscribed', true, 'this_device', false, 'devices', v_devices,
                                'role', v_role, 'reply', true, 'request', true, 'ledger', true);
    end if;
    return jsonb_build_object('subscribed', true, 'this_device', true, 'devices', v_devices,
                              'role', v_role, 'reply', v_reply,
                              'request', v_request, 'ledger', v_ledger);
  end if;

  -- no endpoint given (before getSubscription resolves, or on a browser that refused):
  -- "any device of mine wants this", which is the honest reading of a per-account summary.
  select true, bool_or(notify_reply), bool_or(notify_request), bool_or(notify_ledger)
    into v_found, v_reply, v_request, v_ledger
    from public.aym_push_subscriptions where auth_user_id = v_uid;
  return jsonb_build_object('subscribed', true, 'this_device', null, 'devices', v_devices,
                            'role', v_role, 'reply', coalesce(v_reply, false),
                            'request', coalesce(v_request, false),
                            'ledger', coalesce(v_ledger, true));
end;
$$;

alter function public.aym_push_prefs(text) owner to postgres;
