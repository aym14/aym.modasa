/* Party mobile-first self-registration, email OTP verification, and separate Party password login. */
(function(){
  'use strict';
  var overlayId='aymMobileEmailOtpOverlay';
  var suppressRegistrationPop=false;
  var state={mobile:'',email:'',config:null,emailSession:null,regForm:null,partyRef:'',regCandidates:[],regNav:null};
  function partyAuthPeek(){
    try{if(typeof window.aymPartyAuthPeek==='function')return window.aymPartyAuthPeek();}catch(e){}
    var value=null,raw=null;
    try{raw=sessionStorage.getItem('aym_phone_auth_v1');value=raw===null?null:JSON.parse(raw);}catch(e){return null;}
    if(value)return value;
    try{raw=localStorage.getItem('aym_phone_auth_v1');value=raw===null?null:JSON.parse(raw);}catch(e){return null;}
    return value;
  }
  function partyAuthRead(){
    try{if(typeof window.aymPartyAuthRead==='function')return window.aymPartyAuthRead();}catch(e){}
    var value=null;try{value=JSON.parse(sessionStorage.getItem('aym_phone_auth_v1')||'null');}catch(e){}
    if(value){try{localStorage.removeItem('aym_phone_auth_v1');}catch(e){}return value;}
    try{value=JSON.parse(localStorage.getItem('aym_phone_auth_v1')||'null');if(value){sessionStorage.setItem('aym_phone_auth_v1',JSON.stringify(value));localStorage.removeItem('aym_phone_auth_v1');return value;}}catch(e){}
    return null;
  }
  function partyAuthWrite(value){
    try{if(typeof window.aymPartyAuthWrite==='function')return window.aymPartyAuthWrite(value);}catch(e){}
    try{sessionStorage.setItem('aym_phone_auth_v1',JSON.stringify(value));localStorage.removeItem('aym_phone_auth_v1');return true;}catch(e){return false;}
  }
  function storageValue(storage,key){
    try{return {ok:true,value:storage.getItem(key)};}catch(e){return {ok:false,value:null};}
  }
  function areaValue(area,key){try{return storageValue(window[area],key);}catch(e){return {ok:false,value:null};}}
  function restoreStorageValue(storage,key,saved){
    /* An unreadable snapshot is not proof that rollback restored the prior
       session. Report that honestly; never claim success by leaving it alone. */
    if(!saved||!saved.ok)return false;
    try{
      if(saved.value===null)storage.removeItem(key);else storage.setItem(key,saved.value);
      var actual=storage.getItem(key);
      return actual===saved.value;
    }catch(e){return false;}
  }
  function restoreAreaValue(area,key,saved){try{return restoreStorageValue(window[area],key,saved);}catch(e){return false;}}
  function copyHandoffValue(value){try{return value===undefined?undefined:JSON.parse(JSON.stringify(value));}catch(e){return value;}}
  function partyHandoffSnapshot(){
    var snapshot={
      ok:true,
      tabAuth:areaValue('sessionStorage','aym_phone_auth_v1'),
      localAuth:areaValue('localStorage','aym_phone_auth_v1'),
      door:areaValue('localStorage','aym_login_door_v1'),
      ledgerSession:areaValue('localStorage','fm_session_v1'),
      supabaseSession:areaValue('localStorage','aym_supabase_ledger_session_v1'),
      partyFlag:window.aymPartyReadOnlyCloud,
      transitionBlocked:window.__aymSessionTransitionBlocked===true,
      supabaseAuth:copyHandoffValue(window.aymSupabaseLedgerAuth),
      supabaseAuthorized:window.aymSupabaseCloudAuthorized
    };
    ['tabAuth','localAuth','door','ledgerSession','supabaseSession'].forEach(function(k){if(!snapshot[k].ok)snapshot.ok=false;});
    return snapshot;
  }
  function restorePartyHandoff(snapshot){
    if(!snapshot)return false;
    var ok=snapshot.ok!==false;
    ok=restoreAreaValue('sessionStorage','aym_phone_auth_v1',snapshot.tabAuth)&&ok;
    ok=restoreAreaValue('localStorage','aym_phone_auth_v1',snapshot.localAuth)&&ok;
    ok=restoreAreaValue('localStorage','aym_login_door_v1',snapshot.door)&&ok;
    ok=restoreAreaValue('localStorage','fm_session_v1',snapshot.ledgerSession)&&ok;
    ok=restoreAreaValue('localStorage','aym_supabase_ledger_session_v1',snapshot.supabaseSession)&&ok;
    window.aymSupabaseLedgerAuth=copyHandoffValue(snapshot.supabaseAuth);
    window.aymSupabaseCloudAuthorized=snapshot.supabaseAuthorized;
    window.aymPartyReadOnlyCloud=snapshot.partyFlag;
    window.__aymSessionTransitionBlocked=snapshot.transitionBlocked===true;
    /* Restoring an old false value after a failed rollback would reopen the
       generic providers over an uncertain mixture of identities. */
    if(!ok)window.__aymSessionTransitionBlocked=true;
    return ok;
  }

  function cfg(){
    var saved={};try{saved=JSON.parse(localStorage.getItem('aym_license_config_v1')||'{}')||{};}catch(_){}
    return fetch('./licensing-config.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():{};}).catch(function(){return {};}).then(function(b){
      var url=String(saved.supabaseUrl||(b||{}).supabaseUrl||'https://ixpigzyecddpzxkedlso.supabase.co').replace(/\/+$/,'');
      var key=String(saved.publishableKey||(b||{}).publishableKey||'');
      if(!key)throw new Error('Supabase publishable key is not configured.');
      return {url:url,key:key};
    });
  }
  function esc(value){return String(value||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function norm(value){var d=String(value||'').replace(/\D/g,'');return d.length>=10?d.slice(-10):'';}
  function loginText(en,gu,hi){var lang='en';try{lang=localStorage.getItem('aym_lang_v1')||'en';}catch(_){}return lang==='gu'?gu:(lang==='hi'?hi:en);}
  function remove(){var e=document.getElementById(overlayId);if(e)e.remove();}
  function retranslate(root){
    try{if(typeof window.aymRetranslate==='function')window.aymRetranslate(root||document.getElementById(overlayId));}catch(_){}
  }
  function overlayCss(){
    var s='#'+overlayId;
    return '<style>'+s+'{position:fixed;inset:0;z-index:2147483000;background:#10201f99;display:grid;place-items:center;padding:16px;font-size:15px;font-family:var(--font,system-ui,sans-serif);line-height:1.55;color:#24332f}'+s+' .card{box-sizing:border-box;width:min(480px,100%);max-height:92vh;overflow-y:auto;background:var(--white,#f7faf8);border:1px solid var(--line-soft,rgba(0,0,0,.09));border-radius:var(--radius,18px);padding:22px;box-shadow:var(--elev-3,0 18px 44px -10px rgba(0,0,0,.45))}'+s+' h2{margin:0 0 8px;font-size:1.22rem}'+s+' p{line-height:1.5;color:#5b6b64;margin:6px 0}'+s+' label{display:block;font-weight:700;margin:11px 0 5px;font-size:14px}'+s+' input,'+s+' textarea{box-sizing:border-box;width:100%;padding:11px 12px;min-height:44px;border:1px solid var(--line-input,#75908a);border-radius:var(--radius-sm,10px);background:var(--white,#fff);font:inherit;transition:border-color .17s cubic-bezier(.2,.7,.3,1),box-shadow .17s cubic-bezier(.2,.7,.3,1)}'+s+' textarea{min-height:66px;resize:vertical}'+s+' .actions{display:flex;gap:9px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap;align-items:center}'+s+' button{border:0;border-radius:var(--radius-sm,10px);padding:11px 15px;min-height:44px;font-weight:750;cursor:pointer;background:#087f70;color:white;font:inherit;touch-action:manipulation;transition:background-color .17s cubic-bezier(.2,.7,.3,1),box-shadow .17s cubic-bezier(.2,.7,.3,1),transform .17s cubic-bezier(.2,.7,.3,1)}'+s+' button.secondary{background:#e7eeea;color:#263b34}'+s+' button.link{background:transparent;color:#04665a;text-decoration:underline;padding:6px 4px;font-size:14px}'+s+' button.link.party-login-email-door{padding-left:0}'+s+' button:disabled{opacity:.55;cursor:wait;box-shadow:none;transform:none;filter:saturate(.55)}'+s+' .error{color:#a33131;min-height:1.4em;margin-top:8px;overflow-wrap:anywhere;font-weight:600}'+s+' .error.is-success{color:#087f70}'+s+' .note{font-size:13px}'+s+' .step-pill{display:inline-block;background:#e0f2ef;color:#065f53;font-weight:800;font-size:12px;padding:4px 10px;border-radius:999px;margin-bottom:8px}'+s+' .verified-box{background:#e6f6f3;border:1px solid #b3e2d9;color:#0b5d51;padding:9px 12px;border-radius:10px;font-size:13.5px;font-weight:700;margin:8px 0}'+s+' button:hover{background:#067063}'+s+' button.secondary:hover{background:#d9e6e0}'+s+' button.link:hover{color:#035148;text-decoration:none}'+s+' button:active{transform:translateY(1px) scale(.99)}'+s+' input:focus,'+s+' textarea:focus{outline:none;border-color:#087f70;box-shadow:0 0 0 3px rgba(8,127,112,.16)}'+s+' button:focus-visible,'+s+' input:focus-visible,'+s+' textarea:focus-visible,'+s+' a:focus-visible{outline:2px solid #087f70;outline-offset:2px}@media (hover:hover){'+s+' button:hover{transform:translateY(-1px);box-shadow:0 4px 14px rgba(4,80,70,.26)}}@media (prefers-reduced-motion:reduce){'+s+' button,'+s+' button:hover,'+s+' input,'+s+' textarea{transition:none !important;transform:none !important}}'+RESET_CSS+ACTION_CSS+REG_CSS+'</style>';
  }
  /* દરેક પગથિયે ફક્ત એનાં જ બટન (v1.2.183 — વિકલ્પ D).
     કાર્ડમાં ચારેય બટન હંમેશા DOM માં રહે, પણ `.actions` માં દેખાય ફક્ત ત્રણ:
     ડાબે “બંધ કરો”, વચ્ચે એ પગથિયાનું એક ગૌણ વિકલ્પ (લિંક તરીકે), નીચે પૂરી પહોળાઈમાં
     મુખ્ય બટન. પહેલાં ચારેય એક જ લીટીમાં જમણે ગોઠવાતાં અને ભીડ થતાં મુખ્ય બટન નીચે પડીને
     અડધી પહોળાઈ લેતું — સ્ક્રીનશોટમાં એ જ દેખાયું હતું. */
  var RESET_CSS = [
    '#' + overlayId + ' .card[data-reset-flow="1"]{padding:18px 22px 22px}',
    '#' + overlayId + ' .card[data-reset-flow="1"] .reset-head{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:38px;margin:0 0 16px}',
    '#' + overlayId + ' .card[data-reset-flow="1"] .reset-back{border:0;background:transparent;color:#087064;padding:6px 0;font:inherit;font-weight:750;cursor:pointer;white-space:nowrap}',
    '#' + overlayId + ' .card[data-reset-flow="1"] .reset-dots{display:flex;align-items:center;justify-content:center;gap:7px;flex:1}',
    '#' + overlayId + ' .card[data-reset-flow="1"] .reset-dots i{display:block;width:8px;height:8px;border-radius:50%;background:#cbd8d2}',
    '#' + overlayId + ' .card[data-reset-flow="1"] .reset-dots i.done{background:#78b8aa}',
    '#' + overlayId + ' .card[data-reset-flow="1"] .reset-dots i.now{width:22px;border-radius:99px;background:#087f70}',
    '#' + overlayId + ' .card[data-reset-flow="1"] .reset-close{width:36px;height:36px;border:0;border-radius:9px;background:transparent;color:#314a41;font-size:25px;line-height:1;cursor:pointer}',
    '#' + overlayId + ' .card[data-reset-flow="1"] .reset-close:hover{background:#e7eeea}',
    '#' + overlayId + ' .card[data-reset-flow="1"] .step-wrap{margin-bottom:8px}',
    '#' + overlayId + ' .card[data-reset-flow="1"] .actions{display:flex;flex-direction:column;align-items:stretch;gap:6px}',
    '#' + overlayId + ' .card[data-reset-flow="1"] .actions [data-cancel]{display:none}',
    '#' + overlayId + ' .card[data-reset-flow="1"] .actions [data-main]{order:2;width:100%;min-width:0;flex:1 1 100%}',
    '#' + overlayId + ' .card[data-reset-flow="1"] .actions [data-action][data-active="1"]{order:1;align-self:flex-start}',
    '@media (max-width:520px){#' + overlayId + ' .card[data-reset-flow="1"]{padding:16px!important} #' + overlayId + ' .card[data-reset-flow="1"] .actions [data-main]{width:100%}}'
  ].join('');
  var ACTION_CSS = [
    '.actions button[data-action]{display:none}',
    '.actions button[data-cancel]{display:inline-flex;margin-right:auto;order:1}',
    '.actions button[data-main]{display:inline-flex;order:3;min-width:min(100%,240px);justify-content:center;text-align:center}',
    '.actions button[data-action][data-active="1"]{display:inline-flex;order:2;background:transparent;color:#04665a;text-decoration:underline;padding:6px 4px;font-size:14px;min-height:36px;font-weight:700}',
    '.actions button[data-action][data-active="1"]:hover{background:transparent;color:#035148;text-decoration:none;box-shadow:none}',
    '@media (max-width:520px){.actions button[data-main]{width:100%;flex:1 1 100%}}'
  ].map(function (rule) { return '#' + overlayId + ' ' + rule; }).join('');
  var REG_CSS = [
    '#' + overlayId + ' .card[data-reg-flow="1"]{padding-top:14px}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .step-wrap{display:none}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .reg-head{display:flex;align-items:center;gap:8px;margin:0 0 10px;min-height:36px}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .reg-back{border:0;border-radius:8px;background:transparent;color:#087064;padding:6px 8px;font:inherit;font-size:13px;font-weight:750;line-height:1.2;cursor:pointer;white-space:nowrap}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .reg-back:hover,' + '#' + overlayId + ' .card[data-reg-flow="1"] .reg-close:hover{background:#e7eeea}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .reg-dots{display:flex;justify-content:center;align-items:center;gap:6px;flex:1}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .reg-dots i{display:block;width:7px;height:7px;border-radius:99px;background:#cbd8d2}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .reg-dots i.done{background:#7fbdb0}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .reg-dots i.now{width:18px;background:#087f70}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .reg-close{width:35px;height:35px;border:0;border-radius:9px;background:transparent;color:#314a41;font-size:19px;cursor:pointer}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .actions{display:flex;flex-direction:column;align-items:stretch;gap:4px}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .actions [data-cancel]{display:none}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .actions [hidden]{display:none!important}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .actions [data-main]{order:2;width:100%;min-width:0;flex:1 1 100%}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .actions [data-action][data-active="1"]{order:1;align-self:flex-start}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .reg-foot-hint{margin:9px 0 0;text-align:center;color:#788780;font-size:11px}',
    '#' + overlayId + ' .card[data-reg-flow="1"] .reg-foot-hint kbd{font:inherit;background:#eef3f1;border-radius:4px;padding:1px 4px}'
  ].join('');
  /* બટન દેખાડવાનો એક જ રસ્તો — `hidden` થી નહીં, `data-active` થી. */
  function setActions(root, active) {
    if (!root) return;
    [].forEach.call(root.querySelectorAll('.actions [data-action]'), function (btn) {
      var on = btn.getAttribute('data-action') === active;
      if (on) btn.setAttribute('data-active', '1'); else btn.removeAttribute('data-active');
    });
    /* જૂના કોડમાં ક્યાંય `hidden` રહી ગયું હોય તો એ પણ ખોલી નાખો. */
    [].forEach.call(root.querySelectorAll('.actions [data-action]'), function (btn) {
      if (btn.hasAttribute('hidden') && btn.getAttribute('data-active') === '1') btn.removeAttribute('hidden');
    });
  }

  function shell(prefill){
    remove();
    var r=document.createElement('div');r.id=overlayId;
    r.innerHTML=overlayCss()+'<section class="card" role="dialog" aria-modal="true"><div class="step-wrap"></div><h2>મોબાઇલથી Party Login</h2><div class="fields"><p class="note">નોંધાયેલ મોબાઇલ અને Party પાસવર્ડથી લોગિન કરો. પાસવર્ડ Admin accountથી અલગ છે.</p><label for="aymMobile">મોબાઇલ નંબર</label><input id="aymMobile" type="tel" inputmode="numeric" autocomplete="tel" placeholder="10 અંકનો નંબર" value="'+esc(prefill)+'"><label for="aymPartyPassword">Party પાસવર્ડ</label><input id="aymPartyPassword" type="password" autocomplete="current-password" placeholder="તમારો Party પાસવર્ડ"></div><div class="error" aria-live="polite"></div><div class="actions"><button type="button" class="secondary" data-cancel>બંધ કરો</button><button type="button" class="link" data-action="reg" data-reg>નવું રજિસ્ટ્રેશન</button><button type="button" class="link" data-action="set" data-set>પાસવર્ડ ભૂલાયો?</button><button type="button" data-main>લોગિન કરો</button></div></section>';
    /* મોબાઇલ નંબર જ Partyની ઓળખ છે — એટલે ડિફૉલ્ટ દરવાજો મોબાઇલ + પાસવર્ડ. ઈમેલ
       ફક્ત તે Party માટે જરૂરી છે જે પોતાનો પાસવર્ડ ભૂલી ગયો હોય. */
    r.querySelector('h2').textContent='મોબાઇલથી Party Login';
    var partyPassword=r.querySelector('#aymPartyPassword');partyPassword.minLength=6;partyPassword.maxLength=128;
    var fields=r.querySelector('.fields');
    if(fields)fields.insertAdjacentHTML('beforeend','<button type="button" class="link party-login-email-door" data-email-door>ઈમેલથી લોગિન કરવું છે?</button>');
    r.addEventListener('click',function(e){if(e.target===r||e.target.closest('[data-cancel]')){if(state.regNav&&state.regNav.active&&state.regNav.root===r)closeRegistration(r,true);else remove();}});
    r.addEventListener('keydown',function(e){
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(state.regNav&&state.regNav.active&&state.regNav.root===r)closeRegistration(r,true);else remove();return;}
      if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey&&e.target&&e.target.tagName==='INPUT'){
        var main=r.querySelector('[data-main]');
        if(main&&!main.hidden&&!main.disabled){e.preventDefault();main.click();}
      }
    });
    document.body.appendChild(r);
    r.querySelector('[data-main]').onclick=function(){loginWithMobile(r,this);};
    r.querySelector('[data-set]').onclick=function(){startOtpFlow(r,'');};
    r.querySelector('[data-reg]').onclick=function(){startRegistrationFlow(r,'');};
    setActions(r,'reg');
    var emailDoor=r.querySelector('[data-email-door]');
    if(emailDoor)emailDoor.onclick=function(){emailDoorOverlay(r);};
    retranslate(r);
    setTimeout(function(){var el=r.querySelector('#aymMobile');if(el)el.focus();},30);
    return r;
  }
  /* ઈમેલ-થી-લોગિન એ ગૌણ રસ્તો છે. જૂનું ઈમેલ રાખનાર Party આમાંથી પોતાનું ખાતું ખોલી
     શકે છે; મોબાઇલ-ઓળખ વાળા Partyને એની જરૂર પડતી નથી. */
  function emailDoorOverlay(root){
    var card=root.querySelector('.card');if(!card)return;
    remove();
    var r=document.createElement('div');r.id=overlayId;
    r.innerHTML=overlayCss()+'<section class="card" role="dialog" aria-modal="true">'+
      '<div class="step-wrap"></div><h2>ઈમેલથી Party Login</h2>'+
      '<div class="fields">'+
      '<p class="note">જૂના ખાતામાં ઈમેલ નોંધાયેલો હોય તો એ ઈમેલ અને Party પાસવર્ડ લખો. Admin loginથી આ પાસવર્ડ અલગ છે.</p>'+
      '<label for="aymPartyEmail">નોંધાયેલ ઈમેલ</label>'+
      '<input id="aymPartyEmail" type="email" inputmode="email" autocomplete="username" placeholder="તમારો નોંધાયેલ ઈમેલ">'+
      '<label for="aymPartyEmailPassword">Party પાસવર્ડ</label>'+
      '<input id="aymPartyEmailPassword" type="password" autocomplete="current-password" placeholder="તમારો Party પાસવર્ડ">'+
      '</div><div class="error" aria-live="polite"></div>'+
      '<div class="actions">'+
      '<button type="button" class="secondary" data-cancel>બંધ કરો</button>'+
      '<button type="button" class="link" data-mobile-door>← મોબાઇલથી લોગિન</button>'+
      '<button type="button" data-main data-email-main>લોગિન કરો</button>'+
      '</div></section>';
    r.addEventListener('click',function(e){if(e.target===r||e.target.closest('[data-cancel]'))remove();});
    r.addEventListener('keydown',function(e){
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();remove();return;}
      if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey&&e.target&&e.target.tagName==='INPUT'){
        var main=r.querySelector('[data-email-main]');
        if(main&&!main.hidden&&!main.disabled){e.preventDefault();main.click();}
      }
    });
    document.body.appendChild(r);
    var mobDoor=r.querySelector('[data-mobile-door]');
    if(mobDoor)mobDoor.onclick=function(){shell(state.mobile||'');};
    r.querySelector('[data-email-main]').onclick=function(){
      var button=this,email=String(r.querySelector('#aymPartyEmail').value||'').trim().toLowerCase(),password=String(r.querySelector('#aymPartyEmailPassword').value||'');
      showError(r,'');
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){showError(r,'યોગ્ય નોંધાયેલ ઈમેલ નાખો.');return;}
      if(!password){showError(r,'તમારો Party પાસવર્ડ નાખો.');return;}
      state.mobile='';state.email=email;button.disabled=true;button.textContent='ચકાસાઈ રહ્યું છે…';retranslate(r);
      signIn(r,password).catch(function(e){
        var messages={invalid_party_credentials:'ઈમેલ અથવા પાસવર્ડ ખોટો છે, અથવા હજી રજિસ્ટ્રેશન બાકી છે.',too_many_attempts:'ઘણા પ્રયાસ થયા છે. 15 મિનિટ પછી પ્રયાસ કરો.',party_record_not_synced:'પાસવર્ડ સ્વીકારાયો, પણ Party રેકોર્ડ મળ્યો નથી. Adminએ Sync કરવું પડશે.',party_data_forbidden:'પાસવર્ડ સ્વીકારાયો, પણ Party data access મંજૂર નથી.',party_session_adoption_failed:'Party ખાતું ખોલી શકાયું નથી. ફરી પ્રયાસ કરો.'};
        showError(r,messages[e&&e.code]||(e&&e.status?'લોગિન સેવા ભૂલ ('+e.status+').':'સર્વર સાથે જોડાણ ન થયું.'));
        button.disabled=false;button.textContent='લોગિન કરો';retranslate(r);
      });
    };
    retranslate(r);
    setTimeout(function(){var el=r.querySelector('#aymPartyEmail');if(el)el.focus();},30);
  }

  /* મોબાઇલ + પાસવર્ડ — મુખ્ય દરવાજો. */
  async function loginWithMobile(root,button){
    var mobile=norm(root.querySelector('#aymMobile').value),password=String(root.querySelector('#aymPartyPassword').value||'');
    showError(root,'');
    if(mobile.length!==10){showError(root,'યોગ્ય 10 અંકનો નોંધાયેલ મોબાઇલ નંબર નાખો.');return false;}
    if(password.length<6){showError(root,'તમારો Party પાસવર્ડ નાખો (ઓછામાં ઓછા 6 અક્ષર).');return false;}
    button.disabled=true;button.textContent='ચકાસાઈ રહ્યું છે…';
    try{
      /* Sign in first. A separate registration lookup must not gate a valid
         Party password: it reads the synced ledger, which can lag the Auth
         account. If no Party account exists, loginFromMain shows the explicit
         registration guidance instead of silently replacing the login screen. */
      var result=await loginFromMain(mobile,password,button,root);
      /* A false result is a failed login, not a successful handoff. Keep the
         dialog open and make sure its own live region explains the failure. */
      var errorEl=root&&root.querySelector?root.querySelector('.error'):null;
      if(!result&&root&&root.isConnected&&(!errorEl||!errorEl.textContent))
        showError(root,'લોગિન થઈ શક્યો નથી. વિગતો તપાસીને ફરી પ્રયાસ કરો.');
      return result;
    }finally{button.disabled=false;button.textContent='લોગિન કરો';}
  }

  function setStepBadge(root,text){
    var wrap=root.querySelector('.step-wrap');
    if(!wrap)return;
    wrap.innerHTML=text?'<span class="step-pill">'+esc(text)+'</span>':'';
  }
  function renderResetHeader(root,step){
    var card=root.querySelector('.card'),wrap=root.querySelector('.step-wrap');
    if(!card||!wrap)return;
    card.dataset.resetFlow='1';card.dataset.resetStage=String(step);delete card.dataset.resetChooser;
    var backText=loginText('← Login','← લોગિન','← लॉगिन');
    var closeText=loginText('Close','બંધ કરો','बंद करें');
    var stageName=loginText(step===1?'Mobile':step===2?'Verify code':'New password',step===1?'મોબાઇલ':step===2?'કોડ ચકાસો':'નવો પાસવર્ડ',step===1?'मोबाइल':step===2?'कोड जाँचें':'नया पासवर्ड');
    var dots='<div class="reset-dots" role="img" aria-label="'+esc(loginText('Step '+step+' of 3','પગથિયું '+step+' / ૩','चरण '+step+' / ३'))+'">';
    for(var i=1;i<=3;i++)dots+='<i class="'+(i===step?'now':i<step?'done':'')+'"></i>';
    dots+='</div>';
    wrap.innerHTML='<div class="reset-head" data-no-i18n><button type="button" class="reset-back" data-reset-back aria-label="'+esc(loginText('Back to login','લૉગિન પર પાછા','लॉगिन पर वापस'))+'">'+esc(backText)+'</button>'+dots+'<button type="button" class="reset-close" data-reset-close aria-label="'+esc(closeText)+'" title="'+esc(closeText)+'">×</button></div><span class="step-pill" data-no-i18n>'+esc(loginText('Password set / reset · '+stageName,'પાસવર્ડ સેટ / રીસેટ · '+stageName,'पासवर्ड सेट / रीसेट · '+stageName))+'</span>';
    root.querySelector('[data-reset-back]').onclick=function(){
      if(step===1&&card.dataset.resetChooser==='1'){startOtpFlow(root,state.mobile,true);return;}
      if(step===1){remove();return;}
      if(step===2){startOtpFlow(root,state.mobile,true);return;}
      showEmailOtpStep(root,null,true);
    };
    root.querySelector('[data-reset-close]').onclick=remove;
  }
  function registrationStage(root,stage){
    var nav=state.regNav;
    if(!nav||!nav.active||nav.root!==root){
      nav={active:true,root:root,flow:String(Date.now())+'-'+Math.random().toString(36).slice(2),stage:'',depth:0,supported:!!(window.history&&typeof window.history.pushState==='function')};
      state.regNav=nav;
    }
    if(nav.stage!==stage){
      if(nav.supported){
        try{
          var nextDepth=nav.depth+1;
          var entry=window.history.state&&typeof window.history.state==='object'?Object.assign({},window.history.state):{};
          entry.aymPartyRegistration={flow:nav.flow,stage:stage,depth:nextDepth};
          window.history.pushState(entry,'',window.location.href);
          nav.depth=nextDepth;
        }catch(_){nav.supported=false;}
      }
      nav.stage=stage;
    }
    paintRegistrationChrome(root,stage);
  }
  function paintRegistrationChrome(root,stage){
    var card=root&&root.querySelector('.card');if(!card)return;
    card.setAttribute('data-reg-flow','1');
    var head=card.querySelector('.reg-head');
    if(!head){
      head=document.createElement('div');head.className='reg-head';
      head.innerHTML='<button type="button" class="reg-back" data-reg-back>← લોગિન</button><span class="reg-dots" aria-label="રજિસ્ટ્રેશન પ્રગતિ"></span><button type="button" class="reg-close" data-reg-close aria-label="રજિસ્ટ્રેશન બંધ કરો">✕</button>';
      var wrap=card.querySelector('.step-wrap');
      card.insertBefore(head,wrap||card.firstChild);
      head.querySelector('[data-reg-back]').onclick=function(){registrationBack(root);};
      head.querySelector('[data-reg-close]').onclick=function(){closeRegistration(root,true);};
    }
    var back=head.querySelector('[data-reg-back]');
    if(back)back.textContent=stage==='mobile'?'← લોગિન':'← પાછળ';
    var current=stage==='otp'?2:stage==='form'?1:0;
    var dots=head.querySelector('.reg-dots');
    if(dots)dots.innerHTML=[0,1,2].map(function(i){var cls=i<current?'done':i===current?'now':'';return '<i class="'+cls+'"></i>';}).join('');
    var actions=card.querySelector('.actions');
    if(actions&&!card.querySelector('.reg-foot-hint')){
      var hint=document.createElement('p');hint.className='reg-foot-hint';hint.innerHTML=state.regNav&&state.regNav.supported?'↩ બંધ કરવા <kbd>Esc</kbd> કે ફોનનું ← પણ ચાલશે':'↩ બંધ કરવા <kbd>Esc</kbd> દબાવો';
      actions.insertAdjacentElement('afterend',hint);
    }
  }
  function captureRegistrationForm(root){
    if(!root||!root.querySelector('#aymRegName'))return;
    var f=state.regForm||{};
    f.name=String((root.querySelector('#aymRegName')||{}).value||'').trim();
    f.fatherName=String((root.querySelector('#aymRegFather')||{}).value||'').trim();
    f.birthDate=String((root.querySelector('#aymRegBirth')||{}).value||'').trim();
    f.address=String((root.querySelector('#aymRegAddress')||{}).value||'').trim();
    f.occupation=String((root.querySelector('#aymRegOccupation')||{}).value||'').trim();
    f.email=String((root.querySelector('#aymRegEmail')||{}).value||'').trim().toLowerCase();
    f.mobile=state.mobile;
    f.partyRef=state.partyRef;
    state.regForm=f;
  }
  function closeRegistration(root,rewind){
    var nav=state.regNav;
    if(nav&&nav.active&&nav.root===root){
      var depth=nav.depth||0;
      nav.active=false;nav.root=null;
      if(rewind&&nav.supported&&depth>0){
        suppressRegistrationPop=true;
        try{window.history.go(-depth);}catch(_){suppressRegistrationPop=false;}
        window.setTimeout(function(){suppressRegistrationPop=false;},700);
      }
    }
    remove();
  }
  function renderRegistrationStage(root,stage){
    var nav=state.regNav;
    if(nav&&nav.root===root)nav.stage=stage;
    if(stage==='mobile')startRegistrationFlow(root,state.mobile||'',true);
    else if(stage==='choose')renderPartyChooser(root,state.mobile||'',state.regCandidates||[]);
    else if(stage==='form')renderRegistrationFormStep(root);
    else if(stage==='otp')renderRegistrationPasswordStep(root);
    else closeRegistration(root,false);
  }
  function registrationBack(root){
    var nav=state.regNav;if(!nav||!nav.active)return;
    captureRegistrationForm(root);
    if(nav.supported&&nav.depth>0){
      try{window.history.back();return;}catch(_){nav.supported=false;}
    }
    if(nav.stage==='mobile'){closeRegistration(root,false);return;}
    if(nav.stage==='otp'){renderRegistrationStage(root,'form');return;}
    if(nav.stage==='form'&&(state.regCandidates||[]).length){renderRegistrationStage(root,'choose');return;}
    renderRegistrationStage(root,'mobile');
  }
  function registrationPopstate(event){
    var nav=state.regNav;
    if(suppressRegistrationPop){suppressRegistrationPop=false;event.stopImmediatePropagation();return;}
    if(!nav||!nav.active)return;
    event.stopImmediatePropagation();
    captureRegistrationForm(nav.root);
    var marker=event.state&&event.state.aymPartyRegistration;
    if(marker&&marker.flow===nav.flow){
      nav.depth=Number(marker.depth)||0;
      nav.stage=String(marker.stage||'mobile');
      renderRegistrationStage(nav.root,nav.stage);
      return;
    }
    /* Back from the first registration step reaches the ordinary login page, not
       the app's separate view-history handler. */
    closeRegistration(nav.root,false);
  }
  if(!window.__aymPartyRegistrationPopstate){
    window.__aymPartyRegistrationPopstate=true;
    window.addEventListener('popstate',registrationPopstate,true);
  }
  async function postJson(url,headers,body){
    var response=await fetch(url,{method:'POST',headers:headers,body:JSON.stringify(body)});
    var data=await response.json().catch(function(){return {};});
    if(!response.ok){var e=new Error(data.msg||data.error_description||data.message||data.error||'Request failed.');e.status=response.status;e.code=String(data.error||data.code||'');throw e;}
    return data;
  }
  async function otp(body){
    var c=state.config||await cfg();state.config=c;
    return postJson(c.url+'/functions/v1/party-mobile-email-otp',{'apikey':c.key,'Content-Type':'application/json'},body);
  }
  async function regApi(body){
    var c=state.config||await cfg();state.config=c;
    return postJson(c.url+'/functions/v1/party-mobile-registration',{'apikey':c.key,'Content-Type':'application/json'},body);
  }
  function ensureChooserStyle(){
    if(document.getElementById('aymPickListStyle'))return;
    var style=document.createElement('style');style.id='aymPickListStyle';
    style.textContent='.aym-pick-list{display:flex;flex-direction:column;gap:8px;margin:10px 0}.aym-pick-list button{display:flex;flex-direction:column;gap:2px;align-items:flex-start;text-align:left;width:100%;padding:11px 13px;border:1.5px solid #cbd8d1;border-radius:11px;background:#fff;color:#123;font:inherit;cursor:pointer}.aym-pick-list button:hover{border-color:#087f70;background:#f2faf7}.aym-pick-list button b{font-size:.95rem}.aym-pick-list button span{font-size:.78rem;color:#5b6b64}';
    document.head.appendChild(style);
  }
  function showError(root,message,isSuccess){
    var el=root.querySelector('.error');
    if(!el)return;
    el.classList.toggle('is-success',!!isSuccess);
    el.textContent=message||'';
    if(message)retranslate(el.parentElement||root);
  }
  /* A masked hint ("Rameshbhai P.", "r***@gmail.com") is for the eye only: it is
     never valid input, so it becomes an empty field plus a placeholder. */
  function unmaskText(value){
    var text=String(value==null?'':value).trim();
    if(!text)return '';
    if(text.indexOf('***')!==-1)return '';
    return text;
  }
  function hintOr(value,fallback){
    var text=String(value==null?'':value).trim();
    return text||fallback;
  }
  function authLogout(c,access){if(access)fetch(c.url+'/auth/v1/logout',{method:'POST',headers:{apikey:c.key,Authorization:'Bearer '+access}}).catch(function(){});}
  function clearLocalLedgerSession(){try{localStorage.removeItem('fm_session_v1');return localStorage.getItem('fm_session_v1')===null;}catch(_){return false;} }
  function pickLivePartyRow(rows){
    if(!Array.isArray(rows)||!rows.length)return null;
    var live=rows.filter(function(r){return r&&!/_(presync|prezero)/i.test(String(r.sync_key||''));});
    var pool=live.length?live:rows;
    pool.sort(function(a,b){return String(b&&b.updated_at||'').localeCompare(String(a&&a.updated_at||''));});
    return pool[0]||null;
  }

  async function finalizeAuthenticatedPartySession(c,auth,user,party,root,knownRow){
    var fullAuth=Object.assign({},auth,{user:user,authMode:'party_password'});
    function validatedRow(rows){
      var matches=(Array.isArray(rows)?rows:[]).filter(function(row){return row&&String(row.organization_id)===String(party.organization_id)&&String(row.party_ref)===String(party.party_ref);});
      var chosen=pickLivePartyRow(matches),partyData=chosen&&chosen.data;
      var partyRow=partyData&&Array.isArray(partyData.parties)&&partyData.parties.find(function(p){return p&&String(p.id)===String(party.party_ref);});
      if(!partyRow){var syncErr=new Error('party_record_not_synced');syncErr.code='party_record_not_synced';throw syncErr;}
      return chosen;
    }
    /* A factory is intentional: AYMPO begins its transaction before invoking
       this function, so the scoped network read is inside the isolation window. */
    var rowFactory=function(){
      if(knownRow)return Promise.resolve().then(function(){return validatedRow([knownRow]);});
      return fetch(c.url+'/rest/v1/rpc/aym_my_party_data',{method:'POST',headers:{apikey:c.key,Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'},body:'{}',cache:'no-store'}).then(function(response){
        return response.json().catch(function(){return null;}).then(function(rows){
          if(!response.ok||!Array.isArray(rows)){var dataError=new Error('party_data_forbidden');dataError.status=response.status;dataError.code='party_data_forbidden';throw dataError;}
          return validatedRow(rows);
        });
      });
    };
    if(root)showError(root,'✅ સફળ! Party ખાતું ખોલી રહ્યા છીએ…',true);
    if(window.AYMPO&&typeof window.AYMPO.adoptPartyRow==='function'){
      var adopted;
      try{
        adopted=await window.AYMPO.adoptPartyRow(rowFactory,fullAuth,c);
        if(adopted===false){var adoptError=new Error('party_session_adoption_failed');adoptError.code='party_session_adoption_failed';throw adoptError;}
      }catch(e){
        /* AYMPO owns the complete runtime/storage transaction and has already
           rolled it back. A second, smaller rollback here could overwrite that
           result or clear its fail-closed guard after a rollback failure. */
        var failure=e instanceof Error?e:new Error(String(e||'party_session_adoption_failed'));
        if(!failure.code)failure.code='party_session_adoption_failed';
        if(failure.rollbackFailed)window.__aymSessionTransitionBlocked=true;
        throw failure;
      }
      try{if(root){if(root.parentNode)root.remove();}else remove();}catch(_){}
      try{if(window.AYMPartyCloud&&typeof window.AYMPartyCloud.pushConnect==='function')window.AYMPartyCloud.pushConnect();}catch(_){}
      try{if(window.AYMPartyCloud&&typeof window.AYMPartyCloud.syncLive==='function')setTimeout(function(){window.AYMPartyCloud.syncLive(false,true);},300);}catch(_){}
      return true;
    }

    /* Older hosts without AYMPO use a reload handoff. Only this path needs the
       mobile snapshot; the real AYMPO path above owns the whole transaction. */
    var handoff=partyHandoffSnapshot();
    if(!handoff.ok){var snapshotError=new Error('party_session_storage_failed');snapshotError.code='party_session_storage_failed';throw snapshotError;}
    window.__aymSessionTransitionBlocked=true;window.aymPartyReadOnlyCloud=true;
    try{
      var chosen=await rowFactory(),partyData=chosen&&chosen.data;
      var partyRow=partyData&&Array.isArray(partyData.parties)&&partyData.parties.find(function(p){return p&&String(p.id)===String(party.party_ref);});
      var mobile10Digits=norm(party.mobile||partyRow.mobile),partyEmail=String(party.email||partyRow.email||'').trim().toLowerCase();
      var savedAuth={access_token:auth.access_token,refresh_token:auth.refresh_token,expires_at:Number(auth.expires_at)||Date.now()+Number(auth.expires_in||3600)*1000,user_id:user.id,phone:mobile10Digits?'+91'+mobile10Digits:'',email:partyEmail,portal:true,authMode:'party_password',supabaseUrl:c.url,publishableKey:c.key};
      if(!clearLocalLedgerSession())throw new Error('party_session_storage_failed');
      localStorage.removeItem('aym_supabase_ledger_session_v1');
      if(localStorage.getItem('aym_supabase_ledger_session_v1')!==null)throw new Error('party_session_storage_failed');
      window.aymSupabaseLedgerAuth=null;window.aymSupabaseCloudAuthorized=false;
      if(!partyAuthWrite(savedAuth))throw new Error('party_session_storage_failed');
      var persisted=JSON.parse(sessionStorage.getItem('aym_phone_auth_v1')||'null');
      if(!persisted||persisted.access_token!==savedAuth.access_token||persisted.refresh_token!==savedAuth.refresh_token||localStorage.getItem('aym_phone_auth_v1')!==null)throw new Error('party_session_storage_failed');
      localStorage.setItem('aym_login_door_v1','party');
      if(localStorage.getItem('aym_login_door_v1')!=='party')throw new Error('party_session_storage_failed');
      /* Keep generic providers closed until the reload creates a fresh runtime.
         There is no safe in-place Admin/Party transition on this legacy path. */
      setTimeout(function(){location.reload();},250);
      return true;
    }catch(e){
      var restoredFallback=restorePartyHandoff(handoff),fallbackFailure=e instanceof Error?e:new Error(String(e||'party_session_adoption_failed'));
      if(!restoredFallback){fallbackFailure.code='party_session_rollback_failed';fallbackFailure.rollbackFailed=true;}else if(!fallbackFailure.code)fallbackFailure.code='party_session_adoption_failed';
      throw fallbackFailure;
    }
  }

  async function tryCloudAdminLogin(identity,passwordValue,button,opts){
    var options=opts||{};
    var idObj=typeof identity==='object'&&identity?identity:{};
    var mobile=norm(idObj.mobile||(typeof identity==='string'&&identity.indexOf('@')<0?identity:''));
    var rawEmail=String(idObj.email||(typeof identity==='string'&&identity.indexOf('@')>=0?identity:'')).trim().toLowerCase();
    var email=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)?rawEmail:'';
    var password=String(passwordValue||'');
    var error=document.getElementById('loginError');
    if((!mobile&&!email)||password.length<6)return false;
    var oldHtml=button&&!options.keepButton?button.innerHTML:null;
    if(button&&!options.keepButton){button.disabled=true;button.innerHTML='વેરિફાઇ કરી ક્લાઉડ ડેટા લવાય છે…';}
    try{
      var c=state.config||await cfg();state.config=c;
      var payload={action:'login',password:password};
      if(mobile)payload.mobile=mobile;
      if(email)payload.email=email;
      var result=await postJson(c.url+'/functions/v1/admin-password-auth',{'apikey':c.key,'Content-Type':'application/json'},payload);
      var auth=result.session||{},user=result.user||{},admin=result.admin||{};
      if(!auth.access_token||!auth.refresh_token||!user.id||!admin.organization_id||(user.app_metadata&&user.app_metadata.aym_party_login===true)){
        authLogout(c,auth.access_token);
        throw new Error('invalid_admin_credentials');
      }
      if(typeof window.aymCompleteCloudAdminLogin==='function'){
        if(button&&!options.keepButton)button.innerHTML='ક્લાઉડથી બધો ડેટા આવી રહ્યો છે…';
        var done=await window.aymCompleteCloudAdminLogin(c,result,password,options);
        if(done)return true;
      }
      return false;
    }catch(e){
      if(!options.silentError&&error){
        var adminMessages={
          too_many_attempts:'ઘણા પ્રયાસ થયા છે. થોડી વાર પછી ફરી પ્રયાસ કરો.',
          invalid_admin_credentials:'મોબાઇલ નંબર અથવા પાસવર્ડ ખોટો છે.'
        };
        error.textContent=adminMessages[e&&e.code]||adminMessages[e&&e.message]||(e&&e.status?'લોગિન સેવા તરફથી ભૂલ ('+e.status+') આવી.':'લોગિન માટે સર્વર સાથે જોડાણ ન થયું. ઇન્ટરનેટ તપાસીને ફરી પ્રયાસ કરો.');
      }
      if(options.rethrow)throw e;
      return false;
    }finally{
      if(button&&!options.keepButton){button.disabled=false;button.innerHTML=oldHtml||'લોગિન કરો';}
    }
  }

  async function signIn(root,password){
    var c=state.config||await cfg();state.config=c;
    var payload=state.mobile?{action:'login',mobile:state.mobile,password:password}:{action:'login',email:state.email,password:password};
    var result=await postJson(c.url+'/functions/v1/party-password-auth',{'apikey':c.key,'Content-Type':'application/json'},payload);
    var auth=result.session||{},user=result.user||{},party=result.party||{};
    if(!auth.access_token||!auth.refresh_token||!user.id||!user.email_confirmed_at||!user.app_metadata||user.app_metadata.aym_party_login!==true){
      authLogout(c,auth.access_token);throw new Error('આ ખાતા માટે Party પાસવર્ડ ખાતું મળ્યું નથી. પહેલા રજિસ્ટ્રેશન અથવા પાસવર્ડ સેટ કરો.');
    }
    if(party.organization_id&&party.party_ref){
      await finalizeAuthenticatedPartySession(c,auth,user,party,root);
      return true;
    }
    var response=await fetch(c.url+'/rest/v1/rpc/aym_my_party_data',{method:'POST',headers:{apikey:c.key,Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'},body:'{}',cache:'no-store'});
    var rows=await response.json().catch(function(){return null;});
    if(!response.ok||!Array.isArray(rows)){var dataError=new Error('Party data access failed.');dataError.status=response.status;dataError.code='party_data_forbidden';throw dataError;}
    var matches=[];
    rows.forEach(function(row){var parties=row&&row.data&&Array.isArray(row.data.parties)?row.data.parties:[];parties.forEach(function(p){if(p&&String(p.email||'').trim().toLowerCase()===state.email&&String(p.id||'')===String(row.party_ref||''))matches.push(row);});});
    var chosen=pickLivePartyRow(matches);
    if(!chosen){authLogout(c,auth.access_token);var mappingError=new Error('Party record mapping failed.');mappingError.code='party_record_not_synced';throw mappingError;}
    var partyMobile='';(chosen.data&&chosen.data.parties||[]).forEach(function(p){if(String(p.id||'')===String(chosen.party_ref||''))partyMobile=norm(p.mobile);});
    await finalizeAuthenticatedPartySession(c,auth,user,{organization_id:chosen.organization_id,party_ref:chosen.party_ref,mobile:partyMobile,email:state.email},root,chosen);
    return true;
  }

  async function loginFromMain(mobileValue,passwordValue,button,root){
    var mobile=norm(mobileValue),password=String(passwordValue||''),
      error=(root&&typeof root.querySelector==='function'?root.querySelector('.error'):null)||document.getElementById('loginError');
    if(error)error.textContent='';
    if(mobile.length!==10){if(error)error.textContent='યોગ્ય 10 અંકનો નોંધાયેલ મોબાઇલ નંબર લખો.';return false;}
    if(!password){if(error)error.textContent='તમારો પાસવર્ડ લખો.';return false;}
    var oldHtml=button&&button.innerHTML;if(button){button.disabled=true;button.innerHTML='ચકાસાઈ રહ્યું છે…';}
    try{
      var c=state.config||await cfg();state.config=c;
      var partyErr=null;
      try{
        var result=await postJson(c.url+'/functions/v1/party-password-auth',{'apikey':c.key,'Content-Type':'application/json'},{action:'login',mobile:mobile,password:password});
        var auth=result.session||{},user=result.user||{},party=result.party||{};
        if(!auth.access_token||!auth.refresh_token||!user.id||!user.app_metadata||user.app_metadata.aym_party_login!==true||!party.organization_id||!party.party_ref){authLogout(c,auth.access_token);throw new Error('invalid_party_credentials');}
        if(button)button.innerHTML='ક્લાઉડથી બધો ડેટા આવી રહ્યો છે…';
        await finalizeAuthenticatedPartySession(c,auth,user,party,root||null);
        if(error)error.textContent='';
        return true;
      }catch(pe){
        partyErr=pe;
      }
      /* જો આ મોબાઇલ પાર્ટી ખાતામાં ન ખૂલે (દા.ત. નવા ડિવાઇસ પર એડમિન મોબાઇલ + પાસવર્ડ),
         તો તરત જ એડમિન ક્લાઉડ લોગિન ચકાસીને બધો ડેટા ઓટોમેટિક લાવો. */
      if(partyErr&&(partyErr.code==='invalid_party_credentials'||partyErr.message==='invalid_party_credentials'||partyErr.status===401)){
        var adminOk=await tryCloudAdminLogin({mobile:mobile},password,button,{keepButton:true,silentError:true});
        if(adminOk){
          /* Admin fallback owns the app handoff too; do not leave the Party
             dialog covering the Admin dashboard. */
          if(root&&root.parentNode)root.remove();
          if(error)error.textContent='';
          return true;
        }
      }
      throw partyErr;
    }catch(e){
      var messages={too_many_attempts:'ઘણા પ્રયાસ થયા છે. થોડી વાર પછી ફરી પ્રયાસ કરો.',invalid_party_credentials:'મોબાઇલ નંબર અથવા પાસવર્ડ ખોટો છે. (નવા પાર્ટી સભ્ય હો તો નીચે “નવું પાર્ટી રજિસ્ટ્રેશન” પર ક્લિક કરો.)',party_data_forbidden:'લોગિન થયું, પરંતુ Party ledger access મળ્યો નથી. Admin પાસે Sync અને permissions ચકાસાવો.',party_record_not_synced:'Party record synced નથી. Admin પાસે Partyની વિગતો Sync કરાવો.',party_session_adoption_failed:'Party ખાતું ખોલી શકાયું નથી. પેજ બંધ કર્યા વગર ફરી પ્રયાસ કરો.'};
      if(error)error.textContent=messages[e&&e.code]||messages[e&&e.message]||(e&&e.status?'લોગિન સેવા તરફથી ભૂલ ('+e.status+') આવી.':'લોગિન માટે સર્વર સાથે જોડાણ ન થયું. ઇન્ટરનેટ તપાસીને ફરી પ્રયાસ કરો.');
      return false;
    }finally{if(button){button.disabled=false;button.innerHTML=oldHtml||'લોગિન કરો';}}
  }

  async function loginEmailFromMain(emailValue,passwordValue,button,root){
    var email=String(emailValue||'').trim().toLowerCase(),password=String(passwordValue||''),
      error=(root&&typeof root.querySelector==='function'?root.querySelector('.error'):null)||document.getElementById('loginError');
    if(error)error.textContent='';
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){if(error)error.textContent='યોગ્ય નોંધાયેલ ઈમેલ નાખો.';return false;}
    if(!password){if(error)error.textContent='તમારો પાસવર્ડ લખો.';return false;}
    var oldHtml=button&&button.innerHTML;if(button){button.disabled=true;button.innerHTML='ચકાસાઈ રહ્યું છે…';}
    try{
      var c=state.config||await cfg();state.config=c;
      var result=await postJson(c.url+'/functions/v1/party-password-auth',{'apikey':c.key,'Content-Type':'application/json'},{action:'login',email:email,password:password});
      var auth=result.session||{},user=result.user||{},party=result.party||{};
      if(!auth.access_token||!auth.refresh_token||!user.id||!user.email_confirmed_at||!user.app_metadata||user.app_metadata.aym_party_login!==true||!party.organization_id||!party.party_ref){authLogout(c,auth.access_token);throw new Error('invalid_party_credentials');}
      if(button)button.innerHTML='ક્લાઉડથી બધો ડેટા આવી રહ્યો છે…';
      await finalizeAuthenticatedPartySession(c,auth,user,party,root||null);
      if(error)error.textContent='';
      return true;
    }catch(e){
      var messages={too_many_attempts:'ઘણા પ્રયાસ થયા છે. થોડી વાર પછી ફરી પ્રયાસ કરો.',invalid_party_credentials:'ઈમેલ અથવા પાસવર્ડ ખોટો છે. (એકથી વધુ Party માટે મોબાઇલ નંબરથી લોગિન કરો.)',party_data_forbidden:'લોગિન થયું, પરંતુ Party ledger access મળ્યો નથી. Admin પાસે Sync અને permissions ચકાસાવો.',party_record_not_synced:'Party record synced નથી. Admin પાસે Partyની વિગતો Sync કરાવો.',party_session_adoption_failed:'Party ખાતું ખોલી શકાયું નથી. પેજ બંધ કર્યા વગર ફરી પ્રયાસ કરો.'};
      if(error)error.textContent=messages[e&&e.code]||messages[e&&e.message]||(e&&e.status?'લોગિન સેવા તરફથી ભૂલ ('+e.status+') આવી.':'લોગિન માટે સર્વર સાથે જોડાણ ન થયું. ઇન્ટરનેટ તપાસીને ફરી પ્રયાસ કરો.');
      return false;
    }finally{if(button){button.disabled=false;button.innerHTML=oldHtml||'લોગિન કરો';}}
  }

  async function login(root,button){
    var email=String(root.querySelector('#aymPartyEmail').value||'').trim().toLowerCase(),password=String(root.querySelector('#aymPartyPassword').value||'');
    showError(root,'');
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){showError(root,'યોગ્ય નોંધાયેલ ઈમેલ નાખો.');return;}
    if(!password){showError(root,'તમારો Party પાસવર્ડ નાખો.');return;}
    state.email=email;button.disabled=true;button.textContent='ચકાસાઈ રહ્યું છે…';
    try{await signIn(root,password);}catch(e){
      var messages={
        too_many_attempts:'ઘણા પ્રયાસ થયા છે. 15 મિનિટ પછી ફરી પ્રયાસ કરો.',
        invalid_party_credentials:'ઈમેલ અથવા પાસવર્ડ ખોટો છે, અથવા હજી રજિસ્ટ્રેશન બાકી છે. નીચે “નવું રજિસ્ટ્રેશન” અથવા “પાસવર્ડ ભૂલાયો?” વાપરો.',
        party_email_ambiguous:'આ ઈમેલ એકથી વધુ Party રેકોર્ડમાં છે. Adminએ duplicate Party રેકોર્ડ સુધારવા પડશે.',
        party_record_not_synced:'પાસવર્ડ સ્વીકારાયો, પણ Party રેકોર્ડ મળ્યો નથી. Adminએ Partyની વિગતો Sync કરવી પડશે.',
        party_data_forbidden:'પાસવર્ડ સ્વીકારાયો, પણ Party data access મંજૂર નથી. Adminએ Supabase Party mapping અને permissions તપાસવા પડશે.',
        party_session_adoption_failed:'Party ખાતું ખોલી શકાયું નથી. ફરી પ્રયાસ કરો.'
      };
      var message=messages[e&&e.code]||(e&&e.status===401?messages.invalid_party_credentials:(e&&e.status?'લોગિન સેવા તરફથી ભૂલ ('+e.status+') આવી.':'લોગિન માટે સર્વર સાથે જોડાણ ન થયું. ઇન્ટરનેટ તપાસીને ફરી પ્રયાસ કરો.'));
      showError(root,message);button.disabled=false;button.textContent='લોગિન કરો';
    }
  }

  /* ======================================================================
     NEW 3-STEP PARTY REGISTRATION FLOW (Mobile Verify -> Form -> Email OTP + Password)
     ====================================================================== */
  function startRegistrationFlow(root,prefillMobile,preserveDraft){
    if(!preserveDraft){state.regForm=null;state.regCandidates=[];}
    state.partyRef='';
    showError(root,'');
    setStepBadge(root,'સ્ટેપ 1 / 3 — મોબાઇલ વેરિફિકેશન');
    root.querySelector('h2').textContent='નવું પાર્ટી રજિસ્ટ્રેશન';
    root.querySelector('.fields').innerHTML=
      '<p class="note">એડમિને તમારી પાર્ટીમાં લખેલો 10 અંકનો મોબાઇલ નંબર નાખીને સૌ પ્રથમ વેરિફાઇ કરો.</p>'+
      '<label for="aymRegMobile">મોબાઇલ નંબર *</label>'+
      '<input id="aymRegMobile" type="tel" inputmode="numeric" autocomplete="tel" maxlength="14" placeholder="10 અંકનો મોબાઇલ નંબર" value="'+esc(prefillMobile||'')+'">';
    state.mobile=norm(prefillMobile)||state.mobile||'';
    state.regCandidates=[];
    registrationStage(root,'mobile');
    var regBtn=root.querySelector('[data-reg]');if(regBtn)regBtn.hidden=true;
    var setBtn=root.querySelector('[data-set]');if(setBtn)setBtn.hidden=true;
    var main=root.querySelector('[data-main]');
    main.hidden=false;
    main.disabled=false;
    main.textContent='મોબાઇલ વેરિફાઇ કરો';
    main.onclick=function(){verifyRegistrationMobile(root,this);};
    setActions(root,'');
    retranslate(root);
    setTimeout(function(){var el=root.querySelector('#aymRegMobile');if(el)el.focus();},25);
  }

  /* One number, several Party records — a family sharing a handset, or the same
     person kept twice in the ledger. Refusing him with "ask the Admin to fix the
     duplicate" is a dead end, so the server answers with a short list and this
     screen asks him which record is his. Nothing is claimed by the choice: the
     OTP to that record's e-mail still has to arrive before anything is written. */
  function renderPartyChooser(root,mobile,candidates,handlers){
    showError(root,'');
    state.mobile=norm(mobile)||state.mobile||'';
    state.regCandidates=candidates||[];
    setStepBadge(root,(handlers&&handlers.badge)||'સ્ટેપ 1 / 3 — તમારો રેકોર્ડ પસંદ કરો');
    if(handlers&&handlers.resetFlow){
      renderResetHeader(root,1);root.querySelector('.card').dataset.resetChooser='1';
      root.querySelector('.fields').setAttribute('data-no-i18n','');
      root.querySelector('h2').textContent=loginText('Choose your Party record','તમારો Party રેકોર્ડ પસંદ કરો','अपना Party रिकॉर्ड चुनें');
      root.querySelector('h2').setAttribute('data-no-i18n','');
    }else{
      registrationStage(root,'choose');
      root.querySelector('h2').textContent='તમે કયા રેકોર્ડ છો?';
    }
    var rows=candidates.map(function(c,index){
      return '<button type="button" data-pick="'+esc(String(c.party_ref||''))+'">'+
        '<b>'+esc(String(c.name||'').trim()||('રેકોર્ડ '+(index+1)))+'</b>'+
        (c.fatherName?'<span>પિતા: '+esc(String(c.fatherName))+'</span>':'')+
        (c.email?'<span>'+esc(String(c.email))+'</span>':'')+
        (c.registered?'<span>એકાઉન્ટ પહેલેથી બનેલું છે — પસંદ કરો તો લોગિન કરવાનું કહેશે</span>':'')+
      '</button>';
    }).join('');
    ensureChooserStyle();
    root.querySelector('.fields').innerHTML=
      '<p class="note">+91 '+esc(mobile)+' આ નંબર એક કરતા વધુ પાર્ટી રેકોર્ડમાં છે. નીચેમાંથી તમારો પોતાનો રેકોર્ડ પસંદ કરો — પછી એ રેકોર્ડના ઈમેલ પર OTP જશે.</p>'+
      '<div class="aym-pick-list">'+rows+'</div>';
    root.querySelectorAll('[data-pick]').forEach(function(btn){
      btn.onclick=function(){
        var ref=btn.getAttribute('data-pick');
        var main=root.querySelector('[data-main]');
        state.partyRef=ref;
        if(handlers&&typeof handlers.pick==='function'){handlers.pick(ref);return;}
        verifyRegistrationMobile(root,main||btn,ref);
      };
    });
    var main=root.querySelector('[data-main]');if(main)main.hidden=true;
    var setBtn=root.querySelector('[data-set]');if(setBtn)setBtn.hidden=true;
    var regBtn=root.querySelector('[data-reg]');if(regBtn)regBtn.hidden=true;
    setActions(root,'');
    retranslate(root);
  }

  async function verifyRegistrationMobile(root,button,partyRef){
    var inputEl=root.querySelector('#aymRegMobile');
    var mobile=norm(inputEl&&inputEl.value)||norm(state.mobile);
    showError(root,'');
    if(mobile.length!==10){showError(root,'યોગ્ય 10 અંકનો મોબાઇલ નંબર નાખો.');return;}
    if(state.regForm&&state.regForm.mobile!==mobile)state.regForm=null;
    state.mobile=mobile;
    button.disabled=true;button.textContent='ચકાસાઈ રહ્યું છે…';
    try{
      var chosen=String(partyRef||state.partyRef||'');
      var res=await regApi({action:'verify_mobile',mobile:mobile,party_ref:chosen});
      if(res&&res.status==='choose'&&Array.isArray(res.candidates)&&res.candidates.length){
        button.disabled=false;button.textContent='મોબાઇલ વેરિફાઇ કરો';
        renderPartyChooser(root,mobile,res.candidates);
        return;
      }
      state.partyRef=String((res&&res.party_ref)||((res&&res.party&&res.party.ref)||'')||chosen||'');
      var p=(res&&res.party)||{};
      var previousForm=state.regForm||{};
      var keepDraft=String(previousForm.mobile||'')===mobile&&String(previousForm.partyRef||'')===String(state.partyRef||'');
      /* v1.2.129: the pre-OTP prefill is masked by the server ("Rameshbhai P.",
         "r***@gmail.com", no address) — anything it hands back is a hint, never the
         real value. maskText() strips the mask back to nothing so a masked name can
         never be stored as somebody's name: a hint appears as a placeholder and the
         Party types the real detail. */
      state.regForm={
        mobile:mobile,
        partyRef:state.partyRef,
        name:keepDraft?String(previousForm.name||''):unmaskText(p.name),
        fatherName:keepDraft?String(previousForm.fatherName||''):unmaskText(p.fatherName),
        birthDate:keepDraft?String(previousForm.birthDate||''):(validBirthDate(p.birthDate)?String(p.birthDate).trim():''),
        address:keepDraft?String(previousForm.address||''):unmaskText(p.address),
        occupation:keepDraft?String(previousForm.occupation||''):unmaskText(p.occupation),
        email:keepDraft?String(previousForm.email||''):unmaskText(p.email),
        hint:{
          name:String(p.name||'').trim(),
          fatherName:String(p.fatherName||'').trim(),
          email:String(p.email||'').trim()
        }
      };
      renderRegistrationFormStep(root);
    }catch(e){
      var errMap={
        party_mobile_not_found:'આ મોબાઇલ નંબર મંડળના પાર્ટી રેકોર્ડમાં મળ્યો નથી. પહેલા એડમિન પાસે તમારી પાર્ટીમાં મોબાઇલ નંબર લખાવી Cloud Sync કરાવો.',
        party_already_registered:'આ મોબાઇલ નંબરનું રજિસ્ટ્રેશન પહેલેથી થયું છે. લોગિન કાર્ડ પર “પાસવર્ડ ભૂલાયો?” પસંદ કરીને ઈમેલ OTPથી નવો પાસવર્ડ બનાવો.',
        party_mobile_ambiguous:'આ મોબાઇલ નંબર એકથી વધુ પાર્ટી રેકોર્ડમાં નોંધાયેલો છે. એડમિન પાસે duplicate નંબર સુધારાવો.',
        invalid_party_reference:'તમે પસંદ કરેલો રેકોર્ડ હવે મળતો નથી. મોબાઇલ નંબર ફરી વેરિફાઇ કરો.',
        too_many_attempts:'ઘણા પ્રયાસ થયા છે. થોડી વાર પછી ફરી પ્રયાસ કરો.'
      };
      showError(root,errMap[e&&e.code]||(e&&e.status?'મોબાઇલ ચકાસણીમાં ભૂલ ('+e.status+') આવી.':'સર્વર સાથે જોડાણ ન થયું. ઇન્ટરનેટ તપાસી ફરી પ્રયાસ કરો.'));
      button.disabled=false;button.textContent='મોબાઇલ વેરિફાઇ કરો';
    }
  }

  function renderRegistrationFormStep(root){
    var f=state.regForm||{};
    var h=f.hint||{};
    var maxBirth=new Date().toISOString().slice(0,10);
    showError(root,'');
    setStepBadge(root,'સ્ટેપ 2 / 3 — રજિસ્ટ્રેશન ફોર્મ');
    registrationStage(root,'form');
    root.querySelector('h2').textContent='પાર્ટી રજિસ્ટ્રેશન ફોર્મ ભરો';
    root.querySelector('.fields').innerHTML=
      '<div class="verified-box">✅ મોબાઇલ નંબર વેરિફાઇ થયો: +91 '+esc(f.mobile)+'</div>'+
      '<p class="note">તમારી વિગતો અને ઈમેલ આઇડી ભરીને ફોર્મ સબમિટ કરો. સબમિટ કર્યા બાદ તમારા ઈમેલ પર OTP જશે અને તમે પોતાનો પાસવર્ડ બનાવી શકશો.</p>'+
      '<label for="aymRegName">પાર્ટીનું પૂરું નામ *</label>'+
      '<input id="aymRegName" type="text" maxlength="160" required placeholder="'+esc(hintOr(h.name,'તમારું પૂરું નામ'))+'" value="'+esc(f.name)+'">'+
      '<label for="aymRegFather">પિતા / વાલીનું નામ *</label>'+
      '<input id="aymRegFather" type="text" maxlength="160" required placeholder="'+esc(hintOr(h.fatherName,'પિતા / વાલીનું પૂરું નામ'))+'" value="'+esc(f.fatherName)+'">'+
      '<label for="aymRegBirth">જન્મ તારીખ *</label>'+
      '<input id="aymRegBirth" type="date" min="1900-01-01" max="'+esc(maxBirth)+'" autocomplete="bday" required value="'+esc(f.birthDate||'')+'">'+
      '<label for="aymRegAddress">સરનામું *</label>'+
      '<input id="aymRegAddress" type="text" maxlength="300" required placeholder="ગામ / વિસ્તાર / શહેર" value="'+esc(f.address)+'">'+
      '<label for="aymRegOccupation">વ્યવસાય (વૈકલ્પિક)</label>'+
      '<input id="aymRegOccupation" type="text" maxlength="120" placeholder="ધંધો / નોકરી" value="'+esc(f.occupation)+'">'+
      '<label for="aymRegEmail">ઈમેલ આઇડી *</label>'+
      '<input id="aymRegEmail" type="email" inputmode="email" autocomplete="email" maxlength="160" required placeholder="'+esc(hintOr(h.email,'ઉદાહરણ: yourname@gmail.com'))+'" value="'+esc(f.email)+'">'+
      '<p class="note">આ ઈમેલ પર OTP આવશે. ચકાસ્યા પછી તમે તમારો Party પાસવર્ડ બનાવશો.</p>';
    var regBtn=root.querySelector('[data-reg]');if(regBtn)regBtn.hidden=true;
    var setBtn=root.querySelector('[data-set]');if(setBtn)setBtn.hidden=true;
    var main=root.querySelector('[data-main]');
    main.hidden=false;
    main.disabled=false;
    main.textContent='ફોર્મ સબમિટ કરો';
    main.onclick=function(){submitRegistrationFormStep(root,this);};
    setActions(root,'');
    retranslate(root);
    setTimeout(function(){
      var firstEmpty=!f.name?'#aymRegName':!f.fatherName?'#aymRegFather':!f.birthDate?'#aymRegBirth':!f.address?'#aymRegAddress':'#aymRegEmail';
      var el=root.querySelector(firstEmpty);if(el)el.focus();
    },25);
  }

  function validBirthDate(value){
    var v=String(value||'').trim();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
    var p=v.split('-'),y=Number(p[0]),m=Number(p[1]),d=Number(p[2]);
    if(y<1900||m<1||m>12||d<1||d>31)return false;
    var dt=new Date(Date.UTC(y,m-1,d));
    if(dt.getUTCFullYear()!==y||dt.getUTCMonth()+1!==m||dt.getUTCDate()!==d)return false;
    return v<=new Date().toISOString().slice(0,10);
  }

  async function submitRegistrationFormStep(root,button){
    var name=String((root.querySelector('#aymRegName')||{}).value||'').trim();
    var fatherName=String((root.querySelector('#aymRegFather')||{}).value||'').trim();
    var birthDate=String((root.querySelector('#aymRegBirth')||{}).value||'').trim();
    var address=String((root.querySelector('#aymRegAddress')||{}).value||'').trim();
    var occupation=String((root.querySelector('#aymRegOccupation')||{}).value||'').trim();
    var email=String((root.querySelector('#aymRegEmail')||{}).value||'').trim().toLowerCase();
    showError(root,'');
    if(name.length<3){showError(root,'પાર્ટીનું પૂરું નામ (ઓછામાં ઓછા 3 અક્ષર) લખો.');return;}
    if(fatherName.length<2){showError(root,'પિતા / વાલીનું નામ લખો.');return;}
    if(!validBirthDate(birthDate)){showError(root,'સાચી જન્મ તારીખ પસંદ કરો (1900 પહેલાંની કે ભવિષ્યની તારીખ ન ચાલે).');return;}
    if(address.length<2){showError(root,'સરનામું લખો.');return;}
    if(!email){showError(root,'ઈમેલ આઇડી ફરજિયાત છે — વગર ઈમેલ OTP મોકલી શકાય નહીં.');return;}
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){showError(root,'સાચું ઈમેલ આઇડી (Email ID) લખો.');return;}

    var prevHint=(state.regForm&&state.regForm.hint)||{};
    state.regForm={mobile:state.mobile,partyRef:state.partyRef,name:name,fatherName:fatherName,birthDate:birthDate,address:address,occupation:occupation,email:email,hint:prevHint};
    state.email=email;
    button.disabled=true;button.textContent='સબમિટ કરી OTP મોકલાય છે…';
    try{
      await regApi({
        action:'submit_form',
        mobile:state.mobile,
        party_ref:state.partyRef||'',
        name:name,
        fatherName:fatherName,
        birthDate:birthDate,
        address:address,
        occupation:occupation,
        email:email
      });
      /* The address is part of the registration now, so step 3 always waits for
         the OTP that was just mailed: the Party's own password is only set once
         he proves he owns that inbox. */
      renderRegistrationPasswordStep(root);
    }catch(e){
      var formErrMap={
        party_email_taken:'આ ઈમેલ આઇડી બીજી પાર્ટીમાં પહેલેથી વપરાયેલ છે. કૃપા કરીને તમારું અલગ ઈમેલ આઇડી નાખો.',
        party_already_registered:'આ મોબાઇલ નંબરનું રજિસ્ટ્રેશન પહેલેથી થયું છે. લોગિન કાર્ડ પર “પાસવર્ડ ભૂલાયો?” પસંદ કરીને ઈમેલ OTPથી નવો પાસવર્ડ બનાવો.',
        party_mobile_not_found:'આ મોબાઇલ નંબર પાર્ટી રેકોર્ડમાં મળ્યો નથી.',
        invalid_registration_fields:'કૃપા કરીને ફોર્મની તમામ વિગતો અને ઈમેલ સાચી રીતે ભરો.',
        otp_rate_limited:'ઘણા OTP પ્રયાસ થયા છે. થોડી વાર પછી ફરી પ્રયાસ કરો.',
        otp_unavailable:'ઈમેલ પર OTP મોકલી શકાયો નથી. ઈમેલ આઇડી અને Supabase SMTP સેટિંગ તપાસો.'
      };
      showError(root,formErrMap[e&&e.code]||(e&&e.status?'ફોર્મ સબમિટ કરવામાં ભૂલ ('+e.status+') આવી.':'સર્વર સાથે જોડાણ ન થયું. ઇન્ટરનેટ તપાસી ફરી પ્રયાસ કરો.'));
      button.disabled=false;button.textContent='ફોર્મ સબમિટ કરો';
    }
  }

  function renderRegistrationPasswordStep(root){
    var f=state.regForm||{};
    showError(root,'');
    setStepBadge(root,'સ્ટેપ 3 / 3 — ઈમેલ OTP ચકાસો અને પાસવર્ડ બનાવો');
    registrationStage(root,'otp');
    root.querySelector('h2').textContent='તમારો Party પાસવર્ડ બનાવો';
    root.querySelector('.fields').innerHTML=
      '<div class="verified-box">📩 ફોર્મ સબમિટ થયું! OTP મોકલ્યો: '+esc(f.email)+'</div>'+
      '<p class="note">તમારા ઈમેલ આઇડી પર આવેલો OTP (6 થી 10 અંક) નાખો અને તમારો મનપસંદ Party પાસવર્ડ બનાવો. OTP ચકાસ્યા પછી જ પાસવર્ડ સેવ થશે. (Spam/Junk ફોલ્ડર પણ ચકાસશો.)</p>'+
      '<label for="aymRegOtp">ઈમેલ પર આવેલ OTP કોડ *</label>'+
      '<input id="aymRegOtp" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" pattern="[0-9]{6,10}" placeholder="ઈમેલમાં આવેલ 6 થી 10 અંકનો OTP">'+
      '<label for="aymRegNewPw">નવો Party પાસવર્ડ બનાવો (ઓછામાં ઓછા 8 અક્ષર) *</label>'+
      '<input id="aymRegNewPw" type="password" autocomplete="new-password" minlength="8" maxlength="64" placeholder="ઓછામાં ઓછા 8 અક્ષરનો પાસવર્ડ">'+
      '<label for="aymRegConfirmPw">પાસવર્ડ ફરી લખો (કન્ફર્મ) *</label>'+
      '<input id="aymRegConfirmPw" type="password" autocomplete="new-password" minlength="8" maxlength="64" placeholder="એ જ પાસવર્ડ ફરી લખો">';
    var regBtn=root.querySelector('[data-reg]');
    if(regBtn){
      regBtn.hidden=false;
      regBtn.textContent='OTP ફરી મોકલો';
      regBtn.onclick=async function(){
        regBtn.disabled=true;showError(root,'');
        try{
          await regApi({action:'submit_form',mobile:f.mobile,party_ref:state.partyRef||'',name:f.name,fatherName:f.fatherName,birthDate:f.birthDate,address:f.address,occupation:f.occupation,email:f.email});
          showError(root,'✅ '+f.email+' પર નવો OTP મોકલ્યો છે.',true);
        }catch(err){
          showError(root,err&&err.code==='otp_rate_limited'?'થોડી વાર રાહ જોઈને ફરી OTP મંગાવો.':'નવો OTP મોકલી શકાયો નથી.');
        }finally{regBtn.disabled=false;}
      };
    }
    var setBtn=root.querySelector('[data-set]');if(setBtn)setBtn.hidden=true;
    var main=root.querySelector('[data-main]');
    main.hidden=false;
    main.disabled=false;
    main.textContent='OTP ચકાસો અને પાસવર્ડ બનાવો';
    main.onclick=function(){completeRegistrationStep(root,this);};
    setActions(root,'reg');
    retranslate(root);
    setTimeout(function(){var el=root.querySelector('#aymRegOtp');if(el)el.focus();},25);
  }

  async function completeRegistrationStep(root,button){
    var f=state.regForm||{};
    var pw=String((root.querySelector('#aymRegNewPw')||{}).value||'');
    var pw2=String((root.querySelector('#aymRegConfirmPw')||{}).value||'');
    var token=String((root.querySelector('#aymRegOtp')||{}).value||'').replace(/\D/g,'');
    showError(root,'');
    if(pw.length<8||pw.length>64){showError(root,'પાસવર્ડ 8 થી 64 અક્ષરનો રાખો.');return;}
    if(pw!==pw2){showError(root,'બંને પાસવર્ડ સરખા નથી. ફરી તપાસો.');return;}
    if(token.length<6||token.length>10){showError(root,'ઈમેલ પર આવેલો 6 થી 10 અંકનો OTP કોડ નાખો.');return;}

    button.disabled=true;button.textContent='ચકાસીને પાસવર્ડ બનાવાય છે…';
    try{
      var c=state.config||await cfg();state.config=c;
      var result=await regApi({
        action:'complete_registration',
        mobile:f.mobile,
        party_ref:state.partyRef||'',
        name:f.name,
        fatherName:f.fatherName,
        birthDate:f.birthDate,
        address:f.address,
        occupation:f.occupation,
        email:f.email,
        token:token,
        password:pw
      });
      if(result&&result.requires_login){
        showError(root,'✅ રજિસ્ટ્રેશન અને પાસવર્ડ તૈયાર! હવે તમારા મોબાઇલ અને પાસવર્ડથી લૉગિન કરો.',true);
        setTimeout(function(){closeRegistration(root,true);var uEl=document.getElementById('loginUsername');if(uEl)uEl.value=f.mobile;},1200);
        return;
      }
      var auth=result.session||{},user=result.user||{},party=result.party||{};
      if(!auth.access_token||!auth.refresh_token||!user.id||!party.organization_id||!party.party_ref){
        throw new Error('registration_login_incomplete');
      }
      await finalizeAuthenticatedPartySession(c,auth,user,party,root);
    }catch(e){
      var compErrMap={
        invalid_code:'ઈમેલ OTP ખોટો છે અથવા સમય પૂરો થયો છે. “OTP ફરી મોકલો” દબાવી નવો કોડ નાખો.',
        party_email_taken:'આ ઈમેલ આઇડી બીજી પાર્ટીમાં વપરાયેલ છે.',
        party_already_registered:'આ મોબાઇલ નંબરનું રજિસ્ટ્રેશન પહેલેથી થયું છે. લોગિન કાર્ડ પર “પાસવર્ડ ભૂલાયો?” પસંદ કરીને ઈમેલ OTPથી નવો પાસવર્ડ બનાવો.',
        party_mobile_not_found:'આ મોબાઇલ નંબર પાર્ટી રેકોર્ડમાં મળ્યો નથી. એડમિનને જાણ કરો.',
        too_many_attempts:'ઘણા પ્રયાસ થયા છે. થોડી વાર પછી પ્રયાસ કરો.',
        invalid_request:'નાખેલી વિગતો અધૂરી છે. પાસવર્ડ 8 થી 64 અક્ષરનો અને OTP 6 થી 10 અંકનો હોવો જોઈએ — ફરી તપાસો.',
        /* Both mean the server could not finish the save, not that the Party
           typed something wrong: the OTP has already been used up, so the only
           way forward is a fresh code. */
        registration_save_failed:'સર્વર પર વિગતો સેવ થઈ શકી નથી. “OTP ફરી મોકલો” દબાવીને નવો કોડ લઈ ફરી પ્રયાસ કરો. વારંવાર થાય તો એડમિનને જાણ કરો.',
        registration_service_failed:'સર્વરમાં આંતરિક ભૂલ આવી. થોડી વાર પછી “OTP ફરી મોકલો” દબાવીને ફરી પ્રયાસ કરો.'
      };
      showError(root,compErrMap[e&&e.code]||(e&&e.status?'રજિસ્ટ્રેશન પૂર્ણ કરવામાં ભૂલ ('+e.status+') આવી.':'સર્વર સાથે જોડાણ ન થયું. ફરી પ્રયાસ કરો.'));
      button.disabled=false;button.textContent='OTP ચકાસો અને પાસવર્ડ બનાવો';
    }
  }

  /* ======================================================================
     EXISTING PASSWORD RESET FLOW (For Already-Registered Parties)
     ====================================================================== */
  /* The OTP screen itself: reached from a number with ONE record and from a
     number several records share, once the Party has picked his own. */
  function resendResetOtp(root,button){
    showError(root,'');button.disabled=true;
    state.config=state.config||null;
    cfg().then(function(c){state.config=c;return otp({action:'send',mobile:state.mobile,party_ref:state.partyRef||''});}).then(function(){
      showError(root,loginText('A new code was sent to the email on your Party record.','તમારા Party રેકોર્ડના ઈમેલ પર નવો કોડ મોકલ્યો છે.','आपके Party रिकॉर्ड के ईमेल पर नया कोड भेजा गया है।'),true);
      var code=root.querySelector('#aymEmailOtp');if(code)code.value='';
    }).catch(function(e){showResetError(root,e,button);}).finally(function(){button.disabled=false;});
  }
  function showEmailOtpStep(root,button,restart){
      renderResetHeader(root,2);
      var title=loginText('Verify your email','ઈમેલ ચકાસો','ईमेल की पुष्टि करें');
      root.querySelector('h2').textContent=title;root.querySelector('h2').setAttribute('data-no-i18n','');
      var fields=root.querySelector('.fields');fields.setAttribute('data-no-i18n','');
      var help=restart?loginText('The previous code was already verified. Send a new code if you need to return to this step.','પહેલાનો કોડ ચકાસાઈ ગયો છે. આ પગથિયે પાછા આવવા નવો કોડ મંગાવો.','पिछला कोड सत्यापित हो चुका है। इस चरण पर लौटने के लिए नया कोड मँगाएँ।'):loginText('Enter the verification code sent to the email on your Party record.','તમારા Party રેકોર્ડના ઈમેલ પર મોકલેલો ચકાસણી કોડ નાખો.','अपने Party रिकॉर्ड के ईमेल पर भेजा गया सत्यापन कोड डालें।');
      fields.innerHTML='<p class="note">'+esc(help)+'</p><label for="aymEmailOtp">'+esc(loginText('Email verification code','ઈમેલ ચકાસણી કોડ','ईमेल सत्यापन कोड'))+'</label><input id="aymEmailOtp" inputmode="numeric" autocomplete="one-time-code" maxlength="10" pattern="[0-9]{6,10}" placeholder="'+esc(loginText('Enter the code from your email','ઈમેલમાં આવેલ કોડ નાખો','ईमेल में आया कोड डालें'))+'">';
      var main=root.querySelector('[data-main]');main.hidden=false;main.textContent=loginText('Verify code','કોડ ચકાસો','कोड सत्यापित करें');main.onclick=function(){verifyOtp(root,this);};setActions(root,'reg');
      var resend=root.querySelector('[data-reg]');if(resend){resend.hidden=false;resend.textContent=loginText('Resend code','ફરી કોડ મોકલો','कोड फिर भेजें');resend.onclick=function(){resendResetOtp(root,this);};}
      var set=root.querySelector('[data-set]');if(set)set.hidden=true;
      if(button){button.disabled=false;button.textContent=loginText('Send email code','ઈમેલ કોડ મોકલો','ईमेल कोड भेजें');}
      retranslate(root);
      var otpEl=root.querySelector('#aymEmailOtp');if(otpEl)otpEl.focus();
  }
  var resetSendMessages={party_mobile_ambiguous:'આ મોબાઇલ એકથી વધુ Party રેકોર્ડમાં છે. નીચેમાંથી તમારો રેકોર્ડ પસંદ કરો.',party_email_not_configured:loginText('This Party record has no email address. Ask the Admin to add and sync one before resetting the password.','આ Party રેકોર્ડમાં ઈમેલ નથી. પાસવર્ડ રીસેટ પહેલાં Adminને ઈમેલ ઉમેરવા અને Sync કરવા કહો.','इस Party रिकॉर्ड में ईमेल नहीं है। पासवर्ड रीसेट से पहले Admin से ईमेल जोड़कर Sync करने को कहें।'),otp_rate_limited:'ઘણા OTP પ્રયાસ થયા છે. થોડી વાર પછી ફરી પ્રયાસ કરો.',otp_unavailable:'ઈમેલ OTP સેવા હાલ ઉપલબ્ધ નથી. Supabase Auth અને email template તપાસો.'};
  function showResetError(root,e,button){
    showError(root,resetSendMessages[e&&e.code]||(e&&e.status?'OTP મોકલી શકાયો નથી (સેવા ભૂલ '+e.status+').':'OTP મોકલી શકાયો નથી. નોંધાયેલ mobile અને ઈમેલ તપાસો.'));
    if(button){button.disabled=false;button.textContent='ઈમેલ OTP મોકલો';}
  }
  /* The Party picked his record on the chooser; verify THAT record, then either
     finish an unfinished registration or send the reset code to its e-mail. */
  async function resumeReset(root,mobile,partyRef,button){
    state.mobile=mobile;state.partyRef=String(partyRef||'');showError(root,'');
    if(button){button.disabled=true;button.textContent='ચકાસાઈ રહ્યું છે…';}
    try{
      var res=null,registered=false;
      try{
        res=await regApi({action:'verify_mobile',mobile:mobile,party_ref:state.partyRef});
      }catch(e){
        if(e&&e.code==='party_already_registered')registered=true;else throw e;
      }
      if(!registered&&res&&res.status==='eligible'&&!String((res.party||{}).email||'').trim()){
        state.partyRef=String(res.party_ref||state.partyRef||'');
        if(button)button.disabled=false;
        showError(root,loginText('This Party record has no email address. Ask the Admin to add and sync one before resetting the password.','આ Party રેકોર્ડમાં ઈમેલ નથી. પાસવર્ડ રીસેટ પહેલાં Adminને ઈમેલ ઉમેરવા અને Sync કરવા કહો.','इस Party रिकॉर्ड में ईमेल नहीं है। पासवर्ड रीसेट से पहले Admin से ईमेल जोड़कर Sync करने को कहें।'));
        return;
      }
      if(res&&res.party_ref)state.partyRef=String(res.party_ref);
      var sent=await otp({action:'send',mobile:mobile,party_ref:state.partyRef});
      if(sent&&sent.status==='choose'&&Array.isArray(sent.candidates)&&sent.candidates.length){
        if(button){button.disabled=false;button.textContent='ઈમેલ OTP મોકલો';}
        renderPartyChooser(root,mobile,sent.candidates,resetChooserHandlers(root,mobile,button));
        return;
      }
      showEmailOtpStep(root,button);
    }catch(e){
      showResetError(root,e,button);
    }
  }
  function resetChooserHandlers(root,mobile,button){
    return {badge:'તમારો રેકોર્ડ પસંદ કરો',hideSetLink:true,resetFlow:true,
      pick:function(ref){resumeReset(root,mobile,ref,button);},
      back:function(){startOtpFlow(root,mobile);}};
  }
  async function sendOtp(root,button){
    var mobile=norm(root.querySelector('#aymMobile').value);showError(root,'');
    if(mobile.length!==10){showError(root,'યોગ્ય 10 અંકનો મોબાઇલ નંબર નાખો.');return;}
    state.mobile=mobile;state.partyRef='';button.disabled=true;
    try{
      state.config=state.config||await cfg();
      // First check if this mobile hasn't registered yet so we can guide them straight to Registration!
      try{
        var checkRes=await regApi({action:'verify_mobile',mobile:mobile});
        if(checkRes&&checkRes.status==='choose'&&Array.isArray(checkRes.candidates)&&checkRes.candidates.length){
          button.disabled=false;
          renderPartyChooser(root,mobile,checkRes.candidates,resetChooserHandlers(root,mobile,button));
          return;
        }
        if(checkRes&&checkRes.status==='eligible'&&!String((checkRes.party||{}).email||'').trim()){
          button.disabled=false;
          state.partyRef=String(checkRes.party_ref||'');
          showError(root,loginText('This Party record has no email address. Ask the Admin to add and sync one before resetting the password.','આ Party રેકોર્ડમાં ઈમેલ નથી. પાસવર્ડ રીસેટ પહેલાં Adminને ઈમેલ ઉમેરવા અને Sync કરવા કહો.','इस Party रिकॉर्ड में ईमेल नहीं है। पासवर्ड रीसेट से पहले Admin से ईमेल जोड़कर Sync करने को कहें।'));
          return;
        }
        if(checkRes&&checkRes.party_ref)state.partyRef=String(checkRes.party_ref);
      }catch(_){}
      await otp({action:'send',mobile:mobile,party_ref:state.partyRef});
      showEmailOtpStep(root,button);
    }catch(e){
      showResetError(root,e,button);
    }
  }
  async function verifyOtp(root,button){
    var token=String(root.querySelector('#aymEmailOtp').value||'').replace(/\D/g,'');showError(root,'');
    if(token.length<6||token.length>10){showError(root,'ઈમેલમાં આવેલ 6 થી 10 અંકનો OTP નાખો.');return;}
    button.disabled=true;button.textContent='ચકાસાઈ રહ્યું છે…';
    try{
      var result=await otp({action:'verify',mobile:state.mobile,token:token,party_ref:state.partyRef||''}),session=result.session||{},user=result.user||{};
      if(!session.access_token||!session.refresh_token||!user.id||!user.email)throw new Error('invalid_code');
      state.emailSession=session;state.email=String(user.email||'').trim().toLowerCase();
      renderResetHeader(root,3);
      var title=loginText('Create a new Party password','નવો Party પાસવર્ડ બનાવો','नया Party पासवर्ड बनाएँ');
      root.querySelector('h2').textContent=title;root.querySelector('h2').setAttribute('data-no-i18n','');
      var fields=root.querySelector('.fields');fields.setAttribute('data-no-i18n','');
      fields.innerHTML='<p class="note">'+esc(loginText('Choose a new password for Party sign-in. It is separate from the Admin password.','Party Login માટે નવો પાસવર્ડ બનાવો. આ Admin પાસવર્ડથી અલગ છે.','Party Login के लिए नया पासवर्ड बनाएँ। यह Admin पासवर्ड से अलग है।'))+'</p><label for="aymNewPartyPassword">'+esc(loginText('New Party password','નવો Party પાસવર્ડ','नया Party पासवर्ड'))+'</label><input id="aymNewPartyPassword" type="password" autocomplete="new-password" minlength="8" maxlength="64" placeholder="'+esc(loginText('At least 8 characters','ઓછામાં ઓછા 8 અક્ષર','कम से कम 8 अक्षर'))+'"><label for="aymConfirmPartyPassword">'+esc(loginText('Confirm password','પાસવર્ડ ફરી લખો','पासवर्ड की पुष्टि करें'))+'</label><input id="aymConfirmPartyPassword" type="password" autocomplete="new-password" minlength="8" maxlength="64" placeholder="'+esc(loginText('Enter the same password again','એ જ પાસવર્ડ ફરી લખો','वही पासवर्ड फिर डालें'))+'">';
      button.disabled=false;button.textContent=loginText('Set Party password','Party પાસવર્ડ સેટ કરો','Party पासवर्ड सेट करें');button.onclick=function(){setPassword(root,this);};var resend=root.querySelector('[data-reg]');if(resend)resend.hidden=true;setActions(root,'');retranslate(root);root.querySelector('#aymNewPartyPassword').focus();
    }catch(e){
      var verifyMessages={party_mobile_ambiguous:'આ મોબાઇલ એકથી વધુ Party રેકોર્ડમાં છે. મોબાઇલ ફરી નાખો — પછી તમારો રેકોર્ડ પસંદ કરવાની યાદી આવશે.',invalid_code:'OTP ખોટો છે અથવા તેની સમયમર્યાદા પૂરી થઈ છે. ફરીથી OTP મંગાવીને પ્રયાસ કરો.'};
      showError(root,verifyMessages[e&&e.code]||(e&&e.status?'ઈમેલ verification સેવા તરફથી ભૂલ ('+e.status+') આવી.':'OTP verify થઈ શક્યો નથી. ફરીથી OTP મંગાવો અને પ્રયાસ કરો.'));button.disabled=false;button.textContent='ઈમેલ ચકાસો';retranslate(root);
    }
  }
  async function setPassword(root,button){
    var password=String(root.querySelector('#aymNewPartyPassword').value||''),confirm=String(root.querySelector('#aymConfirmPartyPassword').value||'');showError(root,'');
    if(password.length<8||password.length>64){showError(root,'પાસવર્ડ 8 થી 64 અક્ષરનો હોવો જોઈએ.');return;}
    if(password!==confirm){showError(root,'બંને પાસવર્ડ સરખા નથી.');return;}
    button.disabled=true;button.textContent='સેવ કરી રહ્યા છીએ…';
    var passwordSaved=false;
    try{
      var c=state.config, result=await postJson(c.url+'/functions/v1/party-password-auth',{
        apikey:c.key,Authorization:'Bearer '+state.emailSession.access_token,'Content-Type':'application/json'
      },{action:'set_password',mobile:state.mobile,password:password,party_ref:state.partyRef||''});
      if(!result||result.ok!==true)throw new Error('party_password_setup_failed');
      passwordSaved=true;
      await signIn(root,password);
    }catch(e){
      var setupMessages={
        party_auth_link_write_failed:loginText('Party identity could not be linked in Supabase. Try again shortly.','Party ઓળખ Supabaseમાં જોડાઈ નથી. થોડી વાર પછી ફરી પ્રયાસ કરો.','Supabase में Party पहचान नहीं जुड़ सकी। थोड़ी देर बाद फिर प्रयास करें।'),
        party_membership_write_failed:loginText('Party access could not be saved. Try again shortly.','Partyનું access સેવ થયું નથી. થોડી વાર પછી ફરી પ્રયાસ કરો.','Party access सेव नहीं हुआ। थोड़ी देर बाद फिर प्रयास करें।'),
        party_password_account_write_failed:loginText('Party password mapping could not be saved; the password was not changed. Try again.','Party પાસવર્ડ mapping સેવ થયું નથી; પાસવર્ડ બદલાયો નથી. ફરી પ્રયાસ કરો.','Party password mapping सेव नहीं हुई; password नहीं बदला। फिर प्रयास करें।'),
        party_auth_update_failed:loginText('Supabase could not update the Party password. Try again in a new tab.','Supabaseમાં Party પાસવર્ડ update થયો નથી. નવી tabમાં ફરી પ્રયાસ કરો.','Supabase में Party password update नहीं हुआ। नए tab में फिर प्रयास करें।'),
        party_mapping_lookup_failed:loginText('Party account mapping was not found. Ask Admin to sync the Party mobile.','Party account mapping મળ્યું નથી. Adminને Party mobile Sync કરવા કહો.','Party account mapping नहीं मिला। Admin से Party mobile sync करने को कहें।'),
        party_email_mobile_mismatch:'આ મોબાઇલ અને verified ઈમેલ એક જ synchronized Party રેકોર્ડમાં મળતા નથી. Adminએ Partyનું મોબાઇલ/ઈમેલ સાચું કરીને Sync કરવું પડશે.',
        party_mobile_ambiguous:'આ મોબાઇલ નંબર એકથી વધુ Party રેકોર્ડમાં છે. પસંદ કરેલો રેકોર્ડ મળ્યો નથી — ફરી “પાસવર્ડ ભૂલાયો?” થી શરૂ કરો.',
        email_verification_required:'ઈમેલ ચકાસણી પૂરી થઈ નથી. નોંધાયેલા ઈમેલનો OTP ફરીથી verify કરો.'
      };
      var detail=setupMessages[e&&e.code]||(e&&e.status?'પાસવર્ડ setup સેવા તરફથી ભૂલ ('+e.status+') આવી.':'પાસવર્ડ setup સેવા પૂર્ણ થઈ નથી. ઇન્ટરનેટ તપાસીને ફરી પ્રયાસ કરો.');
      showError(root,passwordSaved?'પાસવર્ડ સેવ થયો છે, પરંતુ તરત login થયું નથી. '+detail:'Party પાસવર્ડ સેટ થઈ શક્યો નથી. '+detail);button.disabled=false;button.textContent=passwordSaved?'ફરી લોગિન કરો':'Party પાસવર્ડ સેટ કરો';if(passwordSaved)button.onclick=function(){signIn(root,password).catch(function(){showError(root,'મોબાઇલ અને Party પાસવર્ડ તપાસીને ફરી લોગિન કરો.');});};
    }
  }
  function currentMobile(){var input=document.getElementById('loginUsername');return input&&input.value||'';}
  function startOtpFlow(root,prefill,preservePartyRef){
    if(!preservePartyRef)state.partyRef='';
    state.emailSession=null;
    showError(root,'');
    renderResetHeader(root,1);
    var title=loginText('Password set / reset','પાસવર્ડ સેટ / રીસેટ','पासवर्ड सेट / रीसेट');
    root.querySelector('h2').textContent=title;
    root.querySelector('h2').setAttribute('data-no-i18n','');
    var fields=root.querySelector('.fields');fields.setAttribute('data-no-i18n','');
    fields.innerHTML='<p class="note">'+esc(loginText('Enter the mobile number registered to your Party account. A verification code will be sent to the email on that record.','તમારા Party ખાતામાં નોંધાયેલ મોબાઇલ નંબર નાખો. ચકાસણી કોડ તે રેકોર્ડના ઈમેલ પર મોકલાશે.','अपने Party खाते में दर्ज मोबाइल नंबर डालें। सत्यापन कोड उस रिकॉर्ड के ईमेल पर भेजा जाएगा।'))+'</p><label for="aymMobile">'+esc(loginText('Registered mobile number','નોંધાયેલ મોબાઇલ નંબર','पंजीकृत मोबाइल नंबर'))+'</label><input id="aymMobile" type="tel" inputmode="numeric" autocomplete="tel" placeholder="'+esc(loginText('10-digit mobile number','10 અંકનો નંબર','10 अंकों का मोबाइल नंबर'))+'" value="'+esc(prefill||'')+'">';
    var main=root.querySelector('[data-main]');main.hidden=false;main.disabled=false;main.textContent=loginText('Send email code','ઈમેલ કોડ મોકલો','ईमेल कोड भेजें');main.onclick=function(){sendOtp(root,this);};setActions(root,'');
    var set=root.querySelector('[data-set]');if(set)set.hidden=true;
    var reg=root.querySelector('[data-reg]');if(reg)reg.hidden=true;
    retranslate(root);
    setTimeout(function(){var el=root.querySelector('#aymMobile');if(el)el.focus();},20);
  }
  function loginEntry(value){
    var raw=String(value==null?'':value).trim();
    if(raw.indexOf('@')>=0){
      var root=shell('');
      emailDoorOverlay(root);
      var emailRoot=document.getElementById(overlayId);
      var emailInput=emailRoot&&emailRoot.querySelector('#aymPartyEmail');
      if(emailInput)emailInput.value=raw.toLowerCase();
      return emailRoot||root;
    }
    return shell(norm(raw));
  }
  function setupEntry(value){var mobile=value&&String(value).indexOf('@')<0?norm(value):'',root=shell('');startOtpFlow(root,mobile);if(mobile.length===10)sendOtp(root,root.querySelector('[data-main]'));}
  function registerEntry(value){var mobile=value&&String(value).indexOf('@')<0?norm(value):'',root=shell('');startRegistrationFlow(root,mobile);if(mobile.length===10)verifyRegistrationMobile(root,root.querySelector('[data-main]'));return root;}
  window.AYMPartyPasswordLogin={open:loginEntry,setup:setupEntry,register:registerEntry,login:loginFromMain,loginEmail:loginEmailFromMain};
  window.aymTryCloudAdminLogin=tryCloudAdminLogin;
  function install(){
    var api=window.AYMPO;if(!api)return false;
    if(!api.loginWithPhone||!api.loginWithPhone.__aymSeparatePassword){
      loginEntry.__aymSeparatePassword=true;
      api.loginWithPhone=loginEntry;api.loginWithOtp=loginEntry;
    }
    /* the card once carried a hidden "Party Password Login" button; the one-door Login button
       now hands straight to loginFromMain, so that element (and its handler) are gone */
    var regLink=document.getElementById('loginRegisterPartyLink');
    if(regLink&&!regLink.dataset.aymRegBound){regLink.dataset.aymRegBound='1';regLink.onclick=function(){registerEntry(currentMobile());};}
    var setup=document.getElementById('loginCreatePartyLink');
    if(setup&&!setup.dataset.aymSetupBound){setup.dataset.aymSetupBound='1';setup.onclick=function(){setupEntry(currentMobile());};}
    if(!window.__aymPartyPasswordRestoreStarted){
      var saved={};try{saved=partyAuthPeek()||{};}catch(_){}
      if(saved.portal&&typeof api.restorePartyCloud==='function'){
        window.__aymPartyPasswordRestoreStarted=true;
        try{
          var restoration=api.restorePartyCloud();
          /* This caller may own the shared started flag and suppress the Party
             cloud boot timer. It must therefore own the truthy-fulfillment
             follow-up too; false and rejection remain quiet and fail closed. */
          Promise.resolve(restoration).then(function(restored){
            if(!restored)return;
            try{if(window.AYMPartyCloud&&typeof window.AYMPartyCloud.pushConnect==='function')window.AYMPartyCloud.pushConnect();}catch(_){}
            try{if(window.AYMPartyCloud&&typeof window.AYMPartyCloud.syncLive==='function')setTimeout(function(){try{window.AYMPartyCloud.syncLive(false,true);}catch(_){}},300);}catch(_){}
          },function(){});
        }catch(_){}
      }
    }
    return !!(regLink && setup);
  }
  if(!install()){
    var attempts=0;
    var installTimer=window.setInterval(function(){
      attempts++;
      if(install()||attempts>=40)window.clearInterval(installTimer);
    },250);
  }
})();
