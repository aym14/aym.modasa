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
 *  13. J8: <head> ના icon links હંમેશાં file (`./icons/…`) પર હોય — 59,593 B નું data-URI
 *      icon block (SVG favicon + 64px PNG + 180px apple-touch) દસ્તાવેજમાંથી નીકળી ગયું છે
 *
 * Run: node tools/markup-hygiene.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'site', 'index.html');
const html = fs.readFileSync(FILE, 'utf8');
const pageCss = html + '\n' + fs.readdirSync(path.join(ROOT, 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(path.join(ROOT, 'site', 'modules', f), 'utf8')).join('\n');
/* J7: the four inline <style> blocks moved to modules/*.css; the vh/dvh checks
   below always read the core block (body / login-overlay / modal / toast rules),
   which now lives in modules/aym-base.css — html blocks stay in the search so a
   rule that returns to the page is still found. */
const coreStyles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)].map((m) => m[1])
  .concat(['vendor-fonts', 'vendor-fontawesome', 'aym-base', 'aym-theme'].map((f) =>
    fs.readFileSync(path.join(ROOT, 'site', 'modules', f + '.css'), 'utf8')));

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
check('static HTML markup uses CSS classes, not inline style attributes', () => {
  assert(!/<[a-z][^>]*\sstyle\s*=/i.test(markup), 'static HTML still contains a style attribute');
});

check('global print guard inherits shared page reset without repeating it', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'modules', 'ledger-print-styles.css'), 'utf8');
  const at = css.length ? 1 : -1, end = css.length;
  assert(at > 0 && end > at, 'the ledger print stylesheet must stay');
  const firstReset = css.match(/@media print\s*\{[\s\S]*?html,body\s*\{([^}]*)\}/);
  const guardAt = css.indexOf('GLOBAL PRINT GUARD');
  const guardReset = css.slice(guardAt).match(/@media print\s*\{[\s\S]*?html,body\s*\{([^}]*)\}/);
  assert(firstReset && /height:auto!important/.test(firstReset[1]) && /min-height:0!important/.test(firstReset[1]) &&
    /margin:0!important/.test(firstReset[1]) && /padding:0!important/.test(firstReset[1]) &&
    /background:#fff!important/.test(firstReset[1]) && /overflow:visible!important/.test(firstReset[1]),
    'the original print page reset must continue providing shared reset declarations');
  assert(guardAt >= 0 && guardReset && /color:#000!important/.test(guardReset[1]) &&
    !/height:|min-height:|margin:|padding:|background:|overflow:/.test(guardReset[1]),
    'the global print guard must keep its black-text rule without repeating the shared reset');
});

check('ledger print layout does not repeat identical masthead and photo-box declarations', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'modules', 'ledger-print-styles.css'), 'utf8');
  const at = css.length ? 1 : -1;
  assert(at > 0, 'the ledger print stylesheet must stay');
  const mastheads = [...css.matchAll(/#ledgerPrintRoot \.ledger-print-masthead\s*\{([^}]*)\}/g)].map((match) => match[1]);
  assert(mastheads.length >= 2 && mastheads.filter((rule) => /align-items:\s*center!important/.test(rule)).length === 1 &&
    mastheads.some((rule) => /flex-wrap:\s*wrap!important/.test(rule) && !/align-items\s*:/.test(rule)),
    'print masthead alignment must have one source while wrapping remains');
  const photoBoxes = [...css.matchAll(/#ledgerPrintRoot \.loan-photo-box\s*\{([^}]*)\}/g)].map((match) => match[1]);
  assert(photoBoxes.length >= 2 && photoBoxes.filter((rule) => /background:\s*#fff!important/.test(rule)).length === 1 &&
    photoBoxes.some((rule) => /min-height:\s*34mm!important/.test(rule) && !/background\s*:/.test(rule)),
    'the photo box keeps its white print background and dimensions without repeating the background');
});

check('official print logo sizing comes from print CSS, not generated style attributes', () => {
  /* stampLogoOnForm moved into modules/ledger-print-function.js (monolith
     extraction slice 5): assert the wiring, then slice the module source. */
  assert(html.includes('<script id="ledger-print-function" src="./modules/ledger-print-function.js">'),
    'the ledger-print-function module must stay wired into the page');
  const ledgerPrint = fs.readFileSync('site/modules/ledger-print-function.js', 'utf8');
  const start = ledgerPrint.indexOf('function stampLogoOnForm(');
  const end = ledgerPrint.indexOf('function prepareLoanFormPrint(', start);
  assert(start >= 0 && end > start, 'the official-form logo stamping function must stay');
  const stamp = html.slice(start, end);
  assert(!/\.style\b|setAttribute\(['\"]style['\"]/.test(stamp), 'print-logo stamping must not generate inline style attributes');
  const printCss = fs.readFileSync(path.join(__dirname, '..', 'modules', 'ledger-print-styles.css'), 'utf8');
  const at = printCss.length ? 1 : -1;
  for (const selector of [
    '#ledgerPrintRoot .loan-form-logo img,#ledgerPrintRoot .loan-form-logo svg',
    '#ledgerPrintRoot .ledger-print-logo-box img',
    '#ledgerPrintRoot .ledger-print-logo-box svg'
  ]) {
    const escaped = selector.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&');
    const rule = new RegExp(escaped + '\\{[^}]*width:100%!important;height:100%!important');
    assert(rule.test(printCss), selector + ' must retain explicit print width/height in CSS');
  }
});

check('body min-height keeps one vh fallback before the dynamic-viewport override', () => {
  const styles = coreStyles;
  const core = styles.map((css) => ({ css, match: css.match(/^\s*body\s*\{([^}]*)\}/m) }))
    .find((entry) => entry.match && /font-family:\s*var\(--font\)/.test(entry.match[1]) && /min-height/.test(entry.match[1]));
  assert(core, 'the core body stylesheet rule must stay');
  const match = core.match;
  const vh = [...match[1].matchAll(/min-height\s*:\s*100vh\s*;/gi)];
  const dvh = [...match[1].matchAll(/min-height\s*:\s*100dvh\s*;/gi)];
  assert(vh.length === 1 && dvh.length === 1 && vh[0].index < dvh[0].index, 'keep exactly one 100vh fallback followed by exactly one 100dvh override');
});

check('base login overlay height keeps one vh fallback before the dynamic-viewport override', () => {
  const styles = coreStyles;
  const core = styles.map((css) => ({ css, match: css.match(/^\s*body\s*\{([^}]*)\}/m) }))
    .find((entry) => entry.match && /font-family:\s*var\(--font\)/.test(entry.match[1]));
  assert(core, 'the core stylesheet must stay');
  const overlay = core.css.match(/^\.login-overlay\s*\{([^}]*)\}/m);
  assert(overlay, 'the base login overlay rule must stay');
  const declarations = overlay[1].replace(/\s+/g, '').toLowerCase().split(';');
  const heights = declarations.filter((declaration) => declaration.startsWith('height:'));
  assert(heights.length === 2 && heights[0] === 'height:100vh' && heights[1] === 'height:100dvh',
    'the login overlay must keep one 100vh fallback followed by one 100dvh override');
});

check('base modal max-height keeps one vh fallback before the dynamic-viewport override', () => {
  const styles = coreStyles;
  const core = styles.map((css) => ({ css, match: css.match(/^\s*body\s*\{([^}]*)\}/m) }))
    .find((entry) => entry.match && /font-family:\s*var\(--font\)/.test(entry.match[1]));
  assert(core, 'the core stylesheet must stay');
  const modal = core.css.match(/^\.modal\s*\{([^}]*)\}/m);
  assert(modal, 'the base modal rule must stay');
  const vh = [...modal[1].matchAll(/max-height\s*:\s*88vh\s*;/gi)];
  const dvh = [...modal[1].matchAll(/max-height\s*:\s*88dvh\s*;/gi)];
  assert(vh.length === 1 && dvh.length === 1 && vh[0].index < dvh[0].index, 'keep one 88vh fallback followed by one 88dvh override');
});

check('base entry modal and toast max-heights keep one vh fallback before each dvh override', () => {
  const styles = coreStyles;
  const core = styles.map((css) => ({ css, match: css.match(/^\s*body\s*\{([^}]*)\}/m) }))
    .find((entry) => entry.match && /font-family:\s*var\(--font\)/.test(entry.match[1]));
  assert(core, 'the core stylesheet must stay');
  for (const [selector, legacy, modern] of [
    ['.entry-modal', '92vh', '92dvh'],
    ['#toastContainer', 'calc(100vh - 180px)', 'calc(100dvh - 180px)']
  ]) {
    const match = selector === '.entry-modal'
      ? core.css.match(/^\s*\.entry-modal\s*\{([^}]*)\}/m)
      : core.css.match(/^\s*#toastContainer\s*\{([^}]*)\}/m);
    assert(match, selector + ' core rule must stay');
    const declarations = match[1].replace(/\s+/g, ' ').replace(/\s*:\s*/g, ':').replace(/\s*;\s*/g, ';');
    const legacyText = 'max-height:' + legacy.replace(/\s+/g, ' ') + ';';
    const modernText = 'max-height:' + modern.replace(/\s+/g, ' ') + ';';
    const legacyCount = declarations.split(legacyText).length - 1;
    const modernCount = declarations.split(modernText).length - 1;
    assert(legacyCount === 1 && modernCount === 1 && declarations.indexOf(legacyText) < declarations.indexOf(modernText),
      selector + ' must keep one legacy max-height followed by one dynamic-viewport override');
  }
});

check('responsive editor, app and login viewport fallbacks are single declarations', () => {
  const styles = coreStyles;
  const core = styles.map((css) => ({ css, match: css.match(/^\s*body\s*\{([^}]*)\}/m) }))
    .find((entry) => entry.match && /font-family:\s*var\(--font\)/.test(entry.match[1]));
  assert(core, 'the core stylesheet must stay');
  const entryRules = [...core.css.matchAll(/^\s*\.entry-modal\s*\{([^}]*)\}/gm)].map((m) => m[1]);
  const fullScreenEntry = entryRules.find((rule) => /max-height:\s*100vh/.test(rule));
  assert(fullScreenEntry, 'the full-screen entry modal rule must stay');
  const desktopCss = fs.readFileSync(path.join(__dirname, '..', 'modules', 'aym-single-file-css-v1-2-55.css'), 'utf8');
  const desktopAt = desktopCss.length ? 1 : -1;
  const appRule = desktopCss.match(/#app\s*\{([^}]*)\}/);
  assert(desktopAt > 0 && appRule, 'the desktop app sizing rule must stay');
  if(!html.includes('<link rel="stylesheet" id="aym-login-centered-v1" href="./modules/aym-login-centered-v1.css">')) throw new Error('aym-login-centered must stay wired into the page');
  const loginCss = fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-login-centered-v1.css'), 'utf8');
  const loginRule = loginCss.match(/body\.ns2026 #loginOverlay\.login-overlay\s*\{([^}]*)\}/);
  assert(loginRule, 'the centered login sizing rule must stay');
  const assertPair = (block, property, important, label) => {
    const compact = block.replace(/\s+/g, '').toLowerCase();
    const suffix = important ? '!important' : '';
    const fallback = property + ':100vh' + suffix + ';';
    const override = property + ':100dvh' + suffix + ';';
    assert(compact.split(fallback).length - 1 === 1 && compact.split(override).length - 1 === 1 && compact.indexOf(fallback) < compact.indexOf(override),
      label + ' must keep one 100vh fallback before one 100dvh override');
  };
  assertPair(fullScreenEntry, 'max-height', false, 'full-screen entry modal');
  assertPair(appRule[1], 'min-height', false, 'desktop app');
  assertPair(loginRule[1], 'min-height', true, 'centered login overlay');
});

check('full-screen loan editor height has one vh fallback before one dvh override', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'modules', 'aymPartyFullscreenStyle.css'), 'utf8');
  const at = css.length ? 1 : -1;
  const start = css.indexOf('html body #loanFormEditorView:not(.is-hidden),');
  const end = css.indexOf('html body #loanFormEditorView > .card', start);
  assert(at > 0 && start >= 0 && end > start, 'the full-screen loan editor rule must stay');
  const region = css.slice(start, end);
  const open = region.indexOf('{');
  const rule = region.slice(open + 1, region.indexOf('}', open)).replace(/\s+/g, '').toLowerCase();
  const heightValues = rule.split(';').filter((declaration) => declaration.startsWith('height:'));
  assert(heightValues.length === 2 && heightValues[0] === 'height:100vh!important' && heightValues[1] === 'height:100dvh!important',
    'the editor must keep exactly one 100vh fallback before exactly one 100dvh override');
  assert(rule.includes('inset:0!important;'), 'the full-screen inset placement must remain intact');
  for (const side of ['top', 'right', 'bottom', 'left']) {
    assert((rule.match(new RegExp(side + ':0!important;', 'g')) || []).length === 1,
      'the full-screen editor must keep exactly one ' + side + ' fallback side');
  }
});

check('full-screen profile, module and entry modals keep one height fallback each', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'modules', 'aymPartyFullscreenStyle.css'), 'utf8');
  const at = css.length ? 1 : -1;
  assert(at > 0, 'the Party fullscreen stylesheet must stay');
  const rules = [
    'html body.ns2026 #profileModal:not(.is-hidden) > .modal,',
    'html body.ns2026 #profileModal:not(.is-hidden),\n  html body #profileModal:not(.is-hidden),\n  html body.ns2026 #moduleFormModal:not(.is-hidden),',
    'html body.ns2026 #entryFormModal:not(.is-hidden),\n  html body #entryFormModal:not(.is-hidden) {'
  ];
  for (const selector of rules) {
    const start = css.indexOf(selector);
    const open = start < 0 ? -1 : css.indexOf('{', start);
    const close = open < 0 ? -1 : css.indexOf('}', open);
    assert(start >= 0 && open > start && close > open, 'fullscreen rule missing: ' + selector.slice(0, 60));
    const declarations = css.slice(open + 1, close).replace(/\s+/g, '').toLowerCase().split(';');
    const heights = declarations.filter((declaration) => declaration.startsWith('height:'));
    assert(heights.length === 2 && heights[0] === 'height:100vh!important' && heights[1] === 'height:100dvh!important',
      'each fullscreen modal must have one 100vh fallback followed by one 100dvh override');
  }
});

check('Party OTP overlay and card keep one height fallback each', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'modules', 'aymPartyFullscreenStyle.css'), 'utf8');
  const at = css.length ? 1 : -1;
  assert(at > 0, 'the Party fullscreen stylesheet must stay');
  for (const selector of [
    'html body.ns2026 #aympoOverlay.on,',
    'html body.ns2026 #aympoOverlay.on > .aympo-card,'
  ]) {
    const start = css.indexOf(selector);
    const open = start < 0 ? -1 : css.indexOf('{', start);
    const close = open < 0 ? -1 : css.indexOf('}', open);
    assert(start >= 0 && open > start && close > open, 'Party OTP fullscreen rule missing: ' + selector);
    const declarations = css.slice(open + 1, close).replace(/\s+/g, '').toLowerCase().split(';');
    const heights = declarations.filter((declaration) => declaration.startsWith('height:'));
    assert(heights.length === 2 && heights[0] === 'height:100vh!important' && heights[1] === 'height:100dvh!important',
      'Party OTP overlay and card must have one 100vh fallback followed by one 100dvh override');
  }
});

check('fullscreen workspace and settings rules keep one vh height fallback before the dvh override', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'modules', 'aym-single-file-css-v1-2-55.css'), 'utf8');
  const at = css.length ? 1 : -1;
  assert(at > 0, 'the fullscreen workspace stylesheet must stay');
  const selectors = [
    'body.ns-fullscreen-view #app .view-section.active',
    '.ns-fullscreen-menu',
    'body.ns-fullscreen-module-sheet .ns-sheet',
    'body.ns2026 .entry-modal-overlay',
    'body.ns2026 .entry-modal-overlay > .entry-modal',
    'body.ns2026 #settingsModal',
    'body.ns2026 #settingsModal > .settings-panel',
    'html body.aym-fs-scroll-lock #aymLoanRejectModal:not([style*="display: none"]):not([style*="display:none"])',
    'html body #settingsModal .settings-panel'
  ];
  for (const selector of selectors) {
    let from = 0;
    let rule = null;
    while ((from = css.indexOf(selector, from)) >= 0) {
      const open = css.indexOf('{', from);
      const close = open < 0 ? -1 : css.indexOf('}', open);
      if (open >= 0 && close > open) {
        const candidate = css.slice(open + 1, close).replace(/\s+/g, '').toLowerCase();
        if (candidate.includes('height:100vh!important') && candidate.includes('height:100dvh!important')) {
          rule = candidate;
          break;
        }
      }
      from += selector.length;
    }
    assert(rule, 'fullscreen height rule missing for ' + selector);
    const heights = rule.split(';').filter((declaration) => declaration.startsWith('height:'));
    assert(heights.length === 2 && heights[0] === 'height:100vh!important' && heights[1] === 'height:100dvh!important',
      selector + ' must keep one 100vh fallback followed by one 100dvh override');
  }
});

check('fullscreen pagebar polish inherits base flex alignment and preserves its mobile grid', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'modules', 'aym-single-file-css-v1-2-55.css'), 'utf8');
  const at = css.length ? 1 : -1;
  assert(at > 0, 'the fullscreen workspace stylesheet must stay');
  const rules = [...css.matchAll(/(?:^|\n)\s*body\.ns-fullscreen-view #app \.view-section\.active > \.ns-pagebar\s*\{([^}]*)\}/g)].map((match) => match[1].replace(/\s+/g, '').toLowerCase());
  const base = rules.find((rule) => rule.includes('min-height:58px!important'));
  const polish = rules.find((rule) => rule.includes('gap:clamp(8px,1.2vw,16px)!important'));
  const mobile = rules.find((rule) => rule.includes('grid-template-columns:autominmax(0,1fr)!important'));
  assert(base && base.includes('display:flex!important') && base.includes('align-items:center!important'),
    'the base fullscreen pagebar must retain flex alignment');
  assert(polish && !/display:|align-items:/i.test(polish),
    'the later desktop polish must inherit the base flex alignment');
  assert(mobile && mobile.includes('display:grid!important'), 'the mobile grid override must remain');
});

check('fullscreen message placeholder inherits desktop padding and retains the mobile override', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'modules', 'aym-single-file-css-v1-2-55.css'), 'utf8');
  const at = css.length ? 1 : -1;
  assert(at > 0, 'the fullscreen workspace stylesheet must stay');
  const rules = [...css.matchAll(/(?:^|\n)\s*body\.ns-fullscreen-view #viewMessages \.msg-list > \.no-data\s*\{([^}]*)\}/g)].map((match) => match[1]);
  const base = rules.find((rule) => /place-items:\s*center/.test(rule));
  const polish = rules.find((rule) => /flex:\s*0 1 150px/.test(rule));
  const mobile = rules.find((rule) => /flex-basis:\s*132px/.test(rule));
  assert(base && /padding:\s*24px\s*!important/.test(base), 'the base placeholder must retain its 24px padding');
  assert(polish && !/padding\s*:/i.test(polish), 'the later desktop placeholder polish must inherit that padding');
  assert(mobile && /padding:\s*18px\s*!important/.test(mobile), 'the 820px mobile padding override must remain');
});

check('sync popover max-height keeps one legacy fallback before the dynamic-viewport override', () => {
  if(!html.includes('<link rel="stylesheet" id="aym-sync-status-polish-v1" href="./modules/aym-sync-status-polish-v1.css">')) throw new Error('aym-sync-status-polish must stay wired into the page');
  const syncCss = fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-sync-status-polish-v1.css'), 'utf8');
  const ruleStart = syncCss.indexOf('.sync-status-popover {');
  const ruleEnd = syncCss.indexOf('}', ruleStart);
  assert(ruleStart >= 0 && ruleEnd > ruleStart, 'the sync-status popover rule must stay');
  const rule = syncCss.slice(ruleStart, ruleEnd);
  assert((rule.match(/max-height:\s*calc\(100vh\s*-\s*24px\)/g) || []).length === 1, 'the 100vh fallback must appear exactly once');
  assert((rule.match(/max-height:\s*calc\(100dvh\s*-\s*24px\)/g) || []).length === 1, 'the dynamic viewport override must remain exactly once');
});

check('desktop navigation uses the later superset breakpoint for shared scroll rules', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'modules', 'aym-responsive-tidy.css'), 'utf8');
  assert(css, 'the desktop navigation and layout precision rules must stay together');
  const oldAt = css.indexOf('@media (min-width: 1024px)');
  const oldEnd = css.indexOf('/* ---------- F. Page head', oldAt);
  const oldBlock = css.slice(oldAt, oldEnd);
  assert(oldAt >= 0 && oldEnd > oldAt, 'the legacy 1024px navigation layer must stay');
  assert(oldBlock.includes('-webkit-overflow-scrolling: touch;'), 'the legacy touch-scrolling behavior must remain');
  for (const property of ['overflow-x:', 'overflow-y:', 'scrollbar-width:', 'padding-top:', 'padding-bottom:', '::-webkit-scrollbar', '.ns-nav-btn']) {
    assert(!oldBlock.includes(property), 'the legacy navigation block must not repeat the later superset declaration: ' + property);
  }
  const broadAt = css.indexOf('@media (min-width: 961px)');
  assert(broadAt > oldAt, 'the later 961px superset breakpoint must remain after the legacy block');
  const broadRuleAt = css.indexOf('body.ns2026 .ns-nav-inner {', broadAt);
  const broadRuleEnd = css.indexOf('}', broadRuleAt);
  const broadRule = css.slice(broadRuleAt, broadRuleEnd);
  assert(broadRule.includes('overflow-x: auto !important;') && broadRule.includes('overflow-y: hidden !important;') &&
    broadRule.includes('scrollbar-width: none;') && broadRule.includes('padding: 7px 18px !important;'),
    'the superset navigation rule must retain overflow, scrollbar and spacing behavior');
  assert(css.includes('body.ns2026 .ns-nav-inner::-webkit-scrollbar { display: none; }') &&
    css.includes('body.ns2026 .ns-nav-btn {\n    flex: 0 0 auto !important;'),
    'the superset breakpoint must retain the hidden scrollbar and non-shrinking nav buttons');
});

check('compact studio eyebrow font-size is set once while later spacing polish remains', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'modules', 'evmAeStyles.css'), 'utf8');
  const at = css.length ? 1 : -1;
  assert(at > 0, 'the compact screen polish stylesheet must stay');
  const rules = [...css.matchAll(/body\.ns2026 \.studio-eyebrow\s*\{([^}]*)\}/g)].map((match) => match[1]);
  const sizeRules = rules.filter((rule) => /font-size:\s*var\(--fs-2xs,\.6875rem\)!important/.test(rule));
  assert(sizeRules.length === 1 && /margin-bottom:3px!important/.test(sizeRules[0]),
    'the first compact rule must retain the single 11px font-size declaration');
  assert(rules.some((rule) => /letter-spacing:\.09em!important/.test(rule)), 'the later .09em spacing polish must remain');
  assert(rules.some((rule) => /margin-bottom:2px!important/.test(rule) && /letter-spacing:\.08em!important/.test(rule)),
    'the later margin and .08em spacing polish must remain');
  assert(/body\.ns2026 \.studio-eyebrow, body\.ns2026 \.dash-eyebrow \{ font-size: 10\.5px !important; \}/.test(pageCss),
    'the earlier 10.5px theme rule that the compact 11px rule supersedes must remain');
});

check('sidebar header palette polish inherits the existing screen font size', () => {
  const styles = coreStyles;
  const css = styles.find((style) => style.includes('.ws-pagebar h1 {') && style.includes('.container { padding: 30px 34px;'));
  assert(css, 'the workspace stylesheet must stay');
  const rules = [...css.matchAll(/\.sidebar-collapsible-header\s*\{([^}]*)\}/g)].map((match) => match[1]);
  const base = rules.find((rule) => /color:\s*#536c5f/.test(rule));
  const polish = rules.find((rule) => /color:\s*#abb9d3/.test(rule));
  assert(base && /font-size:\s*11px/.test(base), 'the base collapsible sidebar heading must retain its 11px size');
  assert(polish && !/font-size/i.test(polish), 'the late palette rule must not repeat the font size');
});

check('workspace header polish inherits the existing white background without disturbing mobile rules', () => {
  const styles = coreStyles;
  const css = styles.find((style) => style.includes('.ws-pagebar h1 {') && style.includes('.container { padding: 30px 34px;'));
  assert(css, 'the workspace stylesheet must stay');
  const headers = [...css.matchAll(/(?:^|\n)\s*\.header\s*\{([^}]*)\}/g)].map((match) => match[1]);
  assert(headers.some((rule) => /background:\s*#fff/.test(rule) && /padding:\s*12px 24px/.test(rule)),
    'the original screen header rule must keep its white background');
  const polish = headers.find((rule) => /padding:\s*16px 24px/.test(rule));
  assert(polish && !/background\s*:/i.test(polish), 'the later header polish must not repeat the white background');
  assert(css.includes('.header { padding:10px 12px; gap:6px; }'), 'the mobile header spacing override must remain');
});

check('modal action bar keeps one base sticky rule and its mobile safe-area override', () => {
  if(!html.includes('<link rel="stylesheet" id="aym-v111-fixes" href="./modules/aym-v111-fixes.css">')) throw new Error('aym-v111-fixes must stay wired into the page');
  const base = { 1: fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-v111-fixes.css'), 'utf8') };
  if(!html.includes('<link rel="stylesheet" id="aym-fix-116" href="./modules/aym-fix-116.css">')) throw new Error('aym-fix-116 must stay wired into the page');
const later = { 1: fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-fix-116.css'), 'utf8') };
  assert(base && later, 'both modal action style layers must stay');
  const baseRule = base[1].match(/\.modal \.modal-actions\s*\{([^}]*)\}/);
  assert(baseRule && /position:sticky/.test(baseRule[1]) && /bottom:0/.test(baseRule[1]) &&
    /z-index:6/.test(baseRule[1]) && /box-shadow:0 -10px 16px -14px rgba\(0,0,0,\.45\)/.test(baseRule[1]),
    'the original sticky action-bar rule must retain its complete base behavior');
  assert(!/^\s*\.modal \.modal-actions\s*\{/m.test(later[1]) &&
    /body\.ns2026 \.modal \.modal-actions\{padding-bottom:calc\(8px \+ env\(safe-area-inset-bottom\)\)\}/.test(later[1]),
    'the later layer must keep its mobile safe-area adjustment without repeating the base rule');
});

check('typography polish inherits shared font smoothing and text rendering', () => {
  const styles = coreStyles;
  const core = styles.find((css) => /^\s*body\s*\{[^}]*font-family:\s*var\(--font\)/m.test(css));
  if(!html.includes('<link rel="stylesheet" id="aym-ui-polish" href="./modules/aym-ui-polish.css">')) throw new Error('aym-ui-polish must stay wired into the page');
  const polish = { 1: fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-ui-polish.css'), 'utf8') };
  assert(core && polish, 'the core and typography polish style layers must stay');
  assert(/body\s*\{[^}]*-webkit-font-smoothing:\s*antialiased;[^}]*-moz-osx-font-smoothing:\s*grayscale;[^}]*text-rendering:\s*optimizeLegibility/s.test(core),
    'the shared body rule must keep font smoothing and text rendering');
  const typography = polish[1].match(/\/\* ---------- Typography: kerning, numerals, heading rhythm ---------- \*\/([\s\S]*?)\nh1,/);
  assert(typography && /font-kerning:\s*normal/.test(typography[1]) &&
    /font-variant-ligatures:\s*common-ligatures contextual/.test(typography[1]) &&
    /font-optical-sizing:\s*auto/.test(typography[1]) &&
    !/-webkit-font-smoothing\s*:|-moz-osx-font-smoothing\s*:|text-rendering\s*:/i.test(typography[1]),
    'the typography layer must retain its unique refinements without restating core rendering');
});

check('settings title layout inherits the shared heading alignment', () => {
  if(!html.includes('<link rel="stylesheet" id="settings-header-adjustment-v1-2-42" href="./modules/settings-header-adjustment-v1-2-42.css">')) throw new Error('settings-header-adjustment must stay wired into the page');
  const base = { 1: fs.readFileSync(path.join(ROOT, 'site', 'modules', 'settings-header-adjustment-v1-2-42.css'), 'utf8') };
  if(!html.includes('<link rel="stylesheet" id="settings-heading-inline-title-v1-2-103" href="./modules/settings-heading-inline-title-v1-2-103.css">')) throw new Error('settings-heading-inline must stay wired into the page');
  const latest = { 1: fs.readFileSync(path.join(ROOT, 'site', 'modules', 'settings-heading-inline-title-v1-2-103.css'), 'utf8') };
  assert(base && latest, 'both settings heading layout layers must stay');
  const baseRule = base[1].match(/body #settingsModal \.settings-section-heading\s*\{([^}]*)\}/);
  const latestRule = latest[1].match(/body #settingsModal \.settings-section-heading\s*\{([^}]*)\}/);
  assert(baseRule && /align-items:center !important/.test(baseRule[1]),
    'the original settings heading layer must provide centered alignment');
  assert(latestRule && /grid-template-columns:max-content/.test(latestRule[1]) &&
    !/align-items\s*:/i.test(latestRule[1]),
    'the inline-title layout must keep its grid without repeating shared alignment');
  assert(/@media \(max-width:1050px\)/.test(latest[1]) && /@media \(max-width:640px\)/.test(latest[1]) &&
    /grid-template-columns:max-content minmax\(0,1fr\) max-content max-content/.test(latest[1]),
    'the settings heading tablet and phone layout overrides must remain');
});

check('compact dashboard pagebar polish inherits alignment from the top-nav layer', () => {
  const topnav = [null, fs.readFileSync(path.join(__dirname, '..', 'modules', 'ns2026-topnav.css'), 'utf8')];
  const compact = [null, fs.readFileSync(path.join(__dirname, '..', 'modules', 'evmAeStyles.css'), 'utf8')];
  assert(topnav && /body\.ns2026 \.ws-pagebar\{align-items:center!important\}/.test(topnav[1]),
    'the shared top-nav layer must retain centered workspace pagebar alignment');
  const rules = compact ? [...compact[1].matchAll(/body\.ns2026 \.ws-pagebar\s*\{([^}]*)\}/g)].map((match) => match[1]) : [];
  const polish = rules.find((rule) => /padding-top:0!important/.test(rule));
  assert(polish && !/align-items\s*:/i.test(polish) && /padding-bottom:8px!important/.test(polish) &&
    /row-gap:6px!important/.test(polish),
    'compact pagebar polish must keep its spacing without repeating the shared alignment');
});

check('workspace pagebar polish inherits desktop alignment and keeps the mobile alignment override', () => {
  const styles = coreStyles;
  const css = styles.find((style) => style.includes('.ws-pagebar h1 {') && style.includes('.container { padding: 30px 34px;'));
  assert(css, 'the workspace stylesheet must stay');
  const rules = [...css.matchAll(/(?:^|\n)\s*\.ws-pagebar\s*\{([^}]*)\}/g)].map((match) => match[1]);
  const desktop = rules.find((rule) => /justify-content:\s*space-between/.test(rule));
  const polish = rules.find((rule) => /border-bottom:\s*1px solid #e0e5ef/.test(rule));
  const mobile = rules.find((rule) => /align-items:\s*flex-start/.test(rule));
  assert(desktop && /align-items:\s*center/.test(desktop), 'desktop pagebar must retain its centered alignment');
  assert(polish && !/align-items/i.test(polish), 'the later polish rule must not repeat the desktop alignment');
  assert(mobile, 'the mobile flex-start alignment override must remain');
});

check('workspace pagebar polish inherits the base heading color and retains responsive and theme overrides', () => {
  const base = coreStyles.map((css) => css.match(/\.ws-pagebar h1\s*\{([^}]*)\}/)).find(Boolean);
  assert(base && /color:\s*var\(--navy\)/.test(base[1]), 'the base pagebar heading must retain its navy color');
  const polish = coreStyles.map((css) => css.match(/\.ws-pagebar h1\s*\{\s*font-size:\s*29px;([^}]*)\}/)).find(Boolean);
  assert(polish && !/color\s*:/i.test(polish[1]), 'the later heading polish must not repeat the base color');
  assert(/body\.ns2026 \.ws-pagebar h1\{color:var\(--ns-teal-950\)!important/.test(pageCss),
    'the higher-specificity theme heading color must remain');
  assert(coreStyles.some((css) => /\.ws-pagebar h1\s*\{\s*font-size:\s*23px/.test(css)), 'the mobile heading-size override must remain');
});

check('workspace date polish inherits the base font size and keeps its mobile override', () => {
  const base = coreStyles.map((css) => css.match(/\.ws-date\s*\{([^}]*)\}/)).find(Boolean);
  assert(base && /font-size:\s*11px/.test(base[1]), 'the base workspace date must retain its 11px font size');
  const polish = coreStyles.map((css) => css.match(/\.ws-date\s*\{\s*color:\s*#69758b;\s*background:\s*transparent;\s*border:\s*0;([^}]*)\}/)).find(Boolean);
  assert(polish && !/font-size/i.test(polish[1]), 'the later date polish must not repeat the base font size');
  assert(coreStyles.some((css) => /\.studio-page-actions \.ws-date\s*\{\s*font-size:\s*9px;\s*padding:\s*0;/.test(css)),
    'the more-specific mobile date font-size override must remain');
});

check('dashboard value polish inherits the existing screen margin instead of repeating it', () => {
  assert(coreStyles.some((css) => /\.dash-card \.dash-value\s*\{\s*font-size:\s*\.92rem;\s*margin-top:\s*1px/.test(css)),
    'the dashboard value base margin must remain on its original screen rule');
  const polish = coreStyles.map((css) => css.match(/\.dash-card \.dash-value\s*\{\s*font-size:\s*\.96rem\s*\}/)).find(Boolean);
  assert(polish, 'the later dashboard value font-size polish must remain');
  assert(!/margin-top/i.test(polish[0]), 'the later screen rule must not repeat the existing margin-top value');
});

check('loan terms checkbox remains hidden without a second opacity declaration', () => {
  if(!html.includes('<link rel="stylesheet" id="aym-v111-fixes" href="./modules/aym-v111-fixes.css">')) throw new Error('aym-v111-fixes must stay wired into the page');
  const css = fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-v111-fixes.css'), 'utf8');
  const rules = [...css.matchAll(/(?:^|\n)\s*\.loan-terms-toggle input\[type="checkbox"\]\s*\{([^}]*)\}/g)].map((match) => match[1]);
  const hidden = rules.find((rule) => /max-height:\s*34px/.test(rule));
  const polish = rules.find((rule) => /background-image:\s*none/.test(rule));
  assert(hidden && /opacity:\s*0 !important/.test(hidden), 'the base loan-terms input must remain fully hidden');
  assert(polish && /border:\s*0 !important/.test(polish) && !/opacity\s*:/i.test(polish),
    'the later checkbox polish must keep its border reset without restating opacity');
  assert(/input\[type="checkbox"\]:disabled:not\(\[role="switch"\]\)\{\s*opacity:\s*\.5 !important/.test(css),
    'the more-specific disabled-checkbox opacity must remain');
});

check('PartyLink polish does not restate identical input and switcher hover styles', () => {
  if(!html.includes('<link rel="stylesheet" id="aymplCss" href="./modules/aymplCss.css">')) throw new Error('aymplCss must stay wired into the page');
  const css = fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aymplCss.css'), 'utf8');
  assert((css.match(/\.aympl-opt input\s*\{/g) || []).length === 1,
    'PartyLink input accent-color must stay in one base rule, not be restated by the polish layer');
  const inputRule = css.match(/\.aympl-opt input\s*\{([^}]*)\}/);
  assert(inputRule && /accent-color:\s*var\(--gold,#C9A84C\)/.test(inputRule[1]),
    'the original PartyLink input accent color must remain');
  assert((css.match(/\.aympl-sw-btn:hover\s*\{/g) || []).length === 1,
    'the PartyLink switcher hover rule must have one source');
  const switchers = [...css.matchAll(/\.aympl-sw-btn\s*\{([^}]*)\}/g)].map((match) => match[1]);
  const baseSwitcher = switchers.find((rule) => /display:inline-flex/.test(rule));
  const polishSwitcher = switchers.find((rule) => /color:#fff/.test(rule));
  assert(baseSwitcher && /background:rgba\(255,255,255,\.08\)/.test(baseSwitcher),
    'the original switcher background must remain');
  assert(polishSwitcher && !/background\s*:/i.test(polishSwitcher),
    'the later switcher polish must inherit, not repeat, the base background');
});

check('PartyOnboard polish inherits step badge colors from base rules', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'modules', 'aympoCss.css'), 'utf8');
  const at = css.length ? 1 : -1;
  assert(at > 0, 'the PartyOnboard stylesheet must stay');
  const marks = [...css.matchAll(/\.aympo-mark\s*\{([^}]*)\}/g)].map((match) => match[1]);
  const baseMark = marks.find((rule) => /font-size:15px/.test(rule));
  const polishMark = marks.find((rule) => /box-shadow:inset/.test(rule));
  assert(baseMark && /color:var\(--navy,#0B1A2E\)/.test(baseMark), 'the original PartyOnboard mark color must remain');
  assert(polishMark && !/color\s*:/i.test(polishMark), 'mark polish must not repeat the base color');
  const steps = [...css.matchAll(/(?:^|\n)\s*\.aympo-step\.on i\s*\{([^}]*)\}/g)].map((match) => match[1]);
  const baseStep = steps.find((rule) => /box-shadow:var\(--elev-2/.test(rule));
  const polishStep = steps.find((rule) => /box-shadow:none/.test(rule));
  assert(baseStep && /color:var\(--navy,#0B1A2E\)/.test(baseStep) && /border-color:var\(--gold,#C9A84C\)/.test(baseStep),
    'the base active-step color and border must remain');
  assert(polishStep && !/color\s*:|border-color/i.test(polishStep), 'active-step polish must not repeat the base colors');
  assert(css.includes('body.ns2026 .aympo-mark{background:var(--gray-50,#F8F8F6) !important;color:var(--ns-primary) !important}'),
    'the PartyOnboard theme mark override must remain');
  assert(css.includes('body.ns2026 .aympo-step.on i{background:var(--ns-primary) !important;color:#fff !important;border-color:var(--ns-primary) !important;box-shadow:none !important}'),
    'the higher-specificity active-step theme override must remain');
});

check('global WebKit scrollbar hiding has one source; platform fallbacks remain', () => {
  const rule = 'html::-webkit-scrollbar,body::-webkit-scrollbar,*::-webkit-scrollbar{width:0!important;height:0!important;display:none!important}';
  const allCss = html + '\n' + fs.readdirSync(path.join(ROOT, 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(path.join(ROOT, 'site', 'modules', f), 'utf8')).join('\n');
  assert(allCss.indexOf(rule) === allCss.lastIndexOf(rule), 'the global WebKit scrollbar rule is duplicated');
  if(!html.includes('<link rel="stylesheet" id="aym-shell-scrollbars" href="./modules/aym-shell-scrollbars.css">')) throw new Error('aym-shell-scrollbars must stay wired into the page');
  const shellCss = fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-shell-scrollbars.css'), 'utf8');
  assert(shellCss.includes(rule), 'the early shell must retain the global scrollbar guard');
  if(!html.includes('<link rel="stylesheet" id="aym-brand-scale-scrollbar-v1" href="./modules/aym-brand-scale-scrollbar-v1.css">')) throw new Error('aym-brand-scale-scrollbar-v1 must stay wired into the page');
  const brandCss = fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-brand-scale-scrollbar-v1.css'), 'utf8');
  assert(!brandCss.includes(rule), 'the brand layer must not repeat the WebKit guard');
  assert(brandCss.includes('html,body,*{scrollbar-width:none!important;-ms-overflow-style:none!important}'), 'Firefox / legacy scrollbar fallbacks must stay');
});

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
  /* Table markup also lives in JS modules now (monolith extraction): audit
     the page + every site/modules/*.js source, same content set as before. */
  const auditSource = html + '\n' + fs.readdirSync(path.join(ROOT, 'site', 'modules'))
    .filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(ROOT, 'site', 'modules', f), 'utf8')).join('\n');
  const heads = auditSource.match(/<thead\b[^>]*>[\s\S]*?<\/thead>/gi) || [];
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
check('dashboard label sizing appears once in each responsive density layer', () => {
  const block0 = fs.readFileSync(path.join(__dirname, '..', 'modules', 'evmAeStyles.css'), 'utf8');
  const at = 1, end = block0.length + 1;
  assert(at > 0 && end > at, 'the dashboard density stylesheet must stay');
  const block = block0;
  const rule = /body\.ns2026 \.dash-card \.dash-label\{font-size:var\(--fs-micro,\.625rem\)!important\}/g;
  const count = (block.match(rule) || []).length;
  assert(count === 2, 'expected one compact label-size rule for screen and one for mobile, found ' + count);
});

check('the profile-modal CSS block is not pasted twice any more', () => {
  const n = (pageCss.match(/^\.aympa-box\{/gm) || []).length;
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
  const OPEN = '<link rel="stylesheet" id="aym-ui-polish" href="./modules/aym-ui-polish.css">';
  for (const f of [path.join(ROOT, 'site', 'index.html'), path.join(ROOT, 'index.html')]) {
    const doc = fs.readFileSync(f, 'utf8');
    const at = doc.indexOf(OPEN);
    assert(at > 0, 'the UI polish layer must stay in site/index.html and the root copy');
    const headEnd = doc.indexOf('</head>');
    const close = doc.indexOf('>', at) + 1;
    assert(close <= headEnd, 'the polish layer must live inside <head>');
    if(!doc.includes('<link rel="stylesheet" id="aym-mobile-compatibility" href="./modules/aym-mobile-compatibility.css">')) throw new Error('aym-mobile-compatibility must stay wired into the page');
    const compatOpen = doc.lastIndexOf('<link rel="stylesheet" id="aym-mobile-compatibility"', headEnd);
    assert(compatOpen > close, 'the mobile compatibility layer must come after the polish layer in <head>');
    const afterCompat = doc.slice(doc.indexOf('>', compatOpen) + 1, headEnd);
    assert(!/<style[\s>]/.test(afterCompat) && !/<link rel="stylesheet"/.test(afterCompat), 'the mobile compatibility layer must be the final style layer in <head>');
    const block = fs.readFileSync(path.join(path.dirname(f), 'modules', 'aym-ui-polish.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert(!/content\s*:/.test(block), 'the polish layer must not inject text through content:');
    assert(!/<\/(?!style)/i.test(block) && !/<(?!\/?style)[a-z]/i.test(block), 'the polish layer must not open or close any other element');
  }
});

/* 9 ------------------------------------------------------------------ */
check('the polish layer retunes tokens instead of fighting the app with !important', () => {
  if(!html.includes('<link rel="stylesheet" id="aym-ui-polish" href="./modules/aym-ui-polish.css">')) throw new Error('aym-ui-polish must stay wired into the page');
  const block = fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-ui-polish.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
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
    let block;
    if (at > 0) block = html.slice(at, html.indexOf('</style>', at));
    else {
      assert(html.includes('<link rel="stylesheet" id="' + id + '" href="./modules/' + id + '.css">'), 'the ' + id + ' block must stay wired into the page');
      block = fs.readFileSync(path.join(ROOT, 'site', 'modules', id + '.css'), 'utf8');
    }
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
  /* J10: the overlay CSS ships as modules/party-mobile-email-login.css — the
     style checks read js + css so a rule that moved to the file still counts. */
  const css = fs.readFileSync(path.join(ROOT, 'site', 'modules', 'party-mobile-email-login.css'), 'utf8');
  const src = js + css;
  assert(/font-family:var\(--font,system-ui,sans-serif\)/.test(src), 'the overlay should ride the app font stack with a system fallback');
  assert(/:focus-visible\{outline:2px solid/.test(src), 'the overlay must keep a visible focus ring');
  assert(/min-height:44px/.test(src), 'the overlay inputs and buttons must stay thumb-sized');
  assert(!/border:1px solid #cbd8d1/.test(src), 'that field border was ~1.4:1 on the card — it must stay on var(--line-input,…)');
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
  if (at > 0) return html.slice(at, html.indexOf('</style>', at));
  assert(html.includes('<link rel="stylesheet" id="' + id + '" href="./modules/' + id + '.css">'), 'the ' + id + ' block must stay wired into the page');
  return fs.readFileSync(path.join(ROOT, 'site', 'modules', id + '.css'), 'utf8');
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

/* J8: the three data-URI icons (59,593 B) were extracted to icons/*; every icon
   link must stay file-based so the head keeps its 4 KB size and the service
   worker can precache the artwork. */
check('J8: icon links are files under ./icons/, never data: URIs', () => {
  const iconLinks = html.match(/<link[^>]+rel="(?:icon|apple-touch-icon)"[^>]*>/g) || [];
  assert(iconLinks.length >= 3, 'expected at least 3 icon links, got ' + iconLinks.length);
  for (const tag of iconLinks) {
    const href = (tag.match(/href="([^"]+)"/) || [])[1];
    assert(href && !href.startsWith('data:'), 'icon link must be a file, not a data: URI: ' + tag.slice(0, 120));
  }
  for (const icon of ['icons/favicon.svg', 'icons/favicon-64.png', 'icons/apple-touch-icon-180.png']) {
    assert(html.includes('href="./' + icon + '"'), icon + ' must be linked from the page');
    assert(fs.existsSync(path.join(ROOT, 'site', icon)), 'site/' + icon + ' must exist (build copies it)');
  }
});

for (const c of checks) {
  try { c.fn(); passed++; console.log('  \u2713 ' + c.name); }
  catch (e) { failures.push(c.name); console.log('  \u2717 ' + c.name + '\n      ' + e.message); }
}
if (failures.length) { console.error('\n' + failures.length + ' check(s) failed'); process.exit(1); }
console.log('\n\u2713 all ' + passed + ' checks passed — markup અને CSS સાફ રહ્યાં');
