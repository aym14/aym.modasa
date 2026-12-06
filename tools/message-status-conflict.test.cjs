'use strict';
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const src=fs.readFileSync('party-cloud.js','utf8');
const part=src.slice(src.indexOf('    api.updateAdminPartyRequest=async function('),src.indexOf('\n  }\n  function loadRequestUi()',src.indexOf('    api.updateAdminPartyRequest=async function(')));
let row={id:'r',status:'new',updated_at:'v1'}, requests=[], pushes=[];
const ctx={api:{},window:{isAdmin:()=>true,supabaseEnsureAdmin:async()=>({organizationId:'org'}),supabaseHeaders:()=>({})}, config:()=>({url:'https://example.invalid'}), broadcastChange:()=>{},partyPushSend:(...x)=>pushes.push(x),encodeURIComponent,
fetch:async(url,opts)=>{requests.push({url,opts});const p=new URL(url).searchParams;const changed=p.get('updated_at')==='eq.'+row.updated_at&&(!p.has('status')||p.get('status')==='eq.'+row.status);if(changed)row={...row,status:JSON.parse(opts.body).status,updated_at:row.updated_at+'x'};return {ok:true,json:async()=>changed?[row]:[]};}};
vm.runInNewContext(part,ctx);
(async()=>{
 await assert.rejects(ctx.api.updateAdminPartyRequest('r','reviewing',''));
 assert.equal(requests.length,0);
 const updated=await ctx.api.updateAdminPartyRequest('r','resolved','v1');
 assert.equal(updated.status,'resolved');assert.equal(pushes.length,1);
 assert.equal(await ctx.api.updateAdminPartyRequest('r','reviewing','v1','new'),false);
 assert.equal(row.status,'resolved','stale acknowledgement must not undo resolution');assert.equal(pushes.length,1);
 assert.ok(requests[1].url.includes('&status=eq.new'));assert.ok(requests[1].url.includes('&updated_at=eq.v1'));assert.equal(requests[1].opts.headers.Prefer,'return=representation');
 assert.equal(await ctx.api.updateAdminPartyRequest('r','new','v1'),false,'stale admin decision must fail');
 assert.ok(fs.readFileSync('party-requests.js','utf8').includes('updateAdminPartyRequest(r.id,select.value,r.updated_at)'));
 console.log('PASS: stale acknowledgements and admin decisions cannot overwrite a newer version');
})().catch(e=>{console.error(e);process.exitCode=1});
