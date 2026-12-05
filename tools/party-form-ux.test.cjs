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
  assert(/details\.style\.display = party \? 'none' : ''/.test(requests), 'the section must be hidden for a Party and shown again for an Admin');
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

check('the styles are injected once, from this file', () => {
  assert(/aymPartyFormUxStyle/.test(requests), 'the style block has no id');
  assert(/getElementById\('aymPartyFormUxStyle'\)/.test(requests), 'the style block is not guarded against a second copy');
  assert(!/lf-draft-banner\s*\{/.test(html), 'the CSS must live in party-requests.js, not in an inline block');
  return 'one style block';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' check(s)');
  process.exit(1);
}
console.log('\nPASS: party form UX (draft, steps, review, field guidance)');
