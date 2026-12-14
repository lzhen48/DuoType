// Adapter for the same offline cold-start candidate benchmark as the native DLL.
// Use the actual packaged JavaScript and the existing minimal DOM fixture. No network.
const fs=require('fs');
const fixture=fs.readFileSync('src/browser-dom-test.cjs','utf8').split('class El{')[1].split('const tests=')[0];
const html=fs.readFileSync('browser-shell.html','utf8');
const js=fs.readFileSync('build/browser.js','utf8');
const cases=JSON.parse(fs.readFileSync(0,'utf8'));
const assert=require('assert');
const run=(function(){
 prefs.learn=false;
 function measure(raw,check){
  input.value=raw;input.setSelectionRange(raw.length,raw.length);setMenu();recent=null;
  const t0=performance.now(),part=current(),t1=performance.now();
  const options=part?.choices||[];
  assert(options.length<=27&&options.every(s=>typeof s==='string'&&s.length>0)&&new Set(options).size===options.length,'invalid list '+raw);
  const offset=part?.start??raw.length;
  assert(offset>=0&&offset<=raw.length);
  const prefix=raw.slice(0,offset);
  if(check&&options.length){
   for(const pos of new Set([0,options.length-1])){
    commit(part,options[pos],'',true);
    assert.strictEqual(input.value,prefix+options[pos],raw);
    undo();
    assert.strictEqual(input.value,raw,'undo '+raw);
   }
  }
  return [prefix,options,Math.round((t1-t0)*1000)];
 }
 return cases.map(([raw,check])=>measure(raw,check));
}).toString();
try {
 const init='class El{'+fixture;
 const body=js.replace(/\}\)\(\);\s*$/,'return ('+run+')();})();');
 const result=eval(init+'\n'+body);
 process.stdout.write(JSON.stringify(result));
}catch(e){console.error(e.stack.slice(-1600));process.exit(1)}
