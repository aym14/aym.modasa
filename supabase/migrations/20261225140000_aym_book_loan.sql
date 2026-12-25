-- Phase C of the loan Structure v2 (LOAN-STRUCTURE-DESIGN-GU.md): server-side
-- loan booking. One transaction: verify guards against the synced snapshot,
-- allocate the next comNo from a server counter (never reused, seeded from
-- the blob so pre-Phase-C numbers are honoured), append the loan record +
-- given entry + accepted form to the snapshot, and mark the Party
-- application applied. The row lock on the snapshot serializes bookings, so
-- two Admin devices (or a double tap) cannot book the same loan twice; a
-- repeat call with the same record id reads the first booking back.
-- The client still builds the record/entry/form objects (dates, slab maths);
-- the server no longer trusts them blindly: ids must link up, the amount
-- must be a real slab, guarantors must meet the slab count, and the
-- one-active-loan rule needs an exception reason.

begin;

create table if not exists public.aym_loan_com_counters (
  organization_id uuid not null references public.aym_organizations(id) on delete cascade,
  seq int not null default 0 check (seq >= 0),
  updated_at timestamptz not null default now(),
  primary key (organization_id)
);
alter table public.aym_loan_com_counters enable row level security;
revoke all on public.aym_loan_com_counters from public, anon, authenticated;

create or replace function public.aym_book_loan(
  p_organization_id uuid,
  p_sync_key text,
  p_party_form_id uuid,
  p_client_com_no text,
  p_record jsonb,
  p_entry jsonb,
  p_form jsonb,
  p_exception_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  doc public.aym_party_forms%rowtype;
  v_sync text := coalesce(nullif(btrim(coalesce(p_sync_key, '')), ''), 'main');
  v_data jsonb;
  v_rec jsonb := p_record;
  v_ent jsonb := p_entry;
  v_form jsonb := p_form;
  v_rec_id text := btrim(coalesce(p_record ->> 'id', ''));
  v_ent_id text := btrim(coalesce(p_entry ->> 'id', ''));
  v_form_id text := btrim(coalesce(p_form ->> 'id', ''));
  v_party text := btrim(coalesce(p_record ->> 'partyId', ''));
  v_amount numeric;
  v_plan jsonb;
  v_required_guarantors int;
  v_named_guarantors int;
  v_exc text := btrim(coalesce(p_exception_reason, ''));
  v_active record;
  v_blob_max int := 0;
  v_client_num int := 0;
  v_seed int;
  v_seq int;
  v_com_no text;
  v_now_text text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_existing jsonb;
  v_i int;
  v_found int := -1;
  v_arr jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign-in required.' using errcode = '42501';
  end if;
  if p_organization_id is null then
    raise exception 'Invalid organization.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.aym_org_members m
     where m.organization_id = p_organization_id
       and m.auth_user_id = (select auth.uid())
       and m.role = 'admin'
       and m.is_active
  ) then
    raise exception 'Only the Admin may book a loan.' using errcode = '42501';
  end if;

  if jsonb_typeof(v_rec) is distinct from 'object'
     or jsonb_typeof(v_ent) is distinct from 'object'
     or jsonb_typeof(v_form) is distinct from 'object'
     or v_rec_id = '' or v_ent_id = '' or v_form_id = '' or v_party = '' then
    raise exception 'Loan booking details are incomplete.' using errcode = '22023';
  end if;
  if coalesce(v_rec ->> 'loanFormId', '') <> v_form_id
     or coalesce(v_ent ->> 'loanFormId', '') <> v_form_id
     or coalesce(v_ent ->> 'linkedRecordId', '') <> v_rec_id
     or coalesce(v_ent ->> 'type', '') <> 'expense' then
    raise exception 'Loan booking rows do not link together.' using errcode = '22023';
  end if;
  begin v_amount := (v_rec ->> 'amount')::numeric;
  exception when others then v_amount := null; end;
  if v_amount is null or v_amount <= 0 or v_amount > 100000000 then
    raise exception 'Loan amount is invalid.' using errcode = '22023';
  end if;
  if (v_ent ->> 'amount') ~ '^-?\d+(\.\d+)?$' is false
     or (v_ent ->> 'amount')::numeric <> v_amount then
    raise exception 'Loan entry amount does not match the loan.' using errcode = '22023';
  end if;

  /* lock the application first (same order as the GC apply RPC), then the
     snapshot; bookings for one organization serialize on the snapshot row */
  if p_party_form_id is not null then
    select f.* into doc
      from public.aym_party_forms f
     where f.id = p_party_form_id and f.organization_id = p_organization_id
     for update;
    if doc.id is null then
      raise exception 'That application is not in this ledger.' using errcode = '42501';
    end if;
    if doc.form_type <> 'loan_application' then
      raise exception 'Only a loan application can be booked here.' using errcode = '22023';
    end if;
    if doc.party_ref <> v_party then
      raise exception 'Loan applicant does not match the application.' using errcode = '42501';
    end if;
    v_sync := doc.sync_key;
  end if;

  insert into public.aym_cloud_ledger_snapshots (organization_id, sync_key, data, updated_by)
  values (p_organization_id, v_sync, '{}'::jsonb, (select auth.uid()))
  on conflict (organization_id, sync_key) do nothing;
  select s.data into v_data
    from public.aym_cloud_ledger_snapshots s
   where s.organization_id = p_organization_id and s.sync_key = v_sync
   for update;
  if v_data is null then
    raise exception 'Ledger snapshot not found.' using errcode = '22023';
  end if;

  /* idempotent replay: this record (or an applied application) already booked */
  select r into v_existing
    from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) r
   where r ->> 'id' = v_rec_id
   limit 1;
  if v_existing is not null then
    if doc.id is not null and doc.applied_at is null then
      update public.aym_party_forms set applied_at = now(), applied_entry_id = v_ent_id where id = doc.id;
    end if;
    return jsonb_build_object('ok', true, 'already', true,
      'com_no', coalesce(nullif(v_existing ->> 'loanComNo', ''), nullif(v_existing ->> 'comNo', ''), p_client_com_no),
      'record_id', v_rec_id, 'entry_id', v_ent_id, 'form_id', v_form_id);
  end if;
  if doc.id is not null and doc.applied_at is not null then
    return jsonb_build_object('ok', true, 'already', true,
      'com_no', coalesce(p_client_com_no, ''),
      'record_id', v_rec_id, 'entry_id', doc.applied_entry_id, 'form_id', v_form_id);
  end if;
  if doc.id is not null and doc.status <> 'approved' then
    raise exception 'Only an approved application can be booked.' using errcode = '22023';
  end if;

  /* the blob copy of the form, when there is one, must still be bookable */
  select ff into v_existing
    from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) ff
   where ff ->> 'id' = v_form_id
   limit 1;
  if v_existing is not null then
    if coalesce(v_existing ->> 'status', '') = 'accepted'
       and coalesce(v_existing ->> 'moduleRecordId', '') <> '' then
      return jsonb_build_object('ok', true, 'already', true,
        'com_no', coalesce(nullif(v_existing ->> 'comNo', ''), p_client_com_no),
        'record_id', coalesce(v_existing ->> 'moduleRecordId', v_rec_id),
        'entry_id', coalesce(v_existing ->> 'entryId', v_ent_id), 'form_id', v_form_id);
    end if;
    if coalesce(v_existing ->> 'status', '') not in ('pending', 'draft', '') then
      raise exception 'This loan form can no longer be booked.' using errcode = '22023';
    end if;
  end if;

  /* slab + guarantor verification against the synced snapshot */
  select pl into v_plan
    from jsonb_array_elements(coalesce(v_data -> 'loanPlans', '[]'::jsonb)) pl
   where jsonb_typeof(pl) = 'object'
     and (pl ->> 'amount') ~ '^-?\d+(\.\d+)?$'
     and (pl ->> 'amount')::numeric = v_amount
   limit 1;
  if v_plan is null then
    raise exception 'Loan slab does not match the requested amount.' using errcode = '22023';
  end if;
  begin
    v_required_guarantors := nullif(btrim(coalesce(v_plan ->> 'guarantors', '')), '')::int;
  exception when others then
    v_required_guarantors := null;
  end;
  v_required_guarantors := coalesce(v_required_guarantors, 2);
  select coalesce(sum(case when jsonb_typeof(g) = 'object' and btrim(coalesce(g ->> 'name', '')) <> '' then 1 else 0 end), 0)::int
    into v_named_guarantors
    from jsonb_array_elements(coalesce(v_form -> 'guarantors', '[]'::jsonb)) g;
  if v_named_guarantors < v_required_guarantors then
    raise exception 'Loan guarantor count does not match the slab.' using errcode = '22023';
  end if;

  /* one active loan per member, with a reasoned Admin exception */
  if coalesce(v_data -> 'loanCfg' ->> 'oneLoanPerMember', '1') <> '0' then
    select * into v_active from (
      select r from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) r
       where jsonb_typeof(r) = 'object'
         and (r ->> 'partyId') = v_party
         and (r ->> 'id') <> v_rec_id
         and coalesce(r ->> 'status', '') <> 'void'
         and coalesce(r ->> 'voided', 'false') <> 'true'
         and (r ->> 'totalInstallments') ~ '^-?\d+(\.\d+)?$'
         and (r ->> 'totalInstallments')::numeric > 0
         and (r ->> 'amount') ~ '^-?\d+(\.\d+)?$'
         and (r ->> 'amount')::numeric - coalesce((
               select sum((pay ->> 'amount')::numeric)
                 from jsonb_array_elements(coalesce(r -> 'payments', '[]'::jsonb)) pay
                where jsonb_typeof(pay) = 'object'
                  and (pay ->> 'amount') ~ '^-?\d+(\.\d+)?$'
                  and coalesce(pay ->> 'paymentType', '') <> 'penalty'
                  and coalesce(pay ->> 'voidedBy', '') = ''
                  and coalesce(pay ->> 'remarks', '') not like '%લોન દંડ%'
             ), 0) > 0.005
    ) active_rec limit 1;
    if v_active.r is not null then
      if length(v_exc) = 0 then
        raise exception 'This member already has an active loan.' using errcode = '23505';
      end if;
      v_rec := v_rec || jsonb_build_object('bookingException',
        coalesce(v_rec -> 'bookingException', '{}'::jsonb)
        || jsonb_build_object('reason', v_exc,
                              'by', (select auth.uid())::text,
                              'at', v_now_text));
    end if;
  end if;

  /* server comNo: seeded from the highest number already in the snapshot
     (and the client's own, for not-yet-synced forms), then only ever +1 */
  select coalesce(max((regexp_replace(coalesce(ff ->> 'comNo', ''), '\D', '', 'g'))::int), 0)
    into v_blob_max
    from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) ff
   where (ff ->> 'comNo') ~ '\d';
  if coalesce(p_client_com_no, '') ~ '\d' then
    v_client_num := (regexp_replace(p_client_com_no, '\D', '', 'g'))::int;
  end if;
  v_seed := greatest(v_blob_max, v_client_num);
  insert into public.aym_loan_com_counters as c (organization_id, seq, updated_at)
    values (p_organization_id, v_seed + 1, now())
    on conflict (organization_id) do update set seq = c.seq + 1, updated_at = now()
    returning c.seq into v_seq;
  v_com_no := 'AYM-' || case when v_seq <= 9999 then lpad(v_seq::text, 4, '0') else v_seq::text end;

  /* stamp the server number everywhere the client number was written */
  if coalesce(p_client_com_no, '') <> '' and p_client_com_no <> v_com_no then
    v_rec := v_rec || jsonb_build_object('remarks', replace(coalesce(v_rec ->> 'remarks', ''), p_client_com_no, v_com_no));
    v_ent := v_ent || jsonb_build_object('remarks', replace(coalesce(v_ent ->> 'remarks', ''), p_client_com_no, v_com_no));
  end if;
  v_rec := v_rec || jsonb_build_object('loanComNo', v_com_no);
  v_ent := v_ent || jsonb_build_object('voucherNo', v_com_no);
  v_form := v_form || jsonb_build_object(
    'comNo', v_com_no,
    'status', 'accepted',
    'acceptedAt', coalesce(nullif(v_form ->> 'acceptedAt', ''), v_now_text),
    'moduleRecordId', v_rec_id,
    'entryId', v_ent_id);

  /* append-or-replace each row in the snapshot by id */
  for v_i in 0 .. coalesce(jsonb_array_length(v_data -> 'moduleRecords'), 0) - 1 loop
    if (v_data -> 'moduleRecords' -> v_i ->> 'id') = v_rec_id then v_found := v_i; end if;
  end loop;
  v_arr := coalesce(v_data -> 'moduleRecords', '[]'::jsonb);
  if v_found >= 0 then v_arr := jsonb_set(v_arr, array[v_found::text], v_rec);
  else v_arr := v_arr || v_rec; end if;
  v_data := jsonb_set(v_data, '{moduleRecords}', v_arr);

  v_found := -1;
  for v_i in 0 .. coalesce(jsonb_array_length(v_data -> 'entries'), 0) - 1 loop
    if (v_data -> 'entries' -> v_i ->> 'id') = v_ent_id then v_found := v_i; end if;
  end loop;
  v_arr := coalesce(v_data -> 'entries', '[]'::jsonb);
  if v_found >= 0 then v_arr := jsonb_set(v_arr, array[v_found::text], v_ent);
  else v_arr := v_arr || v_ent; end if;
  v_data := jsonb_set(v_data, '{entries}', v_arr);

  v_found := -1;
  for v_i in 0 .. coalesce(jsonb_array_length(v_data -> 'loanForms'), 0) - 1 loop
    if (v_data -> 'loanForms' -> v_i ->> 'id') = v_form_id then v_found := v_i; end if;
  end loop;
  v_arr := coalesce(v_data -> 'loanForms', '[]'::jsonb);
  if v_found >= 0 then v_arr := jsonb_set(v_arr, array[v_found::text], v_form);
  else v_arr := v_arr || v_form; end if;
  v_data := jsonb_set(v_data, '{loanForms}', v_arr);

  update public.aym_cloud_ledger_snapshots s
     set data = v_data, updated_at = now(), updated_by = (select auth.uid())
   where s.organization_id = p_organization_id and s.sync_key = v_sync;

  if doc.id is not null then
    update public.aym_party_forms
       set applied_at = now(), applied_entry_id = v_ent_id
     where id = doc.id;
  end if;

  return jsonb_build_object('ok', true, 'already', false,
    'com_no', v_com_no, 'record_id', v_rec_id, 'entry_id', v_ent_id, 'form_id', v_form_id);
end;
$$;

revoke all on function public.aym_book_loan(uuid, text, uuid, text, jsonb, jsonb, jsonb, text) from public, anon;
grant execute on function public.aym_book_loan(uuid, text, uuid, text, jsonb, jsonb, jsonb, text) to authenticated;

commit;
