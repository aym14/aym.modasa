/**
 * tools/party-ledger-bridge.test.cjs — v1.2.173
 * “એડમિન મંજૂર કરે પણ લોન લેજરમાં ન આવે” એ ગૂંચના સાત દરવાજા બંધ રહે.
 *
 * અહીં જે પણ ચેક છે એ ખરેખર તૂટેલું હતું:
 *   ૧. જામીન ફેરફારની અરજી લેજર ફોર્મમાં ખૂલતી જ નહોતી (fd નામનું ચલ જ નહોતું)
 *   ૨. સહી કદી સેવ થતી નહોતી — window.editingLoanForm કોઈ દિવસ સેટ થતું નહોતું
 *   ૩. ફોર્મ ખોલતાં સહી ભૂંસાઈ જતી (એડિટરને ખબર જ નહોતી)
 *   ૪. ફોર્મ ખોલ્યા પછી “સહી કરો” બટન જ ગાયબ થઈ જતું
 *   ૫. મંજૂરી વખતે જૂની “pending” સ્થિતિ સાથે બુકિંગ માગતાં લોન બનતી જ નહોતી
 *   ૬. એક જ અરજી બે વાર બુક થઈ શકતી (ક્લાઉડની નોંધ નિષ્ફળ જાય તો)
 *   ૭. લેજરમાં નાખ્યા પછી પણ અરજી “લેજરમાં નાખવાની બાકી” જ રહેતી
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'site/index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(root, 'site/modules/registry.js'), 'utf8') + '</script>');
const requests = fs.readFileSync(path.join(root, 'site/party-requests.js'), 'utf8');

let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); console.log('  ✓ ' + name); passed++; }
  catch (error) { console.log('  ✗ ' + name + '\n      ' + (error && error.message)); failed++; }
}
function assert(ok, message) { if (!ok) throw new Error(message); }

console.log('Party → ledger bridge (v1.2.173)');

/* ---- 1. the guarantor half of “open in ledger” never ran ---- */
check('a guarantor application fills the ledger form it opens', () => {
  assert(/var d = row\.payload \|\| \{\}, fd = d\.form_data \|\| \{\};/.test(requests),
    'openApplicationInLedger must declare fd before using it');
  assert(/editor\.newGuarantors = replacements;/.test(requests),
    'the new guarantor must reach the editor, not a DOM id that does not exist yet');
  assert(/window\.loadGcFormIntoUI\(editor\)/.test(requests),
    'the guarantor form must be loaded the same way the ledger loads its own');
});

/* ---- 2. the signature pad had no door into the editor ---- */
check('the editor state is reachable from the Party module', () => {
  assert(/Object\.defineProperty\(window, 'editingLoanForm'/.test(html),
    'window.editingLoanForm must be defined (the pad writes there)');
  assert(/get: function \(\) \{ return editingLoanForm; \}/.test(html),
    'the getter must read the real editor, not a copy');
  assert(/Object\.defineProperty\(window, 'editingGcForm'/.test(html),
    'the guarantor editor needs the same door');
});

/* ---- 3 & 4. a loaded form must not lose its strokes or its pen ---- */
check('loading a form keeps both the signature and the way to sign again', () => {
  assert(/if \(editingLoanForm && f\.signature && !editingLoanForm\.signature\) editingLoanForm\.signature = f\.signature;/.test(html),
    'the editor must learn the strokes of the form being loaded');
  assert(/window\.editingLoanForm\.cloudFormId = String\(row\.id \|\| ''\);/.test(requests),
    'the editor must remember which cloud application it is editing');
  assert(/window\.aymprPaintSignBox = function/.test(requests),
    'the sign box must be repaintable after a load');
  assert(/isParty\(\) && typeof window\.aymprPaintSignBox === 'function'/.test(html),
    'a Party must get the pen back on the loaded form');
});

/* ---- 5. approving must book, not open a blank form ---- */
check('approving an application books the loan it just accepted', () => {
  assert(/var approved = row;/.test(requests) && /Object\.assign\(\{\}, row, \{ status: 'approved' \}\)/.test(requests),
    'the booking must be asked with the decision just made, not the stale row');
  assert(/if \(entryId\) \{/.test(requests), 'a real entry id is what proves the loan was posted');
});

/* ---- 6. one application, one loan ---- */
check('the same application can never become two loans', () => {
  assert(/window\.aymprBookedLoanFor = function/.test(html), 'the booked loan must be findable by cloud id');
  /* v1.2.174 — the ledger check moved into AYMLoanCore.canBook, which
     applyPartyForm now asks before it writes anything */
  assert(/const guard = window\.AYMLoanCore\.canBook\(row\);/.test(html),
    'applyPartyForm must consult the one guard, not only the cloud row');
  assert(/aymprBookedLoanFor\(row\.id\)/.test(html),
    'the guard must consult the ledger, not only the cloud row');
  assert(/booked\.error === 'already'/.test(requests), 'a repair path must exist for a failed cloud mark');
});

/* ---- 7. the cloud row must hear that the loan is in the books ---- */
check('a posted loan closes the application on the server', () => {
  assert(/window\.AYMPO\.markPartyFormApplied\(mine\[i\]\.id, loan\.entryId\)/.test(requests),
    'the booking must mark the cloud row posted, not only write a note');
  assert(/entryId: expEntryId/.test(html), 'the entry id must travel with the booked-loan notice');
});

/* ---- every fix keeps the mirrors and the suite honest ---- */
check('the root copies are the same files', () => {
  ['index.html', 'party-requests.js'].forEach(name => {
    const a = fs.readFileSync(path.join(root, name));
    const b = fs.readFileSync(path.join(root, 'site', name));
    assert(Buffer.compare(a, b) === 0, name + ' differs between the root and site/');
  });
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
