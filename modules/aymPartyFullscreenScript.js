
(function () {
  'use strict';

  function isVisible(el) {
    return !!(el && !el.classList.contains('is-hidden') && getComputedStyle(el).display !== 'none');
  }

  function isVisibleEditor(id) {
    return isVisible(document.getElementById(id));
  }

  function anyHigherModalOpen() {
    var ids = ['qrScannerModal', 'entryPenaltyPicker', 'loanAcceptModal', 'quickPartyModal', 'quickCategoryModal', 'profileModal', 'entryFormModal', 'moduleFormModal', 'modulePayModal'];
    for (var i = 0; i < ids.length; i++) {
      if (isVisibleEditor(ids[i])) return true;
    }
    var aympo = document.getElementById('aympoOverlay');
    if (aympo && aympo.classList.contains('on')) return true;
    return false;
  }

  function syncFullScreenState() {
    if (!document.body) return;
    document.body.classList.add('aym-party-fs');
    var editorOpen = isVisibleEditor('loanFormEditorView') || isVisibleEditor('gcEditorView');
    document.body.classList.toggle('aym-fs-scroll-lock', editorOpen);
  }

  function scrollEditorTop(edId) {
    try {
      var wrap = document.querySelector('#' + edId + ' > .card > .loan-form-wrap');
      if (wrap) wrap.scrollTop = 0;
    } catch (e) {}
  }

  function hookFn(name, afterFn) {
    try {
      var orig = window[name];
      if (typeof orig !== 'function' || orig.__aymPfsHooked) return;
      var wrapped = function () {
        var res = orig.apply(this, arguments);
        try { afterFn(); } catch (e) {}
        return res;
      };
      wrapped.__aymPfsHooked = true;
      window[name] = wrapped;
    } catch (e) {}
  }

  function installHooks() {
    ['startNewLoanForm', 'openLoanForm'].forEach(function (fn) {
      hookFn(fn, function () {
        syncFullScreenState();
        scrollEditorTop('loanFormEditorView');
      });
    });
    ['startNewGuarantorChangeForm', 'openGuarantorChangeForm'].forEach(function (fn) {
      hookFn(fn, function () {
        syncFullScreenState();
        scrollEditorTop('gcEditorView');
      });
    });
    ['backToLoanFormList', 'backToGcList', 'openProfile', 'closeProfile', 'doLogin', 'doLogout', 'updateUserBadge', 'sidebarAction'].forEach(function (fn) {
      hookFn(fn, syncFullScreenState);
    });

    var mo = new MutationObserver(function () {
      syncFullScreenState();
    });
    ['loanFormEditorView', 'gcEditorView', 'profileModal', 'entryFormModal', 'moduleFormModal'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) mo.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
    });

    window.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (anyHigherModalOpen()) return;

      if (isVisibleEditor('loanFormEditorView')) {
        var ae = document.activeElement;
        if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) {
          ae.blur();
          e.stopImmediatePropagation();
          e.preventDefault();
          return;
        }
        if (typeof backToLoanFormList === 'function') {
          backToLoanFormList();
          syncFullScreenState();
          e.stopImmediatePropagation();
          e.preventDefault();
        }
      } else if (isVisibleEditor('gcEditorView')) {
        var ae2 = document.activeElement;
        if (ae2 && (ae2.tagName === 'INPUT' || ae2.tagName === 'TEXTAREA' || ae2.tagName === 'SELECT')) {
          ae2.blur();
          e.stopImmediatePropagation();
          e.preventDefault();
          return;
        }
        if (typeof backToGcList === 'function') {
          backToGcList();
          syncFullScreenState();
          e.stopImmediatePropagation();
          e.preventDefault();
        }
      }
    }, true);

    syncFullScreenState();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installHooks);
  } else {
    installHooks();
  }
  window.addEventListener('load', syncFullScreenState);
  window.aymSyncPartyFullScreen = syncFullScreenState;
})();
