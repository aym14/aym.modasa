/* AYM Smart Ledger v1.2.216 — the loan system is rebuilt end to end: exact paise penalty math on the full installment (unlimited attempts), synced loan settings, server-verified applications, one booking core with per-loan rule stamps, atomic guarantor-change apply, tombstone deletes and void flows, union payment sync, stamped receipt balances, and never-reused form numbers. */
/* Release history lives in CHANGELOG.md — keep this header and the CACHE_NAME version in step with package.json (npm run bump). */
const CACHE_PREFIX = 'aym-smart-ledger-pwa-';
const CACHE_NAME = CACHE_PREFIX + 'v1.2.216-party-login-status-1';
const APP_SHELL = ['./index.html', './party-cloud.js', './push-notify.js', './party-requests.js', './party-mobile-email-login.js', './admin-account-recovery.js', './vendor/js/jspdf.umd.min.js', './modules/aym-v113.js', './modules/guarantor-atomic-core.js', './modules/aym122.js', './modules/print-js.js', './modules/aym123.js', './modules/esc-steps.js', './modules/ledger-print-function.js', './modules/excel-import-js.js', './modules/aym-pagebar-actions.js', './modules/look-a.js', './modules/aym128.js', './modules/login-language-qr.js', './modules/aym-mobile-compatibility.js', './modules/aym-member-fee-engine.js', './modules/settings-q.js', './modules/settings-s.js', './modules/settings-t.js',
 './modules/ns2026-enhancer.js', './modules/ns-mobile-fixpack.js', './modules/la-dynamic-badges.js',
 './modules/ledger-print-relax.js', './modules/aym-version-js.js', './modules/settings-home-search-language.js',
 './modules/responsive-v1-2-17.js', './modules/one-provider-2026.js', './modules/supabase-github-backup.js', './modules/aym-loan-fixpack.js', './modules/loan/store.js', './modules/loan/service.js', './modules/aym-loan-engine-v2.js', './modules/aym-dist-fixpack.js', './modules/builtin-logo-js.js', './modules/ns2026-topnav-js.js', './modules/mobile-app-layer.js', './modules/aym-bugfix-pack.js', './modules/vendor-html2canvas.js', './modules/registry.js', './modules/vendor-qrcode.js', './modules/delegated-events-i18n.js', './modules/presentation-navigation.js', './modules/shortcut-deeplink.js', './modules/asset-repair-loader.js', './modules/aym-update-system.js', './modules/restore-journal-guard.js', './modules/demo-state-cleanup.js', './modules/boot-hash-save.js', './modules/boot-logo-init.js', './modules/single-file-no-sw.js', './modules/boot-splash-remove.js', './modules/aympoScript.js', './modules/aymAccountsScript.js', './modules/aymplScript.js', './modules/aym-v112.js', './modules/evmAeScript.js', './modules/aymuiScript.js', './modules/aym124.js', './modules/ws-pair-js.js', './modules/aym-appearance-i18n.js', './modules/aymPartyFullscreenScript.js', './modules/aym-fullscreen-navigation-v1-2-25.js', './modules/aym-online-supabase-defaults-v1.js', './modules/aym-shell-scrollbars.css', './modules/party-type-category-fields.css', './modules/aym-fix-116.css', './modules/aym-settings-mobile-reachability-fix.css', './modules/aym128-style.css', './modules/settings-party-one-line-fields.css', './modules/aymInstallStyle.css', './modules/aymLoginLogoStyle.css', './modules/settings-t-css.css', './modules/aym122-style.css', './modules/print-ledger-total-summary-v1-2-54.css', './modules/aym-a11y-inline.css', './modules/aym-mobile-compatibility.css', './modules/settings-home-search-v1-2-43.css', './modules/settings-header-adjustment-v1-2-42.css', './modules/settings-options-compact-preview-v1.css', './modules/settings-s-css.css', './modules/settings-party-toolbar-compact-v1-2-49.css', './modules/aym123-style.css', './modules/aym-brand-scale-scrollbar-v1.css', './modules/aym-storage-warning-styles.css', './modules/settings-member-search-and-compact-party-v1-2-47.css', './modules/aym124-style.css', './modules/settings-heading-inline-title-v1-2-103.css', './modules/aym129-style.css', './modules/aym-version-style.css', './modules/aymuiCss.css', './modules/settings-member-controls-centered-v1-2-50.css', './modules/aymUpdateStyle.css', './modules/aym-sync-status-polish-v1.css', './modules/aym-ux-repair-style.css', './modules/aym-messages-inbox-split.css', './modules/ws-pair-css.css', './modules/settings-q-css.css', './modules/aym-loan-form-print-layout-v1.css', './modules/aym-login-centered-v1.css', './modules/aym-mobile-fullscreen-app-v1.css', './modules/ns2026-home-v2.css', './modules/aym-deva-font.css', './modules/aym-single-file-css-v1-2-55.css', './modules/aym-polish-2026.css', './modules/aym-responsive-tidy.css', './modules/ns2026-structure.css', './modules/aymAccountsStyles.css', './modules/aympoCss.css', './modules/ledger-print-styles.css', './modules/aymPartyFullscreenStyle.css', './modules/look-a-2026.css', './modules/ns2026-topnav.css', './modules/evmAeStyles.css', './modules/ns-mobile-fixpack.css', './modules/aym-login-language-qr-v1-2-56.css', './modules/aym-mobile-loan-application-form-layout.css', './modules/aym-ui-polish.css', './modules/aymplCss.css', './modules/aym-v111-fixes.css', './modules/vendor-fonts.css', './modules/vendor-fontawesome.css', './modules/aym-base.css', './modules/aym-theme.css', './manifest.json?v=1.2.216', './icons/app-icon-192.png', './icons/app-icon-512.png', './icons/app-icon-maskable-512-v202.png', './icons/favicon.svg', './icons/favicon-64.png', './icons/apple-touch-icon-180.png', './modules/aym-dist-fixpack.css', './modules/party-requests.css', './modules/party-mobile-email-login.css'];
// Query strings are part of Cache API keys; these are the URLs loaded by the app.
const VERSIONED_SCRIPTS = ['./push-notify.js?v=push-notify-1', './party-cloud.js?v=party-chat-cas-1', './party-requests.js?v=party-request-live-8', './party-mobile-email-login.js?v=mobile-password-login-24', './admin-account-recovery.js?v=admin-recovery-8'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    /* Keep the previous worker/cache alive if the required app shell cannot be fetched. */
    try {
      // Do not activate a partial shell: offline startup needs every script.
      const required = APP_SHELL.filter((path) => path === './index.html' || path.endsWith('.js')).concat(VERSIONED_SCRIPTS);
      await Promise.all(required.map((path) => cache.add(new Request(path, { cache: 'reload' }))));
    } catch (error) {
      await caches.delete(CACHE_NAME);
      throw error;
    }
    await Promise.all(APP_SHELL.filter((path) => path !== './index.html' && !path.endsWith('.js')).map((path) =>
      cache.add(new Request(path, { cache: 'reload' })).catch(() => null)
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

/* ---- phone notices (v1.2.120) -----------------------------------------------------------
   The only place a notification is ever shown. The body arrives encrypted with this device's own
   keys, so even the push provider cannot read it, and it carries a title, a sentence and a tag -
   never a figure. `tag` is what keeps ten saves from becoming ten stacked notices: a notice with
   the same tag replaces the one already on the screen.
   A tap does not "open a record": it hands the kind back to the page, which pulls through the
   same read-only path the user would have used. That keeps this file free of any data access, so
   row level security stays the only answer to "what may this device see". */
self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (_) { payload = {}; }
  const title = String(payload.t || 'AYM Ledger').slice(0, 90);
  const body = String(payload.b || '').slice(0, 240);
  const kind = String(payload.k || '').slice(0, 24);
  const tag = String(payload.g || ('aym-' + (kind || 'notice'))).slice(0, 80);
  event.waitUntil((async () => {
    try {
      await self.registration.showNotification(title, {
        body, tag, icon: './icons/app-icon-192.png', badge: './icons/app-icon-192.png',
        data: { kind }, renotify: false, silent: false,
        vibrate: [14, 45, 14]
      });
    } catch (error) {
      /* a platform that refuses options it does not know still gets the plain notice */
      await self.registration.showNotification(title, { body, tag, data: { kind } }).catch(() => {});
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  const kind = String((event.notification.data && event.notification.data.kind) || '');
  event.notification.close();
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      try { client.postMessage({ type: 'aym-notify-tap', kind }); } catch (_) {}
      if (typeof client.focus === 'function') { try { await client.focus(); return; } catch (_) {} }
    }
    /* nothing open: the notice opened the app, and the app pulls what it always pulls */
    try { await self.clients.openWindow('./index.html'); } catch (_) {}
  })());
});

/* the browser rotated or dropped this device's subscription: the page re-registers, because only
   the page has a session to register with. */
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) { try { client.postMessage({ type: 'aym-notify-renew' }); } catch (_) {} }
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (url.pathname.endsWith('/sync-config.json') || url.pathname.endsWith('/licensing-config.json') || url.pathname.includes('/api/') || url.pathname.includes('/rest/v1/') || url.pathname.includes('/auth/v1/') || url.pathname.includes('/functions/v1/')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const fresh = await fetch(new Request(request, { cache: 'no-store' }));
        if (fresh && fresh.ok) {
          cache.put(new URL('./index.html', scope).href, fresh.clone()).catch(() => {});
          return fresh;
        }
      } catch (_) {}
      return (await cache.match(new URL('./index.html', scope).href)) ||
        (await cache.match(new URL('./', scope).href)) ||
        new Response('Open the app online once before using it offline.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const isCode = /\.(?:js|json)$/i.test(url.pathname);
    if (isCode) {
      /* Scripts/config: network first so a new deploy is never masked by an old cached copy. */
      try {
        const fresh = await fetch(request);
        if (fresh && fresh.ok) {
          cache.put(request, fresh.clone()).catch(() => {});
          return fresh;
        }
        if (fresh && fresh.status >= 500) {
          const stale = await cache.match(request);
          if (stale) return stale;
        }
        return fresh;
      } catch (_) {
        const stale = await cache.match(request);
        if (stale) return stale;
        throw _;
      }
    }
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
    return response;
  })().catch(() => new Response('Resource unavailable.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })));
});
