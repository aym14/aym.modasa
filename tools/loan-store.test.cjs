/* Phase B guards (Structure v2): AYMLoanStore pure merges (entries union,
   records union, tombstone prune, cfg decision), registry delegates to the
   store on the cloud-apply path, and receipt/waiver/reject actions live in
   modules/loan/service.js (moved out of the fixpack) and still work.
   Run: node tools/loan-store.test.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (n) => fs.readFileSync(path.join(root, n), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ok    ' + name); }
  catch (e) { failures++; console.log('  FAIL  ' + name + ' — ' + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

const S = require(path.join(root, 'modules', 'loan', 'store.js'));
const registry = read('modules/registry.js');
const fixpack = read('modules/aym-loan-fixpack.js');
const service = read('modules/loan/service.js');

check('mergeEntries unions by id; local-only survives a cloud pull', () => {
  const local = [
    { id: 'local1', amount: 500, updatedAt: '2026-03-01T00:00:00Z' },
    { id: 'shared', amount: 100, updatedAt: '2026-03-05T00:00:00Z' },
    { amount: 7 }
  ];
  const remote = [
    { id: 'shared', amount: 200, updatedAt: '2026-03-01T00:00:00Z' },
    { id: 'remoteNewer', amount: 300, updatedAt: '2026-03-02T00:00:00Z' }
  ];
  const merged = S.mergeEntries(local, remote);
  const byId = {};
  merged.forEach(e => { if (e.id) byId[e.id] = e.amount; });
  assert(byId.local1 === 500, 'local-only entry lost on pull: ' + JSON.stringify(byId));
  assert(byId.shared === 100, 'older remote overwrote newer local entry');
  assert(byId.remoteNewer === 300, 'remote-only entry not adopted');
  assert(merged.some(e => !e.id && e.amount === 7), 'no-id local entry dropped');
});

check('mergeEntries: newer remote wins per entry', () => {
  const merged = S.mergeEntries(
    [{ id: 'a', amount: 1, createdAt: '2026-01-01' }],
    [{ id: 'a', amount: 2, updatedAt: '2026-02-01' }]
  );
  assert(merged.length === 1 && merged[0].amount === 2, 'newer remote entry did not win');
});

check('pruneTombstones keeps permanent IDs regardless of age', () => {
  const now = Date.parse('2026-04-01T00:00:00Z');
  const out = S.pruneTombstones([
    { kind: 'form', id: 'fresh', deletedAt: '2026-03-01T00:00:00Z' },
    { kind: 'form', id: 'old', deletedAt: '2025-12-01T00:00:00Z' },
    { kind: 'form', id: 'nodate' },
    { kind: 'application', id: '11111111-1111-4111-8111-111111111111', entryId: 'entry-only', payload: 'must-not-survive' }
  ], now);
  const ids = out.map(t => t.id).sort();
  assert(ids.join(',') === '11111111-1111-4111-8111-111111111111,fresh,nodate,old', 'prune kept wrong set: ' + ids.join(','));
  assert(out.find(t => t.kind === 'application').entryId === 'entry-only', 'canonical retry ID lost');
  assert(!out.find(t => t.kind === 'application').payload, 'full linked data leaked into marker');
});

check('cfgIsNewer: version first, then updatedAt', () => {
  assert(S.cfgIsNewer({ cfgVersion: 2 }, { cfgVersion: 1 }) === true, 'v2 should beat v1');
  assert(S.cfgIsNewer({ cfgVersion: 1 }, { cfgVersion: 2 }) === false, 'v1 should not beat v2');
  assert(S.cfgIsNewer({ cfgVersion: 1, updatedAt: '2026-02-01' }, { cfgVersion: 1, updatedAt: '2026-01-01' }) === true, 'newer updatedAt should win tie');
  assert(S.cfgIsNewer({ cfgVersion: 1, updatedAt: '2026-01-01' }, { cfgVersion: 1, updatedAt: '2026-02-01' }) === false, 'older updatedAt lost tie');
  assert(S.cfgIsNewer(null, { cfgVersion: 1 }) === false, 'null remote adopted');
});

check('registry cloud-apply delegates to AYMLoanStore (entries union wired)', () => {
  assert(registry.includes('window.AYMLoanStore.mergeEntries(entries, data.entries)'), 'entries still replaced wholesale on apply');
  assert(registry.includes('window.AYMLoanStore.mergeRecords(localArr, remoteArr)'), 'mergeRecords not delegated');
  assert(registry.includes('window.AYMLoanStore.pruneTombstones(arr)'), 'prune not delegated');
  assert(registry.includes('window.AYMLoanStore.cfgIsNewer(data.loanCfg, LOAN_CFG)'), 'cfg decision not delegated');
});

check('service.js owns receipt/waiver/reject; fixpack no longer defines them', () => {
  ['function printLoanReceipt', 'function waivePenalty', 'function openRejectModal'].forEach(fn => {
    assert(service.includes(fn), 'service.js missing ' + fn);
    assert(!fixpack.includes(fn), 'fixpack still defines ' + fn);
  });
  assert(service.includes('window.printLoanReceipt = printLoanReceipt'), 'receipt not exposed');
  assert(service.includes('window.waivePenalty = waivePenalty'), 'waiver not exposed');
  assert(fixpack.includes('window.aymLoanPushHistory = pushHistory'), 'fixpack pushHistory not exposed for service');
});

function makeServiceBox(over) {
  const box = Object.assign({
    window: { prompt: () => 'માફી કારણ' },
    parties: [{ id: 'p1', name: 'Test Member' }],
    logoSettings: { title: 'Test Mandal' },
    fmtAmt: (n) => String(n),
    fmtDate: (v) => v,
    uid: () => 'u1',
    showToast: () => {},
    persistAll: () => {},
    currentSession: { name: 'Admin' },
    calcRecordPenalty: () => ({ total: 200 }),
    getRecordTotalDue: () => 999,
    printLedger: () => {},
    closeModuleDetail: () => {},
    openModuleDetail: () => {}
  }, over || {});
  box.window.window = box.window;
  vm.runInNewContext(service, box);
  return box;
}

check('service printLoanReceipt renders stamped balance (functional)', () => {
  const box = makeServiceBox();
  const rec = {
    partyId: 'p1',
    payments: [{ date: '2026-03-01', amount: 1000, paymentType: 'installment', paymentMode: 'Cash', balanceAfterPaise: 25050 }]
  };
  box.window.printLoanReceipt(rec);
  const html = box.window.__aymLoanReceipt || '';
  assert(html.includes('Test Member'), 'receipt member missing: ' + html.slice(0, 120));
  assert(html.includes('250.5'), 'receipt stamped balance missing: ' + html.slice(0, 200));
});

check('service waivePenalty appends waiver with mandatory reason (functional)', () => {
  const box = makeServiceBox();
  const rec = { waivers: [], penaltyWaived: 0 };
  box.window.waivePenalty(rec);
  assert(rec.waivers.length === 1, 'waiver not appended');
  assert(rec.waivers[0].amountPaise === 20000, 'waiver paise wrong: ' + rec.waivers[0].amountPaise);
  assert(rec.waivers[0].reason === 'માફી કારણ', 'waiver reason missing');
  assert(rec.penaltyWaived === 200, 'scalar penaltyWaived not bumped');
});

check('wiring: index order, sw mirror, build-site mirror, npm test', () => {
  const index = read('index.html');
  const storeAt = index.indexOf('modules/loan/store.js');
  const regAt = index.indexOf('id="registry"');
  const svcAt = index.indexOf('modules/loan/service.js');
  const fixAt = index.indexOf('modules/aym-loan-fixpack.js');
  assert(storeAt > 0 && storeAt < regAt, 'store.js must load before registry.js');
  assert(svcAt > 0 && svcAt < fixAt, 'service.js must load before fixpack');
  assert(read('sw.js').includes('./modules/loan/store.js'), 'sw APP_SHELL missing store.js');
  assert(read('sw.js').includes('./modules/loan/service.js'), 'sw APP_SHELL missing service.js');
  assert(read('tools/build-site.cjs').includes("'modules/loan/store.js'"), 'build-site mirror missing store.js');
  assert(read('tools/build-site.cjs').includes("'modules/loan/service.js'"), 'build-site mirror missing service.js');
});

check('npm test runs this file', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(/loan-store\.test\.cjs/.test(pkg.scripts['test:all'] || pkg.scripts.test), 'not wired into test:all');
});

if (failures) { console.log('\nFAIL: ' + failures + ' check(s) failed'); process.exit(1); }
console.log('\nPASS: store merges pure + entries union; service owns receipt/waiver/reject (Phase B)');
