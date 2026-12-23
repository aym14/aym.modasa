#!/usr/bin/env node
'use strict';
/*
 * tools/bump-version.cjs — one command for every place the release number lives.
 *
 * Before this script a release hand-edited the version in ~17 places across
 * eight files, including literal assertions inside three test files, and the
 * tests are exactly what caught the last real drift (a version chip that
 * promised a release sixteen behind). The tests now compare against
 * package.json instead of pinning a literal, so this script moves the number
 * everywhere it is still written down:
 *
 *   package.json, package-lock.json (2 spots),
 *   index.html (manifest ?v=, the visible chips, AYMLoanCore, APP.version/code,
 *               the aymVersionJson block),
 *   sw.js (header note, CACHE_NAME, the precached manifest URL),
 *   modules/aym-update-system.js (the APP global the agreement gate reads),
 *   modules/registry.js (the version the settings audit reports)
 *
 * Usage:
 *   npm run bump -- 1.2.206        (or: node tools/bump-version.cjs 1.2.206)
 *
 * Then it rebuilds the site/ mirror and runs the version-agreement test, so a
 * half-done bump fails immediately instead of at CI time.
 *
 * Two things stay hand-written on purpose — they are prose, not numbers:
 *   1. the release note inside <script id="aymVersionJson"> in index.html
 *      (prepend "vX.Y.Z — …" to its "notes" string),
 *   2. the first comment line of sw.js (what changed for installed clients).
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const next = String(process.argv[2] || '').trim();
if (!/^\d+\.\d+\.\d+$/.test(next)) {
  console.error('Usage: npm run bump -- <major.minor.patch>   (got ' + JSON.stringify(process.argv[2] || '') + ')');
  process.exit(1);
}

const pkgPath = path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const prev = String(pkg.version || '');
if (!prev) { console.error('package.json has no version.'); process.exit(1); }
if (prev === next) { console.error('package.json already says ' + next + '.'); process.exit(1); }

const prevPatch = prev.split('.')[2];
const nextPatch = next.split('.')[2];

function replaceIn(rel, pairs) {
  const file = path.join(root, rel);
  let text = fs.readFileSync(file, 'utf8');
  const before = text;
  for (const [from, to] of pairs) {
    if (!text.includes(from)) continue;
    text = text.split(from).join(to);
  }
  if (text === before) {
    console.error('nothing to change in ' + rel + ' (expected the old version ' + prev + ')');
    process.exit(1);
  }
  fs.writeFileSync(file, text);
  console.log('  updated ' + rel);
}

replaceIn('package.json', [['"version": "' + prev + '"', '"version": "' + next + '"']]);
replaceIn('package-lock.json', [
  ['"version": "' + prev + '"', '"version": "' + next + '"'],
]);
/* The aymVersionJson block also carries the release date — refresh it to today. */
const versionBlock = /<script type="application\/json" id="aymVersionJson">([\s\S]*?)<\/script>/.exec(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
const oldDate = versionBlock ? (JSON.parse(versionBlock[1]).date || '') : '';
const today = new Date().toISOString().slice(0, 10);
replaceIn('index.html', [
  [prev, next],
  ['code: ' + prevPatch, 'code: ' + nextPatch],
  ['"code": ' + prevPatch, '"code": ' + nextPatch],
  ['"versionCode": ' + prevPatch, '"versionCode": ' + nextPatch],
  ['versionCode: ' + prevPatch, 'versionCode: ' + nextPatch],
  ...(oldDate && oldDate !== today ? [['"date": "' + oldDate + '"', '"date": "' + today + '"']] : []),
]);
replaceIn('sw.js', [[prev, next]]);
/* These two used to be missed — the agreement gate caught it mid-bump. */
replaceIn('modules/aym-update-system.js', [
  [`version: '${prev}'`, `version: '${next}'`],
  [`code: ${prevPatch}`, `code: ${nextPatch}`],
]);
replaceIn('modules/registry.js', [
  [`version: '${prev}'`, `version: '${next}'`],
]);

/* Rebuild the deployable mirror from the canonical root files. */
const build = spawnSync(process.execPath, [path.join(root, 'tools', 'build-site.cjs')], { cwd: root, stdio: 'inherit' });
if (build.status !== 0) { console.error('build:site failed — site/ mirror is stale.'); process.exit(1); }

/* Agreement gate: package.json vs the app, the chips, the JSON block and the
   service-worker cache. Anything this script missed fails here, not in CI. */
const gate = spawnSync(process.execPath, [path.join(root, 'tools', 'party-inbox-truth.test.cjs')], { cwd: root, stdio: 'inherit' });
if (gate.status !== 0) { console.error('version agreement test failed — finish the bump before committing.'); process.exit(1); }

console.log('');
console.log('Bumped ' + prev + ' → ' + next + ' and rebuilt site/.');
console.log('Still hand-written (prose, not numbers):');
console.log('  1. CHANGELOG.md — add "## v' + next + ' — ' + today + '" at the top with the release note');
console.log('  2. prepend "v' + next + ' — …" to the "notes" string of #aymVersionJson in index.html');
console.log('     (only the newest entry lives there; the history is CHANGELOG.md)');
console.log('  3. refresh the first comment line of sw.js (what installed clients get)');
console.log('Then: npm test');
