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
  perform set_config('aym.test_pf1', (select id::text from public.aym_party_forms where form_number = 'AYM-LN-BOOK-1'), true);
  perform set_config('aym.test_pf2', (select id::text from public.aym_party_forms where form_number = 'AYM-LN-BOOK-2'), true);
  perform set_config('aym.test_pf3', (select id::text from public.aym_party_forms where form_number = 'AYM-LN-BOOK-3'), true);
end $$;

set local role authenticated;
do $$
declare org uuid; org2 uuid; admin_user uuid; party_user uuid;
  pf1 uuid := current_setting('aym.test_pf1')::uuid;
  pf2 uuid := current_setting('aym.test_pf2')::uuid;
  pf3 uuid := current_setting('aym.test_pf3')::uuid;
  out jsonb; v_data jsonb; v_bad jsonb;
  rec1 jsonb := '{"id":"rec-book-1","partyId":"p1","amount":10000,"totalInstallments":10,"installmentAmount":1000,"loanFormId":"lf-book-1","loanComNo":"AYM-0003","remarks":"લોન ફોર્મ AYM-0003"}'::jsonb;
  ent1 jsonb := '{"id":"ent-book-1","partyId":"p1","type":"expense","categoryId":"cat-given","amount":10000,"voucherNo":"AYM-0003","remarks":"🏦 લોન ફોર્મ AYM-0003 · Accepted","linkedRecordId":"rec-book-1","loanFormId":"lf-book-1"}'::jsonb;
  form1 jsonb := '{"id":"lf-book-1","partyId":"p1","comNo":"AYM-0003","status":"accepted","acceptedAt":"2026-04-01T00:00:00Z","moduleRecordId":"rec-book-1","entryId":"ent-book-1","cloudFormId":"x","amount":10000,"guarantors":[{"name":"G One"},{"name":"G Two"}]}'::jsonb;
begin
  org := current_setting('aym.test_org')::uuid;
  org2 := current_setting('aym.test_org2')::uuid;
  admin_user := current_setting('aym.test_admin')::uuid;
  party_user := current_setting('aym.test_party')::uuid;
  perform set_config('request.jwt.claim.sub', admin_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_user, 'role', 'authenticated')::text, true);

  /* 1) happy path through the Party application door */
  out := public.aym_book_loan(org, 'book-test', pf1, 'AYM-0003', rec1, ent1, form1, '');
  if (out ->> 'ok') <> 'true' or (out ->> 'already') = 'true' then raise exception 'happy booking not ok: %', out; end if;
  if (out ->> 'com_no') <> 'AYM-0010' then raise exception 'expected seeded comNo AYM-0010, got %', out ->> 'com_no'; end if;
  select s.data into v_data from public.aym_cloud_ledger_snapshots s where s.organization_id = org and s.sync_key = 'book-test';
  if not exists (select 1 from jsonb_array_elements(v_data -> 'moduleRecords') r where r ->> 'id' = 'rec-book-1' and r ->> 'loanComNo' = 'AYM-0010') then
    raise exception 'record not in snapshot with server comNo';
  end if;
  if not exists (select 1 from jsonb_array_elements(v_data -> 'entries') e where e ->> 'id' = 'ent-book-1' and e ->> 'voucherNo' = 'AYM-0010') then
    raise exception 'entry not in snapshot with server voucherNo';
  end if;
  if not exists (select 1 from jsonb_array_elements(v_data -> 'loanForms') f where f ->> 'id' = 'lf-book-1' and f ->> 'status' = 'accepted' and f ->> 'comNo' = 'AYM-0010') then
    raise exception 'form not accepted in snapshot with server comNo';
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
