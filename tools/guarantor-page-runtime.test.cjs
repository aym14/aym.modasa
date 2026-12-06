'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {JSDOM,VirtualConsole} = require('jsdom');
const resource = require('./local-resource-loader.cjs');
const wait = ms => new Promise(r=>setTimeout(r,ms));
(async () => {
 const dom = new JSDOM(fs.readFileSync('site/index.html','utf8'),{url:'https://example.invalid/aym.modasa/index.html',runScripts:'dangerously',resources:resource('site'),pretendToBeVisual:true,virtualConsole:new VirtualConsole(),beforeParse(w){w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});w.scrollTo=()=>{};}});
 const w=dom.window,d=w.document;
 try {
  await wait(4500); const rt=w.LedgerRuntime;
  rt.write('parties',[{id:'p1',name:'Same'}, {id:'p2',name:'Same'}]);
  rt.write('moduleRecords',[{id:'r1',partyId:'p1',amount:100,totalInstallments:2,installmentAmount:50,payments:[],date:'2026-01-01'}, {id:'r2',partyId:'p2',amount:100,totalInstallments:2,installmentAmount:50,payments:[],date:'2026-01-01'}]);
  rt.write('guarantorChangeForms',[{id:'g1',comNo:'FORM-ONE',loanRecordId:'r1',submittedBy:'u1',applicantName:'Same',oldGuarantors:[],newGuarantors:[]},{id:'g2',comNo:'FORM-TWO',loanRecordId:'r2',submittedBy:'u2',applicantName:'Same',oldGuarantors:[],newGuarantors:[]}]);
  rt.write('currentSession',{role:'party',userId:'u1',partyId:'p1'}); w.renderGcFormList();
  assert.match(d.getElementById('gcTbody').textContent,/FORM-ONE/); assert.doesNotMatch(d.getElementById('gcTbody').textContent,/FORM-TWO/);
  w.openGuarantorChangeForm('g2'); assert.equal(d.getElementById('gcEditorView').style.display,'none');
  w.openGuarantorChangeForm('g1'); assert.notEqual(d.getElementById('gcEditorView').style.display,'none');
  rt.read('guarantorChangeForms')[0].status='rejected';
  d.getElementById('gcReason').value='edited but invalid'; w.saveGuarantorChangeForm();
  assert.equal(rt.read('guarantorChangeForms')[0].status,'rejected', 'failed save must not resubmit');
  assert.notEqual(rt.read('guarantorChangeForms')[0].reason,'edited but invalid');
  w.backToGcList(); rt.write('currentSession',{role:'viewer'}); w.renderGcFormList();
  assert.doesNotMatch(d.getElementById('gcTbody').textContent,/FORM-ONE|FORM-TWO/);
  rt.write('currentSession',{role:'admin',userId:'admin'}); w.renderGcFormList();
  assert.match(d.getElementById('gcTbody').textContent,/FORM-ONE/); assert.match(d.getElementById('gcTbody').textContent,/FORM-TWO/);
  // Admin approval updates only checked slots and rejects stale requests.
  rt.write('parties',[{id:'p1',name:'Same'},{id:'p2',name:'Same'},{id:'o1',name:'Old One'},{id:'o2',name:'Old Two'},{id:'n1',name:'New One'}]);
  rt.write('loanForms',[{id:'lf1',moduleRecordId:'r1',guarantors:[{name:'Old One',partyId:'o1'},{name:'Old Two',partyId:'o2'}]}]);
  rt.write('guarantorChangeForms',[{id:'change1',loanRecordId:'r1',status:'pending',oldGuarantors:[{name:'Old One',replace:false},{name:'Old Two',replace:true}],newGuarantors:[{name:'New One'}]}]);
  w.confirm=()=>true;
  w.approveGcById('change1');
  assert.deepEqual(Array.from(rt.read('loanForms')[0].guarantors,g=>g.name),['Old One','New One']);
  assert.deepEqual(Array.from(rt.read('moduleRecords')[0].guarantors,g=>g.name),['Old One','New One']);
  assert.equal(rt.read('guarantorChangeForms')[0].status,'approved');
  rt.read('guarantorChangeForms').push({id:'stale',loanRecordId:'r1',status:'pending',oldGuarantors:[{name:'Old One',replace:false},{name:'Old Two',replace:true}],newGuarantors:[{name:'New One'}]});
  w.approveGcById('stale');
  assert.equal(rt.read('guarantorChangeForms')[1].status,'pending');
  rt.read('parties').push({id:'n2',name:'New One'});
  rt.read('guarantorChangeForms').push({id:'ambiguous',loanRecordId:'r1',status:'pending',oldGuarantors:[{name:'Old One',replace:true},{name:'New One',replace:false}],newGuarantors:[{name:'New One'}]});
  w.approveGcById('ambiguous');
  assert.equal(rt.read('guarantorChangeForms')[2].status,'pending', 'ambiguous member identity must not be applied');
  assert.deepEqual(Array.from(rt.read('loanForms')[0].guarantors,g=>g.name),['Old One','New One']);
  // Exercise the actual Cloud Party sender before its review/send step.
  rt.write('currentSession',{role:'party',userId:'u1',partyId:'p1'});
  let sent = 0;
  w.AYMPO = {submitPartyForm(){ sent++; return Promise.resolve({}); }};
  const base = {loanRecordId:'r1',comNo:'GC1',applicantName:'Same',reason:'change',oldGuarantors:[{name:'Old One',replace:true},{name:'Old Two',replace:true}],newGuarantors:[{name:'New One'},{name:'New Two'}]};
  const reject = async (form, pattern) => {
    w.collectGcFormFromUI=()=>form;
    await assert.rejects(w.aymprSendGuarantorChange(), pattern);
    assert.equal(sent,0);
  };
  await reject({...base,loanRecordId:'r2'}, /લોન/);
  await reject({...base,loanRecordId:''}, /લોન/);
  await reject({...base,newGuarantors:[{name:'New One'}]}, /દરેક જૂના/);
  await reject({...base,newGuarantors:[{name:'New One'},{name:'new one'}]}, /બે વાર/);
  await reject({...base,newGuarantors:[{name:'Same'},{name:'New Two'}]}, /લોન લેનાર/);
  await reject({...base,reason:'x'}, /કારણ/);
  w.__aymAvailGcFilter='unavail'; w.renderAvailableGuarantorsView();
  assert.doesNotMatch(d.getElementById('availGcResults').textContent,/No fully available parties/);
  console.log('PASS: guarantor form identity, scoped list, direct access and invalid-edit isolation');
 } finally {w.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
