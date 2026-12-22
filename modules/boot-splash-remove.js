/* ബൂട്ട് സ്പ്ലാഷ്: പേജ് ലോഡ് പൂർത്തിയായാൽ ഉടൻ മൃദുവായി നീക്കുക; ലോഡ് અટഞ്ഞാൽ സുരക്ഷിത timeout. */
(function(){
  var finished=false, fallbackTimer=0;
  var reduceMotion=false;
  try{ reduceMotion=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches); }catch(e){}
  function hide(){
    if(finished) return;
    finished=true;
    if(fallbackTimer) clearTimeout(fallbackTimer);
    var splash=document.getElementById('aymBootSplash');
    if(!splash) return;
    splash.classList.add('out');
    setTimeout(function(){
      if(splash.parentNode) splash.parentNode.removeChild(splash);
    }, reduceMotion?0:300);
  }
  window.aymHideBootSplash=hide;
  fallbackTimer=setTimeout(hide,8000);
  if(document.readyState==='complete'){
    setTimeout(hide,reduceMotion?0:120);
  }else{
    window.addEventListener('load',function(){ setTimeout(hide,reduceMotion?0:120); },{once:true});
  }
})();
