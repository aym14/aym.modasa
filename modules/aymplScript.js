
/* =====================================================================
   AYM PartyLink v1 — “એક વ્યક્તિ, અનેક ખાતાં”
   ---------------------------------------------------------------------
 શું કરે છે:
   1) એક જ મોબાઇલ નંબર ઘણી પાર્ટીમાં મંજૂર (અગાઉ બ્લોક થતું)
   2) પાર્ટી ઉમેરતી વખતે જ “આ નંબર પહેલેથી N ખાતામાં છે” પેનલ
   3) લોગિન પછી ખાતું પસંદ કરવાની સ્ક્રીન (એક જ વ્યક્તિના અનેક ખાતાં હોય તો)
   4) હેડરમાં ખાતાં બદલવાનું સ્વિચર — ફરી લોગિનની જરૂર નહીં
   5) એડમિન માટે ડુપ્લિકેટ/જોડાણ મેનેજર + બેકઅપ સાથે મર્જ
   ---------------------------------------------------------------------
 કંઈ પણ તોડે નહીં એ રીતે લખેલું છે: બધું try/catch માં, જૂના ફંક્શન
 ઉપર wrapper, અને ડેટામાં ફક્ત વૈકલ્પિક ફીલ્ડ (personId, email) ઉમેરે.
   ===================================================================== */
(function () {
  'use strict';
  if (window.AYMPL) return;

  var LS_ALLOW = 'aympl_allow_same_mobile_v1';
  var allowSame = true;
  try { var _a = localStorage.getItem(LS_ALLOW); if (_a !== null) allowSame = (_a === '1'); } catch (e) {}

  /* ---------------- helpers ---------------- */
  /* એપની મુખ્ય સ્ક્રિપ્ટ પરથી આવતું સ્પષ્ટ bridge (window.LedgerRuntime).
     આ બ્લોક પોતાના <script> માં ચાલે છે, એટલે એ સ્ક્રિપ્ટના `let` સીધા દેખાતા નથી.
     પહેલાં એ કામ eval કરતું હતું — એ CSP સાથે મેળ ખાતું નહોતું, અને ખોટું નામ
     આપો તો ફંક્શન પણ ચૂપચાપ બદલાઈ જતું. હવે નામની યાદી bridge માં જ છે. */
  var RT = window.LedgerRuntime || { read: function (n, d) { return d; }, write: function () { return false; } };
  function G(n, d) { return RT.read(n, d); }
  function SET(n, v) { return RT.write(n, v); }
  function LF() { return G('LedgerFeatures', null); }
  function CS() { return G('currentSession', null); }

  function q(s, r) { try { return (r || document).querySelector(s); } catch (e) { return null; } }
  function qa(s, r) { try { return Array.prototype.slice.call((r || document).querySelectorAll(s)); } catch (e) { return []; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function toast(m) { try { var f = G('showToast'); if (typeof f === 'function') return f(m); } catch (e) {} }
  function P() { var a = G('parties', []); return Array.isArray(a) ? a : []; }
  function E() { var a = G('entries', []); return Array.isArray(a) ? a : []; }
  function U() { var a = G('users', []); return Array.isArray(a) ? a : []; }
  function persist() { try { var f = G('persistAll'); if (typeof f === 'function') f(); } catch (e) {} }
  function call(n, a, b, c) { try { var f = G(n); if (typeof f === 'function') return f(a, b, c); } catch (e) {} }
  function nMob(v) {
    try { var f = G('normalizeMobile'); if (typeof f === 'function') { var m = f(v); if (m) return m; } } catch (e) {}
    var d = String(v || '').replace(/\D/g, '');
    return d ? '+91' + d.slice(-10) : '';
  }
  function nMail(v) { return String(v || '').trim().toLowerCase(); }
  function money(v) {
    var n = Math.abs(Math.round(Number(v) || 0));
    try { return '₹' + n.toLocaleString('en-IN'); } catch (e) { return '₹' + n; }
  }
  function pid(p) { return p && p.id ? String(p.id) : ''; }

  /* વ્યક્તિની ઓળખ: personId (મેન્યુઅલ જોડાણ) → નંબર → ઇમેલ → પોતાનું id */
  function personKey(p) {
    if (!p) return '';
    if (p.personId) return 'P:' + p.personId;
    var m = nMob(p.mobile); if (m) return 'M:' + m;
    var em = nMail(p.email); if (em) return 'E:' + em;
    return 'I:' + pid(p);
  }
  function groupOf(p) {
    var k = personKey(p); if (!k) return p ? [p] : [];
    return P().filter(function (x) { return personKey(x) === k; });
  }
  function sameMobile(mob, exId) {
    var m = nMob(mob); if (!m) return [];
    return P().filter(function (p) { return pid(p) !== exId && nMob(p.mobile) === m; });
  }
  function partyById(id) { return P().filter(function (p) { return pid(p) === id; })[0] || null; }
  function partyNet(id) {
    var n = 0;
    E().forEach(function (e) {
      if (!e || e.partyId !== id) return;
      var a = parseFloat(e.amount) || 0;
      n += (e.type === 'income' ? a : -a);
    });
    return n;
  }
  function netLabel(n) {
    if (!n) return { t: '₹0', tone: 'neutral' };
    return n > 0 ? { t: money(n) + ' જમા', tone: 'credit' } : { t: money(n) + ' બાકી', tone: 'due' };
  }
  function normName(s) { return String(s || '').toLowerCase().replace(/[\s.\-_()]+/g, ''); }

  /* =================================================================
     1) એક જ નંબર ઘણી પાર્ટીમાં — બ્લોક હટાવો
     ================================================================= */
  function patchMobileInUse() {
    try {
      var LFR = LF(); var sh = LFR && LFR.shell;
      if (!sh || typeof sh.mobileInUse !== 'function' || sh.mobileInUse.__aympl) return;
      var orig = sh.mobileInUse;
      var wrapped = function (mobile, exUser, exParty) {
        if (allowSame && mobile && sameMobile(mobile, exParty || '').length) return false;
        return orig.apply(this, arguments);
      };
      wrapped.__aympl = true;
      sh.mobileInUse = wrapped;
    } catch (e) {}
  }

  /* =================================================================
     2) પાર્ટી ઉમેરવાના ફોર્મ નીચે “ડુપ્લિકેટ પેનલ”
     ================================================================= */
  function renderHint(box, mobVal) {
    if (!box) return;
    var digits = String(mobVal || '').replace(/\D/g, '');
    if (digits.length < 10) { box.classList.add('is-hidden'); box.innerHTML = ''; box.dataset.mode = 'same'; return; }
    var dups = sameMobile(mobVal, '');
    if (!dups.length) { box.classList.add('is-hidden'); box.innerHTML = ''; box.dataset.mode = 'same'; return; }
    var rows = dups.map(function (p) {
      var n = netLabel(partyNet(p.id));
      return '<div class="aympl-row"><span class="aympl-dot"></span>' +
        '<span class="aympl-nm">' + esc(p.name) + '<i>પાર્ટી ' + esc(pid(p).slice(-5)) + '</i></span>' +
        '<span class="aympl-amt aympl-net-balance aympl-net-balance--' + n.tone + '">' + n.t + '</span></div>';
    }).join('');
    var modeNow = box.dataset.mode || 'same';
    box.classList.remove('is-hidden');
    box.innerHTML =
      '<div class="aympl-warn">' +
        '<div class="aympl-wt"><i class="fas fa-triangle-exclamation"></i><span>આ નંબર પહેલેથી ' + dups.length + ' ખાતામાં છે</span></div>' +
        rows +
        '<label class="aympl-opt"><input type="radio" name="' + box.id + '_m" value="same"' + (modeNow === 'same' ? ' checked' : '') + '>' +
          '<span><b>એ જ વ્યક્તિ છે</b> — એક જ લોગિનમાં બધાં ખાતાં આવશે</span></label>' +
        '<label class="aympl-opt"><input type="radio" name="' + box.id + '_m" value="separate"' + (modeNow === 'separate' ? ' checked' : '') + '>' +
          '<span><b>અલગ વ્યક્તિ છે</b> — અલગ રાખો (નામમાં ગામ/ઓળખ ઉમેરો)</span></label>' +
        '<input type="email" class="aympl-email" placeholder="ઇમેલ આઇડી (OTP લોગિન માટે — વૈકલ્પિક)">' +
      '</div>';
    qa('input[type=radio]', box).forEach(function (r) {
      r.addEventListener('change', function () { box.dataset.mode = this.value; });
    });
  }

  function ensureHint(mobSel) {
    var mob = q(mobSel);
    if (!mob || mob.__aymplHint) return;
    var box = document.createElement('div');
    box.className = 'aympl-hint is-hidden';
    box.id = 'aymplHint_' + mobSel.replace(/[^a-zA-Z0-9]/g, '');
    box.dataset.mode = 'same';
    /* ફોર્મમાં જગ્યા હોય તો પેનલ પૂરી પહોળાઈએ દેખાય */
    var host = mob.closest('.inline-add') || mob.parentNode;
    if (host === mob.parentNode) host.insertBefore(box, mob.nextSibling);
    else mob.parentNode.insertBefore(box, mob.nextSibling);
    mob.__aymplHint = box;
    var refresh = function () { renderHint(box, mob.value); };
    mob.addEventListener('input', refresh);
    mob.addEventListener('change', refresh);
    mob.addEventListener('blur', refresh);
  }

  /* નવી પાર્ટી બન્યા પછી: “અલગ વ્યક્તિ” કે ઇમેલ લાગુ કરો */
  function wrapAdd(fnName) {
    try {
      var LFR = LF(); var st = LFR && LFR.settings;
      if (!st || typeof st[fnName] !== 'function' || st[fnName].__aympl) return;
      var orig = st[fnName];
      var wrapped = function () {
        var before = P().map(pid);
        var r = orig.apply(this, arguments);
        try {
          var added = P().filter(function (p) { return before.indexOf(pid(p)) < 0; });
          added.forEach(function (np) {
            var mobEl = q('#newPartyMobile') || q('#quickPartyMobile');
            var box = mobEl && mobEl.__aymplHint;
            if (box) {
              if ((box.dataset.mode || 'same') === 'separate') np.personId = 'sep_' + pid(np);
              var em = q('.aympl-email', box);
              if (em && em.value && !np.email) np.email = nMail(em.value);
              box.dataset.mode = 'same';
              renderers.forEach(function (f) { try { f(); } catch (e) {} });
            }
          });
          if (added.length) persist();
        } catch (e) {}
        return r;
      };
      wrapped.__aympl = true;
      st[fnName] = wrapped;
    } catch (e) {}
  }

  /* =================================================================
     3) લોગિન પછી ખાતું પસંદ કરવાની સ્ક્રીન
     ================================================================= */
  function patchLogin() {
    try {
      var LFR = LF(); var id = LFR && LFR.identity;
      if (!id || typeof id.doLogin !== 'function' || id.doLogin.__aympl) return;
      var orig = id.doLogin;
      var wrapped = async function () {
        var r = await orig.apply(this, arguments);
        setTimeout(function () { try { afterLogin(); } catch (e) {} }, 420);
        return r;
      };
      wrapped.__aympl = true;
      id.doLogin = wrapped;
    } catch (e) {}
  }

  function sessionParty() {
    try {
      var cs = CS();
      if (!cs || !cs.partyId) return null;
      return partyById(cs.partyId);
    } catch (e) { return null; }
  }

  function afterLogin() {
    var me = sessionParty();
    if (!me) { return false; }
    var grp = groupOf(me);
    if (grp.length < 2) return false;
    var key = 'aympl_picked_' + pid(me);
    try { if (sessionStorage.getItem(key)) { sessionStorage.removeItem(key); return false; } } catch (e) {}
    showChooser(grp, pid(me));
    return true;
  }

  /* ---- લોગિન પકડવાની ભરોસાપાત્ર રીત ----
 એપમાં લોગિન ઘણા સ્તરે wrapped હોય છે, એટલે સેશન બદલાય એ પર નજર રાખીએ. */
  var lastSessionKey = (function () {
    var cs = CS();
    return cs ? ((cs.userId || '') + '|' + (cs.loggedAt || '')) : '';
  })();
  var chooserBusy = false;
  function watchSession() {
    try {
      var cs = CS();
      if (!cs) { lastSessionKey = ''; return; }
      var k = (cs.userId || '') + '|' + (cs.loggedAt || '');
      if (k === lastSessionKey || chooserBusy) return;
      lastSessionKey = k;
      chooserBusy = true;
      setTimeout(function () { try { afterLogin(); } catch (e) {} chooserBusy = false; }, 520);
    } catch (e) {}
  }

  function showChooser(grp, currentId) {
    closeModal('aymplChooserModal');
    var rows = grp.map(function (p) {
      var n = netLabel(partyNet(p.id));
      var on = pid(p) === currentId;
      return '<label class="aympl-pick' + (on ? ' on' : '') + '">' +
        '<input type="radio" name="aymplPick" value="' + esc(pid(p)) + '"' + (on ? ' checked' : '') + '>' +
        '<span class="aympl-pav">' + esc(String(p.name || '?').trim().charAt(0)) + '</span>' +
        '<span class="aympl-pt"><b>' + esc(p.name) + '</b><i>' + esc(p.mobile || 'નંબર નથી') + '</i></span>' +
        '<span class="aympl-pamt aympl-net-balance aympl-net-balance--' + n.tone + '">' + n.t + '</span></label>';
    }).join('');
    var html =
      '<div class="aympl-sheet" role="dialog" aria-modal="true" aria-label="ખાતું પસંદ કરો">' +
        '<div class="aympl-sheet-hd"><div><h3>કયું ખાતું ખોલવું છે?</h3>' +
        '<p>તમારા નંબર સાથે ' + grp.length + ' ખાતાં જોડાયેલાં છે</p></div>' +
        '<button type="button" class="aympl-x" data-close="1" aria-label="બંધ કરો">&times;</button></div>' +
        '<div class="aympl-picks">' + rows + '</div>' +
        '<button type="button" class="aympl-btn gold" id="aymplPickGo">આ ખાતું ખોલો</button>' +
        '<p class="aympl-note">પછી ક્યારેય પણ ઉપરના બટનથી ખાતું બદલી શકાશે — ફરી OTP નહીં.</p>' +
      '</div>';
    openModal('aymplChooserModal', html);
    qa('#aymplChooserModal .aympl-pick').forEach(function (l) {
      l.addEventListener('click', function () {
        qa('#aymplChooserModal .aympl-pick').forEach(function (x) { x.classList.remove('on'); });
        l.classList.add('on');
      });
    });
    var go = q('#aymplPickGo');
    if (go) go.addEventListener('click', function () {
      var sel = q('#aymplChooserModal input[name=aymplPick]:checked');
      var v = sel ? sel.value : currentId;
      try { sessionStorage.setItem('aympl_picked_' + currentId, '1'); } catch (e) {}
      closeModal('aymplChooserModal');
      if (v !== currentId) switchParty(v);
      else refreshSwitcher();
    });
  }

  /* =================================================================
     4) ખાતું બદલવાનું સ્વિચર
     ================================================================= */
  function switchParty(pidTo) {
    var p = partyById(pidTo);
    if (!p) return;
    try {
      var cs = CS();
      if (cs) {
        cs.partyId = pid(p);
        cs.name = p.name;
        if (p.mobile) cs.username = p.mobile;
        call('persistSession');
      }
    } catch (e) {}
    try { var af = G('activeFilters', null); if (af) af.partyName = p.name; } catch (e) {}
    try { var inp = document.getElementById('partySearchInput'); if (inp) inp.value = p.name; } catch (e) {}
    call('updatePartyFilterInfo');
    try {
      if (typeof G('renderTable') === 'function') call('renderTable');
      else call('renderPartyCategoryReport');
    } catch (e) {}
    call('updateUserBadge');
    refreshSwitcher();
    toast('🔁 ખાતું બદલ્યું: ' + p.name);
  }

  function refreshSwitcher() {
    var btn = q('#aymplSwitcherBtn');
    if (!btn) { injectSwitcher(); return; }
    var me = sessionParty();
    if (!me) { btn.classList.add('is-hidden'); return; }
    var grp = groupOf(me);
    btn.classList.remove('is-hidden');
    btn.innerHTML = '<i class="fas fa-layer-group"></i><span class="aympl-sw-name">' + esc(me.name) + '</span>' +
      (grp.length > 1 ? '<b class="aympl-sw-cnt">' + grp.length + '</b>' : '') +
      '<i class="fas fa-chevron-down aympl-sw-cr"></i>';
  }

  function injectSwitcher() {
    try {
      var actions = q('.header-actions');
      if (!actions || !sessionParty()) return;
      if (q('#aymplSwitcherBtn')) { refreshSwitcher(); return; }
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'aymplSwitcherBtn';
      btn.className = 'aympl-sw-btn';
      btn.title = 'ખાતું બદલો';
      actions.insertBefore(btn, q('#headerLogoutBtn') || null);
      btn.addEventListener('click', function (ev) { ev.stopPropagation(); openSwitcherMenu(btn); });
      refreshSwitcher();
    } catch (e) {}
  }

  function openSwitcherMenu(anchor) {
    var old = q('#aymplSwMenu'); if (old) { old.remove(); return; }
    var me = sessionParty(); if (!me) return;
    var grp = groupOf(me);
    var isAdm = !!G('isAdmin') && call('isAdmin') === true;
    var items = grp.map(function (p) {
      var n = netLabel(partyNet(p.id));
      var on = pid(p) === pid(me);
      return '<button type="button" class="aympl-mi' + (on ? ' sel' : '') + '" data-switch="' + esc(pid(p)) + '">' +
        '<span class="aympl-mav">' + esc(String(p.name || '?').trim().charAt(0)) + '</span>' +
        '<span class="aympl-mt"><b>' + esc(p.name) + '</b><i>' + esc(p.mobile || 'નંબર નથી') + '</i></span>' +
        '<span class="aympl-mamt aympl-net-balance aympl-net-balance--' + n.tone + '">' + n.t + '</span>' +
        (on ? '<i class="fas fa-check aympl-ck"></i>' : '') + '</button>';
    }).join('');
    var menu = document.createElement('div');
    menu.id = 'aymplSwMenu';
    menu.className = 'aympl-menu';
    menu.innerHTML =
      '<div class="aympl-menu-hd"><i class="fas fa-layer-group"></i> એક જ લોગિન — ' + grp.length + ' ખાતાં</div>' +
      items +
      (isAdm ? '<div class="aympl-menu-sep"></div>' +
        '<button type="button" class="aympl-mi2" data-act="manager"><i class="fas fa-code-merge"></i> ડુપ્લિકેટ / જોડાણ મેનેજર</button>' +
        '<button type="button" class="aympl-mi2" data-act="toggle"><i class="fas fa-toggle-' + (allowSame ? 'on' : 'off') + '"></i> એક નંબર ઘણી પાર્ટીમાં: <b>' + (allowSame ? 'ચાલુ' : 'બંધ') + '</b></button>' : '') +
      '<div class="aympl-menu-sep"></div>' +
      '<button type="button" class="aympl-mi2" data-act="logout"><i class="fas fa-right-from-bracket"></i> લોગ આઉટ</button>';
    document.body.appendChild(menu);
    var r = anchor.getBoundingClientRect();
    menu.style.top = (r.bottom + 8) + 'px';
    menu.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
    menu.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-switch],[data-act]') : null;
      if (!b) return;
      if (b.dataset.switch) { menu.remove(); switchParty(b.dataset.switch); return; }
      var act = b.dataset.act;
      menu.remove();
      if (act === 'manager') openManager();
      else if (act === 'toggle') { setAllow(!allowSame); toast(allowSame ? '✅ એક નંબર ઘણી પાર્ટીમાં ચાલુ' : '🔒 બંધ — ફરી બ્લોક થશે'); }
      else if (act === 'logout') { call('doLogout'); }
    });
    setTimeout(function () {
      document.addEventListener('click', function closeMenu(ev) {
        var m = q('#aymplSwMenu');
        if (m && !m.contains(ev.target) && ev.target !== anchor) { m.remove(); document.removeEventListener('click', closeMenu, true); }
      }, true);
    }, 10);
  }

  function setAllow(v) {
    allowSame = !!v;
    try { localStorage.setItem(LS_ALLOW, allowSame ? '1' : '0'); } catch (e) {}
  }

  /* =================================================================
     5) એડમિન: ડુપ્લિકેટ / જોડાણ મેનેજર
     ================================================================= */
  function dupGroupsByMobile() {
    var map = {}, out = [];
    P().forEach(function (p) {
      var m = nMob(p.mobile); if (!m) return;
      (map[m] = map[m] || []).push(p);
    });
    Object.keys(map).forEach(function (m) { if (map[m].length > 1) out.push({ key: m, list: map[m], type: 'mobile' }); });
    return out;
  }
  function nameSuggestions() {
    var out = [], seen = {};
    P().forEach(function (a) {
      if (seen[pid(a)]) return;
      var na = normName(a.name); if (na.length < 3) return;
      var mates = P().filter(function (b) {
        if (pid(b) === pid(a)) return false;
        if (personKey(a) === personKey(b)) return false;   /* પહેલેથી એક જ વ્યક્તિ */
        var nb = normName(b.name);
        return nb === na || (nb.length > 3 && na.length > 3 && (nb.indexOf(na) === 0 || na.indexOf(nb) === 0));
      });
      if (!mates.length) return;
      out.push({ list: [a].concat(mates), type: 'name' });
      [a].concat(mates).forEach(function (x) { seen[pid(x)] = 1; });
    });
    return out;
  }

  function managerHTML() {
    var byMob = dupGroupsByMobile();
    var byName = nameSuggestions();
    var noMobile = P().filter(function (p) { return !nMob(p.mobile); });

    var mobRows = byMob.length ? byMob.map(function (g) {
      return '<div class="aympl-card">' +
        '<div class="aympl-card-hd"><b>' + esc(g.list[0].name) + '</b><span class="aympl-tag ok">નંબર સરખો</span></div>' +
        '<div class="aympl-sub">' + esc(g.key) + '</div>' +
        g.list.map(function (p) {
          var n = netLabel(partyNet(p.id));
          return '<div class="aympl-pr"><span class="aympl-dot"></span><span class="aympl-pn">' + esc(p.name) + '</span>' +
            '<span class="aympl-pamt aympl-net-balance aympl-net-balance--' + n.tone + '">' + n.t + '</span></div>';
        }).join('') +
        '<div class="aympl-card-ft">' +
          '<span class="aympl-sellbl">કયું ખાતું રાખવું છે? (બાકીનું આમાં મર્જ થશે)</span>' +
          '<select class="aympl-sel" data-keep="' + esc(g.key) + '">' +
            g.list.map(function (p) { return '<option value="' + esc(pid(p)) + '">' + esc(p.name) + '</option>'; }).join('') +
          '</select>' +
          '<button type="button" class="aympl-btn ghost" data-merge="' + esc(g.key) + '">એક ખાતામાં મર્જ કરો</button>' +
        '</div>' +
        '<p class="aympl-note">એક જ વ્યક્તિના બે ખાતાં ભેગાં કરવા હોય તો મર્જ કરો — બધી એન્ટ્રી પસંદ કરેલા ખાતામાં આવી જશે (પહેલા બેકઅપ ડાઉનલોડ થશે).</p>' +
      '</div>';
    }).join('') : '<p class="aympl-empty">✅ નંબર સરખો હોય એવું કોઈ ડુપ્લિકેટ મળ્યું નથી.</p>';

    var nameRows = byName.length ? byName.map(function (g, i) {
      return '<div class="aympl-card">' +
        '<div class="aympl-card-hd"><b>' + esc(g.list[0].name) + '</b><span class="aympl-tag warn">સંભવિત એક જ વ્યક્તિ</span></div>' +
        g.list.map(function (p) {
          return '<div class="aympl-pr"><span class="aympl-dot"></span><span class="aympl-pn">' + esc(p.name) +
            ' <i>' + esc(p.mobile || 'નંબર નથી') + '</i></span></div>';
        }).join('') +
        '<div class="aympl-card-ft">' +
          '<button type="button" class="aympl-btn gold" data-link="' + i + '">એક જ વ્યક્તિ — જોડો</button>' +
          '<button type="button" class="aympl-btn ghost" data-skip="' + i + '">અલગ રાખો</button>' +
        '</div>' +
      '</div>';
    }).join('') : '<p class="aympl-empty">સરખાં નામવાળી બીજી શંકાસ્પદ જોડ નથી.</p>';

    return '<div class="aympl-sheet wide" role="dialog" aria-modal="true" aria-label="ડુપ્લિકેટ મેનેજર">' +
      '<div class="aympl-sheet-hd"><div><h3>ડુપ્લિકેટ / જોડાણ મેનેજર</h3>' +
      '<p>' + P().length + ' પાર્ટી · ' + byMob.length + ' જોડ સરખા નંબરે · ' + byName.length + ' શંકાસ્પદ</p></div>' +
      '<button type="button" class="aympl-x" data-close="1" aria-label="બંધ કરો">&times;</button></div>' +
      '<div class="aympl-tabs"><button type="button" class="on" data-tab="mob">નંબર સરખો (' + byMob.length + ')</button>' +
      '<button type="button" data-tab="name">શંકાસ્પદ નામ (' + byName.length + ')</button>' +
      '<button type="button" data-tab="nomob">નંબર વગર (' + noMobile.length + ')</button></div>' +
      '<div class="aympl-tabbody" data-body="mob">' + mobRows + '</div>' +
      '<div class="aympl-tabbody is-hidden" data-body="name">' + nameRows +
        '<p class="aympl-note">જોડ્યા પછી બંને ખાતાં એક જ “વ્યક્તિ” ગણાશે — લોગિન પછી ખાતું પસંદ કરવાની સ્ક્રીન આવશે.</p></div>' +
      '<div class="aympl-tabbody is-hidden" data-body="nomob">' +
        (noMobile.length ? noMobile.map(function (p) {
          return '<div class="aympl-pr"><span class="aympl-dot"></span><span class="aympl-pn">' + esc(p.name) + '</span>' +
            '<button type="button" class="aympl-btn mini" data-addmail="' + esc(pid(p)) + '">નંબર/ઇમેલ ઉમેરો</button></div>';
        }).join('') : '<p class="aympl-empty">બધી પાર્ટીમાં નંબર છે 👍</p>') +
      '</div>' +
    '</div>';
  }

  function openManager() {
    var isAdm = !!G('isAdmin') && call('isAdmin') === true;
    if (!isAdm) { toast('🔒 ફક્ત એડમિન'); return; }
    openModal('aymplMgrModal', managerHTML());
    var root = q('#aymplMgrModal');
    if (!root) return;

    qa('.aympl-tabs button', root).forEach(function (b) {
      b.addEventListener('click', function () {
        qa('.aympl-tabs button', root).forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        qa('.aympl-tabbody', root).forEach(function (body) {
          body.classList.toggle('is-hidden', body.dataset.body !== b.dataset.tab);
        });
      });
    });

    qa('[data-merge]', root).forEach(function (b) {
      b.addEventListener('click', async function () {
        if (b.disabled) return;
        var key = b.dataset.merge;
        var sel = q('select[data-keep="' + key + '"]', root);
        if (!sel) return;
        var keep = sel.value;
        var victims = sameMobile(key, keep).map(pid);
        if (!victims.length) return;
        if (!confirm('મર્જ કરવું છે? બેકઅપ ડાઉનલોડ થશે, પછી બધી એન્ટ્રી પસંદ કરેલા ખાતામાં આવી જશે.')) return;
        var sessionBefore = G('currentSession');
        b.disabled = true;
        try {
          if (!await backup() || G('currentSession') !== sessionBefore || call('isAdmin') !== true) return;
          var nowVictims = sameMobile(key, keep).map(pid);
          if (!partyById(keep) || JSON.stringify(nowVictims.slice().sort()) !== JSON.stringify(victims.slice().sort())) return;
          victims.forEach(function (v) { mergeParties(v, keep); });
          persist();
          toast('✅ મર્જ થયું — ' + victims.length + ' ખાતું ભેગું કર્યું');
          openManager();
          refreshSwitcher();
        } finally { b.disabled = false; }
      });
    });

    qa('[data-link]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var g = nameSuggestions()[Number(b.dataset.link)];
        if (!g) return;
        var master = g.list[0];
        var linkId = 'p_' + pid(master);
        g.list.forEach(function (p) { p.personId = linkId; });
        persist();
        toast('🔗 એક જ વ્યક્તિ સાથે જોડ્યું');
        openManager();
      });
    });

    qa('[data-skip]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var g = nameSuggestions()[Number(b.dataset.skip)];
        if (!g) return;
        g.list.forEach(function (p) { if (!p.personId) p.personId = 'sep_' + pid(p); });
        persist();
        toast('અલગ રાખ્યું ✔');
        openManager();
      });
    });

    qa('[data-addmail]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var p = partyById(b.dataset.addmail);
        if (!p) return;
        var v = prompt('મોબાઇલ નંબર (10 અંક) અથવા ઇમેલ આઇડી:', p.mobile || p.email || '');
        if (!v) return;
        if (String(v).indexOf('@') > -1) p.email = nMail(v);
        else { var m = nMob(v); if (!m) { toast('⚠️ અયોગ્ય નંબર'); return; } p.mobile = m; }
        persist();
        openManager();
      });
    });
  }

  /* બે ખાતાં એકમાં — બધો સંદર્ભ નવા ખાતા પર ખસેડો */
  function mergeParties(fromId, intoId) {
    if (!G('isAdmin') || call('isAdmin') !== true) { toast('🔒 ફક્ત એડમિન'); return; }
    if (!fromId || !intoId || fromId === intoId) return;
    try {
      E().forEach(function (e) { if (e && e.partyId === fromId) e.partyId = intoId; });
      ['loanForms', 'moduleRecords', 'guarantorChangeForms'].forEach(function (k) {
        try {
          var arr = G(k, null);
          if (Array.isArray(arr)) arr.forEach(function (r) { if (r && r.partyId === fromId) r.partyId = intoId; });
        } catch (e) {}
      });
      U().forEach(function (u) { if (u && u.partyId === fromId) u.partyId = intoId; });
      var all = P();
      if (Array.isArray(all)) SET('parties', all.filter(function (p) { return pid(p) !== fromId; }));
      call('populatePartyList');
      call('renderTable');
    } catch (e) {}
  }

  async function backup() {
    if (!G('isAdmin') || call('isAdmin') !== true) { toast('🔒 ફક્ત એડમિન'); return false; }
    var sessionBefore = G('currentSession');
    try {
      if (typeof window.aymBuildLatestBackupObject !== 'function') return false;
      // Snapshot the local state before mutation; do not sync after a merge starts.
      var data = await window.aymBuildLatestBackupObject({ syncFirst: false });
      if (G('currentSession') !== sessionBefore || call('isAdmin') !== true || !data || !LF().cloud.validateBackup(data)) return false;
      var blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'ledger-backup-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      return true;
    } catch (e) { return false; }
  }

  /* =================================================================
     modal helpers
     ================================================================= */
  function openModal(id, html) {
    closeModal(id);
    var wrap = document.createElement('div');
    wrap.id = id;
    wrap.className = 'aympl-modal';
    wrap.innerHTML = '<div class="aympl-scrim" data-close="1"></div>' + html;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (e) {
      var t = e.target;
      if (t && (t.dataset && t.dataset.close) || (t.classList && t.classList.contains('aympl-scrim'))) closeModal(id);
    });
    document.body.classList.add('aym-scroll-locked');
  }
  function closeModal(id) {
    var m = document.getElementById(id);
    if (m) m.remove();
    if (!q('.aympl-modal')) document.body.classList.remove('aym-scroll-locked');
  }

  /* =================================================================
     boot — બધું સુરક્ષિત રીતે જોડો
     ================================================================= */
  var renderers = [];
  function bootAll() {
    patchMobileInUse();
    wrapAdd('addPartyFromSettings');
    wrapAdd('saveQuickParty');
    patchLogin();
    ensureHint('#newPartyMobile');
    ensureHint('#quickPartyMobile');
    injectSwitcher();
  }

  renderers.push(function () { ensureHint('#newPartyMobile'); ensureHint('#quickPartyMobile'); });

  /* લોગિન પછી હેડરમાં સ્વિચર દેખાય એ માટે */
  try {
    var iu = LF() && LF().identity;
    if (iu && typeof iu.updateUserBadge === 'function' && !iu.updateUserBadge.__aympl) {
      var origBadge = iu.updateUserBadge;
      var wrappedBadge = function () {
        var r = origBadge.apply(this, arguments);
        setTimeout(function () { try { injectSwitcher(); } catch (e) {} }, 60);
        return r;
      };
      wrappedBadge.__aympl = true;
      iu.updateUserBadge = wrappedBadge;
    }
  } catch (e) {}

  window.AYMPL = {
    version: '1.0',
    personKey: personKey,
    groupOf: groupOf,
    switchParty: switchParty,
    _afterLogin: afterLogin,
    openChooser: function (id) { var me = partyById(id) || sessionParty(); if (!me) { toast('⚠️ ખાતું મળ્યું નથી'); return; } showChooser(groupOf(me), pid(me)); },
    openManager: openManager,
    mergeParties: mergeParties,
    backup: backup,
    allowSame: function () { return allowSame; },
    setAllow: setAllow,
    boot: bootAll
  };

  bootAll();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootAll);
  window.addEventListener('load', function () { bootAll(); setTimeout(bootAll, 600); });
  [120, 500, 1200, 2500, 5000].forEach(function (ms) { setTimeout(function () { try { bootAll(); } catch (e) {} }, ms); });
  /* સેશન મોડમાં આવે/બદલાય ત્યારે સ્વિચર હાજર રહે એ માટે હલકો ચેક */
  setInterval(function () { try { injectSwitcher(); } catch (e) {} try { watchSession(); } catch (e) {} }, 900);
})();

