#!/usr/bin/env node
/*
 * tools/party-kpi.test.cjs — a Party's main page always answers three questions.
 *
 * Why this file exists: the Party dashboard is the only screen where a Party sees
 * their own money without opening the ledger, and it exists to answer three
 * questions at once — what is still owed (કુલ બાકી), what came in (મારી આવક) and
 * what went out (મારો ખર્ચ). A shell that carried the "Total Outstanding" card
 * alone left the Party looking at a single number with no way to see the two that
 * explain it, and nothing in the suite noticed, because every existing check
 * looked at the header or the login card.
 *
 * The row is now completed at paint time as well as in markup: updatePartyDashboard
 * calls aymEnsurePartyKpiRow(), which builds a missing card, un-hides one that a
 * shell hid, and keeps the order Outstanding → Income → Expense.
 *
 * Run: node tools/party-kpi.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');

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

const html = read('site/index.html').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + read('site/modules/registry.js') + '</script>');
const rootHtml = read('index.html').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + read('site/modules/registry.js') + '</script>');

const dashboard = (() => {
  const start = html.indexOf('<div class="view-section" id="viewPartyDashboard">');
  assert(start > 0, 'the Party dashboard markup is missing');
  return html.slice(start, html.indexOf('<!-- ENTRIES -->', start));
})();

console.log('Party dashboard — Outstanding, Income, Expense');

check('પાનાંમાં ત્રણેય KPI કાર્ડ છે — બાકી, આવક, ખર્ચ', () => {
  ['partyNetBalance', 'partyTotalIncome', 'partyTotalExpense'].forEach((id) => {
    assert(dashboard.includes('id="' + id + '"'), 'the ' + id + ' card is missing from #viewPartyDashboard');
  });
  const cards = dashboard.match(/class="dash-card/g) || [];
  assert(cards.length === 3, 'expected three KPI cards, found ' + cards.length);
  assert(dashboard.includes('કુલ બાકી') && dashboard.includes('મારી આવક') && dashboard.includes('મારો ખર્ચ'),
    'the three cards must keep their labels');
  return '3 cards';
});

check('ક્રમ: બાકી → આવક → ખર્ચ (એ જ ક્રમમાં દેખાય)', () => {
  const order = ['partyNetBalance', 'partyTotalIncome', 'partyTotalExpense']
    .map((id) => dashboard.indexOf('id="' + id + '"'));
  assert(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), 'the cards are out of order');
  return 'outstanding first';
});

check('updatePartyDashboard પોતે પંક્તિ પૂરી કરે છે', () => {
  const at = html.indexOf('LedgerFeatures.settings.updatePartyDashboard = function () {');
  assert(at > 0, 'updatePartyDashboard is missing');
  const body = html.slice(at, at + 700);
  assert(/aymEnsurePartyKpiRow\(\)/.test(body), 'updatePartyDashboard must complete the KPI row before painting');
  assert(/getCurrentPartyId\(\)/.test(body), 'the guard that nothing paints without a Party must stay');
  return 'row completed before the numbers';
});

check('ખૂટતું કાર્ડ બને, છુપાયેલું દેખાય, અને ids એ જ રહે', () => {
  const at = html.indexOf('function aymPartyKpiCards() {');
  assert(at > 0, 'aymPartyKpiCards is missing');
  assert(html.indexOf('function aymEnsurePartyKpiRow() {') > at, 'aymEnsurePartyKpiRow is missing');
  const body = html.slice(at, html.indexOf('LedgerFeatures.settings.updatePartyDashboard', at));
  assert(/partyNetBalance/.test(body) && /partyTotalIncome/.test(body) && /partyTotalExpense/.test(body),
    'the row must know all three ids');
  assert(/createElement\('div'\)/.test(body) && /grid\.appendChild\(card\)/.test(body),
    'a missing card must be built into the grid, not left absent');
  assert(/card\.classList\.remove\('is-hidden'\)/.test(body), 'a shell-hidden card must be restored through the shared class');
  assert(!/card\.style\.display/.test(body), 'KPI card visibility must not use inline display');
  assert(/grid\.appendChild\(card\);\s*\}\s*wanted\.push/.test(body) || /wanted\.push\(card\)/.test(body),
    'the row must collect the cards it wants in order');
  return 'build · un-hide · order';
});

check('બંને કાર્ડના માલિક એક જ ફંક્શન — સંખ્યા બે વાર લખાતી નથી', () => {
  assert((html.match(/aymPartyKpiCards\(\)/g) || []).length >= 1, 'aymPartyKpiCards must define the row once');
  assert((html.match(/partyTotalIncome/g) || []).length <= 4, 'the income id should not be duplicated across the shell');
  return 'single source';
});

check('root અને site — બંને પાનાં એક જ', () => {
  assert(rootHtml === html, 'index.html and site/index.html must stay identical');
  return 'identical';
});

check('package.json આ ફાઇલ npm test માં ચલાવે છે', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(String((pkg.scripts && (pkg.scripts['test:all'] || pkg.scripts.test)) || '').includes('party-kpi.test.cjs'),
    'npm test does not run tools/party-kpi.test.cjs');
  return 'wired into npm test';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' Party KPI check(s) failed');
  process.exit(1);
}
console.log('PASS: a Party sees Outstanding, Income and Expense together');
