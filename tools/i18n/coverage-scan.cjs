/* vm-driven i18n helper: check coverage gaps, emit Object.assign blocks */
const fs=require('fs'), vm=require('vm');
const file=require('path').resolve(__dirname,'..','..','site','index.html');
function core(html){
  const start=html.indexOf('  var DICT = {');
  const end=html.indexOf('  function bootI18n(', start);
  return '(function(){'+html.slice(start,end)+'\n; globalThis.__DICT=DICT; globalThis.__translate=translate; globalThis.__words=WORD_KEYS; })();';
}
function sandbox(stored){
  const el=()=>({nodeType:1,tagName:'DIV',setAttribute(){},getAttribute(){return null;},hasAttribute(){return false;},classList:{contains(){return false;},toggle(){}},parentElement:null,querySelectorAll(){return [];},closest(){return null;},addEventListener(){}});
  const doc={nodeType:9,readyState:'complete',documentElement:el(),body:el(),createTreeWalker(){return {nextNode(){return null;}};},querySelectorAll(){return [];},querySelector(){return null;},getElementById(){return null;},addEventListener(){},dispatchEvent(){return true;},createElement(){return el();}};
  const store=new Map(Object.entries(stored||{}));
  const sb={document:doc,NodeFilter:{SHOW_TEXT:4},localStorage:{getItem(k){return store.has(k)?store.get(k):null;},setItem(k,v){store.set(k,String(v));}},setTimeout(){return 0;},clearTimeout(){},CustomEvent:class{constructor(t,o){this.type=t;Object.assign(this,o||{});}},WeakMap,Set,Map,JSON,console};
  sb.window=sb; sb.globalThis=sb; sb.self=sb;
  vm.createContext(sb); vm.runInContext(core(fs.readFileSync(file,'utf8')),sb,{filename:'i18n-core.js'});
  return sb;
}
function esc(s){ return s.replace(/\\/g,'\\\\').replace(/"/g,'\\"'); }
function block(name,pairs,per=4){
  const lines=[];
  for(let a=0;a<pairs.length;a+=per) lines.push('    '+pairs.slice(a,a+per).map(([k,v])=>`"${esc(k)}": "${esc(v)}"`).join(', ')+',');
  return `  Object.assign(DICT.${name}, {\n`+lines.join('\n').replace(/,$/,'')+`\n  });\n`;
}
const mode=process.argv[2];
const sb=sandbox();
const EN=sb.__DICT.en, HI=sb.__DICT.hi;
if(mode==='check'){
  const rows=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
  const missEn=rows.filter(([g])=>!(g in EN)), missHi=rows.filter(([g,,h],i)=>!(g in HI));
  console.log('rows',rows.length,'| missing from DICT.en:',missEn.length,'| missing from DICT.hi:',missHi.length);
  console.log('already covered en:',rows.filter(([g])=>g in EN).length);
  for(const [g,e] of missEn.slice(0,20)) console.log('  EN+',JSON.stringify(g),'=>',JSON.stringify(e));
} else if(mode==='emit'){
  const rows=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
  const pairsEn=[],pairsHi=[];
  const raw=fs.readFileSync(file,'utf8');
  let dropped=0;
  for(const [g,e,h] of rows){
    if(!raw.includes(g)){ dropped++; console.log('  DROP (not present in file):', JSON.stringify(g)); continue; }
    if(!(g in EN)) pairsEn.push([g,e]);
    if(!(g in HI)) pairsHi.push([g,h]);
  }
  console.log('dropped invented keys:',dropped);
  const out=block('en',pairsEn)+block('hi',pairsHi);
  fs.writeFileSync('/tmp/block.js',out);
  fs.writeFileSync('/tmp/pending.js',JSON.stringify(pairsEn.map(([k,v])=>[k,v]).filter(([k,v])=>!v)));
  console.log("wrote /tmp/block.js and /tmp/pending.js");
  console.log('emitted en',pairsEn.length,'hi',pairsHi.length,'chars',out.length);
} else if(mode==='corpus'){
  const raw=fs.readFileSync(file,'utf8');
  const GU=/[\u0A80-\u0AFF]/;
  const BAD=/=|\\|\(|\)|getElementById|querySelector|localStorage|addEventListener|https?:|function|=>|\bvar\b|console\.|RegExp|class:|display:|font-|margin:|padding:|\bif\b|\breturn\b|[<>{}|`]|\.replace|\.split|\.join|['"]\s*\+/;
  const corpus=new Map();
  const noScript=raw.replace(/<script[^>]*>[\s\S]*?<\/script>/g,'').replace(/<style[^>]*>[\s\S]*?<\/style>/g,'');
  for(const m of noScript.matchAll(/>([^<>{}\n]{1,140})</g)){ const v=m[1].trim(); if(v&&GU.test(v)&&!v.includes('&')&&!BAD.test(v)) corpus.set(v,(corpus.get(v)||0)+1); }
  for(const m of noScript.matchAll(/(?:placeholder|aria-label|title|alt)="([^"\n]{1,140})"/g)){ const v=m[1].trim(); if(v&&GU.test(v)&&!BAD.test(v)) corpus.set(v,(corpus.get(v)||0)+1); }
  const dictStart=raw.indexOf('  var DICT = {'), dictEnd=raw.indexOf('  var EN_SOURCE = {};',dictStart);
  const js=raw.slice(0,dictStart)+raw.slice(dictEnd);
  const numRanges=[];
  for(const m of raw.matchAll(/var (?:GU_NUM|U|words|TENS|ONES|LACHS)\s*=\s*\[/g)){ const close=raw.indexOf(']',m.index); numRanges.push([m.index, close<0?m.index+4000:close]); }
  const inNumList=(pos)=>numRanges.some(([a,b])=>pos>=a&&pos<=b);
  const lines=raw.split('\n');
  const lineIsWordList=(pos)=>{ const idx=raw.slice(0,pos).split('\n').length-1; const line=lines[idx]||''; const n=(line.match(/['"][^'\n"\u0A80-\u0AFF]*['"]\s*,/g)||[]).length; return n>=3; };
  for(const m of js.matchAll(/'([^'\n\\"]{1,200})'|"([^"\n\\']{1,200})"/g)){ const v=(m[1]||m[2]||'').trim(); if(v&&GU.test(v)&&!BAD.test(v)&&v.length>3&&!lineIsWordList(m.index)&&!inNumList(m.index)) corpus.set(v,(corpus.get(v)||0)+1); }
  sb.window.aymSetLang('en'); const t=sb.window.aymTranslate;
  const resid=[]; let occ=0;
  for(const [k,v] of corpus){ const o=t(k,false); if(GU.test(o)) { resid.push([k,v,o]); occ+=v; } }
  resid.sort((a,b)=> b[1]-a[1] || a[0].length-b[0].length);
  console.log('corpus',corpus.size,'| residual unique',resid.length,'| residual occurrences',occ);
  const min=Number(process.argv[3]||2);
  const out=resid.filter(r=>r[1]>=min).map(([k,v])=>[k,'','']);
  fs.writeFileSync('/tmp/corpus_todo.json',JSON.stringify(out,null,0));
  console.log('to translate (>= '+min+'):',out.length);
  for(const [k,v,o] of resid.slice(0,Number(process.argv[4]||80))) console.log(v,'|',JSON.stringify(k.slice(0,90)),'=>',JSON.stringify(o.slice(0,70)));
}
