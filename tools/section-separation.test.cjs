'use strict';
/*
 * tools/section-separation.test.cjs
 *
 * Pins clean domain separation across the three core sections of AYM Smart Ledger:
 *  1. Ledger (હિસાબના વિભાગ / હિસાબ વિભાગ): shows all ledgers (customModules + standalone
 *     categories) ledger-wise with entries and balances only — zero loan application forms.
 *  2. Form (ફોર્મ — #viewLoanForm, #viewGuarantorChange, online Party requests): shows only
 *     application forms and their statuses, without ledger archive/report/Excel widgets, and
 *     hosts Party online request actions (#aymprFormActions_*).
 *  3. Messages (સંદેશા — #viewMessages): pure Party-Admin chat — no loan-form notices
 *     (#aymNotice / loanRef), no form buttons (#aymprMessageActions / #aymprChatRequestBtn),
 *     and non-chat party_requests stay out of the conversation feed.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const html = read('site/index.html').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + read('site/modules/registry.js') + '</script>');
/* ns2026-topnav block moved into modules/ns2026-topnav-js.js (monolith
   extraction slice 19): assert the wiring, then check page + module — the
   same content set the single html source had. */
assert(html.includes('<script id="ns2026-topnav-js" src="./modules/ns2026-topnav-js.js"></script>'), 'ns2026-topnav module must stay wired into the page');
const tnSrc = html + '\n' + fs.readFileSync(path.join(ROOT, 'modules', 'ns2026-topnav-js.js'), 'utf8');
const requests = read('site/party-requests.js');
const v113 = read('site/modules/aym-v113.js');

let failures = 0;
function check(name, fn) {
  try {
    const detail = fn();
    console.log('  ok    ' + name + (detail ? ' — ' + detail : ''));
  } catch (err) {
    failures++;
    console.log('  FAIL  ' + name + ': ' + err.message);
  }
}

console.log('Section separation — Ledger · Form · Messages');

check('1. Top navigation separates લેજર પસંદ કરો, ફોર્મ, સંદેશા, and વધુ', () => {
  const navStart = html.indexOf('id="nsTopNav"');
  const navEnd = html.indexOf('</nav>', navStart);
  assert(navStart > 0 && navEnd > navStart, '#nsTopNav must exist');
  const nav = html.slice(navStart, navEnd);

  assert(/હિસાબના વિભાગ[\s\S]{0,220}લેજર પસંદ કરો/.test(nav), 'Ledger dropdown must say હિસાબના વિભાગ → લેજર પસંદ કરો');

  const formsMenuStart = nav.indexOf('<span>ફોર્મ</span>');
  const moreMenuStart = nav.indexOf('<span>વધુ</span>');
  assert(formsMenuStart > 0 && moreMenuStart > formsMenuStart, 'forms and more menus must exist in #nsTopNav');
  const formsMenu = nav.slice(formsMenuStart, moreMenuStart);
  const moreMenu = nav.slice(moreMenuStart);

  const availAt = formsMenu.indexOf('id="navAvailableGuarantors"');
  const loanAt = formsMenu.indexOf('id="navLoanForm"');
  const gcAt = formsMenu.indexOf('id="navGuarantorChange"');
  const loansAt = formsMenu.indexOf('id="navLoanApplications"');
  const inboxAt = formsMenu.indexOf('id="navPartyInbox"');
  assert(availAt >= 0 && loanAt > availAt && gcAt > loanAt && loansAt > gcAt && inboxAt > loansAt,
    'Form menu must list Available Guarantors, Loan Application Form, Guarantor Change Form, then Loan Applications and Requests as direct entries');
  assert(!/id="navAvailableGuarantors"/.test(moreMenu), 'Available Guarantors must not live under વધુ');
  const loanFormStart = html.indexOf('id="viewLoanForm"');
  const availableViewStart = html.indexOf('id="viewAvailableGuarantors"');
  const loanForm = html.slice(loanFormStart, html.indexOf('<!-- AVAILABLE GUARANTORS', loanFormStart));
  assert(availableViewStart > loanFormStart && /id="availGcResults"/.test(html.slice(availableViewStart, html.indexOf('<!-- GUARANTOR CHANGE FORM', availableViewStart))),
    'Available Guarantors must have its own view, separate from the Loan Application Form');
  assert(!/availGcResults|lfAvailableGuarantors/.test(loanForm), 'the Loan Application Form must not contain the Available Guarantors page/picker');
  return 'Form menu: Available Guarantors · Loan Application · Guarantor Change · Loan Applications · Requests';
});

check('2. Ledger picker (nsOpenModuleSheet) lists every ledger without collapsing names or mixing forms/reports', () => {
  const start = tnSrc.indexOf('function nsOpenModuleSheet(){');
  assert(start > 0, 'nsOpenModuleSheet must exist');
  const body = tnSrc.slice(start, start + 3000);

  assert(/openPartyAccounts\(\)/.test(body), 'Ledger picker must open હિસાબ વિભાગ (ledger-wise summary)');
  assert(/sidebarAction\('module:'\s*\+\s*b\.getAttribute\('data-ns-module'\)\)/.test(body), 'Ledger picker must list every customModule ledger');
  assert(/openPartyAccounts\('',\s*'cat:'\s*\+\s*cid\)/.test(body), 'Ledger picker must list standalone category ledgers');
  assert(!/sidebarAction\('loanForm'\)/.test(body), 'Ledger picker must not list loan application forms');
  assert(!/sidebarAction\('reports'\)/.test(body), 'Ledger picker must not list reports');

  const relabelStart = tnSrc.indexOf('function nsRelabelModules(){');
  const relabelEnd = tnSrc.indexOf('function nsSyncActiveNav(){', relabelStart);
  const relabelBody = tnSrc.slice(relabelStart, relabelEnd);
  assert(!/'સભ્ય ફી'\s*:\s*'લોન'/.test(relabelBody), 'nsRelabelModules must preserve each ledger’s real name');
  return 'all ledgers · real names · no forms';
});

check('3. હિસાબ વિભાગ (#partyAccountsModal / PA) renders ledgers & entries only — zero loanForms', () => {
  /* var PA moved into modules/aym-dist-fixpack.js (monolith extraction
     slice 17): audit the module source, root files (this test reads ROOT). */
  const distMod = fs.readFileSync(path.join(ROOT, 'modules', 'aym-dist-fixpack.js'), 'utf8');
  const paStart = distMod.indexOf('var PA = { pid:');
  const paEnd = distMod.indexOf('function boot() {', paStart);
  assert(paStart > 0 && paEnd > paStart, 'PA ledger overview block must exist');
  const paCode = distMod.slice(paStart, paEnd);

  assert(!/\bloanForms\b/.test(paCode) && !/\bloanFormsArr\b/.test(paCode),
    'PA ledger modal must never read or display loanForms');
  assert(/function paLedgers\(\)/.test(paCode) && /key:\s*'mod:'\s*\+\s*m\.id/.test(paCode) && /key:\s*'cat:'\s*\+\s*c\.id/.test(paCode),
    'PA ledger modal must build tabs dynamically from customModules and standalone categories');

  const v113Start = v113.indexOf('function detailHtml(pid)');
  const v113End = v113.indexOf('function render() {', v113Start);
  assert(v113Start > 0 && v113End > v113Start, 'v113 legacy partyAccounts fallback must exist');
  const v113Body = v113.slice(v113Start, v113End);
  assert(!/loanFormsOf/.test(v113Body) && !/\blfs\b/.test(v113Body), 'v113 fallback must not mix loanForms into ledger overview');
  return 'mod:* + cat:* ledgers · zero loanForms';
});

check('4. Form section (#viewLoanForm) shows loan application forms & statuses — no ledger archive/report/Excel tools', () => {
  assert(/id="loanFormEditorTitle"[^>]*>લોન અરજી ફોર્મ</.test(html), 'Loan form editor heading must say લોન અરજી ફોર્મ');
  assert(/isAdmin\(\) \? 'લોન અરજી ફોર્મ' : 'મારા લોન ફોર્મ'/.test(html), 'Loan list chrome must name forms, not ledger accounts');

  const standaloneStart = html.indexOf('id="viewAvailableGuarantors"');
  const standaloneEnd = html.indexOf('<!-- GUARANTOR CHANGE FORM', standaloneStart);
  const standaloneView = html.slice(standaloneStart, standaloneEnd);
  assert(standaloneStart > 0 && /id="availGcResults"/.test(standaloneView),
    'Available Guarantors must be a standalone task view in the Form section');
  assert(/id="navAvailableGuarantors"/.test(html) && /case 'availableGuarantors':\s*switchView\('availableGuarantors'\)/.test(html),
    'the Form menu entry must open the standalone Available Guarantors view');

  const renderStart = html.indexOf('LedgerFeatures.loanForms.renderLoanFormsList = function () {');
  const renderEnd = html.indexOf('LedgerFeatures.loanForms.openLoanForm =', renderStart);
  const renderBody = html.slice(renderStart, renderEnd);
  assert(!/\.filter\(f => !isLoanFormCompleted\(f\)\)/.test(renderBody),
    'completed/accepted loan application forms must remain visible in the Form list with their status');
  assert(/aymprPaintLoanInbox/.test(renderBody), 'online Party applications card must stay painted in #loanFormListView');

  const toolsStart = html.indexOf('function buildLoanListTools() {');
  const toolsEnd = html.indexOf('function applyLoanFilter() {', toolsStart);
  const toolsBody = html.slice(toolsStart, toolsEnd);
  assert(!/aymLoanArchiveBtn/.test(toolsBody) && !/aymLoanToolsReport/.test(toolsBody) && !/aymLoanToolsExport/.test(toolsBody),
    'ledger archive, report, and Excel export buttons must not be injected into #loanFormListView');

  assert(/function ensurePartyFormActions\(\)/.test(requests), 'Party online request actions must mount in Form views');
  assert(/\['loanFormListView', 'gcListView'\]\.forEach/.test(requests), 'Party online request bar must target both Form list views');
  return 'forms + statuses only';
});

check('5. Messages section (#viewMessages) is pure Party-Admin chat — no loan notices, no form buttons, no non-chat requests', () => {
  /* The aym128 block moved into modules/aym128.js (monolith extraction
     slice 9): slice the module source so these assertions keep their real
     meaning — an empty html slice would make them pass vacuously. */
  assert(html.includes('<script id="aym128-js" src="./modules/aym128.js">'),
    'aym128 module must stay wired into the page');
  const aym128 = fs.readFileSync('modules/aym128.js', 'utf8');
  assert(!/aymNotice/.test(aym128) || /oldNotice\.remove\(\)/.test(aym128), '#aymNotice loan banner must not be painted in Messages');
  assert(!/pendingLoans\(\)/.test(aym128) && !/scanNewLoans/.test(aym128), 'pending loan forms must not inflate unread message counts or inject synthetic messages');

  const notifyStart = html.indexOf('function notifyApplicant(f, status, note)');
  const notifyEnd = html.indexOf('function setDecision(', notifyStart);
  const notifyBody = html.slice(notifyStart, notifyEnd);
  assert(!/messages\.push/.test(notifyBody), 'loan form decisions must stay in Form status, not push into messages');

  assert(!/function ensurePartyMessageActions/.test(requests) && !/function ensurePartyChatRequest/.test(requests),
    'party-requests.js must not mount request/form buttons inside #viewMessages');

  // Behavioral check on aymMapPartyRequests: chat rows in, formal request rows out
  const pStart = html.indexOf('function aymPartyRequestPartyId(');
  const mEnd = html.indexOf('function aymSchedulePartyReqFeed(', pStart);
  const sandbox = { parties: [{ id: 'p1', name: 'સભ્ય ૧', mobile: '9876543210' }], console };
  vm.createContext(sandbox);
  vm.runInContext(html.slice(pStart, mEnd), sandbox);
  const out = vm.runInContext(`aymMapPartyRequests([
    { id: 'c1', party_ref: 'p1', party_name: 'સભ્ય ૧', subject: '📩 સંદેશ', message: 'સલામ, મારો હપ્તો મળ્યો?', status: 'new', created_at: '2026-12-06T08:00:00Z' },
    { id: 'f1', party_ref: 'p1', party_name: 'સભ્ય ૧', subject: 'સરનામું બદલવા બાબત', message: 'નવું સરનામું...', status: 'new', created_at: '2026-12-06T08:05:00Z' }
  ])`, sandbox);
  assert.strictEqual(out.length, 1, 'only chat rows may enter the conversation feed');
  assert.strictEqual(out[0].__requestId, 'c1');
  assert.strictEqual(out[0].text, 'સલામ, મારો હપ્તો મળ્યો?');
  return 'pure chat verified';
});

check('6. Root and site/ files stay byte-identical and wired into npm test', () => {
  assert.strictEqual(read('index.html').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + read('site/modules/registry.js') + '</script>'), html, 'index.html and site/index.html must match');
  assert.strictEqual(read('party-requests.js'), requests, 'party-requests.js and site/party-requests.js must match');
  assert.strictEqual(read('modules/aym-v113.js'), v113, 'modules/aym-v113.js and site/modules/aym-v113.js must match');
  const pkg = JSON.parse(read('package.json'));
  assert(String(pkg.scripts['test:all'] || pkg.scripts.test || '').includes('section-separation.test.cjs'), 'package.json must run tools/section-separation.test.cjs');
  return 'mirrored & wired';
});

if (failures) {
  console.error('\nFAIL: ' + failures + ' section-separation check(s) failed');
  process.exit(1);
}
console.log('PASS: Ledger, Form, and Messages each hold only their own domain');
