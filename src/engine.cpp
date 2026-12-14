#include "engine.h"
#include <stdint.h>
#include <wchar.h>
#include <string.h>
#include <stdlib.h>
extern "C" const unsigned char vocabulary[];
typedef const unsigned char* Bytes;
static int u16(Bytes p){return p[0]+(p[1]<<8);}
static unsigned u32(Bytes p){return u16(p)+((unsigned)u16(p+2)<<16);}
static const wchar_t* root=L"Software\\DuoType\\Phrases";
int Preference(const wchar_t* name,int fallback){
    DWORD flag=0,sz=sizeof(flag);
    return RegGetValueW(HKEY_CURRENT_USER,L"Software\\DuoType",name,RRF_RT_REG_DWORD,NULL,&flag,&sz)==ERROR_SUCCESS?(int)flag:fallback;
}
static bool validKey(const wchar_t* k){
    if(!k || !*k)return false;
    int i=0;
    for(;k[i];i++)if(k[i]<'a'||k[i]>'z'||i>=MAXKEY)return false;
    return true;
}
static bool han(const wchar_t* w){
    int i=0;
    for(;w[i];i++)if(i>=80||w[i]<32||w[i]==127||w[i]=='|'||
        (w[i]>126&&!(w[i]>=0x3400&&w[i]<=0x9fff)&&!wcschr(L"！？：，。、；…（）“”【】《》—·",w[i])))return false;
    return i!=0;
}
static bool parse(const wchar_t *s,Entry& e){
    wchar_t* p=NULL;
    long n=wcstol(s,&p,10);
    if(n<0||n>1000000||!p||p[0]!=L'|'||(p[1]!='A'&&p[1]!='P'&&p[1]!='C')||p[2]!='|'||!han(p+3))return false;
    e.count=(int)n;e.kind=p[1];wcscpy(e.value,p+3);return true;
}
static bool recall(HKEY db,const wchar_t* key,Entry& e){
    wchar_t buf[128]={};DWORD bytes=sizeof(buf);
    return db&&RegGetValueW(db,NULL,key,RRF_RT_REG_SZ,NULL,buf,&bytes)==ERROR_SUCCESS&&parse(buf,e);
}
static bool paused(){
    DWORD flag=0,size=sizeof(flag);
    return RegGetValueW(HKEY_CURRENT_USER,L"Software\\DuoType",L"Paused",RRF_RT_REG_DWORD,NULL,&flag,&size)==ERROR_SUCCESS&&flag;
}
bool ReadEntry(const wchar_t* key,Entry& entry){
    HKEY db;
    if(RegOpenKeyExW(HKEY_CURRENT_USER,root,0,KEY_QUERY_VALUE,&db)!=0)return false;
    bool found=recall(db,key,entry);
    RegCloseKey(db);return found;
}
void UndoChoice(const wchar_t* key,const wchar_t* value,const Entry& prior){
    if(!prior.kind||!wcscmp(value,prior.value)){Learn(key,value,-1,0);return;}
    if(paused()||!validKey(key)||!han(value)||!han(prior.value))return;
    HKEY db;
    if(RegOpenKeyExW(HKEY_CURRENT_USER,root,0,KEY_QUERY_VALUE|KEY_SET_VALUE,&db))return;
    Entry now={};
    if(recall(db,key,now)&&now.count==1&&now.kind!='P'&&!wcscmp(now.value,value)){
        wchar_t buf[128];
        int n=swprintf(buf,128,L"%d|%lc|%ls",prior.count,prior.kind,prior.value);
        if(n>0)RegSetValueExW(db,key,0,REG_SZ,(BYTE*)buf,(n+1)*sizeof(wchar_t));
    }
    RegCloseKey(db);
}
void Learn(const wchar_t* key,const wchar_t* value,int amount,int explicitChoice){
    if(!validKey(key)||!han(value)||paused()||amount < -1||amount > 1)return;
    HKEY db;
    if(RegCreateKeyExW(HKEY_CURRENT_USER,root,0,NULL,0,KEY_QUERY_VALUE|KEY_SET_VALUE,NULL,&db,NULL)!=0)return;
    Entry old={};
    bool exists=recall(db,key,old);
    if((!exists || old.kind!='P') && (wcslen(key)>40||wcslen(value)>24)){RegCloseKey(db);return;}
    if(exists && old.kind=='P' && wcscmp(old.value,value)!=0){RegCloseKey(db);return;}
    bool same=exists&&wcscmp(value,old.value)==0;
    if(amount<0&&!same){RegCloseKey(db);return;}
    int count=(same?old.count:0)+amount;
    if(count>999999)count=999999;
    if(!exists){
        DWORD entries=0;
        RegQueryInfoKeyW(db,NULL,NULL,NULL,NULL,NULL,NULL,&entries,NULL,NULL,NULL,NULL);
        if(entries>=5000 || amount<=0){RegCloseKey(db);return;}
    }
    if(count<1&&old.kind!='P')RegDeleteValueW(db,key);
    else {
        wchar_t buf[128];
        wchar_t kind=old.kind=='P'?'P':(explicitChoice||(same&&old.kind=='C')?'C':'A');
        int n=swprintf(buf,128,L"%d|%lc|%ls",count<0?0:count,kind,value);
        if(n>0)RegSetValueExW(db,key,0,REG_SZ,(BYTE*)buf,(n+1)*sizeof(wchar_t));
    }
    RegCloseKey(db);
}
int CompleteWord(const wchar_t* prefix,wchar_t* key,wchar_t* value){
    if(!validKey(prefix)||wcslen(prefix)<2)return 0;
    HKEY db;if(RegOpenKeyExW(HKEY_CURRENT_USER,root,0,KEY_QUERY_VALUE,&db))return 0;
    int score=0;
    for(DWORD i=0;i<5500;i++){
        wchar_t k[MAXKEY+1]={},v[128]={};DWORD len=MAXKEY+1,sz=sizeof(v)-2,t;
        LONG r=RegEnumValueW(db,i,k,&len,NULL,&t,(BYTE*)v,&sz);
        if(r==ERROR_NO_MORE_ITEMS)break;
        if(r!=0||t!=REG_SZ||len<=wcslen(prefix)||wcsncmp(k,prefix,wcslen(prefix))||!validKey(k))continue;
        Entry e={};if(!parse(v,e))continue;
        int rank=e.count+(e.kind=='P'?2:0)+(wcschr(e.value,' ')?2:0);
        if(rank>=2 && rank>score){score=rank;wcscpy(key,k);wcscpy(value,e.value);}
    }
    RegCloseKey(db);return score;
}
#include "slang.h"
static Bytes findKey(const char* key){
    unsigned a=0,b=u32(vocabulary);
    Bytes offsets=vocabulary+8,payload=offsets+4*(b+1);
    while(a<b){
        unsigned mid=(a+b)/2;
        Bytes p=payload+u32(offsets+4*mid);
        int c=strcmp(key,(const char*)p);
        if(!c)return p+strlen(key)+1;
        if(c<0)b=mid;else a=mid+1;
    }
    return NULL;
}
static int pairCost(unsigned key,int base){
    unsigned a=0,b=u32(vocabulary+4),n=u32(vocabulary);
    Bytes pairs=vocabulary+8+4*(n+1)+u32(vocabulary+8+4*n);
    while(a<b){
        unsigned mid=(a+b)/2;
        Bytes p=pairs+6*mid;
        unsigned k=u32(p);
        if(k==key)return (u16(p+4)-base)*3/4;
        if(key<k)b=mid;else a=mid+1;
    }
    return 310;
}
bool isEnglishKey(const wchar_t* key){
    if(!validKey(key))return false;
    char ascii[MAXKEY+1]={};
    for(int i=0;key[i];i++)ascii[i]=(char)key[i];
    Bytes full=findKey(ascii);
    return full&&full[1];
}
struct Path {
    int cost;
    wchar_t text[MAXOUT];
    int n;
};
struct Beam {
    int size;
    Path best[OPTIONS];
    void offer(const Path& prev,const wchar_t* word,int len,int cost){
        if(prev.n+len>=MAXOUT || (size==OPTIONS && best[OPTIONS-1].cost<=cost))return;
        wchar_t tmp[MAXOUT];wmemcpy(tmp,prev.text,prev.n);wmemcpy(tmp+prev.n,word,len);tmp[prev.n+len]=0;
        for(int i=0;i<size;i++)if(!wcscmp(tmp,best[i].text)){
            if(best[i].cost<=cost)return;
            for(int j=i+1;j<size;j++)best[j-1]=best[j];
            size--;break;
        }
        int pos=size<OPTIONS?size++:OPTIONS-1;
        while(pos>0&&best[pos-1].cost>cost){best[pos]=best[pos-1];pos--;}
        best[pos].cost=cost;best[pos].n=prev.n+len;wcscpy(best[pos].text,tmp);
    }
};
#include "local-lm.h"
static int exact(const wchar_t* key,int force,Choices* out,int useMemory,const Window* prior=nullptr){
    if(!out||!validKey(key))return 0;
    int len=(int)wcslen(key);
    char ascii[MAXKEY+1]={};
    for(int i=0;i<len;i++)ascii[i]=(char)key[i];
    HKEY db=NULL;
    if(useMemory)RegOpenKeyExW(HKEY_CURRENT_USER,root,0,KEY_QUERY_VALUE,&db);
    Entry saved={};bool known=recall(db,key,saved)&&!localOnly(key,saved);
    Bytes full=findKey(ascii);
    if(!force&&(!known||(saved.kind=='A'&&saved.count<2)) &&
       ((full&&full[1])||len<2||(!strcmp(ascii,"you")))){
        if(db)RegCloseKey(db);return 0;
    }
    Beam* beams=(Beam*)HeapAlloc(GetProcessHeap(),HEAP_ZERO_MEMORY,sizeof(Beam)*(len+1));
    if(!beams){if(db)RegCloseKey(db);return 0;}
    beams[0].size=1;
    for(int i=0;i<len;i++){
        Beam& from=beams[i];if(!from.size)continue;
        for(int end=i+1;end<=len&&end-i<=30;end++){
            char hold=ascii[end];ascii[end]=0;
            Bytes p=findKey(ascii+i);
            ascii[end]=hold;
            if(!p||!*p)continue;
            int count=*p;p+=2;
            Entry local={};
            bool learned=false;
            if(db && end-i>=3 && (i||end<len)){
                wchar_t syllables[32]={};wmemcpy(syllables,key+i,end-i);
                learned=recall(db,syllables,local)&&(local.count>=2||local.kind!='A')&&!localOnly(syllables,local);
            }
            for(int c=0;c<count;c++){
                int n=p[0],cost=u16(p+1),base=u16(p+3);
                wchar_t word[12]={};memcpy(word,p+5,n*2);p+=5+2*n;
                if(learned&&!wcscmp(local.value,word)){
                    int bonus=(local.kind=='A'?170:750)+65*(local.count>10?10:local.count);
                    cost-=bonus;
                }
                Beam& next=beams[end];
                for(int j=0;j<from.size;j++){
                    Path& a=from.best[j];
                    int v=a.cost+cost;
                    if(a.n){
                        int delta=pairCost(((unsigned)a.text[a.n-1]<<16)|word[0],base);
                        if(n>1)delta=delta/3;
                        if(delta< -1000)delta=-1000;
                        v+=delta;
                    }
                    next.offer(a,word,n,v);
                }
            }
        }
    }
    if(db)RegCloseKey(db);
    Beam& last=beams[len];
    int n=0;
    if(known)wcscpy(out->text[n++],saved.value);
    // Keep a completed phrase visible while the next syllable consists of
    // just an initial. Never silently drop the trailing keystrokes.
    if(!known&&!force&&!last.size&&len>=10){
        int tail=wcschr(L"bpmfdtnlgkhjqxrzcsyw",key[len-1])?1:0;
        if(key[len-1]=='h'&&wcschr(L"zcs",key[len-2]))tail=2;
        const Beam& completed=beams[len-tail];
        if(tail&&completed.size&&completed.best[0].n>=3&&completed.best[0].cost<completed.best[0].n*2200){
            for(int i=0;i<completed.size;i++){
                if(completed.best[i].n+tail>=MAXOUT)continue;
                wcscpy(out->text[n],completed.best[i].text);wcscat(out->text[n++],key+len-tail);
            }
        }
    }
    bool confident=last.size&&(last.best[0].cost < last.best[0].n*2200+180);
    if(prior&&confident&&!known)LocalLM{}.rerank(last,*prior);
    if(force||known||confident)for(int j=0;j<last.size&&n<OPTIONS;j++){
        if(!known||wcscmp(saved.value,last.best[j].text))wcscpy(out->text[n++],last.best[j].text);
    }
    HeapFree(GetProcessHeap(),0,beams);return n;
}
static const wchar_t frequent[]=
#include "frequent.h"
;
static int difference(const wchar_t* a,int n,const wchar_t* b,int m){
    int i=0;while(i<n&&i<m&&a[i]==b[i])i++;
    if(n==m){
        if(i==n)return 0;
        if(i+1<n&&a[i]==b[i+1]&&a[i+1]==b[i]&&!wmemcmp(a+i+2,b+i+2,n-i-2))return 5;
        return !wmemcmp(a+i+1,b+i+1,n-i-1)?2:0;
    }
    if(n>m){
        if(wmemcmp(a+i+1,b+i,m-i))return 0;
        return i>0&&a[i]==a[i-1]?10:3;
    }
    return !wmemcmp(a+i,b+i+1,n-i)?3:0;
}
static int corrected(const wchar_t* key,int force,Choices* out,int useMemory,const Window* prior=nullptr){
    if(!out||!validKey(key))return 0;
    int n=exact(key,force,out,useMemory,prior),len=(int)wcslen(key);
    if(n>0&&len>=10&&scopeLatin(out->text[0][wcslen(out->text[0])-1]))return n;
    if(len<4||force||(useMemory&&!Preference(L"Correct",1)))return n;
    char raw[MAXKEY+1]={};for(int i=0;i<len;i++)raw[i]=(char)key[i];
    Bytes full=findKey(raw);
    if(full&&(full[1]||(*full&&n)))return n;
    if(useMemory&&n){
        HKEY db;Entry e={};
        if(RegOpenKeyExW(HKEY_CURRENT_USER,root,0,KEY_QUERY_VALUE,&db)==0){
            bool found=recall(db,key,e);RegCloseKey(db);if(found)return n;
        }
    }
    int bestScore=0,attempts=0;
    Choices best={};int count=0;
    for(const wchar_t* p=frequent;*p;){
        const wchar_t* space=wcschr(p,' ');
        int m=space?(int)(space-p):(int)wcslen(p);
        if(m==len&&!wmemcmp(p,key,m))return n;
        for(int size=m-1;size<=m+1;size++){
            if(len-size+m>MAXKEY)continue;
            for(int start=0;start+size<=len;start++){
                if((start==1||start+size==len-1)&&size!=len)continue;
                int d=difference(key+start,size,p,m);
                if(!d||(n&&(d<5||size!=len)))continue;
                int score=(size==len?100:0)+m*4+d;
                if(score<=bestScore||attempts>=24)continue;
                wchar_t fixed[MAXKEY+1]={};wmemcpy(fixed,key,start);wmemcpy(fixed+start,p,m);
                wcscpy(fixed+start+m,key+start+size);
                Choices temp={};int t=exact(fixed,0,&temp,useMemory);attempts++;
                if(t){best=temp;bestScore=score;count=t;}
            }
        }
        if(!space)break;p=space+1;
    }
    if(!count)return n;
    bool duplicate=false;
    for(int j=0;n&&j<count;j++)if(!wcscmp(best.text[j],out->text[0]))duplicate=true;
    if(n&&!duplicate){
        for(int i=OPTIONS-1;i>1;i--)wcscpy(best.text[i],best.text[i-1]);
        wcscpy(best.text[1],out->text[0]);if(count<OPTIONS)count++;
    }
    *out=best;return count;
}
#include "context.h"
// Recognize a run of dictionary English followed by complete pinyin without a
// space. All preview, replacement and undo paths use the same suffix boundary.
static int mixedBoundary(const wchar_t* input,int n,int memory){
    if(n<6||n>MAXKEY||(memory&&(Preference(L"Code",0)||Preference(L"English",0))))return 0;
    char token[MAXKEY+1]={};
    for(int i=0;i<n;i++)token[i]=(char)(input[i]>='A'&&input[i]<='Z'?input[i]+32:input[i]);
    Bytes whole=findKey(token);
    if(whole&&(*whole||whole[1]))return 0;
    Entry saved={};
    if(memory&&n<=40&&ReadEntry(input,saved)&&saved.kind=='P')return 0;
    auto part=[&](int a,int b){
        char hold=token[b];token[b]=0;
        Bytes p=findKey(token+a);token[b]=hold;return p;
    };
    // A complete ordinary pinyin sentence takes precedence. Use full syllables
    // and exclude abbreviation groups from this pass.
    int pieces[MAXKEY+1]={};
    for(int i=n-1;i>=0;i--){
        if(input[i]<'a'||input[i]>'z')break;
        for(int j=i+1;j<=n&&j<=i+6;j++){
            if(j<n&&!pieces[j])continue;
            Bytes p=part(i,j);
            if(p&&*p&&p[2]==1){pieces[i]=1+pieces[j];break;}
        }
    }
    // Require a real leading word. A web dictionary also contains short
    // strings (ss, pl, ix...) which are not evidence of English by themselves.
    static const char* leads=" app api add let now ask can see set get try fix do ";
    static const char* abbreviations=" bug log pdf doc sql git web zip url ppt mac ios vpn cpu gpu usb ";
    static const char* joins=" i a am is in me my we us an to it do for you the ";
    auto contains=[&](const char* list,int i,int j){
        char pattern[26]={' '};memcpy(pattern+1,token+i,j-i);pattern[j-i+1]=' ';
        return strstr(list,pattern)!=nullptr;
    };
    int english[MAXKEY+1]={1};
    int best=0,score=0;
    for(int i=0;i+4<=n;i++){
        if(!english[i])continue;
        if(i>=2&&pieces[i]>=2&&(!pieces[0]||i>=4)){
            Bytes suffix=findKey(token+i);
            Bytes prefix=part(0,i),extended=part(0,i+1);
            if((!suffix||!suffix[1])&&(!prefix||!*prefix)&&
               !(pieces[0]&&extended&&*extended&&extended[2]>=2)){
                // Prefer complete English runs ("tell me"), but compare
                // Chinese phrase costs for close calls like work(s) + (s)houji.
                int value=i*128;
                if(suffix&&*suffix&&suffix[2]>=2&&u16(suffix+3)<3072)
                    value+=3072-u16(suffix+3);
                if(!best||value>score){score=value;best=i;}
            }
        }
        for(int j=i+1;j<=i+22&&j<=n;j++){
            Bytes p=part(i,j);
            if((j-i>=4&&p&&p[1]&&!*p)||contains(leads,i,j)||(i&&contains(joins,i,j))||(!i&&contains(abbreviations,i,j))){
                // A shared word such as "can" can lead an English sequence,
                // but a complete pinyin prefix cannot itself end that sequence.
                if(!english[j]||english[j]>english[i]+1)english[j]=english[i]+1;
            }
        }
    }
    if(best&&english[n]){
        // Do not split a run of complete English words unless the remainder
        // is also an unambiguous multi-character phrase.
        Bytes rest=findKey(token+best);if(!rest||!*rest||rest[2]<2)return 0;
    }
    return best;
}
bool extract(const wchar_t* s,int len,int& start,int useMemory){
    start=len;
    while(start>0&&latin(s[start-1]))start--;
    if(start==len||len-start>MAXKEY)return false;
    if(start){
        wchar_t c=s[start-1];
        if(!isChinese(c)&&!wcschr(L" \t\r\n，。？！；：、“”‘’（）【】—,;!?([\"",c))return false;
    }
    start+=mixedBoundary(s+start,len-start,useMemory);
    return validKey(s+start);
}
wchar_t mark(int key,bool shift){
    if(!shift)switch(key){
        case VK_SPACE:return 0;
        case VK_OEM_COMMA:return L'，';
        case VK_OEM_PERIOD:return L'。';
        case VK_OEM_1:return L'；';
    }
    if(shift)switch(key){
        case '1':return L'！';
        case VK_OEM_2:return L'？';
        case VK_OEM_1:return L'：';
    }
    return 0xffff;
}

