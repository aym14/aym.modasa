# v1.2.195 — splash ફરી v1.2.186 પ્રમાણે

- પછીના splash પ્રયોગાત્મક ફેરફારો દૂર કરીને જૂનું gradient, ગોળ સફેદ card, pop-in, SMART LEDGER અને dots પુનઃસ્થાપિત કર્યાં.
- v1.2.186નું મૂળ built-in splash logo artwork અને 192/512/maskable icon assets પાછાં મૂક્યાં.
- System theme/background `#0B2222`, manifest `name` `Ansar Yuva Mandal - Modasa`, અને `short_name` `AYM Ledger` પણ v1.2.186 જેવા.
- જૂનું 80/120ms splash hide timing પાછું રાખ્યું. માત્ર update પહોંચે એ માટે version/cache `1.2.195` છે; release downgrade નથી.

Android/Samsung native splashને OS નિયંત્રિત કરે છે; install થયેલી PWAમાં પહેલાનું icon cache રહે તો ફરી install કરવું પડી શકે.

## ટેસ્ટ

`npm test` · `npm run test:boot` · CSP hash check
