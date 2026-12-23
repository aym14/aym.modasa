'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const html = fs.readFileSync('index.html', 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync('modules/registry.js', 'utf8') + '</script>');
const pageCss = html + '\n' + fs.readdirSync('site/modules').filter(f => f.endsWith('.css')).map(f => fs.readFileSync('site/modules/' + f, 'utf8')).join('\n');
function body(start, end) { return html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start))); }
const filter = body('LedgerFeatures.entries.getFiltered = function', 'LedgerFeatures.entries.renderAdminTableHead');
assert.ok(filter.includes('ff.partyName && !isParty()'));
assert.ok(filter.includes('pid ? arr.filter(e => e.partyId === pid) : []'));
const search = body('LedgerFeatures.settings.onPartySearchInput = function', 'LedgerFeatures.settings.toggleCategoryDropdown');
assert.ok(search.includes('if (isParty()) return'));
/* renderCards moved out of index.html into modules/aym123.js (monolith
   extraction slice 3): slice it there, and assert the wiring too so a missing
   script tag cannot pass just because the file still exists. */
assert.match(pageCss, /<script id="aym123-js" src="\.\/modules\/aym123\.js">/);
const aym123 = fs.readFileSync('modules/aym123.js', 'utf8');
function bodyIn(src, start, end) { const i = src.indexOf(start); return src.slice(i, src.indexOf(end, i)); }
const cards = bodyIn(aym123, 'function renderCards(){', 'var cardTimer=0;');
assert.ok(cards.includes("!isParty()"));
assert.ok(cards.includes('esc(e.id)') && cards.includes('esc(nm)') && cards.includes('esc(sub)'));
assert.ok(html.includes('id="categoryMultiBtn" role="button" tabindex="0"'));
assert.ok(html.includes('class="multi-select-dropdown is-hidden" id="categoryDropdown"'));
assert.match(pageCss, /const sep = ' <span class="category-summary-separator">\/<\/span> ';/);
assert.match(pageCss, /\.category-summary-separator\s*\{\s*color:\s*var\(--gray-400\)\s*\}/);
assert.match(pageCss, /' <span class="badge pending-loan-entry-badge">⏳ Pending<\/span>'/);
assert.match(pageCss, /\.pending-loan-entry-badge\s*\{\s*background:\s*#FFF3E0;\s*color:\s*#E65100;\s*border:\s*1px solid #E65100;\s*font-size:\s*\.5rem;\s*white-space:\s*nowrap\s*\}/);
assert.doesNotMatch(html, /pending-loan-entry-badge[^>]*style=/);
assert.match(pageCss, /class="btn btn-primary btn-sm entry-module-penalty-open" data-aym-click="07c80813"/);
assert.match(pageCss, /id="entryPenaltyInfo-\$\{idx\}" class="entry-module-penalty-info" aria-live="polite"/);
assert.match(pageCss, /class="entry-module-penalty-fixed-target">\$\{esc\(\(penaltyOptions\.find/);
for (const [className, rule] of [
  ['entry-module-penalty-fixed-target', /\.entry-module-penalty-fixed-target\s*\{\s*margin-top:\s*6px;\s*font-size:\s*\.75rem\s*\}/],
  ['entry-module-penalty-open', /\.entry-module-penalty-open\s*\{\s*display:\s*block;\s*margin-top:\s*6px\s*\}/],
  ['entry-module-penalty-info', /\.entry-module-penalty-info\s*\{\s*font-size:\s*\.75rem;\s*margin-top:\s*6px;\s*overflow-wrap:\s*anywhere\s*\}/],
  ['entry-module-penalty-overage', /\.entry-module-penalty-overage\s*\{\s*color:\s*var\(--expense\)\s*\}/],
  ['entry-module-penalty-help', /\.entry-module-penalty-help\s*\{\s*font-size:\s*\.7rem;\s*margin-top:\s*4px\s*\}/]
]) { assert.ok(pageCss.includes(className)); assert.match(pageCss, rule); }
assert.doesNotMatch(html, /entry-module-penalty-[\w-]+[^>]*style=/);
assert.equal((html.match(/class="entry-module-given-summary"/g)||[]).length,2);
assert.equal((html.match(/class="entry-module-given-summary-title"/g)||[]).length,2);
assert.equal((html.match(/class="entry-module-given-summary-amount"/g)||[]).length,2);
assert.match(pageCss, /class="loan-plan-select entry-module-loan-plan-select" data-row-idx="\$\{idx\}"/);
assert.match(pageCss, /class="entry-module-given-summary-note entry-module-given-summary-note--plan">\$\{planInfo\}<\/div>/);
for (const [className, rule] of [
  ['entry-module-given-summary', /\.entry-module-given-summary\s*\{\s*margin-bottom:\s*8px;\s*padding-bottom:\s*6px;\s*border-bottom:\s*1px dashed rgba\(201,168,76,\.4\)\s*\}/],
  ['entry-module-given-summary-title', /\.entry-module-given-summary-title\s*\{\s*color:\s*var\(--expense\)\s*\}/],
  ['entry-module-given-summary-amount', /\.entry-module-given-summary-amount\s*\{\s*float:\s*right;\s*font-family:\s*var\(--font-mono\);\s*font-weight:\s*700;\s*color:\s*var\(--expense\)\s*\}/],
  ['entry-module-loan-plan-select', /\.entry-module-loan-plan-select\s*\{\s*margin-top:\s*5px;\s*font-size:\s*\.72rem;\s*min-height:\s*32px;\s*width:\s*100%\s*\}/],
  ['entry-module-given-summary-note', /\.entry-module-given-summary-note\s*\{\s*font-size:\s*\.65rem;\s*color:\s*var\(--gray-600\);\s*margin-top:\s*3px\s*\}/]
]) { assert.ok(pageCss.includes(className)); assert.match(pageCss, rule); }
assert.doesNotMatch(html, /entry-module-(?:given-summary|loan-plan-select)[\w-]*[^>]*style=/);
assert.equal((html.match(/class="entry-module-warning"/g)||[]).length,2);
assert.match(pageCss, /\.entry-module-warning\s*\{\s*color:\s*var\(--expense\);\s*margin-bottom:\s*8px\s*\}/);
assert.doesNotMatch(html, /entry-module-warning[^>]*style=/);
assert.equal((html.match(/class="entry-module-recovery-summary"/g)||[]).length,2);
assert.match(pageCss, /class="entry-module-recovery-title">📥 \$\{esc\(recoveryModule\.name\)\}<\/b>/);
assert.match(pageCss, /class="entry-module-recovery-amount">₹\$\{fmtAmt\(amt\)\}<\/span>/);
assert.match(pageCss, /class="entry-module-recovery-result--\$\{willClose \? 'closed' : 'open'\}"/);
assert.match(pageCss, /class="module-select entry-module-recovery-select" data-row-idx="\$\{idx\}"/);
for (const [className, rule] of [
  ['entry-module-recovery-summary', /\.entry-module-recovery-summary\s*\{\s*margin-bottom:\s*8px\s*\}/],
  ['entry-module-recovery-title', /\.entry-module-recovery-title\s*\{\s*color:\s*var\(--income\)\s*\}/],
  ['entry-module-recovery-amount', /\.entry-module-recovery-amount\s*\{\s*float:\s*right;\s*font-weight:\s*700;\s*color:\s*var\(--income\);\s*font-family:\s*var\(--font-mono\)\s*\}/],
  ['entry-module-recovery-details', /\.entry-module-recovery-details\s*\{\s*font-size:\s*\.65rem;\s*color:\s*var\(--gray-600\);\s*margin-top:\s*3px;\s*font-family:\s*var\(--font-mono\)\s*\}/],
  ['entry-module-recovery-result--closed', /\.entry-module-recovery-result--closed\s*\{\s*color:\s*var\(--income\)\s*\}/],
  ['entry-module-recovery-result--open', /\.entry-module-recovery-result--open\s*\{\s*color:\s*var\(--expense\)\s*\}/],
  ['entry-module-recovery-select', /\.entry-module-recovery-select\s*\{\s*margin-top:\s*5px;\s*font-size:\s*\.72rem;\s*min-height:\s*32px\s*\}/]
]) { assert.ok(pageCss.includes(className)); assert.match(pageCss, rule); }
assert.doesNotMatch(html, /entry-module-recovery-[\w-]+[^>]*style=/);
assert.match(pageCss, /class="input-with-btn entry-party-input-actions"><input type="text" id="entryPartyInput" class="entry-party-name-input"[^>]*required>/);
assert.match(pageCss, /class="btn btn-sm entry-party-qr-button"[^>]*data-aym-click="6ed27a53"/);
assert.match(pageCss, /class="btn btn-sm btn-primary entry-party-add-button" data-aym-click="e5e29896"/);
assert.match(pageCss, /\.entry-party-input-actions\s*\{\s*display:\s*flex;\s*gap:\s*4px;\s*align-items:\s*center\s*\}/);
assert.match(pageCss, /\.entry-party-name-input\s*\{\s*flex:\s*1\s*\}/);
assert.match(pageCss, /\.entry-party-qr-button,\s*\.entry-party-add-button\s*\{[^}]*min-width:\s*auto;[^}]*padding:\s*0 8px;[^}]*font-size:\s*\.6rem/s);
assert.match(pageCss, /\.entry-party-qr-button\s*\{\s*color:\s*var\(--navy\);\s*border-color:\s*var\(--gray-300\)\s*\}/);
assert.match(pageCss, /<span class="date-filter-category-chevron"><i class="fas fa-chevron-down"><\/i><\/span>/);
assert.match(pageCss, /\.date-filter-category-chevron\s*\{\s*font-size:\s*\.6rem\s*\}/);
assert.match(pageCss, /class="btn btn-ghost btn-sm entries-clear-filters-button" data-aym-click="71104281"/);
assert.match(pageCss, /\.entries-clear-filters-button\s*\{[^}]*color:\s*var\(--gray-600\);[^}]*border-color:\s*var\(--gray-200\);[^}]*flex-shrink:\s*0/s);
assert.match(pageCss, /badges \+= ` <span class="badge badge-expense party-group-outstanding-badge">/);
assert.match(pageCss, /badges \+= ` <span class="badge party-group-penalty-badge">/);
assert.match(pageCss, /\.party-group-outstanding-badge\s*\{\s*font-size:\s*\.5rem;\s*margin-left:\s*4px\s*\}/);
assert.match(pageCss, /\.party-group-penalty-badge\s*\{[^}]*font-size:\s*\.5rem;[^}]*margin-left:\s*4px;[^}]*background:\s*#FFF3E0;[^}]*color:\s*#E65100;[^}]*border:\s*1px solid #E65100/s);
assert.ok(html.includes('detailTr.innerHTML = `<td colspan="4" class="detail-row-cell"><div class="detail-row-scroll">'));
assert.ok(html.includes('<tr class="detail-row-entry" data-aym-click="cfa142e8"'));
assert.doesNotMatch(html, /detail-row-(?:cell|scroll|entry)[^>]*style=/);
assert.match(pageCss, /\.detail-row-cell\s*\{\s*padding:\s*0\s*\}/);
assert.match(pageCss, /\.detail-row-scroll\s*\{\s*max-height:\s*180px;\s*overflow-y:\s*auto;\s*margin:\s*3px 0\s*\}/);
assert.match(pageCss, /\.detail-row-entry\s*\{\s*cursor:\s*pointer\s*\}/);
assert.doesNotMatch(html, /id="categoryDropdown"[^>]*style=/);
const categoryDropdown = body('LedgerFeatures.settings.toggleCategoryDropdown = function', 'LedgerFeatures.settings.renderCategoryMultiDropdown');
assert.ok(categoryDropdown.includes("dd.classList.toggle('is-hidden', open)"));
assert.doesNotMatch(categoryDropdown, /\.style\.display/);
assert.ok(html.includes("dd.classList.add('is-hidden')"));
assert.match(pageCss, /class="btn btn-ghost entry-cancel-edit-button is-hidden" id="cancelEditBtn"/);
assert.match(pageCss, /\.entry-cancel-edit-button\s*\{\s*color:var\(--gray-600\);border-color:var\(--gray-200\)\s*\}/);
assert.match(pageCss, /<span class="entry-multiple-lines-hint">\(Multiple lines = split entries\)<\/span>/);
assert.match(pageCss, /\.entry-multiple-lines-hint\s*\{[^}]*font-weight:\s*400;[^}]*font-size:\s*clamp\(\.5rem,\.7vw,\.6rem\);[^}]*color:\s*var\(--gray-500\)/s);
assert.match(pageCss, /<span class="entry-modal-footer-submit-hint"><i class="fas fa-pen"><\/i> Fill all fields &amp; submit<\/span>/);
assert.match(pageCss, /\.entry-modal-footer-submit-hint\s*\{\s*margin-left:\s*auto\s*\}/);
assert.match(pageCss, /class="entry-category-row-actions"><button type="button" class="btn-add-row" data-aym-click="ccec52cf"/);
assert.match(pageCss, /\.entry-category-row-actions\s*\{[^}]*display:\s*flex;[^}]*align-items:\s*center;[^}]*gap:\s*8px;[^}]*margin-top:\s*5px;[^}]*flex-wrap:\s*wrap/s);
assert.match(pageCss, /class="btn btn-sm entry-add-category-button" data-aym-click="b6be7a98"/);
assert.match(pageCss, /\.entry-add-category-button\s*\{[^}]*border:\s*1px dashed var\(--gray-300\);[^}]*background:\s*var\(--gray-50\);[^}]*color:\s*var\(--navy\);[^}]*font-size:\s*clamp\(\.5rem,\.7vw,\.6rem\)/s);
const resetEntryForm = body('LedgerFeatures.shell.resetForm = function', 'LedgerFeatures.shell.populateForm');
assert.ok(resetEntryForm.includes("$('#cancelEditBtn').classList.add('is-hidden')"));
const populateEntryForm = body('LedgerFeatures.shell.populateForm = function', 'LedgerFeatures.shell.cancelEdit = function');
assert.ok(populateEntryForm.includes("$('#cancelEditBtn').classList.remove('is-hidden')"));
/* The Excel/CSV importer moved out of index.html into
   modules/excel-import-js.js (monolith extraction slice 6): assert the
   wiring, then slice the module source. CSS checks below stay on html. */
assert.match(pageCss, /<script id="excel-import-js" src="\.\/modules\/excel-import-js\.js">/);
const excelSource = fs.readFileSync('modules/excel-import-js.js', 'utf8');
const excelImport = bodyIn(excelSource, 'function handleFile(file) {', 'function renderPreview() {');
assert.ok(excelImport.includes('class="aym-excel-import-loading"'));
assert.ok(excelImport.includes('class="aym-excel-import-error"'));
assert.doesNotMatch(excelImport, /style=/);
assert.match(pageCss, /\.aym-excel-import-loading\s*\{[^}]*font-size:\s*\.8rem;[^}]*color:\s*#5b6b68;[^}]*margin:\s*8px 0/s);
assert.match(pageCss, /\.aym-excel-import-error\s*\{[^}]*background:\s*#FDECEC;[^}]*border:\s*1px solid #E7B4B4;[^}]*border-radius:\s*10px;[^}]*padding:\s*10px 12px;[^}]*color:\s*#9B2C2C;[^}]*font-size:\s*\.8rem/s);
const excelPreview = bodyIn(excelSource, 'function renderPreview() {', 'function fmt(n) {');
assert.ok(excelPreview.includes('class="aym-excel-import-summary"'));
for (const state of ['valid','skipped','totals']) assert.ok(excelPreview.includes('aym-excel-import-chip--' + state));
const excelPreviewSummary = excelPreview.slice(excelPreview.indexOf('var head ='), excelPreview.indexOf('var rowsHtml ='));
assert.doesNotMatch(excelPreviewSummary,/style=/);
assert.match(pageCss, /#aymExcelPreview \.aym-excel-import-summary\s*\{\s*display:flex;\s*gap:8px;\s*flex-wrap:wrap;\s*align-items:center;\s*margin:10px 0 8px;\s*\}/);
assert.match(pageCss, /#aymExcelPreview \.aym-excel-import-chip\s*\{\s*border-radius:999px;\s*padding:5px 11px;\s*font-size:\.74rem;\s*\}/);
assert.match(pageCss, /#aymExcelPreview \.aym-excel-import-chip--valid\s*\{\s*background:#E4F2EE;\s*color:#0A5A51;\s*font-weight:800;\s*\}/);
assert.match(pageCss, /#aymExcelPreview \.aym-excel-import-chip--skipped\s*\{\s*background:#FFF3E0;\s*color:#8A4B00;\s*font-weight:800;\s*\}/);
assert.match(pageCss, /#aymExcelPreview \.aym-excel-import-chip--totals\s*\{\s*background:#F1F5F3;\s*color:#33514B;\s*font-weight:700;\s*\}/);
const excelPreviewTable = excelPreview.slice(excelPreview.indexOf('(v.length ?'), excelPreview.indexOf('(v.length > 8 ?'));
const excelPreviewRows = excelPreview.slice(excelPreview.indexOf('var rowsHtml ='), excelPreview.indexOf('var skHtml ='));
assert.ok(excelPreviewTable.includes('class="aym-excel-preview-table-wrap"') && excelPreviewTable.includes('class="aym-excel-preview-table"'));
assert.ok(excelPreviewTable.includes('aym-excel-preview-head-row') && excelPreviewTable.includes('aym-excel-preview-heading--amount'));
assert.ok(excelPreviewRows.includes('aym-excel-preview-cell--date') && excelPreviewRows.includes('aym-excel-preview-cell--amount'));
assert.doesNotMatch(excelPreviewTable,/style=/);
assert.doesNotMatch(excelPreviewRows,/style=/);
assert.doesNotMatch(excelPreview,/style=/);
for (const className of ['aym-excel-preview-skipped-item','aym-excel-preview-more','aym-excel-preview-skipped-summary','aym-excel-preview-skipped-list','aym-excel-preview-actions','aym-excel-preview-skip-duplicates']) assert.ok(excelPreview.includes(className));
assert.match(pageCss, /#aymExcelPreview \.aym-excel-preview-actions\s*\{\s*display:flex;\s*gap:8px;\s*flex-wrap:wrap;\s*margin-top:12px;\s*\}/);
assert.match(pageCss, /#aymExcelPreview \.aym-excel-preview-skip-duplicates input\s*\{\s*width:16px;\s*height:16px;\s*\}/);
const excelImportResult = bodyIn(excelSource, 'window.aymExcelImport = function () {', 'window.aymExcelReset = function () {');
assert.ok(excelImportResult.includes('aym-excel-import-result--success') && excelImportResult.includes('aym-excel-import-result--failure'));
assert.doesNotMatch(excelImportResult,/style=/);
assert.match(pageCss, /\.aym-excel-import-result\s*\{\s*border-radius:10px;\s*padding:12px;\s*font-size:\.82rem;\s*\}/);
assert.match(pageCss, /\.aym-excel-import-result--success\s*\{\s*background:#EAF7F1;\s*border:1px solid #9AD4BC;\s*color:#0A5A51;\s*\}/);
assert.match(pageCss, /\.aym-excel-import-result--failure\s*\{\s*background:#FDECEC;\s*border:1px solid #E7B4B4;\s*color:#9B2C2C;\s*\}/);
assert.match(pageCss, /#aymExcelPreview \.aym-excel-preview-table-wrap\s*\{\s*overflow:auto;\s*border:1px solid #e3ebe7;\s*border-radius:10px;\s*\}/);
assert.match(pageCss, /#aymExcelPreview \.aym-excel-preview-table\s*\{\s*width:100%;\s*border-collapse:collapse;\s*font-size:\.74rem;\s*\}/);
assert.match(pageCss, /#aymExcelPreview \.aym-excel-preview-cell--amount\s*\{\s*text-align:right;\s*font-family:var\(--font-mono\);\s*\}/);
console.log('PASS: entry search permissions, missing party ID, escaped mobile cards and keyboard control');
