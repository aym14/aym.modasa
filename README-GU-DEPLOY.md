# AYM Smart Ledger — Supabase Sync અને GitHub Backup

> (આ માર્ગદર્શિકા પ્રથમ v1.2.133 સમયે લખાઈ હતી; પગલાં વર્તમાન છે. હાલનું વર્ઝન
> [`package.json`](package.json) માં, ઇતિહાસ [`CHANGELOG.md`](CHANGELOG.md) માં.)

આ buildમાં **Supabase મુખ્ય ledger sync** છે. સફળ Supabase sync પછી વૈકલ્પિક રીતે GitHubના અલગ Private Repositoryમાં વધારાનો backup રાખી શકાય છે. JSONBin અને My Server બીજા provider તરીકે ઉપલબ્ધ રહે છે; એક સમયે એક મુખ્ય provider પસંદ થાય છે.

## પહેલાં Supabase તૈયાર કરો

1. `supabase/README-GU.md` વાંચો; ડિપ્લોય પછીની પગલાવાર ચકાસણી માટે `GOLIVE-CHECKLIST-GU.md` જુઓ.
2. `supabase/migrations/`ની બધી migration SQL ફાઇલો નામના ક્રમમાં Supabase projectમાં લાગુ કરો. Party email OTP login અને password setup માટે `party-mobile-email-otp` તથા `party-password-auth` Edge Functions deploy કરો (`supabase functions deploy party-mobile-email-otp party-password-auth`).
3. Admin માટે Supabase Auth email user બનાવો અને એ જ user UUIDને `aym_org_members`ની active `admin` membership સાથે જોડો. OTP sign-in પહેલાં user અસ્તિત્વમાં હોવો જરૂરી છે; public signup ચાલુ ન કરો.
4. Publishable key વાપરો. Supabase Secret/service-role key બ્રાઉઝર કે packageમાં ન મૂકો.

## એપમાં Supabase જોડો

1. `site/`ની ફાઇલો GitHub Pages publish rootમાં અપલોડ કરો. `index.html` સીધી rootમાં રહેવી જોઈએ અને `icons/` તેની બાજુમાં.
2. Settings → Cloud Sync → **Supabase મુખ્ય**માં URL, Publishable key અને Admin email ભરો. Organization UUID field ખાલી રાખો; Project URLમાંનો project ref Organization UUID નથી. **ઇમેલ OTP મોકલો** દબાવી inboxમાં આવેલ 6 અંકનો code નાખો અને **OTP ચકાસો અને જોડો** દબાવો.
3. **કનેક્શન તપાસો** દબાવો. પછી **મોકલો** દબાવી હાલના Ledgerનો પ્રથમ cloud snapshot બનાવો.
4. પ્રથમ snapshot પછી Auto Sync ચાલુ કરો. અન્ય trusted Admin devices પર દરેક deviceમાં Admin Supabase accountથી અલગ Sign in કરો.

Sign in કરેલું Supabase account organizationનું active Admin હોવું જોઈએ. OTP/password સેવ થતો નથી; session આ browserમાં રહે છે. Join QRમાં GitHub backup ચાલુ હોય તો GitHub token પણ આવી શકે છે, તેથી QR ફક્ત trusted Admin devicesમાં વાપરો.

## વૈકલ્પિક GitHub backup

GitHub tabમાં અલગ Private Data Repository, Owner અને Fine-grained token (Contents: Read and write) ગોઠવી Save અને Test કરો. પછી Supabase મુખ્ય tabમાં GitHub backup checkbox ચાલુ કરો. Websiteનો public source repository backup માટે વાપરશો નહીં.

## Sync વર્તન

Manual Pull cloud અને deviceના રેકોર્ડને merge કરે છે જેથી unsynced local ફેરફાર ન ઊડે. Cloudમાંથી વાંચવામાં permission/network ભૂલ આવે તો તે ખાલી database તરીકે ગણાતી નથી. અનેક devicesના સતત ફેરફારોને ત્રણ પ્રયાસમાં સરખાવી ન શકાય તો sync નિષ્ફળ બતાવે છે; ફરી પ્રયાસ કરો.

## સ્થાનિક backup

Settings → Backup and restoreથી JSON backup download/restore કરી શકાય છે. Restore target deviceનો હાલનો ડેટા બદલે છે. આ cloud syncથી અલગ manual fallback છે; backup file ખાનગી રાખો.

સેટઅપ વિગત, migration અને ભૂલ સુધારવા માટે `supabase/README-GU.md` જુઓ.

## GitHub Pages પર આ પેકેજ deploy કરો

આ standalone static app છે; npm install કે frontend build જરૂરી નથી.

1. આખું પેકેજ GitHub repositoryની `main` branchમાં મૂકો (`site/`, `tools/`, `.github/` અને `supabase/` સહિત).
2. Repository → Settings → Pages → Sourceમાં **GitHub Actions** પસંદ કરો.
3. `.github/workflows/pages.yml` પહેલા JavaScript/JSON અને regression checks ચલાવે છે અને ફક્ત `site/`ને publish કરે છે. `main` પર push કરો અથવા Actionsમાંથી workflow ચલાવો.
4. Workflowની deployment URL ખોલો; Admin login, Gujarati language, local backup/restore અને Supabase connection તપાસો.
5. બે trusted Admin devices પર અલગ entries બનાવી Push/Pull કરો; બંને entries બંને devices પર મળે તે ચકાસો. પછી offline કરીને એપ ફરી ખૂલે છે તે તપાસો.
6. જૂના ખુલ્લા tabs બંધ કરીને ફરી ખોલો જેથી બંને devices પર સુધારેલો sync code ચાલે.

સ્થાનિક validation: Node.js 22+ સાથે package rootમાં `node tools/healthcheck.cjs` ચલાવો.

આ પેકેજ તૈયાર કરવાથી live database migration કે Edge Function આપમેળે લાગુ થતા નથી; તે માટે Supabase projectમાં deploy કરવું જરૂરી છે. Party email OTP ફક્ત અલગ Party password સેટ/રીસેટ કરે છે; સામાન્ય login mobile અને Party passwordથી થાય છે. Admin Auth account/password અલગ રહે છે. Full cloud Ledger ફક્ત Supabaseના active Adminને RLSથી મળે છે.
