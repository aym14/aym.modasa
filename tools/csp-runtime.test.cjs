#!/usr/bin/env node
/*
 * tools/csp-runtime.test.cjs — CSP હેઠળ એપ ખરેખર ચાલે છે?
 *
 * સ્ટેટિક ટેસ્ટ કહી શકે કે policy લખાયેલી છે ને hashes મેળ ખાય છે. એ કહી શકતી નથી કે
 * પાનું ખૂલે છે. CSP ની ભૂલ સામાન્ય રીતે એવી હોય છે: પાનું ખૂલે, લોગિન દેખાય, પણ
 * અડધા બટન ન કામ કરે — ને કારણ ફક્ત console માં હોય.
 *
 * એટલે આ ટેસ્ટ અસલી `site/index.html` ને jsdom માં ચલાવે છે અને એ વસ્તુઓ તપાસે છે જે
 * CSP ને કારણે ચૂપચાપ તૂટી શકે:
 *
 *   1. બધા ઇનલાઇન બ્લોક ચાલ્યા (LedgerRuntime, i18n, નેવિગેશન, ચેતવણી બન્યાં).
 *   2. દરેક hash ખરેખર એક ચાલતા બ્લોક સાથે મેળ ખાય (એક પણ વધારાનું નહીં).
 *   3. કોઈ બ્લોક ગતિશીલ રીતે ઇનલાઇન સ્ક્રિપ્ટ બનાવતું નથી (એ hash વગર ચાલશે નહીં).
 *   4. style-src 'unsafe-inline' વગર ચાલે — એપમાં runtime style= / <style> injection નથી
 *      (J10), ને એ વાત અહીં ચકાસાય છે (html + દરેક shipped non-vendor js file).
 *
 * Run: node tools/csp-runtime.test.cjs          (jsdom જોઈએ)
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
const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'site', 'csp-policy.json'), 'utf8'));
const { inlineBlocks, hashList } = require('./csp-hashes.cjs');
const LocalResourceLoader = require('./local-resource-loader.cjs');

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

/* ------------------------------------------------------------------ static */

check('દરેક hash એક ચાલતા બ્લોક સાથે જોડાયેલો છે (એક પણ અનાથ નહીં)', () => {
  const shipped = new Set((policy.script_hashes || {}).list || []);
  const actual = hashList(html);
  if (actual.length !== shipped.size) {
    throw new Error('બ્લોક ' + actual.length + ', hash ' + shipped.size + ' — `npm run csp:hashes` ચલાવો');
  }
  for (const h of actual) if (!shipped.has(h)) throw new Error('આ બ્લોકનો hash policy માં નથી: ' + h);
});

check('એપ ગતિશીલ રીતે ઇનલાઇન સ્ક્રિપ્ટ બનાવતી નથી', () => {
  /* src વગરનું <script> element બનાવવું = hash વગરની ઇનલાઇન સ્ક્રિપ્ટ = CSP બ્લોક કરશે. */
  const pattern = /createElement\(\s*['"]script['"]\s*\)/g;
  let m;
  while ((m = pattern.exec(html))) {
    const after = html.slice(m.index, m.index + 400);
    const assignsText = /\.(text|textContent|innerHTML)\s*=/.test(after);
    const assignsSrc = /\.src\s*=/.test(after);
    if (assignsText && !assignsSrc) {
      throw new Error('script element બની રહ્યું છે ને એમાં લખાણ ભરાય છે (hash વગર ચાલશે નહીં): ' +
        after.slice(0, 90).replace(/\s+/g, ' '));
    }
  }
});

check("style-src 'unsafe-inline' નથી — J10 પછી એપ runtime style injection વાપરતી નથી", () => {
  const d = /content=(?:"([^"]*)"|'([^']*)')/i.exec(
    /<meta\s+http-equiv=["']Content-Security-Policy["']\s+content=(?:"[^"]*"|'[^']*')/i.exec(html)[0])[1];
  const styleSrc = (d.split(';').find((p) => /^\s*style-src/.test(p)) || '');
  if (/unsafe-inline/.test(styleSrc)) {
    throw new Error("style-src માં 'unsafe-inline' છે — J10 પછી એ જરૂરી નથી, કાઢી નાખો");
  }
  /* comments strip: a note that SAYS setAttribute('style') is not a usage. */
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  if (/\sstyle\s*=\s*["']/.test(strip(html))) {
    throw new Error('markup માં style= attribute છે — style-src strict હેઠળ એ block થશે');
  }
  const jsFiles = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'))
    .map((f) => path.join(ROOT, f))
    .concat(fs.readdirSync(path.join(ROOT, 'modules'))
      .filter((f) => f.endsWith('.js') && !f.startsWith('vendor-'))
      .map((f) => path.join(ROOT, 'modules', f)));
  for (const f of jsFiles) {
    const src = strip(fs.readFileSync(f, 'utf8'));
    const rel = path.relative(ROOT, f);
    if (/setAttribute\(\s*['"]style/.test(src)) {
      throw new Error(rel + " setAttribute('style') વાપરે છે — CSSOM (el.style.x / cssText) વાપરો");
    }
    if (/createElement\(\s*['"]style['"]/.test(src)) {
      throw new Error(rel + ' runtime <style> બનાવે છે — file માં મોકલો (J10)');
    }
    if (/['"]<style>/.test(src)) {
      throw new Error(rel + ' innerHTML માં <style> મોકલે છે — file માં મોકલો (J10)');
    }
  }
  return "style-src 'self', " + jsFiles.length + ' shipped js files clean';
});

/* ------------------------------------------------------------------ runtime */

async function boot() {
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', (e) => {
    const m = String((e && e.message) || '');
    if (!/Not implemented/.test(m)) errors.push(m.slice(0, 160));
  });
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    resources: LocalResourceLoader(path.join(ROOT, 'site')),
    virtualConsole: vc,
    url: 'https://aym14.github.io/aym.modasa/',
    beforeParse(w) {
      w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      /* jsdom માં નથી, બ્રાઉઝરમાં છે — ફક્ત બૂટ માટે. */
      w.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
      w.cancelAnimationFrame = (id) => clearTimeout(id);
      w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.HTMLCanvasElement.prototype.getContext = () => null;
      w.scrollTo = () => {};
    },
  });
  await new Promise((r) => setTimeout(r, 400));
  return { w: dom.window, errors };
}

(async () => {
  let { w, errors } = { w: null, errors: [] };
  try {
    ({ w, errors } = await boot());
  } catch (e) {
    console.log('  \u2717 પાનું ચાલ્યું\n      ' + e.message);
    process.exit(1);
  }

  const runtimeChecks = [
    ['પાનું ભૂલ વગર ચાલ્યું', () => {
      if (errors.length) throw new Error(errors.join(' | '));
    }],
    ['CSP પછી પણ LedgerRuntime બન્યું (બ્લોક #9 ચાલ્યો)', () => {
      if (!w.LedgerRuntime) throw new Error('LedgerRuntime નથી — મુખ્ય સ્ક્રિપ્ટ ચાલી નહીં');
      if (w.LedgerRuntime.names.length < 30) throw new Error('bridge અધૂરું: ' + w.LedgerRuntime.names.length + ' નામ');
    }],
    ['ભાષાંતર અને ભાષા-બદલી ચાલુ (બ્લોક #26 ચાલ્યો)', () => {
      if (typeof w.aymTranslate !== 'function') throw new Error('aymTranslate નથી');
      if (typeof w.aymSetLang !== 'function') throw new Error('aymSetLang નથી');
      const out = w.aymTranslate('સેવ કરો');
      if (!out || out === 'સેવ કરો') throw new Error('અંગ્રેજીમાં અનુવાદ ન થયો: ' + out);
    }],
    ['બહારની ફાઇલ બ્લોક થાય તો ચેતવણી બની શકે (બ્લોક #43 ચાલ્યો)', () => {
      if (typeof w.aymShowAssetWarning !== 'function') throw new Error('aymShowAssetWarning નથી');
      w.aymShowAssetWarning();
      const bar = w.document.getElementById('aymAssetWarning');
      if (!bar) throw new Error('બેનર બન્યું નહીં');
      if (!bar.textContent.trim()) throw new Error('બેનરમાં લખાણ નથી');
    }],
    ['ડેટા-બ્લોક વંચાય છે (application/json ચાલ્યું)', () => {
      const el = w.document.getElementById('aymVersionJson');
      if (!el) throw new Error('aymVersionJson નથી');
      const v = JSON.parse(el.textContent);
      if (!v.version || !v.code) throw new Error('version manifest અધૂરું');
    }],
  ];

  let failed = 0;
  for (const c of checks) {
    try { c.fn(); console.log('  \u2713 ' + c.name); }
    catch (e) { console.log('  \u2717 ' + c.name + '\n      ' + e.message); failed++; }
  }
  for (const [name, fn] of runtimeChecks) {
    try { fn(); console.log('  \u2713 ' + name); }
    catch (e) { console.log('  \u2717 ' + name + '\n      ' + e.message); failed++; }
  }

  try { w.close(); } catch (_) {}
  if (failed) {
    console.log('\n' + failed + ' ચેક ફેલ — આ પાનું CSP હેઠળ અધૂરું ચાલશે');
    process.exit(1);
  }
  console.log('\n\u2713 CSP હેઠળ પાનું પૂરું ચાલે છે (' + (runtimeChecks.length + checks.length) + ' ચેક)');
})();
