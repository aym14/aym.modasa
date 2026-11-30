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

/* ------------------------------------------------------------------ 4. the structural test itself is registered */

check('package.json runs this file as part of npm test', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert(
    String(pkg.scripts && pkg.scripts.test || '').includes('sql-authorization.test.cjs'),
    'npm test does not run tools/sql-authorization.test.cjs'
  );
  return 'wired into npm test';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' SQL authorization check(s) failed');
  process.exit(1);
}
console.log('PASS: party authorization keeps email + membership + party_ref, and the siblings agree');
