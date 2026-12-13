/* AYM Smart Ledger v1.2.183 — Party login card (વિકલ્પ D): each step now shows only its own
   buttons — “બંધ કરો” at the left, that step's one secondary option as a link, and the primary
   button on its own full-width row. The four-buttons-on-one-line layout dropped the primary
   button half-width below the row on a phone. v1.2.182 — the card's Party help line now names the control it actually has
   (“પાસવર્ડ ભૂલાયો?”), instead of the long-gone “Set / Reset Party Password”.
   v1.2.179 — Party self-registration now demands an e-mail ID:
   the form refuses a blank address, the server refuses it again, and step 3 is
   always “verify the e-mail OTP, then set your own password” — the old
   mobile-only path that skipped the OTP (and left the Party with a password but
   no verified address) is gone. */
/* AYM Smart Ledger v1.2.178 — લોનની સીડી હવે સ્ક્રીન પર દેખાય છે: ડ્રાફ્ટ · મોકલેલી · મંજૂર · લેજરમાં · હપ્તા · પૂરી, હાલનું પગથિયું ભરેલું, અને અટકેલી અરજી ક્યાં અટકી એ લાલ ચિપમાં; યાદીનો બેજ હવે સંગ્રહનો શબ્દ નહીં પગથિયું કહે છે; લેજરના ફોર્મનું નામ “લોન ખાતું”; લોનનાં ૫૫ ફંક્શન ત્રણ થરમાં ગણાય છે. v1.2.174 — લોનને હવે એક જ ઢાંચો છે: ડ્રાફ્ટથી પૂરી થયેલી સુધીની એક જ સીડી, એક જ શબ્દાવલી (નવી · તપાસમાં · મંજૂર · લેજરમાં નાખેલી · નામંજૂર · પાછી ખેંચેલી) અને લેજરમાં નાખવાનો એક જ દરવાજો — પાર્ટીની સ્ક્રીન, એડમિનનું કાર્ડ અને લેજર ત્રણેય એક જ જગ્યાએથી વાંચે છે (AYMLoanCore); એડમિનની યાદી હવે “લોન ખાતાં” કહે છે અને પાર્ટીની “તમારી લોન” — બંનેને એક જ નામ દેખાવાનું બંધ. v1.2.173 — એડમિન મંજૂર કરે એટલે લોન ખરેખર લેજરમાં આવે છે (અગાઉ ખાલી ફોર્મ ખૂલતું); એક અરજી બે વાર બુક નથી થતી; લેજરમાં નાખ્યા પછી અરજી સર્વર પર પણ “નાખેલી” થાય છે; ફોન પરની સહી સેવ થઈને એડમિન સુધી પહોંચે છે અને ફોર્મ ખોલતાં ભૂંસાતી નથી; જામીન ફેરફારની અરજી લેજર ફોર્મમાં ભરાઈને ખૂલે છે. v1.2.172 — પાર્ટીની ઓનલાઇન લોન અરજી હવે લેજરની “લોન અરજીઓ” યાદીમાં પણ દેખાય છે — યાદીની ઉપર કાર્ડ: ફોર્મ નંબર, તારીખ, નામ, રકમ, સ્થિતિ, સાથે “નિર્ણય કરો” અને “🔄 તાજું કરો”; રદ/નામંજૂર થયેલી અરજી કાર્ડ પરથી નીકળે, મંજૂર થયેલી લેજરમાં નાખ્યા સુધી દેખાય. v1.2.171 — એડમિનની અરજીની યાદી હવે પોતે કહે છે કે સર્વર પર કેટલી અરજી બાકી છે — “હજુ કોઈ અરજી આવી નથી” ત્યારે જ દેખાય જ્યારે સર્વર પણ એ જ કહે, યાદી ખાલી પણ સર્વર પર અરજી હોય તો સ્ક્રીન કારણ લખે, “🔄 તાજું કરો” બટન છે, યાદી જાતે ૪૫ સેકન્ડે તાજી થાય છે અને રદ થયેલી અરજી એક ટિક પાછળ રહે છે; એ જ સ્ક્રીન પર “🔔 નવી અરજીની ફોન સૂચના” ચાલુ કરવાનું ટિક છે, જે કહે છે ચાલુ છે કે બંધ, કેટલા ડિવાઇસ નોંધાયા છે અને iPhone પર શું કરવું; પાર્ટીની એક લોન અરજી બાકી હોય તો ફોર્મ પર જ તેનો નંબર લખાય છે; અને પાર્ટી અરજીઓનું ટાઇલ સીધું બાકી અરજીઓની યાદી ખોલે છે, મેનુ નહીં. v1.2.170 — મંજૂર થયેલી લોન હવે એક જ ટચમાં લેજરમાં ઊઠે છે — “⚡ એક ક્લિકમાં લેજરમાં નાખો” દબાવતાં લોન રેકોર્ડ, ખર્ચ એન્ટ્રી અને હપ્તા પત્રક જાતે બને છે અને અરજી પર “✅ લેજરમાં નાખેલી” ટકી રહે છે (એડમિન જ, એક જ વાર); અને બંને બાજુ ફોન પર સૂચના આવે છે — પાર્ટી અરજી મોકલે ત્યારે એડમિન/ચકાસનારને, અને નિર્ણય થાય ત્યારે પાર્ટીને; સૂચનામાં રકમ, નામ કે નોંધ જતાં નથી, ફક્ત “કામ બાકી છે” કે “તમારો નિર્ણય આવ્યો છે”. અરજી હવે પોતાનો નંબર ધરાવે છે (AYM-LN-2026-0001) અને દરેક સ્થિતિ-બદલાવ — કોણે, ક્યારે, કઈ નોંધ સાથે — પાર્ટીની સ્ક્રીન પર દાણા-દાણા દેખાય છે; મંજૂર કે નામંજૂર થયેલી અરજી પાછી ખૂલે નહીં, એટલે બે વ્યક્તિ એક જ લોન બે વાર મંજૂર કરી શકે નહીં; એક જ પ્રકારની બીજી અરજી બાકી હોય તો નવી મોકલાતી નથી; નિર્ણય પહેલાં પાર્ટી પોતાની અરજી પાછી ખેંચી શકે છે અને નામંજૂર થયેલી અરજીની વિગતો ભરેલી જ ફરી ખૂલે છે; દરેક અરજી પર અપેક્ષિત નિર્ણયની તારીખ પણ દેખાય છે. v1.2.168 — લોન ફોર્મ અને જામીન ફેરફાર ભરતી વખતે પાર્ટી હવે જામીનદારનું નામ યાદીમાંથી પસંદ કરી શકે છે — નામ સાથે એનો મોબાઇલ અને સરનામું જાતે ભરાઈ જાય છે; યાદી સર્વર પરથી એક જ નાના ફંક્શનથી આવે છે (aym_party_directory) અને એમાં ફક્ત ત્રણ વસ્તુ આપે છે — નામ, મોબાઇલ, સરનામું; ઈમેલ, વ્યવસાય કે હિસાબની એક પણ વિગત બહાર જતી નથી; ફંક્શન ફક્ત એ જ લેજરના સક્રિય પાર્ટી માટે ખુલે છે જે પોતે સાઇન-ઇન હોય, અને યાદી ફોનમાં છ કલાક સુધી સેવ રહે છે. v1.2.167 — ઓનલાઇન ફોર્મ હવે અધૂરો મોકલાવો પણ સંભાળે છે: ઇન્ટરનેટ ન હોય તો ભરેલી અરજી ફોનમાં ઊભી રહે છે — "📴 અરજી ફોનમાં સેવ થઈ છે" — અને ઇન્ટરનેટ આવતાં જ જાતે મોકલાઈ જાય છે (કે "📤 હવે મોકલો" દબાવીને તરત); મોકલ્યા પછી દરેક અરજી પર ત્રણ ડગમાં દેખાય છે — મોકલાયું → એડમિને જોયું → નિર્ણય (મંજૂર/નામંજૂર); અને લોન લેનાર હવે ફોન પર આંગળીથી સહી કરી શકે છે — સહી ઝલકમાં પણ દેખાય અને એડમિનના લેજર ફોર્મ પર પણ પહોંચે; સહી ચિત્ર નહીં પણ લીટીઓ તરીકે જાય છે, એટલે આખી અરજી સર્વરની ૧૨ KB મર્યાદામાં જ રહે છે. v1.2.166 — ઓનલાઇન ફોર્મ હવે ફોન માટે બન્યું છે — અડધું ભરેલું ફોર્મ ફોનમાં જળવાઈ રહે છે (એપ બંધ થાય તો પણ) અને પાછું ખોલતાં "તમે અધૂરું છોડેલું ફોર્મ પાછું લાવ્યું છે" કહીને પેહલા ભરેલું પાછું આપે છે, નવેસરથી શરૂ કરવાનો વિકલ્પ સાથે; ફોર્મની ઉપર ચાર પગથિયાં (વિગત · લોન રકમ · જામીન · શરતો) દેખાય છે અને જે પૂરું થાય એ લીલું થાય છે; એડમિનના ખાનગી ખાનાં (અરજી નંબર, ફાઇલ ચાર્જ, ચેક નંબર, પાસ તારીખ) પાર્ટીના ફોર્મ પરથી હટી ગયાં છે; મોકલતાં પહેલાં "ઝલક" સ્ક્રીન બધું બતાવે છે — અરજદાર, મોબાઇલ, સરનામું, લોન રકમ, હપ્તા, જામીનદાર — પાછા જવાનું મન થાય તો ફોર્મ ખુલ્લું જ રહે છે; અને કંઈ ખોટું હોય તો સંદેશ એ ખાનાને લાલ કરીને ત્યાં જ લઈ જાય છે, ફક્ત ભૂલનો ટોસ્ટ નહીં. v1.2.165 — જ્યાં પણ પાર્ટીનું નામ દેખાય છે ત્યાં હવે આખું નામ દેખાય છે: એક જ મોબાઇલ ધરાવતા બે રેકોર્ડ વચ્ચે પસંદ કરવાની યાદીમાં (ABBAS A. ને બદલે ABBAS GULMOHAMMED ANSARI), પાસવર્ડ રીસેટની યાદીમાં અને રજિસ્ટ્રેશન ફોર્મના પૂર્વભરણમાં; સરનામું, વ્યવસાય અને પૂરું ઈમેલ હજી પણ OTP પહેલાં દેખાતું નથી; v1.2.164 — એક જ મોબાઇલ નંબર અથવા ઈમેલ એક કરતા વધુ Party રેકોર્ડમાં હોઈ શકે છે, અને હવે એ ભૂલ નથી: રજિસ્ટ્રેશન કે પાસવર્ડ રીસેટ વખતે સર્વર માસ્ક કરેલી યાદી આપે છે (તમે કયા રેકોર્ડ છો?), Party પોતાનો રેકોર્ડ પસંદ કરે છે, અને એ પસંદગી (party_ref) રજિસ્ટ્રેશન, OTP ચકાસણી અને પાસવર્ડ સુધી સાથે ચાલે છે — OTP હજી પણ એ જ રેકોર્ડના ઈમેલ પર જાય છે, બીજી Party વિશે કંઈ ખુલતું નથી, અને એડમિને duplicate સુધારવાની ફરજ પડતી નથી; v1.2.163 — a Party's name written in English is stored and shown in capitals, while a Gujarati name is left exactly as typed and a mixed name is never guessed at; the same rule repairs an older ledger once, on both the phone and the server, without touching updated_at so it can never win a sync race; the Party registration form asks for the date of birth: it is checked before it leaves the phone, refused if it is in the future or before 1900, and stored on the ledger's own party object as birthDate so the Admin sees it where he sees every other party field; the Party's own applications are on his dashboard with their count and their status, a form he has just sent opens his list instead of a home screen that never mentions it, every card says who decided and when, and the Admin and the member he authorised both decide and both see the other's decision; the Admin can hand the reviewing job to a member: the flag rides on the membership, the applications open for him, the ledger does not, and every decision carries the name of the person who made it; the Admin's inbox now opens a Party application as a filled ledger form (the filler and the loan-slab lookup were never reachable from the Party module, so it opened blank and refused to save), the applicant's name comes from the application, and one unreadable row no longer empties the list; a Party's loan or guarantor form now really reaches the Admin (the form readers were never on window, so every submission died on the phone), the ledger save itself refuses to keep a Party form on a read-only page, and the inbox shows how many forms wait; approving a loan opens the ledger form it needs, and accepting it tells the Party, on his own application, that the loan is now in his account; a Party who registers is given the membership that lets him write, every refusal speaks his own language, and a loan application is checked before it leaves the phone; the Admin waiting badge survives a proxy that refuses the count header; v1.2.154 — the Admin hears a Party within four seconds (and instantly on the realtime ring), and an open screen moves instead of waiting; v1.2.152 — the account tabs are really gone from a Party page; v1.2.151 — the floating request pill is gone for every role; v1.2.150 — a Party page carries only a Party's chrome (no account tabs, the sync dot alone, nothing clipped); v1.2.149 — the Party dashboard shows Outstanding, Income and Expense together; v1.2.148 — a Party header keeps only the sync dot; v1.2.147 — Party registration step 3 no longer answers HTTP 500, and a failure now names its cause; v1.2.146 — the clear-marks tool now covers every kind of delete mark; v1.2.145 — delete marks, cloud purge of deleted Parties, 30-day recycle bin */
const CACHE_PREFIX = 'aym-smart-ledger-pwa-';
const CACHE_NAME = CACHE_PREFIX + 'v1.2.183-step-buttons-1';
const APP_SHELL = ['./index.html', './party-cloud.js', './push-notify.js', './party-requests.js', './party-mobile-email-login.js', './admin-account-recovery.js', './vendor/js/jspdf.umd.min.js', './modules/aym-v113.js', './modules/guarantor-atomic-core.js', './manifest.json', './icons/app-icon-192.png', './icons/app-icon-512.png', './icons/app-icon-maskable-512.png'];
// Query strings are part of Cache API keys; these are the URLs loaded by the app.
const VERSIONED_SCRIPTS = ['./push-notify.js?v=push-notify-1', './party-cloud.js?v=party-chat-cas-1', './party-requests.js?v=party-request-live-8', './party-mobile-email-login.js?v=mobile-password-login-20', './admin-account-recovery.js?v=admin-recovery-8'];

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
