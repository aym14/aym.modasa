
(function () {
  'use strict';

  /* ============ 1) સેટિંગ્સ → પાર્ટીઓ: નામ/મોબાઇલથી શોધ ============ */
  window.aymFilterParties = function (value, clearBox) {
    var box = document.getElementById('aymPartySearch');
    if (clearBox && box) { box.value = ''; value = ''; }
    var q = String(value || '').trim().toLowerCase();
    var qd = q.replace(/[^0-9]/g, '');
    var list = document.getElementById('partySettingsList');
    if (!list) return;
    var total = 0, shown = 0;
    Array.prototype.forEach.call(list.children, function (li) {
      if (li.dataset.aymNoResult === '1') { li.remove(); return; }
      total++;
      var txt = (li.dataset.search || li.textContent || '').toLowerCase();
      var tdigits = txt.replace(/[^0-9]/g, '');
      var hit = !q || txt.indexOf(q) !== -1 || (qd.length >= 3 && tdigits.indexOf(qd) !== -1);
      /* important — પંક્તિની grid ગોઠવણ સાથે પણ છુપાવવું કામ કરે */
      li.classList.toggle('is-hidden', !hit);
      if (hit) shown++;
    });
    if (q && shown === 0 && total) {
      var li = document.createElement('li');
      li.dataset.aymNoResult = '1';
      li.className = 'aym-empty-cta';
      li.innerHTML = '<b>“' + value.replace(/[<>&]/g, '') + '”</b> નામની કોઈ પાર્ટી મળી નહીં.<br>'
        + 'નામ ટૂંકું કરીને ફરી શોધો, અથવા નીચે “નવી પાર્ટી ઉમેરો” થી ઉમેરો.';
      list.appendChild(li);
    }
    var c = document.getElementById('partySearchCount');
    if (c) {
      if (q) c.textContent = shown ? (shown + ' પાર્ટી મળી' + (shown < total ? ' (' + total + ' માંથી)' : '')) : '';
      else c.textContent = total ? ('કુલ ' + total + ' પાર્ટી') : '';
    }
  };
  /* યાદી ફરી બનાય (સેવ/ડિલીટ પછી) તો ચાલુ શોધ ફરી લગાડો */
  var origRenderParties = window.renderSettingsParties;
  if (typeof origRenderParties === 'function') {
    window.renderSettingsParties = function () {
      var r = origRenderParties.apply(this, arguments);
      try {
        var box = document.getElementById('aymPartySearch');
        window.aymFilterParties(box ? box.value : '');
      } catch (e) {}
      return r;
    };
  }

  /* ============ 1b) સેટિંગમાં નવું ઉમેરો → તરત જ યાદીમાં દેખાય + ઝલકે ============ */
  window.aymFlashLast = function (listId, delay) {
    setTimeout(function () {
      var list = document.getElementById(listId);
      if (!list || !list.lastElementChild) return;
      var el = list.lastElementChild;
      el.classList.add('aym-flash-new');
      try { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
      setTimeout(function () { el.classList.remove('aym-flash-new'); }, 2400);
    }, delay || 90);
  };
  [['addCategoryFromSettings', 'categorySettingsList'],
   ['addCustomModule', 'moduleSettingsList'],
   ['addUserFromSettings', 'userSettingsList'],
   ['addLoanTerm', 'loanTermsSettingsList'],
   ['addGcTerm', 'gcTermsSettingsList'],
   ['addLoanSlab', 'loanSlabsList']].forEach(function (pair) {
    var name = pair[0], listId = pair[1], orig = window[name];
    if (typeof orig !== 'function') return;
    window[name] = function () {
      var r = orig.apply(this, arguments);
      window.aymFlashLast(listId);
      return r;
    };
  });

  /* ============ 1d) ખરેખર ડિલીટ થયું? — ચિહ્ન (tombstone) ============
 બે ફોન એકસાથે સિંક થાય ત્યારે "ક્લાઉડ પર નથી" ને "કોઈએ ડિલીટ કર્યું" ન
 ગણવું — એટલે ડિલીટ થયાનું અલગ ચિહ્ન રાખીએ છીએ. ============ */
  (function () {
    var TOMB_KEY = 'fm_deleted_v1';
    var CLEARED_KEY = 'fm_deleted_cleared_v1';
    var tomb = {};
    try { tomb = JSON.parse(localStorage.getItem(TOMB_KEY) || '{}') || {}; } catch (e) { tomb = {}; }
    window.AYM_TOMB = tomb;
    /* "આ સમય પહેલાંનાં ચિહ્ન માફ" — પ્રકાર પ્રમાણે (parties / users / entries).
       ચિહ્ન ફક્ત એક ડિવાઇસમાંથી કાઢવાથી કંઈ નથી થતું: બીજી ડિવાઇસ પોતાનાં ચિહ્ન
       ફરી ક્લાઉડ પર મોકલી દે છે. એટલે ક્લાઉડના લેજરમાં આ સમય સાથે નોંધાય છે, ને
       દરેક ડિવાઇસ સિંક વખતે એ પ્રકારનાં જૂનાં ચિહ્ન પોતાને ત્યાંથી કાઢી નાખે છે. */
    var cleared = {};
    try { cleared = JSON.parse(localStorage.getItem(CLEARED_KEY) || '{}') || {}; } catch (e) { cleared = {}; }
    function clearedTs(kind) { var v = Number(cleared[kind]) || 0; return v > 0 ? v : 0; }
    function kindOfKey(k) { return String(k).split(':')[0]; }
    window.aymTombClearedMap = function () {
      var out = {};
      Object.keys(cleared).forEach(function (k) { if (clearedTs(k)) out[k] = clearedTs(k); });
      return out;
    };
    window.aymTombApplyCleared = function (map) {
      if (!map || typeof map !== 'object') return 0;
      var dropped = 0;
      Object.keys(map).forEach(function (kind) {
        var ts = Number(map[kind]) || 0;
        if (ts <= clearedTs(kind)) return;
        cleared[kind] = ts;
        Object.keys(tomb).forEach(function (k) {
          if (kindOfKey(k) !== kind) return;
          if ((Number(tomb[k]) || 0) <= ts) { delete tomb[k]; dropped++; }
        });
      });
      try { localStorage.setItem(CLEARED_KEY, JSON.stringify(cleared)); } catch (e) {}
      if (dropped) saveTomb();
      return dropped;
    };
    function permanentLoanTombs() {
      var out = Object.create(null), kinds = { loanForms: 'form', moduleRecords: 'record', entries: 'entry', guarantorChangeForms: 'gc' };
      if (typeof window.aymLoanTombstoneIds !== 'function') return out;
      Object.keys(kinds).forEach(function (k) {
        try { var ids = window.aymLoanTombstoneIds(kinds[k]) || {}; Object.keys(ids).forEach(function (id) { out[k + ':' + id] = true; }); } catch (e) {}
      });
      return out;
    }
    function saveTomb() {
      try {
        var keys = Object.keys(tomb);
        if (keys.length > 600) {           /* સામાન્ય જૂનાં ચિહ્ન કાઢો; લોનનાં કાયમી IDs જાળવો */
          var permanent = permanentLoanTombs(), ordinary = keys.filter(function (k) { return !permanent[k]; });
          ordinary.sort(function (a, b) { return (tomb[b] || 0) - (tomb[a] || 0); })
              .slice(Math.max(0, 600 - (keys.length - ordinary.length))).forEach(function (k) { delete tomb[k]; });
        }
        localStorage.setItem(TOMB_KEY, JSON.stringify(tomb));
      } catch (e) {}
    }
    window.aymTombSave = saveTomb;
    /* Global reset: forget local deletion history too, so an old tombstone or
       recycle-bin copy cannot undo the server-authoritative reset. */
    window.aymTombReset = function () {
      Object.keys(tomb).forEach(function (k) { delete tomb[k]; });
      Object.keys(cleared).forEach(function (k) { delete cleared[k]; });
      try { localStorage.removeItem(TOMB_KEY); localStorage.removeItem(CLEARED_KEY); } catch (e) {}
      snap();
    };
    /* ફોનનાં જૂનાં ડિલીટ-ચિહ્ન કેટલાં છે? (સાઇન-ઇન પહેલાં જોવા માટે) */
    window.aymTombCount = function (kinds) {
      var all = Object.keys(tomb);
      if (!kinds || !kinds.length) return all.length;
      return all.filter(function (k) {
        return kinds.indexOf(String(k).split(':')[0]) >= 0;
      }).length;
    };
    /* 「આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બનાવો」ની પહેલી પગલી:
       એ જ પ્રકારનાં જૂનાં ચિહ્ન આ ડિવાઇસ પરથી કાઢી નાખો. રેકોર્ડને કંઈ થતું નથી —
       ફક્ત "આ ડિલીટ થયું છે" એવી નોંધ જાય છે, જેથી મર્જ વખતે પોતાના જ રેકોર્ડ
       કપાઈ ન જાય. બાકીનાં ચિહ્ન (કેટેગરી/મોડ્યુલ/લોન) જેમ છે તેમ રહે. */
    window.aymTombDropKinds = function (kinds) {
      var list = kinds && kinds.length ? kinds : [];
      if (!list.length) return 0;
      var dropped = 0;
      Object.keys(tomb).forEach(function (k) {
        if (list.indexOf(String(k).split(':')[0]) >= 0) { delete tomb[k]; dropped++; }
      });
      if (dropped) saveTomb();
      return dropped;
    };
    window.aymTombMerge = function (obj) {
      if (!obj || typeof obj !== 'object') return;
      var ch = false;
      Object.keys(obj).forEach(function (k) {
        var v = Number(obj[k]) || 0;
        if (!v || v <= clearedTs(kindOfKey(k))) return;   /* માફ થયેલું જૂનું ચિહ્ન પાછું ન આવે */
        if (v > (tomb[k] || 0)) { tomb[k] = v; ch = true; }
      });
      if (ch) saveTomb();
    };
    var KINDS = [
      ['entries', function () { return entries; }],
      ['parties', function () { return parties; }],
      ['categories', function () { return categories; }],
      ['users', function () { return users; }],
      ['messages', function () { return messages; }],
      ['moduleRecords', function () { return typeof moduleRecords !== 'undefined' ? moduleRecords : []; }],
      ['customModules', function () { return typeof customModules !== 'undefined' ? customModules : []; }],
      ['loanForms', function () { return typeof loanForms !== 'undefined' ? loanForms : []; }],
      ['guarantorChangeForms', function () { return typeof guarantorChangeForms !== 'undefined' ? guarantorChangeForms : []; }]
    ];
    var prev = {};
    /* અગાઉની યાદીમાં આઈડી નહીં, રેકોર્ડ પોતે રાખો — એ જ રીસાયકલ બિનમાં જાય છે. */
    function recs(g) { try { return (g() || []).filter(function (r) { return r && r.id; }); } catch (e) { return []; } }
    function snap() { KINDS.forEach(function (k) { prev[k[0]] = recs(k[1]); }); }
    snap();
    window.aymDeleteScan = function () {
      /* પહેલી વાર સિંક પૂરું ન થયું હોય તો ચિહ્ન ન બનાવો (ખાલી ફોન બધું ડિલીટ ન કરે).
         રીસાયકલ બિન તો સ્થાનિક જ છે, એટલે એ બધા કિસ્સામાં ભેગું થાય. */
      var seen = !!window.__aymSyncSeen;
      var changed = false, now = Date.now(), removed = [];
      KINDS.forEach(function (k) {
        var kind = k[0], cur = recs(k[1]), p = prev[kind];
        if (p && p.length) {
          var set = {};
          cur.forEach(function (r) { set[r.id] = 1; });
          p.forEach(function (r) {
            if (set[r.id]) return;
            removed.push({ kind: kind, record: r });
            /* ચિહ્ન "માફ" થયેલા સમય પછીનું જ હોવું જોઈએ, નહીં તો મર્જ વખતે કપાઈ જાય. */
            if (seen && !tomb[kind + ':' + r.id]) { tomb[kind + ':' + r.id] = Math.max(now, clearedTs(kind) + 1); changed = true; }
          });
          cur.forEach(function (r) { if (tomb[kind + ':' + r.id]) { delete tomb[kind + ':' + r.id]; changed = true; } });
        }
        prev[kind] = cur;
      });
      if (changed) saveTomb();
      /* રીસાયકલ બિન: જે ગયું એ પાછું લાવી શકાય (આ ડિવાઇસ પર, ૩૦ દિવસ). */
      if (removed.length && typeof window.aymRecycleAdd === 'function') {
        try { window.aymRecycleAdd(removed, !!window.__aymCloudApply); } catch (e) {}
      }
      return changed;
    };
    /* ---------- દરેક લખાણ પર આપોઆપ updatedAt ----------
       Sorting by "છેલ્લે બદલાયેલ", the Admin/Party latest-backup viewer and the
       three-way merge all lean on updatedAt, yet most write paths never stamp
       it — a record edited today still claimed last week. Stamping inside
       persistAll covers every collection at once, and a cheap rolling hash keeps
       the memory flat even on a big ledger. A pull from the cloud is not a local
       edit, so that persist is skipped and no echo is created. */
    var stampSigs = Object.create(null), stampCount = 0, STAMP_LIMIT = 60000;
    function hashOf(text) {
      var h = 2166136261;
      for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
      return h >>> 0;
    }
    window.aymStampUpdatedScan = function () {
      if (stampCount > STAMP_LIMIT) return false;
      var changed = false;
      KINDS.forEach(function (k) {
        var kind = k[0], list;
        try { list = k[1](); } catch (e) { return; }
        if (!Array.isArray(list) || !list.length) return;
        var nowIso = '';
        list.forEach(function (r) {
          if (!r || typeof r !== 'object' || !r.id) return;
          var key = kind + ':' + r.id, text;
          try { text = JSON.stringify(r); } catch (e) { return; }
          var sig = hashOf(text), prev = stampSigs[key];
          if (prev === undefined) {
            if (stampCount++ > STAMP_LIMIT) return;
            stampSigs[key] = sig;
            return;                                  /* પહેલી વાર: આધાર-રેખા */
          }
          if (prev === sig) return;
          if (!nowIso) nowIso = new Date().toISOString();
          r.updatedAt = nowIso;
          try { stampSigs[key] = hashOf(JSON.stringify(r)); } catch (e) { stampSigs[key] = sig; }
          changed = true;
        });
      });
      return changed;
    };
    var origPersist = window.persistAll;
    if (typeof origPersist === 'function') {
      var wrapped = function () {
        try { window.aymDeleteScan(); } catch (e) {}
        return origPersist.apply(this, arguments);
      };
      wrapped.__aymTomb = true;
      window.persistAll = wrapped;
      try { persistAll = wrapped; } catch (e) {}
    }
  })();

  /* ============ 1e) રીસાયકલ બિન — ડિલીટ કરેલું ૩૦ દિવસ પાછું લાવી શકાય ============
     ડિલીટ કરતાં જ રેકોર્ડ આ ડિવાઇસના બિનમાં ઊતરે છે (ક્લાઉડમાં નહીં — બિન ફક્ત એડમિન
     ડિવાઇસ પર રહે છે). ૩૦ દિવસ પછી કે બિન ખાલી કરતાં એ કાયમ માટે જાય છે.
     「પાછું લાવો」 રેકોર્ડ પાછો મૂકે છે ને એનું ડિલીટ-ચિહ્ન કાઢી નાખે છે, એટલે
     બીજા ડિવાઇસ પર પણ એ પાછું આવે છે. */
  (function () {
    var BIN_KEY = 'fm_recycle_v1';
    var TTL = 30 * 24 * 60 * 60 * 1000;
    var MAX_BATCHES = 60;
    var bin = [];
    var loaded = false;
    window.aymRecycleError = '';
    function load() {
      if (loaded) return;
      loaded = true;
      try {
        var raw = JSON.parse(localStorage.getItem(BIN_KEY) || '[]');
        bin = Array.isArray(raw) ? raw.filter(function (b) { return b && Array.isArray(b.items); }) : [];
      } catch (e) { bin = []; }
    }
    function save() {
      var dropped = 0;
      for (var attempt = 0; attempt < 5; attempt++) {
        try {
          localStorage.setItem(BIN_KEY, JSON.stringify(bin));
          /* જૂનાં બેચ કાપીને લખાયું હોય તો એ વાત યાદ રહે (UI માં બતાવવા). */
          window.aymRecycleDropped = dropped;
          window.aymRecycleError = dropped ? 'storage_full' : '';
          return true;
        } catch (e) {
          /* સ્ટોરેજ ભરાઈ ગયું: સૌથી જૂનાં અડધાં બેચ કાઢીને ફરી પ્રયાસ. */
          window.aymRecycleError = 'storage_full';
          if (!bin.length) return false;
          var cut = Math.max(1, Math.floor(bin.length / 2));
          dropped += cut;
          bin = bin.slice(cut);
        }
      }
      return false;
    }
    function permanent(kind, record) {
      if (!record) return false;
      var kinds = { entries: 'entry', moduleRecords: 'record', loanForms: 'form', guarantorChangeForms: 'gc' };
      var own = kinds[kind], marked = typeof window.aymLoanDeletedId === 'function' ? window.aymLoanDeletedId : function () { return false; };
      var flag = window.AYMLoanStore && typeof window.AYMLoanStore.deletionFlag === 'function' ? window.AYMLoanStore.deletionFlag(record) : false;
      if (own && marked(own, record.id)) return true;
      if (kind === 'guarantorChangeForms') return (record.voided === true || record.deleted === true || record.isDeleted === true || !!record.deletedAt || ['void','voided','deleted'].indexOf(String(record.status || '').trim().toLowerCase()) >= 0) || (record.loanRecordId && marked('record', record.loanRecordId)) || (record.loanFormId && marked('form', record.loanFormId));
      if (kind === 'loanForms' || kind === 'moduleRecords') return flag || (record.loanRecordId && marked('record', record.loanRecordId)) || (record.loanFormId && marked('form', record.loanFormId));
      return kind === 'entries' && ((record.loanFormId && marked('form', record.loanFormId)) || (record.linkedRecordId && marked('record', record.linkedRecordId)) || (flag && (record.loanFormId || record.linkedRecordId || record.cloudFormId || record.loanType || record.linkedType === 'module_given')));
    }
    function prune() {
      var now = Date.now(), before = bin.length, removed = false;
      bin = bin.filter(function (b) { return (Number(b.deletedAt) || 0) + TTL > now; });
      bin.forEach(function (b) { var n = b.items.length; b.items = b.items.filter(function (it) { return it && !permanent(it.kind, it.record); }); if (b.items.length !== n) removed = true; });
      bin = bin.filter(function (b) { return b.items.length; });
      if (bin.length > MAX_BATCHES) bin = bin.slice(bin.length - MAX_BATCHES);
      return removed || before !== bin.length;
    }
    function refresh() { load(); if (prune()) save(); return bin; }
    window.aymRecyclePruneLoan = function () { return refresh(); };
    function adminOn() { try { return typeof isAdmin === 'function' && isAdmin(); } catch (e) { return false; } }
    function listOf(kind) {
      try {
        switch (kind) {
          case 'entries': return entries;
          case 'parties': return parties;
          case 'categories': return categories;
          case 'users': return users;
          case 'messages': return messages;
          case 'moduleRecords': return moduleRecords;
          case 'customModules': return customModules;
          case 'loanForms': return loanForms;
          case 'guarantorChangeForms': return guarantorChangeForms;
        }
      } catch (e) { return null; }
      return null;
    }
    var KIND_LABEL = {
      parties: 'પાર્ટી', entries: 'એન્ટ્રી', users: 'લોગિન', messages: 'સંદેશ',
      moduleRecords: 'લોન રેકોર્ડ', loanForms: 'લોન અરજી', guarantorChangeForms: 'જામીન ફોર્મ',
      categories: 'કેટેગરી', customModules: 'મોડ્યુલ'
    };
    function summarize(batch) {
      var counts = {}, names = [];
      (batch.items || []).forEach(function (it) {
        counts[it.kind] = (counts[it.kind] || 0) + 1;
        if (it.kind === 'parties' && it.record && it.record.name) names.push(String(it.record.name));
      });
      var parts = Object.keys(counts).map(function (k) { return (counts[k] + ' ' + (KIND_LABEL[k] || k)); });
      return { counts: counts, names: names, text: parts.join(' · '), total: (batch.items || []).length };
    }
    function redraw() { try { if (typeof window.aymRecycleRender === 'function') window.aymRecycleRender(); } catch (e) {} }

    /* ડિલીટ થયેલા રેકોર્ડ (એક જ પર્સિસ્ટમાં ગયેલા બધા) બિનમાં મૂકો. */
    window.aymRecycleAdd = function (removed, fromCloud) {
      if (!removed || !removed.length || !adminOn()) return null;
      var items = [];
      removed.forEach(function (r) {
        if (!r || !r.record || !r.record.id || permanent(r.kind, r.record)) return;
        var copy;
        try { copy = JSON.parse(JSON.stringify(r.record)); } catch (e) { return; }
        items.push({ kind: String(r.kind || ''), record: copy });
      });
      if (!items.length) return null;
      load(); prune();
      /* એ જ રેકોર્ડ ફરી ડિલીટ થાય તો જૂનો બેચ કાઢી નાખો — બિનમાં એક જ નકલ રહે. */
      var ids = {};
      items.forEach(function (it) { ids[it.kind + ':' + it.record.id] = 1; });
      bin = bin.filter(function (b) {
        return !b.items.some(function (it) { return it.record && ids[it.kind + ':' + it.record.id]; });
      });
      var batch = {
        id: 'rb' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        deletedAt: Date.now(),
        fromCloud: !!fromCloud,
        items: items
      };
      bin.push(batch);
      prune();
      save();
      redraw();
      return batch.id;
    };

    window.aymRecycleList = function () {
      return refresh().slice().reverse().map(function (b) {
        var s = summarize(b);
        return {
          id: b.id, deletedAt: Number(b.deletedAt) || 0, fromCloud: !!b.fromCloud,
          total: s.total, text: s.text, names: s.names,
          daysLeft: Math.max(0, Math.ceil(((Number(b.deletedAt) || 0) + TTL - Date.now()) / (24 * 60 * 60 * 1000)))
        };
      });
    };

    window.aymRecycleRestore = function (batchId) {
      if (!adminOn()) return -1;
      refresh();
      var idx = -1;
      for (var i = 0; i < bin.length; i++) if (bin[i] && bin[i].id === batchId) { idx = i; break; }
      if (idx < 0) return -1;
      var batch = bin[idx], nowIso = new Date().toISOString(), restored = 0;
      batch.items.forEach(function (it) {
        var list = listOf(it.kind);
        if (!list || !it.record || !it.record.id || permanent(it.kind, it.record)) return;
        if (list.some(function (r) { return r && r.id === it.record.id; })) return;
        var copy;
        try { copy = JSON.parse(JSON.stringify(it.record)); } catch (e) { return; }
        /* નવો સમય: જૂનું ડિલીટ-ચિહ્ન (બીજા ડિવાઇસ પર) આ રેકોર્ડને ફરી કાપી ન શકે. */
        copy.updatedAt = nowIso;
        list.push(copy);
        try { if (window.AYM_TOMB) delete window.AYM_TOMB[it.kind + ':' + copy.id]; } catch (e) {}
        restored++;
      });
      try { if (typeof window.aymTombSave === 'function') window.aymTombSave(); } catch (e) {}
      bin.splice(idx, 1);
      save();
      try { if (typeof persistAll === 'function') persistAll(); } catch (e) {}
      ['populatePartyList', 'refreshAllSelects', 'refreshEntryViews', 'renderSettingsParties',
       'renderSettingsUsers', 'renderAvailableGuarantorsView', 'updateLoanFormGuarantorDatalist',
       'updateGcAvailablePartyDatalist'].forEach(function (fn) {
        try { if (typeof window[fn] === 'function') window[fn](); } catch (e) {}
      });
      redraw();
      return restored;
    };

    window.aymRecycleEmpty = function () {
      if (!adminOn()) return false;
      load(); bin = []; save(); redraw();
      return true;
    };
    window.aymRecycleReset = function () {
      load(); bin = [];
      try { localStorage.removeItem(BIN_KEY); } catch (e) {}
      save(); redraw();
      return true;
    };

    window.aymRecycleRender = function () {
      var box = document.getElementById('aymRecycleList');
      var note = document.getElementById('aymRecycleStatus');
      if (!box && !note) return;
      var rows = [];
      try { rows = window.aymRecycleList(); } catch (e) { rows = []; }
      if (note) {
        note.textContent = rows.length
          ? rows.length + ' વખતનું ડિલીટ · કુલ ' + rows.reduce(function (n, r) { return n + r.total; }, 0) + ' રેકોર્ડ · ૩૦ દિવસ પછી કાયમ માટે જશે'
          : 'બિન ખાલી છે — હવે ડિલીટ કરેલું અહીં દેખાશે.';
        if (window.aymRecycleError === 'storage_full') note.textContent += ' · ⚠️ સ્ટોરેજ ભરાઈ ગયું: જૂનાં બેચ કપાઈ ગયાં';
      }
      if (!box) return;
      box.textContent = '';
      if (!rows.length) return;
      rows.forEach(function (r) {
        var row = document.createElement('div');
        row.className = 'settings-recycle-row';
        var info = document.createElement('div');
        info.className = 'settings-recycle-item-info';
        var title = document.createElement('div');
        title.className = 'settings-recycle-item-title';
        title.textContent = (r.names.length ? r.names.slice(0, 3).join(', ') + (r.names.length > 3 ? '…' : '') + ' — ' : '') + r.text;
        var meta = document.createElement('div');
        meta.className = 'settings-recycle-item-meta';
        var when = '';
        try { when = new Date(r.deletedAt).toLocaleString('gu-IN'); } catch (e) { when = new Date(r.deletedAt).toISOString(); }
        meta.textContent = when + ' · ' + (r.fromCloud ? 'ક્લાઉડ સિંક પછી દૂર થયેલ' : 'આ ડિવાઇસ પર ડિલીટ કરેલ') + ' · ' + r.daysLeft + ' દિવસ બાકી';
        info.appendChild(title); info.appendChild(meta);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-sm settings-recycle-restore-button';
        btn.textContent = '↩ પાછું લાવો';
        btn.addEventListener('click', function () {
          if (!confirm('આ ડિલીટ કરેલું પાછું લાવવું?\n\n' + r.text + '\n\nરેકોર્ડ પાછા લેજરમાં આવશે ને ક્લાઉડ પર પણ સિંક થશે.')) return;
          var n = window.aymRecycleRestore(r.id);
          if (n < 0) { try { showToast('⚠️ આ બેચ હવે બિનમાં નથી'); } catch (e) {} return; }
          try { showToast('✅ ' + n + ' રેકોર્ડ પાછા આવ્યા' + (n < r.total ? ' (' + (r.total - n) + ' પહેલેથી હાજર)' : '')); } catch (e) {}
        });
        row.appendChild(info); row.appendChild(btn);
        box.appendChild(row);
      });
    };
    refresh();
  })();

  /* ============ 1c) સંદેશા — લાઇવ આવે (ક્લાઉડથી પણ), બેજ + ટોસ્ટ ============ */
  (function () {
    function isPartySide() {
      try { return currentSession && (currentSession.role === 'party' || currentSession.role === 'viewer'); } catch (e) { return false; }
    }
    function unreadTotal() {
      try {
        if (!currentSession) return 0;
        if (isPartySide()) {
          var pid = getCurrentPartyId();
          return pid ? messages.filter(function (m) { return m && m.partyId === pid && m.fromRole === 'admin' && !m.readByParty; }).length : 0;
        }
        return messages.filter(function (m) { return m && m.fromRole !== 'admin' && !m.readByAdmin; }).length;
      } catch (e) { return 0; }
    }
    function viewOpen() {
      var v = document.getElementById('viewMessages');
      if (!v) return false;
      try { return !!v.offsetParent && getComputedStyle(v).display !== 'none'; } catch (e) { return false; }
    }
    function newest() {
      var best = null;
      var partySide = isPartySide();
      var partyId = partySide ? getCurrentPartyId() : '';
      (messages || []).forEach(function (m) {
        if (!m) return;
        var incoming = partySide
          ? (partyId && m.partyId === partyId && m.fromRole === 'admin' && !m.readByParty)
          : (m.fromRole !== 'admin' && !m.readByAdmin);
        if (!incoming) return;
        if (!best || (Date.parse(m.timestamp) || 0) >= (Date.parse(best.timestamp) || 0)) best = m;
      });
      return best;
    }
    function paintBadges(n) {
      document.querySelectorAll('[data-ns-task-badge],.ns-dock-badge').forEach(function (el) {
        if (n > 0) { el.textContent = n; el.classList.remove('is-hidden'); }
        else el.classList.add('is-hidden');
      });
    }
    function cloudOn() {
      try {
        var pr = (cloudCfg && (cloudCfg.provider || 'jsonbin')) || 'jsonbin';
        if (!cloudCfg || !cloudCfg.autoSync) return false;
        if (pr === 'supabase') return !!(cloudCfg.autoSync && typeof isAdmin === 'function' && isAdmin() && supabaseLoadSession());
        if (pr === 'server') return !!String(cloudCfg.serverUrl || '').trim();
        if (pr === 'github') return !!(cloudCfg.ghToken && cloudCfg.ghOwner && cloudCfg.ghRepo);
        return !!(cloudCfg.apiKey && cloudCfg.binId);
      } catch (e) { return false; }
    }
    function paintNote() {
      try {
        var host = document.getElementById('msgList');
        if (!host || !host.parentNode) return;
        var note = document.getElementById('aymMsgCloudNote');
        if (!note) {
          note = document.createElement('div');
          note.id = 'aymMsgCloudNote';
          note.className = 'aym-msg-cloud-note';
          note.innerHTML = '⚠️ ક્લાઉડ સિંક બંધ છે — સંદેશા ફક્ત આ ફોનમાં જ રહેશે. <b>સેટિંગ → ક્લાઉડ</b> માં Auto Sync ચાલુ કરો, પછી એડમિન અને પાર્ટી વચ્ચે સંદેશા આપોઆપ આવ-જાય.';
          host.parentNode.insertBefore(note, host);
        }
        note.classList.toggle('is-hidden', cloudOn());
      } catch (e) {}
    }
    window.aymRefreshMessages = function (quiet) {
      try {
        if (!currentSession) return;
        paintNote();
        var open = viewOpen();
        if (open && typeof loadMessages === 'function') loadMessages();
        else if (typeof updateUnreadBadge === 'function') updateUnreadBadge();
        var n = unreadTotal();
        paintBadges(n);
        var fresh = newest();
        var partySide = isPartySide();
        var notifyPartyId = partySide ? (getCurrentPartyId() || '') : '';
        var sessionKey = partySide ? 'party:' + notifyPartyId : 'staff:' + currentSession.role;
        var seenBySession = window.__aymLastMsgIds;
        if (!seenBySession || typeof seenBySession !== 'object') seenBySession = {};
        var lastId = seenBySession[sessionKey] || '';
        if (fresh && fresh.id && fresh.id !== lastId) {
          var forMe = partySide ? fresh.fromRole === 'admin' : fresh.fromRole !== 'admin';
          if (forMe && !quiet && !open && lastId) {
            showToast('💬 નવો સંદેશ' + (fresh.fromName ? ' — ' + fresh.fromName : ''));
          }
          seenBySession[sessionKey] = fresh.id;
          window.__aymLastMsgIds = seenBySession;
        }
        window.__aymUnreadPrev = n;
      } catch (e) {}
    };
    try {
      if (typeof LedgerEvents !== 'undefined' && LedgerEvents.on) {
        LedgerEvents.on('data:changed', function () { setTimeout(function () { window.aymRefreshMessages(false); }, 80); });
      }
    } catch (e) {}
    /* ક્લાઉડથી ડેટા આવે પણ data:changed ન થાય તો પણ 15 સેકન્ડે એક વાર તાજું */
    setInterval(function () { try { window.aymRefreshMessages(true); } catch (e) {} }, 15000);
  })();

  /* ============ 1e) લોન ફોર્મ — સ્ટેટસ લાઇવ બદલાય + તરત સિંક ============ */
  (function () {
    function loanViewOpen() {
      try {
        var v = document.getElementById('viewLoanForm');
        return !!(v && v.offsetParent && getComputedStyle(v).display !== 'none');
      } catch (e) { return false; }
    }
    function editorOpen() {
      try { var ed = document.getElementById('loanFormEditorView'); return !!(ed && !ed.classList.contains('is-hidden')); } catch (e) { return false; }
    }
    var prevStatus = {};
    function snapshot() {
      try { (loanForms || []).forEach(function (f) { if (f && f.id) prevStatus[f.id] = f.status; }); } catch (e) {}
    }
    window.aymLiveRefresh = function (quiet) {
      try {
        if (!currentSession) return;
        var list = loanForms || [];
        var changed = [];
        list.forEach(function (f) {
          if (!f || !f.id) return;
          var old = prevStatus[f.id];
          if (old && old !== f.status) changed.push({ f: f, from: old, to: f.status });
        });
        snapshot();
        /* પાર્ટી/વ્યુઅરને જાણ થાય કે એડમિને નિર્ણય લીધો */
        changed.forEach(function (c) {
          if (isAdminView()) return;
          if (c.to === 'accepted') showToast('✅ તમારી લોન અરજી મંજૂર થઈ' + (c.f.comNo ? ' — ' + c.f.comNo : ''));
          else if (c.to === 'rejected') showToast('❌ લોન અરજી નામંજૂર' + (c.f.comNo ? ' — ' + c.f.comNo : '') + (c.f.reviewNote ? ' — ' + c.f.reviewNote : ''));
        });
        /* ખુલ્લી સ્ક્રીન તાજી કરો */
        if (loanViewOpen()) {
          try { if (typeof renderLoanFormsList === 'function') renderLoanFormsList(); } catch (e) {}
          try { if (typeof updateLoanFormBadge === 'function') updateLoanFormBadge(); } catch (e) {}
          if (editorOpen() && typeof editingLoanForm !== 'undefined' && editingLoanForm) {
            var fresh = (loanForms || []).find(function (x) { return x.id === editingLoanForm.id; });
            if (fresh && fresh.status !== editingLoanForm.status) {
              editingLoanForm = JSON.parse(JSON.stringify(fresh));
              try { if (typeof refreshLoanFormReadonlyBanner === 'function') refreshLoanFormReadonlyBanner(); } catch (e) {}
              try { if (typeof setLoanFormReadonly === 'function') setLoanFormReadonly(true); } catch (e) {}
              var acc = document.getElementById('btnLoanAccept'), rej = document.getElementById('btnLoanReject');
              if (acc) acc.classList.add('is-hidden');
              if (rej) rej.classList.add('is-hidden');
            }
          }
        } else {
          try { if (typeof updateLoanFormBadge === 'function') updateLoanFormBadge(); } catch (e) {}
        }
        if (typeof window.aymRefreshMessages === 'function') window.aymRefreshMessages(true);
      } catch (e) {}
    };
    function isAdminView() { try { return currentSession && currentSession.role === 'admin'; } catch (e) { return false; } }
    snapshot();
    try {
      if (typeof LedgerEvents !== 'undefined' && LedgerEvents.on) {
        LedgerEvents.on('data:changed', function () { setTimeout(function () { window.aymLiveRefresh(false); }, 120); });
      }
    } catch (e) {}
    setInterval(function () { try { window.aymLiveRefresh(true); } catch (e) {} }, 6000);
    /* મંજૂરી / નામંજૂરી / સબમિટ પછી તરત ક્લાઉડ પર મોકલો */
    ['confirmLoanAccept', 'banLoanForm', 'submitLoanForm', 'saveLoanFormDraft'].forEach(function (name) {
      var orig = window[name];
      if (typeof orig !== 'function') return;
      window[name] = function () {
        var r = orig.apply(this, arguments);
        try { if (typeof window.aymSyncNow === 'function') setTimeout(window.aymSyncNow, 250); } catch (e) {}
        return r;
      };
    });
  })();

  /* ============ 1f) સ્ક્રીન ખોલો કે તરત તાજો ડેટા (બીજા ફોનનો પણ) ============ */
  (function () {
    var WATCH = ['loanForm', 'messages', 'entries', 'reports', 'home', 'guarantorChange', 'availableGuarantors'];
    var origSidebar = window.sidebarAction;
    if (typeof origSidebar === 'function') {
      window.sidebarAction = function (name) {
        var r = origSidebar.apply(this, arguments);
        try {
          if (WATCH.indexOf(name) >= 0 && typeof window.aymPullNow === 'function') setTimeout(window.aymPullNow, 120);
        } catch (e) {}
        return r;
      };
    }
    /* એપ ફરી સામે આવે / નેટ પાછું આવે → તરત */
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && typeof window.aymPullNow === 'function') setTimeout(window.aymPullNow, 120);
    });
  })();

  /* ============ 1g) હિસાબ વિભાગ — સભ્ય ફી · વિતરણની વિગત · લોનની વિગત ============
 પાર્ટી પોતાનું બધું એક જગ્યાએ જુએ; એડમિન એ જ રીતે દરેક પાર્ટીનું (અને
     "બધા સભ્યો" માં બધાનો સરવાળો) જુએ. કોઈ ડેટા બદલાતો નથી — ફક્ત જોવાનું. */
  (function () {
    var SEL_PID = '';

    function nm(x) { return String((x && x.name) || '').replace(/\s+/g, ''); }
    function money(n) { return '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    function dt(d) {
      if (!d) return '—';
      try { var x = new Date(d); if (isNaN(x.getTime())) return String(d); return x.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); }
      catch (e) { return String(d); }
    }
    function esc2(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function mine() { try { return currentSession && (currentSession.role === 'party' || currentSession.role === 'viewer'); } catch (e) { return false; } }
    function myPid() { try { return getCurrentPartyId() || (currentSession && currentSession.partyId) || ''; } catch (e) { return ''; } }
    function moduleNameOf(id) {
      try { var m = (customModules || []).find(function (x) { return x.id === id; }); return m ? String(m.name || '') : ''; } catch (e) { return ''; }
    }
    function feeCats() {
      var out = {};
      try { (categories || []).forEach(function (c) { if (nm(c).indexOf('સભ્યફી') !== -1) out[c.id] = true; }); } catch (e) {}
      return out;
    }
    function feeList(pid) {
      var cats = feeCats(), out = [];
      (entries || []).forEach(function (e) {
        if (!e || e.type !== 'income' || !cats[e.categoryId]) return;
        if (pid && e.partyId !== pid) return;
        out.push(e);
      });
      return out.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    }
    function distRecords(pid) {
      var out = [];
      (moduleRecords || []).forEach(function (r) {
        if (!r || !r.partyId) return;
        if (pid && r.partyId !== pid) return;
        var mn = moduleNameOf(r.moduleId);
        if (mn.indexOf('વિતરણ') === -1) return;
        out.push(r);
      });
      return out.sort(function (a, b) { return String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')); });
    }
    function distEntries(pid) {
      var out = [];
      (entries || []).forEach(function (e) {
        if (!e || !e.partyId) return;
        if (pid && e.partyId !== pid) return;
        var c = (categories || []).find(function (x) { return x.id === e.categoryId; });
        var cn = nm(c);
        if (cn.indexOf('વિતરણ') === -1) return;
        out.push(e);
      });
      return out.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    }
    function loanRecords(pid) {
      var out = [];
      (moduleRecords || []).forEach(function (r) {
        if (!r || !r.partyId) return;
        if (pid && r.partyId !== pid) return;
        if (moduleNameOf(r.moduleId).indexOf('લોન') === -1) return;
        out.push(r);
      });
      return out;
    }
    function paidOf(rec) { try { return typeof getRecordPrincipalPaid === 'function' ? getRecordPrincipalPaid(rec) : 0; } catch (e) { return 0; } }
    function dueOf(rec) { try { return typeof getRecordOutstanding === 'function' ? getRecordOutstanding(rec) : 0; } catch (e) { return 0; } }
    function sum(arr, k) { return arr.reduce(function (s, x) { return s + Number((k ? x[k] : x) || 0); }, 0); }

    function card(title, icon, total, rows, emptyMsg) {
      return '<div class="pa-card"><div class="pa-card-head"><span><i class="fas ' + icon + '"></i> ' + title + '</span>' +
        '<b class="pa-total">' + total + '</b></div>' +
        (rows.length ? '<div class="pa-rows">' + rows.join('') + '</div>' : '<div class="pa-empty">' + emptyMsg + '</div>') + '</div>';
    }
    function row3(a, b, c, cls) {
      return '<div class="pa-row"><span class="pa-l">' + a + '</span><span class="pa-m">' + b + '</span><span class="pa-r ' + (cls || '') + '">' + c + '</span></div>';
    }

    function detailHtml(pid) {
      var p = (parties || []).find(function (x) { return x.id === pid; }) || {};
      var fees = feeList(pid), dist = distRecords(pid), dEnt = distEntries(pid), lrecs = loanRecords(pid);
      var feeRows = fees.slice(0, 40).map(function (e) { return row3(dt(e.date), esc2(e.remarks || e.note || 'સભ્ય ફી'), money(e.amount), 'in'); });
      var distRows = (dist.concat(dEnt)).slice(0, 40).map(function (r) {
        var t = moduleNameOf(r.moduleId) || (r.remarks || r.note || 'વિતરણ');
        return row3(dt(r.date || r.createdAt), esc2(t), money(r.amount) , 'out');
      });
      var loanRows = [];
      lrecs.slice(0, 30).forEach(function (r) {
        loanRows.push(row3(dt(r.loanDate || r.date || r.createdAt), 'ચાલુ લોન · ચૂકવેલ ' + money(paidOf(r)), money(r.amount) + '<br><small class="pa-loan-due">બાકી ' + money(dueOf(r)) + '</small>'));
      });
      var head = '<div class="pa-head"><div class="pa-name">' + esc2(p.name || '—') + '</div><div class="pa-sub">' +
        esc2([p.mobile, p.fatherName || p.guardianName, p.occupation].filter(Boolean).join(' · ')) + '</div></div>';
      return head +
        card('કુલ સભ્ય ફી', 'fa-ticket-alt', money(sum(fees, 'amount')), feeRows, 'હજુ સભ્ય ફીની કોઈ નોંધ નથી.') +
        card('વિતરણની વિગત', 'fa-gift', money(sum(dist, 'amount') + sum(dEnt, 'amount')), distRows, 'વિતરણની કોઈ નોંધ નથી.') +
        card('લોનની વિગત', 'fa-landmark', money(sum(lrecs, 'amount')), loanRows, 'કોઈ લોન નોંધ નથી.');
    }

    function allHtml() {
      var rows = [];
      (parties || []).forEach(function (p) {
        var f = sum(feeList(p.id), 'amount'), d = sum(distRecords(p.id), 'amount') + sum(distEntries(p.id), 'amount'), l = sum(loanRecords(p.id), 'amount');
        if (!f && !d && !l) return;
        rows.push('<tr><td><strong>' + esc2(p.name) + '</strong><br><small class="pa-member-mobile">' + esc2(p.mobile || '') + '</small></td>' +
          '<td class="in pa-numeric">' + money(f) + '</td>' +
          '<td class="out pa-numeric">' + money(d) + '</td>' +
          '<td class="pa-numeric">' + money(l) + '</td>' +
          `<td class="pa-action-cell"><button type="button" class="btn btn-primary btn-xs" data-aym-click="dd540bd2" data-aym-args="${encodeURIComponent(JSON.stringify([p.id]))}"><i class="fas fa-eye"></i> જુઓ</button></td></tr>`);
      });
      if (!rows.length) return '<div class="pa-empty pa-empty--spaced">હજુ કોઈ સભ્યનો હિસાબ નથી.</div>';
      return '<div class="table-wrapper"><table class="pa-table"><thead><tr><th scope="col">સભ્ય</th><th scope="col" class="pa-numeric-head">સભ્ય ફી</th><th scope="col" class="pa-numeric-head">વિતરણ</th><th scope="col" class="pa-numeric-head">લોન</th><th scope="col"></th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>' +
        '<div class="pa-hint"><i class="fas fa-circle-info"></i> કોઈ સભ્યની વિગત જોવા "જુઓ" દબાવો.</div>';
    }

    function render() {
      var body = document.getElementById('partyAccountsBody');
      if (!body) return;
      var admin = !mine();
      var pickWrap = document.getElementById('paPartyPickWrap');
      var pick = document.getElementById('paPartyPick');
      var allBtn = document.getElementById('paAllBtn');
      if (admin) {
        if (pickWrap) pickWrap.classList.remove('is-hidden');
        if (allBtn) allBtn.classList.remove('is-hidden');
        if (pick) {
          var cur = SEL_PID;
          pick.innerHTML = '<option value="">— બધા સભ્યો —</option>' + (parties || []).map(function (p) {
            return '<option value="' + esc2(p.id) + '">' + esc2(p.name) + (p.mobile ? ' · ' + esc2(p.mobile) : '') + '</option>';
          }).join('');
          pick.value = cur;
        }
      } else {
        if (pickWrap) pickWrap.classList.add('is-hidden');
        if (allBtn) allBtn.classList.add('is-hidden');
      }
      var pid = mine() ? myPid() : SEL_PID;
      body.innerHTML = (!pid) ? allHtml() : detailHtml(pid);
    }

    window.partyAccountsSelect = function (pid) {
      SEL_PID = pid || '';
      render();
    };
    window.openPartyAccounts = function (pid) {
      try {
        if (!mine()) SEL_PID = pid || '';
        var m = document.getElementById('partyAccountsModal');
        if (m) { m.classList.remove('is-hidden'); }
        render();
        try { var _sc = m && m.querySelector('.modal'); if (_sc) _sc.scrollTop = 0; } catch (e) {}
        try { if (typeof applyLanguage === 'function') setTimeout(applyLanguage, 60); } catch (e) {}
      } catch (e) {}
    };
    window.closePartyAccounts = function () {
      var m = document.getElementById('partyAccountsModal');
      if (m) m.classList.add('is-hidden');
    };
    /* ડેટા બદલાય તો ખુલ્લું પેનલ તાજું */
    try {
      if (typeof LedgerEvents !== 'undefined' && LedgerEvents.on) {
        LedgerEvents.on('data:changed', function () {
          var m = document.getElementById('partyAccountsModal');
          if (m && !m.classList.contains('is-hidden')) setTimeout(render, 150);
        });
      }
    } catch (e) {}
  })();

  /* ============ 1h) પાર્ટી લોગિન — "એકાઉન્ટ મળ્યું નથી" નો સાચો ઉકેલ ============
 સમસ્યાઓ જે સામાન્ય છે:
       1) ફોન પર ખાતું હજી આવ્યું નથી (ક્લાઉડથી આવવાનું બાકી) → લોગિન વખતે તરત લાવીએ.
       2) ખાતું બીજી ભૂમિકામાં છે (એડમિન છે ને પાર્ટી ટૅબ પર લોગિન કરે) → ટૅબ જાતે બદલીએ.
       3) સભ્ય ઉમેર્યો પણ **લોગિન બન્યું જ નથી** → સ્પષ્ટ સંદેશ + એડમિન માટે એક ક્લિકમાં લોગિન બનાવવાનો રસ્તો.
       4) નામ/મોબાઇલ જુદી રીતે લખાયું (+91, જગ્યા, -) → સરળ મેળ બેસાડીએ. */
  (function () {
    function digits(v) { return String(v == null ? '' : v).replace(/\D/g, '').replace(/^0+/, ''); }
    function last10(v) { var d = digits(v); return d.length > 10 ? d.slice(-10) : d; }
    function norm(v) { return String(v == null ? '' : v).trim().toLowerCase(); }
    function allUsers() { try { return Array.isArray(users) ? users : []; } catch (e) { return []; } }
    window.aymFindUser = function (input) {
      var t = norm(input);
      if (!t) return null;
      var d = last10(input);
      var list = allUsers();
      /* 1) સીધું નામ/યુઝરનેમ */
      var u = list.find(function (x) { return norm(x.username) === t; });
      if (u) return u;
      /* 2) મોબાઇલ — +91 / 0 / જગ્યા / - બધું અવગણીને છેલ્લા 10 અંક */
      if (d) {
        u = list.find(function (x) { return last10(x.username) === d || last10(x.mobile) === d; });
        if (u) return u;
      }
      /* 3) નામથી (એક જ નામ હોય તો) */
      var byName = list.filter(function (x) { return norm(x.name) === t; });
      if (byName.length === 1) return byName[0];
      return null;
    };
    function setErr(msg) { try { var el = document.getElementById('loginError'); if (el) el.textContent = msg; } catch (e) {} }
    function clrErr() { setErr(''); }
    function roleOf(u) { return u && u.role === 'admin' ? 'admin' : 'party'; }
    function partyForInput(input) {
      try {
        var d = last10(input);
        var t = norm(input);
        return (parties || []).find(function (p) {
          return (d && (last10(p.mobile) === d)) || norm(p.name) === t;
        }) || null;
      } catch (e) { return null; }
    }
    function cloudOn() { try { return typeof window.aymCloudConfigured === 'function' && window.aymCloudConfigured(); } catch (e) { return false; } }

    var orig = null;
    try { orig = LedgerFeatures && LedgerFeatures.identity && LedgerFeatures.identity.doLogin; } catch (e) {}
    if (typeof orig === 'function' && !orig.__aymFix) {
      var fixed = async function () {
        var unEl = document.getElementById('loginUsername'), pwEl = document.getElementById('loginPassword');
        var input = unEl ? unEl.value.trim() : '';
        var pw = pwEl ? pwEl.value : '';
        if (!input || !pw) return orig.apply(this, arguments); /* મૂળ સંદેશ જ રહે */
        var r = await orig.apply(this, arguments);
        var logged = false;
        try { logged = !!(typeof currentSession !== 'undefined' && currentSession); } catch (e) {}
        if (logged) { clrErr(); return r; }
        var msg = (document.getElementById('loginError') || {}).textContent || '';
        if (msg.indexOf('મળ્યું નથી') === -1) return r;  /* પાસવર્ડ ખોટો વગેરે — એ જ રહેવા દો */

        /* (1) ફોન પર ખાતું નથી → ક્લાઉડથી લાવીએ */
        var u = window.aymFindUser(input);
        if (!u && cloudOn() && typeof window.aymLoginCloudPull === 'function') {
          try { showToast('🌐 ક્લાઉડથી ખાતું શોધીએ છીએ…'); } catch (e) {}
          try { await window.aymLoginCloudPull(); } catch (e) {}
          u = window.aymFindUser(input);
          if (u) {
            try { setLoginFormMode(roleOf(u)); } catch (e) {}
            r = await orig.apply(this, arguments);
            try { logged = !!(typeof currentSession !== 'undefined' && currentSession); } catch (e) {}
            if (logged) { clrErr(); return r; }
          }
        }
        if (u) {
          /* (2) ખાતું મળ્યું પણ પહેલી કોશિશ નિષ્ફળ — કારણ ભૂમિકા ખોટી કે યુઝરનેમનું સ્વરૂપ (+91 / જગ્યા / - / નામ) */
          var want = roleOf(u);
          var switched = false;
          if (want !== getLoginRole()) {
            try { setLoginFormMode(want); switched = true; } catch (e) {}
          }
          try { var unFix = document.getElementById('loginUsername'); if (unFix && u.username) unFix.value = u.username; } catch (e) {}
          r = await orig.apply(this, arguments);
          try { logged = !!(typeof currentSession !== 'undefined' && currentSession); } catch (e) {}
          if (logged) {
            clrErr();
            if (switched) { try { showToast(want === 'admin' ? '👤 એડમિન લોગિન તરીકે ખૂલ્યું' : '👤 પાર્ટી લોગિન તરીકે ખૂલ્યું'); } catch (e) {} }
            return r;
          }
          /* ખાતું ચોક્કસ છે → હવે ખરેખર પાસવર્ડની ભૂલ */
          var m2 = (document.getElementById('loginError') || {}).textContent || '';
          setErr(m2 && m2.indexOf('મળ્યું નથી') === -1 ? m2 : 'પાસવર્ડ ખોટો છે.');
          return r;
        }
        /* (3) સભ્ય છે પણ લોગિન બન્યું નથી */
        var pt = partyForInput(input);
        if (pt) {
          setErr('આ સભ્ય ઉમેરાયેલા છે, પણ એનું લોગિન બન્યું નથી.\nએડમિને કરવાનું: સેટિંગ → વપરાશકર્તા → “નવું લોગિન બનાવો” → આ સભ્ય પસંદ કરી પાસવર્ડ લખો.');
          return r;
        }
        /* (4) સાફ સૂચના + મદદ */
        var n = allUsers().length;
        setErr('આ ફોન પર આ લોગિન મળ્યું નથી (આ ફોનમાં ' + n + ' લોગિન છે).' +
          (cloudOn() ? '\nક્લાઉડ સિંક ચાલુ છે — એડમિને લોગિન બનાવ્યું હોય તો થોડી વારે ફરી પ્રયત્ન કરો.' :
            '\nક્લાઉડ સિંક બંધ છે — સેટિંગ → ક્લાઉડ માં Auto Sync ચાલુ કરો અથવા એડમિનની Join લિંક ખોલો.'));
        return r;
      };
      fixed.__aymFix = true;
      try { LedgerFeatures.identity.doLogin = fixed; } catch (e) {}
      try { window.doLogin = function () { return fixed.apply(this, arguments); }; } catch (e) {}
    }

    /* એડમિન માટે: સભ્યની પંક્તિમાંથી એક ક્લિકે લોગિન બનાવવાની સ્ક્રીન ખોલો */
    window.aymQuickLogin = function (partyId) {
      try {
        var p = (parties || []).find(function (x) { return x.id === partyId; });
        if (!p) return;
        openSettings();
        setTimeout(function () {
          try { switchSettingsTab('users'); } catch (e) {}
          setTimeout(function () {
            try {
              /* સભ્યનું નામ લોગિન ફોર્મમાં ભરો (input + datalist) */
              var pi = document.getElementById('newUserPartyId');
              if (pi) {
                pi.value = p.name || '';
                pi.dispatchEvent(new Event('input', { bubbles: true }));
                pi.dispatchEvent(new Event('change', { bubbles: true }));
              }
              var dl = document.getElementById('partyListForUser');
              if (dl && dl.options && !Array.from(dl.options).some(function (o) { return o.dataset && o.dataset.id === partyId; })) {
                try { refreshAllSelects(); } catch (e) {}
              }
              var mob = document.getElementById('newUserMobile');
              if (mob && !mob.value) mob.value = p.mobile || '';
              var nm = document.getElementById('newUserName');
              if (nm && !nm.value) nm.value = p.name || '';
              var pw = document.getElementById('newUserPassword');
              if (pw) { pw.value = ''; pw.focus(); try { pw.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }
              showToast('🔑 ' + (p.name || '') + ' — પાસવર્ડ લખો અને “લોગિન બનાવો” દબાવો');
            } catch (e) {}
          }, 450);
        }, 350);
      } catch (e) {}
    };
  })();

  /* ============ 2) ભાષા (ગુજરાતી / English / हिंदी) ============ */
  var DICT = { en: { "અધૂરો રીસ્ટોર મળ્યો છે. આ એપના બીજા બધા ટૅબ અને વિન્ડો બંધ કર્યા પછી જ ડેટા પાછો લાવો.": "An interrupted restore was found. Close all other tabs and windows of this app before recovering data.", "અધૂરો રીસ્ટોર પાછો ફેરવો": "Roll back interrupted restore", "રીસ્ટોર હજી પાછો ફરી શક્યો નથી. બીજા ટૅબ બંધ કરો અને સ્ટોરેજ તપાસો.": "Restore could not be rolled back. Close other tabs and check storage.", "⚠️ આ બ્રાઉઝરમાં સુરક્ષિત રીસ્ટોર ઉપલબ્ધ નથી.": "⚠️ Safe restore is unavailable in this browser.", "⚠️ બીજા ટૅબમાં રીસ્ટોર ચાલી રહ્યો છે.": "⚠️ A restore is running in another tab.", "અન્ય ટૅબમાં રીસ્ટોર થઈ રહ્યો છે. આ પાનું ફરી ખોલો.": "Another tab is restoring. Reopen this page.", "⚠️ બેકઅપ ડાઉનલોડ થયો, પણ ક્લાઉડ સિંક ચકાસી શકાયો નથી.": "⚠️ Backup downloaded, but cloud sync could not be verified.", "⚠️ ક્લાઉડ સિંક ચકાસી શકાયો નથી.": "⚠️ Cloud sync could not be verified.", "❌ રીસ્ટોર સંપૂર્ણ સચવાયો નથી — સ્ટોરેજ તપાસો; ડેટા ફરી ચકાસો.": "❌ Restore was not fully saved — check storage and verify the data.", "વિનંતી બદલાઈ હોઈ શકે છે. ફરી લોડ કરો.": "The request may have changed. Reload it.", "વિનંતી બીજા ઉપકરણ પર બદલાઈ છે. ફરી લોડ કરો.": "The request changed on another device. Reload it.", "લોન લેજરમાં ચાલુ કરો": "Start the loan in the ledger", "અરજીની મંજૂરી થઈ ગઈ છે — આ બીજું પગલું છે. અહીં લોન લેજરમાં ચાલુ થશે, હપ્તાનું પત્રક બનશે અને પાર્ટીના ખાતામાં દેખાશે.": "The application is approved — this is the second step. The loan starts in the ledger here, its instalments are drawn up, and it appears in the Party's account.", "લોન ખાતું": "Loan account", "નવું લોન ખાતું": "New loan", "લોન ચઢાવો કે જુઓ": "Post a loan, or look one up", "તમારી લોન": "Your loan", "તપાસમાં": "Under review", "નવી (બાકી)": "New (waiting)", "મંજૂર — લેજરમાં નાખવાની બાકી": "Approved — not yet in the ledger", "લેજરમાં નાખેલી": "In the ledger", "હપ્તા ચાલુ": "Instalments running", "પૂરી થયેલી": "Fully paid", "લોન ખાતાં": "Loan accounts", "આ લેજરની લોન છે. પાર્ટીની ઓનલાઇન અરજી ઉપરના કાર્ડમાં દેખાય છે — નિર્ણય અને લેજરમાં નાખવાનું કામ ત્યાંથી જ થાય.": "These are the ledger's loans. A Party's online application sits in the card above — decide it and post it from there.", "તમારી લોન, હપ્તા અને બાકી — બધું એક જ જગ્યાએ.": "Your loan, its instalments and what is left — all in one place.", "✅ લોન પહેલેથી લેજરમાં છે — ક્લાઉડ પર પણ નોંધાઈ": "✅ This loan is already in the ledger — the cloud is marked too", "✍️ સહી ફરી કરો": "✍️ Sign again", "✍️ સહી કરો": "✍️ Sign here", "🧾 પાર્ટી તરફથી આવેલી ઓનલાઇન અરજી": "🧾 Online application from a Party", "આ અરજી પાર્ટીએ ઓનલાઇન મોકલી છે — “નિર્ણય કરો” દબાવો, અને મંજૂરી પછી “⚡ એક ક્લિકમાં લેજરમાં નાખો” થી લોન લેજરમાં ઊઠશે.": "The Party sent this application online — tap “Decide”, and after approval “⚡ Post to the ledger in one tap” books the loan.", "નિર્ણય કરો": "Decide", "ગણતરી ન આવી": "the count did not come", "બંધ — ટિક કરો": "off — tick to enable", "રદ થયેલી પણ બતાવો": "Show withdrawn too", "🔔 આ ફોન પર સૂચના ચાલુ — પાર્ટી અરજી મોકલશે ત્યારે ખબર પડશે": "🔔 Notices are on for this phone — you will hear when a Party sends an application", "અરજીઓની યાદી ન આવી અને સર્વરનો જવાબ પણ નહીં —": "The list did not load and the server did not answer —", "બધી અરજી પર નિર્ણય થઈ ગયો છે — “રદ થયેલી પણ બતાવો” ટિક કરો.": "Every application has been decided — tick “Show withdrawn too”.", "હજુ કોઈ અરજી આવી નથી. પાર્ટી ફોર્મ મોકલે એટલે અહીં તરત દેખાશે.": "No application has arrived yet. It appears here the moment a Party sends one.", "✅ લેજરમાં નાખેલી ·": "✅ Posted to the ledger ·", "✅ લેજરમાં નાખવામાં આવી ·": "✅ Posted to the ledger ·", "લેજરમાં નાખી શકાયું નહીં": "Could not post it to the ledger", "✅ લેજરમાં નાખેલી": "✅ Posted to the ledger", "⏳ લેજરમાં નાખવાની બાકી": "⏳ Not yet posted to the ledger", "⚡ એક ક્લિકમાં લેજરમાં નાખો": "⚡ Post to the ledger in one tap", "લેજરમાં નાખાઈ રહી છે…": "Posting to the ledger…", "લોન લેજરમાં નાખી શકાય નથી.": "The loan could not be posted to the ledger.", "લેજરમાં નાખી શકાયું નહીં.": "Could not post it to the ledger.", "✅ મંજૂર લોન લેજરમાં નાખી — પાર્ટીને દેખાશે": "✅ Approved loan posted to the ledger — the Party will see it", "⚠️ લેજરમાં નાખી પણ ક્લાઉડ પર નોંધ ન થઈ — “લેજરમાં નાખો” ફરી દબાવો": "⚠️ Posted in the ledger but not saved online — tap “Post to the ledger” again", "લેજર હજી તૈયાર નથી — પેજ ફરી ખોલો.": "The ledger is not ready yet — reopen the page.", "✅ લેજરમાં નાખવામાં આવી": "✅ Posted to the ledger", "⏳ એડમિન લેજરમાં નાખે એટલે હપ્તા દેખાશે": "⏳ Instalments show once the Admin posts it to the ledger", "મંજૂર કર્યા પછી “⚡ એક ક્લિકમાં લેજરમાં નાખો” દબાવો — લોન સીધી લેજરમાં ઊઠશે.": "After approval tap “⚡ Post to the ledger in one tap” — the loan goes straight into the ledger.", "🔒 આ કામ ફક્ત એડમિનનું છે": "🔒 Only the Admin can do this", "ફક્ત લોન અરજી લેજરમાં નાખી શકાય": "Only a loan application can be posted to the ledger", "પહેલા અરજી મંજૂર કરો": "Approve the application first", "આ અરજી પહેલેથી લેજરમાં નાખેલી છે": "This application is already posted to the ledger", "અરજી વાંચી શકાઈ નથી — પેજ ફરી ખોલો": "The application could not be read — reopen the page", "અરજીમાં લોન ફોર્મની વિગત અધૂરી છે": "The application is missing loan-form details", "આ રકમનો લોન સ્લેબ મળ્યો નથી — “લેજર ફોર્મમાં ખોલો” થી પસંદ કરો": "No loan slab matches this amount — choose one via “Open in the ledger form”", "અંતિમ તારીખ મળી નથી": "The last instalment date could not be worked out", "↩️ અરજી પાછી ખેંચો": "↩️ Withdraw application", "↩️ પાછી ખેંચેલી": "↩️ Withdrawn", "પાછી ખેંચેલી": "Withdrawn", "આ અરજી પાછી ખેંચવી છે? પછી એના પર નિર્ણય થશે નહીં.": "Withdraw this application? It will not be decided after that.", "પાછી ખેંચાઈ રહી છે…": "Withdrawing…", "અરજી પાછી ખેંચી શકાઈ નથી.": "The application could not be withdrawn.", "✏️ સુધારીને ફરી મોકલો": "✏️ Correct and send again", "નિર્ણય પૂરો થયો": "Decision closed", "તમારી અગાઉની અરજીની વિગતો ભરેલી છે — જે બદલવું હોય તે સુધારીને ફરી મોકલો.": "Your earlier application is filled in below — change what you need and send it again.", "આ પ્રકારની અરજી પહેલેથી બાકી છે — એનો નિર્ણય થાય પછી નવી મોકલો.": "An application of this kind is already waiting — send a new one after it is decided.", "આ અરજી પર નિર્ણય થઈ ગયો છે — હવે બદલી શકાય નહીં.": "This application has been decided — it can no longer be changed.", "આ સ્થિતિ બદલવાની પરવાનગી નથી.": "This status change is not allowed.", "આ અરજી તમારી નથી.": "This application is not yours.", "ચકાસનાર": "Reviewer", "ખાતાં પ્રકાર કેટેગરી વિભાગ મોડ્યુલ Accounts Categories Modules": "Accounts, Categories, Sections, Modules", "શરતો સ્લેબ લોન હપ્તા Terms installments plans loan": "Terms, Slabs, Loans, Instalments", "પ્રોફાઇલ પાસવર્ડ Profile": "Profile, Password", "યુઝર લોગિન Users": "Users, Login", "દેખાવ અક્ષર જગ્યા ગતિ Appearance": "Appearance, Font, Spacing, Motion", "લોગો નામ Logo": "Logo, Name", "રિપોર્ટ કોલમ એન્ટ્રી યાદી ડિફોલ્ટ દૃશ્ય ટોગલ સભ્ય મુજબ બધી એન્ટ્રી Entries default view toggle": "Report, Columns, Entry, List, Default view, Toggle, All entries by member", "પ્રિન્ટ લેટરહેડ કાગળ A4 A5 સહી શબ્દોમાં લોગો Print letterhead paper signature": "Print, Letterhead, Paper A4/A5, Signature, Amount in words, Logo", "ડેટા બેકઅપ રિસ્ટોર Data backup restore export": "Data, Backup, Restore, Export", "ક્લાઉડ સિંક Cloud": "Cloud, Sync", "અપડેટ નવું વર્ઝન update version": "Update, New version", "app install download QR એપ ઇન્સ્ટોલ ડાઉનલોડ": "app install, download, QR, App install, Download", "પાર્ટી સુધારો": "Edit party", "પાર્ટી ડિલીટ કરો": "Delete party", "આ કૉલમથી સૉર્ટ કરો": "Sort by this column", "બદલો": "Change", "આઇકોન ફોન્ટ": "Icon font", "ગુજરાતી ફોન્ટ": "Gujarati font", "PDF છબી": "PDF image", "બહારથી લાવી શકાયું નહીં (CSP કે ઇન્ટરનેટ)": "could not be fetched from outside (CSP or network)", "આઇકોન દેખાતા નથી — ફાઇલ અધૂરી ઉતરી હોય શકે. પાનું ફરી ખોલો;": "Icons are not showing — the file may have downloaded incomplete. Reopen the page;", "હિસાબ, PDF ને QR એમ જ ચાલશે.": "the ledger, PDF and QR keep working.", "આ બ્રાઉઝરમાં આધાર નથી": "This browser has no support", "બ્રાઉઝરે પરવાનગી અટકાવી છે": "The browser is blocking notices", "પરવાનગી માંગવામાં આવે છે…": "Asking the browser for permission…", "પરવાનગી આપવી પડશે": "Allow the permission first", "ફોન સૂચના ચાલુ થઈ શકી નથી": "Phone notice could not start", "🔔 હિસાબ બદલાવની સૂચના ચાલુ": "🔔 Ledger-change notice on", "🔕 હિસાબ બદલાવની સૂચના બંધ": "🔕 Ledger-change notice off", "હજુ કોઈ ડિવાઇસ જોડાયેલ નથી": "No device attached yet", "ફોન સૂચના ચાલુ": "Phone notice on", "ફોન સૂચના બંધ": "Phone notice off",  "સૂચના વિષે": "Notice topics", "બીજા ડિવાઇસ પરથી હિસાબ બદલાય ત્યારે": "When another device changes the ledger", "બીજા ડિવાઇસના હિસાબ બદલાવની સૂચના": "Notice when another device changes the ledger", "ફોન સૂચના": "Phone notice", "સેટિંગ": "Settings", "સેટિંગ્સ": "Settings", "સેટિંગ / SETTINGS": "Settings", "મુખ્ય પાનું": "Home", "એન્ટ્રી": "Entry", "એન્ટ્રી — હિસાબ": "Entry — Ledger", "એન્ટ્રીની યાદી": "Entry List", "નવી એન્ટ્રી": "New Entry", "બધી એન્ટ્રી": "All Entries", "બધી એન્ટ્રી જુઓ": "View all entries", "હિસાબ": "Ledger", "હિસાબની નોંધ": "Ledger Notes", "આવક / ખર્ચ નોંધો": "Income / Expense Notes", "તાજેતરની નોંધ": "Recent Notes", "રિપોર્ટ": "Report", "રિપોર્ટ બનાવો": "Generate Report", "રિપોર્ટ કોલમ": "Report Columns", "પ્રિન્ટ": "Print", "પ્રિન્ટ કરો": "Print", "પ્રિન્ટ અને લેટરહેડ": "Print & Letterhead", "લોન": "Loan", "લોન અરજીઓ": "Loan Applications", "વિનંતીઓ": "Requests", "નિર્ણય બાકી અરજીઓ": "Applications waiting for a decision", "પાર્ટીના સંદેશા અને સ્થિતિ": "Party messages and status", "નિર્ણય બાકી લોન અને જામીન અરજીઓ": "Loan and guarantor applications waiting for a decision", "લોન અરજી ફોર્મ": "Loan Application Form", "લોન શરતો": "Loan Terms", "લોન સ્લેબ": "Loan Slabs", "લોન સ્લેબ અને શરતો": "Loan Slabs & Terms", "લોન રકમ": "Loan Amount", "લોનની રકમ": "Loan Amount", "લોન લેવાનું કારણ": "Reason for Loan", "લોન લેનારનું નામ *": "Borrower Name *", "લોન લેનારનો મો.નંબર": "Borrower Mobile", "લોન લેનારનું સરનામું": "Borrower Address", "લોન લેનારનું વ્યવસાય": "Borrower Occupation", "લોન લેનારના વાલીનું નામ": "Borrower Guardian Name", "લોન લીધાની તારીખ": "Loan Given Date", "લોન પાસ થયાની તારીખ": "Loan Passed Date", "લોન આપેલ": "Loan Given", "લોન વસૂલાત": "Loan Recovery", "લોન વસુલાત": "Loan Recovery", "લોન હિસાબ": "Loan Ledger", "લોન વિભાગ": "Loan Section", "લોન અરજીઓ જુઓ": "View loan applications", "જામીનદાર યાદી": "Guarantor List", "ઉપલબ્ધ જામીનદાર": "Available Guarantors", "જામીન બદલવાનું ફોર્મ": "Guarantor Change Form", "જામીનદાર બદલી": "Guarantor Change", "જામીનદાર બદલી ફોર્મ": "Guarantor Change Form", "જામીન બદલવાનું કારણ": "Reason for Guarantor Change", "જામીન બદલવાની શરતો": "Guarantor Change Terms", "જૂના જામીનદાર": "Old Guarantor", "નવા જામીનદાર": "New Guarantor", "આ જામીન બદલવાના": "Change this guarantor", "પાર્ટીઓ": "Parties", "નવી પાર્ટી ઉમેરો": "Add New Party", "પાર્ટીના સંદેશ": "Party Messages", "કેટેગરી": "Category", "નવી કેટેગરી ઉમેરો": "Add New Category", "વિભાગો": "Sections", "નવો વિભાગ ઉમેરો": "Add New Section", "વિભાગ બનાવો": "Create Section", "વિભાગનો હિસાબ": "Section Ledger", "હિસાબના વિભાગો": "Ledger Sections", "હિસાબના વિભાગ": "Ledger Section", "વપરાશકર્તા": "Users", "વપરાશકર્તાનાં ખાતાં": "User Accounts", "નવું લોગિન બનાવો": "Create New Login", "ડેટા અને બેકઅપ": "Data & Backup", "ડેટા અને ક્લાઉડ": "Data & Cloud", "ડેટા સેવ કરો": "Save Data", "બેકઅપ": "Backup", "બેકઅપ અને ડેટા": "Backup & Data", "બેકઅપ અને સિંક": "Backup & Sync", "ક્લાઉડ સિંક": "Online Sync / Cloud Sync", "ઓટો સિંક": "Auto Sync", "દરરોજ બેકઅપ": "Daily Backup", "તરત સિંક": "Instant Sync", "ઓટો SMS": "Auto SMS", "અપડેટ": "Update", "અપડેટ તપાસો": "Check for Update", "એપ અપડેટ": "App Update", "એપ વર્ઝન": "App Version", "દેખાવ": "Appearance", "દેખાવ અને રિપોર્ટ": "Appearance & Report", "દેખાવ અને ઓળખ": "Appearance & Identity", "પ્રોફાઇલ": "Profile", "પ્રોફાઇલ સુધારો": "Edit Profile", "મારી પ્રોફાઇલ": "My Profile", "લોગ આઉટ": "Log out", "બંધ કરો": "Close", "સેવ": "Save", "સેવ કરો": "Save", "ફેરફાર સેવ કરો": "Save Changes", "રદ કરો": "Cancel", "ઉમેરો": "Add", "શોધો": "Search", "વિકલ્પ શોધો": "Search options", "વિકલ્પ શોધો / Search": "Search options", "વિભાગો બતાવો": "Show sections", "બધા વિકલ્પો": "All options", "બધી ગોઠવણ": "All settings", "તારીખ": "Date", "રકમ": "Amount", "પ્રકાર": "Type", "સ્થિતિ": "Status", "ક્રિયા": "Action", "નામ": "Name", "નામ, મોબાઇલ અને નોંધાયેલ વિગતો": "Name, mobile and saved details", "નામ, મોબાઇલ અને પાસવર્ડ": "Name, mobile and password", "સરનામું": "Address", "મોબાઇલ નંબર": "Mobile Number", "મોબાઇલ નંબર *": "Mobile Number *", "મો.નંબર": "Mobile No.", "પિતાનું નામ": "Father's Name", "પૂરું નામ *": "Full Name *", "વ્યવસાય": "Occupation", "સભ્ય": "Member", "સભ્ય પાસબુક": "Member Passbook", "લોગો અને નામ": "Logo & Name", "લોગો અપલોડ કરો": "Upload Logo", "મંડળનું નામ (હેડર)": "Organization Name (Header)", "મંડળની ઓળખ": "Organization Identity", "મંડળનું નામ અને લોગો": "Organization Name & Logo", "સંસ્થાનું સરનામું (લેટરહેડ પર)": "Organization Address (on letterhead)", "લેટરહેડ પર સંસ્થાનો લોગો": "Organization logo on letterhead", "કાગળનું માપ": "Paper Size", "સામાન્ય": "Normal", "એપનો રંગ": "App colour", "વાંચવા અને વાપરવાની સુવિધા": "Reading & usability", "રંગ, વાંચવાની જગ્યા અને હલનચલન": "Colour, spacing and motion", "હલનચલન અને એનિમેશન ઓછાં રાખો": "Reduce motion and animation", "સંદેશા": "Messages", "સંદેશ": "Message", "વાતચીત": "Chat", "મોકલો": "Send", "લાવો": "Fetch", "નમૂનો ડાઉનલોડ": "Download Template", "ફાઇલ પસંદ કરો": "Choose File", "એન્ટ્રી ઉમેરો": "Add Entries", "પહેલા જુઓ": "Preview", "લોગ ખાલી કરો": "Clear Log", "સિંક લોગ": "Sync Log", "એરર લોગ જુઓ": "View error log", "સિસ્ટમ અને ડિબગિંગ": "System & Debugging", "ડાયગ્નોસ્ટિક રિપોર્ટ": "Diagnostic Report", "જોખમી વિભાગ": "Danger Zone", "બધો ડેટા કાઢો": "Clear All Data", "ડિફૉલ્ટ ગોઠવણી / Reset options": "Reset options", "મૂળ સ્થિતિ": "Default", "શરતો": "Terms", "શરતો જુઓ": "View terms", "નવી શરત ઉમેરો": "Add new term", "હપ્તા": "Instalments", "હપ્તા રકમ": "Instalment amount", "કુલ હપ્તા": "Total Installments", "છેલ્લો હપ્તો": "Last Installment", "હપ્તાની રકમ": "Installment Amount", "ફાઇલ ચાર્જ": "File charge", "ફાઇલ ચાર્જ ફી": "File Charge Fee", "ચેક નંબર": "Cheque No.", "પાછળ": "Back", "પૂર્ણ": "Done", "જુઓ": "View", "તારીખ પ્રમાણે એન્ટ્રી કાઢો": "Filter entries by date", "હાલ બાકી રકમ": "Current Outstanding", "ભરેલ હપ્તા": "Paid Installments", "ભરેલ હપ્તાની સંખ્યા": "Number of paid installments", "ભરેલ હપ્તાની કુલ રકમ": "Total of paid installments", "કુલ એન્ટ્રી:": "Total entries:", "કુલ ફોર્મ:": "Total forms:", "કુલ સભ્ય ફી": "Total member fee", "રેકોર્ડ:": "Records:", "આપવાનું:": "Given:", "વસૂલાત:": "Recovery:", "અરજદાર": "Applicant", "અરજદારનું નામ": "Applicant Name", "અરજદારનું સરનામું": "Applicant Address", "અરજદારનો મોબાઇલ": "Applicant Mobile", "અરજદારની માહિતી": "Applicant Details", "અરજી વિગત": "Application Details", "અરજીની વિગત": "Application Details", "ફોર્મ": "Form", "ફોર્મ નં": "Form No.", "ફોર્મ નંબર": "Form Number", "ફોર્મ અને યાદીમાં જગ્યા": "Space in form and list", "વાલીની સહી": "Guardian Signature", "વાલીનું નામ": "Guardian Name", "વાલીનો મો.નંબર": "Guardian Mobile", "વાલીનો મોબાઇલ": "Guardian Mobile", "સહી": "Signature", "લોન લેનારની સહી": "Borrower Signature", "લોન લેનારની બાહેધરી": "Borrower Undertaking", "પ્રમુખ સહી": "President Signature", "સેક્રેટરી સહી": "Secretary Signature", "ઉપ-પ્રમુખ સહી": "Vice President Signature", "પાસપોર્ટ સાઇઝ ફોટો": "Passport Size Photo", "ચુકવણી અને નોંધ": "Payment & Remarks", "ચુકવણી પ્રકાર છુપાવો": "Hide payment mode", "નોંધ છુપાવો": "Hide remarks", "વાઉચર નં. છુપાવો": "Hide voucher no.", "રિપોર્ટમાં દેખાતી વિગતો": "Details shown in report", "રિપોર્ટમાં બતાવો:": "Show in report:", "રિપોર્ટમાં કયા કોલમ દેખાય તે પસંદ કરો.": "Choose which columns appear in the report.", "પ્રિન્ટ / PDF માંથી કોલમ દૂર કરો:": "Remove columns from print / PDF:", "એપમાં કંઈ ખોટું લાગે તો અહીંથી": "Report any app problem from here", "કનેક્શન અને સિંકના વિકલ્પો": "Connection and sync options", "મોડ્યુલ અને ચુકવણી વ્યવસ્થા": "Sections and payments", "લોન, હપ્તા અને જામીનદાર વ્યવસ્થા": "Loans, installments and guarantors", "લોગિન અને વપરાશકર્તાની માહિતી": "Login and user details", "ખાતા અને વપરાશકર્તા": "Accounts and users", "ડાઉનલોડ, રિસ્ટોર અને ડેટાની વ્યવસ્થા": "Download, restore and data management", "રિપોર્ટ અને બેકઅપ": "Reports and backup", "લોન અને જામીન": "Loans and guarantors", "લોન અને ફોર્મ": "Loans and forms", "હિસાબ અને લોન": "Ledger and loans", "મેનુ — બધા ફંક્શન": "Menu — all features", "મોટા નિયંત્રણો અને વધુ જગ્યા": "Bigger controls and more space", "તમારો હિસાબ, એક જ જગ્યાએ": "Your ledger, all in one place", "હિસાબની શરૂઆત અહીંથી": "Start your ledger here", "હિસાબ ચકાસો": "Check ledger", "દૈનિક આવક–જાવકની નોંધ": "Daily income–expense notes", "આવક અને જાવકના પ્રકાર": "Income and expense types", "ચુકવણી માટે પસંદ કરો": "Select for payment", "ચાલુ છે: Android એપમાં નવું APK": "Current: new APK for Android app", "તમારી એપ તાજી છે": "Your app is up to date", "તપાસ્યું નથી": "Not checked", "હજી તપાસ્યું નથી — “અપડેટ તપાસો” દબાવો.": "Not checked yet — tap “Check for Update”.", "હજી કોઈ પાર્ટી ઉમેરી નથી.": "No parties added yet.", "કોઈ જામીન બદલવાનું ફોર્મ નથી.": "No guarantor change forms.", "કોઈ લોન અરજી નથી.": "No loan applications.", "કોઈ વિકલ્પ મળ્યો નથી.": "No options found.", "હજુ કોઈ વિભાગ બનાવ્યો નથી.": "No sections created yet.", "ઓટો અપડેટ ચાલુ": "Auto update on", "ઓટો અપડેટ — પૂછ્યા વગર": "Auto update — without asking", "એપમાં કંઈ ખોટું લાગે તો": "If something looks wrong in the app", "આપમેળે ડાઉનલોડ": "Auto download", "મફત API કી લો": "Get free API key", "મફત Supabase પ્રોજેક્ટ બનાવો": "Create free Supabase project", "લિંક સેવ કરો": "Save link", "પટ્ટી કેવી દેખાશે": "How the bar looks", "કેવી રીતે કામ કરે:": "How it works:", "લોન Accept કરો": "Accept Loan", "મેં બધી શરતો વાંચી અને સ્વીકારી છે": "I have read and accepted all terms", "નવો પાસવર્ડ (ખાલી રાખો તો જૂનો જ રહેશે)": "New password (leave blank to keep)", "નવો પાસવર્ડ (જરૂરી નથી)": "New password (optional)", "ચાલુ લોન પસંદ કરો": "Select running loan", "લોન પસંદ કરો": "Select loan", "લોન દંડ પસંદ કરો": "Select loan penalty", "દંડ દર (% / હપ્તો)": "Penalty rate (% / installment)", "નવો સ્લેબ ઉમેરો": "Add new slab", "શરતો રીસેટ": "Reset terms", "જામીન શરતો રીસેટ": "Reset guarantor terms", "સ્લેબ રીસેટ": "Reset slabs", "મોડ્યુલ પસંદ કરો": "Select section", "-- કેટેગરી પસંદ કરો --": "-- Select category --", "-- આપવાની કેટેગરી (જાવક) --": "-- Category to give (expense) --", "-- કેટેગરી (આવક) --": "-- Category (income) --", "-- કોઈ ચાલુ લોન નથી --": "-- No running loan --", "આડું": "Landscape", "ઊભું": "Portrait", "સ્વયં (પહોળા ટેબલ પર આડું)": "Auto (landscape on wide tables)", "એક જ વાર કરવાનું:": "Do this once:", "સાવચેતી:": "Caution:", "નોંધ:": "Note:", "કોટો અહીં ચોટાડવો": "Paste the quote here", "કોલમ કેવી રીતે?": "How are the columns?", "ફાઇલમાં પહેલી લાઇન હેડર હોવી જોઈએ.": "The first line must be a header.", "દબાવો — રિપોર્ટ અહીં દેખાશે.": "Tap — the report appears here.", "દબાવો — કેટલી એન્ટ્રી કઢાશે તે દેખાશે.": "Tap — see how many entries will be exported.", "તારીખની રેન્જ નાખો અને": "Enter a date range and", "તારીખનું સ્વરૂપ:": "Date formats:", "એક જ વાર કરવાનું": "Do this once", "| વસૂલાત:": "| Recovery:", "| રેકોર્ડ:": "| Records:", "A4 (સામાન્ય)": "A4 (standard)", "A5 (અડધું — રસીદ માટે)": "A5 (half — for receipts)", "Accept કરો": "Accept", "Amount (લોન રકમ) *": "Amount (loan) *", "Android એપમાં:": "In the Android app:", "Android એપમાં ઓટો અપડેટ ચાલુ કરવા નીચે": "To enable auto-update in the Android app, see below", "Join QR બનાવો": "Create Join QR", "Join QR સ્કેન": "Scan Join QR", "Party પર click": "Click on Party", "QR શેર કરો": "Share QR", "QR સ્કેન કરો": "Scan QR", "Sync Key (ડેટાનું નામ)": "Sync Key (name of data)", "અપડેટ લિંક": "Update link", "અપડેટ લિંક (version.json)": "Update link (version.json)", "કૅમેરા શરૂ થાય છે…": "Starting camera…", "કૅમેરાથી આ QR સ્કેન": "Scan this QR with the camera", "કૅમેરા ઉપલબ્ધ નથી — યાદીમાંથી સભ્ય પસંદ કરો:": "Camera not available — pick a member from the list:", "ખાસ: ડેટા માટે અલગ": "Note: separate for data", "છેલ્લું સિંક:": "Last sync:", "છેલ્લા હપ્તાની તારીખ (Auto - 10 તારીખ)": "Last instalment date (auto — 10th)", "જમીન": "Land", "જામીનદારની વિગત": "Guarantor Details", "જામીનદારની બાહેધરી": "Guarantor Undertaking", "જામીનદાર બદલવાનું ફોર્મ": "Guarantor Change Form", "જોનાર (ફક્ત વાંચવા)": "Viewer (read only)", "ડિફોલ્ટમાં": "By default", "દિશા": "Direction", "નીચે વધુ એન્ટ્રી છે": "More entries below", "પસંદ કરો": "Select", "પ્રોવાઇડર:": "Provider:", "બદલીના ફોર્મ": "Change form", "બીજા ફોનના": "Of the other phone", "બીજા ફોનના કૅમેરાથી": "With the other phone's camera", "માહિતી / પાસવર્ડ": "Info / Password", "રજિસ્ટ્રેશન નં.": "Registration No.", "રિપોર્ટના કોલમ": "Report columns", "લીલો · Emerald": "Green · Emerald", "વાદળી · Indigo": "Blue · Indigo", "કથ્થઈ · Sand": "Brown · Sand", "લોન માટેનું અરજી ફોર્મ": "Loan application form", "લોન રકમ પસંદ કરો": "Select loan amount", "લોન આપ્યાની તારીખ *": "Loan given on *", "ઓળખાતા શબ્દો:": "Recognised headers:", "ઉપરના": "Above", "ACTIVITY / તાજેતરનો હિસાબ": "ACTIVITY / Recent entries", "Add Installment / હપ્તો": "Add Installment", "Excel / CSV ફાઇલમાંથી એન્ટ્રી ઉમેરો": "Add entries from an Excel / CSV file", "Module Info / મોડ્યુલ માહિતી": "Module Info", "Reports Generator • ફિલ્ટર": "Reports Generator • Filters", "અન્સાર યુવા મંડળ, મોડાસા": "Ansar Yuva Mandal, Modasa", "આ ડિવાઇસનો દેખાવ ગોઠવો.": "Adjust the look on this device to your liking.", "આવક, ચુકવણી અને લોનની વ્યવસ્થા — સરળ અને વ્યવસ્થિત.": "Income, payments and loans — simple and organised.", "એન્ટ્રી બદલાય ત્યારે સર્વર ગેટવે થી SMS મોકલે": "Send an SMS from the server gateway when an entry changes", "તમારો ડેટા તમારા ડિવાઇસમાં સુરક્ષિત રહે છે": "Your data stays safe on this device", "તારીખ પ્રમાણે છેલ્લી પાંચ નોંધ": "Last five notes by date", "તારીખ, સભ્ય, કેટેગરી, રકમ": "Date, member, category, amount", "દર 30 સેકન્ડે ક્લાઉડમાંથી તપાસે (ફેરફાર જાતે પકડે)": "Checks the cloud every 30 seconds (picks up changes by itself)", "દર 5 મિનિટે જાતે સિંક થાય": "Auto-syncs every 5 minutes", "નવું વર્ઝન આવે તો જાતે જ ડાઉનલોડ/લાગુ થાય": "New versions download and apply automatically", "નવી એન્ટ્રી કરશો ત્યારે તાજેતરની નોંધ અહીં દેખાશે.": "Recent entries will appear here once you add one.", "બધો ડેટા કાયમ માટે કાઢી નાખે છે": "Deletes all data permanently", "મળે તો નીચે પટ્ટી આવે —": "If available, a bar appears below —", "રકમ શબ્દોમાં (દા.ત. અગિયાર હજાર નવસો રૂપિયા પૂરા)": "Amount in words (e.g. eleven thousand nine hundred rupees only)", "રોજ મધ્યરાત્રિએ ક્લાઉડમાં બેકઅપ થાય": "Backs up to the cloud every midnight", "લોનની શરતો": "Loan Terms", "જામીન બદલવાની શરતો / Guarantor Change Terms": "Guarantor Change Terms", "હપ્તા, અરજી અને જામીનની શરતો": "Instalment, application and guarantor terms", "સહી બોક્સ (તૈયાર કરનાર / ચકાસનાર / સભ્યની સહી)": "Signature boxes (prepared by / checked by / member signature)", "સામાન્ય ચુકવણી — પહેલાં મૂળ રકમ, પછી દંડ": "Normal payment — principal first, then penalty", "પહેલા ઉપરના જૂના જામીનમાં": "First tick the old guarantor above", "☑ જૂના જામીન પસંદ કરો → ઓટો": "☑ Pick the old guarantor → auto", "⚡ ફિક્સ લિંક (ઓટો-અપડેટ)": "⚡ Fixed link (auto-update)", "📲 બીજા ફોન/કોમ્પ્યુટરને ડેટા સાથે જોડો": "📲 Connect another phone/computer to the data", "-- વસૂલાતની કેટેગરી (આવક) --": "-- Recovery category (income) --", "જૂના જામીન નં. 1": "Old guarantor no. 1", "જૂના જામીન નં. 2": "Old guarantor no. 2", "નવા જામીનદારે અન્સાર યુવા મંડળના સભ્ય હોવા જરૂરી છે.": "The new guarantor must be a member of Ansar Yuva Mandal.", "લોન માટેની પ્રોસેસ પુરી થયા પછી જ લોન આપવામાં આવશે.": "The loan is given only after the loan process is complete.", "જે જામીન બદલવાના હોય તેના પર ટિક કરો": "Tick the guarantor you want to change", "એપ બંધ કરીને ફરી ખોલો": "Close the app and open it again", "\"અપડેટ કરો\" દબાવતાં નવું APK ડાઉનલોડ થઈને ઇન્સ્ટોલર ખૂલશે (ડેટા જળવાય રહે).": "Pressing \"Update\" downloads the new APK and opens the installer (your data stays intact).", "JSONBin.io માં નવું bin બનાવીને તેનું ID અહીં નાખો.": "Create a new bin on JSONBin.io and paste its ID here.", "SQL Editor માં table બનાવો:": "Create the table in the SQL Editor:", "· ↑ ↓ પસંદ કરો · Enter ખોલો · Esc બંધ કરો": "· ↑ ↓ to select · Enter to open · Esc to close", "આવક, જાવક, લોન અને હપ્તાનો હિસાબ — એક જ જગ્યાએ, સરળ અને સુરક્ષિત.": "Income, expenses, loans and instalments — all in one place, simple and safe.", "આવક/જાવકની કેટેગરી જોડીને પોતાનો વિભાગ બનાવો. દરેક વિભાગનું સાઇડબારમાં અલગ ટૅબ બનશે.": "Combine an income/expense category to make your own section. Each section gets its own tab in the sidebar.", "એકથી વધુ હપ્તા પસંદ કરો. ભરેલી કુલ રકમ નીચેના ક્રમમાં વહેંચાશે.": "Pick one or more instalments. The total paid amount is split in the order below.", "એપ કઈ ભાષામાં દેખાય તે પસંદ કરો. તમારો ડેટા (નામ, નોંધ, કેટેગરી) જેમ લખ્યો છે તેમ જ રહેશે.": "Choose the language the app appears in. Your data (names, notes, categories) stays exactly as typed.", "કરો — લિંક ખૂલતાં જ તે ડિવાઇસ આપમેળે ડેટા સાથે જોડાઈ જશે (QR મોડલમાં ⚡ ફિક્સ-લિંક ટૉગલ પણ છે). QR/ફાઇલમાં ગુપ્ત Key હોય છે — ફક્ત કમિટી/સભ્યોને જ મોકલો, જાહેર જગ્યાએ ન મૂકો!": " — as soon as the link opens, that device joins the data automatically (the QR mode also has a ⚡ fixed-link toggle). The QR/file contains a secret Key — send it only to committee members, never post it publicly!", "કરો — લિંક ખૂલતાં જ તે ડિવાઇસ પર ડેટા સાથે ઍપ આપમેળે જોડાઈ જશે. કોપી-પેસ્ટની જરૂર નથી.": " — as soon as the link opens, the app on that device joins your data automatically. No copy-paste needed.", "ખાલી રાખો તો એપ જ્યાં ચાલે છે ત્યાં જ `version.json` શોધશે. Android એપમાં અપડેટ માટે આમાં પૂરી લિંક નાખવી પડે.": "Leave empty and the app looks for `version.json` wherever it runs. In the Android app you must put the full link here for updates.", "છે — નવું વર્ઝન આવે તો એપ જાતે જ ડાઉનલોડ કરી લે છે, પૂછવાની જરૂર નહીં. જોઈએ તો નીચેથી બંધ કરી શકાય.": " — when a new version arrives the app downloads it by itself, no asking. You can turn this off below if you like.", "ટિક કરેલી કોલમ પ્રિન્ટમાં દેખાશે નહીં — સ્ક્રીન પર એમ જ રહેશે.": "Columns that are ticked won't appear in print — on screen they stay as they are.", "ડાઉનલોડ કરીને મોકલી શકાય — એમાં વર્ઝન, ડેટાની સંખ્યા, સ્ટોરેજ અને છેલ્લી ભૂલો હોય છે. એમાં તમારો હિસાબનો ડેટા નથી આવતો.": "You can download and send it — it holds the version, data counts, storage and recent errors. It does not include your ledger data.", "તમારા સર્વર પર .env માં ACCESS_TOKEN સેટ કરો. ખાનગી ડેટા માટે આ provider વાપરો. Token આ browserમાં સેવ થશે; તેને public join linkમાં શેર ન કરો.": "Set ACCESS_TOKEN in .env on your server. Use this provider for private data. The token is saved in this browser; do not share it in a public join link.", "તમારો હિસાબ બીજા ફોન સાથે સિંક કરો. JSONBin (સહેલું) અથવા Supabase (પૂરી ડેટાબેઝ) પસંદ કરો.": "Sync your ledger with another phone. Choose JSONBin (easy) or Supabase (full database).", "પ્રિન્ટ, PDF અને પૂર્વદર્શન પર આ પસંદગી લાગુ પડશે. પસંદગી આપોઆપ સેવ થાય છે.": "This choice applies to print, PDF and preview. It is saved automatically.", "ફક્ત નવી ફાઇલ લોડ થાય (રિલોડ) — કંઈ ઇન્સ્ટોલ કરવાનું નહીં.": "Only the new file is loaded (reload) — nothing to install.", "ફાઇલ ફોનમાં જ વંચાય છે — કંઈ પણ બહાર મોકલાતું નથી. જૂની .xls ફાઇલ ચાલશે નહીં; Excel માં “Save As → .xlsx” કરો.": "The file is read on the phone itself — nothing is sent out. Old .xls files will not work; in Excel use “Save As → .xlsx”.", "ભાષા": "Language", "લોન ફોર્મમાં દેખાતા સ્લેબ ઉમેરો · બદલો · ડિલીટ કરો. ફેરફાર તરત જ લોન ફોર્મમાં લાગુ થશે.": "Add · edit · delete the amount slabs shown in the loan form. Changes apply to the form immediately.", "લોન ફોર્મમાં દેખાતી શરતો ઉમેરો · બદલો · ડિલીટ કરો. ફેરફાર ફોર્મમાં પણ દેખાશે.": "Add · edit · delete the terms shown in the loan form. Changes show in the form too.", "વેબ/PWA માં:": "In web/PWA:", "સ્થિતિ:": "Status:", "⚠️ SMS સર્વરમાં લોગિન થયું નહીં": "⚠️ SMS server login failed", "⚠️ કોઈ જામીન પસંદ નથી": "⚠️ No guarantor selected", "✅ એકાઉન્ટ બન્યું — હવે સાઇન ઇન કરો.": "✅ Account created — now sign in.", "🆕 Data Repo બનાવો (Private)": "🆕 Create a Data Repo (Private)", "💡 શરતો જોવા \"જુઓ\" બટન દબાવો. Admin Settings → શરતો માંથી બદલી શકાય.": "💡 Press the \"View\" button to see the terms. You can change them in Admin Settings → Terms.", "+91 મોબાઇલ": "+91 mobile", "+91 મોબાઇલ (જરૂરી નથી)": "+91 mobile (optional)", "Server પર સેટ કરેલો Token": "Token set on the server", "ઓછામાં ઓછા 4 અક્ષર": "At least 4 characters", "કારણ લખો…": "Write the reason…", "છેલ્લો": "Last", "તમારું GitHub username": "Your GitHub username", "દા.ત. +91 98765 43210": "e.g. +91 98765 43210", "દા.ત. GJ/1234/2020": "e.g. GJ/1234/2020", "દા.ત. અબ્બાસ અંસારી": "e.g. Abbas Ansari", "દા.ત. મોડાસા, જિ. અરવલ્લી": "e.g. Modasa, Dist. Aravalli", "પાર્ટીનું નામ": "Party name", "પાર્ટીનું નામ કે મોબાઇલ શોધો…": "Search party name or mobile…", "રકમ *": "Amount *", "લોન, જામીન, એન્ટ્રી…": "Loan, guarantor, entry…", "વિભાગનું નામ (દા.ત. ઉધાર)": "Section name (e.g. Credit)", "શરત લખો…": "Write the term…", "શરતો, પાર્ટી, બેકઅપ…": "Terms, parties, backup…", "સભ્ય શોધો…": "Search member…", "આ ફક્ત સભ્ય માટે છે": "This is for members only", "એન્ટ્રી ડિલીટ થઈ": "Entry deleted", "કેટેગરી નથી": "No category", "ડેટા નથી": "No data", "પસંદગી સેવ થઈ શકાઈ નથી": "Couldn't save the choice", "પહેલાં ખુલેલું ફોર્મ બંધ કરો.": "Close the open form first.", "ફિલ્ટર ખાલી કર્યું": "Filters cleared", "સુધારો રદ થયો": "Edit cancelled", "સેવ થઈ શક્યું નહીં": "Couldn't save", "ℹ️ આ નામનો Repo પહેલેથી છે — ચાલશે": "ℹ️ A repo with this name already exists — fine", "ℹ️ સામાન્ય કેટેગરી ઉમેરી — સેટિંગમાં બદલી શકાય": "ℹ️ Default category added — change it in Settings", "☁️ Auto Sync ચાલુ થયું": "☁️ Auto sync started", "☁️ GitHub થી લીધું": "☁️ Pulled from GitHub", "☁️ GitHub પર મોકલ્યું": "☁️ Sent to GitHub", "☁️ ક્લાઉડ પર મોકલ્યું": "☁️ Sent to the cloud", "☁️ ક્લાઉડથી લીધું": "☁️ Pulled from the cloud", "☁️ ખાલી કર્યું": "☁️ Cleared", "☁️ સર્વર પર મોકલ્યું": "☁️ Sent to the server", "☁️ સર્વરથી લીધું": "☁️ Pulled from the server", "⚠️ API કી અને Bin ID ભરો": "⚠️ Enter the API key and Bin ID", "⚠️ Accepted લોન ફક્ત Admin ડિલીટ કરી શકે": "⚠️ Only an admin can delete an accepted loan", "⚠️ Active record નથી": "⚠️ No active record", "⚠️ GitHub Token/Owner/Repo નાખો": "⚠️ Enter GitHub token / owner / repo", "⚠️ GitHub પર ડેટા નથી — પહેલા Push કરો": "⚠️ No data on GitHub — push first", "⚠️ PDF બનાવી શકાયું નથી": "⚠️ Couldn't create the PDF", "⚠️ PDF બની શક્યું નહીં": "⚠️ The PDF couldn't be made", "⚠️ PDF લાઇબ્રેરી લોડ થઈ નહીં": "⚠️ The PDF library didn't load", "⚠️ PNG / JPG / WebP ઇમેજ પસંદ કરો": "⚠️ Choose a PNG / JPG / WebP image", "⚠️ Pending ફોર્મ": "⚠️ Pending form", "⚠️ QR ઉપલબ્ધ નથી": "⚠️ QR not available", "⚠️ QR લાઇબ્રેરી ઉપલબ્ધ નથી": "⚠️ QR library not available", "⚠️ QR લાઇબ્રેરી ઉપલબ્ધ નથી (ઇન્ટરનેટ તપાસો)": "⚠️ QR library not available (check the internet)", "⚠️ Repo નામ નાખો (દા.ત. ansar-ledger-data)": "⚠️ Enter a repo name (e.g. ansar-ledger-data)", "⚠️ Server પર ડેટા નથી": "⚠️ No data on the server", "⚠️ Settingsમાં લોનની કેટેગરી ગોઠવો": "⚠️ Set the loan categories in Settings", "⚠️ Share ઉપલબ્ધ નથી": "⚠️ Share not available", "⚠️ Supabase સેટિંગ ભરો": "⚠️ Fill in the Supabase settings", "⚠️ અંતિમ તારીખ": "⚠️ End date", "⚠️ અમાન્ય QR — સભ્ય કાર્ડ સ્કેન કરો": "⚠️ Invalid QR — scan a member card", "⚠️ અયોગ્ય નામ": "⚠️ Invalid name", "⚠️ અરજદારનું નામ જરૂરી": "⚠️ Applicant's name is required", "⚠️ આ ડિવાઇસ પર પસંદગી સેવ થઈ શકાઈ નથી": "⚠️ Couldn't save the choice on this device", "⚠️ આ કેટેગરી પહેલેથી વપરાયેલી છે": "⚠️ This category is already in use", "⚠️ આ કેટેગરી વપરાયેલી છે": "⚠️ This category is in use", "⚠️ આ નામ પહેલેથી છે": "⚠️ This name already exists", "⚠️ આ ફોર્મ મંજૂર થઈ ગયું છે": "⚠️ This form is already approved", "⚠️ આ મોબાઇલ પહેલેથી વપરાયેલો છે": "⚠️ This mobile number is already used", "⚠️ આ રકમ પહેલેથી છે": "⚠️ This amount already exists", "⚠️ આ લોગિન પહેલેથી છે": "⚠️ This login already exists", "⚠️ આ લોન પહેલેથી Accept થઈ ગઈ છે": "⚠️ This loan is already accepted", "⚠️ આ સભ્ય આ ડિવાઇસ પર મળ્યો નથી (ડેટા સિંક તપાસો)": "⚠️ This member was not found on this device (check data sync)", "⚠️ આ હપ્તાના બાકી દંડ મુજબ રકમ અને તારીખ પસંદ કરો": "⚠️ Pick the amount and date as per the pending penalty of this instalment", "⚠️ આપવાની (જાવક) કેટેગરી પસંદ કરો": "⚠️ Choose the expense (given) category", "⚠️ આપેલ (જાવક) કેટેગરી જરૂરી": "⚠️ The given (expense) category is required", "⚠️ આપેલ કેટેગરી જાવક હોવી જોઈએ": "⚠️ The given category must be an expense", "⚠️ એન્ટ્રી નથી": "⚠️ No entry", "⚠️ એન્ટ્રી મળી નથી": "⚠️ Entry not found", "⚠️ ઓછામાં ઓછા 0 જામીન રાખવા પડશે": "⚠️ At least 0 guarantors must remain", "⚠️ ઓછામાં ઓછા 1 જામીન \"આ જામીન બદલવાના\" તરીકે પસંદ કરો": "⚠️ Tick at least 1 guarantor under \"Change this guarantor\"", "⚠️ ઓછામાં ઓછા 1 નવો જામીન જરૂરી (જૂના જામીન ☑ કરો)": "⚠️ At least 1 new guarantor is required (☑ an old guarantor)", "⚠️ ઓછામાં ઓછા 4 અક્ષર": "⚠️ At least 4 characters", "⚠️ ઓછામાં ઓછી 1 લાઇન જરૂરી": "⚠️ At least 1 row is required", "⚠️ ઓછામાં ઓછો 1 જામીનદાર જરૂરી": "⚠️ At least 1 guarantor is required", "⚠️ કંઈક ભૂલ થઈ — ફરી પ્રયત્ન કરો": "⚠️ Something went wrong — try again", "⚠️ કેટેગરી અને રકમ બંને જરૂરી": "⚠️ Both category and amount are required", "⚠️ કોનો લોન દંડ ભરવાનો છે તે પસંદ કરો": "⚠️ Choose whose loan penalty you're paying", "⚠️ ખોટું છે": "⚠️ Incorrect", "⚠️ જમા (આવક) કેટેગરી જરૂરી": "⚠️ The income (recovery) category is required", "⚠️ જમા કેટેગરી આવક હોવી જોઈએ": "⚠️ The recovery category must be income", "⚠️ જમા કેટેગરી મળી નથી": "⚠️ Recovery category not found", "⚠️ ટેબલ મળ્યું નથી": "⚠️ Table not found", "⚠️ ડેટા નથી": "⚠️ No data", "⚠️ તમે ચાલુ લોનમાં જામીનદાર છો, નવી લોન માટે ફોર્મ ભરી શકાતું નથી": "⚠️ You are a guarantor on a running loan, so you can't apply for a new one", "⚠️ તારીખ": "⚠️ Date", "⚠️ તારીખ ખોટી છે": "⚠️ The date is wrong", "⚠️ તારીખ પસંદ કરો": "⚠️ Choose a date", "⚠️ દરેક ભરેલી લાઇનમાં કેટેગરી અને યોગ્ય રકમ આપો": "⚠️ Give a category and a valid amount in every filled row", "⚠️ નવા જામીન જૂના જામીન ☑ કરવાથી ઓટો ઉમેરાય છે": "⚠️ New guarantors are added automatically when you ☑ an old one", "⚠️ નવી એન્ટ્રીમાં આ શૉર્ટકટ વાપરો": "⚠️ Use this shortcut in a new entry", "⚠️ નામ જરૂરી": "⚠️ Name is required", "⚠️ પસંદ કરેલા હપ્તાઓના બાકી દંડથી વધુ રકમ ભરી શકાતી નથી": "⚠️ You can't pay more than the pending penalty of the selected instalments", "⚠️ પસંદ કરેલા હપ્તાના બાકી દંડથી વધુ રકમ ભરી શકાતી નથી": "⚠️ You can't pay more than the pending penalty of the selected instalment", "⚠️ પહેલાં Cloud સેટ કરી સેવ કરો": "⚠️ Set up the cloud and save first", "⚠️ પહેલા GitHub Token નાખો": "⚠️ Enter the GitHub token first", "⚠️ પહેલા સભ્ય ઉમેરો": "⚠️ Add a member first", "⚠️ પહેલેથી છે": "⚠️ Already exists", "⚠️ પાસવર્ડ ઓછામાં ઓછા 4 અક્ષર": "⚠️ Password must be at least 4 characters", "⚠️ પૂરું નામ લખવું જરૂરી છે": "⚠️ The full name is required", "⚠️ પ્રિન્ટ શરૂ થઈ શકી નથી": "⚠️ Printing couldn't start", "⚠️ ફક્ત એડમિન": "⚠️ Admins only", "⚠️ ફાઇલ 2 MB થી નાની રાખો": "⚠️ Keep the file under 2 MB", "⚠️ બંને પસંદ કરો": "⚠️ Choose both", "⚠️ માન્ય ચુકવણી તારીખ પસંદ કરો": "⚠️ Choose a valid payment date", "⚠️ મોડ્યુલ મળ્યું નથી": "⚠️ Section not found", "⚠️ મોડ્યુલનું નામ જરૂરી": "⚠️ The section name is required", "⚠️ મોબાઇલ નંબર જરૂરી": "⚠️ Mobile number is required", "⚠️ મોબાઇલ નંબર નથી": "⚠️ No mobile number", "⚠️ યોગ્ય મોબાઇલ નંબર નાખો": "⚠️ Enter a valid mobile number", "⚠️ યોગ્ય મોબાઇલ નંબર નાખો (10 અંક, 6-9 થી શરૂ)": "⚠️ Enter a valid mobile number (10 digits, starting 6-9)", "⚠️ યોગ્ય રકમ નાખો": "⚠️ Enter a valid amount", "⚠️ રકમ ચૂકવેલી રકમ કરતાં ઓછી છે": "⚠️ The amount is less than the amount paid", "⚠️ રકમ જરૂરી": "⚠️ Amount is required", "⚠️ રિપોર્ટ નથી": "⚠️ No report", "⚠️ રિપોર્ટ બની શક્યો નહીં": "⚠️ The report couldn't be made", "⚠️ રેકોર્ડ પસંદ કરો": "⚠️ Select a record", "⚠️ લોન દંડ માટે અલગ નવી એન્ટ્રી ઉમેરો": "⚠️ Add a separate new entry for the loan penalty", "⚠️ લોન પસંદ કરો": "⚠️ Select a loan", "⚠️ લોન રકમ જરૂરી": "⚠️ Loan amount is required", "⚠️ લોન લેનાર જામીનદાર ન બની શકે": "⚠️ The borrower can't be a guarantor", "⚠️ લોન સ્લેબ પસંદ કરો": "⚠️ Choose a loan slab", "⚠️ લોનની તારીખ પસંદ કરો": "⚠️ Choose the loan date", "⚠️ વધારાના લોન વ્યવહાર માટે નવી એન્ટ્રી બનાવો": "⚠️ Create a new entry for an extra loan transaction", "⚠️ વસૂલાતની (આવક) કેટેગરી પસંદ કરો": "⚠️ Choose the recovery (income) category", "⚠️ વ્યુઅર માટે નામ જરૂરી": "⚠️ A name is required for the viewer", "⚠️ વ્યુઅર માટે મોબાઇલ નંબર જરૂરી": "⚠️ A mobile number is required for the viewer", "⚠️ શરત ખાલી": "⚠️ The term is empty", "⚠️ શરત લખો": "⚠️ Write the term", "⚠️ શરતો વાંચીને ✓ કરો": "⚠️ Read the terms and tick ✓", "⚠️ શીર્ષક જરૂરી": "⚠️ Title is required", "⚠️ સંદેશ લખો": "⚠️ Write a message", "⚠️ સભ્ય જરૂરી": "⚠️ Member is required", "⚠️ સભ્ય જોડાયેલો નથી": "⚠️ No member is linked", "⚠️ સભ્ય પસંદ કરો": "⚠️ Select a member", "⚠️ સભ્ય મળ્યો નથી": "⚠️ Member not found", "⚠️ સભ્યનો મોબાઇલ નંબર ખોટો છે": "⚠️ The member's mobile number is wrong", "⚠️ સર્વર URL નાખો": "⚠️ Enter the server URL", "⚠️ સેટિંગ પૂરું કરો": "⚠️ Complete the settings", "⚠️ હપ્તાની સંખ્યા અને રકમ તપાસો": "⚠️ Check the number of instalments and the amount", "✅ Data Repo બની ગયો (Private)": "✅ Data repo created (private)", "✅ QR શેર થયું": "✅ QR shared", "✅ અપડેટ થયું": "✅ Updated", "✅ આ લોન પૂર્ણ ચૂકવાઈ ગઈ છે": "✅ This loan is fully paid", "✅ કેટેગરી અપડેટ થઈ": "✅ Category updated", "✅ કેટેગરી ઉમેરાઈ": "✅ Category added", "✅ દેખાવ સેવ થયો": "✅ Appearance saved", "✅ પહેલેથી બંધ છે": "✅ Already closed", "✅ પ્રોફાઇલ અપડેટ થઈ": "✅ Profile updated", "✅ ફોર્મ સેવ થયું": "✅ Form saved", "✅ બની ગયું": "✅ Done", "✅ બની ગયું!": "✅ Done!", "✅ મોકલાયું": "✅ Sent", "✅ મોડ્યુલ અપડેટ થયું": "✅ Section updated", "✅ રંગ સેવ થયો": "✅ Colour saved", "✅ રિસ્ટોર થયું": "✅ Restored", "✅ રેકોર્ડ ઉમેરાયો": "✅ Record added", "✅ શરત અપડેટ": "✅ Term updated", "✅ શરત ઉમેરી": "✅ Term added", "✅ શેર થયું": "✅ Shared", "✅ સભ્ય ઉમેરાયો": "✅ Member added", "✅ સેવ થયું": "✅ Saved", "✅ સ્લેબ અપડેટ": "✅ Slab updated", "✅ સ્લેબ ઉમેર્યો": "✅ Slab added", "❌ Token ખોટો/અધિકાર નથી (401)": "❌ Token is wrong / no permission (401)", "❌ એન્ટ્રી સચવાઈ નથી — ફોનની મેમરી ભરાઈ છે": "❌ The entry couldn't be saved — phone storage is full", "❌ નામંજૂર થયું": "❌ Rejected", "❌ ફાઇલ ખોટી છે": "❌ The file is invalid", "❌ ફેરફાર સચવાયો નથી — મેમરી ભરાઈ છે": "❌ The change couldn't be saved — storage is full", "⬇️ sync-config.json ડાઉનલોડ થયું": "⬇️ sync-config.json downloaded", "🌐 Cloud જોડાયું — ડેટા આવે છે…": "🌐 Cloud connected — data is arriving…", "🌐 ક્લાઉડથી એકાઉન્ટ મેળવીએ છીએ…": "🌐 Getting accounts from the cloud…", "👋 સાઇન આઉટ થયું": "👋 Signed out", "💾 QR ઇમેજ સેવ થઈ — હવે WhatsApp પર મોકલો": "💾 QR image saved — now send it on WhatsApp", "💾 ડ્રાફ્ટ સેવ થયો": "💾 Draft saved", "💾 બેકઅપ ફાઇલ ડાઉનલોડ થઈ": "💾 Backup file downloaded", "📁 બંધ કર્યું": "📁 Closed", "📄 PDF બને છે…": "📄 Creating the PDF…", "📅 તારીખ અપડેટ થઈ": "📅 Date updated", "📋 કોપી થયું": "📋 Copied", "📋 કોપી થયું — WhatsApp/SMS માં પેસ્ટ કરો": "📋 Copied — paste it in WhatsApp/SMS", "📥 Excel ડાઉનલોડ થયું": "📥 Excel downloaded", "📥 ડાઉનલોડ થયું": "📥 Downloaded", "📩 SMS એપ ખૂલી રહી છે…": "📩 Opening the SMS app…", "📭 કંઈ નથી": "📭 Nothing here", "📭 પહેલેથી ખાલી છે": "📭 Already empty", "🔄 ડિફોલ્ટ શરતો પર રીસેટ": "🔄 Reset to default terms", "🔄 ડિફોલ્ટ સ્લેબ પર રીસેટ": "🔄 Reset to default slabs", "🔄 રીસેટ થયું": "🔄 Reset done", "🔑 પાસવર્ડ રીસેટ થયો": "🔑 Password reset", "🔑 પાસવર્ડ રીસેટ થયો!": "🔑 Password reset!", "🔒 PDF સેવ થયું": "🔒 PDF saved", "🔒 એન્ટ્રી ફક્ત એડમિન ઉમેરી શકે": "🔒 Only an admin can add an entry", "🔒 ફક્ત એડમિન": "🔒 Admins only", "🗑️ ડિલીટ થયું": "🗑️ Deleted", "🗑️ દૂર કર્યું": "🗑️ Removed", "🗑️ દૂર કર્યો": "🗑️ Removed", "🗑️ બધો ડેટા ખાલી કર્યો": "🗑️ All data cleared", "🗑️ શરત ડિલીટ": "🗑️ Term deleted", "🗑️ સિંક લોગ ખાલી કર્યો": "🗑️ Sync log cleared", "🗑️ સ્લેબ ડિલીટ": "🗑️ Slab deleted", "🧪 ડાયગ્નોસ્ટિક રિપોર્ટ સેવ થયો": "🧪 Diagnostic report saved", "🧹 એરર લોગ ખાલી કર્યો": "🧹 Error log cleared", "🧹 ખાલી કર્યું": "🧹 Cleared", "નામ, લોગો, સહી": "Name, logo, signature", "નામ, મોબાઇલ, સરનામું": "Name, mobile, address", "દેખાવ અને ભાષા": "Appearance & language", "ફોન્ટ, ભાષા, થીમ": "Font, language, theme", "સભ્ય સૂચિ": "Member list", "સભ્ય ઉમેરો, સુધારો": "Add and edit members", "આવક-ખર્ચના પ્રકાર": "Income & expense types", "મોડ્યુલ": "Module", "લોન શરતો અને હપ્તા": "Loan terms & instalments", "સ્લેબ, શરત": "Slabs, terms", "લોકો અને અધિકાર": "People & permissions", "વપરાશકર્તા અને લોગિન": "Users & login", "લોગિન બનાવો": "Create login", "ભૂમિકા પરવાનગી": "Role permissions", "કોણ શું કરે": "Who can do what", "ઓડિટ લોગ": "Audit log", "કોણે શું બદલ્યું": "Who changed what", "પ્રિન્ટ અને રિપોર્ટ": "Print & reports", "કઈ કોલમ દેખાય": "Which columns appear", "સહી, પાના નંબર": "Signature, page number", "સિસ્ટમ": "System", "બેકઅપ અને પુનઃસ્થાપન": "Backup & restore", "ફાઇલ, Excel": "File, Excel", "વર્ઝન": "Version", "ભાષા પસંદ કરો": "Choose language", "સેટિંગ વિભાગો": "Settings sections", "સેટિંગનું કામકાજ": "Settings workspace", "શોધો — સભ્ય, લોન, પ્રિન્ટ…": "Search — members, loans, print…", "રંગ, અક્ષર, ભાષા અને હલનચલન": "Colour, font, language & motion", "Close settings": "Close settings", "સભ્ય ફી મહિનાની વહેંચણી": "Member Fee Month Allocation", "માસિક સભ્ય ફી સ્થિતિ": "Monthly Member Fee Status", "મારી માસિક સભ્ય ફી સ્થિતિ": "My Monthly Member Fee Status", "બાકી સભ્ય ફી યાદી": "Pending Member Fees List", "માસિક ફી સેટિંગ": "Monthly Fee Settings", "માસિક ફી / શરૂઆત બદલો": "Edit Monthly Fee / Start", "ઓટોમેટિક વહેંચણી પર પાછા જાઓ": "Reset to Auto Allocation", "બધા સભ્યો બતાવો": "Show All Members", "ફક્ત બાકી સભ્યો બતાવો": "Show Pending Only", "માસિક ફી": "Monthly Fee", "બાકી મહિના": "Pending Months", "કુલ બાકી": "Total Due", "કુલ બાકી રકમ": "Total Pending Amount", "ક્યારથી લાગુ": "Effective From", "દર સેવ કરો": "Save Rate", "માસિક સભ્ય ફી દર અને ઇતિહાસ": "Monthly Member Fee Rate & History", "લાગુ મહિનો (YYYY-MM):": "Effective Month (YYYY-MM):", "રકમ (₹):": "Amount (₹):", "કોઈ સભ્યની ફી બાકી નથી 🎉": "No member fees are pending 🎉", "બધી ફી જમા ✓": "All Fees Paid ✓", "🎉 હાલ કોઈ સભ્ય ફી બાકી નથી.": "🎉 No member fees are currently pending.", "ઓટોમેટિક": "Automatic", "મેન્યુઅલ": "Manual", "એડવાન્સ": "Advance", "આગળનો": "Upcoming", "લાગુ નહીં": "Not applicable", "⚠️ યોગ્ય મહિનો અને રકમ લખો": "⚠️ Enter a valid month and amount", "✅ માસિક સભ્ય ફી દર સચવાયો": "✅ Monthly member fee rate saved", "✅ સભ્ય ફી સેટિંગ સચવાયું": "✅ Member fee settings saved", "લેજરમાં નાખવાની બાકી": "Pending posting to ledger", "મંજૂરીથી જામીન આપમેળે બદલાતા નથી — લેજર ફોર્મમાં ચકાસી લાગુ કરો": "Approval does not change guarantors automatically — check and apply in the ledger form", "જામીનદાર લાગુ કરવાનું સાધન તૈયાર નથી — પેજ ફરી ખોલો.": "The guarantor-apply tool is not ready — reopen the page.", "લોન લેજરમાં નાખી શકાઈ નથી.": "The loan could not be posted to the ledger.", "આ સ્લેબ માટે જરૂરી જામીનદારની સંખ્યા પૂરી ભરો.": "Fill the required number of guarantors for this slab.", "લોનની શરતો વાંચીને સ્વીકારો પછી મોકલો.": "Read and accept the loan terms, then send.", "તમારી ચાલુ લોન બાકી છે — પહેલાં તે પૂરી કરો, પછી નવી અરજી થશે.": "Your current loan is still outstanding — finish it first, then apply again.", "જામીનદાર યાદી બદલાઈ ગઈ છે — તાજી લોન વિગત જોઈ ફરી ચેક કરો.": "The guarantor list has changed — check the fresh loan details and try again.", "નવો જામીનદાર સભ્ય યાદીમાં મળતો નથી — નામ બરાબર લખો.": "The new guarantor is not found in the member list — write the name correctly.", "એન્ટ્રી હજુ ક્લાઉડ પર પહોંચી નથી — થોડી વાર પછી “લેજરમાં નાખો” ફરી દબાવો.": "The entry has not reached the cloud yet — tap “Post to ledger” again after a while."},
    hi: { "અધૂરો રીસ્ટોર મળ્યો છે. આ એપના બીજા બધા ટૅબ અને વિન્ડો બંધ કર્યા પછી જ ડેટા પાછો લાવો.": "अधूरा रीस्टोर मिला। डेटा वापस लाने से पहले इस ऐप के बाकी सभी टैब और विंडो बंद करें।", "અધૂરો રીસ્ટોર પાછો ફેરવો": "अधूरा रीस्टोर वापस करें", "રીસ્ટોર હજી પાછો ફરી શક્યો નથી. બીજા ટૅબ બંધ કરો અને સ્ટોરેજ તપાસો.": "रीस्टोर वापस नहीं हो सका। दूसरे टैब बंद करें और स्टोरेज जाँचें।", "⚠️ આ બ્રાઉઝરમાં સુરક્ષિત રીસ્ટોર ઉપલબ્ધ નથી.": "⚠️ इस ब्राउज़र में सुरक्षित रीस्टोर उपलब्ध नहीं है।", "⚠️ બીજા ટૅબમાં રીસ્ટોર ચાલી રહ્યો છે.": "⚠️ दूसरे टैब में रीस्टोर चल रहा है।", "અન્ય ટૅબમાં રીસ્ટોર થઈ રહ્યો છે. આ પાનું ફરી ખોલો.": "दूसरे टैब में रीस्टोर चल रहा है। यह पृष्ठ फिर खोलें।", "⚠️ બેકઅપ ડાઉનલોડ થયો, પણ ક્લાઉડ સિંક ચકાસી શકાયો નથી.": "⚠️ बैकअप डाउनलोड हुआ, लेकिन क्लाउड सिंक की पुष्टि नहीं हुई।", "⚠️ ક્લાઉડ સિંક ચકાસી શકાયો નથી.": "⚠️ क्लाउड सिंक की पुष्टि नहीं हुई।", "❌ રીસ્ટોર સંપૂર્ણ સચવાયો નથી — સ્ટોરેજ તપાસો; ડેટા ફરી ચકાસો.": "❌ रीस्टोर पूरी तरह सेव नहीं हुआ — स्टोरेज और डेटा जाँचें।", "વિનંતી બદલાઈ હોઈ શકે છે. ફરી લોડ કરો.": "अनुरोध बदल गया हो सकता है। फिर लोड करें।", "વિનંતી બીજા ઉપકરણ પર બદલાઈ છે. ફરી લોડ કરો.": "अनुरोध दूसरे उपकरण पर बदल गया है। फिर लोड करें।", "લોન લેજરમાં ચાલુ કરો": "ऋण बहीखाते में चालू करें", "અરજીની મંજૂરી થઈ ગઈ છે — આ બીજું પગલું છે. અહીં લોન લેજરમાં ચાલુ થશે, હપ્તાનું પત્રક બનશે અને પાર્ટીના ખાતામાં દેખાશે.": "आवेदन मंज़ूर हो चुका है — यह दूसरा कदम है। यहाँ ऋण बहीखाते में चालू होगा, किस्तों का पत्रक बनेगा और पार्टी के खाते में दिखेगा।", "લોન ખાતું": "ऋण खाता", "નવું લોન ખાતું": "नया ऋण", "લોન ચઢાવો કે જુઓ": "ऋण चढ़ाएँ या देखें", "તમારી લોન": "आपका ऋण", "તપાસમાં": "जाँच में", "નવી (બાકી)": "नया (बाकी)", "મંજૂર — લેજરમાં નાખવાની બાકી": "मंज़ूर — बहीखाते में डालना बाकी", "લેજરમાં નાખેલી": "बहीखाते में डाली", "હપ્તા ચાલુ": "किस्तें चल रही हैं", "પૂરી થયેલી": "पूरी चुकी", "લોન ખાતાં": "ऋण खाते", "આ લેજરની લોન છે. પાર્ટીની ઓનલાઇન અરજી ઉપરના કાર્ડમાં દેખાય છે — નિર્ણય અને લેજરમાં નાખવાનું કામ ત્યાંથી જ થાય.": "ये बहीखाते के ऋण हैं। पार्टी का ऑनलाइन आवेदन ऊपर के कार्ड में है — निर्णय और बहीखाते में डालने का काम वहीं से होता है।", "તમારી લોન, હપ્તા અને બાકી — બધું એક જ જગ્યાએ.": "आपका ऋण, किस्तें और बाकी — सब एक ही जगह।", "✅ લોન પહેલેથી લેજરમાં છે — ક્લાઉડ પર પણ નોંધાઈ": "✅ यह ऋण पहले से बहीखाते में है — क्लाउड पर भी दर्ज हुआ", "✍️ સહી ફરી કરો": "✍️ फिर से हस्ताक्षर", "✍️ સહી કરો": "✍️ हस्ताक्षर करें", "🧾 પાર્ટી તરફથી આવેલી ઓનલાઇન અરજી": "🧾 पार्टी से आया ऑनलाइन आवेदन", "આ અરજી પાર્ટીએ ઓનલાઇન મોકલી છે — “નિર્ણય કરો” દબાવો, અને મંજૂરી પછી “⚡ એક ક્લિકમાં લેજરમાં નાખો” થી લોન લેજરમાં ઊઠશે.": "यह आवेदन पार्टी ने ऑनलाइन भेजा है — “निर्णय करें” दबाएँ, और मंज़ूरी के बाद “⚡ एक क्लिक में बहीखाते में डालें” से ऋण बहीखाते में आ जाएगा।", "નિર્ણય કરો": "निर्णय करें", "ગણતરી ન આવી": "गिनती नहीं आई", "બંધ — ટિક કરો": "बंद — टिक करें", "રદ થયેલી પણ બતાવો": "रद्द की गई भी दिखाएँ", "🔔 આ ફોન પર સૂચના ચાલુ — પાર્ટી અરજી મોકલશે ત્યારે ખબર પડશે": "🔔 इस फ़ोन पर सूचना चालू — पार्टी आवेदन भेजेगी तो पता चलेगा", "અરજીઓની યાદી ન આવી અને સર્વરનો જવાબ પણ નહીં —": "सूची नहीं आई और सर्वर का जवाब भी नहीं —", "બધી અરજી પર નિર્ણય થઈ ગયો છે — “રદ થયેલી પણ બતાવો” ટિક કરો.": "सभी आवेदनों पर निर्णय हो गया है — “रद्द की गई भी दिखाएँ” टिक करें।", "હજુ કોઈ અરજી આવી નથી. પાર્ટી ફોર્મ મોકલે એટલે અહીં તરત દેખાશે.": "अभी कोई आवेदन नहीं आया। पार्टी फ़ॉर्म भेजेगी तो यहाँ तुरंत दिखेगा।", "✅ લેજરમાં નાખેલી ·": "✅ बहीखाते में डाली ·", "✅ લેજરમાં નાખવામાં આવી ·": "✅ बहीखाते में डाली गई ·", "લેજરમાં નાખી શકાયું નહીં": "बहीखाते में नहीं डाला जा सका", "✅ લેજરમાં નાખેલી": "✅ बहीखाते में डाली", "⏳ લેજરમાં નાખવાની બાકી": "⏳ बहीखाते में डालना बाकी", "⚡ એક ક્લિકમાં લેજરમાં નાખો": "⚡ एक टैप में बहीखाते में डालें", "લેજરમાં નાખાઈ રહી છે…": "बहीखाते में डाला जा रहा है…", "લોન લેજરમાં નાખી શકાય નથી.": "लोन बहीखाते में नहीं डाला जा सका।", "લેજરમાં નાખી શકાયું નહીં.": "बहीखाते में नहीं डाला जा सका।", "✅ મંજૂર લોન લેજરમાં નાખી — પાર્ટીને દેખાશે": "✅ मंजूर लोन बहीखाते में डाला — पार्टी को दिखेगा", "⚠️ લેજરમાં નાખી પણ ક્લાઉડ પર નોંધ ન થઈ — “લેજરમાં નાખો” ફરી દબાવો": "⚠️ बहीखाते में डाला, पर ऑनलाइन दर्ज नहीं हुआ — “बहीखाते में डालें” फिर दबाएँ", "લેજર હજી તૈયાર નથી — પેજ ફરી ખોલો.": "बहीखाता अभी तैयार नहीं है — पेज फिर खोलें।", "✅ લેજરમાં નાખવામાં આવી": "✅ बहीखाते में डाली गई", "⏳ એડમિન લેજરમાં નાખે એટલે હપ્તા દેખાશે": "⏳ एडमिन बहीखाते में डालते ही किस्तें दिखेंगी", "મંજૂર કર્યા પછી “⚡ એક ક્લિકમાં લેજરમાં નાખો” દબાવો — લોન સીધી લેજરમાં ઊઠશે.": "मंजूरी के बाद “⚡ एक टैप में बहीखाते में डालें” दबाएँ — लोन सीधे बहीखाते में चढ़ेगा।", "🔒 આ કામ ફક્ત એડમિનનું છે": "🔒 यह काम सिर्फ़ एडमिन का है", "ફક્ત લોન અરજી લેજરમાં નાખી શકાય": "सिर्फ़ लोन आवेदन बहीखाते में डाला जा सकता है", "પહેલા અરજી મંજૂર કરો": "पहले आवेदन मंजूर करें", "આ અરજી પહેલેથી લેજરમાં નાખેલી છે": "यह आवेदन पहले से बहीखाते में डाला गया है", "અરજી વાંચી શકાઈ નથી — પેજ ફરી ખોલો": "आवेदन पढ़ा नहीं जा सका — पेज फिर खोलें", "અરજીમાં લોન ફોર્મની વિગત અધૂરી છે": "आवेदन में लोन फ़ॉर्म की जानकारी अधूरी है", "આ રકમનો લોન સ્લેબ મળ્યો નથી — “લેજર ફોર્મમાં ખોલો” થી પસંદ કરો": "इस रकम का लोन स्लैब नहीं मिला — “बहीखाता फ़ॉर्म में खोलें” से चुनें", "અંતિમ તારીખ મળી નથી": "आख़िरी किस्त की तारीख नहीं मिली",  "↩️ અરજી પાછી ખેંચો": "↩️ आवेदन वापस लें", "↩️ પાછી ખેંચેલી": "↩️ वापस लिया", "પાછી ખેંચેલી": "वापस लिया", "આ અરજી પાછી ખેંચવી છે? પછી એના પર નિર્ણય થશે નહીં.": "यह आवेदन वापस लें? फिर इस पर निर्णय नहीं होगा।", "પાછી ખેંચાઈ રહી છે…": "वापस लिया जा रहा है…", "અરજી પાછી ખેંચી શકાઈ નથી.": "आवेदन वापस नहीं लिया जा सका।", "✏️ સુધારીને ફરી મોકલો": "✏️ सुधारकर फिर भेजें", "નિર્ણય પૂરો થયો": "निर्णय पूरा हुआ", "તમારી અગાઉની અરજીની વિગતો ભરેલી છે — જે બદલવું હોય તે સુધારીને ફરી મોકલો.": "आपका पिछला आवेदन भरा हुआ है — जो बदलना हो सुधारकर फिर भेजें।", "આ પ્રકારની અરજી પહેલેથી બાકી છે — એનો નિર્ણય થાય પછી નવી મોકલો.": "इस तरह का आवेदन पहले से बाकी है — उसका निर्णय होने के बाद नया भेजें।", "આ અરજી પર નિર્ણય થઈ ગયો છે — હવે બદલી શકાય નહીં.": "इस आवेदन पर निर्णय हो गया है — अब बदला नहीं जा सकता।", "આ સ્થિતિ બદલવાની પરવાનગી નથી.": "यह स्थिति बदलने की अनुमति नहीं है।", "આ અરજી તમારી નથી.": "यह आवेदन आपका नहीं है।", "ચકાસનાર": "समीक्षक",  "ખાતાં પ્રકાર કેટેગરી વિભાગ મોડ્યુલ Accounts Categories Modules": "खाते, प्रकार, श्रेणी, विभाग, मॉड्यूल", "શરતો સ્લેબ લોન હપ્તા Terms installments plans loan": "शर्तें, स्लैब, लोन, किस्तें", "પ્રોફાઇલ પાસવર્ડ Profile": "प्रोफ़ाइल, पासवर्ड", "યુઝર લોગિન Users": "उपयोगकर्ता, लॉगिन", "દેખાવ અક્ષર જગ્યા ગતિ Appearance": "रूप, फ़ॉन्ट, जगह, गति", "લોગો નામ Logo": "लोगो, नाम", "રિપોર્ટ કોલમ એન્ટ્રી યાદી ડિફોલ્ટ દૃશ્ય ટોગલ સભ્ય મુજબ બધી એન્ટ્રી Entries default view toggle": "रिपोर्ट, कॉलम, एंट्री, सूची, डिफ़ॉल्ट दृश्य, टॉगल, सदस्य के अनुसार सभी एंट्री", "પ્રિન્ટ લેટરહેડ કાગળ A4 A5 સહી શબ્દોમાં લોગો Print letterhead paper signature": "प्रिंट, लेटरहेड, कागज़ A4/A5, हस्ताक्षर, शब्दों में राशि, लोगो", "ડેટા બેકઅપ રિસ્ટોર Data backup restore export": "डेटा, बैकअप, रिस्टोर, एक्सपोर्ट", "ક્લાઉડ સિંક Cloud": "क्लाउड, सिंक", "અપડેટ નવું વર્ઝન update version": "अपडेट, नया वर्ज़न", "app install download QR એપ ઇન્સ્ટોલ ડાઉનલોડ": "ऐप इंस्टॉल, डाउनलोड, QR, ऐप इंस्टॉल, डाउनलोड", "પાર્ટી સુધારો": "पार्टी संपादित करें", "પાર્ટી ડિલીટ કરો": "पार्टी हटाएँ", "આ કૉલમથી સૉર્ટ કરો": "इस कॉलम से क्रमबद्ध करें", "બદલો": "बदलें", "આઇકોન ફોન્ટ": "आइकन फ़ॉन्ट", "ગુજરાતી ફોન્ટ": "गुजराती फ़ॉन्ट", "PDF છબી": "PDF छवि", "બહારથી લાવી શકાયું નહીં (CSP કે ઇન્ટરનેટ)": "बाहर से नहीं लाया जा सका (CSP या इंटरनेट)", "આઇકોન દેખાતા નથી — ફાઇલ અધૂરી ઉતરી હોય શકે. પાનું ફરી ખોલો;": "आइकन नहीं दिख रहे — फ़ाइल अधूरी उतरी हो सकती है। पेज फिर खोलें;", "હિસાબ, PDF ને QR એમ જ ચાલશે.": "हिसाब, PDF और QR ऐसे ही चलेंगे।", "આ બ્રાઉઝરમાં આધાર નથી": "इस ब्राउज़र में समर्थन नहीं", "બ્રાઉઝરે પરવાનગી અટકાવી છે": "ब्राउज़र ने सूचना रोक रखी है", "પરવાનગી માંગવામાં આવે છે…": "ब्राउज़र से अनुमति माँगी जा रही है…", "પરવાનગી આપવી પડશે": "पहले अनुमति दें", "ફોન સૂચના ચાલુ થઈ શકી નથી": "फ़ोन सूचना शुरू नहीं हो सकी", "🔔 હિસાબ બદલાવની સૂચના ચાલુ": "🔔 हिसाब बदलाव की सूचना चालू", "🔕 હિસાબ બદલાવની સૂચના બંધ": "🔕 हिसाब बदलाव की सूचना बंद", "હજુ કોઈ ડિવાઇસ જોડાયેલ નથી": "अभी कोई डिवाइस जुड़ा नहीं", "ફોન સૂચના ચાલુ": "फ़ोन सूचना चालू", "ફોન સૂચના બંધ": "फ़ोन सूचना बंद",  "સૂચના વિષે": "सूचना विषय", "બીજા ડિવાઇસ પરથી હિસાબ બદલાય ત્યારે": "जब दूसरा डिवाइस हिसाब बदले", "બીજા ડિવાઇસના હિસાબ બદલાવની સૂચના": "दूसरे डिवाइस से हिसाब बदलने पर सूचना", "ફોન સૂચના": "फ़ोन सूचना", "સેટિંગ": "सेटिंग", "સેટિંગ્સ": "सेटिंग्स", "સેટિંગ / SETTINGS": "सेटिंग", "મુખ્ય પાનું": "मुख्य पृष्ठ", "એન્ટ્રી": "एंट्री", "એન્ટ્રી — હિસાબ": "एंट्री — हिसाब", "એન્ટ્રીની યાદી": "एंट्री सूची", "નવી એન્ટ્રી": "नई एंट्री", "બધી એન્ટ્રી": "सभी एंट्री", "બધી એન્ટ્રી જુઓ": "सभी एंट्री देखें", "હિસાબ": "हिसाब", "હિસાબની નોંધ": "हिसाब की टिप्पणी", "આવક / ખર્ચ નોંધો": "आय / खर्च टिप्पणी", "તાજેતરની નોંધ": "हाल की टिप्पणी", "રિપોર્ટ": "रिपोर्ट", "રિપોર્ટ બનાવો": "रिपोर्ट बनाएँ", "રિપોર્ટ કોલમ": "रिपोर्ट कॉलम", "પ્રિન્ટ": "प्रिंट", "પ્રિન્ટ કરો": "प्रिंट करें", "પ્રિન્ટ અને લેટરહેડ": "प्रिंट और लेटरहेड", "લોન": "लोन", "લોન અરજીઓ": "लोन आवेदन", "વિનંતીઓ": "अनुरोध", "નિર્ણય બાકી અરજીઓ": "निर्णय बाकी आवेदन", "પાર્ટીના સંદેશા અને સ્થિતિ": "पार्टी के संदेश और स्थिति", "નિર્ણય બાકી લોન અને જામીન અરજીઓ": "निर्णय बाकी लोन और ज़मानत आवेदन", "લોન અરજી ફોર્મ": "लोन आवेदन फ़ॉर्म", "લોન શરતો": "लोन शर्तें", "લોન સ્લેબ": "लोन स्लैब", "લોન સ્લેબ અને શરતો": "लोन स्लैब और शर्तें", "લોન રકમ": "लोन राशि", "લોનની રકમ": "लोन राशि", "લોન લેવાનું કારણ": "लोन का कारण", "લોન લેનારનું નામ *": "उधारकर्ता का नाम *", "લોન લેનારનો મો.નંબર": "उधारकर्ता मोबाइल", "લોન લેનારનું સરનામું": "उधारकर्ता का पता", "લોન લેનારનું વ્યવસાય": "उधारकर्ता का व्यवसाय", "લોન લેનારના વાલીનું નામ": "उधारकर्ता के संरक्षक का नाम", "લોન લીધાની તારીખ": "लोन देने की तारीख", "લોન પાસ થયાની તારીખ": "लोन पास होने की तारीख", "લોન આપેલ": "लोन दिया", "લોન વસૂલાત": "लोन वसूली", "લોન વસુલાત": "लोन वसूली", "લોન હિસાબ": "लोन हिसाब", "લોન વિભાગ": "लोन विभाग", "લોન અરજીઓ જુઓ": "लोन आवेदन देखें", "જામીનદાર યાદી": "जमानतदार सूची", "ઉપલબ્ધ જામીનદાર": "उपलब्ध जमानतदार", "જામીન બદલવાનું ફોર્મ": "जमानतदार बदलने का फ़ॉर्म", "જામીનદાર બદલી": "जमानतदार बदली", "જામીનદાર બદલી ફોર્મ": "जमानतदार बदली फ़ॉर्म", "જામીન બદલવાનું કારણ": "जमानतदार बदलने का कारण", "જામીન બદલવાની શરતો": "जमानतदार बदलने की शर्तें", "જૂના જામીનદાર": "पुराना जमानतदार", "નવા જામીનદાર": "नया जमानतदार", "આ જામીન બદલવાના": "यह जमानतदार बदलें", "પાર્ટીઓ": "पार्टियाँ", "નવી પાર્ટી ઉમેરો": "नई पार्टी जोड़ें", "પાર્ટીના સંદેશ": "पार्टी संदेश", "કેટેગરી": "श्रेणी", "નવી કેટેગરી ઉમેરો": "नई श्रेणी जोड़ें", "વિભાગો": "विभाग", "નવો વિભાગ ઉમેરો": "नया विभाग जोड़ें", "વિભાગ બનાવો": "विभाग बनाएँ", "વિભાગનો હિસાબ": "विभाग का हिसाब", "હિસાબના વિભાગો": "हिसाब के विभाग", "હિસાબના વિભાગ": "हिसाब विभाग", "વપરાશકર્તા": "उपयोगकर्ता", "વપરાશકર્તાનાં ખાતાં": "उपयोगकर्ता खाते", "નવું લોગિન બનાવો": "नया लॉगिन बनाएँ", "ડેટા અને બેકઅપ": "डेटा और बैकअप", "ડેટા અને ક્લાઉડ": "डेटा और क्लाउड", "ડેટા સેવ કરો": "डेटा सहेजें", "બેકઅપ": "बैकअप", "બેકઅપ અને ડેટા": "बैकअप और डेटा", "બેકઅપ અને સિંક": "बैकअप और सिंक", "ક્લાઉડ સિંક": "Online Sync / क्लाउड सिंक", "ઓટો સિંક": "ऑटो सिंक", "દરરોજ બેકઅપ": "रोज़ बैकअप", "તરત સિંક": "तुरंत सिंक", "ઓટો SMS": "ऑटो SMS", "અપડેટ": "अपडेट", "અપડેટ તપાસો": "अपडेट जाँचें", "એપ અપડેટ": "ऐप अपडेट", "એપ વર્ઝન": "ऐप संस्करण", "દેખાવ": "रूप", "દેખાવ અને રિપોર્ટ": "रूप और रिपोर्ट", "દેખાવ અને ઓળખ": "रूप और पहचान", "પ્રોફાઇલ": "प्रोफ़ाइल", "પ્રોફાઇલ સુધારો": "प्रोफ़ाइल संपादित करें", "મારી પ્રોફાઇલ": "मेरी प्रोफ़ाइल", "લોગ આઉટ": "लॉग आउट", "બંધ કરો": "बंद करें", "સેવ": "सहेजें", "સેવ કરો": "सहेजें", "ફેરફાર સેવ કરો": "बदलाव सहेजें", "રદ કરો": "रद्द करें", "ઉમેરો": "जोड़ें", "શોધો": "खोजें", "વિકલ્પ શોધો": "विकल्प खोजें", "વિકલ્પ શોધો / Search": "विकल्प खोजें", "વિભાગો બતાવો": "विभाग दिखाएँ", "બધા વિકલ્પો": "सभी विकल्प", "બધી ગોઠવણ": "सभी सेटिंग", "તારીખ": "तारीख", "રકમ": "राशि", "પ્રકાર": "प्रकार", "સ્થિતિ": "स्थिति", "ક્રિયા": "क्रिया", "નામ": "नाम", "નામ, મોબાઇલ અને નોંધાયેલ વિગતો": "नाम, मोबाइल और दर्ज विवरण", "નામ, મોબાઇલ અને પાસવર્ડ": "नाम, मोबाइल और पासवर्ड", "સરનામું": "पता", "મોબાઇલ નંબર": "मोबाइल नंबर", "મોબાઇલ નંબર *": "मोबाइल नंबर *", "મો.નંબર": "मो.नंबर", "પિતાનું નામ": "पिता का नाम", "પૂરું નામ *": "पूरा नाम *", "વ્યવસાય": "व्यवसाय", "સભ્ય": "सदस्य", "સભ્ય પાસબુક": "सदस्य पासबुक", "લોગો અને નામ": "लोगो और नाम", "લોગો અપલોડ કરો": "लोगो अपलोड करें", "મંડળનું નામ (હેડર)": "संस्था का नाम (हेडर)", "મંડળની ઓળખ": "संस्था की पहचान", "મંડળનું નામ અને લોગો": "संस्था का नाम और लोगो", "સંસ્થાનું સરનામું (લેટરહેડ પર)": "संस्था का पता (लेटरहेड पर)", "લેટરહેડ પર સંસ્થાનો લોગો": "लेटरहेड पर संस्था का लोगो", "કાગળનું માપ": "कागज़ का आकार", "સામાન્ય": "सामान्य", "એપનો રંગ": "ऐप का रंग", "વાંચવા અને વાપરવાની સુવિધા": "पढ़ने और उपयोग की सुविधा", "રંગ, વાંચવાની જગ્યા અને હલનચલન": "रंग, पढ़ने की जगह और मोशन", "હલનચલન અને એનિમેશન ઓછાં રાખો": "मोशन और एनिमेशन कम रखें", "સંદેશા": "संदेश", "સંદેશ": "संदेश", "વાતચીત": "बातचीत", "મોકલો": "भेजें", "લાવો": "लाएँ", "નમૂનો ડાઉનલોડ": "नमूना डाउनलोड", "ફાઇલ પસંદ કરો": "फ़ाइल चुनें", "એન્ટ્રી ઉમેરો": "एंट्री जोड़ें", "પહેલા જુઓ": "पहले देखें", "લોગ ખાલી કરો": "लॉग खाली करें", "સિંક લોગ": "सिंक लॉग", "એરર લોગ જુઓ": "एरर लॉग देखें", "સિસ્ટમ અને ડિબગિંગ": "सिस्टम और डिबगिंग", "ડાયગ્નોસ્ટિક રિપોર્ટ": "डायग्नोस्टिक रिपोर्ट", "જોખમી વિભાગ": "खतरनाक विभाग", "બધો ડેટા કાઢો": "सारा डेटा हटाएँ", "ડિફૉલ્ટ ગોઠવણી / Reset options": "रीसेट विकल्प", "મૂળ સ્થિતિ": "मूल स्थिति", "શરતો": "शर्तें", "શરતો જુઓ": "शर्तें देखें", "નવી શરત ઉમેરો": "नई शर्त जोड़ें", "હપ્તા": "क़िस्तें", "હપ્તા રકમ": "क़िस्त राशि", "કુલ હપ્તા": "कुल किस्तें", "છેલ્લો હપ્તો": "अंतिम किस्त", "હપ્તાની રકમ": "किस्त राशि", "ફાઇલ ચાર્જ": "फ़ाइल चार्ज", "ફાઇલ ચાર્જ ફી": "फ़ाइल चार्ज फ़ीस", "ચેક નંબર": "चेक नंबर", "પાછળ": "पीछे", "પૂર્ણ": "पूर्ण", "જુઓ": "देखें", "તારીખ પ્રમાણે એન્ટ્રી કાઢો": "तारीख के अनुसार एंट्री निकालें", "હાલ બાકી રકમ": "वर्तमान बकाया", "ભરેલ હપ્તા": "भरी किस्तें", "ભરેલ હપ્તાની સંખ્યા": "भरी किस्तों की संख्या", "ભરેલ હપ્તાની કુલ રકમ": "भरी किस्तों की कुल राशि", "કુલ એન્ટ્રી:": "कुल एंट्री:", "કુલ ફોર્મ:": "कुल फ़ॉर्म:", "કુલ સભ્ય ફી": "कुल सदस्य शुल्क", "રેકોર્ડ:": "रिकॉर्ड:", "આપવાનું:": "देना:", "વસૂલાત:": "वसूली:", "અરજદાર": "आवेदक", "અરજદારનું નામ": "आवेदक का नाम", "અરજદારનું સરનામું": "आवेदक का पता", "અરજદારનો મોબાઇલ": "आवेदक मोबाइल", "અરજદારની માહિતી": "आवेदक विवरण", "અરજી વિગત": "आवेदन विवरण", "અરજીની વિગત": "आवेदन विवरण", "ફોર્મ": "फ़ॉर्म", "ફોર્મ નં": "फ़ॉर्म नं.", "ફોર્મ નંબર": "फ़ॉर्म नंबर", "ફોર્મ અને યાદીમાં જગ્યા": "फ़ॉर्म और सूची में जगह", "વાલીની સહી": "संरक्षक हस्ताक्षर", "વાલીનું નામ": "संरक्षक का नाम", "વાલીનો મો.નંબર": "संरक्षक मोबाइल", "વાલીનો મોબાઇલ": "संरक्षक मोबाइल", "સહી": "हस्ताक्षर", "લોન લેનારની સહી": "उधारकर्ता हस्ताक्षर", "લોન લેનારની બાહેધરી": "उधारकर्ता वचन-पत्र", "પ્રમુખ સહી": "अध्यक्ष हस्ताक्षर", "સેક્રેટરી સહી": "सचिव हस्ताक्षर", "ઉપ-પ્રમુખ સહી": "उपाध्यक्ष हस्ताक्षर", "પાસપોર્ટ સાઇઝ ફોટો": "पासपोर्ट साइज़ फ़ोटो", "ચુકવણી અને નોંધ": "भुगतान और टिप्पणी", "ચુકવણી પ્રકાર છુપાવો": "भुगतान प्रकार छिपाएँ", "નોંધ છુપાવો": "टिप्पणी छिपाएँ", "વાઉચર નં. છુપાવો": "वाउचर नं. छिपाएँ", "રિપોર્ટમાં દેખાતી વિગતો": "रिपोर्ट में दिखने वाली जानकारी", "રિપોર્ટમાં બતાવો:": "रिपोर्ट में दिखाएँ:", "રિપોર્ટમાં કયા કોલમ દેખાય તે પસંદ કરો.": "चुनें कि रिपोर्ट में कौन से कॉलम दिखें।", "પ્રિન્ટ / PDF માંથી કોલમ દૂર કરો:": "प्रिंट / PDF से कॉलम हटाएँ:", "એપમાં કંઈ ખોટું લાગે તો અહીંથી": "ऐप में कुछ गड़बड़ लगे तो यहाँ से", "કનેક્શન અને સિંકના વિકલ્પો": "कनेक्शन और सिंक विकल्प", "મોડ્યુલ અને ચુકવણી વ્યવસ્થા": "विभाग और भुगतान व्यवस्था", "લોન, હપ્તા અને જામીનદાર વ્યવસ્થા": "लोन, किस्तें और जमानतदार", "લોગિન અને વપરાશકર્તાની માહિતી": "लॉगिन और उपयोगकर्ता जानकारी", "ખાતા અને વપરાશકર્તા": "खाते और उपयोगकर्ता", "ડાઉનલોડ, રિસ્ટોર અને ડેટાની વ્યવસ્થા": "डाउनलोड, रिस्टोर और डेटा प्रबंधन", "રિપોર્ટ અને બેકઅપ": "रिपोर्ट और बैकअप", "લોન અને જામીન": "लोन और जमानतदार", "લોન અને ફોર્મ": "लोन और फ़ॉर्म", "હિસાબ અને લોન": "हिसाब और लोन", "મેનુ — બધા ફંક્શન": "मेन्यू — सभी सुविधाएँ", "મોટા નિયંત્રણો અને વધુ જગ્યા": "बड़े कंट्रोल और अधिक जगह", "તમારો હિસાબ, એક જ જગ્યાએ": "आपका हिसाब, एक ही जगह", "હિસાબની શરૂઆત અહીંથી": "हिसाब की शुरुआत यहाँ से", "હિસાબ ચકાસો": "हिसाब जाँचें", "દૈનિક આવક–જાવકની નોંધ": "दैनिक आय–खर्च टिप्पणी", "આવક અને જાવકના પ્રકાર": "आय और व्यय प्रकार", "ચુકવણી માટે પસંદ કરો": "भुगतान के लिए चुनें", "ચાલુ છે: Android એપમાં નવું APK": "चालू: Android ऐप में नया APK", "તમારી એપ તાજી છે": "आपका ऐप नया है", "તપાસ્યું નથી": "जाँचा नहीं", "હજી તપાસ્યું નથી — “અપડેટ તપાસો” દબાવો.": "अभी जाँचा नहीं — “अपडेट जाँचें” दबाएँ।", "હજી કોઈ પાર્ટી ઉમેરી નથી.": "अभी कोई पार्टी नहीं जोड़ी।", "કોઈ જામીન બદલવાનું ફોર્મ નથી.": "कोई जमानतदार बदली फ़ॉर्म नहीं।", "કોઈ લોન અરજી નથી.": "कोई लोन आवेदन नहीं।", "કોઈ વિકલ્પ મળ્યો નથી.": "कोई विकल्प नहीं मिला।", "હજુ કોઈ વિભાગ બનાવ્યો નથી.": "अभी कोई विभाग नहीं बनाया।", "ઓટો અપડેટ ચાલુ": "ऑटो अपडेट चालू", "ઓટો અપડેટ — પૂછ્યા વગર": "ऑटो अपडेट — बिना पूछे", "એપમાં કંઈ ખોટું લાગે તો": "ऐप में कुछ गड़बड़ लगे तो", "આપમેળે ડાઉનલોડ": "स्वतः डाउनलोड", "મફત API કી લો": "मुफ़्त API कुंजी लें", "મફત Supabase પ્રોજેક્ટ બનાવો": "मुफ़्त Supabase प्रोजेक्ट बनाएँ", "લિંક સેવ કરો": "लिंक सहेजें", "પટ્ટી કેવી દેખાશે": "पट्टी कैसी दिखेगी", "કેવી રીતે કામ કરે:": "यह कैसे काम करता है:", "લોન Accept કરો": "लोन स्वीकार करें", "મેં બધી શરતો વાંચી અને સ્વીકારી છે": "मैंने सभी शर्तें पढ़ीं और स्वीकार कीं", "નવો પાસવર્ડ (ખાલી રાખો તો જૂનો જ રહેશે)": "नया पासवर्ड (खाली छोड़ें तो पुराना ही रहेगा)", "નવો પાસવર્ડ (જરૂરી નથી)": "नया पासवर्ड (ज़रूरी नहीं)", "ચાલુ લોન પસંદ કરો": "चालू लोन चुनें", "લોન પસંદ કરો": "लोन चुनें", "લોન દંડ પસંદ કરો": "लोन जुर्माना चुनें", "દંડ દર (% / હપ્તો)": "जुर्माना दर (% / किस्त)", "નવો સ્લેબ ઉમેરો": "नया स्लैब जोड़ें", "શરતો રીસેટ": "शर्तें रीसेट", "જામીન શરતો રીસેટ": "जमानतदार शर्तें रीसेट", "સ્લેબ રીસેટ": "स्लैब रीसेट", "મોડ્યુલ પસંદ કરો": "विभाग चुनें", "-- કેટેગરી પસંદ કરો --": "-- श्रेणी चुनें --", "-- આપવાની કેટેગરી (જાવક) --": "-- देने की श्रेणी (व्यय) --", "-- કેટેગરી (આવક) --": "-- श्रेणी (आय) --", "-- કોઈ ચાલુ લોન નથી --": "-- कोई चालू लोन नहीं --", "આડું": "लैंडस्केप", "ઊભું": "पोर्ट्रेट", "સ્વયં (પહોળા ટેબલ પર આડું)": "स्वतः (चौड़ी टेबल पर लैंडस्केप)", "એક જ વાર કરવાનું:": "एक बार करना है:", "સાવચેતી:": "सावधानी:", "નોંધ:": "ध्यान दें:", "કોટો અહીં ચોટાડવો": "कोट यहाँ चिपकाएँ", "કોલમ કેવી રીતે?": "कॉलम कैसे हैं?", "ફાઇલમાં પહેલી લાઇન હેડર હોવી જોઈએ.": "फ़ाइल में पहली पंक्ति हेडर होनी चाहिए।", "દબાવો — રિપોર્ટ અહીં દેખાશે.": "दबाएँ — रिपोर्ट यहाँ दिखेगी।", "દબાવો — કેટલી એન્ટ્રી કઢાશે તે દેખાશે.": "दबाएँ — कितनी एंट्री निकलेंगी वह दिखेगा।", "તારીખની રેન્જ નાખો અને": "तारीख की रेंज डालें और", "તારીખનું સ્વરૂપ:": "तारीख का स्वरूप:", "એક જ વાર કરવાનું": "एक बार करना है", "| વસૂલાત:": "| वसूली:", "| રેકોર્ડ:": "| रिकॉर्ड:", "A4 (સામાન્ય)": "A4 (सामान्य)", "A5 (અડધું — રસીદ માટે)": "A5 (आधा — रसीद के लिए)", "Accept કરો": "स्वीकार करें", "Amount (લોન રકમ) *": "राशि (लोन रकम) *", "Android એપમાં:": "Android ऐप में:", "Android એપમાં ઓટો અપડેટ ચાલુ કરવા નીચે": "Android ऐप में ऑटो अपडेट चालू करने के लिए नीचे देखें", "Join QR બનાવો": "Join QR बनाएँ", "Join QR સ્કેન": "Join QR स्कैन", "Party પર click": "Party पर क्लिक करें", "QR શેર કરો": "QR साझा करें", "QR સ્કેન કરો": "QR स्कैन करें", "Sync Key (ડેટાનું નામ)": "Sync Key (डेटा का नाम)", "અપડેટ લિંક": "अपडेट लिंक", "અપડેટ લિંક (version.json)": "अपडेट लिंक (version.json)", "કૅમેરા શરૂ થાય છે…": "कैमरा शुरू हो रहा है…", "કૅમેરાથી આ QR સ્કેન": "कैमरे से यह QR स्कैन करें", "કૅમેરા ઉપલબ્ધ નથી — યાદીમાંથી સભ્ય પસંદ કરો:": "कैमरा उपलब्ध नहीं — सूची में से सदस्य चुनें:", "ખાસ: ડેટા માટે અલગ": "ध्यान: डेटा के लिए अलग", "છેલ્લું સિંક:": "अंतिम सिंक:", "છેલ્લા હપ્તાની તારીખ (Auto - 10 તારીખ)": "अंतिम क़िस्त की तारीख (ऑटो — 10 तारीख)", "જમીન": "ज़मीन", "જામીનદારની વિગત": "जमानतदार विवरण", "જામીનદારની બાહેધરી": "जमानतदार वचन-पत्र", "જામીનદાર બદલવાનું ફોર્મ": "जमानतदार बदलने का फ़ॉर्म", "જોનાર (ફક્ત વાંચવા)": "दर्शक (केवल पढ़ने के लिए)", "ડિફોલ્ટમાં": "डिफ़ॉल्ट में", "દિશા": "दिशा", "નીચે વધુ એન્ટ્રી છે": "नीचे और एंट्री हैं", "પસંદ કરો": "चुनें", "પ્રોવાઇડર:": "प्रोवाइडर:", "બદલીના ફોર્મ": "बदली फ़ॉर्म", "બીજા ફોનના": "दूसरे फ़ोन का", "બીજા ફોનના કૅમેરાથી": "दूसरे फ़ोन के कैमरे से", "માહિતી / પાસવર્ડ": "जानकारी / पासवर्ड", "રજિસ્ટ્રેશન નં.": "रजिस्ट्रेशन नं.", "રિપોર્ટના કોલમ": "रिपोर्ट के कॉलम", "લીલો · Emerald": "हरा · Emerald", "વાદળી · Indigo": "नीला · Indigo", "કથ્થઈ · Sand": "भूरा · Sand", "લોન માટેનું અરજી ફોર્મ": "लोन के लिए आवेदन फ़ॉर्म", "લોન રકમ પસંદ કરો": "लोन रकम चुनें", "લોન આપ્યાની તારીખ *": "लोन देने की तारीख *", "ઓળખાતા શબ્દો:": "पहचाने जाने वाले शब्द:", "ઉપરના": "ऊपर के", "ACTIVITY / તાજેતરનો હિસાબ": "ACTIVITY / हाल का हिसाब", "Add Installment / હપ્તો": "किस्त जोड़ें", "Excel / CSV ફાઇલમાંથી એન્ટ્રી ઉમેરો": "Excel / CSV फ़ाइल से एंट्री जोड़ें", "Module Info / મોડ્યુલ માહિતી": "मॉड्यूल जानकारी", "Reports Generator • ફિલ્ટર": "Reports Generator • फ़िल्टर", "અન્સાર યુવા મંડળ, મોડાસા": "अंसार युवा मंडल, मोडासा", "આ ડિવાઇસનો દેખાવ ગોઠવો.": "इस डिवाइस पर दिखावट अपनी पसंद के अनुसार सेट करें.", "આવક, ચુકવણી અને લોનની વ્યવસ્થા — સરળ અને વ્યવસ્થિત.": "आय, भुगतान और लोन — सरल और व्यवस्थित.", "એન્ટ્રી બદલાય ત્યારે સર્વર ગેટવે થી SMS મોકલે": "एंट्री बदलने पर सर्वर गेटवे से SMS भेजें", "તમારો ડેટા તમારા ડિવાઇસમાં સુરક્ષિત રહે છે": "आपका डेटा इसी डिवाइस पर सुरक्षित रहता है", "તારીખ પ્રમાણે છેલ્લી પાંચ નોંધ": "तारीख के अनुसार अंतिम पाँच नोट", "તારીખ, સભ્ય, કેટેગરી, રકમ": "तारीख, सदस्य, श्रेणी, राशि", "દર 30 સેકન્ડે ક્લાઉડમાંથી તપાસે (ફેરફાર જાતે પકડે)": "हर 30 सेकंड में क्लाउड से जाँचता है (बदलाव खुद पकड़ता है)", "દર 5 મિનિટે જાતે સિંક થાય": "हर 5 मिनट में अपने आप सिंक होता है", "નવું વર્ઝન આવે તો જાતે જ ડાઉનલોડ/લાગુ થાય": "नया वर्ज़न आने पर अपने आप डाउनलोड/लागू हो जाता है", "નવી એન્ટ્રી કરશો ત્યારે તાજેતરની નોંધ અહીં દેખાશે.": "नई एंट्री करने पर हाल का नोट यहाँ दिखेगा.", "બધો ડેટા કાયમ માટે કાઢી નાખે છે": "सारा डेटा हमेशा के लिए मिटा देता है", "મળે તો નીચે પટ્ટી આવે —": "मिले तो नीचे पट्टी आती है —", "રકમ શબ્દોમાં (દા.ત. અગિયાર હજાર નવસો રૂપિયા પૂરા)": "राशि शब्दों में (जैसे ग्यारह हज़ार नौ सौ रुपये पूरे)", "રોજ મધ્યરાત્રિએ ક્લાઉડમાં બેકઅપ થાય": "रोज़ मध्यरात्रि क्लाउड में बैकअप होता है", "લોનની શરતો": "लोन शर्तें", "જામીન બદલવાની શરતો / Guarantor Change Terms": "जमानतदार बदलने की शर्तें", "હપ્તા, અરજી અને જામીનની શરતો": "क़िस्त, आवेदन और ज़मानत की शर्तें", "સહી બોક્સ (તૈયાર કરનાર / ચકાસનાર / સભ્યની સહી)": "सही बॉक्स (तैयार करने वाला / जाँचने वाला / सदस्य का साइन)", "સામાન્ય ચુકવણી — પહેલાં મૂળ રકમ, પછી દંડ": "सामान्य भुगतान — पहले मूल राशि, फिर जुर्माना", "પહેલા ઉપરના જૂના જામીનમાં": "पहले ऊपर पुराने जमानतदार को चुनें", "☑ જૂના જામીન પસંદ કરો → ઓટો": "☑ पुराना जमानतदार चुनें → ऑटो", "⚡ ફિક્સ લિંક (ઓટો-અપડેટ)": "⚡ फ़िक्स लिंक (ऑटो-अपडेट)", "📲 બીજા ફોન/કોમ્પ્યુટરને ડેટા સાથે જોડો": "📲 दूसरे फ़ोन/कंप्यूटर को डेटा से जोड़ें", "-- વસૂલાતની કેટેગરી (આવક) --": "-- वसूली श्रेणी (आय) --", "જૂના જામીન નં. 1": "पुराना जमानतदार नं. 1", "જૂના જામીન નં. 2": "पुराना जमानतदार नं. 2", "નવા જામીનદારે અન્સાર યુવા મંડળના સભ્ય હોવા જરૂરી છે.": "नए जमानतदार का अंसार युवा मंडल का सदस्य होना ज़रूरी है।", "લોન માટેની પ્રોસેસ પુરી થયા પછી જ લોન આપવામાં આવશે.": "लोन प्रक्रिया पूरी होने के बाद ही लोन दिया जाएगा।", "જે જામીન બદલવાના હોય તેના પર ટિક કરો": "जिस जमानतदार को बदलना है उस पर टिक करें", "એપ બંધ કરીને ફરી ખોલો": "ऐप बंद करके फिर खोलें", "\"અપડેટ કરો\" દબાવતાં નવું APK ડાઉનલોડ થઈને ઇન્સ્ટોલર ખૂલશે (ડેટા જળવાય રહે).": "\"अपडेट करें\" दबाने पर नया APK डाउनलोड होकर इंस्टॉलर खुलेगा (डेटा सुरक्षित रहता है).", "JSONBin.io માં નવું bin બનાવીને તેનું ID અહીં નાખો.": "JSONBin.io पर नया bin बनाकर उसकी ID यहाँ डालें.", "SQL Editor માં table બનાવો:": "SQL Editor में table बनाएँ:", "· ↑ ↓ પસંદ કરો · Enter ખોલો · Esc બંધ કરો": "· ↑ ↓ चुनें · Enter खोलें · Esc बंद करें", "આવક, જાવક, લોન અને હપ્તાનો હિસાબ — એક જ જગ્યાએ, સરળ અને સુરક્ષિત.": "आय, खर्च, लोन और क़िस्तों का हिसाब — एक ही जगह, सरल और सुरक्षित.", "આવક/જાવકની કેટેગરી જોડીને પોતાનો વિભાગ બનાવો. દરેક વિભાગનું સાઇડબારમાં અલગ ટૅબ બનશે.": "आय/खर्च की श्रेणी जोड़कर अपना विभाग बनाएँ. हर विभाग का साइडबार में अलग टैब बनेगा.", "એકથી વધુ હપ્તા પસંદ કરો. ભરેલી કુલ રકમ નીચેના ક્રમમાં વહેંચાશે.": "एक से अधिक क़िस्त चुनें. भरी गई कुल राशि नीचे दिए क्रम में बाँटी जाएगी.", "એપ કઈ ભાષામાં દેખાય તે પસંદ કરો. તમારો ડેટા (નામ, નોંધ, કેટેગરી) જેમ લખ્યો છે તેમ જ રહેશે.": "ऐप किस भाषा में दिखे, चुनें. आपका डेटा (नाम, नोट, श्रेणी) जैसा लिखा है वैसा ही रहेगा.", "કરો — લિંક ખૂલતાં જ તે ડિવાઇસ આપમેળે ડેટા સાથે જોડાઈ જશે (QR મોડલમાં ⚡ ફિક્સ-લિંક ટૉગલ પણ છે). QR/ફાઇલમાં ગુપ્ત Key હોય છે — ફક્ત કમિટી/સભ્યોને જ મોકલો, જાહેર જગ્યાએ ન મૂકો!": " — लिंक खुलते ही वह डिवाइस डेटा से अपने आप जुड़ जाएगा (QR मोड में ⚡ फ़िक्स-लिंक टॉगल भी है). QR/फ़ाइल में गुप्त Key होती है — केवल कमेटी/सदस्यों को भेजें, सार्वजनिक जगह न रखें!", "કરો — લિંક ખૂલતાં જ તે ડિવાઇસ પર ડેટા સાથે ઍપ આપમેળે જોડાઈ જશે. કોપી-પેસ્ટની જરૂર નથી.": " — लिंक खुलते ही उस डिवाइस पर ऐप डेटा से अपने आप जुड़ जाएगी. कॉपी-पेस्ट की ज़रूरत नहीं.", "ખાલી રાખો તો એપ જ્યાં ચાલે છે ત્યાં જ `version.json` શોધશે. Android એપમાં અપડેટ માટે આમાં પૂરી લિંક નાખવી પડે.": "खाली छोड़ें तो ऐप जहाँ चल रहा है वहीं `version.json` खोजेगा. Android ऐप में अपडेट के लिए यहाँ पूरा लिंक डालना होगा.", "છે — નવું વર્ઝન આવે તો એપ જાતે જ ડાઉનલોડ કરી લે છે, પૂછવાની જરૂર નહીં. જોઈએ તો નીચેથી બંધ કરી શકાય.": " — नया वर्ज़न आने पर ऐप खुद डाउनलोड कर लेता है, पूछने की ज़रूरत नहीं. चाहें तो नीचे से बंद कर सकते हैं.", "ટિક કરેલી કોલમ પ્રિન્ટમાં દેખાશે નહીં — સ્ક્રીન પર એમ જ રહેશે.": "टिक की गई कॉलम प्रिंट में नहीं दिखेंगी — स्क्रीन पर वैसी ही रहेंगी.", "ડાઉનલોડ કરીને મોકલી શકાય — એમાં વર્ઝન, ડેટાની સંખ્યા, સ્ટોરેજ અને છેલ્લી ભૂલો હોય છે. એમાં તમારો હિસાબનો ડેટા નથી આવતો.": "डाउनलोड करके भेज सकते हैं — इसमें वर्ज़न, डेटा की संख्या, स्टोरेज और हाल की गड़बड़ियाँ होती हैं. इसमें आपका हिसाब का डेटा नहीं आता.", "તમારા સર્વર પર .env માં ACCESS_TOKEN સેટ કરો. ખાનગી ડેટા માટે આ provider વાપરો. Token આ browserમાં સેવ થશે; તેને public join linkમાં શેર ન કરો.": "अपने सर्वर पर .env में ACCESS_TOKEN सेट करें. निजी डेटा के लिए यही provider चुनें. Token इस ब्राउज़र में सुरक्षित रहेगा; इसे public join link में साझा न करें.", "તમારો હિસાબ બીજા ફોન સાથે સિંક કરો. JSONBin (સહેલું) અથવા Supabase (પૂરી ડેટાબેઝ) પસંદ કરો.": "अपना हिसाब दूसरे फ़ोन से सिंक करें. JSONBin (आसान) या Supabase (पूरा डेटाबेस) चुनें.", "પ્રિન્ટ, PDF અને પૂર્વદર્શન પર આ પસંદગી લાગુ પડશે. પસંદગી આપોઆપ સેવ થાય છે.": "यह चयन प्रिंट, PDF और पूर्वावलोकन पर लागू होगा. चयन अपने आप सेव होता है.", "ફક્ત નવી ફાઇલ લોડ થાય (રિલોડ) — કંઈ ઇન્સ્ટોલ કરવાનું નહીં.": "केवल नई फ़ाइल लोड होती है (रिलोड) — कुछ इंस्टॉल करने की ज़रूरत नहीं.", "ફાઇલ ફોનમાં જ વંચાય છે — કંઈ પણ બહાર મોકલાતું નથી. જૂની .xls ફાઇલ ચાલશે નહીં; Excel માં “Save As → .xlsx” કરો.": "फ़ाइल फ़ोन में ही पढ़ी जाती है — कुछ बाहर नहीं भेजा जाता. पुरानी .xls फ़ाइल नहीं चलेगी; Excel में “Save As → .xlsx” करें.", "ભાષા": "भाषा / Language", "લોન ફોર્મમાં દેખાતા સ્લેબ ઉમેરો · બદલો · ડિલીટ કરો. ફેરફાર તરત જ લોન ફોર્મમાં લાગુ થશે.": "लोन फ़ॉर्म में दिखने वाले स्लैब जोड़ें · बदलें · डिलीट करें. बदलाव तुरंत लोन फ़ॉर्म में लागू होगा.", "લોન ફોર્મમાં દેખાતી શરતો ઉમેરો · બદલો · ડિલીટ કરો. ફેરફાર ફોર્મમાં પણ દેખાશે.": "लोन फ़ॉर्म में दिखने वाली शर्तें जोड़ें · बदलें · डिलीट करें. बदलाव फ़ॉर्म में भी दिखेगा.", "વેબ/PWA માં:": "वेब/PWA में:", "સ્થિતિ:": "स्थिति:", "⚠️ SMS સર્વરમાં લોગિન થયું નહીં": "⚠️ SMS सर्वर में लॉगिन नहीं हुआ", "⚠️ કોઈ જામીન પસંદ નથી": "⚠️ कोई ज़मानतदार चुना नहीं गया", "✅ એકાઉન્ટ બન્યું — હવે સાઇન ઇન કરો.": "✅ अकाउंट बन गया — अब साइन इन करें.", "🆕 Data Repo બનાવો (Private)": "🆕 Data Repo बनाएँ (Private)", "💡 શરતો જોવા \"જુઓ\" બટન દબાવો. Admin Settings → શરતો માંથી બદલી શકાય.": "💡 शर्तें देखने के लिए \"देखें\" बटन दबाएँ. Admin Settings → शर्तें से बदल सकते हैं.", "+91 મોબાઇલ": "+91 मोबाइल", "+91 મોબાઇલ (જરૂરી નથી)": "+91 मोबाइल (ज़रूरी नहीं)", "Server પર સેટ કરેલો Token": "सर्वर पर सेट किया Token", "ઓછામાં ઓછા 4 અક્ષર": "कम से कम 4 अक्षर", "કારણ લખો…": "कारण लिखें…", "છેલ્લો": "अंतिम", "તમારું GitHub username": "आपका GitHub username", "દા.ત. +91 98765 43210": "जैसे +91 98765 43210", "દા.ત. GJ/1234/2020": "जैसे GJ/1234/2020", "દા.ત. અબ્બાસ અંસારી": "जैसे अब्बास अंसारी", "દા.ત. મોડાસા, જિ. અરવલ્લી": "जैसे मोडासा, जि. अरवल्ली", "પાર્ટીનું નામ": "पार्टी का नाम", "પાર્ટીનું નામ કે મોબાઇલ શોધો…": "पार्टी का नाम या मोबाइल खोजें…", "રકમ *": "राशि *", "લોન, જામીન, એન્ટ્રી…": "लोन, ज़मानत, एंट्री…", "વિભાગનું નામ (દા.ત. ઉધાર)": "विभाग का नाम (जैसे उधार)", "શરત લખો…": "शर्त लिखें…", "શરતો, પાર્ટી, બેકઅપ…": "शर्तें, पार्टी, बैकअप…", "સભ્ય શોધો…": "सदस्य खोजें…", "આ ફક્ત સભ્ય માટે છે": "यह केवल सदस्य के लिए है", "એન્ટ્રી ડિલીટ થઈ": "एंट्री डिलीट हो गई", "કેટેગરી નથી": "श्रेणी नहीं", "ડેટા નથી": "डेटा नहीं", "પસંદગી સેવ થઈ શકાઈ નથી": "पसंद सहेजी नहीं जा सकी", "પહેલાં ખુલેલું ફોર્મ બંધ કરો.": "पहले खुला फ़ॉर्म बंद करें.", "ફિલ્ટર ખાલી કર્યું": "फ़िल्टर खाली किया", "સુધારો રદ થયો": "बदलाव रद्द हुआ", "સેવ થઈ શક્યું નહીં": "सहेजा नहीं जा सका", "ℹ️ આ નામનો Repo પહેલેથી છે — ચાલશે": "ℹ️ इस नाम का Repo पहले से है — चलेगा", "ℹ️ સામાન્ય કેટેગરી ઉમેરી — સેટિંગમાં બદલી શકાય": "ℹ️ सामान्य श्रेणी जोड़ी — सेटिंग में बदल सकते हैं", "☁️ Auto Sync ચાલુ થયું": "☁️ ऑटो सिंक चालू हुआ", "☁️ GitHub થી લીધું": "☁️ GitHub से लिया", "☁️ GitHub પર મોકલ્યું": "☁️ GitHub पर भेजा", "☁️ ક્લાઉડ પર મોકલ્યું": "☁️ क्लाउड पर भेजा", "☁️ ક્લાઉડથી લીધું": "☁️ क्लाउड से लिया", "☁️ ખાલી કર્યું": "☁️ खाली किया", "☁️ સર્વર પર મોકલ્યું": "☁️ सर्वर पर भेजा", "☁️ સર્વરથી લીધું": "☁️ सर्वर से लिया", "⚠️ API કી અને Bin ID ભરો": "⚠️ API कुंजी और Bin ID भरें", "⚠️ Accepted લોન ફક્ત Admin ડિલીટ કરી શકે": "⚠️ स्वीकार किया लोन केवल एडमिन डिलीट कर सकता है", "⚠️ Active record નથી": "⚠️ कोई Active record नहीं", "⚠️ GitHub Token/Owner/Repo નાખો": "⚠️ GitHub Token/Owner/Repo डालें", "⚠️ GitHub પર ડેટા નથી — પહેલા Push કરો": "⚠️ GitHub पर डेटा नहीं — पहले Push करें", "⚠️ PDF બનાવી શકાયું નથી": "⚠️ PDF नहीं बन सका", "⚠️ PDF બની શક્યું નહીં": "⚠️ PDF नहीं बन सका", "⚠️ PDF લાઇબ્રેરી લોડ થઈ નહીં": "⚠️ PDF लाइब्रेरी लोड नहीं हुई", "⚠️ PNG / JPG / WebP ઇમેજ પસંદ કરો": "⚠️ PNG / JPG / WebP इमेज चुनें", "⚠️ Pending ફોર્મ": "⚠️ Pending फ़ॉर्म", "⚠️ QR ઉપલબ્ધ નથી": "⚠️ QR उपलब्ध नहीं", "⚠️ QR લાઇબ્રેરી ઉપલબ્ધ નથી": "⚠️ QR लाइब्रेरी उपलब्ध नहीं", "⚠️ QR લાઇબ્રેરી ઉપલબ્ધ નથી (ઇન્ટરનેટ તપાસો)": "⚠️ QR लाइब्रेरी उपलब्ध नहीं (इंटरनेट जाँचें)", "⚠️ Repo નામ નાખો (દા.ત. ansar-ledger-data)": "⚠️ Repo नाम डालें (जैसे ansar-ledger-data)", "⚠️ Server પર ડેટા નથી": "⚠️ सर्वर पर डेटा नहीं", "⚠️ Settingsમાં લોનની કેટેગરી ગોઠવો": "⚠️ Settings में लोन श्रेणी सेट करें", "⚠️ Share ઉપલબ્ધ નથી": "⚠️ Share उपलब्ध नहीं", "⚠️ Supabase સેટિંગ ભરો": "⚠️ Supabase सेटिंग भरें", "⚠️ અંતિમ તારીખ": "⚠️ अंतिम तारीख", "⚠️ અમાન્ય QR — સભ્ય કાર્ડ સ્કેન કરો": "⚠️ अमान्य QR — सदस्य कार्ड स्कैन करें", "⚠️ અયોગ્ય નામ": "⚠️ अमान्य नाम", "⚠️ અરજદારનું નામ જરૂરી": "⚠️ आवेदक का नाम ज़रूरी है", "⚠️ આ ડિવાઇસ પર પસંદગી સેવ થઈ શકાઈ નથી": "⚠️ इस डिवाइस पर पसंद सहेजी नहीं जा सकी", "⚠️ આ કેટેગરી પહેલેથી વપરાયેલી છે": "⚠️ यह श्रेणी पहले से उपयोग में है", "⚠️ આ કેટેગરી વપરાયેલી છે": "⚠️ यह श्रेणी उपयोग में है", "⚠️ આ નામ પહેલેથી છે": "⚠️ यह नाम पहले से है", "⚠️ આ ફોર્મ મંજૂર થઈ ગયું છે": "⚠️ यह फ़ॉर्म मंज़ूर हो चुका है", "⚠️ આ મોબાઇલ પહેલેથી વપરાયેલો છે": "⚠️ यह मोबाइल नंबर पहले से उपयोग में है", "⚠️ આ રકમ પહેલેથી છે": "⚠️ यह राशि पहले से है", "⚠️ આ લોગિન પહેલેથી છે": "⚠️ यह लॉगिन पहले से है", "⚠️ આ લોન પહેલેથી Accept થઈ ગઈ છે": "⚠️ यह लोन पहले ही स्वीकार हो चुका है", "⚠️ આ સભ્ય આ ડિવાઇસ પર મળ્યો નથી (ડેટા સિંક તપાસો)": "⚠️ यह सदस्य इस डिवाइस पर नहीं मिला (डेटा सिंक जाँचें)", "⚠️ આ હપ્તાના બાકી દંડ મુજબ રકમ અને તારીખ પસંદ કરો": "⚠️ इस क़िस्त के बकाया जुर्माने के अनुसार राशि और तारीख चुनें", "⚠️ આપવાની (જાવક) કેટેગરી પસંદ કરો": "⚠️ देने की (व्यय) श्रेणी चुनें", "⚠️ આપેલ (જાવક) કેટેગરી જરૂરી": "⚠️ दी गई (व्यय) श्रेणी ज़रूरी है", "⚠️ આપેલ કેટેગરી જાવક હોવી જોઈએ": "⚠️ दी गई श्रेणी व्यय होनी चाहिए", "⚠️ એન્ટ્રી નથી": "⚠️ एंट्री नहीं", "⚠️ એન્ટ્રી મળી નથી": "⚠️ एंट्री नहीं मिली", "⚠️ ઓછામાં ઓછા 0 જામીન રાખવા પડશે": "⚠️ कम से कम 0 ज़मानतदार रखने होंगे", "⚠️ ઓછામાં ઓછા 1 જામીન \"આ જામીન બદલવાના\" તરીકે પસંદ કરો": "⚠️ कम से कम 1 ज़मानतदार \"यह ज़मानत बदलें\" के रूप में चुनें", "⚠️ ઓછામાં ઓછા 1 નવો જામીન જરૂરી (જૂના જામીન ☑ કરો)": "⚠️ कम से कम 1 नया ज़मानतदार ज़रूरी (पुराने ज़मानतदार को ☑ करें)", "⚠️ ઓછામાં ઓછા 4 અક્ષર": "⚠️ कम से कम 4 अक्षर", "⚠️ ઓછામાં ઓછી 1 લાઇન જરૂરી": "⚠️ कम से कम 1 पंक्ति ज़रूरी", "⚠️ ઓછામાં ઓછો 1 જામીનદાર જરૂરી": "⚠️ कम से कम 1 ज़मानतदार ज़रूरी", "⚠️ કંઈક ભૂલ થઈ — ફરી પ્રયત્ન કરો": "⚠️ कुछ गड़बड़ हुई — फिर कोशिश करें", "⚠️ કેટેગરી અને રકમ બંને જરૂરી": "⚠️ श्रेणी और राशि दोनों ज़रूरी", "⚠️ કોનો લોન દંડ ભરવાનો છે તે પસંદ કરો": "⚠️ किसका लोन जुर्माना भरना है चुनें", "⚠️ ખોટું છે": "⚠️ गलत है", "⚠️ જમા (આવક) કેટેગરી જરૂરી": "⚠️ जमा (आय) श्रेणी ज़रूरी है", "⚠️ જમા કેટેગરી આવક હોવી જોઈએ": "⚠️ जमा श्रेणी आय होनी चाहिए", "⚠️ જમા કેટેગરી મળી નથી": "⚠️ जमा श्रेणी नहीं मिली", "⚠️ ટેબલ મળ્યું નથી": "⚠️ टेबल नहीं मिला", "⚠️ ડેટા નથી": "⚠️ डेटा नहीं", "⚠️ તમે ચાલુ લોનમાં જામીનદાર છો, નવી લોન માટે ફોર્મ ભરી શકાતું નથી": "⚠️ आप चालू लोन में ज़मानतदार हैं, नए लोन का फ़ॉर्म नहीं भरा जा सकता", "⚠️ તારીખ": "⚠️ तारीख", "⚠️ તારીખ ખોટી છે": "⚠️ तारीख गलत है", "⚠️ તારીખ પસંદ કરો": "⚠️ तारीख चुनें", "⚠️ દરેક ભરેલી લાઇનમાં કેટેગરી અને યોગ્ય રકમ આપો": "⚠️ हर भरी पंक्ति में श्रेणी और सही राशि दें", "⚠️ નવા જામીન જૂના જામીન ☑ કરવાથી ઓટો ઉમેરાય છે": "⚠️ पुराने ज़मानतदार को ☑ करने से नए अपने आप जुड़ते हैं", "⚠️ નવી એન્ટ્રીમાં આ શૉર્ટકટ વાપરો": "⚠️ नई एंट्री में यह शॉर्टकट उपयोग करें", "⚠️ નામ જરૂરી": "⚠️ नाम ज़रूरी", "⚠️ પસંદ કરેલા હપ્તાઓના બાકી દંડથી વધુ રકમ ભરી શકાતી નથી": "⚠️ चुनी गई क़िस्तों के बकाया जुर्माने से ज़्यादा राशि नहीं भरी जा सकती", "⚠️ પસંદ કરેલા હપ્તાના બાકી દંડથી વધુ રકમ ભરી શકાતી નથી": "⚠️ चुनी गई क़िस्त के बकाया जुर्माने से ज़्यादा राशि नहीं भरी जा सकती", "⚠️ પહેલાં Cloud સેટ કરી સેવ કરો": "⚠️ पहले Cloud सेट करके Save करें", "⚠️ પહેલા GitHub Token નાખો": "⚠️ पहले GitHub Token डालें", "⚠️ પહેલા સભ્ય ઉમેરો": "⚠️ पहले सदस्य जोड़ें", "⚠️ પહેલેથી છે": "⚠️ पहले से है", "⚠️ પાસવર્ડ ઓછામાં ઓછા 4 અક્ષર": "⚠️ पासवर्ड कम से कम 4 अक्षर", "⚠️ પૂરું નામ લખવું જરૂરી છે": "⚠️ पूरा नाम लिखना ज़रूरी है", "⚠️ પ્રિન્ટ શરૂ થઈ શકી નથી": "⚠️ प्रिंट शुरू नहीं हो सका", "⚠️ ફક્ત એડમિન": "⚠️ केवल एडमिन", "⚠️ ફાઇલ 2 MB થી નાની રાખો": "⚠️ फ़ाइल 2 MB से छोटी रखें", "⚠️ બંને પસંદ કરો": "⚠️ दोनों चुनें", "⚠️ માન્ય ચુકવણી તારીખ પસંદ કરો": "⚠️ मान्य भुगतान तारीख चुनें", "⚠️ મોડ્યુલ મળ્યું નથી": "⚠️ विभाग नहीं मिला", "⚠️ મોડ્યુલનું નામ જરૂરી": "⚠️ विभाग का नाम ज़रूरी", "⚠️ મોબાઇલ નંબર જરૂરી": "⚠️ मोबाइल नंबर ज़रूरी", "⚠️ મોબાઇલ નંબર નથી": "⚠️ मोबाइल नंबर नहीं", "⚠️ યોગ્ય મોબાઇલ નંબર નાખો": "⚠️ सही मोबाइल नंबर डालें", "⚠️ યોગ્ય મોબાઇલ નંબર નાખો (10 અંક, 6-9 થી શરૂ)": "⚠️ सही मोबाइल नंबर डालें (10 अंक, 6-9 से शुरू)", "⚠️ યોગ્ય રકમ નાખો": "⚠️ सही राशि डालें", "⚠️ રકમ ચૂકવેલી રકમ કરતાં ઓછી છે": "⚠️ राशि भुगतान की गई राशि से कम है", "⚠️ રકમ જરૂરી": "⚠️ राशि ज़रूरी", "⚠️ રિપોર્ટ નથી": "⚠️ रिपोर्ट नहीं", "⚠️ રિપોર્ટ બની શક્યો નહીં": "⚠️ रिपोर्ट नहीं बन सकी", "⚠️ રેકોર્ડ પસંદ કરો": "⚠️ रिकॉर्ड चुनें", "⚠️ લોન દંડ માટે અલગ નવી એન્ટ્રી ઉમેરો": "⚠️ लोन जुर्माने के लिए अलग नई एंट्री जोड़ें", "⚠️ લોન પસંદ કરો": "⚠️ लोन चुनें", "⚠️ લોન રકમ જરૂરી": "⚠️ लोन राशि ज़रूरी", "⚠️ લોન લેનાર જામીનદાર ન બની શકે": "⚠️ लोन लेने वाला ज़मानतदार नहीं बन सकता", "⚠️ લોન સ્લેબ પસંદ કરો": "⚠️ लोन स्लैब चुनें", "⚠️ લોનની તારીખ પસંદ કરો": "⚠️ लोन की तारीख चुनें", "⚠️ વધારાના લોન વ્યવહાર માટે નવી એન્ટ્રી બનાવો": "⚠️ अतिरिक्त लोन लेन-देन के लिए नई एंट्री बनाएँ", "⚠️ વસૂલાતની (આવક) કેટેગરી પસંદ કરો": "⚠️ वसूली (आय) श्रेणी चुनें", "⚠️ વ્યુઅર માટે નામ જરૂરી": "⚠️ दर्शक के लिए नाम ज़रूरी", "⚠️ વ્યુઅર માટે મોબાઇલ નંબર જરૂરી": "⚠️ दर्शक के लिए मोबाइल नंबर ज़रूरी", "⚠️ શરત ખાલી": "⚠️ शर्त खाली", "⚠️ શરત લખો": "⚠️ शर्त लिखें", "⚠️ શરતો વાંચીને ✓ કરો": "⚠️ शर्तें पढ़कर ✓ करें", "⚠️ શીર્ષક જરૂરી": "⚠️ शीर्षक ज़रूरी", "⚠️ સંદેશ લખો": "⚠️ संदेश लिखें", "⚠️ સભ્ય જરૂરી": "⚠️ सदस्य ज़रूरी", "⚠️ સભ્ય જોડાયેલો નથી": "⚠️ सदस्य जुड़ा नहीं है", "⚠️ સભ્ય પસંદ કરો": "⚠️ सदस्य चुनें", "⚠️ સભ્ય મળ્યો નથી": "⚠️ सदस्य नहीं मिला", "⚠️ સભ્યનો મોબાઇલ નંબર ખોટો છે": "⚠️ सदस्य का मोबाइल नंबर गलत है", "⚠️ સર્વર URL નાખો": "⚠️ सर्वर URL डालें", "⚠️ સેટિંગ પૂરું કરો": "⚠️ सेटिंग पूरी करें", "⚠️ હપ્તાની સંખ્યા અને રકમ તપાસો": "⚠️ क़िस्तों की संख्या और राशि जाँचें", "✅ Data Repo બની ગયો (Private)": "✅ Data Repo बन गया (Private)", "✅ QR શેર થયું": "✅ QR साझा हुआ", "✅ અપડેટ થયું": "✅ अपडेट हुआ", "✅ આ લોન પૂર્ણ ચૂકવાઈ ગઈ છે": "✅ यह लोन पूरा चुका दिया गया है", "✅ કેટેગરી અપડેટ થઈ": "✅ श्रेणी अपडेट हुई", "✅ કેટેગરી ઉમેરાઈ": "✅ श्रेणी जोड़ी गई", "✅ દેખાવ સેવ થયો": "✅ दिखावट सहेजी", "✅ પહેલેથી બંધ છે": "✅ पहले से बंद है", "✅ પ્રોફાઇલ અપડેટ થઈ": "✅ प्रोफ़ाइल अपडेट हुई", "✅ ફોર્મ સેવ થયું": "✅ फ़ॉर्म सहेजा गया", "✅ બની ગયું": "✅ बन गया", "✅ બની ગયું!": "✅ बन गया!", "✅ મોકલાયું": "✅ भेजा गया", "✅ મોડ્યુલ અપડેટ થયું": "✅ विभाग अपडेट हुआ", "✅ રંગ સેવ થયો": "✅ रंग सहेजा", "✅ રિસ્ટોર થયું": "✅ रिस्टोर हुआ", "✅ રેકોર્ડ ઉમેરાયો": "✅ रिकॉर्ड जोड़ा", "✅ શરત અપડેટ": "✅ शर्त अपडेट", "✅ શરત ઉમેરી": "✅ शर्त जोड़ी", "✅ શેર થયું": "✅ साझा हुआ", "✅ સભ્ય ઉમેરાયો": "✅ सदस्य जोड़ा", "✅ સેવ થયું": "✅ सहेजा गया", "✅ સ્લેબ અપડેટ": "✅ स्लैब अपडेट", "✅ સ્લેબ ઉમેર્યો": "✅ स्लैब जोड़ा", "❌ Token ખોટો/અધિકાર નથી (401)": "❌ Token गलत/अधिकार नहीं (401)", "❌ એન્ટ્રી સચવાઈ નથી — ફોનની મેમરી ભરાઈ છે": "❌ एंट्री सहेजी नहीं गई — फ़ोन की मेमोरी भरी है", "❌ નામંજૂર થયું": "❌ अस्वीकार हुआ", "❌ ફાઇલ ખોટી છે": "❌ फ़ाइल गलत है", "❌ ફેરફાર સચવાયો નથી — મેમરી ભરાઈ છે": "❌ बदलाव सहेजा नहीं गया — मेमोरी भरी है", "⬇️ sync-config.json ડાઉનલોડ થયું": "⬇️ sync-config.json डाउनलोड हुआ", "🌐 Cloud જોડાયું — ડેટા આવે છે…": "🌐 Cloud जुड़ा — डेटा आ रहा है…", "🌐 ક્લાઉડથી એકાઉન્ટ મેળવીએ છીએ…": "🌐 क्लाउड से अकाउंट ला रहे हैं…", "👋 સાઇન આઉટ થયું": "👋 साइन आउट हुआ", "💾 QR ઇમેજ સેવ થઈ — હવે WhatsApp પર મોકલો": "💾 QR इमेज सहेजी — अब WhatsApp पर भेजें", "💾 ડ્રાફ્ટ સેવ થયો": "💾 ड्राफ़्ट सहेजा", "💾 બેકઅપ ફાઇલ ડાઉનલોડ થઈ": "💾 बैकअप फ़ाइल डाउनलोड हुई", "📁 બંધ કર્યું": "📁 बंद किया", "📄 PDF બને છે…": "📄 PDF बन रहा है…", "📅 તારીખ અપડેટ થઈ": "📅 तारीख अपडेट हुई", "📋 કોપી થયું": "📋 कॉपी हुआ", "📋 કોપી થયું — WhatsApp/SMS માં પેસ્ટ કરો": "📋 कॉपी हुआ — WhatsApp/SMS में पेस्ट करें", "📥 Excel ડાઉનલોડ થયું": "📥 Excel डाउनलोड हुआ", "📥 ડાઉનલોડ થયું": "📥 डाउनलोड हुआ", "📩 SMS એપ ખૂલી રહી છે…": "📩 SMS ऐप खुल रहा है…", "📭 કંઈ નથી": "📭 कुछ नहीं", "📭 પહેલેથી ખાલી છે": "📭 पहले से खाली है", "🔄 ડિફોલ્ટ શરતો પર રીસેટ": "🔄 डिफ़ॉल्ट शर्तों पर रीसेट", "🔄 ડિફોલ્ટ સ્લેબ પર રીસેટ": "🔄 डिफ़ॉल्ट स्लैब पर रीसेट", "🔄 રીસેટ થયું": "🔄 रीसेट हुआ", "🔑 પાસવર્ડ રીસેટ થયો": "🔑 पासवर्ड रीसेट हुआ", "🔑 પાસવર્ડ રીસેટ થયો!": "🔑 पासवर्ड रीसेट हुआ!", "🔒 PDF સેવ થયું": "🔒 PDF सहेज लिया", "🔒 એન્ટ્રી ફક્ત એડમિન ઉમેરી શકે": "🔒 एंट्री केवल एडमिन जोड़ सकता है", "🔒 ફક્ત એડમિન": "🔒 केवल एडमिन", "🗑️ ડિલીટ થયું": "🗑️ डिलीट हुआ", "🗑️ દૂર કર્યું": "🗑️ हटाया", "🗑️ દૂર કર્યો": "🗑️ हटाया", "🗑️ બધો ડેટા ખાલી કર્યો": "🗑️ सारा डेटा खाली किया", "🗑️ શરત ડિલીટ": "🗑️ शर्त डिलीट", "🗑️ સિંક લોગ ખાલી કર્યો": "🗑️ सिंक लॉग खाली किया", "🗑️ સ્લેબ ડિલીટ": "🗑️ स्लैब डिलीट", "🧪 ડાયગ્નોસ્ટિક રિપોર્ટ સેવ થયો": "🧪 डायग्नोस्टिक रिपोर्ट सहेजी", "🧹 એરર લોગ ખાલી કર્યો": "🧹 एरर लॉग खाली किया", "🧹 ખાલી કર્યું": "🧹 खाली किया", "નામ, લોગો, સહી": "नाम, लोगो, हस्ताक्षर", "નામ, મોબાઇલ, સરનામું": "नाम, मोबाइल, पता", "દેખાવ અને ભાષા": "रूप और भाषा", "ફોન્ટ, ભાષા, થીમ": "फ़ॉन्ट, भाषा, थीम", "સભ્ય સૂચિ": "सदस्य सूची", "સભ્ય ઉમેરો, સુધારો": "सदस्य जोड़ें, संपादित करें", "આવક-ખર્ચના પ્રકાર": "आय-खर्च के प्रकार", "મોડ્યુલ": "मॉड्यूल", "લોન શરતો અને હપ્તા": "लोन शर्तें और किस्तें", "સ્લેબ, શરત": "स्लैब, शर्तें", "લોકો અને અધિકાર": "लोग और अनुमतियाँ", "વપરાશકર્તા અને લોગિન": "उपयोगकर्ता और लॉगिन", "લોગિન બનાવો": "लॉगिन बनाएँ", "ભૂમિકા પરવાનગી": "भूमिका अनुमतियाँ", "કોણ શું કરે": "कौन क्या कर सकता है", "ઓડિટ લોગ": "ऑडिट लॉग", "કોણે શું બદલ્યું": "किसने क्या बदला", "પ્રિન્ટ અને રિપોર્ટ": "प्रिंट और रिपोर्ट", "કઈ કોલમ દેખાય": "कौन से कॉलम दिखें", "સહી, પાના નંબર": "हस्ताक्षर, पृष्ठ संख्या", "સિસ્ટમ": "सिस्टम", "બેકઅપ અને પુનઃસ્થાપન": "बैकअप और पुनर्स्थापन", "ફાઇલ, Excel": "फ़ाइल, Excel", "વર્ઝન": "वर्ज़न", "ભાષા પસંદ કરો": "भाषा चुनें", "સેટિંગ વિભાગો": "सेटिंग अनुभाग", "સેટિંગનું કામકાજ": "सेटिंग कार्यक्षेत्र", "શોધો — સભ્ય, લોન, પ્રિન્ટ…": "खोजें — सदस्य, लोन, प्रिंट…", "રંગ, અક્ષર, ભાષા અને હલનચલન": "रंग, अक्षर, भाषा और मोशन", "Close settings": "सेटिंग बंद करें", "સભ્ય ફી મહિનાની વહેંચણી": "सदस्य फीस महीना विभाजन", "માસિક સભ્ય ફી સ્થિતિ": "मासिक सदस्य फीस स्थिति", "મારી માસિક સભ્ય ફી સ્થિતિ": "मेरी मासिक सदस्य फीस स्थिति", "બાકી સભ્ય ફી યાદી": "बकाया सदस्य फीस सूची", "માસિક ફી સેટિંગ": "मासिक फीस सेटिंग", "માસિક ફી / શરૂઆત બદલો": "मासिक फीस / शुरुआत बदलें", "ઓટોમેટિક વહેંચણી પર પાછા જાઓ": "ऑटो विभाजन पर वापस जाएं", "બધા સભ્યો બતાવો": "सभी सदस्य दिखाएं", "ફક્ત બાકી સભ્યો બતાવો": "केवल बकाया सदस्य दिखाएं", "માસિક ફી": "मासिक फीस", "બાકી મહિના": "बकाया महीने", "કુલ બાકી": "कुल बकाया", "કુલ બાકી રકમ": "कुल बकाया राशि", "ક્યારથી લાગુ": "कब से लागू", "દર સેવ કરો": "दर सेव करें", "માસિક સભ્ય ફી દર અને ઇતિહાસ": "मासिक सदस्य फीस दर और इतिहास", "લાગુ મહિનો (YYYY-MM):": "लागू महीना (YYYY-MM):", "રકમ (₹):": "राशि (₹):", "કોઈ સભ્યની ફી બાકી નથી 🎉": "किसी सदस्य की फीस बकाया नहीं है 🎉", "બધી ફી જમા ✓": "सभी फीस जमा ✓", "🎉 હાલ કોઈ સભ્ય ફી બાકી નથી.": "🎉 अभी कोई सदस्य फीस बकाया नहीं है.", "ઓટોમેટિક": "ऑटोमेटिक", "મેન્યુઅલ": "मैनुअल", "એડવાન્સ": "एडवांस", "આગળનો": "आगामी", "લાગુ નહીં": "लागू नहीं", "⚠️ યોગ્ય મહિનો અને રકમ લખો": "⚠️ सही महीना और राशि लिखें", "✅ માસિક સભ્ય ફી દર સચવાયો": "✅ मासिक सदस्य फीस दर सेव हुई", "✅ સભ્ય ફી સેટિંગ સચવાયું": "✅ सदस्य फीस सेटिंग सेव हुई"}};
  /* Global Reset confirmation and settings copy. */
  Object.assign(DICT.en, {
    "બધા devices અને Supabase cloudમાંથી દરેક sync nameનું ledger તથા Party applications/logins કાયમ માટે કાઢશે. Admin login, સંસ્થાની ઓળખ અને settings જળવાશે. જૂના/offline devices આગળ sync થાય ત્યારે પણ reset લાગુ પડશે.": "Permanently clears the ledger and Party applications/logins from every device and every Supabase sync name. Admin login, organization identity and settings remain. Offline devices will receive the reset when they reconnect.",
    "Global Reset — બધો ડેટા કાઢો": "Global Reset — Clear All Data",
    "આ કાયમી resetની ખાતરી માટે RESET લખો:": "Type RESET to confirm this permanent reset:",
    "⚠️ Global Reset માટે Supabase Cloud Sync પસંદ કરો.": "⚠️ Choose Supabase Cloud Sync for Global Reset.",
    "❌ Global Reset module તૈયાર નથી. પેજ refresh કરો.": "❌ The Global Reset module is not ready. Refresh the page."
  });
  Object.assign(DICT.hi, {
    "બધા devices અને Supabase cloudમાંથી દરેક sync nameનું ledger તથા Party applications/logins કાયમ માટે કાઢશે. Admin login, સંસ્થાની ઓળખ અને settings જળવાશે. જૂના/offline devices આગળ sync થાય ત્યારે પણ reset લાગુ પડશે.": "हर डिवाइस और Supabase sync name से लेज़र और पार्टी आवेदन/लॉगिन स्थायी रूप से हटेंगे। एडमिन लॉगिन, संस्था की पहचान और सेटिंग सुरक्षित रहेंगी। ऑफ़लाइन डिवाइस दोबारा जुड़ने पर रीसेट प्राप्त करेंगे।",
    "Global Reset — બધો ડેટા કાઢો": "Global Reset — सभी डेटा हटाएँ",
    "આ કાયમી resetની ખાતરી માટે RESET લખો:": "इस स्थायी रीसेट की पुष्टि के लिए RESET लिखें:",
    "⚠️ Global Reset માટે Supabase Cloud Sync પસંદ કરો.": "⚠️ Global Reset के लिए Supabase Cloud Sync चुनें।",
    "❌ Global Reset module તૈયાર નથી. પેજ refresh કરો.": "❌ Global Reset मॉड्यूल तैयार नहीं है। पेज रीफ़्रेश करें।"
  });
  /* Loan deletion and standalone guarantor-change copy. */
  Object.assign(DICT.en, {
    'રદ થયેલ જામીનદાર ફેરફાર બતાવો': 'Show withdrawn guarantor changes',
    'રદ થયેલ જામીનદાર ફેરફાર જોવા માટે ઉપરનું ટિક કરો.': 'Tick above to show withdrawn guarantor changes.',
    'મંજૂર જામીન ફેરફાર “જામીનદાર લેજરમાં લાગુ કરો” થી લાગુ થશે — ત્યાં સુધી જૂના જામીનદાર જ જવાબદાર છે.': 'Approved guarantor changes take effect through “Apply guarantors to the ledger” — until then the old guarantors remain responsible.',
    'જામીનદાર લાગુ થયા નહીં — ફરી પ્રયત્ન કરો': 'Guarantors were not applied — try again',
    'આ અરજી પર આ ફેરફાર શક્ય નથી — યાદી તાજી કરીને ફરી જુઓ.': 'This change is not allowed for this application — refresh the list and try again.',
    'ઘણા પ્રયાસ થયા છે. 15 મિનિટ પછી પ્રયાસ કરો.': 'Too many attempts. Try again after 15 minutes.',
    'આ અરજીની લોન ડિલીટ થઈ ગઈ છે': 'This application’s loan has been deleted',
    'આ લોન ઉપલબ્ધ નથી': 'This loan is unavailable'
  });
  Object.assign(DICT.hi, {
    'રદ થયેલ જામીનદાર ફેરફાર બતાવો': 'वापस लिया गया जमानतदार परिवर्तन दिखाएँ',
    'રદ થયેલ જામીનદાર ફેરફાર જોવા માટે ઉપરનું ટિક કરો.': 'वापस लिया गया जमानतदार परिवर्तन देखने के लिए ऊपर टिक करें।',
    'મંજૂર જામીન ફેરફાર “જામીનદાર લેજરમાં લાગુ કરો” થી લાગુ થશે — ત્યાં સુધી જૂના જામીનદાર જ જવાબદાર છે.': 'स्वीकृत जमानतदार परिवर्तन “जमानतदार खाते में लागू करें” से लागू होगा — तब तक पुराने जमानतदार ही जिम्मेदार हैं।',
    'જામીનદાર લાગુ થયા નહીં — ફરી પ્રયત્ન કરો': 'जमानतदार लागू नहीं हुए — फिर प्रयास करें',
    'આ અરજી પર આ ફેરફાર શક્ય નથી — યાદી તાજી કરીને ફરી જુઓ.': 'इस आवेदन पर यह बदलाव संभव नहीं है — सूची ताज़ा करके फिर देखें।',
    'ઘણા પ્રયાસ થયા છે. 15 મિનિટ પછી પ્રયાસ કરો.': 'बहुत प्रयास हो गए। 15 मिनट बाद प्रयास करें।',
    'આ અરજીની લોન ડિલીટ થઈ ગઈ છે': 'इस आवेदन का ऋण हटा दिया गया है',
    'આ લોન ઉપલબ્ધ નથી': 'यह ऋण उपलब्ध नहीं है'
  });
  /* Additional interface copy used by sign-in, loan forms, settings and import tools. */
  Object.assign(DICT.en, {
    "હું જણાવેલ જામીનદાર":"I, the named guarantor", "બાહેધરી આપું છું":"give my guarantee", "મારી":"my", "હું કોઈ વાંધો કે તકરાર લઈશ નહીં":"I will have no objection or dispute", "મેં અન્સાર યુવા મંડળની લોનની શરતો વાંચીને સમજીને લોન લેનારની જામીનગીરી સ્વીકારી છે":"I have read and understood Ansar Yuva Mandal's loan terms and accept the guarantee for the borrower", "મારા ઉપર":"against me", "મને":"acceptable to me", "અમો જણાવેલ તમામ જામીનદારો":"all the named guarantors", "બાહેધરી આપીએ છીએ":"give our guarantee", "અમો તમામ જામીનદારોની":"all guarantors'", "અમો તમામ જામીનદારો કોઈ વાંધો કે તકરાર લઈશું નહીં":"we, the guarantors, will have no objection or dispute", "અમો તમામ જામીનદારોએ અન્સાર યુવા મંડળની લોનની શરતો વાંચીને સમજીને લોન લેનારના જામીન થઈએ છીએ":"all guarantors have read and understood Ansar Yuva Mandal's loan terms and stand as guarantors for the borrower", "અમો તમામ જામીનદારો ઉપર":"against all guarantors", "અમો તમામ જામીનદારોને":"acceptable to all guarantors", "એક સભ્યને જામીનદાર તરીકે લઈ અને પ્રમુખ સાહેબની હાજરીમાં ખાત્રી આપું છું કે મેં રૂપિયા":"with one Ansar Yuva Mandal member as guarantor and in the President's presence, confirm that I have borrowed ₹", "સભ્યને જામીનદાર તરીકે લઈ અને પ્રમુખ સાહેબની હાજરીમાં ખાત્રી આપું છું કે મેં રૂપિયા":"member(s) as guarantor(s) and in the President's presence, confirm that I have borrowed ₹", "પાસવર્ડ લખો અને “લોગિન બનાવો” દબાવો":"enter a password and select Create Login", "સભ્યનું લોગિન બનાવો":"Create member login", "લોન અરજી મોકલો":"Submit Loan Application", "અરજી મોકલાઈ":"Application submitted", "સેવ થયું":"Saved", "લોન મંજૂર":"Loan approved", "લોન નામંજૂર":"Loan rejected",
    "એડમિન લોગિન":"Admin Login", "પાર્ટી લોગિન":"Party Login", "યુઝરનેમ / મોબાઇલ":"Username / Mobile", "પાસવર્ડ":"Password", "લોગિન કરો":"Log In", "નવો એડમિન બનાવો":"Create New Admin", "મોબાઇલ ચકાસો":"Verify Mobile", "પાસવર્ડ ભૂલી ગયા?":"Forgot password?", "પૂરું નામ":"Full Name", "પિતાનું નામ (વૈકલ્પિક)":"Father's Name (Optional)", "સરનામું (વૈકલ્પિક)":"Address (Optional)", "વ્યવસાય (વૈકલ્પિક)":"Occupation (Optional)", "મોબાઇલ / યુઝરનેમ":"Mobile / Username", "પાસવર્ડ ફરી લખો":"Re-enter Password", "સુરક્ષા પ્રશ્ન":"Security Question", "-- પસંદ કરો --":"-- Select --", "તમારી માતાનું પિયરનું નામ શું છે?":"What is your mother's maiden name?", "તમે કયા શહેરમાં જન્મ્યા છો?":"Which city were you born in?", "તમારો પ્રિય રંગ કયો છે?":"What is your favourite colour?", "તમારા પહેલા પાળેલા પ્રાણીનું નામ શું હતું?":"What was the name of your first pet?", "સુરક્ષા જવાબ":"Security Answer", "ખાતું બનાવો":"Create Account", "લોગિન પર પાછા":"Back to Login", "એડમિને ઉમેરેલો મોબાઇલ નંબર નાખો.":"Enter the mobile number added by the admin.", "મોબાઇલ ચકાસાયો! હવે તમારો પાસવર્ડ બનાવો.":"Mobile verified! Now create your password.", "પિતાનું નામ *":"Father's Name *", "સરનામું *":"Address *", "પાસવર્ડ પાછો મેળવવા તમારું યુઝરનેમ / મોબાઇલ નાખો.":"Enter your username / mobile to recover your password.", "ખાતું શોધો":"Find Account", "તમારો જવાબ":"Your Answer", "નવો પાસવર્ડ":"New Password", "પાસવર્ડ રીસેટ કરો":"Reset Password", "પાસવર્ડ રીસેટ થઈ ગયો! હવે લોગિન કરો.":"Password reset! Log in now.", "સુરક્ષિત સ્થાનિક હિસાબ · Ansar Yuva Mandal - Modasa":"Secure local ledger · Ansar Yuva Mandal - Modasa",
    "ઓફલાઇન":"Offline", "વધુ":"More", "બધું":"All", "રોકડ":"Cash", "બેંક":"Bank", "આવક":"Income", "ખર્ચ":"Expense", "કુલ બાકી":"Total Outstanding", "મારી આવક":"My Income", "મારો ખર્ચ":"My Expenses", "સભ્ય મુજબ":"By Member", "બધી કેટેગરી":"All Categories", "Tip: Party પર click કરો → Category-wise entries expand થશે · Esc દબાવો → બધા બંધ":"Tip: Click a party to expand category entries · Press Esc to close all", "ફિલ્ટરમાં તારીખ, પ્રકાર અને પાર્ટી પસંદ કરી":"Choose a date, type and party in the filters",
    "ખાસ નોંધ: આ લોન દરમિયાન બંને પક્ષ તરફથી કોઈ પણ પ્રકારનું વ્યાજનું લેવળ-દેવળ થતું નથી.":"Important: No interest is charged or paid by either party during this loan.", "નોંધ: શરૂઆતથી જોડાયેલ સભ્યએ જણાવ્યા પ્રમાણે જામીન આપવાના રહેશે. નવા સભ્યોએ કારોબારી મેમ્બર્સના જણાવ્યા અનુસાર જામીન આપવાના રહેશે તથા ૫૦,૦૦૦/- ની લોન માટે લોન લેનારની અને એક જામીનદારની સભ્ય ફી મળી કુલ રૂ. ૫૨,૦૦૦/- થવી જોઈએ.":"Note: Existing members must provide the guarantors they were asked to provide. New members must provide guarantors as directed by the committee. For a ₹50,000 loan, the borrower's and one guarantor's membership fees must total ₹52,000.", "હું":"I,", "અન્સાર યુવા મંડળના બે સભ્યોને જામીનદાર તરીકે લઈ અને પ્રમુખ સાહેબની હાજરીમાં ખાત્રી આપું છું કે મેં રૂપિયા":", with two Ansar Yuva Mandal members as guarantors and in the presence of the President, confirm that I have borrowed ₹", "ની લોન":" as a loan", "હપ્તા સુધી ભરપાઈ કરવાની શરતે લીધેલ છે અને આ લોનનું માસિક હપ્તો":", repayable in instalments. The monthly instalment is ₹", "છે અને છેલ્લો હપ્તો":" and the final instalment is ₹", "છે. આ લોનની રકમ મેં અન્સાર યુવા મંડળના લોનના શરતોને વાંચીને સમજીને લીધેલ છે અને મેં લીધેલ લોન સમયસર ભરપાઈ કરવાની ખાત્રી આપું છું. વધુમાં, મેં મંડળમાંથી લીધેલ લોન શરતો મુજબ ભરપાઈ નહીં કરી શકું તો મંડળના કારોબારી મેમ્બર નિયમો અનુસાર મારા ઉપર જે કાર્યવાહી કરશે તે મને કબુલ મંજુર રહેશે.":". I have read and understood the Mandal's loan terms and agree to repay on time. If I fail to repay as agreed, I accept any action taken under the committee's rules.", "જમીનદારની બાહેધરી":"Guarantor's Undertaking", "આથી":"We hereby", "અમો જણાવેલ બંને જામીનદાર":"the named guarantors", "અને":"and", "બાહેધરી આપીએ છીએ":"give our guarantee", "કે લોન લેનાર":"that the borrower", "એ અન્સાર યુવા મંડળમાંથી રૂપિયા":"has borrowed ₹", "હપ્તા સુધી ભરપાઈ કરવાની શરતે લીધેલ છે અને લોન લેનાર જો લોનની રકમ શરતો મુજબ સમયસર ભરપાઈ નહીં કરે તો":", repayable in instalments. If the borrower does not repay the loan on time under the agreed terms, then", "અમો બંને જામીનદારની":"the guarantors'", "અન્સાર યુવા મંડળમાં જમા સભ્ય ફી માંથી લોન લેનારની લોનની રકમ ભરપાઈ કરવામાં આવશે તો":"membership fees deposited with Ansar Yuva Mandal may be used to repay the borrower's loan. In that case,", "અમો બંને જામીનદારો કોઈ વાંધો કે તકરાર લઈશું નહીં":"we, the guarantors, will have no objection or dispute", "અમો બંને જામીનદારોએ અન્સાર યુવા મંડળના લોનના શરતોને વાંચીને સમજીને લોન લેનારના જામીન થઈએ છીએ":"we have read and understood the Mandal's loan terms and stand as guarantors for the borrower", "અને મંડળના કારોબારી મેમ્બર નિયમો અનુસાર":"and, under the committee's rules,", "અમો બંને જામીનદાર ઉપર":"any action against the guarantors", "જે કાર્યવાહી કરશે તે":"that the committee takes will be", "અમો બંને જામીનદારને":"acceptable to us", "કબુલ મંજુર રહેશે.":"and agreed.", "જામીનદાર નં. ૧ ની સહી":"Guarantor 1 Signature", "જામીનદાર નં. ૨ ની સહી":"Guarantor 2 Signature", "પ્રમુખ સાહેબની સહી":"President's Signature", "ઉ.પ્રમુખ સાહેબની સહી":"Vice President's Signature", "સેક્રેટરી સાહેબની સહી":"Secretary's Signature", "કોઈ ફોર્મ નથી.":"There are no forms.", "અન્સાર યુવા મંડળમાંથી તા.":"I borrowed a loan from Ansar Yuva Mandal on", "ના રોજ રૂ.":"for ₹", "ની લોન લીધેલ છે અને અત્યાર સુધીમાં મારા":". I have taken this loan and have paid", "હપ્તા ભરેલ છે. મારે જામીન બદલવાના હોવાથી હું નીચે મુજબના નવા જામીનદાર રજુ કરુ છું અને મારા નવા જામીનદારની સહી કરાવી તેમના ડોક્યુમેન્ટ આ ફોર્મ સાથે રજુ કરુ છું. જેથી મારા જામીનદારમાં ફેરફાર કરી આપશો અને હવે મારા જામીનદારો નીચે મુજબના રહેશે.":"instalments so far. I am requesting a guarantor change and submit the new guarantors' details, signatures and documents with this form. Please update my guarantors as listed below.", "જે જામીન બદલવાના હોય તેમના પર ☑ \"આ જામીન બદલવાના\" ચેકબોક્સ પર ક્લિક કરો. પછી તે નંબર માટે નવા જામીનદારની વિગત ઓટો દેખાશે.":"Select the checkbox labelled ‘Change this guarantor’ for each guarantor you want to replace. The new guarantor fields will appear for that number.", "નોંધ: ઉપરોક્ત તમામ શરતો નવા જામીનદારે વાંચી, સમજી અને સ્વીકારી છે. લોન લેનાર અને નવા જામીનદારે સહી કરીને આ ફોર્મ મંજૂર કરવું.":"Note: The new guarantor has read, understood and accepted these terms. The borrower and new guarantor must sign this form.", "હજી કોઈ સંદેશ નથી.":"No messages yet.", "એન્ટ્રીની વિગત":"Entry Details", "સભ્યો, હિસાબ અને લોન":"Members, Ledger & Loans", "સભ્યો":"Members", "હિસાબનાં ખાતાં":"Ledger Accounts", "સુરક્ષા અને ખાતું":"Security & Account", "મારું ખાતું":"My Account", "લોગિન અને અધિકાર":"Login & Permissions", "દેખાવ, પ્રિન્ટ અને રિપોર્ટ":"Appearance, Print & Reports", "રિપોર્ટની કોલમ":"Report Columns", "ડેટા, બેકઅપ અને સિસ્ટમ":"Data, Backup & System", "સેવ કરો (તમારી વેબસાઇટની":"Save the complete link to your website's", "ની પૂરી લિંક). પછી બધું જાતે થશે.":"URL here. The app will then update automatically.", "એપ શરૂ થાય ત્યારે અને પછી દર 30 મિનિટે `version.json` તપાસે છે. ત્યાં નવો":"The app checks version.json when it starts and every 30 minutes. When a newer version is available, it will be shown here.", "ગુજરાતી":"Gujarati", "લીલો":"Green", "વાદળી":"Blue", "કથ્થઈ":"Brown", "ફોન":"Phone", "પાસવર્ડ ફરી લખો":"Re-enter Password",
    "હિસાબનાં ખાતાં — એક જ યાદી":"Ledger Accounts — One List", "આવક-ખર્ચના પ્રકાર અને હિસાબના વિભાગ હવે એક જ":"Income and expense types and ledger sections are now managed in one", "મોડેલમાં છે. જૂના ID એમ જ રહ્યા છે, એટલે એન્ટ્રી, લોન, રિપોર્ટ, બેકઅપ અને ક્લાઉડ સિંક ચાલુ રહે છે. નવું ખાતું હવે 5 પગલાંના વિઝાર્ડમાં બને છે — એક જ નામ (Category), પછી Type, પછી વિભાગનો વિકલ્પ.":"workspace. Existing IDs remain unchanged, so entries, loans, reports, backups and cloud sync continue to work. Create an account with the five-step wizard: enter one name (category), choose a type, then choose a section.", "બધા":"All", "જાવક":"Expense", "વિભાગ":"Section", "➕ નવું ખાતું":"➕ New Account", "નવું ખાતું બનાવો — 5 પગલાં (Category/નામ → Type → વિભાગ → વિગત → સારાંશ)":"Create an Account — 5 Steps (Category/Name → Type → Section → Details → Summary)", "Category/નામ":"Category/Name", "વિગત":"Details", "સારાંશ":"Summary", "પગલું 1 / 5":"Step 1 / 5", "1️⃣ Category / ખાતાનું નામ લખો":"1️⃣ Enter Category / Account Name", "એક જ નામ — આગળ કોઈ પગલામાં નામ ફરીથી પૂછાશે નહીં.":"Use one name; it will not be requested again.", "Category એટલે જ ખાતાનું નામ":"The category is the account name.", "નામ લખો — સિંગલ હોય તો પ્રકારનું નામ, આવક+જાવક વાળું હોય તો વિભાગનું નામ બનશે.":"Enter a name. For a single account it becomes the type name; for an income-and-expense account it becomes the section name.", "સિંગલ → એ નામે":"Single → this name becomes", "1 પ્રકાર":"1 type", ". આવક+જાવક વાળું → એ નામે":". Income + expense → this name becomes", "1 વિભાગ":"1 section", "અને એની નીચે 2 પ્રકાર આપોઆપ “નામ આપેલ” / “નામ વસૂલાત” (બદલી શકાશે).":"Two types are created beneath it automatically (given/collected); you can rename them.", "2️⃣ Type પસંદ કરો":"2️⃣ Choose a Type", "આવક કે જાવક — સિંગલ ખાતામાં આ સીધું લાગુ થશે.":"Income or expense. This applies directly to a single account.", "આવક (Income)":"Income", "જાવક (Expense)":"Expense", "📈 આવક (Income)":"📈 Income", "પૈસા આવે છે — દા.ત. વસૂલાત, ફી, દાન.":"Money received, such as collections, fees or donations.", "સિંગલ: 1 આવક પ્રકાર":"Single: 1 income type", "📉 જાવક (Expense)":"📉 Expense", "પૈસા જાય છે — દા.ત. આપેલ, ખર્ચ, ચુકવણી.":"Money paid out, such as disbursements, expenses or payments.", "સિંગલ: 1 જાવક પ્રકાર":"Single: 1 expense type", "આવક+જાવક વાળું પસંદ કરશો તો":"If you choose income + expense,", "બંને દિશાના પ્રકાર બને છે; અહીં પસંદ કરેલ Type":"types are created for both directions. The selected type", "મુખ્ય દિશા (primarySide)":"Primary direction (primarySide)", "તરીકે સેવ થશે. ગણતરી પર કોઈ અસર નહીં.":"is saved as the primary direction. This does not change calculations.", "3️⃣ વિભાગ — સિંગલ કે આવક+જાવક વાળું?":"3️⃣ Section — Single or Income + Expense?", "અહીં નક્કી થાય છે કે એક રેકોર્ડ બનશે કે ત્રણ રેકોર્ડની જોડી.":"Choose whether to create one record or a linked set of three records.", "🏷️ સિંગલ બનાવવું છે":"🏷️ Create a Single Account", "પગલું 1 નું નામ એ જ પ્રકારનું નામ બનશે; પગલું 2 નો આવક/જાવક લાગુ થશે. વિભાગનો પ્રકાર કે બીજી કેટેગરી પૂછાશે નહીં.":"The name from step 1 becomes the type name, and the income/expense choice from step 2 applies. No section type or second category is needed.", "બનશે: 1 રેકોર્ડ":"Creates: 1 record", "📦 આવક+જાવક વાળું બનાવવું છે":"📦 Create an Income + Expense Section", "પગલું 1 નું નામ એ જ વિભાગનું નામ બનશે. એની નીચે આપવાની (જાવક) અને વસૂલાત (આવક) — એમ 2 પ્રકાર. એક જ ક્લિકમાં ત્રણેય બને છે.":"The name from step 1 becomes the section name. It creates two types beneath it (given/expense and collected/income), all in one action.", "બનશે: 3 રેકોર્ડ":"Creates: 3 records", "આ પસંદગી પછી જ પગલું 4 ના બીજા બધા ઓપ્શન દેખાશે — અને નામ ફરીથી પૂછાશે નહીં.":"The remaining options in step 4 appear after this choice. The name will not be requested again.", "4️⃣ વિગત ભરો":"4️⃣ Enter Details", "✏️ નામ બદલો":"✏️ Rename", "નોંધ (વૈકલ્પિક)":"Notes (optional)", "🏷️ આ એક જ નામે":"🏷️ Under this one name", "બનશે. બીજું કંઈ ભરવાનું નહીં.":"will be created. No other information is needed.", "આપવાની કેટેગરી (જાવક)":"Given Category (Expense)", "વસૂલાતની કેટેગરી (આવક)":"Collection Category (Income)", "ખાલી છોડશો તો પગલું 1 ના નામ પરથી આપોઆપ ભરાઈ જશે.":"Leave blank to fill it automatically from the name in step 1.", "વિભાગનો પ્રકાર":"Section Type", "પસંદ: સામાન્ય વિભાગ · નામ પરથી કંઈ ફિક્સ થતું નથી":"Selected: General Section · the name does not set the type", "નવા વિભાગના પ્રકારનું નામ લખો — ઉમેરતાં જ ડ્રોપડાઉનમાં દેખાશે અને પસંદ થઈ જશે.":"Enter a new section type. It will appear in the list and be selected when added.", "✅ ઉમેરો":"✅ Add", "રદ":"Cancel", "વિતરણ જેવી ગણતરી":"Calculate Like a Distribution", "બીજો પ્રકાર પસંદ કર્યો હોય તો પણ આ વિભાગને હપ્તા / બાકી / 3-ટેબ વાળું વિતરણ ગણો. “વિતરણ વિભાગ” પસંદ કરશો તો આપમેળે ચાલુ થશે.":"Treat this section as an instalment/balance/three-tab distribution even if another type is selected. Selecting Distribution Section turns this on automatically.", "આઇકન":"Icon", "📦 આ એક જ નામે":"📦 Under This One Name", "1 વિભાગ + 2 પ્રકાર = 3 રેકોર્ડ":"1 section + 2 types = 3 records", "બનશે. બંને પ્રકારનાં નામ અલગ હોવાં જોઈએ.":"will be created. The two type names must be different.", "5️⃣ સારાંશ — ચેક કરીને ઉમેરો":"5️⃣ Summary — Review and Add", "કંઈ ખોટું હોય તો “પાછળ” અથવા “✏️ સુધારો” થી બદલી શકાય છે.":"If anything is wrong, use Back or Edit to change it.", "🔄 બીજું નવું ખાતું બનાવો":"🔄 Create Another Account", "⬅️ પાછળ":"⬅️ Back", "આગળ ➡️":"Next ➡️", "✏️ સુધારો":"✏️ Edit", "સાફ કરો":"Clear", "નામ / પ્રકાર":"Name / Type", "વપરાશ":"Usage", "🔄 જૂના ડેટામાંથી સિંક":"🔄 Sync from Existing Data", "હિસાબના સરવાળા":"Ledger Totals", "લોન અરજી Submit થાય ત્યારે બનતી Pending એન્ટ્રી રિપોર્ટની યાદીમાં દેખાતી રહેશે, પણ મંજૂર (Accepted) થાય ત્યાં સુધી તેની રકમ આવક-ખર્ચના કુલ સરવાળામાં ન ગણાય તે અહીંથી નક્કી કરો.":"Choose whether a pending entry created when a loan application is submitted appears in the report list but is excluded from income and expense totals until the loan is accepted.", "Pending લોન અરજીની રકમ સરવાળામાં ન ગણો":"Exclude Pending Loan Applications from Totals", "ચાલુ હોય તો: Pending/Rejected લોન એન્ટ્રી યાદીમાં \"⏳ Pending\" બેજ સાથે દેખાશે, પણ ડેશબોર્ડ, કેટેગરી સારાંશ, રિપોર્ટ અને પ્રિન્ટના કુલ સરવાળામાંથી બાકાત રહેશે. Accept થતાં જ આપોઆપ ગણાવા લાગશે.":"When enabled, pending or rejected loan entries remain in the list with a Pending badge but are excluded from dashboard, category, report and print totals. They are counted automatically after acceptance.", "જામીન બદલવાના ફોર્મમાં દેખાતી શરતો ઉમેરો · બદલો · ડિલીટ કરો. ફેરફાર ફોર્મમાં પણ દેખાશે.":"Add, edit or delete the terms shown on guarantor-change forms. Updates also appear on existing forms.", "સભ્ય માટે લોગિન બનાવો. ભૂમિકા પસંદ કરો —":"Create a login for a member. Choose a role —", "(મોબાઇલથી લોગિન),":"(mobile login),", "ઓડિટર":"Auditor", "(ફક્ત પોતાનો હિસાબ જોવો અને પ્રિન્ટ; લોન મંજૂરી કે ફેરફાર નહીં),":"(view and print own ledger only; no loan approvals or changes),", "ખજાનચી":"Cashier", "પ્રમુખ":"President", ". જે ભૂમિકા ન હોય તે “ભૂમિકા પરવાનગી” માં બંધ કરી શકાય.":". Roles you do not need can be disabled in Role Permissions.", "ઓડિટર (જુએ)":"Auditor (view only)",
    "Supabase anon key browserમાં જાહેર હોય છે. ખાનગી ledger માટે unrestricted":"The Supabase anon key is public in the browser. Do not use unrestricted", "policy ન બનાવો. આ એપમાં Supabase Auth નથી; ખાનગી sync માટે My Server + ACCESS_TOKEN વાપરો અથવા યોગ્ય Supabase Auth/RLS ગોઠવો.":"policies for a private ledger. This app does not include Supabase Auth. For private sync, use My Server + ACCESS_TOKEN or configure Supabase Auth/RLS.", "Unique ID (કોઈ પણ string) — આ key થી તમારો data row ઓળખાશે. બધા devices પર same key રાખો.":"Unique ID (any string) — this key identifies your data row. Use the same key on every device.", "નિષ્ક્રિય":"Inactive", "ક્યારેય નહીં":"Never", "હજી કોઈ સિંક થયું નથી.":"No sync yet.", "એન્ટ્રી યાદી — ડિફૉલ્ટ દૃશ્ય":"Entry List — Default View", "સભ્યના નામ પર ક્લિક કરતાં શું થાય તે અહીંથી ગોઠવો. પસંદગી આ ડિવાઇસમાં સેવ થશે; ક્લાઉડ સિંક ચાલુ હોય તો બીજા ડિવાઇસમાં પણ લાગુ થશે. એન્ટ્રી યાદીના ટાઇટલ “Entries” ની બાજુમાં આપેલા":"Choose what happens when you click a member's name. This preference is saved on this device and shared with others when cloud sync is enabled. A toggle beside the Entries title provides a quick switch between", "સભ્ય મુજબ / બધી એન્ટ્રી":"By Member / All Entries", "ટૉગલથી ગમે ત્યારે તાત્કાલિક બદલી શકાય છે.":"at any time.", "નામ પર ક્લિક → કેટેગરી મુજબ expand":"Click a Name → Expand by Category", "હાલનું વર્તન — ડિફૉલ્ટ આ જ રહેશે":"Current behaviour — keep this as the default", "ફ્લેટ યાદી (બધી એન્ટ્રી એક સાથે)":"Flat List (All Entries Together)", "કોઈ જૂથ નહીં — એન્ટ્રી પર ક્લિક કરતાં જ સંપૂર્ણ વિગત ખુલશે":"No groups — click an entry to open its full details", "નામ પર ક્લિક → મેનુ બતાવો":"Click a Name → Show Menu", "expand · ફ્લેટ યાદી · પાસબુક · ફિલ્ટર · નામ સુધારો · રસીદ શેર":"Expand · Flat List · Passbook · Filter · Edit Name · Share Receipt", "નામ પર ક્લિક → સભ્ય પાસબુક પેજ":"Click a Name → Open Member Passbook", "breadcrumb + “પાછળ” બટન સાથે ફક્ત એ સભ્યની એન્ટ્રી":"Show only that member's entries with a breadcrumb and Back button", "કંઈ ન કરો (ક્લિક ડિસેબલ કરો)":"Do Nothing (Disable Click)", "મૂળ મોડી યાદી માટે ઉપયોગી":"Useful for the original slow list", "સેટિંગ સેવ કરો": "Save Settings",
    ") કે CSV ફાઇલમાંથી ઘણી એન્ટ્રી એકસાથે ઉમેરો. કોલમ ક્રમ ગમે તે હોય —":") or a CSV file to add many entries at once. Columns can be in any order —", "હોય તો ચાલશે (પ્રકાર, ખાતું, નોંધ વૈકલ્પિક). નવા સભ્ય/કેટેગરી જાતે બની જશે.":"are supported (type, account and notes are optional). New members and categories will be created automatically.", "/ date — 2026-10-25, 25/10/2026, 25-10-2026 (એક્સેલની તારીખ પણ ચાલે)":"/ date — 2026-10-25, 25/10/2026 or 25-10-2026 (Excel dates also work)", "/ party — નામ; નવું નામ હોય તો સભ્ય જાતે બનશે":"/ party — member name; a new member is created if needed", "/ category — નવી હોય તો નવી બનશે":"/ category — a new category is created if needed", "/ type — આવક / જાવક (ન લખો તો કેટેગરી પરથી લેવાય; ઋણ રકમ = જાવક)":"/ type — income / expense (inferred from the category if omitted; a negative amount means expense)", "/ amount — ₹ ચિહ્ન કે કોમા હોય તો પણ ચાલે":"/ amount — the ₹ symbol and commas are allowed", "• વૈકલ્પિક: ખાતું (Cash/Bank), ચુકવણી રીત, દસ્તાવેજ નં, નોંધ, મોબાઇલ":"• Optional: account (Cash/Bank), payment method, document number, notes, mobile", "— Entries, Module Records, Loan Forms, Messages, Parties, Categories, Custom વિભાગો and Party/Viewer logins. Admin login &amp; settings remain intact.":"— entries, module records, loan forms, messages, parties, categories, custom sections and party/viewer logins. Admin login and settings remain intact.", "લોન 1–15 તારીખે → આવતા મહિનાની 10 તારીખ; 16–31 તારીખે → બીજા મહિનાની 10 તારીખ. પછી દર મહિને 10 તારીખે હપ્તો. 10મી પૂરી થયા પછી 11મીથી અધૂરા હપ્તા પર 20% દંડ. બાકી હપ્તો શેડ્યૂલના અંતે ઉમેરાશે; તે પણ ચૂકે તો ફરી મૂળ આખા હપ્તાના 20% દંડ. આંશિક ચુકવણી હોય તોપણ આખા હપ્તા પર દંડ.":"For loans issued on days 1–15, the first instalment is due on the 10th of the next month; for days 16–31, it is due on the 10th of the following month. Later instalments are due on the 10th monthly. A 20% penalty applies to an unpaid instalment from the 11th. Missed instalments are added to the end of the schedule; if missed again, the full instalment is penalized by 20%. Partial payments do not reduce the penalty base.", "હિસાબ વિભાગ":"Ledger Section", "બધા સભ્યો":"All Members", "લોગિન ફોર્મ":"Login Form", "તમારું એડમિન યુઝરનેમ લખો":"Enter Admin Username", "પાસવર્ડ લખો":"Enter your password", "તમારું પૂરું નામ":"Your Full Name", "ગામ / શહેર":"Village / City", "ધંધો / નોકરી":"Business / Job", "ઓછામાં ઓછા 8 અક્ષર":"At least 8 characters", "તમારો મોબાઇલ નંબર નાખો":"Enter Your Mobile Number", "યુઝરનેમ કે મોબાઇલ નાખો":"Enter Username or Mobile", "જવાબ લખો":"Enter Answer", "એપનું વર્ઝન — અપડેટ માટે ક્લિક કરો":"App Version — Click to Update", "મુખ્ય મેનુ":"Main Menu", "ઝડપી મેનુ":"Quick Menu", "એન્ટ્રી જોવાની રીત":"Entry View Mode", "સભ્ય મુજબ જૂથ જુઓ":"Group by Member", "બધી એન્ટ્રી એક યાદીમાં જુઓ":"Show All Entries in One List", "ફિલ્ટર કરેલી એન્ટ્રીઓ પ્રિન્ટ કરો":"Print Filtered Entries", "તારીખ પ્રમાણે ગાળો પસંદ કરો":"Select a Date Range", "આ વિભાગ પ્રિન્ટ કરો":"Print This Section", "લોન અરજીઓની યાદી પ્રિન્ટ કરો":"Print Loan Application List", "આ લોન અરજી પ્રિન્ટ કરો":"Print This Loan Application", "ફોર્મની યાદી પ્રિન્ટ કરો":"Print Form List", "જામીન બદલવાનું ફોર્મ પ્રિન્ટ કરો":"Print Guarantor-Change Form", "તમારો સંદેશ લખો…":"Write Your Message…", "રસીદ પ્રિન્ટ કરો":"Print Receipt", "એન્ટ્રી ફોર્મ":"Entry Form", "એન્ટ્રીની તારીખ":"Entry Date", "QR સ્કેન કરી સભ્ય પસંદ કરો":"Scan QR to Select a Member", "પસંદગી બોક્સ બંધ કરો":"Close Selection Box", "એ જ પાસવર્ડ ફરી લખો":"Re-enter the Same Password", "પાર્ટી શોધો":"Search Parties", "શોધ ખાલી કરો":"Clear Search", "આઇકન: fa-layer-group":"Icon: fa-layer-group", "Font Awesome આઇકનનું નામ (દા.ત. fa-book)":"Font Awesome icon name (e.g. fa-book)", "🔍 નામ શોધો…":"🔍 Search by name…", "દા.ત. ઉધાર / ચા-પાણી / ફાઇલ ચાર્જ":"e.g. Credit / Tea and refreshments / File charge", "કોઈ નોંધ હોય તો લખો":"Enter a note, if any", "આપોઆપ: નામ આપેલ":"Auto: Given Name", "આપોઆપ: નામ વસૂલાત":"Auto: Collection Name", "નવો પ્રકાર ઉમેરો":"Add New Type", "પસંદ કરેલો પ્રકાર ડિલીટ કરો":"Delete Selected Type", "સામાન્ય વિભાગ પર રીસેટ":"Reset to General Section", "દા.ત. બચત વિભાગ / અનુદાન વિભાગ":"e.g. Savings Section / Grant Section", "સભ્ય પસંદ કરો":"Select Member", "એન્ટ્રી પર SMS":"SMS for Entry", "Excel કે CSV ફાઇલ પસંદ કરો":"Choose an Excel or CSV File", "શરૂઆતની તારીખ":"Start Date", "અંતિમ તારીખ":"End Date", "નવી પાર્ટી":"New Party", "નવી કેટેગરી":"New Category", "વિભાગની વિગત":"Section Details", "વિકલ્પનું નામ":"Option Name", "શોધ બંધ કરો":"Close Search", "હિસાબ પ્રિન્ટ કરો":"Print Ledger"
  });
  Object.assign(DICT.hi, {
    "હું જણાવેલ જામીનદાર":"मैं, नामित जमानतदार", "બાહેધરી આપું છું":"गारंटी देता/देती हूँ", "મારી":"मेरी", "હું કોઈ વાંધો કે તકરાર લઈશ નહીં":"मुझे कोई आपत्ति या विवाद नहीं होगा", "મેં અન્સાર યુવા મંડળની લોનની શરતો વાંચીને સમજીને લોન લેનારની જામીનગીરી સ્વીકારી છે":"मैंने Ansar Yuva Mandal की ऋण शर्तें पढ़कर समझी हैं और उधारकर्ता की जमानत स्वीकार की है", "મારા ઉપર":"मेरे विरुद्ध", "મને":"मुझे", "અમો જણાવેલ તમામ જામીનદારો":"हम, सभी नामित जमानतदार", "બાહેધરી આપીએ છીએ":"गारंटी देते हैं", "અમો તમામ જામીનદારોની":"सभी जमानतदारों की", "અમો તમામ જામીનદારો કોઈ વાંધો કે તકરાર લઈશું નહીં":"हम जमानतदारों को कोई आपत्ति या विवाद नहीं होगा", "અમો તમામ જામીનદારોએ અન્સાર યુવા મંડળની લોનની શરતો વાંચીને સમજીને લોન લેનારના જામીન થઈએ છીએ":"सभी जमानतदारों ने Ansar Yuva Mandal की ऋण शर्तें पढ़कर समझी हैं और उधारकर्ता के जमानतदार बने हैं", "અમો તમામ જામીનદારો ઉપર":"सभी जमानतदारों के विरुद्ध", "અમો તમામ જામીનદારોને":"सभी जमानतदारों को", "એક સભ્યને જામીનદાર તરીકે લઈ અને પ્રમુખ સાહેબની હાજરીમાં ખાત્રી આપું છું કે મેં રૂપિયા":"एक Ansar Yuva Mandal सदस्य को जमानतदार बनाकर और अध्यक्ष की उपस्थिति में पुष्टि करता/करती हूँ कि मैंने ₹", "સભ્યને જામીનદાર તરીકે લઈ અને પ્રમુખ સાહેબની હાજરીમાં ખાત્રી આપું છું કે મેં રૂપિયા":"सदस्य(ों) को जमानतदार बनाकर और अध्यक्ष की उपस्थिति में पुष्टि करता/करती हूँ कि मैंने ₹", "પાસવર્ડ લખો અને “લોગિન બનાવો” દબાવો":"पासवर्ड दर्ज करें और लॉगिन बनाएँ चुनें", "સભ્યનું લોગિન બનાવો":"सदस्य लॉगिन बनाएँ", "લોન અરજી મોકલો":"ऋण आवेदन भेजें", "અરજી મોકલાઈ":"आवेदन भेजा गया", "સેવ થયું":"सहेजा गया", "લોન મંજૂર":"ऋण स्वीकृत", "લોન નામંજૂર":"ऋण अस्वीकृत",
    "એડમિન લોગિન":"एडमिन लॉगिन", "પાર્ટી લોગિન":"पार्टी लॉगिन", "યુઝરનેમ / મોબાઇલ":"यूज़रनेम / मोबाइल", "પાસવર્ડ":"पासवर्ड", "લોગિન કરો":"लॉगिन करें", "નવો એડમિન બનાવો":"नया एडमिन बनाएँ", "મોબાઇલ ચકાસો":"मोबाइल सत्यापित करें", "પાસવર્ડ ભૂલી ગયા?":"पासवर्ड भूल गए?", "પૂરું નામ":"पूरा नाम", "પિતાનું નામ (વૈકલ્પિક)":"पिता का नाम (वैकल्पिक)", "સરનામું (વૈકલ્પિક)":"पता (वैकल्पिक)", "વ્યવસાય (વૈકલ્પિક)":"पेशा (वैकल्पिक)", "મોબાઇલ / યુઝરનેમ":"मोबाइल / यूज़रनेम", "પાસવર્ડ ફરી લખો":"पासवर्ड फिर से दर्ज करें", "સુરક્ષા પ્રશ્ન":"सुरक्षा प्रश्न", "-- પસંદ કરો --":"-- चुनें --", "તમારી માતાનું પિયરનું નામ શું છે?":"आपकी माँ का मायके का नाम क्या है?", "તમે કયા શહેરમાં જન્મ્યા છો?":"आपका जन्म किस शहर में हुआ था?", "તમારો પ્રિય રંગ કયો છે?":"आपका पसंदीदा रंग कौन सा है?", "તમારા પહેલા પાળેલા પ્રાણીનું નામ શું હતું?":"आपके पहले पालतू जानवर का नाम क्या था?", "સુરક્ષા જવાબ":"सुरक्षा उत्तर", "ખાતું બનાવો":"खाता बनाएँ", "લોગિન પર પાછા":"लॉगिन पर वापस जाएँ", "એડમિને ઉમેરેલો મોબાઇલ નંબર નાખો.":"एडमिन द्वारा जोड़ा गया मोबाइल नंबर दर्ज करें।", "મોબાઇલ ચકાસાયો! હવે તમારો પાસવર્ડ બનાવો.":"मोबाइल सत्यापित है! अब अपना पासवर्ड बनाएँ।", "પિતાનું નામ *":"पिता का नाम *", "સરનામું *":"पता *", "પાસવર્ડ પાછો મેળવવા તમારું યુઝરનેમ / મોબાઇલ નાખો.":"पासवर्ड वापस पाने के लिए अपना यूज़रनेम / मोबाइल दर्ज करें।", "ખાતું શોધો":"खाता खोजें", "તમારો જવાબ":"आपका उत्तर", "નવો પાસવર્ડ":"नया पासवर्ड", "પાસવર્ડ રીસેટ કરો":"पासवर्ड रीसेट करें", "પાસવર્ડ રીસેટ થઈ ગયો! હવે લોગિન કરો.":"पासवर्ड रीसेट हो गया! अब लॉगिन करें।", "સુરક્ષિત સ્થાનિક હિસાબ · Ansar Yuva Mandal - Modasa":"सुरक्षित स्थानीय खाता-बही · Ansar Yuva Mandal - Modasa",
    "ઓફલાઇન":"ऑफ़लाइन", "વધુ":"और", "બધું":"सभी", "રોકડ":"नकद", "બેંક":"बैंक", "આવક":"आय", "ખર્ચ":"खर्च", "કુલ બાકી":"कुल बकाया", "મારી આવક":"मेरी आय", "મારો ખર્ચ":"मेरा खर्च", "સભ્ય મુજબ":"सदस्य के अनुसार", "બધી કેટેગરી":"सभी श्रेणियाँ", "Tip: Party પર click કરો → Category-wise entries expand થશે · Esc દબાવો → બધા બંધ":"सुझाव: श्रेणीवार प्रविष्टियाँ खोलने के लिए पार्टी पर क्लिक करें · सभी बंद करने के लिए Esc दबाएँ", "ફિલ્ટરમાં તારીખ, પ્રકાર અને પાર્ટી પસંદ કરી":"फ़िल्टर में तारीख, प्रकार और पार्टी चुनें",
    "ખાસ નોંધ: આ લોન દરમિયાન બંને પક્ષ તરફથી કોઈ પણ પ્રકારનું વ્યાજનું લેવળ-દેવળ થતું નથી.":"महत्वपूर्ण: इस ऋण के दौरान किसी भी पक्ष द्वारा कोई ब्याज नहीं लिया या दिया जाएगा।", "નોંધ: શરૂઆતથી જોડાયેલ સભ્યએ જણાવ્યા પ્રમાણે જામીન આપવાના રહેશે. નવા સભ્યોએ કારોબારી મેમ્બર્સના જણાવ્યા અનુસાર જામીન આપવાના રહેશે તથા ૫૦,૦૦૦/- ની લોન માટે લોન લેનારની અને એક જામીનદારની સભ્ય ફી મળી કુલ રૂ. ૫૨,૦૦૦/- થવી જોઈએ.":"नोट: पुराने सदस्यों को बताए गए जमानतदार देने होंगे। नए सदस्यों को समिति के निर्देशानुसार जमानतदार देने होंगे। ₹50,000 के ऋण के लिए उधारकर्ता और एक जमानतदार की सदस्यता फीस कुल ₹52,000 होनी चाहिए।", "હું":"मैं,", "અન્સાર યુવા મંડળના બે સભ્યોને જામીનદાર તરીકે લઈ અને પ્રમુખ સાહેબની હાજરીમાં ખાત્રી આપું છું કે મેં રૂપિયા":"दो Ansar Yuva Mandal सदस्यों को जमानतदार बनाकर और अध्यक्ष की उपस्थिति में पुष्टि करता/करती हूँ कि मैंने ₹", "ની લોન":"का ऋण", "હપ્તા સુધી ભરપાઈ કરવાની શરતે લીધેલ છે અને આ લોનનું માસિક હપ્તો":"किस्तों में चुकाने की शर्त पर लिया है। मासिक किस्त ₹", "છે અને છેલ્લો હપ્તો":"और अंतिम किस्त ₹", "છે. આ લોનની રકમ મેં અન્સાર યુવા મંડળના લોનના શરતોને વાંચીને સમજીને લીધેલ છે અને મેં લીધેલ લોન સમયસર ભરપાઈ કરવાની ખાત્રી આપું છું. વધુમાં, મેં મંડળમાંથી લીધેલ લોન શરતો મુજબ ભરપાઈ નહીં કરી શકું તો મંડળના કારોબારી મેમ્બર નિયમો અનુસાર મારા ઉપર જે કાર્યવાહી કરશે તે મને કબુલ મંજુર રહેશે.":"है। मैंने मंडल की ऋण शर्तें पढ़कर समझी हैं और समय पर भुगतान करने का वचन देता/देती हूँ। भुगतान न करने पर समिति के नियमों के अनुसार की गई कार्रवाई मुझे स्वीकार होगी।", "જમીનદારની બાહેધરી":"जमानतदार का वचन", "આથી":"एतद्द्वारा", "અમો જણાવેલ બંને જામીનદાર":"हम, नीचे नामित जमानतदार", "અને":"और", "બાહેધરી આપીએ છીએ":"गारंटी देते हैं", "કે લોન લેનાર":"कि उधारकर्ता ने", "એ અન્સાર યુવા મંડળમાંથી રૂપિયા":"Ansar Yuva Mandal से ₹ का ऋण", "હપ્તા સુધી ભરપાઈ કરવાની શરતે લીધેલ છે અને લોન લેનાર જો લોનની રકમ શરતો મુજબ સમયસર ભરપાઈ નહીં કરે તો":"किस्तों में चुकाने की शर्त पर ऋण लिया है। यदि उधारकर्ता समय पर भुगतान नहीं करता/करती, तो", "અમો બંને જામીનદારની":"हम जमानतदारों की", "અન્સાર યુવા મંડળમાં જમા સભ્ય ફી માંથી લોન લેનારની લોનની રકમ ભરપાઈ કરવામાં આવશે તો":"Ansar Yuva Mandal में जमा सदस्यता फीस से ऋण चुकाया जा सकता है। इस स्थिति में", "અમો બંને જામીનદારો કોઈ વાંધો કે તકરાર લઈશું નહીં":"हम जमानतदारों को कोई आपत्ति या विवाद नहीं होगा", "અમો બંને જામીનદારોએ અન્સાર યુવા મંડળના લોનના શરતોને વાંચીને સમજીને લોન લેનારના જામીન થઈએ છીએ":"हमने मंडल की ऋण शर्तें पढ़कर समझी हैं और उधारकर्ता के जमानतदार बने हैं", "અને મંડળના કારોબારી મેમ્બર નિયમો અનુસાર":"और समिति के नियमों के अनुसार", "અમો બંને જામીનદાર ઉપર":"हम जमानतदारों पर", "જે કાર્યવાહી કરશે તે":"की गई कार्रवाई", "અમો બંને જામીનદારને":"हम जमानतदारों को", "કબુલ મંજુર રહેશે.":"स्वीकार्य होगी।", "જામીનદાર નં. ૧ ની સહી":"जमानतदार 1 के हस्ताक्षर", "જામીનદાર નં. ૨ ની સહી":"जमानतदार 2 के हस्ताक्षर", "પ્રમુખ સાહેબની સહી":"अध्यक्ष के हस्ताक्षर", "ઉ.પ્રમુખ સાહેબની સહી":"उपाध्यक्ष के हस्ताक्षर", "સેક્રેટરી સાહેબની સહી":"सचिव के हस्ताक्षर", "કોઈ ફોર્મ નથી.":"कोई फ़ॉर्म नहीं है।", "અન્સાર યુવા મંડળમાંથી તા.":"मैंने Ansar Yuva Mandal से दिनांक", "ના રોજ રૂ.":"को ₹", "ની લોન લીધેલ છે અને અત્યાર સુધીમાં મારા":"का ऋण लिया है और अब तक", "હપ્તા ભરેલ છે. મારે જામીન બદલવાના હોવાથી હું નીચે મુજબના નવા જામીનદાર રજુ કરુ છું અને મારા નવા જામીનદારની સહી કરાવી તેમના ડોક્યુમેન્ટ આ ફોર્મ સાથે રજુ કરુ છું. જેથી મારા જામીનદારમાં ફેરફાર કરી આપશો અને હવે મારા જામીનદારો નીચે મુજબના રહેશે.":"किस्तें जमा की हैं। मैं जमानतदार बदलना चाहता/चाहती हूँ, इसलिए नए जमानतदारों के विवरण, हस्ताक्षर और दस्तावेज़ इस फ़ॉर्म के साथ दे रहा/रही हूँ। कृपया नीचे दिए अनुसार जमानतदार बदलें।", "જે જામીન બદલવાના હોય તેમના પર ☑ \"આ જામીન બદલવાના\" ચેકબોક્સ પર ક્લિક કરો. પછી તે નંબર માટે નવા જામીનદારની વિગત ઓટો દેખાશે.":"जिन जमानतदारों को बदलना है, उनके सामने ‘इस जमानतदार को बदलें’ चेकबॉक्स चुनें। उस क्रमांक के लिए नए जमानतदार का फ़ॉर्म दिखेगा।", "નોંધ: ઉપરોક્ત તમામ શરતો નવા જામીનદારે વાંચી, સમજી અને સ્વીકારી છે. લોન લેનાર અને નવા જામીનદારે સહી કરીને આ ફોર્મ મંજૂર કરવું.":"नोट: नए जमानतदार ने सभी शर्तें पढ़कर, समझकर स्वीकार की हैं। उधारकर्ता और नए जमानतदार को इस फ़ॉर्म पर हस्ताक्षर करने होंगे।", "હજી કોઈ સંદેશ નથી.":"अभी कोई संदेश नहीं है।", "એન્ટ્રીની વિગત":"प्रविष्टि का विवरण", "સભ્યો, હિસાબ અને લોન":"सदस्य, हिसाब और ऋण", "સભ્યો":"सदस्य", "હિસાબનાં ખાતાં":"हिसाब खाते", "સુરક્ષા અને ખાતું":"सुरक्षा और खाता", "મારું ખાતું":"मेरा खाता", "લોગિન અને અધિકાર":"लॉगिन और अनुमतियाँ", "દેખાવ, પ્રિન્ટ અને રિપોર્ટ":"रूप, प्रिंट और रिपोर्ट", "રિપોર્ટની કોલમ":"रिपोर्ट कॉलम", "ડેટા, બેકઅપ અને સિસ્ટમ":"डेटा, बैकअप और सिस्टम", "સેવ કરો (તમારી વેબસાઇટની":"अपनी वेबसाइट का पूरा लिंक", "ની પૂરી લિંક). પછી બધું જાતે થશે.":"यहाँ सहेजें। इसके बाद ऐप अपने-आप अपडेट होगी।", "એપ શરૂ થાય ત્યારે અને પછી દર 30 મિનિટે `version.json` તપાસે છે. ત્યાં નવો":"ऐप शुरू होने पर और हर 30 मिनट में version.json जाँचती है। नया संस्करण उपलब्ध होने पर यहाँ दिखेगा।", "ગુજરાતી":"गुजराती", "લીલો":"हरा", "વાદળી":"नीला", "કથ્થઈ":"भूरा", "ફોન":"फ़ोन", "પાસવર્ડ ફરી લખો":"पासवर्ड दोबारा लिखें",
    "હિસાબનાં ખાતાં — એક જ યાદી":"हिसाब खाते — एक ही सूची", "આવક-ખર્ચના પ્રકાર અને હિસાબના વિભાગ હવે એક જ":"आय-व्यय प्रकार और हिसाब अनुभाग अब एक ही", "મોડેલમાં છે. જૂના ID એમ જ રહ્યા છે, એટલે એન્ટ્રી, લોન, રિપોર્ટ, બેકઅપ અને ક્લાઉડ સિંક ચાલુ રહે છે. નવું ખાતું હવે 5 પગલાંના વિઝાર્ડમાં બને છે — એક જ નામ (Category), પછી Type, પછી વિભાગનો વિકલ્પ.":"कार्यस्थान में हैं। पुराने ID यथावत हैं, इसलिए प्रविष्टियाँ, ऋण, रिपोर्ट, बैकअप और क्लाउड सिंक काम करते रहेंगे। नया खाता पाँच चरणों में बनाएँ: एक नाम (श्रेणी), फिर प्रकार, फिर अनुभाग चुनें।", "બધા":"सभी", "જાવક":"व्यय", "વિભાગ":"अनुभाग", "➕ નવું ખાતું":"➕ नया खाता", "નવું ખાતું બનાવો — 5 પગલાં (Category/નામ → Type → વિભાગ → વિગત → સારાંશ)":"नया खाता बनाएँ — 5 चरण (श्रेणी/नाम → प्रकार → अनुभाग → विवरण → सारांश)", "Category/નામ":"श्रेणी/नाम", "વિગત":"विवरण", "સારાંશ":"सारांश", "પગલું 1 / 5":"चरण 1 / 5", "1️⃣ Category / ખાતાનું નામ લખો":"1️⃣ श्रेणी / खाते का नाम लिखें", "એક જ નામ — આગળ કોઈ પગલામાં નામ ફરીથી પૂછાશે નહીં.":"एक ही नाम दें—आगे इसे दोबारा नहीं पूछा जाएगा।", "Category એટલે જ ખાતાનું નામ":"श्रेणी ही खाते का नाम है।", "નામ લખો — સિંગલ હોય તો પ્રકારનું નામ, આવક+જાવક વાળું હોય તો વિભાગનું નામ બનશે.":"नाम लिखें। एकल खाते में यह प्रकार का नाम होगा; आय-व्यय खाते में यह अनुभाग का नाम होगा।", "સિંગલ → એ નામે":"एकल → इसी नाम से", "1 પ્રકાર":"1 प्रकार", ". આવક+જાવક વાળું → એ નામે":". आय + व्यय → इसी नाम से", "1 વિભાગ":"1 अनुभाग", "અને એની નીચે 2 પ્રકાર આપોઆપ “નામ આપેલ” / “નામ વસૂલાત” (બદલી શકાશે).":"इसके नीचे दो प्रकार अपने-आप बनेंगे (दिया/वसूली); नाम बदले जा सकते हैं।", "2️⃣ Type પસંદ કરો":"2️⃣ प्रकार चुनें", "આવક કે જાવક — સિંગલ ખાતામાં આ સીધું લાગુ થશે.":"आय या व्यय चुनें। एकल खाते में यही सीधे लागू होगा।", "આવક (Income)":"आय", "જાવક (Expense)":"व्यय", "📈 આવક (Income)":"📈 आय", "પૈસા આવે છે — દા.ત. વસૂલાત, ફી, દાન.":"पैसा प्राप्त होता है—जैसे वसूली, शुल्क या दान।", "સિંગલ: 1 આવક પ્રકાર":"एकल: 1 आय प्रकार", "📉 જાવક (Expense)":"📉 व्यय", "પૈસા જાય છે — દા.ત. આપેલ, ખર્ચ, ચુકવણી.":"पैसा खर्च होता है—जैसे भुगतान या अन्य खर्च।", "સિંગલ: 1 જાવક પ્રકાર":"एकल: 1 व्यय प्रकार", "આવક+જાવક વાળું પસંદ કરશો તો":"यदि आय + व्यय चुनते हैं,", "બંને દિશાના પ્રકાર બને છે; અહીં પસંદ કરેલ Type":"दोनों प्रकार बनेंगे; यहाँ चुना गया प्रकार", "મુખ્ય દિશા (primarySide)":"मुख्य दिशा (primarySide)", "તરીકે સેવ થશે. ગણતરી પર કોઈ અસર નહીં.":"के रूप में सहेजा जाएगा। गणना पर इसका असर नहीं होगा।", "3️⃣ વિભાગ — સિંગલ કે આવક+જાવક વાળું?":"3️⃣ अनुभाग — एकल या आय + व्यय?", "અહીં નક્કી થાય છે કે એક રેકોર્ડ બનશે કે ત્રણ રેકોર્ડની જોડી.":"यहाँ तय करें कि एक रिकॉर्ड बनेगा या तीन जुड़े रिकॉर्ड।", "🏷️ સિંગલ બનાવવું છે":"🏷️ एकल खाता बनाएँ", "પગલું 1 નું નામ એ જ પ્રકારનું નામ બનશે; પગલું 2 નો આવક/જાવક લાગુ થશે. વિભાગનો પ્રકાર કે બીજી કેટેગરી પૂછાશે નહીં.":"चरण 1 का नाम प्रकार का नाम बनेगा और चरण 2 का आय/व्यय लागू होगा। अनुभाग प्रकार या दूसरी श्रेणी नहीं पूछी जाएगी।", "બનશે: 1 રેકોર્ડ":"बनेगा: 1 रिकॉर्ड", "📦 આવક+જાવક વાળું બનાવવું છે":"📦 आय + व्यय अनुभाग बनाएँ", "પગલું 1 નું નામ એ જ વિભાગનું નામ બનશે. એની નીચે આપવાની (જાવક) અને વસૂલાત (આવક) — એમ 2 પ્રકાર. એક જ ક્લિકમાં ત્રણેય બને છે.":"चरण 1 का नाम अनुभाग बनेगा। इसके नीचे दिया (व्यय) और वसूली (आय) के दो प्रकार बनेंगे। तीनों एक साथ बनते हैं।", "બનશે: 3 રેકોર્ડ":"बनेंगे: 3 रिकॉर्ड", "આ પસંદગી પછી જ પગલું 4 ના બીજા બધા ઓપ્શન દેખાશે — અને નામ ફરીથી પૂછાશે નહીં.":"इस विकल्प के बाद चरण 4 के बाकी विकल्प दिखेंगे। नाम दोबारा नहीं पूछा जाएगा।", "4️⃣ વિગત ભરો":"4️⃣ विवरण भरें", "✏️ નામ બદલો":"✏️ नाम बदलें", "નોંધ (વૈકલ્પિક)":"टिप्पणी (वैकल्पिक)", "🏷️ આ એક જ નામે":"🏷️ इसी नाम से", "બનશે. બીજું કંઈ ભરવાનું નહીં.":"बनेगा। और कुछ भरने की ज़रूरत नहीं।", "આપવાની કેટેગરી (જાવક)":"देने की श्रेणी (व्यय)", "વસૂલાતની કેટેગરી (આવક)":"वसूली की श्रेणी (आय)", "ખાલી છોડશો તો પગલું 1 ના નામ પરથી આપોઆપ ભરાઈ જશે.":"खाली छोड़ने पर चरण 1 के नाम से अपने-आप भर जाएगा।", "વિભાગનો પ્રકાર":"अनुभाग का प्रकार", "પસંદ: સામાન્ય વિભાગ · નામ પરથી કંઈ ફિક્સ થતું નથી":"चयनित: सामान्य अनुभाग · नाम से प्रकार तय नहीं होता", "નવા વિભાગના પ્રકારનું નામ લખો — ઉમેરતાં જ ડ્રોપડાઉનમાં દેખાશે અને પસંદ થઈ જશે.":"नए अनुभाग प्रकार का नाम लिखें। जोड़ते ही सूची में दिखेगा और चुन लिया जाएगा।", "✅ ઉમેરો":"✅ जोड़ें", "રદ":"रद्द करें", "વિતરણ જેવી ગણતરી":"वितरण जैसी गणना", "બીજો પ્રકાર પસંદ કર્યો હોય તો પણ આ વિભાગને હપ્તા / બાકી / 3-ટેબ વાળું વિતરણ ગણો. “વિતરણ વિભાગ” પસંદ કરશો તો આપમેળે ચાલુ થશે.":"दूसरा प्रकार चुनने पर भी इस अनुभाग को किस्त/बकाया/तीन टैब वाला वितरण मानें। ‘वितरण अनुभाग’ चुनने पर यह अपने-आप चालू होगा।", "આઇકન":"आइकन", "📦 આ એક જ નામે":"📦 इसी नाम से", "1 વિભાગ + 2 પ્રકાર = 3 રેકોર્ડ":"1 अनुभाग + 2 प्रकार = 3 रिकॉर्ड", "બનશે. બંને પ્રકારનાં નામ અલગ હોવાં જોઈએ.":"बनेंगे। दोनों प्रकारों के नाम अलग होने चाहिए।", "5️⃣ સારાંશ — ચેક કરીને ઉમેરો":"5️⃣ सारांश — जाँचकर जोड़ें", "કંઈ ખોટું હોય તો “પાછળ” અથવા “✏️ સુધારો” થી બદલી શકાય છે.":"कुछ गलत हो तो पीछे जाएँ या संपादित करें।", "🔄 બીજું નવું ખાતું બનાવો":"🔄 एक और खाता बनाएँ", "⬅️ પાછળ":"⬅️ पीछे", "આગળ ➡️":"आगे ➡️", "✏️ સુધારો":"✏️ संपादित करें", "સાફ કરો":"साफ़ करें", "નામ / પ્રકાર":"नाम / प्रकार", "વપરાશ":"उपयोग", "🔄 જૂના ડેટામાંથી સિંક":"🔄 पुराने डेटा से सिंक", "હિસાબના સરવાળા":"हिसाब के कुल", "લોન અરજી Submit થાય ત્યારે બનતી Pending એન્ટ્રી રિપોર્ટની યાદીમાં દેખાતી રહેશે, પણ મંજૂર (Accepted) થાય ત્યાં સુધી તેની રકમ આવક-ખર્ચના કુલ સરવાળામાં ન ગણાય તે અહીંથી નક્કી કરો.":"तय करें कि ऋण आवेदन जमा होने पर बनी लंबित प्रविष्टि रिपोर्ट सूची में दिखे, लेकिन स्वीकृत होने तक आय-व्यय के कुल में न गिनी जाए।", "Pending લોન અરજીની રકમ સરવાળામાં ન ગણો":"लंबित ऋण आवेदन को कुल में न गिनें", "ચાલુ હોય તો: Pending/Rejected લોન એન્ટ્રી યાદીમાં \"⏳ Pending\" બેજ સાથે દેખાશે, પણ ડેશબોર્ડ, કેટેગરી સારાંશ, રિપોર્ટ અને પ્રિંટના કુલ સરવાળામાંથી બાકાત રહેશે. Accept થતાં જ આપોઆપ ગણાવા લાગશે.":"चालू होने पर लंबित/अस्वीकृत ऋण प्रविष्टियाँ सूची में दिखेंगी, पर डैशबोर्ड, श्रेणी सारांश, रिपोर्ट और प्रिंट के कुल से बाहर रहेंगी। स्वीकृत होते ही अपने-आप गिनी जाएँगी।", "જામીન બદલવાના ફોર્મમાં દેખાતી શરતો ઉમેરો · બદલો · ડિલીટ કરો. ફેરફાર ફોર્મમાં પણ દેખાશે.":"जमानतदार-बदलाव फ़ॉर्म की शर्तें जोड़ें, बदलें या हटाएँ। बदलाव फ़ॉर्म में भी दिखेंगे।", "સભ્ય માટે લોગિન બનાવો. ભૂમિકા પસંદ કરો —":"सदस्य के लिए लॉगिन बनाएँ। भूमिका चुनें —", "(મોબાઇલથી લોગિન),":"(मोबाइल लॉगिन),", "ઓડિટર":"ऑडिटर", "(ફક્ત પોતાનો હિસાબ જોવો અને પ્રિન્ટ; લોન મંજૂરી કે ફેરફાર નહીં),":"(केवल अपना हिसाब देखें और प्रिंट करें; ऋण मंज़ूरी या बदलाव नहीं),", "ખજાનચી":"कोषाध्यक्ष", "પ્રમુખ":"अध्यक्ष", ". જે ભૂમિકા ન હોય તે “ભૂમિકા પરવાનગી” માં બંધ કરી શકાય.":". अनावश्यक भूमिकाएँ भूमिका अनुमतियों में बंद की जा सकती हैं।", "ઓડિટર (જુએ)":"ऑडिटर (केवल देखें)",
    "Supabase anon key browserમાં જાહેર હોય છે. ખાનગી ledger માટે unrestricted":"Supabase anon key ब्राउज़र में सार्वजनिक होती है। निजी खाते-बही के लिए unrestricted", "policy ન બનાવો. આ એપમાં Supabase Auth નથી; ખાનગી sync માટે My Server + ACCESS_TOKEN વાપરો અથવા યોગ્ય Supabase Auth/RLS ગોઠવો.":"नीति न बनाएँ। इस ऐप में Supabase Auth नहीं है। निजी सिंक के लिए My Server + ACCESS_TOKEN का उपयोग करें या Supabase Auth/RLS सही तरह सेट करें।", "Unique ID (કોઈ પણ string) — આ key થી તમારો data row ઓળખાશે. બધા devices પર same key રાખો.":"Unique ID (कोई भी string) — इससे आपकी डेटा पंक्ति पहचानी जाती है। सभी डिवाइस पर एक ही key रखें।", "નિષ્ક્રિય":"निष्क्रिय", "ક્યારેય નહીં":"कभी नहीं", "હજી કોઈ સિંક થયું નથી.":"अभी तक सिंक नहीं हुआ है।", "એન્ટ્રી યાદી — ડિફૉલ્ટ દૃશ્ય":"प्रविष्टि सूची — डिफ़ॉल्ट दृश्य", "સભ્યના નામ પર ક્લિક કરતાં શું થાય તે અહીંથી ગોઠવો. પસંદગી આ ડિવાઇસમાં સેવ થશે; ક્લાઉડ સિંક ચાલુ હોય તો બીજા ડિવાઇસમાં પણ લાગુ થશે. એન્ટ્રી યાદીના ટાઇટલ “Entries” ની બાજુમાં આપેલા":"सदस्य के नाम पर क्लिक करने पर क्या हो, यहाँ चुनें। विकल्प इस डिवाइस पर सहेजा जाएगा और क्लाउड सिंक चालू होने पर अन्य डिवाइस पर भी लागू होगा। Entries शीर्षक के पास दिया टॉगल", "સભ્ય મુજબ / બધી એન્ટ્રી":"सदस्य के अनुसार / सभी प्रविष्टियाँ", "ટૉગલથી ગમે ત્યારે તાત્કાલિક બદલી શકાય છે.":"से इसे कभी भी तुरंत बदला जा सकता है।", "નામ પર ક્લિક → કેટેગરી મુજબ expand":"नाम पर क्लिक → श्रेणी के अनुसार खोलें", "હાલનું વર્તન — ડિફૉલ્ટ આ જ રહેશે":"मौजूदा व्यवहार — यही डिफ़ॉल्ट रहेगा", "ફ્લેટ યાદી (બધી એન્ટ્રી એક સાથે)":"सपाट सूची (सभी प्रविष्टियाँ साथ)", "કોઈ જૂથ નહીં — એન્ટ્રી પર ક્લિક કરતાં જ સંપૂર્ણ વિગત ખુલશે":"कोई समूह नहीं — प्रविष्टि पर क्लिक करते ही पूरा विवरण खुलेगा", "નામ પર ક્લિક → મેનુ બતાવો":"नाम पर क्लिक → मेन्यू दिखाएँ", "expand · ફ્લેટ યાદી · પાસબુક · ફિલ્ટર · નામ સુધારો · રસીદ શેર":"खोलें · सपाट सूची · पासबुक · फ़िल्टर · नाम बदलें · रसीद साझा करें", "નામ પર ક્લિક → સભ્ય પાસબુક પેજ":"नाम पर क्लिक → सदस्य पासबुक खोलें", "breadcrumb + “પાછળ” બટન સાથે ફક્ત એ સભ્યની એન્ટ્રી":"ब्रेडक्रंब और पीछे बटन के साथ केवल उस सदस्य की प्रविष्टियाँ दिखाएँ", "કંઈ ન કરો (ક્લિક ડિસેબલ કરો)":"कुछ न करें (क्लिक बंद करें)", "મૂળ મોડી યાદી માટે ઉપયોગી":"पुरानी धीमी सूची के लिए उपयोगी", "સેટિંગ સેવ કરો":"सेटिंग सहेजें",
    ") કે CSV ફાઇલમાંથી ઘણી એન્ટ્રી એકસાથે ઉમેરો. કોલમ ક્રમ ગમે તે હોય —":") या CSV फ़ाइल से कई प्रविष्टियाँ एक साथ जोड़ें। कॉलम किसी भी क्रम में हो सकते हैं —", "હોય તો ચાલશે (પ્રકાર, ખાતું, નોંધ વૈકલ્પિક). નવા સભ્ય/કેટેગરી જાતે બની જશે.":"भी चलेगा (प्रकार, खाता और टिप्पणी वैकल्पिक हैं)। नए सदस्य/श्रेणी अपने-आप बनेंगे।", "/ date — 2026-10-25, 25/10/2026, 25-10-2026 (એક્સેલની તારીખ પણ ચાલે)":"/ date — 2026-10-25, 25/10/2026, 25-10-2026 (Excel की तारीख भी मान्य)", "/ party — નામ; નવું નામ હોય તો સભ્ય જાતે બનશે":"/ party — नाम; नया नाम हो तो सदस्य अपने-आप बनेगा", "/ category — નવી હોય તો નવી બનશે":"/ category — नई श्रेणी हो तो अपने-आप बनेगी", "/ type — આવક / જાવક (ન લખો તો કેટેગરી પરથી લેવાય; ઋણ રકમ = જાવક)":"/ type — आय / व्यय (न लिखें तो श्रेणी से लिया जाएगा; ऋण राशि = व्यय)", "/ amount — ₹ ચિહ્ન કે કોમા હોય તો પણ ચાલે":"/ amount — ₹ चिह्न और कॉमा मान्य हैं", "• વૈકલ્પિક: ખાતું (Cash/Bank), ચુકવણી રીત, દસ્તાવેજ નં, નોંધ, મોબાઇલ":"• वैकल्पिक: खाता (Cash/Bank), भुगतान तरीका, दस्तावेज़ संख्या, टिप्पणी, मोबाइल", "— Entries, Module Records, Loan Forms, Messages, Parties, Categories, Custom વિભાગો and Party/Viewer logins. Admin login &amp; settings remain intact.":"— प्रविष्टियाँ, मॉड्यूल रिकॉर्ड, ऋण फ़ॉर्म, संदेश, पार्टी, श्रेणियाँ, कस्टम अनुभाग और पार्टी/दर्शक लॉगिन। एडमिन लॉगिन और सेटिंग सुरक्षित रहेंगी।", "લોન 1–15 તારીખે → આવતા મહિનાની 10 તારીખ; 16–31 તારીખે → બીજા મહિનાની 10 તારીખ. પછી દર મહિને 10 તારીખે હપ્તો. 10મી પૂરી થયા પછી 11મીથી અધૂરા હપ્તા પર 20% દંડ. બાકી હપ્તો શેડ્યૂલના અંતે ઉમેરાશે; તે પણ ચૂકે તો ફરી મૂળ આખા હપ્તાના 20% દંડ. આંશિક ચુકવણી હોય તોપણ આખા હપ્તા પર દંડ.":"महीने की 1–15 तारीख को दिए ऋण की पहली किस्त अगले महीने की 10 तारीख को और 16–31 तारीख को दिए ऋण की पहली किस्त उससे अगले महीने की 10 तारीख को देय होगी। बाद की किस्तें हर महीने की 10 तारीख को देय हैं। 10 तारीख के बाद बकाया किस्त पर 20% जुर्माना लगेगा। छूटी किस्तें अवधि के अंत में जुड़ेंगी; दोबारा चूकने पर पूरी किस्त पर फिर 20% जुर्माना लगेगा। आंशिक भुगतान से जुर्माने की गणना नहीं घटेगी।", "હિસાબ વિભાગ":"हिसाब अनुभाग", "બધા સભ્યો":"सभी सदस्य", "લોગિન ફોર્મ":"लॉगिन फ़ॉर्म", "તમારું એડમિન યુઝરનેમ લખો":"एडमिन यूज़रनेम दर्ज करें", "પાસવર્ડ લખો":"पासवर्ड दर्ज करें", "તમારું પૂરું નામ":"आपका पूरा नाम", "ગામ / શહેર":"गाँव / शहर", "ધંધો / નોકરી":"व्यवसाय / नौकरी", "ઓછામાં ઓછા 8 અક્ષર":"कम से कम 8 अक्षर", "તમારો મોબાઇલ નંબર નાખો":"अपना मोबाइल नंबर दर्ज करें", "યુઝરનેમ કે મોબાઇલ નાખો":"यूज़रनेम या मोबाइल दर्ज करें", "જવાબ લખો":"उत्तर लिखें", "એપનું વર્ઝન — અપડેટ માટે ક્લિક કરો":"ऐप संस्करण — अपडेट के लिए क्लिक करें", "મુખ્ય મેનુ":"मुख्य मेन्यू", "ઝડપી મેનુ":"त्वरित मेन्यू", "એન્ટ્રી જોવાની રીત":"प्रविष्टि देखने का तरीका", "સભ્ય મુજબ જૂથ જુઓ":"सदस्य के अनुसार समूह देखें", "બધી એન્ટ્રી એક યાદીમાં જુઓ":"सभी प्रविष्टियाँ एक सूची में देखें", "ફિલ્ટર કરેલી એન્ટ્રીઓ પ્રિન્ટ કરો":"फ़िल्टर की गई प्रविष्टियाँ प्रिंट करें", "તારીખ પ્રમાણે ગાળો પસંદ કરો":"तारीख की अवधि चुनें", "આ વિભાગ પ્રિન્ટ કરો":"यह अनुभाग प्रिंट करें", "લોન અરજીઓની યાદી પ્રિન્ટ કરો":"ऋण आवेदन सूची प्रिंट करें", "આ લોન અરજી પ્રિન્ટ કરો":"यह ऋण आवेदन प्रिंट करें", "ફોર્મની યાદી પ્રિન્ટ કરો":"फ़ॉर्म सूची प्रिंट करें", "જામીન બદલવાનું ફોર્મ પ્રિન્ટ કરો":"जमानतदार-बदलाव फ़ॉर्म प्रिंट करें", "તમારો સંદેશ લખો…":"अपना संदेश लिखें…", "રસીદ પ્રિન્ટ કરો":"रसीद प्रिंट करें", "એન્ટ્રી ફોર્મ":"प्रविष्टि फ़ॉर्म", "એન્ટ્રીની તારીખ":"प्रविष्टि की तारीख", "QR સ્કેન કરી સભ્ય પસંદ કરો":"QR स्कैन करके सदस्य चुनें", "પસંદગી બોક્સ બંધ કરો":"चयन बॉक्स बंद करें", "એ જ પાસવર્ડ ફરી લખો":"वही पासवर्ड फिर से लिखें", "પાર્ટી શોધો":"पार्टी खोजें", "શોધ ખાલી કરો":"खोज साफ़ करें", "આઇકન: fa-layer-group":"आइकन: fa-layer-group", "Font Awesome આઇકનનું નામ (દા.ત. fa-book)":"Font Awesome आइकन का नाम (जैसे fa-book)", "🔍 નામ શોધો…":"🔍 नाम खोजें…", "દા.ત. ઉધાર / ચા-પાણી / ફાઇલ ચાર્જ":"जैसे उधार / चाय-पानी / फ़ाइल शुल्क", "કોઈ નોંધ હોય તો લખો":"यदि कोई टिप्पणी हो तो लिखें", "આપોઆપ: નામ આપેલ":"अपने-आप: दिया गया नाम", "આપોઆપ: નામ વસૂલાત":"अपने-आप: वसूली का नाम", "નવો પ્રકાર ઉમેરો":"नया प्रकार जोड़ें", "પસંદ કરેલો પ્રકાર ડિલીટ કરો":"चुना हुआ प्रकार हटाएँ", "સામાન્ય વિભાગ પર રીસેટ":"सामान्य अनुभाग पर रीसेट करें", "દા.ત. બચત વિભાગ / અનુદાન વિભાગ":"जैसे बचत अनुभाग / अनुदान अनुभाग", "સભ્ય પસંદ કરો":"सदस्य चुनें", "એન્ટ્રી પર SMS":"प्रविष्टि का SMS", "Excel કે CSV ફાઇલ પસંદ કરો":"Excel या CSV फ़ाइल चुनें", "શરૂઆતની તારીખ":"शुरुआत की तारीख", "અંતિમ તારીખ":"अंतिम तारीख", "નવી પાર્ટી":"नई पार्टी", "નવી કેટેગરી":"नई श्रेणी", "વિભાગની વિગત":"अनुभाग विवरण", "વિકલ્પનું નામ":"विकल्प का नाम", "શોધ બંધ કરો":"खोज बंद करें", "હિસાબ પ્રિન્ટ કરો":"हिसाब प्रिंट करें"
  });
  DICT.hi['ચાલુ હોય તો: Pending/Rejected લોન એન્ટ્રી યાદીમાં "⏳ Pending" બેજ સાથે દેખાશે, પણ ડેશબોર્ડ, કેટેગરી સારાંશ, રિપોર્ટ અને પ્રિન્ટના કુલ સરવાળામાંથી બાકાત રહેશે. Accept થતાં જ આપોઆપ ગણાવા લાગશે.'] = 'चालू होने पर लंबित/अस्वीकृत ऋण प्रविष्टियाँ सूची में लंबित बैज के साथ दिखेंगी, लेकिन डैशबोर्ड, श्रेणी सारांश, रिपोर्ट और प्रिंट के कुल से बाहर रहेंगी। स्वीकृत होते ही अपने-आप गिनी जाएँगी।';
  DICT.gu = DICT.gu || {};
  Object.assign(DICT.gu, {
    "Ctrl K":"Ctrl K", "Backup Data":"ડેટાનો બેકઅપ", "Restore Data":"ડેટા પુનઃસ્થાપિત કરો", "Push to Cloud":"ક્લાઉડ પર મોકલો", "Pull from Cloud":"ક્લાઉડમાંથી મેળવો", "Login History":"લોગિન ઇતિહાસ", "Logout":"લોગ આઉટ", "Recent Entries":"તાજેતરની એન્ટ્રીઓ", "Entries":"એન્ટ્રીઓ", "Detailed":"વિગતવાર", "Date:":"તારીખ:", "All Dates":"બધી તારીખો", "Today":"આજે", "Yesterday":"ગઈકાલે", "Last 7 Days":"છેલ્લા 7 દિવસ", "Last 30 Days":"છેલ્લા 30 દિવસ", "This Week":"આ અઠવાડિયે", "This Month":"આ મહિને", "This Quarter":"આ ત્રિમાસિક", "This Year":"આ વર્ષે", "Last Month":"ગયા મહિને", "Last Quarter":"ગયા ત્રિમાસિકમાં", "Last Year":"ગયા વર્ષે", "This Financial Year":"આ નાણાકીય વર્ષે", "Last Financial Year":"ગયા નાણાકીય વર્ષે", "Custom":"પસંદગી મુજબ", "Cat:":"કેટેગરી:", "Party:":"સભ્ય:", "Loading summary…":"સારાંશ લોડ થઈ રહ્યો છે…", "Date Range":"તારીખની મર્યાદા", "Group By":"જૂથ પ્રમાણે", "None (List All)":"કંઈ નહીં (બધું બતાવો)", "Month":"મહિનો", "Year":"વર્ષ", "Payment Mode":"ચુકવણી પદ્ધતિ", "Type (Income/Expense)":"પ્રકાર (આવક/ખર્ચ)", "Party":"સભ્ય", "Details: Off":"વિગતો: બંધ", "Generate":"બનાવો", "Generated Report":"બનાવેલો અહેવાલ", "Share":"શેર કરો", "Reports Generator":"અહેવાલ બનાવો", "Paid":"ચૂકવેલ", "Outstanding":"બાકી", "Penalty":"દંડ", "No records yet.":"હજી કોઈ રેકોર્ડ નથી.", "New":"નવું", "Official Loan Application":"સત્તાવાર લોન અરજી", "(Click to upload)":"(અપલોડ કરવા ક્લિક કરો)", "Delete":"ડિલીટ કરો", "Save Draft":"ડ્રાફ્ટ સેવ કરો", "Submit":"રજૂ કરો", "Reject":"નામંજૂર કરો", "No history yet":"હજી ઇતિહાસ નથી", "Doc. Number":"દસ્તાવેજ નંબર", "Category & Type":"કેટેગરી અને પ્રકાર", "(Multiple lines = split entries)":"(અલગ લાઇન એટલે અલગ એન્ટ્રી)", "Add Line":"લાઇન ઉમેરો", "+Cat":"+કેટેગરી", "Total: ₹0.00":"કુલ: ₹0.00", "Account · Payment mode · Remarks":"ખાતું · ચુકવણી પદ્ધતિ · નોંધ", "Account":"ખાતું", "Remarks":"નોંધ", "Bank Transfer":"બેંક ટ્રાન્સફર", "Cheque":"ચેક", "Credit Card":"ક્રેડિટ કાર્ડ", "Debit Card":"ડેબિટ કાર્ડ", "Other":"અન્ય", "Add Entry":"એન્ટ્રી ઉમેરો", "Cancel Edit":"ફેરફાર રદ કરો", "Tip: Press":"સૂચન: દબાવો", "to close":"બંધ કરવા", "Fill all fields & submit":"બધી વિગતો ભરીને રજૂ કરો", "Accounts":"ખાતાં", "Add Party":"સભ્ય ઉમેરો", "Name *":"નામ *", "Mobile":"મોબાઇલ", "(optional)":"(વૈકલ્પિક)", "Add Category":"કેટેગરી ઉમેરો", "Module Details":"મોડ્યુલની વિગતો", "New Record":"નવો રેકોર્ડ", "Loan / Record Date *":"લોન / રેકોર્ડની તારીખ *", "First Due Date (auto)":"પ્રથમ બાકી તારીખ (આપમેળે)", "Last Due Date (auto)":"છેલ્લી બાકી તારીખ (આપમેળે)", "Last Installment Amount (auto)":"છેલ્લા હપ્તાની રકમ (આપમેળે)", "Penalty % / installment":"દંડ % / હપ્તો", "Date *":"તારીખ *", "Save Installment":"હપ્તો સેવ કરો", "Join Link QR":"જોડાવાની લિંક QR", "Type to filter…":"ફિલ્ટર કરવા લખો…", "Bill / Receipt / Voucher No.":"બિલ / રસીદ / વાઉચર નંબર", "-- Select or type party --":"-- સભ્ય પસંદ કરો અથવા લખો --", "Optional remarks…":"વૈકલ્પિક નોંધ…", "Min 4 characters":"ઓછામાં ઓછા 4 અક્ષરો", "Category Name":"કેટેગરીનું નામ", "Select party":"સભ્ય પસંદ કરો", "Auto":"આપમેળે", "Optional":"વૈકલ્પિક", "Your JSONBin.io API Key":"તમારી JSONBin.io API કી", "Your JSONBin.io Bin ID":"તમારી JSONBin.io Bin ID", "Project URL":"પ્રોજેક્ટ URL", "Anon Key":"Anon કી", "Table Name":"ટેબલનું નામ", "Sync Key":"સિંક કી", "Party *":"સભ્ય *", "This action":"આ ક્રિયા", "API Key":"API કી", "Bin ID":"Bin ID", "⬇️ accounts JSON":"⬇️ ખાતાં JSON", "→ Sign up, create bin, copy API key.":"→ સાઇન અપ કરો, bin બનાવો અને API કી કૉપી કરો.", "→ copy Project URL from Settings → API.":"→ Settings → API માંથી Project URL કૉપી કરો.", "Settings → API → Project API keys →":"Settings → API → Project API keys →"
  });
  Object.assign(DICT.hi, {
    "Ctrl K":"Ctrl K", "Backup Data":"डेटा बैकअप", "Restore Data":"डेटा पुनर्स्थापित करें", "Push to Cloud":"क्लाउड पर भेजें", "Pull from Cloud":"क्लाउड से प्राप्त करें", "Login History":"लॉगिन इतिहास", "Logout":"लॉग आउट", "Recent Entries":"हाल की प्रविष्टियाँ", "Entries":"प्रविष्टियाँ", "Detailed":"विस्तृत", "Date:":"तारीख:", "All Dates":"सभी तारीखें", "Today":"आज", "Yesterday":"कल", "Last 7 Days":"पिछले 7 दिन", "Last 30 Days":"पिछले 30 दिन", "This Week":"इस सप्ताह", "This Month":"इस महीने", "This Quarter":"इस तिमाही", "This Year":"इस वर्ष", "Last Month":"पिछले महीने", "Last Quarter":"पिछली तिमाही", "Last Year":"पिछले वर्ष", "This Financial Year":"इस वित्तीय वर्ष", "Last Financial Year":"पिछले वित्तीय वर्ष", "Custom":"कस्टम", "Cat:":"श्रेणी:", "Party:":"सदस्य:", "Loading summary…":"सारांश लोड हो रहा है…", "Date Range":"तारीख की अवधि", "Group By":"समूह के अनुसार", "None (List All)":"कोई नहीं (सभी दिखाएँ)", "Month":"महीना", "Year":"वर्ष", "Payment Mode":"भुगतान का तरीका", "Type (Income/Expense)":"प्रकार (आय/खर्च)", "Party":"सदस्य", "Details: Off":"विवरण: बंद", "Generate":"बनाएँ", "Generated Report":"बनाई गई रिपोर्ट", "Share":"साझा करें", "Reports Generator":"रिपोर्ट बनाएँ", "Paid":"भुगतान किया", "Outstanding":"बकाया", "Penalty":"जुर्माना", "No records yet.":"अभी कोई रिकॉर्ड नहीं है।", "New":"नया", "Official Loan Application":"आधिकारिक ऋण आवेदन", "(Click to upload)":"(अपलोड करने के लिए क्लिक करें)", "Delete":"हटाएँ", "Save Draft":"ड्राफ्ट सहेजें", "Submit":"जमा करें", "Reject":"अस्वीकार करें", "No history yet":"अभी कोई इतिहास नहीं है", "Doc. Number":"दस्तावेज़ संख्या", "Category & Type":"श्रेणी और प्रकार", "(Multiple lines = split entries)":"(अलग-अलग पंक्तियों से अलग प्रविष्टियाँ बनेंगी)", "Add Line":"पंक्ति जोड़ें", "+Cat":"+श्रेणी", "Total: ₹0.00":"कुल: ₹0.00", "Account · Payment mode · Remarks":"खाता · भुगतान का तरीका · टिप्पणी", "Account":"खाता", "Remarks":"टिप्पणी", "Bank Transfer":"बैंक हस्तांतरण", "Cheque":"चेक", "Credit Card":"क्रेडिट कार्ड", "Debit Card":"डेबिट कार्ड", "Other":"अन्य", "Add Entry":"प्रविष्टि जोड़ें", "Cancel Edit":"संपादन रद्द करें", "Tip: Press":"सुझाव: दबाएँ", "to close":"बंद करने के लिए", "Fill all fields & submit":"सभी विवरण भरकर जमा करें", "Accounts":"खाते", "Add Party":"सदस्य जोड़ें", "Name *":"नाम *", "Mobile":"मोबाइल", "(optional)":"(वैकल्पिक)", "Add Category":"श्रेणी जोड़ें", "Module Details":"मॉड्यूल विवरण", "New Record":"नया रिकॉर्ड", "Loan / Record Date *":"ऋण / रिकॉर्ड की तारीख *", "First Due Date (auto)":"पहली देय तारीख (स्वतः)", "Last Due Date (auto)":"अंतिम देय तारीख (स्वतः)", "Last Installment Amount (auto)":"अंतिम किस्त की राशि (स्वतः)", "Penalty % / installment":"जुर्माना % / किस्त", "Date *":"तारीख *", "Save Installment":"किस्त सहेजें", "Join Link QR":"जुड़ने का लिंक QR", "Type to filter…":"फ़िल्टर करने के लिए लिखें…", "Bill / Receipt / Voucher No.":"बिल / रसीद / वाउचर संख्या", "-- Select or type party --":"-- सदस्य चुनें या लिखें --", "Optional remarks…":"वैकल्पिक टिप्पणी…", "Min 4 characters":"कम से कम 4 अक्षर", "Category Name":"श्रेणी का नाम", "Select party":"सदस्य चुनें", "Auto":"स्वतः", "Optional":"वैकल्पिक", "Your JSONBin.io API Key":"आपकी JSONBin.io API कुंजी", "Your JSONBin.io Bin ID":"आपकी JSONBin.io Bin ID", "Project URL":"प्रोजेक्ट URL", "Anon Key":"Anon कुंजी", "Table Name":"टेबल का नाम", "Sync Key":"सिंक कुंजी", "Party *":"सदस्य *", "This action":"यह कार्रवाई", "API Key":"API कुंजी", "Bin ID":"Bin ID", "⬇️ accounts JSON":"⬇️ खाते JSON", "→ Sign up, create bin, copy API key.":"→ साइन अप करें, bin बनाएँ और API कुंजी कॉपी करें।", "→ copy Project URL from Settings → API.":"→ Settings → API से Project URL कॉपी करें।", "Settings → API → Project API keys →":"Settings → API → Project API keys →"
  });
  Object.assign(DICT.gu, {
    "Close settings":"સેટિંગ્સ બંધ કરો", "Settings → API → Project API keys →":"સેટિંગ્સ → API → પ્રોજેક્ટ API કીઓ →", "→ copy Project URL from Settings → API.":"→ સેટિંગ્સ → API માંથી પ્રોજેક્ટ URL કૉપી કરો."
  });
  Object.assign(DICT.hi, {
    "Close settings":"सेटिंग बंद करें", "Settings → API → Project API keys →":"सेटिंग → API → प्रोजेक्ट API कुंजियाँ →", "→ copy Project URL from Settings → API.":"→ सेटिंग → API से प्रोजेक्ट URL कॉपी करें।"
  });
  Object.assign(DICT.en, {
    "— Entries, Module Records, Loan Forms, Messages, Parties, Categories, Custom વિભાગો and Party/Viewer logins. Admin login & settings remain intact.":"— Entries, module records, loan forms, messages, parties, categories, and custom sections. Party/Viewer logins will also be deleted. Admin login and settings will remain intact."
  });
  Object.assign(DICT.gu, {
    "— Entries, Module Records, Loan Forms, Messages, Parties, Categories, Custom વિભાગો and Party/Viewer logins. Admin login & settings remain intact.":"— एन्ट्रीओ, मोड्युल रेकोर्ड, लोन फोर्म, संदेशा, सभ्यो, केटेगरी अने कस्टम विभागो तथा पार्टी/व्यूअर लोगिन डिलीट थशे. एडमिन लोगिन अने सेटिंग्स यथावत रहेशे."
  });
  Object.assign(DICT.hi, {
    "— Entries, Module Records, Loan Forms, Messages, Parties, Categories, Custom વિભાગો and Party/Viewer logins. Admin login & settings remain intact.":"— प्रविष्टियाँ, मॉड्यूल रिकॉर्ड, ऋण फ़ॉर्म, संदेश, पार्टी, श्रेणियाँ और कस्टम अनुभाग तथा पार्टी/व्यूअर लॉगिन हटेंगे। एडमिन लॉगिन और सेटिंग्स सुरक्षित रहेंगे।"
  });
  Object.assign(DICT.gu, {
    "form":"ફોર્મ", "Form":"ફોર્મ", "updated":"અપડેટ થયું", "Updated":"અપડેટ થયું", "already":"પહેલેથી", "Already":"પહેલેથી", "selected":"પસંદ કરેલું", "Selected":"પસંદ કરેલું", "slot":"જગ્યા", "Slot":"જગ્યા", "Accept":"મંજૂર કરો", "Accepted":"મંજૂર", "accepted":"મંજૂર", "Pending":"બાકી", "Rejected":"નામંજૂર", "Server":"સર્વર", "server":"સર્વર", "Cloud":"ક્લાઉડ", "cloud":"ક્લાઉડ", "Data":"ડેટા", "data":"ડેટા", "Saved":"સેવ થયું", "saved":"સેવ થયું", "Sent":"મોકલાયું", "sent":"મોકલાયું", "Active":"ચાલુ", "active":"ચાલુ", "Record":"રેકોર્ડ", "record":"રેકોર્ડ", "Available":"ઉપલબ્ધ", "Library":"લાઇબ્રેરી", "loaded":"લોડ થયું", "Reason":"કારણ", "reason":"કારણ", "New password for":"આ માટે નવો પાસવર્ડ", "Already selected in slot":"આ સ્થાનમાં પહેલેથી પસંદ કરેલું છે", "📩 SMS sent to":"📩 SMS મોકલ્યો:", "✅ Loan form updated":"✅ લોન ફોર્મ અપડેટ થયું", "✅ Submitted · Pending":"✅ રજૂ થયું · બાકી", "✅ Updated · Pending":"✅ અપડેટ થયું · બાકી", "Reject કારણ (Optional):":"नामंजूर करवानुं कारण (वैकल्पिक):"
  });
  Object.assign(DICT.hi, {
    "form":"फ़ॉर्म", "Form":"फ़ॉर्म", "updated":"अपडेट हुआ", "Updated":"अपडेट हुआ", "already":"पहले से", "Already":"पहले से", "selected":"चुना गया", "Selected":"चुना गया", "slot":"स्थान", "Slot":"स्थान", "Accept":"स्वीकार करें", "Accepted":"स्वीकृत", "accepted":"स्वीकृत", "Pending":"लंबित", "Rejected":"अस्वीकृत", "Server":"सर्वर", "server":"सर्वर", "Cloud":"क्लाउड", "cloud":"क्लाउड", "Data":"डेटा", "data":"डेटा", "Saved":"सहेजा गया", "saved":"सहेजा गया", "Sent":"भेजा गया", "sent":"भेजा गया", "Active":"चालू", "active":"चालू", "Record":"रिकॉर्ड", "record":"रिकॉर्ड", "Available":"उपलब्ध", "Library":"लाइब्रेरी", "loaded":"लोड हुआ", "Reason":"कारण", "reason":"कारण", "New password for":"इसके लिए नया पासवर्ड", "Already selected in slot":"इस स्थान में पहले से चुना गया है", "📩 SMS sent to":"📩 SMS भेजा गया:", "✅ Loan form updated":"✅ ऋण फ़ॉर्म अपडेट हुआ", "✅ Submitted · Pending":"✅ जमा हुआ · लंबित", "✅ Updated · Pending":"✅ अपडेट हुआ · लंबित", "Reject કારણ (Optional):":"अस्वीकार करने का कारण (वैकल्पिक):"
  });
  Object.assign(DICT.en, {
    "⚠️ સંદેશ મોકલાયો નથી — admin અને party વચ્ચે સંદેશ માટે Cloud Sync ગોઠવી Auto Sync ચાલુ કરો":"⚠️ Message not sent — configure Cloud Sync and enable Auto Sync to message between admin and party",
    "❌ સંદેશ સચવાયો નથી — સ્ટોરેજ તપાસો":"❌ Message could not be saved — check device storage",
    "❌ સંદેશ મોકલાયો નથી — Cloud Sync નિષ્ફળ ગયું. ફરી પ્રયાસ કરો":"❌ Message not sent — Cloud Sync failed. Please try again",
    "❌ નિર્ણયની સંદેશ સૂચના સચવાઈ નથી — સ્ટોરેજ તપાસો":"❌ Loan decision notice could not be saved — check device storage",
    "⚠️ નિર્ણયની સૂચના ક્લાઉડ સુધી મોકલાઈ નથી — Cloud Sync ગોઠવો":"⚠️ Loan decision notice was not sent to the cloud — configure Cloud Sync",
    "⚠️ નિર્ણયની સૂચના ક્લાઉડ સુધી મોકલાઈ નથી — Cloud Sync તપાસો":"⚠️ Loan decision notice did not reach the cloud — check Cloud Sync"
  });
  Object.assign(DICT.hi, {
    "⚠️ સંદેશ મોકલાયો નથી — admin અને party વચ્ચે સંદેશ માટે Cloud Sync ગોઠવી Auto Sync ચાલુ કરો":"⚠️ संदेश नहीं भेजा गया — admin और party के बीच संदेश के लिए Cloud Sync सेट करें और Auto Sync चालू करें",
    "❌ સંદેશ સચવાયો નથી — સ્ટોરેજ તપાસો":"❌ संदेश सहेजा नहीं जा सका — डिवाइस का स्टोरेज जाँचें",
    "❌ સંદેશ મોકલાયો નથી — Cloud Sync નિષ્ફળ ગયું. ફરી પ્રયાસ કરો":"❌ संदेश नहीं भेजा गया — Cloud Sync विफल हुआ। कृपया फिर कोशिश करें",
    "❌ નિર્ણયની સંદેશ સૂચના સચવાઈ નથી — સ્ટોરેજ તપાસો":"❌ ऋण निर्णय सूचना सहेजी नहीं जा सकी — डिवाइस का स्टोरेज जाँचें",
    "⚠️ નિર્ણયની સૂચના ક્લાઉડ સુધી મોકલાઈ નથી — Cloud Sync ગોઠવો":"⚠️ ऋण निर्णय सूचना क्लाउड पर नहीं भेजी गई — Cloud Sync सेट करें",
    "⚠️ નિર્ણયની સૂચના ક્લાઉડ સુધી મોકલાઈ નથી — Cloud Sync તપાસો":"⚠️ ऋण निर्णय सूचना क्लाउड तक नहीं पहुँची — Cloud Sync जाँचें"
  });
  Object.assign(DICT.en, {
    "વાતચીતો":"Conversations", "પાર્ટીઓ":"Parties", "ન વાંચેલા":"unread", "ન વાંચેલા સંદેશા":"unread messages",
    "તમે":"You", "હજી કોઈ સંદેશ નથી":"No messages yet", "હજી કોઈ પાર્ટી નથી":"No parties yet",
    "પાર્ટી પસંદ કરો":"Select a party", "વાતચીત જોવા પાર્ટી પસંદ કરો":"Select a party to view the conversation",
    "સભ્ય જોડાયેલો નથી":"No member linked", "વાતચીત ઉપલબ્ધ નથી":"Conversation unavailable",
    "એડમિન સાથેની વાતચીત":"Conversation with admin", "પાર્ટી સાથેની વાતચીત":"Conversation with party",
    "નામ વગરની પાર્ટી":"Unnamed party", "વાતચીતોની યાદી પર પાછા જાઓ":"Back to conversations", "વાતચીત":"Conversation"
  });
  Object.assign(DICT.hi, {
    "વાતચીતો":"बातचीत", "પાર્ટીઓ":"पार्टी", "ન વાંચેલા":"अपठित", "ન વાંચેલા સંદેશા":"अपठित संदेश",
    "તમે":"आप", "હજી કોઈ સંદેશ નથી":"अभी कोई संदेश नहीं", "હજી કોઈ પાર્ટી નથી":"अभी कोई पार्टी नहीं",
    "પાર્ટી પસંદ કરો":"पार्टी चुनें", "વાતચીત જોવા પાર્ટી પસંદ કરો":"बातचीत देखने के लिए पार्टी चुनें",
    "સભ્ય જોડાયેલો નથી":"कोई सदस्य जुड़ा नहीं है", "વાતચીત ઉપલબ્ધ નથી":"बातचीत उपलब्ध नहीं है",
    "એડમિન સાથેની વાતચીત":"एडमिन के साथ बातचीत", "પાર્ટી સાથેની વાતચીત":"पार्टी के साथ बातचीत",
    "નામ વગરની પાર્ટી":"बिना नाम की पार्टी", "વાતચીતોની યાદી પર પાછા જાઓ":"बातचीतों पर वापस जाएँ", "વાતચીત":"बातचीत"
  });
  Object.assign(DICT.en, {
    "Supabase Project URL. તમારી public key અહીં છે; તે publishable key છે.": "Supabase Project URL. The public key is prefilled.",
    "Browserમાં ફક્ત publishable key વાપરો. Secret/service-role key અહીં ક્યારેય ન નાખો.": "Use only a publishable key in the browser. Never enter a secret/service-role key here.",
    "તમારા aym_organizations રેકોર્ડની UUID. બધા Admin devices પર એક જ UUID રાખો.": "UUID of your aym_organizations record. Use the same UUID on every Admin device.",
    "આ Supabase Auth accountને આ organizationમાં active admin membership હોવી જરૂરી છે.": "This Supabase Auth account must have active admin membership in this organization.",
    "આ password ફક્ત Sign in દબાવતી વખતે વપરાય છે; એપ તેને સેવ કરતી નથી.": "This password is used only when you sign in; the app does not save it.",
    "સાઇન ઇન થયા પછી એપ organization membership ચકાસશે.": "After sign-in, the app checks your organization membership.",
    "આ Starterમાં full ledger snapshot ફક્ત Admin role sync કરી શકે છે. Partyને આખા ledgerની પરવાનગી મળતી નથી.": "Only an Admin can sync the full ledger snapshot. Party accounts cannot access the full ledger.",
    "Supabaseમાં સાઇન ઇન": "Sign in to Supabase", "સાઇન આઉટ": "Sign out",
    "જોડાયેલ — active Admin membership ચકાસાઈ.": "Connected — active Admin membership verified.",
    "સેવ થયેલું Supabase session ચકાસી રહ્યા છીએ…": "Checking the saved Supabase session…",
    "Supabase Admin સાઇન આઉટ થયું.": "Supabase Admin signed out.",
    "Supabase Authમાં સાઇન ઇન અને membership ચકાસી રહ્યા છીએ…": "Signing in to Supabase Auth and checking membership…",
    "Project URL, publishable key, સાચી Organization UUID, email અને password ભરો.": "Enter the Project URL, publishable key, valid Organization UUID, email, and password.",
    "Supabase session ચકાસી શકાયું નહીં. ફરી સાઇન ઇન કરો.": "Could not verify the Supabase session. Sign in again.",
    "સુપાબેઝ પ્રોજેક્ટ URL": "Supabase Project URL", "પ્રકાશિત કી": "Publishable key",
    "સંસ્થા UUID": "Organization UUID", "સુપાબેઝ એડમિન ઇમેલ": "Supabase Admin email",
    "સુપાબેઝ એડમિન પાસવર્ડ": "Supabase Admin password"
  });
  Object.assign(DICT.hi, {
    "Supabase Project URL. તમારી public key અહીં છે; તે publishable key છે.": "Supabase Project URL. Public key पहले से भरी हुई है।",
    "Browserમાં ફક્ત publishable key વાપરો. Secret/service-role key અહીં ક્યારેય ન નાખો.": "Browser में केवल publishable key इस्तेमाल करें। यहाँ secret/service-role key कभी न डालें।",
    "તમારા aym_organizations રેકોર્ડની UUID. બધા Admin devices પર એક જ UUID રાખો.": "आपके aym_organizations रिकॉर्ड की UUID। सभी Admin डिवाइस पर यही UUID रखें।",
    "આ Supabase Auth accountને આ organizationમાં active admin membership હોવી જરૂરી છે.": "इस Supabase Auth खाते की इस organization में active admin membership होनी चाहिए।",
    "આ password ફક્ત Sign in દબાવતી વખતે વપરાય છે; એપ તેને સેવ કરતી નથી.": "यह password केवल sign in करते समय उपयोग होता है; ऐप इसे सहेजता नहीं है।",
    "સાઇન ઇન થયા પછી એપ organization membership ચકાસશે.": "साइन in के बाद ऐप आपकी organization membership जाँचेगा।",
    "આ Starterમાં full ledger snapshot ફક્ત Admin role sync કરી શકે છે. Partyને આખા ledgerની પરવાનગી મળતી નથી.": "इस Starter में पूरा ledger snapshot केवल Admin sync कर सकता है। Party खातों को पूरे ledger की पहुँच नहीं है।",
    "Supabaseમાં સાઇન ઇન": "Supabase में साइन इन", "સાઇન આઉટ": "साइन आउट",
    "જોડાયેલ — active Admin membership ચકાસાઈ.": "जुड़ा हुआ — active Admin membership सत्यापित।",
    "સેવ થયેલું Supabase session ચકાસી રહ્યા છીએ…": "सहेजे गए Supabase session की जाँच हो रही है…",
    "Supabase Admin સાઇન આઉટ થયું.": "Supabase Admin साइन आउट हुआ।",
    "Supabase Authમાં સાઇન ઇન અને membership ચકાસી રહ્યા છીએ…": "Supabase Auth में साइन इन और membership जाँची जा रही है…",
    "Project URL, publishable key, સાચી Organization UUID, email અને password ભરો.": "Project URL, publishable key, सही Organization UUID, email और password भरें।",
    "Supabase session ચકાસી શકાયું નહીં. ફરી સાઇન ઇન કરો.": "Supabase session सत्यापित नहीं हुआ। फिर से साइन इन करें।",
    "સુપાબેઝ પ્રોજેક્ટ URL": "Supabase Project URL", "પ્રકાશિત કી": "Publishable key",
    "સંસ્થા UUID": "Organization UUID", "સુપાબેઝ એડમિન ઇમેલ": "Supabase Admin email",
    "સુપાબેઝ એડમિન પાસવર્ડ": "Supabase Admin password"
  });

  /* ભાષા આવરણ પાસ (i18n coverage): UI labels that were hardcoded in Gujarati and
     had no dictionary entry, so English/Hindi mode still showed Gujarati. Covers ledger
     columns, buttons, settings cards, cloud sync, party portal, guarantor forms and toasts. */
  Object.assign(DICT.en, {
    "કુલ": "Total", "લોનનો હિસાબ": "Loan ledger", "વિતરણનો હિસાબ": "Distribution ledger", "સિંક થયું": "Synced",
    "લોન ફોર્મ": "Loan form", "વિતરણ": "Distribution", "સભ્ય ફી": "Member fee", "નિષ્ફળ": "Failed",
    "ચુકવણી": "Payment", "લોન દંડ": "Loan penalty", "જમા": "Credit", "બંધ": "Closed",
    "ક્રમ": "Order", "આપેલ": "Given", "વસૂલાત": "Collection", "કુલ આપેલ": "Total given",
    "કુલ વસૂલ": "Total collected", "વિતરણની વિગત": "Distribution detail", "તૈયાર": "Ready", "દંડ બાકી": "Penalty due",
    "અપડેટ કરો": "Update", "વાઉચર નં.": "Voucher no.", "કાર્યક્રમ": "Programme", "લોનની વિગત": "Loan detail",
    "સંપાદિત કરો": "Edit", "વિગત + ઇમેલ": "Details + email", "થોડી વાર": "some time", "રસીદ": "Receipt",
    "સુધી": "to", "ઓર્ફન": "Orphan", "સુધારો": "Correction", "દૂર કરો": "Remove",
    "ઇમેલ OTP": "Email OTP", "લાવાય છે…": "Loading…", "સભ્ય શોધો": "Search member", "મોકલાય છે…": "Sending…",
    "સભ્યની સહી": "Member signature", "સેટિંગ બંધ કરો": "Close settings", "આપવાની કેટેગરી": "Given category", "વસૂલાતની કેટેગરી": "Recovery category",
    "એકાઉન્ટ મળ્યું નથી.": "Account not found.", "હપ્તામાં આપવાનું છે?": "Given in instalments?", "બંને પાસવર્ડ મળતા નથી.": "The two passwords do not match.", "હા": "Yes",
    "ના": "No", "રીત": "Mode", "સાફ": "Clear", "ઓળખ": "Identity",
    "પૂરા": "Complete", "હપ્તો": "Instalment", "વાઉચર": "Voucher", "એડમિન": "Admin",
    "તપાસો": "Check", "પાર્ટી": "Party", "ઇતિહાસ": "History", "કુલ રકમ": "Total amount",
    "ચકાસનાર": "Verifier", "લોન અરજી": "Loan application", "દસ્તાવેજ": "Document", "નંબર નથી": "No number",
    "લોનવસૂલાત": "Loan collection", "અજાણી ભૂલ": "Unknown error", "ધ્યાન આપો": "Please note", "દંડની નોંધ": "Penalty note",
    "હપ્તો બાકી": "Instalment due", "તૈયાર કરનાર": "Prepared by", "ચુકવણી ઉમેરો": "Add payment", "ચુકવણીની રીત": "Payment mode",
    "વસૂલાત (આવક)": "Collection (income)", "OTP ચકાસણી નિષ્ફળ": "OTP verification failed", "એન્ટ્રીમાં સુધારો": "Edit entry", "પહેલી હપ્તાની તારીખ": "First instalment date",
    "પાર્ટી પાસવર્ડથી લોગિન": "Party password login", "Supabaseમાંથી Sign out થયું.": "Signed out of Supabase.", "તમારો નોંધાયેલ મોબાઇલ લખો": "Enter your registered mobile number", "અમો બંને જામીનદારોએ અન્સાર યુવા મંડળની લોનની શરતો વાંચીને સમજીને લોન લેનારના જામીન થઈએ છીએ": "We, the two guarantors, have read and understood the loan conditions of Ansar Yuva Mandal and stood as guarantors for the borrower.",
    "ભૂલ": "Error", "જૂન": "June", "નવે": "Nov", "નથી": "not",
    "ફોટો": "Photo", "યુઝર": "User", "ઉધાર": "Borrowed", "ડિસે": "Dec",
    "પૈસા": "Money", "ઇમેલ": "Email", "આંશિક": "Partial", "માર્ચ": "March",
    "જુલાઈ": "July", "ઓગસ્ટ": "August", "ઓક્ટો": "Oct", "ડિલીટ": "Delete",
    "પગલું": "Step", "સભ્યફી": "Member fee", "જાન્યુ": "Jan", "ફેબ્રુ": "Feb",
    "એપ્રિલ": "April", "રૂપિયા": "Rupees", "ફિલ્ટર": "Filter", "ચકાસણી": "Verification",
    "કુલ આવક": "Total income", "વેરિફાઇડ": "Verified", "ઇમેલ નથી": "No email", "મદદ જોઈએ?": "Need help?",
    "લોગિન નથી": "Not logged in", "કનેક્ટ કરો": "Connect", "પૂર્ણ થયેલ": "Completed", "મળ્યું નથી": "Not found",
    "ચુકવણી રીત": "Payment mode", "ડાઉનલોડ કરો": "Download", "દસ્તાવેજ નં": "Document no.", "પહેલી તારીખ": "First date",
    "છેલ્લી તારીખ": "Last date", "કુલ રેકોર્ડ": "Total records", "પાસવર્ડ લખો": "Enter the password", "સિંક થાય છે…": "Syncing…",
    "હપ્તો ચૂકવેલ": "Instalment paid", "જામીનદાર નં.": "Guarantor no.", "લોન/લોન આપેલ": "Loan / loan given", "હિસાબની વિગત": "Ledger detail",
    "કોઈ નોંધ નથી": "No note", "OTP થી લોગિન": "Login with OTP", "જૂનો પાસવર્ડ": "Old password", "બેકઅપ ડાઉનલોડ": "Download backup",
    "વિતરણની તારીખ": "Distribution date", "સામાન્ય વિભાગ": "General section", "આપવાની (જાવક)": "To give (debit)", "ફરી પ્રયાસ કરો": "Try again",
    "પાર્ટી પાસવર્ડ": "Party password", "સામાન્ય ચુકવણી": "General payment", "એન્ટ્રી ઉમેરાઈ": "Entry added", "નોંધાયેલ મોબાઇલ": "Registered mobile",
    "પાર્ટીઓની વાતચીત": "Party chats", "પાસવર્ડ ખોટો છે.": "Wrong password.", "ઇમેલ સાચો નથી.": "Email is not correct.", "પિતાનું નામ લખો.": "Enter the father's name.",
    "યોગ્ય ઇમેલ નાખો.": "Enter a valid email.", "સરનામું લખો.": "Enter the address.", "નવું વર્ઝન ઉપલબ્ધ": "New version available", "સંદેશા ખાલી કર્યા": "Messages cleared",
    "ફાઇલ ખૂલી શકી નહીં": "Could not open the file", "પાર્ટી રજિસ્ટ્રેશન": "Party registration", "પાર્ટી ખાતું બનાવો": "Create party account", "બધા પાર્ટી માટે એપ QR": "App QR for all parties",
    "આ એન્ટ્રી ડિલીટ કરવી?": "Delete this entry?", "વિતરણની કોઈ નોંધ નથી.": "No distribution note yet.", "અપડેટ કરવા એપ ફરી ખોલો.": "Reopen the app to update.", "Supabase કનેક્શન નિષ્ફળ": "Supabase connection failed",
    "તમારો Party પાસવર્ડ લખો": "Enter your party password", "હપ્તાવાળું વિતરણ ચાલુ છે": "Instalment distribution is active", "બંને કોડ મોકલાઈ રહ્યા છે…": "Both codes are being sent…", "ઇમેલ OTP મોકલી શકાયો નહીં": "Email OTP could not be sent",
    "હજુ સભ્ય ફીની કોઈ નોંધ નથી.": "No member-fee entries yet.", "⚠️ વસૂલાતની કેટેગરી મળી નથી": "⚠️ Recovery category not found", "આ ફિલ્ટરમાં કોઈ રેકોર્ડ નથી.": "No records in this filter.", "🔒 એન્ટ્રી ઉમેરવાનો અધિકાર નથી": "🔒 You have no rights to add entries",
    "યોગ્ય 10 અંકનો મોબાઇલ નંબર નાખો.": "Enter a valid 10-digit mobile number.", "ઓછામાં ઓછા 6 અક્ષરનો પાસવર્ડ રાખો.": "Use a password of at least 6 characters.", "ખાલી રાખો — Admin sign-in પછી આપમેળે મળશે": "Leave empty — it is filled after Admin sign-in", "કેટેગરી અને પ્રકાર (એક લાઇન = એક એન્ટ્રી)": "Categories and types (one line = one entry)",
    "⚠️ પહેલાં Cloud providerની ગોઠવણી પૂર્ણ કરો": "⚠️ First finish the Cloud provider setup", "⚠️ પસંદ કરેલો પ્રકાર બીજા વિભાગ સાથે જોડાયેલો છે": "⚠️ The selected type is linked to another section", "✅ પાસવર્ડ બદલાઈ ગયો — હવે નવા પાસવર્ડ થી લોગિન કરો": "✅ Password changed — log in with the new password", "હોમ સ્ક્રીન પર આઇકોન મુકાશે — ઇન્ટરનેટ વગર પણ ચાલશે.": "The icon is added to your home screen — it works without internet too.",
    "વિતરણ વિભાગ": "Distribution section", "એ જ પાસવર્ડ ફરી": "The same password again", "સેટિંગ શોધો…": "Find a setting…", "🏦 લોન ફોર્મ": "🏦 Loan form",
    "🔄 ડિફોલ્ટ પર": "🔄 Back to default", "🔒 પહેલા લૉગિન કરો": "🔒 Sign in first", "📲 એપ ઇન્સ્ટોલ કરો": "📲 Install the app", "✅ સ્વાગત છે": "Welcome",
    "સ્વાગત છે": "Welcome", "8 અંકનો કોડ": "8-digit code", "નવું વર્ઝન": "New version", "ઉપલબ્ધ": "Available",
    "પોતાનું પાસવર્ડ બદલો": "Change your own password", "પાસવર્ડ ફરી": "Password again", "પહેલેથી": "already", "કુલ વર્ગ": "Total groups",
    "પસંદ કરેલું": "Selected", "કેટેગરી ઉમેરો": "Add a category", "દંડ % / હપ્તો": "Penalty % / instalment", "સાઇન ઇન": "Sign in",
    "સાઇન આઉટ થયું": "Signed out", "ક્લાઉડ પર મોકલો": "Send to cloud", "ક્લાઉડમાંથી મેળવો": "Get from cloud", "આ જ સભ્ય, તારીખ અને રકમ": "the same member, date and amount",
    "આ કેટેગરી": "this category", "બની ગયો": "created", "પાસવર્ડ બદલો": "Change password", "સુરક્ષા પ્રશ્નો": "Security questions",
    "પ્રશ્ન": "Question", "જવાબ": "Answer", "સુરક્ષા જવાબો": "Security answers", "લોગિન પાસવર્ડ": "Login password",
    "નવો એડમિન": "New admin", "એડમિનને ફોન": "Admin phone", "જામીનદાર બદલો": "Change guarantor", "જામીનદાર ઉમેરો": "Add guarantor",
    "જામીનદાર દૂર કરો": "Remove guarantor", "ચેકબોક્સ પર ક્લિક કરો. પછી તે નંબર માટે નવા જામીનદારની વિગત ઓટો દેખાશે.": "Tick the checkbox — the new guarantor details for that number then appear automatically.", "સત્તાવાર લોન અરજી": "Official loan application", "ડિલીટ કરો": "Delete",
    "GitHub વધારાનો બેકઅપ": "GitHub extra backup", "નવું વર્ઝન મળ્યું": "New version found", "એપનું વર્ઝન": "App version", "સ્ટોરેજ": "Storage",
    "સંદેશ": "Message", "નવો સંદેશ": "New message", "પૂછપરછ": "Request", "નવી એન્ટ્રી ઉમેરો": "Add a new entry",
    "વર્ગ": "Group", "સેવ થયું": "Saved", "મોકલાયું": "Sent", "અપડેટ થયું": "Updated",
    "ડિલીટ થયું": "Deleted"
  });
  Object.assign(DICT.hi, {
    "કુલ": "कुल", "લોનનો હિસાબ": "ऋण खाता", "વિતરણનો હિસાબ": "वितरण खाता", "સિંક થયું": "सिंक हुआ",
    "લોન ફોર્મ": "ऋण फ़ॉर्म", "વિતરણ": "वितरण", "સભ્ય ફી": "सदस्य शुल्क", "નિષ્ફળ": "विफल",
    "ચુકવણી": "भुगतान", "લોન દંડ": "ऋण जुर्माना", "જમા": "जमा", "બંધ": "बंद",
    "ક્રમ": "क्रम", "આપેલ": "दिया", "વસૂલાત": "वसूली", "કુલ આપેલ": "कुल दिया",
    "કુલ વસૂલ": "कुल वसूली", "વિતરણની વિગત": "वितरण विवरण", "તૈયાર": "तैयार", "દંડ બાકી": "जुर्माना बाकी",
    "અપડેટ કરો": "अपडेट करें", "વાઉચર નં.": "वॉउचर सं.", "કાર્યક્રમ": "कार्यक्रम", "લોનની વિગત": "ऋण विवरण",
    "સંપાદિત કરો": "संपादित करें", "વિગત + ઇમેલ": "विवरण + ईमेल", "થોડી વાર": "थोड़ा समय", "રસીદ": "रसीद",
    "સુધી": "तक", "ઓર્ફન": "अनाथ", "સુધારો": "सुधार", "દૂર કરો": "हटाएँ",
    "ઇમેલ OTP": "ईमेल OTP", "લાવાય છે…": "लोड हो रहा है…", "સભ્ય શોધો": "सदस्य खोजें", "મોકલાય છે…": "भेजा जा रहा है…",
    "સભ્યની સહી": "सदस्य हस्ताक्षर", "સેટિંગ બંધ કરો": "सेटिंग बंद करें", "આપવાની કેટેગરી": "देने की श्रेणी", "વસૂલાતની કેટેગરી": "वसूली की श्रेणी",
    "એકાઉન્ટ મળ્યું નથી.": "खाता नहीं मिला।", "હપ્તામાં આપવાનું છે?": "किस्तों में देना है?", "બંને પાસવર્ડ મળતા નથી.": "दोनों पासवर्ड मेल नहीं खाते।", "હા": "हाँ",
    "ના": "नहीं", "રીત": "माध्यम", "સાફ": "साफ़", "ઓળખ": "पहचान",
    "પૂરા": "पूरे", "હપ્તો": "किस्त", "વાઉચર": "वॉउचर", "એડમિન": "एडमिन",
    "તપાસો": "जाँचें", "પાર્ટી": "पार्टी", "ઇતિહાસ": "इतिहास", "કુલ રકમ": "कुल राशि",
    "ચકાસનાર": "सत्यापनकर्ता", "લોન અરજી": "ऋण आवेदन", "દસ્તાવેજ": "दस्तावेज़", "નંબર નથી": "नंबर नहीं",
    "લોનવસૂલાત": "ऋण वसूली", "અજાણી ભૂલ": "अज्ञात त्रुटि", "ધ્યાન આપો": "ध्यान दें", "દંડની નોંધ": "जुर्माना टिप्पणी",
    "હપ્તો બાકી": "किस्त बाकी", "તૈયાર કરનાર": "तैयारकर्ता", "ચુકવણી ઉમેરો": "भुगतान जोड़ें", "ચુકવણીની રીત": "भुगतान माध्यम",
    "વસૂલાત (આવક)": "वसूली (आय)", "OTP ચકાસણી નિષ્ફળ": "OTP सत्यापन विफल", "એન્ટ્રીમાં સુધારો": "एंट्री संपादित करें", "પહેલી હપ્તાની તારીખ": "पहली किस्त की तिथि",
    "પાર્ટી પાસવર્ડથી લોગિન": "पासवर्ड से लॉगिन", "Supabaseમાંથી Sign out થયું.": "Supabase से साइन आउट हुआ।", "તમારો નોંધાયેલ મોબાઇલ લખો": "अपना पंजीकृत मोबाइल नंबर डालें", "અમો બંને જામીનદારોએ અન્સાર યુવા મંડળની લોનની શરતો વાંચીને સમજીને લોન લેનારના જામીન થઈએ છીએ": "हम दोनों जमानतदारों ने अंसर युवा मंडल की ऋण शर्तें पढ़कर समझी हैं और ऋण लेने वाले के जमानदार बने हैं।",
    "ભૂલ": "त्रुटि", "જૂન": "जून", "નવે": "नवं", "નથી": "नहीं",
    "ફોટો": "फ़ोटो", "યુઝર": "यूज़र", "ઉધાર": "उधार", "ડિસે": "दिसं",
    "પૈસા": "पैसे", "ઇમેલ": "ईमेल", "આંશિક": "आंशिक", "માર્ચ": "मार्च",
    "જુલાઈ": "जुलाई", "ઓગસ્ટ": "अगस्त", "ઓક્ટો": "अक्तू", "ડિલીટ": "हटाएँ",
    "પગલું": "चरण", "સભ્યફી": "सदस्य शुल्क", "જાન્યુ": "जनव", "ફેબ્રુ": "फरव",
    "એપ્રિલ": "अप्रैल", "રૂપિયા": "रुपये", "ફિલ્ટર": "फ़िल्टर", "ચકાસણી": "सत्यापन",
    "કુલ આવક": "कुल आय", "વેરિફાઇડ": "सत्यापित", "ઇમેલ નથી": "ईमेल नहीं", "મદદ જોઈએ?": "मदद चाहिए?",
    "લોગિન નથી": "लॉगिन नहीं", "કનેક્ટ કરો": "कनेक्ट करें", "પૂર્ણ થયેલ": "पूर्ण", "મળ્યું નથી": "नहीं मिला",
    "ચુકવણી રીત": "भुगतान माध्यम", "ડાઉનલોડ કરો": "डाउनलोड करें", "દસ્તાવેજ નં": "दस्तावेज़ सं.", "પહેલી તારીખ": "पहली तिथि",
    "છેલ્લી તારીખ": "आख़िरी तिथि", "કુલ રેકોર્ડ": "कुल रिकॉर्ड", "પાસવર્ડ લખો": "पासवर्ड लिखें", "સિંક થાય છે…": "सिंक हो रहा है…",
    "હપ્તો ચૂકવેલ": "किस्त चुकाई", "જામીનદાર નં.": "जमानतदार सं.", "લોન/લોન આપેલ": "ऋण / ऋण दिया", "હિસાબની વિગત": "खाता विवरण",
    "કોઈ નોંધ નથી": "कोई टिप्पणी नहीं", "OTP થી લોગિન": "OTP से लॉगिन", "જૂનો પાસવર્ડ": "पुराना पासवर्ड", "બેકઅપ ડાઉનલોડ": "बैकअप डाउनलोड",
    "વિતરણની તારીખ": "वितरण तिथि", "સામાન્ય વિભાગ": "सामान्य अनुभाग", "આપવાની (જાવક)": "देने का (नामे)", "ફરી પ્રયાસ કરો": "फिर कोशिश करें",
    "પાર્ટી પાસવર્ડ": "पार्टी पासवर्ड", "સામાન્ય ચુકવણી": "सामान्य भुगतान", "એન્ટ્રી ઉમેરાઈ": "एंट्री जोड़ी गई", "નોંધાયેલ મોબાઇલ": "पंजीकृत मोबाइल",
    "પાર્ટીઓની વાતચીત": "पार्टी chats", "પાસવર્ડ ખોટો છે.": "पासवर्ड ग़लत है।", "ઇમેલ સાચો નથી.": "ईमेल सही नहीं है।", "પિતાનું નામ લખો.": "पिता का नाम लिखें।",
    "યોગ્ય ઇમેલ નાખો.": "सही ईमेल डालें।", "સરનામું લખો.": "पता लिखें।", "નવું વર્ઝન ઉપલબ્ધ": "नया संस्करण उपलब्ध", "સંદેશા ખાલી કર્યા": "संदेश हटाए गए",
    "ફાઇલ ખૂલી શકી નહીં": "फ़ाइल नहीं खुल सकी", "પાર્ટી રજિસ્ટ્રેશન": "पार्टी पंजीकरण", "પાર્ટી ખાતું બનાવો": "पार्टी खाता बनाएँ", "બધા પાર્ટી માટે એપ QR": "सभी पार्टी के लिए ऐप QR",
    "આ એન્ટ્રી ડિલીટ કરવી?": "यह एंट्री हटाएँ?", "વિતરણની કોઈ નોંધ નથી.": "वितरण की कोई टिप्पणी नहीं।", "અપડેટ કરવા એપ ફરી ખોલો.": "अपडेट के लिए ऐप फिर खोलें।", "Supabase કનેક્શન નિષ્ફળ": "Supabase कनेक्शन विफल",
    "તમારો Party પાસવર્ડ લખો": "अपना पार्टी पासवर्ड डालें", "હપ્તાવાળું વિતરણ ચાલુ છે": "किस्त वाला वितरण चालू है", "બંને કોડ મોકલાઈ રહ્યા છે…": "दोनों कोड भेजे जा रहे हैं…", "ઇમેલ OTP મોકલી શકાયો નહીં": "ईमेल OTP नहीं भेजा जा सका",
    "હજુ સભ્ય ફીની કોઈ નોંધ નથી.": "सदस्य शुल्क की कोई टिप्पणी नहीं।", "⚠️ વસૂલાતની કેટેગરી મળી નથી": "⚠️ वसूली श्रेणी नहीं मिली", "આ ફિલ્ટરમાં કોઈ રેકોર્ડ નથી.": "इस फ़िल्टर में कोई रिकॉर्ड नहीं।", "🔒 એન્ટ્રી ઉમેરવાનો અધિકાર નથી": "🔒 एंट्री जोड़ने की अनुमति नहीं",
    "યોગ્ય 10 અંકનો મોબાઇલ નંબર નાખો.": "सही 10 अंकों का मोबाइल नंबर डालें।", "ઓછામાં ઓછા 6 અક્ષરનો પાસવર્ડ રાખો.": "कम से कम 6 अक्षर का पासवर्ड रखें।", "ખાલી રાખો — Admin sign-in પછી આપમેળે મળશે": "खाली रखें — Admin साइन इन के बाद मिलेगा", "કેટેગરી અને પ્રકાર (એક લાઇન = એક એન્ટ્રી)": "श्रेणी और प्रकार (एक पंक्ति = एक एंट्री)",
    "⚠️ પહેલાં Cloud providerની ગોઠવણી પૂર્ણ કરો": "⚠️ पहले Cloud provider सेटअप पूरा करें", "⚠️ પસંદ કરેલો પ્રકાર બીજા વિભાગ સાથે જોડાયેલો છે": "⚠️ चुना प्रकार दूसरे अनुभाग से जुड़ा है", "✅ પાસવર્ડ બદલાઈ ગયો — હવે નવા પાસવર્ડ થી લોગિન કરો": "✅ पासवर्ड बदल गया — नए पासवर्ड से लॉगिन करें", "હોમ સ્ક્રીન પર આઇકોન મુકાશે — ઇન્ટરનેટ વગર પણ ચાલશે.": "होम स्क्रीन पर आइकन आएगा — इंटरनेट के बिना भी चलेगा।",
    "વિતરણ વિભાગ": "वितरण अनुभाग", "એ જ પાસવર્ડ ફરી": "वही पासवर्ड फिर", "સેટિંગ શોધો…": "सेटिंग खोजें…", "🏦 લોન ફોર્મ": "🏦 ऋण फ़ॉर्म",
    "🔄 ડિફોલ્ટ પર": "🔄 डिफ़ॉल्ट पर", "🔒 પહેલા લૉગિન કરો": "🔒 पहले लॉगिन करें", "📲 એપ ઇન્સ્ટોલ કરો": "📲 ऐप इंस्टॉल करें", "✅ સ્વાગત છે": "स्वागत है",
    "સ્વાગત છે": "स्वागत है", "8 અંકનો કોડ": "8 अंकों का कोड", "નવું વર્ઝન": "नया संस्करण", "ઉપલબ્ધ": "उपलब्ध",
    "પોતાનું પાસવર્ડ બદલો": "अपना पासवर्ड बदलें", "પાસવર્ડ ફરી": "पासवर्ड दोबारा", "પહેલેથી": "पहले से", "કુલ વર્ગ": "कुल समूह",
    "પસંદ કરેલું": "चुना हुआ", "કેટેગરી ઉમેરો": "श्रेणी जोड़ें", "દંડ % / હપ્તો": "जुर्माना % / किस्त", "સાઇન ઇન": "साइन इन",
    "સાઇન આઉટ થયું": "साइन आउट हुआ", "ક્લાઉડ પર મોકલો": "क्लाउड पर भेजें", "ક્લાઉડમાંથી મેળવો": "क्लाउड से लाएँ", "આ જ સભ્ય, તારીખ અને રકમ": "यही सदस्य, तिथि और राशि",
    "આ કેટેગરી": "यह श्रेणी", "બની ગયો": "बन गया", "પાસવર્ડ બદલો": "पासवर्ड बदलें", "સુરક્ષા પ્રશ્નો": "सुरक्षा प्रश्न",
    "પ્રશ્ન": "प्रश्न", "જવાબ": "उत्तर", "સુરક્ષા જવાબો": "सुरक्षा उत्तर", "લોગિન પાસવર્ડ": "लॉगिन पासवर्ड",
    "નવો એડમિન": "नया एडमिन", "એડમિનને ફોન": "एडमिन फ़ोन", "જામીનદાર બદલો": "जमानतदार बदलें", "જામીનદાર ઉમેરો": "जमानतदार जोड़ें",
    "જામીનદાર દૂર કરો": "जमानतदार हटाएँ", "ચેકબોક્સ પર ક્લિક કરો. પછી તે નંબર માટે નવા જામીનદારની વિગત ઓટો દેખાશે.": "चेकबॉक्स पर क्लिक करें — फिर उस नंबर के लिए नए जमानतदार का विवरण स्वतः दिखेगा।", "સત્તાવાર લોન અરજી": "आधिकारिक ऋण आवेदन", "ડિલીટ કરો": "हटाएँ",
    "GitHub વધારાનો બેકઅપ": "GitHub अतिरिक्त बैकअप", "નવું વર્ઝન મળ્યું": "नया संस्करण मिला", "એપનું વર્ઝન": "ऐप संस्करण", "સ્ટોરેજ": "स्टोरेज",
    "સંદેશ": "संदेश", "નવો સંદેશ": "नया संदेश", "પૂછપરછ": "अनुरोध", "નવી એન્ટ્રી ઉમેરો": "नई एंट्री जोड़ें",
    "વર્ગ": "वर्ग", "સેવ થયું": "सहेजा गया", "મોકલાયું": "भेजा गया", "અપડેટ થયું": "अपडेट हुआ",
    "ડિલીટ થયું": "हटाया गया"
  });
  /* ભાષા આવરણ પાસ 2: બાકી રહેલા દૃશ્યમાન લેબલ — કૉલમ, બટન, OTP/પાસવર્ડ, ક્લાઉડ સિંક અને પાર્ટી પોર્ટલ. */
  Object.assign(DICT.en, {
    "શૂન્ય": "Zero", "બાકી": "Outstanding", "મોબાઇલ": "Mobile", "મોબાઈલ": "Mobile",
    "નોંધ": "Note", "ચૂકવેલ": "Paid", "ખાતું": "Account", "મંજૂર": "Approved",
    "નામંજૂર": "Rejected", "તારીખ:": "Date:", "રેકોર્ડ": "Records", "નવો રેકોર્ડ": "New record",
    "સપ્ટે": "Sep", "હપ્તા × ₹": "instalments × ₹", "બધી તારીખો": "All dates", "ચાલુ": "Active",
    "નવું": "New", "પિતા:": "Father:", "સભ્ય *": "Member *", "આપોઆપ:": "Auto:",
    "તારીખ *": "Date *", "સિંક સ્થિતિ:": "Sync status:", "✅ સ્વાગત છે,": "✅ Welcome,", "લોગિન ઇતિહાસ": "Login history",
    "નવું વર્ઝન v": "New version v", "એપનું વર્ઝન v": "App version v", "નવું વર્ઝન મળ્યું — v": "New version found — v", "કોઈ ભૂલ નથી ✅": "No errors ✅",
    "કેટેગરી અને પ્રકાર": "Categories and types", "ઓછામાં ઓછા 6 અક્ષર": "At least 6 characters", "કૅમેરા ઉપલબ્ધ નથી — એડમિનનું Join QR link અહીં પેસ્ટ કરો:": "Camera is not available — paste the Admin's Join QR link here:", "આ બધી પાર્ટી માટેની જાહેર એપ લિંક છે. તેમાં એકાઉન્ટનો પાસવર્ડ કે Cloud Sync key નથી.": "This is the public app link for all parties. It does not contain any account password or Cloud Sync key.",
    "ફાઇલ": "File", "જૂના": "Old", "કુલ:": "Total:", "ફોન:": "Phone:",
    "નંબર": "Number", "નબળો": "Weak", "ખૂબ નબળો": "Very weak", "સારો": "Good",
    "મજબૂત": "Strong", "સૂચના": "Instructions", "ચેતવણી": "Warning", "ભાષા:": "Language:",
    "સભ્ય:": "Member:", "સબમિટ": "Submit", "રકમ ₹": "Amount ₹", "રકમ: ₹": "Amount: ₹",
    "⚠️ રકમ": "⚠️ Amount", "⚠️ રકમ ₹": "⚠️ Amount ₹", "આવનાર": "Incoming", "પસંદ:": "Choice:",
    "વિગતો": "Details", "QR કોડ": "QR code", "QR સ્કેનર": "QR scanner", "બન્યો:": "Created:",
    "લોગઆઉટ": "Log out", "સંખ્યા": "Count", "અપાયેલ": "Given", "આ વર્ષ": "This year",
    "આ મહિનો": "This month", "ગયો મહિનો": "Last month", "પંક્તિ": "Row", "દંડ દર": "Penalty rate",
    "દંડ નથી": "No penalty", "એકસાથે": "at once", "આપવાની": "to give", "વસૂલાતની": "to collect",
    "પરિણામ": "Result", "શેર કરો": "Share", "ભૂલ મળી": "Found an error", "પ્રકાર:": "Type:",
    "ચુકવણી:": "Payment:", "કેટેગરી:": "Category:", "વિકલ્પો": "Options", "રકમ લખો": "Enter the amount",
    "મર્યાદા": "Limit", "ડ્રાફ્ટ": "Draft", "ચેક નં.": "Cheque no.", "ચેક પાસ": "Cheque passed",
    "✓ ચેક પાસ": "✓ Cheque passed", "✓ ભરાયો": "✓ Filled", "✓ સેવ થયું": "✓ Saved", "બંધ કરી": "Closed",
    "એકાઉન્ટ": "Account", "એપ ખોલો": "Open the app", "પ્રકાર *": "Type *", "કેટેગરી *": "Category *",
    "કોપી કરો": "Copy", "સિંક કરો": "Sync", "પાછું લાવો": "Bring back", "અપલોડ કરો": "Upload",
    "PDF બનાવો": "Create PDF", "બેકઅપ યાદ": "Backup history", "એપ વર્ઝન:": "App version:", "શરૂ થયું:": "Started:",
    "બધું ભરો.": "Fill everything.", "અંક ભરો.": "Enter the digits.", "દૂર કરવો?": "Remove?", "ડિલીટ થયો": "Deleted",
    "એકંદર કુલ": "Overall total", "શબ્દોમાં:": "in words:", "લખ્યું છે": "written", "ફરી મોકલો": "Send again",
    "ઇમેલ આઇડી": "Email ID", "ઈમેલ OTP": "Email OTP", "નવું ઇમેલ": "New email", "મોબાઇલ નથી": "No mobile",
    "તપાસાય છે…": "Checking…", "મારો હિસાબ": "My ledger", "અંતિમ બાકી": "Final balance", "અરજી ફોર્મ": "Application form",
    "એપ તાજી છે": "The app is up to date", "પાર્ટી મળી": "Party found", "વિતરણ આપેલ": "Distribution given", "વિતરણ રસીદ": "Distribution receipt",
    "હપ્તાવાળું": "Instalment", "વિભાગ બદલો": "Change section", "મુખ્ય દિશા": "Main direction", "આ પ્રકારની": "of this type",
    "નવું ખાતું": "New account", "ખાતું બદલો": "Change account", "ખાલી કરો": "Clear", "ગામ / શેરી": "Village / street",
    "ઇમેલ ચકાસો": "Verify email", "મારી માહિતી": "My details", "મારા કાર્યો": "My tasks", "કેટેગરી નામ": "Category name",
    "આવક કે જાવક": "Income or expense", "મંજૂરી બાકી": "Approval pending", "કુલ ખર્ચ": "Total expense", "કુલ જાવક": "Total debit",
    "કુલ ભરેલ": "Total filled", "આવક/જાવક": "Income/debit", "નવો સભ્ય": "New member", "લોગિન છે": "Logged in",
    "એન્ટ્રી અને": "entries and", "ડેટા": "Data", "સ્ક્રીન:": "Screen:", "પ્રિન્ટ:": "Print:",
    "પ્લેટફોર્મ:": "Platform:", "ખાતું પસંદ કરો": "Select account", "સમય": "Time", "તારીખો": "Dates",
    "બાકી રકમ": "Outstanding amount", "ચૂકવેલી રકમ": "Amount paid", "પાસવર્ડ બનાવો": "Create a password", "પાર્ટી ઉમેરો": "Add a party",
    "નવો ડેટા": "New data", "ક્લાઉડ સિંક ચાલુ": "Cloud sync is on", "ક્લાઉડ સિંક બંધ": "Cloud sync is off"
  });
  Object.assign(DICT.hi, {
    "શૂન્ય": "शून्य", "બાકી": "बाकी", "મોબાઇલ": "मोबाइल", "મોબાઈલ": "मोबाइल",
    "નોંધ": "टिप्पणी", "ચૂકવેલ": "चुकाया", "ખાતું": "खाता", "મંજૂર": "स्वीकृत",
    "નામંજૂર": "अस्वीकृत", "તારીખ:": "तिथि:", "રેકોર્ડ": "रिकॉर्ड", "નવો રેકોર્ડ": "नया रिकॉर्ड",
    "સપ્ટે": "सितं", "હપ્તા × ₹": "किस्त × ₹", "બધી તારીખો": "सभी तिथियाँ", "ચાલુ": "चालू",
    "નવું": "नया", "પિતા:": "पिता:", "સભ્ય *": "सदस्य *", "આપોઆપ:": "स्वतः:",
    "તારીખ *": "तिथि *", "સિંક સ્થિતિ:": "सिंक स्थिति:", "✅ સ્વાગત છે,": "✅ स्वागत है,", "લોગિન ઇતિહાસ": "लॉगिन इतिहास",
    "નવું વર્ઝન v": "नया संस्करण v", "એપનું વર્ઝન v": "ऐप संस्करण v", "નવું વર્ઝન મળ્યું — v": "नया संस्करण मिला — v", "કોઈ ભૂલ નથી ✅": "कोई त्रुटि नहीं ✅",
    "કેટેગરી અને પ્રકાર": "श्रेणियाँ और प्रकार", "ઓછામાં ઓછા 6 અક્ષર": "कम से कम 6 अक्षर", "કૅમેરા ઉપલબ્ધ નથી — એડમિનનું Join QR link અહીં પેસ્ટ કરો:": "कैमरा उपलब्ध नहीं — एडमिन का Join QR link यहाँ पेस्ट करें:", "આ બધી પાર્ટી માટેની જાહેર એપ લિંક છે. તેમાં એકાઉન્ટનો પાસવર્ડ કે Cloud Sync key નથી.": "यह सभी पार्टी के लिए सार्वजनिक ऐप लिंक है। इसमें कोई खाता पासवर्ड या Cloud Sync key नहीं है।",
    "ફાઇલ": "फ़ाइल", "જૂના": "पुराने", "કુલ:": "कुल:", "ફોન:": "फ़ोन:",
    "નંબર": "नंबर", "નબળો": "कमज़ोर", "ખૂબ નબળો": "बहुत कमज़ोर", "સારો": "अच्छा",
    "મજબૂત": "मज़बूत", "સૂચના": "निर्देश", "ચેતવણી": "चेतावनी", "ભાષા:": "भाषा:",
    "સભ્ય:": "सदस्य:", "સબમિટ": "जमा करें", "રકમ ₹": "राशि ₹", "રકમ: ₹": "राशि: ₹",
    "⚠️ રકમ": "⚠️ राशि", "⚠️ રકમ ₹": "⚠️ राशि ₹", "આવનાર": "आने वाला", "પસંદ:": "पसंद:",
    "વિગતો": "विवरण", "QR કોડ": "QR कोड", "QR સ્કેનર": "QR स्कैनर", "બન્યો:": "बना:",
    "લોગઆઉટ": "लॉग आउट", "સંખ્યા": "संख्या", "અપાયેલ": "दिया गया", "આ વર્ષ": "इस वर्ष",
    "આ મહિનો": "इस महीने", "ગયો મહિનો": "पिछला महीना", "પંક્તિ": "पंक्ति", "દંડ દર": "जुर्माना दर",
    "દંડ નથી": "जुर्माना नहीं", "એકસાથે": "एक साथ", "આપવાની": "देने की", "વસૂલાતની": "वसूली की",
    "પરિણામ": "परिणाम", "શેર કરો": "शेयर करें", "ભૂલ મળી": "त्रुटि मिली", "પ્રકાર:": "प्रकार:",
    "ચુકવણી:": "भुगतान:", "કેટેગરી:": "श्रेणी:", "વિકલ્પો": "विकल्प", "રકમ લખો": "राशि लिखें",
    "મર્યાદા": "सीमा", "ડ્રાફ્ટ": "ड्राफ़्ट", "ચેક નં.": "चेक सं.", "ચેક પાસ": "चेक पास",
    "✓ ચેક પાસ": "✓ चेक पास", "✓ ભરાયો": "✓ भरा", "✓ સેવ થયું": "✓ सहेजा गया", "બંધ કરી": "बंद किया",
    "એકાઉન્ટ": "खाता", "એપ ખોલો": "ऐप खोलें", "પ્રકાર *": "प्रकार *", "કેટેગરી *": "श्रेणी *",
    "કોપી કરો": "कॉपी करें", "સિંક કરો": "सिंक करें", "પાછું લાવો": "वापस लाएँ", "અપલોડ કરો": "अपलोड करें",
    "PDF બનાવો": "PDF बनाएँ", "બેકઅપ યાદ": "बैकअप इतिहास", "એપ વર્ઝન:": "ऐप संस्करण:", "શરૂ થયું:": "शुरू हुआ:",
    "બધું ભરો.": "सब भरें।", "અંક ભરો.": "अंक भरें।", "દૂર કરવો?": "हटाना है?", "ડિલીટ થયો": "हटाया गया",
    "એકંદર કુલ": "सर्वाधिक कुल", "શબ્દોમાં:": "शब्दों में:", "લખ્યું છે": "लिखा है", "ફરી મોકલો": "फिर भेजें",
    "ઇમેલ આઇડી": "ईमेल आईडी", "ઈમેલ OTP": "ईमेल OTP", "નવું ઇમેલ": "नया ईमेल", "મોબાઇલ નથી": "मोबाइल नहीं",
    "તપાસાય છે…": "जाँच हो रही है…", "મારો હિસાબ": "मेरा खाता", "અંતિમ બાકી": "अंतिम बाकी", "અરજી ફોર્મ": "आवेदन फ़ॉर्म",
    "એપ તાજી છે": "ऐप नवीनतम है", "પાર્ટી મળી": "पार्टी मिली", "વિતરણ આપેલ": "वितरण दिया", "વિતરણ રસીદ": "वितरण रसीद",
    "હપ્તાવાળું": "किस्त वाला", "વિભાગ બદલો": "अनुभाग बदलें", "મુખ્ય દિશા": "मुख्य दिशा", "આ પ્રકારની": "इस प्रकार की",
    "નવું ખાતું": "नया खाता", "ખાતું બદલો": "खाता बदलें", "ખાલી કરો": "खाली करें", "ગામ / શેરી": "गाँव / गली",
    "ઇમેલ ચકાસો": "ईमेल सत्यापित करें", "મારી માહિતી": "मेरी जानकारी", "મારા કાર્યો": "मेरे कार्य", "કેટેગરી નામ": "श्रेणी का नाम",
    "આવક કે જાવક": "आय या खर्च", "મંજૂરી બાકી": "स्वीकृति लंबित", "કુલ ખર્ચ": "कुल खर्च", "કુલ જાવક": "कुल नामे",
    "કુલ ભરેલ": "कुल भरा", "આવક/જાવક": "आय/नामे", "નવો સભ્ય": "नया सदस्य", "લોગિન છે": "लॉगिन है",
    "એન્ટ્રી અને": "एंट्रियाँ और", "ડેટા": "डेटा", "સ્ક્રીન:": "स्क्रीन:", "પ્રિન્ટ:": "प्रिंट:",
    "પ્લેટફોર્મ:": "प्लेटफ़ॉर्म:", "ખાતું પસંદ કરો": "खाता चुनें", "સમય": "समय", "તારીખો": "तिथियाँ",
    "બાકી રકમ": "बाकी राशि", "ચૂકવેલી રકમ": "चुकाई गई राशि", "પાસવર્ડ બનાવો": "पासवर्ड बनाएँ", "પાર્ટી ઉમેરો": "पार्टी जोड़ें",
    "નવો ડેટા": "नया डेटा", "ક્લાઉડ સિંક ચાલુ": "क्लाउड सिंक चालू", "ક્લાઉડ સિંક બંધ": "क्लाउड सिंक बंद"
  });
  /* ભાષા આવરણ પાસ 3: એક-વાર દેખાતા સંદેશા (toasts), મદદની લાઇનો અને પાત્ર/ભૂમિકાનાં નામ. */
  Object.assign(DICT.en, {
    "લોન રેકોર્ડમાં ખોટી ચુકવણી": "The payment does not match the loan record", "✅ પ્રોફાઇલ ક્લાઉડમાં સચવાઈ": "✅ Profile saved in the cloud", "બધાં ખાનાં ભરવાં જરૂરી છે.": "All fields are required.", "હજી કોઈ પાર્ટી ઉમેરાઈ નથી.": "No party has been added yet.",
    "પ્રકાર + વિભાગ — એક જ યાદી": "Types + sections — one list", "લેટરહેડ પરનું નામ અને લોગો": "Name and logo on the letterhead", "બાકી રકમ, હપ્તા અને ચુકવણી": "Outstanding amount, instalments and payments", "આ account માંથી બહાર નીકળો": "Sign out of this account",
    "⚠️ એક્સપોર્ટ થઈ શક્યો નહીં": "⚠️ The export could not be made", "⚠️ આપવાની કેટેગરી પસંદ કરો": "⚠️ Choose the \"given\" category", "સ્લેબ, શરતો, હપ્તા અને દંડ": "Slabs, terms, instalments and penalty", "રિપોર્ટ અને હિસાબનો ઇતિહાસ": "Reports and ledger history",
    "આ ડિવાઇસ પર હજી બેકઅપ નથી.": "No backup on this device yet.", "લોન રેકોર્ડ: સભ્ય મળ્યો નથી": "Loan record: member not found", "મંજૂર લોન ફોર્મમાં રકમ ખોટી": "The amount in the approved loan form is wrong", "⚠️ ફોર્મ ફરી ખોલીને સેવ કરો": "⚠️ Open the form again and save",
    "હિસાબ અને ફોર્મની નકલ સેવ કરો": "Keep a copy of the ledger and forms", "⚠️ Server Access Token નાખો": "⚠️ Enter the server Access Token", "લેટેસ્ટ વિગતો જુઓ · ડાઉનલોડ": "See the latest details · Download", "આ કોલમ પ્રિન્ટમાંથી દૂર થશે": "This column will be removed from the print",
    "આ કોલમ પ્રિન્ટમાં પાછી આવશે": "This column will come back in the print", "ફાઇલમાં કોઈ પંક્તિ મળી નહીં": "No rows found in the file", "⚠️ નામ બદલવા પગલું 1 પર જાઓ": "⚠️ To change the name go to step 1", "⚠️ આ સભ્યની કોઈ એન્ટ્રી નથી": "⚠️ This member has no entries",
    "બીજા ફોન સાથે ડેટા સિંક કરો": "Sync the data with another phone", "બેકઅપ, પુનઃસ્થાપન અને Excel": "Backup, restore and Excel", "તમારું Party ખાતું પસંદ કરો": "Select your party account", "આ તો તમારી હાલની ઇમેલ જ છે.": "This is already your current email.",
    "Supabaseમાં ફરી સાઇન ઇન કરો.": "Sign in to Supabase again.", "✅ Admin email પર OTP મોકલ્યો": "✅ OTP sent to the Admin email", "🏛️ એડમિન સંપૂર્ણ મંડળ બેકઅપ": "🏛️ Admin — full organisation backup", "સર્વર/પ્રોવાઇડર સેટિંગ તપાસો": "Check the server/provider settings",
    "શોધ સાથે કોઈ સભ્ય મળ્યો નથી.": "No member matches this search.", "હિસાબ, ફોર્મ અને એપની ગોઠવણી": "Ledger, forms and app settings", "Cloudમાં હજી Ledger data નથી": "No ledger data in the cloud yet", "🌐 ક્લાઉડથી ખાતું શોધીએ છીએ…": "🌐 Finding the account from the cloud…",
    "👤 એડમિન લોગિન તરીકે ખૂલ્યું": "👤 Opened as the Admin login", "👤 પાર્ટી લોગિન તરીકે ખૂલ્યું": "👤 Opened as the party login", "⚠️ વસૂલાતની કેટેગરી પસંદ કરો": "⚠️ Choose the recovery category", "ચુકવણીની આવક એન્ટ્રી ફરી બની": "The payment income entry was rebuilt",
    "🔒 ફક્ત એડમિન ફેરફાર કરી શકે": "🔒 Only an admin can make changes", "🔒 ફક્ત એડમીન નામંજૂર કરી શકે": "🔒 Only an admin can reject", "🔒 નામ પર ક્લિક નિષ્ક્રિય છે": "🔒 Clicking the name is disabled", "✅ એક નંબર ઘણી પાર્ટીમાં ચાલુ": "✅ One number can be active in several parties",
    "🔗 એક જ વ્યક્તિ સાથે જોડ્યું": "🔗 Linked to the same person", "🔗 એન્ટ્રી રેકોર્ડ સાથે જોડાઈ": "🔗 Linked to the entry record", "થોડી વાર પછી ફરી પ્રયત્ન કરો": "Try again after some time", "પાસવર્ડ યાદ ન હોય તો આ રસ્તો": "Use this if you forgot the password",
    "✅ ઇમેલ બદલાઈ અને વેરિફાય થઈ:": "✅ Email changed and verified:", "પહેલા પાર્ટીનું લોગિન બનાવો.": "Create the party login first.", "તમારો નોંધાયેલ ઈમેલ લખો": "Enter your registered email", "બેકઅપ બનાવો અથવા Restore કરો": "Create a backup or Restore",
    "ઓછામાં ઓછા 4 અક્ષરનો પાસવર્ડ.": "Use a password of at least 4 characters.", "પાસવર્ડ 8 થી 64 અક્ષરનો રાખો.": "Keep the password between 8 and 64 characters.", "ડાઉનલોડ, પુનઃસ્થાપન અને Excel": "Download, restore and Excel", "દરેક સભ્યનું ફી · વિતરણ · લોન": "Every member's fee · distribution · loans",
    "⬇️ નવું વર્ઝન ડાઉનલોડ થાય છે…": "⬇️ The new version is downloading…", "નવું વર્ઝન ડાઉનલોડ થઈ ગયું છે": "The new version has been downloaded", "અપડેટ કરતાં ડેટા જળવાય રહેશે.": "Updating keeps your data safe.", "ઉપલબ્ધ — અપડેટ કરવા ક્લિક કરો": "Available — click to update",
    "એન્ટ્રી છે. છતાં ડિલીટ કરવું?": "There is an entry. Delete anyway?", "નામ, મોબાઇલ કે સરનામાથી શોધો…": "Search by name, mobile or address…", "બહુ વાર ખોટો કોડ — ફરી મોકલો.": "Too many wrong codes — send again.", "પાર્ટી મળી નથી — ફરી શરૂ કરો.": "Party not found — start again.",
    "બંને કોડ ફરી મોકલી શકાયા નથી.": "Both codes could not be resent.", "સેશન પૂરું થયું — ફરી શરૂ કરો.": "Session expired — start again.", "❌ આ માન્ય બેકઅપ JSON ફાઇલ નથી.": "❌ This is not a valid backup JSON file.", "sync-config.json ડાઉનલોડ કરો": "Download sync-config.json",
    "⚠️ પ્રિન્ટ શક્ય નથી": "⚠️ Printing is not possible", "⚠️ કોઈ ચુકવણી નથી": "⚠️ There is no payment", "✅ દંડ બાકી નથી": "✅ No penalty is due", "🕊️ દંડ માફ થયો": "🕊️ Penalty waived",
    "લોન હપ્તાની રસીદ": "Loan instalment receipt", "બટન દબાવો. Admin Settings → શરતો માંથી બદલી શકાય.": "Press the button. It can be changed in Admin Settings → Terms.", "દબાવતાં નવું APK ડાઉનલોડ થઈને ઇન્સ્ટોલર ખૂલશે (ડેટા જળવાય રહે).": "Pressing it downloads the new APK and opens the installer (your data is kept).", "રજિ. નં.:": "Regd. no.:",
    "SMS ગેટવે": "SMS gateway", "👁️ ઓડિટર": "👁️ Auditor", "💰 ખજાનચી": "💰 Treasurer", "🎖️ પ્રમુખ": "🎖️ President",
    "📩 સંદેશ —": "📩 Message —", "— રસીદ —": "— Receipt —", "— સિસ્ટમ —": "— System —", "— ડેટા —": "— Data —",
    "· લોડ:": "· Load:", "· ઓનલાઇન:": "· Online:", "· નવું": "· New", "· બાકી": "· Balance",
    "· ફોર્મ": "· Form", "· આવક ₹": "· Income ₹", "· ખર્ચ ₹": "· Expense ₹", "· વસૂલાત": "· Collection",
    "· છેલ્લો ₹": "· Last ₹", "+ છેલ્લો ₹": "+ Last ₹", "→ પગલું": "→ Step", "સભ્ય ·": "Member ·",
    "પાર્ટી ·": "Party ·", "✅ ફક્ત": "✅ Only", "ભૂલ,": "error,", "3. વિભાગ": "3. Section",
    "ઉપ-પ્રમુખ": "Vice President"
  });
  Object.assign(DICT.hi, {
    "લોન રેકોર્ડમાં ખોટી ચુકવણી": "ऋण रिकॉर्ड से भुगतान मेल नहीं खाता", "✅ પ્રોફાઇલ ક્લાઉડમાં સચવાઈ": "✅ प्रोफ़ाइल क्लाउड में सहेजी गई", "બધાં ખાનાં ભરવાં જરૂરી છે.": "सभी खाने भरना ज़रूरी है।", "હજી કોઈ પાર્ટી ઉમેરાઈ નથી.": "अभी कोई पार्टी नहीं जोड़ी गई।",
    "પ્રકાર + વિભાગ — એક જ યાદી": "प्रकार + अनुभाग — एक ही सूची", "લેટરહેડ પરનું નામ અને લોગો": "लेटरहेड पर नाम और लोगो", "બાકી રકમ, હપ્તા અને ચુકવણી": "बकाया राशि, किस्तें और भुगतान", "આ account માંથી બહાર નીકળો": "इस account से बाहर निकलें",
    "⚠️ એક્સપોર્ટ થઈ શક્યો નહીં": "⚠️ एक्सपोर्ट नहीं हो सका", "⚠️ આપવાની કેટેગરી પસંદ કરો": "⚠️ देने की श्रेणी चुनें", "સ્લેબ, શરતો, હપ્તા અને દંડ": "स्लैब, शर्तें, किस्तें और जुर्माना", "રિપોર્ટ અને હિસાબનો ઇતિહાસ": "रिपोर्ट और खाता इतिहास",
    "આ ડિવાઇસ પર હજી બેકઅપ નથી.": "इस डिवाइस पर अभी बैकअप नहीं है।", "લોન રેકોર્ડ: સભ્ય મળ્યો નથી": "ऋण रिकॉर्ड: सदस्य नहीं मिला", "મંજૂર લોન ફોર્મમાં રકમ ખોટી": "स्वीकृत ऋण फ़ॉर्म में राशि ग़लत है", "⚠️ ફોર્મ ફરી ખોલીને સેવ કરો": "⚠️ फ़ॉर्म फिर खोलकर सहेजें",
    "હિસાબ અને ફોર્મની નકલ સેવ કરો": "खाता और फ़ॉर्म की नकल सहेजें", "⚠️ Server Access Token નાખો": "⚠️ सर्वर Access Token डालें", "લેટેસ્ટ વિગતો જુઓ · ડાઉનલોડ": "नवीनतम विवरण देखें · डाउनलोड", "આ કોલમ પ્રિન્ટમાંથી દૂર થશે": "यह कॉलम प्रिंट से हटेगा",
    "આ કોલમ પ્રિન્ટમાં પાછી આવશે": "यह कॉलम प्रिंट में वापस आएगा", "ફાઇલમાં કોઈ પંક્તિ મળી નહીં": "फ़ाइल में कोई पंक्ति नहीं मिली", "⚠️ નામ બદલવા પગલું 1 પર જાઓ": "⚠️ नाम बदलने के लिए चरण 1 पर जाएँ", "⚠️ આ સભ્યની કોઈ એન્ટ્રી નથી": "⚠️ इस सदस्य की कोई एंट्री नहीं",
    "બીજા ફોન સાથે ડેટા સિંક કરો": "दूसरे फ़ोन के साथ डेटा सिंक करें", "બેકઅપ, પુનઃસ્થાપન અને Excel": "बैकअप, पुनर्स्थापन और Excel", "તમારું Party ખાતું પસંદ કરો": "अपना पार्टी खाता चुनें", "આ તો તમારી હાલની ઇમેલ જ છે.": "यह पहले से आपका वर्तमान ईमेल है।",
    "Supabaseમાં ફરી સાઇન ઇન કરો.": "Supabase में फिर साइन इन करें।", "✅ Admin email પર OTP મોકલ્યો": "✅ OTP एडमिन ईमेल पर भेजा", "🏛️ એડમિન સંપૂર્ણ મંડળ બેકઅપ": "🏛️ एडमिन — पूरा संस्था बैकअप", "સર્વર/પ્રોવાઇડર સેટિંગ તપાસો": "सर्वर/प्रोवाइडर सेटिंग जाँचें",
    "શોધ સાથે કોઈ સભ્ય મળ્યો નથી.": "इस खोज से कोई सदस्य नहीं मिला।", "હિસાબ, ફોર્મ અને એપની ગોઠવણી": "खाता, फ़ॉर्म और ऐप सेटिंग", "Cloudમાં હજી Ledger data નથી": "क्लाउड में अभी खाता डेटा नहीं", "🌐 ક્લાઉડથી ખાતું શોધીએ છીએ…": "🌐 क्लाउड से खाता खोज रहे हैं…",
    "👤 એડમિન લોગિન તરીકે ખૂલ્યું": "👤 एडमिन लॉगिन के रूप में खुला", "👤 પાર્ટી લોગિન તરીકે ખૂલ્યું": "👤 पार्टी लॉगिन के रूप में खुला", "⚠️ વસૂલાતની કેટેગરી પસંદ કરો": "⚠️ वसूली श्रेणी चुनें", "ચુકવણીની આવક એન્ટ્રી ફરી બની": "भुगतान की आय एंट्री फिर बनी",
    "🔒 ફક્ત એડમિન ફેરફાર કરી શકે": "🔒 केवल एडमिन बदलाव कर सकता है", "🔒 ફક્ત એડમીન નામંજૂર કરી શકે": "🔒 केवल एडमिन अस्वीकार कर सकता है", "🔒 નામ પર ક્લિક નિષ્ક્રિય છે": "🔒 नाम पर क्लिक निष्क्रिय है", "✅ એક નંબર ઘણી પાર્ટીમાં ચાલુ": "✅ एक नंबर कई पार्टियों में चालू",
    "🔗 એક જ વ્યક્તિ સાથે જોડ્યું": "🔗 एक ही व्यक्ति से जोड़ा", "🔗 એન્ટ્રી રેકોર્ડ સાથે જોડાઈ": "🔗 एंट्री रिकॉर्ड से जुड़ा", "થોડી વાર પછી ફરી પ્રયત્ન કરો": "कुछ समय बाद फिर कोशिश करें", "પાસવર્ડ યાદ ન હોય તો આ રસ્તો": "पासवर्ड याद न हो तो यह तरीका",
    "✅ ઇમેલ બદલાઈ અને વેરિફાય થઈ:": "✅ ईमेल बदला और सत्यापित:", "પહેલા પાર્ટીનું લોગિન બનાવો.": "पहले पार्टी का लॉगिन बनाएँ।", "તમારો નોંધાયેલ ઈમેલ લખો": "अपना पंजीकृत ईमेल डालें", "બેકઅપ બનાવો અથવા Restore કરો": "बैकअप बनाएँ या Restore करें",
    "ઓછામાં ઓછા 4 અક્ષરનો પાસવર્ડ.": "कम से कम 4 अक्षर का पासवर्ड रखें।", "પાસવર્ડ 8 થી 64 અક્ષરનો રાખો.": "पासवर्ड 8 से 64 अक्षर का रखें।", "ડાઉનલોડ, પુનઃસ્થાપન અને Excel": "डाउनलोड, पुनर्स्थापन और Excel", "દરેક સભ્યનું ફી · વિતરણ · લોન": "हर सदस्य का शुल्क · वितरण · ऋण",
    "⬇️ નવું વર્ઝન ડાઉનલોડ થાય છે…": "⬇️ नया संस्करण डाउनलोड हो रहा है…", "નવું વર્ઝન ડાઉનલોડ થઈ ગયું છે": "नया संस्करण डाउनलोड हो गया है", "અપડેટ કરતાં ડેટા જળવાય રહેશે.": "अपडेट करने पर डेटा सुरक्षित रहेगा।", "ઉપલબ્ધ — અપડેટ કરવા ક્લિક કરો": "उपलब्ध — अपडेट के लिए क्लिक करें",
    "એન્ટ્રી છે. છતાં ડિલીટ કરવું?": "एंट्री है। फिर भी हटाएँ?", "નામ, મોબાઇલ કે સરનામાથી શોધો…": "नाम, मोबाइल या पते से खोजें…", "બહુ વાર ખોટો કોડ — ફરી મોકલો.": "बहुत बार ग़लत कोड — फिर भेजें।", "પાર્ટી મળી નથી — ફરી શરૂ કરો.": "पार्टी नहीं मिली — फिर से शुरू करें।",
    "બંને કોડ ફરી મોકલી શકાયા નથી.": "दोनों कोड दोबारा नहीं भेजे जा सके।", "સેશન પૂરું થયું — ફરી શરૂ કરો.": "सत्र समाप्त — फिर से शुरू करें।", "❌ આ માન્ય બેકઅપ JSON ફાઇલ નથી.": "❌ यह मान्य बैकअप JSON फ़ाइल नहीं है।", "sync-config.json ડાઉનલોડ કરો": "sync-config.json डाउनलोड करें",
    "⚠️ પ્રિન્ટ શક્ય નથી": "⚠️ प्रिंट संभव नहीं", "⚠️ કોઈ ચુકવણી નથી": "⚠️ कोई भुगतान नहीं", "✅ દંડ બાકી નથી": "✅ कोई जुर्माना बाकी नहीं", "🕊️ દંડ માફ થયો": "🕊️ जुर्माना माफ़ किया गया",
    "લોન હપ્તાની રસીદ": "ऋण किस्त की रसीद", "બટન દબાવો. Admin Settings → શરતો માંથી બદલી શકાય.": "बटन दबाएँ। इसे Admin Settings → शर्तें से बदला जा सकता है।", "દબાવતાં નવું APK ડાઉનલોડ થઈને ઇન્સ્ટોલર ખૂલશે (ડેટા જળવાય રહે).": "दबाने पर नया APK डाउनलोड होकर इंस्टॉलर खुलेगा (डेटा बना रहेगा)।", "રજિ. નં.:": "पंजी. सं.:",
    "SMS ગેટવે": "SMS गेटवे", "👁️ ઓડિટર": "👁️ ऑडिटर", "💰 ખજાનચી": "💰 कोषाध्यक्ष", "🎖️ પ્રમુખ": "🎖️ अध्यक्ष",
    "📩 સંદેશ —": "📩 संदेश —", "— રસીદ —": "— रसीद —", "— સિસ્ટમ —": "— सिस्टम —", "— ડેટા —": "— डेटा —",
    "· લોડ:": "· लोड:", "· ઓનલાઇન:": "· ऑनलाइन:", "· નવું": "· नया", "· બાકી": "· बाकी",
    "· ફોર્મ": "· फ़ॉर्म", "· આવક ₹": "· आय ₹", "· ખર્ચ ₹": "· खर्च ₹", "· વસૂલાત": "· वसूली",
    "· છેલ્લો ₹": "· आख़िरी ₹", "+ છેલ્લો ₹": "+ आख़िरी ₹", "→ પગલું": "→ चरण", "સભ્ય ·": "सदस्य ·",
    "પાર્ટી ·": "पार्टी ·", "✅ ફક્ત": "✅ केवल", "ભૂલ,": "त्रुटि,", "3. વિભાગ": "3. अनुभाग",
    "ઉપ-પ્રમુખ": "उपाध्यक्ष"
  });
  /* ભાષા આવરણ પાસ 4: વ્યાકરણના સામાન્ય શબ્દો — મુખ્ય શબ્દકોશમાં ન હોય તેવાં વાક્યોના
 અંશ પણ અંગ્રેજી/હિંદીમાં બદલાય (શબ્દ-દર-શબ્દ પૂરક). */
  Object.assign(DICT.en, {
    "છે": "is", "હતું": "was", "હોય": "be", "હોવું": "to be",
    "કરવું": "to do", "કરો": "do", "કરે": "does", "કરી": "did",
    "કરેલી": "done", "કરેલો": "done", "કરેલું": "done", "થયું": "done",
    "થશે": "will be", "થઈ": "became", "થાય": "happens", "રહ્યું": "was",
    "રહ્યું છે": "is ongoing", "હજી": "yet", "ફરી": "again", "આપોઆપ": "automatic",
    "જરૂરી": "required", "શક્ય": "possible", "શકાતું": "possible", "અધૂરું": "incomplete",
    "અધૂરી": "incomplete", "માન્ય": "valid", "અમાન્ય": "invalid", "સક્રિય": "active",
    "યાદી": "list", "સંસ્થા": "organisation", "સંપૂર્ણ": "full", "વધારે": "more",
    "ઓછું": "less", "ઓછી": "less", "બધી": "all", "કોઈ": "any",
    "કંઈ": "anything", "પણ": "but", "અથવા": "or", "માટે": "for",
    "સાથે": "with", "પછી": "after", "પહેલા": "before", "પર": "on",
    "અંદર": "inside", "બહાર": "outside", "વચ્ચે": "between", "ઉપર": "above",
    "નીચે": "below", "દબાવો": "press", "ખોલો": "open", "લખો": "write",
    "વાંચો": "read", "ભરો": "fill", "નાખો": "enter", "લો": "take",
    "આપો": "give", "બદલો": "change", "રાખો": "keep", "મેળવો": "get",
    "પૂછો": "ask", "દિવસ": "day", "મહિનો": "month", "વર્ષ": "year",
    "જગ્યા": "space", "સ્ક્રીન": "screen", "પાનું": "page", "ઇન્ટરનેટ": "internet",
    "કનેક્શન": "connection", "એપ": "app", "કોડ": "code", "કમિટી": "committee",
    "સભા": "meeting", "ખાતાં": "accounts", "એન્ટ્રીઓ": "entries", "નોંધો": "notes",
    "યુઝરનેમ": "username", "મેલ": "mail", "સંસ્થાનો": "organisation", "લોનનો": "loan",
    "બાકી રહે": "remains"
  });
  Object.assign(DICT.hi, {
    "છે": "है", "હતું": "था", "હોય": "हो", "હોવું": "होना",
    "કરવું": "करना", "કરો": "करें", "કરે": "करता", "કરી": "करा",
    "કરેલી": "की गई", "કરેલો": "किया", "કરેલું": "किया", "થયું": "हुआ",
    "થશે": "होगा", "થઈ": "हुई", "થાય": "होता", "રહ્યું": "था",
    "રહ્યું છે": "चल रहा है", "હજી": "अभी", "ફરી": "फिर", "આપોઆપ": "स्वतः",
    "જરૂરી": "ज़रूरी", "શક્ય": "संभव", "શકાતું": "मुमकिन", "અધૂરું": "अधूरा",
    "અધૂરી": "अधूरी", "માન્ય": "मान्य", "અમાન્ય": "अमान्य", "સક્રિય": "सक्रिय",
    "યાદી": "सूची", "સંસ્થા": "संस्था", "સંપૂર્ણ": "पूरा", "વધારે": "अधिक",
    "ઓછું": "कम", "ઓછી": "कम", "બધી": "सभी", "કોઈ": "कोई",
    "કંઈ": "कुछ भी", "પણ": "पर", "અથવા": "या", "માટે": "लिए",
    "સાથે": "साथ", "પછી": "बाद", "પહેલા": "पहले", "પર": "पर",
    "અંદર": "अंदर", "બહાર": "बाहर", "વચ્ચે": "बीच", "ઉપર": "ऊपर",
    "નીચે": "नीचे", "દબાવો": "दबाएँ", "ખોલો": "खोलें", "લખો": "लिखें",
    "વાંચો": "पढ़ें", "ભરો": "भरें", "નાખો": "डालें", "લો": "लें",
    "આપો": "दें", "બદલો": "बदलें", "રાખો": "रखें", "મેળવો": "पाएँ",
    "પૂછો": "पूछें", "દિવસ": "दिन", "મહિનો": "महीना", "વર્ષ": "वर्ष",
    "જગ્યા": "जगह", "સ્ક્રીન": "स्क्रीन", "પાનું": "पृष्ठ", "ઇન્ટરનેટ": "इंटरनेट",
    "કનેક્શન": "कनेक्शन", "એપ": "ऐप", "કોડ": "कोड", "કમિટી": "समिति",
    "સભા": "सभा", "ખાતાં": "खाते", "એન્ટ્રીઓ": "एंट्रियाँ", "નોંધો": "टिप्पणियाँ",
    "યુઝરનેમ": "यूज़रनेम", "મેલ": "मेल", "સંસ્થાનો": "संस्था का", "લોનનો": "ऋण का",
    "બાકી રહે": "बचा रहे"
  });
  /* ભાષા આવરણ પાસ 5: ક્રિયાપદ/સર્વનામ/પોસ્ટપોઝિશન — મિશ્ર વાક્યો એકદમ છટપટ ન દેખાય. */
  Object.assign(DICT.en, {
    "પસંદ કરેલી": "selected", "પસંદ કરેલો": "selected", "પસંદ કરવાનું": "to select", "પસંદગી": "selection",
    "ચૂકવાયેલ": "paid", "ક્લાઉડથી": "from the cloud", "લવાય છે…": "is being fetched…", "ખાલી": "empty",
    "ખાલી કરી": "cleared", "ખાલી છે": "is empty", "બનાવો": "create", "બન્યું": "created",
    "બનશે": "will be created", "બની": "became", "થઈ શક્યું નહીં": "could not be done", "જોડો": "link",
    "જોડાઈ": "linked", "જોડાયેલો": "linked", "જોડાયેલી": "linked", "જોડાયેલું": "linked",
    "ઉમેરવી": "to add", "ઉમેરાય છે": "are added", "કાઢી": "removed", "કાઢો": "remove",
    "શોધ": "search", "તપાસ્યું": "checked", "તપાસી રહ્યા છીએ…": "checking…", "ચકાસો": "verify",
    "ચકાસાયેલ": "verified", "ચકાસીએ": "let us verify", "સાચવો": "save", "સચવાયો": "saved",
    "સચવાઈ": "saved", "સચવાયું": "saved", "મળશે": "will be found", "મળ્યો": "found",
    "મળી": "found", "મળી નહીં": "was not found", "મળતી નથી": "not found", "ખોટો": "wrong",
    "ખોટી": "wrong", "ખોટું": "wrong", "સાચો": "correct", "સાચી": "correct",
    "નવી": "new", "નવા": "new", "જૂનું": "old", "હાલનો": "current",
    "હાલની": "current", "હાલનું": "current", "હવે": "now", "અહીં": "here",
    "ત્યાં": "there", "તમારી": "your", "તમારો": "your", "તમારું": "your",
    "તમારા": "your", "મારો": "my", "મારું": "my", "મારા": "my",
    "કે": "that", "એટલે": "so", "જો": "if", "તો": "then",
    "હોય તો": "if any", "વાળા": "of", "વાળી": "of", "વગર": "without",
    "સરખા": "matching", "સરખી": "matching", "સ્લેબ": "slab", "પ્રોવાઇડર": "provider",
    "ડ્રોપડાઉન": "dropdown", "મેનુ": "menu", "બટન": "button", "કોલમ": "column",
    "શીટ": "sheet", "કાર્ડ": "card", "ઇમેજ": "image", "સ્કેન": "scan",
    "ડિબગિંગ": "debugging", "જરૂર": "need", "રહ્યો છે": "is ongoing", "છે…": "…",
    "કરવાનું": "to do", "કરવાનો": "to do", "કરવી": "to do", "કરશો": "will do",
    "મોકલ્યો": "sent", "મોકલી": "sent", "મોકલાશે": "will be sent", "મોકલાઈ": "sent",
    "ડાઉનલોડ": "download", "અપલોડ": "upload", "ઇન્સ્ટોલ": "install", "રીસેટ": "reset",
    "રિસ્ટોર": "restore", "સિંક": "sync", "ઓનલાઇન": "online", "ઑફલાઇન": "offline",
    "ઓડિટ": "audit", "પેનલ": "panel", "પેજ": "page", "ટૅબ": "tab",
    "ટેબ": "tab", "લિંક": "link", "કી": "key", "ટોકન": "token",
    "વિસ્તાર": "area", "ધંધો": "business", "નોકરી": "job"
  });
  Object.assign(DICT.hi, {
    "પસંદ કરેલી": "चुनी हुई", "પસંદ કરેલો": "चुना हुआ", "પસંદ કરવાનું": "चुनना", "પસંદગી": "चयन",
    "ચૂકવાયેલ": "चुकाया गया", "ક્લાઉડથી": "क्लाउड से", "લવાય છે…": "लाया जा रहा है…", "ખાલી": "खाली",
    "ખાલી કરી": "खाली किया", "ખાલી છે": "खाली है", "બનાવો": "बनाएँ", "બન્યું": "बना",
    "બનશે": "बनेगा", "બની": "बनी", "થઈ શક્યું નહીં": "नहीं हो सका", "જોડો": "जोड़ें",
    "જોડાઈ": "जुड़ गई", "જોડાયેલો": "जुड़ा हुआ", "જોડાયેલી": "जुड़ी हुई", "જોડાયેલું": "जुड़ा हुआ",
    "ઉમેરવી": "जोड़ना", "ઉમેરાય છે": "जोड़े जाते हैं", "કાઢી": "हटाई", "કાઢો": "हटाएँ",
    "શોધ": "खोज", "તપાસ્યું": "जाँचा", "તપાસી રહ્યા છીએ…": "जाँच रहे हैं…", "ચકાસો": "सत्यापित करें",
    "ચકાસાયેલ": "सत्यापित", "ચકાસીએ": "सत्यापित करें", "સાચવો": "सहेजें", "સચવાયો": "सहेजा गया",
    "સચવાઈ": "सहेजी गई", "સચવાયું": "सहेजा गया", "મળશે": "मिलेगा", "મળ્યો": "मिला",
    "મળી": "मिली", "મળી નહીં": "नहीं मिला", "મળતી નથી": "नहीं मिलती", "ખોટો": "ग़लत",
    "ખોટી": "ग़लत", "ખોટું": "ग़लत", "સાચો": "सही", "સાચી": "सही",
    "નવી": "नई", "નવા": "नए", "જૂનું": "पुराना", "હાલનો": "वर्तमान",
    "હાલની": "वर्तमान", "હાલનું": "वर्तमान", "હવે": "अब", "અહીં": "यहाँ",
    "ત્યાં": "वहाँ", "તમારી": "आपकी", "તમારો": "आपका", "તમારું": "आपका",
    "તમારા": "आपके", "મારો": "मेरा", "મારું": "मेरा", "મારા": "मेरे",
    "કે": "कि", "એટલે": "इसलिए", "જો": "अगर", "તો": "तो",
    "હોય તો": "अगर हो", "વાળા": "वाला", "વાળી": "वाली", "વગર": "बिना",
    "સરખા": "बराबर", "સરખી": "बराबर", "સ્લેબ": "स्लैब", "પ્રોવાઇડર": "प्रोवाइडर",
    "ડ્રોપડાઉન": "ड्रॉपडाउन", "મેનુ": "मेनू", "બટન": "बटन", "કોલમ": "कॉलम",
    "શીટ": "शीट", "કાર્ડ": "कार्ड", "ઇમેજ": "इमेज", "સ્કેન": "स्कैन",
    "ડિબગિંગ": "डिबगिंग", "જરૂર": "ज़रूरत", "રહ્યો છે": "चल रहा है", "છે…": "…",
    "કરવાનું": "करना", "કરવાનો": "करने का", "કરવી": "करना", "કરશો": "करेंगे",
    "મોકલ્યો": "भेजा", "મોકલી": "भेजी", "મોકલાશે": "भेजा जाएगा", "મોકલાઈ": "भेजी गई",
    "ડાઉનલોડ": "डाउनलोड", "અપલોડ": "अपलोड", "ઇન્સ્ટોલ": "इंस्टॉल", "રીસેટ": "रीसेट",
    "રિસ્ટોર": "रीस्टोर", "સિંક": "सिंक", "ઓનલાઇન": "ऑनलाइन", "ઑફલાઇન": "ऑफ़लाइन",
    "ઓડિટ": "ऑडिट", "પેનલ": "पैनल", "પેજ": "पृष्ठ", "ટૅબ": "टैब",
    "ટેબ": "टैब", "લિંક": "लिंक", "કી": "कुंजी", "ટોકન": "टोकन",
    "વિસ્તાર": "क्षेत्र", "ધંધો": "व्यवसाय", "નોકરી": "नौकरी"
  });
  /* ભાષા આવરણ પાસ 6: વારંવાર આવતા બાકી શબ્દો (ક્રિયાપદ, વિશેષણ, સંબંધબુદ્ધ શબ્દો). */
  Object.assign(DICT.en, {
    "પસંદ": "choice", "નહીં": "not", "લોગિન": "login", "અરજી": "application",
    "થયો": "done", "થયા": "done", "બંને": "both", "ડિવાઇસ": "device",
    "ઉપકરણ": "device", "ક્લાઉડ": "cloud", "પહેલે": "first", "પહેલાં": "earlier",
    "પહેલી": "first", "પહેલો": "first", "સેટ": "set", "દંડ": "penalty",
    "કર્યું": "did", "કર્યો": "did", "એડમિનને": "to the admin", "બીજા": "other",
    "બીજું": "the other", "બીજી": "other", "નોંધાયેલ": "registered", "નોંધાયેલા": "registered",
    "રજિસ્ટ્રેશન": "registration", "મળ્યું": "found", "બદલવા": "to change", "બદલવાની": "to change",
    "બદલ્યું": "changed", "પ્રયાસ": "attempt", "પરવાનગી": "permission", "જોઈએ": "needed",
    "જામીન": "guarantor", "જામીનદાર": "guarantor", "ક્લિક": "click", "કરીને": "by doing",
    "કરવા": "to do", "કરવાની": "to do", "કરતાં": "than", "અંક": "digit",
    "ફક્ત": "only", "કહો": "tell", "ઈમેલ": "email", "ફી": "fee",
    "ખાતા": "account", "વાર": "time", "વાપરો": "use", "પૂરો": "complete",
    "પૂરું": "complete", "નવો": "new", "ગેટવે": "gateway", "ઓછા": "at least",
    "આવશે": "will come", "અલગ": "separate", "શકાયો": "could be", "વિશ્વાસપાત્ર": "trusted",
    "લેજર": "ledger", "મોકલાયો": "sent", "માહિતી": "information", "પાર્ટીનું": "party's",
    "તરીકે": "as", "તપાસી": "checked", "કરેલા": "done", "આપવા": "to give",
    "આપમેળે": "automatically", "અક્ષર": "character", "હોવી": "to be", "સાઇન": "sign",
    "સફળ": "successful", "શેર": "share", "શરૂ": "start", "શકે": "can",
    "શકાયું": "could", "શક્યું": "possible", "વિકલ્પ": "option", "લેટેસ્ટ": "latest",
    "લાગુ": "applied", "મર્જ": "merge", "નકલ": "copy", "છો": "leave",
    "ચેક": "cheque", "ગોઠવો": "set up", "ગોઠવણી": "settings", "ગોઠવાયેલું": "is set up",
    "ગઈ": "went", "ઓટો": "auto", "હેડર": "header", "હાલ": "current",
    "સેવા": "service", "સુધારવા": "to edit", "સિંગલ": "single", "સર્વર": "server",
    "સભ્યનાં": "members'", "સભ્યનું": "member's", "સભ્યના": "of the member", "વૈકલ્પિક": "optional",
    "રહેશે": "will remain", "મોકલવા": "to send", "મુખ્ય": "main", "મંગાવો": "request",
    "ભૂલાયો": "forgotten", "બ્રાઉઝર": "browser", "બન્યો": "created", "બનેલું": "created",
    "ફેરફાર": "change", "ફાઇલથી": "from the file", "પ્રમાણે": "as per", "પાસવર્ડથી": "with the password",
    "ચકાસી": "checked", "ગણાય": "counts", "ખુલશે": "will open", "હાલમાં": "currently",
    "કોણે": "who", "ક્યારે": "when", "શું": "what", "તે": "it",
    "જોડાયું": "connected", "એક્સેલ": "Excel", "એક્સેલમાં": "in Excel", "એક્સેલ બનાવો": "Create Excel",
    "સ્વીકાર": "accept", "ગણતરી": "calculation", "રેકર્ડ": "record", "ઇમેલથી": "by email",
    "શકો": "can", "થઈ શકે": "can be", "પેજના": "of the page", "પાના": "pages",
    "પાનાં": "pages", "છેલ્લે": "last", "છેલ્લું": "last", "છેલ્લી": "last",
    "ખાતું મળ્યું": "account found", "સરખા નંબરે": "with the same number", "તૈયાર નથી": "not ready", "ઉપલબ્ધ નથી": "not available",
    "સેકન્ડ": "second", "રાહ": "wait", "માસિક": "monthly", "વારંવાર": "again and again",
    "ટકરાવ": "conflict", "ટૂંકી": "short", "ટૂંકું": "short", "સરળ": "easy",
    "ચોખ્ખો": "clean", "ચોખ્ખી": "clean", "વેબહૂક": "webhook", "કસ્ટમ": "custom",
    "મેનેજર": "manager", "ડુપ્લિકેટ": "duplicate", "સ્લોટ": "slot", "તકરાર": "dispute",
    "વાંધો": "objection", "કારોબારી": "executive", "ગ્રાહ્ય": "acceptable", "સળંગ": "consecutive",
    "પાસબુક": "passbook", "વહીવટ": "administration", "વ્યક્તિગત": "personal", "વ્યક્તિ": "person",
    "અન્ય": "other", "બાબત": "matter"
  });
  Object.assign(DICT.hi, {
    "પસંદ": "पसंद", "નહીં": "नहीं", "લોગિન": "लॉगिन", "અરજી": "आवेदन",
    "થયો": "हुआ", "થયા": "हुए", "બંને": "दोनों", "ડિવાઇસ": "डिवाइस",
    "ઉપકરણ": "उपकरण", "ક્લાઉડ": "क्लाउड", "પહેલે": "पहले", "પહેલાં": "पहले",
    "પહેલી": "पहली", "પહેલો": "पहला", "સેટ": "सेट", "દંડ": "जुर्माना",
    "કર્યું": "किया", "કર્યો": "किया", "એડમિનને": "एडमिन को", "બીજા": "दूसरे",
    "બીજું": "दूसरा", "બીજી": "दूसरी", "નોંધાયેલ": "पंजीकृत", "નોંધાયેલા": "पंजीकृत",
    "રજિસ્ટ્રેશન": "पंजीकरण", "મળ્યું": "मिला", "બદલવા": "बदलने", "બદલવાની": "बदलने की",
    "બદલ્યું": "बदला", "પ્રયાસ": "प्रयास", "પરવાનગી": "अनुमति", "જોઈએ": "चाहिए",
    "જામીન": "जमानत", "જામીનદાર": "जमानतदार", "ક્લિક": "क्लिक", "કરીને": "करके",
    "કરવા": "करने", "કરવાની": "करने की", "કરતાં": "से", "અંક": "अंक",
    "ફક્ત": "केवल", "કહો": "बोलें", "ઈમેલ": "ईमेल", "ફી": "शुल्क",
    "ખાતા": "खाता", "વાર": "बार", "વાપરો": "उपयोग करें", "પૂરો": "पूरा",
    "પૂરું": "पूरा", "નવો": "नया", "ગેટવે": "गेटवे", "ઓછા": "कम",
    "આવશે": "आएगा", "અલગ": "अलग", "શકાયો": "जा सका", "વિશ્વાસપાત્ર": "विश्वसनीय",
    "લેજર": "लेजर", "મોકલાયો": "भेजा गया", "માહિતી": "जानकारी", "પાર્ટીનું": "पार्टी का",
    "તરીકે": "के रूप में", "તપાસી": "जाँची", "કરેલા": "किए हुए", "આપવા": "देने",
    "આપમેળે": "स्वतः", "અક્ષર": "अक्षर", "હોવી": "होनी", "સાઇન": "साइन",
    "સફળ": "सफल", "શેર": "साझा", "શરૂ": "शुरू", "શકે": "सकता",
    "શકાયું": "सका", "શક્યું": "मुमकिन", "વિકલ્પ": "विकल्प", "લેટેસ્ટ": "नवीनतम",
    "લાગુ": "लगाया", "મર્જ": "मर्ज", "નકલ": "नकल", "છો": "छोड़ें",
    "ચેક": "चेक", "ગોઠવો": "सेट करें", "ગોઠવણી": "सेटिंग", "ગોઠવાયેલું": "सेट है",
    "ગઈ": "गई", "ઓટો": "ऑटो", "હેડર": "हेडर", "હાલ": "हाल",
    "સેવા": "सेवा", "સુધારવા": "सुधारने", "સિંગલ": "सिंगल", "સર્વર": "सर्वर",
    "સભ્યનાં": "सदस्यों के", "સભ્યનું": "सदस्य का", "સભ્યના": "सदस्य के", "વૈકલ્પિક": "वैकल्पिक",
    "રહેશે": "रहेगा", "મોકલવા": "भेजने", "મુખ્ય": "मुख्य", "મંગાવો": "मँगवाएँ",
    "ભૂલાયો": "भूला", "બ્રાઉઝર": "ब्राउज़र", "બન્યો": "बना", "બનેલું": "बना हुआ",
    "ફેરફાર": "बदलाव", "ફાઇલથી": "फ़ाइल से", "પ્રમાણે": "अनुसार", "પાસવર્ડથી": "पासवर्ड से",
    "ચકાસી": "जाँची", "ગણાય": "गिना जाता", "ખુલશે": "खुलेगा", "હાલમાં": "वर्तमान में",
    "કોણે": "किसने", "ક્યારે": "कब", "શું": "क्या", "તે": "वह",
    "જોડાયું": "जुड़ा", "એક્સેલ": "एक्सेल", "એક્સેલમાં": "एक्सेल में", "એક્સેલ બનાવો": "एक्सेल बनाएँ",
    "સ્વીકાર": "स्वीकार", "ગણતરી": "गणना", "રેકર્ડ": "रिकॉर्ड", "ઇમેલથી": "ईमेल से",
    "શકો": "सकते", "થઈ શકે": "हो सकता", "પેજના": "पृष्ठ के", "પાના": "पृष्ठ",
    "પાનાં": "पृष्ठ", "છેલ્લે": "आख़िर में", "છેલ્લું": "आख़िरी", "છેલ્લી": "आख़िरी",
    "ખાતું મળ્યું": "खाता मिला", "સરખા નંબરે": "एक ही नंबर पर", "તૈયાર નથી": "तैयार नहीं", "ઉપલબ્ધ નથી": "उपलब्ध नहीं",
    "સેકન્ડ": "सेकंड", "રાહ": "इंतज़ार", "માસિક": "मासिक", "વારંવાર": "बार-बार",
    "ટકરાવ": "टकराव", "ટૂંકી": "छोटी", "ટૂંકું": "छोटा", "સરળ": "आसान",
    "ચોખ્ખો": "साफ़", "ચોખ્ખી": "साफ़", "વેબહૂક": "वेबहूक", "કસ્ટમ": "कस्टम",
    "મેનેજર": "मैनेजर", "ડુપ્લિકેટ": "डुप्लिकेट", "સ્લોટ": "स्लॉट", "તકરાર": "विवाद",
    "વાંધો": "आपत्ति", "કારોબારી": "कार्यकारी", "ગ્રાહ્ય": "स्वीकार्य", "સળંગ": "लगातार",
    "પાસબુક": "पासबुक", "વહીવટ": "प्रशासन", "વ્યક્તિગત": "व्यक्तिगत", "વ્યક્તિ": "व्यक्ति",
    "અન્ય": "अन्य", "બાબત": "विषय"
  });
  /* ભાષા આવરણ પાસ 7: સંખ્યાશબ્દ, ઈશારા-શબ્દો (આ/તે) અને સૌથી વધુ દેખાતા સંદેશા —
 એટલે અંગ્રેજી/હિંદી મોડમાં કોઈ જૂટ લખાણ બચે નહીં. */
  Object.assign(DICT.en, {
    "ખાતરી": "confirmation", "રંગ": "colour", "કદ": "size", "ભૂમિકા": "role",
    "અધિકાર": "rights", "કઈ": "which", "બમણી": "duplicate", "સંગ્રહિત": "saved",
    "તૂટેલો": "broken", "સેશન": "session", "ડિફૉલ્ટ": "default", "દૃશ્ય": "view",
    "બાજુનું": "side", "મેન્યુઅલ": "manual", "તપાસ": "check", "તપાસવા": "to check",
    "જોડાણ": "connection", "ખુલ્લું": "open", "ખુલી": "opened", "દેખાશે": "will appear",
    "દેખાય": "appears", "જોડી": "pair", "જોડ": "pair", "ભેગું": "merged",
    "માધ્યમ": "medium", "સૂચવ્યો": "suggested", "ખૂટે": "missing", "આપેલી": "given",
    "ચૂકવણી": "payment", "વાત": "chat", "તાજું": "refresh", "તાજું કરો": "refresh",
    "તાજેતરના": "recent", "સેવ કરેલા": "kept", "ચાલુ છે": "is on", "ચાલુ રાખો": "keep it on",
    "ચાલી": "ran", "ચાલશે": "will work", "ચાલે": "works", "કરવો": "to do",
    "થઈ ગયો": "is done", "થઈ ગઈ": "is done", "થઈ રહી છે": "is going on", "થાય છે": "happens",
    "થતા": "when", "રહ્યા છીએ": "are", "છીએ": "are", "શકો છો": "can",
    "કરો કે": "do or", "આ ફોર્મ ડિલીટ કરવું?": "Delete this form?", "આ લોગિન ડિલીટ કરવું?": "Delete this login?", "આ અરજી નામંજૂર કરવી?": "Reject this application?",
    "આ હપ્તો ડિલીટ કરવો?": "Delete this instalment?", "પાસવર્ડ સેટ કરો": "Set the password", "હવે પાસવર્ડ સેટ કરો": "Now set the password", "તમારો ઇમેલ તપાસો": "Check your email",
    "બંને માધ્યમ ચકાસો": "Verify both channels", "પહેલા ખાતરી કે તમે જ છો": "First confirm that it is you", "બધી પાર્ટી માટે એક જ QR": "One QR for all parties", "સર્વર સેશન જોડાયેલું નથી": "The server session is not connected",
    "નવું વર્ઝન ઉપલબ્ધ છે — v": "A new version is available — v", "✓ ડિફૉલ્ટ દૃશ્ય સેવ થયું": "✓ Default view saved", "એડમિને ઉમેરેલો નંબર નાખો": "Enter the number added by the Admin", "કઈ ભૂમિકાને શું અધિકાર છે": "Which role has which rights",
    "ભાષા, રંગ અને અક્ષરનું કદ": "Language, colour and text size", "વિભાગ · જૂના ID સેવ કરેલા": "Section · old IDs kept", "સભ્યનું લોગિન બનેલું છે": "The member already has a login", "બાજુનું મેનુ બંધ કર્યું": "Closed the side menu",
    "🔒 બંધ — ફરી બ્લોક થશે": "🔒 Off — it will be blocked again", "એક સમયે એક જ પ્રોવાઇડર": "One provider at a time", "પાર્ટી પસંદ કરો કે લખો": "Select or type the party", "પાસવર્ડ કે ઇમેલ OTP": "Password or email OTP",
    "ઇમેલ વેરિફાય થઈ ગયો": "Email verified", "રિપોર્ટ અહીં દેખાશે": "The report will appear here", "મેન્યુઅલ પસંદગી કરો": "Choose manually", "તાજેતરના sign-in જુઓ": "See recent sign-ins",
    "GitHub તપાસ નિષ્ફળ": "GitHub check failed", "એપ અપડેટ થઈ રહી છે": "The app is updating", "— તપાસવા ક્લિક કરો": "— click to check", "પહેલી ચૂકવણી તારીખ": "First payment date",
    "છેલ્લી ચૂકવણી તારીખ": "Last payment date", "સમાન રકમ અને તારીખ": "Same amount and date", "રકમ 0 કે નકારાત્મક": "Amount is 0 or negative", "ખાતું ભેગું કર્યું": "Merged the account",
    "✅ પહેલેથી પૂર્ણ છે": "✅ Already complete", "❌ અરજી નામંજૂર થઈ": "❌ Application rejected", "⚠️ રસીદ ખુલી નહીં": "⚠️ The receipt could not open", "પિતાનું પૂરું નામ": "Father's full name",
    "બધાં ખાનાં ભરો.": "Fill all the fields.", "🔄 Sync થાય છે…": "🔄 Syncing…", "🔄 તાજું થાય છે…": "🔄 Refreshing…", "🔄 અત્યારે તાજું કરો": "🔄 Refresh now",
    "સેવ કરી રહ્યું છે…": "Saving…", "ચકાસી રહ્યા છીએ…": "Checking…", "✅ હિસાબ ચોખ્ખો છે": "✅ The ledger is clean", "આ એક્સેલ ફાઇલ નથી": "This is not an Excel file",
    "કોઈએ ડિલીટ કર્યું": "Someone deleted it", "અલગ રાખ્યું ✔": "Kept separate ✔", "છેલ્લે બદલાયેલ": "Last modified", "બીજો ડિલીટ કરો": "Delete the other one",
    "દંડ/ફી દૂર કરી": "Removed the penalty/fee", "દંડ/ફી 0 કરો": "Set penalty/fee to 0", "🧹 દંડ/ફી 0 કરી": "Penalty/fee set to 0", "દંડ પસંદ કરો": "Select the penalty",
    "શરૂઆતની બાકી": "Opening balance", "⚠️ આ પ્રકાર પહેલેથી છે": "⚠️ This type already exists", "જવાબ ખોટો છે.": "The answer is wrong.", "ક્લાઉડ પર નથી": "Not on the cloud",
    "ની ચાવી સચવાઈ": "key saved", "પાછલા પાના પર": "To the previous page", "મુખ્ય પાના પર": "To the main page", "Admin સાથે વાત": "Chat with the Admin",
    "સુધારો સૂચવ્યો": "Suggested a correction", "⚠️ અયોગ્ય નંબર": "⚠️ Invalid number", "સંદેશ / વિનંતી": "Message / request", "એપ ઇન્સ્ટોલેશન": "App installation",
    "✅ ચુકવણી જમા થઈ": "✅ Payment credited", "કેટેગરી ખૂટે છે": "Category is missing", "મંડળ સાથે વાતચીત": "Chat with the association", "એન્ટ્રી અપડેટ થઈ": "Entry updated",
    "API કી / Auth કી": "API key / Auth key", "ચકાસણી ચાલી નહીં:": "Verification did not run:", "ટેસ્ટ SMS મોકલાયો": "Test SMS sent", "ટેસ્ટ SMS મોકલાયો નથી": "Test SMS was not sent",
    "✅ સર્વર જોડાણ સફળ!": "✅ Server connection successful!", "❌ સર્વર જોડાણ નિષ્ફળ:": "❌ Server connection failed:", "તરીકે છે, પંક્તિમાં": "as it is, in the row", "ટૂંકી જોડીની ગોઠવણી": "Short-pair settings",
    "બધા વિકલ્પો પર પાછા": "Back to all options", "❌ Repo ન બન્યો: HTTP": "❌ Repo could not be created: HTTP", "યોગ્ય ઈમેલ આઈડી લખો.": "Enter a valid email ID.", "અંકનો કોડ મોકલ્યો છે": "sent the digit code",
    "હવે લોગિન કરી શકો છો": "You can log in now", "આ એકાઉન્ટ મળ્યું નથી.": "This account was not found.", "📲 iPhone પર એપ બનાવો": "📲 Create the app on iPhone", "✅ સંપૂર્ણ ચૂકવાઈ ગયું": "✅ Fully paid",
    "Party રજિસ્ટ્રેશન પૂર્ણ થયું": "Party registration complete", "નવા ઇમેલ પર OTP જરૂરી": "OTP on the new email is required", "આ એકાઉન્ટમાં ઇમેલ નથી": "This account has no email", "સંગ્રહિત ડેટા તૂટેલો છે:": "Saved data is broken:",
    "✅ તમારી લોન અરજી મંજૂર થઈ": "✅ Your loan application was approved", "🗑️ બમણી એન્ટ્રી ડિલીટ થઈ": "🗑️ Duplicate entry deleted", "એક જ નામના બે સભ્ય:": "Two members with the same name:", "એક જ મોબાઇલ બે સભ્યમાં:": "One mobile on two members:",
    "જોડ સરખા નંબરે ·": "Pair with the same number ·", "નો સ્લેબ ડિલીટ કરવો?": "Delete the slab?", "આ પ્રકાર": "this type", "આ એન્ટ્રી": "this entry",
    "આ સભ્ય": "this member", "આ પાર્ટી": "this party", "આ વિભાગ": "this section", "આ ખાતું": "this account",
    "આ ફોર્મ": "this form", "આ લોન": "this loan", "આ અરજી": "this application", "આ એકાઉન્ટ": "this account",
    "આ ડિવાઇસ": "this device", "આ રકમ": "this amount", "આ નંબર": "this number", "આ કોડ": "this code",
    "આ સંદેશ": "this message", "આ જ": "the same", "આ": "this", "એક": "one",
    "બે": "two", "ત્રણ": "three", "ચાર": "four", "પાંચ": "five",
    "છ": "six", "સાત": "seven", "આઠ": "eight", "નવ": "nine",
    "દસ": "ten", "સો": "hundred", "હજાર": "thousand", "લાખ": "lakh",
    "કરોડ": "crore"
  });
  Object.assign(DICT.hi, {
    "ખાતરી": "पुष्टि", "રંગ": "रंग", "કદ": "आकार", "ભૂમિકા": "भूमिका",
    "અધિકાર": "अधिकार", "કઈ": "कौन", "બમણી": "डुप्लिकेट", "સંગ્રહિત": "सहेजा हुआ",
    "તૂટેલો": "टूटा", "સેશન": "सत्र", "ડિફૉલ્ટ": "डिफ़ॉल्ट", "દૃશ્ય": "दृश्य",
    "બાજુનું": "साइड", "મેન્યુઅલ": "मैनुअल", "તપાસ": "जाँच", "તપાસવા": "जाँचने",
    "જોડાણ": "कनेक्शन", "ખુલ્લું": "खुला", "ખુલી": "खुली", "દેખાશે": "दिखेगा",
    "દેખાય": "दिखता", "જોડી": "जोड़ी", "જોડ": "जोड़ा", "ભેગું": "मिलाया",
    "માધ્યમ": "माध्यम", "સૂચવ્યો": "सुझाया", "ખૂટે": "कमी", "આપેલી": "दी गई",
    "ચૂકવણી": "भुगतान", "વાત": "बात", "તાજું": "ताज़ा", "તાજું કરો": "ताज़ा करें",
    "તાજેતરના": "हाल के", "સેવ કરેલા": "सहेजे हुए", "ચાલુ છે": "चालू है", "ચાલુ રાખો": "चालू रखें",
    "ચાલી": "चली", "ચાલશે": "चलेगा", "ચાલે": "चलता", "કરવો": "करना",
    "થઈ ગયો": "हो गया", "થઈ ગઈ": "हो गई", "થઈ રહી છે": "हो रही है", "થાય છે": "होता",
    "થતા": "जब", "રહ્યા છીએ": "रहे हैं", "છીએ": "हैं", "શકો છો": "सकते हैं",
    "કરો કે": "करें या", "આ ફોર્મ ડિલીટ કરવું?": "यह फ़ॉर्म हटाएँ?", "આ લોગિન ડિલીટ કરવું?": "यह लॉगिन हटाएँ?", "આ અરજી નામંજૂર કરવી?": "यह आवेदन अस्वीकार करें?",
    "આ હપ્તો ડિલીટ કરવો?": "यह किस्त हटाएँ?", "પાસવર્ડ સેટ કરો": "पासवर्ड सेट करें", "હવે પાસવર્ડ સેટ કરો": "अब पासवर्ड सेट करें", "તમારો ઇમેલ તપાસો": "अपना ईमेल जाँचें",
    "બંને માધ્યમ ચકાસો": "दोनों माध्यम सत्यापित करें", "પહેલા ખાતરી કે તમે જ છો": "पहले पुष्टि करें कि आप ही हैं", "બધી પાર્ટી માટે એક જ QR": "सभी पार्टी के लिए एक ही QR", "સર્વર સેશન જોડાયેલું નથી": "सर्वर सत्र नहीं जुड़ा",
    "નવું વર્ઝન ઉપલબ્ધ છે — v": "नया संस्करण उपलब्ध है — v", "✓ ડિફૉલ્ટ દૃશ્ય સેવ થયું": "✓ डिफ़ॉल्ट दृश्य सहेजा गया", "એડમિને ઉમેરેલો નંબર નાખો": "एडमिन द्वारा जोड़ा नंबर डालें", "કઈ ભૂમિકાને શું અધિકાર છે": "किस भूमिका के क्या अधिकार हैं",
    "ભાષા, રંગ અને અક્ષરનું કદ": "भाषा, रंग और अक्षर का आकार", "વિભાગ · જૂના ID સેવ કરેલા": "अनुभाग · पुराने ID सहेजे", "સભ્યનું લોગિન બનેલું છે": "सदस्य का लॉगिन पहले से बना है", "બાજુનું મેનુ બંધ કર્યું": "साइड मेनू बंद किया",
    "🔒 બંધ — ફરી બ્લોક થશે": "🔒 बंद — फिर ब्लॉक होगा", "એક સમયે એક જ પ્રોવાઇડર": "एक समय में एक ही प्रोवाइडर", "પાર્ટી પસંદ કરો કે લખો": "पार्टी चुनें या लिखें", "પાસવર્ડ કે ઇમેલ OTP": "पासवर्ड या ईमेल OTP",
    "ઇમેલ વેરિફાય થઈ ગયો": "ईमेल सत्यापित हो गया", "રિપોર્ટ અહીં દેખાશે": "रिपोर्ट यहाँ दिखेगी", "મેન્યુઅલ પસંદગી કરો": "मैनुअल रूप से चुनें", "તાજેતરના sign-in જુઓ": "हाल के sign-in देखें",
    "GitHub તપાસ નિષ્ફળ": "GitHub जाँच विफल", "એપ અપડેટ થઈ રહી છે": "ऐप अपडेट हो रहा है", "— તપાસવા ક્લિક કરો": "— जाँचने के लिए क्लिक करें", "પહેલી ચૂકવણી તારીખ": "पहली भुगतान तिथि",
    "છેલ્લી ચૂકવણી તારીખ": "आख़िरी भुगतान तिथि", "સમાન રકમ અને તારીખ": "एक ही राशि और तिथि", "રકમ 0 કે નકારાત્મક": "राशि 0 या ऋणात्मक", "ખાતું ભેગું કર્યું": "खाता मिलाया",
    "✅ પહેલેથી પૂર્ણ છે": "✅ पहले से पूर्ण", "❌ અરજી નામંજૂર થઈ": "❌ आवेदन अस्वीकृत हुआ", "⚠️ રસીદ ખુલી નહીં": "⚠️ रसीद नहीं खुली", "પિતાનું પૂરું નામ": "पिता का पूरा नाम",
    "બધાં ખાનાં ભરો.": "सभी खाने भरें।", "🔄 Sync થાય છે…": "🔄 सिंक हो रहा है…", "🔄 તાજું થાય છે…": "🔄 ताज़ा हो रहा है…", "🔄 અત્યારે તાજું કરો": "🔄 अभी ताज़ा करें",
    "સેવ કરી રહ્યું છે…": "सहेजा जा रहा है…", "ચકાસી રહ્યા છીએ…": "जाँच रहे हैं…", "✅ હિસાબ ચોખ્ખો છે": "✅ खाता साफ़ है", "આ એક્સેલ ફાઇલ નથી": "यह Excel फ़ाइल नहीं है",
    "કોઈએ ડિલીટ કર્યું": "किसी ने हटा दिया", "અલગ રાખ્યું ✔": "अलग रखा ✔", "છેલ્લે બદલાયેલ": "आख़िरी बदलाव", "બીજો ડિલીટ કરો": "दूसरा हटाएँ",
    "દંડ/ફી દૂર કરી": "जुर्माना/शुल्क हटाया", "દંડ/ફી 0 કરો": "जुर्माना/शुल्क 0 करें", "🧹 દંડ/ફી 0 કરી": "जुर्माना/शुल्क 0 किया", "દંડ પસંદ કરો": "जुर्माना चुनें",
    "શરૂઆતની બાકી": "प्रारंभिक शेष", "⚠️ આ પ્રકાર પહેલેથી છે": "⚠️ यह प्रकार पहले से है", "જવાબ ખોટો છે.": "उत्तर ग़लत है।", "ક્લાઉડ પર નથી": "क्लाउड पर नहीं",
    "ની ચાવી સચવાઈ": "कुंजी सहेजी गई", "પાછલા પાના પર": "पिछले पृष्ठ पर", "મુખ્ય પાના પર": "मुख्य पृष्ठ पर", "Admin સાથે વાત": "एडमिन से बात",
    "સુધારો સૂચવ્યો": "सुझाव दिया", "⚠️ અયોગ્ય નંબર": "⚠️ अमान्य नंबर", "સંદેશ / વિનંતી": "संदेश / अनुरोध", "એપ ઇન્સ્ટોલેશન": "ऐप इंस्टॉलेशन",
    "✅ ચુકવણી જમા થઈ": "✅ भुगतान जमा हुआ", "કેટેગરી ખૂટે છે": "श्रेणी नहीं है", "મંડળ સાથે વાતચીત": "संघ से बातचीत", "એન્ટ્રી અપડેટ થઈ": "एंट्री अपडेट हुई",
    "API કી / Auth કી": "API कुंजी / Auth कुंजी", "ચકાસણી ચાલી નહીં:": "सत्यापन नहीं चला:", "ટેસ્ટ SMS મોકલાયો": "परीक्षण SMS भेजा", "ટેસ્ટ SMS મોકલાયો નથી": "परीक्षण SMS नहीं भेजा",
    "✅ સર્વર જોડાણ સફળ!": "✅ सर्वर कनेक्शन सफल!", "❌ સર્વર જોડાણ નિષ્ફળ:": "❌ सर्वर कनेक्शन विफल:", "તરીકે છે, પંક્તિમાં": "जैसे हैं, पंक्ति में", "ટૂંકી જોડીની ગોઠવણી": "छोटी जोड़ी सेटिंग",
    "બધા વિકલ્પો પર પાછા": "सभी विकल्पों पर वापस", "❌ Repo ન બન્યો: HTTP": "❌ Repo नहीं बना: HTTP", "યોગ્ય ઈમેલ આઈડી લખો.": "सही ईमेल आईडी लिखें।", "અંકનો કોડ મોકલ્યો છે": "अंकों का कोड भेजा है",
    "હવે લોગિન કરી શકો છો": "अब आप लॉगिन कर सकते हैं", "આ એકાઉન્ટ મળ્યું નથી.": "यह खाता नहीं मिला।", "📲 iPhone પર એપ બનાવો": "📲 iPhone पर ऐप बनाएँ", "✅ સંપૂર્ણ ચૂકવાઈ ગયું": "✅ पूर्णतः चुकाया गया",
    "Party રજિસ્ટ્રેશન પૂર્ણ થયું": "पार्टी पंजीकरण पूर्ण हुआ", "નવા ઇમેલ પર OTP જરૂરી": "नए ईमेल पर OTP ज़रूरी है", "આ એકાઉન્ટમાં ઇમેલ નથી": "इस खाते में ईमेल नहीं", "સંગ્રહિત ડેટા તૂટેલો છે:": "सहेजा डेटा टूटा है:",
    "✅ તમારી લોન અરજી મંજૂર થઈ": "✅ आपका ऋण आवेदन स्वीकृत हुआ", "🗑️ બમણી એન્ટ્રી ડિલીટ થઈ": "🗑️ डुप्लिकेट एंट्री हटाई गई", "એક જ નામના બે સભ્ય:": "एक ही नाम के दो सदस्य:", "એક જ મોબાઇલ બે સભ્યમાં:": "एक मोबाइल दो सदस्यों में:",
    "જોડ સરખા નંબરે ·": "जोड़ी एक ही नंबर ·", "નો સ્લેબ ડિલીટ કરવો?": "स्लैब हटाएँ?", "આ પ્રકાર": "यह प्रकार", "આ એન્ટ્રી": "यह एंट्री",
    "આ સભ્ય": "यह सदस्य", "આ પાર્ટી": "यह पार्टी", "આ વિભાગ": "यह अनुभाग", "આ ખાતું": "यह खाता",
    "આ ફોર્મ": "यह फ़ॉर्म", "આ લોન": "यह ऋण", "આ અરજી": "यह आवेदन", "આ એકાઉન્ટ": "यह खाता",
    "આ ડિવાઇસ": "यह डिवाइस", "આ રકમ": "यह राशि", "આ નંબર": "यह नंबर", "આ કોડ": "यह कोड",
    "આ સંદેશ": "यह संदेश", "આ જ": "यही", "આ": "यह", "એક": "एक",
    "બે": "दो", "ત્રણ": "तीन", "ચાર": "चार", "પાંચ": "पाँच",
    "છ": "छह", "સાત": "सात", "આઠ": "आठ", "નવ": "नौ",
    "દસ": "दस", "સો": "सौ", "હજાર": "हज़ार", "લાખ": "लाख",
    "કરોડ": "करोड़"
  });
  /* ભાષા આવરણ પાસ 8: છેલ્લાં બાકી રહેલાં ટૂંકાં લેબલ/સતર્ક સંદેશા. */
  Object.assign(DICT.en, {
    "આગળનું પગલું": "Next step", "ખુલ્લું રાખ્યું": "Kept open", "⚠️ ડાઉનલોડ ન થયું": "⚠️ The download did not start", ": આઈડી વગરનો રેકોર્ડ": ": record without an ID",
    "✅ ખૂટતો પ્રકાર ફરી બન્યો": "✅ The missing type was recreated", "મંડળનું નામ, લોગો અને સહી": "Association name, logo and signature", "⚠️ ઇમેલ નથી — એડમિનને મળો": "⚠️ No email — meet the Admin", "· પહેલી વાર માઇગ્રેશન થયું": "· Migrated for the first time",
    "⚠️ રેકોર્ડ મળ્યો નથી": "⚠️ Record not found", "🔒 પરવાનગી નથી": "🔒 No permission", "🔍 નામ શોધો": "🔍 Search by name", "⚠️ કંઈક ભૂલ થઈ": "⚠️ Something went wrong"
  });
  Object.assign(DICT.hi, {
    "આગળનું પગલું": "अगला चरण", "ખુલ્લું રાખ્યું": "खुला रखा", "⚠️ ડાઉનલોડ ન થયું": "⚠️ डाउनलोड नहीं हुआ", ": આઈડી વગરનો રેકોર્ડ": ": बिना ID रिकॉर्ड",
    "✅ ખૂટતો પ્રકાર ફરી બન્યો": "✅ गुम प्रकार फिर बना", "મંડળનું નામ, લોગો અને સહી": "संघ का नाम, लोगो और हस्ताक्षर", "⚠️ ઇમેલ નથી — એડમિનને મળો": "⚠️ ईमेल नहीं — एडमिन से मिलें", "· પહેલી વાર માઇગ્રેશન થયું": "· पहली बार माइग्रेशन हुआ",
    "⚠️ રેકોર્ડ મળ્યો નથી": "⚠️ रिकॉर्ड नहीं मिला", "🔒 પરવાનગી નથી": "🔒 अनुमति नहीं", "🔍 નામ શોધો": "🔍 नाम खोजें", "⚠️ કંઈક ભૂલ થઈ": "⚠️ कुछ गड़बड़ हुई"
  });
  /* ભાષા આવરણ પાસ 9: બાકી રહેલાં બે key (એક runtime patch નો, એક prompt નો) અને દેખાં-કાર્ડ ની બે લેબલ. */
  Object.assign(DICT.en, {
    "ચાલુ હોય તો: Pending/Rejected લોન એન્ટ્રી યાદીમાં \"⏳ Pending\" બેજ સાથે દેખાશે, પણ ડેશબોર્ડ, કેટેગરી સારાંશ, રિપોર્ટ અને પ્રિન્ટના કુલ સરવાળામાંથી બાકાત રહેશે. Accept થતાં જ આપોઆપ ગણાવા લાગશે.": "If left active: that loan appears in the entry list with an \"⏳ Pending\" badge but stays out of the dashboard, category summary, reports and print totals; it is counted on its own as soon as it is accepted.",
    "Reject કારણ (Optional):": "Rejection reason (optional):",
    "રકમ શબ્દોમાં (હંમેશા ચાલુ)": "Amount in words (always on)",
    "☁️ ક્લાઉડનો નવો ડેટા આવી ગયો": "☁️ New data from the cloud has arrived",
    "☁️ પાર્ટી પોર્ટલને લેટેસ્ટ ડેટા મળી ગયો": "☁️ The Party portal got the latest data",
    "☁️ પેજ ખોલતાં ક્લાઉડનો તાજો ડેટા આવી ગયો": "☁️ Fresh data from the cloud arrived when the page opened",
    "☁️ ક્લાઉડથી નવા એકાઉન્ટ લવાયાં — હવે લોગીન કરો": "☁️ New accounts were pulled from the cloud — you can log in now"
  });
  Object.assign(DICT.hi, {
    "Reject કારણ (Optional):": "अस्वीकृति का कारण (वैकल्पिक):",
    "રકમ શબ્દોમાં (હંમેશા ચાલુ)": "राशि शब्दों में (हमेशा चालू)",
    "☁️ ક્લાઉડનો નવો ડેટા આવી ગયો": "☁️ क्लाउड का नया डेटा आ गया",
    "☁️ પાર્ટી પોર્ટલને લેટેસ્ટ ડેટા મળી ગયો": "☁️ पार्टी पोर्टल को ताज़ा डेटा मिल गया",
    "☁️ પેજ ખોલતાં ક્લાઉડનો તાજો ડેટા આવી ગયો": "☁️ पेज खोलते ही क्लाउड का ताज़ा डेटा आ गया",
    "☁️ ક્લાઉડથી નવા એકાઉન્ટ લવાયાં — હવે લોગીન કરો": "☁️ क्लाउड से नए खाते आ गए — अब लॉगिन करें"
  });
  /* ભાષા આવરણ પાસ 11: ભૂમિકા-અધિકાર, લોન સેટિંગ્સ અને ટોસ્ટની ટૂંકી લેબલ. */
  Object.assign(DICT.en, {
    "❌ ક્લાઉડમાંથી લવી શકાયું નહીં:": "❌ Could not pull from the cloud:", "બન્ને સરખાં:": "Both match:", "⚠️ પૂર્વાવલોકન ઉપલબ્ધ નથી": "⚠️ Preview is not available", "⚠️ પૂર્વાવલોકન માટે માહિતી નથી": "⚠️ Nothing to preview yet",
    "⚠️ પૂર્વાવલોકન બન્યું નહીં": "⚠️ The preview could not be built", "એન્ટ્રી સુધારવી / ડિલીટ": "Edit / delete an entry", "બધા સભ્યોનો હિસાબ જોવો": "See every member's ledger", "લોન અરજી ભરવી": "Fill a loan application",
    "બધી લોન જોવી": "See all loans", "લોન સેટિંગ્સ બદલવી": "Change loan settings", "બધા સભ્યોનું વિતરણ જોવું": "See the distribution of every member", "વિતરણ રેકોર્ડ ઉમેરવો / બદલવો": "Add / change a distribution record",
    "સભ્ય અને કેટેગરી બનાવવા": "Create members and categories", "સેટિંગ ખોલવું": "Open settings", "બેકઅપ / પુનઃસ્થાપન": "Backup / restore", "એન્ટ્રી ઉમેરવાનો અધિકાર નથી": "No permission to add an entry",
    "સેટિંગ ખોલવાનો અધિકાર નથી": "No permission to open settings", "ઉમેરી": "added", "સુધારી": "edited", "🧹 લોગ ખાલી કર્યો": "🧹 Log cleared",
    "➕ નવી ભૂમિકા ઉમેરી — નામ લખો": "➕ Role added — type its name", "પરવાનગી બદલી": "Permission changed", "બધું ડિફોલ્ટ પર લાવવું?": "Reset everything to defaults?", "ℹ️ ખાલી કરવા જેવો સંદેશ નથી": "ℹ️ There is no message to clear",
    "📩 નવો સંદેશ આવ્યો": "📩 New message received", "કટ-ઓફ તારીખ": "Cut-off date", "દંડ આકારણી તારીખ": "Penalty calculation date", "ગ્રેસ દિવસ": "Grace days",
    "ન્યૂનતમ જામીન": "Minimum guarantors", "તારીખે → આવતા મહિનાની": "date → next month's", "–31 તારીખે → બીજા મહિનાની": "–31st → the following month's", "તારીખ. પછી દર મહિને": "date, then every month",
    "તારીખે હપ્તો.": "instalment on the date.", "મી પૂરી થયા પછી": "after the term ends", "મીથી અધૂરા હપ્તા પર": "on the instalments left", "⚠️ ફોર્મ નંબર ડુપ્લિકેટ હતો —": "⚠️ The form number was a duplicate —",
    "આપ્યો": "given", "🔒 ફક્ત એડમીન મંજૂરી આપી શકે": "🔒 Only an admin can approve", "⚠️ જામીન નં.": "⚠️ Guarantor no.", "દંડ માફ કરવો?": "Waive the penalty?",
    "વસૂલ થયેલ": "Collected", "બાકી મૂળ": "Outstanding principal", "ઓવરડ્યુ સભ્યો": "Overdue members", "📥 લોન રજિસ્ટર ડાઉનલોડ થયું": "📥 Loan register downloaded",
    "⚠️ એક્સપોર્ટ શક્ય નથી": "⚠️ Export is not possible", "પહેલી કિસ્ત તારીખ": "First instalment date", "છેલ્લી કિસ્ત તારીખ": "Last instalment date", "ભરેલા હપ્તા": "Instalments paid",
    "હજુ કોઈ હપ્તો ભરાયો નથી.": "No instalment has been paid yet.", "હજુ કોઈ રેકોર્ડ નથી.": "There are no records yet.", "દંડ કે લોન-ફી વિતરણમાં ઘૂસ્યાં": "Penalty or loan-fee entered in the distribution", "⚠️ બંને પ્રકારનાં નામ અલગ રાખો": "⚠️ Keep the two type names different"
  });
  Object.assign(DICT.hi, {
    "❌ ક્લાઉડમાંથી લવી શકાયું નહીં:": "❌ क्लाउड से नहीं लाया जा सका:", "બન્ને સરખાં:": "दोनों मेल खाते हैं:", "⚠️ પૂર્વાવલોકન ઉપલબ્ધ નથી": "⚠️ पूर्वदृश्य उपलब्ध नहीं", "⚠️ પૂર્વાવલોકન માટે માહિતી નથી": "⚠️ पूर्वदृश्य के लिए जानकारी नहीं",
    "⚠️ પૂર્વાવલોકન બન્યું નહીં": "⚠️ पूर्वदृश्य नहीं बन सका", "એન્ટ્રી સુધારવી / ડિલીટ": "एंट्री सुधारें / हटाएँ", "બધા સભ્યોનો હિસાબ જોવો": "सभी सदस्यों का हिसाब देखें", "લોન અરજી ભરવી": "ऋण आवेदन भरें",
    "બધી લોન જોવી": "सभी ऋण देखें", "લોન સેટિંગ્સ બદલવી": "ऋण सेटिंग बदलें", "બધા સભ્યોનું વિતરણ જોવું": "सभी सदस्यों का वितरण देखें", "વિતરણ રેકોર્ડ ઉમેરવો / બદલવો": "वितरण रिकॉर्ड जोड़ें / बदलें",
    "સભ્ય અને કેટેગરી બનાવવા": "सदस्य और श्रेणी बनाएँ", "સેટિંગ ખોલવું": "सेटिंग खोलें", "બેકઅપ / પુનઃસ્થાપન": "बैकअप / पुनर्स्थापन", "એન્ટ્રી ઉમેરવાનો અધિકાર નથી": "एंट्री जोड़ने की अनुमति नहीं",
    "સેટિંગ ખોલવાનો અધિકાર નથી": "सेटिंग खोलने की अनुमति नहीं", "ઉમેરી": "जोड़ा", "સુધારી": "सुधारा", "🧹 લોગ ખાલી કર્યો": "🧹 लॉग खाली किया",
    "➕ નવી ભૂમિકા ઉમેરી — નામ લખો": "➕ नई भूमिका जोड़ी — नाम लिखें", "પરવાનગી બદલી": "अनुमति बदली", "બધું ડિફોલ્ટ પર લાવવું?": "सब डिफ़ॉल्ट पर ले जाएँ?", "ℹ️ ખાલી કરવા જેવો સંદેશ નથી": "ℹ️ हटाने के लिए कोई संदेश नहीं",
    "📩 નવો સંદેશ આવ્યો": "📩 नया संदेश आया", "કટ-ઓફ તારીખ": "कट-ऑफ तिथि", "દંડ આકારણી તારીખ": "जुर्माना गणना तिथि", "ગ્રેસ દિવસ": "ग्रस दिन",
    "ન્યૂનતમ જામીન": "न्यूनतम ज़ामिन", "તારીખે → આવતા મહિનાની": "तारीख़ → अगले महीने की", "–31 તારીખે → બીજા મહિનાની": "–31 तारीख़ → दूसरे महीने की", "તારીખ. પછી દર મહિને": "तारीख़, फिर हर महीने",
    "તારીખે હપ્તો.": "तारीख़ को किस्त।", "મી પૂરી થયા પછી": "अवधि पूरी होने के बाद", "મીથી અધૂરા હપ્તા પર": "अधूरी किस्तों पर", "⚠️ ફોર્મ નંબર ડુપ્લિકેટ હતો —": "⚠️ फ़ॉर्म नंबर डुप्लिकेट था —",
    "આપ્યો": "दिया", "🔒 ફક્ત એડમીન મંજૂરી આપી શકે": "🔒 केवल एडमिन स्वीकृति दे सकता है", "⚠️ જામીન નં.": "⚠️ ज़ामिन नं.", "દંડ માફ કરવો?": "जुर्माना माफ़ करें?",
    "વસૂલ થયેલ": "वसूल हुआ", "બાકી મૂળ": "बकाया मूल", "ઓવરડ્યુ સભ્યો": "समय-पार सदस्य", "📥 લોન રજિસ્ટર ડાઉનલોડ થયું": "📥 ऋण रजिस्टर डाउनलोड हुआ",
    "⚠️ એક્સપોર્ટ શક્ય નથી": "⚠️ निर्यात संभव नहीं", "પહેલી કિસ્ત તારીખ": "पहली किस्त की तिथि", "છેલ્લી કિસ્ત તારીખ": "आख़िरी किस्त की तिथि", "ભરેલા હપ્તા": "भरी गई किस्तें",
    "હજુ કોઈ હપ્તો ભરાયો નથી.": "अभी कोई किस्त नहीं भरी गई।", "હજુ કોઈ રેકોર્ડ નથી.": "अभी कोई रिकॉर्ड नहीं।", "દંડ કે લોન-ફી વિતરણમાં ઘૂસ્યાં": "जुर्माना या ऋण-शुल्क वितरण में मिलाया गया", "⚠️ બંને પ્રકારનાં નામ અલગ રાખો": "⚠️ दोनों प्रकारों के नाम अलग रखें"
  });
  /* ભાષા આવરણ પાસ 12: ક્લાઉડ સેટિંગ્સની લાંબી મદદ લાઇન (તકનિકી શબ્દો ત્યારેય અંગ્રેજી). */
  Object.assign(DICT.en, {
    "Supabase મુખ્ય Cloud Sync છે. GitHubને વધારાના private backup તરીકે ચાલુ કરી શકો છો.": "Supabase is the main Cloud Sync. You can keep GitHub on as an extra private backup.", "આ Publishable/anon key છે. Secret અથવા service-role key અહીં ક્યારેય ન નાખો.": "This is the publishable / anon key. Never put a secret or service-role key here.", "Project URLમાંનો project ref અહીં ન નાખો; Organization ID એક UUID છે.": "Do not paste the project ref from the Project URL here; the Organization ID is a UUID.", "આ કનેક્શન માત્ર સક્રિય Admin membership ધરાવતા વિશ્વાસપાત્ર Admin ડિવાઇસ માટે છે. OTP અથવા password સેવ થતો નથી; session આ browserમાં રહે છે.": "This connection is only for a trusted admin device with an active admin membership. OTP and passwords are never stored; the session stays in this browser."
  });
  Object.assign(DICT.hi, {
    "Supabase મુખ્ય Cloud Sync છે. GitHubને વધારાના private backup તરીકે ચાલુ કરી શકો છો.": "Supabase मुख्य Cloud Sync है. GitHub को अतिरिक्त निजी बैकअप के रूप में चालू रख सकते हैं.", "આ Publishable/anon key છે. Secret અથવા service-role key અહીં ક્યારેય ન નાખો.": "यह Publishable / anon key है. Secret या service-role key यहाँ कभी न डालें.", "Project URLમાંનો project ref અહીં ન નાખો; Organization ID એક UUID છે.": "Project URL वाला project ref यहाँ न डालें; Organization ID एक UUID है।", "આ કનેક્શન માત્ર સક્રિય Admin membership ધરાવતા વિશ્વાસપાત્ર Admin ડિવાઇસ માટે છે. OTP અથવા password સેવ થતો નથી; session આ browserમાં રહે છે.": "यह कनेक्शन केवल सक्रिय admin सदस्यता वाले विश्वसनीय admin डिवाइस के लिए है. OTP या password कभी सहेजे नहीं जाते; session इसी browser में रहता है."
  });
  /* ભાષા આવરણ પાસ 13: પાર્ટી પોર્ટલ, રજિસ્ટ્રેશન અને Admin recovery ની બધી જ જણકર લખાણ (site/party-*.js માંથી). */
  Object.assign(DICT.en, {
    "મારી મોકલેલી અરજીઓ અને સ્થિતિ": "My requests and their status", "તમે હજુ સુધી કોઈ ઓનલાઇન અરજી કે વિનંતી મોકલી નથી. નવી વિનંતી મોકલવા નીચે “✉️ નવી વિનંતી મોકલો” દબાવો.": "You have not sent any online request yet. To send one, tap “✉️ Send a new request” below.",
    "અરજીઓની સ્થિતિ લાવી શકાઈ નથી.": "The request status could not be loaded.", "એડમિનને વિનંતી મોકલો": "Send a request to the admin",
    "જેમ કે: હિસાબ અંગે પૂછપરછ": "For example: a question about my ledger", "તમારી વિનંતી લખો": "Write your request",
    "વિષય અને વિગતો લખો.": "Write the subject and the details.", "✅ તમારી વિનંતી એડમિનને મોકલાઈ.": "✅ Your request was sent to the admin.",
    "વિનંતી મોકલી શકાઈ નથી.": "The request could not be sent.", "લોનની માંગેલી રકમ (₹)": "Loan amount requested (₹)",
    "ઉદાહરણ: 50000": "Example: 50000", "લોનનો હેતુ": "Purpose of the loan",
    "લોન શા માટે જોઈએ છે?": "Why do you need the loan?", "ઉદાહરણ: લોન નંબર": "Example: loan number",
    "બદલવાનું કારણ": "Reason for the change", "કારણ લખો": "Write the reason",
    "આ અરજી સુરક્ષિત રીતે એડમિનને મોકલાશે. એડમિનની મંજૂરી પછી જ ફેરફાર અમલમાં આવશે.": "This request is sent to the admin securely. The change takes effect only after the admin approves it.", "જરૂરી વધારાની માહિતી": "Extra information needed",
    "અરજી મોકલી શકાઈ નથી.": "The application could not be sent.", "લોન લેનારનું નામ લખો.": "Write the name of the borrower.",
    "લોનની શરતો વાંચીને સ્વીકારો.": "Read and accept the loan terms.", "નવા જામીનદારની વિગતો ભરો.": "Fill the new guarantor's details.",
    "બદલવાનું કારણ લખો.": "Write the reason for the change.", "✅ અરજી એડમિનની સમીક્ષા માટે મોકલાઈ.": "✅ The application was sent for the admin's review.",
    "પાર્ટીની ઓનલાઇન વિનંતીઓ": "Online requests from parties", "હજુ કોઈ વિનંતી આવી નથી.": "No request has arrived yet.",
    "વિનંતીની સ્થિતિ": "Status of the request", "વિનંતીઓ લાવી શકાઈ નથી. Supabaseમાં migration લાગુ છે અને Admin જોડાયેલ છે તે તપાસો.": "Requests could not be loaded. Check that the Supabase migration is applied and the admin is connected.",
    "પાર્ટીની લોન અને જામીનદાર અરજીઓ": "Loan and guarantor applications", "હજુ કોઈ અરજી આવી નથી.": "No application has arrived yet.",
    "માંગેલી રકમ": "Amount requested", "લોન પાસ તારીખ": "Loan pass date",
    "ભરેલી રકમ": "Amount filled", "અરજીઓ લાવી શકાઈ નથી. Supabase migration અને Admin જોડાણ તપાસો.": "Applications could not be loaded. Check the Supabase migration and the admin connection.",
    "નવી સુવિધા માટે app refresh કરો.": "Refresh the app for the new feature.", "Invite link બનાવી શકાઈ નથી. Supabase migration અને Admin login તપાસો.": "The invite link could not be created. Check the Supabase migration and the admin login.",
    "🔁 જામીનદાર ફેરફાર ફોર્મમાં અરજી ભરાઈ — તપાસીને સેવ કરો": "🔁 A guarantor change was captured in the form — check it and save", "⚡ એડમિન તરફથી નવો હિસાબ અપડેટ થયો!": "⚡ The admin updated the ledger!",
    "🔔 એડમિને તમારી અરજી / વિનંતીની સ્થિતિ અપડેટ કરી!": "🔔 The admin updated the status of your application / request!", "પાસવર્ડ ઓછામાં ઓછા 8 અક્ષરનો હોવો જોઈએ.": "The password must be at least 8 characters long.",
    "આ ઈમેલ માટે Party પાસવર્ડ ખાતું મળ્યું નથી. પહેલા રજિસ્ટ્રેશન અથવા પાસવર્ડ સેટ કરો.": "No party password account was found for this email. Register or set a password first.", "યોગ્ય 10 અંકનો નોંધાયેલ મોબાઇલ નંબર નાખો.": "Enter the registered 10-digit mobile number.",
    "ઘણા પ્રયાસ થયા છે. થોડી વાર પછી ફરી પ્રયાસ કરો.": "Too many attempts. Try again after a little while.", "મોબાઇલ નંબર અથવા Party પાસવર્ડ ખોટો છે. (નવા સભ્ય હો તો નીચે “નવું પાર્ટી રજિસ્ટ્રેશન” પર ક્લિક કરો.)": "The mobile number or the party password is wrong. (If you are new, tap “New Party Registration (Verify Mobile)” below.)",
    "લોગિન થયું, પરંતુ Party ledger access મળ્યો નથી. Admin પાસે Sync અને permissions ચકાસાવો.": "You logged in, but the party ledger is not accessible. Ask the admin to check Sync and permissions.", "Party record synced નથી. Admin પાસે Partyની વિગતો Sync કરાવો.": "The party record is not synced. Ask the admin to sync your details.",
    "લોગિન માટે સર્વર સાથે જોડાણ ન થયું. ઇન્ટરનેટ તપાસીને ફરી પ્રયાસ કરો.": "The login could not reach the server. Check the internet and try again.", "યોગ્ય નોંધાયેલ ઈમેલ નાખો.": "Enter the registered email address.",
    "ઘણા પ્રયાસ થયા છે. 15 મિનિટ પછી ફરી પ્રયાસ કરો.": "Too many attempts. Try again after 15 minutes.", "ઈમેલ અથવા પાસવર્ડ ખોટો છે, અથવા હજી રજિસ્ટ્રેશન બાકી છે. નીચે “નવું રજિસ્ટ્રેશન” અથવા “પાસવર્ડ ભૂલાયો?” વાપરો.": "The email or password is wrong, or registration is still pending. Use “New registration” or “Forgot password?” below.",
    "આ ઈમેલ એકથી વધુ Party રેકોર્ડમાં છે. Adminએ duplicate Party રેકોર્ડ સુધારવા પડશે.": "This email appears in more than one party record. The admin must fix the duplicate records.", "પાસવર્ડ સ્વીકારાયો, પણ Party રેકોર્ડ મળ્યો નથી. Adminએ Partyની વિગતો Sync કરવી પડશે.": "The password was accepted, but no party record was found. The admin must sync your details.",
    "પાસવર્ડ સ્વીકારાયો, પણ Party data access મંજૂર નથી. Adminએ Supabase Party mapping અને permissions તપાસવા પડશે.": "The password was accepted, but access to the party data is denied. The admin must check the Supabase party mapping and permissions.", "સ્ટેપ 1 / 3 — મોબાઇલ વેરિફિકેશન": "Step 1 / 3 — Mobile verification",
    "એડમિને તમારી પાર્ટીમાં લખેલો 10 અંકનો મોબાઇલ નંબર નાખીને સૌ પ્રથમ વેરિફાઇ કરો.": "First verify the 10-digit mobile number the admin wrote in your party record.", "મોબાઇલ વેરિફાઇ કરો": "Verify the mobile number",
    "આ મોબાઇલ નંબર મંડળના પાર્ટી રેકોર્ડમાં મળ્યો નથી. પહેલા એડમિન પાસે તમારી પાર્ટીમાં મોબાઇલ નંબર લખાવી Cloud Sync કરાવો.": "This mobile number is not in the association's party records. Ask the admin to add it to your record and run Cloud Sync first.", "આ મોબાઇલ નંબરનું રજિસ્ટ્રેશન પહેલેથી થયેલું છે. મોબાઇલ અને પાસવર્ડથી લૉગિન કરો, અથવા નીચે “પાસવર્ડ ભૂલાયો?” દબાવો.": "This mobile number is already registered. Log in with the mobile number and password, or tap “Forgot password?” below.",
    "આ મોબાઇલ નંબર એકથી વધુ પાર્ટી રેકોર્ડમાં નોંધાયેલો છે. એડમિન પાસે duplicate નંબર સુધારાવો.": "This mobile number is registered in more than one party record. Ask the admin to fix the duplicate number.", "સર્વર સાથે જોડાણ ન થયું. ઇન્ટરનેટ તપાસી ફરી પ્રયાસ કરો.": "The server could not be reached. Check the internet and try again.",
    "સ્ટેપ 2 / 3 — રજિસ્ટ્રેશન ફોર્મ": "Step 2 / 3 — Registration form", "✅ મોબાઇલ નંબર વેરિફાઇ થયો: +91": "✅ Mobile number verified: +91",
    "તમારી વિગતો અને ઈમેલ આઇડી ભરીને ફોર્મ સબમિટ કરો. સબમિટ કર્યા બાદ તમારા ઈમેલ પર OTP જશે અને તમે પોતાનો પાસવર્ડ બનાવી શકશો.": "Fill your details and email ID, then submit. After that an OTP is sent to your email and you can set your own password.", "પિતા / વાલીનું નામ *": "Father / guardian name *",
    "ઈમેલ આઇડી (Email ID) *": "Email ID *", "પિતા / વાલીનું નામ લખો.": "Write the father / guardian name.",
    "સાચું ઈમેલ આઇડી (Email ID) લખો.": "Write the correct email ID.", "આ ઈમેલ આઇડી બીજી પાર્ટીમાં પહેલેથી વપરાયેલ છે. કૃપા કરીને તમારું અલગ ઈમેલ આઇડી નાખો.": "This email ID is already used by another party. Please use your own email ID.",
    "આ મોબાઇલ નંબરનું રજિસ્ટ્રેશન પહેલેથી થયેલું છે.": "This mobile number is already registered.", "કૃપા કરીને ફોર્મની તમામ વિગતો અને ઈમેલ સાચી રીતે ભરો.": "Please fill every field of the form and the email correctly.",
    "ઘણા OTP પ્રયાસ થયા છે. થોડી વાર પછી ફરી પ્રયાસ કરો.": "Too many OTP attempts. Try again after a while.", "ઈમેલ પર OTP મોકલી શકાયો નથી. ઈમેલ આઇડી અને Supabase SMTP સેટિંગ તપાસો.": "The OTP could not be emailed. Check the email ID and the Supabase SMTP settings.",
    "સ્ટેપ 3 / 3 — પાસવર્ડ બનાવો અને ઈમેલ OTP ચકાસો": "Step 3 / 3 — Set a password and verify the email OTP", "સ્ટેપ 3 / 3 — ઈમેલ OTP ચકાસો અને પાસવર્ડ બનાવો": "Step 3 / 3 — Verify the email OTP and set your password", "ઈમેલ આઇડી *": "Email ID *", "ઈમેલ આઇડી ફરજિયાત છે — વગર ઈમેલ OTP મોકલી શકાય નહીં.": "An email ID is required — the OTP cannot be sent without one.", "તમારા ઈમેલ આઇડી પર આવેલો OTP (6 થી 10 અંક) નાખો અને તમારો મનપસંદ Party પાસવર્ડ બનાવો. (Spam/Junk ફોલ્ડર પણ ચકાસશો.)": "Enter the OTP sent to your email ID (6 to 10 digits) and choose your own party password. (Check the Spam/Junk folder too.)",
    "પાસવર્ડ ફરી લખો (કન્ફર્મ) *": "Re-enter the password (confirm) *", "ઈમેલ પર આવેલ OTP કોડ *": "The OTP code from your email *",
    "ઈમેલમાં આવેલ 6 થી 10 અંકનો OTP": "The 6 to 10 digit OTP from the email", "થોડી વાર રાહ જોઈને ફરી OTP મંગાવો.": "Wait a moment and request the OTP again.",
    "ઈમેલ પર આવેલો 6 થી 10 અંકનો OTP કોડ નાખો.": "Enter the 6 to 10 digit OTP code from your email.", "✅ રજિસ્ટ્રેશન અને પાસવર્ડ તૈયાર! હવે તમારા મોબાઇલ અને પાસવર્ડથી લૉગિન કરો.": "✅ Registration and password are ready! Now log in with your mobile number and password.",
    "ઈમેલ OTP ખોટો છે અથવા સમય પૂરો થયો છે. “OTP ફરી મોકલો” દબાવી નવો કોડ નાખો.": "The email OTP is wrong or has expired. Tap “Send OTP again” and enter the new code.", "આ ઈમેલ આઇડી બીજી પાર્ટીમાં વપરાયેલ છે.": "This email ID is already used by another party.",
    "ઘણા પ્રયાસ થયા છે. થોડી વાર પછી પ્રયાસ કરો.": "Too many attempts. Try again after a while.", "સર્વર સાથે જોડાણ ન થયું. ફરી પ્રયાસ કરો.": "The server could not be reached. Try again.",
    "ઈમેલમાં આવેલ કોડ": "The code from the email", "આ મોબાઇલ એકથી વધુ Party રેકોર્ડમાં છે. Adminએ duplicate Party રેકોર્ડ સુધારવા પડશે.": "This mobile number appears in more than one party record. The admin must fix the duplicate records.",
    "આ Partyમાં હજી ઈમેલ રજિસ્ટર થયો નથી. “નવું રજિસ્ટ્રેશન” પર ક્લિક કરો.": "No email is registered for this party yet. Tap “New Party Registration (Verify Mobile)”.", "ઈમેલમાં આવેલ 6 થી 10 અંકનો OTP નાખો.": "Enter the 6 to 10 digit OTP from the email.",
    "ઈમેલ ચકાસાઈ ગયો — પાસવર્ડ બનાવો": "Email verified — set your password", "OTP ખોટો છે અથવા તેની સમયમર્યાદા પૂરી થઈ છે. ફરીથી OTP મંગાવીને પ્રયાસ કરો.": "The OTP is wrong or expired. Request a new OTP and try again.",
    "OTP verify થઈ શક્યો નથી. ફરીથી OTP મંગાવો અને પ્રયાસ કરો.": "The OTP could not be verified. Request a new OTP and try again.", "પાસવર્ડ 8 થી 64 અક્ષરનો હોવો જોઈએ.": "The password must be 8 to 64 characters long.",
    "આ મોબાઇલ અને verified ઈમેલ એક જ synchronized Party રેકોર્ડમાં મળતા નથી. Adminએ Partyનું મોબાઇલ/ઈમેલ સાચું કરીને Sync કરવું પડશે.": "This mobile number and the verified email are not in the same synced party record. The admin must correct the party's mobile / email and sync again.", "આ મોબાઇલ નંબર એકથી વધુ Party રેકોર્ડમાં છે. Adminએ duplicate રેકોર્ડ સુધારવા પડશે.": "This mobile number appears in more than one party record. The admin must fix the duplicate records.",
    "ઈમેલ ચકાસણી પૂરી થઈ નથી. નોંધાયેલા ઈમેલનો OTP ફરીથી verify કરો.": "The email check is not finished. Verify the OTP sent to the registered email again.", "પાસવર્ડ સેવ થયો છે, પરંતુ તરત login થયું નથી.": "The password was saved, but you were not logged in straight away.",
    "Party પાસવર્ડ સેટ થઈ શક્યો નથી.": "The party password could not be set.", "નવું રજિસ્ટ્રેશન": "New registration",
    "Cloud settings આ deviceમાં સેવ થઈ શકાયાં નહીં. Storage space તપાસો અને ફરી પ્રયાસ કરો.": "The cloud settings could not be saved on this device. Check the storage space and try again.", "Admin login મળતું નથી? Email OTPથી account restore કરો": "Cannot find the admin login? Restore the account with an email OTP",
    "Cloud configuration નથી. જૂના Admin deviceમાંથી વિશ્વાસપાત્ર Join QRથી આ device જોડો.": "There is no cloud configuration. Pair this device with the trusted Join QR from the old admin device.", "નોંધાયેલ Admin email સાચું લખો.": "Write the registered admin email correctly.",
    "OTP મોકલ્યો. emailમાંથી code દાખલ કરો.": "OTP sent. Enter the code from your email.", "Emailમાં આવેલો 6 થી 10 અંકનો OTP દાખલ કરો.": "Enter the 6 to 10 digit OTP from the email.",
    "Admin cloud restore service ઉપલબ્ધ નથી. પેજ ફરી લોડ કરો.": "The admin cloud restore service is not available. Reload the page.", "Ledger snapshot મળ્યો, પણ આ device પર account restore ન થઈ શક્યું. જૂના Admin deviceનું Cloud Sync તપાસો.": "The ledger snapshot arrived, but the account could not be restored on this device. Check Cloud Sync on the old admin device.",
    "Cloud data restore થયું, પણ તેમાં Admin login account નથી. જૂના Admin device પર sync ચલાવો.": "The cloud data was restored, but it has no admin login account. Run a sync on the old admin device.", "✅ Admin access અને login accounts restore થયા. હવે તમારું પહેલાંનું Admin username/password નાખીને Log in કરો.": "✅ Admin access and login accounts were restored. Now log in with your previous admin username and password.",
    "આ Partyના રેકોર્ડમાં ઈમેલ મળ્યો નથી. Adminએ Partyનો ઈમેલ સાચવીને Sync કરવો પડશે.": "No email was found in this party's record. The admin must save the party's email and sync.", "હેતુ": "Purpose",
    "કારણ": "Reason", "લોડ થાય છે…": "Loading…",
    "સુરક્ષિત લિંક બનાવાઈ રહી છે…": "Creating a secure link…", "✅ સફળ! Party ખાતું ખોલી રહ્યા છીએ…": "✅ Done! Opening your party account…",
    "Party ખાતું ખોલી રહ્યા છીએ…": "Opening your party account…", "ચકાસાઈ રહ્યું છે…": "Checking…",
    "Party ડેશબોર્ડ ખોલી રહ્યા છીએ…": "Opening the party dashboard…", "ચકાસીને પાસવર્ડ બનાવાય છે…": "Verifying and setting the password…",
    "સેવ કરી રહ્યા છીએ…": "Saving…", "પિતા / વાલીનું પૂરું નામ": "Father / guardian full name",
    "ગામ / વિસ્તાર / શહેર": "Village / area / city", "ઉદાહરણ: yourname@gmail.com": "Example: yourname@gmail.com"
  });
  Object.assign(DICT.hi, {
    "મારી મોકલેલી અરજીઓ અને સ્થિતિ": "मेरी भेजी गई अरज़ियाँ और उनकी स्थिति", "તમે હજુ સુધી કોઈ ઓનલાઇન અરજી કે વિનંતી મોકલી નથી. નવી વિનંતી મોકલવા નીચે “✉️ નવી વિનંતી મોકલો” દબાવો.": "आपने अभी कोई ऑनलाइन अरज़ नहीं भेजी है। नई भेजने के लिए नीचे “✉️ नया अनुरोध भेजें” दबाएँ।",
    "અરજીઓની સ્થિતિ લાવી શકાઈ નથી.": "अरज़ियों की स्थिति नहीं लाई जा सकी।", "એડમિનને વિનંતી મોકલો": "एडमिन को अनुरोध भेजें",
    "જેમ કે: હિસાબ અંગે પૂછપરછ": "जैसे: हिसाब के बारे में पूछताछ", "તમારી વિનંતી લખો": "अपना अनुरोध लिखें",
    "વિષય અને વિગતો લખો.": "विषय और विवरण लिखें।", "✅ તમારી વિનંતી એડમિનને મોકલાઈ.": "✅ आपका अनुरोध एडमिन को भेज दिया गया।",
    "વિનંતી મોકલી શકાઈ નથી.": "अनुरोध नहीं भेजा जा सका।", "લોનની માંગેલી રકમ (₹)": "ऋण के लिए माँगी रकम (₹)",
    "ઉદાહરણ: 50000": "उदाहरण: 50000", "લોનનો હેતુ": "ऋण का उद्देश्य",
    "લોન શા માટે જોઈએ છે?": "ऋण क्यों चाहिए?", "ઉદાહરણ: લોન નંબર": "उदाहरण: ऋण संख्या",
    "બદલવાનું કારણ": "बदलाव का कारण", "કારણ લખો": "कारण लिखें",
    "આ અરજી સુરક્ષિત રીતે એડમિનને મોકલાશે. એડમિનની મંજૂરી પછી જ ફેરફાર અમલમાં આવશે.": "यह अरज़ सुरक्षित रूप से एडमिन को भेजी जाएगी। बदलाव एडमिन की स्वीकृति के बाद ही लागू होगा।", "જરૂરી વધારાની માહિતી": "ज़रूरी अतिरिक्त जानकारी",
    "અરજી મોકલી શકાઈ નથી.": "अरज़ नहीं भेजी जा सकी।", "લોન લેનારનું નામ લખો.": "ऋण लेने वाले का नाम लिखें।",
    "લોનની શરતો વાંચીને સ્વીકારો.": "ऋण की शर्तें पढ़कर स्वीकार करें।", "નવા જામીનદારની વિગતો ભરો.": "नए ज़ामिनदार का विवरण भरें।",
    "બદલવાનું કારણ લખો.": "बदलाव का कारण लिखें।", "✅ અરજી એડમિનની સમીક્ષા માટે મોકલાઈ.": "✅ अरज़ एडमिन की समीक्षा के लिए भेज दी गई।",
    "પાર્ટીની ઓનલાઇન વિનંતીઓ": "पार्टी के ऑनलाइन अनुरोध", "હજુ કોઈ વિનંતી આવી નથી.": "अभी कोई अनुरोध नहीं आया।",
    "વિનંતીની સ્થિતિ": "अनुरोध की स्थिति", "વિનંતીઓ લાવી શકાઈ નથી. Supabaseમાં migration લાગુ છે અને Admin જોડાયેલ છે તે તપાસો.": "अनुरोध नहीं लाए जा सके। देखें कि Supabase migration लगी है और एडमिन जुड़ा है।",
    "પાર્ટીની લોન અને જામીનદાર અરજીઓ": "ऋण और ज़ामिन अरज़ियाँ", "હજુ કોઈ અરજી આવી નથી.": "अभी कोई अरज़ नहीं आई।",
    "માંગેલી રકમ": "माँगी गई रकम", "લોન પાસ તારીખ": "ऋण पास तिथि",
    "ભરેલી રકમ": "भरी गई रकम", "અરજીઓ લાવી શકાઈ નથી. Supabase migration અને Admin જોડાણ તપાસો.": "अरज़ियाँ नहीं लाई जा सकीं। Supabase migration और एडमिन कनेक्शन जाँचें।",
    "નવી સુવિધા માટે app refresh કરો.": "नई सुविधा के लिए ऐप रीफ़्रेश करें।", "Invite link બનાવી શકાઈ નથી. Supabase migration અને Admin login તપાસો.": "आमंत्रण लिंक नहीं बन सका। Supabase migration और एडमिन लॉगिन जाँचें।",
    "🔁 જામીનદાર ફેરફાર ફોર્મમાં અરજી ભરાઈ — તપાસીને સેવ કરો": "🔁 ज़ामिन बदलाव फ़ॉर्म में भर गया — जाँचकर सेव करें", "⚡ એડમિન તરફથી નવો હિસાબ અપડેટ થયો!": "⚡ एडमिन ने हिसाब अपडेट किया!",
    "🔔 એડમિને તમારી અરજી / વિનંતીની સ્થિતિ અપડેટ કરી!": "🔔 एडमिन ने आपकी अरज़/अनुरोध की स्थिति बदली!", "પાસવર્ડ ઓછામાં ઓછા 8 અક્ષરનો હોવો જોઈએ.": "पासवर्ड कम से कम 8 अक्षर का होना चाहिए।",
    "આ ઈમેલ માટે Party પાસવર્ડ ખાતું મળ્યું નથી. પહેલા રજિસ્ટ્રેશન અથવા પાસવર્ડ સેટ કરો.": "इस ईमेल के लिए पार्टी पासवर्ड खाता नहीं मिला। पहले पंजीकरण या पासवर्ड सेट करें।", "યોગ્ય 10 અંકનો નોંધાયેલ મોબાઇલ નંબર નાખો.": "पंजीकृत 10 अंकों का मोबाइल नंबर डालें।",
    "ઘણા પ્રયાસ થયા છે. થોડી વાર પછી ફરી પ્રયાસ કરો.": "बहुत प्रयास हो गए। थोड़ी देर बाद फिर प्रयास करें।", "મોબાઇલ નંબર અથવા Party પાસવર્ડ ખોટો છે. (નવા સભ્ય હો તો નીચે “નવું પાર્ટી રજિસ્ટ્રેશન” પર ક્લિક કરો.)": "मोबाइल नंबर या पार्टी पासवर्ड ग़लत है। (नए पार्टी हों तो नीचे “नया पार्टी रजिस्ट्रेशन (मोबाइल से)” दबाएँ।)",
    "લોગિન થયું, પરંતુ Party ledger access મળ્યો નથી. Admin પાસે Sync અને permissions ચકાસાવો.": "लॉगिन हो गया, पर पार्टी हिसाब नहीं मिला। एडमिन से Sync और अनुमति जाँचवाएँ।", "Party record synced નથી. Admin પાસે Partyની વિગતો Sync કરાવો.": "पार्टी रिकॉर्ड सिंक नहीं हुआ। एडमिन से अपना विवरण सिंक करवाएँ।",
    "લોગિન માટે સર્વર સાથે જોડાણ ન થયું. ઇન્ટરનેટ તપાસીને ફરી પ્રયાસ કરો.": "लॉगिन के लिए सर्वर से जुड़ा नहीं जा सका। इंटरनेट जाँचकर फिर प्रयास करें।", "યોગ્ય નોંધાયેલ ઈમેલ નાખો.": "पंजीकृत ईमेल पता डालें।",
    "ઘણા પ્રયાસ થયા છે. 15 મિનિટ પછી ફરી પ્રયાસ કરો.": "बहुत प्रयास हो गए। 15 मिनट बाद फिर प्रयास करें।", "ઈમેલ અથવા પાસવર્ડ ખોટો છે, અથવા હજી રજિસ્ટ્રેશન બાકી છે. નીચે “નવું રજિસ્ટ્રેશન” અથવા “પાસવર્ડ ભૂલાયો?” વાપરો.": "ईमेल या पासवर्ड ग़लत है, या पंजीकरण बाक़ी है। नीचे “नया पंजीकरण” या “पासवर्ड भूल गए?” इस्तेमाल करें।",
    "આ ઈમેલ એકથી વધુ Party રેકોર્ડમાં છે. Adminએ duplicate Party રેકોર્ડ સુધારવા પડશે.": "यह ईमेल एक से ज़्यादा पार्टी रिकॉर्ड में है। एडमिन को डुप्लिकेट सुधारने होंगे।", "પાસવર્ડ સ્વીકારાયો, પણ Party રેકોર્ડ મળ્યો નથી. Adminએ Partyની વિગતો Sync કરવી પડશે.": "पासवर्ड स्वीकार हुआ, पर पार्टी रिकॉर्ड नहीं मिला। एडमिन को विवरण सिंक करना होगा।",
    "પાસવર્ડ સ્વીકારાયો, પણ Party data access મંજૂર નથી. Adminએ Supabase Party mapping અને permissions તપાસવા પડશે.": "पासवर्ड स्वीकार हुआ, पर पार्टी डेटा की अनुमति नहीं है। एडमिन को Supabase mapping और अनुमति जाँचनी होंगी।", "સ્ટેપ 1 / 3 — મોબાઇલ વેરિફિકેશન": "चरण 1 / 3 — मोबाइल सत्यापन",
    "એડમિને તમારી પાર્ટીમાં લખેલો 10 અંકનો મોબાઇલ નંબર નાખીને સૌ પ્રથમ વેરિફાઇ કરો.": "सबसे पहले एडमिन ने आपके पार्टी रिकॉर्ड में लिखा 10 अंकों का मोबाइल नंबर सत्यापित करें।", "મોબાઇલ વેરિફાઇ કરો": "मोबाइल सत्यापित करें",
    "આ મોબાઇલ નંબર મંડળના પાર્ટી રેકોર્ડમાં મળ્યો નથી. પહેલા એડમિન પાસે તમારી પાર્ટીમાં મોબાઇલ નંબર લખાવી Cloud Sync કરાવો.": "यह मोबाइल नंबर संघ के पार्टी रिकॉर्ड में नहीं है। पहले एडमिन से रिकॉर्ड में नंबर लिखवाकर Cloud Sync करवाएँ।", "આ મોબાઇલ નંબરનું રજિસ્ટ્રેશન પહેલેથી થયેલું છે. મોબાઇલ અને પાસવર્ડથી લૉગિન કરો, અથવા નીચે “પાસવર્ડ ભૂલાયો?” દબાવો.": "यह मोबाइल नंबर पहले से पंजीकृत है। मोबाइल और पासवर्ड से लॉगिन करें, या नीचे “पासवर्ड भूल गए?” दबाएँ।",
    "આ મોબાઇલ નંબર એકથી વધુ પાર્ટી રેકોર્ડમાં નોંધાયેલો છે. એડમિન પાસે duplicate નંબર સુધારાવો.": "यह मोबाइल नंबर एक से ज़्यादा पार्टी रिकॉर्ड में है। एडमिन से डुप्लिकेट सुधारवाएँ।", "સર્વર સાથે જોડાણ ન થયું. ઇન્ટરનેટ તપાસી ફરી પ્રયાસ કરો.": "सर्वर से संपर्क नहीं हुआ। इंटरनेट जाँचकर फिर प्रयास करें।",
    "સ્ટેપ 2 / 3 — રજિસ્ટ્રેશન ફોર્મ": "चरण 2 / 3 — पंजीकरण फ़ॉर्म", "✅ મોબાઇલ નંબર વેરિફાઇ થયો: +91": "✅ मोबाइल नंबर सत्यापित: +91",
    "તમારી વિગતો અને ઈમેલ આઇડી ભરીને ફોર્મ સબમિટ કરો. સબમિટ કર્યા બાદ તમારા ઈમેલ પર OTP જશે અને તમે પોતાનો પાસવર્ડ બનાવી શકશો.": "अपना विवरण और ईमेल आइडी भरकर फ़ॉर्म सबमिट करें। उसके बाद आपके ईमेल पर OTP आएगा और आप अपना पासवर्ड बना सकते हैं।", "પિતા / વાલીનું નામ *": "पिता / संरक्षक का नाम *",
    "ઈમેલ આઇડી (Email ID) *": "ईमेल आइडी (Email ID) *", "પિતા / વાલીનું નામ લખો.": "पिता / संरक्षक का नाम लिखें।",
    "સાચું ઈમેલ આઇડી (Email ID) લખો.": "सही ईमेल आइडी (Email ID) लिखें।", "આ ઈમેલ આઇડી બીજી પાર્ટીમાં પહેલેથી વપરાયેલ છે. કૃપા કરીને તમારું અલગ ઈમેલ આઇડી નાખો.": "यह ईमेल आइडी किसी अन्य पार्टी के पास पहले से है। कृपया अपना अलग ईमेल आइडी डालें।",
    "આ મોબાઇલ નંબરનું રજિસ્ટ્રેશન પહેલેથી થયેલું છે.": "यह मोबाइल नंबर पहले से पंजीकृत है।", "કૃપા કરીને ફોર્મની તમામ વિગતો અને ઈમેલ સાચી રીતે ભરો.": "कृपया फ़ॉर्म का हर विवरण और ईमेल सही-सही भरें।",
    "ઘણા OTP પ્રયાસ થયા છે. થોડી વાર પછી ફરી પ્રયાસ કરો.": "OTP के बहुत प्रयास हो गए। थोड़ी देर बाद फिर प्रयास करें।", "ઈમેલ પર OTP મોકલી શકાયો નથી. ઈમેલ આઇડી અને Supabase SMTP સેટિંગ તપાસો.": "ईमेल पर OTP नहीं भेजा जा सका। ईमेल आइडी और Supabase SMTP सेटिंग जाँचें।",
    "સ્ટેપ 3 / 3 — પાસવર્ડ બનાવો અને ઈમેલ OTP ચકાસો": "चरण 3 / 3 — पासवर्ड बनाएँ और ईमेल OTP जाँचें", "સ્ટેપ 3 / 3 — ઈમેલ OTP ચકાસો અને પાસવર્ડ બનાવો": "चरण 3 / 3 — ईमेल OTP जाँचें और पासवर्ड बनाएँ", "ઈમેલ આઇડી *": "ईमेल आइडी *", "ઈમેલ આઇડી ફરજિયાત છે — વગર ઈમેલ OTP મોકલી શકાય નહીં.": "ईमेल आइडी ज़रूरी है — ईमेल के बिना OTP नहीं भेजा जा सकता।", "તમારા ઈમેલ આઇડી પર આવેલો OTP (6 થી 10 અંક) નાખો અને તમારો મનપસંદ Party પાસવર્ડ બનાવો. (Spam/Junk ફોલ્ડર પણ ચકાસશો.)": "अपने ईमेल पर आए OTP (6 से 10 अंक) डालें और अपनी पार्टी का पासवर्ड बनाएँ। (Spam/Junk फ़ोल्डर भी देखें।)",
    "પાસવર્ડ ફરી લખો (કન્ફર્મ) *": "पासवर्ड फिर लिखें (पुष्टि) *", "ઈમેલ પર આવેલ OTP કોડ *": "ईमेल पर आया OTP कोड *",
    "ઈમેલમાં આવેલ 6 થી 10 અંકનો OTP": "ईमेल में आया 6 से 10 अंकों का OTP", "થોડી વાર રાહ જોઈને ફરી OTP મંગાવો.": "थोड़ी देर रुककर फिर OTP मँगवाएँ।",
    "ઈમેલ પર આવેલો 6 થી 10 અંકનો OTP કોડ નાખો.": "अपने ईमेल पर आए 6 से 10 अंकों का OTP कोड डालें।", "✅ રજિસ્ટ્રેશન અને પાસવર્ડ તૈયાર! હવે તમારા મોબાઇલ અને પાસવર્ડથી લૉગિન કરો.": "✅ पंजीकरण और पासवर्ड तैयार है! अब अपने मोबाइल और पासवर्ड से लॉगिन करें।",
    "ઈમેલ OTP ખોટો છે અથવા સમય પૂરો થયો છે. “OTP ફરી મોકલો” દબાવી નવો કોડ નાખો.": "ईमेल OTP ग़लत है या समय पूरा हो गया। “OTP फिर भेजें” दबाकर नया कोड डालें।", "આ ઈમેલ આઇડી બીજી પાર્ટીમાં વપરાયેલ છે.": "यह ईमेल आइडी किसी अन्य पार्टी के पास है।",
    "ઘણા પ્રયાસ થયા છે. થોડી વાર પછી પ્રયાસ કરો.": "बहुत प्रयास हो गए। थोड़ी देर बाद फिर प्रयास करें।", "સર્વર સાથે જોડાણ ન થયું. ફરી પ્રયાસ કરો.": "सर्वर से संपर्क नहीं हुआ। फिर प्रयास करें।",
    "ઈમેલમાં આવેલ કોડ": "ईमेल में आया कोड", "આ મોબાઇલ એકથી વધુ Party રેકોર્ડમાં છે. Adminએ duplicate Party રેકોર્ડ સુધારવા પડશે.": "यह मोबाइल एक से ज़्यादा पार्टी रिकॉर्ड में है। एडमिन को डुप्लिकेट सुधारने होंगे।",
    "આ Partyમાં હજી ઈમેલ રજિસ્ટર થયો નથી. “નવું રજિસ્ટ્રેશન” પર ક્લિક કરો.": "इस पार्टी का ईमेल अभी पंजीकृत नहीं है। “नया पार्टी रजिस्ट्रेशन (मोबाइल से)” दबाएँ।", "ઈમેલમાં આવેલ 6 થી 10 અંકનો OTP નાખો.": "ईमेल में आया 6 से 10 अंकों का OTP डालें।",
    "ઈમેલ ચકાસાઈ ગયો — પાસવર્ડ બનાવો": "ईमेल जाँच लिया — पासवर्ड बनाएँ", "OTP ખોટો છે અથવા તેની સમયમર્યાદા પૂરી થઈ છે. ફરીથી OTP મંગાવીને પ્રયાસ કરો.": "OTP ग़लत है या उसकी समय-सीमा पूरी हो गई। नया OTP मँगवाकर प्रयास करें।",
    "OTP verify થઈ શક્યો નથી. ફરીથી OTP મંગાવો અને પ્રયાસ કરો.": "OTP सत्यापित नहीं हो सका। नया OTP मँगवाकर प्रयास करें।", "પાસવર્ડ 8 થી 64 અક્ષરનો હોવો જોઈએ.": "पासवर्ड 8 से 64 अक्षर का होना चाहिए।",
    "આ મોબાઇલ અને verified ઈમેલ એક જ synchronized Party રેકોર્ડમાં મળતા નથી. Adminએ Partyનું મોબાઇલ/ઈમેલ સાચું કરીને Sync કરવું પડશે.": "यह मोबाइल और सत्यापित ईमेल एक ही सिंक किए गए पार्टी रिकॉर्ड में नहीं हैं। एडमिन को पार्टी का मोबाइल/ईमेल सही करके फिर सिंक करना होगा।", "આ મોબાઇલ નંબર એકથી વધુ Party રેકોર્ડમાં છે. Adminએ duplicate રેકોર્ડ સુધારવા પડશે.": "यह मोबाइल नंबर एक से ज़्यादा पार्टी रिकॉर्ड में है। एडमिन को डुप्लिकेट सुधारने होंगे।",
    "ઈમેલ ચકાસણી પૂરી થઈ નથી. નોંધાયેલા ઈમેલનો OTP ફરીથી verify કરો.": "ईमेल जाँच पूरी नहीं हुई। पंजीकृत ईमेल का OTP फिर से सत्यापित करें।", "પાસવર્ડ સેવ થયો છે, પરંતુ તરત login થયું નથી.": "पासवर्ड सहेज लिया गया, पर तुरंत लॉगिन नहीं हो सका।",
    "Party પાસવર્ડ સેટ થઈ શક્યો નથી.": "पार्टी पासवर्ड सेट नहीं हो सका।", "નવું રજિસ્ટ્રેશન": "नया पंजीकरण",
    "Cloud settings આ deviceમાં સેવ થઈ શકાયાં નહીં. Storage space તપાસો અને ફરી પ્રયાસ કરો.": "क्लाउड सेटिंग इस डिवाइस पर सहेजी नहीं जा सकीं। जगह जाँचकर फिर प्रयास करें।", "Admin login મળતું નથી? Email OTPથી account restore કરો": "एडमिन लॉगिन नहीं मिल रहा? ईमेल OTP से खाता बहाल करें",
    "Cloud configuration નથી. જૂના Admin deviceમાંથી વિશ્વાસપાત્ર Join QRથી આ device જોડો.": "क्लाउड विन्यास नहीं है। पुराने एडमिन डिवाइस के भरोसेमंद Join QR से यह डिवाइस जोड़ें।", "નોંધાયેલ Admin email સાચું લખો.": "पंजीकृत एडमिन ईमेल सही लिखें।",
    "OTP મોકલ્યો. emailમાંથી code દાખલ કરો.": "OTP भेज दिया। ईमेल से कोड डालें।", "Emailમાં આવેલો 6 થી 10 અંકનો OTP દાખલ કરો.": "ईमेल में आया 6 से 10 अंकों का OTP डालें।",
    "Admin cloud restore service ઉપલબ્ધ નથી. પેજ ફરી લોડ કરો.": "एडमिन क्लाउड रिस्टोर सेवा उपलब्ध नहीं है। पेज फिर लोड करें।", "Ledger snapshot મળ્યો, પણ આ device પર account restore ન થઈ શક્યું. જૂના Admin deviceનું Cloud Sync તપાસો.": "हिसाब स्नैपशॉट मिला, पर इस डिवाइस पर खाता बहाल नहीं हो सका। पुराने एडमिन डिवाइस का Cloud Sync जाँचें।",
    "Cloud data restore થયું, પણ તેમાં Admin login account નથી. જૂના Admin device પર sync ચલાવો.": "क्लाउड डेटा बहाल हो गया, पर उसमें एडमिन लॉगिन खाता नहीं है। पुराने एडमिन डिवाइस पर sync चलाएँ।", "✅ Admin access અને login accounts restore થયા. હવે તમારું પહેલાંનું Admin username/password નાખીને Log in કરો.": "✅ एडमिन पहुँच और लॉगिन खाते बहाल हो गए। अब अपना पुराना एडमिन username/password डालकर लॉगिन करें।",
    "આ Partyના રેકોર્ડમાં ઈમેલ મળ્યો નથી. Adminએ Partyનો ઈમેલ સાચવીને Sync કરવો પડશે.": "इस पार्टी के रिकॉर्ड में ईमेल नहीं मिला। एडमिन को पार्टी का ईमेल सहेजकर sync करना होगा।", "હેતુ": "उद्देश्य",
    "કારણ": "कारण", "લોડ થાય છે…": "लोड हो रहा है…",
    "સુરક્ષિત લિંક બનાવાઈ રહી છે…": "सुरक्षित लिंक बनाया जा रहा है…", "✅ સફળ! Party ખાતું ખોલી રહ્યા છીએ…": "✅ सफल! पार्टी खाता खोला जा रहा है…",
    "Party ખાતું ખોલી રહ્યા છીએ…": "पार्टी खाता खोला जा रहा है…", "ચકાસાઈ રહ્યું છે…": "जाँचा जा रहा है…",
    "Party ડેશબોર્ડ ખોલી રહ્યા છીએ…": "पार्टी डैशबोर्ड खोला जा रहा है…", "ચકાસીને પાસવર્ડ બનાવાય છે…": "जाँचकर पासवर्ड बनाया जा रहा है…",
    "સેવ કરી રહ્યા છીએ…": "सहेजा जा रहा है…", "પિતા / વાલીનું પૂરું નામ": "पिता / संरक्षक का पूरा नाम",
    "ગામ / વિસ્તાર / શહેર": "गाँव / इलाक़ा / शहर", "ઉદાહરણ: yourname@gmail.com": "उदाहरण: yourname@gmail.com"
  });
  /* ભાષા આવરણ પાસ 14: Cloud Sync પેનલ અંદરનાં Join QR બટન. */
  Object.assign(DICT.en, {
    "છુપાવો": "Hide", "લિંક કૉપિ કરો": "Copy link", "QR ડાઉનલોડ": "Download QR", "ફિક્સ લિંક (ઓટો-અપડેટ)": "Fixed link (auto-update)",
    "બીજા ફોનના કૅમેરાથી આ QR સ્કેન કરો — લિંક ખૂલતાં જ એ ડિવાઇસ જોડાઈ જશે. (અહીં જ \"લિંક કૉપિ કરો\" થી પેસ્ટ પણ કરી શકો.)": "Scan this QR with the other phone's camera — that device joins as soon as the link opens. (You can also tap “Copy link” here and paste it.)", "✅ Join link કૉપિ થયો": "✅ Join link copied", "⚠️ કૉપિ થયું નહીં — લિંક પસંદ કરીને કૉપિ કરો": "⚠️ Could not copy — select the link and copy it yourself", "⚠️ QR તૈયાર નથી": "⚠️ The QR is not ready yet",
    "💾 QR સેવ થયું — હવે WhatsApp પર મોકલો": "💾 QR saved — now send it on WhatsApp"
  });
  Object.assign(DICT.hi, {
    "છુપાવો": "छुपाएँ", "લિંક કૉપિ કરો": "लिंक कॉपी करें", "QR ડાઉનલોડ": "QR डाउनलोड करें", "ફિક્સ લિંક (ઓટો-અપડેટ)": "फ़िक्स्ड लिंक (ऑटो-अपडेट)",
    "બીજા ફોનના કૅમેરાથી આ QR સ્કેન કરો — લિંક ખૂલતાં જ એ ડિવાઇસ જોડાઈ જશે. (અહીં જ \"લિંક કૉપિ કરો\" થી પેસ્ટ પણ કરી શકો.)": "इस QR को दूसरे फ़ोन के कैमरे से स्कैन करें — लिंक खुलते ही वह डिवाइस जुड़ जाएगा। (यहाँ “लिंक कॉपी करें” से कॉपी कर पेस्ट भी कर सकते हैं।)", "✅ Join link કૉપિ થયો": "✅ Join link कॉपी हो गया", "⚠️ કૉપિ થયું નહીં — લિંક પસંદ કરીને કૉપિ કરો": "⚠️ कॉपी नहीं हो सका — लिंक चुनकर खुद कॉपी करें", "⚠️ QR તૈયાર નથી": "⚠️ QR तैयार नहीं है",
    "💾 QR સેવ થયું — હવે WhatsApp પર મોકલો": "💾 QR सहेजा गया — अब WhatsApp पर भेजें"
  });

  /* ભાષા આવરણ પાસ 15: Admin's Home task-menu tile that now carries the Party-request
     inbox (the floating pill in the bottom-right corner was covering the ledger). */
  Object.assign(DICT.en, {
    "પાર્ટી અરજીઓ": "Party requests", "અરજીઓ અને Party રજિસ્ટ્રેશન લિંક": "Requests and the Party signup link"
  });
  Object.assign(DICT.hi, {
    "પાર્ટી અરજીઓ": "पार्टी अरज़ियाँ", "અરજીઓ અને Party રજિસ્ટ્રેશન લિંક": "अरज़ियाँ और Party साइनअप लिंक"
  });

  /* ભાષા આવરણ પાસ 16: "page open = fresh data" — the boot pull and the notice that explains why a ledger stayed old */
  Object.assign(DICT.en, {
    "☁️ આ ડિવાઇસ પર Supabase Admin સાઇન-ઇન નથી (OTP નો સમય પૂરો થયો?) — એટલે ઍપ ક્લાઉડ સાથે વાત કરી શકતું નથી. Settings → Cloud Sync માં ફરી જોડો.": "☁️ This device is not signed in to Supabase Admin (the OTP may have expired) — so the app cannot talk to the cloud. Reconnect in Settings → Cloud Sync.", "☁️ ક્લાઉડ પર આ Sync name માટે કોઈ Ledger મળ્યું નથી — જે બે ડિવાઇસો પર વાપરો છો ત્યાં એ જ Sync name હોવો જોઈએ.": "☁️ No Ledger was found on the cloud for this Sync name — the devices you use must have the same Sync name.", "🔴 છેલ્લો Cloud સિંક નિષ્ફળ": "🔴 Last Cloud sync failed", " — ઇન્ટરનેટ અને Admin સાઇન-ઇન તપાસીને ફરી પ્રયાસ કરો.": " — check the internet and the Admin sign-in, then try again.",
    "⚙️ Cloud Sync ખોલો": "⚙️ Open Cloud Sync", "🔄 ફરી પ્રયાસ": "🔄 Try again", "ચેતવણી: ": "Warning: ", "Cloudમાં આ Sync Key પર Ledger નથી — ગોઠવણ તપાસો": "No Ledger on the cloud for this Sync Key — check the settings",
    "પેજ ખોલ્યું = તાજું ડેટા": "Opened the page = fresh data"
  });
  Object.assign(DICT.hi, {
    "☁️ આ ડિવાઇસ પર Supabase Admin સાઇન-ઇન નથી (OTP નો સમય પૂરો થયો?) — એટલે ઍપ ક્લાઉડ સાથે વાત કરી શકતું નથી. Settings → Cloud Sync માં ફરી જોડો.": "☁️ इस उपकरण पर Supabase Admin साइन-इन नहीं है (शायद OTP का समय पूरा हो गया) — इसलिए ऐप क्लाउड से बात नहीं कर सकता. Settings → Cloud Sync में दोबारा कनेक्ट करें.", "☁️ ક્લાઉડ પર આ Sync name માટે કોઈ Ledger મળ્યું નથી — જે બે ડિવાઇસો પર વાપરો છો ત્યાં એ જ Sync name હોવો જોઈએ.": "☁️ क्लाउड पर इस Sync name के लिए कोई Ledger नहीं मिला — जिन दोनों उपकरणों पर आप इस्तेमाल करते हैं, वहां वही Sync name होना चाहिए.", "🔴 છેલ્લો Cloud સિંક નિષ્ફળ": "🔴 आखिरी Cloud सिंक विफल रहा", " — ઇન્ટરનેટ અને Admin સાઇન-ઇન તપાસીને ફરી પ્રયાસ કરો.": " — इंटरनेट और Admin साइन-इन जाँचकर दोबारा प्रयास करें.",
    "⚙️ Cloud Sync ખોલો": "⚙️ Cloud Sync खोलें", "🔄 ફરી પ્રયાસ": "🔄 फिर प्रयास करें", "ચેતવણી: ": "चेतावनी: ", "Cloudમાં આ Sync Key પર Ledger નથી — ગોઠવણ તપાસો": "क्लाउड पर इस Sync Key के लिए Ledger नहीं है — सेटिंग जाँचें",
    "પેજ ખોલ્યું = તાજું ડેટા": "पेज खोलें = ताज़ा डेटा"
  });
  Object.assign(DICT.en, {
    "🔒 બેકઅપ અને બેકઅપમાંથી રીસ્ટોર ફક્ત એડમિન કરી શકે છે — પાર્ટી ડિવાઇસમાં એ બંધ છે.": "🔒 Backup and restore-from-backup are admin-only — they are switched off on Party devices.", "પાર્ટી ડિવાઇસ માટે બેકઅપ લેવું અને બેકઅપમાંથી રીસ્ટોર કરવું બંધ છે — એ ફક્ત એડમિન કરી શકે.": "Taking a backup and restoring from a backup are disabled on Party devices — only an admin can do that."
  });
  Object.assign(DICT.hi, {
    "🔒 બેકઅપ અને બેકઅપમાંથી રીસ્ટોર ફક્ત એડમિન કરી શકે છે — પાર્ટી ડિવાઇસમાં એ બંધ છે.": "🔒 बैकअप और बैकअप से रिस्टोर केवल एडमिन कर सकते हैं — पार्टी डिवाइस पर वे बंद हैं।", "પાર્ટી ડિવાઇસ માટે બેકઅપ લેવું અને બેકઅપમાંથી રીસ્ટોર કરવું બંધ છે — એ ફક્ત એડમિન કરી શકે.": "पार्टी डिवाइस पर बैकअप लेना और बैकअप से रिस्टोर करना बंद है — केवल एडमिन यह कर सकता है।"
  });

  /* v1.2.127 — Admin restoreની બાકી બધી લીટીઓ પણ ત્રણ ભાષામાં. રિકવરી ફાઇલના સંદેશા JS માંથી
     આવે છે, એટલે એ દરેક લીટી અહીં જોડ-સાથે નોંધાય તો જ en/hi માં પૂરી દેખાય — અડધી
     ગુજરાતી રહી જાય નહીં, ને ratchetને પણ દેખાય નહીં. */
  Object.assign(DICT.en, {
    'Supabase સાથે જોડાઈ શકાતું નથી. ઇન્ટરનેટ તપાસો.': 'Cannot reach Supabase. Check the internet connection.',
    'Admin account restore થઈ શક્યું નહીં.': 'The Admin account could not be restored.',
    'Admin ખાતું પાછું લાવવું છે? ઈમેલ OTPથી રિસ્ટોર કરો': 'Cannot find the Admin login? Restore the account with an email OTP',
    'Admin login મળતું નથી? Email OTPથી account restore કરો': 'Cannot find the Admin login? Restore the account with an email OTP',
    'મોબાઇલથી Party Login': 'Party Login with Mobile',
    'ઈમેલથી Party Login': 'Party Login with Email',
    'ઈમેલથી લોગિન કરવું છે?': 'Sign in with email instead?',
    '← મોબાઇલથી લોગિન': '← Sign in with mobile',
    'જૂના ખાતામાં ઈમેલ નોંધાયેલો હોય તો એ ઈમેલ અને Party પાસવર્ડ લખો. Admin loginથી આ પાસવર્ડ અલગ છે.': 'If your account has a registered email, enter that email and your Party password. This password is separate from the Admin login.',
    'તમારો નોંધાયેલ ઈમેલ': 'Your registered email',
    'પાસવર્ડ બનાવો': 'Create password',
    'SMS OTPથી લોગિન': 'Sign in with SMS OTP',
    'Admin ખાતું પાછું લાવવા તમારો નોંધાયેલ ઈમેલ નાખો — OTP કોડ એ ઈમેલ પર આવશે.': 'Enter your registered Admin email to restore the account — an OTP code will be sent to that email.',
    'Admin ઈમેલ': 'Admin email',
    'તમારો Admin ઈમેલ લખો': 'Enter your Admin email',
    'ઈમેલ OTP': 'Email OTP',
    'ઈમેલમાં આવેલો કોડ દાખલ કરો': 'Enter the code sent to your email',
    'OTP ચકાસીને ખાતું લાવો': 'Verify OTP and restore account',
    'લોગિન પર પાછા': 'Back to login',
    'ડાયલોગ બંધ કર્યો': 'Dialog closed',
    'મોબાઇલ ચકાસણી પર પાછા': 'Back to mobile verification',
    'Party QR બંધ કર્યો': 'Party QR closed',
    '🔄 નવું વર્ઝન v': '🔄 New version v',
    ' ઉપલબ્ધ છે': ' is available',
    ' — એપ તાજી છે': ' — app is up to date',
    'Email OTP મોકલી શકાયો નહીં (': 'The email OTP could not be sent (',
    'OTP ચકાસણી નિષ્ફળ. ફરી પ્રયાસ કરો.': 'The OTP check failed. Try again.',
    'Supabase Admin membership ચકાસાઈ, પરંતુ આ organizationની “main” sync key માટે cloud Ledger snapshot નથી. જૂના Admin deviceમાં સેટિંગ → Cloud ખોલી Auto Sync ચાલુ કરો અને Sync Now સફળ થાય તેની ખાતરી કરો. ત્યારબાદ અહીં OTPથી ફરી account restore કરો.':
      'The Supabase Admin membership was confirmed, but the cloud holds no Ledger snapshot for this organization’s “main” sync key. On the old Admin device open Settings → Cloud, switch Auto Sync on and make sure Sync Now succeeds. Then do the OTP account restore here again.'
  });
  Object.assign(DICT.hi, {
    'Supabase સાથે જોડાઈ શકાતું નથી. ઇન્ટરનેટ તપાસો.': 'Supabase से जुड़ा नहीं जा सकता. इंटरनेट जाँचें.',
    'Admin account restore થઈ શક્યું નહીં.': 'Admin खाता restore नहीं हो सका.',
    'Admin ખાતું પાછું લાવવું છે? ઈમેલ OTPથી રિસ્ટોર કરો': 'Admin लॉगिन नहीं मिल रहा? ईमेल OTP से खाता रीस्टोर करें',
    'Admin login મળતું નથી? Email OTPથી account restore કરો': 'Admin लॉगिन नहीं मिल रहा? Email OTP से खाता restore करें',
    'મોબાઇલથી Party Login': 'मोबाइल से Party लॉगिन',
    'ઈમેલથી Party Login': 'ईमेल से Party लॉगिन',
    'ઈમેલથી લોગિન કરવું છે?': 'ईमेल से लॉगिन करना है?',
    '← મોબાઇલથી લોગિન': '← मोबाइल से लॉगिन',
    'જૂના ખાતામાં ઈમેલ નોંધાયેલો હોય તો એ ઈમેલ અને Party પાસવર્ડ લખો. Admin loginથી આ પાસવર્ડ અલગ છે.': 'पुराने खाते में ईमेल पंजीकृत हो तो वह ईमेल और Party पासवर्ड लिखें। यह पासवर्ड Admin लॉगिन से अलग है।',
    'તમારો નોંધાયેલ ઈમેલ': 'आपका पंजीकृत ईमेल',
    'પાસવર્ડ બનાવો': 'पासवर्ड बनाएँ',
    'SMS OTPથી લોગિન': 'SMS OTP से लॉगिन',
    'Admin ખાતું પાછું લાવવા તમારો નોંધાયેલ ઈમેલ નાખો — OTP કોડ એ ઈમેલ પર આવશે.': 'Admin खाता वापस लाने के लिए अपना पंजीकृत ईमेल डालें — OTP कोड उसी ईमेल पर आएगा।',
    'Admin ઈમેલ': 'Admin ईमेल',
    'તમારો Admin ઈમેલ લખો': 'अपना Admin ईमेल लिखें',
    'ઈમેલ OTP': 'ईमेल OTP',
    'ઈમેલમાં આવેલો કોડ દાખલ કરો': 'ईमेल में आया कोड दर्ज करें',
    'OTP ચકાસીને ખાતું લાવો': 'OTP जाँचकर खाता वापस लाएँ',
    'લોગિન પર પાછા': 'लॉगिन पर वापस',
    'ડાયલોગ બંધ કર્યો': 'डायलॉग बंद किया',
    'મોબાઇલ ચકાસણી પર પાછા': 'मोबाइल सत्यापन पर वापस',
    'Party QR બંધ કર્યો': 'Party QR बंद किया',
    '🔄 નવું વર્ઝન v': '🔄 नया वर्ज़न v',
    ' ઉપલબ્ધ છે': ' उपलब्ध है',
    ' — એપ તાજી છે': ' — ऐप ताज़ा है',
    'Email OTP મોકલી શકાયો નહીં (': 'Email OTP नहीं भेजा जा सका (',
    'OTP ચકાસણી નિષ્ફળ. ફરી પ્રયાસ કરો.': 'OTP जाँच विफल रही. दोबारा प्रयास करें.',
    'Supabase Admin membership ચકાસાઈ, પરંતુ આ organizationની “main” sync key માટે cloud Ledger snapshot નથી. જૂના Admin deviceમાં સેટિંગ → Cloud ખોલી Auto Sync ચાલુ કરો અને Sync Now સફળ થાય તેની ખાતરી કરો. ત્યારબાદ અહીં OTPથી ફરી account restore કરો.':
      'Supabase Admin membership जाँच ली गई, पर इस organization की “main” sync key के लिए क्लाउड पर कोई Ledger snapshot नहीं है. पुराने Admin डिवाइस में Settings → Cloud खोलकर Auto Sync चालू करें और Sync Now सफल होने की पुष्टि करें. फिर यहाँ OTP से दोबारा account restore करें.'
  });

  /* v1.2.127: Admin restore પેનલની પહેલી લીટી એક પૂરું વાક્ય છે, એટલે એ DICT.en અને DICT.hi
     બંનેમાં જોડ સાથે નોંધાયેલી છે — એ વગર અંગ્રેજી પાનામાં એ અડધી અનુવાદિત છપાય, અને એ જ
     અડધી લીટી ભાષા-કવચના ratchet ને દેખાય. */
  Object.assign(DICT.en, { 'તમારા Admin ઈમેલ પર OTP કોડ મોકલાય, પછી આ ડિવાઇસ પર ખાતું પાછું આવશે.': 'An OTP code goes to your Admin email, then the account comes back on this device.' });
  Object.assign(DICT.hi, { 'તમારા Admin ઈમેલ પર OTP કોડ મોકલાય, પછી આ ડિવાઇસ પર ખાતું પાછું આવશે.': 'आपके Admin ईमेल पर OTP कोड भेजा जाता है, फिर यह खाता इस डिवाइस पर लौट आता है।' });

  /* the update note is Gujarati-only; without a pair of its own the English card shows a
     Gujarati sentence inside an English sentence, which reads as a bug in the language switch. */
  Object.assign(DICT.en, { 'Admin restore હવે `Set / Reset Party Password` જેવું બોક્સ ખોલે છે — લોગિન ફોર્મની જગ્યાએ પોતાનું પેનલ, ઈમેલ-OTP-ચકાસણી એક જ લીટીમાં, અને `લોગિન પર પાછા` થી પાછું. `New Party Registration` પર કર્સર હવે `Log in` જેવો hand છે.': 'Admin restore now opens its own panel in place of the login form — the same exchange `Set / Reset Party Password` does — email, OTP and verification in one column, with `Back to login` underneath. The cursor over `New Party Registration` is the LOG IN hand now.' });
  Object.assign(DICT.hi, { 'Admin restore હવે `Set / Reset Party Password` જેવું બોક્સ ખોલે છે — લોગિન ફોર્મની જગ્યાએ પોતાનું પેનલ, ઈમેલ-OTP-ચકાસણી એક જ લીટીમાં, અને `લોગિન પર પાછા` થી પાછું. `New Party Registration` પર કર્સર હવે `Log in` જેવો hand છે.': 'Admin restore अब लॉगिन फ़ॉर्म की जगह अपना पैनल खोलता है — बिल्कुल वैसे ही जैसे `Set / Reset Party Password` खोलता है — ईमेल, OTP और जाँच एक ही स्तंभ में, नीचे `लॉगिन पर वापस`। `New Party Registration` पर अब वही hand cursor है जो LOG IN पर है।' });

  Object.assign(DICT.en, { 'ખાતા પર નોંધાયેલો મોબાઇલ નંબર કે યુઝરનેમ અને તમારો પાસવર્ડ વાપરો.': 'Use the mobile number or username on your account and your password.' });
  Object.assign(DICT.hi, { 'ખાતા પર નોંધાયેલો મોબાઇલ નંબર કે યુઝરનેમ અને તમારો પાસવર્ડ વાપરો.': 'खाते पर पंजीकृत मोबाइल नंबर या यूज़रनेम और अपना पासवर्ड डालें।' });

  /* લોગિન કાર્ડનું ઓળખ-ખાનું હવે ઈમેલ / મોબાઇલ / યુઝરનેમ — Admin પોતાના ઈમેલથી પણ લોગિન કરી શકે.
     જૂની "મોબાઇલ / યુઝરનેમ" જોડી નવા-એડમિન ફોર્મ માટે જળવાઈ રહે છે. */
  Object.assign(DICT.en, { 'ઈમેલ / મોબાઇલ / યુઝરનેમ': 'Email / Mobile / Username' });
  Object.assign(DICT.hi, { 'ઈમેલ / મોબાઇલ / યુઝરનેમ': 'ईमेल / मोबाइल / यूज़रनेम' });

  Object.assign(DICT.en, { 'Admin ખાતું પાછું લાવવા તમારો નોંધાયેલ ઈમેલ નાખો — OTP કોડ એ ઈમેલ પર આવશે.': 'To bring the Admin account back, enter your registered email — an OTP code arrives on it.' });
  Object.assign(DICT.hi, { 'Admin ખાતું પાછું લાવવા તમારો નોંધાયેલ ઈમેલ નાખો — OTP કોડ એ ઈમેલ પર આવશે.': 'Admin खाता लौटाने के लिए अपना पंजीकृत ईमेल डालें — OTP कोड उसी ईमेल पर आएगा।' });
  /* v1.2.137: Settings → ડેટા નું 「આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બનાવો」 કાર્ડ */
  Object.assign(DICT.en, {
    'આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બનાવો': 'Make this device the main copy',
    'જ્યારે ક્લાઉડ પર જૂનાં "ડિલીટ" ચિહ્ન પડી ગયાં હોય ને એટલે આ ડિવાઇસની પાર્ટી/એન્ટ્રી કપાઈ જતી હોય ત્યારે જ વાપરવું. આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બનશે —': 'Use this only when old delete marks on the cloud are cutting this device\'s parties and entries away. This device\'s data will become the main copy on the cloud —',
    'કોઈ રેકોર્ડ ડિલીટ થતો નથી.': 'no record is deleted.',
    'મુખ્ય બનાવો': 'Make main',
    'ફક્ત એડમિન. ક્લાઉડ સાથે સાઇન-ઇન હોય તો જ ચાલશે.': 'Admins only. Works only while signed in to the cloud.',
    'આ ડિવાઇસ: પાર્ટી': 'This device: parties',
    'જૂનાં ડિલીટ ચિહ્ન:': 'Old delete marks:',
    '🔒 આ કામ ફક્ત એડમિન ડિવાઇસ પર થાય છે.': '🔒 This can only be done on an admin device.',
    '🔒 પહેલા એડમિન તરીકે લૉગિન કરો.': '🔒 Sign in as an admin first.',
    '❌ આ ડિવાઇસનો ડેટા વાંચી શકાયો નહીં.': '❌ This device\'s data could not be read.',
    '⚠️ આ ડિવાઇસમાં પાર્ટી કે એન્ટ્રી નથી — ખાલી ડિવાઇસને મુખ્ય બનાવી શકાય નહીં.': '⚠️ This device has no parties or entries — an empty device cannot be made the main copy.',
    '🔒 ક્લાઉડ સાથે જોડાણ નથી — પહેલા એડમિન OTP થી સાઇન-ઇન કરો, પછી આ બટન દબાવો.': '🔒 Not connected to the cloud — sign in with the admin OTP first, then press this button.',
    'મુખ્ય બનાવાય છે…': 'Making it the main copy…',
    '❌ પુશ પૂરો થયો નહીં — થોડી વાર પછી ફરી પ્રયાસ કરો.': '❌ The push did not finish — try again in a moment.',
    '⚠️ ક્લાઉડ પર હજી ડેટા દેખાયો નહીં — ફરી પ્રયાસ કરો.': '⚠️ The cloud still shows no data — try again.',
    'ક્લાઉડ પર લેજર નથી અને આ ડિવાઇસ પણ ખાલી છે — પુશ ટાળ્યો': 'there is no ledger on the cloud and this device is empty too — push skipped',
    'બહારની ફાઇલ બ્લોક/નિષ્ફળ — આઇકોન સ્થાનિક નથી': 'outside file blocked/failed — the icon is not local',
    '” પર મળ્યું — એ વાપર્યું': '" found there — used it',
    'મૃત બટન': 'dead button'
  });
  Object.assign(DICT.hi, {
    'આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બનાવો': 'इस डिवाइस का डेटा क्लाउड पर मुख्य बनाएँ',
    'જ્યારે ક્લાઉડ પર જૂનાં "ડિલીટ" ચિહ્ન પડી ગયાં હોય ને એટલે આ ડિવાઇસની પાર્ટી/એન્ટ્રી કપાઈ જતી હોય ત્યારે જ વાપરવું. આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બનશે —': 'यह तभी इस्तेमाल करें जब क्लाउड पर पुराने डिलीट-चिह्न इस डिवाइस की पार्टी/एंट्री काट रहे हों। इस डिवाइस का डेटा क्लाउड पर मुख्य बनेगा —',
    'કોઈ રેકોર્ડ ડિલીટ થતો નથી.': 'कोई रिकॉर्ड डिलीट नहीं होता।',
    'મુખ્ય બનાવો': 'मुख्य बनाएँ',
    'ફક્ત એડમિન. ક્લાઉડ સાથે સાઇન-ઇન હોય તો જ ચાલશે.': 'केवल एडमिन। क्लाउड में साइन-इन होने पर ही चलेगा।',
    'આ ડિવાઇસ: પાર્ટી': 'यह डिवाइस: पार्टी',
    'જૂનાં ડિલીટ ચિહ્ન:': 'पुराने डिलीट-चिह्न:',
    '🔒 આ કામ ફક્ત એડમિન ડિવાઇસ પર થાય છે.': '🔒 यह काम केवल एडमिन डिवाइस पर होता है।',
    '🔒 પહેલા એડમિન તરીકે લૉગિન કરો.': '🔒 पहले एडमिन के रूप में लॉगिन करें।',
    '❌ આ ડિવાઇસનો ડેટા વાંચી શકાયો નહીં.': '❌ इस डिवाइस का डेटा पढ़ा नहीं जा सका।',
    '⚠️ આ ડિવાઇસમાં પાર્ટી કે એન્ટ્રી નથી — ખાલી ડિવાઇસને મુખ્ય બનાવી શકાય નહીં.': '⚠️ इस डिवाइस में पार्टी या एंट्री नहीं है — खाली डिवाइस को मुख्य नहीं बनाया जा सकता।',
    '🔒 ક્લાઉડ સાથે જોડાણ નથી — પહેલા એડમિન OTP થી સાઇન-ઇન કરો, પછી આ બટન દબાવો.': '🔒 क्लाउड से जुड़ाव नहीं है — पहले एडमिन OTP से साइन-इन करें, फिर यह बटन दबाएँ।',
    'મુખ્ય બનાવાય છે…': 'मुख्य बनाया जा रहा है…',
    '❌ પુશ પૂરો થયો નહીં — થોડી વાર પછી ફરી પ્રયાસ કરો.': '❌ पुश पूरा नहीं हुआ — थोड़ी देर बाद फिर कोशिश करें।',
    '⚠️ ક્લાઉડ પર હજી ડેટા દેખાયો નહીં — ફરી પ્રયાસ કરો.': '⚠️ क्लाउड पर अभी डेटा नहीं दिखा — फिर कोशिश करें।',
    'ક્લાઉડ પર લેજર નથી અને આ ડિવાઇસ પણ ખાલી છે — પુશ ટાળ્યો': 'क्लाउड पर लेजर नहीं है और यह डिवाइस भी खाली है — पुश टाला गया',
    'બહારની ફાઇલ બ્લોક/નિષ્ફળ — આઇકોન સ્થાનિક નથી': 'बाहरी फ़ाइल ब्लॉक/निष्फल — आइकन स्थानीय नहीं है',
    '” પર મળ્યું — એ વાપર્યું': '" पर मिला — वही इस्तेमाल किया',
    'મૃત બટન': 'मृत बटन'
  });
  /* v1.2.138: Admin ઈમેલ + પાસવર્ડ લોગિન — નવી લીટીઓનું અંગ્રેજી. */
  Object.assign(DICT.en, {
    'Admin password': 'Admin password',
    'Admin account email': 'Admin account email',
    'supabaseAdminPassword': 'Admin password',
    'supabaseAdminPasswordConfirm': 'New password (only to change)',
    'supabasePasswordSignInBtn': 'Sign in with password',
    'supabasePasswordSaveBtn': 'Set / change password'
  });
  /* v1.2.138: Admin પાસવર્ડ લોગિનના નવા સંદેશા. */
  Object.assign(DICT.en, {
    'Supabaseમાં નોંધાયેલ Admin email — પાસવર્ડ અથવા OTP બંને આ જ ઈમેલ પર ચાલે છે.': 'The Admin email registered in Supabase — both the password and the OTP work on this one email.',
    'તમારો Admin પાસવર્ડ': 'Your Admin password',
    'એક જ વાર લોગિન કરો — પછી 400 દિવસ સુધી ડિવાઇસ જાતે જ જોડાયેલું રહે છે. પાસવર્ડ સંગ્રહાય નહીં; ફક્ત session આ browserમાં રહે છે.': 'Sign in once — after that the device stays connected on its own. The password is never stored; only the session stays in this browser.',
    'નવો પાસવર્ડ (ફક્ત બદલવા માટે)': 'New password (only to change it)',
    'ખાલી રાખો — બદલવો હોય તો જ ભરો': 'Leave blank — fill it only to change the password',
    'પાસવર્ડ બદલવા બંને બોક્સ ભરો (8+ અક્ષર). નીચેનું બટન દબાવો.': 'To change the password fill both boxes (8+ characters), then press the button below.',
    'પાસવર્ડ ભૂલાય તો આ રસ્તો વાપરો — ઈમેલ OTP થી સાઇન-ઇન અને નવો પાસવર્ડ સેટ.': 'If the password is forgotten use this route — sign in with the email OTP, then set a new password.',
    'પાસવર્ડ થી સાઇન-ઇન': 'Sign in with password',
    'પાસવર્ડ સેટ / બદલો': 'Set / change password',
    '⚠️ પહેલાં Supabase Project URL અને Publishable Key ભરો': '⚠️ Fill in the Supabase Project URL and Publishable Key first',
    '⚠️ Admin account email ભરો': '⚠️ Enter the Admin account email',
    '⚠️ પહેલાં Admin પાસવર્ડ ભરો': '⚠️ Enter the Admin password first',
    'ઈમેલ કે પાસવર્ડ સાચો નથી. ભૂલાયું હોય તો OTP થી સાઇન-ઇન કરો.': 'The email or password is not correct. If it is forgotten, sign in with the OTP.',
    '✅ પાસવર્ડ થી સાઇન-ઇન થયું — આ ડિવાઇસ હવે ક્લાઉડ સાથે જોડાયેલું છે.': '✅ Signed in with the password — this device is now connected to the cloud.',
    '✅ Admin સાઇન-ઇન થયું': '✅ Admin signed in',
    'સાઇન-ઇન નિષ્ફળ': 'Sign-in failed',
    '⚠️ નવો પાસવર્ડ ભરો (8+ અક્ષર)': '⚠️ Enter the new password (8+ characters)',
    '⚠️ પાસવર્ડ ઓછામાં ઓછો 8 અક્ષરનો રાખો': '⚠️ Keep the password at least 8 characters long',
    '⚠️ પાસવર્ડની શરૂઆત કે અંતમાં ખાલી જગ્યા ન રાખો': '⚠️ Do not start or end the password with a space',
    '⚠️ પહેલાં OTP થી સાઇન-ઇન કરો, પછી પાસવર્ડ સેટ કરો': '⚠️ Sign in with the OTP first, then set the password',
    'પાસવર્ડ સેવ થઈ રહ્યો છે…': 'Saving the password…',
    'પાસવર્ડ સેવ થઈ શકાયો નહીં': 'The password could not be saved',
    '✅ પાસવર્ડ સેવ થયો — હવે કોઈ પણ ડિવાઇસ પર ઈમેલ + પાસવર્ડ થી સીધું સાઇન-ઇન થશે.': '✅ Password saved — any device can now sign in directly with the email and password.',
    '✅ પાસવર્ડ સેવ થયો — હવે કોઈ પણ ડિવાઇસ પર મોબાઇલ / ઈમેલ + પાસવર્ડથી સીધું સાઇન-ઇન થશે.': '✅ Password saved — any device can now sign in directly with mobile / email and password.',
    '✅ પાસવર્ડ સેવ થયો': '✅ Password saved',
    'પાસવર્ડ ચકાસી રહ્યું છે…': 'Checking the password…',
    '✅ વેરિફાઇ થયું — ક્લાઉડનો બધો ડેટા આવી ગયો!': '✅ Verified — all cloud data loaded!',
    'વેરિફાઇ કરી ક્લાઉડ ડેટા લવાય છે…': 'Verifying and loading cloud data…',
    'ક્લાઉડથી બધો ડેટા આવી રહ્યો છે…': 'Loading all data from cloud…',
    'મોબાઇલ નંબર અથવા પાસવર્ડ ખોટો છે.': 'Mobile number or password is incorrect.',
    'મોબાઇલ નંબર અથવા પાસવર્ડ ખોટો છે. (નવા પાર્ટી સભ્ય હો તો નીચે “નવું પાર્ટી રજિસ્ટ્રેશન” પર ક્લિક કરો.)': 'Mobile number or password is incorrect. (New Party members can click “New Party Registration” below.)',
    'તમારો પાસવર્ડ લખો.': 'Enter your password.',
    'યોગ્ય 10 અંકનો નોંધાયેલ મોબાઇલ નંબર લખો.': 'Enter a valid 10-digit registered mobile number.',
    'ફેરફાર થતાં જ તરત ઓટો સિંક થાય': 'Auto-syncs instantly on every change'
  });
  Object.assign(DICT.en, { 'તમારો Admin ઈમેલ લખો': 'Enter your Admin email', 'ઈમેલમાં આવેલો કોડ દાખલ કરો': 'Enter the code that arrived by email', 'OTP ચકાસીને ખાતું લાવો': 'Verify the OTP and bring the account back' });
  Object.assign(DICT.hi, {
    'Admin password': 'Admin पासवर्ड',
    'Admin account email': 'Admin खाते का ईमेल',
    'supabaseAdminPassword': 'Admin पासवर्ड',
    'supabaseAdminPasswordConfirm': 'नया पासवर्ड (सिर्फ़ बदलने के लिए)',
    'supabasePasswordSignInBtn': 'पासवर्ड से साइन-इन',
    'supabasePasswordSaveBtn': 'पासवर्ड सेट / बदलें'
  });
  Object.assign(DICT.hi, {
    'Supabaseમાં નોંધાયેલ Admin email — પાસવર્ડ અથવા OTP બંને આ જ ઈમેલ પર ચાલે છે.': 'Supabase में दर्ज Admin ईमेल — पासवर्ड और OTP दोनों इसी ईमेल पर चलते हैं।',
    'તમારો Admin પાસવર્ડ': 'आपका Admin पासवर्ड',
    'એક જ વાર લોગિન કરો — પછી 400 દિવસ સુધી ડિવાઇસ જાતે જ જોડાયેલું રહે છે. પાસવર્ડ સંગ્રહાય નહીં; ફક્ત session આ browserમાં રહે છે.': 'एक बार लॉगिन करें — फिर डिवाइस अपने आप जुड़ा रहता है। पासवर्ड कहीं सेव नहीं होता; सिर्फ़ session इस ब्राउज़र में रहता है।',
    'નવો પાસવર્ડ (ફક્ત બદલવા માટે)': 'नया पासवर्ड (सिर्फ़ बदलने के लिए)',
    'ખાલી રાખો — બદલવો હોય તો જ ભરો': 'खाली रखें — बदलना हो तभी भरें',
    'પાસવર્ડ બદલવા બંને બોક્સ ભરો (8+ અક્ષર). નીચેનું બટન દબાવો.': 'पासवर्ड बदलने के लिए दोनों बॉक्स भरें (8+ अक्षर), फिर नीचे का बटन दबाएँ।',
    'પાસવર્ડ ભૂલાય તો આ રસ્તો વાપરો — ઈમેલ OTP થી સાઇન-ઇન અને નવો પાસવર્ડ સેટ.': 'पासवर्ड भूल जाए तो यह रास्ता इस्तेमाल करें — ईमेल OTP से साइन-इन कर नया पासवर्ड सेट करें।',
    'પાસવર્ડ થી સાઇન-ઇન': 'पासवर्ड से साइन-इन',
    'પાસવર્ડ સેટ / બદલો': 'पासवर्ड सेट / बदलें',
    '⚠️ પહેલાં Supabase Project URL અને Publishable Key ભરો': '⚠️ पहले Supabase Project URL और Publishable Key भरें',
    '⚠️ Admin account email ભરો': '⚠️ Admin खाते का ईमेल भरें',
    '⚠️ પહેલાં Admin પાસવર્ડ ભરો': '⚠️ पहले Admin पासवर्ड भरें',
    'ઈમેલ કે પાસવર્ડ સાચો નથી. ભૂલાયું હોય તો OTP થી સાઇન-ઇન કરો.': 'ईमेल या पासवर्ड सही नहीं है। भूल गए हों तो OTP से साइन-इन करें।',
    '✅ પાસવર્ડ થી સાઇન-ઇન થયું — આ ડિવાઇસ હવે ક્લાઉડ સાથે જોડાયેલું છે.': '✅ पासवर्ड से साइन-इन हो गया — यह डिवाइस अब क्लाउड से जुड़ा है।',
    '✅ Admin સાઇન-ઇન થયું': '✅ Admin साइन-इन हो गया',
    'સાઇન-ઇન નિષ્ફળ': 'साइन-इन नहीं हुआ',
    '⚠️ નવો પાસવર્ડ ભરો (8+ અક્ષર)': '⚠️ नया पासवर्ड भरें (8+ अक्षर)',
    '⚠️ પાસવર્ડ ઓછામાં ઓછો 8 અક્ષરનો રાખો': '⚠️ पासवर्ड कम से कम 8 अक्षर का रखें',
    '⚠️ પાસવર્ડની શરૂઆત કે અંતમાં ખાલી જગ્યા ન રાખો': '⚠️ पासवर्ड के शुरू या अंत में खाली जगह न रखें',
    '⚠️ પહેલાં OTP થી સાઇન-ઇન કરો, પછી પાસવર્ડ સેટ કરો': '⚠️ पहले OTP से साइन-इन करें, फिर पासवर्ड सेट करें',
    'પાસવર્ડ સેવ થઈ રહ્યો છે…': 'पासवर्ड सेव हो रहा है…',
    'પાસવર્ડ સેવ થઈ શકાયો નહીં': 'पासवर्ड सेव नहीं हो सका',
    '✅ પાસવર્ડ સેવ થયો — હવે કોઈ પણ ડિવાઇસ પર ઈમેલ + પાસવર્ડ થી સીધું સાઇન-ઇન થશે.': '✅ पासवर्ड सेव हो गया — अब किसी भी डिवाइस पर ईमेल और पासवर्ड से सीधे साइन-इन होगा।',
    '✅ પાસવર્ડ સેવ થયો — હવે કોઈ પણ ડિવાઇસ પર મોબાઇલ / ઈમેલ + પાસવર્ડથી સીધું સાઇન-ઇન થશે.': '✅ पासवर्ड सेव हो गया — अब किसी भी डिवाइस पर मोबाइल / ईमेल और पासवर्ड से सीधे साइन-इन होगा।',
    '✅ પાસવર્ડ સેવ થયો': '✅ पासवर्ड सेव हो गया',
    'પાસવર્ડ ચકાસી રહ્યું છે…': 'पासवर्ड जाँचा जा रहा है…',
    '✅ વેરિફાઇ થયું — ક્લાઉડનો બધો ડેટા આવી ગયો!': '✅ सत्यापित — क्लाउड का सारा डेटा आ गया!',
    'વેરિફાઇ કરી ક્લાઉડ ડેટા લવાય છે…': 'सत्यापित कर क्लाउड डेटा लाया जा रहा है…',
    'ક્લાઉડથી બધો ડેટા આવી રહ્યો છે…': 'क्लाउड से सारा डेटा आ रहा है…',
    'મોબાઇલ નંબર અથવા પાસવર્ડ ખોટો છે.': 'मोबाइल नंबर या पासवर्ड गलत है।',
    'મોબાઇલ નંબર અથવા પાસવર્ડ ખોટો છે. (નવા પાર્ટી સભ્ય હો તો નીચે “નવું પાર્ટી રજિસ્ટ્રેશન” પર ક્લિક કરો.)': 'मोबाइल नंबर या पासवर्ड गलत है। (नए पार्टी सदस्य नीचे “नया पार्टी पंजीकरण” पर क्लिक करें।)',
    'તમારો પાસવર્ડ લખો.': 'अपना पासवर्ड दर्ज करें।',
    'યોગ્ય 10 અંકનો નોંધાયેલ મોબાઇલ નંબર લખો.': 'सही 10 अंकों का पंजीकृत मोबाइल नंबर दर्ज करें।',
    'ફેરફાર થતાં જ તરત ઓટો સિંક થાય': 'बदलाव होते ही तुरंत ऑटो सिंक होता है'
  });
  Object.assign(DICT.hi, { 'તમારો Admin ઈમેલ લખો': 'अपना Admin ईमेल डालें', 'ઈમેલમાં આવેલો કોડ દાખલ કરો': 'ईमेल में आया कोड डालें', 'OTP ચકાસીને ખાતું લાવો': 'OTP जाँचें और खाता लौटाएँ' });

  /* Header sync popover: reassuring local-first status copy in all app languages. */
  Object.assign(DICT.en, {
    'ક્લાઉડ સિંકની સ્થિતિ': 'Cloud sync status',
    'ક્લાઉડ સિંકની સ્થિતિ જુઓ': 'View cloud sync status',
    'સિંકની સ્થિતિ જુઓ': 'View sync status',
    'સિંક બાકી': 'Sync pending',
    'તમારો ડેટા આ ડિવાઇસમાં સુરક્ષિત છે. ઇન્ટરનેટ મળતાં ક્લાઉડમાં આપમેળે મોકલાશે.': 'Your data is safe on this device. It will be sent to the cloud automatically when internet is available.',
    'સિંક થઈ રહ્યું છે…': 'Syncing…',
    'ક્લાઉડ સાથે ડેટાનું આદાન-પ્રદાન ચાલુ છે.': 'Data is syncing with the cloud.',
    'સિંકમાં સમસ્યા': 'Sync needs attention',
    'ક્લાઉડ સાથે સિંક થઈ શક્યું નથી. ઇન્ટરનેટ અને ક્લાઉડ ગોઠવણી તપાસો.': 'Could not sync with the cloud. Check your internet connection and cloud settings.',
    'તમારો ડેટા ક્લાઉડમાં સુરક્ષિત રીતે સેવ થયો છે.': 'Your data has been saved securely to the cloud.',
    'સિંક સ્થિતિ': 'Sync status',
    'હાલમાં ક્લાઉડમાં મોકલવાનું બાકી નથી.': 'Nothing is waiting to be sent to the cloud.'
  });
  Object.assign(DICT.hi, {
    'ક્લાઉડ સિંકની સ્થિતિ': 'क्लाउड सिंक की स्थिति',
    'ક્લાઉડ સિંકની સ્થિતિ જુઓ': 'क्लाउड सिंक की स्थिति देखें',
    'સિંકની સ્થિતિ જુઓ': 'सिंक की स्थिति देखें',
    'સિંક બાકી': 'सिंक बाकी है',
    'તમારો ડેટા આ ડિવાઇસમાં સુરક્ષિત છે. ઇન્ટરનેટ મળતાં ક્લાઉડમાં આપમેળે મોકલાશે.': 'आपका डेटा इस डिवाइस में सुरक्षित है। इंटरनेट मिलते ही यह अपने आप क्लाउड पर भेज दिया जाएगा।',
    'સિંક થઈ રહ્યું છે…': 'सिंक हो रहा है…',
    'ક્લાઉડ સાથે ડેટાનું આદાન-પ્રદાન ચાલુ છે.': 'क्लाउड के साथ डेटा का आदान-प्रदान जारी है।',
    'સિંકમાં સમસ્યા': 'सिंक में समस्या',
    'ક્લાઉડ સાથે સિંક થઈ શક્યું નથી. ઇન્ટરનેટ અને ક્લાઉડ ગોઠવણી તપાસો.': 'क्लाउड से सिंक नहीं हो सका। इंटरनेट और क्लाउड सेटिंग जाँचें।',
    'તમારો ડેટા ક્લાઉડમાં સુરક્ષિત રીતે સેવ થયો છે.': 'आपका डेटा क्लाउड पर सुरक्षित रूप से सेव हो गया है।',
    'સિંક સ્થિતિ': 'सिंक स्थिति',
    'હાલમાં ક્લાઉડમાં મોકલવાનું બાકી નથી.': 'फिलहाल क्लाउड पर भेजने के लिए कुछ बाकी नहीं है।'
  });

  /* Delete marks, cloud clean-up and the recycle bin (Settings → Data). */
  Object.assign(DICT.en, {
    "ડિલીટ ચિહ્ન અને ક્લાઉડ સફાઈ": "Delete marks and cloud clean-up",
    "જૂનાં ચિહ્ન કાઢો:": "Remove old marks:",
    "જૂનાં ચિહ્ન કાઢો": "Remove old marks",
    "રીસાયકલ બિન (આ ડિવાઇસ)": "Recycle bin (this device)",
    "બિન ખાલી કરો": "Empty bin",
    "છુપાયેલ": "hidden",
    "⚠️ આ સુવિધા ફક્ત Supabase ક્લાઉડ સાથે ચાલે છે.": "⚠️ This feature works only with Supabase cloud.",
    "🔒 પહેલા ક્લાઉડ સાથે એડમિન સાઇન-ઇન કરો.": "🔒 Sign in as Admin to the cloud first.",
    "આ પાછું લાવી શકાશે નહીં. આગળ વધવું?": "This cannot be undone. Continue?",
    "🔒 એડમિન સેશન મળ્યું નહીં — ફરી સાઇન-ઇન કરો.": "🔒 Admin session not found — sign in again.",
    "❌ સફાઈ નિષ્ફળ": "❌ Clean-up failed",
    "✅ સફાઈ પૂર્ણ — પાર્ટી:": "✅ Clean-up complete — parties:",
    "· મેપિંગ પંક્તિ:": "· mapping rows:",
    "આ સમય પહેલાંનાં ચિહ્ન માફ": "marks before this time are forgiven",
    "🔒 ક્લાઉડ સાથે જોડાણ નથી — પહેલા એડમિન સાઇન-ઇન કરો.": "🔒 Not connected to the cloud — sign in as Admin first.",
    "⚠️ ૨૪ કલાકથી જૂનું કોઈ ચિહ્ન નથી. તાજાં": "⚠️ No mark is older than 24 hours. Recent",
    "✅ કોઈ ડિલીટ ચિહ્ન નથી.": "✅ There are no delete marks.",
    "જો કોઈ ડિવાઇસ હજી સિંક ન થયું હોય તો ત્યાંનો ડિલીટ કરેલો ડેટા પાછો ક્લાઉડ પર આવી શકશે.": "If a device has not synced yet, its deleted data can come back to the cloud.",
    "❌ પહેલો સિંક પૂરો થયો નહીં — ચિહ્ન કાઢ્યાં નથી. ફરી પ્રયાસ કરો.": "❌ The first sync did not finish — no marks were removed. Try again.",
    "⚠️ આ ડિવાઇસનાં": "⚠️ This device's",
    "ચિહ્ન કપાયાં, પણ ક્લાઉડ પર નોંધ નથી ગઈ — સિંક થયા પછી ફરી દબાવો.": "marks were removed, but the cloud was not told — press again after a sync.",
    "✅ જૂનાં ચિહ્ન કઢાયાં — આ ડિવાઇસ:": "✅ Old marks removed — this device:",
    "· બીજા ડિવાઇસ સિંક કરતાં એમનાં ચિહ્ન પણ કપાશે.": "· when other devices sync, their marks will be removed too.",
    "આ ડિવાઇસ પર ડિલીટ ચિહ્ન — કુલ": "Delete marks on this device — total",
    "· ૨૪ કલાકથી જૂનાં:": "· older than 24 hours:",
    "માફ": "forgiven",
    "વખતનું ડિલીટ · કુલ": "deletes · total",
    "રેકોર્ડ · ૩૦ દિવસ પછી કાયમ માટે જશે": "records · gone for good after 30 days",
    "બિન ખાલી છે — હવે ડિલીટ કરેલું અહીં દેખાશે.": "The bin is empty — what you delete from now on will appear here.",
    "· ⚠️ સ્ટોરેજ ભરાઈ ગયું: જૂનાં બેચ કપાઈ ગયાં": "· ⚠️ Storage is full: old batches were dropped",
    "ક્લાઉડ સિંક પછી દૂર થયેલ": "removed after a cloud sync",
    "આ ડિવાઇસ પર ડિલીટ કરેલ": "deleted on this device",
    "⚠️ આ બેચ હવે બિનમાં નથી": "⚠️ This batch is no longer in the bin",
    "રેકોર્ડ પાછા આવ્યા": "records are back",
    "Settings → ડેટા માં નવાં સાધન: જૂનાં ડિલીટ ચિહ્ન કાઢો, ડિલીટ કરેલી પાર્ટી ક્લાઉડમાંથી સાફ કરો, અને ૩૦ દિવસનો રીસાયકલ બિન. પાર્ટી ડિલીટ કરતાં એના સંદેશ પણ જાય છે.": "New in Settings → Data: remove old delete marks, purge a deleted Party from the cloud, and a 30-day recycle bin. Deleting a Party now also removes its messages."
  });
  /* … and the same lines in Hindi. */
  Object.assign(DICT.hi, {
    "ડિલીટ ચિહ્ન અને ક્લાઉડ સફાઈ": "डिलीट चिह्न और क्लाउड सफ़ाई",
    "જૂનાં ચિહ્ન કાઢો:": "पुराने चिह्न हटाएँ:",
    "જૂનાં ચિહ્ન કાઢો": "पुराने चिह्न हटाएँ",
    "રીસાયકલ બિન (આ ડિવાઇસ)": "रीसायकल बिन (यह डिवाइस)",
    "બિન ખાલી કરો": "बिन खाली करें",
    "છુપાયેલ": "छुपा हुआ",
    "⚠️ આ સુવિધા ફક્ત Supabase ક્લાઉડ સાથે ચાલે છે.": "⚠️ यह सुविधा केवल Supabase क्लाउड के साथ चलती है।",
    "🔒 પહેલા ક્લાઉડ સાથે એડમિન સાઇન-ઇન કરો.": "🔒 पहले क्लाउड में एडमिन साइन-इन करें।",
    "આ પાછું લાવી શકાશે નહીં. આગળ વધવું?": "यह वापस नहीं लाया जा सकता। आगे बढ़ें?",
    "🔒 એડમિન સેશન મળ્યું નહીં — ફરી સાઇન-ઇન કરો.": "🔒 एडमिन सेशन नहीं मिला — फिर साइन-इन करें।",
    "❌ સફાઈ નિષ્ફળ": "❌ सफ़ाई विफल",
    "✅ સફાઈ પૂર્ણ — પાર્ટી:": "✅ सफ़ाई पूर्ण — पार्टी:",
    "· મેપિંગ પંક્તિ:": "· मैपिंग पंक्तियाँ:",
    "આ સમય પહેલાંનાં ચિહ્ન માફ": "इस समय से पहले के चिह्न माफ़",
    "🔒 ક્લાઉડ સાથે જોડાણ નથી — પહેલા એડમિન સાઇન-ઇન કરો.": "🔒 क्लाउड से जुड़ाव नहीं है — पहले एडमिन साइन-इन करें।",
    "⚠️ ૨૪ કલાકથી જૂનું કોઈ ચિહ્ન નથી. તાજાં": "⚠️ 24 घंटे से पुराना कोई चिह्न नहीं है। ताज़ा",
    "✅ કોઈ ડિલીટ ચિહ્ન નથી.": "✅ कोई डिलीट चिह्न नहीं है।",
    "જો કોઈ ડિવાઇસ હજી સિંક ન થયું હોય તો ત્યાંનો ડિલીટ કરેલો ડેટા પાછો ક્લાઉડ પર આવી શકશે.": "यदि कोई डिवाइस अभी सिंक नहीं हुआ है तो वहाँ का डिलीट किया डेटा क्लाउड पर वापस आ सकता है।",
    "❌ પહેલો સિંક પૂરો થયો નહીં — ચિહ્ન કાઢ્યાં નથી. ફરી પ્રયાસ કરો.": "❌ पहला सिंक पूरा नहीं हुआ — चिह्न नहीं हटाए गए। फिर प्रयास करें।",
    "⚠️ આ ડિવાઇસનાં": "⚠️ इस डिवाइस के",
    "ચિહ્ન કપાયાં, પણ ક્લાઉડ પર નોંધ નથી ગઈ — સિંક થયા પછી ફરી દબાવો.": "चिह्न हट गए, पर क्लाउड को सूचना नहीं गई — सिंक होने के बाद फिर दबाएँ।",
    "✅ જૂનાં ચિહ્ન કઢાયાં — આ ડિવાઇસ:": "✅ पुराने चिह्न हट गए — यह डिवाइस:",
    "· બીજા ડિવાઇસ સિંક કરતાં એમનાં ચિહ્ન પણ કપાશે.": "· दूसरे डिवाइस सिंक करते ही उनके चिह्न भी हट जाएँगे।",
    "આ ડિવાઇસ પર ડિલીટ ચિહ્ન — કુલ": "इस डिवाइस पर डिलीट चिह्न — कुल",
    "· ૨૪ કલાકથી જૂનાં:": "· 24 घंटे से पुराने:",
    "માફ": "माफ़",
    "વખતનું ડિલીટ · કુલ": "बार का डिलीट · कुल",
    "રેકોર્ડ · ૩૦ દિવસ પછી કાયમ માટે જશે": "रिकॉर्ड · 30 दिन बाद हमेशा के लिए चले जाएँगे",
    "બિન ખાલી છે — હવે ડિલીટ કરેલું અહીં દેખાશે.": "बिन खाली है — अब डिलीट किया हुआ यहाँ दिखेगा।",
    "· ⚠️ સ્ટોરેજ ભરાઈ ગયું: જૂનાં બેચ કપાઈ ગયાં": "· ⚠️ स्टोरेज भर गया: पुराने बैच हट गए",
    "ક્લાઉડ સિંક પછી દૂર થયેલ": "क्लाउड सिंक के बाद हटा हुआ",
    "આ ડિવાઇસ પર ડિલીટ કરેલ": "इस डिवाइस पर डिलीट किया हुआ",
    "⚠️ આ બેચ હવે બિનમાં નથી": "⚠️ यह बैच अब बिन में नहीं है",
    "રેકોર્ડ પાછા આવ્યા": "रिकॉर्ड वापस आ गए",
    "Settings → ડેટા માં નવાં સાધન: જૂનાં ડિલીટ ચિહ્ન કાઢો, ડિલીટ કરેલી પાર્ટી ક્લાઉડમાંથી સાફ કરો, અને ૩૦ દિવસનો રીસાયકલ બિન. પાર્ટી ડિલીટ કરતાં એના સંદેશ પણ જાય છે.": "Settings → डेटा में नए साधन: पुराने डिलीट चिह्न हटाएँ, डिलीट की गई पार्टी को क्लाउड से साफ़ करें, और 30 दिन का रीसायकल बिन। पार्टी डिलीट करने पर उसके संदेश भी चले जाते हैं।"
  });

  /* ---- પાર્ટી ↔ એડમિન વાતચીતની ભાષા (v1.2.156) ------------------------------
     The refusals a Party can meet - a loan that is not his, an invite that
     expired, a message that is too short - are written where they happen and
     translated here, so English and Hindi read the same sentence in their own
     words instead of a Gujarati line.                                          */
  Object.assign(DICT.en, {
    "તમારું પાર્ટી ખાતું આ લેજર સાથે જોડાયેલું નથી — એડમિનને કહો કે ખાતું ફરી જોડે.": "Your Party account is not linked to this ledger — ask the Admin to link it again.",
    "ઈમેલ ચકાસાયેલી સાઇન-ઇન જરૂરી છે — ફરી લોગિન કરો.": "A verified email sign-in is required — sign in again.",
    "લોન અરજીમાં મોબાઇલ નંબર ખોટો છે — ૧૦ અંકનો નંબર લખો.": "The mobile number in the loan application is wrong — enter 10 digits.",
    "ઓછામાં ઓછો એક જામીનદાર જરૂરી છે.": "At least one guarantor is required.",
    "જામીનદારની વિગતો ખોટી છે — ૧ કે ૨ જામીનદાર, નામ ૨ થી ૧૬૦ અક્ષર.": "Guarantor details are wrong — one or two guarantors, each name 2 to 160 characters.",
    "લોન અરજીની વિગતો અધૂરી કે ખોટી છે — રકમ, હેતુ, મોબાઇલ અને જામીનદાર તપાસો.": "Loan application details are incomplete or wrong — check the amount, purpose, mobile and guarantors.",
    "તમારા ખાતાની લોન પસંદ કરો — બીજાની લોન પર અરજી થઈ શકે નહીં.": "Choose a loan from your own account — you cannot apply against someone else's loan.",
    "જામીનદાર બદલીની અરજીની વિગતો અધૂરી કે ખોટી છે.": "The guarantor change request is incomplete or wrong.",
    "અરજી ઘણી મોટી છે — વિગતો ટૂંકી કરો.": "The application is too large — shorten the details.",
    "અરજીનો પ્રકાર ખોટો છે.": "The application type is wrong.",
    "વિષય ૨ થી ૧૨૦ અક્ષરનો રાખો.": "Keep the subject between 2 and 120 characters.",
    "સંદેશ ૨ થી ૪૦૦૦ અક્ષરનો રાખો.": "Keep the message between 2 and 4000 characters.",
    "પ્રોફાઇલની વિગતો ખોટી છે — નામ જરૂરી, બાકીની માહિતી મર્યાદામાં રાખો.": "Profile details are wrong — the name is required, keep the rest within limits.",
    "લેજરમાં તમારી પાર્ટી મળી નહીં — એડમિનને કહો કે લેજર સિંક કરે.": "Your Party was not found in the ledger — ask the Admin to sync the ledger.",
    "લેજર મળ્યું નહીં — એડમિનને કહો કે લેજર સિંક કરે.": "The ledger was not found — ask the Admin to sync the ledger.",
    "તમારું સેશન સમાપ્ત થયું છે — ફરી લોગિન કરો.": "Your session has ended — sign in again.",
    "પાર્ટી ક્લાઉડ સાઇન-ઇન જરૂરી છે — ફરી લોગિન કરો.": "Party cloud sign-in is required — sign in again.",
    "રજિસ્ટ્રેશન લિંક ખોટી છે — એડમિન પાસેથી નવી લિંક લો.": "The registration link is wrong — get a new link from the Admin.",
    "લિંકનો સમય પૂરો થઈ ગયો કે વપરાઈ ગઈ — એડમિન પાસેથી નવી લિંક લો.": "The link has expired or was already used — get a new one from the Admin.",
    "મોબાઇલ નંબર ૧૦ અંકનો હોવો જોઈએ.": "The mobile number must be 10 digits.",
    "વિગતો અધૂરી છે — નામ, પિતાનું નામ અને સરનામું ભરો.": "Details are incomplete — fill the name, father's name and address.",
    "આ મોબાઇલ કે ઈમેલ આ લેજરમાં પહેલેથી છે.": "This mobile or email already exists in this ledger.",
    "આ મોબાઇલ કે ઈમેલ પહેલેથી નોંધાયેલા છે.": "This mobile or email is already registered.",
    "પાસવર્ડ ઓછામાં ઓછા ૮ અક્ષરનો રાખો.": "Keep the password at least 8 characters long.",
    "ફરી પ્રયાસ કરો.": "Try again.",
    "આ નંબરનું એકાઉન્ટ પહેલેથી બનેલું છે.": "An account already exists for this number.",
    "કે પાસવર્ડ ભૂલી ગયા છો?": "or forgot your password?",
    "પૂર્વાવલોકન ·": "Preview ·",
    "લોન લેવાનું કારણ ૫૦૦ અક્ષર સુધીનું રાખો.": "Keep the reason within 500 characters.",
    "સરનામું ૫૦૦ અક્ષર સુધીનું રાખો.": "Keep the address within 500 characters.",
    "લોન અરજીમાં ૧૦ અંકનો મોબાઇલ નંબર લખો.": "Enter a 10 digit mobile number in the loan application.",
    "ઓછામાં ઓછો એક જામીનદાર ઉમેરો.": "Add at least one guarantor.",
    "વધુમાં વધુ બે જામીનદાર ઉમેરી શકાય.": "You can add at most two guarantors.",
    "એડમિને વિનંતી": "Request the Admin",
    "મંજૂર કર્યા પછી “લેજર ફોર્મમાં ખોલો” દબાવીને લોન સેવ કરો — ત્યારે જ પાર્ટીના ખાતામાં લોન ઊઠશે.": "After approving, press “Open in ledger form” and save the loan — only then does it appear in the Party's account.",
    "⚠️ ઓછામાં ઓછા ૨ અક્ષર લખો": "⚠️ Write at least 2 characters",
    "એડમિને જોયું": "Seen by Admin",
    "મોકલ્યું": "Sent",
    "પૂર્ણ": "Completed",
    "મંજૂર": "Approved",
    "નામંજૂર": "Rejected"
  });
  Object.assign(DICT.hi, {
    "તમારું પાર્ટી ખાતું આ લેજર સાથે જોડાયેલું નથી — એડમિનને કહો કે ખાતું ફરી જોડે.": "आपका पार्टी खाता इस लेजर से जुड़ा नहीं है — एडमिन से खाता फिर जोड़ने को कहें।",
    "ઈમેલ ચકાસાયેલી સાઇન-ઇન જરૂરી છે — ફરી લોગિન કરો.": "सत्यापित ईमेल साइन-इन आवश्यक है — फिर से लॉगिन करें।",
    "લોન અરજીમાં મોબાઇલ નંબર ખોટો છે — ૧૦ અંકનો નંબર લખો.": "ऋण आवेदन में मोबाइल नंबर गलत है — 10 अंकों का नंबर लिखें।",
    "ઓછામાં ઓછો એક જામીનદાર જરૂરી છે.": "कम से कम एक जमानतदार आवश्यक है।",
    "જામીનદારની વિગતો ખોટી છે — ૧ કે ૨ જામીનદાર, નામ ૨ થી ૧૬૦ અક્ષર.": "जमानतदार की जानकारी गलत है — एक या दो जमानतदार, नाम 2 से 160 अक्षर।",
    "લોન અરજીની વિગતો અધૂરી કે ખોટી છે — રકમ, હેતુ, મોબાઇલ અને જામીનદાર તપાસો.": "ऋण आवेदन की जानकारी अधूरी या गलत है — राशि, उद्देश्य, मोबाइल और जमानतदार जाँचें।",
    "તમારા ખાતાની લોન પસંદ કરો — બીજાની લોન પર અરજી થઈ શકે નહીં.": "अपने खाते का ऋण चुनें — किसी और के ऋण पर आवेदन नहीं हो सकता।",
    "જામીનદાર બદલીની અરજીની વિગતો અધૂરી કે ખોટી છે.": "जमानतदार बदली आवेदन की जानकारी अधूरी या गलत है।",
    "અરજી ઘણી મોટી છે — વિગતો ટૂંકી કરો.": "आवेदन बहुत बड़ा है — जानकारी छोटी करें।",
    "અરજીનો પ્રકાર ખોટો છે.": "आवेदन का प्रकार गलत है।",
    "વિષય ૨ થી ૧૨૦ અક્ષરનો રાખો.": "विषय 2 से 120 अक्षर का रखें।",
    "સંદેશ ૨ થી ૪૦૦૦ અક્ષરનો રાખો.": "संदेश 2 से 4000 अक्षर का रखें।",
    "પ્રોફાઇલની વિગતો ખોટી છે — નામ જરૂરી, બાકીની માહિતી મર્યાદામાં રાખો.": "प्रोफ़ाइल की जानकारी गलत है — नाम आवश्यक, बाकी जानकारी सीमा में रखें।",
    "લેજરમાં તમારી પાર્ટી મળી નહીં — એડમિનને કહો કે લેજર સિંક કરે.": "लेजर में आपकी पार्टी नहीं मिली — एडमिन से लेजर सिंक करने को कहें।",
    "લેજર મળ્યું નહીં — એડમિનને કહો કે લેજર સિંક કરે.": "लेजर नहीं मिला — एडमिन से लेजर सिंक करने को कहें।",
    "તમારું સેશન સમાપ્ત થયું છે — ફરી લોગિન કરો.": "आपका सत्र समाप्त हो गया — फिर से लॉगिन करें।",
    "પાર્ટી ક્લાઉડ સાઇન-ઇન જરૂરી છે — ફરી લોગિન કરો.": "पार्टी क्लाउड साइन-इन आवश्यक है — फिर से लॉगिन करें।",
    "રજિસ્ટ્રેશન લિંક ખોટી છે — એડમિન પાસેથી નવી લિંક લો.": "रजिस्ट्रेशन लिंक गलत है — एडमिन से नया लिंक लें।",
    "લિંકનો સમય પૂરો થઈ ગયો કે વપરાઈ ગઈ — એડમિન પાસેથી નવી લિંક લો.": "लिंक की अवधि समाप्त या उपयोग हो गई — एडमिन से नया लिंक लें।",
    "મોબાઇલ નંબર ૧૦ અંકનો હોવો જોઈએ.": "मोबाइल नंबर 10 अंकों का होना चाहिए।",
    "વિગતો અધૂરી છે — નામ, પિતાનું નામ અને સરનામું ભરો.": "जानकारी अधूरी है — नाम, पिता का नाम और पता भरें।",
    "આ મોબાઇલ કે ઈમેલ આ લેજરમાં પહેલેથી છે.": "यह मोबाइल या ईमेल इस लेजर में पहले से है।",
    "આ મોબાઇલ કે ઈમેલ પહેલેથી નોંધાયેલા છે.": "यह मोबाइल या ईमेल पहले से पंजीकृत है।",
    "પાસવર્ડ ઓછામાં ઓછા ૮ અક્ષરનો રાખો.": "पासवर्ड कम से कम 8 अक्षरों का रखें।",
    "ફરી પ્રયાસ કરો.": "फिर से प्रयास करें।",
    "આ નંબરનું એકાઉન્ટ પહેલેથી બનેલું છે.": "इस नंबर का खाता पहले से बना है।",
    "કે પાસવર્ડ ભૂલી ગયા છો?": "या पासवर्ड भूल गए?",
    "પૂર્વાવલોકન ·": "पूर्वावलोकन ·",
    "લોન લેવાનું કારણ ૫૦૦ અક્ષર સુધીનું રાખો.": "ऋण लेने का कारण 500 अक्षरों तक रखें।",
    "સરનામું ૫૦૦ અક્ષર સુધીનું રાખો.": "पता 500 अक्षरों तक रखें।",
    "લોન અરજીમાં ૧૦ અંકનો મોબાઇલ નંબર લખો.": "ऋण आवेदन में 10 अंकों का मोबाइल नंबर लिखें।",
    "ઓછામાં ઓછો એક જામીનદાર ઉમેરો.": "कम से कम एक जमानतदार जोड़ें।",
    "વધુમાં વધુ બે જામીનદાર ઉમેરી શકાય.": "अधिकतम दो जमानतदार जोड़ सकते हैं।",
    "એડમિને વિનંતી": "एडमिन से अनुरोध",
    "મંજૂર કર્યા પછી “લેજર ફોર્મમાં ખોલો” દબાવીને લોન સેવ કરો — ત્યારે જ પાર્ટીના ખાતામાં લોન ઊઠશે.": "मंज़ूर करने के बाद “लेजर फ़ॉर्म में खोलें” दबाकर ऋण सेव करें — तभी पार्टी के खाते में ऋण आएगा।",
    "⚠️ ઓછામાં ઓછા ૨ અક્ષર લખો": "⚠️ कम से कम 2 अक्षर लिखें",
    "એડમિને જોયું": "एडमिन ने देखा",
    "મોકલ્યું": "भेजा",
    "પૂર્ણ": "पूर्ण",
    "મંજૂર": "मंज़ूर",
    "નામંજૂર": "अस्वीकृत"
  });

  /* the reviewing screens the Admin hands to a member (v1.2.160) */
  Object.assign(DICT.en, {
    "આ અરજી વાંચી શકાઈ નહીં —": "This application could not be read —",
    "✅ લોન લેજરમાં ઉમેરાઈ": "✅ Loan added to the ledger",
    "⚠️ ફોર્મ ભરાઈ શક્યું નહીં — પેજ ફરી ખોલો": "⚠️ The form could not be filled — reopen the page",
    "સામાન્ય વિનંતીઓ ·": "General requests ·",
    "લોન / જામીન અરજીઓ — નિર્ણય": "Loan / guarantor applications — decision",
    "અરજીઓ લવાઈ રહી છે…": "Loading the applications…",
    "તમને આ લેજરની અરજી ચકાસવાની સત્તા એડમિને આપી છે. તમે અરજી મંજૂર કે નામંજૂર કરી શકો — લોનની એન્ટ્રી એડમિન લેજરમાં કરશે.": "The Admin has given you the right to review this ledger's applications. You may approve or reject an application — the Admin enters the loan in the ledger.",
    "નિર્ણય": "Decision",
    "અરજીનો નિર્ણય": "Application decision",
    "નિર્ણયનું કારણ કે ટીપ્પણી": "Reason or remark for the decision",
    "નિર્ણય સેવ કરો": "Save the decision",
    "સેવ થયું · પાર્ટીને તરત દેખાશે": "Saved · the Party sees it at once",
    "નિર્ણય સેવ થયો નથી.": "The decision was not saved.",
    "અરજીઓ લાવી શકાઈ નથી.": "Could not load the applications.",
    "અરજી ચકાસવાની સત્તા": "Right to review applications",
    "યાદી લવાઈ રહી છે…": "Loading the list…",
    "જેને અરજી ચકાસવાની સત્તા આપવી હોય તેનો મોબાઇલ કે ઈમેલ લખો. તે વ્યક્તિ પાર્ટી તરીકે લોગિન કરે એટલે તેને “અરજી ચકાસો” ટાઇલ દેખાશે — લેજરનો હિસાબ એને દેખાશે નહીં.": "Write the mobile or email of the person who should review applications. Once he signs in as a Party he sees the review tile — the ledger stays closed to him.",
    "સત્તા આપો": "Grant the right",
    "હાલ સત્તા ધરાવે છે": "Currently authorised",
    "· નિર્ણય લીધો છે": "· has taken decisions",
    "સત્તા પાછી લો": "Withdraw the right",
    "સત્તા પાછી લેવાઈ નથી.": "The right was not withdrawn.",
    "✅ સત્તા આપી દીધી": "✅ Right granted",
    "સત્તા આપી શકાઈ નથી.": "The right could not be granted.",
    "યાદી લાવી શકાઈ નથી.": "Could not load the list."
  });
  Object.assign(DICT.hi, {
    "આ અરજી વાંચી શકાઈ નહીં —": "यह आवेदन पढ़ा नहीं जा सका —",
    "✅ લોન લેજરમાં ઉમેરાઈ": "✅ ऋण लेजर में जोड़ा गया",
    "⚠️ ફોર્મ ભરાઈ શક્યું નહીં — પેજ ફરી ખોલો": "⚠️ फ़ॉर्म भरा नहीं जा सका — पेज फिर खोलें",
    "સામાન્ય વિનંતીઓ ·": "सामान्य विनंतियाँ ·",
    "લોન / જામીન અરજીઓ — નિર્ણય": "ऋण / जमानतदार आवेदन — निर्णय",
    "અરજીઓ લવાઈ રહી છે…": "आवेदन लाए जा रहे हैं…",
    "તમને આ લેજરની અરજી ચકાસવાની સત્તા એડમિને આપી છે. તમે અરજી મંજૂર કે નામંજૂર કરી શકો — લોનની એન્ટ્રી એડમિન લેજરમાં કરશે.": "एडमिन ने आपको इस लेजर के आवेदन जाँचने का अधिकार दिया है। आप आवेदन मंज़ूर या अस्वीकार कर सकते हैं — ऋण की एंट्री एडमिन लेजर में करेगा।",
    "નિર્ણય": "निर्णय",
    "અરજીનો નિર્ણય": "आवेदन का निर्णय",
    "નિર્ણયનું કારણ કે ટીપ્પણી": "निर्णय का कारण या टिप्पणी",
    "નિર્ણય સેવ કરો": "निर्णय सेव करें",
    "સેવ થયું · પાર્ટીને તરત દેખાશે": "सेव हुआ · पार्टी को तुरंत दिखेगा",
    "નિર્ણય સેવ થયો નથી.": "निर्णय सेव नहीं हुआ।",
    "અરજીઓ લાવી શકાઈ નથી.": "आवेदन लाए नहीं जा सके।",
    "અરજી ચકાસવાની સત્તા": "आवेदन जाँचने का अधिकार",
    "યાદી લવાઈ રહી છે…": "सूची लाई जा रही है…",
    "જેને અરજી ચકાસવાની સત્તા આપવી હોય તેનો મોબાઇલ કે ઈમેલ લખો. તે વ્યક્તિ પાર્ટી તરીકે લોગિન કરે એટલે તેને “અરજી ચકાસો” ટાઇલ દેખાશે — લેજરનો હિસાબ એને દેખાશે નહીં.": "जिसे आवेदन जाँचने का अधिकार देना है उसका मोबाइल या ईमेल लिखें। वह पार्टी के रूप में लॉगिन करेगा तो उसे आवेदन जाँचने की टाइल दिखेगी — लेजर उसे नहीं दिखेगा।",
    "સત્તા આપો": "अधिकार दें",
    "હાલ સત્તા ધરાવે છે": "अभी अधिकार रखते हैं",
    "· નિર્ણય લીધો છે": "· निर्णय लिया है",
    "સત્તા પાછી લો": "अधिकार वापस लें",
    "સત્તા પાછી લેવાઈ નથી.": "अधिकार वापस नहीं लिया गया।",
    "✅ સત્તા આપી દીધી": "✅ अधिकार दे दिया",
    "સત્તા આપી શકાઈ નથી.": "अधिकार नहीं दिया जा सका।",
    "યાદી લાવી શકાઈ નથી.": "सूची नहीं लाई जा सकी।"
  });
  Object.assign(DICT.en, {
    "લેજર પસંદ કરો": "Select ledger",
    "નવું લોન અરજી ફોર્મ": "New Loan Application Form",
    "મારા લોન ફોર્મ": "My Loan Forms",
    "આ ફક્ત લોન અરજી ફોર્મની યાદી છે. પાર્ટીની ઓનલાઇન અરજી ઉપરના કાર્ડમાં દેખાય છે — લોનના લેજર હિસાબ “હિસાબ વિભાગ” માં જુઓ.": "This list shows loan application forms only. Online Party applications appear in the card above — view loan ledger accounts in Ledger Section.",
    "તમારા મોકલેલા લોન અરજી ફોર્મ અને તેની સ્થિતિ અહીં દેખાય છે.": "Your submitted loan application forms and their status appear here.",
    "લોન અરજી ફોર્મ જુઓ / ભરો": "View / fill loan application form",
    "લોન અરજી ફોર્મ અને સ્થિતિ": "Loan application form and status",
    "લેજર પ્રમાણે હિસાબો": "Ledger-wise accounts",
    "લેજર પ્રમાણે હિસાબ, હપ્તા અને ચુકવણી": "Ledger-wise account, instalments and payments",
    "લેજરનો હિસાબ": "Ledger account",
    "હિસાબ વિભાગ — લેજર પ્રમાણે હિસાબો": "Ledger Section — Ledger-wise accounts",
    "વિનંતી ફોર્મ": "Request Form",
    "એડમિનને નવી વિનંતી મોકલો": "Send a new request to Admin",
    "હજુ કોઈ લેજર નથી.": "No ledgers yet.",
    "કોઈ લેજર ઉપલબ્ધ નથી.": "No ledger available.",
    "આ સભ્યનો હજુ કોઈ લેજર હિસાબ નથી.": "This member has no ledger accounts yet.",
    "આ લેજરમાં કોઈ નોંધ નથી.": "No entries in this ledger.",
    "બધા લેજર": "All ledgers",
    "વિભાગ લેજર": "Section ledger",
    "જમા લેજર": "Income ledger",
    "જાવક લેજર": "Expense ledger",
    "જમા / વસૂલ": "Income / Recovered",
    "જાવક / આપેલ": "Expense / Given",
    "બાકી / ચોખ્ખું": "Outstanding / Net",
    "હિસાબો": "Accounts",
    "મોકલેલા": "submitted",
    "વિનંતી": "request",
    "હજુ": "yet",
    "વસૂલ": "recovered",
    "ચોખ્ખું": "net",
    "ડેટા પુનઃસ્થાપિત કરો": "Restore Data",
    "પુનઃસ્થાપિત કરો": "Restore",
    "પુનઃસ્થાપિત": "Restore",
    "કુલ સભ્ય ફી": "Total Member Fee",
    "પાર્ટીના સંદેશા": "Party messages",
    "સંદેશા": "Messages",
    "સેવ કરેલી નકલમાંથી ડેટા પાછો લાવો": "Restore data from a saved backup",
    "પાછો": "back",
    "તાજેતરનો હિસાબ": "RECENT ACTIVITY",
    "તાજેતરના લોગિન જુઓ": "See recent sign-ins",
    "આ ખાતામાંથી બહાર નીકળો": "Sign out of this account",
    "અરજીઓ અને રજિસ્ટ્રેશન લિંક": "Applications and registration link",
    "પાર્ટીની ઓનલાઇન અરજીઓ અને રજિસ્ટ્રેશન લિંક": "Online Party applications and registration link",
    "Smart Ledger": "Smart Ledger",
    "પસંદ કરો": "Select",
    "ખોલો": "Open"
  });
  Object.assign(DICT.hi, {
    "લેજર પસંદ કરો": "लेज़र चुनें",
    "નવું લોન અરજી ફોર્મ": "नया ऋण आवेदन फ़ॉर्म",
    "મારા લોન ફોર્મ": "मेरे ऋण फ़ॉर्म",
    "આ ફક્ત લોન અરજી ફોર્મની યાદી છે. પાર્ટીની ઓનલાઇન અરજી ઉપરના કાર્ડમાં દેખાય છે — લોનના લેજર હિસાબ “હિસાબ વિભાગ” માં જુઓ.": "यह केवल ऋण आवेदन फ़ॉर्म की सूची है। पार्टी के ऑनलाइन आवेदन ऊपर कार्ड में दिखते हैं — ऋण के लेज़र हिसाब “हिसाब अनुभाग” में देखें।",
    "તમારા મોકલેલા લોન અરજી ફોર્મ અને તેની સ્થિતિ અહીં દેખાય છે.": "आपके भेजे गए ऋण आवेदन फ़ॉर्म और उनकी स्थिति यहाँ दिखती है।",
    "લોન અરજી ફોર્મ જુઓ / ભરો": "ऋण आवेदन फ़ॉर्म देखें / भरें",
    "લોન અરજી ફોર્મ અને સ્થિતિ": "ऋण आवेदन फ़ॉर्म और स्थिति",
    "લેજર પ્રમાણે હિસાબો": "लेज़र के अनुसार हिसाब",
    "લેજર પ્રમાણે હિસાબ, હપ્તા અને ચુકવણી": "लेज़र के अनुसार हिसाब, किस्तें और भुगतान",
    "લેજરનો હિસાબ": "लेज़र का हिसाब",
    "હિસાબ વિભાગ — લેજર પ્રમાણે હિસાબો": "हिसाब अनुभाग — लेज़र के अनुसार हिसाब",
    "વિનંતી ફોર્મ": "विनंती फ़ॉर्म",
    "એડમિનને નવી વિનંતી મોકલો": "एडमिन को नई विनंती भेजें",
    "હજુ કોઈ લેજર નથી.": "अभी कोई लेज़र नहीं है।",
    "કોઈ લેજર ઉપલબ્ધ નથી.": "कोई लेज़र उपलब्ध नहीं है।",
    "આ સભ્યનો હજુ કોઈ લેજર હિસાબ નથી.": "इस सदस्य का अभी कोई लेज़र हिसाब नहीं है।",
    "આ લેજરમાં કોઈ નોંધ નથી.": "इस लेज़र में कोई प्रविष्टि नहीं है।",
    "બધા લેજર": "सभी लेज़र",
    "વિભાગ લેજર": "विभाग लेज़र",
    "જમા લેજર": "जमा लेज़र",
    "જાવક લેજર": "जावक लेज़र",
    "જમા / વસૂલ": "जमा / वसूल",
    "જાવક / આપેલ": "जावक / दिया",
    "બાકી / ચોખ્ખું": "बाकी / शुद्ध",
    "હિસાબો": "हिसाब",
    "મોકલેલા": "भेजे गए",
    "વિનંતી": "विनंती",
    "હજુ": "अभी",
    "વસૂલ": "वसूल",
    "ચોખ્ખું": "शुद्ध",
    "ડેટા પુનઃસ્થાપિત કરો": "डेटा पुनर्स्थापित करें",
    "પુનઃસ્થાપિત કરો": "पुनर्स्थापित करें",
    "પુનઃસ્થાપિત": "पुनर्स्थापित",
    "કુલ સભ્ય ફી": "कुल सदस्य शुल्क",
    "પાર્ટીના સંદેશા": "पार्टी संदेश",
    "સંદેશા": "संदेश",
    "સેવ કરેલી નકલમાંથી ડેટા પાછો લાવો": "सहेजी गई नकल से डेटा वापस लाएँ",
    "પાછો": "वापस",
    "તાજેતરનો હિસાબ": "हाल का हिसाब",
    "તાજેતરના લોગિન જુઓ": "हाल के लॉगिन देखें",
    "આ ખાતામાંથી બહાર નીકળો": "इस खाते से बाहर निकलें",
    "અરજીઓ અને રજિસ્ટ્રેશન લિંક": "आवेदन और रजिस्ट्रेशन लिंक",
    "પાર્ટીની ઓનલાઇન અરજીઓ અને રજિસ્ટ્રેશન લિંક": "पार्टी के ऑनलाइन आवेदन और रजिस्ट्रेशन लिंक",
    "Smart Ledger": "Smart Ledger",
    "પસંદ કરો": "चुनें",
    "ખોલો": "खोलें"
  });
  Object.assign(DICT.gu, {
    "Smart Ledger": "Smart Ledger"
  });
  // Entry screens: keep these phrases complete rather than mixing languages.
  Object.assign(DICT.gu, {
    "Entries": "એન્ટ્રીઓ", "Date:": "તારીખ:", "Cat:": "કેટેગરી:", "Party:": "સભ્ય:",
    "All Dates": "બધી તારીખો", "Today": "આજે", "Yesterday": "ગઈકાલે", "Last 7 Days": "છેલ્લા ૭ દિવસ", "Last 30 Days": "છેલ્લા ૩૦ દિવસ", "This Week": "આ અઠવાડિયું", "This Month": "આ મહિનો", "This Quarter": "આ ત્રિમાસિક", "This Year": "આ વર્ષ", "Last Month": "ગયા મહિને", "Last Quarter": "ગયા ત્રિમાસિક", "Last Year": "ગયા વર્ષે", "This Financial Year": "આ નાણાકીય વર્ષ", "Last Financial Year": "ગયા નાણાકીય વર્ષે", "Custom": "પસંદગીનો ગાળો", "Select All": "બધું પસંદ કરો", "No entries.": "કોઈ એન્ટ્રી નથી.", "No data.": "કોઈ માહિતી નથી.", "No categories in view": "કોઈ કેટેગરી નથી", "Doc. Number": "દસ્તાવેજ નંબર", "Bill / Receipt / Voucher No.": "બિલ / રસીદ / વાઉચર નંબર", "Category & Type": "કેટેગરી અને પ્રકાર", "(Multiple lines = split entries)": "(વધુ લાઇન એટલે અલગ એન્ટ્રીઓ)", "Add Line": "લાઇન ઉમેરો", "+Cat": "+કેટેગરી", "Module Info / મોડ્યુલ માહિતી": "વિભાગની માહિતી", "Account · Payment mode · Remarks": "ખાતું · ચુકવણી રીત · નોંધ", "Optional remarks…": "નોંધ (વૈકલ્પિક)…", "Payment Mode": "ચુકવણીની રીત", "Add Entry": "એન્ટ્રી ઉમેરો", "Cancel Edit": "સુધારો રદ કરો", "Fill all fields & submit": "બધી વિગતો ભરીને સેવ કરો", "Tip: Press": "સૂચન: દબાવો", "to close": "બંધ કરવા", "-- Select or type party --": "-- સભ્ય પસંદ કરો અથવા લખો --", "સભ્ય ફિલ્ટર:": "સભ્ય ફિલ્ટર:"
  });
  Object.assign(DICT.hi, {
    "Date:": "तारीख:", "Cat:": "श्रेणी:", "Party:": "सदस्य:", "This Financial Year": "यह वित्त वर्ष", "Last Financial Year": "पिछला वित्त वर्ष", "No entries.": "कोई प्रविष्टि नहीं।", "No data.": "कोई जानकारी नहीं।", "No categories in view": "कोई श्रेणी नहीं", "Doc. Number": "दस्तावेज़ संख्या", "Bill / Receipt / Voucher No.": "बिल / रसीद / वाउचर संख्या", "Category & Type": "श्रेणी और प्रकार", "(Multiple lines = split entries)": "(अलग पंक्तियाँ अलग प्रविष्टियाँ हैं)", "Add Line": "पंक्ति जोड़ें", "+Cat": "+श्रेणी", "Module Info / મોડ્યુલ માહિતી": "विभाग की जानकारी", "Account · Payment mode · Remarks": "खाता · भुगतान का तरीका · टिप्पणी", "Optional remarks…": "टिप्पणी (वैकल्पिक)…", "Payment Mode": "भुगतान का तरीका", "Add Entry": "प्रविष्टि जोड़ें", "Cancel Edit": "संपादन रद्द करें", "Fill all fields & submit": "सभी विवरण भरकर सहेजें", "Tip: Press": "सुझाव: दबाएँ", "to close": "बंद करने के लिए", "-- Select or type party --": "-- सदस्य चुनें या लिखें --", "સભ્ય ફિલ્ટર:": "सदस्य फ़िल्टर:"
  });
  Object.assign(DICT.en, { "સભ્ય ફિલ્ટર:": "Member filter:", "તારીખ ફિલ્ટર સાફ કરો": "Clear date filter" });
  Object.assign(DICT.hi, { "તારીખ ફિલ્ટર સાફ કરો": "तारीख फ़िल्टर साफ करें" });
  Object.assign(DICT.en, {
    "🔒 લોન જોવાની પરવાનગી નથી": "🔒 You do not have permission to view this loan",
    "🔒 આ ફોર્મ જોવાની પરવાનગી નથી": "🔒 You do not have permission to view this form",
    "⚠️ અરજદારનું નામ પસંદ કરેલી લોન સાથે મેળ ખાતું નથી": "⚠️ The applicant does not match the selected loan",
    "જામીન ફોર્મ ડિલીટ કરો": "Delete guarantor form"
  });
  Object.assign(DICT.hi, {
    "🔒 લોન જોવાની પરવાનગી નથી": "🔒 आपको यह ऋण देखने की अनुमति नहीं है",
    "🔒 આ ફોર્મ જોવાની પરવાનગી નથી": "🔒 आपको यह फॉर्म देखने की अनुमति नहीं है",
    "⚠️ અરજદારનું નામ પસંદ કરેલી લોન સાથે મેળ ખાતું નથી": "⚠️ आवेदक चयनित ऋण से मेल नहीं खाता",
    "જામીન ફોર્મ ડિલીટ કરો": "जमानत फॉर्म हटाएँ"
  });
  Object.assign(DICT.en, {
    "પસંદ કરેલા દરેક જૂના જામીનદાર માટે એક નવો જામીનદાર ભરો.": "Enter one replacement for each selected guarantor.",
    "અરજદારનું નામ લોન સાથે મેળ ખાતું નથી.": "The applicant does not match the loan.",
    "એક જ નવા જામીનદારનું નામ બે વાર ન લખો.": "Do not enter the same new guarantor twice.",
    "લોન લેનાર પોતે જામીનદાર ન બની શકે.": "The borrower cannot be a guarantor.",
    "બદલવાનું કારણ ૨ થી ૧૦૦૦ અક્ષરમાં લખો.": "Enter a reason between 2 and 1000 characters."
  });
  Object.assign(DICT.hi, {
    "પસંદ કરેલા દરેક જૂના જામીનદાર માટે એક નવો જામીનદાર ભરો.": "हर चयनित पुराने जमानतदार के लिए एक नया जमानतदार भरें।",
    "અરજદારનું નામ લોન સાથે મેળ ખાતું નથી.": "आवेदक का नाम ऋण से मेल नहीं खाता।",
    "એક જ નવા જામીનદારનું નામ બે વાર ન લખો.": "एक ही नए जमानतदार का नाम दो बार न लिखें।",
    "લોન લેનાર પોતે જામીનદાર ન બની શકે.": "ऋण लेने वाला स्वयं जमानतदार नहीं हो सकता।",
    "બદલવાનું કારણ ૨ થી ૧૦૦૦ અક્ષરમાં લખો.": "बदलाव का कारण २ से १००० अक्षरों में लिखें।"
  });
  Object.assign(DICT.en, {
    "એડમિન લેજરમાં નાખે એટલે હપ્તા દેખાશે": "Installments appear once the administrator posts the loan.",
    "જામીન ફેરફાર લેજરમાં લાગુ થવાની ખાતરી બાકી છે": "The guarantor change has not yet been confirmed in the ledger.",
    "⚠️ નવા જામીનદારની ઓળખ સ્પષ્ટ નથી — સભ્ય યાદી તપાસો": "⚠️ The new guarantor's identity is ambiguous — check the member list.",
    "⚠️ અરજીની પાર્ટી અને લોન મેળ ખાતાં નથી — સિંક કરીને તપાસો": "⚠️ The applicant and loan do not match — sync and check."
  });
  Object.assign(DICT.hi, {
    "એડમિન લેજરમાં નાખે એટલે હપ્તા દેખાશે": "व्यवस्थापक के ऋण दर्ज करने पर किस्तें दिखेंगी।",
    "જામીન ફેરફાર લેજરમાં લાગુ થવાની ખાતરી બાકી છે": "जमानतदार बदलाव के बही में लागू होने की पुष्टि बाकी है।",
    "⚠️ નવા જામીનદારની ઓળખ સ્પષ્ટ નથી — સભ્ય યાદી તપાસો": "⚠️ नए जमानतदार की पहचान स्पष्ट नहीं है — सदस्य सूची जाँचें।",
    "⚠️ અરજીની પાર્ટી અને લોન મેળ ખાતાં નથી — સિંક કરીને તપાસો": "⚠️ आवेदन की पार्टी और ऋण मेल नहीं खाते — सिंक करके जाँचें।"
  });
  Object.assign(DICT.en, { "આ અરજી બદલાઈ ગઈ છે — યાદી તાજી કરીને ફરી તપાસો.": "This application has changed — refresh the list and review it again." });
  Object.assign(DICT.hi, { "આ અરજી બદલાઈ ગઈ છે — યાદી તાજી કરીને ફરી તપાસો.": "यह आवेदन बदल गया है — सूची ताज़ा करके फिर जाँचें।" });
  Object.assign(DICT.en, { "📋 મારી અરજીઓની સ્થિતિ": "📋 My applications and status" });
  Object.assign(DICT.hi, { "📋 મારી અરજીઓની સ્થિતિ": "📋 मेरे आवेदन और स्थिति" });
  var EN_SOURCE = {};
  Object.keys(DICT.en).forEach(function (sourceKey) {
    var english = DICT.en[sourceKey];
    if (typeof english === 'string' && !Object.prototype.hasOwnProperty.call(EN_SOURCE, english)) EN_SOURCE[english] = sourceKey;
  });
  var EN_PHRASES = Object.keys(EN_SOURCE).filter(function (key) { return /\s/.test(key) && key.length >= 5; }).sort(function (a, b) { return b.length - a.length; });
  var EN_TERMS = Array.from(new Set(Object.keys(EN_SOURCE).concat(Object.keys(DICT.gu), Object.keys(DICT.hi)))).filter(function (key) { return /^[A-Za-z][A-Za-z0-9'-]{2,}$/.test(key); }).sort(function (a, b) { return b.length - a.length; });
  var EN_TERM_RULES = EN_TERMS.map(function (key) {
    var source = EN_SOURCE[key];
    var escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return {
      key: key,
      pattern: new RegExp('(^|[^A-Za-z0-9])' + escaped + '(?=$|[^A-Za-z0-9])', 'g'),
      gu: DICT.gu[key] || source || key,
      hi: DICT.hi[key] || (source && DICT.hi[source]) || key
    };
  });
  /* શબ્દ-સ્તરનું પૂરક આવરણ (word-level fallback).
 એક-શબ્દનાં key અત્યારે ફક્ત "આખો શબ્દ = key" હોય ત્યારે જ બદલાય છે, એટલે લાંબું
 વાક્ય કે મિશ્ર લખાણ અંગ્રેજી/હિંદી મોડમાંય ગુજરાતી રહી જતું. અહીં દરેક શબ્દ
 શબ્દકોશમાં મળે તો બદલાય, જેથી પસંદ કરેલી ભાષા જ દેખાય. વપરાશકર્તાનો ડેટા
     (નામ, નોંધ, કેટેગરી — td અંદરના શબ્દ) આ પાસમાંથી પસાર થતો નથી. */
  var GUJARATI_SCRIPT = /[\u0A80-\u0AFF]/;
  var WORD_KEYS = {};
  ['en', 'hi'].forEach(function (language) {
    var table = DICT[language] || {};
    var words = {};
    Object.keys(table).forEach(function (key) {
      /* ટૂંકા શબ્દો ('છે', 'ફી', 'છ') પણ મહત્વનાં છે — એટલે લંબાઈની મર્યાદા નહીં. */
      if (key.indexOf(' ') !== -1 || !GUJARATI_SCRIPT.test(key)) return;
      var value = table[key];
      if (typeof value !== 'string' || !value) return;
      if (language === 'en' && GUJARATI_SCRIPT.test(value)) return;
      if (!Object.prototype.hasOwnProperty.call(words, key)) words[key] = value;
    });
    WORD_KEYS[language] = words;
  });
  var GLOSS_SUFFIXES = ['માંથી','નામાં','સાથે','થી','માં','ને','નું','ની','નો','ના','પર','જ','ઓ'];
  /* ફક્ત ચંપક બચ્યું હોય (વાક્ય-ખંડ ભાષાંતર પછી) તો તેને છોડી દઈએ — "membersની" → "members" */
  /* શુદ્ધ ચંપક (કેસ માર્કર) — અંગ્રેજીમાં અનુવાદ યોગ્ય ન લાગે, એટલે છોડી દઈએ. */
  var GLOSS_DROP = {'માં':1,'નામાં':1,'ને':1,'થી':1,'ની':1,'નો':1,'ના':1,'નું':1,'જ':1};
  function glossWord(core, words) {
    if (!core) return core;
    if (Object.prototype.hasOwnProperty.call(words, core)) return words[core];
    if (GLOSS_DROP[core]) return '';
    for (var i = 0; i < GLOSS_SUFFIXES.length; i++) {
      var ending = GLOSS_SUFFIXES[i];
      if (core.length <= ending.length + 1 || core.slice(-ending.length) !== ending) continue;
      var stem = core.slice(0, core.length - ending.length);
      if (stem && Object.prototype.hasOwnProperty.call(words, stem)) return words[stem];
    }
    /* અનજાણો શબ્દ (નામ, જાતનો ડેટા) જેમ છે તેમ રહે — કાઢી નાખવાનો નથી. */
    return core;
  }
  function glossGujaratiWords(out) {
    if (lang === 'gu' || !out) return out;
    if (!GUJARATI_SCRIPT.test(out)) return out;
    var words = WORD_KEYS[lang];
    if (!words) return out;
    /* ગુજરાતી શબ્દ-ક્રમ દરેક અલગ જોઈએ — અંગ્રેજી શબ્દ સાથે ચોંટી ગયેલું ચંપક પણ પકડાય. */
    return String(out).replace(/[\u0A80-\u0AFF]+/g, function (core) {
      var hit = glossWord(core, words);
      return hit;
    });
  }
  window.aymGlossGujaratiWords = glossGujaratiWords;
  window.aymLanguageCoverage = function () {
    return {
      en: Object.keys(DICT.en).length,
      hi: Object.keys(DICT.hi).length,
      words: { en: Object.keys(WORD_KEYS.en).length, hi: Object.keys(WORD_KEYS.hi).length }
    };
  };

  var KEY = 'aym_lang_v1';
  var lang = 'en';
  try {
    var savedLang = localStorage.getItem(KEY);
    lang = savedLang || 'en';
    if (!savedLang) localStorage.setItem(KEY, 'en');
  } catch (e) {}
  if (!DICT[lang] && lang !== 'gu') lang = 'en';

  var origText = new WeakMap();   /* text node → {source, rendered} */
  var origAttr = new WeakMap();   /* element → original/rendered attributes */
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1 };
  var ATTRS = ['placeholder', 'title', 'aria-label'];
  var USER_TEXT_CLASSES = { 'la-name': 1, 'la-who-cell': 1, 'mc-name': 1, 'member-name': 1, 'party-name': 1, 'user-content': 1, 'message-body': 1, 'entry-remarks': 1, 'transaction-description': 1 };
  var PHRASES = {};
  Object.keys(DICT).forEach(function (language) {
    PHRASES[language] = Object.keys(DICT[language]).filter(function (key) {
      return /\s/.test(key) && key.length >= 5;
    }).sort(function (a, b) { return b.length - a.length; });
  });

  function translateEnglishTerms(out) {
    if (lang === 'en') return out;
    /* ગુજરાતી સ્રોત ભાષા છે: ગુજરાતી લખાણ વચ્ચે લખેલા અંગ્રેજી શબ્દો (જેમ કે
       "… Cloud Sync તપાસો") લેખકે જાણીજોઈને લખ્યા છે, એટલે ગુજરાતી મોડમાં તેને બદલતા નહીં —
 નહીંતર એક જ લાઇન બે વાર ભવાય છે. */
    if (lang === 'gu' && GUJARATI_SCRIPT.test(out)) return out;
    EN_TERM_RULES.forEach(function (rule) {
      var replacement = lang === 'gu' ? rule.gu : rule.hi;
      if (!replacement || replacement === rule.key) return;
      out = out.replace(rule.pattern, function (match, prefix) { return prefix + replacement; });
    });
    return out;
  }

  // The guarantor undertaking is translated as a sentence assembled from separate spans.
  // Correct its base prefix and default two-guarantor wording before the first language pass.
  DICT.en['આથી'] = 'Hereby,';
  DICT.en['અમો જણાવેલ બંને જામીનદાર'] = 'the two named guarantors';
  DICT.en['અમો જણાવેલ તમામ જામીનદારો'] = 'the named guarantors';

  /* ભાષાંતર બે વાર ન લાગે તેવું સ્વેપ: જો બદલવાનો શબ્દ પોતે જ નવા લખાણમાં
 હોય (દા.ત. "Reset options" → "ડિફૉલ્ટ ગોઠવણી / Reset options") અને એ લખાણ
 પહેલેથી જ હોય, તો બીજી વાર નાખવું નહીં — નહીંતર એક જ લાઇન બે વાર ભવાય. */
  function swapPhrase(text, key, replacement) {
    if (!replacement || typeof replacement !== 'string' || key === replacement) return text;
    if (text.indexOf(key) === -1) return text;
    if (replacement.indexOf(key) !== -1 && text.indexOf(replacement) !== -1) return text;
    return text.split(key).join(replacement);
  }

  function translate(str, allowPhraseFallback) {
    if (!str) return str;
    var d = DICT[lang];
    if (!d) return str;
    var out = String(str), exact = false;
    if (Object.prototype.hasOwnProperty.call(d, str)) { out = d[str]; exact = true; }
    else if (lang !== 'en' && Object.prototype.hasOwnProperty.call(EN_SOURCE, str)) {
      var gujaratiSource = EN_SOURCE[str];
      out = lang === 'gu' ? gujaratiSource : (d[gujaratiSource] || gujaratiSource);
      exact = true;
    }
    if (exact) return translateEnglishTerms(glossGujaratiWords(out));
    if (allowPhraseFallback === false) return str;
    (PHRASES[lang] || []).forEach(function (key) {
      out = swapPhrase(out, key, d[key]);
    });
    if (lang !== 'en') EN_PHRASES.forEach(function (key) {
      var gujaratiSource = EN_SOURCE[key];
      var replacement = lang === 'gu' ? gujaratiSource : (d[gujaratiSource] || gujaratiSource);
      out = swapPhrase(out, key, replacement);
    });
    return translateEnglishTerms(glossGujaratiWords(out));
  }

  function isSkipped(node, allowTextareaAttrs) {
    var el = node.nodeType === 1 ? node : node.parentElement;
    while (el && el !== document.body && el !== document.documentElement) {
      if ((SKIP[el.tagName] && !(allowTextareaAttrs && el.tagName === 'TEXTAREA')) || el.hasAttribute('data-no-i18n') || el.isContentEditable) return true;
      /* side-car module (e.g. the Admin restore link) પોતાનું લખાણ જાતે રંગે છે — એના પર
         શબ્દ-જોડાણનો ફોલબેક ચલાવીએ તો અડધું-અડધું વાક્ય બને, એટલે એ લખાણ અમે છોડી દઈએ. */
      if (el.hasAttribute('data-aym-source')) return true;
      if (el.tagName === 'KBD') return true;
      if (el.classList && (el.classList.contains('aym-ver-chip') || el.classList.contains('aym-lang-btn') || el.classList.contains('aym-sub-text'))) return true;
      if (el.id === 'logoTitle') return true;
      if (el.classList) {
        for (var className in USER_TEXT_CLASSES) if (USER_TEXT_CLASSES[className] && el.classList.contains(className)) return true;
      }
      if (/^lf(?:DecName|GDecName|GDecG\d+Name)$/.test(el.id || '')) return true;
      el = el.parentElement;
    }
    return false;
  }

  function fixTextNode(node) {
    var record = origText.get(node);
    if (!record) record = { source: node.nodeValue, rendered: node.nodeValue };
    else if (node.nodeValue !== record.rendered) record.source = node.nodeValue;
    var base = record.source;
    var t = base.trim();
    if (!t) return;
    var inDataCell = false;
    try {
      var parent = node.parentElement;
      var cell = parent && parent.closest ? parent.closest('td') : null;
      var uiControl = parent && parent.closest ? parent.closest('button,a,.aym-badge,.badge,.status-badge,.pa-empty,.empty-state') : null;
      inDataCell = !!cell && !uiControl;
    } catch (e) {}
    var out = translate(t, !inDataCell);
    var next = (out === t) ? base : base.replace(t, out);
    if (node.nodeValue !== next) node.nodeValue = next;
    record.rendered = next;
    origText.set(node, record);
  }

  function fixAttrs(el) {
    var saved = origAttr.get(el) || {};
    ATTRS.forEach(function (a) {
      if (!el.hasAttribute(a)) return;
      var current = el.getAttribute(a);
      if (saved[a] === undefined) saved[a] = { source: current, rendered: current };
      else if (current !== saved[a].rendered) saved[a].source = current;
      var source = saved[a].source;
      var trimmed = String(source).trim();
      var out = translate(trimmed);
      var next = out === trimmed ? source : String(source).replace(trimmed, out);
      if (current !== next) el.setAttribute(a, next);
      saved[a].rendered = next;
    });
    origAttr.set(el, saved);
  }

  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { fixTextNode(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) {
      if (SKIP[root.tagName] && root.tagName !== 'TEXTAREA') return;
      if (isSkipped(root, true)) return;
      fixAttrs(root);
    }
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var n, nodes = [];
    while ((n = tw.nextNode())) nodes.push(n);
    nodes.forEach(function (t) { if (!isSkipped(t)) fixTextNode(t); });
    if (root.querySelectorAll) {
      var els = root.querySelectorAll('[placeholder],[title],[aria-label]');
      Array.prototype.forEach.call(els, function (el) { if (!isSkipped(el, true)) fixAttrs(el); });
    }
  }

  var reapplyTimer = null;
  function scheduleApply() {
    clearTimeout(reapplyTimer);
    reapplyTimer = setTimeout(function () { try { applyLang(); } catch (e) {} }, 150);
  }
  var pendingI18nNodes = new Set();
  var i18nMutationTimer = null;
  function syncLanguageControls() {
    Array.prototype.forEach.call(document.querySelectorAll('.aym-lang-btn'), function (b) {
      var on = b.getAttribute('data-lang') === lang;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var hint = document.getElementById('aymLangHint');
    if (hint) {
      var hintText = lang === 'gu'
        ? 'હાલ: ગુજરાતી — એપનું લખાણ ગુજરાતીમાં; તમારો સેવ કરેલો ડેટા જેમ લખ્યો છે તેમ જ રહેશે.'
        : (lang === 'en'
          ? 'Current: English — interface labels and messages are in English; saved names and notes stay as entered.'
          : 'वर्तमान: हिंदी — ऐप के लेबल और संदेश हिंदी में हैं; सहेजे गए नाम और टिप्पणियाँ वैसे ही रहेंगी।');
      if (hint.textContent !== hintText) hint.textContent = hintText;
    }
  }
  function watchLanguageChanges() {
    if (!window.MutationObserver || !document.documentElement) return;
    try {
      var observer = new MutationObserver(function (mutations) {
        mutations.forEach(function (mutation) {
          if (mutation.type === 'childList') {
            Array.prototype.forEach.call(mutation.addedNodes, function (node) { pendingI18nNodes.add(node); });
          } else {
            pendingI18nNodes.add(mutation.target);
          }
        });
        clearTimeout(i18nMutationTimer);
        i18nMutationTimer = setTimeout(function () {
          var nodes = Array.from(pendingI18nNodes);
          pendingI18nNodes.clear();
          if (nodes.length > 35) applyLang();
          else {
            nodes.forEach(function (node) { try { walk(node); } catch (e) {} });
            syncLanguageControls();
          }
        }, 70);
      });
      observer.observe(document.documentElement, {
        childList: true, subtree: true, characterData: true,
        attributes: true, attributeFilter: ATTRS
      });
    } catch (e) {}
  }
  /* એપની મુખ્ય ફંક્શન પછી પણ ભાષા ફરી લગાડો (પેનલ/યાદી નવી બને ત્યારે) */
  var _openSettings = window.openSettings;
  if (typeof _openSettings === 'function') {
    window.openSettings = function () {
      var r = _openSettings.apply(this, arguments);
      try {
        var panel = document.querySelector('.settings-panel');
        if (panel) panel.scrollLeft = 0;
        var content = document.querySelector('.settings-content');
        if (content) content.scrollLeft = 0;
        var modal = document.getElementById('settingsModal');
        if (modal) modal.scrollLeft = 0;
      } catch (e) {}
      return r;
    };
  }
  ['switchSettingsTab', 'sidebarAction', 'openSettings', 'openProfile', 'openLoginHistory',
   'renderSettingsParties', 'renderSettingsModules', 'filterSettingsNavigation'].forEach(function (name) {
    var orig = window[name];
    if (typeof orig !== 'function') return;
    window[name] = function () {
      var r = orig.apply(this, arguments);
      scheduleApply();
      return r;
    };
  });

  /* કોઈપણ ક્લિક પછી (નવી પેનલ/યાદી ખૂલે ત્યારે) ફરી ભાષા લગાડો */
  document.addEventListener('click', scheduleApply, true);
  document.addEventListener('change', scheduleApply, true);
  function applyLang() {
    try {
      document.documentElement.setAttribute('lang', lang === 'gu' ? 'gu' : lang);
      walk(document.documentElement);
    } catch (e) {}
    syncLanguageControls();
    try { if (typeof window.aymQuickAccountRefresh === 'function') window.aymQuickAccountRefresh(); } catch (e) {}
  }

  window.aymTranslate = translate;
  window.aymGetLang = function () { return lang; };
  ['alert', 'confirm', 'prompt'].forEach(function (method) {
    var original = window[method];
    if (typeof original !== 'function' || original.__aymI18n) return;
    var wrapped = function () {
      var args = Array.prototype.slice.call(arguments);
      if (args.length && args[0] != null) args[0] = translate(String(args[0]));
      return original.apply(window, args);
    };
    wrapped.__aymI18n = true;
    try { window[method] = wrapped; } catch (e) {}
  });
  window.aymSetLang = function (next) {
    var allowed = { gu: 1, en: 1, hi: 1 };
    if (!allowed[next]) next = 'en';
    var changed = lang !== next;
    lang = next;
    try { localStorage.setItem(KEY, lang); } catch (e) {}
    applyLang();
    /* લોગિન સ્ક્રીનની અલગ નકલ, પ્રિન્ટ/પેનલ ફરી રેન્ડર થતાં આ પછી ભાષા લે —
 એટલે "પસંદ કરેલી ભાષા" બધે જ લાગે, માત્ર સેટિંગ્સમાં નહીં. */
    try { if (typeof window.aymRefreshLoginCopy === 'function') window.aymRefreshLoginCopy(); } catch (e) {}
    try {
      if (typeof CustomEvent === 'function' && document.dispatchEvent) {
        document.dispatchEvent(new CustomEvent('aym:languagechange', { detail: { lang: lang } }));
        if (typeof window.dispatchEvent === 'function') window.dispatchEvent(new CustomEvent('aym:languagechange', { detail: { lang: lang } }));
      }
    } catch (e) {}
    scheduleApply();
    setTimeout(function () { try { applyLang(); } catch (e) {} }, 260);
    if (!changed) return;
    try {
      if (typeof showToast === 'function') {
        showToast(lang === 'gu' ? '✅ ભાષા: ગુજરાતી' : (lang === 'en' ? '✅ Language: English' : '✅ भाषा: हिंदी'));
      }
    } catch (e) {}
  };

  /* v1.2.166 — the Party-side online form: the draft banner, the four-step strip,
     the "ઝલક" review card and the field-by-field guidance when a form is refused. */
  Object.assign(DICT.en, {
    "ઝલક": "Quick look",
    "📝 તમારું અધૂરું ફોર્મ ફોનમાંથી પાછું આવ્યું": "📝 Your unfinished form came back from this phone",
    "જ્યાં છોડ્યું ત્યાંથી ચાલુ છે": "Continuing where you left off",
    "નવેસરથી શરૂ કરો": "Start over",
    "અરજી મોકલતાં પહેલાં ઝલક": "A quick look before you send",
    "નીચેની વિગત એડમિને જશે. બરાબર હોય તો જ મોકલો.": "These details go to the admin. Send only if they are right.",
    "મોકલ્યા પછી એડમિન સમીક્ષા કરશે અને નિર્ણય થતાં તમને ખબર પડશે.": "The admin reviews it after sending and you will know once it is decided.",
    "જામીન ફેરફાર — ઝલક": "Guarantor change — a quick look",
    "આ અરજી એડમિનની મંજૂરી પછી જ અમલમાં આવશે.": "This change applies only after the admin approves it.",
    "મંજૂરી પહેલાં જૂના જામીનદાર જ જવાબદાર રહેશે.": "Until then the old guarantor stays responsible.",
    "✏️ સુધારા માટે ફોર્મ ખુલ્લું છે": "✏️ The form is open for corrections",
  });
  Object.assign(DICT.hi, {
    "ઝલક": "एक नज़र",
    "📝 તમારું અધૂરું ફોર્મ ફોનમાંથી પાછું આવ્યું": "📝 आपका अधूरा फ़ॉर्म इस फ़ोन से वापस आया",
    "જ્યાં છોડ્યું ત્યાંથી ચાલુ છે": "जहाँ छोड़ा था वहीं से जारी है",
    "નવેસરથી શરૂ કરો": "फिर से शुरू करें",
    "અરજી મોકલતાં પહેલાં ઝલક": "भेजने से पहले एक नज़र",
    "નીચેની વિગત એડમિને જશે. બરાબર હોય તો જ મોકલો.": "ये विवरण एडमिन के पास जाएँगे। सही हों तभी भेजें।",
    "મોકલ્યા પછી એડમિન સમીક્ષા કરશે અને નિર્ણય થતાં તમને ખબર પડશે.": "भेजने के बाद एडमिन समीक्षा करेंगे और निर्णय होते ही आपको पता चलेगा।",
    "જામીન ફેરફાર — ઝલક": "जमानतदार बदलाव — एक नज़र",
    "આ અરજી એડમિનની મંજૂરી પછી જ અમલમાં આવશે.": "यह बदलाव एडमिन की मंज़ूरी के बाद ही लागू होगा।",
    "મંજૂરી પહેલાં જૂના જામીનદાર જ જવાબદાર રહેશે.": "मंज़ूरी तक पुराना जमानतदार ही ज़िम्मेदार रहेगा।",
    "✏️ સુધારા માટે ફોર્મ ખુલ્લું છે": "✏️ सुधार के लिए फ़ॉर्म खुला है",
  });
  /* v1.2.167 — waiting queue, the application's trail and the signature pad */
  Object.assign(DICT.en, {
    "— હજુ મોકલાયેલી નથી": "— not sent yet",
    "· ઇન્ટરનેટ આવતાં જાતે મોકલાશે": "· will be sent by itself when the internet returns",
    "📴 હજી ઇન્ટરનેટ નથી — અરજી ફોનમાં જ સેવ છે": "📴 Still no internet — the application stays saved on the phone",
    "🗑️ ફોનમાંથી કાઢી નાખી": "🗑️ Removed from the phone",
    "📴 ઇન્ટરનેટ નથી — અરજી ફોનમાં સેવ થઈ છે. ઇન્ટરનેટ આવતાં જ જાતે મોકલાશે.": "📴 No internet — the application is saved on the phone and goes by itself once the internet returns.",
    "✅ બાકી રહેલી": "✅ Pending",
    "આંગળીથી સહી કરો. સહી ફોર્મ સાથે એડમિન સુધી જશે.": "Sign with your finger. The signature travels with the form to the admin.",
    "ચોખ્ખું કરો": "Clear",
    "✍️ સહી સેવ થઈ": "✍️ Signature saved",
  });
  Object.assign(DICT.hi, {
    "— હજુ મોકલાયેલી નથી": "— अभी भेजी नहीं गई",
    "· ઇન્ટરનેટ આવતાં જાતે મોકલાશે": "· इंटरनेट आते ही अपने-आप भेज दी जाएगी",
    "📴 હજી ઇન્ટરનેટ નથી — અરજી ફોનમાં જ સેવ છે": "📴 अभी इंटरनेट नहीं — आवेदन फ़ोन में ही सुरक्षित है",
    "🗑️ ફોનમાંથી કાઢી નાખી": "🗑️ फ़ोन से हटा दी",
    "📴 ઇન્ટરનેટ નથી — અરજી ફોનમાં સેવ થઈ છે. ઇન્ટરનેટ આવતાં જ જાતે મોકલાશે.": "📴 इंटरनेट नहीं — आवेदन फ़ोन में सुरक्षित है और इंटरनेट आते ही अपने-आप भेज दिया जाएगा।",
    "✅ બાકી રહેલી": "✅ बाकी",
    "આંગળીથી સહી કરો. સહી ફોર્મ સાથે એડમિન સુધી જશે.": "उँगली से हस्ताक्षर करें। हस्ताक्षर फ़ॉर्म के साथ एडमिन तक जाएगा।",
    "ચોખ્ખું કરો": "साफ़ करें",
    "✍️ સહી સેવ થઈ": "✍️ हस्ताक्षर सहेजे",
  });
  /* Cashbook-style account creation quick form */
  Object.assign(DICT.en, {
    "કેટેગરીનું નામ લખો, દિશા અને રચના પસંદ કરો, પછી પૂર્વાવલોકન ચકાસો.": "Enter the category name, choose direction and structure, then review the preview.",
    "પૂર્વાવલોકન": "Preview",
    "જૂનો 5-પગલાંનો ફોર્મ (વૈકલ્પિક)": "Previous 5-step form (optional)",
    "દા.ત. સભ્ય ફી, દાન, પ્રવાસ ખર્ચ": "e.g. member fee, donation, travel expense",
    "સભ્ય વ્યવહાર, લોન, વહીવટ": "member transactions, loans, administration",
    "માંડળી ફી": "membership fee",
    "દાન / સહયોગ": "donation / contribution",
    "ચા-પાણી": "refreshments",
    "સ્ટેશનરી": "stationery",
    "એકાઉન્ટ અને કેટેગરીનું નામ અલગ આપો, દિશા અને રચના પસંદ કરો, પછી પૂર્વાવલોકન ચકાસો.": "Enter the account and category names separately, choose direction and structure, then review the preview.",
    "એકાઉન્ટનું જૂથ અને કેટેગરી અલગ લખો; દિશા અને રચના પસંદ કરી પૂર્વાવલોકન તપાસો.": "Enter the account group and category separately, choose direction and structure, then review the preview.",
    "કેટેગરીનું નામ લખો, આવક/જાવક અને રચના પસંદ કરો; વિભાગ માટે જૂથની વિગતો ભરો.": "Enter the category name, choose income/expense and structure; add group details for a section.",
    "એકાઉન્ટ / જૂથનું નામ": "Account / group name",
    "દા.ત. લોન, સભ્ય વ્યવહાર": "e.g. loans, member transactions",
    "નવું ખાતું હવે ઝડપી ફોર્મથી બને છે — કેટેગરી/ખાતાનું નામ, આવક/જાવક, સિંગલ કે વિભાગ; વિભાગ હોય તો જૂથ અને બંને બાજુની વિગતો. જૂનો 5 પગલાંનો ફોર્મ વૈકલ્પિક છે.": "Create an account with a quick form: category/account name, income/expense, single or section; a section includes a group and both sides. The old 5-step form remains optional.",
    "વિભાગ માટે એકાઉન્ટ / જૂથનું નામ લખો.": "Enter an account/group name for the section.",
    "કેટેગરી / ખાતાનું નામ લખો.": "Enter a category/account name.",
    "એકાઉન્ટનું નામ અને કેટેગરીનું નામ બંને લખો.": "Enter both the account name and category name.",
    "વિભાગ અથવા તેની કેટેગરીનું નામ પહેલેથી છે/એકસરખું છે. નામ બદલો.": "The section or one of its category names already exists or is duplicated. Change the name.",
    "આ કેટેગરીનું નામ પહેલેથી છે. બીજું નામ આપો.": "This category name already exists. Enter another name.",
    "એકાઉન્ટ જૂથ અને કેટેગરીનાં નામ અલગ રાખો.": "Keep the account group name and category name different.",
    "એકલું ખાતું": "Single account",
    "એક આવક અથવા ખર્ચ પ્રકાર": "One income or expense category",
    "વિભાગ સાથે": "With a section",
    "વિભાગની વિગતો": "Section details",
    "આ વિભાગને વિતરણની જેમ ગણો": "Treat this section as a distribution",
    "1 · એકાઉન્ટ / જૂથનું નામ": "1 · Account / group name",
    "2 · કેટેગરીનું નામ": "2 · Category name",
    "2 · આ કેટેગરી આવકની છે કે જાવકની?": "2 · Is this an income or expense category?",
    "3 · ખાતાની રચના": "3 · Account structure",
    "પૈસા આવે — ફી, દાન, વસૂલાત": "Money received — fees, donations, collections",
    "પૈસા જાય — ખરીદી, ચુકવણી": "Money spent — purchases, payments",
    "એકાઉન્ટ અને કેટેગરીનાં નામ લખતાં જ રચના અહીં દેખાશે.": "The structure appears here as soon as you enter the account and category names.",
    "આપમેળે રચનાનો નમૂનો": "Automatic structure preview",
    "✅ ખાતું ઉમેરાયું.": "✅ Account added.",
    "બનશે: 1 જૂથ + 1 કેટેગરી": "Creates: 1 group + 1 category",
    "બનશે: 1 વિભાગ + 2 કેટેગરી": "Creates: 1 section + 2 categories",
    "એકાઉન્ટ જૂથ: ": "Account group: ",
    "ખાતું ઉમેરો": "Add Account",
    "1 · કેટેગરી / ખાતાનું નામ": "1 · Category / Account name",
    "જાવક / ખર્ચ": "Expense",
    "વિભાગ અને તેની બે પ્રકારની કેટેગરી": "Section with income & expense categories",
    "આપવાની કેટેગરી · ખર્ચ": "Given category · expense",
    "આપોઆપ: [નામ] આપેલ": "Auto: [name] given",
    "વસૂલાતની કેટેગરી · આવક": "Recovery category · income",
    "આપોઆપ: [નામ] વસૂલાત": "Auto: [name] recovery",
    "(વૈકલ્પિક)": "(optional)",
    "ખાતાં માટે ટૂંકી નોંધ": "Short note for this account",
    "કેટેગરીનું નામ લખતાં જ પૂર્વાવલોકન દેખાશે.": "Preview will appear as you type the category name.",
    "બનશે: 1 આવક/જાવક કેટેગરી": "Creates: 1 income/expense category",
    "🔒 ફક્ત એડમિન ખાતું બનાવી શકે.": "🔒 Only an Admin can create an account.",
    "⚠️ કેટેગરી / ખાતાનું નામ લખો.": "⚠️ Enter a category/account name.",
    "⚠️ વિભાગ માટે એકાઉન્ટ / જૂથનું નામ લખો.": "⚠️ Enter an account/group name for the section.",
    "આપેલ કેટેગરી": "Given category",
    "વસૂલાત કેટેગરી": "Recovery category"
  });
  Object.assign(DICT.hi, {
    "કેટેગરીનું નામ લખો, દિશા અને રચના પસંદ કરો, પછી પૂર્વાવલોકન ચકાસો.": "श्रेणी का नाम लिखें, दिशा और संरचना चुनें, फिर पूर्वावलोकन देखें।",
    "પૂર્વાવલોકન": "पूर्वावलोकन",
    "જૂનો 5-પગલાંનો ફોર્મ (વૈકલ્પિક)": "पुराना 5-चरणीय फ़ॉर्म (वैकल्पिक)",
    "દા.ત. સભ્ય ફી, દાન, પ્રવાસ ખર્ચ": "जैसे सदस्य शुल्क, दान, यात्रा खर्च",
    "સભ્ય વ્યવહાર, લોન, વહીવટ": "सदस्य लेन-देन, ऋण, प्रशासन",
    "માંડળી ફી": "सदस्यता शुल्क",
    "દાન / સહયોગ": "दान / सहयोग",
    "ચા-પાણી": "चाय-पानी",
    "સ્ટેશનરી": "स्टेशनरी",
    "એકાઉન્ટ અને કેટેગરીનું નામ અલગ આપો, દિશા અને રચના પસંદ કરો, પછી પૂર્વાવલોકન ચકાસો.": "खाते और श्रेणी के नाम अलग दर्ज करें, दिशा और संरचना चुनें, फिर पूर्वावलोकन देखें।",
    "એકાઉન્ટનું જૂથ અને કેટેગરી અલગ લખો; દિશા અને રચના પસંદ કરી પૂર્વાવલોકન તપાસો.": "खाता समूह और श्रेणी अलग लिखें, दिशा और संरचना चुनें, फिर पूर्वावलोकन देखें।",
    "કેટેગરીનું નામ લખો, આવક/જાવક અને રચના પસંદ કરો; વિભાગ માટે જૂથની વિગતો ભરો.": "श्रेणी का नाम लिखें, आय/व्यय और संरचना चुनें; विभाग के लिए समूह का विवरण भरें।",
    "એકાઉન્ટ / જૂથનું નામ": "खाता / समूह का नाम",
    "દા.ત. લોન, સભ્ય વ્યવહાર": "जैसे ऋण, सदस्य लेन-देन",
    "નવું ખાતું હવે ઝડપી ફોર્મથી બને છે — કેટેગરી/ખાતાનું નામ, આવક/જાવક, સિંગલ કે વિભાગ; વિભાગ હોય તો જૂથ અને બંને બાજુની વિગતો. જૂનો 5 પગલાંનો ફોર્મ વૈકલ્પિક છે.": "खाता त्वरित फ़ॉर्म से बनाएँ: श्रेणी/खाते का नाम, आय/व्यय, एकल या विभाग; विभाग में समूह और दोनों पक्षों का विवरण दें। पुराना 5-चरण फ़ॉर्म वैकल्पिक है।",
    "વિભાગ માટે એકાઉન્ટ / જૂથનું નામ લખો.": "विभाग के लिए खाता/समूह का नाम लिखें।",
    "કેટેગરી / ખાતાનું નામ લખો.": "श्रेणी/खाते का नाम लिखें।",
    "એકાઉન્ટનું નામ અને કેટેગરીનું નામ બંને લખો.": "खाते और श्रेणी, दोनों के नाम लिखें।",
    "વિભાગ અથવા તેની કેટેગરીનું નામ પહેલેથી છે/એકસરખું છે. નામ બદલો.": "विभाग या उसकी श्रेणी का नाम पहले से है/दोहराया गया है। नाम बदलें।",
    "આ કેટેગરીનું નામ પહેલેથી છે. બીજું નામ આપો.": "इस श्रेणी का नाम पहले से है। दूसरा नाम दें।",
    "એકાઉન્ટ જૂથ અને કેટેગરીનાં નામ અલગ રાખો.": "खाता समूह और श्रेणी के नाम अलग रखें।",
    "એકલું ખાતું": "एकल खाता",
    "એક આવક અથવા ખર્ચ પ્રકાર": "एक आय या व्यय श्रेणी",
    "વિભાગ સાથે": "विभाग के साथ",
    "વિભાગની વિગતો": "विभाग का विवरण",
    "આ વિભાગને વિતરણની જેમ ગણો": "इस विभाग को वितरण की तरह मानें",
    "1 · એકાઉન્ટ / જૂથનું નામ": "1 · खाता / समूह का नाम",
    "2 · કેટેગરીનું નામ": "2 · श्रेणी का नाम",
    "2 · આ કેટેગરી આવકની છે કે જાવકની?": "2 · यह आय की श्रेणी है या व्यय की?",
    "3 · ખાતાની રચના": "3 · खाते की संरचना",
    "પૈસા આવે — ફી, દાન, વસૂલાત": "पैसे आते हैं — शुल्क, दान, वसूली",
    "પૈસા જાય — ખરીદી, ચુકવણી": "पैसे जाते हैं — खरीद, भुगतान",
    "એકાઉન્ટ અને કેટેગરીનાં નામ લખતાં જ રચના અહીં દેખાશે.": "खाते और श्रेणी के नाम लिखते ही संरचना यहाँ दिखेगी।",
    "આપમેળે રચનાનો નમૂનો": "संरचना का स्वचालित पूर्वावलोकन",
    "✅ ખાતું ઉમેરાયું.": "✅ खाता जोड़ा गया।",
    "બનશે: 1 જૂથ + 1 કેટેગરી": "बनेगा: 1 समूह + 1 श्रेणी",
    "બનશે: 1 વિભાગ + 2 કેટેગરી": "बनेगा: 1 विभाग + 2 श्रेणियाँ",
    "એકાઉન્ટ જૂથ: ": "खाता समूह: ",
    "ખાતું ઉમેરો": "खाता जोड़ें",
    "1 · કેટેગરી / ખાતાનું નામ": "1 · श्रेणी / खाते का नाम",
    "જાવક / ખર્ચ": "व्यय / खर्च",
    "વિભાગ અને તેની બે પ્રકારની કેટેગરી": "विभाग और उसकी दोनों प्रकार की श्रेणियाँ",
    "આપવાની કેટેગરી · ખર્ચ": "देने की श्रेणी · व्यय",
    "આપોઆપ: [નામ] આપેલ": "स्वतः: [नाम] दिया",
    "વસૂલાતની કેટેગરી · આવક": "वसूली की श्रेणी · आय",
    "આપોઆપ: [નામ] વસૂલાત": "स्वतः: [नाम] वसूली",
    "(વૈકલ્પિક)": "(वैकल्पिक)",
    "ખાતાં માટે ટૂંકી નોંધ": "खाते के लिए संक्षिप्त नोट",
    "કેટેગરીનું નામ લખતાં જ પૂર્વાવલોકન દેખાશે.": "श्रेणी का नाम लिखते ही पूर्वावलोकन दिखेगा।",
    "બનશે: 1 આવક/જાવક કેટેગરી": "बनेगा: 1 आय/व्यय श्रेणी",
    "🔒 ફક્ત એડમિન ખાતું બનાવી શકે.": "🔒 केवल एडमिन खाता बना सकता है।",
    "⚠️ કેટેગરી / ખાતાનું નામ લખો.": "⚠️ श्रेणी/खाते का नाम लिखें।",
    "⚠️ વિભાગ માટે એકાઉન્ટ / જૂથનું નામ લખો.": "⚠️ विभाग के लिए खाता/समूह का नाम लिखें।",
    "આપેલ કેટેગરી": "दी गई श्रेणी",
    "વસૂલાત કેટેગરી": "वसूली श्रेणी"
  });
  /* Settings section subtitles (SUBS) */
  Object.assign(DICT.en, {
    "નામ, મોબાઇલ અને બાકી વિગત એક જ જગ્યાએ": "Names, mobile numbers and balances in one place",
    "આવક-ખર્ચના પ્રકાર, વિભાગ અને ખાતાં": "Income/expense categories, sections and accounts",
    "તમારું નામ, મોબાઇલ અને પાસવર્ડ": "Your name, mobile number and password",
    "કોણ લોગિન કરી શકે અને શું કરી શકે": "Who can sign in and what they can do",
    "રિપોર્ટ અને પ્રિન્ટમાં કઈ કોલમ દેખાય": "Which columns appear in reports and printouts",
    "કાગળ, લેટરહેડ, સહી અને પાના નંબર": "Paper, letterhead, signature and page numbers",
    "એપનું નવું વર્ઝન અને ડાયગ્નોસ્ટિક": "App updates and diagnostics"
  });
  Object.assign(DICT.hi, {
    "નામ, મોબાઇલ અને બાકી વિગત એક જ જગ્યાએ": "नाम, मोबाइल और बकाया विवरण एक ही जगह पर",
    "આવક-ખર્ચના પ્રકાર, વિભાગ અને ખાતાં": "आय-व्यय के प्रकार, विभाग और खाते",
    "તમારું નામ, મોબાઇલ અને પાસવર્ડ": "आपका नाम, मोबाइल और पासवर्ड",
    "કોણ લોગિન કરી શકે અને શું કરી શકે": "कौन लॉगिन कर सकता है और क्या कर सकता है",
    "રિપોર્ટ અને પ્રિન્ટમાં કઈ કોલમ દેખાય": "रिपोर्ट और प्रिंट में कौन से कॉलम दिखें",
    "કાગળ, લેટરહેડ, સહી અને પાના નંબર": "कागज़, लेटरहेड, हस्ताक्षर और पृष्ठ संख्या",
    "એપનું નવું વર્ઝન અને ડાયગ્નોસ્ટિક": "ऐप का नया वर्ज़न और डायग्नोस्टिक"
  });
  /* Cashbook quick form: Option 2 group selector + auto-fill */
  Object.assign(DICT.en, {
    "＋ નવો વિભાગ બનાવો": "+ Create new section",
    "આપોઆપ": "Auto",
    "હાલનાં વિભાગો / જૂથો": "Existing sections / groups",
    "નવા વિભાગનું નામ": "New section name",
    "(આપોઆપ ભરાય છે — બદલી શકો)": "(auto-filled — edit anytime)",
    "હાલના જૂથ હેઠળ ૨ કેટેગરી (ખર્ચ + આવક) જોડાશે — જૂનો વિભાગ બદલાશે નહીં.": "Adds 2 categories (expense + income) under this existing group — the original section stays unchanged.",
    "હાલનું જૂથ": "Existing group",
    "ઉમેરાશે: 2 કેટેગરી (હાલના જૂથમાં)": "Adds: 2 categories (under existing group)",
    "⚠️ આ કેટેગરીનું નામ પહેલેથી છે/એકસરખું છે. નામ બદલો.": "⚠️ One of these category names already exists or is duplicated. Change the name.",
    "વિભાગનો પ્રકાર": "Section type"
  });
  Object.assign(DICT.hi, {
    "＋ નવો વિભાગ બનાવો": "+ नया विभाग बनाएँ",
    "આપોઆપ": "स्वतः",
    "હાલનાં વિભાગો / જૂથો": "मौजूदा विभाग / समूह",
    "નવા વિભાગનું નામ": "नए विभाग का नाम",
    "(આપોઆપ ભરાય છે — બદલી શકો)": "(स्वतः भरा गया — कभी भी बदलें)",
    "હાલના જૂથ હેઠળ ૨ કેટેગરી (ખર્ચ + આવક) જોડાશે — જૂનો વિભાગ બદલાશે નહીં.": "इस मौजूदा समूह के अंतर्गत 2 श्रेणियाँ (व्यय + आय) जुड़ेंगी — पुराना विभाग नहीं बदलेगा।",
    "હાલનું જૂથ": "मौजूदा समूह",
    "ઉમેરાશે: 2 કેટેગરી (હાલના જૂથમાં)": "जुड़ेगा: 2 श्रेणियाँ (मौजूदा समूह में)",
    "⚠️ આ કેટેગરીનું નામ પહેલેથી છે/એકસરખું છે. નામ બદલો.": "⚠️ इनमें से कोई श्रेणी नाम पहले से है/दोहराया गया है। नाम बदलें।",
    "વિભાગનો પ્રકાર": "विभाग का प्रकार"
  });
  /* Loan settings: manual-only file charge status note */
  Object.assign(DICT.en, {
    "ફાઇલ ચાર્જ એન્ટ્રી": "File charge entry",
    "મેન્યુઅલ (ઓટો એન્ટ્રી બંધ)": "Manual (auto-entry off)",
    "— ફાઇલ ચાર્જની આવક તમારી ફાઇલ ચાર્જ આવક કેટેગરીમાં અલગથી નોંધો.": "— Record file charge income separately under your File Charge income category."
  });
  Object.assign(DICT.hi, {
    "ફાઇલ ચાર્જ એન્ટ્રી": "फ़ाइल चार्ज एंट्री",
    "મેન્યુઅલ (ઓટો એન્ટ્રી બંધ)": "मैन्युअल (ऑटो एंट्री बंद)",
    "— ફાઇલ ચાર્જની આવક તમારી ફાઇલ ચાર્જ આવક કેટેગરીમાં અલગથી નોંધો.": "— फ़ाइल चार्ज की आय अपनी फ़ाइल चार्ज आय श्रेणी में अलग से दर्ज करें।"
  });
  /* Party registration, add/edit party & profile: birth date */
  Object.assign(DICT.en, {
    "જન્મ તારીખ": "Birth date",
    "જન્મ તારીખ:": "Birth date:",
    "જન્મ:": "DOB:",
    "જન્મ તારીખ *": "Birth date *",
    "જન્મ તારીખ (વૈકલ્પિક)": "Birth date (optional)",
    "સાચી જન્મ તારીખ પસંદ કરો (1900 પહેલાંની કે ભવિષ્યની તારીખ ન ચાલે).": "Select a valid birth date (cannot be before 1900 or in the future).",
    "⚠️ સાચી જન્મ તારીખ પસંદ કરો (1900 પહેલાંની કે ભવિષ્યની તારીખ ન ચાલે).": "⚠️ Select a valid birth date (cannot be before 1900 or in the future).",
    "પાર્ટી સુધારો (નામ, પિતા, જન્મ તારીખ, મોબાઇલ, ઈમેલ, સરનામું, વ્યવસાય)": "Edit party (name, father, birth date, mobile, email, address, occupation)"
  });
  Object.assign(DICT.hi, {
    "જન્મ તારીખ": "जन्म तिथि",
    "જન્મ તારીખ:": "जन्म तिथि:",
    "જન્મ:": "जन्म:",
    "જન્મ તારીખ *": "जन्म तिथि *",
    "જન્મ તારીખ (વૈકલ્પિક)": "जन्म तिथि (वैकल्पिक)",
    "સાચી જન્મ તારીખ પસંદ કરો (1900 પહેલાંની કે ભવિષ્યની તારીખ ન ચાલે).": "सही जन्म तिथि चुनें (1900 से पहले या भविष्य की तिथि मान्य नहीं है)।",
    "⚠️ સાચી જન્મ તારીખ પસંદ કરો (1900 પહેલાંની કે ભવિષ્યની તારીખ ન ચાલે).": "⚠️ सही जन्म तिथि चुनें (1900 से पहले या भविष्य की तिथि मान्य नहीं है)।",
    "પાર્ટી સુધારો (નામ, પિતા, જન્મ તારીખ, મોબાઇલ, ઈમેલ, સરનામું, વ્યવસાય)": "पार्टी संपादित करें (नाम, पिता, जन्म तिथि, मोबाइल, ईमेल, पता, व्यवसाय)"
  });
  /* Monthly member fee redesigned card & Ledger placement (Option A) */
  Object.assign(DICT.en, {
    "માસિક સભ્ય ફી": "Monthly Member Fee",
    "હિસાબમાં જુઓ": "View in Ledger",
    "અન્ય વર્ષ બાકી:": "Other due years:",
    "આ વર્ષ": "This year",
    "ચાલુ નાણાકીય વર્ષ": "This financial year",
    "પાછલું નાણાકીય વર્ષ": "Previous financial year",
    "આગળનું નાણાકીય વર્ષ": "Next financial year",
    "નાણાકીય વર્ષ": "Financial year",
    "પાછલું વર્ષ": "Previous year",
    "આગળનું વર્ષ": "Next year",
    "વિગત ખોલો": "Expand details",
    "વિગત સંકોચો": "Collapse details",
    "વિગત બંધ કરો": "Close details",
    "વિગત જોવા મહિના પર ક્લિક કરો": "Tap a month for details",
    "મહિના એડવાન્સ જમા": "months paid in advance",
    "આ વર્ષ માટે કોઈ બાકી મહિનો નથી": "No due months for this year",
    "આ મહિનાની કોઈ ચુકવણી નોંધાયેલી નથી.": "No payment recorded for this month.",
    "માસિક ફી કાર્ડ:": "Monthly fee card:",
    "— સભ્ય પસંદ કરો —": "— Select party —",
    "દર:": "Rate:",
    "/મહિનો": "/month",
    "શરૂઆત:": "Start:",
    "મહિના": "months",
    "સંકોચો": "Collapse",
    "કાર્ડ": "Card",
    "કુલ બાકી:": "Total due:",
    "અધૂરું": "Partial"
  });
  Object.assign(DICT.hi, {
    "માસિક સભ્ય ફી": "मासिक सदस्य फीस",
    "હિસાબમાં જુઓ": "हिसाब में देखें",
    "અન્ય વર્ષ બાકી:": "अन्य बकाया वर्ष:",
    "આ વર્ષ": "इस वर्ष",
    "ચાલુ નાણાકીય વર્ષ": "वर्तमान वित्त वर्ष",
    "પાછલું નાણાકીય વર્ષ": "पिछला वित्त वर्ष",
    "આગળનું નાણાકીય વર્ષ": "अगला वित्त वर्ष",
    "નાણાકીય વર્ષ": "वित्त वर्ष",
    "પાછલું વર્ષ": "पिछला वर्ष",
    "આગળનું વર્ષ": "अगला वर्ष",
    "વિગત ખોલો": "विवरण खोलें",
    "વિગત સંકોચો": "विवरण समेटें",
    "વિગત બંધ કરો": "विवरण बंद करें",
    "વિગત જોવા મહિના પર ક્લિક કરો": "विवरण देखने के लिए महीने पर टैप करें",
    "મહિના એડવાન્સ જમા": "महीने एडवांस जमा",
    "આ વર્ષ માટે કોઈ બાકી મહિનો નથી": "इस वर्ष कोई बकाया महीना नहीं है",
    "આ મહિનાની કોઈ ચુકવણી નોંધાયેલી નથી.": "इस महीने का कोई भुगतान दर्ज नहीं है।",
    "માસિક ફી કાર્ડ:": "मासिक फीस कार्ड:",
    "— સભ્ય પસંદ કરો —": "— सदस्य चुनें —",
    "દર:": "दर:",
    "/મહિનો": "/माह",
    "શરૂઆત:": "शुरुआत:",
    "મહિના": "महीने",
    "સંકોચો": "समेटें",
    "કાર્ડ": "कार्ड",
    "કુલ બાકી:": "कुल बकाया:",
    "અધૂરું": "आंशिक"
  });
  Object.assign(DICT.en, {
    'ઉપલબ્ધ જામીનદારોની યાદી જુઓ': 'View available guarantors',
    'ઉપલબ્ધ જામીનદારો': 'Available Guarantors',
    'ઉપલબ્ધ જામીનદારોની યાદી': 'Available guarantor list',
    'લોન ફોર્મમાં વાપરી શકાય તેવા જામીનદારો શોધો અને યાદીમાંથી પસંદ કરો.': 'Find guarantors eligible for a loan form and choose from the list.',
    'યાદીમાંથી ઉપલબ્ધ જામીનદાર પસંદ કરો; વિગતો ફોર્મમાં ઉમેરાશે.': 'Choose an available guarantor from the list to add their details to the form.',
    'ફોર્મમાં ઉમેરો': 'Add to form',
    'જામીનદાર યાદી અત્યારે ઉપલબ્ધ નથી — એડમિન એક વાર Sync કરે પછી દેખાશે.': 'The guarantor list is not available yet — it will appear after the Admin syncs once.',
    '⚠️ આ જામીનદાર હાલ પસંદ કરી શકાતો નથી': '⚠️ This guarantor cannot be selected right now.',
    'ફોર્મમાં ઉમેર્યા': 'Added to the form',
    /* v1.2.182: the Party help line under the login card — names the control the card
       actually carries (“પાસવર્ડ ભૂલાયો?”) and says the code goes to the e-mail. */
    'પાસવર્ડ ભૂલાયો? ઉપર તમારો નોંધાયેલ મોબાઇલ નંબર લખી “પાસવર્ડ ભૂલાયો?” દબાવો — તમારા Party રેકોર્ડમાં નોંધાયેલા ઈમેલ પર કોડ જશે, અને એ કોડ ચકાસ્યા પછી નવો Party પાસવર્ડ બનાવી શકશો.': 'Forgot your password? Type your registered mobile number above and tap “Password forgotten?” — we send a code to the e-mail saved on your Party record, and that code sets a new Party password.',
    'પાસવર્ડ ભૂલાયો હોય તો ઉપર મોબાઇલ નંબર નાખી “પાસવર્ડ ભૂલાયો?” દબાવો; રોજના login માટે મોબાઇલ અને પાસવર્ડ વાપરો.': 'Forgot your password? Type your mobile number above and tap “Password forgotten?”; for everyday login use your mobile and password.',
    'તમારી વિગતો Admin ledgerમાં સેવ થઈ ગઈ છે, પણ પાસવર્ડ સેટ ન થયો. Party Loginમાં “પાસવર્ડ ભૂલાયો?” થી ફરી પ્રયાસ કરો.': 'Your details are saved in the Admin ledger, but the password was not set. Try again from Party Login via “Password forgotten?”.'
  });
  Object.assign(DICT.hi, {
    'ઉપલબ્ધ જામીનદારોની યાદી જુઓ': 'उपलब्ध जमानतदारों की सूची देखें',
    'ઉપલબ્ધ જામીનદારો': 'उपलब्ध जमानतदार',
    'ઉપલબ્ધ જામીનદારોની યાદી': 'उपलब्ध जमानतदारों की सूची',
    'લોન ફોર્મમાં વાપરી શકાય તેવા જામીનદારો શોધો અને યાદીમાંથી પસંદ કરો.': 'लोन फ़ॉर्म के योग्य जमानतदार खोजें और सूची से चुनें।',
    'યાદીમાંથી ઉપલબ્ધ જામીનદાર પસંદ કરો; વિગતો ફોર્મમાં ઉમેરાશે.': 'सूची से उपलब्ध जमानतदार चुनें; उनकी जानकारी फ़ॉर्म में जुड़ जाएगी।',
    'ફોર્મમાં ઉમેરો': 'फ़ॉर्म में जोड़ें',
    'જામીનદાર યાદી અત્યારે ઉપલબ્ધ નથી — એડમિન એક વાર Sync કરે પછી દેખાશે.': 'जमानतदारों की सूची अभी उपलब्ध नहीं है — Admin के एक बार Sync करने के बाद दिखेगी।',
    '⚠️ આ જામીનદાર હાલ પસંદ કરી શકાતો નથી': '⚠️ इस जमानतदार को अभी नहीं चुना जा सकता।',
    'ફોર્મમાં ઉમેર્યા': 'फ़ॉर्म में जोड़ा गया',
    'પાસવર્ડ ભૂલાયો? ઉપર તમારો નોંધાયેલ મોબાઇલ નંબર લખી “પાસવર્ડ ભૂલાયો?” દબાવો — તમારા Party રેકોર્ડમાં નોંધાયેલા ઈમેલ પર કોડ જશે, અને એ કોડ ચકાસ્યા પછી નવો Party પાસવર્ડ બનાવી શકશો.': 'पासवर्ड भूल गए? ऊपर अपना पंजीकृत मोबाइल नंबर लिखकर “पासवर्ड भूल गए?” दबाएँ — आपके Party रिकॉर्ड में दर्ज ईमेल पर कोड जाएगा, और वह कोड जाँचने के बाद नया Party पासवर्ड बना सकते हैं।',
    'પાસવર્ડ ભૂલાયો હોય તો ઉપર મોબાઇલ નંબર નાખી “પાસવર્ડ ભૂલાયો?” દબાવો; રોજના login માટે મોબાઇલ અને પાસવર્ડ વાપરો.': 'पासवर्ड भूल गए हों तो ऊपर मोबाइल नंबर डालकर “पासवर्ड भूल गए?” दबाएँ; रोज़ के लॉगिन के लिए मोबाइल और पासवर्ड इस्तेमाल करें।',
    'તમારી વિગતો Admin ledgerમાં સેવ થઈ ગઈ છે, પણ પાસવર્ડ સેટ ન થયો. Party Loginમાં “પાસવર્ડ ભૂલાયો?” થી ફરી પ્રયાસ કરો.': 'आपकी जानकारी Admin लेजर में सहेज ली गई है, पर पासवर्ड सेट नहीं हुआ। Party Login में “पासवर्ड भूल गए?” से फिर कोशिश करें।',
    'લેજરમાં નાખવાની બાકી': 'लेजर में डालना बाकी',
    'મંજૂરીથી જામીન આપમેળે બદલાતા નથી — લેજર ફોર્મમાં ચકાસી લાગુ કરો': 'अनुमोदन से गारंटर स्वतः नहीं बदलते — लेजर फॉर्म में जाँचकर लागू करें',
    'જામીનદાર લાગુ કરવાનું સાધન તૈયાર નથી — પેજ ફરી ખોલો.': 'गारंटर लागू करने का साधन तैयार नहीं है — पेज फिर खोलें।',
    'લોન લેજરમાં નાખી શકાઈ નથી.': 'लोन लेजर में नहीं डाला जा सका।',
    'આ સ્લેબ માટે જરૂરી જામીનદારની સંખ્યા પૂરી ભરો.': 'इस स्लैब के लिए आवश्यक गारंटरों की संख्या पूरी भरें।',
    'લોનની શરતો વાંચીને સ્વીકારો પછી મોકલો.': 'लोन की शर्तें पढ़कर स्वीकार करें, फिर भेजें।',
    'તમારી ચાલુ લોન બાકી છે — પહેલાં તે પૂરી કરો, પછી નવી અરજી થશે.': 'आपका चालू लोन बाकी है — पहले उसे पूरा करें, फिर नई अर्जी होगी।',
    'જામીનદાર યાદી બદલાઈ ગઈ છે — તાજી લોન વિગત જોઈ ફરી ચેક કરો.': 'गारंटर सूची बदल गई है — ताज़ा लोन विवरण देखकर फिर जाँचें।',
    'નવો જામીનદાર સભ્ય યાદીમાં મળતો નથી — નામ બરાબર લખો.': 'नया गारंटर सदस्य सूची में नहीं मिला — नाम सही लिखें।',
    'એન્ટ્રી હજુ ક્લાઉડ પર પહોંચી નથી — થોડી વાર પછી “લેજરમાં નાખો” ફરી દબાવો.': 'एंट्री अभी क्लाउड पर नहीं पहुँची है — कुछ देर बाद “लेजर में डालें” फिर दबाएँ।'
  });
  Object.assign(DICT.en, {
    'ખાતાં હવે મેન્યુઅલ બનાવો અથવા હાલનું વિભાગ પસંદ કરો. લોન માટે વિભાગનો પ્રકાર “લોન વિભાગ” પસંદ કરો; જૂના ID, એન્ટ્રી, લોન, રિપોર્ટ, બેકઅપ અને ક્લાઉડ સિંક જળવાશે. જૂનો 5 પગલાંનો ફોર્મ વૈકલ્પિક છે.': 'Create accounts manually or select an existing section. For loans, choose “Loan section”; existing IDs, entries, loans, reports, backups and cloud sync are preserved. The old five-step form is optional.',
    'લોન વિભાગ': 'Loan section', 'પસંદ કરેલ લોન': 'Selected loan', 'દંડની કેટેગરી · આવક': 'Penalty category · Income', 'દંડની કેટેગરી': 'Penalty category', 'આપોઆપ: [નામ] દંડ': 'Default: [name] penalty', 'આપોઆપ: નામ દંડ': 'Default: name penalty', 'દંડ': 'Penalty',
    'હાલની કેટેગરીનું નામ લખશો તો એ જ ID વપરાશે. લોન માટે આ વિભાગ પસંદ થશે.': 'Enter an existing category name to reuse its ID. This section will be selected for loans.',
    'આ હાલના વિભાગને લોન લેજર તરીકે પસંદ કરો': 'Select this existing section as the loan ledger',
    'હાલની આપેલ/વસૂલાત કેટેગરી અને જૂના ID જળવાશે. નવો વિભાગ બનશે નહીં.': 'Existing given/recovery categories and IDs will be preserved. No new section will be created.',
    'લોન વિભાગ તરીકે પસંદ કરો': 'Select as loan section', 'હાલનો વિભાગ પસંદ થશે — કોઈ નવો ID બનશે નહીં': 'The existing section will be selected — no new ID will be created',
    'લોન વિભાગ + આપેલ / વસૂલાત / દંડ કેટેગરી': 'Loan section + given / recovery / penalty categories', '📦 લોન વિભાગ + આપેલ / વસૂલાત / દંડ કેટેગરી; હાલનાં નામનો ID જળવાશે.': '📦 Loan section + given / recovery / penalty categories; existing names keep their IDs.',
    '✅ હાલનો વિભાગ લોન લેજર તરીકે પસંદ થયો.': '✅ The existing section was selected as the loan ledger.',
    '⚠️ પહેલાં સેટિંગ → Ledger Accounts માં લોન વિભાગ બનાવો અથવા પસંદ કરો અને આપેલ/વસૂલાતની કેટેગરી જોડો.': '⚠️ First create or select a loan section in Settings → Ledger Accounts and link its given/recovery categories.',
    '⚠️ પહેલાં હાલના વિભાગમાં આપેલ (જાવક) અને વસૂલાત (આવક) કેટેગરી જોડો.': '⚠️ First link given (expense) and recovery (income) categories to the existing section.',
    '⚠️ ઉપયોગમાં રહેલા વિતરણ વિભાગને લોનમાં બદલી શકાતો નથી.': '⚠️ A distribution section with data cannot be changed into a loan section.',
    '⚠️ લોન કેટેગરીનાં નામ અલગ રાખો; જોડાયેલ કેટેગરી માટે હાલનો વિભાગ પસંદ કરો.': '⚠️ Use distinct loan category names; select the existing section for a linked category.',
    '⚠️ લોન માટે આપેલ (જાવક) અને વસૂલાત (આવક) કેટેગરી જરૂરી છે.': '⚠️ Given (expense) and recovery (income) categories are required for a loan section.',
    '⚠️ જૂના લોન રેકોર્ડ માટે કેટેગરીના ID બદલાય નહીં. બીજા વિભાગને લોન તરીકે પસંદ કરો.': '⚠️ Category IDs for old loan records cannot change. Select another section for loans instead.',
    '⚠️ આ વિભાગમાં જૂના લોન રેકોર્ડ છે — લોન પ્રકાર જળવાશે.': '⚠️ This section has old loan records — its loan type will be kept.',
    '⚠️ આ વિભાગમાં જૂના લોન રેકોર્ડ છે — ડિલીટ નહીં થાય. નામ બદલી શકો છો.': '⚠️ This section has old loan records and cannot be deleted. You can rename it.',
    '⚠️ આ વિભાગમાં જૂના લોન રેકોર્ડ છે — લોન પ્રકાર અને કેટેગરીના ID જળવાશે.': '⚠️ This section has old loan records — its loan type and category IDs will be kept.',
    '⚠️ આપવાની, વસૂલાત અને દંડની કેટેગરી અલગ રાખો': '⚠️ Keep the given, recovery and penalty categories separate', '⚠️ કેટેગરીનો આવક/જાવક પ્રકાર તપાસો': '⚠️ Check whether the category is income or expense',
    '⚠️ સામાન્ય / વિતરણ / લોન પ્રકાર ડિલીટ ન થાય': '⚠️ General, distribution and loan types cannot be deleted', '✅ લોન વિભાગ': '✅ Loan section',
    '⚠️ આ કેટેગરી લોન વિભાગ સાથે જોડાયેલ છે — પહેલાં વિભાગમાંથી અલગ કરો.': '⚠️ This category is linked to a loan section — detach it from that section first.',
    '⚠️ લોન સાથે જોડાયેલ કેટેગરીનો આવક/જાવક પ્રકાર બદલાય નહીં.': '⚠️ The income/expense type of a category linked to a loan section cannot change.',
    '⚠️ જોડાયેલ કેટેગરી માટે હાલનો વિભાગ લોન તરીકે પસંદ કરો.': '⚠️ Select the existing section as the loan section for a linked category.'
  });
  Object.assign(DICT.hi, {
    'ખાતાં હવે મેન્યુઅલ બનાવો અથવા હાલનું વિભાગ પસંદ કરો. લોન માટે વિભાગનો પ્રકાર “લોન વિભાગ” પસંદ કરો; જૂના ID, એન્ટ્રી, લોન, રિપોર્ટ, બેકઅપ અને ક્લાઉડ સિંક જળવાશે. જૂનો 5 પગલાંનો ફોર્મ વૈકલ્પિક છે.': 'खाते मैन्युअल बनाएँ या मौजूदा विभाग चुनें। लोन के लिए “लोन विभाग” चुनें; पुराने ID, एंट्री, लोन, रिपोर्ट, बैकअप और क्लाउड सिंक सुरक्षित रहेंगे। पुराना पाँच चरणों वाला फ़ॉर्म वैकल्पिक है।',
    'લોન વિભાગ': 'लोन विभाग', 'પસંદ કરેલ લોન': 'चुना हुआ लोन', 'દંડની કેટેગરી · આવક': 'दंड श्रेणी · आय', 'દંડની કેટેગરી': 'दंड श्रेणी', 'આપોઆપ: [નામ] દંડ': 'डिफ़ॉल्ट: [नाम] दंड', 'આપોઆપ: નામ દંડ': 'डिफ़ॉल्ट: नाम दंड', 'દંડ': 'दंड',
    'હાલની કેટેગરીનું નામ લખશો તો એ જ ID વપરાશે. લોન માટે આ વિભાગ પસંદ થશે.': 'मौजूदा श्रेणी का नाम लिखने पर वही ID इस्तेमाल होगा। लोन के लिए यह विभाग चुना जाएगा।',
    'આ હાલના વિભાગને લોન લેજર તરીકે પસંદ કરો': 'इस मौजूदा विभाग को लोन लेजर के रूप में चुनें',
    'હાલની આપેલ/વસૂલાત કેટેગરી અને જૂના ID જળવાશે. નવો વિભાગ બનશે નહીં.': 'मौजूदा दिए गए/वसूली श्रेणियाँ और पुराने ID सुरक्षित रहेंगे। नया विभाग नहीं बनेगा।',
    'લોન વિભાગ તરીકે પસંદ કરો': 'लोन विभाग के रूप में चुनें', 'હાલનો વિભાગ પસંદ થશે — કોઈ નવો ID બનશે નહીં': 'मौजूदा विभाग चुना जाएगा — कोई नया ID नहीं बनेगा',
    'લોન વિભાગ + આપેલ / વસૂલાત / દંડ કેટેગરી': 'लोन विभाग + दिए गए / वसूली / दंड श्रेणियाँ', '📦 લોન વિભાગ + આપેલ / વસૂલાત / દંડ કેટેગરી; હાલનાં નામનો ID જળવાશે.': '📦 लोन विभाग + दिए गए / वसूली / दंड श्रेणियाँ; मौजूदा नामों के ID सुरक्षित रहेंगे।',
    '✅ હાલનો વિભાગ લોન લેજર તરીકે પસંદ થયો.': '✅ मौजूदा विभाग लोन लेजर के रूप में चुना गया।',
    '⚠️ પહેલાં સેટિંગ → Ledger Accounts માં લોન વિભાગ બનાવો અથવા પસંદ કરો અને આપેલ/વસૂલાતની કેટેગરી જોડો.': '⚠️ पहले सेटिंग → Ledger Accounts में लोन विभाग बनाएँ या चुनें और दिए गए/वसूली श्रेणियाँ जोड़ें।',
    '⚠️ પહેલાં હાલના વિભાગમાં આપેલ (જાવક) અને વસૂલાત (આવક) કેટેગરી જોડો.': '⚠️ पहले मौजूदा विभाग में दिए गए (खर्च) और वसूली (आय) श्रेणियाँ जोड़ें।',
    '⚠️ ઉપયોગમાં રહેલા વિતરણ વિભાગને લોનમાં બદલી શકાતો નથી.': '⚠️ डेटा वाले वितरण विभाग को लोन विभाग में नहीं बदला जा सकता।',
    '⚠️ લોન કેટેગરીનાં નામ અલગ રાખો; જોડાયેલ કેટેગરી માટે હાલનો વિભાગ પસંદ કરો.': '⚠️ लोन श्रेणियों के नाम अलग रखें; जुड़ी श्रेणी के लिए मौजूदा विभाग चुनें।',
    '⚠️ લોન માટે આપેલ (જાવક) અને વસૂલાત (આવક) કેટેગરી જરૂરી છે.': '⚠️ लोन विभाग के लिए दिए गए (खर्च) और वसूली (आय) श्रेणियाँ आवश्यक हैं।',
    '⚠️ જૂના લોન રેકોર્ડ માટે કેટેગરીના ID બદલાય નહીં. બીજા વિભાગને લોન તરીકે પસંદ કરો.': '⚠️ पुराने लोन रिकॉर्ड की श्रेणी IDs नहीं बदली जाएँगी। लोन के लिए दूसरा विभाग चुनें।',
    '⚠️ આ વિભાગમાં જૂના લોન રેકોર્ડ છે — લોન પ્રકાર જળવાશે.': '⚠️ इस विभाग में पुराने लोन रिकॉर्ड हैं — इसका लोन प्रकार सुरक्षित रहेगा।',
    '⚠️ આ વિભાગમાં જૂના લોન રેકોર્ડ છે — ડિલીટ નહીં થાય. નામ બદલી શકો છો.': '⚠️ इस विभाग में पुराने लोन रिकॉर्ड हैं — इसे हटाया नहीं जा सकता। नाम बदल सकते हैं।',
    '⚠️ આ વિભાગમાં જૂના લોન રેકોર્ડ છે — લોન પ્રકાર અને કેટેગરીના ID જળવાશે.': '⚠️ इस विभाग में पुराने लोन रिकॉर्ड हैं — इसका लोन प्रकार और श्रेणी IDs सुरक्षित रहेंगे।',
    '⚠️ આપવાની, વસૂલાત અને દંડની કેટેગરી અલગ રાખો': '⚠️ दिए गए, वसूली और दंड श्रेणियाँ अलग रखें', '⚠️ કેટેગરીનો આવક/જાવક પ્રકાર તપાસો': '⚠️ श्रेणी की आय/खर्च प्रकार जाँचें',
    '⚠️ સામાન્ય / વિતરણ / લોન પ્રકાર ડિલીટ ન થાય': '⚠️ सामान्य, वितरण और लोन प्रकार हटाए नहीं जा सकते', '✅ લોન વિભાગ': '✅ लोन विभाग',
    '⚠️ આ કેટેગરી લોન વિભાગ સાથે જોડાયેલ છે — પહેલાં વિભાગમાંથી અલગ કરો.': '⚠️ यह श्रेणी लोन विभाग से जुड़ी है — पहले उसे उस विभाग से अलग करें।',
    '⚠️ લોન સાથે જોડાયેલ કેટેગરીનો આવક/જાવક પ્રકાર બદલાય નહીં.': '⚠️ लोन विभाग से जुड़ी श्रेणी का आय/खर्च प्रकार नहीं बदला जा सकता।',
    '⚠️ જોડાયેલ કેટેગરી માટે હાલનો વિભાગ લોન તરીકે પસંદ કરો.': '⚠️ जुड़ी श्रेणी के लिए मौजूदा विभाग को लोन विभाग के रूप में चुनें।'
  });
  function bootI18n() {
    applyLang();
    watchLanguageChanges();
    /* લોગિન સ્ક્રીન સેવ કરેલી ભાષામાં જ ખૂલે (પહેલા સેશનની ગુજરાતી નકલ ન રહે) */
    try { if (typeof window.aymRefreshLoginCopy === 'function') window.aymRefreshLoginCopy(); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootI18n);
  else setTimeout(bootI18n, 60);

  /* ભાષા બદલાય ત્યારે બાજુની યાદી/પેનલ પણ ફરી રંગાય */
  window.aymRetranslate = applyLang;
})();
