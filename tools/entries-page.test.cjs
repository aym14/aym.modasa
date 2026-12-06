'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const html = fs.readFileSync('index.html', 'utf8');
function body(start, end) { return html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start))); }
const filter = body('LedgerFeatures.entries.getFiltered = function', 'LedgerFeatures.entries.renderAdminTableHead');
assert.ok(filter.includes('ff.partyName && !isParty()'));
assert.ok(filter.includes('pid ? arr.filter(e => e.partyId === pid) : []'));
const search = body('LedgerFeatures.settings.onPartySearchInput = function', 'LedgerFeatures.settings.toggleCategoryDropdown');
assert.ok(search.includes('if (isParty()) return'));
const cards = body('function renderCards(){', 'var cardTimer=0;');
assert.ok(cards.includes("!isParty()"));
assert.ok(cards.includes('esc(e.id)') && cards.includes('esc(nm)') && cards.includes('esc(sub)'));
assert.ok(html.includes('id="categoryMultiBtn" role="button" tabindex="0"'));
console.log('PASS: entry search permissions, missing party ID, escaped mobile cards and keyboard control');
