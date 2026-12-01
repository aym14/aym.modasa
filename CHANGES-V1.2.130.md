# v1.2.130 — સમીક્ષાના દરેક મુદ્દાનું પરિણામ, અને `eval` નો અંત

આ ફાઇલ `known-limitations.md` થી અલગ છે: એ શું **બાકી** છે એ કહે છે, આ શું **થયું** એ કહે છે.
દરેક ફેરફારની સાથે એ ચકાસતો ટેસ્ટ પણ લખાયો છે, જેથી એ જ ભૂલ ફરી ન થાય.

`npm test` → **બધા ચેક પાસ** (`eval` માટે ૬ નવા, `npm test` ના ૧૬ સ્વીટમાં). `tools/login-boot-probe.cjs site` → પાસ.

---

## ૧. પાર્ટી અરજીમાં મેમ્બરશિપ-ચેક પાછો  ·  **સૌથી અગત્યનું**

| | |
| --- | --- |
| **સમસ્યા** | `202611280004` માં `aym_submit_party_request` ની સક્રિય-સભ્યપદ ચકાસણી દૂર થઈ ગઈ હતી. ફક્ત "આ ઈમેલનો projection row છે" એટલું જ બાકી રહ્યું — જ્યારે એ જ ફાઇલનું બીજું ફંક્શન પૂરો membership check કરતું હતું. |
| **અસર** | એડમિને નિષ્ક્રિય કરેલી પાર્ટી પણ નવી અરજી મોકલી શકતી હતી. |
| **ઉકેલ** | નવી migration: `202611300001_aym_party_request_membership_guard.sql` — ઈમેલ **અને** projection row **અને** સક્રિય `party` membership, ત્રણેય જરૂરી. |
| **ટેસ્ટ** | `tools/sql-authorization.test.cjs` (CI માં, ૬ ચેક) + `supabase/tests/party-authorization.sql` (SQL Editor માં, ૫ કેસ — membership નથી, નિષ્ક્રિય, ખોટો party_ref, સાચો રસ્તો, લાંબો સંદેશ). |

## ૨. મોબાઇલ નંબર નાખીને ખાનગી માહિતી લીક  ·  **સૌથી અગત્યનું**

| | |
| --- | --- |
| **સમસ્યા** | `verify_mobile` લોગિન વગર, OTP પહેલાં, નામ + પિતાનું નામ + **સરનામું + વ્યવસાય + ઈમેલ** પૂરું આપતું હતું. |
| **અસર** | નંબર ફેરવીને આખા મંડળની અંગત માહિતી એકઠી કરી શકાય. |
| **ઉકેલ** | `supabase/functions/_shared/mask.ts` — OTP પહેલાં ફક્ત `Rameshbhai P.` / `r***@gmail.com`; સરનામું અને વ્યવસાય ખાલી. પૂરી વિગત OTP ચકાસાયા પછી. એ જ નિયમ સેલ્ફ-હોસ્ટેડ સર્વરમાં પણ. ક્લાયન્ટ હવે mask ને placeholder તરીકે બતાવે, કદી input તરીકે સેવ ન કરે. |
| **ટેસ્ટ** | `tools/edge-functions.test.mjs` (માસ્ક, સરનામું ક્યાંય નહીં, પૂરો ઈમેલ ક્યાંય નહીં), `tools/server.test.mjs`, અને `tools/security-headers.test.cjs` (બંને અમલ સરખા છે એની ખાતરી). |

## ૩ + ૪. IP-આધારિત દર-મર્યાદા છેતરાતી હતી

| | |
| --- | --- |
| **સમસ્યા** | `clientIp()` `x-forwarded-for` ની **પહેલી** એન્ટ્રી વાંચતું — જે ક્લાયન્ટ પોતે લખે છે. |
| **અસર** | દર વખતે નવું હેડર નાખીને પાસવર્ડ/OTP મર્યાદા ટાળી શકાય; અને હેડર કાઢી નાખો તો બધા `unknown` માં ભેગા થઈ એક વ્યક્તિ બીજા બધાને બ્લોક કરી શકે. |
| **ઉકેલ** | છેલ્લો hop (આપણો પ્રોક્સી જે ઉમેરે), નહીં તો socket address, નહીં તો ખાલી string → એક જ shared bucket (`ipKey()`). એકાઉન્ટ-આધારિત મર્યાદા મુખ્ય, IP વધારાની. |
| **ટેસ્ટ** | `tools/security-headers.test.cjs` — `[0]` ક્યાંય નથી, અને `clientIp` છેલ્લો hop વાપરે છે. |

## ૫. સેલ્ફ-હોસ્ટેડ સર્વરમાં CSRF/CORS

| | |
| --- | --- |
| **સમસ્યા** | `ALLOWED_ORIGINS` ખાલી હોય ત્યારે કોઈ પણ origin પાછું reflect થતું (`Allow-Credentials: true` સાથે), અને એ જ cross-site વિનંતી પર કૂકી `SameSite=None` થઈ જતી. |
| **ઉકેલ** | હવે ફક્ત same-origin અથવા allow-list માંનું origin. બીજા બધા માટે `Access-Control-Allow-Origin` નથી. ઉપર `Sec-Fetch-Site` આધારિત CSRF ચેક, અને કૂકી ફક્ત allow-listed cross-site માટે `None`. |
| **ટેસ્ટ** | `tools/server.test.mjs` — cross-site લખાણ 403, same-origin ચાલે, unlisted origin reflect ન થાય, Origin વગરની વિનંતી ચાલે. |

## ૬. `push-send` ચૂપચાપ anon key પર ઉતરતું

**ઉકેલ:** ફક્ત `secretKey()`. ન હોય તો સ્પષ્ટ `501` + થોડું `hint`. (બાકીના પાંચ function માં ક્રમ ઊંધો હતો — હવે સર્વે એક જ helper.) **ટેસ્ટ:** anon key હોય તો પણ 501.

## ૭. Push મોકલતી વખતે redirect follow થતું

**સમસ્યા:** `isPublicPushEndpoint()` metadata IP રોકે, પણ `fetch` 302 follow કરી બીજી વિનંતી કરે. **ઉકેલ:** `redirect: 'manual'`; 3xx = નિષ્ફળ delivery. **ટેસ્ટ:** `redirect: 'manual'` પસાર થાય છે એ ચકાસાય છે.

## ૮. છ Edge Functions માં નકલ + ડ્રિફ્ટ

**ઉકેલ:** `supabase/functions/_shared/http.ts` (+ `mask.ts`) — `json`, `corsFor`, `envKey`, `secretKey`, `publishableKey`, `clientIp`, `ipKey`, `createLimiter`, `serve`. `party-bootstrap` (એકમાત્ર જેમાં મર્યાદા નહોતી) માં થ્રોટલ ઉમેરાયો. **ટેસ્ટ:** કોઈ function પોતાની નકલ રાખે તો fail.

## ૯. SQL માટે ઓટોમેટિક ટેસ્ટ નહોતા

**ઉકેલ:** `tools/sql-authorization.test.cjs` — CI માં ચાલે (નવી સૌથી છેલ્લી વ્યાખ્યા membership ચકાસે છે? બે જોડિયા ફંક્શન સહેમત છે? બ્રાઉઝરથી કૉલ થતું દરેક `SECURITY DEFINER` ફંક્શન caller ને ઓળખે છે?). + `supabase/tests/party-authorization.sql`.

## ૧૦. દસ્તાવેજ ડ્રિફ્ટ

`README-GU-DEPLOY.md` v1.2.84 → v1.2.129. `GITHUB-LIVE-GU.md` હવે `npm test` કહે છે. `CODE-AUDIT-GU.md` હવે ચેન્જલોગ છે એવું સ્પષ્ટ. `README.md` માં **અંગ્રેજી ડેવલપર માર્ગદર્શિકા** (લેઆઉટ, ટેસ્ટ, લોકલ રન, ડિપ્લોય, secrets). વર્ઝન હવે ચાર જગ્યાએ સરખું છે અને ટેસ્ટ પકડે છે.

## ૧૧. બે નકલ / એક મોટી ફાઇલ

પૂરું બંધ કરવું મોટું પુનર્રચનાનું કામ છે — `known-limitations.md` માં #૫ અને #૬ તરીકે નોંધ્યું, દિશા સાથે. એ દરમિયાન સુરક્ષા ટેસ્ટ (`copy-hygiene`) નકલ સરખી રાખે છે.

## ૧૨. CSP — અને `eval` દૂર

**`eval` ગયું.** બે Party બ્લોક (PartyLink, PartyOnboard) મુખ્ય સ્ક્રિપ્ટના `let` સુધી પહોંચવા
`new Function(…eval…)` વાપરતા હતા — એ જ `'unsafe-eval'` માંગતું, અને એ જ ખોટું નામ આપો તો ફંક્શન પણ
બદલી નાખતું (`SET('showToast', …)` ચૂપચાપ toast કાઢી નાખે). હવે મુખ્ય સ્ક્રિપ્ટમાં **`window.LedgerRuntime`**
છે: વાંચવાની યાદી (`READERS`) અને લખવાની યાદી (`WRITERS`) સ્પષ્ટ, અને ફંક્શન કદી લખાય નહીં. બંને બ્લોકના
`G()`/`SET()` હવે એ જ bridge પર જાય છે — એટલે કોઈ કૉલ-સાઇટ ખસેડવી ન પડી.

એ દરમિયાન એક છુપો બગ પકડાયો: `applyPartyProjection()` માં `['…','customModules'].forEach(…SET(k,…))`
છે; bridge ની યાદીમાં `customModules` ચૂકી જવાય તો Party ફોન પર વિભાગો ચૂપચાપ ગાયબ થાય, કોઈ error વગર.
એટલે `tools/runtime-bridge.test.cjs` (૬ ચેક, `npm test` માં) — જે `SET(k, …)` જેવી **ડાયનેમિક કી** પણ
ચકાસે છે, જે સાદો grep ચૂકી જાય.

CSP હજી લગાવી શકાતી નથી, પણ હવે **ત્રણ** બ્લોકર બાકી છે (ચાર નહીં): `site/csp-policy.json` માં
`eval-via-new-function` `resolved` વિભાગમાં ગયું, અને બાકીના બે બ્લોકરના આંકડા સાચા કર્યા — ૪૦૩ ઇનલાઇન
હેન્ડલર (૫૯ ચાલતા ઇનલાઇન સ્ક્રિપ્ટ, ૫૪ અલગ hash જોઈએ). `tools/security-headers.test.cjs` હવે **બંને દિશા**
પકડે: લેજરમાં બ્લોકર છે પણ કોડમાં નથી → fail; `resolved` છે પણ કોડમાં પાછું આવ્યું → fail.

## ૧૨ક. CSP બ્લોકર #૧ — origin યાદી (પૂરું)

`site/csp-policy.json` માં હવે **દરેક** origin છે જે પેજ સંપર્ક કરી શકે, ને એ બે યાદીમાં છૂટું છે:
`origins` (policy પસાર કરશે) અને `_fallback_only_do_not_allow` (self-repair ના CDN રસ્તા, જે policy
જાણી જોઈને પસાર **નથી** કરતી).

બે માપે આ યાદી બદલી:

* **ફોન્ટ માટે કોઈ origin નહીં.** બધા ૧૧ `@font-face` નિયમોમાં ફોન્ટ `data:` URI તરીકે ફાઇલમાં જ છે —
  એટલે `font-src` ખાલી. જૂની યોજનામાં `font-src https://cdnjs.cloudflare.com` હતું, જે આ પેજ ક્યારેય
  વાપરતું જ નથી.
* **`script-src 'self'` પૂરતું છે.** jsPDF, html2canvas ને qrcode-generator ફાઇલમાં જ છે — બહારની
  લિંક વગર પણ ત્રણેય ઉપલબ્ધ છે (jsdom થી માપ્યું). jsDelivr ને પસાર કરવો એટલે ઇન્જેક્ટ થયેલી કોઈ પણ
  સ્ટ્રિંગને ત્રીજા પક્ષનો કોડ ચલાવવા દેવો — એ CSP નો હેતુ જ મારી નાખે. એટલે jsDelivr policy માં નથી.

**એની કિંમત ચૂકવી:** સ્થાનિક આઇકોન-ફોન્ટ ક્યારેક ન મળે તો self-repair ની બહારની લિંક હવે બ્લોક થશે.
પહેલાં એ **ચૂપચાપ** નિષ્ફળ જતી હતી — આઇકોન ગાયબ, કારણ દેખાય નહીં. હવે દરેક બહારના પ્રયત્ન પર
error પકડાય છે ને એક વાર દેખાય એવું, બંધ કરી શકાય એવું બેનર આવે છે ("આઇકોન દેખાતા નથી… હિસાબ, PDF ને QR
એમ જ ચાલશે"). બંધ કરો તો યાદ રહે; `aym:reset-asset-warning` થી ફરી ચેતાવી શકાય.

બેનર અને એના લોગ સંદેશા એપની ભાષા પસંદગી પ્રમાણે બદલાય છે (ગુજરાતી / English / हिंदी) —
અંગ્રેજી મોડમાં ગુજરાતી લખાણ ન દેખાય. અંગ્રેજી-બાકી લખાણનો રૅચેટ ૧૫૦ થી **૧૪૭** થયો (ઘટ્યો, વધ્યો નહીં).

એક નવી મર્યાદા નોંધાઈ: કસ્ટમ SMS ગેટવેનું URL વપરાશકર્તા જાતે નાખે છે, એટલે એને સ્થિર `connect-src`
યાદીમાં મૂકી જ ન શકાય (`known-limitations.md` #૧૧).

**બે નવી ટેસ્ટ:** `tools/csp-origins.test.cjs` (૬ ચેક, `npm test` માં) — કોડમાંનું દરેક origin યાદીમાં
હોવું જોઈએ, યાદીમાંનું દરેક origin કોડમાં વપરાતું હોવું જોઈએ, એક પણ બંને યાદીમાં ન હોય, ને કોઈ
`@font-face` બહારથી ફોન્ટ ન લાવે. `tools/asset-fallback.test.cjs` (૩ ચેક, `npm run test:boot` માં) —
અસલી પેજમાં બ્લોક થયેલી stylesheet ઘટાડીને બેનરનું આખું જીવન-ચક્ર ચકાસે.

## ૧૨ખ. CSP બ્લોકર #૨ — ઇનલાઇન સ્ક્રિપ્ટ (પૂરું) + policy લાગુ

**પહેલી વાર policy ખરેખર લાગી.** `site/index.html` ના `<head>` નું પહેલું element હવે
`<meta http-equiv="Content-Security-Policy">` છે, ને `server/index.mjs` એ જ policy ને સાચા
response header તરીકે મોકલે છે (header meta કરતાં મજબૂત — પાના પરનું કંઈ એને બદલી ન શકે).

આ પગલું જાણી જોઈને **જેટલું પર્મિસિવ છે એટલું જ** રાખ્યું, એટલે એના કારણે કંઈ તૂટે નહીં; ફાયદો એ
કે બ્રાઉઝર હવે દરેક એવી વસ્તુનો રિપોર્ટ કરે જે policy ની બહાર જાય. `object-src 'none'`,
`base-uri 'self'` ને `form-action 'self'` આજથી જ લાગુ છે.

**બંડલ નહીં, hash.** ૫૪ ઇનલાઇન બ્લોકમાંથી દરેકનો sha256 — કુલ ૨.૯ KB. `npm run csp:hashes`
એ યાદી ફરી લખે. બંડલ કેમ નહીં: એપ `site/index.html` ને **ડિસ્ક પરથી સીધી ખોલીને** પણ ચાલવી જોઈએ,
ને એ ૫૪ બ્લોક એક જ લેક്സિકલ સ્કોપ વાપરે છે (બ્લોક #૯ માં જ `LedgerFeatures`, `S`, `D`, `load`,
`save`, `entries` … બધું છે) — બંડલ કરવાથી એ સ્કોપના નિયમો ફરી સાબિત કરવા પડે.

**ચાર નવી ટેસ્ટ** (`npm test`/`npm run test:boot` માં):

| ટેસ્ટ | ચેક | શું પકડે |
|---|---|---|
| `csp-hashes.test.cjs` | ૫ | બ્લોક બદલાય ને hash જૂનો રહે · વધારાનું hash · ક્રમ બગડે |
| `csp-policy.test.cjs` | ૬ | meta પહેલી જગ્યાએ ન હોય · directive ખૂટે · header ને meta અલગ પડે · hash + `'unsafe-inline'` ભેગા |
| `csp-runtime.test.cjs` | ૮ | CSP પછી પાનું ખૂલે છે? bridge/i18n/ચેતવણી બન્યાં? ગતિશીલ ઇનલાઇન સ્ક્રિપ્ટ? |

દરેક ટેસ્ટ "ખરેખર પકડે છે" એ જાણી જોઈને ભૂલ નાખીને સાબિત કર્યું (એક અક્ષર બદલવો, meta ને નીચે
ખસેડવો, header બદલવો, ખોટું hash ઉમેરવું, `track()` કાઢી નાખવું).

એ દરમિયાન પોતાની જ બે ભૂલ પકડાઈ: (૧) CSP meta નું `content="…"` માં `'self'` હોવાથી સાદો regex
લખાણ કાપી નાખતો, એટલે ટેસ્ટ જ ખોટું કહેતો; (૨) `security-headers.test.cjs` માં `(p) => …` લખવાથી
એ ફાઇલનો `path` module ઢંકાઈ ગયો હતો (એ ફાઇલમાં `'use strict'` નથી).

## ૧૨ગ. CSP બ્લોકર #૩ — ૪૦૩ ઇનલાઇન હેન્ડલર, અને હવે policy **સ્ટ્રિક્ટ** છે

| | |
| --- | --- |
| **સમસ્યા** | પાનામાં ૪૦૩ જગ્યાએ `onclick="…"` જેવા inline handler હતા. એ ચલાવવા `script-src 'unsafe-inline'` જોઈએ — ને એનો અર્થ થાય "ઇન્જેક્ટ થયેલી કોઈ પણ સ્ટ્રિંગ ચાલશે". એટલે CSP હાજર હોવા છતાં એ ખરું જોખમ ઢાંકતું ન હતું. |
| **અસર** | લેજરમાં સભ્યનાં નામ, સરનામાં, મોબાઇલ નંબર ને લોન બાકી છે — એ જ પાનું એનું એક માત્ર દરવાજો છે. `unsafe-inline` સાથે એ દરવાજો ખુલ્લો રહેતો. |
| **ઉકેલ** | દરેક handler હવે એક ટેબલમાં **સાચું function** છે (`AYM_HANDLERS`), ને markup પર ફક્ત એક આઈડી: `data-aym-click="9f1c2ab3"`. `document` પર દરેક event માટે એક જ listener બેસે છે. |
| **કોડ બદલવો પડ્યો?** | નહીં. રનટાઇમ inline handler જેટલી જ શક્તિ આપે છે: `this` = element, પહેલો પરિમાણ = ખરો event, `return false` = default રોકાય. |
| **અઘરો ભાગ** | ૬૦ handler JS template literal ની અંદર હતા — `onclick="deleteLoanTerm(${i})"`. એ આંકડો રેન્ડર વખતે બને, એટલે ટેબલમાં સ્થિર function ન રહી શકે. દલીલ હવે element પર જાય છે: `data-aym-args="${encodeURIComponent(JSON.stringify([i]))}"`, ને ટેબલમાં એક જ સ્થિર function રહે છે. |
| **JSON કેમ** | `${i}` number હતું ને `${!active}` boolean. ફક્ત સ્ટ્રિંગ પસાર કરીએ તો `"false"` સત્ય ગણાય ને નિયમ ચૂપચાપ ઊંધો થઈ જાય. JSON બધા પ્રકાર એ જ રીતે લઈ જાય છે. |
| **સલામતી** | `data-aym-args` ક્યારેય ચાલતું નથી — ફક્ત `JSON.parse` થાય છે ને ફંક્શનને દલીલ તરીકે જાય છે. inline handler માં એ જ લખાણ **કોડ** બની જતું હતું; એ જ ખરો ફરક. |
| **રનટાઇમમાં eval?** | નહીં. ટેબલમાં સાચાં functions છે જે બ્રાઉઝર પોતે પાર્સ કરે છે — એટલે `'unsafe-eval'` પણ જરૂરી નથી. |
| **ટેસ્ટ** | `tools/csp-handlers.test.cjs` (૮ ચેક): એક પણ inline handler બાકી નથી · દરેક `data-aym` આઈડી ટેબલમાં છે · ટેબલમાં અનાથ એન્ટ્રી નથી · દરેક આઈડી ફરી hash કરીને મેળ ખાય છે · દલીલો સાચી રચનામાં છે · રનટાઇમમાં eval નથી · રનટાઇમ CSP meta પછી તરત છે · દરેક body માન્ય JS છે. |
| **જનરેટર** | `tools/csp-handlers-migrate.cjs` — `node tools/csp-handlers-migrate.cjs [file] [--dry]`. જૂની ફાઇલ પર ચલાવો એટલે ટેબલ ફરી બને; રનટાઇમ પણ એ જ ટૂલ લખે છે, એટલે ટેબલ ને listener કદી અલગ પડે નહીં. |

**હવે લાગુ થયેલી policy:**

```
default-src 'self';
script-src  'self' <૫૫ sha256 hash>          ← 'unsafe-inline' નહીં, 'unsafe-eval' નહીં
style-src   'self' 'unsafe-inline';          ← ફક્ત આ એક બાકી (runtime style= attributes)
img-src     'self' data: blob:;
font-src    'self' data:;
connect-src 'self' https:;                    ← Admin-લખેલ SMS gateway / server URL માટે
object-src 'none'; base-uri 'self'; form-action 'self'
```

**બે ભૂલો જે રસ્તામાં પકડાઈ** (બંને એટલે જ ટેસ્ટ લખાયા):

* `<!-- CSP … inline <script> … -->` — ટિપ્પણીમાં `<script>` શબ્દ હોવાથી HTML પાર્સરે એને **સાચી સ્ક્રિપ્ટ** ગણી ને એનું લખાણ JS તરીકે પાર્સ કરવા ગયું. શબ્દ બદલ્યો; `tools/healthcheck.cjs` હવે દરેક બ્લોક ચલાવીને પકડે છે.
* hash ગણતરી CRLF પર ખોટી પડતી — બ્રાઉઝર CRLF/CR ને LF બનાવે છે. `tools/csp-hashes.cjs` હવે એ જ સામાન્યીકરણ કરે છે, એટલે ફાઇલ ગમે તે newline સાથે સેવ થાય તો પણ hash સાચો રહે.

## ૧૩ + ૧૪ + ૧૫. નાના મુદ્દા

* પ્રોફાઇલ સેવમાં audit/version — `known-limitations.md` #૭ સાથે જોડ્યું.
* ઓર્ફન Auth users — `known-limitations.md` #૭ (cleanup જોબની જરૂર).
* `CODE-AUDIT-GU.md` → `known-limitations.md` ટેબલ (દરેક મર્યાદા, ઉકેલ, owner, તારીખ).

## બાકીના નાના સુધારા

* `package-lock.json` ઉમેર્યું; `jsdom` હવે `devDependencies` માં (CI માં `npm install`).
* `supabase/setup_admin_cloud_sync.sql` માંથી ખરો admin ઈમેલ કાઢી placeholder.
* `supabase/config.toml` — દરેક `verify_jwt = false` નું કારણ લખ્યું.
* `.gitignore` — ટેસ્ટની temp ફાઇલો.
* `tools/lib/load-edge-function.mjs` — એક જ loader, જે `_shared/` imports સાથે કામ કરે (બંને ટેસ્ટ ફાઇલો એ વાપરે છે).

---

## ડિપ્લોય કરતી વખતે

```bash
# 1. નવી migration લાગુ કરો (Supabase SQL Editor અથવા CLI)
supabase/migrations/202611300001_aym_party_request_membership_guard.sql

# 2. બધા બદલાયેલા functions ફરી deploy કરો (એક એક)
for f in entry-sms party-bootstrap party-mobile-email-otp \
         party-mobile-registration party-password-auth push-send; do
  supabase functions deploy "$f"
done

# 3. પછી સાઇટ (main પર push)
git push origin main
```

`_shared/` ડિરેક્ટરી અલગ function નથી — deploy કરવાની નથી, દરેક function સાથે bundle થાય છે.
