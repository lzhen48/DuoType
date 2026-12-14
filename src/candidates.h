#pragma once

// All externally visible numbers are page-local. The engine only ever sees
// an absolute index. This cursor also handles a short final page.
struct ChoiceCursor {
    int count=0,selected=0;
    bool expanded=false;
    constexpr int first() const { return selected/9*9; }
    constexpr int pages() const { return (count+8)/9; }
    constexpr int visible() const {
        int left=count-first(),limit=expanded?9:3;
        return left<limit?left:limit;
    }
    constexpr int number(int key) const {
        int n=key>='1'&&key<='9'?key-'1':
              key>=VK_NUMPAD1&&key<=VK_NUMPAD9?key-VK_NUMPAD1:-1;
        return n>=0&&first()+n<count?first()+n:-1;
    }
    static constexpr bool paging(int key){
        return key==VK_PRIOR||key==VK_NEXT||key==VK_OEM_MINUS||key==VK_OEM_PLUS;
    }
    constexpr void navigate(int key){
        if(!count)return;
        if(paging(key)){
            int next=first()+(key==VK_PRIOR||key==VK_OEM_MINUS?-9:9);
            if(next>=0&&next<count)selected=next;
            expanded=true;
        }else if(!expanded)expanded=true;
        else {
            int delta=key==VK_LEFT?-1:key==VK_RIGHT?1:key==VK_UP?-3:3;
            int next=selected+delta;
            if(next>=0&&next<count)selected=next;
        }
    }
};
constexpr bool testChoiceCursor(){
    ChoiceCursor c;
    c.count=27;
    if(c.visible()!=3||c.number('9')!=8||c.number('0')!=-1)return false;
    c.navigate(VK_DOWN);
    if(!c.expanded||c.selected||c.visible()!=9||c.pages()!=3)return false;
    c.navigate(VK_NEXT);
    if(c.selected!=9||c.number('9')!=17||c.number(VK_NUMPAD1)!=9)return false;
    c.navigate(VK_OEM_PLUS);
    if(c.selected!=18||c.number('9')!=26)return false;
    c.navigate(VK_NEXT);
    if(c.selected!=18)return false;
    c.count=20;
    if(c.number('3')!=-1||c.visible()!=2)return false;
    c.navigate(VK_LEFT);
    if(c.selected!=17||c.first()!=9)return false;
    c.navigate(VK_OEM_MINUS);
    c.navigate(VK_PRIOR);
    return !c.selected&&c.number('1')==0;
}
static_assert(testChoiceCursor(),"DuoType candidate paging regression");

// A non-activating, owned popup. Using a built-in static window avoids a
// persistent window class or callbacks into the DLL after it is unloaded.
struct Candidates:ChoiceCursor {
    HWND wnd=NULL,owner=NULL;
    HBITMAP image=NULL;
    RECT caret={};
    Choices choices={};
    wchar_t typed[MAXKEY+1]={};

    ~Candidates(){close();}
    void close(){
        if(wnd&&IsWindow(wnd)&&GetWindow(wnd,GW_OWNER)==owner){
            SendMessageW(wnd,STM_SETIMAGE,IMAGE_BITMAP,0);
            DestroyWindow(wnd);
        }
        wnd=NULL;owner=NULL;
        if(image)DeleteObject(image);
        image=NULL;count=selected=0;expanded=false;
        SecureZeroMemory(&choices,sizeof(choices));
        SecureZeroMemory(typed,sizeof(typed));
    }
    bool active() const {
        return count&&wnd&&IsWindowVisible(wnd)&&GetForegroundWindow()==owner;
    }
    void move(int key){
        navigate(key);
        draw();
    }
    void open(HWND host,RECT where,const wchar_t* input,const Choices& list,int n){
        if(!host||GetForegroundWindow()!=host||n<1||n>OPTIONS||wcslen(input)>MAXKEY){close();return;}
        if(owner!=host||!IsWindow(wnd)){
            close();
            owner=host;
            wnd=CreateWindowExW(WS_EX_NOACTIVATE|WS_EX_TOOLWINDOW|WS_EX_TRANSPARENT,
                L"STATIC",NULL,WS_POPUP|WS_DISABLED|SS_BITMAP|SS_REALSIZECONTROL,
                0,0,1,1,host,NULL,module,NULL);
            if(!wnd){close();return;}
        }
        caret=where;choices=list;count=n;selected=0;expanded=false;
        wcscpy(typed,input);
        draw();
    }
    void draw(){
        MONITORINFO info={sizeof(info)};
        if(!wnd||!GetMonitorInfoW(MonitorFromRect(&caret,MONITOR_DEFAULTTONEAREST),&info)){close();return;}
        RECT work=info.rcWork;
        HDC target=GetDC(wnd);
        if(!target){close();return;}
        int dpi=GetDeviceCaps(target,LOGPIXELSY);
        typedef UINT(WINAPI *GetDpi)(HWND);
        auto getDpi=(GetDpi)GetProcAddress(GetModuleHandleW(L"user32.dll"),"GetDpiForWindow");
        if(getDpi){UINT viewDpi=getDpi(owner);if(viewDpi)dpi=viewDpi;}
        auto px=[dpi](int v){return MulDiv(v,dpi,96);};
        int base=first(),shown=visible(),cols=shown<3?shown:3,rows=(shown+2)/3;
        int pad=px(6),top=px(28),row=px(36),slot=px(94);
        for(int i=0;i<shown;i++){
            int width=px(41+17*(int)wcslen(choices.text[base+i]));
            if(slot<width)slot=width;
        }
        if(slot>px(265))slot=px(265);
        int maxSlot=(work.right-work.left-2*pad)/cols;
        if(slot>maxSlot)slot=maxSlot;
        int width=slot*cols+2*pad,height=top+row*rows+pad;
        if(width<px(300)&&work.right-work.left>=px(300))width=px(300);
        if(width<px(50)||height<1){ReleaseDC(wnd,target);close();return;}
        HDC dc=CreateCompatibleDC(target);
        HBITMAP bitmap=CreateCompatibleBitmap(target,width,height);
        ReleaseDC(wnd,target);
        if(!dc||!bitmap){if(dc)DeleteDC(dc);if(bitmap)DeleteObject(bitmap);close();return;}
        auto oldBitmap=SelectObject(dc,bitmap);
        RECT panel={0,0,width,height};
        FillRect(dc,&panel,GetSysColorBrush(COLOR_WINDOW));
        FrameRect(dc,&panel,GetSysColorBrush(COLOR_3DSHADOW));
        SetBkMode(dc,TRANSPARENT);
        auto font=[](int size){return CreateFontW(-size,0,0,0,FW_NORMAL,FALSE,FALSE,FALSE,
            DEFAULT_CHARSET,OUT_DEFAULT_PRECIS,CLIP_DEFAULT_PRECIS,CLEARTYPE_QUALITY,
            DEFAULT_PITCH,L"Microsoft YaHei UI");};
        HFONT small=font(px(12)),large=font(px(16));
        auto oldFont=SelectObject(dc,small);
        RECT hint={pad*2,0,width-pad,top};
        SetTextColor(dc,GetSysColor(COLOR_WINDOWTEXT));
        UINT fmt=DT_VCENTER|DT_SINGLELINE|DT_NOPREFIX|DT_END_ELLIPSIS;
        wchar_t title[96]={};
        swprintf(title,96,L"%d/%d     %ls     1–9 选词     %ls",base/9+1,pages(),
            expanded?L"方向键移动":L"方向键展开",pages()>1?L"− / = 翻页":L"Esc 关闭");
        DrawTextW(dc,title,-1,&hint,fmt);
        for(int i=0;i<shown;i++){
            int left=pad+(i%3)*slot,y=top+(i/3)*row;
            RECT cell={left,y,left+slot,y+row};
            if(base+i==selected)FillRect(dc,&cell,GetSysColorBrush(COLOR_HIGHLIGHT));
            SetTextColor(dc,GetSysColor(base+i==selected?COLOR_HIGHLIGHTTEXT:COLOR_WINDOWTEXT));
            cell.left+=px(9);cell.right-=px(5);
            wchar_t digit[2]={(wchar_t)('1'+i),0};
            SelectObject(dc,small);DrawTextW(dc,digit,1,&cell,fmt);
            cell.left+=px(18);
            SelectObject(dc,large);DrawTextW(dc,choices.text[base+i],-1,&cell,fmt);
        }
        SelectObject(dc,oldFont);SelectObject(dc,oldBitmap);DeleteDC(dc);
        if(small)DeleteObject(small);
        if(large)DeleteObject(large);
        HBITMAP previous=(HBITMAP)SendMessageW(wnd,STM_SETIMAGE,IMAGE_BITMAP,(LPARAM)bitmap);
        if(previous&&previous!=image)DeleteObject(previous);
        if(image)DeleteObject(image);
        image=bitmap;
        int x=caret.left,y=caret.bottom+px(4);
        if(x+width>work.right)x=work.right-width;
        if(x<work.left)x=work.left;
        if(y+height>work.bottom)y=caret.top-height-px(4);
        if(y<work.top)y=work.top;
        SetWindowPos(wnd,HWND_TOP,x,y,width,height,SWP_NOACTIVATE|SWP_SHOWWINDOW|SWP_NOOWNERZORDER);
    }
};
