// A new Node process runs each trusted browser build. Only raw text enters the
// engine. Reference answers are scored outside this adapter by bench_compare.py.
'use strict';
const fs=require('fs'), assert=require('assert');
const fixture=fs.readFileSync('src/browser-dom-test.cjs','utf8').split('class El{')[1].split('const tests=')[0];
const html=fs.readFileSync('browser-shell.html','utf8');
const js=fs.readFileSync(process.argv[2],'utf8');
const rawInputs=JSON.parse(fs.readFileSync(0,'utf8'));
const run=(function(){
  prefs.learn=false;
  prefs.save=false;
  history.clear();
  networkTerms.clear();
  const results=[];
  // Keep input preparation, assertions, commit, rendering and undo outside
  // the timed interval. Warm up the entire corpus before taking any samples.
  for(let pass=0;pass<=3;pass++){
    for(const [idx,raw] of rawInputs.entries()){
      input.value=raw;
      input.setSelectionRange(raw.length,raw.length);
      setMenu();
      recent=null;
      const t0=process.hrtime.bigint();
      const part=current();
      const ns=Number(process.hrtime.bigint()-t0);
      const options=part?.choices||[];
      const start=part?.start??raw.length, prefix=raw.slice(0,start);
      const check=(ok,msg)=>{if(!ok)throw Error('browser row '+(idx+1)+' '+msg)};
      check(Number.isInteger(start)&&start>=0&&start<=raw.length,'prefix span');
      check(!options.length||(part.end===raw.length&&/^[a-z]+$/i.test(raw.slice(start))),'replacement span');
      check(options.length<=27&&options.every(x=>typeof x==='string'&&x.length>0)&&
            new Set(options).size===options.length,'invalid candidate list');
      if(!pass){
        results.push({prefix,choices:[...options],ns:[],roundtrips:0});
        continue;
      }
      const row=results[idx];
      check(row.prefix===prefix&&row.choices.length===options.length&&
            options.every((x,i)=>row.choices[i]===x),'unstable ranking');
      row.ns.push(ns);
      if(pass===3&&options.length){
        for(const pos of new Set([0,options.length-1])){
          commit(part,options[pos],'',true);
          check(input.value===prefix+options[pos],'candidate commit');
          undo();
          check(input.value===raw,'undo');
          row.roundtrips++;
        }
      }
    }
  }
  return results;
}).toString();
try{
  const body=js.replace(/\}\)\(\);\s*$/,'return ('+run+')();})();');
  if(body===js)throw Error('Browser wrapper mismatch');
  const results=eval('class El{'+fixture+'\n'+body);
  process.stdout.write(JSON.stringify(results));
}catch(err){
  console.error(err.message);
  process.exitCode=1;
}
