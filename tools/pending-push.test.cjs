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
 *      ઓનલાઇન/ઓફલાઇન, icon popover)
 *   બ) જોડાણ — પાનામાં ખરેખર એ જ ક્ષણે એ જ ક્રિયા જોડાયેલી છે કે નહીં (popover, લોગિન,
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
/* ns2026-topnav block moved into modules/ns2026-topnav-js.js (slice 19). */
const PAGE = HTML + '\n' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'ns2026-topnav-js.js'), 'utf8');
const CSSRC = HTML + '\n' + fs.readdirSync(path.join(ROOT, 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(path.join(ROOT, 'site', 'modules', f), 'utf8')).join('\n');

let passed = 0;
const failures = [];
const checks = [];
function check(name, fn) { checks.push({ name, fn }); }
function assert(cond, msg) { if (!cond) throw new Error(msg); }

function slice(startMark, endMark) {
  const i = PAGE.indexOf(startMark);
  assert(i >= 0, 'start anchor missing: ' + startMark.slice(0, 70));
  const j = PAGE.indexOf(endMark, i);
  assert(j > i, 'end anchor missing after ' + startMark.slice(0, 50));
  return PAGE.slice(i, j);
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
  const created = [];
  const documentListeners = Object.create(null);
  const windowListeners = Object.create(null);
  const elements = Object.create(null);
  let timerId = 0;
  let pushCalls = 0;
  let pushResult = opt.pushResult !== false;
  let activeElement = null;

  function addListener(bucket, type, fn) { (bucket[type] || (bucket[type] = [])).push(fn); }
  function fire(bucket, type, event) {
    const e = Object.assign({ type, target: null, key: '', preventDefault() { this.defaultPrevented = true; } }, event || {});
    (bucket[type] || []).slice().forEach((fn) => fn(e));
    return e;
  }
  const doc = {
    documentElement: { clientWidth: 360, clientHeight: 800 },
    body: { appendChild(el) { created.push(el); } },
    getElementById(id) { return elements[id] || null; },
    addEventListener(type, fn) { addListener(documentListeners, type, fn); },
    hidden: false
  };
  function makeElement(id, init) {
    const optEl = init || {};
    const el = {
      id, className: optEl.className || '', hidden: !!optEl.hidden,
      textContent: '', attributes: Object.create(null), listeners: Object.create(null),
      style: { setProperty(name, value) { this[name] = value; } },
      rect: optEl.rect || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
      setAttribute(name, value) { this.attributes[name] = String(value); },
      getAttribute(name) { return this.attributes[name] || null; },
      addEventListener(type, fn) { addListener(this.listeners, type, fn); },
      contains(target) {
        while (target) { if (target === this) return true; target = target.parentNode; }
        return false;
      },
      getBoundingClientRect() { return this.rect; },
      focus() { this.focused = true; activeElement = this; doc.activeElement = this; }
    };
    el.classList = {
      contains(name) { return el.className.split(/\s+/).includes(name); },
      toggle(name, force) {
        const names = el.className.split(/\s+/).filter(Boolean);
        const has = names.includes(name), next = force === undefined ? !has : !!force;
        if (next && !has) names.push(name);
        if (!next && has) names.splice(names.indexOf(name), 1);
        el.className = names.join(' ');
        return next;
      }
    };
    elements[id] = el;
    return el;
  }
  const badge = makeElement('syncStatusBadge', {
    className: 'sync-status idle',
    rect: { left: 300, top: 10, right: 334, bottom: 44, width: 34, height: 34 }
  });
  const popover = makeElement('syncStatusPopover', {
    hidden: true,
    rect: { left: 0, top: 0, right: 320, bottom: 120, width: 320, height: 120 }
  });
  const title = makeElement('syncStatusPopoverTitle');
  const message = makeElement('syncStatusPopoverMessage');
  const iconWrap = makeElement('syncStatusPopoverIconWrap');
  const icon = makeElement('syncStatusPopoverIcon');
  title.parentNode = popover;
  message.parentNode = popover;
  iconWrap.parentNode = popover;
  icon.parentNode = iconWrap;

  const sb = {
    document: doc,
    console: { warn() {}, log() {} },
    JSON, Math, Date, Array, Object, String, Number, Promise, Error, isNaN,
    innerWidth: 360, innerHeight: 800,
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
    /* The extracted real nsPartyPortalOn() fails closed when this shared guard
       is absent. Supply the role boundary explicitly: ordinary Admin by default,
       with a separate Party-blocked control below. */
    aymPartySyncBlocked: () => !!opt.partyBlocked,
    nsSessionOn: () => true,
    nsCloudReady: () => opt.ready !== false,
    nsCloudPullReady: () => true,
    aymTranslate: (text) => text,
    /* નકલ નહીં — ખરી નકલ એટલી જ કે સફળ થયે આગળનો કોડ નોંધ ઉતારે. એ આ ટેસ્ટમાં
       નીચે "સફળ પુશ પછી" ચેકમાં સીધું nsPendingClear() થી ચકાસાય. */
    nsFullPush: async () => { pushCalls++; return pushResult; }
  };
  sb.window = sb;                    /* પાના જેવું: window એ જ વૈશ્વિક */
  sb.addEventListener = (type, fn) => addListener(windowListeners, type, fn);
  vm.createContext(sb);
  vm.runInContext(SRC.state, sb);
  vm.runInContext(SRC.flush, sb);
  /* પાનામાં આ બે અગાઉથી હોય છે; ટેસ્ટમાં એ પછી ગોઠવીએ — else જૂની નકલ વપરાય. */
  sb.nsSessionOn = () => true;
  sb.nsCloudReady = () => opt.ready !== false;
  sb.nsFullPush = () => { pushCalls++; return Promise.resolve(pushResult); };

  function click(target) {
    fire(target.listeners, 'click', { target });
    fire(documentListeners, 'click', { target });
  }
  return {
    sb, store, timers, badge, popover, title, message, created,
    pushCount: () => pushCalls,
    failedPush: () => { pushResult = false; },
    succeedPush: () => { pushResult = true; },
    clickBadge: () => click(badge),
    clickOutside: () => fire(documentListeners, 'click', { target: {} }),
    keydown: (key) => fire(documentListeners, 'keydown', { target: badge, key }),
    focusin: (target) => fire(documentListeners, 'focusin', { target }),
    activeElement: () => activeElement,
    /* એક ટાઇમર ચાલે ત્યારે બીજો ગોઠવાય શકે — એટલે થોડી વાર સુધી ચલાવો. */
    runTimers(limitMs) {
      for (let round = 0; round < 5 && timers.length; round++) {
        const run = timers.splice(0, timers.length);
        run.forEach((t) => { if (t.live && (limitMs === undefined || t.ms <= limitMs)) t.fn(); });
        if (limitMs !== undefined && !run.some((t) => t.ms <= limitMs)) break;
      }
    },
    pending: () => store.get('fm_push_pending_v1') === '1'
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

check('પુશ સફળ થયે બાકી નોંધ સાફ થાય અને popoverમાં હાલની સ્થિતિ રહે', () => {
  const env = makeEnv();
  env.sb.nsPendingSet(true);
  env.sb.nsPendingClear();
  assert(!env.pending(), 'a successful push must clear the pending mark');
  assert(env.sb.nsPushPending === false, 'flag must clear too');
  assert(env.title.textContent === '', 'closed popover content should stay out of the accessibility tree');
  env.clickBadge();
  assert(env.title.textContent === 'સિંક સ્થિતિ', 'the popover should stop reporting a pending push when opened');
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
check('Party portal inherits no Admin retry timer or retry push', async () => {
  const env = makeEnv({ stored: { fm_push_pending_v1: '1' }, partyBlocked: true });
  env.sb.nsPendingLoad();
  env.failedPush();
  env.sb.nsPushRetrySchedule();
  assert(env.timers.length === 0, 'a Party retry timer must not be armed, got ' + env.timers.length);
  env.sb.nsFlushPendingPush(0);
  env.runTimers();
  await new Promise((r) => setImmediate(r));
  assert(env.pushCount() === 0, 'a Party flush must not inherit an Admin push, got ' + env.pushCount());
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

check('બાકી હોય ત્યારે આઇકનના popoverમાં આશ્વાસક ગુજરાતી copy દેખાય, banner નહીં', () => {
  const env = makeEnv();
  env.sb.nsPendingSet(true);
  assert(env.pending(), 'the pending mark must still be stored');
  assert(env.popover.hidden, 'the popover stays compact until the icon is opened');
  assert(env.title.textContent === '' && env.message.textContent === '', 'closed popover copy stays hidden');
  env.clickBadge();
  assert(env.title.textContent === 'સિંક બાકી', 'the popover should name the pending state');
  assert(env.message.textContent === 'તમારો ડેટા આ ડિવાઇસમાં સુરક્ષિત છે. ઇન્ટરનેટ મળતાં ક્લાઉડમાં આપમેળે મોકલાશે.',
    'the popover should reassure the user in Gujarati');
  assert(env.created.length === 0, 'pending state must not create a fixed banner or toast');
  assert(!HTML.includes('aymPushState'), 'the fixed pending strip must be removed from shipped HTML');
});

check('હેડરનું sync icon popover ખોલે; બહાર ક્લિક અને Escape બંધ કરે', () => {
  const env = makeEnv({ stored: { fm_push_pending_v1: '1' } });
  env.sb.nsPendingLoad();
  env.clickBadge();
  assert(!env.popover.hidden, 'clicking the sync icon should open its popover');
  assert(env.badge.getAttribute('aria-expanded') === 'true', 'the disclosure state should be announced');
  assert(env.popover.style.left === '28px', 'popover should stay within the narrow viewport');
  env.clickOutside();
  assert(env.popover.hidden, 'an outside click should dismiss the popover');
  assert(env.badge.getAttribute('aria-expanded') === 'false', 'dismissal should reset aria-expanded');
  env.clickBadge();
  env.keydown('Escape');
  assert(env.popover.hidden, 'Escape should dismiss the popover');
  assert(env.activeElement() === env.badge, 'Escape should return focus to the sync icon');
});

check('પેન્ડિંગ નોંધ ફરી લોડ થયા પછી પણ icon popoverમાં દેખાય', () => {
  const env = makeEnv({ stored: { fm_push_pending_v1: '1' } });
  env.sb.nsPendingLoad();
  assert(env.popover.hidden, 'loading a pending state must not force the popover open');
  assert(env.title.textContent === '', 'the status copy should stay hidden until the icon opens');
  env.clickBadge();
  assert(env.title.textContent === 'સિંક બાકી', 'the pending title should be restored on reload');
  assert(env.message.textContent.includes('આ ડિવાઇસમાં સુરક્ષિત છે'), 'the reassurance should survive reload');
});

/* ============ બ) જોડાણ — ખરા પાનામાં ============ */

check('header sync icon એ જ accessible popover ખોલે અને online indicator અલગ રહે', () => {
  const button = HTML.match(/<button[^>]*id="syncStatusBadge"[^>]*>/);
  assert(button, 'the icon trigger must remain a real button');
  assert(/aria-expanded="false"/.test(button[0]) && /aria-controls="syncStatusPopover"/.test(button[0]),
    'the trigger must expose its collapsed state and controlled popover');
  assert(/<div class="sync-status-popover" id="syncStatusPopover"[^>]*role="status"[^>]*hidden>/.test(HTML),
    'the compact status popover must be hidden until requested and announced as status');
  assert(/\.ns-online-pill/.test(CSSRC), 'the separate online indicator must remain in the page');
  assert(/body\.ns2026 \.header-actions #syncStatusBadge #syncStatusText\s*\{[^}]*clip-path:inset\(50%\)/.test(CSSRC),
    'the sync status control must stay icon-only visually while retaining its accessible text');
});

check('દરેક સ્થાનિક ફેરફાર "બાકી" તરીકે નોંધાય છે (નિયત જગ્યાએ)', () => {
  const schedule = slice('  function nsSchedulePush(){', '  if (typeof LedgerEvents !==');
  assert(/try \{ nsPendingSet\(true\); \}/.test(schedule),
    'nsSchedulePush must record a pending push — otherwise a failure is invisible');
});

check('પુશ સફળ થયે નોંધ ઉતારે, નિષ્ફળ જાય તો નોંધ રાખે અને પુનઃપ્રયાસ ગોઠવે', () => {
  const okAt = PAGE.indexOf('try { nsPendingClear(); } catch(eOk) {}');
  assert(okAt > 0, 'a successful push must clear the pending mark');
  const failAt = PAGE.indexOf('if (!ok && nsSessionOn()) {');
  assert(failAt > 0, 'a failed push must mark it pending again');
  const failBlock = PAGE.slice(failAt, failAt + 200);
  assert(/nsPendingSet\(true\)/.test(failBlock), 'the failure path must set the pending mark');
  assert(/nsPushRetrySchedule\(\)/.test(failBlock), 'the failure path must arm a retry');
  assert(okAt < failAt, 'the success branch must come before the failure branch');
});

check('લોગિન · ટૅબ પાછી આવે · ઓનલાઇન · ફોકસ · pagehide — બધે જોડાયેલું છે', () => {
  assert(/nsEnableAutoSyncOnLogin\(\); \} catch\(e\) \{\}\s*\n\s*try \{ nsFlushPendingPush\(700\)/.test(PAGE),
    'after login the pending push must be flushed');
  assert(/visibilitychange', function\(\)\{\s*if \(!document\.hidden\) \{ try \{ nsFlushPendingPush\(500\)/.test(PAGE),
    'visibilitychange must flush the pending push');
  assert(/addEventListener\('online', function\(\)\{ try \{ nsFlushPendingPush/.test(PAGE), 'online hook missing');
  assert(/addEventListener\('focus', function\(\)\{ try \{ nsFlushPendingPush/.test(PAGE), 'focus hook missing');
  assert(/addEventListener\('pagehide', function\(\)\{ try \{ nsFlushPendingPush/.test(PAGE),
    'pagehide hook missing — the last chance before the tab closes');
});

check('જૂનું વર્તન અકબંધ: 350ms પુશ, 3.5 સેકન્ડ વાંચન', () => {
  assert(/\}, 350\);/.test(slice('  function nsSchedulePush(){', '  if (typeof LedgerEvents !==')), 'the 350ms push must stay');
  assert(/setInterval\(function\(\)\{ nsAutoPullCheck\(false\); \}, 3500\)/.test(PAGE), 'the 3.5s pull must stay');
});

check('બધાં નવાં નામ ખુલ્લાં છે (બીજા કોડથી વપરાય)', () => {
  for (const name of ['nsPendingLoad', 'nsPendingClear', 'nsPendingSet', 'nsPushRetrySchedule', 'nsPaintPushState']) {
    assert(new RegExp('function ' + name + '\\(').test(PAGE), name + ' must exist');
  }
  assert(/window\.nsFlushPendingPush = nsFlushPendingPush;/.test(PAGE), 'nsFlushPendingPush must be exposed');
  assert(/window\.aymFlushPendingPush = nsFlushPendingPush;/.test(PAGE), 'the aym-prefixed alias must exist too');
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
