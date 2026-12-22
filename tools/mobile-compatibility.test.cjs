'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'site/index.html'), 'utf8');
const pageCss = html + '\n' + fs.readdirSync(path.join(root, 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(path.join(root, 'site', 'modules', f), 'utf8')).join('\n');
const worker = fs.readFileSync(path.join(root, 'site/sw.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const bootLogoJs = fs.readFileSync(path.join(root, 'site', 'modules', 'boot-logo-init.js'), 'utf8');
const repairJs = fs.readFileSync(path.join(root, 'site', 'modules', 'asset-repair-loader.js'), 'utf8');
assert.match(bootLogoJs, /getElementById\(\"aymBootLogo\"\)\.src=window\.BUILTIN_LOGO\|\|\"\"/, 'the boot splash uses the original v1.2.186 logo asset');
assert.doesNotMatch(pageCss, /BUILTIN_LOGO_BOOT/, 'the later square-logo splash experiment is removed');
assert.doesNotMatch(pageCss, /<meta name=\"color-scheme\" content=\"only light\">|:root\s*\{\s*color-scheme:\s*only light;/, 'the later forced-light splash workaround is removed');
assert.match(pageCss, /id="aym-mobile-compatibility"/, 'the final head contains the mobile CSS compatibility layer');
assert.match(pageCss, /body\.ns2026\s+#app:not\(\.is-hidden\)\s*>\s*\.header\s+\.logo\s+\.icon\s*\{\s*display:flex!important/, "the mobile header reveals the organization's logo beside its name");
assert.match(pageCss, /\.header\s+\.logo\s+\.icon\s+img\s*\{[^}]*object-fit:contain!important/, 'the whole logo is visible without being cropped in the compact mark');
assert.match(pageCss, /<div class="brand-title-line"><span class="title" id="logoTitle">[\s\S]*?<span class="brand-title-suffix"><span class="brand-title-last">Modasa<\/span><span class="aym-ver-chip" id="aymVerChip"/, 'the final organization-name word and version chip share a no-wrap inline group');
assert.match(pageCss, /brand-title-line\s+\.brand-title-suffix\s*\{\s*display:inline-flex!important;align-items:baseline!important;gap:8px!important;white-space:nowrap!important/, 'the version chip keeps the approved breathing space beside Modasa');
assert.match(pageCss, /body\.ns2026\s+#app:not\(\.is-hidden\)\s*>\s*\.header\s+\.logo\s+\.brand\s+\.title\s*\{\s*display:inline!important/, 'the final mobile title override stays inline so the version chip can sit after Modasa');
assert.doesNotMatch(pageCss, /#app\[style\*=["']display:\s*block/, 'the visible mobile app frame is not gated on an unset inline display style');
assert.ok((pageCss.match(/body\.ns2026\s+#app:not\(\.is-hidden\)/g) || []).length >= 6, 'mobile frame and scroll-container rules activate when login removes the app hidden class');
assert.doesNotMatch(pageCss, /body\.ns2026\.ns-mpage\s+#wsDock\s*\{\s*display\s*:\s*none\s*!important/, 'mobile pages keep the bottom dock available');
assert.doesNotMatch(pageCss, /body\.ns-fullscreen-view\s+#app\s+#wsDock\s*,/, 'fullscreen pages do not hide the dock by ID');
assert.doesNotMatch(pageCss, /body\.ns-fullscreen-view\s+#app\s+\.ws-mobile-nav\s*,/, 'fullscreen pages do not hide the dock by class');
assert.match(pageCss, /body\.ns2026\.ns-fullscreen-view\s+#app\s+\.view-section\.active\s*\{[^}]*padding:0 0 calc\(94px \+ env\(safe-area-inset-bottom,0px\)\)!important/, 'fullscreen mobile content scrolls clear of the pinned dock');
assert.match(pageCss, /body\.ns2026\s+\.ns-dock,\s*body\.ns2026\s+#wsDock\s*\{\s*z-index:1460!important/, 'the base mobile dock layer is above the fullscreen page');
assert.match(pageCss, /body\.ns2026\s+#app\s+\.ws-mobile-nav#wsDock\s*\{[^}]*z-index:1460!important/, 'the later, more-specific dock rule cannot lower it behind fullscreen pages');
assert.doesNotMatch(pageCss, /Opened via style\.display = 'flex'/, 'fullscreen modal CSS documentation must describe class-based visibility');
assert.match(pageCss, /overflow-x:\s*hidden\s*!important;\s*overflow-x:\s*clip\s*!important/, 'the old overflow fallback comes before clip');
assert.ok((pageCss.match(/-webkit-backdrop-filter\s*:/g) || []).length >= 20, 'WebKit blur declarations are present');
assert.ok((pageCss.match(/\d*\.?\d+vh\b/g) || []).length >= (pageCss.match(/\d*\.?\d+dvh\b/g) || []).length, 'viewport-height fallbacks cover dynamic viewport declarations');
assert.match(pageCss, /@media screen and \(max-width: 360px\)/, '360px micro-layout is present');
assert.match(pageCss, /@media screen and \(max-width: 320px\)/, '320px micro-layout is present');
assert.match(pageCss, /font-size:\s*16px\s*!important/, 'mobile inputs avoid iOS auto-zoom');
assert.match(pageCss, /#lfApplicationDetailsSection\{order:1!important\}[\s\S]*?#lfApplicantSection\{order:2!important\}/, 'mobile Application Details appears before Applicant Details');
assert.match(pageCss, /\.lf-applicant-grid > \.loan-applicant-photo-column\{[\s\S]*?grid-column:1\/-1!important;grid-row:auto!important/, 'the mobile photo/signature layout targets its semantic class and stays inside the applicant grid');
assert.match(pageCss, /\.lf-applicant-grid > \.form-group\{grid-column:1\/-1!important;width:100%!important/, 'mobile borrower and guardian fields each use the full form width');
assert.doesNotMatch(pageCss, /#loanFormPaper \.lf-applicant-grid > div\[style\*="grid-column:3"\]/, 'mobile applicant layout does not depend on a missing inline grid style');
assert.match(repairJs, /i\.className = 'fas fa-user aym-font-probe';/);
assert.doesNotMatch(pageCss, /i\.style\.cssText = 'position:absolute;left:-9999px;top:0;font-size:16px'/);
assert.match(pageCss, /\.aym-font-probe\s*\{[^}]*position:\s*absolute;[^}]*left:\s*-9999px;[^}]*top:\s*0;[^}]*font-size:\s*16px;/);

let insetCount = 0;
for (const match of pageCss.matchAll(/\binset\s*:\s*0\s*(?:!important)?/g)) {
  insetCount++;
  const ruleStart = pageCss.lastIndexOf('{', match.index);
  const before = pageCss.slice(Math.max(0, ruleStart), match.index);
  for (const side of ['top', 'right', 'bottom', 'left']) {
    assert.match(before, new RegExp(`\\b${side}\\s*:\\s*0\\s*(?:!important)?\\s*;`), `inset fallback is missing ${side} before ${match[0]}`);
  }
}
assert.ok(insetCount >= 20, 'the compatibility audit still covers the app overlay positioning rules');

for (const fallback of [
  '.aym-has-checked', '.aym-menu-open', '.aym-has-version-chip',
  '.aym-party-dashboard-active', '.aym-has-auto-sync-toggle',
  '.aym-has-loan-form-editor', '.aym-has-gc-editor', '.aym-messages-active'
]) assert.ok(pageCss.includes(fallback), `:has() fallback class ${fallback} is wired`);
/* The compat script moved into modules/aym-mobile-compatibility.js (monolith
   extraction slice 11): assert the wiring, then check the module source for
   the guarded dialog path and the ES2018 rule. */
assert.match(pageCss, /<script id="aym-mobile-compatibility-js" src="\.\/modules\/aym-mobile-compatibility\.js">/, 'compat module stays wired into the page');
const compatSource = fs.readFileSync(path.join(root, 'site', 'modules', 'aym-mobile-compatibility.js'), 'utf8');
assert.match(compatSource, /typeof searchDialog\.showModal !== 'function'/, 'dialog has a guarded native/fallback open path');
assert.match(pageCss, /ws-dialog-fallback-open/, 'unsupported dialog implementations receive a visible fallback');
assert.doesNotMatch(pageCss, /\?\.|\.at\(/, 'inline app JavaScript avoids optional chaining and Array.at');
assert.doesNotMatch(compatSource, /\?\.|\.at\(/, 'the extracted compat module also avoids optional chaining and Array.at');
assert.ok(worker.includes('v' + pkg.version + '-'), 'the service-worker shell cache must carry the current package.json version (v' + pkg.version + '-) so installed clients fetch the updated Party login');
assert.match(pageCss, /#loanFormPaper \.loan-form-logo-title,\s*html body #gcFormPaper \.loan-form-logo-title\s*\{[\s\S]*?-webkit-text-fill-color:#fff!important;background:none!important;background-image:none!important/, 'the mobile organization names beside both loan and guarantor-change logos have explicit high contrast without gradient text fill');

/* Parse each executable inline script after the ES2018 compatibility pass. */
for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
  const attrs = match[1];
  if (/\bsrc\s*=/.test(attrs) || /type\s*=\s*["']application\/json/i.test(attrs)) continue;
  assert.doesNotThrow(() => new vm.Script(match[2]), 'inline script parses without unsupported optional chaining syntax');
}

assert.ok(html.includes('<script id="aym-mobile-compatibility-js" src="./modules/aym-mobile-compatibility.js">'), 'the runtime fallback-class shim is present and wired');
const dom = new JSDOM(`<!doctype html><body class="ns2026 aym-fs-scroll-lock">
  <div class="header"><div class="logo"><div class="brand"><div class="brand-title-line"><span class="title">AYM</span><span class="aym-ver-chip"></span></div><span class="sub">Smart Ledger</span></div></div></div>
  <div class="settings-sidebar"><nav id="settingsNav" class="ws-menu-open"></nav></div>
  <div id="settingsModal"><div class="cloud-config"><div class="field-row"><span class="auto-sync-toggle"></span></div></div></div>
  <div id="viewPartyDashboard" class="active"></div><div id="viewMessages" class="active"></div>
  <main><section><div id="loanFormEditorView"></div><div id="gcEditorView"></div></section></main>
  <div id="entryPenaltyPicker"><div class="loan-penalty-options"><label><input type="checkbox" checked></label></div></div>
  <div id="settingsAccounts"><label class="aq-option"><input type="radio" checked></label></div>
  <label class="aympo-opt"><input type="checkbox" checked></label>
  <dialog id="wsSearchDialog"></dialog>
</body>`, { runScripts: 'outside-only' });
dom.window.eval(compatSource);
const doc = dom.window.document;
for (const [selector, cls] of [
  ['.header .brand .brand-title-line', 'aym-has-version-chip'],
  ['.settings-sidebar', 'aym-menu-open'],
  ['#settingsModal .field-row', 'aym-has-auto-sync-toggle'],
  ['body', 'aym-party-dashboard-active'],
  ['body', 'aym-messages-active'],
  ['main', 'aym-has-loan-form-editor'],
  ['main', 'aym-has-gc-editor'],
  ['#entryPenaltyPicker label', 'aym-has-checked'],
  ['#settingsAccounts .aq-option', 'aym-has-checked'],
  ['.aympo-opt', 'aym-has-checked']
]) assert.ok(doc.querySelector(selector).classList.contains(cls), `${selector} receives ${cls}`);
const dialog = doc.getElementById('wsSearchDialog');
assert.equal(typeof dialog.showModal, 'function', 'a showModal polyfill is installed when needed');
dialog.showModal();
assert.ok(dialog.classList.contains('ws-dialog-fallback-open'), 'fallback dialog opens visibly');
dialog.close();
assert.equal(dialog.open, false, 'fallback dialog closes cleanly');

dom.window.close();
console.log('✓ mobile compatibility: CSS fallbacks, ES2018 inline scripts, :has classes, dialog, and cache version');
