-- Runs in CI via `npm run test:db`. Self-contained fixture; rolled back.
--
-- Guards Phase C (20261225140000 aym_book_loan):
--   * one transaction: record + given entry + accepted form in the snapshot,
--     Party application marked applied, server comNo allocated
--   * idempotent replay (same record id) reads the first booking back
--   * slab amount and guarantor count verified against the snapshot
--   * one-active-loan: refused without a reason (23505), stamped with one
--   * Party (non-admin) caller refused; unapproved application refused
--   * counter seeded from the highest comNo already in the snapshot

begin;

do $$
declare org uuid; org2 uuid; admin_user uuid; party_user uuid;
begin
  insert into auth.users (id, email, email_confirmed_at, created_at, updated_at)
  values (gen_random_uuid(), 'aym-book-admin@example.invalid', now(), now(), now())
  returning id into admin_user;
  insert into auth.users (id, email, email_confirmed_at, created_at, updated_at)
  values (gen_random_uuid(), 'aym-book-party@example.invalid', now(), now(), now())
  returning id into party_user;
  insert into public.aym_organizations(name) values ('AYM book loan test - rollback only') returning id into org;
  insert into public.aym_organizations(name) values ('AYM book seed test - rollback only') returning id into org2;
  perform set_config('aym.test_org', org::text, true);
  perform set_config('aym.test_org2', org2::text, true);
  perform set_config('aym.test_admin', admin_user::text, true);
  perform set_config('aym.test_party', party_user::text, true);
  insert into public.aym_org_members(organization_id, auth_user_id, role, party_ref, is_active) values
    (org, admin_user, 'admin', null, true),
    (org, party_user, 'party', 'p1', true),
    (org2, admin_user, 'admin', null, true);
  insert into public.aym_cloud_ledger_snapshots(organization_id, sync_key, data) values (org, 'book-test', $fixture${
    "parties":[{"id":"p1","name":"Member One"},{"id":"p2","name":"Member Two"}],
    "entries":[],
    "moduleRecords":[
      {"id":"seed-active","partyId":"p2","amount":5000,"totalInstallments":5,"installmentAmount":1000,"payments":[],"loanComNo":"AYM-0009"}
    ],
    "loanForms":[{"id":"old-form","comNo":"AYM-0009","status":"accepted","moduleRecordId":"seed-active"}],
    "loanPlans":[{"amount":10000,"guarantors":2,"installments":10,"installmentAmount":1000,"lastAmount":1000,"fileCharge":0}],
    "loanCfg":{"oneLoanPerMember":1}
  }$fixture$::jsonb);
  insert into public.aym_cloud_ledger_snapshots(organization_id, sync_key, data) values (org2, 'book-test2', $fixture${
    "parties":[{"id":"p1","name":"Member One"}],
    "entries":[],
    "moduleRecords":[],
    "loanForms":[{"id":"old41","comNo":"AYM-0041","status":"accepted"}],
    "loanPlans":[{"amount":10000,"guarantors":2,"installments":10,"installmentAmount":1000,"lastAmount":1000,"fileCharge":0}],
    "loanCfg":{"oneLoanPerMember":1}
  }$fixture$::jsonb);
end $$;

do $$
declare org uuid; org2 uuid; admin_user uuid;
begin
  org := current_setting('aym.test_org')::uuid;
  org2 := current_setting('aym.test_org2')::uuid;
  admin_user := current_setting('aym.test_admin')::uuid;
  insert into public.aym_party_forms(organization_id, sync_key, party_ref, submitted_by, party_name, party_email, form_type, payload, form_number, status)
  values (org, 'book-test', 'p1', admin_user, 'Member One', 'one@example.invalid', 'loan_application',
    '{"amount":10000,"form_data":{"termsAccepted":true}}'::jsonb, 'AYM-LN-BOOK-1', 'approved');
  insert into public.aym_party_forms(organization_id, sync_key, party_ref, submitted_by, party_name, party_email, form_type, payload, form_number, status)
  values (org, 'book-test', 'p1', admin_user, 'Member One', 'one@example.invalid', 'loan_application',
    '{"amount":10000,"form_data":{"termsAccepted":true}}'::jsonb, 'AYM-LN-BOOK-2', 'pending');
  insert into public.aym_party_forms(organization_id, sync_key, party_ref, submitted_by, party_name, party_email, form_type, payload, form_number, status)
  values (org2, 'book-test2', 'p1', admin_user, 'Member One', 'one@example.invalid', 'loan_application',
    '{"amount":10000,"form_data":{"termsAccepted":true}}'::jsonb, 'AYM-LN-BOOK-3', 'approved');
  insert into public.aym_party_forms(organization_id, sync_key, party_ref, submitted_by, party_name, party_email, form_type, payload, form_number, status)
  values (org, 'book-test', 'p1', admin_user, 'Member One', 'one@example.invalid', 'loan_application',
    '{"amount":10000,"form_data":{"termsAccepted":true}}'::jsonb, 'AYM-LN-BOOK-4', 'approved'),
    (org, 'book-test', 'p1', admin_user, 'Member One', 'one@example.invalid', 'loan_application',
    '{"amount":10000,"form_data":{"termsAccepted":true}}'::jsonb, 'AYM-LN-BOOK-5', 'approved'),
    (org, 'book-test', 'p1', admin_user, 'Member One', 'one@example.invalid', 'loan_application',
    '{"amount":10000,"form_data":{"termsAccepted":true}}'::jsonb, 'AYM-LN-BOOK-6', 'approved'),
    (org, 'book-test', 'p1', admin_user, 'Member One', 'one@example.invalid', 'loan_application',
    '{"amount":10000,"form_data":{"termsAccepted":true}}'::jsonb, 'AYM-LN-BOOK-7', 'approved'),
    (org, 'book-test', 'p1', admin_user, 'Member One', 'one@example.invalid', 'loan_application',
    '{"amount":10000,"form_data":{"termsAccepted":true}}'::jsonb, 'AYM-LN-BOOK-8', 'approved');
  perform set_config('aym.test_pf1', (select id::text from public.aym_party_forms where form_number = 'AYM-LN-BOOK-1'), true);
  perform set_config('aym.test_pf2', (select id::text from public.aym_party_forms where form_number = 'AYM-LN-BOOK-2'), true);
  perform set_config('aym.test_pf3', (select id::text from public.aym_party_forms where form_number = 'AYM-LN-BOOK-3'), true);
  perform set_config('aym.test_pf4', (select id::text from public.aym_party_forms where form_number = 'AYM-LN-BOOK-4'), true);
  perform set_config('aym.test_pf5', (select id::text from public.aym_party_forms where form_number = 'AYM-LN-BOOK-5'), true);
  perform set_config('aym.test_pf6', (select id::text from public.aym_party_forms where form_number = 'AYM-LN-BOOK-6'), true);
  perform set_config('aym.test_pf7', (select id::text from public.aym_party_forms where form_number = 'AYM-LN-BOOK-7'), true);
  perform set_config('aym.test_pf8', (select id::text from public.aym_party_forms where form_number = 'AYM-LN-BOOK-8'), true);
  update public.aym_party_forms set applied_at = now(), applied_entry_id = 'orphan-entry' where form_number = 'AYM-LN-BOOK-6';
end $$;

create function pg_temp.aym_test_counter(p_org uuid) returns int language sql security definer set search_path = '' as $$
  select seq from public.aym_loan_com_counters where organization_id = p_org;
$$;
grant execute on function pg_temp.aym_test_counter(uuid) to authenticated;

set local role authenticated;
do $$
declare org uuid; org2 uuid; admin_user uuid; party_user uuid;
  pf1 uuid := current_setting('aym.test_pf1')::uuid;
  pf2 uuid := current_setting('aym.test_pf2')::uuid;
  pf3 uuid := current_setting('aym.test_pf3')::uuid;
  pf4 uuid := current_setting('aym.test_pf4')::uuid;
  pf5 uuid := current_setting('aym.test_pf5')::uuid;
  pf6 uuid := current_setting('aym.test_pf6')::uuid;
  pf7 uuid := current_setting('aym.test_pf7')::uuid;
  pf8 uuid := current_setting('aym.test_pf8')::uuid;
  out jsonb; v_data jsonb; v_bad jsonb; v_counter int;
  rec1 jsonb := '{"id":"rec-book-1","partyId":"p1","amount":10000,"totalInstallments":10,"installmentAmount":1000,"loanFormId":"lf-book-1","loanComNo":"AYM-0003","remarks":"લોન ફોર્મ AYM-0003"}'::jsonb;
  ent1 jsonb := '{"id":"ent-book-1","partyId":"p1","type":"expense","categoryId":"cat-given","amount":10000,"voucherNo":"AYM-0003","remarks":"🏦 લોન ફોર્મ AYM-0003 · Accepted","linkedRecordId":"rec-book-1","loanFormId":"lf-book-1"}'::jsonb;
  form1 jsonb := '{"id":"lf-book-1","partyId":"p1","comNo":"AYM-0003","status":"accepted","acceptedAt":"2026-04-01T00:00:00Z","moduleRecordId":"rec-book-1","entryId":"ent-book-1","amount":10000,"guarantors":[{"name":"G One"},{"name":"G Two"}]}'::jsonb;
begin
  org := current_setting('aym.test_org')::uuid;
  org2 := current_setting('aym.test_org2')::uuid;
  admin_user := current_setting('aym.test_admin')::uuid;
  party_user := current_setting('aym.test_party')::uuid;
  perform set_config('request.jwt.claim.sub', admin_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_user, 'role', 'authenticated')::text, true);

  /* 1) happy path through the Party application door */
  out := public.aym_book_loan(org, 'book-test', pf1, 'AYM-0003', rec1, ent1, form1 || '{"cloudFormId":"x"}'::jsonb, '');
  if (out ->> 'ok') <> 'true' or (out ->> 'already') = 'true' or (out ->> 'voided') <> 'false' then raise exception 'happy booking not ok: %', out; end if;
  if (out ->> 'com_no') <> 'AYM-0010' then raise exception 'expected seeded comNo AYM-0010, got %', out ->> 'com_no'; end if;
  select s.data into v_data from public.aym_cloud_ledger_snapshots s where s.organization_id = org and s.sync_key = 'book-test';
  if not exists (select 1 from jsonb_array_elements(v_data -> 'moduleRecords') r where r ->> 'id' = 'rec-book-1' and r ->> 'loanComNo' = 'AYM-0010') then
    raise exception 'record not in snapshot with server comNo';
  end if;
  if not exists (select 1 from jsonb_array_elements(v_data -> 'entries') e where e ->> 'id' = 'ent-book-1' and e ->> 'voucherNo' = 'AYM-0010') then
    raise exception 'entry not in snapshot with server voucherNo';
  end if;
  if not exists (select 1 from jsonb_array_elements(v_data -> 'loanForms') f where f ->> 'id' = 'lf-book-1' and f ->> 'status' = 'accepted' and f ->> 'comNo' = 'AYM-0010' and f ->> 'cloudFormId' = pf1::text) then
    raise exception 'form not accepted in snapshot with server comNo and canonical cloud ID';
  end if;
  if not exists (select 1 from jsonb_array_elements(v_data -> 'moduleRecords') r where r ->> 'id' = 'rec-book-1' and r ->> 'cloudFormId' = pf1::text) then
    raise exception 'record did not inherit the application ID';
  end if;
  if not exists (select 1 from jsonb_array_elements(v_data -> 'entries') e where e ->> 'id' = 'ent-book-1' and e ->> 'cloudFormId' = pf1::text) then
    raise exception 'entry did not inherit the application ID';
  end if;
  if not exists (select 1 from jsonb_array_elements(v_data -> 'entries') e where e ->> 'id' = 'ent-book-1' and (e ->> 'remarks') like '%AYM-0010%') then
    raise exception 'entry remarks not re-stamped with server comNo';
  end if;
  if not exists (select 1 from public.aym_party_forms f where f.id = pf1 and f.applied_at is not null and f.applied_entry_id = 'ent-book-1') then
    raise exception 'party form not marked applied';
  end if;

  /* 2) idempotent replay: same record id reads the first booking back */
  out := public.aym_book_loan(org, 'book-test', pf1, 'AYM-0003', rec1, ent1, form1, '');
  if (out ->> 'already') <> 'true' or (out ->> 'com_no') <> 'AYM-0010' then raise exception 'replay not idempotent: %', out; end if;
  select s.data into v_data from public.aym_cloud_ledger_snapshots s where s.organization_id = org and s.sync_key = 'book-test';
  if (select count(*) from jsonb_array_elements(v_data -> 'moduleRecords') r where r ->> 'id' = 'rec-book-1') <> 1 then
    raise exception 'replay duplicated the record';
  end if;

  /* 2b) the application ID, not fresh local IDs, is the replay key. Legacy
     forms may not have cloud IDs on their records/entries; select the active
     copy when an older duplicate is voided and mark the unmarked application. */
  select s.data into v_data from public.aym_cloud_ledger_snapshots s where s.organization_id = org and s.sync_key = 'book-test';
  v_data := jsonb_set(v_data, '{loanForms}', (v_data -> 'loanForms') || jsonb_build_array(
    jsonb_build_object('id','legacy-void-form','cloudFormId',pf4::text,'status','accepted','moduleRecordId','legacy-void-rec','entryId','legacy-void-ent','comNo','AYM-0003','acceptedAt','2026-04-01T00:00:00Z','voided',true),
    jsonb_build_object('id','legacy-active-form','cloudFormId',pf4::text,'status','accepted','moduleRecordId','legacy-active-rec','entryId','legacy-active-ent','comNo','AYM-0003','acceptedAt','2026-04-01T00:01:00Z'),
    jsonb_build_object('id','only-void-form','cloudFormId',pf5::text,'status','void','moduleRecordId','only-void-rec','entryId','only-void-ent','comNo','AYM-0004','acceptedAt','2026-04-02T00:00:00Z'),
    jsonb_build_object('id','void-form-only','cloudFormId',pf7::text,'status','void','comNo','AYM-0005'),
    jsonb_build_object('id','partial-active-form','cloudFormId',pf8::text,'status','accepted','moduleRecordId','partial-active-rec','comNo','AYM-0006')));
  v_data := jsonb_set(v_data, '{moduleRecords}', (v_data -> 'moduleRecords') || jsonb_build_array(
    jsonb_build_object('id','legacy-void-rec','loanFormId','legacy-void-form','partyId','p1','amount',10000,'loanComNo','AYM-0003','voided',true,'status','void'),
    jsonb_build_object('id','legacy-active-rec','loanFormId','legacy-active-form','partyId','p1','amount',10000,'loanComNo','AYM-0003'),
    jsonb_build_object('id','only-void-rec','loanFormId','only-void-form','partyId','p1','amount',10000,'loanComNo','AYM-0004','status',' Void '),
    jsonb_build_object('id','partial-active-rec','loanFormId','partial-active-form','partyId','p1','amount',10000,'loanComNo','AYM-0006')));
  v_data := jsonb_set(v_data, '{entries}', (v_data -> 'entries') || jsonb_build_array(
    jsonb_build_object('id','legacy-void-ent','loanFormId','legacy-void-form','linkedRecordId','legacy-void-rec','type','expense','amount',10000,'voucherNo','AYM-0003'),
    jsonb_build_object('id','legacy-active-ent','loanFormId','legacy-active-form','linkedRecordId','legacy-active-rec','type','expense','amount',10000,'voucherNo','AYM-0003'),
    jsonb_build_object('id','only-void-ent','loanFormId','only-void-form','linkedRecordId','only-void-rec','type','expense','amount',10000,'voucherNo','AYM-0004'),
    jsonb_build_object('id','partial-active-ent','loanFormId','partial-active-form','linkedRecordId','partial-active-rec','type','expense','amount',10000,'voucherNo','AYM-0006')));
  update public.aym_cloud_ledger_snapshots set data = v_data where organization_id = org and sync_key = 'book-test';
  v_counter := pg_temp.aym_test_counter(org);
  out := public.aym_book_loan(org, 'book-test', pf4, 'AYM-9999',
    rec1 || '{"id":"retry-rec","loanFormId":"retry-form"}'::jsonb,
    ent1 || '{"id":"retry-ent","linkedRecordId":"retry-rec","loanFormId":"retry-form"}'::jsonb,
    form1 || '{"id":"retry-form"}'::jsonb, '');
  if (out ->> 'already') <> 'true' or (out ->> 'record_id') <> 'legacy-active-rec' or (out ->> 'entry_id') <> 'legacy-active-ent' or (out ->> 'form_id') <> 'legacy-active-form' or (out ->> 'com_no') <> 'AYM-0003' or (out ->> 'voided') <> 'false' then
    raise exception 'legacy replay did not return the active canonical booking: %', out;
  end if;
  if not exists (select 1 from public.aym_party_forms f where f.id = pf4 and f.applied_at is not null and f.applied_entry_id = 'legacy-active-ent') then
    raise exception 'legacy application was not marked with the canonical entry';
  end if;
  out := public.aym_book_loan(org, 'book-test', null, 'AYM-9999',
    rec1 || '{"id":"retry2-rec","loanFormId":"retry2-form"}'::jsonb,
    ent1 || '{"id":"retry2-ent","linkedRecordId":"retry2-rec","loanFormId":"retry2-form"}'::jsonb,
    form1 || jsonb_build_object('id','retry2-form','cloudFormId',pf4::text), '');
  if (out ->> 'already') <> 'true' or (out ->> 'entry_id') <> 'legacy-active-ent' then raise exception 'cloud ID in form did not prevent a second booking: %', out; end if;
  out := public.aym_book_loan(org, 'book-test', pf5, 'AYM-9999',
    rec1 || '{"id":"void-retry-rec","loanFormId":"void-retry-form"}'::jsonb,
    ent1 || '{"id":"void-retry-ent","linkedRecordId":"void-retry-rec","loanFormId":"void-retry-form"}'::jsonb,
    form1 || '{"id":"void-retry-form"}'::jsonb, '');
  if (out ->> 'already') <> 'true' or (out ->> 'voided') <> 'true' or (out ->> 'entry_id') <> 'only-void-ent' then raise exception 'voided application was rebooked: %', out; end if;
  out := public.aym_book_loan(org, 'book-test', pf5, 'AYM-9999',
    rec1 || '{"id":"only-void-rec","loanFormId":"only-void-form"}'::jsonb,
    ent1 || '{"id":"only-void-ent","linkedRecordId":"only-void-rec","loanFormId":"only-void-form"}'::jsonb,
    form1 || '{"id":"only-void-form"}'::jsonb, '');
  if (out ->> 'already') <> 'true' or (out ->> 'voided') <> 'true' or (out ->> 'entry_id') <> 'only-void-ent' then raise exception 'same-ID status Void history was not replayed: %', out; end if;
  out := public.aym_book_loan(org, 'book-test', pf6, 'AYM-9999',
    rec1 || '{"id":"orphan-retry-rec","loanFormId":"orphan-retry-form"}'::jsonb,
    ent1 || '{"id":"orphan-retry-ent","linkedRecordId":"orphan-retry-rec","loanFormId":"orphan-retry-form"}'::jsonb,
    form1 || '{"id":"orphan-retry-form"}'::jsonb, '');
  if (out ->> 'already') <> 'true' or (out ->> 'snapshot_missing') <> 'true' or (out ->> 'entry_id') <> 'orphan-entry' or (out ->> 'record_id') <> '' then raise exception 'marked application with stale snapshot fabricated IDs: %', out; end if;
  out := public.aym_book_loan(org, 'book-test', pf7, 'AYM-9999',
    rec1 || '{"id":"form-only-retry-rec","loanFormId":"form-only-retry-form"}'::jsonb,
    ent1 || '{"id":"form-only-retry-ent","linkedRecordId":"form-only-retry-rec","loanFormId":"form-only-retry-form"}'::jsonb,
    form1 || '{"id":"form-only-retry-form"}'::jsonb, '');
  if (out ->> 'already') <> 'true' or (out ->> 'voided') <> 'true' or (out ->> 'snapshot_missing') <> 'true' or (out ->> 'entry_id') <> '' then raise exception 'Void-only form history was recreated: %', out; end if;
  out := public.aym_book_loan(org, 'book-test', pf8, 'AYM-9999',
    rec1 || '{"id":"partial-retry-rec","loanFormId":"partial-retry-form"}'::jsonb,
    ent1 || '{"id":"partial-retry-ent","linkedRecordId":"partial-retry-rec","loanFormId":"partial-retry-form"}'::jsonb,
    form1 || '{"id":"partial-retry-form"}'::jsonb, '');
  if (out ->> 'already') <> 'true' or (out ->> 'voided') <> 'false' or (out ->> 'entry_id') <> 'partial-active-ent' or (out ->> 'record_id') <> 'partial-active-rec' then raise exception 'partial legacy links were not resolved: %', out; end if;
  select s.data into v_data from public.aym_cloud_ledger_snapshots s where s.organization_id = org and s.sync_key = 'book-test';
  if exists (select 1 from jsonb_array_elements(v_data -> 'moduleRecords') r where r ->> 'id' in ('retry-rec','retry2-rec','void-retry-rec','orphan-retry-rec','form-only-retry-rec','partial-retry-rec')) then raise exception 'a replay appended a duplicate record'; end if;
  if exists (select 1 from jsonb_array_elements(v_data -> 'entries') e where e ->> 'id' in ('retry-ent','retry2-ent','void-retry-ent','orphan-retry-ent','form-only-retry-ent','partial-retry-ent')) then raise exception 'a replay appended a duplicate entry'; end if;
  if (select count(*) from jsonb_array_elements(v_data -> 'entries') e where e ->> 'id' in ('legacy-void-ent','legacy-active-ent','only-void-ent')) <> 1 then raise exception 'voided entries were not physically removed'; end if;
  if not exists (select 1 from jsonb_array_elements(v_data -> 'entries') e where e ->> 'id' = 'legacy-active-ent') then raise exception 'distinct active legacy entry was deleted'; end if;
  if exists (select 1 from jsonb_array_elements(v_data -> 'loanForms') f where f ->> 'id' = 'only-void-form') then raise exception 'status-only Void form was retained'; end if;
  if not exists (select 1 from jsonb_array_elements(v_data -> 'loanTombstones') t where t ->> 'kind'='application' and t ->> 'id'=pf5::text and t ->> 'entryId'='only-void-ent') then raise exception 'deleted application retry ID was not retained'; end if;
  if exists (select 1 from public.aym_party_forms f where f.id in (pf5,pf7)) then raise exception 'voided cloud application was retained'; end if;
  if not exists (select 1 from public.aym_party_forms f where f.id=pf4) then raise exception 'shared cloud application for the active legacy loan was deleted'; end if;
  if pg_temp.aym_test_counter(org) <> v_counter then raise exception 'a replay consumed a comNo'; end if;
  begin
    perform public.aym_book_loan(org, 'book-test', pf1, 'AYM-0003', rec1, ent1, form1 || jsonb_build_object('cloudFormId',pf2::text), '');
    raise exception 'conflicting cloud IDs were accepted';
  exception when others then
    if sqlstate <> '22023' then raise; end if;
  end;

  /* 3) slab mismatch refused */
  v_bad := rec1 || '{"id":"rec-book-x","loanFormId":"lf-x","amount":9999}'::jsonb;
  begin
    perform public.aym_book_loan(org, 'book-test', null, 'AYM-0003', v_bad, ent1 || '{"id":"ent-x","linkedRecordId":"rec-book-x","loanFormId":"lf-x","amount":9999}'::jsonb, form1 || '{"id":"lf-x","comNo":"AYM-0003"}'::jsonb, '');
    raise exception 'slab mismatch booked';
  exception when others then
    if sqlstate <> '22023' then raise; end if;
  end;

  /* 4) guarantor shortfall refused */
  begin
    perform public.aym_book_loan(org, 'book-test', null, 'AYM-0003',
      rec1 || '{"id":"rec-book-y","loanFormId":"lf-y"}'::jsonb,
      ent1 || '{"id":"ent-y","linkedRecordId":"rec-book-y","loanFormId":"lf-y"}'::jsonb,
      form1 || '{"id":"lf-y","comNo":"AYM-0003","guarantors":[{"name":"Only One"}]}'::jsonb, '');
    raise exception 'short guarantors booked';
  exception when others then
    if sqlstate <> '22023' then raise; end if;
  end;

  /* 5) active loan blocks without reason (23505), stamps with one */
  begin
    perform public.aym_book_loan(org, 'book-test', null, 'AYM-0003',
      rec1 || '{"id":"rec-book-2","partyId":"p2","loanFormId":"lf-book-2"}'::jsonb,
      ent1 || '{"id":"ent-book-2","partyId":"p2","linkedRecordId":"rec-book-2","loanFormId":"lf-book-2"}'::jsonb,
      form1 || '{"id":"lf-book-2","partyId":"p2","comNo":"AYM-0003"}'::jsonb, '');
    raise exception 'second active loan booked without exception';
  exception when others then
    if sqlstate <> '23505' then raise; end if;
  end;
  out := public.aym_book_loan(org, 'book-test', null, 'AYM-0003',
    rec1 || '{"id":"rec-book-2","partyId":"p2","loanFormId":"lf-book-2"}'::jsonb,
    ent1 || '{"id":"ent-book-2","partyId":"p2","linkedRecordId":"rec-book-2","loanFormId":"lf-book-2"}'::jsonb,
    form1 || '{"id":"lf-book-2","partyId":"p2","comNo":"AYM-0003"}'::jsonb, 'old loan nearly closed, member request');
  if (out ->> 'ok') <> 'true' then raise exception 'exception booking failed: %', out; end if;
  select s.data into v_data from public.aym_cloud_ledger_snapshots s where s.organization_id = org and s.sync_key = 'book-test';
  if not exists (select 1 from jsonb_array_elements(v_data -> 'moduleRecords') r where r ->> 'id' = 'rec-book-2' and (r -> 'bookingException' ->> 'reason') = 'old loan nearly closed, member request' and (r -> 'bookingException' ->> 'by') = admin_user::text) then
    raise exception 'bookingException not stamped by server';
  end if;

  /* 6) unapproved application refused */
  begin
    perform public.aym_book_loan(org, 'book-test', pf2, 'AYM-0003',
      rec1 || '{"id":"rec-book-3","loanFormId":"lf-book-3"}'::jsonb,
      ent1 || '{"id":"ent-book-3","linkedRecordId":"rec-book-3","loanFormId":"lf-book-3"}'::jsonb,
      form1 || '{"id":"lf-book-3","comNo":"AYM-0003"}'::jsonb, '');
    raise exception 'pending application booked';
  exception when others then
    if sqlstate <> '22023' then raise; end if;
  end;

  /* 7) Party caller refused */
  perform set_config('request.jwt.claim.sub', party_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', party_user, 'role', 'authenticated')::text, true);
  begin
    perform public.aym_book_loan(org, 'book-test', null, 'AYM-0003',
      rec1 || '{"id":"rec-book-4","loanFormId":"lf-book-4"}'::jsonb,
      ent1 || '{"id":"ent-book-4","linkedRecordId":"rec-book-4","loanFormId":"lf-book-4"}'::jsonb,
      form1 || '{"id":"lf-book-4","comNo":"AYM-0003"}'::jsonb, '');
    raise exception 'Party booked a loan';
  exception when others then
    if sqlstate <> '42501' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', admin_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_user, 'role', 'authenticated')::text, true);

  /* 8) counter seeds from the highest comNo already in the snapshot */
  out := public.aym_book_loan(org2, 'book-test2', pf3, 'AYM-0007',
    rec1 || '{"id":"rec-book-9","loanFormId":"lf-book-9"}'::jsonb,
    ent1 || '{"id":"ent-book-9","linkedRecordId":"rec-book-9","loanFormId":"lf-book-9"}'::jsonb,
    form1 || '{"id":"lf-book-9","comNo":"AYM-0007"}'::jsonb, '');
  if (out ->> 'com_no') <> 'AYM-0042' then raise exception 'seed expected AYM-0042, got %', out ->> 'com_no'; end if;
end $$;
reset role;

rollback;
select 'PASS: server booking is atomic, idempotent, slab/guarantor/active-loan verified, comNo seeded+allocated server-side; fixtures rolled back' as result;
