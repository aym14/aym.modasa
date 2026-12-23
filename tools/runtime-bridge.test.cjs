#!/usr/bin/env node
/*
 * tools/runtime-bridge.test.cjs — `eval` વગર બ્લોક A/B એપના ખાનગી state સુધી પહોંચે છે
 *
 * આ એપ એક જ <script> નથી. PartyLink અને PartyOnboard પોતાના અલગ <script> માં
 * ચાલે છે, એટલે મુખ્ય સ્ક્રિપ્ટના `let` (entries, parties, customModules …) એમને
 * સીધા દેખાતા નથી. અગાઉ એ કામ `new Function(…eval…)` કરતું હતું; એ CSP સાથે મેળ
 * ખાતું નથી, અને એમાં ખોટું નામ આપો તો ફંક્શન પણ ચૂપચાપ બદલાઈ જતું.
 *
 * અહીં પકડાતી ત્રણ ભૂલો:
 *
 *   1. બ્લોકમાં G('x') કે SET('x') વપરાય પણ bridge માં 'x' ન હોય — તો એ ચૂપચાપ
 *      undefined / false બની જાય અને વાપરનારને ખબર ન પડે. (એ જ ભૂલે
 *      `SET(k, …)` વાળી લૂપમાં `customModules` ચૂકી જવાયું હતું: Party ફોન પર
 *      વિભાગો ગાયબ થઈ જાત, ને કોઈ error પણ ન આવતી.)
 *   2. બ્લોકમાં eval/new Function પાછું આવી જાય.
 *   3. ફંક્શન નામ ખરેખર લખી શકાય એવાં નામોની યાદીમાં ઘૂસી જાય.
 *
 * Run: node tools/runtime-bridge.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'site', 'index.html');
const html = fs.readFileSync(FILE, 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'registry.js'), 'utf8') + '</script>');

/* ટિપ્પણી કાઢી નાખો — ટિપ્પણીમાં 'eval' શબ્દ હોવો ગુનો નથી, કોડમાં હોવો ગુનો છે. */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

const code = stripComments(html + '\n' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aympoScript.js'), 'utf8') + '\n' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aymplScript.js'), 'utf8')) /* aympo + aymp blocks moved in slices 20, 22 */;

/* ---- bridge ની યાદીઓ વાંચો ---- */
function listOf(name) {
  const m = new RegExp('var ' + name + ' = \\{([\\s\\S]*?)\\n  \\};').exec(html);
  assert(m, 'site/index.html માં ' + name + ' મળ્યું નહીં — bridge છે ખરું?');
  const out = new Map();
  for (const line of m[1].split('\n')) {
    const hit = /^\s*([A-Za-z_$][\w$]*):\s*function\s*\(([^)]*)\)/.exec(line);
    if (hit) out.set(hit[1], hit[2].trim());
  }
  return out;
}

const READERS = listOf('READERS');
const WRITERS = listOf('WRITERS');

/* ---- બ્લોક A/B ના હેલ્પર કોલમાં વપરાતાં નામ ---- */
const used = new Set();
for (const m of code.matchAll(/\bG\(\s*'([A-Za-z_$][\w$]*)'/g)) used.add(['read', m[1]]);
for (const m of code.matchAll(/\bSET\(\s*'([A-Za-z_$][\w$]*)'/g)) used.add(['write', m[1]]);
for (const m of code.matchAll(/\bcall\(\s*'([A-Za-z_$][\w$]*)'/g)) used.add(['read', m[1]]);

/* ડાયનેમિક કી: [...].forEach(function(k){SET(k, …)}) — સ્ટેટિક grep આ ચૂકી જાય છે,
   એટલે જ ઉપરની યાદી પૂરતી નથી. દરેક લૂપની શાબ્દિક યાદી પણ ચકાસો. */
const dynamicWrites = [];
for (const m of code.matchAll(/\[([^\]]*)\]\.forEach\(function\s*\(\s*\w+\s*\)\s*\{\s*SET\(/g)) {
  for (const lit of m[1].matchAll(/'([A-Za-z_$][\w$]*)'/g)) dynamicWrites.push(lit[1]);
}

const checks = [];
function check(name, fn) { checks.push({ name, fn }); }

check('બ્લોકમાં વપરાતું દરેક વાંચન-નામ bridge માં છે', () => {
  const missing = [...used].filter(([kind, n]) => kind === 'read' && !READERS.has(n)).map(([, n]) => n);
  assert.deepStrictEqual(missing, [],
    'આ નામો G()/call() થી વંચાય છે પણ bridge માં નથી (ચૂપચાપ undefined આવશે): ' + missing.join(', '));
});

check('બ્લોકમાં વપરાતું દરેક લખાણ-નામ ખરેખર લખી શકાય છે', () => {
  const missing = [...used].filter(([kind, n]) => kind === 'write' && !WRITERS.has(n)).map(([, n]) => n);
  assert.deepStrictEqual(missing, [],
    'આ નામો SET() થી લખાય છે પણ bridge માં લખી શકાતાં નથી (ડેટા ચૂપચાપ ખોવાશે): ' + missing.join(', '));
});

check('ડાયનેમિક SET(k, …) વાળી લૂપની દરેક કી લખી શકાય છે', () => {
  assert(dynamicWrites.length > 0, 'ડાયનેમિક SET લૂપ મળી જ નહીં — આ ચેક નકામો બની ગયો છે, એને ઠીક કરો');
  const missing = dynamicWrites.filter((n) => !WRITERS.has(n));
  assert.deepStrictEqual(missing, [],
    'આ કી લૂપમાં લખાય છે પણ bridge માં લખી શકાતી નથી: ' + missing.join(', '));
});

check('બ્લોકમાં eval કે new Function પાછું નથી આવ્યું', () => {
  assert(!/\beval\s*\(/.test(code), "કોડમાં eval( છે — CSP માટે એ દૂર જ રહેવું જોઈએ");
  assert(!/new\s+Function\s*\(/.test(code), 'કોડમાં new Function( છે — eval જેટલું જ ખરાબ, CSP બ્લોક કરે છે');
});

/* READERS માં ડેટા-નામ પહેલાં છે અને ફંક્શન-નામ પછી, વચ્ચે સ્પષ્ટ નિશાની છે.
   એ નિશાની પરથી ફંક્શનનાં નામ કાઢીએ — એ જ નામ કદી લખી શકાય નહીં. */
const FUNCTION_NAMES = (() => {
  const block = /var READERS = \{([\s\S]*?)\n  \};/.exec(html)[1];
  const at = block.indexOf('ફંક્શન: પહેલેથી window પર છે');
  assert(at > -1, 'READERS માં ફંક્શન-જૂથની નિશાની મળી નહીં — એ ટિપ્પણી હટાવો તો આ ચેક નકામો થાય, એ સાથે ઠીક કરો');
  const names = new Set();
  for (const m of block.slice(at).matchAll(/^\s*([A-Za-z_$][\w$]*):\s*function/gm)) names.add(m[1]);
  return names;
})();

check('ફંક્શન નામ કદી લખી શકાય એવી યાદીમાં નથી', () => {
  assert(FUNCTION_NAMES.size >= 5, 'bridge માં ફંક્શન-નામ ઓછાં મળ્યાં: ' + FUNCTION_NAMES.size);
  const bad = [...FUNCTION_NAMES].filter((n) => WRITERS.has(n));
  assert.deepStrictEqual(bad, [],
    'આ નામ ફંક્શન છે પણ લખી શકાય છે — એ જ ભૂલે પહેલાં showToast બદલાઈ જતું: ' + bad.join(', '));
});

check('દરેક બ્લોક પોતાના <script> માંથી એ જ bridge વાપરે છે (stub નહીં)', () => {
  const stubs = (code.match(/var RT = window\.LedgerRuntime \|\|/g) || []).length;
  assert.strictEqual(stubs, 2, 'બે બ્લોકમાં બરાબર બે વાર RT ની જોડ હોવી જોઈએ, મળ્યું: ' + stubs);
  assert(/try \{ window\.LedgerRuntime = LedgerRuntime; \} catch \(_\) \{\}/.test(code),
    'bridge મુખ્ય સ્ક્રિપ્ટમાં window.LedgerRuntime પર મૂકાતું નથી — બંને બ્લોક stub પર જ ચાલશે અને ડેટા ખોવાશે');
});

for (const c of checks) {
  try { c.fn(); console.log('  \u2713 ' + c.name); }
  catch (e) { console.log('  \u2717 ' + c.name + '\n      ' + e.message); process.exitCode = 1; }
}
if (!process.exitCode) console.log('\n\u2713 runtime bridge: eval વગર બધાં નામ જોડાયેલાં છે');
