# Known limitations

Deliberate, accepted gaps — not bugs waiting to be discovered. This file exists because they used
to live only as prose inside `CODE-AUDIT-GU.md` (a changelog), so every audit re-found them.

**How to use this table:** when you accept a new gap, add a row with an owner and a review date.
`tools/security-headers.test.cjs` fails if `site/csp-policy.json` goes missing, if a listed blocker
is no longer in the code, or if the blocker list is empty without a recorded `resolved` entry and a
named guard for each closed blocker — so a gap can neither disappear from the record, sit there
already fixed, nor be erased by deleting the row.

| # | Limitation | Where | Why it is accepted for now | Real fix | Owner | Reviewed |
| --- | --- | --- | --- | --- | --- | --- |
| 11 | **Custom SMS is sent directly from the browser to an Admin-configured gateway.** The URL must be absolute HTTPS, embedded credentials are rejected, and redirects fail; the current CSP permits HTTPS destinations broadly rather than requiring a separate per-host entry. | `index.html` / `site/index.html` (`sendSmsTo`), `site/csp-policy.json` | The Admin chooses the destination, so the browser cannot establish whether that HTTPS gateway is trustworthy; this flow should only be enabled for a gateway the Admin controls. | Move gateway credentials and delivery to a server-side endpoint with an explicit destination allowlist; keep rejecting non-HTTPS URLs and redirects. | aym14 | 2026-12-09 |
| 2 | **Rate limits are per Edge Function instance.** Each cold start has its own counter. | `supabase/functions/_shared/http.ts` | Supabase Auth enforces its own global limit on OTP and password grants; this throttle is a second, cheaper layer. | A counter table (`attempts(key, window_start, count)`) bumped by a `SECURITY DEFINER` function, or Supabase's built-in rate-limit config. | aym14 | 2026-11-30 |
| 3 | **Party refresh tokens are stored in tab-scoped `sessionStorage`, which is still readable by scripts running on the same origin.** New writes use `sessionStorage`; legacy values found in `localStorage` are migrated and removed. | `index.html` (`phoneAuthWrite` / `phoneAuthRead`), `party-mobile-email-login.js` (`partyAuthWrite` / `partyAuthRead`) | The hosted PWA has no server session that can hold an HttpOnly cookie, and the Party flow must support offline behavior. | Where deployment permits, move to a server-held HttpOnly session; otherwise keep the current fail-closed tab-scoped storage and minimize token lifetime. | aym14 | 2026-12-09 |
| 4 | **Invites issued before v1.2.176 can remain valid for up to 365 days.** New invites now expire in 7 days; this migration deliberately leaves already-shared links untouched. | `202611140002`, `202612060007_aym_party_invite_expiry.sql` | Do not silently invalidate links already handed out; Admin can revoke/re-issue them. | Let old invite expiries lapse, or explicitly revoke them with the Admin and re-issue a seven-day invite. | aym14 | 2026-12-06 |
| 5 | **`index.html` is duplicated** (root and `site/`), kept identical by a test. | repo root, `site/` | The repository is served both ways by different installations. | `site/` already is a build output (`npm run build:site`, which the Pages workflow runs before every deploy); the remaining fix is to stop committing it — build in CI only — or delete the root copy and make `site/` canonical. | aym14 | 2026-12-20 |
| 7 | **Provisional Auth cleanup depends on the scheduled workflow being configured.** The worker targets only `party_email_verification` users older than 24 hours who have never signed in and have no Party membership/auth-link/password-account rows. | `supabase/functions/party-registration-gc/index.ts`, `.github/workflows/party-registration-gc.yml` | The worker is fail-closed and service-role-only; if the function is not deployed or the GitHub Actions secrets are missing, abandoned provisional records remain and the scheduled run fails visibly. | Deploy `party-registration-gc`, set `SUPABASE_PROJECT_URL` and `SUPABASE_SERVICE_ROLE_KEY` as GitHub Actions secrets, and monitor the daily workflow. | aym14 | 2026-12-09 |
| 8 | **`aym_verified_email()` was redefined twice** with materially different semantics (the second joins `aym_party_password_accounts` and checks `raw_app_meta_data->>'aym_party_login'`). | `202611090002`, `202611140001` | Both branches are needed: an Admin resolves their Auth email, a Party resolves the email on their linked Party row. | Covered by `supabase/tests/party-authorization.sql`; add a case for the party-password branch when that path gets an integration test. | aym14 | 2026-11-30 |
| 10 | **Live end-to-end verification is not automated.** Real Supabase RLS, real OTP/SMS gateways and two-device sync are exercised by hand. | — | The suite mocks every network call on purpose, so it runs offline and in seconds. | A nightly job against a scratch Supabase project. | aym14 | 2026-11-30 |
| 12 | **The `manifest.json` `name` is a zero-width space** (`"\u200b"`, the v1.2.205 hide-trick) so the system splash shows no label, while `short_name` keeps "Ansar Yuva Mandal" under the home-screen icon. | `manifest.json`, `CHANGELOG.md` (v1.2.204–205) | Launcher behaviour differs per OS and version, and the real effect is only observable after uninstall + reinstall of the installed PWA; a launcher that reads only `name` may show an empty label instead of falling back to `short_name`. | Decide from that device test: if the splash still shows the name, the label is single-sourced — either keep the hide and blank `short_name` too, or restore the v1.2.204 name ("Ansar Yuva Mandal - Modasa"). Rollback of the trial = restore that v1.2.204 `name`. | aym14 | 2026-12-20 |

## Not a limitation any more (fixed 2026-12-20)

* **SQL is covered by CI.** `npm run test:db` — a step in `.github/workflows/pages.yml` —
  boots a throwaway PostgreSQL 17 through the `embedded-postgres` dev dependency (no Docker,
  no Supabase CLI), applies every `supabase/migrations/*.sql` in filename order and then runs
  `supabase/tests/*.sql`, which are now self-contained: each script creates its own confirmed
  Auth user inside the transaction and rolls it back, so it no longer depends on data that
  only exists on a long-lived project. A migration that no longer applies on a fresh
  database, or an RLS/`SECURITY DEFINER` regression, fails the workflow.
  Guard: `tools/db-tests.cjs` (deliberately not part of `npm test`, which must stay
  install-free).

* **The index is no longer a monolith.** It went **23,362 lines / 2,156,118 B (2.16 MB)**
  down to **1,887 lines / 187,149 B (183 KB)** through the CSS slices (57 inline blocks moved to
  `site/modules/*.css`) and J1–J8: all 16 bare inline `<script>` blocks are external `src=`
  files (`npm run csp:hashes` now writes 0 hashes for 0 blocks), the four inline `<style>`
  layers that were still inside the document — vendor fonts, Font Awesome, base and theme,
  1,161,945 B — live in `modules/vendor-fonts.css`, `vendor-fontawesome.css`, `aym-base.css`
  and `aym-theme.css`, linked in their original cascade position, and the three data-URI
  icons in the head (59,593 B of base64 SVG/PNG) live in `icons/favicon.svg`,
  `icons/favicon-64.png` and `icons/apple-touch-icon-180.png`, precached by the service
  worker. What remains in the document is markup (≈146 KB), 63 `src=` scripts, 60
  stylesheet links over 61 CSS files, three 1×1 GIF placeholders (~70 B each, replaced at
  runtime), 2 `application/json` data islands (895 B) and the CSP meta (264 B, no hashes).
  A full id/hook audit of that markup (J9) found no dead weight: each of the 736 body ids
  belongs to a live element (wired by class, `data-aym-*` hash, visibility or
  `aria-labelledby`), all 9 views are reachable, and the only unreferenced hooks — 11 `id`
  attributes on otherwise-live elements and script tags — were removed.
  Splitting the body markup into fetched view fragments is the only step left, and at
  183 KB it is optional.
  Guards: `tools/markup-hygiene.test.cjs` (the vh/dvh layer checks read
  `modules/aym-base.css`, and check 13 keeps every icon link file-based),
  `tools/csp-hashes.test.cjs` (0/0), `tools/auth-palette.test.cjs` (inlines every
  `<link … href="./modules/*.css">` back for its computed-style checks).

* **`style-src` is strict (J10).** `'unsafe-inline'` left `style-src` the way it left
  `script-src`: the runtime style writers became shipped files — `modules/aym-dist-fixpack.css`,
  `modules/party-requests.css` and `modules/party-mobile-email-login.css` hold what
  `injectCss()`, `addStyle()`, `uxStyle()`, `overlayCss()` and `ensureChooserStyle()` used to
  inject (23,385 B, linked at the end of the cascade); the one genuinely dynamic rule — `@page`
  per paper size — is inserted through the CSSOM into the shipped `ledger-print-styles.css`
  sheet (`insertRule`/`deleteRule`, which CSP does not gate); print-relax restores its snapshots
  via `cssText` instead of `setAttribute('style')`; and the PDF export's `<style>` never
  counted — that HTML is a shared/downloaded file, not a rendered document. `style-src 'self'`
  now ships in the meta, the server header and `csp-policy.json` alike.
  Guards: `tools/csp-runtime.test.cjs` (style-src must be `'self'`, and no shipped non-vendor
  js may write `style=` or build a `<style>` element), `tools/party-form-ux.test.cjs` (the
  rules ship linked), `tools/mobile-compatibility.test.cjs` (every `inset:0` keeps its four
  side fallbacks — the moved overlay rules now carry them).

## Not a limitation any more (fixed 2026-11-30, v1.2.129)

Kept here so the same ground is not re-audited:

* **A Content-Security-Policy is actually shipped.** It is as the first element in `<head>` of
  `site/index.html` and as a real `Content-Security-Policy` response header from `server/index.mjs`
  (a header is stronger — nothing already on the page can edit it). This step is deliberately as
  permissive as the app already was, so it changed no behaviour; it means the browser now reports
  anything the app reaches for outside the policy. `object-src 'none'`, `base-uri 'self'` and
  `form-action 'self'` are already enforced today.
* **The inline scripts were hashed, not bundled — and as of J6 (2026-12-20) none remain:**
  `registry.js` was the last executable inline block, so `npm run csp:hashes` now writes 0 hashes
  and `script-src 'self'` stands alone. The guard survives that state: `tools/csp-hashes.test.cjs`
  fails if an executable inline block reappears without regenerating, and
  `tools/csp-policy.test.cjs` fails if the meta tag is not the first element in `<head>`, if the
  server header drifts from it, or if a hash is mixed with `'unsafe-inline'` (the browser drops
  `'unsafe-inline'` in that case, so the two mean different things than they look). Hashes were
  chosen over a bundle because the page must keep working as one file opened from disk.
* **The origin list is settled, and the fallback no longer fails silently.** `site/csp-policy.json`
  now carries every origin the page dials, split into `origins` (allowed) and
  `_fallback_only_do_not_allow` (the self-repair CDN paths, which the enforced policy will *not*
  allow). Two measurements shaped it: all 11 `@font-face` rules carry `data:` URIs, so no font
  origin is needed at all; and jsPDF, html2canvas and qrcode-generator are already defined from the
  inlined vendor copies, so `script-src 'self'` loses nothing but the icon repair path. That path
  now shows a dismissable warning instead of failing silently — `tools/asset-fallback.test.cjs`
  (part of `npm run test:boot`) drives a blocked stylesheet through the real page and checks the
  banner appears, dismisses and stays dismissed.

* **`eval` / `new Function` is gone.** The two Party blocks (PartyLink, PartyOnboard) used
  `new Function(…eval…)` to reach the main script's `let`/`const` bindings. They now call
  `window.LedgerRuntime` — an explicit `READERS`/`WRITERS` bridge built inside the main script — so
  a policy no longer needs `'unsafe-eval'`. Two side effects worth knowing: a write can no longer
  land on a function (`SET('showToast', …)` used to replace the toast), and a misspelled name is
  reported once through `console.warn` instead of silently evaluating to `undefined`.
  `tools/runtime-bridge.test.cjs` (6 checks, part of `npm test`) keeps it that way — including the
  `SET(k, …)` loop whose dynamic keys a plain grep cannot see.

* `aym_submit_party_request` lost its active-membership check (`202611280004`) — restored in
  `202611300001`, guarded by `tools/sql-authorization.test.cjs` and `supabase/tests/party-authorization.sql`.
* `verify_mobile` returned a member's full name, father name, address, occupation and email for any
  typed number — now masked until the OTP proves ownership (`_shared/mask.ts`).
* Every IP-keyed rate limit trusted the first (client-written) `x-forwarded-for` hop — now the leaf hop.
* `push-send` fell back to the publishable key, and followed redirects on delivery.
* The self-hosted server reflected any origin with credentials and switched the session cookie to
  `SameSite=None` for cross-site requests — now allow-list only, plus a cross-site write check.
* Six Edge Functions each had their own copy of `tooMany`/`clientIp`/`corsFor`/`envKey` — now
  `supabase/functions/_shared/`.
