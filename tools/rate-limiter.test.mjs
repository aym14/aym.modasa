import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = fs.readFileSync(new URL('../supabase/functions/_shared/http.ts', import.meta.url), 'utf8');
const runnable = stripTypeScriptTypes(source);
const { createLimiter } = await import(
  'data:text/javascript;base64,' + Buffer.from(runnable).toString('base64')
);

const originalNow = Date.now;
let now = 1_000_000;
Date.now = () => now;
try {
  const tooMany = createLimiter();
  for (let i = 0; i < 5000; i++) {
    assert.equal(tooMany('unique-' + i, 1, 1000), false, 'entries below the cap are admitted');
  }
  assert.equal(tooMany('unique-0', 1, 1000), true, 'existing keys remain rate-limited at capacity');
  assert.equal(tooMany('overflow', 1, 1000), true, 'new keys are rejected instead of growing the map without bound');

  now += 1001;
  assert.equal(tooMany('after-expiry', 1, 1000), false, 'expired entries are reclaimed and capacity becomes available');
  assert.equal(tooMany('after-expiry', 1, 1000), true, 'the new bucket enforces its normal request limit');
} finally {
  Date.now = originalNow;
}

console.log('PASS: Edge Function limiter enforces a hard 5,000-key cap and reclaims expired buckets');
