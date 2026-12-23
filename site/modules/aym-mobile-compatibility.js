
(function () {
  'use strict';
  var body = document.body;
  if (!body) return;
  var searchDialog = document.getElementById('wsSearchDialog');
  if (searchDialog && typeof searchDialog.showModal !== 'function') {
    searchDialog.showModal = function () {
      this.open = true;
      this.setAttribute('open', '');
      this.classList.add('ws-dialog-fallback-open');
    };
    if (typeof searchDialog.close !== 'function') searchDialog.close = function () {
      if (!this.open) return;
      this.open = false;
      this.removeAttribute('open');
      this.classList.remove('ws-dialog-fallback-open');
      var closeEvent;
      if (typeof Event === 'function') {
        closeEvent = new Event('close');
      } else {
        closeEvent = document.createEvent('Event');
        closeEvent.initEvent('close', false, false);
      }
      this.dispatchEvent(closeEvent);
    };
  }
  function mark(node, className, enabled) {
    if (!node || !node.classList) return;
    if (enabled && !node.classList.contains(className)) node.classList.add(className);
    else if (!enabled && node.classList.contains(className)) node.classList.remove(className);
  }
  function syncChecked() {
    var options = document.querySelectorAll('#entryPenaltyPicker .loan-penalty-options label, #settingsAccounts .aq-option, .aympo-opt');
    for (var i = 0; i < options.length; i++) mark(options[i], 'aym-has-checked', !!options[i].querySelector('input:checked'));
  }
  function markAncestors(id, className, enabled) {
    var node = document.getElementById(id);
    while (node && node !== body) {
      mark(node, className, enabled);
      node = node.parentElement;
    }
  }
  function sync() {
    var versionSubs = document.querySelectorAll('.header .logo .brand .brand-title-line');
    for (var i = 0; i < versionSubs.length; i++) mark(versionSubs[i], 'aym-has-version-chip', !!versionSubs[i].querySelector('.aym-ver-chip'));
    var autoRows = document.querySelectorAll('#settingsModal .cloud-config .field-row');
    for (var j = 0; j < autoRows.length; j++) mark(autoRows[j], 'aym-has-auto-sync-toggle', !!autoRows[j].querySelector('.auto-sync-toggle'));
    var nav = document.getElementById('settingsNav');
    var sidebar = document.querySelector('.settings-sidebar');
    mark(sidebar, 'aym-menu-open', !!(nav && nav.classList.contains('ws-menu-open')));
    var partyView = document.getElementById('viewPartyDashboard');
    mark(body, 'aym-party-dashboard-active', !!(partyView && partyView.classList.contains('active')));
    var messagesView = document.getElementById('viewMessages');
    mark(body, 'aym-messages-active', !!(messagesView && messagesView.classList.contains('active')));
    var fsLock = body.classList.contains('aym-fs-scroll-lock');
    markAncestors('loanFormEditorView', 'aym-has-loan-form-editor', fsLock);
    markAncestors('gcEditorView', 'aym-has-gc-editor', fsLock);
    syncChecked();
  }
  sync();
  document.addEventListener('change', syncChecked, true);
  if (typeof MutationObserver === 'function') {
    var observer = new MutationObserver(sync);
    var targets = [body, document.getElementById('settingsNav'), document.getElementById('viewPartyDashboard'), document.getElementById('viewMessages')];
    for (var k = 0; k < targets.length; k++) if (targets[k]) observer.observe(targets[k], {attributes: true, attributeFilter: ['class']});
    var dynamicRoots = [document.getElementById('entryPenaltyPicker'), document.getElementById('settingsAccounts'), document.querySelector('.aympo-picks'), document.querySelector('#settingsModal .cloud-config')];
    for (var r = 0; r < dynamicRoots.length; r++) if (dynamicRoots[r]) observer.observe(dynamicRoots[r], {childList: true, subtree: true});
  }
})();
