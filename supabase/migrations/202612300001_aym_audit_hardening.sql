-- Forward-only audit hardening for public.aym_book_loan:
--   1. Clamp p_exception_reason length to 500 characters.
--   2. Validate slab terms (totalInstallments, installmentAmount, fileCharge, penaltyPercent)
--      against the matched loanPlans entry when specified on the slab.
--   3. Guard comNo digit extraction against 32-bit int overflow (>9 digits).
--   4. Prefer structured paymentType over Gujarati remarks text when identifying penalties.
begin;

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
  v_cloud text := lower(btrim(coalesce(p_form ->> 'cloudFormId', '')));
  v_cloud_arg text := lower(btrim(coalesce(p_form ->> 'cloudFormId', '')));
  v_record_cloud text := lower(btrim(coalesce(p_record ->> 'cloudFormId', '')));
  v_entry_cloud text := lower(btrim(coalesce(p_entry ->> 'cloudFormId', '')));
  v_application uuid := p_party_form_id;
  v_amount numeric;
  v_plan jsonb;
  v_plan_inst numeric;
  v_plan_inst_amt numeric;
  v_plan_file_chg numeric;
  v_plan_pen_pct numeric;
  v_rec_inst numeric;
  v_rec_inst_amt numeric;
  v_rec_file_chg numeric;
  v_rec_pen_pct numeric;
  v_required_guarantors int;
  v_named_guarantors int;
  v_exc text := left(btrim(coalesce(p_exception_reason, '')), 500);
  v_active record;
  v_blob_max int := 0;
  v_client_digits text := '';
  v_client_num int := 0;
  v_seed int;
  v_seq int;
  v_com_no text;
  v_now_text text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_existing_rec jsonb;
  v_existing_ent jsonb;
  v_existing_form jsonb;
  v_existing_id text;
  v_found_id text;
  v_i int;
  v_found int := -1;
  v_arr jsonb;
  v_void boolean := false;
  v_deleted jsonb;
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
       and m.role = 'admin' and m.is_active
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

  if v_application is not null and v_cloud_arg = 'x' then v_cloud_arg := ''; end if;
  if v_cloud_arg <> '' and v_cloud_arg !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Invalid loan application ID.' using errcode = '22023';
  end if;
  if v_application is null and v_cloud_arg <> '' then v_application := v_cloud_arg::uuid; end if;
  if v_application is not null then
    v_cloud := v_application::text;
    if (v_cloud_arg <> '' and v_cloud_arg <> v_cloud)
       or (v_record_cloud <> '' and v_record_cloud <> v_cloud)
       or (v_entry_cloud <> '' and v_entry_cloud <> v_cloud) then
      raise exception 'Loan rows refer to different applications.' using errcode = '22023';
    end if;
    v_rec := v_rec || jsonb_build_object('cloudFormId', v_cloud);
    v_ent := v_ent || jsonb_build_object('cloudFormId', v_cloud);
    v_form := v_form || jsonb_build_object('cloudFormId', v_cloud);
  elsif v_record_cloud <> '' or v_entry_cloud <> '' then
    raise exception 'Loan application ID is missing from the form.' using errcode = '22023';
  end if;

  if v_application is not null then
    select f.* into doc from public.aym_party_forms f
     where f.id = v_application and f.organization_id = p_organization_id for update;
    if doc.id is null then
      select t into v_deleted from public.aym_cloud_ledger_snapshots s, jsonb_array_elements(coalesce(s.data -> 'loanTombstones','[]'::jsonb)) t
       where s.organization_id=p_organization_id and t ->> 'kind'='application' and lower(coalesce(t ->> 'id',''))=v_cloud
       order by (s.sync_key=v_sync) desc, s.updated_at desc limit 1;
      if v_deleted is not null then
        return jsonb_build_object('ok',true,'already',true,'voided',true,'deleted',true,'snapshot_missing',true,'com_no','','record_id','',
          'entry_id',coalesce(v_deleted ->> 'entryId',''),'form_id','');
      end if;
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
  select s.data into v_data from public.aym_cloud_ledger_snapshots s
   where s.organization_id = p_organization_id and s.sync_key = v_sync for update;
  if v_data is null then
    raise exception 'Ledger snapshot not found.' using errcode = '22023';
  end if;
  if v_application is not null then
    select t into v_deleted from jsonb_array_elements(coalesce(v_data -> 'loanTombstones','[]'::jsonb)) t
     where t ->> 'kind'='application' and lower(coalesce(t ->> 'id',''))=v_cloud limit 1;
    if v_deleted is not null then
      return jsonb_build_object('ok',true,'already',true,'voided',true,'deleted',true,'snapshot_missing',true,'com_no','','record_id','',
        'entry_id',coalesce(v_deleted ->> 'entryId',''),'form_id','');
    end if;
  end if;

  if v_application is not null then
    select ff into v_existing_form
      from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) ff
     where jsonb_typeof(ff) = 'object'
       and lower(btrim(coalesce(ff ->> 'cloudFormId', ''))) = v_cloud
       and (lower(btrim(coalesce(ff ->> 'status', ''))) in ('accepted', 'void') or coalesce(ff ->> 'voided', 'false') = 'true')
     order by
       (case when coalesce(ff ->> 'voided', 'false') = 'true' or lower(btrim(coalesce(ff ->> 'status', ''))) = 'void' then 1 else 0 end
        + case when exists (
            select 1 from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) rr
             where rr ->> 'id' = ff ->> 'moduleRecordId'
               and (coalesce(rr ->> 'voided', 'false') = 'true' or lower(btrim(coalesce(rr ->> 'status', ''))) = 'void')
          ) then 1 else 0 end
        + case when exists (
            select 1 from jsonb_array_elements(coalesce(v_data -> 'entries', '[]'::jsonb)) ee
             where ee ->> 'id' = ff ->> 'entryId'
               and (coalesce(ee ->> 'voided', 'false') = 'true' or lower(btrim(coalesce(ee ->> 'status', ''))) = 'void')
          ) then 1 else 0 end),
       (case when coalesce(ff ->> 'moduleRecordId', '') <> '' and coalesce(ff ->> 'entryId', '') <> '' then 0
             when coalesce(ff ->> 'moduleRecordId', '') <> '' or coalesce(ff ->> 'entryId', '') <> '' then 1 else 2 end),
       coalesce(nullif(ff ->> 'acceptedAt', ''), nullif(ff ->> 'createdAt', ''), ''), coalesce(ff ->> 'id', '')
     limit 1;
    if v_existing_form is not null then
      v_existing_id := coalesce(v_existing_form ->> 'moduleRecordId', '');
      v_found_id := coalesce(v_existing_form ->> 'entryId', '');
      select rr into v_existing_rec from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) rr
       where (v_existing_id <> '' and rr ->> 'id' = v_existing_id) or (v_existing_form ->> 'id' <> '' and rr ->> 'loanFormId' = v_existing_form ->> 'id')
         or (v_found_id <> '' and rr ->> 'expenseEntryId' = v_found_id)
       order by (case when rr ->> 'id' = v_existing_id then 0 when rr ->> 'loanFormId' = v_existing_form ->> 'id' then 1 else 2 end) limit 1;
      if v_existing_rec is not null then v_existing_id := coalesce(v_existing_rec ->> 'id', v_existing_id); end if;
      select ee into v_existing_ent from jsonb_array_elements(coalesce(v_data -> 'entries', '[]'::jsonb)) ee
       where (v_found_id <> '' and ee ->> 'id' = v_found_id) or (v_existing_rec ->> 'expenseEntryId' <> '' and ee ->> 'id' = v_existing_rec ->> 'expenseEntryId')
         or (v_existing_id <> '' and ee ->> 'linkedRecordId' = v_existing_id) or (v_existing_form ->> 'id' <> '' and ee ->> 'loanFormId' = v_existing_form ->> 'id')
       order by (case when ee ->> 'id' = v_found_id then 0 when ee ->> 'id' = v_existing_rec ->> 'expenseEntryId' then 1
         when ee ->> 'linkedRecordId' = v_existing_id then 2 else 3 end) limit 1;
      if v_existing_rec is null and coalesce(v_existing_ent ->> 'linkedRecordId', '') <> '' then
        select rr into v_existing_rec from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) rr
         where rr ->> 'id' = v_existing_ent ->> 'linkedRecordId' limit 1;
      end if;
    end if;

    if v_existing_rec is null then
      select rr into v_existing_rec from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) rr
       where jsonb_typeof(rr) = 'object' and lower(btrim(coalesce(rr ->> 'cloudFormId', ''))) = v_cloud
         and (v_existing_form is null or coalesce(rr ->> 'loanFormId', '') = '' or rr ->> 'loanFormId' = v_existing_form ->> 'id')
       order by (case when coalesce(rr ->> 'voided', 'false') = 'true' or lower(btrim(coalesce(rr ->> 'status', ''))) = 'void'
          or exists (select 1 from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) ff
            where (ff ->> 'id' = rr ->> 'loanFormId' or ff ->> 'moduleRecordId' = rr ->> 'id')
              and (coalesce(ff ->> 'voided', 'false') = 'true' or lower(btrim(coalesce(ff ->> 'status', ''))) = 'void'))
          or exists (select 1 from jsonb_array_elements(coalesce(v_data -> 'entries', '[]'::jsonb)) ee
            where (ee ->> 'id' = rr ->> 'expenseEntryId' or ee ->> 'linkedRecordId' = rr ->> 'id')
              and (coalesce(ee ->> 'voided', 'false') = 'true' or lower(btrim(coalesce(ee ->> 'status', ''))) = 'void'))
          then 1 else 0 end), coalesce(nullif(rr ->> 'createdAt', ''), ''), coalesce(rr ->> 'id', '') limit 1;
      if v_existing_rec is not null then
        if v_existing_form is null then
          select ff into v_existing_form from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) ff
           where ff ->> 'id' = v_existing_rec ->> 'loanFormId' or ff ->> 'moduleRecordId' = v_existing_rec ->> 'id'
           order by (case when coalesce(ff ->> 'status', '') = 'accepted' then 0 else 1 end), coalesce(ff ->> 'id', '') limit 1;
        end if;
        if v_existing_ent is null then
          select ee into v_existing_ent from jsonb_array_elements(coalesce(v_data -> 'entries', '[]'::jsonb)) ee
           where ee ->> 'id' = v_existing_rec ->> 'expenseEntryId' or ee ->> 'linkedRecordId' = v_existing_rec ->> 'id'
           order by (case when ee ->> 'id' = v_existing_rec ->> 'expenseEntryId' then 0 else 1 end), coalesce(ee ->> 'id', '') limit 1;
        end if;
      end if;
    end if;

    if v_existing_ent is null then
      select ee into v_existing_ent from jsonb_array_elements(coalesce(v_data -> 'entries', '[]'::jsonb)) ee
       where jsonb_typeof(ee) = 'object' and lower(btrim(coalesce(ee ->> 'cloudFormId', ''))) = v_cloud
         and (v_existing_form is null or coalesce(ee ->> 'loanFormId', '') = '' or ee ->> 'loanFormId' = v_existing_form ->> 'id')
         and (v_existing_rec is null or coalesce(ee ->> 'linkedRecordId', '') = '' or ee ->> 'linkedRecordId' = v_existing_rec ->> 'id')
       order by (case when coalesce(ee ->> 'voided', 'false') = 'true' or lower(btrim(coalesce(ee ->> 'status', ''))) = 'void'
          or exists (select 1 from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) ff
            where (ff ->> 'id' = ee ->> 'loanFormId' or ff ->> 'entryId' = ee ->> 'id')
              and (coalesce(ff ->> 'voided', 'false') = 'true' or lower(btrim(coalesce(ff ->> 'status', ''))) = 'void'))
          or exists (select 1 from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) rr
            where rr ->> 'id' = ee ->> 'linkedRecordId'
              and (coalesce(rr ->> 'voided', 'false') = 'true' or lower(btrim(coalesce(rr ->> 'status', ''))) = 'void'))
          then 1 else 0 end), coalesce(nullif(ee ->> 'createdAt', ''), ''), coalesce(ee ->> 'id', '') limit 1;
      if v_existing_ent is not null then
        if v_existing_rec is null then
          select rr into v_existing_rec from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) rr
           where rr ->> 'id' = v_existing_ent ->> 'linkedRecordId' limit 1;
        end if;
        if v_existing_form is null then
          select ff into v_existing_form from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) ff
           where ff ->> 'id' = v_existing_ent ->> 'loanFormId' or ff ->> 'entryId' = v_existing_ent ->> 'id' limit 1;
        end if;
      end if;
    end if;

    if v_existing_form is null and v_existing_rec is null and v_existing_ent is null and doc.applied_at is not null then
      if coalesce(doc.applied_entry_id, '') <> '' then
        select ee into v_existing_ent from jsonb_array_elements(coalesce(v_data -> 'entries', '[]'::jsonb)) ee
         where ee ->> 'id' = doc.applied_entry_id limit 1;
        if v_existing_ent is not null then
          select rr into v_existing_rec from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) rr
           where rr ->> 'id' = v_existing_ent ->> 'linkedRecordId' limit 1;
          select ff into v_existing_form from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) ff
           where ff ->> 'id' = v_existing_ent ->> 'loanFormId' or ff ->> 'entryId' = v_existing_ent ->> 'id' limit 1;
        end if;
      end if;
      if v_existing_form is null and v_existing_rec is null and v_existing_ent is null then
        return jsonb_build_object('ok', true, 'already', true, 'com_no', '', 'record_id', '',
          'entry_id', coalesce(doc.applied_entry_id, ''), 'form_id', '', 'snapshot_missing', true);
      end if;
    end if;
  end if;

  if v_existing_form is null and v_existing_rec is null and v_existing_ent is null then
    select rr into v_existing_rec from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) rr
     where rr ->> 'id' = v_rec_id limit 1;
    select ff into v_existing_form from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) ff
     where ff ->> 'id' = v_form_id limit 1;
    select ee into v_existing_ent from jsonb_array_elements(coalesce(v_data -> 'entries', '[]'::jsonb)) ee
     where ee ->> 'id' = v_ent_id limit 1;
    if v_existing_rec is not null or v_existing_form is not null or v_existing_ent is not null then
      if v_application is not null and (
         (v_existing_rec is not null and coalesce(v_existing_rec ->> 'cloudFormId', '') <> '' and lower(v_existing_rec ->> 'cloudFormId') <> v_cloud)
         or (v_existing_form is not null and coalesce(v_existing_form ->> 'cloudFormId', '') <> '' and lower(v_existing_form ->> 'cloudFormId') <> v_cloud)
         or (v_existing_ent is not null and coalesce(v_existing_ent ->> 'cloudFormId', '') <> '' and lower(v_existing_ent ->> 'cloudFormId') <> v_cloud)
      ) then
        raise exception 'Loan IDs already belong to another application.' using errcode = '23505';
      end if;
      if v_existing_form is not null and lower(btrim(coalesce(v_existing_form ->> 'status', ''))) not in ('accepted', 'pending', 'draft', 'void', '')
         and coalesce(v_existing_form ->> 'voided', 'false') <> 'true' then
        raise exception 'This loan form can no longer be booked.' using errcode = '22023';
      end if;
      if v_existing_form is not null and coalesce(v_existing_form ->> 'status', '') in ('pending', 'draft', '') and v_existing_rec is null and v_existing_ent is null then
        v_existing_form := null;
      end if;
      if v_application is null and v_existing_form is not null and coalesce(v_existing_form ->> 'status', '') = 'accepted' and coalesce(v_existing_form ->> 'moduleRecordId', '') = '' and v_existing_rec is null and v_existing_ent is null then
        v_existing_form := null;
      end if;
      if v_existing_rec is not null and v_existing_form is null then
        select ff into v_existing_form from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) ff
         where ff ->> 'id' = v_existing_rec ->> 'loanFormId' or ff ->> 'moduleRecordId' = v_existing_rec ->> 'id' limit 1;
      end if;
      if v_existing_ent is not null and v_existing_rec is null then
        select rr into v_existing_rec from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) rr
         where rr ->> 'id' = v_existing_ent ->> 'linkedRecordId' limit 1;
      end if;
      if v_existing_form is not null and v_existing_rec is null then
        select rr into v_existing_rec from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) rr
         where rr ->> 'id' = v_existing_form ->> 'moduleRecordId' limit 1;
      end if;
      if v_existing_form is not null and v_existing_ent is null then
        select ee into v_existing_ent from jsonb_array_elements(coalesce(v_data -> 'entries', '[]'::jsonb)) ee
         where ee ->> 'id' = v_existing_form ->> 'entryId' limit 1;
      end if;
    end if;
  end if;

  if v_existing_form is not null or v_existing_rec is not null or v_existing_ent is not null then
    v_found_id := coalesce(nullif(v_existing_ent ->> 'id', ''), nullif(v_existing_form ->> 'entryId', ''), nullif(v_existing_rec ->> 'expenseEntryId', ''), '');
    v_existing_id := coalesce(nullif(v_existing_rec ->> 'id', ''), nullif(v_existing_form ->> 'moduleRecordId', ''), nullif(v_existing_ent ->> 'linkedRecordId', ''), '');
    v_form_id := coalesce(nullif(v_existing_form ->> 'id', ''), nullif(v_existing_rec ->> 'loanFormId', ''), nullif(v_existing_ent ->> 'loanFormId', ''), '');
    v_com_no := coalesce(nullif(v_existing_rec ->> 'loanComNo', ''), nullif(v_existing_rec ->> 'comNo', ''), nullif(v_existing_form ->> 'comNo', ''), nullif(v_existing_ent ->> 'voucherNo', ''), '');
    v_void := (coalesce(v_existing_rec ->> 'voided', 'false') = 'true' or lower(btrim(coalesce(v_existing_rec ->> 'status', ''))) = 'void'
      or coalesce(v_existing_form ->> 'voided', 'false') = 'true' or lower(btrim(coalesce(v_existing_form ->> 'status', ''))) = 'void'
      or coalesce(v_existing_ent ->> 'voided', 'false') = 'true' or lower(btrim(coalesce(v_existing_ent ->> 'status', ''))) = 'void');
    if v_application is not null and v_found_id <> '' and (doc.applied_at is null or coalesce(doc.applied_entry_id, '') = '') then
      update public.aym_party_forms set applied_at = coalesce(applied_at, now()), applied_entry_id = v_found_id where id = doc.id;
    end if;
    return jsonb_build_object('ok', true, 'already', true, 'com_no', v_com_no, 'record_id', v_existing_id,
      'entry_id', v_found_id, 'form_id', v_form_id, 'voided', v_void,
      'snapshot_missing', v_existing_rec is null and v_existing_ent is null);
  end if;

  if doc.id is not null and doc.status <> 'approved' then
    raise exception 'Only an approved application can be booked.' using errcode = '22023';
  end if;
  begin v_amount := (v_rec ->> 'amount')::numeric;
  exception when others then v_amount := null; end;
  if v_amount is null or v_amount <= 0 or v_amount > 100000000 then
    raise exception 'Loan amount is invalid.' using errcode = '22023';
  end if;
  if (v_ent ->> 'amount') ~ '^-?\d+(\.\d+)?$' is false or (v_ent ->> 'amount')::numeric <> v_amount then
    raise exception 'Loan entry amount does not match the loan.' using errcode = '22023';
  end if;

  select pl into v_plan from jsonb_array_elements(coalesce(v_data -> 'loanPlans', '[]'::jsonb)) pl
   where jsonb_typeof(pl) = 'object' and (pl ->> 'amount') ~ '^-?\d+(\.\d+)?$' and (pl ->> 'amount')::numeric = v_amount limit 1;
  if v_plan is null then raise exception 'Loan slab does not match the requested amount.' using errcode = '22023'; end if;

  -- Validate slab terms whenever the slab defines them.
  if (v_plan ->> 'installments') ~ '^\d+$' and (v_rec ->> 'totalInstallments') ~ '^\d+$' then
    v_plan_inst := (v_plan ->> 'installments')::numeric;
    v_rec_inst := (v_rec ->> 'totalInstallments')::numeric;
    if v_rec_inst <> v_plan_inst then
      raise exception 'Loan installment count does not match the slab.' using errcode = '22023';
    end if;
  end if;
  if (v_plan ->> 'installmentAmount') ~ '^\d+(\.\d+)?$' and (v_rec ->> 'installmentAmount') ~ '^\d+(\.\d+)?$' then
    v_plan_inst_amt := (v_plan ->> 'installmentAmount')::numeric;
    v_rec_inst_amt := (v_rec ->> 'installmentAmount')::numeric;
    if abs(v_rec_inst_amt - v_plan_inst_amt) > 0.01 then
      raise exception 'Loan installment amount does not match the slab.' using errcode = '22023';
    end if;
  end if;
  if (v_plan ->> 'fileCharge') ~ '^\d+(\.\d+)?$' and coalesce(v_rec ->> 'fileCharge', '') ~ '^\d+(\.\d+)?$' then
    v_plan_file_chg := (v_plan ->> 'fileCharge')::numeric;
    v_rec_file_chg := (v_rec ->> 'fileCharge')::numeric;
    if abs(v_rec_file_chg - v_plan_file_chg) > 0.01 then
      raise exception 'Loan file charge does not match the slab.' using errcode = '22023';
    end if;
  end if;
  if (v_plan ->> 'penaltyPercent') ~ '^\d+(\.\d+)?$' and coalesce(v_rec ->> 'penaltyPercent', '') ~ '^\d+(\.\d+)?$' then
    v_plan_pen_pct := (v_plan ->> 'penaltyPercent')::numeric;
    v_rec_pen_pct := (v_rec ->> 'penaltyPercent')::numeric;
    if abs(v_rec_pen_pct - v_plan_pen_pct) > 0.01 then
      raise exception 'Loan penalty percent does not match the slab.' using errcode = '22023';
    end if;
  end if;

  begin v_required_guarantors := nullif(btrim(coalesce(v_plan ->> 'guarantors', '')), '')::int;
  exception when others then v_required_guarantors := null; end;
  v_required_guarantors := coalesce(v_required_guarantors, 2);
  select coalesce(sum(case when jsonb_typeof(g) = 'object' and btrim(coalesce(g ->> 'name', '')) <> '' then 1 else 0 end), 0)::int
    into v_named_guarantors from jsonb_array_elements(coalesce(v_form -> 'guarantors', '[]'::jsonb)) g;
  if v_named_guarantors < v_required_guarantors then
    raise exception 'Loan guarantor count does not match the slab.' using errcode = '22023';
  end if;

  if coalesce(v_data -> 'loanCfg' ->> 'oneLoanPerMember', '1') <> '0' then
    select * into v_active from (
      select r from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) r
       where jsonb_typeof(r) = 'object' and (r ->> 'partyId') = v_party and (r ->> 'id') <> v_rec_id
         and lower(btrim(coalesce(r ->> 'status', ''))) <> 'void' and coalesce(r ->> 'voided', 'false') <> 'true'
         and not exists (select 1 from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) ff
           where (ff ->> 'id' = r ->> 'loanFormId' or ff ->> 'moduleRecordId' = r ->> 'id')
             and (coalesce(ff ->> 'voided', 'false') = 'true' or lower(btrim(coalesce(ff ->> 'status', ''))) = 'void'))
         and (r ->> 'totalInstallments') ~ '^-?\d+(\.\d+)?$' and (r ->> 'totalInstallments')::numeric > 0
         and (r ->> 'amount') ~ '^-?\d+(\.\d+)?$'
         and (r ->> 'amount')::numeric - coalesce((
           select sum((pay ->> 'amount')::numeric) from jsonb_array_elements(coalesce(r -> 'payments', '[]'::jsonb)) pay
            where jsonb_typeof(pay) = 'object' and (pay ->> 'amount') ~ '^-?\d+(\.\d+)?$'
              and coalesce(pay ->> 'paymentType', '') <> 'penalty' and coalesce(pay ->> 'voidedBy', '') = ''
              and (nullif(btrim(coalesce(pay ->> 'paymentType', '')), '') is not null
                   or coalesce(pay ->> 'remarks', '') not like '%લોન દંડ%')), 0) > 0.005
    ) active_rec limit 1;
    if v_active.r is not null then
      if length(v_exc) = 0 then raise exception 'This member already has an active loan.' using errcode = '23505'; end if;
      v_rec := v_rec || jsonb_build_object('bookingException', coalesce(v_rec -> 'bookingException', '{}'::jsonb)
        || jsonb_build_object('reason', v_exc, 'by', (select auth.uid())::text, 'at', v_now_text));
    end if;
  end if;

  select coalesce(max(
    case
      when length(regexp_replace(coalesce(ff ->> 'comNo', ''), '\D', '', 'g')) between 1 and 9
        then (regexp_replace(coalesce(ff ->> 'comNo', ''), '\D', '', 'g'))::int
      else 0
    end
  ), 0) into v_blob_max
    from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) ff where (ff ->> 'comNo') ~ '\d';
  v_client_digits := regexp_replace(coalesce(p_client_com_no, ''), '\D', '', 'g');
  if length(v_client_digits) between 1 and 9 then v_client_num := v_client_digits::int; end if;
  v_seed := greatest(v_blob_max, v_client_num);
  insert into public.aym_loan_com_counters as c (organization_id, seq, updated_at) values (p_organization_id, v_seed + 1, now())
    on conflict (organization_id) do update set seq = c.seq + 1, updated_at = now() returning c.seq into v_seq;
  v_com_no := 'AYM-' || case when v_seq <= 9999 then lpad(v_seq::text, 4, '0') else v_seq::text end;
  if coalesce(p_client_com_no, '') <> '' and p_client_com_no <> v_com_no then
    v_rec := v_rec || jsonb_build_object('remarks', replace(coalesce(v_rec ->> 'remarks', ''), p_client_com_no, v_com_no));
    v_ent := v_ent || jsonb_build_object('remarks', replace(coalesce(v_ent ->> 'remarks', ''), p_client_com_no, v_com_no));
  end if;
  v_rec := v_rec || jsonb_build_object('loanComNo', v_com_no);
  v_ent := v_ent || jsonb_build_object('voucherNo', v_com_no);
  v_form := v_form || jsonb_build_object('comNo', v_com_no, 'status', 'accepted',
    'acceptedAt', coalesce(nullif(v_form ->> 'acceptedAt', ''), v_now_text), 'moduleRecordId', v_rec_id, 'entryId', v_ent_id);

  for v_i in 0 .. coalesce(jsonb_array_length(v_data -> 'moduleRecords'), 0) - 1 loop
    if (v_data -> 'moduleRecords' -> v_i ->> 'id') = v_rec_id then v_found := v_i; end if;
  end loop;
  v_arr := coalesce(v_data -> 'moduleRecords', '[]'::jsonb);
  if v_found >= 0 then v_arr := jsonb_set(v_arr, array[v_found::text], v_rec); else v_arr := v_arr || v_rec; end if;
  v_data := jsonb_set(v_data, '{moduleRecords}', v_arr);
  v_found := -1;
  for v_i in 0 .. coalesce(jsonb_array_length(v_data -> 'entries'), 0) - 1 loop
    if (v_data -> 'entries' -> v_i ->> 'id') = v_ent_id then v_found := v_i; end if;
  end loop;
  v_arr := coalesce(v_data -> 'entries', '[]'::jsonb);
  if v_found >= 0 then v_arr := jsonb_set(v_arr, array[v_found::text], v_ent); else v_arr := v_arr || v_ent; end if;
  v_data := jsonb_set(v_data, '{entries}', v_arr);
  v_found := -1;
  for v_i in 0 .. coalesce(jsonb_array_length(v_data -> 'loanForms'), 0) - 1 loop
    if (v_data -> 'loanForms' -> v_i ->> 'id') = v_form_id then v_found := v_i; end if;
  end loop;
  v_arr := coalesce(v_data -> 'loanForms', '[]'::jsonb);
  if v_found >= 0 then v_arr := jsonb_set(v_arr, array[v_found::text], v_form); else v_arr := v_arr || v_form; end if;
  v_data := jsonb_set(v_data, '{loanForms}', v_arr);

  update public.aym_cloud_ledger_snapshots s set data = v_data, updated_at = now(), updated_by = (select auth.uid())
   where s.organization_id = p_organization_id and s.sync_key = v_sync;
  if doc.id is not null then
    update public.aym_party_forms set applied_at = now(), applied_entry_id = v_ent_id where id = doc.id;
  end if;
  return jsonb_build_object('ok', true, 'already', false, 'com_no', v_com_no,
    'record_id', v_rec_id, 'entry_id', v_ent_id, 'form_id', v_form_id, 'voided', false);
end;
$$;

revoke all on function public.aym_book_loan(uuid, text, uuid, text, jsonb, jsonb, jsonb, text) from public, anon;
grant execute on function public.aym_book_loan(uuid, text, uuid, text, jsonb, jsonb, jsonb, text) to authenticated;

commit;
