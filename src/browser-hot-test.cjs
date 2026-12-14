// Node 16+, offline. Only the vm's mock storage and mock fetch are accessible.
const fs=require('fs'),vm=require('vm'),assert=require('assert').strict;
const js=fs.readFileSync(__dirname+'/browser-hot.js','utf8');
const url='https://raw.githubusercontent.com/alswl/rime-selected/master/selected.wangluoliuxingxinci.dict.yaml';
const day=86400000, root='duotype.hot.v1.', settle=()=>new Promise(resolve=>setImmediate(resolve));
let checks=0;
function check(ok,label){assert.ok(ok,label);checks++}
function sample(count=3000,extra=''){
 const lines=['# Rime dictionary','---','name: selected.wangluoliuxingxinci','version: "2026.10.04"','...'];
 for(let i=0;i<count;i++)lines.push('测试\t'+String.fromCharCode(97+Math.floor(i/676),97+Math.floor(i/26)%26,97+i%26)+' ce');
 return lines.join('\n')+'\n'+extra+'\t\n';
}
const raw=sample(), newer=raw.replace('2026.10.04','2026.10.05'),old=raw.replace('2026.10.04','2025.10.04');
function mock(initial={},hidden=false,blocked=false){
 const env={clock:Number(initial.attempt)||Date.UTC(2026,10,5),requests:[],reply:{data:newer}};
 const store={...initial},callbacks={};
 const element=()=>({addEventListener:(key,fn)=>callbacks[key]=fn});
 const ui={hotAuto:element(),hotNow:element(),hotStatus:element(),'dt-input':element()};
 const document={...element(),getElementById:key=>ui[key],hidden};
 const localStorage={
  getItem(k){if(blocked)throw Error();return store[k.slice(root.length)]??null},
  setItem(k,v){if(blocked)throw Error();store[k.slice(root.length)]=v}
 };
 const window={...element(),async fetch(target,options){
  env.requests.push([target,options]);
  const r=env.reply;
  if(r.fail)throw Error('offline');
  if(r.hang)return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(Error('timeout'))));
  const bytes=Buffer.from(r.data??newer);
  const chunks=[bytes.subarray(0,raw.indexOf('测试')+1),bytes.subarray(raw.indexOf('测试')+1)];
  const reader={async read(){if(!chunks.length&&r.cut)throw Error('connection reset');
   return chunks.length?{value:chunks.shift()}:{done:true}},async cancel(){env.cancelled=true}};
  return {ok:!r.error,status:r.status??200,url:r.url??url,body:r.empty?null:{getReader:()=>reader},
   headers:{get:key=>key==='Content-Length'?r.length??null:null}};
 }};
 const ctx={window,localStorage,document,TextEncoder,TextDecoder,AbortController,Date:class extends Date{static now(){return env.clock}},
  setInterval(fn,ms){env.period=ms;env.tick=fn},setTimeout(fn,ms){env.timeout=ms;env.expire=fn},clearTimeout(){}};
 vm.runInNewContext('let networkTerms=new Map();\n'+js+'\nglobalThis.terms=()=>networkTerms;',ctx);
 callbacks.DOMContentLoaded();
 return Object.assign(env,{store,callbacks,document,ui,parse:ctx.parsePublicWords,terms:ctx.terms,
  manual:ui.hotNow.onclick,toggle(value){ui.hotAuto.checked=value;ui.hotAuto.onchange()}});
}
async function main(){
 const m=mock({public:raw}),parse=m.parse;
 check(parse(raw).words.size===3000,'minimum');
 check(parse('\uFEFF'+raw.replace(/\n/g,'\r\n')).version==='2026.10.04','CRLF');
 check(parse(sample(16000)).words.size===16000,'maximum');
 if(process.argv[2])check(parse(fs.readFileSync(process.argv[2],'utf8')).words.size>=3000,'local fixture');
 const reject=(data,label)=>{assert.throws(()=>parse(data),label);checks++};
 for(const data of [null,'',sample(2999),sample(16001),'x'.repeat(524289),sample(3000,'大'.repeat(170000)+'\n')])reject(data,'size');
 for(const cut of [1,2,3,40,200,raw.length/2])reject(raw.slice(0,-cut),'truncated');
 for(const v of ['','0000.01.01','2026.02.29','2026.10.32','2026.15.01','2026.1.1','2026-10-04'])reject(raw.replace('2026.10.04',v),'date');
 for(const field of ['---','...','name:','selected.','version:','"2026','04"'])reject(raw.replace(field,''),'header');
 for(const extra of ['---','...','name: other','version: 2026.01.01','\0','\r!'])reject(raw.replace('...\n',extra+'\n...\n'),'duplicate');
 const rows=parse(sample(3000,['时间','时间','事件','实践','世间','十件','试剑','石剑'].map(t=>t+'\tshi jian\n').join('')+
 'A站\ta zhan\n你好\tni\n你好\tNI hao\n你好\tni  hao\n你\tni\n你好\tni hao\t1\n你好\tni haooooo\n')).words;
 check(rows.size===3001,'bad rows');check(rows.get('shijian').join(' ')==='时间 事件 实践 世间 十件 试剑','deduplicate and cap');
 await m.tick();check(!m.requests.length&&m.terms().size===3000,'disabled retains cache');
 const active=m.terms();
 for(const reply of [{fail:true},{error:true,status:503},{status:206},{url:'https://example.invalid/'},{empty:true},
  {data:old},{data:raw.slice(0,-1)},{data:Buffer.from([255])},{length:524289},{length:500000},{data:'x'.repeat(524289)},{cut:true}]){
  m.reply=reply;await m.manual();
  check(m.store.result==='failed'&&m.terms()===active&&m.store.public===raw&&!m.ui.hotNow.disabled,'retain on failure');
 }
 check(m.cancelled,'stream cancelled');
 const [target,req]=m.requests[0];
 check(target===url&&req.credentials==='omit'&&req.referrerPolicy==='no-referrer'&&req.redirect==='error'&&!req.body,'request privacy');
 m.reply={hang:true};const pending=m.manual(),n=m.requests.length;
 await m.manual();check(m.requests.length===n&&m.timeout===15000,'busy');
 m.expire();await pending;check(m.terms()===active&&!m.ui.hotNow.disabled,'timeout');
 m.toggle(true);m.clock+=day-1;await m.tick();check(m.requests.length===n&&m.period===3600000,'throttle after failure');
 m.reply={};m.clock++;await m.tick();check(m.store.public===newer&&m.store.result==='ok','24h');
 const restart=mock(m.store);await settle();check(!restart.requests.length&&restart.terms().size===3000,'restart');
 const h=mock({auto:'1'},true);check(!h.requests.length,'hidden');
 h.document.hidden=false;await h.callbacks.visibilitychange();check(h.store.public===newer,'visible');
 const blocked=mock({},false,true);await blocked.manual();check(blocked.terms().size===3000&&blocked.ui.hotStatus.textContent.includes('存储受限'),'storage blocked');
 const bad=mock({public:'garbage'});check(!bad.terms().size,'corrupt cache');
 const off=mock({public:raw});off.toggle(true);off.toggle(false);await settle();check(off.store.public===raw,'disabled mid-flight');
 const typing=mock({public:raw});typing.document.activeElement=typing.ui['dt-input'];typing.document.activeElement.value='a';
 typing.reply={data:sample(4001)};typing.toggle(true);await settle();
 check(typing.terms().size===3000&&typing.store.public!==raw,'deferred');
 typing.reply={data:newer};await typing.manual();check(typing.store.result==='failed','reject excessive shrink before blur');
 typing.callbacks.blur();check(typing.terms().size===4001,'commit on blur');
 typing.clock+=day;typing.reply={data:sample(4002)};await typing.tick();
 typing.reply={data:sample(4100)};await typing.manual();typing.callbacks.blur();
 check(typing.terms().size===4100,'newer same-version manual wins');
 console.log('Browser offline: '+checks+' passed');
}
main().catch(e=>{console.error(e);process.exitCode=1});
