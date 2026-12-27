'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require('jsdom');
const resource = require('./local-resource-loader.cjs');

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const ids = list => Array.from(list || [], item => item.id);
const plain = value => JSON.parse(JSON.stringify(value));

(async () => {
  const dom = new JSDOM(fs.readFileSync('site/index.html', 'utf8'), {
    url: 'https://example.invalid/aym.modasa/index.html', runScripts: 'dangerously',
    resources: resource('site'), pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
    beforeParse(w) {
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.scrollTo = () => {}; w.confirm = () => true; w.alert = () => {};
      w.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
    }
  });
  const w = dom.window, d = w.document;
  try {
    if (d.readyState === 'loading') await new Promise(resolve => { d.addEventListener('DOMContentLoaded', resolve, { once: true }); setTimeout(resolve, 6000); });
    await wait(700);
    const rt = w.LedgerRuntime;
    assert.ok(rt && typeof w.aymQuickAccountCreate === 'function', 'real accounts module must load');
    rt.write('currentSession', { role: 'admin', userId: 'admin' });
    const set = (id, value) => { const el = d.getElementById(id); assert.ok(el, id); el.value = value; return el; };
    const radio = (name, value) => { const el = d.querySelector(`input[name="${name}"][value="${value}"]`); assert.ok(el, name + ':' + value); el.checked = true; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
    const reset = (data = {}) => {
      for (const key of ['categories', 'customModules', 'entries', 'moduleRecords', 'loanForms', 'parties']) rt.write(key, data[key] || []);
      w.aymAccountsFromLegacy();
      w.aymQuickAccountClear();
      w.aymWizRestart();
    };
    const module = id => rt.read('customModules').find(m => m.id === id);
    const category = id => rt.read('categories').find(c => c.id === id);

    assert.deepEqual(ids(rt.read('categories')), [], 'fresh categories stay empty');
    assert.deepEqual(ids(rt.read('customModules')), [], 'fresh modules stay empty');
    assert.equal(w.aymSeedDefaultCategories(), false, 'ordinary startup must not seed standard categories');
    assert.equal(w.ensureLoanModule(), null, 'fresh Loan module is not auto-created');
    assert.equal(w.ensureLoanCategory(), null, 'fresh Loan category is not auto-created');
    w.aymLoanMigrate(); w.aymDistReconnect();
    assert.deepEqual(ids(rt.read('categories')), []);
    assert.deepEqual(ids(rt.read('customModules')), []);
    assert.equal(w.localStorage.getItem('fm_seed_cats_v1'), null, 'no automatic seed marker');

    reset();
    set('aqName', 'મેન્યુઅલ લોન'); radio('aqShape', 'pair'); set('aqKind', 'loan');
    set('aqGiven', 'મેન્યુઅલ આપેલ'); set('aqRecovery', 'મેન્યુઅલ વસૂલાત'); set('aqPenalty', 'મેન્યુઅલ દંડ');
    w.aymQuickAccountRefresh();
    assert.equal(d.getElementById('aqLoanOptions').hidden, false, 'manual Loan penalty field is visible');
    assert.equal(w.aymQuickAccountCreate(), true);
    let manual = rt.read('customModules')[0];
    assert.ok(manual.id.startsWith('mod_'));
    assert.equal(manual.kind, 'loan'); assert.equal(manual.isLoanModule, true); assert.equal(manual.loanPrimary, true);
    assert.equal(manual.icon, 'fa-hand-holding-usd');
    assert.equal(category(manual.givenCatId).name, 'મેન્યુઅલ આપેલ');
    assert.equal(category(manual.recoveryCatId).name, 'મેન્યુઅલ વસૂલાત');
    assert.equal(category(manual.penaltyCatId).name, 'મેન્યુઅલ દંડ');
    assert.equal(rt.read('categories').length, 3, 'a manual Loan adds exactly its three categories');
    const manualIds = [manual.id, manual.givenCatId, manual.recoveryCatId, manual.penaltyCatId];
    assert.equal(w.ensureLoanModule().id, manual.id);
    assert.deepEqual([manual.id, manual.givenCatId, manual.recoveryCatId, manual.penaltyCatId], manualIds);
    assert.equal(w.aymIsLoanModule(manual), true);
    assert.equal(rt.read('LedgerFeatures').loanForms.isLoanPenaltyCategory(manual.penaltyCatId), true);
    const payload = rt.read('LedgerFeatures').cloud.getCloudDataPayload();
    assert.equal(payload.customModules[0].loanPrimary, true);
    assert.equal(payload.accounts.find(a => a.id === manual.id).loanPrimary, true, 'selection survives account/cloud serialization');
    assert.equal(JSON.parse(w.localStorage.getItem('fm_custom_modules_v2'))[0].id, manual.id);

    reset({ categories: [{ id: 'same-g', name: 'લોન', type: 'expense' }, { id: 'same-r', name: 'લોન વસુલાત', type: 'income' }, { id: 'same-p', name: 'લોન દંડ', type: 'income' }] });
    set('aqName', 'લોન'); radio('aqShape', 'pair'); set('aqKind', 'loan');
    set('aqGiven', 'લોન આપેલ'); set('aqRecovery', 'લોન વસૂલાત'); set('aqPenalty', 'લોન દંડ');
    assert.equal(w.aymQuickAccountCreate(), true, 'canonical standalone categories reuse their IDs');
    manual = rt.read('customModules')[0];
    assert.deepEqual([manual.givenCatId, manual.recoveryCatId, manual.penaltyCatId], ['same-g', 'same-r', 'same-p']);
    assert.deepEqual(ids(rt.read('categories')), ['same-g', 'same-r', 'same-p'], 'aliases do not create duplicate categories');

    reset();
    set('acctName', 'વિઝાર્ડ લોન'); w.aymWizType('expense'); w.aymWizSec('pair'); w.aymWizGo(4); set('acctKind', 'loan');
    set('acctGivenName', 'વિઝાર્ડ આપેલ'); set('acctRecName', 'વિઝાર્ડ વસૂલાત'); set('acctPenaltyName', 'વિઝાર્ડ દંડ');
    assert.equal(w.aymAccountCreate(), true);
    manual = rt.read('customModules')[0];
    assert.equal(manual.kind, 'loan'); assert.equal(manual.isLoanModule, true);
    assert.equal(rt.read('categories').length, 3);
    assert.match(d.getElementById('wizTree').textContent, /વિઝાર્ડ દંડ/);

    const cats = [{ id: 'old-g', name: 'જૂનું આપેલ', type: 'expense' }, { id: 'old-r', name: 'જૂની વસૂલાત', type: 'income' }, { id: 'old-p', name: 'જૂનો દંડ', type: 'income' }];
    const old = { id: 'old-section', name: 'હાલનો વિભાગ', kind: 'general', givenCatId: 'old-g', recoveryCatId: 'old-r', penaltyCatId: 'old-p' };
    const records = [{ id: 'old-record', moduleId: 'old-section', loanFormId: 'old-form', expenseEntryId: 'old-entry', payments: [{ id: 'old-pay', incomeEntryId: 'old-pay-entry' }] }];
    const entries = [{ id: 'old-entry', categoryId: 'old-g', type: 'expense', linkedModuleId: 'old-section', linkedRecordId: 'old-record', loanFormId: 'old-form' }, { id: 'old-pay-entry', categoryId: 'old-r', type: 'income', linkedModuleId: 'old-section', linkedRecordId: 'old-record', linkedType: 'module_recovery' }];
    const forms = [{ id: 'old-form', moduleId: 'old-section', moduleRecordId: 'old-record', entryId: 'old-entry', status: 'accepted' }];
    reset({ categories: cats, customModules: [old], moduleRecords: records, entries, loanForms: forms });
    w.aymQuickAccountRefresh(); radio('aqShape', 'pair'); set('aqGroupSelect', 'હાલનો વિભાગ');
    d.getElementById('aqExistingLoan').checked = true; w.aymQuickAccountRefresh();
    assert.equal(d.getElementById('aqCategoryFields').hidden, true, 'existing selection hides new category fields');
    assert.match(d.getElementById('aqTree').textContent, /જૂનું આપેલ/, 'existing selection previews linked categories');
    assert.equal(w.aymQuickAccountCreate(), true, 'selecting an existing section needs no new category name');
    assert.deepEqual(ids(rt.read('customModules')), ['old-section']);
    assert.deepEqual(ids(rt.read('categories')), ['old-g', 'old-r', 'old-p']);
    assert.equal(module('old-section').loanPrimary, true);
    assert.equal(module('old-section').kind, 'loan');
    assert.equal(module('old-section').givenCatId, 'old-g');
    assert.equal(module('old-section').recoveryCatId, 'old-r');
    assert.equal(module('old-section').penaltyCatId, 'old-p');
    assert.equal(w.aymQuickAccountCreate(), true, 'repeating selection is idempotent');
    assert.deepEqual(ids(rt.read('customModules')), ['old-section']);
    assert.deepEqual(ids(rt.read('categories')), ['old-g', 'old-r', 'old-p']);
    w.aymAccountDelete('old-section'); assert.ok(module('old-section'), 'history-bearing section cannot be deleted');
    w.aymAccountDelete('old-p'); assert.ok(category('old-p'), 'linked penalty cannot be deleted');
    w.aymAccountEdit('old-section'); set('ae_kind_old-section', 'general'); w.aymAccountSave('old-section');
    assert.equal(module('old-section').kind, 'loan', 'history-bearing section cannot change kind');
    w.aymAccountEdit('old-section'); set('ae_givenCatId_old-section', ''); w.aymAccountSave('old-section');
    assert.equal(module('old-section').givenCatId, 'old-g', 'history-bearing category ID cannot change');
    w.renderSettingsModules(); w.startEditModule('old-section');
    assert.equal(d.getElementById('em_kind_old-section').value, 'loan');
    set('em_kind_old-section', 'general'); w.saveEditModule('old-section');
    assert.equal(module('old-section').kind, 'loan', 'settings wrapper also protects historical kind');
    w.startEditModule('old-section'); set('em_given_old-section', ''); w.saveEditModule('old-section');
    assert.equal(module('old-section').givenCatId, 'old-g', 'settings wrapper also protects historical category');
    w.deleteCatSettings('old-p'); assert.ok(category('old-p'), 'legacy settings category deletion also protects Loan penalty');
    assert.deepEqual(ids(rt.read('entries')), ['old-entry', 'old-pay-entry']);
    assert.deepEqual(ids(rt.read('moduleRecords')), ['old-record']);
    assert.deepEqual(ids(rt.read('loanForms')), ['old-form']);

    reset({ categories: [{ id: 'canonical', name: 'લોન', type: 'expense' }, { id: 'canonical-r', name: 'લોન વસૂલાત', type: 'income' }], customModules: [], moduleRecords: [{ id: 'historic-rec', moduleId: 'historic-module', loanFormId: 'historic-form', expenseEntryId: 'historic-entry', payments: [{ id: 'historic-pay', incomeEntryId: 'historic-recovery' }] }], entries: [{ id: 'historic-entry', categoryId: 'historic-g', linkedModuleId: 'historic-module', linkedRecordId: 'historic-rec', linkedType: 'module_given', type: 'expense', categoryName: 'જૂનું લોન આપેલ' }, { id: 'historic-recovery', categoryId: 'historic-r', linkedModuleId: 'historic-module', linkedRecordId: 'historic-rec', linkedType: 'module_recovery', type: 'income', categoryName: 'જૂનું લોન વસૂલાત' }], loanForms: [{ id: 'historic-form', moduleRecordId: 'historic-rec', status: 'accepted' }] });
    w.aymLoanMigrate();
    const historic = module('historic-module');
    assert.ok(historic, 'missing legacy module is recovered under its original linked ID');
    assert.equal(historic.isLoanModule, true); assert.equal(historic.givenCatId, 'historic-g'); assert.equal(historic.recoveryCatId, 'historic-r');
    assert.ok(category('historic-g')); assert.ok(category('historic-r'));
    assert.equal(category('historic-g').name, 'જૂનું લોન આપેલ');
    assert.deepEqual(ids(rt.read('customModules')), ['historic-module']);
    assert.deepEqual(ids(rt.read('categories')), ['canonical', 'canonical-r', 'historic-g', 'historic-r']);
    assert.equal(rt.read('entries')[0].categoryId, 'historic-g');

    reset({ categories: [{ id: 'standalone', name: 'લોન', type: 'expense' }], customModules: [{ id: 'broken', name: 'લોનનો હિસાબ', isLoanModule: true, givenCatId: 'original', recoveryCatId: 'original-r' }], moduleRecords: [{ id: 'broken-record', moduleId: 'broken', loanFormId: 'broken-form' }], entries: [{ id: 'broken-entry', categoryId: 'original', type: 'expense', linkedModuleId: 'broken', categoryName: 'જૂનું નામ' }] });
    w.ensureLoanModule();
    assert.equal(module('broken').givenCatId, 'original', 'explicit historical ID is never swapped to a standalone canonical ID');
    assert.equal(category('original').name, 'જૂનું નામ'); assert.equal(category('original').type, 'expense');
    assert.equal(category('original-r').id, 'original-r', 'missing linked recovery is restored under its explicit ID');
    rt.write('categories', [{ id: 'standalone', name: 'લોન', type: 'expense' }]); w.aymAccountsFromLegacy();
    w.aymAccountRepair('broken', 'givenCatId');
    assert.equal(category('original').id, 'original', 'manual repair also keeps an explicit historical ID');
    assert.equal(category('original').name, 'જૂનું નામ');
    rt.write('categories', [{ id: 'original', name: 'જૂનું નામ', type: 'income' }, { id: 'standalone', name: 'લોન', type: 'expense' }]); w.aymAccountsFromLegacy();
    w.ensureLoanModule(); assert.equal(module('broken').givenCatId, 'original', 'wrong-typed historical ID is not replaced');
    w.renderSettingsCategories(); w.startEditCategory('original'); set('ect_original', 'expense'); w.saveEditCategory('original');
    assert.equal(category('original').type, 'expense', 'legacy settings can correct an incompatible historical type');
    w.aymAccountEdit('original'); set('ae_type_original', 'income'); w.aymAccountSave('original');
    assert.equal(category('original').type, 'expense', 'unified settings cannot change a Loan category to an incompatible type');

    reset({ categories: [{ id: 'g1', name: 'લોન', type: 'expense' }, { id: 'g2', name: 'લોન આપેલ', type: 'expense' }, { id: 'r1', name: 'લોન વસૂલાત', type: 'income' }, { id: 'r2', name: 'લોન વસુલાત', type: 'income' }, { id: 'p1', name: 'લોન દંડ', type: 'income' }], customModules: [{ id: 'legacy', name: 'લોનનો હિસાબ', isLoanModule: true, givenCatId: 'g2', recoveryCatId: 'r2', penaltyCatId: 'p1' }], entries: [{ id: 'legacy-entry', categoryId: 'g2', type: 'expense', linkedModuleId: 'legacy' }] });
    const before = plain(rt.read('categories')); w.aymLoanMigrate(); w.ensureLoanModule();
    assert.deepEqual(plain(rt.read('categories')), before, 'legacy duplicate spellings are never merged or renamed');
    assert.equal(module('legacy').givenCatId, 'g2'); assert.equal(module('legacy').recoveryCatId, 'r2'); assert.equal(module('legacy').penaltyCatId, 'p1');
    assert.equal(rt.read('entries')[0].categoryId, 'g2');

    reset(); set('aqName', 'મેન્યુઅલ વિતરણ'); radio('aqShape', 'pair'); set('aqKind', 'distribution');
    assert.equal(w.aymQuickAccountCreate(), true);
    assert.equal(rt.read('customModules')[0].kind, 'distribution'); assert.equal(rt.read('customModules')[0].isLoanModule, false);
    assert.equal(rt.read('categories').length, 2); assert.equal(w.aymPrimaryLoanModule(), null);
    console.log('PASS: manual Loan/Distribution creation, selection, no auto-seed, legacy IDs and guards');
  } finally { w.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
