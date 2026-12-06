'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const resource=require('./local-resource-loader.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const dom=new JSDOM(fs.readFileSync('site/index.html','utf8'),{url:'https://example.invalid/aym.modasa/index.html',runScripts:'dangerously',resources:resource('site'),pretendToBeVisual:true,virtualConsole:new VirtualConsole(),beforeParse(w){w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});w.scrollTo=()=>{};w.confirm=()=>true;}});
 const w=dom.window,d=w.document;
 try{
  await wait(4500); const rt=w.LedgerRuntime; w.AYMPO={}; await wait(50);
  rt.write('parties',[{id:'p1',name:'One'},{id:'p2',name:'Two'}]);
  rt.write('messages',[{id:'a',partyId:'p1',fromRole:'admin',fromName:'Admin',text:'Message One',timestamp:'2026-01-01',readByParty:true},{id:'b',partyId:'p2',fromRole:'admin',fromName:'Admin',text:'Secret Two',timestamp:'2026-01-01',readByParty:true}]);
  rt.write('currentSession',{role:'admin',userId:'a'});w.loadMessages();
  assert.equal(d.querySelectorAll('#msgPartyList [data-party-id]').length,2);
  for(const role of ['party','viewer','cashier','president']){
   rt.write('currentSession',{role,userId:role,partyId:'p1'});w.loadMessages();
   assert.match(d.getElementById('msgList').textContent,/Message One/);
   assert.doesNotMatch(d.getElementById('msgList').textContent,/Secret Two/);
   assert.equal(d.querySelectorAll('#msgPartyList [data-party-id]').length,0,role+' must not retain admin roster');
   assert.equal(d.querySelectorAll('#msgPartySelector option').length,0);
  }
  rt.write('currentSession',{role:'cashier',userId:'cashier'});w.loadMessages();
  assert.doesNotMatch(d.getElementById('msgList').textContent,/Message One|Secret Two/);
  rt.write('currentSession',{role:'cashier',userId:'cashier',partyId:'p1'});
  w.aymMessageSyncReady=()=>true;w.aymPushMessageNow=async()=>true;
  d.getElementById('msgInput').value='Cashier reply';
  assert.equal(await w.sendMessage(),true);
  const sent=rt.read('messages').find(m=>m.text==='Cashier reply');
  assert.equal(sent.partyId,'p1');assert.equal(sent.readByParty,true);assert.equal(sent.readByAdmin,false);
  assert.ok(d.querySelector('.msg-bubble.from-party'));
  w.aymClearMessages('all');
  assert.equal(rt.read('messages').length,3,'non-admin cannot delete all messages');
  rt.write('currentSession',{role:'admin',userId:'a'});
  rt.write('parties',[{id:'p1',name:'Same'},{id:'p2',name:'Same'}]);
  assert.equal(w.aymPartyRequestPartyId('unknown','Same'),'unknown','ambiguous names must not attach to another party');
  let resolveFeed;
  w.AYMPO={listAdminPartyRequests:()=>new Promise(r=>{resolveFeed=r}),listMyPartyRequests:async()=>[]};
  const oldFeed=w.aymRefreshPartyReqFeed(true);
  rt.write('currentSession',{role:'party',userId:'other',partyId:'p2'});w.loadMessages();
  resolveFeed([{id:'private',subject:'📩 test',message:'private admin data',party_ref:'p1',status:'new'}]);
  await oldFeed;assert.equal((w.__aymPartyReqMsgs||[]).length,0);
  assert.doesNotMatch(d.getElementById('msgList').textContent,/private admin data/);
  rt.write('currentSession',{role:'admin',userId:'a'});w.loadMessages();
  let fail=true;
  w.AYMPO={updateAdminPartyRequest:async()=>{if(fail) throw Error('offline'); return true;}};
  const req={__requestId:'r',requestStatus:'new',readByAdmin:false,partyId:'p1',fromRole:'party',text:'Test',timestamp:'2026-01-01'};
  w.__aymPartyReqMsgs=[req];w.aymMarkChatRequestRead(req);await wait(20);
  assert.equal(req.requestStatus,'new','failed acknowledgement stays unread');
  fail=false;w.aymMarkChatRequestRead(req);await wait(20);
  assert.equal(req.requestStatus,'reviewing');
  w.doLogout();assert.equal(d.getElementById('msgList').textContent,'');
  assert.equal(w.__aymPartyReqMsgs.length,0);
  console.log('PASS: message role isolation, linked-party send and logout cleanup');
 }finally{w.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
