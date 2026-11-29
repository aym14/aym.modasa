const fs=require("fs");const vm=require("vm");const html=fs.readFileSync(process.argv[2]||require('path').resolve(__dirname,'..','..','site','index.html'),"utf8");
const GU=/[\u0A80-\u0AFF]/;
const start=html.indexOf("  var DICT = {");const end=html.indexOf("  function bootI18n(",start);
const el=()=>({nodeType:1,tagName:"DIV",setAttribute(){},getAttribute:()=>null,hasAttribute:()=>false,classList:{contains:()=>false,toggle(){}},parentElement:null,querySelectorAll:()=>[],querySelector:()=>null,closest:()=>null,addEventListener(){},appendChild(){},removeChild(){},childNodes:[],firstChild:null,textContent:""});
const doc={nodeType:9,readyState:"complete",documentElement:el(),body:el(),head:el(),title:"",createTreeWalker:()=>({nextNode:()=>null}),createTextNode:v=>({nodeType:3,nodeValue:v}),querySelectorAll:()=>[],querySelector:()=>null,getElementById:()=>null,addEventListener(){},removeEventListener(){},dispatchEvent:()=>true};
const sb={document:doc,NodeFilter:{SHOW_TEXT:4},localStorage:{getItem:()=>null,setItem(){}},setTimeout:()=>0,clearTimeout(){},CustomEvent:class{},WeakMap,Set,Map,JSON,console};
sb.window=sb;sb.self=sb;sb.globalThis=sb;vm.createContext(sb);
vm.runInContext("(function(){"+html.slice(start,end)+"\nglobalThis.__t=translate;globalThis.__set=c=>{window.aymSetLang(c)};})();",sb);
sb.__set("en");
const t=sb.__t;
const noB=html.replace(/<script[^>]*>[\s\S]*?<\/script>/g,"").replace(/<style[^>]*>[\s\S]*?<\/script>/g,"").replace(/<style[^>]*>[\s\S]*?<\/style>/g,"");
const corpus=new Set();
const add=v=>{v=String(v||"").trim();if(!v||v.length<2||v.length>200||!GU.test(v)||/&/.test(v))return;corpus.add(v);};
for(const m of noB.matchAll(/>([^<>{}\n]{1,200})</g))add(m[1]);
for(const m of noB.matchAll(/(?:placeholder|aria-label|title|alt)="([^"\n]{1,200})"/g))add(m[1]);
const dictStart=html.indexOf("  var DICT = {");const dictEnd=html.indexOf("  var EN_SOURCE = {};",dictStart);
const js=html.slice(0,dictStart)+html.slice(dictEnd);
const SKIP=/[[\]{}()<>|`\\=]|getElementById|querySelector|localStorage|setAttribute|addEventListener|https?:|function|=>|\bvar\b|console\.|RegExp|display:|font-|margin:|padding:|\bif\b|\breturn\b|\.replace|\.split|\.join/;
const ranges=[];for(const m of js.matchAll(/var (?:GU_NUM|U|words|TENS|ONES|LACHS)\s*=\s*\[/g)){const c=js.indexOf("]",m.index);ranges.push([m.index,c<0?m.index+4000:c]);}
const inNum=p=>ranges.some(([a,b])=>p>=a&&p<=b);
const lines=js.split("\n");
const isWordList=p=>{const idx=js.slice(0,p).split("\n").length-1;return (((lines[idx]||"").match(/['"][^'"\n]*['"]\s*,/g))||[]).length>=3;};
for(const m of js.matchAll(/'([^'"\n\\]{2,200})'|"([^'"\n\\]{2,200})"/g)){const v=(m[1]||m[2]||"").trim();if(!v||!GU.test(v)||SKIP.test(v))continue;if(inNum(m.index)||isWordList(m.index))continue;corpus.add(v);}
const out=[...corpus].filter(x=>GU.test(t(x)));
const maxLen=+(process.argv[3]||26);
const short=out.filter(x=>x.length<=maxLen);
console.log(JSON.stringify({corpus:corpus.size,residual:out.length,short:short.length},null,0));
/* scratch lists land in the temp dir, never in the repo */
const tmp=require('path').join(require('os').tmpdir(),'resid_');
fs.writeFileSync(tmp+"short.json",JSON.stringify(short,null,1));
fs.writeFileSync(tmp+"all.json",JSON.stringify(out,null,1));
short.forEach(x=>console.log(JSON.stringify(x)));
