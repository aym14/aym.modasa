#!/usr/bin/env node
/* AYM Smart Ledger — login-card boot probe (manual, NOT part of `npm test`).

   * {
   *   "why": "The static tests in this repo grep the shipped files; they cannot see a browser
   *     hang. v1.2.124 shipped with a MutationObserver that re-armed itself forever (an
   *     attribute-watching observer ran a painter that wrote a class on every pass), and the only
   *     check that caught it was this probe: the login card never finished building, so the boot
   *     splash stayed up and Chrome offered 'Page Unresponsive'.",
   *   "how": "Boot site/index.html plus the login modules in jsdom, count how often each
   *     MutationObserver callback fires, and report where the Admin restore panel landed. A
   *     healthy build finishes booting and every observer stays bounded; a re-arming loop shows up
   *     as one callback named in `cb.name` firing thousands of times and no probe lines at all.",
   *   "run": "npm i --no-save jsdom && mkdir -p /tmp/boot && cp site/index.html site/*.js /tmp/boot/ && node tools/login-boot-probe.cjs /tmp/boot",
   *   "keep": "the per-observer attribution is the part worth keeping — a stack trace points at the
   *     MutationObserver constructor, which tells you nothing about which module loops."
   * }
   *
   * Exits 1 when the page never booted, when one callback fires more than BOOT_BUDGET times, when
   * the restore box lands inside the help-links row, or when opening it leaves the login form
   * visible — the box is meant to replace the form the way `Set / Reset Party Password` does.  On a build whose loop runs during
   * module eval (v1.2.124) the probe prints nothing at all and has to be killed — run it under
   * `timeout 120`; silence is the failure. */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const LocalResourceLoader = require('./local-resource-loader.cjs');

const dir = path.resolve(process.argv[2] || 'site');
const BOOT_MS = Number(process.argv[3] || 1400);
const BOOT_BUDGET = 4000;            /* the loop variant hit 5 000+ in the same window */
const MODULES = ['party-cloud.js', 'party-mobile-email-login.js', 'admin-account-recovery.js',
  'push-notify.js', 'party-requests.js'];

const problems = [];
let total = 0;
const counts = new Map();
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => {
  const text = String(e && e.message || '');
  /* jsdom has no canvas and no matchMedia — the app catches both, so they are noise here */
  if (/getContext|matchMedia/.test(text)) return;
  problems.push('page threw: ' + text.slice(0, 160));
});

const dom = new JSDOM(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), {
  runScripts: 'dangerously', resources: LocalResourceLoader(dir), pretendToBeVisual: true, virtualConsole: vc,
  url: 'https://example.invalid/aym.modasa/index.html',
  beforeParse(window) {
    const Real = window.MutationObserver;
    window.MutationObserver = class extends Real {
      constructor(callback) {
        const named = callback.name || 'anonymous';
        super(function (records, observer) {
          total++;
          counts.set(named, (counts.get(named) || 0) + 1);
          return callback.call(this, records, observer);
        });
      }
    };
  },
});

setTimeout(() => {
  for (const name of MODULES) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) continue;
    try { dom.window.eval(fs.readFileSync(file, 'utf8')); }
    catch (e) { problems.push(name + ' threw: ' + String(e.message).slice(0, 140)); }
  }
}, 200);

/* jsdom has no layout engine, so the cursor promise is read off the shipped stylesheet */
function cursorOf(doc, sel) {
  const style = [...doc.querySelectorAll('style')].map((x) => x.textContent).join('\n');
  const extra = require('node:fs').readdirSync(require('node:path').join(__dirname, '..', 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'site', 'modules', f), 'utf8')).join('\n');
  const styleAll = style + '\n' + extra;
  const at = styleAll.indexOf(sel);
  if (at < 0) return 'rule missing';
  const body = styleAll.slice(at, styleAll.indexOf('}', at));
  return /cursor:\s*pointer/.test(body) ? 'pointer' : 'NOT a pointer';
}

setTimeout(() => {
  const doc = dom.window.document;
  /* the card is built by boot: `#loginFormBlock` exists with its fields and its help row */
  const card = doc.getElementById('loginFormBlock');
  const row = card && card.querySelector('.login-links');
  if (card && !doc.getElementById('loginUsername')) problems.push('the card has no login field');
  if (!row) problems.push('the card has no help-links row');
  const button = doc.getElementById('aymAdminRecoveryButton');
  if (!card) problems.push('the login card never rendered');
  if (button && !button.closest('.login-links')) problems.push('the restore option left the help row');

  /* v1.2.127: the restore box is the card's own panel.  Clicking the option must hide the login
     form and show the box — the same exchange `Set / Reset Party Password` performs — and the box's
     back link must bring the form back.  A box squeezed into the help-links row failed this. */
  const box = doc.getElementById('adminRecoveryBlock');
  if (!box) problems.push('the card has no Admin restore panel (#adminRecoveryBlock)');
  else if (!box.classList.contains('is-hidden')) problems.push('the restore box is not hidden before anything is clicked');
  let opened = null;
  if (button && box) {
    button.click();
    opened = box;
    if (row && row.contains(opened)) problems.push('the restore box opened INSIDE the help-links row');
    if (card && !card.classList.contains('is-hidden')) problems.push('the login form stayed visible while the restore box was open');
    if (opened.classList.contains('is-hidden')) problems.push('clicking the restore option did not open the box');
    for (const id of ['aymAdminRecoveryEmail', 'aymAdminRecoveryOtpWrap', 'aymAdminRecoveryStatus',
      'aymAdminRecoverySend', 'aymAdminRecoveryVerify']) {
      if (!doc.getElementById(id)) problems.push('the restore box has no #' + id + ' for the module to wire');
    }
    if (!doc.getElementById('aymAdminRecoveryOtp')) problems.push('the restore box has no OTP field');
    const back = opened.querySelector('.login-links a');
    if (!back) problems.push('the restore box has no way back to the login form');
    else {
      back.click();
      if (!opened.classList.contains('is-hidden')) problems.push('the back link left the restore box open');
      if (card && card.classList.contains('is-hidden')) problems.push('the back link did not return to the login form');
    }
  }

  for (const [name, n] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
    process.stdout.write('  observer ' + name + ': ' + n + ' callbacks\n');
    if (n > BOOT_BUDGET) problems.push('observer ' + name + ' fired ' + n + ' times in ' + BOOT_MS + 'ms — a re-arming loop');
  }
  process.stdout.write('  total observer callbacks: ' + total + '\n');
  if (opened) {
    process.stdout.write('  box parent: ' + (opened.parentNode.id || opened.parentNode.className || '(card)') +
      ' | fields: ' + ['Email', 'Otp', 'Status', 'Send', 'Verify'].map((k) => (doc.getElementById('aymAdminRecovery' + k) ? k : '')).filter(Boolean).join(',') +
      ' | cursor on the registration line: ' + cursorOf(doc, '.ns-party-register-cta') + '\n');
  }
  if (problems.length) {
    for (const p of problems) process.stdout.write('  FAIL ' + p + '\n');
    process.exitCode = 1;
  } else {
    process.stdout.write('  PASS: the login card boots, no observer re-arms itself, and the restore box opens as a panel of the card\n');
  }
  /* jsdom keeps a frame loop alive while the window exists — without this the probe never exits */
  dom.window.close();
}, BOOT_MS);
