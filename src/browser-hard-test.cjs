// Run node src/browser-hard-test.cjs under work/. --source overlays just the two editor scripts in memory.
// This is a deterministic keyboard/input event model, not a rendering engine or native IME.
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8').replace(/^\uFEFF/,'');
const source=process.argv.includes('--source');
let js=read('build/browser.js');
if(source){
 const i=js.indexOf('const id=x=>document.getElementById(x)');
 assert(i>0,'editor segment not found in browser.js');
 js=js.slice(0,i)+read('src/browser-ui.js')+'\n'+read('src/browser-settings.js')+'\n})();';
}
const nodes=new Map(),storage=new Map();
let accept=true,quota=false;
class Element{
 constructor(){
  Object.assign(this,{value:'',style:{},children:[],attrs:{},listeners:{},clientWidth:380,clientHeight:300,offsetWidth:294,offsetHeight:130,offsetLeft:12,offsetTop:16,scrollLeft:0,scrollTop:0,selectionStart:0,selectionEnd:0});
 }
 set id(name){nodes.set(name,this)}
 setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b}
 setRangeText(s,a,b){assert(a>=0&&a<=b&&b<=this.value.length,'bad edit range');this.value=this.value.slice(0,a)+s+this.value.slice(b)}
 focus(){if(document.activeElement!==this){document.activeElement=this;this.listeners.focus?.()}}
 blur(){document.activeElement=null;this.listeners.blur?.()}
 getBoundingClientRect(){return {top:110}}
 addEventListener(k,fn){this.listeners[k]=fn}
 setAttribute(k,v){this.attrs[k]=v}
 replaceChildren(...children){this.children=children}
 append(...children){this.children.push(...children)}
 add(child){this.append(child)}
 showModal(){this.open=true}
 close(){this.open=false}
 click(){if(!this.disabled)this.onclick?.()}
}
for(const [,key] of read('browser-shell.html').matchAll(/id="([^"]+)"/g))new Element().id=key;
const Option=class{constructor(name,value){Object.assign(this,{name,value})}};
const window=new Element(),innerHeight=790,confirm=()=>accept;
const document={createElement:()=>new Element(),createTextNode:s=>s,querySelectorAll:()=>[],getElementById:key=>nodes.get(key)};
const localStorage={getItem:key=>storage.get(key),setItem(key,val){if(quota)throw Error('quota');storage.set(key,val)},removeItem:key=>storage.delete(key)};
async function suite(){
 let runs=0,errors=0,trace=[],dispatches=0;
 const groups=new Map();
 const put=(s,inputType='insertText',isComposing=false)=>{
  const a=input.selectionStart;
  input.onbeforeinput?.({data:s,inputType,isComposing});
  input.setRangeText(s,a,input.selectionEnd);
  input.setSelectionRange(a+s.length,a+s.length);
  input.oninput({data:s,inputType,isComposing});
 };
 const select=(i,j=i)=>{
  trace.push('select '+i+'..'+j);
  input.setSelectionRange(i,j);
  if(i===j)input.onclick();else input.onselect();
 };
 const paste=text=>{trace.push('paste '+text);put(text,'insertFromPaste')};
 const key=(k,options={})=>{
  dispatches++;
  trace.push((options.altKey?'alt+':'')+(k===' '?'Space':k));
  let used=false;
  const e={key:k,preventDefault(){used=true},...options};
  input.onkeydown(e);
  if(!used&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.isComposing){
   let a=input.selectionStart,b=input.selectionEnd;
   if(k==='Enter')put('\n','insertLineBreak');
   else if(k==='Backspace'||k==='Delete'){
    if(a===b){if(k==='Backspace')a=Math.max(0,a-1);else b=Math.min(input.value.length,b+1)}
    input.setSelectionRange(a,b);put('',k==='Backspace'?'deleteContentBackward':'deleteContentForward');
   }else if(k.length===1)put(k);
   else if(['ArrowLeft','ArrowRight','Home','End'].includes(k)){
    const c=k==='Home'?0:k==='End'?input.value.length:k==='ArrowLeft'?Math.max(0,a-1):Math.min(input.value.length,b+1);
    input.setSelectionRange(c,c);
   }
  }
  input.onkeyup(e);return used;
 };
 const type=s=>{for(const c of s)key(c)};
 const text=s=>assert.equal(input.value,s);
 const choose=i=>deck.children[1].children[i-1].click();
 const reset=()=>{
  trace=[];accept=true;quota=false;ime=false;stored=false;storage.clear();history.clear();prefs={...defaults};networkTerms.clear();
  loadText('');resetView();
 };
 const cases=[];
 const test=(group,name,fn)=>cases.push({group,name,fn});
 const imported=async(data,size=30)=>{
  await id('file').onchange({target:{files:[{size,text:async()=>typeof data==='string'?data:JSON.stringify(data)}]}});
 };
 const row={key:'dtx',value:'测试条目',kind:'P',count:3};
 for(const method of ['digit','click'])for(let i=0;i<27;i++)test('page',method+' shi #'+(i+1),()=>{
  paste('开头 shi 结尾');select(6);const all=current().choices;
  assert.equal(all.length,27);key('Tab');
  for(let p=0;p<Math.floor(i/9);p++)key('PageDown');
  assert.equal(page,Math.floor(i/9));
  if(method==='digit')key(String(1+i%9));else choose(1+i%9);
  text('开头 '+all[i]+' 结尾');key('Backspace');text('开头 shi 结尾');
  assert.equal(input.selectionStart,6);assert.equal(history.size,0);
 });
 test('page','arrow boundary and last page clamp',()=>{
  type('shi');key('ArrowDown');key('ArrowLeft');assert.equal(active,0);
  for(let i=0;i<9;i++)key('ArrowRight');assert.equal(page,1);assert.equal(active,9);
  key('=');key('=');assert.equal(page,2);key('-');assert.equal(page,1);
  key('Escape');assert(deck.hidden);key(' ');text('shi ');
 });
 test('page','new composition after blur',()=>{
  type('shi');key('PageDown');input.blur();assert(deck.hidden);input.focus();
  key('Escape');key(' ');type('nihao');assert.equal(page,0);assert.equal(active,0);key(' ');text('shi 你好');
 });
 for(const mark of [',','.','?','!',';',':'])test('undo','mark '+mark,()=>{
  type('confirmshijian'+mark);text('confirm时间'+punctuation[mark]);
  undoBtn.click();text('confirmshijian');assert.equal(history.size,0);
 });
 test('undo','old conversion after typing must not roll back',()=>{
  type('nihao x');key('Backspace');text('你好');assert(!recent);assert(history.has('nihao'));
 });
 test('undo','selected part of a conversion',()=>{
  type('nihao ');select(1,2);key('Backspace');text('你');assert(!recent);
 });
 test('edit','replace wrong character in mixed sentence',()=>{
  paste('A checkshxjian 后');select(9,10);key('i');key('2');text('A check事件 后');
  key('Backspace');text('A checkshijian 后');
 });
 test('edit','middle deletion with trailing words',()=>{
  paste('中 nihaao end');select(7);key('Backspace');key(' ');text('中 你好 end');
 });
 test('edit','Alt left to start and correct prefix',()=>{
  type('ihao');for(let i=0;i<4;i++)key('ArrowLeft',{altKey:true});key('n');key(' ');text('你好');
 });
 test('edit','caret inside English half of joined token',()=>{
  paste('checkshijian');select(3);key(' ');text('che ckshijian');
 });
 for(const c of ['2',' ','.'])test('edit','replace selection with '+JSON.stringify(c),()=>{
  paste('shiABC end');select(3,6);key(c);text('shi'+c+' end');assert.equal(history.size,0);
 });
 for(const pasted of ['nihao ','shi2','nihao!','中英\nshi2 你好','你好，abc.com','shijian2'])test('paste',pasted,()=>{
  paste(pasted);text(pasted);assert.equal(history.size,0);
 });
 test('paste','bulk paste replacing active range then confirm',()=>{
  paste('A placeholder B');select(2,13);paste('shijian');key('2');text('A 事件 B');key('Backspace');text('A shijian B');
 });
 test('ime','IME navigation, conversion, following Latin typing',()=>{
  input.oncompositionstart();put('shi','insertCompositionText',true);assert(deck.hidden);
  for(const k of ['F6','ArrowDown','2',' ','Enter','Backspace'])assert.equal(key(k,{isComposing:true}),false);
  input.setSelectionRange(0,3);put('是','insertCompositionText',true);input.oncompositionend();
  text('是');assert.equal(history.size,0);type('shijian ');text('是时间');
 });
 test('ime','composition cancels prior undo UI',()=>{
  type('nihao ');input.oncompositionstart();assert(undoBtn.hidden);assert(helper.hidden);assert(deck.hidden);
 });
 test('ime','mobile input events without keydown',()=>{
  put('shi');put('2');text('时');undo();text('shi');put(' ');text('是');
 });
 test('ime','mobile range replacement without keydown',()=>{
  paste('shiABC');select(3,6);put('2');text('shi2');assert.equal(history.size,0);
 });
 test('ime','repeated composition cancellation',()=>{
  for(let i=0;i<40;i++){input.oncompositionstart();put('','deleteCompositionText',true);input.oncompositionend()}
  type('nihao ');text('你好');
 });
 for(const k of ['class','function','foo_bar','return','testFile','https://x.test/shi','C:\\temp\\shi','user@shi','obj.shi','shi2','shi=','shi-','shi()','shi_foo'])test('code',k,()=>{
  key('F4');type(k);text(k);assert.equal(history.size,0);
 });
 test('code','explicit grid still supports digits and paging',()=>{
  key('F4');type('shi');key('Tab');key('=');assert.equal(page,1);key('-');key('2');text('时');
 });
 for(const s of ['Can you help me?', 'Let’s go!', 'checklist and checking ', 'I will confirm tomorrow.', 'https://example.org/shi '])test('plain',s,()=>{
  type(s);text(s);assert.equal(history.size,0);
 });
 for(const k of 'women beijing shanghai wang chi long fan he you men ban die bang hang tan pen bin an gang pin min tie sun'.split(' '))test('mixed',k,()=>{
  type(k);assert(!deck.hidden);const shown=deck.children[1].children.map(b=>b.title);assert(shown.length);
  if(k==='women')assert.equal(shown[0],'我们');
  if(k==='shanghai')assert(shown.includes('上海'));
  key(' ');text(k+' ');assert.equal(history.size,0);
 });
 test('mixed','adjacent Chinese and English defaults',()=>{
  paste('明天');type('women ');text('明天我们');
  paste('我在');type('beijing ');text('明天我们我在北京');
  loadText('');type('I love you ');text('I love you ');
  loadText('');type('he is a man ');text('he is a man ');
  loadText('');type('he-man, you!');text('he-man, you!');
  loadText('');type('you');key('PageDown');assert.equal(page,1);
  loadText('');type('women');key('Enter');text('women\n');
  type('women1');text('women\nwomen1');
  loadText('');type('women');key('ArrowDown');key(' ');text('我们');
  loadText('帮我');type('check ');text('帮我 check ');
 });
 for(const k of 'women beijing shanghai wang chi long fan he you men ban die bang hang tan pen bin an gang pin min tie sun'.split(' '))test('digits',k+'2026',()=>{
  type(k+'2026 ');text(k+'2026 ');assert.equal(history.size,0);
 });
 test('digits','expanded list and Chinese context still pick',()=>{
  type('women');key('ArrowDown');key('1');text('我们');
  loadText('明天');type('women1');text('明天我们');
  loadText('');type('women-ish v2=3');text('women-ish v2=3');
 });
 test('capitals','Title-case pinyin keeps English, Chinese one ↓ away',()=>{
  type('Women');assert(!deck.hidden);assert(deck.children[1].children.map(b=>b.title).includes('我们'));
  key(' ');text('Women ');assert.equal(history.size,0);
  type('Beijing2026 ');text('Women Beijing2026 ');
  loadText('');type('Shanghai');key('ArrowDown');key(' ');text('上海');
  loadText('我在');type('Beijing ');text('我在Beijing ');
  for(const w of ['Hello','Kevin','Python','NBA','I']){loadText('');type(w);assert(deck.hidden,w);key(' ');text(w+' ')}
  loadText('');type('Confirmshijian ');text('Confirm时间');
 });
 test('mixed','protected modes',()=>{
  key('F4');type('women');assert(deck.hidden);key(' ');text('women ');
  key('F4');key('F6');paste('我在');type('beijing ');text('women 我在beijing ');
 });
 test('code','programming terms',()=>{
  key('F4');type('zhongwenzhushi');assert.equal(current().choices[0],'中文注释');
  key(' ');text('中文注释');assert.equal(decode('yingwenzhushi')[0],'英文注释');
 });
 test('keys','manual toggle and numpad',()=>{
  id('settingsOpen').click();id('pref-toggle').value='F2';id('pref-select').value='numpad';id('pref-confirm').value='Enter';id('apply').click();
  key('F2');type('shi2 ');text('shi2 ');key('F2');type('shi2 ');text('shi2 shi2 ');
  type('shi');key('2',{location:3});text('shi2 shi2 时');type('nihao');key('Enter');text('shi2 shi2 时你好');
 });
 test('keys','invalid settings stay unapplied',()=>{
  id('settingsOpen').click();id('pref-toggle').value='F4';id('apply').click();
  assert(id('error').textContent);assert.equal(prefs.toggle,'F6');
 });
 test('keys','Ctrl and Meta never commit',()=>{
  type('shi');for(const modifier of ['ctrlKey','metaKey'])for(const k of ['1','Enter','F6','ArrowDown'])assert(!key(k,{[modifier]:true}));
  text('shi');assert.equal(history.size,0);
 });
 test('keys','shift-space literal',()=>{type('shijian');key(' ',{shiftKey:true});text('shijian ');assert.equal(history.size,0)});
 test('learn','off including first wrongly spelled word',()=>{
  prefs.learn=false;prefs.mixed=true;type('zhognwen ');text('中文');type(' check yixia ');key('Enter');assert.equal(history.size,0);
 });
 test('learn','no-clobber fixed phrase and undo',()=>{
  remember('huiyi','例会','P');type('huiyi2');assert.equal(history.get('huiyi').v,'例会');key('Backspace');text('huiyi');assert.equal(history.get('huiyi').kind,'P');
 });
 test('learn','context cap, hash and undo',()=>{
  for(let i=0;i<15;i++){loadText('前'+String.fromCharCode(0x4e21+i)+'huiyi');key('2')}
  const before=JSON.stringify(contextRows());assert.equal(history.get('huiyi').contexts.length,12);assert(!before.includes('前'));
  loadText('别人huiyi');key('2');key('Backspace');assert.equal(JSON.stringify(contextRows()),before);
 });
 test('learn','sensitive lines excluded',()=>{
  prefs.mixed=true;
  for(const line of ['帮我 check 一下密码','帮我 check 一下 123456','帮我 check 一下 token','帮我 check 一下 a@b.com']){
   loadText(line);key('Enter');
  }assert.equal(history.size,0);
 });
 test('learn','quota failure keeps active session',()=>{
  quota=true;prefs.save=true;type('nihao ');text('你好');assert(history.has('nihao'));assert(id('note').textContent.includes('导出'));
 });
 test('learn','delete then undo cannot revive entry',()=>{
  type('nihao ');id('dictOpen').click();id('entries').children[0].children[3].click();undo();assert.equal(history.size,0);
 });
 for(const [label,data] of Object.entries({
  broken:'{',object:{},missing:[{key:'a'}],dup:[row,row],blank:[{...row,value:' '}],badKey:[{...row,key:'bad42'}],tooLong:[{...row,key:'a'.repeat(41)}],
  tooMany:[{...row,value:'车'.repeat(81)}],bar:[{...row,value:'a|b'}],newline:[{...row,value:'x\ny'}],fraction:[{...row,count:3.5}],
  huge:[{...row,count:1000000}],negative:[{...row,count:-1}],invalidKind:[{...row,kind:'R'}],partial:[row,null],size:[row]
 }))test('import','reject '+label,async()=>{
  remember('keep','保留','P');const before=serialize();
  await imported(data,label==='size'?4194305:99);
  assert.deepEqual(serialize(),before);assert(id('dictNote').textContent.includes('失败'));
 });
 test('import','BOM + cancel replace',async()=>{
  await imported('\uFEFF'+JSON.stringify([row]));assert.equal(history.get('dtx').v,row.value);
  accept=false;await imported([{...row,value:'替换'}]);assert.equal(history.get('dtx').v,row.value);
 });
 test('import','discard malformed context metadata',()=>{
  const records=readRows([{...row,kind:'C'}]);
  restoreContexts(records,[[row.key,true,[['text','测试',0]]]]);assert(!records.get(row.key).contexts);
 });
 for(const problem of [{name:'false'},{code:99},{name:true,code:true}])test('import','bad saved mode '+JSON.stringify(problem),()=>{
  assert.equal(checkConfig({...defaults,...problem}),false);
 });
 test('limits','5000 records, evict + undo',()=>{
  for(let i=0;i<5000;i++)history.set('k'+[i%26,Math.floor(i/26)%26,Math.floor(i/676)].map(v=>String.fromCharCode(97+v)).join(''),{v:'示例',kind:i?'P':'A',n:1,chosen:!!i});
  type('nihao ');assert.equal(history.size,5000);assert(!history.has('kaaa'));
  key('Backspace');assert.equal(history.size,5000);assert(history.has('kaaa'));assert(!history.has('nihao'));
 });
 test('limits','200/201 characters and caret in middle',()=>{
  paste('q'.repeat(200));assert.equal(current().k.length,200);
  key('q');assert.equal(current(),null);select(100);assert.equal(current(),null);
 });
 test('limits','multi-paragraph text, repeated undo',()=>{
  const prefix='A long preface 中文。\n'.repeat(700);
  paste(prefix+'shi');for(let i=0;i<20;i++){key('1');key('Backspace');text(prefix+'shi')}
  assert.equal(history.size,0);
 });
 for(const {group,name,fn} of cases){
  runs++;groups.set(group,(groups.get(group)||0)+1);
  try{reset();await fn()}catch(err){
   errors++;
   console.error('FAIL '+group+' '+name+' | '+trace.join(' ').slice(-120)+' | '+String(err.message).slice(0,190)+' | '+input.value.slice(-70));
  }
 }
 console.log(source?'source UI':'built UI',runs-errors+'/'+runs,'passed;',errors,'failed;',dispatches,'keydowns',Object.fromEntries(groups));
 if(errors)process.exitCode=1;
}
try{
 const end=js.lastIndexOf('})();');assert(end>0);
 const result=eval(js.slice(0,end)+'\nreturn ('+suite.toString()+')();\n})();');
 result.catch(err=>{console.error(err.stack.slice(0,600));process.exitCode=1});
}catch(err){console.error(String(err).slice(0,500));process.exitCode=1}
