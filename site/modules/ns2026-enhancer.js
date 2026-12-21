
/* NEW STRUCTURE 2026 — presentation only. Ledger data & handlers unchanged. */
(function(){
  'use strict';
  document.body.classList.add('ns2026');
  var header=document.querySelector('.header.ns-topbar');
  function onScroll(){ if(header) header.classList.toggle('ns-scrolled', window.scrollY>8); }
  window.addEventListener('scroll', onScroll, {passive:true}); onScroll();
  if (typeof updateSidebarToggleIcon==='function') { try{ updateSidebarToggleIcon(); }catch(e){} }
  document.addEventListener('keydown', function(e){
    if(e.key==='Escape' && document.body.classList.contains('sidebar-open') && typeof closeSidebar==='function') closeSidebar();
  });
})();
