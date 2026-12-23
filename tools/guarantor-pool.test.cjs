#!/usr/bin/env node
/**
 * Guarantor pool contract test.
 *
 * `getGuarantorPool()` decides which names a loan application or a
 * guarantor-change request may offer, on both the Admin device (the whole
 * ledger) and a read-only Cloud Party device (their own record plus the
 * Admin's privacy-safe `guarantorDirectory`). It is the single place those two
 * sources meet, so three rules are pinned here:
 *
 *   1. Names are never filtered by script or by spaces: a Gujarati/Urdu name
 *      and a two-word name are ordinary parties. Only placeholders are dropped.
 *   2. Directory rows merge into the local row of the same person (whitespace
 *      insensitive), the local evaluation wins, and Admin-context-only reasons
 *      ("already selected in the open form") may be relaxed — never a real
 *      blocker such as an active loan or the borrower themself.
 *   3. `guarantorDatalistRows()` hands exactly the eligible, not-yet-picked
 *      names to the form inputs.
 *
 * The functions are read verbatim out of site/index.html so a refactor that
 * renames or removes one of these behaviours fails loudly.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(__dirname, '..', 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
const cut = (from, to, label) => {
  const start = html.indexOf(from);
  const end = html.indexOf(to, start + from.length);
  if (start < 0 || end < 0) throw new Error(`${label} must stay extractable from site/index.html`);
  return html.slice(start, end);
};

const nameRules = cut(
  'LedgerFeatures.settings.isValidPartyName = /* ===== નામ ફિલ્ટર ===== */',
  'LedgerFeatures.settings.getFilteredParties = function ()',
  'the party name validator'
);
const datalistSource = cut(
  'LedgerFeatures.guarantors.guarantorDatalistRows = function (opts) {',
  'LedgerFeatures.guarantors.updateLoanFormGuarantorDatalist = function () {',
  'the guarantor datalist bridge'
);
const pool = cut(
  'LedgerFeatures.guarantors.guarantorNameKey = function (v) {',
  'LedgerFeatures.guarantors.renderAvailableGuarantorsView = function () {',
  'the guarantor pool'
);

/* `isPartyAvailableAsGuarantor` is deliberately stubbed: its own rules (who has
   an active loan, which form is open) are audited by tools/healthcheck.cjs and
   the ledger tests. This file only judges how the pool merges and relays them. */
const availability = {
  ansari: { available: true, partial: false, reason: '✅ Can be a guarantor', guaranteeCount: 0 },
  patel: { available: false, partial: false, reason: '❌ Has an active loan', guaranteeCount: 1 },
  shah: { available: false, partial: false, reason: '⚙️ Already selected as guarantor', guaranteeCount: 0 },
  borrower: { available: false, partial: false, reason: '🏦 Loan borrower (self)', guaranteeCount: 0 },
  placeholder: { available: true, partial: false, reason: '✅ Can be a guarantor', guaranteeCount: 0 }
};

const local = [
  { id: 'ansari', name: 'મોહમ્મદ અંસારી', mobile: '+919876543210' },
  { id: 'patel', name: 'Ramesh Patel', mobile: '+919876543211' },
  { id: 'shah', name: 'Suresh  Shah', mobile: '' },
  { id: 'borrower', name: 'Iqbal Shaikh', mobile: '' },
  { id: 'placeholder', name: '---', mobile: '' },
  { id: 'digits', name: '12345', mobile: '' },
  { id: 'ellipsised', name: 'Some Name...', mobile: '' },
  { name: 'row without an id' }
];

const directory = {
  /* The Admin publishes availability for people this device has never seen,
     plus a second opinion about the ones it knows. */
  'ramesh patel': { id: 'patel', name: 'Ramesh Patel', hasActiveLoan: true, guaranteeCount: 1, available: false, partial: false },
  'suresh shah': { id: 'shah', name: 'Suresh Shah', hasActiveLoan: false, guaranteeCount: 2, available: true, partial: true },
  'iqbal shaikh': { id: 'borrower', name: 'Iqbal Shaikh', hasActiveLoan: false, guaranteeCount: 0, available: true, partial: false },
  'โมहممद ansari': { id: 'ansari', name: 'મોહમ્મદ અંસારી', hasActiveLoan: false, guaranteeCount: 3, available: true, partial: false }
};

const store = {
  parties: local,
  entries: [],
  loanForms: [],
  guarantorChangeForms: [],
  moduleRecords: [],
  customModules: [],
  categories: []
};

const sandbox = {
  parties: store.parties,
  entries: store.entries,
  loanForms: store.loanForms,
  guarantorChangeForms: store.guarantorChangeForms,
  moduleRecords: store.moduleRecords,
  customModules: store.customModules,
  categories: store.categories,
  window: { aymGuarantorDirectory: directory },
  document: { getElementById: () => null },
  isParty: () => true,
  isAdmin: () => true,
  getCurrentPartyId: () => 'ansari',
  getParty: id => store.parties.find(p => p.id === id) || null,
  getFilteredParties: () => store.parties.filter(p => sandbox.isValidPartyForList(p)),
  /* The pool calls the global adapter, which forwards here; naming it __avail
     keeps the adapter and the stub from calling each other. */
  __avail: id => availability[id] || { available: false, partial: false, reason: 'unknown', guaranteeCount: 0 },
  Number, String, Array, Object, JSON, Math, Date, RegExp, Boolean, Error, Map, Set,
  isNaN, parseInt, parseFloat, setTimeout: () => 0
};

const adapters = `function isValidPartyName(...a) { return LedgerFeatures.settings.isValidPartyName.apply(this, a); }
function isValidPartyForList(...a) { return LedgerFeatures.settings.isValidPartyForList.apply(this, a); }
function isPartyAvailableAsGuarantor(...a) { return globalThis.__avail.apply(this, a); }`;

vm.createContext(sandbox);
vm.runInContext(
  'const LedgerFeatures = { settings: {}, guarantors: {} };\n'
  + nameRules + '\n' + adapters + '\n' + datalistSource + '\n' + pool
  + '\nthis.LedgerFeatures = LedgerFeatures;',
  sandbox,
  { filename: 'guarantor-pool.js' }
);

const rows = sandbox.LedgerFeatures.guarantors.getGuarantorPool();
const byId = id => rows.find(r => r.id === id);
const names = rows.map(r => r.name);
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

// 1. names
check(names.includes('મોહમ્મદ અંસારી'), 'a Gujarati multi-word name must stay in the pool');
check(names.includes('Ramesh Patel'), 'an ineligible guarantor must remain listed with its reason');
check(!names.includes('---'), 'a dash placeholder must be dropped');
check(!names.includes('12345'), 'a digits-only placeholder must be dropped');
check(!names.includes('Some Name...'), 'an ellipsised placeholder must be dropped');
check(!names.includes('row without an id'), 'a party row without an id must be ignored');

// 2. merge + downgrade scope
const shah = rows.filter(r => r.name.replace(/\s+/g, ' ').toLowerCase() === 'suresh shah');
check(shah.length === 1, `'Suresh  Shah' and 'Suresh Shah' must merge into one row (got ${shah.length})`);
check(!!shah[0] && shah[0].available === true && shah[0].partial === true, 'an "already selected in the open form" reason must be relaxed when the directory clears the name');
check(!!shah[0] && !!shah[0].directory && shah[0].directory.guaranteeCount === 2, 'the directory details must stay attached for the badge');
check(!!shah[0] && shah[0].guaranteeCount === 0, 'the local evaluation must win over the directory count');
check(!!byId('patel') && byId('patel').available === false, 'an active loan must stay blocked even when the directory is consulted');
check(!!byId('borrower') && byId('borrower').available === false, 'the borrower themself must never be relaxed into "available"');
check(rows.filter(r => r.name === 'મોહમ્મદ અંસારી').length === 1, 'a directory row for a known name must not duplicate the person');

// 3. datalist hand-off
const suggestions = sandbox.LedgerFeatures.guarantors.guarantorDatalistRows({
  borrowerName: 'Iqbal Shaikh',
  selectedNames: ['Suresh Shah']
}).map(r => r.name);
const datalist = suggestions;
check(datalist.includes('મોહમ્મદ અંસારી'), 'an eligible local name must reach the datalist');
check(!datalist.includes('Ramesh Patel'), 'an ineligible guarantor must not be suggested');
check(!datalist.some(n => n.replace(/\s+/g, ' ').toLowerCase() === 'suresh shah'), 'a name already picked must leave the datalist even when the spaces differ');
check(!datalist.includes('Iqbal Shaikh'), 'the borrower must not be suggested as their own guarantor');

if (failures.length) {
  console.error('FAIL: guarantor pool contract');
  failures.forEach(f => console.error('  - ' + f));
  console.error(JSON.stringify(rows, null, 1));
  process.exit(1);
}
console.log('PASS: guarantor pool keeps every real name, merges the cloud directory safely, and feeds the form datalists');
