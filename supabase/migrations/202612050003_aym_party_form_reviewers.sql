-- Who may review a Party's loan or guarantor application.
--
-- Until now only an active `admin` membership could read or decide a form, so the
-- Admin had to do every review himself. A ledger is usually run by more than one
-- person - a president, a treasurer - and the Admin should be able to hand the
-- reviewing job to one of them without handing over the books.
--
-- The appointment is a flag on the membership the person already has, not a new
-- role and not a new login door: a reviewer signs in exactly like the Party he
-- already is, and the flag says what else he may see. That keeps the ledger
-- closed to him (aym_cloud_ledger_snapshots stays admin-only) while every
-- application of the ledger becomes readable and decidable.
--
-- Nothing here widens what a Party can do with his own data: his own-form policy
-- is untouched, and these two policies are additive.

begin;

alter table public.aym_org_members
  add column if not exists can_review boolean not null default false;

/* the decision carries the name of the person who made it, so the Party reads a
   decision made by a person and not by "the system" */
alter table public.aym_party_forms
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null;
alter table public.aym_party_forms
  add column if not exists reviewed_by_name text;
alter table public.aym_party_forms
  add column if not exists reviewed_at timestamp with time zone;

drop policy if exists aym_party_forms_reviewer_read on public.aym_party_forms;
create policy aym_party_forms_reviewer_read on public.aym_party_forms
  for select to authenticated
  using (exists (
    select 1 from public.aym_org_members m
     where m.organization_id = aym_party_forms.organization_id
       and m.auth_user_id = (select auth.uid())
       and m.is_active
       and (m.role = 'admin' or m.can_review)
  ));

drop policy if exists aym_party_forms_reviewer_decide on public.aym_party_forms;
create policy aym_party_forms_reviewer_decide on public.aym_party_forms
  for update to authenticated
  using (exists (
    select 1 from public.aym_org_members m
     where m.organization_id = aym_party_forms.organization_id
       and m.auth_user_id = (select auth.uid())
       and m.is_active
       and (m.role = 'admin' or m.can_review)
  ))
  with check (exists (
    select 1 from public.aym_org_members m
     where m.organization_id = aym_party_forms.organization_id
       and m.auth_user_id = (select auth.uid())
       and m.is_active
       and (m.role = 'admin' or m.can_review)
  ));

/* ---- what may the caller review? --------------------------------------------
   The Party page asks this once, with the Party's own token, and shows the
   review tile only when the answer is yes. SECURITY DEFINER so a Party never has
   to read the membership table directly. */
create or replace function public.aym_my_review_scope()
 returns jsonb
 language sql
 stable
 security definer
 set search_path = ''
as $$
  select coalesce(
    jsonb_build_object(
      'organization_id', m.organization_id,
      'party_ref', m.party_ref,
      'role', m.role,
      'can_review', (m.role = 'admin' or m.can_review)
    ),
    '{}'::jsonb
  )
  from public.aym_org_members m
  where m.auth_user_id = (select auth.uid())
    and m.is_active
    and (m.role = 'admin' or m.can_review)
  order by (m.role = 'admin') desc, m.can_review desc
  limit 1;
$$;
revoke all on function public.aym_my_review_scope() from public, anon;
grant execute on function public.aym_my_review_scope() to authenticated;

/* ---- the Admin's side: appoint and withdraw ------------------------------- */
create or replace function public.aym_set_party_reviewer(
  p_organization_id uuid,
  p_contact text,
  p_on boolean default true
)
 returns jsonb
 language plpgsql
 security definer
 set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  contact text := btrim(coalesce(p_contact, ''));
  digits text;
  mail text;
  portal public.aym_party_portal%rowtype;
  target public.aym_org_members%rowtype;
  party_name text;
begin
  if me is null then raise exception 'Sign in required.' using errcode = '42501'; end if;
  if p_organization_id is null then raise exception 'Ledger not given.' using errcode = '22023'; end if;
  if not exists (
    select 1 from public.aym_org_members a
     where a.organization_id = p_organization_id
       and a.auth_user_id = me
       and a.role = 'admin'
       and a.is_active
  ) then
    raise exception 'Only an active Admin of this ledger may appoint a reviewer.' using errcode = '42501';
  end if;
  if contact = '' then raise exception 'Mobile or email is required.' using errcode = '22023'; end if;

  if position('@' in contact) > 0 then
    mail := lower(contact);
  else
    digits := right(regexp_replace(contact, '\D', '', 'g'), 10);
    if length(digits) <> 10 then raise exception 'Enter a 10 digit mobile.' using errcode = '22023'; end if;
  end if;

  select pp.* into portal
    from public.aym_party_portal pp
   where pp.organization_id = p_organization_id
     and (
       (mail is not null and lower(btrim(pp.email)) = mail)
       or (digits is not null and exists (
             select 1 from jsonb_array_elements(coalesce(pp.data->'parties', '[]'::jsonb)) p
              where right(regexp_replace(coalesce(p->>'mobile', ''), '\D', '', 'g'), 10) = digits
           ))
     )
   limit 1;

  if portal.party_ref is null then
    raise exception 'No Party of this ledger matches that mobile or email.' using errcode = '22023';
  end if;

  select m.* into target
    from public.aym_org_members m
   where m.organization_id = p_organization_id
     and m.party_ref = portal.party_ref
     and m.role = 'party'
     and m.is_active
   limit 1;

  if target.auth_user_id is null then
    raise exception 'That Party has no sign-in account yet. Send him the registration link first.' using errcode = '22023';
  end if;

  update public.aym_org_members
     set can_review = coalesce(p_on, true)
   where organization_id = target.organization_id
     and auth_user_id = target.auth_user_id;

  select coalesce(p->>'name', '') into party_name
    from jsonb_array_elements(coalesce(portal.data->'parties', '[]'::jsonb)) p
   where p->>'id' = portal.party_ref
   limit 1;

  return jsonb_build_object('ok', true, 'party_ref', target.party_ref,
                            'name', coalesce(party_name, ''),
                            'can_review', coalesce(p_on, true));
end;
$$;
revoke all on function public.aym_set_party_reviewer(uuid, text, boolean) from public, anon;
grant execute on function public.aym_set_party_reviewer(uuid, text, boolean) to authenticated;

create or replace function public.aym_list_reviewers(p_organization_id uuid)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  rows jsonb;
begin
  if me is null then raise exception 'Sign in required.' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.aym_org_members a
     where a.organization_id = p_organization_id
       and a.auth_user_id = me
       and a.role = 'admin'
       and a.is_active
  ) then
    raise exception 'Only an active Admin of this ledger may read this list.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(row_json order by row_json->>'name'), '[]'::jsonb) into rows
    from (
      select jsonb_build_object(
               'party_ref', m.party_ref,
               'name', coalesce((
                 select coalesce(p->>'name', '')
                   from public.aym_party_portal pp,
                        jsonb_array_elements(coalesce(pp.data->'parties', '[]'::jsonb)) p
                  where pp.organization_id = m.organization_id
                    and pp.party_ref = m.party_ref
                    and p->>'id' = m.party_ref
                  limit 1
               ), ''),
               'email', coalesce((
                 select pp.email from public.aym_party_portal pp
                  where pp.organization_id = m.organization_id
                    and pp.party_ref = m.party_ref
                  limit 1
               ), ''),
               'can_review', m.can_review
             ) as row_json
        from public.aym_org_members m
       where m.organization_id = p_organization_id
         and m.role = 'party'
         and m.is_active
         and (m.can_review or exists (
               select 1 from public.aym_party_forms f
                where f.organization_id = m.organization_id
                  and f.party_ref = m.party_ref
                  and f.reviewed_by = m.auth_user_id
             ))
    ) s;

  return coalesce(rows, '[]'::jsonb);
end;
$$;
revoke all on function public.aym_list_reviewers(uuid) from public, anon;
grant execute on function public.aym_list_reviewers(uuid) to authenticated;

/* the decision stamps itself: who decided and when, taken from the token that
   made the call, so a client cannot claim to be someone else */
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
  new.reviewed_by := (select auth.uid());
  new.reviewed_at := now();
  select coalesce((
    select p->>'name'
      from public.aym_party_portal pp,
           jsonb_array_elements(coalesce(pp.data->'parties', '[]'::jsonb)) p
     where pp.organization_id = m.organization_id
       and pp.party_ref = m.party_ref
       and p->>'id' = m.party_ref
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

drop trigger if exists aym_party_forms_stamp_review on public.aym_party_forms;
create trigger aym_party_forms_stamp_review
  before update on public.aym_party_forms
  for each row execute function public.aym_stamp_party_form_review();

commit;
