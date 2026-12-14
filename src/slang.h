#pragma once
// Full-key lookups never modify the spelling-to-syllable lattice.
struct Term { const wchar_t* key; const wchar_t* value; int priority; const wchar_t* clues; };
static const Term terms[]={
#include "../build/slang.inc"
    {nullptr,nullptr,0,nullptr}
};
static const Term* termList(const wchar_t* key){
    size_t lo=0,hi=sizeof(terms)/sizeof(terms[0])-1;
    while(lo<hi){
        size_t mid=(lo+hi)/2;
        if(wcscmp(terms[mid].key,key)<0)lo=mid+1;else hi=mid;
    }
    return terms[lo].key&&!wcscmp(terms[lo].key,key)?terms+lo:nullptr;
}
static bool scopeHan(wchar_t c){return 0x3400<=c&&c<=0x9fff;}
static bool scopeLatin(wchar_t c){return (c>='A'&&c<='Z')||(c>='a'&&c<='z');}
struct Window {
    const wchar_t *text;
    int size;
    bool chinese;
    Window(const wchar_t* before,int cursor){
        while(cursor>0&&(before[cursor-1]==' '||before[cursor-1]=='\t'))--cursor;
        int pos=cursor;chinese=pos&&scopeHan(before[pos-1]);
        while(pos>0&&(chinese?scopeHan(before[pos-1]):scopeLatin(before[pos-1])))--pos;
        size=cursor-pos;text=before+pos;
    }
    int match(const wchar_t* clues)const{
        int best=0;
        for(const wchar_t* p=clues;*p;){
            const wchar_t* next=wcschr(p,' ');
            int len=next?(int)(next-p):(int)wcslen(p);
            if(len>best&&len<=size&&(chinese?!wcsncmp(p,text+size-len,len):
              len==size&&!_wcsnicmp(p,text,len)))best=len;
            if(!next)break;
            p=next+1;
        }
        return best;
    }
    // Store no preceding string. The local hash is a lookup key, not encryption.
    DWORD token()const{
        if(!size||(!chinese&&size>32))return 0;
        DWORD h=2166136261u;
        for(int i=(chinese&&size>2?size-2:0);i<size;i++){
            wchar_t c=text[i];if(c>='A'&&c<='Z')c+=32;
            h=(h^c)*16777619u;
        }
        return h?h:1;
    }
};
static const wchar_t *scopes=L"Software\\DuoType\\Contexts";
static bool fetchScope(const wchar_t* key,ScopeTable& table){
    DWORD size=sizeof(table);
    if(RegGetValueW(HKEY_CURRENT_USER,scopes,key,RRF_RT_REG_BINARY,NULL,&table,&size)!=ERROR_SUCCESS||size!=sizeof(table))return false;
    for(const auto& row:table.rows)if(row.token&&(row.word[24]||!han(row.word)||row.hits<1||row.hits>999999))return false;
    return true;
}
static bool topicKey(const wchar_t* key);
static bool localOnly(const wchar_t* key,const Entry& e){
    if(e.kind!='A')return false;
    if(termList(key)||topicKey(key))return true;
    DWORD bytes=0;
    return RegGetValueW(HKEY_CURRENT_USER,scopes,key,RRF_RT_REG_BINARY,NULL,nullptr,&bytes)==ERROR_SUCCESS&&bytes==sizeof(ScopeTable);
}
// A recurring choice can help in a new context. A single exceptional pick
// cannot change the default for every other phrase using this spelling.
static const wchar_t* habitual(const ScopeTable& table){
    DWORD best=2;const wchar_t* word=nullptr;
    for(const auto& row:table.rows){
        if(!row.token)break;
        DWORD total=0;
        for(const auto& other:table.rows)
            if(other.token&&!wcscmp(row.word,other.word))total+=other.hits;
        if(total>best){best=total;word=row.word;}
    }
    return word;
}
void PrepareScope(const wchar_t* before,int start,ScopeEdit& scope){
    if(start<1||wcslen(before+start)>40||paused())return;
    scope.token=Window(before,start).token();
    if(scope.token&&!fetchScope(before+start,scope.prior))scope.prior={};
}
void SaveScope(const wchar_t* key,const wchar_t* word,const ScopeEdit& scope,bool undo){
    if(!scope.token||!validKey(key)||wcslen(key)>40||!han(word)||wcslen(word)>24||paused())return;
    Entry current={};
    if(!undo&&(!ReadEntry(key,current)||current.kind==L'P'))return;
    // Move the explicitly chosen word to the front, retaining other contexts.
    ScopeTable next={};
    int n=1;
    next.rows[0].token=scope.token;next.rows[0].hits=1;
    wcscpy(next.rows[0].word,word);
    for(const auto& row:scope.prior.rows){
        if(row.token==scope.token){
            if(!wcscmp(row.word,word))next.rows[0].hits=row.hits<999999?row.hits+1:row.hits;
        }else if(row.token&&n<12)next.rows[n++]=row;
    }
    ScopeTable live={};if(!fetchScope(key,live))live={};
    if(memcmp(&live,undo?&next:&scope.prior,sizeof(live)))return;
    HKEY db;
    if(RegCreateKeyExW(HKEY_CURRENT_USER,scopes,0,NULL,0,KEY_QUERY_VALUE|KEY_SET_VALUE,NULL,&db,NULL))return;
    if(undo&&!scope.prior.rows[0].token)RegDeleteValueW(db,key);
    else {
        const ScopeTable& v=undo?scope.prior:next;
        RegSetValueExW(db,key,0,REG_BINARY,(const BYTE*)&v,sizeof(v));
    }
    RegCloseKey(db);
}
