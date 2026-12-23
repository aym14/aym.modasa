#!/usr/bin/env node
/*
 * tools/party-form-ux.test.cjs — the online form a Party fills on a phone.
 *
 * The loan application is a paper form: a dozen fields, a slab table, guarantor
 * slots and a terms box. On a phone that meant four things going wrong:
 *   - closing the app lost everything that had been typed;
 *   - the Admin's own fields (form number, file charge, cheque number, pass date)
 *     sat in the Party's way;
 *   - nothing said how much of the form was still empty;
 *   - and the first the Party heard of a mistake was a refused submission.
 * v1.2.166 answers all four: a phone-side draft, a four-step strip, a review
 * card before sending, and a message that points at the field it is about.
 *
 * Run: node tools/party-form-ux.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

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
const html = read('site/index.html');
const moduleCss = fs.readdirSync(path.join(ROOT, 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(path.join(ROOT, 'site', 'modules', f), 'utf8')).join('\n');
const pageCss = html + '\n' + moduleCss;

check('the site copy is the same file as the root copy', () => {
  assert(requests === siteRequests, 'site/party-requests.js drifted from party-requests.js');
  return requests.length + ' bytes';
});

check('an unfinished form survives on the phone', () => {
  assert(/aym_party_loan_draft_v1/.test(requests), 'the draft key is missing');
  assert(/function loanDraftWrite\(\w*\)/.test(requests), 'nothing writes the draft');
  assert(/function loanDraftRead\(\)/.test(requests), 'nothing reads the draft');
  assert(/function restoreLoanDraft\(\)/.test(requests), 'the draft is never restored');
  assert(/localStorage\.setItem\(LOAN_DRAFT_KEY/.test(requests), 'the draft is not stored on the device');
  assert(/localStorage\.removeItem\(LOAN_DRAFT_KEY\)/.test(requests), 'the draft is never cleared');
  return 'draft key + write/read/restore';
});

check('the draft belongs to one Party and is cleared once it is sent', () => {
  assert(/saved\.owner !== draftOwner\(\)/.test(requests), 'a draft must not be restored to another Party');
  const sendBlock = requests.slice(requests.indexOf('function sendPartyForm'), requests.indexOf('window.aymprSendLoanApplication'));
  assert(/loanDraftClear\(\);/.test(sendBlock), 'a sent application must leave no draft behind');
  return 'owner check + clear on send';
});

check('the Admin-only fields leave the Party\'s form alone', () => {
  assert(/lfApplicationDetailsSection/.test(requests), 'the application-details section is not handled');
  assert(/details\.classList\.toggle\('is-hidden', party\)/.test(requests), 'the section must be hidden for a Party and shown again for an Admin');
  assert(/bar\.classList\.toggle\('is-hidden', !party\)/.test(requests), 'the step strip must only show for a Party');
  const sync = requests.slice(requests.indexOf('function syncLoanUxRole'), requests.indexOf('function prepareLoanFormUx'));
  assert(/cloudPartySession\(\)/.test(sync), 'the choice must follow the signed-in role');
  return 'form no · file charge · cheque · pass date';
});

check('the four steps say what is still empty', () => {
  for (const label of ['વિગત', 'લોન રકમ', 'જામીન', 'શરતો']) {
    assert(requests.includes(label), 'step label missing: ' + label);
  }
  assert(/function paintLoanSteps\(\)/.test(requests), 'nothing repaints the steps');
  assert(/is-done/.test(requests), 'a finished step is not marked');
  assert(/lfGuarantorSlots input\[id\$="Name"\]/.test(requests), 'guarantor completeness is not measured');
  return 'detail · amount · guarantors · terms';
});

check('nothing leaves the phone before the Party has seen it', () => {
  assert(/function reviewCard\(/.test(requests), 'no review card');
  assert(/function loanReviewRows\(/.test(requests), 'the loan summary is missing');
  assert(/function guarantorReviewRows\(/.test(requests), 'the guarantor summary is missing');
  const loanSend = requests.slice(requests.indexOf('window.aymprSendLoanApplication'), requests.indexOf('window.aymprSendGuarantorChange'));
  assert(/reviewCard\(/.test(loanSend), 'the loan application skips the review');
  const spf = requests.slice(requests.indexOf('function sendPartyForm'), requests.indexOf('window.aymprSendLoanApplication'));
  assert(/if \(!go\)/.test(spf), 'the review answer does not gate the send');
  assert(/aymprCancelled/.test(spf), 'backing out is not distinguished from a failure');
  return 'review → send, or back to the form';
});

check('a refusal points at the field it is about', () => {
  assert(/function highlightLoanProblem\(/.test(requests), 'no field guidance');
  assert(/lfG' \+ guarantor\[1\] \+ 'Name/.test(requests), 'the guarantor slot named in the message is not highlighted');
  assert(/lfBorrowerName/.test(requests) && /lfTermsAccept/.test(requests) && /lfReason/.test(requests), 'the common fields are not mapped');
  const deliver = requests.slice(requests.indexOf('window.aymprDeliverPartyForm'), requests.indexOf('function paintPartyApplications'));
  assert(/highlightLoanProblem\(error && error\.message\)/.test(deliver), 'the delivery path never calls it');
  return 'message → field';
});

check('the paper form the Admin prints is untouched', () => {
  const paper = html.slice(html.indexOf('id="loanFormPaper"'), html.indexOf('id="loanFormPaper"') + 12000);
  assert(/lfApplicationDetailsSection/.test(paper), 'the Admin section must stay in the markup');
  assert(!/lfPartySteps/.test(paper), 'the Party step strip must be built at runtime, not baked into the paper form');
  assert(!/lfDraftBanner/.test(paper), 'the draft banner must be built at runtime');
  return 'markup unchanged';
});

check('the open-application hint uses a class for its emphasis', () => {
  assert(/\.aympr-open-application-hint\{color:#b26a00\}/.test(pageCss), 'the hint color should be defined in the shared stylesheet');
  assert(!/span\.style\.color/.test(requests), 'the hint must not set its color inline');
});

check('Party form action buttons use stylesheet classes', () => {
  assert(/aympr-form-actions-bar/.test(requests), 'the injected action bar needs its class');
  assert(/aympr-form-action-new/.test(requests) && /aympr-form-action-status/.test(requests), 'both action buttons need styling classes');
  assert(pageCss.includes('.aympr-form-actions-bar{display:flex;gap:8px;flex-wrap:wrap;padding:10px 14px;'), 'the action bar style is missing from shared CSS');
  assert(!/data-party-request-new style=|data-party-my-status style=/.test(requests), 'action buttons still contain inline styles');
});

check('Party form action buttons retain their intended computed styles under the ns2026 button theme', () => {
  const dom = new JSDOM(html.replace('</head>', '<style>' + moduleCss + '</style></head>'), { pretendToBeVisual: true });
  const { document, getComputedStyle } = dom.window;
  document.body.classList.add('ns2026');
  const card = document.createElement('div');
  card.className = 'card';
  const bar = document.createElement('div');
  bar.className = 'aympr-form-actions-bar';
  card.appendChild(bar);
  document.body.appendChild(card);
  const fresh = document.createElement('button');
  fresh.className = 'btn btn-sm aympr-form-action-new';
  const status = document.createElement('button');
  status.className = 'btn btn-sm aympr-form-action-status';
  bar.append(fresh, status);
  const freshStyle = getComputedStyle(fresh);
  const statusStyle = getComputedStyle(status);
  assert(freshStyle.backgroundColor === 'rgb(8, 127, 112)', 'new-request action background was overridden: ' + freshStyle.backgroundColor);
  assert(freshStyle.color === 'rgb(255, 255, 255)', 'new-request action text color was overridden: ' + freshStyle.color);
  assert(freshStyle.borderRadius === '9px' && freshStyle.padding === '8px 12px', 'new-request action shape/spacing was overridden');
  assert(statusStyle.backgroundColor === 'rgb(255, 255, 255)', 'status action background was overridden: ' + statusStyle.backgroundColor);
  assert(statusStyle.color === 'rgb(8, 127, 112)', 'status action text color was overridden: ' + statusStyle.color);
  assert(statusStyle.borderTopColor === 'rgb(8, 127, 112)' && statusStyle.borderRadius === '9px' && statusStyle.padding === '8px 12px', 'status action border/shape/spacing was overridden');
  dom.window.close();
  return 'theme collision computed in jsdom';
});

check('Party request dialogs have no inline style attributes', () => {
  assert(!requests.includes('style='), 'a dialog template still carries inline style attributes');
  for (const name of ['aympr-push-controls', 'aympr-push-control', 'aympr-admin-note', 'aympr-actions-start', 'aympr-filter-toggle', 'aympr-push-toggle']) {
    assert(requests.includes(name), 'dialog CSS class is missing: ' + name);
  }
});

check('request feedback colors use semantic classes instead of inline styles', () => {
  assert(!requests.includes('.style.color') && !requests.includes('style="color:'), 'request feedback still sets inline text colors');
  for (const name of ['aympr-feedback-success', 'aympr-forms-state-ok', 'aympr-forms-state-error', 'aympr-warning-text', 'aympr-applied', 'aympr-approved-pending']) {
    assert(requests.includes(name), 'feedback style class is missing: ' + name);
  }
});

check('the styles ship as a linked stylesheet, not a runtime injection (J10)', () => {
  assert(/href="\.\/modules\/party-requests\.css"/.test(html), 'modules/party-requests.css must be linked from the page');
  const css = read('site/modules/party-requests.css');
  assert(css.includes('.lf-steps{') && css.includes('.lf-draft-banner{'), 'the loan-form UX rules must live in modules/party-requests.css');
  assert(!/createElement\(\s*['"]style['"]\s*\)/.test(requests), 'party-requests.js must not inject <style> at runtime');
  assert(!/lf-draft-banner\s*\{/.test(html), 'the CSS must not come back as an inline block');
  return 'one linked stylesheet';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' check(s)');
  process.exit(1);
}
console.log('\nPASS: party form UX (draft, steps, review, field guidance)');
