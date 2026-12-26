
(function(){
  'use strict';
  var printBusy = false;
  var cleanupTimer = 0;
  function toast(message){ if (typeof window.showToast === 'function') window.showToast(message); }
  function textOf(node){ return node ? String(node.textContent || '').replace(/\s+/g,' ').trim() : ''; }
  function isReportGeneratorPrompt(node){
    var t=textOf(node).toLowerCase();
    return (t.indexOf('reports generator')!==-1 && (t.indexOf('sidebar')!==-1 || t.indexOf('generate')!==-1 || t.indexOf('filter')!==-1)) ||
      t.indexOf('report will appear here')!==-1 || t.indexOf('રિપોર્ટ અહીં દેખાશે')!==-1 ||
      (t.indexOf('ઉપરના')!==-1 && t.indexOf('generate')!==-1 && t.indexOf('રિપોર્ટ')!==-1) ||
      (t.indexOf('रिपोर्ट जनरेटर')!==-1 && (t.indexOf('दिख')!==-1 || t.indexOf('जनरेट')!==-1 || t.indexOf('ऊपर')!==-1)) ||
      (t.indexOf('रिपोर्ट यहाँ')!==-1 && t.indexOf('दिख')!==-1);
  }
  function selectedText(id){ var el=document.getElementById(id); return el && el.selectedIndex >= 0 ? textOf(el.options[el.selectedIndex]) : ''; }
  function printDate(value){ return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.slice(8,10)+'/'+value.slice(5,7)+'/'+value.slice(0,4) : (value || '…'); }
  function dateRangeText(){
    var control=document.getElementById('datePresetSelect');
    var preset=selectedText('datePresetSelect');
    if (control && control.value === 'custom') {
      var a=document.getElementById('startDate'), b=document.getElementById('endDate');
      return printDate(a && a.value) + ' – ' + printDate(b && b.value);
    }
    return preset;
  }
  function reportRangeText(){
    var control=document.getElementById('reportDatePreset');
    if(control && control.value==='custom'){
      var a=document.getElementById('reportStartDate'), b=document.getElementById('reportEndDate');
      return printDate(a && a.value) + ' – ' + printDate(b && b.value);
    }
    return selectedText('reportDatePreset');
  }
  function syncAndReplaceControls(source, clone){
    var sourceControls=source.querySelectorAll('input,textarea,select');
    var cloneControls=clone.querySelectorAll('input,textarea,select');
    for(var i=0;i<cloneControls.length;i++){
      var old=cloneControls[i], live=sourceControls[i], type=(old.type || '').toLowerCase();
      if(type==='hidden' || type==='file' || type==='button' || type==='submit' || type==='reset') { old.remove(); continue; }
      var replacement=document.createElement('span');
      if(type==='checkbox' || type==='radio'){
        replacement.className='print-check-value';
        replacement.textContent=live && live.checked ? '☑' : '☐';
        replacement.setAttribute('aria-label',live && live.checked ? 'checked' : 'not checked');
      } else {
        replacement.className='print-field-value';
        var value='';
        if(old.tagName==='SELECT') value=live && live.selectedIndex >= 0 ? textOf(live.options[live.selectedIndex]) : '';
        else if(old.tagName==='TEXTAREA') value=live ? live.value : old.value;
        else value=live ? live.value : old.value;
        if(type==='date' && value && /^\d{4}-\d{2}-\d{2}$/.test(value)) value=value.slice(8,10)+'/'+value.slice(5,7)+'/'+value.slice(0,4);
        replacement.textContent=value || '\u00a0';
      }
      if(old.style && old.style.width) replacement.style.width=old.style.width;
      if(old.style && old.style.gridColumn) replacement.style.gridColumn=old.style.gridColumn;
      old.replaceWith(replacement);
    }
  }
  function removeActionColumns(root){
    var tables=Array.prototype.slice.call(root.querySelectorAll('table'));
    if(root.matches && root.matches('table')) tables.unshift(root);
    tables.forEach(function(table){
      var rows=Array.prototype.slice.call(table.querySelectorAll('thead tr'));
      var lastHeader=rows.length ? rows[rows.length-1].lastElementChild : null;
      var label=textOf(lastHeader);
      if(!lastHeader || !/(action|ક્રિયા|કામ)/i.test(label)) return;
      table.querySelectorAll('tr').forEach(function(row){
        var cell=row.lastElementChild;
        if(!cell) return;
        if(cell.colSpan && cell.colSpan>1) cell.colSpan=cell.colSpan-1;
        else cell.remove();
      });
    });
  }
  /* ---------- Gujarati print labels (paper must never show English headers) ---------- */
  var PRINT_LABELS={
    'party':'પાર્ટી','parties':'પાર્ટી','party name':'પાર્ટીનું નામ','entries':'એન્ટ્રી',
    'income':'આવક','expense':'ખર્ચ','net':'બાકી','balance':'બાકી','total':'કુલ',
    'date':'તારીખ','category':'કેટેગરી','cat':'કેટેગરી','amount':'રકમ','type':'પ્રકાર',
    'voucher':'વાઉચર','voucher no':'વાઉચર નં.','voucher no.':'વાઉચર નં.','remarks':'નોંધ',
    'mode':'ચુકવણી','payment':'ચુકવણી','payment mode':'ચુકવણી','account':'ખાતું',
    'name':'નામ','mobile':'મોબાઇલ','details':'વિગત','action':'ક્રિયા','actions':'ક્રિયા',
    'no':'ક્રમ','no.':'ક્રમ','sr':'ક્રમ','sr.':'ક્રમ','s.no':'ક્રમ','count':'સંખ્યા',
    'paid':'ચૂકવેલ','due':'બાકી','status':'સ્થિતિ','given':'અપાયેલ','received':'જમા',
    'cash':'રોકડ','bank':'બેંક','id':'ક્રમ','doc':'દસ્તાવેજ','document':'દસ્તાવેજ',
    'new entry':'નવી એન્ટ્રી','income total':'કુલ આવક','expense total':'કુલ ખર્ચ',
    'grand total':'એકંદર કુલ','opening balance':'શરૂઆતની બાકી','closing balance':'અંતિમ બાકી',
    'particulars':'વિગત','description':'વિગત','note':'નોંધ','notes':'નોંધ','address':'સરનામું',
    'doc number':'વાઉચર નં.','doc. number':'વાઉચર નં.','document number':'વાઉચર નં.',
    'category type':'કેટેગરી અને પ્રકાર','category & type':'કેટેગરી અને પ્રકાર',
    'category & type multiple lines split entries':'કેટેગરી અને પ્રકાર (એક લાઇન = એક એન્ટ્રી)',
    'category type multiple lines split entries':'કેટેગરી અને પ્રકાર (એક લાઇન = એક એન્ટ્રી)',
    'date dmy':'તારીખ','total amount':'કુલ રકમ','enter amount':'રકમ લખો','select party':'પાર્ટી પસંદ કરો',
    'select or type party':'પાર્ટી પસંદ કરો કે લખો',
    'add new entry':'નવી એન્ટ્રી','edit entry':'એન્ટ્રીમાં સુધારો','update entry':'એન્ટ્રીમાં સુધારો',
    'add entry':'એન્ટ્રી ઉમેરો','entry details':'એન્ટ્રીની વિગત','add new record':'નવો રેકોર્ડ',
    'payment note':'ચુકવણી અને નોંધ','search':'શોધો'
  };
  var PRINT_MONTHS={'jan':'જાન્યુ','january':'જાન્યુ','feb':'ફેબ્રુ','february':'ફેબ્રુ','mar':'માર્ચ','march':'માર્ચ',
    'apr':'એપ્રિલ','april':'એપ્રિલ','may':'મે','jun':'જૂન','june':'જૂન','jul':'જુલાઈ','july':'જુલાઈ',
    'aug':'ઓગસ્ટ','august':'ઓગસ્ટ','sep':'સપ્ટે','sept':'સપ્ટે','september':'સપ્ટે','oct':'ઓક્ટો',
    'october':'ઓક્ટો','nov':'નવે','november':'નવે','dec':'ડિસે','december':'ડિસે'};
  /* English month names inside dates read badly on a Gujarati ledger */
  function gujaratiMonths(root){
    var walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,null);
    var nodes=[],node;
    while((node=walker.nextNode())){ if(/[A-Za-z]{3}/.test(node.nodeValue)) nodes.push(node); }
    nodes.forEach(function(n){
      var text=n.nodeValue;
      var next=text.replace(/\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\b/gi,function(m){
        return PRINT_MONTHS[m.toLowerCase()]||m;
      });
      if(next!==text) n.nodeValue=next;
    });
  }
  var PRINT_FILTER_LABELS={
    'All Dates':'બધી તારીખો','All':'બધી કેટેગરી','All Parties':'બધા સભ્યો',
    'All Categories':'બધી કેટેગરી','Today':'આજે','This Month':'આ મહિનો',
    'Last Month':'ગયો મહિનો','This Year':'આ વર્ષ','Custom':'પસંદ કરેલી તારીખો',
    'None (List All)':'બધા','None':'કોઈ નહીં','Party':'પાર્ટી','Category':'કેટેગરી',
    'Month':'મહિનો','Type':'પ્રકાર','Mode':'ચુકવણી','Payment Mode':'ચુકવણી','—':'—'
  };
  function guFilter(value,fallback){
    var text=String(value||'').replace(/\s+/g,' ').trim();
    if(!text) return fallback||'';
    return PRINT_FILTER_LABELS[text] || text;
  }
  /* rewrites English table headers (and removes sort arrows / expand chevrons) */
  function localizePrintTable(root){
    var tables=Array.prototype.slice.call(root.querySelectorAll('table'));
    if(root.matches && root.matches('table')) tables.unshift(root);
    tables.forEach(function(table){
      var headRows=Array.prototype.slice.call(table.querySelectorAll('thead tr'));
      headRows.forEach(function(row){
        Array.prototype.slice.call(row.cells).forEach(function(cell){
          var label=textOf(cell).replace(/[▲▼▽△▴▾▿↑↓⇕⇳]/g,'').trim().toLowerCase();
          var gu=PRINT_LABELS[label];
          if(gu){ cell.textContent=gu; }
          else{
            Array.prototype.slice.call(cell.querySelectorAll('i,svg,.sort-indicator,.sort-icon')).forEach(function(ic){ic.remove();});
          }
        });
      });
    });
    root.querySelectorAll('td i.fa-chevron-right,td i.fa-chevron-down,td i.fa-angle-right,td i.fa-caret-right,.row-chevron,.ns-row-chevron,.expand-icon,.table-scroll-hint,.ns-table-scroll').forEach(function(el){el.remove();});
  }
  function isAmountText(text){
    var t=String(text||'').replace(/[₹,\s]/g,'');
    return /^-?\d+(\.\d+)?$/.test(t);
  }
  function polishPrintClone(clone){
    /* "Total:" chip label (English) -> Gujarati */
    Array.prototype.slice.call(clone.querySelectorAll('*')).forEach(function(el){
      if(el.children.length) return;
      var t=String(el.textContent||'');
      if(/^\s*Total\s*:/i.test(t)) el.textContent=t.replace(/^\s*Total\s*:/i,'કુલ:');
    });
    /* INC / EXP badges on printed rows */
    Array.prototype.slice.call(clone.querySelectorAll('.ve-type-badge,.badge,.type-badge')).forEach(function(el){
      var t=textOf(el).toUpperCase();
      if(t==='INC'||t==='INCOME') el.textContent='આવક';
      else if(t==='EXP'||t==='EXPENSE') el.textContent='ખર્ચ';
    });
    try{ gujaratiMonths(clone); }catch(e){}
    /* section headings (they carry emoji + English words) -> plain Gujarati */
    var headingSel='h1,h2,h3,h4,h5,th,.card-title,.report-section-title,.loan-form-sec-title,.section-title,.page-title,.card-header strong,.panel-title';
    Array.prototype.slice.call(clone.querySelectorAll(headingSel)).forEach(function(el){
      if(el.querySelector('table,div,p')) return;
      var raw=String(el.textContent||'').replace(/[\u2190-\u21FF\u2300-\u27BF\uD800-\uDBFF\uDC00-\uDFFF\uFE0F\u2B00-\u2BFF]/g,' ');
      var label=raw.replace(/[^A-Za-z\s]/g,' ').replace(/\s+/g,' ').trim().toLowerCase();
      if(!label) return;
      var gu=PRINT_LABELS[label];
      if(gu) el.textContent=gu;
      else if(/^(income|expense|total)$/.test(label)) el.textContent=PRINT_LABELS[label];
    });
    /* decorative dashed / dotted separators are screen-only */
    Array.prototype.slice.call(clone.querySelectorAll('*')).forEach(function(el){
      var cs=window.getComputedStyle(el);
      if((cs.borderBottomStyle==='dashed'||cs.borderBottomStyle==='dotted') && textOf(el)==='') el.classList.add('print-no-bottom-border');
      if(cs.backgroundImage && /repeating-linear-gradient/.test(cs.backgroundImage)) el.classList.add('print-no-repeating-background');
    });
    /* numbers read better flushed right on paper */
    var tables=Array.prototype.slice.call(clone.querySelectorAll('table'));
    if(clone.matches && clone.matches('table')) tables.unshift(clone);
    tables.forEach(function(table){
      var bodyRows=Array.prototype.slice.call(table.querySelectorAll('tbody tr'));
      if(!bodyRows.length) return;
      var width=bodyRows[0].cells.length;
      for(var c=0;c<width;c++){
        var numeric=true, seen=0;
        bodyRows.forEach(function(row){
          var cell=row.cells[c];
          if(!cell){numeric=false;return;}
          var text=textOf(cell);
          if(!text) return;
          seen++;
          if(!isAmountText(text)) numeric=false;
        });
        if(seen && numeric){
          table.querySelectorAll('tr').forEach(function(row){
            var cell=row.cells[c];
            if(cell) cell.classList.add('print-numeric-cell');
          });
        }
      }
    });
  }
  /* short English labels inside forms ("DATE", "PARTY", "Amount" …) */
  function exactLabelPass(clone){
    var els=Array.prototype.slice.call(clone.querySelectorAll('label,span,div,strong,b,small,p,legend'));
    els.forEach(function(el){
      if(el.closest('table')) return;
      if(el.children.length){
        /* only icon / wrapper children may be flattened away */
        var simple=Array.prototype.every.call(el.children,function(k){return /^(I|SVG|SPAN|B|SMALL|EM)$/.test(k.tagName);});
        if(!simple) return;
      }
      var raw=String(el.textContent||'').trim();
      if(!raw || raw.length>64) return;
      var label=raw.replace(/[^A-Za-z&.\s]/g,' ').replace(/\s+/g,' ').trim().toLowerCase();
      if(!label || label.length<2) return;
      var gu=PRINT_LABELS[label];
      if(!gu && /^category\s*(&|and)?\s*type\b/.test(label)) gu=PRINT_LABELS['category & type'];
      if(!gu && /^payment\b/.test(label) && label.length<26) gu=PRINT_LABELS['payment mode'];
      if(gu) el.textContent=gu;
    });
  }
  function printReady(clone){
    try{ localizePrintTable(clone); }catch(e){}
    try{ polishPrintClone(clone); }catch(e){}
    try{ exactLabelPass(clone); }catch(e){}
    return clone;
  }
  function cloneForPrint(source){
    var clone=source.cloneNode(true);
    syncAndReplaceControls(source,clone);
    if(clone.matches && clone.matches('p,.no-data-msg') && isReportGeneratorPrompt(clone)) clone.textContent='';
    clone.querySelectorAll('p,.no-data-msg').forEach(function(el){ if(isReportGeneratorPrompt(el)) el.remove(); });
    clone.querySelectorAll('.summary-placeholder').forEach(function(el){el.remove();});
    clone.querySelectorAll('button,.view-entry-actions,.desktop-hint,.no-print,script,style').forEach(function(el){el.remove();});
    clone.querySelectorAll('[onclick],[onchange],[oninput],[onkeydown],[onkeyup],[ontouchstart]').forEach(function(el){
      Array.prototype.slice.call(el.attributes).forEach(function(attr){if(/^on/i.test(attr.name)) el.removeAttribute(attr.name);});
    });
    clone.querySelectorAll('input,select,textarea').forEach(function(el){el.remove();});
    clone.querySelectorAll('#lfTermsBody,#gcTermsBody').forEach(function(el){el.classList.remove('is-hidden');});
    clone.querySelectorAll('#gcTermsPreview,.loan-terms-toggle button,#gcTermsToggleBtn').forEach(function(el){el.remove();});
    removeActionColumns(clone);
    return printReady(clone);
  }
  /* put the organisation logo (or the emblem) inside official forms */
  function stampLogoOnForm(clone,logo){
    if(!clone)return;
    var boxes=clone.querySelectorAll('.loan-form-logo,#loanFormLogoBox,#gcFormLogoBox,.ledger-form-logo-box');
    if(!boxes.length)return;
    for(var i=0;i<boxes.length;i++){
      var box=boxes[i];
      box.innerHTML='';
      if(logo){ box.appendChild(logoImageElement(logo,'ledger-print-logo')); }
      else { box.innerHTML=PRINT_EMBLEM_SVG; }
    }
  }
  function prepareLoanFormPrint(clone){
    if(!clone) return;
    var paper=(clone.matches && clone.matches('.loan-form-paper')) ? clone : clone.querySelector('.loan-form-paper');
    if(!paper) return;
    paper.classList.add('lp-loan-form-print');
    paper.classList.add('lp-loan-continuous-flow');
    var terms=paper.querySelector('.loan-terms-body');
    if(terms) terms.classList.add('show');
  }
  function makeElement(tag,className,text){var el=document.createElement(tag);if(className)el.className=className;if(text!=null)el.textContent=text;return el;}

  /* ---------- Letterhead / logo helpers (A4 print) ---------- */
  var PRINT_EMBLEM_SVG='<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Emblem">'
    +'<circle cx="50" cy="50" r="47" fill="#ffffff" stroke="#173a3a" stroke-width="2.6"/>'
    +'<circle cx="50" cy="50" r="40" fill="#0B1A2E" stroke="#C9A84C" stroke-width="2"/>'
    +'<path d="M50 20.5l3.6 8.1 8.8.7-6.7 5.8 2 8.7-7.7-4.5-7.7 4.5 2-8.7-6.7-5.8 8.8-.7z" fill="#C9A84C"/>'
    +'<path d="M50 64c-5.4-4-11.2-5.4-17-5.9v-13c5.8.5 11.6 1.9 17 5.9 5.4-4 11.2-5.4 17-5.9v13c-5.8.5-11.6 1.9-17 5.9z" fill="#ffffff"/>'
    +'<path d="M50 64v-13" stroke="#0B1A2E" stroke-width="1.6"/>'
    +'<path d="M33 55.5h11M56 55.5h11" stroke="#0B1A2E" stroke-width="1.1" stroke-linecap="round"/>'
    +'<path d="M20 72h60" stroke="#C9A84C" stroke-width="2.4" stroke-linecap="round"/>'
    +'</svg>';
  /* true when a usable logo image is available anywhere in the app */
  function resolvePrintLogo(){
    var candidates=[];
    try{ if(typeof logoSettings!=='undefined'&&logoSettings&&logoSettings.image)candidates.push(logoSettings.image); }catch(e){}
    try{
      ['#logoIcon img','#settingsLogoPreview img','#loginLogoPreview img','#loanFormLogoBox img','#gcFormLogoBox img'].forEach(function(sel){
        var img=document.querySelector(sel); if(img&&img.getAttribute('src'))candidates.push(img.getAttribute('src'));
      });
    }catch(e){}
    for(var i=0;i<candidates.length;i++){
      var src=String(candidates[i]||'');
      if(/^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,/i.test(src))return src;
      if(/^data:image\/svg\+xml,|<svg/i.test(src))return src;
      if(/^(https?:|blob:)/i.test(src))return src;
    }
    if(window.BUILTIN_LOGO) return window.BUILTIN_LOGO;
    return '';
  }
  function logoImageElement(src,className){
    var img=document.createElement('img');
    img.src=src;img.alt='Logo';img.className=className||'ledger-print-logo';
    return img;
  }
  function fillLogoBox(box,src,brand){
    if(!box)return;
    box.innerHTML='';
    if(src){ box.appendChild(logoImageElement(src,'ledger-print-logo')); return; }
    box.innerHTML=PRINT_EMBLEM_SVG;
  }
  function buildMasthead(config,brand,logo){
    var mast=makeElement('header','ledger-print-masthead');
    var logoBox=makeElement('div','ledger-print-logo-box');
    fillLogoBox(logoBox,logo,brand);
    mast.appendChild(logoBox);
    var left=makeElement('div','ledger-print-mast-text');
    left.appendChild(makeElement('div','ledger-print-org',brand));
    if(config.subtitle)left.appendChild(makeElement('div','ledger-print-subtitle',config.subtitle));
    mast.appendChild(left);
    var stamp=makeElement('div','ledger-print-stamp');
    var pad=function(n){return n<10?'0'+n:''+n;};
    var d=new Date();
    stamp.textContent='';
    stamp.appendChild(document.createTextNode('તારીખ: '+pad(d.getDate())+'/'+pad(d.getMonth()+1)+'/'+d.getFullYear()));
    stamp.appendChild(document.createElement('br'));
    stamp.appendChild(document.createTextNode('પ્રિન્ટ: '+pad(d.getHours())+':'+pad(d.getMinutes())));
    mast.appendChild(stamp);
    return mast;
  }
  function buildFooter(brand,logo){
    var foot=makeElement('footer','ledger-print-footer');
    var left=makeElement('div','lpf-left');
    if(logo){ left.appendChild(logoImageElement(logo,'lpf-logo')); }
    else { var sp=document.createElement('span');sp.className='lpf-emblem';sp.innerHTML=PRINT_EMBLEM_SVG;left.appendChild(sp); }
    left.appendChild(makeElement('span','',brand));
    foot.appendChild(left);
    foot.appendChild(makeElement('span','lp-foot-note','Ansar Yuva Mandal · સિસ્ટમ દ્વારા બનાવેલું'));
    return foot;
  }
  function printSources(kind){
    var title='', subtitle='', sources=[], officialForm=false, suppressTitle=false, ledgerEntries=null;
    if(kind==='summary'){
      var partyDash=document.querySelector('#viewPartyDashboard.active');
      title='હિસાબનો સારાંશ';
      if(partyDash){
        var dashPartyId=typeof getCurrentPartyId==='function'?getCurrentPartyId():'';
        ledgerEntries=entries.filter(function(e){return e.partyId===dashPartyId && (!activeFilters.accountType || activeFilters.accountType==='all' || (e.accountType||'cash')===activeFilters.accountType);});
      } else ledgerEntries=typeof getFiltered==='function'?getFiltered():[];
      if(partyDash) sources=[partyDash.querySelector('.party-dash-grid'),partyDash.querySelector('.party-recent-card')].filter(Boolean);
      else sources=[document.getElementById('dashboardContainer'),document.getElementById('studioActivity')].filter(Boolean);
    } else if(kind==='entries'){
      title='એન્ટ્રી — હિસાબ';
      ledgerEntries=typeof getFiltered==='function'?getFiltered():[];
      var cats=textOf(document.getElementById('catSelectedText')) || 'બધી કેટેગરી';
      var party=(document.getElementById('partySearchInput')||{}).value || 'બધા સભ્યો';
      subtitle='તારીખ: '+guFilter(dateRangeText(),'બધી તારીખો')+'  | કેટેગરી: '+guFilter(cats,'બધી કેટેગરી')+'  | પાર્ટી: '+guFilter(party,'બધા સભ્યો');
      var sum=document.getElementById('categorySummaryLine');if(sum && textOf(sum))sources.push(sum);
      var table=document.getElementById('mainTable');if(table)sources.push(table);
    } else if(kind==='report'){
      var report=document.getElementById('reportOutput');
      window.__aymReportPrintEntries=null;
      try{ if(typeof generateReport==='function') generateReport(); }catch(e){ try{ clearGeneratedReport(false); }catch(_){} }
      ledgerEntries=Array.isArray(window.__aymReportPrintEntries)?window.__aymReportPrintEntries.slice():[];
      title='રિપોર્ટ';
      suppressTitle=true;
      subtitle='તારીખ: '+guFilter(reportRangeText(),'બધી તારીખો')+'  | ગ્રુપ: '+guFilter(selectedText('reportGroupBy'),'—');
      var rp=(document.getElementById('reportPartySearch')||{}).value;if(rp)subtitle+='  | પાર્ટી: '+rp;
      var details=document.getElementById('reportShowDetails');subtitle+='  | વિગત: '+(details && details.checked?'હા':'ના');
      if(report && report.querySelector('table') && LedgerFeatures.reports.canExportGeneratedReport()) sources.push(report);
    } else if(kind==='module'){
      var moduleIdForPrint=typeof currentModuleId!=='undefined'?currentModuleId:null;
      ['customModuleSummaryLine','customModuleTableBody','customModuleNote'].forEach(function(id){var el=document.getElementById(id);if(el)el.replaceChildren();});
      if (!currentSession || !moduleIdForPrint || !getModule(moduleIdForPrint)) return {title:'વિભાગનો હિસાબ',subtitle:'',sources:[],officialForm:false,suppressTitle:false,ledgerEntries:[]};
      try { renderCustomModuleTable(); } catch(e) {}
      title=textOf(document.getElementById('customModuleTitle')) || 'વિભાગનો હિસાબ';
      var distRows=typeof window.aymDistPrintRows==='function'?window.aymDistPrintRows(moduleIdForPrint):null;
      if (Array.isArray(distRows) && typeof window.aymDistPrintFilterText==='function') subtitle=window.aymDistPrintFilterText(moduleIdForPrint);
      var moduleRowsForPrint=Array.isArray(distRows)?distRows:(Array.isArray(moduleRecords)?moduleRecords.filter(function(r){return r.moduleId===moduleIdForPrint && !(typeof aymIsVoidedLoanRecord==='function' && aymIsVoidedLoanRecord(r)) && !isRecordComplete(r) && LedgerFeatures.accounts.canViewModuleRecord(r);}):[]);
      ledgerEntries=[];
      moduleRowsForPrint.forEach(function(r){
        if(Number(r.amount)>0) ledgerEntries.push({type:'expense',amount:Number(r.amount)});
        var paid=typeof getRecordPaid==='function'?Number(getRecordPaid(r))||0:0;
        if(paid>0) ledgerEntries.push({type:'income',amount:paid});
      });
      ['customModuleSummaryLine','customModuleTable','customModuleNote'].forEach(function(id){var el=document.getElementById(id);if(el && (id==='customModuleTable' || textOf(el)))sources.push(el);});
    } else if(kind==='loan-list'){
      title='લોન અરજીઓ';var list=document.getElementById('loanFormListView');if(list)sources.push(list);
    } else if(kind==='loan-form'){
      title=textOf(document.getElementById('loanFormEditorTitle')) || 'લોન અરજી ફોર્મ';var paper=document.getElementById('loanFormPaper');if(paper)sources.push(paper);officialForm=true;
    } else if(kind==='gc-list'){
      title='જામીન બદલવાના ફોર્મ';var gcList=document.getElementById('gcListView');if(gcList)sources.push(gcList);
    } else if(kind==='gc-form'){
      title=textOf(document.getElementById('gcEditorTitle')) || 'જામીન બદલવાનું ફોર્મ';var gcPaper=document.getElementById('gcFormPaper');if(gcPaper)sources.push(gcPaper);officialForm=true;
    } else if(kind==='available-guarantors'){
      title='ઉપલબ્ધ જામીનદાર';var avail=document.getElementById('availGcResults');if(avail)sources.push(avail);
    } else if(kind==='party-accounts'){
      title='હિસાબ વિભાગ';ledgerEntries=typeof getFiltered==='function'?getFiltered():[];var paBody=document.getElementById('partyAccountsBody');if(paBody)sources.push(paBody);
    } else if(kind==='entries-detail'){
      title='એન્ટ્રી-વાર હિસાબ';
      var arrD=(typeof getFiltered==='function')?getFiltered():[];
      ledgerEntries=arrD.slice();
      arrD=arrD.slice().sort(function(a,b){ return (a.date<b.date)?1:((a.date>b.date)?-1:0); });
      var totD=0;
      var rowsD=arrD.map(function(e){
        var p=(typeof getParty==='function')?getParty(e.partyId):null;
        var c=(typeof getCat==='function')?getCat(e.categoryId):null;
        if(!(typeof aymExcludedFromTotals==='function' && aymExcludedFromTotals(e))) totD+= (e.type==='income'? Number(e.amount||0) : -Number(e.amount||0));
        var _pend=(typeof aymIsPendingLoanEntry==='function') && aymIsPendingLoanEntry(e) ? ' ⏳Pending' : '';
        return '<tr'+(_pend?' class="ledger-print-entry-pending"':'')+'><td>'+((typeof fmtDate==='function')?fmtDate(e.date):e.date)+'</td><td>'+((p&&p.name)||'—')+'</td><td>'+((c&&c.name)||'—')+'</td><td>'+(e.type==='income'?'આવક':'ખર્ચ')+'</td><td>₹'+((typeof fmtAmt==='function')?fmtAmt(e.amount):e.amount)+'</td><td>'+(e.paymentMode||'—')+'</td><td>'+(e.voucherNo||'—')+'</td><td>'+(((e.remarks||'').slice(0,45)||'—')+_pend)+'</td></tr>';
      }).join('');
      var wrapD=document.createElement('div');
      wrapD.innerHTML='<table class="ledger-print-entry-table"><thead><tr><th scope="col">તારીખ</th><th scope="col">સભ્ય</th><th scope="col">કેટેગરી</th><th scope="col">પ્રકાર</th><th scope="col">રકમ</th><th scope="col">ચુકવણી</th><th scope="col">દસ્તાવેજ</th><th scope="col">નોંધ</th></tr></thead><tbody>'+(rowsD||'<tr><td colspan="8">કોઈ એન્ટ્રી નથી</td></tr>')+'</tbody></table>';
      var sumD=document.createElement('div'); sumD.className='summary-line';
      sumD.innerHTML='<span class="summary-item">કુલ એન્ટ્રી: '+arrD.length+'</span><span class="summary-item inc">ચોખ્ખું: ₹'+((typeof fmtAmt==='function')?fmtAmt(totD):totD)+'</span>';
      sources=[sumD,wrapD];
    } else if(kind==='loan-receipt'){
      title='લોન હપ્તાની રસીદ';
      var rcp=window.__aymLoanReceipt;
      if(rcp){ var rd=document.createElement('div'); rd.innerHTML=rcp; sources.push(rd); officialForm=true; }
      var loanPay=window.__aymLoanReceiptEntry;
      if(loanPay) ledgerEntries=[{type:'income',amount:Number(loanPay.amount)||0}];
    } else if(kind==='receipt'){
      title='એન્ટ્રી રસીદ';var receipt=document.getElementById('viewEntryContent');if(receipt && textOf(receipt))sources.push(receipt);
      var currentEntry=window.__aymCurrentEntryForPrint;
      if(currentEntry) ledgerEntries=[currentEntry];
    }
    return {title:title,subtitle:subtitle,sources:sources,officialForm:officialForm,suppressTitle:suppressTitle,ledgerEntries:ledgerEntries};
  }
  /* Hard isolation: everything except the print root is taken out of the
     printed page. CSS already hides the shell, but in-line !important styles
     are added as well so that no device/browser stylesheet can win. */
  var parkedChrome=[];
  var parkedBodyText=[];
  /* J10: the @page rule is computed per paper size, so it cannot ship as a
     static file — but style-src no longer allows a runtime <style> element.
     It goes into the shipped ledger-print-styles.css sheet via the CSSOM
     (insertRule/deleteRule), which CSP does not gate. */
  var activePageIdx=-1;
  function activePageSheet(){
    for(var i=0;i<document.styleSheets.length;i++){
      var sh=document.styleSheets[i];
      if(sh.href && sh.href.indexOf('ledger-print-styles.css')>=0) return sh;
    }
    return null;
  }
  function syncActivePageRule(root){
    try{
      var cl=root && root.classList;
      var isA5=!!(cl && cl.contains('lp-paper-a5'));
      var isLand=!!(cl && cl.contains('ledger-print-landscape'));
      var isNum=!!(cl && cl.contains('lp-page-numbers'));
      var isCompactLoan=!!(cl && cl.contains('lp-loan-continuous-flow'));
      var sizeDecl=(isA5?'A5':'A4')+' '+(isLand?'landscape':'portrait');
      var marginDecl=isCompactLoan?'9mm 9mm 10mm':(isA5?'7mm':(isLand?'8mm':'9mm 9mm 13mm'));
      var pageNumCss=isNum?(' @bottom-center { content: counter(page) " / " counter(pages); font-family: Arial, sans-serif; font-size: '+(isA5?'7.5pt':'8pt')+'; color: #56616a; }'):'';
      var sheet=activePageSheet();
      if(!sheet) return;
      if(activePageIdx>=0){ try{ sheet.deleteRule(activePageIdx); }catch(e){} activePageIdx=-1; }
      activePageIdx=sheet.cssRules.length;
      sheet.insertRule('@page { size: '+sizeDecl+'; margin: '+marginDecl+';'+pageNumCss+' }', activePageIdx);
    }catch(e){}
  }
  function clearActivePageRule(){
    try{
      var sheet=activePageSheet();
      if(sheet && activePageIdx>=0){ try{ sheet.deleteRule(activePageIdx); }catch(e){} }
      activePageIdx=-1;
    }catch(e){}
  }
  function isolatePrintRoot(root){
    restoreAppChrome();
    syncActivePageRule(root);
    var nodes=document.body.childNodes;
    for(var n=0;n<nodes.length;n++){
      var nd=nodes[n];
      if(nd.nodeType===3 && nd.nodeValue && nd.nodeValue.trim()){
        parkedBodyText.push({node:nd,value:nd.nodeValue});
        nd.nodeValue='';
      }
    }
    var children=document.body.children;
    for(var i=0;i<children.length;i++){
      var el=children[i];
      if(el===root || (el.contains && el.contains(root)) || el.tagName==='SCRIPT' || el.tagName==='STYLE' || el.tagName==='LINK') continue;
      parkedChrome.push({el:el,wasClassHidden:el.classList.contains('is-hidden'),hidden:el.getAttribute('data-lp-hidden')});
      el.classList.add('is-hidden');
      el.setAttribute('data-lp-hidden','1');
    }
  }
  function restoreAppChrome(){
    clearActivePageRule();
    for(var t=0;t<parkedBodyText.length;t++){
      var tr=parkedBodyText[t];
      if(tr && tr.node) tr.node.nodeValue=tr.value;
    }
    parkedBodyText=[];
    for(var i=0;i<parkedChrome.length;i++){
      var rec=parkedChrome[i], el=rec.el;
      if(!el) continue;
      if(!rec.wasClassHidden) el.classList.remove('is-hidden');
      if(rec.hidden==null) el.removeAttribute('data-lp-hidden');
      else el.setAttribute('data-lp-hidden',rec.hidden);
    }
    parkedChrome=[];
  }
  window.ledgerPrintIsolate=isolatePrintRoot;
  window.ledgerPrintRestore=restoreAppChrome;
  function cleanup(){
    if(cleanupTimer){window.clearTimeout(cleanupTimer);cleanupTimer=0;}
    restoreAppChrome();
    document.body.classList.remove('ledger-print-mode');document.documentElement.classList.remove('ledger-printing');
    [].slice.call(document.querySelectorAll('body>#ledgerPrintRoot,body>.ledger-print-page')).forEach(function(el){el.remove();});
    if(window.__ledgerPrintOldTitle!=null){document.title=window.__ledgerPrintOldTitle;window.__ledgerPrintOldTitle=null;}
    printBusy=false;autoPrinting=false;
    document.documentElement.classList.remove('lp-modal-print');
  }
  async function waitForImages(root){
    var images=Array.prototype.slice.call(root.querySelectorAll('img'));
    await Promise.all(images.map(function(img){
      if(img.complete)return Promise.resolve();
      return new Promise(function(resolve){img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true});window.setTimeout(resolve,1800);});
    }));
  }
  /* Builds the complete A4 letterhead page (logo + title + content + footer).
     Reused by both the in-app print buttons and by the browser's own print
     command (mobile Share → Print / Chrome menu → Print). */
  /* ---------- print preferences (Print Centre) ---------- */
  var PRINT_PREFS_KEY='fm_print_prefs_v1';
  var PRINT_PREF_DEFAULTS={paper:'a4',orient:'auto',logo:true,sign:true,words:true,
    org:{address:'Modasa, Dist.Arvalli.',phone:'9016674770',reg:''},hide:{remarks:false,voucher:false,mode:false}};
  function printPrefs(){
    var stored={};
    try{ stored=JSON.parse(localStorage.getItem(PRINT_PREFS_KEY)||'{}')||{}; }catch(e){ stored={}; }
    var prefs={paper:stored.paper||PRINT_PREF_DEFAULTS.paper,
      orient:stored.orient||PRINT_PREF_DEFAULTS.orient,
      logo:stored.logo!==false, sign:stored.sign!==false, words:true,
      org:Object.assign({},PRINT_PREF_DEFAULTS.org,stored.org||{}),
      hide:Object.assign({},PRINT_PREF_DEFAULTS.hide,stored.hide||{})};
    if(!String(prefs.org.address||'').trim()) prefs.org.address=PRINT_PREF_DEFAULTS.org.address;
    if(!String(prefs.org.phone||'').trim()) prefs.org.phone=PRINT_PREF_DEFAULTS.org.phone;
    return prefs;
  }
  function savePrintPrefs(next){
    try{ localStorage.setItem(PRINT_PREFS_KEY,JSON.stringify(next)); }catch(e){}
    return printPrefs();
  }
  /* ---------- amount in Gujarati words ---------- */
  var GU_NUM=['','એક','બે','ત્રણ','ચાર','પાંચ','છ','સાત','આઠ','નવ','દસ','અગિયાર','બાર','તેર','ચૌદ','પંદર','સોળ',
    'સત્તર','અઢાર','ઓગણીસ','વીસ','એકવીસ','બાવીસ','ત્રેવીસ','ચોવીસ','પચ્ચીસ','છવ્વીસ','સત્તાવીસ','અઠ્ઠાવીસ',
    'ઓગણત્રીસ','ત્રીસ','એકત્રીસ','બત્રીસ','તેત્રીસ','ચોત્રીસ','પાંત્રીસ','છત્રીસ','સાડત્રીસ','આડત્રીસ','ઓગણચાલીસ',
    'ચાલીસ','એકતાલીસ','બેતાલીસ','તેતાલીસ','ચુંમાલીસ','પિસ્તાલીસ','છેતાલીસ','સુડતાલીસ','અડતાલીસ','ઓગણપચાસ',
    'પચાસ','એકાવન','બાવન','ત્રેપન','ચોપન','પંચાવન','છપ્પન','સત્તાવન','અઠ્ઠાવન','ઓગણસાઠ','સાઠ','એકસઠ','બાસઠ',
    'ત્રેસઠ','ચોસઠ','પાંસઠ','છાસઠ','સડસઠ','અડસઠ','ઓગણોતેર','સિત્તેર','એકોતેર','બોતેર','તોતેર','ચુમોતેર','પંચોતેર',
    'છોતેર','સિત્યોતેર','એંસી','એક્યાસી','બ્યાસી','ત્યાસી','ચોર્યાસી','પંચાસી','છ્યાસી','સિત્યાસી','ઈઠ્યાસી',
    'નેવ્યાસી','નેવું','એકાણું','બાણું','ત્રાણું','ચોરાણું','પંચાણું','છન્નું','સત્તાણું','અઠ્ઠાણું','નવ્વાણું','સો'];
  function guWords(num){
    num=Math.floor(Math.abs(Number(num)||0));
    if(!num) return 'શૂન્ય';
    if(num<100) return GU_NUM[num];
    if(num===100) return 'સો';
    var parts=[], crore=Math.floor(num/10000000); num-=crore*10000000;
    var lakh=Math.floor(num/100000); num-=lakh*100000;
    var thousand=Math.floor(num/1000); num-=thousand*1000;
    var hundred=Math.floor(num/100); num-=hundred*100;
    if(crore) parts.push(guWords(crore)+' કરોડ');
    if(lakh) parts.push(guWords(lakh)+' લાખ');
    if(thousand) parts.push(guWords(thousand)+' હજાર');
    if(hundred) parts.push(GU_NUM[hundred]+' સો');
    if(num) parts.push(GU_NUM[num]);
    return parts.join(' ');
  }
  function amountInWords(value){
    var v=Math.abs(Number(value)||0);
    var rupees=Math.floor(v), paisa=Math.round((v-rupees)*100);
    if(paisa===100){rupees+=1;paisa=0;}
    var text=guWords(rupees)+' રૂપિયા';
    if(paisa) text+=' અને '+guWords(paisa)+' પૈસા';
    else text+=' પૂરા';
    return text;
  }
  function ledgerPrintTotals(list){
    var totals={income:0,expense:0,count:0};
    (Array.isArray(list)?list:[]).forEach(function(e){
      if(!e || (typeof aymExcludedFromTotals==='function' && aymExcludedFromTotals(e))) return;
      var amount=Math.abs(Number(e.amount)||0);
      if(!isFinite(amount)) return;
      if(e.type==='income'){ totals.income+=amount; totals.count++; }
      else { totals.expense+=amount; totals.count++; }
    });
    return totals;
  }
  function appendLedgerPrintTotals(root,list){
    var t=ledgerPrintTotals(list);
    var net=t.income-t.expense;
    var money=function(value){
      return typeof fmtAmt==='function' ? fmtAmt(value) : Number(value||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
    };
    var items=[
      {label:'કુલ આવક',amount:t.income,words:amountInWords(t.income)},
      {label:'કુલ જાવક',amount:t.expense,words:amountInWords(t.expense)},
      {label:'નેટ (આવક − જાવક)',amount:Math.abs(net),sign:net<0?'−':'',words:net<0?'જાવક વધુ: '+amountInWords(-net):(net>0?'આવક વધુ: ':'બન્ને સરખાં: ')+amountInWords(net)}
    ];
    var box=makeElement('section','ledger-print-totals');
    box.appendChild(makeElement('div','ledger-print-totals-heading','આવક-જાવકનો હિસાબ'));
    items.forEach(function(item){
      var cell=makeElement('div','ledger-print-total-cell');
      cell.appendChild(makeElement('div','ledger-print-total-label',item.label));
      cell.appendChild(makeElement('strong','ledger-print-total-amount',(item.sign||'')+'₹'+money(item.amount)));
      cell.appendChild(makeElement('div','ledger-print-total-words','શબ્દોમાં: '+item.words));
      box.appendChild(cell);
    });
    root.appendChild(box);
  }
  function dropColumn(root,index){
    root.querySelectorAll('tr').forEach(function(row){
      var cells=Array.prototype.slice.call(row.children);
      if(index>=0 && index<cells.length) cells[index].remove();
    });
  }
  function removePrefColumns(root,prefs){
    var wanted=[];
    if(prefs.hide && prefs.hide.remarks) wanted.push(/^(નોંધ|remarks?)$/i);
    if(prefs.hide && prefs.hide.voucher) wanted.push(/^(વાઉચર( નં\.)?|voucher( no\.?)?|દસ્તાવેજ|doc\.?)$/i);
    if(prefs.hide && prefs.hide.mode) wanted.push(/^(ચુકવણી|payment( mode)?|mode)$/i);
    if(!wanted.length) return;
    var tables=Array.prototype.slice.call(root.querySelectorAll('table'));
    tables.forEach(function(table){
      var head=table.querySelector('thead tr:last-child');
      if(!head) return;
      var cells=Array.prototype.slice.call(head.children);
      for(var i=cells.length-1;i>=0;i--){
        var label=textOf(cells[i]).trim();
        var hit=wanted.some(function(re){return re.test(label);});
        if(hit) dropColumn(table,i);
      }
    });
  }
  function applyPrintExtras(root,config){
    var prefs=printPrefs();
    var mastText=root.querySelector('.ledger-print-mast-text');
    if(mastText && prefs.org){
      var bits=[];
      if(prefs.org.address) bits.push(prefs.org.address);
      if(prefs.org.phone) bits.push('ફોન: '+prefs.org.phone);
      if(prefs.org.reg) bits.push('રજિ. નં.: '+prefs.org.reg);
      if(bits.length){
        var line=makeElement('div','ledger-print-orgline',bits.join('  ·  '));
        var sub=mastText.querySelector('.ledger-print-subtitle');
        if(sub) mastText.insertBefore(line,sub); else mastText.appendChild(line);
      }
    }
    if(Array.isArray(config.ledgerEntries)) appendLedgerPrintTotals(root,config.ledgerEntries);
    if(prefs.sign!==false && !root.querySelector(".lp-loan-form-print")){
      var row=makeElement('div','ledger-print-signrow');
      ['તૈયાર કરનાર','ચકાસનાર','સભ્યની સહી'].forEach(function(label){
        var box=makeElement('div','lp-sign');
        box.appendChild(makeElement('small','',label));
        try{
          var _sn=JSON.parse(localStorage.getItem('fm_print_sign_names')||'{}');
          var _k={'તૈયાર કરનાર':'prep','ચકાસનાર':'check','સભ્યની સહી':'member'}[label];
          if(_k && _sn[_k]){ var _nm=makeElement('div','lp-sign-name',_sn[_k]); box.appendChild(_nm); }
        }catch(e){}
        row.appendChild(box);
      });
      root.appendChild(row);
    }
    return root;
  }
  function buildPrintRoot(config){
    var root=makeElement('section','ledger-print-page');root.id='ledgerPrintRoot';
    var brand=(document.getElementById('logoTitle') && textOf(document.getElementById('logoTitle'))) || 'Ansar Yuva Mandal - Modasa';
    if(!config.officialForm){
      root.appendChild(buildMasthead(config,brand,resolvePrintLogo()));
    }
    var printLogo=resolvePrintLogo();
    var content=makeElement('main','ledger-print-content');
    config.sources.forEach(function(source){
      var clone=cloneForPrint(source);
      if(config.officialForm){stampLogoOnForm(clone,printLogo);prepareLoanFormPrint(clone);}
      content.appendChild(clone);
    });
    root.appendChild(content);
    var prefs=printPrefs();
    if(prefs.logo===false){
      Array.prototype.slice.call(root.querySelectorAll('.ledger-print-logo-box,.ledger-print-logo,.lpf-logo,.lpf-emblem')).forEach(function(el){el.remove();});
    }
    removePrefColumns(root,prefs);
    applyPrintExtras(root,config);
    root.appendChild(buildFooter(brand,printLogo));
    var maxColumns=0;root.querySelectorAll('table').forEach(function(table){var row=table.querySelector('thead tr:last-child');if(row)maxColumns=Math.max(maxColumns,row.cells.length);});
    var compactLoan=!!root.querySelector('.lp-loan-form-print');
    var paper=compactLoan?'a4':(prefs.paper==='a5'?'a5':'a4');
    root.classList.add(paper==='a5'?'lp-paper-a5':'lp-paper-a4');
    var wide=!compactLoan && (prefs.orient==='landscape' || (prefs.orient!=='portrait' && maxColumns>=7));
    root.classList.add(wide?'ledger-print-landscape':'ledger-print-portrait');
    if(compactLoan) root.classList.add('lp-loan-continuous-flow');
    try{if(localStorage.getItem('fm_print_pageno')!=='0')root.classList.add('lp-page-numbers');}
    catch(e){root.classList.add('lp-page-numbers');}
    stripPrintIds(root);
    root.id='ledgerPrintRoot';
    return root;
  }
  /* ક્લોનમાં id રહે તો પેજમાં બે એકસરખા id બને (સ્ક્રીન-રીડર મૂંઝાય, axe ભૂલ).
 પ્રિન્ટ CSS ids પર આધારિત નથી, એટલે id + એનાં સંદર્ભો કાઢી નાખવા સુરક્ષિત છે. */
  var ID_REFS=['for','aria-labelledby','aria-describedby','aria-controls','aria-owns','list','form','headers'];
  function stripPrintIds(root){
    if(!root) return;
    /* પ્રિન્ટ રૂટનો id જાળવી રાખો — પ્રિન્ટ CSS, cleanup અને markDialogs એ જ id વાપરે છે.
 અંદરના clone થયેલા એલિમેન્ટના id જ કાઢવાના છે (ડુપ્લિકેટ id ન બને). */
    root.querySelectorAll('[id]').forEach(function(el){el.removeAttribute('id');});
    root.querySelectorAll(ID_REFS.map(function(a){return '['+a+']';}).join(',')).forEach(function(el){
      ID_REFS.forEach(function(a){ if(el.hasAttribute(a)) el.removeAttribute(a); });
    });
  }
  /* which print layout matches the screen the user is looking at */
  var VIEW_PRINT_KIND={viewEntries:'entries',viewReports:'report',viewCustomModule:'module',
    viewLoanForm:'loan-list',viewGuarantorChange:'gc-list',
    viewHome:'summary',viewPartyDashboard:'summary'};
  var VIEW_PRINT_TITLE={viewHome:'મુખ્ય પાનું',viewPartyDashboard:'મારું ખાતું',viewEntries:'એન્ટ્રીની યાદી',
    viewReports:'રિપોર્ટ',viewCustomModule:'વિભાગનો હિસાબ',viewLoanForm:'લોન અરજી',
    viewGuarantorChange:'જામીન ફેરફાર',viewMessages:'સંદેશા'};
  function isShown(el){
    if(!el) return false;
    var cs=window.getComputedStyle(el);
    return cs.display!=='none' && cs.visibility!=='hidden' && el.getClientRects().length>0;
  }
  function openPrintDialog(){
    var all=document.querySelectorAll('.modal-overlay,.entry-modal-overlay');
    for(var i=0;i<all.length;i++){ if(isShown(all[i])) return all[i]; }
    return null;
  }
  function autoPrintConfig(){
    if(openPrintDialog()) return null;              /* dialogs keep their own print flow */
    var view=document.querySelector('.view-section.active');
    if(!view) return null;
    if(view.id==='viewLoanForm'){
      var paper=document.getElementById('loanFormPaper');
      if(isShown(paper)) return printSources('loan-form');
      return printSources('loan-list');
    }
    if(view.id==='viewGuarantorChange'){
      var gcPaper=document.getElementById('gcFormPaper');
      if(isShown(gcPaper)) return printSources('gc-form');
      return printSources('gc-list');
    }
    var kind=VIEW_PRINT_KIND[view.id];
    if(kind){
      var config=printSources(kind);
      if(config && config.sources.length) return config;
    }
    /* fallback: print whatever is on screen, with the same letterhead */
    return {title:VIEW_PRINT_TITLE[view.id] || 'હિસાબ',subtitle:'',sources:[view],officialForm:false};
  }
  /* open dialog (entry form, receipt, module detail …) also gets the letterhead */
  function dialogPrintConfig(){
    var overlay=openPrintDialog();
    if(!overlay) return null;
    var modal=overlay.querySelector('.modal') || overlay;
    var paper=modal.querySelector('.loan-form-paper,#loanFormPaper,#gcFormPaper');
    var titleEl=modal.querySelector('.modal-header h2,.modal-header h3,.modal-title,.entry-modal-title,'+
      '.entry-modal-head strong,.entry-modal-head h2,.entry-modal-head h3,[class*="modal-title"],.panel-title,'+
      '#entryModalTitle,.em-title span[id],.em-title,.modal-head,header h2,header h3,h2,h3');
    var title=titleEl?textOf(titleEl):'';
    if(paper) return {title:title||'અરજી ફોર્મ',subtitle:'',sources:[paper],officialForm:true,ledgerEntries:null};
    var body=modal.querySelector('.entry-modal-body') || modal.querySelector('.entry-form-body') || modal;
    var ledgerEntries=overlay.id==='viewEntryModal' && window.__aymCurrentEntryForPrint ? [window.__aymCurrentEntryForPrint] : null;
    return {title:title||'વિગત',subtitle:'',sources:[body],officialForm:false,ledgerEntries:ledgerEntries};
  }
  var autoPrinting=false;
  function prepareBrowserPrint(){
    if(autoPrinting) return;
    if(document.body.classList.contains('ledger-print-mode')) return;
    autoPrinting=true;
    try{
      var dialogConfig=dialogPrintConfig();
      var config=dialogConfig || autoPrintConfig();
      if(!config || !config.sources.length){ document.documentElement.classList.add('lp-modal-print'); return; }
      [].slice.call(document.querySelectorAll('body>#ledgerPrintRoot,body>.ledger-print-page')).forEach(function(el){el.remove();});
      var root=buildPrintRoot(config);
      document.body.appendChild(root);
      window.__ledgerPrintOldTitle=document.title;
      document.title=(document.getElementById('logoTitle')&&textOf(document.getElementById('logoTitle')))||'Ansar Yuva Mandal - Modasa';
      document.body.classList.add('ledger-print-mode');
      document.documentElement.classList.add('ledger-printing');
      isolatePrintRoot(root);
      /* the older dialog-print helper marks dialogs on beforeprint; the
         letterhead root wins, so that marker must not hide it */
      document.documentElement.classList.remove('lp-modal-print');
    }catch(err){}
  }
  function finishBrowserPrint(){
    document.documentElement.classList.remove('lp-modal-print');
    if(printBusy) return;
    autoPrinting=false;
    cleanup();
  }
  window.addEventListener('beforeprint',prepareBrowserPrint);
  window.addEventListener('afterprint',finishBrowserPrint);
  try{
    var printMq=window.matchMedia && window.matchMedia('print');
    if(printMq && printMq.addEventListener) printMq.addEventListener('change',function(ev){ if(ev.matches) prepareBrowserPrint(); });
    else if(printMq && printMq.addListener) printMq.addListener(function(ev){ if(ev.matches) prepareBrowserPrint(); });
  }catch(e){}
  /* one shared print routine: every entry point (buttons, Print Centre,
     browser Ctrl+P) ends up here so the output is always identical */
  async function runPrintConfig(config){
    if(printBusy) return false;
    if(!config || !config.sources || !config.sources.length){toast('પ્રિન્ટ કરવા માટે માહિતી ઉપલબ્ધ નથી.');return false;}
    printBusy=true;autoPrinting=true;
    [].slice.call(document.querySelectorAll('body>#ledgerPrintRoot,body>.ledger-print-page')).forEach(function(el){el.remove();});
    var root=buildPrintRoot(config);
    try{ if(window.aymPaginate){ var _pg=window.aymPaginate(root); if(_pg) root=_pg; } }catch(e){}
    document.body.appendChild(root);
    window.__ledgerPrintOldTitle=document.title;
    document.title=(document.getElementById('logoTitle')&&textOf(document.getElementById('logoTitle')))||'Ansar Yuva Mandal - Modasa';
    document.body.classList.add('ledger-print-mode');document.documentElement.classList.add('ledger-printing');
    document.documentElement.classList.remove('lp-modal-print');
    isolatePrintRoot(root);
    var after=function(){window.removeEventListener('afterprint',after);cleanup();};window.addEventListener('afterprint',after);
    try{await waitForImages(root);window.print();if(printBusy)cleanupTimer=window.setTimeout(cleanup,120000);return true;}
    catch(err){cleanup();toast('પ્રિન્ટ શરૂ થઈ શકી નથી. બ્રાઉઝરનું Print વિકલ્પ અજમાવો.');return false;}
  }
  window.printLedger=function(kind){
    var cfg=printSources(kind);
    try{ if(cfg && (!cfg.sources || !cfg.sources.length)){ if(typeof showToast==='function') showToast(kind==='receipt'?'⚠️ રસીદ માટે પહેલાં એન્ટ્રી ખોલો':'⚠️ પ્રિન્ટ માટે પહેલાં વિગત ખોલો'); return false; } }catch(e){}
    return runPrintConfig(cfg);
  };
  /* API used by the Print Centre dialog */
  window.LedgerPrintCore={
    buildPrintRoot:buildPrintRoot,
    printSources:printSources,
    autoPrintConfig:autoPrintConfig,
    dialogPrintConfig:dialogPrintConfig,
    runPrint:runPrintConfig,
    printPrefs:printPrefs,
    savePrintPrefs:savePrintPrefs,
    amountInWords:amountInWords,
    openDialog:openPrintDialog
  };
})();
