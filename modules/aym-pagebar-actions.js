
(function(){
  'use strict';
  var moved = [];
  var activeKey = '';
  var routes = {
    viewEntries: ['#evmViewToggleWrap', '#viewEntries .header-actions-right'],
    viewReports: ['#reportInlineActions'],
    viewCustomModule: ['#viewCustomModule .header-actions-right'],
    viewLoanForm: ['#viewLoanForm .header-actions-right'],
    viewGuarantorChange: ['#viewGuarantorChange .header-actions-right'],
    viewMessages: ['#viewMessages #unreadMsgBadge', '#viewMessages #msgPartySelectorWrap']
  };
  function isVisible(el){ return !!(el && getComputedStyle(el).display !== 'none' && el.getClientRects().length); }
  function restore(){
    for (var i = moved.length - 1; i >= 0; i--) {
      var rec = moved[i];
      if (rec.marker && rec.marker.parentNode) rec.marker.parentNode.insertBefore(rec.node, rec.marker);
      if (rec.marker && rec.marker.parentNode) rec.marker.parentNode.removeChild(rec.marker);
      if (rec.header) rec.header.classList.remove('ns-actions-relocated');
    }
    moved = [];
  }
  function sync(){
    var view = document.querySelector('.view-section.active');
    var id = view && view.id || '';
    var editor = false;
    if (id === 'viewLoanForm') editor = isVisible(document.getElementById('loanFormEditorView'));
    if (id === 'viewGuarantorChange') editor = isVisible(document.getElementById('gcEditorView'));
    var key = id + (editor ? ':editor' : ':page');
    if (key === activeKey) return;
    restore();
    if (!view || !routes[id]) { activeKey = key; return; }
    var bar = view.querySelector('.ns-pagebar');
    var target = bar && bar.querySelector('.ns-pagebar-actions');
    if (!target) { activeKey = ''; return; }
    activeKey = key;
    var selectors = routes[id];
    for (var s = 0; s < selectors.length; s++) {
      var nodes = view.querySelectorAll(selectors[s]);
      for (var n = 0; n < nodes.length; n++) {
        var node = nodes[n];
        if (!node || node.closest('.ns-pagebar')) continue;
        var owner = node.closest('#loanFormListView, #loanFormEditorView, #gcListView, #gcEditorView');
        if (owner) {
          var ownerIsEditor = owner.id === 'loanFormEditorView' || owner.id === 'gcEditorView';
          if (ownerIsEditor !== editor || !isVisible(owner)) continue;
          /* Keep editor actions inside the full-screen editor. Moving them to
             the underlying page bar makes Back/Print unreachable beneath the
             editor's fixed overlay. */
          if (editor && ownerIsEditor) continue;
        }
        if (node.classList.contains('header-actions-right') && !node.children.length) continue;
        var parent = node.parentNode;
        if (!parent) continue;
        var marker = document.createComment('pagebar-action-origin');
        parent.insertBefore(marker, node);
        var header = node.closest('.card-header');
        if (header) header.classList.add('ns-actions-relocated');
        moved.push({node: node, marker: marker, header: header});
        target.appendChild(node);
      }
    }
  }
  var rafId = 0;
  function scheduleSync(){
    if (rafId) return;
    rafId = (window.requestAnimationFrame || function(fn){ return setTimeout(fn, 16); })(function(){
      rafId = 0;
      sync();
    });
  }
  function init(){
    sync();
    document.querySelectorAll('.view-section').forEach(function(view){
      try { new MutationObserver(scheduleSync).observe(view, {attributes:true, childList:true, subtree:true, attributeFilter:['class','style','hidden']}); } catch(e) {}
    });
    window.addEventListener('resize', scheduleSync, {passive:true});
    setInterval(function(){ if (!document.hidden) sync(); }, 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();
