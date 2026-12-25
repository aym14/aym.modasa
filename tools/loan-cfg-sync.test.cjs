/* Step 2 guards (LOAN-NEW-PROCESS-GU.md): loanCfg must ride the cloud
   payload with version-merge adoption, saves must bump cfgVersion, and the
   Party portal migration must project loanCfg + waivers/penaltyWaived.
   Run: node tools/loan-cfg-sync.test.cjs */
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

const registry = read('modules/registry.js');
const migration = read('supabase/migrations/20261225130000_aym_loan_cfg_portal_v2.sql');
const dbTest = read('supabase/tests/loan-portal-cfg-v2.sql');

check('cloud payload carries loanCfg next to loanPlans/loanTerms', () => {
  assert(/loanPlans: LOAN_PLANS,\s*\n\s*loanTerms: LOAN_TERMS,\s*\n\s*loanCfg: LOAN_CFG,/.test(registry), 'getCloudDataPayload lacks loanCfg');
});

check('applyCloudData adopts loanCfg only when the remote version wins', () => {
  assert(registry.includes('_remoteCfgVer > _localCfgVer'), 'no cfgVersion comparison on adopt');
  assert(registry.includes("String(data.loanCfg.updatedAt || '') > String(LOAN_CFG.updatedAt || '')"), 'no updatedAt tie-break on adopt');
});

check('backup restore adopts loanCfg', () => {
  assert(registry.includes("obj.loanCfg && typeof obj.loanCfg === 'object'"), 'restore lacks loanCfg adoption');
});

check('aymLoanSaveCfg bumps cfgVersion and stamps updatedAt (functional)', () => {
  const start = registry.indexOf('const AYM_LOAN_CFG_KEY');
  const end = registry.indexOf('window.aymSyncLoanFileChargeEntry', start);
  assert(start > 0 && end > start, 'cfg slice not found');
  const slice = registry.slice(start, end) + '\n;globalThis.__t = { cfg: LOAN_CFG, save: aymLoanSaveCfg };\n';
  let stored = null;
  const box = {
    localStorage: {
      getItem: () => JSON.stringify({ penaltyPercent: 8, cfgVersion: 4, updatedAt: '2026-01-01T00:00:00.000Z' }),
      setItem: (k, v) => { stored = { k, v }; }
    }
  };
  vm.runInNewContext(slice, box);
  assert(box.__t.cfg.penaltyPercent === 8 && box.__t.cfg.cfgVersion === 4, 'init from storage broken');
  box.__t.save();
  assert(box.__t.cfg.cfgVersion === 5, 'save must bump cfgVersion 4 -> 5, got ' + box.__t.cfg.cfgVersion);
  assert(typeof box.__t.cfg.updatedAt === 'string' && box.__t.cfg.updatedAt > '2026-01-01', 'updatedAt must be restamped');
  assert(stored && JSON.parse(stored.v).cfgVersion === 5, 'persisted cfg must carry the bumped version');
});

check('portal migration projects whitelisted loanCfg and own waivers/penaltyWaived', () => {
  assert(migration.includes("'loanCfg', case"), 'shared.loanCfg missing');
  for (const f of ['penaltyPercent', 'penaltyCapMonths', 'cfgVersion', 'oneLoanPerMember']) {
    assert(migration.includes("'" + f + "'"), 'loanCfg whitelist misses ' + f);
  }
  assert(!migration.includes("'adminSecret'"), 'migration must never whitelist adminSecret');
  const ownModulesPick = migration.slice(migration.indexOf("select coalesce(jsonb_agg(public.aym_pick_fields(r, array["));
  assert(ownModulesPick.slice(0, 900).includes("'waivers'") && ownModulesPick.slice(0, 900).includes("'penaltyWaived'"), 'own_modules pick list lacks waivers/penaltyWaived');
});

check('db test guards the projection (loanCfg + waivers owner-only)', () => {
  for (const needle of ['loanCfg', 'waivers', 'penaltyWaived', 'must-not-leak']) {
    assert(dbTest.includes(needle), 'db test missing ' + needle);
  }
});

check('npm test runs this file', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(/loan-cfg-sync\.test\.cjs/.test(pkg.scripts['test:all'] || pkg.scripts.test), 'not wired into test:all');
});

if (failures) { console.log('\nFAIL: ' + failures + ' check(s) failed'); process.exit(1); }
console.log('\nPASS: loanCfg syncs with version merge; portal projects loanCfg + waivers (B1/B2)');
