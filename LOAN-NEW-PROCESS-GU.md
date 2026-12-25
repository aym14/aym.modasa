# નવી લોન પ્રક્રિયા — સંપૂર્ણ ડિઝાઇન દરખાસ્ત (Party + Admin)

> **સ્થિતિ: દરખાસ્ત માત્ર — એપમાં હજુ કંઈ લાગુ કર્યું નથી.**
> આ દસ્તાવેજ મંજૂર થાય પછી જ અમલ (implementation) શરૂ થશે.
> જૂના રિવ્યૂના મુદ્દા B1–B21 દરેકનો નવી ડિઝાઇનમાં ઉકેલ §10 માં mapping સાથે આપ્યો છે.

---

## 1. ડિઝાઇન સિદ્ધાંતો (6 નિયમો)

1. **એક સત્ય, એક ગણતરી** — લોનની દરેક રકમ એક જ શુદ્ધ (pure) એન્જિનમાંથી આવે. Party ફોન, Admin ફોન અને ડેસ્કટૉપ ત્રણેય એક જ ફંક્શન વાપરે; સર્વર ફક્ત raw હકીકતો (રકમ, તારીખ, ચૂકવણી) સાચવે, ગણેલો બેલેન્સ ક્યારેય નહીં.
2. **પૈસા = પૂર્ણાંક પૈસા** — બધી ગણતરી પૈસામાં (integer paise), floating ભૂલ નહીં.
3. **Config પણ sync થાય** — લોન સેટિંગ્સ (દંડ %, dueDay, cap વગેરે) snapshotમાં `loanCfg` તરીકે બધા ડિવાઇસ + Party portal સુધી એકસરખા જાય. Device-local settings લોન માટે હટાવાય.
4. **Append-only પૈસા** — ચૂકવણી/માફી ક્યારેય ડિલીટ નહીં; ભૂલ હોય તો "void" (સુધારો-એન્ટ્રી) બને. ડિલીટ = tombstone કે જે sync થાય.
5. **Server પણ નિયમ જાણે** — જે નિયમ server પર લાગુ થઈ શકે (સ્લેબ-મેચ, guarantor સંખ્યા, terms, એક-ચાલુ-લોન) તે server RPCમાં પણ ચેક થાય. Client-માત્ર ચેકને "સગવડ" ગણાય, "સુરક્ષા" નહીં.
6. **દરેક લોન પોતાના નિયમો સાથે જન્મે** — બુકિંગ વખતે તે વખતના cfg/slabની નકલ (snapshot) લોન પર સ્ટેમ્પ થાય. પછી સેટિંગ બદલાય તો જૂની લોનનો હિસાબ ન બદલાય.

---

## 2. ડેટા મોડેલ (નવું, ફક્ત additive — જૂનો ડેટા તૂટતો નથી)

### 2.1 `loanCfg` (sync થતો config — snapshotમાં નવો ટોપ-લેવલ ભાગ)
```
penaltyPercent, dueDay, cutoffDay, assessDay, graceDays,
penaltyCapMonths (ડિફોલ્ટ 3 — નિર્ણય D2), 
oneActiveLoanPerMember (1),
cfgVersion (દરેક save પર +1), updatedAt
```
`getCloudDataPayload`માં `loanPlans/loanTerms` સાથે `loanCfg` પણ જાય; `applyCloudData`માં cfgVersion વધુ હોય તે જીતે. Session-copy લિસ્ટમાંથી `fm_loan_settings_v1` હટાવાય.

### 2.2 `loanSlabs` (સ્લેબ — index નહીં, slabId)
```
slabId (स्थायी), amount, fileCharge, installments, installmentAmount,
lastAmount (server/validate: (n−1)×ia+la=amount), guarantors (1..5 કોઈ પણ),
land, isActive (soft-delete: જૂના ફોર્મ્સ માટે અદૃશ્ય, snapshot ફોર્મ્સ અસરમુક્ત)
```
સ્લેબ ડિલીટ = `isActive=false` (splice નહીં) → planIdx ખસવાનો પ્રશ્ન જ નથી.

### 2.3 લોન ફોર્મ (application)
```
id, comNo/ form_number, partyId, slabId, planSnapshot (immutable),
amount..., guarantors[] (partyId+નામ+mobile),
termsAcceptedAt (timestamp), status, revision (merge માટે),
statusHistory[] (દરેક નિર્ણય: કોણ, ક્યારે, નોંધ),
cloudFormId (ક્લાઉડ હોય તો), idempotencyKey
```
**બુકિંગ પહેલાં કોઈ ledger entry બનતી જ નથી** — જૂની pending-entry + fixpack-cleanup hack હટાવાય.

### 2.4 લોન ખાતું (moduleRecord — નામ અંદરથી loanAccount)
```
id, partyId, loanFormId, slabSnapshot, ruleSnapshot {penaltyPercent, dueDay,
cutoffDay, assessDay, graceDays, penaltyCapMonths, engineVersion},
principal, payments[] (append-only), waivers[] (append-only),
status: active|closed|void, revision
```
- `payments[]`: `{paymentId, date, amountPaise, mode, kind: auto|penalty|principal, targetInstallmentKey?, balanceAfterPaise, voidedBy?}`
- `waivers[]`: `{waiverId, date, amountPaise, by, reason}` — scalar `penaltyWaived` બદલે યાદી (audit + portal બંને માટે).
- `balanceAfterPaise` દરેક ચૂકવણીએ સ્ટેમ્પ થાય → રસીદ સ્થિર રહે (B17 બંધ).

### 2.5 Tombstones
ડિલીટ થયેલ દરેક loanForm/loanAccount/GC-form માટે snapshotમાં `loanTombstones: {id, deletedAt, rev}`. Merge બંને બાજુ જુએ છે. 90 દિવસ પછી સાફ.

---

## 3. એકમાત્ર ગણતરી એન્જિન — `calcLoan()` (logic બદલાય છે)

**Input:** loanAccount + cfgSnapshot + asOfDate. **Output:** schedule[], principalDue, penaltyDue, waivedTotal, totalDue, closed?.

નવા નિયમો:
1. **દંડનો આધાર = આખો હપ્તો** (D1 અંતિમ નિર્ણય). ₹1,000 હપ્તામાં ₹999 ભર્યા હોય તો પણ દંડ ₹1,000 પર 20% = ₹200. (એન્જિન `remaining` mode પણ support કરે છે; પસંદગી cfg + snapshot પર.)
2. ચૂકેલી બાકી રકમ પછીના મહિને **એક** extension બને; દરેક attempt પર ફક્ત તે attemptની બાકી રકમ પર દંડ.
3. **Penalty cap**: D2 નિર્ણય — **અમર્યાદિત** (cap લાગુ નહીં; engine માં configurable રહે છે, cfg 0 = unlimited).
4. **Allocation**: ચૂકવણી તારીખથી sort; ડિફોલ્ટ FIFO; ઇચ્છા હોય તો `targetInstallmentKey` સ્પષ્ટ આપી શકાય (Admin payment સ્ક્રીનએ preview સાથે).
5. **Waiver**: `penaltyDue = max(0, કુલદંડ − sum(waivers))`.
6. **રાઉન્ડિંગ**: દરેક attempt દીઠ half-up, પૈસા-પૂર્ણાંક.
7. `totalDue = principalDue + penaltyDue`; બંને 0 → closed.

એન્જિન એક નવા શુદ્ધ મોડ્યુલમાં (`modules/aym-loan-engine-v2.js`, AYMLoanCoreની જેમ vm-test થઈ શકે તેવું) — Party અને Admin બંને એ જ વાપરે. જૂના લોન પર `engineVersion` સ્ટેમ્પ થયેલો હોવાથી જૂના લોન જૂના નિયમે જ રહે (D5 નિર્ણય).

---

## 4. Party પ્રક્રિયા (નવી, પગલું-દર-પગલું)

1. **લૉગિન પછી ડેશબોર્ડ**: પોતાની active લોન (જો હોય) + બાકી અરજીઓ સ્ટેજ-સીડી (submitted→reviewing→approved→booked→repaying→closed) સાથે. Portal પ્રોજેક્શનમાં હવે `loanCfg` + slabs પણ આવે છે એટલે Partyને દેખાતા આંકડા Adminથી મેળ ખાય (B2 બંધ).
2. **નવી અરજી**:
   - સ્લેબ ગ્રિડ (sync થયેલા slabId પ્રમાણે; guarantor સંખ્યા slab પ્રમાણે 1–5, કોઈ hardcode-2 નહીં → B15 બંધ).
   - જો `oneActiveLoanPerMember` અને active લોન બાકી હોય તો ભરતા પહેલાં જ સ્પષ્ટ સંદેશ (server પણ booking વખતે અટકાવે → B21).
   - પ્રોફાઇલ autofill; જામીનદાર picker (directory + મફત નામ), દરેક slot પર live પાત્રતા hint.
   - શરતો વાંચી checkbox → `termsAcceptedAt` ટાઈમસ્ટેમ્પ સાથે મોકલાય (server ચેક કરે → B7).
   - સહી: strokes downsample થાય જેથી payload server-limit (12KB) ની અંદર રહે; client મોકલતાં પહેલાં byte-ચેક.
3. **મોકલવું**: `Idempotency-Key` સાથે RPC. ઑફલાઇન હોય તો queueમાં એ જ key સાથે (બેવડું submit = એક જ અરજી). Server: slab-મેચ + guarantor સંખ્યા == slab + mobile regex + terms + એક-ખુલ્લી-અરજી + (snapshotમાંથી) ચાલુ લોન ચેક → મંજૂર હોય તો જ insert; નંબર server-counterથી.
4. **સ્થિતિ જોવી**: નિર્ણય + નોંધ, withdraw (ખુલ્લી અરજી પર), reject પછી "સુધારી ફરી મોકલો" (જૂની વિગત prefill).
5. **બુકિંગ પછી**: લોન કાર્ડમાં schedule, હપ્તા-દીઠ સ્થિતિ, દંડની વિગત (waivers સહિત — B1 બંધ), કુલ બાકી (as-of આજ), રસીદ ડાઉનલોડ. ચૂકવણી હજુ Admin પાસે જ (D6).

## 5. Admin પ્રક્રિયા (નવી)

1. **સેટિંગ્સ**: સ્લેબ CRUD (slabId દ્વારા, soft-delete), guarantor સંખ્યા 1–5, શરતો, અને loanCfg (penalty %, due/cutoff/assess, grace, cap, એક-ચાલુ-લોન) — બધું **એક જ save = બધા ડિવાઇસ + Party** સુધી (B2 બંધ). દરેક saveએ `cfgVersion++`.
2. **ઇનબોક્સ/સમીક્ષા**: અરજી ખોલે → server-validated badge (slab/guarantor/terms OK કે કેમ) → નિર્ણય: reviewing / approved / rejected + નોંધ. State-machine server trigger + Core MOVES એક જ યાદી વાપરે (B20 બંધ: reviewing→pending બંને જગ્યાએ અથવા ક્યાંય નહીં — D-નિર્ણય તરીકે pending પાછું મોકલવાનું ચાલુ રાખવું).
3. **બુકિંગ (એક ક્લિક)**: `createLoanAccount(form)` એકમાત્ર core ફંક્શન —
   - ફરી ચકાસે: slab snapshot મળે છે, guarantors >= slab.guarantors, આ સભ્યની **ચાલુ લોન નથી** (તાજું snapshot), cloudFormIdથી પહેલેથી નથી બન્યું (idempotent).
   - એક જ persistમાં: loanAccount + given entry + ruleSnapshot સ્ટેમ્પ; પછી server mark-applied (RPC snapshotમાં entry છે કે નહીં ચેક કરે) + Partyને push.
   - **સ્થાનિક મેન્યુઅલ ફોર્મ અને ક્લાઉડ અરજી એક જ core વાપરે.** એન્ટ્રી-ફોર્મના direct-loan રસ્તો આ core વાપરે અથવા બંધ (D4).
4. **વસૂલાત**: Payment સ્ક્રીનએ પહેલા **preview** (આ ચૂકવણીથી મુદ્દલ કેટલું, દંડ કેટલો ઘટશે), પછી confirm. Overpay → confirm. Payment + income entry એક transactionમાં; રસીદ `balanceAfter` થી સ્થિર (B17 બંધ).
5. **દંડ માફી**: ફક્ત Admin, કારણ નોંધવું ફરજિયાત; waiver entry બને → portalમાં દેખાય (B1).
6. **જામીનદાર ફેરફાર**: ક્લાઉડ અરજી approve થતાં **server RPC `aym_apply_guarantor_change`** એક જ transactionમાં: snapshotના સંબંધિત loanAccountના guarantors બદલે + ફોર્મ applied માર્ક + event લખે (B16 બંધ). સ્થાનિક GC ફોર્મ એ જ `applyGuarantorChange()` core વાપરે, ત્રણ જગ્યાએ લખાણ નહીં.
7. **ડિલીટ/void**: ખુલ્લી (draft/pending) અરજી: માલિક/Admin tombstoneથી ડિલીટ. બુક થયેલી લોન: **hard-delete નહીં** — "Void લોન" (કારણ ફરજિયાત) reversals સાથે status=void; snapshot syncથી બધા ડિવાઇસ પર દેખાય (B3 બંધ). સામાન્ય એન્ટ્રી-સ્ક્રીનથી લોન-લિંક્ડ એન્ટ્રી ડિલીટ કરતાં અટકાવાય/ચેતવણી + void-flow તરફ દોરાય (B8 બંધ).
8. **રિપોર્ટ/રિમાઇન્ડર**: બધા આંકડા `calcLoan(today)` થી; CSV ડેટાથી બને (DOM-scrape નહીં); યાદીનો "કુલ" ફક્ત active લોનનો (B18 બંધ). રિમાઇન્ડર cfgમાંથી (reminderDays) બધા ડિવાઇસે એકસરખું.

## 6. Sync નવી ડિઝાઇન

| બાબત | જૂનું | નવું |
|---|---|---|
| loanCfg | localStorage | snapshot + cfgVersion merge |
| ચૂકવણી merge | record-level last-writer (એક ગુમાવે) | payments **paymentId union** (append-only, ક્યારેય ન ગુમાવે) |
| waivers | scalar, sync જ નહીં | waiverId union + portalમાં |
| ડિલીટ | mergeમાં પાછું આવે | tombstone merge |
| comNo | local max+1 (અથડામણ) | બુકિંગ વખતે snapshot-counter; ક્લાઉડ નંબર serverનો (B10 મોટે ભાગે બંધ; offline-index નંબર label માત્ર) |
| Party projection | penaltyWaived ખૂટે | `waivers`, `loanCfg`, slabs + `balanceAfter` |

## 7. Server ફેરફારો (નવી migrations — જૂની ક્યારેય ન બદલાય)

1. `..._loan_portal_projection_v2.sql` — portal buildમાં waivers/loanCfg/slabs ઉમેરો (pick_fields વિસ્તારો).
2. `..._loan_submit_validation.sql` — `aym_submit_party_form`માં: snapshot slabsથી slab-મેચ, guarantor સંખ્યા == slab.guarantors, `termsAcceptedAt` હાજર, mobile regex, snapshotમાં partyની ચાલુ લોન હોય તો નકાર (oneActiveLoan), idempotency-key unique.
3. `..._guarantor_change_apply.sql` — `aym_apply_guarantor_change(org, form_id)` transactional snapshot update (060008નો fail-closed guard પછી આ RPC જ એકમાત્ર રસ્તો).
4. `..._loan_booking_mark_check.sql` — mark-applied વખતે snapshotમાં આપેલ entryId ખરેખર છે કે નહીં ચેક.
5. State-machine: trigger અને Core MOVES એક યાદી (reviewing↔pending સમાવેશ/બાકાત સ્પષ્ટ).

## 8. અમલ યોજના (PR-દીઠ, દરેક PR ટેસ્ટ સાથે)

| PR | કામ | B-મુદ્દા |
|---|---|---|
| PR-1 | એન્જિન v2 (શુદ્ધ મોડ્યુલ) + golden tests (₹1-short, cap, FIFO, waiver) | B4, B5 |
| PR-2 | loanCfg sync + portal projection (waivers, slabs) + db tests | B1, B2 |
| PR-3 | Submit validation server + payload guarantor-from-slab + signature size-guard | B7, B15 |
| PR-4 | Booking core એકીકરણ + એક-ચાલુ-લોન (બધા રસ્તે) + entry-direct રસ્તો core/બંધ | B12, B21 |
| PR-5 | GC atomic RPC + mark-check + state-machine એકીકરણ | B16, B20, B9 |
| PR-6 | Tombstone/union merge + void-flow + receipt balanceAfter + list totals | B3, B8, B17, B18 |
| PR-7 | Fixpackના હાનિકારક wrap હટાવવા (B6 propagation, comNo seq, pending-entry hack) + સફાઈ | B6, B10, B19 |

દરેક PR: `npm test` + `test:db` + lint green, version bump, CHANGELOG (EN+GU).

**Rollback:** ફેરફારો additive છે; એન્જિન v2 `engineVersion` સ્ટેમ્પથી ચાલે — જૂના લોન flag વગર જૂના નિયમે રહે, rollbackમાં નવી લોન જૂના એન્જિને પાછી આવી શકે (payments/waivers યાદીઓ additive હોવાથી ડેટા ન ગુમાવે).

## 9. ટેસ્ટ યોજના (નવા golden કેસ)

- ₹999/₹1,000 → દંડ ₹0.20 (પૈસા: 20) — B4 golden.
- Cap 3: ચોથી missed પર દંડ ન વધે.
- બે ડિવાઇસ merge simulation: બંનેની ચૂકવણી unionમાં જીવે; tombstone બંને બાજુ જીતે.
- Portal projection: waivers + loanCfg હાજર (db test).
- Submit RPC: slab-બહાર રકમ, ઓછા guarantor, terms વગર → 22023 Gujarati-mappable; ચાલુ લોન હોય તો નકાર.
- GC RPC: snapshot guarantors બદલાય + applied એક transactionમાં; બીજી વાર call = already.
- Booking idempotency: બે વાર book = એક જ loanAccount.

## 10. જૂની ભૂલ → નવી ડિઝાઇન mapping (B1–B21)

| # | મુદ્દો | નવો ઉકેલ |
|---|---|---|
| B1 | penaltyWaived portalમાં નથી | waivers[] યાદી + projection (§2.4, M1) |
| B2 | LOAN_CFG device-local | loanCfg sync + cfgVersion (§2.1) |
| B3 | ડિલીટ resurrection | tombstones + union merge (§2.5, §6) |
| B4 | ₹1 પર આખો દંડ + unlimited | બાકી-રકમ આધાર + cap (§3) |
| B5 | FIFO intent | targetInstallmentKey વિકલ્પ + preview (§3.4) |
| B6 | એક એડિટ = બધી લોન પર % | wrap હટાવાય; % ફક્ત ruleSnapshot (§8 PR-7) |
| B7 | Server validation છૂટું | M2 પૂર્ણ validation (§7.2) |
| B8 | Entry-deleteથી orphan | loan-linked delete અટકાવાય; void-flow (§5.7) |
| B9 | Name-matchથી ખોટો mark | mark વખતે snapshot entry-check + cloudFormId જ રસ્તો (M4) |
| B10 | comNo અથડામણ | snapshot-counter + server નંબર (§6) |
| B11 | Guarantor eligibility client-only | booking વખતે coreમાં ફરી ચેક (§5.3) |
| B12 | Direct-entry bypass | એક જ createLoanAccount core (D4) |
| B13 | Silent failures | mark-fail = inboxમાં દેખાતો pending-book ટાસ્ક |
| B14 | Viewer canFill | role-matrix ડિફોલ્ટ OK; booking coreમાં role ચેક (§5.3) |
| B15 | Guarantor max-2 hardcode | slab.guarantors પ્રમાણે (§4.2) |
| B16 | Cloud GC apply અધૂરું | M3 atomic RPC (§5.6) |
| B17 | Receipt balance આજનું | balanceAfter સ્ટેમ્પ (§2.4) |
| B18 | List total ભ્રામક | ફક્ત active લોનનો કુલ (§5.8) |
| B19 | Slab index-આધાર | slabId + soft-delete (§2.2) |
| B20 | MOVES mismatch | એક state-machine (§7.5) |
| B21 | એક-લોન નિયમ અધૂરો | submit + booking બંને સ્તરે (§4.2, §5.3) |

## 11. નિર્ણયો (D1–D6) — વપરાશકર્તાએ આપેલા

- **D1 દંડનો આધાર**: ✅ **આખો હપ્તો** (અંતિમ સ્પષ્ટતા: "₹999 ભર્યા હોય તો પણ આખા
  ₹1,000 પર 20% દંડ = ₹200"). એન્જિનમાં બંને mode છે; `loanCfg.penaltyBase='full'`
  default, નવી લોનના snapshot પર stamp થાય છે.
- **D2 દંડ cap**: ✅ **અમર્યાદિત** (cap લાગુ નહીં). એન્જિનમાં `penaltyCapAttempts`
  configurable રહે છે; cfg મુજબ 0 = unlimited, snapshot એ જ semantics stamp કરે છે.
- **D3 એક-ચાલુ-લોન**: ✅ **કડક + Admin-exception** (કારણ નોંધવું ફરજિયાત).
- **D4 Direct-entry લોન રસ્તો**: ✅ **core-ચેક સાથે ચાલુ**.
- **D5 જૂની લોન**: ✅ **ફક્ત નવી લોન પર** નવા નિયમો (engineVersion સ્ટેમ્પ).
- **D6 Party ઓનલાઇન ચૂકવણી**: ✅ આ રાઉન્ડમાં **બહાર** — વસૂલાત Admin પાસે જ.

## 12. અમલ પ્રગતિ (Step-by-Step)

- **Step 1 ✅**: `modules/aym-loan-engine-v2.js` શુદ્ધ એન્જિન +
  `tools/loan-engine-v2.test.cjs` (12 golden કેસ). B4 ના આંકડા: ₹1 બાકી પર
  જૂનો દંડ ₹200/attempt → નવો ₹0.20/attempt. જૂના એન્જિનને હાથ લગાડ્યો નથી.
- **Step 2 ✅**: `loanCfg` (cfgVersion સહિત) cloud payloadમાં + version-merge
  adoption + backup-restore adoption (registry.js); દરેક settings-save પર
  `cfgVersion++` + `updatedAt`. નવી migration
  `20261225130000_aym_loan_cfg_portal_v2.sql`: portal પ્રોજેક્શનમાં shared
  `loanCfg` (whitelist) + own recordsમાં `waivers`/`penaltyWaived`.
  `test:db` 46 migrations + 4 SQL tests green (નવો `loan-portal-cfg-v2.sql`),
  `tools/loan-cfg-sync.test.cjs` PASS. **Live DB પર migration હજુ લાગુ નથી** —
  deploy/integration stepમાં લાગશે. B1 (data-flow) + B2 બંધ; Party-UI માં
  વપરાશ Step 3+ (engine wiring) માં આવશે.
- **Step 3 ✅**: Server submit validation — નવી migration
  `20261225131000_aym_loan_submit_validation.sql` (`aym_submit_party_form` માં
  slab-match, guarantor-count == slab, termsAccepted, mobile 10–13 અંક,
  oneLoanPerMember active-loan block, idempotencyKey dedup). Client
  (party-requests.js): guarantor સંખ્યા slab પ્રમાણે (hardcode-2 હટ્યો, B15),
  સ્થિર idempotencyKey, signature thinning (11500-byte guard).
  party-cloud માં 4 નવા Gujarati error mappings. `party-form-workflow` ગાર્ડમાં
  આ એક reviewed rewrite માટે નામજોગ exception. `test:db` 47 migrations +
  5 SQL tests green (નવો `loan-submit-validation.sql`). B7 + B15 બંધ.
- **Step 4 ✅**: એક booking core — `aymLoanRuleSnapshot()` +
  `aymLoanIsActiveRecord()`/`aymLoanActiveRecordFor()` helpers (registry).
  `bookLoanForm` (manual form + cloud apply બંને આમાંથી જ) હવે: slab પ્રમાણે
  guarantor-નામ ચેક, એક-ચાલુ-લોન ચેક (Admin હોય તો કારણ-ફરજિયાત exception,
  સ્ટેમ્પ થાય — D3), અને દરેક નવા રેકોર્ડ/ફોર્મ પર `engineVersion: 2` +
  `ruleSnapshot` સ્ટેમ્પ (D5). Direct-entry લોન પણ એ જ active-loan guard +
  exception + stamps સાથે (D4; guarantor ચેક ત્યાં લાગુ નહીં કારણ કે entry
  ફોર્મમાં guarantor ફીલ્ડ જ નથી). Engine v2 script index.html માં registry
  પહેલાં લોડ થાય છે. D2 હજુ pending: snapshot `penaltyCapMonths: 0` ને
  unlimited તરીકે સ્ટેમ્પ કરે છે (આજની વર્તણૂક જાળવાય). નવો
  `loan-booking-core.test.cjs`; loan-page/bridge/apply-push/module-page
  regression PASS. B11 (booking-સ્તર) + B12 + B21 બંધ.
- **Step 5 ✅**: ક્લાઉડ જામીન-ફેરફાર atomic apply — નવી migration
  `20261225132000_aym_gc_apply_and_mark_check.sql`: RPC
  `aym_apply_guarantor_change` (Admin-only; snapshot lock; એક record + એક form,
  replacement-count, stale-name, exactly-one-member resolve, borrower/duplicate
  ચેક; બંને copies પર guarantors ફરી લખીને form applied — એક જ transaction).
  060008 guard trigger હવે ફક્ત `aym.internal_gc_apply='1'` setting પર છૂટ આપે
  છે; સામાન્ય mark RPC guarantor_change પર 55000 થી fail-closed રહે છે.
  `aym_mark_party_form_applied` હવે snapshot માં entry હોવું ચેક કરે છે
  (push પહેલાં mark = 22023, repair-tap પછી સફળ). Client: Admin GC approve કરે
  એટલે એ જ flow માં `AYMPO.applyGuarantorChange` ચાલે છે. AYMLoanCore MOVES માં
  `reviewing→pending` ઉમેર્યું (server guard સાથે એક યાદી; બે ટેસ્ટ expectation
  aligned). `test:db` 48 migrations + 6 SQL tests green (નવો
  `loan-gc-apply.sql`). B9 + B16 + B20 બંધ.
- **Step 6 ✅**: Tombstone/union merge + void-flow + receipt balance + list totals.
  નવું `loanTombstones` (localStorage `fm_loan_tombstones_v1` + cloud payload +
  apply-merge, 90 દિવસ prune): draft/pending form, GC form અને non-loan record
  ડિલીટ પર tombstone પડે છે, બીજા ડિવાઇસ પર merge માં પાછું નથી આવતું (B3).
  બુક થયેલી લોન hard-delete નહીં — **Void** (કારણ ફરજિયાત prompt): form.voided +
  record.status='void'; voided લોન active-one-loan ચેકમાં પણ ગણાતી નથી.
  `deleteModulePayment` હવે payment **void** કરે છે (voidedBy/At/reason, income
  entry રદ, payment ઈતિહાસમાં રહે છે; બંને એન્જિન voided અવગણે છે). Record merge
  હવે **payments/waivers નો union** છે (paymentId/waiverId; voided marker જીતે;
  `penaltyWaived` scalar waivers[] માંથી ફરી બને છે) — record-LWW થી ચૂકવણી ન
  ગુમાવે. Loan-linked entry entry-screen થી ડિલીટ થતી નથી, Gujarati સંદેશ સાથે
  void-flow તરફ દોરે છે (B8). દરેક ચૂકવણી (3 દરવાજા) પર `balanceAfterPaise`
  સ્ટેમ્પ થાય છે; fixpack રસીદ અને share-રસીદ એ જ સ્થિર આંકડો બતાવે છે (B17).
  Waiver હવે `waivers[]` append કરે છે (કારણ ફરજિયાત) + scalar legacy માટે.
  યાદીનો "કુલ" ફક્ત **active booked** લોનનો (draft/pending/rejected/closed/void
  બાદ) (B18). `loan-void-tombstone.test.cjs` functional + wiring PASS; loan-core/
  page-runtime/booking/submit/GC/bridge/workflow regression PASS. B3 + B8 + B17 + B18 બંધ.
- **Step 7 ✅**: Fixpack હાનિકારક wrap સફાઈ. B6: `saveModuleRecord` wrap હવે ફક્ત
  સુધારેલ record નો penalty % બદલે છે — બાકી બધી લોન પર propagation loop હટાવ્યો
  (દરેક લોનનો % તેની ruleSnapshot/booking stamp મુજબ જ સ્થિર). Pending-entry hack:
  registry submit path પરથી Pending expense entry ની creation હટાવી — અરજી પૈસો
  નથી; booking વખતે જ entry બને છે, જૂની stale Pending entry submit પર સાફ થાય છે
  (fixpack legacy sweep ચાલુ). B10: `nextLoanComNo` registry માં જ persistent
  never-reused counter (`fm_loan_com_seq_v1`) પર — ડિલીટ થયેલ નંબર ફરી નહીં.
  B19: collect વખતે form પર `slabId` + `planSnapshot`, booked record પર `slabId`
  સ્ટેમ્પ. `loan-fixpack-cleanup.test.cjs` PASS; page-runtime/core/module/entries/
  booking/apply-push regression PASS. B6 + B10 + B19 બંધ.
- **સાતેય સ્ટેપ પૂરા (PR-1…PR-7).**
- **Live migration ✅ (2026-12-25)**: ત્રણેય migration live Supabase પર લાગુ —
  `20261225143345_aym_loan_cfg_portal_v2`, `20261225143401_aym_loan_submit_validation`,
  `20261225143417_aym_gc_apply_and_mark_check` (repo files `20261225130000/131000/132000`
  નો જ contents). લાગુ કરતાં પહેલાં ચકાસ્યું કે live client પણ `termsAccepted`
  મોકલે છે એટલે server validation જૂની અરજીઓ સાથે compatible છે. Verification:
  GC RPC હાજર, guard/mark/submit/portal definitions નવી, portal projection
  માં `loanCfg` હાજર.
- **Live E2E ✅ (2026-12-25)**: એક જ atomic rollback transaction માં આખો પ્રવાહ
  live પર ચલાવ્યો — Party valid submit + idempotent retry (એક જ અરજી),
  non-slab ₹9999 નકાર (22023), ચાલુ લોન ધરાવતા Party ને નકાર (23505),
  Admin approve, entry sync થયા પહેલાં mark નકાર (22023) પછી mark સફળ,
  GC generic mark 55000 બંધ, atomic GC apply એ બંને copies પર guarantors
  ફરી લખ્યા + applied (બીજી વાર already), Party caller GC apply 42501 નકાર.
  અંતે rollback — live counts યથાવત (orgs/forms/portal), શૂન્ય residue.
  બાકી ફક્ત: નવો frontend deploy (branch merge) પછી browser click-through.
- **D1/D2 અંતિમ નિર્ણયો લાગુ**: D1 = દંડ **આખા હપ્તા** પર (`loanCfg.penaltyBase='full'`
  default; booking snapshot એ જ stamp કરે છે — ₹999 ભર્યા હોય તો પણ ₹200 દંડ).
  D2 = cap **અમર્યાદિત** (cfg 0 = unlimited; snapshot એ જ semantics). Engine બંને
  mode support કરે છે એટલે ભવિષ્યમાં cfg બદલવાથી નવી લોન પર લાગુ થશે; પહેલાંથી
  stamp થયેલી લોન પોતાના snapshot મુજબ રહેશે (D5).

## 12. અંદાજ

PR-1…PR-7 કુલ આશરે **8–12 કાર્યદિવસ** જેટલું કામ (ટેસ્ટ સહિત). PR-1 અને PR-2 સૌથી પહેલાં — એ બે થાય એટલે સૌથી visible ફરક (Partyને સાચો બેલેન્સ + બધા ડિવાઇસ એક config) તરત મળે.

---
*આ દરખાસ્ત મંજૂર/સુધારો પછી જ કોડમાં ઉતરશે.*
