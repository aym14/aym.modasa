'use strict';
/* Excel import: members-only files (ફક્ત સભ્યના નામ) must import as members,
   never as entries. The parser lives in an IIFE wired to the DOM, so slice its
   pure column-detection block (MAP, normKey, detectHeader, detectMemberHeader,
   buildMembers…) out of modules/excel-import-js.js and drive it directly —
   the same source that ships, not a copy. */
const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const src = fs.readFileSync('modules/excel-import-js.js', 'utf8');
const START = '/* ---------------- કોલમ ઓળખ';
const END = '/* ---------------- ફાઇલ પસંદગી';
const a = src.indexOf(START);
const b = src.indexOf(END, a);
assert.ok(a > 0 && b > a, 'column-detection block not found in modules/excel-import-js.js');
const pure = 'var MAX_ROWS = 3000; var categories = [];\n' + src.slice(a, b);
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(pure, sandbox);

const { detectHeader, detectMemberHeader, buildMembers, normKey } = sandbox;

/* entries file (header row of the shipped template) stays entries mode */
const entriesHeader = ['તારીખ', 'સભ્ય', 'કેટેગરી', 'પ્રકાર', 'રકમ', 'ખાતું', 'ચુકવણી રીત', 'દસ્તાવેજ નં', 'નોંધ'];
assert.ok(detectHeader([entriesHeader]), 'entries template must be detected as entries');
assert.equal(detectMemberHeader([entriesHeader]), null, 'entries template must NOT be treated as members');

/* members file (સભ્ય + મોબાઇલ) is member mode and builds members */
const memberRows = [
  ['સભ્ય', 'મોબાઇલ'],
  ['યુસુફ પટેલ', '9876543210'],
  ['અબ્બાસ અંસારી', ''],
  ['', ''],
  ['યુસુફ પટેલ', '9999999999'],
  ['', '9999']
];
assert.equal(detectHeader(memberRows), null, 'members file must not match the entries header');
const mhdr = detectMemberHeader(memberRows);
assert.ok(mhdr, 'members file must be detected as members mode');
assert.equal(mhdr.map.party, 0);
assert.equal(mhdr.map.mobile, 1);
const mem = buildMembers(memberRows, mhdr);
assert.deepEqual([...mem.members.map(m => m.name)], ['યુસુફ પટેલ', 'અબ્બાસ અંસારી'], 'blank and duplicate rows are dropped');
assert.equal(mem.members[0].mobile, '9876543210');
assert.ok(mem.skipped.some(s => s.reason.includes('ડુપ્લિકેટ')), 'in-file duplicate gets a reason');
assert.ok(mem.skipped.some(s => s.reason.includes('ખાલી')), 'blank-name row gets a reason');

/* English aliases work too (name / member / mobile) */
const en = detectMemberHeader([['Name', 'Mobile'], ['Hiral Shah', '9812345678']]);
assert.ok(en, 'English member header must be detected');
assert.deepEqual([...buildMembers([['Name', 'Mobile'], ['Hiral Shah', '9812345678']], en).members].map(m => ({ line: m.line, name: m.name, mobile: m.mobile })),
  [{ line: 2, name: 'Hiral Shah', mobile: '9812345678' }]);

/* party + amount but no date stays out of member mode (broken entries file → error, not silent member import) */
assert.equal(detectMemberHeader([['સભ્ય', 'રકમ'], ['યુસુફ પટેલ', '500']]), null,
  'a file with an amount column must never import as members');
assert.equal(detectMemberHeader([['તારીખ', 'સભ્ય'], ['2026-10-25', 'યુસુફ પટેલ']]), null,
  'a file with a date column must never import as members');

/* markup wiring: the members-template button exists and is delegated */
const html = fs.readFileSync('index.html', 'utf8');
assert.match(html, /data-aym-click="e7b3d1a4"[^>]*>[\s\S]*?સભ્ય નમૂનો/, 'index.html must carry the members-template button');
const delegated = fs.readFileSync('modules/delegated-events-i18n.js', 'utf8');
assert.match(delegated, /"e7b3d1a4": function \(event\) \{ window\.aymExcelMembersTemplate && window\.aymExcelMembersTemplate\(\) \}/,
  'delegated events must map the members-template button');
assert.match(html, /ફક્ત સભ્ય[\s\S]*?સભ્ય[\s\S]*?ઉમેરાશે/, 'import card copy explains members-only files');

/* the site mirror carries the same three changed files */
for (const f of ['index.html', 'modules/excel-import-js.js', 'modules/delegated-events-i18n.js']) {
  assert.equal(fs.readFileSync(f, 'utf8'), fs.readFileSync('site/' + f, 'utf8'), f + ' must mirror into site/');
}

/* ---- full commit path through the real module in jsdom ----
   preview marks the existing name and the fresh ones, the commit adds only
   fresh parties, persists once and reports counts. CommonJS has no top-level
   await, so the browser-phase checks run in an async IIFE. */
(async () => {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<!doctype html><input id="aymExcelFile"><div id="aymExcelPreview"></div>', {
    url: 'https://aym.test/',
    runScripts: 'dangerously',
    beforeParse(window) {
      window.esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      window.parties = [{ id: 'p1', name: 'યુસુફ પટેલ', mobile: '9876543210' }];
      window.categories = []; window.entries = []; window.__saved = 0;
      window.uid = () => 'id' + Math.random().toString(36).slice(2, 8);
      window.persistAll = () => { window.__saved++; return true; };
      window.populatePartyList = () => {}; window.refreshAllSelects = () => {};
      window.renderTable = () => {}; window.renderSettingsParties = () => {};
      window.updateTotalEntriesCount = () => {}; window.isAdmin = () => true;
      window.showToast = () => {}; window.aymCapitalName = s => s;
    }
  });
  const win = dom.window;
  win.eval(fs.readFileSync('modules/excel-import-js.js', 'utf8'));
  const memberCsv = '\uFEFF"સભ્ય","મોબાઇલ"\r\n"યુસુફ પટેલ","9876543210"\r\n"અબ્બાસ અંસારી",""\r\n"હિરલ શાહ","9812345678"\r\n"અબ્બાસ અંસારી",""\r\n';
  const input = win.document.getElementById('aymExcelFile');
  Object.defineProperty(input, 'files', { value: [new win.File([memberCsv], 'members.csv', { type: 'text/csv' })], configurable: true });
  input.dispatchEvent(new win.Event('change', { bubbles: true }));
  await new Promise(resolve => setTimeout(resolve, 150));

  const preview = win.document.getElementById('aymExcelPreview').innerHTML;
  assert.equal((preview.match(/ઉમેરાશે/g) || []).length, 2, 'preview marks the two fresh names');
  assert.equal((preview.match(/પહેલેથી છે/g) || []).length, 1, 'preview marks the existing name');
  assert.ok(preview.includes('2 સભ્ય ઉમેરો'), 'commit button counts only fresh parties');
  assert.ok(preview.includes('ડુપ્લિકેટ'), 'in-file duplicate is listed as skipped');

  win.aymExcelImport();
  assert.equal(win.parties.length, 3, 'only the two fresh parties are added');
  assert.ok(win.parties.some(p => p.name === 'હિરલ શાહ' && p.mobile === '9812345678'));
  assert.equal(win.__saved, 1, 'one persist for the whole batch');
  assert.ok(win.document.getElementById('aymExcelPreview').innerHTML.includes('2 સભ્ય ઉમેરાયા'));

  /* entries file through the same input must stay entries mode */
  win.parties = []; win.entries = []; win.categories = [{ id: 'c1', name: 'સભ્યપ્રવેશ ફી', type: 'income' }]; win.__saved = 0;
  win.refreshEntryViews = () => {}; win.renderSettingsCategories = () => {};
  const entriesCsv = '\uFEFF"તારીખ","સભ્ય","કેટેગરી","રકમ"\r\n"2026-10-25","નવું નામ","સભ્યપ્રવેશ ફી","500"\r\n';
  Object.defineProperty(input, 'files', { value: [new win.File([entriesCsv], 'entries.csv', { type: 'text/csv' })] });
  input.dispatchEvent(new win.Event('change', { bubbles: true }));
  await new Promise(resolve => setTimeout(resolve, 150));
  const entriesPreview = win.document.getElementById('aymExcelPreview').innerHTML;
  assert.ok(entriesPreview.includes('1 એન્ટ્રી ઉમેરો'), 'entries file still previews as entries');
  assert.ok(!entriesPreview.includes('સભ્ય ઉમેરો'), 'entries file must not offer the members commit');
  win.aymExcelImport();
  assert.equal(win.entries.length, 1, 'entries file creates an entry, not members');
  assert.equal(win.parties.length, 1);

  console.log('PASS: members-only excel import — detection, dedupe, wiring, mirrors and commit path');
})().catch(err => { console.error(err); process.exit(1); });

