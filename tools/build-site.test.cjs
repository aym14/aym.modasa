'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'tools/build-site.cjs'), 'utf8');
const array = /const files = \[([\s\S]*?)\];/.exec(src);
if (!array) throw new Error('site build file list is missing');
const listed = [...array[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
if (!listed.includes('index.html') || !listed.includes('sw.js')) throw new Error('site build must include app and service worker');
for (const rel of listed) {
  const a = fs.readFileSync(path.join(root, rel));
  const b = fs.readFileSync(path.join(root, 'site', rel));
  if (!a.equals(b)) throw new Error(`site mirror differs: ${rel} — run \`npm run build:site\` to regenerate site/ from the canonical root files`);
}
const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
for (const asset of ['./vendor/js/jspdf.umd.min.js', './modules/aym-v113.js']) {
  if (!worker.includes(`'${asset}'`)) throw new Error(`service worker must precache ${asset}`);
}
console.log(`✓ generated site mirrors match ${listed.length} canonical files`);
