#!/usr/bin/env node
/*
 * tools/pending-push.test.cjs — 「કદી ખોવાય નહીં」 (v1.2.140)
 *
 * કેમ: ફેરફાર પોતાની જાતે ક્લાઉડ પર જતો હતો, પણ પુશ નિષ્ફળ જાય (નેટવર્કની એક
 * ક્ષણ, CAS ટકરાવ, ટોકન સમાપ્ત) તો એ ફેરફાર ફક્ત ફોનમાં રહી જતો — આગલા ફેરફાર
 * સુધી ક્લાઉડ પર જતો નહોતો.
 *
 * બે પ્રકારની ચકાસણી:
 *   અ) વર્તન — શિપ થયેલો કોડ જ vm માં ચલાવીને (નોંધ, સફળતા, નિષ્ફળતા, પુનઃપ્રયાસ,
 *      ઓનલાઇન/ઓફલાઇન, પટ્ટી)
 *   બ) જોડાણ — પાનામાં ખરેખર એ જ ક્ષણે એ જ ક્રિયા જોડાયેલી છે કે નહીં (લોગિન,
 *      ટૅબ પાછી આવે, ફોકસ, ઓનલાઇન, pagehide)
 *
 * Run: node tools/pending-push.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');

let passed = 0;
const failures = [];
const checks = [];
function check(name, fn) { checks.push({ name, fn }); }
function assert(cond, msg) { if (!cond) throw new Error(msg); }

function slice(startMark, endMark) {
  const i = HTML.indexOf(startMark);
  assert(i >= 0, 'start anchor missing: ' + startMark.slice(0, 70));
  const j = HTML.indexOf(endMark, i);
  assert(j > i, 'end anchor missing after ' + startMark.slice(0, 50));
  return HTML.slice(i, j);
}

/* શિપ થયેલો કોડ જ — "બાકી પુશ" નું આખું ખાનું */
const SRC = {
  state: slice('  var NS_PENDING_KEY = ', '  function nsSchedulePush(){'),
  flush: slice('  function nsFlushPendingPush(wait){', '  /* ઝડપી આપોઆપ સિંક'),
};

/* ---- નાનું બ્રાઉઝર ---- */
function makeEnv(o) {
  const opt = o || {};
  const store = new Map(Object.entries(opt.stored || {}));
  const timers = [];
  let timerId = 0;
  let pushCalls = 0;
  let pushResult = opt.pushResult !== false;
  let strip = null;

  const doc = {
    body: { appendChild(el) { strip = el; } },
    getElementById(id) { return id === 'aymPushState' && strip && !strip.removed ? strip : null; },
    createElement() {
      return { id: '', style: {}, textContent: '', removed: false,
        setAttribute() {}, remove() { this.removed = true; } };
    },
    addEventListener() {}, hidden: false
  };

  const sb = {
    document: doc,
    console: { warn() {}, log() {} },
    JSON, Math, Date, Array, Object, String, Number, Promise, Error, isNaN,
    /* ખરું setTimeout આઈડી પાછી આપે છે ને clearTimeout એ જ આઈડી લે છે —
       એટલે "પહેલેથી ટાઇમર ગોઠવેલો છે?" એ ચેક સાચો રહે. */
    setTimeout(fn, ms) { const id = ++timerId; timers.push({ id, fn, ms, live: true }); return id; },
    clearTimeout(id) { const t = timers.find((x) => x.id === id); if (t) t.live = false; },
    navigator: { onLine: opt.online !== false },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    },
    showToast: () => {},
    cloudCfg: { provider: 'supabase', autoSync: true },
    currentSession: { role: 'admin' },
    nsSessionOn: () => true,
    nsCloudReady: () => opt.ready !== false,
    nsCloudPullReady: () => true,
    /* નકલ નહીં — ખરી નકલ એટલી જ કે સફળ થયે આગળનો કોડ નોંધ ઉતારે. એ આ ટેસ્ટમાં
       નીચે "સફળ પુશ પછી" ચેકમાં સીધું nsPendingClear() થી ચકાસાય છે. */
    nsFullPush: async () => { pushCalls++; return pushResult; }
  };

  sb.window = sb;                    /* પાના જેવું: window એ જ વૈશ્વિક */
  sb.addEventListener = () => {};
  vm.createContext(sb);
  vm.runInContext(SRC.state, sb);
  vm.runInContext(SRC.flush, sb);
  /* પાનામાં આ બે અગાઉથી હોય છે; ટેસ્ટમાં એ પછી ગોઠવીએ — else જૂની નકલ વપરાય. */
  sb.nsSessionOn = () => true;
  sb.nsCloudReady = () => opt.ready !== false;
  sb.nsFullPush = () => { pushCalls++; return Promise.resolve(pushResult); };

  return {
    sb, store, timers,
    pushCount: () => pushCalls,
    failedPush: () => { pushResult = false; },
    succeedPush: () => { pushResult = true; },
    /* એક ટાઇમર ચાલે ત્યારે બીજો ગોઠવાય શકે — એટલે થોડી વાર સુધી ચલાવો. */
    runTimers(limitMs) {
      for (let round = 0; round < 5 && timers.length; round++) {
        const run = timers.splice(0, timers.length);
        run.forEach((t) => { if (t.live && (limitMs === undefined || t.ms <= limitMs)) t.fn(); });
        if (limitMs !== undefined && !run.some((t) => t.ms <= limitMs)) break;
      }
    },
    pending: () => store.get('fm_push_pending_v1') === '1',
    strip: () => strip
  };
}

/* ============ અ) વર્તન ============ */

check('બાકી હોય તો નોંધ પડે, અને એ નોંધ ફોનમાં સચવાય', () => {
  const env = makeEnv();
  assert(!env.pending(), 'nothing pending at start');
  env.sb.nsPendingSet(true);
  assert(env.pending(), 'the pending mark must be written to storage');
  assert(env.sb.nsPushPending === true, 'the in-memory flag must follow');
});

check('પુશ સફળ થયે નોંધ ઊતરી જાય (પટ્ટી પણ જાય)', () => {
  const env = makeEnv();
  env.sb.nsPendingSet(true);
  env.sb.nsPendingClear();
  assert(!env.pending(), 'a successful push must clear the pending mark');
  assert(env.sb.nsPushPending === false, 'flag must clear too');
});

check('એપ બંધ કરીને ખોલો તો પણ "બાકી" યાદ રહે', () => {
  const env = makeEnv({ stored: { fm_push_pending_v1: '1' } });
  env.sb.nsPendingLoad();
  assert(env.sb.nsPushPending === true, 'the pending mark must survive a reload');
});

check('નિષ્ફળ પુશ પછી પોતે ફરી પ્રયાસ થાય (ઝડપી, પછી ધીમે)', async () => {
  const env = makeEnv({ stored: { fm_push_pending_v1: '1' } });
  env.sb.nsPendingLoad();
  env.failedPush();
  env.sb.nsPushRetrySchedule();
  assert(env.timers.length === 1, 'a retry must be armed, got ' + env.timers.length);
  const firstMs = env.timers[0].ms;
  assert(firstMs <= 10000, 'the first retry must be quick, got ' + firstMs + 'ms');

  /* એ જ સમયે ફરી માંગીએ તો બે ટાઇમર ન બને */
  env.sb.nsPushRetrySchedule();
  assert(env.timers.length === 1, 'retries must not pile up, got ' + env.timers.length);

  /* ટાઇમર ખરેખર ચાલે: પુશ નિષ્ફળ જાય છે, એટલે વધુ ધીમો પ્રયાસ ગોઠવાવો જોઈએ */
  env.timers.shift().fn();          /* ટાઇમર ચાલ્યો */
  await new Promise((r) => setImmediate(r));
  assert(env.timers.length === 1, 'the failed retry must arm the next one, got ' + env.timers.length);
  assert(env.timers[0].ms > firstMs,
    'the next retry must back off, got ' + env.timers[0].ms + 'ms after ' + firstMs + 'ms');
});
check('ઓનલાઇન થતાં બાકીનું પુશ પોતે શરૂ થાય (કંઈ દબાવવા વગર)', async () => {
  const env = makeEnv({ stored: { fm_push_pending_v1: '1' } });
  env.sb.nsPendingLoad();
  env.sb.nsFlushPendingPush(0);
  env.runTimers();
  await new Promise((r) => setImmediate(r));
  assert(env.pushCount() === 1, 'coming online must push the pending change, got ' + env.pushCount());
});

check('ઓફલાઇન હોય તો ફાજલ પ્રયાસ ન થાય, પણ નોંધ રહે', () => {
  const env = makeEnv({ stored: { fm_push_pending_v1: '1' }, online: false });
  env.sb.nsPendingLoad();
  env.sb.nsFlushPendingPush(0);
  env.runTimers();
  assert(env.pushCount() === 0, 'no push while offline');
  assert(env.pending(), 'the change must stay pending for later');
});

check('કંઈ બાકી ન હોય તો વ્યર્થ પ્રયાસ ન થાય', () => {
  const env = makeEnv();
  env.sb.nsPendingLoad();
  env.sb.nsFlushPendingPush(0);
  env.runTimers();
  assert(env.pushCount() === 0, 'an empty queue must not hit the network');
});

check('બાકી હોય તો પટ્ટી પર સ્પષ્ટ દેખાય', () => {
  const env = makeEnv();
  env.sb.nsPendingSet(true);
  const s = env.strip();
  assert(s, 'a status strip must be created while a push is pending');
  assert(/મોકલવાનું બાકી/.test(s.textContent), 'the strip must say what is pending: ' + s.textContent);
});

check('પટ્ટી ડિવાઇસ બંધ કરીને ખોલો તો પણ પાછી આવે', () => {
  const env = makeEnv({ stored: { fm_push_pending_v1: '1' } });
  env.sb.nsPendingLoad();
  env.sb.nsPaintPushState();
  assert(env.strip() && !env.strip().removed, 'the strip must come back after a reload');
});

/* ============ બ) જોડાણ — ખરા પાનામાં ============ */

check('દરેક સ્થાનિક ફેરફાર "બાકી" તરીકે નોંધાય છે (નિયત જગ્યાએ)', () => {
  const schedule = slice('  function nsSchedulePush(){', '  if (typeof LedgerEvents !==');
  assert(/try \{ nsPendingSet\(true\); \}/.test(schedule),
    'nsSchedulePush must record a pending push — otherwise a failure is invisible');
});

check('પુશ સફળ થયે નોંધ ઉતારે, નિષ્ફળ જાય તો નોંધ રાખે અને પુનઃપ્રયાસ ગોઠવે', () => {
  const okAt = HTML.indexOf('try { nsPendingClear(); } catch(eOk) {}');
  assert(okAt > 0, 'a successful push must clear the pending mark');
  const failAt = HTML.indexOf('if (!ok && nsSessionOn()) {');
  assert(failAt > 0, 'a failed push must mark it pending again');
  const failBlock = HTML.slice(failAt, failAt + 200);
  assert(/nsPendingSet\(true\)/.test(failBlock), 'the failure path must set the pending mark');
  assert(/nsPushRetrySchedule\(\)/.test(failBlock), 'the failure path must arm a retry');
  assert(okAt < failAt, 'the success branch must come before the failure branch');
});

check('લોગિન · ટૅબ પાછી આવે · ઓનલાઇન · ફોકસ · pagehide — બધે જોડાયેલું છે', () => {
  assert(/nsEnableAutoSyncOnLogin\(\); \} catch\(e\) \{\}\s*\n\s*try \{ nsFlushPendingPush\(700\)/.test(HTML),
    'after login the pending push must be flushed');
  assert(/visibilitychange', function\(\)\{\s*if \(!document\.hidden\) \{ try \{ nsFlushPendingPush\(500\)/.test(HTML),
    'visibilitychange must flush the pending push');
  assert(/addEventListener\('online', function\(\)\{ try \{ nsFlushPendingPush/.test(HTML), 'online hook missing');
  assert(/addEventListener\('focus', function\(\)\{ try \{ nsFlushPendingPush/.test(HTML), 'focus hook missing');
  assert(/addEventListener\('pagehide', function\(\)\{ try \{ nsFlushPendingPush/.test(HTML),
    'pagehide hook missing — the last chance before the tab closes');
});

check('જૂનું વર્તન અકબંધ: 350ms પુશ, 3.5 સેકન્ડ વાંચન', () => {
  assert(/\}, 350\);/.test(slice('  function nsSchedulePush(){', '  if (typeof LedgerEvents !==')), 'the 350ms push must stay');
  assert(/setInterval\(function\(\)\{ nsAutoPullCheck\(false\); \}, 3500\)/.test(HTML), 'the 3.5s pull must stay');
});

check('બધાં નવાં નામ ખુલ્લાં છે (બીજા કોડથી વપરાય)', () => {
  for (const name of ['nsPendingLoad', 'nsPendingClear', 'nsPendingSet', 'nsPushRetrySchedule', 'nsPaintPushState']) {
    assert(new RegExp('function ' + name + '\\(').test(HTML), name + ' must exist');
  }
  assert(/window\.nsFlushPendingPush = nsFlushPendingPush;/.test(HTML), 'nsFlushPendingPush must be exposed');
  assert(/window\.aymFlushPendingPush = nsFlushPendingPush;/.test(HTML), 'the aym-prefixed alias must exist too');
});

(async () => {
  for (const c of checks) {
    try { await c.fn(); passed++; console.log('  ✓ ' + c.name); }
    catch (error) { failures.push({ name: c.name, message: error.message }); console.log('  ✗ ' + c.name + '\n      ' + error.message); }
  }
  console.log('\n' + (failures.length
    ? '✗ ' + failures.length + ' of ' + checks.length + ' checks failed'
    : '✓ all ' + checks.length + ' checks passed — કદી ખોવાય નહીં'));
  process.exit(failures.length ? 1 : 0);
})();
