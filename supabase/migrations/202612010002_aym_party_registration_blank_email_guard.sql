-- An empty e-mail means "no address", and it must never mean "every address".
--
-- WHY
--   Section 7 of 202612010001 relaxed the e-mail CHECK so a Party could register
--   with only a mobile number. It relaxed the CHECK only. The two ownership
--   guards below it still compared with `= v_email`, and in SQL '' matches '' —
--   so an empty address matched EVERY Party row that happened to have no
--   address:
--     * the ledger guard raised party_email_taken for the Party's own twin
--       (the same person stored under a second sync key), and
--     * the projection was rewritten with 'email', v_email, i.e. '' — so a
--       mobile-only registration BLANKED an address an Admin had typed in.
--
-- WHAT THIS CHANGES (four anchors, each asserted before it is applied)
--   1. The e-mail CHECK: skip when the value is empty (keeps section 7's intent
--      and adds the missing parentheses so the OR cannot swallow the guard).
--   2. The portal-ownership guard: only when an address was given.
--   3. The ledger-ownership guard: only when an address was given.
--   4. The write itself: a blank address no longer overwrites the stored one.
--
-- NOT CHANGED: mobile (10 digits), name/father/address/occupation lengths,
-- party_already_registered, party_mobile_not_found, the advisory locks, and the
-- 'party_email_taken' answers for a REAL address.

do $$
declare
  body text;
  patched text;
  pairs text[][] := array[
    array[
      'where lower(btrim(pp.email)) = v_email',
      'where nullif(v_email, '''') is not null and lower(btrim(pp.email)) = v_email'
    ],
    array[
      'and lower(btrim(coalesce(p->>''email'', ''''))) = v_email',
      'and nullif(v_email, '''') is not null and lower(btrim(coalesce(p->>''email'', ''''))) = v_email'
    ],
    array[
      '''email'', v_email,',
      '''email'', case when v_email = '''' then coalesce(item.value->>''email'', '''') else v_email end,'
    ]
  ];
  i int;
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

  -- Each patch is idempotent: applied when the old anchor is present, accepted
  -- when the new form is already present, and fatal otherwise, so a changed
  -- body can never be silently half-patched.
  for i in 1 .. array_length(pairs, 1) loop
    if position(pairs[i][1] in body) > 0 then
      patched := replace(body, pairs[i][1], pairs[i][2]);
      if patched = body then
        raise exception 'anchor % did not change the body', i;
      end if;
      body := patched;
    elsif position(pairs[i][2] in body) = 0 then
      raise exception 'anchor % neither present nor applied: %', i, pairs[i][1];
    end if;
  end loop;

  execute body;

  select prosrc into body
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'aym_complete_party_mobile_registration';

  if (length(body) - length(replace(body, 'nullif(v_email', ''))) / length('nullif(v_email') <> 3 then
    raise exception 'expected three guarded comparisons';
  end if;
  if position('when v_email = ' in body) = 0 then
    raise exception 'blank address still overwrites the stored one';
  end if;
  if position('coalesce(item.value' in body) = 0 then
    raise exception 'blank address branch is missing';
  end if;
end $$;
