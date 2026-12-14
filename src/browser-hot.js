// Network access is independent from the personal dictionary. The only request
// is a credential-free GET to this literal public URL with no query or referrer.
const publicWordURL='https://raw.githubusercontent.com/alswl/rime-selected/master/selected.wangluoliuxingxinci.dict.yaml';
function parsePublicWords(source){
 if(typeof source!=='string'||source.length>524288||new TextEncoder().encode(source).byteLength>524288)throw Error('词表过大');
 const text=source.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
 const header=text.indexOf('\n...\n');
 if(header<0||/[\r\0]/.test(text)||text.lastIndexOf('\n...\n')!==header||!text.endsWith('\n\t\n'))throw Error('词表格式不完整');
 const lines=text.slice(0,header).split('\n').filter(line=>line.trim()&&!line.startsWith('#'));
 const names=lines.filter(line=>line.startsWith('name:')),versions=lines.filter(line=>line.startsWith('version:'));
 const version=versions[0]?.match(/^version:[ \t]*(["']?)(\d{4}\.\d\d\.\d\d)\1[ \t]*$/)?.[2];
 const iso=version?.replace(/\./g,'-');
 if(lines[0]!=='---'||lines.lastIndexOf('---')!==0||names.length!==1||names[0]!=='name: selected.wangluoliuxingxinci'||
    versions.length!==1||!version||iso.startsWith('0000')||!Number.isFinite(Date.parse(iso))||new Date(iso).toISOString().slice(0,10)!==iso)throw Error('词表格式不完整');
 const words=new Map();
 for(const row of text.slice(header+5).split('\n')){
  if(row.length>92)continue;
  const parts=row.match(/^([\u3400-\u9fff]{2,14})\t([a-z]{1,6}(?: [a-z]{1,6}){1,13})$/);
  if(!parts)continue;
  const [,term,pinyin]=parts;
  const syllables=pinyin.split(' '),key=syllables.join('');
  if(syllables.length!==term.length||key.length>64)continue;
  const arr=words.get(key)||[];
  if(arr.length<6&&!arr.includes(term))arr.push(term);
  words.set(key,arr);
 }
 if(words.size<3000||words.size>16000)throw Error('词表规模异常');
 return {words,version};
}
async function getPublicWords(signal){
 const res=await window.fetch(publicWordURL,{signal,mode:'cors',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
 const length=Number(res.headers.get('Content-Length'));
 if(!res.ok||res.status!==200||res.url!==publicWordURL||length>524288||!res.body)throw Error('无法下载');
 const reader=res.body.getReader(),dec=new TextDecoder('utf-8',{fatal:true});let bytes=0,raw='';
 while(true){
  const {value,done}=await reader.read();if(done)break;
  bytes+=value.byteLength;
  if(bytes>524288){await reader.cancel();throw Error('词表过大')}
  raw+=dec.decode(value,{stream:true});
 }
 // Fetch exposes decoded bytes. A compressed Content-Length may be smaller.
 if(length>bytes&&!res.headers.get('Content-Encoding'))throw Error('词表不完整');
 return raw+dec.decode();
}
function initHot(){
 const checkbox=document.getElementById('hotAuto'),now=document.getElementById('hotNow'),status=document.getElementById('hotStatus');
 const root='duotype.hot.v1.';
 let version='',last=0,busy=false,stored=true,pending=null;
 function load(key){try{return localStorage.getItem(root+key)}catch{stored=false;return null}}
 function save(key,value){try{localStorage.setItem(root+key,value)}catch{stored=false}}
 const size=()=>pending?.words.size??networkTerms.size;
 const inform=msg=>{status.textContent=[version?version+' · '+size()+' 组拼音':'已内置常用网络词',msg,stored?'':'浏览器存储受限，本次更改可能仅当页有效'].filter(Boolean).join(' · ')};
 checkbox.checked=load('auto')==='1';last=Number(load('attempt'))||0;
 const previous=load('public');
 if(previous)try{const initial=parsePublicWords(previous);networkTerms=initial.words;version=initial.version}catch{}
 inform(load('result')==='failed'?'上次检查未成功':'');
 async function refresh(manual){
  const stamp=Date.now();
  if(busy||(!manual&&(!checkbox.checked||document.hidden||stamp>=last&&stamp-last<86400000)))return;
  busy=true;now.disabled=true;last=stamp;save('attempt',String(last));inform('正在检查…');
  const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),15000);
  try{
   const raw=await getPublicWords(controller.signal);
   if(!manual&&!checkbox.checked){inform('已取消自动更新');return}
   const next=parsePublicWords(raw);
   if(next.version<version||next.words.size*4<size()*3)throw Error('无效的版本');
   const same=version===next.version&&next.words.size===size();
   save('public',raw);save('result','ok');version=next.version;
   // Avoid renumbering a visible candidate list between keydown and selection.
   const editor=document.getElementById('dt-input');
   if(!manual&&document.activeElement===editor&&editor.value){
    if(!pending)editor.addEventListener('blur',()=>{if(pending){networkTerms=pending.words;pending=null;inform('更新成功')}},{once:true});
    pending=next;
    inform('已下载，离开试打区后生效');
   }else{
    pending=null;networkTerms=next.words;inform(same?'已完成检查':'更新成功');
   }
  }catch{
   save('result','failed');inform('更新未成功，仍使用现有词库');
  }finally{clearTimeout(deadline);busy=false;now.disabled=false}
 }
 checkbox.onchange=()=>{save('auto',checkbox.checked?'1':'0');inform(checkbox.checked?'每天自动检查':'自动更新已关闭');if(checkbox.checked)refresh(false)};
 now.onclick=()=>refresh(true);
 document.addEventListener('visibilitychange',()=>refresh(false));
 setInterval(()=>refresh(false),3600000);refresh(false);
}
if(typeof window!=='undefined'&&typeof window.fetch==='function')window.addEventListener('DOMContentLoaded',initHot);
