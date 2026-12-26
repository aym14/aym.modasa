#!/usr/bin/env node
/*
 * tools/promote-device.test.cjs — 「આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બનાવો」
 *
 * કેમ: ક્લાઉડ પર એક વાર ખોટાં "ડિલીટ ચિહ્ન" (tombstone) પડી જાય પછી દરેક pull એ ચિહ્ન
 * લાગુ કરે — એટલે જે ડિવાઇસ પાસે સાચો ડેટા છે એની પાર્ટી પણ કપાઈ જાય. ચિહ્ન ફોનમાં પણ
 * સચવાય છે, એટલે ક્લાઉડ સાફ કરવાથી પણ ફોન પોતાનો ડેટા કાપી નાખે. એટલે બે વસ્તુ જોઈએ:
 *   ૧. ફોનનાં જૂનાં ચિહ્ન દૂર કરવાની સગવડ (ફક્ત parties/users/entries — બાકીના અકબંધ)
 *   ૨. "આ ડિવાઇસનો ડેટા મુખ્ય બનાવો" ક્રિયા — ખાલી ડિવાઇસ પર ન ચાલે, એડમિન સિવાય ન ચાલે,
 *      સાઇન-ઇન વગર ન ચાલે, બે વાર પૂછે, અને પછી ચિહ્ન કાઢીને પુશ કરે ને ખાતરી કરે.
 *
 * ટેસ્ટ શિપ થયેલો કોડ જ (site/index.html માંથી કાપીને) vm માં ચલાવે છે.
 *
 * Run: node tools/promote-device.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
const MODULE_SOURCE = fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-v113.js'), 'utf8');
/* ns2026-topnav block moved into modules/ns2026-topnav-js.js (slice 19). */
const TOPNAV_SOURCE = fs.readFileSync(path.join(ROOT, 'site', 'modules', 'ns2026-topnav-js.js'), 'utf8');
const CODE = HTML + '\n' + MODULE_SOURCE + '\n' + TOPNAV_SOURCE;
const handlers = require('./html-handlers.cjs');
const HANDLERS = handlers.handlersTable(HTML + '\n' + fs.readFileSync('site/modules/delegated-events-i18n.js', 'utf8'));

let passed = 0;
const failures = [];
const checks = [];
function check(name, fn) { checks.push({ name, fn }); }
function assert(cond, msg) { if (!cond) throw new Error(msg); }

function between(startMark, endMark) {
  const i = CODE.indexOf(startMark);
  assert(i >= 0, 'start anchor missing: ' + startMark.slice(0, 70));
  const j = CODE.indexOf(endMark, i);
  assert(j > i, 'end anchor missing after ' + startMark.slice(0, 50));
  return CODE.slice(i, j + endMark.length);
}

/* શિપ થયેલો કોડ કાપો: start થી end સુધી, પણ end પોતે ન આવે */
function slice(startMark, endMark) {
  const i = CODE.indexOf(startMark);
  assert(i >= 0, 'start anchor missing: ' + startMark.slice(0, 70));
  const j = CODE.indexOf(endMark, i);
  assert(j > i, 'end anchor missing after ' + startMark.slice(0, 50));
  return CODE.slice(i, j);
}

/* શિપ થયેલો કોડ, જેમ છે તેમ */
const SRC = {
  tomb: '(function () {\n' + slice('    var TOMB_KEY = ', '    var KINDS = [') + '\n})();',
  promote: slice('window.AYM_PROMOTE_KINDS', 'window.aymPromoteStatusRefresh = function () {'),
  scrollHint: slice('LedgerFeatures.shell.updateScrollHint = function (scrollId, hintId) {',
                    'LedgerFeatures.shell.getVisCols = function () {')
};

function makeEnv(o) {
  const opt = o || {};
  const toasts = [], logs = [];
  const store = new Map(opt.store || []);
  let confirmAnswers = (opt.confirms || []).slice();
  let pushCalls = 0;
  let cloudRecord = opt.cloudRecord === undefined
    ? { parties: [], entries: [], deleted: {} }
    : opt.cloudRecord;

  const doc = {
    getElementById() { return null; }, addEventListener() {}, querySelector() { return null; }
  };

  const sb = {
    document: doc, console, JSON, Math, Date, Array, Object, String, Number, Promise, Error,
    isNaN, parseInt, setTimeout: (fn) => fn(), requestAnimationFrame: (fn) => fn(),
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    },
    showToast: (m) => { toasts.push(String(m)); },
    alert: (m) => { toasts.push('ALERT:' + m); },
    confirm: () => (confirmAnswers.length ? confirmAnswers.shift() : false),
    setSyncStatus: (s, m) => { logs.push(s + ':' + m); },
    appendSyncLog: (m, k) => { logs.push(k + ':' + m); },
    isAdmin: () => opt.admin !== false,   /* ડિફૉલ્ટ: એડમિન */
    currentSession: opt.admin === false ? { role: 'party' } : { role: 'admin' },
    aymPartyBackupBlocked: () => opt.partyBlocked === true,
    getCloudDataPayload: () => JSON.parse(JSON.stringify(opt.payload || { parties: [], entries: [], users: [] })),
    nsCloudPullReady: () => opt.cloudReady !== false,
    nsFullPush: async () => { pushCalls++; return opt.pushResult !== false; },
    nsFetchCloudRecord: async () => ({ record: cloudRecord }),
    LedgerFeatures: { shell: {} }
  };
  sb.window = sb;
  sb.setSyncStatus = sb.setSyncStatus;
  vm.createContext(sb);
  vm.runInContext(SRC.tomb, sb);              /* aymTombSave / aymTombCount / aymTombDropKinds */
  vm.runInContext(SRC.scrollHint, sb);        /* updateScrollHint / scrollPanelToBottom */
  vm.runInContext(SRC.promote, sb);           /* aymPromoteThisDevice / aymPromoteStatusRefresh */
  return { sb, toasts, logs, store, pushCount: () => pushCalls, setCloud: (r) => { cloudRecord = r; } };
}

/* ---------------------------------------------------------------- *
 * 0. એન્જિન બહારથી દેખાય છે?  (v1.2.139)
 *
 * કેમ: ફોન પર 「Make main」 દબાવતાં 「sync engine missing」 આવ્યું. કારણ —
 * બટન સિંક-એન્જિનને નામથી શોધે છે, પણ એન્જિન પોતાના ખાનગી ખાનામાં બંધ
 * હતું. ઉપરના બધા ટેસ્ટ એ જ ખાનામાં ચાલે છે એટલે એ ખામી પકડાઈ નહોતી.
 * હવે ફાઇલમાં જ જોઈએ કે બટન જે નામ વાપરે છે એ ખરેખર window પર મુકાયું છે.
 * ---------------------------------------------------------------- */
check('Make main જે નામ વાપરે છે એ બધાં window પર મુકાયેલાં છે', () => {
  /* બટનનો કોડ જે internals નામથી બોલાવે છે (typeof X === 'function' / X()) */
  const used = new Set();
  const re = /\b(ns[A-Z][A-Za-z]+)\s*\(/g;
  let m;
  while ((m = re.exec(SRC.promote))) used.add(m[1]);
  assert(used.size >= 3, 'the promote code should call several engine names, found ' + [...used].join(','));

  for (const name of used) {
    /* window.<name> = <name> — એ જ લીટી ફાઇલમાં હોવી જોઈએ */
    const exposed = new RegExp('window\\.' + name + '\\s*=\\s*' + name + '\\b').test(CODE);
    assert(exposed, 'Make main calls ' + name + '() but the page never does window.' + name + ' = ' + name +
      ' — the button will say "sync engine missing"');
  }
});

check('એન્જિન ખુલ્લું હોય તો Make main ખરેખર પુશ કરે છે (એ જ નામ, એ જ કામ)', async () => {
  /* ઉપરનો ચેક નામની હાજરી જુએ છે; આ ચેક કહે છે કે એ નામ પર ખરેખર કામ કરતું
     ફંક્શન છે — બંને મળીને "બટન મૃત નથી" સાબિત કરે છે. */
  const env = makeEnv({
    payload: { parties: [{ id: 'p1', name: 'ક' }], entries: [{ id: 'e1' }], users: [{ id: 'u1', role: 'admin' }] },
    confirms: [true, true],
    cloudRecord: { parties: [{ id: 'p1' }], entries: [], deleted: {} }
  });
  const ok = await env.sb.aymPromoteThisDevice();
  assert(ok === true, 'promote must succeed with the engine present: ' + env.toasts.join(' | '));
  assert(env.pushCount() === 1, 'the engine must be called exactly once, got ' + env.pushCount());
  assert(!env.toasts.some((t) => /sync engine missing/.test(t)), 'engine must not be reported missing');
});

/* ---------------------------------------------------------------- *
 * 1. ચિહ્ન: ફક્ત કહ્યા એ પ્રકારનાં જ દૂર થાય
 * ---------------------------------------------------------------- */
check('tombCount / tombDropKinds: ફક્ત parties·users·entries દૂર થાય', () => {
  const tomb = {
    'parties:p1': 100, 'parties:p2': 200, 'users:u1': 300, 'entries:e1': 400,
    'categories:c1': 500, 'customModules:m1': 600, 'loanForms:l1': 700
  };
  const env = makeEnv({ store: [['fm_deleted_v1', JSON.stringify(tomb)]] });
  const kinds = ['parties', 'users', 'entries'];
  assert(env.sb.aymTombCount(kinds) === 4, 'expected 4 relevant marks, got ' + env.sb.aymTombCount(kinds));
  assert(env.sb.aymTombCount() === 7, 'total must stay 7');
  assert(env.sb.aymTombDropKinds(kinds) === 4, 'expected 4 dropped');
  const left = JSON.parse(env.store.get('fm_deleted_v1'));
  assert(Object.keys(left).length === 3, 'expected 3 marks left, got ' + Object.keys(left).join(','));
  assert(left['categories:c1'] && left['customModules:m1'] && left['loanForms:l1'],
    'category / module / loan marks must survive: ' + JSON.stringify(Object.keys(left)));
  assert(env.sb.aymTombCount(kinds) === 0, 'recount after drop must be 0');
});

check('tombDropKinds: ખાલી યાદી પર કંઈ ન બદલે', () => {
  const env = makeEnv({ store: [['fm_deleted_v1', JSON.stringify({ 'parties:x': 1 })]] });
  assert(env.sb.aymTombDropKinds([]) === 0, 'empty kinds must drop nothing');
  assert(JSON.parse(env.store.get('fm_deleted_v1'))['parties:x'] === 1, 'mark must stay');
});

check('generic tombstone cap preserves permanent linked loan IDs', () => {
  const tomb = { 'loanForms:f': 1, 'moduleRecords:r': 1, 'entries:e': 1, 'guarantorChangeForms:g': 1 };
  for (let i = 0; i < 605; i++) tomb['parties:p' + i] = 1000 + i;
  const env = makeEnv({ store: [['fm_deleted_v1', JSON.stringify(tomb)]] });
  env.sb.aymLoanTombstoneIds = kind => ({ form: { f: {} }, record: { r: {} }, entry: { e: {} }, gc: { g: {} } }[kind] || {});
  env.sb.aymTombSave();
  const saved = JSON.parse(env.store.get('fm_deleted_v1'));
  ['loanForms:f', 'moduleRecords:r', 'entries:e', 'guarantorChangeForms:g'].forEach(id => assert(saved[id] === 1, id + ' was pruned'));
  assert(Object.keys(saved).length === 600, 'ordinary cap must remain 600');
  assert(!saved['parties:p0'], 'old ordinary marks should still be pruned');
});

/* ---------------------------------------------------------------- *
 * 2. મુખ્ય બનાવવાની ક્રિયા — દરેક અટકાવ
 * ---------------------------------------------------------------- */
check('ખાલી ડિવાઇસ કદી "મુખ્ય" ન બને', async () => {
  const env = makeEnv({ payload: { parties: [], entries: [], users: [] }, confirms: [true, true] });
  const r = await env.sb.aymPromoteThisDevice();
  assert(r !== true, 'must refuse');
  assert(env.pushCount() === 0, 'must not push an empty device');
  assert(env.toasts.join('|').includes('પાર્ટી કે એન્ટ્રી નથી'), 'must say why: ' + env.toasts.join('|'));
});

check('પાર્ટી ડિવાઇસ પર ચાલે જ નહીં', async () => {
  const env = makeEnv({ admin: false, payload: { parties: [{ id: 'a' }], entries: [] }, confirms: [true, true] });
  const r = await env.sb.aymPromoteThisDevice();
  assert(r !== true && env.pushCount() === 0, 'party must not promote');
});

check('સાઇન-ઇન ન હોય તો અટકે, પણ ચિહ્ન પણ ન કાપે', async () => {
  const tomb = { 'parties:p1': 1 };
  const env = makeEnv({
    cloudReady: false, confirms: [true, true],
    payload: { parties: [{ id: 'p1' }], entries: [] },
    store: [['fm_deleted_v1', JSON.stringify(tomb)]]
  });
  const r = await env.sb.aymPromoteThisDevice();
  assert(r !== true && env.pushCount() === 0, 'must refuse before sign-in');
  assert(JSON.parse(env.store.get('fm_deleted_v1'))['parties:p1'] === 1,
    'tombstones must NOT be dropped when the push cannot happen');
});

check('પહેલી "ના" પર કંઈ થાય નહીં', async () => {
  const env = makeEnv({ payload: { parties: [{ id: 'p1' }], entries: [] }, confirms: [false] });
  const r = await env.sb.aymPromoteThisDevice();
  assert(r !== true && env.pushCount() === 0, 'first cancel must abort');
});

check('બીજી "ના" પર પણ કંઈ થાય નહીં', async () => {
  const env = makeEnv({ payload: { parties: [{ id: 'p1' }], entries: [] }, confirms: [true, false] });
  const r = await env.sb.aymPromoteThisDevice();
  assert(r !== true && env.pushCount() === 0, 'second cancel must abort');
});

/* ---------------------------------------------------------------- *
 * 3. સફળ રસ્તો
 * ---------------------------------------------------------------- */
check('સફળ: ચિહ્ન કપાય, પુશ થાય, અને ખાતરી પછી જ "✅" કહે', async () => {
  const tomb = { 'parties:p1': 1, 'parties:p2': 2, 'users:u1': 3, 'categories:c1': 9 };
  const env = makeEnv({
    confirms: [true, true],
    payload: { parties: [{ id: 'p1' }, { id: 'p2' }], entries: [{ id: 'e1' }], users: [{ id: 'u1' }] },
    store: [['fm_deleted_v1', JSON.stringify(tomb)]]
  });
  env.setCloud({ parties: [{ id: 'p1' }, { id: 'p2' }], entries: [{ id: 'e1' }], deleted: { 'categories:c1': 9 } });
  const r = await env.sb.aymPromoteThisDevice();
  assert(r === true, 'must succeed');
  assert(env.pushCount() === 1, 'exactly one push, got ' + env.pushCount());
  const left = JSON.parse(env.store.get('fm_deleted_v1'));
  assert(Object.keys(left).join() === 'categories:c1', 'only the category mark may remain: ' + Object.keys(left));
  const said = env.toasts.join('|');
  assert(said.includes('મુખ્ય બન્યો'), 'must report success: ' + said);
  assert(said.includes('પાર્ટી 2') && said.includes('એન્ટ્રી 1'), 'must report what the cloud now holds: ' + said);
});

check('પુશ નિષ્ફળ જાય તો "✅" ન કહે', async () => {
  const env = makeEnv({ confirms: [true, true], pushResult: false,
    payload: { parties: [{ id: 'p1' }], entries: [] } });
  const r = await env.sb.aymPromoteThisDevice();
  assert(r === undefined || r === false, 'must not claim success');
  assert(!env.toasts.join('|').includes('મુખ્ય બન્યો'), 'must not say success');
});

check('ક્લાઉડ પર ડેટા દેખાય નહીં તો ચેતવણી', async () => {
  const env = makeEnv({ confirms: [true, true], payload: { parties: [{ id: 'p1' }], entries: [] } });
  env.setCloud({ parties: [], entries: [], deleted: {} });
  await env.sb.aymPromoteThisDevice();
  assert(env.toasts.join('|').includes('દેખાયો નહીં'), 'must warn when the cloud still looks empty: ' + env.toasts.join('|'));
});

/* ---------------------------------------------------------------- *
 * 4. UI + handler + i18n ની દૃશ્યતા
 * ---------------------------------------------------------------- */
check('ટાઇલ markup માં છે અને handler ટેબલમાં જોડાયેલો છે', () => {
  assert(/#aymPromoteCard/.test(HTML) || /id="aymPromoteCard"/.test(HTML), 'tile missing from Settings → Data');
  assert(/id="aymPromoteStatus"/.test(HTML), 'live status line missing');
  const id = '27443057';
  assert(/"27443057": function \(event\) \{ aymPromoteThisDevice\(\) \}/.test(fs.readFileSync('site/modules/delegated-events-i18n.js', 'utf8')), 'handler row missing');
  assert(HTML.includes('data-aym-click="' + id + '"'), 'tile button does not use the handler id');
  assert(HANDLERS[id] && String(HANDLERS[id].code || '').includes('aymPromoteThisDevice'),
    'handler not loaded in the delegated table');
});

check('કાર્ડ ફક્ત એડમિનને દેખાય (પાર્ટીને નહીં)', () => {
  const from = CODE.indexOf('window.aymPromoteStatusRefresh = function () {');
  assert(from >= 0, 'status-refresh anchor missing');
  const to = CODE.indexOf('\n};', from);
  assert(to > from, 'status-refresh end missing');
  const fnSrc = CODE.slice(from, to + 3);
  const card = { classList: { hidden: false, toggle(name, on) { assert(name === 'is-hidden'); this.hidden = !!on; } } };
  const sb = {
    console, JSON, Math, Date, Array, Object, String, Number,
    document: { getElementById: (id) => (id === 'aymPromoteCard' ? card : null) },
    isAdmin: () => false
  };
  sb.window = sb;
  vm.createContext(sb);
  sb.window.AYM_PROMOTE_KINDS = ['parties', 'users', 'entries'];
  sb.aymTombCount = () => 0;
  vm.runInContext(fnSrc, sb);
  sb.window.aymPromoteStatusRefresh();
  assert(card.classList.hidden, 'the card must be hidden for a party device via the shared class');
  assert(!fnSrc.includes('card.style.display'), 'the card must not use inline display visibility');
});

check('ખાલી / ડિલીટ થયેલું ડિવાઇસ તરફ કોઈ રસ્તો નથી (કોઈ auto-promote નહીં)', () => {
  assert(!/nsFullPush\(\s*true\s*\);\s*\/\* auto/.test(HTML), 'sanity');
  /* એક જ CAS writer વપરાય છે: સામાન્ય merge push અને Party-email-only fallback. */
  const defs = (CODE.match(/function nsPutCloudRecord\(/g) || []).length;
  const uses = (CODE.match(/await nsPutCloudRecord\(/g) || []).length;
  const directEmailWrite = CODE.includes("await nsPutCloudRecord(record, '', current.updatedAt)");
  assert(defs === 1 && uses === 2 && directEmailWrite, 'the shared CAS cloud writer must have exactly one normal and one targeted email call site, got ' + defs + '/' + uses);
});

/* ---------------------------------------------------------------- *
 * 5. "નીચે વધુ એન્ટ્રી છે" — ખોટું લેબલ ન દેખાય
 * ---------------------------------------------------------------- */
function hintEnv(scroll) {
  const hintSet = new Set(['hidden']);
  const hint = {
    classList: {
      toggle(name, on) { if (on) hintSet.add(name); else hintSet.delete(name); },
      add(name) { hintSet.add(name); },
      remove(name) { hintSet.delete(name); },
      contains(name) { return hintSet.has(name); }
    }
  };
  const el = Object.assign({
    scrollTop: 0, clientHeight: 300, scrollHeight: 300,
    listeners: {},
    addEventListener(t, fn) { this.listeners[t] = fn; },
    scrollTo(o) { this.scrollTop = Math.max(0, o.top - this.clientHeight); if (this.listeners.scroll) this.listeners.scroll(); }
  }, scroll);
  const sb = {
    console, JSON, Math, Date, Array, Object, String, Number,
    setTimeout: (fn) => fn(),
    requestAnimationFrame: (fn) => fn(),
    document: { getElementById: (id) => (id === 'S' ? el : id === 'H' ? hint : null) },
    ResizeObserver: function () { this.observe = function () {}; },
    LedgerFeatures: { shell: {} }
  };
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(SRC.scrollHint, sb);
  return { sb, el, hint, hidden: () => hintSet.has('hidden') };
}

check('સ્ક્રોલ ન થાય એવી યાદી પર લેબલ છુપાયેલું જ રહે', () => {
  const h = hintEnv({ scrollHeight: 300, clientHeight: 300 });
  h.sb.LedgerFeatures.shell.updateScrollHint('S', 'H');
  assert(h.hidden(), 'label must stay hidden when the list fits');
});

check('ટૂંકો તફાવત (300 vs 304) પણ લેબલ ન બતાવે', () => {
  const h = hintEnv({ scrollHeight: 304, clientHeight: 300 });
  h.sb.LedgerFeatures.shell.updateScrollHint('S', 'H');
  assert(h.hidden(), 'a 4px overflow is not a scrollable list');
});

check('ખરેખર લાંબી યાદી પર લેબલ દેખાય', () => {
  const h = hintEnv({ scrollHeight: 1200, clientHeight: 300 });
  h.sb.LedgerFeatures.shell.updateScrollHint('S', 'H');
  assert(!h.hidden(), 'label must show when there really is more below');
});

check('તળિયે પહોંચ્યા પછી લેબલ પોતે અદૃશ્ય થાય (મૃત બટન ન લાગે)', () => {
  const h = hintEnv({ scrollHeight: 1200, clientHeight: 300 });
  h.sb.LedgerFeatures.shell.updateScrollHint('S', 'H');
  assert(!h.hidden(), 'precondition: label visible');
  h.sb.LedgerFeatures.shell.scrollPanelToBottom('S', 'H');
  assert(h.hidden(), 'after scrolling to the bottom the label must hide itself');
});

check('નીચેથી ઉપર સ્ક્રોલ કરો તો લેબલ પાછું આવે', () => {
  const h = hintEnv({ scrollHeight: 1200, clientHeight: 300 });
  h.sb.LedgerFeatures.shell.updateScrollHint('S', 'H');
  h.sb.LedgerFeatures.shell.scrollPanelToBottom('S', 'H');
  assert(h.hidden(), 'precondition: hidden at the bottom');
  h.el.scrollTop = 0;
  h.el.listeners.scroll();
  assert(!h.hidden(), 'scrolling back up must bring the hint back');
});

/* ---------------------------------------------------------------- */
(async () => {
  for (const c of checks) {
    try { await c.fn(); passed++; console.log('  ✓ ' + c.name); }
    catch (e) { failures.push({ name: c.name, message: e.message }); console.log('  ✗ ' + c.name + '\n      ' + e.message); }
  }
  console.log('\n' + passed + '/' + checks.length + ' checks passed');
  if (failures.length) { console.log('FAILED'); process.exit(1); }
  console.log('promote-device: OK');
})();
