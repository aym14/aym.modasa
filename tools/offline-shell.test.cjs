'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('site/index.html', 'utf8');
const cloud = fs.readFileSync('site/party-cloud.js', 'utf8');
const source = fs.readFileSync('site/sw.js', 'utf8');
const urls = [...html.matchAll(/src="(\.\/[^"\s]+\.js\?v=[^"]+)"/g), ...cloud.matchAll(/script\.src='(\.\/party-requests\.js\?v=[^']+)'/g)].map(m => m[1]);
assert.equal(urls.length, 5, 'all versioned app scripts must be identified');
/* Plain (unversioned) local script tags must be in APP_SHELL too: install
   only force-fetches paths it knows, so a module left out of the shell is
   simply missing in the installed app's offline copy. Each monolith-extraction
   slice adds one plain script tag, so this check rides along with all of them. */
const plainSrcs = [...html.matchAll(/<script[^>]*\ssrc="(\.\/[^"?]+\.js)"/g)].map(m => m[1]);
assert.ok(plainSrcs.length >= 4, 'expected the four plain local script tags, got: ' + plainSrcs.join(', '));
const shellStart = source.indexOf('APP_SHELL = [');
assert.ok(shellStart > 0, 'APP_SHELL must exist in sw.js');
const shellText = source.slice(shellStart, source.indexOf('];', shellStart));
for (const src of plainSrcs) {
  assert.ok(shellText.includes(`'${src}'`), `APP_SHELL must precache the plain script ${src}`);
}
const noSwJs = fs.readFileSync('site/modules/single-file-no-sw.js', 'utf8');
assert.match(noSwJs, /__AYM_SINGLE_FILE_NO_SW = !\/\^https\?:\$\//, 'only hosted apps may register the worker');
/* No literal version on purpose: package.json is the source of truth, so a
   release must not have to edit this test either (the way it used to). */
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
assert.ok(html.includes('<link rel="manifest" href="./manifest.json?v=' + pkg.version + '">'), 'the updated manifest gets a fresh URL');
assert.ok(source.includes('./manifest.json?v=' + pkg.version), 'the versioned manifest is precached');
assert.match(source, /APP_SHELL = \[[\s\S]*?\.\/icons\/app-icon-maskable-512-v202\.png/, 'the v1.2.202 ICC full-bleed system-splash logo is included in the app shell');
const manifest = JSON.parse(fs.readFileSync('site/manifest.json', 'utf8'));
assert.ok(manifest.icons.some(icon => icon.src === './icons/app-icon-maskable-512-v202.png' && icon.purpose === 'maskable'), 'the manifest points to the new system-splash icon URL');
assert.equal(manifest.name, '\u200B', 'manifest name is blank so the system splash shows no name (hide-trick)');
assert.equal(manifest.short_name, 'Ansar Yuva Mandal', 'launcher label shows the short name under the icon');
const appHtml = fs.readFileSync('site/index.html', 'utf8');
const appCss = appHtml + '\n' + fs.readdirSync('site/modules').filter(f => f.endsWith('.css')).map(f => fs.readFileSync('site/modules/' + f, 'utf8')).join('\n');
assert.match(appCss, /background:linear-gradient\(165deg,#0B2222 0%,#173A3A 46%,#0E7569 100%\)/, 'the 165deg boot-splash gradient is preserved on the reveal layer');
assert.match(appCss, /animation:aymBsCard 1\.2s/, 'the boot-splash seamless card handoff animation is present');
assert.match(appCss, /animation:aymBsSheen 1\.6s ease-in-out 2\.25s infinite/, 'the boot-splash continuous soft diagonal glint animation is present');
const bootSplashJs = fs.readFileSync('site/modules/boot-splash-remove.js', 'utf8');
assert.match(bootSplashJs, /setTimeout\(hide,8000\)/, 'the boot-splash has a bounded fallback if page load stalls');
assert.match(bootSplashJs, /window\.addEventListener\('load'/, 'the boot-splash handoff waits for page load instead of a fixed long hold');
assert.doesNotMatch(bootSplashJs, /minHold=reduced\?120:3900|schedule\(80\)|schedule\(120\)/, 'the obsolete fixed-hold scheduler is removed');
async function run(fail) {
 const handlers = {}, added = [], deleted = []; let skipped = false;
 const cache = {add: async req => {added.push(req.url); if(req.url===fail) throw Error('offline');}};
 const caches = {open:async()=>cache, delete:async name=>{deleted.push(name);return true;}};
 const self = {addEventListener:(type, fn)=>handlers[type]=fn, skipWaiting:async()=>{skipped=true;}};
 class Request {constructor(url) {this.url=url;}}
 vm.runInNewContext(source, {self,caches,Request,URL,Response,console});
 let task;handlers.install({waitUntil:p=>{task=p;}});
 if (fail) {await assert.rejects(task);assert.equal(skipped,false);assert.equal(deleted.length,1);}
 else {await task;assert.equal(skipped,true); for(const url of urls) assert.ok(added.includes(url),`missing versioned URL ${url}`);}
}
(async()=>{await run(null);await run(urls[0]);console.log('PASS: hosted worker precaches versioned scripts and rejects incomplete installs');})().catch(e=>{console.error(e);process.exitCode=1});
