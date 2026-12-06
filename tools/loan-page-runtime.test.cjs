'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require('jsdom');
const resource = require('./local-resource-loader.cjs');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const vc = new VirtualConsole();
  const dom = new JSDOM(fs.readFileSync('site/index.html','utf8'), {
    url:'https://example.invalid/aym.modasa/index.html', runScripts:'dangerously', resources:resource('site'), pretendToBeVisual:true, virtualConsole:vc,
    beforeParse(w) { w.matchMedia = () => ({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}}); }
  });
  const w = dom.window, d = w.document;
  try {
    await wait(1500);
    const rt = w.LedgerRuntime;
    rt.write('parties',[{id:'p1',name:'Same',mobile:''},{id:'p2',name:'Same',mobile:''}]);
    rt.write('loanForms',[
      {id:'one',comNo:'ONE',partyId:'p1',borrowerName:'Same',submittedBy:'u1',status:'draft'},
      {id:'two',comNo:'TWO',partyId:'p2',borrowerName:'Same',submittedBy:'u2',status:'pending'},
      {id:'unowned',comNo:'UNKNOWN',borrowerName:'Same',status:'draft'}
    ]);
    rt.write('currentSession',{role:'party',partyId:'p1',userId:'u1'});
    w.renderLoanFormsList();
    assert.match(d.getElementById('loanFormsTbody').textContent,/ONE/);
    assert.doesNotMatch(d.getElementById('loanFormsTbody').textContent,/TWO|UNKNOWN/);
    w.openLoanFormById('two');
    assert.equal(d.getElementById('loanFormEditorView').style.display,'none');
    rt.write('currentSession',{role:'viewer',partyId:'p1',userId:'u1'});
    w.localStorage.setItem('fm_role_perms_v2',JSON.stringify({viewer:{'loan.view.all':0,'loan.approve':0}}));
    w.renderLoanFormsList(); assert.doesNotMatch(d.getElementById('loanFormsTbody').textContent,/TWO|UNKNOWN/);
    w.localStorage.setItem('fm_role_perms_v2',JSON.stringify({viewer:{'loan.view.all':1}}));
    w.renderLoanFormsList(); assert.match(d.getElementById('loanFormsTbody').textContent,/TWO/);
    rt.write('currentSession',{role:'party',partyId:'p1',userId:'u1'});
    w.startNewLoanForm();
    d.getElementById('lfBorrowerName').value='Other';
    w.saveLoanFormDraft();
    assert.equal(rt.read('loanForms').length,3);
    const plan=d.querySelector('#loanPlansTbody tr[tabindex="0"]');
    assert.ok(plan);
    plan.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    assert.ok(plan.classList.contains('selected'));
    w.backToLoanFormList();
    rt.write('currentSession',{role:'admin',userId:'admin'});
    rt.write('loanForms',[{id:'accepted',comNo:'A',partyId:'p1',borrowerName:'Same',status:'accepted',planIdx:-1,guarantors:[]}]);
    w.openLoanFormById('accepted');
    assert.equal(d.getElementById('btnLoanSaveDraft').style.display,'none');
    w.saveLoanFormDraft();
    assert.equal(rt.read('loanForms')[0].status,'accepted');
    d.getElementById('lfBorrowerName').value='Changed';
    w.submitLoanForm();
    assert.equal(rt.read('loanForms')[0].borrowerName,'Same');
    // Simulate the approved-cloud-row → ledger boundary in an isolated DOM.
    w.eval(fs.readFileSync('site/party-requests.js','utf8'));
    const plans=rt.read('LOAN_PLANS');
    assert.ok(plans.length > 1);
    const row={id:'cloud-1',form_type:'loan_application',status:'approved',party_ref:'p1',party_name:'Same',payload:{amount:plans[0].amount,date:'2026-01-01',form_data:{planIdx:1},applicant_name:'wrong name'}};
    const built=w.aymprLoanFormFromApplication(row);
    assert.equal(built.borrowerName,'Same'); assert.equal(built.planIdx,0);
    rt.write('loanForms',[{id:'local-draft',cloudFormId:'cloud-1',status:'draft'}]); rt.write('entries',[]); rt.write('moduleRecords',[]);
    assert.equal(w.aymprBookedLoanFor('cloud-1'), null);
    rt.write('loanForms',[]);
    const result=w.aymApplyPartyForm(row);
    assert.equal(result.ok,true, JSON.stringify(result));
    assert.equal(rt.read('entries').length,1);
    assert.equal(rt.read('moduleRecords').length,1);
    assert.equal(rt.read('loanForms')[0].partyId,'p1');
    assert.equal(rt.read('loanForms')[0].amount,plans[0].amount);
    assert.equal(w.aymApplyPartyForm(row).error,'already');
    const missing={...row,id:'cloud-2',party_ref:'missing'};
    assert.equal(w.aymApplyPartyForm(missing).error,'no_party');
    assert.equal(rt.read('entries').length,1);
    console.log('PASS: scoped access, draft protection, offline booking, identity, slab and duplicate guards');
  } finally { w.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
