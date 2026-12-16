# v1.2.199 — less-rounded system splash card

- Reduced the white card corner radius in the Android/Samsung system-splash maskable artwork, leaving the logo placement and scale unchanged.
- Preserved the `#0B2222` background, white card, safe-zone, ordinary launcher icons, in-app branding, and hidden manifest labels.
- Published under a new maskable icon URL and service-worker cache so clients can fetch the revised artwork.
- Native rendering remains controlled by Android/Samsung and must be checked on the target phone after update.
