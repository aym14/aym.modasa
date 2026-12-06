'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { requestInterceptor } = require('jsdom');

/* Browser probes execute same-origin external resources from the generated site tree,
   without network access. Every non-local request is answered with a 404 locally. */
function localResourceLoader(siteRoot) {
  const root = path.resolve(siteRoot);
  return {
    interceptors: [requestInterceptor(async (request) => {
      let pathname;
      try { pathname = decodeURIComponent(new URL(request.url).pathname); } catch (_) { return new Response(null, { status: 404 }); }
      const marker = '/aym.modasa/';
      const at = pathname.indexOf(marker);
      if (at < 0) return new Response(null, { status: 404 });
      const rel = pathname.slice(at + marker.length);
      const file = path.resolve(root, rel);
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response(null, { status: 404 });
      const type = /\.css$/i.test(file) ? 'text/css' : /\.(?:js|mjs)$/i.test(file) ? 'application/javascript' : 'application/octet-stream';
      return new Response(fs.readFileSync(file), { status: 200, headers: { 'content-type': type } });
    })],
  };
}
module.exports = localResourceLoader;
