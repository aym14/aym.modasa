#!/usr/bin/env node
/*
 * tools/party-admin-chat.test.cjs — the Party and the Admin must share one conversation.
 *
 * A Cloud Party cannot write to the Admin's ledger, so their chat message is
 * delivered as a secured request row (subject "📩 સંદેશ — <name>"). It used to
 * land only in the Party-request inbox, which meant: the Party wrote, saw "✅
 * એડમિનને સંદેશ મોકલાયો", and the Admin's Messages screen stayed empty. The
 * conversation never happened — the one thing a Party and an Admin do together.
 *
 * The Admin's thread now folds those rows in (read-only, never written back into
 * the ledger), a reply moves the Party's open requests to "ચાલુ", and the Party's
 * Messages screen carries the button that opens the formal request form — so the
 * tile opens the conversation instead of a form.
 *
 * Run: node tools/party-admin-chat.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');

let failures = 0;
function check(name, fn) {
  try {
    const detail = fn();
    console.log('  ok    ' + name + (detail ? ' — ' + detail : ''));
  } catch (error) {
    failures += 1;
    console.log('  FAIL  ' + name + ' — ' + error.message);
  }
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const html = read('site/index.html').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + read('site/modules/registry.js') + '</script>');
/* ns2026-topnav block moved into modules/ns2026-topnav-js.js (monolith
   extraction slice 19): assert the wiring, then check page + module — the
   same content set the single html source had. */
assert(html.includes('<script id="ns2026-topnav-js" src="./modules/ns2026-topnav-js.js"></script>'), 'ns2026-topnav module must stay wired into the page');
const tnSrc = html + '\n' + read('site/modules/ns2026-topnav-js.js') + '\n' + read('site/modules/aympoScript.js');
const rootHtml = read('index.html').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + read('site/modules/registry.js') + '</script>');
const requests = read('site/party-requests.js');
const loadBody = html.slice(html.indexOf('LedgerFeatures.messages.loadMessages = function () {'),
  html.indexOf('LedgerFeatures.messages.sendMessage = async function () {'));

function fnSource(name, nextName) {
  const at = html.indexOf('function ' + name + '(');
  assert(at > 0, name + ' is missing');
  const end = nextName ? html.indexOf('function ' + nextName + '(', at) : html.length;
  return html.slice(at, end < 0 ? at + 4000 : end);
}

console.log('Party ↔ Admin — one conversation');

check('વિનંતી-સંદેશ સંદેશામાં ફેરવાય છે (partyId, નામ, સમય સાથે)', () => {
  const sandbox = {
    parties: [{ id: 'mxaays2g_dn3tig', name: 'મહિર જાબી' }],
    console
  };
  vm.createContext(sandbox);
  const source = fnSource('aymPartyRequestPartyId', 'aymMapPartyRequests') + fnSource('aymMapPartyRequests', 'aymSchedulePartyReqFeed');
  vm.runInContext(source, sandbox);
  const mapped = vm.runInContext(`aymMapPartyRequests([{
    id: '11111111-1111-1111-1111-111111111111',
    party_ref: 'mxaays2g_dn3tig',
    party_name: 'મહિર જાબી',
    subject: '📩 સંદેશ — મહિર જાબી',
    message: 'નમસ્તે, મારો હિસાબ જોવો છે.',
    status: 'new',
    created_at: '2026-12-05T11:30:00Z'
  }])`, sandbox);
  assert(mapped.length === 1, 'one row must become one message');
  const m = mapped[0];
  assert(m.__requestId === '11111111-1111-1111-1111-111111111111', 'the request id must be kept');
  assert(m.partyId === 'mxaays2g_dn3tig', 'the party_ref must resolve to the ledger party id, got ' + m.partyId);
  assert(m.fromRole === 'party', 'the bubble must sit on the Party side');
  assert(m.text === 'નમસ્તે, મારો હિસાબ જોવો છે.', 'a chat message must not be decorated, got ' + JSON.stringify(m.text));
  assert(m.requestStatus === 'new', 'the status rides along so a reply can move it');
  return 'mapped';
});

check('સાદી વિનંતી (📩 વગરની) સંદેશા ફીડમાં ભેળવાતી નથી — ફોર્મ/અરજી વિભાગમાં રહે છે', () => {
  const sandbox = { parties: [{ id: 'p1', name: 'A' }], console };
  vm.createContext(sandbox);
  vm.runInContext(fnSource('aymPartyRequestPartyId', 'aymMapPartyRequests') + fnSource('aymMapPartyRequests', 'aymSchedulePartyReqFeed'), sandbox);
  const mapped = vm.runInContext(`aymMapPartyRequests([
    { id: 'r2', party_ref: 'p1', party_name: 'A', subject: 'લોન વિશે', message: 'વિગત', status: 'new', created_at: '2026-12-05T10:00:00Z' },
    { id: 'r3', party_ref: 'p1', party_name: 'A', subject: '📩 સંદેશ', message: 'કેમ છો', status: 'new', created_at: '2026-12-05T10:05:00Z' }
  ])`, sandbox);
  assert(mapped.length === 1 && mapped[0].__requestId === 'r3', 'non-chat request must stay out of chat feed');
  return 'chat-only feed';
});

check('બંને બાજુની થ્રેડ વિનંતી પણ વાંચે — એડમિન અને પાર્ટી', () => {
  assert(/isAdmin\(\) && Array\.isArray\(window\.__aymPartyReqMsgs\)/.test(loadBody),
    'the Admin thread must merge the organisation requests');
  assert(/Array\.isArray\(window\.__aymMyReqMsgs\)/.test(loadBody) && /__aymPartySent/.test(loadBody),
    'the Party thread must merge its own requests instead of showing the local echo twice');
  assert(/listMyPartyRequests/.test(fnSource('aymSchedulePartyReqFeed', 'LedgerFeatures')), 'the Party feed must be fetched from its own account');
  ['const relevant = feed', 'const unreadOf = pid => feed', 'const thread = feed.filter'].forEach((needle) => {
    assert(loadBody.includes(needle), 'the thread/roster must read the merged feed (' + needle + ')');
  });
  return 'admin thread merged';
});

check('વિનંતી-પંક્તિ લેજરમાં સચવાતી નથી, પણ વાંચવાથી “ચાલુ” થાય', () => {
  const at = loadBody.indexOf('if (m.__requestId) {');
  assert(at > 0, 'marking a thread read must branch on request rows');
  const branch = loadBody.slice(at, loadBody.indexOf('}' , loadBody.indexOf('return;', at)));
  assert(/aymMarkChatRequestRead\(m\)/.test(branch) && /updateAdminPartyRequest\(m\.__requestId, 'reviewing', m\.requestUpdatedAt, 'new'\)/.test(html),
    'looking at it is the acknowledgement: the request itself moves to reviewing');
  assert(!/save\(S\.messages/.test(branch) && !/messages\.push/.test(branch),
    'a request row must never be written into the ledger');
  assert(/readByAdmin: String\(r\.status \|\| 'new'\) !== 'new'/.test(html),
    'a fresh request must count as unread for the Admin');
  return 'read-only, acknowledged';
});

check('એડમિનને પાર્ટીની હિલચાલ ૪ સેકન્ડમાં ખબર પડે (અને realtime પર તરત)', () => {
  assert(/api\.countAdminPartyInbox=async function/.test(read('site/party-cloud.js')),
    'the Admin needs one cheap "what is still waiting?" read');
  assert(!/rest\/v1\/aym_sync_beat/.test(read('site/party-cloud.js')),
    'the beat table stays watched, never fetched');
  assert(/function adminLiveTick\(force\)/.test(requests) && /now - adminLiveAt < 4000/.test(requests),
    'the Admin half must tick every four seconds and only on a change');
  assert(/window\.aymAdminPartyBeat = function \(force\)/.test(requests), 'the beat must reach it');
  assert(/window\.aymAdminPartyBeat\(true\)/.test(tnSrc), 'a realtime ring must refresh immediately');
  assert(/window\.aymRefreshPartyReqFeed = function \(force\)/.test(html), 'an open conversation must be redrawn');
  return 'live for the Admin';
});

check('એડમિનનો આંકડો ગણતરીથી આવે — ૧૦૦ પંક્તિ નહીં', () => {
  const cloud = read('site/party-cloud.js');
  assert(/Prefer':'count=exact'/.test(cloud) || /Prefer:\s*'count=exact'/.test(cloud), 'the count must be a count');
  assert(/function refreshAdminInboxCount/.test(requests) && /countAdminPartyInbox/.test(requests),
    'the screen must use it instead of pulling every row');
  return 'cheap count';
});

check('એડમિને સ્થિતિ બદલે તો પાર્ટીની સ્ક્રીન તરત બદલાય', () => {
  const cloud = read('site/party-cloud.js');
  assert(/dispatchEvent\(new CustomEvent\('aym:party-status'\)\)/.test(cloud),
    'a status change must announce itself, not only toast');
  assert(/addEventListener\('aym:party-status'/.test(html), 'the page must listen');
  assert(/selfWriteUntil/.test(cloud), 'a Party must not be told about its own submission');
  return 'party screen moves';
});

check('જવાબ આપવો એ સ્વીકાર છે — સ્થિતિ “ચાલુ” થાય', () => {
  const sendBody = html.slice(html.indexOf('LedgerFeatures.messages.sendMessage = async function () {'),
    html.indexOf('LedgerFeatures.messages.updateUnreadBadge = function () {'));
  assert(/open\.forEach\(aymMarkChatRequestRead\)/.test(sendBody) && /updateAdminPartyRequest\(m\.__requestId, 'reviewing', m\.requestUpdatedAt, 'new'\)/.test(html),
    'a reply must move the open request to reviewing');
  assert(/m\.requestStatus === 'new'/.test(sendBody), 'only the still-open rows move');
  return 'reviewing';
});

check('સંદેશા સ્ક્રીન ફક્ત ચેટ રાખે — વિનંતી ફોર્મ બટન ફોર્મ વિભાગમાં રહે', () => {
  assert(/window\.AYMPartyRequests\.showPartyForm = showPartyForm;/.test(requests),
    'the request form must stay reachable from the module');
  assert(/function ensurePartyFormActions\(\)/.test(requests), 'the Form-section action bar must exist');
  assert(/!document\.getElementById\('aymprChatRequestBtn'\)/.test(requests) || /legacyChatBtn\.remove\(\)/.test(requests),
    'stale chat request buttons must be removed from the conversation header');
  assert(/\['loanFormListView', 'gcListView'\]\.forEach/.test(requests), 'request actions must mount in Form views');
  assert(/ensurePartyFormActions\(\);/.test(requests), 'the mount tick must keep Form actions in place');
  return 'pure chat · form in Form section';
});

check('પાર્ટી પોતાના સંદેશ સાથે સ્થિતિ જુએ — “મોકલ્યું / એડમિને જોયું / મંજૂર”', () => {
  assert(/AYM_PARTY_REQ_STATUS = \{ new: 'મોકલ્યું', reviewing: 'એડમિને જોયું', resolved: 'પૂર્ણ', approved: 'મંજૂર', rejected: 'નામંજૂર' \}/.test(html),
    'the status words must exist, including the one the Admin closes a request with');
  assert(/const state = m\.__requestId \? \(AYM_PARTY_REQ_STATUS\[m\.requestStatus\]/.test(loadBody),
    'a request bubble must show how far it has come');
  return 'status shown';
});

check('પાર્ટીની ઓળખ મોડ્યુલોને મળે — નહીં તો લોન/જામીન ટાઇલ ચૂપચાપ બંધ', () => {
  assert(/window\.CS = function \(\) \{ return currentSession \|\| null; \};/.test(html),
    'the session accessor must be on window, or every Party task gate fails');
  assert(/typeof window\.CS === 'function' \? window\.CS\(\)/.test(requests),
    'the Party modules must read that accessor');
  assert(/function openCloudTaskForm\(type\)/.test(requests) && /openCloudTaskForm\(type\);/.test(requests),
    'the loan/guarantor tiles must open the real editor');
  return 'party identity reaches the modules';
});

check('એડમિનની ટાઇલનો આંકડો જાતે અપડેટ થાય', () => {
  assert(/function scheduleAdminInboxCount\(\)/.test(requests), 'the count needs a scheduler');
  assert(/now - inboxCountAt < 30000/.test(requests), 'it must be throttled');
  assert(/scheduleAdminInboxCount\(\);/.test(requests), 'the mount tick must call it, so a waiting Party is seen');
  return 'badge refreshes';
});

check('સંદેશા ટાઇલ હવે ફોર્મ નહીં, વાતચીત ખોલે', () => {
  assert(!/data-ns-task="messages"\]'\)/.test(requests) || !/showPartyForm\(\);\s*\},true\);/.test(requests),
    'the tile must not be hijacked into the request form any more');
  assert(!/event\.stopImmediatePropagation\(\);showPartyForm\(\);/.test(requests),
    'the old click interception must be gone');
  return 'conversation opens';
});

check('દરેક ના પાડવાનું કારણ ગુજરાતીમાં કહેવાય', () => {
  const cloud = read('site/party-cloud.js');
  assert(/var PARTY_ERRORS = \[/.test(cloud), 'the refusal table must exist');
  assert(/window\.aymPartyErrorText = friendly;/.test(cloud), 'and be reachable by the page');
  ['submitPartyRequest=', 'submitPartyForm=', 'updatePartyProfile='].forEach((fn) => {
    const at = cloud.indexOf(fn);
    const end = cloud.indexOf('\n    };', at);
    assert(at > 0 && end > at, fn + ' must exist');
    assert(cloud.slice(at, end).includes('friendly('), fn + ' must answer in Gujarati, not in the database\'s English');
  });
  assert(/aymPartyErrorText\(aymRegMsg\)/.test(tnSrc), 'registration refusals too');
  return 'every refusal speaks Gujarati';
});

check('લોન/જામીન અરજી પહેલાં જ ચકાસાય — સર્વર સુધી ખોટી અરજી ન જાય', () => {
  assert(/loanDigits\.length < 10 \|\| loanDigits\.length > 13/.test(requests), 'a 10 digit mobile, checked here');
  assert(/loanGuarantors\.length !== requiredGuarantors/.test(requests), 'guarantor count must match the slab, checked here');
  assert(/payload\.purpose\.length > 500/.test(requests), 'reason length is checked here too');
  assert(/if \(text\.length < 2\)/.test(html), 'a one character message is refused before it leaves the phone');
  return 'checked on the phone';
});

check('પાર્ટીનું ભરેલું લોન ફોર્મ ખરેખર એડમિન સુધી જાય', () => {
  /* the interceptor read collectLoanFormFromUI off window, but the ledger never
     put it there - so every Party application died on the phone with "લોન ફોર્મ
     તૈયાર નથી" and the Admin's inbox stayed empty */
  assert(/window\.collectLoanFormFromUI = LedgerFeatures\.loanForms\.collectLoanFormFromUI;/.test(html),
    'the loan form must be readable by the Party module');
  assert(/window\.collectGcFormFromUI = LedgerFeatures\.guarantors\.collectGcFormFromUI;/.test(html),
    'and the guarantor form too');
  assert(/window\.aymprSendLoanApplication = function/.test(requests), 'one place builds and sends a loan application');
  const submit = html.slice(html.indexOf('LedgerFeatures.loanForms.submitLoanForm = function ()'), html.indexOf('LedgerFeatures.loanForms.submitLoanForm = function ()') + 700);
  assert(submit.includes('aymprIsCloudParty'), 'and the ledger save itself refuses to keep a Party form on the phone');
  const gc = html.slice(html.indexOf('LedgerFeatures.guarantors.saveGuarantorChangeForm = function ()'), html.indexOf('LedgerFeatures.guarantors.saveGuarantorChangeForm = function ()') + 700);
  assert(gc.includes('aymprIsCloudParty'), 'same for a guarantor change');
  return 'the Admin receives it';
});

check('એડમિને અરજી ખોલે ત્યારે ભરેલું ફોર્મ મળે — ભૂલ વગર', () => {
  /* the prefill read window.loadLoanFormIntoUI, which the ledger never exported,
     and it matched the slab against LOAN_PLANS, which the Party file cannot see:
     the form opened empty and its own save answered "લોન સ્લેબ પસંદ કરો" */
  assert(/window\.loadLoanFormIntoUI = LedgerFeatures\.loanForms\.loadLoanFormIntoUI;/.test(html),
    'the ledger must lend its form filler');
  assert(/window\.aymLoanPlanIndexForAmount = function/.test(html), 'and its slab lookup, which LOAN_PLANS cannot provide');
  assert(/window\.aymLoanPlanIndexForAmount/.test(requests), 'the Party file must ask for it');
  assert(/borrowerName: firstText\(row\.party_name, d\.applicant_name, d\.borrower_name\)/.test(requests),
    'the applicant is the Party who applied, not a blank the Admin may fill with a new name');
  assert(/editor\.applicantName = firstText\(d\.applicant_name, fd\.applicantName, row\.party_name\)/.test(requests),
    'same for a guarantor change');
  assert(!/typeof window\.loadLoanFormIntoUI === 'function'\) window\.loadLoanFormIntoUI/.test(requests) ||
    /પેજ ફરી ખોલો/.test(requests), 'and a missing filler is said out loud, not swallowed');
  return 'the form arrives filled';
});

check('પાર્ટી પોતાની મોકલેલી અરજી ડેસબોર્ડ પર જ જુએ, અને નિર્ણય કોણે કર્યો એ પણ', () => {
  assert(/if \(window\.aymPartyReadOnlyCloud\) html \+= nsTaskTile\('myForms'/.test(tnSrc), 'the dashboard has a tile for his own applications');
  assert(/act === 'myForms'.*showMyStatus/.test(tnSrc), 'and the tile opens that list');
  const deliver = requests.slice(requests.indexOf('window.aymprDeliverPartyForm = function'), requests.indexOf('Never run the local Admin ledger save'));
  assert(deliver.includes('showPartyMyStatus()'), 'a form just sent must land on the list, not on a silent home screen');
  const cloud = read('site/party-cloud.js');
  assert(/f\.reviewed_at \? '<div class="aympr-meta">નિર્ણય: '/.test(requests), 'the Party reads who decided and when');
  assert(/reviewed_by_name,reviewed_at/.test(cloud), 'the name and time ride on his own rows too');
  const reviewer = cloud.slice(cloud.indexOf('api.listReviewForms='), cloud.indexOf('api.decideReviewForm='));
  assert(/form_type=in\.\(loan_application,guarantor_change\)/.test(reviewer), 'a reviewer sees applications, not every row of the form table');
  assert(/છેલ્લો નિર્ણય: /.test(requests), 'the Admin sees a decision the reviewer already took');
  return 'his own list, and who decided';
});

check('એડમિન પોતાના ભરોસાપાત્ર સભ્યને અરજી ચકાસવાની સત્તા આપી શકે', () => {
  const sql = read('supabase/migrations/202612050003_aym_party_form_reviewers.sql');
  assert(/add column if not exists can_review boolean not null default false/.test(sql), 'the flag lives on the membership');
  assert(/create policy aym_party_forms_reviewer_read/.test(sql) && /create policy aym_party_forms_reviewer_decide/.test(sql),
    'and it is what opens the applications');
  assert(/create or replace function public\.aym_set_party_reviewer/.test(sql), 'the Admin appoints and withdraws');
  assert(/new\.reviewed_by := \(select auth\.uid\(\)\)/.test(sql), 'the decision stamps who made it, from the token, not from the client');
  assert(!/policy aym_cloud_ledger/.test(sql), 'the ledger is not touched: a reviewer still cannot read the books');
  const cloud = read('site/party-cloud.js');
  ['myReviewScope=', 'listReviewForms=', 'decideReviewForm=', 'listReviewers=', 'setPartyReviewer='].forEach((fn) => {
    assert(cloud.includes('api.' + fn), fn + ' must exist');
  });
  assert(/window\.aymReviewerOpen = showReviewerInbox;/.test(requests), 'and the reviewer gets a screen');
  assert(/if \(window\.aymPartyCanReview\) html \+= nsTaskTile\('reviewForms'/.test(tnSrc), 'the tile appears only when the server said so');
  assert(/aymReviewerRightsBtn/.test(requests) && /reviewerBtn\.onclick = showReviewerAdmin/.test(requests), 'the Admin has the appointment screen from Settings');
  const screen = requests.slice(requests.indexOf('async function showReviewerInbox('), requests.indexOf('window.aymReviewerOpen = showReviewerInbox;'));
  assert(!screen.includes('openApplicationInLedger'), 'a reviewer decides; the ledger entry stays the Admin\'s work');
  assert(screen.includes('લોનની એન્ટ્રી એડમિન'), 'and the screen says exactly that');
  return 'reviewer appointed and limited';
});

check('એક અરજી બગડે તો આખું એડમિન ફોર્મ ખાલી ન થાય', () => {
  const list = requests.slice(requests.indexOf('async function showAdminForms('), requests.indexOf('function makeInviteToken('));
  assert(list.includes('catch(rowError)'), 'each application is read on its own');
  assert(list.includes('આ અરજી વાંચી શકાઈ નહીં'), 'and the one that failed says so instead of vanishing');
  return 'isolated';
});

check('એડમિનને ખબર પડે કે કેટલી અરજી બાકી છે', () => {
  const menu = requests.slice(requests.indexOf('async function refreshAdminInboxCount('), requests.indexOf('function mount()'));
  assert(menu.includes('countAdminPartyInbox'), 'the count refresh asks for the waiting counts');
  assert(menu.includes('aymAdminFormsCount') && menu.includes('aymAdminRequestsCount'), 'and publishes the split counts the two tiles paint');
  return 'counted';
});

check('લોન અરજી ટાઇલ યાદી નહીં, સીધું ફોર્મ ખોલે', () => {
  const body = requests.slice(requests.indexOf("if (type === 'loan_application') {"), requests.indexOf("} else if (type === 'guarantor_change')"));
  assert(body.includes("window.startNewLoanForm"), 'the tile must open the editor, not the empty list');
  return 'editor opens';
});

check('નવી પાર્ટીને લખવાનો હક પણ મળે', () => {
  const sql = read('supabase/migrations/202612050002_aym_party_registration_membership.sql');
  assert(/insert into public\.aym_org_members/.test(sql), 'registration must write the membership the write functions demand');
  assert(/on conflict \(organization_id, auth_user_id\) do update/.test(sql), 'and be idempotent');
  assert(/where m\.role = 'party'/.test(sql), 'an Admin row is never turned into a Party row');
  assert(/join auth\.users u on lower\(btrim\(u\.email\)\) = lower\(btrim\(pp\.email\)\)/.test(sql), 'parties registered before the fix are repaired too');
  return 'read and write';
});

check('મંજૂરી પડતાં જ લેજર ફોર્મ જાતે ખૂલે — બે મેનુમાં અરજી શોધવી ન પડે', () => {
  assert(/\bopenLedgerAfterApproval\(r,select\.value\)/.test(requests), 'saving the status must hand over to the ledger');
  const body = requests.slice(requests.indexOf('function openLedgerAfterApproval('), requests.indexOf('window.aymprLoanBooked'));
  assert(/row\.form_type !== 'loan_application' \|\| status !== 'approved'/.test(body), 'only an approved loan application opens it');
  assert(/openApplicationInLedger\(approved\)/.test(body), 'and it opens the prefilled form, not an empty list');
  return 'one approval, one form';
});

check('લોન લેજરમાં ઉમેરાય એટલે પાર્ટીની અરજી પોતે એ વાત કહે', () => {
  assert(/window\.aymprLoanBooked\(prep\.partyId, \{ amount: amount, comNo: form\.comNo/.test(html),
    'accepting the loan must reach the application the Party is watching');
  assert(/formId: form\.cloudFormId/.test(html),
    'and it must name that one application, so a legacy duplicate is not rewritten');
  const body = requests.slice(requests.indexOf('window.aymprLoanBooked = async function'), requests.indexOf('function openApplicationInLedger'));
  assert(body.includes("f.status !== 'approved'"), 'only an approved application is closed');
  assert(body.includes('લેજરમાં ઉમેરાઈ'), 'and it says so in Gujarati');
  assert(body.includes('updateAdminPartyForm'), 'written through the guarded admin path');
  return 'the Party is told';
});

check('સ્થિતિ “પૂર્ણ” પણ પાર્ટીને દેખાય', () => {
  assert(/resolved: 'પૂર્ણ'/.test(html), 'the Admin can close a request; the Party must see what that means');
  return 'resolved shown';
});

check('root અને site — બંને પાનાં/મોડ્યુલ એક જ', () => {
  assert(rootHtml === html, 'index.html and site/index.html must stay identical');
  assert(read('party-requests.js') === requests, 'party-requests.js and site/party-requests.js must stay identical');
  return 'identical';
});

check('package.json આ ફાઇલ npm test માં ચલાવે છે', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(String((pkg.scripts && (pkg.scripts['test:all'] || pkg.scripts.test)) || '').includes('party-admin-chat.test.cjs'),
    'npm test does not run tools/party-admin-chat.test.cjs');
  return 'wired into npm test';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' Party↔Admin chat check(s) failed');
  process.exit(1);
}
console.log('PASS: the Party writes, the Admin reads — in the same conversation');
