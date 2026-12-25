'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom'),resource=require('./local-resource-loader.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const html=fs.readFileSync('site/index.html','utf8');
function create(extra){return new JSDOM(html,{url:'https://example.invalid/aym.modasa/index.html',runScripts:'dangerously',resources:resource('site'),pretendToBeVisual:true,virtualConsole:new VirtualConsole(),beforeParse(w){w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});w.scrollTo=()=>{};w.confirm=()=>true;w.navigator.locks={request:async(name,options,fn)=>fn({name})};if(extra)extra(w);}});}
(async()=>{
 const dom=create(),w=dom.window,d=w.document;
 try {
  await wait(4500);const rt=w.LedgerRuntime,lf=rt.read('LedgerFeatures'),S=rt.read('S');
  rt.write('currentSession',{role:'admin',userId:'admin'});
  rt.write('entries',[{id:'old-e',date:'2026-01-01',partyId:'old-p',categoryId:'old-c',type:'income',amount:7}]);
  rt.write('parties',[{id:'old-p',name:'Original'}]);rt.write('categories',[{id:'old-c',name:'Original category',type:'income'}]);
  rt.write('moduleRecords',[]);rt.write('customModules',[]);rt.write('loanForms',[]);rt.write('guarantorChangeForms',[]);assert.equal(lf.storage.persistAll(),true);
  const keys=[S.entries,S.parties,S.categories,S.logo,S.reportCols,S.users,S.messages,S.moduleRecords,S.customModules,S.accounts,S.loanForms,S.loanPlans,S.loanTerms,S.guarantorChangeForms,S.guarantorTerms,S.loanTombstones,'fm_section_kinds_v1','fm_entry_view_default_v1'];
  const take=()=>keys.map(k=>w.localStorage.getItem(k));const baseline=take();
  const full={backupRole:'admin',entries:[{id:'new-e',date:'2026-01-01',partyId:'new-p',categoryId:'new-c',type:'expense',amount:900}],parties:[{id:'new-p',name:'New'}],categories:[{id:'new-c',name:'New category',type:'expense'}],users:[],messages:[],moduleRecords:[],customModules:[],loanForms:[],guarantorChangeForms:[],sectionKinds:[{id:'test',name:'Test'}],accounts:[{id:'new-c',name:'New category',type:'expense',mode:'type'}],entryViewDefault:'flat'};
  let input, reader; const createEl=d.createElement.bind(d);d.createElement=function(tag,...args){let el=createEl(tag,...args);if(tag==='input'){input=el;el.click=()=>{};}return el;};w.FileReader=function(){reader=this;this.readAsText=()=>{};};
  const orig=w.Storage.prototype.setItem;let failKey='',armed=false;
  w.Storage.prototype.setItem=function(k,v){if(armed&&k===failKey){armed=false;throw new w.DOMException('quota','QuotaExceededError');}return orig.call(this,k,v);};
  const events=[];w.eval('LedgerEvents').on('data:changed',()=>events.push('changed'));
  for(const key of [S.entries,S.parties,S.categories,S.logo,S.reportCols,S.users,S.messages,S.moduleRecords,S.customModules,S.loanForms,S.loanPlans,S.loanTerms,S.guarantorChangeForms,S.guarantorTerms,S.loanTombstones,S.accounts,'fm_section_kinds_v1','fm_entry_view_default_v1']){
   failKey=key;armed=true;events.length=0;lf.cloud.cloudRestore();input.onchange({target:{files:[{}]}});await reader.onload({target:{result:JSON.stringify(full)}});
   assert.equal(armed,false,'injection reached '+key);assert.deepEqual(take(),baseline,'all persisted keys restored after failure at '+key);
   assert.equal(rt.read('entries')[0].id,'old-e');assert.equal(rt.read('parties')[0].id,'old-p');assert.equal(rt.read('categories')[0].id,'old-c');
   assert.equal(w.localStorage.getItem('fm_restore_rollback_v1'),null);assert.equal(events.length,0,'failed restore must not announce changes');
  }
  failKey='fm_restore_rollback_v1';armed=true;lf.cloud.cloudRestore();input.onchange({target:{files:[{}]}});await reader.onload({target:{result:JSON.stringify(full)}});
  assert.deepEqual(take(),baseline,'journal quota failure aborts before mutation');assert.equal(rt.read('entries')[0].id,'old-e');
  w.Storage.prototype.setItem=orig;
  let unavailable=false;w.Storage.prototype.setItem=function(k,v){if(unavailable || k===S.parties){unavailable=true;throw new w.DOMException('storage unavailable','SecurityError');}return orig.call(this,k,v);};
  lf.cloud.cloudRestore();input.onchange({target:{files:[{}]}});await reader.onload({target:{result:JSON.stringify(full)}});
  assert.equal(w.__aymRestoreRecoveryBlocked,true,'unrecoverable storage fails closed');assert.equal(rt.read('currentSession'),null);
  assert.ok(w.localStorage.getItem('fm_restore_rollback_v1'),'journal retained for recovery');
  const partial=keys.map(k=>w.localStorage.getItem(k)), pendingJournal=w.localStorage.getItem('fm_restore_rollback_v1');
  const locked=create(win=>{keys.forEach((k,i)=>{if(partial[i]!==null)win.localStorage.setItem(k,partial[i]);});win.localStorage.setItem('fm_restore_rollback_v1',pendingJournal);win.Storage.prototype.setItem=function(){throw new win.DOMException('blocked','SecurityError');};});
  try {await wait(100);assert.equal(locked.window.__aymRestoreRecoveryBlocked,true);assert.ok(locked.window.localStorage.getItem('fm_restore_rollback_v1'));assert.ok(locked.window.document.querySelector('.aym-restore-recovery-overlay'),'blocked startup must show the stylesheet-backed recovery notice');}finally{locked.window.close();}
  const resumed=create(win=>{keys.forEach((k,i)=>{if(partial[i]!==null)win.localStorage.setItem(k,partial[i]);});win.localStorage.setItem('fm_restore_rollback_v1',pendingJournal);});
  try {await wait(100);assert.equal(resumed.window.__aymRestoreRecoveryBlocked,true);
   const availableLocks=resumed.window.navigator.locks;
   resumed.window.navigator.locks={request:async(name,options,fn)=>fn(null)};
   assert.equal(await resumed.window.aymRecoverInterruptedRestore(),false,'recovery must not run while another restore holds the lock');
   assert.equal(resumed.window.localStorage.getItem('fm_restore_rollback_v1'),pendingJournal,'blocked recovery must not remove the journal');
   assert.deepEqual(keys.map(k=>resumed.window.localStorage.getItem(k)),partial,'blocked recovery must not modify partial data');
   resumed.window.navigator.locks=availableLocks;
   assert.equal(await resumed.window.aymRecoverInterruptedRestore(),true);assert.equal(JSON.parse(resumed.window.localStorage.getItem(S.entries))[0].id,'old-e','later startup recovers original entries');assert.equal(JSON.parse(resumed.window.localStorage.getItem(S.parties))[0].id,'old-p');assert.equal(resumed.window.localStorage.getItem('fm_restore_rollback_v1'),null);assert.equal(resumed.window.__aymRestoreRecoveryBlocked,false);}finally{resumed.window.close();}
  w.Storage.prototype.setItem=orig;
  console.log('PASS: injected failures at restore write points roll back local data and emit no change');
  const journal=JSON.stringify({values:keys.map((k,i)=>[k,baseline[i]])});
  const oldRaw=baseline[0];
  const second=create(win=>{keys.forEach((k,i)=>{if(baseline[i]!==null)win.localStorage.setItem(k,baseline[i]);});win.localStorage.setItem(keys[0],'[]');win.localStorage.setItem('fm_restore_rollback_v1',journal);});
  try {await wait(100);assert.equal(second.window.__aymRestoreRecoveryBlocked,true);assert.equal(await second.window.aymRecoverInterruptedRestore(),true);assert.equal(second.window.localStorage.getItem(keys[0]),oldRaw,'explicit recovery restores interrupted restore');assert.equal(second.window.localStorage.getItem('fm_restore_rollback_v1'),null);}finally{second.window.close();}
  console.log('PASS: unfinished journal blocks startup until explicit recovery');
 }finally{w.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
