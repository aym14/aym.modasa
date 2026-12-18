#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require('jsdom');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'party-mobile-email-login.js'), 'utf8');
const wait = (ms = 30) => new Promise(resolve => setTimeout(resolve, ms));

async function run() {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="loginOverlay"><input id="loginUsername"></div></body></html>', {
    runScripts: 'outside-only', pretendToBeVisual: true,
    url: 'https://example.invalid/aym.modasa/', virtualConsole: new VirtualConsole(),
  });
  const w = dom.window, d = w.document;
  w.loginText = (en, gu) => en;
  w.aymRetranslate = () => {};
  w.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('licensing-config.json')) return { ok: true, json: async () => ({ supabaseUrl: 'https://demo.supabase.co', publishableKey: 'test-key' }) };
    const body = JSON.parse(opts.body || '{}');
    if (u.includes('party-mobile-registration') && body.action === 'verify_mobile') {
      return { ok: true, status: 200, json: async () => ({ status: 'registered', party_ref: 'party-1' }) };
    }
    if (u.includes('party-mobile-email-otp') && body.action === 'send') return { ok: true, status: 200, json: async () => ({ ok: true }) };
    if (u.includes('party-mobile-email-otp') && body.action === 'verify') {
      return { ok: true, status: 200, json: async () => ({ session: { access_token: 'access', refresh_token: 'refresh' }, user: { id: 'user-1', email: 'party@example.com' } }) };
    }
    throw new Error('Unexpected request: ' + u + ' ' + JSON.stringify(body));
  };
  try {
    w.eval(source);
    w.AYMPartyPasswordLogin.setup('');
    const overlay = () => d.getElementById('aymMobileEmailOtpOverlay');
    const card = () => overlay() && overlay().querySelector('.card');
    assert.equal(card().dataset.resetStage, '1');
    assert.equal(card().querySelectorAll('.reset-dots i').length, 3, 'header has exactly three progress dots');
    assert.equal(card().querySelector('.reset-dots i.now').className, 'now', 'first dot is active at mobile step');
    assert.equal(card().querySelector('[data-reg]').hidden, true, 'New Registration is omitted from password reset');
    assert.match(card().querySelector('.reset-back').textContent, /Login/);

    card().querySelector('#aymMobile').value = '9012345678';
    card().querySelector('[data-main]').click();
    await wait(); await wait();
    assert.equal(card().dataset.resetStage, '2', 'sending OTP advances to step 2');
    assert.equal(card().querySelector('.reset-dots i.now'), card().querySelectorAll('.reset-dots i')[1]);
    assert.equal(card().querySelector('[data-reg]').hidden, false, 'resend code is available on the OTP step');

    card().querySelector('#aymEmailOtp').value = '123456';
    card().querySelector('[data-main]').click();
    await wait(); await wait();
    assert.equal(card().dataset.resetStage, '3', 'verified OTP advances to password creation');
    assert.equal(card().querySelector('.reset-dots i.now'), card().querySelectorAll('.reset-dots i')[2]);
    card().querySelector('[data-reset-back]').click();
    assert.equal(card().dataset.resetStage, '2', 'back from password step returns to OTP step');
    assert.equal(card().querySelector('[data-main]').textContent, 'Verify code');

    card().querySelector('[data-reset-close]').click();
    assert.equal(overlay(), null, 'close control dismisses the dialog');
    w.AYMPartyPasswordLogin.setup('');
    card().querySelector('[data-reset-back]').click();
    assert.equal(overlay(), null, 'back from first step returns to login');
    console.log('PASS: password reset header, step navigation, resend, no registration option, and close behavior');
  } finally { dom.window.close(); }
}
run().catch(error => { console.error('FAIL: password reset dialog — ' + error.stack); process.exitCode = 1; });
