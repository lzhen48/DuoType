import base64,json,sys
from lm_data import topics, model
from pathlib import Path
def read(p):return Path(p).read_text(encoding='utf-8-sig')
def slang():
 rows=[]
 for line in read('src/slang.tsv').splitlines():
  if not line.strip() or line.startswith('#'):continue
  k,v,priority,*clues=line.split('\t')
  assert k.isascii() and k.isalpha() and k.islower() and v and priority in ('0','1','2'),line
  rows.append([k,v,int(priority),' '.join(clues).lower().split()])
 return json.dumps(rows,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
s=read('duotype-preview.html')
s=s[s.index('function exact('):s.index('const marks=')]
s=s.replace('list.length===9&&list[8]','list.length===27&&list[26]').replace('list.length>9','list.length>27').replace('.slice(0,9)','.slice(0,27)').replace('function decode(key','function correct(key')
s=s.replace('function exact(key,force=false)','function exact(key,force=false,allowPartial=false,lmBefore=null)')
s=s.replace('return [...new Set([known?.v,...list.map', 'if(lmBefore!==null&&!known)localModel.rerank(list,lmBefore);\nreturn [...new Set([known?.v,...list.map')
s=s.replace('if(!key||key.length>96)','if(!key||key.length>maxPinyin)')
s=s.replace('of beams[i])','of beams[i].slice(0,key.length>64?3:key.length>32?4:9))')
s=s.replace('const list=beams[key.length];','const list=beams[key.length];\nif(allowPartial&&!list.length&&!known)return partialCandidates(key,beams);')
s=s.replace('if(!force&&!known&&(en.has(key)||key.length<2))return [];','')
s=s.replace('history.get(', 'generalChoice(')
s=read('src/browser-engine.js').replace('/*EXACT*/',s).replace('DATA_SLANG',slang())
assert 'localModel.rerank(list,lmBefore)' in s
s=s.replace('/*LOCAL_LM*/', read('src/browser-lm.js')).replace('DATA_LM',base64.b64encode(model()).decode('ascii')).replace('DATA_TOPICS',json.dumps(topics(),ensure_ascii=False))
if '--without-lm' in sys.argv:
 assert 'function score(prefix,word){' in s
 s=s.replace('function score(prefix,word){','function score(prefix,word){return word.length>=4?semanticBonus(word):0;')
for n in ['en','abbr','freq']:
 t=read('src/frequent.txt' if n=='freq' else 'build/'+n+'.txt').strip()
 if n=='en':t+=' '+' '.join(read('src/english-extra.txt').split())
 s=s.replace("'DATA_"+n.upper()+"'",json.dumps(t,ensure_ascii=False))
s=s.replace("DATA_BINARY",base64.b64encode(Path('build/words.bin').read_bytes()).decode('ascii'))
Path('build/engine-web.js').write_text(s,encoding='utf-8')
if '--engine-only' in sys.argv or not Path('src/browser-settings.js').exists():exit()
s='(()=>{\n'+s+'\n'+read('src/browser-hot.js')+'\n'+read('src/browser-ui.js')+'\n'+read('src/browser-settings.js')+'\n})();'
Path('build/browser.js').write_text(s,encoding='utf8')
out=Path('../outputs/New folder/DuoType-Browser.html')
out.parent.mkdir(parents=True,exist_ok=True)
out.write_text(read('browser-shell.html').replace('/*ENGINE*/',s),encoding='utf8')
print(out.resolve())
