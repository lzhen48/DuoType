"""Windows engine and COM smoke test. Runs under a temporary, process-local registry root."""
import os,ctypes as c, winreg as reg,uuid
from pathlib import Path
dll=c.CDLL(os.path.abspath('build/DuoType.dll'))
assert Path('build/words.bin').read_bytes() in Path('build/DuoType.dll').read_bytes()
assert dll.DllCanUnloadNow()==0
factory=c.c_void_p()
def guid(s):return c.create_string_buffer(uuid.UUID(s).bytes_le)
assert dll.DllGetClassObject(guid('D449F62A-0332-4D13-A197-2A2A6A921B73'),guid('00000001-0000-0000-C000-000000000046'),c.byref(factory))==0
def call(obj,i,*args):
    addr=c.cast(obj,c.POINTER(c.POINTER(c.c_void_p)))[0][i]
    return c.WINFUNCTYPE(c.c_int,c.c_void_p,*([c.c_void_p]*len(args)))(addr)(obj,*args)
service=c.c_void_p()
assert call(factory,3,None,guid('aa80e7f7-2021-11d2-93e0-0060b067b86e'),c.byref(service))==0
assert call(service,2)==0 and call(factory,2)==0 and dll.DllCanUnloadNow()==0
ad=c.windll.advapi32
h=c.c_void_p(-2147483647)
redirect=ad.RegOverridePredefKey
temp='Software\\DuoTypeCheck'+uuid.uuid4().hex
k=reg.CreateKey(reg.HKEY_CURRENT_USER,temp)
assert redirect(h,c.c_void_p(int(k)))==0
try:
    def state():return c.create_string_buffer(dll.StateBytes())
    current=state()
    def test(text,want,key=32):
        global current
        new=state()
        result=c.create_unicode_buffer(320)
        n=dll.PlanEdit(current,new,text,key,0,result,1)
        if n:dll.CommitEdit(current,new,key)
        actual=text[:-n]+result.value if n else text
        assert actual==want,(text,actual,want)
        current=new
    test('Now i am typing in english, xianzaiwoxiangyongzhongwen','Now i am typing in english, 现在我想用中文')
    test('nibangwozuoyijianshi','你帮我做一件事，',188)
    test('你帮我做一件事，zhejianshi','你帮我做一件事，这件事')
    test('youxieshihouhuixuyaozhongyingwenhunyong','有些时候会需要中英文混用')
    for w in 'now i am typing in english very important can you do this test changeme github app you@nihao https://nihao'.split():test(w,w)
    test('nihaoo','你好');test('你好','nihaoo',8)
    for w in ['nihoa','nnihao','nihap']:test(w,'你好')
    test('xainzai','现在');test('zhongwn','中文');test('xianzaiwoxiangyongzhognwen','现在我想用中文')
    test('qingbangwo','请帮我')
    def choices(text,force=0):
        out=c.create_unicode_buffer(2700)
        n=dll.ListChoices(text,out,1,force)
        result=[out[100*i:100*i+100].split('\0')[0] for i in range(n)]
        assert n<=27 and len(set(result))==n and all(result)
        return result
    def pick(text,i,expect):
        global current
        new=state()
        result=c.create_unicode_buffer(320)
        n=dll.PlanChoice(current,new,text,i,result,1)
        assert n>0 and result.value==expect,(text,i,result.value,expect)
        dll.CommitEdit(current,new,119)
        current=new
    total=0
    for line in Path('src/slang.tsv').read_text(encoding='utf-8-sig').splitlines():
        if not line or line.startswith('#'):continue
        py,term,priority,*tail=line.split('\t')
        if priority=='2':assert choices(py)[0]==term,(py,term,choices(py)[:4])
        for hint in ' '.join(tail).split():
            phrase=hint+(' ' if hint.isascii() else '')+py
            assert choices(phrase)[:1]==[term],(phrase,term,choices(phrase)[:4])
            total+=1
    print('PASS',total,'context clues')
    for s,v in [('woxiangzhaogefandazi','我想找个饭搭子'),('lianxidazi','练习打字'),
                ('mingtiandehuiyi','明天的会议'),('tongnianhuiyi','童年回忆'),
                ('woxiangbailan','我想摆烂'),('shangbanmoyu','上班摸鱼'),('yishenbanwei','一身班味')]:
        assert choices(s)[0]==v,(s,choices(s)[:4])
    print('PASS continuous pinyin including slang')
    for raw,want in [("let's confirmshijian","let's confirm时间"),("Let's Confirmshijian","Let's Confirm时间"),
                     ('checkyixia','check一下'),('featurehenzhongyao','feature很重要'),
                     ('meetingmingtian','meeting明天'),('bushiyongkongge','不使用空格'),
                     ('woxiangshuruyigefeichangchangdejuzi','我想输入一个非常长的句子'),
                     ('designkeyigaiyixia','design可以改一下'),('confirmmingtiandehuiyi','confirm明天的会议'),
                     ('nowiamtypinginenglishxianzaiwoxiangyongzhongwen','nowiamtypinginenglish现在我想用中文'),
                     ('woyouyigewenti'*12,'我有一个问题'*12),('woyouyigewentin','我有一个问题n'),
                     ('woyouyigewentizh','我有一个问题zh')]:
        test(raw,want);test(want,raw,8)
    assert choices("let's confirmshijian")[:2]==['时间','事件']
    pick("let's confirmshijian",1,'事件')
    assert choices("let's confirmshijian")[0]=='事件' and choices("北京shijian")[0]=='时间'
    test("let's confirm事件","let's confirmshijian",8)
    assert choices("let's confirmshijian")[0]=='时间'
    with reg.OpenKey(reg.HKEY_CURRENT_USER,r'Software\DuoType\Phrases') as db:
        assert 'confirmshijian' not in [reg.EnumValue(db,i)[0] for i in range(reg.QueryInfoKey(db)[1])]
    for raw in ['confirm','confirmed','confirmation','confirmtime','confirming','featuredesign','object.confirmshijian',
                'https://example.org/confirmshijian','name@confirmshijian','path_confirmshijian','shijian'*40]:
        assert not choices(raw),(raw,choices(raw)[:3])
    print('PASS no-space English + pinyin, selection, undo, incomplete initial, 168 letters')
    assert choices('dazi')[:2]==['打字','搭子'],choices('dazi')
    for s,v in [('找个饭dazi','找个饭搭子'),('练习dazi','练习打字'),('童年huiyi','童年回忆'),('明天的huiyi','明天的会议')]:
        test(s,v)
    assert choices('练习dazi')[0]=='打字' and choices('饭dazi')[0]=='搭子'
    pick('练习dazi',1,'搭子')
    assert choices('练习dazi')[0]=='搭子' and choices('键盘dazi')[0]=='打字'
    test('练习搭子','练习dazi',8)
    assert choices('练习dazi')[0]=='打字'
    pick('晚餐dazi',1,'搭子')
    assert choices('今天晚餐dazi')[0]=='搭子' and choices('键盘dazi')[0]=='打字'
    assert choices('dazi')[0]=='打字'
    pick('晚餐dazi',0,'搭子')
    pick('晚餐dazi',0,'搭子')
    assert choices('dazi')[0]=='搭子' and choices('键盘dazi')[0]=='打字'
    with reg.OpenKey(reg.HKEY_CURRENT_USER,r'Software\DuoType\Contexts') as ctx:
        before=reg.QueryValueEx(ctx,'dazi')[0]
        assert '晚餐'.encode('utf-16-le') not in before
        with reg.OpenKey(reg.HKEY_CURRENT_USER,r'Software\DuoType',0,reg.KEY_SET_VALUE) as prefs:
            reg.SetValueEx(prefs,'Paused',0,reg.REG_DWORD,1)
            pick('键盘dazi',choices('键盘dazi').index('搭子'),'搭子')
            assert reg.QueryValueEx(ctx,'dazi')[0]==before and choices('键盘dazi')[0]=='打字'
            reg.SetValueEx(prefs,'Paused',0,reg.REG_DWORD,0)
    print('PASS personalized preferences, pause, context undo, privacy')
    for w in ['shi','shijian','huiyi','shijie','nihaoo']:
        print(w,len(choices(w)),choices(w)[:4])
    assert not choices('you') and choices('you',1)
    assert not choices('hello') and not choices('hello2')
    assert len(choices('shi'))==27
    for i,v in enumerate(choices('shi')):
        pick('please shi',i,v)
        test('please '+v,'please shi',8)
    assert choices('huiyi')[:2]==['会议','回忆']
    pick('huiyi',1,'回忆');test('huiyi','回忆');test('hui','回忆',120)
    pick('huiyi',1,'会议');test('会议','huiyi',8)
    assert choices('huiyi')[0]=='回忆'
    for w in ('Can you help me','Can you','I think','I think 这个 solution','important','function','class','return',
              'user_name','pinYin','https://example.org/nihao',r'C:\zhou\nihao','my.nihao'):
        assert not choices(w), (w,choices(w))
    test('I think zhege','I think 这个 ')
    test('I think 这个 solution henhao','I think 这个 solution 很好 ')
    test('帮我check','帮我 check ')
    test('帮我 check yixia','帮我 check 一下 ')
    test('woyouyigewenti','我有一个问题')
    test('woxiangyongzhongwenheyingwenhunheshuru','我想用中文和英文混合输入')
    test('我you','我有')
    assert not choices('Can you') and not choices('you')
    for w,v in [('nh','你好'),('wzd','我知道'),('ms','没事'),('wsm','为什么'),('zhognwne','中文'),
                ('xainzaizhongwne','现在中文'),('nihoazhongwne','你好中文')]:
        assert choices(w)[0]==v,(w,choices(w))
    for w,v in [('zongwen','中文'),('zongguo','中国'),('sijie','世界')]:
        assert choices(w)[0]==v,(w,choices(w))
    assert '行' in choices('xin')[:9]
    test('你好','你好，',188);test('hello','hello',188)
    test('zhognwen','中文');test('zhognwen','中文')
    with reg.CreateKey(reg.HKEY_CURRENT_USER,r'Software\DuoType') as prefs:
        def pref(field,value):reg.SetValueEx(prefs,field,0,reg.REG_DWORD,value)
        pref('Names',1)
        assert choices('zhangwei')[0]=='张伟',choices('zhangwei')
        pref('Names',0);pref('Fuzzy',0);pref('Correct',0);pref('Short',0)
        assert not choices('nh') and not choices('zhognwne')
        assert choices('zongwen')[:1]!=['中文']
        assert choices('zhognwen')[0]=='中文'
        pref('Short',1);pref('Fuzzy',1);pref('Correct',1)
        pref('English',1);assert not choices('zhongwen');pref('English',0)
        pref('Code',1)
        for w in ['return','function','ms','class','let x = nihao','foo.nihao']:assert not choices(w)
        pref('Code',0);pref('Punctuation',2);test('nihao','你好,',188)
        pref('Punctuation',1);test('hello','hello，',188)
        pref('Punctuation',0)
        with reg.CreateKey(prefs,'Phrases') as phrases:
            assert reg.QueryValueEx(phrases,'zhognwen')[0]=='2|A|中文'
            reg.SetValueEx(phrases,'bwcyx',0,reg.REG_SZ,'1|A|帮我 check 一下')
            assert '帮我 check 一下' in choices('bwc')[:9],choices('bwc')
            test('bwc','帮我 check 一下',120)
        with reg.CreateKey(prefs,'HotA') as hot:
            reg.SetValueEx(hot,'reciceshi',0,reg.REG_SZ,'热词测试')
            pref('HotSlot',1)
            assert '热词测试' in choices('reciceshi')[:9]
            pref('HotSlot',0)
    print('PASS mixed input, English protection, names, aliases, fuzzy, two edits, hot terms, punctuation, memory')
    with reg.OpenKey(reg.HKEY_CURRENT_USER,r'Software\DuoType\Phrases') as key:
        print(reg.QueryValueEx(key,'huiyi'))
        assert reg.QueryValueEx(key,'huiyi')[0]=='3|C|回忆'
        names=[reg.EnumValue(key,i)[0] for i in range(reg.QueryInfoKey(key)[1])]
        assert 'nihaoo' not in names and 'important' not in names
    print('PASS')
finally:
    assert redirect(h,None)==0
    k.Close()
    for suffix in [r'\Software\DuoType\Contexts',r'\Software\DuoType\Phrases',r'\Software\DuoType\HotA',r'\Software\DuoType',r'\Software','']:
        try:reg.DeleteKey(reg.HKEY_CURRENT_USER,temp+suffix)
        except FileNotFoundError:pass

