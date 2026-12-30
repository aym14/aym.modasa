
// SOURCE: src/core/registry.js
/** Feature implementations. Compatibility adapters preserve existing HTML handlers. */
const LedgerFeatures = Object.create(null);

/** Small synchronous UI event bus; durable writes stay in the storage feature. */
const LedgerEvents = (() => {
  const listeners = new Map();
  return Object.freeze({
    on(name, handler) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(handler);
      return () => (()=>{var _listeners$get;return (_listeners$get=listeners.get(name))==null?void 0:_listeners$get.delete(handler);})();
    },
    emit(name) {
      for (const handler of listeners.get(name) || []) {
        try { handler(); } catch (error) { console.error('Ledger view refresh failed', error); }
      }
    }
  });
})();

// SOURCE: src/features/cloud.js
/** cloud feature. State is supplied by the shared runtime; no startup side effects here. */
LedgerFeatures.cloud = Object.create(null);
/* Shared by the original cloud feature and the later sync enhancer. The
   enhancer is an IIFE, so its private Party helper cannot protect these
   earlier legacy provider functions on its own. */
window.aymPartySyncBlocked = function () {
  if (window.aymPartyReadOnlyCloud === true || window.__aymSessionTransitionBlocked === true) return true;
  var door, tabRaw, localRaw, saved = null;
  try { door = localStorage.getItem('aym_login_door_v1'); } catch (_) { return true; }
  try { tabRaw = sessionStorage.getItem('aym_phone_auth_v1'); } catch (_) { return true; }
  try { localRaw = localStorage.getItem('aym_phone_auth_v1'); } catch (_) { return true; }
  try { saved = tabRaw === null ? null : JSON.parse(tabRaw); } catch (_) { return true; }
  if (!saved && localRaw !== null) {
    try { saved = JSON.parse(localRaw); } catch (_) { return true; }
  }
  /* A Party door with missing/malformed auth is an incomplete transition, not
     permission to bootstrap the organization's full Admin ledger. An explicit
     Admin door, however, remains authoritative over stale, well-formed Party
     auth so a refused Party login cannot disable the existing Admin session.
     The active Party flag/transition checks above always take precedence. */
  return door === 'party' || (door !== 'admin' && !!(saved && saved.portal));
};
LedgerFeatures.cloud.loadCloudConfig = function () {
  const defaults = {
    provider: 'supabase',
    apiKey: '',
    binId: '',
    supabaseUrl: '',
    supabaseAnonKey: '',
    supabaseOrganizationId: '',
    supabaseAdminEmail: '',
    supabaseTable: 'aym_cloud_ledger_snapshots',
    supabaseSyncKey: 'main',
    autoSync: false,
    autoBackup: false,
    realtime: true,
    lastSync: null,
    lastSyncTs: 0,
    lastBackupTs: 0,
    lastCloudUpdatedAt: null
  };
  try {
    const r = localStorage.getItem(CLOUD_CFG_KEY);
    const cfg = r ? {
      ...defaults,
      ...JSON.parse(r)
    } : defaults;
    let migratedSyncProvider = false;
    if (!['supabase', 'jsonbin', 'server', 'github'].includes(cfg.provider)) cfg.provider = 'supabase';
    if (!cfg.supabaseUrl) cfg.supabaseUrl = defaults.supabaseUrl;
    if (!cfg.supabaseAnonKey) cfg.supabaseAnonKey = defaults.supabaseAnonKey;
    // Organization IDs are UUIDs, never Supabase project refs or arbitrary labels.
    // Clear stale invalid values while loading so the Admin can be auto-detected after sign-in.
    if (cfg.supabaseOrganizationId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(cfg.supabaseOrganizationId).trim())) {
      cfg.supabaseOrganizationId = '';
      try { localStorage.setItem(CLOUD_CFG_KEY, JSON.stringify(cfg)); } catch (_) {}
    }
    if (!cfg.supabaseTable || cfg.supabaseTable === 'ledger_data' || cfg.supabaseTable === 'aym_ledger_snapshots') cfg.supabaseTable = 'aym_cloud_ledger_snapshots';
    if (cfg.githubBackupEnabled === undefined) cfg.githubBackupEnabled = false;
    if (!cfg.ghBranch) cfg.ghBranch = 'main';
    if (!cfg.ghPath) cfg.ghPath = 'ledger-data.json';
    try {
      if (!localStorage.getItem('aym_supabase_primary_v1281') && cfg.provider === 'jsonbin' && !cfg.apiKey && !cfg.binId) {
        cfg.provider = 'supabase'; migratedSyncProvider = true;
      }
      localStorage.setItem('aym_supabase_primary_v1281', '1');
    } catch (_) {}
    if (migratedSyncProvider) { try { localStorage.setItem(CLOUD_CFG_KEY, JSON.stringify(cfg)); } catch (_) {} }
    /* This switch used to be inert: setupRealtimeSync() force-cleared it, so every
       device had realtime:false stored. One-time upgrade, then the checkbox is the
       user's own choice and nothing here rewrites it. */
    try {
      if (!localStorage.getItem('aym_cloud_push_v1118')) {
        cfg.realtime = cfg.provider === 'supabase';
        localStorage.setItem('aym_cloud_push_v1118', '1');
        localStorage.setItem(CLOUD_CFG_KEY, JSON.stringify(cfg));
      }
    } catch (_) {}
    return cfg;
  } catch (_) {
    return defaults;
  }
};
LedgerFeatures.cloud.saveCloudConfig = function (cfg) {
  try {
    localStorage.setItem(CLOUD_CFG_KEY, JSON.stringify(cfg));
    return true;
  } catch (_) {
    showToast('સેવ થઈ શક્યું નહીં');
    return false;
  }
};
LedgerFeatures.cloud.restoreStandardSidebar = function () {
  ['navHome', 'navEntries', 'navMessages', 'navAvailableGuarantors', 'navGuarantorChange'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('is-hidden');
  });
  const navGc = document.getElementById('navGuarantorChange');
  if (navGc) navGc.classList.remove('is-hidden');
  const wrap = document.getElementById('sidebarCustomModules');
  if (wrap) {
    wrap.classList.remove('is-hidden');
    if (typeof renderSidebarModules === 'function') renderSidebarModules();
  }
  document.querySelectorAll('.sidebar-section-label').forEach(el => el.classList.remove('is-hidden'));
  const newLoanBtn = document.getElementById('btnNewLoanForm');
  if (newLoanBtn) newLoanBtn.classList.remove('is-hidden');
};
LedgerFeatures.cloud.loadSyncLog = function () {
  try {
    return JSON.parse(localStorage.getItem(SYNC_LOG_KEY) || '[]');
  } catch (_) {
    return [];
  }
};
LedgerFeatures.cloud.saveSyncLog = function (log) {
  try {
    localStorage.setItem(SYNC_LOG_KEY, JSON.stringify(log.slice(-60)));
  } catch (_) {}
};
LedgerFeatures.cloud.appendSyncLog = function (msg, type) {
  const log = loadSyncLog();
  log.push({
    time: new Date().toISOString(),
    msg,
    type: type || 'info'
  });
  saveSyncLog(log);
  renderSyncLog();
};
LedgerFeatures.cloud.renderSyncLog = function () {
  const el = document.getElementById('syncLogList');
  if (!el) return;
  const log = loadSyncLog().slice().reverse();
  if (!log.length) {
    el.innerHTML = '<p class="sync-log-empty">No sync activity yet.</p>';
    return;
  }
  el.innerHTML = log.map(l => {
    const t = new Date(l.time).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    return `<div class="log-item"><span class="log-time">${t}</span><span class="log-msg ${l.type}">${esc(l.msg)}</span></div>`;
  }).join('');
};
LedgerFeatures.cloud.clearSyncLog = function () {
  saveSyncLog([]);
  renderSyncLog();
  showToast('🗑️ સિંક લોગ ખાલી કર્યો');
};
LedgerFeatures.cloud.supabaseBaseUrl = function () {
  return (cloudCfg.supabaseUrl || '').replace(/\/+$/, '');
};
LedgerFeatures.cloud.supabaseSessionKey = function () { return 'aym_supabase_ledger_session_v1'; };
LedgerFeatures.cloud.supabaseAuthState = function () {
  try { return window.aymSupabaseLedgerAuth || null; } catch (_) { return null; }
};
LedgerFeatures.cloud.supabaseSaveSession = function (session) {
  const value = {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: Date.now() + Number(session.expires_in || 3600) * 1000,
    user_id: session.user && session.user.id || '',
    email: session.user && session.user.email || cloudCfg.supabaseAdminEmail || '',
    url: supabaseBaseUrl(),
    key: cloudCfg.supabaseAnonKey
  };
  window.aymSupabaseLedgerAuth = value;
  window.aymSupabaseCloudAuthorized = false;
  try { localStorage.setItem(LedgerFeatures.cloud.supabaseSessionKey(), JSON.stringify(value)); } catch (_) {}
  return value;
};
LedgerFeatures.cloud.supabaseClearSession = function () {
  window.aymSupabaseLedgerAuth = null;
  window.aymSupabaseCloudAuthorized = false;
  try { localStorage.removeItem(LedgerFeatures.cloud.supabaseSessionKey()); } catch (_) {}
};
LedgerFeatures.cloud.supabaseLoadSession = function () {
  const active = LedgerFeatures.cloud.supabaseAuthState();
  if (active && active.url === supabaseBaseUrl() && active.key === cloudCfg.supabaseAnonKey) return active;
  window.aymSupabaseLedgerAuth = null;
  window.aymSupabaseCloudAuthorized = false;
  try {
    const saved = JSON.parse(localStorage.getItem(LedgerFeatures.cloud.supabaseSessionKey()) || 'null');
    if (!saved || !saved.access_token || !saved.refresh_token || saved.url !== supabaseBaseUrl() || saved.key !== cloudCfg.supabaseAnonKey) return null;
    window.aymSupabaseLedgerAuth = saved;
    return saved;
  } catch (_) { return null; }
};
LedgerFeatures.cloud.supabaseAuthHeaders = function () {
  return { 'apikey': cloudCfg.supabaseAnonKey, 'Content-Type': 'application/json' };
};
LedgerFeatures.cloud.supabaseRefreshSession = async function () {
  const stopIfParty = function () {
    if (typeof window.aymPartySyncBlocked === 'function' && window.aymPartySyncBlocked()) throw new Error('Party portal sync stopped');
  };
  stopIfParty();
  const saved = supabaseLoadSession();
  if (!saved || !saved.refresh_token) throw new Error('Supabaseમાં ફરી સાઇન ઇન કરો.');
  const response = await fetch(supabaseBaseUrl() + '/auth/v1/token?grant_type=refresh_token', {
    method: 'POST', headers: supabaseAuthHeaders(), body: JSON.stringify({ refresh_token: saved.refresh_token })
  });
  stopIfParty();
  const data = await response.json().catch(() => ({}));
  stopIfParty();
  if (!response.ok) { supabaseClearSession(); throw new Error(data.msg || data.message || 'Supabase session refresh નિષ્ફળ (' + response.status + ').'); }
  return supabaseSaveSession(data);
};
LedgerFeatures.cloud.supabaseEnsureAdmin = async function () {
  const stopIfParty = function () {
    if (typeof window.aymPartySyncBlocked === 'function' && window.aymPartySyncBlocked()) throw new Error('Party portal sync stopped');
  };
  stopIfParty();
  let session = supabaseLoadSession();
  if (!session || !session.access_token) throw new Error('પહેલા Supabase Admin accountથી Sign in કરો.');
  if (session.expires_at && session.expires_at < Date.now() + 60000) {
    session = await supabaseRefreshSession();
    stopIfParty();
  }
  const authHeaders = { apikey: cloudCfg.supabaseAnonKey, Authorization: 'Bearer ' + session.access_token };
  const userResp = await fetch(supabaseBaseUrl() + '/auth/v1/user', { headers: authHeaders, cache: 'no-store' });
  stopIfParty();
  const user = await userResp.json().catch(() => ({}));
  stopIfParty();
  if (!userResp.ok || !user.id) { supabaseClearSession(); throw new Error('Supabase સાઇન-ઇન સમાપ્ત થયું. ફરી Sign in કરો.'); }
  const membershipUrl = supabaseBaseUrl() + '/rest/v1/aym_org_members?select=organization_id,role,is_active&auth_user_id=eq.' + encodeURIComponent(user.id) + '&is_active=eq.true&role=eq.admin';
  const memberResp = await fetch(membershipUrl, { headers: supabaseHeaders(), cache: 'no-store' });
  stopIfParty();
  const members = await memberResp.json().catch(() => []);
  stopIfParty();
  if (!memberResp.ok) throw new Error('Organization Admin પરવાનગી તપાસી શકાઈ નહીં (' + memberResp.status + '). Migration લાગુ કરો.');
  const wanted = String(cloudCfg.supabaseOrganizationId || '').trim();
  const matches = Array.isArray(members) ? members.filter(m => !wanted || m.organization_id === wanted) : [];
  if (!matches.length) throw new Error('આ Supabase account માટે પસંદ કરેલી સંસ્થામાં સક્રિય Admin membership નથી.');
  if (!wanted && matches.length > 1) throw new Error('એકથી વધુ સંસ્થાના Admin છો. Settingsમાં Organization ID પસંદ કરો.');
  stopIfParty();
  cloudCfg.supabaseOrganizationId = matches[0].organization_id;
  cloudCfg.supabaseAdminEmail = user.email || cloudCfg.supabaseAdminEmail || '';
  saveCloudConfig(cloudCfg);
  window.aymSupabaseCloudAuthorized = true;
  return { session, user, organizationId: cloudCfg.supabaseOrganizationId };
};
LedgerFeatures.cloud.supabaseSendAdminOtp = async function () {
  const urlInput = document.getElementById('supabaseUrl');
  const keyInput = document.getElementById('supabaseAnonKey');
  const emailInput = document.getElementById('supabaseAdminEmail');
  cloudCfg.supabaseUrl = String(urlInput && urlInput.value || cloudCfg.supabaseUrl || '').trim().replace(/\/+$/, '');
  cloudCfg.supabaseAnonKey = String(keyInput && keyInput.value || cloudCfg.supabaseAnonKey || '').trim();
  cloudCfg.supabaseAdminEmail = String(emailInput && emailInput.value || '').trim().toLowerCase();
  cloudCfg.supabaseOrganizationId = String((document.getElementById('supabaseOrganizationId') || {}).value || cloudCfg.supabaseOrganizationId || '').trim();
  if (!/^https:\/\//i.test(cloudCfg.supabaseUrl) || !cloudCfg.supabaseAnonKey || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cloudCfg.supabaseAdminEmail)) {
    showToast('⚠️ Supabase URL, Publishable Key અને સાચું Admin email ભરો'); return false;
  }
  if (cloudCfg.supabaseOrganizationId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cloudCfg.supabaseOrganizationId)) {
    cloudCfg.supabaseOrganizationId = '';
    const organizationInput = document.getElementById('supabaseOrganizationId');
    if (organizationInput) organizationInput.value = '';
    saveCloudConfig(cloudCfg);
    showToast('⚠️ Organization ID UUID હોવી જોઈએ. Project ref દૂર કર્યું; Admin sign-in પછી ID આપમેળે મળશે.');
    return false;
  }
  cloudCfg.provider = 'supabase';
  cloudCfg.supabaseTable = 'aym_cloud_ledger_snapshots';
  saveCloudConfig(cloudCfg);
  const status = document.getElementById('supabaseAuthStatus');
  const sendButton = document.getElementById('supabaseConnectBtn');
  const nextAllowed = Number(window.aymSupabaseAdminOtpResendAt || 0);
  if (Date.now() < nextAllowed) {
    const seconds = Math.ceil((nextAllowed - Date.now()) / 1000);
    if (status) status.textContent = 'ફરી OTP મોકલવા ' + seconds + ' સેકન્ડ રાહ જુઓ.';
    return false;
  }
  if (sendButton) sendButton.disabled = true;
  try {
    const response = await fetch(supabaseBaseUrl() + '/auth/v1/otp', {
      method: 'POST', headers: supabaseAuthHeaders(), body: JSON.stringify({ email: cloudCfg.supabaseAdminEmail, create_user: false })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const serverMessage = String(data.msg || data.message || '');
      if (/signups not allowed for otp/i.test(serverMessage)) {
        throw new Error('આ Supabase projectમાં આ Admin emailનું Auth user account નથી. Dashboard → Authentication → Usersમાં આ emailનો user બનાવો/ચકાસો અને તેને સક્રિય Admin membership સાથે જોડો. Public signups ચાલુ ન કરો.');
      }
      throw new Error(serverMessage || 'ઇમેલ OTP મોકલવામાં નિષ્ફળ (' + response.status + ').');
    }
    window.aymSupabaseAdminOtpResendAt = Date.now() + 45000;
    if (status) status.textContent = '✅ OTP મોકલ્યો. ઇમેલમાંથી 8 અંકનો કોડ દાખલ કરો.';
    showToast('✅ Admin email પર OTP મોકલ્યો');
    return true;
  } catch (error) {
    if (status) status.textContent = error.message || 'OTP મોકલી શકાયો નહીં.';
    showToast('❌ ' + (error.message || 'OTP મોકલી શકાયો નહીં'));
    return false;
  } finally {
    if (sendButton) setTimeout(function () { sendButton.disabled = false; }, Math.max(0, Number(window.aymSupabaseAdminOtpResendAt || 0) - Date.now()));
  }
};
LedgerFeatures.cloud.supabaseConnectAdmin = async function () {
  const otpInput = document.getElementById('supabaseAdminOtp');
  const code = String(otpInput && otpInput.value || '').replace(/\D/g, '');
  if (!/^[0-9]{8}$/.test(code)) { showToast('⚠️ ઇમેલમાં આવેલો 8 અંકનો OTP દાખલ કરો'); return false; }
  const verifyButton = document.getElementById('supabaseVerifyOtpBtn');
  const status = document.getElementById('supabaseAuthStatus');
  let sessionSaved = false;
  if (verifyButton) verifyButton.disabled = true;
  try {
    const response = await fetch(supabaseBaseUrl() + '/auth/v1/verify', {
      method: 'POST', headers: supabaseAuthHeaders(), body: JSON.stringify({ email: cloudCfg.supabaseAdminEmail, token: code, type: 'email' })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.access_token) throw new Error(data.msg || data.message || 'OTP ચકાસણી નિષ્ફળ (' + response.status + ').');
    supabaseSaveSession(data);
    sessionSaved = true;
    if (otpInput) otpInput.value = '';
    await supabaseEnsureAdmin();
    if (status) status.textContent = '✅ OTP ચકાસાયો અને Supabase Admin જોડાયું.';
    updateCloudUI();
    try { setupRealtimeSync(); } catch (rt) {}
    showToast('✅ Supabase Admin જોડાયું');
    /* The session is what Supabase's row-level security needed: fetch the ledger
       and the accounts now, so this device can log in without pressing Sync Pull. */
    try { if (typeof window.aymLoginScreenPull === 'function') await window.aymLoginScreenPull(); } catch (pullError) {}
    return true;
  } catch (error) {
    if (sessionSaved) supabaseClearSession();
    if (otpInput) otpInput.value = '';
    if (status) status.textContent = error.message || 'કનેક્શન નિષ્ફળ';
    showToast('❌ ' + (error.message || 'OTP ચકાસણી નિષ્ફળ'));
    return false;
  } finally {
    if (verifyButton) verifyButton.disabled = false;
  }
};
/* v1.2.138 — Admin ઈમેલ + પાસવર્ડ લોગિન.
   ઓળખ ઈમેલ જ છે (મોબાઇલ નહીં): એટલે પાસવર્ડ, OTP અને "પાસવર્ડ ભૂલાય તો" —
   ત્રણેય એક જ ઓળખ પર ચાલે. Supabase નું પોતાનું password grant વપરાય છે,
   એટલે session એ જ સ્વરૂપમાં આવે જે OTP પછી આવે છે — બાકીનો આખો સિંક-કોડ
   (લેજર વાંચ/લખ, CAS, 3.5 સેકન્ડનું વાંચન, "મુખ્ય બનાવો") એ જ રહે છે. */
LedgerFeatures.cloud.supabaseReadAdminFields = function () {
  const read = (id) => String((document.getElementById(id) || {}).value || '');
  cloudCfg.supabaseUrl = read('supabaseUrl').trim().replace(/\/+$/, '') || cloudCfg.supabaseUrl || '';
  cloudCfg.supabaseAnonKey = read('supabaseAnonKey').trim() || cloudCfg.supabaseAnonKey || '';
  /* ઈમેલ સેવ થયેલા મૂલ્ય પર પાછું ફરે — ખાલી બોક્સ કારણે જૂનું ઈમેલ ન ભૂંસાય. */
  cloudCfg.supabaseAdminEmail = (read('supabaseAdminEmail').trim() || cloudCfg.supabaseAdminEmail || '').toLowerCase();
  cloudCfg.supabaseOrganizationId = read('supabaseOrganizationId').trim() || cloudCfg.supabaseOrganizationId || '';
  cloudCfg.supabaseSyncKey = read('supabaseSyncKey').trim() || cloudCfg.supabaseSyncKey || 'main';
  return {
    password: read('supabaseAdminPassword'),
    next: read('supabaseAdminPasswordConfirm'),
    email: cloudCfg.supabaseAdminEmail
  };
};
LedgerFeatures.cloud.supabasePasswordReady = function (fields) {
  if (!/^https:\/\//i.test(cloudCfg.supabaseUrl) || !cloudCfg.supabaseAnonKey) {
    showToast('⚠️ પહેલાં Supabase Project URL અને Publishable Key ભરો'); return false;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) {
    showToast('⚠️ Admin account email ભરો'); return false;
  }
  if (!fields.password) { showToast('⚠️ પહેલાં Admin પાસવર્ડ ભરો'); return false; }
  return true;
};
/* સેશન મળ્યા પછી OTP માર્ગે થતું બધું જ — એ જ ક્રમમાં, એ જ helper વાપરીને. */
LedgerFeatures.cloud.supabaseAcceptSession = async function (data) {
  supabaseSaveSession(data);
  if (typeof updateCloudUI === 'function') updateCloudUI();
  try { if (typeof setupRealtimeSync === 'function') setupRealtimeSync(); } catch (_) {}
  await supabaseEnsureAdmin();
  if (typeof updateCloudUI === 'function') updateCloudUI();
  try { if (typeof window.aymLoginScreenPull === 'function') await window.aymLoginScreenPull(); } catch (_) {}
  return true;
};
LedgerFeatures.cloud.supabasePasswordSignIn = async function () {
  const fields = LedgerFeatures.cloud.supabaseReadAdminFields();
  if (!LedgerFeatures.cloud.supabasePasswordReady(fields)) return false;
  const status = document.getElementById('supabaseAuthStatus');
  const button = document.getElementById('supabasePasswordSignInBtn');
  const passwordInput = document.getElementById('supabaseAdminPassword');
  cloudCfg.provider = 'supabase';
  cloudCfg.supabaseTable = 'aym_cloud_ledger_snapshots';
  saveCloudConfig(cloudCfg);
  if (button) button.disabled = true;
  if (status) status.textContent = 'પાસવર્ડ ચકાસી રહ્યું છે…';
  try {
    const response = await fetch(supabaseBaseUrl() + '/auth/v1/token?grant_type=password', {
      method: 'POST', headers: supabaseAuthHeaders(),
      body: JSON.stringify({ email: fields.email, password: fields.password })
    });
    const data = await response.json().catch(() => ({}));
    /* એક જ સામાન્ય સંદેશ: ખાતું છે કે નથી એ બહાર જાણવું ન જોઈએ.
       Supabase નો લખાણ (દા.ત. Email not confirmed) જે સીધો મદદરૂપ હોય એ જ બતાવો. */
    if (!response.ok || !data.access_token) {
      const serverText = String(data.error_description || data.msg || data.message || '');
      const helpful = /confirm|banned|disabled|rate|limit/i.test(serverText) ? serverText : '';
      throw new Error(helpful || 'ઈમેલ કે પાસવર્ડ સાચો નથી. ભૂલાયું હોય તો OTP થી સાઇન-ઇન કરો.');
    }
    if (passwordInput) passwordInput.value = '';
    await LedgerFeatures.cloud.supabaseAcceptSession(data);
    if (status) status.textContent = '✅ પાસવર્ડ થી સાઇન-ઇન થયું — આ ડિવાઇસ હવે ક્લાઉડ સાથે જોડાયેલું છે.';
    showToast('✅ Admin સાઇન-ઇન થયું');
    return true;
  } catch (error) {
    if (status) status.textContent = error.message || 'સાઇન-ઇન નિષ્ફળ';
    showToast('❌ ' + (error.message || 'સાઇન-ઇન નિષ્ફળ'));
    return false;
  } finally {
    if (button) button.disabled = false;
  }
};
/* પાસવર્ડ સેટ/બદલવો — ફક્ત તાજા સેશન સાથે (OTP અથવા પાસવર્ડથી મળેલું).
   જૂનો પાસવર્ડ ચકાસવાનું કામ ઢાંચામાં જ છે — જૂનો પાસવર્ડ ખોટો હોય તો Supabase
   નવો પાસવર્ડ સ્વીકારશે નહીં, એટલે વધારાની ડિઝાઇનની જરૂર નથી. */
LedgerFeatures.cloud.supabasePasswordSave = async function () {
  const fields = LedgerFeatures.cloud.supabaseReadAdminFields();
  if (!fields.next) { showToast('⚠️ નવો પાસવર્ડ ભરો (8+ અક્ષર)'); return false; }
  if (fields.next.length < 8) { showToast('⚠️ પાસવર્ડ ઓછામાં ઓછો 8 અક્ષરનો રાખો'); return false; }
  if (/^\s|\s$/.test(fields.next)) { showToast('⚠️ પાસવર્ડની શરૂઆત કે અંતમાં ખાલી જગ્યા ન રાખો'); return false; }
  const status = document.getElementById('supabaseAuthStatus');
  const button = document.getElementById('supabasePasswordSaveBtn');
  if (!/^https:\/\//i.test(cloudCfg.supabaseUrl) || !cloudCfg.supabaseAnonKey) {
    showToast('⚠️ પહેલાં Supabase Project URL અને Publishable Key ભરો'); return false;
  }
  const session = supabaseLoadSession();
  if (!session || !session.access_token) {
    showToast('⚠️ પહેલાં OTP થી સાઇન-ઇન કરો, પછી પાસવર્ડ સેટ કરો'); return false;
  }
  if (button) button.disabled = true;
  if (status) status.textContent = 'પાસવર્ડ સેવ થઈ રહ્યો છે…';
  try {
    await supabaseEnsureAdmin();
    const response = await fetch(supabaseBaseUrl() + '/auth/v1/user', {
      method: 'PUT', headers: supabaseHeaders(),
      body: JSON.stringify({ password: fields.next })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.id) {
      throw new Error(String(data.error_description || data.msg || data.message || 'પાસવર્ડ સેવ થઈ શકાયો નહીં'));
    }
    const nextInput = document.getElementById('supabaseAdminPasswordConfirm');
    if (nextInput) nextInput.value = '';
    try {
      if (typeof currentSession !== 'undefined' && currentSession && currentSession.role === 'admin' && typeof users !== 'undefined' && Array.isArray(users) && typeof aymMakeHash === 'function') {
        const localAdmin = users.find(u => u && u.role === 'admin' && u.id === currentSession.userId);
        if (localAdmin) {
          localAdmin.password = aymMakeHash(fields.next);
          localAdmin.passwordUpdatedAt = new Date().toISOString();
          localAdmin.updatedAt = new Date().toISOString();
          if (typeof persistAll === 'function') persistAll();
          else if (typeof save === 'function' && typeof S !== 'undefined') save(S.users, users);
        }
      }
    } catch (_) {}
    if (status) status.textContent = '✅ પાસવર્ડ સેવ થયો — હવે કોઈ પણ ડિવાઇસ પર મોબાઇલ / ઈમેલ + પાસવર્ડથી સીધું સાઇન-ઇન થશે.';
    showToast('✅ પાસવર્ડ સેવ થયો');
    return true;
  } catch (error) {
    if (status) status.textContent = error.message || 'પાસવર્ડ સેવ થઈ શકાયો નહીં';
    showToast('❌ ' + (error.message || 'પાસવર્ડ સેવ થઈ શકાયો નહીં'));
    return false;
  } finally {
    if (button) button.disabled = false;
  }
};
LedgerFeatures.cloud.supabaseDisconnectAdmin = async function () {
  const session = supabaseLoadSession();
  try { if (session && session.access_token) await fetch(supabaseBaseUrl() + '/auth/v1/logout', { method: 'POST', headers: { apikey: cloudCfg.supabaseAnonKey, Authorization: 'Bearer ' + session.access_token } }); } catch (_) {}
  supabaseClearSession();
  try { setupRealtimeSync(); } catch (rt) {}
  const status = document.getElementById('supabaseAuthStatus');
  if (status) status.textContent = 'Supabaseમાંથી Sign out થયું.';
  updateCloudUI();
  showToast('Supabaseમાંથી Sign out થયું.');
};
LedgerFeatures.cloud.supabaseHeaders = function () {
  /* Authorized Admin table/RPC callers also use this helper directly. Check at
     header creation, immediately before their fetch, not only at function entry. */
  if (typeof window.aymPartySyncBlocked === 'function' && window.aymPartySyncBlocked()) throw new Error('Party portal sync stopped');
  const session = supabaseAuthState();
  if (!session || !session.access_token) throw new Error('Supabase Admin સાઇન ઇન જરૂરી છે.');
  return {
    'apikey': cloudCfg.supabaseAnonKey,
    'Authorization': 'Bearer ' + session.access_token,
    'Content-Type': 'application/json'
  };
};
LedgerFeatures.cloud.supabaseUpsert = async function (payload, expectedUpdatedAt) {
  const stopIfParty = function () {
    if (typeof window.aymPartySyncBlocked === 'function' && window.aymPartySyncBlocked()) throw new Error('Party portal sync stopped');
  };
  stopIfParty();
  const auth = await supabaseEnsureAdmin();
  stopIfParty();
  await nsCheckGlobalResetEpoch(auth);
  stopIfParty();
  if (!payload || typeof payload !== 'object') throw new Error('Invalid ledger payload.');
  payload._meta = payload._meta && typeof payload._meta === 'object' ? payload._meta : {};
  payload._meta.globalResetEpoch = String(window.__aymGlobalResetEpoch || '');
  /* Resolve before writing: a drifted name must not create a second, empty row
     next to the real ledger. Same name for the CAS filter and the payload. */
  const syncKey = await nsResolveSupabaseSyncKey(auth);
  stopIfParty();
  const table = /^[a-z][a-z0-9_]*$/i.test(cloudCfg.supabaseTable || '') ? cloudCfg.supabaseTable : 'aym_cloud_ledger_snapshots';
  // Compare-and-swap prevents a stale device from overwriting newer data.
  if (expectedUpdatedAt === undefined) {
    const previous = await supabaseFetchRow();
    stopIfParty();
    expectedUpdatedAt = previous ? previous.updated_at : null;
  }
  const filter = '?organization_id=eq.' + encodeURIComponent(auth.organizationId) + '&sync_key=eq.' + encodeURIComponent(syncKey);
  /* A first write (nothing in the cloud yet) is a POST, and PostgREST has no row
     to filter, so it takes no query at all. Every later write is a PATCH that
     MUST carry the filter: dropping it would update every row of the table. The
     sync_key is part of that filter, so it can never be written under one name
     and read under another. */
  const url = supabaseBaseUrl() + '/rest/v1/' + encodeURIComponent(table) + (expectedUpdatedAt === null ? '' : filter + '&updated_at=eq.' + encodeURIComponent(expectedUpdatedAt));
  stopIfParty();
  const response = await fetch(url, {
    method: expectedUpdatedAt === null ? 'POST' : 'PATCH',
    headers: { ...supabaseHeaders(), Prefer: 'return=representation' },
    body: JSON.stringify({ organization_id: auth.organizationId, sync_key: syncKey, data: payload, updated_at: new Date().toISOString(), updated_by: auth.user.id })
  });
  stopIfParty();
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    stopIfParty();
    const error = new Error(body.message || body.details || 'Supabase સેવ નિષ્ફળ (' + response.status + ').');
    if (response.status === 409 && body.code === '23505') error.syncConflict = true;
    throw error;
  }
  const saved = await response.json();
  stopIfParty();
  if (!Array.isArray(saved) || saved.length !== 1) {
    const error = new Error('બીજા ડિવાઇસએ Ledger બદલ્યું છે. ફરી મર્જ કરો.');
    error.syncConflict = true;
    throw error;
  }
  return saved;
};
  /* ---- Which row is this ledger on? -------------------------------------------
     The stored name is what this device was told to use, and it is honoured
     first. But a row can sit under another name in the same organization — a
     row created before the name was entered, an older device that defaulted to
     'default', a hand-typed name in Settings. Believing the stored name alone
     meant a device read an empty slot forever while its data sat one name away:
     the peek then reported "no ledger here", and the pull never ran.

     So the name is resolved once: the stored name, then any other row of this
     organization that actually carries a ledger. A resolved name is written back
     (and said out loud once) so every later read, write, peek and merge-base
     agrees with it. Reads never create a row; writing still uses exactly the
     name that resolution produced, so a stray name can never start a second
     empty row next to the real one. */
  var NS_SYNC_KEY_RE = /^[A-Za-z0-9._@-]{1,64}$/;
  var NS_KEY_DRIFT_KEY = 'aym_sync_key_drift_v1';
  var NS_KEY_CHOSEN_PREFIX = 'aym_sync_key_chosen_v1:';
  var nsSyncKeyResolved = '';
  function nsSyncKeyWanted(){
    try {
      var last = String(localStorage.getItem(NS_KEY_DRIFT_KEY) || '');
      if (last) return last;
    } catch(e) {}
    var k = (typeof cloudCfg !== 'undefined' && cloudCfg && cloudCfg.supabaseSyncKey) || '';
    return String(k).trim() || 'main';
  }
  function nsSyncKeyFor(){
    var want = nsSyncKeyWanted();
    return nsSyncKeyResolved || want;
  }
  window.aymLoanSyncKey = nsSyncKeyFor;
  function nsSyncKeyNote(key, final, rows){
    nsSyncKeyResolved = key;
    try { if (cloudCfg.supabaseSyncKey !== key) { cloudCfg.supabaseSyncKey = key; if (typeof saveCloudConfig === 'function') saveCloudConfig(cloudCfg); } } catch(e) {}
    try {
      if (final && localStorage.getItem(NS_KEY_DRIFT_KEY) !== final) {
        localStorage.setItem(NS_KEY_DRIFT_KEY, final);
        if (typeof showToast === 'function') showToast('☁️ લેજર “' + final + '” નામ પર છે — ત્યાંથી સિંક થશે');
        if (typeof appendSyncLog === 'function') appendSyncLog('Sync name “' + key + '” પર લેજર નથી; “' + final + '” પર મળ્યું — એ વાપર્યું', 'ok');
      }
    } catch(e) {}
  }
  /* Was this row name chosen by an Admin for this organization (Settings → Sync
     name), or is it just the name the app starts with? The distinction is what
     lets a row created as 'default' be found by a device whose stored name is
     still the implicit 'main'. */
  function nsSyncKeyChosen(orgId, key){
    try { return localStorage.getItem(NS_KEY_CHOSEN_PREFIX + String(orgId || '')) === key; } catch(e) { return false; }
  }
  function nsSyncKeyMarkChosen(orgId, key){
    try { if (orgId && key) localStorage.setItem(NS_KEY_CHOSEN_PREFIX + String(orgId), String(key)); } catch(e) {}
  }
  var NS_RESET_SEEN_PREFIX = 'aym_global_reset_seen_v1:';
  window.__aymGlobalResetEpoch = '';
  function nsResetLocalLedger(epoch, retainedSettings, resetOrganizationId){
    entries = []; moduleRecords = []; loanForms = []; guarantorChangeForms = []; loanTombstones = [];
    messages = []; loginHistory = []; parties = []; categories = []; customModules = [];
    users = (Array.isArray(users) ? users : []).filter(function(u){ return u && u.role === 'admin'; });
    try {
      if (retainedSettings && typeof retainedSettings === 'object' && LedgerFeatures.cloud && typeof LedgerFeatures.cloud.applyCloudData === 'function') {
        LedgerFeatures.cloud.applyCloudData(retainedSettings);
      }
    } catch(e) {}
    window.__aymGlobalResetEpoch = String(epoch || '');
    try {
      var resetOrg = String(resetOrganizationId || cloudCfg.supabaseOrganizationId || '');
      if (resetOrg) localStorage.setItem(NS_RESET_SEEN_PREFIX + resetOrg, String(epoch || ''));
    } catch(e) {}
    currentModuleId = null; editingLoanForm = null; editingGcForm = null; detailedViewActive = false;
    try { if (expandedPartyGroups && expandedPartyGroups.clear) expandedPartyGroups.clear(); } catch(e) {}
    try { if (activeFilters) { activeFilters.categories.clear(); activeFilters.partyName = ''; activeFilters.accountType = 'all'; } } catch(e) {}
    try { if (window.aymTombReset) window.aymTombReset(); } catch(e) {}
    try { if (window.aymRecycleReset) window.aymRecycleReset(); } catch(e) {}
    try { persistAll(); save(S.messages, messages); save(S.loginHistory, loginHistory); } catch(e) {}
    try { localStorage.removeItem(nsBaseKey()); } catch(e) {}
    try { nsBase = null; nsBaseLoadedKey = nsBaseKey(); window.__aymSyncSeen = false; } catch(e) {}
    try { applyLogo(); populatePartyList(); refreshAllSelects(); renderCategoryMultiDropdown(); renderSidebarModules(); } catch(e) {}
    ['renderSettingsModules','renderSettingsLoan','renderSettingsParties','renderSettingsCategories','renderSettingsUsers',
     'renderLoanFormsList','renderGcFormList','refreshEntryViews','updateTotalEntriesCount','updateDashboard',
     'updateUnreadBadge','updateUserBadge','updateLoanFormBadge'].forEach(function(fn){
      try { if (typeof window[fn] === 'function') window[fn](); } catch(e) {}
    });
    try { switchView('home'); } catch(e) {}
  }
  async function nsCheckGlobalResetEpoch(auth){
    var org = String((auth && auth.organizationId) || cloudCfg.supabaseOrganizationId || '');
    if (!org) throw new Error('Supabase organization is missing; cannot verify Global Reset state.');
    var url = supabaseBaseUrl() + '/rest/v1/aym_ledger_reset_epochs?select=reset_epoch&organization_id=eq.' + encodeURIComponent(org) + '&limit=1';
    var response = await fetch(url, { headers: supabaseHeaders(), cache: 'no-store' });
    if (!response.ok) {
      var errorBody = await response.json().catch(function(){ return {}; });
      var resetReadError = String(errorBody.message || errorBody.details || '') + ' ' + String(errorBody.code || '');
      /* Before the feature migration exists, preserve the existing Sync flow;
         the destructive RPC itself still fails closed until the migration is applied. */
      if (response.status === 404 && /aym_ledger_reset_epochs|PGRST205|42P01/i.test(resetReadError)) {
        window.__aymGlobalResetEpoch = '';
        return '';
      }
      throw new Error(errorBody.message || 'Global Reset protection is unavailable (' + response.status + '). Apply the latest Supabase migration.');
    }
    var rows = await response.json().catch(function(){ return []; });
    var epoch = Array.isArray(rows) && rows[0] ? String(rows[0].reset_epoch || '') : '';
    window.__aymGlobalResetEpoch = epoch;
    var seen = null;
    try { seen = localStorage.getItem(NS_RESET_SEEN_PREFIX + org); } catch(e) {}
    if (epoch && seen !== epoch) {
      var settingsUrl = supabaseBaseUrl() + '/rest/v1/aym_ledger_reset_epochs?select=settings&organization_id=eq.' + encodeURIComponent(org) + '&limit=1';
      var settingsResponse = await fetch(settingsUrl, { headers: supabaseHeaders(), cache: 'no-store' });
      if (!settingsResponse.ok) throw new Error('Reset completed, but preserved settings could not be fetched (' + settingsResponse.status + '). Retry Sync.');
      var settingsRows = await settingsResponse.json().catch(function(){ return []; });
      nsResetLocalLedger(epoch, settingsRows[0] && settingsRows[0].settings, org);
    } else if (seen === null) { try { localStorage.setItem(NS_RESET_SEEN_PREFIX + org, epoch); } catch(e) {} }
    return epoch;
  }
  window.aymGlobalLedgerReset = async function(){
    if (!isAdmin()) throw new Error('Admin login is required.');
    if ((cloudCfg.provider || 'jsonbin') !== 'supabase') throw new Error('Choose Supabase Cloud Sync first.');
    var auth = await supabaseEnsureAdmin();
    var org = String(auth && auth.organizationId || cloudCfg.supabaseOrganizationId || '');
    if (!org) throw new Error('Supabase organization is missing.');
    var response = await fetch(supabaseBaseUrl() + '/rest/v1/rpc/aym_global_ledger_reset', {
      method: 'POST', headers: Object.assign({}, supabaseHeaders(), { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ p_organization_id: org })
    });
    var result = await response.json().catch(function(){ return {}; });
    if (!response.ok) throw new Error(result.message || result.details || 'Supabase Global Reset failed (' + response.status + '). Apply the latest migration and verify Admin access.');
    var epoch = String(result.reset_epoch || '');
    if (!epoch) throw new Error('Supabase reset completed without a reset epoch; stop syncing and contact support.');
    nsResetLocalLedger(epoch, result.settings, org);
    if (cloudCfg.githubBackupEnabled && typeof window.aymGitHubBackup === 'function') {
      try {
        var cleanBackup = getCloudDataPayload();
        cleanBackup._meta = cleanBackup._meta || {};
        cleanBackup._meta.globalResetEpoch = epoch;
        await window.aymGitHubBackup(cleanBackup);
      }
      catch (backupError) { throw new Error('Supabase ledger was reset, but the optional GitHub backup could not be replaced: ' + String(backupError && backupError.message || backupError)); }
    }
    showToast('✅ Global Reset પૂર્ણ — ' + (Number(result.snapshots_deleted) || 0) + ' cloud snapshot અને સ્થાનિક ledger સાફ. Admin login અને settings સુરક્ષિત.');
    return result;
  };
  function nsSumRows(r){ return r && r.data && String(r.data._meta && r.data._meta.recordCount) === '0'; }
  /* No ledger found (or the lookup failed): use the stored name for this call, but do
     not settle on it. Settling would keep this page on that name until a reload, even
     after another device created the ledger under a different one. */
  function nsSyncKeyUnsettled(want){
    nsSyncKeyNote(want);
    nsSyncKeyResolved = '';
    return want;
  }
  /* Called by every read. Returns the name actually used, or '' when this
     organization has no ledger at all (the caller then behaves as before). */
  async function nsResolveSupabaseSyncKey(auth){
    if (NS_SYNC_KEY_RE.test(nsSyncKeyResolved)) return nsSyncKeyResolved;
    var want = nsSyncKeyWanted();
    var table = /^[a-z][a-z0-9_]*$/i.test((cloudCfg && cloudCfg.supabaseTable) || '') ? cloudCfg.supabaseTable : 'aym_cloud_ledger_snapshots';
    var orgId = String((auth && auth.organizationId) || (cloudCfg && cloudCfg.supabaseOrganizationId) || '');
    if (!orgId) { nsSyncKeyNote(want); return want; }
    try {
      var query = '?select=sync_key,data,updated_at&organization_id=eq.' + encodeURIComponent(orgId) + '&order=updated_at.desc';
      var resp = await fetch(supabaseBaseUrl() + '/rest/v1/' + encodeURIComponent(table) + query, { headers: supabaseHeaders(), cache: 'no-store' });
      if (!resp.ok) return nsSyncKeyUnsettled(want);
      var rows = await resp.json().catch(function(){ return null; });
      if (!Array.isArray(rows) || !rows.length) return nsSyncKeyUnsettled(want);
      /* Only a real name counts. A joined row with no sync_key would otherwise
         stringify to "undefined", which is a perfectly valid name to a regex. */
      var keyOf = function(row){ var k = row && row.sync_key; return (typeof k === 'string' && NS_SYNC_KEY_RE.test(k)) ? k : ''; };
      var byKey = function(k){ for (var i = 0; i < rows.length; i++) if (keyOf(rows[i]) === k) return rows[i]; return null; };
      var mine = byKey(want);
      if (mine && !nsSumRows(mine)) { nsSyncKeyNote(want); return want; }

      /* Every row of this organization, in the order that decides which ledger
         this device should follow:
           1. one that actually holds records, preferring a name the Admin chose
              (this is the field case: a ledger under "default", device says "main")
           2. failing that, the stored name itself
           3. failing that, the first real row name
         An empty row is never preferred over a name the Admin chose. */
      var real = [], chosenRow = '';
      for (var i = 0; i < rows.length; i++) {
        var k = keyOf(rows[i]);
        if (!k) continue;
        if (nsSumRows(rows[i])) { if (!chosenRow && nsSyncKeyChosen(orgId, k)) chosenRow = k; continue; }
        if (!real.length) real.push(k);
        if (nsSyncKeyChosen(orgId, k)) { real = [k]; break; }
      }
      if (real.length) { nsSyncKeyNote(real[0], real[0] !== want ? real[0] : '', rows); return real[0]; }
      if (chosenRow) { nsSyncKeyNote(chosenRow, chosenRow !== want ? chosenRow : '', rows); return chosenRow; }
      nsSyncKeyNote(want);
      return want;
    } catch(e) { return nsSyncKeyUnsettled(want); }
  }
LedgerFeatures.cloud.supabaseFetchRow = async function () {
  const stopIfParty = function () {
    if (typeof window.aymPartySyncBlocked === 'function' && window.aymPartySyncBlocked()) throw new Error('Party portal sync stopped');
  };
  stopIfParty();
  const auth = await supabaseEnsureAdmin();
  stopIfParty();
  await nsCheckGlobalResetEpoch(auth);
  stopIfParty();
  const table = /^[a-z][a-z0-9_]*$/i.test(cloudCfg.supabaseTable || '') ? cloudCfg.supabaseTable : 'aym_cloud_ledger_snapshots';
  /* order first: without it PostgREST is free to hand back any row, and a
     duplicated (organization_id, sync_key) pair would read as "old data". */
  const syncKey = await nsResolveSupabaseSyncKey(auth);
  stopIfParty();
  const query = '?select=data,updated_at&organization_id=eq.' + encodeURIComponent(auth.organizationId) + '&sync_key=eq.' + encodeURIComponent(syncKey) + '&order=updated_at.desc&limit=1';
  stopIfParty();
  const response = await fetch(supabaseBaseUrl() + '/rest/v1/' + encodeURIComponent(table) + query, { headers: supabaseHeaders(), cache: 'no-store' });
  stopIfParty();
  if (!response.ok) { const body = await response.json().catch(() => ({})); stopIfParty(); throw new Error(body.message || body.details || 'Supabase data લાવી શકાઈ નહીં (' + response.status + ').'); }
  const rows = await response.json();
  stopIfParty();
  return Array.isArray(rows) && rows.length ? rows[0] : null;
};
LedgerFeatures.cloud.restoreSidebarSections = function () {
  ['forms', 'reports', 'data', 'cloud'].forEach(s => {
    const el = document.getElementById('sidebar' + s.charAt(0).toUpperCase() + s.slice(1) + 'Collapsible');
    if (!el) return;
    try {
      if (localStorage.getItem('fm_sidebar_' + s + '_open') === '1') el.classList.add('open');
    } catch (_) {}
  });
};
function aymSanitizeLoanPayload(payload, oldMarkers) {
  if (!payload || !window.AYMLoanStore || typeof window.AYMLoanStore.sanitizeLoanData !== 'function') return payload;
  var clean = window.AYMLoanStore.sanitizeLoanData(payload, oldMarkers);
  Object.keys(clean).forEach(function (k) { if (Object.prototype.hasOwnProperty.call(payload, k) || k === 'loanTombstones') payload[k] = clean[k]; });
  if (Array.isArray(payload.onlineForms)) payload.onlineForms = payload.onlineForms.filter(function (row) {
    if (!row || typeof row !== 'object') return false;
    var status = String(row.status || '').trim().toLowerCase(), fd = row.payload && row.payload.form_data || {};
    if (row.voided === true || row.deleted === true || row.isDeleted === true || row.deletedAt || ['void','voided','deleted'].indexOf(status) >= 0) return false;
    if (row.form_type === 'loan_application' && ['cancelled','canceled','withdrawn'].indexOf(status) >= 0) return false;
    var marked = function (kind, id) { return !!id && (clean.loanTombstones || []).some(function (t) { return t && t.kind === kind && String(t.id) === (kind === 'application' ? String(id).trim().toLowerCase() : String(id)); }); };
    if (row.form_type === 'loan_application' && marked('application', row.id)) return false;
    if (row.form_type === 'guarantor_change' && (marked('record', fd.loanRecordId) || marked('form', fd.loanFormId))) return false;
    return true;
  });
  return payload;
}
function aymPurgeLocalLoanData() {
  try {
    if (!window.AYMLoanStore || typeof window.AYMLoanStore.sanitizeLoanData !== 'function') return;
    var before = { entries: entries, moduleRecords: moduleRecords, loanForms: loanForms, guarantorChangeForms: guarantorChangeForms, loanTombstones: loanTombstones };
    var lengths = { entries: entries.length, moduleRecords: moduleRecords.length, loanForms: loanForms.length, guarantorChangeForms: guarantorChangeForms.length };
    var oldMarkers = JSON.stringify(loanTombstones || []);
    var clean = aymSanitizeLoanPayload(before);
    var changed = ['entries', 'moduleRecords', 'loanForms', 'guarantorChangeForms'].filter(function (k) { return clean[k].length !== lengths[k]; });
    if (JSON.stringify(clean.loanTombstones) !== oldMarkers) changed.push('loanTombstones');
    entries = clean.entries; moduleRecords = clean.moduleRecords; loanForms = clean.loanForms; guarantorChangeForms = clean.guarantorChangeForms; loanTombstones = clean.loanTombstones;
    if (changed.length && !window.aymPartyReadOnlyCloud && typeof S !== 'undefined' && typeof save === 'function') changed.forEach(function (k) { try { save(S[k], clean[k]); } catch (_) {} });
    if (changed.length && typeof window.aymRecyclePruneLoan === 'function') window.aymRecyclePruneLoan();
    return changed.length > 0;
  } catch (_) { return false; }
}
window.aymPurgeLocalLoanData = aymPurgeLocalLoanData;
LedgerFeatures.cloud.getCloudDataPayload = function () {
  aymPurgeLocalLoanData();
  return {
    entries,
    parties,
    categories,
    logoSettings,
    reportColSettings,
    moduleRecords,
    customModules,
    entryViewDefault: (function () { try { return localStorage.getItem('fm_entry_view_default_v1') || 'expand'; } catch (e) { return 'expand'; } })(),
    memberFeeConfig: (function () { try { return window.AYM_MEMBER_FEE && typeof window.AYM_MEMBER_FEE.loadConfig === 'function' ? window.AYM_MEMBER_FEE.loadConfig() : null; } catch (e) { return null; } })(),
    accounts: window.aymAccounts || [],
    sectionKinds: window.aymSectionKinds || [],
    loanForms,
    loanPlans: LOAN_PLANS,
    loanTerms: LOAN_TERMS,
    loanCfg: LOAN_CFG,
    guarantorChangeForms,
    loanTombstones,
    guarantorTerms: GC_TERMS,
    _meta: {
      version: '4.0',
      exportedAt: new Date().toISOString(),
      recordCount: entries.length
    }
  };
};
LedgerFeatures.cloud.applyCloudData = function (data) {
  if (!data || typeof data !== 'object') return false;
  if (data.entries && Array.isArray(data.entries)) entries = (window.AYMLoanStore ? window.AYMLoanStore.mergeEntries(entries, data.entries) : data.entries);
  if (data.parties && Array.isArray(data.parties)) parties = data.parties;
  if (data.categories && Array.isArray(data.categories)) categories = data.categories;
  if (data.logoSettings && typeof data.logoSettings === 'object') logoSettings = data.logoSettings;
  if (data.reportColSettings && typeof data.reportColSettings === 'object') reportColSettings = data.reportColSettings;
  if (Array.isArray(data.loanTombstones) && typeof window.aymLoanPruneTombstones === 'function') {
    var _tmap = {};
    (loanTombstones || []).concat(data.loanTombstones).forEach(function (t) { if (t && t.kind && t.id) _tmap[t.kind + ':' + t.id] = t; });
    loanTombstones = window.aymLoanPruneTombstones(Object.keys(_tmap).map(function (k) { return _tmap[k]; }));
  }
  if (data.moduleRecords && Array.isArray(data.moduleRecords)) { moduleRecords = window.aymLoanMergeRecords(moduleRecords, data.moduleRecords.filter(r => r && typeof r === 'object' && r.id)); var _deadRec = window.aymLoanTombstoneIds('record'); moduleRecords = moduleRecords.filter(r => !_deadRec[String(r.id)]); }
  if (data.customModules && Array.isArray(data.customModules)) customModules = data.customModules.filter(m => m && typeof m === 'object' && m.id);
  if (Array.isArray(data.accounts) && data.accounts.length && typeof window.aymAccountsAdopt === 'function') window.aymAccountsAdopt(data.accounts);
  if (Array.isArray(data.sectionKinds) && typeof window.aymKindsRestore === 'function') window.aymKindsRestore(data.sectionKinds);
  if (data.entryViewDefault && typeof window.evmRestoreDefault === 'function') window.evmRestoreDefault(data.entryViewDefault);
  if (data.memberFeeConfig && typeof data.memberFeeConfig === 'object' && window.AYM_MEMBER_FEE && typeof window.AYM_MEMBER_FEE.adoptConfig === 'function') window.AYM_MEMBER_FEE.adoptConfig(data.memberFeeConfig);
  if (data.loanForms && Array.isArray(data.loanForms)) { loanForms = aymMergeById(loanForms, data.loanForms.filter(f => f && typeof f === 'object' && f.id)); var _deadForm = window.aymLoanTombstoneIds('form'); loanForms = loanForms.filter(f => !_deadForm[String(f.id)]); }
  if (data.loanPlans && Array.isArray(data.loanPlans)) LOAN_PLANS = data.loanPlans.filter(p => p && typeof p === 'object');
  if (data.loanTerms && Array.isArray(data.loanTerms)) LOAN_TERMS = normalizeLoanTerms(data.loanTerms.filter(t => typeof t === 'string'));
  if (data.loanCfg && typeof data.loanCfg === 'object') {
    var _remoteCfgVer = Number(data.loanCfg.cfgVersion) || 0, _localCfgVer = Number(LOAN_CFG.cfgVersion) || 0;
    if (window.AYMLoanStore ? window.AYMLoanStore.cfgIsNewer(data.loanCfg, LOAN_CFG) : (_remoteCfgVer > _localCfgVer || (_remoteCfgVer === _localCfgVer && String(data.loanCfg.updatedAt || '') > String(LOAN_CFG.updatedAt || '')))) {
      LOAN_CFG = Object.assign({}, DEFAULT_LOAN_CFG, data.loanCfg);
      try { localStorage.setItem(AYM_LOAN_CFG_KEY, JSON.stringify(LOAN_CFG)); } catch (e) {}
    }
  }
  if (data.guarantorChangeForms && Array.isArray(data.guarantorChangeForms)) { guarantorChangeForms = aymMergeById(guarantorChangeForms, data.guarantorChangeForms.filter(f => f && typeof f === 'object' && f.id)); var _deadGc = window.aymLoanTombstoneIds('gc'); guarantorChangeForms = guarantorChangeForms.filter(f => !_deadGc[String(f.id)]); }
  if (data.guarantorTerms && Array.isArray(data.guarantorTerms)) GC_TERMS = data.guarantorTerms.filter(t => typeof t === 'string');
  aymPurgeLocalLoanData();
  return true;
};
LedgerFeatures.cloud.syncPushToCloud = async function () {
  const stopIfParty = function () {
    if (typeof window.aymPartySyncBlocked === 'function' && window.aymPartySyncBlocked()) throw new Error('Party portal sync stopped');
  };
  stopIfParty();
  if (!isAdmin()) {
    showToast('🔒');
    return;
  }
  const provider = cloudCfg.provider || 'jsonbin';
  if (provider === 'supabase') {
    if (!cloudCfg.supabaseUrl || !cloudCfg.supabaseAnonKey || !cloudCfg.supabaseOrganizationId) {
      showToast('⚠️ Supabase સેટિંગ ભરો');
      return;
    }
    setSyncStatus('syncing', 'મોકલાય છે…');
    appendSyncLog('Push → Supabase', 'info');
    try {
      /* supabaseUpsert compares on the updated_at it read a moment earlier, so a
         second Admin device that lands its push in between makes this one fail.
         Re-pull, merge the winner's rows and retry instead of losing the edit —
         the same compare-and-swap loop the Party request path already uses. */
      for (let attempt = 1; ; attempt++) {
        try {
          const payload = getCloudDataPayload();
          payload._meta.pushedAt = new Date().toISOString();
          await supabaseUpsert(payload);
          stopIfParty();
          break;
        } catch (casErr) {
          if (!casErr || !casErr.syncConflict || attempt >= 3) throw casErr;
          appendSyncLog('Push collided with another device — merging and retrying (' + attempt + '/3)', 'info');
          const remote = await supabaseFetchRow();
          stopIfParty();
          if (remote && remote.data) {
            if (!applyCloudData(remote.data)) throw new Error('Cloud apply was refused');
            persistAll();
          }
        }
      }
      cloudCfg.lastSync = new Date().toISOString();
      cloudCfg.lastSyncTs = Date.now();
      saveCloudConfig(cloudCfg);
      updateCloudUI();
      setSyncStatus('synced', 'સિંક થયું');
      appendSyncLog('Push OK', 'ok');
      showToast('☁️ ક્લાઉડ પર મોકલ્યું');
      /* the other devices of the same organization hear about it too - but only the ones whose
         owner turned that notice on, and only "the ledger changed", never what changed.
         v1.2.211: the event itself is what the entry form just did - an add or an edit gets
         its own kind, so the notice can say which one happened (still never a figure). */
      stopIfParty();
      try {
        if (window.aymPushNotify && typeof window.aymPushNotify.send === 'function') {
          var peLedgerOp = String(window.aymLastLedgerOp || '');
          window.aymLastLedgerOp = '';
          window.aymPushNotify.send(peLedgerOp === 'add' ? 'ledger_add' : peLedgerOp === 'edit' ? 'ledger_edit' : 'ledger');
        }
      } catch (pe) {}
      refreshEntryViews();
    } catch (err) {
      setSyncStatus('error', 'નિષ્ફળ');
      appendSyncLog('Push err: ' + err.message, 'err');
      showToast('❌ ' + err.message);
      throw err;
    }
    return;
  }
  if (!cloudCfg.apiKey || !cloudCfg.binId) {
    showToast('⚠️ API કી અને Bin ID ભરો');
    return;
  }
  setSyncStatus('syncing', 'મોકલાય છે…');
  appendSyncLog('Push → JSONBin', 'info');
  try {
    const payload = getCloudDataPayload();
    stopIfParty();
    const resp = await fetch('https://api.jsonbin.io/v3/b/' + cloudCfg.binId, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Master-Key': cloudCfg.apiKey
      },
      body: JSON.stringify(payload)
    });
    stopIfParty();
    if (!resp.ok) {
      const t = await resp.text().catch(() => '');
      const msg = 'HTTP ' + resp.status + (t ? ' — ' + t.slice(0, 160) : '');
      try { aymLog('cloud', 'jsonbin push failed', msg); } catch (_) {}
      throw new Error(msg);
    }
    cloudCfg.lastSync = new Date().toISOString();
    cloudCfg.lastSyncTs = Date.now();
    saveCloudConfig(cloudCfg);
    updateCloudUI();
    setSyncStatus('synced', 'સિંક થયું');
    appendSyncLog('Push OK', 'ok');
    showToast('☁️ ક્લાઉડ પર મોકલ્યું');
    refreshEntryViews();
  } catch (err) {
    setSyncStatus('error', 'નિષ્ફળ');
    appendSyncLog('Err: ' + err.message, 'err');
    showToast('❌ ' + err.message);
    throw err;
  }
};
LedgerFeatures.cloud.syncPullFromCloud = async function (silent) {
  const stopIfParty = function () {
    if (typeof window.aymPartySyncBlocked === 'function' && window.aymPartySyncBlocked()) throw new Error('Party portal sync stopped');
  };
  stopIfParty();
  if (!isAdmin()) {
    if (!silent) showToast('🔒');
    return;
  }
  const provider = cloudCfg.provider || 'jsonbin';
  if (provider === 'supabase') {
    if (!cloudCfg.supabaseUrl || !cloudCfg.supabaseAnonKey || !cloudCfg.supabaseOrganizationId) {
      if (!silent) showToast('⚠️ સેટિંગ પૂરું કરો');
      return;
    }
    if (!silent) {
      setSyncStatus('syncing', 'લાવાય છે…');
      appendSyncLog('Pull ← Supabase', 'info');
    }
    try {
      const row = await supabaseFetchRow();
      stopIfParty();
      if (!row || !row.data) {
        if (!silent) showToast('⚠️ ડેટા નથી');
        setSyncStatus('idle', 'તૈયાર');
        return;
      }
      const remoteTs = row.updated_at;
      if (silent && remoteTs && new Date(remoteTs).getTime() <= (cloudCfg.lastSyncTs || 0)) return;
      if (!applyCloudData(row.data)) throw new Error('Invalid');
      persistAll();
      cloudCfg.lastSync = new Date().toISOString();
      cloudCfg.lastSyncTs = Date.now();
      saveCloudConfig(cloudCfg);
      updateCloudUI();
      setSyncStatus('synced', 'સિંક થયું');
      appendSyncLog('Pull OK', 'ok');
      if (!silent) showToast('☁️ ક્લાઉડથી લીધું');
      applyLogo();
      populatePartyList();
      refreshAllSelects();
      refreshEntryViews();
      renderSidebarModules();
      if (typeof renderSettingsModules === 'function') renderSettingsModules();
      if (typeof renderSettingsLoan === 'function') renderSettingsLoan();
      if (typeof renderLoanTermsList === 'function') renderLoanTermsList();
      if (typeof renderLoanPlansTable === 'function') renderLoanPlansTable();
      if (typeof renderLoanFormsList === 'function') renderLoanFormsList();
      if (typeof updateLoanFormBadge === 'function') updateLoanFormBadge();
      if (typeof renderGcFormList === 'function') renderGcFormList();
      if (typeof renderGcTermsList === 'function') renderGcTermsList();
    } catch (err) {
      setSyncStatus('error', 'નિષ્ફળ');
      appendSyncLog('Err: ' + err.message, 'err');
      if (!silent) showToast('❌ ' + err.message);
      throw err;
    }
    return;
  }
  if (!cloudCfg.apiKey || !cloudCfg.binId) {
    if (!silent) showToast('⚠️ સેટિંગ પૂરું કરો');
    return;
  }
  if (!silent) {
    setSyncStatus('syncing', 'લાવાય છે…');
    appendSyncLog('Pull ← JSONBin', 'info');
  }
  try {
    stopIfParty();
    const resp = await fetch('https://api.jsonbin.io/v3/b/' + cloudCfg.binId + '/latest', {
      headers: {
        'X-Master-Key': cloudCfg.apiKey
      }
    });
    stopIfParty();
    if (!resp.ok) {
      const _t = await resp.text().catch(() => '');
      const _m = 'HTTP ' + resp.status + (_t ? ' — ' + _t.slice(0, 160) : '');
      try { aymLog('cloud', 'cloud request failed', _m); } catch (_) {}
      throw new Error(_m);
    }
    const result = await resp.json();
    stopIfParty();
    const data = result.record;
    if (!data) throw new Error('Invalid');
    if (!applyCloudData(data)) throw new Error('Invalid');
    persistAll();
    cloudCfg.lastSync = new Date().toISOString();
    cloudCfg.lastSyncTs = Date.now();
    saveCloudConfig(cloudCfg);
    updateCloudUI();
    setSyncStatus('synced', 'સિંક થયું');
    appendSyncLog('Pull OK', 'ok');
    if (!silent) showToast('☁️ ક્લાઉડથી લીધું');
    applyLogo();
    populatePartyList();
    refreshAllSelects();
    refreshEntryViews();
    renderSidebarModules();
    if (typeof renderSettingsModules === 'function') renderSettingsModules();
    if (typeof renderSettingsLoan === 'function') renderSettingsLoan();
    if (typeof renderLoanTermsList === 'function') renderLoanTermsList();
    if (typeof renderLoanPlansTable === 'function') renderLoanPlansTable();
    if (typeof renderLoanFormsList === 'function') renderLoanFormsList();
    if (typeof updateLoanFormBadge === 'function') updateLoanFormBadge();
    if (typeof renderGcFormList === 'function') renderGcFormList();
    if (typeof renderGcTermsList === 'function') renderGcTermsList();
  } catch (err) {
    setSyncStatus('error', 'નિષ્ફળ');
    appendSyncLog('Err: ' + err.message, 'err');
    if (!silent) showToast('❌ ' + err.message);
    throw err;
  }
};
LedgerFeatures.cloud.selectCloudProvider = function (provider) {
  if (provider !== 'supabase' && provider !== 'jsonbin' && provider !== 'server' && provider !== 'github') {
    provider = 'supabase';
    cloudCfg.autoSync = false;
    cloudCfg.autoBackup = false;
    cloudCfg.realtime = false;
    saveCloudConfig(cloudCfg);
    showToast('Sync provider ઉપલબ્ધ નથી. Supabase પસંદ કર્યું.');
  }
  cloudCfg.provider = provider;
  saveCloudConfig(cloudCfg);
  document.querySelectorAll('.cloud-provider-tab').forEach(t => t.classList.toggle('active', t.dataset.provider === provider));
  const lbl = document.getElementById('cloudProviderLabel');
  if (lbl) lbl.textContent = provider === 'supabase' ? 'Supabase' : provider === 'server' ? 'My Server' : provider === 'github' ? 'GitHub' : 'JSONBin';
  try { setupRealtimeSync(); } catch (_) {}
};
LedgerFeatures.cloud.toggleRealtimeSync = function (el) {
  if (!isAdmin()) {
    el.checked = false;
    return showToast('🔒');
  }
  cloudCfg.realtime = !!el.checked;
  saveCloudConfig(cloudCfg);
  setupRealtimeSync();
  try { if (typeof window.aymCloudPushPaint === 'function') window.aymCloudPushPaint(); } catch (_) {}
  showToast(el.checked ? '🔄 ON' : '⏸️ OFF');
};
/* The signal is a wake-up call, never a writer: this device still pulls through the
   same merge-pull path, and the 3.5s peek plus the 60s idle check stay in place, so a
   blocked, refused or dropped channel costs nothing but the speed-up. */
LedgerFeatures.cloud.setupRealtimeSync = function () {
  if (realtimeTimer) {
    clearInterval(realtimeTimer);
    realtimeTimer = null;
  }
  if (cloudCfg.provider !== 'supabase' && cloudCfg.realtime) cloudCfg.realtime = false;
  var pushLive = cloudCfg.provider === 'supabase' && cloudCfg.realtime === true && isAdmin();
  try {
    if (typeof window.aymSetCloudPush === 'function') window.aymSetCloudPush(pushLive);
  } catch (_) {}
  return pushLive;
};
LedgerFeatures.cloud.saveCloudSettings = function () {
  if (!isAdmin()) {
    showToast('🔒');
    return;
  }
  const hadRemovedProvider = !['supabase', 'jsonbin', 'server', 'github'].includes(cloudCfg.provider);
  const provider = ['supabase', 'jsonbin', 'server', 'github'].includes(cloudCfg.provider) ? cloudCfg.provider : 'supabase';
  cloudCfg.provider = provider;
  cloudCfg.apiKey = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('cloudApiKey'))==null?void 0:_document$getElementB.value;})() || '').trim();
  cloudCfg.binId = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('cloudBinId'))==null?void 0:_document$getElementB.value;})() || '').trim();
  cloudCfg.supabaseUrl = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('supabaseUrl'))==null?void 0:_document$getElementB.value;})() || cloudCfg.supabaseUrl || '').trim().replace(/\/+$/, '');
  cloudCfg.supabaseAnonKey = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('supabaseAnonKey'))==null?void 0:_document$getElementB.value;})() || cloudCfg.supabaseAnonKey || '').trim();
  cloudCfg.supabaseAdminEmail = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('supabaseAdminEmail'))==null?void 0:_document$getElementB.value;})() || cloudCfg.supabaseAdminEmail || '').trim().toLowerCase();
  cloudCfg.supabaseOrganizationId = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('supabaseOrganizationId'))==null?void 0:_document$getElementB.value;})() || cloudCfg.supabaseOrganizationId || '').trim();
  cloudCfg.supabaseSyncKey = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('supabaseSyncKey'))==null?void 0:_document$getElementB.value;})() || cloudCfg.supabaseSyncKey || 'main').trim() || 'main';
  cloudCfg.supabaseTable = 'aym_cloud_ledger_snapshots';
  cloudCfg.githubBackupEnabled = !!(()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('githubBackupEnabled'))==null?void 0:_document$getElementB.checked;})();
  cloudCfg.serverUrl = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('serverUrl'))==null?void 0:_document$getElementB.value;})() || cloudCfg.serverUrl || '').trim().replace(/\/+$/, '');
  cloudCfg.serverSyncKey = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('serverSyncKey'))==null?void 0:_document$getElementB.value;})() || cloudCfg.serverSyncKey || 'default').trim() || 'default';
  cloudCfg.serverToken = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('serverToken'))==null?void 0:_document$getElementB.value;})() || cloudCfg.serverToken || '').trim();
  cloudCfg.ghToken = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('ghToken'))==null?void 0:_document$getElementB.value;})() || cloudCfg.ghToken || '').trim();
  cloudCfg.ghOwner = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('ghOwner'))==null?void 0:_document$getElementB.value;})() || cloudCfg.ghOwner || '').trim();
  cloudCfg.ghRepo = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('ghRepo'))==null?void 0:_document$getElementB.value;})() || cloudCfg.ghRepo || '').trim();
  cloudCfg.ghBranch = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('ghBranch'))==null?void 0:_document$getElementB.value;})() || cloudCfg.ghBranch || 'main').trim() || 'main';
  cloudCfg.ghPath = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('ghPath'))==null?void 0:_document$getElementB.value;})() || cloudCfg.ghPath || 'ledger-data.json').trim() || 'ledger-data.json';
  if (provider === 'supabase' && cloudCfg.githubBackupEnabled && !(cloudCfg.ghToken && cloudCfg.ghOwner && cloudCfg.ghRepo)) {
    cloudCfg.githubBackupEnabled = false;
    const ghBackupToggle = document.getElementById('githubBackupEnabled');
    if (ghBackupToggle) ghBackupToggle.checked = false;
    showToast('⚠️ GitHub backup માટે પહેલાં GitHub tab ગોઠવો અને તપાસો.');
  }
  /* The name in the box is an explicit choice: remember it for this organization
     (so a row created under another name can still be found) and forget any name
     this page resolved earlier, so the next read uses exactly what was saved. */
  try { if (cloudCfg.supabaseOrganizationId) nsSyncKeyMarkChosen(cloudCfg.supabaseOrganizationId, cloudCfg.supabaseSyncKey); } catch(e) {}
  nsSyncKeyResolved = '';
  /* User-intent latch: a Save with Auto Sync unchecked must win over the sync
     engine's automatic re-enable for freshly provisioned devices
     (nsEnableAutoSyncOnLogin / nsEnsureLiveLinkSync). Cleared by saving with
     the box checked, by clearing the cloud settings, or by adopting a join
     link. */
  const autoSyncChecked = !hadRemovedProvider && !!(()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('cloudAutoSync'))==null?void 0:_document$getElementB.checked;})();
  cloudCfg.autoSync = hadRemovedProvider ? false : autoSyncChecked;
  cloudCfg.autoSyncUserOff = !autoSyncChecked;
  cloudCfg.autoBackup = hadRemovedProvider ? false : ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('autoBackupEnabled'))==null?void 0:_document$getElementB.checked;})() || false);
  cloudCfg.realtime = provider === 'supabase' && !hadRemovedProvider ? ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('cloudRealtime'))==null?void 0:_document$getElementB.checked;})() || false) : false;
  const ready = provider === 'supabase' ? !!(cloudCfg.supabaseUrl && cloudCfg.supabaseAnonKey && cloudCfg.supabaseOrganizationId && supabaseLoadSession()) : provider === 'github' ? !!(cloudCfg.ghToken && cloudCfg.ghOwner && cloudCfg.ghRepo) : provider === 'server' ? !!String(cloudCfg.serverUrl || '').trim() : !!(cloudCfg.apiKey && cloudCfg.binId);
  saveCloudConfig(cloudCfg);
  updateCloudUI();
  try { setupRealtimeSync(); } catch (_) {}
  setSyncStatus('idle', ready ? 'તૈયાર' : 'ઓફલાઇન');
  appendSyncLog('Settings saved (' + provider + ')', 'info');
  showToast(ready ? '☁️ Saved' : '⚠️ Incomplete');
};
LedgerFeatures.cloud.clearCloudSettings = function () {
  if (!isAdmin()) return;
  if (!confirm('ક્લાઉડ સિંકની ગોઠવણી ખાલી કરવી?\n\nસિંક બંધ થશે (ડેટા જતો નથી).')) return;
  cloudCfg = loadCloudConfig();
  cloudCfg.apiKey = '';
  cloudCfg.binId = '';
  cloudCfg.supabaseUrl = '';
  cloudCfg.supabaseAnonKey = '';
  cloudCfg.supabaseOrganizationId = '';
  cloudCfg.supabaseAdminEmail = '';
  cloudCfg.supabaseTable = 'aym_cloud_ledger_snapshots';
  cloudCfg.supabaseSyncKey = 'main';
  cloudCfg.githubBackupEnabled = false;
  cloudCfg.ghToken = '';
  cloudCfg.ghOwner = '';
  cloudCfg.ghRepo = '';
  cloudCfg.ghBranch = 'main';
  cloudCfg.ghPath = 'ledger-data.json';
  cloudCfg.serverUrl = '';
  cloudCfg.serverSyncKey = 'default';
  cloudCfg.serverToken = '';
  supabaseClearSession();
  cloudCfg.autoSync = false;
  cloudCfg.autoSyncUserOff = false; /* full reset — the latch belongs to the old config */
  cloudCfg.autoBackup = false;
  cloudCfg.realtime = false;
  cloudCfg.lastSync = null;
  cloudCfg.lastSyncTs = 0;
  saveCloudConfig(cloudCfg);
  try { localStorage.removeItem('fm_live_link_v1'); } catch (e) {}
  try { setupRealtimeSync(); } catch (e) {}
  updateCloudUI();
  setSyncStatus('idle', 'ઓફલાઇન');
  appendSyncLog('Config cleared', 'info');
  showToast('☁️ ખાલી કર્યું');
};
LedgerFeatures.cloud.setSyncStatus = function (status, label) {
  const badge = document.getElementById('syncStatusBadge'),
    text = document.getElementById('syncStatusText'),
    ico = document.getElementById('syncStatusIcon');
  const labels = {
    synced: 'સિંક થયું',
    syncing: 'સિંક થાય છે…',
    error: 'ભૂલ',
    idle: 'ઓફલાઇન'
  };
  const icons = {
    synced: 'fa-cloud-arrow-up',
    syncing: 'fa-arrows-rotate',
    error: 'fa-triangle-exclamation',
    idle: 'fa-plug-circle-xmark'
  };
  if (ico) ico.className = 'fas ' + (icons[status] || 'fa-plug-circle-xmark') + ' sync-ico';
  const finalLabel = label || labels[status] || status;
  if (badge && text) {
    badge.className = 'sync-status ' + status;
    /* A Party's header keeps the dot alone (see 3c below): the cloud behind
       this screen belongs to the Admin, and the icon plus the "Live Sync" word
       only crowded the Party's own name off a phone. */
    try { badge.classList.toggle('is-dot-only', !!window.aymPartyReadOnlyCloud); } catch (eDot) {}
    text.textContent = finalLabel;
    badge.setAttribute('title', 'સિંક સ્થિતિ: ' + finalLabel);
    badge.setAttribute('aria-label', 'સિંક સ્થિતિ: ' + finalLabel);
  }
  const statusBadge = document.getElementById('cloudSyncStatusBadge');
  if (statusBadge) {
    statusBadge.className = 'status-badge ' + status;
    statusBadge.textContent = finalLabel.charAt(0).toUpperCase() + finalLabel.slice(1);
  }
  try { if (typeof window.aymRefreshSyncStatusPopover === 'function') window.aymRefreshSyncStatusPopover(); } catch (e) {}
};
LedgerFeatures.cloud.updateCloudUI = function () {
  const cfg = loadCloudConfig();
  cloudCfg = cfg;
  const provider = ['supabase', 'jsonbin', 'server', 'github'].includes(cfg.provider) ? cfg.provider : 'supabase';
  if (cfg.provider !== provider) { cfg.provider = provider; cfg.autoSync = false; cfg.autoBackup = false; cfg.realtime = false; saveCloudConfig(cfg); }
  document.querySelectorAll('.cloud-provider-tab').forEach(t => t.classList.toggle('active', t.dataset.provider === provider));
  const lbl = document.getElementById('cloudProviderLabel');
  if (lbl) lbl.textContent = provider === 'supabase' ? 'Supabase' : provider === 'server' ? 'My Server' : provider === 'github' ? 'GitHub' : 'JSONBin';
  const set = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.value = v || '';
  };
  const setPw = (id, v) => {
    const el = document.getElementById(id);
    if (el) {
      el.type = 'password';
      el.value = v || '';
    }
  };
  setPw('cloudApiKey', cfg.apiKey);
  set('cloudBinId', cfg.binId);
  set('supabaseUrl', cfg.supabaseUrl);
  setPw('supabaseAnonKey', cfg.supabaseAnonKey);
  set('supabaseAdminEmail', cfg.supabaseAdminEmail);
  /* v1.2.138: પાસવર્ડ બોક્સ કદી ભરાય નહીં — ટાઇપ કરેલો પાસવર્ડ બીજા કોઈ ક્ષેત્રે ન જાય. */
  set('supabaseAdminPassword', '');
  set('supabaseAdminPasswordConfirm', '');
  set('supabaseOrganizationId', cfg.supabaseOrganizationId);
  set('supabaseSyncKey', cfg.supabaseSyncKey || 'main');
  const ghBackupToggle = document.getElementById('githubBackupEnabled');
  if (ghBackupToggle) ghBackupToggle.checked = !!cfg.githubBackupEnabled;
  const autoSyncInput = document.getElementById('cloudAutoSync');
  if (autoSyncInput) autoSyncInput.checked = cfg.autoSync || false;
  const autoBackupInput = document.getElementById('autoBackupEnabled');
  if (autoBackupInput) autoBackupInput.checked = cfg.autoBackup || false;
  const realtimeInput = document.getElementById('cloudRealtime');
  if (realtimeInput) {
    realtimeInput.checked = provider === 'supabase' && cfg.realtime === true && isAdmin();
    realtimeInput.disabled = provider !== 'supabase';
  }
  /* the phone switches report what the browser and the database really say, so they are painted
     through the module rather than from cloudCfg: a device whose permission was revoked must not
     keep showing "ચાલુ" just because localStorage still remembers it. */
  try { if (typeof window.aymPushPaint === 'function') window.aymPushPaint(); } catch (_) {}
  try {
    const realtimeState = document.getElementById('cloudRealtimeState');
    if (realtimeState) realtimeState.textContent = 'Supabase Realtime \u00b7 ' + (provider !== 'supabase' ? 'off'
      : (typeof window.aymCloudPushStatus === 'function' ? window.aymCloudPushStatus() : 'off'));
  } catch (_) {}
  const lastSyncEl = document.getElementById('cloudLastSync');
  if (lastSyncEl) lastSyncEl.textContent = cfg.lastSync ? new Date(cfg.lastSync).toLocaleString() : 'Never';
  const recCountEl = document.getElementById('cloudRecordCount');
  if (recCountEl) recCountEl.textContent = entries.length;
  const statusBadge = document.getElementById('cloudSyncStatusBadge');
  const isReady = provider === 'supabase' ? !!(cfg.supabaseUrl && cfg.supabaseAnonKey && cfg.supabaseOrganizationId && supabaseLoadSession()) : provider === 'github' ? !!(cfg.ghToken && cfg.ghOwner && cfg.ghRepo) : provider === 'server' ? !!String(cfg.serverUrl || '').trim() : !!(cfg.apiKey && cfg.binId);
  const lastSyncAt = Number(cfg.lastSyncTs) || Date.parse(cfg.lastSync || '') || 0;
  const recentlySynced = !!(cfg.autoSync && lastSyncAt && Date.now() >= lastSyncAt && Date.now() - lastSyncAt < 10 * 60 * 1000);
  if (statusBadge) {
    statusBadge.className = 'status-badge ' + (recentlySynced ? 'synced' : 'idle');
    statusBadge.textContent = recentlySynced ? 'Synced' : isReady ? 'Ready' : 'Idle';
  }
  if (recentlySynced) setSyncStatus('synced', 'સિંક થયું');else setSyncStatus('idle', isReady ? 'Ready' : 'Offline');
  if (cloudAutoSyncTimer) {
    clearInterval(cloudAutoSyncTimer);
    cloudAutoSyncTimer = null;
  }
  if (cfg.autoSync && isReady) {
    cloudAutoSyncTimer = setInterval(() => {
      if (isAdmin() && !document.hidden) {
        if (typeof window.aymSyncNow === 'function') window.aymSyncNow();
        else syncPushToCloud().catch(() => {});
      }
    }, 60 * 1000);
  }
  setupAutoBackup();
  setupRealtimeSync();
  loadAutoSMSCheckbox();
  renderSyncLog();
};
LedgerFeatures.cloud.setupAutoBackup = function () {
  if (autoBackupTimer) {
    clearInterval(autoBackupTimer);
    autoBackupTimer = null;
  }
  if (!cloudCfg.autoBackup) return;
  const provider = cloudCfg.provider || 'jsonbin';
  const isReady = provider === 'supabase'
    ? !!(cloudCfg.supabaseUrl && cloudCfg.supabaseAnonKey && cloudCfg.supabaseOrganizationId && supabaseLoadSession())
    : provider === 'github'
      ? !!(cloudCfg.ghToken && cloudCfg.ghOwner && cloudCfg.ghRepo)
      : provider === 'server'
        ? !!String(cloudCfg.serverUrl || '').trim()
        : !!(cloudCfg.apiKey && cloudCfg.binId);
  if (!isReady) return;
  autoBackupTimer = setInterval(() => {
    const now = new Date();
    if (now.getHours() === 0 && now.getMinutes() < 5) {
      const lastBackup = cloudCfg.lastBackupTs || 0;
      if (Date.now() - lastBackup > 20 * 60 * 60 * 1000) {
        if (isAdmin()) syncPushToCloud().then(() => {
          cloudCfg.lastBackupTs = Date.now();
          saveCloudConfig(cloudCfg);
        }).catch(() => {});
      }
    }
  }, 5 * 60 * 1000);
};
function aymSummarizeBackupPayload(payload) {
  if (payload && window.AYMLoanStore && typeof window.AYMLoanStore.sanitizeLoanData === 'function') payload = aymSanitizeLoanPayload(Object.assign({}, payload));
  var listEntries = Array.isArray(payload && payload.entries) ? payload.entries.filter(function (e) { return e && !(typeof aymIsVoidedLoanEntry === 'function' && aymIsVoidedLoanEntry(e, Array.isArray(payload.loanForms) ? payload.loanForms : [], Array.isArray(payload.moduleRecords) ? payload.moduleRecords : [])); }) : [];
  var listParties = Array.isArray(payload && payload.parties) ? payload.parties : [];
  var listCats = Array.isArray(payload && payload.categories) ? payload.categories : [];
  var partyMap = {};
  listParties.forEach(function (p) { if (p && p.id != null) partyMap[String(p.id)] = p.name || String(p.id); });
  var catMap = {};
  listCats.forEach(function (c) { if (c && c.id != null) catMap[String(c.id)] = c.name || String(c.id); });
  var totalCredit = 0, totalDebit = 0;
  listEntries.forEach(function (e) {
    if (!e || aymIsVoidedLoanEntry(e, Array.isArray(payload.loanForms) ? payload.loanForms : [], Array.isArray(payload.moduleRecords) ? payload.moduleRecords : [])) return;
    var amt = Number(e.amount || 0);
    if (!isFinite(amt)) amt = 0;
    var t = String(e.type || '').toLowerCase();
    if (t === 'income' || t === 'credit' || t === 'jama' || t === 'જમા') totalCredit += amt;
    else totalDebit += amt;
  });
  var sorted = listEntries.slice().sort(function (a, b) {
    var ta = Date.parse((a && (a.updatedAt || a.createdAt || a.timestamp || a.date)) || '') || 0;
    var tb = Date.parse((b && (b.updatedAt || b.createdAt || b.timestamp || b.date)) || '') || 0;
    if (tb !== ta) return tb - ta;
    return String((b && b.date) || '').localeCompare(String((a && a.date) || ''));
  });
  var latestEntries = sorted.slice(0, 10).map(function (e) {
    var t = String(e && e.type || '').toLowerCase();
    var isCr = (t === 'income' || t === 'credit' || t === 'jama' || t === 'જમા');
    return {
      id: e && e.id || '',
      date: e && e.date || '',
      partyName: partyMap[String(e && e.partyId || '')] || (e && e.partyName) || '—',
      categoryName: catMap[String(e && e.categoryId || '')] || (e && e.categoryName) || '—',
      typeLabel: isCr ? 'જમા' : 'ઉધાર',
      isCredit: isCr,
      amount: Number(e && e.amount || 0),
      receiptNo: e && e.receiptNo || ''
    };
  });
  return {
    backupRole: payload && payload.backupRole || 'admin',
    partyOwnerName: payload && payload.partyOwnerName || '',
    exportedAt: payload && (payload.exportedAt || (payload._meta && payload._meta.exportedAt)) || '',
    lastCloudSyncAt: payload && payload.lastCloudSyncAt || '',
    entryCount: listEntries.length,
    partyCount: listParties.length,
    categoryCount: listCats.length,
    loanFormCount: Array.isArray(payload && payload.loanForms) ? payload.loanForms.length : 0,
    onlineFormCount: Array.isArray(payload && payload.onlineForms) ? payload.onlineForms.length : 0,
    onlineRequestCount: Array.isArray(payload && payload.onlineRequests) ? payload.onlineRequests.length : 0,
    totalCredit: totalCredit,
    totalDebit: totalDebit,
    netBalance: totalCredit - totalDebit,
    latestEntries: latestEntries
  };
}

window.aymSyncBeforeBackup = async function () {
  try {
    if (typeof isAdmin === 'function' && isAdmin()) {
      if (typeof window.aymPushMessageNow === 'function' && window.aymMessageSyncReady && window.aymMessageSyncReady()) {
        return (await window.aymPushMessageNow()) === true;
      } else if (typeof window.aymPullNow === 'function') {
        await window.aymPullNow();
      }
      return false; // Pull may be skipped or fail; do not claim it was verified.
    }
    if (window.aymPartyReadOnlyCloud && window.AYMPartyCloud && typeof window.AYMPartyCloud.syncLive === 'function') {
      await window.AYMPartyCloud.syncLive(true, true);
      return true;
    }
    if (typeof window.aymPullNow === 'function') {
      await window.aymPullNow();
    }
  } catch (_) {}
  return false;
};

window.aymBuildLatestBackupObject = async function (opts) {
  var backupSession = currentSession;
  if (!backupSession) return null;
  var backupRole = backupSession.role, backupUser = backupSession.userId, backupParty = backupSession.partyId;
  var options = opts || {}, syncVerified = null;
  if (options.syncFirst !== false) {
    syncVerified = (await window.aymSyncBeforeBackup()) === true;
  }
  if (currentSession !== backupSession || !currentSession || currentSession.role !== backupRole || currentSession.userId !== backupUser || currentSession.partyId !== backupParty) return null;
  var nowIso = new Date().toISOString();
  var adminMode = typeof isAdmin === 'function' && isAdmin();
  if (adminMode) {
    aymPurgeLocalLoanData();
    var adminPayload = {
      version: 21,
      backupRole: 'admin',
      syncVerified: syncVerified,
      lastCloudSyncAt: (cloudCfg && cloudCfg.lastSync) || '',
      entries: entries,
      parties: parties,
      categories: categories,
      logoSettings: logoSettings,
      reportColSettings: reportColSettings,
      users: users,
      messages: messages,
      moduleRecords: moduleRecords,
      customModules: customModules,
      entryViewDefault: (function () { try { return localStorage.getItem('fm_entry_view_default_v1') || 'expand'; } catch (e) { return 'expand'; } })(),
      memberFeeConfig: (function () { try { return window.AYM_MEMBER_FEE && typeof window.AYM_MEMBER_FEE.loadConfig === 'function' ? window.AYM_MEMBER_FEE.loadConfig() : null; } catch (e) { return null; } })(),
      accounts: window.aymAccounts || [],
      sectionKinds: window.aymSectionKinds || [],
      loanForms: loanForms,
      loanPlans: LOAN_PLANS,
      loanTerms: LOAN_TERMS,
      guarantorChangeForms: guarantorChangeForms,
      loanTombstones: loanTombstones,
      guarantorTerms: GC_TERMS,
      exportedAt: nowIso
    };
    adminPayload._backupSummary = aymSummarizeBackupPayload(adminPayload);
    return adminPayload;
  }

  // Party-scoped latest backup: strictly contains ONLY this Party's own data!
  var myPid = '';
  try { myPid = (typeof getCurrentPartyId === 'function' && getCurrentPartyId()) || (currentSession && currentSession.partyId) || ''; } catch (_) {}
  if (!myPid) return null;
  aymPurgeLocalLoanData();
  var ownParties = (parties || []).filter(function (p) { return p && String(p.id) === String(myPid); });
  var ownEntries = (entries || []).filter(function (e) { return e && String(e.partyId) === String(myPid); });
  var ownLoans = (loanForms || []).filter(function (f) { return f && String(f.partyId) === String(myPid); });
  var ownModRecords = (moduleRecords || []).filter(function (m) { return m && String(m.partyId) === String(myPid); });
  var onlineForms = [];
  var onlineRequests = [];
  if (options.syncFirst !== false && window.aymPartyReadOnlyCloud && window.AYMPO) {
    try { if (window.AYMPO.listMyPartyForms) onlineForms = await window.AYMPO.listMyPartyForms(); } catch (_) {}
    try { if (window.AYMPO.listMyPartyRequests) onlineRequests = await window.AYMPO.listMyPartyRequests(); } catch (_) {}
  }
  if (currentSession !== backupSession || !currentSession || String(getCurrentPartyId() || '') !== String(myPid)) return null;
  onlineForms = (Array.isArray(onlineForms) ? onlineForms : []).filter(function (f) { return f && (typeof window.aymprVisibleApplication === 'function' ? window.aymprVisibleApplication(f) : !(window.AYMLoanStore && window.AYMLoanStore.deletionFlag(f))); });
  var ownerName = (ownParties[0] && ownParties[0].name) || (currentSession && currentSession.name) || 'Party';
  var partyPayload = {
    version: 21,
    backupRole: 'party',
    partyOwnerName: ownerName,
    lastCloudSyncAt: window.aymPartyLastLiveSyncAt || (cloudCfg && cloudCfg.lastSync) || nowIso,
    parties: ownParties,
    entries: ownEntries,
    categories: categories,
    moduleRecords: ownModRecords,
    customModules: customModules,
    loanForms: ownLoans,
    onlineForms: onlineForms,
    onlineRequests: onlineRequests,
    exportedAt: nowIso
  };
  partyPayload._backupSummary = aymSummarizeBackupPayload(partyPayload);
  return partyPayload;
};

/* પાર્ટી ડિવાઇસ હિસાબની નકલ (બેકઅપ) બનાવી શકે નહીં, અને ફાઇલમાંથી ડેટા પાછો
   (રીસ્ટોર) લાવી શકે નહીં — એ ફક્ત એડમિનનું કામ છે. ટાઇલ/મેનુ/બટન કઈ રીતે પણ
 દબાવાય તો પણ ટળી ન જાય, એટલે gate અહીં કામની જગ્યાએ છે, UI માં નહીં. */
window.aymPartyBackupBlocked = function () {
  try {
    if (window.aymPartyReadOnlyCloud) return true;
    var role = '';
    try { role = String((typeof currentSession !== 'undefined' && currentSession && currentSession.role) || ''); } catch (eRole) {}
    return !!role && role !== 'admin';
  } catch (e) { return true; }
};
window.aymPartyBackupLockMessage = function () {
  return '🔒 બેકઅપ અને બેકઅપમાંથી રીસ્ટોર ફક્ત એડમિન કરી શકે છે — પાર્ટી ડિવાઇસમાં એ બંધ છે.';
};
LedgerFeatures.cloud.cloudBackup = async function () {
  if (!currentSession) return showToast('🔒 પહેલા લૉગિન કરો');
  if (window.aymPartyBackupBlocked()) return showToast(window.aymPartyBackupLockMessage());
  const backupSession = currentSession;
  showToast('🔄 ક્લાઉડ પરથી લેટેસ્ટ વિગતો ચકાસી બેકઅપ તૈયાર થાય છે…');
  const data = await window.aymBuildLatestBackupObject({ syncFirst: true });
  if (!data || currentSession !== backupSession || !isAdmin() || window.aymPartyBackupBlocked()) return;
  const summary = data._backupSummary || aymSummarizeBackupPayload(data);
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json'
  });
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  const hhmm = new Date().toTimeString().slice(0, 5).replace(':', '');
  const safePartySlug = String(summary.partyOwnerName || 'party').replace(/[^a-zA-Z0-9\u0A80-\u0AFF_-]+/g, '_').slice(0, 28);
  a.href = url;
  a.download = (data.backupRole === 'party' ? ('party_backup_' + safePartySlug + '_') : 'backup_') + todayStr() + '_' + hhmm + '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  try {
    localStorage.setItem('fm_last_backup_meta_v1', JSON.stringify({
      savedAt: Date.now(),
      role: data.backupRole,
      entryCount: summary.entryCount,
      partyCount: summary.partyCount,
      netBalance: summary.netBalance,
      latestEntry: summary.latestEntries && summary.latestEntries[0] || null
    }));
  } catch (_) {}
  try { if (typeof aymMarkBackupDone === 'function') aymMarkBackupDone(); } catch (e) {}
  try { if (window.aymUpdateSimpleBackupStatus) window.aymUpdateSimpleBackupStatus(); } catch (e) {}
  if (data.syncVerified === true) showToast('💾 લેટેસ્ટ બેકઅપ ડાઉનલોડ થયો (કુલ ' + summary.entryCount + ' એન્ટ્રી)');
  else showToast('⚠️ બેકઅપ ડાઉનલોડ થયો, પણ ક્લાઉડ સિંક ચકાસી શકાયો નથી.');
  return data;
};

window.aymUpdateSimpleBackupStatus = function () {
  try {
    var el = document.getElementById('aymBackupLastSaved');
    var stamp = Number(localStorage.getItem('fm_last_backup_v1') || 0);
    var lastMeta = null;
    try { lastMeta = JSON.parse(localStorage.getItem('fm_last_backup_meta_v1') || 'null'); } catch (_) {}
    var copy = window.aymLoginCopy || function (key) { return key; };
    if (el) {
      el.textContent = stamp
        ? (copy('backupLastSaved') + ': ' + new Date(stamp).toLocaleString('gu-IN') + (lastMeta ? (' · ' + lastMeta.entryCount + ' એન્ટ્રી') : ''))
        : copy('backupLastNone');
    }
    var box = document.getElementById('aymBackupLiveSummaryBox');
    if (box) {
      var liveSnap = aymSummarizeBackupPayload({
        backupRole: (typeof isAdmin === 'function' && isAdmin()) ? 'admin' : 'party',
        entries: entries || [],
        parties: parties || [],
        categories: categories || [],
        loanForms: loanForms || [],
        moduleRecords: moduleRecords || [],
        lastCloudSyncAt: window.aymPartyLastLiveSyncAt || (cloudCfg && cloudCfg.lastSync) || ''
      });
      var top = liveSnap.latestEntries[0];
      var fmt = function (n) { return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }); };
      box.innerHTML =
        '<b>📊 હાલની લેટેસ્ટ વિગત:</b> કુલ <b>' + liveSnap.entryCount + '</b> એન્ટ્રી · <b>' + liveSnap.partyCount + '</b> પાર્ટી · ' +
        'જમા: <b class="aym-backup-live-credit">' + fmt(liveSnap.totalCredit) + '</b> · ઉધાર: <b class="aym-backup-live-debit">' + fmt(liveSnap.totalDebit) + '</b> · સિલક: <b>' + fmt(liveSnap.netBalance) + '</b>' +
        (top ? ('<br><span>🕒 છેલ્લી એન્ટ્રી: <b>' + String(top.date || '—') + '</b> · ' + String(top.partyName || '').replace(/[<>&]/g, '') + ' · ' + top.typeLabel + ' <b>' + fmt(top.amount) + '</b></span>') : '') +
        (liveSnap.lastCloudSyncAt ? ('<br><span>☁️ છેલ્લો ક્લાઉડ સિંક: ' + new Date(liveSnap.lastCloudSyncAt).toLocaleString('gu-IN') + '</span>') : '');
    }
  } catch (_) {}
};

window.aymOpenBackupDetailsModal = async function (inspectedPayload, inspectedFileName) {
  if (!currentSession) return showToast('🔒 પહેલા લૉગિન કરો');
  /* પાર્ટી પાસે બેકઅપની વિગત/ડાઉનલોડ પણ નહીં — એ વાંચવું એ નકલ બનાવવાનું જ કામ છે. */
  if (window.aymPartyBackupBlocked() || !isAdmin()) return showToast(window.aymPartyBackupLockMessage());
  var modalSession = currentSession, modalUser = currentSession.userId;
  var modalAuthorized = function () { return currentSession === modalSession && isAdmin() && currentSession.userId === modalUser; };
  var modalId = 'aymLatestBackupModal';
  var old = document.getElementById(modalId);
  if (old) old.remove();
  var escH = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var fmt = function (n) { return '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };

  var wrap = document.createElement('div');
  wrap.id = modalId;
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.className = 'aym-backup-details-overlay';
  wrap.innerHTML =
    '<section class="aym-backup-details-dialog">' +
    '<div class="aym-backup-details-header">' +
      '<h2 class="aym-backup-details-title"><i class="fas fa-box-archive"></i> ' + (inspectedPayload ? ('બેકઅપ ફાઇલની વિગતો: ' + escH(inspectedFileName || 'backup.json')) : 'લેટેસ્ટ બેકઅપ અને લાઇવ વિગતો') + '</h2>' +
      '<button type="button" class="aym-backup-details-close" data-bkp-close>✕ બંધ કરો</button>' +
    '</div>' +
    '<div id="aymBkpModalBody" class="aym-backup-details-body">🔄 ક્લાઉડ પરથી લેટેસ્ટ ડેટા અને વિગતો તૈયાર થઈ રહી છે…</div>' +
    '<div class="aym-backup-details-actions">' +
      '<button type="button" class="aym-backup-details-button" data-bkp-inspect>📂 બેકઅપ ફાઇલ તપાસો</button>' +
      (inspectedPayload
        ? '<button type="button" class="aym-backup-details-button aym-backup-details-button--primary" data-bkp-live>⚡ હાલનો લેટેસ્ટ ડેટા જુઓ</button>'
        : '<button type="button" class="aym-backup-details-button aym-backup-details-button--refresh" data-bkp-refresh>🔄 અત્યારે તાજું કરો</button>' +
          '<button type="button" class="aym-backup-details-button aym-backup-details-button--primary aym-backup-details-button--download" data-bkp-download>⬇️ લેટેસ્ટ બેકઅપ ડાઉનલોડ કરો</button>') +
    '</div>' +
    '</section>';
  wrap.addEventListener('click', function (e) {
    if (e.target === wrap || e.target.closest('[data-bkp-close]')) wrap.remove();
  });
  document.body.appendChild(wrap);

  var bodyEl = wrap.querySelector('#aymBkpModalBody');
  function renderSummary(payload) {
    if (!modalAuthorized() || !payload) { wrap.remove(); return; }
    var s = (payload && payload._backupSummary) || aymSummarizeBackupPayload(payload || {});
    var lastSavedStamp = Number(localStorage.getItem('fm_last_backup_v1') || 0);
    var roleBadge = s.backupRole === 'party'
      ? ('👤 પાર્ટી બેકઅપ: ' + escH(s.partyOwnerName || (currentSession && currentSession.name) || 'મારું ખાતું'))
      : '🏛️ એડમિન સંપૂર્ણ મંડળ બેકઅપ';
    var rowsHtml = s.latestEntries.length
      ? s.latestEntries.map(function (r) {
          return '<tr class="aym-backup-entry-row">' +
            '<td class="aym-backup-entry-date">' + escH(r.date || '—') + '</td>' +
            '<td class="aym-backup-entry-party">' + escH(r.partyName) + '<div class="aym-backup-entry-category">' + escH(r.categoryName) + (r.receiptNo ? (' · રસીદ #' + escH(r.receiptNo)) : '') + '</div></td>' +
            '<td class="aym-backup-entry-type ' + (r.isCredit ? 'aym-backup-entry-type--credit' : 'aym-backup-entry-type--debit') + '">' + escH(r.typeLabel) + '</td>' +
            '<td class="aym-backup-entry-amount">' + escH(fmt(r.amount)) + '</td>' +
          '</tr>';
        }).join('')
      : '<tr><td colspan="4" class="aym-backup-empty">હજુ કોઈ એન્ટ્રી નથી.</td></tr>';

    bodyEl.innerHTML =
      (payload.syncVerified !== true ? '<div class="aym-backup-summary-unverified">⚠️ ક્લાઉડ સિંક ચકાસી શકાયો નથી.</div>' : '') +
      '<div class="aym-backup-summary-badges">' +
        '<span class="aym-backup-summary-badge aym-backup-summary-badge--role">' + roleBadge + '</span>' +
        (s.lastCloudSyncAt ? '<span class="aym-backup-summary-badge aym-backup-summary-badge--sync">☁️ લેટેસ્ટ સિંક: ' + escH(new Date(s.lastCloudSyncAt).toLocaleString('gu-IN')) + '</span>' : '') +
        (s.exportedAt && inspectedPayload ? '<span class="aym-backup-summary-badge aym-backup-summary-badge--file">📅 ફાઇલ સમય: ' + escH(new Date(s.exportedAt).toLocaleString('gu-IN')) + '</span>' : '') +
      '</div>' +
      '<div class="aym-backup-summary-stats">' +
        '<div class="aym-backup-summary-stat"><div class="aym-backup-summary-stat-label">કુલ એન્ટ્રી</div><div class="aym-backup-summary-stat-value">' + s.entryCount + '</div></div>' +
        '<div class="aym-backup-summary-stat"><div class="aym-backup-summary-stat-label">' + (s.backupRole === 'party' ? 'લોન / ઓનલાઇન ફોર્મ' : 'કુલ પાર્ટી') + '</div><div class="aym-backup-summary-stat-value">' + (s.backupRole === 'party' ? (s.loanFormCount + s.onlineFormCount) : s.partyCount) + '</div></div>' +
        '<div class="aym-backup-summary-stat"><div class="aym-backup-summary-stat-label">કુલ જમા</div><div class="aym-backup-summary-stat-value aym-backup-summary-stat-value--money aym-backup-summary-stat-value--credit">' + escH(fmt(s.totalCredit)) + '</div></div>' +
        '<div class="aym-backup-summary-stat"><div class="aym-backup-summary-stat-label">કુલ ઉધાર</div><div class="aym-backup-summary-stat-value aym-backup-summary-stat-value--money aym-backup-summary-stat-value--debit">' + escH(fmt(s.totalDebit)) + '</div></div>' +
        '<div class="aym-backup-summary-stat"><div class="aym-backup-summary-stat-label">ચોખ્ખી સિલક</div><div class="aym-backup-summary-stat-value aym-backup-summary-stat-value--money aym-backup-summary-stat-value--balance">' + escH(fmt(s.netBalance)) + '</div></div>' +
      '</div>' +
      (!inspectedPayload && lastSavedStamp ? '<div class="aym-backup-summary-last-saved">💾 આ ડિવાઇસ પર છેલ્લે ડાઉનલોડ કરેલ બેકઅપ: <b>' + escH(new Date(lastSavedStamp).toLocaleString('gu-IN')) + '</b></div>' : '') +
      '<div class="aym-backup-summary-recent">' +
        '<strong class="aym-backup-summary-recent-title">📋 બેકઅપમાં રહેલી તાજેતરની લેટેસ્ટ એન્ટ્રીઓ (છેલ્લી ' + s.latestEntries.length + ')</strong>' +
        '<div class="aym-backup-summary-table-scroll"><table class="aym-backup-summary-table">' +
          '<thead><tr><th scope="col">તારીખ</th><th scope="col">પાર્ટી / વિભાગ</th><th scope="col">પ્રકાર</th><th scope="col">રકમ</th></tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table></div>' +
      '</div>';
  }

  var inspectBtn = wrap.querySelector('[data-bkp-inspect]');
  if (inspectBtn) {
    inspectBtn.onclick = function () {
      if (!modalAuthorized()) { wrap.remove(); return; }
      var fi = document.createElement('input');
      fi.type = 'file';
      fi.accept = '.json,application/json';
      fi.onchange = function (ev) {
        var f = ev.target.files && ev.target.files[0];
        if (!f) return;
        var rd = new FileReader();
        rd.onload = function (re) {
          if (!modalAuthorized()) { wrap.remove(); return; }
          try {
            var parsed = JSON.parse(String(re.target.result || '{}'));
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('bad');
            window.aymOpenBackupDetailsModal(parsed, f.name);
          } catch (_) {
            showToast('❌ આ માન્ય બેકઅપ JSON ફાઇલ નથી.');
          }
        };
        rd.readAsText(f);
      };
      fi.click();
    };
  }
  var liveBtn = wrap.querySelector('[data-bkp-live]');
  if (liveBtn) liveBtn.onclick = function () { window.aymOpenBackupDetailsModal(); };

  var refreshBtn = wrap.querySelector('[data-bkp-refresh]');
  if (refreshBtn) {
    refreshBtn.onclick = async function () {
      if (!modalAuthorized()) { wrap.remove(); return; }
      refreshBtn.disabled = true;
      refreshBtn.textContent = '🔄 તાજું થાય છે…';
      var fresh = await window.aymBuildLatestBackupObject({ syncFirst: true });
      if (!modalAuthorized() || !fresh) { wrap.remove(); return; }
      renderSummary(fresh);
      if (window.aymUpdateSimpleBackupStatus) window.aymUpdateSimpleBackupStatus();
      refreshBtn.disabled = false;
      refreshBtn.textContent = '🔄 અત્યારે તાજું કરો';
      showToast(fresh.syncVerified === true ? '✅ ક્લાઉડ પરથી લેટેસ્ટ વિગતો અપડેટ થઈ' : '⚠️ ક્લાઉડ સિંક ચકાસી શકાયો નથી.');
    };
  }
  var dlBtn = wrap.querySelector('[data-bkp-download]');
  if (dlBtn) {
    dlBtn.onclick = async function () {
      dlBtn.disabled = true;
      var updatedData = await LedgerFeatures.cloud.cloudBackup();
      if (updatedData) renderSummary(updatedData);
      dlBtn.disabled = false;
    };
  }

  if (inspectedPayload) {
    renderSummary(inspectedPayload);
  } else {
    var latestObj = await window.aymBuildLatestBackupObject({ syncFirst: true });
    renderSummary(latestObj);
    if (window.aymUpdateSimpleBackupStatus) window.aymUpdateSimpleBackupStatus();
  }
};
LedgerFeatures.cloud.validateBackup = function (data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  // Never treat a partial or Party-scoped file as a full replacement backup.
  const required = ['entries', 'parties', 'categories', 'users', 'messages', 'moduleRecords', 'customModules', 'loanForms', 'guarantorChangeForms'];
  if (data.backupRole && data.backupRole !== 'admin') return false;
  if (required.some(key => !Object.prototype.hasOwnProperty.call(data, key))) return false;
  const objectArrays = required.concat(['loanPlans', 'accounts', 'sectionKinds']);
  if (objectArrays.some(key => key in data && (!Array.isArray(data[key]) || data[key].some(item => !item || typeof item !== 'object' || Array.isArray(item))))) return false;
  const stringArrays = ['loanTerms', 'guarantorTerms'];
  if (stringArrays.some(key => key in data && (!Array.isArray(data[key]) || data[key].some(item => typeof item !== 'string')))) return false;
  const objectFields = ['logoSettings', 'reportColSettings'];
  if (objectFields.some(key => key in data && (!data[key] || typeof data[key] !== 'object' || Array.isArray(data[key])))) return false;
  return true;
};
LedgerFeatures.cloud.cloudRestore = function () {
  if (!isAdmin()) return showToast(window.aymPartyBackupLockMessage ? window.aymPartyBackupLockMessage() : '🔒');
  const restoreSession = currentSession;
  const restoreUserId = currentSession && currentSession.userId;
  const stillAuthorized = () => currentSession === restoreSession && isAdmin() && currentSession.userId === restoreUserId;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = function (e) {
    if (!stillAuthorized()) return;
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async function (ev) {
      if (!stillAuthorized()) return;
      try {
        const obj = JSON.parse(ev.target.result);
        if (!LedgerFeatures.cloud.validateBackup(obj)) throw new Error('Invalid backup format');
        if (!confirm('આ બેકઅપ ફાઇલમાંથી ડેટા પાછો લાવવો?\n\nહાલનો ડેટા બદલાઈ જશે.')) return;
        if (!navigator.locks || typeof navigator.locks.request !== 'function') return showToast('⚠️ આ બ્રાઉઝરમાં સુરક્ષિત રીસ્ટોર ઉપલબ્ધ નથી.');
        await navigator.locks.request('aym-restore-transaction-v1', { ifAvailable: true }, async function (lock) {
        if (!lock) { showToast('⚠️ બીજા ટૅબમાં રીસ્ટોર ચાલી રહ્યો છે.'); return; }
        if (!stillAuthorized()) return;
        const previous = { entries, parties, categories, logoSettings, reportColSettings, users, messages,
          moduleRecords, customModules, loanForms, guarantorChangeForms, loanTombstones, LOAN_PLANS, LOAN_TERMS, GC_TERMS,
          accounts: window.aymAccounts, kinds: window.aymSectionKinds,
          entryView: typeof window.evmGetDefaultView === 'function' ? window.evmGetDefaultView() : null };
        window.__aymRestoreOwnJournal = true;
        try { aymRestoreJournalBegin(); } catch (_) {
          window.__aymRestoreOwnJournal = false;
          showToast('❌ રીસ્ટોર સંપૂર્ણ સચવાયો નથી — સ્ટોરેજ તપાસો; ડેટા ફરી ચકાસો.'); return;
        }
        window.__aymRestoreInProgress = true;
        try {
        entries = obj.entries || [];
        parties = obj.parties || [];
        categories = obj.categories || [];
        logoSettings = obj.logoSettings || D.logo;
        reportColSettings = obj.reportColSettings || D.reportCols;
        users = obj.users || D.users;
        messages = obj.messages || [];
        moduleRecords = obj.moduleRecords || [];
        customModules = obj.customModules || [];
        // The full backup's categories and modules are authoritative. Account
        // metadata is adopted by ID, never used to replace those structures.
        if (Array.isArray(obj.accounts) && obj.accounts.length && typeof window.aymAccountsAdopt === 'function') window.aymAccountsAdopt(obj.accounts);
        if (Array.isArray(obj.sectionKinds) && typeof window.aymKindsRestore === 'function') window.aymKindsRestore(obj.sectionKinds);
        if (obj.entryViewDefault && typeof window.evmRestoreDefault === 'function') window.evmRestoreDefault(obj.entryViewDefault);
        if (obj.memberFeeConfig && typeof obj.memberFeeConfig === 'object' && window.AYM_MEMBER_FEE && typeof window.AYM_MEMBER_FEE.adoptConfig === 'function') window.AYM_MEMBER_FEE.adoptConfig(obj.memberFeeConfig);
        loanForms = obj.loanForms || [];
        guarantorChangeForms = obj.guarantorChangeForms || [];
        loanTombstones = window.AYMLoanStore ? window.AYMLoanStore.pruneTombstones((previous.loanTombstones || []).concat(Array.isArray(obj.loanTombstones) ? obj.loanTombstones : [])) : previous.loanTombstones || [];
        aymPurgeLocalLoanData();
        if (obj.loanPlans && Array.isArray(obj.loanPlans) && obj.loanPlans.length) LOAN_PLANS = obj.loanPlans;
        if (obj.loanTerms && Array.isArray(obj.loanTerms)) LOAN_TERMS = normalizeLoanTerms(obj.loanTerms);
        if (obj.loanCfg && typeof obj.loanCfg === 'object') { LOAN_CFG = Object.assign({}, DEFAULT_LOAN_CFG, obj.loanCfg); try { localStorage.setItem(AYM_LOAN_CFG_KEY, JSON.stringify(LOAN_CFG)); } catch (e) {} }
        if (obj.guarantorTerms && Array.isArray(obj.guarantorTerms)) GC_TERMS = obj.guarantorTerms;
          if (persistAll() === false) throw new Error('Restore storage write failed');
          // The account/kind adapters swallow storage errors; verify their writes.
          if (Array.isArray(obj.accounts) && obj.accounts.length && localStorage.getItem(S.accounts) !== JSON.stringify(window.aymAccounts)) throw new Error('Accounts storage write failed');
          if (Array.isArray(obj.sectionKinds) && localStorage.getItem('fm_section_kinds_v1') !== JSON.stringify(window.aymSectionKinds)) throw new Error('Kinds storage write failed');
          if (obj.entryViewDefault && typeof window.evmGetDefaultView === 'function' && (window.evmGetDefaultView() !== obj.entryViewDefault || localStorage.getItem('fm_entry_view_default_v1') !== obj.entryViewDefault)) throw new Error('Entry view write failed');
          localStorage.removeItem(AYM_RESTORE_JOURNAL);
        } catch (_) {
          entries = previous.entries; parties = previous.parties; categories = previous.categories;
          logoSettings = previous.logoSettings; reportColSettings = previous.reportColSettings;
          users = previous.users; messages = previous.messages; moduleRecords = previous.moduleRecords;
          customModules = previous.customModules; loanForms = previous.loanForms; guarantorChangeForms = previous.guarantorChangeForms; loanTombstones = previous.loanTombstones;
          LOAN_PLANS = previous.LOAN_PLANS; LOAN_TERMS = previous.LOAN_TERMS; GC_TERMS = previous.GC_TERMS;
          window.aymAccounts = previous.accounts; window.aymSectionKinds = previous.kinds;
          try { if (previous.entryView && typeof window.evmRestoreDefault === 'function') window.evmRestoreDefault(previous.entryView); } catch (_) {}
          try { aymRestoreJournalRollback(); } catch (_) {
            window.__aymRestoreRecoveryBlocked = true; currentSession = null;
            const app = document.getElementById('app'), login = document.getElementById('loginOverlay');
            if (app) app.classList.add('is-hidden'); if (login) login.classList.remove('is-hidden');
          }
          showToast('❌ રીસ્ટોર સંપૂર્ણ સચવાયો નથી — સ્ટોરેજ તપાસો; ડેટા ફરી ચકાસો.');
          return;
        } finally { window.__aymRestoreInProgress = false; window.__aymRestoreOwnJournal = false; }
        LedgerEvents.emit('data:changed');
        applyLogo();
        populatePartyList();
        refreshAllSelects();
        renderCategoryMultiDropdown();
        refreshEntryViews();
        clearFilters(true);
        renderSidebarModules();
        if (typeof renderSettingsModules === 'function') renderSettingsModules();
        if (typeof renderSettingsLoan === 'function') renderSettingsLoan();
        if (typeof renderLoanTermsList === 'function') renderLoanTermsList();
        if (typeof renderLoanPlansTable === 'function') renderLoanPlansTable();
        if (typeof renderLoanFormsList === 'function') renderLoanFormsList();
        if (typeof updateLoanFormBadge === 'function') updateLoanFormBadge();
        if (typeof renderGcFormList === 'function') renderGcFormList();
        if (typeof renderGcTermsList === 'function') renderGcTermsList();
        showToast('✅ રિસ્ટોર થયું');
        });
      } catch (ex) {
        showToast('❌ ફાઇલ ખોટી છે');
      }
    };
    reader.readAsText(file);
  };
  input.click();
};
/* ============ 「આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બનાવો」 ============
   કેમ જરૂરી: એક સમયે લેજરમાં ઘણી પાર્ટી/એન્ટ્રી ડિલીટ થઈ હતી (સંભવતઃ એક ખાલી ડિવાઇસે
   ભૂલથી પુશ કર્યું), એટલે ક્લાઉડ પર દરેક રેકોર્ડ સામે "ડિલીટ થયું" એવું ચિહ્ન પડ્યું.
   પછી દરેક વાંચ (pull) એ ચિહ્ન લાગુ કરે — એટલે જે ડિવાઇસ પાસે સાચો ડેટા છે એની પાર્ટી
   પણ કપાઈ જાય. વળી એ ચિહ્ન ફોનમાં પણ સચવાય જાય, એટલે ક્લાઉડ સાફ કર્યા પછી પણ
   ફોન પોતાનો ડેટા કાપી નાખે.

   આ ક્રિયા એ જ ક્રમમાં કરે છે:
     ૧. આ ડિવાઇસ પાસે ખરેખર ડેટા છે? (ખાલી ડિવાઇસ કદી કંઈ "મુખ્ય" ન બનાવે)
     ૨. આ ડિવાઇસ પરનાં જૂનાં ચિહ્ન (parties/users/entries) દૂર કરો
     ૩. ક્લાઉડ પરનાં એ જ પ્રકારનાં ચિહ્ન દૂર કરી, આ ડિવાઇસનો ડેટા એમાં ભેળવી લખો
        (updated_at સાથે — બીજું ડિવાઇસ વચમાં લખે તો ટકરાવ થાય ને ફરી પ્રયાસ થાય)
   કંઈ ડિલીટ થતું નથી; કેટેગરી/મોડ્યુલ/લોનનાં ચિહ્ન અકબંધ રહે છે. */
window.AYM_PROMOTE_KINDS = ['parties', 'users', 'entries'];
window.aymPromoteThisDevice = async function () {
  var KINDS = window.AYM_PROMOTE_KINDS;
  function reply(msg) { try { showToast(msg); } catch (e) { try { alert(msg); } catch (e2) {} } }
  if (typeof window.aymPartyBackupBlocked === 'function' && window.aymPartyBackupBlocked())
    return reply('🔒 આ કામ ફક્ત એડમિન ડિવાઇસ પર થાય છે.');
  var isAdm = false;
  try { isAdm = typeof isAdmin === 'function' && isAdmin(); } catch (e) {}
  if (!isAdm) return reply('🔒 પહેલા એડમિન તરીકે લૉગિન કરો.');
  var payload = null;
  try { payload = typeof getCloudDataPayload === 'function' ? getCloudDataPayload() : null; } catch (e) {}
  if (!payload) return reply('❌ આ ડિવાઇસનો ડેટા વાંચી શકાયો નહીં.');
  var nParties = Array.isArray(payload.parties) ? payload.parties.length : 0;
  var nEntries = Array.isArray(payload.entries) ? payload.entries.length : 0;
  var nUsers = Array.isArray(payload.users) ? payload.users.length : 0;
  if (!nParties && !nEntries) {
    return reply('⚠️ આ ડિવાઇસમાં પાર્ટી કે એન્ટ્રી નથી — ખાલી ડિવાઇસને મુખ્ય બનાવી શકાય નહીં.');
  }
  var q1 = 'આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બનાવવો?\n\n' +
    '· પાર્ટી: ' + nParties + '\n· એન્ટ્રી: ' + nEntries + '\n· લોગિન ખાતાં: ' + nUsers +
    '\n\nઆ ડિવાઇસનાં જૂનાં "ડિલીટ" ચિહ્ન દૂર થશે અને આ ડેટા ક્લાઉડ પર જશે.\n' +
    'કોઈ રેકોર્ડ ડિલીટ થતો નથી.';
  if (!confirm(q1)) return false;
  if (!confirm('છેલ્લી ખાતરી:\n\nક્લાઉડ પરની પાર્ટી-યાદી આ ડિવાઇસની યાદી સાથે ભેળવાશે. આગળ વધવું?')) return false;

  /* ક્લાઉડ પર પહોંચવાનો રસ્તો તૈયાર છે? */
  var ready = false;
  try { ready = typeof nsCloudPullReady === 'function' ? !!nsCloudPullReady() : false; } catch (e) {}
  if (!ready) {
    try { ready = typeof window.aymMessageSyncReady === 'function' && !!window.aymMessageSyncReady(); } catch (e) {}
  }
  if (!ready) return reply('🔒 ક્લાઉડ સાથે જોડાણ નથી — પહેલા એડમિન OTP થી સાઇન-ઇન કરો, પછી આ બટન દબાવો.');

  var dropped = 0;
  try { if (typeof window.aymTombDropKinds === 'function') dropped = window.aymTombDropKinds(KINDS) | 0; } catch (e) {}

  try { setSyncStatus && setSyncStatus('syncing', 'મુખ્ય બનાવાય છે…'); } catch (e) {}
  var res = null;
  try {
    if (typeof nsFullPush !== 'function') throw new Error('sync engine missing');
    res = await nsFullPush(true);
  } catch (e) {
    return reply('❌ નિષ્ફળ: ' + ((e && e.message) || 'અજાણી ભૂલ'));
  }
  if (!res) return reply('❌ પુશ પૂરો થયો નહીં — થોડી વાર પછી ફરી પ્રયાસ કરો.');

  /* ખાતરી: ક્લાઉડ પર હવે પાર્ટી પહોંચી છે? */
  var cloud = null;
  try { cloud = await nsFetchCloudRecord(); } catch (e) {}
  var cParties = cloud && cloud.record && Array.isArray(cloud.record.parties) ? cloud.record.parties.length : 0;
  var cEntries = cloud && cloud.record && Array.isArray(cloud.record.entries) ? cloud.record.entries.length : 0;
  var leftMarks = 0;
  try {
    var d = (cloud && cloud.record && cloud.record.deleted) || {};
    leftMarks = Object.keys(d).filter(function (k) { return KINDS.indexOf(String(k).split(':')[0]) >= 0; }).length;
  } catch (e) {}
  if (cParties === 0 && cEntries === 0) return reply('⚠️ ક્લાઉડ પર હજી ડેટા દેખાયો નહીં — ફરી પ્રયાસ કરો.');
  try { if (window.aymUpdateSimpleBackupStatus) window.aymUpdateSimpleBackupStatus(); } catch (e) {}
  reply('✅ આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બન્યો (પાર્ટી ' + cParties + ' · એન્ટ્રી ' + cEntries +
    ') · દૂર થયેલાં ચિહ્ન: ' + dropped + ' · બાકી: ' + leftMarks);
  return true;
};
/* ટાઇલ પરની લાઇવ સ્થિતિ — બટન દબાવતાં પહેલાં જ ખબર પડે */
window.aymPromoteStatusRefresh = function () {
  try {
    var card = document.getElementById('aymPromoteCard');
    if (card) {
      /* પાર્ટી/વ્યુઅર ડિવાઇસ પર આ કાર્ડનો કોઈ અર્થ નથી — એ કામ ફક્ત એડમિનનું છે */
      var adm = false;
      try { adm = typeof isAdmin === 'function' && isAdmin(); } catch (eAdm) {}
      card.classList.toggle('is-hidden', !adm);
      if (!adm) return;
    }
    var note = document.getElementById('aymPromoteStatus');
    if (!note) return;
    var parts = [];
    try {
      var p = typeof getCloudDataPayload === 'function' ? getCloudDataPayload() : null;
      var np = p && Array.isArray(p.parties) ? p.parties.length : 0;
      var ne = p && Array.isArray(p.entries) ? p.entries.length : 0;
      parts.push('આ ડિવાઇસ: પાર્ટી ' + np + ' · એન્ટ્રી ' + ne);
    } catch (e) {}
    try {
      var tm = window.aymTombCount ? window.aymTombCount(window.AYM_PROMOTE_KINDS) : 0;
      parts.push('જૂનાં ડિલીટ ચિહ્ન: ' + tm);
    } catch (e) {}
    note.textContent = parts.join(' · ');
  } catch (e) {}
};

/* ============ 「ડિલીટ કરેલી પાર્ટી ક્લાઉડમાંથી સાફ કરો」 ============
   એપમાં ડિલીટ કરતાં પાર્ટી લેજરમાંથી જાય છે, પણ ક્લાઉડમાં એનું લોગિન ખાતું, પોર્ટલ,
   મેમ્બરશીપ ને બેકઅપ નકલ બાકી રહે છે — એટલે "ડિલીટ" એટલે "છુપાયેલ", "ગઈ" નહીં.
   આ ક્રિયા ledger-purge ફંક્શનને બોલાવે છે: એ લાઇવ લેજરનાં ડિલીટ-ચિહ્ન વાંચીને જે
   પાર્ટી હવે કોઈ લાઇવ લેજરમાં નથી એને બધેથી કાઢી નાખે છે. કોઈ આઈડી મોકલવાનો નથી,
   એટલે કોઈ બીજાની પાર્ટી સામે નિશાન ન બની શકાય.
     · સિંક પછી આપમેળે ચાલે છે (નવું ચિહ્ન દેખાય ત્યારે).
     · જૂના બાકી ચિહ્ન માટે બટન છે — એ પહેલાં ખાતરી પૂછે છે. */
window.aymPurgeDeletedParties = async function (opts) {
  opts = opts || {};
  var manual = !opts.silent;
  function reply(msg) { try { showToast(msg); } catch (e) { try { alert(msg); } catch (e2) {} } return false; }
  if (typeof window.aymPartyBackupBlocked === 'function' && window.aymPartyBackupBlocked())
    return reply('🔒 આ કામ ફક્ત એડમિન ડિવાઇસ પર થાય છે.');
  var isAdm = false;
  try { isAdm = typeof isAdmin === 'function' && isAdmin(); } catch (e) {}
  if (!isAdm) return reply('🔒 પહેલા એડમિન તરીકે લૉગિન કરો.');
  var provider = '';
  try { provider = (cloudCfg && cloudCfg.provider) || 'jsonbin'; } catch (e) {}
  if (provider !== 'supabase') return manual ? reply('⚠️ આ સુવિધા ફક્ત Supabase ક્લાઉડ સાથે ચાલે છે.') : false;
  if (typeof supabaseLoadSession !== 'function' || !supabaseLoadSession())
    return manual ? reply('🔒 પહેલા ક્લાઉડ સાથે એડમિન સાઇન-ઇન કરો.') : false;

  /* કઈ પાર્ટી? લેજરનાં ચિહ્ન કહે છે. */
  var merged = opts.merged || null;
  if (!merged) { try { merged = typeof getCloudDataPayload === 'function' ? getCloudDataPayload() : null; } catch (e) {} }
  var present = {}, stale = [];
  try {
    (merged && Array.isArray(merged.parties) ? merged.parties : []).forEach(function (p) { if (p && p.id) present[p.id] = 1; });
    var marks = merged && merged.deleted && typeof merged.deleted === 'object' ? merged.deleted : {};
    Object.keys(marks).forEach(function (k) {
      if (String(k).indexOf('parties:') !== 0) return;
      var ref = String(k).slice(8);
      if (ref && !present[ref]) stale.push(ref + '@' + (Number(marks[k]) || 0));
    });
  } catch (e) {}
  stale.sort();
  if (!stale.length) return manual ? reply('✅ ડિલીટ કરેલી કોઈ પાર્ટી બાકી નથી.') : false;
  /* એ જ ચિહ્ન માટે દર મિનિટે ફરી ન બોલાવો. */
  var sig = stale.join('|');
  if (!manual && sig === window.__aymPurgeSig) return false;
  if (manual && !confirm('ડિલીટ કરેલી પાર્ટી ક્લાઉડમાંથી પૂરી સાફ કરવી?\n\n' +
    'આ ડિવાઇસના લેજર પ્રમાણે ' + stale.length + ' પાર્ટી ડિલીટ થયેલી છે.\n' +
    'એનાં લોગિન ખાતાં, પોર્ટલ, મેમ્બરશીપ ને બેકઅપ નકલ કાયમ માટે કપાઈ જશે.\n\n' +
    'આ પાછું લાવી શકાશે નહીં. આગળ વધવું?')) return false;

  var auth = null;
  try { auth = await supabaseEnsureAdmin(); } catch (e) { auth = null; }
  if (!auth || !auth.organizationId) return manual ? reply('🔒 એડમિન સેશન મળ્યું નહીં — ફરી સાઇન-ઇન કરો.') : false;
  var res = null, body = null;
  try {
    res = await fetch(supabaseBaseUrl() + '/functions/v1/ledger-purge', {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({ organization_id: auth.organizationId, confirm: manual ? true : undefined })
    });
    body = await res.json().catch(function () { return {}; });
  } catch (e) {
    if (!manual) window.__aymPurgeSig = '';     /* નેટવર્ક ભૂલ: આવતી સિંક પર ફરી પ્રયાસ */
    return manual ? reply('❌ ક્લાઉડ સાથે વાત થઈ નથી — થોડી વાર પછી ફરી પ્રયાસ કરો.') : false;
  }
  if (!res.ok || !body || body.ok !== true) {
    if (!manual) { window.__aymPurgeSig = sig; return false; }   /* needs_confirm / 429: બટનથી જ */
    if (body && body.needs_confirm) return reply('⚠️ ' + body.parties + ' પાર્ટી છે — ખાતરી સાથે ફરી દબાવો.');
    if (body && body.error === 'admin_required') return reply('🔒 આ સંસ્થામાં એડમિન સભ્ય નથી.');
    return reply('❌ સફાઈ નિષ્ફળ' + (body && body.error ? ' (' + body.error + ')' : '') + ' — થોડી વાર પછી ફરી પ્રયાસ કરો.');
  }
  window.__aymPurgeSig = sig;
  if (manual) {
    reply('✅ સફાઈ પૂર્ણ — પાર્ટી: ' + (body.parties_purged || 0) + ' · ખાતાં: ' + (body.auth_users_deleted || 0) +
      ' · મેપિંગ પંક્તિ: ' + ((body.account_rows_deleted || 0) + (body.portal_rows_deleted || 0)) +
      ' · બેકઅપ નકલ: ' + (body.backup_rows_deleted || 0));
    try { if (window.aymDataToolsRefresh) window.aymDataToolsRefresh(); } catch (e) {}
  } else {
    try { appendSyncLog('ડિલીટ કરેલી પાર્ટી ક્લાઉડમાંથી સાફ: ' + (body.parties_purged || 0), 'ok'); } catch (e) {}
  }
  return true;
};

/* ============ 「જૂનાં ડિલીટ ચિહ્ન કાઢી નાખો」 ============
   પાર્ટી, લોગિન, એન્ટ્રી, કેટેગરી, મોડ્યુલ, લોન ને સંદેશનાં ચિહ્ન દરેક ડિવાઇસના બ્રાઉઝરમાં સચવાયેલાં છે, એટલે
   ફક્ત ક્લાઉડ સાફ કરવાથી એ પાછાં આવે છે. આ ક્રિયા:
     ૧. પહેલાં સિંક કરે છે (આ ડિવાઇસનો ડેટા ક્લાઉડ પર પહોંચે).
     ૨. "આ સમય પહેલાંનાં ચિહ્ન માફ" નોંધ ક્લાઉડ પર મોકલે છે (૨૪ કલાકથી જૂનાં).
     ૩. ફરી પુશ કરે છે — ક્લાઉડ પરનાં એ ચિહ્ન કપાય છે.
     ૪. બીજી ડિવાઇસ સિંક કરે ત્યારે એ જ નોંધ વાંચીને પોતાનાં ચિહ્ન કાઢી નાખે છે.
   શરત: બધા એડમિન ડિવાઇસ પર સિંક થઈ ગયું હોવું જોઈએ — નહીં તો ત્યાંનો ડિલીટ કરેલો
   ડેટા ચિહ્ન વગર પાછો ક્લાઉડ પર આવી શકે. */
/* બધા જ પ્રકારનાં ચિહ્ન — કોઈ પ્રકાર બાકી ન રહે. */
window.AYM_CLEAR_MARK_KINDS = ['entries', 'parties', 'categories', 'users', 'messages', 'moduleRecords', 'customModules', 'loanForms', 'guarantorChangeForms'];
window.AYM_CLEAR_MARK_LABEL = {
  parties: 'પાર્ટી', entries: 'એન્ટ્રી', users: 'લોગિન', messages: 'સંદેશ', categories: 'કેટેગરી',
  moduleRecords: 'લોન રેકોર્ડ', loanForms: 'લોન અરજી', guarantorChangeForms: 'જામીન ફોર્મ', customModules: 'મોડ્યુલ'
};
window.AYM_CLEAR_MARK_MIN_AGE = 24 * 60 * 60 * 1000;
window.aymClearDeleteMarks = async function () {
  var KINDS = window.AYM_CLEAR_MARK_KINDS, MIN_AGE = window.AYM_CLEAR_MARK_MIN_AGE, LABEL = window.AYM_CLEAR_MARK_LABEL || {};
  function lineOf(o) {
    return KINDS.filter(function (k) { return o[k]; }).map(function (k) { return (LABEL[k] || k) + ' ' + o[k]; }).join(' · ');
  }
  function reply(msg) { try { showToast(msg); } catch (e) { try { alert(msg); } catch (e2) {} } return false; }
  if (typeof window.aymPartyBackupBlocked === 'function' && window.aymPartyBackupBlocked())
    return reply('🔒 આ કામ ફક્ત એડમિન ડિવાઇસ પર થાય છે.');
  var isAdm = false;
  try { isAdm = typeof isAdmin === 'function' && isAdmin(); } catch (e) {}
  if (!isAdm) return reply('🔒 પહેલા એડમિન તરીકે લૉગિન કરો.');
  var provider = '';
  try { provider = (cloudCfg && cloudCfg.provider) || 'jsonbin'; } catch (e) {}
  if (provider !== 'supabase') return reply('⚠️ આ સુવિધા ફક્ત Supabase ક્લાઉડ સાથે ચાલે છે.');
  var ready = false;
  try { ready = typeof nsCloudPullReady === 'function' && !!nsCloudPullReady(); } catch (e) {}
  if (!ready) return reply('🔒 ક્લાઉડ સાથે જોડાણ નથી — પહેલા એડમિન સાઇન-ઇન કરો.');

  var cutoff = Date.now() - MIN_AGE, counts = {}, old = {}, recent = {};
  KINDS.forEach(function (k) { counts[k] = 0; old[k] = 0; recent[k] = 0; });
  try {
    var tomb = window.AYM_TOMB && typeof window.AYM_TOMB === 'object' ? window.AYM_TOMB : {};
    Object.keys(tomb).forEach(function (key) {
      var kind = String(key).split(':')[0];
      if (KINDS.indexOf(kind) < 0) return;
      counts[kind]++;
      if ((Number(tomb[key]) || 0) <= cutoff) old[kind]++; else recent[kind]++;
    });
  } catch (e) {}
  var sum = function (o) { return KINDS.reduce(function (n, k) { return n + (o[k] || 0); }, 0); };
  var totalOld = sum(old), totalRecent = sum(recent);
  if (!totalOld) {
    return reply(totalRecent
      ? '⚠️ ૨૪ કલાકથી જૂનું કોઈ ચિહ્ન નથી. તાજાં ' + totalRecent + ' ચિહ્ન બાકી રહેશે (બીજા ડિવાઇસ સાથે સિંક બાકી).'
      : '✅ કોઈ ડિલીટ ચિહ્ન નથી.');
  }
  if (!confirm('જૂનાં ડિલીટ ચિહ્ન કાઢી નાખવાં?\n\n' +
    'આ ડિવાઇસ પર: ' + lineOf(old) + '\n' +
    (totalRecent ? 'તાજાં ચિહ્ન (૨૪ કલાકથી નવાં): ' + totalRecent + ' — એ બાકી રહેશે.\n' : '') +
    '\nક્લાઉડ પરનાં ચિહ્ન કપાશે ને દરેક ડિવાઇસ સિંક વખતે પોતાનાં ચિહ્ન કાઢી નાખશે.\n' +
    'કોઈ રેકોર્ડ ડિલીટ થતો નથી.')) return false;
  if (!confirm('છેલ્લી ખાતરી:\n\nબધા એડમિન ડિવાઇસ પર સિંક થઈ ગયું છે?\n\n' +
    'જો કોઈ ડિવાઇસ હજી સિંક ન થયું હોય તો ત્યાંનો ડિલીટ કરેલો ડેટા પાછો ક્લાઉડ પર આવી શકશે.')) return false;

  try { setSyncStatus('syncing', 'સિંક થાય છે…'); } catch (e) {}
  var first = false;
  try { first = !!(await nsFullPush(true)); } catch (e) { first = false; }
  if (!first) return reply('❌ પહેલો સિંક પૂરો થયો નહીં — ચિહ્ન કાઢ્યાં નથી. ફરી પ્રયાસ કરો.');

  var map = {}, dropped = 0;
  KINDS.forEach(function (k) { map[k] = Date.now() - MIN_AGE; });
  try { dropped = window.aymTombApplyCleared(map) | 0; } catch (e) {}
  var second = false;
  try { second = !!(await nsFullPush(true)); } catch (e) { second = false; }
  if (!second) return reply('⚠️ આ ડિવાઇસનાં ' + dropped + ' ચિહ્ન કપાયાં, પણ ક્લાઉડ પર નોંધ નથી ગઈ — સિંક થયા પછી ફરી દબાવો.');

  var left = 0, leftOld = 0;
  try {
    var cloud = await nsFetchCloudRecord();
    var marks = cloud && cloud.record && cloud.record.deleted && typeof cloud.record.deleted === 'object' ? cloud.record.deleted : {};
    Object.keys(marks).forEach(function (key) {
      var kind = String(key).split(':')[0];
      if (KINDS.indexOf(kind) < 0) return;
      left++;
      if ((Number(marks[key]) || 0) <= Date.now() - MIN_AGE) leftOld++;
    });
  } catch (e) {}
  try { if (window.aymDataToolsRefresh) window.aymDataToolsRefresh(); } catch (e) {}
  reply('✅ જૂનાં ચિહ્ન કઢાયાં — આ ડિવાઇસ: ' + dropped + ' · ક્લાઉડ પર બાકી: ' + left +
    (leftOld ? ' (જૂનાં ' + leftOld + ' — ફરી પ્રયાસ કરો)' : '') +
    ' · બીજા ડિવાઇસ સિંક કરતાં એમનાં ચિહ્ન પણ કપાશે.');
  return true;
};

/* સેટિંગ → ડેટા માં બંને નવા કાર્ડની સ્થિતિ */
window.aymDataToolsRefresh = function () {
  try {
    var adm = false;
    try { adm = typeof isAdmin === 'function' && isAdmin(); } catch (e) {}
    ['aymDataToolsCard', 'aymRecycleCard'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.classList.toggle('is-hidden', !adm);
    });
    if (!adm) return;
    var note = document.getElementById('aymDataToolsStatus');
    if (note) {
      var KINDS = window.AYM_CLEAR_MARK_KINDS || [], LABEL = window.AYM_CLEAR_MARK_LABEL || {};
      var counts = {}, old = 0, total = 0, cutoff = Date.now() - window.AYM_CLEAR_MARK_MIN_AGE;
      KINDS.forEach(function (k) { counts[k] = 0; });
      try {
        var tomb = window.AYM_TOMB && typeof window.AYM_TOMB === 'object' ? window.AYM_TOMB : {};
        Object.keys(tomb).forEach(function (key) {
          var kind = String(key).split(':')[0];
          if (!(kind in counts)) return;
          counts[kind]++; total++;
          if ((Number(tomb[key]) || 0) <= cutoff) old++;
        });
      } catch (e) {}
      var parts = KINDS.filter(function (k) { return counts[k]; }).map(function (k) { return (LABEL[k] || k) + ' ' + counts[k]; });
      note.textContent = 'આ ડિવાઇસ પર ડિલીટ ચિહ્ન — કુલ ' + total + ' · ૨૪ કલાકથી જૂનાં: ' + old +
        (parts.length ? ' · ' + parts.join(' · ') : '');
    }
    try { if (window.aymRecycleRender) window.aymRecycleRender(); } catch (e) {}
  } catch (e) {}
};


// SOURCE: src/features/loanForms.js
/** loanForms feature. State is supplied by the shared runtime; no startup side effects here. */
LedgerFeatures.loanForms = Object.create(null);
LedgerFeatures.loanForms.normalizeLoanTerms = function (terms) {
  return Array.isArray(terms) ? terms.filter(t => typeof t === 'string' && t.trim()) : [];
};
function aymLoanName(n) { return String(n || '').trim().replace(/\s+/g, '').replace(/ુ/g, 'ૂ').toLocaleLowerCase(); }
function aymLoanGivenName(c) { return !!(c && c.type === 'expense' && ['લોન', 'લોનઆપેલ'].indexOf(aymLoanName(c.name)) >= 0); }
function aymLoanRecoveryName(c) { return !!(c && c.type === 'income' && aymLoanName(c.name) === 'લોનવસૂલાત'); }
function aymLoanPenaltyName(c) { return !!(c && c.type === 'income' && aymLoanName(c.name) === 'લોનદંડ'); }
function aymLoanLinkedCategoryType(id) {
  const types = [];
  customModules.forEach(m => { if (!m || !aymIsLoanModule(m)) return; if (m.givenCatId === id) types.push('expense'); if (m.recoveryCatId === id || m.penaltyCatId === id) types.push('income'); });
  return types.length && types.every(t => t === types[0]) ? types[0] : (types.length ? 'conflict' : '');
}
function aymLoanModuleList(list) { return Array.isArray(list) ? list.filter(m => m && m.id && m.mode !== 'type') : []; }
function aymPrimaryLoanModule(list) {
  const modules = aymLoanModuleList(list || customModules).filter(m => m.isLoanModule === true || (m.isLoanModule !== false && (m.kind === 'loan' || aymIsLoanModule(m))));
  const primary = modules.filter(m => m.loanPrimary === true).sort((a, b) => String(b.loanSelectionAt || '').localeCompare(String(a.loanSelectionAt || '')) || String(a.id).localeCompare(String(b.id)));
  return primary[0] || modules[0] || null;
}
function aymLoanSectionHasHistory(m) {
  if (!m || !m.id) return false;
  const linked = r => !!(r && r.moduleId === m.id);
  const rows = typeof moduleRecords !== 'undefined' && Array.isArray(moduleRecords) ? moduleRecords : [];
  const recordIds = rows.filter(linked).map(r => r.id);
  return !!(recordIds.length || (typeof entries !== 'undefined' && Array.isArray(entries) && entries.some(e => e && (e.linkedModuleId === m.id || (e.linkedRecordId && recordIds.indexOf(e.linkedRecordId) >= 0) || (e.categoryId && [m.givenCatId, m.recoveryCatId, m.penaltyCatId].indexOf(e.categoryId) >= 0)))) ||
    (typeof loanForms !== 'undefined' && Array.isArray(loanForms) && loanForms.some(f => f && (f.moduleId === m.id || (f.moduleRecordId && recordIds.indexOf(f.moduleRecordId) >= 0)))));
}
function aymLoanHistoryModule() {
  const rows = typeof moduleRecords !== 'undefined' && Array.isArray(moduleRecords) ? moduleRecords : [], forms = typeof loanForms !== 'undefined' && Array.isArray(loanForms) ? loanForms : [], list = typeof entries !== 'undefined' && Array.isArray(entries) ? entries : [];
  const explicit = r => !!(r && (r.loanFormId || r.cloudFormId || r.loanType === 'application' || r.loanType === 'direct' || (r.directEntry && (r.slabId || r.planIdx >= 0 || r.engineVersion))));
  const recordIds = rows.filter(explicit).map(r => r.id);
  const linked = list.filter(e => e && (e.loanFormId || e.cloudFormId || e.loanType === 'application' || e.loanType === 'direct' || (e.linkedRecordId && recordIds.indexOf(e.linkedRecordId) >= 0) || (e.linkedType === 'module_given' && aymLoanGivenName(getCat(e.categoryId)))));
  const moduleIds = rows.filter(explicit).map(r => r.moduleId).concat(linked.map(e => e.linkedModuleId));
  forms.filter(f => f && (f.status === 'accepted' || f.moduleRecordId || f.entryId)).forEach(f => {
    const rec = rows.find(r => r && (r.id === f.moduleRecordId || (f.id && r.loanFormId === f.id)));
    if (rec && rec.moduleId) moduleIds.push(rec.moduleId);
    if (f.moduleId) moduleIds.push(f.moduleId);
  });
  return moduleIds.find(id => !!id) || null;
}
function aymLoanLegacyCategory(m, key) {
  const type = key === 'givenCatId' ? 'expense' : 'income';
  const canonical = key === 'givenCatId' ? aymLoanGivenName : key === 'recoveryCatId' ? aymLoanRecoveryName : aymLoanPenaltyName;
  const records = (typeof moduleRecords !== 'undefined' && Array.isArray(moduleRecords) ? moduleRecords : []).filter(r => r && r.moduleId === m.id), recordIds = records.map(r => r.id);
  const rows = (typeof entries !== 'undefined' && Array.isArray(entries) ? entries : []).filter(e => e && (e.linkedModuleId === m.id || (e.linkedRecordId && recordIds.indexOf(e.linkedRecordId) >= 0) || records.some(r => r.expenseEntryId === e.id || (Array.isArray(r.payments) && r.payments.some(p => p && p.incomeEntryId === e.id)))) && e.type === type);
  const restore = (id, name) => {
    const known = getCat(id);
    if (known) return known;
    const restored = { id: id, name: typeof name === 'string' && name.trim() ? name.trim() : (key === 'givenCatId' ? 'લોન' : key === 'recoveryCatId' ? 'લોન વસૂલાત' : 'લોન દંડ'), type: type };
    categories.push(restored);
    return restored;
  };
  if (m[key]) {
    const byId = rows.find(e => e.categoryId === m[key]);
    if (byId || aymLoanSectionHasHistory(m)) return restore(m[key], byId && byId.categoryName || m[key === 'givenCatId' ? 'givenCatName' : key === 'recoveryCatId' ? 'recoveryCatName' : 'penaltyCatName']);
    return null;
  }
  const linked = rows.find(e => {
    if (!e.categoryId) return false;
    const payment = records.flatMap(r => Array.isArray(r.payments) ? r.payments : []).find(p => p && (p.incomeEntryId === e.id || (e.linkedPaymentId && p.id === e.linkedPaymentId)));
    const penalty = e.paymentType === 'penalty' || (payment && payment.paymentType === 'penalty') || aymLoanPenaltyName(getCat(e.categoryId));
    if (key === 'givenCatId') return e.linkedType === 'module_given' || e.loanFormId || e.cloudFormId || records.some(r => r.expenseEntryId === e.id);
    if (key === 'recoveryCatId') return (e.linkedType === 'module_recovery' || payment) && !penalty;
    return !!penalty;
  });
  if (linked && linked.categoryId) return restore(linked.categoryId, linked.categoryName);
  return categories.find(c => canonical(c) && !customModules.some(other => other && other.id !== m.id && [other.givenCatId, other.recoveryCatId, other.penaltyCatId].indexOf(c.id) >= 0)) || null;
}
function aymLoanSelection(list, id, active) {
  const modules = aymLoanModuleList(list), target = modules.find(m => m.id === id);
  if (!target) return false;
  if (active) {
    if ((target.kind === 'distribution' || target.distBehaviour) && target.isLoanModule !== true && aymLoanSectionHasHistory(target)) return false;
    const timestamp = new Date().toISOString();
    modules.forEach(m => {
      if (m.id === id) return;
      if (m.loanPrimary === true || m.isLoanModule === true || m.kind === 'loan' || aymIsLoanModule(m)) {
        m.loanPrimary = false;
        if (!aymLoanSectionHasHistory(m)) { m.isLoanModule = false; if (m.kind === 'loan') m.kind = 'general'; }
        m.loanSelectionAt = timestamp;
      }
    });
    target.isLoanModule = true; target.loanPrimary = true; target.loanSelectionAt = timestamp; target.kind = 'loan'; target.distBehaviour = false;
  } else {
    if (aymLoanSectionHasHistory(target)) return false;
    target.isLoanModule = false; target.loanPrimary = false; target.loanSelectionAt = new Date().toISOString();
    if (target.kind === 'loan') target.kind = 'general';
  }
  return true;
}
window.aymPrimaryLoanModule = aymPrimaryLoanModule;
window.aymLoanSectionHasHistory = aymLoanSectionHasHistory;
window.aymApplyLoanSelection = aymLoanSelection;
window.aymSelectLoanSection = function (id, active) { return aymLoanSelection(customModules, id, active); };
LedgerFeatures.loanForms.ensureLoanCategory = function () {
  const module = aymPrimaryLoanModule(customModules);
  const c = module && getCat(module.givenCatId);
  return c && c.type === 'expense' ? c : (categories.find(aymLoanGivenName) || null);
};
LedgerFeatures.loanForms.ensureLoanModule = function () {
  let m = aymPrimaryLoanModule(customModules), changed = false;
  if (!m) {
    const id = aymLoanHistoryModule();
    if (id) {
      m = customModules.find(x => x && x.id === id && x.isLoanModule !== false && x.kind !== 'distribution' && !x.distBehaviour);
      if (!m && !customModules.some(x => x && x.id === id)) {
        m = { id: id, name: 'લોનનો હિસાબ', icon: 'fa-hand-holding-usd', isLoanModule: true, kind: 'loan' };
        customModules.push(m); changed = true;
      }
      if (m && m.isLoanModule !== true) { m.isLoanModule = true; m.kind = 'loan'; changed = true; }
    }
  }
  if (!m) return null;
  if (m.isLoanModule !== true) { m.isLoanModule = true; changed = true; }
  ['givenCatId', 'recoveryCatId', 'penaltyCatId'].forEach(key => {
    if (key === 'penaltyCatId' && m[key] === '') return;
    const old = getCat(m[key]);
    if (old) return;
    const found = aymLoanLegacyCategory(m, key);
    if (found && (found.id !== m[key] || !old)) { m[key] = found.id; changed = true; }
  });
  if (changed) persistAll();
  return m;
};
LedgerFeatures.loanForms.canFillLoanForm = function () {
  if (!currentSession) return false;
  if (currentSession.role !== 'party' && currentSession.role !== 'admin' && currentSession.role !== 'viewer') return false;
  if (window.aymPerm && !aymPerm('loan.apply')) return false;
  return true;
};
LedgerFeatures.loanForms.canApproveLoanForm = function (form) {
  const f = form || editingLoanForm;
  if (!currentSession || (f && aymIsVoidedLoanForm(f))) return false;
  if (isAdmin()) return true;
  const hasPermission = typeof window.aymPerm === 'function'
    ? !!window.aymPerm('loan.approve')
    : ['viewer', 'cashier', 'president'].includes(currentSession.role);
  if (!hasPermission) return false;
  return !(f && (f.submittedBy && f.submittedBy === currentSession.userId || currentSession.role === 'party' && f.partyId && f.partyId === currentSession.partyId));
};
LedgerFeatures.loanForms.isLoanPenaltyCategory = function (categoryId) {
  const cat = getCat(categoryId);
  if (!cat || cat.type !== 'income') return false;
  if (aymLoanPenaltyName(cat)) return true;
  try { return customModules.some(x => aymIsLoanModule(x) && x.penaltyCatId === categoryId); } catch (e) {}
  return false;
};
LedgerFeatures.loanForms.selectEntryLoanPenalty = function (index, value) {
  const row = document.querySelectorAll('#categoryAmountRows .category-amount-row')[index];
  if (!row) return;
  row.dataset.penaltyTargets = JSON.stringify(Array.from(document.querySelectorAll(`.loan-penalty-choice[data-row-idx="${index}"]:checked`), input => input.value));
  refreshEntryModulePanel();
  if (value) (()=>{var _Array$from$find;return (_Array$from$find=Array.from(document.querySelectorAll(`.loan-penalty-choice[data-row-idx="${index}"]`)).find(input=>input.value===value))==null?void 0:_Array$from$find.focus({preventScroll:true});})();
};
LedgerFeatures.loanForms.refreshOpenLoanDetail = function () {
  const modal = document.getElementById('moduleDetailModal');
  if (modal.classList.contains('is-hidden')) return;
  const rec = moduleRecords.find(r => r.id === modal.dataset.recordId);
  if (!rec || aymIsVoidedLoanRecord(rec) || isRecordComplete(rec)) {
    closeModuleDetail();
    return;
  }
  const scroller = modal.querySelector('.modal');
  const scrollTop = scroller ? scroller.scrollTop : 0;
  openModuleDetail(rec.id);
  if (scroller) scroller.scrollTop = scrollTop;
};
LedgerFeatures.loanForms.isLoanFormCompleted = function (f) {
  if (!f || aymIsVoidedLoanForm(f) || !f.moduleRecordId) return false;
  const rec = moduleRecords.find(r => r.id === f.moduleRecordId);
  if (!rec) return false;
  if (getRecordOutstanding(rec) > 0.005) return false;
  return calcRecordPenalty(rec).total <= 0.005;
};
// Never infer ownership from a shared name or a missing user ID.
LedgerFeatures.loanForms.isOwnedLoanForm = function (f) {
  if (!f || !currentSession) return false;
  const pid = getCurrentPartyId();
  const uid = currentSession.userId;
  return !!((pid && f.partyId === pid) || (uid && f.submittedBy === uid && (!f.partyId || f.partyId === pid)));
};
LedgerFeatures.loanForms.canViewLoanForm = function (f) {
  if (!currentSession || !f || aymIsVoidedLoanForm(f)) return false;
  if (isAdmin() || LedgerFeatures.loanForms.isOwnedLoanForm(f)) return true;
  return !!(window.aymPerm && (aymPerm('loan.view.all') || aymPerm('loan.approve')));
};
LedgerFeatures.loanForms.getPartyLoanForms = function (pid) {
  if (!pid) return [];
  const uid = currentSession && currentSession.userId;
  return loanForms.filter(f => f && !aymIsVoidedLoanForm(f) && (f.partyId === pid || (!f.partyId && uid && f.submittedBy === uid && getCurrentPartyId() === pid)));
};
LedgerFeatures.loanForms.getPartyLoanProfile = function (party) {
  if (!party) return null;
  const profiles = loanForms.filter(f => f && f.partyId === party.id && !aymIsVoidedLoanForm(f))
    .sort((a, b) => String(b.updatedAt || b.submittedAt || b.acceptedAt || b.date || '').localeCompare(String(a.updatedAt || a.submittedAt || a.acceptedAt || a.date || '')));
  const latestValue = key => (()=>{var _profiles$find;return (_profiles$find=profiles.find(f=>String(f[key]||'').trim()))==null?void 0:_profiles$find[key];})() || '';
  const fatherName = party.fatherName || party.guardianName || latestValue('guardianName');
  const guardianParty = fatherName ? findParty(fatherName) : null;
  return {
    name: party.name || '',
    mobile: party.mobile || latestValue('borrowerMobile'),
    guardianName: fatherName,
    address: party.address || latestValue('address'),
    borrowerMobile: party.mobile || latestValue('borrowerMobile'),
    guardianMobile: party.guardianMobile || (guardianParty && guardianParty.mobile) || latestValue('guardianMobile'),
    occupation: party.occupation || latestValue('occupation')
  };
};
LedgerFeatures.loanForms.autofillBorrowerProfile = function (input) {
  const party = findParty(input.value.trim());
  if (party && !isAdmin() && !(window.aymPerm && aymPerm('loan.view.all')) && party.id !== getCurrentPartyId()) return false;
  if (!party) {
    if (input.dataset.autofilledPartyId) {
      ['lfBorrowerMobile', 'lfGuardianName', 'lfGuardianMobile', 'lfAddress', 'lfOccupation'].forEach(id => {
        document.getElementById(id).value = '';
      });
      delete input.dataset.autofilledPartyId;
    }
    return false;
  }
  if (input.dataset.autofilledPartyId === party.id) return true;
  const profile = LedgerFeatures.loanForms.getPartyLoanProfile(party);
  input.value = profile.name;
  document.getElementById('lfBorrowerMobile').value = profile.borrowerMobile;
  document.getElementById('lfGuardianName').value = profile.guardianName;
  document.getElementById('lfGuardianMobile').value = profile.guardianMobile;
  document.getElementById('lfAddress').value = profile.address;
  document.getElementById('lfOccupation').value = profile.occupation;
  input.dataset.autofilledPartyId = party.id;
  return true;
};
LedgerFeatures.loanForms.partyHasVisibleLoanForms = function (pid) {
  const list = getPartyLoanForms(pid);
  if (!list.length) return true;
  return list.some(f => !isLoanFormCompleted(f));
};
LedgerFeatures.loanForms.cleanupLoanFormLinks = function (f) {
  if (!f) return;
  if (window.aymLoanDeleteForm) window.aymLoanDeleteForm(f);
  loanForms = loanForms.filter(x => x.id !== f.id);
  persistAll();
  if (typeof renderSidebarModules === 'function') renderSidebarModules();
  if (typeof renderGcFormList === 'function') renderGcFormList();
};
LedgerFeatures.loanForms.renderLoanPlansTable = /* LOAN FORM */
function () {
  const tb = document.getElementById('loanPlansTbody');
  if (!tb) return;
  tb.innerHTML = LOAN_PLANS.map((p, i) => `<tr tabindex="${(()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfBorrowerName'))==null?void 0:_document$getElementB.disabled;})() ? -1 : 0}" data-plan-idx="${i}" data-aym-click="1d942391" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}"><td>₹${(Number(p.amount) || 0).toLocaleString('en-IN')}</td><td>₹${(Number(p.fileCharge) || 0).toLocaleString('en-IN')}</td><td>${Number(p.installments) || 0}</td><td>₹${(Number(p.installmentAmount) || 0).toLocaleString('en-IN')}</td><td>${Number(p.lastAmount) > 0 ? '₹' + Number(p.lastAmount).toLocaleString('en-IN') : '---'}</td><td>${esc(p.land || '---')}</td></tr>`).join('');
  const mobilePicker = document.getElementById('loanPlanMobileSelect');
  if (mobilePicker) {
    const placeholder = mobilePicker.options.length ? mobilePicker.options[0].outerHTML : '<option value="">-- લોન રકમ પસંદ કરો --</option>';
    mobilePicker.innerHTML = placeholder + LOAN_PLANS.map((p, i) => `<option value="${i}">₹${(Number(p.amount) || 0).toLocaleString('en-IN')} · ${Number(p.installments) || 0} × ₹${(Number(p.installmentAmount) || 0).toLocaleString('en-IN')}</option>`).join('');
    mobilePicker.value = selectedLoanPlanIdx >= 0 && selectedLoanPlanIdx < LOAN_PLANS.length ? String(selectedLoanPlanIdx) : '';
  }
};
LedgerFeatures.loanForms.selectLoanPlan = function (i) {
  if (!canFillLoanForm() || (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfBorrowerName'))==null?void 0:_document$getElementB.disabled;})()) return;
  if (i < 0 || i >= LOAN_PLANS.length) return;
  selectedLoanPlanIdx = i;
  document.querySelectorAll('#loanPlansTbody tr').forEach((tr, idx) => tr.classList.toggle('selected', idx === i));
  const mobilePicker = document.getElementById('loanPlanMobileSelect');
  if (mobilePicker) mobilePicker.value = String(i);
  const p = LOAN_PLANS[i];
  document.getElementById('lfFileFee').value = p.fileCharge;
  if (loanFormGuarantorCount < 1) renderGuarantorSlots(1);
  updateLoanDeclaration();
  const sumEl = document.getElementById('lfSelectedPlanSummary');
  if (sumEl) {
    sumEl.classList.add('show');
    sumEl.innerHTML = `<i class="fas fa-check-circle loan-selected-plan-icon"></i> પસંદ કરેલી લોન: <b class="loan-selected-plan-amount">₹${(Number(p.amount) || 0).toLocaleString('en-IN')}</b> · ફાઇલ ચાર્જ: <b class="loan-selected-plan-fee">₹${(Number(p.fileCharge) || 0).toLocaleString('en-IN')}</b> · <b>${Number(p.installments) || 0}</b> હપ્તા × <b>₹${(Number(p.installmentAmount) || 0).toLocaleString('en-IN')}</b>${Number(p.lastAmount) > 0 ? ' · છેલ્લો: <b>₹' + Number(p.lastAmount).toLocaleString('en-IN') + '</b>' : ''}`;
  }
};
LedgerFeatures.loanForms.updateLoanDeclaration = function () {
  const name = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfBorrowerName'))==null?void 0:_document$getElementB.value;})() || '.................';
  const plan = selectedLoanPlanIdx >= 0 && selectedLoanPlanIdx < LOAN_PLANS.length ? LOAN_PLANS[selectedLoanPlanIdx] : null;
  const amt = plan ? '₹' + (Number(plan.amount) || 0).toLocaleString('en-IN') : '.......................';
  const inst = plan ? Number(plan.installments) || 0 : '...........';
  const instAmt = plan ? '₹' + (Number(plan.installmentAmount) || 0).toLocaleString('en-IN') : '.......................';
  const lastAmt = plan && Number(plan.lastAmount) > 0 ? '₹' + Number(plan.lastAmount).toLocaleString('en-IN') : plan ? '---' : '.......................';
  const g1Name = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG1Name'))==null?void 0:_document$getElementB.value.trim();})() || '.......................';
  const g2Name = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG2Name'))==null?void 0:_document$getElementB.value.trim();})() || '.......................';
  const set = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };
  set('lfDecName', name);
  set('lfDecAmount', amt);
  set('lfDecInstallments', inst);
  set('lfDecInstAmt', instAmt);
  set('lfDecLastAmt', lastAmt);
  set('lfGDecG1Name', g1Name);
  set('lfGDecG2Name', g2Name);
  set('lfGDecName', name);
  set('lfGDecAmount', amt);
  set('lfGDecInst', inst);
};
LedgerFeatures.loanForms.renderLoanTermsList = function () {
  const ol = document.getElementById('lfTermsList');
  if (!ol) return;
  ol.innerHTML = LOAN_TERMS.length ? LOAN_TERMS.map(t => `<li>${esc(t)}</li>`).join('') : '<li class="loan-terms-empty">કોઈ શરત નથી.</li>';
};
LedgerFeatures.loanForms.toggleLoanTerms = function (force) {
  const body = document.getElementById('lfTermsBody');
  const toggle = document.getElementById('lfTermsToggle');
  if (!body) return;
  const show = typeof force === 'boolean' ? force : !body.classList.contains('show');
  body.classList.toggle('show', show);
  if (toggle) toggle.classList.toggle('open', show);
};
/* Step 7 (B10): persistent never-reused counter (the key the fixpack used),
   so a deleted form number is never reissued on this device. */
LedgerFeatures.loanForms.nextLoanComNo = function () {
  let n = 0;
  try { n = parseInt(localStorage.getItem('fm_loan_com_seq_v1') || '0', 10) || 0; } catch (e) {}
  const nums = loanForms.map(f => parseInt(String(f.comNo).replace(/\D/g, '')) || 0);
  const max = nums.length ? Math.max(...nums) : 0;
  n = Math.max(n, max) + 1;
  try { localStorage.setItem('fm_loan_com_seq_v1', String(n)); } catch (e) {}
  return 'AYM-' + String(n).padStart(4, '0');
};
LedgerFeatures.loanForms.startNewLoanForm = function () {
  if (!canFillLoanForm()) return showToast('🔒');
  try { LedgerFeatures.loanForms.renderLoanStageStrip({ status: 'draft' }); } catch (_) {}
  if (isParty() || isViewer()) {
    const pid = getCurrentPartyId();
    if (pid && isPartyCurrentGuarantor(pid)) return showToast('⚠️ તમે ચાલુ લોનમાં જામીનદાર છો, નવી લોન માટે ફોર્મ ભરી શકાતું નથી');
  }
  editingLoanForm = {
    id: uid(),
    comNo: nextLoanComNo(),
    date: todayStr(),
    fileFee: 0,
    chequeNo: '',
    passDate: '',
    borrowerName: '',
    guardianName: '',
    address: '',
    borrowerMobile: '',
    guardianMobile: '',
    occupation: '',
    reason: '',
    photo: null,
    planIdx: -1,
    amount: 0,
    installments: 0,
    installmentAmount: 0,
    lastAmount: 0,
    fileCharge: 0,
    guarantorsCount: 1,
    land: '',
    guarantors: [],
    status: 'draft',
    termsAccepted: false,
    submittedBy: currentSession.userId,
    submittedByName: currentSession.name,
    submittedAt: new Date().toISOString(),
    acceptedBy: null,
    acceptedAt: null,
    reviewNote: ''
  };
  if (isParty() || isViewer()) {
    const pid = getCurrentPartyId();
    const p = getParty(pid);
    if (p) {
      /* પાર્ટીની પ્રોફાઇલમાંની માહિતી ફોર્મમાં આપોઆપ ભરાય —
 નામ, મોબાઇલ, વાલી(પિતા)નું નામ, વાલીનો મોબાઇલ, સરનામું, વ્યવસાય */
      editingLoanForm.borrowerName = p.name || '';
      editingLoanForm.borrowerMobile = p.mobile || '';
      editingLoanForm.guardianName = p.fatherName || p.guardianName || '';
      editingLoanForm.guardianMobile = p.guardianMobile || '';
      editingLoanForm.address = p.address || '';
      editingLoanForm.occupation = p.occupation || '';
    }
  }
  selectedLoanPlanIdx = -1;
  loadLoanFormIntoUI(editingLoanForm);
  /* પ્રોફાઇલમાં વાલીની માહિતી ખાલી હોય તો પાર્ટીને કહો કે ત્યાં ભરે */
  try {
    var _gn = document.getElementById('lfGuardianName');
    var _hint = document.getElementById('lfGuardianHint');
    if (_hint) _hint.remove();
    if (_gn && !String(_gn.value || '').trim() && (isParty() || isViewer())) {
      var h = document.createElement('div');
      h.id = 'lfGuardianHint';
      h.className = 'aym-loan-guardian-hint';
      h.innerHTML = '⚠️ તમારી પ્રોફાઇલમાં વાલીનું નામ નથી — <b>મારી પ્રોફાઇલ</b> માં ભરી દો, પછી આ ફોર્મમાં આપોઆપ આવશે.';
      _gn.parentNode.appendChild(h);
    }
  } catch (e) {}
  document.getElementById('loanFormListView').classList.add('is-hidden');
  document.getElementById('loanFormEditorView').classList.remove('is-hidden');
  document.getElementById('loanFormEditorTitle').textContent = 'નવું લોન અરજી ફોર્મ';
  document.getElementById('btnLoanSaveDraft').classList.remove('is-hidden');
  document.getElementById('btnLoanSubmit').classList.remove('is-hidden');
  document.getElementById('btnLoanDelete').classList.add('is-hidden');
  document.getElementById('btnLoanAccept').classList.add('is-hidden');
  document.getElementById('btnLoanReject').classList.add('is-hidden');
  /* નવા (ખાલી) ફોર્મ પર પ્રિન્ટનો વિકલ્પ નહીં — સબમિટ પછી જ દેખાય */
  var _pb = document.getElementById('btnLoanPrint');
  if (_pb) _pb.classList.add('is-hidden');
  document.getElementById('loanFormReadonlyBanner').classList.add('is-hidden');
  setLoanFormReadonly(false);
  renderLoanPlansTable();
  renderGuarantorSlots(1);
  renderLoanTermsList();
  updateLoanDeclaration();
  /* v1.2.167 — a new form must not inherit the last Party's signature */
  var _sigBox = document.querySelector('#lfApplicantDeclarationSection .loan-sign-box');
  if (_sigBox) _sigBox.textContent = 'લોન લેનારની સહી';
  applyLogo();
};
LedgerFeatures.loanForms.loadLoanFormIntoUI = function (f) {
  const set = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.value = v == null ? '' : v;
  };
  set('lfComNo', f.comNo);
  set('lfDate', f.date);
  set('lfFileFee', f.fileFee);
  set('lfChequeNo', f.chequeNo);
  const pdEl = document.getElementById('lfPassDate');
  if (pdEl) pdEl.value = f.passDate || '';
  set('lfBorrowerName', f.borrowerName);
  set('lfGuardianName', f.guardianName);
  set('lfAddress', f.address);
  set('lfBorrowerMobile', f.borrowerMobile);
  set('lfGuardianMobile', f.guardianMobile);
  set('lfOccupation', f.occupation);
  set('lfReason', f.reason);
  const box = document.getElementById('lfPhotoBox');
  if (box) {
    if (isSafeLogoData(f.photo)) box.innerHTML = `<img src="${f.photo}" alt="Photo">`;else box.innerHTML = '<i class="fas fa-camera loan-photo-placeholder-icon"></i><span>ફોટો અહીં અપલોડ કરો<br>(Click to upload)</span>';
  }
  /* v1.2.167 — the signature the Party drew on the phone, drawn again here as
     the same strokes, so the Admin reads and prints the form with it on it */
  const signBox = document.querySelector('#lfApplicantDeclarationSection .loan-sign-box');
  if (signBox) {
    const sigSvg = (typeof window.aymprSignatureSvg === 'function' && f.signature) ? window.aymprSignatureSvg(f.signature) : '';
    signBox.innerHTML = '<span class="lf-sign-cap">લોન લેનારની સહી</span>' + (sigSvg || '');
    /* the strokes belong to the form being loaded, so the editor is told about them
       before the box is repainted — otherwise a saved signature vanished on load */
    try { if (editingLoanForm && f.signature && !editingLoanForm.signature) editingLoanForm.signature = f.signature; } catch (_) {}
    /* the Party's own screen keeps the way to sign (again) after a form is loaded */
    try { if (isParty() && typeof window.aymprPaintSignBox === 'function') window.aymprPaintSignBox(); } catch (_) {}
  }
  selectedLoanPlanIdx = sanitizePlanIdx(f.planIdx);
  document.querySelectorAll('#loanPlansTbody tr').forEach((tr, idx) => tr.classList.toggle('selected', idx === selectedLoanPlanIdx));
  const mobilePicker = document.getElementById('loanPlanMobileSelect');
  if (mobilePicker) mobilePicker.value = selectedLoanPlanIdx >= 0 ? String(selectedLoanPlanIdx) : '';
  const gcCount = f.guarantors && f.guarantors.length ? Math.max(1, f.guarantors.length) : 1;
  renderGuarantorSlots(gcCount);
  (f.guarantors || []).forEach((g, i) => {
    const n = document.getElementById('lfG' + (i + 1) + 'Name');
    if (n) n.value = g.name || '';
    const m = document.getElementById('lfG' + (i + 1) + 'Mobile');
    if (m) m.value = g.mobile || '';
    const a = document.getElementById('lfG' + (i + 1) + 'Address');
    if (a) a.value = g.address || '';
  });
  updateLoanDeclaration();
  const sumEl = document.getElementById('lfSelectedPlanSummary');
  if (sumEl) {
    if (selectedLoanPlanIdx >= 0) {
      const p = LOAN_PLANS[selectedLoanPlanIdx];
      sumEl.classList.add('show');
      sumEl.innerHTML = `<i class="fas fa-check-circle loan-selected-plan-icon"></i> પસંદ કરેલી લોન: <b class="loan-selected-plan-amount">₹${(Number(p.amount) || 0).toLocaleString('en-IN')}</b> · ફાઇલ ચાર્જ: <b class="loan-selected-plan-fee">₹${(Number(p.fileCharge) || 0).toLocaleString('en-IN')}</b> · <b>${Number(p.installments) || 0}</b> હપ્તા × <b>₹${(Number(p.installmentAmount) || 0).toLocaleString('en-IN')}</b>${Number(p.lastAmount) > 0 ? ' · છેલ્લો: <b>₹' + Number(p.lastAmount).toLocaleString('en-IN') + '</b>' : ''}`;
    } else {
      sumEl.classList.remove('show');
      sumEl.innerHTML = '';
    }
  }
  const termsChk = document.getElementById('lfTermsAccept');
  if (termsChk) {
    const termAccepted = f.status && f.status !== 'draft' ? true : !!f.termsAccepted;
    termsChk.checked = termAccepted;
  }
  if (typeof window.toggleLoanTerms === 'function') window.toggleLoanTerms(false);
  renderLoanTermsList();
  renderAvailableGuarantorsView();
  try { LedgerFeatures.loanForms.renderLoanStageStrip(f); } catch (_) {}
};
LedgerFeatures.loanForms.setLoanFormReadonly = function (ro) {
  document.querySelectorAll('#loanFormPaper input, #loanFormPaper select, #loanFormPaper textarea').forEach(el => {
    if (el.id === 'lfFileFee') {
      el.readOnly = true;
      return;
    }
    if (el.id === 'availGcSearch') { el.disabled = false; return; }
    el.disabled = ro;
  });
  document.querySelectorAll('#loanPlansTbody tr').forEach(tr => { tr.classList.toggle('is-readonly', ro); tr.tabIndex = ro ? -1 : 0; });
  const pb = document.getElementById('lfPhotoBox');
  if (pb) { pb.classList.toggle('is-readonly', ro); pb.tabIndex = ro ? -1 : 0; pb.setAttribute('aria-disabled', ro ? 'true' : 'false'); }
  const tc = document.getElementById('lfTermsAccept');
  if (tc) tc.disabled = ro;
  renderAvailableGuarantorsView();
};
LedgerFeatures.loanForms.collectLoanFormFromUI = function () {
  const get = id => (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById(id))==null?void 0:_document$getElementB.value;})() || '';
  const f = editingLoanForm ? JSON.parse(JSON.stringify(editingLoanForm)) : {
    id: uid()
  };
  f.comNo = get('lfComNo');
  f.date = get('lfDate');
  f.chequeNo = get('lfChequeNo');
  f.passDate = get('lfPassDate');
  f.borrowerName = get('lfBorrowerName');
  f.guardianName = get('lfGuardianName');
  f.address = get('lfAddress');
  f.borrowerMobile = get('lfBorrowerMobile');
  f.guardianMobile = get('lfGuardianMobile');
  f.occupation = get('lfOccupation');
  f.reason = get('lfReason');
  const plan = selectedLoanPlanIdx >= 0 && selectedLoanPlanIdx < LOAN_PLANS.length ? LOAN_PLANS[selectedLoanPlanIdx] : null;
  f.planIdx = selectedLoanPlanIdx;
  f.slabId = plan ? (plan.slabId || f.slabId || '') : (f.slabId || '');
  if (plan) f.planSnapshot = Object.assign({}, plan);
  f.amount = plan ? plan.amount : 0;
  f.fileCharge = plan ? plan.fileCharge : 0;
  f.fileFee = plan ? plan.fileCharge : 0;
  f.installments = plan ? plan.installments : 0;
  f.installmentAmount = plan ? plan.installmentAmount : 0;
  f.lastAmount = plan ? plan.lastAmount : 0;
  f.guarantorsCount = loanFormGuarantorCount;
  f.land = plan ? plan.land : '';
  f.guarantors = [];
  for (let i = 1; i <= loanFormGuarantorCount; i++) {
    f.guarantors.push({
      name: (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG'+i+'Name'))==null?void 0:_document$getElementB.value;})() || '',
      mobile: (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG'+i+'Mobile'))==null?void 0:_document$getElementB.value;})() || '',
      address: (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG'+i+'Address'))==null?void 0:_document$getElementB.value;})() || ''
    });
  }
  const tc = document.getElementById('lfTermsAccept');
  if (tc) f.termsAccepted = !!tc.checked;
  return f;
};
LedgerFeatures.loanForms.saveLoanFormDraft = function () {
  if (!canFillLoanForm() || !editingLoanForm) return;
  const saved = loanForms.find(x => x.id === editingLoanForm.id);
  if (aymIsVoidedLoanForm(saved || editingLoanForm)) return showToast('⚠️ આ લોન ઉપલબ્ધ નથી');
  if ((saved && saved.status !== 'draft') || editingLoanForm.status !== 'draft') return showToast('⚠️ ફક્ત ડ્રાફ્ટ જ ડ્રાફ્ટ તરીકે સેવ કરી શકાય');
  if (!isAdmin() && saved && !LedgerFeatures.loanForms.isOwnedLoanForm(saved)) return showToast('🔒');
  const f = collectLoanFormFromUI();
  if (!f.borrowerName.trim()) return showToast('⚠️ નામ જરૂરી');
  if (!isAdmin()) {
    const owner = getParty(getCurrentPartyId());
    if (!owner || f.borrowerName.trim().toLowerCase() !== String(owner.name || '').trim().toLowerCase()) return showToast('⚠️ અરજીમાં તમારું નોંધાયેલ નામ જ રાખો');
    f.partyId = owner.id;
  }
  f.status = 'draft';
  f.updatedAt = new Date().toISOString();
  try { var _pb2 = document.getElementById('btnLoanPrint'); if (_pb2) _pb2.classList.remove('is-hidden'); } catch (e) {}
  const idx = loanForms.findIndex(x => x.id === f.id);
  if (idx >= 0) loanForms[idx] = f;else loanForms.push(f);
  editingLoanForm = f;
  persistAll();
  showToast('💾 ડ્રાફ્ટ સેવ થયો');
  renderLoanFormsList();
};
LedgerFeatures.loanForms.submitLoanForm = function () {
  /* A Cloud Party's page only shows the Admin's ledger: a save here would be
     overwritten by the next pull and the Admin would never receive the form.
     The application therefore goes to the reviewed online inbox instead. */
  if (typeof window.aymprIsCloudParty === 'function' && window.aymprIsCloudParty() &&
      typeof window.aymprDeliverPartyForm === 'function' && typeof window.aymprSendLoanApplication === 'function') {
    window.aymprDeliverPartyForm(window.aymprSendLoanApplication).catch(function () {});
    return;
  }
  if ((!canFillLoanForm() && !isAdmin()) || !editingLoanForm) return showToast('🔒');
  const saved = loanForms.find(x => x.id === editingLoanForm.id);
  if (aymIsVoidedLoanForm(saved || editingLoanForm)) return showToast('⚠️ આ લોન ઉપલબ્ધ નથી');
  if (saved && saved.status !== editingLoanForm.status) return showToast('⚠️ અરજીની સ્થિતિ બદલાઈ છે — ફરી ખોલો');
  if (!isAdmin() && saved && (!LedgerFeatures.loanForms.isOwnedLoanForm(saved) || saved.status === 'accepted')) return showToast('🔒');
  const f = collectLoanFormFromUI();
  if (!isAdmin()) {
    const owner = getParty(getCurrentPartyId());
    if (!owner || String(f.borrowerName || '').trim().toLowerCase() !== String(owner.name || '').trim().toLowerCase()) return showToast('⚠️ અરજીમાં તમારું નોંધાયેલ નામ જ રાખો');
    f.partyId = owner.id;
  }
  if (!isAdmin()) {
    if (!f.termsAccepted) return showToast('⚠️ શરતો વાંચીને ✓ કરો');
  } else {
    f.termsAccepted = true;
  }
  if (!f.borrowerName.trim()) return showToast('⚠️ નામ જરૂરી');
  if (!f.date) return showToast('⚠️ તારીખ');
  if (f.planIdx < 0 || f.planIdx >= LOAN_PLANS.length) return showToast('⚠️ લોન સ્લેબ પસંદ કરો');
  if (!f.amount || f.amount <= 0) return showToast('⚠️ લોન રકમ જરૂરી');
  if (f.guarantorsCount > 0) {
    for (let i = 0; i < f.guarantorsCount; i++) {
      if (!f.guarantors[i] || !f.guarantors[i].name.trim()) return showToast('⚠️ જામીનદાર નં. ' + (i + 1));
    }
  }
  const borrowerPartyForVal = findParty(f.borrowerName);
  const borrowerIdForVal = borrowerPartyForVal ? borrowerPartyForVal.id : null;
  const seenNames = new Set();
  for (let i = 0; i < f.guarantorsCount; i++) {
    const g = f.guarantors[i];
    if (!g || !g.name) continue;
    const gname = g.name.trim().toLowerCase();
    if (seenNames.has(gname)) return showToast(`⚠️ જામીનદાર નં. ${i + 1}: એક જ નામ બે વાર`);
    seenNames.add(gname);
    const gp = findParty(g.name);
    if (!gp) continue;
    if (borrowerIdForVal && gp.id === borrowerIdForVal) return showToast(`⚠️ જામીનદાર નં. ${i + 1}: લોન લેનાર જામીન ન બની શકે`);
    const check = isPartyAvailableAsGuarantor(gp.id, null, null, borrowerIdForVal);
    if (!check.available) return showToast(`⚠️ જામીનદાર નં. ${i + 1}: ${check.reason}`);
  }
  let partyId = !isAdmin() ? getCurrentPartyId() : (findParty(f.borrowerName) || {}).id;
  if (!partyId) {
    const np = {
      id: uid(),
      name: window.aymCapitalName(f.borrowerName),
      mobile: f.borrowerMobile || ''
    };
    parties.push(np);
    partyId = np.id;
    persistAll();
    populatePartyList();
  }
  f.partyId = partyId;
  const prevStatus = f.status || 'draft';
  const wasDraft = prevStatus === 'draft';
  const wasAccepted = prevStatus === 'accepted';
  if (!wasAccepted) {
    f.status = 'pending';
    f.submittedAt = new Date().toISOString();
    f.submittedBy = f.submittedBy || (currentSession ? currentSession.userId : '');
    f.submittedByName = f.submittedByName || (currentSession ? currentSession.name : '');
  }
  if (!wasAccepted) {
    /* Step 7: no ledger entry before booking — an application is not money.
       A stale Pending entry left by older data is removed instead. */
    if (f.entryId) {
      const staleIdx = entries.findIndex(e => e.id === f.entryId && /Pending/i.test(String((e && e.remarks) || '')));
      if (staleIdx >= 0) entries.splice(staleIdx, 1);
      f.entryId = null;
    }
  } else if (f.moduleRecordId) {
    const rec = moduleRecords.find(r => r.id === f.moduleRecordId);
    if (rec) {
      const paid = getRecordPrincipalPaid(rec);
      if (f.amount < paid) return showToast('⚠️ રકમ ₹' + fmtAmt(paid) + ' (ચૂકવેલ) થી ઓછી ન હોઈ શકે');
      rec.amount = f.amount;
      rec.loanDate = getRecordLoanDate(rec);
      rec.partyId = partyId;
      rec.totalInstallments = f.installments;
      rec.installmentAmount = f.installmentAmount;
      rec.lastInstallmentAmount = f.lastAmount;
      rec.remarks = 'લોન ફોર્મ ' + f.comNo + (f.reason ? ' — ' + f.reason : '');
      const dates = getRecordDates(rec);
      rec.instStartDate = dates.first;
      rec.instEndDate = dates.last;
      rec.penaltyPercent = loanPenaltyPct(rec);
      if (rec.expenseEntryId) {
        const ee = entries.find(e => e.id === rec.expenseEntryId);
        if (ee) {
          ee.date = rec.loanDate;
          ee.partyId = partyId;
          ee.amount = f.amount;
          ee.voucherNo = f.comNo;
          ee.remarks = '🏦 લોન ફોર્મ ' + f.comNo + ' · ' + rec.totalInstallments + ' હપ્તા × ₹' + fmtAmt(rec.installmentAmount) + ' · ✅ Accepted';
        }
      }
    }
  }
  const _lfIdx = loanForms.findIndex(x => x.id === f.id);
  if (_lfIdx >= 0) loanForms[_lfIdx] = f;else loanForms.push(f);
  persistAll();
  editingLoanForm = f;
  showToast(wasAccepted ? '✅ Loan form updated' : wasDraft ? '✅ Submitted · Pending' : '✅ Updated · Pending');
  loadLoanFormIntoUI(f);
  /* સબમિટ પછી તરત પ્રિન્ટનો વિકલ્પ */
  try {
    var _pbtn = document.getElementById('btnLoanPrint');
    if (_pbtn) _pbtn.classList.remove('is-hidden');
    if (!wasAccepted) setTimeout(function () {
      try { if (confirm('✅ ફોર્મ સબમિટ થઈ ગયું.\n\nહવે આ લોન અરજી પ્રિન્ટ કરવી છે?')) printLedger('loan-form'); } catch (e) {}
    }, 400);
  } catch (e) {}
  document.getElementById('btnLoanSaveDraft').classList.add('is-hidden');
  document.getElementById('btnLoanSubmit').classList.add('is-hidden');
  document.getElementById('btnLoanDelete').classList.add('is-hidden');
  setLoanFormReadonly(!isAdmin());
  if (isAdmin()) {
    document.getElementById('btnLoanSubmit').classList.remove('is-hidden');
    document.getElementById('btnLoanDelete').classList.remove('is-hidden');
    if (f.status === 'pending') {
      document.getElementById('btnLoanAccept').classList.remove('is-hidden');
      document.getElementById('btnLoanReject').classList.remove('is-hidden');
    }
  }
  refreshLoanFormReadonlyBanner();
  renderLoanFormsList();
  if (typeof refreshEntryViews === 'function') refreshEntryViews();
  if (wasAccepted && typeof renderCustomModuleTable === 'function') renderCustomModuleTable();
  if (typeof updateUserBadge === 'function') updateUserBadge();
  if (typeof renderSidebarModules === 'function') renderSidebarModules();
  if (typeof updateLoanFormBadge === 'function') updateLoanFormBadge();
};
LedgerFeatures.loanForms.acceptLoanForm = function () {
  if (!canApproveLoanForm(editingLoanForm)) return showToast('🔒');
  if (!editingLoanForm || editingLoanForm.status !== 'pending') return showToast('⚠️ Pending ફોર્મ');
  const info = document.getElementById('loanAcceptInfo');
  const totalInst = parseInt(editingLoanForm.installments) || 0;
  const instAmt = parseFloat(editingLoanForm.installmentAmount) || 0;
  const amt = parseFloat(editingLoanForm.amount) || 0;
  if (info) {
    info.innerHTML = `<div class="loan-accept-info__borrower">${esc(editingLoanForm.borrowerName || '—')} · ફોર્મ ${esc(editingLoanForm.comNo || '')}</div><div class="loan-accept-info__details"><span>લોન: <b class="loan-accept-info__amount">₹${fmtAmt(amt)}</b></span><span>હપ્તા: <b>${totalInst}</b></span><span>રકમ: <b>₹${fmtAmt(instAmt)}</b></span></div>`;
  }
  const startEl = document.getElementById('loanAcceptStartDate');
  if (startEl) startEl.value = editingLoanForm.passDate || editingLoanForm.date || todayStr();
  const penEl = document.getElementById('loanAcceptPenalty');
  if (penEl) penEl.value = loanPenaltyPct(editingLoanForm);
  recalcLoanAcceptDates();
  document.getElementById('loanAcceptModal').classList.remove('is-hidden');
};
LedgerFeatures.loanForms.closeLoanAcceptModal = function () {
  document.getElementById('loanAcceptModal').classList.add('is-hidden');
};
LedgerFeatures.loanForms.recalcLoanAcceptDates = function () {
  const date = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('loanAcceptStartDate'))==null?void 0:_document$getElementB.value;})();
  const count = Number(editingLoanForm==null?void 0:editingLoanForm.installments);
  const dates = getInstallmentDates(date, count);
  document.getElementById('loanAcceptEndDate').value = dates.last;
  const prev = document.getElementById('loanAcceptSchedulePreview');
  if (!prev) return;
  if (!dates.first) {
    prev.textContent = 'લોનની તારીખ અને હપ્તાની સંખ્યા તપાસો';
    return;
  }
  var _lc = (typeof LOAN_CFG !== 'undefined') ? LOAN_CFG : {};
  var _dd = Number(_lc.dueDay) || 10, _ad = Number(_lc.assessDay) || 11, _pp = loanPenaltyPct(editingLoanForm);
  prev.innerHTML = `<div class="loan-accept-schedule-title">📅 હપ્તા પત્રક</div><div>• કુલ <b>${count}</b> હપ્તા</div><div>• પહેલો: <b>${fmtDate(dates.first)}</b></div><div>• છેલ્લો: <b>${fmtDate(dates.last)}</b></div><div>• દર મહિનાની <b>${_dd} તારીખે</b> હપ્તો</div><div class="loan-accept-schedule-penalty">⚠️ ${_ad}મીથી દરેક અધૂરા હપ્તા પર ${_pp}% દંડ. અંતે ઉમેરાયેલ હપ્તો પણ ચૂકે તો ફરી મૂળ આખા હપ્તાના ${_pp}% દંડ.</div>`;
};
/* The acceptance itself, as a function of a form and a start date. The modal, the
   one-tap posting of an approved cloud application, and anything added later all
   come through here, so a loan reaches the ledger exactly one way: one module
   record, one expense entry, one instalment plan. */
/* Step 4 (loan redesign): helpers shared by every booking door — the manual
   loan form, one-tap cloud apply and the direct entry-form loan. The rule
   snapshot freezes the rules a loan was born under (D5: new rules apply to
   new loans only); penaltyCapMonths still-undecided (D2) keeps today's
   semantics per loan: 0 in cfg means unlimited for that loan. */
window.aymLoanRuleSnapshot = function () {
  return {
    engineVersion: 2,
    penaltyBase: (typeof LOAN_CFG !== 'undefined' && LOAN_CFG && LOAN_CFG.penaltyBase === 'remaining') ? 'remaining' : 'full', /* D1 decided: full installment */
    penaltyPercent: Number(loanPenaltyPct()) || 0,
    dueDay: Number(LOAN_CFG.dueDay) || 10,
    cutoffDay: Number(LOAN_CFG.cutoffDay) || 15,
    assessDay: Number(LOAN_CFG.assessDay) || 11,
    graceDays: Number(LOAN_CFG.graceDays) || 0,
    penaltyCapAttempts: (Number(LOAN_CFG.penaltyCapMonths) > 0 ? Number(LOAN_CFG.penaltyCapMonths) : null),
    cfgVersion: Number(LOAN_CFG.cfgVersion) || 0
  };
};
window.aymLoanIsActiveRecord = function (rec) {
  if (!rec || rec.voided === true || rec.voided === 'true' || String(rec.status || '').toLowerCase() === 'void' || (typeof aymIsVoidedLoanRecord === 'function' && aymIsVoidedLoanRecord(rec)) || (typeof window.aymLoanTombstoneIds === 'function' && (window.aymLoanTombstoneIds('record')[rec.id] || window.aymLoanTombstoneIds('form')[rec.loanFormId])) || Number(rec.totalInstallments) <= 0) return false;
  try {
    if (Number(rec.engineVersion) >= 2 && rec.ruleSnapshot && window.AYMLoanEngineV2) {
      var E = window.AYMLoanEngineV2, rs = rec.ruleSnapshot;
      var pays = (rec.payments || []).filter(function (pp) { return !pp.voidedBy; }).map(function (pp) {
        return {
          dateKey: pp.date, amountPaise: loanCents(pp.amount),
          kind: pp.paymentType === 'penalty' ? 'penalty' : undefined,
          penaltyKey: pp.penaltyKey || undefined, targetKey: pp.targetInstallmentKey || undefined
        };
      });
      var waivers = Array.isArray(rec.waivers) ? rec.waivers.map(function (w) { return { amountPaise: loanCents(w.amountPaise / 100) }; }) : [];
      if (!waivers.length && Number(rec.penaltyWaived) > 0) waivers = [{ amountPaise: loanCents(rec.penaltyWaived) }];
      var verdict = E.calcLoan({
        principalPaise: loanCents(rec.amount), installmentAmountPaise: loanCents(rec.installmentAmount),
        installments: Number(rec.totalInstallments), loanDateKey: rec.loanDate || rec.date,
        payments: pays, waivers: waivers
      }, {
        penaltyPercent: (rec.penaltyPercent != null ? Number(rec.penaltyPercent) : Number(rs.penaltyPercent) || 0),
        dueDay: Number(rs.dueDay) || 10, cutoffDay: Number(rs.cutoffDay) || 15,
        assessDay: Number(rs.assessDay) || 11, graceDays: Number(rs.graceDays) || 0,
        penaltyBase: rs.penaltyBase === 'full' ? 'full' : 'remaining',
        penaltyCapAttempts: (rs.penaltyCapAttempts === undefined ? null : rs.penaltyCapAttempts)
      }, todayStr());
      if (verdict && verdict.ok) return verdict.totalDuePaise > 0;
    }
  } catch (e) {}
  return getRecordTotalDue(rec) > 0.005;
};
window.aymLoanActiveRecordFor = function (partyId, excludeRecordId) {
  if (!partyId) return null;
  return moduleRecords.find(function (r) {
    return r.partyId === partyId && r.id !== excludeRecordId && window.aymLoanIsActiveRecord(r);
  }) || null;
};
/* Loan deletion keeps only permanent internal identifiers. Linked data is
   physically removed; payments/waivers still union for surviving records. */
window.aymLoanPruneTombstones = function (arr) {
  if (window.AYMLoanStore) return window.AYMLoanStore.pruneTombstones(arr);
  return (arr || []).slice(); /* Phase D: inline copy retired; store.js always loads first */
};
window.aymLoanTombstone = function (kind, id, entryId) {
  if (!kind || !id) return;
  if (typeof loanTombstones === 'undefined' || !Array.isArray(loanTombstones)) return;
  if (kind === 'application') id = String(id).trim().toLowerCase();
  var exists = loanTombstones.find(function (t) { return t && t.kind === kind && String(t.id) === String(id); });
  if (!exists) { exists = { kind: kind, id: String(id), deletedAt: new Date().toISOString() }; loanTombstones.push(exists); }
  if (kind === 'application' && entryId && !exists.entryId) exists.entryId = String(entryId);
  var kept = window.aymLoanPruneTombstones(loanTombstones);
  loanTombstones.length = 0;
  kept.forEach(function (t) { loanTombstones.push(t); });
};
window.aymLoanTombstoneIds = function (kind) {
  if (window.AYMLoanStore) return window.AYMLoanStore.tombstoneIds((typeof loanTombstones !== 'undefined' && Array.isArray(loanTombstones) ? loanTombstones : []), kind);
  return {}; /* Phase D: inline copy retired; store.js always loads first */
};
window.aymLoanMergeRecords = function (localArr, remoteArr) {
  if (window.AYMLoanStore) return window.AYMLoanStore.mergeRecords(localArr, remoteArr);
  return localArr || []; /* Phase D: inline union retired; store.js always loads first */
};
function aymLoanArray(name) { try { if (name === 'forms') return typeof loanForms !== 'undefined' && Array.isArray(loanForms) ? loanForms : []; if (name === 'records') return typeof moduleRecords !== 'undefined' && Array.isArray(moduleRecords) ? moduleRecords : []; if (name === 'entries') return typeof entries !== 'undefined' && Array.isArray(entries) ? entries : []; } catch (_) {} return []; }
function aymLoanCloudIdentity(value) { var id = String(value || '').trim().toLowerCase(); return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : ''; }
function aymLoanSyncDeletion(payload) {
  if (!payload || !window.AYMPO || typeof window.AYMPO.deleteLoanServer !== 'function') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (typeof isAdmin === 'function' && !isAdmin()) return;
  try {
    Promise.resolve(window.AYMPO.deleteLoanServer(payload)).then(function (res) {
      if (res && res.active && payload.applicationId && typeof loanTombstones !== 'undefined') {
        loanTombstones = loanTombstones.filter(function (t) { return !(t && t.kind === 'application' && String(t.id) === payload.applicationId); });
        if (typeof persistAll === 'function') persistAll();
      }
    }).catch(function () { /* the permanent marker is retried when online */ });
  } catch (_) {}
}
function aymDeleteLoanLinks(kind, item) {
  if (!item) return;
  var forms = aymLoanArray('forms'), records = aymLoanArray('records'), rows = aymLoanArray('entries');
  var f = kind === 'form' ? item : forms.find(function (x) { return x && (x.moduleRecordId === item.id || x.id === item.loanFormId); });
  var r = kind === 'record' ? item : records.find(function (x) { return x && ((f && x.id === f.moduleRecordId) || (f && x.loanFormId === f.id) || (f && f.entryId && x.expenseEntryId === f.entryId)); });
  var e = rows.find(function (x) { return x && ((f && x.id === f.entryId) || (r && x.id === r.expenseEntryId) || (r && x.linkedRecordId === r.id && x.type === 'expense') || (f && x.loanFormId === f.id && x.type === 'expense')); });
  var app = aymLoanCloudIdentity(f && f.cloudFormId) || aymLoanCloudIdentity(r && r.cloudFormId) || aymLoanCloudIdentity(e && e.cloudFormId);
  var fid = f && f.id || r && r.loanFormId || e && e.loanFormId || '', rid = r && r.id || f && f.moduleRecordId || e && e.linkedRecordId || '', eid = e && e.id || f && f.entryId || r && r.expenseEntryId || '';
  window.aymLoanTombstone(kind, item.id);
  if (fid) window.aymLoanTombstone('form', fid);
  if (rid) window.aymLoanTombstone('record', rid);
  if (eid) window.aymLoanTombstone('entry', eid);
  if (app) window.aymLoanTombstone('application', app, eid);
  if (!item.id) { item.voided = true; var list = kind === 'form' ? forms : kind === 'record' ? records : []; var at = list.indexOf(item); if (at >= 0) list.splice(at, 1); }
  if (typeof aymPurgeLocalLoanData === 'function') aymPurgeLocalLoanData();
  else if (window.AYMLoanStore && typeof window.AYMLoanStore.sanitizeLoanData === 'function') {
    var clean = window.AYMLoanStore.sanitizeLoanData({ loanForms: forms, moduleRecords: records, entries: rows, loanTombstones: typeof loanTombstones !== 'undefined' ? loanTombstones : [] });
    if (typeof loanTombstones !== 'undefined') loanTombstones.splice(0, loanTombstones.length, ...clean.loanTombstones);
    forms.splice(0, forms.length, ...clean.loanForms); records.splice(0, records.length, ...clean.moduleRecords); rows.splice(0, rows.length, ...clean.entries);
  }
  if (app && typeof loanTombstones !== 'undefined' && loanTombstones.some(function (t) { return t && t.kind === 'application' && t.id === app; })) aymLoanSyncDeletion({ applicationId: app, formId: fid, recordId: rid, entryId: eid });
  else if (typeof isAdmin === 'function' && isAdmin() && window.AYMPO && typeof window.AYMPO.deleteLoanServer === 'function') aymLoanSyncDeletion({ applicationId: app, formId: fid, recordId: rid, entryId: eid });
  return { applicationId: app, formId: fid, recordId: rid, entryId: eid };
}
window.aymLoanVoidRecord = function (rec) { return aymDeleteLoanLinks('record', rec); };
window.aymLoanVoidForm = function (form) { return aymDeleteLoanLinks('form', form); };
window.aymLoanDeleteForm = function (form) { return aymDeleteLoanLinks('form', form); };
window.aymRetryLoanDeletions = function () {
  if (typeof isAdmin !== 'function' || !isAdmin() || typeof loanTombstones === 'undefined' || !Array.isArray(loanTombstones) || !window.AYMPO || typeof window.AYMPO.deleteLoanServer !== 'function') return;
  loanTombstones.filter(function (t) { return t && t.kind === 'application'; }).forEach(function (t) { aymLoanSyncDeletion({ applicationId: t.id, entryId: t.entryId || '' }); });
};
if (typeof window.addEventListener === 'function') window.addEventListener('online', window.aymRetryLoanDeletions);
window.aymLoanBalanceAfterPaise = function (rec, asOf) {
  try {
    if (rec && Number(rec.engineVersion) >= 2 && rec.ruleSnapshot && window.AYMLoanEngineV2) {
      var E = window.AYMLoanEngineV2, rs = rec.ruleSnapshot;
      var pays = (rec.payments || []).filter(function (pp) { return !pp.voidedBy; }).map(function (pp) {
        return {
          dateKey: pp.date, amountPaise: loanCents(pp.amount),
          kind: pp.paymentType === 'penalty' ? 'penalty' : undefined,
          penaltyKey: pp.penaltyKey || undefined, targetKey: pp.targetInstallmentKey || undefined
        };
      });
      var waivers = Array.isArray(rec.waivers) ? rec.waivers.map(function (w) { return { amountPaise: w.amountPaise != null ? Math.round(Number(w.amountPaise) || 0) : loanCents(w.amount) }; }) : [];
      if (!waivers.length && Number(rec.penaltyWaived) > 0) waivers = [{ amountPaise: loanCents(rec.penaltyWaived) }];
      var verdict = E.calcLoan({
        principalPaise: loanCents(rec.amount), installmentAmountPaise: loanCents(rec.installmentAmount),
        installments: Number(rec.totalInstallments), loanDateKey: rec.loanDate || rec.date,
        payments: pays, waivers: waivers
      }, {
        penaltyPercent: (rec.penaltyPercent != null ? Number(rec.penaltyPercent) : Number(rs.penaltyPercent) || 0),
        dueDay: Number(rs.dueDay) || 10, cutoffDay: Number(rs.cutoffDay) || 15,
        assessDay: Number(rs.assessDay) || 11, graceDays: Number(rs.graceDays) || 0,
        penaltyBase: rs.penaltyBase === 'full' ? 'full' : 'remaining',
        penaltyCapAttempts: (rs.penaltyCapAttempts === undefined ? null : rs.penaltyCapAttempts)
      }, asOf || todayStr());
      if (verdict && verdict.ok) return verdict.totalDuePaise;
    }
  } catch (e) {}
  return loanCents(getRecordTotalDue(rec, asOf || todayStr()));
};
window.aymLoanStampPaymentBalance = function (rec, pay) {
  if (!rec || !pay) return;
  try { pay.balanceAfterPaise = window.aymLoanBalanceAfterPaise(rec, pay.date); } catch (e) {}
};
LedgerFeatures.loanForms.bookLoanForm = function (form, startDate) {
  if (form && form.cloudFormId) return { ok: false, error: 'cloud_required', message: 'આ ઓનલાઇન અરજી માટે ક્લાઉડ જોડાણ જરૂરી છે — એપથી ફરી પ્રયાસ કરો.' };
  var prep = LedgerFeatures.loanForms.prepareLoanBooking(form, startDate);
  if (!prep.ok) return prep;
  return LedgerFeatures.loanForms.commitLoanBooking(prep);
};
var aymLoanBookingFlights = new Map();
function aymLoanCloudId(form){
  var id = String(form && form.cloudFormId || '').trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : '';
}
function aymLoanPartyIds(id){
  return { form: 'party-loan-' + id, record: 'party-loan-record-' + id, entry: 'party-loan-entry-' + id };
}
function aymLoanBookingVoid(x){ return !!(x && (x.voided === true || x.voided === 'true' || x.deleted === true || x.deleted === 'true' || x.isDeleted === true || x.deletedAt || ['void','voided','cancelled','canceled','withdrawn','deleted'].indexOf(String(x.status || '').trim().toLowerCase()) >= 0)); }
/* Phase C (Structure v2): booking is staged — prepareLoanBooking runs every
   guard and builds the record/entry/form objects without touching the
   ledger arrays; commitLoanBooking applies them locally. bookLoanFormAsync
   asks the server to verify and write the same objects atomically first.
   Direct-entry loans (saveModuleRecord door) keep the sync local path. */
LedgerFeatures.loanForms.prepareLoanBooking = function (formIn, startDate) {
  const form = Object.assign({}, formIn);
  const cloudId = aymLoanCloudId(form);
  if (form.cloudFormId && !cloudId) return { ok: false, error: 'invalid_cloud_id', message: 'અરજીની ઓળખ અમાન્ય છે — યાદી તાજી કરીને ફરી પ્રયાસ કરો.' };
  if (cloudId && typeof window.aymprBookedLoanFor === 'function') {
    const known = window.aymprBookedLoanFor(cloudId);
    if (known) return { ok: false, error: 'already', entryId: known.entryId, recordId: known.recordId, formId: known.id, comNo: known.comNo, voided: !!known.voided, message: known.voided ? 'આ અરજીની લોન ડિલીટ થઈ ગઈ છે.' : 'આ અરજી પહેલેથી લેજરમાં નાખેલી છે.' };
  }
  if (!cloudId && form.id && Array.isArray(loanForms)) {
    const known = loanForms.find(function (f) { return f && f.id === form.id && f.status === 'accepted' && f.moduleRecordId && f.entryId; });
    if (known) return { ok: false, error: 'already', entryId: known.entryId, recordId: known.moduleRecordId, formId: known.id, comNo: known.comNo, message: 'આ લોન પહેલેથી લેજરમાં નાખેલી છે.' };
  }
  const dates = getInstallmentDates(startDate, Number(form.installments));
  const endDate = dates.last;
  if (!parseLoanDate(startDate)) return { error: 'date', message: 'લોનની તારીખ પસંદ કરો' };
  if (!endDate) return { error: 'end', message: 'અંતિમ તારીખ મળી નથી' };
  const penPct = loanPenaltyPct(form);
  const principal = loanCents(form.amount),
    installment = loanCents(form.installmentAmount);
  if (!principal || !installment || principal <= (Number(form.installments) - 1) * installment) return { error: 'plan', message: 'હપ્તાની સંખ્યા અને રકમ તપાસો' };
  const loanModule = ensureLoanModule();
  if (!loanModule || !getCat(loanModule.givenCatId) || getCat(loanModule.givenCatId).type !== 'expense' || !getCat(loanModule.recoveryCatId) || getCat(loanModule.recoveryCatId).type !== 'income') {
    return { ok: false, error: 'loan_ledger_required', message: '⚠️ પહેલાં સેટિંગ → Ledger Accounts માં લોન વિભાગ બનાવો અથવા પસંદ કરો અને આપેલ/વસૂલાતની કેટેગરી જોડો.' };
  }
  let partyId = form.partyId || (findParty(form.borrowerName) || {}).id;
  var newParty = null;
  if (!partyId) {
    newParty = {
      id: uid(),
      name: window.aymCapitalName(form.borrowerName),
      mobile: form.borrowerMobile || ''
    };
    partyId = newParty.id;
  }
  form.partyId = partyId;
  /* Step 4 booking-core guards — the same door for the manual form, a cloud
     application and (via the entry reader below) a direct-entry loan. */
  var _slabForGuards = (form.planSnapshot && Number(form.planSnapshot.guarantors)) ? form.planSnapshot : (LOAN_PLANS[form.planIdx] || null);
  var _requiredGuarantors = Number((_slabForGuards && _slabForGuards.guarantors) || (LOAN_CFG && LOAN_CFG.minGuarantors) || 2);
  var _namedGuarantors = (Array.isArray(form.guarantors) ? form.guarantors : []).filter(function (g) { return g && String(g.name || '').trim(); }).length;
  if (Array.isArray(form.guarantors) && _namedGuarantors < _requiredGuarantors) {
    return { error: 'guarantors', message: 'આ સ્લેબ માટે ' + _requiredGuarantors + ' જામીનદાર જરૂરી છે — નામ ભર્યા પછી જ લોન બુક થશે' };
  }
  var _bookingException = null;
  if (Number(LOAN_CFG.oneLoanPerMember || 0) !== 0) {
    var _activeRec = window.aymLoanActiveRecordFor ? window.aymLoanActiveRecordFor(partyId, form.moduleRecordId || '') : null;
    if (_activeRec) {
      if (!isAdmin()) return { error: 'active_loan', message: 'આ સભ્યની ચાલુ લોન બાકી છે — નવી લોન બુક નહીં થાય' };
      var _excReason = prompt('આ સભ્યની ચાલુ લોન બાકી છે. Exception માટે કારણ નોંધો (ફરજિયાત) — ખાલી રાખો તો બુકિંગ રદ થશે:');
      if (!_excReason || !String(_excReason).trim()) return { error: 'active_loan', message: 'ચાલુ લોન હોય તો Exception કારણ જરૂરી છે — બુકિંગ રદ' };
      _bookingException = { reason: String(_excReason).trim(), by: currentSession.userId, byName: currentSession.name || '', at: new Date().toISOString(), supersededRecordId: _activeRec.id };
    }
  }
  var _ruleSnapshot = window.aymLoanRuleSnapshot();
  form.engineVersion = 2;
  form.ruleSnapshot = _ruleSnapshot;
  if (_bookingException) form.bookingException = _bookingException;
  form.status = 'accepted';
  form.acceptedBy = currentSession.userId;
  form.acceptedByName = currentSession.name;
  form.acceptedAt = new Date().toISOString();
  form.updatedAt = form.acceptedAt;
  form.passDate = startDate;
  form.termsAccepted = true;
  const amount = parseFloat(form.amount) || 0;
  const fileCharge = parseFloat(form.fileCharge) || 0;
  const totalInst = parseInt(form.installments) || 0;
  const instAmt = parseFloat(form.installmentAmount) || 0;
  const lastAmt = parseFloat(form.lastAmount) || 0;
  const cloudIds = cloudId ? aymLoanPartyIds(cloudId) : null;
  if (cloudIds && !(form.id && loanForms.some(function (f) { return f && f.id === form.id && aymLoanCloudId(f) === cloudId && f.status !== 'accepted'; }))) form.id = cloudIds.form;
  const recId = form.moduleRecordId || (cloudIds ? cloudIds.record : uid());
  const expEntryId = form.entryId || (cloudIds ? cloudIds.entry : uid());
  const recRemarks = 'લોન ફોર્મ ' + form.comNo + (form.reason ? ' — ' + form.reason : '');
  const expRemarks = '🏦 લોન ફોર્મ ' + form.comNo + ' · ' + totalInst + ' હપ્તા × ₹' + fmtAmt(instAmt) + ' · ✅ Accepted';
  const existingRec = moduleRecords.find(r => r.id === recId);
  var recObj;
  if (existingRec) {
    recObj = Object.assign({}, existingRec, {
      date: startDate,
      amount: amount,
      fileCharge: fileCharge,
      totalInstallments: totalInst,
      installmentAmount: instAmt,
      loanDate: startDate,
      instStartDate: dates.first,
      instEndDate: endDate,
      lastInstallmentAmount: lastAmt,
      penaltyPercent: penPct,
      engineVersion: 2,
      ruleSnapshot: _ruleSnapshot,
      bookingException: _bookingException || null,
      remarks: recRemarks,
      partyId: partyId,
      moduleId: loanModule.id,
      slabId: form.slabId || ''
    });
  } else {
    recObj = ({
      id: recId,
      moduleId: loanModule.id,
      partyId: partyId,
      date: startDate,
      amount: amount,
      remarks: recRemarks,
      payments: [],
      expenseEntryId: expEntryId,
      fileChargeEntryId: null,
      fileCharge: fileCharge,
      totalInstallments: totalInst,
      installmentAmount: instAmt,
      loanDate: startDate,
      instStartDate: dates.first,
      instEndDate: endDate,
      lastInstallmentAmount: lastAmt,
      penaltyPercent: penPct,
      engineVersion: 2,
      ruleSnapshot: _ruleSnapshot,
      bookingException: _bookingException || null,
      slabId: form.slabId || '',
      loanFormId: form.id,
      loanComNo: form.comNo
    });
  }
  const existingEntry = entries.find(e => e.id === expEntryId);
  var entryObj;
  if (existingEntry) {
    entryObj = Object.assign({}, existingEntry, {
      date: startDate,
      partyId: partyId,
      categoryId: loanModule.givenCatId,
      type: 'expense',
      amount: amount,
      voucherNo: form.comNo,
      remarks: expRemarks,
      linkedRecordId: recId,
      linkedType: 'module_given',
      linkedModuleId: loanModule.id,
      loanFormId: form.id,
      loanType: 'application'
    });
  } else {
    entryObj = ({
      id: expEntryId,
      date: startDate,
      partyId: partyId,
      type: 'expense',
      categoryId: loanModule.givenCatId,
      amount: amount,
      accountType: 'cash',
      paymentMode: 'Cash',
      voucherNo: form.comNo,
      remarks: expRemarks,
      linkedRecordId: recId,
      linkedType: 'module_given',
      linkedModuleId: loanModule.id,
      loanFormId: form.id,
      loanType: 'application'
    });
  }
  if (cloudId) { form.cloudFormId = cloudId; recObj.cloudFormId = cloudId; entryObj.cloudFormId = cloudId; }
  form.moduleRecordId = recId;
  form.entryId = expEntryId;
  form.updatedAt = new Date().toISOString();
  return { ok: true, form: form, sourceForm: formIn, rec: recObj, entry: entryObj, newParty: newParty, startDate: startDate, endDate: endDate, amount: amount, recordId: recId, entryId: expEntryId, partyId: partyId };
};
LedgerFeatures.loanForms.commitLoanBooking = function (prep) {
  var form = prep.form;
  const startDate = prep.startDate, endDate = prep.endDate, amount = prep.amount;
  const loanModuleId = prep.rec && prep.rec.moduleId;
  if (prep.newParty && !parties.some(function (p) { return p.id === prep.newParty.id; })) parties.push(prep.newParty);
  var existingRec = moduleRecords.find(r => r.id === prep.recordId);
  if (existingRec) Object.assign(existingRec, prep.rec); else moduleRecords.push(prep.rec);
  var existingEntry = entries.find(e => e.id === prep.entryId);
  if (existingEntry) Object.assign(existingEntry, prep.entry); else entries.push(prep.entry);
  Object.assign(prep.sourceForm, form);
  const idx = loanForms.findIndex(x => x.id === form.id);
  if (idx >= 0) loanForms[idx] = prep.sourceForm; else loanForms.push(prep.sourceForm);
  persistAll();
  try {
    if (typeof window.aymprLoanBooked === 'function' && isAdmin()) {
      window.aymprLoanBooked(prep.partyId, { amount: amount, comNo: form.comNo, date: startDate, name: form.borrowerName, formId: form.cloudFormId || '', entryId: prep.entryId });
    }
  } catch (_) {}
  renderSidebarModules();
  refreshLoanFormReadonlyBanner();
  renderLoanFormsList();
  if (typeof refreshEntryViews === 'function') refreshEntryViews();
  if (typeof renderCustomModuleTable === 'function' && currentModuleId === loanModuleId) renderCustomModuleTable();
  if (isParty() || isViewer()) updatePartyDashboard();
  if (typeof updateUserBadge === 'function') updateUserBadge();
  closeLoanAcceptModal();
  if (typeof updateLoanFormBadge === 'function') updateLoanFormBadge();
  showToast('✅ લોન Accept (' + fmtDate(startDate) + ' → ' + fmtDate(endDate) + ')');
  return { ok: true, recordId: prep.recordId, entryId: prep.entryId, startDate: startDate, endDate: endDate, server: !!prep.serverBooked };
};
/* Phase C server-first door. A cloud application must be booked by the server:
   a failed/offline request can never create a second local loan. Manual forms
   retain their offline fallback. Replays adopt the server's canonical IDs. */
LedgerFeatures.loanForms.bookLoanFormAsync = function (form, startDate) {
  var cloudId = aymLoanCloudId(form);
  if (form && form.cloudFormId && !cloudId) return Promise.resolve({ ok: false, error: 'invalid_cloud_id', message: 'અરજીની ઓળખ અમાન્ય છે — યાદી તાજી કરીને ફરી પ્રયાસ કરો.' });
  var key = cloudId ? 'cloud:' + cloudId : (form && form.id ? 'form:' + form.id : '');
  if (key && aymLoanBookingFlights.has(key)) return aymLoanBookingFlights.get(key);
  var run = async function () {
    var prep = LedgerFeatures.loanForms.prepareLoanBooking(form, startDate);
    if (!prep.ok) return prep;
    var serverApi = (typeof window !== 'undefined' && window.AYMPO && typeof window.AYMPO.bookLoanServer === 'function') ? window.AYMPO.bookLoanServer : null;
    var online = (typeof navigator === 'undefined' || navigator.onLine !== false);
    var unavailable = function () { return { ok: false, error: 'cloud_unavailable', message: 'આ ઓનલાઇન લોન માટે ક્લાઉડ જોડાણ જરૂરી છે — ફરી પ્રયાસ કરો. કોઈ એન્ટ્રી ઉમેરાઈ નથી.' }; };
    if (cloudId && !isAdmin()) return { ok: false, error: 'admin_only', message: '🔒 આ કામ ફક્ત એડમિનનું છે' };
    if (cloudId && (!serverApi || !online)) return unavailable();
    if (serverApi && online && isAdmin()) {
      try {
        var booked = await serverApi({
          partyFormId: cloudId || null,
          clientComNo: prep.form.comNo || '',
          record: prep.rec, entry: prep.entry, form: prep.form,
          exceptionReason: (prep.form.bookingException && prep.form.bookingException.reason) || ''
        });
        if (!booked || booked.ok === false) {
          if (cloudId) return unavailable();
          return LedgerFeatures.loanForms.commitLoanBooking(prep);
        }
        var canonical = { recordId: String(booked.record_id || ''), entryId: String(booked.entry_id || ''), formId: String(booked.form_id || ''), comNo: String(booked.com_no || '') };
        if (cloudId && (booked.voided || booked.deleted)) {
          if (typeof window.aymLoanTombstone === 'function') {
            window.aymLoanTombstone('application', cloudId, canonical.entryId);
            if (canonical.formId) window.aymLoanTombstone('form', canonical.formId);
            if (canonical.recordId) window.aymLoanTombstone('record', canonical.recordId);
            if (canonical.entryId) window.aymLoanTombstone('entry', canonical.entryId);
          } else if (typeof loanTombstones !== 'undefined' && Array.isArray(loanTombstones)) {
            var marker = { kind: 'application', id: cloudId, deletedAt: new Date().toISOString() }; if (canonical.entryId) marker.entryId = canonical.entryId; loanTombstones.push(marker);
            if (canonical.formId) loanTombstones.push({ kind: 'form', id: canonical.formId, deletedAt: marker.deletedAt });
            if (canonical.recordId) loanTombstones.push({ kind: 'record', id: canonical.recordId, deletedAt: marker.deletedAt });
            if (canonical.entryId) loanTombstones.push({ kind: 'entry', id: canonical.entryId, deletedAt: marker.deletedAt });
          }
          if (typeof aymPurgeLocalLoanData === 'function') aymPurgeLocalLoanData();
        }
        if (cloudId && (booked.voided || booked.deleted || (booked.already && (typeof booked.voided !== 'boolean' || booked.snapshot_missing || (canonical.recordId && canonical.recordId !== prep.recordId) || (canonical.entryId && canonical.entryId !== prep.entryId) || (canonical.formId && canonical.formId !== prep.form.id))))) {
          try { if (typeof window.aymPullNow === 'function') await window.aymPullNow(); } catch (_) {}
          return { ok: false, error: 'already', recordId: canonical.recordId, entryId: canonical.entryId, formId: canonical.formId, comNo: canonical.comNo, voided: !!(booked.voided || booked.deleted), snapshotMissing: !!booked.snapshot_missing, message: (booked.voided || booked.deleted) ? 'આ અરજીની લોન ડિલીટ થઈ ગઈ છે — બીજી એન્ટ્રી ઉમેરાઈ નથી.' : 'આ અરજી પહેલેથી લેજરમાં નાખેલી છે — બીજી એન્ટ્રી ઉમેરાઈ નથી.' };
        }
        if (cloudId && (!canonical.recordId || !canonical.entryId || !canonical.formId)) return unavailable();
        var sameIds = (!canonical.recordId || canonical.recordId === prep.recordId) && (!canonical.entryId || canonical.entryId === prep.entryId) && (!canonical.formId || canonical.formId === prep.form.id);
        if (booked.already && cloudId && typeof window.aymprBookedLoanFor === 'function') {
          var knownNow = window.aymprBookedLoanFor(cloudId);
          if (knownNow) return { ok: false, error: 'already', recordId: canonical.recordId || knownNow.recordId, entryId: canonical.entryId || knownNow.entryId, formId: canonical.formId || knownNow.id, comNo: canonical.comNo || knownNow.comNo, voided: !!knownNow.voided, message: knownNow.voided ? 'આ અરજીની લોન ડિલીટ થઈ ગઈ છે — બીજી એન્ટ્રી ઉમેરાઈ નથી.' : 'આ અરજી પહેલેથી લેજરમાં નાખેલી છે — બીજી એન્ટ્રી ઉમેરાઈ નથી.' };
        }
        if (booked.already && !sameIds) return { ok: false, error: 'already', recordId: canonical.recordId, entryId: canonical.entryId, formId: canonical.formId, comNo: canonical.comNo, voided: !!booked.voided, message: 'આ લોન પહેલેથી લેજરમાં નાખેલી છે — બીજી એન્ટ્રી ઉમેરાઈ નથી.' };
        if (cloudId && !sameIds) return unavailable();
        var serverComNo = canonical.comNo;
        if (serverComNo && serverComNo !== prep.form.comNo) {
          var swap = function (obj, field) { if (obj && obj[field] != null) obj[field] = String(obj[field]).split(prep.form.comNo).join(serverComNo); };
          swap(prep.rec, 'remarks'); swap(prep.entry, 'remarks'); swap(prep.entry, 'voucherNo');
          prep.rec.loanComNo = serverComNo; prep.form.comNo = serverComNo;
        }
        prep.serverBooked = true;
        var committed = LedgerFeatures.loanForms.commitLoanBooking(prep);
        if (booked.already) committed.already = true;
        return committed;
      } catch (e) {
        if (e && e.serverRejected) return { ok: false, error: 'server_rejected', message: e.message };
        if (cloudId) return unavailable();
      }
    }
    return LedgerFeatures.loanForms.commitLoanBooking(prep);
  };
  var promise = Promise.resolve().then(run);
  if (key) {
    aymLoanBookingFlights.set(key, promise);
    var clear = function () { if (aymLoanBookingFlights.get(key) === promise) aymLoanBookingFlights.delete(key); };
    promise.then(clear, clear);
  }
  return promise;
};
window.aymBookLoanFormAsync = LedgerFeatures.loanForms.bookLoanFormAsync;
LedgerFeatures.loanForms.confirmLoanAccept = function () {
  if (!canApproveLoanForm(editingLoanForm)) return showToast('🔒');
  if (!editingLoanForm || editingLoanForm.status !== 'pending') {
    closeLoanAcceptModal();
    return showToast('⚠️');
  }
  const startDate = document.getElementById('loanAcceptStartDate').value;
  var penEl = document.getElementById('loanAcceptPenalty');
  if (penEl) editingLoanForm.penaltyPercent = Number(penEl.value);
  return LedgerFeatures.loanForms.bookLoanFormAsync(editingLoanForm, startDate).then(function (out) {
  if (!out.ok) { showToast('⚠️ ' + (out.message || '')); return out; }
  const pdEl = document.getElementById('lfPassDate');
  if (pdEl) pdEl.value = startDate;
  /* Allow the audit, notification, and sync wrappers to finish before clearing
     editingLoanForm, then return every reviewer to the updated application list. */
  setTimeout(function () {
    try { backToLoanFormList(); } catch (_) {}
  }, 300);
  return out;
  });
};
/* One tap from the Admin's forms card: an approved Party application becomes a
   real loan - record, expense entry, instalment plan - with nothing retyped. The
   amount and instalments come from the ledger's own slab for the requested
   amount, which is the choice the loan screen would have offered anyway. */
/* the loan this application already became, if it did: the cloud row can lose its
   "posted" mark on a bad network, and the ledger must still know it was booked */
window.aymprBookedLoanFor = function (cloudFormId) {
  const id = String(cloudFormId || '').trim().toLowerCase();
  if (!id) return null;
  const candidates = loanForms.filter(f => f && String(f.cloudFormId || '').trim().toLowerCase() === id && (f.status === 'accepted' || aymLoanBookingVoid(f))).map(function (f) {
    const rec = moduleRecords.find(r => r && f.moduleRecordId && r.id === f.moduleRecordId) || moduleRecords.find(r => r && f.id && r.loanFormId === f.id) || moduleRecords.find(r => r && f.entryId && r.expenseEntryId === f.entryId);
    const entry = entries.find(e => e && f.entryId && e.id === f.entryId) || entries.find(e => e && rec && rec.expenseEntryId && e.id === rec.expenseEntryId) || entries.find(e => e && rec && rec.id && e.linkedRecordId === rec.id) || entries.find(e => e && f.moduleRecordId && e.linkedRecordId === f.moduleRecordId) || entries.find(e => e && f.id && e.loanFormId === f.id);
    return { form: f, rec: rec, entry: entry, voided: aymLoanBookingVoid(f) || aymLoanBookingVoid(rec) || aymLoanBookingVoid(entry) };
  });
  moduleRecords.forEach(function (r) {
    if (!r || String(r.cloudFormId || '').trim().toLowerCase() !== id || candidates.some(function (x) { return x.rec && x.rec.id === r.id; })) return;
    const f = loanForms.find(function (x) { return x && (x.id === r.loanFormId || x.moduleRecordId === r.id); });
    const e = entries.find(function (x) { return x && (x.id === r.expenseEntryId || x.linkedRecordId === r.id); });
    candidates.push({ form: f, rec: r, entry: e, voided: aymLoanBookingVoid(f) || aymLoanBookingVoid(r) || aymLoanBookingVoid(e) });
  });
  entries.forEach(function (e) {
    if (!e || String(e.cloudFormId || '').trim().toLowerCase() !== id || candidates.some(function (x) { return x.entry && x.entry.id === e.id; })) return;
    const f = loanForms.find(function (x) { return x && (x.id === e.loanFormId || x.entryId === e.id); });
    const r = moduleRecords.find(function (x) { return x && x.id === e.linkedRecordId; });
    candidates.push({ form: f, rec: r, entry: e, voided: aymLoanBookingVoid(f) || aymLoanBookingVoid(r) || aymLoanBookingVoid(e) });
  });
  const strength = function (x) { return Number(!!((x.entry && x.entry.id) || (x.form && x.form.entryId) || (x.rec && x.rec.expenseEntryId))) + Number(!!((x.rec && x.rec.id) || (x.form && x.form.moduleRecordId) || (x.entry && x.entry.linkedRecordId))); };
  candidates.sort(function (a, b) { return Number(a.voided) - Number(b.voided) || strength(b) - strength(a) || String((a.form && (a.form.acceptedAt || a.form.createdAt)) || (a.rec && a.rec.createdAt) || '').localeCompare(String((b.form && (b.form.acceptedAt || b.form.createdAt)) || (b.rec && b.rec.createdAt) || '')); });
  const found = candidates[0];
  var deletion = !found && typeof loanTombstones !== 'undefined' && loanTombstones.find(function (t) { return t && t.kind === 'application' && String(t.id) === id; });
  if (deletion) return { id: '', entryId: deletion.entryId || '', recordId: '', comNo: '', voided: true };
  return found ? { entryId: (found.entry && found.entry.id) || (found.form && found.form.entryId) || (found.rec && found.rec.expenseEntryId) || '', recordId: (found.rec && found.rec.id) || (found.form && found.form.moduleRecordId) || (found.entry && found.entry.linkedRecordId) || '', comNo: (found.rec && (found.rec.loanComNo || found.rec.comNo)) || (found.form && found.form.comNo) || (found.entry && found.entry.voucherNo) || '', id: (found.form && found.form.id) || (found.rec && found.rec.loanFormId) || (found.entry && found.entry.loanFormId) || '', voided: found.voided } : null;
};
LedgerFeatures.loanForms.applyPartyForm = async function (row) {
  try {
    if (!isAdmin()) return { ok: false, error: 'admin_only', message: '🔒 આ કામ ફક્ત એડમિનનું છે' };
    /* v1.2.174 — એક જ દરવાજો: AYMLoanCore.canBook. નકલ, મંજૂરી અને “પહેલેથી બુક”
       ત્રણેય એક જ જગ્યાએ નક્કી થાય, એટલે બીજી કોઈ સ્ક્રીન પોતાનો નિયમ ન બનાવે. */
    const guard = window.AYMLoanCore.canBook(row);
    if (!guard.ok) return guard;
    if (typeof window.aymprLoanFormFromApplication !== 'function') return { ok: false, error: 'no_builder', message: 'અરજી વાંચી શકાઈ નથી — પેજ ફરી ખોલો' };
    const built = window.aymprLoanFormFromApplication(row);
    if (!built) return { ok: false, error: 'no_form', message: 'અરજીમાં લોન ફોર્મની વિગત અધૂરી છે' };
    const party = parties.find(p => String(p.id) === String(row.party_ref || ''));
    if (!party) return { ok: false, error: 'no_party', message: 'અરજીનો સભ્ય લેજરમાં મળ્યો નથી — ઓળખ તપાસો' };
    built.partyId = party.id;
    built.borrowerName = party.name;
    const planIdx = sanitizePlanIdx(built.planIdx);
    const plan = (planIdx >= 0 && planIdx < LOAN_PLANS.length) ? LOAN_PLANS[planIdx] : null;
    const requestedAmount = Number(row.payload && row.payload.amount);
    if (!plan || !Number.isFinite(requestedAmount) || requestedAmount <= 0 || loanCents(plan.amount) !== loanCents(requestedAmount)) return { ok: false, error: 'no_plan', message: 'આ રકમનો લોન સ્લેબ મળ્યો નથી — “લેજર ફોર્મમાં ખોલો” થી પસંદ કરો' };
    const form = built;
    const cloudId = aymLoanCloudId(form);
    const draft = cloudId && loanForms.find(function (f) { return f && f.id && aymLoanCloudId(f) === cloudId && f.status !== 'accepted' && !aymLoanBookingVoid(f); });
    form.id = cloudId ? ((draft && draft.id) || aymLoanPartyIds(cloudId).form) : uid();
    form.status = 'pending';
    form.amount = plan.amount;
    form.fileCharge = plan.fileCharge;
    form.fileFee = plan.fileCharge;
    form.installments = plan.installments;
    form.installmentAmount = plan.installmentAmount;
    form.lastAmount = plan.lastAmount;
    form.land = plan.land || form.land || '';
    form.guarantorsCount = (form.guarantors || []).length;
    form.createdAt = new Date().toISOString();
    const startDate = form.date || todayStr();
    form.passDate = startDate;
    return LedgerFeatures.loanForms.bookLoanFormAsync(form, startDate);
  } catch (e) {
    return { ok: false, error: 'failed', message: (e && e.message) || 'લેજરમાં નાખી શકાયું નહીં' };
  }
};
window.aymApplyPartyForm = LedgerFeatures.loanForms.applyPartyForm;
LedgerFeatures.loanForms.banLoanForm = function () {
  if (!canApproveLoanForm(editingLoanForm)) return showToast('🔒');
  if (!editingLoanForm || editingLoanForm.status !== 'pending') return showToast('⚠️');
  const note = prompt('Reject કારણ (Optional):') || '';
  if (!confirm('આ અરજી નામંજૂર કરવી?')) return;
  editingLoanForm.status = 'rejected';
  editingLoanForm.reviewNote = note;
  editingLoanForm.acceptedBy = currentSession.userId;
  editingLoanForm.acceptedByName = currentSession.name;
  editingLoanForm.acceptedAt = new Date().toISOString();
  editingLoanForm.updatedAt = editingLoanForm.acceptedAt;
  const idx = loanForms.findIndex(x => x.id === editingLoanForm.id);
  if (idx >= 0) loanForms[idx] = editingLoanForm;
  const entry = entries.find(e => e.id === editingLoanForm.entryId);
  if (entry) entry.remarks = 'લોન ફોર્મ ' + editingLoanForm.comNo + ' · ❌ Rejected' + (note ? ' — ' + note : '');
  persistAll();
  showToast('❌ નામંજૂર થયું');
  refreshLoanFormReadonlyBanner();
  renderLoanFormsList();
  if (typeof updateLoanFormBadge === 'function') updateLoanFormBadge();
  if (typeof refreshEntryViews === 'function') refreshEntryViews();
};
LedgerFeatures.loanForms.openLoanFormById = function (id) {
  const f = loanForms.find(x => x.id === id);
  if (!f || aymIsVoidedLoanForm(f)) return;
  const isOwner = LedgerFeatures.loanForms.isOwnedLoanForm(f);
  const isReviewer = canApproveLoanForm(f);
  if (!LedgerFeatures.loanForms.canViewLoanForm(f)) {
    return showToast('🔒 આ લોન અરજી જોવાની પરવાનગી નથી');
  }
  if (!isAdmin() && isLoanFormCompleted(f)) {
    return showToast('✅ આ લોન પૂર્ણ ચૂકવાઈ ગઈ છે');
  }
  editingLoanForm = JSON.parse(JSON.stringify(f));
  document.getElementById('loanFormListView').classList.add('is-hidden');
  document.getElementById('loanFormEditorView').classList.remove('is-hidden');
  document.getElementById('loanFormEditorTitle').textContent = 'લોન અરજી ફોર્મ · ' + f.comNo;
  renderLoanPlansTable();
  editingLoanForm.planIdx = sanitizePlanIdx(editingLoanForm.planIdx);
  loadLoanFormIntoUI(editingLoanForm);
  const isViewerRole = isViewer();
  const voided = aymIsVoidedLoanForm(f);
  let editable = false;
  if (!voided && isAdmin()) editable = true;else if (!voided && isParty()) editable = canFillLoanForm() && (f.status === 'draft' || f.status === 'pending' || f.status === 'rejected') && isOwner;else if (!voided && isViewerRole) editable = canFillLoanForm() && (f.status === 'draft' || f.status === 'pending' || f.status === 'rejected') && isOwner;
  setLoanFormReadonly(!editable);
  const isDraftStatus = f.status === 'draft';
  document.getElementById('btnLoanSaveDraft').classList.toggle('is-hidden', !(editable && isDraftStatus));
  document.getElementById('btnLoanSubmit').classList.toggle('is-hidden', !editable);
  document.getElementById('btnLoanDelete').classList.toggle('is-hidden', !(isAdmin() && editable));
  document.getElementById('btnLoanAccept').classList.toggle('is-hidden', !(isReviewer && f.status === 'pending'));
  document.getElementById('btnLoanReject').classList.toggle('is-hidden', !(isReviewer && f.status === 'pending'));
  /* સચવાયેલી અરજી ખોલો ત્યારે પ્રિન્ટનો વિકલ્પ હાજર */
  var _pbtn2 = document.getElementById('btnLoanPrint');
  if (_pbtn2) _pbtn2.classList.toggle('is-hidden', f.status === 'draft');
  const submitBtn = document.getElementById('btnLoanSubmit');
  if (submitBtn) {
    if (f.status === 'draft') submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit';else if (f.status === 'accepted') submitBtn.innerHTML = '<i class="fas fa-save"></i> Save Changes';else submitBtn.innerHTML = '<i class="fas fa-save"></i> Update &amp; Submit';
  }
  if (isAdmin() && editable && isDraftStatus) {
    document.getElementById('btnLoanSaveDraft').classList.remove('is-hidden');
  }
  refreshLoanFormReadonlyBanner();
  applyLogo();
  renderLoanTermsList();
  if (typeof window.toggleLoanTerms === 'function') window.toggleLoanTerms(false);
};
LedgerFeatures.loanForms.refreshLoanFormReadonlyBanner = function () {
  const el = document.getElementById('loanFormReadonlyBanner');
  if (!el || !editingLoanForm) return;
  const f = editingLoanForm;
  if (f.status === 'draft' && !aymIsVoidedLoanForm(f)) {
    el.classList.add('is-hidden');
    return;
  }
  el.classList.remove('is-hidden');
  const map = {
    pending: ['pending', '⏳ Pending'],
    accepted: ['accepted', '✅ Accepted'],
    rejected: ['rejected', '❌ Rejected']
  };
  if (aymIsVoidedLoanForm(f)) { el.innerHTML = ''; el.classList.add('is-hidden'); return; }
  const st = map[f.status] || map.pending;
  el.innerHTML = `<span class="loan-status-badge ${st[0]}">${st[1]}</span> <span>ફોર્મ: <b>${esc(f.comNo)}</b></span><span>સબમિટ: <b>${new Date(f.submittedAt).toLocaleString('en-IN')}</b>${f.submittedByName ? ' — ' + esc(f.submittedByName) : ''}</span>${f.acceptedByName ? `<span>${f.status === 'accepted' ? 'Accept' : 'Reject'}: <b>${esc(f.acceptedByName)}</b></span>` : ''}${f.reviewNote ? `<span class="loan-readonly-reason">કારણ: <b>${esc(f.reviewNote)}</b></span>` : ''}${f.moduleRecordId ? `<span class="loan-readonly-record">📦 રેકોર્ડ બન્યો</span>` : ''}`;
};
LedgerFeatures.loanForms.backToLoanFormList = function () {
  document.getElementById('loanFormListView').classList.remove('is-hidden');
  document.getElementById('loanFormEditorView').classList.add('is-hidden');
  editingLoanForm = null;
  renderLoanFormsList();
};
LedgerFeatures.loanForms.deleteCurrentLoanForm = function () {
  if (!editingLoanForm) return;
  const id = editingLoanForm.id;
  if (!isAdmin() && !canFillLoanForm()) return showToast('🔒');
  const f = loanForms.find(x => x.id === id);
  if (!f) return;
  if (aymIsVoidedLoanForm(f)) {
    if (!isAdmin()) return;
    cleanupLoanFormLinks(f); editingLoanForm = null; backToLoanFormList(); refreshEntryViews();
    return showToast('🗑️ લોન અને જોડાયેલી માહિતી ડિલીટ થઈ');
  }
  if (f.status === 'accepted' && !isAdmin()) return showToast('⚠️ આ ફોર્મ મંજૂર થઈ ગયું છે');
  if ((isParty() || isViewer()) && f.submittedBy !== currentSession.userId) return showToast('🔒');
  if (f.status === 'accepted') {
    if (!isAdmin()) return showToast('⚠️ આ ફોર્મ મંજૂર થઈ ગયું છે');
    const vReason = prompt('બુક થયેલી લોન અને બધી જોડાયેલી માહિતી કાયમ માટે ડિલીટ થશે.\nકારણ લખો (ફરજિયાત):');
    if (vReason === null) return;
    if (!String(vReason).trim()) return showToast('⚠️ ડિલીટ માટે કારણ જરૂરી છે');
    if (window.aymLoanVoidForm) window.aymLoanVoidForm(f, String(vReason).trim());
    persistAll();
    editingLoanForm = null;
    backToLoanFormList();
    refreshEntryViews();
    showToast('🗑️ લોન અને જોડાયેલી માહિતી ડિલીટ થઈ');
    return;
  }
  if (!confirm('Delete?')) return;
  cleanupLoanFormLinks(f);
  loanForms = loanForms.filter(x => x.id !== id);
  persistAll();
  editingLoanForm = null;
  backToLoanFormList();
  refreshEntryViews();
  if (typeof renderCustomModuleTable === 'function') renderCustomModuleTable();
  if (typeof updateUserBadge === 'function') updateUserBadge();
  if (typeof updateLoanFormBadge === 'function') updateLoanFormBadge();
  showToast('🗑️ ડિલીટ થયું');
};
LedgerFeatures.loanForms.deleteLoanForm = function (id) {
  if (!isAdmin() && !canFillLoanForm()) return showToast('🔒');
  const f = loanForms.find(x => x.id === id);
  if (!f) return;
  if (aymIsVoidedLoanForm(f)) {
    if (!isAdmin()) return;
    cleanupLoanFormLinks(f); renderLoanFormsList(); refreshEntryViews();
    return showToast('🗑️ લોન અને જોડાયેલી માહિતી ડિલીટ થઈ');
  }
  if (f.status === 'accepted' && !isAdmin()) return showToast('⚠️ Accepted લોન ફક્ત Admin ડિલીટ કરી શકે');
  if ((isParty() || isViewer()) && f.submittedBy !== currentSession.userId) return showToast('🔒');
  if (f.status === 'accepted') {
    if (!isAdmin()) return showToast('⚠️ Accepted લોન ફક્ત Admin ડિલીટ કરી શકે');
    const vReason = prompt('બુક થયેલી લોન અને બધી જોડાયેલી માહિતી કાયમ માટે ડિલીટ થશે.\nકારણ લખો (ફરજિયાત):');
    if (vReason === null) return;
    if (!String(vReason).trim()) return showToast('⚠️ ડિલીટ માટે કારણ જરૂરી છે');
    if (window.aymLoanVoidForm) window.aymLoanVoidForm(f, String(vReason).trim());
    persistAll();
    renderLoanFormsList();
    refreshEntryViews();
    if (typeof renderCustomModuleTable === 'function') renderCustomModuleTable();
    if (typeof updateLoanFormBadge === 'function') updateLoanFormBadge();
    showToast('🗑️ લોન અને જોડાયેલી માહિતી ડિલીટ થઈ');
    return;
  }
  if (!confirm('આ લોન ફોર્મ ડિલીટ કરવું? (બધા ડિવાઇસ પરથી જશે)')) return;
  cleanupLoanFormLinks(f);
  loanForms = loanForms.filter(x => x.id !== id);
  persistAll();
  renderLoanFormsList();
  refreshEntryViews();
  if (typeof renderCustomModuleTable === 'function') renderCustomModuleTable();
  if (typeof updateUserBadge === 'function') updateUserBadge();
  if (typeof renderSidebarModules === 'function') renderSidebarModules();
  if (typeof updateLoanFormBadge === 'function') updateLoanFormBadge();
  showToast('🗑️ ડિલીટ થયું');
};
/* v1.2.174 — એક જ યાદી, પણ એડમિન અને પાર્ટી બંનેને એક જ નામ દેખાતું:
   અગાઉ બંનેને એક જ નામ (“લોન અરજીઓ”) દેખાતું, એટલે એડમિનને થાય કે પાર્ટીની
   ઓનલાઇન અરજી આ યાદીમાં જ હોવી જોઈએ. હવે નામ અને એક લીટીની સમજૂરી બંને
   કોણ જુએ છે એ પ્રમાણે બદલાય છે. */
/* v1.2.175 — સીડી હવે સ્ક્રીન પર દેખાય છે. અગાઉ “મોકલેલી / મંજૂર / લેજરમાં / હપ્તા / પૂરી”
   વચ્ચેનો ફરક ફક્ત કોડમાં હતો; ફોર્મ ખોલનારને ખબર ન પડતી કે આ લોન ક્યાં પહોંચી છે
   અને હવે શું બાકી છે. પટ્ટી એ જ AYMLoanCore.ladder() વાંચે છે — બીજી કોઈ ગણતરી નહીં. */
LedgerFeatures.loanForms.renderLoanStageStrip = function (form) {
  const strip = document.getElementById('loanStageStrip');
  if (!strip) return;
  const core = window.AYMLoanCore;
  if (!form || !core || typeof core.ladder !== 'function') {
    strip.classList.add('is-hidden');
    return;
  }
  if (aymIsVoidedLoanForm(form)) {
    strip.innerHTML = '';
    strip.classList.add('is-hidden');
    return;
  }
  let lad;
  try { lad = core.ladder(form); } catch (_) { strip.classList.add('is-hidden'); return; }
  if (!lad || !lad.rungs) { strip.classList.add('is-hidden'); return; }
  const chip = (rung) => '<span class="loan-stage-chip' + (rung.done ? ' is-done' : '') +
    (rung.now ? ' is-now' : '') + '">' + esc(rung.label) + '</span>';
  const arrows = '<span class="loan-stage-arrow">›</span>';
  const rungs = lad.rungs.map(chip).join(arrows);
  const dead = lad.dead
    ? arrows + '<span class="loan-stage-chip is-dead">' + esc(core.wording(lad.dead)) + '</span>'
    : '';
  strip.innerHTML = '<span class="loan-stage-now">' + esc(lad.label || '') + '</span>' + rungs + dead;
  strip.classList.remove('is-hidden');
};

LedgerFeatures.loanForms.syncLoanListChrome = function () {
  const say = function (text) { try { return typeof window.aymTranslate === 'function' ? window.aymTranslate(text) : text; } catch (_) { return text; } };
  const title = document.getElementById('loanListTitle');
  if (title) title.textContent = say(isAdmin() ? 'લોન અરજી ફોર્મ' : 'મારા લોન ફોર્મ');
  const hint = document.getElementById('loanListHint');
  if (hint) hint.textContent = say(isAdmin()
    ? 'આ ફક્ત લોન અરજી ફોર્મની યાદી છે. પાર્ટીની ઓનલાઇન અરજી ઉપરના કાર્ડમાં દેખાય છે — લોનના લેજર હિસાબ “હિસાબ વિભાગ” માં જુઓ.'
    : 'તમારા મોકલેલા લોન અરજી ફોર્મ અને તેની સ્થિતિ અહીં દેખાય છે.');
};
LedgerFeatures.loanForms.renderLoanFormsList = function () {
  const tb = document.getElementById('loanFormsTbody');
  if (!tb) return;
  try { LedgerFeatures.loanForms.syncLoanListChrome(); } catch (_) {}
  /* v1.2.173 — a Party's online application is not one of these rows (this list is
     the ledger's own forms), so the screen used to say "કોઈ લોન અરજી નથી" while an
     application waited in the cloud. The card above the table is that missing row. */
  try { if (typeof window.aymprPaintLoanInbox === 'function') window.aymprPaintLoanInbox(); } catch (_) {}
  let list = loanForms.filter(f => LedgerFeatures.loanForms.canViewLoanForm(f));
  list.sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
  const sum = document.getElementById('loanFormsSummaryLine');
  if (sum) {
    const pending = list.filter(f => f.status === 'pending').length;
    const accepted = list.filter(f => f.status === 'accepted').length;
    const rejected = list.filter(f => f.status === 'rejected').length;
    const total = list.reduce((s, f) => {
      if (f.status !== 'accepted' || aymLoanVoidFlag(f)) return s;
      const rec = moduleRecords.find(r => r.id === f.moduleRecordId || r.loanFormId === f.id);
      if (!rec || aymIsVoidedLoanRecord(rec)) return s;
      const active = (typeof window.aymLoanIsActiveRecord === 'function') ? window.aymLoanIsActiveRecord(rec) : getRecordTotalDue(rec) > 0.005;
      return active ? s + (f.amount || 0) : s;
    }, 0);
    sum.innerHTML = `<span class="summary-item exp">કુલ: ₹${fmtAmt(total)}</span><span class="loan-forms-summary-separator">/</span><span class="summary-item loan-summary-pending">બાકી: ${pending}</span><span class="summary-item inc">મંજૂર: ${accepted}</span><span class="summary-item exp">નામંજૂર: ${rejected}</span>`;
  }
  if (!list.length) {
    tb.innerHTML = '<tr class="no-data"><td colspan="6">કોઈ લોન અરજી નથી.</td></tr>';
    return;
  }
  /* v1.2.175 — બેજ હવે સંગ્રહનો શબ્દ નહીં, સીડીનું પગથિયું કહે છે: “મંજૂરી બાકી”,
     “મંજૂર — લેજરમાં નાખવાની બાકી”, “લેજરમાં નાખેલી”, “હપ્તા ચાલુ”. એટલે એક જ લોન
     એડમિનની યાદીમાં અને પાર્ટીની સ્ક્રીન પર એક જ નામે દેખાય. */
  const badge = f => {
    if (aymIsVoidedLoanForm(f)) return '';
    const core = window.AYMLoanCore;
    const step = core ? core.stage(f) : (f && f.status);
    const label = (core ? core.stageLabel(f) : '') || (f && f.status) || '';
    if (step === 'rejected' || step === 'withdrawn') {
      return '<span class="loan-status-badge rejected">' + esc(label) + '</span>';
    }
    if (step === 'booked' || step === 'repaying' || step === 'closed') {
      return '<span class="loan-status-badge accepted">' + esc(label) + '</span>';
    }
    if (step === 'draft') {
      return '<span class="loan-status-badge draft">' + esc(label) + '</span>';
    }
    return '<span class="loan-status-badge pending">' + esc(label) + '</span>';
  };
  const isViewerRole = isViewer();
  tb.innerHTML = list.map(f => {
    const canModify = !aymIsVoidedLoanForm(f) && (isAdmin() || canFillLoanForm() && (f.status === 'draft' || f.status === 'pending' || f.status === 'rejected') && (isParty() || isViewerRole ? f.submittedBy === currentSession.userId : true));
    const canView = isViewerRole || isAdmin() || isParty() || canApproveLoanForm(f) || currentSession && f.submittedBy === currentSession.userId;
    return `<tr><td><strong class="user-content">${esc(f.comNo || '—')}</strong></td><td>${fmtDate(f.date)}</td><td class="user-content">${esc(f.borrowerName || '—')}</td><td class="amount-expense">₹${fmtAmt(f.amount || 0)}</td><td>${badge(f)}</td><td class="loan-list-actions-cell">${canView ? `<button type="button" class="btn btn-primary btn-xs" data-aym-click="c236c08c" data-aym-args="${encodeURIComponent(JSON.stringify([f.id]))}"><i class="fas fa-eye"></i> જુઓ</button>` : ''}${canModify && !isViewerRole ? `<button type="button" class="btn btn-edit btn-xs loan-list-action-spaced" aria-label="લોન ફોર્મ સુધારો" title="લોન ફોર્મ સુધારો" data-aym-click="c236c08c" data-aym-args="${encodeURIComponent(JSON.stringify([f.id]))}"><i class="fas fa-pen"></i></button><button type="button" class="btn btn-danger btn-xs loan-list-action-spaced" aria-label="લોન ફોર્મ ડિલીટ કરો" title="લોન ફોર્મ ડિલીટ કરો" data-aym-click="5f4e90ef" data-aym-args="${encodeURIComponent(JSON.stringify([f.id]))}"><i class="fas fa-trash"></i></button>` : ''}</td></tr>`;
  }).join('');
};
LedgerFeatures.loanForms.updateLoanFormBadge = function () {
  const navBtn = document.getElementById('navLoanForm');
  if (!navBtn) return;
  const old = navBtn.querySelector('.loan-pending-badge');
  if (old) old.remove();
  let pending = 0;
  try {
    const lf = loanForms;
    pending = lf.filter(f => f.status === 'pending' && LedgerFeatures.loanForms.canViewLoanForm(f)).length;
  } catch (_) {}
  if (pending > 0 && (isAdmin() || isViewer() || typeof window.aymPerm === 'function' && window.aymPerm('loan.approve'))) {
    const badge = document.createElement('span');
    badge.className = 'loan-pending-badge';
    badge.textContent = pending;
    navBtn.appendChild(badge);
  }
};
LedgerFeatures.loanForms.renderSettingsLoan = function () {
  const _exCb = document.getElementById('cfgExcludePendingTotals');
  if (_exCb) _exCb.checked = !(LOAN_CFG && Number(LOAN_CFG.excludePendingTotals) === 0);
  const tbody = document.getElementById('loanSlabsSettingsBody');
  if (tbody) {
    tbody.innerHTML = LOAN_PLANS.length === 0 ? '<tr><td colspan="7" class="settings-loan-slabs-empty-cell">કોઈ સ્લેબ નથી — નીચે ઉમેરો</td></tr>' : LOAN_PLANS.map((p, i) => `<tr id="ls-row-${i}">
          <td class="settings-loan-amount-cell">₹${(Number(p.amount) || 0).toLocaleString('en-IN')}</td>
          <td class="settings-loan-money-cell">₹${(Number(p.fileCharge) || 0).toLocaleString('en-IN')}</td>
          <td class="settings-loan-count-cell">${Number(p.installments) || 0}</td>
          <td class="settings-loan-money-cell">₹${(Number(p.installmentAmount) || 0).toLocaleString('en-IN')}</td>
          <td class="settings-loan-money-cell">${Number(p.lastAmount) > 0 ? '₹' + Number(p.lastAmount).toLocaleString('en-IN') : '---'}</td>
          <td class="settings-loan-centered-cell">${esc(p.land || '---')}</td>
          <td class="settings-loan-actions-cell">
            <button class="btn btn-edit btn-xs" data-aym-click="55558f8c" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}" title="Edit"><i class="fas fa-pen"></i></button>
            <button class="btn btn-danger btn-xs settings-loan-delete-button" data-aym-click="63c5edfd" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}" title="Delete"><i class="fas fa-trash"></i></button>
          </td>
        </tr>`).join('');
  }
  const list = document.getElementById('loanTermsSettingsList');
  if (list) {
    list.innerHTML = LOAN_TERMS.length === 0 ? '<li class="settings-loan-terms-empty">કોઈ શરત નથી — નીચે ઉમેરો</li>' : LOAN_TERMS.map((t, i) => `<li id="lt-row-${i}" class="settings-loan-terms-item">
          <div class="item-info settings-loan-terms-info">
            <strong class="settings-loan-terms-text">
              <span class="settings-loan-terms-number">${i + 1}</span>${esc(t)}
            </strong>
          </div>
          <div class="item-actions settings-loan-terms-actions">
            <button class="btn btn-edit btn-xs" data-aym-click="f837fc3e" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}" title="Edit"><i class="fas fa-pen"></i></button>
            <button class="btn btn-danger btn-xs" data-aym-click="3b2e439b" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}" title="Delete"><i class="fas fa-trash"></i></button>
          </div>
        </li>`).join('');
  }
  if (typeof renderGcTermsSettings === 'function') renderGcTermsSettings();
};
LedgerFeatures.loanForms.addLoanSlab = function () {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const amt = parseFloat(document.getElementById('nsAmount').value);
  if (!amt || amt <= 0) return showToast('⚠️ રકમ જરૂરી');
  if (LOAN_PLANS.some(p => parseFloat(p.amount) === amt)) return showToast('⚠️ આ રકમ પહેલેથી છે');
  const p = {
    amount: amt,
    fileCharge: parseFloat(document.getElementById('nsFileCharge').value) || 0,
    installments: parseInt(document.getElementById('nsInstallments').value) || 0,
    installmentAmount: parseFloat(document.getElementById('nsInstAmt').value) || 0,
    lastAmount: parseFloat(document.getElementById('nsLastAmt').value) || 0,
    guarantors: 2,
    land: document.getElementById('nsLand').value.trim() || '---'
  };
  LOAN_PLANS.push(p);
  save(S.loanPlans, LOAN_PLANS);
  ['nsAmount', 'nsFileCharge', 'nsInstallments', 'nsInstAmt', 'nsLastAmt', 'nsLand'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  renderSettingsLoan();
  if (typeof renderLoanPlansTable === 'function') renderLoanPlansTable();
  showToast('✅ સ્લેબ ઉમેર્યો');
};
LedgerFeatures.loanForms.startEditLoanSlab = function (i) {
  if (!isAdmin()) return showToast('🔒');
  const p = LOAN_PLANS[i];
  if (!p) return;
  const tr = document.getElementById('ls-row-' + i);
  if (!tr) return;
  tr.classList.add('settings-loan-editing-row');
  const inp = (id, v, t, s, mn) => `<input type="${t}" class="settings-loan-edit-input" id="${id}" value="${esc(v)}" ${s ? `step="${s}"` : ''} ${mn !== undefined ? `min="${mn}"` : ''}>`;
  tr.innerHTML = `<td>${inp('es_amt_' + i, p.amount, 'number', '0.01', 0)}</td><td>${inp('es_fc_' + i, p.fileCharge, 'number', '0.01', 0)}</td><td>${inp('es_inst_' + i, p.installments, 'number', '1', 1)}</td><td>${inp('es_iamt_' + i, p.installmentAmount, 'number', '0.01', 0)}</td><td>${inp('es_last_' + i, p.lastAmount, 'number', '0.01', 0)}</td><td><input type="text" id="es_land_${i}" class="settings-loan-edit-input" value="${esc(p.land || '')}"></td><td class="settings-loan-edit-actions"><button class="btn btn-success btn-xs" data-aym-click="604ded67" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}" title="Save"><i class="fas fa-save"></i></button><button class="btn btn-ghost btn-xs settings-loan-edit-cancel" data-aym-click="cca76af5" title="Cancel"><i class="fas fa-times"></i></button></td>`;
};
LedgerFeatures.loanForms.saveEditLoanSlab = function (i) {
  if (!isAdmin()) return;
  const p = LOAN_PLANS[i];
  if (!p) return;
  const amt = parseFloat(document.getElementById('es_amt_' + i).value);
  if (!amt || amt <= 0) return showToast('⚠️ રકમ જરૂરી');
  p.amount = amt;
  p.fileCharge = parseFloat(document.getElementById('es_fc_' + i).value) || 0;
  p.installments = parseInt(document.getElementById('es_inst_' + i).value) || 0;
  p.installmentAmount = parseFloat(document.getElementById('es_iamt_' + i).value) || 0;
  p.lastAmount = parseFloat(document.getElementById('es_last_' + i).value) || 0;
  p.land = document.getElementById('es_land_' + i).value.trim() || '---';
  save(S.loanPlans, LOAN_PLANS);
  renderSettingsLoan();
  if (typeof renderLoanPlansTable === 'function') renderLoanPlansTable();
  showToast('✅ સ્લેબ અપડેટ');
};
LedgerFeatures.loanForms.deleteLoanSlab = function (i) {
  if (!isAdmin()) return showToast('🔒');
  const p = LOAN_PLANS[i];
  if (!p) return;
  if (!confirm('₹' + (p.amount || 0).toLocaleString('en-IN') + ' નો સ્લેબ ડિલીટ કરવો?')) return;
  LOAN_PLANS.splice(i, 1);
  save(S.loanPlans, LOAN_PLANS);
  renderSettingsLoan();
  if (typeof renderLoanPlansTable === 'function') renderLoanPlansTable();
  showToast('🗑️ સ્લેબ ડિલીટ');
};
LedgerFeatures.loanForms.resetLoanPlansToDefault = function () {
  if (!isAdmin()) return showToast('🔒');
  if (!confirm('ડિફોલ્ટ 6 સ્લેબ પર રીસેટ કરવું?\n\nતમારા બધા ફેરફાર ખોવાઈ જશે.')) return;
  LOAN_PLANS = DEFAULT_LOAN_PLANS.map(p => ({
    ...p
  }));
  save(S.loanPlans, LOAN_PLANS);
  renderSettingsLoan();
  if (typeof renderLoanPlansTable === 'function') renderLoanPlansTable();
  showToast('🔄 ડિફોલ્ટ સ્લેબ પર રીસેટ');
};
LedgerFeatures.loanForms.addLoanTerm = function () {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const t = document.getElementById('ntText').value.trim();
  if (!t) return showToast('⚠️ શરત લખો');
  LOAN_TERMS.push(t);
  save(S.loanTerms, LOAN_TERMS);
  document.getElementById('ntText').value = '';
  renderSettingsLoan();
  renderLoanTermsList();
  showToast('✅ શરત ઉમેરી');
};
LedgerFeatures.loanForms.startEditLoanTerm = function (i) {
  if (!isAdmin()) return showToast('🔒');
  const t = LOAN_TERMS[i];
  if (t === undefined) return;
  const li = document.getElementById('lt-row-' + i);
  if (!li) return;
  li.classList.add('settings-loan-terms-item--editing');
  li.innerHTML = `<div class="settings-loan-term-editor"><div class="settings-loan-term-editor-heading"><span class="settings-loan-terms-number settings-loan-terms-number--editor">${i + 1}</span><span class="settings-loan-term-editor-label">Edit</span></div><textarea id="et_text_${i}" class="settings-loan-term-editor-input" rows="3">${esc(t)}</textarea><div class="settings-loan-term-editor-actions"><button class="btn btn-success btn-xs settings-loan-term-editor-save" data-aym-click="4bea5159" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}"><i class="fas fa-save"></i> સેવ</button><button class="btn btn-ghost btn-xs settings-loan-term-editor-cancel" data-aym-click="cca76af5"><i class="fas fa-times"></i> રદ</button></div></div>`;
  (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('et_text_'+i))==null?void 0:_document$getElementB.focus();})();
};
LedgerFeatures.loanForms.saveEditLoanTerm = function (i) {
  if (!isAdmin()) return;
  const t = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('et_text_'+i))==null?void 0:_document$getElementB.value.trim();})();
  if (!t) return showToast('⚠️ શરત ખાલી');
  LOAN_TERMS[i] = t;
  save(S.loanTerms, LOAN_TERMS);
  renderSettingsLoan();
  renderLoanTermsList();
  showToast('✅ શરત અપડેટ');
};
LedgerFeatures.loanForms.deleteLoanTerm = function (i) {
  if (!isAdmin()) return showToast('🔒');
  const t = LOAN_TERMS[i];
  if (t === undefined) return;
  if (!confirm('આ શરત ડિલીટ કરવી?\n\n"' + t.substring(0, 60) + (t.length > 60 ? '…' : '') + '"')) return;
  LOAN_TERMS.splice(i, 1);
  save(S.loanTerms, LOAN_TERMS);
  renderSettingsLoan();
  renderLoanTermsList();
  showToast('🗑️ શરત ડિલીટ');
};
LedgerFeatures.loanForms.resetLoanTermsToDefault = function () {
  if (!isAdmin()) return showToast('🔒');
  if (!confirm('ડિફોલ્ટ શરતો પર રીસેટ કરવું?\n\nતમારા બધા ફેરફાર ખોવાઈ જશે.')) return;
  LOAN_TERMS = DEFAULT_LOAN_TERMS.slice();
  save(S.loanTerms, LOAN_TERMS);
  renderSettingsLoan();
  renderLoanTermsList();
  showToast('🔄 ડિફોલ્ટ શરતો પર રીસેટ');
};
LedgerFeatures.loanForms.refreshLoanBalancesForDay = function () {
  const day = todayStr();
  if (day === loanBalanceDay) return;
  loanBalanceDay = day;
  if (!currentSession) return;
  refreshEntryViews();
  refreshEntryModulePanel();
  if (!document.getElementById('modulePayModal').classList.contains('is-hidden')) refreshModulePaymentTarget();
  updateUserBadge();
};
LedgerFeatures.loanForms.scheduleLoanBalanceRefresh = function () {
  clearTimeout(loanBalanceTimer);
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  loanBalanceTimer = setTimeout(() => {
    try {
      refreshLoanBalancesForDay();
    } finally {
      scheduleLoanBalanceRefresh();
    }
  }, Math.max(1, midnight.getTime() - now.getTime()));
};
LedgerFeatures.loanForms.resumeLoanBalanceRefresh = function () {
  try {
    refreshLoanBalancesForDay();
  } finally {
    scheduleLoanBalanceRefresh();
  }
};

// SOURCE: src/features/identity.js
/** identity feature. State is supplied by the shared runtime; no startup side effects here. */
LedgerFeatures.identity = Object.create(null);
LedgerFeatures.identity.isAdmin = function () {
  /* A saved Party door wins even if an older Admin session is still being
     restored. Generic Admin callers must not use that stale session. */
  if (typeof window.aymPartySyncBlocked === 'function' && window.aymPartySyncBlocked()) return false;
  return currentSession && currentSession.role === 'admin';
};
LedgerFeatures.identity.isViewer = function () {
  return currentSession && currentSession.role === 'viewer';
};
LedgerFeatures.identity.isParty = function () {
  return currentSession && currentSession.role === 'party';
};
LedgerFeatures.identity.getCurrentPartyId = function () {
  return currentSession && currentSession.partyId ? currentSession.partyId : null;
};
LedgerFeatures.identity.applyViewerMode = function () {
  if (!isViewer()) return;
  ['navHome', 'navEntries', 'navMessages', 'navLoanForm', 'navAvailableGuarantors', 'navGuarantorChange'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('is-hidden');
  });
  const navLoanForm = document.getElementById('navLoanForm');
  if (navLoanForm) navLoanForm.classList.remove('is-hidden');
  const navGc = document.getElementById('navGuarantorChange');
  if (navGc) navGc.classList.remove('is-hidden');
  const wrap = document.getElementById('sidebarCustomModules');
  if (wrap) {
    wrap.classList.remove('is-hidden');
    if (typeof renderSidebarModules === 'function') renderSidebarModules();
  }
  const navSettings = document.getElementById('navSettings');
  if (navSettings) navSettings.classList.add('is-hidden');
  ['navLoanApplications', 'navPartyInbox'].forEach(function (id) { var b = document.getElementById(id); if (b) b.classList.add('is-hidden'); });
  const newLoanBtn = document.getElementById('btnNewLoanForm');
  if (newLoanBtn) newLoanBtn.classList.remove('is-hidden');
  const fab = document.getElementById('fabAddEntry');
  if (fab) fab.classList.add('is-hidden');
  const addModBtn = document.getElementById('addCustomModuleRecordBtn');
  if (addModBtn) addModBtn.classList.add('is-hidden');
};
LedgerFeatures.identity.autoPrefixMobileNumber = function (v) {
  if (!v) return '';
  v = v.trim().replace(/[\s()-]/g, '');
  return v.startsWith('+91') ? v : '+91' + v;
};
LedgerFeatures.identity.normalizeMobile = function (v) {
  const mobile = autoPrefixMobileNumber(v);
  return /^\+91[6-9]\d{9}$/.test(mobile) ? mobile : '';
};
LedgerFeatures.identity.ensureProfileSettings = function () {
  ['Parties', 'Categories', 'Modules', 'Loan', 'Users', 'Cloud', 'Logo', 'Reports', 'Data', 'Print'].forEach(name => {
    const tab = document.getElementById('tab' + name);
    if (tab) tab.classList.toggle('is-hidden', !isAdmin());
  });
};
LedgerFeatures.identity.resetUserPassword = function (id) {
  if (!isAdmin()) return;
  const u = users.find(x => x.id === id);
  if (!u) return;
  const np = prompt('New password for ' + (u.name || u.username) + ':');
  if (!np || np.length < 4) return showToast('⚠️ ઓછામાં ઓછા 4 અક્ષર');
  u.password = aymMakeHash(np);
  u.updatedAt = new Date().toISOString();
  persistAll();
  renderSettingsUsers();
  showToast('🔑 પાસવર્ડ રીસેટ થયો');
};
window.aymValidBirthDate = function (value) {
  const v = String(value == null ? '' : value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  if (y < 1900 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return false;
  return v <= new Date().toISOString().slice(0, 10);
};
LedgerFeatures.identity.openProfile = function () {
  if (!currentSession) return;
  const user = users.find(u => u.id === currentSession.userId);
  if (!user) return;
  const party = user.partyId ? getParty(user.partyId) : null;
  $('#profileNameInput').value = user.name || '';
  const fallbackMobile = user.username && String(user.username).indexOf('@') < 0 ? user.username : '';
  $('#profileMobile').value = user.mobile || (party && party.mobile) || fallbackMobile;
  $('#profileNewPassword').value = '';
  $('#profileFatherName').value = party ? (party.fatherName || party.guardianName || '') : '';
  const pbd = $('#profileBirthDate');
  if (pbd) { pbd.max = new Date().toISOString().slice(0, 10); pbd.value = party ? (party.birthDate || '') : ''; }
  $('#profileAddress').value = party ? (party.address || '') : '';
  $('#profileOccupation').value = party ? (party.occupation || '') : '';
  $('#profileModal').classList.remove('is-hidden');
};
LedgerFeatures.identity.closeProfile = function () {
  $('#profileModal').classList.add('is-hidden');
};
LedgerFeatures.identity.saveProfile = async function () {
  if (!currentSession) return;
  const user = users.find(u => u.id === currentSession.userId);
  if (!user) return;
  /* Read strictly from the editor that is actually on screen. Both the profile
     modal and the Settings ▸ Profile tab hold the same fields, and falling back
     from one to the other used to silently resurrect a value the user had just
     cleared — and let a stale mobile override a fresh one. */
  const source = !$('#profileModal').classList.contains('is-hidden') ? 'profile' : (!$('#settingsModal').classList.contains('is-hidden') ? 'settings' : 'profile');
  const ids = {
    name: source === 'profile' ? 'profileNameInput' : 'settingsProfileName',
    fatherName: source === 'profile' ? 'profileFatherName' : 'settingsProfileFatherName',
    birthDate: source === 'profile' ? 'profileBirthDate' : 'settingsProfileBirthDate',
    address: source === 'profile' ? 'profileAddress' : 'settingsProfileAddress',
    occupation: source === 'profile' ? 'profileOccupation' : 'settingsProfileOccupation',
    mobile: source === 'profile' ? 'profileMobile' : 'settingsProfileMobile',
    password: source === 'profile' ? 'profileNewPassword' : 'settingsProfileNewPassword'
  };
  const val = key => {
    const el = document.getElementById(ids[key]);
    return el ? String(el.value == null ? '' : el.value).trim() : '';
  };
  const party = user.partyId ? getParty(user.partyId) : null;
  const fallbackMobile = user.username && String(user.username).indexOf('@') < 0 ? user.username : '';
  const name = window.aymCapitalName(val('name'));
  const fatherName = val('fatherName');
  const birthDate = val('birthDate');
  const address = val('address');
  const occupation = val('occupation');
  const newPw = val('password');
  /* An email sign-in has the address in `username`, so the known mobile comes
     from the party record first — comparing against the e-mail made every Cloud
     Party save look like an attempted number change. */
  const knownMobile = normalizeMobile(user.mobile || (party && party.mobile) || fallbackMobile);
  const mobile = normalizeMobile(val('mobile') || knownMobile);
  if (!name) return showToast('⚠️ પૂરું નામ લખવું જરૂરી છે');
  if (birthDate && !window.aymValidBirthDate(birthDate)) return showToast('⚠️ સાચી જન્મ તારીખ પસંદ કરો (1900 પહેલાંની કે ભવિષ્યની તારીખ ન ચાલે).');
  if (!mobile) return showToast('⚠️ યોગ્ય મોબાઇલ નંબર નાખો (10 અંક, 6-9 થી શરૂ)');
  if (mobileInUse(mobile, user.id, user.partyId || '')) return showToast('⚠️ આ મોબાઇલ પહેલેથી વપરાયેલો છે');
  const confirmEl = document.getElementById('settingsProfilePasswordConfirm');
  if (newPw && source === 'settings' && confirmEl && String(confirmEl.value || '').trim() !== newPw) return showToast('⚠️ પાસવર્ડ બંને જગ્યાએ સરખો લખો');
  const isCloudParty = !!(window.aymPartyReadOnlyCloud && user.role === 'party');
  const minPw = isCloudParty ? 8 : 4;
  if (newPw && newPw.length < minPw) return showToast(`⚠️ પાસવર્ડ ઓછામાં ઓછા ${minPw} અક્ષરનો હોવો જોઈએ`);
  if (isCloudParty) {
    if (name.trim().length > 160) return showToast('⚠️ પૂરું નામ 160 અક્ષર સુધીનું રાખો');
    if (mobile && knownMobile && mobile !== knownMobile) return showToast('📞 મોબાઇલ નંબર બદલવા એડમિનનો સંપર્ક કરો');
    try {
      if (newPw) {
        if (!window.AYMPO || typeof window.AYMPO.changePartyPassword !== 'function') throw new Error('પાસવર્ડ સેવા તૈયાર નથી — પાનું refresh કરો');
        await window.AYMPO.changePartyPassword(newPw);
      }
      await window.AYMPO.updatePartyProfile({ name, fatherName, birthDate, address, occupation });
      user.name = name;
      const currentParty = getParty(user.partyId);
      if (currentParty) {
        currentParty.name = name;
        currentParty.fatherName = fatherName;
        currentParty.guardianName = fatherName;
        if (birthDate) currentParty.birthDate = birthDate;
        currentParty.address = address;
        currentParty.occupation = occupation;
        currentParty.updatedAt = new Date().toISOString();
      }
      currentSession.name = name;
      if (newPw) user.passwordUpdatedAt = new Date().toISOString();
      user.updatedAt = new Date().toISOString();
      persistAll();
      persistSession();
      closeProfile();
      if (!$('#settingsModal').classList.contains('is-hidden')) switchSettingsTab('profile');
      try { if (typeof updateUserBadge === 'function') updateUserBadge(); } catch (e) {}
      try { if (typeof renderSettingsParties === 'function') renderSettingsParties(); } catch (e) {}
      try { if (typeof populatePartyList === 'function') populatePartyList(); } catch (e) {}
      showToast(newPw ? '✅ પ્રોફાઇલ અને પાસવર્ડ ક્લાઉડમાં સચવાયા' : '✅ પ્રોફાઇલ ક્લાઉડમાં સચવાઈ');
    } catch (e) {
      showToast('❌ પ્રોફાઇલ સચવાઈ નથી: ' + (e && e.message ? e.message : 'ફરી પ્રયાસ કરો'));
    }
    return;
  }
  user.name = name;
  user.mobile = mobile;
  if (user.role === 'party' || user.role === 'viewer') user.username = mobile;
  if ((user.role === 'party' || user.role === 'viewer') && user.partyId) {
    const p = getParty(user.partyId);
    if (p) {
      p.mobile = mobile;
      /* an emptied field is an intentional clearing, not a no-op */
      p.fatherName = fatherName;
      p.guardianName = fatherName;
      p.birthDate = birthDate;
      p.address = address;
      p.occupation = occupation;
      p.updatedAt = new Date().toISOString();
    }
  }
  if (newPw) {
    user.password = aymMakeHash(newPw);
    user.passwordUpdatedAt = new Date().toISOString();
    if (user.role === 'admin' && typeof supabaseLoadSession === 'function' && typeof supabaseBaseUrl === 'function' && typeof supabaseHeaders === 'function') {
      try {
        const sbSess = supabaseLoadSession();
        if (sbSess && sbSess.access_token && newPw.length >= 6) {
          fetch(supabaseBaseUrl() + '/auth/v1/user', {
            method: 'PUT',
            headers: supabaseHeaders(),
            body: JSON.stringify({ password: newPw })
          }).catch(() => {});
        }
      } catch (_) {}
    }
  }
  user.updatedAt = new Date().toISOString();
  currentSession.name = user.name;
  currentSession.username = user.username;
  persistAll();
  persistSession();
  closeProfile();
  if (!$('#settingsModal').classList.contains('is-hidden')) switchSettingsTab('profile');
  try { if (typeof renderSettingsParties === 'function') renderSettingsParties(); } catch (e) {}
  showToast('✅ પ્રોફાઇલ અપડેટ થઈ');
};
LedgerFeatures.identity.openLoginHistory = function () {
  const list = document.getElementById('loginHistoryList');
  if (!list) return;
  const myHistory = loginHistory.filter(h => !currentSession || h.userId === currentSession.userId || isAdmin()).slice(-30).reverse();
  list.innerHTML = myHistory.length ? myHistory.map(h => `<li><div><strong>${esc(h.name || h.username)}</strong> <span class="login-history-role">(${h.role})</span></div><div class="lh-time"><i class="fas fa-clock"></i> ${new Date(h.time).toLocaleString()}</div></li>`).join('') : '<li class="login-history-empty">No history</li>';
  $('#loginHistoryModal').classList.remove('is-hidden');
};
LedgerFeatures.identity.closeLoginHistory = function () {
  $('#loginHistoryModal').classList.add('is-hidden');
};
LedgerFeatures.identity.recordLogin = function (user) {
  loginHistory.push({
    userId: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    time: new Date().toISOString()
  });
  if (loginHistory.length > 200) loginHistory = loginHistory.slice(-200);
  return save(S.loginHistory, loginHistory);
};
LedgerFeatures.identity.getLoginRole = function () {
  return (()=>{var _$;return (_$=$('#loginFormBlock'))==null||(_$=_$.dataset)==null?void 0:_$.role;})() === 'party' ? 'party' : 'admin';
};
LedgerFeatures.identity.setLoginFormMode = function (mode) {
  const role = mode === 'party' ? 'party' : 'admin';
  const formBlock = $('#loginFormBlock');
  if (formBlock) formBlock.dataset.role = role;
  document.querySelectorAll('.login-tab').forEach(tab => tab.classList.toggle('active', tab.dataset.loginRole === role));
  const isPartyLogin = role === 'party';
  const loginCard = $('#loginCard');
  if (loginCard) loginCard.classList.toggle('is-party', isPartyLogin);
  const usernameGroup = $('#loginUsernameGroup');
  const passwordGroup = $('#loginPasswordGroup');
  if (usernameGroup) usernameGroup.classList.remove('is-hidden');
  if (passwordGroup) passwordGroup.classList.remove('is-hidden');
  const createAdminLink = $('#loginCreateAdminLink');
  if (createAdminLink) createAdminLink.classList.toggle('is-hidden', !(role === 'admin' && !users.some(user => user && user.role === 'admin')));
  /* One door keeps only the useful recovery routes visible: Party registration is above the
     login action; password setup/reset links remain available for their respective account types.
     Admin restore is added by admin-account-recovery.js. */
  const registerPartyLink = $('#loginRegisterPartyLink');
  if (registerPartyLink) registerPartyLink.classList.remove('is-hidden');
  const createPartyLink = $('#loginCreatePartyLink');
  if (createPartyLink) createPartyLink.classList.remove('is-hidden');
  const forgotLink = $('#loginForgotLink');
  if (forgotLink) forgotLink.classList.remove('is-hidden');
  const verifyPartyLink = $('#loginVerifyPartyLink');
  if (verifyPartyLink) verifyPartyLink.classList.add('is-hidden');
  const submitBtn = $('#loginSubmitBtn');
  if (submitBtn) submitBtn.classList.remove('is-hidden');
  const submitLabel = submitBtn && submitBtn.querySelector('[data-aym-login-copy]');
  if (submitLabel) {
    /* one door, one verb: the button used to read "Party Password Login" whenever the card had
       last been in Party mode, which is exactly what made one login look like two */
    const buttonCopy = 'adminLoginButton';
    submitLabel.setAttribute('data-aym-login-copy', buttonCopy);
    submitLabel.textContent = window.aymLoginCopy ? window.aymLoginCopy(buttonCopy) : 'લોગિન કરો';
  }
  /* One shared login form accepts the account identifier and password. */
  const usernameField = $('#loginUsername');
  if (usernameField) {
    usernameField.type = 'text';
    usernameField.inputMode = 'text';
    usernameField.autocomplete = 'username';
    usernameField.placeholder = window.aymLoginCopy ? window.aymLoginCopy('adminUsernamePlaceholder') : 'નોંધાયેલો ઈમેલ, મોબાઇલ કે યુઝરનેમ લખો';
  }
  const passwordInput = $('#loginPassword');
  if (passwordInput) passwordInput.placeholder = window.aymLoginCopy
    ? (window.aymLoginCopy('adminPasswordPlaceholder') || passwordInput.placeholder) : passwordInput.placeholder;
  if (window.aymRefreshLoginCopy) window.aymRefreshLoginCopy();
  /* Admin ટૅબ પસંદ કર્યું અને હજી કોઈ session નથી → તાજું ડેટા + એકાઉન્ટ્સ લેવા
     boot pull ફરી બોલાવો (Party ટૅબ પર એ શાખા પોતે જ ના પાડે છે). */
  if (typeof window.aymArmLoginScreenPull === 'function') {
    try {
      if (role === 'admin' && !(typeof currentSession !== 'undefined' && currentSession)) window.aymArmLoginScreenPull();
    } catch (e2) {}
  }
  $('#loginError').textContent = '';
};
LedgerFeatures.identity.showAdminLoginForm = function () {
  setLoginFormMode('admin');
  showLoginForm();
};
LedgerFeatures.identity.showPartyLoginForm = function () {
  setLoginFormMode('party');
  showLoginForm();
};
let smsServerSessionPromise = Promise.resolve(false);
LedgerFeatures.identity.ensureServerAdminSession = async function (user, password) {
  if (isLocalFileMode() || (typeof nsServerApiOn === 'function' && !nsServerApiOn())) return false;
  const post = async (path, payload, useSetupToken = false) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const headers = { 'Content-Type': 'application/json' };
    if (useSetupToken && cloudCfg.serverToken) headers['X-Access-Key'] = cloudCfg.serverToken;
    try {
      return await window.aymServerFetch(path, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeoutId);
    }
  };
  window.aymSetServerSessionToken('');
  await post('/api/auth/logout', {}).catch(() => null);
  const loginPayload = { username: user.username, password, role: 'admin' };
  const captureSession = async (resp) => {
    if (!resp || !resp.ok) return false;
    const data = await resp.json().catch(() => ({}));
    if (data && data.sessionToken) window.aymSetServerSessionToken(data.sessionToken);
    return true;
  };
  let response = await post('/api/auth/login', loginPayload);
  if (await captureSession(response)) return true;
  if (response.status !== 401) return false;
  let securityAnswer = '';
  if (aymIsHashedPw(user.securityA)) {
    securityAnswer = user.securityA;
  } else {
    return false;
  }
  if (!user.securityQ || !securityAnswer || password.length < 8) return false;
  response = await post('/api/auth/signup', {
    username: user.username,
    password,
    name: user.name || user.username,
    securityQuestion: user.securityQ,
    securityAnswer
  }, true);
  if (response.ok || response.status === 409) {
    response = await post('/api/auth/login', loginPayload);
    return await captureSession(response);
  }
  return false;
};
/* One door for both roles (v1.2.121), one identity field (v1.2.122). The card no longer asks
   "Admin or Party?" — it takes
   mobile + username + password, looks the account up, and opens whatever dashboard that account
   owns. An Admin is matched in the local list and verified here; anything that is not an Admin
   goes to the cloud Party service, which owns Party passwords. `#loginFormBlock` still carries
   a role for the copy painter and the login-screen pull gate, and it follows the account that was
   found — never the other way round. */
LedgerFeatures.identity.doLogin = async function () {
  if (window.__aymRestoreRecoveryBlocked) return showToast('❌ રીસ્ટોર સંપૂર્ણ સચવાયો નથી — સ્ટોરેજ તપાસો; ડેટા ફરી ચકાસો.');
  const unEl = $('#loginUsername'), pwEl = $('#loginPassword');
  const usernameInput = (unEl && unEl.value || '').trim();
  const pw = pwEl && pwEl.value || '';
  const last10 = (v) => { const d = String(v == null ? '' : v).replace(/\D/g, ''); return d.length > 10 ? d.slice(-10) : d; };
  const typedDigits = last10(usernameInput);
  /* one field carries either identity, so a ten-digit entry is the mobile the Party service needs */
  const mobile = typedDigits.length === 10 ? typedDigits : '';
  const loginError = (m) => { const e = $('#loginError'); if (e) e.textContent = m; };
  if (!usernameInput) { loginError('ઈમેલ, મોબાઇલ નંબર કે યુઝરનેમ લખો.'); return; }
  if (!pw) { loginError('પાસવર્ડ લખો.'); return; }
  const key = usernameInput.toLowerCase();
  /* one field, two shapes: a username, a name, or the mobile number recorded on the account */
  const byKey = (x) => String(x.username || '').trim().toLowerCase() === key
    || String(x.name || '').trim().toLowerCase() === key
    || String(x.email || '').trim().toLowerCase() === key
    || (typedDigits.length >= 6 && (last10(x.username) === typedDigits || last10(x.mobile) === typedDigits));
  let u = (users || []).find(x => x && x.role === 'admin' && byKey(x));
  if (!u) {
    /* not an Admin in this ledger — that is the Party door, and its password lives in Supabase */
    const partyLocal = (users || []).find(x => x && x.role !== 'admin' && byKey(x));
    if (partyLocal) { try { setLoginFormMode('party'); } catch (e0) {} }
    if (!mobile && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(usernameInput)) {
      if (!partyLocal && window.aymTryCloudAdminLogin && typeof window.aymTryCloudAdminLogin === 'function') {
        return Promise.resolve(window.aymTryCloudAdminLogin({ email: usernameInput }, pw, $('#loginSubmitBtn'), { silentError: true }))
          .then(function (adminOk) {
            if (adminOk) return true;
            if (window.AYMPartyPasswordLogin && typeof window.AYMPartyPasswordLogin.loginEmail === 'function') {
              return window.AYMPartyPasswordLogin.loginEmail(usernameInput, pw, $('#loginSubmitBtn'));
            }
            return window.aymTryCloudAdminLogin({ email: usernameInput }, pw, $('#loginSubmitBtn'));
          });
      }
      if (window.AYMPartyPasswordLogin && typeof window.AYMPartyPasswordLogin.loginEmail === 'function') {
        return window.AYMPartyPasswordLogin.loginEmail(usernameInput, pw, $('#loginSubmitBtn'));
      }
      if (window.aymTryCloudAdminLogin && typeof window.aymTryCloudAdminLogin === 'function') {
        return window.aymTryCloudAdminLogin({ email: usernameInput }, pw, $('#loginSubmitBtn'));
      }
    }
    if (!window.AYMPartyPasswordLogin || typeof window.AYMPartyPasswordLogin.login !== 'function') {
      loginError(partyLocal ? 'Party login સેવા ઉપલબ્ધ નથી. પેજ ફરી લોડ કરીને પ્રયાસ કરો.' : 'આ એકાઉન્ટ મળ્યું નથી.');
      return;
    }
    if (!mobile) { loginError(partyLocal ? 'પાર્ટી લોગિન માટે નોંધાયેલો 10 અંકનો મોબાઇલ નંબર લખો.' : 'આ એકાઉન્ટ મળ્યું નથી.'); return; }
    return window.AYMPartyPasswordLogin.login(mobile, pw, $('#loginSubmitBtn'));
  }
  if (!aymPwMatches(u.password, pw)) {
    if (typeof window.aymTryCloudAdminLogin === 'function') {
      const cloudMatched = await window.aymTryCloudAdminLogin(
        { mobile: mobile || u.mobile || u.username, email: u.email || (usernameInput.indexOf('@') >= 0 ? usernameInput : '') },
        pw,
        $('#loginSubmitBtn'),
        { silentError: true }
      );
      if (cloudMatched) return true;
    }
    $('#loginError').textContent = 'પાસવર્ડ ખોટો છે.';
    return;
  }
  /* જૂનો base64 પાસવર્ડ હોય તો લોગિન સફળ થતાં જ સુરક્ષિત હેશમાં બદલી નાખો */
  try {
    if (!aymIsHashedPw(u.password)) {
      u.password = aymMakeHash(pw);
      save(S.users, users);
      if (typeof aymLog === 'function') aymLog('security', 'password upgraded to sha256 for ' + u.username);
    }
  } catch (e) {}
  currentSession = {
    userId: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    partyId: u.partyId,
    loggedAt: new Date().toISOString()
  };
  /* The door this browser is behind, so the Party half stops restoring a session on a page
     where an Admin just signed in (that was how one login opened both dashboards). */
  try { localStorage.setItem('aym_login_door_v1', u.role === 'admin' ? 'admin' : 'party'); } catch (e1) {}
  if (u.role === 'admin') {
    window.aymPartyReadOnlyCloud = false;
    try { if(window.aymPhoneAuthRemove)window.aymPhoneAuthRemove(); else {sessionStorage.removeItem('aym_phone_auth_v1');localStorage.removeItem('aym_phone_auth_v1');} } catch (e2) {}
  }
  recordLogin(u);
  persistSession();
  if (u.role === 'admin') {
    if (typeof window.aymTryCloudAdminLogin === 'function' && (typeof supabaseLoadSession !== 'function' || !supabaseLoadSession())) {
      try {
        await window.aymTryCloudAdminLogin(
          { mobile: mobile || u.mobile || u.username, email: u.email || (cloudCfg && cloudCfg.supabaseAdminEmail) || '' },
          pw,
          $('#loginSubmitBtn'),
          { silentError: true, alreadyLoggedIn: true }
        );
      } catch (_) {}
    }
    const serverEnabled = typeof nsServerApiOn === 'function' && nsServerApiOn();
    smsServerSessionPromise = !serverEnabled
      ? Promise.resolve(false)
      : LedgerFeatures.identity.ensureServerAdminSession(u, pw).catch(() => false);
    const smsServerReady = await smsServerSessionPromise;
    if (serverEnabled && loadAutoSMS() && !smsServerReady && !isLocalFileMode()) {
      showToast('⚠️ SMS સર્વરમાં લોગિન થયું નહીં');
    }
  } else {
    window.aymSetServerSessionToken('');
    smsServerSessionPromise = (isLocalFileMode() || (typeof nsServerApiOn === 'function' && !nsServerApiOn()))
      ? Promise.resolve(false)
      : window.aymServerFetch('/api/auth/logout', { method: 'POST' }).then(() => false).catch(() => false);
    await smsServerSessionPromise;
  }
  $('#loginOverlay').classList.add('is-hidden');
  $('#app').classList.remove('is-hidden');
  document.body.classList.remove('aym-scroll-locked');
  updateUserBadge();
  try { if (typeof aymApplyBootHash === 'function') aymApplyBootHash(); } catch (e) {}
  if (isParty() || (isViewer() && getCurrentPartyId() && !(window.aymCanViewAll && window.aymCanViewAll()))) {
    const pid = getCurrentPartyId();
    if (pid) {
      const p = getParty(pid);
      if (p) {
        activeFilters.partyName = p.name;
        $('#partySearchInput').value = p.name;
        updatePartyFilterInfo();
      }
    }
    $('#partySearchInput').disabled = true;
    $('#partySearchInput').classList.add('party-search-readonly');
  }
  updateAdminButtons();
  initApp();
  if (isViewer()) applyViewerMode();
  showToast('✅ સ્વાગત છે, ' + (u.name || u.username) + '!');
};
LedgerFeatures.identity.doLogout = function () {
  /* A cloud Party session is signed out by the Party module; an Admin by this page. Deciding
     that from `window.aymPartyReadOnlyCloud` alone was the cross-talk: once a Party portal had
     been opened in the page, the Admin's own log-out button cleared the Party session and
     reloaded instead of ending the Admin session. */
  var partyDoor = !!(window.aymPartyReadOnlyCloud && typeof currentSession !== 'undefined' && currentSession && currentSession.role === 'party');
  if (partyDoor) { try { window.AYMPO.signOutPhone(); } catch (e) {} location.reload(); return; }
  try { localStorage.removeItem('aym_login_door_v1'); } catch (e) {}
  if (confirm('લોગ આઉટ કરવું?')) {
    try { if (window.AYMPO && typeof window.AYMPO.signOutPhone === 'function') window.AYMPO.signOutPhone(); } catch (e) {}
    if (!isLocalFileMode() && typeof nsServerApiOn === 'function' && nsServerApiOn()) {
      window.aymServerFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    }
    if (typeof window.aymSetServerSessionToken === 'function') window.aymSetServerSessionToken('');
    closeEntryPenaltyPicker();
    try { if (typeof clearGeneratedReport === 'function') clearGeneratedReport(false); window.__aymReportPrintEntries = null; } catch (_) {}
    ['msgList', 'msgPartyList', 'msgPartySelector'].forEach(id => { const el = document.getElementById(id); if (el) el.replaceChildren(); });
    const msgInput = document.getElementById('msgInput'); if (msgInput) msgInput.value = '';
    window.__aymPartyReqMsgs = []; window.__aymMyReqMsgs = [];
    const backupModal = document.getElementById('aymLatestBackupModal'); if (backupModal) backupModal.remove();
    ['customModuleTableBody','customModuleSummaryLine','moduleDetailContent','aymCheckBody','aymCheckChips','aymDistReportBody'].forEach(id => { const el = document.getElementById(id); if (el) el.replaceChildren(); });
    document.querySelectorAll('.modal-overlay:not(#loanAcceptModal),.entry-modal-overlay').forEach(modal => modal.classList.add('is-hidden'));
    document.getElementById('loanAcceptModal').classList.add('is-hidden');
    closeSidebar();
    currentSession = null;
    save(S.session, null);
    $('#app').classList.add('is-hidden');
    $('#loginOverlay').classList.remove('is-hidden');
    document.body.classList.remove('aym-scroll-locked');
    $('#loginUsername').value = '';
    $('#loginPassword').value = '';
    $('#loginError').textContent = '';
    showLoginForm();
    stopLiveClock();
    if (midnightTimeoutId) {
      clearTimeout(midnightTimeoutId);
      midnightTimeoutId = null;
    }
    $('#entryFormModal').classList.add('is-hidden');
    $('#settingsModal').classList.add('is-hidden');
    $('#viewEntryModal').classList.add('is-hidden');
    $('#moduleDetailModal').classList.add('is-hidden');
    $('#moduleFormModal').classList.add('is-hidden');
    $('#modulePayModal').classList.add('is-hidden');
    $('#partySearchInput').disabled = false;
    $('#partySearchInput').classList.remove('party-search-readonly');
    activeFilters.partyName = '';
    activeFilters.accountType = 'all';
    updatePartyFilterInfo();
    document.querySelectorAll('.account-tab').forEach(b => b.classList.toggle('active', b.dataset.acc === 'all'));
    expandedPartyGroups.clear();
    showToast('👋 સાઇન આઉટ થયું');
  }
};
LedgerFeatures.identity.updateUserBadge = function () {
  if (!currentSession) return;
  const isAdm = isAdmin();
  const isView = isViewer();
  if (isView) {
    applyViewerMode();
    return;
  }
  restoreStandardSidebar();
  const navSettings = document.getElementById('navSettings');
  if (navSettings) navSettings.classList.toggle('is-hidden', !isAdm);
  const navLoanForm = document.getElementById('navLoanForm');
  if (navLoanForm) {
    let showLoan = false;
    if (isAdmin()) showLoan = true;else if (isViewer()) showLoan = true;else if (typeof window.aymPerm === 'function' && window.aymPerm('loan.approve')) showLoan = true;else if (isParty()) showLoan = partyHasVisibleLoanForms(getCurrentPartyId());
    navLoanForm.classList.toggle('is-hidden', !showLoan);
    if (!showLoan && typeof currentView !== 'undefined' && currentView === 'loanForm') switchView('home');
  }
    const navGc = document.getElementById('navGuarantorChange');
  if (navGc) {
    let showGc = false;
    if (isAdmin()) showGc = true;else if (isViewer()) showGc = true;else if (isParty()) showGc = partyHasVisibleLoanForms(getCurrentPartyId());
    navGc.classList.toggle('is-hidden', !showGc);
    if (!showGc && typeof currentView !== 'undefined' && currentView === 'guarantorChange') switchView('home');
  }
  const navAvailable = document.getElementById('navAvailableGuarantors');
  if (navAvailable) {
    const showAvailable = isAdmin() || (typeof window.aymPerm === 'function' && window.aymPerm('loan.approve')) || (isParty() && partyHasVisibleLoanForms(getCurrentPartyId()));
    navAvailable.classList.toggle('is-hidden', !showAvailable);
    if (!showAvailable && typeof currentView !== 'undefined' && currentView === 'availableGuarantors') switchView('home');
  }
  ['navLoanApplications', 'navPartyInbox'].forEach(function (id) { var b = document.getElementById(id); if (b) b.classList.toggle('is-hidden', !isAdm); });
};
LedgerFeatures.identity.updateAdminButtons = function () {
  const admin = isAdmin();
  const viewer = isViewer();
  const dashboard = document.getElementById('dashboardContainer');
  if (dashboard) dashboard.classList.toggle('is-hidden', !(admin || viewer));
  const partyOptions = document.getElementById('partyDetailOptions');
  if (partyOptions) partyOptions.classList.toggle('is-hidden', admin);
  const accTabsHome = document.getElementById('accountTabsHome');
  if (accTabsHome) accTabsHome.classList.toggle('is-hidden', !(admin || viewer));
  const addModuleBtn = document.getElementById('addCustomModuleRecordBtn');
  if (addModuleBtn) addModuleBtn.classList.toggle('is-hidden', !admin);
  document.querySelectorAll('.btn-edit, .btn-danger, .btn-remove-row, .btn-add-row, .btn-add-entry, .btn-new-entry, .btn-clear-date').forEach(b => {
    const protectedView = b.closest('.settings-sidebar') || b.closest('#viewLoanForm') || b.closest('#viewGuarantorChange');
    b.classList.toggle('is-viewer-hidden', viewer && !protectedView);
  });
  if (viewer) {
    const fab = document.getElementById('fabAddEntry');
    if (fab) fab.classList.add('is-hidden');
  }
  updateFabVisibility();
};
LedgerFeatures.identity.showLoginForm = function () {
  hideAdminRecoveryBox();
  $('#loginFormBlock').classList.remove('is-hidden');
  $('#signupFormBlock').classList.add('is-hidden');
  $('#forgotFormBlock').classList.add('is-hidden');
  $('#verifyMobileBlock').classList.add('is-hidden');
  const role = getLoginRole();
  /* one door, one wording: the placeholder comes from the language table and names no role,
     so an Admin is not told to type a "registered mobile" and a Party is not told to type an
     "admin username" — the field takes either, and aymRefreshLoginCopy() paints it */
  document.querySelectorAll('#verifyMobileBlock .verify-success').forEach(el => el.remove());
  document.getElementById('verifyStep1').classList.remove('is-hidden');
  document.getElementById('verifyStep2').classList.add('is-hidden');
  $('#loginError').textContent = '';
  $('#signupError').textContent = '';
  $('#forgotError').textContent = '';
  $('#verifyError').textContent = '';
  $('#verifyStep2Error').textContent = '';
  $('#loginUsername').focus();
};
LedgerFeatures.identity.showSignupForm = function () {
  $('#loginFormBlock').classList.add('is-hidden');
  $('#signupFormBlock').classList.remove('is-hidden');
  hideAdminRecoveryBox();
  $('#forgotFormBlock').classList.add('is-hidden');
  $('#verifyMobileBlock').classList.add('is-hidden');
  $('#signupError').textContent = '';
  $('#signupName').focus();
};
/* v1.2.127: Admin restore is the card's fourth panel. `#forgotFormBlock` closes the other panels
   when it opens, so the restore box has to be closed by them too — and by `showLoginForm`, which is
   what its own `લોગિન પર પાછા` link calls. The box is the card's own markup now, not script-built:
   its labels arrive in the chosen language before boot finishes, and the card's field, button and
   link-row styles reach it without a single rule of its own. */
function hideAdminRecoveryBox() {
  const box = $('#adminRecoveryBlock');
  if (box) box.classList.add('is-hidden');
}
LedgerFeatures.identity.showForgotForm = function () {
  $('#loginFormBlock').classList.add('is-hidden');
  $('#signupFormBlock').classList.add('is-hidden');
  $('#forgotFormBlock').classList.remove('is-hidden');
  hideAdminRecoveryBox();
  $('#verifyMobileBlock').classList.add('is-hidden');
  $('#forgotStep1').classList.remove('is-hidden');
  $('#forgotStep2').classList.add('is-hidden');
  $('#forgotStep3').classList.add('is-hidden');
  $('#forgotError').textContent = '';
  $('#forgotUsername').value = '';
  $('#forgotUsername').focus();
};
LedgerFeatures.identity.doSignup = function () {
  if (users.some(user => user && user.role === 'admin')) {
    $('#signupError').textContent = 'એડમિન એકાઉન્ટ પહેલેથી બનેલું છે — સાઇન ઇન કરો અથવા પાસવર્ડ રિકવર કરો.';
    return;
  }
  const name = $('#signupName').value.trim(),
    fatherName = (()=>{var _$;return (_$=$('#signupFatherName'))==null?void 0:_$.value.trim();})() || '',
    address = (()=>{var _$;return (_$=$('#signupAddress'))==null?void 0:_$.value.trim();})() || '',
    occupation = (()=>{var _$;return (_$=$('#signupOccupation'))==null?void 0:_$.value.trim();})() || '',
    username = $('#signupUsername').value.trim(),
    pw = $('#signupPassword').value,
    cpw = $('#signupConfirmPassword').value,
    sq = $('#signupSecurityQ').value,
    sa = $('#signupSecurityA').value.trim();
  if (!name || !username || !pw || !cpw || !sq || !sa) {
    $('#signupError').textContent = 'બધાં ખાનાં ભરવાં જરૂરી છે.';
    return;
  }
  if (pw.length < 8) {
    $('#signupError').textContent = 'પાસવર્ડ ઓછામાં ઓછા 8 અક્ષરનો હોવો જોઈએ.';
    return;
  }
  if (pw !== cpw) {
    $('#signupError').textContent = 'બંને પાસવર્ડ મળતા નથી.';
    return;
  }
  if (users.some(u => u.username === username)) {
    $('#signupError').textContent = 'આ યુઝરનેમ પહેલેથી વપરાયેલું છે.';
    return;
  }
  const newUserId = uid();
  users.push({
    id: newUserId,
    username,
    password: aymMakeHash(pw),
    name,
    role: 'admin',
    partyId: null,
    mobile: username,
    fatherName,
    address,
    occupation,
    securityQ: sq,
    securityA: aymMakeHash(sa.toLowerCase()),
    updatedAt: new Date().toISOString()
  });
  persistAll();
  showToast('✅ એકાઉન્ટ બન્યું — હવે સાઇન ઇન કરો.');
  showLoginForm();
  $('#loginUsername').value = username;
  $('#loginPassword').focus();
};
LedgerFeatures.identity.showVerifyMobileForm = function () {
  $('#loginFormBlock').classList.add('is-hidden');
  $('#signupFormBlock').classList.add('is-hidden');
  $('#forgotFormBlock').classList.add('is-hidden');
  $('#verifyMobileBlock').classList.remove('is-hidden');
  hideAdminRecoveryBox();
  $('#verifyStep1').classList.remove('is-hidden');
  $('#verifyStep2').classList.add('is-hidden');
  $('#verifyError').textContent = '';
  $('#verifyStep2Error').textContent = '';
  $('#verifyMobileInput').value = '';
  $('#verifyMobileInput').focus();
};
LedgerFeatures.identity.checkVerifyMobile = function () {
  const mobileInput = document.getElementById('verifyMobileInput');
  const mobile = normalizeMobile(mobileInput.value);
  if (!mobile) {
    document.getElementById('verifyError').textContent = 'મોબાઇલ નંબર લખો.';
    return;
  }
  mobileInput.value = mobile;
  const party = parties.find(p => normalizeMobile(p.mobile) === mobile);
  if (!party) {
    document.getElementById('verifyError').textContent = 'આ મોબાઇલ નંબર સભ્ય યાદીમાં નથી — એડમિનને કહો.';
    return;
  }
  const existingUser = users.find(u => u.username === mobile && u.role === 'party');
  if (existingUser) {
    document.getElementById('verifyError').innerHTML = '✅ એકાઉન્ટ બનેલું છે. <a href="#" class="verify-sign-in-link" data-aym-click="acf79033">સાઇન ઇન કરો</a>.';
    return;
  }
  const existingPartyUser = users.find(u => u.partyId === party.id && u.role === 'party');
  if (existingPartyUser) {
    document.getElementById('verifyError').innerHTML = '✅ એકાઉન્ટ બનેલું છે. <a href="#" class="verify-sign-in-link" data-aym-click="acf79033">સાઇન ઇન કરો</a>.';
    return;
  }
  document.getElementById('verifyError').textContent = '';
  document.getElementById('verifyStep1').classList.add('is-hidden');
  document.getElementById('verifyStep2').classList.remove('is-hidden');
  document.getElementById('verifyPartyName').value = '';
  document.getElementById('verifyFatherName').value = '';
  document.getElementById('verifyPartyAddress').value = '';
  document.getElementById('verifyPartyOccupation').value = '';
  document.getElementById('verifyPassword').value = '';
  document.getElementById('verifyConfirmPassword').value = '';
  document.getElementById('verifySecurityQ').value = '';
  document.getElementById('verifySecurityA').value = '';
  document.getElementById('verifyStep2Error').textContent = '';
  document.getElementById('verifyPassword').focus();
  document.getElementById('verifyMobileInput').dataset.partyId = party.id;
  document.getElementById('verifyMobileInput').dataset.partyName = party.name;
  document.getElementById('verifyPartyName').value = party.name || '';
  document.getElementById('verifyFatherName').value = party.fatherName || party.guardianName || '';
  document.getElementById('verifyPartyAddress').value = party.address || '';
  document.getElementById('verifyPartyOccupation').value = party.occupation || '';
};
LedgerFeatures.identity.completeVerifyMobile = function () {
  const partyId = document.getElementById('verifyMobileInput').dataset.partyId,
    partyName = document.getElementById('verifyMobileInput').dataset.partyName,
    mobile = document.getElementById('verifyMobileInput').value.trim();
  if (!partyId || !mobile) {
    document.getElementById('verifyStep2Error').textContent = 'સેશન પૂરું થયું — ફરી શરૂ કરો.';
    return;
  }
  const verifiedParty = parties.find(p => p.id === partyId && normalizeMobile(p.mobile) === normalizeMobile(mobile));
  if (!verifiedParty || users.some(u => u.partyId === partyId && u.role === 'party')) {
    document.getElementById('verifyStep2Error').textContent = 'વેરિફિકેશનનો સમય પૂરો થયો અથવા એકાઉન્ટ પહેલેથી છે — ફરી શરૂ કરો.';
    return;
  }
  const fullName = document.getElementById('verifyPartyName').value.trim();
  const fatherName = document.getElementById('verifyFatherName').value.trim();
  const address = document.getElementById('verifyPartyAddress').value.trim();
  const occupation = document.getElementById('verifyPartyOccupation').value.trim();
  if (!fullName || !fatherName || !address) {
    document.getElementById('verifyStep2Error').textContent = 'નામ, પિતાનું નામ અને સરનામું જરૂરી છે.';
    return;
  }
  const pw = document.getElementById('verifyPassword').value,
    cpw = document.getElementById('verifyConfirmPassword').value,
    sq = document.getElementById('verifySecurityQ').value,
    sa = document.getElementById('verifySecurityA').value.trim();
  if (!pw || pw.length < 8) {
    document.getElementById('verifyStep2Error').textContent = 'ઓછામાં ઓછા 8 અક્ષરનો પાસવર્ડ રાખો.';
    return;
  }
  if (pw !== cpw) {
    document.getElementById('verifyStep2Error').textContent = 'Passwords do not match.';
    return;
  }
  if (!sq || !sa) {
    document.getElementById('verifyStep2Error').textContent = 'Security Q&A required.';
    return;
  }
  if (users.some(u => u.username === mobile && u.role === 'party')) {
    document.getElementById('verifyStep2Error').innerHTML = '⚠️ Exists.';
    return;
  }
  verifiedParty.name = window.aymCapitalName(fullName);
  verifiedParty.fatherName = fatherName;
  verifiedParty.guardianName = fatherName;
  verifiedParty.address = address;
  verifiedParty.occupation = occupation;
  users.push({
    id: uid(),
    username: mobile,
    password: aymMakeHash(pw),
    name: fullName,
    role: 'party',
    partyId,
    mobile,
    securityQ: sq,
    securityA: aymMakeHash(sa.toLowerCase()),
    updatedAt: new Date().toISOString()
  });
  verifiedParty.updatedAt = new Date().toISOString();
  persistAll();
  populatePartyList();
  renderSettingsParties();
  document.getElementById('verifyStep2').classList.add('is-hidden');
  const msg = document.createElement('div');
  msg.className = 'verify-success';
  msg.innerHTML = '<i class="fas fa-check-circle"></i> Account created!';
  document.getElementById('verifyMobileBlock').appendChild(msg);
  setTimeout(() => {
    showLoginForm();
    document.getElementById('loginUsername').value = mobile;
    document.getElementById('loginPassword').focus();
    showToast('✅ બની ગયું!');
  }, 1500);
};
LedgerFeatures.identity.checkForgotUser = function () {
  const username = $('#forgotUsername').value.trim();
  if (!username) {
    $('#forgotError').textContent = 'યુઝરનેમ / મોબાઇલ લખો.';
    return;
  }
  let u = users.find(x => x.username === username);
  if (!u && !username.startsWith('+91')) u = users.find(x => x.username === '+91' + username);
  if (!u && username.startsWith('+91')) u = users.find(x => x.username === username.substring(3));
  const _forgotDigits = username.replace(/\D/g, '');
  if (!u && _forgotDigits.length >= 6) u = users.find(x => x.username.replace(/\D/g, '') === _forgotDigits);
  if (!u) {
    $('#forgotError').textContent = 'એકાઉન્ટ મળ્યું નથી.';
    return;
  }
  if (!u.securityQ || !u.securityA) {
    $('#forgotError').textContent = 'આ એકાઉન્ટમાં સિક્યોરિટી પ્રશ્ન સેટ નથી.';
    return;
  }
  forgotTargetUser = u;
  $('#forgotError').textContent = '';
  $('#forgotStep1').classList.add('is-hidden');
  $('#forgotStep2').classList.remove('is-hidden');
  $('#forgotSecurityQ').textContent = u.securityQ;
  $('#forgotSecurityA').value = '';
  $('#forgotNewPassword').value = '';
  $('#forgotSecurityA').focus();
};
LedgerFeatures.identity.doResetPassword = function () {
  if (!forgotTargetUser) return;
  const sa = $('#forgotSecurityA').value.trim().toLowerCase(),
    np = $('#forgotNewPassword').value;
  if (!sa || !np) {
    $('#forgotError').textContent = 'બધું ભરો.';
    return;
  }
  if (np.length < 8) {
    $('#forgotError').textContent = 'ઓછામાં ઓછા 8 અક્ષરનો પાસવર્ડ રાખો.';
    return;
  }
  if (!aymPwMatches(forgotTargetUser.securityA, sa)) {
    $('#forgotError').textContent = 'જવાબ ખોટો છે.';
    return;
  }
  forgotTargetUser.password = aymMakeHash(np);
  forgotTargetUser.updatedAt = new Date().toISOString();
  persistAll();
  $('#forgotStep2').classList.add('is-hidden');
  $('#forgotStep3').classList.remove('is-hidden');
  $('#forgotError').textContent = '';
  forgotTargetUser = null;
  showToast('🔑 પાસવર્ડ રીસેટ થયો!');
};
LedgerFeatures.identity.persistSession = function () {
  return save(S.session, currentSession);
};

// SOURCE: src/features/settings.js
/** settings feature. State is supplied by the shared runtime; no startup side effects here. */
LedgerFeatures.settings = Object.create(null);
LedgerFeatures.settings.updatePartyFilterInfo = function () {
  const el = $('#partyFilterInfo');
  if (el) { el.textContent = ''; if (activeFilters.partyName) { el.appendChild(document.createTextNode('સભ્ય ફિલ્ટર: ')); const name = document.createElement('span'); name.className = 'user-content'; name.textContent = activeFilters.partyName; el.appendChild(name); } }
  if (window.AYM_MEMBER_FEE && typeof window.AYM_MEMBER_FEE.renderLedgerDueCard === 'function') {
    window.AYM_MEMBER_FEE.renderLedgerDueCard();
  }
};
LedgerFeatures.settings.getAutofillParties = function () {
  return parties.filter(p => isValidPartyForList(p));
};
LedgerFeatures.settings.getPartyTotalOutstanding = function (partyId) {
  return getPartyModuleRecords(partyId).filter(r => !aymIsVoidedLoanRecord(r)).reduce((s, r) => s + getRecordOutstanding(r), 0);
};
/* ---- Party main page: Outstanding, Income, Expense — always all three ----
   A Party opens "મુખ્ય પાનું" to answer three questions: what is still owed,
   what came in and what went out. A build that shipped the "કુલ બાકી" card
   alone (or a shell whose other two cards were hidden) left the Party with a
   single number and no way to see the two that explain it. The row is therefore
   completed here instead of being assumed: a missing card is built from the same
   markup, a hidden one is shown again, and the order is fixed as
   Outstanding → Income → Expense. Nothing is written unless it is wrong, so the
   animation and the ids the rest of the app reads stay untouched. */
function aymPartyKpiCards() {
  return [
    { id: 'partyNetBalance', cls: 'balance', label: 'કુલ બાકી', icon: 'fa-scale-balanced' },
    { id: 'partyTotalIncome', cls: 'income', label: 'મારી આવક', icon: 'fa-arrow-trend-up' },
    { id: 'partyTotalExpense', cls: 'expense', label: 'મારો ખર્ચ', icon: 'fa-arrow-trend-down' }
  ];
}
function aymEnsurePartyKpiRow() {
  const view = document.getElementById('viewPartyDashboard');
  if (!view) return null;
  let grid = view.querySelector('.party-dash-grid');
  if (!grid) {
    grid = document.createElement('div');
    grid.className = 'party-dash-grid';
    view.insertBefore(grid, view.firstChild);
  }
  const wanted = [];
  aymPartyKpiCards().forEach(def => {
    const valueEl = document.getElementById(def.id);
    let card = valueEl && valueEl.closest ? valueEl.closest('.dash-card') : null;
    if (!card) {
      card = document.createElement('div');
      card.className = 'dash-card ' + def.cls;
      card.innerHTML = '<div class="dash-icon"><i class="fas ' + def.icon + '" aria-hidden="true"></i></div>' +
        '<div class="dash-label">' + def.label + '</div>' +
        '<div class="dash-value" id="' + def.id + '">₹0.00</div>';
      grid.appendChild(card);
    }
    /* A card hidden by the shell must come back: the number is the point. */
    card.classList.remove('is-hidden');
    if (card.parentNode !== grid) grid.appendChild(card);
    wanted.push(card);
  });
  const shown = Array.prototype.filter.call(grid.children, el => el.classList && el.classList.contains('dash-card'));
  if (shown.length !== wanted.length || shown.some((el, i) => el !== wanted[i])) {
    wanted.forEach(card => grid.appendChild(card));
  }
  return grid;
}

LedgerFeatures.settings.updatePartyDashboard = function () {
  if (!currentSession) return;
  const pid = getCurrentPartyId();
  if (!pid) return;
  try { aymEnsurePartyKpiRow(); } catch (err) {}
  /* The Party page decides the chrome as well as the numbers, so a session that
     reaches it without a switchView() still loses the Admin account tabs. */
  try { if (window.LedgerFeatures && LedgerFeatures.shell && LedgerFeatures.shell.syncPartyChrome) LedgerFeatures.shell.syncPartyChrome(); } catch (err) {}
  let myEntries = entries.filter(e => e.partyId === pid && !aymIsVoidedLoanEntry(e));
  /* A Party's three figures are their whole account, always. The account tabs
     belong to the Admin ledger and no longer appear on this page, so a filter
     left behind by an admin session must not narrow what a Party is shown. */
  if (isAdmin() && activeFilters.accountType && activeFilters.accountType !== 'all') {
    myEntries = myEntries.filter(e => (e.accountType || 'cash') === activeFilters.accountType);
  }
  myEntries.sort((a, b) => new Date(b.date) - new Date(a.date));
  let inc = 0,
    exp = 0;
  myEntries.forEach(e => { if (aymExcludedFromTotals(e)) return; e.type === 'income' ? inc += parseFloat(e.amount) || 0 : exp += parseFloat(e.amount) || 0; });
  const bal = inc - exp;
  animateNumber('partyTotalIncome', inc);
  animateNumber('partyTotalExpense', exp);
  animateNumber('partyNetBalance', bal);
  const nb = document.getElementById('partyNetBalance');
  if (nb) nb.classList.toggle('is-negative-balance', bal < 0);
  const list = document.getElementById('partyRecentList');
  if (!list) return;
  const recent = myEntries.slice(0, 10);
  if (!recent.length) {
    list.innerHTML = '<li class="party-recent-empty">No entries yet</li>';
  } else {
    list.innerHTML = recent.map(e => {
      const cat = getCat(e.categoryId);
      return `<li data-aym-click="bee619c4" data-aym-args="${encodeURIComponent(JSON.stringify([e.id]))}"><div class="rc-info"><div class="rc-cat">${esc(cat ? cat.name : '—')}${aymPendingBadge(e)}</div><div class="rc-date">${fmtDate(e.date)} · ${esc(e.paymentMode || '—')}</div></div><div class="rc-amt ${e.type ==='income' ? 'inc' : 'exp'}">${e.type === 'income' ? '+' : '−'}₹${fmtAmt(e.amount)}</div></li>`;
    }).join('');
  }
  updateUnreadBadge();
  if (window.AYM_MEMBER_FEE && typeof window.AYM_MEMBER_FEE.renderPartyPortalCard === 'function') {
    window.AYM_MEMBER_FEE.renderPartyPortalCard();
  }
};
LedgerFeatures.settings.isValidPartyName = /* ===== નામ ફિલ્ટર ===== */
function (name) {
  if (!name || typeof name !== 'string') return false;
  const t = name.trim();
  if (t.length < 1) return false;
  if (/^[.\-_\s]+$/.test(t)) return false;
  if (/^[\d\s\-_.+]+$/.test(t)) return false;
  if (/[.]{3,}/.test(t)) return false;
  return true;
};
LedgerFeatures.settings.isValidPartyForList = function (p) {
  return p && p.id && isValidPartyName(p.name);
};
LedgerFeatures.settings.getFilteredParties = function () {
  return parties.filter(isValidPartyForList);
};
LedgerFeatures.settings.getFilteredPartyOptions = function () {
  return parties.filter(p => isValidPartyForList(p)).map(p => ({
    id: p.id,
    name: p.name,
    mobile: p.mobile || ''
  }));
}

/* ===== પાર્ટીના જામીનદાર રોલ શોધો ===== */;
LedgerFeatures.settings.renderPartyTableHead = function () {
  $('#mainTableHead').innerHTML = `<tr><th scope="col"><i class="fas fa-tags"></i> Category</th><th scope="col"><i class="fas fa-arrow-trend-up"></i> Income</th><th scope="col"><i class="fas fa-arrow-trend-down"></i> Expense</th><th scope="col"><i class="fas fa-scale-balanced"></i> Net</th></tr>`;
};
LedgerFeatures.settings.updatePartyGroupSortIndicators = function () {
  ['party', 'count', 'income', 'expense', 'net'].forEach(k => {
    const el = document.getElementById('pgs-' + k);
    if (el) {
      if (partyGroupSortState.key === k) {
        el.textContent = partyGroupSortState.direction === 'asc' ? '▲' : '▼';
      } else {
        el.textContent = '▽';
      }
    }
  });
};
LedgerFeatures.settings.handlePartyGroupSort = function (key) {
  if (partyGroupSortState.key === key) partyGroupSortState.direction = partyGroupSortState.direction === 'asc' ? 'desc' : 'asc';else {
    partyGroupSortState.key = key;
    partyGroupSortState.direction = 'asc';
  }
  updatePartyGroupSortIndicators();
  renderPartyGroupsTable();
};
LedgerFeatures.settings.renderPartyGroupsTable = function () {
  const filtered = getFiltered();
  const groups = Object.create(null);
  filtered.forEach(e => {
    const pid = e.partyId;
    if (!pid) return;
    if (!groups[pid]) groups[pid] = {
      partyId: pid,
      party: getParty(pid) || {
        name: 'Unknown'
      },
      entries: [],
      income: 0,
      expense: 0,
      latestDate: ''
    };
    groups[pid].entries.push(e);
    if (!aymExcludedFromTotals(e)) { if (e.type === 'income') groups[pid].income += parseFloat(e.amount) || 0;else groups[pid].expense += parseFloat(e.amount) || 0; }
    const d = e.date || '';
    if (d > groups[pid].latestDate) groups[pid].latestDate = d;
  });
  const arr = Object.values(groups);
  arr.forEach(g => g.entries.sort((a, b) => new Date(b.date) - new Date(a.date)));
  const {
    key,
    direction
  } = partyGroupSortState;
  const mult = direction === 'asc' ? 1 : -1;
  arr.sort((a, b) => {
    let va, vb;
    switch (key) {
      case 'party':
        va = (a.party.name || '').toLowerCase();
        vb = (b.party.name || '').toLowerCase();
        break;
      case 'income':
        va = a.income;
        vb = b.income;
        break;
      case 'expense':
        va = a.expense;
        vb = b.expense;
        break;
      case 'net':
        va = a.income - a.expense;
        vb = b.income - b.expense;
        break;
      case 'count':
        va = a.entries.length;
        vb = b.entries.length;
        break;
      default:
        va = a.latestDate || '';
        vb = b.latestDate || '';
    }
    if (typeof va === 'string') {
      if (va === vb) return 0;
      return mult * va.localeCompare(vb);
    }
    return mult * (va - vb);
  });
  const tbody = $('#tableBody');
  if (!arr.length) {
    tbody.innerHTML = '<tr class="no-data"><td colspan="5">No entries.</td></tr>';
    $('#resultCount').textContent = '';
    updateDashboard();
    updateCategorySummary();
    updateTotalEntriesCount();
    return;
  }
  tbody.innerHTML = arr.map(g => {
    const net = g.income - g.expense;
    const netClass = net >= 0 ? 'amount-income' : 'amount-expense';
    const isExpanded = expandedPartyGroups.has(g.partyId);
    const outTotal = getPartyTotalOutstanding(g.partyId);
    const penalty = getPartyTotalPenalty(g.partyId);
    let badges = '';
    if (outTotal > 0.005) badges += ` <span class="badge badge-expense party-group-outstanding-badge">🏦 ₹${fmtAmt(outTotal)}</span>`;
    if (penalty > 0.005) badges += ` <span class="badge party-group-penalty-badge">⚠️ ₹${fmtAmt(penalty)}</span>`;
    return `<tr tabindex="0" class="party-group-row${isExpanded ?' expanded' : ''}" data-party-id="${esc(g.partyId)}" data-aym-click="6871c883" data-aym-args="${encodeURIComponent(JSON.stringify([g.partyId]))}"><td><i class="fas fa-chevron-right party-chevron"></i><strong class="user-content">${esc(g.party.name)}</strong>${badges}</td><td class="party-group-count-cell"><span class="party-count-badge">${g.entries.length}</span></td><td class="amount-income">₹${fmtAmt(g.income)}</td><td class="amount-expense">₹${fmtAmt(g.expense)}</td><td class="${netClass} party-group-net-cell">₹${fmtAmt(net)}</td></tr>`;
  }).join('');
  const visiblePids = new Set(arr.map(g => g.partyId));
  Array.from(expandedPartyGroups).forEach(pid => {
    if (!visiblePids.has(pid)) expandedPartyGroups.delete(pid);
  });
  expandedPartyGroups.forEach(pid => {
    const row = tbody.querySelector(`.party-group-row[data-party-id="${pid}"]`);
    if (row) insertPartyDetailRow(pid, row, true);
  });
  $('#resultCount').textContent = `${arr.length} part${arr.length > 1 ? 'ies' : 'y'} · ${filtered.length} entr${filtered.length > 1 ? 'ies' : 'y'}`;
  updateDashboard();
  updateCategorySummary();
  updateTotalEntriesCount();
};
LedgerFeatures.settings.insertPartyDetailRow = function (partyId, row, silent) {
  const nextRow = row.nextElementSibling;
  const hasDetail = nextRow && nextRow.classList.contains('party-detail-row') && nextRow.dataset.partyId === partyId;
  if (hasDetail) {
    if (silent) return;
    let n = nextRow;
    while (n && n.classList.contains('party-detail-row') && n.dataset.partyId === partyId) {
      const nx = n.nextElementSibling;
      n.remove();
      n = nx;
    }
    row.classList.remove('expanded');
    expandedPartyGroups.delete(partyId);
    return;
  }
  const filtered = getFiltered();
  const partyEntries = filtered.filter(e => e.partyId === partyId).sort((a, b) => new Date(b.date) - new Date(a.date));
  if (!partyEntries.length) return;
  const catGroups = {};
  partyEntries.forEach(e => {
    const cid = e.categoryId;
    if (!catGroups[cid]) {
      const cat = getCat(cid);
      catGroups[cid] = {
        catId: cid,
        cat: cat || {
          name: 'Unknown',
          type: 'expense'
        },
        entries: [],
        income: 0,
        expense: 0
      };
    }
    catGroups[cid].entries.push(e);
    if (!aymExcludedFromTotals(e)) { if (e.type === 'income') catGroups[cid].income += parseFloat(e.amount) || 0;else catGroups[cid].expense += parseFloat(e.amount) || 0; }
  });
  const catArr = Object.values(catGroups).sort((a, b) => {
    const ta = a.cat.type || 'expense',
      tb = b.cat.type || 'expense';
    if (ta !== tb) return ta === 'income' ? -1 : 1;
    return a.cat.name.localeCompare(b.cat.name);
  });
  let html = '';
  catArr.forEach(cg => {
    const isInc = cg.cat.type === 'income';
    const catAmount = isInc ? cg.income : cg.expense;
    html += `<tr class="party-detail-row party-cat-row" data-party-id="${esc(partyId)}"><td class="pc-cat-cell"><i class="fas fa-tag"></i><span class="user-content">${esc(cg.cat.name)}</span> <span class="badge ${isInc ?'badge-income' : 'badge-expense'}">${isInc ? 'Income' : 'Expense'}</span> <span class="party-count-badge">${cg.entries.length}</span></td><td></td><td class="amount-income">${isInc ? '₹' + fmtAmt(catAmount) : ''}</td><td class="amount-expense">${isInc ? '' : '₹' + fmtAmt(catAmount)}</td><td></td></tr>`;
    cg.entries.forEach(e => {
      const eIsInc = e.type === 'income';
      html += `<tr tabindex="0" class="party-detail-row party-entry-row" data-party-id="${esc(partyId)}" data-aym-click="cfa142e8" data-aym-args="${encodeURIComponent(JSON.stringify([e.id]))}"><td colspan="5"><div class="pe-inner"><span class="pe-date"><i class="fas fa-calendar-alt"></i> ${fmtDate(e.date)} <i class="fas fa-chevron-right pe-chevron"></i></span>${aymPendingBadge(e)}<span class="pe-remarks user-content">${e.remarks ? `<i class="fas fa-comment"></i>${esc(e.remarks)}` : ''}</span><span class="pe-amount ${eIsInc ?'amount-income' : 'amount-expense'}">₹${fmtAmt(e.amount)}</span><span class="pe-mode user-content">${esc(e.paymentMode || '—')}</span>${e.voucherNo ? `<span class="pe-doc user-content">#${esc(e.voucherNo)}</span>` : ''}</div></td></tr>`;
    });
  });
  row.insertAdjacentHTML('afterend', html);
  row.classList.add('expanded');
  expandedPartyGroups.add(partyId);
};
LedgerFeatures.settings.togglePartyGroupExpand = function (partyId, row) {
  insertPartyDetailRow(partyId, row, false);
};
LedgerFeatures.settings.toggleCategoryDetail = function (catId, row) {
  if (isAdmin() || isViewer()) return;
  const existingDetail = row.nextElementSibling;
  if (existingDetail && existingDetail.classList.contains('detail-row')) {
    existingDetail.remove();
    return;
  }
  const f = getFiltered();
  const catEntries = f.filter(e => e.categoryId === catId).sort((a, b) => new Date(b.date) - new Date(a.date));
  if (!catEntries.length) return;
  const detailTr = document.createElement('tr');
  detailTr.className = 'detail-row';
  detailTr.innerHTML = `<td colspan="4" class="detail-row-cell"><div class="detail-row-scroll"><table class="detail-table"><thead><tr><th scope="col">Date</th><th scope="col">Type</th><th scope="col">Amount</th><th scope="col">Mode</th><th scope="col">Doc</th><th scope="col">Remarks</th></tr></thead><tbody>${catEntries.map(e => `<tr class="detail-row-entry" data-aym-click="cfa142e8" data-aym-args="${encodeURIComponent(JSON.stringify([e.id]))}"><td>${fmtDate(e.date)}</td><td><span class="badge ${e.type ==='income' ? 'badge-income' : 'badge-expense'}">${e.type === 'income' ? 'Inc' : 'Exp'}</span></td><td class="${e.type ==='income' ? 'amount-income' : 'amount-expense'}">₹${fmtAmt(e.amount)}</td><td>${esc(e.paymentMode || '—')}</td><td>${esc(e.voucherNo || '—')}</td><td>${esc(e.remarks || '—')}${aymPendingBadge(e)}</td></tr>`).join('')}</tbody></table></div></td>`;
  row.insertAdjacentElement('afterend', detailTr);
};
LedgerFeatures.settings.addPartyFromSettings = function () {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const mi = $('#newPartyMobile');
  if (mi && mi.value) mi.value = normalizeMobile(mi.value);
  const n = window.aymCapitalName($('#newPartyName').value);
  if (!n) return showToast('⚠️ નામ જરૂરી');
  if (!isValidPartyName(n)) return showToast('⚠️ અયોગ્ય નામ');
  if (findParty(n)) return showToast('⚠️ પહેલેથી છે');
  if (mi.value && mobileInUse(mi.value)) return showToast('⚠️ આ મોબાઇલ પહેલેથી વપરાયેલો છે');
  const categoryId = (()=>{var _$;return (_$=$('#newPartyCategory'))==null?void 0:_$.value;})() || '';
  const category = getCat(categoryId);
  const type = category && (category.type === 'income' || category.type === 'expense') ? category.type : '';
  if (!category || category.hidden || !type) return showToast('⚠️ કેટેગરી પસંદ કરો');
  const bi = $('#newPartyBirth');
  const birthDate = bi ? String(bi.value || '').trim() : '';
  if (birthDate && !window.aymValidBirthDate(birthDate)) return showToast('⚠️ સાચી જન્મ તારીખ પસંદ કરો (1900 પહેલાંની કે ભવિષ્યની તારીખ ન ચાલે).');
  const newParty = {
    id: uid(),
    name: n,
    mobile: mi.value || '',
    defaultType: type,
    defaultCategoryId: category.id
  };
  if (birthDate) newParty.birthDate = birthDate;
  parties.push(newParty);
  persistAll();
  populatePartyList();
  renderCategoryMultiDropdown();
  if (isAdmin() || isViewer()) renderTable();else renderPartyCategoryReport();
  /* સેટિંગની યાદી તરત ફરી દેખાય (પહેલાં નવી પાર્ટી ત્યાં દેખાતી ન હતી) */
  const searchBox = document.getElementById('aymPartySearch');
  if (searchBox && searchBox.value) { searchBox.value = ''; if (window.aymFilterParties) window.aymFilterParties(''); }
  if (typeof renderSettingsParties === 'function') renderSettingsParties();
  $('#newPartyName').value = '';
  $('#newPartyMobile').value = '';
  if (bi) bi.value = '';
  LedgerFeatures.settings.updatePartyCategoryOptions('settingsParty');
  $('#newPartyCategory').value = '';
  showToast('✅ સભ્ય ઉમેરાયો');
  /* નવી પંક્તિ પર ઝલક + સ્ક્રોલ */
  setTimeout(function () {
    const li = document.getElementById('party-item-' + newParty.id);
    if (li) {
      li.classList.add('aym-flash-new');
      try { li.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
      setTimeout(function () { li.classList.remove('aym-flash-new'); }, 2400);
    }
  }, 80);
  setTimeout(updateAllScrollHints, 160);
};
LedgerFeatures.settings.saveQuickParty = function () {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const mi = $('#quickPartyMobile');
  if (mi && mi.value) mi.value = normalizeMobile(mi.value);
  const n = window.aymCapitalName($('#quickPartyName').value);
  if (!n) return showToast('⚠️ નામ જરૂરી');
  if (!isValidPartyName(n)) return showToast('⚠️ અયોગ્ય નામ');
  if (findParty(n)) return showToast('⚠️ પહેલેથી છે');
  if (mi.value && mobileInUse(mi.value)) return showToast('⚠️ આ મોબાઇલ પહેલેથી વપરાયેલો છે');
  const categoryId = (()=>{var _$;return (_$=$('#quickPartyCategory'))==null?void 0:_$.value;})() || '';
  const category = getCat(categoryId);
  const type = category && (category.type === 'income' || category.type === 'expense') ? category.type : '';
  if (!category || category.hidden || !type) return showToast('⚠️ કેટેગરી પસંદ કરો');
  const qbi = $('#quickPartyBirth');
  const birthDate = qbi ? String(qbi.value || '').trim() : '';
  if (birthDate && !window.aymValidBirthDate(birthDate)) return showToast('⚠️ સાચી જન્મ તારીખ પસંદ કરો (1900 પહેલાંની કે ભવિષ્યની તારીખ ન ચાલે).');
  const newParty = {
    id: uid(),
    name: n,
    mobile: mi.value || '',
    defaultType: type,
    defaultCategoryId: category.id
  };
  if (birthDate) newParty.birthDate = birthDate;
  parties.push(newParty);
  persistAll();
  populatePartyList();
  $('#entryPartyInput').value = n;
  renderCategoryMultiDropdown();
  if (isAdmin() || isViewer()) renderTable();else renderPartyCategoryReport();
  $('#quickPartyModal').classList.add('is-hidden');
  LedgerFeatures.entries.applyPartyDefaultCategory();
  showToast('✅ સભ્ય ઉમેરાયો');
  $('#entryVoucherNo').focus();
  if (typeof refreshEntryModulePanel === 'function') setTimeout(refreshEntryModulePanel, 100);
};
LedgerFeatures.settings.updateCategorySummary = function () {
  const f = getFiltered(),
    summary = $('#categorySummaryLine');
  if (summary) summary.innerHTML = buildSummaryHTML(f);
};
LedgerFeatures.settings.onPartySearchInput = function () {
  if (isParty()) return;
  activeFilters.partyName = $('#partySearchInput').value.trim();
  updatePartyFilterInfo();
  applyFilters();
};
LedgerFeatures.settings.toggleCategoryDropdown = function () {
  const dd = $('#categoryDropdown'),
    btn = $('#categoryMultiBtn');
  const open = !dd.classList.contains('is-hidden');
  dd.classList.toggle('is-hidden', open);
  btn.classList.toggle('active', !open);
  btn.setAttribute('aria-expanded', open ? 'false' : 'true');
};
LedgerFeatures.settings.renderCategoryMultiDropdown = function () {
  const dd = $('#categoryDropdown');
  if (!dd) return;
  let html = `<label class="multi-select-item multi-select-select-all" data-aym-click="7dcf9793"><span class="checkmark">${activeFilters.categories.size === categories.length ? '✓' : ''}</span><strong>Select All</strong></label>`;
  html += categories.map(c => {
    const checked = activeFilters.categories.has(c.id) ? 'selected' : '';
    return `<label class="multi-select-item ${checked}" data-cat-id="${c.id}" data-aym-click="3cacccce" data-aym-args="${encodeURIComponent(JSON.stringify([c.id]))}"><span class="checkmark"></span><span class="user-content">${esc(c.name)}</span></label>`;
  }).join('');
  dd.innerHTML = html;
  updateCatSelectedText();
};
LedgerFeatures.settings.toggleCategoryFilter = function (id, labelEl) {
  if (activeFilters.categories.has(id)) {
    activeFilters.categories.delete(id);
    labelEl.classList.remove('selected');
  } else {
    activeFilters.categories.add(id);
    labelEl.classList.add('selected');
  }
  updateCatSelectedText();
  applyFilters();
  renderCategoryMultiDropdown();
};
LedgerFeatures.settings.applyLogo = function () {
  const createLogo = (isLogin) => {
    const c = document.createDocumentFragment();
    const builtinLogo = (typeof window !== 'undefined' && window.BUILTIN_LOGO) ? window.BUILTIN_LOGO : '';
    const builtinLoginLogo = (typeof window !== 'undefined' && window.BUILTIN_LOGO_LOGIN) ? window.BUILTIN_LOGO_LOGIN : builtinLogo;
    const fallbackLogo = isLogin ? builtinLoginLogo : builtinLogo;
    if (isSafeLogoData(logoSettings.image) || fallbackLogo) {
      const image = document.createElement('img');
      image.src = isSafeLogoData(logoSettings.image) ? logoSettings.image : fallbackLogo;
      image.alt = 'Logo';
      c.appendChild(image);
    } else {
      const icon = document.createElement('i');
      icon.className = 'fas fa-landmark';
      c.appendChild(icon);
    }
    return c;
  };
  ['#logoIcon', '#loginLogoPreview', '#loanFormLogoBox', '#gcFormLogoBox', '#settingsLogoPreview'].forEach(sel => {
    const target = $(sel);
    if (target) target.replaceChildren(createLogo(sel === '#loginLogoPreview'));
  });
  const title = logoSettings.title || 'Ansar Yuva Mandal - Modasa';
  const titleElement = $('#logoTitle');
  if (titleElement) {
    const prefix = titleElement.querySelector('.brand-title-prefix');
    const lastWord = titleElement.querySelector('.brand-title-last');
    if (prefix && lastWord) {
      const splitAt = title.lastIndexOf(' ');
      prefix.textContent = splitAt >= 0 ? title.slice(0, splitAt + 1) : '';
      lastWord.textContent = splitAt >= 0 ? title.slice(splitAt + 1) : title;
    } else titleElement.textContent = title;
  }
  if ($('#loginOrgTitle')) $('#loginOrgTitle').textContent = title;
  document.title = (logoSettings.title || 'Organization') + ' - Smart Ledger';
};
LedgerFeatures.settings.addCategoryAmountRow = function (catId = '', amt = '') {
  $('#categoryAmountRows').appendChild(createRow(catId, amt));
  updateRemoveBtns();
  updateCatTotal();
  setTimeout(() => {
    const s = (()=>{var _$$lastElementChild;return (_$$lastElementChild=$('#categoryAmountRows').lastElementChild)==null?void 0:_$$lastElementChild.querySelector('.cat-select');})();
    if (s) s.focus();
  }, 80);
};
LedgerFeatures.settings.populatePartyList = function () {
  ['partyList', 'partySearchList', 'partyListForUser', 'reportPartyList'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = '';
  });
  const autofill = getAutofillParties();
  const nameOpts = autofill.map(p => `<option value="${esc(p.name)}">`).join('');
  const partyList = document.getElementById('partyList');
  if (partyList) partyList.innerHTML = nameOpts;
  const searchList = document.getElementById('partySearchList');
  if (searchList) searchList.innerHTML = nameOpts;
  const reportList = document.getElementById('reportPartyList');
  if (reportList) reportList.innerHTML = nameOpts;
  const userList = document.getElementById('partyListForUser');
  if (userList) {
    userList.innerHTML = autofill
      .map(p => `<option value="${esc(p.name)}" data-id="${esc(p.id)}">${esc(p.name)}${p.mobile ? ' - ' + esc(p.mobile) : ''}</option>`)
      .join('');
  }
};
LedgerFeatures.settings.quickAddParty = function () {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  $('#quickPartyName').value = '';
  $('#quickPartyMobile').value = '';
  const qbi = $('#quickPartyBirth');
  if (qbi) { qbi.max = new Date().toISOString().slice(0, 10); qbi.value = ''; }
  LedgerFeatures.settings.updatePartyCategoryOptions('quickParty');
  $('#quickPartyCategory').value = '';
  partyCategoryReturnTarget = '';
  $('#quickPartyModal').classList.remove('is-hidden');
  $('#quickPartyName').focus();
};
LedgerFeatures.settings.closeQuickParty = function () {
  $('#quickPartyModal').classList.add('is-hidden');
  $('#entryVoucherNo').focus();
};
LedgerFeatures.settings.quickAddCategory = function () {
  partyCategoryReturnTarget = '';
  LedgerFeatures.settings.lockQuickCategoryType(false);
  $('#quickCategoryName').value = '';
  quickCatSetType('income');
  $('#quickCategoryModal').classList.remove('is-hidden');
  $('#quickCategoryName').focus();
};
LedgerFeatures.settings.updatePartyCategoryOptions = function (target) {
  const settingsParty = target === 'settingsParty';
  const select = document.getElementById(settingsParty ? 'newPartyCategory' : 'quickPartyCategory');
  if (!select) return;
  const type = '';
  const selected = select.value;
  const available = categories.filter(c => c && !c.hidden && (!type || c.type === type));
  const placeholder = typeof window.aymTranslate === 'function' ? window.aymTranslate('-- કેટેગરી પસંદ કરો --') : '-- કેટેગરી પસંદ કરો --';
  const incomeLabel = typeof window.aymTranslate === 'function' ? window.aymTranslate('આવક') : 'આવક';
  const expenseLabel = typeof window.aymTranslate === 'function' ? window.aymTranslate('જાવક') : 'જાવક';
  select.innerHTML = `<option value="">${esc(placeholder)}</option>` +
    available.map(c => `<option value="${esc(c.id)}">${esc(c.name)}${type ? '' : ' · ' + (c.type === 'income' ? incomeLabel : expenseLabel)}</option>`).join('');
  if (available.some(c => c.id === selected)) select.value = selected;
};
LedgerFeatures.settings.lockQuickCategoryType = function (locked) {
  ['quickCatBtnIncome', 'quickCatBtnExpense'].forEach(id => {
    const button = document.getElementById(id);
    if (button) button.disabled = !!locked;
  });
};
LedgerFeatures.settings.quickAddPartyCategory = function (target) {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  if (target !== 'settingsParty' && target !== 'quickParty') return;
  partyCategoryReturnTarget = target;
  const categorySelect = document.getElementById(target === 'settingsParty' ? 'newPartyCategory' : 'quickPartyCategory');
  const selectedCategory = categorySelect && categorySelect.value ? getCat(categorySelect.value) : null;
  const chosenType = selectedCategory && selectedCategory.type;
  quickCatSetType(chosenType === 'expense' ? 'expense' : 'income');
  LedgerFeatures.settings.lockQuickCategoryType(false);
  $('#quickCategoryName').value = '';
  $('#quickCategoryModal').classList.remove('is-hidden');
  $('#quickCategoryName').focus();
};
LedgerFeatures.settings.closeQuickCategory = function () {
  const target = partyCategoryReturnTarget;
  partyCategoryReturnTarget = '';
  $('#quickCategoryModal').classList.add('is-hidden');
  LedgerFeatures.settings.lockQuickCategoryType(false);
  const select = target === 'settingsParty' ? $('#newPartyCategory') : target === 'quickParty' ? $('#quickPartyCategory') : null;
  if (select) select.focus(); else $('#entryVoucherNo').focus();
};
LedgerFeatures.settings.saveQuickCategory = function () {
  const n = $('#quickCategoryName').value.trim();
  if (!n) return showToast('⚠️ નામ જરૂરી');
  const duplicate = categories.find(c => !c.hidden && c.name.trim().toLowerCase() === n.toLowerCase() && c.type === quickCatType);
  if (duplicate) {
    if (partyCategoryReturnTarget) {
      const target = partyCategoryReturnTarget;
      LedgerFeatures.settings.updatePartyCategoryOptions(target);
      const select = target === 'settingsParty' ? $('#newPartyCategory') : $('#quickPartyCategory');
      select.value = duplicate.id;
      partyCategoryReturnTarget = '';
      $('#quickCategoryModal').classList.add('is-hidden');
      LedgerFeatures.settings.lockQuickCategoryType(false);
      showToast('⚠️ Category already exists');
      select.focus();
    } else showToast('⚠️ Category already exists');
    return;
  }
  const nc = {
    id: uid(),
    name: n,
    type: quickCatType
  };
  categories.push(nc);
  persistAll();
  refreshAllSelects();
  const target = partyCategoryReturnTarget;
  if (target) {
    LedgerFeatures.settings.updatePartyCategoryOptions(target);
    const select = target === 'settingsParty' ? $('#newPartyCategory') : $('#quickPartyCategory');
    select.value = nc.id;
    partyCategoryReturnTarget = '';
    LedgerFeatures.settings.lockQuickCategoryType(false);
    renderCategoryMultiDropdown();
    if (isAdmin() || isViewer()) renderTable(); else renderPartyCategoryReport();
    $('#quickCategoryModal').classList.add('is-hidden');
    showToast('✅ કેટેગરી ઉમેરાઈ');
    select.focus();
    if (typeof renderSettingsModules === 'function') renderSettingsModules();
    return;
  }
  const rows = $('#categoryAmountRows').querySelectorAll('.category-amount-row');
  let set = !1;
  rows.forEach(r => {
    if (!set) {
      const s = r.querySelector('.cat-select');
      if (s && !s.value) {
        s.value = nc.id;
        updateRowBadge(s);
        set = !0;
      }
    }
  });
  renderCategoryMultiDropdown();
  if (isAdmin() || isViewer()) renderTable();else renderPartyCategoryReport();
  $('#quickCategoryModal').classList.add('is-hidden');
  showToast('✅ કેટેગરી ઉમેરાઈ');
  $('#entryVoucherNo').focus();
  if (typeof renderSettingsModules === 'function') renderSettingsModules();
};
LedgerFeatures.settings.isSafeLogoData = function (image) {
  return typeof image === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(image);
};
LedgerFeatures.settings.renderLogoInto = function (target, image, fallbackClass = 'fas fa-book') {
  target.replaceChildren();
  if (isSafeLogoData(image)) {
    const img = document.createElement('img');
    img.src = image;
    img.alt = 'Logo';
    target.appendChild(img);
    return;
  }
  const icon = document.createElement('i');
  icon.className = fallbackClass;
  target.appendChild(icon);
};
LedgerFeatures.settings.updateLogoPreview = function () {
  const img = tempLogo !== null ? tempLogo : logoSettings.image;
  renderLogoInto($('#settingsLogoPreview'), img);
  renderLogoInto($('#loginLogoPreview'), img);
};
LedgerFeatures.settings.saveLogoSettings = function () {
  if (!isAdmin()) return showToast('🔒');
  const t = $('#logoTitleInput').value.trim();
  if (!t) return showToast('⚠️ શીર્ષક જરૂરી');
  logoSettings.image = tempLogo !== null ? tempLogo : logoSettings.image;
  logoSettings.title = t;
  persistAll();
  applyLogo();
  showToast('✅ સેવ થયું');
  tempLogo = null;
  updateLogoPreview();
};
LedgerFeatures.settings.resetLogoToDefault = function () {
  if (!isAdmin()) return;
  logoSettings = JSON.parse(JSON.stringify(D.logo));
  persistAll();
  applyLogo();
  tempLogo = null;
  $('#logoTitleInput').value = logoSettings.title;
  updateLogoPreview();
  showToast('🔄 રીસેટ થયું');
};
LedgerFeatures.settings.applyDisplayPreferences = function () {
  let prefs = {};
  try {
    prefs = JSON.parse(localStorage.getItem(DISPLAY_PREFERENCES_KEY) || '{}') || {};
  } catch (_) {}
  const density = prefs.density === 'comfortable' ? 'comfortable' : 'standard';
  document.body.dataset.density = density;
  document.body.classList.toggle('reduce-motion', prefs.reduceMotion === true);
  const dd = document.getElementById('displayDensity');
  if (dd) dd.value = density;
  const rm = document.getElementById('reduceMotion');
  if (rm) rm.checked = prefs.reduceMotion === true;
};
LedgerFeatures.settings.saveDisplayPreferences = function () {
  const prefs = {
    density: document.getElementById('displayDensity').value,
    reduceMotion: document.getElementById('reduceMotion').checked
  };
  try {
    localStorage.setItem(DISPLAY_PREFERENCES_KEY, JSON.stringify(prefs));
    applyDisplayPreferences();
    showToast('✅ દેખાવ સેવ થયો');
  } catch (_) {
    showToast('⚠️ આ ડિવાઇસ પર પસંદગી સેવ થઈ શકાઈ નથી');
  }
};
LedgerFeatures.settings.filterSettingsNavigation = function (value) {
  const query = String(value || '').trim().toLocaleLowerCase();
  let count = 0;
  document.querySelectorAll('#settingsNav .settings-group').forEach(group => {
    let matches = 0;
    group.querySelectorAll('button').forEach(button => {
      const match = !query || (button.textContent + ' ' + button.dataset.search).toLocaleLowerCase().includes(query);
      button.hidden = !match;
      if (match) matches++;
    });
    group.hidden = matches === 0;
    if (query && matches) group.open = true;
    count += matches;
  });
  document.getElementById('settingsNoResults').hidden = count > 0;
};
LedgerFeatures.settings.updateSettingsNavigation = function (tab) {
  const button = document.getElementById('tab' + tab.charAt(0).toUpperCase() + tab.slice(1));
  if (!button) return;
  const group = button.closest('details');
  if (group) group.open = true;
  const title = document.getElementById('settingsSectionTitle');
  title.hidden = false;
  title.textContent = button.textContent.trim();
  document.querySelectorAll('#settingsNav button').forEach(item => {
    if (item === button) item.setAttribute('aria-current', 'page');else item.removeAttribute('aria-current');
  });
};
LedgerFeatures.settings.setEntryCategoryShortcut = function (kind) {
  if (!isAdmin() || document.getElementById('editId').value) return showToast('⚠️ નવી એન્ટ્રીમાં આ શૉર્ટકટ વાપરો');
  const module = aymPrimaryLoanModule(customModules);
  const category = kind === 'penalty' ? categories.find(item => item.id === (module && module.penaltyCatId)) || (module ? categories.find(item => aymLoanPenaltyName(item)) : null) : categories.find(item => item.id === (module && module.recoveryCatId));
  if (!category) return showToast('⚠️ Settingsમાં લોનની કેટેગરી ગોઠવો');
  const rows = Array.from(document.querySelectorAll('#categoryAmountRows .category-amount-row'));
  let row = rows.find(item => item.querySelector('.cat-select').value === category.id) || rows.find(item => !item.querySelector('.cat-select').value && !item.querySelector('.amt-input').value);
  if (!row) {
    row = createRow(category.id, '');
    document.getElementById('categoryAmountRows').appendChild(row);
  }
  row.querySelector('.cat-select').value = category.id;
  updateRowBadge(row.querySelector('.cat-select'));
  updateRemoveBtns();
  updateCatTotal();
  row.querySelector('.amt-input').focus();
};
LedgerFeatures.settings.openSettings = function () {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  ensureProfileSettings();
  document.getElementById('settingsSearch').value = '';
  filterSettingsNavigation('');
  $('#settingsModal').classList.remove('is-hidden');
  switchSettingsTab(isAdmin() ? 'parties' : 'profile');
  renderSettingsParties();
  renderSettingsCategories();
  renderSettingsUsers();
  updateCloudUI();
  if (typeof renderSettingsModules === 'function') renderSettingsModules();
  if (typeof renderSettingsLoan === 'function') renderSettingsLoan();
  $('#logoTitleInput').value = logoSettings.title;
  tempLogo = null;
  updateLogoPreview();
  $('#logoFileInput').value = '';
  updateDateFormatInfo();
  updateTotalEntriesCount();
  loadAutoSMSCheckbox();
  setTimeout(updateAllScrollHints, 100);
};
LedgerFeatures.settings.closeSettings = function () {
  $('#settingsModal').classList.add('is-hidden');
  if ($('#entryVoucherNo')) $('#entryVoucherNo').focus();
};
LedgerFeatures.settings.switchSettingsTab = function (t) {
  if (t === 'categories' || t === 'modules') t = 'accounts'; // unified accounts screen
  settingsTab = t;
  updateSettingsNavigation(t);
  ['parties', 'accounts', 'loan', 'users', 'cloud', 'logo', 'reports', 'data', 'profile', 'appearance', 'print', 'update', 'appInstall'].forEach(k => {
    const id = 'tab' + k.charAt(0).toUpperCase() + k.slice(1);
    const el = document.getElementById(id);
    if (el) el.classList.toggle('active', k === t);
    const content = document.getElementById('settings' + k.charAt(0).toUpperCase() + k.slice(1));
    if (content) {
      if (k === t) {
        content.classList.add('active');
      } else {
        content.classList.remove('active');
      }
    }
  });
  if (t === 'parties') renderSettingsParties();else if (t === 'accounts') {
    if (typeof window.aymRenderAccounts === 'function') window.aymRenderAccounts();
  } else if (t === 'loan') {
    if (typeof renderSettingsLoan === 'function') renderSettingsLoan();
  } else if (t === 'users') renderSettingsUsers();else if (t === 'cloud') {
    updateCloudUI();
    loadAutoSMSCheckbox();
  } else if (t === 'reports') renderReportColSettings();else if (t === 'data') {
    updateDateFormatInfo();
    updateTotalEntriesCount();
    try { if (window.aymUpdateSimpleBackupStatus) window.aymUpdateSimpleBackupStatus(); } catch (e) {}
    try { if (window.aymPromoteStatusRefresh) window.aymPromoteStatusRefresh(); } catch (e) {}
    try { if (window.aymDataToolsRefresh) window.aymDataToolsRefresh(); } catch (e) {}
  } else if (t === 'profile') {
    const u = users.find(u => u.id === currentSession==null?void 0:currentSession.userId);
    if (u) {
      const nm = $('#settingsProfileName');
      if (nm) nm.value = u.name || '';
      $('#settingsProfileMobile').value = u.mobile || u.username || '';
      const pw = $('#settingsProfileNewPassword');
      if (pw) pw.value = '';
      const party = u.partyId ? getParty(u.partyId) : null;
      const fn = $('#settingsProfileFatherName');
      if (fn) fn.value = party ? (party.fatherName || party.guardianName || '') : '';
      const bd = $('#settingsProfileBirthDate');
      if (bd) { bd.max = new Date().toISOString().slice(0, 10); bd.value = party ? (party.birthDate || '') : ''; }
      const ad = $('#settingsProfileAddress');
      if (ad) ad.value = party ? (party.address || '') : '';
      const oc = $('#settingsProfileOccupation');
      if (oc) oc.value = party ? (party.occupation || '') : '';
    }
  }
  setTimeout(updateAllScrollHints, 60);
};
/* A Party who finished self-registration on their own phone has a server
   account, but this (Admin) device's local `users` may hold no entry for
   them — so "has a login" must also ask the server (cached in
   window.__aymPartyLoginStatus by aymRefreshPartyLoginStatus) and accept the
   party record's own registeredAt stamp, which both registration flows write
   and which reaches this device with the synced snapshot. Display only:
   a server login never fabricates a local user entry. */
function aymPartyLoginStatusMap() {
  try {
    const m = window.__aymPartyLoginStatus;
    return m && typeof m === 'object' ? m : {};
  } catch (e) { return {}; }
}
function aymPartyHasServerLogin(p) {
  if (!p) return false;
  if (p.registeredAt) return true;
  const hit = aymPartyLoginStatusMap()[String(p.id || '')];
  return !!(hit && hit.has_login !== false);
}
let aymPartyLoginStatusFlight = null;
let aymPartyLoginStatusAt = 0;
function aymRefreshPartyLoginStatus() {
  if (aymPartyLoginStatusFlight) return aymPartyLoginStatusFlight;
  if (Date.now() - aymPartyLoginStatusAt < 60000) return Promise.resolve(null);
  aymPartyLoginStatusFlight = (async () => {
    try {
      if (typeof window.aymPartySyncBlocked === 'function' && window.aymPartySyncBlocked()) return null;
      if (!isAdmin()) return null;
      if ((cloudCfg.provider || 'jsonbin') !== 'supabase') return null;
      if (!cloudCfg.supabaseUrl || !cloudCfg.supabaseAnonKey) return null;
      const auth = await supabaseEnsureAdmin();
      const org = String(auth && auth.organizationId || cloudCfg.supabaseOrganizationId || '');
      if (!org || !supabaseBaseUrl()) return null;
      const resp = await fetch(supabaseBaseUrl() + '/rest/v1/rpc/aym_admin_party_login_status', {
        method: 'POST',
        headers: Object.assign({}, supabaseHeaders(), { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ p_organization_id: org }),
        cache: 'no-store'
      });
      if (!resp.ok) return null;
      const rows = await resp.json().catch(() => null);
      if (!Array.isArray(rows)) return null;
      const before = aymPartyLoginStatusMap();
      const map = {};
      rows.forEach(r => { if (r && r.party_ref) map[String(r.party_ref)] = r; });
      window.__aymPartyLoginStatus = map;
      aymPartyLoginStatusAt = Date.now();
      const gained = Object.keys(map).some(k => !before[k]);
      /* Re-render once with the server truth. The 60s cooldown above keeps
         that re-render's own refresh call from fetching again, and an
         in-progress inline Party edit is never blown away by it. */
      if (gained && !document.querySelector('.aym-party-li-editing')) renderSettingsParties();
      return map;
    } catch (e) {
      /* Offline, signed out of Supabase, or the migration is not applied yet:
         the local user and the registeredAt stamp still drive the badge. */
      aymPartyLoginStatusAt = Date.now();
      return null;
    }
  })();
  aymPartyLoginStatusFlight.then(() => { aymPartyLoginStatusFlight = null; }, () => { aymPartyLoginStatusFlight = null; });
  return aymPartyLoginStatusFlight;
}
LedgerFeatures.settings.renderSettingsParties = function () {
  const list = $('#partySettingsList');
  if (!list) return;
  aymRefreshPartyLoginStatus();
  const nbi = $('#newPartyBirth');
  if (nbi) nbi.max = new Date().toISOString().slice(0, 10);
  /* how a member reaches their own phone: an email in the Party record is what
     opens the cloud projection, so the Admin must see it at a glance. */
  const info = p => {
    const u = (users || []).find(x => x && x.partyId === p.id && (x.role === 'party' || x.role === 'viewer'));
    const serverLogin = aymPartyHasServerLogin(p);
    const hasLogin = !!u || serverLogin;
    const email = String(p.email || '').trim();
    const badges = [];
    if (email) badges.push(`<span class="badge settings-party-status-badge settings-party-status-badge--email">☁️ ${esc(email)}</span>`);
    else if (hasLogin) badges.push('<span class="badge settings-party-status-badge settings-party-status-badge--missing-email">લોગિન છે પણ ઈમેલ નથી</span>');
    if (u && u.authProvider === 'supabase-party-cloud') badges.push('<span class="badge settings-party-status-badge settings-party-status-badge--cloud">Cloud Portal</span>');
    else if (!u && serverLogin) {
      const hit = aymPartyLoginStatusMap()[String(p.id || '')];
      if (hit && hit.has_password_login) badges.push('<span class="badge settings-party-status-badge settings-party-status-badge--cloud">Cloud Portal</span>');
    }
    if (!hasLogin && isAdmin()) badges.push('<span class="badge settings-party-status-badge settings-party-status-badge--no-login">લોગિન નથી</span>');
    return badges;
  };
  const rows = (parties || []).slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'gu'));
  list.innerHTML = rows.length === 0 ? '<li class="settings-party-list-empty">હજી કોઈ પાર્ટી ઉમેરી નથી.</li>' : rows.map(p => {
    const father = p.fatherName || p.guardianName || '';
    const badges = info(p);
    const hasLogin = (users || []).some(u => u && u.partyId === p.id && (u.role === 'party' || u.role === 'viewer')) || aymPartyHasServerLogin(p);
    return `<li id="party-item-${p.id}" class="aym-party-li" data-search="${esc((p.name||'')+' '+(p.mobile||'')+' '+(p.email||'')+' '+father+' '+(p.birthDate||'')+' '+(p.address||'')+' '+(p.occupation||''))}"><div class="item-info aym-party-info"><strong class="aym-pc aym-pc-name" title="${esc(p.name)}"><i class="fas fa-user" aria-hidden="true"></i><span>${esc(p.name)}</span>${badges.length ? ` <span class="aym-party-badges">${badges.join('')}</span>` : ''}</strong><span class="aym-pc" data-k="father" title="${esc(father)}"><i class="fas fa-user-tie" aria-hidden="true"></i><span>${father ? 'પિતા: ' + esc(father) : '—'}</span></span><span class="aym-pc" data-k="birth" title="${esc(p.birthDate || '')}"><i class="fas fa-cake-candles" aria-hidden="true"></i><span>${p.birthDate ? esc(fmtDate(p.birthDate)) : '—'}</span></span><span class="aym-pc" data-k="mobile" title="${esc(p.mobile || '')}"><i class="fas fa-mobile-alt" aria-hidden="true"></i><span>${p.mobile ? esc(p.mobile) : '—'}</span></span><span class="aym-pc" data-k="address" title="${esc(p.address || '')}"><i class="fas fa-location-dot" aria-hidden="true"></i><span>${p.address ? esc(p.address) : '—'}</span></span><span class="aym-pc" data-k="occupation" title="${esc(p.occupation || '')}"><i class="fas fa-briefcase" aria-hidden="true"></i><span>${p.occupation ? esc(p.occupation) : '—'}</span></span></div><div class="item-actions">${isAdmin() ? `<button class="btn btn-xs settings-party-passbook-button" title="સભ્ય પાસબુક / QR કાર્ડ" data-aym-click="81085a2a" data-aym-args="${encodeURIComponent(JSON.stringify([p.id]))}"><i class="fas fa-qrcode"></i></button>${hasLogin ? '' : `<button class="btn btn-xs settings-party-create-login-button" title="આ સભ્યનું લોગિન બનાવો (હજી બન્યું નથી)" data-aym-click="19252d47" data-aym-args="${encodeURIComponent(JSON.stringify([p.id]))}"><i class="fas fa-key"></i></button>`}<button class="btn btn-edit btn-xs" data-aym-click="f2bb8904" data-aym-args="${encodeURIComponent(JSON.stringify([p.id]))}" title="પાર્ટી સુધારો (નામ, પિતા, જન્મ તારીખ, મોબાઇલ, ઈમેલ, સરનામું, વ્યવસાય)" aria-label="પાર્ટી સુધારો"><i class="fas fa-pen-to-square" aria-hidden="true"></i></button><button class="btn btn-danger btn-xs" data-aym-click="1543b796" data-aym-args="${encodeURIComponent(JSON.stringify([p.id]))}" title="પાર્ટી ડિલીટ કરો" aria-label="પાર્ટી ડિલીટ કરો"><i class="fas fa-trash-alt" aria-hidden="true"></i></button>` : ''}</div></li>`;
  }).join('');
  if (list.dataset.hintBound !== '1') {
    list.dataset.hintBound = '1';
    list.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      const li = event.target && event.target.closest ? event.target.closest('.aym-party-li-editing') : null;
      if (li) renderSettingsParties();
    });
  }
  setTimeout(() => updateScrollHint('partySettingsScroll', 'partyScrollHint'), 40);
};
LedgerFeatures.settings.startEditParty = function (id) {
  if (!isAdmin()) return;
  const p = parties.find(x => x.id === id);
  if (!p) return;
  const li = document.getElementById('party-item-' + id);
  if (!li) return;
  renderSettingsParties();
  const row = document.getElementById('party-item-' + id);
  if (!row) return;
  row.classList.add('aym-party-li-editing');
  const maxBirth = new Date().toISOString().slice(0, 10);
  const cell = (key, label, value, extra) => `<label class="aym-edit-cell${extra && extra.wide ? ' aym-edit-cell--wide' : ''}"><span class="aym-edit-cell-label">${label}</span><input type="${extra && extra.type ? extra.type : 'text'}" id="ep${key}_${id}" value="${esc(value)}" placeholder="${extra && extra.ph ? extra.ph : ''}" ${extra && extra.max ? `maxlength="${extra.max}"` : ''} ${extra && extra.attrs ? extra.attrs : ''} class="aym-edit-cell-input"></label>`;
  row.innerHTML = `<div class="edit-inline-fields">${cell('n', 'નામ *', p.name || '', { max: 120 })}${cell('f', 'પિતાનું નામ', p.fatherName || p.guardianName || '', { max: 120 })}${cell('b', 'જન્મ તારીખ', p.birthDate || '', { type: 'date', attrs: `min="1900-01-01" max="${esc(maxBirth)}" autocomplete="bday"` })}${cell('m', 'મોબાઇલ', p.mobile || '', { type: 'tel' })}${cell('e', 'ઈમેલ (cloud login માટે)', p.email || '', { type: 'email', max: 160, ph: 'name@gmail.com' })}${cell('a', 'સરનામું', p.address || '', { wide: true, max: 300 })}${cell('o', 'વ્યવસાય', p.occupation || '', { max: 120 })}<span class="aym-edit-actions"><button type="button" class="btn btn-success btn-xs" data-aym-click="e2672bd1" data-aym-args="${encodeURIComponent(JSON.stringify([id]))}"><i class="fas fa-save"></i> સેવ</button><button type="button" class="btn btn-ghost btn-xs aym-party-edit-cancel" data-aym-click="2e3f300b"><i class="fas fa-times"></i></button></span></div>`;
  const first = document.getElementById('epn_' + id);
  if (first) {
    first.focus();
    ['epn_', 'epf_', 'epb_', 'epm_', 'epe_', 'epa_', 'epo_'].forEach(prefix => {
      const el = document.getElementById(prefix + id);
      if (!el || el.dataset.aymEditBound) return;
      el.dataset.aymEditBound = '1';
      el.addEventListener('keydown', ev => {
        if (ev.key === 'Enter') { ev.preventDefault(); saveEditParty(id); }
      });
    });
  }
};
LedgerFeatures.settings.saveEditParty = function (id) {
  if (!isAdmin()) return;
  const p = parties.find(x => x.id === id);
  if (!p) return;
  const val = key => {
    const el = document.getElementById('ep' + key + '_' + id);
    return el ? String(el.value == null ? '' : el.value).trim() : null;
  };
  const n = window.aymCapitalName(val('n'));
  const mRaw = val('m');
  const eRaw = val('e');
  if (n === null) return showToast('⚠️ ફોર્મ ફરી ખોલીને સેવ કરો');
  const m = mRaw ? normalizeMobile(mRaw) : '';
  const email = (eRaw || '').toLowerCase();
  const emailChanged = String(p.email || '').trim().toLowerCase() !== email;
  if (!n) return showToast('⚠️ નામ જરૂરી');
  if (!isValidPartyName(n)) return showToast('⚠️ અયોગ્ય નામ');
  if (m && mobileInUse(m, '', id)) return showToast('⚠️ આ મોબાઇલ પહેલેથી વપરાયેલો છે');
  if (email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) return showToast('⚠️ યોગ્ય ઈમેલ નાખો (cloud login માટે જરૂરી)');
  if (email && parties.some(x => x && x.id !== id && String(x.email || '').trim().toLowerCase() === email)) return showToast('⚠️ આ ઈમેલ બીજી પાર્ટી પાસે પહેલેથી છે');
  const father = val('f') || '';
  const birth = val('b') || '';
  if (birth && !window.aymValidBirthDate(birth)) return showToast('⚠️ સાચી જન્મ તારીખ પસંદ કરો (1900 પહેલાંની કે ભવિષ્યની તારીખ ન ચાલે).');
  const address = val('a') || '';
  const occupation = val('o') || '';
  const oldName = String(p.name || '').trim();
  p.name = n;
  p.mobile = m;
  p.email = email;
  p.fatherName = father;
  p.guardianName = father;
  p.birthDate = birth;
  p.address = address;
  p.occupation = occupation;
  p.updatedAt = new Date().toISOString();
  /* Guarantor links are stored by NAME, so a rename must follow them — or the
     member quietly loses every existing guarantor role (and the eligibility
     check starts treating them as a stranger). */
  if (oldName && oldName !== n) {
    const lower = oldName.toLowerCase();
    const fix = list => (list || []).forEach(g => { if (g && String(g.name || '').trim().toLowerCase() === lower) g.name = n; });
    loanForms.forEach(f => {
      fix(f.guarantors);
      if (String(f.borrowerName || '').trim().toLowerCase() === lower) f.borrowerName = n;
      f.updatedAt = p.updatedAt;
    });
    guarantorChangeForms.forEach(f => {
      fix(f.oldGuarantors);
      fix(f.newGuarantors);
      if (String(f.applicantName || '').trim().toLowerCase() === lower) f.applicantName = n;
    });
  }
  users.filter(u => u.role === 'party' && u.partyId === id).forEach(u => {
    if (m) { u.mobile = m; u.username = m; }
    if (email) u.email = email;
    u.name = n;
    u.updatedAt = p.updatedAt;
  });
  persistAll();
  populatePartyList();
  renderCategoryMultiDropdown();
  if (isAdmin() || isViewer()) renderTable();else renderPartyCategoryReport();
  renderSettingsParties();
  try { refreshAllSelects(); } catch (e) {}
  try { renderAvailableGuarantorsView(); } catch (e) {}
  try { updateLoanFormGuarantorDatalist(); } catch (e) {}
  try { updateGcAvailablePartyDatalist(); } catch (e) {}
  if (emailChanged) {
    const provider = typeof cloudCfg !== 'undefined' && cloudCfg ? (cloudCfg.provider || 'jsonbin') : 'jsonbin';
    if (provider !== 'supabase') {
      showToast('⚠️ ઈમેલ આ ડિવાઇસમાં સેવ થયો, પરંતુ Party OTP માટે Supabase Cloud Sync જરૂરી છે. Settings → Cloud Sync તપાસો.');
    } else if (String(cloudCfg.supabaseTable || 'aym_cloud_ledger_snapshots') !== 'aym_cloud_ledger_snapshots') {
      showToast('⚠️ Cloud Syncનું ટેબલ Party OTP સાથે મેળ ખાતું નથી. Cloud Syncમાં aym_cloud_ledger_snapshots વાપરો.');
    } else if (!isAdmin() || typeof supabaseLoadSession !== 'function' || !supabaseLoadSession() || typeof window.nsFullPush !== 'function' || typeof window.nsFetchCloudRecord !== 'function') {
      showToast('⚠️ ઈમેલ આ ડિવાઇસમાં સેવ થયો, પરંતુ Supabase Admin Cloud session નથી. Cloud Syncમાં Adminને ફરી જોડો; પછી Sync કરો.');
    } else {
      showToast('☁️ ઈમેલ Supabase Cloudમાં Sync થઈ રહ્યો છે…');
      Promise.resolve().then(() => window.nsFullPush(true)).then(async ok => {
        let saved = null;
        try { saved = await window.nsFetchCloudRecord(); } catch (e) {}
        let savedParty = saved && saved.record && Array.isArray(saved.record.parties)
          ? saved.record.parties.find(item => item && String(item.id) === String(id))
          : null;
        let savedEmail = String(savedParty && savedParty.email || '').trim().toLowerCase();
        if ((!ok || savedEmail !== email) && typeof window.nsSavePartyEmail === 'function') {
          await window.nsSavePartyEmail(id, email);
          saved = await window.nsFetchCloudRecord();
          savedParty = saved && saved.record && Array.isArray(saved.record.parties)
            ? saved.record.parties.find(item => item && String(item.id) === String(id))
            : null;
          savedEmail = String(savedParty && savedParty.email || '').trim().toLowerCase();
        }
        if (savedEmail !== email) {
          showToast('⚠️ Syncનો જવાબ સફળ આવ્યો, પણ ઈમેલ Cloud લેજરમાં મળ્યો નથી. OTP મંગાવશો નહીં; Cloud Sync ફરી તપાસો.');
          return;
        }
        showToast(email
          ? '✅ ઈમેલ Cloudમાં ચકાસાઈને સેવ થયો. હવે Party માટે OTP ફરી મંગાવો.'
          : '✅ ઈમેલમાં ફેરફાર Cloudમાં ચકાસાઈને સેવ થયો.');
      }).catch(e => {
        try { appendSyncLog('Party email Cloud write failed: ' + String(e && e.message || 'verification failed'), 'err'); } catch (_) {}
        showToast('⚠️ ઈમેલ આ ડિવાઇસમાં સેવ થયો, પણ Cloudમાં ચકાસી શકાયો નથી. Cloud Sync ફરી તપાસો; ત્યાં સુધી OTP નહીં આવે.');
      });
    }
  } else {
    showToast('✅ અપડેટ થયું');
  }
};
LedgerFeatures.settings.deletePartySettings = function (id) {
  if (!isAdmin()) return;
  const party = parties.find(p => p.id === id);
  if (!party) return;
  const partyName = String(party.name || '').trim().toLowerCase();
  const partyLoanForms = loanForms.filter(f => f.partyId === id || partyName && String(f.borrowerName || '').trim().toLowerCase() === partyName);
  const loanFormIds = new Set(partyLoanForms.map(f => f.id));
  const relatedRecords = moduleRecords.filter(r => r.partyId === id || loanFormIds.has(r.loanFormId));
  const recIds = new Set(relatedRecords.map(r => r.id));
  const relatedGcForms = guarantorChangeForms.filter(f => recIds.has(f.loanRecordId) || partyName && String(f.applicantName || '').trim().toLowerCase() === partyName);
  const gcFormIds = new Set(relatedGcForms.map(f => f.id));
  const ec = entries.filter(e => e.partyId === id || loanFormIds.has(e.loanFormId) || recIds.has(e.linkedRecordId)).length;
  const uc = users.filter(u => u.partyId === id && u.role === 'party').length;
  const mc = Array.isArray(messages) ? messages.filter(m => m && m.partyId === id).length : 0;
  if (!confirm(`પાર્ટી "${party.name}" ડિલીટ કરવી?\n\nસાથે જતું રહેશે:\n• ${ec} એન્ટ્રી\n• ${relatedRecords.length} લોન રેકોર્ડ\n• ${partyLoanForms.length} લોન અરજી\n• ${relatedGcForms.length} જામીન ફોર્મ\n• ${uc} લોગિન\n• ${mc} સંદેશ\n\n૩૦ દિવસ સુધી આ ડિવાઇસના રીસાયકલ બિનમાંથી પાછું લાવી શકાશે.`)) return;
  const linkedEntryIds = new Set();
  relatedRecords.forEach(r => {
    if (r.expenseEntryId) linkedEntryIds.add(r.expenseEntryId);
    if (r.fileChargeEntryId) linkedEntryIds.add(r.fileChargeEntryId);
    (r.payments || []).forEach(payment => {
      if (payment.incomeEntryId) linkedEntryIds.add(payment.incomeEntryId);
    });
  });
  partyLoanForms.forEach(f => {
    if (f.entryId) linkedEntryIds.add(f.entryId);
  });
  entries = entries.filter(e => e.partyId !== id && !linkedEntryIds.has(e.id) && !loanFormIds.has(e.loanFormId) && !recIds.has(e.linkedRecordId));
  moduleRecords = moduleRecords.filter(r => !recIds.has(r.id));
  loanForms = loanForms.filter(f => !loanFormIds.has(f.id));
  guarantorChangeForms = guarantorChangeForms.filter(f => !gcFormIds.has(f.id));
  users = users.filter(u => !(u.partyId === id && u.role === 'party'));
  /* પાર્ટીના સંદેશ પણ સાથે જાય — નહીં તો ભંગાર જેવા સંદેશ લેજરમાં પડ્યા રહે. */
  if (Array.isArray(messages)) messages = messages.filter(m => !(m && m.partyId === id));
  parties = parties.filter(p => p.id !== id);
  persistAll();
  populatePartyList();
  refreshEntryViews();
  renderSettingsParties();
  renderSettingsUsers();
  if (currentModuleId) renderCustomModuleTable();
  showToast(`🗑️ ડિલીટ થયું`);
};
LedgerFeatures.settings.renderSettingsCategories = function () {
  const list = $('#categorySettingsList');
  list.innerHTML = categories.length === 0 ? '<li class="settings-category-list-empty">No categories yet.</li>' : categories.map(c => {
    const usedBy = customModules.find(m => m.givenCatId === c.id || m.recoveryCatId === c.id || m.penaltyCatId === c.id);
    let tags = '';
    if (usedBy) tags += ` <span class="badge settings-category-used-module-badge">📦 ${esc(usedBy.name)}</span>`;
    return `<li id="cat-item-${c.id}"><div class="item-info"><strong>${esc(c.name)}</strong> <span class="badge ${c.type ==='income' ? 'badge-income' : 'badge-expense'}">${c.type === 'income' ? 'Inc' : 'Exp'}</span>${tags}</div><div class="item-actions">${isAdmin() ? `<button class="btn btn-edit btn-xs" data-aym-click="f8e83236" data-aym-args="${encodeURIComponent(JSON.stringify([c.id]))}"><i class="fas fa-pen-to-square"></i></button><button class="btn btn-danger btn-xs" data-aym-click="7150b8f6" data-aym-args="${encodeURIComponent(JSON.stringify([c.id]))}"><i class="fas fa-trash-alt"></i></button>` : ''}</div></li>`;
  }).join('');
  setTimeout(() => updateScrollHint('categorySettingsScroll', 'categoryScrollHint'), 40);
};
LedgerFeatures.settings.startEditCategory = function (id) {
  if (!isAdmin()) return;
  const c = categories.find(x => x.id === id);
  if (!c) return;
  const li = document.getElementById('cat-item-' + id);
  if (!li) return;
  li.innerHTML = `<div class="edit-inline-fields edit-inline-fields--compact"><input type="text" id="ecn_${id}" value="${esc(c.name)}" placeholder="નામ" class="settings-category-edit-name"><select id="ect_${id}" class="settings-category-edit-type"><option value="income" ${c.type === 'income' ? 'selected' : ''}>Income</option><option value="expense" ${c.type === 'expense' ? 'selected' : ''}>Expense</option></select><button class="btn btn-success btn-xs" data-aym-click="79173d35" data-aym-args="${encodeURIComponent(JSON.stringify([id]))}"><i class="fas fa-save"></i></button><button class="btn btn-ghost btn-xs aym-party-edit-cancel" data-aym-click="a770fe77"><i class="fas fa-times"></i></button></div>`;
  document.getElementById('ecn_' + id).focus();
};
LedgerFeatures.settings.saveEditCategory = function (id) {
  if (!isAdmin()) return;
  const c = categories.find(x => x.id === id);
  if (!c) return;
  const n = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('ecn_'+id))==null?void 0:_document$getElementB.value.trim();})(),
    t = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('ect_'+id))==null?void 0:_document$getElementB.value;})();
  if (!n) return showToast('⚠️ નામ જરૂરી');
  const typeChanged = c.type !== t, loanType = aymLoanLinkedCategoryType(id);
  if (typeChanged && loanType && loanType !== t) return showToast('⚠️ લોન સાથે જોડાયેલ કેટેગરીનો આવક/જાવક પ્રકાર બદલાય નહીં.');
  c.name = n;
  c.type = t;
  if (typeChanged) {
    let updated = 0;
    entries.forEach(e => {
      if (e.categoryId === id) {
        e.type = t;
        updated++;
      }
    });
    if (updated > 0) showToast(`🔄 ${updated} એન્ટ્રી અપડેટ થઈ`);
  }
  persistAll();
  refreshAllSelects();
  renderCategoryMultiDropdown();
  if (isAdmin() || isViewer()) renderTable();else renderPartyCategoryReport();
  renderSettingsCategories();
  if (typeof renderSettingsModules === 'function') renderSettingsModules();
  showToast('✅ કેટેગરી અપડેટ થઈ');
};
LedgerFeatures.settings.deleteCatSettings = function (id) {
  if (!isAdmin()) return;
  const c = categories.find(x => x.id === id);
  if (!c) return;
  const usedBy = customModules.find(m => m.givenCatId === id || m.recoveryCatId === id || m.penaltyCatId === id);
  if (usedBy && aymIsLoanModule(usedBy)) return showToast('⚠️ આ કેટેગરી લોન વિભાગ સાથે જોડાયેલ છે — પહેલાં વિભાગમાંથી અલગ કરો.');
  let confirmMsg = `કેટેગરી "${c.name}" ડિલીટ કરવી?`;
  if (usedBy) confirmMsg = `⚠️ "${c.name}" કેટેગરી વિભાગ "${usedBy.name}" માં વપરાય છે!\n\nછતાં ડિલીટ કરવી?`;
  if (confirm(confirmMsg)) {
    categories = categories.filter(x => x.id !== id);
    persistAll();
    refreshAllSelects();
    renderCategoryMultiDropdown();
    if (isAdmin() || isViewer()) renderTable();else renderPartyCategoryReport();
    renderSettingsCategories();
    if (typeof renderSettingsModules === 'function') renderSettingsModules();
    showToast('🗑️ ડિલીટ થયું');
  }
};
LedgerFeatures.settings.addCategoryFromSettings = function () {
  if (!isAdmin()) return;
  const n = $('#newCategoryName').value.trim(),
    t = $('#newCategoryType').value;
  if (!n) return showToast('⚠️ નામ જરૂરી');
  if (categories.some(c => c.name.toLowerCase() === n.toLowerCase())) return showToast('⚠️ પહેલેથી છે');
  categories.push({
    id: uid(),
    name: n,
    type: t
  });
  persistAll();
  refreshAllSelects();
  renderCategoryMultiDropdown();
  if (isAdmin() || isViewer()) renderTable();else renderPartyCategoryReport();
  renderSettingsCategories();
  $('#newCategoryName').value = '';
  showToast('✅ કેટેગરી ઉમેરાઈ');
  setTimeout(updateAllScrollHints, 50);
  if (typeof renderSettingsModules === 'function') renderSettingsModules();
};
LedgerFeatures.settings.renderSettingsUsers = function () {
  const list = $('#userSettingsList');
  if (!isAdmin()) {
    list.innerHTML = '<li class="settings-users-empty-state"><i class="fas fa-lock"></i> Admin only</li>';
    return;
  }
  const partyUsers = users.filter(u => u.role !== 'admin');
  list.innerHTML = partyUsers.length === 0 ? '<li class="settings-users-empty-state">No logins yet.</li>' : partyUsers.map(u => {
    const p = getParty(u.partyId);
    const roleLabel = u.role === 'viewer' ? '👁️ ઓડિટર' : (u.role === 'cashier' ? '💰 ખજાનચી' : (u.role === 'president' ? '🎖️ પ્રમુખ' : '👤 સભ્ય'));
    return `<li id="user-item-${u.id}"><div class="item-info"><strong>${esc(u.name || u.username)} <span class="settings-user-role-badge ${u.role === 'viewer' ? 'settings-user-role-badge--viewer' : 'settings-user-role-badge--member'}">${roleLabel}</span></strong><span class="mobile"><i class="fas fa-mobile-alt"></i> ${esc(u.mobile || u.username)}${p ? ' | સભ્ય: ' + esc(p.name) : ''}</span></div><div class="item-actions settings-users-item-actions"><button class="btn btn-edit btn-xs" data-aym-click="05859fb5" data-aym-args="${encodeURIComponent(JSON.stringify([u.id]))}"><i class="fas fa-pen-to-square"></i></button><button class="btn btn-edit btn-xs" data-aym-click="c273c17b" data-aym-args="${encodeURIComponent(JSON.stringify([u.id]))}"><i class="fas fa-key"></i></button><button class="btn btn-danger btn-xs" data-aym-click="4439c351" data-aym-args="${encodeURIComponent(JSON.stringify([u.id]))}"><i class="fas fa-trash-alt"></i></button></div></li>`;
  }).join('');
  const userList = document.getElementById('partyListForUser');
  if (userList) userList.innerHTML = getAutofillParties().map(p => `<option value="${esc(p.name)}" data-id="${p.id}">${esc(p.name)}${p.mobile ? ' - ' + esc(p.mobile) : ''}</option>`).join('');
  setTimeout(() => updateScrollHint('userSettingsScroll', 'userScrollHint'), 40);
};
LedgerFeatures.settings.addUserFromSettings = function () {
  if (!isAdmin()) return showToast('⚠️ ફક્ત એડમિન');
  const partyInput = $('#newUserPartyId').value.trim();
  const pw = $('#newUserPassword').value.trim();
  const role = (()=>{var _$;return (_$=$('#newUserRole'))==null?void 0:_$.value;})() || 'party';
  const nameOverride = (()=>{var _$;return (_$=$('#newUserName'))==null?void 0:_$.value.trim();})();
  const mobileOverride = normalizeMobile((()=>{var _$;return (_$=$('#newUserMobile'))==null?void 0:_$.value.trim();})() || '');
  if (!pw || pw.length < 4) return showToast('⚠️ પાસવર્ડ ઓછામાં ઓછા 4 અક્ષર');
  let partyId = null,
    name = nameOverride,
    mobile = mobileOverride;
  if (partyInput) {
    const option = Array.from($('#partyListForUser').options).find(item => item.value === partyInput);
    if (option && option.dataset.id) partyId = option.dataset.id;else {
      const p = parties.find(x => x.name.toLowerCase() === partyInput.toLowerCase());
      if (p) partyId = p.id;
    }
  }
  if (role === 'party') {
    if (!partyId) return showToast('⚠️ સભ્ય પસંદ કરો');
    const p = getParty(partyId);
    mobile = mobile || p.mobile || '';
    name = name || p.name;
  } else {
    if (!mobile) return showToast('⚠️ વ્યુઅર માટે મોબાઇલ નંબર જરૂરી');
    if (!name) return showToast('⚠️ વ્યુઅર માટે નામ જરૂરી');
  }
  if (!mobile) return showToast('⚠️ મોબાઇલ નંબર જરૂરી');
  /* એક જ મોબાઇલ (+91 / જગ્યા / - જુદી રીતે લખાયેલો) બે લોગિનમાં ન જાય — નહીં તો લોગિન વખતે ખોટી પાર્ટી ખૂલે */
  const mobKey = v => String(v == null ? '' : v).replace(/\D/g, '').slice(-10);
  const mk = mobKey(mobile);
  if (users.some(u => mobKey(u.username) === mk && mk || mobKey(u.mobile) === mk && mk)) return showToast('⚠️ આ લોગિન પહેલેથી છે');
  users.push({
    id: uid(),
    username: mobile,
    password: aymMakeHash(pw),
    name,
    role,
    partyId: partyId,
    mobile,
    securityQ: '',
    securityA: ''
  });
  persistAll();
  renderSettingsUsers();
  ['newUserPartyId', 'newUserPassword', 'newUserName', 'newUserMobile'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  showToast('✅ બની ગયું');
  setTimeout(updateAllScrollHints, 50);
};
LedgerFeatures.settings.startEditUser = function (id) {
  if (!isAdmin()) return showToast('🔒');
  const u = users.find(x => x.id === id);
  if (!u) return;
  const li = document.getElementById('user-item-' + id);
  if (!li) return;
  const roleOptions = (window.aymRoleOptions ? window.aymRoleOptions(u.role) : `<option value="party" ${u.role === 'party' ? 'selected' : ''}>સભ્ય</option><option value="viewer" ${u.role === 'viewer' ? 'selected' : ''}>ઓડિટર (જુએ)</option><option value="cashier" ${u.role === 'cashier' ? 'selected' : ''}>ખજાનચી</option><option value="president" ${u.role === 'president' ? 'selected' : ''}>પ્રમુખ</option>`);
  const partyOptions = getFilteredParties().map(p => `<option value="${p.id}" ${u.partyId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  li.classList.add('settings-inline-edit-active');
  li.innerHTML = `<div class="settings-inline-edit-stack"><div class="settings-inline-edit-grid"><div><label class="settings-inline-edit-label">Name</label><input type="text" id="eu_name_${id}" value="${esc(u.name || '')}" class="settings-inline-edit-control"></div><div><label class="settings-inline-edit-label">Mobile</label><input type="text" id="eu_mobile_${id}" value="${esc(u.mobile || u.username || '')}" class="auto-prefix-mobile settings-inline-edit-control"></div></div><div class="settings-inline-edit-grid"><div><label class="settings-inline-edit-label">Role</label><select id="eu_role_${id}" data-aym-change="a41c27f5" data-aym-args="${encodeURIComponent(JSON.stringify([id]))}" class="settings-inline-edit-control">${roleOptions}</select></div><div id="eu_party_wrap_${id}" class="${u.role === 'party' || u.role === 'viewer' ? '' : 'is-hidden'}"><label class="settings-inline-edit-label">Party (optional for Viewer)</label><select id="eu_party_${id}" class="settings-inline-edit-control"><option value="">-- None --</option>${partyOptions}</select></div></div><div><label class="settings-inline-edit-label">New Password (blank=keep)</label><input type="password" autocomplete="new-password" id="eu_pw_${id}" placeholder="Min 4" class="settings-inline-edit-control"></div><div class="settings-inline-edit-actions"><button class="btn btn-success btn-xs settings-inline-edit-save" data-aym-click="b74019aa" data-aym-args="${encodeURIComponent(JSON.stringify([id]))}" ><i class="fas fa-save"></i> સેવ</button><button class="btn btn-ghost btn-xs settings-inline-edit-cancel" data-aym-click="e2ddd25b" ><i class="fas fa-times"></i></button></div></div>`;
  (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('eu_name_'+id))==null?void 0:_document$getElementB.focus();})();
};
LedgerFeatures.settings.toggleEditUserPartyField = function (id) {
  const roleEl = document.getElementById('eu_role_' + id);
  const wrap = document.getElementById('eu_party_wrap_' + id);
  if (roleEl && wrap) wrap.classList.toggle('is-hidden', roleEl.value === 'admin');
};
LedgerFeatures.settings.saveEditUser = function (id) {
  if (!isAdmin()) return showToast('🔒');
  const u = users.find(x => x.id === id);
  if (!u) return;
  const name = window.aymCapitalName((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('eu_name_'+id))==null?void 0:_document$getElementB.value;})() || '');
  let mobileRaw = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('eu_mobile_'+id))==null?void 0:_document$getElementB.value.trim();})() || '';
  const role = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('eu_role_'+id))==null?void 0:_document$getElementB.value;})() || u.role;
  const partyId = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('eu_party_'+id))==null?void 0:_document$getElementB.value;})() || null;
  const newPw = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('eu_pw_'+id))==null?void 0:_document$getElementB.value;})() || '';
  if (!name) return showToast('⚠️ નામ જરૂરી');
  if (!mobileRaw) return showToast('⚠️ મોબાઇલ નંબર જરૂરી');
  const mobile = normalizeMobile(mobileRaw);
  if (!mobile) return showToast('⚠️ યોગ્ય મોબાઇલ નંબર નાખો');
  if (users.some(x => x.id !== id && x.username === mobile)) return showToast('⚠️ આ મોબાઇલ પહેલેથી વપરાયેલો છે');
  if ((role === 'party' || role === 'cashier' || role === 'president') && !partyId) return showToast('⚠️ સભ્ય પસંદ કરો');
  if (newPw && newPw.length < 4) return showToast('⚠️ પાસવર્ડ ઓછામાં ઓછા 4 અક્ષર');
  u.name = name;
  u.mobile = mobile;
  u.username = mobile;
  u.role = role;
  u.partyId = (role !== 'admin') ? (partyId || null) : null;
  if (role === 'party' && partyId) {
    const p = getParty(partyId);
    if (p && mobile) p.mobile = mobile;
  }
  if (newPw) u.password = aymMakeHash(newPw);
  persistAll();
  renderSettingsUsers();
  showToast('✅ અપડેટ થયું');
};
LedgerFeatures.settings.deleteUserSettings = function (id) {
  if (!isAdmin()) return;
  const u = users.find(x => x.id === id);
  if (!u) return;
  if (confirm('આ લોગિન ડિલીટ કરવું?')) {
    users = users.filter(x => x.id !== id);
    persistAll();
    renderSettingsUsers();
    showToast('🗑️ ડિલીટ થયું');
  }
};
LedgerFeatures.settings.loadMessagesForParty = function () {
  loadMessages();
};

// SOURCE: src/features/shell.js
/** shell feature. State is supplied by the shared runtime; no startup side effects here. */
LedgerFeatures.shell = Object.create(null);
LedgerFeatures.shell.isGujaratiName = function (name) {
  return /[\u0A80-\u0AFF]/.test(name || '');
};
LedgerFeatures.shell.paymentAllocationLabel = function (pay) {
  if (isLegacyLoanPenaltyPayment(pay)) return 'લોન દંડ — જૂના બાકી દંડમાં જમા';
  if (pay.paymentType === 'penalty' && pay.penaltyKey && Number(pay.penaltyKey.split(':')[1]) > 0) {
    const [source, attempt] = pay.penaltyKey.split(':');
    return `મૂળ હપ્તો ${Number(source)} — વધારાનો દંડ ${Number(attempt)}`;
  }
  return pay.paymentType === 'penalty' ? `હપ્તો ${Number(pay.installmentNum)} — દંડ` : 'સામાન્ય ચુકવણી';
};
LedgerFeatures.shell.sanitizePlanIdx = function (idx) {
  const n = parseInt(idx);
  if (isNaN(n) || n < 0 || n >= LOAN_PLANS.length) return -1;
  return n;
};
/* ---- A Party's own chrome: no account tabs, and the dot alone ------------
   Two pieces of Admin chrome used to follow a Party around their own page:
   the account tabs (બધું / રોકડ / બેંક), which filter the Admin ledger and mean
   nothing to a Party who only ever reads their own rows, and the words printed
   next to the sync dot (a Party asked for the dot alone). Both are settled on
   every view change, from the role, so the Admin keeps exactly what it had. */
LedgerFeatures.shell.syncPartyChrome = function () {
  try {
    const admin = isAdmin();
    /* The body class carries Party role visibility into CSS, where it overrides
       mobile account-tab layout without adding inline display styles. */
    document.body.classList.toggle('aym-party-session', !admin);
    const badge = document.getElementById('syncStatusBadge');
    if (badge) badge.classList.toggle('is-dot-only', !admin);
  } catch (_) {}
};
LedgerFeatures.shell.switchView = function (viewName) {
  if (isViewer() && viewName === 'reports') {
    viewName = 'home';
  }
  if (viewName === 'availableGuarantors') {
    const editor = document.getElementById('loanFormEditorView');
    if (currentView === 'loanForm' && editingLoanForm && editor && !editor.classList.contains('is-hidden')) {
      window.__aymResumeLoanFormFromAvailable = editingLoanForm;
    }
  } else if (viewName !== 'loanForm') window.__aymResumeLoanFormFromAvailable = null;
  currentView = viewName;
  document.querySelectorAll('.view-section').forEach(v => v.classList.remove('active'));
  ['navHome', 'navEntries', 'navMessages', 'navLoanForm', 'navAvailableGuarantors', 'navGuarantorChange'].forEach(id => (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById(id))==null?void 0:_document$getElementB.classList.remove('active');})());
  document.querySelectorAll('[id^="navModule_"]').forEach(el => el.classList.remove('active'));
  if (viewName === 'home') {
    if ((isParty() || isViewer()) && getCurrentPartyId()) {
      (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('viewPartyDashboard'))==null?void 0:_document$getElementB.classList.add('active');})();
      (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('navHome'))==null?void 0:_document$getElementB.classList.add('active');})();
      updatePartyDashboard();
    } else {
      (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('viewHome'))==null?void 0:_document$getElementB.classList.add('active');})();
      (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('navHome'))==null?void 0:_document$getElementB.classList.add('active');})();
      updateDashboard();
    }
  } else if (viewName === 'entries') {
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('viewEntries'))==null?void 0:_document$getElementB.classList.add('active');})();
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('navEntries'))==null?void 0:_document$getElementB.classList.add('active');})();
    if (isAdmin() || isViewer()) renderTable();else renderPartyCategoryReport();
  } else if (viewName === 'reports') {
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('viewReports'))==null?void 0:_document$getElementB.classList.add('active');})();
  } else if (viewName.startsWith('module:')) {
    currentModuleId = viewName.substring(7);
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('viewCustomModule'))==null?void 0:_document$getElementB.classList.add('active');})();
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('navModule_'+currentModuleId))==null?void 0:_document$getElementB.classList.add('active');})();
    renderCustomModuleTable();
  } else if (viewName === 'loanForm') {
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('viewLoanForm'))==null?void 0:_document$getElementB.classList.add('active');})();
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('navLoanForm'))==null?void 0:_document$getElementB.classList.add('active');})();
    const resumeForm = !!(window.__aymResumeLoanFormFromAvailable && editingLoanForm === window.__aymResumeLoanFormFromAvailable);
    if (resumeForm) {
      document.getElementById('loanFormListView').classList.add('is-hidden');
      document.getElementById('loanFormEditorView').classList.remove('is-hidden');
      window.__aymResumeLoanFormFromAvailable = null;
    } else {
      document.getElementById('loanFormListView').classList.remove('is-hidden');
      document.getElementById('loanFormEditorView').classList.add('is-hidden');
      editingLoanForm = null;
    }
    renderLoanFormsList();
    applyLogo();
    if (typeof renderLoanTermsList === 'function') renderLoanTermsList();
    if (typeof renderLoanPlansTable === 'function') renderLoanPlansTable();
  } else if (viewName === 'availableGuarantors') {
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('viewAvailableGuarantors'))==null?void 0:_document$getElementB.classList.add('active');})();
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('navAvailableGuarantors'))==null?void 0:_document$getElementB.classList.add('active');})();
    renderAvailableGuarantorsView();
    applyLogo();
  } else if (viewName === 'guarantorChange') {
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('viewGuarantorChange'))==null?void 0:_document$getElementB.classList.add('active');})();
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('navGuarantorChange'))==null?void 0:_document$getElementB.classList.add('active');})();
    renderGcTermsList();
    applyLogo();
    if (!(window.aymPartyReadOnlyCloud && isParty())) setTimeout(() => {
      try { startNewGuarantorChangeForm(); } catch (_) {}
    }, 40);
  } else if (viewName === 'messages') {
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('viewMessages'))==null?void 0:_document$getElementB.classList.add('active');})();
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('navMessages'))==null?void 0:_document$getElementB.classList.add('active');})();
    loadMessages();
  }
  updateFabVisibility();
  LedgerFeatures.shell.syncPartyChrome();
  window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });
};
LedgerFeatures.shell.updateFabVisibility = function () {
  const fab = document.getElementById('fabAddEntry');
  if (!fab) return;
  if (isAdmin() && !isViewer() && currentView === 'entries') {
    fab.classList.remove('is-hidden');
    fab.classList.remove('disabled');
  } else fab.classList.add('is-hidden');
};
LedgerFeatures.shell.toggleSidebar = function () {
  const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
  if (isDesktop) {
    document.body.classList.toggle('sidebar-collapsed');
    try {
      localStorage.setItem('fm_sidebar_collapsed', document.body.classList.contains('sidebar-collapsed') ? '1' : '0');
    } catch (_) {}
  } else document.body.classList.toggle('sidebar-open');
  updateSidebarToggleIcon();
};
LedgerFeatures.shell.closeSidebar = function () {
  document.body.classList.remove('sidebar-open');
  updateSidebarToggleIcon();
};
LedgerFeatures.shell.updateSidebarToggleIcon = function () {
  const btn = document.getElementById('sidebarToggle');
  if (!btn) return;
  const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
  if (isDesktop) {
    const c = document.body.classList.contains('sidebar-collapsed');
    btn.innerHTML = c ? '<i class="fas fa-bars"></i>' : '<i class="fas fa-bars-staggered"></i>';
  } else {
    const o = document.body.classList.contains('sidebar-open');
    btn.innerHTML = o ? '<i class="fas fa-xmark"></i>' : '<i class="fas fa-bars"></i>';
  }
};
LedgerFeatures.shell.applySidebarState = function () {
  if (window.matchMedia('(min-width: 1024px)').matches) {
    let c = '0';
    try {
      c = localStorage.getItem('fm_sidebar_collapsed') || '0';
    } catch (_) {}
    document.body.classList.toggle('sidebar-collapsed', c === '1');
    document.body.classList.remove('sidebar-open');
  } else document.body.classList.remove('sidebar-collapsed');
  updateSidebarToggleIcon();
};
LedgerFeatures.shell.toggleSidebarSection = function (section) {
  const el = document.getElementById('sidebar' + section.charAt(0).toUpperCase() + section.slice(1) + 'Collapsible');
  if (!el) return;
  el.classList.toggle('open');
  try {
    localStorage.setItem('fm_sidebar_' + section + '_open', el.classList.contains('open') ? '1' : '0');
  } catch (_) {}
};
LedgerFeatures.shell.collapseAllSidebarSections = function () {
  let anyClosed = false;
  ['forms', 'reports', 'data', 'cloud'].forEach(s => {
    const el = document.getElementById('sidebar' + s.charAt(0).toUpperCase() + s.slice(1) + 'Collapsible');
    if (el && el.classList.contains('open')) {
      el.classList.remove('open');
      try {
        localStorage.setItem('fm_sidebar_' + s + '_open', '0');
      } catch (_) {}
      anyClosed = true;
    }
  });
  return anyClosed;
};
LedgerFeatures.shell.sidebarAction = function (action) {
  if (action.startsWith('module:')) {
    switchView(action);
    closeSidebar();
    return;
  }
  switch (action) {
    case 'home':
      switchView('home');
      closeSidebar();
      break;
    case 'entries':
      switchView('entries');
      closeSidebar();
      break;
    case 'messages':
      switchView('messages');
      closeSidebar();
      break;
    case 'loanForm':
      switchView('loanForm');
      closeSidebar();
      break;
    case 'guarantorChange':
      switchView('guarantorChange');
      closeSidebar();
      break;
    case 'availableGuarantors':
      switchView('availableGuarantors');
      closeSidebar();
      break;
    case 'backup':
      if (!currentSession) return;
      closeSidebar();
      if (typeof window.aymOpenBackupDetailsModal === 'function') window.aymOpenBackupDetailsModal();
      else cloudBackup();
      break;
    case 'restore':
      if (!isAdmin()) return;
      cloudRestore();
      closeSidebar();
      break;
    case 'settings':
      if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
      openSettings();
      closeSidebar();
      break;
    case 'profile':
      openProfile();
      closeSidebar();
      break;
    case 'loginHistory':
      openLoginHistory();
      closeSidebar();
      break;
    case 'logout':
      doLogout();
      closeSidebar();
      break;
    case 'push':
      if (isAdmin()) syncPushToCloud().catch(() => {});
      closeSidebar();
      break;
    case 'pull':
      if (isAdmin()) syncPullFromCloud().catch(() => {});
      closeSidebar();
      break;
  }
};
LedgerFeatures.shell.toggleDetailedView = function () {
  if (isAdmin() || isViewer()) return;
  const rows = document.querySelectorAll('#tableBody .category-row');
  const btn = document.getElementById('partyDetailedBtn');
  if (!rows.length) {
    showToast('કેટેગરી નથી');
    return;
  }
  if (!detailedViewActive) {
    rows.forEach(r => {
      const id = r.dataset.catId;
      if (!(()=>{var _r$nextElementSibling;return (_r$nextElementSibling=r.nextElementSibling)==null?void 0:_r$nextElementSibling.classList.contains('detail-row');})()) toggleCategoryDetail(id, r);
    });
    detailedViewActive = true;
    if (btn) btn.innerHTML = '<span class="icon"><i class="fas fa-compress-alt"></i></span><span class="label">Collapse</span>';
  } else {
    rows.forEach(r => {
      const d = r.nextElementSibling;
      if (d && d.classList.contains('detail-row')) d.remove();
    });
    detailedViewActive = false;
    if (btn) btn.innerHTML = '<span class="icon"><i class="fas fa-list-check"></i></span><span class="label">Detailed</span>';
  }
};
LedgerFeatures.shell.mobileInUse = function (mobile, excludedUserId = '', excludedPartyId = '') {
  return parties.some(p => p.id !== excludedPartyId && p.mobile === mobile) || users.some(u => u.id !== excludedUserId && u.partyId !== excludedPartyId && u.mobile === mobile);
};
LedgerFeatures.shell.buildSummaryHTML = function (f) {
  const catNets = {};
  f.forEach(e => {
    if (aymExcludedFromTotals(e)) return; /* Pending લોન: સારાંશમાં ન ગણાય */
    const net = e.type === 'income' ? parseFloat(e.amount) || 0 : -(parseFloat(e.amount) || 0);
    catNets[e.categoryId] = (catNets[e.categoryId] || 0) + net;
  });
  let overallTotal = 0;
  const catEntries = Object.keys(catNets).map(cid => {
    const cat = getCat(cid);
    return cat ? {
      id: cid,
      cat,
      net: catNets[cid]
    } : null;
  }).filter(Boolean);
  catEntries.sort((a, b) => {
    const aInc = a.net >= 0,
      bInc = b.net >= 0;
    if (aInc !== bInc) return aInc ? -1 : 1;
    return a.cat.name.localeCompare(b.cat.name);
  });
  const items = [];
  catEntries.forEach(({
    cat,
    net
  }) => {
    overallTotal += net;
    const cls = net >= 0 ? 'inc' : 'exp',
      sign = net < 0 ? '−' : '';
    items.push(`<span class="summary-item ${cls}"><span class="user-content">${esc(cat.name)}</span>: ${sign}₹${fmtAmt(Math.abs(net))}</span>`);
  });
  const totalSign = overallTotal < 0 ? '−' : '';
  const totalItem = `<span class="summary-item total-net">Total: ${totalSign}₹${fmtAmt(Math.abs(overallTotal))}</span>`;
  if (!items.length) return '<span class="summary-placeholder">No categories in view</span>';
  const sep = ' <span class="category-summary-separator">/</span> ';
  return items.join(sep) + sep + totalItem;
};
LedgerFeatures.shell.toggleAllCategories = function () {
  if (activeFilters.categories.size === categories.length) activeFilters.categories.clear();else categories.forEach(c => activeFilters.categories.add(c.id));
  renderCategoryMultiDropdown();
  applyFilters();
};
LedgerFeatures.shell.updateCatSelectedText = function () {
  const c = activeFilters.categories.size,
    t = categories.length,
    text = $('#catSelectedText');
  text.classList.toggle('user-content', c === 1 && c !== t);
  if (c === 0 || c === t) text.textContent = 'All';else if (c === 1) {
    const cat = categories.find(cat => cat.id === Array.from(activeFilters.categories)[0]);
    text.textContent = cat ? cat.name : '1';
  } else text.textContent = `${c}`;
};
LedgerFeatures.shell.showToast = function (msg, type, ms) {
  const box = $('#toastContainer');
  if (!box) return;
  const raw = String(msg == null ? '' : msg);
  let resolvedType = type || '';
  if (!resolvedType) {
    const trimmed = raw.trim();
    if (/^(?:❌|🚫|⛔)/.test(trimmed)) resolvedType = 'error';
    else if (/^(?:⚠️|⚠|🔒|⏳)/.test(trimmed)) resolvedType = 'warn';
    else if (/^(?:✅|✔|✓|🎉|💾|📤|📥)/.test(trimmed)) resolvedType = 'success';
    else resolvedType = 'info';
  }
  const life = ms || (resolvedType === 'error' ? 4500 : 3100);
  const dismissToast = el => {
    if (!el || !el.parentNode) return;
    el.classList.add('toast-leaving');
    setTimeout(() => { if (el.parentNode) el.remove(); }, 180);
  };
  /* એક જ સંદેશ ફરી આવે તો નવો ઉમેરવાને બદલે જૂનો રિફ્રેશ થાય (સંદેશા ભરાઈ ન જાય) */
  const dup = Array.from(box.children).find(x => x.dataset.aymMsg === raw);
  if (dup) {
    clearTimeout(Number(dup.dataset.aymTimer));
    dup.classList.remove('toast-leaving');
    dup.dataset.aymTimer = String(setTimeout(() => dismissToast(dup), life));
    return;
  }
  const t = document.createElement('div');
  t.className = 'toast toast-' + resolvedType;
  t.textContent = (typeof window.aymTranslate === 'function') ? window.aymTranslate(raw) : raw;
  t.dataset.aymMsg = raw;
  t.setAttribute('role', resolvedType === 'error' ? 'alert' : 'status');
  t.setAttribute('aria-live', resolvedType === 'error' ? 'assertive' : 'polite');
  box.appendChild(t);
  t.dataset.aymTimer = String(setTimeout(() => dismissToast(t), life));
  /* વધુમાં વધુ 3 સંદેશા — જૂના આપોઆપ જાય */
  const maxToast = (window.innerWidth && window.innerWidth < 700) ? 2 : 3;
  while (box.children.length > maxToast) {
    const oldest = box.firstElementChild;
    if (oldest) {
      clearTimeout(Number(oldest.dataset.aymTimer));
      box.removeChild(oldest);
    }
  }
  if (resolvedType === 'error') { try { if (typeof aymLog === 'function') aymLog('ui', raw); } catch (_) {} }
};
if (typeof window.aymWithBtnLoading !== 'function') {
  window.aymWithBtnLoading = async function (btnOrId, work) {
    const btn = typeof btnOrId === 'string' ? document.getElementById(btnOrId) : btnOrId;
    if (btn && btn.dataset && btn.dataset.aymBusy === '1') return false;
    const prevDisabled = btn ? !!btn.disabled : false;
    if (btn) {
      btn.dataset.aymBusy = '1';
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.classList.add('aym-btn-loading');
    }
    try {
      return await work();
    } finally {
      if (btn) {
        delete btn.dataset.aymBusy;
        btn.disabled = prevDisabled;
        btn.removeAttribute('aria-busy');
        btn.classList.remove('aym-btn-loading');
      }
    }
  };
}
LedgerFeatures.shell.updateCatTotal = function () {
  let t = 0;
  $('#categoryAmountRows').querySelectorAll('.amt-input').forEach(i => {
    const v = parseFloat(i.value);
    if (!isNaN(v)) t += v;
  });
  $('#categoryAmountTotal').textContent = 'Total: ₹' + fmtAmt(t);
  if (typeof refreshEntryModulePanel === 'function') refreshEntryModulePanel();
};
LedgerFeatures.shell.createCatSelect = function (sel) {
  const s = document.createElement('select');
  s.className = 'cat-select';
  s.required = !0;
  s.setAttribute('aria-label', 'કેટેગરી પસંદ કરો');
  s.innerHTML = '<option value=""' + (!sel ? ' selected' : '') + '>-- કેટેગરી પસંદ કરો --</option>' +
    categories.map(c => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)} (${c.type === 'income' ? 'Inc' : 'Exp'})</option>`).join('');
  s.addEventListener('change', function () {
    updateRowBadge(this);
  });
  return s;
};
LedgerFeatures.shell.createAmtInput = function (val) {
  const i = document.createElement('input');
  i.type = 'number';
  i.inputMode = 'decimal';
  i.className = 'amt-input';
  i.placeholder = 'Amount';
  i.step = '0.01';
  i.min = '0.01';
  i.required = !0;
  i.value = val;
  i.addEventListener('input', updateCatTotal);
  i.addEventListener('change', updateCatTotal);
  return i;
};
LedgerFeatures.shell.createRemoveBtn = function () {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn-remove-row';
  b.textContent = '✕';
  b.title = 'Remove';
  b.addEventListener('click', function () {
    removeRow(this.closest('.category-amount-row'));
  });
  return b;
};
LedgerFeatures.shell.updateRemoveBtns = function () {
  const rows = $('#categoryAmountRows').querySelectorAll('.category-amount-row');
  rows.forEach(r => {
    const b = r.querySelector('.btn-remove-row');
    if (b) {
      b.classList.toggle('category-remove-muted', rows.length <= 1);
    }
  });
};
LedgerFeatures.shell.refreshAllSelects = function () {
  $('#categoryAmountRows').querySelectorAll('.category-amount-row').forEach(r => {
    const s = r.querySelector('.cat-select'),
      badge = r.querySelector('.cat-amt-row-badge');
    if (s) {
      const cv = s.value;
      s.innerHTML = '<option value="">-- Category --</option>' +
        categories.map(c => `<option value="${esc(c.id)}" ${c.id === cv ? 'selected' : ''}>${esc(c.name)} (${c.type === 'income' ? 'Inc' : 'Exp'})</option>`).join('');
      if (badge) badge.remove();
      if (s.value) {
        const cat = getCat(s.value);
        if (cat) {
          const nb = document.createElement('span');
          nb.className = 'cat-amt-row-badge ' + (cat.type === 'income' ? 'inc' : 'exp');
          nb.textContent = cat.type === 'income' ? 'Inc' : 'Exp';
          s.parentNode.insertBefore(nb, s.nextSibling);
        }
      }
    }
  });
};
LedgerFeatures.shell.resetForm = function () {
  closeEntryPenaltyPicker();
  document.getElementById('entryPaymentDetails').open = false;
  $('#editId').value = '';
  $('#entryDate').value = todayStr();
  $('#entryType').value = 'income';
  $('#entryVoucherNo').value = '';
  $('#entryPartyInput').value = '';
  $('#entryPaymentMode').value = 'Cash';
  $('#entryAccountType').value = 'cash';
  $('#entryRemarks').value = '';
  resetRows();
  $('#submitBtn').innerHTML = '<i class="fas fa-check-circle"></i> Add Entry';
  $('#submitBtn').className = 'btn btn-success';
  $('#cancelEditBtn').classList.add('is-hidden');
  $('#entryModalTitle').textContent = 'નવી એન્ટ્રી';
  const lpw = document.getElementById('entryLoanPanelWrap');
  if (lpw) lpw.classList.add('is-hidden');
  const lp = document.getElementById('entryLoanPanel');
  if (lp) lp.innerHTML = '';
  $('#entryVoucherNo').focus();
};
LedgerFeatures.shell.populateForm = function (e) {
  document.getElementById('entryPaymentDetails').open = true;
  if (!isAdmin()) {
    showToast('🔒');
    return;
  }
  $('#editId').value = e.id;
  $('#entryDate').value = e.date;
  $('#entryType').value = e.type;
  $('#entryVoucherNo').value = e.voucherNo || '';
  $('#entryPartyInput').value = (getParty(e.partyId) || {}).name || '';
  $('#entryPaymentMode').value = e.paymentMode || 'Cash';
  $('#entryAccountType').value = e.accountType || 'cash';
  $('#entryRemarks').value = e.remarks || '';
  resetRows(e.categoryId || '', e.amount || '');
  if (typeof refreshEntryModulePanel === 'function') setTimeout(refreshEntryModulePanel, 100);
  $('#submitBtn').innerHTML = '<i class="fas fa-pen-to-square"></i> Update';
  $('#submitBtn').className = 'btn btn-primary';
  $('#cancelEditBtn').classList.remove('is-hidden');
  $('#entryModalTitle').textContent = 'એન્ટ્રીમાં સુધારો';
  openEntryForm();
  $('#entryPartyInput').focus();
};
LedgerFeatures.shell.cancelEdit = function () {
  resetForm();
  showToast('સુધારો રદ થયો');
};
LedgerFeatures.shell.updateLiveClock = function () {
  $('#liveClock').textContent = new Date().toLocaleString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: !0
  });
};
LedgerFeatures.shell.startLiveClock = function () {
  if (liveClockInterval) clearInterval(liveClockInterval);
  updateLiveClock();
  liveClockInterval = setInterval(updateLiveClock, 1e3);
};
LedgerFeatures.shell.stopLiveClock = function () {
  if (liveClockInterval) {
    clearInterval(liveClockInterval);
    liveClockInterval = null;
  }
};
LedgerFeatures.shell.scheduleMidnightDateUpdate = function () {
  if (midnightTimeoutId) clearTimeout(midnightTimeoutId);
  const now = new Date(),
    nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1),
    ms = nextMidnight - now;
  midnightTimeoutId = setTimeout(() => {
    if (!$('#entryFormModal').classList.contains('is-hidden') && !$('#editId').value) {
      $('#entryDate').value = todayStr();
      showToast('📅 તારીખ અપડેટ થઈ');
    }
    scheduleMidnightDateUpdate();
  }, ms);
};
LedgerFeatures.shell.updateDashboard = function () {
  try { if (!window.__aymDashTick) { window.__aymDashTick = 1; setTimeout(function () { try { if (typeof aymBackupRemind === 'function') aymBackupRemind(); } catch (e) {} }, 1200); } } catch (e) {}
  const f = getFiltered();
  let incPaise = 0,
    expPaise = 0;
  f.forEach(e => {
    if (aymExcludedFromTotals(e)) return; /* Pending લોન એન્ટ્રી: યાદીમાં દેખાય, સરવાળામાં ન ગણાય */
    const p = loanCents(e.amount);
    if (e.type === 'income') incPaise += p;
    else if (e.type === 'expense') expPaise += p;
  });
  const inc = incPaise / 100, exp = expPaise / 100;
  animateNumber('totalIncome', inc);
  animateNumber('totalExpense', exp);
  const bal = (incPaise - expPaise) / 100;
  animateNumber('netBalance', bal);
  const nb = $('#netBalance');
  if (nb) nb.classList.toggle('is-negative-balance', bal < 0);
};
LedgerFeatures.shell.animateNumber = function (id, target) {
  const el = document.getElementById(id);
  if (!el) return;
  const current = parseFloat(el.textContent.replace(/[₹,]/g, '')) || 0,
    duration = 350,
    start = performance.now(),
    startVal = current;
  function update(time) {
    const progress = Math.min((time - start) / duration, 1),
      eased = 1 - Math.pow(1 - progress, 3),
      val = startVal + (target - startVal) * eased;
    el.textContent = '₹' + fmtAmt(val);
    if (progress < 1) requestAnimationFrame(update);else el.textContent = '₹' + fmtAmt(target);
  }
  requestAnimationFrame(update);
};
LedgerFeatures.shell.setDatePreset = function (preset) {
  const [s, e] = resolvePreset(preset);
  $('#startDate').value = s;
  $('#endDate').value = e;
  activeFilters.startDate = s;
  activeFilters.endDate = e;
  if (preset !== 'custom') $('#datePresetSelect').value = preset;
  applyFilters();
};
LedgerFeatures.shell.resolvePreset = function (p) {
  const t = todayStr(),
    d = n => {
      const dt = new Date();
      dt.setDate(dt.getDate() + n);
      return dateKey(dt);
    };
  switch (p) {
    case 'today':
      return [t, t];
    case 'yesterday':
      return [d(-1), d(-1)];
    case 'last7':
      return [d(-6), t];
    case 'last30':
      return [d(-29), t];
    case 'thisWeek':
      {
        const n = new Date();
        return [d(-(n.getDay() || 7) + 1), t];
      }
    case 'thisMonth':
      return [dateKey(new Date(new Date().getFullYear(), new Date().getMonth(), 1)), t];
    case 'thisQuarter':
      {
        const n = new Date();
        return [dateKey(new Date(n.getFullYear(), Math.floor(n.getMonth() / 3) * 3, 1)), t];
      }
    case 'thisYear':
      return [dateKey(new Date(new Date().getFullYear(), 0, 1)), t];
    case 'lastMonth':
      {
        const n = new Date();
        return [dateKey(new Date(n.getFullYear(), n.getMonth() - 1, 1)), dateKey(new Date(n.getFullYear(), n.getMonth(), 0))];
      }
    case 'lastQuarter':
      {
        const n = new Date(),
          q = Math.floor(n.getMonth() / 3);
        return [dateKey(new Date(n.getFullYear(), (q - 1) * 3, 1)), dateKey(new Date(n.getFullYear(), q * 3, 0))];
      }
    case 'lastYear':
      {
        const y = new Date().getFullYear() - 1;
        return [dateKey(new Date(y, 0, 1)), dateKey(new Date(y, 11, 31))];
      }
    case 'thisFinancialYear':
      {
        // Indian financial year: 1 Apr – 31 Mar
        const n = new Date();
        const fyStartYear = n.getMonth() >= 3 ? n.getFullYear() : n.getFullYear() - 1;
        return [dateKey(new Date(fyStartYear, 3, 1)), t];
      }
    case 'lastFinancialYear':
      {
        const n = new Date();
        const fyStartYear = (n.getMonth() >= 3 ? n.getFullYear() : n.getFullYear() - 1) - 1;
        return [dateKey(new Date(fyStartYear, 3, 1)), dateKey(new Date(fyStartYear + 1, 2, 31))];
      }
    default:
      return ['', ''];
  }
};
LedgerFeatures.shell.onPresetSelectChange = function () {
  if ($('#datePresetSelect').value === 'custom') $('#customDateInputs').classList.remove('is-hidden');else {
    $('#customDateInputs').classList.add('is-hidden');
    setDatePreset($('#datePresetSelect').value);
  }
};
LedgerFeatures.shell.onCustomDateChange = function () {
  $('#datePresetSelect').value = 'custom';
  activeFilters.startDate = $('#startDate').value;
  activeFilters.endDate = $('#endDate').value;
  applyFilters();
};
LedgerFeatures.shell.selectAllDates = function () {
  if (!entries.length) return showToast('⚠️ એન્ટ્રી નથી');
  const dates = entries.map(e => e.date).sort();
  $('#startDate').value = dates[0];
  $('#endDate').value = dates[dates.length - 1];
  $('#datePresetSelect').value = 'custom';
  $('#customDateInputs').classList.remove('is-hidden');
  activeFilters.startDate = dates[0];
  activeFilters.endDate = dates[dates.length - 1];
  applyFilters();
  showToast('📅 ' + fmtDate(dates[0]) + ' – ' + fmtDate(dates[dates.length - 1]));
};
LedgerFeatures.shell.quickCatSetType = function (t) {
  quickCatType = t;
  $('#quickCategoryType').value = t;
  $('#quickCatBtnIncome').className = t === 'income' ? 'active-income' : '';
  $('#quickCatBtnExpense').className = t === 'expense' ? 'active-expense' : '';
};
LedgerFeatures.shell.updateScrollHint = function (scrollId, hintId) {
  const scroll = document.getElementById(scrollId),
    hint = document.getElementById(hintId);
  if (!scroll || !hint) return;
  /* એક ક્ષણ પછી માપો: CSS લાગુ થયા પહેલાં માપવાથી ખોટી ઊંચાઈ મળે */
  const measure = function () {
    /* "નીચે વધુ છે" = ખરેખર સ્ક્રોલ થઈ શકે એટલી લાંબી યાદી, અને અત્યારે તળિયે નથી.
       પહેલાં ફક્ત scrollHeight > clientHeight જોવાતું; એટલે સ્ક્રોલ ન થાય એવી સ્થિતિમાં
       પણ લેબલ દેખાય રહેતું અને દબાવવાથી કંઈ થતું નહીં. */
    const canScroll = scroll.scrollHeight > scroll.clientHeight + 6;
    const atBottom = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 4;
    hint.classList.toggle('hidden', !(canScroll && !atBottom));
  };
  measure();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(measure);
  /* સ્ક્રોલ કરો, યાદી બદલાય, કે આંગળી ઉપાડો — ત્યારે ફરી માપો */
  if (!scroll.__aymHintBound) {
    scroll.__aymHintBound = true;
    const remeasure = function () { LedgerFeatures.shell.updateScrollHint(scrollId, hintId); };
    scroll.addEventListener('scroll', remeasure, { passive: true });
    if (typeof ResizeObserver === 'function') {
      try { new ResizeObserver(remeasure).observe(scroll); } catch (e) {}
    } else {
      window.addEventListener('resize', remeasure);
    }
  }
};
/* લેબલ દબાવો → સાચે જ તળિયે જાઓ; પહોંચી જાઓ એટલે લેબલ પોતે અદૃશ્ય થઈ જાય
   (એટલે એ "મૃત બટન" ન લાગે). */
LedgerFeatures.shell.scrollPanelToBottom = function (scrollId, hintId) {
  const el = document.getElementById(scrollId);
  if (!el) return;
  const hint = hintId ? document.getElementById(hintId) : null;
  try {
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  } catch (e) {
    el.scrollTop = el.scrollHeight;
  }
  setTimeout(function () {
    if (hint) hint.classList.add('hidden');
    if (el.__aymHintBound && hintId) {
      /* નીચે પહોંચ્યા પછી ફરી માપો — હવે atBottom સાચું હોવાથી લેબલ છુપાયેલું જ રહેશે */
      try { LedgerFeatures.shell.updateScrollHint(scrollId, hintId); } catch (e) {}
    }
  }, 420);
};
LedgerFeatures.shell.updateAllScrollHints = function () {
  updateScrollHint('partySettingsScroll', 'partyScrollHint');
  updateScrollHint('categorySettingsScroll', 'categoryScrollHint');
  updateScrollHint('userSettingsScroll', 'userScrollHint');
};
LedgerFeatures.shell.getVisCols = function () {
  return [{
    k: 'date',
    l: 'Date'
  }, {
    k: 'party',
    l: 'Party'
  }, {
    k: 'category',
    l: 'Category'
  }, {
    k: 'type',
    l: 'Type'
  }, {
    k: 'amount',
    l: 'Amount'
  }, {
    k: 'paymentMode',
    l: 'Mode'
  }, {
    k: 'voucherNo',
    l: 'Doc'
  }, {
    k: 'remarks',
    l: 'Remarks'
  }].filter(c => reportColSettings[c.k] !== !1);
};
LedgerFeatures.shell.fmtDetail = function (e) {
  const p = [];
  const settings = reportColSettings && typeof reportColSettings === 'object' ? reportColSettings : {};
  const enabled = key => settings[key] !== false;
  const partyName = (getParty(e.partyId) || {}).name || '—';
  /* Keep the member name present in expanded details even when an old or
     partial column preference object omitted the party flag. */
  p.push('<strong class="report-detail-party user-content">' + esc(partyName) + '</strong>');
  if (enabled('date')) p.push(esc(fmtDate(e.date)));
  if (enabled('category')) p.push(esc((getCat(e.categoryId) || {}).name || '—'));
  if (enabled('amount')) p.push('₹' + esc(fmtAmt(e.amount)));
  if (enabled('type')) p.push(e.type === 'income' ? 'Inc' : 'Exp');
  if (enabled('paymentMode') && e.paymentMode) p.push(esc(e.paymentMode));
  if (enabled('voucherNo') && e.voucherNo) p.push('#' + esc(e.voucherNo));
  if (enabled('remarks') && e.remarks) p.push(esc(e.remarks));
  if (aymIsVoidedLoanEntry(e)) p.push(aymPendingBadge(e));
  return p.join(' <span class="report-detail-separator" aria-hidden="true">·</span> ');
};
LedgerFeatures.shell.toggleAutoSMS = function (el) {
  if (!isAdmin()) {
    el.checked = !el.checked;
    return showToast('🔒');
  }
  saveAutoSMS(el.checked);
  updateHeaderSMSBtn();
  showToast(el.checked ? '📩 ON' : '📩 OFF');
};
LedgerFeatures.shell.updateHeaderSMSBtn = function () {
  const btn = document.getElementById('headerSMSBtn');
  if (!btn) return;
  const isOn = loadAutoSMS();
  btn.classList.toggle('on', isOn);
  btn.title = isOn ? 'Auto SMS: ON (click to turn off)' : 'Auto SMS: OFF (click to turn on)';
};
LedgerFeatures.shell.openSMSApp = function (phone, text) {
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  if (!isMobile) {
    try {
      navigator.clipboard.writeText(text).then(() => {
        showToast('📋 કોપી થયું — WhatsApp/SMS માં પેસ્ટ કરો');
        const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
        if (confirm('WhatsApp માં આ સંદેશ મોકલવા ખોલવું?')) {
          window.open(waUrl, '_blank', 'noopener,noreferrer');
        }
      }).catch(() => {
        const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
        window.open(waUrl, '_blank', 'noopener,noreferrer');
      });
    } catch (e) {
      const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    }
    return;
  }
  const sep = isIOS ? '&' : '?';
  const url = `sms:${phone}${sep}body=${encodeURIComponent(text)}`;
  try {
    window.location.href = url;
    showToast('📩 SMS એપ ખૂલી રહી છે…');
  } catch (e) {
    navigator.clipboard.writeText(text).then(() => showToast('📋 કોપી થયું')).catch(() => {});
  }
};
LedgerFeatures.shell.updateDateFormatInfo = function () {
  const sd = new Date(2025, 0, 15);
  const f = sd.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
  const ex = document.getElementById('dateFormatExample'),
    s = document.getElementById('dateFormatSample');
  if (ex) ex.textContent = 'DD MMM YYYY';
  if (s) s.textContent = f;
};
LedgerFeatures.shell.updateTotalEntriesCount = function () {
  const el = document.getElementById('totalEntriesCount');
  if (el) el.textContent = entries.length;
};
LedgerFeatures.shell.previewClearByDate = function () {
  const start = document.getElementById('clearStartDate').value,
    end = document.getElementById('clearEndDate').value;
  const msg = document.getElementById('clearPreviewMsg');
  if (!msg) return;
  msg.classList.remove('range-preview--warning', 'range-preview--empty', 'range-preview--count');
  if (!start || !end) {
    msg.innerHTML = '⚠️ Select both dates.';
    msg.classList.add('range-preview--warning');
    return;
  }
  if (start > end) {
    msg.innerHTML = '⚠️ Start < End';
    msg.classList.add('range-preview--warning');
    return;
  }
  const count = entries.filter(e => e.date >= start && e.date <= end).length;
  if (count === 0) {
    msg.innerHTML = `📭 None`;
    msg.classList.add('range-preview--empty');
  } else {
    msg.innerHTML = `📋 Found <strong class="range-preview-count">${count}</strong> entries`;
    msg.classList.add('range-preview--count');
  }
};
LedgerFeatures.shell.clearByDateRange = function () {
  if (!isAdmin()) return;
  const start = document.getElementById('clearStartDate').value,
    end = document.getElementById('clearEndDate').value;
  if (!start || !end) return showToast('⚠️ બંને પસંદ કરો');
  if (start > end) return showToast('⚠️ ખોટું છે');
  const count = entries.filter(e => e.date >= start && e.date <= end).length;
  if (count === 0) return showToast('📭 કંઈ નથી');
  if (!confirm(`${count} એન્ટ્રી ડિલીટ કરવી?\n\nઆ પાછું લાવી શકાશે નહીં.`)) return;
  entries = entries.filter(e => !(e.date >= start && e.date <= end));
  moduleRecords = moduleRecords.filter(r => !(r.date >= start && r.date <= end));
  persistAll();
  refreshEntryViews();
  updateTotalEntriesCount();
  if (currentModuleId) renderCustomModuleTable();
  if (typeof updateUserBadge === 'function') updateUserBadge();
  showToast(`🗑️ ${count} ડિલીટ થયું`);
  document.getElementById('clearStartDate').value = '';
  document.getElementById('clearEndDate').value = '';
};
LedgerFeatures.shell.clearAllEntries = async function () {
  if (!isAdmin()) return showToast('🔒');
  if ((cloudCfg.provider || 'jsonbin') !== 'supabase') return showToast('⚠️ Global Reset માટે Supabase Cloud Sync પસંદ કરો.');
  const counts = {
    entries: entries.length, records: moduleRecords.length, loans: loanForms.length,
    gc: guarantorChangeForms.length, messages: messages.length, parties: parties.length,
    categories: categories.length, modules: customModules.length,
    users: users.filter(u => u.role !== 'admin').length
  };
  const totalAll = Object.values(counts).reduce((a, b) => a + b, 0);
  const localSummary = totalAll ? ('\n\nઆ ડિવાઇસ પર: ' + totalAll + ' રેકોર્ડ') : '';
  if (!confirm('⚠️ Global Reset — દરેક device અને Supabase cloudમાંથી બધો ledger data કાયમ માટે કાઢવો?\n\nઆમાં દરેક sync name, Party applications, requests અને Party logins આવશે.' + localSummary + '\n\nAdmin login, સંસ્થાની ઓળખ અને settings જળવાશે. બેકઅપમાંથી પાછું લાવ્યા સિવાય Undo નથી.')) return;
  if (prompt('આ કાયમી resetની ખાતરી માટે RESET લખો:') !== 'RESET') return;
  if (typeof window.aymGlobalLedgerReset !== 'function') return showToast('❌ Global Reset module તૈયાર નથી. પેજ refresh કરો.');
  try {
    await window.aymGlobalLedgerReset();
  } catch (error) {
    showToast('❌ Global Reset નિષ્ફળ: ' + String(error && error.message || error));
  }
};
/* ---- an English name is kept in capitals ---------------------------------
   A Party is written in Gujarati, in English, or in a mix. An English name has
   a case, and two spellings of one name must not read as two people: it is
   stored in capitals. Gujarati has no case, and a mixed name is ambiguous, so
   both are left exactly as typed. */
function aymCapitalName(value) {
  var v = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  if (!v || !/[A-Za-z]/.test(v) || !/^[\x20-\x7E]+$/.test(v)) return v;
  return v.toUpperCase();
}
window.aymCapitalName = aymCapitalName;
/* Ledgers written before the rule existed are repaired once, on load, and only
   when a name really changes — a quiet start writes nothing. */
function aymCapitalizePartyNames() {
  var changed = false;
  try {
    (parties || []).forEach(function (p) {
      var n = aymCapitalName(p && p.name);
      if (p && n && n !== p.name) { p.name = n; changed = true; }
    });
    (users || []).forEach(function (u) {
      if (!u || u.role !== 'party') return;
      var n = aymCapitalName(u.name);
      if (n && n !== u.name) { u.name = n; changed = true; }
    });
    if (changed) persistAll();
  } catch (_) {}
  return changed;
}
window.aymCapitalizePartyNames = aymCapitalizePartyNames;
LedgerFeatures.shell.initApp = function () {
  try { aymCapitalizePartyNames(); } catch (_) {}
  /* Do not recreate a removed loan module during every app startup.
     Loan accounting is initialized on demand when a loan is actually accepted. */
  $('#entryDate').value = todayStr();
  $('#entryType').value = 'income';
  populatePartyList();
  refreshAllSelects();
  applyLogo();
  setDatePreset('all');
  $('#customDateInputs').classList.add('is-hidden');
  renderCategoryMultiDropdown();
  updateAdminButtons();
  updateCloudUI();
  loadAutoSMSCheckbox();
  renderSidebarModules();
  if (isAdmin() || isViewer()) {
    renderAdminTableHead();
    renderTable();
    document.getElementById('partyDetailOptions').classList.add('is-hidden');
    $('#desktopHint').innerHTML = '<i class="fas fa-lightbulb"></i> Party પર click';
  } else {
    renderPartyTableHead();
    renderPartyCategoryReport();
    document.getElementById('partyDetailOptions').classList.remove('is-hidden');
    $('#desktopHint').innerHTML = '<i class="fas fa-lightbulb"></i> Click category';
  }
  updateDashboard();
  resetRows();
  updateCatTotal();
  $('#entryFormModal').classList.add('is-hidden');
  $('#viewEntryModal').classList.add('is-hidden');
  document.body.classList.remove('aym-scroll-locked');
  stopLiveClock();
  updatePartyFilterInfo();
  updateUserBadge();
  updateTotalEntriesCount();
  applySidebarState();
  closeSidebar();
  restoreSidebarSections();
  updateDetailsToggleLabel();
  document.querySelectorAll('.account-tab').forEach(b => b.classList.toggle('active', b.dataset.acc === 'all'));
  if (isViewer()) {
    applyViewerMode();
    switchView('home');
  } else {
    switchView('home');
  }
  if (isParty() || isViewer()) updatePartyDashboard();
  updateUnreadBadge();
  if (typeof renderSettingsModules === 'function') renderSettingsModules();
  if (typeof renderSettingsLoan === 'function') renderSettingsLoan();
  if (typeof renderLoanTermsList === 'function') renderLoanTermsList();
  if (typeof renderLoanPlansTable === 'function') renderLoanPlansTable();
  if (typeof renderLoanFormsList === 'function') renderLoanFormsList();
  if (typeof updateLoanFormBadge === 'function') updateLoanFormBadge();
  if (typeof renderGcFormList === 'function') renderGcFormList();
  if (typeof renderGcTermsList === 'function') renderGcTermsList();
  if (typeof updateGcAvailablePartyDatalist === 'function') updateGcAvailablePartyDatalist();
  updateHeaderSMSBtn();
  setTimeout(updateAllScrollHints, 200);
};

// SOURCE: src/features/accounts.js
/** accounts feature. State is supplied by the shared runtime; no startup side effects here. */
LedgerFeatures.accounts = Object.create(null);
LedgerFeatures.accounts.getModule = function (id) {
  return customModules.find(m => m.id === id);
};
LedgerFeatures.accounts.findModuleByGivenCat = function (catId) {
  if (!catId) return undefined;
  const primary = aymPrimaryLoanModule(customModules);
  if (primary && primary.givenCatId === catId) return primary;
  return customModules.find(m => m && m.givenCatId === catId);
};
LedgerFeatures.accounts.findModuleByRecoveryCat = function (catId) {
  if (!catId) return undefined;
  const primary = aymPrimaryLoanModule(customModules);
  if (primary && primary.recoveryCatId === catId) return primary;
  return customModules.find(m => m && m.recoveryCatId === catId);
};
/* eslint-disable-next-line no-unused-vars -- વપરાશ નથી, પણ ભવિષ્યના મોડ્યુલ માટે રાખેલું */
LedgerFeatures.accounts.getModuleName = function (id) {
  const m = getModule(id);
  return m ? m.name : 'Module';
};
LedgerFeatures.accounts.getModuleIcon = function (id) {
  const m = getModule(id);
  return m ? m.icon || 'fa-layer-group' : 'fa-layer-group';
};
LedgerFeatures.accounts.renderSidebarModules = function () {
  const wrap = document.getElementById('sidebarCustomModules');
  if (!wrap) return;
  wrap.innerHTML = customModules.map(m => `<button data-aym-click="3dcca727" data-aym-args="${encodeURIComponent(JSON.stringify([m.id]))}" id="navModule_${esc(m.id)}"><i class="fas ${esc(m.icon ||'fa-layer-group')}"></i> ${esc(m.name)}</button>`).join('');
};
LedgerFeatures.accounts.getPartyModuleRecords = function (partyId, moduleId) {
  return moduleRecords.filter(r => r.partyId === partyId && !aymIsVoidedLoanRecord(r) && (moduleId ? r.moduleId === moduleId : true));
};
LedgerFeatures.accounts.getPartyTotalPenalty = function (partyId) {
  return getPartyModuleRecords(partyId).filter(r => !aymIsVoidedLoanRecord(r)).reduce((s, r) => s + calcRecordPenalty(r).total, 0);
};
LedgerFeatures.accounts.recalcModuleInstallment = function () {
  const amt = loanCents((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('moduleAmount'))==null?void 0:_document$getElementB.value;})());
  const count = Number((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('moduleTotalInst'))==null?void 0:_document$getElementB.value;})());
  const inst = loanCents((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('moduleInstAmount'))==null?void 0:_document$getElementB.value;})());
  document.getElementById('moduleLastAmount').value = count > 0 && inst > 0 ? (Math.max(0, amt - (count - 1) * inst) / 100).toFixed(2) : '0';
  const dates = getInstallmentDates((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('moduleDate'))==null?void 0:_document$getElementB.value;})(), count);
  document.getElementById('moduleInstStart').value = dates.first;
  document.getElementById('moduleInstEnd').value = dates.last;
};
LedgerFeatures.accounts.renderSettingsModules = function () {
  const list = document.getElementById('moduleSettingsList');
  if (!list) return;
  list.innerHTML = customModules.length === 0 ? '<li class="module-settings-empty">હજુ કોઈ વિભાગ બનાવ્યો નથી.</li>' : customModules.map(m => {
    const gCat = getCat(m.givenCatId),
      rCat = getCat(m.recoveryCatId);
    const recCount = moduleRecords.filter(r => r.moduleId === m.id).length;
    const isLoan = aymIsLoanModule(m);
    return `<li id="module-item-${esc(m.id)}" class="module-settings-item${isLoan ? ' module-settings-item--loan' : ''}">
            <div class="item-info"><strong><i class="fas ${esc(m.icon ||'fa-layer-group')} module-settings-icon"></i>${esc(m.name)}${isLoan ? ' <span class="badge module-settings-loan-badge"><i class="fas fa-box module-settings-loan-badge__icon"></i>લોન વિભાગ</span>' : ''}</strong><span class="mobile"><span>આપવાનું:</span> <b class="module-settings-category--given">${gCat ? esc(gCat.name) : '—'}</b><span> | વસૂલાત:</span> <b class="module-settings-category--recovery">${rCat ? esc(rCat.name) : '—'}</b><span> | રેકોર્ડ:</span> ${recCount}</span></div>
            <div class="item-actions module-settings-actions"><button class="btn btn-edit btn-xs" data-aym-click="3fc7b22a" data-aym-args="${encodeURIComponent(JSON.stringify([m.id]))}" title="Edit"><i class="fas fa-pen-to-square"></i></button><button class="btn btn-danger btn-xs" data-aym-click="fb28a4c4" data-aym-args="${encodeURIComponent(JSON.stringify([m.id]))}" title="Delete"><i class="fas fa-trash-alt"></i></button></div>
        </li>`;
  }).join('');
  const givenSel = document.getElementById('newModuleGivenCat');
  const recSel = document.getElementById('newModuleRecoveryCat');
  if (givenSel) givenSel.innerHTML = '<option value="">-- આપવાની કેટેગરી (જાવક) --</option>' + categories.filter(c => c.type === 'expense' && !customModules.some(m => m.givenCatId === c.id)).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  if (recSel) recSel.innerHTML = '<option value="">-- વસૂલાતની કેટેગરી (આવક) --</option>' + categories.filter(c => c.type === 'income' && !customModules.some(m => m.recoveryCatId === c.id)).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
};
LedgerFeatures.accounts.addCustomModule = function () {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const name = document.getElementById('newModuleName').value.trim();
  const icon = document.getElementById('newModuleIcon').value.trim() || 'fa-layer-group';
  const givenCatId = document.getElementById('newModuleGivenCat').value;
  const recoveryCatId = document.getElementById('newModuleRecoveryCat').value;
  if (!name) return showToast('⚠️ મોડ્યુલનું નામ જરૂરી');
  if (!givenCatId) return showToast('⚠️ આપવાની (જાવક) કેટેગરી પસંદ કરો');
  if (!recoveryCatId) return showToast('⚠️ વસૂલાતની (આવક) કેટેગરી પસંદ કરો');
  if (!getCat(givenCatId) || getCat(givenCatId).type !== 'expense' || !getCat(recoveryCatId) || getCat(recoveryCatId).type !== 'income') return showToast('⚠️ કેટેગરીનો આવક/જાવક પ્રકાર તપાસો');
  if (customModules.some(m => m.name.toLowerCase() === name.toLowerCase())) return showToast('⚠️ આ નામ પહેલેથી છે');
  if (customModules.some(m => m.givenCatId === givenCatId || m.recoveryCatId === recoveryCatId)) return showToast('⚠️ આ કેટેગરી પહેલેથી વપરાયેલી છે');
  const kindEl = document.getElementById('newModuleKind'), kind = kindEl && kindEl.value || 'general';
  if (kind === 'loan' && customModules.some(m => m.penaltyCatId === givenCatId || m.penaltyCatId === recoveryCatId)) return showToast('⚠️ જોડાયેલ કેટેગરી માટે હાલનો વિભાગ લોન તરીકે પસંદ કરો.');
  const id = 'mod_' + uid();
  const penalty = kind === 'loan' ? categories.find(c => aymLoanPenaltyName(c) && !customModules.some(m => m.givenCatId === c.id || m.recoveryCatId === c.id || m.penaltyCatId === c.id)) : null;
  customModules.push({ id, name, icon, givenCatId, recoveryCatId, penaltyCatId: penalty ? penalty.id : undefined, kind, isLoanModule: kind === 'loan' });
  if (kind === 'loan') aymLoanSelection(customModules, id, true);
  persistAll();
  renderSettingsModules();
  renderSidebarModules();
  refreshEntryModulePanel();
  document.getElementById('newModuleName').value = '';
  document.getElementById('newModuleGivenCat').value = '';
  document.getElementById('newModuleRecoveryCat').value = '';
  document.getElementById('newModuleIcon').value = 'fa-layer-group';
  showToast('✅ વિભાગ "' + name + '" બની ગયો');
};
LedgerFeatures.accounts.startEditModule = function (id) {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const modData = getModule(id);
  if (!modData) return;
  const li = document.getElementById('module-item-' + id);
  if (!li) return;
  const expCats = categories.filter(c => c.type === 'expense');
  const incCats = categories.filter(c => c.type === 'income');
  const givenOpts = expCats.map(c => `<option value="${c.id}" ${modData.givenCatId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  const recOpts = incCats.map(c => `<option value="${c.id}" ${modData.recoveryCatId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  const isLoan = aymIsLoanModule(modData), kind = isLoan ? 'loan' : (modData.kind || 'general');
  const kindOpts = typeof window.aymKindOptionsHtml === 'function' ? window.aymKindOptionsHtml(kind) : `<option value="general" ${kind === 'general' ? 'selected' : ''}>સામાન્ય વિભાગ</option><option value="distribution" ${kind === 'distribution' ? 'selected' : ''}>વિતરણ વિભાગ</option><option value="loan" ${kind === 'loan' ? 'selected' : ''}>લોન વિભાગ</option>`;
  li.classList.add('settings-inline-edit-active');
  li.innerHTML = `<div class="settings-inline-edit-stack">
        ${isLoan ? '<div class="settings-inline-edit-loan-note"><i class="fas fa-info-circle"></i> લોન મોડ્યુલ</div>' : ''}
        <div class="settings-inline-edit-grid">
            <div><label class="settings-inline-edit-label">Name</label><input type="text" id="em_name_${id}" value="${esc(modData.name)}" class="settings-inline-edit-control"></div>
            <div><label class="settings-inline-edit-label">Icon</label><input type="text" id="em_icon_${id}" value="${esc(modData.icon || 'fa-layer-group')}" class="settings-inline-edit-control"></div>
        </div>
        <div><label class="settings-inline-edit-label" for="em_kind_${id}">વિભાગનો પ્રકાર</label><select id="em_kind_${id}" class="settings-inline-edit-control module-kind-edit-select">${kindOpts}</select></div>
        <div class="settings-inline-edit-grid">
            <div><label class="settings-inline-edit-label settings-inline-edit-label--expense">આપેલ (જાવક) *</label><select id="em_given_${id}" class="settings-inline-edit-control"><option value="">-- Select --</option>${givenOpts}</select></div>
            <div><label class="settings-inline-edit-label settings-inline-edit-label--income">વસૂલાત (આવક) *</label><select id="em_rec_${id}" class="settings-inline-edit-control"><option value="">-- Select --</option>${recOpts}</select></div>
        </div>
        <div class="settings-inline-edit-actions"><button class="btn btn-success btn-xs settings-inline-edit-save" data-aym-click="2b12f5c1" data-aym-args="${encodeURIComponent(JSON.stringify([id]))}" ><i class="fas fa-save"></i> સેવ</button><button class="btn btn-ghost btn-xs settings-inline-edit-cancel" data-aym-click="2fceb3fe" ><i class="fas fa-times"></i></button></div>
    </div>`;
  (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('em_name_'+id))==null?void 0:_document$getElementB.focus();})();
};
LedgerFeatures.accounts.saveEditModule = function (id) {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const m = getModule(id);
  if (!m) return;
  const nm = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('em_name_'+id))==null?void 0:_document$getElementB.value.trim();})() || m.name;
  const ic = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('em_icon_'+id))==null?void 0:_document$getElementB.value.trim();})() || 'fa-layer-group';
  const givenCatId = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('em_given_'+id))==null?void 0:_document$getElementB.value;})() || '';
  const recoveryCatId = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('em_rec_'+id))==null?void 0:_document$getElementB.value;})() || '';
  if (!givenCatId) return showToast('⚠️ આપેલ (જાવક) કેટેગરી જરૂરી');
  if (!recoveryCatId) return showToast('⚠️ જમા (આવક) કેટેગરી જરૂરી');
  const gCat = getCat(givenCatId),
    rCat = getCat(recoveryCatId);
  if (!gCat || gCat.type !== 'expense') return showToast('⚠️ આપેલ કેટેગરી જાવક હોવી જોઈએ');
  if (!rCat || rCat.type !== 'income') return showToast('⚠️ જમા કેટેગરી આવક હોવી જોઈએ');
  if (customModules.some(x => x.id !== id && (x.givenCatId === givenCatId || x.recoveryCatId === recoveryCatId))) return showToast('⚠️ આ કેટેગરી વપરાયેલી છે');
  const wasLoan = aymIsLoanModule(m), history = aymLoanSectionHasHistory(m);
  const kindEl = document.getElementById('em_kind_' + id), kind = kindEl && kindEl.value || (wasLoan ? 'loan' : m.kind || 'general');
  if (kind === 'loan' && customModules.some(x => x.id !== id && (x.penaltyCatId === givenCatId || x.penaltyCatId === recoveryCatId))) return showToast('⚠️ જોડાયેલ કેટેગરી માટે હાલનો વિભાગ લોન તરીકે પસંદ કરો.');
  if (wasLoan && history && (kind !== 'loan' || m.givenCatId && givenCatId !== m.givenCatId || m.recoveryCatId && recoveryCatId !== m.recoveryCatId)) return showToast('⚠️ આ વિભાગમાં જૂના લોન રેકોર્ડ છે — લોન પ્રકાર અને કેટેગરીના ID જળવાશે.');
  if (kind === 'loan' && !wasLoan && !aymLoanSelection(customModules, id, true)) return showToast('⚠️ ઉપયોગમાં રહેલા વિતરણ વિભાગને લોનમાં બદલી શકાતો નથી.');
  m.name = nm;
  m.icon = ic;
  m.givenCatId = givenCatId;
  m.recoveryCatId = recoveryCatId;
  m.kind = kind;
  if (kind === 'loan') aymLoanSelection(customModules, id, true);
  else if (wasLoan) aymLoanSelection(customModules, id, false);
  else m.isLoanModule = false;
  persistAll();
  renderSettingsModules();
  renderSidebarModules();
  refreshEntryModulePanel();
  if (currentModuleId === id) renderCustomModuleTable();
  showToast('✅ મોડ્યુલ અપડેટ થયું');
};
LedgerFeatures.accounts.deleteCustomModule = function (id) {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const m = getModule(id);
  if (!m) return;
  if (aymIsLoanModule(m) && aymLoanSectionHasHistory(m)) return showToast('⚠️ આ વિભાગમાં જૂના લોન રેકોર્ડ છે — ડિલીટ નહીં થાય. નામ બદલી શકો છો.');
  const recCount = moduleRecords.filter(r => r.moduleId === id).length;
  if (!confirm(`વિભાગ "${m.name}" ડિલીટ કરવો?\n\nસાથે ${recCount} રેકોર્ડ અને તેની બધી જોડાયેલી એન્ટ્રી જશે.`)) return;
  const linkedIds = new Set();
  moduleRecords.filter(r => r.moduleId === id).forEach(r => {
    if (r.expenseEntryId) linkedIds.add(r.expenseEntryId);
    (r.payments || []).forEach(p => {
      if (p.incomeEntryId) linkedIds.add(p.incomeEntryId);
    });
  });
  if (linkedIds.size) entries = entries.filter(e => !linkedIds.has(e.id));
  moduleRecords = moduleRecords.filter(r => r.moduleId !== id);
  customModules = customModules.filter(x => x.id !== id);
  persistAll();
  renderSettingsModules();
  renderSidebarModules();
  refreshEntryViews();
  if (currentModuleId === id) {
    currentModuleId = null;
    switchView('home');
  }
  showToast('🗑️ ડિલીટ થયું');
};
LedgerFeatures.accounts.entryPenaltyOptions = function (date, excludedPaymentId = null) {
  if (!parseLoanDate(date)) return [];
  return moduleRecords.flatMap(rec => {
    if (!getModule(rec.moduleId) || !Number(rec.totalInstallments)) return [];
    const source = excludedPaymentId ? {
      ...rec,
      payments: (rec.payments || []).filter(p => p.id !== excludedPaymentId)
    } : rec;
    return getAvailablePenaltyRows(source, date).filter(s => s.penalty > 0.005).map(s => ({
      rec,
      installment: s.num,
      penaltyKey: s.penaltyKey,
      due: s.penalty,
      value: encodeURIComponent(JSON.stringify([rec.id, s.penaltyKey])),
      label: `${(getParty(rec.partyId) || {}).name || '—'} · લોન ${fmtDate(getRecordLoanDate(rec))} ₹${fmtAmt(rec.amount)} · હપ્તો ${s.num} (${fmtDate(s.dueStr)}) · દંડ બાકી ₹${fmtAmt(s.penalty)}`
    }));
  });
};
LedgerFeatures.accounts.getEntryPenaltyTargets = function (row) {
  try {
    const values = JSON.parse(row.dataset.penaltyTargets || '[]');
    return Array.isArray(values) ? [...new Set(values.filter(v => typeof v === 'string'))] : [];
  } catch (_) {
    return [];
  }
};
LedgerFeatures.accounts.renderEntryPenaltyPicker = function () {
  const picker = document.getElementById('entryPenaltyPicker');
  if (!picker || picker.classList.contains('is-hidden')) return;
  const index = Number(picker.dataset.rowIdx),
    row = document.querySelectorAll('#categoryAmountRows .category-amount-row')[index];
  if (!row || !isLoanPenaltyCategory((()=>{var _row$querySelector;return (_row$querySelector=row.querySelector('.cat-select'))==null?void 0:_row$querySelector.value;})())) {
    closeEntryPenaltyPicker();
    return;
  }
  const options = entryPenaltyOptions(document.getElementById('entryDate').value);
  const selected = getEntryPenaltyTargets(row).filter(v => options.some(o => o.value === v));
  const list = document.getElementById('entryPenaltyPickerChoices'),
    scrollTop = list.scrollTop;
  list.innerHTML = options.length ? options.map(o => `<label><input type="checkbox" class="loan-penalty-choice" data-row-idx="${index}" value="${esc(o.value)}" data-aym-change="e12f07d4" data-aym-args="${encodeURIComponent(JSON.stringify([index]))}" ${selected.includes(o.value) ? 'checked' : ''}><span class="entry-penalty-choice-label">${esc(o.label)}</span></label>`).join('') : '<p class="entry-penalty-picker-empty">પસંદ કરેલી તારીખે કોઈ હપ્તાનો દંડ બાકી નથી.</p>';
  list.scrollTop = scrollTop;
  const reserved = new Map();
  Array.from(document.querySelectorAll('#categoryAmountRows .category-amount-row')).slice(0, index).forEach(previous => {
    if (isLoanPenaltyCategory((()=>{var _previous$querySelect;return (_previous$querySelect=previous.querySelector('.cat-select'))==null?void 0:_previous$querySelect.value;})())) allocateEntryPenalties(getEntryPenaltyTargets(previous), (()=>{var _previous$querySelect;return (_previous$querySelect=previous.querySelector('.amt-input'))==null?void 0:_previous$querySelect.value;})(), options, reserved);
  });
  const allocation = allocateEntryPenalties(selected, (()=>{var _row$querySelector;return (_row$querySelector=row.querySelector('.amt-input'))==null?void 0:_row$querySelector.value;})(), options, reserved);
  document.getElementById('entryPenaltyPickerPreview').innerHTML = `<strong>${selected.length} હપ્તા પસંદ</strong>${allocation.allocations.map(a => `<div>${esc(a.target.label)} → <b>જમા ₹${fmtAmt(a.amount)}</b></div>`).join('')}${allocation.remaining > 0 && selected.length ? `<div class="entry-penalty-picker-excess">પસંદ કરેલા બાકી દંડથી ₹${fmtAmt(allocation.remaining / 100)} વધુ છે.</div>` : ''}`;
};
LedgerFeatures.accounts.openEntryPenaltyPicker = function (index) {
  const row = document.querySelectorAll('#categoryAmountRows .category-amount-row')[index];
  if (!row || !isLoanPenaltyCategory((()=>{var _row$querySelector;return (_row$querySelector=row.querySelector('.cat-select'))==null?void 0:_row$querySelector.value;})())) return;
  const picker = document.getElementById('entryPenaltyPicker');
  picker.dataset.rowIdx = index;
  picker.classList.remove('is-hidden');
  renderEntryPenaltyPicker();
  (picker.querySelector('.loan-penalty-choice') || picker.querySelector('.penalty-picker-foot button')).focus();
};
LedgerFeatures.accounts.closeEntryPenaltyPicker = function () {
  const picker = document.getElementById('entryPenaltyPicker');
  if (!picker || picker.classList.contains('is-hidden')) return;
  const index = Number(picker.dataset.rowIdx);
  picker.classList.add('is-hidden');
  const opener = document.getElementById(`entryPenaltyOpen-${index}`);
  if (opener && !document.getElementById('entryFormModal').classList.contains('is-hidden')) opener.focus();
};
LedgerFeatures.accounts.refreshEntryModulePanel = function () {
  const wrap = document.getElementById('entryLoanPanelWrap');
  const panel = document.getElementById('entryLoanPanel');
  if (!wrap || !panel) return;
  const rows = document.querySelectorAll('#categoryAmountRows .category-amount-row');
  let html = '',
    hasModuleRow = false,
    partyId = null;
  const partyVal = document.getElementById('entryPartyInput').value.trim();
  if (partyVal) {
    const p = findParty(partyVal);
    if (p) partyId = p.id;
  }
  const editEntry = entries.find(e => e.id === document.getElementById('editId').value);
  const isEdit = !!editEntry;
  const penaltyOptions = entryPenaltyOptions(document.getElementById('entryDate').value, editEntry && editEntry.linkedPaymentId);
  const previewReserved = new Map();
  rows.forEach((r, idx) => {
    const catSel = r.querySelector('.cat-select'),
      amtInp = r.querySelector('.amt-input');
    if (!catSel || !catSel.value) return;
    const catId = catSel.value,
      amt = parseFloat(amtInp.value) || 0;
    const cat = getCat(catId),
      catLabel = cat ? cat.name : '';
    const givenModule = aymResolveGivenModule(catId);
    const recoveryModule = findModuleByRecoveryCat(catId);
    if (isLoanPenaltyCategory(catId)) {
      hasModuleRow = true;
      const linkedRec = isEdit && moduleRecords.find(x => x.id === editEntry.linkedRecordId);
      const linkedPay = linkedRec && (linkedRec.payments || []).find(p => p.id === editEntry.linkedPaymentId);
      const fixedTarget = idx === 0 && linkedPay && linkedPay.paymentType === 'penalty' ? encodeURIComponent(JSON.stringify([linkedRec.id, linkedPay.penaltyKey || `${Number(linkedPay.installmentNum)}:0`])) : '';
      const selected = (fixedTarget ? [fixedTarget] : getEntryPenaltyTargets(r)).filter(v => penaltyOptions.some(o => o.value === v));
      r.dataset.penaltyTargets = JSON.stringify(selected);
      const preview = allocateEntryPenalties(selected, amt, penaltyOptions, previewReserved);
      html += `<div class="form-group"><span id="entryPenaltyLabel-${idx}">કોનો લોન દંડ ભરવાનો છે? (લાઇન ${idx + 1})</span>
                ${fixedTarget ? `<div class="entry-module-penalty-fixed-target">${esc((penaltyOptions.find(o => o.value === fixedTarget) || {}).label || 'પસંદ કરેલો દંડ')}</div>` : `<button type="button" id="entryPenaltyOpen-${idx}" class="btn btn-primary btn-sm entry-module-penalty-open" data-aym-click="07c80813" data-aym-args="${encodeURIComponent(JSON.stringify([idx]))}">દંડ પસંદ કરો · ${selected.length} હપ્તા</button>`}
                <div id="entryPenaltyInfo-${idx}" class="entry-module-penalty-info" aria-live="polite">${preview.allocations.length ? `<strong>${selected.length} હપ્તા પસંદ · કુલ જમા ₹${fmtAmt(preview.allocations.reduce((sum, a) => sum + a.amount, 0))}</strong><div>વિગત માટે "દંડ પસંદ કરો" ખોલો.</div>` : 'હપ્તા પસંદ કરો અને રકમની વહેંચણી જુઓ.'}${preview.remaining > 0 && selected.length ? `<div class="entry-module-penalty-overage">પસંદ કરેલા બાકી દંડથી ₹${fmtAmt(preview.remaining / 100)} વધુ છે.</div>` : ''}</div>
                <div class="entry-module-penalty-help">${penaltyOptions.length ? 'Categoryની રકમ પસંદ કરેલા દંડોમાં ક્રમ પ્રમાણે વહેંચાશે. દરેક ચુકવણીની અલગ એન્ટ્રી બનશે.' : 'પસંદ કરેલી તારીખે કોઈ હપ્તાનો દંડ બાકી નથી.'}</div></div>`;
      return;
    }
    delete r.dataset.penaltyTargets;
    if (givenModule) {
      hasModuleRow = true;
      if (aymIsLoanModule(givenModule)) {
        /* લોન વિભાગ: સ્લેબ ડ્રોપડાઉન — પસંદગી રો-એલિમેન્ટના dataset માં ટકે (પેનલ ફરી રેન્ડર થાય તોપણ) */
        let selIdx = r.dataset.loanPlanIdx !== undefined ? parseInt(r.dataset.loanPlanIdx, 10) : NaN;
        if (!(selIdx >= 0 && selIdx < LOAN_PLANS.length)) {
          let m2 = LOAN_PLANS.findIndex(pl => loanCents(pl.amount) === loanCents(amt));
          if (m2 < 0 && isEdit) {
            const exRec = moduleRecords.find(x => x.id === editEntry.linkedRecordId);
            if (exRec) m2 = LOAN_PLANS.findIndex(pl => Number(pl.installments) === Number(exRec.totalInstallments) && loanCents(pl.installmentAmount) === loanCents(exRec.installmentAmount));
          }
          selIdx = m2;
        }
        const planOpts = '<option value="">-- લોન સ્લેબ પસંદ કરો --</option>' + LOAN_PLANS.map((pl, pi) =>
          `<option value="${pi}" ${pi === selIdx ? 'selected' : ''}>₹${(Number(pl.amount) || 0).toLocaleString('en-IN')} · ${Number(pl.installments) || 0} હપ્તા × ₹${(Number(pl.installmentAmount) || 0).toLocaleString('en-IN')}${Number(pl.lastAmount) > 0 ? ' + છેલ્લો ₹' + Number(pl.lastAmount).toLocaleString('en-IN') : ''} · ફાઇલ ₹${(Number(pl.fileCharge) || 0).toLocaleString('en-IN')}</option>`).join('');
        const selPlan = selIdx >= 0 && LOAN_PLANS[selIdx] ? LOAN_PLANS[selIdx] : null;
        const planInfo = selPlan
          ? '✅ સ્લેબ પ્રમાણે: ' + esc(selPlan.installments + ' હપ્તા · માસિક ₹' + fmtAmt(selPlan.installmentAmount) + (selPlan.lastAmount ? ' · છેલ્લો ₹' + fmtAmt(selPlan.lastAmount) : '') + ' · ફાઇલ ચાર્જ ₹' + fmtAmt(selPlan.fileCharge)) + ' — સેવ કરતાં લોનનો હિસાબ રેકોર્ડ આપોઆપ બનશે'
          : (isEdit ? '⚠️ Edit mode — સ્લેબ બદલવો હોય તો પસંદ કરો, નહીં તો હાલની ગોઠવણ ટકશે' : '⚠️ લોન સ્લેબ પસંદ કરો — રકમ, હપ્તા અને વિગતો આપોઆપ ભરાશે');
        html += `<div class="entry-module-given-summary"><b class="entry-module-given-summary-title"><i class="fas fa-arrow-up"></i> New ${esc(givenModule.name)} — "${esc(catLabel)}"</b><span class="entry-module-given-summary-amount">₹${fmtAmt(amt)}</span><select class="loan-plan-select entry-module-loan-plan-select" data-row-idx="${idx}" data-aym-change="685aed26">${planOpts}</select><div class="entry-module-given-summary-note entry-module-given-summary-note--plan">${planInfo}</div></div>`;
      } else {
        html += `<div class="entry-module-given-summary"><b class="entry-module-given-summary-title"><i class="fas fa-arrow-up"></i> New ${esc(givenModule.name)} — "${esc(catLabel)}"</b><span class="entry-module-given-summary-amount">₹${fmtAmt(amt)}</span><div class="entry-module-given-summary-note">${isEdit ? '⚠️ Edit mode' : '✅ સેવ → record બનશે'}</div></div>`;
      }
    } else if (recoveryModule) {
      hasModuleRow = true;
      if (!partyId) {
        html += `<div class="entry-module-warning"><b>📥 ${esc(recoveryModule.name)}</b> — ⚠️ Party પસંદ કરો</div>`;
      } else {
        const activeRecs = moduleRecords.filter(r => r.moduleId === recoveryModule.id && r.partyId === partyId && getRecordTotalDue(r) > 0.005);
        if (!activeRecs.length) html += `<div class="entry-module-warning"><b>📥 ${esc(recoveryModule.name)}</b> — ⚠️ Active નથી</div>`;else if (activeRecs.length === 1) {
          const r0 = activeRecs[0],
            out = getRecordTotalDue(r0);
          const afterPay = Math.max(0, out - amt),
            willClose = afterPay <= 0.005;
          html += `<div class="entry-module-recovery-summary"><b class="entry-module-recovery-title">📥 ${esc(recoveryModule.name)}</b><span class="entry-module-recovery-amount">₹${fmtAmt(amt)}</span><div class="entry-module-recovery-details">બાકી: ₹${fmtAmt(out)} → <b class="entry-module-recovery-result--${willClose ? 'closed' : 'open'}">પછી: ₹${fmtAmt(afterPay)} ${willClose ? '✅' : ''}</b></div></div>`;
        } else html += `<div class="entry-module-recovery-summary"><b class="entry-module-recovery-title">📥 ${esc(recoveryModule.name)}</b><select class="module-select entry-module-recovery-select" data-row-idx="${idx}">${activeRecs.map(r0 => `<option value="${r0.id}">${fmtDate(r0.date)} · ₹${fmtAmt(r0.amount)} · બાકી ₹${fmtAmt(getRecordTotalDue(r0))}</option>`).join('')}</select></div>`;
      }
    }
  });
  if (hasModuleRow) {
    wrap.classList.remove('is-hidden');
    panel.innerHTML = html || '💡';
  } else {
    wrap.classList.add('is-hidden');
    panel.innerHTML = '';
  }
  renderEntryPenaltyPicker();
};
LedgerFeatures.accounts.canViewModuleRecord = function (r) {
  if (!currentSession || !r || aymIsVoidedLoanRecord(r)) return false;
  if (isAdmin()) return true;
  const m = getModule(r.moduleId);
  const dist = m && !m.isLoanModule && (m.distBehaviour === true || m.distBehaviour === 1 || m.distBehaviour === '1' || m.kind === 'distribution' || (!m.kind && /વિતરણ|વિતરન|distribut/i.test(String(m.name || ''))));
  if (!isParty() && !isViewer()) {
    try { if (window.aymCanViewAll && window.aymCanViewAll()) return true;
      if (dist && window.aymPerm && window.aymPerm('dist.view.all')) return true;
    } catch (_) {}
  }
  const pid = getCurrentPartyId();
  return !!pid && r.partyId === pid;
};
LedgerFeatures.accounts.renderCustomModuleTable = function () {
  if (!currentModuleId) return;
  const m = getModule(currentModuleId);
  if (!m) {
    switchView('home');
    return;
  }
  const titleEl = document.getElementById('customModuleTitle');
  if (titleEl) titleEl.textContent = m.name;
  const iconEl = document.getElementById('customModuleIcon');
  if (iconEl) iconEl.className = 'fas ' + (m.icon || 'fa-layer-group');
  const noteEl = document.getElementById('customModuleNote');
  if (noteEl) {
    const gCat = getCat(m.givenCatId),
      rCat = getCat(m.recoveryCatId);
    noteEl.innerHTML = `<i class="fas fa-info-circle custom-module-note__icon"></i> <b>Given:</b> ${esc(gCat ? gCat.name : '—')} · <b>Recovery:</b> ${esc(rCat ? rCat.name : '—')}`;
  }
  const sumEl = document.getElementById('customModuleSummaryLine');
  const tbody = document.getElementById('customModuleTableBody');
  if (!tbody) return;
  let list = moduleRecords.filter(r => r.moduleId === currentModuleId && !aymIsVoidedLoanRecord(r));
  list = list.filter(r => !isRecordComplete(r));
  list = list.filter(LedgerFeatures.accounts.canViewModuleRecord);
  if (sumEl) {
    const totalLoan = list.reduce((s, r) => s + getRecordTotalPayable(r), 0);
    const paid = list.reduce((s, r) => s + getRecordPaid(r), 0);
    const out = list.reduce((sum, r) => sum + getRecordOutstanding(r), 0);
    const penalty = list.reduce((s, r) => s + calcRecordPenalty(r).total, 0);
    sumEl.innerHTML = `<span class="summary-item exp">Total: ₹${fmtAmt(totalLoan)}</span><span class="loan-forms-summary-separator">/</span><span class="summary-item inc">Paid: ₹${fmtAmt(paid)}</span><span class="loan-forms-summary-separator">/</span><span class="summary-item total-net">Outstanding: ₹${fmtAmt(out)}</span>${penalty > 0 ? `<span class="loan-forms-summary-separator">/</span><span class="summary-item loan-summary-pending">⚠️ Penalty: ₹${fmtAmt(penalty)}</span>` : ''}`;
  }
  list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  if (!list.length) {
    tbody.innerHTML = '<tr class="no-data"><td colspan="7">✅ બધી લોન પૂર્ણ — કોઈ બાકી રેકોર્ડ નથી.' + (isAdmin() ? ' Click "Add" to create.' : '') + '</td></tr>';
    return;
  }
  tbody.innerHTML = list.map(r => {
    const p = getParty(r.partyId);
    const paid = getRecordPaid(r);
    const out = getRecordOutstanding(r);
    const closed = isRecordComplete(r);
    const pen = calcRecordPenalty(r);
    return `<tr class="party-group-row" data-aym-click="b3d58d65" data-aym-args="${encodeURIComponent(JSON.stringify([r.id]))}">
            <td><i class="fas fa-chevron-right party-chevron"></i><strong>${esc(p ? p.name : '—')}</strong></td>
            <td>${fmtDate(r.date)}</td>
            <td class="amount-expense">₹${fmtAmt(r.amount)}</td>
            <td class="amount-income">₹${fmtAmt(paid)}</td>
            <td class="module-record-outstanding ${closed ? 'module-record-outstanding--closed' : 'module-record-outstanding--due'}">₹${fmtAmt(out)}</td>
            <td class="module-record-penalty ${pen.total > 0 ? 'module-record-penalty--due' : 'module-record-penalty--clear'}">₹${fmtAmt(pen.total)}${pen.overdueCount > 0 ? `<br><span class="module-record-overdue-count">${pen.overdueCount} overdue</span>` : ''}</td>
            <td><span class="badge ${closed ?'badge-income' : 'badge-expense'}">${closed ? '✓ Closed' : 'Active'}</span></td>
        </tr>`;
  }).join('');
};
LedgerFeatures.accounts.openModuleRecordForm = function () {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  if (!currentModuleId) return showToast('⚠️ મોડ્યુલ મળ્યું નથી');
  openModuleForm(currentModuleId);
};
LedgerFeatures.accounts.openModuleForm = function (moduleId) {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const mid = moduleId || currentModuleId;
  if (!mid) return showToast('⚠️ મોડ્યુલ મળ્યું નથી');
  const m = getModule(mid);
  if (!m) return showToast('⚠️ મોડ્યુલ મળ્યું નથી');
  document.getElementById('moduleFormModuleId').value = mid;
  document.getElementById('moduleEditId').value = '';
  document.getElementById('moduleFormTitle').textContent = m.name + ' — New';
  document.getElementById('moduleDate').value = todayStr();
  document.getElementById('modulePartyInput').value = '';
  document.getElementById('moduleAmount').value = '';
  document.getElementById('moduleTotalInst').value = '0';
  document.getElementById('moduleInstAmount').value = '0';
  document.getElementById('moduleInstStart').value = '';
  document.getElementById('moduleInstEnd').value = '';
  document.getElementById('moduleLastAmount').value = '0';
  document.getElementById('modulePenalty').value = '20';
  document.getElementById('moduleRemarks').value = '';
  recalcModuleInstallment();
  updateModuleFormCatNote();
  document.getElementById('moduleFormModal').classList.remove('is-hidden');
  document.getElementById('modulePartyInput').focus();
};
LedgerFeatures.accounts.editModuleRecord = function (id) {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const r = moduleRecords.find(x => x.id === id);
  if (!r) return;
  if (aymIsVoidedLoanRecord(r)) return showToast('⚠️ આ લોન ઉપલબ્ધ નથી');
  const m = getModule(r.moduleId);
  if (!m) return;
  document.getElementById('moduleFormModuleId').value = r.moduleId;
  document.getElementById('moduleEditId').value = r.id;
  document.getElementById('moduleFormTitle').textContent = m.name + ' — Edit';
  document.getElementById('moduleDate').value = getRecordLoanDate(r);
  const p = getParty(r.partyId);
  document.getElementById('modulePartyInput').value = p ? p.name : '';
  document.getElementById('moduleAmount').value = r.amount;
  document.getElementById('moduleTotalInst').value = r.totalInstallments || 0;
  document.getElementById('moduleInstAmount').value = r.installmentAmount || 0;
  document.getElementById('moduleInstStart').value = r.instStartDate || r.date || '';
  document.getElementById('moduleInstEnd').value = r.instEndDate || '';
  document.getElementById('moduleLastAmount').value = r.lastInstallmentAmount || 0;
  document.getElementById('modulePenalty').value = loanPenaltyPct(r);
  document.getElementById('moduleRemarks').value = r.remarks || '';
  recalcModuleInstallment();
  updateModuleFormCatNote();
  document.getElementById('moduleFormModal').classList.remove('is-hidden');
};
LedgerFeatures.accounts.closeModuleForm = function () {
  document.getElementById('moduleFormModal').classList.add('is-hidden');
};
LedgerFeatures.accounts.updateModuleFormCatNote = function () {
  const el = document.getElementById('moduleFormCatNote');
  if (!el) return;
  const mid = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('moduleFormModuleId'))==null?void 0:_document$getElementB.value;})();
  const m = mid ? getModule(mid) : null;
  const c = m ? getCat(m.givenCatId) : null;
  el.innerHTML = `<i class="fas fa-info-circle module-form-category-note__icon"></i> Auto Expense entry → <b class="module-form-category-note__category--expense">"${esc(c ? c.name : 'Given')}"</b>`;
};
LedgerFeatures.accounts.saveModuleRecord = function () {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const moduleId = document.getElementById('moduleFormModuleId').value;
  const m = getModule(moduleId);
  if (!m) return showToast('⚠️ મોડ્યુલ મળ્યું નથી');
  if (aymIsLoanModule(m) && (!getCat(m.givenCatId) || getCat(m.givenCatId).type !== 'expense' || !getCat(m.recoveryCatId) || getCat(m.recoveryCatId).type !== 'income')) return showToast('⚠️ પહેલાં સેટિંગ → Ledger Accounts માં લોન વિભાગ બનાવો અથવા પસંદ કરો અને આપેલ/વસૂલાતની કેટેગરી જોડો.');
  const editId = document.getElementById('moduleEditId').value;
  if (editId && aymIsVoidedLoanRecord(moduleRecords.find(x => x.id === editId))) return showToast('⚠️ આ લોન ઉપલબ્ધ નથી');
  const date = document.getElementById('moduleDate').value;
  const partyVal = document.getElementById('modulePartyInput').value.trim();
  const amt = parseFloat(document.getElementById('moduleAmount').value);
  const totalInst = Number(document.getElementById('moduleTotalInst').value);
  const instAmt = parseFloat(document.getElementById('moduleInstAmount').value) || 0;
  const dates = getInstallmentDates(date, totalInst);
  const instStartDate = dates.first,
    instEndDate = dates.last;
  const lastAmount = totalInst > 0 ? (loanCents(amt) - (totalInst - 1) * loanCents(instAmt)) / 100 : 0;
  const _modPenEl = document.getElementById('modulePenalty');
  const _modPenVal = (_modPenEl && _modPenEl.value !== '') ? Number(_modPenEl.value) : NaN;
  const penPct = (Number.isFinite(_modPenVal) && _modPenVal >= 0) ? _modPenVal : loanPenaltyPct(editId ? moduleRecords.find(x => x.id === editId) : null);
  const remarks = document.getElementById('moduleRemarks').value.trim();
  if (!parseLoanDate(date)) return showToast('⚠️ તારીખ પસંદ કરો');
  if (!Number.isInteger(totalInst) || totalInst < 0 || totalInst > 0 && (!dates.first || instAmt <= 0 || lastAmount <= 0)) return showToast('⚠️ હપ્તાની સંખ્યા અને રકમ તપાસો');
  if (!partyVal) return showToast('⚠️ સભ્ય જરૂરી');
  if (!Number.isFinite(amt) || amt <= 0 || amt > 1000000000) return showToast('⚠️ માન્ય રકમ નાખો (₹1 થી ₹100 કરોડ)');
  let partyId = (findParty(partyVal) || {}).id;
  if (!partyId) {
    const np = {
      id: uid(),
      name: window.aymCapitalName(partyVal),
      mobile: ''
    };
    parties.push(np);
    partyId = np.id;
    persistAll();
    populatePartyList();
  }
  const catOut = getCat(m.givenCatId);
  const expRemarks = '🏦 ' + (catOut ? catOut.name : m.name) + (remarks ? ' — ' + remarks : '');
  const extraFields = {
    loanDate: date,
    fileCharge: 0,
    totalInstallments: totalInst,
    installmentAmount: instAmt,
    instStartDate,
    instEndDate,
    lastInstallmentAmount: lastAmount,
    penaltyPercent: penPct
  };
  if (editId) {
    const r = moduleRecords.find(x => x.id === editId);
    if (!r) return;
    const alreadyPaid = getRecordPrincipalPaid(r);
    if (amt < alreadyPaid) return showToast('⚠️ રકમ ચૂકવેલી રકમ કરતાં ઓછી છે');
    Object.assign(r, {
      date,
      partyId,
      amount: amt,
      remarks,
      ...extraFields
    });
    if (r.expenseEntryId) {
      const ee = entries.find(e => e.id === r.expenseEntryId);
      if (ee) {
        ee.date = date;
        ee.partyId = partyId;
        ee.amount = amt;
        ee.categoryId = m.givenCatId;
        ee.type = 'expense';
        ee.remarks = expRemarks;
      }
    }
    showToast('✅ અપડેટ થયું');
  } else {
    const recId = uid();
    const expEntryId = uid();
    entries.push({
      id: expEntryId,
      date,
      partyId,
      type: 'expense',
      categoryId: m.givenCatId,
      amount: amt,
      accountType: 'cash',
      paymentMode: 'Cash',
      voucherNo: '',
      remarks: expRemarks,
      linkedRecordId: recId,
      linkedType: 'module_given',
      linkedModuleId: moduleId
    });
    moduleRecords.push({
      id: recId,
      moduleId,
      partyId,
      date,
      amount: amt,
      remarks,
      payments: [],
      expenseEntryId: expEntryId,
      fileChargeEntryId: null,
      ...extraFields
    });
    showToast('✅ રેકોર્ડ ઉમેરાયો');
  }
  persistAll();
  closeModuleForm();
  if (currentModuleId === moduleId) renderCustomModuleTable();
  refreshEntryViews();
  if (isParty() || isViewer()) updatePartyDashboard();
  if (typeof updateUserBadge === 'function') updateUserBadge();
};
LedgerFeatures.accounts.openModulePaymentForm = function (recordId, installmentNum = null) {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const r = moduleRecords.find(x => x.id === recordId);
  if (!r) return;
  if (aymIsVoidedLoanRecord(r)) return showToast('⚠️ આ લોન ઉપલબ્ધ નથી');
  const out = getRecordTotalDue(r);
  if (out <= 0.005) return showToast('✅ પહેલેથી બંધ છે');
  document.getElementById('modulePayRecordId').value = recordId;
  document.getElementById('modulePayDate').value = todayStr();
  document.getElementById('modulePayAmount').value = '';
  document.getElementById('modulePayMode').value = 'Cash';
  document.getElementById('modulePayRemarks').value = '';
  const p = getParty(r.partyId);
  const _pen = calcRecordPenalty(r);
  document.getElementById('modulePayInfo').innerHTML = `<div class="module-pay-info__party">${esc(p ? p.name : '—')}</div><div class="module-pay-info__summary"><span>Total: ₹${fmtAmt(getRecordTotalPayable(r))}</span><span class="module-pay-info__paid">Paid: ₹${fmtAmt(getRecordPaid(r))}</span><span class="module-pay-info__due">Total Due: ₹${fmtAmt(out)}</span>${_pen.total > 0 ? `<span class="module-pay-info__penalty">Included Penalty: ₹${fmtAmt(_pen.total)}</span>` : ''}</div>`;
  const target = document.getElementById('modulePayTarget');
  target.innerHTML = '<option value="auto">સામાન્ય ચુકવણી — પહેલાં મૂળ રકમ, પછી દંડ</option>' + _pen.schedule.map(s => `<option value="${s.penaltyKey}">હપ્તો ${s.num} — ${fmtDate(s.dueStr)} — માત્ર દંડ</option>`).join('');
  target.value = installmentNum == null ? 'auto' : (()=>{var _pen$schedule$find;return (_pen$schedule$find=_pen.schedule.find(s=>s.num===installmentNum))==null?void 0:_pen$schedule$find.penaltyKey;})() || 'auto';
  refreshModulePaymentTarget();
  updateModulePayCatNote();
  document.getElementById('modulePayModal').classList.remove('is-hidden');
  setTimeout(() => document.getElementById('modulePayAmount').focus(), 80);
};
LedgerFeatures.accounts.refreshModulePaymentTarget = function () {
  const rec = moduleRecords.find(r => r.id === document.getElementById('modulePayRecordId').value);
  const target = document.getElementById('modulePayTarget').value;
  const date = document.getElementById('modulePayDate').value;
  const info = document.getElementById('modulePayTargetInfo');
  if (!rec || target === 'auto') {
    info.textContent = '';
    return;
  }
  const row = calcRecordPenalty(rec, date).schedule.find(s => s.penaltyKey === target);
  info.textContent = row ? `હપ્તો ${row.num}: પસંદ કરેલી તારીખે બાકી દંડ ₹${fmtAmt(row.penalty)}. આ ચુકવણી ફક્ત આ હપ્તાના દંડમાં જમા થશે.` : 'ચુકવણીની તારીખ અને હપ્તો પસંદ કરો.';
};
LedgerFeatures.accounts.openInstallmentPenaltyPayment = function (recordId, installmentNum) {
  closeModuleDetail();
  openModulePaymentForm(recordId, installmentNum);
};
LedgerFeatures.accounts.closeModulePaymentForm = function () {
  document.getElementById('modulePayModal').classList.add('is-hidden');
};
LedgerFeatures.accounts.updateModulePayCatNote = function () {
  const el = document.getElementById('modulePayCatNote');
  if (!el) return;
  const rId = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('modulePayRecordId'))==null?void 0:_document$getElementB.value;})();
  const r = moduleRecords.find(x => x.id === rId);
  const m = r ? getModule(r.moduleId) : null;
  const c = m ? getCat(m.recoveryCatId) : null;
  el.innerHTML = `<i class="fas fa-info-circle module-form-category-note__icon"></i> Auto Income entry → <b class="module-form-category-note__category--income">"${esc(c ? c.name : 'Recovery')}"</b>`;
};
LedgerFeatures.accounts.saveModulePayment = function () {
  if (!(isAdmin() || (window.aymPerm && aymPerm('loan.collect')))) return showToast('🔒 હપ્તો જમા કરવાની પરવાનગી નથી');
  const recordId = document.getElementById('modulePayRecordId').value;
  const r = moduleRecords.find(x => x.id === recordId);
  if (!r) return;
  if (aymIsVoidedLoanRecord(r)) return showToast('⚠️ આ લોન ઉપલબ્ધ નથી');
  const m = getModule(r.moduleId);
  if (!m) return;
  const date = document.getElementById('modulePayDate').value;
  const amt = parseFloat(document.getElementById('modulePayAmount').value);
  const mode = document.getElementById('modulePayMode').value;
  const remarks = document.getElementById('modulePayRemarks').value.trim();
  if (!parseLoanDate(date)) return showToast('⚠️ માન્ય ચુકવણી તારીખ પસંદ કરો');
  if (!Number.isFinite(amt) || amt <= 0 || amt > 1000000000) return showToast('⚠️ યોગ્ય રકમ નાખો');
  const target = document.getElementById('modulePayTarget').value;
  const paymentType = target === 'auto' ? 'auto' : 'penalty';
  const penaltyKey = paymentType === 'penalty' ? target : null;
  const row = penaltyKey ? calcRecordPenalty(r, date).schedule.find(s => s.penaltyKey === penaltyKey) : null;
  const installmentNum = row ? row.num : null;
  if (paymentType === 'penalty') {
    if (!row || amt > getInstallmentPenaltyAvailable(r, installmentNum, date, penaltyKey) + 0.005 || loanCents(amt) === 0) return showToast('⚠️ પસંદ કરેલા હપ્તાના બાકી દંડથી વધુ રકમ ભરી શકાતી નથી');
  }
  const out = getRecordTotalDue(r, date);
  const commitModulePayment = () => {
    const effCatId = (paymentType === 'penalty' && m.penaltyCatId) ? m.penaltyCatId : m.recoveryCatId;
    const catIn = getCat(effCatId);
    if (!catIn) return showToast('⚠️ જમા કેટેગરી મળી નથી');
    if (!r.payments) r.payments = [];
    const payId = uid();
    const incEntryId = uid();
    const incRemarks = '🏦 ' + catIn.name + (paymentType === 'penalty' ? ` — હપ્તો ${installmentNum} દંડ` : '') + (remarks ? ' — ' + remarks : '');
    entries.push({
      id: incEntryId,
      date,
      partyId: r.partyId,
      type: 'income',
      categoryId: effCatId,
      amount: amt,
      accountType: mode === 'Cash' ? 'cash' : 'bank',
      paymentMode: mode,
      voucherNo: '',
      remarks: incRemarks,
      linkedRecordId: r.id,
      linkedPaymentId: payId,
      linkedType: 'module_recovery',
      linkedModuleId: r.moduleId
    });
    const _payA = {
      id: payId,
      date,
      amount: amt,
      paymentMode: mode,
      remarks,
      paymentType,
      installmentNum,
      penaltyKey,
      incomeEntryId: incEntryId
    };
    r.payments.push(_payA);
    if (window.aymLoanStampPaymentBalance) window.aymLoanStampPaymentBalance(r, _payA);
    persistAll();
    autoSendEntrySMS(r.partyId, [{ categoryId: effCatId, amount: amt }], { date, voucherNo: '', paymentMode: mode, accountType: mode === 'Cash' ? 'cash' : 'bank', remarks }, 'new');
    closeModulePaymentForm();
    if (currentModuleId === r.moduleId) renderCustomModuleTable();
    refreshEntryViews();
    if (isParty() || isViewer()) updatePartyDashboard();
    if (typeof updateUserBadge === 'function') updateUserBadge();
    const newOut = getRecordTotalDue(r);
    showToast(newOut <= 0.005 ? '✅ Fully paid!' : '✅ Installment added');
  };
  if (amt > out + 0.005) {
    if (window.aymDialog && typeof window.aymDialog.confirm === 'function') {
      window.aymDialog.confirm(`⚠️ રકમ ₹${fmtAmt(amt)} બાકી ₹${fmtAmt(out)} થી વધારે છે.\nછતાં ચાલુ રાખવું?`, { title: 'વધારાની રકમની પુષ્ટિ' })
        .then(ok => { if (ok) commitModulePayment(); });
      return;
    }
    if (!confirm(`⚠️ રકમ ₹${fmtAmt(amt)} બાકી ₹${fmtAmt(out)} થી વધારે છે.\nછતાં ચાલુ રાખવું?`)) return;
  }
  commitModulePayment();
};
LedgerFeatures.accounts.deleteModulePayment = function (recordId, payId) {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const r = moduleRecords.find(x => x.id === recordId);
  if (!r || !r.payments) return;
  const pay0 = r.payments.find(p => p.id === payId);
  if (!pay0) return;
  if (pay0.voidedBy) return showToast('⚠️ આ ચૂકવણી પહેલેથી void છે');
  const applyVoid = (vReason3) => {
    if (vReason3 === null) return;
    if (!String(vReason3).trim()) return showToast('⚠️ Void માટે કારણ જરૂરી છે');
    const pay = pay0;
    const module = getModule(r.moduleId);
    if (pay && pay.incomeEntryId) {
      if (typeof loanTombstones !== 'undefined' && Array.isArray(loanTombstones)) {
        loanTombstones.push({ kind: 'entry', id: String(pay.incomeEntryId), deletedAt: new Date().toISOString() });
      }
      entries = entries.filter(e => e.id !== pay.incomeEntryId);
    }
    pay.voidedBy = (currentSession && currentSession.userId) || 'admin'; pay.voidedAt = new Date().toISOString(); pay.voidReason = String(vReason3).trim();
    persistAll();
    if (pay && module) autoSendEntrySMS(r.partyId, [{ categoryId: module.recoveryCatId, amount: pay.amount }], { date: pay.date, voucherNo: '', paymentMode: pay.paymentMode || 'Cash', remarks: pay.remarks || '' }, 'delete');
    const wasOpen = !document.getElementById('moduleDetailModal').classList.contains('is-hidden');
    if (currentModuleId === r.moduleId) renderCustomModuleTable();
    refreshEntryViews();
    if (wasOpen) openModuleDetail(recordId);
    if (isParty() || isViewer()) updatePartyDashboard();
    if (typeof updateUserBadge === 'function') updateUserBadge();
    showToast('🚫 ચૂકવણી void થઈ — ઈતિહાસમાં રહેશે');
  };
  if (window.aymDialog && typeof window.aymDialog.prompt === 'function') {
    window.aymDialog.prompt('ચૂકવણી ડિલીટ નહીં થાય — Void થશે અને ઈતિહાસમાં રહેશે.\nકારણ લખો (ફરજિયાત):', '', { title: 'ચૂકવણી Void કરો', multiline: true, okText: 'Void કરો' })
      .then(applyVoid);
    return;
  }
  applyVoid(prompt('ચૂકવણી ડિલીટ નહીં થાય — Void થશે અને ઈતિહાસમાં રહેશે.\nકારણ લખો (ફરજિયાત):'));
};
LedgerFeatures.accounts.renderInstallmentPenaltySchedule = function (rec, pen) {
  if (!pen.schedule.length) return '';
  const last = pen.schedule[pen.schedule.length - 1],
    extensions = pen.schedule.length - Number(rec.totalInstallments);
  const attemptsBySource = new Map();
  const totals = {
    amount: 0,
    paid: 0,
    missed: 0
  };
  for (const row of pen.schedule) {
    if (!attemptsBySource.has(row.sourceNum)) attemptsBySource.set(row.sourceNum, []);
    attemptsBySource.get(row.sourceNum).push(row);
    if (!row.isExtension) totals.amount += loanCents(row.amount);
    totals.paid += loanCents(row.paid);
    totals.missed += loanCents(row.missed);
  }
  const balanceNote = row => {
    if (!row.carriedAmount) return `₹${fmtAmt(row.missed)}`;
    const attempts = attemptsBySource.get(row.sourceNum);
    const settlements = attempts.filter(a => a.attempt > row.attempt && a.paid > 0);
    const remaining = attempts[attempts.length - 1].missed;
    return `<span>આગળ હપ્તા ${row.nextNum}માં ₹${fmtAmt(row.carriedAmount)}</span>
            ${settlements.map(a => `<br><small class="carried-payment-note">હપ્તા ${a.num} (${fmtDate(a.dueStr)})માં ચૂકવેલ ₹${fmtAmt(a.paid)}</small>`).join('')}
            <br><strong class="carried-balance-note">${remaining > 0 ? `હાલ બાકી ₹${fmtAmt(remaining)}` : 'ચૂકવાયેલ · બાકી ₹0.00'}</strong>`;
  };
  const penaltyNote = row => row.accrued > 0 ? `<span>ચૂકવાયેલ ₹${fmtAmt(row.penaltyPaid)}</span><br><strong>${row.penalty > 0 ? `બાકી ₹${fmtAmt(row.penalty)}` : 'પૂરો ચૂકવાયેલ'}</strong>` : 'દંડ નથી';
  return `<section class="module-installment-schedule-section"><h3 class="module-installment-schedule-title">Installment Schedule</h3>
    <p class="module-installment-schedule-note">મૂળ ${rec.totalInstallments} હપ્તા · વધારાના ${extensions} · કુલ ${pen.schedule.length} હપ્તા. 10મી પૂરી થયા પછી 11મીથી અધૂરો હપ્તો ડયુ અને મૂળ આખા હપ્તાના 20% દંડ. બાકી રકમ શેડ્યૂલના અંતે આગળના મહિનામાં જાય છે; ત્યાં પણ અધૂરી રહે તો ફરી 20% દંડ.</p>
    <p class="module-installment-schedule-note">મૂળ ડયુની "હપ્તો બાકી" કૉલમમાં આગળના હપ્તામાં થયેલી ચુકવણી અને હાલની બાકી રકમ દેખાય છે. ખસેડેલી રકમ અને ચુકવણીની નોંધ કુલમાં ફરી ગણાતી નથી. વધારાના હપ્તાના દંડનો આધાર મૂળ આખો હપ્તો છે.</p>
    <div class="module-last-installment-penalty-summary">છેલ્લો હપ્તો ${last.num} · ${fmtDate(last.dueStr)} · કુલ બાકી દંડ: ₹${fmtAmt(pen.total)}</div>
    <div class="module-installment-schedule-table-wrap"><table class="installment-penalty-table module-installment-schedule-penalty-table">
    <thead><tr><th scope="col">હપ્તો</th><th scope="col">તારીખ</th><th scope="col">રકમ</th><th scope="col">Paid on</th><th scope="col">હપ્તો ચૂકવેલ</th><th scope="col">હપ્તો બાકી</th><th scope="col">દંડ બાકી</th><th scope="col">દંડની નોંધ</th></tr></thead>
    <tbody>${pen.schedule.map(s => `<tr data-installment="${s.num}" data-penalty-key="${s.penaltyKey}" ${s.isExtension ? `data-extension="${s.sourceNum}"` : ''} class="${s.num === last.num ?'last-installment-row' : ''} ${s.wasMissed || s.penalty > 0 ? 'module-installment-penalty-row--attention' : ''}">
    <td data-label="હપ્તો">${s.num}${s.num === last.num ? ' (છેલ્લો)' : ''}${s.isExtension ? `<br><small>મૂળ હપ્તો ${s.sourceNum}માંથી</small>` : ''}</td><td data-label="તારીખ">${fmtDate(s.dueStr)}</td><td data-label="રકમ">₹${fmtAmt(s.amount)}</td><td data-label="Paid on">${s.paidOn.length ? s.paidOn.map(p => `${fmtDate(p.date)} · ₹${fmtAmt(p.amount)}`).join('<br>') : '—'}</td>
    <td data-label="હપ્તો ચૂકવેલ">${s.wasMissed ? `<strong class="module-installment-penalty-overdue">ડયુ</strong>${s.paid > 0 ? `<br><span>ચૂકવેલ ₹${fmtAmt(s.paid)}</span>` : ''}` : `₹${fmtAmt(s.paid)}`}</td>
    <td data-label="હપ્તો બાકી">${balanceNote(s)}</td>
    <td data-label="દંડ બાકી" class="module-installment-penalty-amount ${s.penalty > 0 ? 'module-installment-penalty-amount--due' : 'module-installment-penalty-amount--clear'}">₹${fmtAmt(s.penalty)}</td>
    <td data-label="દંડની નોંધ">${penaltyNote(s)}</td></tr>`).join('')}</tbody>
    <tfoot>
    <tr class="schedule-total"><td colspan="2">કુલ</td><td data-label="રકમ">₹${fmtAmt(totals.amount / 100)}<br><small>મૂળ રકમ</small></td><td data-label="Paid on">—</td><td data-label="હપ્તો ચૂકવેલ">₹${fmtAmt(totals.paid / 100)}</td><td data-label="હપ્તો બાકી">₹${fmtAmt(totals.missed / 100)}</td><td data-label="દંડ બાકી">₹${fmtAmt(pen.total)}</td><td data-label="દંડની નોંધ">ચૂકવાયેલ ₹${fmtAmt(pen.penaltyPaid)}</td></tr>
    <tr class="schedule-penalty-total"><td colspan="6">કુલ લાગેલો દંડ</td><td colspan="2">₹${fmtAmt(pen.accrued)}</td></tr>
    <tr class="schedule-paid-total"><td colspan="6">કુલ ચૂકવેલ (હપ્તા + દંડ)</td><td colspan="2">₹${fmtAmt((totals.paid + loanCents(pen.penaltyPaid)) / 100)}</td></tr>
    <tr class="schedule-due-total"><td colspan="6">કુલ બાકી (હપ્તા + દંડ)</td><td colspan="2">₹${fmtAmt((totals.missed + loanCents(pen.total)) / 100)}</td></tr>
    </tfoot></table></div></section>`;
};
LedgerFeatures.accounts.openModuleDetail = function (id) {
  const r = moduleRecords.find(x => x.id === id);
  if (!LedgerFeatures.accounts.canViewModuleRecord(r)) return;
  const m = getModule(r.moduleId);
  if (!m) return;
  const detailTitle = document.getElementById('moduleDetailTitle');
  if (detailTitle) detailTitle.textContent = m.name + ' Details';
  const p = getParty(r.partyId);
  const paid = getRecordPaid(r);
  const out = getRecordOutstanding(r);
  const voided = aymIsVoidedLoanRecord(r);
  const closed = !voided && isRecordComplete(r);
  const pen = calcRecordPenalty(r);
  const payments = (r.payments || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  let payHtml = '';
  if (payments.length) {
    payHtml = `<div class="module-detail-payment-list"><table class="module-detail-payment-table"><thead><tr><th scope="col">Date</th><th scope="col" class="module-detail-payment-amount">Amount</th><th scope="col">Mode</th><th scope="col">Remarks</th>${isAdmin() ? '<th scope="col"></th>' : ''}</tr></thead><tbody>${payments.map(pay => `<tr><td>${fmtDate(pay.date)}</td><td class="amount-income module-detail-payment-amount">₹${fmtAmt(pay.amount)}</td><td>${esc(pay.paymentMode || '—')}</td><td>${esc(paymentAllocationLabel(pay))}${pay.remarks ? ' · ' + esc(pay.remarks) : ''}</td>${isAdmin() ? `<td class="module-detail-payment-actions"><button class="btn btn-danger btn-xs" data-aym-click="f725c08c" data-aym-args="${encodeURIComponent(JSON.stringify([r.id, pay.id]))}"><i class="fas fa-times"></i></button></td>` : ''}</tr>`).join('')}</tbody></table></div>`;
  } else {
    payHtml = '<p class="no-data module-detail-no-payments">No installments paid yet.</p>';
  }
  const scheduleHtml = renderInstallmentPenaltySchedule(r, pen);
  const totalDue = out + pen.total;
  document.getElementById('moduleDetailContent').innerHTML = `
        <div class="view-entry-header-card">
            <span class="ve-type-badge ${closed ?'inc' : 'exp'}">${voided ? '' : (closed ? '✅ Closed' : '💰 Active')}</span>
            <div class="ve-amount ${closed ?'inc' : 'exp'}">₹ ${fmtAmt(r.amount)}</div>
            <div class="ve-cat">${esc(p ? p.name : '—')}${p && p.mobile ? ' · ' + esc(p.mobile) : ''}</div>
        </div>
        <div class="view-entry-rows">
            <div class="view-entry-row"><span class="vr-label"><i class="fas fa-calendar-alt"></i>Record Date</span><span class="vr-value mono">${fmtDate(r.date)}</span></div>
            <div class="view-entry-row"><span class="vr-label"><i class="fas fa-rupee-sign"></i>લોન રકમ</span><span class="vr-value mono">₹${fmtAmt(r.amount)}</span></div>
            ${r.totalInstallments ? `<div class="view-entry-row"><span class="vr-label"><i class="fas fa-list-ol"></i>Total Installments</span><span class="vr-value mono">${pen.schedule.length || r.totalInstallments} (મૂળ ${r.totalInstallments})</span></div>` : ''}
            ${r.installmentAmount ? `<div class="view-entry-row"><span class="vr-label"><i class="fas fa-coins"></i>Installment Amount</span><span class="vr-value mono">₹${fmtAmt(r.installmentAmount)}</span></div>` : ''}
            ${getRecordDates(r).first ? `<div class="view-entry-row"><span class="vr-label"><i class="fas fa-play-circle"></i>First Due Date</span><span class="vr-value mono">${fmtDate(getRecordDates(r).first)}</span></div>` : ''}
            ${getRecordDates(r).last ? `<div class="view-entry-row"><span class="vr-label"><i class="fas fa-flag-checkered"></i>Last Due Date</span><span class="vr-value mono">${fmtDate((()=>{var _pen$schedule$at;return (_pen$schedule$at=pen.schedule[pen.schedule.length - 1])==null?void 0:_pen$schedule$at.dueStr;})() || getRecordDates(r).last)}</span></div>` : ''}
            ${r.lastInstallmentAmount ? `<div class="view-entry-row"><span class="vr-label"><i class="fas fa-coins"></i>Original Last Installment Amt</span><span class="vr-value mono">₹${fmtAmt(r.lastInstallmentAmount)}</span></div>` : ''}
            ${r.totalInstallments ? `<div class="view-entry-row"><span class="vr-label"><i class="fas fa-gavel"></i>Penalty Rate</span><span class="vr-value mono">${loanPenaltyPct(r)}% / હપ્તો (ચૂકી ગયેલી દરેક તારીખે, ${(typeof LOAN_CFG !== 'undefined' ? (Number(LOAN_CFG.assessDay) || 11) : 11)}મીથી)</span></div>` : ''}
            <div class="view-entry-row"><span class="vr-label"><i class="fas fa-check-circle"></i>Total Paid</span><span class="vr-value mono module-detail-paid-amount">₹${fmtAmt(paid)}</span></div>
            <div class="view-entry-row"><span class="vr-label"><i class="fas fa-exclamation-circle"></i>Outstanding</span><span class="vr-value mono module-detail-outstanding-amount ${closed ? 'module-detail-outstanding-amount--settled' : 'module-detail-outstanding-amount--due'}">₹${fmtAmt(out)}</span></div>
            ${pen.total > 0 ? `<div class="view-entry-row"><span class="vr-label"><i class="fas fa-exclamation-triangle"></i>Penalty Due</span><span class="vr-value mono module-detail-penalty-amount">₹${fmtAmt(pen.total)}</span></div>` : ''}
            ${pen.total > 0 ? `<div class="view-entry-row"><span class="vr-label"><i class="fas fa-hand-holding-usd"></i>Total Due</span><span class="vr-value mono module-detail-total-due">₹${fmtAmt(totalDue)}</span></div>` : ''}
            ${r.remarks ? `<div class="view-entry-row"><span class="vr-label"><i class="fas fa-comment"></i>Remarks</span><span class="vr-value">${esc(r.remarks)}</span></div>` : ''}
        </div>
        <div class="module-detail-payment-allocation-note">સામાન્ય ચુકવણી પહેલાં મૂળ રકમમાં, પછી દંડમાં જમા થાય છે. "હપ્તાનો દંડ ભરો"થી કરેલી ચુકવણી માત્ર પસંદ કરેલા હપ્તાના દંડમાં જમા થાય છે.</div>
        ${scheduleHtml}
        <div class="module-detail-payment-section"><div class="module-detail-payment-heading"><i class="fas fa-list"></i> Installments Paid (${payments.length})</div>${payHtml}</div>
        <div class="view-entry-actions">
            
            ${isAdmin() && !closed && !voided ? `<button class="btn btn-success btn-sm" data-aym-click="9a40b4cb" data-aym-args="${encodeURIComponent(JSON.stringify([r.id]))}"><i class="fas fa-plus"></i> Add Installment</button>` : ''}
            ${isAdmin() && !voided ? `<button class="btn btn-edit btn-sm" data-aym-click="e200991e" data-aym-args="${encodeURIComponent(JSON.stringify([r.id]))}"><i class="fas fa-pen"></i> Edit</button><button class="btn btn-danger btn-sm" data-aym-click="37d7cfd2" data-aym-args="${encodeURIComponent(JSON.stringify([r.id]))}"><i class="fas fa-trash"></i> Delete</button>` : ''}
            <button class="btn btn-ghost btn-sm module-detail-close-button" data-aym-click="8d24acb9"><i class="fas fa-times"></i> Close</button>
        </div>`;
  document.getElementById('moduleDetailModal').dataset.recordId = id;
  document.getElementById('moduleDetailModal').classList.remove('is-hidden');
};
LedgerFeatures.accounts.closeModuleDetail = function () {
  const modal = document.getElementById('moduleDetailModal');
  modal.classList.add('is-hidden');
  delete modal.dataset.recordId;
};
LedgerFeatures.accounts.deleteModuleRecord = function (id) {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const r = moduleRecords.find(x => x.id === id);
  if (!r) return;
  const p = getParty(r.partyId);
  const payCount = (r.payments || []).length;
  const _isLoanRec = !!r.loanFormId || loanForms.some(f => f.moduleRecordId === r.id) || (typeof aymIsLoanModule === 'function' && typeof getModule === 'function' && aymIsLoanModule(getModule(r.moduleId)));
  if (_isLoanRec && aymIsVoidedLoanRecord(r)) {
    if (window.aymLoanVoidRecord) window.aymLoanVoidRecord(r);
    persistAll(); if (typeof closeModuleDetail === 'function') closeModuleDetail(); refreshEntryViews();
    return showToast('🗑️ લોન અને જોડાયેલી માહિતી ડિલીટ થઈ');
  }
  if (_isLoanRec) {
    const vReason2 = prompt('લોન રેકોર્ડ અને બધી જોડાયેલી માહિતી કાયમ માટે ડિલીટ થશે.\nકારણ લખો (ફરજિયાત):');
    if (vReason2 === null) return;
    if (!String(vReason2).trim()) return showToast('⚠️ ડિલીટ માટે કારણ જરૂરી છે');
    if (window.aymLoanVoidRecord) window.aymLoanVoidRecord(r, String(vReason2).trim());
    persistAll();
    if (typeof closeModuleDetail === 'function') closeModuleDetail();
    if (currentModuleId === r.moduleId) renderCustomModuleTable();
    refreshEntryViews();
    if (typeof renderLoanFormsList === 'function') renderLoanFormsList();
    if (typeof renderGcFormList === 'function') renderGcFormList();
    showToast('🗑️ લોન અને જોડાયેલી માહિતી ડિલીટ થઈ');
    return;
  }
  if (!confirm((p ? p.name : '—') + ' નો રેકોર્ડ (₹' + fmtAmt(r.amount) + ') ડિલીટ કરવો?\n\nસાથે 1 જાવક એન્ટ્રી + ' + payCount + ' આવક એન્ટ્રી જશે.')) return;
  const linkedIds = new Set();
  const relatedLoanForms = loanForms.filter(f => f.moduleRecordId === id || r.loanFormId && f.id === r.loanFormId);
  const relatedLoanFormIds = new Set(relatedLoanForms.map(f => f.id));
  if (r.expenseEntryId) linkedIds.add(r.expenseEntryId);
  (r.payments || []).forEach(pay => {
    if (pay.incomeEntryId) linkedIds.add(pay.incomeEntryId);
  });
  entries = entries.filter(e => !linkedIds.has(e.id) && e.linkedRecordId !== id && !relatedLoanFormIds.has(e.loanFormId));
  if (window.aymLoanTombstone) {
    window.aymLoanTombstone('record', id);
    relatedLoanFormIds.forEach(function (fid) { window.aymLoanTombstone('form', fid); });
    guarantorChangeForms.filter(function (g) { return g.loanRecordId === id; }).forEach(function (g) { window.aymLoanTombstone('gc', g.id); });
  }
  moduleRecords = moduleRecords.filter(x => x.id !== id);
  loanForms = loanForms.filter(f => !relatedLoanFormIds.has(f.id));
  guarantorChangeForms = guarantorChangeForms.filter(f => f.loanRecordId !== id);
  persistAll();
  closeModuleDetail();
  if (currentModuleId === r.moduleId) renderCustomModuleTable();
  refreshEntryViews();
  if (typeof renderLoanFormsList === 'function') renderLoanFormsList();
  if (typeof renderGcFormList === 'function') renderGcFormList();
  if (isParty() || isViewer()) updatePartyDashboard();
  if (typeof updateUserBadge === 'function') updateUserBadge();
  showToast('🗑️ ડિલીટ થયું');
};

// SOURCE: src/features/loanEngine.js
/** loanEngine feature. State is supplied by the shared runtime; no startup side effects here. */
LedgerFeatures.loanEngine = Object.create(null);
LedgerFeatures.loanEngine.parseLoanDate = function (value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return dateKey(date) === value ? date : null;
};
LedgerFeatures.loanEngine.getInstallmentDates = function (loanDate, count) {
  const date = parseLoanDate(loanDate);
  if (!date || !Number.isInteger(count) || count < 1) return { first: '', last: '' };
  var c = (typeof LOAN_CFG !== 'undefined') ? LOAN_CFG : {};
  var cutoff = Math.min(28, Math.max(1, Number(c.cutoffDay) || 15));
  var dueDay = Math.min(28, Math.max(1, Number(c.dueDay) || 10));
  const shift = date.getDate() <= cutoff ? 1 : 2;
  return {
    first: dateKey(new Date(date.getFullYear(), date.getMonth() + shift, dueDay)),
    last: dateKey(new Date(date.getFullYear(), date.getMonth() + shift + count - 1, dueDay))
  };
};
LedgerFeatures.loanEngine.getRecordLoanDate = function (rec) {
  return rec.loanDate || rec.instStartDate || rec.date || '';
};
LedgerFeatures.loanEngine.getRecordDates = function (rec) {
  return getInstallmentDates(getRecordLoanDate(rec), Number(rec.totalInstallments));
};
LedgerFeatures.loanEngine.loanCents = function (value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0;
};
LedgerFeatures.loanEngine.isLegacyLoanPenaltyPayment = function (pay) {
  return (!pay.paymentType || pay.paymentType === 'auto') && String(pay.remarks || '').trim().replace(/\s+/g, ' ') === 'લોન દંડ';
};
LedgerFeatures.loanEngine.getLoanPayments = function (rec, asOf = todayStr()) {
  return (rec.payments || []).filter(p => !p.voidedBy).map(p => ({
    date: p.date || getRecordLoanDate(rec),
    cents: loanCents(p.amount),
    paymentType: p.paymentType === 'penalty' || isLegacyLoanPenaltyPayment(p) ? 'penalty' : 'auto',
    installmentNum: isLegacyLoanPenaltyPayment(p) ? 0 : Number(p.installmentNum),
    penaltyKey: isLegacyLoanPenaltyPayment(p) ? null : p.penaltyKey || null
  })).filter(p => parseLoanDate(p.date) && p.date <= asOf && p.cents > 0).sort((a, b) => a.date.localeCompare(b.date));
};
LedgerFeatures.loanEngine.getRecordPaid = function (rec, asOf = todayStr()) {
  return getLoanPayments(rec, asOf).reduce((sum, p) => sum + p.cents, 0) / 100;
};
LedgerFeatures.loanEngine.getRecordPrincipalPaid = function (rec, asOf = todayStr()) {
  return Math.min(loanCents(rec.amount), getLoanPayments(rec, asOf).filter(p => p.paymentType !== 'penalty').reduce((sum, p) => sum + p.cents, 0)) / 100;
};
LedgerFeatures.loanEngine.getRecordTotalPayable = function (rec) {
  return loanCents(rec.amount) / 100;
};
LedgerFeatures.loanEngine.getRecordOutstanding = function (rec, asOf = todayStr()) {
  if (rec && (rec.voided === true || rec.voided === 'true' || String(rec.status || '').toLowerCase() === 'void' || (typeof aymIsVoidedLoanRecord === 'function' && aymIsVoidedLoanRecord(rec)))) return 0;
  return Math.max(0, loanCents(getRecordTotalPayable(rec)) - loanCents(getRecordPrincipalPaid(rec, asOf))) / 100;
};
LedgerFeatures.loanEngine.getRecordTotalDue = function (rec, asOf = todayStr()) {
  return (loanCents(getRecordOutstanding(rec, asOf)) + loanCents(calcRecordPenalty(rec, asOf).total)) / 100;
};
LedgerFeatures.loanEngine.calcRecordPenalty = function (rec, asOf = todayStr()) {
  /* Phase A (LOAN-STRUCTURE-DESIGN-GU.md): one engine. The pre-v2 calculation
     now lives inside AYMLoanEngineV2 as allocation:'legacy' so existing loans
     keep bit-identical amounts; this adapter only translates shapes (rupees
     <-> paise, legacy waiver scalar -> waivers list, classified payments).
     Current-cfg due/assess/grace/cap are passed through because the legacy
     calculation always read them live; penalty % stays per-record. The
     preserved legacy body was retired in Phase D after the 17-scenario
     golden matrix proved bit-identical output; an engine refusal now
     returns the zero shape instead of a second calculation. */
  var _zero = { total: 0, accrued: 0, penaltyPaid: 0, schedule: [], overdueCount: 0, overdueAmount: 0, paidAmount: 0 };
  if (rec && (rec.voided === true || rec.voided === 'true' || String(rec.status || '').toLowerCase() === 'void' || (typeof aymIsVoidedLoanRecord === 'function' && aymIsVoidedLoanRecord(rec)))) return _zero;
  try {
    var _dates = getRecordDates(rec);
    if (!parseLoanDate(_dates.first) || !parseLoanDate(asOf) || !loanCents(rec.installmentAmount) || !loanCents(rec.amount)) return _zero;
    var _E = (typeof window !== 'undefined' && window.AYMLoanEngineV2) || (typeof globalThis !== 'undefined' ? globalThis.AYMLoanEngineV2 : null);
    if (!_E || typeof _E.calcLoan !== 'function') throw new Error('engine unavailable');
    var _pays = getLoanPayments(rec, asOf).map(function (pp) {
      return pp.paymentType === 'penalty'
        ? { dateKey: pp.date, amountPaise: pp.cents, kind: 'penalty', installmentNum: pp.installmentNum, penaltyKey: pp.penaltyKey }
        : { dateKey: pp.date, amountPaise: pp.cents, kind: 'principal' };
    });
    var _waivers = (Array.isArray(rec.waivers) && rec.waivers.length)
      ? rec.waivers.map(function (w) { return { amountPaise: w.amountPaise != null ? Math.round(Number(w.amountPaise) || 0) : loanCents(w.amount) }; })
      : (Number(rec.penaltyWaived) > 0 ? [{ amountPaise: loanCents(rec.penaltyWaived) }] : []);
    var _cap = (typeof LOAN_CFG !== 'undefined' ? Number(LOAN_CFG.penaltyCapMonths) : 0) || 0;
    var _v = _E.calcLoan({
      principalPaise: loanCents(rec.amount), installmentAmountPaise: loanCents(rec.installmentAmount),
      installments: Number(rec.totalInstallments), firstDueKey: _dates.first, payments: _pays, waivers: _waivers
    }, {
      penaltyPercent: loanPenaltyPct(rec),
      dueDay: (typeof LOAN_CFG !== 'undefined' ? Number(LOAN_CFG.dueDay) || 10 : 10),
      cutoffDay: (typeof LOAN_CFG !== 'undefined' ? Number(LOAN_CFG.cutoffDay) || 15 : 15),
      assessDay: (typeof LOAN_CFG !== 'undefined' ? Number(LOAN_CFG.assessDay) || 11 : 11),
      graceDays: (typeof LOAN_CFG !== 'undefined' ? Number(LOAN_CFG.graceDays) || 0 : 0),
      penaltyBase: 'full', penaltyCapAttempts: _cap > 0 ? _cap : null, allocation: 'legacy'
    }, asOf);
    if (!_v || !_v.ok) throw new Error('engine refused');
    return {
      total: _v.penaltyDuePaise / 100,
      accrued: _v.accruedPaise / 100,
      penaltyPaid: _v.penaltyPaidPaise / 100,
      overdueCount: _v.overdueCount,
      overdueAmount: _v.overdueAmountPaise / 100,
      paidAmount: _v.paidAmountPaise / 100,
      schedule: _v.schedule.map(function (r) {
        return {
          num: r.seq, sourceNum: r.sourceNum, attempt: r.attempt, penaltyKey: r.penaltyKey,
          isExtension: r.isExtension, parentNum: r.parentNum, nextNum: r.nextNum,
          dueStr: r.dueKey, amount: r.amountPaise / 100, baseAmount: r.originalAmountPaise / 100,
          paid: r.allocatedPaise / 100,
          paidOn: (r.paidOn || []).map(function (x) { return { date: x.dateKey, amount: x.amountPaise / 100 }; }),
          missed: r.missedPaise / 100, carriedAmount: r.carriedPaise / 100,
          wasMissed: r.wasMissed, assessmentDate: r.wasMissed ? r.assessKey : '',
          installmentPenalty: r.installmentPenaltyPaise / 100, accrued: r.accruedPaise / 100,
          penaltyPaid: r.penaltyPaidPaise / 100, penalty: r.penaltyDuePaise / 100,
          isOverdue: r.isOverdue, isFuture: r.isFuture
        };
      })
    };
  } catch (e) {
    try {
      window.__aymLastLoanEngineError = String((e && e.message) || e || 'unknown');
      if (typeof console !== 'undefined' && console.error) console.error('[AYMLoanEngine]', window.__aymLastLoanEngineError, rec && rec.id);
    } catch (_) {}
    return _zero;
  }
};
LedgerFeatures.loanEngine.findInstallmentPenaltyRow = function (pen, payment) {
  const key = payment.penaltyKey || `${Number(payment.installmentNum)}:0`;
  return pen.schedule.find(s => s.penaltyKey === key);
};
LedgerFeatures.loanEngine.getAvailablePenaltyRows = function (rec, date) {
  const throughDate = (rec.payments || []).reduce((last, p) => parseLoanDate(p.date) && p.date > last ? p.date : last, date);
  const atDate = calcRecordPenalty(rec, date).schedule;
  const reserved = throughDate === date ? atDate : calcRecordPenalty(rec, throughDate).schedule;
  const amounts = new Map(reserved.map(s => [s.penaltyKey, s.penalty]));
  return atDate.map(s => ({
    ...s,
    penalty: Math.min(s.penalty, amounts.get(s.penaltyKey) || 0)
  }));
};
LedgerFeatures.loanEngine.getInstallmentPenaltyAvailable = function (rec, installmentNum, date, penaltyKey = null) {
  const row = getAvailablePenaltyRows(rec, date).find(s => penaltyKey ? s.penaltyKey === penaltyKey : s.num === installmentNum);
  return row ? row.penalty : 0;
};
LedgerFeatures.loanEngine.isRecordComplete = function (rec) {
  if (aymIsVoidedLoanRecord(rec)) return false;
  return getRecordTotalDue(rec) <= 0.005;
};

// SOURCE: src/features/entries.js
/** entries feature. State is supplied by the shared runtime; no startup side effects here. */
LedgerFeatures.entries = Object.create(null);
LedgerFeatures.entries.allocateEntryPenalties = function (values, amount, options, reserved) {
  let remaining = loanCents(amount);
  const allocations = [];
  for (const target of options.filter(o => values.includes(o.value))) {
    const available = Math.max(0, loanCents(target.due) - (reserved.get(target.value) || 0));
    const cents = Math.min(remaining, available);
    if (cents > 0) {
      allocations.push({
        target,
        amount: cents / 100
      });
      reserved.set(target.value, (reserved.get(target.value) || 0) + cents);
      remaining -= cents;
    }
  }
  return {
    allocations,
    remaining
  };
};
LedgerFeatures.entries.sortEntries = function (arr, key, dir) {
  const mult = dir === 'asc' ? 1 : -1;
  return arr.slice().sort((a, b) => {
    let va, vb;
    switch (key) {
      case 'date':
        va = a.date || '';
        vb = b.date || '';
        break;
      case 'party':
        va = (getParty(a.partyId) || {}).name || '';
        vb = (getParty(b.partyId) || {}).name || '';
        break;
      case 'category':
        va = (getCat(a.categoryId) || {}).name || '';
        vb = (getCat(b.categoryId) || {}).name || '';
        break;
      case 'type':
        va = a.type || '';
        vb = b.type || '';
        break;
      case 'amount':
        va = parseFloat(a.amount) || 0;
        vb = parseFloat(b.amount) || 0;
        break;
      case 'paymentMode':
        va = a.paymentMode || '';
        vb = b.paymentMode || '';
        break;
      case 'voucherNo':
        va = a.voucherNo || '';
        vb = b.voucherNo || '';
        break;
      case 'remarks':
        va = a.remarks || '';
        vb = b.remarks || '';
        break;
      default:
        va = a.date || '';
        vb = b.date || '';
    }
    if (typeof va === 'string') {
      va = va.toLowerCase();
      vb = vb.toLowerCase();
      if (va === vb) return 0;
      return mult * va.localeCompare(vb);
    } else {
      if (va === vb) return 0;
      return mult * (va - vb);
    }
  });
};
LedgerFeatures.entries.getFiltered = function (f) {
  const ff = f || activeFilters;
  let arr = [...entries].filter(e => e && !aymIsVoidedLoanEntry(e));
  if (!isAdmin() && (isParty() || !(window.aymCanViewAll && window.aymCanViewAll()))) {
    // Enforce every restricted role's scope even before permission hooks install.
    const pid = getCurrentPartyId();
    arr = pid ? arr.filter(e => e.partyId === pid) : [];
  }
  if (ff.categories.size > 0) arr = arr.filter(e => ff.categories.has(e.categoryId));
  if (ff.startDate) arr = arr.filter(e => e.date >= ff.startDate);
  if (ff.endDate) arr = arr.filter(e => e.date <= ff.endDate);
  if (ff.partyName && !isParty()) {
    const pn = ff.partyName.toLowerCase();
    arr = arr.filter(e => {
      const p = getParty(e.partyId);
      return p && p.name.toLowerCase().includes(pn);
    });
  }
  if (ff.accountType && ff.accountType !== 'all') arr = arr.filter(e => (e.accountType || 'cash') === ff.accountType);
  arr = sortEntries(arr, sortState.key, sortState.direction);
  return arr;
};
LedgerFeatures.entries.renderAdminTableHead = function () {
  $('#mainTableHead').innerHTML = `<tr><th scope="col" tabindex="0" data-aym-click="5b7e9653"><i class="fas fa-user"></i> Party <span class="sort-indicator" id="pgs-party">▽</span></th><th scope="col" tabindex="0" class="party-group-count-heading" data-aym-click="e5e29ba8"><i class="fas fa-list-ol"></i> Entries <span class="sort-indicator" id="pgs-count">▽</span></th><th scope="col" tabindex="0" data-aym-click="b89d92ee"><i class="fas fa-arrow-trend-up"></i> Income <span class="sort-indicator" id="pgs-income">▽</span></th><th scope="col" tabindex="0" data-aym-click="c86064d3"><i class="fas fa-arrow-trend-down"></i> Expense <span class="sort-indicator" id="pgs-expense">▽</span></th><th scope="col" tabindex="0" data-aym-click="a1b99924"><i class="fas fa-scale-balanced"></i> Net <span class="sort-indicator" id="pgs-net">▽</span></th></tr>`;
  updatePartyGroupSortIndicators();
};
LedgerFeatures.entries.renderTable = function () {
  if (isAdmin() || isViewer()) renderPartyGroupsTable();else renderPartyCategoryReport();
};
LedgerFeatures.entries.refreshEntryViews = function () {
  renderCategoryMultiDropdown();
  if (isAdmin() || isViewer()) renderTable();else renderPartyCategoryReport();
  updateTotalEntriesCount();
  if (isParty() || isViewer()) updatePartyDashboard();
  if (currentModuleId) {
    try {
      renderCustomModuleTable();
    } catch (_) {}
  }
  try {
    renderLoanFormsList();
  } catch (_) {}
  try {
    updateLoanFormBadge();
  } catch (_) {}
  try {
    renderSidebarModules();
  } catch (_) {}
  try {
    renderGcFormList();
  } catch (_) {}
  try {
    updateGcAvailablePartyDatalist();
  } catch (_) {}
  refreshOpenLoanDetail();
};
LedgerFeatures.entries.setAccountFilter = function (acc, btn) {
  activeFilters.accountType = acc;
  document.querySelectorAll('.account-tab').forEach(b => {
    const on = b.dataset.acc === acc;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  if (isParty() || isViewer()) updatePartyDashboard();else updateDashboard();
  try { if (window.ledgerWorkspace && typeof window.ledgerWorkspace.refreshActivity === 'function') window.ledgerWorkspace.refreshActivity(); } catch (_) {}
  if (currentView === 'entries') applyFilters();
};
LedgerFeatures.entries.updateRowBadge = function (sel) {
  const row = sel.closest('.category-amount-row');
  if (!row) return;
  let badge = row.querySelector('.cat-amt-row-badge');
  const cid = sel.value;
  if (cid) {
    const cat = getCat(cid);
    if (cat) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'cat-amt-row-badge';
        sel.parentNode.insertBefore(badge, sel.nextSibling);
      }
      badge.className = 'cat-amt-row-badge ' + (cat.type === 'income' ? 'inc' : 'exp');
      badge.textContent = cat.type === 'income' ? 'Inc' : 'Exp';
    } else if (badge) badge.remove();
  } else if (badge) badge.remove();
  if (typeof refreshEntryModulePanel === 'function') refreshEntryModulePanel();
};
LedgerFeatures.entries.createRow = function (catId, amt) {
  const row = document.createElement('div');
  row.className = 'category-amount-row';
  row.appendChild(createCatSelect(catId));
  const ai = createAmtInput(amt);
  row.appendChild(ai);
  row.appendChild(createRemoveBtn());
  if (catId) {
    const cat = getCat(catId);
    if (cat) {
      const badge = document.createElement('span');
      badge.className = 'cat-amt-row-badge ' + (cat.type === 'income' ? 'inc' : 'exp');
      badge.textContent = cat.type === 'income' ? 'Inc' : 'Exp';
      row.insertBefore(badge, ai);
    }
  }
  return row;
};
LedgerFeatures.entries.applyPartyDefaultCategory = function () {
  const party = findParty((()=>{var _$;return (_$=$('#entryPartyInput'))==null?void 0:_$.value;})() || '');
  const category = party && getCat(party.defaultCategoryId);
  const container = $('#categoryAmountRows');
  if (!container || !party || !category || category.hidden || category.type !== party.defaultType) return false;
  const rows = Array.from(container.querySelectorAll('.category-amount-row'));
  if (rows.some(row => (()=>{var _row$querySelector;return (_row$querySelector=row.querySelector('.cat-select'))==null?void 0:_row$querySelector.value;})() || (()=>{var _row$querySelector;return (_row$querySelector=row.querySelector('.amt-input'))==null?void 0:_row$querySelector.value;})())) return false;
  if (!rows.length) container.appendChild(createRow(category.id, ''));
  else {
    const select = rows[0].querySelector('.cat-select');
    if (!select) return false;
    select.value = category.id;
    updateRowBadge(select);
  }
  updateRemoveBtns();
  updateCatTotal();
  return true;
};
LedgerFeatures.entries.removeRow = function (row) {
  const container = $('#categoryAmountRows'),
    rows = container.querySelectorAll('.category-amount-row');
  if (rows.length <= 1) {
    const s = row.querySelector('.cat-select');
    if (s) s.value = '';
    const a = row.querySelector('.amt-input');
    if (a) a.value = '';
    const b = row.querySelector('.cat-amt-row-badge');
    if (b) b.remove();
    updateRemoveBtns();
    updateCatTotal();
    showToast('⚠️ ઓછામાં ઓછી 1 લાઇન જરૂરી');
    return;
  }
  row.classList.add('is-removing');
  setTimeout(() => {
    row.remove();
    updateRemoveBtns();
    updateCatTotal();
  }, 150);
};
LedgerFeatures.entries.getRowsData = function () {
  const data = [];
  $('#categoryAmountRows').querySelectorAll('.category-amount-row').forEach((r, rowIndex) => {
    const s = r.querySelector('.cat-select'),
      a = r.querySelector('.amt-input');
    if (s && a && s.value && a.value) {
      const amt = parseFloat(a.value);
      if (!isNaN(amt) && amt > 0) data.push({
        categoryId: s.value,
        amount: amt,
        rowIndex,
        penaltyTargets: getEntryPenaltyTargets(r)
      });
    }
  });
  return data;
};
LedgerFeatures.entries.resetRows = function (catId, amt) {
  $('#categoryAmountRows').innerHTML = '';
  $('#categoryAmountRows').appendChild(createRow(catId || '', amt || ''));
  updateRemoveBtns();
  updateCatTotal();
};
LedgerFeatures.entries.openEntryForm = function () {
  if (!isAdmin() && !(window.aymPerm && aymPerm('entry.add'))) { showToast('🔒 એન્ટ્રી ઉમેરવાનો અધિકાર નથી'); return; }
  const modal = $('#entryFormModal');
  if (!modal.classList.contains('is-hidden')) return;
  if (!$('#settingsModal').classList.contains('is-hidden')) closeSettings();
  modal.classList.remove('is-hidden');
  document.body.classList.add('aym-scroll-locked');
  if (!$('#editId').value) $('#entryVoucherNo').focus();
  startLiveClock();
  scheduleMidnightDateUpdate();
  if (typeof refreshEntryModulePanel === 'function') setTimeout(refreshEntryModulePanel, 100);
};
LedgerFeatures.entries.closeEntryForm = function () {
  closeEntryPenaltyPicker();
  const modal = $('#entryFormModal');
  if (modal.classList.contains('is-hidden')) return;
  if ($('#editId').value) cancelEdit();
  stopLiveClock();
  if (midnightTimeoutId) {
    clearTimeout(midnightTimeoutId);
    midnightTimeoutId = null;
  }
  modal.classList.add('is-hidden');
  document.body.classList.remove('aym-scroll-locked');
};
LedgerFeatures.entries.applyFilters = function () {
  if (isAdmin() || isViewer()) renderTable();else renderPartyCategoryReport();
  if (isParty() || isViewer()) updatePartyDashboard();
};
LedgerFeatures.entries.clearFilters = function (silent) {
  activeFilters.categories.clear();
  activeFilters.partyName = '';
  activeFilters.accountType = 'all';
  $('#partySearchInput').value = '';
  updatePartyFilterInfo();
  document.querySelectorAll('.account-tab').forEach(b => b.classList.toggle('active', b.dataset.acc === 'all'));
  setDatePreset('all');
  $('#customDateInputs').classList.add('is-hidden');
  renderCategoryMultiDropdown();
  updateCatSelectedText();
  applyFilters();
  if (!silent) showToast('ફિલ્ટર ખાલી કર્યું');
};
LedgerFeatures.entries.clearDateFilter = function () {
  setDatePreset('all');
  $('#customDateInputs').classList.add('is-hidden');
};
LedgerFeatures.entries.viewEntryDetail = function (id) {
  const e = entries.find(x => x.id === id);
  if ((isParty() || (isViewer() && window.aymCanViewAll && !window.aymCanViewAll())) && (!getCurrentPartyId() || !e || e.partyId !== getCurrentPartyId())) { showToast('🔒 અધિકાર નથી'); return; }
  if (!e || aymIsVoidedLoanEntry(e)) {
    if (typeof closeViewEntry === 'function') closeViewEntry();
    window.__aymCurrentEntryForPrint = null;
    showToast('⚠️ એન્ટ્રી મળી નથી');
    return;
  }
  window.__aymCurrentEntryForPrint = e;
  const p = getParty(e.partyId),
    c = getCat(e.categoryId);
  const isInc = e.type === 'income';
  const accLabel = e.accountType === 'bank' ? 'બેંક' : 'રોકડ';
  const accIcon = e.accountType === 'bank' ? 'fa-university' : 'fa-money-bill-wave';
  const content = document.getElementById('viewEntryContent');
  if (!content) return;
  const detailRow = (icon, label, value, mono, userData) => `<div class="view-entry-row"><span class="vr-label"><i class="fas ${icon}"></i>${esc(label)}</span><span class="vr-value${mono ?' mono' : ''}${userData ? ' user-content' : ''}">${value}</span></div>`;
  const canEdit = isAdmin();
  const html = `<div class="view-entry-header-card"><span class="ve-type-badge ${isInc ?'inc' : 'exp'}">${isInc ? '📈 આવક' : '📉 ખર્ચ'}</span><div class="ve-amount ${isInc ?'inc' : 'exp'}">₹ ${fmtAmt(e.amount)}</div><div class="ve-cat user-content">${c ? esc(c.name) : '—'}</div></div><div class="view-entry-rows">${e.linkedRecordId || e.loanFormId ? `<div class="view-entry-linked-record"><span class="badge badge-income view-entry-linked-record-badge"><i class="fas fa-layer-group"></i> ${e.loanFormId ? 'લોન ફોર્મ' : 'વિભાગ'}</span></div>` : ''}${aymIsVoidedLoanEntry(e) ? `<div class="view-entry-linked-record">${aymPendingBadge(e)}</div>` : ''}${detailRow('fa-calendar-alt', 'તારીખ', esc(fmtDate(e.date)))}${detailRow('fa-user', 'સભ્ય', esc(p ? p.name : '—'), false, true)}${p && p.mobile ? detailRow('fa-mobile-alt', 'મોબાઇલ', esc(p.mobile), true) : ''}${detailRow('fa-tag', 'કેટેગરી', esc(c ? c.name : '—'), false, true)}${detailRow('fa-exchange-alt', 'પ્રકાર', isInc ? 'આવક' : 'ખર્ચ')}${detailRow('fa-rupee-sign', 'રકમ', '₹ ' + fmtAmt(e.amount), true)}${(window.aymWords?detailRow('fa-font','શબ્દોમાં',esc(window.aymWords(e.amount))):'')}${detailRow(accIcon, 'ખાતું', accLabel)}${detailRow('fa-credit-card', 'ચુકવણી', esc(e.paymentMode || '—'), false, true)}${e.voucherNo ? detailRow('fa-file-alt', 'દસ્તાવેજ નં.', esc(e.voucherNo), true, true) : ''}${e.remarks ? detailRow('fa-comment', 'નોંધ', esc(e.remarks), false, true) : ''}</div>${canEdit ? `<div class="view-entry-actions"><button type="button" class="btn btn-sm view-entry-share-button" data-aym-click="559377fd" data-aym-args="${encodeURIComponent(JSON.stringify([e.id]))}"><i class="fab fa-whatsapp"></i> રસીદ શેર</button><button type="button" class="btn btn-edit btn-sm" data-aym-click="db175c9b" data-aym-args="${encodeURIComponent(JSON.stringify([e.id]))}"><i class="fas fa-pen-to-square"></i> સુધારો</button><button type="button" class="btn btn-danger btn-sm" data-aym-click="86cb9ee2" data-aym-args="${encodeURIComponent(JSON.stringify([e.id]))}"><i class="fas fa-trash-alt"></i> ડિલીટ</button><button type="button" class="btn btn-ghost btn-sm view-entry-close-button" data-aym-click="5be8cd99"><i class="fas fa-times"></i> બંધ કરો</button></div>` : `<div class="view-entry-actions"><button type="button" class="btn btn-sm view-entry-share-button" data-aym-click="559377fd" data-aym-args="${encodeURIComponent(JSON.stringify([e.id]))}"><i class="fab fa-whatsapp"></i> રસીદ શેર</button><button type="button" class="btn btn-primary btn-sm" data-aym-click="5be8cd99"><i class="fas fa-check"></i> બંધ કરો</button></div>`}`;
  content.innerHTML = html;
  $('#viewEntryModal').classList.remove('is-hidden');
};
LedgerFeatures.entries.shareEntryReceipt = function (id) {
  const e = entries.find(x => x.id === id);
  if ((isParty() || (isViewer() && window.aymCanViewAll && !window.aymCanViewAll())) && (!getCurrentPartyId() || !e || e.partyId !== getCurrentPartyId())) { showToast('🔒 અધિકાર નથી'); return; }
  if (!e || aymIsVoidedLoanEntry(e)) return showToast('⚠️ એન્ટ્રી મળી નથી');
  const p = getParty(e.partyId),
    c = getCat(e.categoryId);
  const isInc = e.type === 'income';
  const lines = [
    logoSettings.title || 'Smart Ledger',
    '— રસીદ —',
    'તારીખ: ' + fmtDate(e.date),
    'સભ્ય: ' + (p ? p.name : '—'),
    'કેટેગરી: ' + (c ? c.name : '—'),
    'પ્રકાર: ' + (isInc ? 'આવક (Income)' : 'જાવક (Expense)'),
    'રકમ: ₹' + fmtAmt(e.amount),
    'ચુકવણી: ' + (e.paymentMode || '—') + (e.accountType === 'bank' ? ' (Bank)' : ' (Cash)')
  ];
  if (e.linkedRecordId && e.linkedPaymentId) {
    const _srec = moduleRecords.find(r => r.id === e.linkedRecordId);
    const _spay = _srec && (_srec.payments || []).find(pp => pp.id === e.linkedPaymentId);
    if (_spay && _spay.balanceAfterPaise != null) lines.push('લોન બાકી (આ ચૂકવણી પછી): ₹' + fmtAmt(_spay.balanceAfterPaise / 100));
  }
  if (e.voucherNo) lines.push('દસ્તાવેજ નં.: ' + e.voucherNo);
  if (e.remarks) lines.push('નોંધ: ' + e.remarks);
  const text = lines.join('\n');
  const mobile = p && p.mobile ? normalizeMobile(p.mobile) : '';
  const waNumber = mobile ? mobile.replace(/^\+91/, '91') : '';
  const waUrl = (waNumber ? 'https://wa.me/' + waNumber + '?text=' : 'https://wa.me/?text=') + encodeURIComponent(text);
  if (navigator.share) {
    navigator.share({ title: 'રસીદ', text }).catch(() => { try { window.open(waUrl, '_blank', 'noopener,noreferrer'); } catch (err) {} });
  } else {
    try { window.open(waUrl, '_blank', 'noopener,noreferrer'); } catch (err) { showToast('⚠️ Share ઉપલબ્ધ નથી'); }
  }
};
/* ===== QR features: Join Link QR, member passbook card, camera scanner ===== */
const FM_PARTY_QR_PREFIX = 'FMP1:';
LedgerFeatures.qr = {
  _scanTimer: null,
  _scanStream: null,
  _scanMode: 'passbook',
  makeQrDataUrl(text, cellSize) {
    if (typeof window.qrcode !== 'function') return '';
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      return qr.createDataURL(cellSize || 6, 4);
    } catch (err) { return ''; }
  },
  partyQrText(id) { return FM_PARTY_QR_PREFIX + id; },
  /* ---- Join Link QR ---- */
  openJoinQr() {
    if (typeof nsConfigComplete !== 'function' || !nsConfigComplete(cloudCfg)) { showToast('⚠️ પહેલાં Cloud સેટ કરી સેવ કરો'); return; }
    if (typeof window.qrcode !== 'function') { showToast('⚠️ QR લાઇબ્રેરી ઉપલબ્ધ નથી (ઇન્ટરનેટ તપાસો)'); return; }
    const t = document.getElementById('joinQrLiveToggle');
    if (t) t.checked = false;
    this.renderJoinQr();
    document.getElementById('joinQrModal').classList.remove('is-hidden');
  },
  renderJoinQr() {
    const live = !!(()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('joinQrLiveToggle'))==null?void 0:_document$getElementB.checked;})();
    const link = nsMakeJoinLink(live);
    const url = this.makeQrDataUrl(link, 5);
    const img = document.getElementById('joinQrImage');
    if (img) {
      if (url) { img.src = url; img.classList.remove('is-hidden'); }
      else { img.removeAttribute('src'); img.classList.add('is-hidden'); }
    }
    const txt = document.getElementById('joinQrLinkText');
    if (txt) txt.textContent = link;
  },
  closeJoinQr() { const m = document.getElementById('joinQrModal'); if (m) m.classList.add('is-hidden'); },
  /* ---- Member passbook + card ---- */
  openMemberPassbook(id) {
    const p = parties.find(x => x.id === id);
    if (!p) { showToast('⚠️ સભ્ય મળ્યો નથી'); return; }
    const qrUrl = this.makeQrDataUrl(this.partyQrText(id), 5);
    const rows = entries.filter(e => e.partyId === id && !aymIsVoidedLoanEntry(e)).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    let incPaise = 0, expPaise = 0;
    rows.forEach(e => {
      if (aymIsVoidedLoanEntry(e)) return;
      const p = loanCents(e.amount);
      if (e.type === 'income') incPaise += p;
      else if (e.type === 'expense') expPaise += p;
    });
    const inc = incPaise / 100, exp = expPaise / 100;
    const tableRows = rows.length ? rows.map(e => {
      const c = getCat(e.categoryId);
      return `<tr><td>${esc(fmtDate(e.date))}</td><td>${esc(c ? c.name : '—')}</td><td>${e.type === 'income' ? '<span class="qr-passbook-entry-income">INC</span>' : '<span class="qr-passbook-entry-expense">EXP</span>'}${aymIsVoidedLoanEntry(e) ? aymPendingBadge(e) : ''}</td><td class="qr-passbook-amount-cell">₹${esc(fmtAmt(e.amount))}</td><td>${esc(e.paymentMode || '—')}</td></tr>`;
    }).join('') : '<tr><td colspan="5" class="qr-passbook-empty-cell">કોઈ એન્ટ્રી નથી</td></tr>';
    document.getElementById('memberPassbookContent').innerHTML =
      `<div class="qr-passbook-head">
        ${qrUrl ? `<img class="qr-mini" src="${qrUrl}" alt="Member QR">` : ''}
        <div class="qr-passbook-meta">
          <div class="qr-passbook-member-name">${esc(p.name)}</div>
          <div><i class="fas fa-mobile-alt"></i> ${esc(p.mobile || 'મોબાઇલ નથી')}</div>
          ${p.fatherName || p.guardianName ? `<div>Father: ${esc(p.fatherName || p.guardianName)}</div>` : ''}
          ${p.birthDate ? `<div>જન્મ તારીખ: ${esc(fmtDate(p.birthDate))}</div>` : ''}
          ${p.address ? `<div>Address: ${esc(p.address)}</div>` : ''}
          <div class="qr-passbook-member-id">ID: ${esc(p.id)}</div>
        </div>
      </div>
      <div class="qr-passbook-totals">
        <span class="qr-passbook-income">આવક: ₹${esc(fmtAmt(inc))}</span>
        <span class="qr-passbook-expense">જાવક: ₹${esc(fmtAmt(exp))}</span>
        <span>ચોખ્ખું: ₹${esc(fmtAmt(inc - exp))}</span>
      </div>
      <div class="qr-passbook-table-wrap">
        <table><thead><tr><th scope="col">તારીખ</th><th scope="col">કેટેગરી</th><th scope="col">પ્રકાર</th><th scope="col" class="qr-passbook-amount-heading">રકમ</th><th scope="col">મોડ</th></tr></thead><tbody>${tableRows}</tbody></table>
      </div>
      <div class="modal-actions qr-sticky-actions qr-modal-actions">
        <button class="btn btn-primary btn-sm" data-aym-click="167bff25" data-aym-args="${encodeURIComponent(JSON.stringify([p.id]))}" ${qrUrl ? '' : 'disabled'}><i class="fas fa-print"></i> QR કાર્ડ પ્રિન્ટ</button>
        <button class="btn btn-sm member-passbook-whatsapp-button" data-aym-click="cb490c74" data-aym-args="${encodeURIComponent(JSON.stringify([p.id]))}" ${qrUrl ? '' : 'disabled'}><i class="fab fa-whatsapp"></i> QR શેર</button>
        <button class="btn btn-sm qr-modal-close-button" data-aym-click="af1b4d16"><i class="fas fa-times"></i> બંધ કરો</button>
      </div>`;
    document.getElementById('memberPassbookModal').classList.remove('is-hidden');
  },
  closeMemberPassbook() { const m = document.getElementById('memberPassbookModal'); if (m) m.classList.add('is-hidden'); },
  printMemberCard(id) {
    const p = parties.find(x => x.id === id);
    if (!p) return;
    const qrUrl = this.makeQrDataUrl(this.partyQrText(id), 8);
    if (!qrUrl) { showToast('⚠️ QR લાઇબ્રેરી ઉપલબ્ધ નથી'); return; }
    const brand = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('logoTitle'))==null?void 0:_document$getElementB.textContent;})() || 'Smart Ledger').trim();
    const hasLogo = typeof isSafeLogoData === 'function' && isSafeLogoData(logoSettings.image);
    const savedPrintPrefs = window.LedgerPrintCore && window.LedgerPrintCore.printPrefs
      ? window.LedgerPrintCore.printPrefs() : {};
    const paper = savedPrintPrefs.paper === 'a5' ? 'a5' : 'a4';
    const useLandscape = savedPrintPrefs.orient === 'landscape';
    const root = document.createElement('section');
    root.className = 'ledger-print-page ' + (paper === 'a5' ? 'lp-paper-a5' : 'lp-paper-a4') +
      ' ' + (useLandscape ? 'ledger-print-landscape' : 'ledger-print-portrait');
    try { if (localStorage.getItem('fm_print_pageno') !== '0') root.classList.add('lp-page-numbers'); } catch (e) {}
    root.id = 'ledgerPrintRoot';
    root.innerHTML =
      `<header class="ledger-print-masthead">${hasLogo ? `<img class="ledger-print-logo" src="${esc(logoSettings.image)}" alt="Logo">` : ''}<div class="ledger-print-mast-text"><div class="ledger-print-org">${esc(brand)}</div></div><div class="ledger-print-stamp">તારીખ: ${esc(new Date().toLocaleDateString())}</div></header>
       <main class="ledger-print-content"><div class="fm-member-card">
         ${hasLogo ? `<img class="mc-logo" src="${esc(logoSettings.image)}" alt="Logo">` : ''}
         <img src="${qrUrl}" alt="QR">
         <div class="mc-org">${esc(brand)}</div>
         <div class="mc-name">${esc(p.name)}</div>
         <div class="mc-line">મોબાઇલ: ${esc(p.mobile || '—')}</div>
         <div class="mc-line">સભ્ય ID: ${esc(p.id)}</div>
       </div></main>`;
    document.body.appendChild(root);
    document.body.classList.add('ledger-print-mode');
    document.documentElement.classList.add('ledger-printing');
    const restoreChrome = () => { if (typeof window.ledgerPrintRestore === 'function') window.ledgerPrintRestore(); };
    if (typeof window.ledgerPrintIsolate === 'function') window.ledgerPrintIsolate(root);
    const after = () => { window.removeEventListener('afterprint', after); restoreChrome(); root.remove(); document.body.classList.remove('ledger-print-mode'); document.documentElement.classList.remove('ledger-printing'); };
    window.addEventListener('afterprint', after);
    const settle = () => { try { window.print(); setTimeout(after, 120000); } catch (err) { after(); showToast('⚠️ પ્રિન્ટ શરૂ થઈ શકી નથી'); } };
    Promise.all(Array.from(root.querySelectorAll('img')).map(img => img.complete ? Promise.resolve() : new Promise(res => { img.onload = res; img.onerror = res; }))).then(settle);
  },
  /* ---- Camera scanner ---- */
  handleQrText(text, mode) {
    const t = String(text || '').trim();
    if (t.indexOf(FM_PARTY_QR_PREFIX) !== 0) { showToast('⚠️ અમાન્ય QR — સભ્ય કાર્ડ સ્કેન કરો'); return false; }
    const id = t.slice(FM_PARTY_QR_PREFIX.length);
    const p = parties.find(x => x.id === id);
    if (!p) { showToast('⚠️ આ સભ્ય આ ડિવાઇસ પર મળ્યો નથી (ડેટા સિંક તપાસો)'); return false; }
    this.closeQrScanner();
    if (mode === 'entry') {
      const inp = document.getElementById('entryPartyInput');
      if (inp) { inp.value = p.name; inp.dispatchEvent(new Event('input', { bubbles: true })); showToast('✅ સભ્ય પસંદ થયો: ' + p.name); }
    } else {
      this.openMemberPassbook(id);
    }
    return true;
  },
  _showManualFallback(msg) {
    const video = document.getElementById('qrScannerVideo');
    if (video) video.classList.add('is-hidden');
    const st = document.getElementById('qrScannerStatus');
    if (st) st.textContent = msg || 'મેન્યુઅલ પસંદગી કરો';
    const block = document.getElementById('qrManualBlock');
    const sel = document.getElementById('qrManualSelect');
    if (sel) sel.innerHTML = parties.map(p => `<option value="${esc(p.id)}">${esc(p.name)}${p.mobile ? ' — ' + esc(p.mobile) : ''}</option>`).join('');
    if (block) block.classList.remove('is-hidden');
  },
  async openQrScanner(mode) {
    this._scanMode = mode === 'entry' ? 'entry' : 'passbook';
    if (!parties.length) { showToast('⚠️ પહેલા સભ્ય ઉમેરો'); return; }
    document.getElementById('qrScannerModal').classList.remove('is-hidden');
    const block = document.getElementById('qrManualBlock');
    if (block) block.classList.add('is-hidden');
    const video = document.getElementById('qrScannerVideo');
    if (video) video.classList.remove('is-hidden');
    const st = document.getElementById('qrScannerStatus');
    if (st) st.textContent = 'કૅમેરા શરૂ થાય છે…';
    if (!('BarcodeDetector' in window) || !(()=>{var _navigator$mediaDevic;return (_navigator$mediaDevic=navigator.mediaDevices)==null?void 0:_navigator$mediaDevic.getUserMedia;})()) {
      this._showManualFallback('⚠️ આ બ્રાઉઝરમાં QR સ્કેનર સપોર્ટ નથી — યાદીમાંથી પસંદ કરો');
      return;
    }
    try {
      let supported = ['qr_code'];
      try { supported = (await window.BarcodeDetector.getSupportedFormats()).filter(f => f === 'qr_code'); } catch (err) {}
      if (!supported.length) { this._showManualFallback('⚠️ QR ફોર્મેટ સપોર્ટ નથી — યાદીમાંથી પસંદ કરો'); return; }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      this._scanStream = stream;
      video.srcObject = stream;
      await video.play();
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      if (st) st.textContent = '📷 હવે સભ્યનું QR કાર્ડ સ્કેન કરો…';
      this._scanTimer = setInterval(async () => {
        try {
          const codes = await detector.detect(video);
          if (codes && codes.length && codes[0].rawValue) this.handleQrText(codes[0].rawValue, this._scanMode);
        } catch (err) {}
      }, 450);
    } catch (err) {
      this._stopCamera();
      this._showManualFallback('⚠️ કૅમેરા ખૂલી શક્યો નથી (પરમિશન તપાસો) — યાદીમાંથી પસંદ કરો');
    }
  },
  _stopCamera() {
    if (this._scanTimer) { clearInterval(this._scanTimer); this._scanTimer = null; }
    if (this._scanStream) { this._scanStream.getTracks().forEach(t => t.stop()); this._scanStream = null; }
    const video = document.getElementById('qrScannerVideo');
    if (video) video.srcObject = null;
  },
  closeQrScanner() {
    this._stopCamera();
    const m = document.getElementById('qrScannerModal');
    if (m) m.classList.add('is-hidden');
  },
  manualPick() {
    const id = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('qrManualSelect'))==null?void 0:_document$getElementB.value;})();
    if (id) this.handleQrText(this.partyQrText(id), this._scanMode);
  },
  /* Share the rendered QR as an image file (WhatsApp etc.).
     Falls back to a download when the Web Share API is unavailable. */
  async shareQrDataUrl(dataUrl, filename, shareText) {
    if (!dataUrl) { showToast('⚠️ QR ઉપલબ્ધ નથી'); return; }
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], filename, { type: blob.type || 'image/gif' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'QR Code', text: shareText || '' });
        showToast('✅ QR શેર થયું');
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('💾 QR ઇમેજ સેવ થઈ — હવે WhatsApp પર મોકલો');
  },
  shareJoinQr() {
    const url = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('joinQrImage'))==null?void 0:_document$getElementB.src;})();
    const link = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('joinQrLinkText'))==null?void 0:_document$getElementB.textContent;})() || '';
    return this.shareQrDataUrl(url, 'join-qr.gif', 'ડેટા સાથે જોડાવા માટે આ QR સ્કેન કરો: ' + link);
  },
  shareMemberQr(id) {
    const p = parties.find(x => x.id === id);
    if (!p) return showToast('⚠️ સભ્ય મળ્યો નથી');
    const url = this.makeQrDataUrl(this.partyQrText(id), 10);
    return this.shareQrDataUrl(url, 'member-' + p.name.replace(/[^\w઀-૿]+/g, '_') + '.gif', p.name + ' — સભ્ય QR કાર્ડ');
  }
};
window.shareJoinQr = () => LedgerFeatures.qr.shareJoinQr();
window.shareMemberQr = id => LedgerFeatures.qr.shareMemberQr(id);
window.openJoinQr = () => LedgerFeatures.qr.openJoinQr();
window.closeJoinQr = () => LedgerFeatures.qr.closeJoinQr();
window.renderJoinQr = () => LedgerFeatures.qr.renderJoinQr();
window.openMemberPassbook = id => LedgerFeatures.qr.openMemberPassbook(id);
window.closeMemberPassbook = () => LedgerFeatures.qr.closeMemberPassbook();
window.printMemberCard = id => LedgerFeatures.qr.printMemberCard(id);
window.openQrScanner = mode => LedgerFeatures.qr.openQrScanner(mode);
window.closeQrScanner = () => LedgerFeatures.qr.closeQrScanner();
window.fmQrManualPick = () => LedgerFeatures.qr.manualPick();

LedgerFeatures.entries.closeViewEntry = function () {
  const m = document.getElementById('viewEntryModal');
  if (m) m.classList.add('is-hidden');
};
LedgerFeatures.entries.editEntry = function (id) {
  if (!isAdmin() && !(window.aymPerm && aymPerm('entry.edit'))) {
    showToast('🔒 એન્ટ્રી સુધારવાનો અધિકાર નથી');
    return;
  }
  const e = entries.find(x => x.id === id);
  if (e && !aymIsVoidedLoanEntry(e)) populateForm(e);
};
LedgerFeatures.entries.deleteEntry = function (id) {
  if (!isAdmin() && !(window.aymPerm && aymPerm('entry.edit'))) {
    showToast('🔒 એન્ટ્રી ડિલીટ કરવાનો અધિકાર નથી');
    return;
  }
  const linked = entries.find(x => x.id === id);
  if (linked && (linked.loanFormId || linked.linkedRecordId || linked.linkedPaymentId)) {
    const _lrec = linked.linkedRecordId ? moduleRecords.find(r => r.id === linked.linkedRecordId) : null;
    const _isLoanLinked = !!linked.loanFormId || (_lrec && (!!_lrec.loanFormId || loanForms.some(f => f.moduleRecordId === _lrec.id) || (typeof aymIsLoanModule === 'function' && typeof getModule === 'function' && aymIsLoanModule(getModule(_lrec.moduleId)))));
    if (_isLoanLinked) {
      showToast('⚠️ આ એન્ટ્રી લોન સાથે જોડાયેલી છે — અહીંથી ડિલીટ નહીં થાય. ચૂકવણી હોય તો તેને Void કરો, લોન હોય તો લોન ડિલીટ કરો.');
      return;
    }
  }
  const proceedDelete = () => {
    const e = entries.find(x => x.id === id);
    const delPartyId = e ? e.partyId : null;
    const delRows = e ? [{
      categoryId: e.categoryId,
      amount: e.amount
    }] : [];
    const delCommon = e ? {
      date: e.date,
      partyId: e.partyId,
      voucherNo: e.voucherNo || '',
      remarks: e.remarks || '',
      paymentMode: e.paymentMode || 'Cash',
      accountType: e.accountType || 'cash'
    } : null;
    if (e && e.linkedRecordId) {
      if (typeof loanTombstones !== 'undefined' && Array.isArray(loanTombstones)) {
        loanTombstones.push({ kind: 'entry', id: String(id), deletedAt: new Date().toISOString() });
      }
      const rec = moduleRecords.find(r => r.id === e.linkedRecordId);
      if (rec) {
        if (e.linkedType === 'module_given') rec.expenseEntryId = null;else if (e.linkedType === 'module_recovery' && e.linkedPaymentId && rec.payments) {
          rec.payments = rec.payments.filter(p => p.id !== e.linkedPaymentId);
        }
      }
    }
    entries = entries.filter(x => x.id !== id);
    persistAll();
    refreshEntryViews();
    if (isParty() || isViewer()) updatePartyDashboard();
    if ($('#editId').value === id) {
      resetForm();
      closeEntryForm();
    }
    if (typeof updateUserBadge === 'function') updateUserBadge();
    showToast('એન્ટ્રી ડિલીટ થઈ');
    if (delPartyId && delRows.length && loadAutoSMS()) {
      autoSendEntrySMS(delPartyId, delRows, delCommon, 'delete', null);
    }
  };
  const needsLinkedConfirm = !!(linked && linked.linkedRecordId && moduleRecords.find(r => r.id === linked.linkedRecordId));
  if (window.aymDialog && typeof window.aymDialog.confirm === 'function') {
    const ask = needsLinkedConfirm
      ? window.aymDialog.confirm('⚠️ આ એન્ટ્રી વિભાગ સાથે જોડાયેલી છે. ડિલીટ કરવી?', { title: 'એન્ટ્રી ડિલીટ કરો', okText: 'હા, આગળ વધો' })
      : Promise.resolve(true);
    ask.then(ok => {
      if (!ok) return;
      return window.aymDialog.confirm('આ એન્ટ્રી ડિલીટ કરવી?', { title: 'એન્ટ્રી ડિલીટ કરો', okText: 'ડિલીટ કરો' });
    }).then(ok2 => { if (ok2) proceedDelete(); });
    return;
  }
  if (needsLinkedConfirm && !confirm('⚠️ આ એન્ટ્રી વિભાગ સાથે જોડાયેલી છે. ડિલીટ કરવી?')) return;
  if (confirm('આ એન્ટ્રી ડિલીટ કરવી?')) {
    proceedDelete();
  }
};
LedgerFeatures.entries.updateDetailsToggleLabel = function () {
  const c = $('#reportShowDetails'),
    btn = $('#sidebarDetailsBtn');
  if (!btn) return;
  const isOn = c && c.checked;
  btn.classList.toggle('on', isOn);
  btn.innerHTML = isOn ? '<i class="fas fa-list"></i> Details: On' : '<i class="fas fa-list"></i> Details: Off';
};
LedgerFeatures.entries.buildEntrySMSMessage = function (party, rowsData, common, smsType = 'new', oldData = null) {
  const d = new Date(common.date + 'T00:00:00');
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const receiptDate = `${dd}/${mm}/${yyyy}`;
  const receiptNo = common.voucherNo && common.voucherNo.trim() ? common.voucherNo.trim() : 'R' + Date.now().toString().slice(-6);
  const light = '  ───────────────';
  let headerLine = '',
    detailsBlock = '';
  if (smsType === 'new') {
    detailsBlock = rowsData.map(r => {
      const cat = getCat(r.categoryId);
      return `  ${cat ? cat.name : 'Entry'} : ₹ ${fmtAmt(r.amount)}`;
    }).join('\n');
  } else if (smsType === 'edit') {
    const oldCat = oldData ? getCat(oldData.categoryId) : null;
    const oldLine = `  Old: ${oldCat ? oldCat.name : 'Entry'} : ₹ ${fmtAmt(oldData ? oldData.amount : 0)}`;
    const newLines = rowsData.map(r => {
      const cat = getCat(r.categoryId);
      return `       ${cat ? cat.name : 'Entry'} : ₹ ${fmtAmt(r.amount)}`;
    }).join('\n');
    headerLine = '  ✏️ UPDATED\n';
    detailsBlock = oldLine + '\n  New:\n' + newLines;
  } else if (smsType === 'delete') {
    headerLine = '  🗑️ DELETED\n';
    detailsBlock = rowsData.map(r => {
      const cat = getCat(r.categoryId);
      return `  ${cat ? cat.name : 'Entry'} : ₹ ${fmtAmt(r.amount)}`;
    }).join('\n');
  }
  const partyEntries = entries.filter(e => e.partyId === party.id && !aymIsVoidedLoanEntry(e));
  let inc = 0,
    exp = 0;
  partyEntries.forEach(e => { if (aymExcludedFromTotals(e)) return; e.type === 'income' ? inc += parseFloat(e.amount) || 0 : exp += parseFloat(e.amount) || 0; });
  const bal = inc - exp;
  return (logoSettings.title || 'Ansar Yuva Mandal - Modasa') + '\n' + light + '\n  Receipt Date: ' + receiptDate + '\n  Party Name  : ' + party.name + '\n  Receipt No  : ' + receiptNo + '\n' + light + '\n' + headerLine + '  Details:\n' + detailsBlock + '\n' + light + '\n  Running Balance : ₹ ' + fmtAmt(bal) + '\n' + light + '\n  ✍️ Signatory (M.G.ANSARI)';
};
LedgerFeatures.entries.sendEntrySMS = function (party, rowsData, common, smsType = 'new', oldData = null) {
  if (!party || !party.mobile) {
    showToast('⚠️ મોબાઇલ નંબર નથી');
    return;
  }
  const phone = party.mobile.replace(/\D/g, '');
  if (!phone) return;
  const text = buildEntrySMSMessage(party, rowsData, common, smsType, oldData);
  openSMSApp(phone, text);
};
LedgerFeatures.entries.autoSendEntrySMS = async function (partyId, rowsData, common, smsType = 'new', oldData = null) {
  if (!loadAutoSMS()) return;
  if (!isAdmin()) return;
  const party = getParty(partyId);
  if (!party || !party.mobile) return;
  const recipient = LedgerFeatures.identity.normalizeMobile(party.mobile);
  if (!recipient) return showToast('⚠️ સભ્યનો મોબાઇલ નંબર ખોટો છે');
  try {
    /* In file:// mode / સાદા ઑફલાઇન ઉપયોગમાં SMS ગેટવે હોતો જ નથી —
 એટલે દરેક એન્ટ્રી પછી ડરામણી એરર ન દેખાય, ચૂપચાપ બંધ રહે. */
    if (isLocalFileMode()) return;
    const msgBody = buildEntrySMSMessage(party, rowsData, common, smsType, oldData);
    const serverEnabled = typeof nsServerApiOn === 'function' && nsServerApiOn();
    if (serverEnabled) {
      if (!await smsServerSessionPromise) throw new Error('સર્વર સેશન જોડાયેલું નથી');
      const response = await window.aymServerFetch('/api/sms/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: recipient, message: msgBody })
      });
      const result = await response.json().catch(() => ({}));
      if (result && result.error === 'sms_provider_not_configured') {
        return showToast('⚠️ સર્વરમાં SMS કી (FAST2SMS_API_KEY / MSG91_AUTH_KEY) હજી સેટ નથી');
      }
      if (!response.ok) throw new Error(result.error || 'SMS provider request failed');
      showToast('📩 SMS sent to ' + party.name);
      return;
    }
    if ((cloudCfg.provider || 'supabase') === 'supabase' && typeof supabaseLoadSession === 'function' && supabaseLoadSession()) {
      const auth = await supabaseEnsureAdmin();
      const response = await fetch(supabaseBaseUrl() + '/functions/v1/entry-sms', {
        method: 'POST',
        headers: supabaseHeaders(),
        body: JSON.stringify({ to: recipient, message: msgBody, organization_id: auth.organizationId })
      });
      const result = await response.json().catch(() => ({}));
      if (result && result.error === 'sms_provider_not_configured') {
        return showToast('⚠️ Supabase માં SMS કી (FAST2SMS_API_KEY / MSG91_AUTH_KEY) હજી સેટ નથી');
      }
      if (!response.ok) throw new Error(result.error || 'Supabase SMS function failed');
      showToast('📩 SMS sent to ' + party.name);
      return;
    }
    return;
  } catch (error) {
    showToast('📩 SMS મોકલાયું નહીં — ' + (error.message || 'સર્વર/પ્રોવાઇડર સેટિંગ તપાસો'));
  }
};

// SOURCE: src/features/reports.js
/** reports feature. State is supplied by the shared runtime; no startup side effects here. */
LedgerFeatures.reports = Object.create(null);
/* Quote all cells and neutralize spreadsheet formula prefixes in user text. */
LedgerFeatures.reports.csvCell = function (value) {
  let text = String(value == null ? '' : value).replace(/\r?\n/g, ' ');
  if (typeof value !== 'number' && /^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
};
LedgerFeatures.reports.downloadMyData = function () {
  if (!isParty() && !isViewer()) return showToast('આ ફક્ત સભ્ય માટે છે');
  const pid = getCurrentPartyId();
  if (!pid) return showToast('⚠️ સભ્ય જોડાયેલો નથી');
  const myEntries = entries.filter(e => e.partyId === pid && !aymIsVoidedLoanEntry(e)).sort((a, b) => new Date(b.date) - new Date(a.date));
  if (!myEntries.length) return showToast('ડેટા નથી');
  let csv = 'Date,Category,Type,Amount,Account,Payment Mode,Voucher No,Remarks\n';
  myEntries.forEach(e => {
    const cat = getCat(e.categoryId);
    csv += [e.date, cat ? cat.name : '', e.type, e.amount, e.accountType || 'cash', e.paymentMode || '', e.voucherNo || '', aymExportEntryRemarks(e)].map(LedgerFeatures.reports.csvCell).join(',') + '\n';
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], {
    type: 'text/csv'
  }));
  a.download = 'my_data_' + todayStr() + '.csv';
  a.click();
  showToast('📥 ડાઉનલોડ થયું');
};
LedgerFeatures.reports.openReportsGenerator = function () {
  if (isViewer()) return;
  switchView('reports');
  if (!window.matchMedia('(min-width: 1024px)').matches) {
    document.body.classList.add('sidebar-open');
    updateSidebarToggleIcon();
  }
};
LedgerFeatures.reports.renderPartyCategoryReport = function () {
  detailedViewActive = false;
  const btn = document.getElementById('partyDetailedBtn');
  if (btn) btn.innerHTML = '<span class="icon"><i class="fas fa-list-check"></i></span><span class="label">Detailed</span>';
  const filteredEntries = getFiltered();
  const f = (Array.isArray(filteredEntries) ? filteredEntries : []).filter(e => e && typeof e === 'object' && !Array.isArray(e));
  const groups = Object.create(null);
  f.forEach(e => {
    const catId = String(e.categoryId || '');
    const cat = getCat(catId);
    if (!groups[catId]) groups[catId] = {
      catName: String(cat && cat.name || 'Unknown'),
      income: 0,
      expense: 0
    };
    const amount = Number(e.amount);
    const safeAmount = Number.isFinite(amount) ? amount : 0;
    if (!aymExcludedFromTotals(e)) { if (e.type === 'income') groups[catId].income += safeAmount;else groups[catId].expense += safeAmount; }
  });
  const sorted = Object.keys(groups).sort((a, b) => String(groups[a].catName).localeCompare(String(groups[b].catName)));
  let totalInc = 0,
    totalExp = 0;
  let tbodyHtml = sorted.map(catId => {
    const g = groups[catId];
    totalInc += g.income;
    totalExp += g.expense;
    const net = g.income - g.expense;
    return `<tr tabindex="0" class="category-row" data-cat-id="${esc(catId)}"><td class="user-content">${esc(g.catName)}</td><td class="amount-income">₹${fmtAmt(g.income)}</td><td class="amount-expense">₹${fmtAmt(g.expense)}</td><td class="category-report-net-cell">₹${fmtAmt(net)}</td></tr>`;
  }).join('');
  tbodyHtml += `<tr class="report-total-row"><td>TOTAL</td><td class="amount-income">₹${fmtAmt(totalInc)}</td><td class="amount-expense">₹${fmtAmt(totalExp)}</td><td>₹${fmtAmt(totalInc - totalExp)}</td></tr>`;
  const tableBody = $('#tableBody');
  tableBody.innerHTML = sorted.length ? tbodyHtml : '<tr class="no-data"><td colspan="4">No data.</td></tr>';
  tableBody.querySelectorAll('.category-row[data-cat-id]').forEach(row => {
    row.addEventListener('click', function () { toggleCategoryDetail(this.dataset.catId || '', this); });
  });
  $('#resultCount').textContent = sorted.length ? `${sorted.length} categories` : '';
  updateDashboard();
  updateCategorySummary();
  updateTotalEntriesCount();
};
LedgerFeatures.reports.collapseAllDetails = function () {
  if (isAdmin() || isViewer()) return;
  document.querySelectorAll('#tableBody .category-row').forEach(r => {
    const d = r.nextElementSibling;
    if (d && d.classList.contains('detail-row')) d.remove();
  });
  detailedViewActive = false;
};
LedgerFeatures.reports.clearAllReportFilters = function (silent) {
  activeFilters.partyName = '';
  activeFilters.accountType = 'all';
  document.querySelectorAll('.account-tab').forEach(b => b.classList.toggle('active', b.dataset.acc === 'all'));
  updatePartyFilterInfo();
  clearFilters(true);
  if (!silent) showToast('ફિલ્ટર ખાલી કર્યું');
};
LedgerFeatures.reports.renderReportColSettings = function () {
  const cols = [{
    k: 'date',
    l: 'Date',
    icon: 'fas fa-calendar-alt'
  }, {
    k: 'party',
    l: 'Party',
    icon: 'fas fa-user'
  }, {
    k: 'category',
    l: 'Category',
    icon: 'fas fa-tag'
  }, {
    k: 'type',
    l: 'Type',
    icon: 'fas fa-exchange-alt'
  }, {
    k: 'amount',
    l: 'Amount',
    icon: 'fas fa-rupee-sign'
  }, {
    k: 'paymentMode',
    l: 'Mode',
    icon: 'fas fa-credit-card'
  }, {
    k: 'voucherNo',
    l: 'Doc No.',
    icon: 'fas fa-file-alt'
  }, {
    k: 'remarks',
    l: 'Remarks',
    icon: 'fas fa-comment'
  }];
  $('#reportColumnsSettings').innerHTML = cols.map(c => {
    const active = reportColSettings[c.k] !== !1;
    return `<div class="report-col-card ${active ?'active' : ''}" data-aym-click="8834844f" data-aym-args="${encodeURIComponent(JSON.stringify([c.k, !active]))}"><span class="col-icon"><i class="${c.icon}"></i></span><span>${c.l}</span><span class="col-toggle"></span></div>`;
  }).join('');
};
LedgerFeatures.reports.toggleReportCol = function (k, v) {
  reportColSettings[k] = v;
  persistAll();
  renderReportColSettings();
};
LedgerFeatures.reports.reportAccessKey = function () {
  if (!currentSession || !currentSession.userId || isViewer()) return '';
  const broad = isAdmin() || (!isParty() && typeof window.aymCanViewAll === 'function' && window.aymCanViewAll());
  return JSON.stringify([currentSession.userId, currentSession.role, getCurrentPartyId() || '', currentSession.loggedAt || '', !!broad]);
};
LedgerFeatures.reports.canExportGeneratedReport = function () {
  const key = LedgerFeatures.reports.reportAccessKey();
  return !!key && key === window.__aymGeneratedReportAccessKey;
};
LedgerFeatures.reports.renderReportInline = function (html) {
  const out = document.getElementById('reportOutput');
  const actions = document.getElementById('reportInlineActions');
  if (!out) return;
  out.innerHTML = html || '<p class="no-data-msg">No entries.</p>';
  if (actions) actions.classList.toggle('is-hidden', !out.querySelector('table'));
};
LedgerFeatures.reports.downloadProtectedPDF = async function () {
  if (!LedgerFeatures.reports.canExportGeneratedReport()) return showToast('🔒');
  const container = $('#reportOutput');
  const table = container==null?void 0:container.querySelector('table');
  if (!table) return showToast('⚠️ ટેબલ મળ્યું નથી');
  if (!(()=>{var _window$jspdf;return (_window$jspdf=window.jspdf)==null?void 0:_window$jspdf.jsPDF;})() || typeof window.jspdf.jsPDF !== 'function') return showToast('⚠️ PDF બની શક્યું નહીં');
  if (typeof window.html2canvas !== 'function') return showToast('⚠️ PDF લાઇબ્રેરી લોડ થઈ નહીં');
  try {
    showToast('📄 PDF બને છે…');
    /* Rasterise the browser-rendered report so Gujarati text (which jsPDF's
       built-in fonts cannot shape) is preserved exactly as seen on screen. */
    const canvas = await window.html2canvas(container, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      windowWidth: document.documentElement.scrollWidth
    });
    if (!LedgerFeatures.reports.canExportGeneratedReport()) return showToast('🔒');
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    const orientation = canvas.width >= canvas.height ? 'landscape' : 'portrait';
    const doc = new window.jspdf.jsPDF({ orientation, unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 28;
    const imgW = pageW - margin * 2;
    const imgH = canvas.height * imgW / canvas.width;
    let heightLeft = imgH;
    let position = margin;
    doc.addImage(imgData, 'JPEG', margin, position, imgW, imgH);
    heightLeft -= pageH - margin * 2;
    while (heightLeft > 0) {
      position = margin - (imgH - heightLeft);
      doc.addPage();
      doc.addImage(imgData, 'JPEG', margin, position, imgW, imgH);
      heightLeft -= pageH - margin * 2;
    }
    doc.save('protected_report_' + todayStr() + '.pdf');
    showToast('🔒 PDF સેવ થયું'); 
  } catch (err) {
    showToast('⚠️ PDF બનાવી શકાયું નથી');
  }
};
LedgerFeatures.reports.downloadReportExcel = function () {
  let csv;
  const csvCell = LedgerFeatures.reports.csvCell;
  if (isAdmin() || isViewer()) {
    const result = getFiltered();
    const f = (Array.isArray(result) ? result : []).filter(e => e && typeof e === 'object' && !Array.isArray(e));
    if (!f.length) return showToast('⚠️ ડેટા નથી');
    csv = 'Date,Party,Category,Type,Amount,Account,Payment Mode,Voucher No,Remarks\n';
    f.forEach(e => {
      csv += [e.date, (getParty(e.partyId) || {}).name || '', (getCat(e.categoryId) || {}).name || '', e.type, e.amount, e.accountType || 'cash', e.paymentMode || '', e.voucherNo || '', aymExportEntryRemarks(e)].map(csvCell).join(',') + '\n';
    });
  } else {
    const result = getFiltered();
    const f = (Array.isArray(result) ? result : []).filter(e => e && typeof e === 'object' && !Array.isArray(e));
    const groups = Object.create(null);
    f.forEach(e => {
      const cat = getCat(e.categoryId);
      const label = String(cat && cat.name || 'Unknown');
      if (!groups[label]) groups[label] = {
        income: 0,
        expense: 0
      };
      const amount = Number(e.amount);
      const safeAmount = Number.isFinite(amount) ? amount : 0;
      if (!aymExcludedFromTotals(e)) { if (e.type === 'income') groups[label].income += safeAmount;else groups[label].expense += safeAmount; }
    });
    csv = 'Category,Income,Expense,Net\n';
    let ti = 0,
      te = 0;
    Object.keys(groups).sort().forEach(label => {
      const g = groups[label];
      ti += g.income;
      te += g.expense;
      csv += [label, g.income, g.expense, g.income - g.expense].map(csvCell).join(',') + '\n';
    });
    csv += ['TOTAL', ti, te, ti - te].map(csvCell).join(',') + '\n';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], {
    type: 'text/csv'
  }));
  a.download = 'report_' + todayStr() + '.csv';
  a.click();
  showToast('📥 Excel ડાઉનલોડ થયું');
};
LedgerFeatures.reports.shareGeneratedReportPDF = async function () {
  if (!LedgerFeatures.reports.canExportGeneratedReport()) return showToast('🔒');
  const content = $('#reportOutput').innerHTML;
  if (!content || !$('#reportOutput').querySelector('table')) return showToast('⚠️ રિપોર્ટ નથી');
  const title = logoSettings.title || 'Ansar Yuva Mandal - Modasa';
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(title)}</title><style>body{font-family:Inter,sans-serif;margin:12px;background:#fff}table{width:100%;border-collapse:collapse}th{background:#E8EDF3;padding:3px 5px;border:1px solid #C8C4B8;font-size:.58rem}td{padding:2px 5px;border:1px solid #DCDDD5;font-size:.6rem;line-height:1.25}</style></head><body><h2>${esc(title)}</h2>${content}
</body></html>`;
  const blob = new Blob([html], {
      type: 'text/html'
    }),
    fn = 'Report_' + todayStr() + '.html',
    file = new File([blob], fn, {
      type: 'text/html'
    });
  if (navigator.share && navigator.canShare && navigator.canShare({
    files: [file]
  })) {
    try {
      await navigator.share({
        files: [file],
        title
      });
      showToast('✅ શેર થયું');
    } catch (err) {
      if (err.name !== 'AbortError') {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = fn;
        a.click();
        showToast('📥 ડાઉનલોડ થયું');
      }
    }
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fn;
    a.click();
    showToast('📥 ડાઉનલોડ થયું');
  }
};
LedgerFeatures.reports.downloadGeneratedReportExcel = function () {
  if (!LedgerFeatures.reports.canExportGeneratedReport()) return showToast('🔒');
  const table = $('#reportOutput').querySelector('table');
  if (!table) return showToast('⚠️ ટેબલ મળ્યું નથી');
  const rows = [];
  const thead = table.querySelector('thead');
  if (thead) {
    const hc = thead.querySelectorAll('th');
    if (hc.length) rows.push(Array.from(hc).map(th => th.innerText.trim()));
  }
  const tbody = table.querySelector('tbody');
  if (tbody) {
    tbody.querySelectorAll('tr').forEach(tr => {
      const cells = tr.querySelectorAll('td');
      if (cells.length) rows.push(Array.from(cells).map(td => td.innerText.trim()));
    });
  }
  if (!rows.length) return showToast('⚠️ ડેટા નથી');
  const csv = rows.map(r => r.map(LedgerFeatures.reports.csvCell).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], {
    type: 'text/csv'
  }));
  a.download = 'report_' + todayStr() + '.csv';
  a.click();
  showToast('📥 Excel ડાઉનલોડ થયું');
};
LedgerFeatures.reports.generateReport = function () {
  const accessKey = LedgerFeatures.reports.reportAccessKey();
  if (!accessKey) { clearGeneratedReport(false); window.__aymReportPrintEntries = []; return; }
  const preset = $('#reportDatePreset').value;
  let start = '',
    end = '';
  if (preset === 'custom') {
    start = $('#reportStartDate').value;
    end = $('#reportEndDate').value;
    if (start && end && start > end) {
      clearGeneratedReport(false);
      window.__aymReportPrintEntries = [];
      showToast('⚠️ શરૂઆતની તારીખ અંતિમ તારીખથી આગળ ન હોઈ શકે');
      return;
    }
  } else [start, end] = resolvePreset(preset);
  const reportAmount = entry => {
    const amount = Number(entry && entry.amount);
    return Number.isFinite(amount) ? amount : 0;
  };
  const reportType = entry => entry && entry.type === 'income' ? 'income' : 'expense';
  let filtered = (Array.isArray(entries) ? entries : []).filter(e => e && typeof e === 'object' && !Array.isArray(e) && !aymIsVoidedLoanEntry(e));
  if (!isAdmin() && (isParty() || !(window.aymCanViewAll && window.aymCanViewAll()))) {
    const pid = getCurrentPartyId();
    /* Unlinked or restricted roles never fall back to the whole ledger. */
    filtered = pid ? filtered.filter(e => String(e.partyId || '') === String(pid)) : [];
  }
  if (start) filtered = filtered.filter(e => e.date >= start);
  if (end) filtered = filtered.filter(e => e.date <= end);
  const ps = $('#reportPartySearch').value.trim().toLowerCase();
  if (ps && !isParty()) filtered = filtered.filter(e => {
    const p = getParty(e.partyId);
    return p && String(p.name || '').toLowerCase().includes(ps);
  });
  filtered.sort((a, b) => new Date(b.date) - new Date(a.date));
  window.__aymReportPrintEntries = filtered.slice();
  const gb = $('#reportGroupBy').value,
    sd = $('#reportShowDetails').checked;
  let vc = getVisCols();
  if (sd && !vc.some(c => c.k === 'party')) {
    const dateIndex = vc.findIndex(c => c.k === 'date');
    vc.splice(dateIndex >= 0 ? dateIndex + 1 : 0, 0, { k: 'party', l: 'Party' });
  }
  let html = '';
  if (!filtered.length) html = '<p class="no-data-msg">No entries.</p>';else if (!vc.length && gb === 'none' && sd) html = '<p class="no-data-msg">No columns selected.</p>';else {
    if (gb === 'none' && sd) {
      const incomeTotal = filtered.filter(e => reportType(e) === 'income' && !aymExcludedFromTotals(e)).reduce((s, e) => s + reportAmount(e), 0);
      const expenseTotal = filtered.filter(e => reportType(e) === 'expense' && !aymExcludedFromTotals(e)).reduce((s, e) => s + reportAmount(e), 0);
      html = '<div class="table-wrapper report-all-details"><table><thead><tr>' + vc.map(c => `<th scope="col">${c.l}</th>`).join('') + '</tr></thead><tbody>';
      filtered.forEach(e => {
        const cells = vc.map(c => {
          switch (c.k) {
            case 'date': return `<td>${esc(fmtDate(e.date))}</td>`;
            case 'party': return `<td class="report-party-cell"><strong class="user-content">${esc((getParty(e.partyId) || {}).name || '—')}</strong></td>`;
            case 'category': return `<td class="user-content">${esc((getCat(e.categoryId) || {}).name || '—')}</td>`;
            case 'type': return `<td>${reportType(e) === 'income' ? '<span class="badge badge-income">Income</span>' : '<span class="badge badge-expense">Expense</span>'}${aymIsVoidedLoanEntry(e) ? aymPendingBadge(e) : ''}</td>`;
            case 'amount': return `<td class="${reportType(e) === 'income' ? 'amount-income' : 'amount-expense'}">₹${fmtAmt(reportAmount(e))}</td>`;
            case 'paymentMode': return `<td>${esc(e.paymentMode || '—')}</td>`;
            case 'voucherNo': return `<td>${esc(e.voucherNo || '—')}</td>`;
            case 'remarks': return `<td class="user-content">${esc(e.remarks || '—')}${!vc.some(c => c.k === 'type') && aymIsVoidedLoanEntry(e) ? aymPendingBadge(e) : ''}</td>`;
            default: return '<td></td>';
          }
        }).join('');
        const fallbackVoid = !vc.some(c => c.k === 'type' || c.k === 'remarks') && aymIsVoidedLoanEntry(e);
        html += '<tr>' + (fallbackVoid ? cells.replace('</td>', aymPendingBadge(e) + '</td>') : cells) + '</tr>';
      });
      html += `<tr class="report-detail-total"><td colspan="${vc.length}">Entries: ${filtered.length} · Income: ₹${fmtAmt(incomeTotal)} · Expense: ₹${fmtAmt(expenseTotal)} · Net: ₹${fmtAmt(incomeTotal - expenseTotal)}</td></tr></tbody></table></div>`;
    } else if (gb === 'none') {
      const incomeTotal = filtered.filter(e => reportType(e) === 'income' && !aymExcludedFromTotals(e)).reduce((sum, e) => sum + reportAmount(e), 0);
      const expenseTotal = filtered.filter(e => reportType(e) === 'expense' && !aymExcludedFromTotals(e)).reduce((sum, e) => sum + reportAmount(e), 0);
      html = '<div class="table-wrapper report-summary-table"><table><thead><tr><th scope="col">Report</th><th scope="col">Entries</th><th scope="col">Income</th><th scope="col">Expense</th><th scope="col">Net</th></tr></thead><tbody>';
      html += `<tr class="report-summary-row"><td>All entries</td><td>${filtered.length}</td><td class="amount-income">₹${fmtAmt(incomeTotal)}</td><td class="amount-expense">₹${fmtAmt(expenseTotal)}</td><td>₹${fmtAmt(incomeTotal - expenseTotal)}</td></tr>`;
      html += '</tbody></table></div>';
    } else {
      const groups = Object.create(null);
      filtered.forEach(e => {
        let label, key, groupType = 'expense';
        switch (gb) {
          case 'category': {
            const cat = getCat(e.categoryId);
            label = cat ? cat.name : 'Unknown';
            key = 'category:' + String(e.categoryId || '');
            groupType = cat ? cat.type : 'expense';
            break;
          }
          case 'party':
            label = (getParty(e.partyId) || {}).name || 'Unknown';
            key = 'party:' + String(e.partyId || '');
            break;
          case 'month':
            label = new Date(e.date + 'T00:00:00').toLocaleDateString('en-IN', {month: 'long', year: 'numeric'});
            break;
          case 'year':
            label = new Date(e.date + 'T00:00:00').getFullYear().toString();
            break;
          case 'payment_mode':
            label = e.paymentMode || 'Unknown';
            break;
          case 'type':
            label = reportType(e) === 'income' ? 'Income' : 'Expense';
        }
        if (!key) key = 'label:' + label;
        if (!groups[key]) groups[key] = {label, income: 0, expense: 0, entries: [], type: groupType};
        if (!aymExcludedFromTotals(e)) { if (reportType(e) === 'income') groups[key].income += reportAmount(e);else groups[key].expense += reportAmount(e); }
        groups[key].entries.push(e);
      });
      let sg;
      if (gb === 'category') {
        sg = Object.keys(groups).sort((a, b) => {
          const ta = groups[a].type || 'expense',
            tb = groups[b].type || 'expense';
          if (ta !== tb) return ta === 'income' ? -1 : 1;
          return String(groups[a].label).localeCompare(String(groups[b].label)) || a.localeCompare(b);
        });
      } else if (gb === 'type') {
        sg = Object.keys(groups).sort((a, b) => {
          const order = {
            Income: 1,
            Expense: 2
          };
          return (order[groups[a].label] || 3) - (order[groups[b].label] || 3);
        });
      } else sg = Object.keys(groups).sort((a, b) => String(groups[a].label).localeCompare(String(groups[b].label)) || a.localeCompare(b));
      html = '<table><thead><tr><th scope="col">' + gb.replace('_', ' ').toUpperCase() + '</th><th scope="col">Income</th><th scope="col">Expense</th><th scope="col">Net</th></tr></thead><tbody>';
      let ti = 0,
        te = 0;
      const labelCounts = Object.create(null);
      sg.forEach(key => { const name = String(groups[key].label || ''); labelCounts[name] = (labelCounts[name] || 0) + 1; });
      sg.forEach(key => {
        const g = groups[key], baseLabel = String(g.label || '');
        const label = (gb === 'party' || gb === 'category') && labelCounts[baseLabel] > 1 ? baseLabel + ' · ' + key.slice(key.indexOf(':') + 1) : baseLabel;
        ti += g.income;
        te += g.expense;
        const net = g.income - g.expense;
        html += `<tr class="report-group-row"><td class="user-content">${esc(label)}</td><td class="amount-income">₹${fmtAmt(g.income)}</td><td class="amount-expense">₹${fmtAmt(g.expense)}</td><td class="report-group-net-cell">₹${fmtAmt(net)}</td></tr>`;
        if (sd) {
          const incEntries = g.entries.filter(e => reportType(e) === 'income'),
            expEntries = g.entries.filter(e => reportType(e) === 'expense');
          if (incEntries.length) {
            html += '<tr class="report-subheader"><td colspan="4">📈 Income</td></tr>';
            incEntries.forEach(e => {
              html += `<tr class="report-detail-row"><td colspan="4">${fmtDetail(e)}</td></tr>`;
            });
          }
          if (expEntries.length) {
            html += '<tr class="report-subheader expense"><td colspan="4">📉 Expense</td></tr>';
            expEntries.forEach(e => {
              html += `<tr class="report-detail-row"><td colspan="4">${fmtDetail(e)}</td></tr>`;
            });
          }
        }
      });
      html += `<tr class="report-total-row"><td>TOTAL</td><td class="amount-income">₹${fmtAmt(ti)}</td><td class="amount-expense">₹${fmtAmt(te)}</td><td>₹${fmtAmt(ti - te)}</td></tr></tbody></table>`;
    }
  }
  if (currentView !== 'reports') switchView('reports');
  window.__aymGeneratedReportAccessKey = accessKey;
  renderReportInline(html);
  if (!window.matchMedia('(min-width: 1024px)').matches) closeSidebar();
};
LedgerFeatures.reports.toggleReportDetails = function () {
  const c = $('#reportShowDetails');
  if (!c) return;
  c.checked = !c.checked;
  updateDetailsToggleLabel();
};
LedgerFeatures.reports.reportPresetChanged = function () {
  $('#reportCustomDateInputs').classList.toggle('is-hidden', $('#reportDatePreset').value !== 'custom');
};
LedgerFeatures.reports.hasActiveReport = function () {
  const out = document.getElementById('reportOutput');
  if (!out) return false;
  const html = out.innerHTML || '';
  if (!html.trim()) return false;
  if (html.indexOf('Reports Generator</strong> in the sidebar') !== -1) return false;
  return html.indexOf('<table') !== -1;
};
LedgerFeatures.reports.clearGeneratedReport = function (switchHome) {
  window.__aymGeneratedReportAccessKey = null;
  window.__aymReportPrintEntries = null;
  const out = document.getElementById('reportOutput'),
    actions = document.getElementById('reportInlineActions');
  if (out) out.innerHTML = `<p class="no-data-msg report-generator-empty"><i class="fas fa-chart-bar report-generator-empty__icon"></i>Open <strong class="report-generator-empty__accent">Reports Generator</strong> in the sidebar.</p>`;
  if (actions) actions.classList.add('is-hidden');
  if (switchHome !== false) switchView('home');
};
LedgerFeatures.reports.resetReportForm = function () {
  const preset = document.getElementById('reportDatePreset');
  if (preset) preset.value = 'all';
  const gb = document.getElementById('reportGroupBy');
  if (gb) gb.value = 'none';
  const ps = document.getElementById('reportPartySearch');
  if (ps) ps.value = '';
  const sd = document.getElementById('reportShowDetails');
  if (sd) sd.checked = false;
  const rs = document.getElementById('reportStartDate');
  if (rs) rs.value = '';
  const re = document.getElementById('reportEndDate');
  if (re) re.value = '';
  const ci = document.getElementById('reportCustomDateInputs');
  if (ci) ci.classList.add('is-hidden');
  updateDetailsToggleLabel();
};

// SOURCE: src/features/guarantors.js
/** guarantors feature. State is supplied by the shared runtime; no startup side effects here. */
LedgerFeatures.guarantors = Object.create(null);
LedgerFeatures.guarantors.getPartyGuarantorRoles = /* ===== પાર્ટીના જામીનદાર રોલ શોધો ===== */
function (partyId) {
  const roles = [];
  if (!partyId) return roles;
  loanForms.forEach(lf => {
    if (aymIsVoidedLoanForm(lf) || !Array.isArray(lf.guarantors)) return;
    lf.guarantors.forEach((g, idx) => {
      if (!g || !g.name) return;
      const gp = findParty(g.name);
      if (gp && gp.id === partyId) {
        const rec = lf.moduleRecordId ? moduleRecords.find(r => r.id === lf.moduleRecordId) : null;
        roles.push({
          loanFormId: lf.id,
          loanForm: lf,
          slotIdx: idx,
          record: rec
        });
      }
    });
  });
  return roles;
};
LedgerFeatures.guarantors.isPartyCurrentGuarantor = function (partyId) {
  if (!partyId) return false;
  const roles = getPartyGuarantorRoles(partyId);
  for (const role of roles) {
    if (!role.record) continue;
    if (getRecordOutstanding(role.record) > 0.005) return true;
  }
  return false;
};
LedgerFeatures.guarantors.getSelectedNewGuarantorIds = function (excludeSlotIdx) {
  const ids = new Set();
  let i = 1;
  while (document.getElementById('gcNewG' + i + 'Name')) {
    if (excludeSlotIdx == null || i - 1 !== excludeSlotIdx) {
      const name = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcNewG'+i+'Name'))==null?void 0:_document$getElementB.value.trim();})();
      if (name) {
        const p = findParty(name);
        if (p) ids.add(p.id);
      }
    }
    i++;
  }
  return ids;
};
LedgerFeatures.guarantors.getSelectedLoanFormGuarantorIds = function () {
  const ids = new Set();
  for (let i = 1; i <= loanFormGuarantorCount; i++) {
    const name = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG'+i+'Name'))==null?void 0:_document$getElementB.value.trim();})();
    if (name) {
      const p = findParty(name);
      if (p) ids.add(p.id);
    }
  }
  return ids;
};
LedgerFeatures.guarantors.onGuarantorNameInput = function (i) {
  const nameEl = document.getElementById('lfG' + i + 'Name');
  const mobEl = document.getElementById('lfG' + i + 'Mobile');
  const addressEl = document.getElementById('lfG' + i + 'Address');
  if (!nameEl || !mobEl) return;
  const name = nameEl.value.trim();
  const party = findParty(name);
  const borrowerParty = editingLoanForm ? findParty(editingLoanForm.borrowerName) : null;
  const borrowerId = borrowerParty ? borrowerParty.id : null;
  if (party) {
    if (borrowerId && party.id === borrowerId) {
      mobEl.value = '';
      nameEl.classList.add('guarantor-name-conflict');
      showToast('⚠️ લોન લેનાર જામીનદાર ન બની શકે');
      updateLoanDeclaration();
      return;
    }
    for (let j = 1; j <= loanFormGuarantorCount; j++) {
      if (j === i) continue;
      const otherName = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG'+j+'Name'))==null?void 0:_document$getElementB.value.trim();})();
      const otherParty = otherName ? findParty(otherName) : null;
      if (otherParty && otherParty.id === party.id) {
        mobEl.value = '';
        nameEl.classList.add('guarantor-name-conflict');
        showToast('⚠️ Already selected in slot ' + j);
        updateLoanDeclaration();
        return;
      }
    }
    const check = isPartyAvailableAsGuarantor(party.id, editingLoanForm==null?void 0:editingLoanForm.moduleRecordId || null, null, borrowerId);
    if (!check.available) {
      mobEl.value = '';
      nameEl.classList.add('guarantor-name-conflict');
      showToast('⚠️ ' + check.reason);
      updateLoanDeclaration();
      return;
    }
    nameEl.classList.remove('guarantor-name-conflict');
    const profile = LedgerFeatures.loanForms.getPartyLoanProfile(party);
    mobEl.value = profile.borrowerMobile || '';
    if (addressEl) addressEl.value = profile.address || '';
    nameEl.dataset.autofilledPartyId = party.id;
  } else {
    nameEl.classList.remove('guarantor-name-conflict');
    if (nameEl.dataset.autofilledPartyId) {
      mobEl.value = '';
      if (addressEl) addressEl.value = '';
      delete nameEl.dataset.autofilledPartyId;
    }
  }
  updateLoanDeclaration();
  updateLoanFormGuarantorDatalist();
};
LedgerFeatures.guarantors.renderGuarantorSlots = function (count) {
  const wrap = document.getElementById('lfGuarantorSlots');
  if (!wrap) return;
  const c = Math.max(1, count || 0);
  loanFormGuarantorCount = c;
  let html = '';
  for (let i = 1; i <= c; i++) {
    const canRemove = c > 1;
    html += `<div class="loan-form-guarantor-card">
      <div class="loan-form-guarantor-title">
        <i class="fas fa-user-shield loan-form-guarantor-title-icon"></i> જામીનદાર નં. ${i}
        ${canRemove ? `<button type="button" class="btn btn-xs loan-form-guarantor-remove" data-aym-click="b0799ed7" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}" title="દૂર કરો"><i class="fas fa-times-circle"></i></button>` : ''}
      </div>
      <div class="loan-info-grid">
        <div class="form-group"><label>નામ *</label><input type="text" id="lfG${i}Name" list="loanFormGuarantorList" data-aym-input="ca8d6cd7" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}"></div>
        <div class="form-group"><label>મો.નંબર</label><input type="text" id="lfG${i}Mobile" class="auto-prefix-mobile"></div>
        <div class="form-group loan-form-guarantor-address"><label>સરનામું</label><input type="text" id="lfG${i}Address"></div>
      </div>
    </div>`;
  }
  html += `<button type="button" class="btn btn-sm loan-form-guarantor-add" data-aym-click="95ce816a"><i class="fas fa-plus"></i> જામીનદાર ઉમેરો</button>`;
  wrap.innerHTML = html;
  updateLoanFormGuarantorDatalist();
  renderAvailableGuarantorsView();
};
LedgerFeatures.guarantors.addLoanFormGuarantorSlot = function () {
  if (!canFillLoanForm()) return;
  const current = [];
  for (let i = 1; i <= loanFormGuarantorCount; i++) {
    const n = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG'+i+'Name'))==null?void 0:_document$getElementB.value;})() || '';
    const m = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG'+i+'Mobile'))==null?void 0:_document$getElementB.value;})() || '';
    const a = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG'+i+'Address'))==null?void 0:_document$getElementB.value;})() || '';
    current.push({
      name: n,
      mobile: m,
      address: a
    });
  }
  current.push({
    name: '',
    mobile: '',
    address: ''
  });
  loanFormGuarantorCount = current.length;
  const wrap = document.getElementById('lfGuarantorSlots');
  const c = current.length;
  let html = '';
  for (let i = 1; i <= c; i++) {
    const g = current[i - 1];
    const canRemove = c > 1;
    html += `<div class="loan-form-guarantor-card">
      <div class="loan-form-guarantor-title">
        <i class="fas fa-user-shield loan-form-guarantor-title-icon"></i> જામીનદાર નં. ${i}
        ${canRemove ? `<button type="button" class="btn btn-xs loan-form-guarantor-remove" data-aym-click="b0799ed7" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}" title="દૂર કરો"><i class="fas fa-times-circle"></i></button>` : ''}
      </div>
      <div class="loan-info-grid">
        <div class="form-group"><label>નામ *</label><input type="text" id="lfG${i}Name" list="loanFormGuarantorList" value="${esc(g.name)}" data-aym-input="ca8d6cd7" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}"></div>
        <div class="form-group"><label>મો.નંબર</label><input type="text" id="lfG${i}Mobile" class="auto-prefix-mobile" value="${esc(g.mobile)}"></div>
        <div class="form-group loan-form-guarantor-address"><label>સરનામું</label><input type="text" id="lfG${i}Address" value="${esc(g.address)}"></div>
      </div>
    </div>`;
  }
  html += `<button type="button" class="btn btn-sm loan-form-guarantor-add" data-aym-click="95ce816a"><i class="fas fa-plus"></i> જામીનદાર ઉમેરો</button>`;
  wrap.innerHTML = html;
  updateLoanFormGuarantorDatalist();
  updateLoanDeclaration();
  setTimeout(() => (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG'+c+'Name'))==null?void 0:_document$getElementB.focus();})(), 80);
  showToast('➕ જામીનદાર ઉમેર્યો (કુલ ' + c + ')');
};
LedgerFeatures.guarantors.removeLoanFormGuarantorSlot = function (idx) {
  if (!canFillLoanForm()) return;
  if (loanFormGuarantorCount <= 1) return showToast('⚠️ ઓછામાં ઓછો 1 જામીનદાર જરૂરી');
  if (!confirm('જામીનદાર નં. ' + idx + ' દૂર કરવો?')) return;
  const current = [];
  for (let i = 1; i <= loanFormGuarantorCount; i++) {
    if (i === idx) continue;
    const n = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG'+i+'Name'))==null?void 0:_document$getElementB.value;})() || '';
    const m = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG'+i+'Mobile'))==null?void 0:_document$getElementB.value;})() || '';
    const a = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('lfG'+i+'Address'))==null?void 0:_document$getElementB.value;})() || '';
    current.push({
      name: n,
      mobile: m,
      address: a
    });
  }
  loanFormGuarantorCount = current.length;
  const wrap = document.getElementById('lfGuarantorSlots');
  const c = current.length;
  let html = '';
  for (let i = 1; i <= c; i++) {
    const g = current[i - 1];
    const canRemove = c > 1;
    html += `<div class="loan-form-guarantor-card">
      <div class="loan-form-guarantor-title">
        <i class="fas fa-user-shield loan-form-guarantor-title-icon"></i> જામીનદાર નં. ${i}
        ${canRemove ? `<button type="button" class="btn btn-xs loan-form-guarantor-remove" data-aym-click="b0799ed7" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}" title="દૂર કરો"><i class="fas fa-times-circle"></i></button>` : ''}
      </div>
      <div class="loan-info-grid">
        <div class="form-group"><label>નામ *</label><input type="text" id="lfG${i}Name" list="loanFormGuarantorList" value="${esc(g.name)}" data-aym-input="ca8d6cd7" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}"></div>
        <div class="form-group"><label>મો.નંબર</label><input type="text" id="lfG${i}Mobile" class="auto-prefix-mobile" value="${esc(g.mobile)}"></div>
        <div class="form-group loan-form-guarantor-address"><label>સરનામું</label><input type="text" id="lfG${i}Address" value="${esc(g.address)}"></div>
      </div>
    </div>`;
  }
  html += `<button type="button" class="btn btn-sm loan-form-guarantor-add" data-aym-click="95ce816a"><i class="fas fa-plus"></i> જામીનદાર ઉમેરો</button>`;
  wrap.innerHTML = html;
  updateLoanFormGuarantorDatalist();
  updateLoanDeclaration();
  showToast('🗑️ દૂર કર્યો');
};
LedgerFeatures.guarantors.guarantorDatalistRows = function (opts) {
  const o = opts || {};
  const pool = typeof LedgerFeatures.guarantors.getGuarantorPool === 'function' ? LedgerFeatures.guarantors.getGuarantorPool() : [];
  const borrowerId = o.borrowerId || null;
  const keyName = typeof LedgerFeatures.guarantors.guarantorNameKey === 'function'
    ? LedgerFeatures.guarantors.guarantorNameKey : v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toLowerCase();
  const borrowerName = keyName(o.borrowerName);
  const selectedIds = Array.isArray(o.selectedIds) ? o.selectedIds.map(String) : [];
  const selectedNames = (o.selectedNames || []).map(keyName).filter(Boolean);
  return pool.filter(r => {
    const lower = keyName(r.name);
    if (borrowerId && String(r.id) === String(borrowerId)) return false;
    if (borrowerName && lower === borrowerName) return false;
    if (selectedIds.length && selectedIds.indexOf(String(r.id)) >= 0) return false;
    if (selectedNames.length && selectedNames.indexOf(lower) >= 0) return false;
    if (r.source === 'local') return isPartyAvailableAsGuarantor(r.id, o.loanRecordId || null, null, borrowerId).available;
    return !!r.available;
  });
};
LedgerFeatures.guarantors.updateLoanFormGuarantorDatalist = function () {
  let dl = document.getElementById('loanFormGuarantorList');
  if (!dl) {
    dl = document.createElement('datalist');
    dl.id = 'loanFormGuarantorList';
    document.body.appendChild(dl);
  }
  const borrowerParty = editingLoanForm ? findParty(editingLoanForm.borrowerName) : null;
  const borrowerId = borrowerParty ? borrowerParty.id : null;
  const loanRecordId = editingLoanForm==null?void 0:editingLoanForm.moduleRecordId || null;
  const alreadySelected = getSelectedLoanFormGuarantorIds();
  const chosenNames = [];
  for (let i = 0; document.getElementById('lfG' + i + 'Name'); i++) {
    const v = (document.getElementById('lfG' + i + 'Name').value || '').trim();
    if (v) chosenNames.push(v);
  }
  dl.innerHTML = LedgerFeatures.guarantors.guarantorDatalistRows({
    borrowerId,
    borrowerName: editingLoanForm ? editingLoanForm.borrowerName : '',
    loanRecordId,
    selectedIds: Array.from(alreadySelected || []),
    selectedNames: chosenNames
  }).map(r => `<option value="${esc(r.name)}">${esc(r.name)}${r.mobile ? ' · ' + esc(r.mobile) : ''}${r.partial ? ' · 50%+ paid' : ''}</option>`).join('');
};
LedgerFeatures.guarantors.nextGuarantorChangeComNo = function () {
  const nums = guarantorChangeForms.map(f => parseInt(String(f.comNo).replace(/\D/g, '')) || 0);
  const max = nums.length ? Math.max(...nums) : 0;
  return 'AYM-GC-' + String(max + 1).padStart(4, '0');
};
LedgerFeatures.guarantors.getActiveLoanRecordsForGc = function () {
  let list = moduleRecords.filter(r => Number(r.totalInstallments) > 0 && getRecordTotalDue(r) > 0.005);
  if (isParty() || isViewer()) {
    const pid = getCurrentPartyId();
    if (pid) list = list.filter(r => r.partyId === pid);else list = [];
  }
  return list;
};
LedgerFeatures.guarantors.renderGcLoanOptions = function (selectedId) {
  const sel = document.getElementById('gcLoanSelect');
  if (!sel) return;
  const loans = getActiveLoanRecordsForGc();
  if (!loans.length) {
    sel.innerHTML = '<option value="">-- કોઈ ચાલુ લોન નથી --</option>';
    return;
  }
  sel.innerHTML = '<option value="">-- લોન પસંદ કરો --</option>' + loans.map(r => {
    const p = getParty(r.partyId);
    if (!p || !isValidPartyName(p.name)) return '';
    return `<option value="${esc(r.id)}" ${r.id === selectedId ? 'selected' : ''}>${esc(p.name)} · ${fmtDate(getRecordLoanDate(r))}</option>`;
  }).filter(Boolean).join('');
};
LedgerFeatures.guarantors.isPartyAvailableAsGuarantor = function (partyId, excludeRecordId, excludeSlotIdx, borrowerPartyId, selectedOverride) {
  if (!partyId) return {
    available: false,
    reason: 'Party not selected',
    partial: false
  };
  const party = getParty(partyId);
  if (!party || !isValidPartyName(party.name)) return {
    available: false,
    partial: false,
    reason: '❌ Invalid name'
  };
  if (borrowerPartyId && party.id === borrowerPartyId) return {
    available: false,
    partial: false,
    reason: '🏦 Loan borrower (self)'
  };
  const gcEditorView = document.getElementById('gcEditorView');
  const inGcForm = !selectedOverride && gcEditorView && !gcEditorView.classList.contains('is-hidden');
  const applicantName = inGcForm ? ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcApplicantName'))==null?void 0:_document$getElementB.value;})() || '').trim().toLowerCase() : '';
  if (applicantName && party.name.trim().toLowerCase() === applicantName) {
    return {
      available: false,
      partial: false,
      reason: '🏦 Loan borrower (self)'
    };
  }
  const currentLoanRecordId = excludeRecordId || (inGcForm ? (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcLoanSelect'))==null?void 0:_document$getElementB.value;})() : null);
  if (currentLoanRecordId) {
    const lf = loanForms.find(f => f.moduleRecordId === currentLoanRecordId);
    if (lf && Array.isArray(lf.guarantors)) {
      for (const g of lf.guarantors) {
        if (g && g.name) {
          const gp = findParty(g.name);
          if (gp && gp.id === partyId) return {
            available: false,
            partial: false,
            reason: '⚙️ Already a guarantor for this loan'
          };
        }
      }
    }
  }
  const ownActiveLoans = moduleRecords.filter(r => r.partyId === partyId && r.id !== excludeRecordId && Number(r.totalInstallments) > 0 && getRecordTotalDue(r) > 0.005);
  if (ownActiveLoans.length > 0) return {
    available: false,
    partial: false,
    reason: '❌ Has an active loan'
  };
  const roles = getPartyGuarantorRoles(partyId);
  const activeRoles = [];
  for (const role of roles) {
    const rec = role.record;
    if (!rec) continue;
    if (getRecordTotalDue(rec) <= 0.005) continue;
    const paid = getRecordPrincipalPaid(rec);
    const amount = parseFloat(rec.amount) || 0;
    const halfPaid = amount > 0 && paid >= amount / 2;
    activeRoles.push({
      role,
      rec,
      halfPaid
    });
  }
  if (activeRoles.length === 0) {
    const selectedIds = selectedOverride || getSelectedNewGuarantorIds(excludeSlotIdx);
    if (selectedIds.has(partyId)) return {
      available: false,
      partial: false,
      reason: '⚠️ Already selected'
    };
    return {
      available: true,
      reason: '✅ Can be a guarantor',
      partial: false
    };
  }
  const under50 = activeRoles.find(r => !r.halfPaid);
  if (under50) return {
    available: false,
    partial: false,
    reason: '❌ Guarantor on active loan (<50% paid)'
  };
  const selectedIds = selectedOverride || getSelectedNewGuarantorIds(excludeSlotIdx);
  for (const ar of activeRoles) {
    const coNames = (ar.role.loanForm.guarantors || []).map(g => g && g.name).filter(Boolean);
    for (const cn of coNames) {
      const cp = findParty(cn);
      if (cp && cp.id !== partyId && selectedIds.has(cp.id)) {
        return {
          available: false,
          partial: true,
          reason: '⚠️ Another guarantor of this loan already selected'
        };
      }
    }
  }
  return {
    available: true,
    partial: true,
    recordId: activeRoles[0].rec.id,
    reason: '⚠️ Guarantor on a 50%+ paid loan (valid as one guarantor)'
  };
};
LedgerFeatures.guarantors.showGcPartialLoanInfo = function (recordId) {
  const rec = moduleRecords.find(r => r.id === recordId);
  if (!rec) return;
  const paid = getRecordPrincipalPaid(rec);
  const amount = parseFloat(rec.amount) || 0;
  const pct = amount > 0 ? (paid / amount * 100).toFixed(1) : '0';
  showToast(`📊 લોન ₹${fmtAmt(amount)} · ભરેલ ₹${fmtAmt(paid)} (${pct}%)`);
};
LedgerFeatures.guarantors.getAvailableGuarantorDatalistHTML = function () {
  const recId = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcLoanSelect'))==null?void 0:_document$getElementB.value;})() || null;
  const rec = recId ? moduleRecords.find(r => r.id === recId) : null;
  const borrowerId = rec ? rec.partyId : null;
  const applicantName = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcApplicantName'))==null?void 0:_document$getElementB.value;})() || '').trim();
  const selectedIds = getSelectedNewGuarantorIds(null);
  const chosenNames = [];
  for (let i = 1; document.getElementById('gcNewG' + i + 'Name'); i++) {
    const v = (document.getElementById('gcNewG' + i + 'Name').value || '').trim();
    if (v) chosenNames.push(v);
  }
  return LedgerFeatures.guarantors.guarantorDatalistRows({
    borrowerId,
    borrowerName: applicantName,
    loanRecordId: recId,
    selectedIds: Array.from(selectedIds || []),
    selectedNames: chosenNames
  }).map(r => `<option value="${esc(r.name)}">${esc(r.name)}${r.mobile ? ' · ' + esc(r.mobile) : ''}${r.partial ? ' · 50%+ paid' : ''}</option>`).join('');
};
LedgerFeatures.guarantors.updateGcAvailablePartyDatalist = function () {
  let dl = document.getElementById('gcAvailablePartyList');
  if (!dl) {
    dl = document.createElement('datalist');
    dl.id = 'gcAvailablePartyList';
    document.body.appendChild(dl);
  }
  dl.innerHTML = getAvailableGuarantorDatalistHTML();
};
LedgerFeatures.guarantors.syncGcNewGuarantorsCount = function () {
  if (!editingGcForm) return;
  const replaceCount = (editingGcForm.oldGuarantors || []).filter(g => g.replace).length;
  const arr = editingGcForm.newGuarantors || [];
  while (arr.length < replaceCount) arr.push({
    name: '',
    address: '',
    mobile: ''
  });
  while (arr.length > replaceCount) arr.pop();
  editingGcForm.newGuarantors = arr;
};
LedgerFeatures.guarantors.onGcReplaceToggle = function (idx) {
  if (!editingGcForm) return;
  if ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcEditorView'))==null?void 0:_document$getElementB.dataset.readonly;})() === '1') return;
  collectGcGuarantorsFromUI();
  syncGcNewGuarantorsCount();
  renderGcGuarantorSlots();
  updateGcReplaceSummary();
  const cnt = (editingGcForm.newGuarantors || []).length;
  if (cnt > 0) showToast('➕ ' + cnt + ' નવા જામીન સ્લોટ તૈયાર');
};
LedgerFeatures.guarantors.updateGcReplaceSummary = function () {
  const summary = document.getElementById('gcReplaceSummary');
  if (!summary) return;
  const checked = [];
  let i = 1;
  while (document.getElementById('gcOldG' + i + 'Replace')) {
    const cb = document.getElementById('gcOldG' + i + 'Replace');
    if (cb.checked) checked.push(`નં. ${i}`);
    const box = cb.closest('.gc-guarantor-box');
    if (box) box.classList.toggle('gc-replace-marked', cb.checked);
    i++;
  }
  if (checked.length === 0) {
    summary.textContent = '⚠️ કોઈ જામીન પસંદ નથી';
    summary.classList.add('gc-replace-summary--none');
    summary.classList.remove('gc-replace-summary--selected');
  } else {
    summary.textContent = `🔄 બદલવાના: ${checked.join(', ')}`;
    summary.classList.remove('gc-replace-summary--none');
    summary.classList.add('gc-replace-summary--selected');
  }
};
LedgerFeatures.guarantors.renderGcGuarantorSlots = function () {
  const oldWrap = document.getElementById('gcOldGuarantorSlots');
  const newWrap = document.getElementById('gcNewGuarantorSlots');
  if (!oldWrap || !newWrap) return;
  const ro = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcEditorView'))==null?void 0:_document$getElementB.dataset.readonly;})() === '1';
  const oldArr = editingGcForm==null?void 0:editingGcForm.oldGuarantors || [];
  const newArr = editingGcForm==null?void 0:editingGcForm.newGuarantors || [];
  const replacedNums = oldArr.map((og, oi) => og.replace ? oi + 1 : null).filter(x => x !== null);
  const renderOne = (arr, prefix, type) => {
    return arr.map((g, idx) => {
      const i = idx + 1;
      const canRemove = type === 'old' && arr.length > 0 && !ro;
      const listAttr = type === 'new' ? 'gcAvailablePartyList' : 'partyList';
      const numLabel = type === 'new' ? replacedNums[idx] || i : i;
      return `<div class="gc-guarantor-box ${type ==='old' ? 'gc-old-box' : 'gc-new-box'}${type === 'old' && g.replace ? ' gc-replace-marked' : ''}" data-gc-type="${type}" data-gc-idx="${i}">
        <div class="gc-guarantor-title">
          <i class="fas ${type ==='old' ? 'fa-user-shield' : 'fa-user-check'}${type === 'new' ? ' gc-guarantor-title-icon--new' : ''}"></i>
          ${type === 'old' ? 'જૂના' : 'નવા'} જામીન નં. ${numLabel}${type === 'new' && replacedNums[idx] && replacedNums[idx] !== i ? ` <span class="gc-guarantor-replaced-number">(જૂના નં. ${replacedNums[idx]} ના બદલે)</span>` : ''}
          ${type === 'old' ? `<label class="gc-replace-label">
            <input type="checkbox" class="gc-replace-checkbox" id="gcOldG${i}Replace" ${g.replace ? 'checked' : ''} ${ro ? 'disabled' : ''} data-aym-change="7474955d" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}">
 આ જામીન બદલવાના
          </label>` : ''}
          ${canRemove ? `<button type="button" class="gc-guarantor-remove gc-guarantor-remove--${type}" data-aym-click="1b280f78" data-aym-args="${encodeURIComponent(JSON.stringify([type, i]))}" title="દૂર કરો"><i class="fas fa-times-circle"></i></button>` : ''}
        </div>
        <div class="form-group"><label>નામ${type === 'new' ? ' *' : ''}</label>
          <input type="text" id="${prefix}${i}Name" list="${listAttr}" value="${esc(g.name || '')}"
            ${type === 'new' ? `data-aym-input="02eaf7ae" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}"` : ''} ${ro ? 'disabled' : ''}>
        </div>
        <div class="form-group"><label>સરનામું</label>
          <input type="text" id="${prefix}${i}Address" value="${esc(g.address || '')}" ${ro ? 'disabled' : ''}>
        </div>
        <div class="form-group"><label>મો.નંબર</label>
          <input type="text" id="${prefix}${i}Mobile" class="auto-prefix-mobile" value="${esc(g.mobile || '')}" ${ro ? 'disabled' : ''}>
        </div>
        ${type === 'new' ? `<div class="gc-new-guarantor-signature" aria-label="નવા જામીનદારની સહી માટે"><span class="gc-new-guarantor-signature__line" aria-hidden="true"></span><span class="gc-new-guarantor-signature__label">નવા જામીનદારની સહી</span></div><div id="${prefix}${i}Status" class="gc-new-slot-status"></div>` : ''}
      </div>`;
    }).join('');
  };
  oldWrap.innerHTML = oldArr.length ? renderOne(oldArr, 'gcOldG', 'old') : '<p class="gc-slots-empty gc-slots-empty--old">કોઈ જૂના જામીન નથી — "ઉમેરો" દબાવો</p>';
  if (newArr.length === 0) {
    newWrap.innerHTML = '<p class="gc-slots-empty gc-slots-empty--new"><i class="fas fa-info-circle"></i> પહેલા ઉપરના જૂના જામીનમાં <b>"આ જામીન બદલવાના"</b> ☑ કરો<br>— પછી તે નંબર માટે નવા જામીનદારની વિગત ભરો</p>';
  } else {
    newWrap.innerHTML = renderOne(newArr, 'gcNewG', 'new');
  }
  updateGcAvailablePartyDatalist();
  newArr.forEach((_, idx) => {
    try {
      onGcNewGuarantorInput(idx + 1, true);
    } catch (_) {}
  });
  if (typeof updateGcReplaceSummary === 'function') updateGcReplaceSummary();
};
LedgerFeatures.guarantors.addGcGuarantor = function (type) {
  if ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcEditorView'))==null?void 0:_document$getElementB.dataset.readonly;})() === '1') return;
  if (!editingGcForm) return;
  if (type === 'new') {
    showToast('⚠️ નવા જામીન જૂના જામીન ☑ કરવાથી ઓટો ઉમેરાય છે');
    return;
  }
  collectGcGuarantorsFromUI();
  const arr = editingGcForm.oldGuarantors;
  arr.push({
    name: '',
    address: '',
    mobile: '',
    replace: false
  });
  renderGcGuarantorSlots();
  setTimeout(() => {
    (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcOldG'+arr.length+'Name'))==null?void 0:_document$getElementB.focus();})();
  }, 80);
  showToast(`➕ જૂના જામીન ઉમેર્યા (કુલ ${arr.length})`);
};
LedgerFeatures.guarantors.removeGcGuarantor = function (type, idx) {
  if ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcEditorView'))==null?void 0:_document$getElementB.dataset.readonly;})() === '1') return;
  if (!editingGcForm) return;
  if (type === 'new') return;
  collectGcGuarantorsFromUI();
  const arr = editingGcForm.oldGuarantors;
  if (arr.length <= 0) return showToast('⚠️ ઓછામાં ઓછા 0 જામીન રાખવા પડશે');
  if (!confirm(`જૂના જામીન નં. ${idx} દૂર કરવા?`)) return;
  arr.splice(idx - 1, 1);
  syncGcNewGuarantorsCount();
  renderGcGuarantorSlots();
  showToast('🗑️ દૂર કર્યું');
};
LedgerFeatures.guarantors.collectGcGuarantorsFromUI = function () {
  if (!editingGcForm) return;
  const oldArr = [];
  const newArr = [];
  let i = 1;
  while (document.getElementById('gcOldG' + i + 'Name')) {
    oldArr.push({
      name: document.getElementById('gcOldG' + i + 'Name').value || '',
      address: (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcOldG'+i+'Address'))==null?void 0:_document$getElementB.value;})() || '',
      mobile: (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcOldG'+i+'Mobile'))==null?void 0:_document$getElementB.value;})() || '',
      replace: !!(()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcOldG'+i+'Replace'))==null?void 0:_document$getElementB.checked;})()
    });
    i++;
  }
  i = 1;
  while (document.getElementById('gcNewG' + i + 'Name')) {
    newArr.push({
      name: document.getElementById('gcNewG' + i + 'Name').value || '',
      address: (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcNewG'+i+'Address'))==null?void 0:_document$getElementB.value;})() || '',
      mobile: (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcNewG'+i+'Mobile'))==null?void 0:_document$getElementB.value;})() || ''
    });
    i++;
  }
  editingGcForm.oldGuarantors = oldArr;
  editingGcForm.newGuarantors = newArr;
};
/* ---- Guarantor pool -------------------------------------------------------
   An Admin/Local device evaluates the whole party list. A Cloud Party device
   only ever holds their own record, so the rest of the pool comes from the
   Admin's privacy-safe `guarantorDirectory` projection. The two sources are
   merged by name, and the local evaluation always wins when both know a name.
   ------------------------------------------------------------------------ */
/* Names link a party row to a guarantor entry, so both sides are compared after
   collapsing repeated spaces — 'Suresh  Shah' and 'Suresh Shah' are one person. */
LedgerFeatures.guarantors.guarantorNameKey = function (v) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toLowerCase();
};
LedgerFeatures.guarantors.getGuarantorPool = function () {
  const nameKey = typeof LedgerFeatures.guarantors.guarantorNameKey === 'function'
    ? LedgerFeatures.guarantors.guarantorNameKey
    : v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toLowerCase();
  const local = (typeof parties !== 'undefined' && Array.isArray(parties) ? parties : []).filter(p => isValidPartyForList(p));
  const rows = [];
  const byName = new Map();
  local.forEach(p => byName.set(nameKey(p.name), p));
  local.forEach(p => {
    const check = isPartyAvailableAsGuarantor(p.id, null, null, null);
    rows.push({
      id: p.id,
      name: String(p.name).trim(),
      mobile: p.mobile || '',
      available: !!check.available,
      partial: !!check.available && !!check.partial,
      reason: check.reason || '',
      hasActiveLoan: /active loan/i.test(String(check.reason || '')),
      guaranteeCount: Number((check.guaranteeCount || 0)),
      source: 'local'
    });
  });
  const dir = window.aymGuarantorDirectory;
  if (dir && typeof dir === 'object' && !Array.isArray(dir)) {
    Object.keys(dir).forEach(key => {
      const d = dir[key] || {};
      const name = String(d.name || key || '').trim();
      if (!name) return;
      const lower = nameKey(name);
      const own = byName.get(lower);
      if (own) {
        const row = rows.find(r => r.id === own.id);
        if (row) {
          row.directory = d;
          const why = String(row.reason || '');
          /* Only reasons that come from the Admin's own editing context may be
             relaxed here: which form is open, who is already picked in it. A real
             blocker (an active loan, an invalid name, the borrower themself) is
             never overridden, or the Party list would offer an ineligible name. */
          if (!row.available && d && d.available
              && !/active loan|invalid name|borrower/i.test(why)
              && /already (a )?selected|already a guarantor|open form|draft|pending/i.test(why)) {
            row.available = true;
            row.partial = !!d.partial;
            row.reason = d.partial ? '⚠️ Guarantor on a 50%+ paid loan (valid as one guarantor)' : '✅ Can be a guarantor';
          }
        }
        return;
      }
      const available = !!d.available;
      const reason = available ? (d.partial ? '⚠️ Guarantor on a 50%+ paid loan (valid as one guarantor)' : '✅ Can be a guarantor') : (d.hasActiveLoan ? '❌ Has an active loan' : '❌ Guarantor on active loan (<50% paid)');
      rows.push({
        id: d.id || 'directory:' + lower,
        name,
        mobile: '',
        available,
        partial: available && !!d.partial,
        reason,
        hasActiveLoan: !!d.hasActiveLoan,
        guaranteeCount: Number(d.guaranteeCount || 0),
        source: 'directory'
      });
    });
  }
  rows.sort((a, b) => String(a.name).localeCompare(String(b.name), 'gu'));
  return rows;
};
LedgerFeatures.guarantors.isLoanFormGuarantorSelectable = function (item) {
  if (!canFillLoanForm() || item.source !== 'local' || !item.available) return false;
  const party = findParty(item.name);
  if (!party || String(party.id) !== String(item.id)) return false;
  if (!editingLoanForm) {
    const borrowerId = (isParty() || isViewer()) ? getCurrentPartyId() : null;
    return isPartyAvailableAsGuarantor(party.id, null, null, borrowerId, new Set()).available;
  }
  const firstSlot = document.getElementById('lfG1Name');
  if (!firstSlot || firstSlot.disabled) return false;
  const borrowerParty = findParty(editingLoanForm.borrowerName);
  const selectedIds = getSelectedLoanFormGuarantorIds();
  return isPartyAvailableAsGuarantor(
    party.id,
    editingLoanForm.moduleRecordId || null,
    null,
    borrowerParty ? borrowerParty.id : null,
    selectedIds
  ).available;
};
LedgerFeatures.guarantors.renderAvailableGuarantorsView = function () {
  const results = document.getElementById('availGcResults');
  if (!results) return;
  const pool = LedgerFeatures.guarantors.getGuarantorPool();
  const q = String(window.__aymAvailGcQuery || '').trim().toLowerCase();
  const mode = window.__aymAvailGcFilter || 'all';
  const matches = r => !q || String(r.name).toLowerCase().indexOf(q) >= 0 || String(r.mobile || '').indexOf(q) >= 0;
  const shown = pool.filter(matches);
  const of = test => shown.filter(test);
  const avail = mode === 'all' || mode === 'avail' ? of(r => r.available && !r.partial) : [];
  const partial = mode === 'all' || mode === 'partial' ? of(r => r.available && r.partial) : [];
  const unavail = mode === 'all' || mode === 'unavail' ? of(r => !r.available) : [];
  const counts = {
    all: shown.length,
    avail: of(r => r.available && !r.partial).length,
    partial: of(r => r.available && r.partial).length,
    unavail: of(r => !r.available).length
  };
  const chip = (value, label) => `<button type="button" class="badge avail-gc-filter-chip avail-gc-filter-chip--${value}${mode === value ? ' is-active' : ''}" data-avail-filter="${value}">${label} (${counts[value] || 0})</button>`;
  const chipsHtml = `${chip('all','બધા')}${chip('avail','ઉપલબ્ધ')}${chip('partial','આંશિક')}${chip('unavail','અનુપલબ્ધ')}`;
  const availRow = item => `
    <div class="avail-gc-available-row">
      <span class="avail-gc-available-info">
        <i class="fas fa-check-circle avail-gc-available-icon${item.partial ? ' avail-gc-available-icon--partial' : ''}"></i>
        <strong class="avail-gc-party-name">${esc(item.name)}</strong>
        ${item.mobile ? `<span class="avail-gc-available-mobile"> · ${esc(item.mobile)}</span>` : ''}
        ${item.guaranteeCount ? `<span class="avail-gc-guarantee-count"> · ${item.guaranteeCount} જામીનદારી</span>` : ''}
      </span>
      ${item.partial ? `<span class="badge avail-gc-partial-badge">50%+ Paid</span>` : `<span class="badge badge-income avail-gc-available-badge">✓ Available</span>`}
      ${LedgerFeatures.guarantors.isLoanFormGuarantorSelectable(item) ? `<button type="button" class="avail-gc-select-button" data-avail-select-party="${esc(item.id)}" aria-label="${esc(item.name)} ને ફોર્મમાં ઉમેરો">ફોર્મમાં ઉમેરો</button>` : ''}
    </div>`;
  const unavailRow = item => `
    <div class="avail-gc-unavailable-row">
      <span class="avail-gc-unavailable-name"><i class="fas fa-times-circle avail-gc-unavailable-icon"></i> <strong class="avail-gc-party-name">${esc(item.name)}</strong>${item.mobile ? ` <span class="avail-gc-unavailable-mobile">· ${esc(item.mobile)}</span>` : ''}</span>
      <span class="avail-gc-reason">${esc(item.reason)}</span>
    </div>`;
  const emptyNote = '<p class="avail-gc-empty-note">No fully available parties</p>';
  const emptyAny = `<p class="avail-gc-empty-any">${q ? 'શોધ સાથે કોઈ સભ્ય મળ્યો નથી.' : (window.aymPartyReadOnlyCloud ? 'જામીનદાર યાદી અત્યારે ઉપલબ્ધ નથી — એડમિન એક વાર Sync કરે પછી દેખાશે.' : 'હજી કોઈ પાર્ટી ઉમેરાઈ નથી.')}</p>`;
  const bodyHtml = (!pool.length || !shown.length) ? emptyAny : `
    ${mode === 'all' || mode === 'avail' ? `<div class="avail-gc-section avail-gc-section--available">
      <div class="avail-gc-section-heading avail-gc-section-heading--available">
        <i class="fas fa-user-check"></i> ✅ Available Guarantors (${counts.avail})
      </div>
      <div class="avail-gc-list-scroll">
        ${avail.length ? avail.map(availRow).join('') : emptyNote}
      </div>
    </div>` : ''}

    ${(counts.partial ? mode === 'all' || mode === 'partial' : false) ? `
    <div class="avail-gc-section avail-gc-section--partial">
      <div class="avail-gc-section-heading avail-gc-section-heading--partial">
        <i class="fas fa-exclamation-triangle"></i> ⚠️ Partially Available — 50%+ paid loan guarantor (${counts.partial})
      </div>
      <p class="avail-gc-partial-help">Only ONE guarantor from the same loan can be selected</p>
      <div class="avail-gc-list-scroll avail-gc-list-scroll--partial">${partial.map(availRow).join('')}</div>
    </div>` : ''}

    ${mode === 'all' || mode === 'unavail' ? `<div class="avail-gc-section avail-gc-section--unavailable">
      <div class="avail-gc-section-heading avail-gc-section-heading--unavailable">
        <i class="fas fa-user-times"></i> 🚫 Not Available (${counts.unavail})
      </div>
      <div class="avail-gc-list-scroll">
        ${unavail.length ? unavail.map(unavailRow).join('') : '<p class="avail-gc-empty-note">All parties available</p>'}
      </div>
    </div>` : ''}`;
  let chipsWrap = results.querySelector('#availGcChips');
  let bodyWrap = results.querySelector('#availGcBody');
  let searchEl = results.querySelector('#availGcSearch');
  if (!chipsWrap || !bodyWrap || !searchEl) {
    results.innerHTML = `
      <div id="availGcToolbar" class="avail-gc-toolbar">
        <input type="search" id="availGcSearch" class="avail-gc-search" value="${esc(window.__aymAvailGcQuery || '')}" placeholder="🔍 નામ / મોબાઇલ શોધો" aria-label="જામીનદાર શોધો">
        <div id="availGcChips" class="avail-gc-chips">${chipsHtml}</div>
      </div>
      <div id="availGcBody">${bodyHtml}</div>`;
  } else {
    const desired = window.__aymAvailGcQuery || '';
    if (document.activeElement !== searchEl && searchEl.value !== desired) searchEl.value = desired;
    chipsWrap.innerHTML = chipsHtml;
    bodyWrap.innerHTML = bodyHtml;
  }
  if (!results.dataset.availBound) {
    results.dataset.availBound = '1';
    results.addEventListener('input', e => {
      const el = e.target;
      if (!el || el.id !== 'availGcSearch') return;
      window.__aymAvailGcQuery = el.value || '';
      renderAvailableGuarantorsView();
    });
    results.addEventListener('click', e => {
      const add = e.target && e.target.closest ? e.target.closest('[data-avail-select-party]') : null;
      if (add) {
        e.preventDefault();
        const id = add.getAttribute('data-avail-select-party') || '';
        let currentPool = LedgerFeatures.guarantors.getGuarantorPool();
        let item = currentPool.find(row => row.source === 'local' && String(row.id) === id);
        if (!item || !LedgerFeatures.guarantors.isLoanFormGuarantorSelectable(item) || !canFillLoanForm()) {
          renderAvailableGuarantorsView();
          return showToast('⚠️ આ જામીનદાર હાલ પસંદ કરી શકાતો નથી');
        }
        const resumeForm = !!(editingLoanForm && window.__aymResumeLoanFormFromAvailable === editingLoanForm);
        if (!resumeForm) {
          switchView('loanForm');
          startNewLoanForm();
          currentPool = LedgerFeatures.guarantors.getGuarantorPool();
          item = currentPool.find(row => row.source === 'local' && String(row.id) === id);
        }
        if (!editingLoanForm || !item || !LedgerFeatures.guarantors.isLoanFormGuarantorSelectable(item)) {
          if (resumeForm) switchView('loanForm');
          renderAvailableGuarantorsView();
          return showToast('⚠️ આ જામીનદાર હાલ પસંદ કરી શકાતો નથી');
        }
        let slot = 0;
        for (let i = 1; i <= loanFormGuarantorCount; i++) {
          const field = document.getElementById('lfG' + i + 'Name');
          if (field && !String(field.value || '').trim()) { slot = i; break; }
        }
        if (!slot) {
          addLoanFormGuarantorSlot();
          slot = loanFormGuarantorCount;
        }
        const field = document.getElementById('lfG' + slot + 'Name');
        if (!field) return;
        field.value = item.name;
        onGuarantorNameInput(slot);
        if (field.classList.contains('guarantor-name-conflict')) {
          if (resumeForm) switchView('loanForm');
          return;
        }
        updateLoanDeclaration();
        updateLoanFormGuarantorDatalist();
        if (resumeForm) switchView('loanForm');
        renderAvailableGuarantorsView();
        try { field.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) {}
        showToast('✅ ' + item.name + ' ફોર્મમાં ઉમેર્યા');
        return;
      }
      const btn = e.target && e.target.closest ? e.target.closest('[data-avail-filter]') : null;
      if (!btn) return;
      window.__aymAvailGcFilter = btn.getAttribute('data-avail-filter') || 'all';
      renderAvailableGuarantorsView();
    });
    const borrowerInput = document.getElementById('lfBorrowerName');
    if (borrowerInput && !borrowerInput.dataset.availGuarantorBound) {
      borrowerInput.dataset.availGuarantorBound = '1';
      borrowerInput.addEventListener('input', renderAvailableGuarantorsView);
    }
  }
};

LedgerFeatures.guarantors.onGcLoanSelect = function () {
  const recId = document.getElementById('gcLoanSelect').value;
  const clearIds = ['gcApplicantName', 'gcApplicantMobile', 'gcApplicantAddress', 'gcApplicantGuardianName', 'gcApplicantGuardianMobile', 'gcApplicantOccupation', 'gcLoanDate', 'gcLoanAmount', 'gcPaidInstallments', 'gcPaidAmount', 'gcOutstanding'];
  if (!recId) {
    clearIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    updateGcStatement();
    updateGcAvailablePartyDatalist();
    return;
  }
  const rec = moduleRecords.find(r => r.id === recId);
  if (!rec || (!isAdmin() && (!getCurrentPartyId() || rec.partyId !== getCurrentPartyId()))) return;
  const p = getParty(rec.partyId);
  const profile = LedgerFeatures.loanForms.getPartyLoanProfile(p);
  const loanDate = getRecordLoanDate(rec);
  document.getElementById('gcApplicantName').value = p ? p.name : '';
  document.getElementById('gcApplicantMobile').value = profile ? profile.borrowerMobile : '';
  document.getElementById('gcApplicantAddress').value = profile ? profile.address : '';
  document.getElementById('gcApplicantGuardianName').value = profile ? profile.guardianName : '';
  document.getElementById('gcApplicantGuardianMobile').value = profile ? profile.guardianMobile : '';
  document.getElementById('gcApplicantOccupation').value = profile ? profile.occupation : '';
  document.getElementById('gcLoanDate').value = loanDate ? fmtDate(loanDate) : '';
  document.getElementById('gcLoanAmount').value = '₹' + fmtAmt(rec.amount);
  const paidPayments = (rec.payments || []).filter(pay => pay.paymentType !== 'penalty' && !isLegacyLoanPenaltyPayment(pay));
  const paidCount = paidPayments.length;
  const paidAmount = paidPayments.reduce((s, pay) => s + (parseFloat(pay.amount) || 0), 0);
  document.getElementById('gcPaidInstallments').value = paidCount + ' હપ્તા';
  document.getElementById('gcPaidAmount').value = '₹' + fmtAmt(paidAmount);
  const out = getRecordOutstanding(rec);
  const pen = calcRecordPenalty(rec);
  document.getElementById('gcOutstanding').value = '₹' + fmtAmt(out + pen.total);
  const lf = loanForms.find(f => f.moduleRecordId === rec.id);
  if (lf && Array.isArray(lf.guarantors) && lf.guarantors.length) {
    collectGcGuarantorsFromUI();
    editingGcForm.oldGuarantors = lf.guarantors.map(g => ({
      name: g.name || '',
      address: g.address || '',
      mobile: g.mobile || '',
      replace: false
    }));
    editingGcForm.newGuarantors = [];
    renderGcGuarantorSlots();
  }
  updateGcStatement();
  updateGcAvailablePartyDatalist();
};
LedgerFeatures.guarantors.onGcNewGuarantorInput = function (n, silent) {
  const nameEl = document.getElementById('gcNewG' + n + 'Name');
  const mobEl = document.getElementById('gcNewG' + n + 'Mobile');
  const addrEl = document.getElementById('gcNewG' + n + 'Address');
  const statusEl = document.getElementById('gcNewG' + n + 'Status');
  if (!nameEl || !mobEl) return;
  const name = nameEl.value.trim();
  if (!name) {
    if (statusEl) statusEl.innerHTML = '';
    return;
  }
  if (!isValidPartyName(name)) {
    if (statusEl) statusEl.innerHTML = `<span class="gc-new-guarantor-status-error">⚠️ Invalid name</span>`;
    return;
  }
  const party = findParty(name);
  if (!party && nameEl.dataset.autofilledPartyId) {
    mobEl.value = '';
    if (addrEl) addrEl.value = '';
    delete nameEl.dataset.autofilledPartyId;
  }
  if (party) {
    const profile = LedgerFeatures.loanForms.getPartyLoanProfile(party);
    mobEl.value = profile.borrowerMobile || '';
    if (addrEl) addrEl.value = profile.address || '';
    nameEl.dataset.autofilledPartyId = party.id;
    const applicantName = ((()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcApplicantName'))==null?void 0:_document$getElementB.value;})() || '').trim().toLowerCase();
    if (applicantName && name.toLowerCase() === applicantName) {
      if (statusEl) statusEl.innerHTML = `<span class="gc-new-guarantor-status-error">🏦 Loan borrower — cannot be a guarantor</span>`;
      mobEl.value = '';
      if (addrEl) addrEl.value = '';
      delete nameEl.dataset.autofilledPartyId;
      showToast('⚠️ લોન લેનાર જામીનદાર ન બની શકે');
      return;
    }
    const duplicateSlot = Array.from({
      length: 20
    }, (_, i) => i + 1).find(i => {
      if (i === n) return false;
      const otherName = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcNewG'+i+'Name'))==null?void 0:_document$getElementB.value.trim();})();
      if (!otherName) return false;
      const otherParty = findParty(otherName);
      return otherParty && otherParty.id === party.id;
    });
    if (duplicateSlot) {
      if (statusEl) statusEl.innerHTML = `<span class="gc-new-guarantor-status-error">⚠️ Already selected in slot ${duplicateSlot}</span>`;
      mobEl.value = '';
      if (addrEl) addrEl.value = '';
      delete nameEl.dataset.autofilledPartyId;
      showToast('⚠️ Already selected in slot ' + duplicateSlot);
      return;
    }
    const recId = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcLoanSelect'))==null?void 0:_document$getElementB.value;})();
    const rec = recId ? moduleRecords.find(r => r.id === recId) : null;
    const borrowerId = rec ? rec.partyId : null;
    const check = isPartyAvailableAsGuarantor(party.id, recId, n - 1, borrowerId);
    if (statusEl) {
      const tone = check.available ? check.partial ? 'partial' : 'available' : 'blocked';
      statusEl.innerHTML = `<span class="gc-new-guarantor-status-message gc-new-guarantor-status-message--${tone}">${esc(check.reason)}</span>`;
    }
    if (!check.available) {
      mobEl.value = '';
      if (addrEl) addrEl.value = '';
      delete nameEl.dataset.autofilledPartyId;
      showToast('⚠️ ' + check.reason);
      return;
    }
  } else if (statusEl) {
    statusEl.innerHTML = `<span class="gc-new-guarantor-status-new-party">New party will be created</span>`;
  }
  if (addrEl && !addrEl.value && name) {
    for (const lf of loanForms) {
      if (lf.guarantors) {
        const g = lf.guarantors.find(x => x.name && x.name.trim().toLowerCase() === name.toLowerCase());
        if (g && g.address) {
          addrEl.value = g.address;
          break;
        }
      }
    }
  }
  if (addrEl && !addrEl.value && name) {
    for (const lf of loanForms) {
      if (lf.borrowerName && lf.borrowerName.trim().toLowerCase() === name.toLowerCase() && lf.address) {
        addrEl.value = lf.address;
        break;
      }
    }
  }
  if (addrEl && !addrEl.value && name) {
    for (const p of parties) {
      if (p.name.trim().toLowerCase() === name.toLowerCase() && p.address) {
        addrEl.value = p.address;
        break;
      }
    }
  }
  if (!silent) updateGcStatement();
};
LedgerFeatures.guarantors.renderGcTermsList = function () {
  const ol = document.getElementById('gcTermsList');
  if (!ol) return;
  ol.innerHTML = GC_TERMS.length ? GC_TERMS.map(t => `<li>${esc(t)}</li>`).join('') : '<li class="loan-terms-empty">કોઈ શરત નથી.</li>';
};
LedgerFeatures.guarantors.toggleGcTerms = function (force) {
  const body = document.getElementById('gcTermsBody');
  const btn = document.getElementById('gcTermsToggleBtn');
  if (!body) return;
  const show = typeof force === 'boolean' ? force : body.classList.contains('is-hidden');
  body.classList.toggle('is-hidden', !show);
  if (btn) btn.innerHTML = show ? '<i class="fas fa-eye-slash"></i> બંધ કરો' : '<i class="fas fa-eye"></i> જુઓ';
  if (show) renderGcTermsList();
};
LedgerFeatures.guarantors.updateGcStatement = function () {
  const setTxt = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v || '................';
  };
  setTxt('gcStmtApplicant', (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcApplicantName'))==null?void 0:_document$getElementB.value;})() || '................');
  setTxt('gcStmtDate', (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcLoanDate'))==null?void 0:_document$getElementB.value;})() || '................');
  setTxt('gcStmtAmount', (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcLoanAmount'))==null?void 0:_document$getElementB.value;})() || '................');
  setTxt('gcStmtInst', (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcPaidInstallments'))==null?void 0:_document$getElementB.value;})() || '.......');
};
LedgerFeatures.guarantors.loadGcFormIntoUI = function (f) {
  const set = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.value = v == null ? '' : v;
  };
  set('gcComNo', f.comNo);
  set('gcDate', f.date);
  set('gcReason', f.reason);
  set('gcApplicantName', f.applicantName);
  set('gcLoanDate', f.loanDate ? fmtDate(f.loanDate) : '');
  set('gcLoanAmount', f.loanAmount ? '₹' + fmtAmt(f.loanAmount) : '');
  set('gcPaidInstallments', f.paidInstallments ? f.paidInstallments + ' હપ્તા' : '');
  set('gcPaidAmount', f.paidAmount ? '₹' + fmtAmt(f.paidAmount) : '');
  set('gcOutstanding', f.outstanding ? '₹' + fmtAmt(f.outstanding) : '');
  renderGcLoanOptions(f.loanRecordId);
  const selectedRecord = moduleRecords.find(r => r.id === f.loanRecordId);
  const selectedParty = selectedRecord ? getParty(selectedRecord.partyId) : null;
  const profile = LedgerFeatures.loanForms.getPartyLoanProfile(selectedParty);
  set('gcApplicantMobile', profile ? profile.borrowerMobile : '');
  set('gcApplicantAddress', profile ? profile.address : '');
  set('gcApplicantGuardianName', profile ? profile.guardianName : '');
  set('gcApplicantGuardianMobile', profile ? profile.guardianMobile : '');
  set('gcApplicantOccupation', profile ? profile.occupation : '');
  syncGcNewGuarantorsCount();
  renderGcGuarantorSlots();
  updateGcAvailablePartyDatalist();
  renderGcTermsList();
  updateGcStatement();
};
LedgerFeatures.guarantors.collectGcFormFromUI = function () {
  const get = id => (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById(id))==null?void 0:_document$getElementB.value;})() || '';
  collectGcGuarantorsFromUI();
  const f = editingGcForm ? JSON.parse(JSON.stringify(editingGcForm)) : { id: uid() };
  f.comNo = get('gcComNo');
  f.date = get('gcDate');
  f.reason = get('gcReason').trim();
  f.loanRecordId = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('gcLoanSelect'))==null?void 0:_document$getElementB.value;})() || '';
  f.applicantName = get('gcApplicantName');
  if (f.loanRecordId) {
    const rec = moduleRecords.find(r => r.id === f.loanRecordId);
    if (rec) {
      f.loanDate = getRecordLoanDate(rec);
      f.loanAmount = parseFloat(rec.amount) || 0;
      const paid = (rec.payments || []).filter(p => p.paymentType !== 'penalty' && !isLegacyLoanPenaltyPayment(p));
      f.paidInstallments = paid.length;
      f.paidAmount = paid.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
      f.outstanding = getRecordTotalDue(rec);
    }
  }
  return f;
};
LedgerFeatures.guarantors.setGcFormReadonly = function (ro) {
  const editor = document.getElementById('gcEditorView');
  if (editor) editor.dataset.readonly = ro ? '1' : '0';
  document.querySelectorAll('#gcFormPaper input, #gcFormPaper select, #gcFormPaper textarea').forEach(el => {
    el.disabled = ro;
  });
  document.querySelectorAll('#gcFormPaper button').forEach(el => {
    if (el.closest('.gc-guarantor-title') || /ઉમેરો|Add|जोड़ें/.test(el.textContent || '')) el.disabled = ro;
  });
};
LedgerFeatures.guarantors.startNewGuarantorChangeForm = function () {
  if (!canFillLoanForm()) return showToast('🔒');
  editingGcForm = {
    id: uid(),
    comNo: nextGuarantorChangeComNo(),
    date: todayStr(),
    loanRecordId: '',
    applicantName: '',
    loanDate: '',
    loanAmount: 0,
    paidInstallments: 0,
    paidAmount: 0,
    outstanding: 0,
    reason: '',
    oldGuarantors: [{
      name: '',
      address: '',
      mobile: '',
      replace: false
    }, {
      name: '',
      address: '',
      mobile: '',
      replace: false
    }],
    newGuarantors: [],
    submittedBy: currentSession.userId,
    submittedByName: currentSession.name,
    createdAt: new Date().toISOString()
  };
  document.getElementById('gcListView').classList.add('is-hidden');
  document.getElementById('gcEditorView').classList.remove('is-hidden');
  document.getElementById('gcEditorTitle').textContent = 'નવું જામીન બદલવાનું ફોર્મ';
  document.getElementById('btnGcDelete').classList.add('is-hidden');
  setGcFormReadonly(false);
  loadGcFormIntoUI(editingGcForm);
  renderGcTermsList();
  applyLogo();
  window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });
};
// Names are not identities: compare the linked record or the authenticated submitter.
function aymCanViewGcForm(f) {
  if (!currentSession || !f) return false;
  if (f.voided === true || f.voided === 'true' || f.deleted === true || f.deleted === 'true' || f.isDeleted === true || f.deletedAt || ['void','voided','deleted'].indexOf(String(f.status || '').trim().toLowerCase()) >= 0) return false;
  if (typeof aymLoanDeletedId === 'function' && (aymLoanDeletedId('gc', f.id) || aymLoanDeletedId('record', f.loanRecordId) || aymLoanDeletedId('form', f.loanFormId))) return false;
  if (isAdmin() || (window.aymPerm && (aymPerm('loan.view.all') || aymPerm('loan.approve')))) return true;
  const pid = getCurrentPartyId();
  const rec = f.loanRecordId ? moduleRecords.find(r => r.id === f.loanRecordId) : null;
  if (rec) return !!pid && rec.partyId === pid;
  return !!(currentSession.userId && f.submittedBy && f.submittedBy === currentSession.userId);
}
LedgerFeatures.guarantors.openGuarantorChangeForm = function (id) {
  const f = guarantorChangeForms.find(x => x.id === id);
  if (!f) return;
  if (!aymCanViewGcForm(f)) return showToast('🔒 આ ફોર્મ જોવાની પરવાનગી નથી');
  editingGcForm = JSON.parse(JSON.stringify(f));
  if (!Array.isArray(editingGcForm.oldGuarantors)) editingGcForm.oldGuarantors = [];
  editingGcForm.oldGuarantors = editingGcForm.oldGuarantors.map(g => ({
    name: g.name || '',
    address: g.address || '',
    mobile: g.mobile || '',
    replace: !!g.replace
  }));
  if (!Array.isArray(editingGcForm.newGuarantors)) editingGcForm.newGuarantors = [];
  const _replaceCount = editingGcForm.oldGuarantors.filter(g => g.replace).length;
  if (_replaceCount === 0 && editingGcForm.newGuarantors.length > 0) {
    for (let i = 0; i < editingGcForm.newGuarantors.length && i < editingGcForm.oldGuarantors.length; i++) {
      editingGcForm.oldGuarantors[i].replace = true;
    }
  }
  syncGcNewGuarantorsCount();
  document.getElementById('gcListView').classList.add('is-hidden');
  document.getElementById('gcEditorView').classList.remove('is-hidden');
  document.getElementById('gcEditorTitle').textContent = 'જામીન ફોર્મ · ' + (f.comNo || '');
  const canEdit = isAdmin() || !!(currentSession.userId && canFillLoanForm() && f.submittedBy === currentSession.userId && aymCanViewGcForm(f));
  setGcFormReadonly(!canEdit);
  loadGcFormIntoUI(editingGcForm);
  renderGcTermsList();
  document.getElementById('btnGcDelete').classList.toggle('is-hidden', !canEdit);
  applyLogo();
};
LedgerFeatures.guarantors.backToGcList = function () {
  document.getElementById('gcListView').classList.remove('is-hidden');
  document.getElementById('gcEditorView').classList.add('is-hidden');
  editingGcForm = null;
  renderGcFormList();
};
LedgerFeatures.guarantors.saveGuarantorChangeForm = function () {
  /* same rule as the loan form: a Cloud Party's change must reach the Admin's
     inbox, not a copy that disappears with the next sync */
  if (typeof window.aymprIsCloudParty === 'function' && window.aymprIsCloudParty() &&
      typeof window.aymprDeliverPartyForm === 'function' && typeof window.aymprSendGuarantorChange === 'function') {
    window.aymprDeliverPartyForm(window.aymprSendGuarantorChange).catch(function () {});
    return;
  }
  if (!canFillLoanForm() || !editingGcForm) return showToast('🔒');
  const saved = guarantorChangeForms.find(x => x.id === editingGcForm.id);
  if (saved && !isAdmin() && (!aymCanViewGcForm(saved) || !currentSession.userId || saved.submittedBy !== currentSession.userId || saved.status === 'approved')) return showToast('🔒');
  const f = collectGcFormFromUI();
  if (!f.loanRecordId) return showToast('⚠️ લોન પસંદ કરો');
  const loan = moduleRecords.find(r => r.id === f.loanRecordId);
  if (!loan || (!isAdmin() && (!getCurrentPartyId() || loan.partyId !== getCurrentPartyId()))) return showToast('🔒 લોન જોવાની પરવાનગી નથી');
  const borrower = getParty(loan.partyId);
  if (!borrower || String(f.applicantName || '').trim().toLowerCase() !== String(borrower.name || '').trim().toLowerCase()) return showToast('⚠️ અરજદારનું નામ પસંદ કરેલી લોન સાથે મેળ ખાતું નથી');
  if (!f.applicantName.trim()) return showToast('⚠️ અરજદારનું નામ જરૂરી');
  const replaceCount = (f.oldGuarantors || []).filter(g => g.replace).length;
  if (replaceCount === 0) return showToast('⚠️ ઓછામાં ઓછા 1 જામીન "આ જામીન બદલવાના" તરીકે પસંદ કરો');
  if (!f.newGuarantors.length) return showToast('⚠️ ઓછામાં ઓછા 1 નવો જામીન જરૂરી (જૂના જામીન ☑ કરો)');
  if (f.newGuarantors.length !== replaceCount) return showToast(`⚠️ ${replaceCount} જામીન બદલવાના પસંદ કર્યા છે, પણ ${f.newGuarantors.length} નવા જામીન ભર્યા છે. બંને સંખ્યા સરખી કરો.`);
  const _applicantName = (f.applicantName || '').trim().toLowerCase();
  for (let i = 0; i < f.newGuarantors.length; i++) {
    if (_applicantName && f.newGuarantors[i].name.trim().toLowerCase() === _applicantName) {
      return showToast(`⚠️ નવા જામીન નં.${i + 1}: લોન લેનાર પોતે જામીન ન બની શકે`);
    }
  }
  const seen = new Set();
  for (let i = 0; i < f.newGuarantors.length; i++) {
    const gname = f.newGuarantors[i].name.trim().toLowerCase();
    if (seen.has(gname)) return showToast(`⚠️ નવા જામીન નં.${i + 1}: એક જ નામ બે વાર`);
    seen.add(gname);
  }
  for (let i = 0; i < f.newGuarantors.length; i++) {
    if (!f.newGuarantors[i].name.trim()) return showToast(`⚠️ નવા જામીન નં.${i + 1} નું નામ જરૂરી`);
  }
  for (let i = 0; i < f.newGuarantors.length; i++) {
    const g = f.newGuarantors[i];
    if (!isValidPartyName(g.name)) return showToast(`⚠️ નવા જામીન નં.${i + 1} નું નામ અયોગ્ય છે`);
    const gp = findParty(g.name);
    if (gp) {
      const borrowerParty = (()=>{var _moduleRecords$find;return (_moduleRecords$find=moduleRecords.find(r=>r.id===f.loanRecordId))==null?void 0:_moduleRecords$find.partyId;})();
      const chk = isPartyAvailableAsGuarantor(gp.id, f.loanRecordId, i, borrowerParty);
      if (!chk.available) return showToast(`⚠️ નવા જામીન નં.${i + 1}: ${chk.reason}`);
    }
  }
  const idx = guarantorChangeForms.findIndex(x => x.id === f.id);
  if (idx >= 0) guarantorChangeForms[idx] = f;else guarantorChangeForms.push(f);
  editingGcForm = JSON.parse(JSON.stringify(f));
  persistAll();
  document.getElementById('btnGcDelete').classList.remove('is-hidden');
  renderGcFormList();
  showToast('✅ ફોર્મ સેવ થયું');
  return true;
};
LedgerFeatures.guarantors.deleteGuarantorChangeForm = function () {
  if (!editingGcForm) return;
  const f = guarantorChangeForms.find(x => x.id === editingGcForm.id);
  if (!f) return;
  if (!isAdmin() && (!currentSession || !currentSession.userId || f.submittedBy !== currentSession.userId || !aymCanViewGcForm(f) || f.status === 'approved')) return showToast('🔒');
  if (!confirm('આ ફોર્મ ડિલીટ કરવું?')) return;
  if (window.aymLoanTombstone) window.aymLoanTombstone('gc', f.id);
  guarantorChangeForms = guarantorChangeForms.filter(x => x.id !== f.id);
  persistAll();
  editingGcForm = null;
  backToGcList();
  showToast('🗑️ ડિલીટ થયું');
};
LedgerFeatures.guarantors.renderGcFormList = function () {
  const tb = document.getElementById('gcTbody');
  if (!tb) return;
  let list = guarantorChangeForms.filter(aymCanViewGcForm);
  list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const sum = document.getElementById('gcSummaryLine');
  if (sum) {
    const totalLoan = list.reduce((s, f) => s + (f.loanAmount || 0), 0);
    sum.innerHTML = `<span class="summary-item exp">કુલ ફોર્મ: ${list.length}</span><span class="loan-forms-summary-separator">/</span><span class="summary-item total-net">લોન રકમ: ₹${fmtAmt(totalLoan)}</span>`;
  }
  if (!list.length) {
    tb.innerHTML = '<tr class="no-data"><td colspan="6">કોઈ જામીન બદલવાનું ફોર્મ નથી.</td></tr>';
    return;
  }
  tb.innerHTML = list.map(f => {
    const newNames = (f.newGuarantors || []).filter(g => g.name).map(g => esc(g.name)).join(', ') || '—';
    const replaceNums = (f.oldGuarantors || []).map((g, i) => g.replace ? i + 1 : '').filter(Boolean).join(', ') || '—';
    return `<tr data-gc-form-id="${esc(f.id)}">
      <td><strong class="user-content">${esc(f.comNo || '—')}</strong></td>
      <td>${fmtDate(f.date)}</td>
      <td><span class="user-content">${esc(f.applicantName || '—')}</span><div class="gc-form-new-party-note">નવા: <span class="user-content">${newNames}</span></div><div class="gc-form-replaced-party-note">🔄 બદલેલ: નં. ${replaceNums}</div></td>
      <td class="amount-expense">₹${fmtAmt(f.loanAmount || 0)}</td>
      <td>${f.paidInstallments || 0} હપ્તા · ₹${fmtAmt(f.paidAmount || 0)}</td>
      <td class="gc-form-actions-cell">
        <button type="button" class="btn btn-primary btn-xs" data-aym-click="732f78b1" data-aym-args="${encodeURIComponent(JSON.stringify([f.id]))}"><i class="fas fa-eye"></i> જુઓ</button>
        ${isAdmin() || currentSession && currentSession.userId && f.submittedBy === currentSession.userId ? `<button type="button" aria-label="જામીન ફોર્મ ડિલીટ કરો" class="btn btn-danger btn-xs gc-form-delete-button" data-aym-click="0706a0c1" data-aym-args="${encodeURIComponent(JSON.stringify([f.id]))}"><i class="fas fa-trash"></i></button>` : ''}
      </td>
    </tr>`;
  }).join('');
};
LedgerFeatures.guarantors.deleteGcById = function (id) {
  const f = guarantorChangeForms.find(x => x.id === id);
  if (!f) return;
  if (!isAdmin() && (!currentSession || !currentSession.userId || f.submittedBy !== currentSession.userId || !aymCanViewGcForm(f))) return showToast('🔒');
  if (!confirm('આ ફોર્મ ડિલીટ કરવું?')) return;
  if (window.aymLoanTombstone) window.aymLoanTombstone('gc', id);
  guarantorChangeForms = guarantorChangeForms.filter(x => x.id !== id);
  persistAll();
  renderGcFormList();
  showToast('🗑️ ડિલીટ થયું');
};
LedgerFeatures.guarantors.renderGcTermsSettings = function () {
  const list = document.getElementById('gcTermsSettingsList');
  if (!list) return;
  list.innerHTML = GC_TERMS.length === 0 ? '<li class="settings-loan-terms-empty">કોઈ શરત નથી — નીચે ઉમેરો</li>' : GC_TERMS.map((t, i) => `<li id="gt-row-${i}" class="settings-loan-terms-item">
        <div class="item-info settings-loan-terms-info">
          <strong class="settings-loan-terms-text">
            <span class="settings-loan-terms-number">${i + 1}</span>${esc(t)}
          </strong>
        </div>
        <div class="item-actions settings-loan-terms-actions">
          <button class="btn btn-edit btn-xs" data-aym-click="14e7faa2" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}" title="Edit"><i class="fas fa-pen"></i></button>
          <button class="btn btn-danger btn-xs" data-aym-click="1d897f63" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}" title="Delete"><i class="fas fa-trash"></i></button>
        </div>
      </li>`).join('');
};
LedgerFeatures.guarantors.addGcTerm = function () {
  if (!isAdmin()) return showToast('🔒 ફક્ત એડમિન');
  const t = document.getElementById('ngtText').value.trim();
  if (!t) return showToast('⚠️ શરત લખો');
  GC_TERMS.push(t);
  save(S.guarantorTerms, GC_TERMS);
  document.getElementById('ngtText').value = '';
  renderGcTermsSettings();
  renderGcTermsList();
  showToast('✅ શરત ઉમેરી');
};
LedgerFeatures.guarantors.startEditGcTerm = function (i) {
  if (!isAdmin()) return showToast('🔒');
  const t = GC_TERMS[i];
  if (t === undefined) return;
  const li = document.getElementById('gt-row-' + i);
  if (!li) return;
  li.classList.add('settings-loan-terms-item--editing');
  li.innerHTML = `<div class="settings-inline-edit-stack"><div class="settings-inline-edit-heading"><span class="settings-inline-edit-number">${i + 1}</span><span class="settings-inline-edit-label settings-inline-edit-label--compact">Edit</span></div><textarea id="egt_text_${i}" rows="3" class="settings-inline-edit-textarea">${esc(t)}</textarea><div class="settings-inline-edit-actions--compact"><button class="btn btn-success btn-xs settings-inline-edit-save" data-aym-click="2ee46a51" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}" ><i class="fas fa-save"></i> સેવ</button><button class="btn btn-ghost btn-xs settings-inline-edit-cancel" data-aym-click="c8e5c20c" ><i class="fas fa-times"></i> રદ</button></div></div>`;
  (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('egt_text_'+i))==null?void 0:_document$getElementB.focus();})();
};
LedgerFeatures.guarantors.saveEditGcTerm = function (i) {
  if (!isAdmin()) return;
  const t = (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('egt_text_'+i))==null?void 0:_document$getElementB.value.trim();})();
  if (!t) return showToast('⚠️ શરત ખાલી');
  GC_TERMS[i] = t;
  save(S.guarantorTerms, GC_TERMS);
  renderGcTermsSettings();
  renderGcTermsList();
  showToast('✅ શરત અપડેટ');
};
LedgerFeatures.guarantors.deleteGcTerm = function (i) {
  if (!isAdmin()) return showToast('🔒');
  const t = GC_TERMS[i];
  if (t === undefined) return;
  if (!confirm('આ શરત ડિલીટ કરવી?\n\n"' + t.substring(0, 60) + (t.length > 60 ? '…' : '') + '"')) return;
  GC_TERMS.splice(i, 1);
  save(S.guarantorTerms, GC_TERMS);
  renderGcTermsSettings();
  renderGcTermsList();
  showToast('🗑️ શરત ડિલીટ');
};
LedgerFeatures.guarantors.resetGcTermsToDefault = function () {
  if (!isAdmin()) return showToast('🔒');
  if (!confirm('ડિફોલ્ટ શરતો પર રીસેટ કરવું?\n\nતમારા બધા ફેરફાર ખોવાઈ જશે.')) return;
  GC_TERMS = DEFAULT_GUARANTOR_TERMS.slice();
  save(S.guarantorTerms, GC_TERMS);
  renderGcTermsSettings();
  renderGcTermsList();
  showToast('🔄 ડિફોલ્ટ શરતો પર રીસેટ');
};

// SOURCE: src/features/messages.js
/** messages feature. State is supplied by the shared runtime; no startup side effects here. */
LedgerFeatures.messages = Object.create(null);
/* ---- A Party's chat is the Admin's chat -------------------------------
   A Cloud Party cannot write to the Admin's ledger, so their chat message is
   delivered as a secured request row (subject: the message envelope plus the
   Party's name). It used to
   land only in the Party-request inbox: the Party wrote, the Admin's Messages
   screen stayed silent. These helpers read those rows and fold them into the
   same thread, both ways, without ever writing them into the ledger. */
function aymPartyRequestPartyId(ref, name) {
  const byId = (typeof parties !== 'undefined' && Array.isArray(parties)) ? parties.find(p => p && String(p.id) === String(ref)) : null;
  if (byId) return String(byId.id);
  const wanted = String(name || '').trim().toLowerCase();
  const matches = wanted && (typeof parties !== 'undefined' && Array.isArray(parties))
    ? parties.filter(p => p && String(p.name || '').trim().toLowerCase() === wanted) : [];
  return matches.length === 1 ? String(matches[0].id) : String(ref || '');
}
function aymMapPartyRequests(rows) {
  const out = [];
  (Array.isArray(rows) ? rows : []).forEach(r => {
    if (!r || !r.message) return;
    const subject = String(r.subject || '');
    const isChat = subject.indexOf('📩') === 0 || String(r.request_type || '') === 'message';
    /* Messages માં ફક્ત સંદેશ જ બતાવે: ફોર્મ / સામાન્ય અરજીઓ (📌) “પાર્ટી અરજીઓ” અને “મારી અરજીઓ” માં રહે */
    if (!isChat) return;
    out.push({
      id: 'req:' + r.id,
      __requestId: r.id,
      requestStatus: r.status || 'new',
      requestUpdatedAt: r.updated_at || '',
      partyId: aymPartyRequestPartyId(r.party_ref, r.party_name),
      partyName: r.party_name || 'Party',
      fromRole: 'party',
      fromName: r.party_name || 'Party',
      text: String(r.message),
      timestamp: r.created_at,
      /* a row the Admin has not looked at yet is unread for the Admin, so the
         Messages badge says a Party is waiting instead of staying silent */
      readByAdmin: String(r.status || 'new') !== 'new',
      readByParty: true,
      deliveredVia: 'party-request'
    });
  });
  return out;
}
/* Both ends read the same rows: the Admin from the organisation, the Party from
   its own account. So the Party's own thread shows what really reached the Admin,
   together with how far the Admin has taken it — and it survives a cloud restore
   that replaces the local message list. */
let aymPartyReqFeedBusy = false, aymPartyReqFeedAt = 0, aymPartyReqFeedSession = null, aymPartyReqFeedParty = '', aymPartyReqFeedRole = '';
function aymResetMessageFeedForSession() {
  const pid = currentSession && !isAdmin() ? String(getCurrentPartyId() || '') : '';
  if (aymPartyReqFeedSession !== currentSession || aymPartyReqFeedParty !== pid || aymPartyReqFeedRole !== (currentSession && currentSession.role)) {
    aymPartyReqFeedSession = currentSession; aymPartyReqFeedParty = pid; aymPartyReqFeedRole = currentSession && currentSession.role;
    aymPartyReqFeedAt = 0; window.__aymPartyReqMsgs = []; window.__aymMyReqMsgs = [];
  }
}
const AYM_PARTY_REQ_STATUS = { new: 'મોકલ્યું', reviewing: 'એડમિને જોયું', resolved: 'પૂર્ણ', approved: 'મંજૂર', rejected: 'નામંજૂર' };
function aymSchedulePartyReqFeed(force) {
  aymResetMessageFeedForSession();
  if (aymPartyReqFeedBusy) return Promise.resolve(false);
  try {
    if (!currentSession || !window.AYMPO) return Promise.resolve(false);
    const adminSide = isAdmin();
    const session = currentSession, sessionParty = aymPartyReqFeedParty, sessionRole = currentSession.role;
    const load = adminSide ? window.AYMPO.listAdminPartyRequests : window.AYMPO.listMyPartyRequests;
    if (typeof load !== 'function') return Promise.resolve(false);
    const now = Date.now();
    if (!force && now - aymPartyReqFeedAt < 20000) return Promise.resolve(false);
    aymPartyReqFeedAt = now;
    aymPartyReqFeedBusy = true;
    return Promise.resolve(load()).then(rows => {
      if (currentSession !== session || !currentSession || currentSession.role !== sessionRole || (!adminSide && String(getCurrentPartyId() || '') !== sessionParty)) return false;
      const mapped = aymMapPartyRequests(rows);
      if (!adminSide) {
        const mine = String((typeof getCurrentPartyId === 'function' && getCurrentPartyId()) || '');
        if (mine) mapped.forEach(m => { m.partyId = mine; });
      }
      const slot = adminSide ? '__aymPartyReqMsgs' : '__aymMyReqMsgs';
      const stamp = list => list.map(m => m.id + ':' + m.requestStatus).join('|');
      const before = stamp(window[slot] || []);
      window[slot] = mapped;
      const changed = before !== stamp(mapped);
      if (changed) { try { LedgerFeatures.messages.loadMessages(); } catch (_) {} }
      return changed;
    }).catch(() => false).then(done => { aymPartyReqFeedBusy = false; return done; });
  } catch (_) { aymPartyReqFeedBusy = false; return Promise.resolve(false); }
}
/* The Admin's phone calls this the moment a Party writes (the realtime ring), and
   the request poll calls it on its own tick: an open conversation is redrawn. */
window.aymRefreshPartyReqFeed = function (force) {
  return aymSchedulePartyReqFeed(force !== false);
};
/* The Admin answered, or moved a status: the Party's own screen must move, not
   only a toast — the bubble carries the seen/approved state from that moment. */
document.addEventListener('aym:party-status', function () {
  try { aymPartyReqFeedAt = 0; aymSchedulePartyReqFeed(true); } catch (_) {}
  try {
    const view = document.getElementById('viewMessages');
    if (view && view.classList.contains('active')) LedgerFeatures.messages.loadMessages();
  } catch (_) {}
  try { updateUnreadBadge(); } catch (_) {}
  try { if (typeof window.__aymprOpenScreen === 'function') window.__aymprOpenScreen(); } catch (_) {}
});

function aymMarkChatRequestRead(m) {
  if (!isAdmin() || !m || m.requestStatus !== 'new' || m.__aymMarkingRead ||
      !window.AYMPO || typeof window.AYMPO.updateAdminPartyRequest !== 'function') return;
  const session = currentSession;
  m.__aymMarkingRead = true;
  Promise.resolve().then(() => window.AYMPO.updateAdminPartyRequest(m.__requestId, 'reviewing', m.requestUpdatedAt, 'new')).then(ok => {
    if (currentSession !== session || !isAdmin()) return;
    if (ok === false) { aymPartyReqFeedAt = 0; aymSchedulePartyReqFeed(true); return; }
    m.requestStatus = 'reviewing'; m.readByAdmin = true; m.requestUpdatedAt = ok.updated_at || m.requestUpdatedAt;
    aymPartyReqFeedAt = 0;
    updateUnreadBadge();
    try { LedgerFeatures.messages.loadMessages(); } catch (_) {}
  }).catch(() => {}).finally(() => { m.__aymMarkingRead = false; });
}
LedgerFeatures.messages.loadMessages = function () {
  if (!Array.isArray(messages)) messages = [];
  const list = document.getElementById('msgList');
  if (!list || !currentSession) return;
  aymResetMessageFeedForSession();
  const inbox = document.getElementById('msgInbox');
  const roster = document.getElementById('msgRosterPanel');
  const partyList = document.getElementById('msgPartyList');
  const backButton = document.getElementById('msgBackToRoster');
  const pickerWrap = document.getElementById('msgPartySelectorWrap');
  const label = text => (typeof window.aymTranslate === 'function' ? window.aymTranslate(text) : text);
  const locale = ({ gu: 'gu-IN', hi: 'hi-IN', en: 'en-IN' }[(typeof window.aymGetLang === 'function' && window.aymGetLang()) || 'en']) || 'en-IN';
  const formatMessageDate = (value, options) => {
    const timestamp = Date.parse(value);
    if (!Number.isFinite(timestamp)) return '';
    try { return new Date(timestamp).toLocaleString(locale, options); } catch (e) { return new Date(timestamp).toLocaleString('en-IN', options); }
  };
  const isPartySide = !isAdmin();
  /* Request rows ride along in both threads (never persisted to the ledger). On
     the Party side the cloud copy wins over the local echo once it arrives, so a
     message is never shown twice and always carries its real status. */
  const isChatMessage = m => !!(m && !m.loanRef && !m.notificationKey);
  let feed = messages.filter(isChatMessage);
  if (isPartySide) {
    const mine = Array.isArray(window.__aymMyReqMsgs) ? window.__aymMyReqMsgs : [];
    if (mine.length) {
      const key = m => String(m.partyId) + '|' + String(m.text || '').trim();
      const seen = new Set(mine.map(key));
      feed = feed.filter(m => !(m && m.__aymPartySent && seen.has(key(m)))).concat(mine);
    }
  } else if (isAdmin() && Array.isArray(window.__aymPartyReqMsgs)) {
    feed = feed.concat(window.__aymPartyReqMsgs);
  }
  if (pickerWrap) pickerWrap.classList.add('is-hidden');
  if (inbox) inbox.classList.toggle('party-mode', isPartySide);
  if (backButton && !backButton.dataset.bound) {
    backButton.dataset.bound = '1';
    backButton.addEventListener('click', function () {
      if (inbox) inbox.classList.add('show-roster');
    });
  }
  if (partyList && !partyList.dataset.bound) {
    partyList.dataset.bound = '1';
    partyList.addEventListener('click', function (event) {
      const item = event.target.closest('button[data-party-id]');
      if (!item) return;
      const sel = document.getElementById('msgPartySelector');
      if (sel) sel.value = item.getAttribute('data-party-id');
      if (inbox) inbox.classList.remove('show-roster');
      loadMessages();
    });
  }
  let filterPid = '';
  const unreadOf = pid => feed.filter(m => m && m.partyId === pid && m.fromRole !== 'admin' && !m.readByAdmin).length;
  if (isPartySide) {
    filterPid = getCurrentPartyId() || '';
    if (partyList) partyList.replaceChildren();
    const picker = document.getElementById('msgPartySelector');
    if (picker) picker.replaceChildren();
    if (roster) roster.classList.add('is-hidden');
    if (inbox) inbox.classList.remove('show-roster');
    if (!filterPid) {
      list.innerHTML = '<p class="no-data msg-empty-state">સભ્ય જોડાયેલો નથી — સંદેશા બંધ છે.</p>';
      const title = document.getElementById('msgCurrentPartyName');
      const meta = document.getElementById('msgCurrentPartyMeta');
      if (title) title.textContent = label('સભ્ય જોડાયેલો નથી');
      if (meta) meta.textContent = label('વાતચીત ઉપલબ્ધ નથી');
      updateUnreadBadge();
      return;
    }
  } else {
    const sel = document.getElementById('msgPartySelector');
    if (roster) roster.classList.remove('is-hidden');
    if (sel) {
      /* દર વખતે યાદી તાજી કરો — નવી પાર્ટી પણ દેખાય, અને ન વાંચેલા
 સંદેશા વાળી પાર્ટી ઉપર રહે (પહેલાં એક જ વાર ભરાતી હતી) */
      const prev = sel.value;
      const opts = parties.map(p => ({ id: p.id, name: p.name, n: unreadOf(p.id) }));
      opts.sort((a, b) => (b.n - a.n) || String(a.name).localeCompare(String(b.name)));
      sel.innerHTML = opts.length
        ? opts.map(o => `<option value="${esc(o.id)}">${esc(o.name)}${o.n ? ' (ન વાંચેલા ' + o.n + ')' : ''}</option>`).join('')
        : '';
      let keep = prev && opts.some(o => o.id === prev) ? prev : '';
      if (!keep) { const hit = opts.find(o => o.n); keep = hit ? hit.id : (opts[0] ? opts[0].id : ''); }
      sel.value = keep;
      filterPid = keep;
    } else {
      filterPid = parties[0] ? parties[0].id : '';
    }
    if (!filterPid) {
      list.innerHTML = '<p class="no-data msg-empty-state">પહેલાં કોઈ સભ્ય ઉમેરો — પછી સંદેશ થશે.</p>';
      const title = document.getElementById('msgCurrentPartyName');
      const meta = document.getElementById('msgCurrentPartyMeta');
      if (title) title.textContent = label('પાર્ટી પસંદ કરો');
      if (meta) meta.textContent = label('વાતચીત જોવા પાર્ટી પસંદ કરો');
      if (partyList) partyList.innerHTML = '<p class="msg-roster-empty">' + esc(label('હજી કોઈ પાર્ટી નથી')) + '</p>';
      const rosterCount = document.getElementById('msgRosterCount');
      if (rosterCount) rosterCount.textContent = '0';
      updateUnreadBadge();
      return;
    }
  }
  const selectedParty = (parties || []).find(p => p && p.id === filterPid) || (isPartySide ? getParty(filterPid) : null);
  const partyName = selectedParty ? selectedParty.name : (currentSession.name || currentSession.username || '');
  const title = document.getElementById('msgCurrentPartyName');
  const meta = document.getElementById('msgCurrentPartyMeta');
  const avatar = document.getElementById('msgCurrentAvatar');
  if (title) title.textContent = partyName || label('પાર્ટી પસંદ કરો');
  if (meta) meta.textContent = label(isPartySide ? 'એડમિન સાથેની વાતચીત' : 'પાર્ટી સાથેની વાતચીત');
  if (avatar) avatar.textContent = String(partyName || 'પ').trim().charAt(0) || 'પ';
  const relevant = feed
    .filter(m => m && m.partyId === filterPid)
    .sort((a, b) => (Date.parse(a.timestamp) || 0) - (Date.parse(b.timestamp) || 0));
  const previousPartyId = list.dataset.partyId || '';
  const previousScrollTop = list.scrollTop;
  const firstThreadRender = !previousPartyId;
  list.dataset.partyId = String(filterPid);
  const wasNearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 76;
  const followBottom = firstThreadRender || previousPartyId !== String(filterPid) || wasNearBottom;
  const conversationVisible = isPartySide || !inbox || !inbox.classList.contains('show-roster');
  const shouldMarkRead = conversationVisible && (firstThreadRender || previousPartyId !== String(filterPid) || wasNearBottom);
  let dirty = false;
  if (shouldMarkRead) relevant.forEach(m => {
    /* A request row is not a ledger message: it is never saved here. Looking at it
       is the acknowledgement, though, so it moves to "reviewing" on the request
       itself — the Party then reads the seen state on that very message. */
    if (m.__requestId) {
      if (!isPartySide && m.requestStatus === 'new') {
        aymMarkChatRequestRead(m);
      }
      return;
    }
    if (isPartySide) {
      if (m.fromRole === 'admin' && !m.readByParty) { m.readByParty = true; m.updatedAt = new Date().toISOString(); dirty = true; }
    } else if (m.fromRole !== 'admin' && !m.readByAdmin) {
      m.readByAdmin = true; m.updatedAt = new Date().toISOString(); dirty = true;
    }
  });
  /* વાંચ્યાની ખૂણી પણ બીજા ડિવાઇસ પર પહોંચે (persistAll → Auto Sync) */
  if (dirty) {
    save(S.messages, messages);
    try { if (typeof persistAll === 'function') persistAll(); } catch (e) {}
  }
  if (!isPartySide && partyList) {
    const items = (parties || []).filter(p => p && p.id).map(p => {
      const thread = feed.filter(m => m && m.partyId === p.id);
      const latest = thread.reduce((best, m) => !best || (Date.parse(m.timestamp) || 0) >= (Date.parse(best.timestamp) || 0) ? m : best, null);
      return {
        id: p.id,
        name: p.name || label('નામ વગરની પાર્ટી'),
        unread: unreadOf(p.id),
        latest: latest,
        latestAt: latest ? (Date.parse(latest.timestamp) || 0) : 0
      };
    }).sort((a, b) => (b.unread - a.unread) || (b.latestAt - a.latestAt) || String(a.name).localeCompare(String(b.name)));
    const rosterCount = document.getElementById('msgRosterCount');
    if (rosterCount) rosterCount.textContent = items.length + ' ' + label('પાર્ટીઓ');
    partyList.innerHTML = items.length ? items.map(item => {
      const last = item.latest;
      const preview = last ? ((last.fromRole === 'admin' ? label('તમે') + ': ' : '') + String(last.text || '').replace(/\s+/g, ' ').trim()) : label('હજી કોઈ સંદેશ નથી');
      const clock = last ? formatMessageDate(last.timestamp, { hour: '2-digit', minute: '2-digit' }) : '';
      const initials = String(item.name).trim().charAt(0) || 'પ';
      return '<button type="button" class="msg-party-item' + (item.id === filterPid ? ' active' : '') + '" data-party-id="' + esc(item.id) + '" aria-pressed="' + (item.id === filterPid ? 'true' : 'false') + '">' +
        '<span class="msg-party-avatar">' + esc(initials) + '</span>' +
        '<span class="msg-party-copy"><span class="msg-party-line"><strong>' + esc(item.name) + '</strong><time>' + esc(clock) + '</time></span><span class="msg-party-preview">' + esc(preview) + '</span></span>' +
        (item.unread ? '<span class="msg-party-unread" aria-label="' + esc(item.unread + ' ' + label('ન વાંચેલા સંદેશા')) + '">' + item.unread + '</span>' : '') +
      '</button>';
    }).join('') : '<p class="msg-roster-empty">' + esc(label('હજી કોઈ પાર્ટી નથી')) + '</p>';
  }
  const selectedUnread = isPartySide
    ? feed.filter(m => m && m.partyId === filterPid && m.fromRole === 'admin' && !m.readByParty).length
    : feed.filter(m => m && m.partyId === filterPid && m.fromRole !== 'admin' && !m.readByAdmin).length;
  const unreadLabel = document.getElementById('msgThreadUnread');
  if (unreadLabel) {
    unreadLabel.textContent = selectedUnread ? selectedUnread + ' ' + label('ન વાંચેલા') : '';
    unreadLabel.classList.toggle('is-hidden', !selectedUnread);
  }
  if (!relevant.length) {
    list.innerHTML = '<p class="no-data msg-empty-state">હજી કોઈ સંદેશ નથી.</p>';
  } else {
    list.innerHTML = relevant.map(m => {
      const cls = m.fromRole === 'admin' ? 'from-admin' : 'from-party';
      const time = formatMessageDate(m.timestamp, {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      }) || label('સમય ઉપલબ્ધ નથી');
      const state = m.__requestId ? (AYM_PARTY_REQ_STATUS[m.requestStatus] || '') : '';
      return `<div class="msg-bubble ${cls}"><span class="msg-sender">${esc(m.fromName || label('વપરાશકર્તા'))}</span>${esc(m.text || '').replace(/\n/g, '<br>')}<span class="msg-meta">${esc(time)}${state ? ' · ' + esc(label(state)) : ''}</span></div>`;
    }).join('');
    list.scrollTop = followBottom ? list.scrollHeight : previousScrollTop;
  }
  updateUnreadBadge();
  try { window.__aymUnreadPrev = isPartySide ? selectedUnread : feed.filter(m => m && m.fromRole !== 'admin' && !m.readByAdmin).length; } catch (e) {}
  aymSchedulePartyReqFeed();
};
LedgerFeatures.messages.sendMessage = async function () {
  if (LedgerFeatures.messages._sending) return false;
  if (!Array.isArray(messages)) messages = [];
  const input = document.getElementById('msgInput');
  const text = (input==null?void 0:input.value || '').trim();
  if (!text) return showToast('⚠️ સંદેશ લખો');
  if (!currentSession) return;
  const sendingSession = currentSession;
  const fromRole = currentSession.role;
  const fromName = currentSession.name || currentSession.username;
  let partyId, partyName;
  if (!isAdmin()) {
    partyId = getCurrentPartyId();
    if (!partyId) return showToast('⚠️ સભ્ય જોડાયેલો નથી');
    const p = getParty(partyId);
    partyName = p ? p.name : fromName;
  } else {
    const sel = document.getElementById('msgPartySelector');
    partyId = sel ? sel.value : '';
    const p = getParty(partyId);
    partyName = p ? p.name : '';
    if (!partyId) return showToast('⚠️ સભ્ય પસંદ કરો');
  }
  /* A Cloud Party has no write access to the Admin ledger, so their reply is
     delivered through the secured Party request RPC and shown in the thread
     from the local copy — otherwise the send button looked dead. */
  if (window.aymPartyReadOnlyCloud && !isAdmin()) {
    if (!window.AYMPO || typeof window.AYMPO.submitPartyRequest !== 'function') {
      return showToast('⚠️ થોડું રાહ જુઓ — Party cloud મોડ્યુલ તૈયાર નથી');
    }
    let partySubject = '📩 Party સંદેશ';
    try {
      const p = getParty(partyId);
      /* AymPartyRequests route the reply through aym_submit_party_request(),
         which keeps the subject between 2 and 120 characters while a party name
         may reach 160 — so the name is shortened instead of losing the message. */
      const who = String((p && p.name) || fromName || 'Party').replace(/\s+/g, ' ').trim();
      partySubject = ('📩 સંદેશ — ' + who).slice(0, 120);
    } catch (e) {}
    if (text.length > 4000) {
      return showToast('⚠️ એક સંદેશમાં વધુમાં વધુ ૪૦૦૦ અક્ષર મોકલી શકાય (હાલ ' + text.length + ')');
    }
    if (text.length < 2) {
      return showToast('⚠️ ઓછામાં ઓછા ૨ અક્ષર લખો');
    }
    LedgerFeatures.messages._sending = true;
    const sendBtnParty = document.getElementById('msgSendBtn');
    if (sendBtnParty) { sendBtnParty.disabled = true; sendBtnParty.classList.add('aym-btn-loading'); sendBtnParty.setAttribute('aria-busy', 'true'); }
    let sent = false, sendErr = '';
    try { sent = !!(await window.AYMPO.submitPartyRequest(partySubject, text)); } catch (e) { sendErr = String((e && e.message) || ''); }
    finally {
      if (sendBtnParty) { sendBtnParty.disabled = false; sendBtnParty.classList.remove('aym-btn-loading'); sendBtnParty.removeAttribute('aria-busy'); }
    }
    if (currentSession !== sendingSession) { LedgerFeatures.messages._sending = false; return false; }
    if (!sent) {
      LedgerFeatures.messages._sending = false;
      return showToast('❌ સંદેશ મોકલાયો નથી — ' + (sendErr || 'ઇન્ટરનેટ/સેશન તપાસી ફરી પ્રયાસ કરો'));
    }
    const local = {
      id: uid(),
      partyId,
      partyName,
      fromRole,
      fromName,
      text,
      timestamp: new Date().toISOString(),
      readByAdmin: true,
      readByParty: true,
      deliveredVia: 'party-request',
      __aymPartySent: true
    };
    messages.push(local);
    try { save(S.messages, messages); } catch (e) {}
    if (input) input.value = '';
    LedgerFeatures.messages._sending = false;
    try { loadMessages(); } catch (e) {}
    try { updateUnreadBadge(); } catch (e) {}
    showToast('✅ એડમિનને સંદેશ મોકલાયો');
    return true;
  }
  if (typeof window.aymMessageSyncReady !== 'function' || !window.aymMessageSyncReady() || typeof window.aymPushMessageNow !== 'function') {
    return showToast('⚠️ સંદેશ મોકલાયો નથી — admin અને party વચ્ચે સંદેશ માટે Cloud Sync ગોઠવી Auto Sync ચાલુ કરો');
  }
  const outgoing = {
    id: uid(),
    partyId,
    partyName,
    fromRole,
    fromName,
    text,
    timestamp: new Date().toISOString(),
    readByAdmin: fromRole === 'admin',
    readByParty: !isAdmin()
  };
  LedgerFeatures.messages._sending = true;
  messages.push(outgoing);
  if (save(S.messages, messages) === false) {
    messages.splice(messages.indexOf(outgoing), 1);
    LedgerFeatures.messages._sending = false;
    return showToast('❌ સંદેશ સચવાયો નથી — સ્ટોરેજ તપાસો');
  }
  try { if (typeof persistAll === 'function') persistAll(); } catch (e) {}
  let delivered = false;
  const sendBtnAdmin = document.getElementById('msgSendBtn');
  if (sendBtnAdmin) { sendBtnAdmin.disabled = true; sendBtnAdmin.classList.add('aym-btn-loading'); sendBtnAdmin.setAttribute('aria-busy', 'true'); }
  try { delivered = !!(await window.aymPushMessageNow()); } catch (e) { delivered = false; }
  finally {
    if (sendBtnAdmin) { sendBtnAdmin.disabled = false; sendBtnAdmin.classList.remove('aym-btn-loading'); sendBtnAdmin.removeAttribute('aria-busy'); }
  }
  if (currentSession !== sendingSession) { LedgerFeatures.messages._sending = false; return false; }
  if (!delivered) {
    const failedIndex = messages.findIndex(m => m && m.id === outgoing.id);
    if (failedIndex >= 0) messages.splice(failedIndex, 1);
    save(S.messages, messages);
    try { if (typeof persistAll === 'function') persistAll(); } catch (e) {}
    LedgerFeatures.messages._sending = false;
    return showToast('❌ સંદેશ મોકલાયો નથી — Cloud Sync નિષ્ફળ ગયું. ફરી પ્રયાસ કરો');
  }
  input.value = '';
  LedgerFeatures.messages._sending = false;
  try { loadMessages(); } catch (e) {}
  try { updateUnreadBadge(); } catch (e) {}
  /* A reply is the acknowledgement: the Party's open requests in this thread move
     from new to reviewing on their own, so the Party's own status screen tells the
     truth without a second screen on either side. */
  try {
    const open = (Array.isArray(window.__aymPartyReqMsgs) ? window.__aymPartyReqMsgs : [])
      .filter(m => m && m.__requestId && String(m.partyId) === String(partyId) && m.requestStatus === 'new');
    if (isAdmin() && open.length && window.AYMPO && typeof window.AYMPO.updateAdminPartyRequest === 'function') {
      open.forEach(aymMarkChatRequestRead);
      aymPartyReqFeedAt = 0;
    }
  } catch (e) {}
  showToast('✅ મોકલાયું');
  return true;
};
LedgerFeatures.messages.updateUnreadBadge = function () {
  if (!currentSession) return;
  if (!Array.isArray(messages)) messages = [];
  const isChatMessage = m => !!(m && !m.loanRef && !m.notificationKey);
  let unread = 0;
  if (!isAdmin()) {
    const pid = getCurrentPartyId();
    if (pid) unread = messages.filter(m => isChatMessage(m) && m.partyId === pid && m.fromRole === 'admin' && !m.readByParty).length;
  } else {
    unread = messages.filter(m => isChatMessage(m) && m.fromRole !== 'admin' && !m.readByAdmin).length;
    /* A Party's chat message rides outside the ledger and stays unread until the Admin
       opens that conversation: the badge has to say so, or nothing announces it. */
    unread += (Array.isArray(window.__aymPartyReqMsgs) ? window.__aymPartyReqMsgs : []).filter(m => m && m.requestStatus === 'new').length;
  }
  ['sidebarUnreadBadge', 'unreadMsgBadge'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    if (unread > 0) el.textContent = unread;
    el.classList.toggle('is-hidden', unread <= 0);
  });
};

// SOURCE: src/features/storage.js
/** storage feature. State is supplied by the shared runtime; no startup side effects here. */
LedgerFeatures.storage = Object.create(null);
LedgerFeatures.storage.loadAutoSMS = function () {
  try {
    const v = localStorage.getItem(AUTO_SMS_KEY);
    return v === null ? true : v === '1';
  } catch (_) {
    return true;
  }
};
LedgerFeatures.storage.saveAutoSMS = function (v) {
  try {
    localStorage.setItem(AUTO_SMS_KEY, v ? '1' : '0');
  } catch (_) {}
};
LedgerFeatures.storage.loadAutoSMSCheckbox = function () {
  const el = document.getElementById('autoSMSOnEntry');
  if (el) el.checked = loadAutoSMS();
  updateHeaderSMSBtn();
};
LedgerFeatures.storage.persistAll = function () {
  if (window.aymPartyReadOnlyCloud) return false;
  if (typeof aymPurgeLocalLoanData === 'function') aymPurgeLocalLoanData();
  const results = [
    save(S.entries, entries),
    save(S.parties, parties),
    save(S.categories, categories),
    save(S.logo, logoSettings),
    save(S.reportCols, reportColSettings),
    save(S.users, users),
    save(S.messages, messages),
    save(S.moduleRecords, moduleRecords),
    save(S.customModules, customModules),
    save(S.loanForms, loanForms),
    save(S.loanPlans, LOAN_PLANS),
    save(S.loanTerms, LOAN_TERMS),
    save(S.guarantorChangeForms, guarantorChangeForms),
    save(S.loanTombstones, loanTombstones),
    save(S.guarantorTerms, GC_TERMS)
  ];
  const ok = results.every(r => r !== false);
  if (!window.__aymRestoreInProgress) LedgerEvents.emit("data:changed");
  if (ok) {
    try { if (window.__aymSaveFailCount) aymStorageWarnClear(); } catch (_) {}
  }
  return ok;
};

// SOURCE: src/core/compatibility.js
/** Existing global call sites delegate here. Keep adapters small; edit implementations in features/. */
function loadCloudConfig(...args) { return LedgerFeatures.cloud.loadCloudConfig.apply(this, args); }
function saveCloudConfig(...args) { return LedgerFeatures.cloud.saveCloudConfig.apply(this, args); }
function normalizeLoanTerms(...args) { return LedgerFeatures.loanForms.normalizeLoanTerms.apply(this, args); }
function ensureLoanCategory(...args) { return LedgerFeatures.loanForms.ensureLoanCategory.apply(this, args); }
function ensureLoanModule(...args) { return LedgerFeatures.loanForms.ensureLoanModule.apply(this, args); }
function isAdmin(...args) { return LedgerFeatures.identity.isAdmin.apply(this, args); }
function isViewer(...args) { return LedgerFeatures.identity.isViewer.apply(this, args); }
function isParty(...args) { return LedgerFeatures.identity.isParty.apply(this, args); }
function canFillLoanForm(...args) { return LedgerFeatures.loanForms.canFillLoanForm.apply(this, args); }
function canApproveLoanForm(...args) { return LedgerFeatures.loanForms.canApproveLoanForm.apply(this, args); }
function getCurrentPartyId(...args) { return LedgerFeatures.identity.getCurrentPartyId.apply(this, args); }
function updatePartyFilterInfo(...args) { return LedgerFeatures.settings.updatePartyFilterInfo.apply(this, args); }
function isGujaratiName(...args) { return LedgerFeatures.shell.isGujaratiName.apply(this, args); }
function getAutofillParties(...args) { return LedgerFeatures.settings.getAutofillParties.apply(this, args); }
function applyViewerMode(...args) { return LedgerFeatures.identity.applyViewerMode.apply(this, args); }
function restoreStandardSidebar(...args) { return LedgerFeatures.cloud.restoreStandardSidebar.apply(this, args); }
function loadSyncLog(...args) { return LedgerFeatures.cloud.loadSyncLog.apply(this, args); }
function saveSyncLog(...args) { return LedgerFeatures.cloud.saveSyncLog.apply(this, args); }
function appendSyncLog(...args) { return LedgerFeatures.cloud.appendSyncLog.apply(this, args); }
function renderSyncLog(...args) { return LedgerFeatures.cloud.renderSyncLog.apply(this, args); }
function supabaseBaseUrl(...args) { return LedgerFeatures.cloud.supabaseBaseUrl.apply(this, args); }
function supabaseHeaders(...args) { return LedgerFeatures.cloud.supabaseHeaders.apply(this, args); }
function supabaseAuthState(...args) { return LedgerFeatures.cloud.supabaseAuthState.apply(this, args); }
function supabaseAuthHeaders(...args) { return LedgerFeatures.cloud.supabaseAuthHeaders.apply(this, args); }
function supabaseSaveSession(...args) { return LedgerFeatures.cloud.supabaseSaveSession.apply(this, args); }
function supabaseClearSession(...args) { return LedgerFeatures.cloud.supabaseClearSession.apply(this, args); }
function supabaseLoadSession(...args) { return LedgerFeatures.cloud.supabaseLoadSession.apply(this, args); }
async function supabaseRefreshSession(...args) { return LedgerFeatures.cloud.supabaseRefreshSession.apply(this, args); }
async function supabaseEnsureAdmin(...args) { return LedgerFeatures.cloud.supabaseEnsureAdmin.apply(this, args); }
async function supabaseConnectAdmin(...args) { return LedgerFeatures.cloud.supabaseConnectAdmin.apply(this, args); }
async function supabasePasswordSignIn(...args) { return LedgerFeatures.cloud.supabasePasswordSignIn.apply(this, args); }
async function supabasePasswordSave(...args) { return LedgerFeatures.cloud.supabasePasswordSave.apply(this, args); }
async function supabaseDisconnectAdmin(...args) { return LedgerFeatures.cloud.supabaseDisconnectAdmin.apply(this, args); }
async function supabaseUpsert(...args) { return LedgerFeatures.cloud.supabaseUpsert.apply(this, args); }
async function supabaseFetchRow(...args) { return LedgerFeatures.cloud.supabaseFetchRow.apply(this, args); }
function getModule(...args) { return LedgerFeatures.accounts.getModule.apply(this, args); }
function findModuleByGivenCat(...args) { return LedgerFeatures.accounts.findModuleByGivenCat.apply(this, args); }
function findModuleByRecoveryCat(...args) { return LedgerFeatures.accounts.findModuleByRecoveryCat.apply(this, args); }
function renderSidebarModules(...args) { return LedgerFeatures.accounts.renderSidebarModules.apply(this, args); }
function parseLoanDate(...args) { return LedgerFeatures.loanEngine.parseLoanDate.apply(this, args); }
function getInstallmentDates(...args) { return LedgerFeatures.loanEngine.getInstallmentDates.apply(this, args); }
function getRecordLoanDate(...args) { return LedgerFeatures.loanEngine.getRecordLoanDate.apply(this, args); }
function getRecordDates(...args) { return LedgerFeatures.loanEngine.getRecordDates.apply(this, args); }
function loanCents(...args) { return LedgerFeatures.loanEngine.loanCents.apply(this, args); }
function isLegacyLoanPenaltyPayment(...args) { return LedgerFeatures.loanEngine.isLegacyLoanPenaltyPayment.apply(this, args); }
function getLoanPayments(...args) { return LedgerFeatures.loanEngine.getLoanPayments.apply(this, args); }
function getRecordPaid(...args) { return LedgerFeatures.loanEngine.getRecordPaid.apply(this, args); }
function getRecordPrincipalPaid(...args) { return LedgerFeatures.loanEngine.getRecordPrincipalPaid.apply(this, args); }
function getRecordTotalPayable(...args) { return LedgerFeatures.loanEngine.getRecordTotalPayable.apply(this, args); }
function getRecordOutstanding(...args) { return LedgerFeatures.loanEngine.getRecordOutstanding.apply(this, args); }
function getRecordTotalDue(...args) { return LedgerFeatures.loanEngine.getRecordTotalDue.apply(this, args); }
function getPartyModuleRecords(...args) { return LedgerFeatures.accounts.getPartyModuleRecords.apply(this, args); }
function getPartyTotalOutstanding(...args) { return LedgerFeatures.settings.getPartyTotalOutstanding.apply(this, args); }
function calcRecordPenalty(...args) { return LedgerFeatures.loanEngine.calcRecordPenalty.apply(this, args); }
function findInstallmentPenaltyRow(...args) { return LedgerFeatures.loanEngine.findInstallmentPenaltyRow.apply(this, args); }
function getAvailablePenaltyRows(...args) { return LedgerFeatures.loanEngine.getAvailablePenaltyRows.apply(this, args); }
function getInstallmentPenaltyAvailable(...args) { return LedgerFeatures.loanEngine.getInstallmentPenaltyAvailable.apply(this, args); }
function getPartyTotalPenalty(...args) { return LedgerFeatures.accounts.getPartyTotalPenalty.apply(this, args); }
function isRecordComplete(...args) { return LedgerFeatures.loanEngine.isRecordComplete.apply(this, args); }
function renderSettingsModules(...args) { return LedgerFeatures.accounts.renderSettingsModules.apply(this, args); }
function isLoanPenaltyCategory(...args) { return LedgerFeatures.loanForms.isLoanPenaltyCategory.apply(this, args); }
function entryPenaltyOptions(...args) { return LedgerFeatures.accounts.entryPenaltyOptions.apply(this, args); }
function getEntryPenaltyTargets(...args) { return LedgerFeatures.accounts.getEntryPenaltyTargets.apply(this, args); }
function allocateEntryPenalties(...args) { return LedgerFeatures.entries.allocateEntryPenalties.apply(this, args); }
function renderEntryPenaltyPicker(...args) { return LedgerFeatures.accounts.renderEntryPenaltyPicker.apply(this, args); }
function refreshEntryModulePanel(...args) { return LedgerFeatures.accounts.refreshEntryModulePanel.apply(this, args); }
function renderCustomModuleTable(...args) { return LedgerFeatures.accounts.renderCustomModuleTable.apply(this, args); }
function updateModuleFormCatNote(...args) { return LedgerFeatures.accounts.updateModuleFormCatNote.apply(this, args); }
function paymentAllocationLabel(...args) { return LedgerFeatures.shell.paymentAllocationLabel.apply(this, args); }
function updateModulePayCatNote(...args) { return LedgerFeatures.accounts.updateModulePayCatNote.apply(this, args); }
function renderInstallmentPenaltySchedule(...args) { return LedgerFeatures.accounts.renderInstallmentPenaltySchedule.apply(this, args); }
function refreshOpenLoanDetail(...args) { return LedgerFeatures.loanForms.refreshOpenLoanDetail.apply(this, args); }
function updatePartyDashboard(...args) { return LedgerFeatures.settings.updatePartyDashboard.apply(this, args); }
function isValidPartyName(...args) { return LedgerFeatures.settings.isValidPartyName.apply(this, args); }
function isValidPartyForList(...args) { return LedgerFeatures.settings.isValidPartyForList.apply(this, args); }
function getFilteredParties(...args) { return LedgerFeatures.settings.getFilteredParties.apply(this, args); }
function getPartyGuarantorRoles(...args) { return LedgerFeatures.guarantors.getPartyGuarantorRoles.apply(this, args); }
function isPartyCurrentGuarantor(...args) { return LedgerFeatures.guarantors.isPartyCurrentGuarantor.apply(this, args); }
function getSelectedNewGuarantorIds(...args) { return LedgerFeatures.guarantors.getSelectedNewGuarantorIds.apply(this, args); }
function getSelectedLoanFormGuarantorIds(...args) { return LedgerFeatures.guarantors.getSelectedLoanFormGuarantorIds.apply(this, args); }
function isLoanFormCompleted(...args) { return LedgerFeatures.loanForms.isLoanFormCompleted.apply(this, args); }
function getPartyLoanForms(...args) { return LedgerFeatures.loanForms.getPartyLoanForms.apply(this, args); }
function partyHasVisibleLoanForms(...args) { return LedgerFeatures.loanForms.partyHasVisibleLoanForms.apply(this, args); }
function cleanupLoanFormLinks(...args) { return LedgerFeatures.loanForms.cleanupLoanFormLinks.apply(this, args); }
function sanitizePlanIdx(...args) { return LedgerFeatures.shell.sanitizePlanIdx.apply(this, args); }
function renderLoanPlansTable(...args) { return LedgerFeatures.loanForms.renderLoanPlansTable.apply(this, args); }
function renderGuarantorSlots(...args) { return LedgerFeatures.guarantors.renderGuarantorSlots.apply(this, args); }
function updateLoanFormGuarantorDatalist(...args) { return LedgerFeatures.guarantors.updateLoanFormGuarantorDatalist.apply(this, args); }
function updateLoanDeclaration(...args) { return LedgerFeatures.loanForms.updateLoanDeclaration.apply(this, args); }
function renderLoanTermsList(...args) { return LedgerFeatures.loanForms.renderLoanTermsList.apply(this, args); }
function nextLoanComNo(...args) { return LedgerFeatures.loanForms.nextLoanComNo.apply(this, args); }
function loadLoanFormIntoUI(...args) { return LedgerFeatures.loanForms.loadLoanFormIntoUI.apply(this, args); }
function setLoanFormReadonly(...args) { return LedgerFeatures.loanForms.setLoanFormReadonly.apply(this, args); }
function collectLoanFormFromUI(...args) { return LedgerFeatures.loanForms.collectLoanFormFromUI.apply(this, args); }
function refreshLoanFormReadonlyBanner(...args) { return LedgerFeatures.loanForms.refreshLoanFormReadonlyBanner.apply(this, args); }
function renderLoanFormsList(...args) { return LedgerFeatures.loanForms.renderLoanFormsList.apply(this, args); }
function nextGuarantorChangeComNo(...args) { return LedgerFeatures.guarantors.nextGuarantorChangeComNo.apply(this, args); }
function getActiveLoanRecordsForGc(...args) { return LedgerFeatures.guarantors.getActiveLoanRecordsForGc.apply(this, args); }
function renderGcLoanOptions(...args) { return LedgerFeatures.guarantors.renderGcLoanOptions.apply(this, args); }
function isPartyAvailableAsGuarantor(...args) { return LedgerFeatures.guarantors.isPartyAvailableAsGuarantor.apply(this, args); }
function getAvailableGuarantorDatalistHTML(...args) { return LedgerFeatures.guarantors.getAvailableGuarantorDatalistHTML.apply(this, args); }
function updateGcAvailablePartyDatalist(...args) { return LedgerFeatures.guarantors.updateGcAvailablePartyDatalist.apply(this, args); }
function syncGcNewGuarantorsCount(...args) { return LedgerFeatures.guarantors.syncGcNewGuarantorsCount.apply(this, args); }
function renderGcGuarantorSlots(...args) { return LedgerFeatures.guarantors.renderGcGuarantorSlots.apply(this, args); }
function collectGcGuarantorsFromUI(...args) { return LedgerFeatures.guarantors.collectGcGuarantorsFromUI.apply(this, args); }
function renderAvailableGuarantorsView(...args) { return LedgerFeatures.guarantors.renderAvailableGuarantorsView.apply(this, args); }
function renderGcTermsList(...args) { return LedgerFeatures.guarantors.renderGcTermsList.apply(this, args); }
function updateGcStatement(...args) { return LedgerFeatures.guarantors.updateGcStatement.apply(this, args); }
function loadGcFormIntoUI(...args) { return LedgerFeatures.guarantors.loadGcFormIntoUI.apply(this, args); }
function collectGcFormFromUI(...args) { return LedgerFeatures.guarantors.collectGcFormFromUI.apply(this, args); }
function setGcFormReadonly(...args) { return LedgerFeatures.guarantors.setGcFormReadonly.apply(this, args); }
function renderGcFormList(...args) { return LedgerFeatures.guarantors.renderGcFormList.apply(this, args); }
function updateLoanFormBadge(...args) { return LedgerFeatures.loanForms.updateLoanFormBadge.apply(this, args); }
function switchView(...args) { return LedgerFeatures.shell.switchView.apply(this, args); }
function updateFabVisibility(...args) { return LedgerFeatures.shell.updateFabVisibility.apply(this, args); }
function toggleSidebar(...args) { return LedgerFeatures.shell.toggleSidebar.apply(this, args); }
function closeSidebar(...args) { return LedgerFeatures.shell.closeSidebar.apply(this, args); }
function updateSidebarToggleIcon(...args) { return LedgerFeatures.shell.updateSidebarToggleIcon.apply(this, args); }
function applySidebarState(...args) { return LedgerFeatures.shell.applySidebarState.apply(this, args); }
function restoreSidebarSections(...args) { return LedgerFeatures.cloud.restoreSidebarSections.apply(this, args); }
function collapseAllSidebarSections(...args) { return LedgerFeatures.shell.collapseAllSidebarSections.apply(this, args); }
function sortEntries(...args) { return LedgerFeatures.entries.sortEntries.apply(this, args); }
function getFiltered(...args) { return LedgerFeatures.entries.getFiltered.apply(this, args); }
function renderAdminTableHead(...args) { return LedgerFeatures.entries.renderAdminTableHead.apply(this, args); }
function renderPartyTableHead(...args) { return LedgerFeatures.settings.renderPartyTableHead.apply(this, args); }
function updatePartyGroupSortIndicators(...args) { return LedgerFeatures.settings.updatePartyGroupSortIndicators.apply(this, args); }
function renderPartyCategoryReport(...args) { return LedgerFeatures.reports.renderPartyCategoryReport.apply(this, args); }
function renderPartyGroupsTable(...args) { return LedgerFeatures.settings.renderPartyGroupsTable.apply(this, args); }
function insertPartyDetailRow(...args) { return LedgerFeatures.settings.insertPartyDetailRow.apply(this, args); }
function renderTable(...args) { return LedgerFeatures.entries.renderTable.apply(this, args); }
function refreshEntryViews(...args) { return LedgerFeatures.entries.refreshEntryViews.apply(this, args); }
function autoPrefixMobileNumber(...args) { return LedgerFeatures.identity.autoPrefixMobileNumber.apply(this, args); }
function normalizeMobile(...args) { return LedgerFeatures.identity.normalizeMobile.apply(this, args); }
function mobileInUse(...args) { return LedgerFeatures.shell.mobileInUse.apply(this, args); }
function buildSummaryHTML(...args) { return LedgerFeatures.shell.buildSummaryHTML.apply(this, args); }
function updateCategorySummary(...args) { return LedgerFeatures.settings.updateCategorySummary.apply(this, args); }
function renderCategoryMultiDropdown(...args) { return LedgerFeatures.settings.renderCategoryMultiDropdown.apply(this, args); }
function updateCatSelectedText(...args) { return LedgerFeatures.shell.updateCatSelectedText.apply(this, args); }
function showToast(...args) { return LedgerFeatures.shell.showToast.apply(this, args); }
function applyLogo(...args) { return LedgerFeatures.settings.applyLogo.apply(this, args); }
function updateCatTotal(...args) { return LedgerFeatures.shell.updateCatTotal.apply(this, args); }
function createCatSelect(...args) { return LedgerFeatures.shell.createCatSelect.apply(this, args); }
function createAmtInput(...args) { return LedgerFeatures.shell.createAmtInput.apply(this, args); }
function createRemoveBtn(...args) { return LedgerFeatures.shell.createRemoveBtn.apply(this, args); }
function updateRowBadge(...args) { return LedgerFeatures.entries.updateRowBadge.apply(this, args); }
function createRow(...args) { return LedgerFeatures.entries.createRow.apply(this, args); }
function removeRow(...args) { return LedgerFeatures.entries.removeRow.apply(this, args); }
function updateRemoveBtns(...args) { return LedgerFeatures.shell.updateRemoveBtns.apply(this, args); }
function getRowsData(...args) { return LedgerFeatures.entries.getRowsData.apply(this, args); }
function refreshAllSelects(...args) { return LedgerFeatures.shell.refreshAllSelects.apply(this, args); }
function resetRows(...args) { return LedgerFeatures.entries.resetRows.apply(this, args); }
function resetForm(...args) { return LedgerFeatures.shell.resetForm.apply(this, args); }
function populateForm(...args) { return LedgerFeatures.shell.populateForm.apply(this, args); }
function cancelEdit(...args) { return LedgerFeatures.shell.cancelEdit.apply(this, args); }
function updateLiveClock(...args) { return LedgerFeatures.shell.updateLiveClock.apply(this, args); }
function startLiveClock(...args) { return LedgerFeatures.shell.startLiveClock.apply(this, args); }
function stopLiveClock(...args) { return LedgerFeatures.shell.stopLiveClock.apply(this, args); }
function scheduleMidnightDateUpdate(...args) { return LedgerFeatures.shell.scheduleMidnightDateUpdate.apply(this, args); }
function populatePartyList(...args) { return LedgerFeatures.settings.populatePartyList.apply(this, args); }
function updateDashboard(...args) { return LedgerFeatures.shell.updateDashboard.apply(this, args); }
function animateNumber(...args) { return LedgerFeatures.shell.animateNumber.apply(this, args); }
function applyFilters(...args) { return LedgerFeatures.entries.applyFilters.apply(this, args); }
function clearFilters(...args) { return LedgerFeatures.entries.clearFilters.apply(this, args); }
function setDatePreset(...args) { return LedgerFeatures.shell.setDatePreset.apply(this, args); }
function resolvePreset(...args) { return LedgerFeatures.shell.resolvePreset.apply(this, args); }
function isSafeLogoData(...args) { return LedgerFeatures.settings.isSafeLogoData.apply(this, args); }
function renderLogoInto(...args) { return LedgerFeatures.settings.renderLogoInto.apply(this, args); }
function updateLogoPreview(...args) { return LedgerFeatures.settings.updateLogoPreview.apply(this, args); }
function applyDisplayPreferences(...args) { return LedgerFeatures.settings.applyDisplayPreferences.apply(this, args); }
function updateSettingsNavigation(...args) { return LedgerFeatures.settings.updateSettingsNavigation.apply(this, args); }
function ensureProfileSettings(...args) { return LedgerFeatures.identity.ensureProfileSettings.apply(this, args); }
function updateScrollHint(...args) { return LedgerFeatures.shell.updateScrollHint.apply(this, args); }
function updateAllScrollHints(...args) { return LedgerFeatures.shell.updateAllScrollHints.apply(this, args); }
function renderSettingsParties(...args) { return LedgerFeatures.settings.renderSettingsParties.apply(this, args); }
function renderSettingsCategories(...args) { return LedgerFeatures.settings.renderSettingsCategories.apply(this, args); }
function renderReportColSettings(...args) { return LedgerFeatures.reports.renderReportColSettings.apply(this, args); }
function getVisCols(...args) { return LedgerFeatures.shell.getVisCols.apply(this, args); }
function fmtDetail(...args) { return LedgerFeatures.shell.fmtDetail.apply(this, args); }
function renderReportInline(...args) { return LedgerFeatures.reports.renderReportInline.apply(this, args); }
function hasActiveReport(...args) { return LedgerFeatures.reports.hasActiveReport.apply(this, args); }
function renderSettingsLoan(...args) { return LedgerFeatures.loanForms.renderSettingsLoan.apply(this, args); }
function renderGcTermsSettings(...args) { return LedgerFeatures.guarantors.renderGcTermsSettings.apply(this, args); }
function renderSettingsUsers(...args) { return LedgerFeatures.settings.renderSettingsUsers.apply(this, args); }
function recordLogin(...args) { return LedgerFeatures.identity.recordLogin.apply(this, args); }
function updateUnreadBadge(...args) { return LedgerFeatures.messages.updateUnreadBadge.apply(this, args); }
function loadAutoSMS(...args) { return LedgerFeatures.storage.loadAutoSMS.apply(this, args); }
function saveAutoSMS(...args) { return LedgerFeatures.storage.saveAutoSMS.apply(this, args); }
function updateHeaderSMSBtn(...args) { return LedgerFeatures.shell.updateHeaderSMSBtn.apply(this, args); }
function loadAutoSMSCheckbox(...args) { return LedgerFeatures.storage.loadAutoSMSCheckbox.apply(this, args); }
function buildEntrySMSMessage(...args) { return LedgerFeatures.entries.buildEntrySMSMessage.apply(this, args); }
function openSMSApp(...args) { return LedgerFeatures.shell.openSMSApp.apply(this, args); }
function autoSendEntrySMS(...args) { return LedgerFeatures.entries.autoSendEntrySMS.apply(this, args); }
function getCloudDataPayload(...args) { return LedgerFeatures.cloud.getCloudDataPayload.apply(this, args); }
function applyCloudData(...args) { return LedgerFeatures.cloud.applyCloudData.apply(this, args); }
async function syncPushToCloud(...args) { return LedgerFeatures.cloud.syncPushToCloud.apply(this, args); }
async function syncPullFromCloud(...args) { return LedgerFeatures.cloud.syncPullFromCloud.apply(this, args); }
function setupRealtimeSync(...args) { return LedgerFeatures.cloud.setupRealtimeSync.apply(this, args); }
function saveCloudSettings(...args) { return LedgerFeatures.cloud.saveCloudSettings.apply(this, args); }
function clearCloudSettings(...args) { return LedgerFeatures.cloud.clearCloudSettings.apply(this, args); }
function setSyncStatus(...args) { return LedgerFeatures.cloud.setSyncStatus.apply(this, args); }
function updateCloudUI(...args) { return LedgerFeatures.cloud.updateCloudUI.apply(this, args); }
function setupAutoBackup(...args) { return LedgerFeatures.cloud.setupAutoBackup.apply(this, args); }
function cloudBackup(...args) { return LedgerFeatures.cloud.cloudBackup.apply(this, args); }
function cloudRestore(...args) { return LedgerFeatures.cloud.cloudRestore.apply(this, args); }
function updateDateFormatInfo(...args) { return LedgerFeatures.shell.updateDateFormatInfo.apply(this, args); }
function updateTotalEntriesCount(...args) { return LedgerFeatures.shell.updateTotalEntriesCount.apply(this, args); }
function getLoginRole(...args) { return LedgerFeatures.identity.getLoginRole.apply(this, args); }
function setLoginFormMode(...args) { return LedgerFeatures.identity.setLoginFormMode.apply(this, args); }
function showAdminLoginForm(...args) { return LedgerFeatures.identity.showAdminLoginForm.apply(this, args); }
function showPartyLoginForm(...args) { return LedgerFeatures.identity.showPartyLoginForm.apply(this, args); }
function doLogin(...args) { return LedgerFeatures.identity.doLogin.apply(this, args); }
function doLogout(...args) { return LedgerFeatures.identity.doLogout.apply(this, args); }
function updateUserBadge(...args) { return LedgerFeatures.identity.updateUserBadge.apply(this, args); }
function updateAdminButtons(...args) { return LedgerFeatures.identity.updateAdminButtons.apply(this, args); }
function showLoginForm(...args) { return LedgerFeatures.identity.showLoginForm.apply(this, args); }
function showSignupForm(...args) { return LedgerFeatures.identity.showSignupForm.apply(this, args); }
function showForgotForm(...args) { return LedgerFeatures.identity.showForgotForm.apply(this, args); }
function doSignup(...args) { return LedgerFeatures.identity.doSignup.apply(this, args); }
function showVerifyMobileForm(...args) { return LedgerFeatures.identity.showVerifyMobileForm.apply(this, args); }
function checkVerifyMobile(...args) { return LedgerFeatures.identity.checkVerifyMobile.apply(this, args); }
function completeVerifyMobile(...args) { return LedgerFeatures.identity.completeVerifyMobile.apply(this, args); }
function initApp(...args) { return LedgerFeatures.shell.initApp.apply(this, args); }
function persistAll(...args) { return LedgerFeatures.storage.persistAll.apply(this, args); }
function persistSession(...args) { return LedgerFeatures.identity.persistSession.apply(this, args); }
function refreshLoanBalancesForDay(...args) { return LedgerFeatures.loanForms.refreshLoanBalancesForDay.apply(this, args); }
function scheduleLoanBalanceRefresh(...args) { return LedgerFeatures.loanForms.scheduleLoanBalanceRefresh.apply(this, args); }
function resumeLoanBalanceRefresh(...args) { return LedgerFeatures.loanForms.resumeLoanBalanceRefresh.apply(this, args); }

// SOURCE: src/core/runtime.js
/** Ordered state loading, handler binding and application startup. Preserve statement order. */
const CLOUD_CFG_KEY = 'fm_cloud_config_v1';
let cloudCfg = loadCloudConfig();
let cloudAutoSyncTimer = null,
  autoBackupTimer = null,
  realtimeTimer = null;
const S = {
  entries: 'fm_entries_v20',
  parties: 'fm_parties_v19',
  categories: 'fm_categories_v19',
  logo: 'fm_logo_v10',
  reportCols: 'fm_report_cols_v10',
  users: 'fm_users_v3',
  session: 'fm_session_v1',
  messages: 'fm_messages_v1',
  loginHistory: 'fm_login_history_v1',
  moduleRecords: 'fm_module_records_v1',
  customModules: 'fm_custom_modules_v2',
  accounts: 'fm_accounts_v1',
  loanForms: 'fm_loan_forms_v1',
  loanPlans: 'fm_loan_plans_v1',
  loanTerms: 'fm_loan_terms_v1',
  guarantorChangeForms: 'fm_guarantor_change_forms_v1',
  loanTombstones: 'fm_loan_tombstones_v1',
  guarantorTerms: 'fm_guarantor_terms_v1'
};
// A write-ahead copy lets an interrupted restore be rolled back before data loads.
const AYM_RESTORE_JOURNAL = 'fm_restore_rollback_v1';
const AYM_RESTORE_KEYS = [S.entries, S.parties, S.categories, S.logo, S.reportCols, S.users, S.messages,
  S.moduleRecords, S.customModules, S.accounts, S.loanForms, S.loanPlans, S.loanTerms,
  S.guarantorChangeForms, S.guarantorTerms, S.loanTombstones, 'fm_section_kinds_v1', 'fm_entry_view_default_v1'];
function aymRestoreJournalRollback() {
  if (!window.__aymRestoreOwnJournal) throw new Error('Restore journal is not owned by this tab');
  const raw = localStorage.getItem(AYM_RESTORE_JOURNAL);
  if (raw === null) return true;
  const old = JSON.parse(raw);
  if (!old || !Array.isArray(old.values) || old.values.length !== AYM_RESTORE_KEYS.length ||
      old.values.some((row, i) => !Array.isArray(row) || row[0] !== AYM_RESTORE_KEYS[i] || (row[1] !== null && typeof row[1] !== 'string'))) throw new Error('Invalid restore journal');
  // Remove only changed keys first to make space even after a quota error.
  old.values.forEach(([key, value]) => { if (localStorage.getItem(key) !== value) localStorage.removeItem(key); });
  old.values.forEach(([key, value]) => { if (value !== null && localStorage.getItem(key) !== value) localStorage.setItem(key, value); });
  localStorage.removeItem(AYM_RESTORE_JOURNAL);
  return true;
}
function aymRestoreJournalBegin() {
  if (localStorage.getItem(AYM_RESTORE_JOURNAL) !== null) throw new Error('Restore recovery pending');
  const values = AYM_RESTORE_KEYS.map(key => [key, localStorage.getItem(key)]);
  localStorage.setItem(AYM_RESTORE_JOURNAL, JSON.stringify({ values }));
}
try { window.__aymRestoreRecoveryBlocked = localStorage.getItem(AYM_RESTORE_JOURNAL) !== null; }
catch (_) { window.__aymRestoreRecoveryBlocked = true; }
// A newly opened tab must never roll back a journal owned by another live tab.
// Recovery requires the user to close all other app tabs first.
window.aymRecoverInterruptedRestore = async function () {
  if (!window.__aymRestoreRecoveryBlocked) return false;
  if (!confirm('પહેલાં આ એપના બીજા બધા ટૅબ અને વિન્ડો બંધ કરો. પછી અધૂરા રીસ્ટોરને પાછું ફેરવવું છે?')) return false;
  if (!navigator.locks || typeof navigator.locks.request !== 'function') return false;
  try {
    return await navigator.locks.request('aym-restore-transaction-v1', { ifAvailable: true }, async function (lock) {
      if (!lock) return false;
      try {
        window.__aymRestoreOwnJournal = true;
        aymRestoreJournalRollback();
        window.__aymRestoreRecoveryBlocked = false;
        return true;
      } finally { window.__aymRestoreOwnJournal = false; }
    });
  } catch (_) { return false; }
};
document.addEventListener('DOMContentLoaded', function () {
  if (!window.__aymRestoreRecoveryBlocked) return;
  const root = document.getElementById('loginOverlay'); if (!root) return;
  const notice = document.createElement('div');
  notice.className = 'aym-restore-recovery-overlay';
  const message = document.createElement('p');
  message.textContent = 'અધૂરો રીસ્ટોર મળ્યો છે. આ એપના બીજા બધા ટૅબ અને વિન્ડો બંધ કર્યા પછી જ ડેટા પાછો લાવો.';
  const button = document.createElement('button'); button.type = 'button'; button.textContent = 'અધૂરો રીસ્ટોર પાછો ફેરવો';
  button.addEventListener('click', async function () {
    if (await window.aymRecoverInterruptedRestore()) location.reload();
    else { message.textContent = 'રીસ્ટોર હજી પાછો ફરી શક્યો નથી. બીજા ટૅબ બંધ કરો અને સ્ટોરેજ તપાસો.'; }
  });
  notice.append(message, button); document.body.appendChild(notice);
});
window.addEventListener('storage', function (event) {
  if (event.key !== AYM_RESTORE_JOURNAL || event.newValue === null || window.__aymRestoreOwnJournal) return;
  window.__aymRestoreRecoveryBlocked = true;
  try { currentSession = null; } catch (_) {}
  const app = document.getElementById('app'), login = document.getElementById('loginOverlay');
  if (app) app.classList.add('is-hidden'); if (login) login.classList.remove('is-hidden');
  showToast('અન્ય ટૅબમાં રીસ્ટોર થઈ રહ્યો છે. આ પાનું ફરી ખોલો.');
});

const D = {
  parties: [],
  categories: [],
  logo: {
    image: null,
    title: 'Ansar Yuva Mandal - Modasa'
  },
  reportCols: {
    date: !0,
    party: !0,
    category: !0,
    type: !0,
    amount: !0,
    paymentMode: !0,
    voucherNo: !0,
    remarks: !0
  },
  users: []
};
// True when the app is opened directly as a local file (file://), where same-origin server APIs are unreachable.
function isLocalFileMode() {
  try { return location.protocol === 'file:'; } catch (e) { return false; }
}
const load = (k, d) => {
  const fallback = () => JSON.parse(JSON.stringify(d));
  try {
    const raw = localStorage.getItem(k);
    if (!raw) return fallback();
    const value = JSON.parse(raw);
    const defaultValue = fallback();
    if (Array.isArray(defaultValue)) return Array.isArray(value) ? value : defaultValue;
    if (defaultValue === null) {
      return value === null || value && typeof value === 'object' && !Array.isArray(value) ? value : defaultValue;
    }
    if (defaultValue && typeof defaultValue === 'object') {
      return value && typeof value === 'object' && !Array.isArray(value) ? value : defaultValue;
    }
    return value;
  } catch (e) {
    try { if (typeof aymLog === 'function') aymLog('storage', 'load failed (corrupt data): ' + k, e && e.message); } catch (_) {}
    return fallback();
  }
};
const save = (k, d) => {
  if (window.__aymRestoreRecoveryBlocked) return false;
  try {
    localStorage.setItem(k, JSON.stringify(d));
    return true;
  } catch (e) {
    /* ડેટા સચવાયો નહીં — વપરાશકર્તાને સ્પષ્ટ ગુજરાતી સંદેશ + લોગ (ચૂપચાપ ગુમ ન થાય) */
    try { if (typeof aymLog === 'function') aymLog('storage', 'save failed: ' + k, e && e.message); } catch (_) {}
    try { window.__aymSaveFailCount = (window.__aymSaveFailCount || 0) + 1; } catch (_) {}
    try { if (typeof aymStorageWarn === 'function') aymStorageWarn(k); } catch (_) {}
    return false;
  }
};
let entries = load(S.entries, []),
  parties = load(S.parties, D.parties).map(p => ({
    ...p,
    id: p.id,
    name: p.name,
    mobile: p.mobile || '',
    fatherName: p.fatherName || '',
    guardianName: p.guardianName || '',
    address: p.address || '',
    occupation: p.occupation || '',
    guardianMobile: p.guardianMobile || '',
    personId: p.personId || '',
    email: p.email || '',
    village: p.village || '',
    kind: p.kind || '',
    registeredAt: p.registeredAt || ''
  })),
  categories = load(S.categories, D.categories).map(c => ({
    ...c,
    id: c.id,
    name: c.name,
    type: c.type || 'expense'
  })),
  logoSettings = (function (ls) {
    /* જૂનું નામ સેવ થયું હોય તો નવા નામ પર લાવો: "Ansar Yuva Mandal - Modasa" */
    try {
      var t = String((ls && ls.title) || '').trim();
      if (/^ansar\s+yuva\s+mandal\s*(,|•|-|–|—)\s*modasa$/i.test(t)) {
        ls.title = 'Ansar Yuva Mandal - Modasa';
        try { localStorage.setItem(S.logo, JSON.stringify(ls)); } catch (e2) {}
      }
    } catch (e) {}
    return ls;
  })(load(S.logo, D.logo)),
  reportColSettings = load(S.reportCols, D.reportCols),
  users = load(S.users, D.users),
  // A shared Party QR must never resume this browser's cached Admin session.
  // The normal boot path below clears the saved session and keeps the login
  // screen visible until the Party signs in and receives their cloud snapshot.
  currentSession = window.__aymRestoreRecoveryBlocked || new URLSearchParams(location.search).get('login') === 'party' ? null : load(S.session, null),
  messages = load(S.messages, []),
  loginHistory = load(S.loginHistory, []),
  moduleRecords = load(S.moduleRecords, []),
  customModules = load(S.customModules, []),
  loanForms = load(S.loanForms, []),
  loanTombstones = load(S.loanTombstones, []),
  guarantorChangeForms = load(S.guarantorChangeForms, []);
const DEFAULT_LOAN_PLANS = [{
  amount: 10000,
  fileCharge: 500,
  installments: 10,
  installmentAmount: 1000,
  lastAmount: 0,
  guarantors: 2,
  land: "---"
}, {
  amount: 15000,
  fileCharge: 750,
  installments: 12,
  installmentAmount: 1300,
  lastAmount: 700,
  guarantors: 2,
  land: "---"
}, {
  amount: 20000,
  fileCharge: 1000,
  installments: 15,
  installmentAmount: 1400,
  lastAmount: 400,
  guarantors: 2,
  land: "૧"
}, {
  amount: 30000,
  fileCharge: 1500,
  installments: 18,
  installmentAmount: 1700,
  lastAmount: 1100,
  guarantors: 2,
  land: "૧"
}, {
  amount: 40000,
  fileCharge: 2000,
  installments: 20,
  installmentAmount: 2000,
  lastAmount: 0,
  guarantors: 2,
  land: "૨"
}, {
  amount: 50000,
  fileCharge: 2500,
  installments: 20,
  installmentAmount: 2500,
  lastAmount: 0,
  guarantors: 2,
  land: "૧"
}];
const DEFAULT_LOAN_TERMS = ['લોન લેવા માટે અન્સાર યુવા મંડળમાં સભ્ય હોવુ જરૂરી છે.', 'સભાસદ લોન માટેની અરજી મહિનાની ગમે તે તારીખે કરી શકે છે.', 'લોન માટેની પ્રોસેસ પુરી થયા પછી જ લોન આપવામાં આવશે.', 'લોન માટેની અરજી જેની પહેલા આવશે તેને અરજી નંબર પ્રમાણે લોન આપવામાં આવશે અને લોન માટે અરજી કરનાર વ્યક્તિ પહેલા લોન લઈ ચુક્યો હોય તો બીજી અરજીઓ માંથી જેણે અન્સાર યુવા મંડળમાંથી એકપણ વખત લોન લીધેલ ન હોય તો તેને પહેલા પ્રાથમિકતા આપવામાં આવશે. (બંડોળ મુજબ…)', 'લોનની ફાઈલ ચાર્જની પહોંચ લીધા પછી લોનની રકમનો ચેક તથા કેશ આપવામાં આવશે.', 'લોનની રાશી, હપ્તા, ફાઈલ ચાર્જ તથા જમીન નીચે જણાવેલ કોષ્ટક પ્રમાણે આપવાના રહેશે. ફાઈલ ચાર્જ કુલ રાશિના ૫ % છે. ૧૦મી પૂરી થયા પછી અધૂરા મૂળ કે વધારાના હપ્તા પર મૂળ આખા હપ્તાના ૨૦% દંડ લાગશે.', 'આંશિક ચુકવણી હોય તોપણ દંડનો આધાર મૂળ આખો હપ્તો રહેશે. અધૂરી મૂળ રકમ શેડ્યૂલના છેલ્લા હપ્તા પછીના મહિનામાં ખસેડાશે. તે વધારાનો હપ્તો પણ ૧૦મી સુધી પૂરો ન ભરાય તો ૧૧મીથી ફરી મૂળ આખા હપ્તાના ૨૦% દંડ લાગશે.', 'દર મહિનાની ૧ થી ૧૦ તારીખ સુધીમાં હપ્તો ભરવાનો રહેશે. ૧૧મીથી ડયુ અને દંડ દેખાશે. લોન ૧–૧૫ તારીખે આપો તો પહેલો હપ્તો આવતા મહિનાની ૧૦મી; ૧૬–૩૧ તારીખે આપો તો બીજા મહિનાની ૧૦મી. બધા હપ્તા અને બધા દંડ ચૂકવાય ત્યારે લોન પૂર્ણ ગણાશે.', 'જો કોઈ સભ્યએ તારીખ ૧ થી ૧૫ સુધીમાં લોન લે છે તો તેણે તે પછીના મહિનાની ૧ થી ૧૦ તારીખ સુધીમાં હપ્તો ભરવાનો રહેશે અને તારીખ ૧૬ થી ૩૧ સુધીમાં લોન લે છે તો તેણે ૧ મહિના પછીના બીજા મહિનાની ૧ થી ૧૦ તારીખ સુધીમાં હપ્તો ભરવાનો રહેશે.', 'લોનની અરજીના કોમ સાથે બે જમીનદારનો ઉલ્લેખ કરવાનો રહેશે અને સાથે જમીનદારના આધારકાર્ડ અથવા સુટશીકાર્ડની ઝેરોક્ષ તેમની સહી કરાવીને આપવાની રહેશે.', 'જમીનદારપશવયનો (૧૮ વર્ષથી ઉપરના) અન્સાર યુવા મંડળના સભ્ય હોવો જોઈએ.', 'જમીનદારની અન્સાર યુવા મંડળમાં કોઈ લોન ચાલુ ન હોવી જોઈએ તથા જમીનદાર અન્સાર યુવા મંડળમાં કોઈ લોનમાં જમીનદાર તરીકે ન હોવો જોઈએ.', 'આકસ્મિક સંજોગોમાં જમીન બદલી શકાશે અને લોન લેનારે જમીનદાર બદલવાનું ફોર્મ ભરવાનું રહેશે.', 'જો સળંગ ૩ હપ્તા લોન લેનાર તરફથી નહી ભરવામાં આવે તો જમીનદારને લેખિતમાં અરજી કરવામાં આવશે જો ત્યારબાદ પણ લોન લેનાર હપ્તો નહી ભરે તો જમીનદારના જમા સભ્ય ફી માંથી લોનના હપ્તાની રકમ વસુલ કરવામાં આવશે.', 'અન્સાર યુવા મંડળમાં જોડાયેલ ૧૮ વર્ષથી નીચેના સભ્યોને જે લોન લેવી હોય તો તેના વાલીના નામે લોન આપવામાં આવશે અને લોન ભરપાઈ કરવાની સંપૂર્ણ જવાબદારી લોન લેનારના વાલીની રહેશે.', 'અન્સાર યુવા મંડળમાં જોડાતાં નવા સભ્યોને તેમના સભ્ય કી પ્રમાણે એક વર્ષ પછી લોન આપવામાં આવશે જો વધુમાં વધુ લોન મેળવવા માંગતા હોય તો મંડળી ચાલુ થયેથી આજ દીન સુધી બધી જ સભ્યપદ કી ભરવાની રહેશે અને ત્યારબાદ તેને નિયમ મુજબ લોન મળશે.', 'અન્સાર યુવા મંડળમાંથી આપેલ લોનની લેવડ-દેવડ તથા અન્ય કોઈ કામ-કાજ બાબતે અન્સાર યુવા મંડળ કમિટીનો નિર્ણય અખરી રહેશે.', 'લોન લેનાર વ્યક્તિએ અન્સાર યુવા મંડળના લોનને લગતા દરેક પ્રકારના જેતે વખતના નીતિ નિયમોનું પાલન કરવા બંધાયેલ રહેશે.'];
const DEFAULT_GUARANTOR_TERMS = ['નવા જામીનદારે અન્સાર યુવા મંડળના સભ્ય હોવા જરૂરી છે.', 'નવા જામીનદારની અન્સાર યુવા મંડળમાં કોઈ ચાલુ લોન ન હોવી જોઈએ.', 'નવા જામીનદાર અન્ય કોઈ ચાલુ લોનમાં જામીનદાર તરીકે ન હોવા જોઈએ.', 'નવા જામીનદારના આધારકાર્ડ અથવા સુટશીકાર્ડની ઝેરોક્ષ તેમની સહી કરાવીને આપવાની રહેશે.', 'જો લોન લેનાર સળંગ ૩ હપ્તા ન ભરે તો નવા જામીનદારના જમા સભ્ય ફી માંથી લોનની રકમ વસુલ કરવામાં આવશે.', 'જમીનદાર બદલવાની અરજી મંડળના કારોબારી મેમ્બર્સની મંજૂરી પછી જ ગ્રાહ્ય થશે.', 'આ ફેરફાર નિયમો અનુસાર અન્સાર યુવા મંડળ કમિટીના નિર્ણય સાથે અંતિમ રહેશે.'];
let LOAN_PLANS = load(S.loanPlans, DEFAULT_LOAN_PLANS).map(p => ({
  ...p
}));
let LOAN_TERMS = normalizeLoanTerms(load(S.loanTerms, DEFAULT_LOAN_TERMS));
let GC_TERMS = Array.isArray(load(S.guarantorTerms, DEFAULT_GUARANTOR_TERMS)) ? load(S.guarantorTerms, DEFAULT_GUARANTOR_TERMS) : DEFAULT_GUARANTOR_TERMS.slice();
let editingLoanForm = null;
/* v1.2.173 — the signature pad and the online form live in party-requests.js and
   read/write the editor through window.editingLoanForm. A plain `let` kept that
   door shut, so a signature drawn on the phone was dropped before it was ever
   sent: the same object is now reachable, one source of truth, no copy. */
try {
  Object.defineProperty(window, 'editingLoanForm', {
    configurable: true,
    get: function () { return editingLoanForm; },
    set: function (v) { editingLoanForm = v; }
  });
} catch (_) {}
let selectedLoanPlanIdx = -1;
let loanFormGuarantorCount = 2;
let sortState = {
  key: 'date',
  direction: 'desc'
};
let detailedViewActive = false;
let expandedPartyGroups = new Set();
let partyGroupSortState = {
  key: 'latest',
  direction: 'desc'
};
let currentModuleId = null;
const uid = () => Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8),
  $ = s => document.querySelector(s),
  dateKey = date => {
    const y = date.getFullYear(),
      m = String(date.getMonth() + 1).padStart(2, '0'),
      d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  },
  todayStr = () => dateKey(new Date()),
  fmtDate = d => {
    if (d == null || d === '') return '—';
    const date = d instanceof Date ? new Date(d.getTime()) : typeof d === 'number' ? new Date(d) : /^\d{4}-\d{2}-\d{2}$/.test(String(d).trim()) ? new Date(String(d).trim() + 'T00:00:00') : new Date(d);
    if (!Number.isFinite(date.getTime())) return '—';
    const l = (typeof window.aymGetLang === 'function' ? window.aymGetLang() : '') || (function () { try { return localStorage.getItem('aym_lang_v1'); } catch (_) { return ''; } })() || 'en';
    const loc = l === 'gu' ? 'gu-IN' : (l === 'hi' ? 'hi-IN' : 'en-IN');
    return date.toLocaleDateString(loc, {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  },
  fmtAmt = a => {
    const value = typeof a === 'string' ? a.replace(/[₹,\s]/g, '') : a;
    const amount = Number(value);
    return (Number.isFinite(amount) ? amount : 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  },
  esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]),
  getParty = id => parties.find(p => p.id === id),
  getCat = id => categories.find(c => c.id === id),
  findParty = n => {
    const t = n.trim().toLowerCase();
    return t ? parties.find(p => p.name.trim().toLowerCase() === t) : void 0;
  };
let activeFilters = {
    categories: new Set(),
    startDate: '',
    endDate: '',
    partyName: '',
    accountType: 'all'
  },
  tempLogo = null,
  quickCatType = 'income',
  partyCategoryReturnTarget = '',
  currentView = 'home';
const SYNC_LOG_KEY = 'fm_sync_log_v1';
window.clearSyncLog = LedgerFeatures.cloud.clearSyncLog;
window.renderSyncLog = renderSyncLog;
/* ===== લોન સેટિંગ્સ (P0–P3 fixpack) ===== */
const AYM_LOAN_CFG_KEY = 'fm_loan_settings_v1';
const DEFAULT_LOAN_CFG = {
  penaltyPercent: 20, penaltyBase: 'full', dueDay: 10, cutoffDay: 15, assessDay: 11, graceDays: 0, /* D1: penalty on the full installment */
  penaltyCapMonths: 0, oneLoanPerMember: 1, minGuarantors: 2, reminders: 1,
  reminderDays: 3, fileChargeCatId: '', excludePendingTotals: 1, cfgVersion: 1, updatedAt: '',
  interestNote: 'ખાસ નોંધ: આ લોન દરમિયાન બંને પક્ષ તરફથી કોઈ પણ પ્રકારનું વ્યાજનું લેવળ-દેવળ થતું નથી.',
  formNote: 'નોંધ: શરૂઆતથી જોડાયેલ સભ્યએ જણાવ્યા પ્રમાણે જામીન આપવાના રહેશે. નવા સભ્યોએ કારોબારી મેમ્બર્સના જણાવ્યા અનુસાર જામીન આપવાના રહેશે તથા ૫૦,૦૦૦/- ની લોન માટે લોન લેનારની અને એક જામીનદારની સભ્ય ફી મળી કુલ રૂ. ૫૨,૦૦૦/- થવી જોઈએ.'
};
let LOAN_CFG = (function(){
  try { return Object.assign({}, DEFAULT_LOAN_CFG, JSON.parse(localStorage.getItem(AYM_LOAN_CFG_KEY) || '{}')); }
  catch(e){ return Object.assign({}, DEFAULT_LOAN_CFG); }
})();
function aymLoanCfg(){ return LOAN_CFG; }
function aymLoanSaveCfg(){
  LOAN_CFG.cfgVersion = (Number(LOAN_CFG.cfgVersion) || 0) + 1;
  LOAN_CFG.updatedAt = new Date().toISOString();
  try { localStorage.setItem(AYM_LOAN_CFG_KEY, JSON.stringify(LOAN_CFG)); } catch(e){}
}
/* ફાઇલ ચાર્જની આવક એન્ટ્રી સંપૂર્ણ મેન્યુઅલ રાખવામાં આવી છે (ડબલ એન્ટ્રી અટકાવવા).
   જૂની સેવ થયેલી કોઈ એન્ટ્રીને હાથ લગાડ્યા વગર સલામત no-op રાખેલ છે. */
window.aymSyncLoanFileChargeEntry = function(){
  return null;
};
/* ===== લોન મોડ્યુલની ઓળખ — સ્પષ્ટ પસંદગી પહેલાં; જૂના IDs માટે નામ/કેટેગરી ===== */
function aymIsLoanModule(m){
  if (!m) return false;
  if (m.isLoanModule === true) return true;
  if (m.isLoanModule === false) return false;
  if (m.kind === 'loan') return true;
  if (m.kind && m.kind !== 'general') return false;
  if (m.distBehaviour) return false;
  try {
    const name = aymLoanName(m.name);
    if (name.indexOf('લોન') >= 0 || name.indexOf('loan') >= 0) return true;
    if (aymLoanGivenName(getCat(m.givenCatId))) return true;
  } catch (e) {}
  return false;
}
window.aymIsLoanModule = aymIsLoanModule;
/* Only adopt linked legacy data. A standalone category never creates a module. */
function aymResolveGivenModule(catId){
  const direct = findModuleByGivenCat(catId);
  if (direct) return direct;
  const c = getCat(catId);
  if (c && aymLoanGivenName(c)) {
    try { ensureLoanModule(); return findModuleByGivenCat(catId) || null; } catch (e) { return null; }
  }
  return null;
}
/* Existing legacy modules are recognized in place; no new module is seeded. */
(function aymMigrateLoanModuleFlag(){
  try {
    var changed = false;
    (customModules || []).forEach(function (m) {
      if (m && m.isLoanModule !== true && m.isLoanModule !== false && aymIsLoanModule(m)) { m.isLoanModule = true; changed = true; }
    });
    if (changed) { try { save(S.customModules, customModules); } catch (e) {} }
  } catch (e) {}
})();
/* Legacy linked flags are deletion seeds, never user-facing history. Resolve
   either side of row-ID links; a voucher or cloud ID alone is not a row link. */
function aymLoanVoidFlag(x){
  if (window.AYMLoanStore && typeof window.AYMLoanStore.deletionFlag === 'function') return window.AYMLoanStore.deletionFlag(x);
  return !!(x && (x.voided === true || x.voided === 'true' || x.deleted === true || x.deleted === 'true' || x.isDeleted === true || x.deletedAt || ['void','voided','cancelled','canceled','withdrawn','deleted'].indexOf(String(x.status || '').trim().toLowerCase()) >= 0));
}
function aymLoanDeletedId(kind, id){
  if (!kind || !id || typeof loanTombstones === 'undefined' || !Array.isArray(loanTombstones)) return false;
  return loanTombstones.some(function (t) { return t && t.kind === kind && String(t.id) === (kind === 'application' ? String(id).trim().toLowerCase() : String(id)); });
}
window.aymLoanDeletedId = aymLoanDeletedId;
function aymIsVoidedLoanRecord(rec, formsIn){
  if (!rec) return false;
  if (aymLoanVoidFlag(rec) || aymLoanDeletedId('record', rec.id) || aymLoanDeletedId('form', rec.loanFormId)) return true;
  var forms = Array.isArray(formsIn) ? formsIn : (typeof loanForms !== 'undefined' && Array.isArray(loanForms) ? loanForms : []);
  return forms.some(function (f) { return f && aymLoanVoidFlag(f) && ((rec.loanFormId && f.id === rec.loanFormId) || (rec.id && f.moduleRecordId === rec.id)); });
}
function aymIsVoidedLoanForm(f){
  if (!f) return false;
  if (aymLoanVoidFlag(f) || aymLoanDeletedId('form', f.id) || aymLoanDeletedId('record', f.moduleRecordId) || aymLoanDeletedId('entry', f.entryId)) return true;
  var records = typeof moduleRecords !== 'undefined' && Array.isArray(moduleRecords) ? moduleRecords : [];
  var rec = records.find(function (r) { return r && ((f.moduleRecordId && r.id === f.moduleRecordId) || (f.id && r.loanFormId === f.id)); });
  if (aymIsVoidedLoanRecord(rec)) return true;
  var rows = typeof entries !== 'undefined' && Array.isArray(entries) ? entries : [];
  return rows.some(function (e) { return e && aymLoanVoidFlag(e) && ((f.entryId && e.id === f.entryId) || (f.id && e.loanFormId === f.id && e.type === 'expense')); });
}
function aymIsVoidedLoanEntry(e, formsIn, recordsIn){
  if (!e) return false;
  if (aymLoanVoidFlag(e) || aymLoanDeletedId('entry', e.id) || aymLoanDeletedId('form', e.loanFormId) || aymLoanDeletedId('record', e.linkedRecordId)) return true;
  var forms = Array.isArray(formsIn) ? formsIn : (typeof loanForms !== 'undefined' && Array.isArray(loanForms) ? loanForms : []);
  var records = Array.isArray(recordsIn) ? recordsIn : (typeof moduleRecords !== 'undefined' && Array.isArray(moduleRecords) ? moduleRecords : []);
  var form = e.loanFormId ? forms.find(function (f) { return f && f.id === e.loanFormId; }) : null;
  if (!form && e.id) form = forms.find(function (f) { return f && f.entryId === e.id; });
  var rec = e.linkedRecordId ? records.find(function (r) { return r && r.id === e.linkedRecordId; }) : null;
  if (!rec && e.id) rec = records.find(function (r) { return r && (r.expenseEntryId === e.id || (Array.isArray(r.payments) && r.payments.some(function (p) { return p && p.incomeEntryId === e.id; }))); });
  if (aymLoanVoidFlag(form) || aymIsVoidedLoanRecord(rec, forms)) return true;
  if (rec && Array.isArray(rec.payments)) {
    var payment = e.linkedPaymentId ? rec.payments.find(function (p) { return p && p.id === e.linkedPaymentId; }) : null;
    if (!payment && e.id) payment = rec.payments.find(function (p) { return p && p.incomeEntryId === e.id; });
    if (payment && payment.voidedBy) return true;
  }
  return false;
}
window.aymIsVoidedLoanRecord = aymIsVoidedLoanRecord;
window.aymIsVoidedLoanForm = aymIsVoidedLoanForm;
window.aymIsVoidedLoanEntry = aymIsVoidedLoanEntry;
/* Migrate existing Void/cancelled rows to permanent identifiers on boot. */
if (typeof aymPurgeLocalLoanData === 'function') aymPurgeLocalLoanData();
/* ===== Pending લોન અરજીની એન્ટ્રી સરવાળામાં ગણવી કે નહીં (Settings ટૉગલ) =====
 નિયમ: જે એન્ટ્રી લોન ફોર્મ સાથે જોડાયેલી છે (loanFormId) અને તે ફોર્મ હજુ
   Accepted થયું નથી (Pending / Draft / Rejected) તે યાદીમાં દેખાતી રહેશે,
 પણ જ્યાં સુધી LOAN_CFG.excludePendingTotals ચાલુ હોય ત્યાં સુધી કોઈપણ
 આવક/ખર્ચ/કેટેગરીના સરવાળામાં ગણાશે નહીં. Void હંમેશા બહાર રહે છે. */
function aymIsPendingLoanEntry(e){
  try {
    if (!e || !e.loanFormId) return false;
    var f = null;
    try { f = loanForms.find(function (x) { return x && x.id === e.loanFormId; }); } catch (err) { f = null; }
    if (!f || aymLoanVoidFlag(f)) return false;
    return f.status !== 'accepted';
  } catch (err) { return false; }
}
function aymExcludedFromTotals(e){
  try {
    if (aymIsVoidedLoanEntry(e)) return true;
    if (LOAN_CFG && Number(LOAN_CFG.excludePendingTotals) === 0) return false;
    return aymIsPendingLoanEntry(e);
  } catch (err) { return false; }
}
function aymPendingBadge(e){
  if (aymIsVoidedLoanEntry(e)) return '';
  return aymIsPendingLoanEntry(e) ? ' <span class="badge pending-loan-entry-badge">⏳ Pending</span>' : '';
}
function aymExportEntryRemarks(e){
  return String(e && e.remarks || '');
}
window.aymToggleExcludePending = function (on){
  LOAN_CFG.excludePendingTotals = on ? 1 : 0;
  aymLoanSaveCfg();
  try { if (typeof refreshEntryViews === 'function') refreshEntryViews(); } catch (err) {}
  try { if ((typeof isParty === 'function' && isParty()) || (typeof isViewer === 'function' && isViewer())) updatePartyDashboard(); } catch (err) {}
  try { showToast(on ? '✅ Pending લોન રકમ હવે સરવાળામાં ગણાશે નહીં' : '✅ Pending લોન રકમ હવે સરવાળામાં ગણાશે'); } catch (err) {}
};
function loanPenaltyPct(rec){
  var raw = (rec && rec.penaltyPercent !== null && rec.penaltyPercent !== undefined && rec.penaltyPercent !== '') ? Number(rec.penaltyPercent) : NaN;
  if (!Number.isFinite(raw) || raw < 0) {
    raw = (typeof LOAN_CFG !== 'undefined' && LOAN_CFG && LOAN_CFG.penaltyPercent !== null && LOAN_CFG.penaltyPercent !== undefined && LOAN_CFG.penaltyPercent !== '') ? Number(LOAN_CFG.penaltyPercent) : NaN;
  }
  return (Number.isFinite(raw) && raw >= 0) ? raw : 20;
}
function aymMergeById(localArr, remoteArr){
  if (window.AYMLoanStore && typeof window.AYMLoanStore.mergeById === 'function') return window.AYMLoanStore.mergeById(localArr, remoteArr);
  var map = {};
  (localArr || []).forEach(function(x){ if (x && x.id) map[x.id] = x; });
  (remoteArr || []).forEach(function(x){
    if (!x || !x.id) return;
    var cur = map[x.id];
    if (!cur || (aymLoanVoidFlag(x) !== aymLoanVoidFlag(cur) ? aymLoanVoidFlag(x) : String(x.updatedAt || x.submittedAt || x.createdAt || '') >= String(cur.updatedAt || cur.submittedAt || cur.createdAt || ''))) map[x.id] = x;
  });
  return Object.keys(map).map(function(k){ return map[k]; });
}
const LOAN_PENALTY_PERCENT = loanPenaltyPct();
window.recalcModuleInstallment = LedgerFeatures.accounts.recalcModuleInstallment;
window.renderSettingsModules = renderSettingsModules;
window.addCustomModule = LedgerFeatures.accounts.addCustomModule;
window.startEditModule = LedgerFeatures.accounts.startEditModule;
window.saveEditModule = LedgerFeatures.accounts.saveEditModule;
window.deleteCustomModule = LedgerFeatures.accounts.deleteCustomModule;
window.selectEntryLoanPenalty = LedgerFeatures.loanForms.selectEntryLoanPenalty;
window.openEntryPenaltyPicker = LedgerFeatures.accounts.openEntryPenaltyPicker;
window.closeEntryPenaltyPicker = LedgerFeatures.accounts.closeEntryPenaltyPicker;
window.refreshEntryModulePanel = refreshEntryModulePanel;
window.refreshEntryLoanPanel = refreshEntryModulePanel;
/* નવી એન્ટ્રી મોડલમાં લોન સ્લેબ પસંદ થાય: પસંદગી રો પર સંગ્રહાય અને રકમ સ્લેબ પ્રમાણે ભરાય */
window.aymEntryLoanPlanChange = function (sel) {
  try {
    /* સિલેક્ટ પેનલ (#entryLoanPanel) માં રહેલું છે, રોમાં નહીં —
 એટલે data-row-idx પરથી સંબંધિત કેટેગરી-રો શોધવી */
    const idx = Number(sel.getAttribute('data-row-idx'));
    const rows = document.querySelectorAll('#categoryAmountRows .category-amount-row');
    const row = rows[idx];
    if (!row) return;
    const pi = parseInt(sel.value, 10);
    if (pi >= 0 && LOAN_PLANS[pi]) {
      row.dataset.loanPlanIdx = String(pi);
      const amt = row.querySelector('.amt-input');
      if (amt) {
        amt.value = LOAN_PLANS[pi].amount;
        amt.dispatchEvent(new Event('input', { bubbles: true }));
      } else updateCatTotal();
    } else {
      delete row.dataset.loanPlanIdx;
      updateCatTotal();
    }
  } catch (e) {}
};
document.getElementById('entryDate').addEventListener('change', refreshEntryModulePanel);
window.renderCustomModuleTable = renderCustomModuleTable;
window.openModuleRecordForm = LedgerFeatures.accounts.openModuleRecordForm;
window.openCustomModuleForm = window.openModuleRecordForm;
window.openModuleForm = LedgerFeatures.accounts.openModuleForm;
window.editModuleRecord = LedgerFeatures.accounts.editModuleRecord;
window.closeModuleForm = LedgerFeatures.accounts.closeModuleForm;
window.saveModuleRecord = LedgerFeatures.accounts.saveModuleRecord;
window.openModulePaymentForm = LedgerFeatures.accounts.openModulePaymentForm;
window.refreshModulePaymentTarget = LedgerFeatures.accounts.refreshModulePaymentTarget;
window.openInstallmentPenaltyPayment = LedgerFeatures.accounts.openInstallmentPenaltyPayment;
window.closeModulePaymentForm = LedgerFeatures.accounts.closeModulePaymentForm;
window.saveModulePayment = LedgerFeatures.accounts.saveModulePayment;
window.deleteModulePayment = LedgerFeatures.accounts.deleteModulePayment;
window.openModuleDetail = LedgerFeatures.accounts.openModuleDetail;
window.closeModuleDetail = LedgerFeatures.accounts.closeModuleDetail;
window.deleteModuleRecord = LedgerFeatures.accounts.deleteModuleRecord;
window.updatePartyDashboard = updatePartyDashboard;
window.downloadMyData = LedgerFeatures.reports.downloadMyData;

/* ===== નામ ફિલ્ટર ===== */

window.sanitizePlanIdx = sanitizePlanIdx;

/* LOAN FORM */

window.selectLoanPlan = LedgerFeatures.loanForms.selectLoanPlan;
window.onGuarantorNameInput = LedgerFeatures.guarantors.onGuarantorNameInput;
window.addLoanFormGuarantorSlot = LedgerFeatures.guarantors.addLoanFormGuarantorSlot;
window.removeLoanFormGuarantorSlot = LedgerFeatures.guarantors.removeLoanFormGuarantorSlot;
window.updateLoanFormGuarantorDatalist = updateLoanFormGuarantorDatalist;
window.renderLoanTermsList = renderLoanTermsList;
window.toggleLoanTerms = LedgerFeatures.loanForms.toggleLoanTerms;
window.startNewLoanForm = LedgerFeatures.loanForms.startNewLoanForm;
window.saveLoanFormDraft = LedgerFeatures.loanForms.saveLoanFormDraft;
window.collectLoanFormFromUI = LedgerFeatures.loanForms.collectLoanFormFromUI;
window.submitLoanForm = LedgerFeatures.loanForms.submitLoanForm;
window.acceptLoanForm = LedgerFeatures.loanForms.acceptLoanForm;
window.closeLoanAcceptModal = LedgerFeatures.loanForms.closeLoanAcceptModal;
window.recalcLoanAcceptDates = LedgerFeatures.loanForms.recalcLoanAcceptDates;
window.confirmLoanAccept = LedgerFeatures.loanForms.confirmLoanAccept;
window.banLoanForm = LedgerFeatures.loanForms.banLoanForm;
window.rejectLoanForm = window.banLoanForm;
window.openLoanFormById = LedgerFeatures.loanForms.openLoanFormById;
window.backToLoanFormList = LedgerFeatures.loanForms.backToLoanFormList;
window.deleteCurrentLoanForm = LedgerFeatures.loanForms.deleteCurrentLoanForm;
window.deleteLoanForm = LedgerFeatures.loanForms.deleteLoanForm;
window.renderLoanFormsList = renderLoanFormsList;
window.loadLoanFormIntoUI = LedgerFeatures.loanForms.loadLoanFormIntoUI;
/* the Party inbox opens the ledger form for an application it received, so the
   loan slab has to be resolvable from outside this file - LOAN_PLANS itself is a
   block-scoped binding and never reaches window */
window.aymLoanPlanIndexForAmount = function (amount) {
  try {
    var want = Number(amount || 0);
    if (!want || !Array.isArray(LOAN_PLANS)) return -1;
    return LOAN_PLANS.findIndex(function (plan) { return Number(plan.amount) === want; });
  } catch (_) { return -1; }
};

/* ==================================================================
   v1.2.174 — લોનનું એક જ ઢાંચો: AYMLoanCore
   ------------------------------------------------------------------
   લોનનાં ત્રણ સ્તર હતાં અને ત્રણે પોતપોતાની ભાષા બોલતાં:
     · સર્વરની અરજી  pending / reviewing / approved / rejected / withdrawn
     · લેજરનું ફોર્મ draft / pending / accepted / rejected
     · પાર્ટીની સ્ક્રીન મોકલ્યું / જોયું / નિર્ણય
   એટલે એક જ લોનને ત્રણ નામ મળતાં અને એડમિન/પાર્ટી બંને ગૂંચવાતાં.
   હવે આ એક જ જગ્યાએ નક્કી થાય છે કે——
     ૧. અરજી કયા પડાવ પર છે (stage),
     ૨. કઈ સ્થિતિ પછી કંઈ બદલાઈ શકે નહીં (final),
     ૩. એડમિન કઈ સ્થિતિમાં જ આગળ વધારી શકે (movesFor),
     ૪. કઈ અરજી લેજરમાં નાખી શકાય (canBook) — એક જ દરવાજો,
     ૫. કઈ રકમનો સ્લેબ કયો (planIndexForAmount).
   બાકીની બધી સ્ક્રીન અહીંથી જ વાંચે છે; કોઈ સ્ક્રીન પોતાની પોતાની યાદી
   રાખતી નથી. */
window.AYMLoanCore = (function () {
  'use strict';
  /* અરજી(સર્વર)ની સ્થિતિ — એ જ શબ્દો પાર્ટી અને એડમિન બંને સ્ક્રીન પર */
  var CLOUD_LABEL = { pending: 'નવી', reviewing: 'તપાસમાં', approved: 'મંજૂર', rejected: 'નામંજૂર', withdrawn: 'પાછી ખેંચેલી' };
  /* લેજરના લોન ફોર્મની સ્થિતિ — અલગ શબ્દો, પણ એ જ ઢાંચામાં */
  var LEDGER_LABEL = { draft: 'ડ્રાફ્ટ', pending: 'મંજૂરી બાકી', accepted: 'ચાલુ', rejected: 'નામંજૂર' };
  /* એડમિન આગળ કઈ સ્થિતિમાં જ લઈ જઈ શકે — બાકીની બધી ચાલ બંધ */
  var MOVES = { pending: ['reviewing', 'approved', 'rejected'], reviewing: ['pending', 'approved', 'rejected'], approved: [], rejected: [], withdrawn: [] };
  /* નિર્ણય પછી કંઈ બદલાતું નથી */
  var FINAL = ['approved', 'rejected', 'withdrawn'];
  /* અરજીથી લોન સુધીની એક જ સીડી */
  var STAGES = ['draft', 'submitted', 'seen', 'approved', 'booked', 'repaying', 'closed', 'rejected', 'withdrawn'];
  var STAGE_LABEL = {
    draft: 'ડ્રાફ્ટ', submitted: 'નવી (બાકી)', seen: 'એડમિને જોયું',
    approved: 'મંજૂર — લેજરમાં નાખવાની બાકી', booked: 'લેજરમાં નાખેલી',
    repaying: 'હપ્તા ચાલુ', closed: 'પૂરી થયેલી', rejected: 'નામંજૂર', withdrawn: 'પાછી ખેંચેલી'
  };
  function isCloudRow(x) { return !!(x && x.form_type); }
  function stage(x) {
    if (!x) return 'draft';
    if (isCloudRow(x)) {
      if (x.status === 'withdrawn') return 'withdrawn';
      if (x.status === 'rejected') return 'rejected';
      if (x.status === 'pending') return 'submitted';
      if (x.status === 'reviewing') return 'seen';
      return x.applied_at ? 'booked' : 'approved';
    }
    if (x.status === 'draft') return 'draft';
    if (x.status === 'rejected') return 'rejected';
    if (x.status === 'pending') return 'submitted';
    try {
      if (typeof LedgerFeatures !== 'undefined' && LedgerFeatures.loanForms &&
          typeof LedgerFeatures.loanForms.isLoanFormCompleted === 'function' &&
          LedgerFeatures.loanForms.isLoanFormCompleted(x)) return 'closed';
      var rec = null;
      if (typeof moduleRecords !== 'undefined' && Array.isArray(moduleRecords)) {
        for (var i = 0; i < moduleRecords.length; i++) {
          if (moduleRecords[i] && moduleRecords[i].id === x.moduleRecordId) { rec = moduleRecords[i]; break; }
        }
      }
      if (rec && typeof getRecordOutstanding === 'function' && Number(rec.amount) > 0 &&
          getRecordOutstanding(rec) < Number(rec.amount) - 0.005) return 'repaying';
    } catch (_) {}
    return 'booked';
  }
  function stageLabel(x) { return STAGE_LABEL[stage(x)] || ''; }
  function isFinal(status) { return FINAL.indexOf(String(status)) >= 0; }
  function movesFor(status) { return (MOVES[String(status)] || []).slice(); }
  /* એક જ દરવાજો: અરજી લેજરમાં નાખી શકાય કે નહીં. લેજર પોતે પણ જુએ છે કે એ
     અરજી પહેલેથી બુક થઈ ગઈ છે — ક્લાઉડની નોંધ નિષ્ફળ જાય તો પણ બીજી લોન ન બને. */
  function canBook(row) {
    if (!row || row.form_type !== 'loan_application') return { ok: false, error: 'not_loan', message: 'ફક્ત લોન અરજી લેજરમાં નાખી શકાય' };
    if (row.status !== 'approved') return { ok: false, error: 'not_approved', message: 'પહેલા અરજી મંજૂર કરો' };
    if (row.applied_at && !row.id) return { ok: false, error: 'already', message: 'આ અરજી પહેલેથી લેજરમાં નાખેલી છે' };
    if (!row.id) return { ok: false, error: 'missing_id', message: 'અરજીની ઓળખ મળી નથી — ફરી તપાસો' };
    if (typeof window.aymprBookedLoanFor === 'function') {
      var booked = window.aymprBookedLoanFor(row.id);
      if (booked) return { ok: false, error: 'already', entryId: booked.entryId || '', recordId: booked.recordId || '', formId: booked.id || '', comNo: booked.comNo || '', voided: !!booked.voided, message: booked.voided ? 'આ અરજીની લોન ડિલીટ થઈ ગઈ છે' : 'આ અરજી પહેલેથી લેજરમાં નાખેલી છે' };
    }
    if (row.applied_at) return { ok: false, error: 'already', entryId: row.applied_entry_id || '', message: 'આ અરજી પહેલેથી લેજરમાં નાખેલી છે' };
    return { ok: true };
  }
  function planIndexForAmount(amount) {
    try { return typeof window.aymLoanPlanIndexForAmount === 'function' ? window.aymLoanPlanIndexForAmount(amount) : -1; }
    catch (_) { return -1; }
  }
  /* સ્ક્રીન પર દેખાતી છ પગથિયાંની પટ્ટી: ડ્રાફ્ટ · મોકલેલી · મંજૂર · લેજરમાં · હપ્તા · પૂરી */
  var LADDER = ['draft', 'submitted', 'approved', 'booked', 'repaying', 'closed'];
  var LADDER_LABEL = { draft: 'ડ્રાફ્ટ', submitted: 'મોકલેલી', approved: 'મંજૂર', booked: 'લેજરમાં', repaying: 'હપ્તા', closed: 'પૂરી' };
  /* કઈ અરજી ક્યાં પહોંચી, અને કંઈ અટક્યું તો ક્યાં — એક જ જવાબ */
  function ladder(x) {
    var current = stage(x);
    var dead = (current === 'rejected' || current === 'withdrawn') ? current : null;
    var at = current === 'seen' ? 1 : LADDER.indexOf(current);
    if (at < 0) at = dead ? 1 : 0;
    var rungs = LADDER.map(function (key, index) {
      return { key: key, label: LADDER_LABEL[key], done: index < at, now: index === at && !dead };
    });
    return { stage: current, label: STAGE_LABEL[current] || '', dead: dead, at: at, rungs: rungs };
  }
  /* ---- થર (v1.2.175): દરેક ફંક્શન એક જ થરનું ------------------------------
     એક જ નામ જગ્યામાં ૫૪ ફંક્શન હતાં — સ્ક્રીન, સંગ્રહ અને નિયમ ભેગા. નામ બદલવાનું
     કામ પછીના આવૃત્તિમાં; પહેલાં દરેક ફંક્શનને એનું થર કહેવું જરૂરી છે, જેથી નવું
     આવે ત્યારે પણ કોઈ થર વગરનું ન રહે. ટેસ્ટ આ યાદીને કોડ સાથે મેળવે છે.
       rules — કોણ કરી શકે, શું થઈ શકે (કોઈ સ્ક્રીન નહીં)
       સંગ્રહ — ડેટા: ભરવો, ઉપાડવો, સેવ કરવો, લેજરમાં નાખવો
       ui    — સ્ક્રીન ચીતરવી, ખોલવી, બંધ કરવી */
  var LAYERS = {
    rules: ['canFillLoanForm', 'canApproveLoanForm', 'isOwnedLoanForm', 'canViewLoanForm', 'isLoanFormCompleted', 'isLoanPenaltyCategory',
      'partyHasVisibleLoanForms', 'normalizeLoanTerms', 'nextLoanComNo'],
    store: ['ensureLoanCategory', 'ensureLoanModule', 'cleanupLoanFormLinks', 'getPartyLoanForms',
      'getPartyLoanProfile', 'autofillBorrowerProfile', 'collectLoanFormFromUI', 'saveLoanFormDraft',
      'submitLoanForm', 'acceptLoanForm', 'bookLoanForm', 'prepareLoanBooking', 'commitLoanBooking', 'bookLoanFormAsync', 'confirmLoanAccept', 'applyPartyForm',
      'banLoanForm', 'deleteLoanForm', 'deleteCurrentLoanForm', 'recalcLoanAcceptDates',
      'addLoanSlab', 'deleteLoanSlab', 'saveEditLoanSlab', 'addLoanTerm', 'deleteLoanTerm',
      'saveEditLoanTerm', 'resetLoanPlansToDefault', 'resetLoanTermsToDefault',
      'selectEntryLoanPenalty', 'refreshLoanBalancesForDay', 'scheduleLoanBalanceRefresh',
      'resumeLoanBalanceRefresh'],
    ui: ['startNewLoanForm', 'loadLoanFormIntoUI', 'setLoanFormReadonly', 'refreshLoanFormReadonlyBanner',
      'refreshOpenLoanDetail', 'renderLoanFormsList', 'syncLoanListChrome',
      'renderLoanStageStrip', 'updateLoanFormBadge', 'openLoanFormById', 'backToLoanFormList',
      'renderSettingsLoan', 'renderLoanTermsList', 'toggleLoanTerms', 'updateLoanDeclaration',
      'selectLoanPlan', 'closeLoanAcceptModal', 'startEditLoanSlab', 'startEditLoanTerm']
  };
  function layerOf(name) {
    var key = String(name || '');
    for (var layer in LAYERS) {
      if (LAYERS[layer].indexOf(key) >= 0) return layer;
    }
    return '';
  }
  /* જે ફંક્શન કોઈ થરમાં નથી — ટેસ્ટ આ યાદી ખાલી માંગે છે */
  function unclassified(names) {
    return (names || []).filter(function (name) { return !layerOf(name); });
  }
  function wording(status) { return CLOUD_LABEL[String(status)] || String(status || ''); }
  function ledgerWording(status) { return LEDGER_LABEL[String(status)] || String(status || ''); }
  /* સ્વ-ચકાસણી: ટેસ્ટ અને સેટિંગ્સ સ્ક્રીન બંને પૂછી શકે કે ઢાંચો કેવો છે */
  function audit() {
    return {
      version: '1.2.218', stages: STAGES.slice(),
      cloudStatuses: Object.keys(CLOUD_LABEL), ledgerStatuses: Object.keys(LEDGER_LABEL),
      finalStatuses: FINAL.slice(),
      plans: (typeof LOAN_PLANS !== 'undefined' && Array.isArray(LOAN_PLANS)) ? LOAN_PLANS.length : 0,
      forms: (typeof loanForms !== 'undefined' && Array.isArray(loanForms)) ? loanForms.length : 0
    };
  }
  return {
    version: '1.2.218', CLOUD_LABEL: CLOUD_LABEL, LEDGER_LABEL: LEDGER_LABEL, MOVES: MOVES, FINAL: FINAL,
    STAGES: STAGES, STAGE_LABEL: STAGE_LABEL, stage: stage, stageLabel: stageLabel, isFinal: isFinal,
    movesFor: movesFor, canBook: canBook, planIndexForAmount: planIndexForAmount,
    LADDER: LADDER, LADDER_LABEL: LADDER_LABEL, ladder: ladder,
    LAYERS: LAYERS, layerOf: layerOf, unclassified: unclassified,
    wording: wording, ledgerWording: ledgerWording, audit: audit
  };
})();

/* ═══════════════════════════════════════════════════════════════════════
   GUARANTOR CHANGE FORM (જામીન બદલવાનું ફોર્મ)
   ═══════════════════════════════════════════════════════════════════════ */

let editingGcForm = null;
/* v1.2.173 — same door for the guarantor-change editor: the Party's application
   carries its own old/new guarantors, and only the editor can draw those slots. */
try {
  Object.defineProperty(window, 'editingGcForm', {
    configurable: true,
    get: function () { return editingGcForm; },
    set: function (v) { editingGcForm = v; }
  });
} catch (_) {}
window.showGcPartialLoanInfo = LedgerFeatures.guarantors.showGcPartialLoanInfo;
window.updateGcAvailablePartyDatalist = updateGcAvailablePartyDatalist;
window.syncGcNewGuarantorsCount = syncGcNewGuarantorsCount;
window.onGcReplaceToggle = LedgerFeatures.guarantors.onGcReplaceToggle;
window.updateGcReplaceSummary = LedgerFeatures.guarantors.updateGcReplaceSummary;
window.addGcGuarantor = LedgerFeatures.guarantors.addGcGuarantor;
window.removeGcGuarantor = LedgerFeatures.guarantors.removeGcGuarantor;
window.renderAvailableGuarantorsView = renderAvailableGuarantorsView;
window.onGcLoanSelect = LedgerFeatures.guarantors.onGcLoanSelect;
window.onGcNewGuarantorInput = LedgerFeatures.guarantors.onGcNewGuarantorInput;
window.renderGcTermsList = renderGcTermsList;
window.toggleGcTerms = LedgerFeatures.guarantors.toggleGcTerms;
window.startNewGuarantorChangeForm = LedgerFeatures.guarantors.startNewGuarantorChangeForm;
window.openGuarantorChangeForm = LedgerFeatures.guarantors.openGuarantorChangeForm;
window.backToGcList = LedgerFeatures.guarantors.backToGcList;
window.collectGcFormFromUI = LedgerFeatures.guarantors.collectGcFormFromUI;
window.saveGuarantorChangeForm = LedgerFeatures.guarantors.saveGuarantorChangeForm;
window.deleteGuarantorChangeForm = LedgerFeatures.guarantors.deleteGuarantorChangeForm;
window.renderGcFormList = renderGcFormList;
window.deleteGcById = LedgerFeatures.guarantors.deleteGcById;
window.updateLoanFormBadge = updateLoanFormBadge;
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const target = e.target;
  if (target && target.matches && (target.matches('#loanPlansTbody tr[tabindex="0"]') || (target.id === 'lfPhotoBox' && target.getAttribute('aria-disabled') !== 'true'))) {
    e.preventDefault(); target.click();
  }
});
document.addEventListener('change', function (e) {
  if (e.target && e.target.id === 'lfPhotoInput') {
    const f = e.target.files[0];
    if (!f) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) {
      e.target.value = '';
      return showToast('⚠️ PNG / JPG / WebP ઇમેજ પસંદ કરો');
    }
    if (f.size > 2 * 1024 * 1024) {
      e.target.value = '';
      return showToast('⚠️ ફાઇલ 2 MB થી નાની રાખો');
    }
    const r = new FileReader();
    r.onload = function (ev) {
      const img = new Image();
      img.onload = function () {
        const max = 240;
        let w = img.width,
          h = img.height;
        if (w > max || h > max) {
          if (w > h) {
            h = Math.round(h * max / w);
            w = max;
          } else {
            w = Math.round(w * max / h);
            h = max;
          }
        }
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/jpeg', 0.5);
        if (editingLoanForm) editingLoanForm.photo = dataUrl;
        const box = document.getElementById('lfPhotoBox');
        if (box) box.innerHTML = `<img src="${dataUrl}" alt="Photo">`;
      };
      img.src = ev.target.result;
    };
    r.readAsDataURL(f);
  }
});
document.addEventListener('input', function (e) {
  if (e.target && e.target.id === 'lfBorrowerName') {
    LedgerFeatures.loanForms.autofillBorrowerProfile(e.target);
    updateLoanDeclaration();
    if (typeof updateLoanFormGuarantorDatalist === 'function') updateLoanFormGuarantorDatalist();
  }
  if (e.target && e.target.id === 'lfGuardianName') {
    const party = findParty(e.target.value.trim());
    const mob = document.getElementById('lfGuardianMobile');
    if (mob) mob.value = party ? party.mobile || '' : '';
    updateLoanDeclaration();
  }
  if (e.target && e.target.id.startsWith('lfG') && e.target.id.endsWith('Name')) {
    updateLoanDeclaration();
  }
});
document.addEventListener('change', function (e) {
  if (e.target && e.target.id === 'lfBorrowerName') {
    LedgerFeatures.loanForms.autofillBorrowerProfile(e.target);
    updateLoanDeclaration();
    if (typeof updateLoanFormGuarantorDatalist === 'function') updateLoanFormGuarantorDatalist();
  }
  if (e.target && e.target.id === 'lfGuardianName') {
    const party = findParty(e.target.value.trim());
    const mob = document.getElementById('lfGuardianMobile');
    if (mob) mob.value = party ? party.mobile || '' : '';
    updateLoanDeclaration();
  }
  if (e.target && e.target.id.startsWith('lfG') && e.target.id.endsWith('Name')) {
    const idx = e.target.id.slice(3, -4);
    if (typeof onGuarantorNameInput === 'function') onGuarantorNameInput(Number(idx));
  }
});
window.switchView = switchView;
window.updateFabVisibility = updateFabVisibility;
window.toggleSidebar = toggleSidebar;
window.closeSidebar = closeSidebar;
window.applySidebarState = applySidebarState;
window.addEventListener('resize', () => {
  if (window.matchMedia('(min-width: 1024px)').matches) document.body.classList.remove('sidebar-open');
  updateSidebarToggleIcon();
});
window.toggleSidebarSection = LedgerFeatures.shell.toggleSidebarSection;
window.collapseAllSidebarSections = collapseAllSidebarSections;
window.sidebarAction = LedgerFeatures.shell.sidebarAction;
/* party-cloud.js and party-requests.js run in their own scripts and ask "is the
   signed-in account a Party?". Neither `currentSession` nor `CS` used to be on
   window, so every one of those gates failed: the Party's loan tile did nothing
   and the form never reached the Admin. This accessor is the single answer. */
window.CS = function () { return currentSession || null; };
/* External Party/Admin modules must use the same guarded role decision as the
   page itself; a missing global used to make every Admin wrapper refuse. */
window.isAdmin = function () { return LedgerFeatures.identity.isAdmin(); };
window.openReportsGenerator = LedgerFeatures.reports.openReportsGenerator;
window.handlePartyGroupSort = LedgerFeatures.settings.handlePartyGroupSort;
window.togglePartyGroupExpand = LedgerFeatures.settings.togglePartyGroupExpand;
window.toggleCategoryDetail = LedgerFeatures.settings.toggleCategoryDetail;
window.toggleDetailedView = LedgerFeatures.shell.toggleDetailedView;
document.addEventListener('focusout', e => {
  if (e.target.classList.contains('auto-prefix-mobile')) {
    const v = e.target.value;
    if (v && !v.startsWith('+91')) e.target.value = '+91' + v;
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'entryPartyInput') {
    LedgerFeatures.entries.applyPartyDefaultCategory();
    if (typeof refreshEntryModulePanel === 'function') setTimeout(refreshEntryModulePanel, 50);
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'entryPartyInput') setTimeout(() => LedgerFeatures.entries.applyPartyDefaultCategory(), 0);
});
window.addPartyFromSettings = LedgerFeatures.settings.addPartyFromSettings;
window.saveQuickParty = LedgerFeatures.settings.saveQuickParty;
window.saveEditParty = LedgerFeatures.settings.saveEditParty;
window.onPartySearchInput = LedgerFeatures.settings.onPartySearchInput;
window.setAccountFilter = LedgerFeatures.entries.setAccountFilter;
window.clearAllReportFilters = LedgerFeatures.reports.clearAllReportFilters;
window.toggleCategoryDropdown = LedgerFeatures.settings.toggleCategoryDropdown;
window.toggleAllCategories = LedgerFeatures.shell.toggleAllCategories;
window.toggleCategoryFilter = LedgerFeatures.settings.toggleCategoryFilter;
document.addEventListener('click', e => {
  const multi = $('#categoryMultiSelect');
  if (multi && !multi.contains(e.target)) {
    const dd = $('#categoryDropdown'),
      btn = $('#categoryMultiBtn');
    if (dd) dd.classList.add('is-hidden');
    if (btn) { btn.classList.remove('active'); btn.setAttribute('aria-expanded', 'false'); }
  }
});
document.addEventListener('keydown', e => {
  const btn = document.getElementById('categoryMultiBtn'), dd = document.getElementById('categoryDropdown');
  if (!btn || !dd) return;
  if (e.target === btn && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleCategoryDropdown(); }
  else if (e.key === 'Escape' && !dd.classList.contains('is-hidden')) { dd.classList.add('is-hidden'); btn.classList.remove('active'); btn.setAttribute('aria-expanded', 'false'); btn.focus(); e.stopPropagation(); }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const el = e.target;
  if (!el || !el.matches || !el.matches('#mainTableHead th[tabindex], #tableBody tr.party-group-row, #tableBody tr.party-entry-row, #tableBody tr.evm-row, #tableBody tr.category-row')) return;
  e.preventDefault(); el.click();
});
window.addCategoryAmountRow = LedgerFeatures.settings.addCategoryAmountRow;
let liveClockInterval = null,
  midnightTimeoutId = null;
window.openEntryForm = LedgerFeatures.entries.openEntryForm;
window.closeEntryForm = LedgerFeatures.entries.closeEntryForm;
window.onPresetSelectChange = LedgerFeatures.shell.onPresetSelectChange;
window.onCustomDateChange = LedgerFeatures.shell.onCustomDateChange;
window.clearDateFilter = LedgerFeatures.entries.clearDateFilter;
window.selectAllDates = LedgerFeatures.shell.selectAllDates;
window.viewEntryDetail = LedgerFeatures.entries.viewEntryDetail;
window.shareEntryReceipt = LedgerFeatures.entries.shareEntryReceipt;
window.closeViewEntry = LedgerFeatures.entries.closeViewEntry;
window.editEntry = LedgerFeatures.entries.editEntry;
window.deleteEntry = LedgerFeatures.entries.deleteEntry;
$('#entryForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  let savedToast = '';
  if (!isAdmin() && !(window.aymPerm && aymPerm('entry.add'))) {
    showToast('🔒 એન્ટ્રી ઉમેરવાનો અધિકાર નથી');
    return;
  }
  const editId = $('#editId').value,
    partyVal = $('#entryPartyInput').value.trim();
  if (!partyVal) return showToast('⚠️ સભ્ય જરૂરી'), $('#entryPartyInput').focus();
  let partyId = (findParty(partyVal) || {}).id;
  const invalidRow = Array.from(document.querySelectorAll('#categoryAmountRows .category-amount-row')).find(row => {
    const category = row.querySelector('.cat-select').value,
      value = row.querySelector('.amt-input').value;
    return (category || value) && (!category || !value || !Number.isFinite(Number(value)) || loanCents(value) === 0);
  });
  if (invalidRow) {
    showToast('⚠️ દરેક ભરેલી લાઇનમાં કેટેગરી અને યોગ્ય રકમ આપો');
    invalidRow.querySelector(invalidRow.querySelector('.cat-select').value ? '.amt-input' : '.cat-select').focus();
    return;
  }
  const rowsData = getRowsData();
  if (!rowsData.length) return showToast('⚠️ કેટેગરી અને રકમ બંને જરૂરી');
  if (editId && rowsData.slice(1).some(row => findModuleByGivenCat(row.categoryId) || findModuleByRecoveryCat(row.categoryId))) return showToast('⚠️ વધારાના લોન વ્યવહાર માટે નવી એન્ટ્રી બનાવો');
  for (const r of rowsData) {
    if (!Number.isFinite(r.amount) || r.amount <= 0 || r.amount > 1000000000) return showToast('⚠️ યોગ્ય રકમ નાખો (₹1 થી ₹100 કરોડ)');
  }
  const common = {
    date: $('#entryDate').value,
    partyId,
    paymentMode: $('#entryPaymentMode').value,
    accountType: $('#entryAccountType').value || 'cash',
    voucherNo: $('#entryVoucherNo').value.trim(),
    remarks: $('#entryRemarks').value.trim()
  };
  if (!parseLoanDate(common.date)) return showToast('⚠️ તારીખ ખોટી છે', 'error');
  if (!editId && common.date > todayStr()) {
    const okFuture = (window.aymDialog && typeof window.aymDialog.confirm === 'function')
      ? await window.aymDialog.confirm('⚠️ તારીખ ભવિષ્યની છે (' + common.date + ').\nઆ એન્ટ્રી ભવિષ્યની તારીખે નોંધવી છે?', { title: 'ભવિષ્યની તારીખ' })
      : confirm('⚠️ તારીખ ભવિષ્યની છે (' + common.date + ').\nઆ એન્ટ્રી ભવિષ્યની તારીખે નોંધવી છે?');
    if (!okFuture) return;
  }
  if (!editId) {
    const duplicate = rowsData.find(r => entries.some(e =>
      e.date === common.date &&
      e.partyId === partyId &&
      e.categoryId === r.categoryId &&
      loanCents(e.amount) === loanCents(r.amount)));
    if (duplicate) {
      const okDup = (window.aymDialog && typeof window.aymDialog.confirm === 'function')
        ? await window.aymDialog.confirm('⚠️ આ જ તારીખ, સભ્ય, કેટેગરી અને રકમની એન્ટ્રી પહેલેથી છે. ફરી ઉમેરવી છે?', { title: 'ડુપ્લિકેટ એન્ટ્રી' })
        : confirm('⚠️ આ જ તારીખ, સભ્ય, કેટેગરી અને રકમની એન્ટ્રી પહેલેથી છે. ફરી ઉમેરવી છે?');
      if (!okDup) return;
    }
  }
  const penaltyAllocations = new Map();
  const penaltyReserved = new Map();
  const penaltyOptions = entryPenaltyOptions(common.date);
  for (let i = 0; i < rowsData.length; i++) {
    const row = rowsData[i];
    if (!isLoanPenaltyCategory(row.categoryId)) continue;
    if (editId) {
      const existing = entries.find(e => e.id === editId);
      const rec = existing && moduleRecords.find(r => r.id === existing.linkedRecordId);
      const payment = rec && (rec.payments || []).find(p => p.id === existing.linkedPaymentId);
      if (i !== 0 || !payment || payment.paymentType !== 'penalty') return showToast('⚠️ લોન દંડ માટે અલગ નવી એન્ટ્રી ઉમેરો');
      continue;
    }
    const targets = row.penaltyTargets;
    if (!targets.length || targets.some(v => !penaltyOptions.some(o => o.value === v))) return showToast('⚠️ કોનો લોન દંડ ભરવાનો છે તે પસંદ કરો');
    const allocation = allocateEntryPenalties(targets, row.amount, penaltyOptions, penaltyReserved);
    if (allocation.remaining > 0) return showToast('⚠️ પસંદ કરેલા હપ્તાઓના બાકી દંડથી વધુ રકમ ભરી શકાતી નથી');
    penaltyAllocations.set(row.rowIndex, allocation.allocations);
  }
  if (!editId) {
    for (let idx = 0; idx < rowsData.length; idx++) {
      const r = rowsData[idx];
      if (isLoanPenaltyCategory(r.categoryId)) continue;
      const _recMod = findModuleByRecoveryCat(r.categoryId);
      if (_recMod) {
        const activeRecs = moduleRecords.filter(rc => rc.moduleId === _recMod.id && rc.partyId === partyId && getRecordTotalDue(rc) > 0.005);
        if (!activeRecs.length) return showToast('⚠️ Active record નથી');
        if (activeRecs.length > 1) {
          const sel = document.querySelector(`.module-select[data-row-idx="${r.rowIndex}"]`);
          if (!sel || !sel.value) return showToast('⚠️ રેકોર્ડ પસંદ કરો');
        }
      }
      /* લોન વિભાગની "લોન આપેલ" લાઇન માટે સ્લેબ ફરજિયાત */
      const _giveMod = aymResolveGivenModule(r.categoryId);
      if (aymIsLoanModule(_giveMod)) {
        const planSel = document.querySelector(`.loan-plan-select[data-row-idx="${r.rowIndex}"]`);
        const pi = planSel ? parseInt(planSel.value, 10) : -1;
        if (!(pi >= 0 && LOAN_PLANS[pi])) return showToast('⚠️ લોન સ્લેબ પસંદ કરો');
        if (loanCents(r.amount) !== loanCents(LOAN_PLANS[pi].amount)) return showToast('⚠️ રકમ પસંદ કરેલ લોન સ્લેબ સાથે મેળ ખાતી નથી — ફરી સ્લેબ પસંદ કરો');
        /* Step 4: the direct-entry loan goes through the same booking guards.
           No guarantor fields exist on this form, so only the active-loan
           rule (with a reasoned Admin exception) is enforced here. */
        if (Number(LOAN_CFG.oneLoanPerMember || 0) !== 0 && partyId && window.aymLoanActiveRecordFor && window.aymLoanActiveRecordFor(partyId, '')) {
          if (!isAdmin()) return showToast('⚠️ આ સભ્યની ચાલુ લોન બાકી છે — નવી લોન નહીં');
          var _directExc = (window.aymDialog && typeof window.aymDialog.prompt === 'function')
            ? await window.aymDialog.prompt('આ સભ્યની ચાલુ લોન બાકી છે. Exception માટે કારણ નોંધો (ફરજિયાત) — ખાલી રાખો તો એન્ટ્રી રદ થશે:', '', { title: 'લોન Exception કારણ', multiline: true, okText: 'ચાલુ રાખો' })
            : prompt('આ સભ્યની ચાલુ લોન બાકી છે. Exception માટે કારણ નોંધો (ફરજિયાત) — ખાલી રાખો તો એન્ટ્રી રદ થશે:');
          if (!_directExc || !String(_directExc).trim()) return showToast('⚠️ Exception કારણ વગર બીજી લોન નહીં — એન્ટ્રી રદ');
          window.__aymLoanExceptionByRow = window.__aymLoanExceptionByRow || {};
          window.__aymLoanExceptionByRow[r.rowIndex] = { reason: String(_directExc).trim(), by: currentSession.userId, byName: currentSession.name || '', at: new Date().toISOString() };
        }
      }
    }
  }
  const ensureEntryParty = () => {
    if (!partyId) {
      const np = {
        id: uid(),
        name: window.aymCapitalName(partyVal),
        mobile: ''
      };
      parties.push(np);
      partyId = np.id;
      common.partyId = partyId;
      populatePartyList();
    }
  };
  let smsType = 'new';
  let oldData = null;
  if (editId) {
    const linkedEntry = entries.find(e => e.id === editId);
    const linkedRecord = linkedEntry && moduleRecords.find(r => r.id === linkedEntry.linkedRecordId);
    const linkedPayment = linkedRecord && (linkedRecord.payments || []).find(p => p.id === linkedEntry.linkedPaymentId);
    if (linkedPayment && linkedPayment.paymentType === 'penalty') {
      const withoutPayment = {
        ...linkedRecord,
        payments: linkedRecord.payments.filter(p => p.id !== linkedPayment.id)
      };
      const atDate = findInstallmentPenaltyRow(calcRecordPenalty(withoutPayment, common.date), linkedPayment);
      if (!parseLoanDate(common.date) || !atDate || loanCents(rowsData[0].amount) === 0 || rowsData[0].amount > getInstallmentPenaltyAvailable(withoutPayment, Number(linkedPayment.installmentNum), common.date, linkedPayment.penaltyKey || `${Number(linkedPayment.installmentNum)}:0`) + 0.005) return showToast('⚠️ આ હપ્તાના બાકી દંડ મુજબ રકમ અને તારીખ પસંદ કરો');
    }
    ensureEntryParty();
    const cat = getCat(rowsData[0].categoryId),
      et = cat ? cat.type : $('#entryType').value,
      idx = entries.findIndex(x => x.id === editId);
    if (idx !== -1) {
      oldData = {
        categoryId: entries[idx].categoryId,
        amount: entries[idx].amount
      };
      entries[idx] = {
        ...entries[idx],
        ...common,
        type: et,
        categoryId: rowsData[0].categoryId,
        amount: rowsData[0].amount,
        updatedAt: new Date().toISOString()
      };
      if (window.AYM_MEMBER_FEE && typeof window.AYM_MEMBER_FEE.applyToEntry === 'function') {
        window.AYM_MEMBER_FEE.applyToEntry(entries[idx], rowsData[0], true);
      }
    }
    const edited = entries.find(x => x.id === editId);
    if (edited && edited.linkedRecordId) {
      const rec = moduleRecords.find(r => r.id === edited.linkedRecordId);
      if (rec) {
        if (edited.linkedType === 'module_given') {
          rec.amount = parseFloat(edited.amount) || 0;
          rec.loanDate = edited.date;
          rec.date = edited.date;
          const dates = getRecordDates(rec);
          rec.instStartDate = dates.first;
          rec.instEndDate = dates.last;
          rec.lastInstallmentAmount = rec.totalInstallments > 0 ? Math.max(0, (loanCents(rec.amount) - (rec.totalInstallments - 1) * loanCents(rec.installmentAmount)) / 100) : 0;
          /* એડિટ વખતે લોન સ્લેબ પસંદ કરેલ હોય તો રેકોર્ડની બધી વિગતો સ્લેબ પ્રમાણે ભરાય */
          try {
            const _edSel = document.querySelector(`.loan-plan-select[data-row-idx="${rowsData[0].rowIndex}"]`);
            const _edIdx = _edSel ? parseInt(_edSel.value, 10) : -1;
            if (_edIdx >= 0 && LOAN_PLANS[_edIdx]) {
              const _edPlan = LOAN_PLANS[_edIdx];
              const _edDates = getInstallmentDates(edited.date, Number(_edPlan.installments));
              const _edMod = getModule(rec.moduleId);
              if (!_edMod || aymIsLoanModule(_edMod)) {
                rec.fileCharge = _edPlan.fileCharge || 0;
                rec.totalInstallments = _edPlan.installments || 0;
                rec.installmentAmount = _edPlan.installmentAmount || 0;
                rec.lastInstallmentAmount = _edPlan.lastAmount || 0;
                rec.instStartDate = _edDates.first || edited.date;
                rec.instEndDate = _edDates.last || '';
                rec.penaltyPercent = loanPenaltyPct(rec);
                rec.planIdx = _edIdx;
                rec.slabId = _edPlan.slabId || '';
                rec.directEntry = true;
                /* ફાઇલ ચાર્જ એન્ટ્રી મેન્યુઅલ છે — Edit વખતે ઓટો આવક એન્ટ્રી બનાવવી નહીં */
              }
            }
          } catch (e) {}
        } else if (edited.linkedType === 'module_recovery' && edited.linkedPaymentId && rec.payments) {
          const p = rec.payments.find(p => p.id === edited.linkedPaymentId);
          if (p) {
            p.amount = parseFloat(edited.amount) || 0;
            p.date = edited.date;
            p.paymentMode = edited.paymentMode;
          }
        }
      }
    }
    for (let i = 1; i < rowsData.length; i++) {
      const rc = getCat(rowsData[i].categoryId);
      entries.push({
        ...common,
        id: uid(),
        type: rc ? rc.type : 'expense',
        categoryId: rowsData[i].categoryId,
        amount: rowsData[i].amount
      });
    }
    savedToast = rowsData.length > 1 ? `✅ સુધારો સચવાયો + ${rowsData.length - 1} નવી` : '✅ સુધારો સચવાયો';
    smsType = 'edit';
    /* v1.2.211: remember what this save was, so the cloud push that carries it can send a
       phone notice that says "edit" rather than the generic "changed" - still no figures. */
    try { window.aymLastLedgerOp = 'edit'; } catch (e) {}
  } else {
    ensureEntryParty();
    let autoCreated = 0,
      autoRecovered = 0;
    const savedRows = rowsData.flatMap(r => penaltyAllocations.has(r.rowIndex) ? penaltyAllocations.get(r.rowIndex).map(a => ({
      ...r,
      amount: a.amount,
      penaltyAllocation: a.target
    })) : [r]);
    savedRows.forEach((r, idx) => {
      const rc = getCat(r.categoryId);
      const entryId = uid();
      const newEntry = {
        ...common,
        id: entryId,
        type: rc ? rc.type : 'expense',
        categoryId: r.categoryId,
        amount: r.amount,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      const givenModule = aymResolveGivenModule(r.categoryId);
      const recoveryModule = findModuleByRecoveryCat(r.categoryId);
      const penaltyTarget = r.penaltyAllocation;
      if (penaltyTarget) {
        const rec = penaltyTarget.rec,
          payId = uid();
        if (!rec.payments) rec.payments = [];
        const label = `લોન દંડ — ${(getParty(rec.partyId) || {}).name || '—'} — હપ્તો ${penaltyTarget.installment}`;
        const _payB = {
          id: payId,
          date: common.date,
          amount: r.amount,
          paymentMode: common.paymentMode,
          remarks: common.remarks,
          paymentType: 'penalty',
          installmentNum: penaltyTarget.installment,
          penaltyKey: penaltyTarget.penaltyKey,
          incomeEntryId: entryId
        };
        rec.payments.push(_payB);
        if (window.aymLoanStampPaymentBalance) window.aymLoanStampPaymentBalance(rec, _payB);
        Object.assign(newEntry, {
          linkedRecordId: rec.id,
          linkedPaymentId: payId,
          linkedType: 'module_recovery',
          linkedModuleId: rec.moduleId,
          remarks: label + (common.remarks ? ' · ' + common.remarks : '')
        });
        autoRecovered++;
      } else if (givenModule) {
        const recId = uid();
        /* લોન વિભાગ હોય તો પસંદ કરેલ સ્લેબ પ્રમાણે બધી વિગતો ભરાય;
 સામાન્ય વિભાગ માટે જૂની વર્તણૂક (ખાલી રેકોર્ડ) યથાવત્ */
        let _plan = null, _planIdx = -1;
        const _dates = { first: common.date, last: '' };
        if (aymIsLoanModule(givenModule)) {
          const planSel = document.querySelector(`.loan-plan-select[data-row-idx="${r.rowIndex}"]`);
          _planIdx = planSel ? parseInt(planSel.value, 10) : -1;
          if (_planIdx >= 0 && LOAN_PLANS[_planIdx]) {
            _plan = LOAN_PLANS[_planIdx];
            const pd = getInstallmentDates(common.date, Number(_plan.installments));
            _dates.first = pd.first || common.date;
            _dates.last = pd.last || '';
          }
        }
        moduleRecords.push({
          id: recId,
          moduleId: givenModule.id,
          partyId,
          date: common.date,
          amount: r.amount,
          remarks: common.remarks || 'Auto',
          payments: [],
          expenseEntryId: entryId,
          fileChargeEntryId: null,
          fileCharge: _plan ? (_plan.fileCharge || 0) : 0,
          totalInstallments: _plan ? (_plan.installments || 0) : 0,
          installmentAmount: _plan ? (_plan.installmentAmount || 0) : 0,
          loanDate: common.date,
          instStartDate: _dates.first,
          instEndDate: _dates.last,
          lastInstallmentAmount: _plan ? (_plan.lastAmount || 0) : 0,
          penaltyPercent: loanPenaltyPct(),
          directEntry: !!_plan,
          planIdx: _plan ? _planIdx : -1,
          slabId: _plan && _plan.slabId ? _plan.slabId : '',
          engineVersion: _plan ? 2 : undefined,
          ruleSnapshot: _plan ? window.aymLoanRuleSnapshot() : null,
          bookingException: (_plan && window.__aymLoanExceptionByRow && window.__aymLoanExceptionByRow[r.rowIndex]) || null
        });
        /* ફાઇલ ચાર્જ એન્ટ્રી મેન્યુઅલ છે — નવી સીધી લોન વખતે ઓટો આવક એન્ટ્રી બનાવવી નહીં */
        newEntry.linkedRecordId = recId;
        newEntry.linkedType = 'module_given';
        newEntry.linkedModuleId = givenModule.id;
        if (_plan) newEntry.loanType = 'direct';
        if (!newEntry.remarks) {
          newEntry.remarks = _plan
            ? '🏦 ' + (rc ? rc.name : givenModule.name) + ' · ' + _plan.installments + ' હપ્તા × ₹' + fmtAmt(_plan.installmentAmount) + (_plan.lastAmount ? ' + છેલ્લો ₹' + fmtAmt(_plan.lastAmount) : '')
            : '🏦 ' + (rc ? rc.name : givenModule.name);
        }
        autoCreated++;
      } else if (recoveryModule) {
        const sel = document.querySelector(`.module-select[data-row-idx="${r.rowIndex}"]`);
        let targetId = sel && sel.value ? sel.value : null;
        if (!targetId) {
          const activeRecs = moduleRecords.filter(rc0 => rc0.moduleId === recoveryModule.id && rc0.partyId === partyId && getRecordTotalDue(rc0) > 0.005);
          if (activeRecs.length === 1) targetId = activeRecs[0].id;
        }
        if (targetId) {
          const rec = moduleRecords.find(r0 => r0.id === targetId);
          if (rec) {
            if (!rec.payments) rec.payments = [];
            const payId = uid();
            const _payC = {
              id: payId,
              date: common.date,
              amount: r.amount,
              paymentMode: common.paymentMode,
              remarks: common.remarks || '',
              incomeEntryId: entryId
            };
            rec.payments.push(_payC);
            if (window.aymLoanStampPaymentBalance) window.aymLoanStampPaymentBalance(rec, _payC);
            newEntry.linkedRecordId = rec.id;
            newEntry.linkedPaymentId = payId;
            newEntry.linkedType = 'module_recovery';
            newEntry.linkedModuleId = recoveryModule.id;
            if (!newEntry.remarks) newEntry.remarks = '🏦 ' + (rc ? rc.name : recoveryModule.name);
            autoRecovered++;
          }
        }
      }
      if (window.AYM_MEMBER_FEE && typeof window.AYM_MEMBER_FEE.applyToEntry === 'function') {
        window.AYM_MEMBER_FEE.applyToEntry(newEntry, r, false);
      }
      entries.push(newEntry);
    });
    let toastMsg = `✅ ${savedRows.length} એન્ટ્રી ઉમેરાઈ`;
    if (autoCreated) toastMsg += ` · 🏦 ${autoCreated}`;
    if (autoRecovered) toastMsg += ` · 📥 ${autoRecovered}`;
    savedToast = toastMsg;
    smsType = 'new';
    /* v1.2.211: આ સેવ "નવી એન્ટ્રી ઉમેરાઈ" છે — ક્લાઉડ પુશ સફળ થાય ત્યારે એ જ કહેલ નોટિફિકેશન જશે. */
    try { window.aymLastLedgerOp = 'add'; } catch (e) {}
  }
  const savedOk = persistAll();
  if (savedToast) {
    if (savedOk) showToast(savedToast);
    else showToast('❌ એન્ટ્રી સચવાઈ નથી — ફોનની મેમરી ભરાઈ છે', 'error', 6000);
    savedToast = '';
  } else if (!savedOk) {
    showToast('❌ ફેરફાર સચવાયો નથી — મેમરી ભરાઈ છે', 'error', 6000);
  }
  refreshEntryViews();
  if (currentModuleId) renderCustomModuleTable();
  if (isParty() || isViewer()) updatePartyDashboard();
  if (typeof updateUserBadge === 'function') updateUserBadge();
  if (loadAutoSMS()) {
    const smsRows = rowsData.map(r => ({
      categoryId: r.categoryId,
      amount: r.amount
    }));
    const smsCommon = {
      ...common
    };
    const smsPartyId = partyId;
    autoSendEntrySMS(smsPartyId, smsRows, smsCommon, smsType, oldData);
  }
  resetForm();
  refreshAllSelects();
  populatePartyList();
  $('#entryVoucherNo').focus();
});
window.quickAddParty = LedgerFeatures.settings.quickAddParty;
window.updatePartyCategoryOptions = LedgerFeatures.settings.updatePartyCategoryOptions;
window.quickAddPartyCategory = LedgerFeatures.settings.quickAddPartyCategory;
window.closeQuickParty = LedgerFeatures.settings.closeQuickParty;
window.quickCatSetType = LedgerFeatures.shell.quickCatSetType;
window.quickAddCategory = LedgerFeatures.settings.quickAddCategory;
window.closeQuickCategory = LedgerFeatures.settings.closeQuickCategory;
window.saveQuickCategory = LedgerFeatures.settings.saveQuickCategory;
LedgerFeatures.settings.updatePartyCategoryOptions('settingsParty');
if ($('#logoFileInput')) $('#logoFileInput').addEventListener('change', function (e) {
  const f = e.target.files[0];
  if (!f) return;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) {
    this.value = '';
    return showToast('⚠️ PNG / JPG / WebP ઇમેજ પસંદ કરો');
  }
  if (f.size > 2 * 1024 * 1024) {
    this.value = '';
    return showToast('⚠️ ફાઇલ 2 MB થી નાની રાખો');
  }
  const r = new FileReader();
  r.onload = function (ev) {
    const img = new Image();
    img.onload = function () {
      const max = 200;
      let w = img.width,
        h = img.height;
      if (w > max || h > max) {
        if (w > h) {
          h = Math.round(h * max / w);
          w = max;
        } else {
          w = Math.round(w * max / h);
          h = max;
        }
      }
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      tempLogo = c.toDataURL('image/png');
      updateLogoPreview();
    };
    img.src = ev.target.result;
  };
  r.readAsDataURL(f);
});
window.saveLogoSettings = LedgerFeatures.settings.saveLogoSettings;
window.resetLogoToDefault = LedgerFeatures.settings.resetLogoToDefault;
const DISPLAY_PREFERENCES_KEY = 'loan_ui_preferences_v1';
window.saveDisplayPreferences = LedgerFeatures.settings.saveDisplayPreferences;
window.filterSettingsNavigation = LedgerFeatures.settings.filterSettingsNavigation;
window.setEntryCategoryShortcut = LedgerFeatures.settings.setEntryCategoryShortcut;
applyDisplayPreferences();
let settingsTab = 'parties';
window.scrollPanelToBottom = LedgerFeatures.shell.scrollPanelToBottom;
window.updateAllScrollHints = updateAllScrollHints;
window.openSettings = LedgerFeatures.settings.openSettings;
window.closeSettings = LedgerFeatures.settings.closeSettings;
window.switchSettingsTab = LedgerFeatures.settings.switchSettingsTab;
window.startEditParty = LedgerFeatures.settings.startEditParty;
window.deletePartySettings = LedgerFeatures.settings.deletePartySettings;
window.startEditCategory = LedgerFeatures.settings.startEditCategory;
window.saveEditCategory = LedgerFeatures.settings.saveEditCategory;
window.deleteCatSettings = LedgerFeatures.settings.deleteCatSettings;
window.addCategoryFromSettings = LedgerFeatures.settings.addCategoryFromSettings;
window.toggleReportCol = LedgerFeatures.reports.toggleReportCol;
window.renderReportInline = renderReportInline;
window.downloadProtectedPDF = LedgerFeatures.reports.downloadProtectedPDF;
window.downloadReportExcel = LedgerFeatures.reports.downloadReportExcel;
window.shareGeneratedReportPDF = LedgerFeatures.reports.shareGeneratedReportPDF;
window.downloadGeneratedReportExcel = LedgerFeatures.reports.downloadGeneratedReportExcel;
window.generateReport = LedgerFeatures.reports.generateReport;
window.toggleReportDetails = LedgerFeatures.reports.toggleReportDetails;
window.updateDetailsToggleLabel = LedgerFeatures.entries.updateDetailsToggleLabel;
window.reportPresetChanged = LedgerFeatures.reports.reportPresetChanged;
[['settingsModal', () => closeSettings()], ['quickPartyModal', () => closeQuickParty()], ['quickCategoryModal', () => closeQuickCategory()], ['entryFormModal', () => closeEntryForm()], ['profileModal', () => closeProfile()], ['loginHistoryModal', () => closeLoginHistory()], ['viewEntryModal', () => closeViewEntry()], ['moduleDetailModal', () => closeModuleDetail()], ['moduleFormModal', () => closeModuleForm()], ['modulePayModal', () => closeModulePaymentForm()], ['loanAcceptModal', () => closeLoanAcceptModal()]].forEach(([id, fn]) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', e => {
    if (e.target === el) fn();
  });
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (document.body.classList.contains('ns-fullscreen-menu-open')) {
      e.preventDefault();
      if (typeof window.aymCloseFullscreenMenu === 'function') window.aymCloseFullscreenMenu();
      return;
    }
    const modSheet = document.getElementById('nsModuleSheet');
    if (modSheet && modSheet.classList.contains('open')) {
      e.preventDefault();
      modSheet.classList.remove('open');
      (()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('nsSheetBackdrop'))==null?void 0:_document$getElementB.classList.remove('open');})();
      document.body.classList.remove('ns-fullscreen-module-sheet');
      return;
    }
    if (!document.getElementById('entryPenaltyPicker').classList.contains('is-hidden')) {
      e.preventDefault();
      closeEntryPenaltyPicker();
      return;
    }
    if (document.body.classList.contains('sidebar-open')) {
      closeSidebar();
      return;
    }
    const overlays = [['joinQrModal', () => closeJoinQr()], ['memberPassbookModal', () => closeMemberPassbook()], ['qrScannerModal', () => closeQrScanner()], ['quickPartyModal', () => closeQuickParty()], ['quickCategoryModal', () => closeQuickCategory()], ['viewEntryModal', () => closeViewEntry()], ['entryFormModal', () => closeEntryForm()], ['settingsModal', () => closeSettings()], ['profileModal', () => closeProfile()], ['loginHistoryModal', () => closeLoginHistory()], ['moduleDetailModal', () => closeModuleDetail()], ['moduleFormModal', () => closeModuleForm()], ['modulePayModal', () => closeModulePaymentForm()], ['loanAcceptModal', () => closeLoanAcceptModal()], ['aymCheckModal', () => window.aymDistCheckClose && window.aymDistCheckClose()], ['partyAccountsModal', () => typeof closePartyAccounts === 'function' && closePartyAccounts()]];
    for (const [id, fn] of overlays) {
      const el = document.getElementById(id);
      if (el && !el.classList.contains('is-hidden') && getComputedStyle(el).display !== 'none') {
        if (id === 'entryFormModal') {
          if ($('#editId').value) cancelEdit();else {
            resetForm();
            closeEntryForm();
          }
          return;
        }
        fn();
        return;
      }
    }
    if (expandedPartyGroups.size > 0) {
      expandedPartyGroups.clear();
      renderTable();
      showToast('📁 બંધ કર્યું');
      return;
    }
    if (detailedViewActive) {
      LedgerFeatures.reports.collapseAllDetails();
      const dbtn = document.getElementById('partyDetailedBtn');
      if (dbtn) dbtn.innerHTML = '<span class="icon"><i class="fas fa-list-check"></i></span><span class="label">Detailed</span>';
      return;
    }
    if (hasActiveReport()) {
      clearGeneratedReport(true);
      resetReportForm();
      showToast('🧹 ખાલી કર્યું');
      return;
    }
    if (collapseAllSidebarSections()) {
      resetReportForm();
      showToast('📁 બંધ કર્યું');
      return;
    }
    const hadFilter = (activeFilters.categories.size > 0) || !!activeFilters.partyName || (activeFilters.accountType !== 'all');
    resetReportForm();
    clearAllReportFilters(!hadFilter);
    switchView('home');
  }
  if (e.key === 'Tab' && !document.getElementById('entryPenaltyPicker').classList.contains('is-hidden')) {
    const focusable = Array.from(document.querySelectorAll('#entryPenaltyPicker button, #entryPenaltyPicker input:not([disabled])'));
    const first = focusable[0],
      last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
  if (e.ctrlKey && e.key === 'Enter' && isAdmin() && !$('#entryFormModal').classList.contains('is-hidden')) {
    const childOpen = ['entryPenaltyPicker', 'quickPartyModal', 'quickCategoryModal'].some(id => {
      const child = document.getElementById(id);
      return !!child && !child.classList.contains('is-hidden') && getComputedStyle(child).display !== 'none';
    });
    if (!childOpen) {
      e.preventDefault();
      $('#entryForm').requestSubmit();
    }
  }
});
window.clearGeneratedReport = LedgerFeatures.reports.clearGeneratedReport;
window.resetReportForm = LedgerFeatures.reports.resetReportForm;
window.renderSettingsLoan = renderSettingsLoan;
window.addLoanSlab = LedgerFeatures.loanForms.addLoanSlab;
window.startEditLoanSlab = LedgerFeatures.loanForms.startEditLoanSlab;
window.saveEditLoanSlab = LedgerFeatures.loanForms.saveEditLoanSlab;
window.deleteLoanSlab = LedgerFeatures.loanForms.deleteLoanSlab;
window.resetLoanPlansToDefault = LedgerFeatures.loanForms.resetLoanPlansToDefault;
window.addLoanTerm = LedgerFeatures.loanForms.addLoanTerm;
window.startEditLoanTerm = LedgerFeatures.loanForms.startEditLoanTerm;
window.saveEditLoanTerm = LedgerFeatures.loanForms.saveEditLoanTerm;
window.deleteLoanTerm = LedgerFeatures.loanForms.deleteLoanTerm;
window.resetLoanTermsToDefault = LedgerFeatures.loanForms.resetLoanTermsToDefault;
window.renderGcTermsSettings = renderGcTermsSettings;
window.addGcTerm = LedgerFeatures.guarantors.addGcTerm;
window.startEditGcTerm = LedgerFeatures.guarantors.startEditGcTerm;
window.saveEditGcTerm = LedgerFeatures.guarantors.saveEditGcTerm;
window.deleteGcTerm = LedgerFeatures.guarantors.deleteGcTerm;
window.resetGcTermsToDefault = LedgerFeatures.guarantors.resetGcTermsToDefault;
window.addUserFromSettings = LedgerFeatures.settings.addUserFromSettings;
window.startEditUser = LedgerFeatures.settings.startEditUser;
window.toggleEditUserPartyField = LedgerFeatures.settings.toggleEditUserPartyField;
window.saveEditUser = LedgerFeatures.settings.saveEditUser;
window.resetUserPassword = LedgerFeatures.identity.resetUserPassword;
window.deleteUserSettings = LedgerFeatures.settings.deleteUserSettings;
window.openProfile = LedgerFeatures.identity.openProfile;
window.closeProfile = LedgerFeatures.identity.closeProfile;
window.saveProfile = LedgerFeatures.identity.saveProfile;
window.openLoginHistory = LedgerFeatures.identity.openLoginHistory;
window.closeLoginHistory = LedgerFeatures.identity.closeLoginHistory;
window.loadMessagesForParty = LedgerFeatures.settings.loadMessagesForParty;
window.loadMessages = LedgerFeatures.messages.loadMessages;
window.sendMessage = LedgerFeatures.messages.sendMessage;
window.updateUnreadBadge = updateUnreadBadge;
const AUTO_SMS_KEY = 'fm_auto_sms_v1';
window.toggleAutoSMS = LedgerFeatures.shell.toggleAutoSMS;
window.sendEntrySMS = LedgerFeatures.entries.sendEntrySMS;
window.selectCloudProvider = LedgerFeatures.cloud.selectCloudProvider;
window.toggleRealtimeSync = LedgerFeatures.cloud.toggleRealtimeSync;
window.saveCloudSettings = saveCloudSettings;
window.clearCloudSettings = clearCloudSettings;
window.supabaseConnectAdmin = supabaseConnectAdmin;
window.supabaseDisconnectAdmin = supabaseDisconnectAdmin;
window.syncPushToCloud = syncPushToCloud;
window.syncPullFromCloud = syncPullFromCloud;
window.cloudBackup = cloudBackup;
window.cloudRestore = cloudRestore;
window.previewClearByDate = LedgerFeatures.shell.previewClearByDate;
window.clearByDateRange = LedgerFeatures.shell.clearByDateRange;
window.clearAllEntries = LedgerFeatures.shell.clearAllEntries;
window.showAdminLoginForm = showAdminLoginForm;
window.showPartyLoginForm = showPartyLoginForm;
window.doLogin = doLogin;
window.doLogout = doLogout;
window.showLoginForm = showLoginForm;
window.showSignupForm = showSignupForm;
window.showForgotForm = showForgotForm;
window.doSignup = doSignup;
window.showVerifyMobileForm = showVerifyMobileForm;
window.checkVerifyMobile = checkVerifyMobile;
window.completeVerifyMobile = completeVerifyMobile;
let forgotTargetUser = null;
window.checkForgotUser = LedgerFeatures.identity.checkForgotUser;
window.doResetPassword = LedgerFeatures.identity.doResetPassword;
(()=>{var _document$getElementB;return (_document$getElementB=document.getElementById('loginOverlay'))==null?void 0:_document$getElementB.addEventListener('keydown',e=>{if(e.key!=='Enter'||e.isComposing||e.shiftKey)return;const t=e.target;if(!t||t.tagName!=='INPUT'&&t.tagName!=='SELECT')return;const block=t.closest('#loginFormBlock, #signupFormBlock, #verifyStep1, #verifyStep2, #forgotFormBlock, #adminRecoveryBlock');if(!block)return;if(block.id==='loginFormBlock'){if(t.id==='loginUsername'){const pw=document.getElementById('loginPassword');if(pw&&!pw.value&&getComputedStyle(pw).display!=='none'){e.preventDefault();pw.focus();return;}}const submit=document.getElementById('loginSubmitBtn');if(submit&&!submit.disabled){e.preventDefault();submit.click();}return;}if(block.id==='adminRecoveryBlock'){const verify=document.getElementById('aymAdminRecoveryVerify');const send=document.getElementById('aymAdminRecoverySend');const active=t.id==='aymAdminRecoveryOtp'&&verify&&!verify.hidden&&!verify.disabled?verify:verify&&!verify.hidden&&!verify.disabled?verify:send;if(active&&!active.hidden&&!active.disabled){e.preventDefault();active.click();}return;}const btn=Array.from(block.querySelectorAll('button.btn-login')).find(b=>!b.hidden&&!b.disabled&&getComputedStyle(b).display!=='none'&&(!b.parentElement||getComputedStyle(b.parentElement).display!=='none'));if(btn){e.preventDefault();btn.click();}});})();
if (currentSession && currentSession.userId && users.find(u => u.id === currentSession.userId)) {
  if (isLocalFileMode() || (typeof nsServerApiOn === 'function' && !nsServerApiOn())) {
    smsServerSessionPromise = Promise.resolve(false);
  } else if (currentSession.role === 'admin') {
    const adminUser = users.find(u => u.id === currentSession.userId);
    smsServerSessionPromise = (async () => {
      try {
        const check = await window.aymServerFetch('/api/auth/session', { method: 'GET' });
        if (check && check.ok) return true;
      } catch (_) {}
      try {
        let _bootPw = null;
        if (!aymIsHashedPw(adminUser.password)) _bootPw = atob(adminUser.password);
        if (_bootPw) return await LedgerFeatures.identity.ensureServerAdminSession(adminUser, _bootPw);
      } catch (_) {}
      return false;
    })();
  } else {
    window.aymSetServerSessionToken('');
    smsServerSessionPromise = window.aymServerFetch('/api/auth/logout', { method: 'POST' }).then(() => false).catch(() => false);
  }
}
if (currentSession && currentSession.userId && users.find(u => u.id === currentSession.userId)) {
  $('#loginOverlay').classList.add('is-hidden');
  $('#app').classList.remove('is-hidden');
  document.body.classList.remove('aym-scroll-locked');
  updateUserBadge();
  try { if (typeof aymApplyBootHash === 'function') aymApplyBootHash(); } catch (e) {}
  if (isParty() || (isViewer() && getCurrentPartyId() && !(window.aymCanViewAll && window.aymCanViewAll()))) {
    const pid = getCurrentPartyId();
    if (pid) {
      const p = getParty(pid);
      if (p) {
        activeFilters.partyName = p.name;
        $('#partySearchInput').value = p.name;
        updatePartyFilterInfo();
      }
    }
    $('#partySearchInput').disabled = true;
    $('#partySearchInput').classList.add('party-search-readonly');
  }
  updateAdminButtons();
  initApp();
  if (isViewer()) applyViewerMode();
} else {
  currentSession = null;
  save(S.session, null);
  $('#loginOverlay').classList.remove('is-hidden');
  $('#app').classList.add('is-hidden');
  document.body.classList.add('aym-scroll-locked');
  applyLogo();
  $('#loginUsername').focus();
}
applySidebarState();
window.addEventListener('resize', () => {
  setTimeout(updateAllScrollHints, 150);
});
let loanBalanceDay = todayStr();
let loanBalanceTimer = null;
window.addEventListener('focus', resumeLoanBalanceRefresh);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') resumeLoanBalanceRefresh();
});
scheduleLoanBalanceRefresh();


/* ======================================================================
   Shared runtime bridge — એપની મુખ્ય ફાઇલ (<script> #1) ના ખાનગી state સુધી
   ----------------------------------------------------------------------
   બે અલગ બ્લોક (PartyLink / PartyOnboard) પોતાના <script> માં ચાલે છે, એટલે
   એમને આ સ્ક્રિપ્ટના `let` / `const` (entries, parties, users, messages,
   logoSettings, currentSession …) સીધા દેખાતા નથી.

   અગાઉ એ કામ `new Function(...) + eval(...)` કરતું હતું — એટલે 'unsafe-eval'
   વગર CSP લગાવી જ શકાતી નહોતી, અને એ જ `eval` ફંક્શનને પણ બદલી નાખતું
   હતું (SET('showToast', …) ચૂપચાપ toast બદલી નાખે). હવે નામની સ્પષ્ટ યાદી:

     LedgerRuntime.read(name, fallback)   અગાઉનું G(name, fallback)
     LedgerRuntime.write(name, value)     અગાઉનું SET(name, value)

   યાદી બહારનું નામ ચૂપચાપ નકામું ન જાય — એ ખોટું નામ છે, એટલે પહેલી વાર
   console.warn થાય. ફક્ત નીચેનાં નામ જ લખી શકાય (બાકીનાં read-only):
     currentSession, messages, loginHistory, guarantorChangeForms, logoSettings,
     reportColSettings, LOAN_PLANS, LOAN_TERMS, GC_TERMS,
     entries, parties, users, categories, moduleRecords, customModules,
     loanForms
   અને ફંક્શન કદી લખાય નહીં — એ જ અગાઉની ભૂલનું મૂળ હતું.
   ====================================================================== */
var LedgerRuntime = (function () {
  'use strict';

  /* વાંચી શકાય એવાં નામ — સ્પષ્ટ યાદી, eval નહીં. */
  var READERS = {
    LedgerFeatures: function () { return LedgerFeatures; },
    S: function () { return S; },
    entries: function () { return entries; },
    parties: function () { return parties; },
    users: function () { return users; },
    categories: function () { return categories; },
    currentSession: function () { return currentSession; },
    messages: function () { return messages; },
    loginHistory: function () { return loginHistory; },
    moduleRecords: function () { return moduleRecords; },
    customModules: function () { return customModules; },
    loanForms: function () { return loanForms; },
    guarantorChangeForms: function () { return guarantorChangeForms; },
    logoSettings: function () { return logoSettings; },
    reportColSettings: function () { return reportColSettings; },
    activeFilters: function () { return activeFilters; },
    LOAN_PLANS: function () { return LOAN_PLANS; },
    LOAN_TERMS: function () { return LOAN_TERMS; },
    GC_TERMS: function () { return GC_TERMS; },
    /* ફંક્શન: પહેલેથી window પર છે, એટલે વૈકલ્પિક — ન મળે તો caller fallback વાપરે. */
    aymMakeHash: function () { return window.aymMakeHash; },
    normalizeMobile: function () { return typeof normalizeMobile === 'function' ? normalizeMobile : window.normalizeMobile; },
    showToast: function () { return typeof showToast === 'function' ? showToast : window.showToast; },
    renderTable: function () { return typeof renderTable === 'function' ? renderTable : window.renderTable; },
    persistAll: function () { return typeof persistAll === 'function' ? persistAll : window.persistAll; },
    persistSession: function () { return typeof persistSession === 'function' ? persistSession : window.persistSession; },
    recordLogin: function () { return typeof recordLogin === 'function' ? recordLogin : window.recordLogin; },
    initApp: function () { return typeof initApp === 'function' ? initApp : window.initApp; },
    isAdmin: function () { return typeof isAdmin === 'function' ? isAdmin : window.isAdmin; },
    updateUserBadge: function () { return typeof updateUserBadge === 'function' ? updateUserBadge : window.updateUserBadge; },
    updateAdminButtons: function () { return typeof updateAdminButtons === 'function' ? updateAdminButtons : window.updateAdminButtons; },
    updatePartyFilterInfo: function () { return typeof updatePartyFilterInfo === 'function' ? updatePartyFilterInfo : window.updatePartyFilterInfo; },
    showLoginForm: function () { return typeof showLoginForm === 'function' ? showLoginForm : window.showLoginForm; },
    showPartyLoginForm: function () { return typeof showPartyLoginForm === 'function' ? showPartyLoginForm : window.showPartyLoginForm; },
    openProfile: function () { return typeof openProfile === 'function' ? openProfile : window.openProfile; },
    doLogout: function () { return typeof doLogout === 'function' ? doLogout : window.doLogout; },
    applyLogo: function () { return typeof applyLogo === 'function' ? applyLogo : window.applyLogo; },
    populatePartyList: function () { return typeof populatePartyList === 'function' ? populatePartyList : window.populatePartyList; },
    renderPartyCategoryReport: function () { return typeof renderPartyCategoryReport === 'function' ? renderPartyCategoryReport : window.renderPartyCategoryReport; },
    /* બહારથી આવતું નામ જે આ એપમાં નથી — ફક્ત સલામત fallback માટે. */
    uid: function () { return typeof uid === 'function' ? uid : window.uid; }
  };

  /* લખી શકાય એવાં નામ — અને દરેકની સાચી જગ્યા. ફંક્શન આ યાદીમાં જ નથી. */
  var WRITERS = {
    currentSession: function (v) { currentSession = v; },
    messages: function (v) { messages = v; },
    loginHistory: function (v) { loginHistory = v; },
    guarantorChangeForms: function (v) { guarantorChangeForms = v; },
    logoSettings: function (v) { logoSettings = v; },
    reportColSettings: function (v) { reportColSettings = v; },
    LOAN_PLANS: function (v) { LOAN_PLANS = v; },
    LOAN_TERMS: function (v) { LOAN_TERMS = v; },
    GC_TERMS: function (v) { GC_TERMS = v; },
    /* Cloud pull આ પણ લખે છે; પહેલાં મૂળ `let` જ સીધા બદલાતાં. */
    entries: function (v) { entries = v; },
    parties: function (v) { parties = v; },
    users: function (v) { users = v; },
    categories: function (v) { categories = v; },
    moduleRecords: function (v) { moduleRecords = v; },
    customModules: function (v) { customModules = v; },
    loanForms: function (v) { loanForms = v; }
  };

  var warnedRead = Object.create(null);
  var warnedWrite = Object.create(null);

  function read(name, fallback) {
    var getter = READERS[name];
    if (!getter) {
      /* પહેલાં eval ચૂપચાપ undefined આપતું — હવે ખબર પડે, પણ તોડે નહીં. */
      if (!warnedRead[name]) {
        warnedRead[name] = 1;
        try { console.warn('[LedgerRuntime] unknown read:', name); } catch (_) {}
      }
      return fallback;
    }
    try {
      var value = getter();
      return value === undefined ? fallback : value;
    } catch (_) {
      return fallback;
    }
  }

  function write(name, value) {
    var setter = WRITERS[name];
    if (!setter) {
      if (!warnedWrite[name]) {
        warnedWrite[name] = 1;
        try { console.warn('[LedgerRuntime] refused write:', name, '(not a writable runtime value)'); } catch (_) {}
      }
      return false;
    }
    try { setter(value); return true; } catch (_) { return false; }
  }

  return Object.freeze({
    read: read,
    write: write,
    /* બે બ્લોકમાં એ જ જોડી વાપરવા માટે. */
    names: Object.freeze(Object.keys(READERS)),
    writable: Object.freeze(Object.keys(WRITERS))
  });
})();
try { window.LedgerRuntime = LedgerRuntime; } catch (_) {}

/* A login handoff is a transaction, not a sequence of best-effort storage
   writes.  The bridge is the one place that can snapshot both the private
   ledger state and the storage used by the older provider implementations.
   PartyOnboard adds its private OTP state through the optional hooks. */
window.AYMSessionTransaction = (function () {
  'use strict';
  var active = null;
  var runtimeNames = ['entries', 'parties', 'categories', 'users', 'currentSession', 'messages', 'loginHistory',
    'guarantorChangeForms', 'logoSettings', 'reportColSettings', 'LOAN_PLANS', 'LOAN_TERMS',
    'GC_TERMS', 'moduleRecords', 'customModules', 'loanForms', 'activeFilters'];
  var globalNames = ['aymPartyReadOnlyCloud', 'aymSupabaseLedgerAuth', 'aymSupabaseCloudAuthorized',
    'aymGuarantorDirectory', 'aymAccounts', 'aymSectionKinds', '__aymSessionTransitionBlocked'];
  var extraLocalKeys = ['aym_phone_auth_v1', 'aym_login_door_v1', 'aym_supabase_ledger_session_v1',
    'fm_push_pending_v1', 'fm_cloud_config_v1', 'fm_sync_log_v1', 'fm_section_kinds_v1',
    'fm_entry_view_default_v1', 'fm_loan_settings_v1', 'aym_member_fee_config_v1',
    'aym_party_email_pending_v1', 'aym_sb_cfg_v1', 'aym_license_config_v1', 'aym_cloud_push_v1118',
    'aym_supabase_primary_v1281'];

  function copy(value, seen) {
    if (value === null || typeof value !== 'object') return value;
    seen = seen || [];
    if (seen.indexOf(value) >= 0) throw new Error('Session snapshot contains a circular value.');
    var nextSeen = seen.concat([value]);
    if (Array.isArray(value)) return value.map(function (item) { return copy(item, nextSeen); });
    if (typeof Set !== 'undefined' && value instanceof Set) {
      var set = new Set(); value.forEach(function (item) { set.add(copy(item, nextSeen)); }); return set;
    }
    if (typeof Map !== 'undefined' && value instanceof Map) {
      var map = new Map(); value.forEach(function (item, key) { map.set(copy(key, nextSeen), copy(item, nextSeen)); }); return map;
    }
    var out = {};
    Object.keys(value).forEach(function (key) { out[key] = copy(value[key], nextSeen); });
    return out;
  }
  function localKeys() {
    var keys = extraLocalKeys.slice();
    var names = LedgerRuntime.read('S', {}) || {};
    Object.keys(names).forEach(function (name) {
      if (typeof names[name] === 'string') keys.push(names[name]);
    });
    return keys.filter(function (key, index) { return keys.indexOf(key) === index; });
  }
  function readValues(storage, keys) {
    var values = {};
    keys.forEach(function (key) { values[key] = storage.getItem(key); });
    return values;
  }
  function capture(options) {
    var runtime = {}, globals = {};
    runtimeNames.forEach(function (name) {
      var value = LedgerRuntime.read(name, undefined);
      runtime[name] = { reference: value, value: copy(value) };
    });
    globalNames.forEach(function (name) {
      globals[name] = { present: Object.prototype.hasOwnProperty.call(window, name), value: copy(window[name]) };
    });
    var snapshot = {
      local: readValues(localStorage, localKeys()),
      session: readValues(sessionStorage, ['aym_phone_auth_v1']),
      runtime: runtime,
      globals: globals,
      extra: null
    };
    if (options && typeof options.capture === 'function') snapshot.extra = options.capture();
    return snapshot;
  }
  function restoreValues(storage, values) {
    var ok = true;
    Object.keys(values).forEach(function (key) {
      try {
        var current = storage.getItem(key), wanted = values[key];
        if (current === wanted) return;
        /* Remove a changed value first so a quota failure cannot prevent the
           old, usually smaller, session from being put back. */
        if (current !== null) storage.removeItem(key);
        if (wanted === null) {
          if (storage.getItem(key) !== null) ok = false;
        } else {
          storage.setItem(key, wanted);
          if (storage.getItem(key) !== wanted) ok = false;
        }
      } catch (_) { ok = false; }
    });
    return ok;
  }
  function restore(snapshot, options) {
    var ok = restoreValues(localStorage, snapshot.local) && true;
    ok = restoreValues(sessionStorage, snapshot.session) && ok;
    Object.keys(snapshot.runtime).forEach(function (name) {
      var saved = snapshot.runtime[name];
      try {
        if (name === 'activeFilters') {
          var target = saved.reference;
          if (target && typeof target === 'object') {
            Object.keys(target).forEach(function (key) { delete target[key]; });
            Object.keys(saved.value || {}).forEach(function (key) { target[key] = copy(saved.value[key]); });
          }
        } else if (LedgerRuntime.write(name, copy(saved.value)) === false) ok = false;
      } catch (_) { ok = false; }
    });
    Object.keys(snapshot.globals).forEach(function (name) {
      var saved = snapshot.globals[name];
      try {
        if (saved.present) window[name] = copy(saved.value);
        else delete window[name];
      } catch (_) { ok = false; }
    });
    if (options && typeof options.restore === 'function') {
      try { options.restore(snapshot.extra); } catch (_) { ok = false; }
    }
    return ok;
  }
  function error(code, cause) {
    var e = cause instanceof Error ? cause : new Error(String(cause && cause.message || cause || code));
    if (!e.code) e.code = code;
    return e;
  }
  function begin(options) {
    /* A set guard without an active owner is an uncertain prior rollback, not
       permission for another identity transition to clear it. */
    if (active || window.__aymSessionTransitionBlocked === true) throw error('session_transition_in_progress');
    var opts = options || {};
    var snapshot;
    try { snapshot = capture(opts); } catch (e) { throw error('session_snapshot_failed', e); }
    var tx = { snapshot: snapshot, options: opts, done: false, promise: null };
    active = tx;
    window.__aymSessionTransitionBlocked = true;
    return tx;
  }
  function rollback(tx, cause) {
    if (!tx || tx.done) return error(tx && tx.options && tx.options.code || 'session_transition_failed', cause);
    var ok = false;
    try { ok = restore(tx.snapshot, tx.options); } catch (_) { ok = false; }
    tx.done = true;
    var failure = error(tx.options && tx.options.code || 'session_transition_failed', cause);
    if (!ok) {
      /* Never turn an uncertain rollback into a successful Admin handoff. */
      window.__aymSessionTransitionBlocked = true;
      failure.code = tx.options && tx.options.rollbackCode || 'session_rollback_failed';
      failure.rollbackFailed = true;
      active = tx;
    } else {
      active = null;
    }
    return failure;
  }
  function reset(tx, cause) {
    /* A ledger chooser stays open after a refused selection. Restore every
       partial write but keep the same transaction pending so the user can
       retry; this is not a successful commit and must not release the guard. */
    if (!tx || active !== tx || tx.done) throw error('session_transition_in_progress', cause);
    var ok = false;
    try { ok = restore(tx.snapshot, tx.options); } catch (_) { ok = false; }
    if (!ok) {
      tx.done = true;active = tx;window.__aymSessionTransitionBlocked = true;
      var failure = error(tx.options && tx.options.rollbackCode || 'session_rollback_failed', cause);
      failure.code = tx.options && tx.options.rollbackCode || 'session_rollback_failed';
      failure.rollbackFailed = true;
      throw failure;
    }
    window.__aymSessionTransitionBlocked = true;
    return true;
  }
  function complete(tx) {
    if (!tx || active !== tx || tx.done) throw error('session_transition_in_progress');
    tx.done = true;
    active = null;
    window.__aymSessionTransitionBlocked = false;
    return true;
  }
  function run(tx, work) {
    if (!tx || tx.done || active !== tx) return Promise.reject(error('session_transition_in_progress'));
    var result = Promise.resolve().then(function () { return work(tx); });
    tx.promise = result.then(function (value) {
      if (value === false) throw error(tx.options && tx.options.code || 'session_transition_failed');
      try { complete(tx); } catch (e) { throw rollback(tx, e); }
      return value === undefined ? true : value;
    }, function (cause) { throw rollback(tx, cause); });
    /* A throw from complete() must use the same rollback path as a work error. */
    tx.promise = tx.promise.catch(function (cause) {
      if (active === tx && !tx.done) throw rollback(tx, cause);
      throw cause;
    });
    return tx.promise;
  }
  function write(storage, key, value) {
    storage.setItem(key, String(value));
    if (storage.getItem(key) !== String(value)) throw error('session_storage_failed');
    return true;
  }
  function remove(storage, key) {
    storage.removeItem(key);
    if (storage.getItem(key) !== null) throw error('session_storage_failed');
    return true;
  }
  return Object.freeze({
    begin: begin, run: run, complete: complete, rollback: rollback, reset: reset,
    write: write, remove: remove, copy: copy,
    active: function () { return active; }
  });
})();
