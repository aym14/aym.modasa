#!/usr/bin/env node
/*
 * tools/copy-hygiene.test.cjs — keeps the proofread copy proofread.
 *
 * The app ships three languages from one file: an English source, a COPY table
 * (COPY.en / .gu / .hi, used by the login card and the boot screens) and DICT
 * (used everywhere else). A rename in one of those three without the other two is
 * silent: the screen still renders, it just stops translating. So every rule here
 * compares the copies against each other instead of trusting a single list.
 *
 *   1. no Devanagari codepoint inside a Gujarati word (two words had leaked glyphs)
 *   2. the OTP paste filter keeps all three digit ranges, in order
 *   3. punctuation sits against its word; a file name or path keeps its space
 *   4. password labels say લખો (write), not નાખો (put)
 *   5. one ellipsis glyph, not three dots
 *   6. markup for a keyed element equals COPY.en, so the card cannot relabel itself
 *   7. every placeholder the card shows comes from that table, and is repainted when the
 *      language changes — a Hindi hint under an English label is a bug, not a flavour
 *   8. every COPY key exists in en, gu and hi (no empty overlay)
 *   9. help copy quotes a button label that is actually rendered, in each language
 *  10. one word per entity: a party key never says member, and the two maps
 *      keyed on English labels name the same thing in Gujarati and in Hindi
 *  11. root index.html / sw.js stay byte-identical mirrors of site/
 *
 * Run: node tools/copy-hygiene.test.cjs
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const FILES = ['site/index.html', 'site/party-requests.js', 'site/party-cloud.js',
  'site/party-mobile-email-login.js', 'site/admin-account-recovery.js'].map((f) => path.join(ROOT, f));
const read = (f) => fs.readFileSync(f, 'utf8');
const SRC = read(path.join(ROOT, 'site/index.html'));
const MODULE_SRC = read(path.join(ROOT, 'site/modules/aym-v113.js'));
const DICT_SRC = SRC + '\n' + MODULE_SRC;
const failures = [];
const passed = [];
function check(name, fn) {
  try { const n = fn(); passed.push(name + (n === undefined ? '' : ' — ' + n)); }
  catch (e) { failures.push(name + ': ' + e.message); }
}
function countLinesMatching(hay, re, why) {
  const hits = [];
  for (const line of hay.split('\n')) { const m = line.match(re); if (m) hits.push(m[0].slice(0, 74)); }
  if (hits.length) throw new Error(why + '\n  ' + hits.slice(0, 4).join('\n  '));
  return 0;
}
/* The COPY table moved into modules/login-language-qr.js (monolith
   extraction slice 10): read it there, with a wiring assertion. */
const LOGIN_QR_SRC = read(path.join(ROOT, 'site', 'modules', 'login-language-qr.js'));
function copyBlock() {
  if (!SRC.includes('<script id="aym-login-language-qr-js-v1-2-56" src="./modules/login-language-qr.js">'))
    throw new Error('login-language-qr module must stay wired into site/index.html');
  const i = LOGIN_QR_SRC.indexOf('  var COPY={');
  if (i < 0) throw new Error('COPY table not found in modules/login-language-qr.js');
  return LOGIN_QR_SRC.slice(i, LOGIN_QR_SRC.indexOf('function currentLang()'));
}
function copyTable(name) {
  const blk = copyBlock();
  const out = {};
  const m = blk.match(new RegExp('^\\s*' + name + ':\\{(.*)\\},?\\s*$', 'm'));
  if (m) for (const k of m[1].matchAll(/(?:^|,\s*)([A-Za-z][A-Za-z0-9]*)\s*:\s*'((?:[^'\\]|\\.)*)'/g)) out[k[1]] = k[2].replace(/\\'/g, "'");
  for (const k of blk.matchAll(new RegExp('COPY\\.' + name + '\\.([A-Za-z0-9]+)\\s*=\\s*\'([^\']*)\'', 'g'))) out[k[1]] = k[2];
  return out;
}
const unesc = (x) => x.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').trim();

check('no Devanagari glyph inside a Gujarati word', () => {
  for (const f of FILES) {
    for (const tok of read(f).match(/[\u0A80-\u0AFF][\u0A80-\u0AFF\u0900-\u097F]*/g) || []) {
      // Devanagari digits are legitimate neighbours of a Gujarati range in the OTP
      // filter's class; a Devanagari LETTER next to Gujarati letters is always a leak.
      for (const c of tok) { const u = c.codePointAt(0); if (u >= 0x0900 && u <= 0x0965) throw new Error('mixed-script token ' + JSON.stringify(tok) + ' in ' + path.basename(f) + ' (U+' + u.toString(16).toUpperCase() + ')'); }
    }
  }
  return 0;
});
check('OTP digit class keeps Gujarati + Devanagari + Arabic ranges', () => {
  const m = read(path.join(ROOT, 'site/modules/aym-bugfix-pack.js')).match(/if \(!\/\[([^\]]*)\]\/\.test\(e\.data\)\) return;/);
  if (!m) throw new Error('OTP paste filter not found');
  const cls = m[1];
  if (!/[\u0AE6]-[\u0AEF]/.test(cls)) throw new Error('Gujarati digit range missing');
  if (!/[\u0966]-[\u096F]/.test(cls)) throw new Error('Devanagari digit range missing');
  if (/[\u0AE6]-[\u096F]|[\u0966]-[\u0AEF]/.test(cls)) throw new Error('digit ranges cross scripts — the class is invalid');
  return cls;
});
check('no space before punctuation in Gujarati copy', () => countLinesMatching(SRC, /[\u0A80-\u0AFF] +[?!:;,]|[\u0A80-\u0AFF] +\.(?![A-Za-z/.])/, 'put the mark against the word (a file name keeps its space)'));
check('no Gujarati word glued to a file name or path', () => countLinesMatching(SRC, /[\u0A80-\u0AFF][.!:,;][A-Za-z/]/, 'a file name or path needs its space'));
check('no doubled space inside Gujarati', () => countLinesMatching(SRC, /[\u0A80-\u0AFF] {2,}[\u0A80-\u0AFF]/, 'one space between words'));
check('no three-dot ellipsis in Gujarati copy', () => countLinesMatching(SRC, /[\u0A80-\u0AFF]\.\.\./, 'use the single ellipsis glyph'));
check('password labels use લખો, not નાખો', () => {
  const wrong = (SRC.match(/પાસવર્ડ ફરી નાખો|પાસવર્ડ નાખો/g) || []).length;
  if (wrong) throw new Error(wrong + ' label(s) still say નાખો');
  const right = (SRC.match(/પાસવર્ડ ફરી લખો/g) || []).length;
  if (right < 2) throw new Error('re-enter label expected at sign-up and verify, saw ' + right);
  return right + ' labels';
});
check('keyed markup matches COPY.en (no relabel after boot)', () => {
  const en = copyTable('en');
  /* v1.2.126: `otpDeliveryNote` used to be exempt — its markup said one thing and COPY.en
   another, so the card re-labelled itself a beat after boot. Now both halves agree, and the
   exemption list is empty: a keyed element may not arrive in the wrong words. */
  const exempt = new Set();   /* empty since v1.2.126 — see the rule above */
  const re = /<(?:span|p|a|button|div|b)[^>]*?data-aym-login-copy="([A-Za-z0-9]+)"[^>]*?>([^<]{1,240})<\/(?:span|p|a|button|div|b)>/g;
  let seen = 0;
  for (const m of SRC.matchAll(re)) {
    if (exempt.has(m[1]) || !(m[1] in en)) continue;
    seen++;
    if (unesc(m[2]) !== en[m[1]].trim()) throw new Error(m[1] + ': markup ' + JSON.stringify(unesc(m[2]).slice(0, 60)) + ' != COPY.en ' + JSON.stringify(en[m[1]].slice(0, 60)));
  }
  return seen + ' keyed elements agree, ' + Object.keys(en).length + ' COPY.en keys';
});
check('login placeholders match the COPY.en table', () => {
  const en = copyTable('en');
  const pairs = [['loginUsername', 'adminUsernamePlaceholder'],
    ['loginPassword', 'adminPasswordPlaceholder'], ['signupName', null]];
  for (const [id, key] of pairs) {
    if (!key) continue;
    const m = SRC.match(new RegExp('id="' + id + '"[^>]*placeholder="([^"]*)"'));
    if (!m) throw new Error('input #' + id + ' not found in the login card');
    if (unesc(m[1]) !== en[key].trim()) throw new Error('#' + id + ' placeholder ' + JSON.stringify(unesc(m[1])) + ' != COPY.en.' + key + ' ' + JSON.stringify(en[key]));
  }
  // Both fields have to be re-painted when the language changes.  Writing a
  // placeholder once, on the Admin/Party tab switch, is what left a Hindi hint sitting
  // in the English card.
  const paint = LOGIN_QR_SRC.match(/function paintLoginCopy\(language\)\{[\s\S]*?\n {2}\}/);
  if (!paint) throw new Error('paintLoginCopy not found');
  for (const id of ['loginUsername', 'loginPassword']) {
    if (!paint[0].includes("getElementById('" + id + "')")) throw new Error('a language change leaves #' + id + ' in the previous language');
  }
  /* one door, one wording (v1.2.124): the password box belongs to whichever account the card
     resolves, so the painter switching it to "Enter your Party password" while an Admin typed
     was the bug the screenshot caught.  A language change must still repaint it from the table. */
  if (/copy\[isParty\?/.test(paint[0])) {
    throw new Error('#loginPassword may not switch its placeholder to Party wording under one door');
  }
  if (!paint[0].includes('copy.adminPasswordPlaceholder')) {
    throw new Error('#loginPassword placeholder must still come from COPY.<lang>.adminPasswordPlaceholder');
  }
  return pairs.filter((p) => p[1]).length + ' placeholders agree with COPY.en, both repaint on a language change';
});
check('every COPY key exists in en, gu and hi', () => {
  const en = copyTable('en'), gu = copyTable('gu'), hi = copyTable('hi');
  const used = new Set();
  for (const m of SRC.matchAll(/data-aym-login-copy="([A-Za-z0-9]+)"/g)) used.add(m[1]);
  for (const m of SRC.matchAll(/aymLoginCopy\('([A-Za-z0-9]+)'\)/g)) used.add(m[1]);
  const miss = [];
  for (const k of used) for (const [n, d] of [['en', en], ['gu', gu], ['hi', hi]]) if (!(k in d)) miss.push(n + '.' + k);
  for (const k of Object.keys(en)) {
    if (!(k in gu)) miss.push('gu.' + k);
    if (!(k in hi)) miss.push('hi.' + k);
    if (k in gu && !String(gu[k]).trim()) miss.push('gu.' + k + ' (empty)');
    if (k in hi && !String(hi[k]).trim()) miss.push('hi.' + k + ' (empty)');
  }
  if (miss.length) throw new Error('missing: ' + miss.slice(0, 8).join(', '));
  return used.size + ' used keys, ' + Object.keys(en).length + '/' + Object.keys(gu).length + '/' + Object.keys(hi).length + ' defined';
});
check('help copy quotes a label the app really renders, in every language', () => {
  // A help line that names a button has to name it the way that language renders it.
  // The Gujarati and Hindi lines quoted the English button name, so the card asked
  // people to press a link they had never seen on screen.
  const block = copyBlock();
  let seen = 0;
  for (const lang of ['en', 'gu', 'hi']) {
    const table = copyTable(lang);
    if (!table.setupPartyPassword) throw new Error('COPY.' + lang + '.setupPartyPassword missing');
    const values = new Set(Object.values(table).map((v) => v.trim()));
    for (const m of block.matchAll(new RegExp('COPY\\.' + lang + '\\.([A-Za-z0-9]+)\\s*=\\s*\'([^\']*)\'', 'g'))) {
      for (const q of m[2].match(/“[^”]{3,80}?”/g) || []) {
        seen++;
        if (!values.has(q.slice(1, -1).trim())) throw new Error(lang + '.' + m[1] + ' quotes “' + q.slice(1, -1).trim() + '”, which no button says');
      }
    }
  }
  // Anything else in the file that quotes a password button by its English name has to
  // agree with the English table too.
  const en = copyTable('en');
  const values = new Set(Object.values(en).map((v) => v.trim()));
  const quoted = (SRC.match(/“[^”]{4,60}?”/g) || []).filter((q) => /Password/.test(q));
  const off = quoted.filter((q) => !values.has(q.slice(1, -1).trim()));
  if (off.length) throw new Error('quoted name is not a rendered label: ' + off[0]);
  return seen + ' quoted labels match the language that renders them, ' + quoted.length + (quoted.length === 1 ? ' English quote matches' : ' English quotes match') + ' COPY.en';
});
check('one word per idea: device and save use a single term', () => {
  // The two forms the app settled on are ડિવાઇસ and સેવ કરો.  The bare-word translation
  // maps keep the old keys on purpose — copy saved before the rename still has to
  // translate — so those lines are pinned rather than cleaned.
  const DEV_WORD = '\u0a89\u0aaa\u0a95\u0ab0\u0aa3';       // the term the app dropped
  const SAVE_WORD = '\u0ab8\u0abe\u0a9a\u0ab5\u0acb';       // સાચવો
  const SAVE_FIX = '\u0ab8\u0abe\u0a9a\u0ab5\u0ac0\u0aa8\u0ac7'; // સાચવીને = "correct it", not "save it"
  const LEGACY = ['"' + DEV_WORD + '": "device"', '"' + DEV_WORD + '": "' + '\u0909\u092a\u0915\u0930\u0923' + '"',
    '"' + SAVE_WORD + '": "save"', '"' + SAVE_WORD + '": "' + '\u0938\u0939\u0947\u091c\u0947\u0902' + '"'];
  const shipped = SRC.replace(/<script[\s\S]*?<\/script>/g, '\n');
  if (shipped.includes(DEV_WORD)) throw new Error('static markup still says ' + DEV_WORD + ' instead of the picked term');
  let stray = 0;
  for (const line of SRC.split('\n')) {
    if (!line.includes('\u0ab8\u0abe\u0a9a\u0ab5')) continue;               // સાચવ stem
    if (line.includes(SAVE_FIX)) continue;
    if (LEGACY.some((k) => line.includes(k))) continue;
    stray += (line.split('\u0ab8\u0abe\u0a9a\u0ab5').length - 1);
  }
  if (stray) throw new Error(stray + ' visible string(s) still use the older save word');
  for (const k of LEGACY) if (!DICT_SRC.includes(k)) throw new Error('legacy word map ' + k + ' must stay: copy saved before the rename relies on it');
  for (const gone of ['\u0aa8\u0acb\u0a82\u0aa7\u0aa3\u0ac0', '\u0aae\u0ac7\u0ab8\u0ac7\u0a9c']) {   // નોંધણી, મેસેજ
    for (const f of FILES) if (read(f).includes(gone)) throw new Error(gone + ' is back: the picked term is ' + (gone === '\u0aa8\u0acb\u0a82\u0aa7\u0aa3\u0ac0' ? 'રજિસ્ટ્રેશન' : 'સંદેશ') + ' in every copy');
  }
  return 'device / save / registration / message unified; ' + LEGACY.length + ' legacy word maps kept';
});
check('the save verb is never Latin inside Gujarati copy', () => {
  // Excel's own button (“Save As → .xlsx”) and the browser print dialog (“Save as PDF”)
  // stay Latin on purpose — they quote another program's UI, not ours — so only a save
  // verb the app itself speaks counts as a defect.
  const verb = /[Ss]ave\s+(?:\u0a96\u0abe\u0aa8\u0ac7|\u0a95\u0ab0\u0acb|\u0a95\u0ab0\u0aa4\u0abe\u0a82|\u0aa8\u0abf\u0ab7\u0acd\u0aab\u0ab3)/g;
  const hits = [];
  for (const f of FILES) {
    const t = read(f);
    for (const m of t.matchAll(verb)) {
      const around = t.slice(Math.max(0, m.index - 60), m.index + 40).replace(/\s+/g, ' ');
      if (/Excel|PDF/.test(around)) continue;
      hits.push(path.basename(f) + ' L' + (t.slice(0, m.index).split('\n').length) + ': ' + around.trim().slice(-70));
    }
  }
  if (hits.length) throw new Error(hits.length + ' string(s) mix the Latin verb into Gujarati copy\n  ' + hits.slice(0, 3).join('\n  '));
  return 'save verb always in Gujarati';
});
check('one word per entity: a party key never says member', () => {
  // Two ideas live in the Gujarati screen: the ledger entity it writes as \u0aaa\u0abe\u0ab0\u0acd\u0a9f\u0ac0 and
  // the association membership it writes as \u0ab8\u0aad\u0acd\u0aaf.  English has one label for the first
  // (Party) and one for the second (Member), and so does the app.  When the portal was
  // renamed, 24 rows of DICT stayed behind saying "member" / \u0938\u0926\u0938\u094d\u092f under a key that
  // reads \u0aaa\u0abe\u0ab0\u0acd\u0a9f\u0ac0 — so the English and Hindi tabs named an entity the app no longer has,
  // and two login hints quoted a button that did not exist.  Both halves are pinned now.
  const ENTRY = /"([^"]*)"\s*:\s*"([^"]*)"/g;
  const PARTY_GU = '\u0aaa\u0abe\u0ab0\u0acd\u0a9f\u0ac0', SABHYA = '\u0ab8\u0aad\u0acd\u0aaf';
  const MEMBER_HI = '\u0938\u0926\u0938\u094d\u092f', PARTY_HI = '\u092a\u093e\u0930\u094d\u091f\u0940';
  const HI = /[\u0900-\u097F]/, GU = /[\u0A80-\u0AFF]/;
  const rows = [];
  for (const m of DICT_SRC.matchAll(ENTRY)) rows.push([m[1], m[2]]);

  // (a) a Gujarati key naming the party entity may not be rendered with the member word.
  // A key that names both ideas (the wrong-password hint does) is left to the proofreader.
  let partyRows = 0;
  const drift = [];
  for (const [k, v] of rows) {
    if (!k.includes(PARTY_GU) || k.includes(SABHYA)) continue;
    partyRows++;
    const saysMember = HI.test(v) ? v.includes(MEMBER_HI) : (GU.test(v) ? false : /[Mm]embers?\b/.test(v));
    if (saysMember) drift.push(k.slice(0, 30) + ' \u2192 ' + v.slice(0, 30));
  }
  if (drift.length) throw new Error(drift.length + ' row(s) rename the party: ' + drift.slice(0, 3).join(' \u00b7 '));

  // (b) the two maps keyed on the app's own English labels translate one source string
  // twice over, so the Gujarati and Hindi values have to name the same entity.
  const gu = new Map(), hi = new Map();
  const push = (map, k, v) => { if (!map.has(k)) map.set(k, []); map.get(k).push(v); };
  for (const [k, v] of rows) {
    if (!/^[\x20-\x7E]+$/.test(k)) continue;                 // not an English source label
    if (GU.test(v)) push(gu, k, v);
    else if (HI.test(v)) push(hi, k, v);
  }
  let shared = 0;
  for (const [k, vs] of gu) {
    const member = vs.some((v) => v.includes(SABHYA)), party = vs.some((v) => v.includes(PARTY_GU));
    if (member === party) continue;                          // not an entity label at all
    for (const v of hi.get(k) || []) {
      shared++;
      if (v.includes(MEMBER_HI) !== member || v.includes(PARTY_HI) !== party) {
        throw new Error('"' + k + '" is ' + (member ? SABHYA : PARTY_GU) + ' in Gujarati but "' + v + '" in Hindi');
      }
    }
  }
  return partyRows + ' party rows read as party in en/hi, ' + shared + ' English-labelled rows agree across gu/hi';
});
check('root mirrors site/ byte for byte', () => {
  // every file the site folder ships twice must match, not just the two obvious ones
  const mirrored = fs.readdirSync(path.join(ROOT, 'site'))
    .filter((f) => /\.(js|html)$/.test(f) && fs.existsSync(path.join(ROOT, f)));
  for (const f of mirrored) {
    if (read(path.join(ROOT, f)) !== read(path.join(ROOT, 'site', f))) throw new Error(f + ' differs from site/' + f);
  }
  return mirrored.length + ' mirrored files identical';
});

console.log('# copy-hygiene');
for (const p of passed) console.log('  ok    ' + p);
for (const f of failures) console.log('  FAIL  ' + f);
process.exit(failures.length ? 1 : 0);
