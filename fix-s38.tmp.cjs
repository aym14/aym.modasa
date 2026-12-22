const fs=require('fs');
function rw(p,fn){let s=fs.readFileSync(p,'utf8');s=fn(s);fs.writeFileSync(p,s);}
// module-page fab
rw('tools/module-page-runtime.test.cjs', s=>{
  const o='assert.match(html, /body\\.ns2026 \\.fab:not\\(\\.is-hidden\\)\\{display:flex!important/);';
  if(!s.includes(o)) throw new Error('mp fab');
  return s.replace(o, o.replace('assert.match(html,','assert.match(pageCss,'));
});
// healthcheck CSS-source asserts -> pageCss (line-based for robustness)
rw('tools/healthcheck.cjs', s=>{
  const lines=s.split('\n'); let n=0;
  lines.forEach((l,i)=>{
    let x=l;
    // CSS regex/includes on html in the flagged regions
    if(/assert\.match\(html, \/\\\.login-links > a/.test(l)) x=x.replace('assert.match(html,','assert.match(pageCss,');
    if(/assert\.match\(html, \/\\\.ns-party-register-cta/.test(l)) x=x.replace('assert.match(html,','assert.match(pageCss,');
    if(/rule\.test\(html\)/.test(l)) x=x.replace('.test(html)','.test(pageCss)');
    if(/login-links\\\.is-one-line/.test(l) && /\.test\(html\)/.test(l)) x=x.replace('.test(html)','.test(pageCss)');
    if(/body\\\.ns2026 \\\\.login-card\\\{flex:0 1 auto/.test(l) && /\.test\(html\)/.test(l)) x=x.replace('.test(html)','.test(pageCss)');
    if(/login-links\\\.is-one-line a\\\{/.test(l) && /\.test\(html\)/.test(l)) x=x.replace('.test(html)','.test(pageCss)');
    if(/login-card\\\{width:min\(760px/.test(l) && /\.test\(html\)/.test(l)) x=x.replace('.test(html)','.test(pageCss)');
    if(l.includes("const upIdx = html.indexOf('.login-links.is-one-line a{text-transform:uppercase")) x=x.replace('html.indexOf','pageCss.indexOf');
    if(l.includes("html.slice(Math.max(0, upIdx - 700), upIdx)")) x=x.replace('html.slice','pageCss.slice');
    if(x!==l){lines[i]=x;n++;}
  });
  console.log('healthcheck',n); return lines.join('\n');
});
// i18n appCode += css
rw('tools/i18n-language.test.cjs', s=>{
  const o=".filter((f) => f.endsWith('.js'))";
  if(!s.includes(o)) throw new Error('i18n filter');
  if(s.includes(".endsWith('.css')")) return s;
  return s.replace(o, ".filter((f) => f.endsWith('.js') || f.endsWith('.css'))");
});
// login-boot cursorOf widen
rw('tools/login-boot-probe.cjs', s=>{
  const o="  const style = [...doc.querySelectorAll('style')].map((x) => x.textContent).join('\\n');";
  if(!s.includes(o)) throw new Error('boot cursorOf');
  if(s.includes('site', 'modules')) return s;
  return s.replace(o, o+"\n  const extra = require('node:fs').readdirSync(require('node:path').join(__dirname, '..', 'site', 'modules')).filter(f => f.endsWith('.css')).map(f => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'site', 'modules', f), 'utf8')).join('\\n');\n  const styleAll = style + '\\n' + extra;");
});
console.log('done');
