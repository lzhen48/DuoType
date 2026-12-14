"""Emit static wide strings for the keyboard. Entries are sorted for binary search."""
from pathlib import Path
from lm_data import topics,model
model()
Path('build/topics.inc').write_text(''.join('    {L"%s",L"%s",L"%s"},\n'%row for row in topics()),encoding='utf-8')
Path('build/semantic.inc').write_text(''.join('    {%du,L"%s"},\n'%((ord(w[0])<<16)+ord(w[1]),cues)
    for w,cues in sorted((w,h) for _,w,h in topics() if len(w)==2)),encoding='utf-8')
import re
from collections import Counter
rows=[]
for i,line in enumerate(Path('src/slang.tsv').read_text(encoding='utf-8-sig').splitlines(),1):
    if not line.strip() or line.startswith('#'): continue
    k,w,p,*c=line.split('\t')
    assert re.fullmatch('[a-z]{2,40}',k) and re.fullmatch('[\u3400-\u9fff]{1,20}',w),(i,line)
    clues=' '.join(c).split()
    assert all(re.fullmatch('[a-z]{1,20}|[\u3400-\u9fff]{1,6}',s) for s in clues),(i,line)
    assert p in ('0','1','2') and (p!='0' or clues),(i,line)
    rows.append((k,w,int(p),' '.join(clues)))
assert len({(k,w) for k,w,*_ in rows})==len(rows)
assert max(Counter(r[0] for r in rows if r[2]==2).values())==1
rows.sort(key=lambda row:row[0])
Path('build/slang.inc').write_text(''.join('    {L"%s",L"%s",%d,L"%s"},\n'%row for row in rows),encoding='utf-8')
print('Built',len(rows),'offline slang and homophone entries')
