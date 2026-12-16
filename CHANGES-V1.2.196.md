# v1.2.196 — system splashનો લોગો મોટો

- માત્ર manifestના `maskable` splash artworkને આશરે 18% મોટું કર્યું; લોગો central safe circleની અંદર રહે એ માટે bounding radius 190px/512 રાખ્યો (80% safe-circle radius આશરે 205px).
- `#0B2222` પૃષ્ઠભૂમિ અને ગોળ સફેદ card જાળવ્યાં; icon artમાં લખાણ નથી. નવા અનન્ય URL `icons/app-icon-maskable-512-v196.png`થી જૂના cached path પર આધાર ઓછો થાય.
- સામાન્ય 192/512 launcher icons, in-app boot splash અને તેની animation/CSS અસ્પર્શિત.
- Native Android/Samsung splash OS install metadata પરથી બને છે; ચોક્કસ કદ/mask ઉપકરણ પ્રમાણે બદલાઈ શકે અને નવી installed copy માટે ફરી install કરવી પડી શકે.

## ટેસ્ટ

`npm test` · `npm run test:boot` · CSP hash check
