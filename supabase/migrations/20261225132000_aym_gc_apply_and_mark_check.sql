-- Step 5 of the loan redesign (LOAN-NEW-PROCESS-GU.md):
--   1. aym_apply_guarantor_change: the atomic ledger apply for an approved
--      guarantor-change application. In ONE transaction it validates the
--      snapshot (one loan record owned by the applicant, one linked loan
--      form, replacement count, stale-name check, each new guarantor resolves
--      to exactly one member, never the borrower, no duplicates), rewrites
--      guarantors on BOTH the loan form and the loan record, marks the
--      application applied, and returns. This is the transactional path the
--      202612060008 guard demanded before a guarantor change may be marked.
--      Eligibility heuristics (50% paid etc.) stay a client/Admin-review
--      concern exactly as in guarantor-atomic-core.js; identity and shape
--      are re-verified here against the locked snapshot.
--   2. The 202612060008 guard trigger now also accepts updates carrying the
--      transaction-local setting aym.internal_gc_apply='1', which only the
--      RPC above sets. Every other path still fails closed (55000).
--   3. aym_mark_party_form_applied now verifies the entry really exists in
--      the synced snapshot before marking a loan application posted, so a
--      mark can never advertise a loan the ledger does not contain. A mark
--      attempted before the push lands is refused and the existing
--      "tap Post again" repair path completes it once the entry synced.

begin;

/* ---- 1. guard trigger: fail closed except for the atomic RPC ------------- */
create or replace function public.aym_guard_guarantor_applied_mark()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.form_type = 'guarantor_change'
     and (new.applied_at is distinct from old.applied_at
          or new.applied_entry_id is distinct from old.applied_entry_id)
     and coalesce(current_setting('aym.internal_gc_apply', true), '') <> '1' then
    raise exception 'Guarantor ledger application requires an atomic ledger transaction.'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

/* ---- 2. the atomic guarantor-change apply -------------------------------- */
create or replace function public.aym_apply_guarantor_change(
  p_organization_id uuid,
  p_form_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  doc public.aym_party_forms%rowtype;
  v_data jsonb;
  fd jsonb;
  v_rec jsonb; v_rec_idx int := -1;
  v_form jsonb; v_form_idx int := -1;
  v_old jsonb; v_new jsonb; v_current jsonb; v_rebuilt jsonb;
  v_sel int[] := '{}';
  v_seen text[] := '{}';
  v_i int; v_j int; v_repl int := 0;
  v_cand jsonb; v_cand_party jsonb; v_cand_id text; v_cand_count int;
  v_has_id boolean;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign-in required.' using errcode = '42501';
  end if;
  if p_organization_id is null or p_form_id is null then
    raise exception 'Invalid application.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.aym_org_members m
     where m.organization_id = p_organization_id
       and m.auth_user_id = (select auth.uid())
       and m.role = 'admin'
       and m.is_active
  ) then
    raise exception 'Only the Admin may apply a guarantor change.' using errcode = '42501';
  end if;

  select f.* into doc
    from public.aym_party_forms f
   where f.id = p_form_id and f.organization_id = p_organization_id
   for update;
  if doc.id is null then
    raise exception 'That application is not in this ledger.' using errcode = '42501';
  end if;
  if doc.form_type <> 'guarantor_change' then
    raise exception 'Only a guarantor-change application can be applied here.' using errcode = '22023';
  end if;
  if doc.applied_at is not null then
    return jsonb_build_object('ok', true, 'already', true,
      'form_number', doc.form_number, 'applied_at', doc.applied_at,
      'entry_id', doc.applied_entry_id);
  end if;
  if doc.status <> 'approved' then
    raise exception 'Only an approved application can be applied.' using errcode = '22023';
  end if;

  select s.data into v_data
    from public.aym_cloud_ledger_snapshots s
   where s.organization_id = p_organization_id and s.sync_key = doc.sync_key
   for update;
  if v_data is null then
    raise exception 'Ledger snapshot not found.' using errcode = '22023';
  end if;

  fd := doc.payload -> 'form_data';
  if fd is null or coalesce(fd->>'loanRecordId', '') = '' then
    raise exception 'Guarantor change details are incomplete.' using errcode = '22023';
  end if;

  /* exactly one loan record, and it must belong to the applicant */
  for v_i in 0 .. coalesce(jsonb_array_length(v_data->'moduleRecords'), 0) - 1 loop
    if (v_data->'moduleRecords'->v_i->>'id') = (fd->>'loanRecordId') then
      if v_rec_idx >= 0 then
        raise exception 'Guarantor loan record is ambiguous.' using errcode = '22023';
      end if;
      v_rec_idx := v_i; v_rec := v_data->'moduleRecords'->v_i;
    end if;
  end loop;
  if v_rec is null or coalesce(v_rec->>'partyId', '') <> doc.party_ref then
    raise exception 'Guarantor loan record does not belong to the applicant.' using errcode = '42501';
  end if;

  /* exactly one linked loan form */
  for v_i in 0 .. coalesce(jsonb_array_length(v_data->'loanForms'), 0) - 1 loop
    if (coalesce(fd->>'loanFormId', '') <> '' and (v_data->'loanForms'->v_i->>'id') = (fd->>'loanFormId'))
       or (coalesce(fd->>'loanFormId', '') = '' and (v_data->'loanForms'->v_i->>'moduleRecordId') = (v_rec->>'id')) then
      if v_form_idx >= 0 then
        raise exception 'Linked loan form is ambiguous.' using errcode = '22023';
      end if;
      v_form_idx := v_i; v_form := v_data->'loanForms'->v_i;
    end if;
  end loop;
  if v_form is null or coalesce(v_form->>'moduleRecordId', '') <> (v_rec->>'id') then
    raise exception 'Linked loan form not found.' using errcode = '22023';
  end if;

  v_old := coalesce(fd->'oldGuarantors', '[]'::jsonb);
  v_new := coalesce(fd->'newGuarantors', '[]'::jsonb);
  for v_i in 0 .. coalesce(jsonb_array_length(v_old), 0) - 1 loop
    if coalesce(v_old->v_i->'replace', 'false'::jsonb) = 'true'::jsonb then
      v_sel := v_sel || v_i;
    end if;
  end loop;
  if coalesce(array_length(v_sel, 1), 0) = 0
     or coalesce(array_length(v_sel, 1), 0) <> jsonb_array_length(v_new) then
    raise exception 'Guarantor replacement count mismatch.' using errcode = '22023';
  end if;

  v_current := coalesce(v_form->'guarantors', '[]'::jsonb);
  if jsonb_array_length(v_current) <> jsonb_array_length(v_old) then
    raise exception 'Guarantor list changed since submission.' using errcode = '22023';
  end if;

  v_rebuilt := '[]'::jsonb;
  for v_i in 0 .. jsonb_array_length(v_current) - 1 loop
    if v_i = any (v_sel) then
      v_repl := v_repl + 1;
      v_cand := v_new->(v_repl - 1);
      if lower(btrim(regexp_replace(coalesce(v_current->v_i->>'name', ''), '\s+', ' ', 'g')))
           <> lower(btrim(regexp_replace(coalesce(v_old->v_i->>'name', ''), '\s+', ' ', 'g'))) then
        raise exception 'Guarantor list changed since submission.' using errcode = '22023';
      end if;
      v_has_id := coalesce(nullif(btrim(coalesce(v_cand->>'partyId', '')), ''), '') <> '';
      v_cand_party := null; v_cand_count := 0;
      for v_j in 0 .. coalesce(jsonb_array_length(v_data->'parties'), 0) - 1 loop
        if (v_has_id and (v_data->'parties'->v_j->>'id') = (v_cand->>'partyId'))
           or (not v_has_id and lower(btrim(regexp_replace(coalesce(v_data->'parties'->v_j->>'name', ''), '\s+', ' ', 'g')))
                = lower(btrim(regexp_replace(coalesce(v_cand->>'name', ''), '\s+', ' ', 'g')))
               and coalesce(v_cand->>'name', '') <> '') then
          v_cand_count := v_cand_count + 1;
          v_cand_party := v_data->'parties'->v_j;
        end if;
      end loop;
      if v_cand_count <> 1 or v_cand_party is null then
        raise exception 'New guarantor does not match exactly one member.' using errcode = '22023';
      end if;
      v_cand_id := v_cand_party->>'id';
      if v_cand_id = (v_rec->>'partyId') then
        raise exception 'Borrower cannot be a guarantor.' using errcode = '22023';
      end if;
      if v_cand_id = any (v_seen) then
        raise exception 'Duplicate new guarantor.' using errcode = '22023';
      end if;
      v_seen := v_seen || v_cand_id;
      v_rebuilt := v_rebuilt || jsonb_build_object(
        'name', v_cand_party->>'name',
        'mobile', coalesce(nullif(v_cand->>'mobile', ''), v_cand_party->>'mobile', ''),
        'address', coalesce(v_cand->>'address', ''),
        'partyId', v_cand_id);
    else
      v_rebuilt := v_rebuilt || (v_current->v_i);
    end if;
  end loop;

  v_form := jsonb_set(v_form, '{guarantors}', v_rebuilt);
  v_rec := jsonb_set(v_rec, '{guarantors}', v_rebuilt);
  v_data := jsonb_set(v_data, array['loanForms', v_form_idx::text], v_form);
  v_data := jsonb_set(v_data, array['moduleRecords', v_rec_idx::text], v_rec);
  update public.aym_cloud_ledger_snapshots
     set data = v_data, updated_at = now()
   where organization_id = p_organization_id and sync_key = doc.sync_key;

  perform set_config('aym.internal_gc_apply', '1', true);
  update public.aym_party_forms
     set applied_at = now(), applied_entry_id = 'gc:' || (v_rec->>'id')
   where id = doc.id
  returning * into doc;

  return jsonb_build_object('ok', true, 'already', false,
    'form_number', doc.form_number, 'applied_at', doc.applied_at,
    'entry_id', doc.applied_entry_id, 'record_id', v_rec->>'id');
end;
$$;
revoke all on function public.aym_apply_guarantor_change(uuid, uuid) from public, anon;
grant execute on function public.aym_apply_guarantor_change(uuid, uuid) to authenticated;

/* ---- 3. mark-applied now verifies the entry exists in the snapshot ------- */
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
  v_data jsonb;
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

  /* Guarantor changes never travel this road — fail closed here too, so the
     refusal is the same 55000 the guard trigger raises, entry or no entry. */
  if doc.form_type = 'guarantor_change' then
    raise exception 'Guarantor ledger application requires an atomic ledger transaction.'
      using errcode = '55000';
  end if;

  /* Step 5: the entry must really be in the synced snapshot. A mark fired
     before the push landed is refused; the client's repair tap completes it. */
  select s.data into v_data
    from public.aym_cloud_ledger_snapshots s
   where s.organization_id = p_organization_id and s.sync_key = doc.sync_key;
  if v_data is null or not exists (
    select 1 from jsonb_array_elements(coalesce(v_data->'entries', '[]'::jsonb)) e
     where e->>'id' = clean_id
  ) then
    raise exception 'Ledger entry not found in the snapshot.' using errcode = '22023';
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

commit;
