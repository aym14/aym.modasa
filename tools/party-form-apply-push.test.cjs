#!/usr/bin/env node
/*
 * tools/party-form-apply-push.test.cjs — the two ends of the same loop (v1.2.170).
 *
 *   1. A Party sends an application, or the Admin decides one: the other phone is
 *      told at once. The notice is a fact ("there is work", "your answer is
 *      here"), never the work itself - no amount, no name, no note.
 *
 *   2. An approved application becomes a real loan in the ledger in one tap, and
 *      the row keeps the mark. Posting is Admin-only, refuses anything not
 *      approved, and is idempotent, so a retried tap cannot post a second loan.
 *
 * These are structural checks, in the style of the rest of the suite: the
 * migration must say what it claims, the client must call it the way it is
 * written, and the two copies of each file must stay one file.
 *
 * Run: node tools/party-form-apply-push.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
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
function assert(condition, message) { if (!condition) throw new Error(message); }

const files = fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
const applyFile = files.filter((f) => /_aym_party_form_apply_push\.sql$/.test(f));
const sql = applyFile.length ? read('supabase/migrations/' + applyFile[0]) : '';
const edge = read('supabase/functions/push-send/index.ts');
const cloud = read('site/party-cloud.js');
const requests = read('site/party-requests.js');
const html = read('site/index.html').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + read('site/modules/registry.js') + '</script>');
const pkg = JSON.parse(read('package.json'));

const pushFn = sql.slice(
  sql.indexOf('create or replace function public.aym_push_recipients'),
  sql.indexOf('revoke all on function public.aym_push_recipients'));
const branch = (from, to) => {
  const a = pushFn.indexOf(from);
  assert(a >= 0, 'missing push branch ' + from);
  const b = to ? pushFn.indexOf(to, a + 1) : pushFn.length;
  assert(b > a, 'unterminated push branch ' + from);
  return pushFn.slice(a, b);
};
const fnBody = (text, signature) => {
  const at = text.indexOf(signature);
  assert(at >= 0, 'missing ' + signature);
  const dollar = text.indexOf('$$', at);
  assert(dollar > at, 'unterminated body for ' + signature);
  const end = text.indexOf('$$', dollar + 2);
  assert(end > dollar, 'unterminated body for ' + signature);
  return text.slice(dollar, end);
};

console.log('Approved application → ledger, and the phone that hears about it');

check('the mark is one migration, and it comes after the workflow it builds on', () => {
  assert(applyFile.length === 1, 'expected one *_aym_party_form_apply_push.sql, found ' + applyFile.length);
  const earlier = files.filter((f) => /_aym_party_form_workflow\.sql$/.test(f));
  assert(earlier.length === 1 && earlier[0] < applyFile[0], 'the apply migration must come after the workflow');
  return applyFile[0];
});

check('the row remembers that it was posted, and which entry it became', () => {
  assert(/add column if not exists applied_at timestamptz/.test(sql), 'applied_at is missing');
  assert(/add column if not exists applied_entry_id text/.test(sql), 'applied_entry_id is missing');
  assert(/aym_party_forms_applied_entry_check/.test(sql), 'the entry id has no length guard');
  return 'two columns, one check';
});

check('a browser cannot write the mark by hand', () => {
  assert(!/grant\s+update[^;]*applied/i.test(sql), 'the migration grants UPDATE on the mark');
  assert(/grant select \(applied_at\) on public\.aym_party_forms to authenticated/.test(sql),
    'the Party could not read when his loan was posted');
  assert(!/select \(applied_entry_id\)/i.test(sql), 'the internal entry id is handed to every member');
  return 'read the date, write nothing';
});

check('posting is the Admin\'s own act — a reviewer never touches the ledger', () => {
  const body = fnBody(sql, 'function public.aym_mark_party_form_applied(');
  assert(/m\.role = 'admin'/.test(body), 'the function does not require the Admin role');
  assert(!/can_review/.test(body), 'a reviewer branch slipped into the ledger path');
  assert(/Only the Admin may post an application to the ledger/.test(body), 'the refusal is missing');
  return 'admin only';
});

check('only an approved application can be posted', () => {
  const body = fnBody(sql, 'function public.aym_mark_party_form_applied(');
  assert(/doc\.status <> 'approved'/.test(body), 'a pending or rejected row could be posted');
  assert(/Only an approved application can be posted/.test(body), 'and the refusal is not said');
  return 'approved only';
});

check('a second tap reads the first mark instead of posting again', () => {
  const body = fnBody(sql, 'function public.aym_mark_party_form_applied(');
  const already = body.indexOf("doc.applied_at is not null");
  const update = body.indexOf('update public.aym_party_forms');
  assert(already > 0 && update > already, 'the early return must come before the update');
  assert(/'already', true/.test(body), 'the answer does not say it was already posted');
  return 'idempotent';
});

check('a submitted application rings the Admin and the authorised reviewers', () => {
  const body = branch("p_kind = 'party_form_new'", "p_kind = 'party_form_decision'");
  assert(/s\.notify_request/.test(body), 'it ignores the Admin\'s own switch');
  assert(/m\.role = 'admin' or m\.can_review/.test(body), 'the reviewer is not told');
  assert(/m\.party_ref is distinct from v_party_ref/.test(body), 'the sender could be rung by his own notice');
  assert(/m\.party_ref = v_party_ref/.test(body), 'the caller is not checked against the row');
  return 'admin + reviewer, never the sender';
});

check('a decision rings the Party on the row, and nobody else', () => {
  const body = branch("p_kind = 'party_form_decision'");
  assert(/f\.submitted_by/.test(body), 'the owner is not read from the row');
  assert(/s\.auth_user_id = v_target/.test(body), 'the notice is not addressed to that one member');
  assert(/m\.role = 'admin' or m\.can_review/.test(body), 'any signed-in member could announce a decision');
  return 'owner only';
});

check('the notice carries no amount, name or note', () => {
  assert(pushFn.length > 0, 'the push function is not in this migration');
  assert(/party_form_new/.test(pushFn) && /party_form_decision/.test(pushFn), 'the new kinds are not both present');
  assert(!/amount/i.test(pushFn), 'an amount reached the notification payload');
  assert(!/party_name|admin_note/i.test(pushFn), 'a name or a note reached the notification payload');
  return 'two facts, no data';
});

check('push-send accepts both kinds and passes the row id through', () => {
  const kinds = edge.slice(edge.indexOf('const KINDS = ['), edge.indexOf('];', edge.indexOf('const KINDS = [')));
  assert(/'party_form_new'/.test(kinds) && /'party_form_decision'/.test(kinds), 'the kinds are not accepted');
  assert(/form_needs_id/.test(edge), 'a kind about one row can be called without it');
  assert(/kind === 'party_form_new' \|\| kind === 'party_form_decision'\) \? id : null/.test(edge),
    'the id is not passed to the recipient lookup');
  return 'whitelisted, with the row';
});

check('the Party announces his own application with its id', () => {
  assert(/partyPushSend\('party_form_new', result\)/.test(cloud), 'submitting does not announce the new application');
  const at = cloud.indexOf('api.submitPartyForm=');
  const end = cloud.indexOf('\n    };', at);
  assert(cloud.slice(at, end).indexOf("partyPushSend('party_form_new'") > 0, 'the notice is not fired from the submit path');
  return 'one send, one row';
});

check('a decision is announced by the Admin and by a reviewer', () => {
  assert(/partyPushSend\('party_form_decision', id\)/.test(cloud), 'admin decisions are silent');
  const reviewer = cloud.slice(cloud.indexOf('api.decideReviewForm='), cloud.indexOf('\n    };', cloud.indexOf('api.decideReviewForm=')));
  assert(/party_form_decision/.test(reviewer), 'a reviewer\'s decision is silent');
  assert(/status==='approved'\|\|status==='rejected'/.test(reviewer), 'the reviewer announces more than a decision');
  return 'both doors';
});

check('a loan is written to the ledger in exactly one place', () => {
  assert(/LedgerFeatures\.loanForms\.bookLoanForm = function \(form, startDate\)/.test(html), 'no shared booking function');
  assert(/bookLoanFormAsync\(editingLoanForm, startDate\)/.test(html),
    'the modal path does not use the shared booking');
  assert(/return LedgerFeatures\.loanForms\.bookLoanFormAsync\(form, startDate\)/.test(html),
    'the one-tap path writes a loan of its own');
  return 'one writer';
});

check('the one-tap path refuses everything it should', () => {
  const at = html.indexOf('LedgerFeatures.loanForms.applyPartyForm = async function (row)');
  assert(at > 0, 'the one-tap entry point is missing');
  const body = html.slice(at, html.indexOf('window.aymApplyPartyForm', at));
  assert(/if \(!isAdmin\(\)\)/.test(body), 'a non-admin could post a loan');
  /* v1.2.174 — the three refusals moved into AYMLoanCore.canBook, so the ledger,
     the Party screen and the Admin card read one door instead of three copies */
  assert(/window\.AYMLoanCore\.canBook\(row\)/.test(body), 'the one-tap path does not ask the shared guard');
  assert(/if \(!guard\.ok\) return guard/.test(body), 'a refused application could still be posted');
  const core = html.slice(html.indexOf('function canBook(row)'), html.indexOf('function planIndexForAmount(amount)', html.indexOf('function canBook(row)')));
  assert(/row\.status !== 'approved'/.test(core), 'an undecided application could be posted');
  assert(/row\.applied_at/.test(core), 'the same application could be posted twice');
  assert(/aymprBookedLoanFor\(row\.id\)/.test(core), 'the ledger copy is not checked before a second loan is made');
  assert(/sanitizePlanIdx\(built\.planIdx\)/.test(body), 'the slab is not validated');
  assert(/bookLoanFormAsync\(form, startDate\)/.test(body), 'it does not go through the shared writer');
  return 'four doors closed, one door kept';
});

check('the cloud row is marked after the ledger has taken the loan', () => {
  assert(/api\.markPartyFormApplied=async function\(formId,entryId\)/.test(cloud), 'the client cannot mark the row');
  assert(/aym_mark_party_form_applied/.test(cloud), 'the mark does not reach the RPC');
  const requestsAt = requests.indexOf('function openLedgerAfterApproval(row, status)');
  const body = requests.slice(requestsAt, requests.indexOf('window.aymprLoanBooked'));
  /* v1.2.173 — the booking used to be asked with the stale “pending” row, so it
     refused and the Admin got an empty form instead of a loan: the decision just
     made is what goes to the ledger now */
  assert(/approved = Object\.assign\(\{\}, row, \{ status: 'approved' \}\)/.test(body), 'the approval itself must reach the ledger');
  assert(/window\.aymApplyPartyForm\(approved\)/.test(body), 'approving does not book the loan');
  assert(/markPartyFormApplied\(row\.id, entryId\)/.test(body), 'the booking is not recorded');
  assert(/openApplicationInLedger\(approved\)/.test(body), 'the fallback form was removed');
  return 'book, then mark, then fall back if needed';
});

check('both sides can see where the application reached', () => {
  assert(/appliedLine=r\.applied_at/.test(requests), 'the admin card never shows the mark');
  assert(/data-apply-loan/.test(requests), 'the admin card has no one-tap button');
  assert(/appliedLine = f\.applied_at/.test(requests), 'the Party card never shows the mark');
  assert(/select=id,form_number,due_at,form_type,payload,status,admin_note,reviewed_by_name,reviewed_at,applied_at,created_at,updated_at/.test(cloud),
    'the Party does not fetch applied_at');
  const reviewer = requests.slice(requests.indexOf('async function showReviewerInbox('), requests.indexOf('window.aymReviewerOpen = showReviewerInbox;'));
  assert(!reviewer.includes('data-apply-loan'), 'a reviewer was given the ledger button');
  return 'admin button, party date, reviewer nothing';
});

check('the dashboards stay in step, and these files are one file', () => {
  assert(read('index.html').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + read('site/modules/registry.js') + '</script>') === html, 'index.html drifted from site/');
  assert(read('party-cloud.js') === cloud, 'party-cloud.js drifted from site/');
  assert(read('party-requests.js') === requests, 'party-requests.js drifted from site/');
  return 'identical';
});

check('npm test runs this file', () => {
  assert(String((pkg.scripts && (pkg.scripts['test:all'] || pkg.scripts.test)) || '').includes('party-form-apply-push.test.cjs'),
    'npm test does not run tools/party-form-apply-push.test.cjs');
  return 'wired in';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' check(s) failed');
  process.exit(1);
}
console.log('\nPASS: an approved application becomes a loan in one tap, and the other phone hears about it');
