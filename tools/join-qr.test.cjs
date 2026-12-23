#!/usr/bin/env node
/*
 * tools/join-qr.test.cjs — "Join QR એ જ જગ્યાએ દેખાય જે જગ્યાએ માંગ્યો છે"
 *
 * Settings → Cloud Sync has a "Join QR બનાવો" button for pairing a second trusted
 * admin device. It used to hand off to window.openJoinQr(), a body-level
 * modal — from inside the Cloud Sync panel that read as "the QR went off to the main
 * dashboard", because the code was painted outside the section the admin was working
 * in. It now renders inline, in a host the panel owns (nsJoinQrHost), and the in-app
 * "Scan Join QR" camera flow is gone (the other phone's own camera opens the link).
 *
 * This test runs the shipped inline-QR functions from site/index.html in a tiny DOM
 * stub, so the behaviour — not just the markup — is pinned:
 *
 *   1. pressing the button draws the QR into the panel host (image + link), never a
 *      page-level modal, and marks the button expanded for the screen reader
 *   2. without saved cloud settings it says so instead of showing a stale QR
 *   3. the fixed auto-update link is re-drawn when the toggle or a Cloud save changes
 *      it, but the QR is not painted over a hidden host
 *   4. છુપાવો hides the host again and the modal is only a fallback when the panel
 *      was never built
 *   5. the removed Join-QR scanner cannot come back (no camera permission is needed
 *      for a flow that only reads a link)
 *
 * Run: node tools/join-qr.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
const pageCss = html + '\n' + fs.readdirSync(path.join(ROOT, 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(path.join(ROOT, 'site', 'modules', f), 'utf8')).join('\n');
/* ns2026-topnav block moved into modules/ns2026-topnav-js.js (monolith
   extraction slice 19): assert the wiring, then check page + module — the
   same content set the single html source had. */
assert(html.includes('<script id="ns2026-topnav-js" src="./modules/ns2026-topnav-js.js"></script>'), 'ns2026-topnav module must stay wired into the page');
const tnSrc = html + '\n' + fs.readFileSync(path.join(ROOT, 'site', 'modules', 'ns2026-topnav-js.js'), 'utf8');

let passed = 0;
const failures = [];

function assert(condition, message) { if (!condition) throw new Error(message); }
/* checks are collected and awaited in order, because copy/share go through promises */
const pending = [];
function check(name, fn) { pending.push({ name, fn }); }

/* ------------------------------------------------------------------ *
 * The shipped code, with a stub DOM                                   *
 * ------------------------------------------------------------------ */

function extractJoinQr() {
  const start = tnSrc.indexOf('  function nsJoinQrAvailable()');
  if (start < 0) throw new Error('the inline Join QR block is missing from site/index.html');
  const end = tnSrc.indexOf('  try { window.aymLoginCloudPull', start);
  if (end < 0) throw new Error('the inline Join QR block has no end anchor');
  return tnSrc.slice(start, end);
}

function makeEnv(options) {
  const opts = options || {};
  const registry = new Map();
  const toasts = [];
  const mk = (id, extra) => Object.assign({
    id,
    hidden: false,
    checked: false,
    value: '',
    src: '',
    textContent: '',
    style: {},
    attrs: {},
    setAttribute(name, value) { this.attrs[name] = String(value); },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; },
    removeAttribute(name) { delete this.attrs[name]; },
    scrollIntoView() { this.scrolled = true; },
    focus() {},
    appendChild() {},
    removeChild() {},
    remove() {},
    addEventListener() {},
    querySelectorAll() { return []; },
    querySelector() { return null; },
    closest() { return null; },
    classList: { contains() { return false; }, add(name) { this.lastAdded = name; }, remove(name) { this.lastRemoved = name; }, toggle() {} }
  }, extra || {});

  if (!opts.noPanel) {
    registry.set('nsJoinQrHost', mk('nsJoinQrHost', { hidden: true }));
    registry.set('nsJoinQrImage', mk('nsJoinQrImage'));
    registry.set('nsJoinQrLinkText', mk('nsJoinQrLinkText'));
    registry.set('nsJoinQrBtn', mk('nsJoinQrBtn', { attrs: { 'aria-expanded': 'false', 'aria-controls': 'nsJoinQrHost' } }));
    registry.set('nsJoinQrLiveToggle', mk('nsJoinQrLiveToggle'));
  }

  const clipboardCalls = [];
  const shares = [];
  const downloads = [];

  const sandbox = {
    console,
    document: {
      getElementById(id) { return registry.has(id) ? registry.get(id) : null; },
      createElement(tag) { return mk('<' + tag + '>', { tagName: String(tag).toUpperCase(), click() { downloads.push(this.download || ''); }, select() {} }); },
      body: { appendChild(child) { if (child && child.id) registry.set(child.id, child); } },
      querySelectorAll() { return []; },
      querySelector() { return null; }
    },
    navigator: {
      clipboard: { writeText(value) { clipboardCalls.push(value); return Promise.resolve(); } },
      share: opts.noShare ? undefined : (data) => { shares.push(data); return Promise.resolve(); },
      canShare: undefined
    },
    execCommand() { return true; },
    URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} },
    showToast(message) { toasts.push(message); },
    cloudCfg: opts.cloudCfg === undefined ? { provider: 'jsonbin', apiKey: 'key-1', binId: 'bin-1' } : opts.cloudCfg,
    nsConfigComplete() { return opts.configComplete !== false; },
    nsMakeJoinLink(live) { return 'https://app.test/aym/#join=' + (live ? 'LINK-FIXED' : 'LINK-ONCE'); },
    setTimeout(fn) { return 0; },
    clearTimeout() {},
    Promise
  };
  /* Browser global lexical bindings (like top-level const LedgerFeatures) are
     visible as bare identifiers but are not properties of window. */
  const browserWindow = new Proxy(sandbox, {
    get(target, key, receiver) { return key === 'LedgerFeatures' ? undefined : Reflect.get(target, key, receiver); },
    set(target, key, value, receiver) { return Reflect.set(target, key, value, receiver); }
  });
  sandbox.window = browserWindow;
  sandbox.self = browserWindow;
  sandbox.globalThis = sandbox;
  sandbox.LedgerFeatures = { qr: { makeQrDataUrl: (text, size) => (text ? 'data:image/gif;base64,QR-' + size : '') } };
  sandbox.qrcode = function () { return { addData() {}, make() {}, createDataURL: () => 'data:image/gif;base64,QR' }; };
  let modalOpened = 0;
  sandbox.openJoinQr = function () { modalOpened += 1; };

  vm.createContext(sandbox);
  vm.runInContext('(function(){' + extractJoinQr() + '\n})();', sandbox, { filename: 'join-qr.js' });
  return { sandbox, registry, toasts, clipboardCalls, shares, downloads, modalOpenCount: () => modalOpened };
}

/* ------------------------------------------------------------------ *
 * Checks                                                             *
 * ------------------------------------------------------------------ */

console.log('\nAYM Smart Ledger — Join QR inside Cloud Sync\n');

check('the Join QR block evaluates against a stub DOM', () => {
  const env = makeEnv();
  assert(typeof env.sandbox.aymJoinQrRender === 'function', 'aymJoinQrRender is not exposed');
  assert(typeof env.sandbox.aymJoinQrToggle === 'function', 'aymJoinQrToggle is not exposed');
  assert(typeof env.sandbox.aymJoinQrHide === 'function', 'aymJoinQrHide is not exposed');
  assert(/id="nsJoinQrImage" class="ns-join-qr-image is-hidden"/.test(tnSrc), 'the QR image must start hidden with the shared class');
  assert(!/img\.style\.display/.test(extractJoinQr()), 'the QR image must use class-based visibility');
});

check('pressing the button paints the QR inside the panel, not in a modal', () => {
  const env = makeEnv();
  assert(env.sandbox.window.LedgerFeatures === undefined, 'the test must model top-level const bindings not being window properties');
  env.sandbox.aymJoinQrToggle();
  const host = env.registry.get('nsJoinQrHost');
  const img = env.registry.get('nsJoinQrImage');
  assert(host.hidden === false, 'the host stayed hidden');
  assert(img.src === 'data:image/gif;base64,QR-5', 'the QR image was not drawn: ' + JSON.stringify(img.src));
  assert(img.classList.lastRemoved === 'is-hidden', 'a generated QR image must be revealed with the shared class');
  assert(env.registry.get('nsJoinQrLinkText').textContent === 'https://app.test/aym/#join=LINK-ONCE',
    'the join link text is wrong: ' + JSON.stringify(env.registry.get('nsJoinQrLinkText').textContent));
  assert(env.registry.get('nsJoinQrBtn').getAttribute('aria-expanded') === 'true', 'the button must report aria-expanded=true when open');
  assert(env.modalOpenCount() === 0, 'the body-level modal must not be used while the panel exists');
  assert(host.scrolled === true, 'the freshly drawn QR must be scrolled into view (it sits below the buttons)');
});

check('unsaved cloud settings say so instead of showing a stale QR', () => {
  const env = makeEnv({ configComplete: false });
  env.sandbox.aymJoinQrToggle();
  assert(env.registry.get('nsJoinQrHost').hidden === true, 'the host must stay hidden without a saved config');
  assert(env.toasts.some((m) => /Cloud/.test(m)), 'expected a "set the cloud first" toast, got ' + JSON.stringify(env.toasts));
});

check('the fixed auto-update link is honoured when the toggle is on', () => {
  const env = makeEnv();
  env.registry.get('nsJoinQrLiveToggle').checked = true;
  env.sandbox.aymJoinQrRender();
  assert(/LINK-FIXED/.test(env.registry.get('nsJoinQrLinkText').textContent),
    'the fixed link was not used: ' + env.registry.get('nsJoinQrLinkText').textContent);
});

check('saving new cloud settings redraws an open QR, and never a hidden one', () => {
  const env = makeEnv();
  let cloudUiRan = 0;
  env.sandbox.updateCloudUI = function () { cloudUiRan += 1; return 'ran'; };
  env.sandbox.aymJoinQrToggle();                                  /* first draw installs the save hook */
  assert(/LINK-ONCE/.test(env.registry.get('nsJoinQrLinkText').textContent), 'the first draw should show the one-time link');
  env.registry.get('nsJoinQrLiveToggle').checked = true;          /* the admin saved a changed config */
  assert(env.sandbox.updateCloudUI() === 'ran', 'the original updateCloudUI must still run');
  assert(cloudUiRan === 1, 'the wrapper must call through exactly once');
  assert(/LINK-FIXED/.test(env.registry.get('nsJoinQrLinkText').textContent),
    'the open QR was not redrawn after the save: ' + env.registry.get('nsJoinQrLinkText').textContent);
  env.sandbox.aymJoinQrHide();
  env.registry.get('nsJoinQrLiveToggle').checked = false;
  env.sandbox.updateCloudUI();
  assert(/LINK-FIXED/.test(env.registry.get('nsJoinQrLinkText').textContent),
    'a hidden QR must be left alone, but it was repainted to ' + env.registry.get('nsJoinQrLinkText').textContent);
});
check('છુપાવો closes the host and the button stops reporting expanded', () => {
  const env = makeEnv();
  env.sandbox.aymJoinQrToggle();
  env.sandbox.aymJoinQrHide();
  assert(env.registry.get('nsJoinQrHost').hidden === true, 'the host stayed open');
  assert(env.registry.get('nsJoinQrBtn').getAttribute('aria-expanded') === 'false', 'aria-expanded must go back to false');
});

check('the modal stays only as a fallback when the panel was never built', () => {
  const env = makeEnv({ noPanel: true });
  env.sandbox.aymJoinQrToggle();
  assert(env.modalOpenCount() === 1, 'with no inline host the old modal must still open once, saw ' + env.modalOpenCount());
});

check('copy fallback textarea uses the stylesheet-backed offscreen helper class', () => {
  assert(tnSrc.includes("ta.className = 'aym-offscreen-copy-input'") && !tnSrc.includes("ta.style.cssText = 'position:fixed;left:-9999px;top:0'"), 'Join QR copy fallback must not use inline positioning');
  assert(/\.aym-offscreen-copy-input\s*\{[^}]*position:\s*fixed;[^}]*left:\s*-9999px;[^}]*top:\s*0;/.test(pageCss), 'the offscreen copy class must preserve the textarea positioning');
});

check('copy, share and download each use the link that is on screen', async () => {
  const env = makeEnv();
  env.sandbox.aymJoinQrRender();
  env.sandbox.aymJoinQrCopy();
  await Promise.resolve();
  assert(env.clipboardCalls[0] === 'https://app.test/aym/#join=LINK-ONCE', 'clipboard got ' + JSON.stringify(env.clipboardCalls));
  env.sandbox.aymJoinQrShare();
  await Promise.resolve();
  assert(env.shares.length === 1 && /#join=/.test(env.shares[0].url), 'share payload wrong: ' + JSON.stringify(env.shares));
  env.sandbox.aymJoinQrDownload();
  assert(env.downloads.some((name) => /aym-join-qr/.test(name)), 'no QR download was triggered: ' + JSON.stringify(env.downloads));
});

check('share falls back to copying when the platform has no share sheet', async () => {
  const env = makeEnv({ noShare: true });
  env.sandbox.aymJoinQrRender();
  await env.sandbox.aymJoinQrShare();
  assert(env.clipboardCalls.length === 1, 'expected the copy fallback, clipboard saw ' + JSON.stringify(env.clipboardCalls));
});

check('the in-app Join-QR scanner is gone from the shell', () => {
  for (const gone of ['nsJoinScanBtn', "openQrScanner('join')", 'qrJoinManualBlock', 'qrJoinManualInput', 'fmQrJoinManualPick', 'scanJoinLabel'])
    assert(html.indexOf(gone) < 0, 'the Join-QR scanner came back (' + gone + ')');
  assert(/_scanMode = mode === 'entry' \? 'entry' : 'passbook';/.test(html), 'the camera scanner should only keep the member-card modes');
});

check('the real Cloud Sync initializer inserts QR markup without stringifying its host element', () => {
  const start = tnSrc.indexOf('  function nsJoinUiInit(){');
  const end = tnSrc.indexOf('  /* ---- Join QR: shown right inside Settings', start);
  assert(start >= 0 && end > start, 'the Cloud Sync initializer must exist');
  let inserted = null;
  const cloudConfig = { id: 'jsonbinConfigBlock', nextSibling: null };
  cloudConfig.parentNode = { insertBefore(node) { inserted = node; return node; } };
  const sandbox = {
    document: {
      getElementById(id) { return id === 'jsonbinConfigBlock' ? cloudConfig : null; },
      createElement(tag) { return { tagName: tag.toUpperCase(), addEventListener() {}, set innerHTML(value) { this._html = value; }, get innerHTML() { return this._html; } }; }
    },
    aymRefreshLoginCopy() {}
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext('(function(){' + tnSrc.slice(start, end) + '\nnsJoinUiInit();})();', sandbox, { filename: 'cloud-sync-join-ui.js' });
  assert(inserted, 'the Join QR panel was not inserted next to Cloud Sync settings');
  assert(inserted.innerHTML.includes('id="nsJoinQrHost"'), 'the inserted panel lacks the inline QR host');
  assert(inserted.innerHTML.includes('id="nsJoinQrImage"'), 'the inserted panel lacks the QR image element');
  assert(!inserted.innerHTML.includes('[object HTMLDivElement]'), 'the DOM host was stringified into the visible panel');
});

check('the panel keeps the three admin affordances it needs', () => {
  assert(tnSrc.includes('id="nsJoinQrBtn"'), 'Create Join QR button must stay');
  assert(tnSrc.includes('id="nsJoinFileBtn"'), 'sync-config.json download must stay');
  assert(tnSrc.includes('data-aym-login-copy="cloudJoinTitle"'), 'the join panel heading must stay translated by the login copy module');
  const joinUiStart=tnSrc.indexOf('function nsJoinUiInit(){');
  const joinUiEnd=tnSrc.indexOf('function nsJoinQrAvailable(){',joinUiStart);
  const joinUiSource=tnSrc.slice(joinUiStart,joinUiEnd);
  assert(joinUiStart >= 0 && joinUiEnd > joinUiStart, 'the Cloud Sync Join panel initializer must exist');
  assert(/panel\.innerHTML =[\s\S]*?class="ns-join-panel-separator"[\s\S]*?class="ns-join-qr-host"[\s\S]*?<\/div><\/div>';\s*host\.parentNode\.insertBefore\(panel, host\.nextSibling\);/.test(joinUiSource), 'Join QR markup must be assigned before the panel is inserted (do not concatenate insertBefore\u2019s returned element into innerHTML)');
  for (const className of ['ns-join-qr-host','ns-join-qr-toolbar','ns-join-qr-live-toggle-label','ns-join-qr-image-wrap','ns-join-qr-image','ns-join-qr-link','ns-join-qr-actions','ns-join-qr-footer-hint']) assert(joinUiSource.includes(className), 'Join QR styling class missing: ' + className);
  assert(!joinUiSource.includes('style='), 'Join QR panel markup should not use inline styles');
  assert(/\.ns-join-qr-host\s*\{[^}]*margin-top:\s*10px;[^}]*background:\s*#fff/.test(pageCss), 'Join QR host CSS should preserve its panel appearance');
  assert(/\.ns-join-qr-image\s*\{[^}]*width:\s*min\(236px, 70vw\);[^}]*image-rendering:\s*pixelated/.test(pageCss), 'QR image sizing belongs in CSS');
  assert(tnSrc.includes("'<div class=\"ns-join-panel-separator\">' +") && tnSrc.includes("'<div class=\"ns-join-panel-title\">📲 <span data-aym-login-copy=\"cloudJoinTitle\">"), 'the Join panel separator and heading use their CSS classes');
  assert(tnSrc.includes("class=\"fc-hint ns-join-panel-hint\""), 'the Join panel hint uses its CSS class');
  assert(/\.ns-join-panel-separator\s*\{\s*margin-top:\s*14px;\s*border-top:\s*1px dashed #cbd5d1;\s*padding-top:\s*12px\s*\}/.test(pageCss), 'Join panel separator styles are preserved');
  assert(/\.ns-join-panel-title\s*\{\s*font-weight:\s*800;\s*margin-bottom:\s*8px\s*\}/.test(pageCss), 'Join panel heading styles are preserved');
  assert(/\.ns-join-panel-hint\s*\{\s*margin-top:\s*8px\s*\}/.test(pageCss), 'Join panel hint spacing is preserved');
});

(async function run() {
  for (const item of pending) {
    try {
      await item.fn();
      passed += 1;
      console.log('  \u2713 ' + item.name);
    } catch (err) {
      const msg = (err && err.message) || String(err);
      failures.push(item.name + ' \u2192 ' + msg.split('\n')[0]);
      console.log('  \u2717 ' + item.name + '\n      ' + msg);
    }
  }
  if (failures.length) {
    console.log('\n\u2717 ' + failures.length + ' of ' + (passed + failures.length) + ' checks failed');
    failures.forEach((f) => console.log('  - ' + f));
    process.exitCode = 1;
  } else {
    console.log('\n\u2713 all ' + passed + ' checks passed');
  }
})();
