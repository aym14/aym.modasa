'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const root = require('node:path').resolve(__dirname, '..');
const html = fs.readFileSync(`${root}/index.html`, 'utf8');
/* AYM PartyOnboard block moved into modules/aympoScript.js (monolith
   extraction slice 20): assert the wiring, then check page + module — the
   same content set the single html source had. */
if(!html.includes('<script id="aympoScript" src="./modules/aympoScript.js"></script>')) throw new Error('aympoScript module must stay wired into the page');
const tnSrc = html + '\n' + fs.readFileSync(`${root}/modules/aympoScript.js`, 'utf8');
const cloud = fs.readFileSync(`${root}/party-cloud.js`, 'utf8');
const login = fs.readFileSync(`${root}/party-mobile-email-login.js`, 'utf8');
for (const [name, source] of [['main auth', tnSrc], ['Party cloud', cloud], ['Party login', login]]) {
  assert.match(source, /sessionStorage\.setItem\([^\n]*(?:aym_phone_auth_v1|PARTY_AUTH_KEY|PHONE_AUTH_KEY)/, `${name}: session is saved in tab-scoped storage`);
  assert.match(source, /localStorage\.removeItem\([^\n]*(?:aym_phone_auth_v1|PARTY_AUTH_KEY|PHONE_AUTH_KEY)/, `${name}: legacy persistent token is removed`);
}
assert.match(tnSrc, /function phoneAuthRead\(\)[\s\S]*?sessionStorage\.getItem\(PHONE_AUTH_KEY\)[\s\S]*?localStorage\.getItem\(PHONE_AUTH_KEY\)/, 'main auth migrates legacy session only after checking tab storage');
assert.match(cloud, /function partyAuthRead\(\)[\s\S]*?sessionStorage\.getItem\(PARTY_AUTH_KEY\)[\s\S]*?localStorage\.getItem\(PARTY_AUTH_KEY\)/, 'Party cloud migrates legacy session only after checking tab storage');
assert.doesNotMatch(cloud, /localStorage\.setItem\([^\n]*aym_phone_auth_v1/, 'Party cloud never persists its auth payload');
assert.doesNotMatch(login, /localStorage\.setItem\([^\n]*aym_phone_auth_v1/, 'Party login never persists its auth payload');
const limitations = fs.readFileSync(`${root}/known-limitations.md`, 'utf8');
assert.match(limitations, /Party refresh tokens are stored in tab-scoped `sessionStorage`/,
  'the known-limitations ledger must describe current Party token storage, not the removed localStorage behavior');
assert.match(cloud, /window\.aymPartyAuthRead=partyAuthRead/, 'shared cloud consumers read the same Party session');
assert.match(tnSrc, /window\.aymPhoneAuthRead=phoneAuthRead/, 'page boot consumers read the tab-scoped session');
const smsPartyLogin = tnSrc.slice(tnSrc.indexOf('function loginWithPhoneCandidate(candidate)'), tnSrc.indexOf('function stepLoginOtp(prefill)'));
assert.match(smsPartyLogin, /window\.aymPartyReadOnlyCloud = true;[\s\S]*savePhoneAuthSession\(true\)[\s\S]*loginAs\(user, 'SMS OTP'\);[\s\S]*Party persisted session read-back did not match[\s\S]*close\(\);/, 'SMS Party login keeps the OTP panel visible until active and persisted session read-backs succeed');
assert.match(smsPartyLogin, /call\('persistAll'\)!==true/, 'SMS Party login must abort when ledger persistence fails');
const cloudLogin = tnSrc.slice(tnSrc.indexOf('function loginAs(u, via)'), tnSrc.indexOf('function stepForgot(prefill)'));
assert.match(cloudLogin, /var initAppNow = G\('initApp'\);[\s\S]*initAppNow\(\);[\s\S]*u\.role === 'party'[\s\S]*viewPartyDashboard[\s\S]*classList\.add\('active'\)[\s\S]*updatePartyDashboard[\s\S]*catch \(bootError\)[\s\S]*updatePartyDashboard/, 'Party login reasserts its dashboard after successful startup and recovers if startup throws');
assert.match(cloudLogin, /\[0, 250\]\.forEach[\s\S]*activeSession\.role !== 'party'[\s\S]*appRoot\.classList\.remove\('is-hidden'\)[\s\S]*loginRoot\.classList\.add\('is-hidden'\)[\s\S]*dashboard\.classList\.add\('active'\)/, 'Party dashboard is reasserted after mobile browsers finish delayed startup work using shared visibility classes');
assert.match(cloudLogin, /immediatePartyDash\.classList\.add\('active'\)[\s\S]*requestAnimationFrame\(schedulePartyInit\)[\s\S]*if \(af && p && !\(u\.role === 'party' && window\.aymPartyReadOnlyCloud\)\)/, 'the Party home gets a paint opportunity before legacy startup/table rendering');
const cloudAdoption = tnSrc.slice(tnSrc.indexOf('function commitPartyCloud(row,auth,config,tx)'), tnSrc.indexOf('function adoptPartyCloud(row,auth)'));
assert.match(tnSrc, /adoptPartyRow: function\(row,auth,config\)\{\s*return adoptPartyCloud\(row,auth,config\);/, 'the public adoption API must use the transactional commit');
assert.match(cloudAdoption, /loginAs\(user,'Email Cloud'\);[\s\S]*Party active session read-back did not match[\s\S]*close\(\);/, 'the verified-email dialog stays open until the active Party session read-back succeeds');
assert.match(cloudAdoption, /setTimeout\(function\(\)[\s\S]*refreshPartyViews\(\);[\s\S]*\},250\)/, 'secondary Party panels are refreshed after login yields to the browser');
assert.doesNotMatch(cloudLogin, /call\('initApp'\)/, 'Party login never routes dashboard startup through the swallow-errors compatibility bridge');

class Store {
  constructor(entries = {}) { this.data = new Map(Object.entries(entries)); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}
const start = tnSrc.indexOf("  var PHONE_AUTH_KEY = 'aym_phone_auth_v1';");
const end = tnSrc.indexOf('  function loginLang()', start);
assert.ok(start >= 0 && end > start, 'main Party auth storage helpers are present');
function helpers(local, tab) {
  const context = { localStorage: local, sessionStorage: tab, window: {} };
  vm.runInNewContext(`${tnSrc.slice(start, end)}\nglobalThis.api={read:phoneAuthRead,write:phoneAuthWrite,remove:phoneAuthRemove};`, context);
  return context.api;
}
const oldToken = { refresh_token: 'legacy-refresh', portal: true };
const local = new Store({ aym_phone_auth_v1: JSON.stringify(oldToken) });
const tab = new Store();
const api = helpers(local, tab);
assert.deepEqual(JSON.parse(JSON.stringify(api.read())), oldToken);
assert.equal(local.getItem('aym_phone_auth_v1'), null, 'legacy localStorage copy is removed on migration');
assert.deepEqual(JSON.parse(tab.getItem('aym_phone_auth_v1')), oldToken, 'legacy session is preserved in sessionStorage');
local.setItem('aym_phone_auth_v1', JSON.stringify({ refresh_token: 'stale' }));
assert.deepEqual(JSON.parse(JSON.stringify(api.read())), oldToken, 'tab session wins over any stale persistent copy');
assert.equal(local.getItem('aym_phone_auth_v1'), null, 'stale persistent copy is cleaned on read');
api.write({ refresh_token: 'rotated' });
assert.deepEqual(JSON.parse(tab.getItem('aym_phone_auth_v1')), { refresh_token: 'rotated' });
assert.equal(local.getItem('aym_phone_auth_v1'), null, 'writes never persist the refresh token');
api.remove();
assert.equal(tab.getItem('aym_phone_auth_v1'), null, 'sign-out clears tab session');
const nullTab = new Store({ aym_phone_auth_v1: 'null' });
const legacyLocal = new Store({ aym_phone_auth_v1: JSON.stringify(oldToken) });
const nullApi = helpers(legacyLocal, nullTab);
assert.deepEqual(JSON.parse(JSON.stringify(nullApi.read())), oldToken, 'JSON null in tab storage must not hide a legacy session');
assert.equal(legacyLocal.getItem('aym_phone_auth_v1'), null, 'the literal-null migration must remove the legacy copy');
assert.deepEqual(JSON.parse(nullTab.getItem('aym_phone_auth_v1')), oldToken, 'the literal-null migration must write and verify the tab copy');
const malformedTab = new Store({ aym_phone_auth_v1: '{broken json' });
const malformedLocal = new Store({ aym_phone_auth_v1: JSON.stringify(oldToken) });
assert.equal(helpers(malformedLocal, malformedTab).read(), null, 'malformed tab auth must fail closed instead of falling through to another copy');
assert.equal(malformedLocal.getItem('aym_phone_auth_v1'), JSON.stringify(oldToken), 'a failed read must not destroy the prior auth evidence');

const cloudStart = cloud.indexOf("  var PARTY_AUTH_KEY='aym_phone_auth_v1';");
const cloudEnd = cloud.indexOf('  function session()', cloudStart);
assert.ok(cloudStart >= 0 && cloudEnd > cloudStart, 'Party cloud auth storage helpers are present');
function cloudHelpers(localStore, tabStore) {
  const context = { localStorage: localStore, sessionStorage: tabStore, window: {} };
  vm.runInNewContext(`${cloud.slice(cloudStart, cloudEnd)}\nglobalThis.api={peek:partyAuthPeek,read:partyAuthRead,write:partyAuthWrite,remove:partyAuthRemove};`, context);
  return context.api;
}
const cloudLocal = new Store({ aym_phone_auth_v1: JSON.stringify(oldToken) });
const cloudTab = new Store();
const cloudApi = cloudHelpers(cloudLocal, cloudTab);
assert.deepEqual(JSON.parse(JSON.stringify(cloudApi.read())), oldToken, 'the cloud helper must preserve a valid legacy session during migration');
assert.equal(cloudLocal.getItem('aym_phone_auth_v1'), null, 'cloud migration must remove the persistent copy');
assert.deepEqual(JSON.parse(cloudTab.getItem('aym_phone_auth_v1')), oldToken, 'cloud migration must preserve the tab copy');
const orgToken = { portal: 'ORG', refresh_token: 'legacy-org-refresh', supabaseUrl: 'https://party.test', publishableKey: 'key' };
const orgLocal = new Store({ aym_phone_auth_v1: JSON.stringify(orgToken) });
const orgTab = new Store({ aym_phone_auth_v1: 'null' });
assert.deepEqual(JSON.parse(JSON.stringify(cloudHelpers(orgLocal, orgTab).read())), orgToken, 'legacy portal: ORG and literal-null tab migration must remain compatible');
assert.equal(orgLocal.getItem('aym_phone_auth_v1'), null, 'the legacy ORG session must migrate out of persistent storage');
const cloudMalformedLocal = new Store({ aym_phone_auth_v1: JSON.stringify(oldToken) });
const cloudMalformedTab = new Store({ aym_phone_auth_v1: '{broken json' });
assert.equal(cloudHelpers(cloudMalformedLocal, cloudMalformedTab).read(), null, 'malformed cloud tab auth must fail closed');
assert.equal(cloudMalformedLocal.getItem('aym_phone_auth_v1'), JSON.stringify(oldToken), 'a malformed cloud read must not destroy prior evidence');
const stickyLocal = new Store({ aym_phone_auth_v1: JSON.stringify({ refresh_token: 'stale' }) });
stickyLocal.removeItem = () => {};
const stickyTab = new Store({ aym_phone_auth_v1: JSON.stringify(oldToken) });
assert.equal(cloudHelpers(stickyLocal, stickyTab).read(), null, 'a failed persistent-copy removal must not be reported as a valid read');
const ghostTab = new Store();ghostTab.setItem = () => {};
assert.equal(cloudHelpers(new Store(), ghostTab).write({ refresh_token: 'rotated' }), false, 'a no-op auth write must fail read-back');
const removeTab = new Store({ aym_phone_auth_v1: JSON.stringify(oldToken) });removeTab.removeItem = () => {};
assert.equal(cloudHelpers(new Store(), removeTab).remove(), false, 'a no-op auth removal must fail read-back');
console.log('PASS: Party refresh-token storage is tab-scoped, legacy migration/rotation/sign-out and read-back failures behave safely');
