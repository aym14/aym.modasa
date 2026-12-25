/* AYM Loan Store — pure merge/persistence helpers (Structure v2 Phase B).
   Extracted from registry.js Step-6 code so sync merges are testable in
   node without the whole ledger UI. This module reads no globals and
   writes nothing: same inputs -> same outputs on every device.

   - pruneTombstones: drop delete-markers older than 90 days.
   - tombstoneIds: {id: tombstone} map for one kind (record/form/gc).
   - mergeRecords: union-merge loan records by id; payments/waivers union
     by id, a voided marker always wins, scalar penaltyWaived is rebuilt
     from the waivers list when one exists.
   - mergeEntries: union-merge ledger entries by id (Phase B). The old
     restore replaced the whole entries array with the cloud copy, so a
     second device's pull could silently drop entries created locally.
     Now local-only entries survive; per-entry the newer updatedAt wins.
   - mergeById: generic newer-wins union (forms, guarantor changes).
   - cfgIsNewer: loanCfg version decision (cfgVersion, then updatedAt). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AYMLoanStore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function pruneTombstones(arr, nowMs) {
    var now = (typeof nowMs === 'number' && isFinite(nowMs)) ? nowMs : Date.now();
    var cutoff = now - 90 * 24 * 60 * 60 * 1000;
    return (arr || []).filter(function (t) {
      var ts = t && t.deletedAt ? Date.parse(t.deletedAt) : NaN;
      return !t || !isFinite(ts) || ts >= cutoff;
    });
  }

  function tombstoneIds(arr, kind) {
    var out = {};
    (arr || []).forEach(function (t) {
      if (t && t.kind === kind) out[String(t.id)] = t;
    });
    return out;
  }

  function payKey(p) { return p && p.id ? 'id:' + p.id : p && p.incomeEntryId ? 'ie:' + p.incomeEntryId : 'k:' + ((p && p.date) || '') + '|' + (p && p.amount) + '|' + ((p && p.paymentType) || ''); }
  function waiverKey(w) { return w && w.waiverId ? 'id:' + w.waiverId : 'k:' + ((w && w.date) || '') + '|' + (w && w.amountPaise != null ? w.amountPaise : Math.round((Number(w && w.amount) || 0) * 100)) + '|' + ((w && w.reason) || ''); }
  function unionBy(listA, listB, keyFn) {
    var map = {}, order = [];
    (listA || []).forEach(function (x) { var k = keyFn(x); if (!map[k]) order.push(k); map[k] = x; });
    (listB || []).forEach(function (x) {
      var k = keyFn(x), cur = map[k];
      if (!cur) { order.push(k); map[k] = x; }
      else if (x && x.voidedBy && !cur.voidedBy) map[k] = x;
    });
    return order.map(function (k) { return map[k]; });
  }

  function mergeRecords(localArr, remoteArr) {
    var map = {}, order = [];
    (localArr || []).forEach(function (r) { if (r && r.id && !map[r.id]) { map[r.id] = r; order.push(r.id); } });
    (remoteArr || []).forEach(function (r) {
      if (!r || !r.id) return;
      var cur = map[r.id];
      if (!cur) { map[r.id] = r; order.push(r.id); return; }
      var remoteNewer = String(r.updatedAt || '') >= String(cur.updatedAt || '');
      var merged = Object.assign({}, remoteNewer ? r : cur);
      merged.payments = unionBy(cur.payments, r.payments, payKey);
      var waivers = unionBy(Array.isArray(cur.waivers) ? cur.waivers : [], Array.isArray(r.waivers) ? r.waivers : [], waiverKey);
      if (waivers.length) {
        merged.waivers = waivers;
        merged.penaltyWaived = waivers.reduce(function (s2, w) { return s2 + (w.amountPaise != null ? (Number(w.amountPaise) || 0) / 100 : (Number(w.amount) || 0)); }, 0);
      } else {
        merged.penaltyWaived = Math.max(Number(cur.penaltyWaived) || 0, Number(r.penaltyWaived) || 0);
      }
      map[r.id] = merged;
    });
    return order.map(function (id) { return map[id]; });
  }

  function tsOf(x) { return String((x && (x.updatedAt || x.createdAt)) || ''); }

  function mergeEntries(localArr, remoteArr) {
    var map = {}, order = [], noId = [];
    (localArr || []).forEach(function (e) {
      if (e && e.id) { if (!map[e.id]) order.push(e.id); map[e.id] = e; }
      else if (e) noId.push(e);
    });
    (remoteArr || []).forEach(function (e) {
      if (!e) return;
      if (!e.id) { noId.push(e); return; }
      var cur = map[e.id];
      if (!cur) { order.push(e.id); map[e.id] = e; }
      else if (tsOf(e) >= tsOf(cur)) map[e.id] = e;
    });
    return order.map(function (id) { return map[id]; }).concat(noId);
  }

  function mergeById(localArr, remoteArr) {
    var map = {};
    (localArr || []).forEach(function (x) { if (x && x.id) map[x.id] = x; });
    (remoteArr || []).forEach(function (x) {
      if (!x || !x.id) return;
      var cur = map[x.id];
      if (!cur || String(x.updatedAt || x.submittedAt || x.createdAt || '') >= String(cur.updatedAt || cur.submittedAt || cur.createdAt || '')) map[x.id] = x;
    });
    return Object.keys(map).map(function (k) { return map[k]; });
  }

  function cfgIsNewer(remoteCfg, localCfg) {
    if (!remoteCfg || typeof remoteCfg !== 'object') return false;
    if (!localCfg || typeof localCfg !== 'object') return true;
    var rv = Number(remoteCfg.cfgVersion) || 0, lv = Number(localCfg.cfgVersion) || 0;
    if (rv > lv) return true;
    if (rv === lv) return String(remoteCfg.updatedAt || '') > String(localCfg.updatedAt || '');
    return false;
  }

  return {
    pruneTombstones: pruneTombstones,
    tombstoneIds: tombstoneIds,
    mergeRecords: mergeRecords,
    mergeEntries: mergeEntries,
    mergeById: mergeById,
    cfgIsNewer: cfgIsNewer
  };
});
