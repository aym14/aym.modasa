# v1.2.202 — ICC original Ansar Yuva Mandal logo (Option A) + seamless handoff & sheen boot splash

- Generated all splash/app icon assets from the original 1753×1753 CMYK logo (`U.S. Web Coated (SWOP) v2`) converted via ICC to `sRGB IEC61966-2.1` (`#2E3192` blue, `#ED1C24` red, `#221F20` black), with the 4px outer black border removed, near-white snapped to pure `#FFFFFF`, and metadata stripped:
  - `icons/app-icon-maskable-512-v202.png` (512×512, 8-bit opaque sRGB, full-bleed `#FFFFFF`, 340px logo width, optical center `0, -5px`).
  - `icons/app-icon-512.png` (512×512, 8-bit opaque sRGB, 424px logo width, optical center `0, -4px`).
  - `icons/app-icon-192.png` (192×192, 8-bit opaque sRGB, 160px logo width, optical center `0, -1.5px`).
  - Inline `window.BUILTIN_LOGO` in `index.html` (900×722, 8-bit opaque palette PNG, 56.9 KB) so the in-app boot splash matches the system splash with zero color shift.
- Updated `#aymBootSplash` to combine **Seamless Handoff** (starts on flat `#0B2222` matching `manifest.background_color`, blooms into the `165deg` teal gradient on `::before` while the white logo card glides smoothly upward and text/dots rise in) with a single diagonal **Light Sheen** gloss sweep (`.aym-bs-mark::after`).
- Set a minimum boot-splash hold of `1050ms` (`120ms` when `prefers-reduced-motion: reduce` is active, measured from first splash paint) with the existing `5s` JS and `6s` CSS fallback intact.
- Preserved `#0B2222` `background_color`/`theme_color`, hidden manifest labels (`\u200b`), previous maskable icon files in `APP_SHELL` for older installs, `BUILTIN_LOGO_LOGIN`, and the inline browser favicon.
- Updated manifest URL, service-worker cache (`v1.2.202-icc-splash-sheen-1`), version chips/pins, CSP inline-script hashes, `site/` mirror, and release tests. Kept `SPLASH-ANIM-COMBO-SEAMLESS-SHEEN.png` as the final animation reference.
- **Device caveat:** Android/Samsung controls the native OS system splash (which stays static and bakes its icon at WebAPK install time). After deploying, uninstall and reinstall the PWA to verify the updated system-splash icon and rendering on the target phone.
