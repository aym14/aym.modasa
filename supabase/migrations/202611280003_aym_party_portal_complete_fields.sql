-- ============================================================================
-- Party portal: complete, privacy-safe field projection.
--
-- Earlier projections kept only a handful of fields per record, so a Party
-- opening their own phone saw entries without remarks/voucher numbers, loan
-- applications without the guarantor block or installment plan, no payment
-- schedules, no messages, no guarantor-change forms, no Mandal loan slabs /
-- terms / letterhead, and no guarantor directory. Half of the Party screens
-- therefore rendered empty.
--
-- This migration widens every allowlist to the full field set the Party app
-- actually reads, adds the missing collections, and publishes a privacy-safe
-- "guarantor directory" so the Available Guarantors screen and the guarantor
-- name autofill work on a Party device exactly like on the Admin device.
--
-- Privacy rules kept intact:
--   * other Parties are never published, except through the guarantor
--     directory, which carries name + availability only (no mobile, no email,
--     no balance, no per-record money).
--   * messages / guarantor forms are filtered to rows belonging to this Party.
--   * the Admin's `users` accounts, account metadata and sync config stay out.
-- ============================================================================
begin;

-- ---------------------------------------------------------------------------
-- Helpers. Ledger JSON is user-editable, so every cast must be guarded — a
-- bad value may never raise inside a trigger on the Admin's snapshot write.
-- ---------------------------------------------------------------------------
create or replace function public.aym_num(obj jsonb, key text)
returns numeric language sql immutable set search_path = '' as $$
  select case
    when obj is null then 0
    when jsonb_typeof(obj -> key) = 'number'
      and obj ->> key ~ '^-?[0-9]+([.][0-9]+)?$' then (obj ->> key)::numeric
    when jsonb_typeof(obj -> key) = 'string'
      and btrim(obj ->> key) ~ '^-?[0-9]+([.][0-9]+)?$' then btrim(obj ->> key)::numeric
    else 0
  end;
$$;

create or replace function public.aym_arr(obj jsonb, key text)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(obj -> key) = 'array' then obj -> key else '[]'::jsonb end;
$$;

-- Principal already paid on a loan module record: every non-penalty payment
-- dated on or before the projection day, capped at the loan amount. Mirrors
-- getRecordPrincipalPaid() in the app; the ISO date prefix is compared as text
-- so a malformed date can never abort the snapshot write.
create or replace function public.aym_paid_principal(rec jsonb, as_of text)
returns numeric language sql immutable set search_path = '' as $$
  select greatest(0, least(
    public.aym_num(rec, 'amount'),
    coalesce((
      select sum(public.aym_num(p, 'amount'))
      from jsonb_array_elements(public.aym_arr(rec, 'payments')) p
      where public.aym_num(p, 'amount') > 0
        and coalesce(p ->> 'paymentType', '') <> 'penalty'
        and coalesce(btrim(p ->> 'remarks'), '') <> 'લોન દંડ'
        and coalesce(p ->> 'date', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
        and left(p ->> 'date', 10) <= as_of
    ), 0)
  ));
$$;

revoke all on function public.aym_num(jsonb, text) from public, anon, authenticated;
revoke all on function public.aym_arr(jsonb, text) from public, anon, authenticated;
revoke all on function public.aym_paid_principal(jsonb, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Privacy-safe guarantor directory, keyed by lower(trim(name)). Computed once
-- per snapshot write and shared by every Party row of that snapshot.
-- ---------------------------------------------------------------------------
create or replace function public.aym_portal_guarantor_directory(snapshot jsonb)
returns jsonb language sql stable set search_path = '' as $$
  with recs as (
    select r ->> 'id' as id,
           r ->> 'partyId' as party_id,
           (public.aym_num(r, 'totalInstallments') > 0) as is_loan,
           greatest(0, public.aym_num(r, 'amount')
                      - public.aym_paid_principal(r, to_char(current_date, 'YYYY-MM-DD'))) as outstanding,
           public.aym_num(r, 'amount') as amount
    from jsonb_array_elements(public.aym_arr(snapshot, 'moduleRecords')) r
    where nullif(r ->> 'id', '') is not null
  ),
  own as (
    select party_id, bool_or(is_loan and outstanding > 0.005) as has_active_loan
    from recs
    where party_id is not null
    group by party_id
  ),
  roles as (
    -- whitespace-collapsed key: 'Suresh  Shah' and 'Suresh Shah' are one person
    select distinct lower(btrim(regexp_replace(g ->> 'name', '\s+', ' ', 'g'))) as gkey,
           l ->> 'id' as form_id,
           coalesce(r.outstanding > 0.005, false) as role_active,
           coalesce(r.amount > 0 and r.outstanding <= r.amount / 2, false) as role_half_paid
    from jsonb_array_elements(public.aym_arr(snapshot, 'loanForms')) l
    cross join lateral jsonb_array_elements(public.aym_arr(l, 'guarantors')) g
    left join recs r on r.id = l ->> 'moduleRecordId'
    where nullif(btrim(regexp_replace(coalesce(g ->> 'name', ''), '\s+', ' ', 'g')), '') is not null
  ),
  role_agg as (
    select gkey,
           count(*) as guarantee_count,
           bool_or(role_active and not role_half_paid) as blocks,
           bool_or(role_active and role_half_paid) as partials
    from roles
    group by gkey
  ),
  per_party as (
    select lower(btrim(regexp_replace(p ->> 'name', '\s+', ' ', 'g'))) as pkey,
           p ->> 'id' as pid,
           btrim(regexp_replace(p ->> 'name', '\s+', ' ', 'g')) as pname,
           coalesce(o.has_active_loan, false) as has_active_loan,
           coalesce(ra.guarantee_count, 0) as guarantee_count,
           coalesce(ra.blocks, false) as blocks,
           coalesce(ra.partials, false) as partials
    from jsonb_array_elements(public.aym_arr(snapshot, 'parties')) p
    left join own o on o.party_id = p ->> 'id'
    left join role_agg ra on ra.gkey = lower(btrim(regexp_replace(p ->> 'name', '\s+', ' ', 'g')))
    where nullif(btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g')), '') is not null
      and length(btrim(regexp_replace(p ->> 'name', '\s+', ' ', 'g'))) >= 3
  )
  select coalesce(jsonb_object_agg(x.pkey, x.info), '{}'::jsonb)
  from (
    select pkey,
           jsonb_build_object(
             'id', min(pid),
             'name', min(pname),
             'hasActiveLoan', bool_or(has_active_loan),
             'guaranteeCount', max(guarantee_count),
             'available', bool_and(has_active_loan = false) and bool_and(blocks = false),
             'partial', bool_and(has_active_loan = false) and bool_and(blocks = false)
                        and bool_or(partials = true)
           ) as info
    from per_party
    where pkey is not null
    group by pkey
  ) x;
$$;

revoke all on function public.aym_portal_guarantor_directory(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Full Party projection.
-- ---------------------------------------------------------------------------
create or replace function public.aym_rebuild_party_portal()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  p jsonb;
  pid text;
  mail text;
  own_entries jsonb;
  own_loans jsonb;
  own_modules jsonb;
  own_gc jsonb;
  own_messages jsonb;
  cats jsonb;
  mods jsonb;
  shared jsonb;
  gc_rec_ids text[];
  has_any boolean;
begin
  -- Only a payload that really looks like an Admin ledger sync may change the
  -- projections. The app always writes both collections, so a partial, foreign
  -- or hand-made write (a repair, a foreign importer, a legacy client) must
  -- leave the last good projection alone instead of locking every Party out.
  if jsonb_typeof(NEW.data -> 'parties') is distinct from 'array'
     or jsonb_typeof(NEW.data -> 'entries') is distinct from 'array' then
    return NEW;
  end if;

  delete from public.aym_party_portal
   where organization_id = NEW.organization_id and sync_key = NEW.sync_key;

  -- Wiping above is deliberate: removing a Party e-mail must revoke its row.
  -- If no party carries a usable e-mail any more, the rebuild stops here.
  select count(*) > 0 into has_any
  from jsonb_array_elements(NEW.data -> 'parties') q
  where nullif(q ->> 'id', '') is not null
    and lower(btrim(coalesce(q ->> 'email', '')))
        ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$';
  if not has_any then
    return NEW;
  end if;

  -- Shared, non-sensitive Mandal configuration so the Party's own form editors
  -- show the same slabs, terms and letterhead the Admin sees. The logo image is
  -- only copied while it stays small, so N projections cannot bloat the row.
  shared := jsonb_build_object(
    'loanPlans', public.aym_arr(NEW.data, 'loanPlans'),
    'loanTerms', public.aym_arr(NEW.data, 'loanTerms'),
    'guarantorTerms', public.aym_arr(NEW.data, 'guarantorTerms'),
    'logoSettings', case
      when jsonb_typeof(NEW.data -> 'logoSettings') = 'object'
        then jsonb_strip_nulls(jsonb_build_object(
               'title', NEW.data -> 'logoSettings' ->> 'title',
               'image', case when coalesce(length(NEW.data -> 'logoSettings' ->> 'image'), 0) <= 120000
                             then NEW.data -> 'logoSettings' -> 'image' end))
      else '{}'::jsonb end,
    'reportColSettings', case
      when jsonb_typeof(NEW.data -> 'reportColSettings') = 'object'
        then public.aym_pick_fields(NEW.data -> 'reportColSettings',
              array['date','party','category','type','amount','paymentMode','voucherNo','remarks','accountType'])
      else '{}'::jsonb end,
    -- name + availability only: no mobile, e-mail, balance or money figures.
    'guarantorDirectory', public.aym_portal_guarantor_directory(NEW.data)
  );

  for p in select value from jsonb_array_elements(NEW.data -> 'parties') loop
    pid := p ->> 'id';
    mail := lower(btrim(coalesce(p ->> 'email', '')));
    if nullif(pid, '') is null
       or mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      continue;
    end if;

    -- Own ledger entries: every column the Party screen prints or totals.
    select coalesce(jsonb_agg(public.aym_pick_fields(e, array[
      'id','partyId','categoryId','date','type','amount','paymentMode','accountType','receiptNo',
      'status','remarks','voucherNo','linkedRecordId','linkedType','linkedModuleId','linkedPaymentId',
      'loanFormId','loanType','pending','pendingBy','approvedBy','approvedAt','entryNo',
      'createdAt','updatedAt','timestamp'
    ] ) order by nullif(e ->> 'date','') desc nulls last, nullif(e ->> 'timestamp','') desc nulls last), '[]'::jsonb)
      into own_entries
    from jsonb_array_elements(public.aym_arr(NEW.data, 'entries')) e
    where e ->> 'partyId' = pid;

    -- Own loan applications, including the guarantor block and review trail.
    select coalesce(jsonb_agg(public.aym_pick_fields(l, array[
      'id','partyId','borrowerName','borrowerMobile','date','passDate','comNo','chequeNo','amount','loanAmount',
      'guardianName','guardianMobile','address','occupation','reason','fileCharge','fileFee','planIdx','planIndex',
      'installments','installmentAmount','lastAmount','guarantorsCount','land','guarantors','status','termsAccepted',
      'reviewNote','acceptedBy','acceptedByName','acceptedAt','submittedBy','submittedAt','entryId','moduleRecordId',
      'createdAt','updatedAt'
    ] ) order by nullif(l ->> 'date','') desc nulls last, nullif(l ->> 'createdAt','') desc nulls last), '[]'::jsonb)
      into own_loans
    from jsonb_array_elements(public.aym_arr(NEW.data, 'loanForms')) l
    where l ->> 'partyId' = pid;

    -- Own module (loan) records with the full payment schedule.
    select coalesce(jsonb_agg(public.aym_pick_fields(r, array[
      'id','partyId','moduleId','name','date','amount','loanAmount','status','paidAmount','balance',
      'payments','remarks','expenseEntryId','fileChargeEntryId','fileCharge','totalInstallments',
      'installmentAmount','loanDate','instStartDate','instEndDate','lastInstallmentAmount','penaltyPercent',
      'loanFormId','loanComNo','createdAt','updatedAt'
    ] ) order by nullif(r ->> 'date','') desc nulls last), '[]'::jsonb)
      into own_modules
    from jsonb_array_elements(public.aym_arr(NEW.data, 'moduleRecords')) r
    where r ->> 'partyId' = pid;

    select coalesce(array_agg(distinct r ->> 'id'), '{}') into gc_rec_ids
    from jsonb_array_elements(public.aym_arr(NEW.data, 'moduleRecords')) r
    where r ->> 'partyId' = pid and nullif(r ->> 'id', '') is not null;

    select coalesce(jsonb_agg(public.aym_pick_fields(f, array[
      'id','comNo','date','partyId','loanRecordId','loanFormId','applicantName','loanDate','loanAmount',
      'paidInstallments','paidAmount','outstanding','reason','oldGuarantors','newGuarantors','status',
      'reviewNote','adminNote','submittedBy','submittedByName','createdAt','updatedAt'
    ] ) order by nullif(f ->> 'date','') desc nulls last), '[]'::jsonb)
      into own_gc
    from jsonb_array_elements(public.aym_arr(NEW.data, 'guarantorChangeForms')) f
    where f ->> 'partyId' = pid
       or (nullif(btrim(coalesce(f ->> 'applicantName', '')), '') is not null
           and lower(btrim(f ->> 'applicantName')) = lower(btrim(coalesce(p ->> 'name', ''))))
       or coalesce(f ->> 'loanRecordId', '') = any (gc_rec_ids);

    -- Own inbox only: Admin->Party and Party->Admin rows for this member.
    select coalesce(jsonb_agg(public.aym_pick_fields(m, array[
      'id','partyId','partyName','fromRole','fromName','text','timestamp','createdAt','readByAdmin','readByParty'
    ] ) order by nullif(m ->> 'timestamp','') desc nulls last, nullif(m ->> 'createdAt','') desc nulls last), '[]'::jsonb)
      into own_messages
    from jsonb_array_elements(public.aym_arr(NEW.data, 'messages')) m
    where m ->> 'partyId' = pid;

    -- Categories and modules this Party can actually see, so names render in
    -- the ledger, the loan receipt and the print/PDF headers.
    select coalesce(jsonb_agg(public.aym_pick_fields(c, array['id','name','type'])), '[]'::jsonb)
      into cats
    from jsonb_array_elements(public.aym_arr(NEW.data, 'categories')) c
    where exists (select 1 from jsonb_array_elements(own_entries) x where x ->> 'categoryId' = c ->> 'id');

    select coalesce(jsonb_agg(public.aym_pick_fields(m, array[
      'id','name','kind','isLoanModule','distBehaviour','givenCatId','recoveryCatId','fileChargeCatId'
    ])), '[]'::jsonb)
      into mods
    from jsonb_array_elements(public.aym_arr(NEW.data, 'customModules')) m
    where exists (select 1 from jsonb_array_elements(own_modules) x where x ->> 'moduleId' = m ->> 'id');

    insert into public.aym_party_portal(organization_id, sync_key, party_ref, email, data, updated_at)
    values (
      NEW.organization_id, NEW.sync_key, pid, mail,
      jsonb_build_object(
        'parties', jsonb_build_array(public.aym_pick_fields(p, array[
          'id','name','email','mobile','fatherName','guardianName','address','occupation','createdAt'
        ])),
        'entries', own_entries,
        'loanForms', own_loans,
        'moduleRecords', own_modules,
        'guarantorChangeForms', own_gc,
        'messages', own_messages,
        'categories', cats,
        'customModules', mods
      ) || shared,
      NEW.updated_at
    )
    on conflict (organization_id, sync_key, party_ref) do update
      set email = excluded.email,
          data = excluded.data,
          updated_at = excluded.updated_at;
  end loop;

  return NEW;
end;
$$;

revoke all on function public.aym_rebuild_party_portal() from public, anon, authenticated;

-- Backfill existing approved snapshots; the trigger is transactional with the update.
update public.aym_cloud_ledger_snapshots set data = data;

commit;
