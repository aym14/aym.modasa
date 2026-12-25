-- Step 3 of the loan redesign (LOAN-NEW-PROCESS-GU.md): server-side loan
-- application validation. aym_submit_party_form now verifies, from the
-- Party's own portal projection (which mirrors the synced snapshot):
--   * amount equals a real slab amount in loanPlans
--   * guarantor count equals that slab's guarantors (no client hardcode-2)
--   * form_data.termsAccepted is true
--   * mobile has 10-13 digits
--   * oneLoanPerMember: no principal-outstanding loan record blocks a new
--     application (booking-time Admin exception lands in Step 4)
--   * idempotencyKey: a retried submit returns the original application id
-- Body below is the 202612060004 definition with only these checks added;
-- the guarantor_change branch, number counter and one-open guard are unchanged.

create or replace function public.aym_submit_party_form(
  p_organization_id uuid, p_sync_key text, p_party_ref text, p_form_type text, p_payload jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  verified_email text; party_name text; form_id uuid; amount numeric;
  v_year int; v_seq int; v_number text;
  v_portal_data jsonb; v_plan jsonb; v_required_guarantors int; v_idem text;
begin
  verified_email := public.aym_verified_email();
  if verified_email is null then raise exception 'Verified email sign-in required.' using errcode='42501'; end if;
  if p_form_type not in ('loan_application','guarantor_change') or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid form.' using errcode='22023';
  end if;
  select pp.data->'parties'->0->>'name', pp.data into party_name, v_portal_data from public.aym_party_portal pp
    where pp.organization_id=p_organization_id and pp.sync_key=p_sync_key and pp.party_ref=p_party_ref and pp.email=verified_email;
  if party_name is null then raise exception 'Party account is not linked to this ledger.' using errcode='42501'; end if;
  /* idempotent retry: the same key returns the application already taken,
     so a lost response or an offline-queue replay never doubles the loan. */
  v_idem := nullif(btrim(coalesce(p_payload->>'idempotencyKey', '')), '');
  if v_idem is not null then
    select f.id into form_id from public.aym_party_forms f
     where f.organization_id = p_organization_id and f.party_ref = p_party_ref
       and f.form_type = p_form_type and f.payload->>'idempotencyKey' = v_idem
     limit 1;
    if form_id is not null then return form_id; end if;
  end if;
  if p_form_type='loan_application' then
    begin amount := (p_payload->>'amount')::numeric; exception when others then amount := null; end;
    if amount is null or amount <= 0 or amount > 100000000
      or length(btrim(coalesce(p_payload->>'purpose',''))) not between 2 and 500
      or jsonb_typeof(p_payload->'guarantors') is distinct from 'array' then
      raise exception 'Loan application has missing or invalid details.' using errcode='22023';
    end if;
    if length(regexp_replace(coalesce(p_payload->>'mobile',''), '\D', '', 'g')) not between 10 and 13 then
      raise exception 'Loan application has an invalid mobile number.' using errcode='22023';
    end if;
    /* Step 3 (loan redesign): the amount must be a real slab in the synced
       snapshot, the guarantor count must match that slab, the terms must have
       been accepted, and one active loan blocks a new application. The
       honest client checks all of this too; the server no longer trusts it. */
    select pl into v_plan
      from jsonb_array_elements(coalesce(v_portal_data -> 'loanPlans', '[]'::jsonb)) pl
     where jsonb_typeof(pl) = 'object'
       and (pl->>'amount') ~ '^-?\d+(\.\d+)?$'
       and (pl->>'amount')::numeric = amount
     limit 1;
    if v_plan is null then
      raise exception 'Loan slab does not match the requested amount.' using errcode='22023';
    end if;
    begin
      v_required_guarantors := nullif(btrim(coalesce(v_plan->>'guarantors', '')), '')::int;
    exception when others then
      v_required_guarantors := null;
    end;
    v_required_guarantors := coalesce(v_required_guarantors, 2);
    if jsonb_array_length(p_payload->'guarantors') <> v_required_guarantors then
      raise exception 'Loan guarantor count does not match the slab.' using errcode='22023';
    end if;
    if coalesce(p_payload->'form_data'->>'termsAccepted', '') <> 'true' then
      raise exception 'Loan terms are not accepted.' using errcode='22023';
    end if;
    if coalesce(v_portal_data -> 'loanCfg' ->> 'oneLoanPerMember', '1') <> '0' and exists (
      select 1
        from jsonb_array_elements(coalesce(v_portal_data -> 'moduleRecords', '[]'::jsonb)) r
       where jsonb_typeof(r) = 'object'
         and coalesce(r->>'partyId', '') = p_party_ref
         and (r->>'totalInstallments') ~ '^-?\d+(\.\d+)?$'
         and (r->>'totalInstallments')::numeric > 0
         and (r->>'amount') ~ '^-?\d+(\.\d+)?$'
         and (r->>'amount')::numeric - coalesce((
               select sum((pay->>'amount')::numeric)
                 from jsonb_array_elements(coalesce(r->'payments', '[]'::jsonb)) pay
                where jsonb_typeof(pay) = 'object'
                  and (pay->>'amount') ~ '^-?\d+(\.\d+)?$'
                  and coalesce(pay->>'paymentType', '') <> 'penalty'
                  and coalesce(pay->>'remarks', '') not like '%લોન દંડ%'
             ), 0) > 0.005
    ) then
      raise exception 'You already have an active loan.' using errcode='23505';
    end if;
  else
    if length(btrim(coalesce(p_payload->>'loan_reference',''))) not between 1 and 160
      or length(btrim(coalesce(p_payload->>'old_guarantor',''))) not between 2 and 160
      or length(btrim(coalesce(p_payload->>'new_guarantor',''))) not between 2 and 160
      or lower(btrim(p_payload->>'old_guarantor'))=lower(btrim(p_payload->>'new_guarantor'))
      or length(btrim(coalesce(p_payload->>'reason',''))) not between 2 and 1000 then
      raise exception 'Guarantor change form has missing or invalid details.' using errcode='22023';
    end if;
  end if;
  if octet_length(p_payload::text)>12000 then raise exception 'Form is too large.' using errcode='22023'; end if;

  /* said before the row is written, so the Party reads a reason and not a
     constraint name */
  if exists (
    select 1 from public.aym_party_forms f
     where f.organization_id=p_organization_id and f.party_ref=p_party_ref
       and f.form_type=p_form_type and f.status in ('pending','reviewing')
  ) then
    raise exception 'An application of this kind is already waiting for a decision.' using errcode='23505';
  end if;

  v_year := extract(year from now())::int;
  insert into public.aym_party_form_counters as c (organization_id, yr, seq)
    values (p_organization_id, v_year, 1)
    on conflict (organization_id, yr) do update set seq = c.seq + 1
    returning c.seq into v_seq;
  v_number := 'AYM-' || (case p_form_type when 'loan_application' then 'LN' else 'GC' end)
              || '-' || v_year::text || '-' || lpad(v_seq::text, 4, '0');

  insert into public.aym_party_forms
    (organization_id,sync_key,party_ref,submitted_by,party_name,party_email,form_type,payload,form_number)
    values(p_organization_id,p_sync_key,p_party_ref,(select auth.uid()),party_name,verified_email,p_form_type,p_payload,v_number)
    returning id into form_id;
  return form_id;
end;
$$;
revoke all on function public.aym_submit_party_form(uuid,text,text,text,jsonb) from public, anon;
grant execute on function public.aym_submit_party_form(uuid,text,text,text,jsonb) to authenticated;
