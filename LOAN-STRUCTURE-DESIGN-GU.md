# લોન સ્ટ્રક્ચર v2 — ડિઝાઇન અને કાર્યપ્રણાલી

> **ભૂમિકા:** Steps 1–7 પછી વ્યવસ્થા કામ કરે છે (v1.2.216, live). આ દસ્તાવેજ
> **આગળનું સારું structure** બતાવે છે — review માં જણાવેલાં 3 દેવાં દૂર કરીને:
> ① બે એન્જિન → એક એન્જિન · ② fixpack monkey-patch સ્તર → core માં સમાવેશ ·
> ③ giant registry માં વેરાયેલો કોડ → અલગ loan modules.
> આ ડિઝાઇન **strangler-fig** રીતથી લાગુ થશે — ચાલતી સિસ્ટમ તોડ્યા વગર, તબક્કામાં.

---

## 1. પાંચ મૂળભૂત સિદ્ધાંતો

1. **એક ગણતરી, એક જગ્યાએ** — પૈસાની દરેક ગણતરી ફક્ત engine કરે. Screen ક્યારેય પોતાનું ગણતરી ન કરે.
2. **Server ચકાસે, client રજૂ કરે** — નિયમો server પર લાગુ થાય; client ફક્ત UX માટે પહેલાં ચકાસે.
3. **પૈસા append-only** — payment/waiver ક્યારેય delete નહીં; ભૂલ હોય તો void (marker), ઈતિહાસ રહે.
4. **Sync ક્યારેય ન ગુમાવે** — બધું union-merge: payments, waivers, entries, forms; ડિલીટ = tombstone.
5. **દરેક લોન પોતાના નિયમો સાથે** — ruleSnapshot stamp; ભવિષ્યના ફેરફારો જૂની લોનને ન અડે.

---

## 2. Target Architecture (નકશો)

```
┌──────────────────────── ADMIN APP (client) ────────────────────────┐
│  Screens (પાતળા views — ફક્ત બતાવે અને ઈનપુટ લે)                    │
│    LoanList · LoanForm · Inbox · Payment · Receipt · GCForm ·      │
│    Waiver · Settings                                               │
│         ▲  બોલાવે (એક જ રીતે)                                       │
│  LoanService (application services)                                │
│    submitApplication · bookLoan · recordPayment · waivePenalty ·   │
│    applyGuarantorChange · voidLoan · voidPayment                   │
│         ▲                                                          │
│  LoanCore ─────────── LoanEngine (એકમાત્ર ગણતરી)                    │
│  stage/moves/guards     calcLoan() — paise, full base (D1),         │
│  booking orchestration  unlimited cap (D2), waivers, extensions    │
│         ▲                                                          │
│  LoanStore (model)                                                 │
│    forms · records · payments[] · waivers[] · tombstones           │
│    શુદ્ધ merge functions (union બધે)                                 │
└────────────┬───────────────────────────────────┬───────────────────┘
             │  આવી-જાવી snapshot (CAS sync)     │
┌────────────▼─────────────┐        ┌────────────▼───────────────────┐
│  PARTY PORTAL (client)   │        │  SUPABASE SERVER               │
│  PartyForm · Dashboard   │  RPC   │  submit ✓ · bookLoan (નવું)    │
│  → એ જ LoanEngine        │ ─────► │  gcApply ✓ · markCheck ✓       │
│    (shared module)       │        │  comNo counter (નવું)          │
│  → એ જ LoanCore stage    │        │  payment append (નવું, Ph-C)   │
└──────────────────────────┘        │  triggers: transition, one-open│
                                    │  portal projection builder     │
                                    └────────────────────────────────┘
```

**ફેરફારો એક નજરમાં:** fixpack સ્તર અદૃશ્ય (તેનું કામ core/screens માં) ·
registry માંથી લોન કોડ નવા `modules/loan/` files માં · engine એક (legacy adapter
સાથે) · server પર booking + comNo counter.

---

## 3. Module Structure (નવા files)

```
modules/loan/
├── engine.js      ← calcLoan() એકમાત્ર. Legacy loans માટે compat mode:
│                    engineVersion=1 હોય તો full-base + scalar waiver વાંચે,
│                    પણ ગણતરી એ જ function કરે. (બે engines પૂરા.)
├── core.js        ← AYMLoanCore: stage(), movesFor(), canBook() guards,
│                    ladder() — Party + Admin બંને આ જ વાપરે
├── store.js       ← model + શુદ્ધ merge: unionById() payments/waivers/
│                    ENTRIES માટે પણ · tombstone લાગુ/સાફ · void stamps
├── service.js     ← LoanService: bookLoan, recordPayment, waive,
│                    applyGc, voidLoan — screens આ જ બોલાવે
└── sync.js        ← payload બાંધવો, cloud apply, CAS retry loop
```

**નિયમ:** Screen → Service → Core/Engine/Store. Screen ક્યારેય સીધું
`moduleRecords.push` ન કરે — બધું service દ્વારા, એટલે stamp/void/balance
ક્યારેય ચૂકાય નહીં (આજે આ નિયમ 3 payment દરવાજે હાથે જાળવવો પડે છે).

---

## 4. Server Structure

| RPC | આજે | v2 માં |
|---|---|---|
| `aym_submit_party_form` | ✅ છે | એમ જ (slab/count/terms/mobile/active-loan/idempotent) |
| `aym_apply_guarantor_change` | ✅ છે | એમ જ |
| `aym_mark_party_form_applied` | ✅ છે | booking RPC માં સમાઈ જાય (Phase C) |
| **`aym_book_loan` (નવું)** | ❌ booking client-core | Server snapshot માં record+entry બનાવે, ruleSnapshot server cfg માંથી stamp, comNo server counter થી, form applied માર્ક — **એક transaction** |
| **`aym_next_com_no` (નવું)** | counter device-local | DB sequence per org — collision અશક્ય |
| **`aym_record_payment` (Phase C)** | payment client લખે | Server snapshot record માં payment append + income entry — balanceAfter server ગણે |

> Booking server પર ખસેડવાથી one-active-loan અને slab checks **બાયપાસ-અશક્ય**
> બને છે. Client booking core એ પછી ફક્ત "preview + server ને કહેવું" રહે.

---

## 5. પ્રવાહો કેવી રીતે ચાલશે

### 5.1 Party અરજી (Submit)
```
Party ફોર્મ ભરે ──► Client checks (slab guarantors, terms, mobile)
  └─► aymprSendLoanApplication() ──► RPC submit (Idempotency-Key)
        └─► Server: portal projection માંથી ચકાસે ──► OK હોય તો જ insert
              + server form_number (AYM-LN-2026-####)
Party dashboard: AYMLoanCore.stage() — submitted → reviewing → approved →
                 booked → repay­ing → closed (એક જ શબ્દાવલિ)
```

### 5.2 Admin Booking (Approve)
```
Inbox માં અરજી ──► Admin [Approve + Book]
  └─► LoanService.bookLoan(form, startDate)
        ├─ Core guards: slab guarantors? ચાલુ લોન? (Admin exception+કારણ stamp)
        ├─ Phase A/B: client bookLoanForm() → record + given entry +
        │             ruleSnapshot {penaltyBase:'full', cap:null, ...}
        └─ Phase C:   RPC aym_book_loan() — server એ જ કરે, એક transaction
  └─► mark-applied (server snapshot માં entry છે કે નહીં ચકાસે) ──► Party ને push
```
**ઉદાહરણ:** ₹10,000 slab, 10 × ₹1,000. Record બને છે: `slabId`, `planSnapshot`,
`ruleSnapshot{penaltyPercent:20, penaltyBase:'full', penaltyCapAttempts:null}`,
`engineVersion:2`. આ stamp જ લોનનો અંતિમ કાયદો છે.

### 5.3 વસૂલાત (Payment)
```
Payment screen ──► Engine preview: "₹999 ભરવાથી મુદ્દલ બાકી ₹1,000→₹1,
                   દંડ ₹200 (full base) એમ જ રહેશે"
  └─► Confirm ──► Service.appendPayment():
        payment {id, date, amountPaise, kind, targetKey?,
                 balanceAfterPaise} + income entry — એક જ save
રસીદ: balanceAfterPaise છાપે છે — પછીની ગણતરીઓથી ન બદલાય (સ્થિર ✦)
```

### 5.4 દંડ માફી (Waiver)
```
Admin → કારણ લખે (ફરજિયાત) → waivers[] માં entry {waiverId, amountPaise, by, reason}
Engine: penaltyDue = max(0, કુલ દંડ − Σ waivers) — Party portal માં પણ દેખાય
```

### 5.5 જામીન ફેરફાર (GC)
```
Party અરજી ──► Admin approve ──► RPC aym_apply_guarantor_change():
  snapshot lock → એક record + એક form? stale નામ? exactly-one-member?
  borrower/duplicate નહીં? ──► બંને copies પર guarantors rewrite + applied
  (એક transaction; બીજી વાર call = already)
```

### 5.6 ડિલીટ / Void
```
Draft/Pending અરજી ──► tombstone (બધા ડિવાઇસ પરથી જાય, પાછું ન આવે)
બુક થયેલી લોન ──► Void (કારણ ફરજિયાત): record.status='void', form.voided
ચૂકવણી ──► void marker (voidedBy/At/reason); એન્જિન તેને ગણતરીમાંથી બાદ કરે,
           પણ ઈતિહાસમાં રહે છે
લોન-લિંક્ડ entry ──► entry screen થી delete રોકાય → void flow તરફ દોરે
```

### 5.7 Sync (બે ડિવાઇસ)
```
Push: payload (forms, records, entries, tombstones, loanCfg+version)
CAS અથડામણ ──► બીજા ડિવાઇસનો snapshot ખેંચી UNION merge:
   payments ∪ (paymentId) · waivers ∪ (waiverId) · entries ∪ (id) · forms ∪
   tombstones લાગુ (છુપાવો) · loanCfg: વધુ cfgVersion જીતે
→ ફરી push. કોઈ ચૂકવણી/એન્ટ્રી ગુમાવે નહીં.
```

---

## 6. ઉદાહરણ — એક લોનનો આખો જીવનપ્રવાહ

| દિવસ | શું થાય | Engine/Server નું પરિણામ |
|---|---|---|
| દિ.1 | Party અરજી ₹10,000 (2 guarantors, terms ✓) | Server સ્વીકારે, નં. `AYM-LN-2026-0142` |
| દિ.2 | Admin approve + book | Record + entry; snapshot stamp `full`, cap unlimited |
| ફે.10 | હપ્તો 1 due; Party ₹999 આપે | બાકી મુદ્દલ ₹9,001; દંડ-આધાર full ₹1,000 |
| ફે.11 (assess) | હપ્તો અધૂરો | દંડ લાગે: 20% × ₹1,000 = **₹200** (attempt 1) |
| માર્ચ | ફરી ચૂકવણી નહીં | દંડ ફરી ₹200 (attempt 2) — cap unlimited એટલે ચાલુ રહે |
| એપ્રિલ | Admin દંડ માફ કરે (કારણ: "તબિયત") | waiver ₹400 → penaltyDue 0; Party ને દેખાય |
| મે | બધી બાકી ભરાઈ | totalDue 0 → **closed**; રસીદ પર છેલ્લું balanceAfter = ₹0 સ્થિર |

---

## 7. અમલ યોજના (ટબક્કામાં, big-bang નહીં)

| Phase | કામ | જોખમ | Test |
|---|---|---|---|
| **A. એક એન્જિન** | Legacy `calcRecordPenalty` ને v2 પર સોંપો (v1 loans: full mode + scalar waiver adapter). બે engines પૂરા. | ઓછું — આંકડા golden tests થી pin | engine golden + બધા loan tests |
| **B. Modules + Fixpack સમાવેશ** | `modules/loan/` files; wrappers એક-એક core માં; entries union merge | મધ્યમ — screen-by-screen | existing 79 test files gate |
| **C. Server booking** | `aym_book_loan` + server comNo counter (+ વૈકલ્પિક payment RPC) | વધુ — migration + client બંને | DB tests + live rollback E2E |
| **D. સફાઈ** | Legacy paths, જૂના wrappers, dead code દૂર; registry પાતળું | ઓછું | full suite |

**Rollback સલામતી:** દરેક phase additive છે; snapshot stamps જૂના clients
સાથે પણ કામ કરે છે (નવા fields અવગણાય). Phase A માં adapter હોવાથી
જૂની લોનનો એક પૈસો પણ ન બદલાય.

---

## 8. શું નહીં બદલાય

- Party/Admin screens નો દેખાવ અને ભાષા (UI એ જ રહેશે)
- D1/D2 નિર્ણયો: full base, unlimited cap — engine mode તરીકે જ સ્થિર
- Data formats: snapshot model એ જ (નવા fields additive)
- Live migrations 1–3 એ જ (નવા RPCs નવી migrations માં)

---

**પ્રગતિ:** Phase A ✅ (`ae46b71` — single engine, legacy bit-identical,
`tools/loan-single-engine.test.cjs`) · Phase B ✅ (store/service modules
+ entries union, `tools/loan-store.test.cjs`) · Phase C ✅ (`aym_book_loan`
server booking + comNo counter, live-applied + rollback E2E,
`tools/loan-server-booking.test.cjs`) · Phase D ✅ (legacy calc body retired —
17-scenario goldens frozen in `tools/loan-single-engine.test.cjs`; Step-6 inline
merge fallbacks retired to `modules/loan/store.js`; acceptLoanForm penalty
default folded into registry core). **Structure v2 સંપૂર્ણ.**

*આ ડિઝાઇન મંજૂર થાય તો Phase A (એન્જિન) થી step-by-step અમલ શરૂ થાય —
દરેક phase પૂરો થયે અહેવાલ, પછી આગળ.*
