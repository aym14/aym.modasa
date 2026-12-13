#!/usr/bin/env node
/* Registration-only UI rules: no password-reset shortcut inside a new registration,
   E+H navigation owns going back/closing, and the e-mail OTP resend remains available. */
'use strict';
const fs=require('fs');
const path=require('path');
const {JSDOM,VirtualConsole}=require('jsdom');
const root=path.resolve(__dirname,'..');
const js=fs.readFileSync(path.join(root,'party-mobile-email-login.js'),'utf8');
const test=(name,ok)=>{if(!ok){console.error('FAIL: '+name);process.exitCode=1;}else console.log('ok: '+name);};

const from=(a,b)=>js.slice(js.indexOf(a),js.indexOf(b,js.indexOf(a)));
const mobile=from('function startRegistrationFlow','/* One number, several Party records');
const chooser=from('function renderPartyChooser','async function verifyRegistrationMobile');
const form=from('function renderRegistrationFormStep','function validBirthDate');
const otp=from('function renderRegistrationPasswordStep','async function completeRegistrationStep');

test('registration step 1 hides reset link and has only the mobile verification primary action',
  /setBtn\)setBtn\.hidden=true/.test(mobile)&&/setActions\(root,''\)/.test(mobile)&&/registrationStage\(root,'mobile'\)/.test(mobile));
test('ambiguous-record step uses per-record choices; no extra reset or back action',
  /registrationStage\(root,'choose'\)/.test(chooser)&&/main\)main\.hidden=true/.test(chooser)&&/setBtn\)setBtn\.hidden=true/.test(chooser));
test('form step has only its submit action; back is in the header',
  /registrationStage\(root,'form'\)/.test(form)&&/setBtn\)setBtn\.hidden=true/.test(form)&&/setActions\(root,''\)/.test(form));
test('OTP step keeps resend and uses header-back instead of an extra edit link',
  /regBtn\.textContent='OTP ફરી મોકલો'/.test(otp)&&/setBtn\)setBtn\.hidden=true/.test(otp)&&/setActions\(root,'reg'\)/.test(otp));
test('E+H header always provides back, progress dots, close and Esc/phone-back hint',
  /data-reg-back/.test(js)&&/data-reg-close/.test(js)&&/reg-dots/.test(js)&&/reg-foot-hint/.test(js)&&/Escape/.test(js)&&/popstate/.test(js));
test('phone/browser back is intercepted before the application view-history handler',
  /addEventListener\('popstate',registrationPopstate,true\)/.test(js)&&/event\.stopImmediatePropagation\(\)/.test(js));
test('already-registered response points to login-card recovery',
  (js.match(/party_already_registered:'[^']*પાસવર્ડ ભૂલાયો\?/g)||[]).length>=2);

async function browserProbe(){
  const html=fs.readFileSync(path.join(root,'site','index.html'),'utf8');
  const runtime=fs.readFileSync(path.join(root,'site','party-mobile-email-login.js'),'utf8');
  const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.invalid/aym.modasa/',virtualConsole:new VirtualConsole()});
  const w=dom.window,d=w.document;
  w.fetch=async function(url,options){
    if(String(url).indexOf('licensing-config.json')!==-1)return {ok:true,json:async function(){return {supabaseUrl:'https://demo.supabase.co',publishableKey:'test-key'};}};
    const body=JSON.parse(options&&options.body||'{}');
    if(body.action==='verify_mobile'&&!body.party_ref)return {ok:true,status:200,json:async function(){return {status:'choose',candidates:[{party_ref:'party-a',name:'FIRST PARTY',fatherName:'FATHER',email:'f***@mail.com'},{party_ref:'party-b',name:'SECOND PARTY',fatherName:'DAD',email:'s***@mail.com'}]};}};
    if(body.action==='verify_mobile')return {ok:true,status:200,json:async function(){return {status:'eligible',party_ref:body.party_ref,party:{ref:body.party_ref,name:'FIRST PARTY',fatherName:'FATHER',email:'f***@mail.com'}};}};
    throw new Error('unexpected network call: '+body.action);
  };
  const check=(ok,message)=>{if(!ok)throw new Error(message);};
  const wait=()=>new Promise(resolve=>setTimeout(resolve,45));
  try{
    w.eval(runtime);
    w.AYMPartyPasswordLogin.register('');
    const overlay=()=>d.getElementById('aymMobileEmailOtpOverlay');
    check(!!overlay()?.querySelector('.card[data-reg-flow="1"] .reg-head'),'E+H registration header missing');
    check(overlay().querySelector('[data-set]').hidden,'password recovery link is visible in registration');
    let appPopstate=false;w.addEventListener('popstate',()=>{appPopstate=true;});
    overlay().querySelector('#aymRegMobile').value='9016674770';
    overlay().querySelector('[data-main]').click();await wait();
    check(overlay().querySelectorAll('[data-pick]').length===2,'ambiguous-record chooser did not appear');
    overlay().querySelector('[data-pick]').click();await wait();
    check(!!overlay().querySelector('#aymRegEmail'),'registration form did not appear after choosing a record');
    overlay().querySelector('#aymRegName').value='Saved Name';
    overlay().querySelector('.reg-head [data-reg-back]').click();await wait();
    check(overlay().querySelectorAll('[data-pick]').length===2,'browser back did not restore the chooser');
    check(!appPopstate,'registration back leaked to the app history listener');
    overlay().querySelector('[data-pick]').click();await wait();
    check(overlay().querySelector('#aymRegName').value==='Saved Name','draft values were lost while going back and reselecting the same record');
    overlay().querySelector('.reg-head [data-reg-close]').click();await wait();
    check(!overlay(),'✕ did not close the registration card');
    check(!appPopstate,'closing the registration history entries leaked into app navigation');
  }finally{dom.window.close();}
}

browserProbe().then(()=>{
  console.log('PASS: Party Registration exposes only necessary options; browser-back, draft persistence and close work');
}).catch(error=>{
  console.error('FAIL: Party Registration runtime — '+error.message);
  process.exitCode=1;
});
