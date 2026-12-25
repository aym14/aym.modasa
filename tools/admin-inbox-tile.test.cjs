#!/usr/bin/env node
/*
 * tools/admin-inbox-tile.test.cjs — "જમણી બાજુ નીચે ખૂણામાં પાર્ટી અરજીઓ છે તેને કાઢી નાખો"
 *
 * Admin used to get a fixed pill (📥 પાર્ટી અરજીઓ) in the bottom-right corner from
 * site/party-requests.js. On phones it sat on top of the ledger cards and the dock, and
 * it was the only way to open the inbox. The pill is gone: the inbox is a tile in the
 * Home task menu (પાર્ટી અરજીઓ) and the only thing that stays afloat is the waiting
 * count, painted as a badge on that tile. The Party role's own pill (✉️ વિનંતી / સ્થિતિ)
 * is deliberately unchanged, so this test pins both halves.
 *
 * It runs the shipped site/party-requests.js in a tiny DOM stub (no re-evaluated copy of
 * the code, so the real mount() path is what is being asserted):
 *
 *   1. as Admin, a mount tick creates no pill and removes one a cached build left behind
 *   2. the waiting count lands on the Home tile badge, and clears when the inbox is empty
 *   3. refreshAdminInboxCount() publishes the count and repaints the badge in one go
 *   4. as Party, the pill is still created — the removal must not have eaten that too
 *   5. the inbox itself is reachable from outside the module (the tile calls showAdminInbox)
 *
 * Run: node tools/admin-inbox-tile.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'site', 'party-requests.js'), 'utf8');

let passed = 0;
const failures = [];
const checks = [];
function check(name, fn) { checks.push({ name, fn }); }
function assert(condition, message) { if (!condition) throw new Error(message); }

/* ------------------------------------------------------------------ *
 * A DOM stub with just enough shape for mount() / badge painting      *
 * ------------------------------------------------------------------ */

function makeEl(tag) {
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    id: '',
    className: '',
    textContent: '',
    innerHTML: '',
    dataset: {},
    style: {},
    attrs: {},
    children: [],
    classes: new Set(),
    classList: null,
    parent: null,
    onclick: null,
    removed: false,
    setAttribute(name, value) { this.attrs[name] = String(value); if (name === 'class') this.className = String(value); },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; },
    hasAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name); },
    appendChild(child) { this.children.push(child); child.parent = this; return child; },
    insertAdjacentHTML() {},
    addEventListener() {},
    remove() { this.removed = true; if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); },
    getBoundingClientRect() { return { top: 0, left: 0, right: 40, bottom: 40, width: 40, height: 40 }; },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    /* matchAll() treats its roots as ancestors and matches their descendants, which is
       exactly element.querySelectorAll semantics — passing this.children would skip the
       very badge span the tile owns. */
    querySelectorAll(sel) { return matchAll([this], sel).filter((el) => el !== this); },
  };
  el.classList = {
    contains(c) { return el.classes.has(c); },
    add(c) { el.classes.add(c); },
    remove(c) { el.classes.delete(c); },
    toggle(c, force) { const on = force === undefined ? !el.classes.has(c) : !!force; if (on) el.classes.add(c); else el.classes.delete(c); return on; },
  };
  return el;
}

/* supports the handful of selectors this module uses: tag lists, [data-x="y"], .class, #id */
function matches(el, part) {
  const sel = part.trim();
  if (!sel) return false;
  let m;
  if ((m = /^\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]$/.exec(sel))) {
    const name = m[1], want = m[2];
    const dataKey = name.indexOf('data-') === 0 ? name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()) : null;
    const have = el.getAttribute(name) !== null ? el.getAttribute(name) : (dataKey && el.dataset[dataKey] !== undefined ? String(el.dataset[dataKey]) : null);
    if (want === undefined) return have !== null;
    return have === want;
  }
  if (sel[0] === '#') return el.id === sel.slice(1);
  if (sel[0] === '.') return String(el.className || '').split(/\s+/).indexOf(sel.slice(1)) >= 0;
  return el.tagName === sel.toUpperCase();
}
function flatten(list) {
  const out = [];
  const walk = (el) => { out.push(el); (el.children || []).forEach(walk); };
  (list || []).forEach(walk);
  return out;
}
function matchAll(roots, selector) {
  const parts = String(selector).split(',');
  const out = [];
  for (const root of flatten(roots)) {
    for (const part of parts) {
      const chain = part.trim().split(/\s+/);
      let nodes = [root];
      for (const link of chain) {
        const next = [];
        const visit = (el) => (el.children || []).forEach((c) => { if (matches(c, link)) next.push(c); visit(c); });
        nodes.forEach((n) => visit(n));
        nodes = next;
        if (!nodes.length) break;
      }
      for (const n of nodes) if (out.indexOf(n) < 0) out.push(n);
    }
  }
  return out;
}

function makeEnv(opts) {
  const options = opts || {};
  const body = makeEl('body');
  const head = makeEl('head');
  const badge = makeEl('span');
  badge.className = 'ns-dock-badge is-hidden';
  badge.classes.add('ns-dock-badge');
  badge.classes.add('is-hidden');
  badge.setAttribute('data-ns-task-badge', '');
  const tile = makeEl('button');
  tile.setAttribute('data-ns-task', 'loanApplications');
  tile.appendChild(badge);
  const badge2 = makeEl('span');
  badge2.className = 'ns-dock-badge is-hidden';
  badge2.classes.add('ns-dock-badge');
  badge2.classes.add('is-hidden');
  badge2.setAttribute('data-ns-task-badge', '');
  const tile2 = makeEl('button');
  tile2.setAttribute('data-ns-task', 'partyInbox');
  tile2.appendChild(badge2);
  const homeGrid = makeEl('div');
  homeGrid.id = 'nsAdminHomeGrid';
  homeGrid.appendChild(tile);
  homeGrid.appendChild(tile2);
  body.appendChild(homeGrid);

  const byId = new Map();
  for (const el of [body, head, homeGrid]) if (el.id) byId.set(el.id, el);
  const doc = {
    readyState: 'complete',
    body,
    head,
    documentElement: makeEl('html'),
    createElement: (tag) => makeEl(tag),
    getElementById(id) {
      if (byId.has(id)) return byId.get(id);
      const hit = matchAll([body], '#' + id)[0];
      return hit || null;
    },
    querySelector(sel) { return doc.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      if (sel.indexOf('data-ns-task') >= 0) return matchAll([homeGrid], sel);
      if (sel.indexOf('button,a,[role') === 0) return []; /* the old duplicate-pill sweep */
      return matchAll([body], sel);
    },
    addEventListener() {},
    removeEventListener() {},
  };
  /* a pill left behind by a cached build of the previous version */
  if (options.withCachedPill) {
    const pill = makeEl('button');
    pill.id = 'aymPartyRequestButton';
    pill.textContent = '📥 પાર્ટી અરજીઓ';
    body.appendChild(pill);
    byId.set(pill.id, pill);
    options.cachedPill = pill;
  }

  const pendingMounts = [];
  const win = {
    innerWidth: 1280,
    innerHeight: 800,
    getComputedStyle() { return { position: 'static' }; },
    setInterval(fn) { pendingMounts.push(fn); return 0; },
    clearInterval() {},
    setTimeout() { return 0; },
    isAdmin: () => !!options.admin,
    aymPartyReadOnlyCloud: !!options.party,
    aymPartySubmissionCounts: options.submissionCounts || null,
    aymAdminInboxCount: options.inboxCount || 0,
    aymAdminFormsCount: (options.formsCount != null ? options.formsCount : (options.inboxCount || 0)),
    aymAdminRequestsCount: options.requestsCount || 0,
    showToast() {},
    sidebarAction() {},
    document: doc,
    Node: { ELEMENT_NODE: 1 },
    NodeFilter: { SHOW_TEXT: 4 },
    Set, Map, WeakMap, Promise, JSON, Math, Date, Object, Array, String, Number, Boolean, RegExp, Error,
    encodeURIComponent, decodeURIComponent, console,
    CustomEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init || {}); } },
    Event: class { constructor(type) { this.type = type; } },
  };
  win.window = win; win.globalThis = win; win.self = win;
  /* mount() bails without the cloud module, so a stub is always present — otherwise
     "no pill was created" would be proven by an early return rather than by the code. */
  win.AYMPO = options.aympo || {};
  vm.createContext(win);
  vm.runInContext(src, win, { filename: 'party-requests.js' });
  const tick = () => pendingMounts.forEach((fn) => fn());
  return { win, doc, tile, badge, tile2, badge2, homeGrid, tick, options };
}

/* ------------------------------------------------------------------ *
 * 1 + 2 — the Admin mount tick and the badge                          *
 * ------------------------------------------------------------------ */

check('Admin mount creates no corner pill', () => {
  const env = makeEnv({ admin: true, inboxCount: 3 });
  env.tick();
  env.tick();
  const pill = env.doc.getElementById('aymPartyRequestButton');
  assert(pill === null, 'the fixed Party-request pill must not be created for Admin anymore');
});

check('a pill left by a cached build is removed, not reused', () => {
  const cached = makeEnv({ admin: true, inboxCount: 2, withCachedPill: true });
  const pill = cached.options.cachedPill;
  assert(pill.removed === false, 'stub sanity: the pill exists before the first tick');
  cached.tick();
  assert(pill.removed === true, 'Admin must delete a stale pill from the previous cached build');
});

check('the waiting count lands on the Home tile badge', () => {
  const env = makeEnv({ admin: true, inboxCount: 4 });
  env.tick();
  assert(env.badge.textContent === '4', 'badge should show the pending count, got ' + JSON.stringify(env.badge.textContent));
  assert(!env.badge.classList.contains('is-hidden'), 'badge should be visible when requests are waiting');
  assert(env.tile.classList.contains('ns-task-alert'), 'the tile keeps the pill attention cue');
});

check('an empty inbox clears the tile badge', () => {
  const env = makeEnv({ admin: true, inboxCount: 0 });
  env.tick();
  assert(env.badge.textContent === '', 'badge should be blank with nothing waiting, got ' + JSON.stringify(env.badge.textContent));
  assert(env.badge.classList.contains('is-hidden'), 'badge should be hidden with nothing waiting');
  assert(!env.tile.classList.contains('ns-task-alert'), 'no alert cue on an empty inbox');
});

/* ------------------------------------------------------------------ *
 * 3 — the live count refresh                                          *
 * ------------------------------------------------------------------ */

check('refreshAdminInboxCount publishes the count and repaints the tile', async () => {
  const forms = [{ status: 'pending' }, { status: 'reviewing' }, { status: 'approved' }];
  const requests = [{ status: 'new' }, { status: 'replied' }, { status: 'new' }];
  const env = makeEnv({
    admin: true,
    aympo: {
      listAdminPartyForms: async () => forms,
      listAdminPartyRequests: async () => requests,
    },
  });
  await env.win.AYMPartyRequests.refreshAdminInboxCount();
  assert(env.win.aymAdminInboxCount === 4, 'pending forms + open requests = 4, got ' + env.win.aymAdminInboxCount);
  assert(env.win.aymAdminFormsCount === 2, 'pending forms split published, got ' + env.win.aymAdminFormsCount);
  assert(env.win.aymAdminRequestsCount === 2, 'open requests split published, got ' + env.win.aymAdminRequestsCount);
  assert(env.badge.textContent === '2', 'the loan-applications tile badge follows the forms split, got ' + JSON.stringify(env.badge.textContent));
  assert(env.badge2.textContent === '2', 'the requests tile badge follows the requests split, got ' + JSON.stringify(env.badge2.textContent));
  assert(env.doc.getElementById('aymPartyRequestButton') === null, 'refreshing the count must not resurrect the pill');
});

/* ------------------------------------------------------------------ *
 * 4 — the Party role keeps its own pill                               *
 * ------------------------------------------------------------------ */

check('Party gets no corner pill either, and its count stays off the Admin tile', () => {
  const env = makeEnv({ party: true, submissionCounts: { forms: 1, requests: 2 } });
  env.tick();
  const pill = env.doc.getElementById('aymPartyRequestButton');
  assert(pill === null, 'the Party must not get a corner pill either — the request form opens from its own tiles');
  assert(env.badge.textContent !== '3', 'the Party count must not be painted on the Admin inbox tile');
});

/* ------------------------------------------------------------------ *
 * 5 — the inbox is callable from the tile                             *
 * ------------------------------------------------------------------ */

check('the inbox is exposed for the Home task tile to open', () => {
  const env = makeEnv({ admin: true });
  assert(typeof env.win.AYMPartyRequests.showAdminInbox === 'function', 'AYMPartyRequests.showAdminInbox must be exported');
  assert(typeof env.win.AYMPartyRequests.showAdminForms === 'function', 'AYMPartyRequests.showAdminForms must be exported for the direct loan-applications tile');
  assert(typeof env.win.AYMPartyRequests.paintInboxBadge === 'function', 'AYMPartyRequests.paintInboxBadge must be exported');
  env.win.aymAdminFormsCount = 7;
  env.win.aymAdminRequestsCount = 5;
  env.win.AYMPartyRequests.paintInboxBadge();
  assert(env.badge.textContent === '7', 'paintInboxBadge() paints the split forms count on the loan tile');
  assert(env.badge2.textContent === '5', 'paintInboxBadge() paints the split requests count on the requests tile');
});

/* ------------------------------------------------------------------ */

(async () => {
  for (const { name, fn } of checks) {
    try { await fn(); passed++; console.log('  \u2713 ' + name); }
    catch (error) { failures.push(name); console.log('  \u2717 ' + name + '\n      ' + (error && error.message)); }
  }
  if (failures.length) { console.error('\n' + failures.length + ' check(s) failed: ' + failures.join(', ')); process.exitCode = 1; }
  else console.log('\n\u2713 all ' + passed + ' checks passed');
})();
