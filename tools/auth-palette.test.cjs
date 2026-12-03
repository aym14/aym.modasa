#!/usr/bin/env node
/*
 * tools/auth-palette.test.cjs — the login / Party-auth screens carry no green.
 *
 * The user asked for the green to be removed.  Checking a few hard-coded hex values is not
 * enough: the app's global `body.ns2026 .card`, `body.ns2026 input` and `body.ns2026 label[for]`
 * rules use !important, so a normal declaration in an auth dialog can silently lose the cascade
 * and still paint the old green.  This probe therefore reads the computed style of every element
 * in the shipped login card and in the Party registration dialog, and fails on any green hue.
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

/* Party mobile login + registration dialog, including the global app rules it must beat. */
try {
  w.eval(partyAuth);
  w.AYMPartyPasswordLogin.register('9016674770');
  const overlay = d.getElementById('aymMobileEmailOtpOverlay');
  checkTree(w, overlay, 'party registration dialog');
  const step = overlay && overlay.querySelector('.step-pill');
  if (!step || !step.textContent.trim()) fail('party registration step badge did not render');
} catch (e) {
  fail('party registration dialog could not be exercised: ' + e.message);
}

/* The source palettes themselves must not keep a green literal that another path could use. */
function sourceColors(text) {
  return text.match(/#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|rgba?\([^)]*\)/g) || [];
}
for (const token of sourceColors(partyAuth)) {
  for (const [r, g, b] of rgbTriples(token.startsWith('#') ? `rgb(${parseInt(token.slice(1, 3), 16)},${parseInt(token.slice(3, 5), 16)},${parseInt(token.slice(5, 7), 16)})` : token)) {
    if (isGreen(r, g, b)) fail('party auth source still has a green colour: ' + token);
  }
}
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
console.log('  PASS: login and Party registration paint neutral colours, with the 104px white framed logo intact');
