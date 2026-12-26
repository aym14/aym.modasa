#!/usr/bin/env node
/*
 * tools/party-inbox-truth.test.cjs — "અરજી સર્વર પર છે" એ સ્ક્રીન પર દેખાય (v1.2.173)
 *
 * The complaint that produced this file: a Party filled the loan form and the Admin
 * "got nothing". The database proved otherwise — three applications were sitting in
 * aym_party_forms, and the Admin's own membership could read all three. What could
 * not be proved from the phone was the truth itself: an empty list and an empty
 * server were the same sentence on the screen.
 *
 * So the screen now asks the server how many are waiting, says why an empty list is
 * empty, moves on its own, and shows whether this phone can even receive a notice.
 * This test pins that behaviour, plus the mirror and version rules every release
 * carries:
 *
 *   1. the migration installs two read-only, definer-rights answers and grants them
 *      to authenticated only
 *   2. the client asks those two questions by their real names
 *   3. an empty list is never claimed without asking the server first
 *   4. the admin screen can refresh itself, and never under the Admin's fingers
 *   5. the phone notice row explains itself (off, denied, unsupported, iPhone)
 *   6. a Party with an open application is told before he fills a second one
 *   7. the root copies stay byte-identical to site/
 *   8. the version is the same everywhere, including the JSON the app reports
 *
 * Run: node tools/party-inbox-truth.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MIGRATION = path.join(ROOT, 'supabase', 'migrations', '202612060006_aym_party_inbox_truth.sql');
const CLOUD = path.join(ROOT, 'site', 'party-cloud.js');
const REQUESTS = path.join(ROOT, 'site', 'party-requests.js');
const SW = path.join(ROOT, 'site', 'sw.js');
const HTML = path.join(ROOT, 'site', 'index.html');

let passed = 0;
const failures = [];

function assert(condition, message) { if (!condition) throw new Error(message); }
function check(name, fn) {
  try { fn(); passed += 1; console.log('  \u2713 ' + name); }
  catch (err) {
    const msg = (err && err.message) || String(err);
    failures.push(name + ' \u2192 ' + msg.split('\n')[0]);
    console.log('  \u2717 ' + name + '\n      ' + msg);
  }
}

const read = (file) => fs.readFileSync(file, 'utf8');
const migration = fs.existsSync(MIGRATION) ? read(MIGRATION) : '';
const cloud = read(CLOUD);
const requests = read(REQUESTS);
const sw = read(SW);
const html = read(HTML).replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
const pkg = JSON.parse(read(path.join(ROOT, 'package.json')));

console.log('Party inbox truth (v1.2.173)');

/* ------------------------------------------------------------------ 1. the server answers */

check('migration 202612060006 exists', () => {
  assert(migration, 'supabase/migrations/202612060006_aym_party_inbox_truth.sql is missing');
  return 'aym_party_inbox_truth';
});

check('both answers are read-only and security definer', () => {
  const body = (name) => {
    const start = migration.indexOf('create or replace function public.' + name);
    assert(start !== -1, name + ' is not defined');
    const rest = migration.slice(start);
    return rest.slice(0, rest.indexOf('$$;'));
  };
  const admin = body('aym_admin_party_form_state');
  const party = body('aym_my_open_party_form');
  for (const [name, text] of [['aym_admin_party_form_state', admin], ['aym_my_open_party_form', party]]) {
    assert(/security definer/i.test(text), name + ' must be security definer');
    assert(/stable/i.test(text), name + ' must be stable (a read, not a write)');
    assert(/auth\.uid\(\)/.test(text), name + ' must read the caller from the token');
    assert(!/insert into|update |delete from/i.test(text), name + ' must not write anything');
  }
  assert(/aym_org_members/.test(admin), 'the admin answer must check the membership');
  assert(/\bawaiting\b/.test(admin), 'the admin answer must count what is waiting');
  assert(/party_ref/.test(party), "the party answer must stay inside the caller's own rows");
});

check('only authenticated may call them', () => {
  for (const name of ['aym_admin_party_form_state', 'aym_my_open_party_form']) {
    const grant = new RegExp('grant\\s+execute\\s+on\\s+function\\s+public\\.' + name + '[\\s\\S]{0,80}?to\\s+authenticated', 'i');
    assert(grant.test(migration), name + ' is not granted to authenticated');
    const revoke = new RegExp('revoke\\s+all\\s+on\\s+function\\s+public\\.' + name + '[\\s\\S]{0,80}?from\\s+anon', 'i');
    assert(revoke.test(migration), name + ' is not revoked from anon');
  }
});

/* ------------------------------------------------------------------ 2. the phone asks */

check('the client calls the two answers by name', () => {
  assert(/api\.adminPartyFormState\s*=\s*async function/.test(cloud), 'adminPartyFormState is missing');
  assert(/rpc\/aym_admin_party_form_state/.test(cloud), 'the admin answer is not fetched');
  assert(/api\.myOpenPartyForm\s*=\s*async function/.test(cloud), 'myOpenPartyForm is missing');
  assert(/rpc\/aym_my_open_party_form/.test(cloud), 'the party answer is not fetched');
  assert(/Admin sign-in required/.test(cloud.slice(cloud.indexOf('api.adminPartyFormState'))), 'the admin answer must keep the admin gate');
});

/* ------------------------------------------------------------------ 3. an empty list says why */

check('an empty list is never claimed without the server', () => {
  assert(!/if\(!rows\.length\)\{content\.textContent='હજુ કોઈ અરજી આવી નથી\.'/.test(requests), 'the old unconditional empty sentence is still there');
  assert(/adminFormsEmpty\s*\(/.test(requests), 'adminFormsEmpty is missing');
  const fn = requests.slice(requests.indexOf('async function adminFormsEmpty'), requests.indexOf('async function showAdminForms'));
  assert(/સર્વર પર '\+waiting\+' અરજી બાકી છે/.test(fn), 'the empty screen must say what the server holds');
  assert(/હજુ કોઈ અરજી આવી નથી/.test(fn), 'the honest empty sentence must still exist for a truly empty ledger');
  const show = requests.slice(requests.indexOf('async function showAdminForms'));
  const stateAt = show.indexOf('await adminFormsState()');
  const rowsAt = show.indexOf('await window.AYMPO.listAdminPartyForms()');
  assert(stateAt !== -1, 'showAdminForms never asks the server');
  assert(stateAt < rowsAt, 'the server must be asked before the rows decide the sentence');
});

check('the screen shows the count and who is asking', () => {
  assert(/aymprFormsState/.test(requests), 'the state line is missing');
  assert(/function formsStateText/.test(requests), 'formsStateText is missing');
  assert(/state\.viewer/.test(requests), 'the account that asked must be visible');
});

/* ------------------------------------------------------------------ 4. the list moves on its own */

check('the admin list has a refresh button and a timer', () => {
  assert(/id=\\?"aymprFormsRefresh\\?"/.test(requests) || /'aymprFormsRefresh'/.test(requests), 'the refresh button is missing');
  assert(/__aymprFormsTimer/.test(requests), 'the auto refresh timer is missing');
  assert(/45000/.test(requests), 'the auto refresh interval is missing');
  assert(/function adminFormsBusy/.test(requests), 'the busy guard is missing');
  assert(/document\.hidden\|\|adminFormsBusy\(\)/.test(requests), 'the timer must not run under the Admin hands');
  assert(/clearInterval\(window\.__aymprFormsTimer\)/.test(requests), 'the timer must be cleared when the screen goes');
});

check('a waiting application opens its list, not a menu', () => {
  assert(/async function openAdminRequestInbox\(autoOpen\)/.test(requests), 'the inbox entry keeps its caller-facing name');
  assert(!/async function showAdminTabs\(\)/.test(requests), 'the tabs screen is gone: each review job is a direct tile now');
  assert(/window\.AYMPartyRequests\.showAdminForms = showAdminForms;/.test(requests), 'the loan-applications tile opens the forms screen directly');
  assert(/window\.AYMPartyRequests\.showAdminInbox = showAdminInbox;/.test(requests), 'the requests tile opens the inbox screen directly');
  assert(!/aymprFormsMenu/.test(requests), 'no stale menu button back to a hub that no longer exists');
});

check('withdrawn standalone GC stays one tick away; cancelled loans never appear', () => {
  assert(/r\.status!=='withdrawn'/.test(requests), 'withdrawn GC rows must be filtered by default');
  assert(/રદ થયેલ જામીનદાર ફેરફાર બતાવો/.test(requests), 'the GC toggle must be labelled in Gujarati');
  assert(/row\.form_type === 'loan_application' && \['cancelled','canceled','withdrawn'\]/.test(requests), 'cancelled loan applications must not appear');
});

/* ------------------------------------------------------------------ 5. the phone notice says why */

check('the notice row explains off / denied / unsupported / iPhone', () => {
  assert(/aymprFormsPushOn/.test(requests), 'the notice switch is missing');
  assert(/aymprFormsPushState/.test(requests), 'the notice state text is missing');
  assert(/Add to Home Screen/.test(requests), 'the iPhone path must be said out loud');
  assert(/બ્રાઉઝરે પરવાનગી અટકાવી છે/.test(requests), 'a denied permission must be named');
  assert(/કેટલા ડિવાઇસ|ડિવાઇસ/.test(requests), 'the registered device count must be shown');
  assert(/kit\.enable\(\)/.test(requests), 'the switch must really subscribe this device');
});

/* ------------------------------------------------------------------ 6. the Party is told early */

check('a Party with an open application is told on the form', () => {
  assert(/function paintOpenApplicationHint/.test(requests), 'paintOpenApplicationHint is missing');
  assert(/myOpenPartyForm\('loan_application'\)/.test(requests), 'the open application is never asked for');
  assert(/aymprOpenHint/.test(requests), 'the hint element is missing');
  assert(/નિર્ણય પછી જ મોકલાશે/.test(requests), 'the hint must say when the next application may go');
  assert(/paintOpenApplicationHint\(\)/.test(requests.slice(requests.indexOf('function refreshPartyFormActions')), ), 'the hint is not painted when the editor opens');
});

/* ------------------------------------------------------------------ 7. the loan list too */

check('the loan applications list shows what a Party sent online', () => {
  assert(/async function paintPartyInboxCard/.test(requests), 'paintPartyInboxCard is missing');
  assert(/window\.aymprPaintLoanInbox=paintPartyInboxCard/.test(requests), 'the loan list hook is not exported');
  assert(/loanFormListView/.test(requests), 'the card does not find the ledger list');
  assert(/aymprLoanInbox/.test(requests), 'the card host is missing');
  assert(/નિર્ણય કરો/.test(requests), 'the decision button is missing');
  assert(/r\.status!=='withdrawn'&&r\.status!=='rejected'/.test(requests), 'closed applications must leave the card');
  assert(/aymprPaintLoanInbox/.test(html), 'the ledger loan list never asks for the card');
  assert(/LedgerFeatures\.loanForms\.renderLoanFormsList[\s\S]{0,900}aymprPaintLoanInbox/.test(html), 'the hook must sit inside renderLoanFormsList');
});

check('the card is Admin-only and quiet when nothing waits', () => {
  const fn = requests.slice(requests.indexOf('async function paintPartyInboxCard'), requests.indexOf('window.aymprPaintLoanInbox=paintPartyInboxCard'));
  assert(/window\.isAdmin/.test(fn), 'the card must check the Admin session');
  assert(/loanInboxHide\(host\);return false;/.test(fn), 'a non-admin or empty inbox must hide the card');
  assert(/host\.classList\.add\('is-hidden'\)/.test(requests), 'the inbox card should hide through a class');
  assert(/host\.classList\.remove\('is-hidden'\)/.test(fn), 'a populated or failed inbox should be visible through a class');
  assert(/summary-item aympr-inbox-pending/.test(fn) && !/summary-item\" style=/.test(fn), 'the pending count badge should use CSS classes');
  assert(/summary-line aympr-inbox-note/.test(fn) && !/note\.style\.fontSize/.test(fn), 'the inbox note typography should use a CSS class');
  assert(/summary-line aympr-inbox-error/.test(fn) && !/fail\.style\.color/.test(fn), 'the inbox error color should use a CSS class');
  assert(/\.aympr-inbox-pending\{/.test(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8') + '\n' + fs.readdirSync(path.join(ROOT, 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(path.join(ROOT, 'site', 'modules', f), 'utf8')).join('\n')), 'inbox badge styling is missing from the stylesheet');
  assert(/__aymprLoanInboxBusy/.test(fn), 'one read at a time, or a view switch storm refetches');
});

/* ------------------------------------------------------------------ 8. mirrors */

check('root and site copies are byte-identical', () => {
  for (const name of ['index.html', 'party-cloud.js', 'party-requests.js', 'sw.js', 'push-notify.js']) {
    const a = fs.readFileSync(path.join(ROOT, name));
    const b = fs.readFileSync(path.join(ROOT, 'site', name));
    assert(a.equals(b), name + ' differs between the root and site/');
  }
});

/* ------------------------------------------------------------------ 9. one version everywhere */

check('the version is the same in every mouth', () => {
  /* No literal version here on purpose: a release must not have to edit this
     test. package.json is the source of truth; every other mouth has to agree
     with it (that is what used to break — a chip sixteen releases behind). */
  const rx = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const v = rx(pkg.version);
  const patch = Number(pkg.version.split('.')[2]);
  const updateSysJs = fs.readFileSync('site/modules/aym-update-system.js', 'utf8');
  const app = /var APP = \{ version: '([^']+)', code: (\d+) \};/.exec(updateSysJs);
  assert(app, 'the APP declaration is missing');
  assert(app[1] === pkg.version, 'APP says ' + app[1] + ' but package.json says ' + pkg.version);
  assert(Number(app[2]) === patch, 'APP code must equal the patch number, got ' + app[2]);
  const reported = JSON.parse(html.match(/<script type="application\/json" id="aymVersionJson">([\s\S]*?)<\/script>/)[1]);
  assert(reported.version === pkg.version, 'aymVersionJson version does not match package.json');
  assert(Number(reported.code) === patch, 'aymVersionJson code must equal the patch number');
  assert(Number(reported.versionCode) === Number(reported.code), 'versionCode must equal code');
  assert((html.match(new RegExp('> v' + v + '<\\/span>', 'g')) || []).length >= 2, 'the version chips must carry v' + pkg.version);
  assert(new RegExp("CACHE_NAME = CACHE_PREFIX \\+ 'v" + v + "-[^']+'").test(sw), 'the service worker cache must carry v' + pkg.version);
  assert(sw.slice(0, 400).includes('v' + pkg.version), 'the service worker note is not updated');
});

/* ------------------------------------------------------------------ summary */

console.log('\n' + passed + ' passed, ' + failures.length + ' failed');
if (failures.length) {
  for (const line of failures) console.log('  \u2717 ' + line);
  process.exit(1);
}
