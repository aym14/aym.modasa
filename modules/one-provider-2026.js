
/* ============================================================
   Cloud Sync — "એક સમયે એક જ પ્રોવાઇડર" + My Server/GitHub પેનલ સુધારો
 કોઈ પણ મૂળ કોડ બદલ્યા વિના, અંતે ઉમેરાયેલો patch.
   ============================================================ */
(function () {
  'use strict';

  var BLOCKS = {
    supabase: 'supabaseConfigBlock',
    jsonbin: 'jsonbinConfigBlock',
    server: 'serverConfigBlock',
    github: 'githubConfigBlock'
  };
  var KEYS = {
    supabase: ['supabaseUrl', 'supabaseAnonKey', 'supabaseOrganizationId', 'supabaseAdminEmail', 'supabaseTable', 'supabaseSyncKey'],
    jsonbin: ['apiKey', 'binId'],
    server: ['serverUrl', 'serverSyncKey', 'serverToken'],
    github: ['ghToken', 'ghOwner', 'ghRepo', 'ghBranch', 'ghPath']
  };
  var LABEL = { supabase: 'Supabase', jsonbin: 'JSONBin.io', server: 'My Server', github: 'GitHub' };
  var DEFAULTS = { ghBranch: 'main', ghPath: 'ledger-data.json', supabaseTable: 'aym_cloud_ledger_snapshots', supabaseSyncKey: 'main' };
  var ALL = [].concat(KEYS.supabase, KEYS.jsonbin, KEYS.server, KEYS.github);

  function cfg() { try { return (typeof cloudCfg !== 'undefined' && cloudCfg) ? cloudCfg : null; } catch (e) { return null; } }
  function toast(msg) { try { if (typeof showToast === 'function') showToast(msg); } catch (e) {} }

  /* કઈ પંક્તિ કયા પ્રોવાઇડરની છે — ખાનાના id પરથી ઓળખ */
  var ROW_OWNER = {
    supabaseUrl: 'supabase', supabaseAnonKey: 'supabase', supabaseOrganizationId: 'supabase', supabaseAdminEmail: 'supabase', supabaseAdminOtp: 'supabase', supabaseSyncKey: 'supabase', githubBackupEnabled: 'supabase',
    cloudApiKey: 'jsonbin', cloudBinId: 'jsonbin',
    serverUrl: 'server', serverSyncKey: 'server', serverToken: 'server',
    ghToken: 'github', ghOwner: 'github', ghRepo: 'github', ghBranch: 'github', ghPath: 'github'
  };
  function ownerOf(row) {
    if (row && row.dataset && row.dataset.cloudOwner) return row.dataset.cloudOwner;
    var ins = row.querySelectorAll('input,select,textarea');
    for (var i = 0; i < ins.length; i++) { if (ROW_OWNER[ins[i].id]) return ROW_OWNER[ins[i].id]; }
    return '';
  }
  function cloudHost() {
    var pan = document.getElementById('settingsCloud');
    if (!pan) return null;
    return pan.querySelector('.cloud-config') || pan.querySelector('.settings-panel-scroll') || pan;
  }

  /* ---- મૂળ બગ: બધા પ્રોવાઇડરની પંક્તિઓ એક જ ગ્રિડમાં ભેગી થઈ ગઈ છે
          (અને એ ગ્રિડ JSONBin બ્લોકની અંદર છે) — એટલે ટૅબ બદલો તો
 આખું ક્ષેત્ર ખાલી થઈ જાય. પંક્તિઓને એક જગ્યાએ ગોઠવીએ. ---- */
  function normalizeGrid() {
    var host = cloudHost();
    if (!host) return null;
    var pan = document.getElementById('settingsCloud');
    var grid = host.querySelector('.ws-grid');
    /* જૂની ગ્રિડ JSONBin બ્લોકની અંદર હોય તો બહાર કાઢીએ */
    if (!grid) {
      grid = document.createElement('div');
      grid.className = 'ws-grid';
    }
    if (grid.parentNode !== host) host.insertBefore(grid, host.firstChild);
    if (host.firstChild !== grid) host.insertBefore(grid, host.firstChild);
    /* ચારેય પ્રોવાઇડરની પંક્તિઓ ગ્રિડમાં લઈ આવીએ, નિશ્ચિત ક્રમમાં */
    var firstOwnerless = null;
    var kids = [].slice.call(grid.children);
    for (var j = 0; j < kids.length; j++) { if (!ownerOf(kids[j])) { firstOwnerless = kids[j]; break; } }
    var ordered = [];
    ['supabase', 'jsonbin', 'server', 'github'].forEach(function (p) {
      var ids = Object.keys(ROW_OWNER).filter(function (k) { return ROW_OWNER[k] === p; });
      ids.forEach(function (id) {
        var inp = document.getElementById(id);
        if (!inp) return;
        var row = inp.closest('.field-row,.form-group');
        if (row && ordered.indexOf(row) < 0) ordered.push(row);
      });
    });
    /* બાકીની પંક્તિઓ (checkbox વગેરે) ગ્રિડમાં જ રહે */
    ordered.forEach(function (row) {
      if (firstOwnerless) grid.insertBefore(row, firstOwnerless);
      else grid.appendChild(row);
    });
    [].slice.call(host.querySelectorAll('[data-cloud-owner]')).forEach(function (row) {
      if (row.parentNode !== grid) grid.appendChild(row);
    });
    return grid;
  }

  /* ---- પ્રોવાઇડર બદલાય ત્યારે ખાનાં સચવાયેલી ચાવી પ્રમાણે ભરીએ
          (જૂની ચાવી ખાનાંમાં પડી ન રહે) ---- */
  var FIELD_OF = { cloudApiKey: 'apiKey', cloudBinId: 'binId' };
  Object.keys(ROW_OWNER).forEach(function (id) { if (!FIELD_OF[id]) FIELD_OF[id] = id; });
  var lastShown = '';
  function refillFields(p) {
    var c = cfg(); if (!c) return;
    Object.keys(ROW_OWNER).forEach(function (id) {
      if (ROW_OWNER[id] !== p) return;
      var el = document.getElementById(id);
      if (!el) return;
      var cfgKey = FIELD_OF[id] || id;
      var v = c[cfgKey];
      if (v === undefined || v === null || String(v).trim() === '') v = DEFAULTS[cfgKey] || DEFAULTS[id] || '';
      if (el.type === 'password') el.type = 'password';
      el.value = v;
    });
  }

  /* ---- ફક્ત પસંદ કરેલા પ્રોવાઇડરની પંક્તિઓ દેખાડો ---- */
  function applyOne(p) {
    if (!BLOCKS[p]) p = 'jsonbin';
    var grid = normalizeGrid();
    if (lastShown !== p) { try { refillFields(p); } catch (e) {} lastShown = p; }
    if (p !== 'supabase') { var sbOtp = document.getElementById('supabaseAdminOtp'); if (sbOtp) sbOtp.value = ''; }
    if (grid) {
      [].slice.call(grid.children).forEach(function (row) {
        var own = ownerOf(row);
        if (!own) return;
        row.classList.toggle('is-hidden', own !== p);
      });
    }
    /* બ્લોક પોતે હવે ખાલી છે — છુપાવેલા રાખીએ (જૂની અસર દૂર) */
    Object.keys(BLOCKS).forEach(function (k) {
      var el = document.getElementById(BLOCKS[k]);
      if (el) el.classList.add('is-hidden');
    });
    document.querySelectorAll('.cloud-provider-tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.provider === p);
      t.setAttribute('aria-selected', t.dataset.provider === p ? 'true' : 'false');
    });
    var lbl = document.getElementById('cloudProviderLabel');
    if (lbl) lbl.textContent = LABEL[p];
    mixedNote();
  }

  /* ---- બે પ્રોવાઇડરની ચાવી સચવાયેલી હોય તો ચેતવણી ---- */
  function savedProviders() {
    var c = cfg(); if (!c) return [];
    return Object.keys(KEYS).filter(function (p) {
      return KEYS[p].some(function (k) {
        var v = c[k];
        return v && String(v).trim() !== '' && DEFAULTS[k] !== v;
      });
    });
  }
  function mixedNote() {
    var host = cloudHost();
    if (!host) return;
    var box = document.getElementById('aymUniqProvNote');
    var list = savedProviders();
    var active = (cfg() && cfg().provider) || 'jsonbin';
    var others = list.filter(function (p) { return p !== active && !(active === 'supabase' && p === 'github' && cfg().githubBackupEnabled); });
    if (!others.length) { if (box) box.remove(); return; }
    if (!box || box.parentNode !== host) {
      if (box) box.remove();
      box = document.createElement('div');
      box.id = 'aymUniqProvNote';
      box.className = 'aym-unique-provider-note';
      host.insertBefore(box, host.firstChild);
    }
    box.innerHTML = active === 'supabase' && cfg().githubBackupEnabled
      ? '☁️ Supabase મુખ્ય database છે; GitHub પસંદ કરશો તો તે secondary backup તરીકે વપરાશે.'
      : '⚠️ ' + others.map(function (p) { return LABEL[p]; }).join(', ') + 'ની ગોઠવણી પણ સચવાયેલી છે. અત્યારે <b>' + LABEL[active] + '</b> મુખ્ય Sync provider છે.';
  }

  /* ---- પ્રોવાઇડર પસંદ કરવાનું કામ ---- */
  function wrapSelect() {
    try {
      var F = (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.cloud) ? LedgerFeatures.cloud : null;
      if (!F || typeof F.selectCloudProvider !== 'function' || F.selectCloudProvider.__oneProv) return;
      var orig = F.selectCloudProvider;
      var wrapped = function (p) {
        var r;
        try { r = orig.apply(this, arguments); } catch (e) {}
        try { applyOne(p); } catch (e) {}
        return r;
      };
      wrapped.__oneProv = true;
      F.selectCloudProvider = wrapped;
      if (typeof window.selectCloudProvider === 'function') window.selectCloudProvider = wrapped;
    } catch (e) {}
  }

  /* ---- updateCloudUI પછી પણ એ નિયમ લાગુ રહે ---- */
  function wrapUi() {
    try {
      var F = (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.cloud) ? LedgerFeatures.cloud : null;
      if (!F || typeof F.updateCloudUI !== 'function' || F.updateCloudUI.__oneProv) return;
      var orig = F.updateCloudUI;
      var wrapped = function () {
        var r;
        try { r = orig.apply(this, arguments); } catch (e) {}
        try { applyOne((cfg() && cfg().provider) || 'jsonbin'); } catch (e) {}
        return r;
      };
      wrapped.__oneProv = true;
      F.updateCloudUI = wrapped;
    } catch (e) {}
  }

  /* ---- સેવ: ફક્ત પસંદ કરેલા પ્રોવાઇડરની ચાવી સચવાય ---- */
  function onlyActive() {
    var c = cfg(); if (!c) return;
    var active = BLOCKS[c.provider] ? c.provider : 'jsonbin';
    c.provider = active;
    try { if (typeof saveCloudConfig === 'function') saveCloudConfig(c); } catch (e) {}
  }
  function wrapSave() {
    try {
      var F = (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.cloud) ? LedgerFeatures.cloud : null;
      if (!F || typeof F.saveCloudSettings !== 'function' || F.saveCloudSettings.__oneProv) return;
      var orig = F.saveCloudSettings;
      var wrapped = function () {
        var r;
        try { r = orig.apply(this, arguments); } catch (e) {}
        try {
          if (typeof isAdmin === 'function' && !isAdmin()) return r;
          onlyActive();
          lastShown = '';
          applyOne((cfg() && cfg().provider) || 'jsonbin');
          toast('✅ ફક્ત ' + LABEL[(cfg() && cfg().provider) || 'jsonbin'] + 'ની ચાવી સચવાઈ');
        } catch (e) {}
        return r;
      };
      wrapped.__oneProv = true;
      F.saveCloudSettings = wrapped;
    } catch (e) {}
  }

  /* ---- Join લિંકમાં ફક્ત પસંદ કરેલા પ્રોવાઇડરની ચાવી ---- */
  function withOnlyActive(fn) {
    var c = cfg(); if (!c) return fn();
    var active = BLOCKS[c.provider] ? c.provider : 'jsonbin';
      var keep = KEYS[active].slice(), backup = {};
      if (active === 'supabase' && c.githubBackupEnabled) keep = keep.concat(KEYS.github);
    ALL.forEach(function (k) { if (keep.indexOf(k) < 0) { backup[k] = c[k]; c[k] = ''; } });
    try { return fn(); } finally { Object.keys(backup).forEach(function (k) { c[k] = backup[k]; }); }
  }
  function wrapJoinLink() {
    try {
      if (typeof window.nsMakeJoinLink !== 'function' || window.nsMakeJoinLink.__oneProv) return;
      var orig = window.nsMakeJoinLink;
      var wrapped = function () { var self = this, args = arguments; return withOnlyActive(function () { return orig.apply(self, args); }); };
      wrapped.__oneProv = true;
      window.nsMakeJoinLink = wrapped;
    } catch (e) {}
  }

  /* ---- sync-config.json: ફક્ત પસંદ કરેલા પ્રોવાઇડરની ચાવી ---- */
  function rebuildFileBtn() {
    var old = document.getElementById('nsJoinFileBtn');
    if (!old || old.__oneProv) return;
    var btn = old.cloneNode(true);
    btn.__oneProv = true;
    old.parentNode.replaceChild(btn, old);
    btn.addEventListener('click', function () {
      try {
        var c = cfg();
        var active = (c && BLOCKS[c.provider]) ? c.provider : 'jsonbin';
        var ready = { supabase: !!(c && c.supabaseUrl && c.supabaseAnonKey && c.supabaseAdminEmail),
                      jsonbin: !!(c && c.apiKey && c.binId),
                      server: !!(c && String(c.serverUrl || '').trim()),
                      github: !!(c && c.ghToken && c.ghOwner && c.ghRepo) }[active];
        if (!ready) { toast('⚠️ પહેલા Cloud સેટ કરી સેવ કરો'); return; }
        var out = { enabled: true, provider: active, autoSync: true };
        KEYS[active].forEach(function (k) { if (c[k]) out[k] = c[k]; });
        if (active === 'supabase' && c.githubBackupEnabled) {
          out.githubBackupEnabled = true;
          KEYS.github.forEach(function (k) { if (c[k]) out[k] = c[k]; });
        }
        var blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'sync-config.json';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { try { URL.revokeObjectURL(a.href); } catch (e) {} }, 4000);
        toast('⬇️ sync-config.json (' + LABEL[active] + ' માટે) ડાઉનલોડ થયું');
      } catch (e) {}
    });
  }

  /* ---- ટૅબની ચીપ પોતે પણ નિયમ પાળે (કોઈ બીજી જગ્યાએથી બદલાય તો પણ) ---- */
  function hookTabs() {
    document.querySelectorAll('.cloud-provider-tab').forEach(function (t) {
      if (t.__oneProv) return;
      t.__oneProv = true;
      t.setAttribute('role', 'tab');
      t.addEventListener('click', function () { setTimeout(function () { applyOne(t.dataset.provider); }, 0); });
    });
  }

  function boot() {
    wrapSelect(); wrapUi(); wrapSave(); wrapJoinLink(); hookTabs(); rebuildFileBtn();
    try { applyOne((cfg() && cfg().provider) || 'jsonbin'); } catch (e) {}
  }

  var tries = 0;
  var t = setInterval(function () {
    boot();
    if (document.getElementById('serverConfigBlock') && document.getElementById('githubConfigBlock')) {
      boot();
      clearInterval(t);
    }
    if (++tries > 60) clearInterval(t);
  }, 300);
  if (document.readyState !== 'loading') setTimeout(boot, 400);
  document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 400); });
  window.addEventListener('load', function () { setTimeout(boot, 800); });
  window.aymOneProviderBoot = boot;
})();

