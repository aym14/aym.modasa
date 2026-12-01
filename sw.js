/* AYM Smart Ledger v1.2.141 — બાકી રહેલું પુશ પોતે ફરી પ્રયાસ કરે; 1.2.141 (૨) — એડમિન રીસ્ટોર પેનલની લિંક અને વાક્યો English/Hindi માં પણ; 1.2.139 — 「Make main」 બટન પોતાનું સિંક-એન્જિન હવે શોધી શકે છે; 1.2.138 — Admin ઈમેલ + પાસવર્ડ લોગિન (v1.2.137: Settings → ડેટા માં 「આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બનાવો」 વગેરે) — (૧) Settings → ડેટા માં નવું કાર્ડ: 「આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બનાવો」 — ક્લાઉડ પર પડેલાં જૂનાં ડિલીટ-ચિહ્ન જે દરેક ડિવાઇસની પાર્ટી કાપી નાખતાં હતાં, એ દૂર કરી આ ડિવાઇસનો ડેટા મુખ્ય બનાવે છે. (૨) 「નીચે વધુ એન્ટ્રી છે」 લેબલ હવે ખોટું નથી: સ્ક્રોલ ન થાય તો છુપાય, તળિયે પહોંચે તો પોતે અદૃશ્ય થાય. */
const CACHE_PREFIX = 'aym-smart-ledger-pwa-';
const CACHE_NAME = CACHE_PREFIX + 'v1.2.141-mobile-identity-2';
const APP_SHELL = ['./index.html', './party-cloud.js', './push-notify.js', './party-requests.js', './party-mobile-email-login.js', './admin-account-recovery.js', './manifest.json', './icons/app-icon-192.png', './icons/app-icon-512.png', './icons/app-icon-maskable-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    /* Keep the previous worker/cache alive if the required app shell cannot be fetched. */
    try {
      await cache.add(new Request('./index.html', { cache: 'reload' }));
    } catch (error) {
      await caches.delete(CACHE_NAME);
      throw error;
    }
    await Promise.all(APP_SHELL.filter((path) => path !== './index.html').map((path) =>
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
        if (fresh && fresh.ok) cache.put(request, fresh.clone()).catch(() => {});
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
