#!/usr/bin/env node
/*
 * tools/admin-password-login.test.cjs — એડમિન ઈમેલ + પાસવર્ડ લોગિન (v1.2.138)
 *
 * કેમ: આ રસ્તો સીધો Supabase Auth પર જાય છે — વચ્ચે કોઈ એજ-ફંક્શન નથી.
 * એટલે ભૂલ થાય તો ખબર ન પડે અને વપરાશકર્તાને ફક્ત "નિષ્ફળ" દેખાય. આ ટેસ્ટ
 * શિપ થયેલો કોડ જ vm માં ચલાવીને પકડે છે:
 *   ૧. સાચી વિનંતી બને છે? (`/auth/v1/token?grant_type=password`, apikey સાથે)
 *   ૨. સેશન એ જ રીતે સચવાય છે જે OTP પછી સચવાય છે? (બાકીનો સિંક-કોડ અકબંધ)
 *   ૩. ખોટા પાસવર્ડ પર એક જ સામાન્ય સંદેશ? (ખાતું છે કે નથી એ ખબર ન પડે)
 *   ૪. પાસવર્ડ ક્યાંય સચવાતો નથી? (localStorage માં ફક્ત token, પાસવર્ડ નહીં)
 *   ૫. પાસવર્ડ સેટ કરવા માટે સેશન ફરજિયાત? (સેશન વગર કોઈ વિનંતી નહીં)
 *   ૬. માર્કઅપમાં બટનો ટેબલ સાથે જોડેલાં છે? (મૃત બટન નહીં)
 *
 * Run: node tools/admin-password-login.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
const handlers = require('./html-handlers.cjs');
const TABLE = handlers.handlersTable(HTML + '\n' + fs.readFileSync('site/modules/delegated-events-i18n.js', 'utf8'));

let passed = 0;
const failures = [];
const checks = [];
function check(name, fn) { checks.push({ name, fn }); }
function assert(cond, msg) { if (!cond) throw new Error(msg); }

/* શિપ થયેલો કોડ, જેમ છે તેમ — વચ્ચેનો ભાગ કાપીને. */
function slice(startMark, endMark) {
  const i = HTML.indexOf(startMark);
  assert(i >= 0, 'start anchor missing: ' + startMark.slice(0, 70));
  const j = HTML.indexOf(endMark, i);
  assert(j > i, 'end anchor missing after ' + startMark.slice(0, 50));
  return HTML.slice(i, j);
}

const SRC = {
  read: slice('LedgerFeatures.cloud.supabaseReadAdminFields = function () {',
              'LedgerFeatures.cloud.supabasePasswordReady = function (fields) {'),
  ready: slice('LedgerFeatures.cloud.supabasePasswordReady = function (fields) {',
               '/* સેશન મળ્યા પછી OTP માર્ગે થતું બધું જ'),
  accept: slice('LedgerFeatures.cloud.supabaseAcceptSession = async function (data) {',
                'LedgerFeatures.cloud.supabasePasswordSignIn = async function () {'),
  signIn: slice('LedgerFeatures.cloud.supabasePasswordSignIn = async function () {',
                '/* પાસવર્ડ સેટ/બદલવો'),
  save: slice('LedgerFeatures.cloud.supabasePasswordSave = async function () {',
              'LedgerFeatures.cloud.supabaseDisconnectAdmin = async function () {'),
};

/* એક નાનું બ્રાઉઝર: ફક્ત જે વપરાય છે એ. વિનંતીઓ સાચવીને પછી ચકાસીએ. */
function makeEnv(o) {
  const opt = o || {};
  const requests = [];
  const toasts = [];
  const stored = {};
  const fields = Object.assign({ supabaseUrl: 'https://demo.supabase.co', supabaseAnonKey: 'sb_publishable_x',
    supabaseAdminEmail: 'modasa.aym@gmail.com', supabaseAdminPassword: 'secret123', supabaseAdminPasswordConfirm: '',
    supabaseSyncKey: 'default', supabaseOrganizationId: '' }, opt.fields || {});
  /* દર વખતે લાઇવ મૂલ્ય — એટલે "બોક્સ ખાલી થયું" એ પણ ચકાસી શકાય. */
  const doc = {
    getElementById: (id) => (id in fields ? {
      get value() { return this._v !== undefined ? this._v : fields[id]; },
      set value(v) { this._v = v; fields[id] = v; },
      disabled: false
    } : null),
  };
  const sandbox = {
    document: doc,
    console: { warn() {}, log() {} },
    setTimeout, clearTimeout,
    JSON, Math, Date, String, Number, RegExp, Promise, Error, encodeURIComponent,
    localStorage: { getItem: (k) => (k in stored ? stored[k] : null), setItem: (k, v) => { stored[k] = String(v); }, removeItem: (k) => { delete stored[k]; } },
    window: {},
    showToast: (m) => toasts.push(String(m)),
    updateCloudUI: () => {},
    setupRealtimeSync: () => {},
    saveCloudConfig: () => {},
    cloudCfg: { supabaseOrganizationId: '' },
    fetch: async (url, init) => {
      requests.push({ url, method: (init && init.method) || 'GET', body: init && init.body, headers: (init && init.headers) || {} });
      const answer = (opt.answers || {})[url] || (opt.answer ? opt.answer(url, init) : null);
      if (!answer) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: answer.ok !== false, status: answer.status || (answer.ok === false ? 400 : 200), json: async () => answer.json || {} };
    },
    LedgerFeatures: { cloud: {} },
    aymLoginScreenPull: async () => {},
  };
  sandbox.window = sandbox;
  /* શિપ થયેલા કોડની બહારની નિર્ભરતા — ટેસ્ટમાં એ જ નામ, એ જ કામ. */
  sandbox.supabaseBaseUrl = () => String(sandbox.cloudCfg.supabaseUrl || '').replace(/\/+$/, '');
  sandbox.supabaseAuthHeaders = () => ({ apikey: sandbox.cloudCfg.supabaseAnonKey, 'Content-Type': 'application/json' });
  sandbox.supabaseHeaders = () => ({ apikey: sandbox.cloudCfg.supabaseAnonKey, Authorization: 'Bearer saved-token', 'Content-Type': 'application/json' });
  sandbox.supabaseSaveSession = (s) => {
    sandbox.savedSession = s;
    try { stored.aym_supabase_ledger_session_v1 = JSON.stringify({ access_token: s.access_token, refresh_token: s.refresh_token }); } catch (_) {}
    return s;
  };
  sandbox.supabaseLoadSession = () => opt.session || null;
  sandbox.supabaseEnsureAdmin = async () => { sandbox.ensureAdminCalls = (sandbox.ensureAdminCalls || 0) + 1; return { user: { id: 'u1' }, organizationId: 'org' }; };
  sandbox.supabaseClearSession = () => { sandbox.cleared = true; };

  vm.createContext(sandbox);
  vm.runInContext('var LedgerFeatures = { cloud: {} };', sandbox);
  for (const key of ['read', 'ready', 'accept', 'signIn', 'save']) {
    vm.runInContext(SRC[key], sandbox);
  }
  return { sandbox, requests, toasts, stored, fields };
}

const OK_SESSION = {
  access_token: 'token-abc', refresh_token: 'refresh-xyz', expires_in: 3600,
  user: { id: 'u1', email: 'modasa.aym@gmail.com' }
};

/* ── ૧. સફળ લોગિન ─────────────────────────────────────────────── */
check('સાચો પાસવર્ડ: એ જ password grant, પછી એ જ સેશન-ક્રમ', async () => {
  const env = makeEnv({ answers: { 'https://demo.supabase.co/auth/v1/token?grant_type=password': { json: OK_SESSION } } });
  const ok = await env.sandbox.LedgerFeatures.cloud.supabasePasswordSignIn();
  assert(ok === true, 'sign-in should report success');
  const call = env.requests[0];
  assert(call.url === 'https://demo.supabase.co/auth/v1/token?grant_type=password', 'wrong endpoint: ' + call.url);
  assert(call.method === 'POST', 'must be POST');
  const body = JSON.parse(call.body);
  assert(body.email === 'modasa.aym@gmail.com', 'email must travel as typed');
  assert(body.password === 'secret123', 'password must travel to Auth');
  assert(!('create_user' in body), 'a password grant never creates users');
  assert(call.headers.apikey === 'sb_publishable_x', 'the publishable key must ride along');
  assert(env.sandbox.savedSession && env.sandbox.savedSession.access_token === 'token-abc', 'session must be saved the OTP way');
  assert(env.sandbox.ensureAdminCalls === 1, 'the admin check must run so the ledger can be read');
});

check('પાસવર્ડ લોગિન પછી ઈનપુટ ખાલી થાય છે', async () => {
  const env = makeEnv({ answers: { 'https://demo.supabase.co/auth/v1/token?grant_type=password': { json: OK_SESSION } } });
  await env.sandbox.LedgerFeatures.cloud.supabasePasswordSignIn();
  assert(env.fields.supabaseAdminPassword === '', 'the typed password must be wiped after use');
});

/* ── ૨. ખોટો પાસવર્ડ ──────────────────────────────────────────── */
check('ખોટો પાસવર્ડ: એક જ સામાન્ય સંદેશ, સેશન સચવાય નહીં', async () => {
  const env = makeEnv({ answers: { 'https://demo.supabase.co/auth/v1/token?grant_type=password': { ok: false, status: 400, json: { error_description: 'Invalid login credentials' } } } });
  const ok = await env.sandbox.LedgerFeatures.cloud.supabasePasswordSignIn();
  assert(ok === false, 'must report failure');
  assert(!env.sandbox.savedSession, 'no session may be saved');
  const text = env.toasts.join(' ');
  assert(/ઈમેલ કે પાસવર્ડ સાચો નથી/.test(text), 'the generic message must be shown: ' + text);
  assert(!/Invalid login credentials/.test(text), 'the server wording must not leak the reason');
});

check('પાસવર્ડ ભૂલાયું હોય તો સંદેશ OTP તરફ દોરે', async () => {
  const env = makeEnv({ answers: { 'https://demo.supabase.co/auth/v1/token?grant_type=password': { ok: false, status: 400, json: {} } } });
  await env.sandbox.LedgerFeatures.cloud.supabasePasswordSignIn();
  assert(/OTP/.test(env.toasts.join(' ')), 'the fallback route must be named');
});

/* ── ૩. સલામતી ────────────────────────────────────────────────── */
check('પાસવર્ડ ક્યાંય સચવાતો નથી (localStorage માં ફક્ત token)', async () => {
  const env = makeEnv({ answers: { 'https://demo.supabase.co/auth/v1/token?grant_type=password': { json: OK_SESSION } } });
  await env.sandbox.LedgerFeatures.cloud.supabasePasswordSignIn();
  const all = Object.values(env.stored).join('\n');
  assert(!/secret123/.test(all), 'the password must never be stored');
  assert(/token-abc/.test(all), 'the session token must be stored');
});

check('ખાલી પાસવર્ડ હોય તો કોઈ વિનંતી જ ન જાય', async () => {
  const env = makeEnv({ fields: { supabaseAdminPassword: '' } });
  const ok = await env.sandbox.LedgerFeatures.cloud.supabasePasswordSignIn();
  assert(ok === false, 'must refuse');
  assert(env.requests.length === 0, 'no network call without a password');
});

check('URL કે key ખાલી હોય તો કોઈ વિનંતી જ ન જાય', async () => {
  const env = makeEnv({ fields: { supabaseUrl: '', supabaseAnonKey: '' } });
  const ok = await env.sandbox.LedgerFeatures.cloud.supabasePasswordSignIn();
  assert(ok === false && env.requests.length === 0, 'no request may leave without a project address');
});

check('ખાલી ઈમેલ બોક્સ સેવ થયેલું ઈમેલ ન ભૂંસે', () => {
  const env = makeEnv({ fields: { supabaseAdminEmail: '' } });
  /* પ્રોજેક્ટ સેટ હોય ને ઈમેલનું બોક્સ ખાલી હોય — એ સામાન્ય સ્થિતિ છે. */
  Object.assign(env.sandbox.cloudCfg, { supabaseUrl: 'https://demo.supabase.co', supabaseAnonKey: 'sb_publishable_x',
    supabaseAdminEmail: 'modasa.aym@gmail.com' });
  const fields = env.sandbox.LedgerFeatures.cloud.supabaseReadAdminFields();
  assert(fields.email === 'modasa.aym@gmail.com', 'the saved email must survive an empty box: ' + fields.email);
});

/* ── ૪. પાસવર્ડ સેટ કરવો ──────────────────────────────────────── */
check('પાસવર્ડ સેટ: સેશન વગર કોઈ વિનંતી નહીં', async () => {
  const env = makeEnv({ fields: { supabaseAdminPasswordConfirm: 'newpass1234' } });
  const ok = await env.sandbox.LedgerFeatures.cloud.supabasePasswordSave();
  assert(ok === false, 'must refuse without a session');
  assert(env.requests.length === 0, 'no request without a session');
  assert(/OTP/.test(env.toasts.join(' ')), 'the user must be told to sign in first');
});

check('પાસવર્ડ સેટ: સેશન હોય તો PUT /auth/v1/user', async () => {
  const env = makeEnv({ fields: { supabaseAdminPasswordConfirm: 'newpass1234' }, session: { access_token: 'saved-token' },
    answers: { 'https://demo.supabase.co/auth/v1/user': { json: { id: 'u1' } } } });
  const ok = await env.sandbox.LedgerFeatures.cloud.supabasePasswordSave();
  assert(ok === true, 'must report success');
  const call = env.requests[0];
  assert(call.method === 'PUT' && call.url === 'https://demo.supabase.co/auth/v1/user', 'wrong call: ' + call.method + ' ' + call.url);
  assert(JSON.parse(call.body).password === 'newpass1234', 'the new password must be sent');
  assert(env.fields.supabaseAdminPasswordConfirm === '', 'the box must be wiped after saving');
});

check('પાસવર્ડ સેટ: ૮ અક્ષરથી ટૂંકો ન અપાય', async () => {
  const env = makeEnv({ fields: { supabaseAdminPasswordConfirm: 'short12' }, session: { access_token: 'saved-token' } });
  const ok = await env.sandbox.LedgerFeatures.cloud.supabasePasswordSave();
  assert(ok === false && env.requests.length === 0, 'a short password must be refused before the call');
  assert(/8/.test(env.toasts.join(' ')), 'the rule must be stated');
});

/* ── ૫. માર્કઅપ ───────────────────────────────────────────────── */
check('બંને નવાં બટન માર્કઅપમાં છે અને ટેબલ સાથે જોડાયેલાં છે', () => {
  for (const [id, word] of [['supabasePasswordSignInBtn', 'supabasePasswordSignIn()'], ['supabasePasswordSaveBtn', 'supabasePasswordSave()']]) {
    const m = HTML.match(new RegExp('id="' + id + '"[^>]*data-aym-click="([0-9a-f]{8})"'));
    assert(m, id + ' must carry a handler id');
    const entry = TABLE[m[1]];
    assert(entry, id + ' handler id ' + m[1] + ' is not in the table');
    assert(entry.code === word || entry.code === word.replace('()', ''), id + ' is wired to the wrong function: ' + entry.code);
  }
});

check('પાસવર્ડ બોક્સ કદી ભરાય નહીં (updateCloudUI પાસવર્ડ પાછો ન ઠાલવે)', () => {
  const ui = slice('LedgerFeatures.cloud.updateCloudUI = function () {', 'LedgerFeatures.cloud.setupAutoBackup = function () {');
  assert(/set\('supabaseAdminPassword', ''\)/.test(ui), 'the password box must be cleared, not filled');
  assert(!/set\(\s*'supabaseAdminPassword'\s*,\s*cfg\./.test(ui), 'cloud config must not paint a password');
});

check('ઢાંચામાં પાસવર્ડ બોક્સ છે, પરંતુ જૂનો OTP રસ્તો પણ છે', () => {
  assert(/id="supabaseAdminPassword"/.test(HTML), 'the password box must exist');
  assert(/id="supabaseConnectBtn"[^>]*data-aym-click/.test(HTML), 'the OTP door must stay');
  assert(/id="supabaseVerifyOtpBtn"[^>]*data-aym-click/.test(HTML), 'the OTP verify step must stay');
});

/* ── ચલાવો ────────────────────────────────────────────────────── */
(async () => {
  for (const c of checks) {
    try {
      await c.fn();
      passed++;
      console.log('  ✓ ' + c.name);
    } catch (error) {
      failures.push({ name: c.name, message: error.message });
      console.log('  ✗ ' + c.name + '\n      ' + error.message);
    }
  }
  console.log('\n' + (failures.length ? '✗ ' + failures.length + ' of ' + checks.length + ' checks failed'
    : '✓ all ' + checks.length + ' checks passed — એડમિન ઈમેલ + પાસવર્ડ લોગિન'));
  process.exit(failures.length ? 1 : 0);
})();
