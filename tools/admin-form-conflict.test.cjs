'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const src = fs.readFileSync('party-cloud.js','utf8');
const part = src.slice(src.indexOf('    api.updateAdminPartyForm=async function('), src.indexOf("    /* After the Admin's ledger"));
let responseRows = [], requests=[], pushes=[];
const context = {api:{},window:{isAdmin:()=>true,supabaseEnsureAdmin:async()=>({organizationId:'org'}),supabaseHeaders:()=>({})},
  config:()=>({url:'https://example.invalid'}),friendly:s=>s,broadcastChange:()=>{},partyPushSend:(...args)=>pushes.push(args),
  fetch:async (url,opts)=>{requests.push({url,opts});return {ok:true,json:async()=>responseRows};},encodeURIComponent};
vm.runInNewContext(part,context);
(async()=>{
  await assert.rejects(context.api.updateAdminPartyForm('f','approved',''),/બદલાઈ/);
  assert.equal(requests.length,0,'a missing version must not issue an unguarded write');
  const version='2026-12-06T12:34:56.123456+00:00';
  await assert.rejects(context.api.updateAdminPartyForm('f','approved','',version),/બદલાઈ/);
  assert.equal(pushes.length,0,'a stale write must not notify or claim success');
  assert.ok(requests[0].url.includes('updated_at=eq.'+encodeURIComponent(version)));
  responseRows=[{id:'f'}];
  await context.api.updateAdminPartyForm('f','approved','',version);
  assert.equal(pushes.length,1);
  assert.equal(requests[1].opts.headers.Prefer,'return=representation');
  assert.ok(fs.readFileSync('party-requests.js','utf8').includes('updateAdminPartyForm(r.id,select.value,note.value,r.updated_at)'));
  console.log('PASS: stale Admin decisions do not report success or notify');
})().catch(e=>{console.error(e);process.exitCode=1});
