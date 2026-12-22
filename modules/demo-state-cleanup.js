
/* Remove old isolated demo state and strip its URL flag, preserving real app data. */
(function () {
  try {
    var prefix = '__aym_demo_sandbox_v1__:';
    [localStorage, sessionStorage].forEach(function (storage) {
      for (var i = storage.length - 1; i >= 0; i--) {
        var key = storage.key(i);
        if (key && key.indexOf(prefix) === 0) storage.removeItem(key);
      }
    });
    var url = new URL(location.href);
    if (url.searchParams.has('demo')) {
      url.searchParams.delete('demo');
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    }
  } catch (_) {}
})();
