
/* =====================================================================
   “વાંચવા અને વાપરવાની સુવિધા” કાર્ડ — સંપૂર્ણ ભાષા-આધારિત
 ગુજરાતી / English / हिंदी ત્રણેય માટે અલગ લખાણ અને રંગનાં નામ.
 આ કાર્ડ data-no-i18n છે એટલે સામાન્ય ટ્રાન્સલેટર અહીંના શબ્દો
 પાછા બદલી નાખતું નથી (દા.ત. “Sand” / “Normal” ની ગડબડ નહીં).
   ===================================================================== */
(function(){
  'use strict';
  var T = {
    gu: {
      title:'વાંચવા અને વાપરવાની સુવિધા',
      desc:'આ ડિવાઇસનો દેખાવ ગોઠવો.',
      accentLabel:'એપનો રંગ',
      densityLabel:'ફોર્મ અને યાદીમાં જગ્યા',
      motion:'હલનચલન અને એનિમેશન ઓછાં રાખો',
      accents:{emerald:'લીલો', indigo:'વાદળી', sand:'કથ્થઈ'},
      densities:{standard:'સામાન્ય', comfortable:'મોટા નિયંત્રણો અને વધુ જગ્યા'},
      groups:['સામાન્ય','હિસાબ','લોકો અને અધિકાર','પ્રિન્ટ અને રિપોર્ટ','સિસ્ટમ'],
      appearance:'દેખાવ અને ભાષા'
    },
    en: {
      title:'Reading & usability',
      desc:'Adjust this device’s appearance.',
      accentLabel:'App colour',
      densityLabel:'Space in forms and lists',
      motion:'Reduce motion and animation',
      accents:{emerald:'Emerald green', indigo:'Indigo blue', sand:'Sand brown'},
      densities:{standard:'Normal', comfortable:'Bigger controls and more space'},
      groups:['General','Ledger','People & permissions','Print & reports','System'],
      appearance:'Appearance & language'
    },
    hi: {
      title:'पढ़ने और उपयोग की सुविधा',
      desc:'इस डिवाइस का रूप सेट करें।',
      accentLabel:'ऐप का रंग',
      densityLabel:'फ़ॉर्म और सूची में जगह',
      motion:'मोशन और एनिमेशन कम रखें',
      accents:{emerald:'हरा', indigo:'नीला', sand:'भूरा'},
      densities:{standard:'सामान्य', comfortable:'बड़े कंट्रोल और अधिक जगह'},
      groups:['सामान्य','हिसाब','लोग और अनुमतियाँ','प्रिंट और रिपोर्ट','सिस्टम'],
      appearance:'रूप और भाषा'
    }
  };

  function setText(el, txt){
    if(!el || txt == null) return;
    if(el.childNodes.length===1 && el.firstChild.nodeType===3){
      if(el.firstChild.nodeValue!==txt) el.firstChild.nodeValue=txt;
    } else if(el.textContent!==txt){
      el.textContent=txt;
    }
  }
  function setTailText(el, txt){
    if(!el) return;
    var keep=[], i, n;
    for(i=0;i<el.childNodes.length;i++){ n=el.childNodes[i]; if(n.nodeType!==3) keep.push(n); }
    while(el.firstChild) el.removeChild(el.firstChild);
    for(i=0;i<keep.length;i++) el.appendChild(keep[i]);
    el.appendChild(document.createTextNode(' '+txt));
  }

  var applying=false;
  function apply(){
    if(applying) return;
    applying=true;
    try{
      var L=(window.aymGetLang && window.aymGetLang()) || 'gu';
      var t=T[L] || T.gu;
      var card=document.getElementById('aymAccessibilityCard');
      if(card){
        card.setAttribute('data-no-i18n','');
        setText(card.querySelector('h3'), t.title);
        setText(card.querySelector('p'), t.desc);
        setText(card.querySelector('label[for="wsAccent"]'), t.accentLabel);
        setText(card.querySelector('label[for="displayDensity"]'), t.densityLabel);
        var mo=card.querySelector('.display-motion-label');
        if(mo && mo.querySelector('input')) setTailText(mo, t.motion);
        else setText(mo, t.motion);
        var acc=card.querySelector('#wsAccent'), den=card.querySelector('#displayDensity');
        if(acc){
          [].slice.call(acc.options).forEach(function(o){ if(t.accents[o.value]) o.textContent=t.accents[o.value]; });
          acc.setAttribute('aria-label', t.accentLabel);
        }
        if(den){
          [].slice.call(den.options).forEach(function(o){ if(t.densities[o.value]) o.textContent=t.densities[o.value]; });
          den.setAttribute('aria-label', t.densityLabel);
        }
      }
      /* “સામાન્ય” શબ્દ બે જગ્યાએ છે: જૂથનું નામ (General) અને
 ડ્રોપડાઉન વિકલ્પ (Normal) — જૂથનું નામ અહીં અલગથી ગોઠવીએ છીએ. */
      var nav=document.getElementById('settingsNav');
      if(nav){
        [].slice.call(nav.querySelectorAll('details[data-group^="aymg"] > summary')).forEach(function(sm){
          var g=sm.closest ? sm.closest('details') : sm.parentNode;
          var idx=parseInt(String(g && g.getAttribute('data-group') || '').replace('aymg',''),10);
          if(!isNaN(idx) && t.groups[idx]){
            sm.setAttribute('data-no-i18n','');
            setText(sm, t.groups[idx]);
          }
        });
        var ab=nav.querySelector('#tabAppearance');
        if(ab){ if(ab.querySelector('i')) setTailText(ab, t.appearance); else setText(ab, t.appearance); }
      }
      var h=document.getElementById('settingsSectionTitle');
      if(h && /દેખાવ|Appearance|रूप/.test(h.textContent||'')) setText(h, t.appearance);
    }catch(e){} finally { applying=false; }
  }
  window.aymApplyAppearanceI18n=apply;

  /* ભાષા બદલતાં જ કાર્ડ પણ બદલાય */
  var _set=window.aymSetLang;
  if(typeof _set==='function'){
    window.aymSetLang=function(){ var r=_set.apply(this,arguments); apply(); return r; };
  }
  var _re=window.aymRetranslate;
  if(typeof _re==='function'){
    window.aymRetranslate=function(){ var r=_re.apply(this,arguments); apply(); return r; };
  }

  /* સેટિંગ્સ નેવિગેશન ફરીથી બને ત્યારે પણ લાગુ રહે */
  var timer=null;
  function schedule(){ clearTimeout(timer); timer=setTimeout(apply,60); }
  function attach(){
    try{
      if(window.MutationObserver){
        var ob=new MutationObserver(function(){ if(!applying) schedule(); });
        var nav=document.getElementById('settingsNav'), card=document.getElementById('aymAccessibilityCard');
        if(nav) ob.observe(nav,{childList:true,subtree:true});
        if(card) ob.observe(card,{childList:true,subtree:true});
      }
    }catch(e){}
    apply();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', function(){ setTimeout(attach,80); });
  else setTimeout(attach,80);
  setTimeout(apply,450);
  setTimeout(apply,1300);
})();
