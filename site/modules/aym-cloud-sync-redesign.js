/* AYM Smart Ledger — Cloud Sync panel redesign: behaviour.
   ----------------------------------------------------------
   Progressive enhancement only. This file NEVER writes ledger data; it only:
     1. mirrors #cloudAutoSync (the checkbox the save path reads) onto the
        Auto/Manual segmented control;
     2. dims/enables the three push-topic switches with the master one;
     3. shows a read-only "સર્વર પર N ડિવાઇસ નોંધાયેલ" line via aymPushNotify.status()
        (the same /rest/v1/rpc/aym_push_prefs call aymPushPaint already makes);
     4. wires "ટેસ્ટ સૂચના મોકલો" to a real on-device notification through the
        service worker (or the Notification constructor as a fallback).
   Every control keeps its original id/type/data-aym-* handler, so the existing
   behaviour, tests and CSP stay intact. */
(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  ready(function () {
    /* ---------- 1. Auto / Manual segmented control ---------- */
    var auto = document.getElementById('cloudAutoSync');
    var segAuto = document.getElementById('aymSegAuto');
    var segManual = document.getElementById('aymSegManual');
    if (auto && segAuto && segManual) {
      var paintSeg = function () {
        var on = !!auto.checked;
        segAuto.classList.toggle('is-active', on);
        segManual.classList.toggle('is-active', !on);
        segAuto.setAttribute('aria-pressed', on ? 'true' : 'false');
        segManual.setAttribute('aria-pressed', on ? 'false' : 'true');
      };
      var setAuto = function (on) {
        auto.checked = !!on;
        try { auto.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
        paintSeg();
      };
      segAuto.addEventListener('click', function () { setAuto(true); });
      segManual.addEventListener('click', function () { setAuto(false); });
      auto.addEventListener('change', paintSeg);
      paintSeg();
    }

    /* ---------- 2. Last-synced mirror (reads the existing status line) ---------- */
    var lastEl = document.getElementById('aymCsLastSync');
    var srcLast = document.getElementById('cloudLastSync');
    var srcCount = document.getElementById('cloudRecordCount');
    if (lastEl && srcLast) {
      var paintLine = function () {
        var when = String(srcLast.textContent || '').trim();
        var count = srcCount ? String(srcCount.textContent || '').trim() : '';
        lastEl.textContent = 'છેલ્લું સિંક: ' + (when || '—') + (count && count !== '0' ? ' · ' + count + ' રેકોર્ડ' : '');
      };
      paintLine();
      setInterval(paintLine, 5000);
    }

    /* ---------- 3. Topics dim with the master switch ---------- */
    var master = document.getElementById('cloudPushNotify');
    var topics = document.getElementById('aymCsTopics');
    if (master && topics) {
      var dim = function () { topics.classList.toggle('is-off', !master.checked); };
      master.addEventListener('change', dim);
      dim();
      /* aymPushPaint flips .checked without an event, so poll lightly */
      setInterval(dim, 1500);
    }

    /* ---------- 4. "સર્વર પર N ડિવાઇસ" line ---------- */
    var srvLine = document.getElementById('aymPushServerLine');
    var recheck = document.getElementById('aymPushRecheck');
    var refreshDevices = function () {
      if (!srvLine) return;
      var kit = window.aymPushNotify;
      if (!kit || typeof kit.status !== 'function') { srvLine.textContent = '—'; return; }
      Promise.resolve()
        .then(function () { return kit.status(); })
        .then(function (st) {
          var n = st && st.devices ? Number(st.devices) : 0;
          if (n > 0) {
            srvLine.textContent = 'સર્વર પર ' + n + ' ડિવાઇસ નોંધાયેલ';
            srvLine.classList.add('is-good');
          } else {
            srvLine.textContent = 'હજુ કોઈ ડિવાઇસ જોડાયેલ નથી';
            srvLine.classList.remove('is-good');
          }
        })
        .catch(function () { /* offline or not signed in — keep the line quiet */ });
    };
    if (recheck) {
      recheck.addEventListener('click', function () {
        try {
          if (typeof window.aymPushPaint === 'function') {
            Promise.resolve(window.aymPushPaint()).then(refreshDevices).catch(refreshDevices);
            return;
          }
        } catch (e) { /* fall through */ }
        refreshDevices();
      });
    }
    /* refresh once the master flips or the page becomes visible again */
    if (master) master.addEventListener('change', function () { setTimeout(refreshDevices, 1800); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshDevices(); });
    refreshDevices();

    /* ---------- 5. Send test notification (on-device) ---------- */
    var testBtn = document.getElementById('aymTestNotify');
    if (testBtn) {
      testBtn.addEventListener('click', function () {
        var showToast = typeof window.showToast === 'function' ? window.showToast : function (m) { window.alert(m); };
        if (!('Notification' in window)) { showToast('આ બ્રાઉઝરમાં સૂચના આધાર નથી'); return; }
        if (window.Notification.permission !== 'granted') { showToast('પહેલાં ફોન સૂચના ચાલુ કરો'); return; }
        var options = {
          body: 'Smart Ledger — ટેસ્ટ સૂચના 🔔',
          icon: './icons/app-icon-192.png',
          badge: './icons/favicon-64.png',
          tag: 'aym-test',
          renotify: true
        };
        var viaSW = navigator.serviceWorker && navigator.serviceWorker.getRegistration
          ? navigator.serviceWorker.getRegistration().then(function (reg) {
              if (reg && reg.showNotification) return reg.showNotification('🔔 ટેસ્ટ સૂચના', options);
              throw new Error('no-sw');
            })
          : Promise.reject(new Error('no-sw'));
        viaSW
          .then(function () { showToast('ટેસ્ટ સૂચના મોકલાઈ — આ ફોન પર જુઓ'); })
          .catch(function () {
            try { new window.Notification('🔔 ટેસ્ટ સૂચના', options); showToast('ટેસ્ટ સૂચના મોકલાઈ — આ ફોન પર જુઓ'); }
            catch (e) { showToast('ટેસ્ટ સૂચના મોકલાઈ શકાઈ નથી'); }
          });
      });
    }
  });
})();
