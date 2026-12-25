
/* =====================================================================
   LOOK A — “લાઇટ કમાન્ડ સેન્ટર” helper
 માત્ર દેખાવ/ઢાંચો બદલે છે. ડેટા, onclick હેન્ડલર અને એપનું કામ અકબંધ.
   ===================================================================== */
(function () {
  'use strict';
  var S = {
    title: 'સેટિંગ',
    search: 'સેટિંગ શોધો…',
    addBtn: '<i class="fas fa-plus"></i> નવો સભ્ય',
    head: ['સભ્ય', 'મોબાઇલ', 'સરનામું', 'સ્થિતિ', 'ક્રિયા']
  };
  var BADGE = { tabParties: null, tabAccounts: null, tabCloud: 'બંધ', tabUpdate: 'નવું' };

  function el(id) { return document.getElementById(id); }
  function txt(node) { return node ? node.textContent.trim() : ''; }

  /* ---------- 1. સાઇડબાર હેડર: બ્રાન્ડ + ટાઇટલ ---------- */
  function fixHead() {
    var head = document.querySelector('#settingsModal .settings-sidebar-head');
    if (!head || head.dataset.laDone) return;
    var dot = head.querySelector('.dot');
    if (dot) {
      dot.innerHTML = '<i class="fas fa-gear" aria-hidden="true"></i>';
      dot.setAttribute('aria-hidden', 'true');
    }
    /* બ્રાન્ડ નામ એપના લોગો સેટિંગમાંથી */
    var org = 'Ansar Yuva Mandal';
    try {
      if (typeof logoSettings !== 'undefined' && logoSettings && logoSettings.title) org = String(logoSettings.title);
    } catch (e) {}
    try {
      var t = el('logoTitleInput');
      if (t && t.value) org = t.value;
    } catch (e) {}
    var span = head.querySelector('span:not(.dot)');
    if (span) {
      span.className = 'la-brand-txt';
      var brand = document.createElement('b');
      brand.textContent = String(S.title || '');
      var organization = document.createElement('small');
      organization.textContent = org;
      span.replaceChildren(brand, organization);
    }
    head.dataset.laDone = '1';
  }

  /* ---------- 2. શોધ-બોક્સને ખૂબસૂરત બનાવો ---------- */
  function fixSearch() {
    var input = el('settingsSearch');
    if (!input || input.dataset.laDone) return;
    var wrap = document.createElement('div');
    wrap.className = 'la-searchwrap';
    var box = document.createElement('div');
    box.className = 'la-search';
    box.innerHTML = '<i class="fas fa-magnifying-glass" aria-hidden="true"></i>';
    var kbd = document.createElement('span');
    kbd.className = 'la-kbd';
    kbd.textContent = '⌘K';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(box);
    box.appendChild(input);
    box.appendChild(kbd);
    input.setAttribute('placeholder', S.search);
    input.dataset.laDone = '1';
  }

  /* ---------- 3. મેનુમાં કાઉન્ટ બેજ + સાઇડબાર ફૂટર ---------- */
  function fixNav() {
    var nav = el('settingsNav');
    if (!nav) return;
    Object.keys(BADGE).forEach(function (id) {
      var btn = el(id);
      if (!btn) return;
      var val = BADGE[id];
      if (!val) {
        if (id === 'tabParties') {
          try { if (typeof parties !== 'undefined' && parties) val = String(parties.length); } catch (e) {}
        }
        if (id === 'tabAccounts') {
          try { if (typeof accounts !== 'undefined' && accounts) val = String(accounts.length); } catch (e) {}
        }
      }
      if (!val) return;
      var b = btn.querySelector('.la-badge');
      if (!b) { b = document.createElement('span'); b.className = 'la-badge'; btn.appendChild(b); }
      if (b.textContent !== String(val)) b.textContent = val;
    });
    if (!document.querySelector('#settingsModal .la-side-foot')) {
      var side = document.querySelector('#settingsModal .settings-sidebar');
      if (!side) return;
      var foot = document.createElement('div');
      foot.className = 'la-side-foot';
      var initial = 'એ', nm = 'એડમિન', role = '';
      try {
        if (typeof currentSession !== 'undefined' && currentSession) {
          nm = currentSession.name || currentSession.username || nm;
          role = currentSession.role === 'admin' ? 'એડમિન લોગિન' : (currentSession.role || '');
          initial = String(nm).trim().charAt(0) || 'એ';
        }
      } catch (e) {}
      var avatar = document.createElement('div');
      avatar.className = 'la-av';
      avatar.textContent = initial;
      var who = document.createElement('div');
      who.className = 'la-who';
      var nameNode = document.createElement('b');
      nameNode.textContent = nm;
      var roleNode = document.createElement('small');
      roleNode.textContent = role;
      who.appendChild(nameNode);
      who.appendChild(roleNode);
      var logout = document.createElement('button');
      logout.type = 'button';
      logout.className = 'la-out';
      logout.title = 'લોગ આઉટ';
      logout.setAttribute('aria-label', 'લોગ આઉટ');
      var logoutIcon = document.createElement('i');
      logoutIcon.className = 'fas fa-power-off';
      logoutIcon.setAttribute('aria-hidden', 'true');
      logout.appendChild(logoutIcon);
      foot.appendChild(avatar);
      foot.appendChild(who);
      foot.appendChild(logout);
      logout.addEventListener('click', function () {
        try { if (typeof doLogout === 'function') doLogout(); } catch (e) {}
      });
      side.appendChild(foot);
    }
  }

  /* ---------- 4. કન્ટેન્ટ હેડરમાં સબ-ટાઇટલ ---------- */
  function fixHeading(sub) {
    var h = document.querySelector('#settingsModal .settings-section-heading');
    if (!h) return;
    var s = h.querySelector('.la-subtitle');
    if (!s) { s = document.createElement('p'); s.className = 'la-subtitle'; h.appendChild(s); }
    if (!sub) return;
    var out = sub;
    try {
      if (typeof window.aymTranslate === 'function') out = window.aymTranslate(sub);
    } catch (_) {}
    if (out && s.textContent !== out) s.textContent = out;
  }

  /* ---------- 5. સભ્ય સૂચિ: ટૂલબાર + ટેબલ-હેડર ---------- */
  function partyWord(n) {
    var words = ['શૂન્ય', 'એક', 'બે', 'ત્રણ', 'ચાર', 'પાંચ', 'છ', 'સાત', 'આઠ', 'નવ', 'દસ'];
    if (n < words.length) return words[n];
    return String(n);
  }
  function buildPartiesChrome() {
    var section = el('settingsParties');
    if (!section) return;
    var oldSearch = section.querySelector('.aym-party-search');
    var oldCount = section.querySelector('.aym-party-search-count');
    var origInput = el('aymPartySearch');

    if (!section.querySelector('.la-toolbar')) {
      var bar = document.createElement('div');
      bar.className = 'la-toolbar';
      bar.innerHTML =
        '<div class="la-grow"><i class="fas fa-magnifying-glass" aria-hidden="true"></i>' +
        '<input type="search" id="laPartySearch" placeholder="નામ, મોબાઇલ કે સરનામાથી શોધો…" aria-label="સભ્ય શોધો">' +
        '<button type="button" class="la-clear" aria-label="શોધ ખાલી કરો"><i class="fas fa-xmark"></i></button></div>' +
        '<button type="button" class="la-pill on" data-f="all">બધા</button>' +
        '<button type="button" class="la-pill" data-f="has">લોગિન છે</button>' +
        '<button type="button" class="la-pill" data-f="no">લોગિન નથી</button>' +
        '<button type="button" class="la-add-btn">' + S.addBtn + '</button>' +
        '<div class="la-count"></div>';
      var nav = section.querySelector('.settings-panel-scroll');
      section.insertBefore(bar, nav || section.firstChild);

      var inp = bar.querySelector('#laPartySearch');
      inp.addEventListener('input', function () {
        if (origInput) {
          origInput.value = inp.value;
          try { aymFilterParties(inp.value); } catch (e) {}
        }
      });
      bar.querySelector('.la-clear').addEventListener('click', function () {
        inp.value = '';
        if (origInput) { origInput.value = ''; try { aymFilterParties('', true); } catch (e) {} }
        applyFilter(bar, 'all');
      });
      bar.querySelectorAll('.la-pill').forEach(function (p) {
        p.addEventListener('click', function () {
          applyFilter(bar, p.dataset.f);
          if (inp.value) { inp.value = ''; if (origInput) { origInput.value = ''; try { aymFilterParties('', true); } catch (e) {} } }
        });
      });
      bar.querySelector('.la-add-btn').addEventListener('click', function () {
        var nameEl = el('newPartyName');
        var mobEl = el('newPartyMobile');
        if (nameEl && !nameEl.value) { nameEl.scrollIntoView({ block: 'center' }); nameEl.focus(); return; }
        try { addPartyFromSettings(); } catch (e) {}
      });
    }

    /* શોધ અને પાર્ટી ફિલ્ટર/ક્રિયા એકસાથે Member list હેડરમાં રાખો. */
    var header = document.querySelector('#settingsModal .settings-section-heading');
    var toolbar = section.querySelector('.la-toolbar');
    var headerControls = header && header.querySelector('.la-header-party-controls');
    var searchWrap = (headerControls && headerControls.querySelector('.la-header-search')) || (toolbar && toolbar.querySelector('.la-grow'));
    var actionNodes = headerControls
      ? Array.prototype.slice.call(headerControls.querySelectorAll('.la-pill,.la-add-btn'))
      : (toolbar ? Array.prototype.slice.call(toolbar.querySelectorAll('.la-pill,.la-add-btn')) : []);
    if (header && toolbar && searchWrap) {
      if (currentTab() === 'parties') {
        if (!headerControls) {
          headerControls = document.createElement('div');
          headerControls.className = 'la-header-party-controls';
        }
        searchWrap.classList.add('la-header-search');
        if (searchWrap.parentNode !== headerControls) headerControls.appendChild(searchWrap);
        actionNodes.forEach(function (node) {
          if (node.parentNode !== headerControls) headerControls.appendChild(node);
        });
        if (headerControls.parentNode !== header) header.insertBefore(headerControls, el('wsSettingsBack'));
      } else if (headerControls) {
        searchWrap.classList.remove('la-header-search');
        var countNode = toolbar.querySelector('.la-count');
        if (searchWrap.parentNode !== toolbar) toolbar.insertBefore(searchWrap, countNode || null);
        actionNodes.forEach(function (node) {
          if (node.parentNode !== toolbar) toolbar.insertBefore(node, countNode || null);
        });
        if (headerControls.parentNode) headerControls.parentNode.removeChild(headerControls);
      }
    }

    if (!section.querySelector('.la-thead')) {
      var th = document.createElement('div');
      th.className = 'la-thead';
      th.innerHTML = S.head.map(function (h) { return '<span>' + h + '</span>'; }).join('');
      var scroll = section.querySelector('.settings-panel-scroll');
      if (scroll) section.insertBefore(th, scroll);
      else section.appendChild(th);
    }

    /* જૂની શોધ-પટ્ટી છુપાવો (કામ એ જ રહે) */
    if (oldSearch) oldSearch.classList.add('is-hidden');
    if (oldCount) oldCount.classList.add('is-hidden');
  }

  function applyFilter(bar, kind) {
    var controls = document.querySelector('#settingsModal .la-header-party-controls') || bar;
    controls.querySelectorAll('.la-pill').forEach(function (p) { p.classList.toggle('on', p.dataset.f === kind); });
    var list = el('partySettingsList');
    if (!list) return;
    list.querySelectorAll('li').forEach(function (li) {
      var show = true;
      if (kind !== 'all') {
        var has = !!li.querySelector('button[title*="લોગિન બનાવો"]') ? false : !!li.querySelector('.la-tag.ok');
        show = kind === 'has' ? has : !has;
      }
      li.classList.toggle('is-hidden', !show);
    });
  }

  /* ---------- 6. પાર્ટી પંક્તિનું ઢાંચું + લોગિન સ્થિતિ ---------- */
  var G = ['g1', 'g2', 'g3', 'g4'];
  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '—';
    if (parts.length === 1) return parts[0].slice(0, 2);
    return parts[0].charAt(0) + parts[1].charAt(0);
  }
  function decorateParties() {
    var list = el('partySettingsList');
    if (!list) return;
    var rows = list.querySelectorAll('li');
    Array.prototype.forEach.call(rows, function (li, idx) {
      if (li.dataset.laRow === '1') return;
      var info = li.querySelector('.aym-party-info');
      var actions = li.querySelector('.item-actions');
      if (!info) return;

      var name = txt(info.querySelector('.aym-pc-name span')) || txt(info.querySelector('.aym-pc-name'));
      var father = txt(info.querySelector('[data-k="father"] span'));
      father = father.replace(/^પિતા\s*:\s*/, '');
      var birth = txt(info.querySelector('[data-k="birth"] span'));
      var mobile = txt(info.querySelector('[data-k="mobile"] span'));
      var addr = txt(info.querySelector('[data-k="address"] span'));
      var occ = txt(info.querySelector('[data-k="occupation"] span'));
      if (father === '—') father = '';
      if (birth === '—') birth = '';
      if (mobile === '—') mobile = '';
      if (addr === '—') addr = '';
      if (occ === '—') occ = '';

      /* લોગિન છે કે નહીં — એપના જ બટન પરથી ખબર પડે */
      var hasKey = !!li.querySelector('button[title*="લોગિન બનાવો"]');
      var known = true;
      try { if (typeof users !== 'undefined' && (!users || !users.length)) known = false; } catch (e) {}
      /* પાર્ટીએ પોતાના ફોન પરથી રજિસ્ટ્રેશન કર્યું હોય તો એડમિન ડિવાઇસની
         local users માં એન્ટ્રી ન હોય, છતાં લોગિન સર્વર પર બનેલું હોય છે.
         registry એવા સભ્ય માટે “લોગિન બનાવો” બટન મૂકતું નથી (એટલે hasKey
         પહેલેથી false), અને સર્વર-સ્થિતિ map / registeredAt સ્ટેમ્પ એ જ
         વાત સીધી કહે છે — બંનેને અહીં પણ ગણીએ. */
      var serverLogin = false;
      try {
        var pid = String(li.id || '').replace(/^party-item-/, '');
        var statusMap = window.__aymPartyLoginStatus || {};
        if (pid && statusMap[pid] && statusMap[pid].has_login !== false) serverLogin = true;
        if (!serverLogin && pid && typeof parties !== 'undefined' && parties) {
          for (var pi = 0; pi < parties.length; pi++) {
            if (String(parties[pi].id) === pid && parties[pi].registeredAt) { serverLogin = true; break; }
          }
        }
      } catch (e) {}
      var loggedIn = serverLogin ? true : (known ? !hasKey : false);

      var av = document.createElement('div');
      av.className = 'la-avatar ' + G[idx % 4];
      av.textContent = initials(name);

      var who = document.createElement('div');
      who.className = 'la-who-cell';
      var nm = document.createElement('div');
      nm.className = 'la-name';
      var strong = document.createElement('b');
      strong.textContent = name;
      var detail = document.createElement('small');
      detail.textContent = [father ? 'પિતા: ' + father : '', birth ? 'જન્મ: ' + birth : '', occ].filter(Boolean).join(' · ');
      nm.appendChild(strong);
      nm.appendChild(detail);
      who.appendChild(av); who.appendChild(nm);

      var mob = document.createElement('div');
      mob.className = 'la-cell mono la-mob';
      mob.textContent = mobile || '—';

      var adr = document.createElement('div');
      adr.className = 'la-cell la-addr';
      adr.textContent = addr || '—';

      var st = document.createElement('div');
      var tag = document.createElement('span');
      tag.className = 'la-tag ' + (loggedIn ? 'ok' : 'warn');
      tag.textContent = loggedIn ? 'લોગિન છે' : 'લોગિન નથી';
      st.appendChild(tag);

      li.innerHTML = '';
      li.appendChild(who); li.appendChild(mob); li.appendChild(adr); li.appendChild(st);
      if (actions) li.appendChild(actions);

      /* મોબાઇલ ન હોય તો ખાલી કોષ ન દેખાય */
      if (!mobile) mob.classList.add('la-mob-empty');
      li.dataset.laRow = '1';
    });

    var count = document.querySelector('#settingsParties .la-count');
    if (count) {
      var total = rows.length;
      var withLogin = 0;
      Array.prototype.forEach.call(rows, function (li) {
        if (li.querySelector('.la-tag.ok')) withLogin++;
      });
      var t = 'કુલ ' + partyWord(total) + ' સભ્ય · ' + withLogin + ' સભ્યનું લોગિન બનેલું છે';
      if (count.textContent !== t) count.textContent = t;
    }
    fixHeading(count ? count.textContent : '');
  }

  /* ---------- 7. દરેક વિભાગનું સબ-ટાઇટલ ---------- */
  var SUBS = {
    parties: 'નામ, મોબાઇલ અને બાકી વિગત એક જ જગ્યાએ',
    accounts: 'આવક-ખર્ચના પ્રકાર, વિભાગ અને ખાતાં',
    loan: 'સ્લેબ, શરતો, હપ્તા અને દંડ',
    profile: 'તમારું નામ, મોબાઇલ અને પાસવર્ડ',
    users: 'કોણ લોગિન કરી શકે અને શું કરી શકે',
    appearance: 'ભાષા, રંગ અને અક્ષરનું કદ',
    logo: 'મંડળનું નામ, લોગો અને સહી',
    reports: 'રિપોર્ટ અને પ્રિન્ટમાં કઈ કોલમ દેખાય',
    print: 'કાગળ, લેટરહેડ, સહી અને પાના નંબર',
    cloud: 'બીજા ફોન સાથે ડેટા સિંક કરો',
    data: 'બેકઅપ, પુનઃસ્થાપન અને Excel',
    update: 'એપનું નવું વર્ઝન અને ડાયગ્નોસ્ટિક'
  };

  function cleanTitle() {
    var btn = document.querySelector('#settingsNav .settings-group > button.active');
    var h = el('settingsSectionTitle');
    if (!btn || !h) return;
    var label = btn.cloneNode(true);
    var b = label.querySelector('.la-badge');
    if (b) b.remove();
    var t = label.textContent.replace(/\s+/g, ' ').trim();
    if (t && h.textContent.trim() !== t) h.textContent = t;
  }

  function currentTab() {
    var b = document.querySelector('#settingsNav .settings-group > button.active');
    return b ? b.id.replace(/^tab/, '').toLowerCase() : '';
  }

  /* ---------- 8. દરેક સેટિંગ વિભાગમાં યુનિફોર્મ કાર્ડ ---------- */
  function polishCards() {
    document.querySelectorAll('#settingsModal .settings-panel-section').forEach(function (sec) {
      if (sec.id === 'settingsParties') return;
      var scroll = sec.querySelector('.settings-panel-scroll');
      if (!scroll || scroll.dataset.laCards) return;
      Array.prototype.forEach.call(scroll.children, function (child) {
        if (child.classList.contains('preference-card') || child.classList.contains('entry-options')) return;
        if (child.tagName === 'P' || child.tagName === 'H3' || child.tagName === 'H4') return;
        if (child.classList.contains('la-thead') || child.classList.contains('la-toolbar')) return;
        if (child.tagName === 'UL') { child.classList.add('la-listcard'); return; }
      });
      scroll.dataset.laCards = '1';
    });
  }

  /* ---------- 9. રન ---------- */
  function run() {
    if (!document.getElementById('settingsModal')) return;
    fixHead();
    fixSearch();
    fixNav();
    buildPartiesChrome();
    decorateParties();
    polishCards();
    var tab = currentTab();
    fixHeading(SUBS[tab] || '');
    cleanTitle();
  }

  function boot() {
    run();
    /* સેટિંગ ખૂલે / ટૅબ બદલાય ત્યારે ફરી ગોઠવો */
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      var m = document.getElementById('settingsModal');
      var open = m && getComputedStyle(m).display !== 'none';
      if (open) run();
      if (tries > 600) clearInterval(t);
    }, 700);

    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('#settingsNav .settings-group > button, .inline-add .btn-primary');
      if (b) setTimeout(run, 260);
    }, true);

    /* ડેટા બદલાય (સભ્ય ઉમેરો/સુધારો) ત્યારે પંક્તિઓ ફરી ગોઠવો */
    if (window.MutationObserver) {
      var list = document.getElementById('partySettingsList');
      if (list) {
        new MutationObserver(function () { setTimeout(decorateParties, 90); })
          .observe(list, { childList: true });
      }
    }
    if (window.matchMedia) {
      window.matchMedia('(max-width:899px)').addEventListener('change', function () {
        var nav = document.getElementById('settingsNav');
        if (nav) { nav.classList.remove('ws-menu-open'); }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

