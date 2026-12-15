
// DuoType for macOS: glue between the shared engine (build/engine-web.js) and the Swift input method.
// It mirrors current(), commit(), remember(), undo() and completion() in src/browser-ui.js and the
// dictionary format in src/browser-settings.js, so the browser, Windows and macOS builds learn alike.
const macPunct={',':'，','.':'。','!':'！','?':'？',';':'；',':':'：'};
const macValid=(key,v)=>typeof key==='string'&&typeof v==='string'&&/^[a-z]{1,40}$/.test(key)&&v.length<=80&&!!v.trim()&&!/[^\x20-\x7e㐀-鿿！？：，。、；…（）“”【】《》—·]|[|]/.test(v);
// Mac learning is opt-in. Private sessions cannot consult the normal maps.
prefs.learn=false;
let macLast=null,macNormal=null;
function macForgetSession(){
 macLast=null;
 cache.clear();
}
function macPrivate(on){
 macForgetSession();
 if(on&&!macNormal){
  macNormal={history,prefs};
  history=new Map();
  prefs={...prefs,learn:false};
 }else if(!on&&macNormal){
  ({history,prefs}=macNormal);
  macNormal=null;
 }
 return !!macNormal;
}
const macSerialize=()=>[...history].map(([key,h])=>({key,value:h.v,count:h.n,kind:h.kind}));
const macContextRows=()=>[...history].filter(([,h])=>h.contexts).map(([key,h])=>[key,!!h.scoped,h.contexts]);
function macSave(){
 if(!macNormal&&typeof nativeSave==='function')nativeSave(JSON.stringify({version:1,prefs,words:macSerialize(),contexts:macContextRows()}));
}
function macReadRows(data){
 if(!Array.isArray(data)||data.length>5000)throw new Error('最多可导入 5000 条 JSON 记录');
 const result=new Map();
 for(const row of data){
  if(!row||!macValid(row.key,row.value)||result.has(row.key)||!['P','A','C'].includes(row.kind)||!Number.isInteger(row.count)||row.count<0||row.count>999999)throw new Error('请检查重复缩写和 key、value、kind、count 字段');
  result.set(row.key,{v:row.value,kind:row.kind,n:row.count,chosen:row.kind!=='A'});
 }
 return result;
}
function macRestoreContexts(records,contexts){
 if(!Array.isArray(contexts))return;
 for(const item of contexts.slice(0,5000)){
  if(!Array.isArray(item))continue;
  const [k,scoped,pairs]=item,row=records.get(k);
  if(!row||row.kind==='P'||!Array.isArray(pairs)||!pairs.length||pairs.length>12)continue;
  if(!pairs.every(p=>Array.isArray(p)&&(p.length===2||p.length===3&&Number.isInteger(p[2])&&p[2]>=1&&p[2]<=999999)&&typeof p[0]==='string'&&/^[0-9a-f]{8}$/.test(p[0])&&macValid(k,p[1])))continue;
  row.contexts=pairs;if(scoped===true)row.scoped=true;
 }
}
// Returns the number of personal entries loaded, or -1 when the saved file is unreadable.
function macLoad(text){
 try{
  const cfg=JSON.parse(text);
  if(cfg?.version!==1||!Array.isArray(cfg.words))return -1;
  if(cfg?.prefs&&typeof cfg.prefs==='object')for(const k in defaults)if(typeof cfg.prefs[k]===typeof defaults[k])prefs[k]=cfg.prefs[k];
  if(!['auto','zh','en'].includes(prefs.language))prefs.language='auto';
  if(!['auto','zh','en'].includes(prefs.marks))prefs.marks='auto';
  if(prefs.name&&prefs.code)prefs.code=false;
  history=macReadRows(cfg?.words||[]);macRestoreContexts(history,cfg?.contexts);
  return history.size;
 }catch{return -1}
}
function macRemember(k,v,kind='A',before=''){
 if(macNormal||(!prefs.learn&&kind!=='P'))return;
 if(!macValid(k,v))return;
 const old=history.get(k);
 if(old?.kind==='P'&&old.v!==v&&kind!=='P')return;
 const automatic=kind==='A';
 const bucket=kind==='C'&&!prefs.code&&old?.kind!=='P'?contextKey(contextOf(before)):'';
 if(kind==='A'&&old?.chosen&&old.v!==v)return;
 const same=old?.v===v;
 if(same&&(old.kind==='P'||kind==='A'&&old.chosen))kind=old.kind;
 let removed;
 if(!old&&history.size>=5000){
  const least=[...history].filter(([,r])=>r.kind!=='P').sort((a,b)=>a[1].n-b[1].n)[0];
  if(!least)return;removed=least;history.delete(least[0]);
 }
 let row={v,n:same?Math.min(999999,old.n+1):1,chosen:kind!=='A',kind};
 if(kind!=='P'&&old?.contexts)row.contexts=old.contexts;
 if(bucket){
  if(old?.kind==='C'&&!old.scoped)row={...old};
  else row.scoped=true;
  const previous=old?.contexts?.find(([key])=>key===bucket);
  const count=previous?.[1]===v?Math.min(999999,(previous[2]||1)+1):1;
  row.contexts=[[bucket,v,count],...(old?.contexts||[]).filter(([key])=>key!==bucket)].slice(0,12);
 }else if(old?.scoped&&automatic&&same)row.scoped=true;
 history.set(k,row);
 macSave();return removed;
}
function macMarks(ch,before){
 if(!Object.hasOwn(macPunct,ch))return ch;
 if(prefs.code||prefs.marks==='en'||prefs.language==='en')return ch;
 return prefs.marks==='zh'||isZH(before.trimEnd().slice(-1))?macPunct[ch]:ch;
}
function macCompletion(k){
 if(!k||k.length<2||prefs.language==='en'||prefs.code||en.has(k))return null;
 const e=[...history].filter(([key,r])=>key.startsWith(k)&&key!==k&&(r.n>=2||r.kind==='P'||r.v.includes(' '))).sort((a,b)=>b[1].n-a[1].n)[0];
 return e?{key:e[0],value:e[1].v}:null;
}
// raw: the letters being composed. before: text to the left of the composition.
function macCompose(raw,before,force){
 const out={key:raw,offset:0,pending:'',before,choices:[],note:'',blocked:false,tooLong:false,
  autoSpace:false,keepEnglish:false,canForce:false,completion:null};
 if(!raw||prefs.language==='en')return out;
 if(raw.length>maxPinyin){out.tooLong=true;out.note='连续拼音超过 '+maxPinyin+' 个字母，请用空格或标点分段';return out}
 const prior=before.slice(-1);
 if(prior&&!/[\s㐀-鿿，。？！；：、“”‘’（）【】—,;!?("]/.test(prior)){out.blocked=true;return out}
 const part=composition(raw,before,force),c=part.choices;
 Object.assign(out,{key:part.k,offset:part.offset,pending:part.pending||'',before:part.before,choices:[...c],keepEnglish:!!c.keepEnglish});
 out.note=part.pending?'继续输入拼音 · '+part.pending:part.offset?'保留英文 · 转换 '+part.k:c.keepEnglish?'空格保留英文 · 按 ↓ 选中文':
  c.contextual?'按语境选词':c.hot?'热词推荐':c.fixed?'自动纠错　'+part.k+' → '+c.fixed:c.fuzzy?'模糊拼音　'+part.k+' → '+c.fuzzy:'';
 out.autoSpace=!!(prefs.spacing&&!prefs.code&&prefs.language==='auto'&&isZH(part.before.slice(-1))&&en.has(part.k));
 if(!part.pending)out.completion=macCompletion(part.k);
 if(!c.length&&raw.length>=2&&!prefs.code&&!force&&raw===raw.toLowerCase()&&decode(raw,before,true).length){out.canForce=true;out.note='↓ 按拼音查词'}
 return out;
}
function macCommit(key,selected,explicit,before){
 if(macNormal||!prefs.learn){macLast=null;return}
 macLast={key,prev:history.get(key)};
 macLast.removed=macRemember(key,selected,explicit?'C':'A',before);
}
function macUndo(){
 if(!macLast)return;
 const {key,prev,removed}=macLast;macLast=null;
 if(prev)history.set(key,prev);else history.delete(key);
 if(removed)history.set(...removed);
 macSave();
}
function macForget(){macLast=null}
function macPin(key,value){
 if(macNormal)throw new Error('隐私模式已暂停个人词库');
 key=String(key).toLowerCase().trim();value=String(value).trim();
 if(!macValid(key,value))throw new Error('简拼请用 1–40 个英文字母，词条限 80 个字符，支持中英文、数字和常用标点，不含竖线。');
 if(!history.has(key)&&history.size>=5000)throw new Error('词典已满，请先移除部分记录。');
 macRemember(key,value,'P');return key;
}
function macImport(text){
 if(macNormal)throw new Error('隐私模式已暂停个人词库');
 let data;
 try{data=JSON.parse(String(text).replace(/^﻿/,''))}catch{throw new Error('文件不是有效的 JSON')}
 // Legacy Mac profiles are imported only on explicit request, without settings or context.
 if(data?.version===1&&Array.isArray(data.words))data=data.words;
 const rows=macReadRows(data),merged=new Map([...history,...rows]);
 if(merged.size>5000)throw new Error('合并后超过 5000 条，请先清理词典');
 history=merged;macLast=null;macSave();return rows.size;
}
function macExport(){return JSON.stringify(macSerialize(),null,2)}
function macClear(){if(macNormal)return;history=new Map();macLast=null;macSave()}
function macCount(){return history.size}
function macPrefs(){return JSON.stringify(prefs)}
function macSetPref(k,v){
 if(macNormal&&k==='learn')return false;
 if(!Object.hasOwn(defaults,k)||typeof v!==typeof defaults[k])return false;
 if(k==='language'&&!['auto','zh','en'].includes(v)||k==='marks'&&!['auto','zh','en'].includes(v))return false;
 prefs[k]=v;
 if(k==='name'&&v)prefs.code=false;
 if(k==='code'&&v)prefs.name=false;
 macSave();return true;
}
