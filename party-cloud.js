/* Authenticated read-only Party portal + Fast Live Sync & Submissions Status. Supabase RLS chooses rows by verified Party identity. */
(function () {
  'use strict';
  if (typeof window.CS !== 'function') {
    window.CS = function () {
      try { return typeof currentSession === 'undefined' ? null : currentSession; }
      catch (e) { return null; }
    };
  }

  var liveChannel = null;
  try {
    if (typeof BroadcastChannel === 'function') {
      liveChannel = new BroadcastChannel('aym_live_sync_v1');
    }
  } catch (_) {}

  function broadcastChange(kind) {
    try {
      if (liveChannel) liveChannel.postMessage({ kind: kind || 'change', ts: Date.now() });
    } catch (_) {}
  }
  window.aymBroadcastLiveSync = broadcastChange;

  async function rows(config, auth) {
    const response = await fetch(config.url + '/rest/v1/rpc/aym_my_party_data', {
      method: 'POST', cache: 'no-store',
      headers: { apikey: config.key, Authorization: 'Bearer ' + auth.access_token, 'Content-Type': 'application/json' },
      body: '{}'
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error('Party cloud access failed (' + response.status + '). Ask the Admin to check setup.');
    if (!Array.isArray(result)) throw new Error('Invalid Party cloud response.');
    return result;
  }

  function session(){try{return (typeof window.CS==='function'&&window.CS())||window.currentSession||null;}catch(e){return null;}}
  function config(){
    var saved={};try{saved=JSON.parse(localStorage.getItem('aym_phone_auth_v1')||'{}')||{};}catch(e){}
    var url='';try{url=typeof window.supabaseBaseUrl==='function'?window.supabaseBaseUrl():'';}catch(e){}
    return {url:String(saved.supabaseUrl||url||'https://ixpigzyecddpzxkedlso.supabase.co').replace(/\/+$/,''),key:String(saved.publishableKey||'')};
  }

  var verifiedCache = { token: '', user: null, verifiedAt: 0 };

  async function partyToken(forceVerify){
    var saved={};try{saved=JSON.parse(localStorage.getItem('aym_phone_auth_v1')||'{}')||{};}catch(e){}
    var cfg=config();if(!saved.portal||!saved.refresh_token||saved.supabaseUrl!==cfg.url||saved.publishableKey!==cfg.key)throw new Error('Party cloud session missing. Sign in again.');
    var auth={access_token:saved.access_token,refresh_token:saved.refresh_token,expires_in:Math.max(1,Math.floor(((saved.expires_at||0)-Date.now())/1000))};
    var refreshed=false;
    if(!saved.expires_at||saved.expires_at<Date.now()+60000){
      var tokenResponse=await fetch(cfg.url+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:cfg.key,Authorization:'Bearer '+cfg.key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:saved.refresh_token})});
      auth=await tokenResponse.json().catch(function(){return null;});if(!tokenResponse.ok||!auth||!auth.access_token)throw new Error('Party cloud session expired. Sign in again.');
      saved.access_token=auth.access_token;saved.refresh_token=auth.refresh_token||saved.refresh_token;saved.expires_at=Date.now()+Number(auth.expires_in||3600)*1000;
      try{localStorage.setItem('aym_phone_auth_v1',JSON.stringify(saved));}catch(e){}
      refreshed=true;
    }
    if (!forceVerify && !refreshed && verifiedCache.token === auth.access_token && verifiedCache.user && Date.now() - verifiedCache.verifiedAt < 5 * 60 * 1000) {
      return { cfg: cfg, auth: auth, user: verifiedCache.user, saved: saved };
    }
    var check=await fetch(cfg.url+'/auth/v1/user',{headers:{apikey:cfg.key,Authorization:'Bearer '+auth.access_token},cache:'no-store'}),user=await check.json().catch(function(){return null;});
    var emailSession=!!(user&&user.email_confirmed_at&&String(user.email||'').trim().toLowerCase()===String(saved.email||'').trim().toLowerCase());
    var partyPasswordSession=!!(user&&user.email_confirmed_at&&user.app_metadata&&user.app_metadata.aym_party_login===true);
    if(!check.ok||!user||String(user.id||'')!==String(saved.user_id||'')||(!emailSession&&!partyPasswordSession))throw new Error('Verified Party session required. Sign in again.');
    verifiedCache = { token: auth.access_token, user: user, verifiedAt: Date.now() };
    return {cfg:cfg,auth:auth,user:user,saved:saved};
  }

  var partySyncState = {
    busy: false,
    booted: false,
    portalUpdatedAt: '',
    formsUpdatedAt: '',
    requestsUpdatedAt: '',
    lastCheckTs: 0
  };

  async function fetchPartySyncState(state) {
    var response = await fetch(state.cfg.url + '/rest/v1/rpc/aym_my_party_sync_state', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        apikey: state.cfg.key,
        Authorization: 'Bearer ' + state.auth.access_token,
        'Content-Type': 'application/json'
      },
      body: '{}'
    });
    if (!response.ok) return null;
    return await response.json().catch(function () { return null; });
  }

  async function syncLive(force, silent) {
    var current = session();
    if (!current || current.role !== 'party' || !window.aymPartyReadOnlyCloud) return false;
    if (partySyncState.busy) return false;
    if (!force && Date.now() - partySyncState.lastCheckTs < 1200) return false;
    partySyncState.busy = true;
    partySyncState.lastCheckTs = Date.now();
    var updated = false;
    try {
      var state = await partyToken(false);
      var meta = force ? null : await fetchPartySyncState(state);
      var remotePortalTs = meta && meta.portal_updated_at ? String(meta.portal_updated_at) : '';
      var remoteFormsTs = meta && meta.forms_updated_at ? String(meta.forms_updated_at) : '';
      var remoteReqsTs = meta && meta.requests_updated_at ? String(meta.requests_updated_at) : '';

      var needPortalPull = force || !meta || !partySyncState.booted || (remotePortalTs && remotePortalTs !== partySyncState.portalUpdatedAt);
      if (needPortalPull) {
        var list = await rows(state.cfg, state.auth);
        var parts = String(current.userId || current.id || '').split(':');
        var matched = null;
        if (parts.length >= 4 && parts[0] === 'cloud') {
          var orgId = parts[1], syncKey = parts.slice(2, -1).join(':'), pRef = parts[parts.length - 1];
          matched = list.find(function (r) {
            return String(r.organization_id) === orgId && String(r.sync_key) === syncKey && String(r.party_ref) === pRef;
          });
        }
        if (!matched && list.length === 1) matched = list[0];
        if (matched) {
          var prevPortalTs = partySyncState.portalUpdatedAt;
          partySyncState.portalUpdatedAt = String(matched.updated_at || remotePortalTs || new Date().toISOString());
          window.aymPartyLastLiveSyncAt = partySyncState.portalUpdatedAt;
          if (window.AYMPO && typeof window.AYMPO.applyPartyLiveRow === 'function') {
            updated = window.AYMPO.applyPartyLiveRow(matched);
          }
          if (partySyncState.booted && prevPortalTs && prevPortalTs !== partySyncState.portalUpdatedAt && !silent) {
            if (typeof window.showToast === 'function') window.showToast('⚡ એડમિન તરફથી નવો હિસાબ અપડેટ થયો!');
          }
        }
      }

      if (meta) {
        var statusChanged = partySyncState.booted && (
          (remoteFormsTs && remoteFormsTs !== partySyncState.formsUpdatedAt) ||
          (remoteReqsTs && remoteReqsTs !== partySyncState.requestsUpdatedAt)
        );
        if (remoteFormsTs) partySyncState.formsUpdatedAt = remoteFormsTs;
        if (remoteReqsTs) partySyncState.requestsUpdatedAt = remoteReqsTs;
        window.aymPartySubmissionCounts = {
          forms: Number(meta.forms_count || 0),
          requests: Number(meta.requests_count || 0)
        };
        if (statusChanged && !silent && typeof window.showToast === 'function') {
          window.showToast('🔔 એડમિને તમારી અરજી / વિનંતીની સ્થિતિ અપડેટ કરી!');
        }
      }
      partySyncState.booted = true;
      return updated || !!force;
    } catch (_) {
      return false;
    } finally {
      partySyncState.busy = false;
    }
  }

  window.AYMPartyCloud = { rows: rows, syncLive: syncLive, broadcastChange: broadcastChange };

  var api=window.AYMPO;
  if(api){
    api.updatePartyProfile=async function(profile){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)throw new Error('Party cloud sign-in required.');
      var state=await partyToken(true),parts=String(current.userId||current.id||'').split(':');
      if(parts.length<4||parts[0]!=='cloud')throw new Error('Party ledger identity is invalid.');
      var response=await fetch(state.cfg.url+'/rest/v1/rpc/aym_update_my_party_profile',{method:'POST',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_organization_id:parts[1],p_sync_key:parts.slice(2,-1).join(':'),p_party_ref:parts[parts.length-1],p_name:String(profile.name||''),p_father_name:String(profile.fatherName||''),p_address:String(profile.address||''),p_occupation:String(profile.occupation||'')})});
      var result=await response.json().catch(function(){return null;});if(!response.ok)throw new Error(result&&result.message||'Profile update failed ('+response.status+').');
      broadcastChange('party_profile');
      setTimeout(function(){syncLive(true,true);},150);
      return result;
    };
    api.changePartyPassword=async function(password){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)throw new Error('Party cloud sign-in required.');
      if(typeof password!=='string'||password.length<8)throw new Error('પાસવર્ડ ઓછામાં ઓછા 8 અક્ષરનો હોવો જોઈએ.');
      var state=await partyToken(true);
      var response=await fetch(state.cfg.url+'/auth/v1/user',{method:'PUT',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({password:password})});
      var result=await response.json().catch(function(){return null;});if(!response.ok)throw new Error(result&&result.msg||result&&result.message||'Password update failed ('+response.status+').');return result;
    };
    api.submitPartyRequest=async function(subject,message){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)throw new Error('Party cloud sign-in required.');
      var state=await partyToken(false),parts=String(current.userId||current.id||'').split(':');
      if(parts.length<4||parts[0]!=='cloud')throw new Error('Party ledger identity is invalid.');
      var response=await fetch(state.cfg.url+'/rest/v1/rpc/aym_submit_party_request',{method:'POST',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_organization_id:parts[1],p_sync_key:parts.slice(2,-1).join(':'),p_party_ref:parts[parts.length-1],p_subject:String(subject||''),p_message:String(message||'')})});
      var result=await response.json().catch(function(){return null;});if(!response.ok)throw new Error(result&&result.message||'Request submit failed ('+response.status+').');
      broadcastChange('party_request');
      setTimeout(function(){syncLive(false,true);},200);
      return result;
    };
    api.submitPartyForm=async function(formType,payload){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)throw new Error('Party cloud sign-in required.');
      if(['loan_application','guarantor_change'].indexOf(formType)<0)throw new Error('Invalid form type.');
      var state=await partyToken(false),parts=String(current.userId||current.id||'').split(':');
      if(parts.length<4||parts[0]!=='cloud')throw new Error('Party ledger identity is invalid.');
      var response=await fetch(state.cfg.url+'/rest/v1/rpc/aym_submit_party_form',{method:'POST',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_organization_id:parts[1],p_sync_key:parts.slice(2,-1).join(':'),p_party_ref:parts[parts.length-1],p_form_type:formType,p_payload:payload})});
      var result=await response.json().catch(function(){return null;});if(!response.ok)throw new Error(result&&result.message||'Form submit failed ('+response.status+').');
      broadcastChange('party_form');
      setTimeout(function(){syncLive(false,true);},200);
      return result;
    };
    api.listMyPartyForms=async function(){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)return [];
      var state=await partyToken(false),parts=String(current.userId||current.id||'').split(':');
      if(parts.length<4||parts[0]!=='cloud')return [];
      var orgId=parts[1],pRef=parts[parts.length-1];
      var response=await fetch(state.cfg.url+'/rest/v1/aym_party_forms?select=id,form_type,payload,status,admin_note,created_at,updated_at&organization_id=eq.'+encodeURIComponent(orgId)+'&party_ref=eq.'+encodeURIComponent(pRef)+'&order=created_at.desc&limit=50',{headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token},cache:'no-store'});
      var result=await response.json().catch(function(){return [];});
      return response.ok&&Array.isArray(result)?result:[];
    };
    api.listMyPartyRequests=async function(){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)return [];
      var state=await partyToken(false),parts=String(current.userId||current.id||'').split(':');
      if(parts.length<4||parts[0]!=='cloud')return [];
      var orgId=parts[1],pRef=parts[parts.length-1];
      var response=await fetch(state.cfg.url+'/rest/v1/aym_party_requests?select=id,subject,message,status,created_at,updated_at&organization_id=eq.'+encodeURIComponent(orgId)+'&party_ref=eq.'+encodeURIComponent(pRef)+'&order=created_at.desc&limit=50',{headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token},cache:'no-store'});
      var result=await response.json().catch(function(){return [];});
      return response.ok&&Array.isArray(result)?result:[];
    };
    api.listAdminPartyForms=async function(){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var response=await fetch(cfg.url+'/rest/v1/aym_party_forms?select=id,organization_id,party_ref,party_name,party_email,form_type,payload,status,admin_note,created_at,updated_at&organization_id=eq.'+encodeURIComponent(auth.organizationId)+'&order=created_at.desc&limit=100',{headers:window.supabaseHeaders(),cache:'no-store'});
      var result=await response.json().catch(function(){return null;});if(!response.ok||!Array.isArray(result))throw new Error(result&&result.message||'Could not load Party forms ('+response.status+').');return result;
    };
    api.updateAdminPartyForm=async function(id,status,note){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      if(['pending','reviewing','approved','rejected'].indexOf(status)<0)throw new Error('Invalid form status.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var response=await fetch(cfg.url+'/rest/v1/aym_party_forms?id=eq.'+encodeURIComponent(id)+'&organization_id=eq.'+encodeURIComponent(auth.organizationId),{method:'PATCH',headers:Object.assign({},window.supabaseHeaders(),{Prefer:'return=minimal'}),body:JSON.stringify({status:status,admin_note:String(note||'').slice(0,2000)})});
      if(!response.ok){var result=await response.json().catch(function(){return null;});throw new Error(result&&result.message||'Could not update form ('+response.status+').');}
      broadcastChange('admin_form_status');
      return true;
    };
    api.listAdminPartyRequests=async function(){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var response=await fetch(cfg.url+'/rest/v1/aym_party_requests?select=id,organization_id,sync_key,party_ref,party_name,party_email,subject,message,status,created_at,updated_at&organization_id=eq.'+encodeURIComponent(auth.organizationId)+'&order=created_at.desc&limit=100',{headers:window.supabaseHeaders(),cache:'no-store'});
      var result=await response.json().catch(function(){return null;});if(!response.ok||!Array.isArray(result))throw new Error(result&&result.message||'Could not load Party requests ('+response.status+').');return result;
    };
    api.updateAdminPartyRequest=async function(id,status){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      if(['new','reviewing','resolved'].indexOf(status)<0)throw new Error('Invalid request status.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var response=await fetch(cfg.url+'/rest/v1/aym_party_requests?id=eq.'+encodeURIComponent(id)+'&organization_id=eq.'+encodeURIComponent(auth.organizationId),{method:'PATCH',headers:Object.assign({},window.supabaseHeaders(),{Prefer:'return=minimal'}),body:JSON.stringify({status:status})});
      if(!response.ok){var result=await response.json().catch(function(){return null;});throw new Error(result&&result.message||'Could not update request ('+response.status+').');}
      broadcastChange('admin_request_status');
      return true;
    };
  }
  function loadRequestUi(){
    if(document.querySelector('script[data-aym-party-requests]'))return;
    var script=document.createElement('script');script.src='./party-requests.js?v=party-request-live-6';script.async=true;script.dataset.aymPartyRequests='1';document.head.appendChild(script);
  }
  function loadMobileEmailLogin(){
    if(document.querySelector('script[data-aym-mobile-email-login]'))return;
    var script=document.createElement('script');script.src='./party-mobile-email-login.js?v=party-mobile-reg-1';script.async=true;script.dataset.aymMobileEmailLogin='1';document.head.appendChild(script);
  }
  loadRequestUi();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',loadMobileEmailLogin,{once:true});else loadMobileEmailLogin();
  setTimeout(function(){
    if(!location.hash.includes('access_token=')&&!window.__aymPartyPasswordRestoreStarted&&window.AYMPO&&window.AYMPO.restorePartyCloud){
      window.__aymPartyPasswordRestoreStarted=true;
      window.AYMPO.restorePartyCloud().then(function(){
        setTimeout(function(){ syncLive(false, true); }, 800);
      }).catch(function(){});
    }
  },800);

  // Fast 3.5-second lightweight sync check + instant wake/focus/BroadcastChannel triggers for Party Portal.
  setInterval(function () {
    if (!document.hidden) syncLive(false, false);
  }, 3500);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) setTimeout(function () { syncLive(false, false); }, 120);
  });
  window.addEventListener('focus', function () {
    setTimeout(function () { syncLive(false, false); }, 120);
  });
  window.addEventListener('online', function () {
    setTimeout(function () { syncLive(true, false); }, 200);
  });
  if (liveChannel) {
    liveChannel.addEventListener('message', function () {
      setTimeout(function () { syncLive(false, false); }, 80);
      if (typeof window.aymPullNow === 'function') setTimeout(window.aymPullNow, 80);
    });
  }
})();
