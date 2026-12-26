
/* V3 top navigation — dropdowns only. Ledger handlers unchanged. */
(function(){
  'use strict';
  /* Unicode-safe btoa: the app stores passwords/security answers with
     btoa(), which throws on any non-Latin1 text — so a Gujarati password
     or security answer broke signup, login, forgot-password and profile
     password changes completely. Wrap btoa so such text is UTF-8 encoded
     first; output for plain ASCII is byte-identical to the native one,
     so every existing stored password keeps working. */
  try {
    var _nsNativeBtoa = window.btoa.bind(window);
    window.btoa = function (s) {
      s = String(s == null ? '' : s);
      try { return _nsNativeBtoa(s); } catch (e) {
        var bytes = new TextEncoder().encode(s), bin = '', i;
        for (i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
        return _nsNativeBtoa(bin);
      }
    };
  } catch (e) {}
  document.body.classList.add('ns2026');
  document.body.classList.remove('sidebar-open','sidebar-collapsed');
  var drops = Array.prototype.slice.call(document.querySelectorAll('[data-drop]'));
  function closeAll(except){
    drops.forEach(function(d){
      if(d !== except){ d.classList.remove('open'); var b=d.querySelector('[data-drop-btn]'); if(b) b.setAttribute('aria-expanded','false'); }
    });
  }
  drops.forEach(function(d){
    var btn = d.querySelector('[data-drop-btn]');
    if(!btn) return;
    btn.addEventListener('click', function(e){
      e.stopPropagation();
      var willOpen = !d.classList.contains('open');
      closeAll(d);
      d.classList.toggle('open', willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
    });
    d.querySelectorAll('[data-drop-panel] button').forEach(function(item){
      item.addEventListener('click', function(){ closeAll(null); });
    });
  });
  document.addEventListener('click', function(e){
    if(!e.target.closest || !e.target.closest('[data-drop]')) closeAll(null);
  });
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape') closeAll(null); });
  var navFormsBtn = document.getElementById('navLoanApplications');
  if (navFormsBtn) {
    navFormsBtn.addEventListener('click', function(){
      try { if (window.AYMPartyRequests && typeof window.AYMPartyRequests.showAdminForms === 'function') window.AYMPartyRequests.showAdminForms(); } catch(e) {}
    });
  }
  var navInboxBtn = document.getElementById('navPartyInbox');
  if (navInboxBtn) {
    navInboxBtn.addEventListener('click', function(){
      try { if (window.AYMPartyRequests && typeof window.AYMPartyRequests.showAdminInbox === 'function') window.AYMPartyRequests.showAdminInbox(); } catch(e) {}
    });
  }
  /* All/Cash/Bank tabs live in the page bar — show them only on the admin home */
  var accTabs = document.getElementById('accountTabsHome');
  function syncAccTabs(){
    if(!accTabs) return;
    var home = document.getElementById('viewHome');
    accTabs.classList.toggle('is-hidden', !(home && home.classList.contains('active')));
  }
  var prevSwitch = window.switchView;
  if (typeof prevSwitch === 'function') {
    window.switchView = function(){
      var r = prevSwitch.apply(this, arguments);
      syncAccTabs();
      try { nsApplyModuleTitle(); } catch(e) {}
      try { nsRenderMemberFee(); } catch(e) {}
      return r;
    };
  }
  var vh = document.getElementById('viewHome');
  if (window.MutationObserver && vh) new MutationObserver(syncAccTabs).observe(vh, { attributes: true, attributeFilter: ['class'] });
  syncAccTabs();

  /* Module menu display names (user request): only these labels are shown in the
 હિસાબના વિભાગ menu — કુલ સભ્ય ફી, વિતરણનો હિસાબ, લોનનો હિસાબ. Display only:
     stored module names and records are never changed, and duplicate loan
     entries collapse to a single લોનનો હિસાબ option. */
  var NS_MODULE_ORDER = ['કુલ સભ્ય ફી', 'વિતરણનો હિસાબ', 'લોનનો હિસાબ'];
  function nsModuleLabel(name, mod){
    var n = (name || '').trim();
    if (mod && mod.name) return String(mod.name).trim();
    return n;
  }
  function nsModuleById(id){
    try {
      if (typeof customModules !== 'undefined' && Array.isArray(customModules))
        return customModules.find(function(m){ return m.id === id; }) || null;
    } catch(e) {}
    return null;
  }
  function nsRelabelModules(){
    var box = document.getElementById('sidebarCustomModules');
    if(!box) return;
    if (!document.getElementById('navPartyAccountsOverview')) {
      var paBtn = document.createElement('button');
      paBtn.type = 'button';
      paBtn.id = 'navPartyAccountsOverview';
      paBtn.innerHTML = '<i class="fas fa-wallet"></i> લેજર પ્રમાણે હિસાબો';
      paBtn.addEventListener('click', function(){
        try { if (typeof openPartyAccounts === 'function') openPartyAccounts(); } catch(e) {}
      });
      box.insertBefore(paBtn, box.firstChild);
    }
    Array.prototype.forEach.call(box.querySelectorAll('button'), function(btn){
      if (btn.id === 'navPartyAccountsOverview') return;
      var id = (btn.id || '').replace('navModule_', '');
      var mod = id ? nsModuleById(id) : null;
      if (!mod) return;
      btn.classList.remove('is-hidden');
      var label = String(mod.name || '').trim();
      var displayLabel = label;
      try { if (label && typeof window.aymTranslate === 'function') displayLabel = window.aymTranslate(label); } catch(e) {}
      if (displayLabel && btn.textContent.trim() !== displayLabel) {
        var icon = btn.querySelector('i');
        btn.textContent = '';
        if (icon) btn.appendChild(icon);
        btn.appendChild(document.createTextNode(' ' + displayLabel));
      }
    });
  }
  if (typeof window.renderSidebarModules === 'function' && !window.renderSidebarModules.__nsWrapped) {
    var nsOrigRender = window.renderSidebarModules;
    var nsWrappedRender = function(){ var r = nsOrigRender.apply(this, arguments); nsRelabelModules(); return r; };
    nsWrappedRender.__nsWrapped = true;
    window.renderSidebarModules = nsWrappedRender;
  }
  var nsCurrentModuleId = null;
  function nsApplyModuleTitle(){
    try {
      var mv = document.getElementById('viewCustomModule');
      if (!mv || !mv.classList.contains('active')) return;
      var id = nsCurrentModuleId;
      try { if (typeof currentModuleId !== 'undefined' && currentModuleId) id = currentModuleId; } catch(e) {}
      var mod = id ? nsModuleById(id) : null;
      if (!mod) return;
      var tEl = document.getElementById('customModuleTitle');
      var lab = mod.kind === 'distribution' ? mod.name : nsModuleLabel(mod.name, mod);
      if (tEl && tEl.textContent !== lab) tEl.textContent = lab;
      var pEl = document.getElementById('wsPageTitle');
      if (pEl && pEl.textContent !== lab) pEl.textContent = lab;
    } catch(e) {}
  }
  if (typeof window.openCustomModule === 'function' && !window.openCustomModule.__nsWrapped) {
    var nsOrigOpen = window.openCustomModule;
    var nsWrappedOpen = function(id){
      nsCurrentModuleId = id || nsCurrentModuleId;
      var r = nsOrigOpen.apply(this, arguments);
      nsApplyModuleTitle();
      return r;
    };
    nsWrappedOpen.__nsWrapped = true;
    window.openCustomModule = nsWrappedOpen;
  }
  if (typeof window.renderCustomModuleTable === 'function' && !window.renderCustomModuleTable.__nsWrapped) {
    var nsOrigTable = window.renderCustomModuleTable;
    var nsWrappedTable = function(){ var r = nsOrigTable.apply(this, arguments); nsApplyModuleTitle(); return r; };
    nsWrappedTable.__nsWrapped = true;
    window.renderCustomModuleTable = nsWrappedTable;
  }
  nsRelabelModules();
  document.addEventListener('aym:languagechange', function(){ nsRelabelModules(); });
  var nsModuleBox = document.getElementById('sidebarCustomModules');
  if (window.MutationObserver && nsModuleBox)
    new MutationObserver(function(){ nsRelabelModules(); }).observe(nsModuleBox, { childList: true, subtree: true, characterData: true });

  /* કુલ સભ્ય ફી page: show ONLY member-fee amounts (user request).
     Member fees = income entries whose category name contains "સભ્ય ફી".
     Display only — no stored data is changed; the module's own records
     stay intact and are simply not shown on this page. */
  function nsEsc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function nsFmtAmt(n){ return '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function nsFindFeeModuleId(){
    try {
      if (typeof customModules !== 'undefined' && Array.isArray(customModules)) {
        var m = customModules.find(function(x){
          if (!x || x.isLoanModule) return false;
          var n = String(x.name || '').replace(/\s+/g, '');
          return n.indexOf('સભ્યફી') !== -1;
        });
        return m ? m.id : null;
      }
    } catch(e) {}
    return null;
  }
  function nsFeeEntries(){
    var out = [];
    try {
      if (typeof entries === 'undefined' || typeof categories === 'undefined') return out;
      var feeCats = {};
      categories.forEach(function(c){
        var n = (c && c.name ? c.name : '').split(' ').join('');
        if (n.indexOf('સભ્યફી') !== -1) feeCats[c.id] = true;
      });
      (entries || []).forEach(function(e){
        if (e && e.type === 'income' && feeCats[e.categoryId]) out.push(e);
      });
      /* Party privacy: a logged-in party/viewer sees ONLY their own fees */
      var role = null, myPid = null;
      try { if (typeof currentSession !== 'undefined' && currentSession) { role = currentSession.role; myPid = currentSession.partyId || null; } } catch(e) {}
      try { if (typeof getCurrentPartyId === 'function') { var gp = getCurrentPartyId(); if (gp) myPid = gp; } } catch(e) {}
      if (role && role !== 'admin') out = myPid ? out.filter(function(e){ return e.partyId === myPid; }) : [];
    } catch(e) {}
    out.sort(function(a, b){ return String(b.date || '').localeCompare(String(a.date || '')); });
    return out;
  }
  function nsFeePartyName(id){
    try {
      if (typeof parties !== 'undefined' && Array.isArray(parties)) {
        var p = parties.find(function(x){ return x.id === id; });
        if (p) return p.name || '';
      }
    } catch(e) {}
    return '';
  }
  function nsRenderMemberFee(){
    var view = document.getElementById('viewCustomModule');
    if (!view) return;
    var panel = document.getElementById('nsMemberFeePanel');
    var summary = document.getElementById('customModuleSummaryLine');
    var tw = view.querySelector('.table-wrapper');
    var note = document.getElementById('customModuleNote');
    var addBtn = document.getElementById('addCustomModuleRecordBtn');
    var feeId = nsFindFeeModuleId();
    var openId = nsCurrentModuleId;
    try { if (typeof currentModuleId !== 'undefined' && currentModuleId) openId = currentModuleId; } catch(e) {}
    var feeOpen = !!(feeId && openId && feeId === openId);
    if (!feeOpen) {
      if (panel) panel.classList.add('is-hidden');
      if (summary) summary.classList.remove('is-hidden');
      if (tw) tw.classList.remove('is-hidden');
      if (note) note.classList.remove('is-hidden');
      if (addBtn) addBtn.classList.remove('is-hidden');
      return;
    }
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'nsMemberFeePanel';
      panel.className = 'ns-fee-panel ';
      if (summary && summary.parentNode) summary.parentNode.insertBefore(panel, summary.nextSibling);
      else view.appendChild(panel);
    }
    panel.classList.remove('is-hidden');
    if (summary) summary.classList.add('is-hidden');
    if (tw) tw.classList.add('is-hidden');
    if (note) note.classList.add('is-hidden');
    if (addBtn) addBtn.classList.add('is-hidden');
    var list = nsFeeEntries();
    var total = list.reduce(function(s, e){ return s + Number(e.amount || 0); }, 0);
    var rows = list.map(function(e){
      return '<tr><td>' + nsEsc(e.date || '') + '</td><td>' + nsEsc(nsFeePartyName(e.partyId) || '—') + '</td><td>' +
        nsEsc(e.description || 'સભ્ય ફી') + '</td><td class="amt">' + nsFmtAmt(e.amount) + '</td></tr>';
    }).join('');
    panel.innerHTML =
      '<div class="ns-fee-head"><div><div class="ns-fee-name">સભ્ય ફીની નોંધો</div>' +
      '<div class="ns-fee-count">કુલ નોંધો: ' + list.length + '</div></div>' +
      '<div class="ns-fee-total"><small>કુલ સભ્ય ફી</small><b>' + nsFmtAmt(total) + '</b></div></div>' +
      (list.length
        ? '<div class="ns-fee-table-wrap"><table class="ns-fee-table"><thead><tr><th scope="col">તારીખ</th><th scope="col">સભ્ય</th><th scope="col">વિગત</th><th scope="col" class="amt">રકમ</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '<div class="ns-fee-empty">હજુ સભ્ય ફીની કોઈ નોંધ નથી.</div>') +
      '<div class="ns-fee-hint">નવી સભ્ય ફી ઉમેરવા: <b>+ નવી એન્ટ્રી</b> → આવક (Income) → કેટેગરી <b>“સભ્ય ફી”</b> પસંદ કરો — તે અહીં આપોઆપ દેખાશે.</div>';
    if (window.AYM_MEMBER_FEE && typeof window.AYM_MEMBER_FEE.enhanceFeeModule === 'function') {
      window.AYM_MEMBER_FEE.enhanceFeeModule(panel);
    }
  }
  if (typeof window.openCustomModule === 'function' && window.openCustomModule.__nsWrapped) {
    var nsFeePrevOpen = window.openCustomModule;
    var nsFeeWrappedOpen = function(id){ var r = nsFeePrevOpen.apply(this, arguments); nsRenderMemberFee(); return r; };
    nsFeeWrappedOpen.__nsWrapped = true;
    window.openCustomModule = nsFeeWrappedOpen;
  }
  if (typeof window.renderCustomModuleTable === 'function' && window.renderCustomModuleTable.__nsWrapped) {
    var nsFeePrevTable = window.renderCustomModuleTable;
    var nsFeeWrappedTable = function(){ var r = nsFeePrevTable.apply(this, arguments); nsRenderMemberFee(); return r; };
    nsFeeWrappedTable.__nsWrapped = true;
    window.renderCustomModuleTable = nsFeeWrappedTable;
  }

  /* ---------- Online Auto Sync (data updates online across devices) ----------
     The app ships manual cloud-provider Push-Pull (Settings > Cloud).
     This hook only automates it: when the admin is logged in and Auto Sync is
     switched on with a complete cloud config, a data change pushes itself to
     the cloud shortly later; devices also check for a newer cloud copy.
      Supabase snapshots are limited to active Admin membership by database RLS. */
  var nsSyncTimer = null, nsSyncBusy = false, nsSuppressUntil = 0, nsLastChangeTs = 0, nsInCloudPersist = false, nsCloudPersistPending = false;
  /* v1.2.141 — 「કદી ખોવાય નહીં」: પુશ નિષ્ફળ જાય (નેટવર્કક્ષણિક ગયું, CAS ટકરાવ,
     ટોકન સમાપ્ત) તો ફેરફાર ફક્ત ફોનમાં રહી જતો હતો — આગલા ફેરફાર સુધી ક્લાઉડ પર
     જતો નહોતો. હવે "મોકલવાનું બાકી છે" એ વાત યાદ રહે છે, થોડી વારે પોતે ફરી
     પ્રયાસ થાય છે, અને હેડરના sync icon ખોલતાં સ્થિતિ સમજાય છે. */
  var NS_PENDING_KEY = 'fm_push_pending_v1';
  var nsPushPending = false;        /* આ ડિવાઇસે કંઈક મોકલવાનું બાકી છે */
  var nsPushRetryTimer = null;
  var nsPushRetryCount = 0;
  var NS_RETRY_MS = [5000, 15000, 45000, 120000];
  function nsPendingLoad(){
    try { nsPushPending = localStorage.getItem(NS_PENDING_KEY) === '1'; } catch(e) { nsPushPending = false; }
    try { nsPaintPushState(); } catch(e) {}
    return nsPushPending;
  }
  function nsPendingSet(on){
    nsPushPending = !!on;
    try {
      if (on) localStorage.setItem(NS_PENDING_KEY, '1');
      else localStorage.removeItem(NS_PENDING_KEY);
    } catch(e) {}
    try { nsPaintPushState(); } catch(e) {}
  }
  function nsTranslateSyncCopy(source){
    try { if (typeof window.aymTranslate === 'function') return window.aymTranslate(source); } catch(e) {}
    return source;
  }
  /* Keep the upload state in the icon's popover; never add a banner or toast. */
  function nsPaintPushState(){
    try {
      var popover = document.getElementById('syncStatusPopover');
      var titleEl = document.getElementById('syncStatusPopoverTitle');
      var messageEl = document.getElementById('syncStatusPopoverMessage');
      var icon = document.getElementById('syncStatusPopoverIcon');
      var iconWrap = document.getElementById('syncStatusPopoverIconWrap');
      var badge = document.getElementById('syncStatusBadge');
      if (!popover || !titleEl || !messageEl) return;
      var hasClass = function(name){ return !!(badge && badge.classList && badge.classList.contains(name)); };
      var title, message, iconName, iconState;
      if (hasClass('syncing')) {
        title = 'સિંક થઈ રહ્યું છે…';
        message = 'ક્લાઉડ સાથે ડેટાનું આદાન-પ્રદાન ચાલુ છે.';
        iconName = 'fa-arrows-rotate'; iconState = 'syncing';
      } else if (nsPushPending) {
        title = 'સિંક બાકી';
        message = 'તમારો ડેટા આ ડિવાઇસમાં સુરક્ષિત છે. ઇન્ટરનેટ મળતાં ક્લાઉડમાં આપમેળે મોકલાશે.';
        iconName = 'fa-cloud-arrow-up'; iconState = 'pending';
      } else if (hasClass('error')) {
        title = 'સિંકમાં સમસ્યા';
        message = 'ક્લાઉડ સાથે સિંક થઈ શક્યું નથી. ઇન્ટરનેટ અને ક્લાઉડ ગોઠવણી તપાસો.';
        iconName = 'fa-triangle-exclamation'; iconState = 'error';
      } else if (hasClass('synced')) {
        title = 'સિંક થયું';
        message = 'તમારો ડેટા ક્લાઉડમાં સુરક્ષિત રીતે સેવ થયો છે.';
        iconName = 'fa-cloud-arrow-up'; iconState = 'synced';
      } else {
        title = 'સિંક સ્થિતિ';
        message = 'હાલમાં ક્લાઉડમાં મોકલવાનું બાકી નથી.';
        iconName = 'fa-cloud'; iconState = 'idle';
      }
      var localizedTitle = nsTranslateSyncCopy(title);
      if (!popover.hidden) {
        titleEl.textContent = localizedTitle;
        messageEl.textContent = nsTranslateSyncCopy(message);
      }
      if (icon) icon.className = 'fas ' + iconName;
      if (iconWrap) iconWrap.className = 'sync-status-popover-icon ' + iconState;
      if (badge) {
        badge.setAttribute('aria-label', nsTranslateSyncCopy('ક્લાઉડ સિંકની સ્થિતિ') + ': ' + localizedTitle);
        badge.setAttribute('title', nsTranslateSyncCopy('સિંકની સ્થિતિ જુઓ') + ' — ' + localizedTitle);
      }
      if (!popover.hidden) nsPositionSyncPopover();
    } catch(e) {}
  }
  function nsPositionSyncPopover(){
    var badge = document.getElementById('syncStatusBadge');
    var popover = document.getElementById('syncStatusPopover');
    if (!badge || !popover || popover.hidden || !badge.getBoundingClientRect || !popover.getBoundingClientRect) return;
    var anchor = badge.getBoundingClientRect();
    var box = popover.getBoundingClientRect();
    var viewportWidth = window.innerWidth || (document.documentElement && document.documentElement.clientWidth) || box.width + 24;
    var viewportHeight = window.innerHeight || (document.documentElement && document.documentElement.clientHeight) || box.height + 24;
    var margin = 12, left = Math.max(margin, Math.min(anchor.left + anchor.width / 2 - box.width / 2, viewportWidth - box.width - margin));
    var top = anchor.bottom + 10, above = top + box.height > viewportHeight - margin;
    if (above) top = anchor.top - box.height - 10;
    top = Math.max(margin, Math.min(top, viewportHeight - box.height - margin));
    popover.style.left = Math.round(left) + 'px';
    popover.style.top = Math.round(top) + 'px';
    if (popover.style.setProperty) popover.style.setProperty('--sync-status-arrow-x', Math.round(Math.max(18, Math.min(box.width - 18, anchor.left + anchor.width / 2 - left))) + 'px');
    if (popover.classList && popover.classList.toggle) popover.classList.toggle('is-above', above);
  }
  function nsSetSyncPopoverOpen(open){
    var badge = document.getElementById('syncStatusBadge');
    var popover = document.getElementById('syncStatusPopover');
    if (!badge || !popover) return;
    popover.hidden = !open;
    badge.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) nsPaintPushState();
    else {
      var titleEl = document.getElementById('syncStatusPopoverTitle');
      var messageEl = document.getElementById('syncStatusPopoverMessage');
      if (titleEl) titleEl.textContent = '';
      if (messageEl) messageEl.textContent = '';
    }
  }
  function nsInitSyncPopover(){
    var badge = document.getElementById('syncStatusBadge');
    var popover = document.getElementById('syncStatusPopover');
    if (!badge || !popover) return;
    badge.setAttribute('aria-expanded', 'false');
    badge.addEventListener('click', function(){ nsSetSyncPopoverOpen(popover.hidden); });
    document.addEventListener('click', function(event){
      if (popover.hidden) return;
      if (badge.contains(event.target) || popover.contains(event.target)) return;
      nsSetSyncPopoverOpen(false);
    });
    document.addEventListener('focusin', function(event){
      if (!popover.hidden && !badge.contains(event.target) && !popover.contains(event.target)) nsSetSyncPopoverOpen(false);
    });
    document.addEventListener('keydown', function(event){
      if (event.key !== 'Escape' || popover.hidden) return;
      event.preventDefault();
      nsSetSyncPopoverOpen(false);
      badge.focus();
    });
    window.addEventListener('resize', nsPositionSyncPopover);
    window.addEventListener('scroll', nsPositionSyncPopover, true);
  }
  window.aymRefreshSyncStatusPopover = nsPaintPushState;
  nsInitSyncPopover();
  document.addEventListener('aym:languagechange', nsPaintPushState);
  function nsPendingClear(){
    if (nsPushRetryTimer) { clearTimeout(nsPushRetryTimer); nsPushRetryTimer = null; }
    nsPushRetryCount = 0;
    if (nsPushPending || (function(){ try { return localStorage.getItem(NS_PENDING_KEY) === '1'; } catch(e) { return false; } })()) nsPendingSet(false);
  }
  /* નિષ્ફળ પુશ પછી થોડી વારે પોતે ફરી પ્રયાસ — ઝડપથી, પછી ધીમે. */
  function nsPushRetrySchedule(){
    /* A Party portal never inherits an Admin retry loop. Clear a timer that
       was armed before login as well as refusing new ones. */
    if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) {
      if (nsPushRetryTimer) { clearTimeout(nsPushRetryTimer); nsPushRetryTimer = null; }
      return;
    }
    if (nsPushRetryTimer) return;
    var wait = NS_RETRY_MS[Math.min(nsPushRetryCount, NS_RETRY_MS.length - 1)];
    nsPushRetryCount++;
    nsPushRetryTimer = setTimeout(function(){
      nsPushRetryTimer = null;
      try {
        if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) return;
        if (!nsPushPending) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) { nsPushRetrySchedule(); return; }
        Promise.resolve(nsFullPush()).then(function(ok){
          /* nsFullPush પોતે જ સફળ થયે nsPendingClear() કરે છે. */
          if (!ok) nsPushRetrySchedule();
        }, function(){ nsPushRetrySchedule(); });
      } catch(e) { nsPushRetrySchedule(); }
    }, wait);
  }
  var nsLastBackgroundSyncError = '', nsLastBackgroundSyncErrorAt = 0;
  function nsRecordBackgroundSyncError(action, error){
    var message = String(error && error.message || 'અજાણી ભૂલ');
    var key = action + ': ' + message;
    if (key === nsLastBackgroundSyncError && Date.now() - nsLastBackgroundSyncErrorAt <= 60000) return;
    nsLastBackgroundSyncError = key;
    nsLastBackgroundSyncErrorAt = Date.now();
    try { appendSyncLog('Background ' + key, 'err'); } catch(e) {}
  }
  function nsServerMode(){ try { return typeof cloudCfg !== 'undefined' && !!cloudCfg && (cloudCfg.provider || 'jsonbin') === 'server'; } catch(e) { return false; } }
  function nsServerReady(){ try { return nsServerMode() && !!String(cloudCfg.serverUrl || '').trim(); } catch(e) { return false; } }
  function nsServerCfg(){
    var c = { url: '', key: 'default', token: '' };
    try {
      c.url = String((cloudCfg && cloudCfg.serverUrl) || '').trim().replace(/\/+$/, '');
      c.key = String((cloudCfg && cloudCfg.serverSyncKey) || 'default').trim() || 'default';
      c.token = String((cloudCfg && cloudCfg.serverToken) || '').trim();
    } catch(e) {}
    return c;
  }
  function nsGhMode(){ try { return typeof cloudCfg !== 'undefined' && !!cloudCfg && (cloudCfg.provider || 'jsonbin') === 'github'; } catch(e) { return false; } }
  function nsGhReady(){
    try {
      if (!nsGhMode()) return false;
      var c = nsGhCfg();
      return !!(c.token && c.owner && c.repo);
    } catch(e) { return false; }
  }
  function nsGhCfg(){
    var c = { token: '', owner: '', repo: '', branch: 'main', path: 'ledger-data.json' };
    try {
      c.token = String((cloudCfg && cloudCfg.ghToken) || '').trim();
      c.owner = String((cloudCfg && cloudCfg.ghOwner) || '').trim();
      c.repo = String((cloudCfg && cloudCfg.ghRepo) || '').trim();
      c.branch = String((cloudCfg && cloudCfg.ghBranch) || 'main').trim() || 'main';
      c.path = String((cloudCfg && cloudCfg.ghPath) || 'ledger-data.json').trim().replace(/^\/+/, '') || 'ledger-data.json';
    } catch(e) {}
    return c;
  }
  function nsGhUrl(c){
    return 'https://api.github.com/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) + '/contents/' + c.path.split('/').map(encodeURIComponent).join('/');
  }
  function nsGhHeaders(c){
    return { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + c.token, 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' };
  }
  function nsB64Encode(str){
    var bytes = new TextEncoder().encode(str), bin = '', chunk = 0x8000, i;
    for (i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(bin);
  }
  function nsB64Decode(b64){
    var bin = atob(String(b64 || '').replace(/\s/g, '')), bytes = new Uint8Array(bin.length), i;
    for (i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  async function nsGhGetRecord(){
    var c = nsGhCfg();
    var r = await fetch(nsGhUrl(c) + '?ref=' + encodeURIComponent(c.branch) + '&t=' + Date.now(), { headers: nsGhHeaders(c), cache: 'no-store' });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('GitHub HTTP ' + r.status);
    var j = await r.json();
    if (!j || !j.content) return null;
    var rec = JSON.parse(nsB64Decode(j.content));
    return { record: rec, sha: j.sha || '' };
  }
  function nsSessionOn(){ try { return !window.__aymRestoreRecoveryBlocked && typeof currentSession !== 'undefined' && !!currentSession; } catch(e) { return false; } }
  /* A Cloud Party has its own authenticated RLS projection (AYMPartyCloud).
     The generic ledger sync is for Admin devices and the pre-login account
     bootstrap; it must never replace or publish a Party's scoped projection.
     The saved portal check also covers the short restore/login window before
     adoptPartyCloud sets window.aymPartyReadOnlyCloud. */
  function nsPartyPortalOn(){
    return typeof window.aymPartySyncBlocked === 'function' ? window.aymPartySyncBlocked() : true;
  }
  function nsCloudConfigured(){
    try {
      if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) return false;
      if (typeof cloudCfg === 'undefined' || !cloudCfg) return false;
      var p = cloudCfg.provider || 'jsonbin';
      if (p === 'supabase') return !!(cloudCfg.supabaseUrl && cloudCfg.supabaseAnonKey && supabaseLoadSession());
      if (p === 'server') return nsServerReady();
      if (p === 'github') return nsGhReady();
      return !!(cloudCfg.apiKey && cloudCfg.binId);
    } catch(e) { return false; }
  }
  function nsCloudReady(){
    try {
      if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) return false;
      if (window.__aymRestoreRecoveryBlocked) return false;
      if (typeof cloudCfg === 'undefined' || !cloudCfg) return false;
      if (!cloudCfg.autoSync) return false;
      /* Full two-way sync: any logged-in role (admin/party/viewer) may
         push; the merge engine below keeps every device safe. Never push
         before login, so a fresh device can never overwrite the cloud
         with its empty starter data. */
      if (!nsSessionOn()) return false;
      var p = cloudCfg.provider || 'jsonbin';
      if (p === 'supabase') return nsAdminOn() && !!supabaseLoadSession();
      if (p === 'server') return nsServerReady();
      if (p === 'github') return nsGhReady();
      return !!(cloudCfg.apiKey && cloudCfg.binId);
    } catch(e) { return false; }
  }
  function nsSchedulePush(){
    if (!nsCloudReady()) return;
    /* v1.2.141: દરેક સ્થાનિક ફેરફાર "બાકી" તરીકે નોંધાય — પુશ નિષ્ફળ જાય તો પણ
       એ વાત ન ભૂલાય, અને એપ/નેટવર્ક પાછું આવતાં પોતે મોકલાય. */
    try { nsPendingSet(true); } catch(eP) {}
    if (nsSyncTimer) clearTimeout(nsSyncTimer);
    nsSyncTimer = setTimeout(function(){
      nsSyncTimer = null;
      if (!nsCloudReady()) return;
      /* nsFullPush manages nsSyncBusy itself — pre-setting it here would
         make the push refuse to run. */
      try { Promise.resolve(nsFullPush()).then(function(){}, function(){}); } catch(e) {}
    }, 350);
  }
  if (typeof LedgerEvents !== 'undefined' && LedgerEvents && typeof LedgerEvents.on === 'function') {
    LedgerEvents.on('data:changed', function(){
      /* Fires for local edits AND for data applied from the cloud. Cloud
         applies mark the persist that follows them (nsInCloudPersist), so
         a pull never counts as a local change and never echoes back —
         while a real edit made right after a pull still pushes. */
      try { if (window.aymUpdateSimpleBackupStatus) window.aymUpdateSimpleBackupStatus(); } catch(e) {}
      if (nsInCloudPersist) return;
      nsLastChangeTs = Date.now();
      nsSchedulePush();
    });
  }
  /* A cloud pull/restore applies remote data and then fires data:changed via
     persistAll — hold auto-push briefly after any apply so a freshly pulled
     copy is never echoed straight back to the cloud. */
  try {
    if (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.cloud && typeof LedgerFeatures.cloud.applyCloudData === 'function' && !LedgerFeatures.cloud.applyCloudData.__nsWrapped) {
      var nsOrigApply = LedgerFeatures.cloud.applyCloudData;
      var nsWrappedApply = function(data){
        /* Keep the isolation at the apply boundary too: older provider
           helpers and restore callers can reach this wrapper directly. */
        if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) return false;
        nsSuppressUntil = Date.now() + 10000;
        nsCloudPersistPending = true;
        var nsApplyResult = nsOrigApply.apply(this, arguments);
        /* Cashbook-style accounts: the built-in cloud payload has no users or
           messages, so restore them here when a newer payload carries them —
           logins created on one device then work on every device. */
        try {
          if (data && Array.isArray(data.users) && data.users.length) users = data.users;
          if (data && Array.isArray(data.messages)) messages = data.messages;
        } catch(e) {}
        /* "આ સમય પહેલાંનાં ચિહ્ન માફ" — પહેલાં એ લાગુ કરો, પછી જ બાકીનાં ચિહ્ન ભેગાં કરો. */
        try { if (data && data.deletedClearedAt && typeof window.aymTombApplyCleared === 'function') window.aymTombApplyCleared(data.deletedClearedAt); } catch(e) {}
        try { if (data && data.deleted && typeof data.deleted === 'object' && typeof window.aymTombMerge === 'function') window.aymTombMerge(data.deleted); } catch(e) {}
        return nsApplyResult;
      };
      nsWrappedApply.__nsWrapped = true;
      LedgerFeatures.cloud.applyCloudData = nsWrappedApply;
    }
  } catch(e) {}
  /* Mark the persistAll that belongs to a cloud apply, so data:changed can
     tell "data arrived from the cloud" apart from a real local edit — even
     when the edit happens a second after a pull. */
  try {
    if (typeof window.persistAll === 'function' && !window.persistAll.__nsWrapped) {
      var nsOrigPersist = window.persistAll;
      var nsWrappedPersist = function(){
        var prevInCloud = nsInCloudPersist;
        nsInCloudPersist = nsCloudPersistPending;
        window.__nsInCloudPersist = nsInCloudPersist;
        nsCloudPersistPending = false;
        /* A local edit gets its "last changed" stamp here, where we already know
           this write did not just arrive from the cloud. */
        try { if (!nsInCloudPersist && typeof window.aymStampUpdatedScan === 'function') window.aymStampUpdatedScan(); } catch(e) {}
        try { return nsOrigPersist.apply(this, arguments); }
        finally { nsInCloudPersist = prevInCloud; window.__nsInCloudPersist = prevInCloud; }
      };
      nsWrappedPersist.__nsWrapped = true;
      window.persistAll = nsWrappedPersist;
    }
  } catch(e) {}
  /* JSONBin has no realtime channel, so poll for newer cloud data. A pull is
     made only when the cloud copy is strictly newer than the last sync here
     and this device has had no local change in the last 20 seconds, so a
     pull can never overwrite fresh unsynced edits on this device. */
  function nsCloudEnabled(){
    try {
      if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) return false;
      if (typeof cloudCfg === 'undefined' || !cloudCfg || !cloudCfg.autoSync) return false;
      var p = cloudCfg.provider || 'jsonbin';
       if (p === 'supabase') return !!(cloudCfg.supabaseUrl && cloudCfg.supabaseAnonKey && supabaseLoadSession());
      if (p === 'server') return nsServerReady();
      if (p === 'github') return nsGhReady();
      return !!(cloudCfg.apiKey && cloudCfg.binId);
    } catch(e) { return false; }
  }
  function nsAdminOn(){ try { return typeof isAdmin === 'function' && isAdmin(); } catch(e) { return false; } }
  /* A pull is read-only, so it must not wait for the Auto Sync switch: a brand-new
     phone or a reinstalled laptop has the cloud coordinates (Join link, or the same
     GitHub repo + token) but no settings yet, and it is exactly there that the
     accounts and the latest ledger have to arrive before the first login. */
  function nsCloudPullReady(){
    try { return nsCloudConfigured(); } catch(e) { return false; }
  }
  /* Sync user accounts + messages too (Cashbook-style: an admin creates a
     party login once and it works on the party's own phone). The built-in
     payload builder is wrapped, not edited. */
  try {
    if (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.cloud && typeof LedgerFeatures.cloud.getCloudDataPayload === 'function' && !LedgerFeatures.cloud.getCloudDataPayload.__nsWrapped) {
      var nsOrigPayload = LedgerFeatures.cloud.getCloudDataPayload;
      var nsWrappedPayload = function(){
        var d = nsOrigPayload.apply(this, arguments);
        try { if (d && typeof users !== 'undefined' && Array.isArray(users)) d.users = users; } catch(e) {}
        try { if (d && typeof messages !== 'undefined' && Array.isArray(messages)) d.messages = messages; } catch(e) {}
        try { if (d) d.deleted = (window.AYM_TOMB && typeof window.AYM_TOMB === 'object') ? window.AYM_TOMB : {}; } catch(e) {}
        /* ક્લાઉડ પર "માફ" થયેલા સમય પણ જાય — બીજી ડિવાઇસ એ પ્રમાણે પોતાનાં ચિહ્ન કાઢે. */
        try { if (d && typeof window.aymTombClearedMap === 'function') d.deletedClearedAt = window.aymTombClearedMap(); } catch(e) {}
        return d;
      };
      nsWrappedPayload.__nsWrapped = true;
      LedgerFeatures.cloud.getCloudDataPayload = nsWrappedPayload;
    }
  } catch(e) {}
  function nsNoteSynced(){
    try {
      cloudCfg.lastSync = new Date().toISOString();
      cloudCfg.lastSyncTs = Date.now();
      if (typeof saveCloudConfig === 'function') saveCloudConfig(cloudCfg);
      /* any cloud that answers — push or pull — retires the warning strip */
      nsClearCloudAttention();
    } catch(e) {}
  }
  function nsRefreshAfterPull(){
    try { if (typeof applyLogo === 'function') applyLogo(); } catch(e) {}
    try { if (typeof populatePartyList === 'function') populatePartyList(); } catch(e) {}
    try { if (typeof refreshAllSelects === 'function') refreshAllSelects(); } catch(e) {}
    try { if (typeof refreshEntryViews === 'function') refreshEntryViews(); } catch(e) {}
    try { if (typeof renderSidebarModules === 'function') renderSidebarModules(); } catch(e) {}
    try { nsRenderMemberFee(); } catch(e) {}
    nsSetPill('synced');
  }
  /* The built-in pull refuses non-admin sessions, so party/viewer devices
     (and the login screen itself, so accounts arrive before first login)
     apply the fetched record directly. Same guards, same apply function. */
  /* Cashbook-style sign-in: if the account is not on this device yet, fetch
     the accounts from the cloud on the spot (any provider), then the login
     wrapper retries once — a created admin can sign in on any device. */
  async function nsLoginCloudPull(){
    if (nsSyncBusy || !nsCloudPullReady()) return false;
    if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) return false;
    nsSyncBusy = true;
    var okDone = false;
    try {
      var p = cloudCfg.provider || 'jsonbin';
      var rec = null;
      if (p === 'github') {
        var g = await nsGhGetRecord();
        if (g) rec = g.record;
      } else if (p === 'server') {
        var sc = nsServerCfg();
        var sr = await fetch(sc.url + '/api/data/' + encodeURIComponent(sc.key), { headers: { 'X-Access-Key': sc.token } });
        if (sr.ok) { var sj = await sr.json(); rec = sj && sj.record; }
      } else if (p === 'supabase') {
        var srow = await supabaseFetchRow();
        if (srow && srow.data) rec = srow.data;
      } else {
        var jr = await fetch('https://api.jsonbin.io/v3/b/' + cloudCfg.binId + '/latest', { headers: { 'X-Master-Key': cloudCfg.apiKey } });
        if (jr.ok) { var jj = await jr.json(); rec = jj && jj.record; }
      }
      if (rec) okDone = await nsMergeApply(rec);
    } catch(e) {}
    nsSyncBusy = false;
    return okDone;
  }
  /* ================= Full two-way Auto Sync (all roles) =================
     Every device now pushes AND pulls. Safety comes from a three-way
     merge: local data, cloud data, and the last-synced snapshot (base)
     are compared record by record (each record has an id):
       - a record created on this device is added to the cloud copy;
       - a record created elsewhere is added here;
       - an edit wins on the side that changed since base (newer
         timestamp if both changed);
       - a record deleted on one side stays deleted on the other.
     So a party phone carrying yesterday's data can never erase the
     admin's new entries, and the admin's deletions never resurrect. */
  function nsBaseKey(){
    /* સિંક-કી બદલાય તો જૂનો બેઝ લાગુ ન પડે — નહીં તો ખોટી Delete થઈ શકે */
    try {
      var p = (cloudCfg && (cloudCfg.provider || 'jsonbin')) || 'jsonbin';
      var k = p === 'server' ? JSON.stringify([String(cloudCfg.serverUrl || '').replace(/\/+$/, ''), cloudCfg.serverSyncKey || 'default'])
            : p === 'supabase' ? JSON.stringify([String(cloudCfg.supabaseUrl || '').replace(/\/+$/, ''), cloudCfg.supabaseOrganizationId || 'default', (nsSyncKeyResolved || cloudCfg.supabaseSyncKey || 'main')])
            : p === 'github' ? JSON.stringify([cloudCfg.ghOwner || '', cloudCfg.ghRepo || '', cloudCfg.ghBranch || 'main', cloudCfg.ghPath || 'ledger-data.json'])
            : (cloudCfg.binId || 'default');
      return 'fm_cloud_base_v1:' + p + ':' + k;
    } catch(e) { return 'fm_cloud_base_v1'; }
  }
  var nsBase = null, nsBaseLoadedKey = '';
  function nsBaseLoad(){
    var key = nsBaseKey();
    if (key === nsBaseLoadedKey && nsBase !== null) return nsBase;
    try { nsBase = JSON.parse(localStorage.getItem(key) || 'null'); } catch(e) { nsBase = null; }
    nsBaseLoadedKey = key;
    return nsBase;
  }
  if (nsBaseLoad()) { try { window.__aymSyncSeen = true; } catch(e) {} }
  function nsBaseSave(d){
    nsBase = d;
    try { localStorage.setItem(nsBaseKey(), JSON.stringify(d)); } catch(e) {}
  }
  function nsFingerprint(d){
    if (!d || typeof d !== 'object') return '';
    function canonical(value, root){
      if (Array.isArray(value)) return value.map(function(item){ return canonical(item, false); });
      if (value && typeof value === 'object') {
        var out = {};
        Object.keys(value).sort().forEach(function(key){
          if (root && key === '_meta') return;
          out[key] = canonical(value[key], false);
        });
        return out;
      }
      return value;
    }
    return JSON.stringify(canonical(d, true));
  }
  var NS_MERGE_ARRAY_KEYS = ['entries', 'parties', 'categories', 'users', 'messages', 'moduleRecords', 'customModules', 'loanForms', 'guarantorChangeForms'];
  function nsRecKey(r){ return (r && r.id != null && r.id !== '') ? 'id:' + r.id : 'json:' + JSON.stringify(r); }
  function nsRecTs(r){
    if (!r) return 0;
    var t = Date.parse(r.updatedAt || r.timestamp || r.acceptedAt || r.submittedAt || r.createdAt || r.modifiedAt || '');
    return isNaN(t) ? 0 : t;
  }
  function nsTombMap(){ try { return (window.AYM_TOMB && typeof window.AYM_TOMB === 'object') ? window.AYM_TOMB : {}; } catch(e) { return {}; } }
  function nsTombTs(kind, id){
    if (id == null || id === '') return 0;
    var t = Number(nsTombMap()[kind + ':' + id]) || 0;
    return t > 0 ? t : 0;
  }
  /* સ્પષ્ટ ડિલીટ-ચિહ્ન (tombstone) સાથે મર્જ:
 પહેલાં "ક્લાઉડમાં નથી = કોઈએ ડિલીટ કર્યું" એમ ધારી લેવાતું. બે ફોન એકસાથે
 મોકલે ત્યારે એક ફોનનો નવો રેકોર્ડ ક્લાઉડ પરથી ઊડી જતો અને પછી બીજા ફોનમાં
     "ડિલીટ થયો" ગણાઈને કાયમ માટે ખોવાઈ જતો. હવે ગેરહાજરી = રાખો (union);
 ડિલીટ ફક્ત ત્યારે જ જ્યારે ખરેખર ડિલીટ થયાનું ચિહ્ન હોય. */
  function nsLoanDeleted(kind, row){
    if (!row || !window.AYMLoanStore || typeof window.AYMLoanStore.deletionFlag !== 'function') return false;
    if (kind === 'entries' && !(row.loanFormId || row.linkedRecordId || row.cloudFormId || row.loanType || row.linkedType === 'module_given')) return false;
    if (kind === 'guarantorChangeForms') return row.voided === true || row.voided === 'true' || row.deleted === true || row.deleted === 'true' || row.isDeleted === true || row.isDeleted === 'true' || !!row.deletedAt || ['void','voided','deleted'].indexOf(String(row.status || '').trim().toLowerCase()) >= 0;
    return (kind === 'loanForms' || kind === 'moduleRecords' || kind === 'entries') && window.AYMLoanStore.deletionFlag(row);
  }
  function nsMergeArrays(kind, L, C, B){
    var lm = {}, cm = {}, bm = {};
    (L || []).forEach(function(r){ var k = nsRecKey(r); if (!(k in lm)) lm[k] = r; });
    (C || []).forEach(function(r){ var k = nsRecKey(r); if (!(k in cm)) cm[k] = r; });
    (B || []).forEach(function(r){ var k = nsRecKey(r); if (!(k in bm)) bm[k] = r; });
    var out = [], seen = {};
    Object.keys(lm).concat(Object.keys(cm)).forEach(function(k){
      if (seen[k]) return;
      seen[k] = 1;
      var l = lm[k], c = cm[k], b = bm[k];
      var rid = (l && l.id != null) ? l.id : (c && c.id);
      var dts = nsTombTs(kind, rid);
      if (dts) {
        var rts = Math.max(nsRecTs(l), nsRecTs(c), nsRecTs(b));
        if (dts >= rts) return; /* પછી ડિલીટ થયું — બંને બાજુથી કાઢો */
      }
      if (l && c) {
        if (nsLoanDeleted(kind, l) !== nsLoanDeleted(kind, c)) { out.push(nsLoanDeleted(kind, l) ? l : c); return; }
        var ls = JSON.stringify(l), cs = JSON.stringify(c), bs = b ? JSON.stringify(b) : null;
        if (ls === cs) out.push(l);
        else if (bs !== null && ls === bs) out.push(c);
        else if (bs !== null && cs === bs) out.push(l);
        else {
          /* લોન ફોર્મ: નિર્ણય (Accepted/Rejected) સામે જૂની 'Pending' નકલ કદી જીતે નહીં.
 જૂના વર્ઝન વાળો ફોન પોતાની Pending નકલ મોકલે તો પણ નિર્ણય ટકે.
 પાર્ટી ફરી અરજી કરે (નવો updatedAt સાથે Pending) તો Pending જ જીતે. */
          if (kind === 'loanForms') {
            var L = l || {}, C = c || {};
            var dec = { accepted: 1, rejected: 1 }, open = { pending: 1, draft: 1 };
            var lDec = !!dec[L.status], cDec = !!dec[C.status];
            var lOpen = !!open[L.status], cOpen = !!open[C.status];
            var lt0 = nsRecTs(L), ct0 = nsRecTs(C);
            if (lDec && cOpen) { out.push(ct0 > lt0 + 5000 ? C : L); return; }
            if (cDec && lOpen) { out.push(lt0 > ct0 + 5000 ? L : C); return; }
          }
          var lt = nsRecTs(l), ct = nsRecTs(c);
          var winner = lt > ct ? l : c;
          if (kind === 'parties' && l && c) {
            var localEmail = String(l.email || '').trim();
            var cloudEmail = String(c.email || '').trim();
            /* A newly entered Party email is an explicit local edit. If an older
               cloud row has a later/malformed updatedAt, timestamp arbitration
               must not silently discard that email. Preserve the winner's other
               fields, but carry the non-empty email into the record being pushed. */
            if (localEmail && !cloudEmail && winner !== l) {
              winner = Object.assign({}, winner, { email: localEmail });
            }
            /* Conversely, don't let a stale local copy erase an email already
               registered in the canonical cloud ledger. */
            if (!localEmail && cloudEmail && winner === l) {
              winner = Object.assign({}, l, {
                email: cloudEmail,
                fatherName: l.fatherName || c.fatherName || '',
                guardianName: l.guardianName || c.guardianName || '',
                address: l.address || c.address || '',
                occupation: l.occupation || c.occupation || '',
                registeredAt: l.registeredAt || c.registeredAt || ''
              });
            }
          }
          out.push(winner);
        }
      } else if (l && !c) {
        out.push(l); /* ફક્ત અહીં છે → રાખો (ક્લાઉડ પર હજી પહોંચ્યું નથી) */
      } else if (!l && c) {
        out.push(c); /* ફક્ત ક્લાઉડ પર છે → આ ફોન પર લાવો */
      }
    });
    return out;
  }
  function nsMerge3(local, cloud, base){
    if (!cloud || typeof cloud !== 'object') return local;
    /* "આ સમય પહેલાંનાં ચિહ્ન માફ" — ત્રણેય બાજુમાંથી સૌથી મોટો સમય લો. આ પહેલાં
       લાગુ થવું જોઈએ, નહીં તો ક્લાઉડનાં જૂનાં ચિહ્ન ફરી આ ડિવાઇસમાં આવી જાય. */
    var nsCleared = {};
    [local, cloud, base].forEach(function(src){
      var map = src && typeof src === 'object' ? src.deletedClearedAt : null;
      if (!map || typeof map !== 'object') return;
      Object.keys(map).forEach(function(kind){
        var ts = Number(map[kind]) || 0;
        if (ts > (nsCleared[kind] || 0)) nsCleared[kind] = ts;
      });
    });
    try {
      if (typeof window.aymTombClearedMap === 'function') {
        var nsMine = window.aymTombClearedMap();
        Object.keys(nsMine).forEach(function(kind){ if ((nsMine[kind] || 0) > (nsCleared[kind] || 0)) nsCleared[kind] = nsMine[kind]; });
      }
      if (typeof window.aymTombApplyCleared === 'function') window.aymTombApplyCleared(nsCleared);
    } catch(e) {}
    /* ક્લાઉડ પરથી આવેલાં ડિલીટ-ચિહ્ન પહેલાં ભેગાં કરો — નહીં તો આ જ મર્જમાં
 બીજા ફોને ડિલીટ કરેલો રેકોર્ડ પાછો ઊભો થઈ જાય. */
    try {
      if (cloud.deleted && typeof cloud.deleted === 'object' && typeof window.aymTombMerge === 'function') window.aymTombMerge(cloud.deleted);
      if (base && base.deleted && typeof base.deleted === 'object' && typeof window.aymTombMerge === 'function') window.aymTombMerge(base.deleted);
    } catch(e) {}
    var out = {}, keys = {};
    Object.keys(local || {}).concat(Object.keys(cloud || {})).forEach(function(k){ keys[k] = 1; });
    if (base && Array.isArray(base.loanTombstones)) keys.loanTombstones = 1;
    Object.keys(keys).forEach(function(k){
      if (k === '_meta') return;
      var l = local ? local[k] : undefined, c = cloud ? cloud[k] : undefined, b = base ? base[k] : undefined;
      if (k === 'loanTombstones') {
        var lt = (Array.isArray(l) ? l : []).concat(Array.isArray(c) ? c : [], Array.isArray(b) ? b : []);
        out[k] = window.AYMLoanStore && typeof window.AYMLoanStore.pruneTombstones === 'function' ? window.AYMLoanStore.pruneTombstones(lt) : lt;
      }
      else if (k === 'deleted') {
        var dm = {};
        [b, l, c].forEach(function(src){
          if (!src || typeof src !== 'object') return;
          Object.keys(src).forEach(function(kk){ dm[kk] = Math.max(dm[kk] || 0, Number(src[kk]) || 0); });
        });
        /* માફ થયેલાં ચિહ્ન ક્લાઉડ પર પાછાં ન જાય. */
        Object.keys(dm).forEach(function(kk){
          if ((Number(dm[kk]) || 0) <= (nsCleared[String(kk).split(':')[0]] || 0)) delete dm[kk];
        });
        out.deleted = dm;
      }
      else if (NS_MERGE_ARRAY_KEYS.indexOf(k) >= 0 && (Array.isArray(l) || Array.isArray(c))) out[k] = nsMergeArrays(k, l || [], c || [], b || []);
      else if (c !== undefined) out[k] = c; /* settings/plans/terms: cloud (admin) copy wins */
      else out[k] = l;
    });
    if (Object.keys(nsCleared).length) out.deletedClearedAt = nsCleared;
    if (window.AYMLoanStore && typeof window.AYMLoanStore.sanitizeLoanData === 'function') {
      var clean = window.AYMLoanStore.sanitizeLoanData(out);
      Object.keys(clean).forEach(function (k) { if (Object.prototype.hasOwnProperty.call(out, k) || k === 'loanTombstones') out[k] = clean[k]; });
    }
    out._meta = { version: '4.0', exportedAt: new Date().toISOString(), recordCount: (out.entries || []).length };
    return out;
  }
  function nsApplyDataLocal(data){
    /* A pull may have started before Party login and finish afterwards. Check
       at apply time as well as at fetch time so that late response cannot
       overwrite the authenticated Party projection. */
    if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) return false;
    nsCloudPersistPending = true; /* mark the following persist as cloud-applied: no echo push */
    var applied = false;
    try {
      if (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.cloud && typeof LedgerFeatures.cloud.applyCloudData === 'function')
        applied = LedgerFeatures.cloud.applyCloudData(data);
    } catch(e) {}
    if (applied) {
      /* રીસાયકલ બિન માટે: આ પર્સિસ્ટ ક્લાઉડમાંથી આવેલા ડેટાનો છે. */
      window.__aymCloudApply = true;
      try { if (typeof persistAll === 'function') persistAll(); } catch(e) {}
      window.__aymCloudApply = false;
      nsRefreshAfterPull();
    }
    return applied;
  }
  /* Merge a fetched cloud record into this device (used by every pull). */
  async function nsMergeApply(rec){
    try {
      if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) return false;
      if (!rec || typeof rec !== 'object') return false;
      var local = (typeof getCloudDataPayload === 'function') ? getCloudDataPayload() : null;
      var merged = local ? nsMerge3(local, rec, nsBase) : rec;
      if (local && nsFingerprint(merged) !== nsFingerprint(local)) {
        if (!nsApplyDataLocal(merged)) return false;
      }
      /* Base must be the last CLOUD state, not the merged local state:
         records kept only locally are "new here" for the next merge and
         must not look like "deleted by the cloud". */
      nsBaseSave(rec);
      nsNoteSynced();
      try { window.__aymSyncSeen = true; } catch(e) {}
      return true;
    } catch(e) { return false; }
  }
  async function nsFetchCloudRecord(){
    /* This helper is exported for targeted Admin tools too. Keep the Party
       boundary here, not only in the higher-level pull functions. */
    if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) throw new Error('Party portal sync stopped');
    try {
      var p = cloudCfg.provider || 'jsonbin';
      if (p === 'github') {
        var g = await nsGhGetRecord();
        if (!g || !g.record) return null;
        var gm = g.record._meta || {};
        return { record: g.record, sha: g.sha || '', ts: Date.parse(gm.exportedAt || gm.pushedAt || '') || 0 };
      }
      if (p === 'server') {
        var sc = nsServerCfg();
        var sr = await fetch(sc.url + '/api/data/' + encodeURIComponent(sc.key), { headers: { 'X-Access-Key': sc.token } });
        if (sr.status === 404) return null;
        if (!sr.ok) throw new Error('Server HTTP ' + sr.status);
        var sj = await sr.json();
        if (!sj || !sj.record) return null;
        return { record: sj.record, updatedAt: sj.updatedAt || null, ts: Date.parse(sj.updatedAt || '') || 0 };
      }
      if (p === 'supabase') {
        var srow = await supabaseFetchRow();
        if (!srow || !srow.data) return null;
        return { record: srow.data, updatedAt: srow.updated_at, ts: Date.parse(srow.updated_at || '') || 0 };
      }
      var jr = await fetch('https://api.jsonbin.io/v3/b/' + cloudCfg.binId + '/latest', { headers: { 'X-Master-Key': cloudCfg.apiKey } });
      if (jr.status === 404) return null;
      if (!jr.ok) throw new Error('JSONBin HTTP ' + jr.status);
      var jj = await jr.json();
      var rec = jj && jj.record;
      if (!rec) return null;
      var jm = rec._meta || {};
      return { record: rec, ts: Date.parse(jm.exportedAt || jm.pushedAt || '') || 0 };
    } finally {
      /* Do not hand a response to a caller if Party login won the race while
         the request was in flight. The request itself cannot be recalled. */
      if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) throw new Error('Party portal sync stopped');
    }
  }
  async function nsPutCloudRecord(record, sha, expectedUpdatedAt){
    /* Targeted Admin writers use this same boundary. Refuse both a Party-mode
       entry and a write that settles after the portal transition. */
    if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) throw new Error('Party portal sync stopped');
    try {
    var p = cloudCfg.provider || 'jsonbin';
    record._meta = record._meta || {};
    record._meta.pushedAt = new Date().toISOString();
    record._meta.exportedAt = record._meta.pushedAt;
    if (p === 'github') {
      var c = nsGhCfg();
      var encoded = nsB64Encode(JSON.stringify(record));
      var curSha = sha || '', attempt = 0;
      while (attempt < 2) {
        attempt++;
        var body = { message: 'Smart Ledger sync ' + new Date().toISOString(), content: encoded, branch: c.branch };
        if (curSha) body.sha = curSha;
        var r = await fetch(nsGhUrl(c), { method: 'PUT', headers: nsGhHeaders(c), body: JSON.stringify(body) });
        if (r.ok) return true;
        if ((r.status === 409 || r.status === 422) && attempt < 2) {
          var ag = await nsGhGetRecord();
          var conflict = new Error('GitHub Ledger changed; fetch and merge again.');
          conflict.syncConflict = true;
          throw conflict;
        }
        throw new Error('GitHub HTTP ' + r.status);
      }
      throw new Error('GitHub push failed');
    }
    if (p === 'supabase') {
      var sbSaved = await supabaseUpsert(record, expectedUpdatedAt);
      var sbRow = Array.isArray(sbSaved) && sbSaved[0] ? sbSaved[0] : null;
      return { ok: true, casVerified: true, updatedAt: sbRow && sbRow.updated_at ? sbRow.updated_at : null };
    }
    if (p === 'server') {
      var scfg = nsServerCfg();
      var sbody = { record: record };
      if (expectedUpdatedAt !== undefined) sbody.expectedUpdatedAt = expectedUpdatedAt;
      var sresp = await fetch(scfg.url + '/api/data/' + encodeURIComponent(scfg.key), { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Access-Key': scfg.token }, body: JSON.stringify(sbody) });
      if (sresp.status === 409) {
        var srvConflict = new Error('Server Ledger changed; fetch and merge again.');
        srvConflict.syncConflict = true;
        throw srvConflict;
      }
      if (!sresp.ok) throw new Error('Server HTTP ' + sresp.status);
      var sjson = await sresp.json().catch(function(){ return {}; });
      return { ok: true, casVerified: expectedUpdatedAt !== undefined, updatedAt: sjson && sjson.updatedAt || null };
    }
    var jresp = await fetch('https://api.jsonbin.io/v3/b/' + cloudCfg.binId, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Master-Key': cloudCfg.apiKey }, body: JSON.stringify(record) });
    if (!jresp.ok) throw new Error('JSONBin HTTP ' + jresp.status);
    return { ok: true, casVerified: false, updatedAt: null };
    } finally {
      if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) throw new Error('Party portal sync stopped');
    }
  }
  /* Merge-push: fetch fresh cloud data, merge with local changes, apply
      the merged result here, then upload it. Supabase is Admin-only. */
  /* Does this device hold a ledger of its own? Used only to decide whether an
     empty cloud slot may be filled (see nsFullPush). Deliberately counts real
     content, not the starter basket every install arrives with. */
  function nsHasOwnLedger(payload){
    try {
      var p = payload || (typeof getCloudDataPayload === 'function' ? getCloudDataPayload() : null);
      if (!p || typeof p !== 'object') return false;
      /* Real content only: a fresh install already carries seed categories and
         (on some devices) a starter module, so neither can mean that this device
         owns the ledger. */
      var lists = ['entries', 'parties', 'moduleRecords', 'accounts'];
      for (var i = 0; i < lists.length; i++) {
        if (Array.isArray(p[lists[i]]) && p[lists[i]].length) return true;
      }
      return false;
    } catch(e) { return false; }
  }
  async function nsFullPush(force){
    if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) return false;
    if (nsSyncBusy || !nsSessionOn() || (!force && !nsCloudEnabled())) return false;
    if ((cloudCfg.provider || 'jsonbin') === 'supabase' && !nsAdminOn()) return false;
    nsSyncBusy = true;
    var ok = false;
    if (force) { try { setSyncStatus('syncing', 'સિંક થાય છે…'); appendSyncLog('Cloud Sync શરૂ', 'info'); } catch(e) {} }
    try {
      /* એક થી વધુ ફોન (એડમિન + અનેક પાર્ટી) એક જ સમયે મોકલે તો પણ
 કોઈનો ફેરફાર ન ખોવાય: Supabase અને Server માં expectedUpdatedAt CAS
         atomic હોવાથી વધારાના બીજા મોટા download ની જરૂર રહેતી નથી! */
      /* A device with nothing of its own may READ an empty slot, but it must
         never be the one to fill it. The classic damage: a freshly installed
         phone pushes its starter data first, and the real ledger — still on the
         admin's device — then merges into a cloud copy that says "this is the
         ledger". Nothing is lost locally, but every other device inherits the
         empty shape and the admin has to push again to repair it. A device that
         already holds records still fills the slot, which is how the first
         snapshot is meant to be created. */
      var nsSawLedger = false;
      var rounds = 0, merged = null, localLast = null, verified = false, wrote = false;
      while (rounds < 3) {
        rounds++;
        if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) throw new Error('Party portal sync stopped');
        var got = await nsFetchCloudRecord();
        /* Do not merge or publish a Party projection if login completed while
           this Admin sync was waiting for the cloud. */
        if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) throw new Error('Party portal sync stopped');
        if (got && got.record) nsSawLedger = true;
        if (got && got.updatedAt) nsLastKnownCloudUpdatedAt = String(got.updatedAt);
        localLast = getCloudDataPayload();
        merged = nsMerge3(localLast, got ? got.record : null, nsBaseLoad());
        if (nsFingerprint(merged) !== nsFingerprint(localLast)) nsApplyDataLocal(merged);
        /* Nothing of ours to publish — e.g. this device only just bootstrapped the
           cloud ledger on its first login. Skip the write instead of committing an
           identical revision (GitHub keeps every commit and rate-limits hard). */
        if (got && got.record && nsFingerprint(merged) === nsFingerprint(got.record)) {
          verified = true;
          break;
        }
        if (!nsSawLedger && !nsHasOwnLedger(localLast)) {
          /* Empty cloud slot + empty device: nothing to publish, and nothing to
             report as a failure either — there is simply no ledger yet.
             Return here instead of falling through to the success path: nothing was
             written, so there is no base snapshot or "last synced" time to record,
             nothing to broadcast, and an empty ledger must not replace the optional
             GitHub backup. Falling through also retired the notice that the next
             peek raised again — that is what made the strip blink. */
          try { appendSyncLog('ક્લાઉડ પર લેજર નથી અને આ ડિવાઇસ પણ ખાલી છે — પુશ ટાળ્યો', 'info'); } catch(e) {}
          try { nsPendingClear(); } catch(e) {}
          try { nsSetPill('idle'); setSyncStatus('idle', 'ડેટા નથી'); } catch(e) {}
          try { nsNoteEmptyCloud(); } catch(e) {}
          nsSyncBusy = false;
          return true;
        }
        var putRes = null;
        try {
          if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) throw new Error('Party portal sync stopped');
          putRes = await nsPutCloudRecord(merged, got ? got.sha : '', got ? got.updatedAt : null);
          if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) throw new Error('Party portal sync stopped');
        } catch (writeError) {
          if (writeError.syncConflict && rounds < 3) continue;
          throw writeError;
        }
        if (putRes && typeof putRes === 'object' && putRes.casVerified) {
          if (putRes.updatedAt) nsLastKnownCloudUpdatedAt = String(putRes.updatedAt);
          wrote = true;
          verified = true;
          break;
        }
        /* ચકાસણી (JSONBin / GitHub જેવા non-CAS providers માટે): */
        var check = await nsFetchCloudRecord();
        if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) throw new Error('Party portal sync stopped');
        if (!check || !check.record) throw new Error('Cloudમાં લખ્યા પછી સેવ થયું એ ચકાસી શકાઈ નથી. ફરી પ્રયાસ કરો.');
        if (check && check.record && nsFingerprint(check.record) !== nsFingerprint(merged)) {
          try { await new Promise(function(r){ setTimeout(r, 350); }); } catch(e) {}
          if (rounds >= 3) throw new Error('બીજા ડિવાઇસના ફેરફાર સાથે વારંવાર ટકરાવ થયો. થોડા સમય પછી ફરી Sync કરો.');
          continue;
        }
        if (check && check.updatedAt) nsLastKnownCloudUpdatedAt = String(check.updatedAt);
        wrote = true;
        verified = true;
        break;
      }
      if (!verified) throw new Error('Cloud Sync પૂર્ણ થયાની ખાતરી થઈ નથી. ફરી પ્રયાસ કરો.');
      if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) throw new Error('Party portal sync stopped');
      nsBaseSave(merged);
      nsNoteSynced();
      try { if (window.aymBroadcastLiveSync) window.aymBroadcastLiveSync('admin_push'); } catch(e) {}
      try { if (window.aymUpdateSimpleBackupStatus) window.aymUpdateSimpleBackupStatus(); } catch(e) {}
      try { nsSetPill('synced'); } catch(e) {}
      try { setSyncStatus('synced', 'સિંક થયું'); if (force) appendSyncLog('Cloud Sync OK', 'ok'); } catch(e) {}
      try { window.__aymSyncSeen = true; } catch(e) {}
      if ((cloudCfg.provider || 'jsonbin') === 'supabase' && cloudCfg.githubBackupEnabled && typeof window.aymGitHubBackup === 'function') {
        try {
          await window.aymGitHubBackup(merged);
          cloudCfg.lastGitHubBackupError = '';
          try { appendSyncLog('GitHub backup OK', 'ok'); } catch(e) {}
        } catch(backupError) {
          cloudCfg.lastGitHubBackupError = String(backupError && backupError.message || 'GitHub backup failed');
          try { saveCloudConfig(cloudCfg); } catch(e) {}
          try { appendSyncLog('Supabase synced; GitHub backup failed: ' + backupError.message, 'err'); } catch(e) {}
          try { setSyncStatus('synced', 'Supabase સિંક થયું; GitHub backupમાં ભૂલ'); } catch(e) {}
          try { showToast('✅ Supabase Sync થયું; ⚠️ GitHub backup નિષ્ફળ'); } catch(e) {}
        }
      }
      if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) throw new Error('Party portal sync stopped');
      if (force && (cloudCfg.provider || 'jsonbin') !== 'supabase') { try { showToast('✅ Cloud Sync થયું'); } catch(e) {} }
      ok = true;
      /* v1.2.141: આ પુશ સફળ — હવે બાકી કંઈ નથી. */
      try { nsPendingClear(); } catch(eOk) {}
      /* v1.2.211: હિસાબ ખરેખર ક્લાઉડમાં લખાયો (wrote) તો જ સૂચના — કંઈ ન બદલાયેલું
         verify-પુશ ચૂપ રહે, એટલે 60-સેકન્ડ auto sync દર મિનિટે નોટિફિકેશન પાઠવતું નથી.
         એન્ટ્રી એડ કે સુધારો સેવ થાય ત્યારે registry window.aymLastLedgerOp નોંધી રાખે છે,
         એટલે ફોનની સૂચના કહી શકે કે નવી એન્ટ્રી ઉમેરાઈ કે સુધારો થયો (આંકડા ક્યારેય નહીં);
         બીજા બધા ફેરફારો માટે સાદું 'ledger' જાય. સેવ-કરનાર ડિવાઇસ પોતે શાંત રહે છે
         (પોતાનો endpoint DB માં બહાર રહે છે), એ જ એકાઉન્ટનાં બીજાં ડિવાઇસ અને
         પાર્ટીનાં ડિવાઇસ સૂચના પામે છે. */
      try {
        if (wrote && (cloudCfg.provider || 'jsonbin') === 'supabase' && window.aymPushNotify && typeof window.aymPushNotify.send === 'function') {
          var nsLedgerOp = String(window.aymLastLedgerOp || '');
          window.aymLastLedgerOp = '';
          window.aymPushNotify.send(nsLedgerOp === 'add' ? 'ledger_add' : nsLedgerOp === 'edit' ? 'ledger_edit' : 'ledger');
        }
      } catch (eLedger) {}
    } catch(e) {
      /* Party login cancels an older Admin sync quietly; it is not an error
         on the Party dashboard and must not arm another generic push. */
      if (typeof nsPartyPortalOn !== 'function' || !nsPartyPortalOn()) {
        try { nsSetPill('error'); } catch(e2) {}
        try {
          var syncErrorText = String(e && e.message || 'અજાણી ભૂલ');
          setSyncStatus('error', 'નિષ્ફળ');
          if (force) {
            appendSyncLog('Cloud Sync ભૂલ: ' + syncErrorText, 'err');
            showToast('❌ ' + syncErrorText);
          } else nsRecordBackgroundSyncError('Cloud Sync', e);
        } catch(e2) {}
      }
    }
    nsSyncBusy = false;
    /* v1.2.141: નિષ્ફળ જાય તો પણ ફેરફાર ફોનમાં સલામત છે — હવે એ વાત યાદ રહે,
       પટ્ટી પર દેખાય, અને થોડી વારે પોતે ફરી પ્રયાસ થાય. */
    if (!ok && nsSessionOn()) {
      try { if (typeof nsPartyPortalOn !== 'function' || !nsPartyPortalOn()) { nsPendingSet(true); nsPushRetrySchedule(); } } catch(ePend) {}
    }
    /* ડિલીટ કરેલી પાર્ટી ક્લાઉડમાંથી પૂરી સાફ કરો — સિંક પૂરો થયા પછી જ. */
    if (ok && (cloudCfg.provider || 'jsonbin') === 'supabase' && typeof window.aymPurgeDeletedParties === 'function') {
      try { window.aymPurgeDeletedParties({ silent: true, merged: merged }); } catch(e) {}
    }
    return ok;
  }

  /* A Party email is OTP identity data, so do not depend on generic three-way
     merge arbitration to persist this one field. Read the canonical snapshot,
     update only the matching Party email, CAS-write the full snapshot, then
     read it back. This preserves concurrent ledger fields and cannot report
     success unless the exact Party email is present in Supabase. */
  async function nsSavePartyEmail(partyId, email){
    if ((cloudCfg.provider || 'jsonbin') !== 'supabase' || !nsSessionOn() || !nsAdminOn())
      throw new Error('Supabase Admin cloud session is required.');
    var normalizedEmail = String(email || '').trim().toLowerCase();
    var wait = 0;
    while (nsSyncBusy && wait < 50) {
      await new Promise(function(resolve){ setTimeout(resolve, 100); });
      wait++;
    }
    if (nsSyncBusy) throw new Error('Another cloud sync is still running; try again shortly.');
    nsSyncBusy = true;
    try {
      for (var attempt = 0; attempt < 3; attempt++) {
        var current = await nsFetchCloudRecord();
        if (!current || !current.record || !Array.isArray(current.record.parties))
          throw new Error('No Party ledger was found in the Supabase snapshot.');
        var record = JSON.parse(JSON.stringify(current.record));
        var party = record.parties.find(function(item){ return item && String(item.id) === String(partyId); });
        if (!party) throw new Error('The selected Party ID is not present in the Supabase snapshot.');
        party.email = normalizedEmail;
        party.updatedAt = new Date().toISOString();
        if (Array.isArray(record.users)) record.users.forEach(function(user){
          if (user && user.role === 'party' && String(user.partyId) === String(partyId)) {
            user.email = normalizedEmail;
            user.updatedAt = party.updatedAt;
          }
        });
        try {
          await nsPutCloudRecord(record, '', current.updatedAt);
        } catch (writeError) {
          if (writeError && writeError.syncConflict && attempt < 2) continue;
          throw writeError;
        }
        var verified = await nsFetchCloudRecord();
        var verifiedParty = verified && verified.record && Array.isArray(verified.record.parties)
          ? verified.record.parties.find(function(item){ return item && String(item.id) === String(partyId); })
          : null;
        if (verifiedParty && String(verifiedParty.email || '').trim().toLowerCase() === normalizedEmail) {
          if ((typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) || !nsAdminOn())
            throw new Error('Party portal sync stopped');
          nsBaseSave(verified.record);
          nsNoteSynced();
          try { if (window.aymBroadcastLiveSync) window.aymBroadcastLiveSync('admin_push'); } catch(e) {}
          return true;
        }
        if (attempt < 2) continue;
      }
      throw new Error('Supabase did not confirm the Party email after the write.');
    } finally {
      nsSyncBusy = false;
    }
  }

  /* ---------- "ક્લાઉડ સાથે વાત થઈ નથી" સ્પષ્ટ કહો ----------
 આવા સંજોગોમાં પહેલાં ઍપ ફક્ત pill નો રંગ બદલતું, એટલે "પેજ ખોલ્યો / રીફ્રેશ કર્યું
 પણ તાજું ડેટા ન આવ્યું" નું કારણ કોઈ દેખાતું નહીં. હવે એક પટ્ટી કારણ + રસ્તો
 બંને બતાવે છે. Party ના read-only ડિવાઇસ પર એ દેખાતી નથી (ત્યાં કોઈ Admin
 સાઇન-ઇન હોતું નથી, એ ડિઝાઇન પ્રમાણે યોગ્ય છે). */
  var nsSyncAttention = null;
  function nsSyncAttentionText(state, detail){
    if (state === 'no-session') return '☁️ આ ડિવાઇસ પર Supabase Admin સાઇન-ઇન નથી (OTP નો સમય પૂરો થયો?) — એટલે ઍપ ક્લાઉડ સાથે વાત કરી શકતું નથી. Settings → Cloud Sync માં ફરી જોડો.';
    if (state === 'empty-slot') return '☁️ ક્લાઉડ પર આ Sync name માટે કોઈ Ledger મળ્યું નથી — જે બે ડિવાઇસો પર વાપરો છો ત્યાં એ જ Sync name હોવો જોઈએ.';
    if (state === 'error') return '🔴 છેલ્લો Cloud સિંક નિષ્ફળ' + (detail ? (': ' + detail) : '') + ' — ઇન્ટરનેટ અને Admin સાઇન-ઇન તપાસીને ફરી પ્રયાસ કરો.';
    return '';
  }
  function nsSetCloudAttention(state, detail){
    try {
      if (!nsAdminOn() || window.aymPartyReadOnlyCloud) { nsClearCloudAttention(); return; }
      var message = nsSyncAttentionText(state, detail);
      if (!message) return;
      if (nsSyncAttention && nsSyncAttention.state === state && nsSyncAttention.detail === String(detail || '')) return;
      nsSyncAttention = { state: state, detail: String(detail || '') };
      var oldStrip = document.getElementById('aymSyncAttention');
      if (oldStrip) oldStrip.remove();
      var strip = document.createElement('div');
      strip.id = 'aymSyncAttention';
      strip.className = 'aym-sync-attention';
      strip.setAttribute('role', 'alert');
      var label = document.createElement('span');
      label.className = 'aym-sync-attention__message';
      label.textContent = message;
      var openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'aym-sync-attention__action';
      openBtn.textContent = '⚙️ Cloud Sync ખોલો';
      openBtn.addEventListener('click', function(){ try { if (typeof sidebarAction === 'function') sidebarAction('settings'); } catch(e) {} });
      var retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'aym-sync-attention__action';
      retryBtn.textContent = '🔄 ફરી પ્રયાસ';
      retryBtn.addEventListener('click', function(){
        try { nsSyncAttention = null; nsBootTries = 0; nsBootPullDone = false; strip.remove(); nsBootPull(); } catch(e) {}
      });
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', 'બંધ કરો');
      closeBtn.className = 'aym-sync-attention__dismiss';
      closeBtn.textContent = '✕';
      closeBtn.addEventListener('click', function(){ try { strip.remove(); } catch(e) {} });
      strip.appendChild(label); strip.appendChild(openBtn); strip.appendChild(retryBtn); strip.appendChild(closeBtn);
      document.body.appendChild(strip);
      try { appendSyncLog('ચેતવણી: ' + message, 'err'); } catch(e2) {}
    } catch(e) {}
  }
  function nsClearCloudAttention(){
    try {
      if (nsSyncAttention) nsSyncAttention = null;
      var strip = document.getElementById('aymSyncAttention');
      if (strip) strip.remove();
    } catch(e) {}
  }
  /* The cloud answered, and there is no ledger row. Is that a problem?
     On Supabase the resolver has already looked under every Sync name of this
     organization, so a mismatched name cannot be the reason. If this device holds no
     ledger either, the ledger is simply new (or was just emptied by Global Reset):
     nothing is missing, so nothing is reported. A device that does hold records, and
     every provider whose other names cannot be listed, still gets the warning.
     uploadNext: this device is about to upload its own ledger into the empty row, so
     give that a chance first — if it fails, the next 3.5s peek raises the warning.
     Returns true when the warning applies. */
  function nsNoteEmptyCloud(uploadNext){
    if ((cloudCfg.provider || 'jsonbin') === 'supabase') {
      if (!nsHasOwnLedger()) { nsClearCloudAttention(); return false; }
      if (uploadNext) return false;
    }
    nsSetCloudAttention('empty-slot');
    return true;
  }
  window.aymCloudAttention = function(){ return nsSyncAttention; };
  window.aymCloudAttentionClear = nsClearCloudAttention;

  /* ---------- પેજ ખોલો કે રીફ્રેશ કરો → તરત તાજું ડેટા ----------
 પહેલાં લોડના 900 મિલિસેકન્ડ પછી એક જ વાર pull માટેની કોશિશ થતી, અને એ
     (ક) તે વખતે કોઈ push/pull ચાલતું હોય તો ચૂપચાપ છોડી દેતી (ખ) Auto Sync બંધ
 હોય તો તો થતી જ નહીં. હવે કોશિશ થોડી વાર ચાલુ રહે છે અને read-only pull
     Auto Sync માંગતો નથી — પટ્ટીવાળી કારણવાળી સ્થિતિ સિવાય કંઈ છુપાતું નથી. */
  var nsBootPullDone = false, nsBootTries = 0, nsBootLateQueued = false;
  function nsBootArm(){
    nsBootPullDone = false;
    nsBootTries = 0;
  }
  /* લોગિન-સ્ક્રીનનું આપોઆપ પુલ ક્યારે ચાલે: કોઈ session નહીં, provider સેટ હોય,
     અને ડિવાઇસ Admin ટૅબ પર હોય (જાહેર QR ?login=party એ Party ટૅબ જ). Party પોતાના
     RLS projection પર ચાલે — એટલે Admin ledger ખેંચતું નથી. દર 3.5 સેકન્ડે થતી
     લોગિન-સ્ક્રીન ચકાસણી એ બધા ટૅબ પર ચાલે છે, જેથી Party એકાઉન્ટ ક્યાંય ખોવાય નહીં. */
  function nsLoginScreenPullAllowed(){
    try {
      if (!nsCloudPullReady()) return false;
      if (new URLSearchParams(location.search).get('login') === 'party') return false;
      var form = document.getElementById('loginFormBlock');
      if (form && form.dataset && form.dataset.role === 'party') return false;
      if (window.aymPartyReadOnlyCloud) return false;
      return true;
    } catch(e) { return false; }
  }
  async function nsBootPull(){
    if (nsBootPullDone) return false;
    if (document.hidden) return false;          /* ટૅબ પાછી આવે ત્યારે થશે */
    if (!nsSessionOn()) {
      /* પહેલી વારે — session નથી — તો પણ Admin ટૅબ પર accounts + ledger આવી જાય,
         જેથી "એકાઉન્ટ મળ્યું નથી" ને બદલે નવું ડિવાઇસ તરત લોગીન થઈ શકે. (અગાઉ આ શાખા
         Admin-gate પાછળ હોવાથી ક્યારેય દોડતી નહીં — એટલે જ નવા ડિવાઇસે લૉગિન કાર્ડના
         manual link ઉપર ભરોસો રાખવો પડતો હતો. એ link હવે જોઈએ નથી.) */
      var nsAcctsBefore = 0;
      try { nsAcctsBefore = Array.isArray(users) ? users.length : 0; } catch(e0) {}
      var nsGotLogin = false;
      if (nsLoginScreenPullAllowed()) { try { nsGotLogin = await nsLoginCloudPull(); } catch(e1) {} }
      nsBootPullDone = true;
      if (nsGotLogin) {
        try {
          var nsAcctsNow = Array.isArray(users) ? users.length : 0;
          if (nsAcctsNow > nsAcctsBefore) showToast('☁️ ક્લાઉડથી નવા એકાઉન્ટ લવાયાં — હવે લોગીન કરો');
        } catch(e2) {}
      }
      return false;
    }
    if (!nsAdminOn()) { nsBootPullDone = true; return false; }  /* Party પોતાના projection પોલ પર ચાલે */
    if (nsSyncBusy || nsSyncTimer) {            /* કંઈક ચાલે છે — રદ ન કરીએ, રાહ જોઈએ */
      if (nsBootTries++ < 8) { setTimeout(nsBootPull, 900); return false; }
      nsBootPullDone = true;
      /* 8 કોશિશ પછી પણ (≈7 સેકન્ડ) રસ્તો ખાલી મળ્યો હોય તો એક વાર 60 સેકન્ડ
         પછી ફરી કોશિશ થાય — પેજ ખોલ્યું એટલે તાજું એ વાત ટકે. */
      if (!nsBootLateQueued) {
        nsBootLateQueued = true;
        setTimeout(function(){ try { nsBootArm(); nsBootPull(); } catch(e0){} }, 60000);
      }
      return false;
    }
    if (!nsCloudPullReady()) {
      /* Supabase જોડેલું છે પણ Admin સાઇન-ઇન નથી → એ જ કારણ છે કે ડેટા જૂનો રહે છે. */
      try {
        if ((cloudCfg.provider || 'jsonbin') === 'supabase' && cloudCfg.supabaseUrl && cloudCfg.supabaseAnonKey && !supabaseLoadSession())
          nsSetCloudAttention('no-session');
      } catch(e) {}
      nsBootPullDone = true;
      return false;
    }
    nsBootPullDone = true;
    try { nsEnableAutoSyncOnLogin(); } catch(e) {}
    try { nsFlushPendingPush(700); } catch(eFP) {}
    nsLastPullTs = 0;
    var nsFreshBefore = '';
    try { nsFreshBefore = nsFingerprint(typeof getCloudDataPayload === 'function' ? getCloudDataPayload() : null); } catch(e) {}
    var pulled = false;
    try { pulled = await nsFullPull(true, true); } catch(e) {}
    /* આ pull quiet છે — એટલે ડેટા ખરેખર બદલાયો હોય તો જ એક ટૂંકી ખાતરી આપીએ,
       જેથી "પેજ/એપ ખોલ્યું એટલે તાજું" પર ભરોસો રહે (ખાલી ડિવાઇસ પર ઘોંઘાટ નહીં). */
    try {
      var nsFreshAfter = nsFingerprint(typeof getCloudDataPayload === 'function' ? getCloudDataPayload() : null);
      if (pulled && nsFreshBefore && nsFreshAfter && nsFreshBefore !== nsFreshAfter) {
        showToast('☁️ પેજ ખોલતાં ક્લાઉડનો તાજો ડેટા આવી ગયો');
      }
    } catch(e) {}
    /* આ ડિવાઇસ પાસે હજી ન મોકલેલી એન્ટ્રી હોય તો એ પણ મોકલી દો. */
    try { if (nsCloudReady()) nsSchedulePush(); } catch(e) {}
    return !!pulled;
  }
  /* The Party door has its own way in (a password or an emailed OTP, both handled in
     site/party-*.js, which then reloads the page). By the time it runs, this device
     may already have signs of a Party session — the phone auth, the ledger session or
     the login-door mark — so that is the moment to read the cloud. The boot pull only
     runs while nobody is signed in, and the Party poll compares portal stamps that say
     nothing about the ledger, so without this a member could open yesterday's books. */
  function nsPartyEntering(){
    try {
      if (window.aymPartyReadOnlyCloud) return false;           /* already inside */
      var saved = null;
      try { saved = window.aymPhoneAuthPeek ? window.aymPhoneAuthPeek() : JSON.parse(sessionStorage.getItem('aym_phone_auth_v1') || 'null'); } catch(e) {}
      var phone = !!(saved && saved.portal && saved.access_token);
      return phone && !nsSessionOn();
    } catch(e) { return false; }
  }
  function nsPartyEnterPull(){
    try {
      /* Party entry is an authenticated, scoped RPC restore, never the
         generic Admin-ledger pull. The shared restore promise also joins a
         restore already started by the mobile/Party boot modules. */
      if (!nsPartyEntering()) return false;
      if (!window.AYMPO || typeof window.AYMPO.restorePartyCloud !== 'function') return false;
      return Promise.resolve(window.AYMPO.restorePartyCloud()).then(function(){
        return window.aymPartyReadOnlyCloud === true;
      }, function(){ return false; });
    } catch(e) { return false; }
  }

    window.aymRefreshLatestNow = function(){ try { nsBootArm(); return nsBootPull(); } catch(e) { return false; } };
  /* Admin ટૅબ પર આવ્યું એટલે લોગિન-પહેલાંની ચકાસણી ફરી શરૂ — નવા ડિવાઇસે પહેલી
     કોશિશમાં જ "એકાઉન્ટ મળ્યું નથી" ન સહી કરવી પડે નહીં. બીજું કંઈ છૂપાતું નથી:
     pull read-only જ છે, એટલે session હોય તો પણ નુકસાન નહીં. */
  window.aymArmLoginScreenPull = function(){ try { nsBootArm(); nsBootPull(); } catch(e) {} };

  /* Auto Sync બંધ હોય તોય દર 60 સેકન્ડે એક હળવી ચકાસણી ચાલે — ક્લાઉડમાંથી ડેટા
     લેવાય એ વાંચવું જ છે, અહીંથી કંઈ મોકલાતું નથી (push માટે Auto Sync જ જોઈએ).
     Auto Sync ચાલુ હોય તો એ રસ્તો જ ચાલુ રહે — બે વાર કોશિશ નહીં.               */
  function nsIdlePullAllowed(){
    try {
      if (document.hidden || nsSyncBusy || nsSyncTimer) return false;
      if (!nsSessionOn() || nsCloudEnabled()) return false;   /* the 3.5s peek owns that device */
      return nsCloudPullReady();
    } catch (e) { return false; }
  }
  async function nsIdlePullTick(){
    if (!nsIdlePullAllowed()) return false;
    nsLastPullTs = Date.now();
    if (!await nsPeekCloudNeedsPull()) return false;
    var nsIdleBefore = '', nsIdleAfter = '';
    try { nsIdleBefore = nsFingerprint(typeof getCloudDataPayload === 'function' ? getCloudDataPayload() : null); } catch(e1) {}
    var nsIdlePulled = false;
    try { nsIdlePulled = await nsFullPull(true, true); } catch(e2) {}
    /* pull quiet — ડેટા ખરેખર બદલાયો હોય તો જ એક ટૂંકી ખાતરી. */
    try {
      nsIdleAfter = nsFingerprint(typeof getCloudDataPayload === 'function' ? getCloudDataPayload() : null);
      if (nsIdlePulled && nsIdleBefore && nsIdleAfter && nsIdleBefore !== nsIdleAfter) {
        showToast('\u2601\ufe0f ' + 'ક્લાઉડથી તાજું ડેટા આવી ગયું');
      }
    } catch(e3) {}
    return !!nsIdlePulled;
  }
  setInterval(function(){ nsIdlePullTick(); }, 60000);

  /* Merge-pull: fetch cloud data and merge it in (never a blind replace,
     so unsynced local work survives); local extras are pushed up next. */
  async function nsFullPull(force, quiet){
    if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) return false;
    if (nsSyncBusy || (!force && !nsCloudEnabled())) return false;
    nsSyncBusy = true;
    var ok = false;
    if (force && !quiet) { try { setSyncStatus('syncing', 'ક્લાઉડથી લવાય છે…'); appendSyncLog('Cloud Pull શરૂ', 'info'); } catch(e) {} }
    try {
      var got = await nsFetchCloudRecord();
      /* Login may have completed while this request was in flight. */
      if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) throw new Error('Party portal sync stopped');
      if (got && got.updatedAt) nsLastKnownCloudUpdatedAt = String(got.updatedAt);
      if (got && got.record) {
        ok = await nsMergeApply(got.record);
        try {
          var local2 = getCloudDataPayload();
          if (nsFingerprint(local2) !== nsFingerprint(got.record)) setTimeout(nsSchedulePush, 450);
        } catch(e) {}
        if (!ok) throw new Error('Cloud ડેટા સ્થાનિક Ledgerમાં લાગુ થઈ શક્યો નહીં.');
        try { if (window.aymUpdateSimpleBackupStatus) window.aymUpdateSimpleBackupStatus(); } catch(e) {}
        try { setSyncStatus('synced', 'સિંક થયું'); if (force) appendSyncLog('Cloud Pull OK', 'ok'); } catch(e) {}
        nsClearCloudAttention();
        /* A quiet pull is still a pull the user asked for (a login, a page open):
           when it really brought data, say so — silence reads as "nothing new". A
           routine Auto Sync tick leaves quiet false and stays quiet. */
        if (force) { try { if (!quiet) showToast('✅ Cloudમાંથી મર્જ કરીને લાવ્યું'); } catch(e) {} }
      } else {
        /* ક્લાઉડ પર આ જગ્યાએ કોઈ Ledger નથી. આ ડિવાઇસમાં હિસાબ હોય તો એ ગોઠવણનું
           મિસમેચ છે — પટ્ટી ઉપર આવે છે અને log માં પણ નોંધાય છે. બંને ખાલી હોય તો
           નવું (કે હમણાં રીસેટ થયેલું) લેજર છે — ભૂલ નથી, ફક્ત સ્થિતિ દેખાય છે. */
        nsLastKnownCloudUpdatedAt = '';
        if (nsNoteEmptyCloud(nsCloudReady())) {
          try { appendSyncLog('Cloudમાં આ Sync Key પર Ledger નથી — ગોઠવણ તપાસો', 'err'); } catch(e) {}
        } else {
          try { nsSetPill('idle'); setSyncStatus('idle', 'ડેટા નથી'); } catch(e) {}
        }
        if (force && !quiet) { try { setSyncStatus('idle', 'ડેટા નથી'); showToast('ℹ️ Cloudમાં હજી ડેટા નથી'); } catch(e) {} }
      }
    } catch(e) {
      /* A Party login during the request is a normal cancellation, not a
         sync failure to show on the newly opened dashboard. */
      if (typeof nsPartyPortalOn !== 'function' || !nsPartyPortalOn()) {
        try {
          nsSetPill('error');
          setSyncStatus('error', 'નિષ્ફળ');
          if (force) { appendSyncLog('Cloud Pull ભૂલ: ' + (e.message || 'અજાણી ભૂલ'), 'err'); if (!quiet) showToast('❌ ' + (e.message || 'Cloud Pull નિષ્ફળ')); }
          else nsRecordBackgroundSyncError('Cloud Pull', e);
          nsSetCloudAttention('error', String(e && e.message || ''));
        } catch(e2) {}
      }
    }
    nsSyncBusy = false;
    return ok;
  }
  /* Party joins through a link and logs in → Auto Sync turns itself on.
     An explicit user opt-out (saved with the box unchecked) is respected:
     the latch is only cleared by a provisioning act or a new Save. */
  function nsEnableAutoSyncOnLogin(){
    try {
      if (!nsCloudConfigured()) return;
      if ((cloudCfg.provider || 'jsonbin') === 'supabase' && !nsAdminOn()) return;
      if (typeof cloudCfg === 'undefined' || !cloudCfg || cloudCfg.autoSync) return;
      if (cloudCfg.autoSyncUserOff) return;
      cloudCfg.autoSync = true;
      if (typeof saveCloudConfig === 'function') saveCloudConfig(cloudCfg);
      try { if (typeof updateCloudUI === 'function') updateCloudUI(); } catch(e) {}
      try { showToast('☁️ Auto Sync ચાલુ થયું'); } catch(e) {}
    } catch(e) {}
  }

  var nsLastPullTs = 0;
  var nsLastKnownCloudUpdatedAt = '';
  var nsAdminInboxBooted = false;
  var nsLastAdminInboxAt = '';
  var nsServerSse = null, nsServerSseKey = '', nsServerSsePromise = null;

  function nsEnsureServerSse(){
    try {
      if ((typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) || !nsServerMode() || !nsServerReady() || typeof EventSource !== 'function') {
        if (nsServerSse) { try { nsServerSse.close(); } catch(_) {} nsServerSse = null; }
        nsServerSseKey = '';
        nsServerSsePromise = null;
        return;
      }
      var sc = nsServerCfg();
      var keySig = sc.url + '|' + sc.key + '|' + sc.token;
      if (nsServerSseKey === keySig && (nsServerSse || nsServerSsePromise)) return;
      if (nsServerSse) { try { nsServerSse.close(); } catch(_) {} nsServerSse = null; }
      nsServerSseKey = keySig;
      nsServerSsePromise = fetch(sc.url + '/api/events-ticket/' + encodeURIComponent(sc.key), {
        method: 'POST',
        headers: { 'X-Access-Key': sc.token },
        credentials: 'include',
        cache: 'no-store'
      }).then(function(response){
        if (!response.ok) throw new Error('event_ticket_unavailable');
        return response.json();
      }).then(function(data){
        if (nsServerSseKey !== keySig || !nsServerMode() || !data || !data.ticket) return;
        var stream = new EventSource(sc.url + '/api/events/' + encodeURIComponent(sc.key) + '?ticket=' + encodeURIComponent(data.ticket), { withCredentials: true });
        nsServerSse = stream;
        stream.addEventListener('sync', function(ev){
          try {
            var payload = JSON.parse(ev.data || '{}');
            if (payload.updatedAt && payload.updatedAt === nsLastKnownCloudUpdatedAt) return;
            nsLastPullTs = 0;
            setTimeout(nsAutoPullCheck, 60);
          } catch(_) {}
        });
        stream.onerror = function(){
          if (nsServerSse !== stream) return;
          try { stream.close(); } catch(_) {}
          nsServerSse = null;
          nsServerSseKey = '';
          setTimeout(nsEnsureServerSse, 5000);
        };
      }).catch(function(){
        if (nsServerSseKey === keySig) nsServerSseKey = '';
      }).finally(function(){
        if (nsServerSseKey === keySig) nsServerSsePromise = null;
      });
    } catch(_) {}
  }

  /* ---- Cloud wake-up signal (Supabase Realtime) -------------------------------
     The channel carries one fact only: "a row of this organization changed, ask".
     Nothing is written from it - the data still arrives through the same merge-pull
     path with the same compare-and-swap. If the channel never opens (closed tab,
     blocked websocket, expired token), the 3.5s peek and the 60s idle check are
     still running, so this is a speed-up and never a dependency.
     --------------------------------------------------------------------------- */
  var nsBeatSocket = null, nsBeatActive = null, nsBeatTickTimer = null, nsBeatRef = 0,
    nsBeatJoinRef = 0, nsBeatJoined = false, nsBeatFails = 0, nsBeatNextTryAt = 0,
    nsBeatBadUntil = 0, nsBeatPending = false, nsBeatSeen = '', nsBeatOpens = 0, nsBeatHits = 0;
  var NS_BEAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  function nsBeatPaint() {
    try {
      var el = document.getElementById('cloudRealtimeState');
      if (!el) return false;
      var p = cloudCfg.provider || 'jsonbin';
      el.textContent = 'Supabase Realtime \u00b7 ' + (p !== 'supabase' ? 'off' : window.aymCloudPushStatus());
      return true;
    } catch (e) { return false; }
  }

  function nsBeatCfg() {
    try {
      if ((cloudCfg.provider || 'jsonbin') !== 'supabase') return null;
      if (cloudCfg.realtime !== true) return null;
      if (typeof WebSocket !== 'function') return null;
      if (typeof nsAdminOn === 'function' && !nsAdminOn()) return null;   /* a Party session holds no channel */
      if (typeof supabaseBaseUrl !== 'function' || typeof supabaseLoadSession !== 'function') return null;
      if (Date.now() < nsBeatBadUntil) return null;
      var org = String(cloudCfg.supabaseOrganizationId || '').trim().toLowerCase();
      if (!NS_BEAT_UUID.test(org)) return null;
      var key = String(cloudCfg.supabaseAnonKey || '').trim();
      if (!key) return null;
      var sess = supabaseLoadSession();
      if (!sess || !sess.access_token) return null;
      var base = String(supabaseBaseUrl() || '').replace(/\/+$/, '');
      if (!/^https:\/\//i.test(base)) return null;
      var syncKey = String(cloudCfg.supabaseSyncKey || 'main').trim() || 'main';
      return {
        org: org, syncKey: syncKey, topic: 'realtime:aym_beat_' + org.slice(0, 8),
        ws: base.replace(/^https:/i, 'wss:') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(key) + '&vsn=1.0.0&log_level=warn',
        sig: org + '|' + syncKey + '|' + base
      };
    } catch (e) { return null; }
  }

  function nsBeatSend(topic, event, payload) {
    try {
      if (!nsBeatSocket || nsBeatSocket.readyState !== 1) return false;
      var ref = ++nsBeatRef;
      nsBeatSocket.send(JSON.stringify({ topic: topic, event: event, ref: ref, payload: payload || {} }));
      return ref;
    } catch (e) { return false; }
  }

  function nsBeatClose() {
    try { if (nsBeatTickTimer) { clearInterval(nsBeatTickTimer); nsBeatTickTimer = null; } } catch (e) {}
    var sock = nsBeatSocket;
    nsBeatSocket = null; nsBeatActive = null; nsBeatJoinRef = 0; nsBeatJoined = false;
    try {
      if (sock) { sock.onopen = null; sock.onmessage = null; sock.onerror = null; sock.onclose = null; sock.close(); }
    } catch (e) {}
    try { nsBeatPaint(); } catch (e) {}
  }

  function nsBeatConnect() {
    var c = nsBeatCfg();
    if (!c) { nsBeatClose(); return false; }
    /* one channel per page: the signature makes a repeated call free of charge */
    if (nsBeatSocket && nsBeatActive && nsBeatActive.sig === c.sig) return true;
    if (nsBeatSocket) nsBeatClose();
    if (Date.now() < nsBeatNextTryAt) return false;
    try {
      var sock = new WebSocket(c.ws);
      nsBeatSocket = sock; nsBeatActive = c; nsBeatJoinRef = 0; nsBeatJoined = false;
      sock.onopen = function () {
        nsBeatFails = 0;
        var token = '';
        try { var s = supabaseLoadSession(); token = (s && s.access_token) || ''; } catch (e) {}
        nsBeatJoinRef = nsBeatSend(c.topic, 'phx_join', {
          config: {
            broadcast: { ack: false, self: false },
            presence: { key: '' },
            private: false,
            postgres_changes: [{ event: '*', schema: 'public', table: 'aym_sync_beat', filter: 'organization_id=eq.' + c.org }]
          },
          access_token: token
        });
      };
      sock.onmessage = nsBeatMessage;
      sock.onerror = function () { nsBeatFails++; };
      sock.onclose = function () {
        if (nsBeatSocket !== sock) return;
        nsBeatSocket = null; nsBeatActive = null; nsBeatJoined = false;
        /* backoff: 2s, 4s, 8s ... capped at five minutes; the poll covers the gap */
        nsBeatNextTryAt = Date.now() + Math.min(300000, 2000 * Math.pow(2, Math.min(7, nsBeatFails++)));
        try { nsBeatPaint(); } catch (e) {}
      };
      if (!nsBeatTickTimer) nsBeatTickTimer = setInterval(nsBeatHeart, 25000);
      nsBeatOpens++;
      try { nsBeatPaint(); } catch (e) {}
      return true;
    } catch (e) {
      nsBeatSocket = null; nsBeatActive = null;
      return false;
    }
  }

  function nsBeatHeart() {
    var c = nsBeatCfg();
    if (!c) { nsBeatClose(); return false; }
    if (!nsBeatSocket) return nsBeatConnect();
    if (nsBeatSocket.readyState !== 1) return false;
    nsBeatSend('phoenix', 'heartbeat', {});
    try { nsBeatPaint(); } catch (e) {}
    try {
      var s = supabaseLoadSession();
      if (s && s.expires_at && s.expires_at < Date.now() + 600000 && typeof supabaseRefreshSession === 'function') {
        supabaseRefreshSession().then(function (fresh) {
          try {
            if (fresh && fresh.access_token && nsBeatActive) nsBeatSend(nsBeatActive.topic, 'access_token', { access_token: fresh.access_token });
          } catch (e) {}
        }, function () {
          /* a dead refresh means the session ended: stop knocking, the poll still works */
          try { nsBeatClose(); nsBeatBadUntil = Date.now() + 600000; } catch (e) {}
        });
      }
    } catch (e) {}
    return true;
  }

  function nsBeatMessage(ev) {
    try {
      var msg = JSON.parse((ev && ev.data) || 'null');
      if (!msg || typeof msg !== 'object') return;
      var kind = String(msg.event || '');
      var p = msg.payload || {};
      if (kind === 'phx_reply') {
        if (Number(msg.ref) !== nsBeatJoinRef) return;
        if (p.status === 'ok') {
          nsBeatJoined = true;
          try { appendSyncLog('Cloud push: listening', 'ok'); } catch (e) {}
          try { nsBeatPaint(); } catch (e) {}
        } else {
          /* refused join: leave it alone for a while instead of hammering the door */
          try { nsBeatClose(); nsBeatBadUntil = Date.now() + 600000; } catch (e) {}
        }
        return;
      }
      if (kind === 'postgres_changes' || (kind === 'channel' && p.type === 'postgres_changes')) { nsBeatHandle(p); return; }
      if (kind === 'phx_error' || (kind === 'system' && p.status === 'error')) {
        try { nsBeatClose(); nsBeatBadUntil = Date.now() + 600000; } catch (e) {}
      }
    } catch (e) {}
  }

  function nsBeatHandle(p) {
    try {
      var c = nsBeatActive;
      if (!c) return false;
      var data = (p && p.data) ? p.data : p;
      var rec = (data && data.record) ? data.record : null;
      var scope = String((rec && rec.scope) || (data && data.scope) || '');
      if (rec && rec.organization_id && String(rec.organization_id).toLowerCase() !== c.org) return false;
      /* a beat for another Sync Key is not news for this ledger */
      if (scope === 'ledger' && rec && rec.sync_key && String(rec.sync_key) !== c.syncKey) return false;
      var mark = scope + '|' + ((rec && rec.sync_key) || '') + '|' + ((rec && rec.party_ref) || '') + '|' + ((rec && rec.revision) || '');
      if (rec && mark === nsBeatSeen) return false;   /* the same beat twice means nothing new */
      nsBeatSeen = mark;
      nsBeatHits++;
      if (nsBeatPending) return true;
      nsBeatPending = true;
      /* several rows changed at once -> still exactly one pull */
      setTimeout(function () { nsBeatDrain(scope); }, 220);
      return true;
    } catch (e) {
      nsBeatPending = false;
      return false;
    }
  }

  async function nsBeatDrain(scope) {
    nsBeatPending = false;
    try {
      if (!nsBeatCfg()) return false;
      if (nsSyncBusy || nsSyncTimer) return false;   /* something else is running: the peek will catch it */
      nsLastPullTs = Date.now();
      if (scope === 'party') {
        /* A Party submission does not move the ledger row. The inbox, the open
           conversation and the waiting count are the Admin's answer, and this branch
           used to ring the bell with a number nobody had refreshed. */
        try { if (window.aymAdminPartyBeat) await window.aymAdminPartyBeat(true); } catch (eB) {}
        try { await nsPeekCloudNeedsPull(); } catch (e1) {}
        /* the tab is open, so the sound and the badge are enough; the phone notice was already
           sent by the Party's own device and a second one from here would be a duplicate */
        try {
          var kit = nsPushKit();
          if (kit) kit.alert('new_request', Number(window.aymAdminInboxCount || 0));
        } catch (eChime) {}
        return true;
      }
      var nsBeatBefore = '', nsBeatAfter = '';
      try { nsBeatBefore = nsFingerprint(typeof getCloudDataPayload === 'function' ? getCloudDataPayload() : null); } catch (e2) {}
      var nsBeatPulled = false;
      try { nsBeatPulled = await nsFullPull(true, true); } catch (e3) {}
      /* the pull is quiet: a short confirmation only when data really changed */
      try {
        nsBeatAfter = nsFingerprint(typeof getCloudDataPayload === 'function' ? getCloudDataPayload() : null);
        if (nsBeatPulled && nsBeatBefore && nsBeatAfter && nsBeatBefore !== nsBeatAfter) {
          showToast('\u2601\ufe0f ' + 'ક્લાઉડથી તાજું ડેટા આવી ગયું');
        }
      } catch (e4) {}
      return !!nsBeatPulled;
    } catch (e) { return false; }
  }

  window.aymSetCloudPush = function (on) {
    try {
      if (!on) { nsBeatClose(); return false; }
      nsBeatFails = 0; nsBeatNextTryAt = 0; nsBeatBadUntil = 0;
      return nsBeatConnect();
    } catch (e) { return false; }
  };
  window.aymCloudPushStatus = function () {
    try {
      if (!nsBeatCfg()) return 'off';
      if (!nsBeatSocket) return 'waiting';
      if (nsBeatSocket.readyState === 0) return 'opening';
      if (nsBeatSocket.readyState === 1 && nsBeatJoined) return 'live';
      return 'retry';
    } catch (e) { return 'off'; }
  };
  window.aymCloudPushPaint = nsBeatPaint;

  /* ---- Phone notices for this device (v1.2.121) -----------------------------------------
     The module (site/push-notify.js) is shared by both roles, so this half is only three things:
     the session it may borrow, the two switches in the settings row, and the moments where a
     beat that arrived in this tab deserves a knock. Nothing here decides who is notified — that
     is aym_push_recipients' job, and a notification body never contains a figure. */
  window.aymPushAdminCreds = function () {
    try {
      var sess = typeof supabaseLoadSession === 'function' ? supabaseLoadSession() : null;
      if (!sess || !sess.access_token) return null;
      if (cloudCfg.provider !== 'supabase') return null;
      return { base: supabaseBaseUrl(), key: cloudCfg.supabaseAnonKey || '', token: sess.access_token, role: 'admin' };
    } catch (e) { return null; }
  };

  function nsPushKit() {
    return (typeof window.aymPushNotify === 'object' && window.aymPushNotify) || null;
  }

  function nsPushState(text) {
    try {
      var el = document.getElementById('cloudPushNotifyState');
      if (el) el.textContent = text;
    } catch (e) {}
  }

  /* async on purpose: the subscription and the stored flags are read from the browser and the
     database, not remembered from the last click. A call before the page has a session simply
     paints "બંધ" and the next updateCloudUI() try again. */
  async function nsPushPaint() {
    var box = document.getElementById('cloudPushNotify');
    if (!box) return false;
    var ledger = document.getElementById('cloudPushLedger');
    var reqBox = document.getElementById('cloudPushRequest');
    var repBox = document.getElementById('cloudPushReply');
    var kit = nsPushKit();
    var supa = cloudCfg.provider === 'supabase';
    if (!kit || !kit.supports()) {
      box.disabled = true; box.checked = false;
      if (ledger) { ledger.disabled = true; }
      if (reqBox) { reqBox.disabled = true; reqBox.checked = false; }
      if (repBox) { repBox.disabled = true; repBox.checked = false; }
      nsPushState(supa ? 'આ બ્રાઉઝરમાં આધાર નથી' : 'બંધ');
      return false;
    }
    var st = { supported: supa, permission: 'unsupported', on: false, subscribed: false, devices: 0, ledger: false, request: false, reply: false, flagsFromServer: false };
    try { st = await kit.status(); } catch (e) {}
    box.disabled = !supa || !st.supported;
    box.checked = !!(st.on && st.subscribed);
    if (ledger) {
      ledger.disabled = !(st.on && st.subscribed);
      ledger.checked = !!st.ledger;
    }
    if (reqBox) {
      reqBox.disabled = !(st.on && st.subscribed);
      reqBox.checked = !!st.request;
    }
    if (repBox) {
      repBox.disabled = !(st.on && st.subscribed);
      repBox.checked = !!st.reply;
    }
    if (!supa) nsPushState('Supabase જોડો');
    else if (!st.supported) nsPushState('આ બ્રાઉઝરમાં આધાર નથી');
    else if (st.permission === 'denied') nsPushState('બ્રાઉઝરે પરવાનગી અટકાવી છે');
    else if (st.on && st.subscribed) nsPushState('ચાલુ · ' + (Number(st.devices) || 1) + ' ડિવાઇસ' + (st.flagsFromServer ? '' : ' · ફરી ચાલુ કરો'));
    else if (st.subscribed) nsPushState('તૈયાર · ચાલુ કરવું બાકી');
    else nsPushState('બંધ');
    return true;
  }
  window.aymPushPaint = nsPushPaint;

  window.toggleCloudPushNotify = async function (el) {
    var kit = nsPushKit();
    if (!kit) return;
    if (el.checked) {
      el.disabled = true;
      nsPushState('પરવાનગી માંગવામાં આવે છે…');
      var res = null;
      try { res = await kit.enable(); } catch (e) { res = { error: 'unreachable' }; }
      el.disabled = false;
      if (res && res.error) {
        el.checked = false;
        nsPushState(res.error === 'denied' ? 'પરવાનગી આપવી પડશે'
          : res.error === 'realtime-off' ? 'પહેલાં તરત સિંક ચાલુ કરો' : 'ચાલુ થઈ શક્યું નથી');
        showToast('🔕 ' + (res.error === 'realtime-off' ? 'તરત સિંક બંધ હોય ત્યારે ફોન સૂચના પણ બંધ રહે'
          : res.error === 'denied' ? 'બ્રાઉઝરની સેટિંગમાંથી પરવાનગી આપો' : 'ફોન સૂચના ચાલુ થઈ શકી નથી'));
        return;
      }
      showToast('🔔 ફોન સૂચના ચાલુ');
    } else {
      try { await kit.disable(); } catch (e) {}
      showToast('🔕 ફોન સૂચના બંધ');
    }
    nsPushPaint();
  };

  window.toggleCloudPushLedger = async function (el) {
    var kit = nsPushKit();
    if (!kit) return;
    try { await kit.setFlags({ ledger: !!el.checked }); } catch (e) {}
    showToast(el.checked ? '🔔 હિસાબ બદલાવની સૂચના ચાલુ' : '🔕 હિસાબ બદલાવની સૂચના બંધ');
    nsPushPaint();
  };

  /* the per-topic switches share one handler: the flag name is the key the
     module's setFlags and the database column both use. The repaint goes
     through the exported paint so this stays callable from tests too. */
  window.toggleCloudPushFlag = async function (flag, el) {
    var kit = nsPushKit();
    if (!kit) return;
    var on = !!el.checked;
    if (flag !== 'request' && flag !== 'reply') return;
    el.disabled = true;
    try { await kit.setFlags({ [flag]: on }); } catch (e) {}
    el.disabled = false;
    try {
      var st = await kit.status();
      if (st && st.flagsFromServer === false) {
        el.checked = on;
        showToast('⚠️ ફરી ચાલુ કરો — સૂચના ફોનમાં સેવ થઈ, ક્લાઉડમાં બાકી');
      } else {
        showToast(on ? '🔔 સૂચના ચાલુ થઈ' : '🔕 સૂચના બંધ થઈ');
      }
    } catch (e2) {}
    try { if (typeof window.aymPushPaint === 'function') await window.aymPushPaint(); } catch (e3) {}
  };

  /* a tap on a notice means "show me that right now", so the pull is forced instead of waiting
     for the next peek; the notice itself carried no data to apply */
  /* the module boots itself (site/push-notify.js is loaded after this script), so nothing is wired
     from here; this page only offers the switches and the session they borrow. */
  /* what the channel has done so far, for the Console when a device looks quiet */
  window.aymCloudPushInfo = function () {
    try {
      return { state: window.aymCloudPushStatus(), opens: nsBeatOpens, beats: nsBeatHits, fails: nsBeatFails, table: 'aym_sync_beat' };
    } catch (e) { return { state: 'off', opens: 0, beats: 0, fails: 0, table: 'aym_sync_beat' }; }
  };

  async function nsPeekCloudNeedsPull(){
    if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) return false;
    var p = cloudCfg.provider || 'jsonbin';
    if (p === 'supabase' && nsAdminOn()) {
      try {
        var auth = await supabaseEnsureAdmin();
        try { nsBeatConnect(); } catch (be) {}
        var sKey = await nsResolveSupabaseSyncKey(auth);
        var resp = await fetch(supabaseBaseUrl() + '/rest/v1/rpc/aym_admin_sync_state', {
          method: 'POST',
          headers: Object.assign({}, supabaseHeaders(), { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ p_organization_id: auth.organizationId, p_sync_key: sKey }),
          cache: 'no-store'
        });
        if (resp.ok) {
          var meta = await resp.json().catch(function(){ return null; });
          if (meta && typeof meta === 'object') {
            var totalPending = Number(meta.pending_forms || 0) + Number(meta.new_requests || 0);
            var prevCount = Number(window.aymAdminInboxCount || 0);
            window.aymAdminInboxCount = totalPending;
            /* The floating pill is gone, so the count has to land on the Home task
               tile itself as soon as the peek knows it. */
            try { if (window.AYMPartyRequests && window.AYMPartyRequests.paintInboxBadge) window.AYMPartyRequests.paintInboxBadge(); } catch (eBadge) {}
            var inboxAt = String(meta.latest_inbox_at || '');
            if (nsAdminInboxBooted && inboxAt && inboxAt !== nsLastAdminInboxAt && totalPending > prevCount) {
              try { showToast('🔔 પાર્ટી તરફથી નવી ઓનલાઇન અરજી / વિનંતી આવી છે!'); } catch(_) {}
            }
            if (inboxAt) nsLastAdminInboxAt = inboxAt;
            nsAdminInboxBooted = true;
            var remoteTs = String(meta.snapshot_updated_at || '');
            if (!remoteTs) {
              /* This device read a ledger here before and the row is now gone: another
                 device ran Global Reset. One full read picks the reset up (it clears the
                 marker), so the old books do not stay open under a "wrong name" warning. */
              if (nsLastKnownCloudUpdatedAt) return true;
              /* snapshot row જ નથી → "ફેરફાર નથી" એવું cache કરી દઈએ તો ડિવાઇસ
 પછી ક્યારેય ફરી કોશિશ કરતું નથી. એટલે કારણ બતાવો, ડાઉનલોડ ન કરો. */
              nsNoteEmptyCloud();
              return false;
            }
            nsClearCloudAttention();
            if (!nsLastKnownCloudUpdatedAt) return true;
            return remoteTs !== nsLastKnownCloudUpdatedAt;
          }
        }
      } catch(_) {}
      return true;
    }
    if (p === 'server' && nsServerReady()) {
      nsEnsureServerSse();
      try {
        var sc = nsServerCfg();
        var mr = await fetch(sc.url + '/api/data/' + encodeURIComponent(sc.key) + '?meta=1', { headers: { 'X-Access-Key': sc.token }, cache: 'no-store' });
        if (mr.status === 404) { nsSetCloudAttention('empty-slot'); return false; }
        if (mr.ok) {
          var mj = await mr.json().catch(function(){ return null; });
          var srvTs = String((mj && mj.updatedAt) || '');
          if (!srvTs) { nsSetCloudAttention('empty-slot'); return false; }
          nsClearCloudAttention();
          if (!nsLastKnownCloudUpdatedAt) return true;
          return srvTs !== nsLastKnownCloudUpdatedAt;
        }
      } catch(_) {}
    }
    return true;
  }

  async function nsAutoPullCheck(forceFull){
    if (document.hidden || nsSyncBusy || nsSyncTimer) return;
    if (Date.now() - nsLastChangeTs < 800) return;    /* હમણાં જ લખ્યું છે — પહેલાં મોકલવા દો */
    if (!nsCloudEnabled() && !nsCloudPullReady()) return;
    if (!forceFull && Date.now() - nsLastPullTs < 1200) return;
    nsLastPullTs = Date.now();
    if (nsSessionOn()) {
      /* Reading is safe — it is a merge, never a replace, and it writes nothing —
         so a logged-in device follows the cloud whether or not the Auto Sync
         switch was ever touched. Pushing is what needs the switch, and nsFullPush
         still refuses without it. A device that only reads can therefore never
         blank the cloud, while no device is left showing yesterday's books. */
      var shouldPull = forceFull === true ? true : await nsPeekCloudNeedsPull();
      if (shouldPull) {
        var nsAutoBefore = '';
        try { nsAutoBefore = nsFingerprint(typeof getCloudDataPayload === 'function' ? getCloudDataPayload() : null); } catch(e0) {}
        await nsFullPull(false);
        if (forceFull !== true && nsAutoBefore) {
          try {
            if (nsFingerprint(typeof getCloudDataPayload === 'function' ? getCloudDataPayload() : null) !== nsAutoBefore)
              showToast('☁️ ક્લાઉડનો નવો ડેટા આવી ગયો');
          } catch(e1) {}
        }
      }
      return;
    }
    await nsLoginCloudPull(); /* login screen: accounts arrive before first login */
  }
  /* v1.2.141 — બાકી રહેલું પુશ ક્યારે મોકલવું:
     લોગિન થયું · પેજ ખૂલ્યું · ટૅબ પાછી આવી · ફોન ઓનલાઇન થયું · વિન્ડો ફોકસમાં આવી.
     આ ચારેય ક્ષણે કંઈ દબાવવાની જરૂર નહીં. */
  function nsFlushPendingPush(wait){
    try {
      if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) return;
      if (!nsPushPending) return;
      if (!nsSessionOn() || !nsCloudReady()) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      setTimeout(function(){
        try {
          /* Login may have changed role while this Admin flush was waiting. */
          if (typeof nsPartyPortalOn === 'function' && nsPartyPortalOn()) return;
          if (!nsPushPending || !nsCloudReady()) return;
          Promise.resolve(nsFullPush()).then(function(ok){ if (!ok) nsPushRetrySchedule(); }, function(){ nsPushRetrySchedule(); });
        } catch(e) {}
      }, wait || 0);
    } catch(e) {}
  }
  window.nsFlushPendingPush = nsFlushPendingPush;
  window.aymFlushPendingPush = nsFlushPendingPush;
  try { nsPendingLoad(); } catch(eLP) {}
  window.addEventListener('online', function(){ try { nsFlushPendingPush(300); } catch(e) {} });
  window.addEventListener('focus', function(){ try { nsFlushPendingPush(400); } catch(e) {} });
  /* એપ બંધ થાય છે — છેલ્લો પ્રયાસ (બ્રાઉઝર વચન આપતું નથી, પણ નિષ્ફળ જવાથી નુકસાન નહીં:
     "બાકી" ની નોંધ રહે જ છે, ને પાછી ખોલતાં ફરી મોકલાય). */
  window.addEventListener('pagehide', function(){ try { nsFlushPendingPush(0); } catch(e) {} });

  /* ઝડપી આપોઆપ સિંક: દર 3.5 સેકન્ડે હળવી (100-byte) ચકાસણી — ફેરફાર હોય ત્યારે જ તરત મર્જ */
  setInterval(function(){ nsAutoPullCheck(false); }, 3500);
  /* પેજ ખોલ્યું = તાજું ડેટા (re-tries with nsBootPull, so a busy moment can't
     swallow the only attempt). */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function(){ setTimeout(nsBootPull, 250); });
  else setTimeout(nsBootPull, 250);
  document.addEventListener('visibilitychange', function(){
    if (!document.hidden) { try { nsFlushPendingPush(500); } catch(eV) {} }
    if (!document.hidden) setTimeout(function(){ if (nsBootPullDone) nsAutoPullCheck(false); else if (nsPartyEntering()) nsPartyEnterPull(); else nsBootPull(); }, 120);
  });
  /* ફોન બહાર જઈને પાછું 'back' કરીએ તો (bfcache) પેજ લોડ થતું નથી — એટલે
     pageshow ઉપર boot pull ફરી દોડાવો. */
  window.addEventListener('pageshow', function(ev){
    try { if (ev && ev.persisted) { nsBootArm(); setTimeout(function(){ if (nsPartyEntering()) nsPartyEnterPull(); else nsBootPull(); }, 120); } } catch(e) {}
  });
  /* કોઈ પણ મોટી ક્રિયા પછી તરત મોકલો (રાહ ન જોવી પડે) */
  window.aymPullNow = function () { try { nsLastPullTs = 0; return nsAutoPullCheck(true); } catch (e) { return false; } };
  window.aymSyncNow = function () {
    try {
      nsLastChangeTs = Date.now();
      if (!nsCloudReady()) return false;
      Promise.resolve(nsFullPush()).then(function(){ nsLastPullTs = 0; }, function(){});
      return true;
    } catch (e) { return false; }
  };
  window.aymMessageSyncReady = function () {
    try {
      if (!nsCloudConfigured()) return false;
      if (!cloudCfg.autoSync) nsEnableAutoSyncOnLogin();
      return nsCloudReady();
    } catch (e) { return false; }
  };
  window.aymPushMessageNow = async function () {
    if (!window.aymMessageSyncReady()) return false;
    for (var attempt = 0; attempt < 16; attempt++) {
      if (!nsSyncBusy) return await nsFullPush();
      await new Promise(function (resolve) { setTimeout(resolve, 250); });
    }
    return false;
  };
  /* Refresh right after a login appears (Cashbook feel). */
  var nsWasSession = false;
  setInterval(function(){
    var on = nsSessionOn();
    if (!on) { try { nsNavStack.length = 0; } catch(e) {} }
    if (on) nsEnableAutoSyncOnLogin(); /* joined via link → Auto Sync switches itself on (idempotent) */
    if (on && !nsWasSession) {
      setTimeout(nsBootPull, 250);       /* login/refresh: forced pull, then publish */
      setTimeout(nsSchedulePush, 6000); /* send anything this device already holds */
    }
    nsWasSession = on;
  }, 4000);
  /* Cashbook-style liveness: the moment the app comes back to the screen
     (or the internet returns), check for new data at once; entries made
     offline are pushed as soon as the device is back online. */
  document.addEventListener('visibilitychange', function(){ if (!document.hidden) setTimeout(nsAutoPullCheck, 800); });
  window.addEventListener('focus', function(){ setTimeout(nsAutoPullCheck, 800); });
  window.addEventListener('online', function(){ setTimeout(nsAutoPullCheck, 800); setTimeout(nsSchedulePush, 1500); });

  /* ---------- Live Online status pill ---------- */
  var nsPillState = 'idle';
  function nsSetPill(state){
    nsPillState = state;
    var pill = document.getElementById('nsOnlinePill');
    if (!pill) return;
    var conf = false;
    try {
      if (typeof cloudCfg !== 'undefined' && cloudCfg) {
        var pv = cloudCfg.provider || 'jsonbin';
        conf = pv === 'supabase' ? !!(nsAdminOn() && window.aymSupabaseCloudAuthorized && supabaseLoadSession()) : pv === 'server' ? nsServerReady() : pv === 'github' ? nsGhReady() : !!(cloudCfg.apiKey && cloudCfg.binId);
      }
    } catch(e) {}
    var txt = '☁️ Cloud OFF', cls = 'off';
    if (state === 'syncing') { txt = '🔄 Sync થાય છે…'; cls = 'busy'; }
    else if (state === 'error') { txt = '🔴 Sync Error'; cls = 'err'; }
    else if (conf) { txt = '🟢 Online'; cls = 'on'; }
    pill.className = 'ns-online-pill  ' + cls;
    pill.textContent = txt;
    try { pill.title = (typeof cloudCfg !== 'undefined' && cloudCfg && cloudCfg.lastSync) ? ('છેલ્લું Sync: ' + new Date(cloudCfg.lastSync).toLocaleString('en-IN')) : 'Cloud Sync Settings'; } catch(e) {}
  }
  function nsPillInit(){
    if (document.getElementById('nsOnlinePill')) { nsSetPill(nsPillState); return; }
    var pill = document.createElement('button');
    pill.id = 'nsOnlinePill';
    pill.type = 'button';
    pill.addEventListener('click', function(){
      try { if (typeof sidebarAction === 'function') sidebarAction('settings'); } catch(e) {}
      setTimeout(function(){
        try {
          var tabs = document.querySelectorAll('#settingsModal button');
          for (var i = 0; i < tabs.length; i++) { if ((tabs[i].textContent || '').indexOf('Cloud') !== -1) { tabs[i].click(); break; } }
        } catch(e) {}
      }, 400);
    });
    document.body.appendChild(pill);
    nsSetPill('idle');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', nsPillInit); else nsPillInit();
  setInterval(function(){ nsPillInit(); if (nsPillState !== 'syncing') nsSetPill(nsPillState); }, 20000);
  /* Mirror the built-in sync status into the pill. */
  try {
    if (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.cloud && typeof LedgerFeatures.cloud.setSyncStatus === 'function' && !LedgerFeatures.cloud.setSyncStatus.__nsWrapped) {
      var nsOrigStatus = LedgerFeatures.cloud.setSyncStatus;
      var nsWrappedStatus = function(status){
        if (status === 'syncing') nsSetPill('syncing');
        else if (status === 'synced') nsSetPill('synced');
        else if (status === 'error') nsSetPill('error');
        else if (nsPillState === 'syncing') nsSetPill('idle');
        return nsOrigStatus.apply(this, arguments);
      };
      nsWrappedStatus.__nsWrapped = true;
      LedgerFeatures.cloud.setSyncStatus = nsWrappedStatus;
    }
  } catch(e) {}

  /* ---------- My Server provider (own backend) ----------
     An additional cloud provider next to JSONBin: the whole ledger lives
     on your own Node server (GET/PUT /api/data/<key>, X-Access-Key token).
     Built-in handlers stay untouched; only provider === 'server' is routed
     to the server here. Push stays admin-only, every device can receive. */
  async function nsSrvPush(){
    if (nsPartyPortalOn() || !nsAdminOn()) { try { showToast('🔒'); } catch(e) {} return; }
    if (!nsServerReady()) { try { showToast('⚠️ સર્વર URL નાખો'); } catch(e) {} return; }
    try { setSyncStatus('syncing', 'મોકલાય છે…'); } catch(e) {}
    try {
      var payload = getCloudDataPayload();
      var c = nsServerCfg();
      if (nsPartyPortalOn()) throw new Error('Party portal sync stopped');
      var r = await fetch(c.url + '/api/data/' + encodeURIComponent(c.key), { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Access-Key': c.token }, body: JSON.stringify({ record: payload }) });
      if (nsPartyPortalOn()) throw new Error('Party portal sync stopped');
      if (!r.ok) throw new Error('Server HTTP ' + r.status);
      nsNoteSynced();
      try { if (typeof appendSyncLog === 'function') appendSyncLog('Push → Server OK', 'ok'); } catch(e) {}
      try { setSyncStatus('synced', 'સિંક થયું'); } catch(e) {}
      try { showToast('☁️ સર્વર પર મોકલ્યું'); } catch(e) {}
      try { if (typeof refreshEntryViews === 'function') refreshEntryViews(); } catch(e) {}
    } catch(err) {
      try { setSyncStatus('error', 'નિષ્ફળ'); } catch(e2) {}
      try { showToast('❌ ' + err.message); } catch(e2) {}
      throw err;
    }
  }
  async function nsSrvPull(silent){
    if (nsPartyPortalOn() || !nsAdminOn()) { if (!silent) { try { showToast('🔒'); } catch(e) {} } return; }
    if (!nsServerReady()) { if (!silent) { try { showToast('⚠️ સર્વર URL નાખો'); } catch(e) {} } return; }
    if (!silent) { try { setSyncStatus('syncing', 'લાવાય છે…'); } catch(e) {} }
    var c = nsServerCfg();
    if (nsPartyPortalOn()) throw new Error('Party portal sync stopped');
    var r = await fetch(c.url + '/api/data/' + encodeURIComponent(c.key), { headers: { 'X-Access-Key': c.token } });
    if (nsPartyPortalOn()) throw new Error('Party portal sync stopped');
    if (!r.ok) throw new Error('Server HTTP ' + r.status);
    var j = await r.json();
    if (nsPartyPortalOn()) throw new Error('Party portal sync stopped');
    if (!j || !j.record) {
      if (!silent) { try { showToast('⚠️ Server પર ડેટા નથી'); } catch(e) {} }
      try { setSyncStatus('idle', 'તૈયાર'); } catch(e) {}
      return;
    }
    var ok = false;
    try { ok = LedgerFeatures.cloud.applyCloudData(j.record); } catch(e) {}
    if (!ok) throw new Error('Invalid server data');
    try { persistAll(); } catch(e) {}
    nsNoteSynced();
    try { setSyncStatus('synced', 'સિંક થયું'); } catch(e) {}
    nsRefreshAfterPull();
    if (!silent) { try { showToast('☁️ સર્વરથી લીધું'); } catch(e) {} }
  }
  /* ---------- GitHub provider (data saved in a private GitHub repo) ---------- */
  async function nsGhPush(){
    if (nsPartyPortalOn() || !nsAdminOn()) { try { showToast('🔒'); } catch(e) {} return; }
    if (!nsGhReady()) { try { showToast('⚠️ GitHub Token/Owner/Repo નાખો'); } catch(e) {} return; }
    try { setSyncStatus('syncing', 'મોકલાય છે…'); } catch(e) {}
    try {
      var c = nsGhCfg();
      var payload = getCloudDataPayload();
      var encoded = nsB64Encode(JSON.stringify(payload));
      var sha = '';
      try { var cur = await nsGhGetRecord(); if (cur) sha = cur.sha || ''; } catch(e) {}
      if (nsPartyPortalOn()) throw new Error('Party portal sync stopped');
      var attempt = 0, doneOk = false, lastErr = null;
      while (attempt < 2 && !doneOk) {
        attempt++;
        var body = { message: 'Smart Ledger sync ' + new Date().toISOString(), content: encoded, branch: c.branch };
        if (sha) body.sha = sha;
        if (nsPartyPortalOn()) throw new Error('Party portal sync stopped');
        var r = await fetch(nsGhUrl(c), { method: 'PUT', headers: nsGhHeaders(c), body: JSON.stringify(body) });
        if (nsPartyPortalOn()) throw new Error('Party portal sync stopped');
        if (r.ok) { doneOk = true; break; }
        lastErr = new Error(r.status === 401 ? 'GitHub Token ખોટો છે (401)' : r.status === 404 ? 'GitHub Repo મળ્યો નહીં (404) — Repo બનાવો' : 'GitHub HTTP ' + r.status);
        if ((r.status === 409 || r.status === 422) && attempt < 2) {
          try { var again = await nsGhGetRecord(); sha = again ? (again.sha || '') : ''; } catch(e) {}
          if (nsPartyPortalOn()) throw new Error('Party portal sync stopped');
          continue;
        }
        throw lastErr;
      }
      if (!doneOk) throw lastErr || new Error('GitHub push failed');
      nsNoteSynced();
      try { if (typeof appendSyncLog === 'function') appendSyncLog('Push → GitHub OK', 'ok'); } catch(e) {}
      try { setSyncStatus('synced', 'સિંક થયું'); } catch(e) {}
      try { showToast('☁️ GitHub પર મોકલ્યું'); } catch(e) {}
      try { if (typeof refreshEntryViews === 'function') refreshEntryViews(); } catch(e) {}
    } catch(err) {
      try { setSyncStatus('error', 'નિષ્ફળ'); } catch(e2) {}
      try { showToast('❌ ' + err.message); } catch(e2) {}
      throw err;
    }
  }
  async function nsGhPull(silent){
    if (nsPartyPortalOn() || !nsAdminOn()) { if (!silent) { try { showToast('🔒'); } catch(e) {} } return; }
    if (!nsGhReady()) { if (!silent) { try { showToast('⚠️ GitHub Token/Owner/Repo નાખો'); } catch(e) {} } return; }
    if (!silent) { try { setSyncStatus('syncing', 'લાવાય છે…'); } catch(e) {} }
    if (nsPartyPortalOn()) throw new Error('Party portal sync stopped');
    var got = await nsGhGetRecord();
    if (nsPartyPortalOn()) throw new Error('Party portal sync stopped');
    if (!got || !got.record) {
      if (!silent) { try { showToast('⚠️ GitHub પર ડેટા નથી — પહેલા Push કરો'); } catch(e) {} }
      try { setSyncStatus('idle', 'તૈયાર'); } catch(e) {}
      return;
    }
    var ok = false;
    try { ok = LedgerFeatures.cloud.applyCloudData(got.record); } catch(e) {}
    if (!ok) throw new Error('Invalid GitHub data');
    try { persistAll(); } catch(e) {}
    nsNoteSynced();
    try { setSyncStatus('synced', 'સિંક થયું'); } catch(e) {}
    nsRefreshAfterPull();
    if (!silent) { try { showToast('☁️ GitHub થી લીધું'); } catch(e) {} }
  }
  async function nsGhCreateRepo(){
    try {
      var c = nsGhCfg();
      if (!c.token) { showToast('⚠️ પહેલા GitHub Token નાખો'); return; }
      if (!c.repo) { showToast('⚠️ Repo નામ નાખો (દા.ત. ansar-ledger-data)'); return; }
      setSyncStatus('syncing', 'Repo…');
      var r = await fetch('https://api.github.com/user/repos', {
        method: 'POST', headers: nsGhHeaders(c),
        body: JSON.stringify({ name: c.repo, description: 'Smart Ledger data — PRIVATE', 'private': true, auto_init: true })
      });
      if (r.status === 201) {
        var jr = await r.json().catch(function(){ return {}; });
        if (jr && jr.owner && jr.owner.login && !c.owner) {
          cloudCfg.ghOwner = jr.owner.login;
          if (typeof saveCloudConfig === 'function') saveCloudConfig(cloudCfg);
          nsFillGhFields();
        }
        showToast('✅ Data Repo બની ગયો (Private)');
      } else if (r.status === 422) {
        showToast('ℹ️ આ નામનો Repo પહેલેથી છે — ચાલશે');
      } else if (r.status === 401) {
        showToast('❌ Token ખોટો/અધિકાર નથી (401)');
      } else {
        showToast('❌ Repo ન બન્યો: HTTP ' + r.status);
      }
      setSyncStatus('idle', 'તૈયાર');
    } catch(e) { try { showToast('❌ ' + e.message); } catch(e2) {} }
  }
  try {
    if (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.cloud) {
      var LFcSrv = LedgerFeatures.cloud;
      if (typeof LFcSrv.syncPushToCloud === 'function' && !LFcSrv.syncPushToCloud.__nsWrapped) {
        var nsWrappedPush = async function(){
          if (!nsAdminOn()) { try { showToast('🔒'); } catch(e) {} return false; }
          if (!nsCloudConfigured()) { try { showToast('⚠️ પહેલાં Cloud providerની ગોઠવણી પૂર્ણ કરો'); } catch(e) {} return false; }
          return await nsFullPush(true);
        };
        nsWrappedPush.__nsWrapped = true;
        LFcSrv.syncPushToCloud = nsWrappedPush;
      }
      if (typeof LFcSrv.syncPullFromCloud === 'function' && !LFcSrv.syncPullFromCloud.__nsWrapped) {
        var nsWrappedPull = async function(silent){
          if (!nsAdminOn()) { if (!silent) { try { showToast('🔒'); } catch(e) {} } return false; }
          if (!nsCloudConfigured()) { if (!silent) { try { showToast('⚠️ પહેલાં Cloud providerની ગોઠવણી પૂર્ણ કરો'); } catch(e) {} } return false; }
          return await nsFullPull(true);
        };
        nsWrappedPull.__nsWrapped = true;
        LFcSrv.syncPullFromCloud = nsWrappedPull;
      }
    }
  } catch(e) {}
  /* Server tab + fields inside Settings > Cloud. */
  function nsFillServerFields(){
    try {
      if (typeof cloudCfg === 'undefined' || !cloudCfg) return;
      var u = document.getElementById('serverUrl'), k = document.getElementById('serverSyncKey'), tk = document.getElementById('serverToken');
      if (u) u.value = cloudCfg.serverUrl || '';
      if (k) k.value = cloudCfg.serverSyncKey || 'default';
      if (tk) tk.value = cloudCfg.serverToken || '';
    } catch(e) {}
  }
  function nsServerUiShow(){
    try {
      var on = nsServerMode();
      if (on) {
        var lbl = document.getElementById('cloudProviderLabel'); if (lbl) lbl.textContent = 'My Server';
        nsFillServerFields();
      }
    } catch(e) {}
  }
  function nsServerUiInit(){
    try {
      var jb = document.getElementById('jsonbinConfigBlock');
      if (!jb) return;
      if (!document.getElementById('serverConfigBlock')) {
        var tabs = document.querySelectorAll('.cloud-provider-tab');
        if (tabs && tabs.length) {
          var tab = document.createElement('button');
          tab.type = 'button';
          tab.className = 'cloud-provider-tab';
          tab.setAttribute('data-provider', 'server');
          tab.textContent = '🖥️ My Server';
          tab.addEventListener('click', function(){ try { selectCloudProvider('server'); } catch(e) {} });
          tabs[tabs.length - 1].parentNode.appendChild(tab);
        }
        var blk = document.createElement('div');
        blk.id = 'serverConfigBlock';
        blk.className = 'cloud-config-shell is-hidden';
        blk.innerHTML =
          '<div class="form-group"><label>Server URL</label><input type="text" id="serverUrl" placeholder="https://tamaro-server.onrender.com"></div>' +
          '<div class="form-group"><label>Sync Key (ડેટાનું નામ)</label><input type="text" id="serverSyncKey" placeholder="ansar-yuva-mandal"></div>' +
          '<div class="form-group"><label>Access Token</label><input type="password" id="serverToken" placeholder="Server પર સેટ કરેલો Token" autocomplete="off"></div>' +
          '<div class="cloud-server-test-row"><button type="button" class="btn btn-secondary btn-sm" id="serverTestConnBtn"><i class="fas fa-plug"></i> કનેક્શન તપાસો</button></div>' +
          '<div class="fc-hint">તમારા સર્વર પર <code>server/.env</code> માં <code>ACCESS_TOKEN</code> સેટ કરી <code>npm start</code> ચલાવો. ખાનગી ડેટા અને સર્વર SMS માટે આ provider વાપરો. Token આ browserમાં સેવ થશે; તેને public join linkમાં શેર ન કરો.</div>';
        var sb = document.getElementById('supabaseConfigBlock');
        var anchor = sb || jb;
        anchor.parentNode.insertBefore(blk, anchor.nextSibling);
        var stb = document.getElementById('serverTestConnBtn');
        if (stb) stb.addEventListener('click', async function(){
          try {
            var uEl = document.getElementById('serverUrl'), tEl = document.getElementById('serverToken');
            var rawUrl = String((uEl && uEl.value) || (cloudCfg && cloudCfg.serverUrl) || '').trim().replace(/\/+$/, '');
            var rawTok = String((tEl && tEl.value) || (cloudCfg && cloudCfg.serverToken) || '').trim();
            if (!/^https?:\/\//i.test(rawUrl)) { showToast('⚠️ સાચું Server URL (http:// અથવા https://) નાખો'); return; }
            if (!rawTok) { showToast('⚠️ Server Access Token નાખો'); return; }
            setSyncStatus('syncing', 'તપાસાય છે…');
            var resp = await fetch(rawUrl + '/api/health', { headers: { 'X-Access-Key': rawTok }, cache: 'no-store' });
            var info = await resp.json().catch(function(){ return {}; });
            if (resp.status === 401) throw new Error('Access Token ખોટો છે (401)');
            if (resp.status === 503) throw new Error('સર્વર પર ACCESS_TOKEN સેટ નથી (503)');
            if (!resp.ok || !info.ok) throw new Error('Server HTTP ' + resp.status);
            setSyncStatus('idle', 'Ready');
            showToast('✅ સર્વર જોડાણ સફળ!' + (info.smsConfigured ? ' (SMS સક્રિય)' : ' (SMS કી સેટ નથી)'));
          } catch (err) {
            setSyncStatus('error', 'ભૂલ');
            showToast('❌ સર્વર જોડાણ નિષ્ફળ: ' + (err.message || err));
          }
        });
      }
      nsFillServerFields();
      nsServerUiShow();
    } catch(e) {}
  }
  /* GitHub tab + fields inside Settings > Cloud. */
  function nsFillGhFields(){
    try {
      if (typeof cloudCfg === 'undefined' || !cloudCfg) return;
      var t = document.getElementById('ghToken'), o = document.getElementById('ghOwner'), r = document.getElementById('ghRepo'), b = document.getElementById('ghBranch'), p = document.getElementById('ghPath');
      if (t) t.value = cloudCfg.ghToken || '';
      if (o) o.value = cloudCfg.ghOwner || '';
      if (r) r.value = cloudCfg.ghRepo || '';
      if (b) b.value = cloudCfg.ghBranch || 'main';
      if (p) p.value = cloudCfg.ghPath || 'ledger-data.json';
    } catch(e) {}
  }
  function nsGhUiShow(){
    try {
      var on = nsGhMode();
      if (on) {
        var lbl = document.getElementById('cloudProviderLabel'); if (lbl) lbl.textContent = 'GitHub';
        nsFillGhFields();
      }
    } catch(e) {}
  }
  function nsGhUiInit(){
    try {
      var jb = document.getElementById('jsonbinConfigBlock');
      if (!jb) return;
      if (!document.getElementById('githubConfigBlock')) {
        var tabs = document.querySelectorAll('.cloud-provider-tab');
        if (tabs && tabs.length) {
          var tab = document.createElement('button');
          tab.type = 'button';
          tab.className = 'cloud-provider-tab';
          tab.setAttribute('data-provider', 'github');
          tab.textContent = '🐙 GitHub';
          tab.addEventListener('click', function(){ try { selectCloudProvider('github'); } catch(e) {} });
          tabs[tabs.length - 1].parentNode.appendChild(tab);
        }
        var blk = document.createElement('div');
        blk.id = 'githubConfigBlock';
        blk.className = 'cloud-config-shell is-hidden';
        blk.innerHTML =
          '<div class="form-group"><label>GitHub Token (Personal Access Token)</label><input type="password" id="ghToken" placeholder="github_pat_... / ghp_..." autocomplete="off"></div>' +
          '<div class="form-group"><label>Owner (GitHub username)</label><input type="text" id="ghOwner" placeholder="તમારું GitHub username"></div>' +
          '<div class="form-group"><label>Data Repo (Private)</label><input type="text" id="ghRepo" placeholder="ansar-ledger-data"></div>' +
          '<div class="form-group"><label>Branch</label><input type="text" id="ghBranch" placeholder="main"></div>' +
          '<div class="form-group"><label>Data File</label><input type="text" id="ghPath" placeholder="ledger-data.json"></div>' +
          '<button type="button" class="btn btn-sm" id="ghCreateRepoBtn">🆕 Data Repo બનાવો (Private)</button>' +
          '<button type="button" class="btn btn-sm cloud-provider-test-button--spaced" id="ghTestConnBtn">કનેક્શન તપાસો</button>' +
          '<div class="fc-hint">ખાસ: ડેટા માટે અલગ <b>Private</b> Repo વાપરો — વેબસાઇટ વાળો Public Repo નહીં! Token ફક્ત આ જ Repo પૂરતો (Contents: Read and write) બનાવો, ગુપ્ત રાખો.</div>';
        var svBlk = document.getElementById('serverConfigBlock');
        var sbBlk = document.getElementById('supabaseConfigBlock');
        var anchor = svBlk || sbBlk || jb;
        anchor.parentNode.insertBefore(blk, anchor.nextSibling);
        var cb = document.getElementById('ghCreateRepoBtn');
        if (cb) cb.addEventListener('click', function(){ nsGhCreateRepo(); });
        var tb = document.getElementById('ghTestConnBtn');
        if (tb) tb.addEventListener('click', function(){ if (typeof window.testGitHubBackup === 'function') window.testGitHubBackup(); });
      }
      nsFillGhFields();
      nsGhUiShow();
    } catch(e) {}
  }
  try {
    if (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.cloud) {
      var LFcUi = LedgerFeatures.cloud;
      if (typeof LFcUi.selectCloudProvider === 'function' && !LFcUi.selectCloudProvider.__nsWrapped) {
        var nsOrigProv = LFcUi.selectCloudProvider;
        var nsWrappedProv = function(){ var r = nsOrigProv.apply(this, arguments); nsServerUiShow(); nsGhUiShow(); return r; };
        nsWrappedProv.__nsWrapped = true;
        LFcUi.selectCloudProvider = nsWrappedProv;
      }
      if (typeof LFcUi.updateCloudUI === 'function' && !LFcUi.updateCloudUI.__nsWrapped) {
        var nsOrigUi = LFcUi.updateCloudUI;
        var nsWrappedUi = function(){ var r = nsOrigUi.apply(this, arguments); nsServerUiShow(); nsGhUiShow(); return r; };
        nsWrappedUi.__nsWrapped = true;
        LFcUi.updateCloudUI = nsWrappedUi;
      }
      if (typeof LFcUi.saveCloudSettings === 'function' && !LFcUi.saveCloudSettings.__nsWrapped) {
        var nsOrigSaveCfg = LFcUi.saveCloudSettings;
        var nsWrappedSaveCfg = function(){
          var r = nsOrigSaveCfg.apply(this, arguments);
          try {
            if (typeof isAdmin === 'function' && isAdmin() && typeof cloudCfg !== 'undefined' && cloudCfg) {
              var u = document.getElementById('serverUrl'), k = document.getElementById('serverSyncKey'), tk = document.getElementById('serverToken');
              if (u) cloudCfg.serverUrl = (u.value || '').trim().replace(/\/+$/, '');
              if (k) cloudCfg.serverSyncKey = (k.value || '').trim() || 'default';
              if (tk) cloudCfg.serverToken = (tk.value || '').trim();
              var gt = document.getElementById('ghToken'), go = document.getElementById('ghOwner'), gr = document.getElementById('ghRepo'), gbr = document.getElementById('ghBranch'), gp = document.getElementById('ghPath');
              if (gt) cloudCfg.ghToken = (gt.value || '').trim();
              if (go) cloudCfg.ghOwner = (go.value || '').trim();
              if (gr) cloudCfg.ghRepo = (gr.value || '').trim();
              if (gbr) cloudCfg.ghBranch = (gbr.value || '').trim() || 'main';
              if (gp) cloudCfg.ghPath = (gp.value || '').trim() || 'ledger-data.json';
              if (typeof saveCloudConfig === 'function') saveCloudConfig(cloudCfg);
              nsSetPill('idle');
            }
          } catch(e) {}
          return r;
        };
        nsWrappedSaveCfg.__nsWrapped = true;
        LFcUi.saveCloudSettings = nsWrappedSaveCfg;
      }
    }
  } catch(e) {}
  /* ---------- Open-with-data anywhere: Join Link + sync-config.json ----------
     A new phone/computer normally opens the app empty until an admin types
     the cloud keys. Two provisioning paths fix that without touching the
     app core:
       1) Join Link:  <site-url>#join=<base64 cloud config> — opening it on
          any device adopts the config (stored only in that browser) and
          pulls the data immediately, before login.
       2) sync-config.json placed next to index.html — adopted at boot when
          this device has no complete cloud config yet (enabled must be
          true). A disabled sample ships with the package.
     A "Fixed Auto-Update Link" is a join link carrying a live marker (z:1).
     Opening it once stores fm_live_link_v1 on that device, which re-asserts
     Auto Sync on every launch so the ledger keeps updating itself even if
     the toggle was switched off meanwhile. */
  var LIVE_LINK_KEY = 'fm_live_link_v1';
  function nsConfigComplete(cfg){
    try {
      if (!cfg) return false;
      var p = cfg.provider || 'jsonbin';
      if (p === 'supabase') return !!(cfg.supabaseUrl && cfg.supabaseAnonKey && (cfg.supabaseAdminEmail || cfg.supabaseOrganizationId));
      if (p === 'server') return !!String(cfg.serverUrl || '').trim();
      if (p === 'github') return !!(cfg.ghToken && cfg.ghOwner && cfg.ghRepo);
      return !!(cfg.apiKey && cfg.binId);
    } catch(e) { return false; }
  }
  function nsAdoptCloudCfg(incoming, force){
    try {
      if (!incoming || typeof incoming !== 'object') return false;
      if (typeof cloudCfg === 'undefined' || !cloudCfg) return false;
      if (!force && nsConfigComplete(cloudCfg)) return false;
      var keys = ['provider','apiKey','binId','supabaseUrl','supabaseAnonKey','supabaseOrganizationId','supabaseAdminEmail','supabaseTable','supabaseSyncKey','githubBackupEnabled','serverUrl','serverSyncKey','serverToken','ghToken','ghOwner','ghRepo','ghBranch','ghPath'];
      var next = {}, i, k;
      for (i = 0; i < keys.length; i++) { k = keys[i]; next[k] = cloudCfg[k]; }
      for (i = 0; i < keys.length; i++) { k = keys[i]; if (incoming[k] !== undefined && incoming[k] !== null && String(incoming[k]).trim() !== '') next[k] = incoming[k]; }
      if (!nsConfigComplete(next)) return false;
      for (i = 0; i < keys.length; i++) { k = keys[i]; cloudCfg[k] = next[k]; }
      cloudCfg.autoSync = true;
      cloudCfg.autoSyncUserOff = false; /* provisioning is an explicit act — a stale opt-out must not block the new link */
      cloudCfg.lastSyncTs = 0;
      if (typeof saveCloudConfig === 'function') saveCloudConfig(cloudCfg);
      nsSetPill('idle');
      setTimeout(nsAutoPullCheck, 1200);
      try { showToast('🌐 Cloud જોડાયું — ડેટા આવે છે…'); } catch(e) {}
      return true;
    } catch(e) { return false; }
  }
  /* Compact Join Link (v2): short keys + 1-letter provider code.
     Legacy v1 links (full key names + "provider") still decode via the fallback below. */
  var NS_PCODE = { jsonbin: 'j', supabase: 's', server: 'r', github: 'g' };
  var NS_JOIN_FULL = ['apiKey','binId','supabaseUrl','supabaseAnonKey','supabaseTable','supabaseSyncKey','serverUrl','serverSyncKey','serverToken','ghToken','ghOwner','ghRepo','ghBranch','ghPath','supabaseOrganizationId','supabaseAdminEmail','githubBackupEnabled'];
  var NS_JOIN_SHORT = ['a','b','su','sa','st','sk','ru','rk','rt','gt','go','gr','gb','gp','so','se','hb'];
  // Built-in defaults already present on every fresh device, so carrying them only bloats the link
  var NS_JOIN_DEFAULTS = { supabaseTable: 'aym_cloud_ledger_snapshots', supabaseSyncKey: 'main' };
  function nsMakeJoinLink(live){
    try {
      var provider = (typeof cloudCfg !== 'undefined' && cloudCfg && cloudCfg.provider) || 'jsonbin';
      var c = {};
      // jsonbin is the decoder default, so its 1-letter code is omitted to keep the link shortest
      if (provider !== 'jsonbin') c.p = NS_PCODE[provider] || 'j';
      for (var i = 0; i < NS_JOIN_FULL.length; i++) {
        var k = NS_JOIN_FULL[i], val = typeof cloudCfg !== 'undefined' && cloudCfg ? cloudCfg[k] : '';
        if (val && !(NS_JOIN_DEFAULTS[k] && NS_JOIN_DEFAULTS[k] === val)) c[NS_JOIN_SHORT[i]] = val;
      }
      if (live) c.z = 1; /* fixed auto-update marker */
      var b64 = nsB64Encode(JSON.stringify(c)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      return location.href.split('#')[0] + '#join=' + b64;
    } catch(e) { return ''; }
  }
  window.nsMakeJoinLink = nsMakeJoinLink;
  window.nsConfigComplete = nsConfigComplete;
  /* v1.2.139 — 「આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બનાવો」 બટન આ જ ખાનગી ખાનામાં
     રહેતું એન્જિન નામથી શોધે છે, પણ બહારથી દેખાતું ન હતું — એટલે દર વખતે
     「sync engine missing」 આવતું. હવે નામ ખુલ્લાં છે, એટલે એ જ ક્રિયા ચાલે છે;
     બીજો કોઈ કોડ બદલવો નથી પડ્યો. */
  window.nsFullPush = nsFullPush;
  window.nsFetchCloudRecord = nsFetchCloudRecord;
  window.nsSavePartyEmail = nsSavePartyEmail;
  window.nsCloudPullReady = nsCloudPullReady;
  window.nsCloudConfigured = nsCloudConfigured;
  window.nsAdminOn = nsAdminOn;
  window.nsSessionOn = nsSessionOn;
  window.nsAutoPullCheck = nsAutoPullCheck;
  /* Re-assert Auto Sync on every launch on devices provisioned through a
     Fixed Auto-Update Link, so the ledger keeps updating without manual steps.
     The latch set by an explicit settings Save wins: provisioning cleared it,
     so only a fresh explicit opt-out can keep sync off here. */
  function nsEnsureLiveLinkSync(){
    try {
      if (localStorage.getItem(LIVE_LINK_KEY) !== '1') return;
      if (typeof cloudCfg === 'undefined' || !cloudCfg || !nsCloudConfigured()) return;
      if (!cloudCfg.autoSync) {
        if (cloudCfg.autoSyncUserOff) return;
        cloudCfg.autoSync = true;
        if (typeof saveCloudConfig === 'function') saveCloudConfig(cloudCfg);
      }
    } catch(e) {}
  }
  function nsApplyJoinQrText(raw){
    try {
      var source = String(raw || '').trim();
      var m = /#join=([A-Za-z0-9\-_]+)/.exec(source);
      if (!m) return false;
      /* Accept this app's own URL and its published GitHub Pages URL only. */
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(source)) {
        var parsed = new URL(source);
        if (parsed.origin !== location.origin && !(parsed.protocol === 'https:' && parsed.hostname === 'aym14.github.io')) return false;
      }
      var b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      var cfg = JSON.parse(nsB64Decode(b64));
      var liveOn = !!(cfg && (cfg.z === 1 || cfg.live === 1)); /* fixed auto-update link */
      if (cfg) { delete cfg.z; delete cfg.live; }
      /* Expand compact v2 payload (short keys, no "provider") back to the full schema.
         Legacy v1 links carry "provider" and pass through unchanged. */
      if (cfg && !cfg.provider) {
        var NS_PNAME = { j: 'jsonbin', s: 'supabase', r: 'server', g: 'github' };
        var full = { provider: NS_PNAME[cfg.p] || 'jsonbin' };
        for (var i = 0; i < NS_JOIN_SHORT.length; i++) {
          var ck = NS_JOIN_SHORT[i];
          if (cfg[ck] !== undefined && cfg[ck] !== null && String(cfg[ck]).trim() !== '') full[NS_JOIN_FULL[i]] = cfg[ck];
        }
        cfg = full;
      }
      var adopted = nsAdoptCloudCfg(cfg, true);
      if (liveOn && adopted) { try { localStorage.setItem(LIVE_LINK_KEY, '1'); } catch(e) {} }
      return adopted;
    } catch(e) { return false; }
  }
  window.aymApplyJoinQrText = nsApplyJoinQrText;
  function nsTryJoinFromHash(){
    try {
      if (!/#join=([A-Za-z0-9\-_]+)/.test(location.hash || '')) return;
      var adopted = nsApplyJoinQrText(location.href);
      if (adopted) { try { history.replaceState(null, '', location.href.split('#')[0]); } catch(e) {} }
    } catch(e) {}
  }
  function nsReadInlineSyncCfg(){
    /* NOTE: the inline aymSyncConfig JSON element lives near the end of the
       document, so this must run only after DOMContentLoaded (see boot call). */
    /* (avoid a literal script tag here so tag counters stay accurate) */
    try { var el = document.getElementById('aymSyncConfig'); return el ? JSON.parse(el.textContent) : null; }
    catch (e) { return null; }
  }
  function nsAcceptSyncCfg(j){
    try {
      if (!j || j.enabled === false || !nsConfigComplete(j)) return false;
      return nsAdoptCloudCfg(j, j.force === true);
    } catch (e) { return false; }
  }
  function nsTrySyncConfigFile(){
    try {
      /* (1) config embedded in this HTML file */
      var inline = nsReadInlineSyncCfg();
      if (inline && inline.enabled !== false) { nsAcceptSyncCfg(inline); return; }
      /* (2) optional sync-config.json placed next to index.html */
      if (window.__AYM_SINGLE_FILE_BUILD || isLocalFileMode() || typeof window.fetch !== 'function') return;
      window.fetch('./sync-config.json', { cache: 'no-store' })
        .then(function (r) { return (r && r.ok) ? r.json() : null; })
        .then(nsAcceptSyncCfg)
        .catch(function () {});
    } catch(e) {}
  }
  function nsJoinUiInit(){
    try {
      var jb = document.getElementById('jsonbinConfigBlock');
      if (!jb || document.getElementById('nsJoinPanel')) return;
      var host = document.getElementById('githubConfigBlock') || document.getElementById('serverConfigBlock') || jb;
      var panel = document.createElement('div');
      panel.id = 'nsJoinPanel';
      panel.innerHTML =
        '<div class="ns-join-panel-separator">' +
        '<div class="ns-join-panel-title">📲 <span data-aym-login-copy="cloudJoinTitle">Connect another trusted admin device</span></div>' +
        '<button type="button" class="btn btn-sm btn-primary" id="nsJoinQrBtn" aria-expanded="false" aria-controls="nsJoinQrHost"><i class="fas fa-qrcode"></i> <span data-aym-login-copy="createJoinQr">Create Join QR</span></button> ' +
        '<button type="button" class="btn btn-sm" id="nsJoinFileBtn"><i class="fas fa-download"></i> <span data-aym-login-copy="downloadSyncConfig">Download sync-config.json</span></button>' +
        '<div class="fc-hint ns-join-panel-hint"><span data-aym-login-copy="cloudJoinHint">Use the Join QR only on a trusted admin device. It contains Cloud Sync settings; do not share it with party/member accounts.</span></div></div>' +
        '<div id="nsJoinQrHost" class="ns-join-qr-host" hidden>' +
        '<div class="ns-join-qr-toolbar">' +
        '<label class="ns-join-qr-live-toggle-label"><input type="checkbox" id="nsJoinQrLiveToggle" data-aym-change="ea4f6ee0"> ⚡ ફિક્સ લિંક (ઓટો-અપડેટ)</label>' +
        '<button type="button" class="btn btn-sm" data-aym-click="9a4acab6"><i class="fas fa-times"></i> છુપાવો</button>' +
        '</div>' +
        '<div class="ns-join-qr-image-wrap"><img id="nsJoinQrImage" class="ns-join-qr-image is-hidden" alt="Join QR"></div>' +
        '<div class="fc-hint ns-join-qr-link" id="nsJoinQrLinkText" data-no-i18n></div>' +
        '<div class="ns-join-qr-actions">' +
        '<button type="button" class="btn btn-sm btn-primary" data-aym-click="d68ee9af"><i class="fas fa-share-nodes"></i> શેર કરો</button>' +
        '<button type="button" class="btn btn-sm" data-aym-click="af2cf6e3"><i class="fas fa-copy"></i> લિંક કૉપિ કરો</button>' +
        '<button type="button" class="btn btn-sm" data-aym-click="7f04c95a"><i class="fas fa-image"></i> QR ડાઉનલોડ</button>' +
        '</div>' +
        '<div class="fc-hint ns-join-qr-footer-hint">બીજા ફોનના કૅમેરાથી આ QR સ્કેન કરો — લિંક ખૂલતાં જ એ ડિવાઇસ જોડાઈ જશે. (અહીં જ "લિંક કૉપિ કરો" થી પેસ્ટ પણ કરી શકો.)</div></div>';
      host.parentNode.insertBefore(panel, host.nextSibling);
      if (typeof window.aymRefreshLoginCopy === 'function') window.aymRefreshLoginCopy();
      var qb = document.getElementById('nsJoinQrBtn');
      if (qb) qb.addEventListener('click', function(){ try { window.aymJoinQrToggle(); } catch(e) {} });
      var fb = document.getElementById('nsJoinFileBtn');
      if (fb) fb.addEventListener('click', function(){
        try {
          if (!nsConfigComplete(cloudCfg)) { showToast('⚠️ પહેલાં Cloud સેટ કરી સેવ કરો'); return; }
          var c = { enabled: true, provider: cloudCfg.provider || 'jsonbin', autoSync: true };
          var keys = ['apiKey','binId','supabaseUrl','supabaseAnonKey','supabaseOrganizationId','supabaseAdminEmail','supabaseTable','supabaseSyncKey','serverUrl','serverSyncKey','serverToken','ghToken','ghOwner','ghRepo','ghBranch','ghPath'];
          keys.forEach(function(k){ if (cloudCfg[k]) c[k] = cloudCfg[k]; });
          var blob = new Blob([JSON.stringify(c, null, 2)], { type: 'application/json' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'sync-config.json';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function(){ try { URL.revokeObjectURL(a.href); } catch(e) {} }, 4000);
          showToast('⬇️ sync-config.json ડાઉનલોડ થયું');
        } catch(e) {}
      });
    } catch(e) {}
  }
  /* ---- Join QR: shown right inside Settings → Cloud Sync -----------------
     The panel used to hand off to window.openJoinQr(), a body-level modal.
     From inside the Cloud Sync section that read as "the QR ran off to the
     main dashboard": the admin was left in Settings and had to go looking for
     the code. Rendering the code in a host the panel owns keeps it exactly
     where the button was pressed, scrolling with the section it belongs to. */
  function nsJoinQrAvailable(){
    try {
      if (typeof nsConfigComplete === 'function' && !nsConfigComplete(cloudCfg)) {
        if (typeof showToast === 'function') showToast('⚠️ પહેલાં Cloud સેટ કરી સેવ કરો');
        return false;
      }
      if (typeof window.qrcode !== 'function') {
        if (typeof showToast === 'function') showToast('⚠️ QR લાઇબ્રેરી ઉપલબ્ધ નથી (ઇન્ટરનેટ તપાસો)');
        return false;
      }
      return true;
    } catch (e) { return false; }
  }
  function nsJoinQrLink(){
    try {
      var live = !!(document.getElementById('nsJoinQrLiveToggle') || {}).checked;
      return typeof nsMakeJoinLink === 'function' ? nsMakeJoinLink(live) : '';
    } catch (e) { return ''; }
  }
  window.aymJoinQrRender = function(){
    try {
      var host = document.getElementById('nsJoinQrHost');
      if (!host) return false;
      nsJoinQrFollowsCloudSave();
      if (!nsJoinQrAvailable()) { host.hidden = true; return false; }
      var link = nsJoinQrLink();
      if (!link) { host.hidden = true; return false; }
      var img = document.getElementById('nsJoinQrImage');
      if (img) {
        var url = (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.qr && typeof LedgerFeatures.qr.makeQrDataUrl === 'function')
          ? LedgerFeatures.qr.makeQrDataUrl(link, 5) : '';
        if (url) { img.src = url; img.classList.remove('is-hidden'); }
        else { img.removeAttribute('src'); img.classList.add('is-hidden'); }
      }
      var txt = document.getElementById('nsJoinQrLinkText');
      if (txt) txt.textContent = link;
      host.hidden = false;
      var btn = document.getElementById('nsJoinQrBtn');
      if (btn) btn.setAttribute('aria-expanded', 'true');
      try { host.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e0) {}
      return true;
    } catch (e) { return false; }
  };
  window.aymJoinQrHide = function(){
    try {
      var host = document.getElementById('nsJoinQrHost');
      if (host) host.hidden = true;
      var btn = document.getElementById('nsJoinQrBtn');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    } catch (e) {}
  };
  /* The button always (re)draws the code — saving new Cloud settings right after
     opening it used to leave the old link on screen. છુપાવો hides it again. */
  window.aymJoinQrToggle = function(){
    var host = document.getElementById('nsJoinQrHost');
    if (!host) { try { if (typeof window.openJoinQr === 'function') window.openJoinQr(); } catch (e) {} return; }
    try { window.aymJoinQrRender(); } catch (e) {}
  };
  /* Re-draw the code after a Cloud save, so a saved key never leaves an old link
     on screen. updateCloudUI runs long before this block on a real page, but the
     hook is also installed on the first render in case the load order changes. */
  function nsJoinQrFollowsCloudSave(){
    try {
      var prev = window.updateCloudUI;
      if (typeof prev !== 'function' || prev.__aymJoinQr) return;
      var wrapped = function(){
        var result = prev.apply(this, arguments);
        try {
          var host = document.getElementById('nsJoinQrHost');
          if (host && !host.hidden) window.aymJoinQrRender();
        } catch (e0) {}
        return result;
      };
      wrapped.__aymJoinQr = true;
      window.updateCloudUI = wrapped;
    } catch (e) {}
  }
  nsJoinQrFollowsCloudSave();
  setTimeout(nsJoinQrFollowsCloudSave, 1200);
  window.aymJoinQrCopy = async function(){
    var link = nsJoinQrLink();
    if (!link) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(link);
      else {
        var ta = document.createElement('textarea');
        ta.value = link; ta.setAttribute('readonly',''); ta.className = 'aym-offscreen-copy-input';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      }
      if (typeof showToast === 'function') showToast('✅ Join link કૉપિ થયો');
    } catch (e) {
      if (typeof showToast === 'function') showToast('⚠️ કૉપિ થયું નહીં — લિંક પસંદ કરીને કૉપિ કરો');
    }
  };
  window.aymJoinQrShare = async function(){
    var link = nsJoinQrLink();
    if (!link) return;
    try {
      if (navigator.share) { await navigator.share({ title: 'AYM Cloud Sync', url: link }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { window.aymJoinQrCopy(); } catch (e0) {}
  };
  window.aymJoinQrDownload = function(){
    try {
      var img = document.getElementById('nsJoinQrImage');
      if (!img || !img.src) { if (typeof showToast === 'function') showToast('⚠️ QR તૈયાર નથી'); return; }
      var a = document.createElement('a');
      a.href = img.src; a.download = 'aym-join-qr.gif';
      document.body.appendChild(a); a.click(); a.remove();
      if (typeof showToast === 'function') showToast('💾 QR સેવ થયું — હવે WhatsApp પર મોકલો');
    } catch (e) {}
  };
  try { window.aymLoginCloudPull = nsLoginCloudPull; window.aymCloudConfigured = nsCloudConfigured; } catch(e) {}
  /* The login screen can fetch the newest ledger and the user accounts itself —
     no Settings access, no Auto Sync toggle, so a second device is usable the
     moment it has the Join link (GitHub/JSONBin/Server) or a verified Admin
     session (Supabase). */
  window.aymLoginScreenPull = async function(){
    try {
      if (typeof currentSession !== 'undefined' && currentSession) return await nsAutoPullCheck(true);
      if (!nsCloudConfigured()) {
        var provider = 'jsonbin';
        try { provider = (cloudCfg && cloudCfg.provider) || 'jsonbin'; } catch(e0) {}
        try {
          showToast(provider === 'supabase'
            ? '☁️ Supabaseમાં Email OTP ચકાસ્યા પછી ડેટા આપોઆપ લવાશે (Settings → Cloud Sync).'
            : '☁️ ક્લાઉડ સેટિંગ મળ્યું નથી — Admin device નો Join link ખોલો અથવા Repo + Token ભરો.');
        } catch(e1) {}
        return false;
      }
      try { showToast('🌐 ક્લાઉડમાંથી લેટસ્ટ ડેટા લવાય છે…'); } catch(e2) {}
      var ok = await nsLoginCloudPull();
      var entryCount = 0, accountCount = 0;
      try { entryCount = Array.isArray(entries) ? entries.length : 0; } catch(e3) {}
      try { accountCount = Array.isArray(users) ? users.length : 0; } catch(e4) {}
      try {
        showToast(ok
          ? '✅ ક્લાઉડથી ' + entryCount + ' એન્ટ્રી અને ' + accountCount + ' એકાઉન્ટ લવાયાં — હવે લોગીન કરો.'
          : '⚠️ ક્લાઉડમાં હજી Ledger નથી, અથવા વાંચી શકાયું નહીં (ટોકન/Repo/Branch તપાસો).');
      } catch(e5) {}
      try { if (window.aymUpdateSimpleBackupStatus) window.aymUpdateSimpleBackupStatus(); } catch(e6) {}
      return ok;
    } catch(error) {
      try { showToast('❌ ક્લાઉડમાંથી લવી શકાયું નહીં: ' + (error && error.message ? error.message : 'ફરી પ્રયાસ કરો')); } catch(e7) {}
      return false;
    }
  };
  /* After verifying Admin credentials via mobile/email + password on any device:
     store the Supabase session, immediately fetch and merge the full cloud ledger,
     and open the Admin dashboard with all cloud data visible (no Join QR or OTP). */
  window.aymCompleteCloudAdminLogin = async function (c, result, typedPassword, opts) {
    try {
      var options = opts || {};
      var auth = result && result.session;
      var authUser = (result && result.user) || (auth && auth.user) || {};
      var admin = (result && result.admin) || {};
      if (!auth || !auth.access_token || !auth.refresh_token || !admin.organization_id) return false;
      var last10 = function (v) { var d = String(v == null ? '' : v).replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : d; };

      window.aymPartyReadOnlyCloud = false;
      try { if(window.aymPhoneAuthRemove)window.aymPhoneAuthRemove(); else {sessionStorage.removeItem('aym_phone_auth_v1');localStorage.removeItem('aym_phone_auth_v1');} } catch (_) {}
      try { localStorage.setItem('aym_login_door_v1', 'admin'); } catch (_) {}

      cloudCfg.provider = 'supabase';
      if (c && c.url) cloudCfg.supabaseUrl = String(c.url).trim().replace(/\/+$/, '');
      if (c && c.key) cloudCfg.supabaseAnonKey = String(c.key).trim();
      cloudCfg.supabaseOrganizationId = String(admin.organization_id).trim();
      cloudCfg.supabaseAdminEmail = String(admin.email || authUser.email || cloudCfg.supabaseAdminEmail || '').trim().toLowerCase();
      cloudCfg.supabaseTable = 'aym_cloud_ledger_snapshots';
      if (admin.sync_key) {
        cloudCfg.supabaseSyncKey = String(admin.sync_key).trim();
        nsSyncKeyResolved = cloudCfg.supabaseSyncKey;
      }
      cloudCfg.autoSync = true;
      cloudCfg.realtime = true;
      saveCloudConfig(cloudCfg);

      supabaseSaveSession(auth);
      window.aymSupabaseCloudAuthorized = true;

      for (var w = 0; w < 15 && nsSyncBusy; w++) {
        await new Promise(function (resolve) { setTimeout(resolve, 200); });
      }
      if (!nsSyncBusy) {
        nsSyncBusy = true;
        try {
          var row = await supabaseFetchRow();
          if (row && row.data) {
            await nsMergeApply(row.data);
          }
        } catch (_) {}
        nsSyncBusy = false;
      }

      if (options.alreadyLoggedIn) {
        try { if (typeof nsClearCloudAttention === 'function') nsClearCloudAttention(); } catch (_) {}
        try { if (typeof updateCloudUI === 'function') updateCloudUI(); } catch (_) {}
        try { if (typeof setupRealtimeSync === 'function') setupRealtimeSync(); } catch (_) {}
        try { nsRefreshAfterPull(); } catch (_) {}
        return true;
      }

      var adminMob10 = last10(admin.mobile || admin.username || '');
      var adminMail = String(admin.email || authUser.email || '').trim().toLowerCase();
      var adminList = (typeof users !== 'undefined' && Array.isArray(users)) ? users : [];
      var matched = adminList.find(function (x) {
        if (!x || x.role !== 'admin') return false;
        if (admin.user_id && String(x.id || '') === String(admin.user_id)) return true;
        if (adminMob10 && (last10(x.mobile) === adminMob10 || last10(x.username) === adminMob10)) return true;
        if (adminMail && String(x.email || '').trim().toLowerCase() === adminMail) return true;
        return false;
      });
      if (!matched) {
        matched = {
          id: admin.user_id || ('admin-' + Date.now()),
          username: admin.username || admin.mobile || adminMail || 'admin',
          name: admin.name || 'Admin',
          role: 'admin',
          mobile: admin.mobile || '',
          email: adminMail,
          password: (typeof aymMakeHash === 'function' && typedPassword) ? aymMakeHash(typedPassword) : '',
          updatedAt: new Date().toISOString()
        };
        if (typeof users !== 'undefined' && Array.isArray(users)) {
          users.push(matched);
          try { if (typeof save === 'function' && typeof S !== 'undefined') save(S.users, users); } catch (_) {}
        }
      } else if (typedPassword && typeof aymPwMatches === 'function' && typeof aymMakeHash === 'function' && !aymPwMatches(matched.password, typedPassword)) {
        try {
          matched.password = aymMakeHash(typedPassword);
          if (typeof save === 'function' && typeof S !== 'undefined') save(S.users, users);
        } catch (_) {}
      }

      currentSession = {
        userId: matched.id,
        username: matched.username,
        name: matched.name,
        role: 'admin',
        partyId: matched.partyId,
        loggedAt: new Date().toISOString()
      };
      try { if (typeof recordLogin === 'function') recordLogin(matched); } catch (_) {}
      try { if (typeof persistSession === 'function') persistSession(); } catch (_) {}

      var ov = document.getElementById('loginOverlay');
      if (ov) ov.classList.add('is-hidden');
      var appEl = document.getElementById('app');
      if (appEl) appEl.classList.remove('is-hidden');
      document.body.classList.remove('aym-scroll-locked');
      var pwEl = document.getElementById('loginPassword');
      if (pwEl) pwEl.value = '';
      var errEl = document.getElementById('loginError');
      if (errEl) errEl.textContent = '';

      try { if (typeof updateUserBadge === 'function') updateUserBadge(); } catch (_) {}
      try { if (typeof aymApplyBootHash === 'function') aymApplyBootHash(); } catch (_) {}
      try { if (typeof aymSeedDefaultCategories === 'function') aymSeedDefaultCategories(); } catch (_) {}
      try { if (typeof updateAdminButtons === 'function') updateAdminButtons(); } catch (_) {}
      try { if (typeof initApp === 'function') initApp(); } catch (_) {}
      try { if (typeof updateCloudUI === 'function') updateCloudUI(); } catch (_) {}
      try { if (typeof setupRealtimeSync === 'function') setupRealtimeSync(); } catch (_) {}
      try { if (typeof nsClearCloudAttention === 'function') nsClearCloudAttention(); } catch (_) {}
      try { nsRefreshAfterPull(); } catch (_) {}
      try { showToast('✅ વેરિફાઇ થયું — ક્લાઉડનો બધો ડેટા આવી ગયો!'); } catch (_) {}
      return true;
    } catch (e) {
      return false;
    }
  };
  /* Login anywhere: wrap doLogin so a first "not found" on a fresh device
     quietly pulls the accounts from the cloud and retries once. */
  try {
    if (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.identity && typeof LedgerFeatures.identity.doLogin === 'function' && !LedgerFeatures.identity.doLogin.__nsWrapped) {
      var nsOrigDoLogin = LedgerFeatures.identity.doLogin;
      var nsWrappedDoLogin = async function(){
        var r = await nsOrigDoLogin.apply(this, arguments);
        try {
          var logged = false;
          try { logged = (typeof currentSession !== 'undefined' && !!currentSession); } catch(e) {}
          if (!logged && nsCloudPullReady()) {
            try { showToast('🌐 ક્લાઉડથી એકાઉન્ટ મેળવીએ છીએ…'); } catch(e) {}
            var got = await nsLoginCloudPull();
            try { logged = (typeof currentSession !== 'undefined' && !!currentSession); } catch(e) {}
            if (!logged && got) r = await nsOrigDoLogin.apply(this, arguments);
            try {
              if (!logged) $('#loginError').textContent = 'એકાઉન્ટ મળ્યું નથી — ક્લાઉડમાંથી પણ લવી શકાયું નહીં (Repo/ટોકન તપાસો).';
            } catch(e2) {}
          } else if (logged) {
            /* Newest data on this device the moment the session opens, instead of
               waiting for the next 3.5s tick / 4s session watcher. */
            try { nsEnableAutoSyncOnLogin(); } catch(e3) {}
            /* Read the cloud now. nsBootPull is the path that also publishes what
               this device holds, but it refuses while nsBootPullDone is still set
               from a pull that ran before anyone signed in — re-arm it first. */
            try { nsLastPullTs = 0; nsBootArm(); setTimeout(function(){ try { nsBootPull(); } catch(e4) {} }, 60); } catch(e5) {}
            try { setTimeout(function(){ try { nsAutoPullCheck(true); } catch(e4) {} }, 1200); } catch(e5) {}
          }
        } catch(e) {}
        return r;
      };
      nsWrappedDoLogin.__nsWrapped = true;
      LedgerFeatures.identity.doLogin = nsWrappedDoLogin;
    }
  } catch(e) {}
  /* ---------- Party mobile: role-aware bottom dock + modules sheet ----------
     On phones the top navigation is hidden and the dock only had Home /
     Entries / Profile, so a party could not reach the modules, messages or
     the loan form at all. For party/viewer sessions the dock gains વિભાગો
     (a bottom sheet with the module list + loan form + reports) and સંદેશ. */
  function nsRoleName(){
    try { if (typeof currentSession !== 'undefined' && currentSession) return currentSession.role || ''; } catch(e) {}
    return '';
  }
  function nsCloseModuleSheet(){
    var bd = document.getElementById('nsSheetBackdrop'), sh = document.getElementById('nsModuleSheet');
    if (bd) bd.classList.remove('open');
    if (sh) sh.classList.remove('open');
    document.body.classList.remove('ns-fullscreen-module-sheet');
  }
  function nsOpenModuleSheet(){
    var bd = document.getElementById('nsSheetBackdrop');
    var sh = document.getElementById('nsModuleSheet');
    if (!bd || !sh) return;
    var list = document.getElementById('nsSheetList');
    var items = [];
    try {
      if (typeof customModules !== 'undefined' && Array.isArray(customModules)) {
        customModules.forEach(function(m){
          if (!m || !m.id) return;
          items.push({ id: m.id, label: String(m.name || '').trim() || 'લેજર', icon: m.icon || 'fa-layer-group' });
        });
      }
    } catch(e) {}
    var html = '<button type="button" class="ns-sheet-item" data-ns-act="accounts"><i class="fas fa-wallet"></i>હિસાબ વિભાગ — લેજર પ્રમાણે હિસાબો</button>';
    html += items.map(function(it){
      return '<button type="button" class="ns-sheet-item" data-ns-module="' + nsEsc(it.id) + '"><i class="fas ' + nsEsc(it.icon) + '"></i>' + nsEsc(it.label) + '</button>';
    }).join('');
    try {
      if (typeof categories !== 'undefined' && Array.isArray(categories)) {
        var usedCats = {};
        if (typeof customModules !== 'undefined' && Array.isArray(customModules)) {
          customModules.forEach(function(m){
            if (!m) return;
            if (m.givenCatId) usedCats[m.givenCatId] = 1;
            if (m.recoveryCatId) usedCats[m.recoveryCatId] = 1;
            if (m.penaltyCatId) usedCats[m.penaltyCatId] = 1;
          });
        }
        categories.forEach(function(c){
          if (!c || !c.id || usedCats[c.id]) return;
          html += '<button type="button" class="ns-sheet-item" data-ns-cat="' + nsEsc(c.id) + '"><i class="fas ' + (c.type === 'income' ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down') + '"></i>' + nsEsc(c.name) + '</button>';
        });
      }
    } catch(e) {}
    list.innerHTML = html || '<div class="fc-hint">કોઈ લેજર ઉપલબ્ધ નથી.</div>';
    list.querySelectorAll('[data-ns-module]').forEach(function(b){
      b.addEventListener('click', function(){
        nsCloseModuleSheet();
        try { sidebarAction('module:' + b.getAttribute('data-ns-module')); } catch(e) {}
      });
    });
    list.querySelectorAll('[data-ns-cat]').forEach(function(b){
      b.addEventListener('click', function(){
        var cid = b.getAttribute('data-ns-cat');
        nsCloseModuleSheet();
        try { if (typeof openPartyAccounts === 'function') openPartyAccounts('', 'cat:' + cid); } catch(e) {}
      });
    });
    list.querySelectorAll('[data-ns-act]').forEach(function(b){
      b.addEventListener('click', function(){
        nsCloseModuleSheet();
        try {
          if (b.getAttribute('data-ns-act') === 'accounts' && typeof openPartyAccounts === 'function') openPartyAccounts();
        } catch(e) {}
      });
    });
    bd.classList.add('open');
    sh.classList.add('open');
    document.body.classList.add('ns-fullscreen-module-sheet');
  }
  function nsSheetInit(){
    try {
      if (document.getElementById('nsModuleSheet')) return;
      var bd = document.createElement('div');
      bd.id = 'nsSheetBackdrop';
      bd.className = 'ns-sheet-backdrop ';
      bd.addEventListener('click', nsCloseModuleSheet);
      var sh = document.createElement('div');
      sh.id = 'nsModuleSheet';
      sh.className = 'ns-sheet ';
      sh.setAttribute('role', 'dialog');
      sh.setAttribute('aria-label', 'હિસાબના વિભાગ');
      sh.innerHTML = '<div class="ns-sheet-head"><button type="button" class="ns-sheet-back"><i class="fas fa-arrow-left" aria-hidden="true"></i><span>પાછળ</span></button><div class="ns-sheet-title">હિસાબના વિભાગ</div></div><div id="nsSheetList"></div>';
      sh.querySelector('.ns-sheet-back').addEventListener('click', nsCloseModuleSheet);
      document.body.appendChild(bd);
      document.body.appendChild(sh);
    } catch(e) {}
  }
  function nsDockSync(){
    try {
      var role = nsRoleName();
      document.body.classList.toggle('ns-party', role === 'party');
      document.body.classList.toggle('ns-viewer', role === 'viewer');
      document.body.classList.toggle('ns-admin', role === 'admin');
      nsPartyTasksSync(role);
      nsHomeGridSync(role);
      var dock = document.getElementById('wsDock');
      if (!dock) return;
      var addDockBtn = document.getElementById('wsDockAdd');
      var canAddEntry = role === 'admin';
      try {
        if (!canAddEntry && typeof window.aymPerm === 'function') canAddEntry = !!window.aymPerm('entry.add');
      } catch (e) {}
      document.body.classList.toggle('ns-can-add-entry', canAddEntry);
      if (addDockBtn) addDockBtn.classList.toggle('is-hidden', !canAddEntry);
      var show = (role === 'party' || role === 'viewer');
      var mod = document.getElementById('nsDockModules');
      var msg = document.getElementById('nsDockMessages');
      if (show && !mod) {
        var prof = document.getElementById('wsDockProfile');
        mod = document.createElement('button');
        mod.id = 'nsDockModules';
        mod.type = 'button';
        mod.innerHTML = '<i class="fas fa-layer-group" aria-hidden="true"></i>વિભાગો';
        mod.addEventListener('click', nsOpenModuleSheet);
        msg = document.createElement('button');
        msg.id = 'nsDockMessages';
        msg.type = 'button';
        msg.innerHTML = '<i class="fas fa-comments" aria-hidden="true"></i>સંદેશા<span class="ns-dock-badge is-hidden" id="nsDockMsgBadge"></span>';
        msg.addEventListener('click', function(){ try { sidebarAction('messages'); } catch(e) {} });
        if (prof && prof.parentNode === dock) { dock.insertBefore(mod, prof); dock.insertBefore(msg, prof); }
        else { dock.appendChild(mod); dock.appendChild(msg); }
      }
      if (mod) mod.classList.toggle('is-hidden', !show);
      if (msg) {
        msg.classList.toggle('is-hidden', !show);
        var badge = document.getElementById('nsDockMsgBadge');
        var srcB = document.getElementById('sidebarUnreadBadge');
        if (badge && srcB) {
          var t = (srcB.textContent || '').trim();
          var vis = !srcB.classList.contains('is-hidden') && !!t && t !== '0';
          badge.classList.toggle('is-hidden', !vis);
          if (vis) badge.textContent = t;
        }
      }
    } catch(e) {}
  }
  /* ---------- Party dashboard: every party task in one place ----------
     The party main page once had an options hub that was removed on
     request; the user now wants ALL party-doable tasks back on the party
     dashboard as one clear "મારા કાર્યો" panel (desktop + mobile). Tiles
     follow the same canonical module labels as the menu, and everything
     routes through the app's own sidebarAction handlers. */
  var nsTasksSig = '';
  function nsPartyModuleItems(){
    var items = [];
    try {
      if (typeof customModules !== 'undefined' && Array.isArray(customModules)) {
        customModules.forEach(function(m){
          if (!m || !m.id) return;
          items.push({ id: m.id, label: String(m.name || '').trim() || 'લેજર', icon: m.icon || '' });
        });
      }
    } catch(e) {}
    return items;
  }
  function nsTaskTile(act, icon, label, sub, modId){
    return '<button type="button" class="ns-task-tile" data-ns-task="' + nsEsc(act) + '"' + (modId ? ' data-ns-task-module="' + nsEsc(modId) + '"' : '') + '>' +
      '<span class="ns-task-ico"><i class="fas ' + nsEsc(icon) + '"></i>' + (act === 'messages' || act === 'loanApplications' || act === 'partyInbox' ? '<span class="ns-dock-badge is-hidden" data-ns-task-badge></span>' : '') +
      /* a Party's own applications carry their own count: the message badge is a
         different number and must never be borrowed from it */
      (act === 'myForms' ? '<span class="ns-dock-badge is-hidden" data-ns-forms-badge></span>' : '') + '</span>' +
      '<b>' + nsEsc(label) + '</b>' + (sub ? '<small>' + nsEsc(sub) + '</small>' : '') + '</button>';
  }
  function nsTasksBadgeSync(panel){
    try {
      /* Scoped to the messages tile: the Home grid now has a second badge (the Party-request
         inbox count), and a plain [data-ns-task-badge] lookup would write unread-message
         counts onto that tile instead. */
      var formsBadge = panel ? panel.querySelector('[data-ns-forms-badge]') : null;
      if (formsBadge) {
        var nForms = Number((window.aymPartySubmissionCounts || {}).forms || 0);
        formsBadge.classList.toggle('is-hidden', !nForms);
        if (nForms) formsBadge.textContent = String(nForms);
      }
      [['loanApplications', window.aymAdminFormsCount], ['partyInbox', window.aymAdminRequestsCount]].forEach(function (pair) {
        var tile = panel ? panel.querySelector('[data-ns-task="' + pair[0] + '"]') : null;
        if (!tile) return;
        var n = Number(pair[1] || 0);
        var badge = tile.querySelector('[data-ns-task-badge]');
        if (badge) {
          badge.textContent = n > 0 ? String(n) : '';
          badge.classList.toggle('is-hidden', n <= 0);
        }
        if (tile.classList && tile.classList.toggle) tile.classList.toggle('ns-task-alert', n > 0);
      });
      var badge = panel ? panel.querySelector('[data-ns-task="messages"] [data-ns-task-badge]') : null;
      var srcB = document.getElementById('sidebarUnreadBadge');
      if (!badge || !srcB) return;
      var t = (srcB.textContent || '').trim();
      var vis = !srcB.classList.contains('is-hidden') && !!t && t !== '0';
      badge.classList.toggle('is-hidden', !vis);
      if (vis) badge.textContent = t;
    } catch(e) {}
  }
  window.aymSyncPartyTasks = function(){ try { nsPartyTasksSync(window.__aymNsRole || 'party'); } catch (_) {} };
  function nsPartyTasksSync(role){
    try {
      window.__aymNsRole = role;
      var view = document.getElementById('viewPartyDashboard');
      if (!view) return;
      var show = (role === 'party' || role === 'viewer');
      var panel = document.getElementById('nsPartyTasks');
      if (!show) { if (panel) panel.remove(); nsTasksSig = ''; return; }
      var items = nsPartyModuleItems();
      var ub = document.getElementById('sidebarUnreadBadge');
      /* Message counts change frequently. Keep them out of the render signature
         so badge updates never replace the task buttons or interrupt clicks. */
      var sig = role + '|party-tasks-v5|' + (window.aymPartyCanReview ? 'review|' : '') + items.map(function(i){ return i.id + ':' + i.label; }).join('|');
      if (panel && sig === nsTasksSig) { nsTasksBadgeSync(panel); return; }
      nsTasksSig = sig;
      if (!panel) {
        panel = document.createElement('div');
        panel.id = 'nsPartyTasks';
        panel.className = 'ns-party-tasks ';
        var grid = view.querySelector('.party-dash-grid');
        if (grid && grid.parentNode === view) view.insertBefore(panel, grid.nextSibling);
        else view.insertBefore(panel, view.firstChild);
      }
      var icons = { 'કુલ સભ્ય ફી': 'fa-ticket-alt', 'વિતરણનો હિસાબ': 'fa-gift', 'લોનનો હિસાબ': 'fa-landmark' };
      var subs = { 'કુલ સભ્ય ફી': 'મારી સભ્ય ફીની નોંધો', 'વિતરણનો હિસાબ': 'વિતરણની વિગત', 'લોનનો હિસાબ': 'મારી લોન અને હપ્તા' };
      var html = '<div class="ns-party-tasks-head"><i class="fas fa-th-large"></i>મારા કાર્યો</div><div class="ns-party-tasks-grid">';
      html += nsTaskTile('accounts', 'fa-wallet', 'હિસાબ વિભાગ', 'લેજર પ્રમાણે હિસાબો');
      html += nsTaskTile('entries', 'fa-list-ul', 'મારો હિસાબ', 'બધી એન્ટ્રી અને વિગત');
      items.forEach(function(it){
        html += nsTaskTile('module', it.icon || icons[it.label] || 'fa-layer-group', it.label, subs[it.label] || 'લેજરનો હિસાબ', it.id);
      });
      html += nsTaskTile('loanForm', 'fa-file-alt', 'લોન અરજી ફોર્મ', 'નવી લોન અરજી કરો');
      html += nsTaskTile('guarantorChange', 'fa-user-shield', 'જામીનદાર બદલી ફોર્મ', 'જામીનદાર બદલવાની અરજી');
      if (window.aymPartyReadOnlyCloud) html += nsTaskTile('partyRequestForm', 'fa-envelope-open-text', 'વિનંતી ફોર્મ', 'એડમિનને નવી વિનંતી મોકલો');
      html += nsTaskTile('messages', 'fa-comments', 'સંદેશા', 'Admin સાથે વાત');
      /* what the Party sent, and where each application stands: a form that
         vanishes into the Admin's inbox is a form he cannot trust */
      if (window.aymPartyReadOnlyCloud) html += nsTaskTile('myForms', 'fa-file-signature', 'મારી અરજીઓ', 'મોકલેલી અરજી અને સ્થિતિ');
      /* only for a member the Admin has made a reviewer: the flag comes from the
         server, so the tile cannot be switched on from the browser */
      if (window.aymPartyCanReview) html += nsTaskTile('reviewForms', 'fa-clipboard-check', 'અરજી ચકાસો', 'લોન / જામીન અરજી પર નિર્ણય');
      html += nsTaskTile('reports', 'fa-chart-bar', 'રિપોર્ટ', 'મારો રિપોર્ટ બનાવો');
      /* પાર્ટી પાસેથી બેકઅપ કાઢી નાખ્યો: નકલમાં પૂરો હિસાબ ઊઠે, અને રીસ્ટોર
 પાર્ટી ડિવાઇસ ઉપરથી ચાલે તો સૌની હિસાબ-નકલ બદલાઈ જવાનો ભય. */
      html += nsTaskTile('profile', 'fa-user', 'મારી પ્રોફાઇલ', 'માહિતી અને પાસવર્ડ');
      html += '</div>';
      panel.innerHTML = html;
      panel.querySelectorAll('[data-ns-task]').forEach(function(b){
        b.addEventListener('click', function(){
          var act = b.getAttribute('data-ns-task');
          try {
            if (act === 'module') sidebarAction('module:' + b.getAttribute('data-ns-task-module'));
            else if (act === 'accounts') { if (typeof openPartyAccounts === 'function') openPartyAccounts(); }
            else if (act === 'partyRequestForm') { if (window.AYMPartyRequests && typeof window.AYMPartyRequests.showPartyForm === 'function') window.AYMPartyRequests.showPartyForm(); }
            else if (act === 'reports') { if (typeof openReportsGenerator === 'function') openReportsGenerator(); }
            else if (act === 'reviewForms') { if (typeof window.aymReviewerOpen === 'function') window.aymReviewerOpen(); }
            else if (act === 'myForms') { if (window.AYMPartyRequests && typeof window.AYMPartyRequests.showMyStatus === 'function') window.AYMPartyRequests.showMyStatus(); }
            else sidebarAction(act);
          } catch(e) {}
        });
      });
      nsTasksBadgeSync(panel);
    } catch(e) {}
  }
  /* ---------- Mobile home menu grid (admin) ----------
     App-style home screen: big icon tiles for every main function.
     Tiles route through sidebarAction like everything else, so each
     opens as its own full-screen page on mobile (see nsPageSync). */
  var nsHomeGridSig = '';
  var nsHomeGridBaseSig = '';
  function nsHomeGridSync(role){
    try {
      var view = document.getElementById('viewHome');
      if (!view) return;
      var panel = document.getElementById('nsHomeGrid');
      if (role !== 'admin') { if (panel) panel.remove(); nsHomeGridSig = ''; nsHomeGridBaseSig = ''; return; }
      var items = nsPartyModuleItems();
      var nsInboxCount = 0; try { nsInboxCount = Number(window.aymAdminInboxCount || 0); } catch (eI) {}
      var baseSig = 'admin|' + items.map(function(i){ return i.id + ':' + i.label; }).join('|');
      var sig = baseSig + '|i:' + nsInboxCount;
      if (panel && baseSig === nsHomeGridBaseSig) {
        nsHomeGridSig = sig;
        nsTasksBadgeSync(panel);
        return;
      }
      nsHomeGridBaseSig = baseSig;
      nsHomeGridSig = sig;
      if (!panel) {
        panel = document.createElement('div');
        panel.id = 'nsHomeGrid';
        panel.className = 'ns-party-tasks ';
        var dash = document.getElementById('dashboardContainer');
        if (dash && dash.parentNode === view) view.insertBefore(panel, dash.nextSibling);
        else view.insertBefore(panel, view.firstChild);
      }
      var icons = { 'કુલ સભ્ય ફી': 'fa-ticket-alt', 'વિતરણનો હિસાબ': 'fa-gift', 'લોનનો હિસાબ': 'fa-landmark' };
      var html = '<div class="ns-party-tasks-head"><i class="fas fa-th-large"></i>મેનુ — બધા ફંક્શન</div><div class="ns-home-grid">';
      html += nsTaskTile('entries', 'fa-list-ul', 'એન્ટ્રી — હિસાબ', 'બધી એન્ટ્રી જુઓ');
      html += nsTaskTile('add', 'fa-plus-circle', 'નવી એન્ટ્રી', 'આવક / ખર્ચ નોંધો');
      html += nsTaskTile('accounts', 'fa-wallet', 'હિસાબ વિભાગ', 'લેજર પ્રમાણે હિસાબો');
      items.forEach(function(it){
        html += nsTaskTile('module', it.icon || icons[it.label] || 'fa-layer-group', it.label, 'લેજરનો હિસાબ', it.id);
      });
      html += nsTaskTile('loanForm', 'fa-file-alt', 'લોન ખાતાં', 'લોન ચઢાવો કે જુઓ');
      /* એડમિનનું પાર્ટી-અરજી ઇન્બૉક્સ પહેલાં જમણા નીચેના ખૂણામાં floating pill હતું — એ
 લેજરના કાર્ડ અને dock ઉપર આવી જતું. હવે એ આ મેનુની ટાઇલ છે; રાહ જોતી અરજીઓનો
 આંકડો એ ટાઇલના badge તરીકે દેખાય છે. */
      html += nsTaskTile('loanApplications', 'fa-file-lines', 'લોન અરજીઓ', 'નિર્ણય બાકી અરજીઓ');
      html += nsTaskTile('partyInbox', 'fa-comments', 'વિનંતીઓ', 'પાર્ટીના સંદેશા અને સ્થિતિ');
      html += nsTaskTile('guarantorChange', 'fa-user-shield', 'જામીનદાર બદલી', 'બદલીના ફોર્મ');
      html += nsTaskTile('messages', 'fa-comments', 'સંદેશા', 'પાર્ટીના સંદેશા');
      html += nsTaskTile('reports', 'fa-chart-bar', 'રિપોર્ટ', 'રિપોર્ટ બનાવો');
      html += nsTaskTile('backup', 'fa-cloud-upload-alt', 'બેકઅપ', 'ડેટા સેવ કરો');
      html += nsTaskTile('profile', 'fa-user', 'મારી પ્રોફાઇલ', 'માહિતી / પાસવર્ડ');
      html += nsTaskTile('settings', 'fa-cog', 'સેટિંગ્સ', 'બધી ગોઠવણ');
      html += '</div>';
      panel.innerHTML = html;
      panel.querySelectorAll('[data-ns-task]').forEach(function(b){
        b.addEventListener('click', function(){
          var act = b.getAttribute('data-ns-task');
          try {
            if (act === 'module') sidebarAction('module:' + b.getAttribute('data-ns-task-module'));
            else if (act === 'accounts') { if (typeof openPartyAccounts === 'function') openPartyAccounts(); }
            else if (act === 'add') { var da = document.getElementById('wsDockAdd'); if (da) da.click(); }
            else if (act === 'loanApplications') { if (window.AYMPartyRequests && window.AYMPartyRequests.showAdminForms) window.AYMPartyRequests.showAdminForms(); }
            else if (act === 'partyInbox') { if (window.AYMPartyRequests && window.AYMPartyRequests.showAdminInbox) window.AYMPartyRequests.showAdminInbox(); }
            else if (act === 'reports') { if (typeof openReportsGenerator === 'function') openReportsGenerator(); else sidebarAction('reports'); }
            else sidebarAction(act);
          } catch(e) {}
        });
      });
      nsTasksBadgeSync(panel);
    } catch(e) {}
  }

  /* ---------- Phone/browser Back button ----------
     Every view change is recorded (MutationObserver on the views) and
     mirrored into history, so pressing Back closes an open modal or
     sheet first, then walks back through the views, and only leaves
     the app at the root. Works for Android's back gesture/button and
     desktop browser Back alike; degrades silently where history
     pushState is unavailable (e.g. file://). */
  var nsNavStack = [], nsNavBusy = false, nsLastModuleId = '';
  function nsCurrentViewId(){
    var v = document.querySelector('.view-section.active');
    if (v) return v.id;
    var f = null;
    document.querySelectorAll('.view-section').forEach(function(x){ if (!f && x.offsetParent !== null) f = x; });
    return f ? f.id : '';
  }
  function nsRecordNav(){
    if (nsNavBusy) return;
    var id = nsCurrentViewId();
    if (!id) return;
    if (id === 'viewCustomModule') { try { if (typeof currentModuleId !== 'undefined' && currentModuleId) nsLastModuleId = currentModuleId; } catch(e) {} }
    if (nsNavStack[nsNavStack.length - 1] !== id) {
      nsNavStack.push(id);
      if (nsNavStack.length > 40) nsNavStack.shift();
      try { history.pushState({ nsNav: id }, '', location.href); } catch(e) {}
    }
  }
  var NS_VIEW_NAMES = { viewHome: 'home', viewPartyDashboard: 'home', viewEntries: 'entries', viewReports: 'reports', viewMessages: 'messages', viewLoanForm: 'loanForm', viewGuarantorChange: 'guarantorChange' };
  function nsGoToView(id){
    try {
      if (id === 'viewCustomModule') {
        if (nsLastModuleId && typeof switchView === 'function') { switchView('module:' + nsLastModuleId); return; }
        if (typeof sidebarAction === 'function') { sidebarAction('home'); return; }
      }
      var name = NS_VIEW_NAMES[id];
      if (name && typeof switchView === 'function') switchView(name);
    } catch(e) {}
  }
  function nsOpenModalEl(){
    var found = null;
    document.querySelectorAll('.modal-overlay,.entry-modal-overlay').forEach(function(m){
      if (found) return;
      if (!m.classList.contains('is-hidden') && getComputedStyle(m).display !== 'none') found = m;
    });
    return found;
  }
  function nsCloseModalEl(m){
    var btn = m.querySelector('.modal-close,.em-close');
    if (!btn) {
      var btns = m.querySelectorAll('button');
      for (var i = 0; i < btns.length; i++) { if (/[×✕]/.test(btns[i].textContent || '')) { btn = btns[i]; break; } }
    }
    if (btn) { btn.click(); return; }
    m.classList.add('is-hidden');
  }
  /* ---------- Mobile full-screen pages ----------
     Every non-root view gets a page header (Back + title) injected as
     its first element; while such a view is active on a phone the body
     carries .ns-mpage, which (per the CSS) hides the bottom dock so the
     view reads as its own separate full-screen page. The Back button
     uses the same history stack as the phone Back button. */
  var NS_PAGE_TITLES = {
    viewEntries: 'એન્ટ્રી — હિસાબ',
    viewReports: 'રિપોર્ટ',
    viewMessages: 'સંદેશા',
    viewLoanForm: 'લોન અરજી ફોર્મ',
    viewGuarantorChange: 'જામીનદાર બદલી ફોર્મ',
    viewCustomModule: 'વિભાગ'
  };
  var NS_ROOT_VIEWS = { viewHome: 1, viewPartyDashboard: 1 };
  function nsPageSync(){
    try {
      var id = nsCurrentViewId();
      var isPage = !!(id && !NS_ROOT_VIEWS[id]);
      var isMobilePage = isPage && window.matchMedia('(max-width:1023.98px)').matches;
      document.body.classList.toggle('ns-fullscreen-view', isPage);
      document.body.classList.toggle('ns-mpage', isMobilePage);
      if (isPage) document.body.classList.remove('sidebar-open');
      if (isPage) {
        var view = document.getElementById(id);
        var titleEl = view ? view.querySelector('.ns-pagebar-title') : null;
        if (titleEl) {
          var t = NS_PAGE_TITLES[id] || '';
          if (id === 'viewCustomModule') {
            var mt = document.getElementById('customModuleTitle');
            if (mt && mt.textContent.trim()) t = mt.textContent.trim();
          }
          if (id === 'viewLoanForm') {
            var loanEditor = document.getElementById('loanFormEditorView');
            var loanTitle = document.getElementById('loanFormEditorTitle');
            if (loanEditor && getComputedStyle(loanEditor).display !== 'none' && loanTitle && loanTitle.textContent.trim()) t = loanTitle.textContent.trim();
          }
          if (id === 'viewGuarantorChange') {
            var gcEditor = document.getElementById('gcEditorView');
            var gcTitle = document.getElementById('gcEditorTitle');
            if (gcEditor && getComputedStyle(gcEditor).display !== 'none' && gcTitle && gcTitle.textContent.trim()) t = gcTitle.textContent.trim();
          }
          /* Page headings are translated here and opted out of the async
             page-wide i18n observer, preventing Gujarati/English ping-pong. */
          var displayTitle = t;
          if (id !== 'viewCustomModule' && typeof window.aymTranslate === 'function') {
            try { displayTitle = window.aymTranslate(t); } catch(e) {}
          }
          if (displayTitle && titleEl.textContent !== displayTitle) titleEl.textContent = displayTitle;
        }
      }
    } catch(e) {}
  }
  function nsPageBarsInit(){
    document.querySelectorAll('.view-section').forEach(function(view){
      if (view.querySelector('.ns-pagebar')) return;
      var bar = document.createElement('div');
      bar.className = 'ns-pagebar ';
      bar.innerHTML = '<button type="button" class="ns-pagebar-back"><i class="fas fa-arrow-left"></i> પાછળ</button><span class="ns-pagebar-title" data-no-i18n="true"></span><div class="ns-pagebar-actions" role="toolbar" aria-label="પેજના વિકલ્પો"></div>';
      var back = bar.querySelector('.ns-pagebar-back');
      back.addEventListener('click', function(){
        var modal = nsOpenModalEl();
        if (modal) { nsCloseModalEl(modal); return; }
        var loanEd = document.getElementById('loanFormEditorView');
        if (view.id === 'viewLoanForm' && loanEd && getComputedStyle(loanEd).display !== 'none' && typeof backToLoanFormList === 'function') {
          backToLoanFormList();
          return;
        }
        var gcEd = document.getElementById('gcEditorView');
        if (view.id === 'viewGuarantorChange' && gcEd && getComputedStyle(gcEd).display !== 'none' && typeof backToGcList === 'function') {
          backToGcList();
          return;
        }
        if (nsNavStack.length > 1) { try { history.back(); return; } catch(e) {} }
        try { if (typeof sidebarAction === 'function') sidebarAction('home'); } catch(e) {}
      });
      view.insertBefore(bar, view.firstChild);
    });
  }
  function nsBackInit(){
    try { history.replaceState({ nsNav: 'root' }, '', location.href); } catch(e) {}
    nsPageBarsInit();
    var kick = function(){ setTimeout(function(){ nsRecordNav(); nsPageSync(); }, 80); };
    setInterval(nsPageSync, 1500);
    try {
      var mo = new MutationObserver(kick);
      document.querySelectorAll('.view-section').forEach(function(v){ mo.observe(v, { attributes: true, attributeFilter: ['class', 'style'] }); });
    } catch(e) {}
    kick();
    window.addEventListener('popstate', function(){
      if (document.body.classList.contains('ns-fullscreen-menu-open')) {
        try { if (typeof window.aymCloseFullscreenMenu === 'function') window.aymCloseFullscreenMenu(); } catch(e) {}
        try { history.pushState({ nsNav: 'menu' }, '', location.href); } catch(e) {}
        return;
      }
      var sheet = document.getElementById('nsModuleSheet');
      if (sheet && sheet.classList.contains('open')) {
        nsCloseModuleSheet();
        try { history.pushState({ nsNav: 'sheet' }, '', location.href); } catch(e) {}
        return;
      }
      var modal = nsOpenModalEl();
      if (modal) {
        nsCloseModalEl(modal);
        try { history.pushState({ nsNav: 'modal' }, '', location.href); } catch(e) {}
        return;
      }
      var activeView = document.querySelector('.view-section.active');
      if (activeView && activeView.id === 'viewLoanForm') {
        var loanEd = document.getElementById('loanFormEditorView');
        if (loanEd && getComputedStyle(loanEd).display !== 'none' && typeof backToLoanFormList === 'function') {
          backToLoanFormList();
          try { history.pushState({ nsNav: 'viewLoanForm' }, '', location.href); } catch(e) {}
          return;
        }
      }
      if (activeView && activeView.id === 'viewGuarantorChange') {
        var gcEd = document.getElementById('gcEditorView');
        if (gcEd && getComputedStyle(gcEd).display !== 'none' && typeof backToGcList === 'function') {
          backToGcList();
          try { history.pushState({ nsNav: 'viewGuarantorChange' }, '', location.href); } catch(e) {}
          return;
        }
      }
      nsNavStack.pop();
      var prev = nsNavStack[nsNavStack.length - 1];
      if (prev) {
        nsNavBusy = true;
        nsGoToView(prev);
        setTimeout(function(){ nsNavBusy = false; }, 400);
        try { history.pushState({ nsNav: prev }, '', location.href); } catch(e) {}
      }
      /* at the root: do nothing — the next Back leaves the app normally */
    });
  }

  nsSheetInit();
  nsBackInit();
  nsDockSync();
  setInterval(nsDockSync, 2000);

  nsEnsureLiveLinkSync();
  nsTryJoinFromHash();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', nsTrySyncConfigFile);
  else nsTrySyncConfigFile();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', nsServerUiInit); else nsServerUiInit();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', nsGhUiInit); else nsGhUiInit();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', nsJoinUiInit); else nsJoinUiInit();
})();
