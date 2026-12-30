/* AYM Loan Store — pure merge/persistence helpers (Structure v2 Phase B).
   Extracted from registry.js Step-6 code so sync merges are testable in
   node without the whole ledger UI. This module reads no globals and
   writes nothing: same inputs -> same outputs on every device.

   - pruneTombstones: permanent minimal loan deletion IDs (never expire).
   - sanitizeLoanData: purge linked data, preserving distinct active duplicates.
   - tombstoneIds: {id: tombstone} map for one kind (form/record/entry/gc/application).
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

  function idOf(x) { return x == null ? '' : String(x).trim(); }
  function cloudId(x) { var id = idOf(x).toLowerCase(); return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : ''; }
  function deletionFlag(x) {
    if (!x || typeof x !== 'object') return false;
    var status = String(x.status || '').trim().toLowerCase();
    return x.voided === true || x.voided === 'true' || x.deleted === true || x.deleted === 'true' || x.isDeleted === true || x.isDeleted === 'true' || !!x.deletedAt || ['void', 'voided', 'cancelled', 'canceled', 'withdrawn', 'deleted'].indexOf(status) >= 0;
  }
  function gcDeletionFlag(g) { if (!g || typeof g !== 'object') return false; var status = String(g.status || '').trim().toLowerCase(); return g.voided === true || g.voided === 'true' || g.deleted === true || g.deleted === 'true' || g.isDeleted === true || g.isDeleted === 'true' || !!g.deletedAt || ['void','voided','deleted'].indexOf(status) >= 0; }
  function markerKind(k) { return ['form', 'record', 'entry', 'gc', 'application'].indexOf(k) >= 0 ? k : ''; }
  function markerMap(arr) {
    var map = Object.create(null);
    (Array.isArray(arr) ? arr : []).forEach(function (t) {
      if (!t || !markerKind(t.kind) || !idOf(t.id)) return;
      var kind = t.kind, id = kind === 'application' ? cloudId(t.id) : idOf(t.id);
      if (!id) return;
      var key = kind + ':' + id, at = String(t.deletedAt || ''), entry = kind === 'application' ? idOf(t.entryId) : '';
      var previous = map[key] && map[key].entryId;
      if (!map[key] || at > String(map[key].deletedAt || '')) map[key] = { kind: kind, id: id, deletedAt: at };
      if ((entry || previous) && !map[key].entryId) map[key].entryId = entry || previous;
    });
    return map;
  }
  function pruneTombstones(arr) { var map = markerMap(arr); return Object.keys(map).map(function (k) { return map[k]; }); }
  function tombstoneIds(arr, kind) {
    var out = Object.create(null), map = markerMap(arr);
    Object.keys(map).forEach(function (k) { if (map[k].kind === kind) out[map[k].id] = map[k]; });
    return out;
  }
  function loanEntryExpense(e) { return !!(e && (String(e.type || '').toLowerCase() === 'expense' || e.linkedType === 'module_given')); }
  function linkedLoanEntry(e) { return !!(e && (e.loanFormId || e.linkedRecordId || e.cloudFormId || e.loanType || e.linkedType === 'module_given')); }
  function array(data, key) { return data && Array.isArray(data[key]) ? data[key] : []; }
  /* Link closure uses row IDs only. A shared voucher or cloud application is NOT
     a row link: legacy duplicate bookings can legitimately share both. */
  function sanitizeLoanData(data, oldMarkers, now) {
    var input = data || {}, forms = array(input, 'loanForms'), records = array(input, 'moduleRecords'), entries = array(input, 'entries'), gc = array(input, 'guarantorChangeForms');
    var marks = markerMap(pruneTombstones(oldMarkers).concat(pruneTombstones(input.loanTombstones)));
    var stamp = String(now || new Date().toISOString());
    var dead = { form: new Set(), record: new Set(), entry: new Set(), gc: new Set() };
    var entrySeeds = new Set(), candidates = new Set(), activeApps = new Set(), appEntries = Object.create(null);
    function add(kind, id, at) {
      id = idOf(id); if (!id || !dead[kind] || dead[kind].has(id)) return false;
      dead[kind].add(id);
      var key = kind + ':' + id;
      if (!marks[key]) marks[key] = { kind: kind, id: id, deletedAt: String(at || stamp) };
      return true;
    }
    Object.keys(marks).forEach(function (k) { var t = marks[k]; if (dead[t.kind]) dead[t.kind].add(t.id); if (t.kind === 'entry') entrySeeds.add(t.id); });
    forms.forEach(function (f) { if (f && deletionFlag(f)) add('form', f.id, f.deletedAt || f.voidedAt); });
    records.forEach(function (r) { if (r && deletionFlag(r)) add('record', r.id, r.deletedAt || r.voidedAt); });
    entries.forEach(function (e) { if (e && deletionFlag(e) && linkedLoanEntry(e)) { add('entry', e.id, e.deletedAt || e.voidedAt); if (loanEntryExpense(e)) entrySeeds.add(idOf(e.id)); } });
    gc.forEach(function (g) { if (g && gcDeletionFlag(g)) add('gc', g.id, g.deletedAt || g.voidedAt); });
    function linkedForm(f) { return !!(f && (deletionFlag(f) || dead.form.has(idOf(f.id)) || dead.record.has(idOf(f.moduleRecordId)) || (f.entryId && entrySeeds.has(idOf(f.entryId))))); }
    function linkedRecord(r) { return !!(r && (deletionFlag(r) || dead.record.has(idOf(r.id)) || dead.form.has(idOf(r.loanFormId)) || (r.expenseEntryId && entrySeeds.has(idOf(r.expenseEntryId))) || (r.fileChargeEntryId && entrySeeds.has(idOf(r.fileChargeEntryId))))); }
    function linkedEntry(e) {
      if (!e) return false;
      if ((deletionFlag(e) && linkedLoanEntry(e)) || dead.entry.has(idOf(e.id)) || dead.form.has(idOf(e.loanFormId)) || dead.record.has(idOf(e.linkedRecordId))) return true;
      return forms.some(function (f) { return f && dead.form.has(idOf(f.id)) && idOf(f.entryId) === idOf(e.id) && !!e.id; }) || records.some(function (r) {
        return r && dead.record.has(idOf(r.id)) && ((r.expenseEntryId && idOf(r.expenseEntryId) === idOf(e.id)) || (r.fileChargeEntryId && idOf(r.fileChargeEntryId) === idOf(e.id)) || (Array.isArray(r.payments) && r.payments.some(function (p) { return p && p.incomeEntryId && idOf(p.incomeEntryId) === idOf(e.id); })));
      });
    }
    var changed = true;
    while (changed) {
      changed = false;
      forms.forEach(function (f) {
        if (!f || !linkedForm(f)) return;
        if (add('form', f.id)) changed = true;
        if (f.moduleRecordId && add('record', f.moduleRecordId)) changed = true;
        if (f.entryId && add('entry', f.entryId)) { entrySeeds.add(idOf(f.entryId)); changed = true; }
        var app = cloudId(f.cloudFormId); if (app) { candidates.add(app); if (f.entryId && !appEntries[app]) appEntries[app] = idOf(f.entryId); }
      });
      records.forEach(function (r) {
        if (!r) return;
        if (!linkedRecord(r) && Array.isArray(entries)) {
          var own = entries.some(function (e) { return e && (entrySeeds.has(idOf(e.id)) || (loanEntryExpense(e) && deletionFlag(e) && linkedLoanEntry(e))) && ((e.linkedRecordId && idOf(e.linkedRecordId) === idOf(r.id)) || (e.loanFormId && idOf(e.loanFormId) === idOf(r.loanFormId) && !!r.loanFormId)); });
          if (!own) return;
        }
        if (add('record', r.id)) changed = true;
        if (r.loanFormId && add('form', r.loanFormId)) changed = true;
        if (r.expenseEntryId && add('entry', r.expenseEntryId)) { entrySeeds.add(idOf(r.expenseEntryId)); changed = true; }
        if (r.fileChargeEntryId && add('entry', r.fileChargeEntryId)) changed = true;
        (Array.isArray(r.payments) ? r.payments : []).forEach(function (p) { if (p && p.incomeEntryId && add('entry', p.incomeEntryId)) changed = true; });
        var app = cloudId(r.cloudFormId); if (app) { candidates.add(app); if (r.expenseEntryId && !appEntries[app]) appEntries[app] = idOf(r.expenseEntryId); }
      });
      entries.forEach(function (e) {
        if (!e || !linkedEntry(e)) return;
        if (add('entry', e.id)) changed = true;
        if (e.loanFormId && (entrySeeds.has(idOf(e.id)) || (loanEntryExpense(e) && deletionFlag(e)) || dead.record.has(idOf(e.linkedRecordId))) && add('form', e.loanFormId)) changed = true;
        if (e.linkedRecordId && (entrySeeds.has(idOf(e.id)) || (loanEntryExpense(e) && deletionFlag(e))) && add('record', e.linkedRecordId)) changed = true;
        var app = cloudId(e.cloudFormId); if (app && loanEntryExpense(e)) { candidates.add(app); if (e.id && !appEntries[app]) appEntries[app] = idOf(e.id); }
      });
      gc.forEach(function (g) { if (g && (dead.gc.has(idOf(g.id)) || dead.record.has(idOf(g.loanRecordId)) || dead.form.has(idOf(g.loanFormId)))) { if (add('gc', g.id)) changed = true; } });
    }
    /* An application marker is only a retry guard. It never deletes another
       distinct, unmarked legacy loan that happens to share the application ID. */
    forms.forEach(function (f) { if (f && !linkedForm(f) && !deletionFlag(f) && (String(f.status || '').trim().toLowerCase() === 'accepted' || f.moduleRecordId || f.entryId)) { var app = cloudId(f.cloudFormId); if (app) activeApps.add(app); } });
    records.forEach(function (r) { if (r && !linkedRecord(r) && !deletionFlag(r)) { var app = cloudId(r.cloudFormId); if (app) activeApps.add(app); } });
    entries.forEach(function (e) { if (e && loanEntryExpense(e) && !linkedEntry(e) && !deletionFlag(e)) { var app = cloudId(e.cloudFormId); if (app) activeApps.add(app); } });
    candidates.forEach(function (app) { if (!activeApps.has(app)) { marks['application:' + app] = marks['application:' + app] || { kind: 'application', id: app, deletedAt: stamp }; if (appEntries[app] && !marks['application:' + app].entryId) marks['application:' + app].entryId = appEntries[app]; } });
    activeApps.forEach(function (app) { if (marks['application:' + app]) delete marks['application:' + app]; });
    var out = {};
    if (Array.isArray(input.loanForms)) out.loanForms = forms.filter(function (f) { return f && !linkedForm(f); });
    if (Array.isArray(input.moduleRecords)) out.moduleRecords = records.filter(function (r) { return r && !linkedRecord(r); });
    if (Array.isArray(input.entries)) out.entries = entries.filter(function (e) { return e && !linkedEntry(e); });
    if (Array.isArray(input.guarantorChangeForms)) out.guarantorChangeForms = gc.filter(function (g) { return g && !gcDeletionFlag(g) && !dead.gc.has(idOf(g.id)) && !dead.record.has(idOf(g.loanRecordId)) && !dead.form.has(idOf(g.loanFormId)); });
    out.loanTombstones = Object.keys(marks).map(function (k) { return marks[k]; });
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
      else if (x && (x.voidedBy || deletionFlag(x)) && !(cur.voidedBy || deletionFlag(cur))) map[k] = x;
    });
    return order.map(function (k) { return map[k]; });
  }

  function isVoided(x) { return deletionFlag(x); }
  function timeMs(t) {
    if (!t) return NaN;
    var n = Date.parse(String(t));
    return Number.isFinite(n) ? n : NaN;
  }
  function prefer(a, b, aTime, bTime) {
    if (isVoided(a) !== isVoided(b)) return isVoided(a) ? a : b;
    var am = timeMs(aTime), bm = timeMs(bTime);
    if (Number.isFinite(am) && Number.isFinite(bm)) return am >= bm ? a : b;
    return String(aTime || '') >= String(bTime || '') ? a : b;
  }

  function mergeRecords(localArr, remoteArr) {
    var map = {}, order = [];
    (localArr || []).forEach(function (r) { if (r && r.id && !map[r.id]) { map[r.id] = r; order.push(r.id); } });
    (remoteArr || []).forEach(function (r) {
      if (!r || !r.id) return;
      var cur = map[r.id];
      if (!cur) { map[r.id] = r; order.push(r.id); return; }
      var merged = Object.assign({}, prefer(r, cur, r.updatedAt, cur.updatedAt));
      merged.payments = unionBy(cur.payments, r.payments, payKey);
      var waivers = unionBy(Array.isArray(cur.waivers) ? cur.waivers : [], Array.isArray(r.waivers) ? r.waivers : [], waiverKey);
      if (waivers.length) {
        merged.waivers = waivers;
        var waivedPaise = waivers.reduce(function (s2, w) {
          var p = w && w.amountPaise != null ? Math.round(Number(w.amountPaise) || 0) : Math.round(((Number(w && w.amount) || 0) + 1e-9) * 100);
          return s2 + (Number.isFinite(p) && p > 0 ? p : 0);
        }, 0);
        merged.penaltyWaived = waivedPaise / 100;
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
      else map[e.id] = prefer(e, cur, tsOf(e), tsOf(cur));
    });
    return order.map(function (id) { return map[id]; }).concat(noId);
  }

  function mergeById(localArr, remoteArr) {
    var map = {};
    (localArr || []).forEach(function (x) { if (x && x.id) map[x.id] = x; });
    (remoteArr || []).forEach(function (x) {
      if (!x || !x.id) return;
      var cur = map[x.id];
      if (!cur || prefer(x, cur, x.updatedAt || x.submittedAt || x.createdAt, cur.updatedAt || cur.submittedAt || cur.createdAt) === x) map[x.id] = x;
    });
    return Object.keys(map).map(function (k) { return map[k]; });
  }

  function cfgIsNewer(remoteCfg, localCfg) {
    if (!remoteCfg || typeof remoteCfg !== 'object') return false;
    if (!localCfg || typeof localCfg !== 'object') return true;
    var rv = Number(remoteCfg.cfgVersion) || 0, lv = Number(localCfg.cfgVersion) || 0;
    if (rv > lv) return true;
    if (rv === lv) {
      var rm = timeMs(remoteCfg.updatedAt), lm = timeMs(localCfg.updatedAt);
      if (Number.isFinite(rm) && Number.isFinite(lm)) return rm > lm;
      return String(remoteCfg.updatedAt || '') > String(localCfg.updatedAt || '');
    }
    return false;
  }

  return {
    pruneTombstones: pruneTombstones,
    tombstoneIds: tombstoneIds,
    deletionFlag: deletionFlag,
    sanitizeLoanData: sanitizeLoanData,
    mergeRecords: mergeRecords,
    mergeEntries: mergeEntries,
    mergeById: mergeById,
    cfgIsNewer: cfgIsNewer
  };
});
