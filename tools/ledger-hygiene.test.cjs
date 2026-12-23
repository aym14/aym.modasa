#!/usr/bin/env node
/*
 * tools/ledger-hygiene.test.cjs — ડિલીટ કરેલું ખરેખર "ગયું" કે માત્ર "છુપાયું"?
 *
 * કેમ: એપમાં ડિલીટ કરતાં રેકોર્ડ લેજરમાંથી જાય છે, પણ ત્રણ વસ્તુ પાછળ રહી જાય છે —
 *   ૧. ક્લાઉડમાં પાર્ટીનું લોગિન ખાતું / પોર્ટલ / મેમ્બરશીપ / બેકઅપ નકલ (→ ledger-purge)
 *   ૨. દરેક ડિવાઇસના બ્રાઉઝરમાં "ડિલીટ" ચિહ્ન (→ "માફ" થયેલા સમય સાથે કાઢવાનું બટન)
 *   ૩. ડિલીટ કરેલો ડેટા, જે ૩૦ દિવસ પાછું લાવી શકાય (→ રીસાયકલ બિન)
 * આ ટેસ્ટ શિપ થયેલો કોડ જ (site/index.html માંથી કાપીને) vm માં ચલાવે છે.
 *
 * Run: node tools/ledger-hygiene.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
const CODE = HTML + '\n' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-v113.js'), 'utf8') + '\n' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'ns2026-topnav-js.js'), 'utf8'); /* topnav moved in slice 19 */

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
function slice(startMark, endMark) {
  const i = CODE.indexOf(startMark);
  assert(i >= 0, 'start anchor missing: ' + startMark.slice(0, 70));
  const j = CODE.indexOf(endMark, i);
  assert(j > i, 'end anchor missing after ' + startMark.slice(0, 50));
  return CODE.slice(i, j);
}

const SRC = {
  /* આખો ટોમ્બસ્ટોન બ્લોક: "માફ" થયેલા સમય + aymDeleteScan (રીસાયકલ બિનમાં મોકલે) */
  tomb: between('  (function () {\n    var TOMB_KEY = ', '      try { persistAll = wrapped; } catch (e) {}\n    }\n  })();'),
  recycle: '(function () {\n' + between('    var BIN_KEY = ', '  })();') + '\n',
  actions: between('window.aymPurgeDeletedParties = async function (opts) {',
                    '/* સેટિંગ → ડેટા માં બંને નવા કાર્ડની સ્થિતિ */'),
  merge: slice('  var NS_MERGE_ARRAY_KEYS = [', '  function nsApplyDataLocal(data){'),
  partyDelete: slice('LedgerFeatures.settings.deletePartySettings = function (id) {',
                      'LedgerFeatures.settings.renderSettingsCategories = function () {'),
  push: slice('  async function nsFullPush(force){', '  /* ---------- "ક્લાઉડ સાથે વાત થઈ નથી"')
};

const PRELUDE = `
let entries = [], parties = [], categories = [], users = [], messages = [],
    moduleRecords = [], customModules = [], loanForms = [], guarantorChangeForms = [];
globalThis.__state = function () {
  return { entries, parties, categories, users, messages, moduleRecords, customModules, loanForms, guarantorChangeForms };
};
globalThis.__set = function (next) {
  if (next.entries) entries = next.entries;
  if (next.parties) parties = next.parties;
  if (next.categories) categories = next.categories;
  if (next.users) users = next.users;
  if (next.messages) messages = next.messages;
  if (next.moduleRecords) moduleRecords = next.moduleRecords;
  if (next.customModules) customModules = next.customModules;
  if (next.loanForms) loanForms = next.loanForms;
  if (next.guarantorChangeForms) guarantorChangeForms = next.guarantorChangeForms;
};
`;

function makeEnv(o) {
  const opt = o || {};
  const toasts = [], logs = [], fetches = [], pushes = [];
  const store = new Map(opt.store || []);
  let confirmAnswers = (opt.confirms || []).slice();
  let setItemFailures = opt.setItemFailures || 0;

  const sb = {
    console, JSON, Math, Date, Array, Object, String, Number, Promise, Error, isNaN,
    setTimeout: (fn) => fn(), clearTimeout: () => {},
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => {
        if (setItemFailures > 0) { setItemFailures--; const err = new Error('QuotaExceededError'); err.name = 'QuotaExceededError'; throw err; }
        store.set(k, String(v));
      },
      removeItem: (k) => { store.delete(k); }
    },
    document: { getElementById: () => null, addEventListener() {}, createElement: () => ({ style: {}, appendChild() {}, addEventListener() {} }) },
    showToast: (m) => { toasts.push(String(m)); },
    alert: (m) => { toasts.push('ALERT:' + m); },
    confirm: (q) => { logs.push('confirm:' + String(q)); return confirmAnswers.length ? confirmAnswers.shift() : false; },
    setSyncStatus: (s, m) => { logs.push(s + ':' + m); },
    appendSyncLog: (m, k) => { logs.push(k + ':' + m); },
    isAdmin: () => opt.admin !== false,
    currentSession: opt.admin === false ? { role: 'party' } : { role: 'admin' },
    aymPartyBackupBlocked: () => opt.partyBlocked === true,
    cloudCfg: opt.cloudCfg === undefined ? { provider: 'supabase' } : opt.cloudCfg,
    supabaseLoadSession: () => (opt.session === false ? null : { access_token: 'tok' }),
    supabaseEnsureAdmin: async () => (opt.noOrg ? null : { organizationId: 'org-1', user: { id: 'adm-1' } }),
    supabaseBaseUrl: () => 'https://project.supabase.co',
    supabaseHeaders: () => ({ apikey: 'anon', Authorization: 'Bearer tok', 'Content-Type': 'application/json' }),
    getCloudDataPayload: () => JSON.parse(JSON.stringify(opt.payload || { parties: [], entries: [], users: [], deleted: {} })),
    nsCloudPullReady: () => opt.cloudReady !== false,
    nsFullPush: async () => { pushes.push('push'); return opt.pushResults ? opt.pushResults.shift() : true; },
    nsFetchCloudRecord: async () => ({ record: opt.cloudRecord || { parties: [], entries: [], deleted: {} } }),
    fetch: async (url, init) => {
      fetches.push({ url: String(url), init: init || {} });
      const reply = typeof opt.purgeReply === 'function' ? opt.purgeReply(fetches.length) : (opt.purgeReply || { ok: true, parties_purged: 1, auth_users_deleted: 1, account_rows_deleted: 3, portal_rows_deleted: 1, backup_rows_deleted: 0 });
      return { ok: reply.status ? reply.status < 400 : true, status: reply.status || 200, json: async () => reply };
    },
    persistAll: () => { logs.push('persist'); },
    populatePartyList() {}, refreshAllSelects() {}, refreshEntryViews() {}, renderSettingsParties() {},
    renderSettingsUsers() {}, renderAvailableGuarantorsView() {}, updateLoanFormGuarantorDatalist() {},
    updateGcAvailablePartyDatalist() {}, renderCustomModuleTable() {},
    currentModuleId: null,
    LedgerFeatures: { settings: {} }
  };
  sb.window = sb;
  if (opt.syncSeen !== false) sb.__aymSyncSeen = true;
  vm.createContext(sb);
  vm.runInContext(PRELUDE, sb);
  for (const part of (opt.parts || ['tomb', 'recycle'])) {
    vm.runInContext(SRC[part], sb, { filename: part + '.js' });
  }
  return {
    sb, toasts, logs, fetches, pushes, store,
    state: () => vm.runInContext('__state()', sb),
    set: (next) => vm.runInContext('__set(' + JSON.stringify(next) + ')', sb),
    tomb: () => JSON.parse(JSON.stringify(sb.AYM_TOMB || {}))
  };
}

const DAY = 24 * 60 * 60 * 1000;

/* ------------------------------------------------------------------ *
 * 1. "માફ" થયેલા સમય: ચિહ્ન ફક્ત એ પ્રકારનાં ને એ સમય પહેલાંનાં જ કપાય
 * ------------------------------------------------------------------ */
check('માફ થયેલા સમય પહેલાંનાં ચિહ્ન કપાય, બાકીનાં અને તાજાં ચિહ્ન રહે', () => {
  const now = Date.now(), old = now - 5 * DAY, epoch = now - DAY;
  const env = makeEnv({
    parts: ['tomb'],
    store: [['fm_deleted_v1', JSON.stringify({
      'parties:p1': old, 'parties:p2': now, 'users:u1': old, 'entries:e1': old,
      'categories:c1': old, 'loanForms:l1': old
    })]]
  });
  const dropped = env.sb.aymTombApplyCleared({ parties: epoch, users: epoch, entries: epoch });
  assert(dropped === 3, 'exactly the three old marks of the three kinds go, got ' + dropped);
  const t = env.tomb();
  assert(!t['parties:p1'] && !t['users:u1'] && !t['entries:e1'], 'old marks of the cleared kinds are gone');
  assert(t['parties:p2'] === now, 'a mark newer than the cleared time survives');
  assert(t['categories:c1'] === old && t['loanForms:l1'] === old, 'other kinds are never touched');
  const map = env.sb.aymTombClearedMap();
  assert(map.parties === epoch && map.users === epoch && map.entries === epoch, 'the cleared times are readable for the payload');
  assert(JSON.parse(env.store.get('fm_deleted_cleared_v1')).parties === epoch, 'the cleared time is stored on the device');

  /* A stale device must not be able to bring an erased mark back. */
  env.sb.aymTombMerge({ 'parties:p1': old, 'parties:p3': now });
  const t2 = env.tomb();
  assert(!t2['parties:p1'], 'a cleared mark is never merged back in');
  assert(t2['parties:p3'] === now, 'a newer mark from the cloud is merged');

  /* An older epoch never lowers a newer one. */
  assert(env.sb.aymTombApplyCleared({ parties: old }) === 0, 'an older time changes nothing');
  assert(env.sb.aymTombClearedMap().parties === epoch, 'the newer time stays');
});

check('નવું ચિહ્ન "માફ" થયેલા સમય પછીનું જ બને (ઘડિયાળ પાછળ હોય તો પણ)', () => {
  const env = makeEnv({ parts: ['tomb'] });
  env.set({ parties: [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }] });
  env.sb.aymDeleteScan();
  /* the device clock is an hour behind the cleared time */
  const realNow = Date.now;
  const future = realNow() + 60 * 60 * 1000;
  Date.now = () => future;
  try { env.sb.aymTombApplyCleared({ parties: future }); } finally { Date.now = realNow; }
  env.set({ parties: [{ id: 'p1', name: 'A' }] });
  env.sb.aymDeleteScan();
  const t = env.tomb();
  assert(t['parties:p2'] > future, 'the new mark is stamped after the cleared time, got ' + t['parties:p2'] + ' vs ' + future);
});

/* ------------------------------------------------------------------ *
 * 2. મર્જ: ક્લાઉડ પર "માફ" થયેલું હોય તો જૂનાં ચિહ્ન પાછાં ન આવે
 * ------------------------------------------------------------------ */
function mergeEnv(extra) {
  const env = makeEnv(Object.assign({ parts: ['tomb', 'merge'] }, extra || {}));
  return env;
}

check('મર્જ: ૧૪/૧૨/૯ જૂનાં ચિહ્ન ક્લાઉડની "માફ" નોંધથી કપાય, કેટેગરીનાં રહે', () => {
  const now = Date.now(), old = now - 5 * DAY, epoch = now - DAY;
  const marks = {};
  for (let i = 0; i < 14; i++) marks['parties:old-' + i] = old;
  for (let i = 0; i < 12; i++) marks['users:old-' + i] = old;
  for (let i = 0; i < 9; i++) marks['entries:old-' + i] = old;
  marks['categories:c1'] = old;
  marks['parties:recent'] = now;
  const env = mergeEnv({ store: [['fm_deleted_v1', JSON.stringify(marks)]] });
  const local = { parties: [{ id: 'p-live', name: 'L' }], entries: [], users: [], categories: [], deleted: marks };
  const cloud = { parties: [{ id: 'p-live', name: 'L' }], entries: [], users: [], categories: [], deleted: marks,
                  deletedClearedAt: { parties: epoch, users: epoch, entries: epoch } };
  const merged = vm.runInContext('nsMerge3', env.sb)(local, cloud, local);
  const left = Object.keys(merged.deleted);
  assert(left.length === 2, 'only the category mark and the recent party mark remain, got ' + left.join(','));
  assert(merged.deleted['categories:c1'] === old && merged.deleted['parties:recent'] === now, 'the survivors are the right ones');
  assert(merged.deletedClearedAt.parties === epoch, 'the merged payload carries the cleared time to the cloud');
  assert(!env.tomb()['parties:old-0'], 'this device dropped its own copy too');
  assert(env.tomb()['parties:recent'] === now, 'a recent mark stays on the device');
});

check('મર્જ: cloud timestamp આગળ હોય છતાં નવો local Party email સાચવીને cloudમાં મોકલે', () => {
  const env = mergeEnv();
  const local = { parties: [{ id: 'p-email', name: 'Party', email: 'registered@example.org', updatedAt: '2026-12-01T10:00:00Z' }], deleted: {} };
  const cloud = { parties: [{ id: 'p-email', name: 'Party', email: '', updatedAt: '2026-12-02T10:00:00Z' }], deleted: {} };
  const base = { parties: [{ id: 'p-email', name: 'Party', email: '', updatedAt: '2026-11-30T10:00:00Z' }], deleted: {} };
  const merged = vm.runInContext('nsMerge3', env.sb)(local, cloud, base);
  assert(merged.parties[0].email === 'registered@example.org', 'a later/malformed cloud timestamp must not drop an explicitly entered local email');
  assert(merged.parties[0].updatedAt === cloud.parties[0].updatedAt, 'the email fix must not silently replace unrelated winning Party fields');
});

check('મર્જ: બધા પ્રકારની "માફ" નોંધથી જૂનાં ચિહ્ન કપાય, નવાં રહે', () => {
  const now = Date.now(), old = now - 5 * DAY, epoch = now - DAY;
  const KINDS = ['entries', 'parties', 'categories', 'users', 'messages', 'moduleRecords', 'customModules', 'loanForms', 'guarantorChangeForms'];
  const marks = {}, cleared = {}, empty = {};
  KINDS.forEach((k) => { marks[k + ':old'] = old; marks[k + ':recent'] = now; cleared[k] = epoch; empty[k] = []; });
  const env = mergeEnv({ store: [['fm_deleted_v1', JSON.stringify(marks)]] });
  const local = Object.assign({}, empty, { deleted: marks });
  const cloud = Object.assign({}, empty, { deleted: marks, deletedClearedAt: cleared });
  const merged = vm.runInContext('nsMerge3', env.sb)(local, cloud, local);
  const left = Object.keys(merged.deleted);
  assert(left.length === KINDS.length && left.every((k) => k.endsWith(':recent')), 'only the recent marks remain, got ' + left.join(','));
  assert(KINDS.every((k) => merged.deletedClearedAt[k] === epoch), 'every kind carries the cleared time');
  assert(KINDS.every((k) => !env.tomb()[k + ':old'] && env.tomb()[k + ':recent'] === now), 'and this device dropped its own old marks');
});

check('મર્જ: ચિહ્ન કપાયા પછી રેકોર્ડ પાછો જીવંત થાય, નવું ચિહ્ન રેકોર્ડ કાપે', () => {
  const now = Date.now(), old = now - 5 * DAY, epoch = now - DAY;
  const env = mergeEnv();
  const local = { parties: [{ id: 'p1', name: 'A', updatedAt: new Date(old).toISOString() }], deleted: { 'parties:p1': old } };
  const cloud = { parties: [], deleted: { 'parties:p1': old, 'parties:p2': now }, deletedClearedAt: { parties: epoch } };
  const merged = vm.runInContext('nsMerge3', env.sb)(local, cloud, { parties: [], deleted: {} });
  assert(merged.parties.length === 1 && merged.parties[0].id === 'p1', 'a record whose mark was cleared is no longer suppressed');
  assert(merged.deleted['parties:p2'] === now && !merged.deleted['parties:p1'], 'only the new mark is kept');
  /* the same device now holds p2 locally, but its mark is newer than the record */
  const merged2 = vm.runInContext('nsMerge3', env.sb)(
    { parties: [{ id: 'p2', name: 'B', updatedAt: new Date(old).toISOString() }], deleted: { 'parties:p2': now } },
    { parties: [], deleted: { 'parties:p2': now } },
    { parties: [], deleted: { 'parties:p2': now } });
  assert(merged2.parties.length === 0, 'a live mark still deletes the record on every side');
});

/* ------------------------------------------------------------------ *
 * 3. રીસાયકલ બિન
 * ------------------------------------------------------------------ */
check('પાર્ટી ડિલીટ કરતાં બધું બિનમાં જાય ને 「પાછું લાવો」થી પાછું આવે', () => {
  const env = makeEnv({ parts: ['tomb', 'recycle'] });
  env.set({
    parties: [{ id: 'p1', name: 'ABBAS', mobile: '9016674770' }, { id: 'p2', name: 'OTHER' }],
    entries: [{ id: 'e1', partyId: 'p1', amount: 100 }, { id: 'e2', partyId: 'p2', amount: 50 }],
    users: [{ id: 'u1', partyId: 'p1', role: 'party' }, { id: 'u2', role: 'admin' }],
    messages: [{ id: 'm1', partyId: 'p1', text: 'hi' }]
  });
  env.sb.aymDeleteScan();                       /* baseline */
  env.set({
    parties: [{ id: 'p2', name: 'OTHER' }],
    entries: [{ id: 'e2', partyId: 'p2', amount: 50 }],
    users: [{ id: 'u2', role: 'admin' }],
    messages: []
  });
  env.sb.aymDeleteScan();                       /* the delete */
  const rows = env.sb.aymRecycleList();
  assert(rows.length === 1, 'one batch for one delete, got ' + rows.length);
  assert(rows[0].total === 4, 'party + entry + login + message, got ' + rows[0].total);
  assert(/ABBAS/.test(rows[0].names.join(',')), 'the batch names the party');
  assert(rows[0].fromCloud === false && rows[0].daysLeft === 30, 'labelled as a local delete, 30 days left');
  const t = env.tomb();
  assert(t['parties:p1'] && t['entries:e1'] && t['users:u1'] && t['messages:m1'], 'delete marks exist for every removed record');

  const n = env.sb.aymRecycleRestore(rows[0].id);
  assert(n === 4, 'four records restored, got ' + n);
  const st = env.state();
  assert(st.parties.length === 2 && st.entries.length === 2 && st.users.length === 2 && st.messages.length === 1, 'everything is back');
  const back = st.parties.find((p) => p.id === 'p1');
  assert(back && back.name === 'ABBAS' && Date.parse(back.updatedAt) > 0, 'the restored party is the same record, freshly stamped');
  const t2 = env.tomb();
  assert(!t2['parties:p1'] && !t2['entries:e1'], 'the delete marks of restored records are gone');
  assert(env.sb.aymRecycleList().length === 0, 'the batch leaves the bin');
  assert(env.logs.includes('persist'), 'the restore is persisted (and therefore synced)');
  assert(env.sb.aymRecycleRestore('nope') === -1, 'an unknown batch restores nothing');
});

check('બિન: ૩૦ દિવસ પછી બેચ કપાય, બિન ખાલી કરી શકાય, પાર્ટી ડિવાઇસ પર કંઈ ભેગું ન થાય', () => {
  const now = Date.now();
  const batch = (id, at) => ({ id, deletedAt: at, fromCloud: false, items: [{ kind: 'parties', record: { id: id + '-p', name: id } }] });
  const env = makeEnv({
    parts: ['recycle'],
    store: [['fm_recycle_v1', JSON.stringify([batch('old', now - 31 * DAY), batch('fresh', now - 2 * DAY)])]]
  });
  const rows = env.sb.aymRecycleList();
  assert(rows.length === 1 && rows[0].id === 'fresh', 'only the batch inside 30 days is listed');
  assert(rows[0].daysLeft === 28, 'days left is computed, got ' + rows[0].daysLeft);
  assert(env.sb.aymRecycleEmpty() === true && env.sb.aymRecycleList().length === 0, 'emptying the bin removes everything');

  const party = makeEnv({ parts: ['tomb', 'recycle'], admin: false });
  party.set({ parties: [{ id: 'p1' }, { id: 'p2' }] });
  party.sb.aymDeleteScan();
  party.set({ parties: [{ id: 'p1' }] });
  party.sb.aymDeleteScan();
  assert(party.sb.aymRecycleList().length === 0, 'a party device keeps no recycle bin');
  assert(party.sb.aymRecycleRestore('x') === -1, 'and cannot restore');
});

check('બિન: ક્લાઉડ સિંક પછી દૂર થયેલું પણ ભેગું થાય; સ્ટોરેજ ભરાય તો જૂનાં બેચ કપાય', () => {
  const env = makeEnv({ parts: ['tomb', 'recycle'] });
  env.set({ entries: [{ id: 'e1' }, { id: 'e2' }] });
  env.sb.aymDeleteScan();
  env.sb.__aymCloudApply = true;
  env.set({ entries: [{ id: 'e1' }] });
  env.sb.aymDeleteScan();
  env.sb.__aymCloudApply = false;
  const rows = env.sb.aymRecycleList();
  assert(rows.length === 1 && rows[0].fromCloud === true, 'a removal caused by a cloud apply is labelled as such');

  /* the same record deleted twice keeps one copy */
  env.sb.aymRecycleRestore(rows[0].id);
  env.set({ entries: [] });
  env.sb.aymDeleteScan();
  assert(env.sb.aymRecycleList().length === 1, 'no duplicate batch for the same record');

  const full = makeEnv({ parts: ['recycle'], setItemFailures: 1 });
  full.sb.aymRecycleAdd([{ kind: 'parties', record: { id: 'p9', name: 'X' } }], false);
  assert(full.sb.aymRecycleError === 'storage_full', 'a full store is reported');
  assert(full.sb.aymRecycleList().length === 0, 'and nothing is kept that would not fit');
});

/* ------------------------------------------------------------------ *
 * 4. પાર્ટી ડિલીટ: સંદેશ પણ સાથે જાય
 * ------------------------------------------------------------------ */
check('પાર્ટી ડિલીટ કરતાં એના સંદેશ પણ કપાય (બીજાના નહીં)', () => {
  const env = makeEnv({ parts: ['partyDelete'], confirms: [true] });
  env.set({
    parties: [{ id: 'p1', name: 'ABBAS' }, { id: 'p2', name: 'OTHER' }],
    entries: [{ id: 'e1', partyId: 'p1' }],
    users: [{ id: 'u1', partyId: 'p1', role: 'party' }],
    messages: [{ id: 'm1', partyId: 'p1', text: 'a' }, { id: 'm2', partyId: 'p1', text: 'b' }, { id: 'm3', partyId: 'p2', text: 'c' }]
  });
  env.sb.LedgerFeatures.settings.deletePartySettings('p1');
  const st = env.state();
  assert(st.messages.length === 1 && st.messages[0].id === 'm3', 'only the other party keeps its messages');
  assert(st.parties.length === 1 && st.entries.length === 0 && st.users.length === 0, 'the party and its records are gone');
  assert(/2 સંદેશ/.test(env.logs.find((l) => l.startsWith('confirm:')) || ''), 'the confirmation says how many messages go');

  const refused = makeEnv({ parts: ['partyDelete'], confirms: [false] });
  refused.set({ parties: [{ id: 'p1', name: 'A' }], messages: [{ id: 'm1', partyId: 'p1' }] });
  refused.sb.LedgerFeatures.settings.deletePartySettings('p1');
  assert(refused.state().messages.length === 1, 'declining the confirmation deletes nothing');
});

/* ------------------------------------------------------------------ *
 * 5. ledger-purge: ક્યારે બોલાય, કોણ બોલાવી શકે
 * ------------------------------------------------------------------ */
const stalePayload = {
  parties: [{ id: 'p-live' }],
  entries: [], users: [],
  deleted: { 'parties:old-1': 1796148755762, 'parties:old-2': 1796148755762, 'entries:e1': 1796148755762 }
};

check('સિંક પછી આપમેળે: ફક્ત એડમિન, ફક્ત ડિલીટ થયેલી પાર્ટી માટે, એક જ વાર', async () => {
  const env = makeEnv({ parts: ['actions'], payload: stalePayload });
  const ok = await env.sb.aymPurgeDeletedParties({ silent: true, merged: stalePayload });
  assert(ok === true && env.fetches.length === 1, 'one call to the function, got ' + env.fetches.length);
  const call = env.fetches[0];
  assert(/\/functions\/v1\/ledger-purge$/.test(call.url), 'the purge function is called: ' + call.url);
  assert(call.init.method === 'POST' && /Bearer tok/.test(call.init.headers.Authorization), 'POST with the admin session');
  const body = JSON.parse(call.init.body);
  assert(body.organization_id === 'org-1' && body.confirm === undefined, 'no party id and no forced confirmation are sent');
  assert(env.toasts.length === 0, 'a background purge stays quiet');
  assert(env.logs.some((l) => /સાફ/.test(l)), 'it is written to the sync log');

  await env.sb.aymPurgeDeletedParties({ silent: true, merged: stalePayload });
  assert(env.fetches.length === 1, 'the same marks do not call it again on the next sync');
});

check('સિંક પછી: નવું ચિહ્ન હોય તો ફરી બોલાય; નેટવર્ક ભૂલ પછી ફરી પ્રયાસ; needs_confirm પર શાંત', async () => {
  const env = makeEnv({ parts: ['actions'], payload: stalePayload });
  await env.sb.aymPurgeDeletedParties({ silent: true, merged: stalePayload });
  const more = JSON.parse(JSON.stringify(stalePayload));
  more.deleted['parties:old-3'] = 1796148755763;
  await env.sb.aymPurgeDeletedParties({ silent: true, merged: more });
  assert(env.fetches.length === 2, 'a new deleted party triggers a new call');

  const offline = makeEnv({
    parts: ['actions'], payload: stalePayload,
    purgeReply: () => { throw new Error('network down'); }
  });
  assert(await offline.sb.aymPurgeDeletedParties({ silent: true, merged: stalePayload }) === false, 'a network error is not fatal');
  offline.sb.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, parties_purged: 2 }) });
  assert(await offline.sb.aymPurgeDeletedParties({ silent: true, merged: stalePayload }) === true, 'and the next sync retries');

  const big = makeEnv({ parts: ['actions'], payload: stalePayload, purgeReply: { ok: false, needs_confirm: true, parties: 51, status: 409 } });
  assert(await big.sb.aymPurgeDeletedParties({ silent: true, merged: stalePayload }) === false, 'a large backlog is left for the button');
  assert(big.toasts.length === 0 && big.fetches.length === 1, 'silently, and not retried every minute');

  const clean = makeEnv({ parts: ['actions'], payload: { parties: [{ id: 'p-live' }], deleted: { 'parties:p-live': 1, 'entries:e1': 1 } } });
  assert(await clean.sb.aymPurgeDeletedParties({ silent: true, merged: clean.sb.getCloudDataPayload() }) === false, 'a mark for a party the ledger still carries purges nothing');
  assert(clean.fetches.length === 0, 'and calls nothing');
});

check('બટન: ખાતરી પછી confirm:true; એડમિન સિવાય કોઈ નહીં; Supabase સિવાય નહીં', async () => {
  const env = makeEnv({ parts: ['actions'], payload: stalePayload, confirms: [true] });
  assert(await env.sb.aymPurgeDeletedParties() === true, 'the button purges after one confirmation');
  assert(JSON.parse(env.fetches[0].init.body).confirm === true, 'the button sends confirm:true');
  assert(env.toasts.some((t) => /સફાઈ પૂર્ણ/.test(t)), 'and reports what was removed');

  const declined = makeEnv({ parts: ['actions'], payload: stalePayload, confirms: [false] });
  assert(await declined.sb.aymPurgeDeletedParties() === false && declined.fetches.length === 0, 'declining calls nothing');

  const party = makeEnv({ parts: ['actions'], payload: stalePayload, admin: false });
  await party.sb.aymPurgeDeletedParties();
  assert(party.fetches.length === 0 && party.toasts.some((t) => /🔒/.test(t)), 'a party device is refused');

  const blocked = makeEnv({ parts: ['actions'], payload: stalePayload, partyBlocked: true });
  await blocked.sb.aymPurgeDeletedParties();
  assert(blocked.fetches.length === 0, 'a party-locked device is refused');

  const other = makeEnv({ parts: ['actions'], payload: stalePayload, cloudCfg: { provider: 'jsonbin' } });
  await other.sb.aymPurgeDeletedParties();
  assert(other.fetches.length === 0 && other.toasts.some((t) => /Supabase/.test(t)), 'only Supabase has the function');

  const signedOut = makeEnv({ parts: ['actions'], payload: stalePayload, session: false });
  await signedOut.sb.aymPurgeDeletedParties();
  assert(signedOut.fetches.length === 0, 'no session, no purge');

  const none = makeEnv({ parts: ['actions'], payload: { parties: [], deleted: {} }, confirms: [true] });
  await none.sb.aymPurgeDeletedParties();
  assert(none.fetches.length === 0 && none.toasts.some((t) => /બાકી નથી/.test(t)), 'nothing deleted, nothing to purge');
});

check('સિંક એન્જિન: પુશ સફળ થયા પછી જ પર્જ બોલાવે', () => {
  const at = SRC.push.indexOf('nsSyncBusy = false;');
  const call = SRC.push.indexOf('window.aymPurgeDeletedParties({ silent: true, merged: merged })');
  assert(at > 0 && call > at, 'the purge call must come after the sync lock is released');
  assert(/if \(ok && \(cloudCfg\.provider \|\| 'jsonbin'\) === 'supabase'/.test(SRC.push), 'only after a verified Supabase push');
});

/* ------------------------------------------------------------------ *
 * 6. જૂનાં ચિહ્ન કાઢવાનું બટન
 * ------------------------------------------------------------------ */
const oldMarks = () => {
  const now = Date.now(), old = now - 5 * DAY, marks = {};
  for (let i = 0; i < 14; i++) marks['parties:old-' + i] = old;
  for (let i = 0; i < 12; i++) marks['users:old-' + i] = old;
  for (let i = 0; i < 9; i++) marks['entries:old-' + i] = old;
  marks['categories:c1'] = old;
  return marks;
};

check('જૂનાં ચિહ્ન કાઢો: બે ખાતરી, બે પુશ, બધા પ્રકારનાં જૂનાં ચિહ્ન કપાય', async () => {
  const marks = oldMarks();
  const env = makeEnv({
    parts: ['tomb', 'actions'],
    store: [['fm_deleted_v1', JSON.stringify(marks)]],
    confirms: [true, true],
    cloudRecord: { parties: [], entries: [], deleted: {} }
  });
  assert(await env.sb.aymClearDeleteMarks() === true, 'the action succeeds');
  assert(env.pushes.length === 2, 'sync first, then the note, then sync again — got ' + env.pushes.length);
  assert(Object.keys(env.tomb()).length === 0, 'no mark is left on the device, got ' + Object.keys(env.tomb()).join(','));
  const map = env.sb.aymTombClearedMap();
  const KINDS = env.sb.AYM_CLEAR_MARK_KINDS;
  assert(KINDS.length === 9, 'every kind the app keeps is covered, got ' + KINDS.join(','));
  assert(KINDS.every((k) => map[k] > 0 && map[k] === map.parties), 'every kind carries the same cleared time');
  assert(env.toasts.some((t) => /કઢાયાં/.test(t)), 'the result is reported');
  const asked = env.logs.filter((l) => l.startsWith('confirm:'));
  assert(asked.length === 2 && /પાર્ટી 14/.test(asked[0]) && /લોગિન 12/.test(asked[0]) && /એન્ટ્રી 9/.test(asked[0]) && /કેટેગરી 1/.test(asked[0]), 'the first confirmation shows 14 / 12 / 9 and the category');
  assert(/બધા એડમિન ડિવાઇસ/.test(asked[1]), 'the second one asks whether every admin device has synced');
});

check('જૂનાં ચિહ્ન કાઢો: ખાતરી નકારે કે સિંક નિષ્ફળ થાય તો કંઈ કપાય નહીં', async () => {
  const marks = oldMarks();
  const no = makeEnv({ parts: ['tomb', 'actions'], store: [['fm_deleted_v1', JSON.stringify(marks)]], confirms: [true, false] });
  assert(await no.sb.aymClearDeleteMarks() === false && no.pushes.length === 0, 'the second confirmation stops it before any push');
  assert(Object.keys(no.tomb()).length === Object.keys(marks).length, 'no mark is touched');

  const fail = makeEnv({ parts: ['tomb', 'actions'], store: [['fm_deleted_v1', JSON.stringify(marks)]], confirms: [true, true], pushResults: [false] });
  assert(await fail.sb.aymClearDeleteMarks() === false && fail.pushes.length === 1, 'a failed first sync stops it');
  assert(Object.keys(fail.tomb()).length === Object.keys(marks).length, 'and leaves every mark in place');

  const second = makeEnv({ parts: ['tomb', 'actions'], store: [['fm_deleted_v1', JSON.stringify(marks)]], confirms: [true, true], pushResults: [true, false] });
  assert(await second.sb.aymClearDeleteMarks() === false, 'a failed second sync is reported');
  assert(Object.keys(second.tomb()).length === 0, 'the local marks are gone but the cloud was not told');

  const party = makeEnv({ parts: ['tomb', 'actions'], store: [['fm_deleted_v1', JSON.stringify(marks)]], admin: false, confirms: [true, true] });
  await party.sb.aymClearDeleteMarks();
  assert(party.pushes.length === 0 && party.toasts.some((t) => /🔒/.test(t)), 'a party device cannot clear marks');
});

check('જૂનાં ચિહ્ન કાઢો: ૨૪ કલાકથી નવાં ચિહ્ન બાકી રહે, કંઈ ન હોય તો કંઈ ન થાય', async () => {
  const now = Date.now();
  const recent = { 'parties:p1': now, 'users:u1': now, 'categories:c1': now, 'messages:m1': now };
  const env = makeEnv({ parts: ['tomb', 'actions'], store: [['fm_deleted_v1', JSON.stringify(recent)]], confirms: [true, true] });
  assert(await env.sb.aymClearDeleteMarks() === false && env.pushes.length === 0, 'nothing old enough to clear');
  assert(env.toasts.some((t) => /તાજાં 4 ચિહ્ન/.test(t)), 'and the reason is explained');

  const mixed = makeEnv({ parts: ['tomb', 'actions'], store: [['fm_deleted_v1', JSON.stringify(recent)]], confirms: [true, true] });
  mixed.sb.AYM_TOMB['parties:p0'] = now - 5 * DAY;
  mixed.sb.AYM_TOMB['messages:m0'] = now - 5 * DAY;
  assert(await mixed.sb.aymClearDeleteMarks() === true, 'one old mark is enough to run');
  const left = mixed.tomb();
  assert(left['parties:p1'] === now && left['users:u1'] === now && left['categories:c1'] === now && left['messages:m1'] === now, 'recent marks stay, whatever their kind');
  assert(!left['parties:p0'] && !left['messages:m0'], 'the old ones go — whichever kind they are');
  assert(/તાજાં ચિહ્ન/.test(mixed.logs.find((l) => l.startsWith('confirm:')) || ''), 'the confirmation warns that recent marks stay');

  const empty = makeEnv({ parts: ['tomb', 'actions'], store: [['fm_deleted_v1', '{}']], confirms: [true, true] });
  assert(await empty.sb.aymClearDeleteMarks() === false && empty.toasts.some((t) => /કોઈ ડિલીટ ચિહ્ન નથી/.test(t)), 'an empty device is told so');
});

/* ------------------------------------------------------------------ *
 * 7. બટન મૃત નથી: markup ના આઈડી ટેબલમાં છે ને એ જ ક્રિયા બોલાવે છે
 * ------------------------------------------------------------------ */
check('સેટિંગ → ડેટા માં ત્રણેય બટન જોડાયેલા છે', () => {
  const handlers = require('./html-handlers.cjs').handlersTable(HTML + '\n' + fs.readFileSync('site/modules/delegated-events-i18n.js', 'utf8'));
  const want = {
    '3347f865': 'aymClearDeleteMarks()',
    'bade3fb5': 'aymPurgeDeletedParties()',
    'cb8ccd0b': 'aymRecycleEmpty()'
  };
  for (const id of Object.keys(want)) {
    assert(handlers[id] && handlers[id].code === want[id], 'handler ' + id + ' must call ' + want[id]);
    assert(HTML.includes('data-aym-click="' + id + '"'), 'the button for ' + id + ' is in the markup');
  }
  for (const id of ['aymDataToolsCard', 'aymDataToolsStatus', 'aymRecycleCard', 'aymRecycleList', 'aymRecycleStatus']) {
    assert(HTML.includes('id="' + id + '"'), 'the card needs #' + id);
  }
  assert(/window\.aymDataToolsRefresh\)\s*window\.aymDataToolsRefresh\(\)/.test(HTML), 'the Data tab refreshes the new cards');
});

/* ------------------------------------------------------------------ */
(async () => {
  for (const c of checks) {
    try { await c.fn(); passed++; console.log('  ✓ ' + c.name); }
    catch (e) { failures.push(c.name); console.log('  ✗ ' + c.name + '\n      ' + e.message); }
  }
  if (failures.length) { console.log('\n✗ ' + failures.length + ' failed, ' + passed + ' passed'); process.exitCode = 1; }
  else console.log('\n✓ ledger hygiene: purge, cleared marks, recycle bin, party messages — ' + passed + ' checks');
})();
