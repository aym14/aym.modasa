
/* Block other copies of this app from modifying the shared ledger while a
   restore journal exists. A tab that observes it must reload after recovery. */
(function () {
  var key = 'fm_restore_rollback_v1', proto = window.Storage && window.Storage.prototype;
  if (!proto) return;
  ['setItem', 'removeItem', 'clear'].forEach(function (name) {
    var original = proto[name];
    proto[name] = function () {
      if (this === window.localStorage && !window.__aymRestoreOwnJournal && this.getItem(key) !== null) {
        throw new Error('Restore in progress or recovery pending');
      }
      return original.apply(this, arguments);
    };
  });
})();
