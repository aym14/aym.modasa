/* AYM Smart Ledger v1.2.120 — phone notifications, for Admin and Party from one small module.
 *
 * Two halves, and they are deliberately separate:
 *   A) in-app: a short chime, a phone vibration and the icon badge, driven by the Realtime beat
 *      channel that already exists. Works in every browser that has audio, needs no permission
 *      beyond a page that is open, and is the half that keeps working if push is turned off.
 *   B) Web Push: a real notification while the app is CLOSED. That needs a service worker, a
 *      browser permission and a sender, so every step here is optional and every failure is
 *      quiet — a device that refuses the permission simply never leaves the A half.
 *
 * What this file never does: read, write or imply a ledger figure. The push body is decided by
 * the database (aym_push_recipients), and tapping a notice only asks the app to pull through the
 * same read-only path the user would have used. The endpoint and its keys are sent to
 * aym_push_register and nowhere else; the VAPID public key below is public by design (the
 * matching private half lives only in the project's edge-function secrets).
 *
 * Loaded by index.html, so one copy serves both roles; the session it uses is whichever one the
 * device actually has (Admin cloud session first, then the Party portal session).
 */
(function (global) {
  'use strict';

  var VAPID_PUBLIC_KEY = 'BF7yoChP94-Pp_hNeluWN6eUdOXMpAur8yXmd2AXadb-lCl5R7GTxXQz_tnaJRuI5VnsiMSsBpPhCQHzooso388';
  var SEND_PATH = '/functions/v1/push-send';
  var RPC_REGISTER = '/rest/v1/rpc/aym_push_register';
  var RPC_UNREGISTER = '/rest/v1/rpc/aym_push_unregister';
  var RPC_PREFS = '/rest/v1/rpc/aym_push_prefs';
  var PREF_KEY = 'aym_push_prefs_v1';
  var SW_PATH = './sw.js';
  /* One event, one notice: an Admin who saves three rows in a row gets one knock, not three. */
  var COOLDOWN_MS = 45000;

  var lastSentAt = {};
  var busy = false;

  function now() { return Date.now(); }

  /* the Admin settings row (તરત સિંક) is the one switch that decides whether this device takes part
     in any push traffic at all; the Party beat client already obeys the same key, so push must not
     smuggle the channel back in on a device whose owner turned it off. It gates *this device's*
     subscription, never a send: muting yourself must not mute whom you notify. */
  function realtimeOff() {
    try {
      var cfg = JSON.parse(global.localStorage.getItem('fm_cloud_config_v1') || 'null');
      return !!(cfg && cfg.provider === 'supabase' && cfg.realtime === false);
    } catch (e) { return false; }
  }

  function readPrefs() {
    try {
      var raw = JSON.parse(global.localStorage.getItem(PREF_KEY) || '{}') || {};
      return {
        on: raw.on === true,
        reply: raw.reply !== false,
        request: raw.request !== false,
        /* v1.2.211: ledger-change notices follow their siblings and default ON (opt-out).
           A device whose owner explicitly turned this switch off keeps raw.ledger === false
           and stays off; a device that never touched it gets the notice, because "the ledger
           changed on another device" is exactly what push is for in this app. */
        ledger: raw.ledger !== false,
        endpoint: String(raw.endpoint || ''),
        at: Number(raw.at) || 0
      };
    } catch (e) { return { on: false, reply: true, request: true, ledger: true, endpoint: '', at: 0 }; }
  }

  function writePrefs(patch) {
    try {
      var next = Object.assign(readPrefs(), patch || {}, { at: now() });
      global.localStorage.setItem(PREF_KEY, JSON.stringify(next));
      return next;
    } catch (e) { return readPrefs(); }
  }

  /* The device's own session, from whoever owns it. Both accessors are tiny and defined next to
     the config each role already keeps, so this file needs none of either role's internals. */
  function creds() {
    try { if (typeof global.aymPushAdminCreds === 'function') { var a = global.aymPushAdminCreds(); if (a && a.base && a.token) return a; } } catch (e) {}
    try { if (typeof global.aymPushPartyCreds === 'function') { var p = global.aymPushPartyCreds(); if (p && p.base && p.token) return p; } } catch (e2) {}
    return null;
  }

  function supportsPush() {
    return !!global.Notification && (typeof global.Notification === 'function' || typeof global.Notification === 'object') &&
      typeof global.PushManager === 'function' &&
      !!global.navigator && 'serviceWorker' in global.navigator &&
      !!(global.navigator.serviceWorker && global.navigator.serviceWorker.getRegistration) &&
      !!global.crypto && !!global.crypto.subtle;
  }

  function urlB64ToBytes(text) {
    var norm = String(text).replace(/-/g, '+').replace(/_/g, '/');
    var pad = norm + '==='.slice((norm.length + 3) % 4);
    var bin = atob(pad);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }


  function keyOf(sub, name) {
    try {
      var json = typeof sub.toJSON === 'function' ? sub.toJSON() : {};
      var raw = (json.keys && json.keys[name]) || '';
      return String(raw);
    } catch (e) { return ''; }
  }

  async function rpc(path, body) {
    var c = creds();
    if (!c) return { ok: false, error: 'no-session' };
    try {
      const response = await fetch(String(c.base).replace(/\/+$/, '') + path, {
        method: 'POST', cache: 'no-store',
        headers: { apikey: c.key, Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {})
      });
      const result = await response.json().catch(function () { return null; });
      if (!response.ok) return { ok: false, status: response.status, error: (result && (result.message || result.error)) || ('http_' + response.status) };
      return { ok: true, result: result };
    } catch (e) { return { ok: false, error: 'offline' }; }
  }

  async function registration() {
    try {
      var reg = await global.navigator.serviceWorker.getRegistration();
      if (reg) return reg;
      if (global.__AYM_SINGLE_FILE_NO_SW) return null;
      return await global.navigator.serviceWorker.register(SW_PATH, { updateViaCache: 'none' });
    } catch (e) { return null; }
  }

  /* ------------------------------------------------------------- the switch itself */

  async function status() {
    var out = { supported: supportsPush(), permission: (global.Notification && global.Notification.permission) || 'unsupported', on: readPrefs().on, subscribed: false, role: '', devices: 0, reply: readPrefs().reply, request: readPrefs().request, ledger: readPrefs().ledger, flagsFromServer: false, endpoint: readPrefs().endpoint };
    if (!out.supported) return out;
    try {
      var reg = await global.navigator.serviceWorker.getRegistration();
      var sub = reg ? await reg.pushManager.getSubscription() : null;
      out.subscribed = !!sub;
      out.endpoint = (sub && sub.endpoint) || out.endpoint;
      if (sub) {
        var got = await rpc(RPC_PREFS, { p_endpoint: sub.endpoint });
        if (got.ok && got.result && typeof got.result === 'object') {
          out.devices = Number(got.result.devices) || 0;
          out.role = String(got.result.role || '');
          out.flagsFromServer = got.result.this_device === true;
          if (out.flagsFromServer) {
            out.reply = got.result.reply !== false;
            out.request = got.result.request !== false;
            out.ledger = got.result.ledger === true;
          }
        }
      }
    } catch (e) {}
    return out;
  }

  async function enable() {
    if (busy) return { error: 'busy' };
    busy = true;
    try {
      if (!supportsPush()) return { error: 'unsupported' };
      if (realtimeOff()) return { error: 'realtime-off' };
      if (!global.Notification) return { error: 'unsupported' };
      if (global.Notification.permission !== 'granted') {
        var asked = await global.Notification.requestPermission();
        if (asked !== 'granted') { writePrefs({ on: false }); return { error: 'denied', permission: asked }; }
      }
      var reg = await registration();
      if (!reg) return { error: 'no-service-worker' };
      var sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToBytes(VAPID_PUBLIC_KEY) });
      }
      var p256dh = keyOf(sub, 'p256dh'), auth = keyOf(sub, 'auth');
      if (!sub.endpoint || !p256dh || !auth) return { error: 'no-keys' };
      var prefs = readPrefs();
      var sent = await rpc(RPC_REGISTER, {
        p_endpoint: sub.endpoint, p_p256dh: p256dh, p_auth: auth,
        p_reply: prefs.reply !== false, p_request: prefs.request !== false, p_ledger: prefs.ledger === true,
        p_ua: String(global.navigator.userAgent || '').slice(0, 200)
      });
      if (!sent.ok) return { error: sent.error || 'register_failed', status: sent.status };
      writePrefs({ on: true, endpoint: sub.endpoint });
      return { ok: true, endpoint: sub.endpoint, prefs: readPrefs() };
    } finally { busy = false; }
  }

  /* Re-sends the SAME endpoint with new flags: the row is keyed by endpoint, so this updates the
     device's choices instead of adding a second subscription. */
  async function setFlags(patch) {
    var prefs = writePrefs(patch || {});
    if (!prefs.on || !supportsPush()) return { ok: true, prefs: prefs, deferred: true };
    try {
      var reg = await global.navigator.serviceWorker.getRegistration();
      var sub = reg ? await reg.pushManager.getSubscription() : null;
      if (!sub) return { ok: true, prefs: prefs, deferred: true };
      var sent = await rpc(RPC_REGISTER, {
        p_endpoint: sub.endpoint, p_p256dh: keyOf(sub, 'p256dh'), p_auth: keyOf(sub, 'auth'),
        p_reply: prefs.reply, p_request: prefs.request, p_ledger: prefs.ledger,
        p_ua: String(global.navigator.userAgent || '').slice(0, 200)
      });
      return { ok: !!sent.ok, prefs: prefs, error: sent.error || '' };
    } catch (e) { return { ok: false, prefs: prefs, error: 'offline' }; }
  }

  async function disable() {
    writePrefs({ on: false });
    try {
      var reg = await global.navigator.serviceWorker.getRegistration();
      var sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        var endpoint = sub.endpoint;
        try { await sub.unsubscribe(); } catch (e) {}
        await rpc(RPC_UNREGISTER, { p_endpoint: endpoint });
      }
    } catch (e2) {}
    return { ok: true };
  }

  /* A device that was granted the permission but lost its row (rotated VAPID key, cleared
     database, new device) re-registers on the next load, so the switch does not go stale. */
  async function repair() {
    var prefs = readPrefs();
    if (!prefs.on || !supportsPush()) return { skipped: true };
    if (realtimeOff()) return { skipped: 'realtime-off' };
    try {
      var reg = await global.navigator.serviceWorker.getRegistration();
      if (!reg) return { skipped: true };
      var sub = await reg.pushManager.getSubscription();
      if (!sub) return enable();
      var got = await rpc(RPC_PREFS, { p_endpoint: sub.endpoint });
      if (!got.ok || !got.result || got.result.this_device === false) return enable();
      /* v1.2.211: ledger notices are now on by default. A subscription created before this
         change and never touched (no stored local choice, raw.ledger undefined) picks the new
         default up right here; a device whose owner chose OFF (raw.ledger === false) keeps it.
         Deliberate choices are never overridden, and the write is the same setFlags path the
         switch itself uses, so the server row and the screen stay in agreement. */
      try {
        var rawLedger;
        try { rawLedger = JSON.parse(global.localStorage.getItem(PREF_KEY) || '{}').ledger; } catch (eRl) { rawLedger = undefined; }
        if (rawLedger === undefined && got.result.ledger === false) await setFlags({ ledger: true });
      } catch (eLh) {}
      return { ok: true, thisDevice: true };
    } catch (e) { return { skipped: true }; }
  }

  /* ------------------------------------------------------------- the sender (fire and forget) */


  /* Note what is NOT a condition here: this device's own switches. Whether *I* want notices is
     stored with *my* subscription and decided by the database for *me*. If the same switch also
     muted my sends, an Admin who turned their own notifications off would silently stop their
     Party being answered, and a Party device that never enabled push (the common case) could not
     report a submission at all. So only the rate limit is local; the recipients are not. */
  async function send(kind, id) {
    try {
      var c = creds();
      if (!c) return { skipped: 'no-session' };
      var stamp = lastSentAt[kind] || 0;
      if (now() - stamp < COOLDOWN_MS) return { skipped: 'cooldown' };
      lastSentAt[kind] = now();
      const response = await fetch(String(c.base).replace(/\/+$/, '') + SEND_PATH, {
        method: 'POST', cache: 'no-store',
        headers: { apikey: c.key, Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' },
        /* v1.2.211: name our own endpoint so the database can leave exactly the saving device
           quiet while the same account's other devices still hear. The edge only ever uses it
           as an exclusion against the caller's own rows, so nobody else can be muted. */
        body: JSON.stringify({ kind: kind, id: id || null, endpoint: String(readPrefs().endpoint || '') })
      });
      const result = await response.json().catch(function () { return null; });
      if (!response.ok) lastSentAt[kind] = stamp;
      return { ok: response.ok, result: result };
    } catch (e) { lastSentAt[kind] = stamp; return { error: 'unreachable' }; }
  }

  /* ------------------------------------------------------------- A: sound, buzz, badge
     No audio file, so nothing to download or cache: two short sines, quietly. A browser that has
     not seen a gesture yet keeps the AudioContext suspended, and the promise then just does not
     make a sound - which is the intended behaviour, not an error to report. */
  var audio = null;

  function chime(kind) {
    try {
      var Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return false;
      if (!audio) audio = new Ctx();
      if (audio.state === 'suspended' && typeof audio.resume === 'function') audio.resume().catch(function () {});
      var base = kind === 'reply' ? 659.25 : 523.25;
      var pairs = kind === 'reply' ? [1, 1.5] : [1, 0.75];
      var t0 = audio.currentTime + 0.02;
      for (var i = 0; i < pairs.length; i++) {
        var osc = audio.createOscillator(), gain = audio.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base * pairs[i], t0 + i * 0.16);
        gain.gain.setValueAtTime(0.0001, t0 + i * 0.16);
        gain.gain.exponentialRampToValueAtTime(0.05, t0 + i * 0.16 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.16 + 0.15);
        osc.connect(gain); gain.connect(audio.destination);
        osc.start(t0 + i * 0.16); osc.stop(t0 + i * 0.16 + 0.17);
      }
      return true;
    } catch (e) { return false; }
  }

  function vibrate() {
    try { if (navigator.vibrate) navigator.vibrate([14, 45, 14]); return true; } catch (e) { return false; }
  }

  function badge(count) {
    try {
      var n = Math.max(0, Number(count) || 0);
      if (navigator.setAppBadge) {
        if (n > 0) Promise.resolve(navigator.setAppBadge(n)).catch(function () {});
        else if (navigator.clearAppBadge) Promise.resolve(navigator.clearAppBadge()).catch(function () {});
        return true;
      }
    } catch (e) {}
    return false;
  }

  /* One call for "something happened for you while this tab was open". */
  function alert(kind, count) {
    chime(kind);
    vibrate();
    badge(count);
    return true;
  }

  /* ------------------------------------------------------------- tap-to-open
     sw.js posts the kind here so the app refreshes the very thing the notice was about, instead of
     waiting for the next 3.5s peek. Every hook is optional; a cold start needs none of them. */
  function pullAfterTap(kind) {
    try {
      if (kind === 'reply' && global.AYMPartyCloud && typeof global.AYMPartyCloud.syncLive === 'function') global.AYMPartyCloud.syncLive(true, false);
      if (typeof global.aymPullNow === 'function') global.aymPullNow();
      if (typeof global.aymCloudPullNow === 'function') global.aymCloudPullNow();
      if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
        global.dispatchEvent(new global.CustomEvent('aym-push-tap', { detail: { kind: kind } }));
      }
    } catch (e) {}
  }

  var wired = false;
  function wireMessages() {
    if (wired) return;
    try {
      if (!global.navigator || !('serviceWorker' in global.navigator)) return;
      wired = true;
      global.navigator.serviceWorker.addEventListener('message', function (ev) {
        var d = ev && ev.data;
        if (!d || typeof d !== 'object') return;
        if (d.type === 'aym-notify-tap') { pullAfterTap(String(d.kind || '')); return; }
        /* sw.js posts this when the platform rotated or dropped the subscription: the page is the
           only place that still has a session to register with, so the renewal has to start here */
        if (d.type === 'aym-notify-renew') { repair().catch(function () {}); }
      });
    } catch (e) {}
  }

  var api = {
    VAPID_PUBLIC_KEY: VAPID_PUBLIC_KEY,
    supports: supportsPush,
    status: status,
    enable: enable,
    disable: disable,
    setFlags: setFlags,
    repair: repair,
    send: send,
    alert: alert,
    chime: chime,
    vibrate: vibrate,
    badge: badge,
    prefs: readPrefs,
    creds: creds,
    wireMessages: wireMessages,
    /* exported for the test suite and the Console, not for the UI */
    _internal: { readPrefs: readPrefs, writePrefs: writePrefs, urlB64ToBytes: urlB64ToBytes, keyOf: keyOf, pullAfterTap: pullAfterTap, supportsPush: supportsPush, realtimeOff: realtimeOff, COOLDOWN_MS: COOLDOWN_MS }
  };
  global.aymPushNotify = api;

  /* Self-boot, because this file is loaded after the page's own script: waiting for the page to
     wire the tap-to-pull listener would mean waiting for something that already ran. The repair
     pass is delayed a beat so a session that is still being restored from localStorage is there
     when the device list is read; a page with no session at all just paints "બંધ". */
  try {
    api.wireMessages();
    setTimeout(function () {
      try { api.repair(); } catch (e) {}
      try { if (typeof global.aymPushPaint === 'function') global.aymPushPaint(); } catch (e2) {}
    }, 1200);
  } catch (e3) {}
})(typeof window !== 'undefined' ? window : globalThis);
