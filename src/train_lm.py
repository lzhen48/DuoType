"""Train DuoType's local, bidirectional character language model.
Training only. Run from the project root on Windows. Never reads editor or test data.
"""
from pathlib import Path
from collections import Counter
import argparse, hashlib, json, bz2, re, ctypes, math, random, struct
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

FILES={'cmn.tsv.bz2':'1cd5a2b08087461ca741ebc99241356d48991a667c73f67333e988426245ed7a',
       'data-wiki.json':'013a14735eeac13d9dc9797c630357b4403bc0b2d1c5fd7dc1ae7ed73f6c1528'}
WIDTH=64
OFFSETS=[-4,-3,-2,-1,1,2,3,4]
K=12
def corpus(root):
    for name,digest in FILES.items():
        if hashlib.sha256((root/name).read_bytes()).hexdigest()!=digest:
            raise ValueError('Training snapshot changed: '+name)
    mandarin=[line.split('\t',2)[2].strip() for line in bz2.open(root/'cmn.tsv.bz2','rt',encoding='utf8')]
    def simplify(txt):
        out=ctypes.create_unicode_buffer(2*len(txt)+2)
        if not ctypes.windll.kernel32.LCMapStringW(0x804,0x02000000,txt,-1,out,len(out)):
            raise OSError('LCMapStringW failed')
        return out.value
    text=simplify('\n'.join(mandarin))
    daily=re.findall(r'[\u4e00-\u9fff]{2,100}',text)
    other=[]
    with (root/'data-wiki.json').open(encoding='utf8') as f:
        for line in f:
            text=json.loads(line)['zh']
            if len(text)<140:other.extend(re.findall(r'[\u4e00-\u9fff]{2,100}',text))
    return daily,other

class MaskedLM(nn.Module):
    # Factor the position-specific transformations into one small embedding
    # per context word and linear projections. Fold them before quantization.
    def __init__(self,v):
        super().__init__()
        self.table=nn.Embedding(v,48,padding_idx=0)
        self.mix=nn.Linear(8*48,WIDTH)
        self.head=nn.Embedding(v,WIDTH)
        self.bias=nn.Embedding(v,1)
        nn.init.normal_(self.head.weight,std=.13)
        nn.init.constant_(self.bias.weight,-math.log(K))
    def forward(self,context,ids):
        h=F.relu(self.mix(self.table(context).flatten(1)))
        h=F.dropout(h,p=.10,training=self.training)
        return torch.bmm(self.head(ids),h.unsqueeze(2)).squeeze(2)+self.bias(ids).squeeze(2)
    @torch.no_grad()
    def export(self,idx,freq):
        def quant(t):
            a=t.detach().cpu().numpy()
            factor=120/max(.01,float(np.percentile(np.abs(a),99.998)))
            return np.clip(np.rint(a*factor),-127,127).astype('i1'),factor
        folds=torch.matmul(self.table.weight,self.mix.weight.view(WIDTH,8,48).permute(1,2,0))
        inp,s=quant(folds)
        out,t=quant(self.head.weight)
        hb=np.rint(self.mix.bias.cpu().numpy()*s).astype('<i2')
        ob=np.rint((self.bias.weight.cpu().numpy().ravel()+math.log(K))*s*t).astype('<i4')
        # NCE logits compare against unigram noise. Restore a tempered prior
        # so that two rare but related characters do not dominate a sentence.
        for c,i in idx.items():
            logp=round(256*min(4,max(-5,math.log(freq[c]/12000))))
            ob[i]+=round(.5*round(s*t)*logp/256)
        lut=np.zeros(65536,dtype='<u2')
        for c,i in idx.items():lut[ord(c)]=i
        # All clients score the same integer model. Scores are log odds
        # relative to noise in units of 1/256, not raw word frequencies.
        return (struct.pack('<4sIII',b'DLM1',len(idx)+1,WIDTH,round(s*t))+
                lut.tobytes()+hb.tobytes()+ob.tobytes()+inp.tobytes()+out.tobytes())

def run():
    p=argparse.ArgumentParser()
    p.add_argument('root',type=Path)
    p.add_argument('--epochs',type=int,default=6)
    args=p.parse_args()
    random.seed(312);torch.manual_seed(312);np.random.seed(312)
    device='cuda' if torch.cuda.is_available() else 'cpu'
    torch.set_num_threads(4)
    a,b=corpus(args.root)
    print('Clauses, characters',len(a),sum(map(len,a)),len(b),sum(map(len,b)),device,flush=True)
    # Weight short conversational material more highly than encyclopedia prose.
    freq=Counter(''.join(a*3+b))
    idx={c:i+1 for i,(c,_) in enumerate(freq.most_common(4608))}
    v=len(idx)+1
    def batch(lines):
        raw=np.frombuffer(('\0'*4+('\0'*4).join(lines)+'\0'*4).encode('utf-16-le'),dtype='<u2')
        lut=np.zeros(65536,dtype=np.int32)
        for c,i in idx.items():lut[ord(c)]=i
        return lut[raw]
    random.shuffle(a);random.shuffle(b)
    valid=batch(a[:1000]+b[:2000])
    train=batch(a[1000:]*3+b[2000:])
    def on_device(seq):
        return torch.as_tensor(seq,device=device),torch.as_tensor(np.flatnonzero(seq),device=device,dtype=torch.int32)
    train,ids=on_device(train)
    va,vi=on_device(valid)
    off=torch.tensor(OFFSETS,device=device,dtype=torch.int32)
    model=MaskedLM(v).to(device)
    bs=8192
    optim=torch.optim.AdamW(model.parameters(),lr=.008,weight_decay=.01,fused=(device=='cuda'))
    steps=(len(ids)+bs-1)//bs
    scheduler=torch.optim.lr_scheduler.OneCycleLR(optim,.009,total_steps=args.epochs*steps,pct_start=.12,cycle_momentum=False)
    def evaluate(seq,j):
        ctx=seq[j[:,None]+off]
        neg=train[ids[torch.randint(len(ids),(len(j),K),device=device,dtype=torch.int32)]]
        pred=model(ctx,torch.cat((seq[j,None],neg),1))
        return (F.softplus(-pred[:,0])+F.softplus(pred[:,1:]).sum(1)).mean(),(pred[:,0]>=pred[:,1:].amax(1)).float().mean()
    best=1e9
    records=[]
    for epoch in range(args.epochs):
        model.train()
        for j in ids[torch.randperm(len(ids),device=device)].split(bs):
            optim.zero_grad(set_to_none=True)
            loss,_=evaluate(train,j)
            loss.backward()
            optim.step();scheduler.step()
        model.eval()
        with torch.no_grad():
            fixed=torch.cuda.get_rng_state() if device=='cuda' else torch.get_rng_state()
            torch.manual_seed(443)
            scores=[evaluate(va,j) for j in vi.split(bs)]
            if device=='cuda':torch.cuda.set_rng_state(fixed)
            else:torch.set_rng_state(fixed)
            val,acc=[torch.stack(x).mean().item() for x in zip(*scores)]
            print('Epoch',epoch+1,'valid loss',round(val,4),'valid contrastive top1',round(acc,4),flush=True)
            records.append([val,acc])
            if val<best:
                best=val
                data=model.export(idx,freq)
                assert data[:4]==b'DLM1' and len(data)==16+131072+128+v*(4+9*64)
                Path('build/local-lm.bin').write_bytes(data)
                print('wrote',len(data),hashlib.sha256(data).hexdigest(),flush=True)
    print('complete',len(ids),'training centers per epoch',len(vi),'validation centers')
if __name__=='__main__':run()
