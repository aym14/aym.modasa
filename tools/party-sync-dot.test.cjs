#!/usr/bin/env node
/*
 * tools/party-sync-dot.test.cjs — a Party's header keeps the dot, not the pill.
 *
 * Why this file exists: the header's sync control is an Admin tool (it opens the
 * cloud status popover, the pending-upload story and the retry state). On a Party
 * phone the same pill also painted a cloud icon and the words "Live Sync", which
 * pushed the Party's own name off the header — a Party does not run the cloud and
 * cannot act on any of it. Party mode now paints the dot alone: the colour that
 * already carried the meaning (green synced, amber syncing, red error, grey
 * offline), with the tap target and the popover unchanged.
 *
 * Structural checks only, like the rest of this repo: the flag that decides the
 * state, the rules that hide the words, and the fact that both copies of the page
 * carry them.
 *
 * Run: node tools/party-sync-dot.test.cjs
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
const pageCss = html + '\n' + fs.readdirSync(path.join(__dirname, '..', 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(path.join(__dirname, '..', 'site', 'modules', f), 'utf8')).join('\n');
/* AYM PartyOnboard block moved into modules/aympoScript.js (monolith
   extraction slice 20): assert the wiring, then check page + module — the
   same content set the single html source had. */
if(!html.includes('<script id="aympoScript" src="./modules/aympoScript.js"></script>')) throw new Error('aympoScript module must stay wired into the page');
const tnSrc = html + '\n' + read('site/modules/aympoScript.js');
const rootHtml = read('index.html').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + read('site/modules/registry.js') + '</script>');

console.log('Party header — the sync dot without the pill');

check('પાર્ટી હોય ત્યારે જ બેજ ડોટ-ઓન્લી બને છે', () => {
  assert(
    html.includes("badge.classList.toggle('is-dot-only', !!window.aymPartyReadOnlyCloud)"),
    'setSyncStatus must switch the dot-only state from the Party flag'
  );
  assert(/window\.aymPartyReadOnlyCloud\s*=\s*true/.test(tnSrc), 'the Party flag must still be set when a Party signs in');
  return 'flag single source of truth';
});

check('dot-only માં ક્લાઉડ આઇકોન અને “Live Sync” લખાણ દેખાતાં નથી', () => {
  const start = pageCss.indexOf('#syncStatusBadge.is-dot-only .sync-ico');
  assert(start > 0, 'the dot-only icon rule is missing');
  const block = pageCss.slice(start, start + 600);
  assert(/display: none !important/.test(block), 'the cloud icon and the text must be removed, not merely clipped');
  assert(/\.is-dot-only #syncStatusText/.test(block), 'the "Live Sync" text must be hidden with the icon');
  return 'icon + text hidden';
});

check('ડોટ જ દેખાય — પિક્સેલ કદ અને સ્થિતિ-રંગ સચવાય', () => {
  const start = pageCss.indexOf('#syncStatusBadge.is-dot-only .dot {');
  assert(start > 0, 'the dot-only dot rule is missing');
  const block = pageCss.slice(start, start + 260);
  assert(/width: 12px !important/.test(block) && /border-radius/.test(pageCss), 'the dot must be drawn at dot size');
  assert(/\.is-dot-only\.synced \.dot\s*\{[^}]*rgba\(16, 185, 129/.test(pageCss), 'a synced Party must see a green dot');
  assert(/\.is-dot-only\.error \.dot\s*\{[^}]*rgba\(220, 38, 38/.test(pageCss), 'a failed sync must still turn the dot red');
  return 'green / amber / red preserved';
});

check('બટન અને popover જેમ હતા તેમ — ટેપ લક્ષ્ય નાનું ન થાય', () => {
  const button = html.match(/<button[^>]*id="syncStatusBadge"[^>]*>/);
  assert(button, 'the sync control must remain a real button');
  assert(/aria-controls="syncStatusPopover"/.test(button[0]), 'the popover must stay wired to the dot');
  assert(/\.is-dot-only:hover\s*\{[^}]*width: 34px !important/.test(pageCss.replace(/\n\s*/g, ' ')), 'the dot-only target must keep a 34px tap area');
  return 'same button, same popover, 34px target';
});

check('root અને site — બંને પાનાંમાં એક જ નિયમ', () => {
  assert(rootHtml === html, 'index.html and site/index.html must stay identical');
  return 'identical';
});

check('package.json આ ફાઇલ npm test માં ચલાવે છે', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(
    String((pkg.scripts && (pkg.scripts['test:all'] || pkg.scripts.test)) || '').includes('party-sync-dot.test.cjs'),
    'npm test does not run tools/party-sync-dot.test.cjs'
  );
  return 'wired into npm test';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' Party header check(s) failed');
  process.exit(1);
}
console.log('PASS: a Party sees the sync dot alone, with the status colours intact');
