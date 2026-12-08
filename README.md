# aym.modasa

Ansar Yuva Mandal Modasa — Smart Ledger. A single-page, offline-first PWA for a community
lending ledger, written in Gujarati and translated in the browser (**ગુજરાતી · English · हिंदी**),
with a Supabase backend, an optional self-hosted Node server, and a Party (member) portal.

> **Version:** `1.2.178` — see [`package.json`](package.json). `tools/security-headers.test.cjs`
> fails if `package.json`, `site/index.html` (`APP.version` and the visible chip) and `site/sw.js`
> ever disagree, so this number is the only one that has to be updated.

---

## For developers (English)

### Layout

```
site/                     the deployable PWA — GitHub Pages publishes exactly this directory
  index.html              the whole app (see "Why one file" below)
  party-*.js              Party portal modules, extracted from index.html
  sw.js                   service worker: app shell, network-first for code
  csp-policy.json         what still blocks a CSP, what is already fixed, every origin the page dials, and the target policy
index.html, sw.js, …      byte-identical mirrors of site/ — see "Why two copies"
supabase/
  migrations/*.sql        applied in filename order; never edit one that is already applied
  functions/<name>/       Edge Functions (Deno).  _shared/ holds the common plumbing
server/index.mjs          optional self-hosted Node server (static + /api/*)
tools/                    the entire test suite (no dependencies, no framework)
docs are in Gujarati: README-GU*, CODE-AUDIT-GU.md, LOGIN-STRUCTURE-GU.md, PARTY-EMAIL-GU.md
```

### Run the tests

```bash
npm test                       # everything: ~80 checks, no install needed
node tools/security-headers.test.cjs   # just the deployment invariants
```

The suite is plain Node scripts — no framework, no dependencies, no lockfile to maintain.
`tools/login-boot-probe.cjs` is the one exception: it needs `jsdom`, so CI installs it for that
step alone.

### Run the app locally

```bash
npx serve site           # or: python3 -m http.server -d site 8080
```

The app works with no backend: it is offline-first and keeps the ledger in `localStorage`.
Cloud sync is configured inside the app (Settings → Cloud Sync) or with a `sync-config.json`
placed next to `index.html`.

### Run the optional self-hosted server

```bash
cp server/.env.example server/.env    # then set ACCESS_TOKEN to a long random secret
npm start                             # http://0.0.0.0:8787
```

### Deploy

* **PWA:** push to `main`. `.github/workflows/pages.yml` runs `npm test`, runs the login-boot
  probe under `timeout`, then publishes `site/`.
* **Edge Functions:** the Pages workflow does **not** deploy these.
  `supabase functions deploy <name>` for each function you changed
  (`party-mobile-email-otp`, `party-password-auth`, `party-mobile-registration`,
  `party-bootstrap`, `entry-sms`, `push-send`).
* **Database:** the migrations are **not** applied automatically. Apply new files in filename
  order. Never edit an already-applied migration — add a new one (see
  `202611300001_aym_party_request_membership_guard.sql` for the pattern).

### Secrets

Only the **publishable** key may reach the browser (`site/licensing-config.json`). The
service-role key lives only in Supabase Edge Function secrets. Edge Function secrets:

| Secret | Used by | Notes |
| --- | --- | --- |
| `AYM_ALLOWED_ORIGINS` | all | comma-separated; unset keeps `*` |
| `AYM_SMS_PROVIDER`, `FAST2SMS_API_KEY`, `MSG91_*`, `AYM_SMS_WEBHOOK_*` | `entry-sms` | one provider |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | `push-send` | rotate = update the client constant too |

---

## Why there is a `window.LedgerRuntime` bridge

`index.html` is one file but it is not one script: the PartyLink and PartyOnboard blocks live in
their own `<script>` elements, so the main script's `let` / `const` bindings (`entries`, `parties`,
`users`, `messages`, `customModules`, …) are not visible to them. They used to reach that state
through `new Function(…eval…)`, which required `'unsafe-eval'` in any CSP and could overwrite a
function when a name was misspelled. `window.LedgerRuntime` replaces it with two explicit maps —
`READERS` and `WRITERS` — built at the end of the main script. The blocks keep their `G()` / `SET()`
helpers, so no call site moved.

To expose a new name, add it to the right map; do not reach into the app another way.
`tools/runtime-bridge.test.cjs` fails if a name used through `G()`/`SET()`/`call()` is missing, if
`eval` / `new Function` comes back, or if a function name ever becomes writable.

### The Content-Security-Policy

The page ships one, as the first element in `<head>`, and the self-hosted server repeats the same
string as a real response header — `tools/csp-policy.test.cjs` fails if the two ever differ.

`script-src` is **`'self'` plus one sha256 hash per inline block, and nothing else**: no
`'unsafe-inline'`, no `'unsafe-eval'`. An injected script element — or an injected string — cannot run.

```js
// what used to be in the markup
<button onclick="deleteLoanTerm(${i})">

// what is there now: an id, and one table entry that the browser parses itself
<button data-aym-click="9f1c2ab3" data-aym-args="${encodeURIComponent(JSON.stringify([i]))}">
"9f1c2ab3": function (event, a0) { return deleteLoanTerm(a0); }
```

`this` is still the element, the first parameter is still the real event, and `return false` still
cancels the default — so not one call site in the app had to change. The argument travels as JSON,
which keeps a number a number and a boolean a boolean (`"false"` as a string is truthy, which would
have silently inverted a rule), and it is only ever `JSON.parse`d — never executed.

```bash
npm run csp:hashes      # after ANY edit to index.html — a changed block changes its hash
node tools/csp-handlers-migrate.cjs [file] [--dry]   # regenerate the handler table
```

`tools/csp-hashes.test.cjs` fails if a block was edited without regenerating its hash.
`tools/csp-handlers.test.cjs` fails if any inline handler survives, if a `data-aym-*` id has no table
entry, if the table has an unused entry, or if the stored body no longer hashes back to its id —
that last check is what catches "the table is there, but it is the wrong function".

`tools/csp-policy.test.cjs` checks the position of the meta tag (anything above it would run
unconstrained), the required directives, header/meta parity, and that a hash is never mixed with
`'unsafe-inline'` — the browser drops `'unsafe-inline'` when a hash is present, so that combination
silently means something other than it looks like.

### Why `script-src` can stay `'self'`

Everything the app needs to run is inside `index.html`: the icon font and both UI fonts are
`data:` URIs in 11 `@font-face` rules, and jsPDF, html2canvas and qrcode-generator are inlined. The
jsDelivr / Google Fonts URLs exist only so the self-repair block can refetch a damaged asset — so
they are recorded in `site/csp-policy.json` under `_fallback_only_do_not_allow`, *not* in the
policy. With the enforced policy that refetch is blocked, which is why it now shows a dismissable
warning instead of failing silently (`tools/asset-fallback.test.cjs`).

## Why two copies of `index.html`

`site/` is what GitHub Pages publishes; the root copy exists because the repository is also
served from the root by some self-hosted setups. They are byte-identical and
`tools/copy-hygiene.test.cjs` enforces that. **This is technical debt**, not a design: a complete
fix applied to one copy leaves the other stale until the suite runs. The planned fix is to make
`site/` a build output (or delete the root copy) — tracked in `known-limitations.md`.

## Why one file

`site/index.html` is ~49 000 lines. It predates the module split that produced `party-cloud.js`,
`party-requests.js` and the rest. Splitting further is safe and welcome: those files are the
established pattern (one responsibility, loaded with a `?v=` cache-buster, covered by a
`tools/*.test.*` file).

---

## ભાષા / Language (Gujarati)

The ledger is written in Gujarati and translated in the browser: **ગુજરાતી · English · हिंदी**.

* One selector in two places — the `<select>` on the login screen and the ભાષા card in *સેટિંગ્સ* —
  both call `window.aymSetLang('en' | 'gu' | 'hi')`.
* The choice is stored under the single key `aym_lang_v1` and every surface re-paints without a reload.
* Gujarati is the *source* language: `DICT.en` / `DICT.hi` are keyed by the Gujarati string, and
  `EN_SOURCE` inverts the English table so English-authored text also finds its way back.
* Long tail: single words not in the dictionary are glossed one by one (`glossGujaratiWords`), and
  unknown words — member names, notes, category names — are always left exactly as typed.
* Numbers written as words on receipts (`પાંચ સો છ`) deliberately stay Gujarati.

```bash
node tools/i18n-language.test.cjs   # dictionary hygiene, pinned labels, ratchet
npm test                            # healthcheck + i18n + SQL authorization + deployment invariants + …
```

`tools/i18n/` holds the scanner that finds what is still untranslated and the generator that
rebuilds the test from its template — see `tools/i18n/README.md`.
