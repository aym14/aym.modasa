#!/usr/bin/env node
/*
 * tools/html-handlers.cjs — markup પરથી "આ element પર શું ચાલશે" શોધવાનું એક જ સાધન
 *
 * CSP પછી markup બદલાયું: inline `onclick="sidebarAction('backup')"` હવે
 * `data-aym-click="72b3dc76"` છે ને એનો કોડ પાનાના ટોચે AYM_HANDLERS માં છે.
 * એટલે ટેસ્ટ ફાઇલોમાં `onclick=` શોધવું હવે અર્થહીન છે — એ ક્યારેય મળશે નહીં, ને
 * ટેસ્ટ કાં તો તૂટશે કાં તો (વધુ ખરાબ) બદલાવવો પડશે ને ખરો નિયમ ખોવાઈ જશે.
 *
 * આ ફાઇલ એ જ સવાલનો સાચો જવાબ આપે છે, પણ **બંને** સ્વરૂપ સમજે:
 *   · જૂનું  `onclick="CODE"`         → કોડ જેમ છે તેમ
 *   · નવું  `data-aym-click="ID"`     → AYM_HANDLERS[ID] માંથી કોડ
 * એટલે એક જ ટેસ્ટ લખાણ ફાઇલ ગમે તે રીતે લખાયેલી હોય તો પણ નિયમ ચકાસે — ને ભવિષ્યમાં
 * ફરી બદલાવ આવે તો ટેસ્ટ ફરી ન લખવો પડે.
 */
'use strict';

const EVENT_ATTRS = ['click', 'change', 'input', 'keydown', 'keyup', 'error', 'submit', 'focus', 'blur'];

/* પાનાના ટોચે રહેલા રનટાઇમમાંથી AYM_HANDLERS ને વાંચો. ચલાવવાની જરૂર નથી —
   એ ટેબલ વાંચવા માટે છે, એટલે એ જ બ્લોક પરથી function ના લખાણ તરીકે કાઢીએ. */
function handlersTable(html) {
  const start = html.indexOf('var AYM_HANDLERS = {');
  if (start < 0) return {};
  const end = html.indexOf('\n};', start);
  if (end < 0) return {};
  const body = html.slice(start + 'var AYM_HANDLERS = {'.length, end);
  const table = {};
  /* "key": function (event, a0) { … } — function નું લખાણ કૌંસ ગણીને કાપો. */
  const re = /"([0-9a-f]{8})"\s*:\s*function\s*\(([^)]*)\)\s*\{/g;
  let m;
  while ((m = re.exec(body))) {
    let depth = 1;
    let i = re.lastIndex;
    while (i < body.length && depth > 0) {
      const c = body[i];
      if (c === '{') depth++;
      else if (c === '}') depth--;
      i++;
    }
    table[m[1]] = {
      id: m[1],
      params: m[2].trim(),
      code: body.slice(re.lastIndex, i - 1).trim(),
      args: m[2].split(',').map((s) => s.trim()).filter((s) => s && s !== 'event'),
    };
  }
  return table;
}

/**
 * એક element (tag નું લખાણ) પર ચાલતો કોડ.
 * પાછું આપે ઑબ્જેક્ટ કે null: { event, code, id?, args? }
 *   · જૂનું onclick="…" મળે તો code = એ લખાણ
 *   · નવું data-aym-click="ID" મળે તો code = ટેબલમાંથી
 */
function handlerOf(tag, table, event) {
  const events = event ? [event] : EVENT_ATTRS;
  for (const ev of events) {
    const inline = new RegExp('\\bon' + ev + '\\s*=\\s*"([^"]*)"').exec(tag || '');
    if (inline) return { event: ev, code: inline[1], legacy: true };
    const id = new RegExp('\\bdata-aym-' + ev + '\\s*=\\s*"([0-9a-f]{8})"').exec(tag || '');
    if (id) {
      const rec = table[id[1]];
      if (!rec) return { event: ev, code: '', missing: id[1] };
      return { event: ev, code: rec.code, id: id[1], args: rec.args };
    }
  }
  return null;
}

/** એક element ના લખાણમાંથી તેનો કોડ સીધો લખાણ તરીકે (ટેસ્ટમાં સરખાવવા સહેલું). */
function codeOf(tag, htmlOrTable, event) {
  const table = htmlOrTable && typeof htmlOrTable === 'object' ? htmlOrTable : handlersTable(htmlOrTable || '');
  const h = handlerOf(tag, table, event);
  return h ? h.code : '';
}

/** કોડ "આ function ને બોલાવે છે?" — દલીલો ગમે તે હોય. */
function calls(code, fnName) {
  return new RegExp('(^|[^\\w$.])' + fnName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\(').test(code);
}

module.exports = { handlersTable, handlerOf, codeOf, calls, EVENT_ATTRS };
