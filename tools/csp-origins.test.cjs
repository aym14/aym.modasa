#!/usr/bin/env node
/*
 * tools/csp-origins.test.cjs — CSP ની origin-યાદી કોડ સાથે સરખી રહે
 *
 * CSP લગાવતી વખતે સૌથી સામાન્ય ભૂલ બેમાંથી એક હોય છે:
 *
 *   1. યાદીમાં એવું origin ભૂલાઈ જાય જે પેજ ખરેખર વાપરે — તો એ સુવિધા
 *      ચૂપચાપ તૂટે (આઇકોન ગાયબ, PDF એક્સપોર્ટ ન થાય), અને error પણ ન દેખાય.
 *   2. યાદીમાં એવું origin રહી જાય જે વપરાતું જ નથી — તો CSP નબળી પડે,
 *      કારણ કે દરેક વધારાનું origin એક વધારાનો રસ્તો છે.
 *
 * એટલે આ ચેક **બંને દિશા** ચકાસે છે: કોડમાં વપરાયેલું દરેક origin યાદીમાં
 * હોવું જોઈએ, અને યાદીમાંનું દરેક origin કોડમાં ક્યાંક વપરાતું હોવું જોઈએ.
 *
 * કોડમાંથી origin કાઢવા માટે ફક્ત "નેટવર્ક સિંક" જોવાય છે — fetch(), addCss(),
 * addJs(), અને static <link>/<script>/<img>. ટિપ્પણીમાં પડેલી લિંક (દા.ત. PDF
 * સ્પેકની લિંક) કોડ નથી, એટલે એ ગણાતી નથી; ટિપ્પણી પહેલાં કાઢી નાખીએ છીએ.
 *
 * Run: node tools/csp-origins.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, 'site');
const POLICY = path.join(SITE, 'csp-policy.json');

const files = ['index.html', 'sw.js', ...fs.readdirSync(SITE).filter((f) => f.endsWith('.js')),
  ...fs.readdirSync(path.join(SITE, 'modules')).filter((f) => f.endsWith('.js')).map((f) => 'modules/' + f)];
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

/* જે origin કોઈ ચોક્કસ નિર્દેશમાં જાય છે, એ દરેક અહીં ભેગું થાય. */
const seen = { script: new Map(), style: new Map(), img: new Map(), connect: new Map(), nav: new Map() };

/* કેટલાંય origin સીધા fetch(...) માં નથી લખાયાં — કન્ફિગમાંથી આવે છે, ને કોડમાં
   એક default/fallback રહે છે (દા.ત. Supabase project URL). એ પણ "પહોંચી શકાય એવું"
   origin છે, એટલે એને અલગ ગણીએ — નહીં તો યાદીમાંથી ખોટી રીતે કઢાઈ જાય. */
const fallback = new Map();
function noteFallback(url, where) {
  let origin;
  try { origin = new URL(url).origin; } catch (_) { return; }
  if (!/^https?:$/.test(new URL(url).protocol)) return;
  if (!fallback.has(origin)) fallback.set(origin, new Set());
  fallback.get(origin).add(where);
}

function note(kind, url, where) {
  let origin;
  try { origin = new URL(url).origin; } catch (_) { return; }
  if (!/^https?:$/.test(new URL(url).protocol)) return;
  const map = seen[kind];
  if (!map.has(origin)) map.set(origin, new Set());
  map.get(origin).add(where);
}

for (const file of files) {
  const src = strip(fs.readFileSync(path.join(SITE, file), 'utf8'));

  /* fetch('https://…') — સીધું જ લખેલું origin. બાકીનાં (Supabase, યુઝરનું SMS
     ગેટવે) variable માંથી આવે છે એટલે અહીં દેખાતાં નથી; એ વિશે નીચે અલગ ચેક. */
  for (const m of src.matchAll(/\bfetch\(\s*['"](https?:\/\/[^'"\s]+)/g)) note('connect', m[1], file);

  for (const m of src.matchAll(/\baddCss\(\s*['"](https?:\/\/[^'"\s]+)/g)) note('style', m[1], file);
  for (const m of src.matchAll(/\baddJs\(\s*['"](https?:\/\/[^'"\s]+)/g)) note('script', m[1], file);

  for (const m of src.matchAll(/<link[^>]+href=["'](https?:\/\/[^"']+)/gi)) note('style', m[1], file);
  for (const m of src.matchAll(/<script[^>]+src=["'](https?:\/\/[^"']+)/gi)) note('script', m[1], file);
  for (const m of src.matchAll(/<img[^>]+src=["'](https?:\/\/[^"']+)/gi)) note('img', m[1], file);

  /* વપરાશકર્તાને ખુલ્લી લિંક (target=_blank / location.href) — એ navigation છે,
     એટલે CSP માં form-action / navigate-to નો સવાલ છે, connect-src નહીં. */
  for (const m of src.matchAll(/(?:location\.href\s*=\s*|window\.open\(\s*)['"](https?:\/\/[^'"\s]+)/g)) note('nav', m[1], file);

  /* કન્ફિગ-ડિફોલ્ટ: `var url = cfg.x || 'https://…'` કે `url = 'https://…'` — એ પછી
     fetch() માં જાય છે. (`===` સરખામણી અહીં ન આવે, એ ડાયલ થતું નથી.) */
  for (const m of src.matchAll(/(?:\|\||=(?!=))\s*['"](https?:\/\/[^'"\s]+)/g)) noteFallback(m[1], file);
}

const policy = JSON.parse(fs.readFileSync(POLICY, 'utf8'));
const listed = policy.origins || {};

/* બે યાદી છે, ને એ ભેગી ન થવી જોઈએ:
     · ALLOWED  — policy માં ખરેખર પસાર થતાં origins
     · FALLBACK — ફક્ત self-repair ના રસ્તે પહોંચાય એવાં, જે policy જાણી જોઈને
                  પસાર નથી કરતી. કોડમાં હાજર હોવા છતાં એ યાદીમાં ન હોવાં જોઈએ,
                  નહીં તો CSP લખતી વખતે ભૂલથી એ પસાર થઈ જાય. */
const ALLOWED = new Set();
for (const [key, value] of Object.entries(listed)) {
  if (key.startsWith('_') || !Array.isArray(value)) continue;
  for (const origin of value) ALLOWED.add(origin);
}
const FALLBACK = new Set();
for (const value of Object.values(listed._fallback_only_do_not_allow || {})) {
  if (Array.isArray(value)) for (const origin of value) FALLBACK.add(origin);
}

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

check('કોડમાંનું દરેક origin કાં તો પસાર થાય, કાં તો fallback તરીકે નોંધાયેલું છે', () => {
  const missing = [];
  for (const kind of ['connect', 'script', 'style', 'img']) {
    for (const [origin, where] of seen[kind]) {
      if (!ALLOWED.has(origin) && !FALLBACK.has(origin)) missing.push(origin + ' (' + kind + ', ' + [...where].join('+') + ')');
    }
  }
  if (missing.length) throw new Error('ક્યાંય નોંધાયેલું નથી — CSP સમયે ભૂલાઈ જશે: ' + missing.join('; '));
});

check('એક પણ origin બંને યાદીમાં નથી (allowed + fallback = વિરોધાભાસ)', () => {
  const both = [...ALLOWED].filter((o) => FALLBACK.has(o));
  if (both.length) throw new Error('આ origin પસાર થાય છે ને fallback પણ કહેવાય છે — એક જ નક્કી કરો: ' + both.join(', '));
});

check('યાદીમાંનું દરેક origin કોડમાં ખરેખર વપરાય છે', () => {
  const dialed = new Set();
  for (const kind of ['connect', 'script', 'style', 'img']) for (const o of seen[kind].keys()) dialed.add(o);
  const ghosts = [...ALLOWED, ...FALLBACK].filter((o) => !dialed.has(o) && !fallback.has(o));
  if (ghosts.length) throw new Error('કોડમાં ક્યાંય વપરાતું નથી ને કોઈ કન્ફિગ-ડિફોલ્ટ પણ નથી (કાઢી નાખો): ' + ghosts.join(', '));
});

check('font-src ખાલી છે, કારણ કે બધા ફોન્ટ ફાઇલમાં જ છે', () => {
  /* J7: the inline @font-face layers moved into modules/*.css — scan the page
     the way the browser sees it: html plus every stylesheet it links. */
  const html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  const page = html + '\n' + fs.readdirSync(path.join(SITE, 'modules')).filter((f) => f.endsWith('.css'))
    .map((f) => fs.readFileSync(path.join(SITE, 'modules', f), 'utf8')).join('\n');
  const faces = page.match(/@font-face/g) || [];
  if (faces.length < 5) throw new Error('@font-face મળ્યાં જ નહીં — આ ચેક નકામો બન્યો, એને ઠીક કરો');
  /* અંદર જ ફોન્ટ ધરાવતો એક નિયમ તો હોવો જોઈએ — નહીં તો નીચેનો ચેક કંઈ ચકાસતો જ નથી. */
  if (!/@font-face[^@]{0,4000}?url\(\s*['"]?data:/i.test(page)) {
    throw new Error('એક પણ @font-face માં data: ફોન્ટ મળ્યો નહીં — ચેક કંઈ ચકાસી શકતો નથી');
  }
  /* નોંધ: એક @font-face નો બ્લોક ~૯૭ ૦૦૦ અક્ષરનો છે (base64 ફોન્ટ અંદર જ છે), એટલે
     સાદો /@font-face\{[^}]*\}/ પકડતો નથી. એટલે નિયમને '@font-face' પર કાપીએ અને
     દરેક ટુકડાને પહેલા '}' સુધી લઈએ (base64 માં '}' આવતું નથી). */
  const external = [];
  for (const seg of page.split('@font-face').slice(1)) {
    const close = seg.indexOf('}');
    const rule = close === -1 ? seg : seg.slice(0, close);
    for (const u of rule.matchAll(/url\(\s*['"]?([^'")]+)/g)) {
      if (!/^data:/i.test(u[1])) external.push(u[1].slice(0, 60));
    }
  }
  if (external.length) throw new Error('આ @font-face બહારથી ફોન્ટ લાવે છે, એટલે font-src ખાલી ન હોઈ શકે: ' + external.join(' | '));
  if ((listed['font-src'] || []).length) throw new Error('font-src માં origin છે, પણ કોઈ ફોન્ટ બહારથી આવતો નથી');
});

check('યુઝર-કોન્ફિગર SMS ગેટવે અલગ નોંધાયેલો છે (ને ફક્ત ત્યાં જ)', () => {
  const html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  /* Custom gateway path moved into modules/aympoScript.js (slice 20). */
  const poSrc = html + '\n' + fs.readFileSync(path.join(SITE, 'modules', 'aympoScript.js'), 'utf8');
  /* Custom gateway નું URL કન્ફિગમાંથી આવે છે — એટલે એ connect-src ની સ્થિર યાદીમાં હોઈ જ ન શકે. */
  if (!/c\.provider\s*===\s*'custom'/.test(poSrc)) throw new Error("કસ્ટમ SMS ગેટવેનો રસ્તો મળ્યો નહીં — બદલાયો હોય તો આ ચેક સુધારો");
  if (!/_connect_src_user_configured/.test(JSON.stringify(listed))) {
    throw new Error('policy ફાઇલમાં યુઝર-કોન્ફિગર રસ્તાની નોંધ ખોવાઈ ગઈ — CSP સમયે એ ભૂલવાય જ નહીં');
  }
});

check('પોલિસીની target_policy માં હજી unsafe-eval નથી', () => {
  const scriptSrc = (policy.target_policy || {})['script-src'] || [];
  if (scriptSrc.some((v) => /unsafe-eval/.test(v))) throw new Error("target script-src માં 'unsafe-eval' છે — eval દૂર કર્યા પછી એ ખોટું છે");
});

/* ધ્યાન: ✓ ફંક્શન ચાલ્યા પછી જ છપાય — પહેલાં છપાય તો ફેલ થયેલો ચેક પણ
   પાસ જેવો દેખાય, જે આખા ટેસ્ટનો હેતુ જ મારી નાખે. */
for (const c of checks) {
  try { c.fn(); console.log('  \u2713 ' + c.name); }
  catch (e) { console.log('  \u2717 ' + c.name + '\n      ' + e.message); process.exitCode = 1; }
}
if (!process.exitCode) {
  console.log('\n\u2713 CSP origins: ' + ALLOWED.size + ' allowed, ' + FALLBACK.size +
              ' fallback-only — કોડ સાથે સરખા, ને બંને યાદી અલગ');
}
