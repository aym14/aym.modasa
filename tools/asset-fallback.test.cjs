#!/usr/bin/env node
/*
 * tools/asset-fallback.test.cjs — બહારની ફાઇલ બ્લોક થાય ત્યારે એપ ચૂપ ન રહે
 *
 * index.html પોતાની અંદર જ આઇકોન-ફોન્ટ, jsPDF, html2canvas ને QR રાખે છે. બહારની
 * લિંક (jsDelivr, Google Fonts) ફક્ત એટલા માટે છે કે સ્થાનિક ફાઇલ ક્યારેક ન મળે.
 * CSP લાગુ થયા પછી એ લિંક બ્લોક થશે — ને પહેલાં એ ચૂપચાપ નિષ્ફળ જતી હતી:
 * આઇકોન ગાયબ, કોઈ કારણ દેખાય નહીં, વપરાશકર્તાને ખબર પણ ન પડે.
 *
 * આ ટેસ્ટ ત્રણ વાત પકડે છે:
 *   1. બહારની દરેક <link>/<script> પર error પકડાય છે (એટલે block થવું દેખાય).
 *   2. એક પણ નિષ્ફળતા પર વપરાશકર્તાને દેખાય એવી ચેતવણી આવે — ટોસ્ટ નહીં.
 *   3. બંધ કર્યા પછી એ ફરી ન આવે, પણ aym:reset-asset-warning થી પાછી આવે.
 *
 * Run: node tools/asset-fallback.test.cjs     (jsdom જોઈએ — npm install)
 */
'use strict';

const fs = require('fs');
const path = require('path');

let JSDOM, VirtualConsole;
try {
  ({ JSDOM, VirtualConsole } = require('jsdom'));
} catch (e) {
  console.error('  - jsdom નથી (' + (e && e.message ? e.message.split('\n')[0] : e) + '). `npm install` પછી ચલાવો.');
  process.exit(1);
}

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');
const pageCss = html + '\n' + fs.readdirSync(path.join(ROOT, 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(path.join(ROOT, 'site', 'modules', f), 'utf8')).join('\n');
const resource = require('./local-resource-loader.cjs');
const repairJs = fs.readFileSync(path.join(ROOT, 'site', 'modules', 'asset-repair-loader.js'), 'utf8');

/* ------------------------------------------------------------------ static checks */

function repairTracksEveryExternal() {
const start = repairJs.indexOf('function repair()');
const end = repairJs.indexOf('function start()', start);
  const block = start > -1 && end > start ? repairJs.slice(start, end) : '';
  if (!block) throw new Error('self-repair નો repair() બ્લોક મળ્યો નહીં — ફાઇલ બદલાઈ હોય તો આ ચેક સુધારો');

  const untracked = [];
  for (const m of block.matchAll(/\b(addCss|addJs)\(\s*'/g)) {
    /* દરેક કૉલ track(...) ની અંદર હોવો જોઈએ. */
    const lineStart = block.lastIndexOf('\n', m.index) + 1;
    if (!/\btrack\(/.test(block.slice(lineStart, m.index))) untracked.push(m[0] + ' (index ' + m.index + ')');
  }
  if (untracked.length) throw new Error('track() વગરની લાઇન — બ્લોક થાય તો ખબર ન પડે: ' + untracked.join(', '));
  /* J4 moved the last page-level copy out of html; the self-repair listener
     (track() → el.addEventListener('error')) lives in the module itself. */
  if (!/addEventListener\('error'/.test(repairJs)) throw new Error('error લિસનર મળ્યું નહીં');
}

function warningIsABanner() {
const start = repairJs.indexOf('window.aymShowAssetWarning = function');
  if (start < 0) throw new Error('aymShowAssetWarning બન્યું નથી');
const end = repairJs.indexOf('aym:reset-asset-warning');
  const fn = repairJs.slice(start, end > start ? end : start + 2500);
  if (!/setAttribute\('role',\s*'status'\)|role='status'/.test(fn)) {
    throw new Error('બેનર પર role="status" નથી — સ્ક્રીન-રીડર એ વાંચશે નહીં');
  }
  if (!/localStorage\.getItem\(WARN_KEY\)/.test(fn)) throw new Error('બંધ કરેલી ચેતવણી યાદ રહેતી નથી');
  if (!fn.includes("bar.className = 'aym-asset-warning'") || fn.includes('style.cssText')) throw new Error('બેનરનું layout stylesheet classesથી આવવું જોઈએ');
  for (const selector of ['.aym-asset-warning {', '.aym-asset-warning__text {', '.aym-asset-warning__dismiss {']) {
    if (!pageCss.includes(selector)) throw new Error('missing banner stylesheet class ' + selector);
  }
}

/* ------------------------------------------------------------------ runtime check */

/* index.html ને એક અસલી પેજની જેમ ચલાવે, પછી repair() ને "સ્થાનિક ફોન્ટ નથી" એવું દેખાડે. */
async function bannerLifecycle() {
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    resources: resource(path.join(ROOT, 'site')),
    virtualConsole: new VirtualConsole(),
    url: 'https://aym14.github.io/aym.modasa/',
    beforeParse(w) {
      /* jsdom માં ન હોય એવી બ્રાઉઝર-સુવિધાઓ, ફક્ત બૂટ માટે. */
      w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.HTMLCanvasElement.prototype.getContext = () => null;
      w.scrollTo = () => {};
    },
  });
  const w = dom.window;

  /* jsdom માં ડોક્યુમેન્ટ 'interactive' હોય છે એટલે repair() `load` પર ચાલે (૩૫૦ms પછી).
     એટલે override load પછી કરીએ — પહેલાં કરીએ તો એ પોતાની જગ્યાએ ન પહોંચે. */
  if (w.document.readyState !== 'complete') {
    await new Promise((r) => w.addEventListener('load', r, { once: true }));
  }
  const real = w.getComputedStyle.bind(w);
  w.getComputedStyle = (el, pseudo) => (pseudo === '::before' ? { content: 'none' } : real(el, pseudo));

  /* repair() નો ૩૫૦ms ટાઈમર પૂરો થાય એટલી રાહ. */
  await new Promise((r) => setTimeout(r, 900));

  const steps = [];
  const add = (name, ok) => steps.push([name, ok]);

  const link = w.document.getElementById('aymFaCdn');
  add('repair added a fallback stylesheet', !!link);
  if (!link) return steps;

  /* CSP-બ્લોક થયેલી stylesheet એ જ રીતે નિષ્ફળ જાય છે. */
  link.dispatchEvent(new w.Event('error'));
  const banner = w.document.getElementById('aymAssetWarning');
  add('banner shown on failure', !!(banner && banner.classList.contains('aym-asset-warning') && banner.querySelector('.aym-asset-warning__text') && banner.querySelector('.aym-asset-warning__dismiss')));

  const btn = w.document.querySelector('#aymAssetWarning button');
  add('dismiss button present', !!btn);
  if (btn) btn.click();
  add('banner gone after dismiss', !w.document.getElementById('aymAssetWarning'));
  add('dismissal remembered', w.localStorage.getItem('aym_asset_warning_dismissed_v1') === '1');

  w.aymShowAssetWarning();
  add('no nag while dismissed', !w.document.getElementById('aymAssetWarning'));

  w.dispatchEvent(new w.Event('aym:reset-asset-warning'));
  w.aymShowAssetWarning();
  add('a repair can warn again after reset', !!w.document.getElementById('aymAssetWarning'));

  w.close();
  return steps;
}

/* ------------------------------------------------------------------ run */

(async () => {
  let failed = 0;

  for (const [name, fn] of [
    ['self-repair દરેક બહારની ફાઇલ પર error પકડે છે', repairTracksEveryExternal],
    ['ચેતવણી ટોસ્ટ નથી — દેખાય એવું, બંધ કરી શકાય એવું બેનર છે', warningIsABanner],
  ]) {
    try { fn(); console.log('  \u2713 ' + name); }
    catch (e) { console.log('  \u2717 ' + name + '\n      ' + e.message); failed++; }
  }

  const expected = {
    'repair added a fallback stylesheet': true,
    'banner shown on failure': true,
    'dismiss button present': true,
    'banner gone after dismiss': true,
    'dismissal remembered': true,
    'no nag while dismissed': true,
    'a repair can warn again after reset': true,
  };
  try {
    const steps = await bannerLifecycle();
    const bad = steps.filter(([name, ok]) => expected[name] !== ok);
    if (!steps.length) throw new Error('repair() ચાલ્યું જ નહીં — સ્થાનિક ફોન્ટ પ્રોબ કે લોડ-ક્રમ બદલાયો હોય');
    if (bad.length) {
      for (const [name, ok] of steps) console.log('      ' + (expected[name] === ok ? '\u2713' : '\u2717') + ' ' + name + ' → ' + ok);
      throw new Error(bad.length + ' પગલું ખોટું');
    }
    console.log('  \u2713 બ્લોક થયેલી ફાઇલ પર બેનર આવે, બંધ થાય, ને ફરી ન પરેશાન કરે');
  } catch (e) {
    console.log('  \u2717 બ્લોક થયેલી ફાઇલ પર બેનર આવે, બંધ થાય, ને ફરી ન પરેશાન કરે\n      ' + e.message);
    failed++;
  }

  if (failed) {
    console.log('\n' + failed + ' ચેક ફેલ — બ્લોક થયેલી ફાઇલ ફરી ચૂપચાપ નિષ્ફળ જશે');
    process.exit(1);
  }
  console.log('\n\u2713 asset fallback: બહારની ફાઇલ બ્લોક થાય તો વપરાશકર્તાને ખબર પડે છે');
})();
