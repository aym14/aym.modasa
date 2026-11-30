#!/usr/bin/env node
/*
 * tools/csp-hashes.cjs — index.html માં દરેક ઇનલાઇન <script> નો sha256 hash
 *
 * CSP માં ઇનલાઇન સ્ક્રિપ્ટ પસાર કરવાનો એક જ સારો રસ્તો છે: એનો hash policy માં લખવો.
 * એટલે policy ને ફાઇલ સાથે બરાબર મેળ ખાવી પડે — એક અક્ષર બદલાય તો hash બદલાય, ને
 * જૂનો hash રાખીએ તો એ સ્ક્રિપ્ટ ચાલશે જ નહીં. એ ભૂલ ચૂપચાપ થાય (પાનું ખૂલશે, પણ
 * અડધું કામ નહીં કરે), એટલે એને માણસની યાદ પર ન છોડીએ.
 *
 * આ ફાઇલ બે જગ્યાએ વપરાય છે — બંને એક જ ગણતરી વાપરે એ જરૂરી છે:
 *   · `npm test`  → tools/csp-hashes.test.cjs (જે શિપ થયું છે એ સાચું છે?)
 *   · `npm run csp:hashes` → policy ફાઇલ ફરી લખે
 *
 * નિયમો (બ્રાઉઝર જેવા જ):
 *   · <script src="…"> પર hash લાગતો નથી (એ 'self' થી પસાર થાય).
 *   · type="application/json" કે text/template એ સ્ક્રિપ્ટ જ નથી — એ data છે.
 *   · ખાલી બ્લોક પર hash નકામો.
 *   · મેચિંગ એ અનુક્રમિક છે: એક <script> પહેલા </script> પર પૂરી થાય, એટલે JS ની અંદર
 *     પડેલા "</script>" જેવા અક્ષરો ગણતરીમાં ન આવે. ટેસ્ટ પણ એ જ રીતે ગણે.
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');

/* એક જ જગ્યાએ નિયમ — બંને વપરાશકર્તા આ ફંક્શન વાપરે. */
function inlineBlocks(html) {
  const open = /<script\b([^>]*)>/gi;
  const close = /<\/script\s*>/gi;
  const blocks = [];
  let m;
  while ((m = open.exec(html))) {
    const attrs = m[1] || '';
    close.lastIndex = open.lastIndex;
    const end = close.exec(html);
    const body = end ? html.slice(open.lastIndex, end.index) : '';
    if (end) open.lastIndex = close.lastIndex;

    if (/\bsrc\s*=/i.test(attrs)) continue;                    /* external: 'self' covers it */
    if (/application\/(?:ld\+)?json|text\/template/i.test(attrs)) continue;  /* data, not script */
    if (!body.trim()) continue;                                /* nothing to run */

    blocks.push({ attrs: attrs.trim(), body, offset: m.index });
  }
  return blocks;
}

/* બ્રાઉઝર જે bytes hash કરે છે એ જ bytes આપણે hash કરવા પડે.
 *
 * HTML પાર્સર ફાઇલના newline ને "input stream" ના પગલે બદલે છે: CRLF અને એકલો CR
 * બંને LF બની જાય છે. એટલે જો ફાઇલ કોઈ દિવસ CRLF માં સેવ થાય, તો આપણે કાચા bytes
 * hash કરીએ તો hash ખોટો થાય ને એ સ્ક્રિપ્ટ **ચૂપચાપ** બ્લોક થાય — પાનું ખૂલે, પણ
 * એ બ્લોકનું કામ ન થાય. એટલે hash પહેલાં બરાબર એ જ સામાન્યીકરણ કરીએ.
 * (અત્યારે ફાઇલ LF-માત્ર છે; આ ભવિષ્યની ભૂલ સામેની ખાતરી છે.) */
function normalized(body) {
  return body.replace(/\r\n?/g, '\n');
}

function hashOf(body) {
  return 'sha256-' + crypto.createHash('sha256').update(Buffer.from(normalized(body), 'utf8')).digest('base64');
}

/* policy માં લખવા માટેની યાદી, એક જ ક્રમમાં (એટલે બે વાર ચલાવો તો પણ ફાઇલ ન બદલાય). */
function hashList(html) {
  const seen = new Set();
  const out = [];
  for (const block of inlineBlocks(html)) {
    const h = hashOf(block.body);
    if (seen.has(h)) continue;                                 /* બે બ્લોક એક જ હોય તો એક hash પૂરતો */
    seen.add(h);
    out.push("'" + h + "'");
  }
  return out;
}

module.exports = { inlineBlocks, hashOf, hashList };

/* CLI: `node tools/csp-hashes.cjs site/index.html` → યાદી છપાવે */
if (require.main === module) {
  const file = process.argv[2] || 'site/index.html';
  const html = fs.readFileSync(file, 'utf8');
  const blocks = inlineBlocks(html);
  const list = hashList(html);
  console.log(file + ': ' + blocks.length + ' executable inline block(s), ' + list.length + ' unique hash(es)');
  if (process.argv.includes('--list')) console.log(list.join(' '));
}
