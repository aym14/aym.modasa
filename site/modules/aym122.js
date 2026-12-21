
(function(){
  /* ---------- રકમ શબ્દોમાં (રસીદ/વિગત માટે) ---------- */
  var U=['','એક','બે','ત્રણ','ચાર','પાંચ','છ','સાત','આઠ','નવ','દસ','અગિયાર','બાર','તેર','ચૌદ','પંદર','સોળ','સત્તર','અઢાર','ઓગણીસ'];
  var T=['','','વીસ','ત્રીસ','ચાલીસ','પચાસ','સાઠ','સિત્તેર','એંસી','નેવું'];
  function two(n){ if(n<20) return U[n]; var t=Math.floor(n/10),u=n%10; return T[t]+(u?' '+U[u]:''); }
  function three(n){ var h=Math.floor(n/100),r=n%100,out=''; if(h) out=U[h]+' સો'; if(r) out+=(out?' ':'')+two(r); return out; }
  window.aymWords=function(v){
    var n=Math.abs(Number(v)||0), rup=Math.floor(n), pa=Math.round((n-rup)*100);
    if(pa===100){rup+=1;pa=0;}
    var rest=rup,out='',g=[[10000000,'કરોડ'],[100000,'લાખ'],[1000,'હજાર'],[100,'સો']];
    for(var i=0;i<g.length;i++){ var d=Math.floor(rest/g[i][0]); if(d){ out+=(out?' ':'')+three(d)+' '+g[i][1]; rest=rest%g[i][0]; } }
    if(rest) out+=(out?' ':'')+three(rest);
    if(!out) out='શૂન્ય';
    out+=' રૂપિયા';
    out+= pa ? (' અને '+two(pa)+' પૈસા') : ' પૂરા';
    return out;
  };

  /* ---------- પ્રિન્ટ સેટિંગ અલગ વિભાગમાં ---------- */
  function setupPrintPanel(){
    var card=document.getElementById('printSettingsCard');
    if(!card) return;
    var existing=document.getElementById('settingsPrint');
    if(existing){
      if(!existing.querySelector('.settings-panel-scroll')){
        var sc=document.createElement('div');
        sc.className='settings-panel-scroll';
        while(existing.firstChild) sc.appendChild(existing.firstChild);
        existing.appendChild(sc);
      }
      return;
    }
    var app=document.getElementById('settingsAppearance');
    if(!app) return;
    var pan=document.createElement('div');
    pan.id='settingsPrint'; pan.className='settings-panel-section';
    var scroll=document.createElement('div');
    scroll.className='settings-panel-scroll';
    scroll.appendChild(card);
    pan.appendChild(scroll);
    app.parentNode.insertBefore(pan, app.nextSibling);
  }

  /* ---------- Android / બ્રાઉઝર બેક બટન ---------- */
  window.aymMobileBack=function(){
    try{
      var mods=[].slice.call(document.querySelectorAll('.modal-overlay,.entry-modal-overlay')).filter(function(m){
        var cs=getComputedStyle(m);
        return cs.display!=='none' && cs.visibility!=='hidden' && m.getBoundingClientRect().height>2;
      });
      if(mods.length){
        var m=mods[mods.length-1];
        var x=m.querySelector('.modal-close,[data-aym-click="5be8cd99"],[data-aym-click="1b09d98c"],[data-aym-click="85fa6109"],[data-aym-click="dd58e167"],[data-aym-click="225e0f93"],[data-aym-click="8d24acb9"],[data-aym-click="d30e1922"],[data-aym-click="28a17556"],[data-aym-click="2d370d09"],[data-aym-click="8457ada1"],[data-aym-click="8d71faba"],[data-aym-click="94f84b7d"],[data-aym-click="548585c9"],[data-aym-click="af1b4d16"],[data-aym-click="c6d3b25d"],[data-aym-click="f7af4807"],[data-aym-click="443a0c8f"]');
        if(x){ x.click(); return true; }
        m.classList.add('is-hidden'); return true;
      }
      var sheet=document.querySelector('.ns-sheet.open');
      if(sheet){ sheet.classList.remove('open'); var bd=document.querySelector('.ns-sheet-backdrop.open'); if(bd) bd.classList.remove('open'); return true; }
      if(document.body.classList.contains('sidebar-open')){ document.body.classList.remove('sidebar-open'); return true; }
      var home=document.querySelector('#wsDock [data-ws-view="home"]');
      var onHome=document.getElementById('viewHome');
      if(home && (!onHome || !onHome.classList.contains('active'))){ home.click(); return true; }
      return false;
    }catch(e){ return false; }
  };

  function boot(){
    try{ setupPrintPanel(); }catch(e){}
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot);
  else boot();
  document.addEventListener('DOMContentLoaded',function(){ setTimeout(boot,900); });
})();
