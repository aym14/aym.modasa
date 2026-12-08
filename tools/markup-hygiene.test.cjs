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
 *   8. UI પોલિશ લેયર (<style id="aym-ui-polish">) તરી છે, <head> નું છેલ્લું <style> છે અને એમાં
 *      લખાણ નથી (content: નહીં) — એ ફક્ત CSS સુધારો છે, markup નહીં
 *   9. એ લેયર token બદલીને સુધારે છે; !important યુદ્ધ કરતું નથી (પહેલી @media પહેલાં કોઈ !important નહીં)
 *  11. પાર્ટી લૉગિન ઓવરલે (JS માંથી inject થતી CSS) પર એ જ નિયમો — ફોન્ટ, ફોકસ રિંગ, 44px ટૅપ ટાર્ગેટ
 *  12. એડમિન સ્ક્રીન (#settingsModal ના બ્લૉક + લૅજર પૉપઓવર) પણ એપના token પર: AA લખાણ,
 *      સ્ક્રીન પર 10px થી નાનો ફોન્ટ નહીં, અને !important transition હોય તો reduced-motion guard
 *  10. પાર્ટી મૉડ્યુલ (PartyLink / PartyOnboard / Party login overlay) એપના જ token પર ચાલે છે —
 *      ગરમ palette ના bare hex બાકી ન રહે, નાના ફોન્ટ 10px થી નીચે ન જાય, અને focus-visible છે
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

/* 8 ------------------------------------------------------------------ */
check('the UI polish layer stays inside <head>, followed only by the final mobile compatibility layer', () => {
  const OPEN = '<style id="aym-ui-polish">';
  for (const f of [path.join(ROOT, 'site', 'index.html'), path.join(ROOT, 'index.html')]) {
    const doc = fs.readFileSync(f, 'utf8');
    const at = doc.indexOf(OPEN);
    assert(at > 0, 'the UI polish layer must stay in site/index.html and the root copy');
    const headEnd = doc.indexOf('</head>');
    const close = doc.indexOf('</style>', at);
    assert(close < headEnd, 'the polish layer must live inside <head>');
    const compatOpen = doc.lastIndexOf('<style id="aym-mobile-compatibility">', headEnd);
    const compatClose = compatOpen < 0 ? -1 : doc.indexOf('</style>', compatOpen);
    assert(compatOpen > close && compatClose < headEnd && doc.lastIndexOf('</style>', headEnd) === compatClose, 'the mobile compatibility layer must be the final <style> in <head>');
    const block = doc.slice(at, close).replace(/\/\*[\s\S]*?\*\//g, '');
    assert(!/content\s*:/.test(block), 'the polish layer must not inject text through content:');
    assert(!/<\/(?!style)/i.test(block) && !/<(?!\/?style)[a-z]/i.test(block), 'the polish layer must not open or close any other element');
  }
});

/* 9 ------------------------------------------------------------------ */
check('the polish layer retunes tokens instead of fighting the app with !important', () => {
  const at = html.indexOf('<style id="aym-ui-polish">');
  const block = html.slice(at, html.indexOf('</style>', at)).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const token of ['--income:', '--expense:', '--gray-400:', '--line-input:', '--elev-1:', '--pad-card:', '--fs-label:']) {
    assert(block.includes(token), 'the polish layer should still retune ' + token);
  }
  /* what runs on screen must stay the app's own cool theme: no warm re-brand, no
     serif revival. (Darker muted ink is allowed, but only inside @media print.) */
  const screen = block.slice(0, block.indexOf('@media print') === -1 ? block.length : block.indexOf('@media print'));
  for (const own of ['--gray-500:', '--cream:', '--font-serif:', '--gray-100:', '--gold:']) {
    assert(!screen.includes(own), 'the screen palette belongs to the app: the polish layer must not redefine ' + own);
  }
  /* Only top-level !important matters: inside @media print / prefers-reduced-motion a
     !important is a deliberate escape hatch, at the top level it means the layer has
     started a specificity war with the app's own rules instead of retuning a token. */
  const stripMedia = (text) => {
    let out = '', i = 0;
    while (i < text.length) {
      if (text.startsWith('@media', i)) {
        const open = text.indexOf('{', i);
        let depth = 0, j = open;
        for (; j < text.length; j++) {
          if (text[j] === '{') depth++;
          else if (text[j] === '}' && --depth === 0) { j++; break; }
        }
        i = j;
        continue;
      }
      out += text[i++];
    }
    return out;
  };
  const stray = stripMedia(block).match(/!important/g) || [];
  assert(stray.length === 0, stray.length + ' !important sit outside a media query — retune a token or rely on source order instead');
});

/* 10 ----------------------------------------------------------------- */
const PARTY_BLOCKS = ['aymplCss', 'aympoCss'];
/* The warm palette the party modules used to hard-code. Each of these may only
   survive as the fallback inside var(--token,…); a bare one means the module has
   drifted back to a second palette that no longer matches the app on screen. */
const WARM = /#(0B1A2E|C9A84C|E8D5A0|F9F7F0|E2DFD6|F0EFEA|C8C4B8|888277|6B665C|4D4940|2F2C26|A8A396|0F7B3A|B13E3E|E6F4EC|F8ECEC|1A4A7A)\b/gi;
const stripFallbacks = (text) => text.replace(/var\(--[a-z0-9-]+\s*(?:,[^()]*)?\)/gi, 'VAR');
check('the Party modules ride on the app tokens instead of a second warm palette', () => {
  for (const id of PARTY_BLOCKS) {
    const at = html.indexOf('<style id="' + id + '">');
    assert(at > 0, 'the ' + id + ' block must stay');
    const block = html.slice(at, html.indexOf('</style>', at));
    const bare = stripFallbacks(block.replace(/\/\*[\s\S]*?\*\//g, '')).match(WARM) || [];
    assert(bare.length === 0, id + ' still hard-codes ' + bare.length + ' app-palette hex(es): ' + [...new Set(bare.map((x) => x.toUpperCase()))].slice(0, 6).join(', '));
    /* no rem size under .63rem (≈10px) in these blocks: 720 is a hair of a nudge,
       anything smaller is the "unreadable on a phone" class of bug we just fixed */
    const tinies = [...block.matchAll(/font-size:\s*\.(\d+)rem/g)].map((m) => Number(m[1].padEnd(2, '0'))).filter((n) => n > 0 && n < 63);
    assert(tinies.length === 0, id + ' still sets ' + tinies.length + ' size(s) under 10px (.' + tinies.join('rem, .') + 'rem) — use var(--fs-micro) / var(--fs-2xs)');
    assert(block.includes(':focus-visible'), id + ' needs a keyboard focus ring');
    assert(block.includes('--elev-'), id + ' should use the shared elevation scale');
    assert(block.includes('prefers-reduced-motion'), id + ' must honour reduced motion');
  }
});
check('the Party login overlay keeps its own contrast, focus ring and touch targets', () => {
  const js = fs.readFileSync(path.join(ROOT, 'site', 'party-mobile-email-login.js'), 'utf8');
  const root = fs.readFileSync(path.join(ROOT, 'party-mobile-email-login.js'), 'utf8');
  assert(js === root, 'root and site copies of the Party login file must match byte for byte');
  assert(/font-family:var\(--font,system-ui,sans-serif\)/.test(js), 'the overlay should ride the app font stack with a system fallback');
  assert(/:focus-visible\{outline:2px solid/.test(js), 'the overlay must keep a visible focus ring');
  assert(/min-height:44px/.test(js), 'the overlay inputs and buttons must stay thumb-sized');
  assert(!/border:1px solid #cbd8d1/.test(js), 'that field border was ~1.4:1 on the card — it must stay on var(--line-input,…)');
});

/* 12 ----------------------------------------------------------------- */
/* એડમિન તરફ (સેટિંગ્સ મૉડલ + લૅજર પૉપઓવર) પણ એ જ માપદંડ પર રહે એ પકડી રાખવાનું ચેક */
const ADMIN_BLOCKS = ['look-a-2026', 'evmAeStyles', 'aym-polish-2026', 'aymuiCss', 'settings-q-css',
  'ws-pair-css', 'aym-messages-inbox-split', 'aym-login-language-qr-v1-2-56',
  'settings-member-search-and-compact-party-v1-2-47', 'settings-member-controls-centered-v1-2-50',
  'aym-version-style'];
/* રિટાયર થયેલ ગરમ palette ના ટેક્સ્ટ રંગો — એ ફક્ત var(--token,#hex) ના fallback માં રહી શકે */
const ADMIN_PALETTE = /#(8FA5A0|94A8A3|93A8A2|71857D|71827B|71827D|7C8C86|0F7B3A|B13E3E|E4F4EA|FAEAEA|C8C4B8)\b/gi;
const stripPrint = (text) => {
  let out = '', i = 0;
  while (i < text.length) {
    if (text.startsWith('@media', i)) {
      const open = text.indexOf('{', i);
      const prelude = text.slice(i, open);
      let depth = 0, j = open;
      for (; j < text.length; j++) {
        if (text[j] === '{') depth++;
        else if (text[j] === '}' && --depth === 0) { j++; break; }
      }
      if (/print/i.test(prelude)) { i = j; continue; }
    }
    out += text[i++];
  }
  return out;
};
const adminBlock = (id) => {
  const at = html.indexOf('<style id="' + id + '">');
  assert(at > 0, 'the ' + id + ' block must stay');
  return html.slice(at, html.indexOf('</style>', at));
};
check('એડમિન સ્ક્રીન પણ એપના token પર છે — AA લખાણ, 10px થી નાનું નહીં, reduced motion', () => {
  for (const id of ADMIN_BLOCKS) {
    const block = adminBlock(id);
    const bare = stripFallbacks(block.replace(/\/\*[\s\S]*?\*\//g, '')).match(ADMIN_PALETTE) || [];
    assert(bare.length === 0, id + ' hard-codes ' + bare.length + ' retired text colour(s): ' +
      [...new Set(bare.map((x) => x.toUpperCase()))].slice(0, 6).join(', ') + ' — use var(--gray-500/--income/--expense/…)');
    const tinies = [...stripPrint(block).matchAll(/font-size:\s*\.(\d+)rem/g)]
      .map((m) => Number((m[1] + '00').slice(0, 2))).filter((n) => n > 0 && n < 63);
    assert(tinies.length === 0, id + ' sets ' + tinies.length + ' size(s) under 10px on screen (.' +
      tinies.join('rem, .') + 'rem) — var(--fs-micro,.625rem) is the floor');
    const forced = (block.match(/transition:[^;}]*!important/g) || []).length;
    if (forced) {
      assert(block.includes('prefers-reduced-motion'),
        id + ' forces ' + forced + ' transition(s) with !important, so the app-wide reduced-motion guard cannot beat them — the block needs its own');
    }
  }
  /* the settings-modal ink ramp: both steps must stay on the AA values they were retuned to */
  const la = adminBlock('look-a-2026');
  assert(/--la-ink3:#647571/.test(la) && /--la-ink4:#657470/.test(la),
    '--la-ink3 / --la-ink4 carry every secondary label in #settingsModal; lightening them back under #647571 / #657470 drops that text below 4.5:1');
  assert(/\.la-avatar\.g3\{ background:#FDF1E4; color:#946622; \}/.test(la),
    'the amber avatar initials need 4.5:1 on their own tint (#946622)');
});

check('single </body></html> with no stray trailing bytes (keeps print page 1 clean)', () => {
  const bodies = markup.match(/<\/body\s*>/gi) || [];
  const htmls = markup.match(/<\/html\s*>/gi) || [];
  assert(bodies.length === 1, 'expected exactly 1 </body> in markup, got ' + bodies.length);
  assert(htmls.length === 1, 'expected exactly 1 </html> in markup, got ' + htmls.length);
  const firstClose = markup.search(/<\/html\s*>/i);
  const afterClose = markup.slice(firstClose).replace(/^<\/html\s*>/i, '').trim();
  assert(afterClose === '', 'stray content after </html>: ' + JSON.stringify(afterClose.slice(0, 80)));
  const rawTail = html.slice(html.lastIndexOf('</html>') + 7).trim();
  assert(rawTail === '', 'stray trailing bytes at EOF: ' + JSON.stringify(rawTail.slice(0, 80)));
});

for (const c of checks) {
  try { c.fn(); passed++; console.log('  \u2713 ' + c.name); }
  catch (e) { failures.push(c.name); console.log('  \u2717 ' + c.name + '\n      ' + e.message); }
}
if (failures.length) { console.error('\n' + failures.length + ' check(s) failed'); process.exit(1); }
console.log('\n\u2713 all ' + passed + ' checks passed — markup અને CSS સાફ રહ્યાં');
