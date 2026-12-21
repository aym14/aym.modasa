
/* ---------------------------------------------------------------
   MOBILE FIX PACK runtime:
   1) --dock-h : real height of the bottom dock, so FAB / toast /
      page padding can never sit under it;
   2) table wrappers know whether they actually scroll, so the
      "swipe →" affordance and the edge shadow only appear when needed.
   --------------------------------------------------------------- */
(function(){
  'use strict';
  function px(n){return Math.round(n)+'px';}
  function syncDockHeight(){
    var dock=document.getElementById('wsDock');
    var h=0;
    if(dock && getComputedStyle(dock).display!=='none' && getComputedStyle(dock).visibility!=='hidden'){
      var r=dock.getBoundingClientRect();
      if(r.height>0) h=Math.max(0, window.innerHeight - r.top);
    }
    document.documentElement.style.setProperty('--dock-h', px(h));
  }
  function syncTables(){
    var list=document.querySelectorAll('.table-wrapper,.report-output,.qr-passbook-table-wrap');
    for(var i=0;i<list.length;i++){
      var el=list[i];
      var scrollable=el.scrollWidth > el.clientWidth + 2;
      el.classList.toggle('is-scrollable', scrollable);
      var atEnd=!scrollable || el.scrollLeft + el.clientWidth >= el.scrollWidth - 3;
      el.classList.toggle('at-end', atEnd);
    }
  }
  var rafId=0;
  function schedule(){ if(rafId) return; rafId=window.requestAnimationFrame(function(){ rafId=0; syncTables(); syncDockHeight(); }); }
  function all(){ schedule(); }

  /* FAB slides out of the way while the user scrolls down a long list */
  var lastY=window.pageYOffset||0, fabHidden=false;
  function setFabHidden(hide){
    var fab=document.getElementById('fabAddEntry');
    if(!fab) return;
    if(hide===fabHidden) return;
    fabHidden=hide;
    fab.classList.toggle('fab-hidden',hide);
  }
  window.addEventListener('scroll', function(){
    var y=window.pageYOffset||0;
    if(y>lastY+6 && y>120) setFabHidden(true);
    else if(y<lastY-6 || y<=120) setFabHidden(false);
    lastY=y;
  }, {passive:true});

  document.addEventListener('scroll', function(e){
    var t=e.target;
    if(t && t.nodeType===1 && t.classList && (t.classList.contains('table-wrapper')||t.classList.contains('report-output'))) schedule();
  }, true);
  window.addEventListener('resize', all);
  window.addEventListener('orientationchange', function(){ setTimeout(all, 300); });
  document.addEventListener('DOMContentLoaded', all);
  window.addEventListener('load', all);

  /* re-run after any view / dialog render (throttled, no polling) */
  var obs=new MutationObserver(function(){ schedule(); });
  function syncRoleSelect(){
    try{
      var sel=document.getElementById('newUserRole'); if(!sel || !window.aymRoleOptions) return;
      var want=rolesList().filter(function(r){ return r.keep; }).map(function(r){ return r.name; }).join('|');
      if(sel.dataset.aymSync===want) return;
      var cur=sel.value; sel.innerHTML=aymRoleOptions(cur); sel.dataset.aymSync=want;
    }catch(e){}
  }
  function boot(){
    obs.observe(document.body, {attributes:true, attributeFilter:['class','style','hidden'], childList:true, subtree:true});
    all();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  /* keep the FAB/dock in sync when the soft keyboard opens */
  if(window.visualViewport){
    window.visualViewport.addEventListener('resize', syncDockHeight);
  }
  window.nsMobileFixpackSync=all;
})();
