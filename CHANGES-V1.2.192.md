# v1.2.192 — સિસ્ટમ સ્પ્લેશમાં બૂટ સ્પ્લેશનો મોટો લોગો

## શું બદલાયું

- `icons/app-icon-maskable-512.png` માં એ જ લોગો જાળવીને તેનો કદ canvas ના આશરે 69% થી 75% સુધી વધાર્યો.
- ગોળ સફેદ કાર્ડ આશરે 74% થી 80% canvas સુધી મોટું કર્યું; પૃષ્ઠભૂમિ manifest ના `#0B2222` રંગમાં જ છે.
- લોગોનો સૌથી બહારનો ભાગ maskable safe circle (`r ≤ 40%`) ની અંદર છે. Icon artwork માં અલગથી `Ansar Yuva Mandal - Modasa` લખાણ ઉમેર્યું નથી. Manifest નું app name તથા સામાન્ય `any` icons બદલ્યાં નથી.
- Cache `v1.2.192-maskable-logo-max-1`, app version/code pins, site mirror અને CSP hashes અપડેટ.

## ફોન પર

Android/WebAPK splash icon અને તેનું masking ફોન નક્કી કરે છે; preview એ જ 76.4% viewport simulation બતાવે છે, વાસ્તવિક કદ/કાપ ઉપકરણ પ્રમાણે થોડું બદલાઈ શકે. WebAPK માં icon install સમયે bake થાય છે, એટલે update deploy થયા પછી પણ app uninstall કરીને Samsung Internet માંથી ફરી install કરવી પડશે.

## ટેસ્ટ

`npm test` · `npm run test:boot`

`SPLASH-SYSTEM-LOGO-LARGER-V1.2.192-GU.png` — હાલનો splash, મોટો-logo simulation અને નવું maskable source.