#!/usr/bin/env node
'use strict';
/*
 * tools/db-tests.cjs — run the real SQL against a real PostgreSQL.
 *
 * Until now the policies and SECURITY DEFINER functions in supabase/migrations/
 * were only checked structurally (tools/sql-authorization.test.cjs) and by two
 * manual, rollback-only scripts that needed a pre-confirmed Auth user — so
 * known-limitations.md tracked "SQL is not covered by npm test" as an open gap.
 * An RLS regression on a multi-tenant ledger is the worst failure mode this
 * repository has, and CI could not see it.
 *
 * This closes that gap without Docker or the Supabase CLI:
 *
 *   1. embedded-postgres (a dev dependency) spawns a throwaway PostgreSQL 17
 *      cluster in a temp directory — the same major version Supabase runs;
 *   2. tools/db-bootstrap.sql gives the bare cluster the Supabase shape the
 *      migrations assume (roles, auth.uid(), auth.users, extensions.pgcrypto);
 *   3. every file in supabase/migrations/ applies in filename order — a
 *      migration that does not apply cleanly on a fresh database fails here;
 *   4. every file in supabase/tests/ runs; they are self-contained (own Auth
 *      user fixture) and end in rollback, so the cluster stays clean between
 *      files.
 *
 * Usage:  npm run test:db        (needs `npm ci` — embedded-postgres)
 * CI:     .github/workflows/pages.yml runs it as its own step.
 *
 * Not part of `npm test` on purpose: npm test must keep working with no
 * node_modules at all (plain Node scripts), while this one needs the binaries.
 */
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function main() {
  let EmbeddedPostgres;
  try {
    ({ default: EmbeddedPostgres } = await import('embedded-postgres'));
  } catch (error) {
    console.error('db-tests needs the embedded-postgres dev dependency — run `npm ci` first.');
    console.error(String(error && error.message || error));
    process.exit(1);
  }

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aym-db-tests-'));
  const port = await freePort();
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: false,
    autoRehydrateSymlinks: true,
    // The ledger fixtures carry Gujarati text as \u0ab6 escapes inside JSON,
    // which a SQL_ASCII cluster refuses to translate. Supabase runs UTF-8, so
    // init the throwaway cluster the same way (C locale keeps initdb portable).
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    // Routine server chatter (shutdown, checkpoints) hides the PASS/FAIL
    // summary; keep anything at ERROR level or above.
    onLog: (message) => { if (/ERROR|FATAL|PANIC/.test(String(message))) console.log(message); },
  });

  let client = null;
  let failed = 0;
  try {
    await pg.initialise();
    await pg.start();
    client = pg.getPgClient();
    await client.connect();

    const run = async (label, sql) => {
      try {
        await client.query(sql);
        console.log('  ok    ' + label);
      } catch (error) {
        failed += 1;
        console.log('  FAIL  ' + label);
        console.log('        ' + String(error && error.message || error).split('\n')[0]);
      }
    };

    await run('tools/db-bootstrap.sql (Supabase shape)', fs.readFileSync(path.join(root, 'tools', 'db-bootstrap.sql'), 'utf8'));

    const migrationsDir = path.join(root, 'supabase', 'migrations');
    const migrations = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
    for (const name of migrations) {
      await run('migration ' + name, fs.readFileSync(path.join(migrationsDir, name), 'utf8'));
    }

    const testsDir = path.join(root, 'supabase', 'tests');
    const tests = fs.readdirSync(testsDir).filter((f) => f.endsWith('.sql')).sort();
    for (const name of tests) {
      await run('test ' + name, fs.readFileSync(path.join(testsDir, name), 'utf8'));
    }

    console.log('─────────────────────────────────────────────');
    console.log('  ' + migrations.length + ' migrations, ' + tests.length + ' SQL tests — ' + (failed ? failed + ' FAILED' : 'all green'));
    process.exitCode = failed ? 1 : 0;
  } finally {
    try { if (client) await client.end(); } catch (_) { /* cluster is going away anyway */ }
    try { await pg.stop(); } catch (_) { /* already stopped */ }
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) { /* temp dir */ }
  }
}

main().catch((error) => {
  console.error(error && error.stack || error);
  process.exit(1);
});
