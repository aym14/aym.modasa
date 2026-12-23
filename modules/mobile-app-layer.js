
/* ================= Mobile app layer: ઇન્સ્ટોલ + ઑફલાઇન (Service Worker) =================
 એપ પહેલેથી જ મોબાઇલ-ફ્રેન્ડલી છે. આ લેયર ત્રણ વસ્તુ કરે છે:
   1) sw.js નોંધાવે → ઇન્ટરનેટ વગર પણ એપ ખૂલે (ઑફલાઇન કૅશ)
   2) Android Chrome માં "📲 એપ ઇન્સ્ટોલ કરો" પટ્ટી દેખાડે
   3) iPhone માટે Share → Add to Home Screen ની સૂચના આપે
 એપની અંદરના કોઈ કામમાં દખલ કરતું નથી — બધું try/catch માં. */
(function(){
  var KEY='fm_install_bar_v1';
  var html=document.documentElement;
  var standalone=false;
  try{
    standalone=(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      || (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches)
      || navigator.standalone===true;
  }catch(e){}
  if(standalone) html.classList.add('aym-standalone');

  /* ---- Service Worker ---- */
  try{
    if(!window.__AYM_SINGLE_FILE_NO_SW && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)){
      /* updateViaCache:'none' — sw.js કદી બ્રાઉઝર કૅશમાંથી ન લેવાય,
 જેથી GitHub પર નવી ફાઇલ મૂકતાં જ ફોન/કોમ્પ્યુટરને ખબર પડે */
      var regP=null;
      var doReg=function(){
        try{
          regP=navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
          regP.then(function(reg){
            try{ reg.update(); }catch(e){}
            setInterval(function(){ try{ if(document.visibilityState==='visible') reg.update(); }catch(e){} }, 15*60*1000);
            document.addEventListener('visibilitychange',function(){
              if(document.visibilityState==='visible'){ try{ reg.update(); }catch(e){} }
            });
          }).catch(function(){});
        }catch(e){}
      };
      if(document.readyState==='complete') doReg();
      else window.addEventListener('load',doReg);
    }
  }catch(e){}

  /* ---- ઇન્સ્ટોલ પટ્ટી ---- */
  var bar=null, deferred=null, closed=false;
  function dismissed(){ try{ return localStorage.getItem(KEY)==='1'; }catch(e){ return true; } }
  function dismiss(){ closed=true; try{ localStorage.setItem(KEY,'1'); }catch(e){} hide(); }
  function hide(){ if(bar){ bar.classList.remove('in'); setTimeout(function(){ if(bar&&bar.parentNode) bar.parentNode.removeChild(bar); bar=null; },200); } }
  function iconPath(){ return './icons/app-icon-192.png'; }
  function build(opts){
    if(bar||closed||dismissed()) return;
    bar=document.createElement('div');
    bar.id='aymInstallBar';
    var hasPrompt=!!opts.native;
    bar.innerHTML='<img class="aym-ic" alt="" src="'+iconPath()+'">'+
      '<div class="aym-tx"><b>'+(opts.title||'📲 એપ ઇન્સ્ટોલ કરો')+'</b>'+opts.text+'</div>'+
      (hasPrompt?'<button type="button" class="aym-go">ઇન્સ્ટોલ</button>':'')+
      '<button type="button" class="aym-no">'+(hasPrompt?'પછી':'બંધ')+'</button>';
    document.body.appendChild(bar);
    requestAnimationFrame(function(){ if(bar) bar.classList.add('in'); });
    var go=bar.querySelector('.aym-go'), no=bar.querySelector('.aym-no');
    if(go) go.addEventListener('click',function(){ window.aymInstall(); });
    if(no) no.addEventListener('click',function(){ dismiss(); });
  }
  window.addEventListener('beforeinstallprompt',function(e){
    e.preventDefault(); deferred=e;
    build({native:true,text:'હોમ સ્ક્રીન પર આઇકોન મુકાશે — ઇન્ટરનેટ વગર પણ ચાલશે.'});
  });
  window.addEventListener('appinstalled',function(){ try{ localStorage.setItem(KEY,'1'); }catch(e){} hide(); });
  window.aymInstall=function(){
    if(!deferred){ return false; }
    var e=deferred; deferred=null;
    try{ e.prompt(); }catch(err){ return false; }
    try{ e.userChoice.then(function(c){ if(c && c.outcome==='accepted'){ try{ localStorage.setItem(KEY,'1'); }catch(e2){} hide(); } }); }catch(err){}
    return true;
  };

  /* iPhone / iPad — Safari માં સીધું ઇન્સ્ટોલ બટન હોતું નથી, એટલે સૂચના */
  function isIOS(){
    var ua=navigator.userAgent||'';
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  }
  window.addEventListener('load',function(){
    setTimeout(function(){
      if(standalone||closed||dismissed()) return;
      if(deferred) return; /* Android નો પોતાનો બટન આવી ગયો */
      if(isIOS()) build({native:false,title:'📲 iPhone પર એપ બનાવો',text:'Safari ના Share બટન → <b>Add to Home Screen</b> દબાવો.'});
    },2500);
  });
  /* એપની અંદરથી પણ કૉલ કરી શકાય: window.aymShowInstall() */
  window.aymShowInstall=function(){ closed=false; build({native:!!deferred,text:'હોમ સ્ક્રીન પર આઇકોન મુકાશે — ઇન્ટરનેટ વગર પણ ચાલશે.'}); };
})();
