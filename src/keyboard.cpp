#define UNICODE
#define _UNICODE
#include <windows.h>
#include <msctf.h>
#include <inputscope.h>
#include <wchar.h>
#include "edit.cpp"

static HINSTANCE module;
#include "candidates.h"
static LONG objects=0;
static const GUID cls={0xd449f62a,0x0332,0x4d13,{0xa1,0x97,0x2a,0x2a,0x6a,0x92,0x1b,0x73}};
static const GUID profile={0x1482455c,0xc59b,0x4211,{0x80,0x5d,0xf2,0x20,0x4d,0x95,0x6c,0xd1}};
static const GUID processorEx={0x6e4e2102,0xf9cd,0x433d,{0xb4,0x96,0x30,0x3c,0xe0,0x3a,0x65,0x07}};
static const GUID scope={0x1713dd5a,0x68e7,0x4a5b,{0x9a,0xf6,0x59,0x2a,0x59,0x5c,0x77,0x8d}};
static const wchar_t serverKey[]=L"SOFTWARE\\Classes\\CLSID\\{D449F62A-0332-4D13-A197-2A2A6A921B73}";
static const wchar_t label[]=L"DuoType 中英";
static const GUID cats[]={
    {0x34745c63,0xb2f0,0x4784,{0x8b,0x67,0x5e,0x12,0xc8,0x70,0x1a,0x31}},
    {0x13a016df,0x560b,0x46cd,{0x94,0x7a,0x4c,0x3a,0xf1,0xe0,0xe3,0x5d}},
    {0x25504fb4,0x7bab,0x4bc1,{0x9c,0x69,0xcf,0x81,0x89,0x0f,0x0e,0xf5}},
    {0x49d2f9cf,0x1f5e,0x11d7,{0xa6,0xd3,0x00,0x06,0x5b,0x84,0x43,0x5c}}
};
struct ProcessorEx: ITfTextInputProcessor{
    virtual HRESULT STDMETHODCALLTYPE ActivateEx(ITfThreadMgr*,TfClientId,DWORD)=0;
};
inline void* operator new(size_t,void* p) noexcept {return p;}
template<class T> T* make(){
    void *p=HeapAlloc(GetProcessHeap(),HEAP_ZERO_MEMORY,sizeof(T));
    if(!p)return NULL;
    InterlockedIncrement(&objects);
    return new(p) T();
}
template<class T> struct Auto {
    T* p;
    Auto():p(NULL){}
    ~Auto(){if(p)p->Release();}
    void** out(){return (void**)&p;}
    T* operator->(){return p;}
};
#define REFS(Type) LONG refs=1; \
    ULONG STDMETHODCALLTYPE AddRef() override {return InterlockedIncrement(&refs);} \
    ULONG STDMETHODCALLTYPE Release() override {ULONG n=InterlockedDecrement(&refs);if(!n){this->~Type();HeapFree(GetProcessHeap(),0,this);InterlockedDecrement(&objects);}return n;}
static bool disabled(ITfContext* c){
    TF_STATUS status={};
    if(FAILED(c->GetStatus(&status))||(status.dwDynamicFlags&TS_SD_READONLY))return true;
    Auto<ITfCompartmentMgr> mgr;
    if(SUCCEEDED(c->QueryInterface(__uuidof(ITfCompartmentMgr),mgr.out()))){
        const GUID* keys[]={&GUID_COMPARTMENT_KEYBOARD_DISABLED,&GUID_COMPARTMENT_EMPTYCONTEXT};
        for(auto k:keys){
            Auto<ITfCompartment> f;
            if(SUCCEEDED(mgr->GetCompartment(*k,&f.p))){
                VARIANT v={};f->GetValue(&v);
                bool off=v.vt==VT_I4&&v.lVal!=0;VariantClear(&v);
                if(off)return true;
            }
        }
    }
    return false;
}
static bool restricted(ITfContext* ctx,ITfRange* sel,TfEditCookie cookie){
    Auto<ITfReadOnlyProperty> property;
    if(FAILED(ctx->GetAppProperty(scope,&property.p))||!property.p)return false;
    VARIANT v={};bool skip=false;
    if(SUCCEEDED(property->GetValue(cookie,sel,&v)) && v.vt==VT_UNKNOWN && v.punkVal){
        Auto<ITfInputScope> prop;
        if(SUCCEEDED(v.punkVal->QueryInterface(__uuidof(ITfInputScope),prop.out()))){
            InputScope* list=NULL;UINT count=0;
            if(SUCCEEDED(prop->GetInputScopes(&list,&count))){
                for(UINT i=0;i<count;i++){
                    int s=(int)list[i];
                    if((s>=1&&s<=5)||s==IS_PASSWORD||s==IS_PRIVATE||s==IS_NUMERIC_PASSWORD||s==IS_EMAILNAME_OR_ADDRESS||s==40||s==41||s==64||s==65||s==66)skip=true;
                }
                CoTaskMemFree(list);
            }
        }
    }
    VariantClear(&v);return skip;
}
struct Session:ITfEditSession {
    REFS(Session)
    ITfContext* context=NULL;
    State prior={},next={};
    bool test=false,ok=false,repeat=false;
    int key=0,shift=0;
    Candidates* show=NULL;
    int choice=-1;
    int step=0;
    const wchar_t* setting=NULL;
    wchar_t expected[MAXOUT]={},typed[MAXKEY+1]={},tail[MAXKEY+1]={};
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id,void** out) override{
        if(!out)return E_POINTER;*out=NULL;
        if(id!=IID_IUnknown&&id!=__uuidof(ITfEditSession))return E_NOINTERFACE;
        *out=this;AddRef();return S_OK;
    }
    HRESULT STDMETHODCALLTYPE DoEditSession(TfEditCookie ec) override{
        TF_SELECTION sel={};ULONG fetched=0;
        if(!context||FAILED(context->GetSelection(ec,TF_DEFAULT_SELECTION,1,&sel,&fetched))||fetched!=1)return S_FALSE;
        Auto<ITfRange> r;r.p=sel.range;BOOL empty=FALSE;
        if(!r.p||FAILED(r->IsEmpty(ec,&empty))||!empty||sel.style.fInterimChar||restricted(context,r.p,ec))return S_FALSE;
        // This is reached only for an explicitly configured mode key. Never
        // write settings during TSF's advisory key test or an ordinary edit.
        if(setting){
            if(test||repeat){ok=true;return S_OK;}
            HKEY prefs;
            if(RegCreateKeyExW(HKEY_CURRENT_USER,L"Software\\DuoType",0,NULL,0,KEY_SET_VALUE,NULL,&prefs,NULL))return S_FALSE;
            DWORD value=Preference(setting,0)?0:1;
            ok=RegSetValueExW(prefs,setting,0,REG_DWORD,(const BYTE*)&value,sizeof(value))==ERROR_SUCCESS;
            RegCloseKey(prefs);return ok?S_OK:S_FALSE;
        }
        RECT caret={};HWND host=NULL;
        if(show){
            Auto<ITfContextView> view;BOOL clipped=FALSE;
            if(FAILED(context->GetActiveView(&view.p))||!view.p)return S_FALSE;
            view->GetWnd(&host);
            if(!host)host=GetFocus();
            host=GetAncestor(host,GA_ROOT);
            if(!host||host!=GetForegroundWindow())return S_FALSE;
            if(FAILED(view->GetTextExt(ec,r.p,&caret,&clipped))||clipped||caret.bottom<=caret.top){
                // Some hosts cannot report geometry for an empty range. Try
                // the previous character without changing the app's caret.
                Auto<ITfRange> adjacent;LONG shifted=0;
                if(SUCCEEDED(r->Clone(&adjacent.p))&&adjacent.p&&
                    SUCCEEDED(adjacent->ShiftStart(ec,-1,&shifted,NULL))&&shifted==-1&&
                    SUCCEEDED(view->GetTextExt(ec,adjacent.p,&caret,&clipped))&&!clipped&&caret.bottom>caret.top)
                    caret.left=caret.right;
                else {
                    GUITHREADINFO gui={sizeof(gui)};
                    if(!GetGUIThreadInfo(GetCurrentThreadId(),&gui)||!gui.hwndCaret||
                        GetAncestor(gui.hwndCaret,GA_ROOT)!=host)return S_FALSE;
                    caret=gui.rcCaret;MapWindowPoints(gui.hwndCaret,NULL,(POINT*)&caret,2);
                }
            }
        }
        LONG movement=0;
        const int limit=256;
        int right=(int)wcslen(tail);
        if(right>MAXKEY||right>limit||FAILED(r->ShiftStart(ec,right-limit,&movement,NULL))||movement>0)return S_FALSE;
        int left=-movement;
        // Only extend beyond the caret over a suffix we explicitly traversed
        // with Alt+Left. Revalidate it even if the context has not changed.
        if(right&&(FAILED(r->ShiftEnd(ec,right,&movement,NULL))||movement!=right))return S_FALSE;
        wchar_t before[limit+1]={},output[MAXKEY+MAXOUT+4]={};ULONG n=0;
        if(FAILED(r->GetText(ec,0,before,limit,&n))||!n||n!=(ULONG)(left+right)||
            wcslen(before)!=n||(right&&wcscmp(tail,before+left)))return S_FALSE;
        if(step){
            int start=0;
            if(!extract(before,(int)n,start)||left<start||(*typed&&wcscmp(typed,before+start)))return S_FALSE;
            if(test||left+step<start||left+step>(int)n){ok=true;return S_OK;}
            int distance=step-right;
            if(distance&&(FAILED(r->ShiftEnd(ec,distance,&movement,NULL))||movement!=distance))return S_FALSE;
            if(FAILED(r->Collapse(ec,TF_ANCHOR_END)))return S_FALSE;
            sel.style.ase=TF_AE_NONE;sel.style.fInterimChar=FALSE;
            if(FAILED(context->SetSelection(ec,1,&sel)))return S_FALSE;
            wcscpy(tail,before+left+step);ok=true;return S_OK;
        }
        if(show){
            int start=0;
            if(!extract(before,(int)n,start))return S_FALSE;
            int available=ListChoices(before,&next.choices.text[0][0],1,0);
            if(available<1)return S_FALSE;
            show->open(host,caret,before+start,next.choices,available);
            ok=show->active();return ok?S_OK:S_FALSE;
        }
        int remove=choice<0?PlanEdit(&prior,&next,before,key,shift,output,1):
            PlanChoice(&prior,&next,before,choice,output,1);
        if(remove<=0||remove>(int)n||remove<right)return S_FALSE;
        // Validate the full unformatted candidate. Visual ellipses and output
        // spacing belong to different layers and must not affect this check.
        if(choice>=0&&(choice>=next.count||wcscmp(typed,next.typed)||
            wcscmp(expected,next.choices.text[choice])))return S_FALSE;
        if(test){ok=true;return S_OK;}
        LONG skip=n-remove;
        if(skip&&(FAILED(r->ShiftStart(ec,skip,&movement,NULL))||movement!=skip))return S_FALSE;
        if(FAILED(r->SetText(ec,0,output,(LONG)wcslen(output))))return S_FALSE;
        ok=true;
        if(SUCCEEDED(r->Collapse(ec,TF_ANCHOR_END))){
            sel.style.ase=TF_AE_NONE;sel.style.fInterimChar=FALSE;
            context->SetSelection(ec,1,&sel);
        }
        CommitEdit(&prior,&next,choice>=0?VK_F8:key);
        return S_OK;
    }
};
struct Service:ProcessorEx,ITfKeyEventSink,ITfTextEditSink,ITfThreadFocusSink,ITfThreadMgrEventSink{
    REFS(Service)
    ITfKeystrokeMgr* keys=NULL;
    TfClientId client=0;
    State last={};
    bool busy=false;
    bool waiting=false,allowPopup=true,dismissed=false;
    wchar_t tail[MAXKEY+1]={};
    Candidates menu;
    ITfContext* watched=NULL;
    ITfSource* source=NULL;
    DWORD editCookie=TF_INVALID_COOKIE,focusCookie=TF_INVALID_COOKIE,docCookie=TF_INVALID_COOKIE;
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id,void** out) override{
        if(!out)return E_POINTER;
        *out=NULL;
        if(id==IID_IUnknown||id==__uuidof(ITfTextInputProcessor)||id==processorEx)*out=static_cast<ProcessorEx*>(this);
        else if(id==__uuidof(ITfKeyEventSink))*out=static_cast<ITfKeyEventSink*>(this);
        else if(id==__uuidof(ITfTextEditSink))*out=static_cast<ITfTextEditSink*>(this);
        else if(id==__uuidof(ITfThreadFocusSink))*out=static_cast<ITfThreadFocusSink*>(this);
        else if(id==__uuidof(ITfThreadMgrEventSink))*out=static_cast<ITfThreadMgrEventSink*>(this);
        else return E_NOINTERFACE;
        AddRef();return S_OK;
    }
    HRESULT STDMETHODCALLTYPE Activate(ITfThreadMgr* t,TfClientId id) override{return ActivateEx(t,id,0);}
    HRESULT STDMETHODCALLTYPE ActivateEx(ITfThreadMgr* t,TfClientId id,DWORD flags) override{
        if(!t||keys)return E_INVALIDARG;
        Auto<ITfThreadMgrEx> ex;DWORD active=0;
        if(SUCCEEDED(t->QueryInterface(__uuidof(ITfThreadMgrEx),ex.out())))ex->GetActiveFlags(&active);
        if((active|flags)&TF_TMAE_SECUREMODE)return S_OK;
        HRESULT h=t->QueryInterface(__uuidof(ITfKeystrokeMgr),(void**)&keys);
        if(FAILED(h))return h;
        client=id;h=keys->AdviseKeyEventSink(id,this,TRUE);
        if(FAILED(h)){keys->Release();keys=NULL;}
        allowPopup=!((active|flags)&TF_TMAE_UIELEMENTENABLEDONLY);
        if(SUCCEEDED(h)&&allowPopup&&SUCCEEDED(t->QueryInterface(__uuidof(ITfSource),(void**)&source))){
            source->AdviseSink(__uuidof(ITfThreadFocusSink),static_cast<ITfThreadFocusSink*>(this),&focusCookie);
            source->AdviseSink(__uuidof(ITfThreadMgrEventSink),static_cast<ITfThreadMgrEventSink*>(this),&docCookie);
        }
        return h;
    }
    void clear(){
        SecureZeroMemory(&last,sizeof(last));SecureZeroMemory(tail,sizeof(tail));
        waiting=dismissed=false;menu.close();
    }
    void unwatch(){
        clear();
        ITfContext* old=watched;watched=NULL;
        if(!old)return;
        DWORD cookie=editCookie;editCookie=TF_INVALID_COOKIE;
        Auto<ITfSource> src;
        if(cookie!=TF_INVALID_COOKIE&&SUCCEEDED(old->QueryInterface(__uuidof(ITfSource),src.out())))src->UnadviseSink(cookie);
        old->Release();
    }
    void watch(ITfContext* c){
        if(!allowPopup)return;
        if(watched!=c){
            unwatch();watched=c;c->AddRef();
            Auto<ITfSource> src;
            if(SUCCEEDED(c->QueryInterface(__uuidof(ITfSource),src.out())))
                src->AdviseSink(__uuidof(ITfTextEditSink),static_cast<ITfTextEditSink*>(this),&editCookie);
        }
        waiting=true;
    }
    HRESULT STDMETHODCALLTYPE OnSetThreadFocus() override{return S_OK;}
    HRESULT STDMETHODCALLTYPE OnKillThreadFocus() override{unwatch();return S_OK;}
    HRESULT STDMETHODCALLTYPE OnInitDocumentMgr(ITfDocumentMgr*) override{return S_OK;}
    HRESULT STDMETHODCALLTYPE OnUninitDocumentMgr(ITfDocumentMgr*) override{return S_OK;}
    HRESULT STDMETHODCALLTYPE OnSetFocus(ITfDocumentMgr*,ITfDocumentMgr*) override{unwatch();return S_OK;}
    HRESULT STDMETHODCALLTYPE OnPushContext(ITfContext*) override{unwatch();return S_OK;}
    HRESULT STDMETHODCALLTYPE OnPopContext(ITfContext* c) override{if(watched==c)unwatch();return S_OK;}
    // Read only in response to this keyboard's pending letter or deletion.
    // A host with delayed layout gets another chance on TestKeyUp.
    void preview(ITfContext* ctx,TfEditCookie ec,bool atKeyUp){
        if(!ctx||ctx!=watched||busy||!waiting||!keys)return;
        if(disabled(ctx)){clear();return;}
        Session* s=make<Session>();if(!s)return;
        s->context=ctx;s->show=&menu;s->test=true;wcscpy(s->tail,tail);busy=true;
        if(atKeyUp){
            HRESULT result=E_FAIL;
            ctx->RequestEditSession(client,s,TF_ES_SYNC|TF_ES_READ,&result);
        }else s->DoEditSession(ec);
        busy=false;
        if(!s->ok||ctx!=watched)menu.close();
        if(atKeyUp||s->ok)waiting=false;
        s->context=NULL;s->show=NULL;s->Release();
    }
    HRESULT STDMETHODCALLTYPE OnEndEdit(ITfContext* c,TfEditCookie ec,ITfEditRecord*) override{
        if(!busy&&c==watched){
            if(waiting)preview(c,ec,false);
            else if(menu.count||*tail)clear();
        }
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE Deactivate() override{
        unwatch();
        if(source){
            if(focusCookie!=TF_INVALID_COOKIE)source->UnadviseSink(focusCookie);
            if(docCookie!=TF_INVALID_COOKIE)source->UnadviseSink(docCookie);
            focusCookie=docCookie=TF_INVALID_COOKIE;source->Release();source=NULL;
        }
        if(keys){auto mgr=keys;keys=NULL;mgr->UnadviseKeyEventSink(client);mgr->Release();}
        clear();return S_OK;
    }
    HRESULT STDMETHODCALLTYPE OnSetFocus(BOOL) override{unwatch();return S_OK;}
    static int shortcut(const wchar_t* name,int fallback,bool mode=false){
        int key=Preference(name,fallback);
        if(key>=VK_F1&&key<=VK_F12)return key;
        if(!mode&&(key==VK_TAB||key==VK_RETURN||key==VK_SPACE||key==VK_INSERT))return key;
        return fallback;
    }
    HRESULT handle(ITfContext* ctx,WPARAM w,LPARAM flags,BOOL* eaten,bool test){
        if(!eaten)return E_POINTER;*eaten=FALSE;
        if(busy||!ctx||!keys)return S_OK;
        if(w==VK_SHIFT||w==VK_LSHIFT||w==VK_RSHIFT||w==VK_MENU||w==VK_LMENU||w==VK_RMENU)return S_OK;
        bool shift=GetKeyState(VK_SHIFT)<0;
        if(watched&&watched!=ctx)unwatch();
        if(GetKeyState(VK_CONTROL)<0||GetKeyState(VK_LWIN)<0||GetKeyState(VK_RWIN)<0){
            clear();return S_OK;
        }
        bool alt=GetKeyState(VK_MENU)<0;
        bool visible=ctx==watched&&menu.active();
        int step=0;
        if(alt){
            if(!shift&&(visible||(*tail&&ctx==watched))&&(w==VK_LEFT||w==VK_RIGHT))step=w==VK_LEFT?-1:1;
            else {clear();return S_OK;}
        }
        const wchar_t* mode=NULL;
        if(!shift&&!alt&&w>=VK_F1&&w<=VK_F12){
            if(w==(WPARAM)shortcut(L"ToggleKey",VK_F6,true))mode=L"English";
            else if(w==(WPARAM)shortcut(L"NameKey",VK_F7,true))mode=L"Names";
            else if(w==(WPARAM)shortcut(L"CodeKey",VK_F4,true))mode=L"Code";
        }
        if(!mode&&(Preference(L"English",0)||Preference(L"Code",0))){clear();return S_OK;}
        bool letter=w>='A'&&w<='Z';
        if((letter&&!shift&&!(GetKeyState(VK_CAPITAL)&1))||(!shift&&w==VK_BACK&&!*last.inserted)||
            (!shift&&w==VK_DELETE&&*tail)){
            SecureZeroMemory(&last,sizeof(last));dismissed=false;
            if(w==VK_DELETE&&*tail)wmemmove(tail,tail+1,wcslen(tail));
            if(!disabled(ctx))watch(ctx);else clear();
            return S_OK;
        }
        if(!mode&&dismissed){clear();return S_OK;}
        waiting=false;
        if(disabled(ctx)){clear();return S_OK;}
        int choice=-1,action=(int)w;
        bool confirm=!shift&&!alt&&w==(WPARAM)shortcut(L"ConfirmKey",VK_SPACE);
        bool complete=!shift&&!alt&&w==(WPARAM)shortcut(L"CompleteKey",VK_F9);
        if(!shift&&!mode&&!step&&visible){
            bool expand=w==(WPARAM)shortcut(L"ExpandKey",VK_TAB);
            if(w==VK_ESCAPE||expand||(w>=VK_LEFT&&w<=VK_DOWN)||ChoiceCursor::paging((int)w)){
                *eaten=TRUE;
                if(!test){
                    if(w==VK_ESCAPE){clear();dismissed=true;}
                    else if(expand){menu.selected=0;menu.expanded=!menu.expanded;menu.draw();}
                    else menu.move((int)w);
                }
                return S_OK;
            }
            if(w<'1'||w>'9'||!Preference(L"NumpadOnly",0))choice=menu.number((int)w);
            if((w==VK_RETURN&&!complete&&!confirm)||(confirm&&menu.expanded))choice=menu.selected;
        }
        if(!mode&&!step&&choice<0){
            if(confirm)action=VK_SPACE;
            else if(complete)action=VK_F9;
            else if(w==VK_SPACE||((w!=VK_BACK||shift||!*last.inserted)&&mark((int)w,shift)==0xffff)){
                clear();return S_OK;
            }
        }
        Session* edit=make<Session>();if(!edit)return E_OUTOFMEMORY;
        edit->prior=last;edit->test=test;edit->key=action;edit->shift=shift;edit->context=ctx;
        edit->setting=mode;edit->repeat=(flags&(1LL<<30))!=0;edit->step=step;
        wcscpy(edit->tail,tail);
        if(step&&visible)wcscpy(edit->typed,menu.typed);
        if(choice>=0){
            edit->choice=choice;wcscpy(edit->expected,menu.choices.text[choice]);
            wcscpy(edit->typed,menu.typed);
        }
        HRESULT result=E_FAIL;
        busy=true;
        HRESULT h=ctx->RequestEditSession(client,edit,TF_ES_SYNC|((test||mode)?TF_ES_READ:TF_ES_READWRITE),&result);
        busy=false;
        edit->context=NULL;
        if(SUCCEEDED(h)&&SUCCEEDED(result)&&edit->ok){
            *eaten=TRUE;
            if(!test){
                if(step)wcscpy(tail,edit->tail);
                else {clear();last=edit->next;}
            }
        }else clear();
        edit->Release();return S_OK;
    }
    HRESULT STDMETHODCALLTYPE OnTestKeyDown(ITfContext* c,WPARAM w,LPARAM flags,BOOL* e) override{return handle(c,w,flags,e,true);}
    HRESULT STDMETHODCALLTYPE OnKeyDown(ITfContext* c,WPARAM w,LPARAM flags,BOOL* e) override{return handle(c,w,flags,e,false);}
    HRESULT STDMETHODCALLTYPE OnTestKeyUp(ITfContext* c,WPARAM w,LPARAM,BOOL* e) override{
        if((w>='A'&&w<='Z')||w==VK_BACK||w==VK_DELETE)preview(c,0,true);
        *e=FALSE;return S_OK;
    }
    HRESULT STDMETHODCALLTYPE OnKeyUp(ITfContext*,WPARAM,LPARAM,BOOL* e) override{*e=FALSE;return S_OK;}
    HRESULT STDMETHODCALLTYPE OnPreservedKey(ITfContext*,REFGUID,BOOL* e) override{*e=FALSE;return S_OK;}
};
struct Factory:IClassFactory{
    REFS(Factory)
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id,void** out) override{
        if(!out)return E_POINTER;*out=NULL;
        if(id!=IID_IUnknown&&id!=IID_IClassFactory)return E_NOINTERFACE;
        *out=this;AddRef();return S_OK;
    }
    HRESULT STDMETHODCALLTYPE CreateInstance(IUnknown* parent,REFIID id,void** out) override{
        if(!out)return E_POINTER;*out=NULL;if(parent)return CLASS_E_NOAGGREGATION;
        Service* s=make<Service>();if(!s)return E_OUTOFMEMORY;
        HRESULT h=s->QueryInterface(id,out);s->Release();return h;
    }
    HRESULT STDMETHODCALLTYPE LockServer(BOOL lock) override{
        if(lock)InterlockedIncrement(&objects);else InterlockedDecrement(&objects);return S_OK;
    }
};
extern "C" BOOL WINAPI DllMain(HINSTANCE inst,DWORD reason,LPVOID){
    if(reason==DLL_PROCESS_ATTACH)module=inst;
    return TRUE;
}
#define API extern "C" __declspec(dllexport) HRESULT WINAPI
API DllGetClassObject(REFCLSID id,REFIID iid,void** out){
    if(id!=cls)return CLASS_E_CLASSNOTAVAILABLE;
    Factory* f=make<Factory>();if(!f)return E_OUTOFMEMORY;
    HRESULT h=f->QueryInterface(iid,out);f->Release();return h;
}
API DllCanUnloadNow(){return objects?S_FALSE:S_OK;}
static HRESULT registerServer(bool install){
    wchar_t path[MAX_PATH]={};
    DWORD n=GetModuleFileNameW(module,path,MAX_PATH);
    if(!n||n>=MAX_PATH)return E_FAIL;
    Auto<ITfInputProcessorProfileMgr> profiles;Auto<ITfCategoryMgr> categories;
    HRESULT hr=CoCreateInstance(CLSID_TF_InputProcessorProfiles,NULL,CLSCTX_INPROC_SERVER,__uuidof(ITfInputProcessorProfileMgr),profiles.out());
    if(FAILED(hr))return hr;
    hr=CoCreateInstance(CLSID_TF_CategoryMgr,NULL,CLSCTX_INPROC_SERVER,__uuidof(ITfCategoryMgr),categories.out());
    if(FAILED(hr))return hr;
    if(!install){
        HRESULT removal=profiles->UnregisterProfile(cls,0x804,profile,0);
        if(FAILED(removal)){
            TF_INPUTPROCESSORPROFILE found={};
            if(profiles->GetProfile(TF_PROFILETYPE_INPUTPROCESSOR,0x804,cls,profile,NULL,&found)==S_OK)return removal;
        }
        for(auto& cat:cats)categories->UnregisterCategory(cls,cat,cls);
        LONG err=RegDeleteTreeW(HKEY_LOCAL_MACHINE,serverKey);
        return err==ERROR_FILE_NOT_FOUND?S_OK:HRESULT_FROM_WIN32(err);
    }
    HKEY k;LONG e=RegCreateKeyExW(HKEY_LOCAL_MACHINE,serverKey,0,NULL,0,KEY_WRITE,NULL,&k,NULL);
    if(e)return HRESULT_FROM_WIN32(e);
    e=RegSetValueExW(k,NULL,0,REG_SZ,(const BYTE*)label,sizeof(label));
    if(!e)e=RegSetKeyValueW(k,L"InprocServer32",NULL,REG_SZ,path,2*(n+1));
    if(!e)e=RegSetKeyValueW(k,L"InprocServer32",L"ThreadingModel",REG_SZ,L"Apartment",sizeof(L"Apartment"));
    RegCloseKey(k);if(e)return HRESULT_FROM_WIN32(e);
    for(auto& cat:cats){
        hr=categories->RegisterCategory(cls,cat,cls);if(FAILED(hr))return hr;
    }
    hr=profiles->RegisterProfile(cls,0x804,profile,label,(ULONG)wcslen(label),path,n,0,NULL,0,FALSE,0);
    if(FAILED(hr))return hr;
    TF_INPUTPROCESSORPROFILE result={};
    return profiles->GetProfile(TF_PROFILETYPE_INPUTPROCESSOR,0x804,cls,profile,NULL,&result)==S_OK?S_OK:E_FAIL;
}
API DllRegisterServer(){HRESULT h=registerServer(true);if(FAILED(h))registerServer(false);return h;}
API DllUnregisterServer(){return registerServer(false);}
