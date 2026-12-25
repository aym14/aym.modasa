-- Runs in CI via `npm run test:db`. Self-contained fixture; rolled back.
--
-- Guards 20261225131000 (loan redesign Step 3): aym_submit_party_form now
-- enforces, from the Party's own portal projection,
--   * amount equals a synced slab amount
--   * guarantor count equals that slab's guarantors
--   * form_data.termsAccepted = true, mobile 10-13 digits
--   * oneLoanPerMember: a principal-outstanding record blocks a new loan
--   * idempotencyKey: a retry returns the original application id

begin;

do $$
declare org uuid; u1 uuid; u2 uuid;
begin
  insert into auth.users (id, email, email_confirmed_at, created_at, updated_at)
  values (gen_random_uuid(), 'aym-loan-submit-own@example.invalid', now(), now(), now())
  returning id into u1;
  insert into auth.users (id, email, email_confirmed_at, created_at, updated_at)
  values (gen_random_uuid(), 'aym-loan-submit-other@example.invalid', now(), now(), now())
  returning id into u2;
  insert into public.aym_organizations(name) values ('AYM loan submit test - rollback only') returning id into org;
  perform set_config('aym.test_org', org::text, true);
  perform set_config('aym.test_u1', u1::text, true);
  perform set_config('aym.test_u2', u2::text, true);
  insert into public.aym_cloud_ledger_snapshots(organization_id, sync_key, data) values (org, 'loan-submit-test',
  replace(replace($fixture${
    "parties":[
      {"id":"own-party","name":"Own sample","email":"__E1__"},
      {"id":"other-party","name":"Other sample","email":"__E2__"}
    ],
    "entries":[],
    "categories":[],
    "customModules":[{"id":"mod-1","name":"Loan","kind":"loan","isLoanModule":true}],
    "moduleRecords":[
      {"id":"own-rec","partyId":"own-party","moduleId":"mod-1","amount":10000,"totalInstallments":10,"installmentAmount":1000,"payments":[{"id":"pay-1","amount":10000,"date":"2026-02-10"}]},
      {"id":"other-rec","partyId":"other-party","moduleId":"mod-1","amount":10000,"totalInstallments":10,"installmentAmount":1000,"payments":[]}
    ],
    "loanForms":[],
    "guarantorChangeForms":[],
    "messages":[],
    "loanPlans":[{"slabId":"s1","amount":10000,"fileCharge":500,"installments":10,"installmentAmount":1000,"lastAmount":1000,"guarantors":2,"land":"---"}],
    "loanTerms":[],
    "guarantorTerms":[],
    "loanCfg":{"penaltyPercent":20,"dueDay":10,"cutoffDay":15,"assessDay":11,"graceDays":0,"penaltyCapMonths":3,"oneLoanPerMember":1,"cfgVersion":5,"updatedAt":"2026-12-25T00:00:00.000Z"}
  }$fixture$::text, '__E1__', 'aym-loan-submit-own@example.invalid'), '__E2__', 'aym-loan-submit-other@example.invalid')::jsonb);
end $$;

set local role authenticated;
do $$
declare org uuid; u1 uuid; valid jsonb; got uuid; got2 uuid;
begin
  org := current_setting('aym.test_org')::uuid;
  u1 := current_setting('aym.test_u1')::uuid;
  perform set_config('request.jwt.claim.sub', u1::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u1, 'role', 'authenticated')::text, true);

  valid := '{"amount":10000,"purpose":"medical treatment","mobile":"9876543210","guarantors":["G One","G Two"],"idempotencyKey":"k-valid-1","form_data":{"termsAccepted":true}}'::jsonb;

  -- happy path + idempotent retry returns the same application
  got := public.aym_submit_party_form(org, 'loan-submit-test', 'own-party', 'loan_application', valid);
  if got is null then raise exception 'Valid loan application refused'; end if;
  got2 := public.aym_submit_party_form(org, 'loan-submit-test', 'own-party', 'loan_application', valid);
  if got2 is distinct from got then raise exception 'Idempotent retry created a second application'; end if;

  -- error cases must not reuse the happy-path idempotency key (a retry with
  -- the same key correctly returns the original application before checks)
  valid := valid - 'idempotencyKey';

  -- amount that is no slab
  begin
    perform public.aym_submit_party_form(org, 'loan-submit-test', 'own-party', 'loan_application',
      jsonb_set(valid, '{amount}', '9999'::jsonb));
    raise exception 'Non-slab amount was accepted';
  exception when others then
    if sqlstate <> '22023' or sqlerrm <> 'Loan slab does not match the requested amount.' then raise; end if;
  end;

  -- guarantor count below the slab's 2
  begin
    perform public.aym_submit_party_form(org, 'loan-submit-test', 'own-party', 'loan_application',
      jsonb_set(valid, '{guarantors}', '["Only One"]'::jsonb));
    raise exception 'Short guarantor count was accepted';
  exception when others then
    if sqlstate <> '22023' or sqlerrm <> 'Loan guarantor count does not match the slab.' then raise; end if;
  end;

  -- terms not accepted
  begin
    perform public.aym_submit_party_form(org, 'loan-submit-test', 'own-party', 'loan_application',
      jsonb_set(valid, '{form_data,termsAccepted}', 'false'::jsonb));
    raise exception 'Terms-less application was accepted';
  exception when others then
    if sqlstate <> '22023' or sqlerrm <> 'Loan terms are not accepted.' then raise; end if;
  end;

  -- mobile too short
  begin
    perform public.aym_submit_party_form(org, 'loan-submit-test', 'own-party', 'loan_application',
      jsonb_set(valid, '{mobile}', '"12345"'::jsonb));
    raise exception 'Short mobile was accepted';
  exception when others then
    if sqlstate <> '22023' or sqlerrm <> 'Loan application has an invalid mobile number.' then raise; end if;
  end;

  -- guarantor_change branch untouched by the loan checks
  got := public.aym_submit_party_form(org, 'loan-submit-test', 'own-party', 'guarantor_change',
    '{"loan_reference":"AYM-1","old_guarantor":"Old G","new_guarantor":"New G","reason":"family moved"}'::jsonb);
  if got is null then raise exception 'Valid guarantor-change application refused'; end if;
end $$;

do $$
declare org uuid; u2 uuid;
begin
  org := current_setting('aym.test_org')::uuid;
  u2 := current_setting('aym.test_u2')::uuid;
  perform set_config('request.jwt.claim.sub', u2::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u2, 'role', 'authenticated')::text, true);
  -- other-party still owes the full principal on other-rec: submit must refuse
  begin
    perform public.aym_submit_party_form(org, 'loan-submit-test', 'other-party', 'loan_application',
      '{"amount":10000,"purpose":"medical treatment","mobile":"9876543210","guarantors":["G One","G Two"],"idempotencyKey":"k-other-1","form_data":{"termsAccepted":true}}'::jsonb);
    raise exception 'Application with an active loan was accepted';
  exception when others then
    if sqlstate <> '23505' or sqlerrm <> 'You already have an active loan.' then raise; end if;
  end;
end $$;
reset role;

rollback;
select 'PASS: slab match, guarantor count, terms, mobile digits, active-loan block, idempotent retry; GC branch intact; fixtures rolled back' as result;
