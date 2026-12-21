
/* =====================================================================
 સેટિંગ મેનુ — “બંધ” અને “નવું” કાયમી લેબલ દૂર + અપડેટ આવે ત્યારે જ ડોટ
   1) ક્લાઉડ સિંક પરનું કાયમી “બંધ” લેબલ કાઢી નાખે છે.
   2) એપ અપડેટ પરનું કાયમી “નવું” લેબલ કાઢી નાખે છે.
   3) નવું વર્ઝન સાચે જ ઉપલબ્ધ હોય ત્યારે જ “એપ અપડેટ” ની બાજુમાં નાનો ડોટ દેખાય,
 અને અપડેટ થઈ જાય (એપનું વર્ઝન વધી જાય) એટલે ડોટ જાતે નીકળી જાય.
 બીજું કંઈ બદલતું નથી — ડેટા/સિંક/અપડેટનું કામ એમ જ ચાલુ રહે છે.
   ===================================================================== */
(function () {
  'use strict';

  var HIDE_TEXT = { tabCloud: ['બંધ', 'ઓફ', 'OFF', 'off'], tabUpdate: ['નવું', 'નવુ', 'NEW', 'new'] };
  var POLL = 2500;

  function el(id) { return document.getElementById(id); }

  /* ---------- 1. કાયમી લેબલ દૂર ---------- */
  function stripStaticBadges() {
    Object.keys(HIDE_TEXT).forEach(function (id) {
      var btn = el(id);
      if (!btn) return;
      var badges = btn.querySelectorAll('.la-badge');
      for (var i = 0; i < badges.length; i++) {
        var t = (badges[i].textContent || '').trim();
        if (HIDE_TEXT[id].indexOf(t) >= 0) badges[i].remove();
      }
    });
  }

  /* ---------- 2. સાચું નવું વર્ઝન છે કે નહીં ---------- */
  function versionInfo() {
    var info = null;
    try { info = (typeof window.aymUpdateInfo === 'function') ? window.aymUpdateInfo() : null; } catch (e) {}
    var cur = info ? (parseInt(info.code, 10) || 0) : 0;
    var rem = (info && info.remote) ? (parseInt(info.remote.code, 10) || 0) : 0;
    var name = (info && info.remote && info.remote.version) ? String(info.remote.version) : '';
    /* અપડેટ-તપાસ દરમિયાન મળેલી માહિતી પણ ધ્યાનમાં લો */
    try {
      var g = window.__aymRemote;
      if (g && (parseInt(g.code, 10) || 0) > rem) { rem = parseInt(g.code, 10) || 0; name = String(g.version || name); }
    } catch (e) {}
    return { current: cur, remote: rem, version: name, has: rem > cur && cur > 0 };
  }

  /* ---------- 3. ડોટ ---------- */
  function dotNode(create) {
    var btn = el('tabUpdate');
    if (!btn) return null;
    var d = btn.querySelector('.la-newdot');
    if (!d && create) {
      d = document.createElement('span');
      d.className = 'la-newdot';
      d.setAttribute('role', 'status');
      d.setAttribute('aria-label', 'નવું વર્ઝન ઉપલબ્ધ');
      d.addEventListener('click', function (ev) {
        /* ડોટ દબાવો તો સીધું અપડેટ વિભાગ ખૂલે */
        ev.stopPropagation();
        try { if (typeof window.aymOpenUpdate === 'function') window.aymOpenUpdate(); } catch (e) {}
      });
      var badge = btn.querySelector('.la-badge');
      if (badge && badge.parentNode === btn) btn.insertBefore(d, badge);
      else btn.appendChild(d);
    }
    return d;
  }

  function paint() {
    stripStaticBadges();
    var v = versionInfo();
    var d = dotNode(v.has);
    if (!d) return;
    d.classList.toggle('on', v.has);
    d.title = v.has ? ('નવું વર્ઝન v' + (v.version || '') + ' ઉપલબ્ધ — અપડેટ કરવા દબાવો') : '';
    /* સાઇડબારમાં જૂનું વર્ઝન-ચિહ્ન હોય તો એ પણ એ જ માહિતી બતાવે */
    var old = el('aymVerNavDot');
    if (old) old.classList.toggle('has-update', v.has);
  }

  /* ---------- 4. ક્યારે ક્યારે તપાસવું ---------- */
  function loop() {
    paint();
    /* મેનુ ફરી બને (ટૅબ બદલાય) ત્યારે પણ લેબલ પાછું ન આવે */
    var nav = el('settingsNav');
    if (nav && !nav.__laDotObs) {
      nav.__laDotObs = true;
      try {
        new MutationObserver(function () { stripStaticBadges(); paint(); })
          .observe(nav, { childList: true, subtree: true, characterData: true });
      } catch (e) {}
    }
  }

  setInterval(loop, POLL);
  document.addEventListener('DOMContentLoaded', function () { setTimeout(loop, 300); });
  window.addEventListener('load', function () { setTimeout(loop, 900); });
  try {
    if (typeof window.switchSettingsTab === 'function' && !window.switchSettingsTab.__laDot) {
      var orig = window.switchSettingsTab;
      var wrapped = function () {
        var out = orig.apply(this, arguments);
        setTimeout(loop, 60); setTimeout(loop, 500);
        return out;
      };
      wrapped.__laDot = true;
      window.switchSettingsTab = wrapped;
    }
  } catch (e) {}
  /* અપડેટ-તપાસ પૂરી થાય એટલે તરત ડોટ ગોઠવો */
  try {
    if (typeof window.aymUpdateCheck === 'function' && !window.aymUpdateCheck.__laDot) {
      var oc = window.aymUpdateCheck;
      var wc = function () { var p = oc.apply(this, arguments); setTimeout(loop, 400); return p; };
      wc.__laDot = true;
      window.aymUpdateCheck = wc;
    }
  } catch (e) {}
  window.aymUpdateDotPaint = paint;
})();

