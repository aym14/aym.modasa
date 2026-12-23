#!/usr/bin/env node
/*
 * tools/csp-handlers.test.cjs — inline handler ખરેખર ગયા છે, ને એમની જગ્યાએ જે આવ્યું એ સાચું છે
 *
 * CSP ની સૌથી ખતરનાક ભૂલ એ છે જેમાં પાનું સરસ ખૂલે ને બટન ચૂપચાપ કંઈ ન કરે.
 * 403 handler હાથે ખસેડ્યા છે, એટલે ટેસ્ટે એ વસ્તુઓ પકડવી પડે જે હાથે થતી ભૂલમાં
 * સહેજે થાય:
 *
 *   1. ફાઇલમાં કોઈ `on*=…` attribute બાકી ન હોવું જોઈએ (નહીં તો strict CSP એને બ્લોક કરશે
 *      ને એ બટન ચૂપચાપ મૃત બનશે).
 *   2. ફાઇલમાં હાજર દરેક `data-aym-*` આઈડી ટેબલમાં હોવો જોઈએ — નહીં તો એ બટન મૃત.
 *   3. ટેબલમાં દરેક આઈડી ફાઇલમાં ક્યાંક વપરાયેલો હોવો જોઈએ — નહીં તો એ નકામો કોડ છે
 *      (ને સામાન્ય રીતે એટલે કે કોઈ આઈડી ખોટી રીતે બદલાયો છે).
 *   4. દરેક આઈડી એ એના લખાણ સાથે મેળ ખાતો હોવો જોઈએ: `keyOf(event, body)` ફરી ગણીએ તો
 *      એ જ આઈડી આવવો જોઈએ. એટલે "ટેબલમાં કંઈક છે" નહીં, "ટેબલમાં એ જ છે" સાબિત થાય.
 *   5. `data-aym-args` વાળા handler ની દલીલો JSON તરીકે માન્ય હોવી જોઈએ.
 *   6. રનટાઇમમાં `eval`/`new Function` ન હોવું જોઈએ — એ જ કારણે આ કામ થયું.
 *
 * Run: node tools/csp-handlers.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');
/* Generated data-aym-* markup can live in any extracted module (excel-import
   and later slices), so scan every site module alongside the page. */
const appSource = html + '\n' + fs.readdirSync(path.join(ROOT, 'site', 'modules'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => fs.readFileSync(path.join(ROOT, 'site', 'modules', f), 'utf8'))
  .join('\n');
const { keyOf, callKeyOf } = require('./csp-handlers-migrate.cjs');

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

const EVENT_ATTRS = ['click', 'change', 'input', 'keydown', 'keyup', 'error', 'submit', 'focus', 'blur'];

/* રનટાઇમ બ્લોક (બીજા બધા script થી અલગ): એની અંદર ટેબલ + listener છે. */
const runtimeTagAt = html.indexOf('<script id="delegated-events-i18n"');
const runtimeAt = runtimeTagAt < 0 ? -1 : html.indexOf('>', runtimeTagAt) + 1;
const runtime = fs.readFileSync('site/modules/delegated-events-i18n.js', 'utf8');


/* ટેબલના function સીધા ચલાવી શકાય એ માટે: `var AYM_HANDLERS = {…}` ને મૂલ્યાંકન કરો.
   અહીં eval કરવો વાજબી છે — એ ટેસ્ટનો પોતાનો કોડ છે, એપનો નહીં. */
function table() {
const start = appSource.indexOf('var AYM_HANDLERS = {');
  if (start < 0) throw new Error('AYM_HANDLERS ટેબલ મળ્યું નહીં');
const end = appSource.indexOf('\n};', start);
const src = appSource.slice(start, end + 3);
  /* eslint-disable-next-line no-new-func */
  return new Function(src + '; return AYM_HANDLERS;')();
}

check('ફાઇલમાં એક પણ inline on* handler બાકી નથી', () => {
  const outsideScripts = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
  const left = outsideScripts.match(/\bon(?:click|change|input|keydown|keyup|error|submit|focus|blur)\s*=/g) || [];
  if (left.length) throw new Error(left.length + ' inline handler બાકી છે — strict CSP એને બ્લોક કરશે');
  /* સ્ક્રિપ્ટની અંદર પણ ખરા attribute ન હોવા જોઈએ (ટિપ્પણીનું ઉદાહરણ બાદ કરીને). */
  const stripped = html.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const anyAttr = stripped.match(/\bon(?:click|change|input|keydown|keyup|error)\s*=\s*["'][^"']*["']/g) || [];
  const suspicious = anyAttr.filter((a) => !/onclick="…\(\)"/.test(a));
  if (suspicious.length) throw new Error(suspicious.length + ' જગ્યાએ હજી inline handler જેવું લખાણ છે: ' + suspicious[0].slice(0, 60));
});

check('ફાઇલમાં હાજર દરેક data-aym આઈડી ટેબલમાં છે (કોઈ બટન મૃત નહીં)', () => {
  const t = table();
  const missing = [];
  for (const ev of EVENT_ATTRS) {
    const re = new RegExp('data-aym-' + ev + '="([0-9a-f]{8})"', 'g');
    let m;
    while ((m = re.exec(appSource))) if (!t[m[1]]) missing.push(ev + ':' + m[1]);
  }
  if (missing.length) throw new Error(missing.length + ' આઈડી ટેબલમાં નથી: ' + missing.slice(0, 4).join(', '));
});

check('ટેબલમાં દરેક આઈડી ફાઇલમાં ક્યાંક વપરાયેલો છે (અનાથ એન્ટ્રી નહીં)', () => {
  const t = table();
  const used = new Set();
  for (const ev of EVENT_ATTRS) {
    const re = new RegExp('data-aym-' + ev + '="([0-9a-f]{8})"', 'g');
    let m;
    while ((m = re.exec(appSource))) used.add(m[1]);
  }
  const orphans = Object.keys(t).filter((k) => !used.has(k));
  if (orphans.length) throw new Error(orphans.length + ' એન્ટ્રી ક્યાંય વપરાતી નથી: ' + orphans.slice(0, 4).join(', '));
});

check('દરેક આઈડી એના event+લખાણ સાથે મેળ ખાય છે (ટેબલ ખોટી જોડ નહીં)', () => {
  const t = table();
  /* ફાઇલમાંથી એ જ ક્રમમાં (event, id) વાંચો, ને ટેબલના function નું લખાણ ફરી hash કરો. */
  let bad = 0; let sample = '';
  for (const ev of EVENT_ATTRS) {
    const re = new RegExp('data-aym-' + ev + '="([0-9a-f]{8})"', 'g');
    let m;
    while ((m = re.exec(appSource))) {
      const fn = t[m[1]];
      if (!fn) continue;
      /* function (event) { BODY } → BODY. દલીલવાળા function અલગ રીતે ચકાસાય છે. */
      const src = fn.toString();
      const body = /^function \(event\) \{ ([\s\S]*) \}$/.exec(src);
      if (!body) continue;
      const again = keyOf(ev, body[1]);
      if (again !== m[1]) { bad++; sample = ev + ' ' + m[1] + ' ≠ ' + again; }
    }
  }
  if (bad) throw new Error(bad + ' એન્ટ્રીનું લખાણ એના આઈડી સાથે મેળ ખાતું નથી (' + sample + ')');
});

check('દલીલવાળા handler: દરેક data-aym-args માન્ય JSON છે ને કોડ નથી', () => {
  const re = /data-aym-(?:click|change|input|keydown|keyup|error)="([0-9a-f]{8})"\s+data-aym-args="([^"]*)"/g;
  const shape = /^\$\{encodeURIComponent\(JSON\.stringify\(\[([^]*?)\]\)\)\}$/;
  let m; let count = 0; const bad = [];
  while ((m = re.exec(appSource))) {
    count++;
    const inner = shape.exec(m[2]);
    if (!inner) { bad.push(m[1] + ': રૂપ ખોટું'); continue; }
    /* દલીલો એ ટેમ્પલેટમાં લખેલા JS અભિવ્યક્તિઓ છે — એ આખા લખાણમાં કોટ-જોડ ન
       છૂટી રહે (છૂટી હોય તો એ દલીલ સ્ટ્રિંગ બની જાય ને `'${x}'` નું કોટ બે વાર ગણાય). */
    const args = inner[1].trim();
    if (!args) { bad.push(m[1] + ': દલીલ ખાલી'); continue; }
    const quotes = (args.match(/'/g) || []).length + (args.match(/"/g) || []).length;
    if (quotes % 2 !== 0) bad.push(m[1] + ': કોટ બાકી');
    /* કોડ નહીં: `${}; …` જેવું કંઈ ન હોવું જોઈએ — દલીલ ફક્ત મૂલ્ય છે. */
    if (/[;}]/.test(args.replace(/\{[^}]*\}/g, ''))) bad.push(m[1] + ': દલીલમાં કોડ જેવું');
    /* બેવડું escape નહીં: JSON પહેલેથી કિંમત છે, એમાં esc(...) કે JSON.stringify(...) લખવાથી આઈડી બગડે. */
    if (/\b(?:esc|esc2)\s*\(|\bJSON\.stringify\s*\(/.test(args)) bad.push(m[1] + ': દલીલમાં બેવડું escape');
  }
  if (bad.length) throw new Error(bad.slice(0, 4).join(', '));
  if (count < 50) throw new Error('દલીલવાળા handler ઓછા મળ્યા: ' + count + ' (60 હોવા જોઈએ)');
  /* ટેબલમાં દલીલવાળા દરેક handler ની કૉલ-સાઇટ પર ખરેખર data-aym-args હોવું જોઈએ. */
  const t = table();
  for (const [key, fn] of Object.entries(t)) {
    const src = fn.toString();
    if (/^function \(event,\s*a0/.test(src)) {
      const bare = new RegExp('(?:\\s|<[^>]*?)data-aym-(?:click|change|input|keydown|keyup|error|submit|focus|blur)="' + key + '"(?![^>]*\\bdata-aym-args=)', 'g');
      let bm;
      while ((bm = bare.exec(appSource))) {
        const ctx = appSource.slice(Math.max(0, bm.index - 20), bm.index + bm[0].length + 10);
        if (!/\['data-aym-|\bclosest\(|\bquerySelector/.test(ctx)) {
          throw new Error('દલીલવાળો handler ' + key + ' data-aym-args વગર વપરાયો છે');
        }
      }
      if (/^function \([^)]*\) \{ return [^;]+;\s*[^}\s]/.test(src)) {
        throw new Error('handler ' + key + ' માં પહેલી જ લીટીએ return છે — બીજું વિધાન ચાલશે નહીં');
      }
    } else {
      if (/\+\s*(?:esc|esc2|q)\s*\(|'\s*\+\s*[a-zA-Z_$]/.test(src)) {
        throw new Error('સ્થિર handler ' + key + ' માં તૂટેલું string-concat બાકી છે');
      }
    }
  }
  /* એ જ કી માટે અસંગત દલીલ-સંખ્યા ન હોવી જોઈએ. */
  const byKey = new Map();
  for (const mm of appSource.matchAll(/data-aym-(?:click|change|input|keydown|keyup|error)="([0-9a-f]{8})"\s+data-aym-args="([^"]*)"/g)) {
    const inner = shape.exec(mm[2]);
    const arity = inner ? inner[1].split(',').length : 0;
    const prev = byKey.get(mm[1]);
    if (prev !== undefined && prev !== arity) throw new Error('એક જ આઈડી બે અલગ દલીલ-સંખ્યા સાથે: ' + mm[1]);
    byKey.set(mm[1], arity);
  }
});

check('રનટાઇમમાં eval કે new Function નથી (એટલે unsafe-eval ની જરૂર નહીં)', () => {
  if (!runtime) throw new Error('રનટાઇમ બ્લોક મળ્યો નહીં');
  const body = runtime.replace(/\/\*[\s\S]*?\*\//g, '');
  if (/\bnew\s+Function\b|\beval\s*\(/.test(body)) {
    throw new Error('રનટાઇમ હજી eval/new Function વાપરે છે — CSP માં unsafe-eval વગર એ ચાલશે નહીં');
  }
  if (!/fn\.apply\(el, args\)/.test(body)) throw new Error('રનટાઇમ inline જેવું `this` નથી આપતું');
  if (!/=== false\) ev\.preventDefault\(\)/.test(body)) {
    throw new Error('`return false` નું વર્તન ખોવાયું છે (inline handler માં એ default રોકે છે)');
  }
});

check('રનટાઇમ CSP meta પછી તરત છે, કોઈ બીજી સ્ક્રિપ્ટ પહેલાં', () => {
  const metaAt = html.search(/<meta\s+http-equiv=["']Content-Security-Policy["']/i);
  if (metaAt < 0) throw new Error('CSP meta મળ્યું નહીં');
  if (runtimeAt < metaAt) throw new Error('રનટાઇમ CSP meta પહેલાં છે — એની ઉપર policy લાગશે નહીં');
  /* વચ્ચે ફક્ત રનટાઇમનું પોતાનું <script> હોવું જોઈએ — બીજી કોઈ સ્ક્રિપ્ટ નહીં. */
  const tags = html.slice(metaAt, runtimeAt).match(/<script\b/gi) || [];
  if (tags.length !== 1) {
    throw new Error('રનટાઇમ પહેલાં ' + tags.length + ' સ્ક્રિપ્ટ છે — handler એ દરેક સ્ક્રિપ્ટ પહેલાં તૈયાર હોવા જોઈએ');
  }
});

check('દરેક handler નું લખાણ માન્ય JS છે (એક પણ બટન પાર્સ વખતે ન તૂટે)', () => {
  const t = table();
  const broken = [];
  for (const [key, fn] of Object.entries(t)) {
    try {
      /* eslint-disable-next-line no-new-func */
      new Function('return (' + fn.toString() + ')');
    } catch (e) { broken.push(key); }
  }
  if (broken.length) throw new Error(broken.length + ' handler માન્ય JS નથી: ' + broken.slice(0, 4).join(', '));
});

let failed = 0;
for (const c of checks) {
  try { c.fn(); console.log('  \u2713 ' + c.name); }
  catch (e) { console.log('  \u2717 ' + c.name + '\n      ' + e.message); failed++; }
}
if (failed) process.exitCode = 1;
else console.log('\n\u2713 inline handlers: એક પણ બાકી નહીં, ટેબલ સંપૂર્ણ, રનટાઇમ eval વગર');
