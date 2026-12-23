#!/usr/bin/env node
/*
 * tools/csp-policy.test.cjs — શિપ થયેલી CSP યોગ્ય જગ્યાએ છે ને એ ખરેખર કામ કરે છે
 *
 * CSP ની બે ભૂલો ચૂપચાપ થાય છે, ને બંને પાનું "ખૂલતું" દેખાડે છે:
 *
 *   1. ખોટી જગ્યાએ મૂકેલો <meta>. <meta> ની policy ફક્ત એની પછીના markup પર લાગે.
 *      એટલે એ <head> નું પહેલું element ન હોય તો એની ઉપરની સ્ક્રિપ્ટ નિયંત્રણ વગર ચાલે —
 *      policy હાજર છે એવું દેખાય, પણ અડધી નકામી.
 *   2. લેજર અને ફાઇલ વચ્ચે અંતર. policy બદલાય ને csp-policy.json જૂનું રહે તો
 *      documentation સાચી દેખાય, પણ વાસ્તવિકતા બીજી હોય.
 *
 * જે નિયમો પાળવા પડે:
 *   · <meta> <head> નું પહેલું element (doctype/html/head પછી તરત)
 *   · object-src 'none' — જૂનું છાપું PDF/plugin જેવું કંઈ ચલાવી ન શકે
 *   · base-uri 'self' — ઇન્જેક્ટ થયેલું <base> બધી લિંક બદલી ન શકે
 *   · 'unsafe-inline' હોય તો script-src માં hash ન હોવા જોઈએ (બ્રાઉઝર એ વખતે hash વાપરે છે
 *     ને 'unsafe-inline' કાઢી નાખે — એટલે બે વિરોધી માન્યતા એક જ directive માં ન રહે)
 *
 * Run: node tools/csp-policy.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');
const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'site', 'csp-policy.json'), 'utf8'));

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

/* ધ્યાન: content ની અંદર 'self' જેવા એક-કોટ્સ આવે છે, એટલે [^"']+ લખાણ કાપી નાખે.
   એટલે કોટ પ્રમાણે મેચ કરવો પડે — બ્રાઉઝર પણ એ જ રીતે વાંચે. */
const meta = /<meta\s+http-equiv=["']Content-Security-Policy["']\s+content=(?:"([^"]*)"|'([^']*)')/i.exec(html);
const metaValue = meta ? (meta[1] !== undefined ? meta[1] : meta[2]) : null;
const directives = () => {
  if (!meta) throw new Error('site/index.html માં CSP meta tag નથી');
  const out = {};
  for (const part of metaValue.split(';')) {
    const bits = part.trim().split(/\s+/).filter(Boolean);
    if (!bits.length) continue;
    out[bits[0].toLowerCase()] = bits.slice(1);
  }
  return out;
};

check('CSP meta tag છે, ને <head> નું પહેલું element છે', () => {
  if (!meta) throw new Error('site/index.html માં CSP meta tag નથી');
  /* ધ્યાન: `html.indexOf('<head')` કે સાદો /<head[^>]*>/ ખોટો જવાબ આપે — ફાઇલમાં
     ટિપ્પણીમાં અને JS સ્ટ્રિંગમાં પણ "<head>" શબ્દ આવે છે ("…appended last in <head>"),
     ને એ પહેલો મળે. ખરો ટૅગ ફાઇલની શરૂઆતમાં જ હોય છે. */
  const headTag = /<head[^>]*>/i.exec(html.slice(0, 8192));
  const headAt = headTag ? headTag.index : -1;
  if (headAt < 0) throw new Error('<head> મળ્યું નહીં');
  const afterHead = html.slice(html.indexOf('>', headAt) + 1);
  /* ટિપ્પણી છોડીને પહેલું ખરું element જુઓ. */
  const first = afterHead.replace(/^\s*<!--[\s\S]*?-->\s*/, '');
  if (!/^<meta\s+http-equiv=["']Content-Security-Policy["']/i.test(first)) {
    throw new Error('<head> માં CSP પહેલું element નથી — એની ઉપરની સ્ક્રિપ્ટ પર policy લાગશે નહીં. ' +
      'પહેલું મળ્યું: ' + first.slice(0, 60));
  }
});

check('દરેક જરૂરી directive હાજર છે', () => {
  const d = directives();
  for (const need of ['default-src', 'script-src', 'object-src', 'base-uri', 'form-action', 'connect-src', 'img-src', 'font-src', 'style-src']) {
    if (!d[need]) throw new Error(need + ' ખૂટે છે');
  }
  if (JSON.stringify(d['object-src']) !== JSON.stringify(["'none'"])) {
    throw new Error("object-src 'none' હોવું જોઈએ, મળ્યું: " + d['object-src'].join(' '));
  }
  if (!d['base-uri'].includes("'self'")) throw new Error("base-uri 'self' જોઈએ");
  if (!d['connect-src'].some((v) => v === 'wss:' || /^wss:\/\//.test(v))) {
    throw new Error('connect-src માં wss: જોઈએ — નહીં તો Supabase Realtime (તરત સિંક) બ્રાઉઝર બ્લોક કરી દેશે');
  }
  /* Decision A (2026-12-20): connect-src stays scheme-based. The Supabase URL,
     the SMS webhook (custom option) and the self-hosted server URL are
     Admin-configurable free text, so https: must remain — a host allowlist
     would break them on static hosting. */
  if (!d['connect-src'].some((v) => v === 'https:')) {
    throw new Error("connect-src માં https: જોઈએ — Admin-configurable endpoints (custom SMS webhook, custom Supabase, self-hosted server) break થશે");
  }
});

check("'unsafe-inline' ને hash સાથે ભેગું નથી (બ્રાઉઝર એ વખતે hash વાપરે)", () => {
  const d = directives();
  const script = d['script-src'] || [];
  const hasHash = script.some((v) => /^'sha(256|384|512)-/.test(v));
  const hasUnsafeInline = script.some((v) => v === "'unsafe-inline'");
  if (hasHash && hasUnsafeInline) {
    throw new Error("script-src માં hash પણ છે ને 'unsafe-inline' પણ — બ્રાઉઝર 'unsafe-inline' કાઢી નાખશે, " +
      "એટલે એ લખાણનો અર્થ જ ખોટો થાય. એક નક્કી કરો.");
  }
});

check('લેજર અને શિપ થયેલી policy એક જ વાત કહે છે', () => {
  const d = directives();
  const ledgerScript = (policy.planned_directives || {})['script-src'] || [];
  const hasHashesNow = (d['script-src'] || []).some((v) => /^'sha256-/.test(v));
  const ledgerExpectsHashes = ledgerScript.some((v) => /hash/i.test(v));
  if (ledgerExpectsHashes && !hasHashesNow && !((policy.script_hashes || {}).list || []).length) {
    throw new Error('લેજર કહે hash જોઈએ, પણ ફાઇલમાં નથી ને script_hashes પણ ખાલી છે');
  }
  /* જે origin પસાર થાય છે એ દરેક લેજરમાં હોવું જોઈએ. */
  const ledgerConnect = ((policy.origins || {})['connect-src'] || []);
  const shippedConnect = (d['connect-src'] || []).filter((v) => /^https?:\/\//.test(v));
  const unknown = shippedConnect.filter((v) => ledgerConnect.indexOf(v) < 0);
  if (unknown.length) throw new Error('policy માં એવું connect-src origin છે જે લેજરમાં નથી: ' + unknown.join(', '));
});

check('ઉકેલાયેલા બ્લોકર સાચે જ ઉકેલાયા છે (યાદી પોતાની જાત સાથે સરખી)', () => {
  const blockers = (policy.blockers || []).map((b) => b.id);
  const resolved = policy.resolved || {};

  /* ઇનલાઇન સ્ક્રિપ્ટ ફાઇલમાં છે, પણ હવે એ બ્લોકર નથી — hash ને કારણે એ ઉકેલાયું.
     એટલે હવે જરૂરી છે: દરેક ચાલતા બ્લોકનો hash હોય, ને 'resolved' માં એ વાત નોંધાયેલી હોય. */
  if (resolved['inline-script-blocks']) {
    const hashes = (policy.script_hashes || {}).list || [];
    const blocks = (html.match(/<script\b(?![^>]*\bsrc=)(?![^>]*application\/json)[^>]*>[\s\S]*?<\/script>/gi) || []).length;
    if (blocks && hashes.length !== blocks) {
      throw new Error("લેજર કહે ઇનલાઇન સ્ક્રિપ્ટ ઉકેલાયા, પણ " + blocks + ' બ્લોક સામે ' + hashes.length + ' hash છે');
    }
  }

  /* જે બ્લોકર હજી યાદીમાં છે એ ફાઇલમાં ખરેખર હોવો જોઈએ. */
  if (blockers.indexOf('inline-event-handlers') >= 0) {
    const handlers = (html.match(/\bon(?:click|change|input|keydown|error)\s*=/g) || []).length;
    if (!handlers) throw new Error("લેજરમાં 'inline-event-handlers' બ્લોકર છે પણ ફાઇલમાં એક પણ handler નથી — ઉકેલાયું હોય તો resolved માં ખસેડો");
  }
});

check('સર્વરનો header અને પાનાનો meta એક જ policy કહે છે', () => {
  const server = fs.readFileSync(path.join(ROOT, 'server', 'index.mjs'), 'utf8');
  const m = /export const CONTENT_SECURITY_POLICY\s*=\s*([\s\S]*?);\n/.exec(server);
  if (!m) throw new Error('server/index.mjs માં CONTENT_SECURITY_POLICY નથી');
  /* લખાણ જોડીને સરખાવો — બંને એક જ લખાણ હોવું જોઈએ, અક્ષરે અક્ષરે. */
  const pieces = [...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1]);
  const header = pieces.join('');
  if (header !== metaValue) {
    const a = header.split(';').map((x) => x.trim()).filter(Boolean);
    const b = metaValue.split(';').map((x) => x.trim()).filter(Boolean);
    const onlyHeader = a.filter((x) => b.indexOf(x) < 0);
    const onlyMeta = b.filter((x) => a.indexOf(x) < 0);
    throw new Error('header અને meta અલગ છે. ફક્ત header માં: ' + onlyHeader.join(' | ') +
      ' · ફક્ત meta માં: ' + onlyMeta.join(' | '));
  }
});

for (const c of checks) {
  try { c.fn(); console.log('  \u2713 ' + c.name); }
  catch (e) { console.log('  \u2717 ' + c.name + '\n      ' + e.message); process.exitCode = 1; }
}
if (!process.exitCode) {
  console.log('\n\u2713 CSP policy: meta પહેલી જગ્યાએ, directives પૂરા, લેજર સાથે સરખા');
}
