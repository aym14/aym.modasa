
(function(){
  var words={
    gu:{placeholder:'સેટિંગ શોધો…',aria:'સેટિંગ શોધો',empty:'કોઈ સેટિંગ મળ્યું નથી.'},
    en:{placeholder:'Search settings…',aria:'Search settings',empty:'No settings found.'},
    hi:{placeholder:'सेटिंग खोजें…',aria:'सेटिंग खोजें',empty:'कोई सेटिंग नहीं मिली।'}
  };
  function update(){
    var lang=(window.aymGetLang && window.aymGetLang()) || 'en';
    var text=words[lang] || words.en;
    var input=document.getElementById('wsSettingsHomeSearch');
    var empty=document.querySelector('#wsSettingsHome .ws-settings-home-empty');
    if(input){ input.placeholder=text.placeholder; input.setAttribute('aria-label',text.aria); }
    if(empty) empty.textContent=text.empty;
  }
  window.aymRefreshSettingsHomeSearchLanguage=update;
  update();
  var original=window.aymSetLang;
  if(typeof original==='function' && !original.__settingsHomeSearchWrapped){
    var wrapped=function(){ var result=original.apply(this,arguments); update(); return result; };
    wrapped.__settingsHomeSearchWrapped=true;
    window.aymSetLang=wrapped;
  }
})();
