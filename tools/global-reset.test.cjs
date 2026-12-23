'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(root, 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
const tomb = fs.readFileSync(path.join(root, 'modules/aym-v113.js'), 'utf8');
const partyCloud = fs.readFileSync(path.join(root, 'party-cloud.js'), 'utf8');
const sql = fs.readFileSync(path.join(root, 'supabase/migrations/20261213164707_aym_global_ledger_reset.sql'), 'utf8');

assert(/create or replace function public\.aym_global_ledger_reset\(p_organization_id uuid\)/i.test(sql), 'organization-scoped reset RPC exists');
assert(/m\.auth_user_id = actor[\s\S]*m\.role = 'admin'[\s\S]*m\.is_active = true/i.test(sql), 'reset is restricted to the active Admin membership');
assert(/delete from public\.aym_cloud_ledger_snapshots where organization_id = p_organization_id/i.test(sql), 'reset clears every snapshot for the organization, not only the selected sync key');
for (const table of ['aym_party_requests', 'aym_party_forms', 'aym_party_form_counters', 'aym_party_registration_invites', 'aym_party_password_accounts', 'aym_party_auth_links', 'aym_org_members', 'aym_sync_beat']) {
  assert(new RegExp('delete from public\\.' + table + '[\\s\\S]{0,180}p_organization_id', 'i').test(sql), `reset clears organization-scoped ${table}`);
}
assert(/role = 'party'/i.test(sql) && !/delete from public\.aym_org_members\s+where organization_id = p_organization_id\s*;/i.test(sql), 'Admin organization memberships are retained');
assert(/aym_ledger_reset_epochs[\s\S]*reset_epoch uuid[\s\S]*settings jsonb/i.test(sql), 'reset epoch and retained cloud settings are recorded for offline devices');
for (const setting of ['logoSettings', 'reportColSettings', 'entryViewDefault', 'memberFeeConfig', 'loanPlans', 'loanTerms', 'guarantorTerms']) {
  assert(sql.includes("'" + setting + "'"), `reset preserves synced setting ${setting}`);
}
assert(/select=reset_epoch&organization_id/i.test(app) && /select=settings&organization_id/i.test(app) && /nsResetLocalLedger\(epoch, settingsRows\[0\] && settingsRows\[0\]\.settings, org\)/i.test(app), 'other devices restore settings while clearing stale ledger data');
assert(/globalResetEpoch[\s\S]*current_epoch::text/i.test(sql), 'snapshot writes without the current epoch are rejected');
assert(/await nsCheckGlobalResetEpoch\(auth\)/i.test(app), 'Supabase fetch and write paths check the reset epoch');
assert(/response\.status === 404[\s\S]*PGRST205\|42P01/i.test(app), 'existing sync remains compatible before the new migration is applied');
assert(/payload\._meta\.globalResetEpoch = String\(window\.__aymGlobalResetEpoch/i.test(app), 'new snapshot writes carry the reset epoch');
assert(/if \(epoch && seen !== epoch\)[\s\S]*nsResetLocalLedger\(epoch, settingsRows\[0\] && settingsRows\[0\]\.settings, org\)/i.test(app), 'devices clear stale local ledger data after a reset');
assert(/await window\.aymGlobalLedgerReset\(\)/i.test(app) && /prompt\('આ કાયમી resetની ખાતરી માટે RESET લખો:'/i.test(app), 'UI requires explicit confirmation before reset');
assert(/window\.aymTombReset = function/i.test(tomb) && /window\.aymRecycleReset = function/i.test(tomb), 'local tombstones and recycle-bin copies are cleared');
assert(/aym_read_ledger_reset_epoch/i.test(partyCloud) && /clearAfterGlobalReset/i.test(partyCloud), 'Party devices erase their local projection when they see the reset epoch');
assert(/returns uuid language sql stable security definer/i.test(sql) && /aym_read_ledger_reset_epoch/i.test(sql), 'Party sessions can read only the opaque reset epoch, not retained settings');
assert(/Admin login[\s\S]*settings/i.test(app), 'UI explicitly promises to retain Admin login and settings');
console.log('Global Reset: authorization, epoch fence, device cleanup, confirmations, and Admin/settings retention verified.');
