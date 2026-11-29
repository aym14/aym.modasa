#!/usr/bin/env node
/*
 * tools/markup-hygiene.test.cjs — "HTML ટૅગ એરર, ટૂટેલી CSS, અને એલાઇનમેન્ટ" સાફ કરેલું રહે છે
 *
 * આ એપ એક જ ફાઇલમાં રહે છે (site/index.html), અને એના મોટા ભાગના class નામ
 * JS માંથી બનતા હોય છે. એટલે "unused CSS" ના નામ કાઢી નાખવાનું જોખમી છે, પણ
 * જે ખરેખર ખોટું હતું એ બંધ કર્યું — અને એ પકડી રાખવા આ ચેક:
 *
 *   1. દરેક <button> પાસે explicit type છે (કોઈ ફોર્મમાં નથી, એટલે કંઈ submit થતું નહીં)
 *   2. દરેક password/KT field પાસે autocomplete છે (પાસવર્ડ મેનેજર + Enter નું વર્તન સ્પષ્ટ)
 *   3. દરેક <thead> નું <th> scope="col" રાખે છે (સ્ક્રીન-રીડર કઈ કોલમ એટલે સ્પષ્ટ)
 *   4. static markup માં કોઈ <img> નકામું (src વગર) નથી — JS ભરે એ પહેલાં 1×1 પ્લેસહોલ્ડર
 *   5. inline <span>/<label> ની અંદર <div>/<h3>/<p> નહીં — ત્રણ જગ્યાએ wrapper <div> કર્યો
 *   6. બે વાર પેસ્ટ થયેલી .aympa-* પ્રોફાઇલ-મોડલ CSS ની એક કોપી કાઢી નાખી
 *   7. બે byte-identical પરંતુ ક્યાંય લોડ ન થતી party-mobile-email-login-v8/v9 फाइલ હટાવી
 *
 * Run: node tools/markup-hygiene.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'site', 'index.html');
const html = fs.readFileSync(FILE, 'utf8');

/* Browsers end a <script> at the first "</script", exactly like this non-greedy match:
   the escaped "<\/script>" that JS strings carry does not end it. So the remainder is
   the markup the parser actually sees. */
const markup = html
  .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '\n')
  .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '\n');

let passed = 0;
const failures = [];
const checks = [];
function check(name, fn) { checks.push({ name, fn }); }
function assert(condition, message) { if (!condition) throw new Error(message); }

function tags(text, name) {
  const out = [];
  const re = new RegExp('<' + name + '\\b', 'gi');
  let m;
  while ((m = re.exec(text))) {
    const end = tagEnd(text, m.index);
    if (end < 0) break;
    out.push({ start: m.index, tag: text.slice(m.index, end + 1) });
  }
  return out;
}
function tagEnd(text, start) {
  let q = null;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '>') return i;
  }
  return -1;
}
const near = (list, re, what) => {
  const bad = list.filter((t) => !re.test(t.tag)).map((t) => t.tag.replace(/\s+/g, ' ').slice(0, 80));
  assert(bad.length === 0, bad.length + ' ' + what + ':\n        ' + bad.slice(0, 6).join('\n        '));
};

/* 1 ------------------------------------------------------------------ */
check('every <button> in the markup says what it does (type=…)', () => {
  near(tags(markup, 'button'), /\btype=/i, 'buttons are missing an explicit type (default = submit)');
});

/* 2 ------------------------------------------------------------------ */
check('every password / key field declares its autocomplete', () => {
  const pw = (html.match(/<input\b[^>]*type="password"[^>]*>/g) || []).filter((t) => !/autocomplete=/i.test(t));
  assert(pw.length === 0, pw.length + ' password inputs have no autocomplete: ' + pw.slice(0, 3).map((x) => x.slice(0, 60)).join(' | '));
  /* the two API-key boxes mask a value but must never be autofilled with a saved password */
  for (const id of ['supabaseAnonKey', 'cloudApiKey']) {
    const m = new RegExp('<input\\b[^>]*type="password"[^>]*id="' + id + '"[^>]*>').exec(html);
    assert(m && /autocomplete="off"/.test(m[0]), id + ' keeps autocomplete="off" on purpose');
  }
});

/* 3 ------------------------------------------------------------------ */
check('every header cell in a <thead> is scoped', () => {
  const heads = html.match(/<thead\b[^>]*>[\s\S]*?<\/thead>/gi) || [];
  assert(heads.length >= 20, 'the audit expects the tables to still be there (' + heads.length + ')');
  const bad = [];
  for (const region of heads) {
    for (const t of tags(region, 'th')) if (!/\bscope=/i.test(t.tag)) bad.push(t.tag);
  }
  assert(bad.length === 0, bad.length + ' <th> cells without scope: ' + bad.slice(0, 4).join(', '));
});

/* 4 ------------------------------------------------------------------ */
check('no <img> in the markup is left without a src', () => {
  near(tags(markup, 'img'), /\bsrc=/i, 'images would paint an empty box until a script fills them');
});

/* 5 ------------------------------------------------------------------ */
check('no block element is nested inside an inline <span> or <label>', () => {
  const offenders = [];
  for (const el of ['span', 'label']) {
    const re = new RegExp('<' + el + '\\b[^>]*>', 'gi');
    let m;
    while ((m = re.exec(markup))) {
      const close = new RegExp('</' + el + '>', 'i');
      const rest = markup.slice(m.index + m[0].length);
      const end = rest.search(close);
      if (end < 0) continue;
      const inner = rest.slice(0, end);
      const bad = /<(div|h1|h2|h3|h4|h5|h6|p|ul|ol|table|section|article|header|footer|form)\b/i.exec(inner);
      if (bad) offenders.push(el + ' > ' + bad[1]);
    }
  }
  assert(offenders.length === 0, offenders.length + ' inline wrappers still hold block content: ' + [...new Set(offenders)].slice(0, 6).join(', '));
  /* the three places that were repaired stay repaired */
  assert(markup.includes('<div class="evm-title-row">'), 'the entries title row should be a <div> now');
  assert(markup.includes('<span class="wiz-fld"><label for="acctKind">'), 'the account-kind row should carry one explicit label');
  assert(!markup.includes('<div class="acct-kindrow">'), 'the account-kind row must not be a <div> inside a field wrapper');
});

/* 6 ------------------------------------------------------------------ */
check('the profile-modal CSS block is not pasted twice any more', () => {
  const n = (html.match(/^\.aympa-box\{/gm) || []).length;
  assert(n === 1, '.aympa-box{ should appear once, found ' + n);
  assert(fs.existsSync(path.join(ROOT, 'site', 'party-mobile-email-login.js')), 'the live party login file must stay');
});

/* 7 ------------------------------------------------------------------ */
check('the two dead party-login copies stay deleted', () => {
  for (const f of ['party-mobile-email-login-v8.js', 'party-mobile-email-login-v9.js']) {
    assert(!fs.existsSync(path.join(ROOT, 'site', f)), 'site/' + f + ' was an unreferenced byte-identical copy');
    assert(!fs.existsSync(path.join(ROOT, f)), f + ' should not come back at the root either');
  }
  const refs = (html.match(/party-mobile-email-login-v[89]/g) || []).length;
  assert(refs === 0, 'nothing in the page may reference the deleted copies');
});

for (const c of checks) {
  try { c.fn(); passed++; console.log('  \u2713 ' + c.name); }
  catch (e) { failures.push(c.name); console.log('  \u2717 ' + c.name + '\n      ' + e.message); }
}
if (failures.length) { console.error('\n' + failures.length + ' check(s) failed'); process.exit(1); }
console.log('\n\u2713 all ' + passed + ' checks passed — markup અને CSS સાફ રહ્યાં');
