'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const root = require('node:path').resolve(__dirname, '..');
const html = fs.readFileSync(`${root}/index.html`, 'utf8');
const cloud = fs.readFileSync(`${root}/party-cloud.js`, 'utf8');
const login = fs.readFileSync(`${root}/party-mobile-email-login.js`, 'utf8');
for (const [name, source] of [['main auth', html], ['Party cloud', cloud], ['Party login', login]]) {
  assert.match(source, /sessionStorage\.setItem\([^\n]*(?:aym_phone_auth_v1|PARTY_AUTH_KEY|PHONE_AUTH_KEY)/, `${name}: session is saved in tab-scoped storage`);
  assert.match(source, /localStorage\.removeItem\([^\n]*(?:aym_phone_auth_v1|PARTY_AUTH_KEY|PHONE_AUTH_KEY)/, `${name}: legacy persistent token is removed`);
}
assert.match(html, /function phoneAuthRead\(\)[\s\S]*?sessionStorage\.getItem\(PHONE_AUTH_KEY\)[\s\S]*?localStorage\.getItem\(PHONE_AUTH_KEY\)/, 'main auth migrates legacy session only after checking tab storage');
assert.match(cloud, /function partyAuthRead\(\)[\s\S]*?sessionStorage\.getItem\(PARTY_AUTH_KEY\)[\s\S]*?localStorage\.getItem\(PARTY_AUTH_KEY\)/, 'Party cloud migrates legacy session only after checking tab storage');
assert.doesNotMatch(cloud, /localStorage\.setItem\([^\n]*aym_phone_auth_v1/, 'Party cloud never persists its auth payload');
assert.doesNotMatch(login, /localStorage\.setItem\([^\n]*aym_phone_auth_v1/, 'Party login never persists its auth payload');
const limitations = fs.readFileSync(`${root}/known-limitations.md`, 'utf8');
assert.match(limitations, /Party refresh tokens are stored in tab-scoped `sessionStorage`/,
  'the known-limitations ledger must describe current Party token storage, not the removed localStorage behavior');
assert.match(cloud, /window\.aymPartyAuthRead=partyAuthRead/, 'shared cloud consumers read the same Party session');
assert.match(html, /window\.aymPhoneAuthRead=phoneAuthRead/, 'page boot consumers read the tab-scoped session');
const smsPartyLogin = html.slice(html.indexOf('function loginWithPhoneCandidate(candidate)'), html.indexOf('function stepLoginOtp(prefill)'));
assert.match(smsPartyLogin, /window\.aymPartyReadOnlyCloud = true;[\s\S]*savePhoneAuthSession\(true\);[\s\S]*loginAs\(user, 'SMS OTP'\);\s*close\(\);/, 'Party login keeps the OTP panel visible until loginAs succeeds, preventing a blank screen if session setup throws');
const cloudLogin = html.slice(html.indexOf('function loginAs(u, via)'), html.indexOf('function stepForgot(prefill)'));
assert.match(cloudLogin, /var initAppNow = G\('initApp'\);[\s\S]*initAppNow\(\);[\s\S]*u\.role === 'party'[\s\S]*viewPartyDashboard[\s\S]*classList\.add\('active'\)[\s\S]*updatePartyDashboard[\s\S]*catch \(bootError\)[\s\S]*updatePartyDashboard/, 'Party login reasserts its dashboard after successful startup and recovers if startup throws');
assert.match(cloudLogin, /\[0, 250\]\.forEach[\s\S]*activeSession\.role !== 'party'[\s\S]*appRoot\.classList\.remove\('is-hidden'\)[\s\S]*loginRoot\.classList\.add\('is-hidden'\)[\s\S]*dashboard\.classList\.add\('active'\)/, 'Party dashboard is reasserted after mobile browsers finish delayed startup work using shared visibility classes');
assert.match(cloudLogin, /immediatePartyDash\.classList\.add\('active'\)[\s\S]*requestAnimationFrame\(schedulePartyInit\)[\s\S]*if \(af && p && !\(u\.role === 'party' && window\.aymPartyReadOnlyCloud\)\)/, 'the Party home gets a paint opportunity before legacy startup/table rendering');
const cloudAdoption = html.slice(html.indexOf('function adoptPartyCloud(row,auth)'), html.indexOf('window.AYMPO ='));
assert.match(cloudAdoption, /loginAs\(user,'Email Cloud'\);close\(\)/, 'verified-email dialog stays open until cloud Party session setup returns, preventing a white screen on setup failure');
assert.match(cloudAdoption, /setTimeout\(function\(\)[\s\S]*refreshPartyViews\(\);[\s\S]*\},250\)/, 'secondary Party panels are refreshed after login yields to the browser');
assert.match(cloudAdoption, /loginAs\(user,'Email Cloud'\);close\(\)/, 'verified-email dialog stays open until cloud Party session setup returns, preventing a white screen on setup failure');
assert.doesNotMatch(cloudLogin, /call\('initApp'\)/, 'Party login never routes dashboard startup through the swallow-errors compatibility bridge');

class Store {
  constructor(entries = {}) { this.data = new Map(Object.entries(entries)); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}
const start = html.indexOf("  var PHONE_AUTH_KEY = 'aym_phone_auth_v1';");
const end = html.indexOf('  function loginLang()', start);
assert.ok(start >= 0 && end > start, 'main Party auth storage helpers are present');
function helpers(local, tab) {
  const context = { localStorage: local, sessionStorage: tab, window: {} };
  vm.runInNewContext(`${html.slice(start, end)}\nglobalThis.api={read:phoneAuthRead,write:phoneAuthWrite,remove:phoneAuthRemove};`, context);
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
console.log('PASS: Party refresh-token storage is tab-scoped, migration/rotation/sign-out behave, and no persistent writes remain');
