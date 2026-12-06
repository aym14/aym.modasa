# AYM Smart Ledger — વૈકલ્પિક Self-Hosted Node.js બેકએન્ડ સર્વર

આ સર્વર (`server/index.mjs`) સંપૂર્ણપણે વૈકલ્પિક છે. મુખ્ય બેકએન્ડ તરીકે **Supabase** પહેલેથી જ પૂરેપૂરું કાર્યરત છે, પરંતુ જો તમારે તમારા પોતાના VPS / Render / Railway / લોકલ કમ્પ્યુટર પર પોતાનું બેકએન્ડ સર્વર ચલાવવું હોય તો આ સર્વરમાં બધા API તૈયાર છે. (કોઈ બાહ્ય npm પેકેજ ઇન્સ્ટોલ કરવાની જરૂર નથી — Node.js 22+ બિલ્ટ-ઇન મોડ્યુલ્સથી જ ચાલે છે.)

## ઉપલબ્ધ API એન્ડપોઇન્ટ્સ

- `GET /` અને સ્ટેટિક ફાઇલો — `site/` માંથી આખી Smart Ledger PWA સર્વ કરે છે.
- `GET /api/health` — સર્વર સ્થિતિ અને `X-Access-Key` ટોકન ચકાસણી.
- `GET /api/data/:key` અને `PUT /api/data/:key` — લેજર ક્લાઉડ સિંક (`X-Access-Key` સુરક્ષા + એક Node.js processમાં પ્રતિ-key serialized `expectedUpdatedAt` conflict protection સાથે; shared files પર અનેક server processes ચલાવશો તો database lock જરૂરી છે).
- `POST /api/events-ticket/:key` અને `GET /api/events/:key?ticket=…` — SSE wake-up; લાંબો `ACCESS_TOKEN` URLમાં મૂકવાને બદલે એક-વખત વપરાતી 60-સેકન્ડ ticket વપરાય છે.
- `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout` — સર્વર-સાઇડ એડમિન સેશન ઓથેન્ટિકેશન (`scrypt` પાસવર્ડ હેશિંગ સાથે); cookie `HttpOnly` છે અને cross-origin fallback bearer ફક્ત tabની memoryમાં રહે છે.
- `POST /api/party-registration` અને `POST /api/party-auth/login` — એડમિને પાર્ટીમાં લખેલા મોબાઇલ નંબરથી પાર્ટી વેરિફિકેશન, રજિસ્ટ્રેશન ફોર્મ, Email OTP ચકાસણી અને પાર્ટી પાસવર્ડ લૉગિન.
- `POST /api/sms/send` — ફક્ત લૉગિન થયેલા એડમિન સેશન માટે Fast2SMS / MSG91 / Webhook મારફતે ઓટોમેટિક એન્ટ્રી SMS મોકલવાની સુવિધા.

## કેવી રીતે ચલાવવું

1. `server/.env.example` ની નકલ કરીને `server/.env` બનાવો:
   ```bash
   cp server/.env.example server/.env
   ```
2. `server/.env` માં મજબૂત `ACCESS_TOKEN` (અને જરૂર હોય તો `FAST2SMS_API_KEY` / `MSG91_AUTH_KEY`) મૂકો. ફક્ત વિશ્વસનીય reverse proxy પાછળ હોય ત્યારે `TRUST_PROXY=true` કરો; સીધા ખુલ્લા server પર તેને false જ રાખો. Custom SMS webhook માટે HTTPS જરૂરી છે.
3. સર્વર ચાલુ કરો:
   ```bash
   npm start
   ```
4. એપમાં **Settings → Cloud Sync → 🖥️ My Server** ખોલીને `Server URL`, `Sync Key`, અને `Access Token` નાખી **કનેક્શન તપાસો** દબાવો અને **Save** કરો.
