# AYM Smart Ledger — Supabase લાઇવ ચેકલિસ્ટ (v1.2.133)

આ ફાઇલ એ પછીના પગલા માટે છે: 30 નવેમ્બરના security કામ પછી **ડિપ્લોય થઈ ગયેલું છે** (CSP v1.2.133, migration `202611300001`, છેય Edge Functions), પણ એ કામ **ખરા વપરાશમાં** બરાબર વર્તે છે એ આ સેન્ડબોક્સમાંથી ચકાસી શકાયું નથી — ત્યાંથી `*.supabase.co` સુધી નેટવર્ક ખૂલતું નથી. તેથી અહીં ફક્ત એ જ પગલાં છે જે **બ્રાઉઝર/ફોનમાંથી** જ થઈ શકે.

નિયમ: જે પગલું કર્યા પછી "જોઈએ એ જ" દેખાય તો ✓. કંઈ બીજું દેખાય તો નીચેની "ભૂલ આવે તો" કોષ્ટક જુઓ — અને એ પગલાને ✓ ન કરો.

---

## ભાગ 0 — પહેલાં એક વાર (5 મિનિટ)

| # | પગલું | શું દેખાવું જોઈએ |
|---|---|---|
| 0.1 | Supabase Dashboard → **Edge Functions** ખોલો | છ ફંક્શન દેખાય: `party-bootstrap`, `party-mobile-email-otp`, `party-mobile-registration`, `party-password-auth`, `push-send`, `entry-sms` — બધા **ACTIVE** |
| 0.2 | દરેક ફંક્શન ખોલીને **Version** જુઓ | `party-bootstrap` v4, `entry-sms` v5, `party-mobile-email-otp` v6, `party-mobile-registration` v3, `party-password-auth` v8, `push-send` v3 (આનાથી ઓછું દેખાય તો ડિપ્લોય અધૂરું છે) |
| 0.3 | બ્રાઉઝરમાં ખાલી ટૅબ ખોલી `https://<PROJECT_REF>.supabase.co/functions/v1/entry-sms` ખોલો (`<PROJECT_REF>` = `ixpigzyecddpzxkedlso`) | `{"error":"method_not_allowed"}` — એટલે ફંક્શન જીવે છે અને `verify_jwt` બંધ છે |
| 0.4 | એ જ રીતે `.../functions/v1/push-send` | `{"error":"use_post"}` |
| 0.5 | એ જ રીતે `.../functions/v1/party-mobile-email-otp` | `{"error":"method_not_allowed"}` |

> 404 આવે તો ફંક્શન ડિપ્લોય થયું નથી. 401 આવે તો `verify_jwt` ચાલુ થઈ ગયું છે (બંધ જોઈએ) — બ્રાઉઝરની CORS preflight એમાં અટકે છે.

---

## ભાગ 1 — ડેટાબેઝ બાજુ (SQL Editor, એક જ વાર)

Dashboard → **SQL Editor** માં નીચેની બે ફાઇલ અંદરથી ક્રમમાં ચલાવો. બંને `begin;` … `rollback;` વચ્ચે છે, એટલે કંઈ સાચવાતું નથી અને ટેસ્ટ ડેટા પાછો ખેંચાય છે.

1. `supabase/tests/party-portal.sql` — Party પોતાનો ડેટા જ જુએ, બીજાનો નહીં.
2. `supabase/tests/party-authorization.sql` — નવી migration પછી અરજી કરવાનો અધિકાર (નીચે "પરિણામ" જુઓ).

**પરિણામ:** છેલ્લી લાઇનમાં `PASS: party request authorization (N cases)` દેખાવું જોઈએ અને કોઈ `FAIL:` નહીં. `FAIL:` આવે તો migration ખરેખર લાગી નથી — `202611300001` ફરી ચલાવો, પછી આ ટેસ્ટ ફરી.

ઝડપી ચકાસણી (એ જ SQL Editor):

```sql
select position('aym_org_members' in pg_get_functiondef('public.aym_submit_party_request(uuid,text,text,text,text)'::regprocedure)) > 0
         as membership_checked;
```

`membership_checked = true` જોઈએ.

---

## ભાગ 2 — Admin: પહેલી વાર જોડાણ

પહેલાં `index.html` નવી ટૅબમાં ખોલો — **hard refresh** (Ctrl+Shift+R / ફોનમાં ટૅબ બંધ કરી ફરી ખોલો), જેથી જૂનો service worker ન રહે.

| # | પગલું | શું દેખાવું જોઈએ |
|---|---|---|
| 2.1 | ડેવલપર ટૂલ્સ → **Console** ખોલો | કોઈ લાલ **CSP error** નહીં (`Refused to execute inline script…`) |
| 2.2 | Settings → Cloud Sync → **Supabase મુખ્ય** | URL `https://ixpigzyecddpzxkedlso.supabase.co` અને **Publishable key** ભરેલા; Organization UUID ખાલી |
| 2.3 | **ઇમેલ OTP મોકલો** → inboxનો 6 અંકનો code → **OTP ચકાસો અને જોડો** | "જોડાયું" પ્રકારનો સંદેશ; Console માં 401/500 નહીં |
| 2.4 | **કનેક્શન તપાસો** | સફળ |
| 2.5 | **મોકલો** (પ્રથમ snapshot) | સફળ; પછી Auto Sync ચાલુ કરી શકાય |
| 2.6 | Settings → **Backup and restore** → JSON backup download | ફાઇલ ડાઉનલોડ થાય (આ પણ CSP પછીની ખરી કસોટી છે) |
| 2.7 | એ જ પાના પરથી એ જ ફાઇલ restore | રિકોર્ડ પાછા આવે, કોઈ CSP error નહીં |

---

## ભાગ 2બ — બીજા ડિવાઇસ પર જૂનો ડેટા આવે (v1.2.134)

પહેલાં સમસ્યા હતી: ક્લાઉડમાં લેજર `default` નામ પર પડ્યું હતું, પણ એપ `main` વાંચતી — એટલે ડેટા હોવા છતાં બીજા ડિવાઇસ પર કંઈ દેખાતું નહીં.

v1.2.134 પછી એપ **જાતે** સાચું નામ શોધે છે. તેથી ક્રમ આ પ્રમાણે રાખો:

| # | પગલું | શું દેખાવું જોઈએ |
|---|---|---|
| 2બ.1 | **જે ડિવાઇસમાં ડેટા છે** એના પર hard refresh (Ctrl+Shift+R) | વર્ઝન ચિપ `v1.2.134` દેખાય |
| 2બ.2 | એ જ ડિવાઇસ પર Admin OTP થી જોડાણ | "જોડાયું" |
| 2બ.3 | એ જ ડિવાઇસ પર **મોકલો** | `☁️ લેજર “default” નામ પર છે — ત્યાંથી સિંક થશે` જેવો સંદેશ આવે; Sync log માં entriesની સંખ્યા **0 ન હોવી જોઈએ** |
| 2બ.4 | હું ક્લાઉડમાં ચકાસું (કહો એટલે) | એ જ રોમાં entries/parties વધ્યા હોય |
| 2બ.5 | **બીજા ડિવાઇસ** પર hard refresh → Admin OTP → **ખેંચો** | ડેટા દેખાય; કોઈ નામ જાતે બદલવાની જરૂર નહીં |

**મહત્વનું:** 2બ.3 પહેલા 2બ.5 ન કરો. ડેટા વાળું ડિવાઇસ પહેલા મોકલે — પછી બીજું ખેંચે.

જો 2બ.3 માં ડેટા ન જાય તો કારણ શોધવા માટે: Settings → Cloud Sync માં **Sync name** માં `default` લખીને **સેવ** કરો, પછી ફરી **મોકલો**.

---

## ભાગ 2ક — દરેક ડિવાઇસ ઓટો-અપડેટ (v1.2.136)

**નિયમ:** જે ડિવાઇસ પર લોગિન થયું હોય એ ક્લાઉડનો નવો ડેટા **પોતાની મેળે લે** — Auto Sync ચાલુ હોય કે બંધ. વાંચન સલામત છે (મર્જ થાય, બદલી નાખે નહીં, કંઈ મોકલાતું નથી).

**પણ મોકલવા માટે Auto Sync ચાલુ જોઈએ.** એટલે:

| ડિવાઇસ | શું કરવું |
|---|---|
| જે ડિવાઇસ ડેટા **લખે** છે (Admin) | Settings → Cloud Sync → **Auto Sync ચાલુ** રાખો |
| જે ડિવાઇસ ફક્ત **વાંચે** છે (Party/બીજા Admin) | કંઈ કરવાની જરૂર નહીં — લોગિન થતાં જ તાજું મળે |

**સ્વિચ મળે ક્યાં:** Settings → Cloud Sync → «ઓટો સિંક».
**ખાતરી:** ક્લાઉડથી નવો ડેટા આવે ત્યારે `☁️ ક્લાઉડનો નવો ડેટા આવી ગયો` દેખાય. ન દેખાય તો નવું કંઈ નથી.

---

## ભાગ 2ખ — જૂનાં ડિલીટ-ચિહ્ન અને `મુખ્ય બનાવો` (v1.2.137)

**સમસ્યા:** એક વાર ક્લાઉડ પર ઘણા રેકોર્ડ સામે "ડિલીટ થયું" ચિહ્ન પડી જાય પછી દરેક વાંચ
(દરેક લોગિન, દરેક ટૅબ) એ ચિહ્ન લાગુ કરે — એટલે જે ડિવાઇસ પાસે **સાચો ડેટા** છે એની
પાર્ટી પણ કપાઈ જાય. (2026-11-15 ના રોજ ૭ પાર્ટી અને ૧૨ લોગિન-ખાતાં એ રીતે ચિહ્નિત થયાં હતાં.)

| # | પગલું | શું દેખાવું જોઈએ |
|---|---|---|
| 2ખ.1 | ડેટા વાળા ફોનમાં Settings → **ડેટા** ખોલો | `Create or restore a backup` કાર્ડ નીચે નવું પીળું કાર્ડ **આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બનાવો** દેખાય |
| 2ખ.2 | એ કાર્ડની લાઇવ લીટી વાંચો | `આ ડિવાઇસ: પાર્ટી ૮ · એન્ટ્રી N · જૂનાં ડિલીટ ચિહ્ન: M` — M એ ફોનમાં સચવાયેલાં ચિહ્ન ગણે |
| 2ખ.3 | પહેલાં **Download backup** દબાવો | JSON ફાઇલ ઉતરે — **એ ફાઇલ સાચવો** (આ પગલું સલામત છે: સાઇન-ઇન ન હોય તો ફક્ત વાંચે છે) |
| 2ખ.4 | એડમિન OTP થી સાઇન-ઇન કરો | પટ્ટી `🟢 Online` થાય |
| 2ખ.5 | **મુખ્ય બનાવો** દબાવો → બે પૂછાણમાં **OK** | `✅ આ ડિવાઇસનો ડેટા ક્લાઉડ પર મુખ્ય બન્યો (પાર્ટી ૮ · એન્ટ્રી N)` |
| 2ખ.6 | હું SQL થી ચકાસું | `parties = 8`, `entries > 0`, ચિહ્નમાં `parties:`/`users:`/`entries:` કોઈ નહીં |
| 2ખ.7 | **બીજા ડિવાઇસ** પર લોગિન | Settings → સભ્ય: `કુલ આઠ સભ્ય · 6 સભ્યનું લોગિન બનેલું છે` |

**સલામતી:** આ બટન ખાલી ડિવાઇસ પર ચાલતું નથી, પાર્ટી-ડિવાઇસ પર ચાલતું નથી, અને સાઇન-ઇન
વગર ચાલતું નથી — અને એ ચિહ્ન કાપે એ પહેલાં જ સાઇન-ઇન તપાસે છે (નિષ્ફળ જાય તો ચિહ્ન અકબંધ).
કેટેગરી/મોડ્યુલ/લોન/સંદેશાનાં ચિહ્ન એ અડે જ નહીં.

### 2ખ.8 — "નીચે વધુ એન્ટ્રી છે" લેબલ

| પરિસ્થિતિ | અપેક્ષા |
|---|---|
| યાદી સ્ક્રીનમાં પૂરી આવે | લેબલ દેખાય જ નહીં |
| યાદી લાંબી હોય | લેબલ દેખાય |
| લેબલ દબાવો | યાદી નીચે જાય અને લેબલ પોતે અદૃશ્ય થાય |
| નીચેથી ઉપર સ્ક્રોલ કરો | લેબલ પાછું આવે |

---

## ભાગ 3 — Party રજિસ્ટ્રેશન (ખરો મોબાઇલ + ખરું ઈમેલ)

આ ભાગ માટે એક **ખરેખર નોંધાયેલો** Party જોઈએ જેની મોબાઇલ નંબર અને ઈમેલ Admin ના ledgerમાં ભરેલા હોય, અને જેનું ખાતું હજી બન્યું ન હોય.

| # | પગલું | શું દેખાવું જોઈએ |
|---|---|---|
| 3.1 | લોગિન સ્ક્રીન → **નવું પાર્ટી રજિસ્ટ્રેશન** | ફોર્મ ખૂલે |
| 3.2 | Partyનો 10 અંકનો મોબાઇલ નાખો | પ્રોફાઇલ **માસ્ક** થઈને દેખાય: નામ `રમેશભાઈ પ.` જેવું, ઈમેલ `r***@gmail.com` જેવો, **સરનામું અને વ્યવસાય ખાલી**. પૂરું નામ/સરનામું દેખાય તો **અટકો** — એ જૂનું લીક છે |
| 3.3 | ફોર્મ ભરીને સબમિટ → ઈમેલમાં આવેલ code નાખો | રજિસ્ટ્રેશન પૂરું, Party ડેશબોર્ડ ખૂલે |
| 3.4 | એ જ નંબરથી ફરી રજિસ્ટ્રેશનનો પ્રયાસ | `party_already_registered` (સ્પષ્ટ સંદેશ) — સિસ્ટમ ડબલ ખાતું ન બનાવે |

> 3.2માં માસ્ક ન દેખાય તો `party-mobile-registration` નું ડિપ્લોય જૂનું છે (ભાગ 0.2 ફરી જુઓ).

---

## ભાગ 4 — Party લોગિન અને લખવાનો અધિકાર (આ migration નો મુખ્ય ભાગ)

| # | પગલું | શું દેખાવું જોઈએ |
|---|---|---|
| 4.1 | લોગિન સ્ક્રીન → મોબાઇલ + Party પાસવર્ડ → **લોગિન કરો** | પોતાનું Party ડેશબોર્ડ ખૂલે |
| 4.2 | બીજા Partyનો મોબાઇલ/પાસવર્ડ નાખો | `મોબાઇલ નંબર અથવા Party પાસવર્ડ ખોટો છે` — કોઈ વિગત લીક નહીં |
| 4.3 | Party પોર્ટલ → **ઓનલાઇન ફોર્મ** થી અરજી મોકલો | "મોકલાઈ" સંદેશ (આ `aym_submit_party_request` નો સીધો ઉપયોગ છે) |
| 4.4 | Admin લોગિન → **પાર્ટી અરજીઓ** inbox | એ અરજી દેખાય, ખરા નામ સાથે; સ્થિતિ `નવી` → `તપાસમાં` → `મંજૂર` બદલાય |
| 4.5 | Admin એ Partyને **નિષ્ક્રિય** કરે (membership `is_active = false`) → એ Party ફરી અરજી કરે | સ્પષ્ટ ના પડે ("Party account is not linked to this ledger" જેવો સંદેશ), અરજી સેવ **ન** થાય. જૂની અરજીઓ વાંચી શકાય એ બરાબર છે |

### 4.5 SQL વિના (સલામત રીત)
Dashboard → **SQL Editor** માં નીચેનું ચલાવો. `ROLLBACK` છે એટલે કંઈ સ્થાયી બદલાતું નથી:

```sql
begin;
do $$
declare
  subject uuid;
  v_email text;
  org uuid;
  v_key text;
  v_ref text;
begin
  -- સૌથી નવું, verified ઈમેલ ધરાવતું Party-login ખાતું
  select u.id, lower(u.email) into subject, v_email
    from auth.users u
   where u.email_confirmed_at is not null
     and u.raw_app_meta_data ->> 'aym_party_login' = 'true'
   order by u.created_at desc limit 1;
  if subject is null then
    raise notice 'SKIP: કોઈ Party-login ખાતું મળ્યું નહીં — પહેલાં ભાગ 3 કરો.'; return;
  end if;

  -- એ જ ખાતાની ખરી projection પંક્તિ (એ જ sync_key/party_ref વપરાય)
  select pp.organization_id, pp.sync_key, pp.party_ref into org, v_key, v_ref
    from public.aym_party_portal pp
   where pp.email = v_email
   limit 1;
  if org is null then
    raise notice 'SKIP: % માટે projection પંક્તિ નથી — Admin પાસે sync કરાવો.', v_email; return;
  end if;

  perform set_config('request.jwt.claim.sub', subject::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', subject, 'role', 'authenticated')::text, true);

  -- (1) સક્રિય સભ્યપદ: પસાર થવું જોઈએ
  perform public.aym_submit_party_request(org, v_key, v_ref, 'ટેસ્ટ', 'ટેસ્ટ સંદેશ');
  raise notice 'OK: સક્રિય Party અરજી કરી શક્યો.';

  -- (2) નિષ્ક્રિય કર્યા પછી: ના પડવું જોઈએ
  update public.aym_org_members set is_active = false
   where organization_id = org and auth_user_id = subject
     and role = 'party' and party_ref = v_ref;
  begin
    perform public.aym_submit_party_request(org, v_key, v_ref, 'ટેસ્ટ', 'ટેસ્ટ સંદેશ');
    raise exception 'FAIL: નિષ્ક્રિય Party છતાં અરજી સેવ થઈ — migration લાગી નથી.';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
    raise notice 'OK: નિષ્ક્રિય Partyને અટકાવ્યો (%).', sqlerrm;
  end;
end $$;
rollback;
```

**જોઈએ એ જ:** `OK: સક્રિય Party અરજી કરી શક્યો.` અને `OK: નિષ્ક્રિય Partyને અટકાવ્યો (…)`. `FAIL:` દેખાય તો migration ફરી લગાવવી પડશે. `SKIP:` દેખાય તો ચેક ન થયો (ખાતું કે projection પંક્તિ નથી) — ભાગ 3 પૂરો કરી ફરી ચલાવો.

---

## ભાગ 5 — ડિવાઇસ સૂચના (વૈકલ્પિક, પણ એક વાર કરવા જેવું)

`push-send` નું ડિપ્લોય ત્યારે જ ખબર પડે કે secrets બરાબર છે.

1. Admin — Settings → Cloud Sync → **તરત સિંક** નીચે `ફોન સૂચના` ચાલુ કરો → browser પરવાનગી આપો → switch ચાલુ રહે.
2. બીજા device (અથવા બીજી બ્રાઉઝર) પર Party તરફથી નવી અરજી મોકલો.
3. પહેલા device પર સૂચના આવે — title + એક વાક્ય, **કોઈ રકમ/નામ/નોંધ નહીં**.
4. ટૅપ કરો → એપ ખૂલીને નવો ડેટા ખેંચે.

> સૂચના ન આવે: Dashboard → Edge Functions → `push-send` → **Logs** જુઓ. `push_not_configured` (501) = `VAPID_*` secrets ખૂટે છે; `supabase_not_configured` (501) = secret key ખૂટે છે; લખાણમાં `not_allowed` = caller પોતાના organizationનો સભ્ય નથી.

---

## ભાગ 6 — SMS (ફક્ત જો Auto SMS વાપરતા હો)

`entry-sms` ને કોઈ એક provider જોઈએ: `FAST2SMS_API_KEY` **અથવા** `MSG91_AUTH_KEY` + `MSG91_TEMPLATE_ID` + `MSG91_SENDER_ID` **અથવા** `AYM_SMS_WEBHOOK_URL`.

1. Settings માં **Auto SMS** ચાલુ કરો.
2. Admin થી એક એન્ટ્રી ઉમેરો/બદલો.
3. SMS આવે. ન આવે તો `entry-sms` ના Logs: `sms_provider_not_configured` (503) = કોઈ provider સેટ નથી; `sms_rate_limited` (429) = મર્યાદા (15 મિનિટમાં 60/device).

---

## ભૂલ આવે તો — ઝડપી નકશો

| દેખાય | અર્થ | કરવાનું |
|---|---|---|
| `Refused to execute inline script` / કંઈ જ ક્લિક ન થાય, Console માં CSP error | જૂનો service worker કે cache | ટૅબ બંધ કરી ફરી ખોલો / hard refresh. રહી જાય તો DevTools → Application → Service Workers → **Unregister**, પછી reload |
| ફંક્શન પર 404 | ડિપ્લોય થયું નથી | ભાગ 0.1/0.2 |
| ફંક્શન પર 401 | `verify_jwt` ચાલુ | Dashboard → Edge Functions → ફંક્શન → Settings → JWT verification **બંધ** |
| લોગિન/જોડાણ પર `CORS` કે `Failed to fetch` | origin allow-list કે નેટવર્ક | `AYM_ALLOWED_ORIGINS` સેટ કર્યું હોય તો તેમાં `https://aym14.github.io` હોવું જોઈએ; ન સેટ કર્યું હોય તો `*` રહે |
| OTP મેલ ન આવે | Auth email template / SMTP | Dashboard → Auth → Email Templates માં `{{ .Token }}` હોવું જોઈએ (લિંક નહીં); પછી Auth → SMTP |
| `otp_unavailable` (Party reset) | Auth એ OTP મોકલવાનું નકાર્યું | Party નો ઈમેલ સાચો અને Sync થયેલો છે તે ખાતરી કરો; પછી Auth → Email Templates / SMTP. Party માં ઈમેલ જ ન હોય તો આ ભૂલ નથી આવતી — સ્ક્રીન પર “એડમિન પાસે ઈમેલ ઉમેરાવો” એવું સામાન્ય સંદેશ આવે છે |
| `party_mobile_not_found` | મોબાઇલ ledgerમાં નથી કે sync થયો નથી | Admin પાસે Partyની વિગતો sync કરાવો |
| `party_mobile_ambiguous` | એ જ મોબાઇલ **live** લેજરમાં એક કરતાં વધુ Party રેકોર્ડમાં છે. Backup snapshot (`*_presync*`, `*_prezero*`) હવે ડુપ્લિકેટ ગણાતા નથી — Party ભૂલથી કાઢીને ફરી ઉમેરાઈ હોય તો જૂની id માત્ર backup માં રહે છે | Admin લેજરમાં નંબર સુધારે |
| `party_already_registered` | આ મોબાઇલનું Party ખાતું પહેલેથી બનેલું છે | મોબાઇલ + પાસવર્ડથી લોગિન કરો. પાસવર્ડ ભૂલાયો હોય તો લોગિન સ્ક્રીન પરનું `Set / Reset Party Password` વાપરો — એ માટે Party રેકોર્ડમાં ઈમેલ હોવો જરૂરી છે, નહીંતર Admin ઈમેલ ઉમેરી Sync કરે |
| `party_email_taken` | ઈમેલ બીજા Party પાસે | બીજો ઈમેલ વાપરો |
| `party_data_forbidden` / `party_record_not_synced` | લોગિન થયું પણ scoped ડેટા મળ્યો નહીં | Admin sync + membership ચકાસે (ભાગ 4.5 ની `aym_org_members` પંક્તિ) |
| `too_many_attempts` / `otp_rate_limited` | મર્યાદા પૂરી | 15 મિનિટ પછી |
| બીજા ડિવાઇસ પર ડેટા ખાલી દેખાય | લેજર બીજા `Sync name` પર છે | hard refresh + Admin OTP; v1.2.134 પછી એપ જાતે સાચું નામ શોધે |
| `લેજર “…” નામ પર છે` સંદેશ | એપે નામ સુધારી લીધું છે | કંઈ કરવાની જરૂર નહીં — હવે એ જ નામ વપરાશે |
| પુશ થતો નથી, log માં `પુશ ટાળ્યો` | ક્લાઉડ ખાલી + આ ડિવાઇસ પણ ખાલી | જે ડિવાઇસમાં ડેટા છે ત્યાંથી મોકલો |

---

## અંતિમ નોંધ

- આ ચેકલિસ્ટમાં કોઈ પણ પગલું **ડેટા બદલતું નથી**, સિવાય કે તમે જાણી જોઈને Admin પેનલમાંથી ફેરફાર કરો. ભાગ 1 અને 4.5 ના SQL `rollback` પર પૂરા થાય છે.
- ભાગ 4.3/4.5 પૂરા થાય એટલે 30 નવેમ્બરનું સુરક્ષા કામ **ખરેખર લાઇવ** ગણાય: CSP, membership guard અને છેય ફંક્શન.
- કંઈ ખૂટે તો `supabase/README-GU.md` (સેટઅપ વિગત) અને `known-limitations.md` (જાણીતી મર્યાદા) જુઓ.
