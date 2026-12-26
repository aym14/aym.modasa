
// Presentation and navigation only. The supplied ledger's data and form handlers remain authoritative.
(() => {
  'use strict';

  const el = id => document.getElementById(id);
  const settingsGroups = [
    ['હિસાબ', [
      ['parties', 'સભ્યો', 'નામ, મોબાઇલ અને વિગતો', 'users'],
      ['accounts', 'હિસાબનાં ખાતાં', 'પ્રકાર + વિભાગ — એક જ યાદી', 'layer-group'],
      ['reports', 'રિપોર્ટની કોલમ', 'રિપોર્ટમાં દેખાતી વિગતો', 'columns']
    ]],
    ['લોન અને જામીન', [
      ['loan', 'લોન શરતો અને હપ્તા', 'હપ્તા, અરજી અને જામીનની શરતો', 'file-contract']
    ]],
    ['ખાતા અને વપરાશકર્તા', [
      ['profile', 'મારું ખાતું', 'નામ, મોબાઇલ અને પાસવર્ડ', 'user-pen'],
      ['users', 'લોગિન અને અધિકાર', 'લોગિન અને વપરાશકર્તાની માહિતી', 'user-gear'],
      ['perms', 'ભૂમિકા પરવાનગી', 'કઈ ભૂમિકાને શું અધિકાર છે', 'user-shield'],
      ['audit', 'ઓડિટ લોગ', 'કોણે ક્યારે શું બદલ્યું', 'clipboard-list']
    ]],
    ['દેખાવ અને ઓળખ', [
      ['appearance', 'દેખાવ અને ભાષા', 'રંગ, અક્ષર, ભાષા અને હલનચલન', 'sliders'],
      ['logo', 'મંડળનું નામ અને લોગો', 'લેટરહેડ પરનું નામ અને લોગો', 'image']
    ]],
    ['પ્રિન્ટ', [
      ['print', 'પ્રિન્ટ અને લેટરહેડ', 'કાગળ, લોગો, સહી અને શબ્દોમાં રકમ', 'print']
    ]],
    ['બેકઅપ અને સિંક', [
      ['data', 'બેકઅપ અને પુનઃસ્થાપન', 'ડાઉનલોડ, પુનઃસ્થાપન અને Excel', 'database'],
      ['cloud', 'ક્લાઉડ સિંક', 'કનેક્શન અને સિંકના વિકલ્પો', 'cloud'],
      ['update', 'એપ અપડેટ', 'નવું વર્ઝન અને ડિબગિંગ', 'rotate']
    ]]
  ];
  let hubGroup = 'forms',
    partyHubGroup = 'finance',
    searchTrigger = null;
  function allowedNavigation(id) {
    if (!currentSession) return false;
    const node = el(id);
    if (!node || node.hidden || node.classList.contains('is-hidden') || getComputedStyle(node).display === 'none') return false;
    const section = node.closest('.sidebar-collapsible');
    return !section || (!section.classList.contains('is-hidden') && getComputedStyle(section).display !== 'none');
  }
  function actions() {
    if (!currentSession) return [];
    const result = [{
      key: 'home',
      group: 'finance',
      label: 'મુખ્ય પાનું',
      detail: 'તમારા હિસાબનો સારાંશ',
      icon: 'house',
      nav: 'navHome',
      run: () => sidebarAction('home')
    }, {
      key: 'entries',
      group: 'finance',
      label: 'એન્ટ્રીની યાદી',
      detail: 'આવક, જાવક અને ચુકવણી',
      icon: 'list-ul',
      nav: 'navEntries',
      run: () => sidebarAction('entries')
    }];
    if (isAdmin()) result.push({
      key: 'add',
      group: 'finance',
      label: 'નવી એન્ટ્રી',
      detail: 'આવક કે જાવકની નોંધ કરો',
      icon: 'plus',
      run: () => openEntryForm()
    }, {
      key: 'reports',
      group: 'finance',
      label: 'રિપોર્ટ બનાવો',
      detail: 'તારીખ અને પાર્ટી પ્રમાણે હિસાબ',
      icon: 'chart-pie',
      run: () => openReportsGenerator()
    });
    const moduleActions = [];
    document.querySelectorAll('#sidebarCustomModules button').forEach(btn => {
      const id = btn.id;
      if (!id || !id.startsWith('navModule_')) return;
      const module = customModules.find(item => item.id === id.slice('navModule_'.length));
      const isDistribution = module && (module.kind === 'distribution' || /વિતરણ|distribution/i.test(module.name));
      moduleActions.push({
        key: id,
        group: 'finance',
        label: module ? module.name : btn.textContent.trim(),
        detail: isDistribution ? 'વિતરણનો હિસાબ અને ચુકવણી' : 'લેજર પ્રમાણે હિસાબ, હપ્તા અને ચુકવણી',
        icon: 'wallet',
        nav: id,
        run: () => btn.click()
      });
    });
    result.push({
      key: 'partyAccounts',
      group: 'finance',
      label: 'હિસાબ વિભાગ',
      detail: 'લેજર પ્રમાણે હિસાબો',
      icon: 'wallet',
      run: () => { if (typeof openPartyAccounts === 'function') openPartyAccounts(); }
    });
    result.push(...moduleActions);
    if (isParty() || isViewer()) result.push({
      key: 'partyDownload',
      group: 'finance',
      label: 'મારો ડેટા ડાઉનલોડ',
      detail: 'તમારી નોંધોની નકલ મેળવો',
      icon: 'download',
      run: () => downloadMyData()
    });
    [['availableGuarantors', 'ઉપલબ્ધ જામીનદારો', 'ઉપલબ્ધ જામીનદારોની યાદી', 'user-check', 'navAvailableGuarantors'], ['loanForm', 'લોન અરજી ફોર્મ', 'લોન અરજી ફોર્મ અને સ્થિતિ', 'file-invoice-dollar', 'navLoanForm'], ['guarantorChange', 'જામીન બદલવાનું ફોર્મ', 'ફોર્મ, જામીનદારની માહિતી', 'user-shield', 'navGuarantorChange']].forEach(([key, label, detail, icon, nav]) => result.push({
      key,
      group: 'forms',
      label,
      detail,
      icon,
      nav,
      run: () => sidebarAction(key)
    }));
    if (isAdmin()) result.push({
      key: 'loanApplications',
      group: 'forms',
      label: 'લોન અરજીઓ',
      detail: 'નિર્ણય બાકી લોન અને જામીન અરજીઓ',
      icon: 'file-lines',
      run: () => { if (window.AYMPartyRequests && typeof window.AYMPartyRequests.showAdminForms === 'function') window.AYMPartyRequests.showAdminForms(); }
    });
    if (isAdmin()) result.push({
      key: 'partyInbox',
      group: 'forms',
      label: 'વિનંતીઓ',
      detail: 'પાર્ટીના સંદેશા અને સ્થિતિ',
      icon: 'comments',
      run: () => { if (window.AYMPartyRequests && typeof window.AYMPartyRequests.showAdminInbox === 'function') window.AYMPartyRequests.showAdminInbox(); }
    });
    result.push({
      key: 'messages',
      group: 'manage',
      label: 'સંદેશા',
      detail: 'મંડળ સાથે વાતચીત',
      'icon': 'comments',
      nav: 'navMessages',
      run: () => sidebarAction('messages')
    }, {
      key: 'profile',
      group: 'manage',
      label: 'મારી પ્રોફાઇલ',
      detail: 'તમારી વ્યક્તિગત માહિતી',
      icon: 'user-pen',
      run: () => openProfile()
    });
    if (isAdmin()) result.push({
      key: 'settings',
      group: 'manage',
      label: 'સેટિંગ',
      detail: 'હિસાબ, ફોર્મ અને એપની ગોઠવણી',
      icon: 'gear',
      run: () => openSettings()
    }, {
      key: 'backup',
      group: 'manage',
      label: 'બેકઅપ ડાઉનલોડ',
      detail: 'હિસાબ અને ફોર્મની નકલ સેવ કરો',
      icon: 'download',
      run: () => cloudBackup()
    }, {
      key: 'restore',
      group: 'manage',
      label: 'બેકઅપ રિસ્ટોર',
      detail: 'સેવ કરેલી નકલમાંથી ડેટા પાછો લાવો',
      icon: 'upload',
      run: () => cloudRestore()
    }, {
      key: 'push',
      group: 'manage',
      label: 'ક્લાઉડ પર મોકલો',
      detail: 'હાલનો હિસાબ ક્લાઉડમાં સિંક કરો',
      icon: 'cloud-arrow-up',
      run: () => syncPushToCloud()
    }, {
      key: 'pull',
      group: 'manage',
      label: 'ક્લાઉડમાંથી મેળવો',
      detail: 'ક્લાઉડનો હિસાબ આ ડિવાઇસમાં લાવો',
      icon: 'cloud-arrow-down',
      run: () => syncPullFromCloud()
    });
    result.push({
      key: 'loginHistory',
      group: 'manage',
      label: 'લોગિન ઇતિહાસ',
      detail: 'તાજેતરના લોગિન જુઓ',
      icon: 'clock-rotate-left',
      run: () => openLoginHistory()
    }, {
      key: 'logout',
      group: 'manage',
      label: 'લોગઆઉટ',
      detail: 'આ ખાતામાંથી બહાર નીકળો',
      icon: 'right-from-bracket',
      run: () => doLogout()
    });
    return result.filter(a => !a.nav || allowedNavigation(a.nav));
  }
  function runAction(key) {
    const item = actions().find(a => a.key === key);
    if (item) item.run();
  }
  function actionButton(item, search = false, onRun = null) {
    const b = document.createElement('button');
    b.type = 'button';
    if (!search) b.className = 'ws-tile';
    const icon = document.createElement('i');
    icon.className = 'fas fa-' + item.icon;
    icon.setAttribute('aria-hidden', 'true');
    const body = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = item.label;
    const detail = document.createElement('small');
    detail.textContent = item.detail;
    body.append(title, detail);
    b.append(icon, body);
    b.dataset.wsAction = item.key;
    b.addEventListener('click', () => {
      if (search) el('wsSearchDialog').close();
      if (onRun) onRun();else runAction(item.key);
    });
    return b;
  }
  function renderHub(group = hubGroup) {
    hubGroup = group;
    const list = actions().filter(a => a.group === group && a.key !== 'home');
    (()=>{var _el;return (_el=el('wsTiles'))==null?void 0:_el.replaceChildren(...list.map(a=>actionButton(a)));})();
    if (el('wsHubEmpty')) el('wsHubEmpty').hidden = list.length > 0;
    document.querySelectorAll('[data-ws-group]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.wsGroup === group)));
  }
  function renderPartyHub(group = partyHubGroup) {
    partyHubGroup = group;
    const list = actions().filter(a => a.group === group && a.key !== 'home');
    const container = el('wsPartyTiles');
    if (!container) return;

    if (group === 'manage') {
      const menu = document.createElement('div');
      menu.className = 'ws-party-manage-menu';
      list.forEach(item => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'ws-manage-row';

        const iconBox = document.createElement('span');
        iconBox.className = 'ws-manage-icon';
        const icon = document.createElement('i');
        icon.className = 'fas fa-' + item.icon;
        icon.setAttribute('aria-hidden', 'true');
        iconBox.appendChild(icon);

        const textBox = document.createElement('span');
        textBox.className = 'ws-manage-text';
        const title = document.createElement('strong');
        title.textContent = item.label;
        const detail = document.createElement('small');
        detail.textContent = item.detail;
        textBox.append(title, detail);

        const arrow = document.createElement('i');
        arrow.className = 'fas fa-chevron-right ws-manage-arrow';
        arrow.setAttribute('aria-hidden', 'true');

        row.append(iconBox, textBox, arrow);
        row.addEventListener('click', () => runAction(item.key));
        menu.append(row);
      });
      container.replaceChildren(menu);
    } else {
      container.replaceChildren(...list.map(a => actionButton(a)));
    }

    if (el('wsPartyEmpty')) el('wsPartyEmpty').hidden = list.length > 0;
    document.querySelectorAll('[data-party-ws-group]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.partyWsGroup === group)));
  }
  function refreshActivity() {
    const list = el('studioRecentList');
    list.replaceChildren();
    el('studioActivity').hidden = !isAdmin();
    const _sce = el('studioCreateEntry'); if (_sce) _sce.hidden = !isAdmin();
    if (!isAdmin()) return;
    const accFilter = (typeof activeFilters !== 'undefined' && activeFilters && activeFilters.accountType) || 'all';
    const recent = entries.map((entry, index) => ({
      entry,
      index
    })).filter(({ entry }) => entry && !(typeof window.aymIsVoidedLoanEntry === 'function' && window.aymIsVoidedLoanEntry(entry)) && (accFilter === 'all' || (entry.accountType || 'cash') === accFilter))
      .sort((a, b) => String(b.entry.date || '').localeCompare(String(a.entry.date || '')) || b.index - a.index).slice(0, 5);
    el('studioRecentEmpty').hidden = recent.length > 0;
    for (const {
      entry
    } of recent) {
      const row = document.createElement('li');
      row.className = 'studio-recent-row';
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      const openRow = () => {
        if (typeof viewEntryDetail === 'function') viewEntryDetail(entry.id);
      };
      row.addEventListener('click', openRow);
      row.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openRow();
        }
      });
      const icon = document.createElement('span');
      icon.className = 'studio-transaction-icon ' + (entry.type === 'income' ? 'is-income' : 'is-expense');
      icon.textContent = entry.type === 'income' ? '↙' : '↗';
      const text = document.createElement('span');
      text.className = 'studio-transaction-text';
      const name = document.createElement('strong');
      name.className = 'party-name';
      name.textContent = (()=>{var _getParty;return (_getParty=getParty(entry.partyId))==null?void 0:_getParty.name;})() || '—';
      const meta = document.createElement('small');
      const dateSpan = document.createElement('span');
      dateSpan.textContent = fmtDate(entry.date);
      const sepSpan = document.createElement('span');
      sepSpan.textContent = ' · ';
      const catSpan = document.createElement('span');
      catSpan.className = 'user-content';
      catSpan.textContent = (()=>{var _getCat;return (_getCat=getCat(entry.categoryId))==null?void 0:_getCat.name;})() || '—';
      meta.append(dateSpan, sepSpan, catSpan);
      text.append(name, meta);
      const amount = document.createElement('strong');
      amount.className = entry.type === 'income' ? 'amount-income' : 'amount-expense';
      amount.textContent = (entry.type === 'income' ? '+' : '−') + '₹' + fmtAmt(entry.amount);
      row.append(icon, text, amount);
      list.append(row);
    }
  }
  function updateShell() {
    const names = {
      home: ['મુખ્ય પાનું', 'તમારો હિસાબ, એક જ જગ્યાએ'],
      entries: ['એન્ટ્રીની યાદી', 'હિસાબની નોંધ'],
      loanForm: ['લોન અરજી', 'લોન અને ફોર્મ'],
      guarantorChange: ['જામીન બદલવાનું ફોર્મ', 'લોન અને ફોર્મ'],
      messages: ['સંદેશા', 'વાતચીત'],
      reports: ['રિપોર્ટ', 'હિસાબની વિગત']
    };
    const module = currentView==null?void 0:currentView.startsWith('module:') ? customModules.find(m => m.id === currentView.slice(7)) : null;
    const [name, section] = module ? [module.name, 'હિસાબના વિભાગો'] : names[currentView] || ['મુખ્ય પાનું', 'Smart Ledger'];
    el('wsPageTitle').textContent = name;
    el('wsSectionName').textContent = section;
    const activeLang = (typeof window.aymGetLang === 'function' ? window.aymGetLang() : '') || (function () { try { return localStorage.getItem('aym_lang_v1'); } catch (_) { return ''; } })() || 'en';
    const dateLocale = activeLang === 'gu' ? 'gu-IN' : (activeLang === 'hi' ? 'hi-IN' : 'en-IN');
    el('wsToday').textContent = new Date().toLocaleDateString(dateLocale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
    el('wsDock').hidden = !currentSession;
    el('wsDockAdd').hidden = !isAdmin();
    ['wsOpenSearch', 'wsHubSearch', 'wsDockSearch'].forEach(id => {
      const n = el(id);
      if (n) n.classList.toggle('is-hidden', !isAdmin());
    });
    document.querySelectorAll('[data-ws-view]').forEach(b => {
      if (b.dataset.wsView === currentView) b.setAttribute('aria-current', 'page');else b.removeAttribute('aria-current');
    });
    refreshActivity();
    renderHub();
    renderPartyHub();
    if (!currentSession && el('wsSearchDialog').open) el('wsSearchDialog').close();
  }
  function renderSearch() {
    if (!isAdmin()) return;
    const query = el('wsSearchInput').value.trim().toLocaleLowerCase();
    const synonyms = {
      finance: 'હિસાબ finance account',
      forms: 'ફોર્મ forms',
      manage: 'વહીવટ management'
    };
    const aliases = {
      add: 'new entry income expense આવક જાવક',
      entries: 'payments ચુકવણી',
      loanForm: 'loan application અરજી',
      guarantorChange: 'guarantor change જામીન',
      loanApplications: 'loan application forms inbox લોન અરજીઓ અરજી',
      partyInbox: 'messages requests inbox વિનંતીઓ સંદેશા',
      settings: 'સેટિંગ settings'
    };
    const items = actions().filter(a => (a.label + ' ' + a.detail + ' ' + a.key + ' ' + (aliases[a.key] || '') + ' ' + (a.key.startsWith('navModule_') ? 'module loan installment હપ્તા' : '') + ' ' + synonyms[a.group]).toLocaleLowerCase().includes(query));
    el('wsSearchResults').replaceChildren(...items.map(a => actionButton(a, true)));
    if (!items.length) {
      const p = document.createElement('p');
      p.textContent = 'કોઈ વિકલ્પ મળ્યો નથી. બીજો શબ્દ લખો.';
      el('wsSearchResults').append(p);
    }
    el('wsSearchCount').textContent = items.length + ' વિકલ્પો';
  }
  function openSearch() {
    if (!isAdmin()) return;
    if (Array.from(document.querySelectorAll('.modal-overlay,.entry-modal-overlay')).some(m => getComputedStyle(m).display !== 'none')) return showToast('પહેલાં ખુલેલું ફોર્મ બંધ કરો.');
    searchTrigger = document.activeElement;
    el('wsSearchInput').value = '';
    renderSearch();
    var searchDialog = el('wsSearchDialog');
    if (!searchDialog.open) {
      if (typeof searchDialog.showModal === 'function') searchDialog.showModal();
      else { searchDialog.setAttribute('open', ''); searchDialog.classList.add('ws-dialog-fallback-open'); }
    }
    el('wsSearchInput').focus();
  }
  function collapseSettingsMenu() {
    el('settingsNav').classList.remove('ws-menu-open');
    el('wsSettingsMenu').setAttribute('aria-expanded', 'false');
  }
  function filterSettingsHome(query) {
    const root = el('wsSettingsHome');
    if (!root) return;
    const q = String(query || '').trim().toLocaleLowerCase();
    let total = 0;
    root.querySelectorAll('.ws-settings-group').forEach(section => {
      const heading = section.querySelector('h3');
      const groupText = (section.dataset.searchText || '') + ' ' + (heading ? heading.textContent : '');
      const groupMatch = !!q && groupText.toLocaleLowerCase().includes(q);
      let shown = 0;
      section.querySelectorAll('.ws-setting-card').forEach(card => {
        const haystack = (card.textContent || '') + ' ' + (card.dataset.settingsSearchText || '') + ' ' + groupText;
        const match = !q || groupMatch || haystack.toLocaleLowerCase().includes(q);
        card.hidden = !match;
        if (match) shown++;
      });
      section.hidden = shown === 0;
      total += shown;
    });
    const empty = root.querySelector('.ws-settings-home-empty');
    if (empty) empty.hidden = total !== 0;
  }
  function settingsHome() {
    if (!isAdmin()) return;
    document.querySelectorAll('.settings-panel-section').forEach(p => {
      p.classList.remove('active');
    });
    document.querySelectorAll('#settingsNav button').forEach(b => {
      b.classList.remove('active');
      b.removeAttribute('aria-current');
    });
    collapseSettingsMenu();
    el('wsSettingsHome').hidden = false;
    const search = el('wsSettingsHomeSearch');
    if (search) { search.value = ''; filterSettingsHome(''); }
    el('settingsSectionTitle').textContent = '';
    el('settingsSectionTitle').hidden = true;
    el('wsSettingsBack').hidden = true;
  }
  function createSettingsHome() {
    const root = el('wsSettingsHome');
    const searchWrap = document.createElement('label');
    searchWrap.className = 'ws-settings-home-search';
    searchWrap.innerHTML = '<i class="fas fa-magnifying-glass" aria-hidden="true"></i>';
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.id = 'wsSettingsHomeSearch';
    searchInput.placeholder = 'Search settings…';
    searchInput.setAttribute('aria-label', 'Search settings');
    searchInput.autocomplete = 'off';
    searchInput.addEventListener('input', () => filterSettingsHome(searchInput.value));
    searchWrap.append(searchInput);
    root.append(searchWrap);
    settingsGroups.forEach(([label, items]) => {
      const section = document.createElement('section');
      section.className = 'ws-settings-group';
      section.dataset.searchText = label.toLocaleLowerCase();
      const title = document.createElement('h3');
      title.textContent = label;
      const grid = document.createElement('div');
      grid.className = 'ws-setting-grid';
      section.append(title, grid);
      items.forEach(([tab, label, detail, icon]) => {
        const b = actionButton({
          key: tab,
          label,
          detail,
          icon
        }, false, () => switchSettingsTab(tab));
        b.className = 'ws-setting-card';
        b.removeAttribute('data-ws-action');
        const navButton = el('tab' + tab.charAt(0).toUpperCase() + tab.slice(1));
        b.dataset.settingsSearchText = [tab, label, detail, navButton ? navButton.dataset.search : ''].join(' ').toLocaleLowerCase();
        grid.append(b);
      });
      root.append(section);
    });
    const empty = document.createElement('p');
    empty.className = 'ws-settings-home-empty';
    empty.hidden = true;
    root.append(empty);
    filterSettingsHome('');
  }  function applyAccent(value) {
    const accent = ['emerald', 'indigo', 'sand'].includes(value) ? value : 'emerald';
    document.body.dataset.workspaceAccent = accent;
    el('wsAccent').value = accent;
  }
  window.ledgerWorkspace = {
    openSearch,
    settingsHome,
    renderHub,
    updateShell,
    actions,
    refreshActivity
  };
  el('wsOpenSearch').addEventListener('click', openSearch);
  (()=>{var _el;return (_el=el('wsHubSearch'))==null?void 0:_el.addEventListener('click',openSearch);})();
  el('wsDockSearch').addEventListener('click', openSearch);
  el('wsSearchInput').addEventListener('input', renderSearch);
  el('wsSearchClose').addEventListener('click', () => el('wsSearchDialog').close());
  el('wsSearchDialog').addEventListener('close', () => {
    if (searchTrigger==null?void 0:searchTrigger.isConnected) searchTrigger.focus();
  });
  el('wsSearchDialog').addEventListener('click', e => {
    if (e.target === el('wsSearchDialog')) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
    }
  });
  document.addEventListener('keydown', e => {
    if (isAdmin() && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSearch();
    }
    if (!el('wsSearchDialog').open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      el('wsSearchDialog').close();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const nodes = [el('wsSearchInput'), ...el('wsSearchResults').querySelectorAll('button')];
      const n = nodes.indexOf(document.activeElement);
      nodes[(n + (e.key === 'ArrowDown' ? 1 : -1) + nodes.length) % nodes.length].focus();
    }
    if (e.key === 'Enter' && document.activeElement === el('wsSearchInput')) {
      e.preventDefault();
      (()=>{var _el$querySelector;return (_el$querySelector=el('wsSearchResults').querySelector('button'))==null?void 0:_el$querySelector.click();})();
    }
  }, true);
  document.querySelectorAll('[data-ws-group]').forEach(b => b.addEventListener('click', () => renderHub(b.dataset.wsGroup)));
  document.querySelectorAll('[data-party-ws-group]').forEach(b => b.addEventListener('click', () => renderPartyHub(b.dataset.partyWsGroup)));
  el('wsDockHome').addEventListener('click', () => runAction('home'));
  el('wsDockEntries').addEventListener('click', () => runAction('entries'));
  el('wsDockAdd').addEventListener('click', () => runAction('add'));
  el('wsDockProfile').addEventListener('click', () => openProfile());
  el('wsSettingsMenu').addEventListener('click', () => {
    const open = el('settingsNav').classList.toggle('ws-menu-open');
    el('wsSettingsMenu').setAttribute('aria-expanded', String(open));
  });
  el('settingsSearch').addEventListener('input', () => {
    const open = !!el('settingsSearch').value.trim();
    el('settingsNav').classList.toggle('ws-menu-open', open);
    el('wsSettingsMenu').setAttribute('aria-expanded', String(open));
  });
  el('wsSettingsBack').addEventListener('click', settingsHome);
  el('wsAccent').addEventListener('change', () => {
    applyAccent(el('wsAccent').value);
    try {
      localStorage.setItem('fm_workspace_accent_v1', el('wsAccent').value);
      showToast('✅ રંગ સેવ થયો');
    } catch (_) {
      showToast('પસંદગી સેવ થઈ શકાઈ નથી');
    }
  });
  try {
    applyAccent(localStorage.getItem('fm_workspace_accent_v1'));
  } catch (_) {
    applyAccent('emerald');
  }
  createSettingsHome();
  const _sceBoot = el('studioCreateEntry'); if (_sceBoot) _sceBoot.addEventListener('click', () => runAction('add'));
  el('studioAllEntries').addEventListener('click', () => runAction('entries'));
  LedgerEvents.on('data:changed', refreshActivity);
  document.addEventListener('aym:languagechange', () => {
    try { updateShell(); } catch (_) {}
    try { if ((()=>{var _el;return (_el=el('wsSearchDialog'))==null?void 0:_el.open;})()) renderSearch(); } catch (_) {}
  });
  const originalSwitch = window.switchView;
  window.switchView = function (...args) {
    const result = originalSwitch.apply(this, args);
    updateShell();
    return result;
  };
  const originalBadge = window.updateUserBadge || updateUserBadge;
  window.updateUserBadge = function (...args) {
    const result = originalBadge.apply(this, args);
    updateShell();
    return result;
  };
  const originalLogout = window.doLogout || doLogout;
  window.doLogout = function (...args) {
    if (el('wsSearchDialog').open) el('wsSearchDialog').close();
    const result = originalLogout.apply(this, args);
    updateShell();
    return result;
  };
  const originalSettings = window.openSettings;
  window.openSettings = function (...args) {
    const result = originalSettings.apply(this, args);
    if (isAdmin()) settingsHome();
    return result;
  };
  const originalTab = window.switchSettingsTab;
  window.switchSettingsTab = function (...args) {
    collapseSettingsMenu();
    el('wsSettingsHome').hidden = true;
    el('wsSettingsBack').hidden = !isAdmin();
    const result = originalTab.apply(this, args);
    if (args[0] === 'appearance') el('wsAccent').value = document.body.dataset.workspaceAccent || 'emerald';
    return result;
  };
  updateShell();
})();

