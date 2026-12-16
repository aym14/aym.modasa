'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('site/index.html', 'utf8');
const cloud = fs.readFileSync('site/party-cloud.js', 'utf8');
const source = fs.readFileSync('site/sw.js', 'utf8');
const urls = [...html.matchAll(/src="(\.\/[^"\s]+\.js\?v=[^"]+)"/g), ...cloud.matchAll(/script\.src='(\.\/party-requests\.js\?v=[^']+)'/g)].map(m => m[1]);
assert.equal(urls.length, 5, 'all versioned app scripts must be identified');
assert.match(html, /__AYM_SINGLE_FILE_NO_SW = !\/\^https\?:\$\//, 'only hosted apps may register the worker');
assert.match(source, /APP_SHELL = \[[^\]]*\.\/icons\/app-icon-maskable-512-v194\.png/, 'the cache-busted maskable splash icon is included in the install cache');
const manifest = JSON.parse(fs.readFileSync('site/manifest.json', 'utf8'));
assert.ok(manifest.icons.some(icon => icon.src === './icons/app-icon-maskable-512-v194.png' && icon.purpose === 'maskable'), 'the manifest requests the versioned maskable splash source');
assert.equal(manifest.name, 'Ansar Yuva Mandal - Modasa');
assert.equal(manifest.short_name, 'Ansar Yuva Mandal - Modasa');
const appHtml = fs.readFileSync('site/index.html', 'utf8');
assert.match(appHtml, /@keyframes aymBsShrink\{from\{opacity:1;transform:scale\(1\.42\)\}to\{opacity:1;transform:scale\(1\)\}\}/, 'the app boot logo must shrink from large to its settled size');
assert.match(appHtml, /minimumVisibleMs=2000/, 'the shrink animation must have enough time to be seen');
assert.match(appHtml, /animation:aymBsReveal/, 'boot-splash copy must reveal after the large logo starts shrinking');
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
