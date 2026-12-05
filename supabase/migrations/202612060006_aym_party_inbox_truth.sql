-- v1.2.171 — "અરજી સર્વર પર છે કે નહીં" એ પ્રશ્નનો સીધો જવાબ.
--
-- ફરિયાદ આવી: પાર્ટી લોનનું ફોર્મ ભરે છે, પણ એડમિન પાસે કંઈ આવતું નથી. તપાસમાં
-- દેખાયું કે અરજી ડેટાબેઝમાં હાજર હતી અને એડમિનના એકાઉન્ટ માટે વાંચી પણ શકાતી હતી —
-- એટલે ફોનની સ્ક્રીન પોતે જ કહી શકતી ન હતી કે "સર્વર પર ૩ અરજી બાકી છે". આ ફાઇલ એ
-- બે આંખો આપે છે, બીજું કંઈ નહીં:
--
--   * aym_admin_party_form_state(org) — એડમિન કે ચકાસનાર માટે એક નાનો જવાબ:
--     કેટલી બાકી, કેટલી તપાસમાં, કુલ કેટલી, છેલ્લી ક્યારે આવી, અને કયા એકાઉન્ટથી
--     જોઈ રહ્યા છે. યાદી ખાલી દેખાય તો આ આંકડો કહે છે કે સર્વર પર તો છે.
--   * aym_my_open_party_form(org, kind) — પાર્ટીને પોતાની ખુલ્લી અરજી પહેલાં જ દેખાય,
--     એટલે એ ફોર્મ ભરીને છેવટે "પહેલેથી બાકી છે" સાંભળવાને બદલે સીધું સ્થિતિ જુએ.
--
-- બંને વાંચન-માત્ર (stable), SECURITY DEFINER, અને પોતાની ઓળખ જાતે auth.uid() થી
-- લે છે. એક પણ નવી લાઇન લખાતી નથી, એક પણ ગ્રાહક હક વધતો નથી: અરજીની યાદી હજી પણ
-- RLS માંથી જ આવે છે.
--
-- Run once. Idempotent (create or replace), safe to re-apply.

begin;

/* ---- 1. the Admin's own answer: how many are waiting, and who is asking ---- */

create or replace function public.aym_admin_party_form_state(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := null;
  v_can_review boolean := false;
  v_pending int := 0;
  v_reviewing int := 0;
  v_total int := 0;
  v_latest timestamptz := null;
begin
  if v_uid is null then
    raise exception 'Admin sign-in required.' using errcode = '42501';
  end if;
  if p_organization_id is null then
    raise exception 'Organization is required.' using errcode = '22023';
  end if;

  select coalesce(bool_or(m.role = 'admin' or m.can_review), false)
    into v_can_review
    from public.aym_org_members m
   where m.organization_id = p_organization_id
     and m.auth_user_id = v_uid
     and m.is_active;

  if not v_can_review then
    raise exception 'This account may not review applications of that ledger.' using errcode = '42501';
  end if;

  select u.email into v_email from auth.users u where u.id = v_uid;

  select count(*) filter (where f.status = 'pending'),
         count(*) filter (where f.status = 'reviewing'),
         count(*),
         max(f.created_at)
    into v_pending, v_reviewing, v_total, v_latest
    from public.aym_party_forms f
   where f.organization_id = p_organization_id;

  return jsonb_build_object(
    'ok', true,
    'organization_id', p_organization_id,
    'viewer', coalesce(v_email, ''),
    'can_review', true,
    'pending', v_pending,
    'reviewing', v_reviewing,
    'awaiting', v_pending + v_reviewing,
    'total', v_total,
    'latest_at', v_latest
  );
end;
$$;

/* ---- 2. the Party's own answer: is one already open, and since when ---- */

create or replace function public.aym_my_open_party_form(p_organization_id uuid, p_form_type text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := null;
  v_ref text := null;
  v_row record;
begin
  if v_uid is null then
    raise exception 'Party sign-in required.' using errcode = '42501';
  end if;
  if p_organization_id is null then
    raise exception 'Organization is required.' using errcode = '22023';
  end if;
  if p_form_type not in ('loan_application', 'guarantor_change') then
    raise exception 'Invalid form.' using errcode = '22023';
  end if;

  v_email := public.aym_verified_email();
  if v_email is null then
    raise exception 'Verified email sign-in required.' using errcode = '42501';
  end if;

  select m.party_ref into v_ref
    from public.aym_org_members m
   where m.organization_id = p_organization_id
     and m.auth_user_id = v_uid
     and m.role = 'party'
     and m.is_active
   limit 1;
  if v_ref is null then
    return null;
  end if;

  select f.id, f.form_number, f.status, f.created_at, f.due_at
    into v_row
    from public.aym_party_forms f
   where f.organization_id = p_organization_id
     and f.party_ref = v_ref
     and f.form_type = p_form_type
     and f.status in ('pending', 'reviewing')
   order by f.created_at desc
   limit 1;

  if v_row.id is null then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'form_number', v_row.form_number,
    'status', v_row.status,
    'created_at', v_row.created_at,
    'due_at', v_row.due_at,
    'form_type', p_form_type
  );
end;
$$;

/* ---- 3. who may call them ---- */

revoke all on function public.aym_admin_party_form_state(uuid) from public;
revoke all on function public.aym_admin_party_form_state(uuid) from anon;
grant execute on function public.aym_admin_party_form_state(uuid) to authenticated, service_role;

revoke all on function public.aym_my_open_party_form(uuid, text) from public;
revoke all on function public.aym_my_open_party_form(uuid, text) from anon;
grant execute on function public.aym_my_open_party_form(uuid, text) to authenticated, service_role;

commit;
