-- Party portal keyed by the ledger's own identity, not by an e-mail address.
--
-- WHY
--   aym_party_portal had `email` as its only Party identity: the rebuild skipped
--   every party without a valid e-mail, the read policy compared that e-mail to
--   the signed-in Auth address, and every Edge Function looked a Party up by it.
--   An Admin who fills in only a Party's name and mobile number therefore got an
--   EMPTY portal, and the Party door ("મોબાઇલ + પાસવર્ડ") could not be reached at
--   all: party-password-auth searched the portal, found nothing, and answered
--   invalid_party_credentials.
--
-- WHAT THIS CHANGES
--   1. Every Party row gets a deterministic, opaque portal key derived from
--      (organization_id, party_ref). The column stays named `email` because it
--      is the table's unique key, its index and every existing policy and
--      function already read it — the VALUE is now a key, never a human address.
--        'party-' + first 32 hex of sha256(org || ':' || party_ref) + '@login.aym.invalid'
--      This is exactly the alias party-password-auth already gives the internal
--      Auth user, so existing Party password accounts keep working untouched.
--   2. The projection is rebuilt for every Party that has an id — the mobile
--      number is no longer a filter either; whatever the ledger holds for that
--      Party is what that Party sees.
--   3. aym_party_identity() replaces aym_verified_email() as the single answer to
--      "which Party is signed in": for a Party password session it is that
--      Party's portal key; for an Admin e-mail session it is still the confirmed
--      Auth e-mail. aym_verified_email() stays as a thin wrapper, so no caller
--      breaks and a Party row that still carries the Admin's e-mail keeps its
--      behaviour.
--   4. Party rows may only be read by the Party they belong to. The old policy
--      also demanded an aym_org_members row; that requirement is now redundant
--      (the portal key is derived from the party_ref the row already carries and
--      a Party can only ever match its own row) and it was the second thing that
--      silently locked Parties out while an Admin repaired memberships.
--   5. The opaque key must never surface in the Admin inbox, so the two Party
--      submission tables blank it out on the way in.
--
-- NOT CHANGED ON PURPOSE
--   * Party mobile / e-mail / address stay on the Party object in the ledger.
--     The e-mail column of aym_party_forms / aym_party_requests keeps its CHECK.
--   * No row is deleted, no Party's details are touched, and the Admin snapshot
--     itself is only re-written with its own value (`set data = data`) to make
--     the trigger rebuild every projection.

begin;

-- ---------------------------------------------------------------------------
-- 1. The Party portal key.
-- ---------------------------------------------------------------------------
create or replace function public.aym_party_portal_key(p_organization_id uuid, p_party_ref text)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'party-' || left(encode(extensions.digest(
           convert_to(coalesce(p_organization_id::text, '') || ':' || coalesce(p_party_ref, ''), 'UTF8'),
           'sha256'), 'hex'), 32) || '@login.aym.invalid'
$$;
revoke all on function public.aym_party_portal_key(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Who is signed in?
-- ---------------------------------------------------------------------------
-- The single answer to "which Party row is mine", in three steps:
--   1. a Party password session (app_metadata.aym_party_login = true) resolves
--      through its own mapping to the portal key of its Party;
--   2. any other signed-in user whose confirmed Auth e-mail is the address a
--      Party published in the ledger resolves to that Party's portal key;
--   3. otherwise the confirmed Auth e-mail itself (the Admin's own case).
-- Because every guard in the database compares `aym_party_portal.email` with
-- this one value, steps 1 and 2 both land on the portal key and no guard needs
-- to know which door the caller came through.
create or replace function public.aym_party_identity()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select min(pp.email) from public.aym_party_password_accounts pa
      join public.aym_party_portal pp
        on pp.organization_id = pa.organization_id and pp.party_ref = pa.party_ref
      join auth.users u on u.id = pa.auth_user_id
      where pa.auth_user_id = (select auth.uid())
        and u.email_confirmed_at is not null
        and u.raw_app_meta_data->>'aym_party_login' = 'true'
        and u.deleted_at is null
        and (u.banned_until is null or u.banned_until < now())
    ),
    (
      select min(pp.email) from public.aym_party_portal pp
      where lower(btrim(coalesce(pp.data -> 'parties' -> 0 ->> 'email', ''))) =
            (select lower(btrim(u.email)) from auth.users u
              where u.id = (select auth.uid()) and u.email is not null
                and u.email_confirmed_at is not null and u.deleted_at is null
                and (u.banned_until is null or u.banned_until < now()))
        and lower(btrim(coalesce(pp.data -> 'parties' -> 0 ->> 'email', ''))) <> ''
        and coalesce(pp.data -> 'parties' -> 0 ->> 'id', '') = pp.party_ref
    ),
    (
      select lower(btrim(u.email)) from auth.users u
      where u.id = (select auth.uid())
        and u.email is not null and u.email_confirmed_at is not null
        and u.deleted_at is null
        and (u.banned_until is null or u.banned_until < now())
    )
  )
$$;
revoke all on function public.aym_party_identity() from public, anon;
grant execute on function public.aym_party_identity() to authenticated;

-- Kept for every existing caller (RLS expressions and the Party RPCs below read
-- verified_email and compare it with aym_party_portal.email — both sides are now
-- the portal key, so those comparisons stay true).
create or replace function public.aym_verified_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$ select public.aym_party_identity() $$;
revoke all on function public.aym_verified_email() from public, anon;
grant execute on function public.aym_verified_email() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Projection rebuild: every Party with an id, keyed by the portal key.
--    Everything below the guard is the previously deployed projection, field
--    for field; only the identity and the two guards changed.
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

  -- A Party needs an id, nothing else: no e-mail and no mobile are required for
  -- a Party to own its own books.
  select count(*) > 0 into has_any
  from jsonb_array_elements(NEW.data -> 'parties') q
  where nullif(q ->> 'id', '') is not null;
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
    if nullif(pid, '') is null then
      continue;
    end if;
    mail := public.aym_party_portal_key(NEW.organization_id, pid);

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

    select coalesce(jsonb_agg(public.aym_pick_fields(m, array[
      'id','partyId','partyName','fromRole','fromName','text','timestamp','createdAt','readByAdmin','readByParty'
    ] ) order by nullif(m ->> 'timestamp','') desc nulls last, nullif(m ->> 'createdAt','') desc nulls last), '[]'::jsonb)
      into own_messages
    from jsonb_array_elements(public.aym_arr(NEW.data, 'messages')) m
    where m ->> 'partyId' = pid;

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

-- ---------------------------------------------------------------------------
-- 4. Rebuild every existing projection under the new key.
--    `set data = data` fires aym_party_portal_from_snapshot with the snapshot's
--    own value: no ledger content changes, only the projections above it.
-- ---------------------------------------------------------------------------
update public.aym_cloud_ledger_snapshots set data = data;

-- ---------------------------------------------------------------------------
-- 5. A Party may read exactly its own projection.
-- ---------------------------------------------------------------------------
drop policy if exists aym_party_own_projection on public.aym_party_portal;
create policy aym_party_own_projection on public.aym_party_portal
for select to authenticated using (
  email = (select public.aym_party_identity())
);

-- ---------------------------------------------------------------------------
-- 6. Party account guard: the caller must be the Party whose portal row it is.
--    (Replaces the old test `pp.email = aym_verified_email()`, which compared a
--    real address with another real address. Now a hash of (org, party_ref) is
--    compared with the Party's own bound identity — a guessable e-mail address
--    can no longer satisfy it.)
-- ---------------------------------------------------------------------------
create or replace function public.aym_party_account_owns(p_organization_id uuid, p_party_ref text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.aym_party_portal pp
    where pp.organization_id = p_organization_id
      and pp.party_ref = p_party_ref
      and pp.email = public.aym_party_identity()
  )
$$;
revoke all on function public.aym_party_account_owns(uuid, text) from public, anon;
grant execute on function public.aym_party_account_owns(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Self-registration no longer needs an address.
--    Only the e-mail CHECK is relaxed: an empty value passes, a real address
--    still has to look like one, and the portal key is still refused. The Party
--    object keeps its mobile number either way, which is the identity that now
--    matters. (Everything else in this function is the shipped version; the
--    blank-address ownership guards follow in 202612010002.)
-- ---------------------------------------------------------------------------
do $$
declare body text;
begin
  select pg_get_functiondef(p.oid) into body
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'aym_complete_party_mobile_registration';
  if body is null then
    raise exception 'aym_complete_party_mobile_registration is missing';
  end if;
  if position('invalid_email' in body) = 0 then
    raise exception 'unexpected function body: no invalid_email guard';
  end if;
  -- Replace only the guard line, leaving the rest of the shipped function intact.
  -- A short single-literal anchor, because the whole multi-line guard cannot be
  -- matched through pg_get_functiondef's own quoting. Idempotent: the second
  -- call is a no-op once the relaxed form is in place. Section 7 of the shipped
  -- 202612010002 adds the missing parentheses around the OR.
  if position('if v_email !~ ' in body) > 0 then
    body := replace(body, 'if v_email !~ ', 'if nullif(v_email, '''') is not null and v_email !~ ');
  elsif position('if nullif(v_email' in body) = 0 then
    raise exception 'could not patch aym_complete_party_mobile_registration (body shape changed)';
  end if;
  if position('or v_email like ''%@login.aym.invalid'' then' in body) > 0 then
    body := replace(body, 'or v_email like ''%@login.aym.invalid'' then',
      'or (v_email <> '''' and v_email like ''%@login.aym.invalid'') then');
  elsif position('or (v_email <> '''' and v_email like' in body) = 0 then
    raise exception 'could not patch the portal-key refusal';
  end if;
  execute body;
end $$;

-- ---------------------------------------------------------------------------
-- 8. The portal key is not an address: never store it on a Party submission.
-- ---------------------------------------------------------------------------
create or replace function public.aym_hide_portal_key_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if NEW.party_email is not null and NEW.party_email like '%@login.aym.invalid' then
    NEW.party_email := '';
  end if;
  return NEW;
end;
$$;
revoke all on function public.aym_hide_portal_key_email() from public, anon, authenticated;

drop trigger if exists aym_hide_portal_key_email_forms on public.aym_party_forms;
create trigger aym_hide_portal_key_email_forms
before insert or update on public.aym_party_forms
for each row execute function public.aym_hide_portal_key_email();

drop trigger if exists aym_hide_portal_key_email_requests on public.aym_party_requests;
create trigger aym_hide_portal_key_email_requests
before insert or update on public.aym_party_requests
for each row execute function public.aym_hide_portal_key_email();

commit;
