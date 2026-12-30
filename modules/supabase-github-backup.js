
(function () {
  'use strict';
  var F = (typeof LedgerFeatures !== 'undefined' && LedgerFeatures) ? LedgerFeatures.cloud : (window.LedgerFeatures && window.LedgerFeatures.cloud);
  if (!F) return;
  function msg(text) { try { if (typeof window.showToast === 'function') window.showToast(text); } catch (_) {} }
  var GH_TOKEN_SESSION_KEY = 'aym_gh_token_session_v1';
  function readSessionToken() { try { return typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem(GH_TOKEN_SESSION_KEY) || '') : ''; } catch (_) { return ''; } }
  function writeSessionToken(tok) { try { if (typeof sessionStorage !== 'undefined') { if (tok) sessionStorage.setItem(GH_TOKEN_SESSION_KEY, tok); else sessionStorage.removeItem(GH_TOKEN_SESSION_KEY); } } catch (_) {} }
  function cfg() {
    var c = window.cloudCfg || cloudCfg;
    if (c && !c.ghToken) {
      var st = readSessionToken();
      if (st) c.ghToken = st;
    }
    return c;
  }
  function store() {
    try {
      var c = cfg();
      if (c && c.ghToken) writeSessionToken(c.ghToken);
      var persistCopy = Object.assign({}, c);
      delete persistCopy.ghToken;
      if (typeof window.saveCloudConfig === 'function') {
        var origTok = c.ghToken;
        c.ghToken = '';
        try { window.saveCloudConfig(c); } finally { c.ghToken = origTok; }
      } else {
        localStorage.setItem('fm_cloud_config_v1', JSON.stringify(persistCopy));
      }
    } catch (_) {}
  }
  function status(text) { var el = document.getElementById('supabaseAuthStatus'); if (el) el.textContent = text; }
  function read(id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; }
  function collectSupabase() {
    var c = cfg();
    ['supabaseUrl','supabaseAnonKey','supabaseAdminEmail','supabaseOrganizationId','supabaseSyncKey'].forEach(function (key) {
      var el = document.getElementById(key);
      if (!el) return;
      var value = String(el.value || '').trim();
      if (value || c.provider === 'supabase' || key === 'supabaseOrganizationId') c[key] = value;
    });
    c.supabaseUrl = String(c.supabaseUrl || '').replace(/\/+$/, '');
    c.supabaseAdminEmail = String(c.supabaseAdminEmail || '').trim().toLowerCase();
    c.supabaseSyncKey = String(c.supabaseSyncKey || 'main').trim() || 'main';
    c.supabaseTable = 'aym_cloud_ledger_snapshots';
    var backup = document.getElementById('githubBackupEnabled');
    if (backup && (c.provider === 'supabase' || backup.checked)) c.githubBackupEnabled = !!backup.checked;
    return c;
  }
  function collectGitHub() {
    var c = cfg(), active = c.provider === 'github';
    var pairs = [['ghToken','ghToken'],['ghOwner','ghOwner'],['ghRepo','ghRepo'],['ghBranch','ghBranch'],['ghPath','ghPath']];
    pairs.forEach(function (pair) {
      var el = document.getElementById(pair[0]);
      if (!el) return;
      var value = String(el.value || '').trim();
      if (value || active || pair[1] === 'ghBranch' || pair[1] === 'ghPath') c[pair[1]] = value;
    });
    c.ghBranch = String(c.ghBranch || 'main').trim() || 'main';
    c.ghPath = String(c.ghPath || 'ledger-data.json').trim().replace(/^\/+/, '') || 'ledger-data.json';
    return c;
  }
  async function hydrateSupabaseFields() {
    var c = cfg(), project = {};
    try { project = JSON.parse(localStorage.getItem('aym_license_config_v1') || '{}') || {}; } catch (_) {}
    if (!project.supabaseUrl || !project.publishableKey) {
      try { var r = await fetch('./licensing-config.json', { cache: 'no-store' }); if (r.ok) project = Object.assign(project, await r.json()); } catch (_) {}
    }
    var url = c.supabaseUrl || project.supabaseUrl || '';
    var key = c.supabaseAnonKey || project.publishableKey || '';
    if (!c.supabaseUrl && url) c.supabaseUrl = url;
    if (!c.supabaseAnonKey && key) c.supabaseAnonKey = key;
    if (!c.supabaseTable || c.supabaseTable === 'aym_ledger_snapshots') c.supabaseTable = 'aym_cloud_ledger_snapshots';
    if (!c.supabaseSyncKey) c.supabaseSyncKey = 'main';
    store();
    [['supabaseUrl', c.supabaseUrl],['supabaseAnonKey', c.supabaseAnonKey],['supabaseAdminEmail', c.supabaseAdminEmail],['supabaseOrganizationId', c.supabaseOrganizationId],['supabaseSyncKey', c.supabaseSyncKey]].forEach(function (pair) {
      var el = document.getElementById(pair[0]); if (el && !el.value) el.value = pair[1] || '';
    });
    var backup = document.getElementById('githubBackupEnabled'); if (backup) backup.checked = !!c.githubBackupEnabled;
    var savedSession = F.supabaseLoadSession();
    if (savedSession) status('Supabase session આ browserમાં છે. કનેક્શન તપાસો દબાવી પરવાનગી ચકાસો.');
  }
  window.connectSupabaseCloud = async function () {
    var run = async function () {
      await hydrateSupabaseFields();
      var c = collectSupabase();
      c.provider = 'supabase';
      store();
      try { return await F.supabaseSendAdminOtp(); }
      catch (e) { status(e.message || 'ઇમેલ OTP મોકલી શકાયો નહીં'); msg('❌ ' + (e.message || 'ઇમેલ OTP મોકલી શકાયો નહીં')); return false; }
    };
    return typeof window.aymWithBtnLoading === 'function' ? window.aymWithBtnLoading('supabaseConnectBtn', run) : run();
  };
  window.verifySupabaseCloudOtp = async function () {
    var run = async function () {
      await hydrateSupabaseFields();
      var c = collectSupabase();
      c.provider = 'supabase';
      store();
      try { return await F.supabaseConnectAdmin(); }
      catch (e) { status(e.message || 'OTP ચકાસણી નિષ્ફળ'); msg('❌ ' + (e.message || 'OTP ચકાસણી નિષ્ફળ')); return false; }
    };
    return typeof window.aymWithBtnLoading === 'function' ? window.aymWithBtnLoading('supabaseVerifyOtpBtn', run) : run();
  };
  window.testSupabaseCloud = async function () {
    var run = async function () {
      await hydrateSupabaseFields();
      var c = collectSupabase(); c.provider = 'supabase'; store();
      status('Supabase connection તપાસી રહ્યા છીએ…');
      try {
        var auth = await F.supabaseEnsureAdmin();
        var row = await F.supabaseFetchRow();
        var org = document.getElementById('supabaseOrganizationId'); if (org) org.value = auth.organizationId;
        store();
        status(row ? '✅ કનેક્શન સફળ. Supabaseમાં Ledger data મળ્યો.' : '✅ કનેક્શન સફળ. હજી Ledger data નથી; પહેલો Sync કરો.');
        msg(row ? '✅ Supabase કનેક્શન અને Ledger data મળ્યા' : '✅ Supabase કનેક્શન સફળ; પહેલો Sync કરો');
        try { F.updateCloudUI(); } catch (_) {}
        return true;
      } catch (e) { status(e.message || 'Supabase કનેક્શન નિષ્ફળ'); msg('❌ ' + (e.message || 'Supabase કનેક્શન નિષ્ફળ')); return false; }
    };
    return typeof window.aymWithBtnLoading === 'function' ? window.aymWithBtnLoading('supabaseTestBtn', run) : run();
  };
  window.disconnectSupabaseCloud = async function () {
    var run = async function () {
      try { await F.supabaseDisconnectAdmin(); status('Supabaseમાંથી Sign out થયું.'); }
      catch (e) { status(e.message || 'Sign out નિષ્ફળ'); }
    };
    return typeof window.aymWithBtnLoading === 'function' ? window.aymWithBtnLoading('supabaseDisconnectBtn', run) : run();
  };
  var originalPush = F.syncPushToCloud;
  if (typeof originalPush === 'function') F.syncPushToCloud = async function () {
    if ((cfg().provider || 'jsonbin') !== 'supabase') return originalPush.apply(this, arguments);
    try {
      var result = await originalPush.apply(this, arguments);
      if (result === false) msg('⚠️ Supabase Sync થઈ શક્યું નહીં. Admin sign-in અને connection settings તપાસો.');
      else if (cfg().githubBackupEnabled && cfg().lastGitHubBackupError) msg('✅ Supabase Sync થયું; ⚠️ GitHub backup નિષ્ફળ: ' + cfg().lastGitHubBackupError);
      else msg(cfg().githubBackupEnabled ? '✅ Supabase Sync અને GitHub backup બંને થયા' : '✅ Supabase Sync થયું');
      return result;
    } catch (e) { msg('❌ Supabase Sync નિષ્ફળ: ' + (e.message || '')); throw e; }
  };
  var originalPull = F.syncPullFromCloud;
  if (typeof originalPull === 'function') F.syncPullFromCloud = async function () {
    if ((cfg().provider || 'jsonbin') !== 'supabase') return originalPull.apply(this, arguments);
    try { var result = await originalPull.apply(this, arguments); if (result !== false) msg('✅ Supabaseમાંથી merge કરીને લાવ્યું'); return result; }
    catch (e) { msg('❌ Supabase Pull નિષ્ફળ: ' + (e.message || '')); throw e; }
  };
  function githubHeaders(c) {
    return { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + c.ghToken, 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' };
  }
  function githubFileUrl(c) {
    return 'https://api.github.com/repos/' + encodeURIComponent(c.ghOwner) + '/' + encodeURIComponent(c.ghRepo) + '/contents/' + c.ghPath.split('/').map(encodeURIComponent).join('/');
  }
  async function githubJson(response) {
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok) {
      var message = data.message || ('GitHub HTTP ' + response.status);
      if (response.status === 401) message = 'GitHub Token ખોટો અથવા expire થયો છે.';
      if (response.status === 403) message = 'GitHub Tokenને Private Repoના Contents માટે Read/Write permission આપો.';
      if (response.status === 404) message = 'GitHub private Repo/branch મળ્યો નહીં. Owner, Repo અને Branch તપાસો.';
      var error = new Error(message); error.status = response.status; throw error;
    }
    return data;
  }
  window.testGitHubBackup = async function () {
    var c = collectGitHub(); store();
    if (!c.ghToken || !c.ghRepo) { msg('⚠️ GitHub Token અને Data Repo નાખો'); return false; }
    try {
      var user = await githubJson(await fetch('https://api.github.com/user', { headers: githubHeaders(c), cache: 'no-store' }));
      if (!c.ghOwner) { c.ghOwner = user.login || ''; var owner = document.getElementById('ghOwner'); if (owner) owner.value = c.ghOwner; }
      if (!c.ghOwner) throw new Error('GitHub Owner/username મળ્યું નહીં.');
      var repo = await githubJson(await fetch('https://api.github.com/repos/' + encodeURIComponent(c.ghOwner) + '/' + encodeURIComponent(c.ghRepo), { headers: githubHeaders(c), cache: 'no-store' }));
      if (!repo.private) throw new Error('આ Data Repo Public છે. Ledger backup માટે Private Repo વાપરો.');
      if (repo.permissions && repo.permissions.push === false) throw new Error('આ Tokenને Repoમાં લખવાની પરવાનગી નથી. Contents: Read and write સેટ કરો.');
      store();
      msg('✅ GitHubનું Private Repo અને access બરાબર છે');
      return true;
    } catch (e) { msg('❌ ' + (e.message || 'GitHub તપાસ નિષ્ફળ')); return false; }
  };
  function encodeUtf8Base64(value) {
    var bytes = new TextEncoder().encode(value), bin = '', step = 0x8000;
    for (var i = 0; i < bytes.length; i += step) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    return btoa(bin);
  }
  window.aymGitHubBackup = async function (record) {
    var c = cfg();
    if (!c.githubBackupEnabled) return true;
    if (!c.ghToken || !c.ghOwner || !c.ghRepo) throw new Error('GitHub backup ગોઠવણી અધૂરી છે. GitHub tabમાં Token, Owner અને private Repo સેવ કરો.');
    var repoInfo = await githubJson(await fetch('https://api.github.com/repos/' + encodeURIComponent(c.ghOwner) + '/' + encodeURIComponent(c.ghRepo), { headers: githubHeaders(c), cache: 'no-store' }));
    if (!repoInfo || repoInfo.private !== true) {
      throw new Error('સુરક્ષા કારણોસર Public GitHub Repo માં Ledger backup કરી શકાતું નથી. Private Repo પસંદ કરો.');
    }
    var url = githubFileUrl(c), ref = encodeURIComponent(c.ghBranch || 'main'), sha = '';
    var current = await fetch(url + '?ref=' + ref + '&t=' + Date.now(), { headers: githubHeaders(c), cache: 'no-store' });
    if (current.ok) { var file = await current.json(); sha = file.sha || ''; }
    else if (current.status !== 404) await githubJson(current);
    var backup = JSON.parse(JSON.stringify(record || {}));
    backup._meta = backup._meta || {};
    backup._meta.githubBackupAt = new Date().toISOString();
    var body = { message: 'AYM Ledger backup ' + new Date().toISOString(), content: encodeUtf8Base64(JSON.stringify(backup, null, 2)), branch: c.ghBranch || 'main' };
    if (sha) body.sha = sha;
    var saved = await fetch(url, { method: 'PUT', headers: githubHeaders(c), body: JSON.stringify(body) });
    if ((saved.status === 409 || saved.status === 422) && !sha) {
      var retryCurrent = await fetch(url + '?ref=' + ref + '&t=' + Date.now(), { headers: githubHeaders(c), cache: 'no-store' });
      if (retryCurrent.ok) { var retryFile = await retryCurrent.json(); body.sha = retryFile.sha || ''; saved = await fetch(url, { method: 'PUT', headers: githubHeaders(c), body: JSON.stringify(body) }); }
    }
    await githubJson(saved);
    c.lastGitHubBackupAt = new Date().toISOString();
    c.lastGitHubBackupError = '';
    store();
    return true;
  };
  document.addEventListener('click', function (event) {
    if (event.target && event.target.closest && event.target.closest('#ghCreateRepoBtn')) {
      try { collectGitHub(); store(); } catch (_) {}
    }
  }, true);
  hydrateSupabaseFields().catch(function () {});
  setTimeout(function () {
    try { if (typeof window.updateCloudUI === 'function') window.updateCloudUI(); } catch (_) {}
  }, 800);
})();
