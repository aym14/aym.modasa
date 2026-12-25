-- Step 2 of the loan redesign (LOAN-NEW-PROCESS-GU.md): sync loan settings
-- and penalty waivers to the Party portal.
--   * shared.loanCfg: whitelisted Admin loan settings from the snapshot, so
--     every device and the Party portal compute penalties from ONE config (B2).
--     Text notes are Mandal-wide wording already shown on the loan form.
--   * own moduleRecords now carry 'waivers' (append-only waiver entries) and
--     legacy 'penaltyWaived', so a waiver granted by the Admin is visible to
--     the Party instead of the Party seeing the full penalty forever (B1).
-- Everything else in aym_rebuild_party_portal() is unchanged from
-- 202612080002 (copied verbatim below with only these two additions).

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
  fee_cfg jsonb;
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

  -- A Party needs an id, nothing else: no e-mail and no mobile are required for
  -- a Party to own its own books.
  select count(*) > 0 into has_any
  from jsonb_array_elements(NEW.data -> 'parties') q
  where nullif(q ->> 'id', '') is not null;
  if not has_any then
    return NEW;
  end if;

  -- Optional shared member-fee rate schedule (non-sensitive Mandal config).
  fee_cfg := null;
  if jsonb_typeof(NEW.data -> 'memberFeeConfig') = 'object' then
    fee_cfg := jsonb_strip_nulls(jsonb_build_object(
      'defaultRate', case
        when jsonb_typeof(NEW.data -> 'memberFeeConfig' -> 'defaultRate') = 'number'
         and (NEW.data -> 'memberFeeConfig' ->> 'defaultRate')::numeric > 0
          then NEW.data -> 'memberFeeConfig' -> 'defaultRate' end,
      'rateHistory', case
        when jsonb_typeof(NEW.data -> 'memberFeeConfig' -> 'rateHistory') = 'array'
          then (
            select coalesce(jsonb_agg(sub.item order by sub.fm asc), '[]'::jsonb)
            from (
              select
                rh ->> 'fromMonth' as fm,
                public.aym_pick_fields(rh, array['fromMonth','amount']) as item
              from jsonb_array_elements(NEW.data -> 'memberFeeConfig' -> 'rateHistory') rh
              where jsonb_typeof(rh) = 'object'
                and coalesce(rh ->> 'fromMonth', '') ~ '^\d{4}-(0[1-9]|1[0-2])$'
                and jsonb_typeof(rh -> 'amount') = 'number'
                and (rh ->> 'amount')::numeric > 0
              order by rh ->> 'fromMonth' asc
              limit 200
            ) sub
          ) end
    ));
    if fee_cfg = '{}'::jsonb then
      fee_cfg := null;
    end if;
  end if;

  -- Shared, non-sensitive Mandal configuration so the Party's own form editors
  -- show the same slabs, terms, fee schedule and letterhead the Admin sees.
  -- The logo image is only copied while it stays small, so N projections cannot
  -- bloat the row.
  shared := jsonb_build_object(
    'loanPlans', public.aym_arr(NEW.data, 'loanPlans'),
    'loanTerms', public.aym_arr(NEW.data, 'loanTerms'),
    'guarantorTerms', public.aym_arr(NEW.data, 'guarantorTerms'),
    'loanCfg', case
      when jsonb_typeof(NEW.data -> 'loanCfg') = 'object'
        then public.aym_pick_fields(NEW.data -> 'loanCfg',
              array['penaltyPercent','dueDay','cutoffDay','assessDay','graceDays','penaltyCapMonths',
                    'oneLoanPerMember','minGuarantors','reminders','reminderDays','excludePendingTotals',
                    'cfgVersion','updatedAt','interestNote','formNote'])
      else '{}'::jsonb end,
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
  ) || case
    when fee_cfg is not null then jsonb_build_object('memberFeeConfig', fee_cfg)
    else '{}'::jsonb
  end;

  for p in select value from jsonb_array_elements(NEW.data -> 'parties') loop
    pid := p ->> 'id';
    if nullif(pid, '') is null then
      continue;
    end if;
    mail := public.aym_party_portal_key(NEW.organization_id, pid);

    -- Own ledger entries: every column the Party screen prints, allocates or totals.
    select coalesce(jsonb_agg(public.aym_pick_fields(e, array[
      'id','partyId','categoryId','date','type','amount','paymentMode','accountType','receiptNo',
      'status','remarks','voucherNo','linkedRecordId','linkedType','linkedModuleId','linkedPaymentId',
      'loanFormId','loanType','pending','pendingBy','approvedBy','approvedAt','entryNo',
      'feeAllocations','createdAt','updatedAt','timestamp'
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

    select coalesce(jsonb_agg(public.aym_pick_fields(r, array[
      'id','partyId','moduleId','name','date','amount','loanAmount','status','paidAmount','balance',
      'payments','remarks','expenseEntryId','fileChargeEntryId','fileCharge','totalInstallments',
      'installmentAmount','loanDate','instStartDate','instEndDate','lastInstallmentAmount','penaltyPercent',
      'loanFormId','loanComNo','waivers','penaltyWaived','createdAt','updatedAt'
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

    select coalesce(jsonb_agg(public.aym_pick_fields(m, array[
      'id','partyId','partyName','fromRole','fromName','text','timestamp','createdAt','readByAdmin','readByParty'
    ] ) order by nullif(m ->> 'timestamp','') desc nulls last, nullif(m ->> 'createdAt','') desc nulls last), '[]'::jsonb)
      into own_messages
    from jsonb_array_elements(public.aym_arr(NEW.data, 'messages')) m
    where m ->> 'partyId' = pid;

    -- Categories used by the Party's own entries, plus the income member-fee
    -- category metadata so Parties with 0 paid entries still navigate straight
    -- into their monthly fee ledger.
    select coalesce(jsonb_agg(public.aym_pick_fields(c, array['id','name','type'])), '[]'::jsonb)
      into cats
    from jsonb_array_elements(public.aym_arr(NEW.data, 'categories')) c
    where exists (select 1 from jsonb_array_elements(own_entries) x where x ->> 'categoryId' = c ->> 'id')
       or (
         coalesce(c ->> 'type', '') = 'income'
         and (
           strpos(regexp_replace(lower(coalesce(c ->> 'name', '')), '\s+', '', 'g'), 'સભ્યફી') > 0
           or strpos(regexp_replace(lower(coalesce(c ->> 'name', '')), '\s+', '', 'g'), 'memberfee') > 0
           or strpos(regexp_replace(lower(coalesce(c ->> 'name', '')), '\s+', '', 'g'), 'membershipfee') > 0
         )
       );

    -- Custom modules used by the Party's own records, plus non-loan member-fee
    -- module metadata (member-fee modules derive rows from entries, not records).
    select coalesce(jsonb_agg(public.aym_pick_fields(m, array[
      'id','name','kind','isLoanModule','distBehaviour','givenCatId','recoveryCatId','fileChargeCatId'
    ])), '[]'::jsonb)
      into mods
    from jsonb_array_elements(public.aym_arr(NEW.data, 'customModules')) m
    where exists (select 1 from jsonb_array_elements(own_modules) x where x ->> 'moduleId' = m ->> 'id')
       or (
         coalesce(m -> 'isLoanModule', 'false'::jsonb) is distinct from 'true'::jsonb
         and (
           strpos(regexp_replace(lower(coalesce(m ->> 'name', '')), '\s+', '', 'g'), 'સભ્યફી') > 0
           or strpos(regexp_replace(lower(coalesce(m ->> 'name', '')), '\s+', '', 'g'), 'memberfee') > 0
           or strpos(regexp_replace(lower(coalesce(m ->> 'name', '')), '\s+', '', 'g'), 'membershipfee') > 0
         )
       );

    insert into public.aym_party_portal(organization_id, sync_key, party_ref, email, data, updated_at)
    values (
      NEW.organization_id, NEW.sync_key, pid, mail,
      jsonb_build_object(
        'parties', jsonb_build_array(public.aym_pick_fields(p, array[
          'id','name','email','mobile','fatherName','guardianName','birthDate',
          'address','occupation','monthlyFee','feeStartMonth','createdAt'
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

-- Rebuild existing projections using the updated trigger (no snapshot data altered).
update public.aym_cloud_ledger_snapshots set data = data;
