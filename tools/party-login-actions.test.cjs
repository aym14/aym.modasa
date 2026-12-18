#!/usr/bin/env node
/*
 * tools/party-login-actions.test.cjs — "દરેક પગથિયે ફક્ત એનાં જ બટન"
 *
 * વિકલ્પ D (v1.2.183): પાર્ટી લોગિન કાર્ડમાં પહેલાં ચારેય બટન (બંધ કરો · નવું
 * રજિસ્ટ્રેશન · પાસવર્ડ ભૂલાયો? · લોગિન કરો) એક જ લીટીમાં જમણે ગોઠવાતાં. ભીડ થતાં
 * મુખ્ય બટન નીચે પડીને અડધી પહોળાઈ લેતું — ફોન પર એ ખરાબ દેખાતું (સ્ક્રીનશોટમાં એ જ
 * દેખાયું). હવે દરેક પગથિયે દેખાય ફક્ત ત્રણ:
 *
 *   1. “બંધ કરો” — ડાબે,
 *   2. એ પગથિયાનું એક જ ગૌણ વિકલ્પ (લિંક તરીકે) — વચ્ચે,
 *   3. મુખ્ય બટન — પૂરી પહોળાઈમાં, સૌથી નીચે.
 *
 * આ ટેસ્ટ ફાઇલને વાંચે છે (બ્રાઉઝર નહીં) અને એ ત્રણ વસ્તુ પકડી રાખે છે:
 *   • CSS માં ગોઠવણીનો નિયમ છે અને મુખ્ય બટનનું ઓછામાં ઓછું માપ છે,
 *   • દરેક પગથિયું `setActions(root, …)` બોલાવે છે — `hidden` ને બદલે એક જ રસ્તો,
 *   • “બંધ કરો” કદી છુપાય નહીં અને ઈમેલ-દરવાજાનું મુખ્ય બટન પણ એ જ નિયમ પાળે.
 *
 * Run: node tools/party-login-actions.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'party-mobile-email-login.js'), 'utf8');
const SITE = fs.readFileSync(path.join(ROOT, 'site', 'party-mobile-email-login.js'), 'utf8');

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

check('root and site copies are the same file', () => {
  assert(SRC === SITE, 'site/party-mobile-email-login.js is not the root copy — run node tools/build-site.cjs');
  return 'byte-identical';
});

check('the dialog stylesheet carries the option-D rules', () => {
  assert(/\.actions button\[data-action\]\{display:none\}/.test(SRC),
    'secondary buttons must default to hidden — that is what makes one step show one option');
  assert(/\.actions button\[data-cancel\]\{display:inline-flex;margin-right:auto;order:1\}/.test(SRC),
    '“બંધ કરો” must sit at the left edge, always');
  assert(/\.actions button\[data-main\]\{display:inline-flex;order:3;min-width:min\(100%,240px\)/.test(SRC),
    'the primary button needs its own row and a floor width, or a long label shrinks it again');
  assert(/\.actions button\[data-action\]\[data-active="1"\]\{display:inline-flex;order:2/.test(SRC),
    'the step’s one secondary option must be the only thing shown beside “બંધ કરો”');
  assert(/@media \(max-width:520px\)\{[^}]*\.actions button\[data-main\]\{width:100%/.test(SRC),
    'on a phone the primary button takes the full width');
  return 'six rules, one order';
});

check('reset dialog has clear EN/GU/HI copy and a valid mobile full-width rule', () => {
  assert(/Enter the mobile number registered to your Party account\. We will send a verification code to the email on that record\./.test(SRC),
    'reset instructions need natural English, not machine-translated Gujarati');
  assert(/તમારા Party ખાતામાં નોંધાયેલો મોબાઇલ નંબર નાખો/.test(SRC), 'reset instructions retain Gujarati');
  assert(/अपने Party खाते में दर्ज मोबाइल नंबर डालें/.test(SRC), 'reset instructions retain Hindi');
  assert(SRC.includes("if (rule.indexOf('@media ') === 0) return rule.replace('{.actions', '{#' + overlayId + ' .actions');"),
    'the mobile media rule must be emitted inside its media query, scoped to this dialog');
  return 'localized reset copy + mobile primary action';
});

check('one switch shows the step’s actions', () => {
  assert(/function setActions\(root, active\)/.test(SRC), 'setActions must exist');
  const body = (SRC.match(/function setActions\(root, active\) \{[\s\S]*?\n  \}/) || [''])[0];
  assert(/setAttribute\('data-active', '1'\)/.test(body) && /removeAttribute\('data-active'\)/.test(body),
    'setActions must move data-active, not toggle inline styles');
  assert(!/\.style\./.test(body), 'the visibility switch must not write inline styles');
  return 'data-active only';
});

check('every step names its own actions', () => {
  const wanted = [
    ['the login step', /setActions\(r,'reg'\)/],
    ['registration step 1', /main\.onclick=function\(\)\{verifyRegistrationMobile\(root,this\);\};\s*\n\s*setActions\(root,''\)/],
    ['the registration form', /main\.onclick=function\(\)\{submitRegistrationFormStep\(root,this\);\};\s*\n\s*setActions\(root,''\)/],
    ['the e-mail OTP + password step', /main\.onclick=function\(\)\{completeRegistrationStep\(root,this\);\};\s*\n\s*setActions\(root,'reg'\)/],
    ['the reset start', /main\.onclick=function\(\)\{sendOtp\(root,this\);\};setActions\(root,'reg'\)/],
    ['the reset OTP step', /main\.onclick=function\(\)\{verifyOtp\(root,this\);\};setActions\(root,''\)/],
  ];
  for (const [label, pattern] of wanted) assert(pattern.test(SRC), label + ' does not choose its own buttons');
  return wanted.length + ' steps';
});

check('the primary button is marked as one', () => {
  const mains = SRC.match(/<button[^>]*data-main[^>]*>/g) || [];
  const emailMain = SRC.match(/<button[^>]*data-email-main[^>]*>/g) || [];
  assert(mains.length >= 1, 'no primary button in the markup');
  assert(emailMain.length === 1, 'the e-mail door has one primary button');
  assert(/data-main data-email-main/.test(emailMain[0]),
    'the e-mail door’s button must carry data-main too, or it falls back to the crowded default');
  return mains.length + ' primary button(s)';
});

check('“બંધ કરો” never hides', () => {
  const buttons = SRC.match(/<button[^>]*data-cancel[^>]*>/g) || [];
  assert(buttons.length >= 2, 'both dialogs (mobile and e-mail) need their own “બંધ કરો”');
  for (const btn of buttons) assert(!/\shidden[\s>]/.test(btn), '“બંધ કરો” must stay reachable on every step: ' + btn.slice(0, 90));
  assert(!/querySelector\('\[data-cancel\]'\)\.hidden/.test(SRC), 'nothing may hide “બંધ કરો” at runtime');
  return buttons.length + ' close buttons, none hidden';
});

console.log('\n' + (failures ? '✗ ' + failures + ' failed' : '✓ all checks passed — દરેક પગથિયે ફક્ત એનાં જ બટન'));
process.exit(failures ? 1 : 0);
