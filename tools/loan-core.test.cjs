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
const html = read('site/index.html');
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
  assert(core.version === '1.2.176', 'the core does not name its release: ' + core.version);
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
  assert(core.movesFor('reviewing').join(',') === 'approved,rejected', 'a reviewed application lost a move');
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

check('the ledger list says who is looking at it', () => {
  assert(/id="loanListTitle"/.test(html), 'the list title has no handle');
  assert(/id="loanListHint"/.test(html), 'the list has no line explaining what it holds');
  assert(/LedgerFeatures\.loanForms\.syncLoanListChrome = function/.test(html), 'the chrome is never re-written');
  assert(/isAdmin\(\) \? 'લોન અરજી ફોર્મ' : 'મારા લોન ફોર્મ'/.test(html), 'the Admin and the Party see distinct form titles');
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
  assert(/LedgerFeatures\.loanForms\.renderLoanStageStrip = function/.test(html), 'nothing paints the strip');
  assert(/id="loanStageStrip"/.test(html) && /class="loan-stage-strip"/.test(html), 'the editor has no place for it');
  const painter = html.slice(html.indexOf('LedgerFeatures.loanForms.renderLoanStageStrip = function'),
    html.indexOf('LedgerFeatures.loanForms.syncLoanListChrome'));
  assert(/core\.ladder\(form\)|AYMLoanCore.*ladder/.test(painter), 'the strip counts the rungs itself instead of asking the core');
  assert(/\.is-done/.test(html) && /\.is-now/.test(html) && /\.is-dead/.test(html), 'the three looks are not styled');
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
  const modal = html.slice(html.indexOf('id="loanAcceptModal"'), html.indexOf('id="loanAcceptModal"') + 1600);
  assert(/બીજું પગલું/.test(modal), 'the second approval does not say it is the second step');
  return 'મંજૂર · લેજરમાં નાખેલી · હપ્તા ચાલુ';
});

check('every loan function says which layer it belongs to', () => {
  const names = [...html.matchAll(/LedgerFeatures\.loanForms\.([a-zA-Z0-9_]+) = function/g)].map((m) => m[1]);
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
  assert(!/loan_file_charge/.test(html), 'auto loan_file_charge entry code crept back into index.html');
  assert(!/loan_file_charge/.test(requests), 'auto loan_file_charge entry code crept back into party-requests.js');
  assert(!/id="lsFileChargeCat"/.test(html), 'removed auto file-charge category select returned');
  assert(/id="lsFileChargeManualNote"/.test(html), 'manual file-charge settings note missing');
  assert(/if \(rec\.fileChargeEntryId\) idsToDelete\.add\(rec\.fileChargeEntryId\)/.test(html),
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
  assert(!/date\.getDate\(\)\s*<=\s*10\b/.test(html), 'hardcoded dueDay <= 10 returned in index.html');
  const staleRefs = html.split('\n').filter((l) => l.includes('LOAN_PENALTY_PERCENT'));
  assert(staleRefs.length === 1 && /const LOAN_PENALTY_PERCENT = loanPenaltyPct\(\);/.test(staleRefs[0]),
    'stale LOAN_PENALTY_PERCENT references found: ' + staleRefs.length);
  assert(!/loanPenaltyPct\(editingLoanForm\)\s*\|\|\s*20/.test(html), 'recalcLoanAcceptDates || 20 returned');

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
  assert(/loan-core\.test\.cjs/.test(pkg.scripts.test), 'the new guard is not wired into npm test');
  return 'wired in';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' check(s) failed');
  process.exit(1);
}
console.log('\nPASS: one loan speaks with one voice — one ladder, one vocabulary, one booking door');
