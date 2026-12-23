
(function () {
  'use strict';
  /* 1) સેટિંગ્સમાં ટૅબ બદલો ત્યારે પેનલ ઉપરથી શરૂ થાય (અડધું કપાયેલું ન દેખાય) */
  function resetPanelScroll() {
    try {
      document.querySelectorAll('.settings-panel-section.active .settings-panel-scroll').forEach(function (el) {
        el.scrollTop = 0;
      });
    } catch (e) {}
  }
  var origTab = window.switchSettingsTab;
  if (typeof origTab === 'function') {
    window.switchSettingsTab = function () {
      var r = origTab.apply(this, arguments);
      setTimeout(resetPanelScroll, 30);
      return r;
    };
  }

  /* 2) મોબાઇલ નંબર સુંદર દેખાવમાં: +91 94266 74770 */
  window.aymPrettyMobile = function (v) {
    var d = String(v || '').replace(/\D/g, '');
    if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
    if (d.length === 10 && /^[6-9]/.test(d)) return '+91 ' + d.slice(0, 5) + ' ' + d.slice(5);
    return v || '';
  };
  document.addEventListener('focusout', function (ev) {
    var t = ev.target;
    if (!t || t.type !== 'tel' || !t.classList || !t.classList.contains('auto-prefix-mobile')) return;
    var pretty = window.aymPrettyMobile(t.value);
    if (pretty) t.value = pretty;
  }, true);

  /* 4) સેટિંગ્સ અથવા sticky actions ખુલ્લાં હોય ત્યારે toast/dock યોગ્ય સ્તરે રહે */
  function syncModalFlag() {
    try {
      /* ફક્ત એ મોડલ માટે જ્યાં નીચે ચીપકેલો સેવ-બટન છે (પ્રોફાઇલ) */
      var any = false;
      document.querySelectorAll('.modal-overlay').forEach(function (ov) {
        if (getComputedStyle(ov).display === 'none') return;
        if (ov.id === 'settingsModal') { any = true; return; }
        var bar = ov.querySelector('.modal-actions');
        if (bar && getComputedStyle(bar).position === 'sticky') any = true;
      });
      document.body.classList.toggle('aym-modal-open', any);
    } catch (e) {}
  }
  try {
    var mo = new MutationObserver(syncModalFlag);
    document.querySelectorAll('.modal-overlay').forEach(function (ov) {
      mo.observe(ov, { attributes: true, attributeFilter: ['style', 'class'] });
    });
    new MutationObserver(syncModalFlag).observe(document.body, { childList: true, subtree: false });
    syncModalFlag();
  } catch (e) {}
  /* 3) પ્રોફાઇલ ખૂલે ત્યારે નંબર સુંદર દેખાવમાં */
  var origOpen = window.openProfile;
  if (typeof origOpen === 'function') {
    window.openProfile = function () {
      var r = origOpen.apply(this, arguments);
      try {
        var f = document.getElementById('profileMobile');
        if (f && f.value) f.value = window.aymPrettyMobile(f.value);
      } catch (e) {}
      return r;
    };
  }
})();
