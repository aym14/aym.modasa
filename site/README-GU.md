# AYM Smart Ledger v1.2.84

Settings → Cloud Syncમાં Supabase મુખ્ય ledger provider છે. Admin email પર OTP મંગાવી તે ચકાસ્યા પછી જ સક્રિય organization Adminને access મળે છે. Party login/OTP તેની અલગ પ્રક્રિયા છે. અન્ય trusted Admin devices માટે દરેક device પર Supabase Auth sign-in જરૂરી છે.

Manual Pull cloud અને local records merge કરે છે. Network/permissionથી cloud read નિષ્ફળ જાય તો તેને ખાલી cloud માનાતો નથી; concurrent ફેરફારો ત્રણ પ્રયાસમાં સરખા ન થાય તો sync error બતાવે છે.

સફળ Supabase Sync પછી optional GitHub checkboxથી snapshot એક અલગ Private Repositoryમાં backup થાય છે. Token આ browserમાં રાખવામાં આવે છે; Join QRમાં તે સામેલ થઈ શકે છે. QR ફક્ત વિશ્વાસપાત્ર Admin deviceને આપો.

સ્થાનિક JSON backup/restore Settings → Backup and restoreમાં છે. Restore target deviceનો હાલનો ડેટા બદલે છે.

Setup અને migration માટે package rootમાં `supabase/README-GU.md` જુઓ.

## Party portal SQL તપાસ

`supabase/tests/party-portal.sql` Dashboard → SQL Editorમાં project owner તરીકે ચલાવો. તે આઇસોલેશન ટેસ્ટ છે: આઇડેન્ટિટી મેપિંગ, પોતાના જ records, બીજા Partyનો deny, Adminની private fields છૂટી ન જાય, Party પાસે write privilege ન રહ્યું — બધું એક જ transactionમાં તપાસી છેલ્લે `rollback` કરે છે, એટલે કોઈ નમૂનો ડેટા સચવાતો નથી. નવા migration પછી તે ફરી ચલાવો.

ફીક્સ રાઉન્ડ (2026-11-28): જામીન પૂલમાં નામની કી હવે અવકાશ-અસંવેદનશીલ છે (બે-શબ્દો અને ગુજરાતી નામો સુરક્ષિત, Admin નો સ્થાનિક ફેરફાર બચે છે, `'Suresh  Shah'` એક જ વ્યક્તિ), Loan અને Guarantor-Change ફોર્મની datalist એ જ કી વાપરે છે, સંદેશની subject 120 અને body 4000 અક્ષરની DB મર્યાદા સાથે બંધાય છે (મોટો સંદેશ તરત સ્પષ્ટ દોષ બતાવે છે), અને `aym_rebuild_party_portal()` અધૂરા કે વિદેશી snapshot payloadથી પોતાનો પ્રોજેક્શન સાફ કરતું નથી. `node tools/guarantor-pool.test.cjs` આ જ પરિસ્થિતિઓ ચકાસે છે.
- બીજો ફીક્સ રાઉન્ડ (2026-11-28): `202611280004_aym_party_portal_request_guards.sql` — `aym_submit_party_request` હવે Party નું નામ 160 અક્ષર પર ક્લેમ્પ કરે છે (લાંબા Admin-નામથી વિનંતી 23514 થી ન મરે) અને authorisation પ્રોજેક્શન row ની હાજરીથી નક્કી થાય છે; `aym_update_my_party_profile` નામ 1–160 સ્વીકારે છે (અગાઉ 3 અક્ષરનું floor 2-અક્ષરના નામવાળા Party ને બંધ કરતું). Admin push માં CAS ટકરાય તો `syncPushToCloud` હવે remote pull+merge કરી 3 વાર ફરી પ્રયાસ કરે છે. કેશ નામ `v1.2.100-party-portal-complete-3`.

## GitHub Pages ફાઇલો

`index.html`, `manifest.json`, `sw.js`, `icons/` અને `licensing-config.json`ને Pagesના rootમાં રાખો.
