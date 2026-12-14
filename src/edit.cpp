#include "engine.h"
#include <wchar.h>
struct State {
    wchar_t typed[MAXKEY+1],memoryKey[MAXKEY+1],inserted[MAXOUT+2];
    Choices choices;
    int count,index;
    wchar_t punctuation;
    Entry prior;
    ScopeEdit scope;
    bool learning;
};
extern "C" __declspec(dllexport) int StateBytes(){return sizeof(State);}
static wchar_t formatMark(wchar_t mark,int memory){
    if(!mark||mark==0xffff)return 0;
    if(memory&&(Preference(L"Code",0)||Preference(L"Punctuation",0)==2)){
        const wchar_t* src=L"，。！？；：";const wchar_t* p=wcschr(src,mark);
        if(p)return L",.!?;:"[p-src];
    }
    return mark;
}
static bool latinWordSpace(const wchar_t* s,int start){
    if(start<2||s[start-1]!=' ')return false;
    wchar_t c=s[start-2];
    return (c>='a'&&c<='z')||(c>='A'&&c<='Z');
}
static bool unfinished(const wchar_t* value){
    int len=(int)wcslen(value);
    return len>1&&value[0]>=0x3400&&value[len-1]>='a'&&value[len-1]<='z';
}
extern "C" __declspec(dllexport) int ListChoices(const wchar_t* before,wchar_t* flatOut,int useMemory,int force){
    if(!before||!flatOut)return 0;
    int start;
    if(!extract(before,(int)wcslen(before),start,useMemory))return 0;
    Choices list={};
    int count=ContextLookup(before,start,force,&list,useMemory);
    memcpy(flatOut,&list,sizeof(list));return count;
}
extern "C" __declspec(dllexport) int PlanChoice(const State* old,State* next,const wchar_t* before,int index,wchar_t* text,int useMemory){
    if(!old||!next||!before||!text||index<0||index>=OPTIONS)return 0;
    ZeroMemory(next,sizeof(State));
    int start,len=(int)wcslen(before);
    if(!extract(before,len,start,useMemory))return 0;
    wcscpy(next->typed,before+start);
    wcscpy(next->memoryKey,next->typed);
    next->count=ContextLookup(before,start,0,&next->choices,useMemory);
    if(!next->count)next->count=ContextLookup(before,start,1,&next->choices,useMemory);
    if(index>=next->count)return 0;
    next->learning=useMemory&&!Preference(L"Paused",0)&&!unfinished(next->choices.text[index]);
    if(next->learning){
        ReadEntry(next->typed,next->prior);
        if(next->prior.kind!='P'&&wcslen(next->choices.text[index])<=24)
            PrepareScope(before,start,next->scope);
    }
    next->index=index;
    wcscpy(next->inserted,next->choices.text[index]);
    wcscpy(text,next->inserted);
    return len-start;
}
extern "C" __declspec(dllexport) int PlanEdit(const State* old,State* next,const wchar_t* before,int key,int shift,wchar_t* text,int useMemory){
    ZeroMemory(next,sizeof(State));
    int len=(int)wcslen(before);
    int previous=(int)wcslen(old->inserted);
    if(previous>0 && key==VK_BACK && !shift && len>=previous && !wcscmp(before+len-previous,old->inserted)){
        wcscpy(text,old->typed);return previous;
    }
    int start;
    wchar_t punctuation=mark(key,shift!=0);
    if(punctuation==0xffff&&((key!=VK_F8&&key!=VK_F9)||shift))return 0;
    bool token=extract(before,len,start,useMemory);
    if(useMemory&&Preference(L"English",0))return 0;
    bool code=useMemory&&Preference(L"Code",0);
    int style=useMemory?Preference(L"Punctuation",0):0;
    bool append=punctuation&&punctuation!=0xffff&&len&&!code&&style!=2&&
        (style==1||(before[len-1]>=0x3400&&before[len-1]<=0x9fff))&&
        !(before[len-1]>=0xd800&&before[len-1]<=0xdfff)&&before[len-1]>=32;
    if(!token&&!append)return 0;
    if(token){
    wcscpy(next->typed,before+start);
    if(key==VK_F9){
        if(!useMemory||!CompleteWord(next->typed,next->memoryKey,next->choices.text[0]))return 0;
        next->count=1;
    }else{
        wcscpy(next->memoryKey,next->typed);
        next->count=ContextLookup(before,start,key==VK_F8,&next->choices,useMemory);
    }
    }
    if(!next->count){
        if(token&&key==VK_SPACE&&!shift&&!code&&start>0&&len-start<=40&&
            before[start-1]>=0x3400&&before[start-1]<=0x9fff&&isEnglishKey(before+start)){
            next->inserted[0]=L' ';wcscpy(next->inserted+1,next->typed);
            wcscat(next->inserted,L" ");wcscpy(text,next->inserted);
            return len-start;
        }
        if(!append)return 0;
        ZeroMemory(next,sizeof(State));
        next->typed[0]=before[len-1];next->inserted[0]=before[len-1];next->inserted[1]=punctuation;
        wcscpy(text,next->inserted);return 1;
    }
    next->learning=useMemory&&!Preference(L"Paused",0)&&!unfinished(next->choices.text[0]);
    if(next->learning)ReadEntry(next->memoryKey,next->prior);
    next->punctuation=formatMark(punctuation,useMemory);
    if(key==VK_SPACE&&!code&&latinWordSpace(before,start))next->punctuation=' ';
    wcscpy(next->inserted,next->choices.text[0]);
    int n=(int)wcslen(next->inserted);
    next->inserted[n]=next->punctuation;
    next->inserted[n+1]=0;
    wcscpy(text,next->inserted);
    return len-start;
}
extern "C" __declspec(dllexport) void CommitEdit(const State* old,const State* next,int key){
    if(key==VK_BACK&&old->count&&old->learning){
        const wchar_t* word=old->choices.text[old->index];
        SaveScope(old->memoryKey,word,old->scope,true);
        UndoChoice(old->memoryKey,word,old->prior);
    }
    if(next->count&&next->learning){
        const wchar_t* word=next->choices.text[next->index];
        bool globalChoice=key==VK_F8&&!next->scope.token;
        if(globalChoice||next->prior.kind!='C'||!wcscmp(next->prior.value,word))
            Learn(next->memoryKey,word,1,globalChoice);
        if(key==VK_F8)SaveScope(next->memoryKey,word,next->scope,false);
    }
}
