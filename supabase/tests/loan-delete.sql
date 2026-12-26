-- Physical loan deletion and retry guards. All fixtures are rolled back.
begin;

do $$
declare org uuid; admin_user uuid; party_user uuid; other_user uuid;
  shared uuid := '11111111-1111-4111-8111-111111111111';
  single uuid := '22222222-2222-4222-8222-222222222222';
  withdrawal uuid := '33333333-3333-4333-8333-333333333333';
  gc_link uuid := '44444444-4444-4444-8444-444444444444';
  gc_other uuid := '55555555-5555-4555-8555-555555555555';
begin
  insert into auth.users (id,email,email_confirmed_at,created_at,updated_at) values
    (gen_random_uuid(),'aym-delete-admin@example.invalid',now(),now(),now()),
    (gen_random_uuid(),'aym-delete-party@example.invalid',now(),now(),now()),
    (gen_random_uuid(),'aym-delete-other@example.invalid',now(),now(),now());
  select id into admin_user from auth.users where email='aym-delete-admin@example.invalid';
  select id into party_user from auth.users where email='aym-delete-party@example.invalid';
  select id into other_user from auth.users where email='aym-delete-other@example.invalid';
  insert into public.aym_organizations(name) values ('AYM physical deletion test - rollback only') returning id into org;
  perform set_config('aym.test_org',org::text,true);
  perform set_config('aym.test_admin',admin_user::text,true);
  perform set_config('aym.test_party',party_user::text,true);
  perform set_config('aym.test_other',other_user::text,true);
  insert into public.aym_org_members(organization_id,auth_user_id,role,party_ref,is_active) values
    (org,admin_user,'admin',null,true),(org,party_user,'party','p1',true),(org,other_user,'party','p2',true);
  insert into public.aym_party_forms(id,organization_id,sync_key,party_ref,submitted_by,party_name,party_email,form_type,payload,form_number,status,applied_at,applied_entry_id) values
    (shared,org,'delete-test','p1',party_user,'Member','aym-delete-party@example.invalid','loan_application','{"amount":10000,"form_data":{"termsAccepted":true}}','AYM-DEL-SHARED','approved',now(),'active-exp'),
    (single,org,'delete-test','p1',party_user,'Member','aym-delete-party@example.invalid','loan_application','{"amount":10000,"form_data":{"termsAccepted":true}}','AYM-DEL-SINGLE','approved',now(),'single-exp'),
    (withdrawal,org,'delete-test','p1',party_user,'Member','aym-delete-party@example.invalid','loan_application','{"amount":10000,"form_data":{"termsAccepted":true}}','AYM-DEL-WITHDRAW','pending',null,null),
    (gc_link,org,'delete-test','p1',party_user,'Member','aym-delete-party@example.invalid','guarantor_change','{"form_data":{"loanRecordId":"r-old","loanFormId":"f-old"}}','AYM-DEL-GC-LINK','approved',null,null),
    (gc_other,org,'delete-test','p1',party_user,'Member','aym-delete-party@example.invalid','guarantor_change','{"form_data":{"loanRecordId":"r-other","loanFormId":"f-other"}}','AYM-DEL-GC-OTHER','withdrawn',null,null);
  insert into public.aym_cloud_ledger_snapshots(organization_id,sync_key,data) values (org,'delete-test',jsonb_build_object(
    'parties',jsonb_build_array(jsonb_build_object('id','p1','name','Member','email','aym-delete-party@example.invalid')),
    'entries',jsonb_build_array(
      jsonb_build_object('id','income','partyId','p1','type','income','amount',29800),
      jsonb_build_object('id','old-exp','partyId','p1','type','expense','amount',10000,'loanFormId','f-old','linkedRecordId','r-old','voucherNo','AYM-0003'),
      jsonb_build_object('id','active-exp','partyId','p1','type','expense','amount',10000,'loanFormId','f-active','linkedRecordId','r-active','voucherNo','AYM-0003'),
      jsonb_build_object('id','repay','partyId','p1','type','income','amount',1000,'linkedRecordId','r-old'),
      jsonb_build_object('id','fee','partyId','p1','type','income','amount',100),
      jsonb_build_object('id','single-exp','partyId','p1','type','expense','amount',5000,'loanFormId','f-single','linkedRecordId','r-single')),
    'loanForms',jsonb_build_array(
      jsonb_build_object('id','f-old','partyId','p1','cloudFormId',shared::text,'status','accepted','moduleRecordId','r-old','entryId','old-exp','comNo','AYM-0003'),
      jsonb_build_object('id','f-active','partyId','p1','cloudFormId',shared::text,'status','accepted','moduleRecordId','r-active','entryId','active-exp','comNo','AYM-0003'),
      jsonb_build_object('id','f-single','partyId','p1','cloudFormId',single::text,'status','accepted','moduleRecordId','r-single','entryId','single-exp')),
    'moduleRecords',jsonb_build_array(
      jsonb_build_object('id','r-old','partyId','p1','loanFormId','f-old','expenseEntryId','old-exp','fileChargeEntryId','fee','payments',jsonb_build_array(jsonb_build_object('id','pay','incomeEntryId','repay'))),
      jsonb_build_object('id','r-active','partyId','p1','loanFormId','f-active','expenseEntryId','active-exp'),
      jsonb_build_object('id','r-single','partyId','p1','loanFormId','f-single','expenseEntryId','single-exp'),
      jsonb_build_object('id','r-other','partyId','p1')),
    'guarantorChangeForms',jsonb_build_array(jsonb_build_object('id','gc-linked','loanRecordId','r-old'),jsonb_build_object('id','gc-standalone','loanRecordId','r-other','status','withdrawn'))
  ));
end $$;

create function pg_temp.aym_delete_event_count(p_id uuid) returns int language sql security definer set search_path = '' as $$
  select count(*)::int from public.aym_party_form_events where form_id=p_id;
$$;
grant execute on function pg_temp.aym_delete_event_count(uuid) to authenticated;

set local role authenticated;
do $$
<<loan_delete>>
declare org uuid; admin_user uuid; party_user uuid; other_user uuid; out jsonb; data jsonb;
  shared uuid := '11111111-1111-4111-8111-111111111111'; single uuid := '22222222-2222-4222-8222-222222222222'; withdrawal uuid := '33333333-3333-4333-8333-333333333333'; gc_link uuid := '44444444-4444-4444-8444-444444444444'; gc_other uuid := '55555555-5555-4555-8555-555555555555';
begin
  org:=current_setting('aym.test_org')::uuid; admin_user:=current_setting('aym.test_admin')::uuid; party_user:=current_setting('aym.test_party')::uuid; other_user:=current_setting('aym.test_other')::uuid;
  perform set_config('request.jwt.claim.sub',admin_user::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_user,'role','authenticated')::text,true);
  out:=public.aym_delete_loan(org,'delete-test',shared,'f-old','r-old','old-exp');
  if out->>'active' is distinct from 'true' then raise exception 'distinct active shared application was not preserved: %',out; end if;
  select s.data into data from public.aym_cloud_ledger_snapshots s where s.organization_id=org and s.sync_key='delete-test';
  if exists(select 1 from jsonb_array_elements(data->'entries') e where e->>'id' in ('old-exp','repay','fee')) then raise exception 'linked entries were retained'; end if;
  if exists(select 1 from jsonb_array_elements(data->'loanForms') f where f->>'id'='f-old') or exists(select 1 from jsonb_array_elements(data->'moduleRecords') r where r->>'id'='r-old') then raise exception 'linked loan rows were retained'; end if;
  if not exists(select 1 from jsonb_array_elements(data->'entries') e where e->>'id'='active-exp') or not exists(select 1 from jsonb_array_elements(data->'loanForms') f where f->>'id'='f-active') then raise exception 'distinct active loan was removed'; end if;
  if exists(select 1 from jsonb_array_elements(data->'guarantorChangeForms') g where g->>'id'='gc-linked') or not exists(select 1 from jsonb_array_elements(data->'guarantorChangeForms') g where g->>'id'='gc-standalone') then raise exception 'linked GC was not isolated'; end if;
  if not exists(select 1 from public.aym_party_forms f where f.id=shared) or exists(select 1 from public.aym_party_forms f where f.id=gc_link) or not exists(select 1 from public.aym_party_forms f where f.id=gc_other) then raise exception 'cloud application/GC isolation failed'; end if;
  if pg_temp.aym_delete_event_count(gc_link)<>0 then raise exception 'linked GC trail was retained'; end if;

  out:=public.aym_delete_loan(org,'delete-test',single,'f-single','r-single','single-exp');
  if out->>'active' is distinct from 'false' then raise exception 'single loan deletion was not exclusive: %',out; end if;
  if exists(select 1 from public.aym_party_forms f where f.id=single) or pg_temp.aym_delete_event_count(single)<>0 then raise exception 'cloud application or trail was retained'; end if;
  out:=public.aym_delete_loan(org,'delete-test',single,null,null,null);
  if out->>'ok' is distinct from 'true' then raise exception 'idempotent deletion failed'; end if;
  select s.data into data from public.aym_cloud_ledger_snapshots s where s.organization_id=org and s.sync_key='delete-test';
  if not exists(select 1 from jsonb_array_elements(data->'loanTombstones') t where t->>'kind'='application' and t->>'id'=single::text and t->>'entryId'='single-exp') then raise exception 'canonical retry ID was not retained'; end if;

  -- A stale device omits tombstones and sends deleted rows back. The old
  -- markers must still win and the distinct active copy must remain.
  data:=data-'loanTombstones';
  data:=jsonb_set(data,'{entries}',(data->'entries')||jsonb_build_array(jsonb_build_object('id','old-exp','type','expense','loanFormId','f-old','linkedRecordId','r-old')));
  data:=jsonb_set(data,'{loanForms}',(data->'loanForms')||jsonb_build_array(jsonb_build_object('id','f-old','cloudFormId',shared::text,'status','accepted','moduleRecordId','r-old','entryId','old-exp')));
  update public.aym_cloud_ledger_snapshots set data=loan_delete.data where organization_id=org and sync_key='delete-test';
  select s.data into data from public.aym_cloud_ledger_snapshots s where s.organization_id=org and s.sync_key='delete-test';
  if exists(select 1 from jsonb_array_elements(data->'entries') e where e->>'id'='old-exp') or not exists(select 1 from jsonb_array_elements(data->'entries') e where e->>'id'='active-exp') then raise exception 'stale sync resurrected the deleted loan'; end if;

  perform set_config('request.jwt.claim.sub',party_user::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',party_user,'role','authenticated')::text,true);
  begin
    perform public.aym_delete_loan(org,'delete-test',shared,'f-active','r-active','active-exp');
    raise exception 'Party was allowed to delete a loan';
  exception when others then if sqlstate<>'42501' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',other_user::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',other_user,'role','authenticated')::text,true);
  begin
    perform public.aym_withdraw_party_form(org,withdrawal);
    raise exception 'Another Party was allowed to withdraw';
  exception when others then if sqlstate<>'42501' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',party_user::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',party_user,'role','authenticated')::text,true);
  if not exists(select 1 from public.aym_party_forms f where f.id=withdrawal) then raise exception 'withdrawal fixture disappeared before owner call'; end if;
  if public.aym_verified_email() is null or not exists(select 1 from public.aym_org_members m where m.organization_id=org and m.auth_user_id=party_user and m.party_ref='p1') then raise exception 'owner identity mismatch'; end if;
  out:=public.aym_withdraw_party_form(org,withdrawal);
  if out->>'deleted' is distinct from 'true' then raise exception 'Party withdrawal did not delete the loan application'; end if;
  if exists(select 1 from public.aym_party_forms f where f.id=withdrawal) or pg_temp.aym_delete_event_count(withdrawal)<>0 then raise exception 'withdrawn loan application/trail was retained'; end if;
  out:=public.aym_withdraw_party_form(org,withdrawal);
  if out->>'ok' is distinct from 'true' then raise exception 'withdrawal retry failed'; end if;
end $$;
reset role;
rollback;
select 'PASS: physical linked deletion, distinct active copy, GC isolation, stale sync, Admin-only and Party withdrawal; fixtures rolled back' as result;
