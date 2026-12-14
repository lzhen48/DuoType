"""Exercise short prefixes, partial context, and ranking determinism without user memory."""
from pathlib import Path
import ctypes as c
import json, subprocess, random
dll=c.CDLL(str(Path('build/DuoType.dll').resolve()))
dll.ListChoices.argtypes=[c.c_wchar_p,c.POINTER(c.c_wchar),c.c_int,c.c_int]
def inspect(raw):
    buf=c.create_unicode_buffer(2700)
    n=dll.ListChoices(raw,buf,0,0)
    options=[buf[i*100:i*100+100].split('\0')[0] for i in range(n)]
    assert 0<=n<=27 and len(set(options))==n and all(options)
    return options
keys=['shuoming','mingzi','fangshi','wenti','jieguo','wancheng','shijian','jingli','youjian','dazhe','zhuyi','xiugai']
cases=[s+k for s in ['','这','今天','今天的','从前有个','你说的那些','在他小时候的','😊先说，','甲'*256,'昨天的会议，新的'] for k in keys]
expect={k:inspect(k) for k in cases}
rng=random.Random(1620)
for _ in range(12):
    rng.shuffle(cases)
    for s in cases:
        assert expect[s]==inspect(s),s
for raw,want in [('用鼠标点youjian','右键'),('没收到你的youjian','邮件'),('他是这家公司的jingli','经理'),('一段难忘的jingli','经历')]:
    assert inspect(raw)[0]==want,(raw,inspect(raw))
inputs=json.dumps(cases).encode()
for _ in range(2):
    r=subprocess.run(['node','src/browser-compare.cjs','build/browser.js'],input=inputs,check=True,stdout=subprocess.PIPE)
    observed=json.loads(r.stdout)
    if not _:first=observed
    else:assert [r['choices'] for r in observed]==[r['choices'] for r in first]
print('PASS',len(cases),'prefix cases, native shuffled passes 12, browser independent workers 2')
