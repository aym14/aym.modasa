# v1.2.191 — ફોનના સિસ્ટમ સ્પ્લેશ માટે અલગ maskable આઇકન

## સમસ્યા

v1.2.190 માં manifest માંથી `maskable` દૂર કરવાથી Android 12+ WebAPK splash બદલાયો નહીં. Android સિસ્ટમ non-maskable `any` આઇકનને અંદર inset કરે છે; તેથી ફોનમાં પહેલાં જેવો જ નાનો લોગો દેખાતો રહ્યો.

## ફેરફાર

- `icons/app-icon-maskable-512.png` ફરી ઉમેર્યો અને manifest માં અલગ `purpose: "maskable"` તરીકે નોંધ્યો. સામાન્ય `any` 192/512 આઇકન યથાવત્ છે.
- નવા 512×512 maskable આઇકનમાં આખી પૃષ્ઠભૂમિ `#0B2222` છે (manifest/system splash ના રંગ સાથે), તેના પર 21% radius ધરાવતું સફેદ ગોળ-ખૂણાવાળું કાર્ડ છે અને લોગો કાર્ડની પહોળાઈના 93.5% છે. લોગો adaptive safe વિસ્તારની અંદર રહે તે માટે કાર્ડ icon canvas ના 74% પર રાખ્યું છે.
- Service worker cache `v1.2.191-maskable-dark-card-1` અને APP_SHELL update; `site/` mirror, CSP ના 56 hashes, build list, app/version pins અને સંબંધિત ટેસ્ટ અપડેટ.

## ફોન પર શું અપેક્ષિત

સિસ્ટમને હવે `any` icon બદલે dedicated maskable icon મળે છે, જેથી non-maskable icon વાળું વધારાનું inset ટળે. Mockup માં એક જ icon ને 76.4% observed window, 87.1% viewport અને ગોળ-mask preview માં બતાવ્યું છે. OS/device દ્વારા mask અને કદ બદલાઈ શકે છે, એટલે વાસ્તવિક ફોન પર અંતિમ કદ અલગ હોઈ શકે; હાલના icon કરતાં મોટો logo/card દેખાવાનો હેતુ છે.

**આ ફેરફાર local working tree માં છે—deploy કરેલો નથી.** WebAPK માં splash ઇન્સ્ટોલ વખતે bake થાય છે; deploy થયા પછી પણ phone-side test માટે app uninstall કરીને Samsung Internet માંથી ફરી install કરવી પડશે.

## ટેસ્ટ

`npm test` ✅ · `npm run test:boot` ✅

`SPLASH-SYSTEM-MASKABLE-V1.2.191-GU.png` — maskable splash icon ના ત્રણ OS-mask simulation.