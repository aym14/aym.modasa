/**
 * tools/lib/load-edge-function.mjs — import a Supabase Edge Function into Node.
 *
 * Node cannot execute TypeScript, and it also cannot import a `.ts` specifier,
 * which is exactly what a Deno function writes when it shares code:
 *
 *     import { json } from '../_shared/http.ts';
 *
 * So this helper does three things, in order:
 *   1. strips the types out of every file in `supabase/functions/_shared/` and
 *      writes a temporary sibling `.mjs`;
 *   2. strips the function's own `index.ts` and rewrites its `../_shared/*.ts`
 *      imports to those siblings;
 *   3. imports the result and removes every temporary file again, in a `finally`,
 *      so a failing test leaves no debris behind.
 *
 * The previous test harnesses wrote the temp file at the repository ROOT, which
 * only worked while every function was one self-contained file: a relative
 * `../_shared/` import from there resolves outside the repo. Keeping the temp
 * file inside `supabase/functions/<name>/` means the import graph is the same one
 * Deno builds in production.
 */
import fs from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');
export const FUNCTIONS_DIR = path.join(REPO_ROOT, 'supabase', 'functions');

const SHARED_IMPORT = /(['"])\.\.\/_shared\/([A-Za-z0-9_-]+)\.ts\1/g;

/** Strip TypeScript from one file's contents. */
function strip(source) {
  return stripTypeScriptTypes(source);
}

/** Strip a whole file from disk. */
function stripFile(file) {
  return strip(fs.readFileSync(file, 'utf8'));
}

/**
 * Write every `_shared/*.ts` as a temporary `.mjs` next to it and return a map
 * from the original file name (`http.ts`) to the temporary one.
 */
export function materialiseShared(written = []) {
  const sharedDir = path.join(FUNCTIONS_DIR, '_shared');
  const map = new Map();
  if (!fs.existsSync(sharedDir)) return map;
  for (const entry of fs.readdirSync(sharedDir)) {
    if (!entry.endsWith('.ts')) continue;
    const base = entry.slice(0, -3);
    const tmpName = `.tmp-${base}-${process.pid}.mjs`;
    const tmpPath = path.join(sharedDir, tmpName);
    fs.writeFileSync(tmpPath, stripFile(path.join(sharedDir, entry)));
    written.push(tmpPath);
    map.set(entry, tmpName);
  }
  return map;
}

/**
 * Strip and import one function directory.
 *
 * The handler is attached to the returned namespace as `handler` (and also
 * returned directly by the convenience wrapper `handlerOf`), so a test can reach
 * both the registered request handler and any helper the function exports —
 * push-send exports `encryptPush` so its ciphertext can be compared with a
 * reference implementation.
 *
 * @param {string} name            directory under supabase/functions/
 * @param {(handler: Function) => void} [onServe] optional hook, run before import
 * @returns {Promise<object>} the module namespace, plus `.handler`
 */
export async function loadEdgeFunction(name, onServe) {
  const written = [];
  const sharedMap = materialiseShared(written);
  const dir = path.join(FUNCTIONS_DIR, name);
  const indexFile = path.join(dir, 'index.ts');
  if (!fs.existsSync(indexFile)) {
    throw new Error('No such Edge Function: ' + name);
  }

  let source = stripFile(indexFile).replace(SHARED_IMPORT, (whole, quote, base) => {
    const tmpName = sharedMap.get(base + '.ts');
    return tmpName ? `${quote}../_shared/${tmpName}${quote}` : whole;
  });

  const tempFile = path.join(dir, `.tmp-index-${process.pid}.mjs`);
  fs.writeFileSync(tempFile, source);
  written.push(tempFile);

  try {
    let handler;
    const previousServe = globalThis.Deno && globalThis.Deno.serve;
    globalThis.Deno = {
      ...(globalThis.Deno || {}),
      env: (globalThis.Deno && globalThis.Deno.env) || { get: () => undefined },
      serve: (fn) => {
        handler = fn;
        if (typeof onServe === 'function') onServe(fn);
      },
    };
    let namespace;
    try {
      namespace = await import(tempFile + '?' + Math.random());
    } finally {
      if (previousServe) globalThis.Deno.serve = previousServe;
    }
    if (!handler) {
      throw new Error(
        'The Edge Function "' + name + '" never called Deno.serve, so it has no handler.'
      );
    }
    /* A module namespace is not extensible, so the handler cannot be attached to
       it; copy the exports onto a plain object instead. */
    return Object.assign({ handler }, namespace);
  } finally {
    for (const file of written) {
      try { fs.unlinkSync(file); } catch (_) { /* best effort */ }
    }
  }
}

/** Strip an Edge Function's source without importing it (for static checks). */
export function readEdgeFunctionSource(name) {
  return stripFile(path.join(FUNCTIONS_DIR, name, 'index.ts'));
}
