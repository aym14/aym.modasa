'use strict';
/* Per-topic push switches: the database has always decided per-topic flags
   (aym_push_subscriptions.notify_request / notify_reply / notify_ledger) and the
   module's setFlags carries them, but the settings card only ever exposed the
   ledger switch — a user who did not want request pings had no way to say so.
   This locks in the two new switches (નવી વિનંતી કે અરજી / જવાબ અને નિર્ણય), the
   delegated wiring, the paint of all three topic boxes, and the shared toggle
   handler — driven as real sliced code, not a copy. */
const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const topnav = fs.readFileSync('modules/ns2026-topnav-js.js', 'utf8');

/* ---------- Part A: the shared toggle handler, driven as real code ---------- */
const startMark = 'window.toggleCloudPushFlag = async function (flag, el) {';
const endMark = '  /* a tap on a notice means';
const a = topnav.indexOf(startMark);
const b = topnav.indexOf(endMark, a);
assert.ok(a > 0 && b > a, 'toggleCloudPushFlag block not found in modules/ns2026-topnav-js.js');

async function runHandler(html, { kit, flag, toastLog, paintLog, windowlessPaint }) {
  const dom = new (require('jsdom').JSDOM)(`<!doctype html>${html}`, { url: 'https://aym.test/', runScripts: 'dangerously' });
  const win = dom.window;
  const sandbox = { window: win, showToast: m => toastLog.push(m), nsPushKit: () => kit, setTimeout };
  sandbox.window.aymPushPaint = async () => { paintLog.push(1); return true; };
  if (windowlessPaint) delete sandbox.window.aymPushPaint;
  vm.createContext(sandbox);
  vm.runInContext(topnav.slice(a, b), sandbox);
  const el = win.document.getElementById('t');
  await win.toggleCloudPushFlag(flag, el);
  return { checked: el.checked, disabled: el.disabled, toasts: toastLog, paints: paintLog.length, flags: kit.__flags };
}

function fakeKit() {
  return {
    __flags: [], __flag: '', __flagsFromServer: true,
    setFlags: async function (patch) { this.__flags.push(patch); return { ok: true }; },
    status: async function () { return { supported: true, on: true, subscribed: true, request: true, reply: false, ledger: false, flagsFromServer: this.__flagsFromServer }; }
  };
}

(async () => {
  /* request on → setFlags({request:true}), toast, repaint */
  let out = await runHandler('<input type="checkbox" id="t" checked>', { kit: fakeKit(), flag: 'request', toastLog: [], paintLog: [] });
  assert.equal(JSON.stringify(out.flags), JSON.stringify([{ request: true }]));
  assert.equal(out.checked, true);
  assert.equal(out.disabled, false, 'the box is re-enabled after the round trip');
  assert.ok(out.toasts.some(t => t.includes('સૂચના ચાલુ')));
  assert.equal(out.paints, 1, 'the paint runs after the flags are written');

  /* reply off → setFlags({reply:false}) and the off toast */
  const kit2 = fakeKit(); kit2.__flag = 'reply';
  out = await runHandler('<input type="checkbox" id="t">', { kit: kit2, flag: 'reply', toastLog: [], paintLog: [] });
  assert.equal(JSON.stringify(out.flags), JSON.stringify([{ reply: false }]));
  assert.ok(out.toasts.some(t => t.includes('સૂચના બંધ')));

  /* an unknown flag name is ignored — the database column must stay the gate */
  const kit3 = fakeKit(); kit3.__flag = 'ledger';
  out = await runHandler('<input type="checkbox" id="t" checked>', { kit: kit3, flag: 'ledger', toastLog: [], paintLog: [] });
  assert.equal(out.flags.length, 0, 'no setFlags call for an unhandled flag');

  /* device holds prefs but the server has none yet (flagsFromServer false):
     the box keeps the local choice and the user is told to re-enable */
  const kit4 = fakeKit(); kit4.__flagsFromServer = false;
  out = await runHandler('<input type="checkbox" id="t" checked>', { kit: kit4, flag: 'request', toastLog: [], paintLog: [] });
  assert.equal(out.checked, true, 'the local choice stays ticked');
  assert.ok(out.toasts.some(t => t.includes('ફરી ચાલુ કરો')), 'the re-enable hint is shown');

  /* the paint is reached through the exported aymPushPaint, so a page without
     it (this sandbox) still completes the toggle */
  out = await runHandler('<input type="checkbox" id="t" checked>', { kit: fakeKit(), flag: 'request', toastLog: [], paintLog: [], windowlessPaint: true });
  assert.equal(JSON.stringify(out.flags), JSON.stringify([{ request: true }]));

  /* ---------- Part B: markup, delegation and paint wiring ---------- */
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /id="cloudPushRequest"[^>]*data-aym-change="b41d9c07"/, 'the request switch is in the markup with its change id');
  assert.match(html, /id="cloudPushReply"[^>]*data-aym-change="c7e2a531"/, 'the reply switch is in the markup with its change id');
  assert.match(html, /id="cloudPushRequest"[^>]*aria-label="[^"]+"/, 'the request switch has an accessible name');
  assert.match(html, /id="cloudPushReply"[^>]*aria-label="[^"]+"/, 'the reply switch has an accessible name');
  assert.match(html, /નવી વિનંતી કે અરજી[\s\S]{0,120}કોઈ નવી વિનંતી કે અરજી આવે ત્યારે/, 'the request switch copy says what it does');

  const delegated = fs.readFileSync('modules/delegated-events-i18n.js', 'utf8');
  assert.match(delegated, /"b41d9c07": function \(event\) \{ window\.toggleCloudPushFlag && window\.toggleCloudPushFlag\('request', this\) \}/);
  assert.match(delegated, /"c7e2a531": function \(event\) \{ window\.toggleCloudPushFlag && window\.toggleCloudPushFlag\('reply', this\) \}/);

  assert.match(topnav, /var reqBox = document\.getElementById\('cloudPushRequest'\)/);
  assert.match(topnav, /var repBox = document\.getElementById\('cloudPushReply'\)/);
  assert.match(topnav, /reqBox\.checked = !!st\.request/, 'paint reads the request flag from status()');
  assert.match(topnav, /repBox\.checked = !!st\.reply/, 'paint reads the reply flag from status()');
  assert.match(topnav, /reqBox\.disabled = !\(st\.on && st\.subscribed\)/, 'topic switches stay off until push is enabled');

  const notify = fs.readFileSync('push-notify.js', 'utf8');
  assert.match(notify, /p_reply: prefs\.reply, p_request: prefs\.request, p_ledger: prefs\.ledger/, 'setFlags still carries all three flags to aym_push_register');
  assert.match(notify, /request: readPrefs\(\)\.request/, 'status() still reports the request flag');
  assert.match(notify, /reply: readPrefs\(\)\.reply/, 'status() still reports the reply flag');

  /* ---------- Part C: mirrors ---------- */
  for (const f of ['index.html', 'modules/delegated-events-i18n.js', 'modules/ns2026-topnav-js.js']) {
    assert.equal(fs.readFileSync(f, 'utf8'), fs.readFileSync('site/' + f, 'utf8'), f + ' must mirror into site/');
  }

  console.log('PASS: per-topic push switches — handler behaviour, markup, delegation, paint, mirrors');
})().catch(err => { console.error(err); process.exit(1); });
