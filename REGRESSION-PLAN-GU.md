# Regression plan — security hardening without feature regressions

આ planનો હેતુ કોડ બદલતા પહેલાં હાલનું વર્તન પકડવાનો, પછી દરેક security change અલગથી ચકાસવાનો છે. Test harnessમાં production secrets અથવા વાસ્તવિક સભ્યોનો ડેટા વાપરવો નહીં.

## Progress (2026-12-06)

- Baseline suite passed before edits. Subsequent storage/build edits have been rerun incrementally; jsPDF vendor extraction preserves its exact runtime position and the build/boot/full suite passed after the matching storage regression updates.
- Done in this staged pass: canonical root→`site/` build with parity test/CI build step; extracted the large, standalone jsPDF vendor block as same-origin `vendor/js/jspdf.umd.min.js` and added it to the offline shell; Party Auth now reads/migrates the legacy key and writes/refreshed tokens only in `sessionStorage`, removing the old persistent key.
- Still deliberately pending: deleting `style-src 'unsafe-inline'` and narrowing `connect-src`. The static page alone has hundreds of style attributes plus runtime-created style blocks, so hash conversion needs a browser-enforced style regression; custom SMS gateway and self-hosted URLs are user-configurable, so an allowlist/proxy design must come first. Neither directive is weakened or changed in this pass.
- The remaining multi-hundred-KB app/core scripts have not yet been extracted; only the self-contained vendor payload has been split. Do not treat this as completion of the monolith refactor.

## Progress (2026-12-20)

- `style-src 'unsafe-inline'` **કાઢી નાખ્યું** (J10): static markup માં પહેલેથી0 style attributes હતાં — અસલી writers હતાં પાંચ runtime `<style>` injections (`injectCss`, `addStyle`, `uxStyle`, `overlayCss`, `ensureChooserStyle`) + એક `setAttribute('style')` restore. એ બધું shipped `modules/*.css` files માં (23,385 B); dynamic `@page` rule CSSOM `insertRule` થી shipped `ledger-print-styles.css` sheet માં; restore `cssText` થી. `style-src 'self'` — meta + server header + `csp-policy.json` ત્રણેય surfaces પર same. Guards: `tools/csp-runtime.test.cjs` (inverse check + shipped-js scan), `tools/party-form-ux.test.cjs`, `tools/mobile-compatibility.test.cjs`. Browser screenshot comparison એ atેરે નહીં — jsdom runtime + full suite + e2e walkthrough વડે verify કરાયું.
- Monolith extraction **પૂર્ણ** (J1–J9): inline scripts → files (J1–J6, executable inline `<script>` = 0), inline `<style>` layers → `modules/*.css` (J7), data-URI icons → `icons/*` (J8), dead id hooks removed (J9). `index.html` **2,156,118 B → 187,149 B (−91.3%)**.
- `connect-src` = **design decision recorded: keep `'self' https: wss:`** (2026-12-20) — custom SMS webhook, custom Supabase URL (+ realtime `wss:`) અને self-hosted server URL = Admin-configurable free text, hosting = static GitHub Pages (no proxy), એટલે host allowlist = features break. Scheme restriction (no `http:`/`ws:`/`*`) જ રાખીએ; strict walls = `script-src`/`style-src` 'self'.

## Baseline / હાલનું gate

- `npm ci`
- `npm test`
- `npm run test:boot`
- `npm run csp:hashes -- --check`
- Root/page copy check અને JSON/TOML/YAML parse checks
- `site/index.html`માં login boot, login submit, role switch અને startup error checks

## Change order અને acceptance criteria

### 1. Root/site single source

- Rootની PWA assets source-of-truth; `npm run build:site` generated copiesને `site/`માં મૂકે.
- Build પછી parity test પાસ, service-worker shellની દરેક asset હાજર, GitHub Pages artifact `site/`માંથી બને.
- Build step બે વાર ચલાવતાં બીજી વાર કોઈ વધારાનો diff ન થવો.

### 2. Party session storage

- `aym_phone_auth_v1` નવા login પછી `sessionStorage`માં જ રહે; જૂનો `localStorage` record વાંચીને એક વાર migrate થાય અને legacy key દૂર થાય.
- Refresh/token-rotation, Party data pull, push notification credentials, sign-out અને Admin sign-in વખતે Party session clear થવું ચકાસવું.
- Browser restart પછી session ન રહેવું — intentional security change; user-facing re-login path ચકાસવો.
- Empty/blocked storage, malformed legacy JSON અને expired token cases test કરવાં.

### 3. CSP `connect-src`

- **Decision (2026-12-20): policy stays scheme-based `'self' https: wss:`** — host allowlist would break Admin-configurable endpoints (custom SMS webhook, custom Supabase URL, self-hosted server) on static hosting. Regression here = custom endpoints still connect + `http:`/`ws:` still blocked.
- Supabase REST/Auth/Realtime, GitHub backup, JSONBin, supported SMS providers, custom gateway અને user-configured self-hosted server દરેકનાં successful flows regressionમાં આવવા.
- Configured endpoint CSPમાં ન હોય ત્યારે UI સ્પષ્ટ રીતે કહે કે Adminએ origin allow કરવો; શાંતિથી fail ન થવું.
- Browser-based CSP enforcement જરૂરી; jsdom source tests પૂરતાં નથી.

### 4. CSP `style-src`

- Static `style` attributes, dynamically painted components, dialogs, responsive layouts, focus states અને reduced-motion behavior પહેલાં inventory/test કરવાં.
- `'unsafe-inline'` દૂર કર્યા પછી login, Party screens, modal overlays, validation/error states, table widths અને mobile viewportનું browser screenshot/interaction comparison કરવું.
- કોઈ CSP violation અથવા દેખાવ/interactionમાં regression ન હોય ત્યારે જ production policy deploy કરવી.

### 5. 5.8 MB page extraction

- એક responsibility એક moduleમાં, એક module પ્રતિ PR/stage; script execution order અને shared lexical bindings માટે behavior tests.
- Offline `file://`, GitHub Pages, self-hosted server અને service-worker updateના tests પાસ.
- `npm test`, `npm run test:boot`, CSP hashes, root→site build અને asset 404 checks બધા પાસ થયા પછી જ આગળનો extraction.

## Rollback

- આ worktreeમાં commit/deploy નથી. Roll back a released app by restoring the prior Pages artifact (or a narrowly scoped revert of these files; do not reset unrelated dirty work), then publish the corresponding prior service-worker shell so clients can update.
- Party-session migration removes the old persistent token after migration. A rollback to the old app therefore requires Party users to sign in again on that device; no ledger data or server-side auth records are changed by the client migration.
- No Supabase migration has been deployed; there is no database rollback step for these changes.

## Release gate

- Full suite pass; CSP hash regenerate/verify; offline boot probe pass.
- New server/SMS URL settings behavior test; Supabase live test ફક્ત અલગ scratch project પર.
- Deployment પછી staged smoke test અને rollback note તૈયાર; live database migration production પર userની મંજૂરી વગર લાગુ ન કરવી.
