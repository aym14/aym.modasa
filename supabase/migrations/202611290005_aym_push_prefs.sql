-- v1.2.120: one read door, so the switches on screen can show what the device actually chose.
--
-- The push table has no policies at all (an endpoint + keys is a bearer credential, so no client
-- may list anyone's rows - not even its own, since the table also holds the p256dh/auth halves).
-- The settings row in the app still has to be painted correctly when it opens, otherwise the
-- switch shows the localStorage guess and the database says something else. This function is the
-- narrow door: it returns flags for ONE device of the CALLER, keyed by the endpoint the browser
-- already has in hand, plus how many devices the account has registered.
--
-- Nothing else is exposed: no endpoint text, no keys, no user ids, no other row.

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
      return jsonb_build_object('subscribed', true, 'this_device', false, 'devices', v_devices,
                                'role', v_role, 'reply', true, 'request', true, 'ledger', false);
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
                            'ledger', coalesce(v_ledger, false));
end;
$$;

alter function public.aym_push_prefs(text) owner to postgres;
revoke all on function public.aym_push_prefs(text) from public, anon;
grant execute on function public.aym_push_prefs(text) to authenticated, service_role;
