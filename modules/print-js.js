
/* પ્રિન્ટ સેટિંગ + સીધી પ્રિન્ટ */
(function(){
  'use strict';
  function $(id){return document.getElementById(id);}
  function core(){return window.LedgerPrintCore||null;}
  function toast(msg){ if(typeof window.showToast==='function') window.showToast(msg); }
  function setVal(id,v){ var el=$(id); if(el&&v!=null) el.value=v; }
  function setChk(id,v){ var el=$(id); if(el) el.checked=!!v; }
  function val(id){ var el=$(id); return el?el.value:''; }
  function chk(id){ var el=$(id); return el?!!el.checked:false; }

  window.printPrefsFill=function(){
    var C=core(); if(!C) return;
    var p=C.printPrefs();
    setVal('pcsPaper',p.paper); setVal('pcsOrient',p.orient);
    setChk('pcsLogo',p.logo!==false); setChk('pcsSign',p.sign!==false); setChk('pcsWords',true);
    if($('pcsWords')) $('pcsWords').disabled=true;
    setVal('pcsOrgAddress',p.org.address||''); setVal('pcsOrgPhone',p.org.phone||''); setVal('pcsOrgReg',p.org.reg||'');
    syncPrintCards();
  };
  var PRINT_CARDS={remarks:'pcsHideRemarksCard',voucher:'pcsHideVoucherCard',mode:'pcsHideModeCard'};
  function syncPrintCards(){
    var C=core(); if(!C) return;
    var p=C.printPrefs();
    Object.keys(PRINT_CARDS).forEach(function(k){
      var card=$(PRINT_CARDS[k]);
      if(card) card.classList.toggle('active',!!p.hide[k]);
    });
  }
  window.togglePrintCol=function(key){
    var C=core(); if(!C) return;
    var p=C.printPrefs();
    p.hide[key]=!p.hide[key];
    C.savePrintPrefs(p);
    syncPrintCards();
    toast(p.hide[key]?'આ કોલમ પ્રિન્ટમાંથી દૂર થશે':'આ કોલમ પ્રિન્ટમાં પાછી આવશે');
  };
  window.printPrefsChanged=function(silent){
    var C=core(); if(!C) return;
    var p=C.printPrefs();
    if($('pcsPaper')) p.paper=val('pcsPaper');
    if($('pcsOrient')) p.orient=val('pcsOrient');
    if($('pcsLogo')) p.logo=chk('pcsLogo');
    if($('pcsSign')) p.sign=chk('pcsSign');
    p.words=true;
    p.org={address:val('pcsOrgAddress').trim(),phone:val('pcsOrgPhone').trim(),reg:val('pcsOrgReg').trim()};
    C.savePrintPrefs(p);
    if(!silent) toast('પ્રિન્ટ સેટિંગ સેવ થયું');
  };

  /* સીધી પ્રિન્ટ: કોઈ પૂર્વદર્શન વિન્ડો નહીં — બ્રાઉઝરની પ્રિન્ટ સીધી ખૂલે */
  function runPrint(kind){
    var C=core();
    if(!C){ toast('પ્રિન્ટ સેવા ઉપલબ્ધ નથી'); return Promise.resolve(false); }
    var config=null;
    try{
      var dlg=C.dialogPrintConfig();
      config=dlg || (kind?C.printSources(kind):C.autoPrintConfig());
    }catch(e){ config=null; }
    if(!config || !config.sources || !config.sources.length){ toast('પ્રિન્ટ કરવા માટે માહિતી ઉપલબ્ધ નથી'); return Promise.resolve(false); }
    return Promise.resolve(C.runPrint(config)).then(function(ok){
      if(!ok) return false;
      setTimeout(function(){ toast('PDF જોઈએ તો પ્રિન્ટ વિન્ડોમાં “Save as PDF” પસંદ કરો'); },900);
      return true;
    }).catch(function(){ return false; });
  }
  /* સેટિંગમાંથી પ્રિન્ટ: પહેલાં સેટિંગ બંધ કરો, પછી હાલનું પેજ પ્રિન્ટ કરો */
  window.printCurrentView=function(){
    try{ if(typeof closeSettings==='function') closeSettings(); }catch(e){}
    setTimeout(function(){
      var C=core();
      if(!C){ try{ window.print(); }catch(e){} return; }
      var cfg=null;
      try{ cfg=C.dialogPrintConfig() || C.autoPrintConfig(); }catch(e){ cfg=null; }
      if(cfg && cfg.sources && cfg.sources.length){
        Promise.resolve(C.runPrint(cfg)).then(function(ok){
          if(!ok){ try{ window.print(); }catch(e){} }
        }).catch(function(){ try{ window.print(); }catch(e){} });
      } else {
        try{ window.print(); }catch(e){}
      }
    },260);
  };
  window.printNow=runPrint;
  window.openPrintSettings=function(){
    try{ if(typeof window.openSettings==='function') window.openSettings(); }catch(e){}
    try{ if(typeof window.switchSettingsTab==='function') window.switchSettingsTab('print'); }catch(e){}
    setTimeout(function(){ if(window.printPrefsFill) window.printPrefsFill(); },150);
  };

  if(typeof window.switchSettingsTab==='function'){
    var originalTab=window.switchSettingsTab;
    window.switchSettingsTab=function(){
      var out=originalTab.apply(this,arguments);
      setTimeout(function(){ if(window.printPrefsFill) window.printPrefsFill(); },40);
      return out;
    };
  }
  if(typeof window.openSettings==='function'){
    var originalOpen=window.openSettings;
    window.openSettings=function(){
      var out=originalOpen.apply(this,arguments);
      setTimeout(function(){ if(window.printPrefsFill) window.printPrefsFill(); },80);
      return out;
    };
  }
  setTimeout(function(){ if(window.printPrefsFill) window.printPrefsFill(); },600);
})();
