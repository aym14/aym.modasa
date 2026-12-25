-- Runs in CI via `npm run test:db`. Self-contained fixture; rolled back.
--
-- Guards 20261225132000 (loan redesign Step 5):
--   * aym_apply_guarantor_change rewrites guarantors on BOTH the loan form
--     and the loan record and marks the form, in one transaction
--   * a second apply is idempotent ('already')
--   * a Party caller is refused; a stale guarantor list is refused
--   * the generic mark RPC still fails closed for guarantor changes (55000)
--   * aym_mark_party_form_applied refuses an entry that is not in the
--     snapshot, and succeeds once the entry has synced

begin;

do $$
declare org uuid; admin_user uuid; party_user uuid;
begin
  insert into auth.users (id, email, email_confirmed_at, created_at, updated_at)
  values (gen_random_uuid(), 'aym-gc-admin@example.invalid', now(), now(), now())
  returning id into admin_user;
  insert into auth.users (id, email, email_confirmed_at, created_at, updated_at)
  values (gen_random_uuid(), 'aym-gc-party@example.invalid', now(), now(), now())
  returning id into party_user;
  insert into public.aym_organizations(name) values ('AYM GC apply test - rollback only') returning id into org;
  perform set_config('aym.test_org', org::text, true);
  perform set_config('aym.test_admin', admin_user::text, true);
  perform set_config('aym.test_party', party_user::text, true);
  insert into public.aym_org_members(organization_id, auth_user_id, role, party_ref, is_active) values
    (org, admin_user, 'admin', null, true),
    (org, party_user, 'party', 'p-borrower', true);
  insert into public.aym_cloud_ledger_snapshots(organization_id, sync_key, data) values (org, 'gc-apply-test', $fixture${
    "parties":[
      {"id":"p-borrower","name":"Borrower One","email":"borrower@example.invalid"},
      {"id":"p-old","name":"Old G","mobile":"9000000001"},
      {"id":"p-keep","name":"Keep G","mobile":"9000000002"},
      {"id":"p-new","name":"New G","mobile":"9000000003"}
    ],
    "entries":[],
    "categories":[],
    "customModules":[{"id":"mod-1","name":"Loan","kind":"loan","isLoanModule":true}],
    "moduleRecords":[
      {"id":"rec1","partyId":"p-borrower","moduleId":"mod-1","amount":10000,"totalInstallments":10,"installmentAmount":1000,"guarantors":[{"name":"Old G"},{"name":"Keep G"}]}
    ],
    "loanForms":[
      {"id":"lf1","partyId":"p-borrower","moduleRecordId":"rec1","comNo":"AYM-0001","amount":10000,"status":"accepted","guarantors":[{"name":"Old G"},{"name":"Keep G"}]}
    ],
    "guarantorChangeForms":[],
    "messages":[],
    "loanPlans":[],
    "loanTerms":[],
    "guarantorTerms":[]
  }$fixture$::jsonb);
end $$;

-- application rows under test (inserted as owner; triggers validate shape)
do $$
declare org uuid; admin_user uuid;
begin
  org := current_setting('aym.test_org')::uuid;
  admin_user := current_setting('aym.test_admin')::uuid;
  insert into public.aym_party_forms(organization_id, sync_key, party_ref, submitted_by, party_name, party_email, form_type, payload, form_number, status)
  values (org, 'gc-apply-test', 'p-borrower', admin_user, 'Borrower One', 'borrower@example.invalid', 'guarantor_change',
    '{"form_data":{"loanRecordId":"rec1","loanFormId":"lf1","oldGuarantors":[{"name":"Old G","replace":true},{"name":"Keep G","replace":false}],"newGuarantors":[{"name":"New G","mobile":"9999999999"}]}}'::jsonb,
    'AYM-GC-TEST-1', 'approved');
  insert into public.aym_party_forms(organization_id, sync_key, party_ref, submitted_by, party_name, party_email, form_type, payload, form_number, status)
  values (org, 'gc-apply-test', 'p-borrower', admin_user, 'Borrower One', 'borrower@example.invalid', 'guarantor_change',
    '{"form_data":{"loanRecordId":"rec1","loanFormId":"lf1","oldGuarantors":[{"name":"Someone Else","replace":true},{"name":"Keep G","replace":false}],"newGuarantors":[{"name":"New G"}]}}'::jsonb,
    'AYM-GC-TEST-2', 'approved');
  insert into public.aym_party_forms(organization_id, sync_key, party_ref, submitted_by, party_name, party_email, form_type, payload, form_number, status)
  values (org, 'gc-apply-test', 'p-borrower', admin_user, 'Borrower One', 'borrower@example.invalid', 'loan_application',
    '{"amount":10000,"form_data":{"termsAccepted":true}}'::jsonb,
    'AYM-LN-TEST-1', 'approved');
  perform set_config('aym.test_gc1', (select id::text from public.aym_party_forms where form_number = 'AYM-GC-TEST-1'), true);
  perform set_config('aym.test_gc2', (select id::text from public.aym_party_forms where form_number = 'AYM-GC-TEST-2'), true);
  perform set_config('aym.test_ln1', (select id::text from public.aym_party_forms where form_number = 'AYM-LN-TEST-1'), true);
end $$;

set local role authenticated;
do $$
declare org uuid; admin_user uuid; gc1 uuid; gc2 uuid; ln1 uuid; out jsonb; v_data jsonb;
begin
  org := current_setting('aym.test_org')::uuid;
  admin_user := current_setting('aym.test_admin')::uuid;
  gc1 := current_setting('aym.test_gc1')::uuid;
  gc2 := current_setting('aym.test_gc2')::uuid;
  ln1 := current_setting('aym.test_ln1')::uuid;
  perform set_config('request.jwt.claim.sub', admin_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_user, 'role', 'authenticated')::text, true);

  -- generic mark still fails closed for guarantor changes
  begin
    perform public.aym_mark_party_form_applied(org, gc1, 'gc:rec1');
    raise exception 'Generic mark applied a guarantor change';
  exception when others then
    if sqlstate <> '55000' then raise; end if;
  end;

  -- loan mark refuses an entry that is not in the snapshot yet
  begin
    perform public.aym_mark_party_form_applied(org, ln1, 'entry-1');
    raise exception 'Mark accepted an unsynced entry';
  exception when others then
    if sqlstate <> '22023' or sqlerrm <> 'Ledger entry not found in the snapshot.' then raise; end if;
  end;

  -- atomic GC apply rewrites both copies and marks the form
  out := public.aym_apply_guarantor_change(org, gc1);
  if coalesce(out->>'ok', '') <> 'true' or coalesce(out->>'already', '') <> 'false' then
    raise exception 'GC apply did not report a fresh apply: %', out;
  end if;
  select data into v_data from public.aym_cloud_ledger_snapshots
   where organization_id = org and sync_key = 'gc-apply-test';
  if (v_data->'loanForms'->0->'guarantors'->0->>'name') is distinct from 'New G'
     or (v_data->'loanForms'->0->'guarantors'->1->>'name') is distinct from 'Keep G' then
    raise exception 'Loan form guarantors not rewritten atomically';
  end if;
  if (v_data->'moduleRecords'->0->'guarantors'->0->>'name') is distinct from 'New G' then
    raise exception 'Loan record guarantors not rewritten atomically';
  end if;
  if (v_data->'moduleRecords'->0->'guarantors'->0->>'partyId') is distinct from 'p-new' then
    raise exception 'Replacement guarantor partyId not resolved';
  end if;
  if not exists (select 1 from public.aym_party_forms where id = gc1 and applied_at is not null) then
    raise exception 'GC form was not marked applied';
  end if;

  -- second apply is idempotent
  out := public.aym_apply_guarantor_change(org, gc1);
  if coalesce(out->>'already', '') <> 'true' then raise exception 'Second GC apply was not idempotent'; end if;

  -- stale guarantor list is refused
  begin
    perform public.aym_apply_guarantor_change(org, gc2);
    raise exception 'Stale guarantor list was applied';
  exception when others then
    if sqlstate <> '22023' or sqlerrm <> 'Guarantor list changed since submission.' then raise; end if;
  end;

  -- now the loan entry syncs; the same mark succeeds
  update public.aym_cloud_ledger_snapshots
     set data = jsonb_set(data, '{entries}', '[{"id":"entry-1","partyId":"p-borrower","amount":10000}]'::jsonb)
   where organization_id = org and sync_key = 'gc-apply-test';
  out := public.aym_mark_party_form_applied(org, ln1, 'entry-1');
  if coalesce(out->>'ok', '') <> 'true' then raise exception 'Synced entry mark refused: %', out; end if;
end $$;

do $$
declare org uuid; party_user uuid; gc2 uuid;
begin
  org := current_setting('aym.test_org')::uuid;
  party_user := current_setting('aym.test_party')::uuid;
  gc2 := current_setting('aym.test_gc2')::uuid;
  perform set_config('request.jwt.claim.sub', party_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', party_user, 'role', 'authenticated')::text, true);
  begin
    perform public.aym_apply_guarantor_change(org, gc2);
    raise exception 'Party caller applied a guarantor change';
  exception when others then
    if sqlstate <> '42501' then raise; end if;
  end;
end $$;
reset role;

rollback;
select 'PASS: atomic GC apply rewrites form+record once, idempotent, stale and Party refused, generic GC mark closed, loan mark needs synced entry; fixtures rolled back' as result;
