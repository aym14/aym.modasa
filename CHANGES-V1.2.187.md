# v1.2.187 — બૂટ સ્પ્લેશ હવે સિસ્ટમ સ્પ્લેશ જેવો જ (વચ્ચેનો જબકારો ગયો)

## શું બદલાયું (ફક્ત `index.html`）

`#aymBootSplash` નું CSS (લીટર ~11087–11112) અને hide સમય:

- **ફ્લેટ બેકગ્રાઉન્ડ `#0B2222`** — 165° ગ્રેડિયન્ટ (`#0B2222 → #173A3A → #0E7569`) કાઢ્યો; સિસ્ટમ સ્પ્લેશનો રંગ એપની પહેલી ફ્રેમ સુધી સ્થિર.
- **pop-in એનિમેશન બંધ** — `animation:aymBsPop` કાઢ્યું; કાર્ડ પહેલી ફ્રેમથી opacity 1 / scale 1.
- **ચોકઠું સિસ્ટમના માપનું** — `width/height: 17.8vw` (= 192px @1080; મોટા સ્ક્રીન પર max 96 CSS px), `border-radius: 2px`, શૅડો નહીં, લોગો `49%` (લોગોનું ઇન્ક ~88px), કેન્દ્ર સ્ક્રીનની 48% ઊંચાઈએ (સ્ક્રીનશોટમાં માપેલું 48.0%).
- **નામ એ જ જગ્યાએ-કદે** — `top: 57.2%`, `font-size: min(6.1vw, 32px)`, `font-weight: 800`, `line-height: 1` (કેપ ~48px ફોન-પિક્સેલ, સિસ્ટમ જેવું).
- **SMART LEDGER + ત્રણ ટપકાં પહેલી ફ્રેમમાં નહીં** — `opacity: 0` થી શરૂ થઈ 0.25s પછી 0.35s માં આવે (`@keyframes aymBsSub`).
- **hide સમય** — 80ms → 380ms (load પર 120 → 420ms); સ્પ્લેશ ઝબકીને જતો ન લાગે.
- CSS/HTML બાકીનું (markup, `aymBootLogo` inline script, `aymHideBootSplash`) એમ જ.

## શું નહીં બદલાયું

- `manifest.json` (`#0B2222`, `"Ansar Yuva Mandal - Modasa"`), icons, `sw.js` નું caching લોજિક — v1.2.186 ના સ્પ્લેશ-મેળ સિવાય કંઈ નહીં.
- સિસ્ટમ સ્પ્લેશનો ફોન્ટ OS નો પોતાનો રહે છે (એ Inter નથી થઈ શકતો) — અક્ષરોનો આકાર થોડો અલગ રહે.

## ટેસ્ટ

- વર્ઝન `1.2.187` (code 187) — `package.json`, `package-lock.json`, `index.html` (બંને ચિપ, `AYMLoanCore`, `APP`, `aymVersionJson`), `sw.js` (`CACHE_NAME = v1.2.187-splash-quiet-1`) અને ટેસ્ટ-પિન (`tools/loan-core.test.cjs`, `tools/party-inbox-truth.test.cjs`, `tools/mobile-compatibility.test.cjs`) બધે સાથે.
- `npm run csp:hashes` — 56 hash ફરીથી લખાયા (hide-script બદલાયો હોવાથી; meta, `site/csp-policy.json`, `server/index.mjs` ત્રણેય જગ્યાએ).
- `npm test` અને `npm run test:boot` — બધું પસાર.

## સંદર્ભ

- `SPLASH-FLICKER-MOCKUP-GU.png` — પહેલાં/પછીનો ફ્રેમ-બાય-ફ્રેમ ફોટો-મોકઅપ (આ જ ફેરફારો પ્રમાણે દોરેલો).
- માપ: તમારા Samsung સ્ક્રીનશોટ (1080×2400, viewport 1080×2194) પરથી — ચોકઠું 192×192px, લોગો ઇન્ક 88×67px, નામ કેપ 48px, બેઝલાઇન 1312px.
