
(function () {
  'use strict';
  var APP = window.AYM_APP || { version: '', code: 0 };
  var IDS = ['aymVerChip', 'aymVerLogin', 'aymVerNav'];

  function nativeName() {
    try {
      var n = window.AndroidBridge;
      if (n && typeof n.appVersionName === 'function') { var v = n.appVersionName(); if (v) return String(v); }
    } catch (e) {}
    return '';
  }
  function name() { return nativeName() || APP.version || ''; }

  function paint() {
    var v = name(); if (!v) return;
    var txt = 'v' + v;
    for (var i = 0; i < IDS.length; i++) {
      var el = document.getElementById(IDS[i]);
      if (el && el.textContent !== txt && !el.classList.contains('has-update')) el.textContent = txt;
    }
    var chip = document.getElementById('aymVerChip');
    if (chip) chip.title = 'એપનું વર્ઝન v' + v + ' — અપડેટ માટે ક્લિક કરો';
  }

  window.aymOpenUpdate = function () {
    var loggedIn = false, adminRole = false;
    try { loggedIn = !!(typeof currentSession !== 'undefined' && currentSession && currentSession.userId); } catch (e) {}
    try { adminRole = !!(typeof isAdmin === 'function' && isAdmin()); } catch (e) {}
    if (!loggedIn || !adminRole) {
      var v = name();
      try { if (typeof window.aymUpdateCheck === 'function') window.aymUpdateCheck(); } catch (e) {}
      try {
        var info = (typeof window.aymUpdateInfo === 'function') ? window.aymUpdateInfo() : null;
        var has = !!(info && info.remote && info.remote.code > info.code);
        var msg = has
          ? ('🔄 નવું વર્ઝન v' + info.remote.version + ' ઉપલબ્ધ છે')
          : ('✅ AYM Smart Ledger v' + (v || '') + ' — એપ તાજી છે');
        if (typeof window.showToast === 'function') window.showToast(msg);
      } catch (e) {}
      return;
    }
    try { if (typeof window.openSettings === 'function') window.openSettings(); } catch (e) {}
    try { if (typeof window.switchSettingsTab === 'function') window.switchSettingsTab('update'); } catch (e) {}
  };

  function tick() {
    var info = null;
    try { info = (typeof window.aymUpdateInfo === 'function') ? window.aymUpdateInfo() : null; } catch (e) {}
    var has = !!(info && info.remote && info.remote.code > info.code);
    var chip = document.getElementById('aymVerChip');
    if (chip) {
      chip.classList.toggle('has-update', has);
      chip.textContent = has ? ('v' + name() + ' · નવું') : ('v' + name());
      chip.title = has ? ('નવું વર્ઝન v' + info.remote.version + ' ઉપલબ્ધ — અપડેટ કરવા ક્લિક કરો')
                       : ('એપનું વર્ઝન v' + name() + ' — તપાસવા ક્લિક કરો');
    }
    var dot = document.getElementById('aymVerNavDot');
    if (dot) {
      dot.classList.toggle('has-update', has);
      dot.title = has ? 'નવું વર્ઝન ઉપલબ્ધ' : 'એપ તાજી છે';
    }
  }

  function bind() {
    for (var i = 0; i < IDS.length; i++) {
      (function (el) {
        if (!el) return;
        if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
        if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
        el.addEventListener('click', window.aymOpenUpdate);
        el.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.aymOpenUpdate(); }
        });
      })(document.getElementById(IDS[i]));
    }
    paint(); tick();
    setInterval(paint, 4000);
    setInterval(tick, 5000);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') { paint(); tick(); }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
