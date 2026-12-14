// DLM1 binary layout and integer operations mirror local-lm.h.
const localModel=(()=>{
 const packed='DATA_LM';
 const bytes=typeof Uint8Array.fromBase64==='function'?Uint8Array.fromBase64(packed):Uint8Array.from(atob(packed),c=>c.charCodeAt(0));
 const header=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const v=header.getUint32(4,true),scale=header.getUint32(12,true);
 const offset=bytes.byteOffset;
 const lut=new Uint16Array(bytes.buffer,offset+16,65536);
 const hidden=new Int16Array(bytes.buffer,offset+16+131072,64);
 const bias=new Int32Array(bytes.buffer,hidden.byteOffset+128,v);
 const weights=new Int8Array(bytes.buffer,bias.byteOffset+4*v);
 const end=v*512;
 const ctx=new Int32Array(8);
 function predict(input,center){
  const id=input[center];if(!id)return -600;
  for(let j=0;j<8;j++)ctx[j]=(j*v+input[center+(j<4?j-4:j-3)])*64;
  let total=bias[id];
  const out=end+id*64;
  for(let i=0;i<64;i++){
   const h=hidden[i]+weights[ctx[0]+i]+weights[ctx[1]+i]+weights[ctx[2]+i]+weights[ctx[3]+i]+
             weights[ctx[4]+i]+weights[ctx[5]+i]+weights[ctx[6]+i]+weights[ctx[7]+i];
   if(h>0)total+=weights[out+i]*h;
  }
  return Math.min(1536,Math.max(-1536,Math.trunc(total*256/scale)));
 }
 function score(prefix,word){
  const ids=new Uint16Array(word.length+12);
  for(let i=0;i<prefix.length;i++)ids[8-prefix.length+i]=lut[prefix.charCodeAt(i)];
  for(let i=0;i<word.length;i++)ids[8+i]=lut[word.charCodeAt(i)];
  let total=0;
  for(let i=8-prefix.length;i<8+word.length;i++)total+=predict(ids,i);
  if(word.length<4&&prefix){
   ids.fill(0,4,8);
   for(let i=8;i<8+word.length;i++)total-=predict(ids,i);
  }
  return total+(word.length>=4?semanticBonus(word):0);
 }
 function rerank(list,before){
  if(list.length<2)return;
  const n=list[0][0].length;
  const prefix=before.trimEnd().slice(-4).match(/[\u3400-\u9fff]+$/)?.[0]||'';
  if(n<2||(!prefix&&n<4))return;
  const positions=[];
  for(let i=0;i<list.length&&list[i][1]<=list[0][1]+(n<4?1500:2400);i++)
   if(list[i][0].length===n)positions.push(i);
  if(positions.length<2)return;
  const ranked=positions.map(i=>[list[i],list[i][1]*256-score(prefix,list[i][0])*(n<4?85:95)]);
  ranked.sort((a,b)=>a[1]-b[1]);
  positions.forEach((p,i)=>{list[p]=ranked[i][0]});
 }
 return {rerank};
})();
const topicMap=new Map(),semanticPairs=new Map();
for(const [k,word,clues] of DATA_TOPICS){
 if(!topicMap.has(k))topicMap.set(k,[]);
 topicMap.get(k).push([word,clues.split(' ')]);
 if(word.length===2)semanticPairs.set(word,clues.split(' ').filter(c=>c.length>=2));
}
function semanticBonus(word){
 let gain=0;
 for(let i=0;i+1<word.length;i++){
  const cues=semanticPairs.get(word.slice(i,i+2));
  if(!cues)continue;
  const left=word.slice(0,i),right=word.slice(i+2);
  let best=0;
  for(const cue of cues){
   const a=left.lastIndexOf(cue),b=right.indexOf(cue);
   const gap=Math.min(a<0?99:i-a-cue.length,b<0?99:b);
   if(gap<=12)best=Math.max(best,1152-64*gap);
  }
  gain+=best;
 }
 return gain;
}
function topicalChoice(k,before){
 if(!topicMap.has(k))return;
 const prefix=before.trimEnd().slice(-24).match(/[\u3400-\u9fff]+$/)?.[0];
 if(!prefix)return;
 let best=0,choice;
 for(const [word,clues] of topicMap.get(k)){
  let support=0;
  for(const clue of clues){
   if(clue.length<2)continue;
   const pos=prefix.lastIndexOf(clue),gap=prefix.length-pos-clue.length;
   if(pos>=0&&gap<=14)support+=35+clue.length*7-2*gap;
  }
  if(support>best){best=support;choice=word}
  else if(support===best)choice=undefined;
 }
 return choice;
}
