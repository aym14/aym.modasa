# v1.2.193 — Samsung splash માટે નવી icon URL અને ખાલી label

## v1.2.192 પછીનો ફોન ટેસ્ટ

ફોનમાં Settings → Appsમાંથી app દૂર કરીને ફરી install કર્યા પછી પણ `v1.2.192` app ખુલતી હતી, પરંતુ splashમાં જૂનો નાનો icon અને `Ansar Yuva Mandal - Modasa` નામ દેખાતું હતું. એટલે માત્ર app page અપડેટ થવાથી system splash asset બદલાતો નથી.

## આ સુધારો

- એ જ મોટો safe-zone maskable artwork હવે નવા અનન્ય URL `icons/app-icon-maskable-512-v193.png` પરથી મળે છે. Manifest તથા app-shell cache નવા path પર છે, જેથી Samsungની install/mint પ્રક્રિયા જૂના image URLનો cached જવાબ વાપરે નહીં.
- Manifestના `name` અને `short_name` બંને zero-width label છે, જેથી WebAPK splashમાં સંપૂર્ણ નામની visible line ન આવે. **Home-screen app label પણ ખાલી દેખાઈ શકે છે** — વપરાશકર્તાએ એ વિકલ્પ પસંદ કર્યો છે.
- સામાન્ય `any` icons તથા appની અંદરની branding યથાવત્ છે; ફક્ત WebAPK/launcher display label ખાલી કરવામાં આવ્યો છે.
- App/cache pins `v1.2.193` પર bump; site mirrors અને CSP hashes પુનઃબનાવ્યાં.

## ફોન પર ફરી ચકાસવું

Deployment પછી Settings → Appsમાંથી અગાઉની app દૂર કરો, પછી Samsung Internetમાં સાઇટ ખોલીને ફરી install કરો. System splash WebAPKમાં bake થાય છે; નવા URL પછી પણ ચોક્કસ Samsung firmware કેવી રીતે mask કરે તે વાસ્તવિક device testથી જ પુષ્ટિ થશે.

## ટેસ્ટ

`npm test` · `npm run test:boot`
