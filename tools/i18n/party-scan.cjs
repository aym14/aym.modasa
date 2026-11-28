const fs=require("fs"),path=require("path"),vm=require("vm");
const path0=require("path");
const R=path0.resolve(__dirname,"..","..");
const GU=/[\u0A80-\u0AFF]/;
const html=fs.readFileSync(path.join(R,"site","index.html"),"utf8");
const start=html.indexOf("  var DICT = {");const end=html.indexOf("  function bootI18n(",start);
const el=()=>({nodeType:1,tagName:"DIV",setAttribute(){},getAttribute:()=>null,hasAttribute:()=>false,classList:{contains:()=>false,toggle(){}},parentElement:null,querySelectorAll:()=>[],querySelector:()=>null,closest:()=>null,addEventListener(){},childNodes:[],firstChild:null,textContent:""});
const doc={nodeType:9,readyState:"complete",documentElement:el(),body:el(),head:el(),title:"",createTreeWalker:()=>({nextNode:()=>null}),createTextNode:v=>({nodeType:3,nodeValue:v}),querySelectorAll:()=>[],querySelector:()=>null,getElementById:()=>null,addEventListener(){},removeEventListener(){},dispatchEvent:()=>true};
const sb={document:doc,NodeFilter:{SHOW_TEXT:4},localStorage:{getItem:()=>null,setItem(){}},setTimeout:()=>0,clearTimeout(){},CustomEvent:class{},WeakMap,Set,Map,JSON,console};
sb.window=sb;sb.self=sb;sb.globalThis=sb;vm.createContext(sb);
vm.runInContext("(function(){"+html.slice(start,end)+"\nglobalThis.__t=translate;globalThis.__D=DICT;globalThis.__set=c=>{window.aymSetLang(c)};})();",sb);
sb.__set("en");
const t=sb.__t,D=sb.__D;
const files=["party-requests.js","party-cloud.js","party-mobile-email-login.js","admin-account-recovery.js","party-mobile-email-login-v8.js","party-mobile-email-login-v9.js"];
const seen=new Map();
for(const f of files){
  const p=path.join(R,"site",f); if(!fs.existsSync(p))continue;
  const src=fs.readFileSync(p,"utf8");
  const lines=src.split("\n");
  for(const m of src.matchAll(/'([^'\n]{2,160})'|"([^"\n]{2,160})"|`([^`\n]{2,160})`/g)){
    let v=(m[1]||m[2]||m[3]||"").trim();
    if(!v||!GU.test(v))continue;
    if(/[[\]{}()<>|\\=;]|\bfunction\b|=>|querySelector|getElementById|localStorage|\.map|\.join|\.split|\.replace|addEventListener|:\s*$/g.test(v)) { /* allow simple html below */ }
    // strip tags for labels coming from template html
    const plain=v.replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
    const cand=plain.length>=2?plain:v;
    if(!GU.test(cand))continue;
    if(cand.length>160)continue;
    if(!seen.has(cand))seen.set(cand,{file:f,line:lines.slice(0,src.slice(0,m.index).split("\n").length-1).join("\n").split("\n").length});
  }
}
const leaks=[...seen.keys()].filter(v=>GU.test(t(v))&&!(v in D.en));
console.log("party-side Gujarati strings:",seen.size,"| untranslated:",leaks.length);
leaks.forEach(v=>console.log(JSON.stringify(v)));
