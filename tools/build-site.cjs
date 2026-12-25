#!/usr/bin/env node
'use strict';
/* Root runtime files are the canonical source. Keep the GitHub Pages tree generated
   and deterministic so the root/site copies cannot drift during a deployment. */
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const files = [
  'index.html', 'sw.js', 'manifest.json', 'licensing-config.json',
  'admin-account-recovery.js', 'party-cloud.js', 'party-mobile-email-login.js',
  'party-requests.js', 'push-notify.js', 'vendor/js/jspdf.umd.min.js', 'modules/aym-v113.js', 'modules/guarantor-atomic-core.js', 'modules/aym122.js', 'modules/print-js.js', 'modules/aym123.js', 'modules/esc-steps.js', 'modules/ledger-print-function.js', 'modules/excel-import-js.js', 'modules/aym-pagebar-actions.js', 'modules/look-a.js', 'modules/aym128.js', 'modules/login-language-qr.js', 'modules/aym-mobile-compatibility.js', 'modules/aym-member-fee-engine.js', 'modules/settings-q.js', 'modules/settings-s.js', 'modules/settings-t.js',
 'modules/ns2026-enhancer.js', 'modules/ns-mobile-fixpack.js', 'modules/la-dynamic-badges.js',
 'modules/ledger-print-relax.js', 'modules/aym-version-js.js', 'modules/settings-home-search-language.js',
 'modules/responsive-v1-2-17.js', 'modules/one-provider-2026.js', 'modules/supabase-github-backup.js', 'modules/aym-loan-fixpack.js', 'modules/aym-dist-fixpack.js', 'modules/builtin-logo-js.js', 'modules/ns2026-topnav-js.js', 'modules/mobile-app-layer.js', 'modules/aym-bugfix-pack.js', 'modules/vendor-html2canvas.js', 'modules/registry.js', 'modules/vendor-qrcode.js', 'modules/delegated-events-i18n.js', 'modules/presentation-navigation.js', 'modules/shortcut-deeplink.js', 'modules/asset-repair-loader.js', 'modules/aym-update-system.js', 'modules/restore-journal-guard.js', 'modules/demo-state-cleanup.js', 'modules/boot-hash-save.js', 'modules/boot-logo-init.js', 'modules/single-file-no-sw.js', 'modules/boot-splash-remove.js', 'modules/aympoScript.js', 'modules/aymAccountsScript.js', 'modules/aymplScript.js', 'modules/aym-v112.js', 'modules/evmAeScript.js', 'modules/aymuiScript.js', 'modules/aym124.js', 'modules/ws-pair-js.js', 'modules/aym-appearance-i18n.js', 'modules/aymPartyFullscreenScript.js', 'modules/aym-fullscreen-navigation-v1-2-25.js', 'modules/aym-online-supabase-defaults-v1.js', 'modules/aym-shell-scrollbars.css', 'modules/party-type-category-fields.css', 'modules/aym-fix-116.css', 'modules/aym-settings-mobile-reachability-fix.css', 'modules/aym128-style.css', 'modules/settings-party-one-line-fields.css', 'modules/aymInstallStyle.css', 'modules/aymLoginLogoStyle.css', 'modules/settings-t-css.css', 'modules/aym122-style.css', 'modules/print-ledger-total-summary-v1-2-54.css', 'modules/aym-a11y-inline.css', 'modules/aym-mobile-compatibility.css', 'modules/settings-home-search-v1-2-43.css', 'modules/settings-header-adjustment-v1-2-42.css', 'modules/settings-options-compact-preview-v1.css', 'modules/settings-s-css.css', 'modules/settings-party-toolbar-compact-v1-2-49.css', 'modules/aym123-style.css', 'modules/aym-brand-scale-scrollbar-v1.css', 'modules/aym-storage-warning-styles.css', 'modules/settings-member-search-and-compact-party-v1-2-47.css', 'modules/aym124-style.css', 'modules/settings-heading-inline-title-v1-2-103.css', 'modules/aym129-style.css', 'modules/aym-version-style.css', 'modules/aymuiCss.css', 'modules/settings-member-controls-centered-v1-2-50.css', 'modules/aymUpdateStyle.css', 'modules/aym-sync-status-polish-v1.css', 'modules/aym-ux-repair-style.css', 'modules/aym-messages-inbox-split.css', 'modules/ws-pair-css.css', 'modules/settings-q-css.css', 'modules/aym-loan-form-print-layout-v1.css', 'modules/aym-login-centered-v1.css', 'modules/aym-mobile-fullscreen-app-v1.css', 'modules/ns2026-home-v2.css', 'modules/aym-deva-font.css', 'modules/aym-single-file-css-v1-2-55.css', 'modules/aym-polish-2026.css', 'modules/aym-responsive-tidy.css', 'modules/ns2026-structure.css', 'modules/aymAccountsStyles.css', 'modules/aympoCss.css', 'modules/ledger-print-styles.css', 'modules/aymPartyFullscreenStyle.css', 'modules/look-a-2026.css', 'modules/ns2026-topnav.css', 'modules/evmAeStyles.css', 'modules/ns-mobile-fixpack.css', 'modules/aym-login-language-qr-v1-2-56.css', 'modules/aym-mobile-loan-application-form-layout.css', 'modules/aym-ui-polish.css', 'modules/aymplCss.css', 'modules/aym-v111-fixes.css', 'modules/vendor-fonts.css', 'modules/vendor-fontawesome.css', 'modules/aym-base.css', 'modules/aym-theme.css',
  'icons/app-icon-192.png', 'icons/app-icon-512.png', 'icons/app-icon-maskable-512-v202.png',
  'icons/favicon.svg', 'icons/favicon-64.png', 'icons/apple-touch-icon-180.png',
  'modules/aym-dist-fixpack.css', 'modules/party-requests.css', 'modules/party-mobile-email-login.css',
  'modules/aym-cloud-sync-redesign.css', 'modules/aym-cloud-sync-redesign.js',
];
for (const rel of files) {
  const source = path.join(root, rel);
  const target = path.join(root, 'site', rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}
console.log(`Built site mirrors from root (${files.length} files).`);
