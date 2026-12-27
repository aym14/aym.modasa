/* Phase C guards (Structure v2): booking is staged (prepare -> server ->
   commit). Verifies with a vm slice of the real registry code:
   - sync bookLoanForm still books locally (offline door unchanged)
   - async door: server success adopts the server comNo everywhere
   - async door: a server business rejection books NOTHING locally
   - async door: a network failure falls back to the local booking
   Plus textual guards on the migration, the AYMPO wrapper and the db test.
   Run: node tools/loan-server-booking.test.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (n) => fs.readFileSync(path.join(root, n), 'utf8');
let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log('  ok    ' + name); }
  catch (e) { failures++; console.log('  FAIL  ' + name + ' — ' + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

const registry = read('modules/registry.js');

function makeBox(serverImpl) {
  const start = registry.indexOf('LedgerFeatures.loanForms.bookLoanForm = function');
  const end = registry.indexOf('LedgerFeatures.loanForms.confirmLoanAccept', start);
  assert(start > 0 && end > start, 'booking slice not found');
  let seq = 0;
  const box = {
    LedgerFeatures: { loanForms: {} },
    window: {
      aymCapitalName: (n) => n,
      aymLoanRuleSnapshot: () => ({ cfgVersion: 3, dueDay: 10 }),
      aymLoanActiveRecordFor: () => null,
      AYMPO: serverImpl ? { bookLoanServer: serverImpl } : undefined
    },
    navigator: { onLine: true },
    getInstallmentDates: () => ({ first: '2026-05-10', last: '2027-02-10' }),
    parseLoanDate: (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null),
    loanPenaltyPct: () => 20,
    loanCents: (v) => Math.round(Number(v || 0) * 100),
    ensureLoanModule: () => ({ id: 'mod-loan', givenCatId: 'cat-given', recoveryCatId: 'cat-recovery' }),
    getCat: id => ({ 'cat-given': { id: 'cat-given', type: 'expense' }, 'cat-recovery': { id: 'cat-recovery', type: 'income' } }[id] || null),
    findParty: () => null,
    parties: [{ id: 'p1', name: 'Member One' }],
    LOAN_PLANS: [{ amount: 10000, guarantors: 2, installments: 10, installmentAmount: 1000, lastAmount: 1000, fileCharge: 0 }],
    LOAN_CFG: { oneLoanPerMember: 1, minGuarantors: 2 },
    moduleRecords: [], entries: [], loanForms: [],
    uid: () => 'u' + (++seq),
    isAdmin: () => true, isParty: () => false, isViewer: () => false,
    prompt: () => 'exception reason',
    currentSession: { userId: 'admin1', name: 'Admin' },
    currentModuleId: '',
    persistAll: () => {}, renderSidebarModules: () => {},
    refreshLoanFormReadonlyBanner: () => {}, renderLoanFormsList: () => {},
    closeLoanAcceptModal: () => {}, showToast: () => {},
    updateLoanFormBadge: () => {}, fmtDate: (v) => v, fmtAmt: (v) => String(v)
  };
  vm.runInNewContext(registry.slice(start, end), box);
  return box;
}

function freshForm() {
  return {
    id: 'lf1', comNo: 'AYM-0003', partyId: 'p1', borrowerName: 'Member One',
    amount: 10000, fileCharge: 0, installments: 10, installmentAmount: 1000,
    lastAmount: 1000, guarantors: [{ name: 'G One' }, { name: 'G Two' }],
    planSnapshot: { guarantors: 2 }, slabId: 'slab-1', status: 'pending',
    penaltyPercent: 20, date: '2026-04-01'
  };
}

(async function main() {
  await check('sync door still books locally with client comNo', async () => {
    const box = makeBox(null);
    const form = freshForm();
    const out = box.LedgerFeatures.loanForms.bookLoanForm(form, '2026-04-01');
    assert(out.ok === true, 'sync booking failed: ' + JSON.stringify(out));
    assert(box.moduleRecords.length === 1 && box.entries.length === 1, 'record/entry not committed');
    assert(box.moduleRecords[0].loanComNo === 'AYM-0003', 'client comNo not stamped: ' + box.moduleRecords[0].loanComNo);
    assert(box.moduleRecords[0].slabId === 'slab-1', 'slabId lost');
    assert(box.entries[0].voucherNo === 'AYM-0003', 'voucherNo wrong');
    assert(box.entries[0].linkedRecordId === box.moduleRecords[0].id, 'entry not linked to record');
    assert(form.status === 'accepted' && form.moduleRecordId === box.moduleRecords[0].id, 'source form not synced');
    assert(box.loanForms.length === 1 && box.loanForms[0] === form, 'form not in loanForms');
  });

  await check('async door adopts server comNo in record, entry and form', async () => {
    let payload = null;
    const box = makeBox(async (p) => { payload = p; return { ok: true, already: false, com_no: 'AYM-0042' }; });
    const form = freshForm();
    const out = await box.LedgerFeatures.loanForms.bookLoanFormAsync(form, '2026-04-01');
    assert(out.ok === true && out.server === true, 'server booking not committed: ' + JSON.stringify(out));
    assert(payload && payload.record && payload.entry && payload.form, 'server payload incomplete');
    assert(payload.record.id === payload.entry.linkedRecordId, 'payload rows do not link');
    assert(payload.clientComNo === 'AYM-0003', 'client comNo not sent for re-stamp: ' + payload.clientComNo);
    assert(box.moduleRecords[0].loanComNo === 'AYM-0042', 'record comNo not server-stamped');
    assert(box.entries[0].voucherNo === 'AYM-0042', 'voucherNo not server-stamped');
    assert(box.entries[0].remarks.indexOf('AYM-0042') >= 0 && box.entries[0].remarks.indexOf('AYM-0003') < 0, 'entry remarks not re-stamped: ' + box.entries[0].remarks);
    assert(form.comNo === 'AYM-0042', 'form comNo not server-stamped');
  });

  await check('async door: server business rejection books nothing', async () => {
    const box = makeBox(async () => {
      const e = new Error('This member already has an active loan.');
      e.serverRejected = true;
      throw e;
    });
    const form = freshForm();
    const out = await box.LedgerFeatures.loanForms.bookLoanFormAsync(form, '2026-04-01');
    assert(out.ok === false && out.error === 'server_rejected', 'rejection not surfaced: ' + JSON.stringify(out));
    assert(box.moduleRecords.length === 0 && box.entries.length === 0 && box.loanForms.length === 0, 'local rows written despite rejection');
    assert(form.status === 'pending', 'source form mutated despite rejection');
  });

  await check('async door: network failure falls back to local booking', async () => {
    const box = makeBox(async () => { throw new TypeError('Failed to fetch'); });
    const form = freshForm();
    const out = await box.LedgerFeatures.loanForms.bookLoanFormAsync(form, '2026-04-01');
    assert(out.ok === true && !out.server, 'offline fallback failed: ' + JSON.stringify(out));
    assert(box.moduleRecords.length === 1 && box.moduleRecords[0].loanComNo === 'AYM-0003', 'local booking missing after network failure');
  });

  await check('migration + wrapper guards (aym_book_loan, counter, serverRejected)', async () => {
    const mig = read('supabase/migrations/20261225140000_aym_book_loan.sql');
    for (const needle of ['aym_book_loan', 'aym_loan_com_counters', 'for update', '23505', 'grant execute on function public.aym_book_loan']) {
      assert(mig.includes(needle), 'migration missing: ' + needle);
    }
    const cloud = read('party-cloud.js');
    assert(cloud.includes("api.bookLoanServer=async function"), 'AYMPO.bookLoanServer missing');
    assert(cloud.includes("rpc/aym_book_loan"), 'wrapper does not call aym_book_loan');
    assert(cloud.includes('serverRejected'), 'wrapper does not flag business rejections');
    assert(cloud.includes('p_sync_key:sync') && cloud.includes('window.aymLoanSyncKey'), 'booking must follow the resolved ledger sync key');
    assert(registry.includes('bookLoanFormAsync'), 'registry async door missing');
    const dbtest = read('supabase/tests/loan-book.sql');
    assert(dbtest.includes('AYM-0042') && dbtest.includes('23505'), 'db test missing seed/active-loan cases');
  });

  await check('npm test runs this file', async () => {
    const pkg = JSON.parse(read('package.json'));
    assert(/loan-server-booking\.test\.cjs/.test(pkg.scripts['test:all'] || pkg.scripts.test), 'not wired into test:all');
  });

  if (failures) { console.log('\nFAIL: ' + failures + ' check(s) failed'); process.exit(1); }
  console.log('\nPASS: staging + server-first booking; rejection books nothing, network falls back (Phase C)');
})();
