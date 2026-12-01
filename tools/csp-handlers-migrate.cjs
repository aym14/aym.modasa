#!/usr/bin/env node
/*
 * tools/csp-handlers-migrate.cjs — inline on*= handler ને CSP-સલામત delegated handler માં બદલે
 *
 * શા માટે: CSP માં 'unsafe-inline' ખરું જોખમ છે — એનો અર્થ "ઇન્જેક્ટ થયેલી કોઈ પણ સ્ટ્રિંગ ચાલશે".
 * એ દૂર કરવા માટે દરેક inline handler ને document પરના એક listener માંથી ચલાવવો પડે.
 *
 * ---- ભાગ ૧: સ્થિર handler (341) ----
 *   `onclick="hideMenu()"`  →  `data-aym-click="7a1f4ce6"`
 * ને ટેબલમાં સાચું function:
 *   "7a1f4ce6": function (event) { hideMenu() }
 * browser એને પાર્સ કરે છે — એટલે `new Function` વળી ન જોઈએ, ને CSP માં
 * 'unsafe-eval' પણ જરૂરી ન રહે. inline handler જેટલી જ શક્તિ રહે:
 *   `this` = element, એક `event` પરિમાણ = ખરો event, `return false` = default રોકાય.
 *
 * ---- ભાગ ૨: `${…}` વાળો handler (60 occurrence / 53 distinct) ----
 * આ handler JS template literal ની અંદર લખાયેલા છે, જેમ કે:
 *   `<button onclick="deleteLoanTerm(${i})">`
 * પહેલાં રેન્ડર વખતે એ અસલમાં `deleteLoanTerm(3)` બનતું; એ આંકડો એ જ ક્ષણે જીવે છે,
 * એટલે એ ટેબલમાં સ્થિર function ન રહી શકે. પણ એની **દલીલ** element પર મૂકી શકાય:
 *   onclick="deleteLoanTerm(${i})"
 *     →  data-aym-click="9f1c2ab3" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}"
 * ને ટેબલમાં:
 *   "9f1c2ab3": function (event, a0) { return deleteLoanTerm(a0); }
 *
 * JSON કેમ: `${i}` number હતું ને `${!active}` boolean, `${id}` string. ફક્ત સ્ટ્રિંગ
 * પસાર કરીએ તો `!active` નું `false` સાચું રહે નહીં ("false" સત્ય છે!) ને `i` ની
 * તુલના (`===`) તૂટે. JSON બધા પ્રકાર એ જ રીતે લઈ જાય છે. `encodeURIComponent`
 * એટલે લખાણમાં `&`/`"` આવે તો પણ HTML attribute સલામત રહે — કોઈ esc() ની જરૂર નહીં.
 *
 * કૉલ-સાઇટ બદલવાની જરૂર નથી: `${x}` આખું `'…'` કે `"…"` માં હોય તો કોટ કાઢી નાખીએ
 * (કારણ કે હવે દલીલ *કિંમત* છે, લખાણ નહીં), ને `${this}` જેવું `this` ટેમ્પલેટના
 * સ્થિર લખાણમાં જ રહે — એ ટેબલના function માં ખરેખર `this` જ બને છે.
 *
 * સલામતી: `data-aym-args` ક્યારેય કોડ તરીકે ચાલતું નથી (કોઈ eval નહીં) — એ ફક્ત
 * JSON.parse થઈને function ને દલીલ તરીકે જાય છે. એટલે ઇન્જેક્ટ કરેલું લખાણ કોડ
 * ન બની શકે; inline handler માં એ જ લખાણ કોડ બની જતું હતું — એ જ ખરો ફરક.
 *
 * Run: node tools/csp-handlers-migrate.cjs [input.html] [--dry]
 *      (ડિફૉલ્ટ: site/index.html; ટેસ્ટ માટે જૂની નકલ પણ આપી શકાય)
 */

'use strict';

const fs = require('fs');
const path = require('path');

const EVENT_ATTRS = ['click', 'change', 'input', 'keydown', 'keyup', 'error', 'submit', 'focus', 'blur'];
const ATTR_RE = new RegExp('\\bon(' + EVENT_ATTRS.join('|') + ')\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'g');
const ANY_HANDLER_RE = /\bon(?:click|change|input|keydown|keyup|error|submit|focus|blur)\s*=/g;

/* ફાઇલમાં કેટલા inline handler બાકી છે — સ્ક્રિપ્ટની અંદરની ટિપ્પણી ગણાય નહીં. */
function countInlineHandlers(html) {
  return (html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '').match(ANY_HANDLER_RE) || []).length;
}

const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
};

/* JS સ્ટ્રિંગમાં લખાયેલા handler ના લખાણમાંથી escape ખોલો.
   દા.ત. સ્રોતમાં `onclick="aymClearMessages(\'chat\')"` છે (એક-કોટ સ્ટ્રિંગની અંદર),
   પણ રેન્ડર થતી વખતે એ `aymClearMessages('chat')` બને છે — એટલે ટેબલમાં પણ એ જ
   રૂપ ગણાય. `\d`, `\s` જેવા regex escape અકબંધ રહે (એ આપણો વિષય નથી). */
function unescapeJs(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\' && i + 1 < text.length) {
      const n = text[i + 1];
      if (n === "'" || n === '"' || n === '\\' || n === '`') { out += n; i++; continue; }
    }
    out += c;
  }
  return out;
}

/** સ્થિર handler ની ઓળખ: event + આખી બોડી. */
const keyOf = (event, body) => fnv(event + '\u0000' + body);

/** દલીલવાળા handler ની ઓળખ: event + કૉલ-સાઇટ (દલીલો સિવાયનું લખાણ). */
const callKeyOf = (event, callSite) => fnv('call\u0000' + event + '\u0000' + callSite);

/* `${…}` ને શોધો — અંદરના braces પણ ગણીને (${esc({a:1})} જેવું આવે તો પણ સાચું). */
function findPlaceholders(body) {
  const out = [];
  for (let i = 0; i < body.length; i++) {
    if (body[i] !== '$' || body[i + 1] !== '{') continue;
    let depth = 0;
    let j = i + 1;
    for (; j < body.length; j++) {
      if (body[j] === '{') depth++;
      else if (body[j] === '}') { depth--; if (depth === 0) break; }
    }
    if (j >= body.length) break;
    out.push({ start: i, end: j + 1, src: body.slice(i + 2, j) });
    i = j;
  }
  return out;
}

/**
 * એક inline handler બોડીનું વિશ્લેષણ.
 * પાછું આપે: { dynamic, callSite, args }
 *   · dynamic=false → કોઈ `${…}` નથી, બોડી જેમ છે તેમ ચાલે
 *   · dynamic=true  → callSite માં દરેક દલીલ `$0`, `$1`… થાય, ને args માં એનું મૂળ
 *     લખાણ રહે (કિંમત તરીકે વાપરવા માટે)
 */
function parseBody(body) {
  const marks = findPlaceholders(body);
  if (!marks.length) return { dynamic: false, callSite: body, args: [] };

  /* પહેલાં નક્કી કરો: દરેક `${…}` આખું એક કોટ-જોડમાં છે? (`'${x}'` / `"${x}"`) */
  const args = [];
  let callSite = '';
  let pos = 0;
  for (const mk of marks) {
    const before = body.slice(pos, mk.start);
    let quoted = false;
    let trimEnd = 0;
    let trimStart = 0;
    const q = before[before.length - 1];
    const after = body[mk.end];
    if ((q === "'" || q === '"') && after === q) {
      /* કોટ કાઢી નાખો — પણ ફક્ત ત્યારે જ જ્યારે એ કોટ એક અલગ literal ના હોય
         (એટલે કે એની પહેલાં `+`, `(`, `,`, ` ` કે શરૂઆત હોય). */
      const prev = before[before.length - 2];
      if (prev === undefined || /[+(\s,]/.test(prev)) quoted = true;
    }
    if (quoted) { trimEnd = 1; trimStart = 1; }
    callSite += before.slice(0, before.length - trimEnd) + '$' + args.length;
    args.push(mk.src);
    pos = mk.end + trimStart;
  }
  callSite += body.slice(pos);
  return { dynamic: true, callSite, args };
}

/**
 * <script> ની અંદરની ટિપ્પણીઓની જગ્યાઓ.
 * કારણ અસલી છે: એક બ્લોકની ટિપ્પણીમાં ઉદાહરણ તરીકે `inline onclick="…()"` લખેલું છે.
 * એ ખરો handler નથી — એ ફક્ત અંગ્રેજી ટિપ્પણીનું લખાણ છે. એને બદલવાથી ટિપ્પણી
 * તૂટે ને એમાંથી નકામું function બને. એટલે એવી જગ્યા છોડી દઈએ.
 */
function commentSpans(html) {
  const spans = [];
  const scriptRe = /<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi;
  let m;
  while ((m = scriptRe.exec(html))) {
    const base = m.index + m[0].indexOf('>') + 1;
    const code = m[1];
    let i = 0;
    while (i < code.length) {
      const two = code.slice(i, i + 2);
      if (two === '//') {
        const end = code.indexOf('\n', i);
        spans.push([base + i, base + (end < 0 ? code.length : end)]);
        i = end < 0 ? code.length : end;
      } else if (two === '/*') {
        const end = code.indexOf('*/', i + 2);
        spans.push([base + i, base + (end < 0 ? code.length : end + 2)]);
        i = end < 0 ? code.length : end + 2;
      } else {
        /* સ્ટ્રિંગ ધ્યાનમાં લો — એની અંદર // કે /* ટિપ્પણી નથી. */
        const q = code[i];
        if (q === "'" || q === '"' || q === '`') {
          const quote = q;
          i++;
          while (i < code.length) {
            if (code[i] === '\\') { i += 2; continue; }
            if (code[i] === quote) { i++; break; }
            i++;
          }
          continue;
        }
        i++;
      }
    }
  }
  return spans;
}

const inSpans = (pos, spans) => spans.some(([a, b]) => pos >= a && pos < b);

/** આખી ફાઇલનું રૂપાંતર → { html, handlers, calls } */
function migrateHtml(html) {
  const handlers = new Map();  /* key -> { event, body } */
  const calls = new Map();     /* key -> { event, callSite, args, template } */
  const edits = [];

  const comments = commentSpans(html);
  const skipped = [];
  let m;
  ATTR_RE.lastIndex = 0;
  while ((m = ATTR_RE.exec(html))) {
    if (inSpans(m.index, comments)) continue;   /* ટિપ્પણીમાંનું ઉદાહરણ */
    const event = m[1].toLowerCase();
    const body = unescapeJs((m[3] !== undefined ? m[3] : m[4])
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
    const parsed = parseBody(body);

    if (!parsed.dynamic) {
      /* ખરો handler ચોક્કસ માન્ય JS છે. જે નથી એ ટિપ્પણીનું લખાણ છે (ફાઇલમાં એવું
         એક છે: `inline onclick="…()"` ટિપ્પણીમાં) — એને અકબંધ રહેવા દો. */
      try { new Function('event', body); }
      catch (e) { skipped.push({ body, at: m.index }); continue; }
      const key = keyOf(event, body);
      const known = handlers.get(key);
      if (known && known.body !== body) throw new Error('key અથડાઈ: ' + key);
      handlers.set(key, { event, body });
      edits.push({ start: m.index, end: m.index + m[0].length, tag: 'data-aym-' + event + '="' + key + '"' });
    } else {
      const key = callKeyOf(event, parsed.callSite);
      const known = calls.get(key);
      if (known && known.callSite !== parsed.callSite) throw new Error('call key અથડાઈ: ' + key);
      calls.set(key, { event, callSite: parsed.callSite, args: parsed.args, template: body });
      /* દલીલો JSON તરીકે — percent-encoded, એટલે HTML attribute સલામત. */
      const argText = '${encodeURIComponent(JSON.stringify([' + parsed.args.join(', ') + ']))}';
      edits.push({
        start: m.index,
        end: m.index + m[0].length,
        tag: 'data-aym-' + event + '="' + key + '" data-aym-args="' + argText + '"',
      });
    }
  }

  let out = '';
  let pos = 0;
  for (const e of edits) {
    out += html.slice(pos, e.start) + e.tag;
    pos = e.end;
  }
  out += html.slice(pos);

  return { html: out, handlers, calls, skipped };
}

/** ટેબલનું લખાણ — કી પ્રમાણે ગોઠવેલું, એટલે re-run કરવાથી ફરી એ જ ફાઇલ બને. */
function handlersSource(handlers) {
  return [...handlers.keys()].sort().map((key) =>
    '  ' + JSON.stringify(key) + ': function (event) { ' + handlers.get(key).body + ' }'
  ).join(',\n');
}

function callsSource(calls) {
  return [...calls.keys()].sort().map((key) => {
    const c = calls.get(key);
    const names = c.args.map((_, i) => 'a' + i);
    const code = c.callSite.replace(/\$(\d+)/g, (_, i) => names[Number(i)]);
    return '  ' + JSON.stringify(key) + ': function (event' +
      (names.length ? ', ' + names.join(', ') : '') + ') { return ' + code + '; }';
  }).join(',\n');
}

/* ---- રનટાઇમ: એક listener દરેક event માટે, ટેબલ પરથી સાચું function ---- */
function runtimeSource(handlers, calls) {
  const rows = [];
  const hs = handlersSource(handlers);
  if (hs) rows.push(hs);
  const cs = callsSource(calls);
  if (cs) rows.push(cs);

  return `<script>
/* ======================================================================
   Delegated event handlers — CSP માટે 'unsafe-inline' ની જરૂર ન રહે
   ----------------------------------------------------------------------
   પહેલાં દરેક બટન પર inline \`onclick="…"\` હતું. એ CSP માં પસાર કરવા
   'unsafe-inline' જોઈએ, ને એનો અર્થ થાય "ઇન્જેક્ટ થયેલી કોઈ પણ સ્ટ્રિંગ
   ચાલશે" — એ જ ખરું જોખમ હતું.

   હવે એ જ કોડ અહીં સાચા functions તરીકે છે ને markup પર ફક્ત એક આઈડી
   (\`data-aym-click="…"\`). document પર દરેક event માટે એક જ listener બેસે છે.

   કોડ એ જ રીતે ચાલે છે જે રીતે inline handler ચાલતો હતો — એટલે એપમાં કોઈ
   કૉલ-સાઇટ બદલવી ન પડી:
     · \`this\`         = જે element પર લખાયું હતું
     · \`event\`        = ખરો event
     · \`return false\` = default રોકે (inline માં એ જ અર્થ હતો)

   જે handler ને markup વખતની કિંમત જોઈએ (\`onclick="deleteLoanTerm(\${i})"\`),
   એની દલીલો એ જ element પર JSON તરીકે આવે છે (\`data-aym-args\`) ને એ જ
   ક્રમમાં function ને મળે છે. એ ક્યારેય કોડ તરીકે ચાલતી નથી — ખાલી
   JSON.parse થાય છે. એટલે અહીં eval કે new Function ક્યાંય નથી ને CSP માં
   'unsafe-eval' પણ જરૂરી નથી.

   ટેબલ \`npm run csp:handlers\` થી બને છે; tools/csp-handlers.test.cjs ચકાસે છે કે
   ફાઇલમાં હાજર દરેક આઈડી અહીં છે, અહીંનું કોઈ આઈડી નકામું નથી, ને દરેક
   function નું લખાણ એના આઈડી સાથે મેળ ખાય છે.
   ====================================================================== */
var AYM_HANDLERS = {
${rows.join(',\n')}
};
(function () {
  'use strict';
  var EVENTS = ['click', 'change', 'input', 'keydown', 'keyup', 'error', 'submit', 'focus', 'blur'];
  function run(el, name, ev) {
    var fn = AYM_HANDLERS[el.getAttribute('data-aym-' + name)];
    if (!fn) return;
    var args = [ev];
    var raw = el.getAttribute('data-aym-args');
    if (raw) {
      try { args = [ev].concat(JSON.parse(decodeURIComponent(raw))); }
      catch (e) {
        /* ખરાબ ડેટા એટલે કોઈ કોડ નહીં — ચૂપચાપ નહીં, ચેતવણી સાથે છોડી દો. */
        try { console.warn('[aym] bad data-aym-args on', el, e); } catch (x) {}
        return;
      }
    }
    try {
      if (fn.apply(el, args) === false) ev.preventDefault();
    } catch (err) {
      try { console.warn('[aym] handler ' + name + ' failed:', err); } catch (x) {}
    }
  }
  function onAny(ev) {
    var key = 'data-aym-' + ev.type;
    for (var node = ev.target; node && node !== document; node = node.parentNode) {
      if (node.getAttribute && node.getAttribute(key)) { run(node, ev.type, ev); return; }
    }
  }
  for (var i = 0; i < EVENTS.length; i++) document.addEventListener(EVENTS[i], onAny, true);
})();
</script>`;
}

const RUNTIME_START = '<script>\n/* ======================================================================\n   Delegated event handlers';

/** આખું કામ: attributes બદલો ને રનટાઇમ CSP meta પછી તરત બેસાડો. */
function applyTo(html) {
  const { html: migrated, handlers, calls, skipped } = migrateHtml(html);
  const block = runtimeSource(handlers, calls);
  const at = migrated.search(/<meta\s+http-equiv=["']Content-Security-Policy["'][^>]*>\s*/i);
  if (at < 0) throw new Error('CSP meta મળ્યું નહીં — રનટાઇમ એની પછી જ બેસવો જોઈએ');
  const after = at + migrated.slice(at).match(/^<meta[^>]*>\s*/i)[0].length;
  const out = migrated.slice(0, after) + block + '\n' + migrated.slice(after);
  return { html: out, handlers, calls, skipped };
}

function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const file = args.length ? path.resolve(args[0]) : path.join(process.cwd(), 'site', 'index.html');
  const html = fs.readFileSync(file, 'utf8');

  if (html.indexOf(RUNTIME_START) >= 0) {
    console.error('આ ફાઇલમાં રનટાઇમ પહેલેથી છે — જૂની (pre-migration) નકલ પર ચલાવો.');
    process.exit(1);
  }

  const { html: next, handlers, calls, skipped } = applyTo(html);
  const left = countInlineHandlers(next);
  for (const sk of skipped) console.log('skipped (માન્ય JS નહીં): ' + JSON.stringify(sk.body));
  console.log('static handlers:', handlers.size, '| parameterised:', calls.size, '| inline handlers left:', left);

  if (process.argv.includes('--dry')) {
    console.log('\n--- static (2) ---\n' + handlersSource(handlers).split('\n').slice(0, 2).join('\n'));
    console.log('\n--- parameterised (2) ---\n' + callsSource(calls).split('\n').slice(0, 2).join('\n'));
    return;
  }
  fs.writeFileSync(file, next);
  console.log('written:', path.relative(process.cwd(), file));
}

if (require.main === module) main();

module.exports = {
  keyOf, callKeyOf, findPlaceholders, parseBody, migrateHtml,
  handlersSource, callsSource, runtimeSource, applyTo, countInlineHandlers, unescapeJs,
  commentSpans,
};
