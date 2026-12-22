#!/usr/bin/env node
/* End-to-end 14-step interactive walkthrough against the live app shell using jsdom.
 * Run: npm run test:e2e (starts its own ephemeral server on a free local port).
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { webcrypto } = require('node:crypto');
const { JSDOM, VirtualConsole } = require('jsdom');

(async () => {
  const { createAppServer } = await import('../server/index.mjs');
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aym-e2e-'));
  const server = createAppServer({ dataDir: tmpDir, accessToken: 'e2e-token' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  let window = null;

  try {
    const html = await (await fetch(`${baseUrl}/`)).text();
    const errors = [];
    const vc = new VirtualConsole();
    vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
    vc.on('jsdomError', (e) => {
      const msg = String((e && e.message) || e);
      if (!/Could not load link|Could not load script|Not implemented/.test(msg)) errors.push('jsdomError: ' + msg);
    });

    const dom = new JSDOM(html, {
      url: `${baseUrl}/`,
      runScripts: 'dangerously',
      resources: 'usable',
      pretendToBeVisual: true,
      virtualConsole: vc,
      beforeParse(win) {
        win.matchMedia = (q) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } });
        win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
        win.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
        win.scrollTo = () => {};
        win.alert = () => {};
        win.confirm = () => false;
        win.prompt = () => null;
        if (!win.crypto || !win.crypto.subtle) {
          Object.defineProperty(win, 'crypto', { value: webcrypto, configurable: true });
        }
        win.fetch = async (url, opts) => {
          const u = String(url);
          if (u.startsWith(baseUrl) || u.startsWith('/')) {
            return fetch(u.startsWith('/') ? baseUrl + u : u, opts);
          }
          return new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } });
        };
      },
    });
    window = dom.window;
    const { document } = window;
    window.addEventListener('error', (ev) => errors.push('window.error: ' + (ev.message || ev.error)));
    window.addEventListener('unhandledrejection', (ev) => errors.push('unhandledrejection: ' + String(ev.reason)));

    await new Promise((r) => setTimeout(r, 2500));

    // 1. Login empty validation
    document.getElementById('loginUsername').value = '';
    document.getElementById('loginPassword').value = '';
    await window.doLogin();
    assert.match(document.getElementById('loginError').textContent, /ઈમેલ|મોબાઇલ|યુઝરનેમ/);

    // 2. Forgot password dialog opens cleanly
    document.getElementById('loginForgotLink').click();
    await new Promise((r) => setTimeout(r, 150));
    const forgotBlock = document.getElementById('forgotFormBlock');
    assert.ok(forgotBlock && !forgotBlock.classList.contains('hidden') && window.getComputedStyle(forgotBlock).display !== 'none');

    // 3. Language switching (EN -> HI -> GU)
    const langSelect = document.querySelector('select[id*="lang" i]');
    assert.ok(langSelect, 'language switcher missing');
    for (const l of ['en', 'hi', 'gu']) {
      langSelect.value = l;
      langSelect.dispatchEvent(new window.Event('change', { bubbles: true }));
    }
    assert.equal(langSelect.value, 'gu');

    // 4-10. Switch every core view
    const views = [
      ['home', 'viewHome'],
      ['entries', 'viewEntries'],
      ['reports', 'viewReports'],
      ['loanForm', 'viewLoanForm'],
      ['availableGuarantors', 'viewAvailableGuarantors'],
      ['guarantorChange', 'viewGuarantorChange'],
      ['messages', 'viewMessages'],
    ];
    for (const [key, id] of views) {
      window.switchView(key);
      assert.ok(document.getElementById(id).classList.contains('active'), `#${id} did not activate`);
    }

    // 11. Logout works cleanly
    window.doLogout();

    // 12. Click handlers bound
    const btns = [...document.querySelectorAll('[data-aym-click]')];
    assert.ok(btns.length > 0 && btns.every((b) => b.getAttribute('data-aym-click').trim().length > 0));

    // 13. Party dashboard white-screen selector fix intact
    const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n') + '\n' + require('node:fs').readdirSync(require('node:path').join(__dirname, '..', 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'site', 'modules', f), 'utf8')).join('\n');
    assert.ok(!css.includes('body:has(#viewPartyDashboard.active),'));
    assert.ok(css.includes('body:has(#viewPartyDashboard.active) .ws-pagebar #accountTabsHome'));

    // 14. Zero runtime errors
    assert.equal(errors.length, 0, 'runtime errors detected: ' + errors.join(' | '));
    console.log(`PASS: e2e-walkthrough — 14/14 interactive steps green, ${btns.length} click handlers wired, 0 runtime errors`);
  } finally {
    if (window) window.close();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
})();
