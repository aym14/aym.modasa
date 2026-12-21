
/* AYM Smart Ledger v1.2.17 — responsive viewport and keyboard controller */
(function (window, document) {
  'use strict';
  if (window.__AYM_RESPONSIVE_1217__) return;
  window.__AYM_RESPONSIVE_1217__ = true;

  var root = document.documentElement;
  var body = document.body;
  var frame = 0;
  var lastBreakpoint = '';
  var lastSize = '';

  function breakpoint() {
    var width = Math.max(0, window.innerWidth || root.clientWidth || 0);
    return width < 768 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop';
  }

  function isTextEditor(node) {
    if (!node || node.disabled || node.readOnly) return false;
    if (node.isContentEditable) return true;
    if (node.tagName === 'TEXTAREA') return true;
    if (node.tagName !== 'INPUT') return false;
    var type = String(node.type || 'text').toLowerCase();
    return ['text', 'search', 'tel', 'url', 'email', 'password', 'number'].indexOf(type) >= 0;
  }

  function syncViewport() {
    frame = 0;
    var size = breakpoint();
    var vv = window.visualViewport;
    var height = vv && vv.height > 0 ? vv.height : window.innerHeight;
    var width = vv && vv.width > 0 ? vv.width : window.innerWidth;
    if (Number.isFinite(height) && height > 0) root.style.setProperty('--aym-visible-height', Math.round(height) + 'px');
    if (Number.isFinite(width) && width > 0) root.style.setProperty('--aym-visible-width', Math.round(width) + 'px');
    try {
      var topBar = document.querySelector('#app > .header.ns-topbar');
      if (topBar && topBar.offsetHeight > 0) {
        root.style.setProperty('--header-height', Math.round(topBar.offsetHeight) + 'px');
      }
      var topNav = document.getElementById('nsTopNav');
      if (topNav && topNav.offsetHeight > 0) {
        root.style.setProperty('--topnav-height', Math.round(topNav.offsetHeight) + 'px');
      }
    } catch (e) {}

    root.dataset.aymViewport = size;
    if (body) {
      body.classList.remove('aym-layout-mobile', 'aym-layout-tablet', 'aym-layout-desktop');
      body.classList.add('aym-layout-' + size);
      var editorFocused = size !== 'desktop' && isTextEditor(document.activeElement);
      body.classList.toggle('aym-keyboard-open', editorFocused);
    }
    if (size !== lastBreakpoint || Math.round(width) + 'x' + Math.round(height) !== lastSize) {
      var previous = lastBreakpoint;
      lastBreakpoint = size;
      lastSize = Math.round(width) + 'x' + Math.round(height);
      try {
        window.dispatchEvent(new CustomEvent('aym:viewportchange', {
          detail: { breakpoint: size, previousBreakpoint: previous, width: Math.round(width), height: Math.round(height) }
        }));
      } catch (e) {}
    }
  }

  function schedule() {
    if (frame) return;
    frame = window.requestAnimationFrame(syncViewport);
  }

  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('orientationchange', schedule, { passive: true });
  window.addEventListener('pageshow', schedule, { passive: true });
  document.addEventListener('focusin', schedule, true);
  document.addEventListener('focusout', function () { window.setTimeout(schedule, 60); }, true);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', schedule, { passive: true });
    window.visualViewport.addEventListener('scroll', schedule, { passive: true });
  }

  window.aymResponsiveViewport = Object.freeze({
    breakpoint: breakpoint,
    refresh: syncViewport,
    isMobile: function () { return breakpoint() === 'mobile'; },
    isTouchLayout: function () { return breakpoint() !== 'desktop'; }
  });
  document.addEventListener('keydown', function (ev) {
    if (!ev || ev.key !== 'Enter' || !(ev.ctrlKey || ev.metaKey)) return;
    var el = ev.target;
    if (el && el.id === 'msgInput' && window.LedgerFeatures && window.LedgerFeatures.messages && typeof window.LedgerFeatures.messages.sendMessage === 'function') {
      ev.preventDefault();
      window.LedgerFeatures.messages.sendMessage();
    }
  });
  syncViewport();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule, { once: true });
  else window.setTimeout(schedule, 120);
})(window, document);
