-- Fail closed until guarantor changes have a transactional ledger apply path.
-- The existing generic mark RPC records only a caller-provided entry ID; it does
-- not update the ledger snapshot.  Using it for guarantor changes can therefore
-- advertise an application as applied even though the ledger was never changed.
-- Loan applications continue to use that RPC unchanged.
begin;

create or replace function public.aym_guard_guarantor_applied_mark()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.form_type = 'guarantor_change'
     and (new.applied_at is distinct from old.applied_at
          or new.applied_entry_id is distinct from old.applied_entry_id) then
    raise exception 'Guarantor ledger application requires an atomic ledger transaction.'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

drop trigger if exists aym_guard_guarantor_applied_mark on public.aym_party_forms;
create trigger aym_guard_guarantor_applied_mark
before update of applied_at, applied_entry_id on public.aym_party_forms
for each row execute function public.aym_guard_guarantor_applied_mark();

commit;
