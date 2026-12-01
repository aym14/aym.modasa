#!/usr/bin/env node
/*
 * tools/csp-hashes.test.cjs — CSP ના script hashes ફાઇલ સાથે બરાબર મેળ ખાય છે
 *
 * CSP માં ઇનલાઇન સ્ક્રિપ્ટનો hash જ એની ઓળખ છે. એક અક્ષર બદલાય ને hash ન બદલાય તો
 * બ્રાઉઝર એ સ્ક્રિપ્ટ ચલાવતું જ નથી — પાનું ખૂલે, પણ અડધું કામ ન કરે. એ ભૂલ કોઈ
 * error સિવાય થાય (ફક્ત console માં CSP violation), એટલે એને ટેસ્ટે પકડવી પડે.
 *
 * આ ટેસ્ટ એ પણ પકડે છે કે hash-યાદી **શું ઢાંકે છે ને શું નહીં**:
 *   · દરેક ચાલતો ઇનલાઇન બ્લોક યાદીમાં હોવો જોઈએ (છૂટે તો એ બ્લોક ચાલશે નહીં)
 *   · યાદીમાં વધારાનું hash ન હોવું જોઈએ (એટલે કોઈ બ્લોક ખસ્યો કે લખાણ બદલાયું તે ખબર પડે)
 *   · <script src> અને JSON બ્લોક યાદીમાં ન આવે (એ 'self' થી ચાલે, hash નકામો)
 *
 * Run: node tools/csp-hashes.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { inlineBlocks, hashList, hashOf } = require('./csp-hashes.cjs');

const ROOT = path.resolve(__dirname, '..');
const POLICY = path.join(ROOT, 'site', 'csp-policy.json');
const html = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');
const policy = JSON.parse(fs.readFileSync(POLICY, 'utf8'));

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

/* policy માં script-src ની યાદીમાંથી ફક્ત hash ભાગ. */
function shippedHashes() {
  const entry = (policy.script_hashes || {}).list;
  if (!Array.isArray(entry)) throw new Error('site/csp-policy.json માં script_hashes.list નથી — `npm run csp:hashes` ચલાવો');
  return entry;
}

check('દરેક ચાલતા ઇનલાઇન બ્લોકનો hash policy માં છે', () => {
  const want = hashList(html);
  const have = new Set(shippedHashes());
  const missing = want.filter((h) => !have.has(h));
  if (missing.length) {
    throw new Error(missing.length + ' બ્લોકનો hash ખૂટે છે (એ સ્ક્રિપ્ટ CSP હેઠળ ચાલશે નહીં) — ' +
      '`npm run csp:hashes` ચલાવો. પહેલા: ' + missing.slice(0, 3).join(', '));
  }
});

check('policy માં વધારાનું hash નથી', () => {
  const want = new Set(hashList(html));
  const extra = shippedHashes().filter((h) => !want.has(h));
  if (extra.length) {
    throw new Error(extra.length + ' hash કોઈ બ્લોક સાથે મેળ ખાતું નથી (બ્લોક બદલાયો કે કાઢી નાખ્યો) — ' +
      '`npm run csp:hashes` ચલાવો. પહેલા: ' + extra.slice(0, 3).join(', '));
  }
});

check('યાદી ક્રમમાં ને અનન્ય છે (બે વાર ચલાવો તો ફાઇલ ન બદલાય)', () => {
  const list = shippedHashes();
  if (new Set(list).size !== list.length) throw new Error('એક જ hash બે વાર છે');
  const sorted = [...list].sort();
  if (JSON.stringify(sorted) !== JSON.stringify(list)) {
    throw new Error('યાદી ક્રમમાં નથી — દર વખતે ફાઇલ અલગ દેખાશે, ને diff નકામો થશે');
  }
  for (const h of list) {
    if (!/^'sha256-[A-Za-z0-9+/]{43}='$/.test(h)) throw new Error('ખોટા આકારનો hash: ' + h);
  }
});

check('hash ગણતરી બ્રાઉઝર જેવી જ છે (નમૂનાઓ પર)', () => {
  /* એક જાણીતો digest — ગણતરી બદલાય તો આ તરત પકડે. */
  if (hashOf('console.log(1)') !== 'sha256-' + require('crypto').createHash('sha256').update('console.log(1)').digest('base64')) {
    throw new Error('hashOf() એ સાદો sha256 નથી આપતું');
  }
  const skipped = inlineBlocks(
    '<script src="./x.js"></script>' +
    '<script type="application/json">{"a":1}</script>' +
    '<script>  </script>' +
    '<script>go()</script>'
  );
  if (skipped.length !== 1 || skipped[0].body.trim() !== 'go()') {
    throw new Error('src/json/ખાલી બ્લોક છોડવાનો નિયમ બગડ્યો: ' + JSON.stringify(skipped.map((b) => b.body)));
  }
});

check('દરેક બ્લોક એક અલગ ઓળખ ધરાવે (બે બ્લોક એક જ hash ન હોય)', () => {
  const bodies = inlineBlocks(html);
  const seen = new Map();
  const clashes = [];
  for (const block of bodies) {
    const h = hashOf(block.body);
    if (seen.has(h)) clashes.push(h);
    else seen.set(h, block.offset);
  }
  if (clashes.length) throw new Error('એક જ લખાણવાળા બે બ્લોક: ' + clashes.join(', '));
});

check('જે hash policy માં છે એ જ meta માં છે (બે યાદી અલગ ન પડે)', () => {
  /* આ ભૂલ એક વાર ખરેખર થઈ હતી: લેજરમાં નવાં hash લખાયાં, મેટામાં જૂનાં રહી ગયાં.
     લેજર સાચું દેખાયું ને દરેક ટેસ્ટ પાસ થયો — પણ બ્રાઉઝર એ બે બ્લોક ચલાવે જ નહીં.
     એટલે ફાઇલ, લેજર ને મેટા — ત્રણેયને એક જ જગ્યાએ સરખાવીએ. */
  const meta = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/i.exec(html);
  if (!meta) throw new Error('CSP meta નથી');
  const scriptSrc = meta[1].split(';').map((x) => x.trim()).find((x) => /^script-src\b/.test(x));
  if (!scriptSrc) throw new Error("meta માં script-src નથી");
  const inMeta = scriptSrc.split(/\s+/).filter((t) => /^'sha256-/.test(t)).map((t) => t.slice(1, -1)).sort();
  const inLedger = shippedHashes().map((t) => t.replace(/^'|'$/g, '')).sort();
  const actual = hashList(html).map((t) => t.replace(/^'|'$/g, '')).sort();
  const missingFromMeta = actual.filter((h) => inMeta.indexOf(h) < 0);
  const staleInMeta = inMeta.filter((h) => actual.indexOf(h) < 0);
  if (missingFromMeta.length || staleInMeta.length) {
    throw new Error('meta ને ફાઇલ સાથે મેળ નથી — ' + missingFromMeta.length + ' hash ખૂટે છે ને ' +
      staleInMeta.length + ' જૂનાં છે. `npm run csp:hashes` ચલાવો');
  }
  if (inMeta.length !== inLedger.length) {
    throw new Error('meta માં ' + inMeta.length + ' hash, લેજરમાં ' + inLedger.length +
      ' — `npm run csp:hashes` ચલાવો');
  }
});

for (const c of checks) {
  try { c.fn(); console.log('  \u2713 ' + c.name); }
  catch (e) { console.log('  \u2717 ' + c.name + '\n      ' + e.message); process.exitCode = 1; }
}
if (!process.exitCode) {
  console.log('\n\u2713 CSP hashes: ' + shippedHashes().length + ' બ્લોક, ફાઇલ સાથે બરાબર');
}
