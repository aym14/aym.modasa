const fs=require('fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const resource=require('./local-resource-loader.cjs');
const which=process.argv[2];
let html;
if(which==='head'){ const {execSync}=require('child_process'); html=execSync('git show HEAD:index.html',{maxBuffer:1<<26}).toString(); }
else html=fs.readFileSync('site/index.html','utf8');
const vc=new VirtualConsole();
const dom=new JSDOM(html,{url:'https://example.invalid/aym.modasa/index.html',runScripts:'dangerously',resources:resource('site'),pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});w.scrollTo=()=>{};w.confirm=()=>true;}});
const d=dom.window.document;
const el=d.getElementById('entryLoanPanelWrap');
console.log(which,'SYNC | readyState:',d.readyState,'| found:',!!el,'| hidden:',el&&el.classList.contains('is-hidden'),'| style:',el&&el.hasAttribute('style'));
console.log(which,'SYNC | last element:',d.body&&d.body.lastElementChild&&d.body.lastElementChild.id||d.body&&d.body.lastElementChild&&d.body.lastElementChild.tagName,'| childCount:',d.body&&d.body.children.length);
