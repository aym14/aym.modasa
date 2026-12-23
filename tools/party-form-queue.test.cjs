#!/usr/bin/env node
/*
 * tools/party-form-queue.test.cjs — what happens after the send button.
 *
 * A Party fills the loan form on a phone, often on a weak signal. Three things
 * were still missing after v1.2.166:
 *   - a send that failed for want of a network took the whole form with it;
 *   - once sent, the Party could see a status word but not where the form had
 *     actually reached;
 *   - the paper form has a box for the borrower's signature, and a Party on a
 *     phone could not sign it.
 * v1.2.167 adds a waiting queue, a trail of three steps and a signature pad
 * whose strokes ride inside the existing payload — they are strokes, not a
 * picture, so the whole application still fits the server's 12 KB limit.
 *
 * Run: node tools/party-form-queue.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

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

const requests = read('party-requests.js');
const siteRequests = read('site/party-requests.js');
const html = read('site/index.html').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + read('site/modules/registry.js') + '</script>');

check('the site copy is the same file as the root copy', () => {
  assert(requests === siteRequests, 'site/party-requests.js drifted from party-requests.js');
  return requests.length + ' bytes';
});

/* ---- the waiting queue ---- */

check('a form with no network waits on the phone instead of dying', () => {
  assert(/aym_party_form_queue_v1/.test(requests), 'the queue key is missing');
  assert(/function queuePush\(/.test(requests), 'nothing puts a form in the queue');
  assert(/function queueFlush\(/.test(requests), 'nothing drains the queue');
  assert(/if \(looksOffline\(error\)\)/.test(requests), 'a failed send is not classified');
  const send = requests.slice(requests.indexOf('function sendPartyForm'), requests.indexOf('window.aymprSendLoanApplication'));
  assert(/queuePush\(built\.kind, built\.payload\)/.test(send), 'the send path never queues');
  assert(/aymprQueued = true/.test(send), 'a queued form is not told apart from a failure');
  return 'queue → toast → retry';
});

check('waiting is not confused with a refusal', () => {
  const fn = requests.slice(requests.indexOf('function looksOffline'), requests.indexOf('function queueFlush'));
  assert(/navigator\.onLine === false/.test(fn), 'the phone\'s own state is not read');
  assert(/failed to fetch|networkerror|load failed/i.test(fn), 'network errors are not recognised');
  assert(/\|invalid\|/.test(fn) || /invalid/.test(fn), 'a server refusal must not be treated as "no network"');
  return 'network error ≠ validation error';
});

check('the queue drains by itself and can be pushed by hand', () => {
  assert(/addEventListener\('online'/.test(requests), 'nothing listens for the network returning');
  assert(/queueFlush\(\);\s*\}\);\s*\}, 45000\)/.test(requests.replace(/\s+/g, ' ')) || /45000/.test(requests), 'the quiet retry is missing');
  assert(/window\.aymprFlushFormQueue = queueFlush/.test(requests), 'the queue cannot be flushed from the screen');
  const status = requests.slice(requests.indexOf('function renderQueuedCards'), requests.indexOf('async function showPartyMyStatus'));
  assert(/data-q-send/.test(status) && /data-q-drop/.test(status), 'the waiting form has no send/drop buttons');
  assert(/queueDrop\(entry\.id\)/.test(status), 'a waiting form cannot be dropped');
  return 'online · 45 s · હવે મોકલો · કાઢી નાખો';
});

check('a waiting form is never hidden behind "nothing here yet"', () => {
  const start = requests.indexOf('async function showPartyMyStatus');
  const body = requests.slice(start, requests.indexOf('async function showPartyForm'));
  assert(/var waiting = renderQueuedCards\(content\)/.test(body), 'the queue is not drawn on the status screen');
  assert(/!forms\.length && !reqs\.length && !waiting/.test(body), 'an empty list would hide a waiting form');
  return 'queue first';
});

/* ---- the trail ---- */

check('every application says where it has reached', () => {
  assert(/function trackHtml\(/.test(requests), 'no trail');
  assert(/મોકલાયું/.test(requests) && /એડમિને જોયું/.test(requests), 'the two first steps are missing');
  assert(/f\.status === 'approved'/.test(requests) && /f\.status === 'rejected'/.test(requests), 'the last step does not follow the decision');
  const body = requests.slice(requests.indexOf('async function showPartyMyStatus'), requests.indexOf('async function showPartyForm'));
  assert(/trackHtml\(f\)/.test(body), 'the trail is never drawn on a card');
  return 'મોકલાયું → એડમિને જોયું → નિર્ણય';
});

/* ---- the signature ---- */

check('the borrower can sign with a finger', () => {
  /* J10: the pad's CSS ships as modules/party-requests.css — rule checks read js + css. */
  const requestsAll = requests + read('modules/party-requests.css');
  assert(/function openSignaturePad\(/.test(requests), 'no pad');
  assert(/pointerdown/.test(requests) && /pointermove/.test(requests), 'the pad does not draw');
  assert(/touch-action:none/.test(requestsAll), 'the page would scroll while signing');
  assert(/#lfApplicantDeclarationSection \.loan-sign-box/.test(requestsAll), 'the pad is not attached to the borrower\'s box');
  return 'canvas → strokes';
});

check('the signature is strokes, so the payload still fits 12 KB', () => {
  assert(/SIGN_MAX_POINTS = 300/.test(requests), 'the stroke budget is gone');
  const payload = requests.slice(requests.indexOf('function loanApplicationPayload'), requests.indexOf('function guarantorChangePayload'));
  assert(/signature: \(form\.signature/.test(payload), 'the payload carries no signature');
  assert(/y: 1, w: Number|v: 1, w: Number/.test(payload), 'the signature is stored uncompressed');
  assert(!/toDataURL/.test(requests), 'a picture would be far too large for the server limit');
  return '≤ 300 points, no image';
});

check('the Admin sees the signature on the ledger form', () => {
  assert(/window\.aymprSignatureSvg/.test(requests), 'the renderer is not shared');
  const loader = html.slice(html.indexOf('LedgerFeatures.loanForms.loadLoanFormIntoUI = function'),
    html.indexOf('LedgerFeatures.loanForms.loadLoanFormIntoUI = function') + 2400);
  assert(/aymprSignatureSvg/.test(loader), 'the ledger form does not paint it');
  assert(/lfApplicantDeclarationSection \.loan-sign-box/.test(loader), 'it is painted outside the signature box');
  assert(/signature: fd\.signature/.test(requests), 'the application does not carry it into the ledger form');
  return 'strokes → SVG → print';
});

check('a new form never inherits the last signature', () => {
  const start = html.slice(html.indexOf('LedgerFeatures.loanForms.startNewLoanForm = function'),
    html.indexOf('LedgerFeatures.loanForms.startNewLoanForm = function') + 4000);
  assert(/loan-sign-box/.test(start), 'the box is not reset on a new form');
  return 'reset on new';
});

check('the signature is on the review card too', () => {
  const review = requests.slice(requests.indexOf('function reviewCard'), requests.indexOf('function loanReviewRows'));
  assert(/extraHtml/.test(review), 'the review card cannot take a block');
  assert(/rv-sign/.test(requests), 'the signature block has no style');
  const send = requests.slice(requests.indexOf('window.aymprSendLoanApplication'), requests.indexOf('window.aymprSendGuarantorChange'));
  assert(/signatureSvg\(sig/.test(send), 'the preview is not drawn before sending');
  return 'ઝલક shows it';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' check(s)');
  process.exit(1);
}
console.log('\nPASS: waiting queue, application trail and on-screen signature');
