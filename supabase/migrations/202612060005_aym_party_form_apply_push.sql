-- Two upgrades that finish the loop between the Party's phone and the ledger.
--
--   1. A notice the moment something moves. Submitting an application now wakes
--
--      the Admin's devices (and the authorised reviewer's), and a decision wakes
--
--      the Party's. Both are "there is work / your answer is here" only: the
--      payload never carries an amount, a name or a note - the phone opens the
--      app and reads the real row, so a glance at a locked screen never becomes
--      a leak.
--
--   2. A door from an approved application into the ledger, marked once.
--
--      The ledger itself lives in the browser (the Admin's own entries and
--      modules), so this database cannot write an entry. What it can do is keep
--      the one fact both sides need: "this application has been posted, and this
--      is the entry it became". aym_mark_party_form_applied is Admin-only,
--      refuses anything that is not approved, and is idempotent - a second tap,
--      or a retried request after a lost answer, returns the first mark instead
--      of posting twice.
--
-- Neither function widens a Party's reach: the marks are readable (applied_at
-- only), and the two new push kinds are addressed by the database from the
-- row's own owner, never from anything the caller sends.
--
-- Run once. Idempotent (create or replace / if not exists), safe to re-apply.

begin;

/* ---- 1. the mark --------------------------------------------------------- */

alter table public.aym_party_forms add column if not exists applied_at timestamptz;
alter table public.aym_party_forms add column if not exists applied_entry_id text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.aym_party_forms'::regclass
       and conname = 'aym_party_forms_applied_entry_check'
  ) then
    alter table public.aym_party_forms
      add constraint aym_party_forms_applied_entry_check
      check (applied_entry_id is null or length(btrim(applied_entry_id)) between 1 and 120);
  end if;
end $$;

/* the Party reads when his loan reached the ledger; the entry id itself stays a
   working detail of the Admin's screen, so it is not handed to the browser */
grant select (applied_at) on public.aym_party_forms to authenticated;

/* posting is the Admin's own act. A reviewer decides, but never touches the
   ledger - there is no reviewer branch here, by design. */
create or replace function public.aym_mark_party_form_applied(
  p_organization_id uuid,
  p_form_id uuid,
  p_entry_id text
)
 returns jsonb
 language plpgsql
 security definer
 set search_path = ''
as $$
declare
  is_admin boolean := false;
  doc public.aym_party_forms%rowtype;
  clean_id text := btrim(coalesce(p_entry_id, ''));
begin
  if (select auth.uid()) is null then
    raise exception 'Sign-in required.' using errcode = '42501';
  end if;
  if p_organization_id is null or p_form_id is null then
    raise exception 'Invalid application.' using errcode = '22023';
  end if;

  select exists (
    select 1 from public.aym_org_members m
     where m.organization_id = p_organization_id
       and m.auth_user_id = (select auth.uid())
       and m.role = 'admin'
       and m.is_active
  ) into is_admin;
  if not is_admin then
    raise exception 'Only the Admin may post an application to the ledger.' using errcode = '42501';
  end if;

  if clean_id = '' or length(clean_id) > 120 then
    raise exception 'Invalid ledger entry.' using errcode = '22023';
  end if;

  select f.* into doc
    from public.aym_party_forms f
   where f.id = p_form_id
     and f.organization_id = p_organization_id
   for update;

  if doc.id is null then
    raise exception 'That application is not in this ledger.' using errcode = '42501';
  end if;
  if doc.status <> 'approved' then
    raise exception 'Only an approved application can be posted.' using errcode = '22023';
  end if;

  /* idempotent: the first mark wins, and a second tap reads it back */
  if doc.applied_at is not null then
    return jsonb_build_object(
      'ok', true, 'already', true,
      'applied_at', doc.applied_at, 'entry_id', doc.applied_entry_id);
  end if;

  update public.aym_party_forms
     set applied_at = now(), applied_entry_id = clean_id
   where id = doc.id
  returning * into doc;

  return jsonb_build_object(
    'ok', true, 'already', false, 'form_number', doc.form_number,
    'applied_at', doc.applied_at, 'entry_id', doc.applied_entry_id);
end;
$$;
revoke all on function public.aym_mark_party_form_applied(uuid, uuid, text) from public, anon;
grant execute on function public.aym_mark_party_form_applied(uuid, uuid, text) to authenticated;

/* ---- 2. the two new notices --------------------------------------------- */

create or replace function public.aym_push_recipients(p_kind text, p_id uuid default null)
 returns table(sub_id uuid, endpoint text, p256dh text, auth_secret text, title text, body text)
 language plpgsql
 stable security definer
 set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org uuid := null;
  v_pending bigint := 0;
  v_target uuid := null;
  v_row_org uuid := null;
  v_party_ref text := null;
  v_form_type text := null;
begin
  if v_uid is null then
    raise exception 'aym_push: not signed in' using errcode = '42501';
  end if;

  if p_kind = 'new_request' then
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
    select m.organization_id into v_org from public.aym_org_members m
      where m.auth_user_id = v_uid and m.role = 'admin' and m.is_active = true limit 1;
    if v_org is null then
      raise exception 'aym_push: caller is not an active Admin' using errcode = '42501';
    end if;

    if p_kind = 'reply' then
      if p_id is null then
        raise exception 'aym_push: a reply needs the request or form id' using errcode = '22023';
      end if;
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

  /* a submitted application: the Admin and every authorised reviewer hear about
     it, addressed from the row itself. The sender must be the Party on that
     row, so nobody can use this to ring another ledger's phones. */
  if p_kind = 'party_form_new' then
    if p_id is null then
      raise exception 'aym_push: a form needs its application id' using errcode = '22023';
    end if;
    select f.organization_id, f.party_ref, f.form_type
      into v_row_org, v_party_ref, v_form_type
      from public.aym_party_forms f where f.id = p_id;
    if v_row_org is null then
      raise exception 'aym_push: no such application' using errcode = 'no_data_found';
    end if;
    if not exists (
      select 1 from public.aym_org_members m
       where m.organization_id = v_row_org
         and m.auth_user_id = v_uid
         and m.role = 'party'
         and m.is_active
         and m.party_ref = v_party_ref
    ) then
      raise exception 'aym_push: only the Party who sent an application may announce it' using errcode = '42501';
    end if;

    return query
      select s.id, s.endpoint, s.p256dh, s.auth_secret,
             'પાર્ટીની નવી અરજી',
             (case v_form_type
                when 'loan_application' then 'લોન અરજી બાકી છે — એડમિન પેનલ ખોલો.'
                else 'જામીનદાર ફેરફારની અરજી બાકી છે — એડમિન પેનલ ખોલો.'
              end)
        from public.aym_push_subscriptions s
       where s.notify_request and s.failed_count < 8
         and s.auth_user_id <> v_uid
         and exists (select 1 from public.aym_org_members m
                      where m.organization_id = v_row_org
                        and m.auth_user_id = s.auth_user_id
                        and m.is_active
                        and (m.role = 'admin' or m.can_review)
                        and m.party_ref is distinct from v_party_ref);
    return;
  end if;

  /* a decision: only the Admin or a reviewer of that ledger may announce it, and
     the Party is the owner of the row - not whoever the request names. */
  if p_kind = 'party_form_decision' then
    if p_id is null then
      raise exception 'aym_push: a decision needs its application id' using errcode = '22023';
    end if;
    select f.organization_id, f.submitted_by into v_row_org, v_target
      from public.aym_party_forms f where f.id = p_id;
    if v_row_org is null then
      raise exception 'aym_push: no such application' using errcode = 'no_data_found';
    end if;
    if not exists (
      select 1 from public.aym_org_members m
       where m.organization_id = v_row_org
         and m.auth_user_id = v_uid
         and m.is_active
         and (m.role = 'admin' or m.can_review)
    ) then
      raise exception 'aym_push: only the Admin or a reviewer may announce a decision' using errcode = '42501';
    end if;

    return query
      select s.id, s.endpoint, s.p256dh, s.auth_secret,
             'અરજીનો નિર્ણય',
             'તમારી અરજી પર નિર્ણય થઈ ગયો છે. સ્થિતિ અને નોંધ એપમાં જુઓ.'
        from public.aym_push_subscriptions s
       where s.auth_user_id = v_target and s.notify_reply and s.failed_count < 8
         and exists (select 1 from public.aym_org_members m
                      where m.organization_id = v_row_org
                        and m.auth_user_id = s.auth_user_id
                        and m.role = 'party'
                        and m.is_active);
    return;
  end if;

  raise exception 'aym_push: unknown kind' using errcode = '22023';
end;
$$;
revoke all on function public.aym_push_recipients(text, uuid) from public, anon;
grant execute on function public.aym_push_recipients(text, uuid) to authenticated;

commit;
