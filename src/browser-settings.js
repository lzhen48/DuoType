const valid=(key,v)=>typeof key==='string'&&typeof v==='string'&&/^[a-z]{1,40}$/.test(key)&&v.length<=80&&!!v.trim()&&!/[^\x20-\x7e\u3400-\u9fff！？：，。、；…（）“”【】《》—·]|[|]/.test(v);
const identity='duotype.local.v2';
const serialize=()=>[...history].map(([key,h])=>({key,value:h.v,count:h.n,kind:h.kind}));
// The portable dictionary stays compatible with Windows. Contexts stay in this browser.
const contextRows=()=>[...history].filter(([,h])=>h.contexts).map(([key,h])=>[key,!!h.scoped,h.contexts]);
function restoreContexts(records,contexts){
 if(!Array.isArray(contexts))return;
 for(const item of contexts.slice(0,5000)){
  if(!Array.isArray(item))continue;
  const [k,scoped,pairs]=item,row=records.get(k);
  if(!row||row.kind==='P'||!Array.isArray(pairs)||!pairs.length||pairs.length>12)continue;
  if(!pairs.every(p=>Array.isArray(p)&&(p.length===2||p.length===3&&Number.isInteger(p[2])&&p[2]>=1&&p[2]<=999999)&&typeof p[0]==='string'&&/^[0-9a-f]{8}$/.test(p[0])&&valid(k,p[1])))continue;
  row.contexts=pairs;if(scoped===true)row.scoped=true;
 }
}
function readRows(data){
 if(!Array.isArray(data)||data.length>5000)throw new Error('最多可导入 5000 条 JSON 记录');
 const result=new Map();
 for(const row of data){
  if(!row||!valid(row.key,row.value)||result.has(row.key)||!['P','A','C'].includes(row.kind)||!Number.isInteger(row.count)||row.count<0||row.count>999999)throw new Error('请检查重复缩写和 key、value、kind、count 字段');
  result.set(row.key,{v:row.value,kind:row.kind,n:row.count,chosen:row.kind!=='A'});
 }
 return result;
}
const switches={fuzzy:'模糊拼音',abbr:'简拼输入',correction:'自动纠错',spacing:'中英自动留空',learn:'学习选词与错拼',mixed:'中英整句学习',save:'保存到本机'};
const fkeys=['F2','F4','F6','F7','F8','F9','F10'];
const shortcuts={confirm:['确认',[' ','Enter']],select:['选词',['digits','numpad']],toggle:['中英切换',fkeys],more:['展开',['Tab',...fkeys]],names:['人名',fkeys],program:['编程',fkeys],complete:['补全',fkeys],prev:['上一页',['PageUp',...fkeys]],next:['下一页',['PageDown',...fkeys]]};
const labelKey=k=>({' ':'Space',digits:'1–9',numpad:'小键盘 1–9'})[k]||k;
function checkConfig(config){
 if(!config||typeof config.name!=='boolean'||typeof config.code!=='boolean'||(config.name&&config.code))return false;
 for(const k in switches)if(typeof config[k]!=='boolean')return false;
 for(const k in shortcuts)if(!shortcuts[k][1].includes(config[k]))return false;
 return ['auto','zh','en'].includes(config.language)&&['auto','zh','en'].includes(config.marks)&&new Set(Object.keys(shortcuts).map(k=>config[k])).size===Object.keys(shortcuts).length;
}
let stored=false;
try{
 const cfg=JSON.parse(localStorage.getItem(identity)||'null');
 if(cfg&&cfg.prefs?.save&&checkConfig(cfg.prefs)){history=readRows(cfg.words);restoreContexts(history,cfg.contexts);prefs=cfg.prefs;stored=true}
}catch{}
function persist(){
 id('note').textContent='本地语言模型 · 离线热词 '+hotRows.length+' 条 · '+(prefs.save?'个人词典已保存在当前浏览器。':'刷新后将清空试打记忆。');
 try{
  if(prefs.save){localStorage.setItem(identity,JSON.stringify({prefs,words:serialize(),contexts:contextRows()}));stored=true}
  else if(stored){localStorage.removeItem(identity);stored=false}
 }catch{if(prefs.save||stored)id('note').textContent='当前浏览器不允许本机存储，请导出个人词典。'}
}
function resetView(){
 setMenu();recent=null;
 for(const k of ['language','marks'])id(k).value=prefs[k];
 for(const k of ['name','code']){id(k).setAttribute('aria-pressed',String(prefs[k]));id(k).title=prefs[k==='name'?'names':'program']}
 id('selectHint').textContent=labelKey(prefs.select);id('confirmHint').textContent=labelKey(prefs.confirm);
 persist();input.focus();render();
}
for(const k of ['language','marks'])id(k).onchange=e=>{prefs[k]=e.target.value;resetView()};
for(const k of ['name','code'])id(k).onclick=()=>{prefs[k]=!prefs[k];if(prefs[k])prefs[k==='name'?'code':'name']=false;resetView()};
function controls(conf){
 id('error').textContent='';id('toggles').replaceChildren();id('hotkeys').replaceChildren();
 for(const [k,label] of Object.entries(switches)){
  const row=document.createElement('label'),field=document.createElement('input');field.type='checkbox';field.id='pref-'+k;field.checked=conf[k];row.append(field,label);id('toggles').append(row);
 }
 for(const [k,[label,keys]] of Object.entries(shortcuts)){
  const row=document.createElement('label'),field=document.createElement('select');field.id='pref-'+k;
  for(const key of keys)field.add(new Option(labelKey(key),key));field.value=conf[k];row.append(label,field);id('hotkeys').append(row);
 }
}
id('settingsOpen').onclick=()=>{controls(prefs);id('settings').showModal()};
id('restore').onclick=()=>controls(defaults);
id('apply').onclick=()=>{
 const draft={...prefs};for(const k in switches)draft[k]=id('pref-'+k).checked;for(const k in shortcuts)draft[k]=id('pref-'+k).value;
 if(!checkConfig(draft)){id('error').textContent='快捷键不能重复，请重新选择。';return}
 if(prefs.save&&!draft.save&&!confirm('关闭本机保存将删除本页保存的词典副本。本次会话仍保留全部词条。继续吗？'))return;
 prefs=draft;id('settings').close();resetView();
};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d=>d.onclose=()=>input.focus());
const initials={帮:'b',我:'w',看:'k',一:'y',下:'x',这:'z',个:'g',很:'h',重:'z',要:'y',觉:'j',得:'d',可:'k',以:'y',改:'g',做:'z',你:'n',是:'s',的:'d',件:'j',事:'s',好:'h',请:'q',发:'f',给:'g',会:'h',议:'y',时:'s',间:'j',明:'m',天:'t',有:'y',问:'w',题:'t',吗:'m',想:'x',用:'y',中:'z',文:'w'};
function alias(v){
 let key='';
 for(const t of v.match(/[a-zA-Z]+|[\u3400-\u9fff]/g)||[]){
  if(/^[a-zA-Z]/.test(t))key+=t[0].toLowerCase();
  else if(initials[t])key+=initials[t];
  else for(const [c,h] of history)if(h.v===t){key+=c[0];break}
 }
 return key.slice(0,40);
}
function line(){
 const before=input.value.slice(0,input.selectionStart);
 return before.slice(before.lastIndexOf('\n')+1).trim().replace(/[.。？！!?，,]+$/,'');
}
function learnLine(){
 const v=line();if(!/[a-zA-Z]/.test(v)||!/[\u3400-\u9fff]/.test(v)||v.length>80||/@|:\/\/|\d{6}|密码|password|token|api[_ -]?key/i.test(v))return;
 const k=alias(v);if(k.length>=3&&valid(k,v)&&(!history.has(k)||history.get(k).v===v))remember(k,v,'A');
}
function showWords(){
 const find=id('filter').value.trim().toLowerCase(),entries=id('entries');entries.replaceChildren();
 const rows=serialize().filter(r=>(r.key+' '+r.value).toLowerCase().includes(find)).sort((a,b)=>b.count-a.count);
 id('total').textContent=rows.length+' 条';
 if(!rows.length)entries.textContent='还没有匹配的词条';
 for(const r of rows.slice(0,100)){
  const row=document.createElement('div');row.className='entry';
  const key=document.createElement('b'),v=document.createElement('span'),count=history.get(r.key).contexts?.length;
  key.textContent=r.key;v.textContent=r.value+' · '+(r.kind==='P'?'固定':r.count+' 次')+(count?' · '+count+' 种语境':'');row.append(key,v);
  button(row,'编辑',()=>{id('alias').value=r.key;id('text').value=r.value},'right');
  button(row,'移除',()=>{history.delete(r.key);recent=null;persist();showWords()});entries.append(row);
 }
 if(rows.length>100)entries.append('已显示前 100 条，请使用筛选查找其他词条。');
}
function openDictionary(v=''){
 id('dictNote').textContent='';id('text').value=v;id('alias').value=alias(v);id('filter').value='';showWords();id('dictionary').showModal();
}
id('filter').oninput=showWords;
id('dictOpen').onclick=()=>openDictionary();id('remember').onclick=()=>openDictionary(line());
id('pin').onclick=()=>{
 const k=id('alias').value.toLowerCase().trim(),v=id('text').value.trim();
 if(!valid(k,v)){id('dictNote').textContent='简拼请用 1–40 个英文字母，词条限 80 个字符，支持中英文、数字和常用标点，不含竖线。';return}
 if(!history.has(k)&&history.size>=5000){id('dictNote').textContent='词典已满，请先移除部分记录。';return}
 remember(k,v,'P');recent=null;showWords();id('dictNote').textContent='已保存 '+k+' → '+v;id('alias').value=id('text').value='';
};
id('forget').onclick=()=>{if(confirm('清除全部个人词条和纠错记录？')){history.clear();recent=null;persist();showWords();id('dictNote').textContent='个人词典已清空'}};
id('export').onclick=()=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(serialize(),null,2)],{type:'application/json'}));a.download='DuoType-phrases.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
};
id('import').onclick=()=>id('file').click();
id('file').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;e.target.value='';
 try{
  if(f.size>4*1024*1024)throw new Error('文件大小须低于 4 MB');
  const rows=readRows(JSON.parse((await f.text()).replace(/^\uFEFF/,'')));
  const merged=new Map([...history,...rows]);if(merged.size>5000)throw new Error('合并后超过 5000 条，请先清理词典');
  const changed=[...rows.keys()].filter(k=>history.has(k)).length;
  if(changed&&!confirm('有 '+changed+' 个重复简拼，继续会用导入词条替换。确认导入吗？'))return;
  history=merged;recent=null;persist();showWords();id('dictNote').textContent='已导入 '+rows.size+' 条';
 }catch(err){id('dictNote').textContent='导入失败，原词典未更改。'+err.message}
};
resetView();
