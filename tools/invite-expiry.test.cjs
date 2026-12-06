#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const sql = fs.readFileSync('supabase/migrations/202612060007_aym_party_invite_expiry.sql', 'utf8');

assert.match(sql, /create or replace function public\.aym_create_party_registration_invite\(/i);
assert.match(sql, /m\.role\s*=\s*'admin'\s+and\s+m\.is_active/i, 'only an active Admin may issue an invite');
assert.match(sql, /auth_user_id\s*=\s*\(select auth\.uid\(\)\)/i, 'the active membership must belong to the caller');
assert.match(sql, /p_token_hash[^;]*!~ '\^\[0-9a-f\]\{64\}\$'/is, 'the stored invite token must be a SHA-256 hex digest');
assert.match(sql, /expiry\s*:=\s*now\(\)\s*\+\s*interval\s+'7 days'/i, 'new invite lifetime is seven days');
assert.doesNotMatch(sql, /update\s+public\.aym_party_registration_invites\s+set\s+expires_at/i, 'existing invite expiries must not be silently shortened');
assert.match(sql, /revoke all on function public\.aym_create_party_registration_invite\(uuid,text,text\) from public, anon/i);
assert.match(sql, /grant execute on function public\.aym_create_party_registration_invite\(uuid,text,text\) to authenticated/i);
console.log('PASS: newly created invites are Admin-only, ledger-scoped, seven-day, and existing links remain unchanged');
