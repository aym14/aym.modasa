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
| 1 | **`style-src` still needs `'unsafe-inline'`.** Scripts are strict now (56 sha256 hashes, no `'unsafe-inline'`, no `'unsafe-eval'`), but the app writes `style="…"` attributes at runtime, so the style rule stays open. | `site/index.html`, `site/csp-policy.json`, `server/index.mjs` | An injected style attribute can move or hide a control; it cannot run code, read the ledger or send anything — the threat that mattered (script execution) is closed. | Move the runtime styles to classes or CSS custom properties set from a stylesheet the page ships, then drop `'unsafe-inline'` from `style-src`. | — | 2026-11-30 |
| 11 | **A Custom SMS gateway needs its own `connect-src` entry.** The Admin types a gateway URL into Settings and the page fetches it directly. | `site/index.html` (`sendSmsTo`), `site/csp-policy.json` | No fixed origin list can cover an address the user chooses. | Refuse a non-`https:` URL at settings time and name the host in the policy screen so the Admin knows what must be allowed. Documented in `origins._connect_src_user_configured`. | — | 2026-11-30 |
| 2 | **Rate limits are per Edge Function instance.** Each cold start has its own counter. | `supabase/functions/_shared/http.ts` | Supabase Auth enforces its own global limit on OTP and password grants; this throttle is a second, cheaper layer. | A counter table (`attempts(key, window_start, count)`) bumped by a `SECURITY DEFINER` function, or Supabase's built-in rate-limit config. | — | 2026-11-30 |
| 3 | **Party refresh tokens live in `localStorage`.** Any script on the origin can read them. | `party-mobile-email-login.js` (`aym_phone_auth_v1`) | The app has no server session to hold an HttpOnly cookie, and it must work offline. | Move to the self-hosted server's cookie session (already implemented in `server/index.mjs`), or shorten token TTL and require re-auth. | — | 2026-11-30 |
| 4 | **Invites issued before v1.2.176 can remain valid for up to 365 days.** New invites now expire in 7 days; this migration deliberately leaves already-shared links untouched. | `202611140002`, `202612060007_aym_party_invite_expiry.sql` | Do not silently invalidate links already handed out; Admin can revoke/re-issue them. | Let old invite expiries lapse, or explicitly revoke them with the Admin and re-issue a seven-day invite. | — | 2026-12-06 |
| 5 | **`index.html` is duplicated** (root and `site/`), kept identical by a test. | repo root, `site/` | The repository is served both ways by different installations. | Make `site/` a build output in the Pages workflow, or delete the root copy. | — | 2026-11-30 |
| 6 | **A 5.5 MB single-file app.** ~49 000 lines, 319 `innerHTML` sinks. | `site/index.html` | It predates the module split; splitting mid-feature is riskier than a slow extraction. | Continue the `party-*.js` pattern: one responsibility per file, loaded with a `?v=` buster, covered by a test. | — | 2026-11-30 |
| 7 | **Provisional Auth users are never garbage-collected.** `sendRegistrationEmailOtp` creates a confirmed user for any new email before the OTP is verified. | `supabase/functions/party-mobile-registration/index.ts` | No cleanup job exists; an abandoned registration leaves one row in `auth.users`. | A scheduled function deleting `auth.users` with `user_metadata.account_purpose = 'party_email_verification'`, no membership, and no sign-in for N days. | — | 2026-11-30 |
| 8 | **`aym_verified_email()` was redefined twice** with materially different semantics (the second joins `aym_party_password_accounts` and checks `raw_app_meta_data->>'aym_party_login'`). | `202611090002`, `202611140001` | Both branches are needed: an Admin resolves their Auth email, a Party resolves the email on their linked Party row. | Covered by `supabase/tests/party-authorization.sql`; add a case for the party-password branch when that path gets an integration test. | — | 2026-11-30 |
| 9 | **SQL is not covered by `npm test`.** Policies and `SECURITY DEFINER` functions are checked structurally (`tools/sql-authorization.test.cjs`) and behaviourally by manual, rollback-only scripts. | `supabase/tests/*.sql`, `tools/sql-authorization.test.cjs` | There is no Supabase CLI in CI yet, so `supabase test db` cannot run. | Add `supabase db start && supabase test db` (pgTAP) as a CI job; the scripts in `supabase/tests/` are already written in that shape. | — | 2026-11-30 |
| 10 | **Live end-to-end verification is not automated.** Real Supabase RLS, real OTP/SMS gateways and two-device sync are exercised by hand. | — | The suite mocks every network call on purpose, so it runs offline and in seconds. | A nightly job against a scratch Supabase project. | — | 2026-11-30 |

## Not a limitation any more (fixed 2026-11-30, v1.2.129)

Kept here so the same ground is not re-audited:

* **A Content-Security-Policy is actually shipped.** It is as the first element in `<head>` of
  `site/index.html` and as a real `Content-Security-Policy` response header from `server/index.mjs`
  (a header is stronger — nothing already on the page can edit it). This step is deliberately as
  permissive as the app already was, so it changed no behaviour; it means the browser now reports
  anything the app reaches for outside the policy. `object-src 'none'`, `base-uri 'self'` and
  `form-action 'self'` are already enforced today.
* **The 54 inline scripts are hashed, not bundled.** `npm run csp:hashes` hashes every executable
  inline block; `tools/csp-hashes.test.cjs` fails if any block was edited without regenerating, and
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
