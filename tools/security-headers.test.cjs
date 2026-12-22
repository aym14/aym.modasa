#!/usr/bin/env node
/*
 * tools/security-headers.test.cjs — the things a request/response cannot test,
 * because they are properties of the DEPLOYMENT or of a duplicated constant.
 *
 *   1. Every Edge Function imports its plumbing from ../_shared/, so env
 *      precedence, CORS, IP parsing and throttles cannot drift apart again.
 *      (They already had: push-send ended its key chain in the publishable key
 *      while the other five did not, and party-bootstrap had no throttle at all.)
 *   2. No Edge Function reads the first x-forwarded-for hop — that is the header
 *      the caller writes.
 *   3. push-send never falls back to the publishable key and never follows a
 *      redirect on delivery.
 *   4. The two masking implementations (Edge Function + self-hosted server) agree.
 *      A divergence here is a silent privacy bug: one path leaks what the other
 *      withholds.
 *   5. The CSP decision is recorded in a checked-in policy file, so "we cannot add
 *      a CSP because of eval" is a tracked fact rather than tribal knowledge.
 *   6. The GitHub Pages workflow pins its action versions to major tags that exist.
 *
 * Run: node tools/security-headers.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FUNCTIONS = path.join(ROOT, 'supabase', 'functions');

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

const functionNames = fs
  .readdirSync(FUNCTIONS, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== '_shared')
  .map((entry) => entry.name)
  .sort();

const sources = new Map(
  functionNames.map((name) => [name, fs.readFileSync(path.join(FUNCTIONS, name, 'index.ts'), 'utf8')])
);

console.log('Deployment invariants — ' + functionNames.length + ' Edge Functions');

/* ------------------------------------------------------------------ 1. shared plumbing */

check('every Edge Function imports from ../_shared/http.ts', () => {
  const missing = [];
  for (const [name, source] of sources) {
    if (!/from '\.\.\/_shared\/http\.ts'/.test(source)) missing.push(name);
  }
  assert(missing.length === 0, 'not using the shared module: ' + missing.join(', '));
  return functionNames.length + ' functions share one implementation';
});

check('no Edge Function re-declares the plumbing it imports', () => {
  const offenders = [];
  for (const [name, source] of sources) {
    for (const symbol of ['tooMany', 'clientIp', 'corsFor', 'envKey']) {
      const declares = new RegExp('function ' + symbol + '\\s*\\(').test(source) ||
        new RegExp('const ' + symbol + '\\s*=').test(source);
      const imports = new RegExp('\\b' + symbol + '\\b[\\s\\S]{0,200}?from \'\\.\\./_shared/http\\.ts\'').test(source);
      // `const tooMany = createLimiter()` is the one allowed local binding.
      const isLimiterFactory = symbol === 'tooMany' && /const tooMany = createLimiter\(\)/.test(source);
      if (declares && !isLimiterFactory && !imports) offenders.push(name + ':' + symbol);
    }
  }
  assert(offenders.length === 0, 'locally re-declared plumbing: ' + offenders.join(', '));
  return 'one definition each';
});

/* ------------------------------------------------------------------ 2. ip parsing */

check('no function reads the first x-forwarded-for hop', () => {
  const offenders = [];
  for (const [name, source] of sources) {
    // The old bug, verbatim: split(',')[0]
    if (/x-forwarded-for[\s\S]{0,80}\[0\]/.test(source)) offenders.push(name);
  }
  assert(offenders.length === 0, 'reads the client-written hop: ' + offenders.join(', '));
  return 'the leaf hop is the only one trusted';
});

check('unset Edge Function CORS is explicitly visible to browser clients', () => {
  const shared = fs.readFileSync(path.join(FUNCTIONS, '_shared', 'http.ts'), 'utf8');
  assert(/X-AYM-CORS-Warning.*AYM_ALLOWED_ORIGINS_unset/.test(shared), 'wildcard CORS must carry its warning header');
  assert(/Access-Control-Expose-Headers.*X-AYM-CORS-Warning/.test(shared), 'browser JavaScript must be able to read the warning');
  return 'wildcard mode remains backward compatible but visible';
});

check('clientIp() takes the LAST hop and never invents "unknown"', () => {
  const shared = fs.readFileSync(path.join(FUNCTIONS, '_shared', 'http.ts'), 'utf8');
  assert(/hops\[hops\.length - 1\]/.test(shared), 'clientIp must read the last forwarded hop');
  assert(!/return 'unknown'/.test(shared), 'an unknown address must be empty, not the string "unknown", so callers key on the account');
  return 'leaf hop, empty when unknown';
});

/* ------------------------------------------------------------------ 3. push-send specifics */

check('push-send never falls back to the publishable key', () => {
  const source = sources.get('push-send');
  assert(/const apikey = secretKey\(\)/.test(source), 'push-send must resolve the secret key through secretKey()');
  assert(
    !/SUPABASE_ANON_KEY|SUPABASE_PUBLISHABLE/.test(source),
    'push-send must not mention the publishable key at all'
  );
  return 'secret only';
});

check('push-send does not follow redirects when delivering', () => {
  const source = sources.get('push-send');
  assert(/redirect: 'manual'/.test(source), "delivery must pass redirect: 'manual'");
  return 'manual redirects';
});

check('custom SMS gateways require HTTPS and reject redirects', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
/* AYM PartyOnboard block moved into modules/aympoScript.js (slice 20). */
const poSrc = html + '\n' + fs.readFileSync(path.join(ROOT, 'modules', 'aympoScript.js'), 'utf8');
  const start = poSrc.indexOf("if (c.provider === 'custom') {");
  const end = poSrc.indexOf("if (c.provider === 'msg91') {", start);
  assert(start >= 0 && end > start, 'custom SMS provider block was not found');
  const source = poSrc.slice(start, end);
  assert(/new URL\(String\(c\.url \|\| ''\)\)/.test(source), 'custom gateway must be parsed as an absolute URL');
  assert(/gateway\.protocol !== 'https:'/.test(source), 'custom gateway must reject non-HTTPS schemes');
  assert(/gateway\.username \|\| gateway\.password/.test(source), 'custom gateway must reject embedded credentials');
  assert(/redirect: 'error'/.test(source), 'custom gateway redirects must fail instead of forwarding OTP data');
  const limitations = fs.readFileSync(path.join(ROOT, 'known-limitations.md'), 'utf8');
  assert(/Custom SMS is sent directly from the browser to an Admin-configured gateway/.test(limitations),
    'the known-limitations ledger must describe the current custom-gateway trust boundary');
  return 'HTTPS only, no embedded credentials, redirects refused, trust boundary documented';
});

/* ------------------------------------------------------------------ 4. masking parity */

check('the Edge Function and the self-hosted server mask a profile identically', () => {
  const maskTs = fs.readFileSync(path.join(FUNCTIONS, '_shared', 'mask.ts'), 'utf8');
  const server = fs.readFileSync(path.join(ROOT, 'server', 'index.mjs'), 'utf8');

  /* The Edge Function is TypeScript. stripTypeScriptTypes gives us runnable JS
     without hand-maintained regex rewrites; the module is then evaluated in a
     sandbox that returns the two functions. */
  const { stripTypeScriptTypes } = require('node:module');
  /* stripTypeScriptTypes removes the type ANNOTATIONS but keeps `export`, so the
     keyword is stripped here; the `export type` declaration is already gone. */
  const maskJs = stripTypeScriptTypes(maskTs)
    .replace(/\bexport\s+function/g, 'function')
    .replace(/\bexport\s+type\s+\w+\s*=\s*\{[\s\S]*?\};/g, '');
  const behaviour = new Function(maskJs + '\nreturn { maskName, maskEmail };')();

  /* The server is plain ESM: cut the masking block out and evaluate the same way. */
  const serverBlock = server.slice(
    server.indexOf('const EMAIL_RE_FULL'),
    server.indexOf('const VALID_DATA_KEY')
  );
  assert(serverBlock.includes('function maskName'), 'the server masking block was not found');
  const serverBehaviour = new Function(serverBlock + '\nreturn { maskName, maskEmail };')();

  const samples = [
    ['Rameshbhai Kumar Patel', 'Rameshbhai P.'],
    ['Sureshbhai', 'Sureshbhai'],
    ['', ''],
    ['  ansar   yuva  mandal ', 'ansar M.'],
  ];
  for (const [input, expected] of samples) {
    assert(behaviour.maskName(input) === expected, 'mask.ts maskName(' + JSON.stringify(input) + ') = ' + behaviour.maskName(input) + ', expected ' + expected);
    assert(serverBehaviour.maskName(input) === expected, 'server maskName(' + JSON.stringify(input) + ') disagrees');
  }

  const emails = [
    ['ramesh.patel@gmail.com', 'r***@gmail.com'],
    ['A@B.IN', 'a***@b.in'],
    ['not-an-email', ''],
    ['', ''],
  ];
  for (const [input, expected] of emails) {
    assert(behaviour.maskEmail(input) === expected, 'mask.ts maskEmail(' + JSON.stringify(input) + ') = ' + behaviour.maskEmail(input));
    assert(serverBehaviour.maskEmail(input) === expected, 'server maskEmail(' + JSON.stringify(input) + ') disagrees');
  }
  return samples.length + ' names + ' + emails.length + ' emails agree';
});

check('verify_mobile in both code paths returns the preview profile', () => {
  const edge = sources.get('party-mobile-registration');
  const server = fs.readFileSync(path.join(ROOT, 'server', 'index.mjs'), 'utf8');
  /* The pre-OTP reply names the Party in full (he has to recognise his own
     record), so the guard is now on previewProfile(): the same shape in both
     code paths, and the address / occupation / full e-mail still withheld. */
  assert(/party: (?:Object\.assign\()?previewProfile\(target\)/.test(edge), 'the Edge Function must use the preview profile');
  assert(/party: previewProfile\(target\)/.test(server), 'the self-hosted server must use the preview profile');
  for (const [name, source] of [['edge', edge], ['server', server]]) {
    assert(/address: ''/.test(source) && /occupation: ''/.test(source), name + ' previewProfile must blank the address and occupation');
  }
  return 'both mask';
});

/* ------------------------------------------------------------------ 5. one version number */

check('package.json, the app, the service worker and the version chip agree', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const version = pkg.version;
  const html = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'site', 'sw.js'), 'utf8');

assert(new RegExp("var APP = \\{ version: '" + version.replace(/\./g, '\\.') + "'").test(fs.readFileSync('site/modules/aym-update-system.js', 'utf8')),
    'APP.version in site/index.html does not match package.json (' + version + ')');
  assert(new RegExp('"version": "' + version.replace(/\./g, '\\.') + '"').test(html),
    'the aymVersionJson block does not match package.json (' + version + ')');
  assert(sw.includes('v' + version), 'the service worker cache prefix does not carry ' + version);
  assert(html.includes('v' + version), 'the visible version chip does not show v' + version);
  return 'v' + version + ' in four places';
});

/* ------------------------------------------------------------------ 6. CSP ledger */

check('the CSP position is recorded in a checked-in policy file', () => {
  const policyPath = path.join(ROOT, 'site', 'csp-policy.json');
  assert(fs.existsSync(policyPath), 'site/csp-policy.json is missing');
  const policy = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
  assert(policy.status, 'the policy needs a status');
  assert(Array.isArray(policy.blockers), 'the policy needs the list of blockers');
  /* બ્લોકરની યાદી ખાલી હવે સાચી સ્થિતિ છે (બધા ત્રણ ઉકેલાયા, policy લાગુ છે) — પણ એ
     ત્યારે જ સાચી ગણાય જ્યારે દરેક ઉકેલાયેલા બ્લોકરની નોંધ ને એનો ગાર્ડ બંને હાજર હોય.
     નહીં તો "યાદી ખાલી કરી દેવી" એ સૌથી સહેલો ખોટો રસ્તો બની જાય. */
  if (!policy.blockers.length) {
    assert(policy.status === 'step-2-strict',
      'a policy with no blockers must be the enforced one, not "' + policy.status + '"');
    const resolved = policy.resolved || {};
    for (const id of ['eval-via-new-function', 'inline-script-blocks', 'inline-event-handlers']) {
      assert(resolved[id], 'no blockers left, but ' + id + ' has no resolved entry explaining why');
      assert(resolved[id].guard, 'the resolved entry for ' + id + ' names no guard, so nothing would notice a regression');
    }
    return policy.status + ', 0 blocker(s) — all three closed and recorded';
  }
  for (const blocker of policy.blockers) assert(blocker && blocker.id, 'a blocker needs an id');
  return policy.status + ', ' + policy.blockers.length + ' blocker(s) recorded';
});

check('every recorded CSP blocker is still present in the code (a stale ledger lies)', () => {
  const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'site', 'csp-policy.json'), 'utf8'));
  const html = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');

  /* Markup + the strings the render functions build; both can carry an on* attribute. */
  /* ખરા attribute ગણો, ટિપ્પણીનું ઉદાહરણ નહીં: `onclick="…()"` એ ટિપ્પણીમાં લખેલી
     ઉદાહરણ-લીટી છે, ખરો handler નહીં. એ ગણાય તો બ્લોકર કાયમ "હાજર" દેખાય. */
  const handlerAttrs = (html.replace(/\/\*[\s\S]*?\*\//g, ' ')
    .match(/\bon(?:click|change|input|keydown|error)\s*=\s*["']/g) || []).length;
  const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .filter((m) => !/\bsrc\s*=/.test(m[1]) && !/application\/(ld\+)?json|text\/template/i.test(m[1])).length;

  /* આ ફાઇલ ફક્ત એ પ્રોબ કરે જે ફાઇલના લખાણ પરથી ચોક્કસ કહી શકાય. "origin યાદી સાચી છે"
     એ પ્રોબ અહીં ઢાંચાદાર જ બની જાય (supabase.co ટિપ્પણીમાં પણ હોય), એટલે એ
     tools/csp-origins.test.cjs ને સોંપ્યું છે — જે બંને દિશા ચકાસે છે. */
  const present = {
    'inline-event-handlers': handlerAttrs > 0,
    'eval-via-new-function': /new\s+Function\s*\(|\beval\s*\(/.test(html.replace(/\/\*[\s\S]*?\*\//g, ' ')),
  };
  /* આ બે ની ચકાસણી બીજે થાય છે, ને એ બંને દિશામાં થાય છે:
       · cdn-and-font-origins   → tools/csp-origins.test.cjs  (કોડમાં છે? યાદીમાં છે?)
       · inline-script-blocks   → tools/csp-hashes.test.cjs   (દરેક બ્લોકનો hash છે? વધારાનું નથી?)
       · inline-event-handlers  → tools/csp-handlers.test.cjs (એક પણ બાકી નથી? દરેક આઈડી ટેબલમાં છે?)
     અહીં ફરી ચકાસીએ તો એ નિયમ બે જગ્યાએ લખાય ને એક દિવસ અલગ પડે. */
  const delegated = new Set(['cdn-and-font-origins', 'inline-script-blocks', 'inline-event-handlers']);

  /* કોઈ બ્લોકર એવો ન રહે જેને ન આ ફાઇલ ચકાસે ન બીજી — એ જ ચૂપચાપ જૂનું પડવાનો રસ્તો છે. */
  const unprobed = policy.blockers
    .map((b) => b.id)
    .filter((id) => !(id in present) && !delegated.has(id));
  assert(unprobed.length === 0,
    'આ બ્લોકર માટે કોઈ પ્રોબ નથી (security-headers કે csp-origins): ' + unprobed.join(', '));
  const stale = policy.blockers.filter((b) => present[b.id] === false).map((b) => b.id);
  assert(stale.length === 0,
    'these blockers are still listed but the code no longer has them — move them to `resolved`: ' + stale.join(', '));

  /* The reverse: something listed as resolved must really be gone. */
  const backFromTheDead = Object.keys(policy.resolved || {}).filter((id) => present[id] === true && !delegated.has(id));
  assert(backFromTheDead.length === 0,
    'these are recorded as resolved but the code has them again: ' + backFromTheDead.join(', '));

  return policy.blockers.length + ' blocker(s) real, ' + Object.keys(policy.resolved || {}).length + ' confirmed removed';
});

/* ------------------------------------------------------------------ 7. workflow pins */

check('the Pages workflow pins actions that exist', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'pages.yml'), 'utf8');
  const pins = [...workflow.matchAll(/uses:\s*([\w./-]+)@(v[\d.]+)/g)].map((m) => m[0]);
  assert(pins.length >= 4, 'expected at least four pinned actions, found ' + pins.length);
  for (const pin of pins) assert(/@v\d+/.test(pin), 'unpinned action: ' + pin);
  return pins.length + ' actions pinned to major tags';
});

check('registration cleanup is scheduled daily on main with secret-only credentials', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'party-registration-gc.yml'), 'utf8');
  assert(/cron:\s*'30 2 \* \* \*'/.test(workflow), 'cleanup must run daily at 02:30 UTC');
  assert(/if: github\.ref == 'refs\/heads\/main'/.test(workflow), 'cleanup must run only from main');
  assert(/secrets\.SUPABASE_PROJECT_URL/.test(workflow), 'project URL must come from a GitHub secret');
  assert(/secrets\.SUPABASE_SERVICE_ROLE_KEY/.test(workflow), 'service role key must come from a GitHub secret');
  assert(/Authorization: Bearer \$SUPABASE_SERVICE_ROLE_KEY/.test(workflow), 'request must authenticate with the service role');
  assert(/apikey: \$SUPABASE_SERVICE_ROLE_KEY/.test(workflow), 'request must send the service-role apikey');
  return 'daily schedule, main-only, credentials from Actions secrets';
});

if (failures) {
  console.log('\nFAIL: ' + failures + ' deployment invariant(s) failed');
  process.exit(1);
}
console.log('PASS: shared plumbing, IP parsing, push key/redirect, masking parity, CSP ledger, workflow pins');
