# AYM Smart Ledger — Supabase મુખ્ય Sync

Supabaseમાં organization-scoped ledger snapshot રાખવામાં આવે છે. આ full-ledger snapshot ફક્ત સક્રિય `admin` membership ધરાવતા Supabase Auth વપરાશકર્તા વાંચી/લખી શકે છે. Party login/OTP અલગ રહે છે. Browserમાં ફક્ત Publishable key વાપરો; Secret અથવા service-role key ક્યારેય ન મૂકો.

> **સેટઅપ પૂરો કર્યા પછી:** બ્રાઉઝર/ફોનમાંથી થતી ચકાસણી માટે `GOLIVE-CHECKLIST-GU.md` (repo root) અનુસરો — ડિપ્લોય પછી ખરેખર કઈ વસ્તુ ચકાસવી, શું દેખાવું જોઈએ અને ભૂલ આવે તો શું કરવું એ ત્યાં પગલાવાર છે.

## Supabase project તૈયાર કરો

1. `migrations/`ની બધી SQL ફાઇલો નામના ક્રમમાં લાગુ કરો. Supabase CLIથી `supabase db push` અથવા Dashboard → SQL Editor વાપરો. નવી migrationમાં inviteની અવધિ 7 દિવસ છે; પહેલેથી વહેંચાયેલી invite links migrationથી આપમેળે રદ થતી નથી.
2. Dashboard → Authentication → Usersમાં Admin માટે email user બનાવો/પસંદ કરો. આ app password sign-in નથી કરતી; OTP મોકલવા પહેલાં Auth user હોવો જરૂરી છે. Project signup બંધ હોય તો Dashboardમાંથી user બનાવો, public signup ચાલુ ન કરો.
3. Admin membership ગોઠવવા માટે `setup_admin_cloud_sync.sql` વાપરો. તેમાં screenshotના Admin email અને organization name આપેલા છે; તમારી ગોઠવણી અલગ હોય તો ચલાવતા પહેલાં બંને બદલો. Query confirmed Auth user ચકાસે છે, organization ન હોય તો બનાવે છે, Admin membership idempotently upsert કરે છે અને અંતે પરિણામ બતાવે છે. `seed.example.sql` ફક્ત placeholder template છે; placeholder values ચલાવશો નહીં. `role` `admin` અને `is_active` true હોવું જોઈએ. OTP email એ જ Auth userના email સાથે મેળ ખાતું હોવું જોઈએ.
4. `site/licensing-config.json`માં project URL અને Publishable key જ રાખો. આ key browserમાં વાપરવા માટે છે; database policies સક્રિય રાખો.

## એપમાં જોડો

1. Settings → Cloud Sync → **Supabase મુખ્ય** ખોલો.
2. Project URL અને Publishable key ચકાસો; Organization UUID ખાલી રાખો (એક જ સક્રિય organization હોય તો auto-fill થશે), Admin email નાખીને **ઇમેલ OTP મોકલો** દબાવો. Supabase Auth accountમાં આવેલ 6 અંકનો કોડ દાખલ કરીને ચકાસો. Password અથવા OTP સેવ થતો નથી; access/refresh session ફક્ત આ browserમાં રહે છે.
3. **કનેક્શન તપાસો** દબાવી Admin membership અને snapshot table ચકાસો.
4. પહેલા **મોકલો** દબાવી હાલના Ledgerનો પ્રથમ snapshot બનાવો. ત્યાર પછી જ Auto Sync ચાલુ કરો.
5. અન્ય વિશ્વાસપાત્ર Admin device પર પણ તેની પોતાની Supabase Auth sessionથી Sign in કરો. Join QR config આપી શકે છે, પરંતુ તેમાં Supabase password/session નથી.

દરેક sync પહેલાં local અને cloud records merge થાય છે. Supabase policy full Ledger snapshotને Admin role સુધી મર્યાદિત રાખે છે; Party accountને આ table access મળતો નથી. Party નોંધાયેલા ઈમેલ અને Party passwordથી sign-in કરે છે. પહેલી વાર password બનાવવા અથવા ભૂલેલો password બદલવા નોંધાયેલ mobileથી Party record ઓળખીને તેના email પર આવેલ OTP verify કરવો પડે છે. આ Party Auth user માટે અલગ internal identity બને છે; Adminનું email/password અસ્પર્શિત રહે છે. જરૂરી Edge Functions deploy કરવા: `supabase functions deploy party-bootstrap party-mobile-email-otp party-mobile-registration party-registration-gc party-password-auth admin-password-auth ledger-purge entry-sms push-send` (`push-send` ફક્ત ફોન સૂચના માટે જોઈએ; `ledger-purge` ફક્ત ડિલીટ કરેલી પાર્ટીની સફાઈ માટે). `party-registration-gc` provisional email-verification usersની સુરક્ષિત સફાઈ માટે છે. તેને deploy કરતાં પહેલાં migration `202612090001_aym_party_registration_gc_cursor.sql` લાગુ કરો; private cursor table દર runનું આગળનું Auth page સાચવે છે, જેથી 5,000થી વધુ users હોય તો પણ scans આગળ વધે. `.github/workflows/party-registration-gc.yml` દરરોજ 02:30 UTCએ function endpoint `/functions/v1/party-registration-gc` પર `POST` કરે છે; તે ચલાવવા GitHub repositoryના Actions secretsમાં `SUPABASE_PROJECT_URL` અને `SUPABASE_SERVICE_ROLE_KEY` ઉમેરો. Workflow ફક્ત `main` branch પર ચાલે છે. service-role key secret storageમાં જ રાખો; તેને browser અથવા repositoryમાં ન મૂકો. Worker 24 કલાકથી જૂના, ક્યારેય sign-in ન કરેલા અને કોઈ Party account link/membership ન ધરાવતા provisional users જ કાઢે છે; lookupમાં ભૂલ થાય તો delete કરતું નથી. Function OTP setup માટે mobile પરથી Party record શોધે છે; login પછી browserને ફક્ત scoped Party data મળે છે. Party portalમાં “ઓનલાઇન ફોર્મ”થી લોન અરજી અને જામીનદાર ફેરફાર મોકલી શકાય છે. Admin loginના “પાર્ટી અરજીઓ” inboxમાં ફોર્મ જોઈને નવી/તપાસમાં/મંજૂર/નામંજૂર સ્થિતિ તથા નોંધ સાચવી શકાય છે. સામાન્ય વિનંતીઓ માટેનું inbox પણ ઉપલબ્ધ છે.

## Global Reset (કાયમી અને તમામ devices માટે)

Global Reset વાપરતાં પહેલાં `20261213164707_aym_global_ledger_reset.sql` migration લાગુ કરો. Migration પહેલાં નવી clientની સામાન્ય Supabase sync પહેલાની જેમ ચાલે છે, પરંતુ reset RPC ઉપલબ્ધ ન હોવાથી destructive action નિષ્ફળ રહેશે; productionમાં પહેલાં migration લાગુ કરીને પછી app deploy કરવી. Settings → Data → **Global Reset — બધો ડેટા કાઢો** દબાવીને Adminએ પહેલાં warning સ્વીકારવી અને પછી `RESET` લખવું પડે છે. RPC ફક્ત એ જ organizationના active Adminને મંજૂર છે અને એક transactionમાં બધા `sync_key`ના ledger snapshots, Party portal projection (snapshot cascade), Party requests/forms/counters/invites, organization-scoped Party password/auth links અને Party memberships તથા sync-beat rows કાઢે છે. Organization, active Admin memberships, Admin Supabase Auth login અને browser/app settings જળવાય છે. Cloud snapshotમાંથી display/loan settings પસંદ કરીને reset-epoch rowમાં રાખવામાં આવે છે જેથી reset પછી જોડાતાં Admin devicesને પણ તે settings મળે; Auth usersને વૈશ્વિક રીતે delete કરાતા નથી.

Reset epoch દરેક Supabase Admin read પહેલાં તપાસાય છે; Party portal પણ પોતાના scoped identityમાંથી organization જાણી ફક્ત opaque reset epoch વાંચે છે. પછીથી online થતું device પોતાની જૂની local ledger/Party projection, tombstones અને recycle bin કાઢે છે; Party session સાઇન-આઉટ થાય છે. Server trigger જૂના/offline Admin clientને stale snapshot ફરી upload કરી reset undo કરતાં અટકાવે છે; એવો client refresh/update થાય ત્યાં સુધી તેનો sync reject થશે. આ તકેદારીથી reset પહેલાં offline થયેલ device પણ પછીનો reset માને છે.

જો Supabase સાથે વૈકલ્પિક GitHub backup ચાલુ હોય તો reset પછી એ backup file પણ ખાલી ledger સાથે overwrite થાય છે. તે overwrite નિષ્ફળ જાય તો Supabase reset પહેલેથી પૂર્ણ હોઈ શકે છે—UIમાં આવેલી partial-success ભૂલ જુઓ અને GitHub backupને અલગથી સાફ/ચકાસો. આ reset GitHub સિવાયના અલગ કે જૂના external exports/backupsને શોધીને કાઢતું નથી; જરૂર હોય તો તેને અલગથી સંભાળો. Admin login/settings resetમાં ક્યારેય erase ન થાય.

## Edge Function CORS ગોઠવણી

Productionમાં Dashboard → Edge Functions → Secretsમાં `AYM_ALLOWED_ORIGINS` મૂકો (comma-separated exact origins, ઉદાહરણ `https://aym14.github.io`). તે unset હોય તો જૂની ગોઠવણી જાળવવા `*` CORS ચાલુ રહે છે, પરંતુ દરેક Edge Function responseમાં `X-AYM-CORS-Warning: AYM_ALLOWED_ORIGINS_unset` આવે છે. CORS authorizationનો વિકલ્પ નથી; functionની Auth/membership તપાસ યથાવત્ રહેવી જોઈએ.

## તરત સિંક — Realtime `beat` channel

Auto Sync અને 3.5 સેકન્ડનો peek એટલું નક્કી કરે છે કે ડેટા ક્યારે લાવવો. `aym_sync_beat` ટેબલ એ ચકાસણી હળવી કરે છે: કોઈ Admin device Ledger save કરે અથવા Party ફોર્મ/અરજી મોકલે, તો trigger એક જ પાતળી row (`organization_id`, `scope`, `sync_key`, `party_ref`, `revision`, `updated_at`) bump કરે છે. Supabase Realtime એ row બદલાઈ એ વાત જોડાયેલા device ને તરત પહોંચાડે છે — અંદર કોઈ ledger data નથી, ફક્ત id અને clock.

એ સિગ્નલ મળ્યા પછી device એ જૂના રસ્તે જ pull કરે છે (merge-pull + `updated_at` થી compare-and-swap), એટલે channel કંઈ લખતું નથી. ફાયદો એક જ છે: બીજા device નો ફેરફાર અહીં 3.5 સેકન્ડ (Auto Sync ચાલુ) કે 60 સેકન્ડ (બંધ) રાહ જોવાને બદલે તરત દેખાય, અને Party inboxની ગણતરી Home tile પર પણ એ જ સિગ્નલથી તાજી થાય.

- Settings → Cloud Sync માં **તરત સિંક** row એ channel ચાલુ/બંધ કરે છે (ફક્ત Admin session અને ફક્ત Supabase provider; બીજી જગ્યાએ row બંધ પડેલો દેખાય). એ બંધ કરો તો બધું અગાઉની જેમ poll થી ચાલે. એ switch એ જ device પરના Party portalના channel ને પણ બંધ રાખે છે (Settings એ browser storage વાંચીને બંને અડધા ભાગ નક્કી કરે છે; Party device પર Settings ન હોય તો channel ચાલુ રહે).
- Channel ખુલ્લી browser tab માટે જ છે: એપ/ટૅબ બંધ હોય ત્યારે push મળતું નથી, એટલે boot pull, visibility/focus hook અને 3.5s/60s pollની ચકાસણી ચાલુ રહે છે. WebSocket અટકે, proxy એ બંધ કરે કે token સમાપ્ત થાય તો પણ કોઈ ડેટા ખોવાતું નથી.
- `aym_sync_beat` પર SELECT ફક્ત row-level security થી મળે છે: Admin ને પોતાની organization ની rows, Party account ને પોતાના `party_ref` ની `scope='party'` row અને પોતાની organization ની `scope='ledger'` row (`202611290002` થી; એ row માં ફક્ત id અને revision છે, data નહીં). બીજા Party ની party row કે બીજી organization ની ledger row એને દેખાતી નથી. `anon` કી પાસે આ ટેબલ વાંચી શકાતું નથી, અને client પાસે INSERT/UPDATE નથી — ફક્ત trigger લખે છે.
- આ ટેબલ `supabase_realtime` publication માં જોડાય છે એ જ migration માં. Publication માં ટેબલ ન હોય તો push મળશે નહીં પણ એપ poll થી ચાલતું રહે, એટલે કોઈ ભૂલ દેખાશે નહીં.
- Party portal પણ એ જ channel વાપરે છે (`site/party-cloud.js`, v1.2.119 થી). એક Party device પોતાના `party_ref` ની row અને પોતાની organization ની `scope='ledger'` row સાંભળે છે: Admin અરજી/ફોર્મનો જવાબ આપે કે Ledger save કરે, તો સિગ્નલ મળતાં જ portal પોતાનો જૂનો read-only pull (`aym_my_party_data`) ચલાવે છે — channel કંઈ લખતું નથી, એ ફક્ત pull ક્યારે થાય એ બદલે છે. 3.5 સેકન્ડનો poll fallback તરીકે ચાલુ જ છે, એટલે WebSocket અટકે કે token સમાપ્ત થાય તો પણ જવાબ પોતાના poll પર પહોંચે જ છે.
- ફોન પોકેટમાં હોય (ટૅબ છુપાયેલી હોય) અને એવું 30 મિનિટ રહે તો Party channel પોતે જ બંધ થાય છે — free tier માં એક સાથેના WebSocket connection ની મર્યાદા હોય છે; ટૅબ પાછી દેખાય એટલે poll સાથે channel ફરી ખૂલી જાય છે.
- શું channel જોડાયેલું છે એ Party બ્રાઉઝરના Console માં `window.aymPartyPushInfo()` થી દેખાય (`state: off / waiting / opening / live / retry`, `opens`, `beats`).

## ફોન સૂચના — Web Push (`push-send` Edge Function)

ટૅબ કે એપ બંધ હોય ત્યારે પણ “કંઈક બદલાયું” એ વાત ફોન પર પહોંચાડવા માટે આ app બ્રાઉઝરનું Web Push વાપરે છે. એ ledger નું કામ કરતું નથી — ફક્ત એક પાતળી સૂચના મોકલે છે અને ટૅપ કર્યા પછી એ જ read-only pull ચાલુ કરે છે જે બીજી બધી જગ્યાએ છે.

- ચાલુ ક્યાં કરાય: Admin — Settings → Cloud Sync → **તરત સિંક** ની નીચે `ફોન સૂચના` + હિસાબ બદલાવની સૂચના; Party — `મારી અરજીઓની સ્થિતિ` card પર `ફોન સૂચના`. બંને browser ની permission prompt માંથી પસાર થાય છે, પછી service worker (`site/sw.js`) subscription બનાવીને `aym_push_subscriptions` માં `endpoint`/`p256dh`/`auth_secret` સાચવે છે (દર Auth user, દર device ની એક row; browser storage માં ફક્ત endpoint રહે છે).
- શું જાય છે: નક્કી થયેલ title અને એક વાક્ય જ — કોઈ રકમ, નામ કે નોંધ નહીં. payload `{k,t,b,g,ts}`; `g` (tag) એ જ પ્રકારની વાંચવા ન રહેલી સૂચના બદલે છે, એટલે ફોન પર 20 સૂચનાઓ જમા નથી થતી. Push service (FCM/APNS) ત્રીજું પાત્ર હોવાથી એને ખાલી એટલું જ ખબર પડે છે કે તમે જોવા જાઓ.
- કોને જાય છે એ database નક્કી કરે છે, client નહીં: `aym_push_recipients(p_kind,p_id)` (`202611290003`, `202611290004`). નવી અરજી → એ જ organization ના સક્રિય Admins જેમણે `notify_request` ચાલુ રાખ્યું છે (પોતાની device બાદ, 8 કે વધુ નિષ્ફળતા વાળી device બાદ); જવાબ → અરજી કરનાર Party ની devices (`notify_reply`); Ledger save → `notify_ledger` ચાલુ રાખનારા Admins (default બંધ). માટે function ને caller નો પોતાનો token માટે જ RPC ચલાવવો પડે — `service_role` ફક્ત નિષ્ફળਤા નોંધવા (`aym_push_failed`) માટે વપરાય છે.
- Secrets (Dashboard → Edge Functions → Secrets): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (push service આ સંપર્ક સરનામું માંગે છે, દા.ત. `https://aym14.github.io/aym.modasa/`). public key એ જ સ્ટ્રિંગ છે જે `site/push-notify.js` માં `VAPID_PUBLIC_KEY` તરીકે છપાયેલી છે — એ જાહેર રહેવા માટે જ છે. જોડી બદલવી હોય તો બંને જગ્યાએ બદલો અને દર device પર switch બંધ→ચાલુ કરો (જૂની subscription પછી 401 આપે અને બ્રાઉઝર પોતે નવી બનાવી લે). વૈકલ્પિક `AYM_ALLOWED_ORIGINS` માં સાઇટના origin આપો તો CORS એટલે જ મર્યાદિત રહે.
- Deploy કરતી વખતે `verify_jwt` **બંધ** રાખો: function પોતે `/auth/v1/user` થી caller ચકાસે છે, અને Supabase નું in-built JWT check browser ની preflight સાથે અટકાવ કરી શકે છે.
- કંઈ ન ચાલે તો શું દેખાય: `push-send` deploy ન હોય (404) કે secrets ન હોય (501) તો switch એટલું જ કહે છે અને app poll/beat થી પહેલાની જેમ ચાલે — કોઈ ડેટા ખોવાતો નથી. permission ન આપો તો switch “પરવાનગી માંગવામાં આવે છે” બતાવીને ફરી માંગે છે.
- device ભૂલી જવું: push service 404/410 આપે (unsubscribe/એપ કાઢી નાખી) તો row તરત દૂર થાય છે; 429 કે network નિષ્ફળતા ફક્ત ગણાય છે, અને 8 ગણતરી પછી `aym_push_recipients` એ row આપવાનું બંધ કરે છે — provider ના outage માં કોઈની device ચૂપચૂપ unsubscribe ન થાય એ માટે.
- બંધ કરવાનું બટન: switch બંધ = endpoint એ RPC થી દૂર. `તરત સિંક` બંધ = beat channel બંધ અને *નવી* subscription બનવાનું બંધ; પહેલેથી જોડાયેલી device પર Admin નો જવાબ તો પહોંચે જ છે, કારણ કે `send()` પોતાના mute flag નથી જોતું (એ ફક્ત બીજા device નો data ક્યારે ખેંચાય એ નક્કી કરે).
- તપાસ: `node tools/push-send.test.mjs` (hand-written aes128gcm કી schedule `http_ece` ના known-answer vector સાથે byte-for-byte મેળ ખાય છે, અને handler ના permission/fan-out rules) તથા `node tools/push-notify.test.mjs` (browser બાજુ: enable/disable, repair, payload contract, switch wiring). `supabase/migrations/202611290005_aym_push_prefs.sql` માંથી `aym_push_prefs(text)` એ client નું વાંચવાનું એકમાત્ર દર છે.

## ડિલીટ કરેલી પાર્ટીની સફાઈ (`ledger-purge` Edge Function)

એપમાં પાર્ટી ડિલીટ કરતાં એ લાઇવ લેજરમાંથી જાય છે ને `data.deleted` માં "ડિલીટ થયું" ચિહ્ન રહે છે. બાકીનું — password account, Auth user, auth link,
org member row, portal row અને બેકઅપ નકલ — Supabase માં જીવતું રહે છે; એટલે "ડિલીટ" એટલે "છુપાયેલ", "ગઈ" નહીં. `ledger-purge` એ બાકીનું કાયમ માટે કાઢે છે.

- **કોણ બોલાવી શકે:** ફક્ત સક્રિય `admin` membership ધરાવતો સાઇન-ઇન વપરાશકર્તા. Function caller નો પોતાનો token `/auth/v1/user` થી ચકાસે છે, પછી
  `aym_org_members` (`role='admin'`, `is_active=true`) નક્કી કરે છે. `verify_jwt` **બંધ** રાખો (બાકીના ફંક્શન જેમ).
- **કઈ પાર્ટી:** caller કોઈ id મોકલતો નથી. Function લાઇવ snapshot નાં `data.deleted` માં `parties:` ચિહ્ન વાંચે છે, ને જે પાર્ટી હવે **કોઈ લાઇવ snapshot માં નથી**
  એને જ કાઢે છે. લાઇવ લેજરમાં હોય એવી પાર્ટી કદી કપાતી નથી — ચિહ્ન હોવા છતાં.
- **શું કપાય:** Party login Auth user (`app_metadata.aym_party_login` કે `…@login.aym.invalid`), Party ના ઈમેલ OTP માટે બનેલો
  `account_purpose: party_email_verification` Auth user (માત્ર એ જ, અને એનું કોઈ membership ન હોય તો), પછી `aym_party_password_accounts`, `aym_party_auth_links`,
  `aym_org_members` (`role='party'`), `aym_party_portal` ની એ પાર્ટીની rows, અને `*_presync*` / `*_prezero*` નામની બેકઅપ snapshot rows.
  Auth user કપાતાં એની requests/forms/push subscriptions cascade થી જાય છે.
- **શું ન કપાય:** Admin નું Auth ખાતું, બીજી પાર્ટીનું કંઈ, અને લાઇવ લેજરનાં ચિહ્ન (ચિહ્ન રહે છે જેથી હજી સિંક ન થયેલા ડિવાઇસનો ડેટા પાછો ન આવે).
- **મર્યાદા:** ૧૫ મિનિટમાં ૧૦ વાર પ્રતિ organization, ૩૦ વાર પ્રતિ IP. ૫૦ થી વધુ પાર્ટી હોય તો `{ "confirm": true }` જોઈએ, નહીં તો
  `409 { ok:false, needs_confirm:true, parties:N }`.
- **એપ ક્યારે બોલાવે:** Settings → ડેટા → **ક્લાઉડમાંથી સાફ કરો** બટનથી (ખાતરી પછી), અને સિંક પછી આપમેળે (જ્યારે નવું ચિહ્ન દેખાય).
  Silent call માં `confirm` મોકલાતું નથી, એટલે મોટો બાકી-ભંડોળ કદી આપમેળે કપાતો નથી.
- **જવાબ:** `{ ok, backup_rows_deleted, parties_purged, auth_users_deleted, account_rows_deleted, portal_rows_deleted, auth_users_left_alone }`.
  ભૂલ પર ફક્ત `admin_required` (403), `too_many_attempts` (429), `purge_failed` (500), `function_not_configured` (500), `method_not_allowed` (405) —
  કોઈ id, ઈમેલ કે token પાછો નથી આવતો.
- **ટેસ્ટ:** `node tools/edge-functions.test.mjs` (ledger-purge section) અને `node tools/ledger-hygiene.test.cjs` (બ્રાઉઝર બાજુ).

## ઓટોમેટિક Entry SMS (`entry-sms` Edge Function)

જ્યારે સેટિંગ્સમાં **Auto SMS** ચાલુ હોય અને Admin Supabase સાથે જોડાયેલા હોય, ત્યારે નવી/સુધારેલી/ડિલીટ કરેલી એન્ટ્રીનો SMS સુરક્ષિત રીતે `entry-sms` Edge Function મારફતે મોકલાય છે (બ્રાઉઝરમાં SMS કી મૂકવાની જરૂર નથી). તેને ચાલુ કરવા Supabase Dashboard → Edge Functions → Secrets માં નીચે પૈકી કોઈ એક સેટ કરો:
- **Fast2SMS:** `FAST2SMS_API_KEY` (વૈકલ્પિક `FAST2SMS_ROUTE=q`)
- **MSG91:** `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`, `MSG91_SENDER_ID`
- **કસ્ટમ Webhook:** `AYM_SMS_WEBHOOK_URL` (વૈકલ્પિક `AYM_SMS_WEBHOOK_SECRET`)

## વૈકલ્પિક GitHub backup

1. અલગ **Private** Data Repository બનાવો અથવા GitHub tabમાંથી private repo બનાવો.
2. આ એક જ repo માટે Fine-grained Personal Access Token બનાવો; Contents permission `Read and write` હોવી જોઈએ.
3. GitHub tabમાં Token, Owner, Repo નાખી Save કરો અને **કનેક્શન તપાસો** દબાવો.
4. Supabase મુખ્ય tab પર પાછા જઈ “Supabase sync પછી GitHubમાં private backup પણ સાચવો” ચાલુ કરી Save કરો.

સફળ Supabase sync પછી snapshot GitHub private repoમાં પણ લખાય છે. GitHub token browserના local storageમાં રહે છે; Join QRમાં GitHub backup ચાલુ હોય તો token તેમાં આવશે. QR ફક્ત વિશ્વાસપાત્ર Admin device સાથે જ વાપરો. Websiteનો public source repo Data Repository તરીકે ન વાપરો.

## ભૂલ આવે તો

- `Could not reach Supabase`: URL સાચું છે, project ચાલુ છે અને network access છે તે તપાસો.
- `Signups not allowed for otp`: આ emailનું Auth user configured Supabase projectમાં મળ્યું નથી. Dashboard → Authentication → Usersમાં user બનાવો/ચકાસો; પછી તેનો UUID `aym_org_members.auth_user_id`ની `role='admin'`, `is_active=true` rowમાં જોડાયેલું હોવું જોઈએ. Public signups ચાલુ ન કરો.
- Party login ન થાય: `party-password-auth` function deployed છે, Party recordમાં mobile/email બંને synced છે અને email OTPથી Party password સેટ થયું છે તેની ખાતરી કરો. Party password Admin passwordથી અલગ છે.
- `party_mobile_ambiguous` (નવું રજિસ્ટ્રેશન કે પાસવર્ડ રીસેટ): એ મોબાઇલ **live** ledger snapshot માં એક કરતાં વધુ Party પાસે છે. `*_presync*` / `*_prezero*` નામના backup snapshot ડુપ્લિકેટ ગણાતા નથી (login પણ live snapshot પહેલા જુએ છે), એટલે Party કાઢીને ફરી ઉમેરવાથી આ ભૂલ હવે નથી આવતી. ખરેખર બે live Party નો નંબર એક જ હોય તો જ Admin લેજરમાં સુધારવાનો રહે છે. `ledger-purge` (ઉપર) ડિલીટ થયેલી પાર્ટીની બધી rows કાઢી નાખે છે, એટલે ફરી ઉમેરતાં `party_already_registered` પણ નથી આવતું.
- `ledger-purge` પર 404: ફંક્શન ડિપ્લોય નથી. 403 `admin_required`: caller સક્રિય Admin નથી કે session નથી. 409 `needs_confirm`: ૫૦ થી વધુ પાર્ટી — ખાતરી સાથે ફરી બોલાવો.
- Party પાસવર્ડ રીસેટ (`party-mobile-email-otp`): કોડ ledger માં લખેલા Party ના સાચા ઈમેલ પર જાય છે. એ address નો Auth user હજી ન હોય (Party નું ખાતું બન્યા પછી Admin એ ઈમેલ ઉમેર્યો હોય) તો function એ address એક વાર register કરીને OTP મોકલે છે. Party માં ઈમેલ જ ન હોય તો portal key (`…@login.aym.invalid`) પર કોડ જઈ શકતો નથી — સ્ક્રીન પર એ જ સંદેશ આવે છે, અને Admin એ Party માં ઈમેલ ઉમેરી Sync કરવાનું રહે છે.
- membership/403: organization ID અને `aym_org_members` rowમાં Auth UUID, `role='admin'`, `is_active=true` ચકાસો.
- Organization ID validation error: અહીં Supabase project ref નહીં, UUID જોઈએ; field ખાલી રાખીને OTP ચકાસ્યા પછી auto-detect થવા દો.
- table/404 અથવા permission error: migrations યોગ્ય ક્રમમાં લાગુ થયા છે તેની ખાતરી કરો.
- GitHub 401/403/404: PAT, private repo Owner/Name, branch અને Contents Read/Write તપાસો.
- ફોન સૂચના ચાલુ થતી નથી: browser માં Console માં `window.aymPushNotify.status()` ચાલુ કરો — `unsupported` (service worker/Push નથી એવું browser), `denied` (site settings માં permission ખોલો), `no function` (404 → `push-send` deploy કરો) કે `no key` (501 → VAPID secrets). subscription છે પણ સૂચના આવતી નથી તો `aym_push_subscriptions` માં એ device ની row ના `failed_count`/`last_error` તપાસો.

`service_role`/Secret key, database password અથવા GitHub token જાહેર repositoryમાં commit ન કરો.
