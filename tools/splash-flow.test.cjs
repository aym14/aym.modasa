#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const html = fs.readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
if(!html.includes('<link rel="stylesheet" id="aymUpdateStyle" href="./modules/aymUpdateStyle.css">')) throw new Error('aymUpdateStyle must stay wired into the page');
const css = fs.readFileSync(require('node:path').join(__dirname, '..', 'modules', 'aymUpdateStyle.css'), 'utf8');
const controller = fs.readFileSync('site/modules/boot-splash-remove.js', 'utf8');
assert.ok(controller.includes('var finished=false, fallbackTimer=0;'), 'splash lifecycle controller exists');
assert.match(css, /transition:opacity \.24s ease,visibility \.24s ease/);
assert.doesNotMatch(css, /aymBsFallback|animation:aymBsFallback/);
assert.match(css, /prefers-reduced-motion:reduce[\s\S]*?transition:none!important/);
assert.match(controller, /window\.addEventListener\('load'/, 'normal dismissal waits for page load');
assert.match(controller, /setTimeout\(hide,8000\)/, 'stalled load has a bounded fallback');
assert.match(controller, /clearTimeout\(fallbackTimer\)/, 'successful load cancels the fallback');
assert.match(controller, /window\.aymHideBootSplash=hide/);
assert.doesNotMatch(controller, /3900|5000|6000/, 'old fixed splash holds/fallbacks are gone');
console.log('PASS: splash handoff is readiness-driven, bounded, reduced-motion aware, and idempotent');
