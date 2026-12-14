#pragma once
struct Ranked {
    Choices* list;
    int count;
    void append(const wchar_t* s){
        if(!s||!*s||count>=OPTIONS||wcslen(s)>=MAXOUT)return;
        for(int i=0;i<count;i++)if(!wcscmp(list->text[i],s))return;
        wcscpy(list->text[count++],s);
    }
    void take(const Choices& source,int n){
        for(int i=0;i<n&&count<OPTIONS;i++)append(source.text[i]);
    }
};
static bool latin(wchar_t c){return (c>=L'a'&&c<=L'z')||(c>=L'A'&&c<=L'Z');}
static bool isChinese(wchar_t c){return c>=0x3400&&c<=0x9fff;}
static int group(const char* key,char prefix,Choices& out,int limit=OPTIONS,int* firstCost=nullptr){
    if(strlen(key)>30)return 0;
    char k[34]={prefix};strcpy(k+(prefix?1:0),key);
    Bytes p=findKey(k);
    if(!p||!*p)return 0;
    int total=(int)*p;p+=2;
    if(firstCost)*firstCost=u16(p+1);
    int n=0;
    for(int i=0;i<total&&n<limit&&n<OPTIONS;i++){
        int size=p[0];
        if(size>0&&size<MAXOUT){
            memcpy(out.text[n],p+5,2*size);
            out.text[n++][size]=0;
        }
        p+=5+size*2;
    }
    return n;
}
static void person(const char* ascii,Ranked& rank){
    int len=(int)strlen(ascii);
    if(len>21)return;
    Choices families={},given={},endings={};
    for(int split=len<10?len:10;split>0;split--){
        char surname[12]={};memcpy(surname,ascii,split);
        int s=group(surname,'#',families,5);
        if(!s)continue;
        if(split==len){rank.take(families,s);continue;}
        for(int middle=split+6<len?split+6:len;middle>split;middle--){
            char first[8]={};memcpy(first,ascii+split,middle-split);
            int n=group(first,'%',given,8);
            if(!n)n=group(first,0,given,3);
            if(!n)continue;
            int b=1;
            if(middle<len){
                b=group(ascii+middle,'%',endings,6);
                if(!b)b=group(ascii+middle,0,endings,3);
                if(!b)continue;
            }
            for(int i=0;i<s;i++)for(int j=0;j<n;j++)for(int l=0;l<b;l++){
                if(wcslen(given.text[j])!=1||(middle<len&&wcslen(endings.text[l])!=1))continue;
                wchar_t word[10]={};wcscpy(word,families.text[i]);wcscat(word,given.text[j]);
                if(middle<len)wcscat(word,endings.text[l]);
                rank.append(word);
                if(rank.count>=18)return;
            }
        }
    }
    int n=group(ascii,'%',given);
    rank.take(given,n);
}
static void downloaded(const wchar_t* key,Ranked& rank){
    int slot=Preference(L"HotSlot",0);if(slot!=1&&slot!=2)return;
    wchar_t data[160]={};DWORD sz=sizeof(data);
    const wchar_t* location=slot==1?L"Software\\DuoType\\HotA":L"Software\\DuoType\\HotB";
    if(RegGetValueW(HKEY_CURRENT_USER,location,key,RRF_RT_REG_SZ,NULL,data,&sz)!=ERROR_SUCCESS)return;
    for(wchar_t* p=data;*p;){
        wchar_t* space=wcschr(p,L' ');if(space)*space=0;
        bool ok=wcslen(p)>=2&&wcslen(p)<=14;
        for(wchar_t* q=p;*q;q++)if(!isChinese(*q))ok=false;
        if(ok)rank.append(p);
        if(!space)break;
        p=space+1;
    }
}
static bool codeContext(const wchar_t* text,int start,const char* ascii){
    const char* words=" auto await bool break byte case catch char class const continue data def delete do double else enum export false final finally float for from function goto if import in int interface is lambda let long map namespace new null none of private public protected raise return self short signed static string struct super switch template this throw true try type typeof unsigned use var virtual void while with yield print require model node json file name time day min max sum len log math sin cos tan data git main test get put set read run begin end then go echo path key value index id app url http https www api input output text list dict object open close next count size number error result token code ";
    char pattern[MAXKEY+3]={' '};strcpy(pattern+1,ascii);strcat(pattern," ");
    if(strstr(words,pattern))return true;
    for(int i=start-1;i>=0&&text[i]!=L'\n'&&text[i]!=L'\r';i--){
        if(wcschr(L"{}[]();_<>=$@\\/",text[i])||text[i]==96)return true;
    }
    return false;
}
// Bounded edit distance. An adjacent swap (gn instead of ng) costs one edit.
static bool withinTwo(const wchar_t* typed,int n,const wchar_t* word,int m){
    if(n>18||m>18||abs(n-m)>2||*typed!=*word)return false;
    int dp[19][19]={};
    for(int j=0;j<=m;j++)dp[0][j]=j;
    for(int i=1;i<=n;i++){
        dp[i][0]=i;int least=3;
        for(int j=1;j<=m;j++){
            int d=dp[i-1][j-1]+(typed[i-1]!=word[j-1]);
            if(dp[i-1][j]+1<d)d=dp[i-1][j]+1;
            if(dp[i][j-1]+1<d)d=dp[i][j-1]+1;
            if(i>=2&&j>=2&&typed[i-1]==word[j-2]&&typed[i-2]==word[j-1]&&dp[i-2][j-2]+1<d)
                d=dp[i-2][j-2]+1;
            dp[i][j]=d;if(d<least)least=d;
        }
        if(least>2)return false;
    }
    return dp[n][m]<=2;
}
static int multiRepair(const wchar_t* key,Choices* out,int useMemory){
    // Match two or more frequent words with up to two separate typing errors.
    int len=(int)wcslen(key);
    if(len>=7&&len<=18){
        for(const wchar_t* p=frequent;*p;){
            const wchar_t* space=wcschr(p,' ');int m=space?(int)(space-p):(int)wcslen(p);
            if(m>=7&&withinTwo(key,len,p,m)){
                wchar_t word[19]={};wmemcpy(word,p,m);
                int n=exact(word,0,out,useMemory);if(n)return n;
            }
            if(!space)break;
            p=space+1;
        }
    }
    if(len<8||len>64)return 0;
    struct Fix{int d;wchar_t text[72];} best[65]={};
    for(int i=1;i<=len;i++)best[i].d=3;
    for(int i=0;i<len;i++){
        if(best[i].d>2)continue;
        for(const wchar_t* p=frequent;*p;){
            const wchar_t* space=wcschr(p,' ');int count=space?(int)(space-p):(int)wcslen(p);
            for(int span=count-1;span<=count+1&&i+span<=len;span++){
                bool match=span==count&&!wmemcmp(p,key+i,count);
                int d=best[i].d+(match?0:1);
                if(d>2||d>=best[i+span].d||(!match&&!difference(key+i,span,p,count)))continue;
                Fix& next=best[i+span];next.d=d;wcscpy(next.text,best[i].text);
                int off=(int)wcslen(next.text);wmemcpy(next.text+off,p,count);next.text[off+count]=0;
            }
            if(!space)break;
            p=space+1;
        }
    }
    if(best[len].d<1||best[len].d>2)return 0;
    return exact(best[len].text,0,out,useMemory);
}
static int lookupToken(const wchar_t* before,int start,int force,Choices* out,int useMemory){
    const wchar_t* key=before+start;
    if(!out||!validKey(key))return 0;
    bool names=useMemory&&Preference(L"Names",0);
    bool code=useMemory&&Preference(L"Code",0);
    if(!force&&useMemory&&Preference(L"English",0))return 0;
    int len=(int)wcslen(key);
    char ascii[MAXKEY+1]={};for(int i=0;i<len;i++)ascii[i]=(char)key[i];
    Bytes match=findKey(ascii);
    bool english=(match&&match[1]);
    int pos=start;
    while(pos&&before[pos-1]==' ')pos--;
    bool priorHan=pos>0&&isChinese(before[pos-1]);
    bool priorLatin=pos>0&&latin(before[pos-1]);
    bool alias=!strcmp(ascii,"ms")||!strcmp(ascii,"nh")||!strcmp(ascii,"wsm")||!strcmp(ascii,"wzd");
    bool meal=priorHan&&!strcmp(ascii,"can")&&wcschr(L"早午晚",before[pos-1]);
    bool contextWord=priorHan&&(meal||!strcmp(ascii,"you")||!strcmp(ascii,"he")||!strcmp(ascii,"men")||!strcmp(ascii,"she")||!strcmp(ascii,"hen"));
    if(!force&&code&&(codeContext(before,start,ascii)||len<5))return 0;
    Entry learned={};bool recorded=useMemory&&ReadEntry(key,learned);
    bool saved=recorded&&!localOnly(key,learned);
    if(!force&&!names&&english&&!contextWord&&!alias&&(!saved||(learned.kind!='P'&&(priorLatin||learned.kind=='A'))))return 0;
    if(!force&&len<2&&!saved)return 0;
    Ranked rank={out,0};
    const Term* first=code?nullptr:termList(key);
    if(saved&&learned.kind=='P')rank.append(learned.value);
    Window context(before,start);
    DWORD token=context.token();
    ScopeTable preferences={};
    bool scoped=recorded&&!code&&fetchScope(key,preferences);
    if(scoped){
        for(const auto& row:preferences.rows)if(row.token&&row.token==token){rank.append(row.word);break;}
    }
    if(names)person(ascii,rank);
    if(first){
        int score=0;const wchar_t* best=nullptr;
        for(const Term* t=first;t->key&&!wcscmp(t->key,key);++t){
            int len=context.match(t->clues);
            if(len>score){best=t->value;score=len;}
        }
        rank.append(best);
    }
    if(saved)rank.append(learned.value);
    if(meal)rank.append(L"餐");
    if(scoped)rank.append(habitual(preferences));
    if(!code&&!names&&priorHan)rank.append(topicalChoice(key,context));
    if(first)for(const Term* t=first;t->key&&!wcscmp(t->key,key);++t)
        if(t->priority==2)rank.append(t->value);
    Choices basic={},initial={},fuzzy={},hot={};
    int b=0,a=0,f=0;
    if((!useMemory||Preference(L"Short",1))&&!code&&len>=2&&len<=9)
        a=group(ascii,'~',initial);
    if(alias&&a&&!force)rank.take(initial,a);
    int fuzzyCost=65535,literalCost=match&&*match?u16(match+3):65535;
    if(!code&&(!useMemory||Preference(L"Fuzzy",1)))f=group(ascii,'@',fuzzy,OPTIONS,&fuzzyCost);
    // Costs are negative log-frequency scaled by 256. Keep exact matches
    // first unless a multi-character fuzzy reading is much more common.
    if(!force&&f&&wcslen(fuzzy.text[0])>1&&fuzzyCost<2350&&fuzzyCost+640<literalCost)
        rank.append(fuzzy.text[0]);
    b=corrected(key,force||contextWord||names,&basic,useMemory,code||names||rank.count?nullptr:&context);
    if(!b&&!rank.count&&!a&&!force&&(!useMemory||Preference(L"Correct",1)))
        b=multiRepair(key,&basic,useMemory);
    Ranked supplemental={&hot,0};
    if(useMemory&&len>=4&&!english)downloaded(key,supplemental);
    if(b)rank.append(basic.text[0]);
    if(a&&!b&&!force)rank.append(initial.text[0]);
    if(first)for(const Term* t=first;t->key&&!wcscmp(t->key,key);++t)
        if(t->priority==1)rank.append(t->value);
    rank.take(hot,supplemental.count);
    if(b>1)rank.append(basic.text[1]);
    if(b>2)rank.append(basic.text[2]);
    if(first)for(const Term* t=first;t->key&&!wcscmp(t->key,key);++t)
        if(!t->priority)rank.append(t->value);
    if(useMemory&&!force&&!code&&len>=2&&len<=7&&!english&&!saved){
        wchar_t full[MAXKEY+1]={},phrase[MAXOUT]={};
        if(CompleteWord(key,full,phrase)&&wcschr(phrase,L' '))rank.append(phrase);
    }
    bool nasal=len>=3&&(!strcmp(ascii+len-2,"in")||!strcmp(ascii+len-3,"ing"));
    if(match&&*match>=4&&!nasal)rank.take(basic,b<9?b:9);
    if(f)rank.take(fuzzy,f<3?f:3);
    if(!b&&f)rank.take(fuzzy,f);
    rank.take(basic,b);rank.take(initial,a);rank.take(fuzzy,f);
    return rank.count;
}
int ContextLookup(const wchar_t* before,int start,int force,Choices* out,int useMemory){
    return lookupToken(before,start,force,out,useMemory);
}
int Lookup(const wchar_t* key,int force,Choices* out,int useMemory){
    return key?lookupToken(key,0,force,out,useMemory):0;
}
