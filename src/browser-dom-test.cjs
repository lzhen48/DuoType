const fs=require('fs'),assert=require('assert');
const js=fs.readFileSync('build/browser.js','utf8'),html=fs.readFileSync('browser-shell.html','utf8');
class El{
 constructor(){this.value='';this.style={};this.hidden=false;this.children=[];this.clientWidth=325;this.clientHeight=320;this.offsetWidth=290;this.offsetHeight=120;this.offsetLeft=10;this.offsetTop=4;this.scrollLeft=this.scrollTop=0;this.selectionStart=this.selectionEnd=0;this.listen={};}
 focus(){document.activeElement=this}
 setSelectionRange(i,j){this.selectionStart=i;this.selectionEnd=j}
 setRangeText(v,i,j){this.value=this.value.slice(0,i)+v+this.value.slice(j)}
 setAttribute(){}
 getBoundingClientRect(){return {top:150}}
 addEventListener(k,f){this.listen[k]=f}
 replaceChildren(...args){this.children=[];this.append(...args)}
 append(...args){this.children.push(...args)}
}
const elements=Object.fromEntries([...html.matchAll(/id="(.+?)"/g)].map(r=>[r[1],new El()]));
const document={getElementById(k){assert(elements[k],k);return elements[k]},createElement:()=>new El(),createTextNode:x=>x,querySelectorAll:()=>[]};
const window=new El(),innerHeight=780;
const store=new Map(),localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
const tests=(function(){
 const press=(key,altKey=false)=>{
  let used=false;
  const el=input;el.onkeydown({key,altKey,preventDefault(){used=true}});
  if(!used&&(key.length===1||key==='Enter')){
   const i=el.selectionStart;
   const ch=key==='Enter'?'\n':key;
   el.setRangeText(ch,i,el.selectionEnd);el.setSelectionRange(i+1,i+1);el.oninput({inputType:'insertText',data:ch});
  }
  return used;
 };
 const type=s=>{for(const c of s)press(c)};
 function check(raw,want){
  history.clear();loadText('');type(raw);
  assert.equal(input.value,want);console.log('OK',raw,input.value);
 }
 check('Can you help me ','Can you help me ');
 const adjacent="let's confirmshijian";
 loadText('');type(adjacent);
 assert.equal(current().k,'shijian');assert.equal(current().before,'confirm');
 assert.deepEqual(current().choices.slice(0,2),['时间','事件']);
 press(' ');assert.equal(input.value,"let's confirm时间");
 assert(history.has('shijian'));assert(!history.has('confirmshijian'));
 press('Backspace');assert.equal(input.value,adjacent);assert(!history.has('shijian'));
 press('2');assert.equal(input.value,"let's confirm事件");
 assert.equal(decode('confirmshijian')[0],'事件');assert.equal(decode('shijian','confirm ')[0],'事件');
 press('Backspace');assert.equal(input.value,adjacent);
 deck.children[1].children[1].onclick();assert.equal(input.value,"let's confirm事件");
 press('Backspace');assert.equal(input.value,adjacent);
 check('helpmecheckshijian ','helpmecheck时间');
 check('canyoucheckshijian ','canyoucheck时间');
 check('Confirmshijian ','Confirm时间');
 check('checkyixia ','check一下');
 check('featurehenzhongyao ','feature很重要');
 check('designkeyigaiyixia ','design可以改一下');
 check('solutionhenhao ','solution很好');
 check('meetinghuiyi ','meeting会议');
 check('nowiamtypinginenglishxianzaiwoxiangyongzhongwen ','nowiamtypinginenglish现在我想用中文');
 check('canjiagongzuo ','参加工作');
 check('wentihenhao ','问题很好');
 check('bushiyongkongge ','不使用空格');
 check('woxiangshuruyigefeichangchangdejuzi ','我想输入一个非常长的句子');
 check('woxiangshuruyigefeichangchangdejuzin ','我想输入一个非常长的句子n');
 for(const plain of ['confirmation','confirmations','checking','helpdesk','helper','meetingnotes','checkshi','checklist','checkin','checkShijian','confirmshij','meetinghui','confirming','helloworld']){
  loadText(plain);press(' ');assert.equal(input.value,plain+' ');
 }
 for(const protectedText of ['https://example.com/confirmshijian','user@confirmshijian','file_checkshijian','C:\\confirmshijian']){
  loadText(protectedText);press(' ');assert.equal(input.value,protectedText+' ');
 }
 prefs.code=true;check('checkshijian meetinghuiyi ','checkshijian meetinghuiyi ');prefs.code=false;
 const longKey='woyouyigewenti'.repeat(12),longText='我有一个问题'.repeat(12);
 loadText(longKey);assert.equal(current().choices[0],longText);
 press(' ');assert.equal(input.value,longText);press('Backspace');assert.equal(input.value,longKey);
 type('n');assert.equal(current().choices[0],longText+'n');press(' ');assert.equal(input.value,longText+'n');
 type('ihao ');assert.equal(input.value,longText+'你好');
 loadText('xianzaiwoxiangyongzhongwenn');press(' ');assert.equal(input.value,'现在我想用中文n');
 assert(!history.has('xianzaiwoxiangyongzhongwenn'));
 press('Backspace');assert.equal(input.value,'xianzaiwoxiangyongzhongwenn');
 loadText('a'.repeat(maxPinyin+1));assert.equal(current(),null);
 check('I think zhege solution henhao ','I think 这个 solution 很好');
 check('Now i am typing in english, xianzaiwoxiangyongzhongwen ','Now i am typing in english, 现在我想用中文');
 check('woyouyigewenti ','我有一个问题');
 check('bangwo check yixia ','帮我 check 一下');
 check('zhege feature henzhongyao ','这个 feature 很重要');
 check('wojuedezhege design keyigaiyixia ','我觉得这个 design 可以改一下');
 loadText('我');type('you ');assert.equal(input.value,'我有');
 loadText('');type('Can you help me ');assert.equal(input.value,'Can you help me ');
 loadText('');type('you ');assert.equal(input.value,'you ');
 check('nibangwozuoyijianshi,zhejianshi very important','你帮我做一件事，这件事 very important');
 check('nihaoo!','你好！');
 check('nh ','你好');check('wzd ','我知道');check('wsm ','为什么');check('ms ','没事');
 check('zhognwne ','中文');check('zongwen ','中文');
 check('zhognwen ','中文');assert.equal(decode('zhognwen')[0],'中文');
 check('huiyi2','回忆');assert.equal(decode('huiyi')[0],'回忆');
 loadText('shi');assert.equal(current().choices.length,27);press('PageDown');assert.equal(page,1);
 const tenth=current().choices[9];press('1');assert.equal(input.value,tenth);
 press('Backspace');assert.equal(input.value,'shi');
 loadText('niho');press('ArrowLeft',true);type('a');press(' ');assert.equal(input.value,'你好');
 prefs.name=true;check('zhangwei ','张伟');prefs.name=false;
 prefs.code=true;check('function user_name() { return ms; }','function user_name() { return ms; }');
 check('https://example.com/shi','https://example.com/shi');
 prefs.code=false;prefs.mixed=true;loadText('帮我 check 一下');press('Enter');console.log(history);
 assert.equal(history.get('bwcyx').v,'帮我 check 一下');
 loadText('bwc');press('F9');assert.equal(input.value,'帮我 check 一下');
 assert.deepEqual(readRows(serialize()),history);
 history.clear();prefs.mixed=false;
 for(const [k,v,p,clues] of hotRows){
  if(p===2)assert.equal(decode(k)[0],v,k);
  for(const clue of clues)assert.equal(decode(k,clue)[0],v,clue+' + '+k);
 }
 assert.deepEqual(decode('shijian').slice(0,3),['时间','事件','实践']);
 for(const phrase of ['童年回忆','明天的会议','童年回忆','明天的会议']){
  loadText(phrase.slice(0,-2)+'huiyi');press(' ');assert.equal(input.value,phrase);
  assert.deepEqual(decode('huiyi').slice(0,2),['会议','回忆']);
 }
 loadText('huiyi');press('2');assert.equal(decode('huiyi')[0],'回忆');
 assert.equal(decode('huiyi','明天的')[0],'会议');
 loadText('明天的huiyi');press('2');assert.equal(decode('huiyi','明天的')[0],'回忆');
 loadText('huiyi');press('2');assert.equal(decode('huiyi')[0],'会议');
 assert.equal(decode('huiyi','明天的')[0],'回忆');
 check('xianyanbao ','显眼包');check('bailan ','摆烂');
 check('woxiangzhaogefandazi ','我想找个饭搭子');check('lianxidazi ','练习打字');
 check('mingtiandehuiyi ','明天的会议');check('tongnianhuiyi ','童年回忆');
 check('woxiangbailan ','我想摆烂');check('shangbanmoyu ','上班摸鱼');
 check('dazi ','打字');assert.equal(decode('dazi')[1],'搭子');
 assert.equal(decode('dazi','写个')[0],'大字');
 assert.equal(decode('dazi','lunch ')[0],'搭子');
 assert.equal(decode('dazi','brunchlunch ')[0],'打字');
 loadText('找个饭dazi');press(' ');assert.equal(input.value,'找个饭搭子');
 loadText('练习dazi');press(' ');assert.equal(input.value,'练习打字');
 assert.equal(decode('dazi','饭，练习')[0],'打字');
 loadText('练习dazi');press('2');assert.equal(input.value,'练习搭子');
 assert.equal(decode('dazi','练习')[0],'搭子');assert.equal(decode('dazi','努力')[0],'打字');
 press('Backspace');assert.equal(decode('dazi','练习')[0],'打字');
 assert.equal(store.has(identity),false);
 prefs.save=true;loadText('练习dazi');press('2');
 loadText('找个饭dazi');press('2');assert.equal(input.value,'找个饭打字');
 loadText('dazi');press('1');
 const data=JSON.parse(store.get(identity));
 assert(!JSON.stringify(data).includes('练习'));assert(!JSON.stringify(data).includes('找个饭'));
 history=readRows(data.words);restoreContexts(history,data.contexts);
 assert.equal(decode('dazi','练习')[0],'搭子');assert.equal(decode('dazi','找个饭')[0],'打字');
 prefs.learn=false;loadText('练习dazi');press('2');assert.equal(decode('dazi','练习')[0],'搭子');
 prefs.learn=true;history.clear();prefs.save=false;persist();assert.equal(store.has(identity),false);
 networkTerms.set('dazi',['哒子']);assert.deepEqual(decode('dazi').slice(0,3),['打字','搭子','哒子']);
 networkTerms.set('help',['测试']);assert.deepEqual(decode('help'),[]);
 prefs.code=true;assert(!decode('dazi').includes('哒子'));prefs.code=false;networkTerms.clear();
 loadText('晚餐dazi');press('2');assert.equal(decode('dazi')[0],'打字');
 for(let i=0;i<2;i++){loadText('晚餐dazi');press('1')}
 assert.equal(decode('dazi')[0],'搭子');assert.equal(decode('dazi','键盘')[0],'打字');
 press('Backspace');assert.equal(decode('dazi')[0],'打字');history.clear();
 prefs.confirm='Enter';loadText('wzd');press('Enter');assert.equal(input.value,'我知道');
 prefs.marks='en';loadText('nihao');press(',');assert.equal(input.value,'你好,');
 console.log('PASS');
}).toString();
try{eval(js.replace(/\}\)\(\);\s*$/, '('+tests+')();})();'))}catch(err){console.error(err.stack.slice(-1400));process.exit(1)}
