# Changelog

Every release of AYM Smart Ledger, newest first. Entries are kept exactly as
they were written for the in-app “what’s new” note (English and Gujarati as
published). The app itself only carries the newest entry — see
`aymVersionJson.notes` in `index.html`; `npm run bump -- x.y.z` points at
both places.

## v1.2.218 — 2026-12-26

v1.2.218 — Loan, Distribution and general categories are no longer created automatically. In Settings → Ledger Accounts, admins can manually create or select an existing Loan section; historical Loan section and category IDs, linked entries and records are preserved.

v1.2.218 — લોન, વિતરણ અને સામાન્ય કેટેગરી હવે આપમેળે બનતી નથી. સેટિંગ → Ledger Accounts માં એડમિન લોન વિભાગ મેન્યુઅલ બનાવી અથવા હાલનો વિભાગ પસંદ કરી શકે છે; જૂના લોન વિભાગ અને કેટેગરીના ID, જોડાયેલી એન્ટ્રી અને રેકોર્ડ જળવાય છે.

## v1.2.217 — 2026-12-25

v1.2.217 — the loan structure is unified: one calculation engine now computes every loan (old loans keep their exact amounts through a legacy mode, frozen by golden tests), sync merges live in a tested store module and ledger entries union instead of overwriting, receipts, penalty waivers and the reject flow are first-class services, and booking is verified and written atomically on the server with a never-reused server form number — offline booking still works exactly as before.

v1.2.217 — લોનનું માળખું એકસૂત્ર થયું છે: દરેક લોન હવે એક જ calculation engine થી ગણાય છે (જૂની લોનના રકમો legacy mode માં એ જ ચોક્કસ રહે છે, golden tests થી freeze), sync merges એક tested store module માં છે અને ledger entries overwrite થયા વિના union થાય છે, રસીદ, દંડ માફી અને નામંજૂર flow first-class services બન્યાં છે, અને બુકિંગ server પર ચકાસીને એક transaction માં લખાય છે — server ફોર્મ નંબર ક્યારેય reuse થતો નથી; offline બુકિંગ પહેલાંની જેમ જ ચાલે છે.

## v1.2.216 — 2026-12-25

v1.2.216 — the loan system is rebuilt end to end: penalties now use exact paise math on the full installment (unlimited attempts, as decided), loan settings sync to every device and the Party portal, the server verifies slab amount, guarantor count, terms and the one-active-loan rule before accepting an application, booking goes through one core that stamps each loan's own rules, guarantor changes apply in a single server transaction, deletes sync as tombstones and booked loans are voided instead of erased, payments from two devices union instead of overwriting, receipts show the balance stamped at payment time, and form numbers are never reused.

v1.2.216 — લોન વ્યવસ્થા આખેથી નવેસરથી બનાવાઈ છે: દંડ હવે પૈસામાં ચોક્કસ ગણાય છે અને આખા હપ્તા પર લાગે છે (અમર્યાદિત, નિર્ણય મુજબ), લોન સેટિંગ્સ બધા ડિવાઇસ અને પાર્ટી પોર્ટલ સુધી એકસરખા sync થાય છે, અરજી સ્વીકારતાં પહેલાં server slab રકમ, જામીનદાર સંખ્યા, શરતો અને એક-ચાલુ-લોન ચકાસે છે, બુકિંગ એક જ core થી થાય છે અને દરેક લોનના પોતાના નિયમો stamp થાય છે, જામીન ફેરફાર એક જ server transaction માં લાગુ થાય છે, ડિલીટ tombstone તરીકે sync થાય છે અને બુક થયેલી લોન ભૂંસવાને બદલે void થાય છે, બે ડિવાઇસની ચૂકવણી એકબીજાને overwrite નથી કરતી, રસીદમાં ચૂકવણી વખતે stamp થયેલું balance દેખાય છે, અને ફોર્મ નંબર ફરી વપરાતા નથી.

## v1.2.215 — 2026-12-25

v1.2.215 — fixed: the Member list no longer shows “Not logged in” for a Party who completed registration on their own phone. Their login was always created on the server, but the Admin's list only checked logins saved on the Admin device itself, so it kept showing the wrong badge — and a create-login key — for them. The list now also checks the server's login record (a new Admin-only database answer) and the registration stamp on the Party's own record, so a registered member correctly shows “Logged in”, and the misleading key button disappears for them.

v1.2.215 — સુધારો: પોતાના ફોન પરથી રજિસ્ટ્રેશન પૂરું કરનાર સભ્યને હવે સભ્ય-સૂચિમાં ખોટું “લોગિન નથી” નહીં બતાવે. તેમનું લોગિન સર્વર પર તો બનેલું જ હતું, પણ એડમિનની યાદી ફક્ત એડમિન ડિવાઇસ પર સેવ થયેલા લોગિન જ જોતી હતી, એટલે સાચા લોગિન છતાં ખોટું બેજ — અને લોગિન-બનાવો બટન — દેખાતું હતું. હવે યાદી સર્વરની લોગિન નોંધ (નવો એડમિન-માટે-જ ડેટાબેઝ જવાબ) અને સભ્યના રેકોર્ડ પરના રજિસ્ટ્રેશન સ્ટેમ્પને પણ જુએ છે, એટલે રજિસ્ટર થયેલા સભ્યને સાચું “લોગિન છે” જ બતાવે છે અને તેમના માટે ભ્રામક બટન અદૃશ્ય થાય છે.

## v1.2.214 — 2026-12-25

v1.2.214 — the small grey line “Cashbook style · income / expense categories” above “ખાતું ઉમેરો” in Settings → ખાતાં is gone. The quick add-account form itself is unchanged.

v1.2.214 — ખાતું ઉમેરો ફોર્મ ઉપરનું “કેશબુક સ્ટાઇલ · આવક / જાવક કેટેગરી” લખાણ કાઢી નાખ્યું છે. ઝડપી ફોર્મમાં બીજું કંઈ બદલાયું નથી.

## v1.2.213 — 2026-12-25

v1.2.213 — the v1.2.212 Cloud Sync redesign is taken back. Settings → Cloud Sync is back to the previous, familiar layout — the eight straightforward switch rows in the original style — because the new dark-card look clashed with the app and did not read well. Nothing about what is stored, how sync behaves, or how notifications and SMS work has changed — only the look of that one panel. If the new panel was preferred, say so and it can return with fixes.

v1.2.213 — v1.2.212 ની Cloud Sync રચના (ત્રણ કાર્ડ) પાછી ખેંચી લેવામાં આવી છે. Settings → Cloud Sync ફરીથી પહેલા જેવું પરિચિત લેઆઉટ છે — આઠ સીધી સ્વિચ પંક્તિઓ, મૂળ શૈલીમાં — કેમ કે નવું dark-card દેખાવ એપ સાથે મેળ ખાતો નહોતો અને જોવામાં સારું નહોતું. સચવાયેલા ડેટા, સિંક વર્તન, સૂચના કે SMS માં કંઈ બદલાવ નથી — માત્ર તે પેનલનો દેખાવ. જો નવી પેનલ ગમતી હોય તો જણાવો — સુધારા સહિત પાછી લાવી શકાય.

## v1.2.212 — 2026-12-25

v1.2.212 — Settings → Cloud Sync redesigned: the eight raw checkboxes are now three clear cards — Sync (Auto/Manual segmented control instead of a hidden Auto-Sync checkbox, Instant updates, a live “last synced …” line, Daily backup), Phone notices (master switch with the ledger / new-request / reply topic switches nested beneath, plus a “Send test notification” button that rings this phone through the service worker, and a live “Server: N device(s) registered” line read from aym_push_prefs), and SMS alerts kept as the dedicated fallback channel. Same control ids, same handlers, same backend and data — nothing about what is stored changed; the panel just reads clearer, and it now tells you whether notices actually reach your phone.

v1.2.212 — Settings → Cloud Sync નવી રચના: આઠ કાચા ચેકબૉક્સોની જગ્યાએ ત્રણ સ્પષ્ટ કાર્ડ — સિંક (Auto/Manual સેગમેન્ટેડ કંટ્રોલ, Instant updates, “છેલ્લું સિંક…” જીવંત લીટી, દરરોજ બેકઅપ), ફોન સૂચના (માસ્ટર સ્વીચ હેઠળ હિસાબ/નવી વિનંતી/જવાબ વિષય-સ્વીચો, “ટેસ્ટ સૂચના મોકલો” બટન જે આ ફોન પર service worker દ્વારા ખરેખર વાગે, અને aym_push_prefs વાંચી બનેલી “સર્વર પર N ડિવાઇસ નોંધાયેલ” લીટી), SMS fallback ચેનલ તરીકે અલગ. એ જ control ids, એ જ handlers, એ જ backend અને ડેટા — સચવાયેલું કંઈ બદલાતું નથી; પેનલ વધુ સ્પષ્ટ છે અને હવે એ પણ દેખાય છે કે સૂચના ફોન પર ખરેખર પહોંચે છે કે નહીં.

## v1.2.211 — 2026-12-24

v1.2.211 — ledger-change notifications now actually go out on every real cloud sync: the send used to live in a code path the sync engine no longer runs, so they never arrived. A notice now says whether a new entry was added or an existing one was corrected (amount raised or lowered) — never a figure, as always. It reaches the same account's other devices too (only the device doing the saving stays quiet), and the ledger switch is now ON by default; a device whose owner turned it off keeps it off.

v1.2.211 — હિસાબ-બદલાવની નોટિફિકેશન હવે દરેક ખરા ક્લાઉડ-સિંક પછી ખરેખર જાય છે: પહેલાં મોકલનારી લાઇન સિંક-એન્જિન જે રસ્તે ચાલે તેમાં જ નહોતી, એટલે ક્યારેય ન આવતી. હવે નોટિફિકેશન કહે છે કે નવી એન્ટ્રી ઉમેરાઈ કે સુધારો (રકમ વધારો/ઘટાડો) થયો — આંકડા ક્યારેય નહીં, જેમ હંમેશા. સેવ-કરનાર ડિવાઇસ સિવાય એ જ એકાઉન્ટનાં બીજાં ડિવાઇસ અને પાર્ટીનાં ડિવાઇસને સૂચના મળે છે; “હિસાબ બદલાય ત્યારે” સ્વિચ હવે મૂળભૂત રીતે ચાલુ છે, જાતે બંધ કરેલું બંધ જ રહે.

## v1.2.210 — 2026-12-24

notification topics are now switchable: alongside “the ledger changed on another device” the Cloud card gains two switches — “a new request or application arrives” (notify_request) and “my request is answered / my application is decided” (notify_reply). The database and the module already carried these flags; the switches only make them reachable, and each is written through the same setFlags path with a repaint.

સૂચનાના વિષય હવે પસંદ કરી શકાય છે: Cloud કાર્ડમાં “હિસાબ બદલાય” સાથે બે નવા સ્વિચ — “નવી વિનંતી કે અરજી આવે ત્યારે” અને “મારી વિનંતીનો જવાબ કે અરજીનો નિર્ણય થાય ત્યારે”. ડેટાબેઝ અને મોડ્યુલમાં આ ફ્લેગ પહેલેથી હતા; હવે સેટિંગ્સમાંથી બદલી શકાય છે.

## v1.2.209 — 2026-12-24

fix(sync): turning Auto Sync off and saving now sticks. The sync engine used to re-enable Auto Sync by itself (after every boot pull and on a 4-second session tick, showing “Auto Sync ચાલુ થયું”) whenever it found it off, so an explicit opt-out was silently reverted within seconds. Auto Sync is now only switched on automatically for freshly provisioned devices (join link / live link); a saved opt-out wins everywhere until the user turns it back on, clears the cloud settings, or provisions a new link.

સુધારો: Auto Sync બંધ કરીને સેવ કરવામાં આવે એટલે હવે બંધ જ રહે. પહેલાં સિંક-એન્જિન દર બૂટ-પુલ પછી અને ૪ સેકન્ડના ટિક પર ઓટો સિંક જાતે ચાલુ કરી દેતું હતું, એટલે બંધ કરેલી ગોઠવણી થોડી સેકન્ડમાં પાછી ચાલુ થઈ જતી હતી. હવે જાતે ચાલુ થવું ફક્ત નવા ઉપકરણ-જોડાણ (જોઈન લિંક/લાઇવ લિંક) પર જ થાય છે; સભ્યે બંધ કરેલું હોય તો તે બંધ જ રહે છે જ્યાં સુધી સ્વયં ચાલુ ન કરે, ક્લાઉડ સેટિંગ ખાલી ન કરે, કે નવી લિંક ન અપનાવે.

## v1.2.208 — 2026-12-24

members can now be added from Excel too, not just entries: upload a file whose header holds only સભ્ય/name (plus an optional મોબાઇલ column — no date, no amount) and every row is added to the member list, with duplicates and existing names skipped and a preview before anything is saved. A “સભ્ય નમૂનો” button downloads a members-only CSV template.

હવે Excel દ્વારા ફક્ત સભ્યના નામ પણ અપલોડ કરી શકાય છે — હેડરમાં ફક્ત સભ્ય/નામ (+ વૈકલ્પિક મોબાઇલ, તારીખ-રકમ વગર) હોય તો દરેક પંક્તિ સભ્ય-યાદીમાં ઉમેરાય છે; ડુપ્લિકેટ અને પહેલેથી હાજર નામ છોડાય છે અને સેવ થાય તે પહેલાં પ્રીવ્યૂ દેખાય છે. “સભ્ય નમૂનો” બટન ફક્ત-સભ્યવાળી નમૂના CSV આપે છે.

## v1.2.207 — 2026-12-23

the “No Ledger was found on the cloud for this Sync name” strip no longer keeps coming back after a Global Reset or on a brand-new ledger. When the cloud and this device are both empty nothing is wrong, so the sync status simply says “No data”; the first entry creates the cloud copy by itself. The strip still appears when this device holds records that are not on the cloud, and on servers where a wrong Sync name is really possible. An empty device no longer claims “synced”, and no longer replaces the optional GitHub backup with an empty ledger. A device left open during a Global Reset now picks the reset up without a reload.

Global Reset પછી કે નવા લેજરમાં “ક્લાઉડ પર આ Sync name માટે કોઈ Ledger મળ્યું નથી” પટ્ટી વારંવાર આવતી હતી, એ બંધ થઈ. ક્લાઉડ અને ડિવાઇસ બંને ખાલી હોય તો એ ભૂલ નથી — પહેલી એન્ટ્રી કરતાં જ ક્લાઉડ નકલ આપમેળે બને છે. સાચી સમસ્યામાં પટ્ટી પહેલાંની જેમ દેખાય છે.

## v1.2.206 — 2026-12-20

page weight down 91% (2.16 MB → 183 KB): inline scripts, style blocks, base64 icons and fonts now ship as separate cached files, so first load on mobile data is dramatically lighter; Content-Security-Policy fully strict at last — script-src and style-src both 'self', no 'unsafe-inline' anywhere. Same screens and same ledger; no functional or visual change.

## v1.2.205 — 2026-12-17

hide-trick trial: manifest name is blank (zero-width) so the system splash should show no name, while short_name Ansar Yuva Mandal keeps the name under the home-screen icon; verified on device only after uninstall+reinstall — if the splash still shows the name, the label is single-sourced and the fallback is name-everywhere (v1.2.204) or name-nowhere.

## v1.2.204

app name restored in the manifest so the installed icon shows its name on the home screen and in the install dialog (short_name Ansar Yuva Mandal under the icon, full name Ansar Yuva Mandal - Modasa); the system splash name is OS-controlled and may also appear — a hide-trick (blank name + visible short_name) can be tried on request.

## v1.2.203

boot splash slowed to ~3.9s + 0.42s fade so every step reads clearly; the diagonal gloss is now a continuous soft wide sheen (45% band, 90deg feathered gradient, no hard edge) that sweeps every 1.6s — one leaves as the next follows — until the splash fades; white rounded card, ICC logo and seamless handoff unchanged.

## v1.2.202

replaced maskable system-splash icon with full-bleed white 512x512 artwork (340px logo, optical center) converted from the original 1753x1753 CMYK logo via ICC SWOP v2 to sRGB (#2E3192 / #ED1C24 / #221F20, 4px outer border removed); updated app-icon-192, app-icon-512, and inline BUILTIN_LOGO from the same ICC master so system and in-app splash colors match; added seamless handoff (#0B2222 to 165deg teal gradient + upward card settle) combined with a diagonal light sheen sweep (~1.05s hold, 120ms for reduced motion).

## v1.2.201

system-splash logo now reads Ansar Yuva Mandal, with the selected rounded-card design; #0B2222 background and safe-zone preserved, launcher icons and in-app branding unchanged.

## v1.2.200

system-splash card corner radius reduced to 20px; the same logo, #0B2222 background, white card, safe-zone, launcher icons and in-app branding are preserved.

## v1.2.199

system-splash card corners are less rounded; the same logo, #0B2222 background, white card, safe-zone, launcher icons and in-app branding are preserved.

## v1.2.198

attached logo artwork is now the maskable system-splash mark, in the existing #0B2222/white-card frame and safe circle; launcher icons and in-app UI remain unchanged.

## v1.2.197

manifest name અને short_nameમાં zero-width label મૂક્યું જેથી system splashનું નામ છુપાવવાનો પ્રયાસ થાય; Home screen/install label પણ ખાલી દેખાઈ શકે અને Androidનું વર્તન device પ્રમાણે બદલાઈ શકે.

## v1.2.196

system splashના maskable iconમાં મૂળ logo artwork આશરે 18% મોટું, safe circleની અંદર અને #0B2222/સફેદ rounded card જાળવીને; નવી અલગ icon URL. app boot splash, સામાન્ય launcher icons અને બાકીની UI અસ્પર્શિત.

## v1.2.195

બધા પછીના splash પ્રયોગો કાઢીને splash CSS, boot logo art, ટૂંકું hide timing, manifest label અને icon files v1.2.186 પ્રમાણે પુનઃસ્થાપિત. ફોન સુધી update પહોંચે તે માટે નવો version/cache.

## v1.2.194

બૂટ સ્પ્લેશમાં પહેલો મોટો લોગો ધીમે હાલના કદે નાનો થાય છે; નામ/SMART LEDGER/લોડિંગ ટપકાં ક્રમે દેખાય છે. DOM તૈયાર થયા પછી ઓછામાં ઓછા 2 સેકન્ડ એનિમેશન દેખાય, ત્યારબાદ એપ ખૂલે. PWA install label ફરી દેખાય: Ansar Yuva Mandal - Modasa; Android/Samsungનું native splash OSના નિયંત્રણમાં હોવાથી ટેક્સ્ટ/ટ્રાન્ઝિશન ઉપકરણ પ્રમાણે બદલાઈ શકે.

## v1.2.193

Samsung splashમાં જૂનું ચિહ્ન જ દેખાતું હોવાથી maskable icon માટે નવો unique URL (app-icon-maskable-512-v193.png) આપ્યો, જેથી install/mint વખતે cached જૂની image ફરી ન લેવાય. manifest name અને short_name અદૃશ્ય zero-width label છે, જેથી splashમાં “Ansar Yuva Mandal - Modasa” લખાણ ન આવે; home-screen app label પણ ખાલી દેખાઈ શકે.

## v1.2.192

સિસ્ટમ સ્પ્લેશમાં બૂટ સ્પ્લેશનો એ જ લોગો વધુ મોટો કરવા maskable આઇકનનું સફેદ ગોળ કાર્ડ 80% canvas અને લોગો 75% canvas સુધી વધાર્યો; safe-zone અંદર રાખ્યો, આઇકનમાં અલગ “Ansar Yuva Mandal - Modasa” નામનું લખાણ નથી. એપનું નામ OS પોતે બતાવે તો તે અલગ છે; નવા icon માટે uninstall/reinstall જરૂરી.

## v1.2.191

ફોનના Android સિસ્ટમ સ્પ્લેશ માટે અલગ maskable 512 આઇકન પાછું ઉમેર્યું: #0B2222 પૂરી પૃષ્ઠભૂમિ, તેની ઉપર ગોળ સફેદ કાર્ડ અને કાર્ડમાં 93.5% મોટો લોગો; સામાન્ય any આઇકન અને હોમ-સ્ક્રીન માટેનાં આઇકન અલગ જ રહે.

## v1.2.190

સિસ્ટમ સ્પ્લેશ (Samsung/Android) માટે manifest માંથી maskable આઇકન કાઢી નાખ્યું અને “any” 512/192 આઇકન હવે ગોળ ખૂણાવાળું સફેદ કાર્ડ + અંદર 93.5% મોટો લોગો (પારદર્શક ખૂણા) — સિસ્ટમ સ્પ્લેશમાં લોગો 86px → ~180px અને એપના બૂટ સ્પ્લેશ જેવો જ દેખાવ; હોમ-સ્ક્રીન આઇકન સફેદ ગોળમાં નાનું કાર્ડ દેખાશે (નવેસરથી ઇન્સ્ટોલ પછી).

## v1.2.189

બૂટ સ્પ્લેશનો લોગો હવે ચોરસ (900×900, સફેદ પૅડિંગ સાથે) એટલે કાર્ડમાં ઉપર-નીચેની કાળી પટ્ટીઓ નથી અને લોગો આખા ગોળ કાર્ડમાં ભરેલો દેખાય; ફોનનું ફોર્સ-ડાર્ક પાનું કાળું ન કરે એ માટે color-scheme: only light (meta + :root) અને Samsung Internet માટે prefers-color-scheme બ્લોક.

## v1.2.188

બૂટ સ્પ્લેશ ફરી v1.2.186 જેવો: ગ્રેડિયન્ટ #0B2222→#173A3A→#0E7569, ગોળ સફેદ કાર્ડ (136–172px) + શૅડો, pop-in, SMART LEDGER + ત્રણ ટપકાં; manifest માં ડાર્ક #0B2222 અને “Ansar Yuva Mandal - Modasa” એમ જ.

## v1.2.187

બૂટ સ્પ્લેશ હવે સિસ્ટમ સ્પ્લેશ જેવો જ: ફ્લેટ #0B2222 બેકગ્રાઉન્ડ, એ જ સફેદ ચોરસ ચોકઠું/લોગો/નામનું કદ અને જગ્યા, pop-in એનિમેશન બંધ, SMART LEDGER + ટપકાં 0.25 સેકન્ડે ધીમે આવે, અને સ્પ્લેશ ~0.4 સેકન્ડ રહે.

## v1.2.186

સ્પ્લેશ મેળ: manifest.json નું પૃષ્ઠભૂમિ/થીમ રંગ #0B2222 અને નામ એપના બૂટ સ્પ્લેશ જેવું જ — સિસ્ટમ સ્પ્લેશ અને એપનો બૂટ સ્પ્લેશ એક જ સ્પ્લેશ ચાલુ હોય એવો ભાસ થાય; theme-color પણ એ જ રંગ.

## v1.2.185

Party Registration સરળ કર્યું: E+H back/progress/close header, browser/phone back, OTP resend યથાવત્, અને રજિસ્ટ્રેશનમાં પાસવર્ડ ભૂલાયો લિંક દૂર; ફોર્મ draft પાછું જતાં જળવાય.

## v1.2.184

લોગિન કાર્ડ સરળ કર્યું: લોગિન, Party રજિસ્ટ્રેશન અને જરૂરી password/account recovery જ રાખ્યાં; બિનજરૂરી Help/QR અને ઓળખ/OTPની પુનરાવર્તિત નોંધો દૂર કરી. Admin account restore (ઈમેલ OTP) યથાવત, અને નવો Admin વિકલ્પ ફક્ત પહેલું Admin ખાતું ન હોય ત્યારે જ.

## v1.2.183

Party login card: each step now shows only its own buttons (Close, one secondary link, full-width primary), so the main button no longer drops half-width below the line on a phone.

## v1.2.182

the Party help line under the card now names the control it actually has (“પાસવર્ડ ભૂલાયો?”) instead of the long-removed Set / Reset Party Password control; the old text also wrongly said the OTP goes to the mobile, when it goes to the registered e-mail.

## v1.2.179

Party self-registration now asks for the e-mail ID as a REQUIRED field: the form refuses a blank address, the server refuses it again, and step 3 is always “verify the e-mail OTP, then set your own password”. The old mobile-only path that skipped the OTP is gone, so every registered Party has a verified e-mail to recover the password with. Party email save uses a targeted Supabase CAS write and verifies the canonical snapshot read-back. Self-hosted serverના CAS writes હવે એક જ સમયે એક જ થાય છે; SSE માટે URLમાં access tokenને બદલે એક-વખત ticket છે; SMS webhook HTTPS હોવું જરૂરી છે. લોનની સીડી હવે સ્ક્રીન પર દેખાય છે — ડ્રાફ્ટ · મોકલેલી · મંજૂર · લેજરમાં · હપ્તા · પૂરી, હાલનું પગથિયું ભરેલું; એટલે “અરજી મંજૂર થઈ” અને “લોન લેજરમાં ચાલુ થઈ” વચ્ચેનો ફરક ફોર્મ ખોલતાં જ દેખાય. યાદીમાં બેજ હવે સંગ્રહનો શબ્દ નહીં, સીડીનું પગથિયું કહે છે (Pending/Accepted ને બદલે “મંજૂરી બાકી”, “હપ્તા ચાલુ”), લેજરના ફોર્મનું નામ “લોન ખાતું” થયું અને લોનનાં ૫૫ ફંક્શન હવે ત્રણ થરમાં ગણાય છે — સ્ક્રીન, સંગ્રહ, નિયમ.

## v1.2.178

લોનની સીડી હવે સ્ક્રીન પર દેખાય છે: ડ્રાફ્ટ · મોકલેલી · મંજૂર · લેજરમાં · હપ્તા · પૂરી, હાલનું પગથિયું ભરેલું, અને અટકેલી અરજી ક્યાં અટકી એ લાલ ચિપમાં; યાદીનો બેજ હવે સંગ્રહનો શબ્દ નહીં પગથિયું કહે છે; લેજરના ફોર્મનું નામ “લોન ખાતું”; લોનનાં ૫૫ ફંક્શન ત્રણ થરમાં ગણાય છે.

## v1.2.174

લોનને એક જ ઢાંચો (AYMLoanCore): એક સીડી, એક શબ્દાવલી, એક બુકિંગ દરવાજો — ડ્રાફ્ટથી પૂરી થયેલી સુધીની એક જ સીડી, એક જ શબ્દાવલી અને લેજરમાં નાખવાનો એક જ દરવાજો (AYMLoanCore), એટલે પાર્ટીની સ્ક્રીન, એડમિનનું કાર્ડ અને લેજર હવે એક જ લોનને એક જ નામ આપે છે; એડમિનની યાદી “લોન ખાતાં” અને પાર્ટીની “તમારી લોન” કહે છે, સાથે એક લીટી કે પાર્ટીની ઓનલાઇન અરજી ક્યાં દેખાય છે.

## v1.2.173

એડમિન મંજૂર કરે ત્યારે લોન ખરેખર લેજરમાં આવે છે — અગાઉ બુકિંગ જૂની “pending” સ્થિતિ સાથે માંગતું, એટલે લોન બનતી નહોતી અને ખાલી ફોર્મ ખૂલી જતું; એક જ અરજી હવે બે વાર લેજરમાં નથી નાખાતી (લેજર પોતે પણ જુએ છે કે એ અરજી પહેલેથી બુક થઈ છે) અને નિષ્ફળ ગયેલી ક્લાઉડ-નોંધ ફરી દબાવતાં સુધરી જાય છે; લેજરમાં નાખ્યા પછી અરજી સર્વર પર “લેજરમાં નાખેલી” થઈ જાય છે, એટલે એ “બાકી” રહીને બીજી લોનનું નિમંત્રણ નથી આપતી; ફોન પર આંગળીથી કરેલી સહી હવે ખરેખર સેવ થાય છે અને એડમિનના લેજર ફોર્મ સુધી પહોંચે છે (અગાઉ ખાનું જ ખૂલતું નહોતું), ફોર્મ ખોલતાં સહી ભૂંસાતી નથી અને “✍️ સહી કરો” બટન પણ રહે છે; જામીન ફેરફારની અરજી “લેજર ફોર્મમાં ખોલો” થી હવે ખરેખર ભરાઈને ખૂલે છે — જૂના જામીનનું ☑ અને નવા જામીનની વિગત સાથે.

## v1.2.172

પાર્ટીની ઓનલાઇન લોન અરજી લેજરની “લોન અરજીઓ” યાદીમાં પણ દેખાય છે, યાદીની ઉપર એક કાર્ડમાં ફોર્મ નંબર, તારીખ, નામ, રકમ અને સ્થિતિ સાથે.

## v1.2.171

એડમિનની અરજીની યાદી હવે પોતે કહે છે કે સર્વર પર કેટલી અરજી બાકી છે — “હજુ કોઈ અરજી આવી નથી” ત્યારે જ દેખાય જ્યારે સર્વર પણ એ જ કહે, યાદી ખાલી પણ સર્વર પર અરજી હોય તો સ્ક્રીન કારણ લખે, “🔄 તાજું કરો” બટન છે, યાદી જાતે ૪૫ સેકન્ડે તાજી થાય છે અને રદ થયેલી અરજી એક ટિક પાછળ રહે છે; એ જ સ્ક્રીન પર “🔔 નવી અરજીની ફોન સૂચના” ચાલુ કરવાનું ટિક છે, જે કહે છે ચાલુ છે કે બંધ, કેટલા ડિવાઇસ નોંધાયા છે અને iPhone પર શું કરવું; પાર્ટીની એક લોન અરજી બાકી હોય તો ફોર્મ પર જ તેનો નંબર લખાય છે; અને પાર્ટી અરજીઓનું ટાઇલ સીધું બાકી અરજીઓની યાદી ખોલે છે, મેનુ નહીં.

## v1.2.170

મંજૂર થયેલી લોન હવે એક જ ટચમાં લેજરમાં ઊઠે છે — “⚡ એક ક્લિકમાં લેજરમાં નાખો” દબાવતાં લોન રેકોર્ડ, ખર્ચ એન્ટ્રી અને હપ્તા પત્રક જાતે બને છે અને અરજી પર “✅ લેજરમાં નાખેલી” ટકી રહે છે (એડમિન જ, એક જ વાર); અને બંને બાજુ ફોન પર સૂચના આવે છે — પાર્ટી અરજી મોકલે ત્યારે એડમિન/ચકાસનારને, અને નિર્ણય થાય ત્યારે પાર્ટીને; સૂચનામાં રકમ, નામ કે નોંધ જતાં નથી, ફક્ત “કામ બાકી છે” કે “તમારો નિર્ણય આવ્યો છે”. અરજી હવે પોતાનો નંબર ધરાવે છે (AYM-LN-2026-0001) અને દરેક સ્થિતિ-બદલાવ — કોણે, ક્યારે, કઈ નોંધ સાથે — પાર્ટીની સ્ક્રીન પર દાણા-દાણા દેખાય છે; મંજૂર કે નામંજૂર થયેલી અરજી પાછી ખૂલે નહીં, એટલે બે વ્યક્તિ એક જ લોન બે વાર મંજૂર કરી શકે નહીં; એક જ પ્રકારની બીજી અરજી બાકી હોય તો નવી મોકલાતી નથી; નિર્ણય પહેલાં પાર્ટી પોતાની અરજી પાછી ખેંચી શકે છે અને નામંજૂર થયેલી અરજીની વિગતો ભરેલી જ ફરી ખૂલે છે; દરેક અરજી પર અપેક્ષિત નિર્ણયની તારીખ પણ દેખાય છે.

## v1.2.168

લોન ફોર્મ અને જામીન ફેરફાર ભરતી વખતે પાર્ટી હવે જામીનદારનું નામ યાદીમાંથી પસંદ કરી શકે છે — નામ સાથે એનો મોબાઇલ અને સરનામું જાતે ભરાઈ જાય છે; યાદી સર્વર પરથી એક જ નાના ફંક્શનથી આવે છે (aym_party_directory) અને એમાં ફક્ત ત્રણ વસ્તુ આપે છે — નામ, મોબાઇલ, સરનામું; ઈમેલ, વ્યવસાય કે હિસાબની એક પણ વિગત બહાર જતી નથી; ફંક્શન ફક્ત એ જ લેજરના સક્રિય પાર્ટી માટે ખુલે છે જે પોતે સાઇન-ઇન હોય, અને યાદી ફોનમાં છ કલાક સુધી સેવ રહે છે.

## v1.2.167

ઓનલાઇન ફોર્મ હવે અધૂરો મોકલાવો પણ સંભાળે છે: ઇન્ટરનેટ ન હોય તો ભરેલી અરજી ફોનમાં ઊભી રહે છે — "📴 અરજી ફોનમાં સેવ થઈ છે" — અને ઇન્ટરનેટ આવતાં જ જાતે મોકલાઈ જાય છે (કે "📤 હવે મોકલો" દબાવીને તરત); મોકલ્યા પછી દરેક અરજી પર ત્રણ ડગમાં દેખાય છે — મોકલાયું → એડમિને જોયું → નિર્ણય (મંજૂર/નામંજૂર); અને લોન લેનાર હવે ફોન પર આંગળીથી સહી કરી શકે છે — સહી ઝલકમાં પણ દેખાય અને એડમિનના લેજર ફોર્મ પર પણ પહોંચે; સહી ચિત્ર નહીં પણ લીટીઓ તરીકે જાય છે, એટલે આખી અરજી સર્વરની ૧૨ KB મર્યાદામાં જ રહે છે.

## v1.2.166

ઓનલાઇન ફોર્મ હવે ફોન માટે બન્યું છે — અડધું ભરેલું ફોર્મ ફોનમાં જળવાઈ રહે છે (એપ બંધ થાય તો પણ) અને પાછું ખોલતાં "તમે અધૂરું છોડેલું ફોર્મ પાછું લાવ્યું છે" કહીને પેહલા ભરેલું પાછું આપે છે, નવેસરથી શરૂ કરવાનો વિકલ્પ સાથે; ફોર્મની ઉપર ચાર પગથિયાં (વિગત · લોન રકમ · જામીન · શરતો) દેખાય છે અને જે પૂરું થાય એ લીલું થાય છે; એડમિનના ખાનગી ખાનાં (અરજી નંબર, ફાઇલ ચાર્જ, ચેક નંબર, પાસ તારીખ) પાર્ટીના ફોર્મ પરથી હટી ગયાં છે; મોકલતાં પહેલાં "ઝલક" સ્ક્રીન બધું બતાવે છે — અરજદાર, મોબાઇલ, સરનામું, લોન રકમ, હપ્તા, જામીનદાર — પાછા જવાનું મન થાય તો ફોર્મ ખુલ્લું જ રહે છે; અને કંઈ ખોટું હોય તો સંદેશ એ ખાનાને લાલ કરીને ત્યાં જ લઈ જાય છે, ફક્ત ભૂલનો ટોસ્ટ નહીં.

## v1.2.165

જ્યાં પણ પાર્ટીનું નામ દેખાય છે ત્યાં હવે આખું નામ દેખાય છે: એક જ મોબાઇલ ધરાવતા બે રેકોર્ડ વચ્ચે પસંદ કરવાની યાદીમાં (ABBAS A. ને બદલે ABBAS GULMOHAMMED ANSARI), પાસવર્ડ રીસેટની યાદીમાં અને રજિસ્ટ્રેશન ફોર્મના પૂર્વભરણમાં; સરનામું, વ્યવસાય અને પૂરું ઈમેલ હજી પણ OTP પહેલાં દેખાતું નથી;

## v1.2.164

એક જ મોબાઇલ નંબર અથવા ઈમેલ એક કરતા વધુ Party રેકોર્ડમાં હોઈ શકે છે, અને હવે એ ભૂલ નથી: રજિસ્ટ્રેશન કે પાસવર્ડ રીસેટ વખતે સર્વર માસ્ક કરેલી યાદી આપે છે (તમે કયા રેકોર્ડ છો?), Party પોતાનો રેકોર્ડ પસંદ કરે છે, અને એ પસંદગી (party_ref) રજિસ્ટ્રેશન, OTP ચકાસણી અને પાસવર્ડ સુધી સાથે ચાલે છે — OTP હજી પણ એ જ રેકોર્ડના ઈમેલ પર જાય છે, બીજી Party વિશે કંઈ ખુલતું નથી, અને એડમિને duplicate સુધારવાની ફરજ પડતી નથી;

## v1.2.163

a Party's name written in English is stored and shown in capitals, while a Gujarati name is left exactly as typed and a mixed name is never guessed at; the same rule repairs an older ledger once, on both the phone and the server, without touching updated_at so it can never win a sync race; the Party registration form asks for the date of birth: it is checked before it leaves the phone, refused if it is in the future or before 1900, and stored on the ledger's own party object as birthDate so the Admin sees it where he sees every other party field; the Party's own applications are on his dashboard with their count and their status, a form he has just sent opens his list instead of a home screen that never mentions it, every card says who decided and when, and the Admin and the member he authorised both decide and both see the other's decision; the Admin can hand the reviewing job to a member: the flag rides on the membership, the applications open for him, the ledger does not, and every decision carries the name of the person who made it; the Admin's inbox now opens a Party application as a filled ledger form (the filler and the loan-slab lookup were never reachable from the Party module, so it opened blank and refused to save), the applicant's name comes from the application, and one unreadable row no longer empties the list; a Party's loan or guarantor form now really reaches the Admin (the form readers were never on window, so every submission died on the phone), the ledger save itself refuses to keep a Party form on a read-only page, and the inbox shows how many forms wait; approving a loan opens the ledger form it needs, and accepting it tells the Party, on his own application, that the loan is now in his account; a Party who registers is given the membership that lets him write, every refusal speaks his own language, and a loan application is checked before it leaves the phone; the Admin waiting badge survives a proxy that refuses the count header;

## v1.2.154

the Admin hears a Party within four seconds (and instantly on the realtime ring), and an open screen moves instead of waiting;

## v1.2.152

the account tabs are really gone from a Party page;

## v1.2.151

the floating request pill is gone for every role;

## v1.2.150

a Party page carries only a Party's chrome (no account tabs, the sync dot alone, nothing clipped);

## v1.2.149

the Party dashboard shows Outstanding, Income and Expense together;

## v1.2.148

a Party header keeps only the sync dot;

## v1.2.147

Party registration step 3 no longer answers HTTP 500, and a failure now names its cause;

## v1.2.146

the clear-marks tool now covers every kind of delete mark;

## v1.2.145

delete marks, cloud purge of deleted Parties, 30-day recycle bin

