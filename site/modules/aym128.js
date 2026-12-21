
(function(){
  'use strict';
  function role(){ try{ return currentSession ? currentSession.role : null; }catch(e){ return null; } }
  function toast(m,t){ try{ if(typeof showToast==='function') showToast(m,t); }catch(e){} }
  function MSG(){
    try{ if(typeof messages!=='undefined'){ if(!Array.isArray(messages)) messages=[]; return messages; } }catch(e){}
    try{ if(!Array.isArray(window.messages)) window.messages=[]; return window.messages; }catch(e){ return []; }
  }
  function isChatMsg(m){ return !!(m && !m.loanRef && !m.notificationKey); }
  function isAdminRole(){ return role()==='admin'; }
  function partySide(){ return !!role() && !isAdminRole(); }
  function myPid(){ try{ return (typeof getCurrentPartyId==='function' && getCurrentPartyId()) || (currentSession&&currentSession.partyId) || ''; }catch(e){ return ''; } }
  function unreadMsgs(){
    if(!role()) return 0;
    if(partySide()){
      var p=myPid(); if(!p) return 0;
      return MSG().filter(function(m){ return isChatMsg(m) && m.partyId===p && m.fromRole==='admin' && !m.readByParty; }).length;
    }
    var n = MSG().filter(function(m){ return isChatMsg(m) && m.fromRole!=='admin' && !m.readByAdmin; }).length;
    try {
      if (Array.isArray(window.__aymPartyReqMsgs)) {
        n += window.__aymPartyReqMsgs.filter(function(m){ return m && m.requestStatus === 'new'; }).length;
      }
    } catch (_) {}
    return n;
  }
  function saveMsgs(){ try{ if(typeof save==='function' && typeof S!=='undefined') save(S.messages, MSG()); }catch(e){} }
  function persist(){ try{ if(typeof persistAll==='function') persistAll(); }catch(e){} }

  function cleanLegacyLoanMsgs(){
    var msgs=MSG(), removed=false;
    for(var i=msgs.length-1;i>=0;i--){
      if(msgs[i] && (msgs[i].loanRef || msgs[i].notificationKey)){
        msgs.splice(i,1);
        removed=true;
      }
    }
    if(removed){ saveMsgs(); }
    var oldNotice=document.getElementById('aymNotice');
    if(oldNotice) oldNotice.remove();
  }

  /* ---------- બેજ: ફક્ત ન વાંચેલા સંદેશા ---------- */
  function refreshBadge(){
    if(!role()) return;
    var u=unreadMsgs();
    ['sidebarUnreadBadge','unreadMsgBadge'].forEach(function(id){
      var el=document.getElementById(id);
      if(!el) return;
      if(u>0){
        el.textContent=String(u);
        el.title=u+' નવા સંદેશા';
      }
      el.classList.toggle('is-hidden',u<=0);
    });
  }

  /* ---------- સંદેશા ખાલી કરવાનાં બટન ---------- */
  function msgTools(){
    var view=document.getElementById('viewMessages');
    if(!view) return;
    var card=view.querySelector('.card');
    if(!card) return;
    var bar=document.getElementById('aymMsgTools');
    if(!bar){
      bar=document.createElement('div');
      bar.id='aymMsgTools'; bar.className='aym-msg-tools';
      var anchor=view.querySelector('#msgList');
      if(anchor && anchor.parentNode) anchor.parentNode.insertBefore(bar, anchor);
      else card.appendChild(bar);
    }
    var sig=(isAdminRole()?'A':'P');
    if(bar.dataset.sig!==sig){
      bar.dataset.sig=sig;
      bar.innerHTML = isAdminRole()
        ? '<button type="button" data-aym-click="4769c8c4">🗑 લેજર સંદેશા: આ વાતચીત</button>'+
          '<button type="button" class="aym-ghost" data-aym-click="5644e5f5">🗑 લેજરના બધા સંદેશા</button>'
        : '';
    }
  }

  window.aymClearMessages=function(scope){
    if(!isAdminRole()) { toast('🔒 ફક્ત એડમિન સંદેશા કાઢી શકે'); return; }
    if(scope !== 'all' && scope !== 'chat') return;
    var pidFilter=null;
    if(scope!=='all'){
      pidFilter = partySide() ? myPid() : ((document.getElementById('msgPartySelector')||{}).value||'');
    }
    if(scope!=='all' && !pidFilter){ toast('⚠️ પહેલાં સભ્ય પસંદ કરો'); return; }
    var m=MSG();
    var n=m.filter(function(x){ return isChatMsg(x) && (scope==='all' || x.partyId===pidFilter); }).length;
    if(!n){ toast('ℹ️ ખાલી કરવા જેવો સંદેશ નથી'); return; }
    var who = scope==='all' ? 'બધા સભ્યોના સંદેશા' : (partySide()? 'તમારી વાતચીત' : 'આ સભ્યની વાતચીત');
    if(!confirm('🗑 '+who+' ('+n+' સંદેશા) ખાલી કરવા છે?\n\nParty request સંદેશા કાઢવામાં આવશે નહીં. લેજર સંદેશા પાછા લાવી શકાશે નહીં.')) return;
    for(var i=m.length-1;i>=0;i--){
      if(isChatMsg(m[i]) && (scope==='all' || m[i].partyId===pidFilter)) m.splice(i,1);
    }
    saveMsgs(); persist();
    try{ if(typeof loadMessages==='function') loadMessages(); }catch(e){}
    try{ if(typeof updateUnreadBadge==='function') updateUnreadBadge(); }catch(e){}
    try{ if(window.aymAudit) aymAudit('સંદેશા ખાલી કર્યા', who+' · '+n); }catch(e){}
    refreshBadge();
    toast('🗑 '+n+' સંદેશા ખાલી કર્યા');
  };

  /* ---------- નવો સંદેશ આવે તો ખબર પડે ---------- */
  var last=null;
  function poll(){
    if(!role()){ last=null; return; }
    cleanLegacyLoanMsgs();
    msgTools(); refreshBadge();
    var cur=unreadMsgs();
    if(last===null){ last=cur; return; }
    if(cur!==last){
      if(cur>last) toast('📩 નવો સંદેશ આવ્યો');
      last=cur; refreshBadge();
    }
  }

  function boot(){
    try{ cleanLegacyLoanMsgs(); }catch(e){}
    try{ msgTools(); }catch(e){}
    try{ refreshBadge(); }catch(e){}
  }
  try{
    var ob=window.updateUnreadBadge;
    if(typeof ob==='function' && !ob.__aymCombo){
      var wb=function(){ var r=ob.apply(this,arguments); try{ refreshBadge(); }catch(e){} return r; };
      wb.__aymCombo=1; window.updateUnreadBadge=wb;
    }
  }catch(e){}
  try{
    var os=window.sidebarAction;
    if(typeof os==='function' && !os.__aymMsg){
      var ws=function(){ var r=os.apply(this,arguments); setTimeout(function(){ try{ boot(); poll(); }catch(e){} },250); return r; };
      ws.__aymMsg=1; window.sidebarAction=ws;
    }
  }catch(e){}
  try{
    var ol=window.doLogin;
    if(typeof ol==='function' && !ol.__aymMsg){
      var wl=function(){ var r=ol.apply(this,arguments); setTimeout(function(){ try{ boot(); poll(); }catch(e){} },900); return r; };
      wl.__aymMsg=1; window.doLogin=wl;
    }
  }catch(e){}
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
  document.addEventListener('DOMContentLoaded',function(){ setTimeout(boot,1200); setTimeout(boot,3000); });
  setInterval(function(){ try{ boot(); poll(); }catch(e){} }, 5000);
})();

