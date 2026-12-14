"""Re-run both local candidate engines and reject regressions on previously met expectations.
Run after building both apps. The test process does not use HKCU or the internet.
"""
from pathlib import Path
import json, sys, hashlib, subprocess
tags = ('after','boundary','blind','english')
apps = ('desktop','browser')
def sample(tag):
    return json.loads(Path(f'build/challenge-{tag}.json').read_text(encoding='utf-8'))
def reference(rows):
    keys = [[r[k] for k in ('group','kind','raw','want')] for r in rows]
    fingerprint = hashlib.sha256(json.dumps(keys).encode()).hexdigest()
    return dict(size=len(rows),sha256=fingerprint,
                **{app:[i+1 for i,r in enumerate(rows) if not r[app]['ok']] for app in apps})
def main():
    if not __debug__: raise RuntimeError('Run without -O so assertions remain active.')
    baseline=json.loads(Path('src/quality-baseline.json').read_text(encoding='utf-8'))
    errors=[]
    for tag in tags:
        subprocess.run([sys.executable,'src/challenge.py',tag],check=True)
        batch=sample(tag)
        now=reference(batch)
        prev=baseline[tag]
        if now['sha256']!=prev['sha256']:raise ValueError(tag+' test definitions changed')
        for app in apps:
            lost=set(now[app])-set(prev[app])
            print(tag,app,'new misses',len(lost),'improved',len(set(prev[app])-set(now[app])))
            for i in sorted(lost):
                r=batch[i-1]
                errors.append((tag,app,i,r['raw'][:130],r['want'],r[app]['first']))
        if tag=='after':
            for n in (200,201,224,225):
                r=next(x for x in batch if x['raw']==('nihao'*45)[:n])
                for app,limit in [('desktop',224),('browser',200)]:
                    assert bool(r[app]['total'])==(n<=limit), (app,n,r[app])
    for error in errors:print('REGRESSION',error)
    if errors:raise SystemExit('One or more previously satisfied test expectations failed.')
    print('PASS. No new misses against the recorded baseline. See build/challenge-*.json for known misses.')
if __name__=='__main__':main()
