"""Extract short supervised vocabulary edges from the same daily training split."""
import hashlib,bz2,ctypes,re,json,tarfile,random,sys
from pathlib import Path
from collections import Counter
src=Path(sys.argv[1])/'cmn.tsv.bz2'
if hashlib.sha256(src.read_bytes()).hexdigest()!='1cd5a2b08087461ca741ebc99241356d48991a667c73f67333e988426245ed7a':
    raise ValueError('Unexpected snapshot')
s='\n'.join(line.split('\t',2)[2].strip() for line in bz2.open(src,'rt',encoding='utf-8'))
out=ctypes.create_unicode_buffer(2*len(s)+2)
if not ctypes.windll.kernel32.LCMapStringW(0x804,0x02000000,s,-1,out,len(out)):raise OSError('LCMap failed')
a=re.findall(r'[\u4e00-\u9fff]{2,100}',out.value)
random.Random(312).shuffle(a)
with tarfile.open('pinyin.tar.gz') as t:
    em=json.load(t.extractfile('Pinyin2Hanzi-0.1.1/Pinyin2Hanzi/data/hmm_emission.json'))['data']
py={w:max(v,key=v.get) for w,v in em.items() if v}
py.update({'吗':'ma','呢':'ne','么':'me','地':'di','得':'de','吧':'ba'})
count=Counter()
for phrase in a[1000:]:
    for n in (2,3,4,5):
        count.update(phrase[i:i+n] for i in range(len(phrase)-n+1))
dependence=Counter()
for fragment,n in count.items():
    if len(fragment)>2 and n>=3:
        for part in (fragment[1:],fragment[:-1]):
            dependence[part]=max(dependence[part],n)
rows=[]
for word,f in count.items():
    if len(word)>4 or f<({2:25,3:4,4:4})[len(word)] or len(set(word))==1 or '汤姆' in word or '玛丽' in word:continue
    # Do not treat 我现 as a separate word when nearly all occurrences
    # are prefixes of 我现在. Apply this on both sides of every fragment.
    if dependence[word]>=.88*f:continue
    if not all(ch in py for ch in word):continue
    key=''.join(py[ch] for ch in word)
    if not re.fullmatch('[a-z]{4,24}',key):continue
    rows.append(f'{key}\t{word}\t{f}\n')
Path('build/talk.tsv').write_bytes(''.join(sorted(rows)).encode('utf8'))
print('Candidate phrases',len(rows))
