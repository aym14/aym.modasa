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

  /* ---- one Gujarati voice for every refusal --------------------------------
     The database refuses in English and with a reason: an invite that expired, a
     loan that is not yours, a party account that was never linked to the ledger.
     Shown as-is, a Party reads a sentence it cannot act on. Every refusal that has
     a meaning in this product is said again in the language of the screen; the
     rest keeps the server's text plus its code, so nothing is invented. */
  var PARTY_ERRORS = [
    [/not linked to this ledger/i, 'તમારું પાર્ટી ખાતું આ લેજર સાથે જોડાયેલું નથી — એડમિનને કહો કે ખાતું ફરી જોડે.'],
    [/verified email/i, 'ઈમેલ ચકાસાયેલી સાઇન-ઇન જરૂરી છે — ફરી લોગિન કરો.'],
    [/loan application has an invalid mobile/i, 'લોન અરજીમાં મોબાઇલ નંબર ખોટો છે — ૧૦ અંકનો નંબર લખો.'],
    [/loan slab does not match/i, 'આ રકમનો લોન સ્લેબ મળ્યો નથી — લોન સ્લેબ પસંદ કરી ફરી મોકલો.'],
    [/guarantor count does not match/i, 'આ સ્લેબ માટે જરૂરી જામીનદારની સંખ્યા પૂરી ભરો.'],
    [/loan terms are not accepted/i, 'લોનની શરતો વાંચીને સ્વીકારો પછી મોકલો.'],
    [/already have an active loan/i, 'તમારી ચાલુ લોન બાકી છે — પહેલાં તે પૂરી કરો, પછી નવી અરજી થશે.'],
    [/guarantor list changed/i, 'જામીનદાર યાદી બદલાઈ ગઈ છે — તાજી લોન વિગત જોઈ ફરી ચેક કરો.'],
    [/new guarantor does not match/i, 'નવો જામીનદાર સભ્ય યાદીમાં મળતો નથી — નામ બરાબર લખો.'],
    [/entry not found in the snapshot/i, 'એન્ટ્રી હજુ ક્લાઉડ પર પહોંચી નથી — થોડી વાર પછી “લેજરમાં નાખો” ફરી દબાવો.'],
    [/at least one guarantor/i, 'ઓછામાં ઓછો એક જામીનદાર જરૂરી છે.'],
    [/invalid guarantor details/i, 'જામીનદારની વિગતો ખોટી છે — ૧ કે ૨ જામીનદાર, નામ ૨ થી ૧૬૦ અક્ષર.'],
    [/loan application has missing or invalid/i, 'લોન અરજીની વિગતો અધૂરી કે ખોટી છે — રકમ, હેતુ, મોબાઇલ અને જામીનદાર તપાસો.'],
    [/select a loan belonging/i, 'તમારા ખાતાની લોન પસંદ કરો — બીજાની લોન પર અરજી થઈ શકે નહીં.'],
    [/guarantor change/i, 'જામીનદાર બદલીની અરજીની વિગતો અધૂરી કે ખોટી છે.'],
    [/form is too large/i, 'અરજી ઘણી મોટી છે — વિગતો ટૂંકી કરો.'],
    [/already waiting for a decision/i, 'આ પ્રકારની અરજી પહેલેથી બાકી છે — એનો નિર્ણય થાય પછી નવી મોકલો.'],
    [/already closed/i, 'આ અરજી પર નિર્ણય થઈ ગયો છે — હવે બદલી શકાય નહીં.'],
    [/status change is not allowed/i, 'આ સ્થિતિ બદલવાની પરવાનગી નથી.'],
    [/application is not yours/i, 'આ અરજી તમારી નથી.'],
    [/invalid form/i, 'અરજીનો પ્રકાર ખોટો છે.'],
    [/subject must be/i, 'વિષય ૨ થી ૧૨૦ અક્ષરનો રાખો.'],
    [/message must be/i, 'સંદેશ ૨ થી ૪૦૦૦ અક્ષરનો રાખો.'],
    [/profile details are invalid/i, 'પ્રોફાઇલની વિગતો ખોટી છે — નામ જરૂરી, બાકીની માહિતી મર્યાદામાં રાખો.'],
    [/party profile not found/i, 'લેજરમાં તમારી પાર્ટી મળી નહીં — એડમિનને કહો કે લેજર સિંક કરે.'],
    [/ledger not found/i, 'લેજર મળ્યું નહીં — એડમિનને કહો કે લેજર સિંક કરે.'],
    [/session missing|session expired|sign in again/i, 'તમારું સેશન સમાપ્ત થયું છે — ફરી લોગિન કરો.'],
    [/party cloud sign-in required/i, 'પાર્ટી ક્લાઉડ સાઇન-ઇન જરૂરી છે — ફરી લોગિન કરો.'],
    [/invalid registration invite/i, 'રજિસ્ટ્રેશન લિંક ખોટી છે — એડમિન પાસેથી નવી લિંક લો.'],
    [/invite is invalid or expired/i, 'લિંકનો સમય પૂરો થઈ ગયો કે વપરાઈ ગઈ — એડમિન પાસેથી નવી લિંક લો.'],
    [/valid 10 digit mobile/i, 'મોબાઇલ નંબર ૧૦ અંકનો હોવો જોઈએ.'],
    [/party details are incomplete/i, 'વિગતો અધૂરી છે — નામ, પિતાનું નામ અને સરનામું ભરો.'],
    [/already exists in this ledger/i, 'આ મોબાઇલ કે ઈમેલ આ લેજરમાં પહેલેથી છે.'],
    [/already exists in a ledger/i, 'આ મોબાઇલ કે ઈમેલ પહેલેથી નોંધાયેલા છે.'],
    [/password.*(short|8)/i, 'પાસવર્ડ ઓછામાં ઓછા ૮ અક્ષરનો રાખો.']
  ];
  function friendly(message){
    var raw=String(message==null?'':message).trim();
    if(!raw)return 'ફરી પ્રયાસ કરો.';
    for(var i=0;i<PARTY_ERRORS.length;i++){if(PARTY_ERRORS[i][0].test(raw))return PARTY_ERRORS[i][1];}
    return raw;
  }
  window.aymPartyErrorText = friendly;
  var PARTY_AUTH_KEY='aym_phone_auth_v1';
  function partyAuthPeek(){
    var value=null,raw=null;
    try{raw=sessionStorage.getItem(PARTY_AUTH_KEY);value=raw===null?null:JSON.parse(raw);}catch(e){return null;}
    if(value)return value;
    try{raw=localStorage.getItem(PARTY_AUTH_KEY);value=raw===null?null:JSON.parse(raw);}catch(e){return null;}
    return value;
  }
  function partyAuthRead(){
    var value=null,tabRaw=null,localRaw=null;
    try{tabRaw=sessionStorage.getItem(PARTY_AUTH_KEY);localRaw=localStorage.getItem(PARTY_AUTH_KEY);}catch(e){return null;}
    try{value=tabRaw===null?null:JSON.parse(tabRaw);}catch(e){return null;}
    if(value){
      try{localStorage.removeItem(PARTY_AUTH_KEY);if(localStorage.getItem(PARTY_AUTH_KEY)!==null)return null;}catch(e){return null;}
      return value;
    }
    /* One-time compatibility migration for sessions created by older releases.
       JSON "null" is not a tab session and must not hide the legacy value.
       Malformed/unreadable data and failed read-backs fail closed rather than
       falling through to another provider with a different role. */
    try{value=localRaw===null?null:JSON.parse(localRaw);}catch(e){return null;}
    if(!value)return null;
    try{
      var serialized=JSON.stringify(value);
      sessionStorage.setItem(PARTY_AUTH_KEY,serialized);localStorage.removeItem(PARTY_AUTH_KEY);
      if(sessionStorage.getItem(PARTY_AUTH_KEY)!==serialized||localStorage.getItem(PARTY_AUTH_KEY)!==null)return null;
    }catch(e){return null;}
    return value;
  }
  function partyAuthWrite(value){
    var serialized;
    try{
      serialized=JSON.stringify(value);sessionStorage.setItem(PARTY_AUTH_KEY,serialized);
      if(sessionStorage.getItem(PARTY_AUTH_KEY)!==serialized)return false;
      localStorage.removeItem(PARTY_AUTH_KEY);if(localStorage.getItem(PARTY_AUTH_KEY)!==null)return false;
      return true;
    }catch(e){return false;}
  }
  function partyAuthRemove(){
    var ok=true;
    try{sessionStorage.removeItem(PARTY_AUTH_KEY);if(sessionStorage.getItem(PARTY_AUTH_KEY)!==null)ok=false;}catch(e){ok=false;}
    try{localStorage.removeItem(PARTY_AUTH_KEY);if(localStorage.getItem(PARTY_AUTH_KEY)!==null)ok=false;}catch(e){ok=false;}
    return ok;
  }
  window.aymPartyAuthPeek=partyAuthPeek;window.aymPartyAuthRead=partyAuthRead;window.aymPartyAuthWrite=partyAuthWrite;window.aymPartyAuthRemove=partyAuthRemove;
  function session(){try{return (typeof window.CS==='function'&&window.CS())||window.currentSession||null;}catch(e){return null;}}
  function visibleApplication(row){
    if (!row || typeof row !== 'object') return false;
    var status = String(row.status || '').trim().toLowerCase();
    if (row.voided === true || row.voided === 'true' || row.deleted === true || row.deleted === 'true' || row.isDeleted === true || row.deletedAt || ['void','voided','deleted'].indexOf(status) >= 0) return false;
    if (row.form_type === 'loan_application' && ['cancelled','canceled','withdrawn'].indexOf(status) >= 0) return false;
    var marked = typeof window.aymLoanDeletedId === 'function' ? window.aymLoanDeletedId : function () { return false; };
    if (row.form_type === 'loan_application' && marked('application', String(row.id || '').toLowerCase())) {
      var known = typeof window.aymprBookedLoanFor === 'function' ? window.aymprBookedLoanFor(row.id) : null;
      if (!known || known.voided) return false;
    }
    if (row.form_type === 'guarantor_change') {
      var fd = row.payload && row.payload.form_data || {};
      if (marked('record', fd.loanRecordId) || marked('form', fd.loanFormId)) return false;
    }
    return true;
  }
  window.aymprVisibleApplication = visibleApplication;
  function config(){
    var saved=partyAuthRead()||{};
    var url='';try{url=typeof window.supabaseBaseUrl==='function'?window.supabaseBaseUrl():'';}catch(e){}
    return {url:String(saved.supabaseUrl||url||'https://ixpigzyecddpzxkedlso.supabase.co').replace(/\/+$/,''),key:String(saved.publishableKey||'')};
  }

  var verifiedCache = { token: '', user: null, verifiedAt: 0 };

  function partySyncIdentity(current){
    var value=current||{};
    /* Keep primitives, not the mutable currentSession object: a login may
       replace or edit that object while this operation is awaiting I/O. */
    return {
      role:String(value.role||''),userId:String(value.userId||''),id:String(value.id||''),
      partyId:String(value.partyId||''),loggedAt:String(value.loggedAt||''),authUserId:String(value.authUserId||'')
    };
  }
  function partySyncCancelled(current){
    if(window.__aymSessionTransitionBlocked===true)return true;
    var latest=session(),expected=partySyncIdentity(current),actual=partySyncIdentity(latest);
    if(!latest||actual.role!=='party'||!window.aymPartyReadOnlyCloud)return true;
    return expected.role!==actual.role||expected.userId!==actual.userId||expected.id!==actual.id||
      expected.partyId!==actual.partyId||expected.loggedAt!==actual.loggedAt||expected.authUserId!==actual.authUserId;
  }
  function partyAuthVersion(saved){
    var value=saved||{};
    return JSON.stringify([value.user_id,value.email,value.phone,value.access_token,value.refresh_token,
      value.expires_at,value.portal,value.supabaseUrl,value.publishableKey,value.authMode]);
  }

  async function partyToken(forceVerify){
    var owner=partySyncIdentity(session()),saved=null,authVersion='';
    if(partySyncCancelled(owner))throw new Error('Party cloud session changed. Sign in again.');
    saved=partyAuthRead()||{};authVersion=partyAuthVersion(saved);
    if(owner.authUserId&&String(saved.user_id||'')!==owner.authUserId)throw new Error('Party cloud session changed. Sign in again.');
    function cancelled(){
      return partySyncCancelled(owner)||partyAuthVersion(partyAuthPeek())!==authVersion;
    }
    var cfg=config();if(!saved.portal||!saved.refresh_token||saved.supabaseUrl!==cfg.url||saved.publishableKey!==cfg.key)throw new Error('Party cloud session missing. Sign in again.');
    if(cancelled())throw new Error('Party cloud session changed. Sign in again.');
    var auth={access_token:saved.access_token,refresh_token:saved.refresh_token,expires_in:Math.max(1,Math.floor(((saved.expires_at||0)-Date.now())/1000))};
    var refreshed=false;
    if(!saved.expires_at||saved.expires_at<Date.now()+60000){
      var tokenResponse=await fetch(cfg.url+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:cfg.key,Authorization:'Bearer '+cfg.key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:saved.refresh_token})});
      if(cancelled())throw new Error('Party cloud session changed. Sign in again.');
      auth=await tokenResponse.json().catch(function(){return null;});
      if(cancelled())throw new Error('Party cloud session changed. Sign in again.');
      if(!tokenResponse.ok||!auth||!auth.access_token)throw new Error('Party cloud session expired. Sign in again.');
      saved.access_token=auth.access_token;saved.refresh_token=auth.refresh_token||saved.refresh_token;saved.expires_at=Date.now()+Number(auth.expires_in||3600)*1000;
      if(!partyAuthWrite(saved))throw new Error('Party cloud session could not be saved. Sign in again.');
      authVersion=partyAuthVersion(saved);refreshed=true;
    }
    if (!forceVerify && !refreshed && verifiedCache.token === auth.access_token && verifiedCache.user && Date.now() - verifiedCache.verifiedAt < 5 * 60 * 1000) {
      if(cancelled())throw new Error('Party cloud session changed. Sign in again.');
      return { cfg: cfg, auth: auth, user: verifiedCache.user, saved: saved };
    }
    var check=await fetch(cfg.url+'/auth/v1/user',{headers:{apikey:cfg.key,Authorization:'Bearer '+auth.access_token},cache:'no-store'});
    if(cancelled())throw new Error('Party cloud session changed. Sign in again.');
    var user=await check.json().catch(function(){return null;});
    if(cancelled())throw new Error('Party cloud session changed. Sign in again.');
    var emailSession=!!(user&&user.email_confirmed_at&&String(user.email||'').trim().toLowerCase()===String(saved.email||'').trim().toLowerCase());
    var partyPasswordSession=!!(user&&user.email_confirmed_at&&user.app_metadata&&user.app_metadata.aym_party_login===true);
    if(!check.ok||!user||String(user.id||'')!==String(saved.user_id||'')||(!emailSession&&!partyPasswordSession))throw new Error('Verified Party session required. Sign in again.');
    verifiedCache = { token: auth.access_token, user: user, verifiedAt: Date.now() };
    return {cfg:cfg,auth:auth,user:user,saved:saved};
  }

  var PARTY_RESET_SEEN_PREFIX = 'aym_global_reset_seen_v1:';
  async function checkPartyGlobalReset(state, current){
    var parts=String(current.userId || current.id || '').split(':');
    if(parts.length<4 || parts[0]!=='cloud')return false;
    var orgId=String(parts[1]||'');
    if(!orgId)return false;
    var response=await fetch(state.cfg.url+'/rest/v1/rpc/aym_read_ledger_reset_epoch',{
      method:'POST',cache:'no-store',
      headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},
      body:JSON.stringify({p_organization_id:orgId})
    });
    if(!response.ok)return false;
    var epoch=String(await response.json().catch(function(){return '';} )||'');
    if(partySyncCancelled(current))return false;
    var seen=null;
    try{seen=localStorage.getItem(PARTY_RESET_SEEN_PREFIX+orgId);}catch(e){}
    if(epoch && seen!==epoch){
      try{localStorage.setItem(PARTY_RESET_SEEN_PREFIX+orgId,epoch);}catch(e){}
      try{if(window.AYMPO&&typeof window.AYMPO.clearAfterGlobalReset==='function')window.AYMPO.clearAfterGlobalReset();}catch(e){}
      try{window.location.reload();}catch(e){}
      return true;
    }
    if(seen===null){try{localStorage.setItem(PARTY_RESET_SEEN_PREFIX+orgId,epoch);}catch(e){}}
    return false;
  }

  var partySyncState = {
    busy: false,
    owner: null,
    identity: '',
    booted: false,
    selfWriteUntil: 0,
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

  async function syncLive(force, silent, wake) {
    if (window.__aymSessionTransitionBlocked === true) return false;
    var active = session();
    if (!active || active.role !== 'party' || !window.aymPartyReadOnlyCloud) return false;
    var current = partySyncIdentity(active),identity = JSON.stringify(current);
    if (partySyncState.identity !== identity) {
      /* Timestamps and boot state from A must never suppress B's first read. */
      partySyncState.identity = identity;
      partySyncState.booted = false;partySyncState.selfWriteUntil = 0;
      partySyncState.portalUpdatedAt = '';partySyncState.formsUpdatedAt = '';partySyncState.requestsUpdatedAt = '';
      partySyncState.lastCheckTs = 0;partySyncState.fails = 0;partySyncState.nextTryAt = 0;
    }
    if (partySyncState.busy) return false;
    if (!force && !wake && typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (!force && !wake && partySyncState.nextTryAt && Date.now() < partySyncState.nextTryAt) return false;
    if (!force && !wake && Date.now() - partySyncState.lastCheckTs < 1200) return false;   /* only a wake-up signal may jump the throttle */
    var owner = {};
    partySyncState.owner = owner;partySyncState.busy = true;
    partySyncState.lastCheckTs = Date.now();
    var updated = false;
    try {
      var state = await partyToken(false);
      if (partySyncCancelled(current)) return false;
      if (await checkPartyGlobalReset(state, current)) return false;
      if (partySyncCancelled(current)) return false;
      var meta = force ? null : await fetchPartySyncState(state);
      if (partySyncCancelled(current)) return false;
      var remotePortalTs = meta && meta.portal_updated_at ? String(meta.portal_updated_at) : '';
      var remoteFormsTs = meta && meta.forms_updated_at ? String(meta.forms_updated_at) : '';
      var remoteReqsTs = meta && meta.requests_updated_at ? String(meta.requests_updated_at) : '';

      var needPortalPull = force || !meta || !partySyncState.booted || (remotePortalTs && remotePortalTs !== partySyncState.portalUpdatedAt);
      if (needPortalPull) {
        var list = await rows(state.cfg, state.auth);
        if (partySyncCancelled(current)) return false;
        var parts = String(current.userId || current.id || '').split(':');
        var matched = null;
        if (parts.length >= 4 && parts[0] === 'cloud') {
          var orgId = parts[1], syncKey = parts.slice(2, -1).join(':'), pRef = parts[parts.length - 1];
          matched = list.find(function (r) {
            return String(r.organization_id) === orgId && String(r.sync_key) === syncKey && String(r.party_ref) === pRef;
          });
        }
        /* A single row is not proof of identity. Only a local session may use
           that fallback, and only for the same partyId; cloud sessions always
           require the full organization/sync-key/party match above. */
        if (!matched && list.length === 1 && parts[0] !== 'cloud' && String(current.partyId || '') === String(list[0] && list[0].party_ref || '')) matched = list[0];
        if (matched) {
          var prevPortalTs = partySyncState.portalUpdatedAt;
          partySyncState.portalUpdatedAt = String(matched.updated_at || remotePortalTs || new Date().toISOString());
          window.aymPartyLastLiveSyncAt = partySyncState.portalUpdatedAt;
          if (window.AYMPO && typeof window.AYMPO.applyPartyLiveRow === 'function') {
            updated = window.AYMPO.applyPartyLiveRow(matched);
          }
          if (partySyncState.booted && prevPortalTs && prevPortalTs !== partySyncState.portalUpdatedAt && !silent) {
            if (typeof window.showToast === 'function') window.showToast('⚡ એડમિન તરફથી નવો હિસાબ અપડેટ થયો!');
            partyPushKnock('ledger');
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
        if (statusChanged && !silent) {
          /* a Party is not told about its own submission; an Admin's answer it is */
          if (Date.now() > Number(partySyncState.selfWriteUntil || 0)) {
            if (typeof window.showToast === 'function') window.showToast('🔔 તમારી અરજી / વિનંતીની સ્થિતિ અપડેટ થઈ!');
            partyPushKnock('reply');
          }
        }
        if (statusChanged) {
          /* the screen the Party is looking at must move, not only a toast:
             a bubble that still says "sent" is a lie the moment the Admin looks */
          try { document.dispatchEvent(new CustomEvent('aym:party-status')); } catch (_e) {}
        }
      }
      partySyncState.booted = true;
      partySyncState.fails = 0;
      partySyncState.nextTryAt = 0;
      return updated || !!force;
    } catch (_) {
      var fails = Math.min(4, Number(partySyncState.fails || 0) + 1);
      partySyncState.fails = fails;
      partySyncState.nextTryAt = Date.now() + Math.min(56000, 3500 * Math.pow(2, fails));
      return false;
    } finally {
      /* A late A continuation must not unlock a newer B operation. */
      if (partySyncState.owner === owner) { partySyncState.busy = false; partySyncState.owner = null; }
    }
  }

  /* ---- Party wake-up signal (Supabase Realtime "beat") ---------------------
     The channel carries one thin fact: a row of public.aym_sync_beat changed that
     belongs to this device - either its own party_ref row (an Admin moved the
     status of a request or a form) or the ledger row of its organization (an Admin
     saved, which is what rewrites every member's snapshot). Nothing is applied from the frame
     itself and nothing is ever written from it: the data still arrives through the
     read-only peek + pull below, and that 3.5s poll stays in place, so a blocked
     websocket, a closed tab or an expired token costs nothing but the speed-up.
     Row access is still decided by row level security on the database.
     The Admin settings switch (તરત સિંક, stored per device) turns this half off too.
     ------------------------------------------------------------------------- */
  var beat = { sock: null, cfg: null, ref: 0, joinRef: 0, joined: false, fails: 0,
    nextTryAt: 0, badUntil: 0, timer: null, pending: false, seen: '', opens: 0,
    beats: 0, hiddenSince: 0 };
  var BEAT_ORG = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  var BEAT_REF = /^[A-Za-z0-9_-]{1,120}$/;
  /* Realtime filter values are not a safe place for arbitrary sync-name text.
     An unusual name keeps the 3.5s/60s polling path instead of weakening the filter. */
  var BEAT_SYNC_KEY = /^[A-Za-z0-9_-]{1,80}$/;

  function beatCreds() {
    try {
      if (window.__aymSessionTransitionBlocked === true) return null;
      if (typeof WebSocket !== 'function') return null;
      var current = session();
      if (!current || current.role !== 'party' || !window.aymPartyReadOnlyCloud) return null;
      if (Date.now() < beat.badUntil) return null;
      /* the same per-device switch the Admin settings row (તરત સિંક) writes: an operator who
         turned the push channel off on this device must not get it back through the Party half.
         The key is index.html's CLOUD_CFG_KEY - if that name changes, this read goes stale. */
      var pushCfg = null;
      try { pushCfg = JSON.parse(localStorage.getItem('fm_cloud_config_v1') || 'null'); } catch (ce) { pushCfg = null; }
      if (pushCfg && pushCfg.provider === 'supabase' && pushCfg.realtime === false) return null;
      var saved = partyAuthRead() || {};
      if (!saved.portal || !saved.access_token || !saved.publishableKey) return null;
      if (saved.expires_at && Number(saved.expires_at) < Date.now()) return null;
      var cfg = config();
      if (!cfg.key || String(cfg.url) !== String(saved.supabaseUrl || '').replace(/\/+$/, '') || String(saved.publishableKey || '') !== String(cfg.key)) return null;
      var parts = String(current.userId || current.id || '').split(':');
      if (parts.length < 4 || parts[0] !== 'cloud') return null;
      var org = String(parts[1]).toLowerCase(), pRef = String(parts[parts.length - 1]);
      var syncKey = parts.slice(2, -1).join(':'), authUserId = String(saved.user_id || '');
      if (!BEAT_ORG.test(org) || !BEAT_REF.test(pRef) || !BEAT_SYNC_KEY.test(syncKey) || !BEAT_REF.test(authUserId)) return null;
      /* Current writers store portal:true; older ones stored the org UUID. */
      if (saved.portal !== true && String(saved.portal || '').toLowerCase() !== org) return null;
      if (current.authUserId && String(current.authUserId) !== authUserId) return null;
      if (current.partyId && String(current.partyId) !== pRef) return null;
      var base = String(cfg.url).replace(/\/+$/, '');
      if (!/^https:\/\//i.test(base)) return null;
      return {
        org: org, syncKey: syncKey, partyRef: pRef, authUserId: authUserId,
        token: String(saved.access_token), refreshToken: String(saved.refresh_token || ''), expiresAt: Number(saved.expires_at) || 0,
        ws: base.replace(/^https:/i, 'wss:') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(String(cfg.key)) + '&vsn=1.0.0&log_level=warn',
        topic: 'realtime:aym_party_beat_' + pRef.slice(0, 24),
        sig: org + '|' + syncKey + '|' + pRef + '|' + authUserId + '|' + String(current.loggedAt || '') + '|' + base + '|' + String(cfg.key)
      };
    } catch (e) { return null; }
  }

  function beatSend(topic, event, payload) {
    try {
      if (!beat.sock || beat.sock.readyState !== 1) return false;
      var ref = ++beat.ref;
      beat.sock.send(JSON.stringify({ topic: topic, event: event, ref: ref, payload: payload || {} }));
      return ref;
    } catch (e) { return false; }
  }

  function beatStatus() {
    try {
      if (!beatCreds()) return 'off';
      if (!beat.sock) return 'waiting';
      if (beat.sock.readyState === 0) return 'opening';
      if (beat.sock.readyState === 1 && beat.joined) return 'live';
      return 'retry';
    } catch (e) { return 'off'; }
  }

  function beatClose() {
    try { if (beat.timer) { clearInterval(beat.timer); beat.timer = null; } } catch (e) {}
    var sock = beat.sock;
    beat.sock = null; beat.cfg = null; beat.joinRef = 0; beat.joined = false; beat.pending = false;
    try {
      if (sock) { sock.onopen = null; sock.onmessage = null; sock.onerror = null; sock.onclose = null; sock.close(); }
    } catch (e) {}
  }

  function beatConnect() {
    var c = beatCreds();
    if (!c) { if (beat.sock) beatClose(); return false; }
    if (beat.sock && beat.cfg && beat.cfg.sig === c.sig) return true;
    if (beat.sock) beatClose();
    if (Date.now() < beat.nextTryAt) return false;
    try {
      var sock = new WebSocket(c.ws);
      beat.sock = sock; beat.cfg = c; beat.joinRef = 0; beat.joined = false; beat.pending = false;
      sock.onopen = function () {
        if (beat.sock !== sock) return;
        var latest = beatCreds();
        if (!latest || latest.sig !== c.sig || latest.token !== c.token) { beatClose(); return; }
        beat.fails = 0;
        beat.joinRef = beatSend(c.topic, 'phx_join', {
          config: {
            broadcast: { ack: false, self: false },
            presence: { key: '' },
            private: false,
            /* two filters, one channel: my own party row (an Admin answer) and my org's
             ledger row (an Admin save) - a Postgres filter string cannot say "or" */
          postgres_changes: [
            { event: '*', schema: 'public', table: 'aym_sync_beat', filter: 'party_ref=eq.' + c.partyRef },
            { event: '*', schema: 'public', table: 'aym_sync_beat', filter: 'organization_id=eq.' + c.org + '&scope=eq.ledger&sync_key=eq.' + c.syncKey }
          ]
          },
          access_token: c.token
        });
      };
      sock.onmessage = function (ev) { if (beat.sock === sock) beatMessage(ev, sock); };
      sock.onerror = function () { if (beat.sock === sock) beat.fails++; };
      sock.onclose = function () {
        if (beat.sock !== sock) return;
        beat.sock = null; beat.cfg = null; beat.joined = false; beat.pending = false;
        /* backoff: 2s, 4s, 8s ... capped at five minutes; the poll covers the gap */
        beat.nextTryAt = Date.now() + Math.min(300000, 2000 * Math.pow(2, Math.min(7, beat.fails++)));
      };
      if (!beat.timer) beat.timer = setInterval(beatHeart, 25000);
      beat.opens++;
      return true;
    } catch (e) {
      beat.sock = null; beat.cfg = null; beat.pending = false;
      return false;
    }
  }

  function beatHeart() {
    var c = beatCreds();
    if (!c) { beatClose(); return false; }
    /* a party phone that has been in the pocket for half an hour gives the slot back */
    if (document.hidden && beat.hiddenSince && Date.now() - beat.hiddenSince > 1800000) { beatClose(); return false; }
    if (!beat.sock) return beatConnect();
    if (beat.sock.readyState !== 1) return false;
    beatSend('phoenix', 'heartbeat', {});
    try {
      if (c.expiresAt && c.expiresAt < Date.now() + 600000) {
        var pendingSock = beat.sock, pendingSig = c.sig, pendingToken = c.token, pendingRefreshToken = c.refreshToken;
        partyToken(false).then(function (state) {
          try {
            /* A refresh that began for one identity must never write its token
               to a socket that has since connected for another identity. */
            if (beat.sock !== pendingSock || !beat.cfg || beat.cfg.sig !== pendingSig) return;
            var latest = beatCreds();
            if (!latest || latest.sig !== pendingSig || !state || !state.auth || !state.auth.access_token || latest.token !== state.auth.access_token) return;
            beatSend(beat.cfg.topic, 'access_token', { access_token: state.auth.access_token });
          } catch (e) {}
        }, function () {
          /* Only the identity and token generation that owned the failed refresh
             may quarantine its socket; a newer rotation invalidates this rejection. */
          if (beat.sock !== pendingSock || !beat.cfg || beat.cfg.sig !== pendingSig) return;
          var current = beatCreds();
          if (!current || current.sig !== pendingSig || current.token !== pendingToken || current.refreshToken !== pendingRefreshToken) return;
          beatClose(); beat.badUntil = Date.now() + 600000;
        });
      }
    } catch (e) {}
    return true;
  }

  function beatMessage(ev, sock) {
    try {
      if (sock && beat.sock !== sock) return;
      var msg = JSON.parse((ev && ev.data) || 'null');
      if (!msg || typeof msg !== 'object') return;
      var kind = String(msg.event || '');
      var p = msg.payload || {};
      if (kind === 'phx_reply') {
        if (Number(msg.ref) !== beat.joinRef) return;
        if (p.status === 'ok') { beat.joined = true; } else { beatClose(); beat.badUntil = Date.now() + 600000; }
        return;
      }
      if (kind === 'postgres_changes' || (kind === 'channel' && p.type === 'postgres_changes')) { beatHandle(p); return; }
      if (kind === 'phx_error' || (kind === 'system' && p.status === 'error')) { beatClose(); beat.badUntil = Date.now() + 600000; }
    } catch (e) {}
  }

  function beatHandle(p) {
    var pending = null, owned = false;
    try {
      var c = beat.cfg, latest = beatCreds();
      if (!c || !beat.sock || !latest || latest.sig !== c.sig) return false;
      var data = (p && p.data) ? p.data : p;
      var rec = data && (data.record || data.old_record);
      if (!rec || typeof rec !== 'object') return false;
      var scope = String(rec.scope || '');
      if (scope !== 'party' && scope !== 'ledger') return false;
      if (String(rec.organization_id || '').toLowerCase() !== c.org) return false;
      /* Match the complete composite beat key, not merely its organization.
         Party-status rows have no sync key; ledger rows have no Party ref. */
      if (scope === 'party' && (String(rec.party_ref || '') !== c.partyRef || String(rec.sync_key || '') !== '')) return false;
      if (scope === 'ledger' && (String(rec.party_ref || '') !== '' || String(rec.sync_key || '') !== c.syncKey)) return false;
      var mark = scope + '|' + String(rec.party_ref || '') + '|' + String(rec.sync_key || '') + '|' + String(rec.revision || '') + '|' + c.sig;
      if (mark === beat.seen) return false;                            /* the same beat twice means nothing new */
      beat.seen = mark;
      beat.beats++;
      if (beat.pending) return true;
      pending = { sock: beat.sock, sig: c.sig };
      beat.pending = pending; owned = true;
      /* a few rows land together (status + note) -> still exactly one refresh */
      setTimeout(function () {
        if (beat.pending !== pending) return;
        beat.pending = false;
        if (beat.sock !== pending.sock || !beat.cfg || beat.cfg.sig !== pending.sig) return;
        var current = beatCreds();
        if (!current || current.sig !== pending.sig) return;
        try { broadcastChange('party_beat'); } catch (e) {}
        try { syncLive(false, false, true); } catch (e) {}
      }, 220);
      return true;
    } catch (e) { if (owned && beat.pending === pending) beat.pending = false; return false; }
  }

  /* ---- Phone notices for a Party device (v1.2.120) -------------------------------------
     The same module the Admin side uses (site/push-notify.js, loaded just before this file). A
     Party device contributes its own session and nothing else: it can report "I submitted", it
     cannot name who should hear about it, and it never learns about other members - the database
     answers that from aym_org_members and the row's own owner. */
  window.aymPushPartyCreds = function () {
    try {
      var saved = partyAuthRead() || {};
      if (!saved.portal || !saved.access_token) return null;
      if (saved.expires_at && Number(saved.expires_at) < Date.now()) return null;
      var cfg = config();
      if (!cfg.key) return null;
      return { base: cfg.url, key: cfg.key, token: String(saved.access_token), role: 'party' };
    } catch (e) { return null; }
  };
  /* looked up at call time: this file and the module load in either order depending on the page */
  function partyPushKit() {
    try {
      return (window.aymPushNotify && typeof window.aymPushNotify.send === 'function') ? window.aymPushNotify : null;
    } catch (e) { return null; }
  }
  function partyPushSend(kind, id) {
    try {
      var kit = partyPushKit();
      if (kit) kit.send(kind, id);
    } catch (e) {}
  }
  function partyPushKnock(kind, count) {
    try {
      var kit = partyPushKit();
      if (kit) kit.alert(kind, count);
    } catch (e) {}
  }

  window.AYMPartyCloud = { rows: rows, syncLive: syncLive, broadcastChange: broadcastChange,
    pushStatus: beatStatus, pushConnect: beatConnect, pushClose: beatClose,
    notifyCreds: window.aymPushPartyCreds, notifyKit: partyPushKit };
  /* what the channel has done so far, for the Console when a phone looks quiet */
  window.aymPartyPushInfo = function () {
    try { return { state: beatStatus(), opens: beat.opens, beats: beat.beats, fails: beat.fails, table: 'aym_sync_beat' }; }
    catch (e) { return { state: 'off', opens: 0, beats: 0, fails: 0, table: 'aym_sync_beat' }; }
  };

  var api=window.AYMPO;
  if(api){
    api.updatePartyProfile=async function(profile){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)throw new Error('Party cloud sign-in required.');
      var state=await partyToken(true),parts=String(current.userId||current.id||'').split(':');
      if(parts.length<4||parts[0]!=='cloud')throw new Error('Party ledger identity is invalid.');
      var response=await fetch(state.cfg.url+'/rest/v1/rpc/aym_update_my_party_profile',{method:'POST',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_organization_id:parts[1],p_sync_key:parts.slice(2,-1).join(':'),p_party_ref:parts[parts.length-1],p_name:String(profile.name||''),p_father_name:String(profile.fatherName||''),p_address:String(profile.address||''),p_occupation:String(profile.occupation||''),p_birth_date:profile.birthDate?String(profile.birthDate).trim():null})});
      var result=await response.json().catch(function(){return null;});if(!response.ok)throw new Error(friendly(result&&result.message||'Profile update failed ('+response.status+').'));
      broadcastChange('party_profile');
      setTimeout(function(){syncLive(true,true);},150);
      return result;
    };
    api.changePartyPassword=async function(password){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)throw new Error('Party cloud sign-in required.');
      if(typeof password!=='string'||password.length<8)throw new Error('પાસવર્ડ ઓછામાં ઓછા 8 અક્ષરનો હોવો જોઈએ.');
      var state=await partyToken(true);
      var response=await fetch(state.cfg.url+'/auth/v1/user',{method:'PUT',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({password:password})});
      var result=await response.json().catch(function(){return null;});if(!response.ok)throw new Error(friendly(result&&result.msg||result&&result.message||'Password update failed ('+response.status+').'));return result;
    };
    api.submitPartyRequest=async function(subject,message){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)throw new Error('Party cloud sign-in required.');
      var state=await partyToken(false),parts=String(current.userId||current.id||'').split(':');
      if(parts.length<4||parts[0]!=='cloud')throw new Error('Party ledger identity is invalid.');
      var response=await fetch(state.cfg.url+'/rest/v1/rpc/aym_submit_party_request',{method:'POST',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_organization_id:parts[1],p_sync_key:parts.slice(2,-1).join(':'),p_party_ref:parts[parts.length-1],p_subject:String(subject||''),p_message:String(message||'')})});
      var result=await response.json().catch(function(){return null;});if(!response.ok)throw new Error(friendly(result&&result.message||'Request submit failed ('+response.status+').'));
      partySyncState.selfWriteUntil=Date.now()+8000;
      broadcastChange('party_request');
      partyPushSend('new_request');   /* the Admin's phone, not only an open tab */
      setTimeout(function(){syncLive(false,true);},200);
      return result;
    };
    /* v1.2.168 — the names a Party may see: name, mobile and address of the
       ledger's parties, through one narrow function. Used by the guarantor
       picker so a Party stops typing three fields by hand. */
    api.listPartyDirectory=async function(){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)throw new Error('Party cloud sign-in required.');
      var state=await partyToken(false),parts=String(current.userId||current.id||'').split(':');
      if(parts.length<4||parts[0]!=='cloud')throw new Error('Party ledger identity is invalid.');
      var response=await fetch(state.cfg.url+'/rest/v1/rpc/aym_party_directory',{method:'POST',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_organization_id:parts[1],p_sync_key:parts.slice(2,-1).join(':')})});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok)throw new Error(friendly(result&&result.message||'Party list failed ('+response.status+').'));
      return Array.isArray(result)?result:[];
    };
    api.submitPartyForm=async function(formType,payload){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)throw new Error('Party cloud sign-in required.');
      if(['loan_application','guarantor_change'].indexOf(formType)<0)throw new Error('Invalid form type.');
      var state=await partyToken(false),parts=String(current.userId||current.id||'').split(':');
      if(parts.length<4||parts[0]!=='cloud')throw new Error('Party ledger identity is invalid.');
      var response=await fetch(state.cfg.url+'/rest/v1/rpc/aym_submit_party_form',{method:'POST',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_organization_id:parts[1],p_sync_key:parts.slice(2,-1).join(':'),p_party_ref:parts[parts.length-1],p_form_type:formType,p_payload:payload})});
      var result=await response.json().catch(function(){return null;});if(!response.ok)throw new Error(friendly(result&&result.message||'Form submit failed ('+response.status+').'));
      partySyncState.selfWriteUntil=Date.now()+8000;
      broadcastChange('party_form');
      /* the new application itself, not a generic request: the database checks the row
         belongs to this Party and rings the Admin and the authorised reviewers */
      partyPushSend('party_form_new', result);
      setTimeout(function(){syncLive(false,true);},200);
      return result;
    };
    /* v1.2.169 — the Party takes his own application back before a decision.
       The server refuses if the application is already closed or is not his. */
    api.withdrawPartyForm=async function(formId){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)throw new Error('Party cloud sign-in required.');
      var state=await partyToken(false),parts=String(current.userId||current.id||'').split(':');
      if(parts.length<4||parts[0]!=='cloud')throw new Error('Party ledger identity is invalid.');
      var response=await fetch(state.cfg.url+'/rest/v1/rpc/aym_withdraw_party_form',{method:'POST',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_organization_id:parts[1],p_form_id:formId})});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok)throw new Error(friendly(result&&result.message||('Could not withdraw the application ('+response.status+').')));
      partySyncState.selfWriteUntil=Date.now()+8000;
      broadcastChange('party_form');
      setTimeout(function(){syncLive(false,true);},200);
      return result;
    };
    /* the trail of the caller's own applications only — the events table itself
       has no grants, so this function is the only door it has */
    api.myFormTrail=async function(){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)return [];
      var state=await partyToken(false),parts=String(current.userId||current.id||'').split(':');
      if(parts.length<4||parts[0]!=='cloud')return [];
      var response=await fetch(state.cfg.url+'/rest/v1/rpc/aym_my_party_form_trail',{method:'POST',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_organization_id:parts[1]})});
      var result=await response.json().catch(function(){return null;});
      return response.ok&&Array.isArray(result)?result:[];
    };
    api.listMyPartyForms=async function(){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)return [];
      var state=await partyToken(false),parts=String(current.userId||current.id||'').split(':');
      if(parts.length<4||parts[0]!=='cloud')return [];
      var orgId=parts[1],pRef=parts[parts.length-1];
      var response=await fetch(state.cfg.url+'/rest/v1/aym_party_forms?select=id,form_number,due_at,form_type,payload,status,admin_note,reviewed_by_name,reviewed_at,applied_at,created_at,updated_at&organization_id=eq.'+encodeURIComponent(orgId)+'&party_ref=eq.'+encodeURIComponent(pRef)+'&order=created_at.desc&limit=50',{headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token},cache:'no-store'});
      var result=await response.json().catch(function(){return [];});
      return response.ok&&Array.isArray(result)?result.filter(visibleApplication):[];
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
    /* ---- a Party who was given the reviewing job -------------------------------
       The Admin can hand the review of loan and guarantor applications to a member
       without handing over the books. The membership carries the flag; the ledger
       snapshot stays admin-only, so a reviewer sees applications and nothing else. */
    api.myReviewScope=async function(){
      var current=session();
      if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)return null;
      var state=await partyToken(false);
      var response=await fetch(state.cfg.url+'/rest/v1/rpc/aym_my_review_scope',{method:'POST',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},body:'{}',cache:'no-store'});
      if(!response.ok)return null;
      var scope=await response.json().catch(function(){return null;});
      return scope&&scope.can_review?scope:null;
    };
    api.listReviewForms=async function(organizationId){
      var scope=await api.myReviewScope();if(!scope)throw new Error('Reviewer sign-in required.');
      var state=await partyToken(false),org=String(organizationId||scope.organization_id||'');
      var url=state.cfg.url+'/rest/v1/aym_party_forms?select=id,form_number,due_at,organization_id,party_ref,party_name,party_email,form_type,payload,status,admin_note,reviewed_by_name,reviewed_at,applied_at,created_at,updated_at&organization_id=eq.'+encodeURIComponent(org)+'&form_type=in.(loan_application,guarantor_change)&order=created_at.asc&limit=200';
      var response=await fetch(url,{headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token},cache:'no-store'});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok||!Array.isArray(result))throw new Error(result&&result.message||'Could not load applications ('+response.status+').');
      return result.filter(visibleApplication);
    };
    api.decideReviewForm=async function(id,status,note,expectedUpdatedAt){
      var scope=await api.myReviewScope();if(!scope)throw new Error('Reviewer sign-in required.');
      if(['pending','reviewing','approved','rejected'].indexOf(status)<0)throw new Error('Invalid form status.');
      var state=await partyToken(false);
      var url=state.cfg.url+'/rest/v1/aym_party_forms?id=eq.'+encodeURIComponent(id)+'&organization_id=eq.'+encodeURIComponent(scope.organization_id);
      /* same stale-card protection as the Admin path: if the Admin or another
         reviewer moved this application since the card was drawn, the PATCH
         matches no row instead of walking the decision back. */
      if(expectedUpdatedAt)url+='&updated_at=eq.'+encodeURIComponent(expectedUpdatedAt);
      var response=await fetch(url,{method:'PATCH',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify({status:status,admin_note:String(note||'').slice(0,2000)})});
      if(!response.ok){var result=await response.json().catch(function(){return null;});throw new Error(friendly(result&&result.message||('Could not save the decision ('+response.status+').')));}
      if(expectedUpdatedAt){var saved=await response.json().catch(function(){return null;});if(!Array.isArray(saved)||saved.length!==1)throw new Error('આ અરજી બદલાઈ ગઈ છે — યાદી તાજી કરીને ફરી તપાસો.');}
      try{broadcastChange('review_decision');}catch(e){}
      /* the reviewer's token is enough for the database to prove the caller may decide,
         so the Party's phone rings whether the Admin or a reviewer tapped save */
      if(status==='approved'||status==='rejected')partyPushSend('party_form_decision',id);
      return true;
    };
    api.listReviewers=async function(){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var response=await fetch(cfg.url+'/rest/v1/rpc/aym_list_reviewers',{method:'POST',headers:Object.assign({},window.supabaseHeaders(),{'Content-Type':'application/json'}),body:JSON.stringify({p_organization_id:auth.organizationId})});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok||!Array.isArray(result))throw new Error(result&&result.message||'Could not load reviewers ('+response.status+').');
      return result;
    };
    api.setPartyReviewer=async function(contact,on){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var response=await fetch(cfg.url+'/rest/v1/rpc/aym_set_party_reviewer',{method:'POST',headers:Object.assign({},window.supabaseHeaders(),{'Content-Type':'application/json'}),body:JSON.stringify({p_organization_id:auth.organizationId,p_contact:String(contact||''),p_on:on!==false})});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok)throw new Error(friendly(result&&result.message||('Could not change the reviewer ('+response.status+').')));
      return result;
    };
    api.listAdminPartyForms=async function(){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var response=await fetch(cfg.url+'/rest/v1/aym_party_forms?select=id,form_number,due_at,organization_id,party_ref,party_name,party_email,form_type,payload,status,admin_note,reviewed_by_name,reviewed_at,applied_at,applied_entry_id,created_at,updated_at&organization_id=eq.'+encodeURIComponent(auth.organizationId)+'&order=created_at.desc&limit=100',{headers:window.supabaseHeaders(),cache:'no-store'});
      var result=await response.json().catch(function(){return null;});if(!response.ok||!Array.isArray(result))throw new Error(result&&result.message||'Could not load Party forms ('+response.status+').');return result.filter(visibleApplication);
    };
    api.updateAdminPartyForm=async function(id,status,note,expectedUpdatedAt){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      if(['pending','reviewing','approved','rejected'].indexOf(status)<0)throw new Error('Invalid form status.');
      if(!expectedUpdatedAt)throw new Error('આ અરજી બદલાઈ ગઈ છે — યાદી તાજી કરીને ફરી તપાસો.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var filter='?id=eq.'+encodeURIComponent(id)+'&organization_id=eq.'+encodeURIComponent(auth.organizationId);
      filter+='&updated_at=eq.'+encodeURIComponent(expectedUpdatedAt);
      var response=await fetch(cfg.url+'/rest/v1/aym_party_forms'+filter,{method:'PATCH',headers:Object.assign({},window.supabaseHeaders(),{Prefer:'return=representation'}),body:JSON.stringify({status:status,admin_note:String(note||'').slice(0,2000)})});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok)throw new Error(friendly(result&&result.message||('Could not update form ('+response.status+').')));
      if(!Array.isArray(result)||result.length!==1)throw new Error('આ અરજી બદલાઈ ગઈ છે — યાદી તાજી કરીને ફરી તપાસો.');
      broadcastChange('admin_form_status');
      if (status === 'approved' || status === 'rejected') partyPushSend('party_form_decision', id);
      else partyPushSend('reply', id);
      return result[0];
    };
    /* After the Admin's ledger has accepted an approved application, one call says so.
       Admin-only and idempotent on the server: the same application tapped twice, or a
       retried request, reads the first mark back instead of posting a second loan. */
    /* Step 5: applying an approved guarantor change is one server transaction
       (snapshot guarantors rewritten + form marked), never a local-only edit. */
    api.applyGuarantorChange=async function(formId){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var response=await fetch(cfg.url+'/rest/v1/rpc/aym_apply_guarantor_change',{method:'POST',headers:Object.assign({},window.supabaseHeaders(),{'Content-Type':'application/json'}),body:JSON.stringify({p_organization_id:auth.organizationId,p_form_id:String(formId||'')})});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok)throw new Error(friendly(result&&result.message||('Could not apply the guarantor change ('+response.status+').')));
      broadcastChange('admin_gc_applied');
      return result||{ok:true};
    };
    /* Phase C: server-side loan booking. The Admin client builds the record,
       given entry and accepted form; aym_book_loan verifies them against the
       synced snapshot (slab, guarantors, one-active-loan), allocates the next
       comNo on the server and writes everything in one transaction. A business
       rejection is flagged serverRejected so the caller aborts instead of
       quietly booking locally; network failures stay unflagged (local door). */
    api.bookLoanServer=async function(payload){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var sync=typeof window.aymLoanSyncKey==='function'?window.aymLoanSyncKey():'main';
      var response=await fetch(cfg.url+'/rest/v1/rpc/aym_book_loan',{method:'POST',headers:Object.assign({},window.supabaseHeaders(),{'Content-Type':'application/json'}),body:JSON.stringify({p_organization_id:auth.organizationId,p_sync_key:sync,p_party_form_id:(payload&&payload.partyFormId)||null,p_client_com_no:String((payload&&payload.clientComNo)||'').slice(0,32),p_record:payload.record,p_entry:payload.entry,p_form:payload.form,p_exception_reason:String((payload&&payload.exceptionReason)||'').slice(0,500)})});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok){var e=new Error(friendly(result&&result.message||('Could not book the loan on the server ('+response.status+').')));e.serverRejected=(response.status===400||response.status===403||response.status===409||response.status===422)&&!!(result&&result.message);throw e;}
      return result||{ok:true};
    };
    api.deleteLoanServer=async function(payload){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config(),p=payload||{};
      var sync=typeof window.aymLoanSyncKey==='function'?window.aymLoanSyncKey():'main';
      var response=await fetch(cfg.url+'/rest/v1/rpc/aym_delete_loan',{method:'POST',headers:Object.assign({},window.supabaseHeaders(),{'Content-Type':'application/json'}),body:JSON.stringify({p_organization_id:auth.organizationId,p_sync_key:sync,p_application_id:p.applicationId||null,p_form_id:p.formId||null,p_record_id:p.recordId||null,p_entry_id:p.entryId||null})});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok)throw new Error(friendly(result&&result.message||('Could not delete the loan ('+response.status+').')));
      broadcastChange('admin_loan_deleted');
      return result||{ok:true};
    };
    api.markPartyFormApplied=async function(formId,entryId){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var response=await fetch(cfg.url+'/rest/v1/rpc/aym_mark_party_form_applied',{method:'POST',headers:Object.assign({},window.supabaseHeaders(),{'Content-Type':'application/json'}),body:JSON.stringify({p_organization_id:auth.organizationId,p_form_id:String(formId||''),p_entry_id:String(entryId||'').slice(0,120)})});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok)throw new Error(friendly(result&&result.message||('Could not mark the application as posted ('+response.status+').')));
      broadcastChange('admin_form_applied');
      return result||{ok:true};
    };
    /* v1.2.171 — “સર્વર પર કેટલી બાકી છે?” એ પ્રશ્નનો એક જ નાનો જવાબ. યાદી ખાલી
       દેખાય ત્યારે સ્ક્રીન પોતે કહી શકે કે સર્વર પર તો અરજી છે — અને કયા એકાઉન્ટથી
       પૂછ્યું એ પણ સાથે આવે, એટલે ખોટા સાઇન-ઇનનો ભેદ પણ દેખાય. */
    api.adminPartyFormState=async function(){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var response=await fetch(cfg.url+'/rest/v1/rpc/aym_admin_party_form_state',{method:'POST',headers:Object.assign({},window.supabaseHeaders(),{'Content-Type':'application/json'}),body:JSON.stringify({p_organization_id:auth.organizationId})});
      var result=await response.json().catch(function(){return null;});
      if(!response.ok||!result||typeof result!=='object')throw new Error(friendly(result&&result.message||('Could not read the inbox state ('+response.status+').')));
      return result;
    };
    /* the Party's mirror of the same question: "is one of mine still open?" — asked
       before the form is filled, so a second application is never typed for nothing */
    api.myOpenPartyForm=async function(formType){
      var current=session();if(!current||current.role!=='party'||!window.aymPartyReadOnlyCloud)return null;
      var state=await partyToken(false),parts=String(current.userId||current.id||'').split(':');
      if(parts.length<4||parts[0]!=='cloud')return null;
      var response=await fetch(state.cfg.url+'/rest/v1/rpc/aym_my_open_party_form',{method:'POST',headers:{apikey:state.cfg.key,Authorization:'Bearer '+state.auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_organization_id:parts[1],p_form_type:String(formType||'loan_application')})});
      var result=await response.json().catch(function(){return null;});
      return response.ok&&result&&typeof result==='object'?result:null;
    };
    api.listAdminPartyRequests=async function(){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var response=await fetch(cfg.url+'/rest/v1/aym_party_requests?select=id,organization_id,sync_key,party_ref,party_name,party_email,subject,message,status,created_at,updated_at&organization_id=eq.'+encodeURIComponent(auth.organizationId)+'&order=created_at.desc&limit=100',{headers:window.supabaseHeaders(),cache:'no-store'});
      var result=await response.json().catch(function(){return null;});if(!response.ok||!Array.isArray(result))throw new Error(result&&result.message||'Could not load Party requests ('+response.status+').');return result;
    };
    /* The one question the Admin's phone asks on a timer: "what is still waiting
       for me?" A count, not a hundred rows - two requests of a few bytes each, and
       the full lists are only read when the answer really changed. A chat request
       counts while nobody has looked at it (new), a loan or guarantor application
       while it is still on the desk (pending or reviewing). */
    var adminCtx={at:0,org:'',token:'',headers:null};
    async function adminContext(){
      var liveHeaders=window.supabaseHeaders();
      var liveToken=String((liveHeaders&&liveHeaders.Authorization)||'');
      if(adminCtx.headers&&adminCtx.token===liveToken&&Date.now()-adminCtx.at<60000)return adminCtx;
      var auth=await window.supabaseEnsureAdmin();
      var freshHeaders=window.supabaseHeaders();
      adminCtx={at:Date.now(),org:String(auth.organizationId||''),token:String((freshHeaders&&freshHeaders.Authorization)||''),headers:freshHeaders};
      return adminCtx;
    }
    api.countAdminPartyInbox=async function(){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())return null;
      var ctx=await adminContext(),cfg=config();
      function count(table,statuses){
        var base=cfg.url+'/rest/v1/'+table+'?select=id&organization_id=eq.'+encodeURIComponent(ctx.org)+'&status=in.('+statuses+')';
        /* A header count keeps the answer to a few bytes. If a proxy ever refuses
           the preflight, the same question is asked with plain rows (id only) so a
           refused header can never leave the Admin without a live badge again. */
        return fetch(base,{headers:Object.assign({},ctx.headers,{'Prefer':'count=exact','Range':'0-0','Range-Unit':'items'}),cache:'no-store'}).then(function(r){
          if(!r.ok)return -1;
          var cr=String(r.headers.get('content-range')||'');
          var n=Number((cr.split('/')[1]||'').trim());
          return isFinite(n)?n:-1;
        },function(){return -1;}).then(function(n){
          if(n>=0)return n;
          return fetch(base+'&limit=100',{headers:ctx.headers,cache:'no-store'}).then(function(r){
            return r.ok?r.json():null;
          },function(){return null;}).then(function(rows){
            return Array.isArray(rows)?rows.length:-1;
          });
        });
      }
      var forms=await count('aym_party_forms','pending,reviewing');
      var requests=await count('aym_party_requests','new');
      if(forms<0&&requests<0)return null;
      return {forms:Math.max(0,forms),requests:Math.max(0,requests)};
    };
    api.updateAdminPartyRequest=async function(id,status,version,expectedStatus){
      if(typeof window.isAdmin!=='function'||!window.isAdmin())throw new Error('Admin sign-in required.');
      if(['new','reviewing','resolved'].indexOf(status)<0)throw new Error('Invalid request status.');
      if(!version || typeof version !== 'string')throw new Error('વિનંતી બદલાઈ હોઈ શકે છે. ફરી લોડ કરો.');
      if(expectedStatus != null && ['new','reviewing','resolved'].indexOf(expectedStatus)<0)throw new Error('Invalid expected request status.');
      var auth=await window.supabaseEnsureAdmin(),cfg=config();
      var filter='&updated_at=eq.'+encodeURIComponent(version)+(expectedStatus == null ? '' : '&status=eq.'+encodeURIComponent(expectedStatus));
      var response=await fetch(cfg.url+'/rest/v1/aym_party_requests?id=eq.'+encodeURIComponent(id)+'&organization_id=eq.'+encodeURIComponent(auth.organizationId)+filter,{method:'PATCH',headers:Object.assign({},window.supabaseHeaders(),{Prefer:'return=representation'}),body:JSON.stringify({status:status})});
      if(!response.ok){var result=await response.json().catch(function(){return null;});throw new Error(result&&result.message||'Could not update request ('+response.status+').');}
      var rows=await response.json().catch(function(){return null;});
      if(!Array.isArray(rows)||rows.length!==1)return false;
      broadcastChange('admin_request_status');
      partyPushSend('reply', id);
      return rows[0];
    };
  }
  function loadRequestUi(){
    if(document.querySelector('script[data-aym-party-requests]'))return;
    var script=document.createElement('script');script.src='./party-requests.js?v=party-request-live-9';script.async=true;script.dataset.aymPartyRequests='1';document.head.appendChild(script);
  }
  function loadMobileEmailLogin(){
    if(document.querySelector('script[data-aym-mobile-email-login]'))return;
    var script=document.createElement('script');script.src='./party-mobile-email-login.js?v=mobile-password-login-24';script.async=true;script.dataset.aymMobileEmailLogin='1';document.head.appendChild(script);
  }
  loadRequestUi();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',loadMobileEmailLogin,{once:true});else loadMobileEmailLogin();
  setTimeout(function(){
    if(!location.hash.includes('access_token=')&&!window.__aymPartyPasswordRestoreStarted&&window.AYMPO&&window.AYMPO.restorePartyCloud){
      window.__aymPartyPasswordRestoreStarted=true;
      window.AYMPO.restorePartyCloud().then(function(restored){
        if(!restored)return;
        beat.badUntil = 0; try { beatConnect(); } catch (be) {}
        setTimeout(function(){ syncLive(false, true); }, 800);
      }).catch(function(){});
    }
  },800);

  // Fast 3.5-second lightweight sync check + instant wake/focus/BroadcastChannel triggers for Party Portal.
  setInterval(function () {
    if (!document.hidden) { syncLive(false, false); try { beatConnect(); } catch (e) {} }
  }, 3500);
  /* aym_my_party_sync_state() reports the portal, form and request stamps and
     nothing about the ledger, so the 3.5 s poll above cannot notice an Admin save.
     One forced read every 60 seconds covers what the stamps do not say. It writes
     nothing, and a phone that is already current pays nothing for it. */
  setInterval(function () {
    if (!document.hidden) { try { syncLive(true, true); } catch (e) {} }
  }, 60000);
  document.addEventListener('visibilitychange', function () {
    beat.hiddenSince = document.hidden ? Date.now() : 0;
    if (!document.hidden) {
      beat.badUntil = 0; beat.fails = 0;
      partySyncState.fails = 0; partySyncState.nextTryAt = 0;
      try { beatConnect(); } catch (e) {}
      setTimeout(function () { syncLive(false, false); }, 120);
    }
  });
  window.addEventListener('focus', function () {
    partySyncState.fails = 0; partySyncState.nextTryAt = 0;
    try { beatConnect(); } catch (e) {}
    setTimeout(function () { syncLive(false, false); }, 120);
  });
  window.addEventListener('online', function () {
    beat.badUntil = 0; beat.nextTryAt = 0; beat.fails = 0;
    partySyncState.fails = 0; partySyncState.nextTryAt = 0;
    try { beatConnect(); } catch (e) {}
    setTimeout(function () { syncLive(true, false); }, 200);
  });
  if (liveChannel) {
    liveChannel.addEventListener('message', function () {
      setTimeout(function () { syncLive(false, false); }, 80);
      if (typeof window.aymPullNow === 'function') setTimeout(window.aymPullNow, 80);
    });
  }
})();
