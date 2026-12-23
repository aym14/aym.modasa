-- Self-contained isolation test: runs in CI via `npm run test:db`, or paste it
-- into the SQL Editor as project owner. It creates its own confirmed Auth user
-- and rolls every sample row back.
begin;
do $$
declare org uuid; subject_user uuid; subject_email text;
begin
 -- Self-contained fixture: one confirmed Auth user created inside this
 -- transaction, so the trailing rollback removes it. The script used to pick
 -- whatever confirmed user already existed (and failed on a fresh database
 -- with 'The test email must be verified first'), which is why it could never
 -- run in CI.
 insert into auth.users (id, email, email_confirmed_at, created_at, updated_at)
 values (gen_random_uuid(), 'aym-portal-test@example.invalid', now(), now(), now())
 returning id, lower(email) into subject_user, subject_email;
 insert into public.aym_organizations(name) values ('AYM isolation test - rollback only') returning id into org;
 perform set_config('aym.test_org',org::text,true);
 perform set_config('request.jwt.claim.sub',subject_user::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',subject_user,'role','authenticated')::text,true);
 insert into public.aym_cloud_ledger_snapshots(organization_id,sync_key,data) values(org,'isolation-test',
 replace($fixture${
  "parties":[
    {"id":"own-party","name":"Own sample","email":"__AYM_VERIFIED_TEST_EMAIL__","mobile":"+919876543210","password":"must-not-leak"},
    {"id":"other-party","name":"Other sample","email":"other@example.invalid","mobile":"+919876543211"},
    {"id":"third-party","name":"Third sample"},
    {"id":"fourth-party","name":"Fourth  sample"},{"id":"fifth-party","name":"Fifth sample"}
  ],
  "entries":[
    {"id":"own-entry","partyId":"own-party","categoryId":"cat-1","date":"2026-01-10","type":"income","amount":100,"remarks":"own note","voucherNo":"V-1","privateNote":"must-not-leak"},
    {"id":"other-entry","partyId":"other-party","amount":900,"remarks":"other note"}
  ],
  "categories":[{"id":"cat-1","name":"Donation","type":"income","internalNote":"must-not-leak"}],
  "customModules":[{"id":"mod-1","name":"Loan","kind":"loan","isLoanModule":true,"internalNote":"must-not-leak"}],
  "moduleRecords":[
    {"id":"own-rec","partyId":"own-party","moduleId":"mod-1","amount":100000,"totalInstallments":10,"installmentAmount":10000,"loanDate":"2025-01-05","payments":[{"id":"pay-1","amount":10000,"date":"2025-02-05"},{"id":"pay-2","amount":500,"date":"2025-03-05","paymentType":"penalty"}],"secretAdminField":"must-not-leak"},
    {"id":"other-rec","partyId":"other-party","moduleId":"mod-1","amount":50000,"totalInstallments":12,"installmentAmount":5000,"loanDate":"2025-02-05","payments":[{"id":"pay-9","amount":1000,"date":"2025-03-05"}]}
  ],
  "loanForms":[{"id":"own-loan","partyId":"own-party","comNo":"AYM-L-1","date":"2025-01-05","amount":100000,"status":"approved","moduleRecordId":"own-rec","guarantors":[{"name":"Other sample"},{"name":"Third sample"}],"secretAdminField":"must-not-leak"},
    {"id":"other-loan","partyId":"other-party","comNo":"AYM-L-2","date":"2025-02-05","amount":50000,"status":"approved","moduleRecordId":"other-rec","guarantors":[{"name":"Fourth  sample"}]}],
  "guarantorChangeForms":[
    {"id":"own-gc","loanRecordId":"own-rec","applicantName":"Own sample","reason":"swap","adminNote":"please attach the land paper","internalDraft":"must-not-leak"},
    {"id":"other-gc","loanRecordId":"other-rec","applicantName":"Other sample","reason":"swap"}
  ],
  "messages":[
    {"id":"own-msg","partyId":"own-party","fromRole":"admin","text":"hello own","timestamp":"2026-03-01T10:00:00.000Z"},
    {"id":"other-msg","partyId":"other-party","fromRole":"admin","text":"hello other","timestamp":"2026-03-01T10:00:00.000Z"}
  ],
  "loanPlans":[{"amount":10000,"installments":10}],
  "loanTerms":["\u0ab6\u0ab0\u0aa4 \u0aae\u0ac1\u0a95\u0ab2\u0ac0"],
  "guarantorTerms":["\u0a9c\u0abe\u0ae7\u0ac0\u0aa8 \u0ab6\u0ab0\u0aa4"],
  "logoSettings":{"title":"Ansar Yuva Mandal - Modasa","image":null,"adminSecret":"must-not-leak"},
  "reportColSettings":{"date":true,"adminSecret":"must-not-leak"},
  "users":[{"password":"must-not-leak","email":"__AYM_VERIFIED_TEST_EMAIL__"}]
 }$fixture$::text,'__AYM_VERIFIED_TEST_EMAIL__',subject_email)::jsonb);
 -- The projection policy trusts a confirmed Auth email plus an active Party
 -- membership, so the fixture must grant that membership to the test user.
 insert into public.aym_org_members(organization_id,auth_user_id,role,party_ref,is_active)
 values(org,subject_user,'party','own-party',true)
 on conflict (organization_id,auth_user_id) do update
   set role = excluded.role, party_ref = excluded.party_ref, is_active = true;
end $$;
set local role authenticated;
do $$
declare result jsonb; entry jsonb; dir jsonb;
begin
 select data into result from public.aym_my_party_data() where organization_id=current_setting('aym.test_org')::uuid;
 if result is null or jsonb_array_length(result->'parties')<>1 or jsonb_array_length(result->'entries')<>1 then raise exception 'Own Party scope failed'; end if;
 if result->'entries'->0->>'id'<>'own-entry' then raise exception 'Wrong entry returned'; end if;

 -- The Party screen must see the whole own record, not a stripped summary.
 entry := result->'entries'->0;
 if entry->>'remarks' is distinct from 'own note' or entry->>'voucherNo' is distinct from 'V-1' then raise exception 'Own entry fields were stripped'; end if;
 if jsonb_array_length(result->'moduleRecords')<>1 or jsonb_array_length(result->'moduleRecords'->0->'payments')<>2 then raise exception 'Loan payment schedule missing'; end if;
 if jsonb_array_length(result->'loanForms')<>1 or jsonb_array_length(result->'loanForms'->0->'guarantors')<>2 then raise exception 'Loan application guarantors missing'; end if;
 if (select count(*) from jsonb_array_elements(result->'guarantorChangeForms') g where g->>'id'='own-gc')<>1 then raise exception 'Own guarantor-change form missing'; end if;
 if (select count(*) from jsonb_array_elements(result->'guarantorChangeForms') g where g->>'id'='other-gc')<>0 then raise exception 'Another Party guarantor form leaked'; end if;
 if jsonb_array_length(result->'messages')<>1 or result->'messages'->0->>'id' is distinct from 'own-msg' then raise exception 'Own message inbox wrong'; end if;
 if jsonb_array_length(result->'categories')<>1 or jsonb_array_length(result->'customModules')<>1 then raise exception 'Category/module names missing'; end if;
 if jsonb_array_length(result->'loanPlans')<>1 or result->'loanTerms'->>0 is distinct from 'શરત મુકલી' then raise exception 'Mandal loan slabs or terms missing'; end if;
 if result->'logoSettings'->>'title' is distinct from 'Ansar Yuva Mandal - Modasa' then raise exception 'Letterhead missing'; end if;
 if result->'reportColSettings'->>'date' is distinct from 'true' then raise exception 'Report column settings missing'; end if;

 -- Guarantor directory: names and availability only, no private detail.
 dir := result->'guarantorDirectory';
 if dir is null or jsonb_typeof(dir)<>'object' then raise exception 'Guarantor directory missing'; end if;
 if not exists(select 1 from jsonb_object_keys(dir) k) then raise exception 'Guarantor directory empty'; end if;
 if (select count(*) from jsonb_each(dir) v where v.key='other sample' and exists (select 1 from jsonb_each(v.value) f where f.key in ('mobile','email','balance','amount','address'))) <> 0 then raise exception 'Directory published private contact or money fields'; end if;
 if (result->'guarantorDirectory'->'own sample'->>'hasActiveLoan') is distinct from 'true' then raise exception 'Directory must apply the same loan rules to the viewer'; end if;
 if (result->'guarantorDirectory'->'other sample'->>'available') is distinct from 'false' then raise exception 'Directory must block an active-loan guarantor'; end if;
 if (result->'guarantorDirectory'->'other sample'->>'guaranteeCount') is distinct from '1' then raise exception 'Directory must count existing guarantor roles'; end if;
 if (result->'guarantorChangeForms'->0->>'adminNote') is distinct from 'please attach the land paper' then raise exception 'Admin note for this Party must reach them'; end if;
 if (select count(*) from jsonb_array_elements(result->'guarantorChangeForms') g where g ? 'internalDraft') <> 0 then raise exception 'Internal Admin drafting field must not be published'; end if;
 if (result->'guarantorDirectory'->'fourth sample'->>'available') is distinct from 'false' then raise exception 'Directory must block a member guaranteeing another partys active loan'; end if;
 if (result->'guarantorDirectory'->'fourth sample'->>'guaranteeCount') is distinct from '1' then raise exception 'Directory must match a guarantor name written with extra spaces'; end if;
 if (result->'guarantorDirectory'->'fourth sample'->>'name') is distinct from 'Fourth sample' then raise exception 'Directory must publish the whitespace-collapsed display name'; end if;
 if (result->'guarantorDirectory'->'fifth sample'->>'available') is distinct from 'true' then raise exception 'Directory must keep a clean member selectable'; end if;
 if exists(select 1 from jsonb_object_keys(result->'guarantorDirectory') k where k <> btrim(regexp_replace(k,'\s+',' ','g'))) then raise exception 'Directory keys must be whitespace-collapsed'; end if;
 if jsonb_typeof(result->'moduleRecords'->0->'payments') <> 'array' then raise exception 'Own loan payments must stay an array'; end if;

 -- Allowlists must keep Admin-only values out.
 if result::text like '%must-not-leak%' then raise exception 'Private data leaked'; end if;
 if to_jsonb(result - 'guarantorDirectory')::text like '%other-party%' then raise exception 'Cross-Party record id leaked'; end if;
 if result::text like '%hello other%' then raise exception 'Another Party message leaked'; end if;
 if result::text like '%other note%' then raise exception 'Another Party entry leaked'; end if;
 if exists(select 1 from public.aym_party_portal where organization_id=current_setting('aym.test_org')::uuid and party_ref='other-party') then raise exception 'Cross-Party query succeeded'; end if;
 if exists(select 1 from public.aym_cloud_ledger_snapshots where organization_id=current_setting('aym.test_org')::uuid) then raise exception 'Full Admin snapshot leaked'; end if;
 if has_table_privilege(current_user,'public.aym_party_portal','INSERT,UPDATE,DELETE') then raise exception 'Party has write privileges'; end if;
 if has_function_privilege('anon','public.aym_my_party_data()','EXECUTE') then raise exception 'Anonymous RPC allowed'; end if;
 if has_function_privilege('authenticated','public.aym_rebuild_party_portal()','EXECUTE') then raise exception 'Party may call the projection rebuild'; end if;
end $$;
reset role;
-- Request/profile guards: a name the Admin is allowed to store must never break
-- the Party request, and a short member name must stay savable by that Party.
update public.aym_cloud_ledger_snapshots
   set data = jsonb_set(data,'{parties,0,name}',to_jsonb(repeat(chr(0x0a95),200))), updated_at = now()
 where organization_id = current_setting('aym.test_org')::uuid;
set local role authenticated;
do $$
declare rid uuid; stored text; ok jsonb;
begin
 if (select count(*) from public.aym_party_portal
      where organization_id = current_setting('aym.test_org')::uuid
        and party_ref = 'own-party'
        and length(data->'parties'->0->>'name') = 200) <> 1 then raise exception 'Long name did not reach the projection'; end if;
 rid := public.aym_submit_party_request(current_setting('aym.test_org')::uuid,'isolation-test','own-party',
        'Long name request', 'Message for the request and profile guard');
 select party_name into stored from public.aym_party_requests where id = rid;
 if stored is null then raise exception 'Request with a long party name was rejected'; end if;
 if length(stored) <> 160 then raise exception 'Long party name was not clamped to 160 characters'; end if;
 ok := public.aym_update_my_party_profile(current_setting('aym.test_org')::uuid,'isolation-test','own-party',
        'AB','Father','Address','Business');
 if ok->>'ok' is distinct from 'true' then raise exception 'Two-character profile name rejected'; end if;
 if (select data->'parties'->0->>'name' from public.aym_party_portal
      where organization_id = current_setting('aym.test_org')::uuid and party_ref = 'own-party')
    is distinct from 'AB' then raise exception 'Short rename did not propagate to the projection'; end if;
 begin
   perform public.aym_update_my_party_profile(current_setting('aym.test_org')::uuid,'isolation-test','own-party','   ','','','');
   raise exception 'Blank party name was accepted';
 exception when others then
   -- the RPC raises with a custom SQLSTATE, so a raise_exception handler would
   -- let the expected rejection escape and abort the whole test.
   if sqlstate <> '22023' or sqlerrm <> 'Profile details are invalid.' then raise; end if;
 end;
end $$;
reset role;
-- Removing a Party email from an approved snapshot revokes the projection.
update public.aym_cloud_ledger_snapshots set data=jsonb_set(data,'{parties,0,email}','"revoked@example.invalid"')
where organization_id=current_setting('aym.test_org')::uuid;
set local role authenticated;
do $$ begin
 if exists(select 1 from public.aym_my_party_data() where organization_id=current_setting('aym.test_org')::uuid) then raise exception 'Revoked Party still has access'; end if;
end $$;
reset role;
rollback;
select 'PASS: complete own projection, guarantor directory, whitespace-collapsed keys, request and profile guards, cross-Party denial, secret filtering, no Admin snapshot, no writes, no anonymous access, revocation; fixtures rolled back' as result;
