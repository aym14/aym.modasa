
(function(){
  'use strict';
  function toast(m,th){ try{ if(typeof showToast==='function') showToast(m,th); }catch(e){} }
  function role(){ try{ return currentSession ? currentSession.role : null; }catch(e){ return null; } }
  function who(){ try{ return currentSession ? (currentSession.name || currentSession.username || currentSession.role) : '—'; }catch(e){ return '—'; } }

  /* ================= 1) ભૂમિકા પરવાનગી ================= */
  var PERM_KEYS=[
    ['entry.add','એન્ટ્રી ઉમેરવી'],
    ['entry.edit','એન્ટ્રી સુધારવી / ડિલીટ'],
    ['view.all','બધા સભ્યોનો હિસાબ જોવો'],
    ['loan.approve','લોન મંજૂર / નામંજૂર'],
    ['loan.apply','લોન અરજી ભરવી'],
    ['loan.collect','લોન હપ્તો / દંડ જમા કરવો'],
    ['loan.view.all','બધી લોન જોવી'],
    ['loan.settings','લોન સેટિંગ્સ બદલવી'],
    ['dist.view.all','બધા સભ્યોનું વિતરણ જોવું'],
    ['dist.manage','વિતરણ રેકોર્ડ ઉમેરવો / બદલવો'],
    ['dist.collect','વિતરણની ચુકવણી જમા કરવી'],
    ['print','પ્રિન્ટ અને PDF'],
    ['party.manage','સભ્ય અને કેટેગરી બનાવવા'],
    ['settings','સેટિંગ ખોલવું'],
    ['backup','બેકઅપ / પુનઃસ્થાપન']
  ];
  /* v1.2.5 — ભૂમિકા એડમિન પોતે રાખે/નામ બદલે/નવી ઉમેરે */
  var RKEY='fm_roles_v2';
  var DEFAULT_ROLES=[
    {key:'admin',name:'એડમિન',keep:1,builtin:1},
    {key:'cashier',name:'ખજાનચી',keep:1,builtin:1},
    {key:'president',name:'પ્રમુખ',keep:1,builtin:1},
    {key:'viewer',name:'ઓડિટર',keep:1,builtin:1},
    {key:'party',name:'સભ્ય',keep:1,builtin:1}
  ];
  /* એન્ટ્રી ફેરફાર, લોન મંજૂરી, સેટિંગ અને બેકઅપ — ફક્ત એડમિન.
 ઓડિટર ડિફોલ્ટથી ફક્ત પોતાનો હિસાબ જુએ અને પ્રિન્ટ કરે. */
  var DEFAULTS={
    admin:{'entry.add':1,'entry.edit':1,'view.all':1,'loan.approve':1,'loan.apply':1,'loan.collect':1,'loan.view.all':1,'loan.settings':1,'dist.view.all':1,'dist.manage':1,'dist.collect':1,'print':1,'party.manage':1,'settings':1,'backup':1},
    cashier:{'entry.add':0,'entry.edit':0,'view.all':0,'loan.approve':0,'loan.apply':0,'loan.collect':0,'loan.view.all':0,'loan.settings':0,'print':1,'party.manage':0,'settings':0,'backup':0},
    president:{'entry.add':0,'entry.edit':0,'view.all':0,'loan.approve':0,'loan.apply':0,'loan.collect':0,'loan.view.all':0,'loan.settings':0,'print':1,'party.manage':0,'settings':0,'backup':0},
    viewer:{'entry.add':0,'entry.edit':0,'view.all':0,'loan.approve':0,'loan.apply':0,'loan.collect':0,'loan.view.all':0,'loan.settings':0,'dist.view.all':0,'dist.manage':0,'dist.collect':0,'print':1,'party.manage':0,'settings':0,'backup':0},
    party:{'entry.add':0,'entry.edit':0,'view.all':0,'loan.approve':0,'loan.apply':1,'loan.collect':0,'loan.view.all':0,'loan.settings':0,'print':1,'party.manage':0,'settings':0,'backup':0}
  };
  var KEY='fm_role_perms_v2';
  function perms(){ var o={}; try{ o=JSON.parse(localStorage.getItem(KEY)||'{}'); }catch(e){ o={}; } return o; }
  /* v1.2.9: remove legacy auditor-wide view/approval defaults once on existing installs. */
  try{
    var migrationKey='fm_viewer_scope_migrated_v129';
    if(localStorage.getItem(migrationKey)!=='1'){
      var savedPerms=perms(), viewerPerms=savedPerms.viewer||{};
      ['view.all','loan.approve','loan.apply','loan.view.all','dist.view.all'].forEach(function(k){ viewerPerms[k]=0; });
      savedPerms.viewer=viewerPerms;
      localStorage.setItem(KEY,JSON.stringify(savedPerms));
      localStorage.setItem(migrationKey,'1');
    }
  }catch(e){}
  function rolesList(){
    var l=null; try{ l=JSON.parse(localStorage.getItem(RKEY)||'null'); }catch(e){}
    if(!Array.isArray(l)||!l.length) l=DEFAULT_ROLES.map(function(x){ return {key:x.key,name:x.name,keep:x.keep,builtin:x.builtin}; });
    return l;
  }
  function saveRoles(l){ try{ localStorage.setItem(RKEY,JSON.stringify(l)); }catch(e){} }
  function roleObj(k){ var l=rolesList(); for(var i=0;i<l.length;i++){ if(l[i].key===k) return l[i]; } return null; }
  function roleNameOf(k){ var o=roleObj(k); return o ? o.name : (k||''); }
  window.aymRoles=function(){ return rolesList(); };
  window.aymRoleName=roleNameOf;
  function escHtml124(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  window.aymRoleOptions=function(sel){
    return rolesList().filter(function(r){ return r.keep || r.key===sel; }).map(function(r){
      return '<option value="'+escHtml124(r.key)+'"'+(r.key===sel?' selected':'')+'>'+escHtml124(r.name)+(r.keep?'':' (બંધ)')+'</option>';
    }).join('');
  };
  function permFor(r,k){
    var p=perms();
    if(p[r] && typeof p[r][k]!=='undefined') return !!p[r][k];
    return !!(DEFAULTS[r] && DEFAULTS[r][k]);
  }
  window.aymPerm=function(key){
    if(window.aymPartyReadOnlyCloud) return key==='print'||key==='loan.apply';
    var r=role(); if(!r) return false;
    if(r==='admin') return true;
    var o=roleObj(r);
    if(o && !o.keep) return false;
    return permFor(r,key);
  };
  window.aymCanViewAll=function(){ try{ return !!window.aymPerm('view.all'); }catch(e){ return false; } };
  function savePerms(o){ try{ localStorage.setItem(KEY,JSON.stringify(o)); }catch(e){} }

  /* view.all ન હોય તો ફક્ત પોતાની પાર્ટીનો હિસાબ દેખાય */
  function applyViewScope(){
    try{
      var L=null;
      try{ if(typeof LedgerFeatures!=='undefined') L=LedgerFeatures; }catch(e){}
      if(!L) L=window.LedgerFeatures;
      if(!L || !L.entries) return;
      if(window.__aymViewScope) return;
      try{
        var gf=L.entries.getFiltered;
        if(typeof gf==='function' && !gf.__aymScope){
          var wrapGF=function(){
            var out=gf.apply(this,arguments);
            try{
              if(!window.aymCanViewAll()){
                var pid=null;
                try{ if(typeof getCurrentPartyId==='function') pid=getCurrentPartyId(); }catch(e){}
                try{ if(!pid && window.currentSession) pid=currentSession.partyId||null; }catch(e){}
                out = pid ? out.filter(function(e){ return e.partyId===pid; }) : [];
              }
            }catch(e){}
            return out;
          };
          wrapGF.__aymScope=1;
          L.entries.getFiltered=wrapGF;
        }
      }catch(e){}
      try{
        var rt=L.entries.renderTable;
        if(typeof rt==='function' && !rt.__aymScope){
          var wrapRT=function(){
            try{
              if(window.aymCanViewAll()){
                if(typeof renderPartyGroupsTable==='function'){ renderPartyGroupsTable(); return; }
              }else if(typeof renderPartyCategoryReport==='function'){ renderPartyCategoryReport(); return; }
            }catch(e){}
            return rt.apply(this,arguments);
          };
          wrapRT.__aymScope=1;
          L.entries.renderTable=wrapRT;
        }
      }catch(e){}
      window.__aymViewScope=1;
    }catch(e){}
  }

  /* મુખ્ય કાર્યો પર પરવાનગી લાગુ કરો */
  function guard(fnName,key,msg){
    var orig=window[fnName];
    if(typeof orig!=='function' || orig.__aymGuarded) return;
    var wrapped=function(){
      if(!window.aymPerm(key)){ toast('🔒 '+msg); return false; }
      return orig.apply(this,arguments);
    };
    wrapped.__aymGuarded=1;
    window[fnName]=wrapped;
  }
  function applyGuards(){
    guard('openEntryForm','entry.add','એન્ટ્રી ઉમેરવાનો અધિકાર નથી');
    guard('editEntry','entry.edit','એન્ટ્રી સુધારવાનો અધિકાર નથી');
    guard('deleteEntry','entry.edit','એન્ટ્રી ડિલીટ કરવાનો અધિકાર નથી');
    guard('openSettings','settings','સેટિંગ ખોલવાનો અધિકાર નથી');
  }

  /* ================= 2) ઓડિટ લોગ ================= */
  var AKEY='fm_audit_log_v1';
  function auditRead(){ try{ return JSON.parse(localStorage.getItem(AKEY)||'[]'); }catch(e){ return []; } }
  function auditWrite(list){ try{ localStorage.setItem(AKEY,JSON.stringify(list.slice(-400))); }catch(e){} }
  window.aymAudit=function(action,what){
    var l=auditRead();
    l.push({t:Date.now(),who:who(),role:role(),action:action,what:String(what||'').slice(0,120)});
    auditWrite(l);
  };
  var snapPrev=null;
  function gv(name, fallback){
    try{ if(typeof window[name]!=='undefined') return window[name]; }catch(e){}
    try{ if(name==='entries') return entries; if(name==='parties') return parties;
         if(name==='loanForms') return loanForms; if(name==='users') return users; }catch(e){}
    return fallback;
  }
  function snapshot(){
    function m(arr){
      var o={};
      (arr||[]).forEach(function(x){
        if(!x || !x.id) return;
        try{ o[x.id]=JSON.parse(JSON.stringify(x)); }catch(e){ o[x.id]=Object.assign({},x); }
      });
      return o;
    }
    return {entries:m(gv('entries',[])),parties:m(gv('parties',[])),loanForms:m(gv('loanForms',[])),users:m(gv('users',[]))};
  }
  function pname(id){ try{ var p=getParty(id); return p?p.name:'—'; }catch(e){ return '—'; } }
  function diffAndLog(){
    var now=snapshot();
    if(!snapPrev || window.__nsInCloudPersist){ snapPrev=now; return; }
    var logs=[];
    function cmp(key,label,describe){
      var a=snapPrev[key]||{}, b=now[key]||{};
      Object.keys(b).forEach(function(id){
        if(!a[id]) logs.push([label+' ઉમેરી',describe(b[id])]);
        else if(JSON.stringify(a[id])!==JSON.stringify(b[id])) logs.push([label+' સુધારી',describe(b[id])]);
      });
      Object.keys(a).forEach(function(id){ if(!b[id]) logs.push([label+' ડિલીટ',describe(a[id])]); });
    }
    cmp('entries','એન્ટ્રી',function(e){ return pname(e.partyId)+' · ₹'+(e.amount||0)+' · '+(e.date||''); });
    cmp('parties','સભ્ય',function(p){ return p.name||'—'; });
    cmp('loanForms','લોન ફોર્મ',function(f){ return (f.comNo||'')+' · '+(f.borrowerName||'')+' · ₹'+(f.amount||0)+' · '+(f.status||''); });
    cmp('users','લોગિન',function(u){ return (u.name||u.username||'')+' ('+(u.role||'')+')'; });
    if(logs.length){
      var l=auditRead();
      logs.slice(0,40).forEach(function(x){ l.push({t:Date.now(),who:who(),role:role(),action:x[0],what:x[1]}); });
      auditWrite(l);
    }
    snapPrev=now;
  }
  function hookPersist(){
    var orig=window.persistAll;
    if(typeof orig!=='function' || orig.__aymAudit){ return; }
    var w=function(){ var r=orig.apply(this,arguments); try{ diffAndLog(); }catch(e){} return r; };
    w.__aymAudit=1; window.persistAll=w; snapPrev=snapshot();
  }

  function auditUI(){
    var pan=document.getElementById('settingsAudit');
    if(!pan) return;
    var list=auditRead().reverse();
    var rows=list.length?list.map(function(x){
      var d=new Date(x.t); var when=d.toLocaleDateString('en-GB')+' '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
      return '<li><div class="aym-audit-main"><span class="au-who">'+escHtml124(x.who)+'</span> <span class="au-audit-role">('+escHtml124(x.role||'')+')</span> — '+
        escHtml124(x.action)+' <b>'+escHtml124(x.what)+'</b></div><span class="au-when">'+escHtml124(when)+'</span></li>';
    }).join(''):'<li class="aym-audit-empty">હજી કોઈ નોંધ નથી.</li>';
    pan.innerHTML='<div class="settings-panel-scroll"><div class="aym-perm-wrap">'+
      '<p class="aym-perm-note">કોણે કયારે શું બદલ્યું તેની નોંધ (છેલ્લી 400 નોંધ).</p>'+
      '<ul class="aym-audit-list">'+rows+'</ul>'+
      '<div class="aym-audit-actions">'+
      '<button class="btn" type="button" id="aymAuditCsv">CSV ડાઉનલોડ</button>'+
      '<button class="btn" type="button" id="aymAuditClear">લોગ ખાલી કરો</button></div></div></div>';
    var csv=document.getElementById('aymAuditCsv');
    if(csv) csv.onclick=function(){
      var t='\uFEFFસમય,કોણ,ભૂમિકા,ક્રિયા,વિગત\n'+auditRead().map(function(x){
        return [new Date(x.t).toLocaleString('en-GB'),x.who,x.role,x.action,(x.what||'').replace(/,/g,' ')].join(',');
      }).join('\n');
      var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([t],{type:'text/csv'}));
      a.download='audit-log-'+new Date().toISOString().slice(0,10)+'.csv'; a.click();
      toast('📥 ઓડિટ લોગ ડાઉનલોડ થયો');
    };
    var cl=document.getElementById('aymAuditClear');
    if(cl) cl.onclick=function(){ if(confirm('ઓડિટ લોગ ખાલી કરવો?')){ auditWrite([]); auditUI(); toast('🧹 લોગ ખાલી કર્યો'); } };
  }

  /* ================= 3) પરવાનગી સ્ક્રીન ================= */
  function permUI(){
    var pan=document.getElementById('settingsPerms');
    if(!pan) return;
    var l=rolesList();
    var kept=l.filter(function(r){ return r.keep || r.key==='admin'; });
    var head='<tr><th>કામ</th>'+kept.map(function(r){ return '<th>'+r.name+'</th>'; }).join('')+'</tr>';
    var body=PERM_KEYS.map(function(k){
      return '<tr><td>'+k[1]+'</td>'+kept.map(function(r){
        var on=permFor(r.key,k[0]);
        var dis=(r.key==='admin')?' disabled':'';
        return '<td><input type="checkbox" data-role="'+r.key+'" data-key="'+k[0]+'"'+(on?' checked':'')+dis+'></td>';
      }).join('')+'</tr>';
    }).join('');
    var roleRows=l.map(function(r){
      var html='<div class="aym-role-row" data-k="'+r.key+'">'+
        '<input class="aym-role-name" type="text" maxlength="24" value="'+String(r.name).replace(/"/g,'&quot;')+'">';
      if(r.key==='admin'){
        html+='<span class="aym-role-tag">મુખ્ય</span>';
      }else{
        html+='<label class="aym-role-keep"><input type="checkbox" data-keep="'+r.key+'"'+(r.keep?' checked':'')+'> રાખો</label>';
        html+= r.builtin ? '<span class="aym-role-tag">મૂળ</span>' : '<button class="aym-role-del" type="button" data-del="'+r.key+'" title="ભૂમિકા કાઢી નાખો">✕</button>';
      }
      return html+'</div>';
    }).join('');
    pan.innerHTML='<div class="settings-panel-scroll"><div class="aym-perm-wrap">'+
      '<p class="aym-perm-note">ભૂમિકાનું નામ આંહીં બદલો (જેમ કે “ખજાનચી” → “કેશિયર”). “રાખો” ટિક કાઢો તો એ ભૂમિકા કોઈને આપી શકાશે નહીં.</p>'+
      '<div class="aym-role-list">'+roleRows+'</div>'+
      '<div><button class="btn" type="button" id="aymRoleAdd">+ નવી ભૂમિકા ઉમેરો</button></div>'+
      '<h4 class="aym-perm-h">અધિકાર મેટ્રિક્સ</h4>'+
      '<div class="aym-perm-scroll"><table class="aym-perm-table"><thead>'+head+'</thead><tbody>'+body+'</tbody></table></div>'+
      '<div class="aym-perm-actions">'+
      '<button class="btn btn-primary" type="button" id="aymPermSave">સેવ કરો</button>'+
      '<button class="btn" type="button" id="aymPermReset">ડિફોલ્ટ પર લાવો</button></div>'+
      '<p class="aym-perm-note">સેવ કર્યા પછી તરત લાગુ થાય — ઓડિટ લોગમાં પણ નોંધાય.</p>'+
      '</div></div>';
    var add=document.getElementById('aymRoleAdd');
    function collectNames(){
      var l2=rolesList();
      pan.querySelectorAll('.aym-role-row').forEach(function(row){
        var k=row.dataset.k, inp=row.querySelector('.aym-role-name'), keepEl=row.querySelector('input[data-keep]');
        l2.forEach(function(r){ if(r.key!==k) return;
          if(inp && inp.value.trim() && r.key!=='admin') r.name=inp.value.trim();
          if(keepEl) r.keep=keepEl.checked?1:0; });
      });
      saveRoles(l2); return l2;
    }
    if(add) add.onclick=function(){
      var l2=collectNames();
      l2.push({key:'r'+Date.now(),name:'નવી ભૂમિકા',keep:1,builtin:0});
      saveRoles(l2); permUI(); toast('➕ નવી ભૂમિકા ઉમેરી — નામ લખો');
    };
    pan.querySelectorAll('[data-del]').forEach(function(b){
      b.onclick=function(){
        var k=b.dataset.del, nm=roleNameOf(k);
        if(!confirm('“'+nm+'” ભૂમિકા કાઢી નાખવી?')) return;
        saveRoles(rolesList().filter(function(r){ return r.key!==k; }));
        var p=perms(); delete p[k]; savePerms(p);
        permUI(); window.aymAudit('ભૂમિકા કાઢી', nm);
        toast('🗑 “'+nm+'” કાઢી');
      };
    });
    var sv=document.getElementById('aymPermSave');
    if(sv) sv.onclick=function(){
      var l2=rolesList();
      pan.querySelectorAll('.aym-role-row').forEach(function(row){
        var k=row.dataset.k;
        var inp=row.querySelector('.aym-role-name');
        var keepEl=row.querySelector('input[data-keep]');
        l2.forEach(function(r){
          if(r.key!==k) return;
          if(inp && inp.value.trim() && r.key!=='admin') r.name=inp.value.trim();
          if(keepEl) r.keep=keepEl.checked?1:0;
        });
      });
      saveRoles(l2);
      var o=perms();
      pan.querySelectorAll('input[type=checkbox][data-key]').forEach(function(cb){
        var r=cb.dataset.role,k=cb.dataset.key;
        if(!o[r]) o[r]={};
        o[r][k]=cb.checked?1:0;
      });
      savePerms(o);
      window.aymAudit('પરવાનગી બદલી', l2.filter(function(r){ return r.keep; }).map(function(r){ return r.name; }).join(', '));
      permUI(); toast('✅ સેવ થયું');
    };
    var rs=document.getElementById('aymPermReset');
    if(rs) rs.onclick=function(){
      if(!confirm('બધું ડિફોલ્ટ પર લાવવું?')) return;
      try{ localStorage.removeItem(KEY); localStorage.removeItem(RKEY); }catch(e){}
      permUI(); toast('🔄 ડિફોલ્ટ પર');
    };
  }

  /* ================= 4) સેટિંગમાં નવા વિભાગ ================= */
  var SET_STRUCT=[
    {name:'સામાન્ય', items:[
      {k:'logo', t:'મંડળની ઓળખ', i:'fa-building', s:'નામ, લોગો, સહી'},
      {k:'profile', t:'મારી પ્રોફાઇલ', i:'fa-user', s:'નામ, મોબાઇલ, સરનામું'},
      {k:'appearance', t:'દેખાવ અને ભાષા', i:'fa-palette', s:'ફોન્ટ, ભાષા, થીમ'}
    ]},
    {name:'હિસાબ', items:[
      {k:'parties', t:'સભ્ય સૂચિ', i:'fa-users', s:'સભ્ય ઉમેરો, સુધારો'},
      {k:'accounts', t:'હિસાબનાં ખાતાં', i:'fa-layer-group', s:'પ્રકાર, વિભાગ, કેટેગરી — એક જ યાદી'},
      {k:'loan', t:'લોન શરતો અને હપ્તા', i:'fa-file-invoice-dollar', s:'સ્લેબ, શરત'}
    ]},
    {name:'લોકો અને અધિકાર', items:[
      {k:'users', t:'વપરાશકર્તા અને લોગિન', i:'fa-key', s:'લોગિન બનાવો'},
      {k:'perms', t:'ભૂમિકા પરવાનગી', i:'fa-user-shield', s:'કોણ શું કરે'},
      {k:'audit', t:'ઓડિટ લોગ', i:'fa-clipboard-list', s:'કોણે શું બદલ્યું'}
    ]},
    {name:'પ્રિન્ટ અને રિપોર્ટ', items:[
      {k:'reports', t:'રિપોર્ટ કોલમ', i:'fa-table-columns', s:'કઈ કોલમ દેખાય'},
      {k:'print', t:'પ્રિન્ટ અને લેટરહેડ', i:'fa-print', s:'સહી, પાના નંબર'}
    ]},
    {name:'સિસ્ટમ', items:[
      {k:'data', t:'બેકઅપ અને પુનઃસ્થાપન', i:'fa-database', s:'ફાઇલ, Excel'},
      {k:'cloud', t:'ક્લાઉડ સિંક', i:'fa-cloud-upload-alt', s:'JSONBin'},
      {k:'update', t:'એપ અપડેટ', i:'fa-rotate', s:'વર્ઝન'}
    ]}
  ];
  function canSeeItem(it){
    var r=role();
    if(!r) return true;                       /* લોગિન પહેલાં બધું દેખાય */
    if(r==='admin') return true;
    if(it.k==='perms' || it.k==='audit') return false;
    return true;
  }
  function buildSettingsNav(){
    var nav=document.getElementById('settingsNav'); if(!nav) return;
    var sig='125:'+(role()||'guest');
    if(nav.dataset.aymV===sig) return;
    var verBox=nav.querySelector('.aym-ver-nav');
    var html='';
    SET_STRUCT.forEach(function(g,gi){
      var items=g.items.filter(canSeeItem);
      if(!items.length) return;
      html+='<details class="settings-group" data-group="aymg'+gi+'" open><summary>'+g.name+'</summary>';
      items.forEach(function(it){
        html+=`<button data-search="${it.t} ${it.s} ${it.k}" id="tab${it.k.charAt(0).toUpperCase()+it.k.slice(1)}" data-aym-click="34306362" data-aym-args="${encodeURIComponent(JSON.stringify([it.k]))}"><i class="fas ${it.i}"></i> ${it.t}</button>`;
      });
      html+='</details>';
    });
    html+='<p id="settingsNoResults" hidden>કોઈ વિકલ્પ મળ્યો નથી.</p>';
    nav.innerHTML=html;
    if(verBox) nav.appendChild(verBox);
    nav.dataset.aymV=sig;
    try { if (typeof window.aymRetranslate === 'function') setTimeout(window.aymRetranslate, 0); } catch (e) {}
    try{
      if(typeof settingsTab!=='undefined' && settingsTab){
        var ab=document.getElementById('tab'+settingsTab.charAt(0).toUpperCase()+settingsTab.slice(1));
        if(ab && document.getElementById('wsSettingsHome') && document.getElementById('wsSettingsHome').hidden){ ab.classList.add('active'); ab.setAttribute('aria-current','page'); }
      }
    }catch(e){}
    try{ if(typeof LedgerFeatures.settings.filterSettingsNavigation==='function' && document.getElementById('settingsSearch')){
      LedgerFeatures.settings.filterSettingsNavigation(document.getElementById('settingsSearch').value||'');
    } }catch(e){}
  }
  function addSettingsPanels(){
    var host=document.querySelector('#settingsModal .settings-content') ||
             (document.getElementById('settingsAppearance') && document.getElementById('settingsAppearance').parentNode);
    if(host && !document.getElementById('settingsAudit')){
      function mk(id){ var d=document.createElement('div'); d.id=id; d.className='settings-panel-section'; host.appendChild(d); }
      mk('settingsAudit'); mk('settingsPerms');
    }
    buildSettingsNav();
  }

  /* switchSettingsTab — નવા વિભાગ સપોર્ટ */
  function hookSwitch(){
    var orig=window.switchSettingsTab;
    if(typeof orig!=='function' || orig.__aymExt) return;
    var w=function(t){
      if(t==='categories'||t==='modules') t='accounts'; /* unified accounts screen */
      var r=orig.apply(this,[t].concat(Array.prototype.slice.call(arguments,1)));
      try{
        {
          /* એક જ પેનલ ખુલે — બાકીની બધી છુપાવો */
          var target='settings'+t.charAt(0).toUpperCase()+t.slice(1);
          document.querySelectorAll('.settings-panel-section').forEach(function(el){
            var on = (el.id===target);
            el.classList.toggle('active', on);
          });
          if(t==='users'){ try{ var sel=document.getElementById('newUserRole'); if(sel && window.aymRoleOptions){ sel.innerHTML=aymRoleOptions(sel.value); sel.dataset.aymSync=''; } }catch(e){} }
          if(t==='audit'){ auditUI(); }
          if(t==='perms'){ permUI(); }
          ['tabAudit','tabPerms','tabParties','tabAccounts','tabCategories','tabModules','tabLoan','tabProfile','tabUsers','tabAppearance','tabLogo','tabReports','tabData','tabCloud','tabUpdate','tabPrint'].forEach(function(id){
            var b=document.getElementById(id); if(!b) return;
            b.classList.toggle('active', b.id === ('tab'+t.charAt(0).toUpperCase()+t.slice(1)));
          });
        }
      }catch(e){}
      return r;
    };
    w.__aymExt=1; window.switchSettingsTab=w;
  }

  /* ================= 5) સભ્ય કાર્ડ બેચ પ્રિન્ટ ================= */
  window.printMemberCards=function(){
    var list=(gv('parties',[])||[]).slice();
    if(!list.length){ toast('⚠️ પહેલાં સભ્ય ઉમેરો'); return false; }
    var org=(document.getElementById('logoTitle') && document.getElementById('logoTitle').textContent || 'Ansar Yuva Mandal - Modasa').trim();
    var wrap=document.createElement('div'); wrap.className='lp-cards';
    list.forEach(function(p){
      var d=document.createElement('div'); d.className='lp-card';
      d.innerHTML='<div class="lpc-org">'+org+'</div>'+
        '<div class="lpc-name">'+(p.name||'—')+'</div>'+
        '<div class="lpc-row">'+(p.fatherName?('વાલી: '+p.fatherName+'<br>'):'')+
        (p.mobile?('મોબાઇલ: '+p.mobile+'<br>'):'')+
        (p.occupation?('વ્યવસાય: '+p.occupation):'')+'</div>'+
        '<div class="lpc-foot"><span>સભ્ય ઓળખ કાર્ડ</span><span>મોડાસા</span></div>';
      wrap.appendChild(d);
    });
    var cfg={title:'સભ્ય ઓળખ કાર્ડ', subtitle:'કુલ '+list.length+' કાર્ડ', sources:[wrap], officialForm:true};
    var C=window.LedgerPrintCore;
    if(C && C.runPrint) return C.runPrint(cfg);
    toast('⚠️ પ્રિન્ટ ઉપલબ્ધ નથી'); return false;
  };
  function addCardsButton(){
    var pan=document.getElementById('settingsParties');
    if(!pan || document.getElementById('aymCardsBtn')) return;
    var b=document.createElement('button');
    b.id='aymCardsBtn'; b.type='button'; b.className='btn btn-primary aym-cards-print-button';
    b.innerHTML='<i class="fas fa-id-card"></i> બધા સભ્ય કાર્ડ પ્રિન્ટ';
    b.onclick=function(){ window.printMemberCards(); };
    var scroll=pan.querySelector('.settings-panel-scroll')||pan;
    scroll.appendChild(b);
  }

  /* Native browser pagination keeps variable-height rows together and repeats the
     table header. The page number preference is applied to the @page margin box. */
  window.aymPaginate=function(root){ return root; };
  function hookPrintPagination(){
    var C=window.LedgerPrintCore;
    if(!C || C.__aymPag) return;
    C.__aymPag=1;
  }
  /* ================= 7) સેટિંગમાં પાના નંબરનો વિકલ્પ ================= */
  function addPageNoToggle(){
    var card=document.getElementById('printSettingsCard');
    if(!card || document.getElementById('pcsPageNo')) return;
    var lab=document.createElement('label');
    lab.className='display-motion-label';
    lab.innerHTML='<input type="checkbox" id="pcsPageNo"'+(pageNoOn()?' checked':'')+'> દરેક પાના પર “પાનું X / Y”';
    lab.querySelector('input').addEventListener('change',function(){
      try{ localStorage.setItem('fm_print_pageno', this.checked?'1':'0'); }catch(e){}
    });
    var wordsInp=document.getElementById('pcsWords');
    var wordsLab=wordsInp ? wordsInp.closest('label') : null;
    if(wordsLab && wordsLab.parentNode===card) card.insertBefore(lab, wordsLab.nextSibling);
    else {
      var act=card.querySelector('.modal-actions');
      if(act) card.insertBefore(lab, act);
      else card.appendChild(lab);
    }
  }

  /* ================= 8) ક્લાઉડ ડેટા સાઇઝ બેજ ================= */
  function addCloudSize(){
    var pan=document.getElementById('settingsCloud');
    if(!pan || document.getElementById('aymCloudSize')) return;
    var box=document.createElement('div');
    box.id='aymCloudSize';
    box.className='aym-cloud-size';
    box.innerHTML='ડેટાનું કદ: <b id="aymCloudSizeVal">ગણતરી…</b> · સિંક દર 20 સેકન્ડે · ફોટો 320px (JPEG)';
    var scroll=pan.querySelector('.settings-panel-scroll')||pan;
    scroll.insertBefore(box, scroll.firstChild);
    setTimeout(function(){
      try{
        var p=(typeof getCloudDataPayload==='function')?getCloudDataPayload():null;
        var kb=p?(JSON.stringify(p).length/1024):0;
        var el=document.getElementById('aymCloudSizeVal');
        if(el) el.textContent=kb.toFixed(1)+' KB'+(kb>90?' ⚠️ (JSONBin મર્યાદા 100 KB)':' ✔');
      }catch(e){}
    },300);
  }

  function boot(){
    try{ hookPersist(); }catch(e){}
    try{ applyViewScope(); }catch(e){}
    try{ applyGuards(); }catch(e){}
    try{ hookSwitch(); }catch(e){}
    try{ addSettingsPanels(); }catch(e){}
    try{ buildSettingsNav(); }catch(e){}
    try{ syncRoleSelect(); }catch(e){}
    try{ hookPrintPagination(); }catch(e){}
    try{ addCardsButton(); }catch(e){}
    try{ addPageNoToggle(); }catch(e){}
    try{ addCloudSize(); }catch(e){}
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot);
  else boot();
  document.addEventListener('DOMContentLoaded',function(){ setTimeout(boot,1000); setTimeout(boot,2500); });
  setInterval(function(){ try{ applyViewScope(); applyGuards(); hookPrintPagination(); addCardsButton(); addPageNoToggle(); syncRoleSelect(); }catch(e){} }, 4000);
})();
