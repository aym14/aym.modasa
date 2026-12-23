#!/usr/bin/env node
/*
 * tools/party-chrome.test.cjs — a Party's page carries a Party's chrome.
 *
 * The Party's main page used to arrive with two pieces of Admin furniture:
 * the "બધું / રોકડ / બેંક" account tabs above the KPI row, and the words
 * "Live Sync" written next to the sync dot. Neither belongs there — the tabs
 * filter the Admin ledger and a Party only ever reads their own rows, and the
 * Party asked for the dot alone. Rounding that off, a squeezed header cut the
 * version chip to "V1.2.14", and the floating "એડમિને વિનંતી" pill sat on top
 * of the last row of task tiles.
 *
 * Run: node tools/party-chrome.test.cjs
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
const pageCss = html + '\n' + fs.readdirSync(require('node:path').join(__dirname, '..', 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(require('node:path').join(__dirname, '..', 'site', 'modules', f), 'utf8')).join('\n');
/* ns2026-topnav block moved into modules/ns2026-topnav-js.js (monolith
   extraction slice 19): assert the wiring, then check page + module — the
   same content set the single html source had. */
assert(html.includes('<script id="ns2026-topnav-js" src="./modules/ns2026-topnav-js.js"></script>'), 'ns2026-topnav module must stay wired into the page');
const tnSrc = html + '\n' + read('site/modules/ns2026-topnav-js.js');
const rootHtml = read('index.html').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + read('site/modules/registry.js') + '</script>');
const syncChrome = html.slice(html.indexOf('LedgerFeatures.shell.syncPartyChrome = function'),
  html.indexOf('LedgerFeatures.shell.switchView = function'));

console.log('Party chrome — no account tabs, dot-only sync, nothing clipped');

check('એકાઉન્ટ ટૅબ એડમિનની છે — પાર્ટી પર છુપાય છે', () => {
  assert(html.includes('id="accountTabsHome"'), 'the Admin account tabs are missing');
  assert(!/tabs\.style\.(setProperty|removeProperty)/.test(syncChrome),
    'Party role must not set inline visibility styles on the account tabs');
  assert(pageCss.includes('body.ns2026 .ws-pagebar #accountTabsHome.is-hidden{display:none!important}'),
    'the hidden class must beat the mobile layout display rule');
  assert(tnSrc.includes("accTabs.classList.toggle('is-hidden', !(home && home.classList.contains('active')));"),
    'account tabs must use the shared hidden class outside Home');
  assert(/document\.body\.classList\.toggle\('aym-party-session', !admin\)/.test(syncChrome),
    'the decision must also reach the stylesheet as a body class');
  assert(pageCss.includes('body.aym-party-session .ws-pagebar #accountTabsHome{display:none!important}'),
    'a rule with enough specificity must hide the tabs');
  assert(pageCss.includes('body:has(#viewPartyDashboard.active) .ws-pagebar #accountTabsHome,body.aym-party-dashboard-active .ws-pagebar #accountTabsHome{display:none!important}'),
    'the Party dashboard on screen must never carry the tabs, including without :has() support');
  assert(!html.includes('body:has(#viewPartyDashboard.active),'),
    'the :has(#viewPartyDashboard.active) selector must never hide the body element');
  assert(/document\.body\.classList\.toggle\('aym-party-session', !admin\)/.test(syncChrome),
    'Party role visibility must be represented by a body class');
  assert(/const admin = isAdmin\(\)/.test(syncChrome), 'the decision must come from the role');
  return 'admin keeps them, Party does not';
});

check('ડોકના role આધારિત બટનો class થી દેખાય/છુપાય', () => {
  const from = tnSrc.indexOf('function nsDockSync(){');
  const to = tnSrc.indexOf('/* ---------- Party dashboard:', from);
  const source = tnSrc.slice(from, to);
  assert(from >= 0 && to > from, 'dock sync function missing');
  assert(source.includes("addDockBtn.classList.toggle('is-hidden', !canAddEntry)"), 'Add-entry dock button must use the shared hidden class');
  assert(source.includes("mod.classList.toggle('is-hidden', !show)") && source.includes("msg.classList.toggle('is-hidden', !show)"), 'Party dock navigation buttons must use the shared hidden class');
  assert(!/\.style\.display/.test(source), 'dock role visibility must not use inline display');
  return 'dock role controls use classes';
});

check('દરેક વ્યૂ બદલાવે એ ગોઠવણ ચાલે છે', () => {
  const at = html.indexOf('LedgerFeatures.shell.switchView = function (viewName) {');
  assert(at > 0, 'switchView is missing');
  const body = html.slice(at, at + 7000);
  assert(/LedgerFeatures\.shell\.syncPartyChrome\(\)/.test(body),
    'switchView must settle the Party chrome on every view change');
  return 'called from switchView';
});

check('પાર્ટી પાનું ખૂલે ત્યારે પણ ટૅબ ખસે', () => {
  const at = html.indexOf('LedgerFeatures.settings.updatePartyDashboard = function () {');
  const body = html.slice(at, at + 900);
  assert(/LedgerFeatures\.shell\.syncPartyChrome\(\)/.test(body),
    'updatePartyDashboard must settle the chrome too, so a boot without switchView still loses the tabs');
  return 'second entry point';
});

check('સિંક બેજ પાર્ટી પર ફક્ત ટપકું છે', () => {
  assert(/classList\.toggle\('is-dot-only', !admin\)/.test(syncChrome),
    'the Party sync badge must carry is-dot-only from the role, not from a flag left by a page');
  assert(pageCss.includes('#syncStatusBadge.is-dot-only .sync-ico'), 'the dot-only rule is missing');
  return 'dot only';
});

check('પાર્ટીના ત્રણ આંકડા એડમિન ફિલ્ટરથી સાંકડા ન થાય', () => {
  const at = html.indexOf('LedgerFeatures.settings.updatePartyDashboard = function () {');
  const body = html.slice(at, at + 1600);
  assert(/if \(isAdmin\(\) && activeFilters\.accountType/.test(body),
    'the account filter must be an Admin-only narrowing on the Party dashboard');
  return 'whole account, always';
});

check('વર્ઝન ચિપ કપાય નહીં, બ્રાન્ડ બે લીટી લે', () => {
  assert(/brand-title-line \.aym-ver-chip\{flex:0 0 auto!important;white-space:nowrap!important;overflow:visible!important/.test(pageCss),
    'the version chip must keep its own width so "v1.2.x" is never cut');
  assert(/brand-title-line\{\s*display:block!important;[^}]*overflow:visible!important/.test(pageCss), 'the title line must let the organization name and chip wrap naturally');
  assert(/-webkit-line-clamp:2!important[^}]*white-space:normal!important/.test(pageCss),
    'on a phone the org name must be allowed two lines instead of being clipped');
  return 'full chip · two-line brand';
});

check('તરતું “એડમિને વિનંતી” બટન હવે નથી', () => {
  const requests = fs.readFileSync(path.join(ROOT, 'site/party-requests.js'), 'utf8');
  assert(!/position:fixed;z-index:9990/.test(requests), 'no corner pill may be created or styled any more');
  assert(!/partyButton\.textContent/.test(requests), 'no role may write a label on a corner pill');
  assert(/var cachedPill = document\.getElementById\(buttonId\);/.test(requests),
    'a pill left by a cached build must still be removed');
  assert(!/#viewPartyDashboard\{padding-bottom:104px/.test(html),
    'the room the pill needed is no longer reserved on the Party page');
  assert(/ensurePartyFormActions\(\);/.test(requests) && /showPartyForm\(\);/.test(requests),
    'the request form must stay reachable from the Party Form section and tiles');
  assert(/aymPartyRequestModal/.test(requests), 'the request form itself must stay');
  return 'gone, form still reachable';
});

check('root અને site — બંને પાનાં એક જ', () => {
  assert(rootHtml === html, 'index.html and site/index.html must stay identical');
  return 'identical';
});

check('package.json આ ફાઇલ npm test માં ચલાવે છે', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(String((pkg.scripts && (pkg.scripts['test:all'] || pkg.scripts.test)) || '').includes('party-chrome.test.cjs'),
    'npm test does not run tools/party-chrome.test.cjs');
  return 'wired into npm test';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' Party chrome check(s) failed');
  process.exit(1);
}
console.log('PASS: a Party sees a Party page — three figures, one dot, nothing cut');
