
/* શોર્ટકટ ડીપ-લિંક: index.html#new-entry | #reports | #entries (હોમ સ્ક્રીન આઇકોન પરથી સીધું)
 એપ બૂટ થઈને પોતાનું પહેલું વ્યૂ દેખાડે એના પછી લાગુ કરીએ છીએ — એટલે કેટલાક વાર ફરી પ્રયત્ન કરીએ. */
(function(){
  var hash='';
  try{ hash=String((window.__AYM_BOOT_HASH||location.hash||'')).replace('#','').toLowerCase(); }catch(e){}
  if(!hash) return;
  var TARGET={ 'new-entry':'entry', 'reports':'viewReports', 'entries':'viewEntries' };
  var target=TARGET[hash];
  if(!target) return;

  function booted(){
    try{
      if(!localStorage.getItem('fm_session_v1')) return false;
      var ls=document.getElementById('loginOverlay');
      if(ls && getComputedStyle(ls).display!=='none') return false;
      return true;
    }catch(e){ return false; }
  }
  function apply(){
    try{
      if(hash==='new-entry'){ if(typeof openEntryForm==='function'){ openEntryForm(); return true; } return false; }
      if(typeof switchView==='function'){ switchView(hash); return true; }
    }catch(e){}
    return false;
  }
  function reached(){
    try{
      if(hash==='new-entry'){
        var d=document.getElementById('entryDate');
        return !!(d && d.offsetParent!==null);
      }
      var el=document.getElementById(target);
      return !!(el && el.classList.contains('active'));
    }catch(e){ return false; }
  }
  var ticks=0, ok=0;
  var t=setInterval(function(){
    ticks++;
    if(booted()){
      var now=reached();
      if(!now) apply();
      ok = (now || reached()) ? ok+1 : 0;
      if(ok>=2){
        clearInterval(t);
        try{ history.replaceState(null,'',location.pathname+location.search); }catch(e){}
      }
    }
    if(ticks>24) clearInterval(t);
  },400);
})();
