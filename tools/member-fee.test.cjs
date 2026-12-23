'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(__dirname, '..', 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
/* ns2026-topnav block moved into modules/ns2026-topnav-js.js (monolith
   extraction slice 19): assert the wiring, then check page + module — the
   same content set the single html source had. */
assert(html.includes('<script id="ns2026-topnav-js" src="./modules/ns2026-topnav-js.js"></script>'), 'ns2026-topnav module must stay wired into the page');
const tnSrc = html + '\n' + fs.readFileSync(path.join(__dirname, '..', 'site', 'modules', 'ns2026-topnav-js.js'), 'utf8');
/* The fee engine block moved into modules/aym-member-fee-engine.js (monolith
   extraction slice 12): assert the wiring, then read the module. feeSrc keeps
   the pre-extraction content set (page + engine) for the mixed CSS/JS checks. */
assert.ok(html.includes('<script id="aym-member-fee-engine" src="./modules/aym-member-fee-engine.js">'), 'fee engine module must stay wired into the page');
const feeEngine = fs.readFileSync(path.join(__dirname, '..', 'site', 'modules', 'aym-member-fee-engine.js'), 'utf8');
const feeSrc = html + '\n' + feeEngine + '\n' + fs.readdirSync(path.join(__dirname, '..', 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(path.join(__dirname, '..', 'site', 'modules', f), 'utf8')).join('\n');
assert.match(feeEngine, /wrap\.className = 'form-group is-hidden';[\s\S]*?function refreshEntryFeePanel\(\)[\s\S]*?wrap\.classList\.add\('is-hidden'\);[\s\S]*?wrap\.classList\.remove\('is-hidden'\);/);
assert.doesNotMatch(feeEngine, /entryMemberFeePanelWrap[\s\S]{0,500}?style\.display/);
const dueCardStart=feeEngine.indexOf('function renderLedgerDueCard() {');
const dueCardSource=feeEngine.slice(dueCardStart,feeEngine.indexOf('function renderPartyAccountsCardHtml(',dueCardStart));
assert(dueCardStart >= 0 && dueCardSource.includes("host.classList.add('is-hidden')") && dueCardSource.includes("host.classList.remove('is-hidden')"), 'ledger fee due card visibility must use the shared hidden class');
assert(!dueCardSource.includes('host.style.display'), 'ledger fee due card must not use inline display visibility');
const memberFeeViewStart = tnSrc.indexOf('function nsRenderMemberFee(){');
const memberFeeViewEnd = tnSrc.indexOf("if (typeof window.openCustomModule === 'function' && window.openCustomModule.__nsWrapped)", memberFeeViewStart);
const memberFeeView = tnSrc.slice(memberFeeViewStart, memberFeeViewEnd);
assert(memberFeeViewStart >= 0 && memberFeeViewEnd > memberFeeViewStart, 'member fee view renderer must exist');
assert(!memberFeeView.includes('.style.display'), 'member fee view visibility must use classes, not inline display styles');
assert(memberFeeView.includes('<div class="ns-fee-table-wrap"><table class="ns-fee-table">'), 'member fee table uses the named horizontal-scroll wrapper');
assert.match(feeSrc, /\.ns-fee-table-wrap\s*\{\s*overflow-x:\s*auto\s*\}/);
assert.match(feeSrc, /'<div class="aym-mf-allocation-note">ચાલુ મહિનો પહેલા, પછી સૌથી જૂના બાકી મહિનામાં જમા થશે\./);
assert.match(feeSrc, /\.aym-mf-allocation-note\s*\{\s*font-size:\s*\.68rem;\s*color:\s*#334155\s*\}/);
assert.doesNotMatch(feeSrc, /aym-mf-allocation-note[^>]*style=/);
assert.match(feeSrc, /class="aym-mf-annual-balance ' \+ \(yrDueAmt > 0 \? 'is-due' : 'is-clear'\)/);
assert.match(feeSrc, /class="aym-mf-selected-due"/);
assert.match(feeSrc, /class="aym-mf-grand-due"/);
assert.doesNotMatch(feeSrc, /style="color:' \+ \(yrDueAmt > 0/);
assert.doesNotMatch(feeSrc, /selectedInfo\.due > 0 \? '<span>' \+ escHtml\(mfT\('બાકી'\)\) \+ ': <b style=/);
assert.match(feeSrc, /\.aym-mf-annual-balance\.is-due\s*\{\s*color:#B91C1C\s*\}/);
assert.match(feeSrc, /\.aym-mf-annual-balance\.is-clear\s*\{\s*color:#047857\s*\}/);
assert.match(feeSrc, /\.aym-mf-selected-due,.aym-mf-grand-due\s*\{\s*color:#B91C1C\s*\}/);
assert.match(feeSrc, /class="aym-mf-pending-months"/);
assert.match(feeSrc, /class="amt aym-mf-pending-total ' \+ \(r\.totalDue > 0 \? 'is-due' : 'is-clear'\)/);
assert.doesNotMatch(feeSrc, /aym-mf-pending-(?:months|total)[^>]*style=/);
assert.match(feeSrc, /\.aym-mf-pending-months\s*\{\s*font-size:\.72rem\s*\}/);
assert.match(feeSrc, /\.aym-mf-pending-total\.is-due\s*\{\s*color:#B91C1C\s*\}/);
assert.match(feeSrc, /\.aym-mf-pending-total\.is-clear\s*\{\s*color:#166534\s*\}/);
assert.match(feeSrc, /class="aym-mf-rate-history-note"/);
assert.match(feeSrc, /id="aymMfNewAmt" class="aym-mf-rate-input"/);
assert.match(feeSrc, /class="aym-mf-rate-history-wrap"><table class="ns-fee-table">/);
assert.match(feeSrc, /\.aym-mf-rate-history-note\s*\{\s*margin:4px 0 8px;\s*color:#475569\s*\}/);
assert.match(feeSrc, /\.aym-mf-rate-input\s*\{\s*width:90px\s*\}/);
assert.match(feeSrc, /\.aym-mf-rate-history-wrap\s*\{\s*overflow-x:auto;\s*margin-top:10px\s*\}/);
assert.match(feeSrc, /class="aym-mf-icon-badge aym-mf-icon-badge--compact"/);
assert.match(feeSrc, /fa-calendar-alt aym-mf-picker-icon/);
assert.doesNotMatch(feeSrc, /aym-mf-icon-badge[^>]*style=|fa-calendar-alt" style="color:#0E7569/);
assert.match(feeSrc, /\.aym-mf-icon-badge--compact\s*\{\s*width:30px;\s*height:30px;\s*font-size:\.8rem\s*\}/);
assert.match(feeSrc, /\.aym-mf-picker-icon\s*\{\s*color:#0E7569\s*\}/);
assert.match(feeSrc, /class="aym-mf-progress-svg" viewBox="0 0 1000 6" preserveAspectRatio="none"><rect class="aym-mf-progress-paid" x="0" y="0" width="' \+ \(paidPct \* 10\) \+ '" height="6"><\/rect><rect class="aym-mf-progress-partial" x="' \+ \(paidPct \* 10\) \+ '" y="0" width="' \+ \(partialPct \* 10\) \+ '" height="6"><\/rect><\/svg>/);
assert.doesNotMatch(feeSrc, /aym-mf-progress-(?:paid|partial)[^\n]*style="width:/);
assert.match(feeSrc, /\.aym-mf-progress-svg\{display:block;width:100%;height:100%\}/);
assert.match(feeSrc, /\.aym-mf-progress-paid\{fill:#0E7569;/);
assert.match(feeSrc, /\.aym-mf-progress-partial\{fill:#D97706;/);
assert(memberFeeView.includes("panel.classList.add('is-hidden')") && memberFeeView.includes("panel.classList.remove('is-hidden')"), 'member fee panel visibility must use the shared hidden class');
assert(memberFeeView.includes("summary.classList.add('is-hidden')") && memberFeeView.includes("summary.classList.remove('is-hidden')"), 'member fee view must swap the summary using the shared hidden class');
assert(feeSrc.includes("feePanel && !feePanel.classList.contains('is-hidden') && getComputedStyle(feePanel).display !== 'none'") && !feeSrc.includes("feePanel.style.display !== 'none'"), 'language-change refresh must detect the member fee panel through class/computed visibility');
const marker = 'AYM Monthly Member Fee Allocation & Ledger Engine';
const idx = feeEngine.indexOf(marker);
assert(idx !== -1, 'AYM_MEMBER_FEE script block not found in modules/aym-member-fee-engine.js');
const code = feeEngine;

const storage = new Map();
const sandbox = {
  window: {},
  document: {
    readyState: 'complete',
    getElementById: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {}
  },
  localStorage: {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v))
  },
  MutationObserver: function () { this.observe = () => {}; },
  categories: [{ id: 'cat-fee', name: 'સભ્ય ફી', type: 'income' }],
  parties: [{ id: 'p1', name: 'રમેશભાઈ', feeStartMonth: '2025-01' }],
  entries: []
};
sandbox.window = sandbox;
vm.runInNewContext(code, sandbox);

const mf = sandbox.window.AYM_MEMBER_FEE;
assert(mf, 'window.AYM_MEMBER_FEE must be defined');

const plain = (x) => JSON.parse(JSON.stringify(x));

// 1. User's exact example:
// Jan-Mar 2025 paid (600), Apr-Jun unpaid (600), July 2025 pays 400
// -> 200 to July 2025, 200 to April 2025; May & June 2025 remain due (400)
const entries1 = [
  { id: 'e1', partyId: 'p1', categoryId: 'cat-fee', type: 'income', date: '2025-01-10', amount: 200 },
  { id: 'e2', partyId: 'p1', categoryId: 'cat-fee', type: 'income', date: '2025-02-10', amount: 200 },
  { id: 'e3', partyId: 'p1', categoryId: 'cat-fee', type: 'income', date: '2025-03-10', amount: 200 }
];
const beforeJuly = mf.computePartyFeeLedger('p1', { entries: entries1, asOfMonth: '2025-06' });
assert.strictEqual(beforeJuly.totalDue, 600, 'Apr-Jun due should be 600');
assert.deepStrictEqual(plain(beforeJuly.dueMonths.map(d => d.month)), ['2025-04', '2025-05', '2025-06']);

const julyAllocs = mf.autoAllocatePayment(400, '2025-07', beforeJuly.startMonth, beforeJuly.paidByMonth, beforeJuly.rateFn);
assert.deepStrictEqual(plain(julyAllocs), [
  { month: '2025-04', amount: 200 },
  { month: '2025-07', amount: 200 }
], 'July 400 payment must allocate 200 to April 2025 and 200 to July 2025');

entries1.push({ id: 'e4', partyId: 'p1', categoryId: 'cat-fee', type: 'income', date: '2025-07-05', amount: 400, feeAllocations: julyAllocs });
const afterJuly = mf.computePartyFeeLedger('p1', { entries: entries1, asOfMonth: '2025-07' });
assert.strictEqual(afterJuly.totalDue, 400, 'Remaining due should be 400');
assert.deepStrictEqual(plain(afterJuly.dueMonths.map(d => d.month)), ['2025-05', '2025-06'], 'Only May and June 2025 should remain due');

// 2. Partial payment: 300 in July -> 200 to July, 100 to April (100 partial due)
const partialAllocs = mf.autoAllocatePayment(300, '2025-07', beforeJuly.startMonth, beforeJuly.paidByMonth, beforeJuly.rateFn);
assert.deepStrictEqual(plain(partialAllocs), [
  { month: '2025-04', amount: 100 },
  { month: '2025-07', amount: 200 }
]);

// 3. Advance payment: 600 when Jan-Jun all paid -> Jul, Aug, Sep
const paidAll = { '2025-01': 200, '2025-02': 200, '2025-03': 200, '2025-04': 200, '2025-05': 200, '2025-06': 200 };
const advAllocs = mf.autoAllocatePayment(600, '2025-07', '2025-01', paidAll, () => 200);
assert.deepStrictEqual(plain(advAllocs), [
  { month: '2025-07', amount: 200 },
  { month: '2025-08', amount: 200 },
  { month: '2025-09', amount: 200 }
]);

// 4. Manual override: user picks May + July instead of April + July
const manualAllocs = mf.allocateToSelectedMonths(400, ['2025-05', '2025-07'], beforeJuly.paidByMonth, beforeJuly.rateFn);
assert.deepStrictEqual(plain(manualAllocs), [
  { month: '2025-05', amount: 200 },
  { month: '2025-07', amount: 200 }
]);

// 5. Rate history: 200 until 2025-06, 300 from 2025-07
const cfg = { defaultRate: 300, rateHistory: [{ fromMonth: '2000-01', amount: 200 }, { fromMonth: '2025-07', amount: 300 }] };
assert.strictEqual(mf.getRateForMonth('2025-06', null, cfg), 200);
assert.strictEqual(mf.getRateForMonth('2025-07', null, cfg), 300);

// 6. Redesigned card UI: no duplicate due chip row, no 3D emoji dots, cross-year jump, partial paid/rate, current month highlight, flat CSS legend counts
const uiEntries = [
  { id: 'u1', partyId: 'p1', categoryId: 'cat-fee', type: 'income', date: '2026-01-10', voucherNo: 'V10', description: 'જાન્યુ ફી', amount: 200, feeAllocations: [{ month: '2026-01', amount: 200 }] },
  { id: 'u2', partyId: 'p1', categoryId: 'cat-fee', type: 'income', date: '2026-02-12', voucherNo: 'V11', description: 'ફેબ્રુ અધૂરી', amount: 100, feeAllocations: [{ month: '2026-02', amount: 100 }] }
];
const uiLedger = mf.computePartyFeeLedger('p1', { entries: uiEntries, asOfMonth: '2026-03' });
const cardGu = mf.buildPartyFeeCardHtml(uiLedger, 2025, { scope: 'module' });
assert(!cardGu.includes('aym-mf-due-list'), 'duplicate 12-chip due row must stay removed');
assert(!/[🟢🔴🟡🔵]/.test(cardGu), 'must use flat CSS legend dots instead of 3D emojis');
assert(cardGu.includes('data-mf-year-set="2024"') && cardGu.includes('નાણાકીય વર્ષ 2024–25'), 'cross-year due jump groups months by financial year');
assert(cardGu.includes('₹100 / ₹200'), 'partial month must show paid / rate');
assert(cardGu.includes('is-current') && cardGu.includes('ચાલુ'), 'current month must be highlighted');
assert(cardGu.includes('જમા (1)') && cardGu.includes('અધૂરું (1)') && cardGu.includes('બાકી (10)'), 'legend counts must match the April–March financial year');
assert(cardGu.indexOf('data-mf-month="2025-04"') < cardGu.indexOf('data-mf-month="2026-01"'), 'financial-year months start in April and continue through March');

const fyLedger = mf.computePartyFeeLedger('p1', {
  asOfMonth: '2026-12',
  parties: [{ id: 'p1', name: 'A', feeStartMonth: '2026-04' }],
  entries: []
});
const fyCard = mf.buildPartyFeeCardHtml(fyLedger, 2026, { scope: 'module' });
assert(fyCard.includes('નાણાકીય વર્ષ 2026–27'), 'the selector labels the selected Indian financial year');
assert(fyCard.indexOf('data-mf-month="2026-04"') < fyCard.indexOf('data-mf-month="2026-12"') && fyCard.indexOf('data-mf-month="2026-12"') < fyCard.indexOf('data-mf-month="2027-01"') && fyCard.indexOf('data-mf-month="2027-03"') > fyCard.indexOf('data-mf-month="2027-01"'), 'FY 2026–27 displays Apr 2026 through Mar 2027 in order');
const priorFyCard = mf.buildPartyFeeCardHtml(fyLedger, 2025, { scope: 'module' });
assert(priorFyCard.includes('ચાલુ નાણાકીય વર્ષ') && priorFyCard.includes('data-mf-year-set="2026"'), 'the year control jumps directly to the current financial year');
assert.strictEqual(uiLedger.entriesByMonth['2026-01'][0].voucherNo, 'V10', 'entriesByMonth must retain voucher metadata');

// 7. Interactive month detail strip, year switcher & collapse toggle via handleScopedClick
const fakeEvt = (attrs) => ({
  target: {
    closest: (sel) => {
      const m = sel.match(/^\[([^=\]]+)(?:="([^"]+)")?\]$/);
      if (!m) return null;
      const key = m[1].replace(/^data-/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      if (!(key in attrs)) return null;
      if (m[2] !== undefined && attrs[key] !== m[2]) return null;
      return { dataset: attrs, disabled: false };
    }
  }
});
let rerendered = 0;
assert.strictEqual(mf.handleScopedClick(fakeEvt({ mfMonth: '2026-01', mfScope: 'module', mfParty: 'p1' }), () => { rerendered += 1; }), true);
assert.strictEqual(rerendered, 1, 'month tap triggers rerender');
const cardWithDetail = mf.buildPartyFeeCardHtml(uiLedger, 2025, { scope: 'module' });
assert(cardWithDetail.includes('aym-mf-detail') && cardWithDetail.includes('#V10'), 'selected month opens inline payment detail strip with voucher');
mf.handleScopedClick(fakeEvt({ mfAction: 'close-detail', mfScope: 'module', mfParty: 'p1' }), () => {});
assert(!mf.buildPartyFeeCardHtml(uiLedger, 2025, { scope: 'module' }).includes('aym-mf-detail '), 'closing detail hides inline strip');
mf.handleScopedClick(fakeEvt({ mfAction: 'toggle-collapse', mfScope: 'module' }), () => {});
assert(mf.buildPartyFeeCardHtml(uiLedger, 2025, { scope: 'module' }).includes('is-collapsed'), 'collapse toggle collapses body');
mf.handleScopedClick(fakeEvt({ mfAction: 'toggle-collapse', mfScope: 'module' }), () => {});

// 8. Option A placement: Party Home shows compact 1-line strip (no 12-month grid), Ledger module & Party Accounts modal host the full card
const makeEl = (id) => ({
  id: id || '',
  className: '',
  innerHTML: '',
  style: {},
  children: [],
  parentNode: null,
  querySelector: () => null,
  addEventListener: () => {},
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
  insertBefore(c) { c.parentNode = this; this.children.push(c); return c; }
});
const els = new Map();
const homeView = makeEl('viewPartyDashboard');
els.set('viewPartyDashboard', homeView);
sandbox.document.getElementById = (id) => els.get(id) || null;
sandbox.document.createElement = () => {
  const el = makeEl();
  return new Proxy(el, {
    set(t, k, v) { t[k] = v; if (k === 'id' && v) els.set(v, t); return true; }
  });
};
sandbox.entries = uiEntries;
sandbox.getCurrentPartyId = () => 'p1';
sandbox.isAdmin = () => false;
mf.renderPartyPortalCard();
const homeStrip = els.get('aymPartyPortalFeeCard');
assert(homeStrip, 'Party Home strip host mounted');
assert.strictEqual(homeStrip.className, 'aym-mf-home-strip', 'Party Home uses compact 1-line strip class');
assert(!homeStrip.innerHTML.includes('aym-mf-grid'), 'Party Home must NOT render heavy 12-month grid');
assert(homeStrip.innerHTML.includes('data-mf-action="open-fee-ledger"'), 'Party Home strip opens member-fee Ledger');

const partyModPanel = makeEl('nsMemberFeePanel');
partyModPanel.innerHTML = '<div class="orig">entries</div>';
mf.enhanceFeeModule(partyModPanel);
assert(partyModPanel.innerHTML.includes('aymModuleFeeCard') && partyModPanel.innerHTML.includes('aym-mf-grid'), 'Party sees full 12-month card inside સભ્ય ફી Ledger module');

sandbox.isAdmin = () => true;
const adminModPanel = makeEl('nsMemberFeePanel');
adminModPanel.innerHTML = '<div class="orig">entries</div>';
mf.enhanceFeeModule(adminModPanel);
assert(adminModPanel.innerHTML.includes('aymMfModPartyPick'), 'Admin gets Party picker inside સભ્ય ફી Ledger module');

const paCard = mf.renderPartyAccountsCardHtml('p1');
assert(paCard.includes('aym-mf-pa-host') && paCard.includes('aym-mf-grid'), 'Party Accounts Ledger modal renders full 12-month card');
assert(mf.isMemberFeeName('કુલ સભ્ય ફી') && mf.isMemberFeeName('Member Fee') && !mf.isMemberFeeName('લોન ખાતું'), 'isMemberFeeName matches member fee ledgers only');

// 9. Cloud config normalization/adoption & zero dead saveData() calls
const adopted = mf.adoptConfig({
  defaultRate: 250,
  rateHistory: [
    { fromMonth: '2026-06', amount: 250 },
    { fromMonth: '2000-01', amount: 200 },
    { fromMonth: 'bad', amount: 999 },
    { fromMonth: '2026-06', amount: 300 }
  ]
});
assert.deepStrictEqual(plain(adopted), {
  defaultRate: 250,
  rateHistory: [{ fromMonth: '2000-01', amount: 200 }, { fromMonth: '2026-06', amount: 300 }]
}, 'adoptConfig deduplicates, sorts, and drops invalid rate rows');
assert.deepStrictEqual(plain(mf.loadConfig()), plain(adopted), 'loadConfig reads back adopted cloud config');
assert(!/\bsaveData\s*\(/.test(code), 'AYM_MEMBER_FEE must use persistAll(), never nonexistent saveData()');
assert(html.includes('memberFeeConfig:'), 'cloud payload and backup export must include memberFeeConfig');
assert(html.includes('AYM_MEMBER_FEE.adoptConfig'), 'cloud apply, backup restore, and party projection must adopt memberFeeConfig');

// 10. EN & HI localization (zero Gujarati glyphs leaked in EN/HI cards)
let activeLang = 'en';
sandbox.aymGetLang = () => activeLang;
const cardEn = mf.buildPartyFeeCardHtml(uiLedger, 2025, { scope: 'pa', title: 'મારી માસિક સભ્ય ફી સ્થિતિ' });
assert(cardEn.includes('My Monthly Member Fee Status') && cardEn.includes('Jan') && cardEn.includes('Dec') && cardEn.includes('Paid (1)') && cardEn.includes('FY 2025–26'), 'EN card translates title, financial year, months, and legend');
assert(!/[\u0A80-\u0AFF]/.test(cardEn), 'EN card leaks zero Gujarati glyphs');
activeLang = 'hi';
const cardHi = mf.buildPartyFeeCardHtml(uiLedger, 2025, { scope: 'pa', title: 'મારી માસિક સભ્ય ફી સ્થિતિ' });
assert(cardHi.includes('मेरी मासिक सदस्य फीस स्थिति') && cardHi.includes('दिस') && cardHi.includes('वित्त वर्ष 2025–26'), 'HI card translates title, financial year, and months');
assert(!/[\u0A80-\u0AFF]/.test(cardHi), 'HI card leaks zero Gujarati glyphs');

// 11. Cloud Party SQL projection migration contract + entry remarks in detail strip
sandbox.aymGetLang = () => 'gu';
const remarksLedger = mf.computePartyFeeLedger('p1', {
  asOfMonth: '2026-02',
  parties: [{ id: 'p1', name: 'A', feeStartMonth: '2026-01' }],
  entries: [{ id: 'er1', partyId: 'p1', categoryId: 'cat-fee', type: 'income', amount: 200, date: '2026-01-09', voucherNo: 'R-9', remarks: 'રોકડ રસીદ' }]
});
assert.strictEqual(remarksLedger.entriesByMonth['2026-01'][0].description, 'રોકડ રસીદ', 'entriesByMonth reads entry remarks (falls back to description)');

const portalMigPath = path.join(__dirname, '..', 'supabase', 'migrations', '202612080002_aym_party_portal_fee_and_dob.sql');
assert(fs.existsSync(portalMigPath), 'Cloud Party portal fee/DOB migration must exist');
const portalMig = fs.readFileSync(portalMigPath, 'utf8');
assert(/create or replace function public\.aym_rebuild_party_portal\(\)/i.test(portalMig), 'migration replaces aym_rebuild_party_portal()');
assert(/security definer set search_path = ''/i.test(portalMig), 'trigger stays security definer with empty search_path');
assert(/revoke all on function public\.aym_rebuild_party_portal\(\) from public, anon, authenticated/i.test(portalMig), 'trigger execution revoked from public/anon/authenticated');
for (const key of ["'memberFeeConfig'", "'feeAllocations'", "'birthDate'", "'monthlyFee'", "'feeStartMonth'", 'સભ્યફી', 'memberfee', 'membershipfee']) {
  assert(portalMig.includes(key), 'portal projection migration must include ' + key);
}
assert(/limit 200/i.test(portalMig), 'rateHistory projection stays bounded');
assert(!/^\s*begin\s*;/im.test(portalMig) && !/^\s*commit\s*;/im.test(portalMig), 'migration omits outer BEGIN/COMMIT');

// Root and site mirror parity + wired into package.json
const rootHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace('<script id="registry" src="./modules/registry.js"></script>', () => '<script>' + fs.readFileSync(path.join(__dirname, '..', 'site', 'modules', 'registry.js'), 'utf8') + '</script>');
assert.strictEqual(rootHtml, html, 'index.html and site/index.html must be identical');
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
assert(String(pkg.scripts['test:all'] || pkg.scripts.test).includes('tools/member-fee.test.cjs'), 'package.json test script must run member-fee.test.cjs');

console.log('✓ member-fee.test.cjs: all 11 scenarios passed (allocation, UI redesign, detail strip + remarks, Option A Ledger placement, cloud config sync, EN/HI i18n, SQL portal projection)');
