#!/usr/bin/env node
/*
 * tools/auth-palette.test.cjs — login card accents and Party dialog carry the restored greens.
 *
 * History: the green logo tile was removed (a white 104px framed logo, 88px on phones / 72px on
 * short screens, is kept). The Party registration dialog was then made neutral, the user said its
 * green was good and asked for it back, and later said the login card's key motifs/accents should
 * also be deep green again ("પહેલા જેવું લીલું"). This probe therefore guards the restored state:
 *   - the login card paints the deep-green accent palette (--cn-teal family) again, read from
 *     computed styles so the app's global !important cascade cannot silently neutralise it;
 *   - the white framed login logo stays 104px;
 *   - the Party registration flow paints green and exposes its E+H navigation (back, dots, close).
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
/* J10: the dialog's CSS ships as a file now — rule checks read js + css together. */
const partyAuthCss = fs.readFileSync(path.join(ROOT, 'site', 'modules', 'party-mobile-email-login.css'), 'utf8');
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

function assertGreen(label, property, value) {
  const triples = rgbTriples(value);
  if (!triples.length || !triples.some(([r, g, b]) => isGreen(r, g, b))) {
    fail(`${label}: ${property} is not green (${value})`);
  }
}

const inlined = html.replace(/<link rel="stylesheet" id="([^"]+)" href="\.\/modules\/([^"]+)\.css">/g, (m, id, f) => '<style id="' + id + '">' + fs.readFileSync(path.join(ROOT, 'site', 'modules', f + '.css'), 'utf8') + '</style>');
const dom = new JSDOM(inlined, {
  runScripts: 'outside-only',
  pretendToBeVisual: true,
  url: 'https://example.invalid/aym.modasa/',
  virtualConsole: new VirtualConsole(),
});
const w = dom.window;
const d = w.document;

/* Main login card — the deep-green accent palette must be live again. */
const loginCard = d.querySelector('.login-card');
if (!loginCard) {
  fail('login card missing');
} else {
  const sub = loginCard.querySelector('.login-sub');
  if (sub) assertGreen('login card overline', 'color', w.getComputedStyle(sub).color);
  else fail('login card overline missing');
  const main = loginCard.querySelector('.btn-login');
  if (main) assertGreen('login card primary button', 'backgroundColor', w.getComputedStyle(main).backgroundColor);
  else fail('login card primary button missing');
  const link = loginCard.querySelector('.login-links a, .login-links button');
  if (link) {
    const c = w.getComputedStyle(link).color;
    /* #5B6C66 is a muted green-grey — saturated enough to be unmistakably the old palette. */
    if (c !== 'rgb(91, 108, 102)') fail('login card quiet link colour changed: ' + c);
  } else {
    fail('login card links missing');
  }
}
const logo = d.querySelector('.login-card .login-logo');
if (logo) {
  const cs = w.getComputedStyle(logo);
  if (cs.width !== '104px' || cs.height !== '104px') fail(`login logo size changed: ${cs.width} × ${cs.height}`);
  if (cs.backgroundColor !== 'rgb(255, 255, 255)') fail('login logo background is not white: ' + cs.backgroundColor);
} else {
  fail('login logo missing');
}

/* Party mobile login + registration dialog — the user wants its green back. */
try {
  w.eval(partyAuth);
  w.AYMPartyPasswordLogin.register('');
  const overlay = d.getElementById('aymMobileEmailOtpOverlay');
  if (!overlay) fail('party registration dialog did not render');
  const card = overlay && overlay.querySelector('.card[data-reg-flow="1"]');
  const head = card && card.querySelector('.reg-head');
  if (!head) fail('E+H registration header did not render');
  if (head) {
    if (head.querySelector('[data-reg-back]')?.textContent.trim() !== '← લોગિન') fail('first registration step must return to login');
    if (!head.querySelectorAll('.reg-dots i').length) fail('registration progress dots missing');
    if (!head.querySelector('[data-reg-close]')) fail('registration close (✕) missing');
  }
  const stepWrap = overlay && overlay.querySelector('.step-wrap');
  if (!stepWrap || w.getComputedStyle(stepWrap).display !== 'none') fail('the old step pill must be hidden on registration');
  const main = overlay && overlay.querySelector('[data-main]');
  if (!main) fail('party registration primary button missing');
  if (main) assertGreen('party registration primary button', 'backgroundColor', w.getComputedStyle(main).backgroundColor);
  const set = overlay && overlay.querySelector('[data-set]');
  if (!set || !set.hidden) fail('forgot-password must not be offered inside registration');
  if (!overlay.querySelector('.reg-foot-hint')) fail('Esc / phone-back hint missing');
} catch (e) {
  fail('party registration dialog could not be exercised: ' + e.message);
}

/* Stable dialog accents use CSS classes, including stateful success feedback. */
if (!/class="link party-login-email-door" data-email-door/.test(partyAuth)) fail('email sign-in link is not class-based');
if (!/button\.link\.party-login-email-door\{padding-left:0\}/.test(partyAuth + partyAuthCss)) fail('email sign-in link padding rule is missing');
if (/data-email-door style=/.test(partyAuth)) fail('email sign-in link still has inline style');
if (!/\.error\.is-success\{color:#087f70\}/.test(partyAuth + partyAuthCss)) fail('success feedback class color is missing');
if (!/el\.classList\.toggle\('is-success',!!isSuccess\)/.test(partyAuth)) fail('success feedback state is not switched with a class');
if (/el\.style\.color/.test(partyAuth)) fail('feedback still changes color inline');

/* Source palettes: the centered login CSS and the dialog source must keep their greens. */
if(!html.includes('<link rel="stylesheet" id="aym-login-centered-v1" href="./modules/aym-login-centered-v1.css">')) throw new Error('aym-login-centered must stay wired into the page');
const centeredCss = fs.readFileSync(path.join(ROOT, 'site', 'modules', 'aym-login-centered-v1.css'), 'utf8');
if (!/--cn-teal:\s*#0B5652/i.test(centeredCss)) fail('centered login CSS lost --cn-teal #0B5652');
if (!/--cn-teal-dark:\s*#084642/i.test(centeredCss)) fail('centered login CSS lost --cn-teal-dark #084642');
if (/#3F3F46/i.test(centeredCss) || /#27272A/i.test(centeredCss)) fail('centered login CSS still carries the neutral charcoal accents');
function sourceColors(text) {
  return text.match(/#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|rgba?\([^)]*\)/g) || [];
}
function tokenIsGreen(token) {
  const rgb = token.startsWith('#') ? `rgb(${parseInt(token.slice(1, 3), 16)},${parseInt(token.slice(3, 5), 16)},${parseInt(token.slice(5, 7), 16)})` : token;
  return rgbTriples(rgb).some(([r, g, b]) => isGreen(r, g, b));
}
if (!sourceColors(partyAuthCss).some(tokenIsGreen)) fail('party auth stylesheet lost its green colour');
if (!/#087f70/i.test(partyAuthCss)) fail('party auth stylesheet lost the #087f70 dialog green');

w.close();

if (failures.length) {
  for (const f of failures) console.log('  FAIL ' + f);
  process.exit(1);
}
console.log('  PASS: login card paints the deep-green accents again, the 104px white framed logo is intact, and the Party dialog paints green');
