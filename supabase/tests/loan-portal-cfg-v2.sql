-- Runs in CI via `npm run test:db`. Self-contained fixture; rolled back.
--
-- Guards 20261225130000 (loan redesign Step 2):
--   * shared.loanCfg reaches the Party portal (whitelisted fields only, so the
--     Party computes penalties from the same config as the Admin — B2)
--   * own moduleRecords carry waivers[] + legacy penaltyWaived (B1)
--   * another Party's records/waivers never leak into the projection

begin;

do $$
declare org uuid; subject_user uuid; subject_email text;
begin
  insert into auth.users (id, email, email_confirmed_at, created_at, updated_at)
  values (gen_random_uuid(), 'aym-loan-cfg-test@example.invalid', now(), now(), now())
  returning id, lower(email) into subject_user, subject_email;
  insert into public.aym_organizations(name) values ('AYM loan cfg test - rollback only') returning id into org;
  perform set_config('aym.test_org', org::text, true);
  perform set_config('request.jwt.claim.sub', subject_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', subject_user, 'role', 'authenticated')::text, true);
  insert into public.aym_cloud_ledger_snapshots(organization_id, sync_key, data) values (org, 'loan-cfg-test',
  replace($fixture${
    "parties":[
      {"id":"own-party","name":"Own sample","email":"__AYM_VERIFIED_TEST_EMAIL__"},
      {"id":"other-party","name":"Other sample","email":"other@example.invalid"}
    ],
    "entries":[],
    "categories":[],
    "customModules":[{"id":"mod-1","name":"Loan","kind":"loan","isLoanModule":true}],
    "moduleRecords":[
      {"id":"own-rec","partyId":"own-party","moduleId":"mod-1","amount":100000,"totalInstallments":10,"installmentAmount":10000,"loanDate":"2026-01-05","penaltyPercent":8,"penaltyWaived":1500,"waivers":[{"waiverId":"w1","amountPaise":150000,"reason":"test waiver"}],"payments":[{"id":"pay-1","amount":10000,"date":"2026-02-10"}],"secretAdminField":"must-not-leak"},
      {"id":"other-rec","partyId":"other-party","moduleId":"mod-1","amount":50000,"penaltyWaived":999,"waivers":[{"waiverId":"w9","amountPaise":99900}],"secretAdminField":"must-not-leak"}
    ],
    "loanForms":[],
    "guarantorChangeForms":[],
    "messages":[],
    "loanPlans":[{"slabId":"slab_1_10000","amount":10000,"installments":10,"installmentAmount":1000,"lastAmount":1000,"guarantors":2,"land":"---"}],
    "loanTerms":[],
    "guarantorTerms":[],
    "loanCfg":{"penaltyPercent":8,"dueDay":10,"cutoffDay":15,"assessDay":11,"graceDays":0,"penaltyCapMonths":3,"oneLoanPerMember":1,"minGuarantors":2,"reminders":1,"reminderDays":3,"excludePendingTotals":1,"cfgVersion":5,"updatedAt":"2026-12-25T00:00:00.000Z","interestNote":"test note","formNote":"test form note","adminSecret":"must-not-leak"}
  }$fixture$::text, '__AYM_VERIFIED_TEST_EMAIL__', subject_email)::jsonb);
  insert into public.aym_org_members(organization_id, auth_user_id, role, party_ref, is_active)
  values (org, subject_user, 'party', 'own-party', true)
  on conflict (organization_id, auth_user_id) do update
    set role = excluded.role, party_ref = excluded.party_ref, is_active = true;
end $$;

set local role authenticated;
do $$
declare result jsonb; rec jsonb;
begin
  select data into result from public.aym_my_party_data() where organization_id = current_setting('aym.test_org')::uuid;
  if result is null then raise exception 'Party projection missing'; end if;

  -- B2: shared loanCfg present with Admin values, secrets stripped.
  if (result->'loanCfg'->>'penaltyPercent') is distinct from '8' then raise exception 'loanCfg penaltyPercent missing/wrong'; end if;
  if (result->'loanCfg'->>'cfgVersion') is distinct from '5' then raise exception 'loanCfg cfgVersion missing'; end if;
  if (result->'loanCfg'->>'penaltyCapMonths') is distinct from '3' then raise exception 'loanCfg penaltyCapMonths missing'; end if;
  if (result->'loanCfg'->'adminSecret') is not null then raise exception 'loanCfg leaked a non-whitelisted field'; end if;

  -- B1: waivers + legacy penaltyWaived on the Party's OWN record only.
  if jsonb_array_length(result->'moduleRecords') <> 1 then raise exception 'Other Party record leaked'; end if;
  rec := result->'moduleRecords'->0;
  if rec->>'id' is distinct from 'own-rec' then raise exception 'Wrong record projected'; end if;
  if jsonb_array_length(rec->'waivers') <> 1 then raise exception 'waivers[] missing from projection (B1)'; end if;
  if (rec->'waivers'->0->>'amountPaise') is distinct from '150000' then raise exception 'waiver amount wrong'; end if;
  if (rec->>'penaltyWaived') is distinct from '1500' then raise exception 'legacy penaltyWaived missing'; end if;
  if rec->'secretAdminField' is not null then raise exception 'Record secret field leaked'; end if;
end $$;
reset role;

rollback;
select 'PASS: loanCfg whitelisted to Party portal, waivers/penaltyWaived only on own record, no secrets, fixtures rolled back' as result;
