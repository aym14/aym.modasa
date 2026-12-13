# v1.2.179 — Party registration: ઈમેલ ફરજિયાત, પાસવર્ડ OTP પછી

## શું બદલાયું

- **રજિસ્ટ્રેશન ફોર્મમાં ઈમેલ આઇડી હવે ફરજિયાત છે.** ફોર્મ પર `ઈમેલ આઇડી *` લખાય છે, ખાલી કે ખોટું ઈમેલ હોય તો ફોર્મ સર્વર પર જતાં પહેલાં જ ગુજરાતીમાં અટકે છે.
- **સ્ટેપ 3 હંમેશા "OTP ચકાસો પછી પાસવર્ડ બનાવો" છે.** જૂનો "ઈમેલ ન હોય તો OTP છોડીને સીધો પાસવર્ડ" વાળો રસ્તો (`skip_otp`) સંપૂર્ણ બંધ થયો. દરેક રજિસ્ટર્ડ પાર્ટી પાસે ચકાસાયેલું ઈમેલ રહે, એટલે પાસવર્ડ ભૂલાય તો "પાસવર્ડ ભૂલાયો?" ખરેખર કામ કરે.
- **સર્વર પણ એ જ કહે છે:** `party-mobile-registration` ખાલી ઈમેલને `invalid_registration_fields` થી રોકે છે અને `complete_registration` માં 6–10 અંકનો OTP ટોકન ફરજિયાત છે. જૂનું કેશ્ડ પેજ પણ આ રસ્તો વાપરી ન શકે.
- **ડેટાબેઝ ગાર્ડ:** `aym_complete_party_mobile_registration` ખાલી `p_email` ને `invalid_email` (22023) થી રોકે છે. સિગ્નેચર, advisory locks, `party_already_registered` / `party_email_taken` / `party_mobile_not_found`, જન્મ તારીખની ચકાસણી અને `v_result_email` વાળો રિપ્લાય — બધું જેમ હતું તેમ.
- `PARTY-EMAIL-GU.md` (ગુજરાતી માર્ગદર્શિકા) નવા નિયમ પ્રમાણે અપડેટ; નવી લાઇન માટે English/Hindi ડિક્શનરી એન્ટ્રી.
- નવો ટેસ્ટ `tools/party-registration-email-required.test.cjs` (npm test માં જોડેલો) — બ્રાઉઝર, Edge Function, SQL RPC અને site/ મિરર ચારેય જગ્યાએ નિયમ પકડી રાખે.

## સુપાબેસમાં શું લાગુ થયું (આ release સાથે જ થઈ ગયું)

પ્રોજેક્ટ `ixpigzyecddpzxkedlso`:

1. **Migration** `aym_party_registration_email_required` — લાગુ (36મી migration). ચકાસણી: ખાલી ઈમેલ સાથે RPC બોલાવતાં `22023 invalid_email` આવે છે; સાચા ઈમેલ સાથે ગાર્ડ પસાર થાય છે.
2. **Edge Function** `party-mobile-registration` — version 11 પર deploy. `_shared/http.ts` અને `_shared/mask.ts` bundle થઈને ગયા છે (Supabase API deploy imports વાંચતું નથી, એટલે bundle જરૂરી).
3. Auth settings ચકાસ્યાં: email provider ચાલુ, SMTP (Gmail) ગોઠવેલું, Magic-link template માં `{{ .Token }}`, OTP લંબાઈ 8 અને સમય 60 મિનિટ — રજિસ્ટ્રેશનનો 6–10 અંકનો નિયમ સાથે મેળ ખાય છે.

ભવિષ્યમાં આ function ફરી deploy કરવો હોય તો:

```bash
npx esbuild supabase/functions/party-mobile-registration/index.ts \
  --bundle --format=esm --minify --platform=neutral --target=esnext \
  --outfile=/tmp/deploy/index.ts
# પછી /tmp/deploy/index.ts ને body તરીકે Supabase connector થી deploy કરો
# (અથવા supabase functions deploy party-mobile-registration)
```
