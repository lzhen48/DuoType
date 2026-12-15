const id=x=>document.getElementById(x),q=x=>id('dt-'+x),input=q('input'),deck=q('candidates'),mirror=id('mirror'),status=id('status'),undoBtn=id('undo'),helper=id('helper');
let active=0,page=0,expanded=false,dismissed=false,ime=false,recent=null,force=false,editing=false;
let replacingSelection=false;
const punctuation={',':'，','.':'。','!':'！','?':'？',';':'；',':':'：'};
const setMenu=()=>{active=page=0;expanded=dismissed=force=editing=false};
function getMarks(ch,before){
 if(!Object.hasOwn(punctuation,ch))return '';
 if(prefs.code||prefs.marks==='en'||prefs.language==='en')return ch;
 return prefs.marks==='zh'||isZH(before.trimEnd().slice(-1))?punctuation[ch]:ch;
}
function current(){
 const at=input.selectionStart;
 if(at!==input.selectionEnd||ime||dismissed)return null;
 const left=input.value.slice(0,at),right=input.value.slice(at);
 const raw=left.slice(-maxPinyin-1).match(/[a-zA-Z]+$/)?.[0]||'';
 const suffix=right.slice(0,maxPinyin+1).match(/^[a-zA-Z]+/)?.[0]||'';
 const k=raw+suffix;
 if(!k||k.length>maxPinyin||(!raw&&!editing))return null;
 const start=at-raw.length,end=at+suffix.length,before=left.slice(0,start),prior=before.slice(-1);
 if(prior&&!/[\s一-鿿，。？！；：、“”‘’（）【】—,;!?("]/.test(prior))return null;
 if(/[A-Za-z0-9_.@/\\]/.test(input.value.charAt(end)))return null;
 if(prefs.code&&/[A-Za-z0-9/$._=()<>{}\[\]:]/.test(input.value.charAt(end)))return null;
 const part=composition(k,before,force);
 if(part.offset&&(at<start+part.offset||(!editing&&at===start+part.offset)))return null;
 // Optional readings are visible, but only become confirmable after expansion.
 if(part.choices.keepEnglish&&!expanded)return {start,end,...part,alternatives:part.choices,choices:[]};
 return {start:start+part.offset,end,...part};
}
function remember(k,v,kind='A',before=''){
 if(!prefs.learn&&kind!=='P')return;
 if(!valid(k,v))return;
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
  // Immutable entries also let Backspace undo the last selection and its preference.
  if(old?.kind==='C'&&!old.scoped)row={...old};
  else row.scoped=true;
  const previous=old?.contexts?.find(([key])=>key===bucket);
  const count=previous?.[1]===v?Math.min(999999,(previous[2]||1)+1):1;
  row.contexts=[[bucket,v,count],...(old?.contexts||[]).filter(([key])=>key!==bucket)].slice(0,12);
 }else if(old?.scoped&&automatic&&same)row.scoped=true;
 history.set(k,row);
 persist();return removed;
}
function change(start,end,text){
 setMenu();recent=null;input.setRangeText(text,start,end,'end');
 input.setSelectionRange(start+text.length,start+text.length);input.focus();
}
function commit(t,v,ch='',explicit=false,token=t?.k){
 if(!t||!v)return;
 const selected=t.pending?v.slice(0,-t.pending.length):v;
 const prev=history.get(token),insert=v+getMarks(ch,selected),old=input.value.slice(t.start,t.end);
 change(t.start,t.end,insert);
 recent={start:t.start,stop:t.start+insert.length,v,old,prev,k:token,insert};
 recent.removed=remember(token,selected,explicit?'C':'A',t.before);render();
}
function undo(){
 if(!recent)return;
 const {start,stop,k,prev,old,insert,removed}=recent;
 if(input.value.slice(start,stop)!==insert)return;
 if(prev)history.set(k,prev);else history.delete(k);
 if(removed)history.set(...removed);
 change(start,stop,old);persist();render();
}
function completion(t){
 if(!t||t.pending||t.k.length<2||prefs.language==='en'||prefs.code||en.has(t.k))return;
 return [...history].filter(([k,r])=>k.startsWith(t.k)&&k!==t.k&&(r.n>=2||r.kind==='P'||r.v.includes(' '))).sort((a,b)=>b[1].n-a[1].n)[0];
}
function button(parent,label,action,style=''){
 const b=document.createElement('button');b.type='button';b.className=style;b.textContent=label;b.onmousedown=e=>e.preventDefault();b.onclick=action;parent.append(b);return b;
}
function place(){
 if(deck.hidden)return;
 mirror.style.width=input.clientWidth+'px';mirror.style.height=input.clientHeight+'px';
 const marker=document.createElement('span');marker.textContent='\u200b';
 mirror.replaceChildren(document.createTextNode(input.value.slice(0,input.selectionStart)),marker,document.createTextNode(input.value.slice(input.selectionStart)));
 const left=marker.offsetLeft-input.scrollLeft,top=marker.offsetTop-input.scrollTop;
 const x=Math.max(5,Math.min(left,input.clientWidth-deck.offsetWidth-6));
 let y=top+marker.offsetHeight+6;
 if((y+deck.offsetHeight>input.clientHeight||input.getBoundingClientRect().top+y+deck.offsetHeight>innerHeight)&&top>deck.offsetHeight+6)y=top-deck.offsetHeight-6;
 deck.style.left=x+'px';deck.style.top=y+'px';
}
function changePage(to,t){
 if(to<0||to>=Math.ceil((t.alternatives||t.choices).length/9))return;
 page=to;active=page*9;expanded=true;render();
}
function render(){
 const t=current();
 deck.replaceChildren();deck.hidden=true;undoBtn.hidden=!recent;helper.hidden=true;
 status.textContent=recent?'已选「'+recent.v+'」':dismissed?'已保留原文':prefs.language==='en'?'纯英文':prefs.name?'人名优先':prefs.code?'编程模式':prefs.language==='zh'?'中文优先':'智能混输';
 if(!t||ime)return;
 const list=t.alternatives||t.choices,entry=completion(t);
 if(entry){
  helper.hidden=false;helper.textContent=prefs.complete+'  '+entry[1].v;helper.onclick=()=>commit(t,entry[1].v,'',true,entry[0]);
 }else if(!list.length&&t.k.length>=2&&prefs.language!=='en'&&!prefs.code&&decode(t.k,t.before,true).length){
  helper.hidden=false;helper.textContent='按拼音查词';helper.onclick=()=>{force=true;input.focus();render()};
 }
 if(document.activeElement!==input||!list.length)return;
 if(active>=list.length||page*9>=list.length)active=page=0;
 const pages=Math.ceil(list.length/9);
 const top=document.createElement('div');top.className='caption';
 const info=document.createElement('span');info.textContent=editing?'拼音编辑':expanded?'方向键移动':'方向键展开';
 top.append(info);const nav=document.createElement('div');nav.className='nav';
 if(pages>1){
  const prev=button(nav,'‹',()=>changePage(page-1,t));prev.disabled=page===0;prev.setAttribute('aria-label','上一页');
  const counter=document.createElement('span');counter.textContent=(page+1)+' / '+pages;nav.append(counter);
  const next=button(nav,'›',()=>changePage(page+1,t));next.disabled=page===pages-1;next.setAttribute('aria-label','下一页');
 }
 if(list.length>3)button(nav,expanded?'收起':'展开',()=>{expanded=!expanded;active=9*page;render()});
 top.append(nav);deck.append(top);
 if(list.fixed)status.textContent='自动纠错　'+t.k+' → '+list.fixed;
 if(list.fuzzy)status.textContent='模糊拼音　'+t.k+' → '+list.fuzzy;
 if(list.hot)status.textContent='热词推荐';
 if(list.contextual)status.textContent='按语境选词';
 if(t.offset)status.textContent='保留英文 · 转换 '+t.k;
 if(t.pending)status.textContent='继续输入拼音 · '+t.pending;
 if(t.end>input.selectionEnd||editing)status.textContent='正在编辑　'+t.k+' · 空格确认整段';
 if(t.alternatives)status.textContent='空格保留英文 · 按 ↓ 选中文';
 const grid=document.createElement('div');grid.className='wordbox';grid.setAttribute('role','group');grid.setAttribute('aria-label','候选词');
 const shown=list.slice(page*9,page*9+(expanded?9:3));
 deck.style.width=(Math.min(265,Math.max(94,41+17*Math.max(...shown.map(v=>v.length))))*3+12)+'px';
 for(const [i,v] of shown.entries()){
  const on=i+9*page===active;
  const b=button(grid,'',()=>commit(t,v,'',true),on?'choice main':'choice');
  b.setAttribute('aria-label',(i+1)+' '+v);b.setAttribute('aria-pressed',String(on));b.title=v;
  const digit=document.createElement('i'),label=document.createElement('span');digit.textContent=i+1;label.textContent=v;b.append(digit,label);
 }
 deck.append(grid);
 if(shown.some(v=>v.length>4)){
  const chosen=document.createElement('div');chosen.className='chosen';chosen.textContent=list[active];deck.append(chosen);
 }
 deck.hidden=false;place();
}
function autoSpace(t){
 if(!prefs.spacing||prefs.code||prefs.language!=='auto'||!t||!isZH(t.before.slice(-1))||!en.has(t.k))return false;
 change(t.start,t.end,' '+t.k+' ');render();return true;
}
function handle(key,shift=false,numpad=false){
 if(!shift&&(['names','program','toggle'].some(h=>prefs[h]===key))){
  if(key===prefs.toggle)prefs.language=prefs.language==='en'?'auto':'en';
  else {const field=key===prefs.names?'name':'code';prefs[field]=!prefs[field];if(prefs[field])prefs[field==='name'?'code':'name']=false}
  resetView();return true;
 }
 if(key==='Backspace'&&recent&&input.selectionStart===recent.stop&&input.selectionEnd===recent.stop){undo();return true}
 if(/^[a-zA-Z]$/.test(key))return false;
 const t=current();
 if(key===' '&&shift&&t){change(t.end,t.end,' ');render();return true}
 if(key===prefs.complete&&t){
  const ent=completion(t);
  if(ent){commit(t,ent[1].v,'',true,ent[0]);return true}
 }
 const list=t?.alternatives||t?.choices;
 if(list?.length){
  if(key==='Escape'){dismissed=true;render();return true}
  const delta={ArrowLeft:-1,ArrowRight:1,ArrowDown:3,ArrowUp:-3}[key];
  if(!shift&&delta){
   if(!expanded)expanded=true;
   else if(active+delta>=0&&active+delta<list.length){active+=delta;page=Math.floor(active/9)}
   render();return true;
  }
  if(!shift&&key===prefs.more){expanded=!expanded;active=page*9;render();return true}
  // Digits and operators in code, and after a word kept as English (women2026), are literal until the user opens the candidate grid.
  if(prefs.code&&!expanded&&/^[1-9=-]$/.test(key)||t.alternatives&&/^[1-9=-]$/.test(key))return false;
  if(!shift&&[prefs.prev,prefs.next,'-','='].includes(key)&&list.length>9){
   changePage(page+([prefs.prev,'-'].includes(key)?-1:1),t);return true;
  }
  const number=/^[1-9]$/.test(key)?+key:0;
  if(number&&(prefs.select==='digits'||numpad)&&list[page*9+number-1]){commit(t,list[page*9+number-1],'',true);return true}
  if(!t.alternatives&&(key===prefs.confirm||(prefs.confirm===' '&&key==='Enter')||Object.hasOwn(punctuation,key))){
   if(prefs.code&&Object.hasOwn(punctuation,key))return false;
   commit(t,list[active],key,expanded||force);return true;
  }
 }
 if(key==='Enter'&&prefs.mixed&&prefs.learn&&!prefs.code)learnLine();
 if(key===' '&&autoSpace(t))return true;
 if(Object.hasOwn(punctuation,key)&&!dismissed&&input.selectionStart===input.selectionEnd){
  const i=input.selectionStart,repl=getMarks(key,input.value.slice(0,i));
  if(repl!==key){change(i,i,repl);render();return true}
 }
 return false;
}
input.onkeydown=e=>{
 replacingSelection=input.selectionStart!==input.selectionEnd;
 if(ime||e.isComposing||e.ctrlKey||e.metaKey)return;
 if(e.altKey){
  if(['ArrowLeft','ArrowRight'].includes(e.key)){
   e.preventDefault();const i=Math.max(0,Math.min(input.value.length,input.selectionStart+(e.key==='ArrowLeft'?-1:1)));
   input.setSelectionRange(i,i);setMenu();editing=true;recent=null;render();
  }
  return;
 }
 if(handle(e.key,e.shiftKey,e.location===3))e.preventDefault();
};
// Mobile keyboards may emit beforeinput/input without a corresponding keydown.
input.onbeforeinput=()=>{replacingSelection=input.selectionStart!==input.selectionEnd};
input.oninput=e=>{
 const replaced=replacingSelection;replacingSelection=false;
 recent=null;if(ime||e.isComposing)return;
 if(!replaced&&e.inputType==='insertText'&&/^[1-9 ,.!?;:]$/.test(e.data)&&input.selectionStart>0&&input.value[input.selectionStart-1]===e.data){
  const i=input.selectionStart-1,txt=input.value;input.value=txt.slice(0,i)+txt.slice(i+1);input.setSelectionRange(i,i);
  if(handle(e.data))return;input.value=txt;input.setSelectionRange(i+1,i+1);
 }
 setMenu();render();
};
input.onclick=()=>{setMenu();if(input.selectionStart!==recent?.stop)recent=null;render()};
input.onselect=()=>{if(input.selectionStart!==input.selectionEnd){setMenu();recent=null;render()}};
input.onkeyup=e=>{if(['Home','End','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)&&(!expanded||e.shiftKey||e.ctrlKey)&&!e.altKey)input.onclick()};
input.oncompositionstart=()=>{ime=true;recent=null;setMenu();render()};
input.oncompositionend=()=>{ime=false;recent=null;setMenu();render()};
input.addEventListener('focus',render);input.addEventListener('blur',()=>{deck.hidden=true});input.addEventListener('scroll',place);
window.addEventListener('resize',place);
undoBtn.onclick=undo;
function loadText(text){setMenu();input.value=text;recent=null;input.setSelectionRange(text.length,text.length);input.focus();render()}
document.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>loadText(b.dataset.v));
q('clear').onclick=()=>loadText('');
