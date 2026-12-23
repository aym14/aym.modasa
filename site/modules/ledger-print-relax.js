
/* ============================================================
   Mobile/browser-menu friendly printing
   ------------------------------------------------------------
   1) before the print dialog opens, scrollable / height-clipped
      boxes (max-height:xxx;overflow:auto) are relaxed so that the
      complete list is printed instead of only the visible part;
   2) everything is restored exactly as it was after printing.
   ============================================================ */
(function(){
  'use strict';
  var changed=[];
  var SKIP={SCRIPT:1,STYLE:1,LINK:1,META:1,HEAD:1,HTML:1,BODY:1};
  function openDialogs(){
    var list=document.querySelectorAll('.modal-overlay,.entry-modal-overlay,.qr-modal-overlay');
    var open=[];
    for(var i=0;i<list.length;i++){
      var el=list[i],cs=window.getComputedStyle(el);
      if(cs.display==='none'||cs.visibility==='hidden')continue;
      if(!el.querySelector('.modal,.entry-modal,.qr-modal-box'))continue;
      open.push(el);
    }
    return open;
  }
  var markedDialogs=[];
  function markDialogs(){
    if(document.body.classList.contains('ledger-print-mode') || document.getElementById('ledgerPrintRoot')) return;
    var open=openDialogs();
    if(!open.length)return;
    for(var i=0;i<open.length;i++){
      open[i].classList.add('lp-open');
      markedDialogs.push(open[i]);
    }
    document.documentElement.classList.add('lp-modal-print');
  }
  function unmarkDialogs(){
    for(var i=0;i<markedDialogs.length;i++){if(markedDialogs[i])markedDialogs[i].classList.remove('lp-open');}
    markedDialogs=[];
    document.documentElement.classList.remove('lp-modal-print');
  }
  function relax(){
    if(document.body.classList.contains('ledger-print-mode'))return; /* own print engine handles this */
    changed=[];
    markDialogs();
    var nodes=document.querySelectorAll('#app *, #app');
    for(var i=0;i<nodes.length;i++){
      var el=nodes[i];
      if(SKIP[el.tagName])continue;
      var inline=el.getAttribute('style')||'';
      var clipped=/max-height|overflow/i.test(inline)&&(el.scrollHeight>el.clientHeight+4||el.scrollWidth>el.clientWidth+4);
      if(!clipped)continue;
      changed.push({el:el,style:inline});
      el.style.setProperty('max-height','none','important');
      el.style.setProperty('height','auto','important');
      el.style.setProperty('overflow','visible','important');
      el.style.setProperty('overflow-x','visible','important');
      el.style.setProperty('overflow-y','visible','important');
    }
    document.documentElement.classList.add('ledger-printing');
  }
  function restore(){
    for(var i=0;i<changed.length;i++){
      var rec=changed[i];
      if(!rec.el)continue;
      /* J10: restore through the CSSOM (cssText), not setAttribute('style') —
         style-src no longer allows style attributes to be set that way. */
      if(rec.style){rec.el.style.cssText=rec.style;}else{rec.el.removeAttribute('style');}
    }
    changed=[];
    unmarkDialogs();
    if(!document.body.classList.contains('ledger-print-mode'))document.documentElement.classList.remove('ledger-printing');
  }
  window.addEventListener('beforeprint',relax);
  window.addEventListener('afterprint',restore);
  window.ledgerPrintRelax=relax;window.ledgerPrintRelaxRestore=restore;
})();
