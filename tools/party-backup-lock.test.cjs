#!/usr/bin/env node
/*
 * tools/party-backup-lock.test.cjs — "પાર્ટીમાંથી બેકઅપ અને રીસ્ટોર કાઢી નાખો"
 *
 * Party ડિવાઇસ પોતાના હિસાબની સંપૂર્ણ નકલ (બેકઅપ JSON) ડાઉનલોડ કરે, અને એ જ ફાઇલ
 * ઉપરથી રીસ્ટોર ચાલે — તો સૌની હિસાબ-નકલ બદલાઈ જવાનો ભય છે. એટલે બેકઅપ + રીસ્ટોર
 * હવે Party માટે બંધ છે: ટાઇલ/મેનુ-ઓળખ/સેટિંગ્સની કતાર છુપાઈ છે, અને દરેક કામની
 * જગ્યા (cloudBackup, cloudRestore, બેકઅપ-વિગત મોડલ, 7-દિવસની યાદ, મેમરી-ભરી ગઈ
 * પટ્ટી) ઉપર gate બેઠો છે — કોઈ નવો રસ્તો ઉમેરાય તોય નકલ બનશે નહીં.
 *
 * The test runs the SHIPPED functions (sliced verbatim out of site/index.html) in a vm,
 * against stubs only at the boundary (document, localStorage, Blob, showToast):
 *
 *   1. aymPartyBackupBlocked(): party = yes, admin = no, read-only cloud device = yes
 *   2. cloudBackup() as Party downloads nothing and never builds the payload
 *   3. cloudBackup() as Admin still writes the dated JSON file
 *   4. cloudRestore() as Party never even opens the file picker
 *   5. the backup-details modal is closed to Party, file-inspection path included
 *   6. no 7-day backup bar and no backup button in the storage-full banner for Party
 *   7. the affordances are gone from the UI (Party home grid / વધુ menu / Settings row)
 *   8. the lock copy is in both dictionaries, so the refusal is not Gujarati-only
 *
 * Run: node tools/party-backup-lock.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
const pageCss = HTML + '\n' + fs.readdirSync(path.join(__dirname, '..', 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(path.join(__dirname, '..', 'site', 'modules', f), 'utf8')).join('\n');
const CSSRC = fs.readdirSync(path.join(ROOT, 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(path.join(ROOT, 'site', 'modules', f), 'utf8')).join('\n');
const APP_CODE = HTML + '\n' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-v113.js'), 'utf8');
const handlers = require('./html-handlers.cjs');
const table = handlers.handlersTable(HTML + '\n' + fs.readFileSync('site/modules/delegated-events-i18n.js', 'utf8'));

const LOCK = '\uD83D\uDD12 બેકઅપ અને બેકઅપમાંથી રીસ્ટોર ફક્ત એડમિન કરી શકે છે — પાર્ટી ડિવાઇસમાં એ બંધ છે.';
const PARTY_NOTE = 'પાર્ટી ડિવાઇસ માટે બેકઅપ લેવું અને બેકઅપમાંથી રીસ્ટોર કરવું બંધ છે — એ ફક્ત એડમિન કરી શકે.';

let passed = 0;
const failures = [];
const checks = [];
function check(name, fn) { checks.push({ name, fn }); }
function assert(condition, message) { if (!condition) throw new Error(message); }

/* ------------------------------------------------------------------ *\n * Slicing the shipped code out of the page                        *
 * ------------------------------------------------------------------ */

function between(startMark, endMark) {
  /* ns2026-topnav block moved into modules/ns2026-topnav-js.js (slice 19). */
  const PAGE = HTML + '\n' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'ns2026-topnav-js.js'), 'utf8') + '\n' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-bugfix-pack.js'), 'utf8');
  const i = PAGE.indexOf(startMark);
  assert(i >= 0, 'start anchor missing from site/index.html: ' + startMark.slice(0, 60));
  const j = PAGE.indexOf(endMark, i);
  assert(j > i, 'end anchor missing after ' + startMark.slice(0, 40) + ': ' + endMark);
  return PAGE.slice(i, j + endMark.length);
}
function before(startMark, endMark) {
  const i = HTML.indexOf(startMark);
  assert(i >= 0, 'start anchor missing from site/index.html: ' + startMark.slice(0, 60));
  const j = HTML.indexOf(endMark, i);
  assert(j > i, 'end anchor missing after ' + startMark.slice(0, 40) + ': ' + endMark);
  return HTML.slice(i, j);
}
function upToClose(startMark) { return between(startMark, '\n};'); }

const SRC = {
  guards: before('window.aymPartyBackupBlocked = function () {', 'LedgerFeatures.cloud.cloudBackup = async function () {'),
  backup: before('LedgerFeatures.cloud.cloudBackup = async function () {', 'window.aymUpdateSimpleBackupStatus = function () {'),
  restore: upToClose('LedgerFeatures.cloud.cloudRestore = function () {'),
  modal: upToClose('window.aymOpenBackupDetailsModal = async function ('),
  remind: upToClose('window.aymBackupRemind = function () {'),
  warn: upToClose('window.aymStorageWarn = function (key) {')
};

function makeEnv(o) {
  const opt = o || {};
  const toasts = [], downloads = [], built = [], nodes = [];
  let buildCalls = 0;

  function el(tag) {
    const node = {
      tagName: String(tag).toUpperCase(), id: '', style: {}, attrs: {}, children: [], hidden: false,
      type: '', accept: '', onchange: null, innerHTML: '', textContent: '', href: '', download: '', files: null,
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; },
      appendChild(c) { this.children.push(c); return c; },
      remove() { this.removed = true; },
      addEventListener() {},
      querySelectorAll(sel) {
        if (sel !== 'button') return [];
        if (!this._btns) this._btns = [el('button'), el('button')];
        return this._btns;
      },
      click() {
        built.push(this.tagName + (this.id ? '#' + this.id : ''));
        if (this.tagName === 'A') downloads.push(this.download);
      }
    };
    nodes.push(node);
    return node;
  }

  const doc = {
    nodeType: 9, readyState: 'complete',
    getElementById() { return null; },
    createElement(tag) { return el(tag); },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    addEventListener() {},
    body: { appendChild(c) { built.push('BODY:' + (c && c.id ? c.id : c && c.tagName)); return c; }, remove() {} }
  };

  const store = new Map(opt.store || []);
  const sb = {
    document: doc, console, JSON, Math, Date, Array, Object, String, Number, Boolean, Promise, RegExp, Error,
    isNaN, parseInt, parseFloat, encodeURIComponent, decodeURIComponent,
    Blob: function Blob(parts) { this.parts = parts; },
    URL: { createObjectURL() { return 'blob:stub'; }, revokeObjectURL() {} },
    FileReader: function FileReader() { this.readAsText = function () {}; },
    localStorage: {
      getItem(k) { return store.has(k) ? store.get(k) : null; },
      setItem(k, v) { store.set(k, String(v)); },
      removeItem(k) { store.delete(k); }
    },
    setTimeout() { return 0; }, clearTimeout() {}, setInterval() { return 0; }, clearInterval() {},
    getComputedStyle() { return { display: 'none' }; },
    confirm() { return false; }, alert() {},
    showToast(msg) { toasts.push(String(msg)); },
    todayStr() { return '20261128'; },
    currentSession: opt.session === undefined ? null : opt.session,
    isAdmin() { return !!(sb.currentSession && sb.currentSession.role === 'admin'); },
    aymSummarizeBackupPayload(payload) { return payload && payload._backupSummary; },
    LedgerFeatures: { cloud: {} }
  };
  sb.window = sb; sb.globalThis = sb; sb.self = sb;
  sb.aymBuildLatestBackupObject = async function () {
    buildCalls++;
    return {
      backupRole: (sb.currentSession && sb.currentSession.role) || 'admin',
      _backupSummary: { partyOwnerName: 'રામભાઈ', entryCount: 7, partyCount: 1, netBalance: 1234, latestEntries: [] }
    };
  };
  vm.createContext(sb);
  vm.runInContext('(function () {\n' + Object.keys(SRC).map((k) => SRC[k]).join('\n') + '\n})();', sb,
    { filename: 'party-backup-lock.js' });
  return {
    sb, toasts, downloads, built, nodes,
    get buildCalls() { return buildCalls; },
    LF: () => sb.LedgerFeatures.cloud
  };
}

const party = { role: 'party', name: 'રામભાઈ' };
const admin = { role: 'admin', name: 'શામભાઈ' };
const WITH_DATA = { store: [['fm_entries_v20', JSON.stringify([{ id: 1 }, { id: 2 }])] ] };

/* ------------------------------------------------------------------ *
 * 1 — the flag itself                                                 *
 * ------------------------------------------------------------------ */
check('aymPartyBackupBlocked(): Party yes, Admin no, read-only cloud device yes', () => {
  const e = makeEnv({ session: party });
  assert(e.sb.aymPartyBackupBlocked() === true, 'a Party session must be blocked');
  const a = makeEnv({ session: admin });
  assert(a.sb.aymPartyBackupBlocked() === false, 'an Admin session must never be blocked');
  const p = makeEnv({ session: party });
  p.sb.aymPartyReadOnlyCloud = true;
  assert(p.sb.aymPartyBackupBlocked() === true, 'the read-only Party cloud device must be blocked');
  const noSession = makeEnv({ session: null });
  assert(noSession.sb.aymPartyBackupBlocked() === false, 'nobody signed in is not a Party session');
  assert(LOCK.length > 40 && noSession.sb.aymPartyBackupLockMessage() === LOCK, 'the lock copy is what the gate says');
});

/* ------------------------------------------------------------------ *
 * 2 — the work: no backup file for Party                              *
 * ------------------------------------------------------------------ */
check('cloudBackup() as Party builds no payload and downloads no file', async () => {
  const e = makeEnv({ session: party });
  const out = await e.LF().cloudBackup();
  assert(e.buildCalls === 0, 'the payload builder must not run for Party (' + e.buildCalls + ' calls)');
  assert(e.downloads.length === 0, 'Party must not get a download: ' + e.downloads.join(', '));
  assert(e.toasts.length === 1 && e.toasts[0] === LOCK, 'Party is told why, once: ' + JSON.stringify(e.toasts));
  assert(out === undefined, 'cloudBackup() should return nothing for Party');
});

/* ------------------------------------------------------------------ *
 * 3 — Admin keeps the whole flow                                      *
 * ------------------------------------------------------------------ */
check('cloudBackup() as Admin still downloads the dated JSON', async () => {
  const e = makeEnv({ session: admin });
  await e.LF().cloudBackup();
  assert(e.buildCalls === 1, 'Admin must still build the latest backup object');
  assert(e.downloads.length === 1, 'Admin must still get exactly one file');
  assert(/^backup_20261128_\d+\.json$/.test(e.downloads[0]), 'file name should stay dated: ' + e.downloads[0]);
  assert(e.toasts.join('|').indexOf('ડાઉનલોડ થયો') >= 0, 'Admin sees the success toast: ' + JSON.stringify(e.toasts));
  assert(e.toasts.indexOf(LOCK) < 0, 'Admin must never hear the Party refusal');
});

/* ------------------------------------------------------------------ *
 * 4 — restore                                                          *
 * ------------------------------------------------------------------ */
check('cloudRestore() as Party never opens the file picker; Admin does', () => {
  const e = makeEnv({ session: party });
  e.LF().cloudRestore();
  assert(e.built.length === 0, 'no file input may be created for Party: ' + e.built.join(', '));
  assert(e.toasts.length === 1 && e.toasts[0] === LOCK, 'Party is told why restore is off: ' + JSON.stringify(e.toasts));
  const a = makeEnv({ session: admin });
  a.LF().cloudRestore();
  assert(a.built.indexOf('INPUT') >= 0, 'Admin still gets the .json picker: ' + a.built.join(', '));
  assert(a.toasts.indexOf(LOCK) < 0, 'Admin restore must not be refused');
});

/* ------------------------------------------------------------------ *
 * 5 — the details / download modal, including the picked-file path     *
 * ------------------------------------------------------------------ */
check('the backup-details modal is closed to Party, file inspection included', async () => {
  const e = makeEnv({ session: party });
  await e.sb.aymOpenBackupDetailsModal();
  assert(e.toasts.length === 1 && e.toasts[0] === LOCK, 'Party opening the modal gets the refusal: ' + JSON.stringify(e.toasts));
  assert(e.built.length === 0, 'no modal DOM for Party: ' + e.built.join(', '));
  /* "આ ફાઇલ તપાસો" — પાર્ટી ડિવાઇસે પોતાની જ નકલ ઉઘાડી હોય તોય એ જ gate લાગે */
  const picked = makeEnv({ session: party });
  await picked.sb.aymOpenBackupDetailsModal({ backupRole: 'party', entries: [{ id: 1 }] }, 'party_backup_રામ_20261128_1010.json');
  assert(picked.toasts.length === 1 && picked.toasts[0] === LOCK, 'the inspection route is closed too: ' + JSON.stringify(picked.toasts));
  assert(picked.built.length === 0, 'no modal DOM for the inspected file either');
  const guardLine = SRC.modal.indexOf('window.aymPartyBackupBlocked()');
  assert(guardLine > 0 && guardLine < SRC.modal.indexOf("getElementById(modalId)"),
    'the gate must come before the modal is built');
  assert(SRC.modal.includes("wrap.className = 'aym-backup-details-overlay';") && !SRC.modal.includes('wrap.style.cssText'),
    'the backup-details modal overlay layout must come from its stylesheet class');
  const shellStart = SRC.modal.indexOf('wrap.innerHTML =');
  const shellEnd = SRC.modal.indexOf('wrap.addEventListener', shellStart);
  const shellSource = SRC.modal.slice(shellStart, shellEnd);
  assert(shellStart >= 0 && shellEnd > shellStart && !/style=/.test(shellSource),
    'backup details modal shell must use CSS classes, not inline styles');
  for (const className of ['aym-backup-details-dialog', 'aym-backup-details-header', 'aym-backup-details-title', 'aym-backup-details-close', 'aym-backup-details-actions', 'aym-backup-details-button--primary']) {
    assert(pageCss.includes('.' + className), 'stylesheet class missing for backup details shell: ' + className);
  }
  const summaryStart = SRC.modal.indexOf('function renderSummary(payload)');
  const summaryEnd = SRC.modal.indexOf('var inspectBtn', summaryStart);
  const summarySource = SRC.modal.slice(summaryStart, summaryEnd);
  assert(summaryStart >= 0 && summaryEnd > summaryStart && !/style=/.test(summarySource),
    'backup details summary must use CSS classes, not inline styles');
  const liveStatusStart = HTML.indexOf('window.aymUpdateSimpleBackupStatus = function ()');
  const liveStatusEnd = HTML.indexOf('window.aymOpenBackupDetailsModal = async function', liveStatusStart);
  const liveStatusSource = HTML.slice(liveStatusStart, liveStatusEnd);
  assert(liveStatusSource.includes('class="aym-backup-live-credit"') && liveStatusSource.includes('class="aym-backup-live-debit"') && !/style=/.test(liveStatusSource),
    'live backup credit/debit colors must use stylesheet classes');
  assert(pageCss.includes('.aym-backup-live-credit { color:#0b6e4f; }') && pageCss.includes('.aym-backup-live-debit { color:#b42318; }'),
    'live backup credit/debit classes must retain their semantic colors');
  for (const className of ['aym-backup-summary-stats', 'aym-backup-summary-stat', 'aym-backup-summary-recent', 'aym-backup-summary-table', 'aym-backup-entry-type--credit', 'aym-backup-entry-type--debit']) {
    assert(pageCss.includes('.' + className), 'stylesheet class missing for backup summary: ' + className);
  }
  assert(/\.aym-backup-details-overlay\s*\{[^}]*display:\s*grid;[^}]*place-items:\s*center;/.test(pageCss),
    'the backup-details modal overlay class must define its centered grid layout');
});

/* ------------------------------------------------------------------ *
 * 6 — the two places that nag the user into a backup                  *
 * ------------------------------------------------------------------ */
check('no 7-day backup bar and no backup button in the storage banner for Party', () => {
  assert(SRC.warn.includes("el.className = 'aym-storage-warn';") && !SRC.warn.includes('style.cssText'),
    'the storage warning layout must use its stylesheet class rather than runtime inline styles');
  assert(CSSRC.includes('.aym-storage-warn__backup') && CSSRC.includes('.aym-storage-warn__dismiss'),
    'the storage warning controls must have stylesheet-backed classes');
  assert(SRC.remind.includes("bar.className = 'aym-backup-reminder';") && !SRC.remind.includes('style.cssText') && !/style=/.test(SRC.remind),
    'the backup reminder must not inject runtime inline styles');
  assert(CSSRC.includes('.aym-backup-reminder__backup') && CSSRC.includes('.aym-backup-reminder__dismiss'),
    'the backup reminder controls must have stylesheet-backed classes');
  const e = makeEnv(Object.assign({ session: party }, WITH_DATA));
  e.sb.aymBackupRemind();
  assert(e.built.join(',').indexOf('aymBackupBar') < 0, 'Party must not be nagged to back up: ' + e.built.join(', '));
  const a = makeEnv(Object.assign({ session: admin }, WITH_DATA));
  a.sb.aymBackupRemind();
  assert(a.built.join(',').indexOf('BODY:aymBackupBar') >= 0, 'Admin keeps the reminder bar: ' + a.built.join(', '));

  const w = makeEnv({ session: party });
  w.sb.aymStorageWarn('fm_entries_v20');
  const bar = w.nodes.filter((n) => n.id === 'aymStorageWarn').pop();
  assert(bar, 'the storage banner itself must still show for Party');
  assert(bar._btns[0].hidden === true && bar._btns[0].onclick === null, 'its backup button must be gone');
  const wa = makeEnv({ session: admin });
  wa.sb.aymStorageWarn('fm_entries_v20');
  const barA = wa.nodes.filter((n) => n.id === 'aymStorageWarn').pop();
  assert(typeof barA._btns[0].onclick === 'function', 'Admin keeps the backup button on the banner');
});

/* ------------------------------------------------------------------ *
 * 7 — the affordances are out of the Party UI                         *
 * ------------------------------------------------------------------ */
check('Party UI offers no backup or restore affordance; Admin UI is untouched', () => {
  const partyGrid = between('  function nsPartyTasksSync(role){', '  var nsHomeGridSig =');
  assert(partyGrid.indexOf("nsTaskTile('backup'") < 0, 'the Party home grid must not carry a backup tile');
  assert(partyGrid.indexOf("nsTaskTile('restore'") < 0, 'the Party home grid must not carry a restore tile');
  for (const leak of ['cloudBackup', 'cloudRestore', "sidebarAction('backup')", 'aymOpenBackupDetailsModal'])
    assert(partyGrid.indexOf(leak) < 0, 'the Party home grid must not reference ' + leak);
  const adminGrid = between('  function nsHomeGridSync(role){', '\n  }\n');
  assert(adminGrid.indexOf("nsTaskTile('backup', 'fa-cloud-upload-alt'") >= 0, 'Admin keeps its બેકઅપ tile');

  const navTag = (sel) => { const m = new RegExp('<button[^>]*id=\"' + sel + '\"[^>]*>').exec(HTML); assert(m, sel + ' row is gone from the markup'); return m[0]; };
  /* CSP પછી handler `data-aym-click` + ટેબલમાં છે — નિયમ એ જ રહે: એ પંક્તિ ખરેખર
     sidebarAction('backup') બોલાવે, ને `type` સ્પષ્ટ હોય. */
  assert(/sidebarAction\('backup'\)/.test(handlers.codeOf(navTag('navBackup'), table)) && /type="button"/.test(navTag('navBackup')), 'the hidden row keeps its handler and an explicit type');
  const css = 'body.ns-party #navBackup, body.ns-party #navRestore{display:none!important}';
  assert(pageCss.indexOf(css) > 0, 'Party must have the two menu rows hidden by CSS');
  assert(HTML.indexOf('body.ns-viewer #navBackup') < 0, 'the auditor keeps its own menu rows (the ask was Party only)');
  assert(pageCss.indexOf('body.ns-party #aymBackupActionRow{display:none!important}') > 0,
    'the Settings → Data backup row must be hidden for Party');
  assert(pageCss.indexOf('body.ns-party #aymBackupAdminOnlyNote{display:block!important}') > 0,
    'and the card must say why for Party');
  assert(HTML.indexOf('<div id="aymBackupActionRow"') > 0 && HTML.indexOf('id="aymBackupAdminOnlyNote"') > 0,
    'the Settings card hooks the row and the note by id');
  assert(HTML.indexOf("id=\"navBackup\"") > 0 && HTML.indexOf("id=\"navRestore\"") > 0, 'both desktop rows are identifiable');
});

/* ------------------------------------------------------------------ *
 * 8 — the refusal is translated, not Gujarati-only                    *
 * ------------------------------------------------------------------ */
check('the lock copy has English and Hindi dictionary entries', () => {
  const pairs = [
    [LOCK, 'Backup and restore-from-backup are admin-only', 'कर सकते हैं'],
    [PARTY_NOTE, 'disabled on Party devices', 'यह कर सकता है']
  ];
  const GU_GLYPH = /[\u0A80-\u0AFF]/;
  for (const pair of pairs) {
    const src = pair[0];
    const key = '"' + src + '":';
    const parts = APP_CODE.split(key);
    assert(parts.length === 3, 'expected exactly one DICT.en and one DICT.hi entry for ' + src.slice(0, 40) +
      ', found ' + (parts.length - 1));
    const values = parts.slice(1).map((chunk) => {
      const m = /^ "([^"]*)"/.exec(chunk);
      assert(m, 'the dictionary line for ' + src.slice(0, 30) + ' is not "key": "value"');
      return m[1];
    });
    const hasEn = values.some((v) => v.indexOf(pair[1]) >= 0);
    const hasHi = values.some((v) => v.indexOf(pair[2]) >= 0);
    assert(hasEn, 'no English translation for: ' + src.slice(0, 46));
    assert(hasHi, 'no Hindi translation for: ' + src.slice(0, 46));
    const hi = values.filter((v) => v.indexOf(pair[2]) >= 0)[0];
    assert(!GU_GLYPH.test(hi), 'the Hindi value must not carry Gujarati glyphs: ' + hi.slice(0, 40));
    if (src.charCodeAt(0) > 0xD800) assert(hi.indexOf(src.slice(0, 2)) === 0, 'the Hindi value keeps the leading symbol');
  }
  /* the sentence is built once in code and keyed twice — no copy floating around unmapped */
  assert(APP_CODE.split(LOCK).length - 1 === 3, 'the lock sentence should be built once and keyed twice');
});

(async function run() {
  for (const c of checks) {
    try { await c.fn(); passed++; console.log('  \u2713 ' + c.name); }
    catch (e) { failures.push(c.name + ' — ' + e.message); console.log('  \u2717 ' + c.name + '\n      ' + e.message); }
  }
  if (failures.length) { console.error('\n' + failures.length + ' check(s) failed'); process.exit(1); }
  console.log('\n\u2713 all ' + passed + ' checks passed — બેકઅપ/રીસ્ટોર ફક્ત એડમિન');
})().catch((e) => { console.error(e); process.exit(1); });
