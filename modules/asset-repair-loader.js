
(function () {
  function faCssApplied() {
    try {
      var i = document.createElement('i');
      i.className = 'fas fa-user aym-font-probe';
      document.body.appendChild(i);
      var c = getComputedStyle(i, '::before').content;
      i.remove();
      return !!c && c !== 'none' && c !== 'normal' && c !== '""' && c !== 'open-quote';
    } catch (e) { return true; }
  }
  /* બંને હવે બનાવેલું element પાછું આપે, જેથી repair() એના પર error પકડી શકે. */
  function addCss(href, id) {
    if (document.getElementById(id)) return null;
    var l = document.createElement('link');
    l.id = id; l.rel = 'stylesheet'; l.href = href;
    document.head.appendChild(l);
    return l;
  }
  function addJs(src, id, after) {
    if (document.getElementById(id)) return null;
    var s = document.createElement('script');
    s.id = id; s.src = src; s.async = false;
    if (after) s.onload = after;
    document.head.appendChild(s);
    return s;
  }
  /* CSP પછી આ બ્લોકનું ભાવિ: દરેક બહારની લિંક (jsDelivr, Google Fonts) policy માં
     જાણી જોઈને પસાર કરેલી નથી — એટલે એ fetch બ્લોક થાય. બ્લોક થવું ખોટું નથી;
     ખોટું એ છે કે પહેલાં એ ચૂપચાપ થતું, ને વપરાશકર્તાને આઇકોન વગરની સ્ક્રીન
     કેમ દેખાય એની ખબર ન પડતી. એટલે હવે: દરેક બહારનો પ્રયત્ન ગણીએ, ને એક પણ
     નિષ્ફળ જાય તો એક વાર દેખાય એવી ચેતવણી આપીએ. */
  /* લોગ અને લેબલ પણ એપની ભાષામાં — અંગ્રેજી મોડમાં ગુજરાતી લેબલ ન દેખાય. */
  function say(line) {
    try {
      if (typeof window.aymTranslate === 'function') {
        var out = window.aymTranslate(line);
        if (out && out !== line) return out;
      }
    } catch (e) {}
    return line;
  }

  var failedOutside = 0;
  function warnIfBlocked() {
    if (!failedOutside) return;
    try {
      if (window.aymShowAssetWarning) { window.aymShowAssetWarning(); return; }
    } catch (e) {}
    try { console.warn('[assets] ' + failedOutside + ' બહારની ફાઇલ બ્લોક/નિષ્ફળ — આઇકોન સ્થાનિક નથી'); } catch (e) {}
  }
  function track(el, what) {
    if (!el) return el;
    try {
      el.addEventListener('error', function () {
        failedOutside++;
        try { aymLog && aymLog('self-repair', say(what) + ' ' + say('બહારથી લાવી શકાયું નહીં (CSP કે ઇન્ટરનેટ)')); } catch (e) {}
        warnIfBlocked();
      });
    } catch (e) {}
    return el;
  }

  function repair() {
    if (typeof navigator === 'undefined' || navigator.onLine === false) return;
    try {
      if (!faCssApplied()) {
        track(addCss('https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.5.2/css/all.min.css', 'aymFaCdn'), 'આઇકોન ફોન્ટ');
        track(addCss('https://fonts.googleapis.com/css2?family=Noto+Sans+Gujarati:wght@400;500;600;700&family=Inter:wght@400;500;600;700;800&display=swap', 'aymFontCdn'), 'ગુજરાતી ફોન્ટ');
        try { aymLog && aymLog('self-repair', say('આઇકોન ફોન્ટ સ્થાનિક મળ્યો નહીં — વૈકલ્પિક નકલ વાપરી')); } catch (e) {}
      }
      if (typeof window.jspdf === 'undefined') {
        track(addJs('https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js', 'aymJspdfCdn'), 'PDF');
      }
      if (typeof window.html2canvas === 'undefined') {
        track(addJs('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js', 'aymH2cCdn'), 'PDF છબી');
      }
      if (typeof window.qrcode !== 'function') {
        track(addJs('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js', 'aymQrCdn'), 'QR');
      }
    } catch (e) {}
  }
  function start() { setTimeout(repair, 350); }
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
  window.addEventListener('online', function () { setTimeout(repair, 200); });

  /* એક જ વાર દેખાતું બેનર. ચેતવણી ટોસ્ટ ન હોઈ શકે — ટોસ્ટ થોડી સેકન્ડમાં જાય છે,
     ને આ વાત (આઇકોન નથી આવ્યા) વપરાશકર્તાએ પછી પણ જોવી પડે. એટલે એ ખબર સાચવીને
     રાખીએ છીએ, ને બંધ કરો ત્યારે જ જાય. */
  var WARN_KEY = 'aym_asset_warning_dismissed_v1';
  /* બે ટુકડા જ — શબ્દકોશની કી આ જ બે લાઇન છે (ભાષાંતર વાક્ય-ટુકડે થાય છે). */
  var ASSET_WARNING_LINES = ['આઇકોન દેખાતા નથી — ફાઇલ અધૂરી ઉતરી હોય શકે. પાનું ફરી ખોલો;',
    'હિસાબ, PDF ને QR એમ જ ચાલશે.'];
  window.aymShowAssetWarning = function () {
    try { if (localStorage.getItem(WARN_KEY) === '1') return; } catch (e) {}
    if (document.getElementById('aymAssetWarning')) return;
    var bar = document.createElement('div');
    bar.id = 'aymAssetWarning';
    bar.className = 'aym-asset-warning';
    bar.setAttribute('role', 'status');
    var txt = document.createElement('span');
    txt.className = 'aym-asset-warning__text';
    /* ટેક્સ્ટ એપની ભાષા-પસંદગી પ્રમાણે (ઉપરનું say()). */
    txt.textContent = ASSET_WARNING_LINES.map(say).join(' ');
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'aym-asset-warning__dismiss';
    btn.textContent = say('બંધ કરો');
    btn.addEventListener('click', function () {
      try { localStorage.setItem(WARN_KEY, '1'); } catch (e) {}
      if (bar.parentNode) bar.parentNode.removeChild(bar);
    });
    bar.appendChild(txt);
    bar.appendChild(btn);
    (document.body || document.documentElement).appendChild(bar);
  };
  window.addEventListener('aym:reset-asset-warning', function () {
    try { localStorage.removeItem(WARN_KEY); } catch (e) {}
  });
})();
