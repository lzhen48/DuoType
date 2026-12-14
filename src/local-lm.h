#pragma once
// DLM1. Frozen, quantized, bidirectional masked character model. No network,
// mutable process-wide state, or updates from typed text. Match browser-lm.js.
extern "C" const unsigned char local_lm[];
// Lexical support can come from either side of a homophone in the
// decoded sentence, even if the cue is beyond the neural window.
static int semanticBonus(const Path& p){
    struct Pair {unsigned word; const wchar_t* cues;};
    static const Pair pairs[]={
#include "../build/semantic.inc"
        {0xffffffffu,nullptr}
    };
    int gain=0;
    for(int i=0;i+1<p.n;i++){
        unsigned word=((unsigned)p.text[i]<<16)|p.text[i+1];
        size_t lo=0,hi=sizeof(pairs)/sizeof(pairs[0])-1;
        while(lo<hi){size_t mid=(lo+hi)/2;if(pairs[mid].word<word)lo=mid+1;else hi=mid;}
        if(pairs[lo].word!=word)continue;
        int best=0;
        for(const wchar_t* s=pairs[lo].cues;*s;){
            const wchar_t* end=wcschr(s,' ');int n=end?(int)(end-s):(int)wcslen(s);
            if(n>=2)for(int gap=0;gap<=12;gap++){
                if((i-n-gap>=0&&!wmemcmp(p.text+i-n-gap,s,n))||
                   (i+2+gap+n<=p.n&&!wmemcmp(p.text+i+2+gap,s,n))){
                    int support=1152-64*gap;
                    if(support>best)best=support;
                    break;
                }
            }
            if(!end)break;
            s=end+1;
        }
        gain+=best;
    }
    return gain;
}
struct LocalLM {
    const int width=64;
    const int vocab=(int)u32(local_lm+4);
    const int scale=(int)u32(local_lm+12);
    const uint16_t* ids=(const uint16_t*)(local_lm+16);
    const int16_t* hidden=(const int16_t*)(local_lm+16+131072);
    const int32_t* bias=(const int32_t*)(hidden+64);
    const int8_t* tables=(const int8_t*)(bias+vocab);
    const int8_t* output=tables+8*vocab*64;
    // A score for how well the masked character fits its eight neighbors.
    int predict(const uint16_t* center)const{
        const int id=*center;
        if(!id)return -600;
        const int8_t* ctx[8];
        for(int j=0;j<8;j++)ctx[j]=tables+(j*vocab+center[j<4?j-4:j-3])*width;
        int sum=bias[id];
        const int8_t* weight=output+id*width;
        for(int i=0;i<64;i++){
            int h=hidden[i]+ctx[0][i]+ctx[1][i]+ctx[2][i]+ctx[3][i]+ctx[4][i]+ctx[5][i]+ctx[6][i]+ctx[7][i];
            if(h>0)sum+=weight[i]*h;
        }
        int score=(sum*256)/scale;
        return score>1536?1536:score< -1536?-1536:score;
    }
    int score(const Window& before,const Path& path)const{
#ifdef DUOTYPE_ABLATION
        return path.n>=4?semanticBonus(path):0;
#else
        // Four slots of zero padding, up to four context characters, then
        // the candidate and four more zeros. Prefix positions are scored too.
        uint16_t input[MAXOUT+12]={};
        const int count=before.chinese?(before.size<4?before.size:4):0;
        for(int i=0;i<count;i++)input[8-count+i]=ids[before.text[before.size-count+i]];
        for(int i=0;i<path.n;i++)input[8+i]=ids[path.text[i]];
        int total=0;
        for(int i=-count;i<path.n;i++)total+=predict(input+8+i);
        if(path.n<4&&count){
            // Compare with the same standalone word. This isolates support
            // from the preceding clause instead of preferring a rare collocation.
            for(int i=4;i<8;i++)input[i]=0;
            for(int i=0;i<path.n;i++)total-=predict(input+8+i);
        }
        return total+(path.n>=4?semanticBonus(path):0);
#endif
    }
    void rerank(Beam& b,const Window& context)const{
        if(b.size<2)return;
        const int n=b.best[0].n;
        if(n<2||(!context.chinese&&n<4))return;
        // Keep the confidence threshold, English protection and syllable
        // segmentation of the original best path. Only rank alternatives.
        int slots[OPTIONS],cost[OPTIONS],count=0;
        const int window=n<4?1500:2400;
        for(int i=0;i<b.size&&b.best[i].cost<=b.best[0].cost+window;i++)
            if(b.best[i].n==n)slots[count++]=i;
        if(count<2)return;
        for(int i=0;i<count;i++){
            Path cand=b.best[slots[i]];
            int adjusted=cand.cost*256-score(context,cand)*(n<4?85:95);
            int k=i;
            while(k>0&&cost[k-1]>adjusted){
                cost[k]=cost[k-1];b.best[slots[k]]=b.best[slots[k-1]];--k;
            }
            cost[k]=adjusted;b.best[slots[k]]=cand;
        }
    }
};
struct Topic {const wchar_t *key,*word,*cues;};
static const Topic topics[]={
#include "../build/topics.inc"
    {nullptr,nullptr,nullptr}
};
static const Topic* firstTopic(const wchar_t* key){
    size_t lo=0,hi=sizeof(topics)/sizeof(topics[0])-1;
    while(lo<hi){size_t m=(lo+hi)/2;if(wcscmp(topics[m].key,key)<0)lo=m+1;else hi=m;}
    return topics+lo;
}
static bool topicKey(const wchar_t* key){
    const Topic* first=firstTopic(key);
    return first->key&&!wcscmp(first->key,key);
}
static const wchar_t* topicalChoice(const wchar_t* key,const Window& ctx){
    if(!ctx.chinese)return nullptr;
    const wchar_t* choice=nullptr;int best=0;
    for(const Topic* row=firstTopic(key);row->key&&!wcscmp(row->key,key);row++){
        const wchar_t* s=row->cues;
        int support=0;
        while(*s){
            const wchar_t* end=wcschr(s,' ');int n=end?(int)(end-s):(int)wcslen(s);
            if(n>=2)for(int gap=0;gap<=14&&gap+n<=ctx.size;gap++){
                if(!wmemcmp(ctx.text+ctx.size-gap-n,s,n)){
                    support+=35+n*7-2*gap;break;
                }
            }
            if(!end)break;
            s=end+1;
        }
        if(support>best){choice=row->word;best=support;}
        else if(support==best)choice=nullptr;
    }
    return choice;
}
