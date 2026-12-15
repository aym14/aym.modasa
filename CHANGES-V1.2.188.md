# v1.2.188 — બૂટ સ્પ્લેશ ફરી v1.2.186 જેવો (ગ્રેડિયન્ટ + ગોળ સફેદ કાર્ડ)

## શું બદલાયું

`#aymBootSplash` નું CSS (લીટર 11087–11106) અને hide સમય **બરાબર v1.2.186 (`a4fd99d`) જેવા** પાછા લાવ્યા:

- **બેકગ્રાઉન્ડ:** `linear-gradient(165deg,#0B2222 0%,#173A3A 46%,#0E7569 100%)` (ફ્લેટ #0B2222 નહીં)
- **કાર્ડ:** `clamp(136px,16vw,172px)`, `border-radius:clamp(30px,4vw,40px)`, `box-shadow:0 18px 38px rgba(0,0,0,.32)`, લોગો 100% — વચ્ચે flex-centre
- **pop-in:** `animation:aymBsPop .5s cubic-bezier(.2,.9,.2,1) both` (0.86 → 1 સ્કેલ)
- **નામ:** `clamp(22px,2.4vw,30px)`, weight 850, margin-top 10px
- **SMART LEDGER + ટપકાં:** પહેલી ફ્રેમથી દેખાય (opacity .9), ટપકાં `aymBsDot`
- **hide:** 80ms (DOM તૈયાર થતાં) / 120ms (load પર) / 5000ms ફોર્સ

## શું એમ જ રહ્યું (v1.2.186 થી)

- `manifest.json`: `name` = "Ansar Yuva Mandal - Modasa", `background_color`/`theme_color` = `#0B2222`, icons એમ જ
- `<meta name="theme-color" content="#0B2222">`
- વર્ઝન `1.2.188` (code 188) બધે સાથે; `sw.js` કેશ `v1.2.188-splash-match-2`; CSP ના 56 hash ફરીથી

## ટેસ્ટ

`npm test` ✅ · `npm run test:boot` ✅
