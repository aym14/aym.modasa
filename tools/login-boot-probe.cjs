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
   * Exits 1 when the page never booted, when one callback fires more than BOOT_BUDGET times, or
   * when the restore panel lands inside the help-links row.  On a build whose loop runs during
   * module eval (v1.2.124) the probe prints nothing at all and has to be killed — run it under
   * `timeout 120`; silence is the failure. */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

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
  runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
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

  let panel = null;
  if (button) {
    button.click();
    panel = doc.getElementById('aymAdminRecoveryPanel');
    if (!panel) problems.push('clicking the restore option opened nothing');
    else if (row && row.contains(panel)) problems.push('the restore panel opened INSIDE the help-links row');
    else if (row && panel.previousElementSibling !== row) problems.push('the restore panel is not directly after the help row');
  }

  for (const [name, n] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
    process.stdout.write('  observer ' + name + ': ' + n + ' callbacks\n');
    if (n > BOOT_BUDGET) problems.push('observer ' + name + ' fired ' + n + ' times in ' + BOOT_MS + 'ms — a re-arming loop');
  }
  process.stdout.write('  total observer callbacks: ' + total + '\n');
  if (panel) {
    process.stdout.write('  panel parent: ' + (panel.parentNode.id || panel.parentNode.className) +
      ' | email field: ' + !!doc.getElementById('aymAdminRecoveryEmail') +
      ' | buttons: ' + ['Send', 'Verify', 'Close'].map((k) => (doc.getElementById('aymAdminRecovery' + k) ? k : '')).filter(Boolean).join(',') + '\n');
  }
  if (problems.length) {
    for (const p of problems) process.stdout.write('  FAIL ' + p + '\n');
    process.exitCode = 1;
  } else {
    process.stdout.write('  PASS: the login card boots, no observer re-arms itself, and the restore panel opens below the help row\n');
  }
  /* jsdom keeps a frame loop alive while the window exists — without this the probe never exits */
  dom.window.close();
}, BOOT_MS);
