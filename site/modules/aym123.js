
(function(){
  /* ================= પ્રિન્ટ પૂર્વાવલોકન ================= */
  function toast(m){ try{ if(typeof showToast==='function') showToast(m); }catch(e){} }
  window.previewLedger=function(kind){
    var C=window.LedgerPrintCore;
    if(!C||typeof C.printSources!=='function'){ toast('⚠️ પૂર્વાવલોકન ઉપલબ્ધ નથી'); return false; }
    var cfg;
    try{ cfg=C.printSources(kind); }catch(e){ toast('⚠️ માહિતી મળી નથી'); return false; }
    if(!cfg || !cfg.sources || !cfg.sources.length){ toast('⚠️ પૂર્વાવલોકન માટે માહિતી નથી'); return false; }
    var root;
    try{ root=C.buildPrintRoot(cfg); }catch(e){ toast('⚠️ પૂર્વાવલોકન બન્યું નહીં'); return false; }
    try{ if(C.applyPrintExtras) C.applyPrintExtras(root,cfg); }catch(e){}
    root.id='ledgerPreviewRoot';
    var ov=document.createElement('div'); ov.id='ledgerPreviewOverlay';
    ov.innerHTML='<div class="lpx-bar"><b class="lpx-title"></b>'+
      '<div><button type="button" class="lpx-primary" id="lpxPrint">પ્રિન્ટ કરો</button> '+
      '<button type="button" id="lpxClose">બંધ કરો</button></div></div>'+
      '<div class="lpx-scroll"><div class="lpx-paper"></div></div>';
    ov.querySelector('.lpx-title').textContent='પૂર્વાવલોકન · '+String(cfg.title||'પ્રિન્ટ');
    ov.querySelector('.lpx-paper').appendChild(root);
    document.body.appendChild(ov);
    ov.querySelector('#lpxClose').onclick=function(){ ov.remove(); };
    ov.querySelector('#lpxPrint').onclick=function(){
      try{
        ov.remove();
        Promise.resolve(C.runPrint(cfg)).then(function(ok){
          if(!ok) toast('⚠️ પ્રિન્ટ શરૂ થઈ શકી નથી');
        }).catch(function(){toast('⚠️ પ્રિન્ટ શરૂ થઈ શકી નથી');});
      }catch(e){ toast('⚠️ પ્રિન્ટ શરૂ થઈ શકી નથી'); }
    };
    return true;
  };

  /* ================= સહીના નામ (સેટિંગ) ================= */
  function signNames(){ try{ return JSON.parse(localStorage.getItem('fm_print_sign_names')||'{}'); }catch(e){ return {}; } }
  function buildSignFields(){
    var card=document.getElementById('printSettingsCard');
    if(!card || document.getElementById('pcsSignRow')) return;
    var names=signNames();
    var box=document.createElement('div');
    box.className='pcs-sign-row'; box.id='pcsSignRow';
    [['prep','તૈયાર કરનાર'],['check','ચકાસનાર'],['member','સભ્યની સહી']].forEach(function(p){
      var w=document.createElement('div');
      w.innerHTML='<label class="pcs-sign-field-label">'+p[1]+'નું નામ</label>'+
        '<input type="text" class="pcs-sign-field-input" id="pcsSign_'+p[0]+'" maxlength="40" placeholder="નામ">';
      w.querySelector('input').value=names[p[0]]||'';
      w.querySelector('input').addEventListener('input',function(){
        var n=signNames(); n[p[0]]=this.value.trim(); 
        try{ localStorage.setItem('fm_print_sign_names',JSON.stringify(n)); }catch(e){}
      });
      box.appendChild(w);
    });
    var hint=document.createElement('p');
    hint.className='pcs-sign-hint';
    hint.textContent='આ નામ પ્રિન્ટમાં સહીની લાઇન નીચે દેખાશે.';
    var act=card.querySelector('.modal-actions');
    if(act){ card.insertBefore(box, act); card.insertBefore(hint, act); }
    else { card.appendChild(box); card.appendChild(hint); }
  }

  /* ================= મોબાઇલ એન્ટ્રી કાર્ડ (એક ટેપે વિગત) ================= */
  function money(v){ try{ return '₹ '+fmtAmt(v); }catch(e){ return '₹ '+v; } }
  function dstr(d){ try{ return fmtDate(d); }catch(e){ return d; } }
  function renderCards(){
    var view=document.getElementById('viewEntries');
    if(!view) return;
    var wrap=view.querySelector('.table-wrapper');
    if(!wrap) return;
    var box=document.getElementById('aymMobileCards');
    if(!box){ box=document.createElement('div'); box.id='aymMobileCards'; wrap.parentNode.insertBefore(box,wrap); }
    // Staff use the real table so grouped, flat and passbook views retain their semantics.
    if (typeof isParty !== 'function' || !isParty()) { view.classList.remove('aym-cards-on'); box.innerHTML=''; return; }
    var arr=[]; try{ arr=(typeof getFiltered==='function')?getFiltered():[]; }catch(e){ arr=[]; }
    arr=arr.slice().sort(function(a,b){ return (a.date<b.date)?1:((a.date>b.date)?-1:0); });
    view.classList.add('aym-cards-on');
    if(!arr.length){ box.innerHTML='<div class="aym-empty">કોઈ એન્ટ્રી મળી નથી.</div>'; return; }
    var html=arr.slice(0,300).map(function(e){
      var p=null,c=null;
      try{ p=getParty(e.partyId); }catch(x){}
      try{ c=getCat(e.categoryId); }catch(x){}
      var inc=e.type==='income';
      var nm=(p&&p.name)?p.name:(inc?'આવક':'ખર્ચ');
      var _mp=((typeof aymIsPendingLoanEntry==='function') && aymIsPendingLoanEntry(e)) ? ' · ⏳બાકી' : '';
      var sub=[c?c.name:'', dstr(e.date), e.paymentMode||''].filter(Boolean).join(' · ')+_mp;
      return '<div class="aym-card '+(inc?'':'exp')+'" data-id="'+esc(e.id)+'" role="button" tabindex="0">'+
        '<div class="aym-card-main"><strong class="user-content">'+esc(nm)+'</strong><small class="user-content">'+esc(sub)+'</small></div>'+
        '<div class="aym-card-amt '+(inc?'inc':'exp')+'">'+(inc?'+':'−')+esc(money(e.amount))+'</div></div>';
    }).join('');
    box.innerHTML=html;
    box.querySelectorAll('.aym-card').forEach(function(el){
      var open=function(){ try{ viewEntryDetail(el.dataset.id); }catch(e){} };
      el.addEventListener('click', open);
      el.addEventListener('keydown', function(ev){ if(ev.key==='Enter'||ev.key===' ') { ev.preventDefault(); open(); } });
    });
  }
  var cardTimer=0;
  function scheduleCards(){ clearTimeout(cardTimer); cardTimer=setTimeout(renderCards,180); }

  function boot(){
    buildSignFields();
    renderCards();
    var tb=document.getElementById('tableBody');
    if(tb && !window.__aymCardObs){
      window.__aymCardObs=1;
      try{ new MutationObserver(scheduleCards).observe(tb,{childList:true,subtree:true}); }catch(e){}
    }
    if(!window.__aymCardHooks){
      window.__aymCardHooks=1;
      ['applyFilters','renderTable','switchView'].forEach(function(fn){
        var orig=window[fn];
        if(typeof orig==='function') window[fn]=function(){ var r=orig.apply(this,arguments); scheduleCards(); return r; };
      });
    }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
  document.addEventListener('DOMContentLoaded',function(){ setTimeout(boot,900); });
  document.addEventListener('visibilitychange',function(){ if(!document.hidden) scheduleCards(); });
})();
