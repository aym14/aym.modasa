#!/usr/bin/env node
/*
 * tools/loan-core.test.cjs — one loan, one vocabulary (v1.2.174).
 *
 * Before this release a single loan answered to three names. The cloud row said
 * pending / reviewing / approved / rejected / withdrawn, the ledger form said
 * draft / pending / accepted / rejected, and the Party's own screen said
 * “મોકલ્યું / જોયું / નિર્ણય”. Nothing was wrong on its own, yet the same loan
 * looked like three different things depending on who opened it — and the
 * booking rule (“may this application become a loan?”) lived in four copies.
 *
 * AYMLoanCore now owns the ladder, the words, the final states, the allowed
 * moves and the one booking door. This file evaluates the shipped core for real
 * and pins the parts that must never drift again.
 *
 * Run: node tools/loan-core.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
const html = read('site/index.html').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + read('site/modules/registry.js') + '</script>');
const pageCss = html + '\n' + fs.readdirSync('site/modules').filter(f => f.endsWith('.css')).map(f => fs.readFileSync('site/modules/' + f, 'utf8')).join('\n');
const requests = read('site/party-requests.js');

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

/* ------------------------------------------------------------------ *
 * Evaluate the shipped core, not a copy of it                         *
 * ------------------------------------------------------------------ */

function loadCore(overrides) {
  const start = html.indexOf('window.AYMLoanCore = (function () {');
  assert(start > 0, 'AYMLoanCore is gone from index.html');
  const end = html.indexOf('})();', start) + 5;
  const source = html.slice(start, end);

  const booked = {};
  const sandbox = {
    console,
    LOAN_PLANS: [{ amount: 5000 }, { amount: 15000 }, { amount: 25000 }],
    loanForms: [],
    moduleRecords: [],
    getRecordOutstanding: (record) => Number(record.amount || 0) - Number(record.paid || 0),
    LedgerFeatures: { loanForms: { isLoanFormCompleted: () => false } }
  };
  sandbox.window = sandbox;
  sandbox.aymLoanPlanIndexForAmount = (amount) => {
    const want = Number(amount || 0);
    return sandbox.LOAN_PLANS.findIndex((plan) => Number(plan.amount) === want);
  };
  sandbox.aymprBookedLoanFor = (id) => booked[id] || null;
  sandbox.__booked = booked;
  Object.assign(sandbox, overrides || {});
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'loan-core.js' });
  return sandbox;
}

const sb = loadCore();
const core = sb.AYMLoanCore;

/* ------------------------------------------------------------------ *
 * Checks                                                              *
 * ------------------------------------------------------------------ */

check('the core ships and says which release it is', () => {
  assert(core, 'window.AYMLoanCore was not created');
  const pkg = JSON.parse(read('package.json'));
  assert(core.version === pkg.version, 'the core says ' + core.version + ' but package.json says ' + pkg.version);
  return core.version;
});

check('one ladder runs from draft to closed', () => {
  assert(Array.isArray(core.STAGES) && core.STAGES.length === 9, 'the ladder changed shape');
  const order = core.STAGES.join(' > ');
  assert(order === 'draft > submitted > seen > approved > booked > repaying > closed > rejected > withdrawn',
    'the ladder is not the one the screens describe: ' + order);
  for (const stage of core.STAGES) {
    assert(core.STAGE_LABEL[stage], 'the stage ' + stage + ' has no Gujarati name');
  }
  return order;
});

check('the cloud row lands on the right rung', () => {
  const truth = {
    pending: 'submitted', reviewing: 'seen', approved: 'approved', rejected: 'rejected', withdrawn: 'withdrawn'
  };
  for (const status of Object.keys(truth)) {
    const got = core.stage({ form_type: 'loan_application', status });
    assert(got === truth[status], 'a ' + status + ' application reads as ' + got + ', not ' + truth[status]);
  }
  assert(core.stage({ form_type: 'loan_application', status: 'approved', applied_at: '2026-12-06T09:00:00Z' }) === 'booked',
    'an approved application that is already in the ledger does not say so');
  return 'five statuses, five rungs';
});

check('the ledger form lands on the right rung', () => {
  assert(core.stage({ status: 'draft' }) === 'draft', 'a draft reads as something else');
  assert(core.stage({ status: 'pending' }) === 'submitted', 'a waiting form reads as something else');
  assert(core.stage({ status: 'rejected' }) === 'rejected', 'a refused form reads as something else');
  assert(core.stage({ status: 'accepted', moduleRecordId: 'r1' }) === 'booked',
    'a fresh accepted loan with no payment reads as ' + core.stage({ status: 'accepted', moduleRecordId: 'r1' }));
  return 'draft · waiting · accepted';
});

check('an accepted loan with payments reads as running, and a paid one as closed', () => {
  const paying = loadCore({
    moduleRecords: [{ id: 'r1', amount: 15000, paid: 3000 }]
  });
  assert(paying.AYMLoanCore.stage({ status: 'accepted', moduleRecordId: 'r1' }) === 'repaying',
    'a loan with a payment behind it does not read as running');
  const done = loadCore({
    moduleRecords: [{ id: 'r2', amount: 15000, paid: 15000 }],
    LedgerFeatures: { loanForms: { isLoanFormCompleted: (form) => form.moduleRecordId === 'r2' } }
  });
  assert(done.AYMLoanCore.stage({ status: 'accepted', moduleRecordId: 'r2' }) === 'closed',
    'a finished loan does not read as closed');
  return 'running · closed';
});

check('a final decision offers no further move', () => {
  assert(core.movesFor('pending').join(',') === 'reviewing,approved,rejected', 'a new application lost a move');
  assert(core.movesFor('reviewing').join(',') === 'pending,approved,rejected', 'a reviewed application lost a move'); // Step 5: matches the server transition guard (reviewing may go back to pending)
  for (const status of ['approved', 'rejected', 'withdrawn']) {
    assert(core.movesFor(status).length === 0, status + ' still offers a move');
    assert(core.isFinal(status), status + ' is not named final');
  }
  assert(!core.isFinal('pending') && !core.isFinal('reviewing'), 'a live application is called final');
  assert(core.FINAL.join(',') === 'approved,rejected,withdrawn', 'the final list changed');
  return 'three final states, no way back';
});

check('one booking door refuses everything it should', () => {
  assert(core.canBook({ form_type: 'guarantor_change', status: 'approved' }).error === 'not_loan',
    'a guarantor change could be posted as a loan');
  assert(core.canBook({ form_type: 'loan_application', status: 'pending' }).error === 'not_approved',
    'an undecided application could be posted');
  assert(core.canBook({ form_type: 'loan_application', status: 'approved', applied_at: 'x' }).error === 'already',
    'the same application could be posted twice');
  sb.__booked['row-9'] = { entryId: 'AYM-0011' };
  const twice = core.canBook({ form_type: 'loan_application', status: 'approved', id: 'row-9' });
  assert(twice.error === 'already' && twice.entryId === 'AYM-0011',
    'a loan already in the ledger could be booked again when the cloud mark is missing');
  const fine = core.canBook({ form_type: 'loan_application', status: 'approved', id: 'row-10' });
  assert(fine.ok === true, 'a ready application was refused');
  return 'four doors closed';
});

check('every refusal is a sentence a Party can read', () => {
  const refusals = [
    core.canBook(null), core.canBook({ form_type: 'guarantor_change' }),
    core.canBook({ form_type: 'loan_application', status: 'pending' }),
    core.canBook({ form_type: 'loan_application', status: 'approved', applied_at: 'x' })
  ];
  for (const refusal of refusals) {
    assert(refusal.message && /[\u0A80-\u0AFF]/.test(refusal.message), 'a refusal speaks code, not Gujarati');
  }
  return refusals.length + ' refusals, all Gujarati';
});

check('the slab lookup has one home', () => {
  assert(core.planIndexForAmount(15000) === 1, 'the core cannot find a slab that exists');
  assert(core.planIndexForAmount(0) === -1 && core.planIndexForAmount(12345) === -1, 'a slab that does not exist was found');
  const copies = (requests.match(/function planIndexForAmount/g) || []).length;
  assert(copies === 1, 'the Party file keeps its own copy of the lookup');
  const at = requests.indexOf('function planIndexForAmount(amount)');
  const body = requests.slice(at, requests.indexOf('\n  }', at));
  assert(/LOAN_CORE\.planIndexForAmount\(amount\)/.test(body), 'the Party lookup still decides on its own');
  return 'core first, one fallback';
});

check('the Party screen no longer keeps its own vocabulary', () => {
  assert(/var statusLabels=\(LOAN_CORE&&LOAN_CORE\.CLOUD_LABEL\)/.test(requests), 'the Party file keeps its own status words');
  assert(/var FORM_FLOW=\(LOAN_CORE&&LOAN_CORE\.MOVES\)/.test(requests), 'the Party file keeps its own move table');
  assert(/LOAN_CORE\.isFinal\(status\)/.test(requests), 'the Party file keeps its own closed list');
  const words = requests.slice(requests.indexOf('var statusLabels='), requests.indexOf('var FORM_FLOW='));
  assert(!/pending:'નવી'/.test(words), 'a second copy of the status words survived');
  return 'words, moves and closed states come from the core';
});

check('loan list hint typography uses a CSS class', () => {
  assert(/<div class="summary-line loan-list-hint" id="loanListHint"><\/div>/.test(pageCss),
    'loan list hint must use its typography class');
  assert(/\.loan-list-hint\s*\{\s*font-size:\s*\.72rem\s*\}/s.test(pageCss),
    'loan list hint font size is missing from CSS');
  return 'loan list hint typography is stylesheet driven';
});

check('the ledger list says who is looking at it', () => {
  assert(/id="loanListTitle"/.test(pageCss), 'the list title has no handle');
  assert(/id="loanListHint"/.test(pageCss), 'the list has no line explaining what it holds');
  assert(/LedgerFeatures\.loanForms\.syncLoanListChrome = function/.test(pageCss), 'the chrome is never re-written');
  assert(/isAdmin\(\) \? 'લોન અરજી ફોર્મ' : 'મારા લોન ફોર્મ'/.test(pageCss), 'the Admin and the Party see distinct form titles');
  const render = html.slice(html.indexOf('LedgerFeatures.loanForms.renderLoanFormsList = function'),
    html.indexOf('LedgerFeatures.loanForms.renderLoanFormsList = function') + 900);
  assert(/syncLoanListChrome\(\)/.test(render), 'the title is set once and then stale');
  return 'લોન અરજી ફોર્મ / મારા લોન ફોર્મ';
});

check('the ladder on the screen matches the ladder in the code', () => {
  const doc = core.ladder({ form_type: 'loan_application', status: 'approved' });
  assert(doc.rungs.length === 6, 'the strip has ' + doc.rungs.length + ' rungs, not six');
  assert(doc.label === 'મંજૂર — લેજરમાં નાખવાની બાકી', 'an approved application names the wrong step: ' + doc.label);
  assert(doc.rungs[2].now === true, 'the approved rung is not the one marked now');
  assert(doc.rungs[0].done && doc.rungs[1].done, 'the rungs already walked are not marked done');
  assert(doc.rungs[3].done === false, 'a rung not reached is marked done');
  const seen = core.ladder({ form_type: 'loan_application', status: 'reviewing' });
  assert(seen.at === 1 && seen.rungs[1].now, 'a form the Admin has read does not stand on “મોકલેલી”');
  const dead = core.ladder({ form_type: 'loan_application', status: 'rejected' });
  assert(dead.dead === 'rejected', 'a refused application does not say it stopped');
  assert(dead.rungs.every((rung) => !rung.now), 'a stopped application still points at a live rung');
  const booked = core.ladder({ form_type: 'loan_application', status: 'approved', applied_at: '2026-12-06T09:00:00Z' });
  assert(booked.at === 3 && booked.rungs[3].now, 'a loan in the ledger does not stand on “લેજરમાં”');
  return doc.rungs.map((rung) => rung.label).join(' › ');
});

check('the strip is painted from that one answer', () => {
  assert(/LedgerFeatures\.loanForms\.renderLoanStageStrip = function/.test(pageCss), 'nothing paints the strip');
  assert(/id="loanStageStrip"/.test(pageCss) && /class="loan-stage-strip is-hidden"/.test(pageCss), 'the editor needs an initially hidden strip target');
  const painter = html.slice(html.indexOf('LedgerFeatures.loanForms.renderLoanStageStrip = function'),
    html.indexOf('LedgerFeatures.loanForms.syncLoanListChrome'));
  assert(/core\.ladder\(form\)|AYMLoanCore.*ladder/.test(painter), 'the strip counts the rungs itself instead of asking the core');
  assert(!/\.style\.display/.test(painter) && /classList\.add\('is-hidden'\)/.test(painter) && /classList\.remove\('is-hidden'\)/.test(painter),
    'the stage strip must show and hide through the is-hidden class');
  assert(/\.is-done/.test(pageCss) && /\.is-now/.test(pageCss) && /\.is-dead/.test(pageCss), 'the three looks are not styled');
  const load = html.slice(html.indexOf('LedgerFeatures.loanForms.loadLoanFormIntoUI = function'),
    html.indexOf('LedgerFeatures.loanForms.setLoanFormReadonly = function'));
  assert(/renderLoanStageStrip\(f\)/.test(load), 'opening a form does not paint the strip');
  return 'one painter, two call sites';
});

check('the list and the card speak the stage, not the storage word', () => {
  const list = html.slice(html.indexOf('LedgerFeatures.loanForms.renderLoanFormsList = function'),
    html.indexOf('LedgerFeatures.loanForms.updateLoanFormBadge = function'));
  assert(/core\.stageLabel\(f\)/.test(list), 'the list still prints Pending / Accepted / Rejected');
  assert(!/>Pending<|>Accepted<|>Rejected</.test(list), 'an English storage word survived in the list');
  assert(/badge\(f\)/.test(list), 'the badge is built from the status string, not the loan');
  assert(list.includes('loan-list-action-spaced') && !/loan-list-action-spaced[^<]*style=/.test(list),
    'loan list edit/delete buttons must use the spacing class, not inline styling');
  assert(list.includes('loan-list-actions-cell') && !list.includes('<td style="text-align:right;white-space:nowrap;">'),
    'loan list action cell alignment must use its stylesheet class');
  assert(/\.loan-list-action-spaced\s*\{\s*margin-left:\s*3px/s.test(pageCss) &&
    /\.loan-list-actions-cell\s*\{\s*text-align:\s*right;\s*white-space:\s*nowrap/s.test(pageCss),
    'loan list action stylesheet rules are missing');
  const loanSummary = list.slice(list.indexOf('sum.innerHTML ='), list.indexOf('if (!list.length)'));
  assert(loanSummary.includes('loan-summary-pending') && loanSummary.includes('loan-forms-summary-separator') && !loanSummary.includes('style='),
    'loan form summary visuals must use stylesheet classes, not inline styles');
  assert(/\.summary-item\.loan-summary-pending\s*\{[^}]*background:\s*#FFF3E0/s.test(pageCss) &&
    /\.loan-forms-summary-separator\s*\{[^}]*color:\s*var\(--gray-400\)/s.test(pageCss),
    'loan form summary stylesheet rules are missing');
  const draftBadge = list.slice(list.indexOf("if (step === 'draft')"), list.indexOf('loan-status-badge pending'));
  assert(draftBadge.includes('loan-status-badge draft') && !draftBadge.includes('style='),
    'draft status badge must use its draft stylesheet class rather than an inline style');
  assert(/\.loan-status-badge\.draft\s*\{[^}]*background:\s*var\(--gray-200\)/s.test(pageCss),
    'draft status badge stylesheet rule is missing');
  const pendingBadge = html.slice(html.indexOf('LedgerFeatures.loanForms.updateLoanFormBadge = function'),
    html.indexOf('LedgerFeatures.loanForms.renderSettingsLoan = function'));
  assert(/badge\.className = 'loan-pending-badge'/.test(pendingBadge) && !/badge\.style\./.test(pendingBadge),
    'the pending count badge must use its stylesheet class, not inline styles');
  assert(/\.loan-pending-badge\s*\{[^}]*background:\s*var\(--expense\)/s.test(pageCss),
    'the loan pending badge stylesheet rule is missing');
  const modal = html.slice(html.indexOf('id="loanAcceptModal"'), html.indexOf('id="loanAcceptModal"') + 1600);
  assert(/બીજું પગલું/.test(modal), 'the second approval does not say it is the second step');
  assert(/<div class="modal-overlay is-hidden" id="loanAcceptModal"/.test(pageCss), 'loan acceptance modal must start hidden by class');
  const acceptFlow = html.slice(html.indexOf('LedgerFeatures.loanForms.acceptLoanForm = function'),
    html.indexOf('LedgerFeatures.loanForms.recalcLoanAcceptDates = function'));
  assert(/classList\.remove\('is-hidden'\)/.test(acceptFlow) && /classList\.add\('is-hidden'\)/.test(acceptFlow) && !/\.style\.display/.test(acceptFlow),
    'loan acceptance modal visibility must use its hidden class');
  const acceptInfoMarkup = acceptFlow.slice(acceptFlow.indexOf('info.innerHTML ='), acceptFlow.indexOf('\n  }', acceptFlow.indexOf('info.innerHTML =')));
  assert(acceptInfoMarkup.includes('loan-accept-info__borrower') && acceptInfoMarkup.includes('loan-accept-info__details') &&
    acceptInfoMarkup.includes('loan-accept-info__amount') && !acceptInfoMarkup.includes('style='),
    'acceptance detail panel styling must use CSS classes');
  for (const selector of ['.loan-accept-info__borrower', '.loan-accept-info__details', '.loan-accept-info__amount']) {
    assert(pageCss.includes(selector), 'acceptance detail stylesheet class missing: ' + selector);
  }
  const acceptSchedule = html.slice(html.indexOf('LedgerFeatures.loanForms.recalcLoanAcceptDates = function'),
    html.indexOf('LedgerFeatures.loanForms.bookLoanForm = function'));
  assert(acceptSchedule.includes('loan-accept-schedule-title') && acceptSchedule.includes('loan-accept-schedule-penalty') &&
    !/prev\.innerHTML = [^\n]*style=/.test(acceptSchedule), 'acceptance schedule preview must use CSS classes, not inline styling');
  assert(pageCss.includes('.loan-accept-schedule-title') && pageCss.includes('.loan-accept-schedule-penalty'),
    'acceptance schedule preview stylesheet classes are missing');
  assert(/#loanAcceptModal:not\(\.is-hidden\)/.test(pageCss), 'the acceptance modal open-state z-index selector must use its class');
  const acceptDialogMarkup = html.slice(html.indexOf('<div class="modal-overlay is-hidden" id="loanAcceptModal"'),
    html.indexOf('<div class="modal-overlay is-hidden" id="joinQrModal"'));
  assert(acceptDialogMarkup.length > 0 && !acceptDialogMarkup.includes('style='),
    'loan acceptance dialog markup must be fully class-styled');
  for (const selector of ['.loan-accept-dialog', '.loan-accept-explainer', '.loan-accept-info-panel', '.loan-accept-schedule-preview', '.loan-accept-terms-note', '.loan-accept-actions', '.loan-accept-cancel']) {
    assert(pageCss.includes(selector), 'loan acceptance dialog stylesheet selector missing: ' + selector);
  }
  return 'મંજૂર · લેજરમાં નાખેલી · હપ્તા ચાલુ';
});

check('readonly loan banner colors use semantic CSS classes', () => {
  const banner = html.slice(html.indexOf('LedgerFeatures.loanForms.refreshLoanFormReadonlyBanner = function'),
    html.indexOf('LedgerFeatures.loanForms.backToLoanFormList = function'));
  assert(banner.includes('loan-readonly-reason') && banner.includes('loan-readonly-record') && !banner.includes('style="color:'),
    'readonly loan reason/record markers must not carry inline colors');
  assert(/\.loan-readonly-reason\s*\{\s*color:\s*var\(--expense\)/s.test(pageCss) &&
    /\.loan-readonly-record\s*\{\s*color:\s*var\(--income\)/s.test(pageCss),
    'readonly banner color classes are missing');
  return 'reason and booked-record colors are stylesheet driven';
});

check('loan editor view visibility uses the shared hidden class', () => {
  assert(/<div id="loanFormEditorView" class="is-hidden">/.test(pageCss),
    'loan editor must start hidden by the shared class');
  assert(!/getElementById\('loanFormEditorView'\)\.style\.display/.test(pageCss),
    'loan editor visibility must not use inline display styles');
  assert(html.includes("getElementById('loanFormEditorView').classList.remove('is-hidden')") &&
    html.includes("getElementById('loanFormEditorView').classList.add('is-hidden')"),
    'loan editor visibility class transitions are incomplete');
  return 'loan editor visibility uses the shared class';
});

check('loan reject button visibility uses the shared hidden class', () => {
  const button = html.match(/<button type="button" class="btn btn-danger is-hidden" id="btnLoanReject"[^>]*>/);
  assert(button && !button[0].includes('style='), 'loan reject button must start hidden by class');
  assert(!/getElementById\('btnLoanReject'\)\.style\.display/.test(pageCss),
    'loan reject button visibility must not use inline display styles');
  assert(html.includes("getElementById('btnLoanReject').classList.add('is-hidden')") &&
    html.includes("getElementById('btnLoanReject').classList.remove('is-hidden')") &&
    html.includes("getElementById('btnLoanReject').classList.toggle('is-hidden', !(isReviewer && f.status === 'pending'))"),
    'loan reject button visibility class transitions are incomplete');
  return 'loan reject visibility uses the shared class';
});

check('loan accept button visibility uses the shared hidden class', () => {
  const button = html.match(/<button type="button" class="btn btn-accent is-hidden" id="btnLoanAccept"[^>]*>/);
  assert(button && !button[0].includes('style='), 'loan accept button must start hidden by class');
  assert(!/getElementById\('btnLoanAccept'\)\.style\.display/.test(pageCss),
    'loan accept button visibility must not use inline display styles');
  assert(html.includes("getElementById('btnLoanAccept').classList.add('is-hidden')") &&
    html.includes("getElementById('btnLoanAccept').classList.remove('is-hidden')") &&
    html.includes("getElementById('btnLoanAccept').classList.toggle('is-hidden', !(isReviewer && f.status === 'pending'))"),
    'loan accept button visibility class transitions are incomplete');
  return 'loan accept visibility uses the shared class';
});

check('loan delete button visibility uses the shared hidden class', () => {
  const button = html.match(/<button type="button" class="btn btn-danger is-hidden" id="btnLoanDelete"[^>]*>/);
  assert(button && !button[0].includes('style='), 'loan delete button must start hidden by class');
  assert(!/getElementById\('btnLoanDelete'\)\.style\.display/.test(pageCss),
    'loan delete button visibility must not use inline display styles');
  assert(html.includes("getElementById('btnLoanDelete').classList.add('is-hidden')") &&
    html.includes("getElementById('btnLoanDelete').classList.remove('is-hidden')") &&
    html.includes("getElementById('btnLoanDelete').classList.toggle('is-hidden', !(isAdmin() && editable))"),
    'loan delete button visibility class transitions are incomplete');
  return 'loan delete visibility uses the shared class';
});

check('loan editor cancel button styling uses a CSS class', () => {
  assert(/<button type="button" class="btn btn-ghost loan-editor-cancel"[^>]*data-aym-click="9fec85b4">/.test(pageCss),
    'loan editor cancel button class is missing');
  assert(/\.loan-editor-actions \.loan-editor-cancel\s*\{\s*color:\s*var\(--gray-600\);\s*border-color:\s*var\(--gray-300\)\s*\}/s.test(pageCss),
    'loan editor cancel button styling is missing from CSS');
  return 'loan editor cancel button uses stylesheet colors';
});

check('loan editor action row uses a CSS class', () => {
  assert(/<div class="loan-editor-actions">/.test(pageCss), 'loan editor action row class is missing');
  assert(/\.loan-editor-actions\s*\{[^}]*display:\s*flex;[^}]*gap:\s*8px;[^}]*flex-wrap:\s*wrap;[^}]*justify-content:\s*flex-end/s.test(pageCss),
    'loan editor action row layout rule is missing from CSS');
  return 'loan editor action row layout is stylesheet driven';
});

check('loan final signature grid uses a CSS class', () => {
  assert(/<div class="loan-signatures loan-signatures-two-column">[\s\S]*?પ્રમુખ સાહેબની સહી/.test(pageCss),
    'loan final signature grid class is missing');
  assert(/\.loan-signatures\.loan-signatures-two-column\s*\{\s*grid-template-columns:\s*1fr 1fr\s*\}/s.test(pageCss),
    'loan final signature two-column rule is missing');
  return 'loan final signature layout is stylesheet driven';
});

check('loan mobile plan picker uses the shared hidden class', () => {
  assert(/<div class="form-group loan-plans-mobile-picker is-hidden">/.test(pageCss),
    'mobile plan picker must use the shared hidden class');
  assert(/html body #loanFormPaper \.loan-plans-mobile-picker\{display:block!important/.test(pageCss),
    'print layout must still reveal the mobile plan picker');
  return 'loan mobile plan picker hides by class and remains available in print';
});

check('loan applicant reason span uses a CSS class', () => {
  assert(/<div class="form-group loan-applicant-reason-field">[\s\S]*?<textarea id="lfReason"/.test(pageCss),
    'loan applicant reason field class is missing');
  assert(/\.loan-applicant-reason-field\s*\{\s*grid-column:\s*1\/-1\s*\}/s.test(pageCss),
    'loan applicant reason grid span is missing from CSS');
  return 'loan applicant reason column span is stylesheet driven';
});

check('loan applicant address span uses a CSS class', () => {
  const addressField = html.match(/<div class="form-group loan-applicant-address-field">[\s\S]*?<textarea id="lfAddress"/);
  assert(addressField, 'loan applicant address field class is missing');
  assert(/\.loan-applicant-address-field\s*\{\s*grid-column:\s*1\/3\s*\}/s.test(pageCss),
    'loan applicant address grid span is missing from CSS');
  return 'loan applicant address column span is stylesheet driven';
});

check('loan photo file input uses the shared hidden class', () => {
  assert(/<input type="file" id="lfPhotoInput" class="is-hidden" accept="image\/\*">/.test(pageCss),
    'loan photo file input must use the shared hidden class');
  assert(/\.is-hidden\s*\{\s*display:\s*none!important\s*\}/s.test(pageCss),
    'shared hidden utility must keep the photo file input hidden');
  return 'loan photo file input is hidden with the shared class';
});

check('loan file-fee readonly background uses a CSS class', () => {
  const field = html.match(/<input type="number" id="lfFileFee"[^>]*>/);
  assert(field && field[0].includes('class="loan-form-readonly-input"') && !field[0].includes('style='),
    'loan file-fee input must use the readonly field class');
  assert(/\.loan-form-readonly-input\[readonly\]\s*\{\s*background-color:\s*#F0EFEA\s*\}/s.test(pageCss),
    'loan readonly field background rule is missing');
  return 'loan file-fee readonly background is stylesheet driven';
});

check('selected loan plan summary styling uses CSS classes', () => {
  const select = html.slice(html.indexOf('LedgerFeatures.loanForms.selectLoanPlan = function'),
    html.indexOf('LedgerFeatures.loanForms.updateLoanDeclaration = function'));
  const load = html.slice(html.indexOf('LedgerFeatures.loanForms.loadLoanFormIntoUI = function'),
    html.indexOf('LedgerFeatures.loanForms.setLoanFormReadonly = function'));
  const assignments = [...select, ...load].join('').match(/sumEl\.innerHTML = `[^\n]+/g) || [];
  assert(assignments.length === 2, 'expected both selected-plan summary renderers, found ' + assignments.length);
  for (const markup of assignments) {
    assert(markup.includes('loan-selected-plan-icon') && markup.includes('loan-selected-plan-amount') &&
      markup.includes('loan-selected-plan-fee') && !markup.includes('style='),
      'selected-plan summary renderer still uses inline styles');
  }
  for (const selector of ['.loan-selected-plan-icon', '.loan-selected-plan-amount', '.loan-selected-plan-fee']) {
    assert(pageCss.includes(selector), 'selected-plan summary stylesheet class missing: ' + selector);
  }
  return 'selected plan colors come from CSS classes';
});

check('empty loan terms placeholder uses stylesheet class', () => {
  const terms = html.slice(html.indexOf('LedgerFeatures.loanForms.renderLoanTermsList = function'),
    html.indexOf('LedgerFeatures.loanForms.toggleLoanTerms = function'));
  assert(terms.includes('class="loan-terms-empty"') && !terms.includes('style='),
    'empty loan terms placeholder must not carry inline styles');
  assert(/\.loan-terms-empty\s*\{[^}]*font-style:\s*italic/s.test(pageCss), 'empty loan terms class rule is missing');
  return 'empty terms message styling is class-based';
});

check('loan photo box dimensions are defined in CSS', () => {
  assert(/<div class="loan-photo-box" id="lfPhotoBox"[^>]*>/.test(pageCss), 'loan photo box markup missing');
  const photoMarkup = html.match(/<div class="loan-photo-box" id="lfPhotoBox"[^>]*>/)[0];
  assert(!photoMarkup.includes('style='), 'loan photo box dimensions must not be inline');
  assert(/\.loan-photo-box\s*\{[^}]*width:\s*150px;[^}]*min-height:\s*170px/s.test(pageCss),
    'loan photo box default dimensions are missing from CSS');
  const placeholderStart = html.indexOf('else box.innerHTML =');
  const placeholderEnd = html.indexOf(';', placeholderStart);
  const placeholder = html.slice(placeholderStart, placeholderEnd);
  assert(placeholder.includes('loan-photo-placeholder-icon') && !placeholder.includes('style='),
    'loan photo placeholder icon must use a CSS class, not inline styling');
  assert(/\.loan-photo-placeholder-icon\s*\{\s*font-size:\s*1\.6rem/s.test(pageCss),
    'loan photo placeholder icon size is missing from CSS');
  const photoBoxStart = html.indexOf('<div class="loan-photo-box" id="lfPhotoBox"');
  const photoBoxEnd = html.indexOf('</div>', photoBoxStart);
  const photoBoxMarkup = html.slice(photoBoxStart, photoBoxEnd);
  assert(photoBoxMarkup.includes('loan-photo-placeholder-icon') && !photoBoxMarkup.includes('style='),
    'initial loan photo placeholder must use class styling');
  const photoColumn = html.match(/<div class="loan-applicant-photo-column"[^>]*>/);
  assert(photoColumn, 'loan applicant photo column class is missing');
  assert(/\.loan-applicant-photo-column\s*\{[^}]*grid-row:\s*1\/6;[^}]*grid-column:\s*3;[^}]*display:\s*flex;[^}]*align-items:\s*center/s.test(pageCss),
    'loan applicant photo column layout is missing from CSS');
  assert(!photoColumn[0].includes('style='), 'loan applicant photo column must not use inline styling');
  assert(/\.lf-applicant-grid\s*>\s*\.loan-applicant-photo-column\s*\{[^}]*grid-row:\s*auto!important/s.test(pageCss),
    'mobile photo column layout must target its semantic class');
  assert(/<label class="loan-photo-column-label">પાસપોર્ટ સાઇઝ ફોટો<\/label>/.test(pageCss),
    'loan photo label class is missing');
  assert(/\.loan-photo-column-label\s*\{[^}]*font-size:\s*\.6rem;[^}]*text-transform:\s*uppercase;[^}]*text-align:\s*center/s.test(pageCss),
    'loan photo label styling is missing from CSS');
  const photoSignature = html.match(/<div class="loan-sign-below-photo loan-form-signature-width"[^>]*>/);
  assert(photoSignature && !photoSignature[0].includes('style='), 'photo signature width must use its CSS class');
  assert(/\.loan-form-signature-width\s*\{\s*width:\s*150px\s*\}/s.test(pageCss),
    'photo signature width class is missing from CSS');
  return 'photo box and placeholder dimensions come from CSS';
});

check('loan special-note icon uses stylesheet styling', () => {
  const start = html.indexOf('<strong id="lfSpecialNote">');
  const end = html.indexOf('</strong>', start);
  const note = html.slice(start, end);
  assert(start >= 0 && end > start && note.includes('fas fa-exclamation-circle') && !note.includes('style='),
    'special-note icon must not carry inline styles');
  assert(/\.loan-note-special i\s*\{[^}]*color:\s*#B13E3E;[^}]*margin-right:\s*6px/s.test(pageCss),
    'special-note icon color and spacing are missing from CSS');
  return 'special-note icon styling is in CSS';
});

check('every loan function says which layer it belongs to', () => {
  const names = [...html.matchAll(/LedgerFeatures\.loanForms\.([a-zA-Z0-9_]+) = (?:async )?function/g)].map((m) => m[1]);
  assert(names.length >= 50, 'the inventory shrank to ' + names.length + ' — update this guard on purpose');
  const missing = core.unclassified(names);
  assert(missing.length === 0, 'no layer named for: ' + missing.join(', '));
  for (const layer of ['rules', 'store', 'ui']) {
    assert(core.LAYERS[layer].length > 0, 'the ' + layer + ' layer is empty');
    for (const name of core.LAYERS[layer]) {
      assert(names.indexOf(name) >= 0, 'the ' + layer + ' layer names a function that is gone: ' + name);
      assert(core.layerOf(name) === layer, name + ' answers to two layers');
    }
  }
  return names.length + ' functions, three layers';
});

check('the audit answers what the app believes', () => {
  const audit = core.audit();
  assert(audit.cloudStatuses.length === 5, 'the cloud vocabulary changed shape');
  assert(audit.ledgerStatuses.length === 4, 'the ledger vocabulary changed shape');
  assert(audit.finalStatuses.length === 3, 'the final vocabulary changed shape');
  assert(audit.plans === 3 && audit.forms === 0, 'the audit does not count what it was given');
  return JSON.stringify(audit.cloudStatuses);
});

check('loan file charge stays strictly manual (no auto income entries)', () => {
  assert(!/loan_file_charge/.test(pageCss), 'auto loan_file_charge entry code crept back into index.html');
  assert(!/loan_file_charge/.test(requests), 'auto loan_file_charge entry code crept back into party-requests.js');
  assert(!/id="lsFileChargeCat"/.test(pageCss), 'removed auto file-charge category select returned');
  /* lsFileChargeManualNote is generated by the loan fixpack block, now
     modules/aym-loan-fixpack.js (monolith extraction slice 16). */
  const loanFixMod = read('site/modules/aym-loan-fixpack.js');
  assert(/id="lsFileChargeManualNote"/.test(html + loanFixMod), 'manual file-charge settings note missing');
  const store = read('site/modules/loan/store.js');
  assert(/r\.fileChargeEntryId && add\('entry', r\.fileChargeEntryId\)/.test(store),
    'legacy fileChargeEntryId delete cleanup must remain intact for old records');

  const fnStart = html.indexOf('window.aymSyncLoanFileChargeEntry = function');
  assert(fnStart > 0, 'window.aymSyncLoanFileChargeEntry compatibility no-op missing');
  const fnEnd = html.indexOf('};', fnStart) + 2;
  const fnSrc = html.slice(fnStart, fnEnd);
  const existingEntries = [{ id: 'legacy-1', type: 'income', amount: 500 }];
  const rec = { id: 'loan-1', fileCharge: 1000, fileChargeEntryId: 'legacy-1' };
  const box = { window: {}, entries: existingEntries };
  vm.runInNewContext(fnSrc, box);
  const out = box.window.aymSyncLoanFileChargeEntry(rec, 1000, { date: '2026-12-07' });
  assert(out === null, 'aymSyncLoanFileChargeEntry must return null');
  assert(existingEntries.length === 1 && existingEntries[0].id === 'legacy-1', 'legacy entries must not be touched');
  assert(rec.fileChargeEntryId === 'legacy-1', 'legacy fileChargeEntryId must not be cleared');

  const i18n = read('modules/aym-v113.js');
  for (const key of [
    'ફાઇલ ચાર્જ એન્ટ્રી',
    'મેન્યુઅલ (ઓટો એન્ટ્રી બંધ)',
    '— ફાઇલ ચાર્જની આવક તમારી ફાઇલ ચાર્જ આવક કેટેગરીમાં અલગથી નોંધો.'
  ]) {
    const first = i18n.indexOf('"' + key + '"');
    const second = first >= 0 ? i18n.indexOf('"' + key + '"', first + 1) : -1;
    assert(first >= 0 && second > first, 'missing EN/HI translation in aym-v113.js for: ' + key);
  }
  return '0 auto writers, safe no-op, settings note + EN/HI ok';
});

check('loan penalty reads live dueDay and live penaltyPercent (incl. 0%)', () => {
  assert(!/date\.getDate\(\)\s*<=\s*10\b/.test(pageCss), 'hardcoded dueDay <= 10 returned in index.html');
  const staleRefs = html.split('\n').filter((l) => l.includes('LOAN_PENALTY_PERCENT'));
  assert(staleRefs.length === 1 && /const LOAN_PENALTY_PERCENT = loanPenaltyPct\(\);/.test(staleRefs[0]),
    'stale LOAN_PENALTY_PERCENT references found: ' + staleRefs.length);
  assert(!/loanPenaltyPct\(editingLoanForm\)\s*\|\|\s*20/.test(pageCss), 'recalcLoanAcceptDates || 20 returned');

  // Evaluate live loanPenaltyPct()
  const pStart = html.indexOf('function loanPenaltyPct(rec)');
  assert(pStart > 0, 'loanPenaltyPct is missing');
  const pEnd = html.indexOf('\n}', pStart) + 2;
  const pBox = { LOAN_CFG: { penaltyPercent: 20 } };
  vm.runInNewContext(html.slice(pStart, pEnd), pBox);
  assert(pBox.loanPenaltyPct() === 20 && pBox.loanPenaltyPct(null) === 20, 'null/empty rec must use live config');
  assert(pBox.loanPenaltyPct({ penaltyPercent: null }) === 20 && pBox.loanPenaltyPct({ penaltyPercent: '' }) === 20, 'null/blank field must fall back');
  assert(pBox.loanPenaltyPct({ penaltyPercent: 0 }) === 0, 'explicit 0% per-loan rate must be preserved');
  pBox.LOAN_CFG.penaltyPercent = 0;
  assert(pBox.loanPenaltyPct() === 0 && pBox.loanPenaltyPct(null) === 0, 'live 0% config must not revert to 20%');
  assert(pBox.loanPenaltyPct({ penaltyPercent: 12.5 }) === 12.5, 'existing loan rate must not be clobbered');
  pBox.LOAN_CFG.penaltyPercent = 8;
  assert(pBox.loanPenaltyPct() === 8, 'live config change must apply without reload');

  // Evaluate live dueDay inside calcRecordPenalty()
  const eStart = html.indexOf('LedgerFeatures.loanEngine = Object.create(null);');
  const eEnd = html.indexOf('LedgerFeatures.loanEngine.findInstallmentPenaltyRow', eStart);
  assert(eStart > 0 && eEnd > eStart, 'loanEngine slice missing');
  const eSrc = html.slice(eStart, eEnd) + '\nObject.assign(globalThis, LedgerFeatures.loanEngine);\n';
  const runCalc = (cfg) => {
    const eBox = {
      window: { AYMLoanEngineV2: require(path.join(ROOT, 'modules', 'aym-loan-engine-v2.js')) },
      LedgerFeatures: {},
      LOAN_CFG: cfg,
      dateKey: (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      todayStr: () => '2026-03-20',
      loanPenaltyPct: (r) => {
        pBox.LOAN_CFG = cfg;
        return pBox.loanPenaltyPct(r);
      }
    };
    vm.runInNewContext(eSrc, eBox);
    return eBox.LedgerFeatures.loanEngine.calcRecordPenalty({
      loanDate: '2026-01-05', amount: 3000, installmentAmount: 1000, totalInstallments: 3, penaltyPercent: 20,
      payments: [{ date: '2026-03-13', amount: 1000 }]
    }, '2026-03-20');
  };
  const r15 = runCalc({ cutoffDay: 15, dueDay: 15, assessDay: 16, graceDays: 0, penaltyCapMonths: 0, penaltyPercent: 20 });
  const r10 = runCalc({ cutoffDay: 15, dueDay: 10, assessDay: 11, graceDays: 0, penaltyCapMonths: 0, penaltyPercent: 20 });
  assert(r15.schedule[1].wasMissed === false && r15.total === 200, 'dueDay=15 should count 13th payment for current month');
  assert(r10.schedule[1].wasMissed === true && r10.total === 400, 'default dueDay=10 math must stay unchanged');
  return 'live dueDay (15→₹200, 10→₹400) + live loanPenaltyPct (0%/null/custom) ok';
});

check('both copies of each file are one file', () => {
  for (const name of ['index.html', 'party-requests.js', 'modules/aym-v113.js']) {
    const root = read(name);
    const site = read('site/' + name);
    assert(root === site, name + ' differs between the root and site/');
  }
  return 'root = site';
});

check('npm test runs this file', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(/loan-core\.test\.cjs/.test(pkg.scripts['test:all'] || pkg.scripts.test), 'the new guard is not wired into npm test');
  return 'wired in';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' check(s) failed');
  process.exit(1);
}
console.log('\nPASS: one loan speaks with one voice — one ladder, one vocabulary, one booking door');
