# v1.2.197 — Android system splash name hidden

- The manifest `name` and `short_name` use a zero-width character so Android/Chrome can omit the app label on the system splash.
- The manifest URL and service-worker cache are versioned so an installed PWA can discover the changed metadata.
- The in-app brand and visible UI are unchanged.
- **Device caveat:** Android/Samsung controls the native splash. The launcher/install name may also appear blank; existing installs may need a reinstall, and the OS may still show a fallback. Verify on the phone before claiming the label is gone.
