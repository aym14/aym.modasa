# v1.2.198 — system splash wordmark artwork

- Updated only the maskable Android/Samsung system-splash artwork using the repository's high-resolution wordmark, matched to the supplied reference.
- Kept the `#0B2222` background, white rounded card, and safe-circle placement.
- Kept regular launcher icons, in-app branding, and the hidden manifest names unchanged.
- Added a versioned icon URL and service-worker precache entry; v1.2.196 remains available for older installs.
- **Device caveat:** Android/Samsung controls final rendering and may retain installed icon metadata until refresh/reinstall. Verify the actual phone before claiming the new logo is visible.
