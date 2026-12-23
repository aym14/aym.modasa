#!/usr/bin/env node
'use strict';
/*
 * tools/run-tests.cjs — run the whole suite without the `&&` cliff.
 *
 * The suite used to be one `node a && node b && …` chain in package.json, so the
 * first failing file hid every file behind it: one red test reported one
 * problem per ~2-minute cycle and the full damage was invisible until each
 * failure had been fixed and re-run in turn.
 *
 * The list of commands still lives in ONE place — `scripts["test:all"]` in
 * package.json — so CI (which calls `npm test`) cannot drift behind it. This
 * runner only changes the semantics: every file runs, each result is printed as
 * it finishes, and the process exits non-zero if ANY file failed.
 *
 *   npm test                 run everything
 *   npm test -- party-       run only commands whose script name contains "party-"
 *   npm test -- server       run only server.test.mjs
 *
 * Filtering never hides a failure: if the filter matches nothing, that is an
 * error (exit 1) rather than a silent green run.
 */
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const chain = String(pkg.scripts && pkg.scripts['test:all'] || '');
if (!chain.trim()) {
  console.error('package.json scripts["test:all"] is missing — the suite has no single source of truth.');
  process.exit(1);
}

const commands = chain.split('&&').map((c) => c.trim()).filter(Boolean);
const filter = String(process.argv[2] || '').trim();
const selected = filter
  ? commands.filter((c) => c.includes(filter))
  : commands;

if (!selected.length) {
  console.error('No test command matches filter ' + JSON.stringify(filter) + '.');
  process.exit(1);
}

const results = [];
let failed = 0;
const startedAll = Date.now();

for (const command of selected) {
  const parts = command.split(/\s+/);
  const isNode = parts[0] === 'node' || parts[0] === 'node.exe';
  const started = Date.now();
  const proc = isNode
    ? spawnSync(process.execPath, parts.slice(1), { cwd: root, stdio: 'inherit', env: process.env })
    : spawnSync(command, { cwd: root, stdio: 'inherit', shell: true, env: process.env });
  const ms = Date.now() - started;
  const ok = proc.status === 0 && !proc.error;
  const name = parts.find((p) => p.startsWith('tools/')) || command;
  results.push({ name, ok, ms });
  if (!ok) failed += 1;
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + ' (' + (ms / 1000).toFixed(1) + 's)' + (ok ? '' : ' — exit ' + (proc.status === null ? 'signal' : proc.status)));
  console.log('');
}

const total = ((Date.now() - startedAll) / 1000).toFixed(1);
console.log('─────────────────────────────────────────────');
console.log('  ' + (results.length - failed) + ' passed, ' + failed + ' failed of ' + results.length + ' files (' + total + 's)' + (filter ? '  [filter: ' + filter + ']' : ''));
if (failed) {
  console.log('  failed files:');
  for (const r of results) if (!r.ok) console.log('    ✗ ' + r.name);
}
process.exit(failed ? 1 : 0);
