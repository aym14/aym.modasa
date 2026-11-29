-- v1.2.120: what the sender does with a delivery result.
--
-- A push subscription is only as good as the push service's willingness to accept it: a phone
-- that uninstalled the app, cleared site data or rotated its keys leaves a row that will fail
-- forever. FCM/APNS say so with 404/410, and the sender reports those here so the row goes
-- away instead of becoming a permanent dead letter. Anything else is counted, and after 8
-- counted failures aym_push_recipients stops offering the row (it stays in the table so a
-- transient provider outage does not silently unsubscribe a device).
--
-- service_role only: a client must not be able to silence another user's device, and the table
-- itself has no policies, so this function is the only door.

create or replace function public.aym_push_failed(p_sub uuid, p_gone boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_gone then
    delete from public.aym_push_subscriptions where id = p_sub;
  else
    update public.aym_push_subscriptions
       set failed_count = failed_count + 1, updated_at = now()
     where id = p_sub;
  end if;
end;
$$;

alter function public.aym_push_failed(uuid, boolean) owner to postgres;
revoke all on function public.aym_push_failed(uuid, boolean) from public, anon, authenticated;
grant execute on function public.aym_push_failed(uuid, boolean) to service_role;
