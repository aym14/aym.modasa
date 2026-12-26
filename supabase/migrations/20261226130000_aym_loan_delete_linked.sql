-- Permanent loan deletion: keep only internal row/application identifiers.
-- The snapshot trigger also sanitizes stale copies from older devices. Shared
-- cloud IDs and voucher numbers are never row links; distinct active legacy
-- copies are preserved. No live operation is performed by editing this file.
begin;

create or replace function public.aym_loan_delete_flag(p_row jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_row) is distinct from 'object' then false else
    coalesce(p_row ->> 'voided', '') in ('true','1')
    or coalesce(p_row ->> 'deleted', '') in ('true','1')
    or coalesce(p_row ->> 'isDeleted', '') in ('true','1')
    or nullif(btrim(coalesce(p_row ->> 'deletedAt', '')), '') is not null
    or lower(btrim(coalesce(p_row ->> 'status', ''))) in ('void','voided','cancelled','canceled','withdrawn','deleted')
  end;
$$;
revoke all on function public.aym_loan_delete_flag(jsonb) from public, anon, authenticated;
grant execute on function public.aym_loan_delete_flag(jsonb) to authenticated;

create or replace function public.aym_loan_gc_delete_flag(p_row jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_row) is distinct from 'object' then false else
    coalesce(p_row ->> 'voided', '') in ('true','1') or coalesce(p_row ->> 'deleted', '') in ('true','1')
    or coalesce(p_row ->> 'isDeleted', '') in ('true','1') or nullif(btrim(coalesce(p_row ->> 'deletedAt', '')), '') is not null
    or lower(btrim(coalesce(p_row ->> 'status', ''))) in ('void','voided','deleted') end;
$$;
revoke all on function public.aym_loan_gc_delete_flag(jsonb) from public, anon, authenticated;

create or replace function public.aym_loan_sanitize_snapshot(p_data jsonb, p_old jsonb default null)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v_data jsonb := p_data;
  v_marks jsonb := '{}'::jsonb;
  v_seeds jsonb := '{}'::jsonb;
  v_candidates jsonb := '{}'::jsonb;
  v_active jsonb := '{}'::jsonb;
  v_app_entries jsonb := '{}'::jsonb;
  v_rows jsonb;
  v jsonb;
  t jsonb;
  k text;
  id text;
  ref text;
  app text;
  at text;
  changed boolean := true;
  linked boolean;
  expense boolean;
  own boolean;
  v_now text := '1970-01-01T00:00:00.000Z';
  v_out jsonb;
  v_arr jsonb;
  p jsonb;
  has_marks boolean := false;
begin
  if jsonb_typeof(v_data) is distinct from 'object' then return v_data; end if;
  if v_data ? 'loanForms' and jsonb_typeof(v_data -> 'loanForms') is distinct from 'array' then v_data := jsonb_set(v_data,'{loanForms}','[]'::jsonb,true); end if;
  if v_data ? 'moduleRecords' and jsonb_typeof(v_data -> 'moduleRecords') is distinct from 'array' then v_data := jsonb_set(v_data,'{moduleRecords}','[]'::jsonb,true); end if;
  if v_data ? 'entries' and jsonb_typeof(v_data -> 'entries') is distinct from 'array' then v_data := jsonb_set(v_data,'{entries}','[]'::jsonb,true); end if;
  if v_data ? 'guarantorChangeForms' and jsonb_typeof(v_data -> 'guarantorChangeForms') is distinct from 'array' then v_data := jsonb_set(v_data,'{guarantorChangeForms}','[]'::jsonb,true); end if;
  if jsonb_typeof(p_old -> 'loanTombstones') = 'array' then
    for t in select value from jsonb_array_elements(p_old -> 'loanTombstones') loop
      if jsonb_typeof(t) is distinct from 'object' then continue; end if;
      k := coalesce(t ->> 'kind', ''); id := btrim(coalesce(t ->> 'id', ''));
      if k not in ('form','record','entry','gc','application') or id = '' then continue; end if;
      if k = 'application' then id := lower(id); if id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then continue; end if; end if;
      at := coalesce(t ->> 'deletedAt', '');
      v_marks := jsonb_set(v_marks, array[k || ':' || id], jsonb_build_object('kind', k, 'id', id, 'deletedAt', at) || case when k = 'application' and coalesce(t ->> 'entryId','') <> '' then jsonb_build_object('entryId', t ->> 'entryId') else '{}'::jsonb end, true);
      if k = 'entry' then v_seeds := jsonb_set(v_seeds, array[id], 'true'::jsonb, true); end if;
    end loop;
  end if;
  if jsonb_typeof(v_data -> 'loanTombstones') = 'array' then
    for t in select value from jsonb_array_elements(v_data -> 'loanTombstones') loop
      if jsonb_typeof(t) is distinct from 'object' then continue; end if;
      k := coalesce(t ->> 'kind', ''); id := btrim(coalesce(t ->> 'id', ''));
      if k not in ('form','record','entry','gc','application') or id = '' then continue; end if;
      if k = 'application' then id := lower(id); if id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then continue; end if; end if;
      at := coalesce(t ->> 'deletedAt', '');
      if not (v_marks ? (k || ':' || id)) or at > coalesce(v_marks -> (k || ':' || id) ->> 'deletedAt', '') then
        ref := coalesce(nullif(t ->> 'entryId',''), nullif(v_marks -> (k || ':' || id) ->> 'entryId',''), '');
        v_marks := jsonb_set(v_marks, array[k || ':' || id], jsonb_build_object('kind', k, 'id', id, 'deletedAt', at) || case when k = 'application' and ref <> '' then jsonb_build_object('entryId', ref) else '{}'::jsonb end, true);
      end if;
      if k = 'application' and coalesce(t ->> 'entryId','') <> '' and coalesce(v_marks -> (k || ':' || id) ->> 'entryId','') = '' then
        v_marks := jsonb_set(v_marks, array[k || ':' || id, 'entryId'], to_jsonb(t ->> 'entryId'), true);
      end if;
      if k = 'entry' then v_seeds := jsonb_set(v_seeds, array[id], 'true'::jsonb, true); end if;
    end loop;
  end if;

  for v in select value from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) loop
    if public.aym_loan_delete_flag(v) and coalesce(v ->> 'id', '') <> '' then
      id := v ->> 'id'; k := 'form:' || id; at := coalesce(nullif(v ->> 'deletedAt', ''), nullif(v ->> 'voidedAt', ''), v_now);
      if not (v_marks ? k) then v_marks := jsonb_set(v_marks, array[k], jsonb_build_object('kind','form','id',id,'deletedAt',at), true); end if;
    end if;
  end loop;
  for v in select value from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) loop
    if public.aym_loan_delete_flag(v) and coalesce(v ->> 'id', '') <> '' then
      id := v ->> 'id'; k := 'record:' || id; at := coalesce(nullif(v ->> 'deletedAt', ''), nullif(v ->> 'voidedAt', ''), v_now);
      if not (v_marks ? k) then v_marks := jsonb_set(v_marks, array[k], jsonb_build_object('kind','record','id',id,'deletedAt',at), true); end if;
    end if;
  end loop;
  for v in select value from jsonb_array_elements(coalesce(v_data -> 'entries', '[]'::jsonb)) loop
    if public.aym_loan_delete_flag(v) and (coalesce(v ->> 'loanFormId', '') <> '' or coalesce(v ->> 'linkedRecordId', '') <> '' or coalesce(v ->> 'cloudFormId', '') <> '' or coalesce(v ->> 'loanType', '') <> '' or coalesce(v ->> 'linkedType', '') = 'module_given') and coalesce(v ->> 'id', '') <> '' then
      id := v ->> 'id'; k := 'entry:' || id; at := coalesce(nullif(v ->> 'deletedAt', ''), nullif(v ->> 'voidedAt', ''), v_now);
      if not (v_marks ? k) then v_marks := jsonb_set(v_marks, array[k], jsonb_build_object('kind','entry','id',id,'deletedAt',at), true); end if;
      if lower(coalesce(v ->> 'type', '')) = 'expense' or coalesce(v ->> 'linkedType', '') = 'module_given' then v_seeds := jsonb_set(v_seeds, array[id], 'true'::jsonb, true); end if;
    end if;
  end loop;
  for v in select value from jsonb_array_elements(coalesce(v_data -> 'guarantorChangeForms', '[]'::jsonb)) loop
    if public.aym_loan_gc_delete_flag(v) and coalesce(v ->> 'id', '') <> '' then
      id := v ->> 'id'; k := 'gc:' || id; at := coalesce(nullif(v ->> 'deletedAt', ''), nullif(v ->> 'voidedAt', ''), v_now);
      if not (v_marks ? k) then v_marks := jsonb_set(v_marks, array[k], jsonb_build_object('kind','gc','id',id,'deletedAt',at), true); end if;
    end if;
  end loop;

  while changed loop
    changed := false;
    for v in select value from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) loop
      if jsonb_typeof(v) is distinct from 'object' then continue; end if;
      id := coalesce(v ->> 'id', ''); ref := coalesce(v ->> 'moduleRecordId', '');
      linked := public.aym_loan_delete_flag(v) or (id <> '' and v_marks ? ('form:' || id)) or (ref <> '' and v_marks ? ('record:' || ref)) or (coalesce(v ->> 'entryId', '') <> '' and v_seeds ? (v ->> 'entryId'));
      if not linked then continue; end if;
      if id <> '' and not (v_marks ? ('form:' || id)) then v_marks := jsonb_set(v_marks, array['form:' || id], jsonb_build_object('kind','form','id',id,'deletedAt',v_now), true); changed := true; end if;
      if ref <> '' and not (v_marks ? ('record:' || ref)) then v_marks := jsonb_set(v_marks, array['record:' || ref], jsonb_build_object('kind','record','id',ref,'deletedAt',v_now), true); changed := true; end if;
      ref := coalesce(v ->> 'entryId', '');
      if ref <> '' then
        if not (v_marks ? ('entry:' || ref)) then v_marks := jsonb_set(v_marks, array['entry:' || ref], jsonb_build_object('kind','entry','id',ref,'deletedAt',v_now), true); changed := true; end if;
        if not (v_seeds ? ref) then v_seeds := jsonb_set(v_seeds, array[ref], 'true'::jsonb, true); changed := true; end if;
      end if;
      app := lower(btrim(coalesce(v ->> 'cloudFormId', '')));
      if app ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        v_candidates := jsonb_set(v_candidates, array[app], 'true'::jsonb, true);
        if coalesce(v ->> 'entryId','') <> '' and not (v_app_entries ? app) then v_app_entries := jsonb_set(v_app_entries,array[app],to_jsonb(v ->> 'entryId'),true); end if;
      end if;
    end loop;
    for v in select value from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) loop
      if jsonb_typeof(v) is distinct from 'object' then continue; end if;
      id := coalesce(v ->> 'id', ''); ref := coalesce(v ->> 'loanFormId', '');
      linked := public.aym_loan_delete_flag(v) or (id <> '' and v_marks ? ('record:' || id)) or (ref <> '' and v_marks ? ('form:' || ref)) or (coalesce(v ->> 'expenseEntryId', '') <> '' and v_seeds ? (v ->> 'expenseEntryId')) or (coalesce(v ->> 'fileChargeEntryId', '') <> '' and v_seeds ? (v ->> 'fileChargeEntryId'));
      if not linked then
        select exists(select 1 from jsonb_array_elements(coalesce(v_data -> 'entries', '[]'::jsonb)) e where jsonb_typeof(e) = 'object' and (v_seeds ? coalesce(e ->> 'id', '') or (public.aym_loan_delete_flag(e) and (lower(coalesce(e ->> 'type', '')) = 'expense' or coalesce(e ->> 'linkedType', '') = 'module_given'))) and ((id <> '' and e ->> 'linkedRecordId' = id) or (ref <> '' and e ->> 'loanFormId' = ref))) into linked;
      end if;
      if not linked then continue; end if;
      if id <> '' and not (v_marks ? ('record:' || id)) then v_marks := jsonb_set(v_marks, array['record:' || id], jsonb_build_object('kind','record','id',id,'deletedAt',v_now), true); changed := true; end if;
      if ref <> '' and not (v_marks ? ('form:' || ref)) then v_marks := jsonb_set(v_marks, array['form:' || ref], jsonb_build_object('kind','form','id',ref,'deletedAt',v_now), true); changed := true; end if;
      ref := coalesce(v ->> 'expenseEntryId', '');
      if ref <> '' then
        if not (v_marks ? ('entry:' || ref)) then v_marks := jsonb_set(v_marks, array['entry:' || ref], jsonb_build_object('kind','entry','id',ref,'deletedAt',v_now), true); changed := true; end if;
        if not (v_seeds ? ref) then v_seeds := jsonb_set(v_seeds, array[ref], 'true'::jsonb, true); changed := true; end if;
      end if;
      ref := coalesce(v ->> 'fileChargeEntryId', '');
      if ref <> '' and not (v_marks ? ('entry:' || ref)) then v_marks := jsonb_set(v_marks, array['entry:' || ref], jsonb_build_object('kind','entry','id',ref,'deletedAt',v_now), true); changed := true; end if;
      if jsonb_typeof(v -> 'payments') = 'array' then
        for p in select value from jsonb_array_elements(v -> 'payments') loop
          ref := coalesce(p ->> 'incomeEntryId', '');
          if ref <> '' and not (v_marks ? ('entry:' || ref)) then v_marks := jsonb_set(v_marks, array['entry:' || ref], jsonb_build_object('kind','entry','id',ref,'deletedAt',v_now), true); changed := true; end if;
        end loop;
      end if;
      app := lower(btrim(coalesce(v ->> 'cloudFormId', '')));
      if app ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        v_candidates := jsonb_set(v_candidates, array[app], 'true'::jsonb, true);
        if coalesce(v ->> 'expenseEntryId','') <> '' and not (v_app_entries ? app) then v_app_entries := jsonb_set(v_app_entries,array[app],to_jsonb(v ->> 'expenseEntryId'),true); end if;
      end if;
    end loop;
    for v in select value from jsonb_array_elements(coalesce(v_data -> 'entries', '[]'::jsonb)) loop
      if jsonb_typeof(v) is distinct from 'object' then continue; end if;
      id := coalesce(v ->> 'id', ''); ref := coalesce(v ->> 'loanFormId', '');
      expense := lower(coalesce(v ->> 'type', '')) = 'expense' or coalesce(v ->> 'linkedType', '') = 'module_given';
      own := public.aym_loan_delete_flag(v) and (ref <> '' or coalesce(v ->> 'linkedRecordId', '') <> '' or coalesce(v ->> 'cloudFormId', '') <> '' or coalesce(v ->> 'loanType', '') <> '' or coalesce(v ->> 'linkedType', '') = 'module_given');
      linked := own or (id <> '' and v_marks ? ('entry:' || id)) or (ref <> '' and v_marks ? ('form:' || ref)) or (coalesce(v ->> 'linkedRecordId', '') <> '' and v_marks ? ('record:' || (v ->> 'linkedRecordId')));
      if not linked then continue; end if;
      if id <> '' and not (v_marks ? ('entry:' || id)) then v_marks := jsonb_set(v_marks, array['entry:' || id], jsonb_build_object('kind','entry','id',id,'deletedAt',v_now), true); changed := true; end if;
      if (id <> '' and v_seeds ? id) or (expense and own) then
        if ref <> '' and not (v_marks ? ('form:' || ref)) then v_marks := jsonb_set(v_marks, array['form:' || ref], jsonb_build_object('kind','form','id',ref,'deletedAt',v_now), true); changed := true; end if;
        ref := coalesce(v ->> 'linkedRecordId', '');
        if ref <> '' and not (v_marks ? ('record:' || ref)) then v_marks := jsonb_set(v_marks, array['record:' || ref], jsonb_build_object('kind','record','id',ref,'deletedAt',v_now), true); changed := true; end if;
      end if;
      app := lower(btrim(coalesce(v ->> 'cloudFormId', '')));
      if expense and app ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        v_candidates := jsonb_set(v_candidates, array[app], 'true'::jsonb, true);
        if id <> '' and not (v_app_entries ? app) then v_app_entries := jsonb_set(v_app_entries,array[app],to_jsonb(id),true); end if;
      end if;
    end loop;
    for v in select value from jsonb_array_elements(coalesce(v_data -> 'guarantorChangeForms', '[]'::jsonb)) loop
      if jsonb_typeof(v) is distinct from 'object' then continue; end if;
      id := coalesce(v ->> 'id', '');
      linked := public.aym_loan_gc_delete_flag(v) or (id <> '' and v_marks ? ('gc:' || id)) or (coalesce(v ->> 'loanRecordId', '') <> '' and v_marks ? ('record:' || (v ->> 'loanRecordId'))) or (coalesce(v ->> 'loanFormId', '') <> '' and v_marks ? ('form:' || (v ->> 'loanFormId')));
      if linked and id <> '' and not (v_marks ? ('gc:' || id)) then v_marks := jsonb_set(v_marks, array['gc:' || id], jsonb_build_object('kind','gc','id',id,'deletedAt',v_now), true); changed := true; end if;
    end loop;
  end loop;

  for v in select value from jsonb_array_elements(coalesce(v_data -> 'loanForms', '[]'::jsonb)) loop
    if jsonb_typeof(v) is distinct from 'object' or public.aym_loan_delete_flag(v) then continue; end if;
    id := coalesce(v ->> 'id', ''); ref := coalesce(v ->> 'moduleRecordId', '');
    if (id <> '' and v_marks ? ('form:' || id)) or (ref <> '' and v_marks ? ('record:' || ref)) or (coalesce(v ->> 'entryId', '') <> '' and v_seeds ? (v ->> 'entryId')) then continue; end if;
    if lower(coalesce(v ->> 'status', '')) = 'accepted' or ref <> '' or coalesce(v ->> 'entryId', '') <> '' then
      app := lower(btrim(coalesce(v ->> 'cloudFormId', ''))); if app ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_active := jsonb_set(v_active, array[app], 'true'::jsonb, true); end if;
    end if;
  end loop;
  for v in select value from jsonb_array_elements(coalesce(v_data -> 'moduleRecords', '[]'::jsonb)) loop
    if jsonb_typeof(v) is distinct from 'object' or public.aym_loan_delete_flag(v) then continue; end if;
    id := coalesce(v ->> 'id', ''); ref := coalesce(v ->> 'loanFormId', '');
    if (id <> '' and v_marks ? ('record:' || id)) or (ref <> '' and v_marks ? ('form:' || ref)) or (coalesce(v ->> 'expenseEntryId', '') <> '' and v_seeds ? (v ->> 'expenseEntryId')) then continue; end if;
    app := lower(btrim(coalesce(v ->> 'cloudFormId', ''))); if app ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_active := jsonb_set(v_active, array[app], 'true'::jsonb, true); end if;
  end loop;
  for v in select value from jsonb_array_elements(coalesce(v_data -> 'entries', '[]'::jsonb)) loop
    if jsonb_typeof(v) is distinct from 'object' or public.aym_loan_delete_flag(v) or (lower(coalesce(v ->> 'type', '')) <> 'expense' and coalesce(v ->> 'linkedType', '') <> 'module_given') then continue; end if;
    id := coalesce(v ->> 'id', ''); ref := coalesce(v ->> 'loanFormId', '');
    if (id <> '' and v_marks ? ('entry:' || id)) or (ref <> '' and v_marks ? ('form:' || ref)) or (coalesce(v ->> 'linkedRecordId', '') <> '' and v_marks ? ('record:' || (v ->> 'linkedRecordId'))) then continue; end if;
    app := lower(btrim(coalesce(v ->> 'cloudFormId', ''))); if app ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_active := jsonb_set(v_active, array[app], 'true'::jsonb, true); end if;
  end loop;
  for k in select jsonb_object_keys(v_candidates) loop
    if not (v_active ? k) then
      if not (v_marks ? ('application:' || k)) then v_marks := jsonb_set(v_marks, array['application:' || k], jsonb_build_object('kind','application','id',k,'deletedAt',v_now), true); end if;
      if v_app_entries ? k and coalesce(v_marks -> ('application:' || k) ->> 'entryId','') = '' then v_marks := jsonb_set(v_marks,array['application:' || k,'entryId'],v_app_entries -> k,true); end if;
    end if;
  end loop;
  for k in select jsonb_object_keys(v_active) loop
    v_marks := v_marks - ('application:' || k);
  end loop;

  if jsonb_typeof(v_data -> 'loanForms') = 'array' then
    select coalesce(jsonb_agg(item order by n), '[]'::jsonb) into v_arr from jsonb_array_elements(v_data -> 'loanForms') with ordinality as x(item,n) where jsonb_typeof(item) = 'object' and not public.aym_loan_delete_flag(item) and not (coalesce(item ->> 'id', '') <> '' and v_marks ? ('form:' || (item ->> 'id'))) and not (coalesce(item ->> 'moduleRecordId', '') <> '' and v_marks ? ('record:' || (item ->> 'moduleRecordId'))) and not (coalesce(item ->> 'entryId', '') <> '' and v_seeds ? (item ->> 'entryId'));
    v_data := jsonb_set(v_data, '{loanForms}', v_arr, true);
  end if;
  if jsonb_typeof(v_data -> 'moduleRecords') = 'array' then
    select coalesce(jsonb_agg(item order by n), '[]'::jsonb) into v_arr from jsonb_array_elements(v_data -> 'moduleRecords') with ordinality as x(item,n) where jsonb_typeof(item) = 'object' and not public.aym_loan_delete_flag(item) and not (coalesce(item ->> 'id', '') <> '' and v_marks ? ('record:' || (item ->> 'id'))) and not (coalesce(item ->> 'loanFormId', '') <> '' and v_marks ? ('form:' || (item ->> 'loanFormId'))) and not (coalesce(item ->> 'expenseEntryId', '') <> '' and v_seeds ? (item ->> 'expenseEntryId'));
    v_data := jsonb_set(v_data, '{moduleRecords}', v_arr, true);
  end if;
  if jsonb_typeof(v_data -> 'entries') = 'array' then
    select coalesce(jsonb_agg(item order by n), '[]'::jsonb) into v_arr from jsonb_array_elements(v_data -> 'entries') with ordinality as x(item,n) where jsonb_typeof(item) = 'object' and not (coalesce(item ->> 'id', '') <> '' and v_marks ? ('entry:' || (item ->> 'id'))) and not (coalesce(item ->> 'loanFormId', '') <> '' and v_marks ? ('form:' || (item ->> 'loanFormId'))) and not (coalesce(item ->> 'linkedRecordId', '') <> '' and v_marks ? ('record:' || (item ->> 'linkedRecordId'))) and not (public.aym_loan_delete_flag(item) and (coalesce(item ->> 'loanFormId', '') <> '' or coalesce(item ->> 'linkedRecordId', '') <> '' or coalesce(item ->> 'cloudFormId', '') <> '' or coalesce(item ->> 'loanType', '') <> '' or coalesce(item ->> 'linkedType', '') = 'module_given'));
    v_data := jsonb_set(v_data, '{entries}', v_arr, true);
  end if;
  if jsonb_typeof(v_data -> 'guarantorChangeForms') = 'array' then
    select coalesce(jsonb_agg(item order by n), '[]'::jsonb) into v_arr from jsonb_array_elements(v_data -> 'guarantorChangeForms') with ordinality as x(item,n) where jsonb_typeof(item) = 'object' and not public.aym_loan_gc_delete_flag(item) and not (coalesce(item ->> 'id', '') <> '' and v_marks ? ('gc:' || (item ->> 'id'))) and not (coalesce(item ->> 'loanRecordId', '') <> '' and v_marks ? ('record:' || (item ->> 'loanRecordId'))) and not (coalesce(item ->> 'loanFormId', '') <> '' and v_marks ? ('form:' || (item ->> 'loanFormId')));
    v_data := jsonb_set(v_data, '{guarantorChangeForms}', v_arr, true);
  end if;
  if v_marks <> '{}'::jsonb or jsonb_typeof(v_data -> 'loanTombstones') = 'array' then
    select coalesce(jsonb_agg(value order by key), '[]'::jsonb) into v_arr from jsonb_each(v_marks);
    v_data := jsonb_set(v_data, '{loanTombstones}', v_arr, true);
  end if;
  return v_data;
end;
$$;
revoke all on function public.aym_loan_sanitize_snapshot(jsonb,jsonb) from public, anon, authenticated;

/* The application row itself is deleted only when no distinct active copy or
   distinct applied-entry identifier proves it still belongs to a live loan. */
create or replace function public.aym_loan_purge_cloud_rows(p_org uuid, p_sync text, p_data jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_marks jsonb := coalesce(p_data -> 'loanTombstones', '[]'::jsonb); f record; dead boolean; active boolean;
begin
  for f in select * from public.aym_party_forms where organization_id = p_org and sync_key = p_sync loop
    dead := false; active := false;
    if f.form_type = 'loan_application' then
      select exists(select 1 from jsonb_array_elements(coalesce(p_data -> 'loanForms','[]'::jsonb)) x where lower(coalesce(x ->> 'cloudFormId',''))=f.id::text and (lower(coalesce(x ->> 'status',''))='accepted' or coalesce(x ->> 'moduleRecordId','')<>'' or coalesce(x ->> 'entryId','')<>'') and not public.aym_loan_delete_flag(x))
        or exists(select 1 from jsonb_array_elements(coalesce(p_data -> 'moduleRecords','[]'::jsonb)) x where lower(coalesce(x ->> 'cloudFormId',''))=f.id::text and not public.aym_loan_delete_flag(x))
        or exists(select 1 from jsonb_array_elements(coalesce(p_data -> 'entries','[]'::jsonb)) x where lower(coalesce(x ->> 'cloudFormId',''))=f.id::text and lower(coalesce(x ->> 'type',''))='expense' and not public.aym_loan_delete_flag(x)) into active;
      if lower(btrim(coalesce(f.status, ''))) in ('void','voided','cancelled','canceled','withdrawn','deleted') then dead := not active; end if;
      if exists(select 1 from jsonb_array_elements(v_marks) t where t ->> 'kind' = 'application' and lower(coalesce(t ->> 'id','')) = f.id::text) then
        dead := not active;
        if coalesce(f.applied_entry_id, '') <> '' and not exists(select 1 from jsonb_array_elements(v_marks) t where t ->> 'kind' = 'entry' and t ->> 'id' = f.applied_entry_id) then dead := false; end if;
      end if;
    elsif f.form_type = 'guarantor_change' then
      if exists(select 1 from jsonb_array_elements(v_marks) t where (t ->> 'kind' = 'record' and t ->> 'id' = coalesce(f.payload -> 'form_data' ->> 'loanRecordId', '')) or (t ->> 'kind' = 'form' and t ->> 'id' = coalesce(f.payload -> 'form_data' ->> 'loanFormId', ''))) then dead := true; end if;
    end if;
    if dead then delete from public.aym_party_forms where id = f.id; end if;
  end loop;
end;
$$;
revoke all on function public.aym_loan_purge_cloud_rows(uuid,text,jsonb) from public, anon, authenticated;

create or replace function public.aym_loan_snapshot_delete_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.data := public.aym_loan_sanitize_snapshot(new.data, null);
  else new.data := public.aym_loan_sanitize_snapshot(new.data, old.data); end if;
  return new;
end;
$$;
revoke all on function public.aym_loan_snapshot_delete_guard() from public, anon, authenticated;
drop trigger if exists aym_loan_snapshot_delete_guard on public.aym_cloud_ledger_snapshots;
create trigger aym_loan_snapshot_delete_guard before insert or update of data on public.aym_cloud_ledger_snapshots
for each row execute function public.aym_loan_snapshot_delete_guard();

create or replace function public.aym_loan_snapshot_delete_rows()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_typeof(new.data -> 'loanTombstones') = 'array' then perform public.aym_loan_purge_cloud_rows(new.organization_id, new.sync_key, new.data); end if;
  return new;
end;
$$;
revoke all on function public.aym_loan_snapshot_delete_rows() from public, anon, authenticated;
drop trigger if exists aym_loan_snapshot_delete_rows on public.aym_cloud_ledger_snapshots;
create trigger aym_loan_snapshot_delete_rows after insert or update of data on public.aym_cloud_ledger_snapshots
for each row execute function public.aym_loan_snapshot_delete_rows();

/* Admin deletion is idempotent and atomic with linked snapshot rows and cloud
   application/events. It never uses voucher or cloud ID as a row link. */
create or replace function public.aym_delete_loan(p_organization_id uuid, p_sync_key text, p_application_id uuid, p_form_id text, p_record_id text, p_entry_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sync text := coalesce(nullif(btrim(coalesce(p_sync_key,'')),''),'main');
  v_data jsonb; v_marks jsonb; v_app text := lower(coalesce(p_application_id::text,'')); v_form text := btrim(coalesce(p_form_id,'')); v_rec text := btrim(coalesce(p_record_id,'')); v_ent text := btrim(coalesce(p_entry_id,''));
  doc public.aym_party_forms%rowtype; active boolean := false; v_now text := to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if (select auth.uid()) is null then raise exception 'Sign-in required.' using errcode='42501'; end if;
  if p_organization_id is null then raise exception 'Invalid organization.' using errcode='22023'; end if;
  if not exists(select 1 from public.aym_org_members m where m.organization_id=p_organization_id and m.auth_user_id=(select auth.uid()) and m.role='admin' and m.is_active) then raise exception 'Only the Admin may delete a loan.' using errcode='42501'; end if;
  if v_app = '' and v_form = '' and v_rec = '' and v_ent = '' then raise exception 'Loan identity is required.' using errcode='22023'; end if;
  if p_application_id is not null then
    select * into doc from public.aym_party_forms where id=p_application_id and organization_id=p_organization_id for update;
    if doc.id is not null then v_sync := doc.sync_key;
    else
      select s.sync_key into v_sync from public.aym_cloud_ledger_snapshots s, jsonb_array_elements(coalesce(s.data -> 'loanTombstones','[]'::jsonb)) t
       where s.organization_id=p_organization_id and t ->> 'kind'='application' and lower(coalesce(t ->> 'id',''))=v_app
       order by (s.sync_key=v_sync) desc, s.updated_at desc limit 1;
      v_sync := coalesce(nullif(v_sync,''),coalesce(nullif(btrim(coalesce(p_sync_key,'')),''),'main'));
    end if;
  end if;
  insert into public.aym_cloud_ledger_snapshots(organization_id,sync_key,data,updated_by) values(p_organization_id,v_sync,'{}'::jsonb,(select auth.uid())) on conflict(organization_id,sync_key) do nothing;
  select data into v_data from public.aym_cloud_ledger_snapshots where organization_id=p_organization_id and sync_key=v_sync for update;
  v_data := coalesce(v_data,'{}'::jsonb);
  if v_app = '' then
    select lower(coalesce(f ->> 'cloudFormId','')) into v_app from jsonb_array_elements(coalesce(v_data -> 'loanForms','[]'::jsonb)) f where (v_form <> '' and f ->> 'id'=v_form) or (v_rec <> '' and f ->> 'moduleRecordId'=v_rec) or (v_ent <> '' and f ->> 'entryId'=v_ent) limit 1;
    v_app := coalesce(v_app,'');
  end if;
  v_marks := coalesce(v_data -> 'loanTombstones','[]'::jsonb);
  if v_form <> '' then v_marks := v_marks || jsonb_build_array(jsonb_build_object('kind','form','id',v_form,'deletedAt',v_now)); end if;
  if v_rec <> '' then v_marks := v_marks || jsonb_build_array(jsonb_build_object('kind','record','id',v_rec,'deletedAt',v_now)); end if;
  if v_ent <> '' then v_marks := v_marks || jsonb_build_array(jsonb_build_object('kind','entry','id',v_ent,'deletedAt',v_now)); end if;
  v_data := public.aym_loan_sanitize_snapshot(jsonb_set(v_data,'{loanTombstones}',v_marks,true));
  v_marks := coalesce(v_data -> 'loanTombstones','[]'::jsonb);
  if v_app <> '' then
    select exists(select 1 from jsonb_array_elements(coalesce(v_data -> 'loanForms','[]'::jsonb)) f where lower(coalesce(f ->> 'cloudFormId',''))=v_app and lower(coalesce(f ->> 'status',''))='accepted') or exists(select 1 from jsonb_array_elements(coalesce(v_data -> 'moduleRecords','[]'::jsonb)) r where lower(coalesce(r ->> 'cloudFormId',''))=v_app) or exists(select 1 from jsonb_array_elements(coalesce(v_data -> 'entries','[]'::jsonb)) e where lower(coalesce(e ->> 'cloudFormId',''))=v_app and lower(coalesce(e ->> 'type',''))='expense') into active;
    if doc.id is not null and coalesce(doc.applied_entry_id,'') <> '' and doc.applied_entry_id <> v_ent and not exists(select 1 from jsonb_array_elements(v_marks) t where t ->> 'kind'='entry' and t ->> 'id'=doc.applied_entry_id) then active := true; end if;
    if active then
      select coalesce(jsonb_agg(t order by n),'[]'::jsonb) into v_marks from jsonb_array_elements(v_marks) with ordinality as x(t,n) where not (t ->> 'kind'='application' and lower(coalesce(t ->> 'id',''))=v_app);
    elsif not exists(select 1 from jsonb_array_elements(v_marks) t where t ->> 'kind'='application' and lower(coalesce(t ->> 'id',''))=v_app) then
      v_marks := v_marks || jsonb_build_array(jsonb_build_object('kind','application','id',v_app,'deletedAt',v_now) || case when v_ent <> '' then jsonb_build_object('entryId',v_ent) else '{}'::jsonb end);
    elsif v_ent <> '' then
      select coalesce(jsonb_agg(case when t ->> 'kind'='application' and lower(coalesce(t ->> 'id',''))=v_app and coalesce(t ->> 'entryId','')='' then t || jsonb_build_object('entryId',v_ent) else t end order by n),'[]'::jsonb) into v_marks from jsonb_array_elements(v_marks) with ordinality as x(t,n);
    end if;
    v_data := jsonb_set(v_data,'{loanTombstones}',v_marks,true);
  end if;
  update public.aym_cloud_ledger_snapshots set data=v_data,updated_at=now(),updated_by=(select auth.uid()) where organization_id=p_organization_id and sync_key=v_sync;
  if v_app <> '' and not active then delete from public.aym_party_forms where id=p_application_id and organization_id=p_organization_id; end if;
  perform public.aym_loan_purge_cloud_rows(p_organization_id,v_sync,v_data);
  return jsonb_build_object('ok',true,'active',active,'application_id',case when active then v_app else '' end);
end;
$$;
revoke all on function public.aym_delete_loan(uuid,text,uuid,text,text,text) from public, anon;
grant execute on function public.aym_delete_loan(uuid,text,uuid,text,text,text) to authenticated;

/* A Party withdrawal of a loan is a deletion, not retained history. The
   standalone guarantor-change workflow is unchanged. */
create or replace function public.aym_withdraw_party_form(p_organization_id uuid, p_form_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare verified_email text; me public.aym_org_members%rowtype; app public.aym_party_forms%rowtype; v_data jsonb; v_marks jsonb;
begin
  verified_email := public.aym_verified_email();
  if verified_email is null then raise exception 'Verified email sign-in required.' using errcode='42501'; end if;
  if p_organization_id is null or p_form_id is null then raise exception 'Invalid application.' using errcode='22023'; end if;
  select m.* into me from public.aym_org_members m where m.organization_id=p_organization_id and m.auth_user_id=(select auth.uid()) and m.role='party' and m.is_active limit 1;
  if me.party_ref is null then raise exception 'That application is not yours.' using errcode='42501'; end if;
  select f.* into app from public.aym_party_forms f where f.id=p_form_id and f.organization_id=p_organization_id and f.party_ref=me.party_ref and (f.party_email=verified_email or f.submitted_by=(select auth.uid())) for update;
  if app.id is null then
    if exists(select 1 from public.aym_cloud_ledger_snapshots s, jsonb_array_elements(coalesce(s.data -> 'loanTombstones','[]'::jsonb)) t where s.organization_id=p_organization_id and t ->> 'kind'='application' and lower(coalesce(t ->> 'id',''))=p_form_id::text) then return jsonb_build_object('ok',true,'status','withdrawn','deleted',true); end if;
    raise exception 'That application is not yours.' using errcode='42501';
  end if;
  if app.status not in ('pending','reviewing') then raise exception 'This application is already closed.' using errcode='22023'; end if;
  if app.form_type <> 'loan_application' then
    update public.aym_party_forms set status='withdrawn' where id=app.id;
    return jsonb_build_object('ok',true,'status','withdrawn','form_number',app.form_number);
  end if;
  insert into public.aym_cloud_ledger_snapshots(organization_id,sync_key,data,updated_by) values(p_organization_id,app.sync_key,'{}'::jsonb,(select auth.uid())) on conflict(organization_id,sync_key) do nothing;
  select data into v_data from public.aym_cloud_ledger_snapshots where organization_id=p_organization_id and sync_key=app.sync_key for update;
  v_data := coalesce(v_data,'{}'::jsonb); v_marks := coalesce(v_data -> 'loanTombstones','[]'::jsonb);
  v_marks := v_marks || jsonb_build_array(jsonb_build_object('kind','application','id',p_form_id::text,'deletedAt',to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
  v_data := public.aym_loan_sanitize_snapshot(jsonb_set(v_data,'{loanTombstones}',v_marks,true));
  update public.aym_cloud_ledger_snapshots set data=v_data,updated_at=now(),updated_by=(select auth.uid()) where organization_id=p_organization_id and sync_key=app.sync_key;
  delete from public.aym_party_forms where id=app.id;
  return jsonb_build_object('ok',true,'status','withdrawn','deleted',true);
end;
$$;
revoke all on function public.aym_withdraw_party_form(uuid,uuid) from public, anon;
grant execute on function public.aym_withdraw_party_form(uuid,uuid) to authenticated;

/* Backfill existing snapshots, and remove already-cancelled loan application
   rows/events. Distinct active legacy copies are protected by the helper. */
update public.aym_cloud_ledger_snapshots s set data = public.aym_loan_sanitize_snapshot(s.data);
do $$ begin
  delete from public.aym_party_forms f where f.form_type='loan_application' and lower(btrim(coalesce(f.status,''))) in ('void','voided','cancelled','canceled','withdrawn','deleted') and not exists(select 1 from public.aym_cloud_ledger_snapshots s where s.organization_id=f.organization_id and s.sync_key=f.sync_key);
end $$;
commit;
