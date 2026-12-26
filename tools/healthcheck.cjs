const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const rawHtml = fs.readFileSync('site/index.html', 'utf8');
assert.match(rawHtml, /<script id="registry" src="\.\/modules\/registry\.js"><\/script>/, 'registry module must stay wired into site/index.html');
const html = rawHtml.replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync('site/modules/registry.js', 'utf8') + '</script>');
const pageCss = html + '\n' + fs.readdirSync('site/modules').filter(f => f.endsWith('.css')).map(f => fs.readFileSync('site/modules/' + f, 'utf8')).join('\n');
/* ns2026-topnav block moved into modules/ns2026-topnav-js.js (monolith
   extraction slice 19): assert the wiring, then check page + module — the
   same content set the single html source had. */
assert(html.includes('<script id="ns2026-topnav-js" src="./modules/ns2026-topnav-js.js"></script>'), 'ns2026-topnav module must stay wired into the page');
if(!html.includes('<script id="aymplScript" src="./modules/aymplScript.js"></script>')) throw new Error('aymplScript module must stay wired into the page');
if(!html.includes('<script id="aym124-js" src="./modules/aym124.js"></script>')) throw new Error('aym124 module must stay wired into the page');
const tnSrc = html + '\n' + fs.readFileSync('site/modules/ns2026-topnav-js.js', 'utf8') + '\n' + fs.readFileSync('site/modules/aympoScript.js', 'utf8') + '\n' + fs.readFileSync('site/modules/aymplScript.js', 'utf8') + '\n' + fs.readFileSync('site/modules/aym124.js', 'utf8');
if(!html.includes('<script id="aympoScript" src="./modules/aympoScript.js"></script>')) throw new Error('aympoScript module must stay wired into the page');

/* CSP પછી markup પર handler નહીં, ફક્ત `data-aym-*` આઈડી છે — એટલે "આ element શું કરે છે"
   પૂછવા માટે એક જ સાધન (બંને સ્વરૂપ સમજે છે, જૂનું `onclick=` પણ). */
const handlers = require('./html-handlers.cjs');
const ayHandlerTable = handlers.handlersTable(html + '\n' + fs.readFileSync('site/modules/delegated-events-i18n.js', 'utf8'));
let count = 0;
for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
  if (/type=["']application\/json/.test(match[1])) JSON.parse(match[2]);
  else if (match[2].trim()) { new vm.Script(match[2], { filename: `inline-${++count}.js` }); }
}
new vm.Script(fs.readFileSync('site/sw.js', 'utf8'));
new vm.Script(fs.readFileSync('site/party-cloud.js', 'utf8'));
new vm.Script(fs.readFileSync('site/party-mobile-email-login.js', 'utf8'));
new vm.Script(fs.readFileSync('site/admin-account-recovery.js', 'utf8'));
new vm.Script(fs.readFileSync('site/party-requests.js', 'utf8'));
new vm.Script(fs.readFileSync('site/push-notify.js', 'utf8'));
const manifest = JSON.parse(fs.readFileSync('site/manifest.json', 'utf8'));
JSON.parse(fs.readFileSync('site/licensing-config.json', 'utf8'));
for (const icon of manifest.icons) assert.ok(fs.existsSync('site/' + icon.src));
const bugfixJs=fs.readFileSync('site/modules/aym-bugfix-pack.js','utf8');
const dataCheckUi = bugfixJs.slice(bugfixJs.indexOf('window.aymRunDataCheck = function () {'), bugfixJs.indexOf('window.aymClearLog = function ()'));
assert.ok(dataCheckUi.length > 0, 'data-check and diagnostic-log UI functions must exist');
assert.ok(!/\.style\.(?:display|background|color|border)\s*=/.test(dataCheckUi), 'diagnostic UI state must use classes, not runtime style mutations');
assert.ok(html.includes('class="aym-data-check-box is-hidden"') && html.includes('class="aym-error-log-box is-hidden"'), 'diagnostic panels must start hidden through a class');
for (const selector of ['.aym-data-check-box.is-success', '.aym-data-check-box.is-warning', '.aym-data-check-box.is-error', '.aym-error-log-box', '.is-hidden']) {
  assert.ok(pageCss.includes(selector), 'diagnostic UI stylesheet selector missing: ' + selector);
}
assert.match(html, /name="viewport"[^>]*width=device-width/i, 'responsive viewport metadata is required');
assert.match(html, /admin-account-recovery\.js\?v=admin-recovery-8/, 'Admin account recovery must load on the login page');
assert.match(fs.readFileSync('site/admin-account-recovery.js', 'utf8'), /await supabaseEnsureAdmin\(\)/, 'Admin recovery must use the protected organization membership check');
const recoverySource = fs.readFileSync('site/admin-account-recovery.js', 'utf8');
assert.match(recoverySource, /if \(links\) links\.appendChild\(button\);\n      else login\.appendChild\(button\);/,
  'Admin recovery is the LAST option in the help row (after the Party password recovery link, Need help? and Forgot password?) — a box above LOG IN made the single-door card look like a second login');
assert.ok(!/login\.insertBefore\(button, submit\)/.test(recoverySource), 'the recovery control must not be re-parented above the submit button again');
assert.match(fs.readFileSync('site/admin-account-recovery.js', 'utf8'), /Object\.assign\(cloudCfg, value\)/, 'Admin recovery must update the live cloud config as well as persisted settings');
assert.match(fs.readFileSync('site/admin-account-recovery.js', 'utf8'), /cfg\.autoSync = previousAutoSync/, 'Failed Admin recovery must restore the prior Auto Sync setting');
assert.match(fs.readFileSync('site/admin-account-recovery.js', 'utf8'), /main” sync key[\s\S]*?Sync Now/, 'Missing snapshot error must provide concrete recovery instructions');
assert.match(fs.readFileSync('site/sw.js', 'utf8'), /'\.\/admin-account-recovery\.js'/, 'Admin recovery must be included in the offline app shell');
assert.match(tnSrc, /party_invite/, 'invite registration entry point is required');
assert.match(tnSrc, /registerPartyByInvite/, 'verified Party registration API is required');
assert.match(tnSrc, /completeInviteRegistration/, 'verified Party password setup is required');
assert.match(fs.readFileSync('site/party-cloud.js', 'utf8'), /party-requests\.js\?v=party-request-live-\d+/, 'request UI cache version must be explicit for the Admin inbox-tile build');
assert.match(html, /party-cloud\.js\?v=party-chat-cas-\d+/, 'the Party side-car carries the phone notices too now, so a browser must not reuse a stale copy of it');
assert.match(html, /push-notify\.js\?v=push-notify-1/, 'a second script tag is not the whole job: it needs its own explicit version, or an updated deploy stays invisible to a cached page');
assert.match(tnSrc, /existingSession&&existingSession\.role!=='party'/, 'Party session restore must refresh the latest cloud ledger while preserving Admin sessions');
assert.match(html, /aym_org_members\?select=organization_id,role,is_active[\s\S]*?role=eq\.admin/, 'Admin authorization must require active organization Admin membership');
assert.match(html, /new URLSearchParams\(location\.search\)\.get\('login'\) === 'party' \? null : load\(S\.session, null\)/, 'public Party QR route must not resume a locally cached Admin session');
assert.match(fs.readFileSync('site/party-mobile-email-login.js', 'utf8'), /function clearLocalLedgerSession\(\)\{try\{localStorage\.removeItem\('fm_session_v1'\)/, 'successful Party login must clear stale local ledger sessions');
assert.match(fs.readFileSync('site/party-mobile-email-login.js', 'utf8'), /if\(!clearLocalLedgerSession\(\)\)throw new Error\('party_session_storage_failed'\);/, 'Party login must check removal of the stale local ledger session');
assert.match(fs.readFileSync('site/party-mobile-email-login.js', 'utf8'), /var savedAuth=\{access_token:auth\.access_token,refresh_token:auth\.refresh_token[\s\S]{0,700}if\(!partyAuthWrite\(savedAuth\)\)throw new Error\('party_session_storage_failed'\);/, 'Party login must save and verify its cloud session for reload');
assert.match(fs.readFileSync('site/party-mobile-email-login.js', 'utf8'), /if\(!partyAuthWrite\(savedAuth\)\)[\s\S]{0,700}localStorage\.setItem\('aym_login_door_v1','party'\)/, 'a Party login must also say which door this browser is behind, or the Admin page will adopt the Party session again');
assert.match(fs.readFileSync('site/party-cloud.js', 'utf8'), /cache:'no-store'/, 'Party ledger projection must be fetched fresh from the network');
const partyErrorStart = tnSrc.indexOf('function err(msg)');
const partyErrorEnd = tnSrc.indexOf('function ok(msg)', partyErrorStart);
const partyErrorRenderer = partyErrorStart >= 0 && partyErrorEnd > partyErrorStart ? tnSrc.slice(partyErrorStart, partyErrorEnd) : '';
assert.match(partyErrorRenderer, /text\.textContent\s*=/, 'Party server errors must render as text, not executable HTML');
assert.ok(!partyErrorRenderer.includes('innerHTML'), 'Party error rendering must not reintroduce an HTML sink');
assert.match(tnSrc, /loginLink\.addEventListener\('click'[\s\S]{0,300}AYMPartyPasswordLogin\.open/, 'the existing-account login action must open the current Party login flow');
assert.match(tnSrc, /resetLink\.addEventListener\('click'[\s\S]{0,200}stepForgot/, 'the existing-account reset action must start the password reset flow');
const partyLoginSource = fs.readFileSync('site/party-mobile-email-login.js', 'utf8');
assert.match(partyLoginSource, /if\(!install\(\)\)[\s\S]{0,300}attempts>=40/, 'Party login installation retries must be bounded');
assert.ok(!/install\(\);setInterval\(/.test(partyLoginSource), 'Party login must not poll the installer forever');
assert.ok(!/window\.open\((?:waUrl|apk),\s*'_blank'\)/.test(html), 'external tabs must not retain opener access');
assert.ok(html.indexOf("usernameField.type = 'text'") > 0, 'the single identity field stays a text box, so a username or a mobile number both fit');
assert.match(html, /window\.AYMPartyPasswordLogin\.login\(mobile, pw/, 'Party login must submit inline without opening a login dialog');
/* one door (v1.2.121) with one identity field (v1.2.122): the card asks for the mobile or the
   username plus the password and resolves the role
   itself, so there is no Admin/Party tab left to click into the wrong one */
assert.ok(!/<button class="login-tab/.test(html), 'the login card must not offer two doors again');
assert.ok(!/id="loginMobile"/.test(html), 'the card asks for an identity once: no second mobile field next to the username field');
assert.ok(html.indexOf('id="loginUsernameLabelText" data-aym-login-copy="usernameMobile"') > 0, 'the one identity field is labelled email, mobile or username');
/* COPY/painter/fitter live in modules/login-language-qr.js since monolith
   extraction slice 10 — assert the wiring, then check the module source. */
assert.ok(html.includes('<script id="aym-login-language-qr-js-v1-2-56" src="./modules/login-language-qr.js">'),
  'login-language-qr module must stay wired into the page');
const loginQrSource=fs.readFileSync('site/modules/login-language-qr.js','utf8');
assert.ok(loginQrSource.indexOf("COPY.en.usernameMobile='EMAIL / MOBILE / USERNAME'") > 0, 'the one identity label names every shape of identity (email, mobile, username), never a door');
assert.ok(html.indexOf('id="partyOtpLoginBtn"') < 0, 'no hidden second login control may sit on the card, or the old wording comes back on inspect');
assert.ok(!/buttonCopy = isPartyLogin \? 'partyLoginButton'/.test(html), 'the submit button stays "લોગિન કરો" for both doors');
assert.ok(!/passwordCopy = isPartyLogin/.test(html) && !/copyKey = isPartyLogin/.test(html), 'labels do not flip to Party wording under one door');
assert.match(html, /x\.role === 'admin' && byKey\(x\)/, 'the login resolves the Admin door from the account, not from a tab');
assert.match(html, /localStorage\.setItem\('aym_login_door_v1', u\.role === 'admin' \? 'admin' : 'party'\)/, 'every successful login records its door');
assert.match(tnSrc, /if\(localStorage\.getItem\('aym_login_door_v1'\)==='admin'\)return Promise\.resolve\(false\);/, 'a Party restore must refuse to run behind an Admin door');
assert.match(html, /currentSession && currentSession\.role === 'party'/, 'log-out must follow the session role, not a page flag');
const partyPasswordAuth = fs.readFileSync('supabase/functions/party-password-auth/index.ts', 'utf8');
assert.match(partyPasswordAuth, /findTarget\(url, serviceKey, mobile\)/, 'Party password login must resolve the registered mobile server-side');
assert.match(partyPasswordAuth, /findTargetByEmail\(url, serviceKey, email\)/, 'the Party email/password screen must resolve a unique registered email server-side');
assert.match(partyPasswordAuth, /if \(!mobile && targets\.length !== 1\)/, 'shared Party email addresses must not select an arbitrary account');
/* The pagebar relocation guard moved into
   modules/aym-pagebar-actions.js (monolith extraction slice 7): assert the
   wiring, then match the module source. */
assert.ok(html.includes('<script id="aym-pagebar-actions-v1-2-26" src="./modules/aym-pagebar-actions.js">'),
  'aym-pagebar-actions module must stay wired into the page');
assert.match(fs.readFileSync('site/modules/aym-pagebar-actions.js', 'utf8'), /if \(editor && ownerIsEditor\) continue;/, 'full-screen Party form actions must remain inside the editor overlay');
assert.match(html, /ફોટો અહીં અપલોડ કરો/, 'loan photo upload instructions must use the correct Gujarati label');
/* The declaration's aymTranslate wiring moved into
   modules/aym-loan-fixpack.js (monolith extraction slice 16). */
assert.match(fs.readFileSync('site/modules/aym-loan-fixpack.js','utf8'), /if \(node\) node\.textContent = typeof window\.aymTranslate === 'function' \? window\.aymTranslate\(value\) : value;/, 'dynamic guarantor declaration text must follow the selected language');
/* The English-declaration subject fix moved into modules/aym-loan-fixpack.js. */
assert.ok(fs.readFileSync('site/modules/aym-loan-fixpack.js','utf8').includes('guarantorDeclaration.firstChild.nodeValue = guarantorDeclaration.firstChild.nodeValue.replace('), 'English guarantor declaration must avoid a duplicated subject');
const v113Source = fs.readFileSync('site/modules/aym-v113.js', 'utf8');
const appSource = `${html}\n${v113Source}`;
assert.ok(v113Source.includes("DICT.en['આથી'] = 'Hereby,';") && v113Source.includes("DICT.en['અમો જણાવેલ બંને જામીનદાર'] = 'the two named guarantors';"), 'initial English translation must render the assembled guarantor declaration coherently');
assert.ok(html.includes('id="navAvailableGuarantors"') && html.includes('id="viewAvailableGuarantors"') && html.includes('id="availGcResults"') && html.includes('data-avail-select-party='), 'Available Guarantors must be a selectable standalone task under Form');
assert.ok(tnSrc.includes("var sig = role + '|party-tasks-v5|' + (window.aymPartyCanReview ? 'review|' : '') + items.map(function(i){ return i.id + ':' + i.label; }).join('|');"), 'Party task tiles must invalidate stale markup when their task list changes');
assert.ok(!fs.readFileSync('site/party-requests.js', 'utf8').includes("querySelectorAll('[data-ns-task=\"availableGuarantors\"]')"), 'Party request UI must not reference a removed standalone Available Guarantors task');
assert.ok(tnSrc.includes("['fabAddEntry'].forEach(function(id){var el=q('#'+id);if(el)el.classList.add('is-hidden');});"), 'read-only Party portal must hide only the write path');
assert.ok(!html.includes("'navMessages','navGuarantorChange','fabAddEntry'") && html.includes("'navHome', 'navEntries', 'navMessages', 'navLoanForm', 'navAvailableGuarantors', 'navGuarantorChange'"), 'read-only Party and Viewer navigation exposes the Form task alongside loan and guarantor forms');
assert.match(html, /LedgerFeatures\.guarantors\.getGuarantorPool = function/, 'guarantor pool must exist so the Party view has candidates');
assert.ok(!/getFilteredParties\(\)\.filter\(p => !\//.test(html), 'no name-script filter may hide Gujarati parties from the guarantor list');
assert.match(html, /window\.aymGuarantorDirectory/, 'Cloud Party guarantor directory must be read from the projection');
assert.match(tnSrc, /function applyPartyProjection\(data\)\{/, 'Party projection must hydrate in one place');
assert.match(html, /__aymPartySent/, 'unsent Party replies must survive a live pull');
assert.match(html, /deliveredVia: 'party-request'/, 'Cloud Party message replies must use the secured request RPC');
assert.match(v113Source, /window\.aymStampUpdatedScan = function/, 'updatedAt must be stamped on every local write');
assert.match(tnSrc, /if \(!nsInCloudPersist && typeof window\.aymStampUpdatedScan === 'function'\)/, 'cloud-applied data must not be re-stamped as a local edit');
assert.ok(html.includes("const source = !$('#profileModal').classList.contains('is-hidden') ? 'profile'"), 'profile save must read only the visible editor using class-based visibility');
assert.match(html, /window\.AYMPO\.changePartyPassword\(newPw\)/, 'Party profile save must be able to change the cloud password');
assert.match(fs.readFileSync('site/party-requests.js', 'utf8'), /loanRecordId: form\.loanRecordId \|\| ''/, 'guarantor request must carry the loan identity');
assert.match(fs.readFileSync('site/party-requests.js', 'utf8'), /function openApplicationInLedger\(row\)/, 'Admin must be able to open a Party application in the ledger form');
assert.match(fs.readFileSync('site/party-requests.js', 'utf8'), /async function refreshAdminInboxCount\(\)/, 'Admin inbox badge must refresh after a status save');
assert.ok(fs.existsSync('supabase/migrations/202611280003_aym_party_portal_complete_fields.sql'), 'Party portal complete-field migration must exist');
const portalSql = fs.readFileSync('supabase/migrations/202611280003_aym_party_portal_complete_fields.sql', 'utf8');
for (const field of ['remarks', 'voucherNo', 'linkedRecordId', 'guarantors', 'installmentAmount', 'payments', 'messages', 'guarantorChangeForms', 'guarantorDirectory', 'loanPlans']) {
  assert.ok(portalSql.includes(`'${field}'`), `Party projection must carry ${field}`);
}
assert.ok(!/\$\$;[\s\S]*aym_pick_fields\(p, array\[[^\]]*'password'/.test(portalSql), 'Party projection must never publish credentials');
assert.match(fs.readFileSync('site/party-requests.js', 'utf8'), /var gcDelete = document\.getElementById\('btnGcDelete'\);\s*if \(gcDelete\) gcDelete\.classList\.add\('is-hidden'\);/, 'a Party device must not offer to delete a projection row');
assert.match(fs.readFileSync('site/party-requests.js', 'utf8'), /ensurePartyFormActions\(\);\s*\/\*[\s\S]*?\*\/\s*refreshPartyFormActions\(\);/, 'Party form action labels must be re-applied on every mount tick');
for (const field of ['moduleRecords', 'guarantorDirectory', 'reportColSettings', 'loanTerms', 'guarantorTerms', 'logoSettings']) {
  assert.ok(portalSql.includes(`'${field}'`), `Party projection must publish ${field}`);
}
const aggOrderings = (portalSql.match(/\]\s*\)\s*order by nullif\(/g) || []).length;
assert.ok(aggOrderings >= 4, `each projected array must order inside jsonb_agg (${aggOrderings} found)`);
assert.ok(!/array\[[^\]]*\]\s*\n\s*order by/.test(portalSql), 'a bare ORDER BY after aym_pick_fields aborts the snapshot trigger');
const partyTest = fs.readFileSync('supabase/tests/party-portal.sql', 'utf8');
assert.match(partyTest, /insert into public\.aym_org_members\(organization_id,auth_user_id,role,party_ref,is_active\)/, 'the Party SQL test must grant the membership its own policy requires');
assert.match(partyTest, /Directory must keep a clean member selectable/, 'the Party SQL test must pin guarantor directory availability rules');
for (const readmeFile of ['README-GU.md', 'site/README-GU.md']) {
  assert.match(fs.readFileSync(readmeFile, 'utf8'), /supabase\/tests\/party-portal\.sql/, `${readmeFile} must document the Party projection SQL test`);
}
/* The guarantor declaration lives in modules/aym-loan-fixpack.js since
   monolith extraction slice 16. */
assert.match(fs.readFileSync('site/modules/aym-loan-fixpack.js','utf8'), /અમો બંને જામીનદારોએ અન્સાર યુવા મંડળની લોનની શરતો વાંચીને સમજીને લોન લેનારના જામીન થઈએ છીએ': 'we, the two guarantors/, 'two-guarantor English declaration must be translated as one complete sentence');
assert.match(html, /const fallbackMobile = user\.username && String\(user\.username\)\.indexOf\('@'\) < 0 \? user\.username : '';/, 'Party email usernames must not appear in the mobile field');
const migration = fs.readFileSync('supabase/migrations/202611140002_party_invite_self_registration.sql', 'utf8');
assert.match(migration, /security definer/i, 'registration RPC must enforce server-side authorization');
assert.match(migration, /aym_verified_email\(\)/i, 'registration RPC must require verified email');
assert.match(migration, /use_count<1/, 'each invite must be single use');
console.log(`PASS: ${count} JavaScript blocks, all JavaScript modules, responsive metadata, invite flow and manifest assets`);

// Exercise actual app functions with isolated storage and HTTP responses.
function appFunction(name) {
  const start = html.indexOf(`LedgerFeatures.cloud.${name} = `);
  assert.ok(start >= 0, name);
  const end = html.indexOf('\n};', start);
  return html.slice(start, end + 3);
}
async function regression() {
  const requests = [];
  let reply = { ok: true, json: async () => [{ updated_at: 'new' }] };
  const c = {
    LedgerFeatures: { cloud: {} }, window: {},
    cloudCfg: { supabaseAnonKey: 'new-key', supabaseSyncKey: 'main' },
    localStorage: { getItem: () => null },
    supabaseBaseUrl: () => 'https://new.example',
    supabaseEnsureAdmin: async () => ({ organizationId: 'org', user: { id: 'user' } }),
    supabaseHeaders: () => ({}),
    fetch: async (url, options) => {
      requests.push({ url, ...options });
      if (String(url).includes('/aym_ledger_reset_epochs?')) return { ok: true, json: async () => [] };
      return reply;
    }
  };
  vm.createContext(c);
  /* supabaseUpsert now resolves the row name first (a drifted name must never
     start a second empty row). The resolver is the shipped code; it resolves to
     the stored name here because this fake organization has no rows yet. */
  const resolverStart = html.indexOf('  var NS_SYNC_KEY_RE =');
  const resolverEnd = html.indexOf('LedgerFeatures.cloud.supabaseFetchRow = async function () {', resolverStart);
  assert.ok(resolverStart > 0 && resolverEnd > resolverStart, 'the sync-key resolver must stay extractable from site/index.html');
  vm.runInContext(html.slice(resolverStart, resolverEnd), c);
  vm.runInContext(appFunction('supabaseUpsert'), c);
  const save = c.LedgerFeatures.cloud.supabaseUpsert;
  /* The resolver reads before the write, and the write itself must still be the
     compare-and-swap PATCH — so the assertion is on the last write, not on the
     first request the function happens to make. */
  const lastWrite = () => requests.filter((r) => r.method === 'PATCH' || r.method === 'POST').at(-1);
  await save({ entries: [] }, '2026-11-09T00:00:00+00:00');
  assert.equal(lastWrite().method, 'PATCH');
  assert.ok(lastWrite().url.includes('updated_at=eq.2026-11-09T00%3A00%3A00%2B00%3A00'));
  assert.ok(/sync_key=eq\.main/.test(lastWrite().url), 'a PATCH must carry the resolved sync name in its filter');
  reply = { ok: true, json: async () => [] };
  await assert.rejects(save({}, 'stale'), e => e.syncConflict === true);
  reply = { ok: false, status: 409, json: async () => ({ code: '23505' }) };
  await assert.rejects(save({}, null), e => e.syncConflict === true);
  assert.equal(lastWrite().method, 'POST');
  reply = { ok: false, status: 403, json: async () => ({ message: 'denied' }) };
  await assert.rejects(save({}, 'old'), e => !e.syncConflict && e.message === 'denied');
  c.LedgerFeatures.cloud.supabaseAuthState = () => c.window.aymSupabaseLedgerAuth;
  c.LedgerFeatures.cloud.supabaseSessionKey = () => 'session';
  vm.runInContext(appFunction('supabaseLoadSession'), c);
  c.window.aymSupabaseLedgerAuth = { url: 'https://old.example', key: 'old-key' };
  assert.equal(c.LedgerFeatures.cloud.supabaseLoadSession(), null);
  const valid = { url: 'https://new.example', key: 'new-key', access_token: 'test' };
  c.window.aymSupabaseLedgerAuth = valid;
  assert.equal(c.LedgerFeatures.cloud.supabaseLoadSession(), valid);
  console.log('PASS: stale writes, first-write races, permission errors and project-scoped sessions');
}
regression().catch(error => { console.error(error); process.exitCode = 1; });

async function emailRegression(){
 const start=tnSrc.indexOf('  // Email-only Party verification.');
 const end=tnSrc.indexOf('  window.AYMPO = {',start);
 assert.ok(start>0&&end>start);
 const requests=[];const saved=new Map(),tab=new Map();
 const storage=map=>({setItem:(k,v)=>map.set(k,String(v)),getItem:k=>map.has(k)?map.get(k):null,removeItem:k=>map.delete(k)});
 const c={URL,URLSearchParams,Date,location:{href:'https://example.com/ledger/'},S:{},localStorage:storage(saved),sessionStorage:storage(tab),isEmail:s=>s.includes('@'),partyCandidateEmail:c=>c.user.email,normalizePhoneLoginMobile:()=>'+919000000000',btnBusy:()=>{},phoneAuthConfig:async()=>({}),phoneAuthRequest:async(cfg,path,payload)=>{requests.push({path,payload});return {};},loginText:en=>en,err:()=>{},esc:s=>s};
 c.nMail=s=>String(s||'').trim().toLowerCase();
 vm.createContext(c);vm.runInContext(tnSrc.slice(start,end),c);
 vm.runInContext('stepPhoneOtp = function(){};',c);
 await c.beginDualPartyOtp({user:{id:'party-user',role:'party',email:'party@example.com'},party:{id:'party'}},null);
 assert.equal(requests.length,1);assert.equal(requests[0].payload.email,'party@example.com');assert.ok(!('phone' in requests[0].payload));
 const auth={access_token:'x',refresh_token:'y',user:{id:'auth-p1',email:'party@example.com',email_confirmed_at:'2026-11-09'}};
 assert.equal(c.partyEmailIdentity(auth,'party@example.com'),true);
 assert.equal(c.partyEmailIdentity(auth,'other@example.com'),false);
 assert.equal(c.partyEmailIdentity({...auth,user:{email:'party@example.com'}},'party@example.com'),false);
 const state={entries:[{id:'private-admin-entry'}],messages:[{private:true}]};
 Object.assign(c,{window:{},setTimeout:()=>0,G:(k,fallback)=>Object.prototype.hasOwnProperty.call(state,k)?state[k]:fallback,SET:(k,v)=>{state[k]=v;return true;},savePhoneAuthSession:()=>{},close:()=>{},loginAs:(u,via)=>{assert.equal(u.role,'party');assert.equal(via,'Email Cloud');state.currentSession={userId:u.id,role:u.role,loggedAt:'2026-01-01T00:00:00Z'};},toast:()=>{},q:()=>null,call:()=>{}});
 let tx=null;
 c.beginPartyHandoff=()=>{tx={done:false};c.window.__aymSessionTransitionBlocked=true;return tx;};
 c.window.AYMSessionTransaction={
  active:()=>tx&&!tx.done?tx:null,
  run:(t,work)=>Promise.resolve().then(()=>work(t)).then(value=>{t.done=true;c.window.__aymSessionTransitionBlocked=false;return value;},error=>{t.done=true;c.window.__aymSessionTransitionBlocked=false;throw error;}),
  write:(store,key,value)=>{store.setItem(key,String(value));if(store.getItem(key)!==String(value))throw new Error('storage read-back failed');return true;},
  remove:(store,key)=>{store.removeItem(key);if(store.getItem(key)!==null)throw new Error('storage remove failed');return true;},
  copy:value=>value
 };
 c.S.email='party@example.com';c.S.phoneAuthConfig={url:'https://party.test',key:'key'};
 const row={organization_id:'org',sync_key:'main',party_ref:'p1',email:'party@example.com',data:{parties:[{id:'p1',name:'Own Party'}],entries:[{id:'own'}],users:[{role:'admin'}]}};
 await c.adoptPartyCloud(row,auth);
 assert.equal(state.entries.length,1);assert.equal(state.entries[0].id,'own');assert.equal(state.users[0].role,'party');assert.equal(state.messages.length,0);assert.equal(c.window.aymPartyReadOnlyCloud,true);
 await assert.rejects(c.adoptPartyCloud({...row,party_ref:'wrong'},auth),/identity mismatch/);
 console.log('PASS: email-only requests, verified-email identity matching, and awaited Party adoption');
}
emailRegression().catch(error=>{console.error(error);process.exitCode=1;});

for (const syncedFile of ['index.html', 'sw.js', 'party-cloud.js', 'party-requests.js', 'party-mobile-email-login.js', 'admin-account-recovery.js', 'licensing-config.json', 'manifest.json', 'push-notify.js']) {
  assert.equal(
    fs.readFileSync(syncedFile, 'utf8'),
    fs.readFileSync('site/' + syncedFile, 'utf8'),
    `root ${syncedFile} must stay in sync with site/${syncedFile}`
  );
}
assert.ok(bugfixJs.includes('window.aymServerFetch='), 'cross-origin and same-origin server API helper must be present');
assert.ok(html.includes("'/functions/v1/entry-sms'"), 'Supabase Entry SMS Edge Function integration must be present');
assert.ok(html.includes('id="loginRegisterPartyLink"'), 'Party login must display Mobile-First Party Registration link');
assert.match(fs.readFileSync('site/party-mobile-email-login.js', 'utf8'), /\/functions\/v1\/party-mobile-registration/, 'Party registration script must call party-mobile-registration Edge Function');
assert.match(fs.readFileSync('site/party-mobile-email-login.js', 'utf8'), /register:registerEntry/, 'Party login module must expose register() wizard');
assert.ok(fs.existsSync('supabase/migrations/202611280001_aym_party_mobile_self_registration.sql'), 'Party mobile self-registration SQL migration must exist');
assert.ok(fs.existsSync('supabase/migrations/202611280002_aym_fast_sync_and_party_status.sql'), 'Fast sync state & Party own-submission RLS migration must exist');
assert.ok(html.includes('window.aymOpenBackupDetailsModal = async function'), 'Latest Backup Details viewer must be present for Admin and Party');
assert.ok(html.includes('window.aymBuildLatestBackupObject = async function'), 'Live Cloud-first Backup builder must be present');
assert.match(fs.readFileSync('site/party-cloud.js', 'utf8'), /aym_my_party_sync_state/, 'Party portal must poll lightweight sync state RPC');
assert.ok(tnSrc.includes('/rest/v1/rpc/aym_admin_sync_state'), 'Admin must poll lightweight sync state RPC');
assert.ok(!html.includes("fetch('./api/auth/"), 'relative ./api/auth/ calls must not exist directly');
assert.ok(!html.includes("fetch('./api/sms/send'"), 'relative ./api/sms/send calls must not exist directly');
console.log('PASS: root/site parity, Party Mobile-First Registration, Supabase Entry SMS, and Server API URL resolution');

/* Join QR must appear where it was asked for: inside Settings → Cloud Sync.
   It used to hand off to a body-level modal, which read as "the QR went off to
   the main dashboard". The in-app "Scan Join QR" scanner is removed as well —
   the other phone's own camera opens the link, so no camera permission is needed. */
assert.ok(tnSrc.includes('id="nsJoinQrHost"'), 'the Join QR must render inside the Cloud Sync panel');
assert.match(tnSrc, /id="nsJoinQrBtn"[^>]*aria-expanded="false" aria-controls="nsJoinQrHost"/, 'Create Join QR must control the inline host');
assert.match(tnSrc, /getElementById\('nsJoinQrBtn'\);\s*\n\s*if \(qb\) qb\.addEventListener\('click', function\(\)\{ try \{ window\.aymJoinQrToggle\(\)/, 'the Create Join QR button must toggle the inline host instead of the dashboard modal');
assert.match(tnSrc, /window\.aymJoinQrRender = function\(\)\{[\s\S]{0,900}getElementById\('nsJoinQrImage'\)/, 'the Join QR must be drawn into the panel host');
for (const gone of ['nsJoinScanBtn', "openQrScanner('join')", 'qrJoinManualBlock', 'qrJoinManualInput', 'fmQrJoinManualPick', 'scanJoinLabel'])
  assert.ok(!html.includes(gone), `the in-app Join-QR scanner must be gone (${gone})`);
assert.ok(tnSrc.includes("if (!host) { try { if (typeof window.openJoinQr === 'function') window.openJoinQr(); }"), 'the modal may only stay as a fallback when Settings was never built');
console.log('PASS: Join QR stays inside Cloud Sync; in-app Join-QR scanner removed');

/* Admin's Party-request inbox is a tile in the Home task menu now. It used to be a
   fixed pill in the bottom-right corner (#aymPartyRequestButton), which covered the
   ledger cards and the dock on phones. The Party role still uses that pill, so the
   shared CSS must stay — only the Admin mount and its label may not come back. */
const partyUi = fs.readFileSync('site/party-requests.js', 'utf8');
assert.ok(!partyUi.includes('\ud83d\udce5'), 'the Admin pill label must not come back in the request UI');
assert.ok(!/document\.body\.appendChild\(button\)/.test(partyUi), 'Admin must never append the pill to the body again');
assert.match(partyUi, /var button = document\.getElementById\(buttonId\);\s*\n\s*if \(!isAdmin\) \{ if \(button\) button\.remove\(\); return; \}/,
  'a non-Admin role must not keep a cached pill');
assert.match(partyUi, /if \(button\) button\.remove\(\);\s*\n\s*nsPaintAdminInboxBadge\(\);/,
  'the Admin mount must drop a previously cached pill and paint the Home tile instead');
assert.ok(partyUi.includes("window.AYMPartyRequests.showAdminInbox = showAdminInbox;") && partyUi.includes("window.AYMPartyRequests.showAdminForms = showAdminForms;"),
  'both review screens must be callable from outside the module (the direct Home tiles)');
assert.ok(partyUi.includes('window.AYMPartyRequests.paintInboxBadge = nsPaintAdminInboxBadge;'),
  'the tile badge must be repaintable from the Cloud Sync peek');
assert.match(partyUi, /window\.aymAdminInboxCount = pending \+ open;\s*\n\s*window\.aymAdminFormsCount = pending;\s*\n\s*window\.aymAdminRequestsCount = open;\s*\n\s*mount\(\);\s*\n\s*nsPaintAdminInboxBadge\(\);/,
  'a refreshed inbox count must repaint the tile badge');
assert.ok(partyUi.includes("var buttonId = 'aymPartyRequestButton'"), 'the pill id is kept so a pill left by a cached build can be removed by id');
assert.ok(!partyUi.includes("'{position:fixed;z-index:9990;right:20px;bottom:92px"), 'the fixed-pill CSS must be gone with the pill');
assert.match(partyUi, /var cachedPill = document\.getElementById\(buttonId\);\s*\n\s*if \(cachedPill\) cachedPill\.remove\(\);/,
  'a Party mount must drop a pill left by a cached build instead of keeping it');
assert.ok(!/partyButton\.textContent/.test(partyUi), 'no role may label a corner pill any more');
assert.ok(tnSrc.includes("nsTaskTile('loanApplications', 'fa-file-lines', 'લોન અરજીઓ'") && tnSrc.includes("nsTaskTile('partyInbox', 'fa-comments', 'વિનંતીઓ'"),
  'the Admin Home task menu must carry the Party-request inbox tile');
assert.ok(tnSrc.includes("else if (act === 'loanApplications') { if (window.AYMPartyRequests && window.AYMPartyRequests.showAdminForms) window.AYMPartyRequests.showAdminForms(); }") && tnSrc.includes("else if (act === 'partyInbox') { if (window.AYMPartyRequests && window.AYMPartyRequests.showAdminInbox) window.AYMPartyRequests.showAdminInbox(); }"),
  'the Party-request tile must open the inbox');
assert.ok(tnSrc.includes("(act === 'messages' || act === 'loanApplications' || act === 'partyInbox' ? '<span class=\"ns-dock-badge is-hidden\" data-ns-task-badge"),
  'the inbox tile needs a badge slot for the waiting count');
assert.ok(tnSrc.includes("(act === 'myForms' ? '<span class=\"ns-dock-badge is-hidden\" data-ns-forms-badge></span>' : '')"),
  'the Party form count badge must start hidden with the shared class');
assert.match(tnSrc, /badge\.classList\.toggle\('is-hidden', n <= 0\)/, 'the inbox badges must use class-based visibility');
assert.match(tnSrc, /formsBadge\.classList\.toggle\('is-hidden', !nForms\)/, 'the application count badge must use class-based visibility');
assert.ok(tnSrc.includes('panel.querySelector(\'[data-ns-task="messages"] [data-ns-task-badge]\')'),
  'the unread-message badge must stay scoped to the messages tile');
assert.ok(pageCss.includes('.ns-task-tile.ns-task-alert{'), 'the inbox tile keeps the pill attention cue');
assert.match(tnSrc, /window\.aymAdminInboxCount = totalPending;\s*\n(?:\s*[^\n]*\n){0,3}\s*try \{ if \(window\.AYMPartyRequests && window\.AYMPartyRequests\.paintInboxBadge\)/,
  'the Cloud Sync peek must paint the tile count as soon as it knows it');
assert.ok(tnSrc.includes("'|i:' + nsInboxCount"), 'the Home grid must re-render when the waiting count changes');
console.log('PASS: Admin Party-request pill replaced by a Home task tile with the waiting count');

/* "પેજ ખોલીએ / રીફ્રેશ કરીએ તો લેટેસ્ટ ડેટા આવી જાય" — the refresh path has to
   actually attempt a pull (again and again until it lands), must not need the Auto Sync
   switch for a read-only pull, and must name the reason out loud when it cannot. */
assert.ok(tnSrc.includes('async function nsBootPull()'), 'the page-open pull must be its own retrying step');
assert.ok(tnSrc.includes('if (nsBootTries++ < 8) { setTimeout(nsBootPull, 900); return false; }'),
  'a busy moment must re-arm the attempt, not drop it');
assert.ok(tnSrc.includes('pulled = await nsFullPull(true, true)'), 'the boot pull must force the read-only pull past Auto Sync, quietly');
assert.ok(tnSrc.includes('async function nsFullPull(force, quiet)'), 'nsFullPull needs the quiet flag so a refresh does not toast');
assert.match(tnSrc, /if \(document\.readyState === 'loading'\) document\.addEventListener\('DOMContentLoaded', function\(\)\{ setTimeout\(nsBootPull, 250\); \}\);/,
  'a page open must schedule the pull at once');
assert.ok(tnSrc.includes('else setTimeout(nsBootPull, 250);'), 'a late script must still pull when the DOM is ready');
/* a bfcache restore re-arms the pull, and a Party phone arriving reads the
   ledger instead of the login-screen fetch (its poll cannot see a ledger save) */
assert.match(tnSrc, /if \(ev && ev\.persisted\) \{ nsBootArm\(\); setTimeout\(function\(\)\{ if \(nsPartyEntering\(\)\) nsPartyEnterPull\(\); else nsBootPull\(\); \}, 120\); \}/, 
  'a bfcache restore (back into the app) must re-arm the pull');
assert.ok(!html.includes("setTimeout(function(){ nsAutoPullCheck(true); }, 900);"),
  'the old single-shot boot attempt must be gone');
assert.ok(tnSrc.includes("if (!nsAdminOn() || window.aymPartyReadOnlyCloud) { nsClearCloudAttention(); return; }"),
  'the notice is Admin-side; a Party device must not be nagged');
assert.ok(tnSrc.includes("id = 'aymSyncAttention'") && tnSrc.includes("setAttribute('role', 'alert')"),
  'the reason shows up as an alert strip with a stable id');
const cloudAttentionUi = tnSrc.slice(tnSrc.indexOf('function nsSetCloudAttention(state, detail){'), tnSrc.indexOf('function nsClearCloudAttention(){'));
assert.ok(cloudAttentionUi.length > 0 && !/\.style\./.test(cloudAttentionUi), 'cloud-attention UI uses stylesheet classes, not runtime inline styles');
for (const selector of ['.aym-sync-attention__message', '.aym-sync-attention__action', '.aym-sync-attention__dismiss']) {
  assert.ok(pageCss.includes(selector), 'cloud-attention stylesheet selector missing: ' + selector);
}
assert.ok(tnSrc.includes("nsSetCloudAttention('empty-slot');"), 'a cloud slot with no ledger is a config problem, not "up to date"');
assert.ok(tnSrc.includes("nsSetCloudAttention('no-session');"), 'a dead Supabase sign-in must be named, not skipped silently');
assert.ok(html.includes("&order=updated_at.desc&limit=1'"), 'the ledger read must take the newest row for the slot');
/* …and a page that stays open is not left behind: the slow read-only check covers the
   Auto Sync-off device, and a boot pull that found the line busy retries once after a minute. */
assert.ok(/setInterval\(function\(\)\{ nsIdlePullTick\(\); \}, 60000\);/.test(tnSrc),
  'the 60-second read-only check has to be wired');
assert.ok(/if \(!nsSessionOn\(\) \|\| nsCloudEnabled\(\)\) return false;/.test(tnSrc),
  'the slow check must stay out of the way while the 3.5s peek is already running');
assert.ok(/if \(!nsBootLateQueued\) \{[\s\S]{0,180}\}, 60000\);/.test(tnSrc),
  'a boot pull that found syncing in progress retries once after 60 seconds');
console.log('PASS: page open / refresh pulls the latest data, keeps pulling while the page is open, and names why it could not');

/* "પાર્ટીમાંથી બેકઅપ અને રીસ્ટોર કાઢી નાખો" — a Party device must not be able to lift a copy
   of the whole ledger, and must not be able to write a backup file back over anyone's books.
   The affordances are hidden AND the worker functions themselves refuse, so a new entry point
   (command palette, dashboard tile, reminder bar, storage banner, deep link) cannot walk past it.
   Admin keeps both, unchanged. */
assert.ok(html.includes('window.aymPartyBackupBlocked = function ()'),
  'the Party backup gate needs one place that answers "is this a Party device"');
assert.ok(html.includes('window.aymPartyBackupLockMessage = function ()'),
  'the refusal has to be one sentence the tests can pin');
assert.ok(html.includes("if (window.aymPartyBackupBlocked()) return showToast(window.aymPartyBackupLockMessage());"),
  'cloudBackup must refuse a Party device before it builds any payload');
assert.ok(html.includes("if (!isAdmin()) return showToast(window.aymPartyBackupLockMessage ? window.aymPartyBackupLockMessage() : '🔒');"),
  'cloudRestore must say why it refuses, not answer with a bare lock');
assert.ok(html.includes("if (window.aymPartyBackupBlocked() || !isAdmin()) return showToast(window.aymPartyBackupLockMessage());"),
  'the backup-details modal (and its file-inspection route) is closed to Party too');
assert.ok(!html.includes("nsTaskTile('backup', 'fa-cloud-arrow-down'"),
  "the Party home grid must have lost its બેકઅપ tile");
assert.ok(tnSrc.includes("nsTaskTile('backup', 'fa-cloud-upload-alt'"), 'the Admin home grid keeps its backup tile');
const navBackupTag = (html.match(/<button[^>]*\bid="navBackup"[^>]*>/) || [''])[0];
const navRestoreTag = (html.match(/<button[^>]*\bid="navRestore"[^>]*>/) || [''])[0];
assert.ok(handlers.calls(handlers.codeOf(navBackupTag, ayHandlerTable), 'sidebarAction') &&
  /sidebarAction\('backup'\)/.test(handlers.codeOf(navBackupTag, ayHandlerTable)) &&
  /sidebarAction\('restore'\)/.test(handlers.codeOf(navRestoreTag, ayHandlerTable)),
  'the desktop વધુ rows must be addressable so a role can hide them');
assert.ok(pageCss.includes('body.ns-party #navBackup, body.ns-party #navRestore{display:none!important}'),
  'Party hides the Backup Data / Restore Data rows');
assert.ok(html.includes('<div id="aymBackupActionRow"') && pageCss.includes('body.ns-party #aymBackupActionRow{display:none!important}'),
  'the Settings → Data backup/restore buttons are hidden for Party');
assert.ok(html.includes('id="aymBackupAdminOnlyNote"') && pageCss.includes('body.ns-party #aymBackupAdminOnlyNote{display:block!important}'),
  'and that card tells the Party user why instead of looking broken');
assert.ok(bugfixJs.includes('    if (window.aymPartyBackupBlocked && window.aymPartyBackupBlocked()) return;\n    if (last && Date.now() - last < 7 * DAY) return;'),
  'the 7-day backup nag must stop on a Party device');
assert.ok(bugfixJs.includes("btns[0].onclick = null;"), 'the storage-full banner must not offer a backup button to Party');
const partyGrid = tnSrc.slice(tnSrc.indexOf('  function nsPartyTasksSync(role){'), tnSrc.indexOf('  var nsHomeGridSig ='));
for (const leak of ['cloudBackup', 'cloudRestore', 'aymOpenBackupDetailsModal', "sidebarAction('backup')"])
  assert.ok(!partyGrid.includes(leak), 'the Party home grid must not reference ' + leak);
console.log('PASS: Party devices cannot take a backup or restore from one; Admin keeps both');

/* "HTML ટૅગ એરર + ટૂટેલી CSS + એલાઇનમેન્ટ" — markup hygiene pass.  Buttons say what they
   do, password fields keep their autocomplete contract, header cells are scoped, and no
   block element hides inside an inline wrapper any more. */
const markupHtml = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '\n').replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '\n');
assert.ok(!/<button\b(?![^>]*\btype=)[^>]*>/.test(markupHtml), 'every <button> in the markup must state its type (default is submit)');
assert.ok(!/<input\b[^>]*type="password"(?![^>]*autocomplete=)[^>]*>/.test(html), 'password fields need an explicit autocomplete');
assert.ok(markupHtml.includes('<div class="evm-title-row">'), 'the entries title row is a <div>, so its toggle row is legal content');
assert.ok(markupHtml.includes('<span class="wiz-fld"><label for="acctKind">'), 'the account-kind field carries one explicit label for one control');
assert.ok((pageCss.match(/^\.aympa-box\{/gm) || []).length === 1, 'the profile-modal CSS block must not be pasted twice');
assert.ok(!fs.existsSync('site/party-mobile-email-login-v8.js') && !fs.existsSync('site/party-mobile-email-login-v9.js'),
  'the two byte-identical, never-loaded party-login copies stayed deleted');
console.log('PASS: markup and CSS hygiene (button types, autocomplete, scoped headers, no block-in-inline, no pasted-twice CSS)');

/* "ભાષા અને વ્યાકરણની સફાઈ" — the copy pass.  UI text is the product's voice in three
   languages, and the three copies are kept in step by hand, so the rules that were fixed
   are pinned here as well as in tools/copy-hygiene.test.cjs. */
assert.ok(!/[\u0A80-\u0AFF][\u0A80-\u0AFF\u0900-\u097F]*[\u0900-\u0965]/.test(html),
  'no Devanagari letter may sit inside a Gujarati word (ડિલીટ / પ્રિંટના both did)');
assert.ok(!/[\u0A80-\u0AFF] +[?!:;,]/.test(html) && !/[\u0A80-\u0AFF] +\.(?![A-Za-z/.])/.test(html),
  'Gujarati punctuation sits against its word — but a file name or path keeps its space');
assert.ok(!/પાસવર્ડ ફરી નાખો|પાસવર્ડ નાખો/.test(html), 'a password is written (લખો), not put (નાખો)');
assert.ok(/પાસવર્ડ ફરી લખો/.test(html) && !/[\u0A80-\u0AFF]\.\.\./.test(html),
  'the re-enter label reads ફરી લખો and no three-dot ellipsis is left in Gujarati copy');
const copyLangs = ['en', 'gu', 'hi'].map((l) => (html.match(new RegExp('COPY\\.' + l + '\\.([A-Za-z0-9]+)\\s*=', 'g')) || []).length);
assert.ok(copyLangs[0] === copyLangs[1] && copyLangs[1] === copyLangs[2],
  'the COPY table must stay complete in all three languages, saw ' + copyLangs.join('/'));
assert.ok(!html.slice(0, html.indexOf('<script')).includes('\u0a89\u0aaa\u0a95\u0ab0\u0aa3'), 'device is one word in the static markup');
for (const line of html.split('\n')) {
  if (!/\u0ab8\u0abe\u0a9a\u0ab5/.test(line) || line.includes('\u0ab8\u0abe\u0a9a\u0ab5\u0ac0\u0aa8\u0ac7')) continue;
  assert.ok(/: *"/.test(line) || /"\u0ab8\u0abe\u0a9a\u0ab5\u0acb": /.test(line),
    'a visible string still uses the older save word: ' + line.trim().slice(0, 70));
}
assert.ok(!new RegExp('\\u0aa8\\u0acb\\u0a82\\u0aa7\\u0aa3\\u0ac0').test(html), 'registration is one word across the site');
assert.ok(!new RegExp('\\u0aae\\u0ac7\\u0ab8\\u0ac7\\u0a9c').test(html), 'the message module is one word across the site');
assert.ok(!/[Ss]ave\s+(?:\u0a96\u0abe\u0aa8\u0ac7|\u0a95\u0ab0\u0acb)/.test(html) || /Excel|PDF/.test(html),
  'the save verb inside Gujarati copy stays Gujarati (Excel and the print dialog quote their own button names)');
console.log('PASS: copy hygiene (script-clean Gujarati, punctuation, one word per idea, complete COPY table)');

/* "લોગિન કાર્ડ ખરું બોલે" — the version chip promised a release sixteen behind the one
   that shipped, the card had grown a second door to register a Party, and one label kept
   the language it was written in instead of the language the selector chose.  All three
   are pinned here so they cannot drift back. */
const pkgJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const updateSysJs = fs.readFileSync('site/modules/aym-update-system.js', 'utf8');
const appVer = updateSysJs.match(/var APP = \{ version: '([\d.]+)', code: (\d+) \};/);
assert.ok(appVer, 'the in-app version literal has to stay readable by this guard');
assert.equal(appVer[1], pkgJson.version, 'the update check must compare against the version that shipped');
assert.equal(Number(appVer[2]), Number(pkgJson.version.split('.').pop()), 'APP.code must be the shipped patch number');
const embedded = JSON.parse(html.match(/<script type="application\/json" id="aymVersionJson">([\s\S]*?)<\/script>/)[1]);
assert.equal(embedded.version, pkgJson.version, 'the single-file manifest must carry the shipped version');
assert.equal(embedded.versionCode, embedded.code, 'the manifest must not promise two different update codes');
assert.equal(embedded.code, Number(appVer[2]), 'the manifest and the running app must agree on the update code');
const chips = html.match(/id="aymVer(?:Login|Chip)"[^>]*>[\s\S]{0,90}?v\d+\.\d+\.\d+</g) || [];
assert.ok(chips.length >= 2, 'both version chips need a fallback the script can replace');
for (const chip of chips) {
  assert.ok(chip.endsWith('v' + pkgJson.version + '<'), 'a chip still promises an old build: ' + chip.slice(-22));
}
console.log('PASS: one version across package.json, the update manifest and both chips');

/* Admin-added Party emails have to reach the Supabase snapshot, because the OTP
   function intentionally reads that server copy rather than this browser's local ledger. */
const editPartyFn = html.slice(
  html.indexOf('LedgerFeatures.settings.saveEditParty = function (id) {'),
  html.indexOf('LedgerFeatures.settings.deletePartySettings = function (id) {')
);
assert.ok(editPartyFn.includes('const emailChanged = String(p.email || \'\').trim().toLowerCase() !== email;'),
  'Party email edits must be distinguished from ordinary profile edits');
assert.ok(/if \(emailChanged\)[\s\S]*?provider !== 'supabase'[\s\S]*?window\.nsFullPush\(true\)/.test(editPartyFn),
  'a changed Party email must force a Supabase snapshot sync instead of waiting silently for Auto Sync');
assert.ok(editPartyFn.includes('window.nsFetchCloudRecord()') && /savedEmail !== email/.test(editPartyFn),
  'a successful push is not enough: the edited Party email must be read back from the cloud ledger before success is reported');
assert.ok(editPartyFn.includes('window.nsSavePartyEmail(id, email)'),
  'if the generic merge push misses the email, the editor must retry it through a targeted snapshot write');
const directPartyEmailSave = tnSrc.slice(tnSrc.indexOf('async function nsSavePartyEmail(partyId, email){'), tnSrc.indexOf('/* ---------- "ક્લાઉડ સાથે વાત થઈ નથી"'));
assert.ok(directPartyEmailSave.includes("await nsPutCloudRecord(record, '', current.updatedAt)") && directPartyEmailSave.includes('nsBaseSave(verified.record)'),
  'the targeted Party email write must use snapshot CAS and update the verified sync base');
assert.ok(editPartyFn.includes('ત્યાં સુધી OTP નહીં આવે') && editPartyFn.includes('OTP મંગાવશો નહીં'),
  'failed or unverified Supabase sync must explain that OTP will not arrive yet');

/* one door per job on the login card, and labels that follow the selector */
assert.ok(!html.includes('aympoLinkReg') && !html.includes('Create Party login'),
  'the card must offer exactly one way to open a new Party — the injected duplicate is gone');
/* CSP પછી handler markup પર નથી (data-aym-click + ટેબલ), એટલે એ જ નિયમ છેકોડ પર
   લગાવીએ: એ લિંક ખરેખર એ જ function બોલાવે. */
const linkCode = (id) => handlers.codeOf((html.match(new RegExp('<[^>]*id="' + id + '"[^>]*>')) || [''])[0], ayHandlerTable);
assert.ok(/window\.AYMPartyPasswordLogin\??\.?\s*(\?[^:]*:\s*)?window\.AYMPartyPasswordLogin\.register\(/.test(linkCode('loginRegisterPartyLink')),
  'Party registration must stay wired to the verified mobile → email OTP → password flow');
assert.ok(/window\.AYMPartyPasswordLogin\??\.?\s*(\?[^:]*:\s*)?window\.AYMPartyPasswordLogin\.setup\(/.test(linkCode('loginCreatePartyLink')),
  'set / reset Party password must stay reachable from the login card');
assert.ok(/<input type="password" id="loginPassword"[^>]*autocomplete="current-password"/.test(html),
  'the Party password field keeps its autofill contract');
/* Fresh data must not depend on a tapped link: the boot pull reaches the login
   screen on its own, ahead of the Admin-only gate, and says what it brought. */
assert.ok(!/id="loginCloudPullLink"/.test(html),
  'the login card must not carry a manual cloud link — opening the page does it');
const bootFn = (tnSrc.match(/  async function nsBootPull\(\)\{[\s\S]*?\n {2}\}/) || [''])[0];
assert.ok(bootFn.includes('nsLoginScreenPullAllowed()') && bootFn.indexOf('nsLoginScreenPullAllowed()') < bootFn.indexOf('if (!nsAdminOn())'),
  'the pre-login pull has to run ahead of the Admin gate, or a fresh device waits for a login');
const allowFn = (tnSrc.match(/function nsLoginScreenPullAllowed\(\)\{[\s\S]*?\n {2}\}/) || [''])[0];
assert.ok(/get\('login'\) === 'party'\) return false;/.test(allowFn) && /dataset\.role === 'party'\) return false;/.test(allowFn) && /aymPartyReadOnlyCloud/.test(allowFn),
  'the gate stands down on the public QR, the Party tab and a Party cloud device — the Admin ledger is not their business');
/* the pull is only worth having if the Admin tab actually triggers it: a fresh device
   opens on the Party tab, so tapping "Admin" has to re-arm the boot pull right there. */
assert.ok(/window\.aymArmLoginScreenPull = function\(\)\{ try \{ nsBootArm\(\); nsBootPull\(\); \}/.test(tnSrc) &&
  /if \(role === 'admin' && !\(typeof currentSession !== 'undefined' && currentSession\)\) window\.aymArmLoginScreenPull\(\);/.test(html),
  'tapping the Admin tab must re-arm the pre-login pull, not wait for a failed login');
assert.ok(/if \(pulled && nsFreshBefore && nsFreshAfter && nsFreshBefore !== nsFreshAfter\)/.test(bootFn),
  'a quiet boot pull confirms itself only when the cloud actually changed something');
/* both reports are Gujarati-first, so the English and Hindi lines have to exist too —
   read out of the call sites, never re-typed here */
const bootToasts = [...bootFn.matchAll(/showToast\('([^']+)'\)/g)].map(m => m[1]);
assert.ok(bootToasts.length === 2, 'the boot pull reports twice: the merged ledger, then the accounts on a fresh device');
for (const msg of bootToasts) {
  const parts = appSource.split('"' + msg + '": "');
  assert.ok(parts.length === 3, 'each boot-pull report needs exactly a DICT.en and a DICT.hi line: ' + msg);
  assert.ok(parts[1].split('"')[0] !== msg && parts[2].split('"')[0] !== msg,
    'and they must be translations, not the Gujarati copied through: ' + msg);
}
assert.ok(!html.includes('class="ns-party-otp-note'), 'the removed helper note must not return to the compact login card');
assert.ok(!/COPY\.gu\.adminPasswordPlaceholder='[^']*\u0aa4\u0aae\u0abe\u0ab0\u0ac1\u0a82/.test(html),
  'પાસવર્ડ is તમારો in this app, not તમારું');
assert.match(pageCss, /body\.ns2026 \.login-card\{position:relative;overflow:hidden\}/,
  'the login card clips its own accent bar to the rounded corner');
assert.match(pageCss, /body\.ns2026 \.login-card::before\{\n    content:"";position:absolute;left:0;right:0;top:0;height:3px;border-radius:0;/,
  "the accent bar drops the older rule's bottom rounding instead of overriding it twice");
console.log('PASS: login card (one registration door, keyed labels, honest accent)');

/* Keep only the account-specific setup/reset routes in the login row. Help, the obsolete
   mobile-verification shortcut and QR explainer were removed; Admin restore is injected by its
   own module. */
const linkRow = html.slice(html.indexOf('<div class="login-links">'), html.indexOf('</div>', html.indexOf('<div class="login-links">')));
const rowOrder = (linkRow.match(/id="(login\w+)"/g) || []).map((s) => s.slice(4, -1));
assert.deepEqual(rowOrder, ['loginCreateAdminLink', 'loginCreatePartyLink', 'loginForgotLink', 'loginVerifyPartyLink'],
  'the row must contain only first-Admin setup and account-specific password recovery, got ' + rowOrder.join(' · '));
/* Party registration stays immediately under LOG IN. The old OTP helper sentence duplicated
   the identifier and password field labels, so the compact card omits it. */
const ctaAt = html.indexOf('class="ns-party-register-cta"');
assert.ok(ctaAt > html.indexOf('id="loginSubmitBtn"') && ctaAt < html.indexOf('<div class="login-links">'),
  'the Party registration box has to sit directly beneath the main login action');
assert.ok(!html.includes('class="ns-party-otp-note'),
  'the compact login card must not repeat the identifier/password helper sentence');
assert.ok(html.includes("dashboard.classList.toggle('is-hidden', !(admin || viewer))") && !html.includes("dashboard.style.display = admin || viewer ? '' : 'none'"),
  'dashboard role visibility must use the shared hidden class');
assert.ok(html.includes("addModuleBtn.classList.toggle('is-hidden', !admin)") && !html.includes("addModuleBtn.style.display = admin ? '' : 'none'"),
  'custom module Add button role visibility must use the shared hidden class');
assert.ok(fs.readFileSync('site/modules/presentation-navigation.js','utf8').includes("n.classList.toggle('is-hidden', !isAdmin())") && !html.includes("n.style.display = isAdmin() ? '' : 'none'"),
  'workspace search controls must use class-based Admin visibility');
assert.ok(html.includes("createAdminLink.classList.toggle('is-hidden', !(role === 'admin' && !users.some(user => user && user.role === 'admin')))"),
  'first-Admin registration link visibility must use the shared hidden class');
/* These three snippets live in modules/look-a.js since monolith extraction
   slice 8 — assert the wiring, then check the module source. */
assert.ok(html.includes('<script id="look-a-js" src="./modules/look-a.js">'),
  'look-a module must stay wired into the page');
const lookASource=fs.readFileSync('site/modules/look-a.js','utf8');
assert.ok(lookASource.includes("li.classList.toggle('is-hidden', !show)") && !html.includes("li.style.display = show ? '' : 'none'"),
  'settings member filters must hide list items with the shared hidden class');
assert.ok(lookASource.includes("oldSearch.classList.add('is-hidden')") && lookASource.includes("oldCount.classList.add('is-hidden')"),
  'superseded Party settings search elements must be hidden by class');
/* The update-dot painter moved into modules/la-dynamic-badges.js (monolith
   extraction slice 14): assert the wiring, then slice the module source. */
assert.ok(html.includes('<script id="la-dynamic-badges" src="./modules/la-dynamic-badges.js">'),
  'la-dynamic-badges module must stay wired into the page');
const badgeSource=fs.readFileSync('site/modules/la-dynamic-badges.js','utf8');
const updateDotPaintStart=badgeSource.indexOf('function paint() {',badgeSource.indexOf('function dotNode(create)'));
const updateDotPaintSource=badgeSource.slice(updateDotPaintStart,badgeSource.indexOf('/* ---------- 4. ક્યારે ક્યારે તપાસવું ---------- */',updateDotPaintStart));
assert.ok(updateDotPaintSource.includes("d.classList.toggle('on', v.has)"), 'update badge visibility must use the on class');
assert.ok(!updateDotPaintSource.includes('d.style.removeProperty(\'display\')'), 'update badge must not mutate inline display');
assert.ok(html.includes("!el.classList.contains('is-hidden') && getComputedStyle(el).display !== 'none'") && html.includes("!child.classList.contains('is-hidden') && getComputedStyle(child).display !== 'none'"),
  'keyboard overlay handling must query class/computed visibility, not inline display');
assert.ok(!html.includes("el.style.display === 'flex'") && !html.includes("child.style.display === 'flex'"),
  'keyboard overlay handling must not depend on inline display');
/* The login-overlay fallback lives in modules/esc-steps.js since monolith
   extraction slice 4: assert the wiring, then check the module source. */
assert.ok(html.includes('<script id="esc-steps" src="./modules/esc-steps.js">'),
  'esc-steps module must stay wired into the page');
const escStepsSource=fs.readFileSync('site/modules/esc-steps.js','utf8');
assert.ok(escStepsSource.includes("catch (e) { return !node.classList.contains('is-hidden'); }"),
  'login overlay visibility fallback must query the shared hidden class');
const presentationJs=fs.readFileSync('site/modules/presentation-navigation.js','utf8');
const allowedNavigationStart=presentationJs.indexOf('function allowedNavigation(id)');
const allowedNavigationSource=presentationJs.slice(allowedNavigationStart,presentationJs.indexOf('\n  function actions()',allowedNavigationStart));
assert.ok(allowedNavigationSource.includes("node.classList.contains('is-hidden') || getComputedStyle(node).display === 'none'") && allowedNavigationSource.includes("!section.classList.contains('is-hidden') && getComputedStyle(section).display !== 'none'"),
  'sidebar navigation visibility must query hidden classes and computed display');
assert.ok(!allowedNavigationSource.includes('style.display'), 'sidebar navigation visibility must not depend on inline display');
if(!html.includes('<script id="aymPartyFullscreenScript" src="./modules/aymPartyFullscreenScript.js"></script>')) throw new Error('aymPartyFullscreenScript module must stay wired into the page');
const partyFullscreenSource=fs.readFileSync('site/modules/aymPartyFullscreenScript.js','utf8');
assert.ok(partyFullscreenSource.includes("el && !el.classList.contains('is-hidden') && getComputedStyle(el).display !== 'none'"),
  'Party fullscreen editor visibility must query class/computed display');
assert.ok(!partyFullscreenSource.includes('el.style.display'), 'Party fullscreen editor visibility must not depend on inline display');
/* buildSignFields moved out of index.html into modules/aym123.js (monolith
   extraction slice 3): slice it there, and assert the wiring too. */
assert.match(html,/<script id="aym123-js" src="\.\/modules\/aym123\.js">/);
const aym123Source=fs.readFileSync('site/modules/aym123.js','utf8');
const signFieldsStart=aym123Source.indexOf('function buildSignFields()');
const signFieldsEnd=aym123Source.indexOf('/* ================= મોબાઇલ એન્ટ્રી કાર્ડ',signFieldsStart);
const signFieldsSource=aym123Source.slice(signFieldsStart,signFieldsEnd);
assert.ok(signFieldsSource.includes("hint.className='pcs-sign-hint'") && !signFieldsSource.includes('hint.style.cssText'),
  'print signature hint styling must use its stylesheet class');
assert.ok(signFieldsSource.includes('class="pcs-sign-field-label"') && signFieldsSource.includes('class="pcs-sign-field-input"') && !/style=/.test(signFieldsSource),
  'print signature field labels and inputs must use stylesheet classes');
assert.ok(pageCss.includes('.pcs-sign-field-label{display:block;font-size:12px;margin-bottom:3px}') && pageCss.includes('.pcs-sign-field-input{width:100%;padding:8px 10px;border:1px solid #cfdad7;border-radius:9px;font-size:13px}'),
  'print signature field classes must preserve their layout and control styling');
assert.ok(/\.pcs-sign-hint\s*\{[^}]*font-size:\s*11\.5px[^}]*margin:\s*6px 0 0/.test(pageCss),
  'print signature hint class must retain its compact styling');
const cloudSizeStart=tnSrc.indexOf('function addCloudSize(){');
const cloudSizeSource=tnSrc.slice(cloudSizeStart,tnSrc.indexOf('\n  function boot()',cloudSizeStart));
assert.ok(cloudSizeSource.includes("box.className='aym-cloud-size'") && !cloudSizeSource.includes('box.style.cssText'),
  'cloud data size badge styling must use its stylesheet class');
assert.ok(/\.aym-cloud-size\s*\{[^}]*padding:\s*10px 12px;[^}]*border-radius:\s*12px;[^}]*font-size:\s*12\.5px/.test(pageCss),
  'cloud data size badge class must retain its compact card styling');
/* mixedNote moved into modules/one-provider-2026.js (monolith extraction
   slice 15): assert the wiring, then slice the module source. */
assert.ok(html.includes('<script id="one-provider-2026" src="./modules/one-provider-2026.js">'),
  'one-provider module must stay wired into the page');
const providerSource=fs.readFileSync('site/modules/one-provider-2026.js','utf8');
const mixedNoteStart=providerSource.indexOf('function mixedNote()');
const mixedNoteEnd=providerSource.indexOf('/* ---- પ્રોવાઇડર પસંદ કરવાનું કામ ---- */',mixedNoteStart);
const mixedNoteSource=providerSource.slice(mixedNoteStart,mixedNoteEnd);
assert.ok(mixedNoteSource.includes("box.className = 'aym-unique-provider-note'") && !mixedNoteSource.includes('box.style.cssText'),
  'cloud provider warning note must use its stylesheet class');
assert.ok(/\.aym-unique-provider-note\s*\{[^}]*padding:\s*9px 12px;[^}]*background:\s*#FFF6E5;[^}]*font:\s*600 12\.5px\/1\.6/.test(pageCss),
  'cloud provider warning note class must retain its warning-card styling');
const cardsButtonStart=tnSrc.indexOf('function addCardsButton(){');
const cardsButtonEnd=tnSrc.indexOf('/* Native browser pagination',cardsButtonStart);
const cardsButtonSource=tnSrc.slice(cardsButtonStart,cardsButtonEnd);
assert.ok(cardsButtonSource.includes("b.className='btn btn-primary aym-cards-print-button'") && !cardsButtonSource.includes('b.style.cssText'),
  'member cards print button spacing must use its stylesheet class');
assert.ok(/\.aym-cards-print-button\s*\{\s*margin:\s*10px 0 0\s*\}/.test(pageCss),
  'member cards print button class must retain its spacing');
/* pill() moved with the same block — slice the module source (read above). */
const escPillStart=escStepsSource.indexOf('function pill(text)');
const escPillEnd=escStepsSource.indexOf('/* ==================================================================\n     1. સેટિંગ',escPillStart);
const escPillSource=escStepsSource.slice(escPillStart,escPillEnd);
assert.ok(escPillSource.includes("chip.className = 'la-esc-chip'") && escPillSource.includes("chip.classList.add('is-visible')") && escPillSource.includes("chip.classList.remove('is-visible')"),
  'Escape status chip visibility must use its CSS state class');
assert.ok(!escPillSource.includes('.style.'), 'Escape status chip must not use inline styles');
assert.ok(/\.la-esc-chip\.is-visible\s*\{[^}]*opacity:\s*1;/.test(pageCss) && pageCss.includes('.la-esc-chip__key'),
  'Escape status chip animation and key label must be stylesheet-backed');
/* isolatePrintRoot moved out of index.html into
   modules/ledger-print-function.js (monolith extraction slice 5): assert the
   wiring, then slice the module source. */
assert.ok(html.includes('<script id="ledger-print-function" src="./modules/ledger-print-function.js">'),
  'ledger-print-function module must stay wired into the page');
const ledgerPrintSource=fs.readFileSync('site/modules/ledger-print-function.js','utf8');
const printIsolationStart=ledgerPrintSource.indexOf('function isolatePrintRoot(root)');
const printIsolationSource=ledgerPrintSource.slice(printIsolationStart,ledgerPrintSource.indexOf('window.ledgerPrintIsolate=isolatePrintRoot',printIsolationStart));
assert.ok(printIsolationSource.includes("el.classList.add('is-hidden')") && printIsolationSource.includes("if(!rec.wasClassHidden) el.classList.remove('is-hidden')"),
  'print isolation must hide sibling chrome with a restorable hidden class');
assert.ok(!printIsolationSource.includes("setProperty('display','none'"), 'print isolation must not add inline display visibility');
assert.ok(tnSrc.includes("if (emailOtp) emailOtp.classList.add('is-hidden')") && tnSrc.includes("sms.classList.add('is-hidden')") && tnSrc.includes("oldForgot.classList.toggle('is-hidden', partyMode)"),
  'obsolete login OTP links must use class-based visibility by login mode');
assert.ok(tnSrc.includes("if (!me) { btn.classList.add('is-hidden'); return; }") && html.includes("btn.classList.remove('is-hidden');"),
  'linked-Party account switcher visibility must use the shared hidden class');
assert.ok(tnSrc.includes("box.className = 'aympl-hint is-hidden';") && bugfixJs.includes("box.classList.remove('is-hidden');") && !html.includes("box.style.display = 'block'"),
  'duplicate-mobile hint visibility must use the shared hidden class');
assert.ok(pageCss.includes('.is-viewer-hidden{display:none!important}') && html.includes("b.classList.toggle('is-viewer-hidden', viewer && !protectedView)") && !html.includes("b.style.display = 'none'"),
  'viewer-only action visibility must use a dedicated CSS class without inline display');
assert.ok(html.indexOf('id="loginRegisterPartyLink"') === ctaAt + html.slice(ctaAt).indexOf('id="loginRegisterPartyLink"'),
  'the registration option exists exactly once on the card, in that boxed slot');
assert.match(pageCss, /\.login-links > a,[^}]*\.login-links > button\{[^}]*border-radius:999px/,
  'each option wears its own pill, so a wrapped row still reads as separate choices');
/* and the pill must be CSS alone: v1.2.124 painted a class per repaint, which re-armed the
   MutationObserver in admin-account-recovery.js — that watches class — forever, and the login
   page never finished booting ("Page Unresponsive" behind the boot splash). */
assert.ok(!/ns-link-divided|aymDivideLoginLinks/.test(html),
  'nothing may paint the help row from JS while a class-watching observer is running');
const recoverySource2 = fs.readFileSync('site/admin-account-recovery.js', 'utf8');
assert.ok(!/aymDivideLoginLinks/.test(recoverySource2), 'the recovery module may not paint the row either');
assert.ok(!/button\.hidden = false;[\s\S]{0,240}(classList|setAttribute|innerHTML|appendChild|insertBefore)/.test(recoverySource2),
  'addUi is a MutationObserver callback watching class — its steady state may not write to the DOM at all, or the login page never finishes booting');
/* v1.2.127: the restore option opens the way `Set / Reset Party Password` does — the card has a
   fourth panel of its own markup, and opening it hides the login form.  Pinned on both sides,
   because a panel the script builds (the older shape) and a panel the HTML owns disagree about the
   language table, the card's accent, and what closes it. */
assert.match(html, /<div id="adminRecoveryBlock" class="is-hidden"[^>]*aria-labelledby="aymAdminRecoveryLead">[\s\S]{0,700}id="aymAdminRecoveryEmail"[\s\S]{0,900}id="aymAdminRecoveryOtpWrap"/,
  'the Admin restore box has to be the card markup, with its email field and OTP step inside it');
const recoveryAt = html.indexOf('id="adminRecoveryBlock"');
assert.ok(recoveryAt > html.indexOf('id="forgotFormBlock"') && recoveryAt < html.indexOf('<div class="login-footer"'),
  'the box sits beside the other login panels — inside the card, before its footer');
assert.equal((html.match(/hideAdminRecoveryBox\(\);/g) || []).length, 4,
  'every other panel of the card (login, signup, forgot, verify) has to close the restore box');
assert.match(html, /showLoginForm = function \(\) \{\n  hideAdminRecoveryBox\(\);/,
  'the box closes the way the password box closes: through showLoginForm');
assert.ok(!/aymAdminRecoveryPanel|panel\.innerHTML|panel\.style\.cssText/.test(recoverySource2),
  'the module may not build or style the box — index.html owns it, and the ?v= pin keeps the two in step');
assert.match(recoverySource2, /function openPanel\(\) \{[\s\S]{0,900}\['signupFormBlock', 'forgotFormBlock', 'verifyMobileBlock'\]\.forEach[\s\S]{0,300}classList\.add\('is-hidden'\)/,
  'opening it hides the other class-controlled panels, as showForgotForm does');
assert.match(recoverySource2, /box\.classList\.remove\('is-hidden'\)/,
  'opening it reveals the restore box by removing the shared hidden class');
assert.match(recoverySource2, /button\.addEventListener\('click', openPanel\);\n      wireBox\(\);/,
  'the box is static markup, so its two buttons are wired once — right after the option is inserted');
assert.match(pageCss, /\.ns-party-register-cta\{[^}]*cursor:pointer/,
  'the registration line is a control, so it has to answer with the LOG IN button’s pointer');

/* v1.2.128 fixes the cause the cursor pin only papered over: an <a> with an onclick and no href is
   skipped by Tab and read as plain text, so every option the card offers now carries
   role="button" + tabindex="0" and its own Enter/Space handler.  That is why no CSS had to be added
   for the hand or the ring — `body.ns2026 :focus-visible` and the anchor rules already cover them.
   Pinned per element, because a new option quietly losing its tabindex is exactly how this started. */
const cardAt = html.lastIndexOf('<', html.indexOf('id="loginCard"'));
const cardEnd = html.indexOf('<div class="login-footer"', cardAt);
assert.ok(cardAt > 0 && cardEnd > cardAt, 'the login card has to stay a region of its own');
const cardControls = html.slice(cardAt, cardEnd).match(/<a\b[^>]*>/g) || [];
assert.equal(cardControls.length, 10, 'the compact card keeps only needed account actions plus one hidden compatibility control, found ' + cardControls.length);
assert.ok(!html.includes('id="loginPartyHelpLink"') && !html.includes('class="ns-party-qr-details"'),
  'the nonessential Help and Party QR links must not occupy the login card');
for (const control of cardControls) {
  const click = handlers.handlerOf(control, ayHandlerTable, 'click');
  const keydown = handlers.handlerOf(control, ayHandlerTable, 'keydown');
  assert.ok(click && click.code && !/href=/.test(control),
    'a card option is an action, not a navigation: ' + control.slice(0, 70));
  /* Enter/Space → click. નિયમ એ જ છે: દરેક પસંદગી કીબોર્ડથી ચાલે. કોડ ગમે તે રીતે
     સ્ટોર થયો હોય (inline કે ટેબલમાં) એ આ ચકાસે છે. */
  assert.ok(keydown && /Enter/.test(keydown.code) && /\bclick\s*\(\s*\)/.test(keydown.code) &&
      /preventDefault/.test(keydown.code) &&
      /role="button"/.test(control) && /tabindex="0"/.test(control),
    'a card option has to be focusable and answer to Enter/Space: ' + control.slice(0, 70));
}
/* two of the card's options are not markup at all — injectLinks() builds them — so the same
   contract is pinned on the helper that dresses them. */
assert.match(tnSrc, /function makeActivate\(el\) \{[\s\S]{0,400}el\.addEventListener\('keydown', function \(e\) \{\n      if \(e\.key === 'Enter' \|\| e\.key === ' '\)/,
  'the links injectLinks() builds have to answer to Enter/Space too, or the row is keyboard-broken again');
assert.ok(/makeActivate\(a2\);\n        box\.appendChild\(a2\);/.test(tnSrc) &&
    /makeActivate\(sms\);\n        box\.insertBefore\(sms, box\.firstChild\);/.test(tnSrc),
  'both injected options have to go through makeActivate before they enter the row');
console.log('PASS: every login-card option is a reachable control (role, tabindex, Enter/Space)');
assert.ok(/window\.aymFitLoginLinks=function\(\)/.test(loginQrSource), 'one line is a measurement, not a guess — the fitter has to exist');
assert.ok(loginQrSource.includes("row.classList.add('is-one-line');") && loginQrSource.includes("row.classList.add('is-one-line-compact');"),
  'the fitter must try a plain one-liner before the compact one');
assert.ok(loginQrSource.includes("row.classList.remove('is-one-line','is-one-line-compact');"),
  'and it must give up and let the row wrap, so nothing is ever clipped');
for (const cls of ['is-one-line', 'is-one-line-compact']) {
  const rule = new RegExp('body\\.ns2026 \\.login-card \\.login-links\\.' + cls + '\\{[^}]*\\}');
  assert.ok(rule.test(pageCss), 'the script sets .' + cls + ' but no CSS rule reads it');
}
assert.ok(/login-links\.is-one-line\{flex-wrap:nowrap!important/.test(pageCss), 'the one-line row must switch wrap off');
assert.ok(!/login-links\.is-one-line[^{]*\{[^}]*font-size:\.?[0-5][0-9]?rem/.test(pageCss),
  'one-line mode may not push the labels under the 10px floor');
/* one line keeps the labels' case, because the card is wide enough for it now.  The
   880px card plus the 43vw brand pane is at most 95vw, so it still fits a 900px window,
   and aymFitLoginLinks() gives the row back its wrap when even that is not enough. */
assert.ok(/body\.ns2026 \.login-card\{flex:0 1 auto!important;width:min\(880px,52vw\)!important;max-width:880px!important/.test(pageCss),
  'the Party card has to stay wide enough to carry one uppercase help line');
assert.ok(!/login-links\.is-one-line a\{[^}]*text-transform:none/.test(pageCss),
  'the one-line rule may not push the row out of the labels\u2019 uppercase any more');
assert.ok(!/\.login-card\{width:min\(760px,47vw\)/.test(html),
  'the 1500px-only widening is retired \u2014 880px applies from 900px up');
const upIdx = pageCss.indexOf('.login-links.is-one-line a{text-transform:uppercase;letter-spacing:.06em}');
assert.ok(upIdx > 0 && /@media\(min-width:900px\)\{[^{}]*$/.test(pageCss.slice(Math.max(0, upIdx - 700), upIdx)),
  'the uppercase has to sit inside the \u2265900px block, so the 430px mobile card is untouched');

const paintFn = (loginQrSource.match(/function paintLoginCopy\(language\)\{[\s\S]*?\n {2}\}/) || [''])[0];
assert.ok(/if\(window\.aymFitLoginLinks\)window\.aymFitLoginLinks\(\);/.test(paintFn),
  'relabelling changes the row width, so paintLoginCopy itself has to re-measure (boot and resize do too)');
console.log('PASS: login help links (Party order, measure-then-fit one-liner, 10px floor)');
/* ---------------- Supabase wake-up signal: a push may only shorten the wait ----------------
   v1.2.118 subscribes Admin devices to thin "beat" rows. The contract that matters is that
   nothing here can write, and that the polling paths stay: a closed tab, a blocked websocket
   or an expired token must leave the device exactly as safe as it was before. */
const beatSqlFile = 'supabase/migrations/202611290001_aym_sync_beat_realtime_push.sql';
assert.ok(fs.existsSync(beatSqlFile), 'the aym_sync_beat migration has to ship beside the client that subscribes to it');
const beatSql = fs.readFileSync(beatSqlFile, 'utf8');
assert.match(beatSql, /create table if not exists public\.aym_sync_beat/, 'the beat table is what Realtime publishes');
assert.match(beatSql, /alter publication supabase_realtime add table public\.aym_sync_beat'/, 'a beat table outside the publication wakes nobody up');
assert.match(beatSql, /revoke all on public\.aym_sync_beat from anon, authenticated;/, 'a leaked publishable key must not even read the ids');
assert.ok(!/grant (insert|update|all|truncate)[^;]*to (anon|authenticated)/.test(beatSql),
  'only the triggers may write a beat - a client-writable beat row is an invention channel');
assert.match(beatSql, /security definer/, 'the trigger writes as the owner, so the table needs no client write policy');
assert.match(beatSql, /set search_path = ''/, 'a security-definer trigger has to pin its search_path');
assert.match(beatSql, /enable row level security/, 'the beat table is read through row level security, like every other aym_ table');
assert.match(beatSql, /references public\.aym_organizations\(id\) on delete cascade/, 'a beat belongs to exactly one organization');
assert.ok(!/data jsonb/.test(beatSql), 'a beat carries ids, never a payload copy');
const beatJs = (tnSrc.match(/var nsBeatSocket = null,[\s\S]*?async function nsPeekCloudNeedsPull/) || [''])[0];
assert.ok(beatJs.length > 3000, 'the beat client has to stay extractable from site/index.html by this guard');
assert.match(beatJs, /\/realtime\/v1\/websocket\?apikey=/, 'the channel is the Supabase Realtime websocket endpoint');
assert.match(beatJs, /table: 'aym_sync_beat'/, 'the subscription has to name the beat table, not a ledger table');
assert.match(beatJs, /filter: 'organization_id=eq\.' \+ c\.org/, 'one subscription, scoped to one organization');
assert.ok(!/fetch\(|supabaseUpsert|nsSchedulePush|syncPushToCloud/.test(beatJs),
  'the wake-up signal may never write, push or fetch by itself - it only arms the existing pull');
assert.match(beatJs, /readyState !== 1/, 'a socket that is not open must not be sent on');
assert.match(beatJs, /nsBeatSeen/, 'the same beat twice must not pull the ledger twice');
assert.match(tnSrc, /setInterval\(function\(\)\{ nsAutoPullCheck\(false\); \}, 3500\);/,
  'the 3.5s peek is the fallback: a push channel may not replace it');
assert.match(tnSrc, /setInterval\(function\(\)\{ nsIdlePullTick\(\); \}, 60000\);/,
  'the read-only 60s check stays in place even with the channel on');
assert.match(fs.readFileSync('site/party-cloud.js', 'utf8'), /\}, 3500\);/,
  'the Party poll stays as the fallback beside its own beat subscription - a push channel may not replace it');
const setupFn = (html.match(/setupRealtimeSync = function \(\) \{[\s\S]*?\n\};/) || [''])[0];
assert.ok(setupFn.length > 200 && !/^\s*cloudCfg\.realtime = false;$/m.test(setupFn),
  'the switch used to be a lie: setupRealtimeSync() overwrote it with false on every call');
assert.match(html, /if \(realtimeInput\) \{[\s\S]{0,240}realtimeInput\.disabled = provider !== 'supabase'/,
  'the switch is only offered on the provider where it can do something');

/* v1.2.119 - the same wake-up signal on the Party side. An Admin reply should not wait for
   the next 3.5s poll, but the Party portal must not gain a single byte of write authority
   from it, and the poll has to keep working when the channel is blocked, closed or
   unauthenticated. tools/login-cloud-pull.test.cjs runs this block for real; the pins here
   only guard the parts a runtime harness cannot see. */
const partyBeatJs = fs.readFileSync('site/party-cloud.js', 'utf8');
assert.match(partyBeatJs, /table: 'aym_sync_beat'/, 'the Party portal has to watch the beat table, never a data table');
assert.match(partyBeatJs, /\/realtime\/v1\/websocket\?apikey=/, 'the Party channel uses the same Realtime websocket endpoint');
assert.match(partyBeatJs, /filter: 'party_ref=eq\.' \+ c\.partyRef/, 'a party subscription is scoped to its own party_ref');
assert.match(partyBeatJs, /filter: 'organization_id=eq\.' \+ c\.org \+ '&scope=eq\.ledger&sync_key=eq\.' \+ c\.syncKey/,
  'an Admin save bumps the ledger-scope beat, and the subscription names the exact org, scope and sync key');
assert.match(partyBeatJs, /private: false/, 'the party topic is not per-subscriber, so the free tier can deliver it');
const beatSendFn = (partyBeatJs.match(/function beatSend[\s\S]*?\n {2}\}/) || [''])[0];
assert.ok(beatSendFn.length > 120, 'beatSend() has to stay a whole function for this guard to mean anything');
assert.match(beatSendFn, /beat\.sock\.readyState !== 1/,
  'a closed socket must never be written to - send() throws on a CLOSED websocket, and a throw in the join path would kill the channel for good');
const beatHeartFn = (partyBeatJs.match(/function beatHeart[\s\S]*?\n {2}\}/) || [''])[0];
assert.ok(beatHeartFn.length > 200, 'beatHeart() has to stay extractable for this guard');
assert.match(beatHeartFn, /readyState !== 1/, 'the heartbeat checks the socket is open before writing to it, and asks for a new one when it is not');
assert.match(partyBeatJs, /var mark = scope \+ '\|' \+ String\(rec\.party_ref \|\| ''\) \+ '\|' \+ String\(rec\.sync_key \|\| ''\) \+ '\|' \+ String\(rec\.revision \|\| ''\) \+ '\|' \+ c\.sig;/,
  'the dedup stamp contains the complete beat key and login signature: another member, ledger or login cannot silence this one');
assert.match(partyBeatJs, /if \(mark === beat\.seen\) return false;/,
  'the same beat twice must not pull the Party ledger twice');
assert.match(partyBeatJs, /log_level=warn/, 'no debug-level socket logs on a member phone');
assert.match(partyBeatJs, /access_token: c\.token/, 'the party token authorizes the join, and only inside the payload');
const wsUrlLine = (partyBeatJs.match(/ws: base\.replace[^\n]*/) || [''])[0];
assert.ok(wsUrlLine.length > 40 && !/token|party_ref|jwt/i.test(wsUrlLine),
  'the socket URL carries the anon key, vsn and log level only - a party token or member id in a URL can end up in a proxy log');
assert.match(partyBeatJs, /&vsn=1\.0\.0&log_level=warn',/, 'the endpoint is the documented Supabase realtime path, and nothing is appended after the log level');
assert.match(partyBeatJs, /if \(!force && !wake && Date\.now\(\) - partySyncState\.lastCheckTs < 1200\)/,
  'the wake-up may jump the 1.2s throttle, and nothing else may');
assert.match(partyBeatJs, /syncLive\(false, false, true\)/,
  'a beat arms the existing read-only pull - it never pulls by itself, and never forces');
assert.ok(!/rest\/v1\/aym_sync_beat/.test(partyBeatJs),
  'the beat table is watched, never fetched or written - content still arrives through aym_my_party_data');
assert.match(partyBeatJs, /role !== 'party' \|\| !window\.aymPartyReadOnlyCloud/,
  'beatCreds() has to refuse anything but a live Party portal session, or an admin tab would open a second channel through the side-car');
assert.match(partyBeatJs, /pushCfg\.provider === 'supabase' && pushCfg\.realtime === false/,
  'the per-device switch has to gate the Party half too - an operator who turned the channel off must not get it back through the side-car');
assert.match(partyBeatJs, /1800000/,
  'a phone in a pocket gives the socket slot back after 30 minutes - the free tier caps concurrent websockets');
assert.match(partyBeatJs, /document\.hidden\) \{ syncLive\(false, false\); try \{ beatConnect\(\); \} catch \(e\) \{\} \}/,
  'the one Party interval has to feed both the pull and the socket, or a dropped channel stays dropped until the phone is unlocked');
assert.match(partyBeatJs, /window\.AYMPartyCloud = \{ rows: rows, syncLive: syncLive, broadcastChange: broadcastChange,\n\s*pushStatus: beatStatus/,
  'the state of the channel has to be readable from the Party screen (window.aymPartyPushStatus)');
const partyBeatSqlFile = 'supabase/migrations/202611290002_aym_sync_beat_party_ledger_beat.sql';
assert.ok(fs.existsSync(partyBeatSqlFile), 'the widened Party beat policy has to ship beside the client that depends on it');
const partyBeatSql = fs.readFileSync(partyBeatSqlFile, 'utf8');
assert.match(partyBeatSql, /drop policy if exists aym_sync_beat_party_read on public\.aym_sync_beat;/,
  'the party policy is replaced, not stacked - two overlapping select policies would widen past the row owner');
assert.match(partyBeatSql, /scope = 'ledger'/, 'the Party half of an Admin save is the organization ledger beat');
assert.match(partyBeatSql, /scope = 'party'/, 'and an Admin answer is the member own party beat');
assert.equal((partyBeatSql.match(/exists \(/g) || []).length, 2, 'each scope keeps its own membership test - one shared test would let the ledger branch forget the party_ref match');
assert.match(partyBeatSql, /m\.role = 'party'/, 'the widened read is still only for an active party membership, not for any authenticated role');
assert.equal((partyBeatSql.match(/m\.auth_user_id = \(select auth\.uid\(\)\)/g) || []).length, 2, 'both branches are keyed to the caller themselves');
assert.match(partyBeatSql, /m\.party_ref = aym_sync_beat\.party_ref/, 'the party branch still matches the member ref exactly as round 14 wrote it');
assert.ok(!/on public\.aym_sync_beat for (insert|update|delete)/.test(partyBeatSql), 'a beat row stays select-only for this role');
assert.ok(!/(^|[^-\w])(insert|update|delete|truncate)\b/i.test(partyBeatSql.replace(/^--.*$/gm, '')),
  'a migration that only widens a read must not contain a write');

console.log('PASS: cloud wake-up signal (read-only beat table, org-scoped subscription, polling fallbacks intact)');
