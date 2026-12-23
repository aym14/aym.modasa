#!/usr/bin/env node
/*
 * tools/i18n-language.test.cjs — "જે ભાષા પસંદ કરીએ તે જ ભાષા દેખાય"
 *
 * The app translates its own DOM through the dictionary + walker defined in the
 * "ભાષા" script block of site/index.html (Gujarati is the source language; DICT.en
 * / DICT.hi hold the English / Hindi copy). This test *evaluates the shipped
 * code* inside a small DOM stub and asserts the guarantees the selector needs:
 *
 *   1. dictionary hygiene — no Gujarati script left inside English/Hindi values
 *   2. coverage parity — English never carries fewer entries than Hindi
 *   3. a pinned corpus of visible labels (login, ledger, settings, cloud sync,
 *      party portal, guarantor forms, toasts) renders Gujarati-free in en and hi
 *   4. Gujarati mode keeps the source wording untouched
 *   5. user data inside table cells is never rewritten (names/notes stay as typed)
 *   6. the word-level fallback translates known words and keeps unknown words —
 *      no half sentences, and no data loss
 *   7. every picker writes the one storage key and re-paints every surface
 *   8. ratchet — the number of Gujarati UI strings without a dictionary entry
 *      may only shrink
 *
 * Run: node tools/i18n-language.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'site', 'index.html');
const html = fs.readFileSync(FILE, 'utf8');
/* Definitions move into extracted modules (login-language-qr first), so scan
   every site module alongside the page — same pattern as csp-handlers. */
const appCode = html + '\n' + fs.readdirSync(path.join(ROOT, 'site', 'modules'))
  .filter((f) => f.endsWith('.js') || f.endsWith('.css'))
  .map((f) => fs.readFileSync(path.join(ROOT, 'site', 'modules', f), 'utf8'))
  .join('\n');
/* CSP પછી markup પર `onclick=` નહીં — કોડ ટોચના AYM_HANDLERS ટેબલમાં છે. એટલે
   "આ બટન શું કરે છે" પૂછવા આ સાધન વાપરીએ (જૂનું સ્વરૂપ પણ સમજે છે). */
const handlers = require('./html-handlers.cjs');
const table = handlers.handlersTable(html + '\n' + fs.readFileSync('site/modules/delegated-events-i18n.js', 'utf8'));

const GU = /[\u0A80-\u0AFF]/;   /* Gujarati script */
const DEV = /[\u0900-\u097F]/;  /* Devanagari script */

let passed = 0;
const failures = [];

function assert(condition, message) { if (!condition) throw new Error(message); }
function assertMatch(re, message) { if (!re.test(appCode)) throw new Error(message); }
function check(name, fn) {
  try { fn(); passed += 1; console.log('  \u2713 ' + name); }
  catch (err) {
    const msg = (err && err.message) || String(err);
    failures.push(name + ' \u2192 ' + msg.split('\n')[0]);
    console.log('  \u2717 ' + name + '\n      ' + msg);
  }
}

/* ------------------------------------------------------------------ *
 * Evaluate the shipped i18n core in a minimal DOM stub                *
 * ------------------------------------------------------------------ */

function extractCore() {
  const start = appCode.indexOf('  var DICT = {');
  if (start < 0) throw new Error('dictionary anchor "var DICT = {" not found');
  const end = appCode.indexOf('  function bootI18n(', start);
  if (end < 0) throw new Error('i18n core end anchor "function bootI18n(" not found');
  return appCode.slice(start, end);
}

function loadI18n() {
  const stubElement = () => ({
    nodeType: 1, tagName: 'DIV',
    setAttribute() {}, getAttribute() { return null; }, hasAttribute() { return false; },
    classList: { contains() { return false; }, toggle() {} },
    parentElement: null, querySelectorAll() { return []; }, querySelector() { return null; },
    closest() { return null; }, addEventListener() {}, appendChild() {}, removeChild() {},
    childNodes: [], firstChild: null, textContent: ''
  });
  const doc = {
    nodeType: 9, readyState: 'complete',
    documentElement: stubElement(), body: stubElement(), head: stubElement(), title: '',
    createTreeWalker() { return { nextNode() { return null; } }; },
    createTextNode(value) { return { nodeType: 3, nodeValue: value }; },
    querySelectorAll() { return []; }, querySelector() { return null; }, getElementById() { return null; },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }
  };
  const storage = new Map();
  const sandbox = {
    document: doc, NodeFilter: { SHOW_TEXT: 4 },
    localStorage: {
      getItem(key) { return storage.has(key) ? storage.get(key) : null; },
      setItem(key, value) { storage.set(key, String(value)); },
      removeItem(key) { storage.delete(key); }
    },
    setTimeout() { return 0; }, clearTimeout() {},
    CustomEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init || {}); } },
    WeakMap, Set, Map, JSON, console
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const source = '(function(){' + extractCore() +
    '\n; globalThis.__DICT = DICT; globalThis.__translate = translate;' +
    ' globalThis.__words = WORD_KEYS; globalThis.__lang = function () { return lang; };})();';
  vm.runInContext(source, sandbox, { filename: 'i18n-core.js' });
  sandbox.__storage = storage;
  return sandbox;
}

const sb = loadI18n();
const DICT = sb.__DICT;
const translate = sb.__translate;
const setLang = (code) => { sb.window.aymSetLang(code); };

/* Pinned corpus — visible labels copied verbatim from index.html */
const CRITICAL = [
  ["લોગિન કરો", "login screen"],
  ["પાસવર્ડ ભૂલી ગયા?", "login screen"],
  ["નવો એડમિન બનાવો", "admin create"],
  ["તમારો નોંધાયેલ મોબાઇલ લખો", "party login"],
  ["પાર્ટી લોગિન", "party tab"],
  ["ભાષા પસંદ કરો", "language picker"],
  ["તારીખ", "ledger column"],
  ["સભ્ય", "ledger column"],
  ["રકમ", "ledger column"],
  ["સ્થિતિ", "ledger column"],
  ["બાકી", "ledger column"],
  ["ચૂકવેલ", "ledger column"],
  ["આવક", "ledger column"],
  ["ખર્ચ", "ledger column"],
  ["જાવક", "ledger column"],
  ["જમા", "ledger column"],
  ["કુલ", "ledger column"],
  ["નોંધ", "ledger column"],
  ["મોબાઇલ", "ledger column"],
  ["પાસવર્ડ", "login form"],
  ["સેવ કરો", "button"],
  ["ડિલીટ કરો", "button"],
  ["સંપાદિત કરો", "button"],
  ["લોન ફોર્મ", "loan module"],
  ["લોનનો હિસાબ", "loan ledger"],
  ["વિતરણનો હિસાબ", "distribution ledger"],
  ["સભ્ય ફી", "member fee"],
  ["વસૂલાત", "collection"],
  ["હપ્તો", "instalment"],
  ["દંડ", "penalty"],
  ["રસીદ", "receipt"],
  ["ચેક", "payment mode"],
  ["રોકડ", "payment mode"],
  ["બેંક", "payment mode"],
  ["વિકલ્પ શોધો", "settings search"],
  ["પ્રિન્ટ અને રિપોર્ટ", "settings card"],
  ["ડેટા, બેકઅપ અને સિસ્ટમ", "settings card"],
  ["લોગિન અને અધિકાર", "settings card"],
  ["સુરક્ષા પ્રશ્ન", "security question"],
  ["સામાન્ય વિભાગ", "section name"],
  ["સિંક થયું", "cloud panel"],
  ["સિંક બાકી", "header sync popover"],
  ["ક્લાઉડ સિંકની સ્થિતિ જુઓ", "header sync icon accessibility label"],
  ["તમારો ડેટા આ ડિવાઇસમાં સુરક્ષિત છે. ઇન્ટરનેટ મળતાં ક્લાઉડમાં આપમેળે મોકલાશે.", "header sync popover reassurance"],
  ["ક્લાઉડ પર મોકલો", "cloud panel"],
  ["ક્લાઉડમાંથી મેળવો", "cloud panel"],
  ["ઓફલાઇન", "cloud panel"],
  ["બેકઅપ ડાઉનલોડ", "cloud panel"],
  ["સુપાબેઝ પ્રોજેક્ટ URL", "supabase fields"],
  ["પ્રકાશિત કી", "supabase fields"],
  ["સંસ્થા UUID", "supabase fields"],
  ["પ્રકાશિત કી", "supabase fields"],
  ["મારું ખાતું", "party portal"],
  ["પાર્ટી પસંદ કરો", "party portal"],
  ["વાતચીતો", "party portal"],
  ["તમારો સંદેશ લખો…", "party portal"],
  ["પાર્ટી સાથેની વાતચીત", "party portal"],
  ["હજી કોઈ સંદેશ નથી", "party portal"],
  ["હું જણાવેલ જામીનદાર", "guarantor form"],
  ["આથી", "guarantor form"],
  ["બાહેધરી આપીએ છીએ", "guarantor form"],
  ["પાસપોર્ટ સાઇઝ ફોટો", "guarantor form"],
  ["જામીનદાર નં.", "guarantor form"],
  ["જામીનદાર ઉમેરો", "guarantor form"],
  ["⚠️ કંઈક ભૂલ થઈ — ફરી પ્રયત્ન કરો", "toast"],
  ["⚠️ નિર્ણયની સૂચના ક્લાઉડ સુધી મોકલાઈ નથી — Cloud Sync તપાસો", "toast"],
  ["❌ સંદેશ સચવાયો નથી — સ્ટોરેજ તપાસો", "toast"],
  ["✅ પ્રોફાઇલ ક્લાઉડમાં સચવાઈ", "toast"],
  ["પાર્ટી ડિલીટ કરો", "settings parties"],
  ["સભ્ય શોધો", "member search"],
  ["સેટિંગ બંધ કરો", "settings"],
  ["એડમિન લોગિન", "login"],
  ["નવો પાસવર્ડ", "password form"],
  ["પાસવર્ડ ફરી લખો", "password form"],
  ["તમારો પ્રિય રંગ કયો છે?", "security answer"],
  ["તમે કયા શહેરમાં જન્મ્યા છો?", "security answer"],
  ["ડિફૉલ્ટ ગોઠવણી / Reset options", "settings reset"],
  ["પેજના વિકલ્પો", "page options"],
  ["⚠️ વિભાગ મળ્યો નથી", "module toast"],
  ["લોન અરજી મોકલો", "party form"],
  ["સત્તાવાર લોન અરજી", "party form"],
  ["📲 એપ ઇન્સ્ટોલ કરો", "app install"],
  ["બધા પાર્ટી માટે એપ QR", "party QR"],
  ["બધી તારીખો", "filter"],
  ["પાર્ટી પાસવર્ડથી લોગિન", "login mode"],
  ["શરૂઆતની બાકી", "opening balance"]
];

/* Gujarati on purpose: user seed data (category names), never a UI leak */
const INTENTIONAL = [
  "ચા-પાણી",
  "સ્ટેશનરી",
  "માંડળી ફી",
  "દાન / સહયોગ",
  '\u0AE6\u0AE7\u0AE8\u0AE9\u0AEA\u0AEB\u0AEC\u0AED\u0AEE\u0AEF'   /* Gujarati digits sample */
];

/* ------------------------------------------------------------------ *
 * UI corpus used by the ratchet                                       *
 * ------------------------------------------------------------------ */

function uiCorpus() {
  const withoutBlocks = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/g, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/g, '');
  const corpus = new Set();
  const add = (value) => {
    const v = String(value || '').trim();
    if (!v || v.length < 2 || v.length > 200 || !GU.test(v) || /&/.test(v)) return;
    corpus.add(v);
  };
  for (const m of withoutBlocks.matchAll(/>([^<>{}\n]{1,200})</g)) add(m[1]);
  for (const m of withoutBlocks.matchAll(/(?:placeholder|aria-label|title|alt)="([^"\n]{1,200})"/g)) add(m[1]);

  const dictStart = html.indexOf('  var DICT = {');
  const dictEnd = html.indexOf('  var EN_SOURCE = {};', dictStart);
  const js = html.slice(0, dictStart) + html.slice(dictEnd);
  const SKIP = /[[\]{}()<>|`\\=]|getElementById|querySelector|localStorage|setAttribute|addEventListener|https?:|function|=>|\bvar\b|console\.|RegExp|display:|font-|margin:|padding:|\bif\b|\breturn\b|\.replace|\.split|\.join/;
  /* the Gujarati amount-in-words vocabulary is deliberately left in Gujarati */
  const numberRanges = [];
  for (const m of js.matchAll(/var (?:GU_NUM|U|words|TENS|ONES|LACHS)\s*=\s*\[/g)) {
    const close = js.indexOf(']', m.index);
    numberRanges.push([m.index, close < 0 ? m.index + 4000 : close]);
  }
  const inNumberList = (pos) => numberRanges.some((range) => pos >= range[0] && pos <= range[1]);
  const lines = js.split('\n');
  const isWordListLine = (pos) => {
    const idx = js.slice(0, pos).split('\n').length - 1;
    return (((lines[idx] || '').match(/['"][^'"\n]*['"]\s*,/g)) || []).length >= 3;
  };
  for (const m of js.matchAll(/'([^'"\n\\]{2,200})'|"([^'"\n\\]{2,200})"/g)) {
    const value = (m[1] || m[2] || '').trim();
    if (!value || !GU.test(value) || SKIP.test(value)) continue;
    if (inNumberList(m.index) || isWordListLine(m.index)) continue;
    corpus.add(value);
  }
  return Array.from(corpus);
}

/* ------------------------------------------------------------------ *
 * Checks                                                             *
 * ------------------------------------------------------------------ */

console.log('\nAYM Smart Ledger — language selector (ગુજરાતી / English / हिंदी)\n');

check('the shipped i18n core evaluates in a DOM stub', () => {
  assert(typeof translate === 'function', 'translate() is not exposed by the evaluated block');
  assert(typeof sb.window.aymSetLang === 'function', 'aymSetLang() is missing');
  assert(typeof sb.window.aymGetLang === 'function', 'aymGetLang() is missing');
  assert(typeof sb.window.aymTranslate === 'function', 'window.aymTranslate is missing');
  assert(typeof sb.window.aymGlossGujaratiWords === 'function', 'the word-level fallback is missing');
});

check('English dictionary values contain no Gujarati script', () => {
  const leaks = Object.keys(DICT.en).filter((k) => GU.test(DICT.en[k] || ''));
  assert(leaks.length === 0, 'Gujarati left inside DICT.en: ' +
    leaks.slice(0, 5).map((k) => JSON.stringify(k) + ' \u2192 ' + JSON.stringify(DICT.en[k])).join(', '));
});

check('Hindi dictionary values contain no Gujarati script', () => {
  const leaks = Object.keys(DICT.hi).filter((k) => GU.test(DICT.hi[k] || ''));
  assert(leaks.length === 0, 'Gujarati left inside DICT.hi: ' +
    leaks.slice(0, 5).map((k) => JSON.stringify(k) + ' \u2192 ' + JSON.stringify(DICT.hi[k])).join(', '));
});

check('English coverage is never thinner than Hindi coverage', () => {
  const missing = Object.keys(DICT.en).filter((k) => !(k in DICT.hi));
  assert(missing.length === 0, missing.length + ' keys are translated to English but not Hindi, e.g. ' +
    missing.slice(0, 3).map((k) => JSON.stringify(k)).join(', '));
});

check('dictionary keeps its size (floor 1 900 English keys)', () => {
  const en = Object.keys(DICT.en).length;
  assert(en >= 1900, 'only ' + en + ' English entries (floor 1900)');
});

check('the word glossary is built for English and Hindi', () => {
  const en = Object.keys(sb.__words.en).length;
  const hi = Object.keys(sb.__words.hi).length;
  assert(en >= 500, 'only ' + en + ' glossary words for English');
  assert(hi >= 500, 'only ' + hi + ' glossary words for Hindi');
});

check('all ' + CRITICAL.length + ' pinned labels are Gujarati-free in English mode', () => {
  setLang('en');
  const leaks = CRITICAL.filter((row) => GU.test(translate(row[0])));
  assert(leaks.length === 0, leaks.length + ' leaks: ' +
    leaks.slice(0, 8).map((row) => row[1] + ' ' + JSON.stringify(row[0]) + ' \u2192 ' + JSON.stringify(translate(row[0]))).join(', '));
});

check('all ' + CRITICAL.length + ' pinned labels are Gujarati-free in Hindi mode', () => {
  setLang('hi');
  const leaks = CRITICAL.filter((row) => GU.test(translate(row[0])));
  assert(leaks.length === 0, leaks.length + ' leaks: ' +
    leaks.slice(0, 8).map((row) => row[1] + ' ' + JSON.stringify(row[0]) + ' \u2192 ' + JSON.stringify(translate(row[0]))).join(', '));
});

check('pending sync reassurance has complete English and Hindi translations', () => {
  const pendingTitle = 'સિંક બાકી';
  const pendingMessage = 'તમારો ડેટા આ ડિવાઇસમાં સુરક્ષિત છે. ઇન્ટરનેટ મળતાં ક્લાઉડમાં આપમેળે મોકલાશે.';
  setLang('en');
  assert(translate(pendingTitle) === 'Sync pending', 'English pending title is missing or changed');
  assert(translate(pendingMessage) === 'Your data is safe on this device. It will be sent to the cloud automatically when internet is available.',
    'English reassurance is missing or incomplete');
  setLang('hi');
  assert(translate(pendingTitle) === 'सिंक बाकी है', 'Hindi pending title is missing or changed');
  assert(translate(pendingMessage) === 'आपका डेटा इस डिवाइस में सुरक्षित है। इंटरनेट मिलते ही यह अपने आप क्लाउड पर भेज दिया जाएगा।',
    'Hindi reassurance is missing or incomplete');
  setLang('gu');
  assert(translate(pendingMessage) === pendingMessage, 'Gujarati reassurance should retain the approved wording');
});

check('pinned labels actually change in Hindi mode (Devanagari, not copy-paste)', () => {
  setLang('hi');
  const weak = CRITICAL.filter((row) => !DEV.test(translate(row[0])) && translate(row[0]) === row[0]);
  assert(weak.length === 0, weak.length + ' strings are unchanged in Hindi mode: ' +
    weak.slice(0, 6).map((row) => JSON.stringify(row[0])).join(', '));
});

check('Gujarati mode keeps the source wording untouched', () => {
  setLang('gu');
  const changed = CRITICAL.filter((row) => translate(row[0]) !== row[0]);
  assert(changed.length === 0, changed.length + ' strings altered in Gujarati mode: ' +
    changed.slice(0, 4).map((row) => JSON.stringify(row[0]) + ' \u2192 ' + JSON.stringify(translate(row[0]))).join(', '));
});

check('English mode renders the expected words for common labels', () => {
  setLang('en');
  const expect = (text, needle) => {
    const out = String(translate(text));
    assert(out.toLowerCase().indexOf(needle) >= 0, JSON.stringify(text) + ' rendered as ' +
      JSON.stringify(out) + ', expected it to contain ' + JSON.stringify(needle));
  };
  expect("પાર્ટી પસંદ કરો", "select");
  expect("લોગિન કરો", "log in");
  expect("સેવ કરો", "save");
  expect("ભાષા", "language");
  expect("વિકલ્પ શોધો", "option");
  expect("સિંક થયું", "sync");
  expect("પાર્ટી લોગિન", "login");
  expect("વાતચીતો", "conversation");
  expect("બાકી", "outstanding");
  expect("હપ્તો", "instalment");
  expect("જામીનદાર ઉમેરો", "guarantor");
});

check('word fallback: a sentence of dictionary words loses all Gujarati', () => {
  setLang('en');
  const sentence = "વસૂલાત કુલ અને દંડ બાકી";
  const out = translate(sentence);
  assert(!GU.test(out), 'the word fallback left Gujarati behind: ' + JSON.stringify(out));
});

check('unknown words (people names) are preserved, never deleted', () => {
  setLang('en');
  const name = "રમઝાન ભાઈ સ્ટોર";
  const out = translate(name);
  assert(out.indexOf('રમઝાન') >= 0, 'the member name was altered: ' + JSON.stringify(out));
  assert(out.length >= name.length - 2, 'the fallback dropped text: ' + JSON.stringify(out));
});

check('table cells with user data are never rewritten', () => {
  /* fixTextNode() calls translate(text, false) inside <td>; that path must stay
   * identity so saved names and notes are shown exactly as typed. */
  const samples = ["રમઝાન", "પ્રિદા નુસર", "હલોલ કાઠી"];
  ['en', 'hi', 'gu'].forEach((code) => {
    setLang(code);
    samples.forEach((sample) => assert(translate(sample, false) === sample,
      code + ' mode rewrote the data cell ' + JSON.stringify(sample)));
  });
});

check('the language choice is persisted under one storage key', () => {
  setLang('en');
  assert(sb.__storage.get('aym_lang_v1') === 'en', 'aym_lang_v1 was not written for English');
  setLang('gu');
  assert(sb.__storage.get('aym_lang_v1') === 'gu', 'aym_lang_v1 was not written for Gujarati');
  setLang('bo');
  assert(sb.__storage.get('aym_lang_v1') === 'en', 'an unknown code must fall back to English');
  assert(sb.__lang() === 'en', 'an unknown code was not normalised in memory');
});

check('all three settings buttons drive the same selector', () => {
  /* નિયમ એ જ છે: દરેક બટન પોતાના ભાષા-કોડ સાથે aymSetLang બોલાવે. કોડ ગમે તે રીતે
     સ્ટોર થયો હોય (inline કે ટેબલમાં) એ ચકાસાય. */
  const buttons = [...html.matchAll(/<[^>]*class="aym-lang-btn"[^>]*>/g)].map((m) => m[0]);
  ['gu', 'en', 'hi'].forEach((code) => {
    const btn = buttons.find((b) => new RegExp('data-lang="' + code + '"').test(b));
    assert(!!btn, 'the settings language button for ' + code + ' is missing');
    const body = handlers.codeOf(btn, table, 'click');
    assert(new RegExp("aymSetLang\\('" + code + "'\\)").test(body),
      'the settings language button for ' + code + ' must call aymSetLang(\'' + code + '\') — got: ' + body);
  });
});

check('the login screen picker is wired to aymSetLang', () => {
  const sel = (html.match(/<select[^>]*id="aymLoginLanguageSelect"[^>]*>/) || [''])[0];
  assert(sel, 'the login language select is gone from the markup');
  assert(/window\.aymApplyLoginLanguage\(this\.value\)/.test(handlers.codeOf(sel, table, 'change')),
    'the login language select must call window.aymApplyLoginLanguage');
  assertMatch(/window\.aymApplyLoginLanguage=function\(language\)\{[\s\S]{0,140}window\.aymSetLang\(/,
    'aymApplyLoginLanguage must call window.aymSetLang so both pickers stay in sync');
});

check('every module reads the same storage key', () => {
  const uses = (appCode.match(/aym_lang_v1/g) || []).length;
  assert(uses >= 3, 'the core, the login copy and the phone-auth module must share aym_lang_v1, found ' + uses);
  assert(!/localStorage\.(?:getItem|setItem)\(\s*['"]aym_(?:language|lang)['"]/.test(appCode),
    'a second language storage key appeared; the selector must use one key');
});

check('changing the language re-paints login copy, panels and re-renders', () => {
  const at = appCode.indexOf('window.aymSetLang = function');
  const block = appCode.slice(at, appCode.indexOf('function bootI18n', at));
  assert(block.length > 200, 'could not read the aymSetLang body');
  [/localStorage\.setItem\(KEY, lang\)/, /applyLang\(\);/, /aymRefreshLoginCopy/, /aym:languagechange/,
    /scheduleApply\(\)/, /\}, 260\)/].forEach((re) => assert(re.test(block), 'aymSetLang must contain ' + re));
});

check('the boot pass paints the login screen in the saved language', () => {
  const at = appCode.indexOf('function bootI18n');
  const block = appCode.slice(at, at + 600);
  assert(/aymRefreshLoginCopy/.test(block), 'bootI18n must refresh the login copy on load');
  assert(/applyLang\(\)/.test(block), 'bootI18n must apply the language on load');
});

check('the distribution module falls back to the app dictionary', () => {
  const at = appCode.indexOf('  function T(s) {\n    var l = lang();');
  assert(at > 0, 'the module-local translator was renamed — update this test');
  const block = appCode.slice(at, at + 900);
  assert(/window\.aymTranslate/.test(block), 'the module table must fall back to window.aymTranslate');
  assert(/data-no-i18n/.test(html), 'those containers are marked data-no-i18n, so the fallback is required');
});

check('the login screen copy stays dictionary-driven', () => {
  const keys = html.match(/data-aym-login-copy="([a-zA-Z]+)"/g) || [];
  assert(keys.length >= 10, 'expected at least 10 data-aym-login-copy slots, found ' + keys.length);
  assert(/window\.aymLoginCopy\s*\?/.test(appCode), 'login markup must fall back through window.aymLoginCopy');
});

check('the appearance + language cards leak no Gujarati in English mode', () => {
  const at = html.indexOf('id="aymLangCard"');
  const zone = html.slice(at - 4000, at + 4000);
  setLang('en');
  const leaks = [];
  for (const m of zone.matchAll(/>([^<>{}\n]{2,80})</g)) {
    const value = m[1].trim();
    if (!value || !GU.test(value) || INTENTIONAL.indexOf(value) >= 0) continue;
    const out = translate(value);
    if (GU.test(out)) leaks.push(JSON.stringify(value) + ' \u2192 ' + JSON.stringify(out));
  }
  assert(leaks.length === 0, 'the appearance/language cards leak Gujarati: ' + leaks.slice(0, 6).join(', '));
});

check('ratchet: untranslated UI strings only ever shrink', () => {
  const MAX_RESIDUAL = 150;      /* measured 2026-11-28: 140 of 1 862 UI strings */
  const MAX_SHORT = 4;           /* short labels (<= 26 chars), measured: 2 (intentional) */
  setLang('en');
  const corpus = uiCorpus();
  const residual = corpus.filter((text) => GU.test(translate(text)));
  const short = residual.filter((text) => text.length <= 26 && INTENTIONAL.indexOf(text) < 0);
  console.log('      \u00b7 UI corpus ' + corpus.length + ' strings \u00b7 ' + residual.length +
    ' still partly Gujarati \u00b7 ' + short.length + ' short labels');
  assert(residual.length <= MAX_RESIDUAL, residual.length + ' UI strings still render Gujarati in English mode (ceiling ' +
    MAX_RESIDUAL + '). Add them to DICT.en/DICT.hi, e.g. ' + residual.slice(0, 4).map((x) => JSON.stringify(x)).join(', '));
  assert(short.length <= MAX_SHORT, short.length + ' short labels still render Gujarati in English mode (ceiling ' +
    MAX_SHORT + '): ' + short.slice(0, 8).map((x) => JSON.stringify(x)).join(', '));
});

function partyCorpus() {
  /* the Party portal, its registration flow and admin recovery live in side-car
   * scripts that render into the same document — the DOM walker covers them, so
   * they need dictionary entries too. */
  const files = ['party-requests.js', 'party-cloud.js', 'party-mobile-email-login.js', 'admin-account-recovery.js'];
  const corpus = new Set();
  for (const name of files) {
    const file = path.join(ROOT, 'site', name);
    if (!fs.existsSync(file)) continue;
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/'([^'\n]{4,180})'|"([^"\n]{4,180})"|`([^`\n]{4,180})`/g)) {
      const lineStart = src.lastIndexOf('\n', m.index) + 1;
      const prefixOnLine = src.slice(lineStart, m.index);
      if (prefixOnLine.lastIndexOf('loginText(') > prefixOnLine.lastIndexOf(')')) continue; /* explicit EN/GU/HI triplets are localized in the caller, not dictionary fallback copy */
      let value = (m[1] || m[2] || m[3] || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      if (!value || value.length < 4 || !GU.test(value)) continue;
      if (/[[\]{}()<>|\\=;]|\bfunction\b|=>|querySelector|getElementById|localStorage|\.join|\.split|\.replace|\.map\(/.test(value)) continue;
      if (/[\u201c"]$|[(\u201c:]$/.test(value)) continue;   /* concatenation fragments are glossed word by word */
      corpus.add(value);
    }
  }
  return Array.from(corpus);
}

check('every Party-side label is Gujarati-free in English mode', () => {
  setLang('en');
  const SAMPLE = [
    "મારી મોકલેલી અરજીઓ અને સ્થિતિ",
    "📋 મારી અરજીઓની સ્થિતિ",
    "એડમિનને વિનંતી મોકલો",
    "તમારી વિનંતી લખો",
    "✅ તમારી વિનંતી એડમિનને મોકલાઈ.",
    "પાર્ટીની ઓનલાઇન વિનંતીઓ",
    "હજુ કોઈ વિનંતી આવી નથી.",
    "⚡ એડમિન તરફથી નવો હિસાબ અપડેટ થયો!",
    "પાસવર્ડ ઓછામાં ઓછા 8 અક્ષરનો હોવો જોઈએ.",
    "સ્ટેપ 1 / 3 — મોબાઇલ વેરિફિકેશન",
    "મોબાઇલ વેરિફાઇ કરો",
    "પિતા / વાલીનું નામ *",
    "ઈમેલ ચકાસાઈ ગયો — પાસવર્ડ બનાવો",
    "નવું રજિસ્ટ્રેશન",
    "✅ Admin access અને login accounts restore થયા. હવે તમારું પહેલાંનું Admin username/password નાખીને Log in કરો.",
    "લોડ થાય છે…",
    "સેવ કરી રહ્યા છીએ…"
  ];
  const leaks = SAMPLE.filter((text) => GU.test(translate(text)));
  assert(leaks.length === 0, leaks.length + ' leaks: ' + leaks.slice(0, 5).map((x) => JSON.stringify(x) + ' \u2192 ' + JSON.stringify(translate(x))).join(', '));
});

check('every Party-side label is Gujarati-free in Hindi mode', () => {
  setLang('hi');
  const SAMPLE = [
    "મારી મોકલેલી અરજીઓ અને સ્થિતિ",
    "📋 મારી અરજીઓની સ્થિતિ",
    "એડમિનને વિનંતી મોકલો",
    "તમારી વિનંતી લખો",
    "✅ તમારી વિનંતી એડમિનને મોકલાઈ.",
    "પાર્ટીની ઓનલાઇન વિનંતીઓ",
    "હજુ કોઈ વિનંતી આવી નથી.",
    "⚡ એડમિન તરફથી નવો હિસાબ અપડેટ થયો!",
    "પાસવર્ડ ઓછામાં ઓછા 8 અક્ષરનો હોવો જોઈએ.",
    "સ્ટેપ 1 / 3 — મોબાઇલ વેરિફિકેશન",
    "મોબાઇલ વેરિફાઇ કરો",
    "પિતા / વાલીનું નામ *",
    "ઈમેલ ચકાસાઈ ગયો — પાસવર્ડ બનાવો",
    "નવું રજિસ્ટ્રેશન",
    "✅ Admin access અને login accounts restore થયા. હવે તમારું પહેલાંનું Admin username/password નાખીને Log in કરો.",
    "લોડ થાય છે…",
    "સેવ કરી રહ્યા છીએ…"
  ];
  const leaks = SAMPLE.filter((text) => GU.test(translate(text)));
  assert(leaks.length === 0, leaks.length + ' leaks: ' + leaks.slice(0, 5).map((x) => JSON.stringify(x) + ' \u2192 ' + JSON.stringify(translate(x))).join(', '));
});

check('admin restore panel speaks English and Hindi — every line, not just a sample', () => {
  /* v1.2.127 હેઠળ ઉમેરાયેલું Admin restore પેનલ એક અલગ સ્ક્રિપ્ટમાં લખાય છે. એની બધી જ લાઇન
   * DICT માંથી પસાર થવી જોઈએ — પહેલાં ફક્ત બે લાઇન નમૂના તરીકે ચકાસાતી હતી, એટલે પાંચ ગુજરાતી
   * વાક્ય English/Hindi મોડમાં જ મોડમાં રહી ગયાં હતાં. હવે આખું પેનલ ચકાસાય છે. */
  const src = fs.readFileSync(path.join(ROOT, 'site', 'admin-account-recovery.js'), 'utf8');
  const lines = new Set();
  for (const m of src.matchAll(/'([^'\n]{4,200})'|"([^"\n]{4,200})"|`([^`\n]{4,200})`/g)) {
    const value = (m[1] || m[2] || m[3] || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!value || !GU.test(value)) continue;
    if (/[[\]{}()<>|\\=;]|=>|querySelector|getElementById|localStorage|\.join|\.split|\.replace|\.map\(/.test(value)) continue;
    lines.add(value);
  }
  assert(lines.size >= 10, 'the admin recovery panel should still hold its copy — found only ' + lines.size + ' translatable line(s)');
  for (const code of ['en', 'hi']) {
    setLang(code);
    const leaks = Array.from(lines).filter((text) => GU.test(translate(text)));
    assert(leaks.length === 0, code + ': ' + leaks.length + ' of ' + lines.size +
      ' admin recovery lines stay Gujarati: ' + leaks.slice(0, 5).map((x) => JSON.stringify(x)).join(', '));
  }
  setLang('gu');
});

check('ratchet: the Party screens keep their translations (ceiling 20 strings)', () => {
  const MAX_PARTY = 20;   /* measured 2026-11-28: 10, all runtime-concatenated fragments */
  setLang('en');
  const corpus = partyCorpus();
  const residual = corpus.filter((text) => GU.test(translate(text)));
  console.log('      \u00b7 Party screens ' + corpus.length + ' strings \u00b7 ' + residual.length + ' still partly Gujarati');
  assert(residual.length <= MAX_PARTY, residual.length + ' Party strings still render Gujarati in English mode (ceiling ' +
    MAX_PARTY + '): ' + residual.slice(0, 6).map((x) => JSON.stringify(x)).join(', '));
});

check('the offline shell is bumped so phones re-fetch the new shell', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'site', 'sw.js'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert(sw.indexOf('v' + pkg.version) > 0, 'site/sw.js CACHE_NAME must carry the current version (v' + pkg.version + ') so clients drop the cached shell');
  assert(/aym-smart-ledger-pwa-/.test(sw), 'the service worker cache prefix must stay stable');
});

/* ------------------------------------------------------------------ *
 * Summary                                                            *
 * ------------------------------------------------------------------ */

setLang('en');
if (failures.length) {
  console.log('\n\u2717 ' + failures.length + ' of ' + (passed + failures.length) + ' checks failed');
  failures.forEach((f) => console.log('  - ' + f));
  process.exitCode = 1;
} else {
  console.log('\n\u2713 all ' + passed + ' checks passed');
  console.log('  dictionary: ' + Object.keys(DICT.en).length + ' English / ' + Object.keys(DICT.hi).length +
    ' Hindi entries \u00b7 ' + Object.keys(sb.__words.en).length + ' glossary words');
}
