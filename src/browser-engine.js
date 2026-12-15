'use strict';
const defaults={
 language:'auto',name:false,code:false,marks:'auto',fuzzy:true,abbr:true,correction:true,spacing:true,
 learn:true,mixed:false,save:false,confirm:' ',toggle:'F6',more:'Tab',names:'F7',program:'F4',next:'PageDown',prev:'PageUp',select:'digits',complete:'F9'
};
let prefs={...defaults},history=new Map();
let networkTerms=new Map();
const hotRows=DATA_SLANG,localTerms=new Map();
for(const [k,v,priority,clues] of hotRows){
 if(!localTerms.has(k))localTerms.set(k,[]);
 localTerms.get(k).push({v,priority,clues});
}
// A short clause suffix is enough to distinguish homophones. Never retain the clause.
function contextOf(before){
 const token=before.trimEnd().match(/[\u3400-\u9fff]{1,6}$|[a-z]+$/i)?.[0];
 return token?.toLowerCase()||'';
}
function contextKey(token){
 if(!token)return '';
 let h=2166136261;
 for(const ch of isZH(token)?token.slice(-2):token)h=Math.imul(h^ch.charCodeAt(0),16777619);
 return (h>>>0).toString(16).padStart(8,'0');
}
function generalChoice(k){
 const row=history.get(k);
 // Accepting a contextual default must not silently turn it into the global default.
 return row?.scoped||(row?.kind==='A'&&(localTerms.has(k)||topicMap.has(k)))?undefined:row;
}
function localChoice(k,token){
 const contexts=history.get(k)?.contexts;
 if(!contexts||!token)return;
 const key=contextKey(token);
 return contexts.find(([hash])=>hash===key)?.[1];
}
function rankWords(k,token,regular,known,local,name){
 const curated=prefs.code?[]:localTerms.get(k)||[];
 const remote=prefs.code?[]:networkTerms.get(k)||[];
 const scopes=prefs.code?[]:history.get(k)?.contexts||[];
 if(!curated.length&&!remote.length&&!local&&!scopes.length)return regular;
 const totals=new Map();
 for(const [,word,n] of scopes)totals.set(word,(totals.get(word)||0)+(n||1));
 let habitual='',score=2;
 for(const [word,n] of totals)if(n>score){score=n;habitual=word}
 const relevant=[],first=[],second=[],lower=[];
 for(const row of curated){
  const match=row.clues.reduce((best,c)=>(isZH(c)?token.endsWith(c):token===c)?Math.max(best,c.length):best,0);
  if(match)relevant.push([row.v,match]);
  (row.priority===2?first:row.priority===1?second:lower).push(row.v);
 }
 // Match 写个 before 个. A priority-zero clue is only a boost in context,
 // never a reason to demote a common candidate already in the dictionary.
 const best=relevant.sort((a,b)=>b[1]-a[1])[0]?.[0];
 const order=[known?.kind==='P'&&known.v,local,name[0],best,known?.kind==='C'&&known.v,
  habitual,...first,regular[0],...second,...remote.slice(0,5),...regular.slice(1,3),...lower,...regular.slice(3)];
 return [...new Set(order.filter(Boolean))];
}
const src='DATA_BINARY';
const bin=typeof Uint8Array.fromBase64==='function'?Uint8Array.fromBase64(src):Uint8Array.from(atob(src),c=>c.charCodeAt(0));
const view=new DataView(bin.buffer,bin.byteOffset,bin.byteLength),u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
const countKeys=u32(0),countPairs=u32(4),startWords=8+4*(countKeys+1),startPairs=startWords+u32(8+4*countKeys);
const cache=new Map(),en=new Set('DATA_EN'.split(' '));
for(const k of 'a an he she i me my your yours him his her we us in ah ha am as of be do if it on at to oh go is hi no so or all this are yes can you now then want not this new some see by was most will for had why now how did is were are my would vs uk eu us ai am la leet help thanks we thank please very important just and check code design solution feature online next note hi from think any time the got plan dinner date book keep human first first idea single meeting tomorrow error input random example sorry like laptop keyboard today english nice money social privacy web data link logging sample chat cool browser apple pizza dog good event email class while public switch import join main system application function interface message download tools string database const let var null void int local express return john python js welcome class true false math page length status new value buffer url array in if of create like javascript app android linux iphone mac apple school schedule text merge hello website banana change something process create open test set get attention follow hate delete project language coding'.split(' '))en.add(k);
const codeWords=new Set('function return public var let int list void js py api git get set post for while map sort try catch import typeof default class string switch break true false and or as do is in async await enum lambda data number type range add print join null select from where index table drop update insert exit main input name path name temp tmp key file config id name test host port json html css def bool self error message throw this const array new ms nh wsm wzd min max tree root undefined'.split(' '));
const isZH=c=>!!c&&/[\u3400-\u9fff]/.test(c);
const abbr=new Map('DATA_ABBR'.trim().split('\n').filter(Boolean).map(row=>{const [k,...words]=row.trim().split(/\s+/);return [k,words]}));
const special={nh:'你好 你会 年会 你还',wzd:'我知道 我真的',ms:'没事 马上 描述 模式 美食',wsm:'为什么 我什么',zj:'再见 自己 最近',xx:'谢谢 学习 消息',wj:'文件 忘记',bw:'帮我',zg:'这个 中国',wjd:'我觉得',ky:'可以',hh:'很好 哈哈',hy:'会议 还有',zy:'重要 注意',zyw:'中英文',zw:'中文 中午',yw:'英文 因为',sr:'输入 生日',srf:'输入法',sm:'什么 说明',smys:'什么意思',mt:'明天',jt:'今天',yx:'一下 游戏',ty:'同意 体验',zmy:'怎么样',xw:'希望 下午',kf:'开发',sj:'时间 事件 世界 手机',qs:'其实'};
for(const [k,v] of Object.entries(special))abbr.set(k,[...new Set([...v.split(' '),...(abbr.get(k)||[])])]);
function group(k){
 if(cache.has(k))return cache.get(k);
 let a=0,b=countKeys,items=null;
 while(a<b){
  const m=(a+b)>>>1;let p=startWords+u32(8+m*4),i=0;
  while(i<k.length&&bin[p+i]===k.charCodeAt(i))i++;
  const cmp=(i===k.length?0:k.charCodeAt(i))-bin[p+i];
  if(cmp<0){b=m;continue}
  if(cmp>0){a=m+1;continue}
  p+=i+1;
  let n=bin[p];p+=2;if(n)items=[];
  while(n--){
   let len=bin[p],cost=u16(p+1),base=u16(p+3),w='';p+=5;
   while(len--){w+=String.fromCharCode(u16(p));p+=2}
   items.push([w,cost,base]);
  }
  break;
 }
 if(cache.size>50000)cache.clear();
 cache.set(k,items);return items;
}
const words={get:group,has:k=>!!group(k)};
const pairs={get(s){
 const id=s.charCodeAt(0)*65536+s.charCodeAt(1);
 let a=0,b=countPairs;
 while(a<b){
  const m=(a+b)>>>1,p=startPairs+6*m,k=u32(p);
  if(k===id)return u16(p+4);
  if(id<k)b=m;else a=m+1;
 }
}};
const overrides={woyouyigewenti:'我有一个问题',woyougewenti:'我有个问题',woxiangwenyixia:'我想问一下',woxiangzhidao:'我想知道',woxiangyao:'我想要',woxianzai:'我现在',nibangwo:'你帮我',wojuede:'我觉得',wojuedezhege:'我觉得这个',keyigaiyixia:'可以改一下',henzhongyao:'很重要',xianshi:'显示',shuru:'输入',yigewenti:'一个问题',zaijian:'再见',zhidao:'知道',jiucuo:'纠错',zidongjiucuo:'自动纠错',woxuyao:'我需要',yongzhongwen:'用中文',jintianwanshang:'今天晚上',niyoukongma:'你有空吗',keyima:'可以吗',nihaoshijie:'你好世界',de:'的',le:'了',shi:'是',haiyou:'还有',shijian:'时间',ma:'吗',zhongwen:'中文',zhongguo:'中国',shijie:'世界',shangban:'上班',dianying:'电影',yinwei:'因为',yingyu:'英语',xinxi:'信息',shenzhen:'深圳',shanghai:'上海'};
const maxPinyin=200;
// A trailing initial belongs to the next syllable. Reuse the last complete
// path in the existing beam instead of treating the initial as a misspelling.
function partialCandidates(key,beams){
 const pending=key.match(/(?:[zcs]h|[bpmfdtnlgkhjqxrzcsyw])$/)?.[0];
 if(!pending||key.length<10)return [];
 const complete=beams[key.length-pending.length];
 if(!complete.length||complete[0][0].length<3||complete[0][1]>complete[0][0].length*2200+180)return [];
 const result=complete.map(([word])=>word+pending);
 result.pending=pending;
 return result;
}
/*LOCAL_LM*/
/*EXACT*/
function fuzzy(k){
 if(!prefs.fuzzy||k.length>42)return [];
 const changes=[];
 for(const m of k.matchAll(/(?:[zsc]h?(?=[aeiou])|ing?(?=[^aeiou]|$))/g)){
  const x=m[0],y=x==='in'?'ing':x==='ing'?'in':x.length===2?x[0]:x+'h';
  changes.push([m.index,x.length,y]);
 }
 let variants=[k];
 for(const [i,n,r] of changes.reverse()){
  variants=variants.concat(variants.map(s=>s.slice(0,i)+r+s.slice(i+n)));
  if(variants.length>=12)break;
 }
 return variants.slice(1);
}
// Each position retains the cheapest sequence of frequent words. No more
// than one edit per word or two in total. Never replace an exact match.
function repairCompound(k){
 if(k.length<8||k.length>42)return;
 const best=[{cost:0,key:''}];
 for(let i=0;i<k.length;i++){
  const prev=best[i];if(!prev)continue;
  for(const word of frequent){
   for(let n=word.length-1;n<=word.length+1&&i+n<=k.length;n++){
    const text=k.slice(i,i+n),cost=prev.cost+Number(text!==word);
    if(cost>2||cost>=(best[i+n]?.cost??3))continue;
    if(text!==word&&!difference(text,word))continue;
    best[i+n]={cost,key:prev.key+word};
   }
  }
 }
 const match=best[k.length];
 if(match?.cost&&exact(match.key).length)return match.key;
}
function withinTwo(a,b){
 if(Math.abs(a.length-b.length)>2)return false;
 let prior,prev=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  const row=[i];let best=i;
  for(let j=1;j<=b.length;j++){
   let d=Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
   if(i>1&&j>1&&a[i-2]===b[j-1]&&a[i-1]===b[j-2])d=Math.min(d,prior[j-2]+1);
   row.push(d);best=Math.min(best,d);
  }
  if(best>2)return false;
  prior=prev;prev=row;
 }
 return prev[b.length]<=2;
}
const parseNames=str=>str.split(' ').map(s=>s.match(/^([a-z]+)(.+)$/).slice(1));
const family=parseNames('wang王 zhang张 li李 zhao赵 qian钱 sun孙 wu吴 zhou周 zheng郑 chen陈 liu刘 yang杨 huang黄 xu徐许 zhu朱 guo郭 lin林 he何 hu胡 ma马 lu陆卢 luo罗 liang梁 song宋 deng邓 feng冯 han韩 cao曹 tang唐 shen沈 shi石史施 gao高 ye叶 xiao肖萧 su苏 xie谢 ren任 gong龚宫 ji季纪 jiang江姜蒋 cai蔡 du杜 fu傅付 yu余于俞虞 peng彭 ding丁 ouyang欧阳 sima司马 zhangsun长孙');
const given=parseNames('ming明铭茗鸣 qi琪祺琦启奇 xiao小晓潇笑 mei梅美媚 hong宏红鸿虹 wei伟薇维威玮 wen文雯闻 yu宇雨玉瑜煜羽妤语昱禹 xu旭煦许栩 hua华花桦 qiang强蔷 xin欣鑫馨心新昕信 zhi志智芝之芷致 cheng成诚承程城橙 chen晨辰宸琛臣尘 jie杰洁捷婕 ling玲凌灵泠铃 na娜 nan楠男南 yi一怡伊亦毅奕逸艺依益易谊 yao瑶尧耀阳 yang洋阳扬杨漾 yan妍艳燕言彦岩炎颜严砚晏 yue悦月越岳 jing静景晶婧靖菁京镜敬 jia佳嘉家珈加 hao浩皓昊豪郝灏 xuan轩萱璇宣暄 ran然冉燃 zi子梓紫姿自籽 han涵瀚晗翰寒韩汉函 jian建健剑简坚见 guo国果郭 bing兵冰炳秉 bin彬斌宾滨玢 min敏民珉旻 li丽莉立力利理礼黎俐漓 an安岸桉 ping平萍苹评 long龙隆珑 fang芳方坊舫 ting婷庭霆亭廷 jun军君俊均峻骏钧 bo博波柏伯勃泊渤 tao涛桃韬陶滔 xue雪学薛 fan凡帆梵繁钒 lin琳林霖麟临淋 feng峰锋风枫凤丰 yong勇永咏泳雍 lei磊蕾雷垒 kai凯开恺楷铠 rui瑞睿锐蕊');
function names(k){
 const parts=(s,n=2)=>{
  if(!s)return [''];if(!n)return [];
  const choices=[];
  for(const [py,vs] of given)if(s.startsWith(py)){
   const right=parts(s.slice(py.length),n-1);
   for(const r of right.slice(0,5))for(const v of vs.slice(0,6))choices.push(v+r);
  }
  if(!choices.length)for(const [w] of group(s)||[])if(w.length===1)choices.push(w);
  return choices;
 };
 const out=[];
 for(const [py,vs] of family)if(k.startsWith(py)){
  const rest=parts(k.slice(py.length));
  for(const name of rest)for(const f of py.length>5?[vs]:vs)out.push(f+name);
 }
 return [...new Set([...out,...parts(k)])].slice(0,18);
}
function candidates(k,before='',force=false){
 if(!k||k.length>maxPinyin||prefs.language==='en'&&!force)return [];
 const token=contextOf(before),known=generalChoice(k),local=localChoice(k,token);
 const prev=before.trimEnd().slice(-1),zh=isZH(prev);
 const direct=Object.hasOwn(overrides,k)?overrides[k]:undefined;
 const context=zh&&((k==='you'&&'有我你他她还沒没不都也很想是要这上和'.includes(prev))||(k==='he'&&'我你他她'.includes(prev))||(k==='can'&&'早午晚'.includes(prev)));
 if(prefs.code&&!force&&(codeWords.has(k)||/[\x60@#/\\<>_$=]/.test(before.split(/\s/).slice(-1)[0])||/[\(\[]\s*$/.test(before)&&!known))return [];
 const a=prefs.abbr&&(!prefs.code||force)?abbr.get(k)||[]:[];
 const userForced=force||prefs.language==='zh'||prefs.name,short=!!(a.length&&Object.hasOwn(special,k));
 if(!userForced&&!known&&!local&&k.length<2)return [];
 const english=!userForced&&!short&&en.has(k)&&known?.kind!=='P';
 const shared=english&&!prefs.code&&!!(direct||group(k));
 if(english&&!shared&&!context&&(!known&&!local||known?.kind==='A'||/[a-z]\s*$/i.test(before)))return [];
 const name=prefs.name?names(k):[];
 const choices=[known?.v,...name.slice(0,6),...(short?a.slice(0,2):[])];
 if(context)choices.push(({you:'有',can:'餐',he:'和'})[k]);
 if(direct)choices.push(direct);
 const topic=!prefs.code&&!prefs.name&&!local&&!known&&zh?topicalChoice(k,before):undefined;
 if(topic)choices.push(topic);
 const base=exact(k,userForced||!!known||context||shared,!prefs.code&&!name.length&&!direct&&!localTerms.has(k),
                  prefs.code||prefs.name||known||topic||context?null:before);
 if(base.pending)return base;
 if(prefs.code&&!local&&(!known||known.kind==='A')){
  const term=base.slice(0,9).find(v=>/注释|变量|函数|参数|接口|调试/.test(v));
  if(term)choices.unshift(term);
 }
 const alt=fuzzy(k).map(v=>({v,list:exact(v,false),common:Object.hasOwn(overrides,v)})).filter(it=>it.list.length||it.common).sort((a,b)=>Number(b.common)-Number(a.common));
 const extra=prefs.fuzzy?(group('@'+k)||[]).map(v=>v[0]):[];
 const strong=alt.find(it=>it.common&&!direct&&(!group(k)||['zongwen','zongguo','sijie','senzhen','suru','sijian','sanghai'].includes(k)));
 const corrected=!shared&&k.length<=42&&!known&&!short&&!direct&&!name.length&&!context&&prefs.correction&&!(a.length&&!base.length)?correct(k,false):null;
 let fix=corrected?.fixed;
 if(!base.length&&prefs.correction&&k.length>=6&&k.length<=42&&!fix&&!a.length&&!strong&&!direct){
  fix=frequent.find(w=>w.length>=7&&w[0]===k[0]&&withinTwo(k,w))||repairCompound(k);
 }
 if(strong)choices.push(overrides[strong.v]);
 if(fix)choices.push(...exact(fix).slice(0,1));
 choices.push(...base.slice(0,group(k)?.length>=3?Math.min(9,group(k).length):3));
 if(alt.length)choices.push(...alt.slice(0,2).map(it=>it.common?overrides[it.v]:it.list[0]));
 choices.push(...a.slice(0,4),...name,...extra.slice(0,2),...base,...(fix?exact(fix):[]),...alt.flatMap(it=>it.list),...a,...extra);
 const regular=[...new Set(choices.filter(Boolean))];
 const result=rankWords(k,token,regular,known,local,name).slice(0,27);
 if(shared&&!isZH(before.slice(-1)))result.keepEnglish=true;
 if(local&&result[0]===local)result.contextual=true;
 else if(localTerms.get(k)?.some(row=>row.v===result[0])||networkTerms.get(k)?.includes(result[0]))result.hot=true;
 else if(fix)result.fixed=fix;
 else if(strong)result.fuzzy=strong.v;
 return result;
}
const connectors=new Set('i am in me you us my your the this that a an for to please can we need help will do it'.split(' '));
const leadWords=new Set('confirm check help meeting feature solution english design ask call see send plan get try set fix app api add let now can'.split(' '));
const techLeads=new Set('bug log pdf doc sql git web zip url ppt mac ios vpn cpu gpu usb'.split(' '));
function englishBoundaries(key){
 // Explore only a short run of complete English words, never arbitrary splits.
 const ends=new Map([[0,{parts:0}]]);
 const text=key.toLowerCase();
 for(let i=0;i<=Math.min(48,key.length-1);i++){
  const state=ends.get(i);
  if(!state||state.parts>=9)continue;
  for(let j=i+1;j<=Math.min(key.length-1,i+18,48);j++){
   const word=text.slice(i,j);
   if(leadWords.has(word)||(!i&&techLeads.has(word))||(i&&connectors.has(word))||(word.length>=4&&en.has(word)&&!group(word))){
    if(!ends.has(j)||ends.get(j).parts>state.parts+1)ends.set(j,{parts:state.parts+1,word});
   }
  }
 }
 ends.delete(0);
 // A complete pinyin prefix wins over coincidental English words, e.g. went + i.
 for(const offset of ends.keys())if(group(text.slice(0,offset)))ends.delete(offset);
 function score(offset){
  const top=group(text.slice(offset))?.[0];
  return offset*128+(top?.[0].length>=2?Math.max(0,3072-top[1]):0);
 }
 return [...ends].sort(([a],[b])=>score(b)-score(a)).slice(0,6);
}
function composition(key,before='',force=false){
 const make=(k,context,offset,choices)=>{
  const pending=choices.pending||'';
  return {k:pending?k.slice(0,-pending.length):k,before:context,offset,pending,choices};
 };
 const whole=key.toLowerCase();
 if(!key||key.length>maxPinyin)return make(key,before,0,[]);
 if(prefs.language==='auto'&&!prefs.name&&key.length>=5&&!en.has(whole)&&
    !history.has(whole)&&!group(whole)&&!localTerms.has(whole)&&!Object.hasOwn(overrides,whole)){
  const bounds=englishBoundaries(key);
  if(bounds.length&&prefs.code&&!force)return make(key,before,0,[]);
  for(const [offset,{word}] of bounds){
   const tail=key.slice(offset);
   if(tail.length<4||!/^[a-z]+$/.test(tail)||en.has(tail)||codeWords.has(tail))continue;
   if(!group(tail)&&!Object.hasOwn(overrides,tail)&&!localTerms.has(tail)&&!history.has(tail)&&
      (tail.length<7||!exact(tail,false,true).length))continue;
   const list=candidates(tail,word,force);
   if(list[0]&&/[\u3400-\u9fff]{2}/.test(list[0]))return make(tail,word,offset,list);
  }
  if(!force&&bounds.some(([,part])=>leadWords.has(part.word)))return make(key,before,0,[]);
 }
 if(key===whole)return make(key,before,0,candidates(key,before,force));
 // A capitalized pinyin word (Women, Shanghai) stays English on Space; its Chinese readings are one ↓ away.
 if(!/^[A-Z][a-z]+$/.test(key)||prefs.code||prefs.language==='en'||!(group(whole)||Object.hasOwn(overrides,whole)||localTerms.has(whole)||history.has(whole)))return make(key,before,0,[]);
 const list=candidates(whole,before,true);
 if(list.length)list.keepEnglish=true;
 return make(key,before,0,list);
}
function decode(k,before='',force=false){return composition(k,before,force).choices}
