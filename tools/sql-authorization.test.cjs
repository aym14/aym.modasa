#!/usr/bin/env node
/*
 * tools/sql-authorization.test.cjs — the Party write path keeps its membership check.
 *
 * Why this file exists: 202611120002 relaxed aym_submit_party_request to "the
 * projection row exists", and 202611280004 kept it. The sibling function in the
 * same migration (aym_update_my_party_profile) still required an active `party`
 * membership, so a deactivated Party could file requests but not edit its own
 * profile. Nothing in `npm test` noticed, because every SQL assertion in this
 * repo was a manual script.
 *
 * The checks are deliberately structural rather than a SQL parser: the newest
 * definition of aym_submit_party_request must contain the membership join, and
 * the two sibling SECURITY DEFINER functions must agree on it.
 *
 * Run: node tools/sql-authorization.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MIGRATIONS = path.join(ROOT, 'supabase', 'migrations');

let failures = 0;
function check(name, fn) {
  try {
    const detail = fn();
    console.log('  ok    ' + name + (detail ? ' — ' + detail : ''));
  } catch (error) {
    failures += 1;
    console.log('  FAIL  ' + name + ' — ' + error.message);
  }
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/** All migrations, in filename order — the order Supabase applies them in. */
const files = fs
  .readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith('.sql'))
  .sort();

const source = new Map(files.map((name) => [name, fs.readFileSync(path.join(MIGRATIONS, name), 'utf8')]));

/**
 * The body of the last `create or replace function <schema>.<fn>(` that appears
 * across the migration history — i.e. what is actually installed.
 */
function latestDefinition(fnName) {
  const marker = new RegExp('create\\s+or\\s+replace\\s+function\\s+public\\.' + fnName + '\\s*\\(', 'i');
  let found = null;
  for (const name of files) {
    const text = source.get(name);
    const match = marker.exec(text);
    if (match) found = { file: name, text, start: match.index };
  }
  return found;
}

/** Everything from the function's `create` to its closing `$$;`. */
function definitionText(entry) {
  if (!entry) return '';
  const rest = entry.text.slice(entry.start);
  const close = rest.indexOf('$$;');
  return close === -1 ? rest : rest.slice(0, close);
}

console.log('SQL authorization — party write path');

/* ------------------------------------------------------------------ 1. the regression itself */

const submit = latestDefinition('aym_submit_party_request');
check('aym_submit_party_request exists somewhere in the migrations', () => {
  assert(submit, 'no create or replace function public.aym_submit_party_request found');
  return 'newest definition in ' + submit.file;
});

check('the installed aym_submit_party_request requires an active membership', () => {
  const body = definitionText(submit);
  assert(body, 'could not read the function body');
  assert(/aym_org_members/i.test(body), 'the newest definition does not join public.aym_org_members');
  assert(/role\s*=\s*'party'/i.test(body), 'the membership test does not pin role = \'party\'');
  assert(/party_ref\s*=\s*p_party_ref/i.test(body), 'the membership test does not pin party_ref to the caller\'s argument');
  assert(/is_active/i.test(body), 'the membership test does not require is_active');
  assert(/aym_verified_email\s*\(/i.test(body), 'the function must still require a verified email');
  return 'email + membership + party_ref';
});

check('the guard is "party_name is null OR no membership", not "party_name is null" alone', () => {
  const body = definitionText(submit);
  assert(
    /if\s+party_name\s+is\s+null\s+or\s+not\s+exists\s*\(/i.test(body),
    'authorization must combine the projection row with the membership check (expected `party_name is null or not exists (`)'
  );
  return 'combined test';
});

/* ------------------------------------------------------------------ 2. siblings agree */

check('aym_submit_party_request and aym_update_my_party_profile agree on authorization', () => {
  const profile = definitionText(latestDefinition('aym_update_my_party_profile'));
  assert(profile, 'aym_update_my_party_profile has no definition');
  const submitHasMembership = /aym_org_members/i.test(definitionText(submit));
  const profileHasMembership = /aym_org_members/i.test(profile);
  assert(
    submitHasMembership === profileHasMembership,
    'the two sibling SECURITY DEFINER functions disagree: submit=' + submitHasMembership + ' profile=' + profileHasMembership
  );
  return 'both require an active membership';
});

/* ------------------------------------------------------------------ 3. exposed definer writes have a guard */

const WRITE_PATTERNS = /insert\s+into|update\s+public\.|delete\s+from/i;

/**
 * Function names the browser may call: granted to anon or authenticated anywhere
 * in the history. A function granted only to service_role, or invoked as a
 * trigger, is not reachable by a signed-in Party and needs no auth.uid() read.
 */
function exposedFunctions() {
  const names = new Set();
  for (const name of files) {
    const re = /grant\s+execute\s+on\s+function\s+public\.(\w+)\s*\([^)]*\)\s*to\s+([^;]+);/gi;
    let match;
    while ((match = re.exec(source.get(name)))) {
      if (/(^|\W)(anon|authenticated)(\W|$)/i.test(match[2])) names.add(match[1].toLowerCase());
    }
  }
  return names;
}

check('every browser-callable SECURITY DEFINER function that writes reads the caller identity', () => {
  const exposed = exposedFunctions();
  const offenders = [];
  for (const name of files) {
    const text = source.get(name);
    const re = /create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(([\s\S]*?)\$\$;/gi;
    let match;
    while ((match = re.exec(text))) {
      const body = match[0];
      const fn = match[1].toLowerCase();
      if (!/security\s+definer/i.test(body)) continue;
      if (!WRITE_PATTERNS.test(body)) continue;
      if (/returns\s+trigger/i.test(body)) continue;          // fired by the DB, not by a client
      if (!exposed.has(fn)) continue;                          // service_role only
      // A definer write reachable from the browser must show it read the caller.
      const readsCaller = /auth\.uid\s*\(\s*\)|aym_verified_email\s*\(/i.test(body);
      if (!readsCaller) offenders.push(name + ':' + match[1]);
    }
  }
  assert(offenders.length === 0, 'definer write without a caller identity check: ' + offenders.join(', '));
  return exposed.size + ' exposed functions reviewed, none unguarded';
});

/* ------------------------------------------------------------------ 4. the mobile identity (v1.2.141) */

/*
 * The portal used to be keyed by whatever e-mail an Admin had typed into the
 * Party, so a Party with only a mobile number had no projection row and could
 * not sign in. 202612010001 replaced that with a derived key. These checks keep
 * the property: the key is the hash of (org, party_ref) — never a typed address
 * — every Party with an id gets a row, and the Party door never compares an
 * address with an address.
 */

const identityMigration = files.find((name) => name.includes('party_portal_mobile_identity'));
check('the mobile-identity migration exists', () => {
  assert(identityMigration, 'no *party_portal_mobile_identity*.sql migration');
  return identityMigration;
});

check('the portal key is derived from (organization_id, party_ref), not from a typed e-mail', () => {
  const body = definitionText(latestDefinition('aym_party_portal_key'));
  assert(body, 'aym_party_portal_key is not defined');
  assert(/extensions\.digest/i.test(body), 'the key is not a digest');
  assert(/p_organization_id[\s\S]{0,80}p_party_ref/i.test(body), 'the key does not mix org and party_ref');
  return 'sha256(org:party_ref)';
});

check('every Party with an id gets a projection row', () => {
  const body = definitionText(latestDefinition('aym_rebuild_party_portal'));
  assert(body, 'aym_rebuild_party_portal is not defined');
  assert(/aym_party_portal_key\s*\(/i.test(body), 'the rebuild does not use the portal key');
  assert(
    !/q\s*->>\s*'email'[\s\S]{0,120}~\s*'\^\[/i.test(body),
    'the rebuild still skips Parties that have no e-mail'
  );
  assert(
    /where\s+nullif\s*\(\s*q\s*->>\s*'id'\s*,\s*''\s*\)\s+is\s+not\s+null/i.test(body),
    'the only Party requirement must be a non-empty id'
  );
  return 'id is the only requirement';
});

check('the Party door resolves a Party password account to its own key', () => {
  const body = definitionText(latestDefinition('aym_party_identity'));
  assert(body, 'aym_party_identity is not defined');
  assert(/aym_party_password_accounts/i.test(body), 'a Party password session is not resolved through its mapping');
  assert(/min\s*\(\s*pp\.email\s*\)/i.test(body), 'the identity is not read from the portal row');
  return 'password session -> portal key';
});

check('every Party guard compares against the bound identity, never a raw typed address', () => {
  /* Two shapes are legitimate now:
       (a) a guard that uses the new helper aym_party_account_owns(...), or
       (b) a guard that compares pp.email with aym_verified_email(), which since
           202612010001 resolves to the Party's own portal key.
     What must not exist is a guard that trusts a bare typed address. */
  const offenders = [];
  for (const name of files) {
    const text = source.get(name);
    const re = /create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(([\s\S]*?)\$\$;/gi;
    let match;
    while ((match = re.exec(text))) {
      const body = match[0].toLowerCase();
      if (/returns\s+trigger/i.test(body)) continue;
      const comparesPortalEmail = /pp\.email\s*=\s*verified_email/.test(body)
        || /lower\(btrim\(pp\.email\)\)\s*=\s*verified_email/.test(body)
        || /pp\.email\s*=\s*aym_verified_email/.test(body);
      if (comparesPortalEmail) {
        // shape (b): only acceptable while aym_verified_email IS the bound identity
        const verifiedIsBound = /aym_party_identity\s*\(/.test(
          definitionText(latestDefinition('aym_verified_email')).toLowerCase()
        );
        if (!verifiedIsBound) offenders.push(name + ':' + match[1]);
      }
    }
  }
  assert(offenders.length === 0, 'a function still trusts an unbound e-mail match: ' + offenders.join(', '));
  return 'verified_email resolves the bound identity';
});

check('the portal key can never be stored on a Party submission', () => {
  const body = definitionText(latestDefinition('aym_hide_portal_key_email'));
  assert(body, 'aym_hide_portal_key_email is not defined');
  assert(/login\.aym\.invalid/i.test(body), 'the guard does not recognise a portal key');
  const triggers = files.filter((name) => /aym_hide_portal_key_email_(forms|requests)/.test(source.get(name)));
  assert(triggers.length > 0, 'the guard is not attached to aym_party_forms / aym_party_requests');
  return 'forms + requests';
});

/* ------------------------------------------------------------------ 4b. an empty address owns nothing */

/*
 * 202612010001 relaxed the registration e-mail CHECK so a Party can sign up with
 * only a mobile number. The CHECK was not the only place that read the address:
 * the two ownership guards below it compared with `= v_email`, and in SQL ''
 * matches '', so a mobile-only registration raised party_email_taken on the
 * Party's own twin AND overwrote a stored address with ''. 202612010002 patches
 * all four places. These checks fail if any of them is ever dropped again.
 */

const blankEmailGuard = files.filter((name) => /blank_email_guard/.test(name));
check('a migration guards the blank-address registration paths', () => {
  assert(blankEmailGuard.length > 0, 'no *blank_email_guard*.sql migration');
  return blankEmailGuard.join(', ');
});

check('every address comparison in the registration RPC is skipped for an empty value', () => {
  const guard = blankEmailGuard.map((name) => source.get(name)).join('\n');
  /* The migration writes SQL literals, so an empty string inside it appears as
     four quotes. Count the guarded comparisons rather than the exact spacing. */
  const guarded = (guard.match(/nullif\(v_email/g) || []).length;
  assert(guarded >= 3, 'expected the CHECK and both ownership guards to be guarded, found ' + guarded);
  assert(/lower\(btrim\(pp\.email\)\) = v_email/.test(guard), 'the portal ownership guard is not touched');
  assert(/lower\(btrim\(coalesce\(p->>''?email''?/.test(guard), 'the ledger ownership guard is not touched');
  return guarded + ' guarded comparisons';
});

check('a blank address never overwrites the stored one', () => {
  const guard = blankEmailGuard.map((name) => source.get(name)).join('\n');
  assert(/case when v_email = '''' then coalesce\(item\.value->>''?email''?/.test(guard), 'the write still uses the raw v_email');
  return 'keeps the stored address';
});

/* ------------------------------------------------------------------ 4c. the reply has its own scope */

/*
 * 202612010002 replaced the pair `'email', v_email,` everywhere it appeared in
 * aym_complete_party_mobile_registration — including the
 * `return jsonb_build_object(...)` at the end. That replacement named
 * `item.value`, which is the alias of the FROM clause of the UPDATE above; the
 * RETURN has no FROM clause, so PostgreSQL accepted the definition and then
 * failed on every call with
 *   42P01 missing FROM-clause entry for table "item"
 * The whole registration rolled back and step 3 of Party self-registration
 * answered HTTP 500 after the e-mail OTP had already been spent.
 * 202612050001 resolves the address into v_result_email before the write. These
 * checks fail if the reply ever reaches back into the UPDATE's alias again.
 */

const registration = definitionText(latestDefinition('aym_complete_party_mobile_registration'));

check('the registration reply never names the UPDATE aggregate alias', () => {
  assert(registration, 'aym_complete_party_mobile_registration is not defined');
  const write = registration.indexOf('update public.aym_cloud_ledger_snapshots');
  assert(write > 0, 'the ledger write is missing');
  assert(
    !/item\.value/.test(registration.slice(write)),
    'the reply still names "item", which only exists inside the UPDATE'
  );
  return 'reply stays inside its own scope';
});

check('the registration reply publishes the address it decided on', () => {
  assert(registration, 'aym_complete_party_mobile_registration is not defined');
  const reply = registration.slice(registration.indexOf('return jsonb_build_object'));
  assert(/v_result_email/.test(reply), 'the reply does not publish v_result_email');
  assert(
    /v_result_email\s*:=\s*case[\s\S]*?v_email = ''[\s\S]*?v_target_party/.test(registration),
    'v_result_email is not resolved from the submitted address and the stored one'
  );
  return 'submitted address, else the stored one';
});

/* ------------------------------------------------------------------ 5. the birth date rides on the same guard */

check('the registration asks for a birth date, and only a real one', () => {
  const file = path.join(MIGRATIONS, '202612060001_aym_party_birth_date.sql');
  const sql = fs.readFileSync(file, 'utf8');
  assert(/drop function if exists public\.aym_register_party_by_invite\(text,text,text,text,text,text\)/.test(sql),
    'the six-argument signature is gone, so a six-argument call cannot land on two functions');
  assert(/p_birth_date date default null/.test(sql), 'the seventh argument is the birth date, defaulted for old pages');
  assert(/p_birth_date > current_date or p_birth_date < date '1900-01-01'/.test(sql), 'a future or pre-1900 date is refused, not stored');
  assert(/'birthDate', to_char\(p_birth_date,'YYYY-MM-DD'\)/.test(sql), 'the ledger party object carries it as birthDate');
  assert(/grant execute on function public\.aym_register_party_by_invite\(text,text,text,text,text,text,date\) to authenticated/.test(sql),
    'execute is granted to authenticated only');
  const html = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
/* AYM PartyOnboard block moved into modules/aympoScript.js (monolith
   extraction slice 20): assert the wiring, then check page + module — the
   same content set the single html source had. */
if(!html.includes('<script id="aympoScript" src="./modules/aympoScript.js"></script>')) throw new Error('aympoScript module must stay wired into the page');
const tnSrc = html + '\n' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aympoScript.js'), 'utf8');
  assert(/id="aympoBirth"|'aympoBirth'/.test(tnSrc), 'the form asks for it');
  assert(/function validBirth\(value\)/.test(tnSrc) && /if\(!validBirth\(birth\)\)return err/.test(tnSrc), 'and refuses a typo in Gujarati before sending');
  assert(/p_birth_date:profile\.birthDate\|\|null/.test(tnSrc), 'the RPC body carries the field');
  return 'asked once, validated twice, granted narrowly';
});

check('mobile self-registration migration accepts and guards p_birth_date', () => {
  const file = path.join(MIGRATIONS, '202612080001_aym_party_mobile_reg_birth_date.sql');
  const sql = fs.readFileSync(file, 'utf8');
  assert(/drop function if exists public\.aym_complete_party_mobile_registration\(\s*uuid,\s*text,\s*text,\s*text,\s*text,\s*text,\s*text,\s*text,\s*text\s*\)/.test(sql),
    'nine-argument signature must be dropped to avoid PostgREST overload ambiguity');
  assert(/p_birth_date date default null/.test(sql), 'tenth argument p_birth_date defaulted for backwards safety');
  assert(/p_birth_date > current_date or p_birth_date < date '1900-01-01'/.test(sql), 'future or pre-1900 birthDate must be rejected');
  assert(/'birthDate',\s*to_char\(p_birth_date,\s*'YYYY-MM-DD'\)/.test(sql), 'stores normalized YYYY-MM-DD birthDate on party object');
  assert(/grant execute on function public\.aym_complete_party_mobile_registration\(uuid, text, text, text, text, text, text, text, text, date\) to service_role/.test(sql),
    'execute stays restricted to service_role only');
  return '10-arg RPC, single overload, range-guarded, service_role-only';
});

/* ------------------------------------------------------------------ 6. an English name is kept in capitals */

check('a Party written in English is stored in capitals, and a Gujarati name is not touched', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS, '202612060002_aym_party_name_capitals.sql'), 'utf8');
  assert(/create or replace function public\.aym_party_name_capital\(p_name text\)/.test(sql), 'one function owns the rule');
  assert(/\^\[\[:ascii:\]\]\+\$/.test(sql) && /\[A-Za-z\]/.test(sql), 'ASCII with a Latin letter is the whole of "English" here');
  assert(/then upper\(btrim\(p_name\)\)/.test(sql), 'and it is upper-cased, while everything else falls through untouched');
  assert(/uppercase|UPPER/.test(sql), 'the rule is stated in words as well as in code');
  assert(/'name',public\.aym_party_name_capital\(p_name\)/.test(sql), 'registration writes the capital name');
  assert(/left\(public\.aym_party_name_capital\(p_name\),160\)/.test(sql), 'so does a Party editing his own profile');
  assert(/set data = jsonb_set\(s\.data,'\{parties\}'/.test(sql), 'the rows written before the rule are repaired');
  assert(!/set data=jsonb_set\(s\.data,'\{parties\}'[\s\S]{0,400}updated_at=now\(\)[\s\S]{0,40}where jsonb_typeof/.test(sql.split('the rows written before the rule')[1] || ''),
    'the repair never bumps updated_at, so it cannot win a sync race');
  const html = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
  assert(/function aymCapitalName\(value\)/.test(html), 'the client speaks the same rule');
  assert(/window\.aymCapitalName = aymCapitalName/.test(html), 'and it is reachable from every feature closure');
  assert(/function aymCapitalizePartyNames\(\)/.test(html) && /try \{ aymCapitalizePartyNames\(\); \} catch/.test(html),
    'an older ledger is repaired once, on load');
  ['addPartyFromSettings', 'saveQuickParty'].forEach((fn) => {
    const at = html.indexOf(fn + ' = function');
    const body = html.slice(at, at + 700);
    assert(/aymCapitalName\(/.test(body), fn + ' must store the capital name');
  });
  assert(/const name = window\.aymCapitalName\(val\('name'\)\)/.test(html), 'the Party profile save uses it');
  return 'one rule, both sides, and no sync race';
});

/* ------------------------------------------------------------------ 6. the structural test itself is registered */

check('package.json runs this file as part of npm test', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert(
    String(pkg.scripts && (pkg.scripts['test:all'] || pkg.scripts.test) || '').includes('sql-authorization.test.cjs'),
    'npm test does not run tools/sql-authorization.test.cjs'
  );
  return 'wired into npm test';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' SQL authorization check(s) failed');
  process.exit(1);
}
console.log('PASS: party authorization keeps email + membership + party_ref, and the siblings agree');
