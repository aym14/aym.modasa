-- Party application workflow, second pass: a number, a trail, a guaranteed
-- first decision, and a Party's right to take his own application back.
--
-- The form itself was already good: it is checked on the phone, saved as a draft,
-- queued offline, signed with a finger, and reviewed by the Admin or by a member
-- he authorised. What was missing was everything that happens *around* the
-- decision:
--
--   * every application now carries a short number (AYM-LN-2026-0001), so the
--     Party and the Admin talk about the same thing on the phone;
--   * every status change is written to aym_party_form_events, with who did it
--     and when, so the last decision can no longer overwrite the first one;
--   * a closed application can never be re-opened or re-decided - "approved"
--     and "rejected" are final, which is what stops a loan from being approved
--     twice by two people looking at two stale screens;
--   * the same Party cannot have two applications of the same kind waiting at
--     once (the duplicate that made the Admin decide the same loan twice);
--   * the Party may withdraw his own application before a decision is taken;
--   * and every application shows the date by which a decision is due.
--
-- Nothing here widens what a Party can read: the events table has no grants at
-- all, and reaches the phone through one function that answers with the rows of
-- the caller's own applications only.
--
-- Run once. Idempotent (create or replace / if not exists), safe to re-apply.

begin;

/* ---- 0. the number ------------------------------------------------------- */

create table if not exists public.aym_party_form_counters (
  organization_id uuid not null references public.aym_organizations(id) on delete cascade,
  yr int not null,
  seq int not null default 0,
  primary key (organization_id, yr)
);
alter table public.aym_party_form_counters enable row level security;
revoke all on public.aym_party_form_counters from public, anon, authenticated;

alter table public.aym_party_forms
  add column if not exists form_number text;

/* the date by which a decision is expected: three working days is the promise
   the application screen makes, and a stored column keeps it visible to both
   sides without either of them computing it */
alter table public.aym_party_forms
  add column if not exists due_at timestamptz;
update public.aym_party_forms
   set due_at = created_at + interval '3 days'
 where due_at is null;
alter table public.aym_party_forms
  alter column due_at set default (now() + interval '3 days'),
  alter column due_at set not null;

/* rows that predate the number get one, oldest first, so no ledger is left with
   a blank where the Party expects to read his reference */
do $$
declare r record; n int; v_yr int;
begin
  for r in
    select id, organization_id, form_type, created_at
      from public.aym_party_forms
     where form_number is null
     order by organization_id, created_at
  loop
    v_yr := extract(year from r.created_at)::int;
    insert into public.aym_party_form_counters as c (organization_id, yr, seq)
      values (r.organization_id, v_yr, 1)
      on conflict (organization_id, yr) do update set seq = c.seq + 1
      returning c.seq into n;

    update public.aym_party_forms
       set form_number = 'AYM-' || (case r.form_type when 'loan_application' then 'LN' else 'GC' end)
                         || '-' || v_yr::text || '-' || lpad(n::text, 4, '0')
     where id = r.id;
  end loop;
end $$;

create unique index if not exists aym_party_forms_number_idx
  on public.aym_party_forms (organization_id, form_number)
  where form_number is not null;

/* ---- 1. statuses: a Party may take his application back ------------------ */

alter table public.aym_party_forms drop constraint if exists aym_party_forms_status_check;
alter table public.aym_party_forms
  add constraint aym_party_forms_status_check
  check (status in ('pending', 'reviewing', 'approved', 'rejected', 'withdrawn'));

/* ---- 2. the trail -------------------------------------------------------- */

create table if not exists public.aym_party_form_events (
  id bigint generated always as identity primary key,
  form_id uuid not null references public.aym_party_forms(id) on delete cascade,
  organization_id uuid not null references public.aym_organizations(id) on delete cascade,
  party_ref text not null,
  status text not null,
  admin_note text not null default '',
  actor_role text not null default 'party' check (actor_role in ('party', 'reviewer', 'admin')),
  actor_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists aym_party_form_events_form_idx
  on public.aym_party_form_events (form_id, created_at);
create index if not exists aym_party_form_events_org_idx
  on public.aym_party_form_events (organization_id, created_at desc);

alter table public.aym_party_form_events enable row level security;
/* no grants at all: the table is read through the two functions below, never
   straight from a browser */
revoke all on public.aym_party_form_events from public, anon, authenticated;

/* the event says who moved the application, resolved from the token - a client
   cannot claim to be the Admin, exactly as with the decision stamp */
create or replace function public.aym_log_party_form_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  who public.aym_org_members%rowtype;
  actor_role text := 'party';
  actor_name text := '';
begin
  select m.* into who
    from public.aym_org_members m
   where m.organization_id = new.organization_id
     and m.auth_user_id = actor
     and m.is_active
   order by (m.role = 'admin') desc
   limit 1;

  if who.auth_user_id is not null then
    if who.role = 'admin' then
      actor_role := 'admin';
    elsif who.can_review and who.party_ref is distinct from new.party_ref then
      actor_role := 'reviewer';
    end if;

    select coalesce(p ->> 'name', '') into actor_name
      from public.aym_party_portal pp,
           jsonb_array_elements(coalesce(pp.data -> 'parties', '[]'::jsonb)) p
     where pp.organization_id = new.organization_id
       and pp.party_ref = who.party_ref
       and p ->> 'id' = who.party_ref
     limit 1;
  end if;

  insert into public.aym_party_form_events
    (form_id, organization_id, party_ref, status, admin_note, actor_role, actor_name)
  values
    (new.id, new.organization_id, new.party_ref, new.status, new.admin_note,
     actor_role, btrim(coalesce(actor_name, '')));

  return new;
end;
$$;

drop trigger if exists aym_party_forms_event on public.aym_party_forms;
create trigger aym_party_forms_event
  after insert or update of status, admin_note on public.aym_party_forms
  for each row execute function public.aym_log_party_form_event();

/* ---- 3. a decision is final ---------------------------------------------- */

create or replace function public.aym_guard_party_form_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  /* a note-only edit is always allowed (the Admin may correct a typo) */
  if new.status is not distinct from old.status then
    return new;
  end if;

  if old.status in ('approved', 'rejected', 'withdrawn') then
    raise exception 'This application is already closed.' using errcode = '22023';
  end if;

  if not (
       (old.status = 'pending'   and new.status in ('reviewing', 'approved', 'rejected', 'withdrawn'))
    or (old.status = 'reviewing' and new.status in ('pending', 'approved', 'rejected', 'withdrawn'))
  ) then
    raise exception 'That status change is not allowed.' using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists aym_party_forms_guard on public.aym_party_forms;
create trigger aym_party_forms_guard
  before update on public.aym_party_forms
  for each row execute function public.aym_guard_party_form_transition();

/* a withdrawal is the Party's own act: it must not be stamped as a decision */
create or replace function public.aym_stamp_party_form_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reviewer_name text;
begin
  if new.status is not distinct from old.status and new.admin_note is not distinct from old.admin_note then
    return new;
  end if;

  if new.status = 'withdrawn' then
    new.reviewed_by := null;
    new.reviewed_at := null;
    return new;
  end if;

  new.reviewed_by := (select auth.uid());
  new.reviewed_at := now();
  select coalesce((
    select p ->> 'name'
      from public.aym_party_portal pp,
           jsonb_array_elements(coalesce(pp.data -> 'parties', '[]'::jsonb)) p
     where pp.organization_id = m.organization_id
       and pp.party_ref = m.party_ref
       and p ->> 'id' = m.party_ref
     limit 1
  ), '')
  into reviewer_name
  from public.aym_org_members m
  where m.organization_id = new.organization_id
    and m.auth_user_id = (select auth.uid())
    and m.is_active
  limit 1;
  new.reviewed_by_name := coalesce(nullif(btrim(reviewer_name), ''), new.reviewed_by_name, '');
  return new;
end;
$$;

/* one open application of a kind per Party: the double tap that used to become
   two loans. The guard sits on INSERT only, deliberately: rows that are already
   duplicated in a live ledger must still be reviewable and decidable one by one,
   and no allowed status move can create a second open row anyway (the transition
   guard above sends open rows only to approved / rejected / withdrawn). */
create or replace function public.aym_party_form_one_open()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('pending', 'reviewing') and exists (
    select 1
      from public.aym_party_forms f
     where f.organization_id = new.organization_id
       and f.party_ref = new.party_ref
       and f.form_type = new.form_type
       and f.status in ('pending', 'reviewing')
       and f.id is distinct from new.id
  ) then
    raise exception 'An application of this kind is already waiting for a decision.' using errcode = '23505';
  end if;
  return new;
end;
$$;

drop trigger if exists aym_party_forms_one_open on public.aym_party_forms;
create trigger aym_party_forms_one_open
  before insert on public.aym_party_forms
  for each row execute function public.aym_party_form_one_open();

/* ---- 4. submission: number + the duplicate refusal said clearly ---------- */

create or replace function public.aym_submit_party_form(
  p_organization_id uuid, p_sync_key text, p_party_ref text, p_form_type text, p_payload jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  verified_email text; party_name text; form_id uuid; amount numeric;
  v_year int; v_seq int; v_number text;
begin
  verified_email := public.aym_verified_email();
  if verified_email is null then raise exception 'Verified email sign-in required.' using errcode='42501'; end if;
  if p_form_type not in ('loan_application','guarantor_change') or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid form.' using errcode='22023';
  end if;
  select pp.data->'parties'->0->>'name' into party_name from public.aym_party_portal pp
    where pp.organization_id=p_organization_id and pp.sync_key=p_sync_key and pp.party_ref=p_party_ref and pp.email=verified_email;
  if party_name is null then raise exception 'Party account is not linked to this ledger.' using errcode='42501'; end if;
  if p_form_type='loan_application' then
    begin amount := (p_payload->>'amount')::numeric; exception when others then amount := null; end;
    if amount is null or amount <= 0 or amount > 100000000
      or length(btrim(coalesce(p_payload->>'purpose',''))) not between 2 and 500
      or length(btrim(coalesce(p_payload->>'mobile',''))) not between 7 and 20
      or jsonb_typeof(p_payload->'guarantors') is distinct from 'array' then
      raise exception 'Loan application has missing or invalid details.' using errcode='22023';
    end if;
  else
    if length(btrim(coalesce(p_payload->>'loan_reference',''))) not between 1 and 160
      or length(btrim(coalesce(p_payload->>'old_guarantor',''))) not between 2 and 160
      or length(btrim(coalesce(p_payload->>'new_guarantor',''))) not between 2 and 160
      or lower(btrim(p_payload->>'old_guarantor'))=lower(btrim(p_payload->>'new_guarantor'))
      or length(btrim(coalesce(p_payload->>'reason',''))) not between 2 and 1000 then
      raise exception 'Guarantor change form has missing or invalid details.' using errcode='22023';
    end if;
  end if;
  if octet_length(p_payload::text)>12000 then raise exception 'Form is too large.' using errcode='22023'; end if;

  /* said before the row is written, so the Party reads a reason and not a
     constraint name */
  if exists (
    select 1 from public.aym_party_forms f
     where f.organization_id=p_organization_id and f.party_ref=p_party_ref
       and f.form_type=p_form_type and f.status in ('pending','reviewing')
  ) then
    raise exception 'An application of this kind is already waiting for a decision.' using errcode='23505';
  end if;

  v_year := extract(year from now())::int;
  insert into public.aym_party_form_counters as c (organization_id, yr, seq)
    values (p_organization_id, v_year, 1)
    on conflict (organization_id, yr) do update set seq = c.seq + 1
    returning c.seq into v_seq;
  v_number := 'AYM-' || (case p_form_type when 'loan_application' then 'LN' else 'GC' end)
              || '-' || v_year::text || '-' || lpad(v_seq::text, 4, '0');

  insert into public.aym_party_forms
    (organization_id,sync_key,party_ref,submitted_by,party_name,party_email,form_type,payload,form_number)
    values(p_organization_id,p_sync_key,p_party_ref,(select auth.uid()),party_name,verified_email,p_form_type,p_payload,v_number)
    returning id into form_id;
  return form_id;
end;
$$;
revoke all on function public.aym_submit_party_form(uuid,text,text,text,jsonb) from public, anon;
grant execute on function public.aym_submit_party_form(uuid,text,text,text,jsonb) to authenticated;

/* ---- 5. the Party takes his application back ----------------------------- */

create or replace function public.aym_withdraw_party_form(
  p_organization_id uuid,
  p_form_id uuid
)
 returns jsonb
 language plpgsql
 security definer
 set search_path = ''
as $$
declare
  verified_email text;
  me public.aym_org_members%rowtype;
  app public.aym_party_forms%rowtype;
begin
  verified_email := public.aym_verified_email();
  if verified_email is null then
    raise exception 'Verified email sign-in required.' using errcode = '42501';
  end if;
  if p_organization_id is null or p_form_id is null then
    raise exception 'Invalid application.' using errcode = '22023';
  end if;

  /* the caller must be the Party the application belongs to - an active party
     membership of this ledger, on the same party_ref, with the verified email
     the projection was written for */
  select m.* into me
    from public.aym_org_members m
   where m.organization_id = p_organization_id
     and m.auth_user_id = (select auth.uid())
     and m.role = 'party'
     and m.is_active
   limit 1;

  select f.* into app
    from public.aym_party_forms f
   where f.id = p_form_id
     and f.organization_id = p_organization_id
     and f.party_ref = me.party_ref
     and f.party_email = verified_email
   for update;

  if app.id is null then
    raise exception 'That application is not yours.' using errcode = '42501';
  end if;
  if app.status not in ('pending', 'reviewing') then
    raise exception 'This application is already closed.' using errcode = '22023';
  end if;

  update public.aym_party_forms
     set status = 'withdrawn'
   where id = app.id;

  return jsonb_build_object('ok', true, 'status', 'withdrawn', 'form_number', app.form_number);
end;
$$;
revoke all on function public.aym_withdraw_party_form(uuid, uuid) from public, anon;
grant execute on function public.aym_withdraw_party_form(uuid, uuid) to authenticated;

/* ---- 6. the Party reads his own trail ------------------------------------ */

create or replace function public.aym_my_party_form_trail(
  p_organization_id uuid
)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path = ''
as $$
declare
  verified_email text;
begin
  verified_email := public.aym_verified_email();
  if verified_email is null then
    raise exception 'Verified email sign-in required.' using errcode = '42501';
  end if;
  if p_organization_id is null then
    raise exception 'Invalid ledger.' using errcode = '22023';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'form_id', e.form_id,
             'status', e.status,
             'note', e.admin_note,
             'actor', e.actor_name,
             'role', e.actor_role,
             'at', e.created_at
           ) order by e.created_at)
      from (
        select ev.*
          from public.aym_party_form_events ev
          join public.aym_party_forms f on f.id = ev.form_id
          join public.aym_party_portal pp
            on pp.organization_id = f.organization_id
           and pp.sync_key = f.sync_key
           and pp.party_ref = f.party_ref
           and pp.email = verified_email
         where ev.organization_id = p_organization_id
         order by ev.created_at desc
         limit 1000
      ) e
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.aym_my_party_form_trail(uuid) from public, anon;
grant execute on function public.aym_my_party_form_trail(uuid) to authenticated;

commit;
