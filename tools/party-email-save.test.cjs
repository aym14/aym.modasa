const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync('index.html', 'utf8');
/* ns2026-topnav block moved into modules/ns2026-topnav-js.js (monolith
   extraction slice 19): assert the wiring, then check page + module — the
   same content set the single html source had. */
assert(html.includes('<script id="ns2026-topnav-js" src="./modules/ns2026-topnav-js.js"></script>'), 'ns2026-topnav module must stay wired into the page');
const tnSrc = html + '\n' + fs.readFileSync('modules/ns2026-topnav-js.js', 'utf8');
const start = tnSrc.indexOf('async function nsSavePartyEmail(partyId, email){');
const end = tnSrc.indexOf('\n  /* ---------- "ક્લાઉડ સાથે વાત થઈ નથી"', start);
assert.ok(start >= 0 && end > start, 'targeted Party-email snapshot writer must be present');
const implementation = tnSrc.slice(start, end).trim();

let revision = 'r1';
let writes = 0;
let cloudRecord = {
  parties: [{ id: 'p1', name: 'Party', email: '', updatedAt: '2026-12-01T10:00:00Z' }],
  users: [{ id: 'u1', role: 'party', partyId: 'p1', email: '' }],
  entries: [{ id: 'e1', amount: 25 }]
};
let baseRecord = null;
const context = {
  cloudCfg: { provider: 'supabase' },
  nsSessionOn: () => true,
  nsAdminOn: () => true,
  nsSyncBusy: false,
  nsFetchCloudRecord: async () => ({ record: JSON.parse(JSON.stringify(cloudRecord)), updatedAt: revision }),
  nsPutCloudRecord: async (record, _sha, expectedUpdatedAt) => {
    assert.equal(expectedUpdatedAt, revision, 'every write must use the latest snapshot revision');
    writes++;
    if (writes === 1) {
      /* Simulate another admin changing the snapshot between read and CAS. */
      revision = 'r2';
      cloudRecord.entries[0].amount = 30;
      const conflict = new Error('CAS conflict');
      conflict.syncConflict = true;
      throw conflict;
    }
    cloudRecord = JSON.parse(JSON.stringify(record));
    revision = 'r3';
  },
  nsBaseSave: record => { baseRecord = JSON.parse(JSON.stringify(record)); },
  nsNoteSynced: () => {},
  window: {},
  setTimeout
};
const savePartyEmail = vm.runInNewContext('(' + implementation + ')', context);

(async () => {
  assert.equal(await savePartyEmail('p1', 'Member@Example.org'), true);
  assert.equal(writes, 2, 'a CAS conflict retries from the newest canonical snapshot');
  assert.equal(cloudRecord.parties[0].email, 'member@example.org', 'the exact Party email is written to the canonical Party object');
  assert.equal(cloudRecord.users[0].email, 'member@example.org', 'the linked Party login email is kept consistent');
  assert.equal(cloudRecord.entries[0].amount, 30, 'concurrent ledger changes survive the targeted email write');
  assert.equal(baseRecord.parties[0].email, 'member@example.org', 'the verified snapshot becomes the next sync base');
  assert.equal(context.nsSyncBusy, false, 'the sync lock is released after the write');
  console.log('PASS: targeted Party-email save retries CAS, preserves concurrent ledger data, and verifies canonical read-back');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
