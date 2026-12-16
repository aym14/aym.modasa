# v1.2.194 — લોગો પહેલાં, પછી એનિમેટેડ એપ સ્પ્લેશ; ઇન્સ્ટોલ નામ પાછું

## શું બદલાયું

- PWA manifestમાં `name` અને `short_name` હવે `Ansar Yuva Mandal - Modasa` છે. ઇન્સ્ટોલ વખતે હોમ-સ્ક્રીન આઇકન નીચે નામ આવવા માટે.
- ફોનનો સિસ્ટમ સ્પ્લેશ પહેલો આવે છે; તેમાં maskable આઇકનનો જ લોગો છે અને આઇકન આર્ટવર્કમાં કોઈ લખાણ નથી.
- એપની અંદરના boot splashમાં એ જ લોગો પહેલા મોટો દેખાય છે, પછી 1.2 સેકન્ડમાં ધીમે તેના સામાન્ય કદે નાનો થાય છે. પછી એપનું નામ, `SMART LEDGER` અને loading dots ક્રમે દેખાય છે.
- Boot splash ઓછામાં ઓછા 2 સેકન્ડ રહે છે જેથી ટ્રાન્ઝિશન જોઈ શકાય; પાનું તૈયાર થયા પછી તે બંધ થાય છે. Reduced-motion સેટિંગવાળા ફોનમાં બિનજરૂરી animation ટાળાય છે.
- Maskable icon માટે નવા versioned URL અને service-worker cache versionથી ફરી ઇન્સ્ટોલ કરતી વખતે જૂની icon cache ટાળવાનો પ્રયાસ થાય છે.

## પ્લેટફોર્મ મર્યાદા

સિસ્ટમ સ્પ્લેશ Android/Samsung બતાવે છે, અને બીજો boot splash એપ બતાવે છે. બંને વચ્ચે native Android animationને વેબ એપ નિયંત્રિત કરી શકતી નથી; તેથી સરખો લોગો, રંગ અને તરત શરૂ થતું shrink animation દૃષ્ટિએ મેળ પાડે છે, પરંતુ બંને સ્ક્રીન વચ્ચે એક જ સતત morphની ખાતરી નથી. ફોનનું firmware જો app label native splash પર ઉમેરે તો તેને PWA manifestથી સંપૂર્ણપણે બંધ કરી શકાતું નથી.

## ટેસ્ટ

`npm test` · `npm run test:boot` · CSP hash check
