'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const resource=require('./local-resource-loader.cjs');const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const dom=new JSDOM(fs.readFileSync('site/index.html','utf8'),{url:'https://example.invalid/aym.modasa/index.html',runScripts:'dangerously',resources:resource('site'),pretendToBeVisual:true,virtualConsole:new VirtualConsole(),beforeParse(w){w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});w.scrollTo=()=>{};w.confirm=()=>true;w.navigator.locks={request:async(name,options,fn)=>fn({name})};}});
 const w=dom.window,d=w.document;
 try{
  await wait(4500);const rt=w.LedgerRuntime, cloud=rt.read('LedgerFeatures').cloud;
  const full={backupRole:'admin',entries:[],parties:[],categories:[],users:[],messages:[],moduleRecords:[],customModules:[],loanForms:[],guarantorChangeForms:[]};
  assert.equal(cloud.validateBackup({}),false);assert.equal(cloud.validateBackup({...full,backupRole:'party'}),false);assert.equal(cloud.validateBackup({...full,entries:null}),false);assert.equal(cloud.validateBackup(full),true);
  rt.write('parties',[{id:'p1',name:'One'},{id:'p2',name:'Two'}]);rt.write('entries',[{id:'e1',partyId:'p1',amount:1},{id:'e2',partyId:'p2',amount:2}]);
  rt.write('currentSession',{role:'viewer',userId:'unlinked'});assert.equal(await w.aymBuildLatestBackupObject({syncFirst:false}),null);
  rt.write('currentSession',{role:'viewer',userId:'linked',partyId:'p1'});const own=await w.aymBuildLatestBackupObject({syncFirst:false});assert.deepEqual(Array.from(own.entries,e=>e.id),['e1']);
  let downloaded=false;w.URL.createObjectURL=()=>{downloaded=true;return 'blob:test';};await cloud.cloudBackup();assert.equal(downloaded,false,'viewer cannot download full backup');
  rt.write('currentSession',{role:'admin',userId:'admin'});
  const snapshot=await w.aymBuildLatestBackupObject({syncFirst:false});assert.equal(cloud.validateBackup(JSON.parse(JSON.stringify(snapshot))),true,'generated Admin backup is accepted');
  const realSync=w.aymSyncBeforeBackup;w.aymSyncBeforeBackup=async()=>false;
  const unverified=await w.aymBuildLatestBackupObject({syncFirst:true});assert.equal(unverified.syncVerified,false,'offline backup is not called verified');w.aymSyncBeforeBackup=realSync;
  let reader, input;const originalCreate=d.createElement.bind(d), OriginalReader=w.FileReader;
  d.createElement=function(tag,...args){const el=originalCreate(tag,...args);if(tag==='input'){input=el;el.click=()=>{};}return el;};
  w.FileReader=function(){reader=this;this.readAsText=()=>{};};
  cloud.cloudRestore();input.onchange({target:{files:[{}]}});rt.write('currentSession',{role:'viewer',userId:'viewer',partyId:'p1'});
  await reader.onload({target:{result:JSON.stringify(full)}});assert.equal(rt.read('entries').length,2,'restore must stop if session changed while reading');
  const events=[];const shell=rt.read('LedgerFeatures').shell, prevToast=shell.showToast;shell.showToast=msg=>events.push(msg);
  rt.write('currentSession',{role:'admin',userId:'admin'});cloud.cloudRestore();input.onchange({target:{files:[{}]}});
  const restored={...full,parties:[{id:'rp',name:'Restored'}],categories:[{id:'rc',name:'Restored category',type:'income'}],customModules:[{id:'rm',name:'Restored module',kind:'general'}],accounts:[{id:'wrong',name:'Stale account',mode:'type',type:'income'}]};
  await reader.onload({target:{result:JSON.stringify(restored)}});
  assert.deepEqual(Array.from(rt.read('categories'),x=>x.id),['rc'],'stale accounts cannot overwrite categories');
  assert.deepEqual(Array.from(rt.read('customModules'),x=>x.id),['rm'],'stale accounts cannot overwrite modules');
  assert.ok(events.some(x=>x.includes('રિસ્ટોર થયું')),'complete restore reports success');
  let mergeBlob;w.URL.createObjectURL=b=>{mergeBlob=b;return 'blob:merge';};w.HTMLAnchorElement.prototype.click=function(){};
  assert.equal(await w.AYMPL.backup(),true);w.FileReader=OriginalReader;
  const mergeData=JSON.parse(await new Promise((resolve,reject)=>{const r=new w.FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsText(mergeBlob);}));
  assert.equal(cloud.validateBackup(mergeData),true,'pre-merge download must be a complete restorable backup');
  w.FileReader=function(){reader=this;this.readAsText=()=>{};};
  events.length=0;const storage=rt.read('LedgerFeatures').storage, originalPersist=storage.persistAll;storage.persistAll=()=>false;
  cloud.cloudRestore();input.onchange({target:{files:[{}]}});await reader.onload({target:{result:JSON.stringify(restored)}});
  assert.ok(events.some(x=>x.includes('રીસ્ટોર સંપૂર્ણ સચવાયો નથી')),'storage failure is not reported as success');
  assert.ok(!events.some(x=>x.includes('✅ રિસ્ટોર થયું')));storage.persistAll=originalPersist;shell.showToast=prevToast;

  const cloudId='11111111-1111-4111-8111-111111111111';
  w.aymLoanTombstone('record','dead-record');w.aymLoanTombstone('application',cloudId,'dead-entry');
  const staleBackup={...full,entries:[{id:'dead-entry',type:'expense',loanFormId:'dead-form',linkedRecordId:'dead-record',cloudFormId:cloudId},{id:'live-entry',type:'expense',loanFormId:'live-form',linkedRecordId:'live-record'}],loanForms:[{id:'dead-form',moduleRecordId:'dead-record',entryId:'dead-entry',cloudFormId:cloudId},{id:'live-form',moduleRecordId:'live-record',entryId:'live-entry'}],moduleRecords:[{id:'dead-record',loanFormId:'dead-form',expenseEntryId:'dead-entry',cloudFormId:cloudId},{id:'live-record',loanFormId:'live-form',expenseEntryId:'live-entry'}],guarantorChangeForms:[{id:'linked-gc',loanRecordId:'dead-record'},{id:'standalone-gc',status:'withdrawn'}]};
  cloud.cloudRestore();input.onchange({target:{files:[{}]}});await reader.onload({target:{result:JSON.stringify(staleBackup)}});
  assert.deepEqual(Array.from(rt.read('entries'),x=>x.id),['live-entry'],'restore must not resurrect a marked linked entry');
  assert.deepEqual(Array.from(rt.read('loanForms'),x=>x.id),['live-form'],'restore must not resurrect a marked linked form');
  assert.deepEqual(Array.from(rt.read('moduleRecords'),x=>x.id),['live-record'],'restore must not resurrect a marked linked record');
  assert.deepEqual(Array.from(rt.read('guarantorChangeForms'),x=>x.id),['standalone-gc'],'restore removes linked GC but preserves standalone withdrawal history');
  assert.equal(w.aymLoanTombstoneIds('application')[cloudId].entryId,'dead-entry','restore must retain the retry guard');

  downloaded=false;let pending;rt.write('currentSession',{role:'admin',userId:'admin'});w.aymBuildLatestBackupObject=()=>new Promise(r=>{pending=r;});
  const backup=cloud.cloudBackup();rt.write('currentSession',{role:'party',userId:'p',partyId:'p1'});pending(full);await backup;assert.equal(downloaded,false,'changed session cannot finish admin download');
  d.createElement=originalCreate;w.FileReader=OriginalReader;
  console.log('PASS: partial restore rejected, backup scoped, asynchronous session changes fail closed');
 }finally{w.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
