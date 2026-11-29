# AYM Smart Ledger — Supabase મુખ્ય Sync

Supabaseમાં organization-scoped ledger snapshot રાખવામાં આવે છે. આ full-ledger snapshot ફક્ત સક્રિય `admin` membership ધરાવતા Supabase Auth વપરાશકર્તા વાંચી/લખી શકે છે. Party login/OTP અલગ રહે છે. Browserમાં ફક્ત Publishable key વાપરો; Secret અથવા service-role key ક્યારેય ન મૂકો.

## Supabase project તૈયાર કરો

1. `migrations/`ની બધી SQL ફાઇલો નામના ક્રમમાં લાગુ કરો. Supabase CLIથી `supabase db push` અથવા Dashboard → SQL Editor વાપરો. છેલ્લી migration Party માટે અલગ password account mapping અને scoped RLS બનાવે છે.
2. Dashboard → Authentication → Usersમાં Admin માટે email user બનાવો/પસંદ કરો. આ app password sign-in નથી કરતી; OTP મોકલવા પહેલાં Auth user હોવો જરૂરી છે. Project signup બંધ હોય તો Dashboardમાંથી user બનાવો, public signup ચાલુ ન કરો.
3. Admin membership ગોઠવવા માટે `setup_admin_cloud_sync.sql` વાપરો. તેમાં screenshotના Admin email અને organization name આપેલા છે; તમારી ગોઠવણી અલગ હોય તો ચલાવતા પહેલાં બંને બદલો. Query confirmed Auth user ચકાસે છે, organization ન હોય તો બનાવે છે, Admin membership idempotently upsert કરે છે અને અંતે પરિણામ બતાવે છે. `seed.example.sql` ફક્ત placeholder template છે; placeholder values ચલાવશો નહીં. `role` `admin` અને `is_active` true હોવું જોઈએ. OTP email એ જ Auth userના email સાથે મેળ ખાતું હોવું જોઈએ.
4. `site/licensing-config.json`માં project URL અને Publishable key જ રાખો. આ key browserમાં વાપરવા માટે છે; database policies સક્રિય રાખો.

## એપમાં જોડો

1. Settings → Cloud Sync → **Supabase મુખ્ય** ખોલો.
2. Project URL અને Publishable key ચકાસો; Organization UUID ખાલી રાખો (એક જ સક્રિય organization હોય તો auto-fill થશે), Admin email નાખીને **ઇમેલ OTP મોકલો** દબાવો. Supabase Auth accountમાં આવેલ 6 અંકનો કોડ દાખલ કરીને ચકાસો. Password અથવા OTP સેવ થતો નથી; access/refresh session ફક્ત આ browserમાં રહે છે.
3. **કનેક્શન તપાસો** દબાવી Admin membership અને snapshot table ચકાસો.
4. પહેલા **મોકલો** દબાવી હાલના Ledgerનો પ્રથમ snapshot બનાવો. ત્યાર પછી જ Auto Sync ચાલુ કરો.
5. અન્ય વિશ્વાસપાત્ર Admin device પર પણ તેની પોતાની Supabase Auth sessionથી Sign in કરો. Join QR config આપી શકે છે, પરંતુ તેમાં Supabase password/session નથી.

દરેક sync પહેલાં local અને cloud records merge થાય છે. Supabase policy full Ledger snapshotને Admin role સુધી મર્યાદિત રાખે છે; Party accountને આ table access મળતો નથી. Party નોંધાયેલા ઈમેલ અને Party passwordથી sign-in કરે છે. પહેલી વાર password બનાવવા અથવા ભૂલેલો password બદલવા નોંધાયેલ mobileથી Party record ઓળખીને તેના email પર આવેલ OTP verify કરવો પડે છે. આ Party Auth user માટે અલગ internal identity બને છે; Adminનું email/password અસ્પર્શિત રહે છે. ચારેય Edge Functions deploy કરેલા હોવા જરૂરી છે: `supabase functions deploy party-bootstrap party-mobile-email-otp party-password-auth entry-sms`. Function OTP setup માટે mobile પરથી Party record શોધે છે; login પછી browserને ફક્ત scoped Party data મળે છે. Party portalમાં “ઓનલાઇન ફોર્મ”થી લોન અરજી અને જામીનદાર ફેરફાર મોકલી શકાય છે. Admin loginના “પાર્ટી અરજીઓ” inboxમાં ફોર્મ જોઈને નવી/તપાસમાં/મંજૂર/નામંજૂર સ્થિતિ તથા નોંધ સાચવી શકાય છે. સામાન્ય વિનંતીઓ માટેનું inbox પણ ઉપલબ્ધ છે.

## તરત સિંક — Realtime `beat` channel

Auto Sync અને 3.5 સેકન્ડનો peek એટલું નક્કી કરે છે કે ડેટા ક્યારે લાવવો. `aym_sync_beat` ટેબલ એ ચકાસણી હળવી કરે છે: કોઈ Admin device Ledger save કરે અથવા Party ફોર્મ/અરજી મોકલે, તો trigger એક જ પાતળી row (`organization_id`, `scope`, `sync_key`, `party_ref`, `revision`, `updated_at`) bump કરે છે. Supabase Realtime એ row બદલાઈ એ વાત જોડાયેલા device ને તરત પહોંચાડે છે — અંદર કોઈ ledger data નથી, ફક્ત id અને clock.

એ સિગ્નલ મળ્યા પછી device એ જૂના રસ્તે જ pull કરે છે (merge-pull + `updated_at` થી compare-and-swap), એટલે channel કંઈ લખતું નથી. ફાયદો એક જ છે: બીજા device નો ફેરફાર અહીં 3.5 સેકન્ડ (Auto Sync ચાલુ) કે 60 સેકન્ડ (બંધ) રાહ જોવાને બદલે તરત દેખાય, અને Party inboxની ગણતરી Home tile પર પણ એ જ સિગ્નલથી તાજી થાય.

- Settings → Cloud Sync માં **તરત સિંક** row એ channel ચાલુ/બંધ કરે છે (ફક્ત Admin session અને ફક્ત Supabase provider; બીજી જગ્યાએ row બંધ પડેલો દેખાય). એ બંધ કરો તો બધું અગાઉની જેમ poll થી ચાલે.
- Channel ખુલ્લી browser tab માટે જ છે: એપ/ટૅબ બંધ હોય ત્યારે push મળતું નથી, એટલે boot pull, visibility/focus hook અને 3.5s/60s pollની ચકાસણી ચાલુ રહે છે. WebSocket અટકે, proxy એ બંધ કરે કે token સમાપ્ત થાય તો પણ કોઈ ડેટા ખોવાતું નથી.
- `aym_sync_beat` પર SELECT ફક્ત row-level security થી મળે છે: Admin ને પોતાની organization ની rows, Party account ને ફક્ત પોતાના `party_ref` ની `scope='party'` row. `anon` કી પાસે આ ટેબલ વાંચી શકાતું નથી, અને client પાસે INSERT/UPDATE નથી — ફક્ત trigger લખે છે.
- આ ટેબલ `supabase_realtime` publication માં જોડાય છે એ જ migration માં. Publication માં ટેબલ ન હોય તો push મળશે નહીં પણ એપ poll થી ચાલતું રહે, એટલે કોઈ ભૂલ દેખાશે નહીં.
- Party portal (`site/party-cloud.js`) હજી પોતાનો 3.5 સેકન્ડનો poll જ વાપરે છે. એટલે Party તરફની નવી અરજી Admin ને તરત દેખાય છે, જ્યારે Admin નો જવાબ Party ને એના poll પર દેખાય.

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
- membership/403: organization ID અને `aym_org_members` rowમાં Auth UUID, `role='admin'`, `is_active=true` ચકાસો.
- Organization ID validation error: અહીં Supabase project ref નહીં, UUID જોઈએ; field ખાલી રાખીને OTP ચકાસ્યા પછી auto-detect થવા દો.
- table/404 અથવા permission error: migrations યોગ્ય ક્રમમાં લાગુ થયા છે તેની ખાતરી કરો.
- GitHub 401/403/404: PAT, private repo Owner/Name, branch અને Contents Read/Write તપાસો.

`service_role`/Secret key, database password અથવા GitHub token જાહેર repositoryમાં commit ન કરો.
