#!/usr/bin/env node
/*
 * tools/auth-palette.test.cjs — login card stays neutral, Party dialog keeps its green.
 *
 * History: the green logo tile was removed (white 104px framed logo kept), then the Party
 * registration dialog was also made neutral.  The user then said the dialog green was good
 * and asked for it back ("ડાયલોગમાં લીલો રંગ સારું હતું એ ફરીથી કરી આપો").
 * So this probe now guards BOTH decisions:
 *   - the main login card + centered-login CSS carry no green, logo is 104px white framed;
 *   - the Party registration dialog DOES paint green (step badge, primary button, link),
 *     read from computed styles so the app's global !important cascade cannot silently
 *     repaint it neutral again.
 *
 * Run: node tools/auth-palette.test.cjs          (jsdom required)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');
const partyAuth = fs.readFileSync(path.join(ROOT, 'site', 'party-mobile-email-login.js'), 'utf8');
const failures = [];

function fail(message) { failures.push(message); }

/* HSV: green/teal/cyan hue (70–190°), with enough saturation/value to read as a colour. */
function isGreen(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!max || d / max <= 0.12 || max <= 0.15) return false;
  let h;
  if (d === 0) h = 0;
  else if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return h >= 70 && h <= 190;
}

function rgbTriples(value) {
  const out = [];
  const text = String(value || '');
  for (const m of text.matchAll(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/gi)) {
    out.push([Number(m[1]), Number(m[2]), Number(m[3])]);
  }
  return out;
}

function assertNeutral(label, property, value) {
  for (const [r, g, b] of rgbTriples(value)) {
    if (isGreen(r, g, b)) fail(`${label}: ${property} is still green (${value})`);
  }
}

function assertGreen(label, property, value) {
  const triples = rgbTriples(value);
  if (!triples.length || !triples.some(([r, g, b]) => isGreen(r, g, b))) {
    fail(`${label}: ${property} is not green (${value})`);
  }
}

function checkTree(w, root, label) {
  if (!root) {
    fail(label + ': element missing');
    return;
  }
  const all = [root, ...root.querySelectorAll('*')];
  for (const el of all) {
    /* Green success copy and red error copy are semantic states, not the brand colour. */
    if (el.closest && el.closest('.verify-success, .login-error, #forgotStep3, #aymAdminRecoveryStatus')) continue;
    const cs = w.getComputedStyle(el);
    const name = label + ' <' + el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '') + '>';
    for (const prop of ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'outlineColor', 'boxShadow']) {
      assertNeutral(name, prop, cs[prop]);
    }
  }
}

const dom = new JSDOM(html, {
  runScripts: 'outside-only',
  pretendToBeVisual: true,
  url: 'https://example.invalid/aym.modasa/',
  virtualConsole: new VirtualConsole(),
});
const w = dom.window;
const d = w.document;

/* Main login card — this catches the global !important cascade as well as our own CSS. */
const loginCard = d.querySelector('.login-card');
checkTree(w, loginCard, 'login card');
if (loginCard) {
  loginCard.classList.add('is-party');
  checkTree(w, loginCard, 'party login card');
  loginCard.classList.remove('is-party');
}
const logo = d.querySelector('.login-card .login-logo');
if (logo) {
  const cs = w.getComputedStyle(logo);
  if (cs.width !== '104px' || cs.height !== '104px') fail(`login logo size changed: ${cs.width} × ${cs.height}`);
  if (cs.backgroundColor !== 'rgb(255, 255, 255)') fail('login logo background is not white: ' + cs.backgroundColor);
}

/* Party mobile login + registration dialog — the user wants its green back. */
try {
  w.eval(partyAuth);
  w.AYMPartyPasswordLogin.register('9016674770');
  const overlay = d.getElementById('aymMobileEmailOtpOverlay');
  if (!overlay) fail('party registration dialog did not render');
  const step = overlay && overlay.querySelector('.step-pill');
  if (!step || !step.textContent.trim()) fail('party registration step badge did not render');
  if (step) {
    const cs = w.getComputedStyle(step);
    assertGreen('party registration step badge', 'color', cs.color);
    /* #e0f2ef is a pale mint — too low-saturation for the hue check — so pin it exactly. */
    if (cs.backgroundColor !== 'rgb(224, 242, 239)') fail('party registration step badge background changed: ' + cs.backgroundColor);
  }
  const main = overlay && overlay.querySelector('[data-main]');
  if (!main) fail('party registration primary button missing');
  if (main) assertGreen('party registration primary button', 'backgroundColor', w.getComputedStyle(main).backgroundColor);
  const set = overlay && overlay.querySelector('[data-set]');
  if (!set) fail('party registration forgotten-password link missing');
  if (set) assertGreen('party registration forgotten-password link', 'color', w.getComputedStyle(set).color);
} catch (e) {
  fail('party registration dialog could not be exercised: ' + e.message);
}

/* Source palettes: the dialog source must keep its green; the centered login CSS must not. */
function sourceColors(text) {
  return text.match(/#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|rgba?\([^)]*\)/g) || [];
}
function tokenIsGreen(token) {
  const rgb = token.startsWith('#') ? `rgb(${parseInt(token.slice(1, 3), 16)},${parseInt(token.slice(3, 5), 16)},${parseInt(token.slice(5, 7), 16)})` : token;
  return rgbTriples(rgb).some(([r, g, b]) => isGreen(r, g, b));
}
if (!sourceColors(partyAuth).some(tokenIsGreen)) fail('party auth source lost its green colour');
if (!/#087f70/i.test(partyAuth)) fail('party auth source lost the #087f70 dialog green');
const centeredCss = (html.split('<style id="aym-login-centered-v1">')[1] || '').split('</style>')[0];
for (const token of sourceColors(centeredCss)) {
  for (const [r, g, b] of rgbTriples(token.startsWith('#') ? `rgb(${parseInt(token.slice(1, 3), 16)},${parseInt(token.slice(3, 5), 16)},${parseInt(token.slice(5, 7), 16)})` : token)) {
    if (isGreen(r, g, b)) fail('centered login CSS still has a green colour: ' + token);
  }
}

w.close();

if (failures.length) {
  for (const f of failures) console.log('  FAIL ' + f);
  process.exit(1);
}
console.log('  PASS: login card is neutral with the 104px white framed logo, and the Party dialog paints its green again');
