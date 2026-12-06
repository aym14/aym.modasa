# v1.2.176

- Self-hosted server CAS writes are serialized per ledger key within one Node.js process, with monotonic update timestamps to prevent concurrent stale writes from both succeeding.
- Server SSE subscriptions now use short-lived, one-use event tickets instead of exposing the long-lived access key in the EventSource URL.
- Self-hosted server rate-limit IPs use the socket peer by default; forwarded IPs are trusted only when `TRUST_PROXY=true` is configured behind a trusted reverse proxy.
- The self-hosted Admin bearer fallback is held in page memory rather than `sessionStorage`; the HttpOnly cookie remains the primary session credential.
- Custom self-hosted SMS webhooks now require HTTPS, reject credential-bearing URLs and redirects, and have a request timeout.
- New Party registration invites expire after seven days; already-issued invites are left valid to avoid breaking links already shared.
- CI installs the exact locked dependencies with `npm ci`.
