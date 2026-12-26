'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const resource=require('./local-resource-loader.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const dom=new JSDOM(fs.readFileSync('site/index.html','utf8'),{url:'https://example.invalid/aym.modasa/index.html',runScripts:'dangerously',resources:resource('site'),pretendToBeVisual:true,virtualConsole:new VirtualConsole(),beforeParse(w){w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});w.scrollTo=()=>{};w.confirm=()=>true;}});
 const w=dom.window,d=w.document;
 try{
  await wait(4500);
  const source=fs.readFileSync('site/index.html','utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync('site/modules/registry.js','utf8') + '</script>');
 const pageCss = source + '\n' + fs.readdirSync('site/modules').filter(f => f.endsWith('.css')).map(f => fs.readFileSync('site/modules/' + f, 'utf8')).join('\n');
  assert.equal((source.match(/class="report-total-row"/g)||[]).length,2);
  /* The print row/table builders moved into
     modules/ledger-print-function.js (monolith extraction slice 5): check the
     module source for them; report-total-row markup and CSS stay in the page. */
  assert.match(pageCss,/<script id="ledger-print-function" src="\.\/modules\/ledger-print-function\.js">/);
  const ledgerPrintSource=fs.readFileSync('site/modules/ledger-print-function.js','utf8');
  assert.ok(ledgerPrintSource.includes("return '<tr'+(_pend?' class=\"ledger-print-entry-pending\"':'')+'><td>'+"));
  assert.match(ledgerPrintSource, /wrapD\.innerHTML='<table class="ledger-print-entry-table"><thead>/);
  assert.match(pageCss, /\.ledger-print-entry-table\s*\{\s*width:\s*100%;\s*border-collapse:\s*collapse;\s*font-size:\s*\.6rem;\s*\}/);
  assert.match(pageCss, /\.ledger-print-entry-pending\s*\{\s*color:\s*#9A6A00;\s*\}/);
  assert.doesNotMatch(source, /_pend\?' style="color:#9A6A00;"/);
  assert.match(pageCss, /<td class="category-report-net-cell">₹\$\{fmtAmt\(net\)\}<\/td>/);
  assert.match(pageCss, /\.category-report-net-cell\s*\{\s*font-weight:\s*700\s*\}/);
  assert.match(pageCss, /<td class="report-group-net-cell">₹\$\{fmtAmt\(net\)\}<\/td>/);
  assert.match(pageCss, /\.report-group-net-cell\s*\{\s*font-weight:\s*700\s*\}/);
  assert.match(pageCss, /\.report-total-row\s*\{\s*font-weight:\s*700;\s*background:\s*#E8EDF3;\s*border-top:\s*2px solid #C9A84C\s*\}/);
  const reportEmpty=d.querySelector('#reportOutput .report-generator-empty');
  assert.ok(reportEmpty && !reportEmpty.hasAttribute('style') && reportEmpty.querySelector('.report-generator-empty__icon') && reportEmpty.querySelectorAll('.report-generator-empty__accent').length === 2);
  const reportResultCount=d.getElementById('resultCount');
  assert.ok(reportResultCount && reportResultCount.classList.contains('report-result-count') && !reportResultCount.hasAttribute('style'));
  const reportCustomDates=d.getElementById('reportCustomDateInputs');
  assert.ok(reportCustomDates && reportCustomDates.classList.contains('is-hidden') && !reportCustomDates.hasAttribute('style'));
  d.getElementById('reportDatePreset').value='custom'; w.reportPresetChanged();
  assert.ok(!reportCustomDates.classList.contains('is-hidden'));
  d.getElementById('reportDatePreset').value='all'; w.reportPresetChanged();
  assert.ok(reportCustomDates.classList.contains('is-hidden'));
  const reportInlineActions=d.getElementById('reportInlineActions');
  assert.ok(reportInlineActions && reportInlineActions.classList.contains('is-hidden') && !reportInlineActions.hasAttribute('style'));
  const reportExportButtons=Array.from(reportInlineActions.querySelectorAll('button'));
  assert.equal(reportExportButtons.length,4);
  assert.ok(reportExportButtons.every(button=>button.classList.contains('report-export-button') && !button.hasAttribute('style')));
  const reportShowDetails=d.getElementById('reportShowDetails');
  assert.ok(reportShowDetails && reportShowDetails.classList.contains('is-hidden') && !reportShowDetails.hasAttribute('style'));
  const rt=w.LedgerRuntime, csv=rt.read('LedgerFeatures').reports.csvCell;
  for (const [preset,count] of [['last7',7],['last30',30]]) {
    const [start,end]=w.resolvePreset(preset);
    assert.equal((Date.parse(end)-Date.parse(start))/86400000+1,count,`${preset} must include exactly ${count} calendar days`);
  }

  assert.equal(csv('=1+2'), `"'=1+2"`);
  assert.equal(csv(' \t@SUM(A1)'),`"' \t@SUM(A1)"`);
  assert.equal(csv('normal "word"'),`"normal ""word"""`);
  assert.equal(csv(-42),'"-42"');
  rt.write('parties',[{id:'one',name:'Same'}, {id:'two',name:'Same'}]);
  rt.write('categories',[{id:'c',name:'Test',type:'income'}]);
  rt.write('entries',[{id:'e1',partyId:'one',date:'2026-01-01',type:'income',amount:100,categoryId:'c'}, {id:'e2',partyId:'two',date:'2026-01-01',type:'income',amount:900,categoryId:'c'}]);
  rt.write('currentSession',{role:'party',userId:'u1',partyId:'one'});
  w.generateReport();
  assert.equal(w.__aymReportPrintEntries.length,1);
  assert.equal(w.__aymReportPrintEntries[0].id,'e1');
  rt.write('currentSession',{role:'party',userId:'u2'}); w.generateReport();
  assert.equal(w.__aymReportPrintEntries.length,0,'unlinked Party must not see other entries');
  rt.write('currentSession',{role:'cashier',userId:'cash',partyId:'one'});
  w.generateReport(); assert.deepEqual(Array.from(w.__aymReportPrintEntries,e=>e.id),['e1'],'restricted cashier sees linked party only');
  assert.deepEqual(Array.from(rt.read('LedgerFeatures').entries.getFiltered(),e=>e.id),['e1'],'restricted role export source stays scoped');
  rt.write('currentSession',{role:'president',userId:'president'});
  w.generateReport(); assert.equal(w.__aymReportPrintEntries.length,0,'unlinked restricted role sees no entries');
  const previousCanViewAll=w.aymCanViewAll;
  w.aymCanViewAll=()=>true;
  rt.write('currentSession',{role:'president',userId:'president'});
  w.generateReport(); assert.equal(w.__aymReportPrintEntries.length,2,'explicitly authorized role sees all');
  rt.write('currentSession',{role:'party',userId:'u1',partyId:'one'});
  w.generateReport(); assert.equal(w.__aymReportPrintEntries.length,1,'party remains scoped even if broad-view callback allows it');
  w.aymCanViewAll=previousCanViewAll;
  rt.write('currentSession',{role:'admin',userId:'admin'}); w.generateReport();
  assert.equal(w.__aymReportPrintEntries.length,2);
  const reports=rt.read('LedgerFeatures').reports;
  rt.write('currentSession',{role:'party',userId:'u1',partyId:'one'});
  assert.equal(reports.canExportGeneratedReport(),false,'another session cannot export a previous report');
  rt.write('currentSession',{role:'admin',userId:'admin'});
  assert.equal(reports.canExportGeneratedReport(),true);
  d.getElementById('reportGroupBy').value='party';
  d.getElementById('reportShowDetails').checked=true;
  w.generateReport();
  const groups=Array.from(d.querySelectorAll('#reportOutput .report-group-row'));
  assert.equal(groups.length,2,'same-name parties must not share a group');
  assert.match(groups[0].textContent,/Same · one/);
  assert.match(groups[1].textContent,/Same · two/);
  assert.ok(groups[0].lastElementChild.classList.contains('report-group-net-cell') && !groups[0].lastElementChild.hasAttribute('style'));
  assert.equal(d.querySelectorAll('#reportOutput .report-detail-row').length,2);
  const reportTotalRow=d.querySelector('#reportOutput .report-total-row');
  assert.ok(reportTotalRow && !reportTotalRow.hasAttribute('style'));
  rt.read('parties')[0].name='No entries';
  w.generateReport();
  assert.ok(!reportInlineActions.classList.contains('is-hidden'),'user text must not hide report actions');
  rt.read('parties')[0].name='Same'; w.generateReport();
  let blob;
  w.URL.createObjectURL=b=>{blob=b;return 'blob:test';};
  w.HTMLAnchorElement.prototype.click=function(){};
  Object.defineProperty(w.HTMLElement.prototype,'innerText',{configurable:true,get(){return this.textContent;}});
  w.downloadGeneratedReportExcel();
  const text=await new Promise((resolve,reject)=>{const reader=new w.FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsText(blob);});
  assert.match(text,/100/); assert.match(text,/900/);
  assert.ok(text.split('\n').length >= 6,'detail rows must be exported with grouped reports');
  let pdfSaved=''; let pageCount=1;
  w.html2canvas=async()=>({width:100,height:500,toDataURL:()=> 'data:image/jpeg;base64,AA=='});
  w.jspdf={jsPDF:function(){this.internal={pageSize:{getWidth:()=>500,getHeight:()=>700}};this.addImage=()=>{};this.addPage=()=>{pageCount++;};this.save=n=>{pdfSaved=n;};}};
  await w.downloadProtectedPDF();
  assert.match(pdfSaved,/protected_report_.*\.pdf$/);
  assert.ok(pageCount>1,'long PDF is paginated');
  let resumeCanvas;
  w.html2canvas=()=>new Promise(resolve=>{resumeCanvas=resolve;});
  pdfSaved='';
  const pendingPdf=w.downloadProtectedPDF();
  rt.write('currentSession',{role:'party',userId:'u1',partyId:'one'});
  resumeCanvas({width:100,height:100,toDataURL:()=> 'data:image/jpeg;base64,AA=='});
  await pendingPdf;
  assert.equal(pdfSaved,'','logout or identity change cancels in-flight PDF');
  rt.write('currentSession',{role:'admin',userId:'admin'}); w.generateReport();
  const reportPrint=w.LedgerPrintCore.printSources('report');
  assert.equal(reportPrint.ledgerEntries.length,2,'print uses the generated report entries');
  rt.write('currentSession',{role:'viewer',userId:'viewer',partyId:'one'});
  const viewerPrint=w.LedgerPrintCore.printSources('report');
  assert.equal(viewerPrint.ledgerEntries.length,0,'auditor cannot print a previous admin report');
  assert.equal(d.getElementById('reportOutput').querySelector('table'),null);
  rt.write('currentSession',{role:'admin',userId:'admin'}); w.generateReport();
  rt.write('categories',[{id:'c',name:'Test',type:'income'},{id:'c2',name:'Test',type:'income'}]);
  rt.read('entries')[1].categoryId='c2';
  d.getElementById('reportGroupBy').value='category';
  w.generateReport();
  const categories=Array.from(d.querySelectorAll('#reportOutput .report-group-row'));
  assert.equal(categories.length,2,'same-name categories must not merge');
  assert.match(categories[0].textContent,/Test · c/);
  assert.match(categories[1].textContent,/Test · c2/);
  rt.write('loanForms',[{id:'pending-loan',status:'pending'}]);
  rt.read('entries').push({id:'pending-entry',partyId:'one',date:'2026-01-01',type:'expense',amount:500,categoryId:'c',loanFormId:'pending-loan'});
  w.eval('LOAN_CFG.excludePendingTotals = 1');
  d.getElementById('reportGroupBy').value='none';
  d.getElementById('reportShowDetails').checked=false;
  w.generateReport();
  assert.match(d.querySelector('#reportOutput .report-summary-row').textContent,/₹1,000/);
  assert.doesNotMatch(d.querySelector('#reportOutput .report-summary-row').textContent,/₹500/,'pending loan is excluded from totals');
  d.getElementById('reportDatePreset').value='custom';
  d.getElementById('reportStartDate').value='2026-02-02';
  d.getElementById('reportEndDate').value='2026-01-01';
  w.generateReport();
  assert.equal(w.__aymReportPrintEntries.length,0,'invalid date must not print a stale report');
  assert.equal(w.LedgerPrintCore.printSources('report').ledgerEntries.length,0);
  d.getElementById('reportStartDate').value='2026-01-01';
  d.getElementById('reportEndDate').value='2026-01-01';
  w.generateReport();
  assert.equal(w.__aymReportPrintEntries.length,3,'custom date endpoints are inclusive');
  d.getElementById('reportStartDate').value='2026-01-02';
  d.getElementById('reportEndDate').value='2026-01-03';
  w.generateReport();
  assert.equal(w.__aymReportPrintEntries.length,0,'date range excludes other entries');
  assert.ok(reportInlineActions.classList.contains('is-hidden'));
  assert.equal(d.getElementById('reportOutput').querySelector('table'),null);
  d.getElementById('reportDatePreset').value='all'; w.generateReport();
  /* A legacy duplicate has distinct entry/form/record IDs and only the older
     loan is voided. It is physically purged, never shown in history, while
     the distinct active copy and its totals survive. */
  rt.write('parties',[{id:'p1',name:'Member'}]);
  rt.write('categories',[{id:'income',name:'Income',type:'income'},{id:'loan',name:'Loan',type:'expense'}]);
  rt.write('loanForms',[
    {id:'void-form',cloudFormId:'11111111-1111-4111-8111-111111111111',status:'accepted',moduleRecordId:'void-record',entryId:'void-entry',voided:true},
    {id:'active-form',cloudFormId:'11111111-1111-4111-8111-111111111111',status:'accepted',moduleRecordId:'active-record',entryId:'active-entry'}
  ]);
  rt.write('moduleRecords',[
    {id:'void-record',loanFormId:'void-form',partyId:'p1',amount:10000,voided:true,status:'void'},
    {id:'active-record',loanFormId:'active-form',partyId:'p1',amount:10000}
  ]);
  rt.write('entries',[
    {id:'income-entry',partyId:'p1',categoryId:'income',date:'2026-01-01',type:'income',amount:29800},
    {id:'void-entry',partyId:'p1',categoryId:'loan',date:'2026-01-01',type:'expense',amount:10000,loanFormId:'void-form',linkedRecordId:'void-record',voucherNo:'AYM-0003'},
    {id:'active-entry',partyId:'p1',categoryId:'loan',date:'2026-01-01',type:'expense',amount:10000,loanFormId:'active-form',linkedRecordId:'active-record',voucherNo:'AYM-0003'}
  ]);
  w.eval("LOAN_CFG.excludePendingTotals=0; activeFilters.startDate=''; activeFilters.endDate=''; activeFilters.partyName=''; activeFilters.accountType='all'; activeFilters.categories.clear();");
  d.getElementById('reportGroupBy').value='none';
  d.getElementById('reportShowDetails').checked=true;
  w.generateReport();
  const voidReport=d.querySelector('#reportOutput .report-all-details');
  assert.ok(voidReport && !voidReport.textContent.includes('Void'),'void must not stay visible in report details');
  assert.match(voidReport.textContent,/Expense: ₹10,000/);
  assert.match(voidReport.textContent,/Net: ₹19,800/);
  assert.doesNotMatch(voidReport.textContent,/Expense: ₹20,000/);
  assert.equal(w.__aymReportPrintEntries.length,2,'void row must not reach report data');
  w.aymPurgeLocalLoanData();
  assert.equal(rt.read('entries').length,2); assert.equal(rt.read('loanForms').length,1); assert.equal(rt.read('moduleRecords').length,1);
  w.updateDashboard(); await wait(450);
  assert.match(d.getElementById('totalIncome').textContent,/29,800/);
  assert.match(d.getElementById('totalExpense').textContent,/10,000/);
  assert.match(d.getElementById('netBalance').textContent,/19,800/);
  w.viewEntryDetail('void-entry');
  assert.equal(w.__aymCurrentEntryForPrint,null,'deleted entry must not open');
  assert.ok(d.getElementById('viewEntryModal').classList.contains('is-hidden'));
  w.closeViewEntry();
  const printRoot=w.LedgerPrintCore.buildPrintRoot(w.LedgerPrintCore.printSources('report'));
  assert.match(printRoot.querySelector('.ledger-print-totals').textContent,/19,800/);
  assert.doesNotMatch(printRoot.querySelector('.ledger-print-totals').textContent,/20,000/);
  w.doLogout();
  assert.equal(w.__aymReportPrintEntries,null);
  assert.equal(d.getElementById('reportOutput').querySelector('table'),null,'logout clears report DOM');
  const logoutEmpty=d.querySelector('#reportOutput .report-generator-empty');
  assert.ok(logoutEmpty && !logoutEmpty.hasAttribute('style') && logoutEmpty.querySelector('.report-generator-empty__icon'));
  console.log('PASS: report CSV formula protection, party scoping and logout cleanup');
 }finally{w.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
