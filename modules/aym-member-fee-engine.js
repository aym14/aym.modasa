/* ============================================================================
   AYM Monthly Member Fee Allocation & Ledger Engine
   - Default ₹200/month with effective-date rate history & per-party overrides
   - Allocation rule: Current entry month first -> Oldest unpaid months -> Advance
   - Manual month override in New Entry
   - Party Ledger due card + 12-month status grid + Pending Fees report + Party Portal
   ============================================================================ */
(function () {
  'use strict';

  var STORAGE_KEY = 'aym_member_fee_config_v1';
  var GU_MONTHS = ['જાન્યુ', 'ફેબ્રુ', 'માર્ચ', 'એપ્રિલ', 'મે', 'જૂન', 'જુલાઈ', 'ઑગસ્ટ', 'સપ્ટે', 'ઑક્ટો', 'નવે', 'ડિસે'];
  var EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var HI_MONTHS = ['जन', 'फ़र', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुल', 'अग', 'सित', 'अक्टू', 'नव', 'दिस'];
  var MF_FALLBACK = {
    en: {
      'માસિક સભ્ય ફી સ્થિતિ': 'Monthly Member Fee Status',
      'મારી માસિક સભ્ય ફી સ્થિતિ': 'My Monthly Member Fee Status',
      'માસિક સભ્ય ફી': 'Monthly Member Fee',
      'માસિક ફી / શરૂઆત બદલો': 'Change monthly fee / start',
      'હિસાબમાં જુઓ': 'View in Ledger',
      'કુલ બાકી:': 'Total due:',
      'બધી ફી જમા ✓': 'All fees paid ✓',
      'દર:': 'Rate:',
      '/મહિનો': '/month',
      'શરૂઆત:': 'Start:',
      'મહિના': 'months',
      'અન્ય વર્ષ બાકી:': 'Other due years:',
      'જમા': 'Paid',
      'બાકી': 'Due',
      'અધૂરું': 'Partial',
      'એડવાન્સ': 'Advance',
      'લાગુ નહીં': 'N/A',
      'લેવામાં ન આવ્યું': 'Not collected',
      'લેવાયું નહીં': 'N/C',
      'આ મહિનો લેવામાં ન આવ્યો તરીકે નોંધો': 'Mark this month as not collected',
      'આ મહિનો સામાન્ય રાખો': 'Keep this month normal',
      'કારણ (વૈકલ્પિક)': 'Reason (optional)',
      'લેવામાં ન આવેલા મહિના': 'Not-collected months',
      'આ મહિનો લેવામાં ન આવ્યો — નોંધ છે, જમા નથી, બાકી નથી': 'This month was not collected — recorded, not deposited, not due',
      'આગળનો': 'Upcoming',
      'ચાલુ': 'Now',
      'આ વર્ષ': 'This year',
      'ચાલુ નાણાકીય વર્ષ': 'This financial year',
      'પાછલું નાણાકીય વર્ષ': 'Previous financial year',
      'આગળનું નાણાકીય વર્ષ': 'Next financial year',
      'ખોલો': 'Expand',
      'સંકોચો': 'Collapse',
      'વિગત ખોલો': 'Expand details',
      'વિગત સંકોચો': 'Collapse details',
      'વિગત બંધ કરો': 'Close details',
      'વિગત જોવા મહિના પર ક્લિક કરો': 'Tap a month for details',
      'મહિના એડવાન્સ જમા': 'months paid in advance',
      'આ વર્ષ માટે કોઈ બાકી મહિનો નથી': 'No due months for this year',
      'આ મહિનાની કોઈ ચુકવણી નોંધાયેલી નથી.': 'No payment recorded for this month.',
      'સભ્ય ફી': 'Member fee',
      'માસિક ફી કાર્ડ:': 'Monthly fee card:',
      '— સભ્ય પસંદ કરો —': '— Select party —',
      'કાર્ડ': 'Card',
      'બંધ': 'Hide',
      'બંધ કરો': 'Close'
    },
    hi: {
      'માસિક સભ્ય ફી સ્થિતિ': 'मासिक सदस्य फीस स्थिति',
      'મારી માસિક સભ્ય ફી સ્થિતિ': 'मेरी मासिक सदस्य फीस स्थिति',
      'માસિક સભ્ય ફી': 'मासिक सदस्य फीस',
      'માસિક ફી / શરૂઆત બદલો': 'मासिक फीस / शुरुआत बदलें',
      'હિસાબમાં જુઓ': 'हिसाब में देखें',
      'કુલ બાકી:': 'कुल बकाया:',
      'બધી ફી જમા ✓': 'सभी फीस जमा ✓',
      'દર:': 'दर:',
      '/મહિનો': '/माह',
      'શરૂઆત:': 'शुरुआत:',
      'મહિના': 'महीने',
      'અન્ય વર્ષ બાકી:': 'अन्य बकाया वर्ष:',
      'જમા': 'जमा',
      'બાકી': 'बकाया',
      'અધૂરું': 'आंशिक',
      'એડવાન્સ': 'एडवांस',
      'લાગુ નહીં': 'लागू नहीं',
      'લેવામાં ન આવ્યું': 'नहीं ली गई',
      'લેવાયું નહીં': 'एन/सी',
      'આ મહિનો લેવામાં ન આવ્યો તરીકે નોંધો': 'इस महीने को नहीं ली गई के रूप में नोट करें',
      'આ મહિનો સામાન્ય રાખો': 'इस महीने को सामान्य रखें',
      'કારણ (વૈકલ્પિક)': 'कारण (वैकल्पिक)',
      'આગળનો': 'आगामी',
      'ચાલુ': 'चालू',
      'આ વર્ષ': 'इस वर्ष',
      'ચાલુ નાણાકીય વર્ષ': 'वर्तमान वित्त वर्ष',
      'પાછલું નાણાકીય વર્ષ': 'पिछला वित्त वर्ष',
      'આગળનું નાણાકીય વર્ષ': 'अगला वित्त वर्ष',
      'ખોલો': 'खोलें',
      'સંકોચો': 'समेटें',
      'વિગત ખોલો': 'विवरण खोलें',
      'વિગત સંકોચો': 'विवरण समेटें',
      'વિગત બંધ કરો': 'विवरण बंद करें',
      'વિગત જોવા મહિના પર ક્લિક કરો': 'विवरण देखने के लिए महीने पर टैप करें',
      'મહિના એડવાન્સ જમા': 'महीने एडवांस जमा',
      'આ વર્ષ માટે કોઈ બાકી મહિનો નથી': 'इस वर्ष कोई बकाया महीना नहीं है',
      'આ મહિનાની કોઈ ચુકવણી નોંધાયેલી નથી.': 'इस महीने का कोई भुगतान दर्ज नहीं है।',
      'સભ્ય ફી': 'सदस्य फीस',
      'માસિક ફી કાર્ડ:': 'मासिक फीस कार्ड:',
      '— સભ્ય પસંદ કરો —': '— सदस्य चुनें —',
      'કાર્ડ': 'कार्ड',
      'બંધ': 'छिपाएँ',
      'બંધ કરો': 'बंद करें'
    }
  };
  function curLang() {
    try {
      var l = typeof window.aymGetLang === 'function' ? window.aymGetLang() : 'gu';
      return (l === 'en' || l === 'hi') ? l : 'gu';
    } catch (_) { return 'gu'; }
  }
  function monthName(idx) {
    var l = curLang();
    var arr = l === 'en' ? EN_MONTHS : (l === 'hi' ? HI_MONTHS : GU_MONTHS);
    return arr[idx] || GU_MONTHS[idx] || '';
  }
  function mfT(gu) {
    var l = curLang();
    if (l === 'gu') return gu;
    var fb = MF_FALLBACK[l] && MF_FALLBACK[l][gu];
    if (fb) return fb;
    try {
      if (typeof window.aymTranslate === 'function') {
        var tr = window.aymTranslate(gu);
        if (tr) return tr;
      }
    } catch (_) {}
    return gu;
  }
  var DEFAULT_RATE = 200;

  function financialYearStartYear(ym) {
    var value = isValidYM(ym) ? ym : currentYM();
    var year = parseInt(value.slice(0, 4), 10) || new Date().getFullYear();
    var month = parseInt(value.slice(5, 7), 10) || 1;
    return month >= 4 ? year : year - 1;
  }

  function formatFinancialYear(startYear) {
    var endShort = String((Number(startYear) + 1) % 100);
    if (endShort.length < 2) endShort = '0' + endShort;
    var range = String(startYear) + '–' + endShort;
    var lang = curLang();
    if (lang === 'en') return 'FY ' + range;
    if (lang === 'hi') return 'वित्त वर्ष ' + range;
    return 'નાણાકીય વર્ષ ' + range;
  }

  var currentFinancialYear = financialYearStartYear(currentYM());
  var uiState = {
    manualMonths: null, // null = auto mode, Array<string> = user customized months
    lastContextKey: '',
    ledgerYear: currentFinancialYear,
    portalYear: currentFinancialYear,
    moduleYear: currentFinancialYear,
    paYear: currentFinancialYear,
    modulePartyId: '',
    selectedMonth: Object.create(null),
    collapsed: Object.create(null),
    moduleTab: 'entries', // 'entries' | 'pending' | 'settings'
    pendingOnly: true
  };

  function toPaise(n) {
    var x = Number(n);
    if (!Number.isFinite(x)) return 0;
    return x >= 0 ? Math.floor(x * 100 + 0.5 + 1e-9) : -Math.floor(-x * 100 + 0.5 + 1e-9);
  }

  function round2(n) {
    return toPaise(n) / 100;
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmtAmtLocal(n) {
    return '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }

  function isValidYM(ym) {
    return typeof ym === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(ym);
  }

  function ymToInt(ym) {
    var parts = String(ym).split('-');
    return parseInt(parts[0], 10) * 12 + (parseInt(parts[1], 10) - 1);
  }

  function intToYM(n) {
    var y = Math.floor(n / 12);
    var m = (n % 12) + 1;
    return String(y) + '-' + (m < 10 ? '0' + m : String(m));
  }

  function currentYM() {
    var d = new Date();
    var m = d.getMonth() + 1;
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : String(m));
  }

  function fmtYM(ym) {
    if (!isValidYM(ym)) return String(ym || '');
    var parts = ym.split('-');
    var mIdx = parseInt(parts[1], 10) - 1;
    return (monthName(mIdx) || parts[1]) + '-' + parts[0];
  }

  function normalizeConfig(parsed) {
    var rate = round2(parsed && parsed.defaultRate);
    if (!(rate > 0)) rate = DEFAULT_RATE;
    var dedup = Object.create(null);
    if (Array.isArray(parsed && parsed.rateHistory)) {
      parsed.rateHistory.forEach(function (r) {
        if (r && isValidYM(r.fromMonth) && Number(r.amount) > 0) {
          dedup[r.fromMonth] = round2(r.amount);
        }
      });
    }
    var hist = Object.keys(dedup).sort().map(function (fm) {
      return { fromMonth: fm, amount: dedup[fm] };
    });
    if (!hist.length) hist = [{ fromMonth: '2000-01', amount: rate }];
    return { defaultRate: rate, rateHistory: hist };
  }

  function loadConfig() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return normalizeConfig(null);
      return normalizeConfig(JSON.parse(raw));
    } catch (e) {
      return normalizeConfig(null);
    }
  }

  function saveConfig(cfg) {
    var clean = normalizeConfig(cfg);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch (e) {}
    return clean;
  }

  function adoptConfig(raw) {
    if (!raw || typeof raw !== 'object') return false;
    var clean = saveConfig(raw);
    try {
      renderLedgerDueCard();
      renderPartyPortalCard();
    } catch (_) {}
    return clean;
  }

  function getRateForMonth(ym, party, cfg) {
    if (party && Number(party.monthlyFee) > 0) return Number(party.monthlyFee);
    var c = cfg || loadConfig();
    var rate = c.defaultRate || DEFAULT_RATE;
    var hist = c.rateHistory || [];
    for (var i = 0; i < hist.length; i++) {
      if (hist[i].fromMonth <= ym) rate = Number(hist[i].amount);
    }
    return rate > 0 ? rate : DEFAULT_RATE;
  }

  function isMemberFeeName(name) {
    var n = String(name || '').toLowerCase().replace(/\s+/g, '');
    return n.indexOf('સભ્યફી') !== -1 || n.indexOf('memberfee') !== -1 || n.indexOf('membershipfee') !== -1;
  }

  function isMemberFeeCategory(categoryId) {
    if (!categoryId || typeof categories === 'undefined' || !Array.isArray(categories)) return false;
    var cat = categories.find(function (c) { return c && c.id === categoryId; });
    if (!cat || cat.type !== 'income') return false;
    return isMemberFeeName(cat.name);
  }

  function openMemberFeeLedger(partyId) {
    try {
      if (typeof customModules !== 'undefined' && Array.isArray(customModules)) {
        var mod = customModules.find(function (x) { return x && !x.isLoanModule && isMemberFeeName(x.name); });
        if (mod && mod.id) {
          uiState.moduleTab = 'entries';
          if (typeof sidebarAction === 'function') { sidebarAction('module:' + mod.id); return true; }
          if (typeof window.openCustomModule === 'function') { window.openCustomModule(mod.id); return true; }
        }
      }
      if (typeof window.openPartyAccounts === 'function') {
        var feeCat = (typeof categories !== 'undefined' && Array.isArray(categories))
          ? categories.find(function (c) { return c && c.type === 'income' && isMemberFeeName(c.name); })
          : null;
        window.openPartyAccounts(partyId || undefined, feeCat ? ('cat:' + feeCat.id) : undefined);
        return true;
      }
    } catch (_) {}
    return false;
  }

  function getPartyStartMonth(party, partyFeeEntries) {
    if (party && isValidYM(party.feeStartMonth)) return party.feeStartMonth;
    var earliest = null;
    (partyFeeEntries || []).forEach(function (e) {
      var d = e && e.date ? String(e.date).slice(0, 7) : '';
      if (isValidYM(d) && (!earliest || d < earliest)) earliest = d;
      if (Array.isArray(e && e.feeAllocations)) {
        e.feeAllocations.forEach(function (a) {
          if (a && isValidYM(a.month) && (!earliest || a.month < earliest)) earliest = a.month;
        });
      }
    });
    if (earliest) return earliest;
    if (party && party.joinDate && isValidYM(String(party.joinDate).slice(0, 7))) {
      return String(party.joinDate).slice(0, 7);
    }
    if (party && party.createdAt && isValidYM(String(party.createdAt).slice(0, 7))) {
      return String(party.createdAt).slice(0, 7);
    }
    return new Date().getFullYear() + '-01';
  }

  /* ---------- Not-Collected (લેવામાં ન આવેલા) months — Rule 3 & 5 ----------
     A month marked "not collected" is recorded (with its expected fee) but the
     fee is NOT deposited and the month is NOT shown as due/outstanding.
     Stored on the party as: party.feeExemptMonths = [{ month:'YYYY-MM', reason:'' }] */
  function getExemptMonths(party) {
    var raw = party && Array.isArray(party.feeExemptMonths) ? party.feeExemptMonths : [];
    var map = Object.create(null);
    raw.forEach(function (it) {
      var ym, reason = '';
      if (typeof it === 'string') { ym = it; }
      else if (it && typeof it === 'object') { ym = it.month; reason = String(it.reason || ''); }
      if (isValidYM(ym)) map[ym] = reason;
    });
    return Object.keys(map).sort().map(function (ym) { return { month: ym, reason: map[ym] }; });
  }

  function getExemptSet(party) {
    var set = Object.create(null);
    getExemptMonths(party).forEach(function (it) { set[it.month] = true; });
    return set;
  }

  function isExemptMonth(party, ym) {
    return !!(party && isValidYM(ym) && getExemptSet(party)[ym]);
  }

  /* Mark (mark=true) or unmark (mark=false) a month as not-collected on the party.
     Caller is responsible for persistAll() + re-render. Returns true on change. */
  function setExemptMonth(party, ym, mark, reason) {
    if (!party || !isValidYM(ym)) return false;
    var list = getExemptMonths(party);
    var found = null;
    for (var i = 0; i < list.length; i++) { if (list[i].month === ym) { found = list[i]; break; } }
    if (mark) {
      var cleanReason = String(reason || '').trim();
      if (found) found.reason = cleanReason || found.reason;
      else list.push({ month: ym, reason: cleanReason });
      list.sort(function (a, b) { return a.month.localeCompare(b.month); });
      party.feeExemptMonths = list;
    } else {
      if (!found) return false;
      party.feeExemptMonths = list.filter(function (it) { return it.month !== ym; });
      if (!party.feeExemptMonths.length) delete party.feeExemptMonths;
    }
    return true;
  }

  /**
   * Core Allocation Rule:
   * 1) Current entry month first (if unpaid/partial)
   * 2) Oldest unpaid/partial months from startMonth up to entryMonth - 1
   * 3) Advance months from entryMonth + 1 onwards
   */
  function autoAllocatePayment(amount, entryMonth, startMonth, paidByMonth, rateFn, exemptSet) {
    var remaining = round2(amount);
    if (!(remaining > 0) || !isValidYM(entryMonth)) return [];
    var startInt = isValidYM(startMonth) ? ymToInt(startMonth) : ymToInt(entryMonth);
    var entryInt = ymToInt(entryMonth);
    var allocMap = Object.create(null);

    function allocateTo(ym) {
      if (remaining <= 0) return;
      if (exemptSet && exemptSet[ym]) return; // not-collected month: fee is NOT deposited here
      var rate = round2(rateFn(ym));
      var already = round2((paidByMonth[ym] || 0) + (allocMap[ym] || 0));
      var need = round2(Math.max(0, rate - already));
      if (need > 0) {
        var pay = round2(Math.min(remaining, need));
        if (pay > 0) {
          allocMap[ym] = round2((allocMap[ym] || 0) + pay);
          remaining = round2(remaining - pay);
        }
      }
    }

    // 1. Current entry month first
    allocateTo(entryMonth);

    // 2. Oldest unpaid months before entryMonth
    for (var m = startInt; m < entryInt && remaining > 0; m++) {
      allocateTo(intToYM(m));
    }

    // 3. Advance months after entryMonth
    var guard = 0;
    for (var f = entryInt + 1; remaining > 0 && guard < 120; f++, guard++) {
      allocateTo(intToYM(f));
    }

    return Object.keys(allocMap).sort().map(function (ym) {
      return { month: ym, amount: allocMap[ym] };
    });
  }

  function allocateToSelectedMonths(amount, selectedMonths, paidByMonth, rateFn, exemptSet) {
    var remaining = round2(amount);
    var months = (selectedMonths || []).filter(function (ym) { return isValidYM(ym) && !(exemptSet && exemptSet[ym]); });
    if (!(remaining > 0) || !months.length) return [];
    var allocMap = Object.create(null);

    months.forEach(function (ym) {
      if (remaining <= 0) return;
      var rate = round2(rateFn(ym));
      var already = round2((paidByMonth[ym] || 0) + (allocMap[ym] || 0));
      var need = round2(Math.max(0, rate - already));
      if (need > 0) {
        var pay = round2(Math.min(remaining, need));
        if (pay > 0) {
          allocMap[ym] = round2((allocMap[ym] || 0) + pay);
          remaining = round2(remaining - pay);
        }
      }
    });

    // If user selected months whose total due is less than amount, put remainder on the last selected month
    if (remaining > 0 && months.length) {
      var last = months[months.length - 1];
      allocMap[last] = round2((allocMap[last] || 0) + remaining);
      remaining = 0;
    }

    return Object.keys(allocMap).sort().map(function (ym) {
      return { month: ym, amount: allocMap[ym] };
    });
  }

  function computePartyFeeLedger(partyId, opts) {
    opts = opts || {};
    var cfg = opts.config || loadConfig();
    var allParties = opts.parties || (typeof parties !== 'undefined' ? parties : []);
    var allEntries = opts.entries || (typeof entries !== 'undefined' ? entries : []);
    var party = allParties.find(function (p) { return p && p.id === partyId; }) || null;
    var excludeId = opts.excludeEntryId || null;
    var asOf = isValidYM(opts.asOfMonth) ? opts.asOfMonth : currentYM();

    var feeEntries = allEntries.filter(function (e) {
      if (!e || e.partyId !== partyId || e.id === excludeId) return false;
      if (typeof aymExcludedFromTotals === 'function' && aymExcludedFromTotals(e)) return false;
      return opts.categoryCheck ? opts.categoryCheck(e) : isMemberFeeCategory(e.categoryId);
    });

    feeEntries.sort(function (a, b) {
      var dc = String(a.date || '').localeCompare(String(b.date || ''));
      if (dc !== 0) return dc;
      return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });

    var startMonth = getPartyStartMonth(party, feeEntries);
    var rateFn = function (ym) { return getRateForMonth(ym, party, cfg); };
    var exemptList = getExemptMonths(party);
    var exemptByMonth = Object.create(null);
    var exemptSet = Object.create(null);
    exemptList.forEach(function (it) { exemptByMonth[it.month] = it.reason; exemptSet[it.month] = true; });
    var paidByMonth = Object.create(null);
    var entriesByMonth = Object.create(null);

    feeEntries.forEach(function (e) {
      var amt = round2(e.amount);
      if (!(amt > 0)) return;
      var entryMonth = isValidYM(String(e.date || '').slice(0, 7)) ? String(e.date).slice(0, 7) : asOf;
      var persistedAllocs = Array.isArray(e.feeAllocations) && e.feeAllocations.length ? e.feeAllocations : null;
      var persistedSumPaise = persistedAllocs
        ? persistedAllocs.reduce(function (acc, a) { return acc + (a && isValidYM(a.month) && Number(a.amount) > 0 ? toPaise(a.amount) : 0); }, 0)
        : 0;
      var allocs = (persistedAllocs && persistedSumPaise === toPaise(amt))
        ? persistedAllocs
        : autoAllocatePayment(amt, entryMonth, startMonth, paidByMonth, rateFn, exemptSet);
      allocs.forEach(function (a) {
        if (a && isValidYM(a.month) && Number(a.amount) > 0 && !exemptSet[a.month]) {
          var aAmt = round2(a.amount);
          paidByMonth[a.month] = round2((paidByMonth[a.month] || 0) + aAmt);
          if (!entriesByMonth[a.month]) entriesByMonth[a.month] = [];
          entriesByMonth[a.month].push({
            id: e.id || '',
            date: String(e.date || ''),
            voucherNo: String(e.voucherNo || ''),
            description: String(e.remarks || e.description || ''),
            amount: aAmt,
            entryTotal: amt
          });
        }
      });
    });

    var startInt = ymToInt(startMonth);
    var asOfInt = ymToInt(asOf);
    var dueMonths = [];
    var notCollectedMonths = [];
    var totalDue = 0;
    var totalPaid = 0;
    Object.keys(paidByMonth).forEach(function (ym) { totalPaid = round2(totalPaid + paidByMonth[ym]); });

    for (var m = startInt; m <= asOfInt; m++) {
      var ym = intToYM(m);
      var rate = round2(rateFn(ym));
      var paid = round2(paidByMonth[ym] || 0);
      if (exemptSet[ym]) {
        // Rule 5: recorded as not-collected, but NOT shown as due/outstanding
        notCollectedMonths.push({ month: ym, rate: rate, paid: paid, reason: exemptByMonth[ym] || '' });
        continue;
      }
      var due = round2(Math.max(0, rate - paid));
      if (due > 0) {
        dueMonths.push({ month: ym, rate: rate, paid: paid, due: due, partial: paid > 0 });
        totalDue = round2(totalDue + due);
      }
    }

    var advanceMonths = [];
    Object.keys(paidByMonth).sort().forEach(function (ym) {
      if (ym > asOf && paidByMonth[ym] > 0) {
        advanceMonths.push({ month: ym, paid: paidByMonth[ym], rate: round2(rateFn(ym)) });
      }
    });

    return {
      party: party,
      partyId: partyId,
      startMonth: startMonth,
      asOfMonth: asOf,
      currentRate: round2(rateFn(asOf)),
      paidByMonth: paidByMonth,
      entriesByMonth: entriesByMonth,
      dueMonths: dueMonths,
      advanceMonths: advanceMonths,
      notCollectedMonths: notCollectedMonths,
      exemptByMonth: exemptByMonth,
      exemptSet: exemptSet,
      totalDue: totalDue,
      totalPaid: totalPaid,
      rateFn: rateFn
    };
  }

  /* ==================== NEW ENTRY MODAL INTEGRATION ==================== */
  function findActiveFeeRow() {
    var rows = document.querySelectorAll('#categoryAmountRows .category-amount-row');
    for (var i = 0; i < rows.length; i++) {
      var sel = rows[i].querySelector('.cat-select');
      var inp = rows[i].querySelector('.amt-input');
      if (sel && isMemberFeeCategory(sel.value)) {
        return {
          rowIndex: i,
          categoryId: sel.value,
          amount: round2(inp ? inp.value : 0)
        };
      }
    }
    return null;
  }

  function ensureEntryPanel() {
    var wrap = document.getElementById('entryMemberFeePanelWrap');
    if (wrap) return wrap;
    var loanWrap = document.getElementById('entryLoanPanelWrap');
    if (!loanWrap || !loanWrap.parentNode) return null;
    wrap = document.createElement('div');
    wrap.id = 'entryMemberFeePanelWrap';
    wrap.className = 'form-group is-hidden';
    wrap.innerHTML = '<div id="entryMemberFeePanel" class="aym-mf-panel"></div>';
    loanWrap.parentNode.insertBefore(wrap, loanWrap.nextSibling);

    wrap.addEventListener('click', function (ev) {
      var chip = ev.target.closest('.aym-mf-chip');
      if (chip && chip.dataset.ym) {
        var ym = chip.dataset.ym;
        var current = Array.isArray(uiState.manualMonths) ? uiState.manualMonths.slice() : getCurrentAutoMonths();
        var idx = current.indexOf(ym);
        if (idx >= 0) current.splice(idx, 1);
        else current.push(ym);
        uiState.manualMonths = current;
        refreshEntryFeePanel();
        return;
      }
      var resetBtn = ev.target.closest('[data-mf-action="reset-auto"]');
      if (resetBtn) {
        uiState.manualMonths = null;
        refreshEntryFeePanel();
      }
    });
    return wrap;
  }

  function getCurrentEntryContext() {
    var feeRow = findActiveFeeRow();
    if (!feeRow) return null;
    var partyVal = (document.getElementById('entryPartyInput') || {}).value || '';
    var party = typeof findParty === 'function' ? findParty(partyVal.trim()) : null;
    var dateStr = (document.getElementById('entryDate') || {}).value || '';
    var entryMonth = isValidYM(dateStr.slice(0, 7)) ? dateStr.slice(0, 7) : currentYM();
    var editId = (document.getElementById('editId') || {}).value || null;
    return {
      feeRow: feeRow,
      party: party,
      partyId: party ? party.id : null,
      entryMonth: entryMonth,
      editId: editId
    };
  }

  function getCurrentAutoMonths() {
    var ctx = getCurrentEntryContext();
    if (!ctx || !ctx.partyId || !(ctx.feeRow.amount > 0)) return [];
    var ledger = computePartyFeeLedger(ctx.partyId, { asOfMonth: ctx.entryMonth, excludeEntryId: ctx.editId });
    var allocs = autoAllocatePayment(ctx.feeRow.amount, ctx.entryMonth, ledger.startMonth, ledger.paidByMonth, ledger.rateFn, ledger.exemptSet);
    return allocs.map(function (a) { return a.month; });
  }

  function refreshEntryFeePanel() {
    var wrap = ensureEntryPanel();
    if (!wrap) return;
    var panel = document.getElementById('entryMemberFeePanel');
    var ctx = getCurrentEntryContext();
    if (!ctx) {
      wrap.classList.add('is-hidden');
      uiState.manualMonths = null;
      uiState.lastContextKey = '';
      return;
    }
    wrap.classList.remove('is-hidden');
    if (!ctx.partyId) {
      panel.innerHTML = '<div class="aym-mf-title"><i class="fas fa-calendar-check"></i> સભ્ય ફી મહિનાની વહેંચણી</div><div>મહિનાની વહેંચણી જોવા માટે પહેલા <b>Party (સભ્ય)</b> પસંદ કરો.</div>';
      return;
    }

    var ctxKey = ctx.partyId + '|' + ctx.entryMonth + '|' + ctx.feeRow.amount + '|' + (ctx.editId || '');
    if (ctxKey !== uiState.lastContextKey) {
      uiState.manualMonths = null;
      uiState.lastContextKey = ctxKey;
    }

    var ledger = computePartyFeeLedger(ctx.partyId, { asOfMonth: ctx.entryMonth, excludeEntryId: ctx.editId });
    var autoAllocs = ctx.feeRow.amount > 0
      ? autoAllocatePayment(ctx.feeRow.amount, ctx.entryMonth, ledger.startMonth, ledger.paidByMonth, ledger.rateFn, ledger.exemptSet)
      : [];
    var activeAllocs = Array.isArray(uiState.manualMonths)
      ? allocateToSelectedMonths(ctx.feeRow.amount, uiState.manualMonths, ledger.paidByMonth, ledger.rateFn, ledger.exemptSet)
      : autoAllocs;
    var selectedSet = Object.create(null);
    activeAllocs.forEach(function (a) { selectedSet[a.month] = a.amount; });

    // Candidate months: all due months up to entryMonth + entryMonth + next 3 advance months
    // Not-collected (exempt) months are excluded — fee is not deposited there (Rule 3 & 5)
    var candMap = Object.create(null);
    ledger.dueMonths.forEach(function (d) { if (!ledger.exemptSet[d.month]) candMap[d.month] = d; });
    if (!candMap[ctx.entryMonth] && !ledger.exemptSet[ctx.entryMonth]) {
      var curRate = ledger.rateFn(ctx.entryMonth);
      var curPaid = ledger.paidByMonth[ctx.entryMonth] || 0;
      candMap[ctx.entryMonth] = { month: ctx.entryMonth, rate: curRate, paid: curPaid, due: round2(Math.max(0, curRate - curPaid)), partial: curPaid > 0 && curPaid < curRate };
    }
    var entryInt = ymToInt(ctx.entryMonth);
    for (var k = 1; k <= 3; k++) {
      var advYM = intToYM(entryInt + k);
      if (!candMap[advYM] && !ledger.exemptSet[advYM]) {
        var ar = ledger.rateFn(advYM);
        var ap = ledger.paidByMonth[advYM] || 0;
        candMap[advYM] = { month: advYM, rate: ar, paid: ap, due: round2(Math.max(0, ar - ap)), partial: false, isAdv: true };
      }
    }
    activeAllocs.forEach(function (a) {
      if (!candMap[a.month] && !ledger.exemptSet[a.month]) {
        var rr = ledger.rateFn(a.month);
        candMap[a.month] = { month: a.month, rate: rr, paid: ledger.paidByMonth[a.month] || 0, due: rr, isAdv: a.month > ctx.entryMonth };
      }
    });

    var candList = Object.keys(candMap).sort().map(function (ym) { return candMap[ym]; });
    var chipsHtml = candList.map(function (c) {
      var cls = 'aym-mf-chip';
      if (selectedSet[c.month]) cls += ' is-selected';
      else if (c.isAdv) cls += ' is-adv';
      else if (c.partial) cls += ' is-partial';
      else if (c.due > 0) cls += ' is-due';
      var sub = selectedSet[c.month] ? (' · ' + fmtAmtLocal(selectedSet[c.month])) : (c.due > 0 ? (' (બાકી ' + fmtAmtLocal(c.due) + ')') : ' (જમા)');
      return '<button type="button" class="' + cls + '" data-ym="' + escHtml(c.month) + '">' + escHtml(fmtYM(c.month) + sub) + '</button>';
    }).join('');
    // Show not-collected months as disabled chips so the admin sees they are recorded but not deposited
    var ncChipsHtml = (ledger.notCollectedMonths || []).map(function (nc) {
      return '<span class="aym-mf-chip is-nc" aria-disabled="true">' + escHtml(fmtYM(nc.month) + ' (' + mfT('લેવાયું નહીં') + ' ' + fmtAmtLocal(nc.rate) + ')') + '</span>';
    }).join('');

    var previewHtml = activeAllocs.length
      ? '<b>વહેંચણી (' + (Array.isArray(uiState.manualMonths) ? 'મેન્યુઅલ' : 'ઓટોમેટિક') + '):</b> ' +
        activeAllocs.map(function (a) { return '<span>' + escHtml(fmtYM(a.month)) + ': <b>' + fmtAmtLocal(a.amount) + '</b></span>'; }).join(' · ')
      : 'રકમ નાખો એટલે મહિનાની વહેંચણી આપોઆપ દેખાશે.';

    panel.innerHTML =
      '<div class="aym-mf-head">' +
        '<div class="aym-mf-title"><i class="fas fa-calendar-check"></i> સભ્ય ફી મહિનાની વહેંચણી</div>' +
        '<span class="aym-mf-rate-badge">માસિક ફી: ' + fmtAmtLocal(ledger.currentRate) + ' · હાલ બાકી: ' + fmtAmtLocal(ledger.totalDue) + '</span>' +
      '</div>' +
      '<div class="aym-mf-allocation-note">ચાલુ મહિનો પહેલા, પછી સૌથી જૂના બાકી મહિનામાં જમા થશે. જરૂર હોય તો નીચેના મહિના પર ક્લિક કરીને બદલી શકો:</div>' +
      '<div class="aym-mf-chips">' + chipsHtml + ncChipsHtml + '</div>' +
      '<div class="aym-mf-preview">' + previewHtml + '</div>' +
      (Array.isArray(uiState.manualMonths) ? '<div class="aym-mf-actions"><button type="button" class="aym-mf-btn" data-mf-action="reset-auto">ઓટોમેટિક વહેંચણી પર પાછા જાઓ</button></div>' : '');
  }

  function applyToEntry(entryObj, rowData, isEdit) {
    if (!entryObj || !isMemberFeeCategory(entryObj.categoryId)) return;
    var partyId = entryObj.partyId;
    var amt = round2(entryObj.amount);
    if (!partyId || !(amt > 0)) return;
    var entryMonth = isValidYM(String(entryObj.date || '').slice(0, 7)) ? String(entryObj.date).slice(0, 7) : currentYM();
    var ledger = computePartyFeeLedger(partyId, { asOfMonth: entryMonth, excludeEntryId: isEdit ? entryObj.id : null });
    var allocs = Array.isArray(uiState.manualMonths) && uiState.manualMonths.length
      ? allocateToSelectedMonths(amt, uiState.manualMonths, ledger.paidByMonth, ledger.rateFn, ledger.exemptSet)
      : autoAllocatePayment(amt, entryMonth, ledger.startMonth, ledger.paidByMonth, ledger.rateFn, ledger.exemptSet);
    entryObj.feeAllocations = allocs;
    uiState.manualMonths = null;
    uiState.lastContextKey = '';
  }

  /* ==================== SHARED 12-MONTH GRID RENDERER ==================== */
  function fmtDateShort(iso) {
    if (!iso || typeof iso !== 'string') return '—';
    if (typeof fmtDate === 'function') return fmtDate(iso);
    var p = iso.slice(0, 10).split('-');
    return p.length === 3 ? (p[2] + '/' + p[1] + '/' + p[0]) : iso;
  }

  function getYearBounds(ledger) {
    var curYear = financialYearStartYear(ledger.asOfMonth || currentYM());
    var startYear = financialYearStartYear(ledger.startMonth || currentYM());
    var maxYear = curYear + 1;
    (ledger.advanceMonths || []).forEach(function (a) {
      var ay = financialYearStartYear(a && a.month);
      if (ay && ay > maxYear) maxYear = ay;
    });
    var minYear = Math.min(startYear, curYear - 1);
    return { minYear: Math.max(2000, minYear), maxYear: Math.min(2099, maxYear), curYear: curYear };
  }

  function financialYearMonth(year, month) {
    var calendarYear = Number(year) + (month <= 3 ? 1 : 0);
    return String(calendarYear) + '-' + (month < 10 ? '0' + month : String(month));
  }

  function buildPartyFeeCardHtml(ledger, year, opts) {
    opts = opts || {};
    var scope = String(opts.scope || 'ledger');
    var bounds = getYearBounds(ledger);
    var activeYear = Math.max(bounds.minYear, Math.min(bounds.maxYear, parseInt(year, 10) || bounds.curYear));
    var isCollapsed = opts.collapsible === false ? false : !!uiState.collapsed[scope];
    var selKey = scope + ':' + String(ledger.partyId || '');
    var selectedYm = uiState.selectedMonth[selKey] || '';
    if (selectedYm && financialYearStartYear(selectedYm) !== activeYear) selectedYm = '';

    // Group outstanding months by Indian financial year (April to March).
    var otherYearMap = Object.create(null);
    (ledger.dueMonths || []).forEach(function (d) {
      var dy = financialYearStartYear(d.month);
      if (dy !== activeYear) {
        var key = String(dy);
        if (!otherYearMap[key]) otherYearMap[key] = { count: 0, total: 0 };
        otherYearMap[key].count += 1;
        otherYearMap[key].total = round2(otherYearMap[key].total + d.due);
      }
    });
    var otherYears = Object.keys(otherYearMap).sort();
    var otherYearsHtml = otherYears.length
      ? '<div class="aym-mf-other-years"><span>' + escHtml(mfT('અન્ય વર્ષ બાકી:')) + '</span>' + otherYears.map(function (dy) {
          var info = otherYearMap[dy];
          return '<button type="button" class="aym-mf-year-jump" data-mf-year-set="' + escHtml(dy) + '" data-mf-scope="' + escHtml(scope) + '">' +
            escHtml(formatFinancialYear(dy)) + ': ' + info.count + ' ' + escHtml(mfT('મહિના')) + ' (' + fmtAmtLocal(info.total) + ') →</button>';
        }).join('') + '</div>'
      : '';

    var gridCells = '';
    var cntPaid = 0, cntDue = 0, cntPartial = 0, cntAdv = 0, cntNa = 0, cntNc = 0;
    var yrApplicable = 0, yrExpected = 0, yrPaidFullAmt = 0, yrPaidPartialAmt = 0, yrDueAmt = 0;
    var selectedInfo = null;

    for (var slot = 0; slot < 12; slot++) {
      var m = ((slot + 3) % 12) + 1; // April through March
      var ym = financialYearMonth(activeYear, m);
      var rate = round2(ledger.rateFn(ym));
      var paid = round2(ledger.paidByMonth[ym] || 0);
      var due = 0;
      var isNc = !!(ledger.exemptSet && ledger.exemptSet[ym]);
      var st = 'st-na', icon = '', amtText = '—', stLabel = mfT('લાગુ નહીં');
      if (ym < ledger.startMonth) {
        st = 'st-na'; amtText = mfT('લાગુ નહીં'); stLabel = amtText; cntNa += 1;
      } else if (isNc) {
        // Rule 3 & 5: recorded as not-collected — NOT deposited, NOT due
        st = 'st-nc'; icon = '∅'; stLabel = mfT('લેવામાં ન આવ્યું'); amtText = mfT('લેવાયું નહીં') + ' ' + fmtAmtLocal(rate);
        cntNc += 1;
      } else if (ym > ledger.asOfMonth) {
        if (paid > 0) {
          st = 'st-adv'; icon = '↑'; amtText = fmtAmtLocal(paid); stLabel = mfT('એડવાન્સ'); cntAdv += 1;
        } else {
          st = 'st-na'; amtText = mfT('આગળનો'); stLabel = amtText; cntNa += 1;
        }
      } else {
        yrApplicable += 1;
        yrExpected = round2(yrExpected + rate);
        if (paid >= rate) {
          st = 'st-paid'; icon = '✓'; stLabel = mfT('જમા'); amtText = stLabel + ' ' + fmtAmtLocal(paid);
          cntPaid += 1;
          yrPaidFullAmt = round2(yrPaidFullAmt + rate);
        } else if (paid > 0) {
          due = round2(rate - paid);
          st = 'st-partial'; icon = '◔'; stLabel = mfT('અધૂરું'); amtText = fmtAmtLocal(paid) + ' / ' + fmtAmtLocal(rate);
          cntPartial += 1;
          yrPaidPartialAmt = round2(yrPaidPartialAmt + paid);
          yrDueAmt = round2(yrDueAmt + due);
        } else {
          due = rate;
          st = 'st-due'; icon = '!'; stLabel = mfT('બાકી'); amtText = stLabel + ' ' + fmtAmtLocal(rate);
          cntDue += 1;
          yrDueAmt = round2(yrDueAmt + rate);
        }
      }
      var isCurrent = ym === ledger.asOfMonth;
      var isSel = ym === selectedYm;
      if (isSel) {
        selectedInfo = { ym: ym, st: st, stLabel: stLabel, rate: rate, paid: paid, due: due, isNc: isNc, reason: (ledger.exemptByMonth && ledger.exemptByMonth[ym]) || '' };
      }
      var cellCls = 'aym-mf-cell ' + st + (isCurrent ? ' is-current' : '') + (isSel ? ' is-selected' : '');
      gridCells += '<button type="button" class="' + cellCls + '" data-mf-month="' + escHtml(ym) + '" data-mf-scope="' + escHtml(scope) + '" data-mf-party="' + escHtml(ledger.partyId || '') + '" aria-pressed="' + (isSel ? 'true' : 'false') + '" title="' + escHtml(fmtYM(ym) + ' — ' + stLabel) + '">' +
        (isCurrent ? '<span class="m-now">' + escHtml(mfT('ચાલુ')) + '</span>' : '') +
        '<span class="m-lbl">' + escHtml(monthName(m - 1)) + '</span>' +
        '<span class="m-amt">' + (icon ? '<span aria-hidden="true">' + icon + '</span>' : '') + escHtml(amtText) + '</span>' +
      '</button>';
    }

    var yrTotalCollected = round2(yrPaidFullAmt + yrPaidPartialAmt);
    var paidPct = yrExpected > 0 ? Math.min(100, Math.round((yrPaidFullAmt / yrExpected) * 1000) / 10) : 0;
    var partialPct = yrExpected > 0 ? Math.min(100 - paidPct, Math.round((yrPaidPartialAmt / yrExpected) * 1000) / 10) : 0;
    var totalPct = yrExpected > 0 ? Math.min(100, Math.round((yrTotalCollected / yrExpected) * 100)) : 0;
    var progressCaption = yrApplicable > 0
      ? '<span><b>' + cntPaid + '/' + yrApplicable + '</b> ' + escHtml(mfT('જમા')) + ' (' + totalPct + '%)</span>' +
        '<span>· ' + escHtml(mfT('જમા')) + ': <b>' + fmtAmtLocal(yrTotalCollected) + '</b></span>' +
        '<span>· ' + escHtml(mfT('બાકી')) + ': <b class="aym-mf-annual-balance ' + (yrDueAmt > 0 ? 'is-due' : 'is-clear') + '">' + fmtAmtLocal(yrDueAmt) + '</b></span>' +
        (cntNc > 0 ? '<span>· ' + escHtml(mfT('લેવામાં ન આવેલા મહિના')) + ': <b>' + cntNc + '</b></span>' : '')
      : (cntNc > 0
          ? '<span><b>' + cntNc + '</b> ' + escHtml(mfT('લેવામાં ન આવેલા મહિના')) + '</span>'
          : (cntAdv > 0
              ? '<span><b>' + cntAdv + '</b> ' + escHtml(mfT('મહિના એડવાન્સ જમા')) + '</span>'
              : '<span>' + escHtml(mfT('આ વર્ષ માટે કોઈ બાકી મહિનો નથી')) + '</span>'));

    var detailHtml = '';
    if (selectedInfo) {
      var mEntries = (ledger.entriesByMonth && ledger.entriesByMonth[selectedInfo.ym]) ? ledger.entriesByMonth[selectedInfo.ym] : [];
      var entriesListHtml = '';
      if (selectedInfo.isNc) {
        var ncNote = mfT('આ મહિનો લેવામાં ન આવ્યો — નોંધ છે, જમા નથી, બાકી નથી');
        if (selectedInfo.reason) ncNote += ' · ' + mfT('કારણ (વૈકલ્પિક)').replace(' (વૈકલ્પિક)', '') + ': ' + selectedInfo.reason;
        entriesListHtml = '<div class="aym-mf-detail-list"><div>∅ ' + escHtml(ncNote) + '</div></div>';
      } else if (mEntries.length) {
        entriesListHtml = '<div class="aym-mf-detail-list">' + mEntries.map(function (en) {
            var meta = [fmtDateShort(en.date), en.voucherNo ? ('#' + en.voucherNo) : '', en.description || mfT('સભ્ય ફી')].filter(Boolean).join(' · ');
            return '<div>✓ ' + escHtml(meta) + ' — <b>' + fmtAmtLocal(en.amount) + '</b></div>';
          }).join('') + '</div>';
      } else if (selectedInfo.st === 'st-due') {
        entriesListHtml = '<div class="aym-mf-detail-list">' + escHtml(mfT('આ મહિનાની કોઈ ચુકવણી નોંધાયેલી નથી.')) + '</div>';
      }
      // Admin-only: mark/unmark this month as not-collected (Rule 3 & 5).
      // A paid month cannot be marked — its deposit must stay intact.
      var ncToggleHtml = '';
      if (opts.allowEdit && selectedInfo.ym >= ledger.startMonth && selectedInfo.ym <= ledger.asOfMonth) {
        if (selectedInfo.isNc) {
          ncToggleHtml = '<div class="aym-mf-detail-actions"><button type="button" class="aym-mf-btn" data-mf-action="toggle-not-collected" data-mf-party="' + escHtml(ledger.partyId || '') + '" data-mf-month="' + escHtml(selectedInfo.ym) + '" data-mf-exempt="0">' + escHtml(mfT('આ મહિનો સામાન્ય રાખો')) + '</button></div>';
        } else if (!(selectedInfo.paid > 0)) {
          ncToggleHtml = '<div class="aym-mf-detail-actions"><button type="button" class="aym-mf-btn" data-mf-action="toggle-not-collected" data-mf-party="' + escHtml(ledger.partyId || '') + '" data-mf-month="' + escHtml(selectedInfo.ym) + '" data-mf-exempt="1">' + escHtml(mfT('આ મહિનો લેવામાં ન આવ્યો તરીકે નોંધો')) + '</button></div>';
        }
      }
      detailHtml = '<div class="aym-mf-detail ' + selectedInfo.st + '" role="status">' +
        '<div class="aym-mf-detail-top"><b>' + escHtml(fmtYM(selectedInfo.ym)) + ' · ' + escHtml(selectedInfo.stLabel) + '</b>' +
          '<button type="button" class="aym-mf-detail-close" data-mf-action="close-detail" data-mf-scope="' + escHtml(scope) + '" data-mf-party="' + escHtml(ledger.partyId || '') + '" aria-label="' + escHtml(mfT('વિગત બંધ કરો')) + '">×</button>' +
        '</div>' +
        '<div class="aym-mf-detail-nums">' +
          '<span>' + escHtml(mfT('દર:')) + ' <b>' + fmtAmtLocal(selectedInfo.rate) + '</b></span>' +
          '<span>' + escHtml(mfT('જમા')) + ': <b>' + fmtAmtLocal(selectedInfo.paid) + '</b></span>' +
          (selectedInfo.due > 0 ? '<span>' + escHtml(mfT('બાકી')) + ': <b class="aym-mf-selected-due">' + fmtAmtLocal(selectedInfo.due) + '</b></span>' : '') +
        '</div>' +
        entriesListHtml +
        ncToggleHtml +
      '</div>';
    }

    var adminEditBtn = opts.allowEdit
      ? '<button type="button" class="aym-mf-btn" data-mf-action="edit-party-fee" data-party-id="' + escHtml(ledger.partyId) + '">' + escHtml(mfT('માસિક ફી / શરૂઆત બદલો')) + '</button>'
      : '';

    var collapseBtn = opts.collapsible === false
      ? ''
      : '<button type="button" class="aym-mf-collapse-btn" data-mf-action="toggle-collapse" data-mf-scope="' + escHtml(scope) + '" aria-expanded="' + (!isCollapsed ? 'true' : 'false') + '" title="' + escHtml(mfT(isCollapsed ? 'ખોલો' : 'સંકોચો')) + '" aria-label="' + escHtml(mfT(isCollapsed ? 'વિગત ખોલો' : 'વિગત સંકોચો')) + '"><i class="fas fa-chevron-' + (isCollapsed ? 'down' : 'up') + '" aria-hidden="true"></i></button>';

    return '<div class="aym-mf-card-head">' +
        '<div class="aym-mf-head-left">' +
          '<span class="aym-mf-icon-badge" aria-hidden="true"><i class="fas fa-calendar-alt"></i></span>' +
          '<div class="aym-mf-head-text">' +
            '<div class="aym-mf-card-title">' + (opts.titleHtml || escHtml(mfT(opts.title || 'માસિક સભ્ય ફી સ્થિતિ'))) + '</div>' +
            '<div class="aym-mf-card-sub">' + escHtml(mfT('દર:')) + ' <b>' + fmtAmtLocal(ledger.currentRate) + escHtml(mfT('/મહિનો')) + '</b> · ' + escHtml(mfT('શરૂઆત:')) + ' <b>' + escHtml(fmtYM(ledger.startMonth)) + '</b></div>' +
          '</div>' +
        '</div>' +
        '<div class="aym-mf-head-right">' +
          '<span class="aym-mf-due-pill ' + (ledger.totalDue > 0 ? 'has-due' : 'all-clear') + '">' +
            (ledger.totalDue > 0 ? (escHtml(mfT('કુલ બાકી:')) + ' ' + fmtAmtLocal(ledger.totalDue) + ' (' + ledger.dueMonths.length + ' ' + escHtml(mfT('મહિના')) + ')') : escHtml(mfT('બધી ફી જમા ✓'))) +
          '</span>' +
          adminEditBtn +
          collapseBtn +
        '</div>' +
      '</div>' +
      '<div class="aym-mf-body' + (isCollapsed ? ' is-collapsed' : '') + '">' +
        '<div class="aym-mf-toolbar">' +
          '<div class="aym-mf-progress-wrap">' +
            '<div class="aym-mf-progress-track" aria-hidden="true"><svg class="aym-mf-progress-svg" viewBox="0 0 1000 6" preserveAspectRatio="none"><rect class="aym-mf-progress-paid" x="0" y="0" width="' + (paidPct * 10) + '" height="6"></rect><rect class="aym-mf-progress-partial" x="' + (paidPct * 10) + '" y="0" width="' + (partialPct * 10) + '" height="6"></rect></svg></div>' +
            '<div class="aym-mf-progress-meta">' + progressCaption + '</div>' +
          '</div>' +
          '<div class="aym-mf-year-controls">' +
            (activeYear !== bounds.curYear ? '<button type="button" class="aym-mf-today-btn" data-mf-year-set="' + bounds.curYear + '" data-mf-scope="' + escHtml(scope) + '">' + escHtml(mfT('ચાલુ નાણાકીય વર્ષ')) + '</button>' : '') +
            '<div class="aym-mf-year-nav">' +
              '<button type="button" class="aym-mf-year-btn" data-mf-year-delta="-1" data-mf-scope="' + escHtml(scope) + '" aria-label="' + escHtml(mfT('પાછલું નાણાકીય વર્ષ')) + '"' + (activeYear <= bounds.minYear ? ' disabled' : '') + '>‹</button>' +
              '<span class="aym-mf-year-val" aria-label="' + escHtml(formatFinancialYear(activeYear)) + '">' + escHtml(formatFinancialYear(activeYear)) + '</span>' +
              '<button type="button" class="aym-mf-year-btn" data-mf-year-delta="1" data-mf-scope="' + escHtml(scope) + '" aria-label="' + escHtml(mfT('આગળનું નાણાકીય વર્ષ')) + '"' + (activeYear >= bounds.maxYear ? ' disabled' : '') + '>›</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        otherYearsHtml +
        '<div class="aym-mf-grid">' + gridCells + '</div>' +
        detailHtml +
        '<div class="aym-mf-legend-row">' +
          '<div class="aym-mf-legend">' +
            '<span class="aym-mf-lg-item"><span class="aym-mf-dot paid"></span>' + escHtml(mfT('જમા')) + ' (' + cntPaid + ')</span>' +
            '<span class="aym-mf-lg-item"><span class="aym-mf-dot due"></span>' + escHtml(mfT('બાકી')) + ' (' + cntDue + ')</span>' +
            '<span class="aym-mf-lg-item"><span class="aym-mf-dot partial"></span>' + escHtml(mfT('અધૂરું')) + ' (' + cntPartial + ')</span>' +
            '<span class="aym-mf-lg-item"><span class="aym-mf-dot adv"></span>' + escHtml(mfT('એડવાન્સ')) + ' (' + cntAdv + ')</span>' +
            (cntNc > 0 ? '<span class="aym-mf-lg-item"><span class="aym-mf-dot nc"></span>' + escHtml(mfT('લેવામાં ન આવ્યું')) + ' (' + cntNc + ')</span>' : '') +
            (cntNa > 0 ? '<span class="aym-mf-lg-item"><span class="aym-mf-dot na"></span>' + escHtml(mfT('લાગુ નહીં')) + ' (' + cntNa + ')</span>' : '') +
          '</div>' +
          '<span class="aym-mf-hint">' + escHtml(mfT('વિગત જોવા મહિના પર ક્લિક કરો')) + '</span>' +
        '</div>' +
      '</div>';
  }

  /* ==================== LEDGER SECTION INTEGRATION ==================== */
  function renderLedgerDueCard() {
    var infoEl = document.getElementById('partyFilterInfo');
    if (!infoEl || !infoEl.parentNode) return;
    var host = document.getElementById('aymPartyFeeDueCard');
    var partyName = (typeof activeFilters !== 'undefined' && activeFilters && activeFilters.partyName) ? activeFilters.partyName : '';
    var party = partyName && typeof findParty === 'function' ? findParty(partyName) : null;
    if (!party) {
      if (host) host.classList.add('is-hidden');
      return;
    }
    if (!host) {
      host = document.createElement('div');
      host.id = 'aymPartyFeeDueCard';
      host.className = 'aym-mf-card';
      infoEl.parentNode.insertBefore(host, infoEl.nextSibling);
      host.addEventListener('click', handleCardClick);
    }
    host.classList.remove('is-hidden');
    var ledger = computePartyFeeLedger(party.id);
    var isAdm = typeof isAdmin === 'function' ? isAdmin() : false;
    host.innerHTML = buildPartyFeeCardHtml(ledger, uiState.ledgerYear, {
      titleHtml: '<span class="user-content">' + escHtml(party.name) + '</span> — ' + escHtml(mfT('માસિક સભ્ય ફી સ્થિતિ')),
      scope: 'ledger',
      allowEdit: isAdm
    });
  }

  /* ==================== PARTY ACCOUNTS MODAL HELPER ==================== */
  function renderPartyAccountsCardHtml(partyId) {
    if (!partyId) return '';
    var ledger = computePartyFeeLedger(partyId);
    var isAdm = typeof isAdmin === 'function' ? isAdmin() : false;
    var pName = ledger.party && ledger.party.name ? ledger.party.name : '';
    var opts = {
      scope: 'pa',
      allowEdit: isAdm
    };
    if (isAdm && pName) opts.titleHtml = '<span class="user-content">' + escHtml(pName) + '</span> — ' + escHtml(mfT('માસિક સભ્ય ફી સ્થિતિ'));
    else opts.title = 'મારી માસિક સભ્ય ફી સ્થિતિ';
    return '<div class="aym-mf-card aym-mf-pa-host">' + buildPartyFeeCardHtml(ledger, uiState.paYear, opts) + '</div>';
  }

  /* ==================== PARTY HOME COMPACT STRIP (OPTION A) ==================== */
  function renderPartyPortalCard() {
    var view = document.getElementById('viewPartyDashboard');
    if (!view) return;
    var pid = typeof getCurrentPartyId === 'function' ? getCurrentPartyId() : null;
    if (!pid) return;
    var host = document.getElementById('aymPartyPortalFeeCard');
    if (!host) {
      host = document.createElement('div');
      host.id = 'aymPartyPortalFeeCard';
      var recent = view.querySelector('.party-recent-card');
      if (recent && recent.parentNode) recent.parentNode.insertBefore(host, recent);
      else view.appendChild(host);
      host.addEventListener('click', handleCardClick);
    }
    host.className = 'aym-mf-home-strip';
    var ledger = computePartyFeeLedger(pid);
    var pillHtml = ledger.totalDue > 0
      ? '<span class="aym-mf-due-pill has-due">' + escHtml(mfT('કુલ બાકી:')) + ' ' + fmtAmtLocal(ledger.totalDue) + ' (' + ledger.dueMonths.length + ' ' + escHtml(mfT('મહિના')) + ')</span>'
      : '<span class="aym-mf-due-pill all-clear">' + escHtml(mfT('બધી ફી જમા ✓')) + '</span>';
    host.innerHTML =
      '<div class="aym-mf-home-strip-left">' +
        '<span class="aym-mf-icon-badge aym-mf-icon-badge--compact" aria-hidden="true"><i class="fas fa-calendar-alt"></i></span>' +
        '<span class="aym-mf-home-strip-title">' + escHtml(mfT('માસિક સભ્ય ફી')) + '</span>' +
        pillHtml +
      '</div>' +
      '<button type="button" class="aym-mf-home-strip-btn" data-mf-action="open-fee-ledger" data-party-id="' + escHtml(pid) + '">' + escHtml(mfT('હિસાબમાં જુઓ')) + ' <span aria-hidden="true">→</span></button>';
  }

  function setScopeYear(scope, value, isDelta) {
    var key = scope === 'portal' ? 'portalYear' : (scope === 'module' ? 'moduleYear' : (scope === 'pa' ? 'paYear' : 'ledgerYear'));
    uiState[key] = isDelta ? ((uiState[key] || new Date().getFullYear()) + value) : value;
  }

  function rerenderScope(scope, customRerender) {
    if (typeof customRerender === 'function') { customRerender(); return; }
    if (scope === 'portal') renderPartyPortalCard();
    else if (scope === 'module') {
      if (typeof window.openCustomModule === 'function' && typeof currentModuleId !== 'undefined' && currentModuleId) {
        window.openCustomModule(currentModuleId);
      }
    } else renderLedgerDueCard();
  }

  function handleScopedClick(ev, customRerender) {
    var openBtn = ev.target.closest('[data-mf-action="open-fee-ledger"]');
    if (openBtn) {
      openMemberFeeLedger(openBtn.dataset.partyId || '');
      return true;
    }
    var yBtn = ev.target.closest('[data-mf-year-delta]');
    if (yBtn) {
      if (yBtn.disabled) return true;
      var delta = parseInt(yBtn.dataset.mfYearDelta, 10) || 0;
      var sc = yBtn.dataset.mfScope || 'ledger';
      setScopeYear(sc, delta, true);
      rerenderScope(sc, customRerender);
      return true;
    }
    var ySet = ev.target.closest('[data-mf-year-set]');
    if (ySet) {
      var targetY = parseInt(ySet.dataset.mfYearSet, 10);
      var scSet = ySet.dataset.mfScope || 'ledger';
      if (targetY) {
        setScopeYear(scSet, targetY, false);
        rerenderScope(scSet, customRerender);
      }
      return true;
    }
    var mBtn = ev.target.closest('[data-mf-month]');
    if (mBtn) {
      var mSc = mBtn.dataset.mfScope || 'ledger';
      var mKey = mSc + ':' + (mBtn.dataset.mfParty || '');
      var ym = mBtn.dataset.mfMonth || '';
      uiState.selectedMonth[mKey] = (uiState.selectedMonth[mKey] === ym) ? '' : ym;
      rerenderScope(mSc, customRerender);
      return true;
    }
    var closeDet = ev.target.closest('[data-mf-action="close-detail"]');
    if (closeDet) {
      var dSc = closeDet.dataset.mfScope || 'ledger';
      var dKey = dSc + ':' + (closeDet.dataset.mfParty || '');
      uiState.selectedMonth[dKey] = '';
      rerenderScope(dSc, customRerender);
      return true;
    }
    var colBtn = ev.target.closest('[data-mf-action="toggle-collapse"]');
    if (colBtn) {
      var cSc = colBtn.dataset.mfScope || 'ledger';
      uiState.collapsed[cSc] = !uiState.collapsed[cSc];
      rerenderScope(cSc, customRerender);
      return true;
    }
    var ncBtn = ev.target.closest('[data-mf-action="toggle-not-collected"]');
    if (ncBtn) {
      var ncPid = ncBtn.dataset.mfParty || '';
      var ncYm = ncBtn.dataset.mfMonth || '';
      var ncMark = ncBtn.dataset.mfExempt === '1';
      var ncParty = (typeof parties !== 'undefined' ? parties : []).find(function (x) { return x && x.id === ncPid; });
      if (!ncParty || !isValidYM(ncYm)) return true;
      if (ncMark) {
        // Never mark a month that already has a deposit — that money must stay recorded.
        var ncLedger = computePartyFeeLedger(ncPid);
        if ((ncLedger.paidByMonth[ncYm] || 0) > 0) {
          if (typeof showToast === 'function') showToast('⚠️ આ મહિનો પહેલેથી જમા છે, તેથી લેવાયું નહીં તરીકે નોંધી શકાય નહીં');
          return true;
        }
        var askNcReason = (window.aymDialog && typeof window.aymDialog.prompt === 'function')
          ? window.aymDialog.prompt(fmtYM(ncYm) + ' — ' + mfT('કારણ (વૈકલ્પિક)'), '', { title: mfT('લેવામાં ન આવ્યું'), okText: 'નોંધો' })
          : Promise.resolve(null);
        askNcReason.then(function (ncReason) {
          if (ncReason === null) return;
          setExemptMonth(ncParty, ncYm, true, ncReason || '');
          if (typeof showToast === 'function') showToast('✅ ' + fmtYM(ncYm) + ' ' + mfT('લેવામાં ન આવ્યું') + ' તરીકે નોંધાયું');
          if (typeof persistAll === 'function') persistAll();
          renderLedgerDueCard();
          renderPartyPortalCard();
          if (typeof customRerender === 'function') customRerender();
          else rerenderScope(ncBtn.dataset.mfScope || 'ledger');
        });
        return true;
      } else {
        setExemptMonth(ncParty, ncYm, false, '');
        if (typeof showToast === 'function') showToast('✅ ' + fmtYM(ncYm) + ' સામાન્ય મહિનો તરીકે રાખ્યું');
      }
      if (typeof persistAll === 'function') persistAll();
      renderLedgerDueCard();
      renderPartyPortalCard();
      if (typeof customRerender === 'function') customRerender();
      else rerenderScope(ncBtn.dataset.mfScope || 'ledger');
      return true;
    }
    var editBtn = ev.target.closest('[data-mf-action="edit-party-fee"]');
    if (editBtn && editBtn.dataset.partyId) {
      var pid = editBtn.dataset.partyId;
      var p = (typeof parties !== 'undefined' ? parties : []).find(function (x) { return x && x.id === pid; });
      if (!p) return true;
      var curRate = Number(p.monthlyFee) > 0 ? String(p.monthlyFee) : '';
      var curStart = isValidYM(p.feeStartMonth) ? p.feeStartMonth : '';
      if (!(window.aymDialog && typeof window.aymDialog.prompt === 'function')) return true;
      window.aymDialog.prompt(p.name + ' માટે માસિક સભ્ય ફી (₹) લખો (ડિફોલ્ટ માટે ખાલી રાખો):', curRate, { title: 'માસિક ફી સેટિંગ', inputType: 'number', okText: 'આગળ' })
        .then(function (newRate) {
          if (newRate === null) return null;
          return window.aymDialog.prompt(p.name + ' માટે શરૂઆતનો મહિનો લખો (દા.ત. 2025-01, આપોઆપ માટે ખાલી રાખો):', curStart, { title: 'શરૂઆતનો મહિનો', placeholder: 'YYYY-MM', okText: 'સાચવો' })
            .then(function (newStart) {
              if (newStart === null) return;
              if (newRate.trim() === '') delete p.monthlyFee;
              else if (Number(newRate) > 0) p.monthlyFee = round2(newRate);
              if (newStart.trim() === '') delete p.feeStartMonth;
              else if (isValidYM(newStart.trim())) p.feeStartMonth = newStart.trim();
              if (typeof persistAll === 'function') persistAll();
              if (typeof showToast === 'function') showToast('✅ સભ્ય ફી સેટિંગ સચવાયું');
              renderLedgerDueCard();
              renderPartyPortalCard();
              if (typeof customRerender === 'function') customRerender();
            });
        });
      return true;
    }
    return false;
  }

  function handleCardClick(ev) {
    handleScopedClick(ev);
  }

  /* ==================== કુલ સભ્ય ફી MODULE ENHANCEMENT ==================== */
  function enhanceFeeModule(panel) {
    if (!panel) return;
    var isAdm = typeof isAdmin === 'function' ? isAdmin() : false;
    var origHtml = panel.innerHTML;

    var tabsHtml =
      '<div class="aym-mf-mod-tabs">' +
        '<button type="button" class="aym-mf-tab' + (uiState.moduleTab === 'entries' ? ' active' : '') + '" data-mf-tab="entries">સભ્ય ફીની નોંધો</button>' +
        '<button type="button" class="aym-mf-tab' + (uiState.moduleTab === 'pending' ? ' active' : '') + '" data-mf-tab="pending">બાકી સભ્ય ફી યાદી</button>' +
        (isAdm ? '<button type="button" class="aym-mf-tab' + (uiState.moduleTab === 'settings' ? ' active' : '') + '" data-mf-tab="settings">માસિક ફી સેટિંગ</button>' : '') +
      '</div>';

    var allPartiesList = (typeof parties !== 'undefined' && Array.isArray(parties)) ? parties : [];
    var myModPid = typeof getCurrentPartyId === 'function' ? getCurrentPartyId() : null;
    var activeModPid = isAdm ? uiState.modulePartyId : myModPid;
    if (isAdm && activeModPid && !allPartiesList.some(function (x) { return x && x.id === activeModPid; })) {
      activeModPid = '';
      uiState.modulePartyId = '';
    }

    function buildModuleCardBlock(showPicker) {
      var pickerHtml = '';
      if (isAdm && showPicker) {
        var sortedP = allPartiesList.slice().filter(Boolean).sort(function (a, b) {
          return String(a.name || '').localeCompare(String(b.name || ''));
        });
        var optsHtml = '<option value="">' + escHtml(mfT('— સભ્ય પસંદ કરો —')) + '</option>' + sortedP.map(function (p) {
          return '<option value="' + escHtml(p.id) + '"' + (p.id === activeModPid ? ' selected' : '') + '>' + escHtml(p.name || '—') + '</option>';
        }).join('');
        pickerHtml = '<div class="aym-mf-mod-pick"><label for="aymMfModPartyPick"><b><i class="fas fa-calendar-alt aym-mf-picker-icon"></i> ' + escHtml(mfT('માસિક ફી કાર્ડ:')) + '</b></label><select id="aymMfModPartyPick" data-mf-action="pick-mod-party">' + optsHtml + '</select>' +
          (activeModPid ? '<button type="button" class="aym-mf-row-btn" data-mf-action="clear-mod-party">' + escHtml(mfT('બંધ કરો')) + '</button>' : '') +
          '</div>';
      }
      if (!activeModPid) return pickerHtml;
      var modLedger = computePartyFeeLedger(activeModPid);
      var cardOpts = { scope: 'module', allowEdit: isAdm };
      if (isAdm && modLedger.party && modLedger.party.name) {
        cardOpts.titleHtml = '<span class="user-content">' + escHtml(modLedger.party.name) + '</span> — ' + escHtml(mfT('માસિક સભ્ય ફી સ્થિતિ'));
      } else {
        cardOpts.title = 'મારી માસિક સભ્ય ફી સ્થિતિ';
      }
      return pickerHtml + '<div class="aym-mf-card" id="aymModuleFeeCard">' + buildPartyFeeCardHtml(modLedger, uiState.moduleYear, cardOpts) + '</div>';
    }

    if (uiState.moduleTab === 'entries') {
      panel.innerHTML = tabsHtml + buildModuleCardBlock(true) + origHtml;
    } else if (uiState.moduleTab === 'pending') {
      var allP = allPartiesList;
      var role = (typeof currentSession !== 'undefined' && currentSession) ? currentSession.role : 'admin';
      if (role !== 'admin') allP = myModPid ? allP.filter(function (p) { return p && p.id === myModPid; }) : [];

      var rows = allP.map(function (p) { return computePartyFeeLedger(p.id); });
      var grandDue = rows.reduce(function (s, r) { return round2(s + r.totalDue); }, 0);
      var filtered = uiState.pendingOnly ? rows.filter(function (r) { return r.totalDue > 0; }) : rows;
      filtered.sort(function (a, b) { return b.totalDue - a.totalDue; });

      var trHtml = filtered.map(function (r) {
        var monthsStr = r.dueMonths.length
          ? r.dueMonths.map(function (d) { return fmtYM(d.month) + ' (' + fmtAmtLocal(d.due) + ')'; }).join(', ')
          : 'કોઈ બાકી નથી ✓';
        if (r.notCollectedMonths && r.notCollectedMonths.length) {
          monthsStr += (r.dueMonths.length ? ' · ' : '') + mfT('લેવાયું નહીં') + ': ' +
            r.notCollectedMonths.map(function (d) { return fmtYM(d.month) + ' (' + fmtAmtLocal(d.rate) + ')'; }).join(', ');
        }
        var isPicked = isAdm && r.partyId === activeModPid;
        var cardBtn = isAdm
          ? ' <button type="button" class="aym-mf-row-btn' + (isPicked ? ' is-active' : '') + '" data-mf-action="view-mod-party" data-party-id="' + escHtml(r.partyId) + '">' + escHtml(mfT(isPicked ? 'બંધ' : 'કાર્ડ')) + '</button>'
          : '';
        return '<tr><td><b>' + escHtml(r.party ? r.party.name : '—') + '</b>' + cardBtn + '</td>' +
          '<td>' + fmtAmtLocal(r.currentRate) + '</td>' +
          '<td class="aym-mf-pending-months">' + escHtml(monthsStr) + '</td>' +
          '<td class="amt aym-mf-pending-total ' + (r.totalDue > 0 ? 'is-due' : 'is-clear') + '">' + fmtAmtLocal(r.totalDue) + '</td></tr>';
      }).join('');

      panel.innerHTML = tabsHtml +
        buildModuleCardBlock(false) +
        '<div class="ns-fee-head"><div><div class="ns-fee-name">બાકી સભ્ય ફી યાદી</div>' +
          '<div class="ns-fee-count">કુલ સભ્યો: ' + filtered.length + ' · <button type="button" class="aym-mf-btn" data-mf-action="toggle-pending-only">' + (uiState.pendingOnly ? 'બધા સભ્યો બતાવો' : 'ફક્ત બાકી સભ્યો બતાવો') + '</button></div></div>' +
          '<div class="ns-fee-total"><small>કુલ બાકી રકમ</small><b class="aym-mf-grand-due">' + fmtAmtLocal(grandDue) + '</b></div></div>' +
        (filtered.length
          ? '<div class="ns-fee-table-wrap"><table class="ns-fee-table"><thead><tr><th scope="col">સભ્ય</th><th scope="col">માસિક ફી</th><th scope="col">બાકી મહિના</th><th scope="col" class="amt">કુલ બાકી</th></tr></thead><tbody>' + trHtml + '</tbody></table></div>'
          : '<div class="ns-fee-empty">કોઈ સભ્યની ફી બાકી નથી 🎉</div>');
    } else if (uiState.moduleTab === 'settings' && isAdm) {
      var cfg = loadConfig();
      var histRows = cfg.rateHistory.map(function (h, i) {
        return '<tr><td>' + escHtml(fmtYM(h.fromMonth)) + ' (' + escHtml(h.fromMonth) + ')</td><td><b>' + fmtAmtLocal(h.amount) + '</b></td></tr>';
      }).join('');
      panel.innerHTML = tabsHtml +
        '<div class="aym-mf-cfg-box">' +
          '<b>માસિક સભ્ય ફી દર અને ઇતિહાસ</b>' +
          '<p class="aym-mf-rate-history-note">ભવિષ્યમાં ફીનો દર બદલાય ત્યારે નવો મહિનો અને રકમ ઉમેરો — જૂના મહિના જૂના દરે જ ગણાશે.</p>' +
          '<div class="aym-mf-cfg-row">' +
            '<label for="aymMfNewFrom">લાગુ મહિનો (YYYY-MM):</label><input type="month" id="aymMfNewFrom" value="' + escHtml(currentYM()) + '">' +
            '<label for="aymMfNewAmt">રકમ (₹):</label><input type="number" id="aymMfNewAmt" class="aym-mf-rate-input" min="1" step="1" value="' + escHtml(String(cfg.defaultRate)) + '">' +
            '<button type="button" class="aym-mf-btn" data-mf-action="save-rate">દર સેવ કરો</button>' +
          '</div>' +
          '<div class="aym-mf-rate-history-wrap"><table class="ns-fee-table"><thead><tr><th scope="col">ક્યારથી લાગુ</th><th scope="col">માસિક ફી</th></tr></thead><tbody>' + histRows + '</tbody></table></div>' +
        '</div>';
    }

    if (!panel.__aymMfBound) {
      panel.__aymMfBound = true;
      function reopenFeeMod() {
        if (typeof window.openCustomModule === 'function' && typeof currentModuleId !== 'undefined' && currentModuleId) {
          window.openCustomModule(currentModuleId);
        }
      }
      panel.addEventListener('change', function (ev) {
        if (ev.target && ev.target.dataset && ev.target.dataset.mfAction === 'pick-mod-party') {
          uiState.modulePartyId = ev.target.value || '';
          reopenFeeMod();
        }
      });
      panel.addEventListener('click', function (ev) {
        if (handleScopedClick(ev, reopenFeeMod)) return;
        var clearP = ev.target.closest('[data-mf-action="clear-mod-party"]');
        if (clearP) { uiState.modulePartyId = ''; reopenFeeMod(); return; }
        var viewP = ev.target.closest('[data-mf-action="view-mod-party"]');
        if (viewP && viewP.dataset.partyId) {
          uiState.modulePartyId = (uiState.modulePartyId === viewP.dataset.partyId) ? '' : viewP.dataset.partyId;
          reopenFeeMod();
          return;
        }
        var tabBtn = ev.target.closest('[data-mf-tab]');
        if (tabBtn) {
          uiState.moduleTab = tabBtn.dataset.mfTab;
          if (typeof window.openCustomModule === 'function' && typeof currentModuleId !== 'undefined' && currentModuleId) {
            window.openCustomModule(currentModuleId);
          }
          return;
        }
        if (ev.target.closest('[data-mf-action="toggle-pending-only"]')) {
          uiState.pendingOnly = !uiState.pendingOnly;
          if (typeof window.openCustomModule === 'function' && typeof currentModuleId !== 'undefined' && currentModuleId) {
            window.openCustomModule(currentModuleId);
          }
          return;
        }
        if (ev.target.closest('[data-mf-action="save-rate"]')) {
          var fromEl = document.getElementById('aymMfNewFrom');
          var amtEl = document.getElementById('aymMfNewAmt');
          var fromVal = fromEl ? fromEl.value.trim() : '';
          var amtVal = round2(amtEl ? amtEl.value : 0);
          if (!isValidYM(fromVal) || !(amtVal > 0)) {
            if (typeof showToast === 'function') showToast('⚠️ યોગ્ય મહિનો અને રકમ લખો');
            return;
          }
          var c = loadConfig();
          c.defaultRate = amtVal;
          var existingIdx = c.rateHistory.findIndex(function (x) { return x.fromMonth === fromVal; });
          if (existingIdx >= 0) c.rateHistory[existingIdx].amount = amtVal;
          else c.rateHistory.push({ fromMonth: fromVal, amount: amtVal });
          c.rateHistory.sort(function (a, b) { return a.fromMonth.localeCompare(b.fromMonth); });
          saveConfig(c);
          if (typeof persistAll === 'function') persistAll();
          renderLedgerDueCard();
          renderPartyPortalCard();
          if (typeof showToast === 'function') showToast('✅ માસિક સભ્ય ફી દર સચવાયો');
          if (typeof window.openCustomModule === 'function' && typeof currentModuleId !== 'undefined' && currentModuleId) {
            window.openCustomModule(currentModuleId);
          }
        }
      });
    }
  }

  /* ==================== WIRE FORM LISTENERS ==================== */
  function bindFormListeners() {
    var form = document.getElementById('entryForm');
    if (!form || form.__aymMfBound) return;
    form.__aymMfBound = true;
    form.addEventListener('input', refreshEntryFeePanel);
    form.addEventListener('change', refreshEntryFeePanel);
    var obs = new MutationObserver(refreshEntryFeePanel);
    var rowsHost = document.getElementById('categoryAmountRows');
    if (rowsHost) obs.observe(rowsHost, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindFormListeners);
  } else {
    bindFormListeners();
  }

  if (document && typeof document.addEventListener === 'function') {
    document.addEventListener('aym:languagechange', function () {
      try {
        renderLedgerDueCard();
        renderPartyPortalCard();
        var feePanel = document.getElementById('nsMemberFeePanel');
        if (feePanel && !feePanel.classList.contains('is-hidden') && getComputedStyle(feePanel).display !== 'none' && typeof window.openCustomModule === 'function' && typeof currentModuleId !== 'undefined' && currentModuleId) {
          window.openCustomModule(currentModuleId);
        }
      } catch (_) {}
    });
  }

  window.AYM_MEMBER_FEE = {
    autoAllocatePayment: autoAllocatePayment,
    allocateToSelectedMonths: allocateToSelectedMonths,
    computePartyFeeLedger: computePartyFeeLedger,
    loadConfig: loadConfig,
    normalizeConfig: normalizeConfig,
    adoptConfig: adoptConfig,
    getRateForMonth: getRateForMonth,
    getPartyStartMonth: getPartyStartMonth,
    getExemptMonths: getExemptMonths,
    getExemptSet: getExemptSet,
    isExemptMonth: isExemptMonth,
    setExemptMonth: setExemptMonth,
    applyToEntry: applyToEntry,
    refreshEntryFeePanel: refreshEntryFeePanel,
    isMemberFeeName: isMemberFeeName,
    openMemberFeeLedger: openMemberFeeLedger,
    buildPartyFeeCardHtml: buildPartyFeeCardHtml,
    renderPartyAccountsCardHtml: renderPartyAccountsCardHtml,
    handleScopedClick: handleScopedClick,
    renderLedgerDueCard: renderLedgerDueCard,
    renderPartyPortalCard: renderPartyPortalCard,
    enhanceFeeModule: enhanceFeeModule,
    fmtYM: fmtYM
  };
})();
