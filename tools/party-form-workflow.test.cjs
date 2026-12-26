#!/usr/bin/env node
/*
 * tools/party-form-workflow.test.cjs — an application that can be followed and
 * cannot be decided twice (v1.2.169).
 *
 * The form was already good at the edges: a draft on the phone, a queue for the
 * offline case, a preview before sending, a signature in strokes. What was
 * missing was everything *around* the decision — a reference number, a trail
 * that keeps every step, a closed door behind "approved", a duplicate guard, and
 * the Party's own right to take an application back.
 *
 * These checks are structural, like the rest of the suite: the migration must
 * say what it claims, the client must call it the way it is written, and the two
 * copies of each file must stay one file.
 *
 * Run: node tools/party-form-workflow.test.cjs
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
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const sqlFiles = fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
const workflowFile = sqlFiles.filter((f) => /_aym_party_form_workflow\.sql$/.test(f));
const sql = workflowFile.length ? read('supabase/migrations/' + workflowFile[0]) : '';
const cloud = read('site/party-cloud.js');
const requests = read('site/party-requests.js');
const html = read('site/index.html').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + read('site/modules/registry.js') + '</script>');
const pkg = JSON.parse(read('package.json'));

console.log('Party application workflow — a number, a trail, a closed door');

check('the workflow is one migration and it is applied in order', () => {
  assert(workflowFile.length === 1, 'expected one *_aym_party_form_workflow.sql, found ' + workflowFile.length);
  const before = sqlFiles.filter((f) => f < workflowFile[0]);
  assert(before.length > 0, 'the workflow must come after the form it rewrites');
  return workflowFile[0] + ' after ' + before[before.length - 1];
});

check('every application carries a number the Party can read to the Admin', () => {
  assert(/add column if not exists form_number text/.test(sql), 'form_number is missing');
  assert(/create table if not exists public\.aym_party_form_counters/.test(sql), 'no per-ledger counter');
  assert(/aym_party_forms_number_idx/.test(sql), 'the same number could be issued twice');
  assert(/'AYM-' \|\| \(case p_form_type when 'loan_application' then 'LN' else 'GC' end\)/.test(sql),
    'the number is not built from the form type');
  assert(/form_number\)\s*values\([^;]*v_number\)/.test(sql.replace(/\s+/g, ' ')),
    'the submission does not store the number it issued');
  if (cloud) {
    assert((cloud.match(/select=id,form_number,due_at,/g) || []).length >= 3,
      'all three lists must ask for the number and the due date');
  }
  return 'AYM-LN-2026-0001';
});

check('the date by which a decision is due is stored, not guessed', () => {
  assert(/add column if not exists due_at timestamptz/.test(sql), 'due_at is missing');
  assert(/due_at = created_at \+ interval '3 days'/.test(sql), 'older rows get no due date');
  assert(/due_at set default \(now\(\) \+ interval '3 days'\)/.test(sql), 'new rows get no due date');
  return 'created_at + 3 days';
});

check('a Party may take his own application back, and only before a decision', () => {
  assert(/create or replace function public\.aym_withdraw_party_form/.test(sql), 'the function is missing');
  const body = sql.slice(sql.indexOf('aym_withdraw_party_form'), sql.indexOf('aym_my_party_form_trail'));
  assert(/aym_verified_email\(\)/.test(body), 'a verified email is not required');
  assert(/m\.role = 'party'/.test(body) && /m\.is_active/.test(body), 'the caller must be an active Party');
  assert(/f\.party_email = verified_email/.test(body), 'the application must belong to the caller');
  assert(/row\.status|app\.status/.test(body) && /not in \('pending', 'reviewing'\)/.test(body),
    'a closed application must not be withdrawable');
  assert(/set status = 'withdrawn'/.test(body), 'the status is never written');
  return 'pending/reviewing → withdrawn';
});

check('the status vocabulary has "withdrawn" and the decision stays final', () => {
  assert(/aym_party_forms_status_check/.test(sql), 'the status constraint is not named');
  assert(/'pending', 'reviewing', 'approved', 'rejected', 'withdrawn'/.test(sql), 'withdrawn is not allowed');
  assert(/create or replace function public\.aym_guard_party_form_transition/.test(sql), 'no transition guard');
  const guard = sql.slice(sql.indexOf('aym_guard_party_form_transition'), sql.indexOf('aym_stamp_party_form_review'));
  assert(/already closed/i.test(guard), 'a closed application has no refusal');
  assert(/status change is not allowed/i.test(guard), 'an unknown jump is not refused');
  assert(/\(old\.status = 'pending'.*\(old\.status = 'reviewing'/s.test(guard), 'the allowed moves are not written out');
  return 'approved / rejected / withdrawn are terminal';
});

check('a Party cannot have two applications of one kind waiting', () => {
  assert(/create or replace function public\.aym_party_form_one_open/.test(sql), 'no duplicate guard');
  const body = sql.slice(sql.indexOf('aym_party_form_one_open'), sql.indexOf('aym_submit_party_form'));
  assert(/f\.status in \('pending', 'reviewing'\)/.test(body), 'the guard does not look at the open rows');
  assert(/f\.id is distinct from new\.id/.test(body), 'a row would block itself');
  assert(/create trigger aym_party_forms_one_open\s+before insert on public\.aym_party_forms/.test(sql),
    'the guard must sit on INSERT only, or a legacy duplicate could never be decided');
  assert(/already waiting for a decision/.test(sql), 'the refusal is missing');
  return 'one open application per kind';
});

check('every status change is kept, with who did it', () => {
  assert(/create table if not exists public\.aym_party_form_events/.test(sql), 'no events table');
  assert(/actor_role text not null default 'party' check \(actor_role in \('party', 'reviewer', 'admin'\)\)/.test(sql),
    'the actor role is not constrained');
  assert(/create trigger aym_party_forms_event/.test(sql), 'the trail is not written');
  assert(/new\.reviewed_by := \(select auth\.uid\(\)\)/.test(sql), 'the decision stamp was lost from the new definition');
  assert(/if new\.status = 'withdrawn' then/.test(sql), 'a withdrawal would be stamped as a decision');
  return 'insert + every update';
});

check('the trail is private: no grants, one narrow function per side', () => {
  const table = sql.slice(sql.indexOf('create table if not exists public.aym_party_form_events'),
    sql.indexOf('create or replace function public.aym_log_party_form_event'));
  assert(/revoke all on public\.aym_party_form_events from public, anon, authenticated/.test(table),
    'the events table must not be readable directly');
  assert(!/grant select on public\.aym_party_form_events/.test(sql), 'the events table must have no select grant');
  const trail = sql.slice(sql.indexOf('aym_my_party_form_trail'));
  assert(/stable/.test(trail) && /security definer/.test(trail), 'the trail function must be a stable definer');
  assert(/set search_path = ''/.test(trail), 'search_path must be empty (the house rule)');
  assert(/pp\.email = verified_email/.test(trail), 'the trail must be the caller\'s own');
  assert(/limit 1000/.test(trail), 'the trail is not capped');
  assert(/grant execute on function public\.aym_my_party_form_trail\(uuid\) to authenticated/.test(sql),
    'the Party cannot read his own trail');
  return 'no grant, one door';
});

check('the phone reads the trail and shows it step by step', () => {
  assert(/api\.myFormTrail=async function\(\)/.test(cloud), 'party-cloud has no myFormTrail');
  assert(/\/rest\/v1\/rpc\/aym_my_party_form_trail/.test(cloud), 'the RPC is not called');
  assert(/function trackHtml\(f, events\)/.test(requests), 'the trail cannot take events');
  assert(/function trailHtml\(events\)/.test(requests), 'no renderer for the trail');
  assert(/trail\[f\.id\] && trail\[f\.id\]\.length \? trackHtml\(f, trail\[f\.id\]\) : trackHtml\(f\)/.test(requests),
    'a card with events must draw them, and a card without them must keep the three steps');
  assert(/અરજી નંબર:/.test(requests) && /અપેક્ષિત નિર્ણય:/.test(requests),
    'the number and the due date are not on the card');
  return 'events → timeline';
});

check('the Party can withdraw and can send a refused application again', () => {
  assert(/api\.withdrawPartyForm=async function\(formId\)/.test(cloud), 'party-cloud has no withdrawPartyForm');
  assert(/p_form_id:formId/.test(cloud), 'the application id is not sent');
  assert(/data-withdraw/.test(requests) && /withdrawPartyForm\(f\.id\)/.test(requests), 'the card has no withdraw button');
  assert(/data-resubmit/.test(requests) && /showApplicationForm\(f\.form_type, f\)/.test(requests),
    'a refused application cannot be sent again');
  const form = requests.slice(requests.indexOf('async function showApplicationForm(type, previous)'),
    requests.indexOf('function showPartyFormMenu'));
  assert(/openApplicationForResubmit\(row\)/.test(form), 'the entry point ignores the refused application it was given');
  assert(/function openApplicationForResubmit\(row\) \{[\s\S]*?openApplicationInLedger\(row\)/.test(requests),
    'a refused application is not reopened prefilled in the secured editor');
  assert(!/aymfAmount/.test(requests), 'the old simple form (its payload could never pass server loan validation) is still here');
  return 'withdraw + resubmit in the secured editor';
});

check('one editor, one decision guard, one apply road (clean rebuild)', () => {
  assert(/function canMoveForm\(from, to\)/.test(requests), 'no single client transition guard');
  assert((requests.match(/canMoveForm\(r\.status,\s*select\.value\)/g) || []).length >= 2,
    'admin and reviewer saves do not both use the guard');
  assert(/decideReviewForm\(r\.id, select\.value, note\.value, r\.updated_at\)/.test(requests),
    'the reviewer save does not send the stale-card stamp');
  const reviewer = cloud.slice(cloud.indexOf('api.decideReviewForm='), cloud.indexOf('\n    };', cloud.indexOf('api.decideReviewForm=')));
  assert(/expectedUpdatedAt/.test(reviewer) && /updated_at=eq\./.test(reviewer),
    'the reviewer decision has no stale-card protection');
  assert(/async function applyGuarantorChangeFlow\(row, btn, errorEl\)/.test(requests), 'no single guarantor-apply flow');
  assert(/data-apply-gc/.test(requests), 'the admin card has no guarantor-apply button');
  const afterApprove = requests.slice(requests.indexOf('function openLedgerAfterApproval(row, status)'), requests.indexOf('async function applyApprovedForm(row, btn, errorEl)'));
  assert(/applyGuarantorChangeFlow\(row\)/.test(afterApprove), 'approval does not apply a guarantor change through the one flow');
  return 'one editor · one guard · one apply road';
});

check('a decision cannot be walked back from a stale card', () => {
  /* v1.2.174 — the moves are no longer copied into the Party file. One table in
   * index.html (AYMLoanCore) owns them and both screens read it, so the Admin's
   * card and the Party's card can never disagree about what is still allowed. */
  assert(/var FORM_FLOW=\(LOAN_CORE&&LOAN_CORE\.MOVES\)/.test(requests),
    'the allowed moves are not read from the one table');
  const core = html.slice(html.indexOf('var MOVES = {'), html.indexOf('var FINAL ='));
  assert(/pending:\s*\['reviewing',\s*'approved',\s*'rejected'\]/.test(core), 'a new application offers no first move');
  assert(/reviewing:\s*\['pending',\s*'approved',\s*'rejected'\]/.test(core), 'a reviewed application cannot be approved'); // Step 5: matches the server transition guard
  assert(/approved:\s*\[\]/.test(core), 'an approved application must offer no further move');
  assert(/var FINAL = \['approved', 'rejected', 'withdrawn'\]/.test(html), 'the closed states are not named');
  assert(/function formStatusOptions\(status\)/.test(requests), 'the select is not built from them');
  assert(/function formClosed\(status\)/.test(requests), 'the closed test is gone');
  assert(/if\(formClosed\(r\.status\)\)\{select\.disabled=true;/.test(requests), 'the Admin card is not locked');
  assert(/save\.textContent = formClosed\(r\.status\)/.test(requests), 'the reviewer card is not locked');
  return 'terminal states have no options, one table owns them';
});

check('every new refusal speaks Gujarati, not the database', () => {
  assert(/already waiting for a decision\/i, 'આ પ્રકારની અરજી પહેલેથી બાકી છે/.test(cloud), 'the duplicate refusal is raw');
  assert(/already closed\/i, 'આ અરજી પર નિર્ણય થઈ ગયો છે/.test(cloud), 'the closed refusal is raw');
  assert(/application is not yours\/i, 'આ અરજી તમારી નથી/.test(cloud), 'the ownership refusal is raw');
  return 'three refusals translated';
});

check('both copies of each file are one file', () => {
  assert(read('party-requests.js') === requests, 'party-requests.js drifted from site/');
  assert(read('party-cloud.js') === cloud, 'party-cloud.js drifted from site/');
  return 'identical';
});

check('the applied migration is never rewritten — later work rides in a new file', () => {
  /* The text below is the exact file that was applied to the live project. Editing it
     afterwards would leave the repository and the database telling different stories,
     so a change has to arrive as a new migration. */
  const digest = require('crypto').createHash('sha256').update(sql).digest('hex');
  assert(digest === 'd0604441bf44273a8beb002c4baf21615ff11ae809b989d1d5357ca05faa2bdd',
    'the applied workflow migration was edited — put the change in a new migration instead (' + digest + ')');
  const later = sqlFiles.filter((f) => f > workflowFile[0]);
  /* Loan redesign Step 3 (LOAN-NEW-PROCESS-GU.md, user-approved) is the one
     reviewed rewrite of aym_submit_party_form: server-side slab/count/terms/
     active-loan validation + idempotent retry, guarded by
     supabase/tests/loan-submit-validation.sql. Any OTHER later rewrite still
     fails this guard. */
  const reviewedRewrites = new Set(['20261225131000_aym_loan_submit_validation.sql']);
  for (const name of later) {
    if (reviewedRewrites.has(name)) continue;
    const text = read('supabase/migrations/' + name);
    assert(!/create or replace function public\.aym_submit_party_form\(/.test(text),
      name + ' rewrites aym_submit_party_form — that belongs in its own reviewed change');
  }
  return later.length ? later.join(', ') + ' came later' : 'newest is the workflow';
});

check('npm test runs this file', () => {
  assert(String((pkg.scripts && (pkg.scripts['test:all'] || pkg.scripts.test)) || '').includes('party-form-workflow.test.cjs'),
    'npm test does not run tools/party-form-workflow.test.cjs');
  return 'wired in';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' workflow check(s)');
  process.exit(1);
}
console.log('PASS: every application has a number, a trail, one open door and a final decision');
