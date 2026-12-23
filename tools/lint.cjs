#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const jsFiles = [
  'sw.js',
  'admin-account-recovery.js',
  'party-cloud.js',
  'party-mobile-email-login.js',
  'party-requests.js',
  'push-notify.js',
  'server/index.mjs',
  'tools/build-site.cjs',
];

const modulesDir = path.join(root, 'modules');
for (const name of fs.readdirSync(modulesDir).sort()) {
  if (name.endsWith('.js') && !name.startsWith('vendor-')) {
    jsFiles.push(path.join('modules', name));
  }
}

for (const rel of jsFiles) {
  execFileSync(process.execPath, ['--check', path.join(root, rel)], { stdio: 'inherit' });
}

const badCssAtRule = /[a-zA-Z0-9_#.\]\)] +@(media|keyframes|supports)\b/;
const cssErrors = [];
for (const name of fs.readdirSync(modulesDir).sort()) {
  if (!name.endsWith('.css') || name.startsWith('vendor-') || name === 'aym-deva-font.css') continue;
  const content = fs.readFileSync(path.join(modulesDir, name), 'utf8');
  if (badCssAtRule.test(content)) {
    cssErrors.push(`modules/${name}: malformed selector prefix before @media/@keyframes/@supports`);
  }
}
if (cssErrors.length) {
  console.error(cssErrors.join('\n'));
  process.exit(1);
}

execFileSync(process.execPath, [path.join(root, 'tools', 'build-site.test.cjs')], { stdio: 'inherit' });
execFileSync(process.execPath, [path.join(root, 'tools', 'csp-policy.test.cjs')], { stdio: 'inherit' });
console.log(`lint: ok (${jsFiles.length} JS/MJS/CJS files, CSS at-rules, site parity, CSP parity)`);
