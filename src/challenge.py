"""Cold-start accuracy and stress tests from the extracted project root (64-bit Python + Node).
No user dictionary, installation, UI or network. Results are under build/.
Run python src/challenge.py release. Failure to preserve a prefix, select or undo is fatal.
Accuracy on ambiguous synthetic errors is measured separately and is not a pass/fail gate.
"""
from pathlib import Path
import ctypes as c, random, sys, json, subprocess, time, statistics, re, hashlib
out=Path('build')
tag=sys.argv[1] if len(sys.argv)>1 else 'release'
assert re.fullmatch('[a-zA-Z0-9_-]+',tag)
cases=[]
def add(group,raw,want=None,kind='top'):
    cases.append(dict(group=group,raw=raw,want=want,kind=kind))
def phrases(group,source):
    for line in source.strip().splitlines():
        raw,want=line.strip().split('|')
        add(group,raw,want)
phrases('中英连写',"""let's confirmshijian|let's confirm时间
Let’s confirmshijian|Let’s confirm时间
Please CONFIRMshijian|Please CONFIRM时间
Let's confirm shijian|Let's confirm 时间
nowiamtypinginenglishxianzaiwoxiangyongzhongwen|nowiamtypinginenglish现在我想用中文
let's confirmmingtiandehuiyi|let's confirm明天的会议
meetingmingtian|meeting明天
Can you helpmecheckyixia|Can you helpmecheck一下
I think 这个 solutionhenhao|I think 这个 solution很好
帮我checkyixia|帮我check一下
pleaseconfirmshijian|pleaseconfirm时间
designkeyigaiyixia|design可以改一下
featurehenzhongyao|feature很重要
updatewenjian|update文件
nowwoxiangyongzhongwen|now我想用中文
reviewzhegefang'an|review这个方案
今天的 meetinghuiyi|今天的 meeting会议
feedbackwenti|feedback问题
试一下，checkyixia|试一下，check一下""")
phrases('独立长句',"""woxiangwenniyigewenti|我想问你一个问题
xianzaiwoxiangyongzhongwen|现在我想用中文
woxianzaiyaodayigehenchangdejuzi|我现在要打一个很长的句子
woxiangshuruyigefeichangchangdejuzi|我想输入一个非常长的句子
woxiangbayingwenhezhongwenfangzaiyiqishuru|我想把英文和中文放在一起输入
woxiwangkeyibuyongqiehuanshurufa|我希望可以不用切换输入法
jintianwanshangnixiangchishenme|今天晚上你想吃什么
mingtianshangwushidianwomengongsiyaokaihui|明天上午十点我们公司要开会
niyoumeiyoushijiangenwoliaoyiliao|你有没有时间跟我聊一聊
nengbunengbangwoquerenyixiamingtiandehuiyishijian|能不能帮我确认一下明天的会议时间
jintiantianqihenhaowomenyiqiqugongyuansanbuba|今天天气很好我们一起去公园散步吧
ruguomingtianxiayuwomenjiubuchuqule|如果明天下雨我们就不出去了
wojidezuotiannishuohaixiangzaishiyici|我记得昨天你说还想再试一次
zhegegongnengduiwolaishuofeichangzhongyao|这个功能对我来说非常重要
qingbazuixindewenjianfageiwo|请把最新的文件发给我
qingbangwojianchayixiazhegewenjian|请帮我检查一下这个文件
woyijingshoudaonideyoujianle|我已经收到你的邮件了
jinwanwokenenghuichidaoshifenzhong|今晚我可能会迟到十分钟
jintianxiabanhouwozhixianghuijiaxiuxi|今天下班后我只想回家休息
womenkeyibamingtiandehuiyig aidaoxiawuliangdianma|我们可以把明天的会议改到下午两点吗
wozhengzaiceshizhegeshurufashibushizhen dehaoyong|我正在测试这个输入法是不是真的好用
dangwobuyongkonggedazideshihou|当我不用空格打字的时候
woxiangzhijiedazibuyongmeicidouqiehuan|我想直接打字不用每次都切换
nihaoqingwennizhidaozhegewentizenmejiejue ma|你好请问你知道这个问题怎么解决吗
zhongwenheyingwenkeyizaitongyigejuzilihunyong|中文和英文可以在同一个句子里混用
wojin tianhenlei danshihaishiyaojixugongzuo|我今天很累但是还是要继续工作
nixihuanhe kafeihaishicha|你喜欢喝咖啡还是茶
zhuangzizaihetangbiansanbu|庄子在荷塘边散步
nanjingshichangjiangdaqiao|南京市长江大桥
yanjiushengmingdeqiyuan|研究生命的起源
changchunshidechuntianhenmei|长春市的春天很美
xian zaishijidian|现在是几点
woxiangzhaogefandazi|我想找个饭搭子
mingtiandehuiyishijianqueding lema|明天的会议时间确定了吗
bushiyongkonggeyeshibiebudaozhongwen|不使用空格也识别不到中文
jin tian shi xingqiji|今天是星期几""".replace(" ",""))
phrases('语境辨义',"""正在参加huiyi|正在参加会议
美好的huiyi|美好的回忆
工作huiyi|工作会议
童年huiyi|童年回忆
历史shijian|历史事件
北京shijian|北京时间
付诸shijian|付诸实践
刚刚发生的突发shijian|刚刚发生的突发事件
学校什么时候fangjia|学校什么时候放假
上海fangjia|上海房价
练习dazi|练习打字
想找个饭dazi|想找个饭搭子
写个dazi|写个大字
鼠标youjian|鼠标右键
查收youjian|查收邮件
办公楼里的员工都想tangping|办公楼里的员工都想躺平
请把衣服tangping|请把衣服烫平
拿熨斗把衬衫tangping|拿熨斗把衬衫烫平
上班moyu|上班摸鱼
海鲜moyu|海鲜墨鱼
用键盘dazi|用键盘打字
登录zhanghao|登录账号
我you|我有
早餐后喝kafei|早餐后喝咖啡
午can|午餐
完美的shijian|完美的时间
查明zhenxiang|查明真相
请给我一个anli|请给我一个案例
给你anli|给你安利
突然想起学生时代的huiyi|突然想起学生时代的回忆""")
phrases('网络词',"""xianyanbao|显眼包
juejuezi|绝绝子
pofang|破防
neijuan|内卷
tangping|躺平
dazishi|打字时
kangedouyin|看个抖音
woxiangbailan|我想摆烂
wozaishangbanmoyu|我在上班摸鱼
hajimi|哈基米
ganfanren|干饭人
zhendejiade|真的假的
banwei|班味
yishenbanwei|一身班味
yyds|永远的神
shangbanhaishixiangmoyu|上班还是想摸鱼
zhegefenweigantaihaole|这个氛围感太好了
jin tianxingqisi|今天星期四
wozhendebengbuzhule|我真的绷不住了
woyaoq u chigua|我要去吃瓜""".replace(' ',''))
phrases('容错和模糊音',"""zhognwen|中文
zhognwne|中文
zongwen|中文
sijie|世界
zongguo|中国
sijian|时间
sanban|上班
suru|输入
nihoa|你好
xainzai|现在
xainzaizhongwne|现在中文
nihoazhongwne|你好中文
woyouyigewent i|我有一个问题
xianzaiwoxiangyongzhognwen|现在我想用中文
woxiangyognzhongwenheyingwenhunheshuru|我想用中文和英文混合输入
woxiangyongzhongwneheyingwenhunheshuru|我想用中文和英文混合输入
woxiangshuruyigehenchangdejuiz|我想输入一个很长的句子
woxiangyongzhongwneheyingwenhunheshr u|我想用中文和英文混合输入
woyouyigewentin|我有一个问题n
woyouyigewentizh|我有一个问题zh
zhongwenpinyingshurufa|中文拼音输入法
nh|你好
ms|没事
wsm|为什么
wzd|我知道""".replace(' ',''))
for raw in ['confirm','confirmation','Confirmations','confirmed','confirming','confirmtime','confirmations','pleaseconfirm','thankyou',
            'Can you help me','I think','I can','call me','my family','Can you','Do you','how are you','let’s do this','howdy',
            'one more thing','sending','checking','reviewing','Helpdesk','reactive','designing','meetingnotes','running',
            'interesting','assignment','directory','nominal','testing','internationalization','manager','information',
            'machinelearning','distributed','apple','hello','internal','update','windows','something','sometime','cool',
            'javascript','learning','artificial','laughing','thinking','incoming','shipping','Python','early','healthy','confirmationnumber',
            'a happy ending','goodmorning','happening','please check','anywhere','sometimes','assumption','chinese','may','many',
            'schedule','GitHub','automation','featuredesign','teamwork','troubleshooting','conversation','composition','continuous',
            'let’s confirm','English','design','deployment','presentation','singing','translation','understanding','yesterday']:
    add('英文保护',raw,'','none')
for raw in [r'C:\Users\Demo\nihao',r'D:\project\confirmshijian','https://example.org/shijian','foo@nihao',
            'user+tag@confirmshijian','contact@example.nihao','obj.nihao','employee_id','test_nihao',
            'inputMethod','userName','test123nihao','JSON.stringify','localhost:8080/nihao','0x123nihao','my-app/nihao',
            'function','return','const','class','document.getElementById','setTimeout','file-name','readme.md','x=shijian',
            'abc#nihao','/opt/data/shijian','2026-12-13','123.456','foo.bar.shijian','if (user_name','arr[0].nihao',
            'nihao1','v2.0.0','https://somewhere.com/confirmshijian','变量user_id','abcd1234']:
    add('网址和标识符',raw,'','none')
# Generated combinations have their own denominator, separate from the curated examples.
for lead in 'confirm check help meeting feature design solution review update message please english test hello'.split():
    for tail,want in [('shijian','时间'),('yixia','一下'),('huiyi','会议'),('mingtian','明天'),('henhao','很好'),('nihao','你好'),('woyouyigewenti','我有一个问题'),('keyigaiyixia','可以改一下'),('woxiangyongzhongwen','我想用中文')]:
        add('连写组合',lead+tail,lead+want)
for k,w in [('nihao','你好'),('zhongwen','中文'),('shijian','时间'),('xianzai','现在'),('yingwen','英文'),
 ('shijie','世界'),('woxiang','我想'),('xiexie','谢谢'),('zaijian','再见'),('shurufa','输入法'),('zhongguo','中国'),
 ('mingtian','明天'),('huiyi','会议'),('pinyin','拼音'),('gongzuo','工作'),('shuru','输入'),('wenjian','文件'),
 ('xuexi','学习'),('jintian','今天'),('wenti','问题')]:
    for i in range(len(k)):
        if i+1<len(k) and k[i]!=k[i+1]:add('交换相邻字母',k[:i]+k[i+1]+k[i]+k[i+2:],w,'typo')
        add('漏一个字母',k[:i]+k[i+1:],w,'typo')
        add('重复一个字母',k[:i]+k[i]+k[i:],w,'typo')
# UTF-16, punctuation, multi-line and length boundaries.
for prefix in ['🙂 ','🔵📘 ','你好。','🙃\n','第一行\r\n第二行\t','中文，','《你好》 ','工作：','数据（','😀'*140+' ']:
    add('多行与符号',prefix+'nihao',prefix+'你好')
for n in (1,2,5,9,12,14):
    add('长句极限','woyouyigewenti'*n,'我有一个问题'*n)
for n in (1,2,3,4):
    add('长句极限','woxiangyongzhongwenheyingwenhunheshuru'*n,'我想用中文和英文混合输入'*n)
for n in [198,199,200]:
    add('长句极限','woyouyigewenti'*14+{198:'wo',199:'hao',200:'keyi'}[n],'我有一个问题'*14+{198:'我',199:'好',200:'可以'}[n])
for n in (225,226,300,1024,8192):
    add('超长保护',('shijian'*1200)[:n],'','none')
r=random.Random(20261213)
for _ in range(500):
    buf=''.join(r.choices('abcdefghijklmnpqrstuvwxyz',k=r.randint(1,72)))
    add('随机健壮性',buf,kind='safe')
for _ in range(220):
    buf=''.join(r.choices(['wo','yao','ai','hao','shu','ru','zhong','wen','zh','shi','jian','de','go','xian','you','me','b','a','y','yi','n','i','🙂','：','。',' ','\n'],k=r.randint(2,24)))
    add('随机健壮性',buf,kind='safe')
for letter in ['a','i','e','n','shi','de','nihao','zhongwen','好','🙂']:
    for n in [31,63,96,140,168,200,201,224,225]:
        add('重复与边界',(letter*225)[:n],kind='safe')
rows=list({(x['group'],x['raw'],x['want']):x for x in cases}.values())
if tag=='english':
    rows=[dict(group='英文词表',raw=k,want='',kind='none') for k in sorted(set((out/'en.txt').read_text().split()))]
if tag.startswith('boundary'):
    cases=[]
    for head in 'work send document help file check update'.split():
        for tail,want in [('shangban','上班'),('shouji','手机'),('sheji','设计'),('shuru','输入'),('shijian','时间'),
                          ('shijie','世界'),('shuju','数据'),('shunli','顺利'),('shoudao','收到'),('shengri','生日')]:
            add('英文复数与声母冲突',head+tail,head+want)
    for head in 'tellme showme helpme sendme canyouconfirm canyoucheck time date'.split():
        for tail,want in [('queren','确认'),('shijian','时间'),('zhongwen','中文'),('woyouyigewenti','我有一个问题')]:
            add('相邻英文词和短词',head+tail,head+want)
    for raw,want in [('canjiagongzuo','参加工作'),('wentihenhao','问题很好'),('bushiyongkongge','不使用空格'),
                     ('cankaowenjian','参考文件'),('canyinjingli','餐饮经理'),('wentihaimeijiejue','问题还没解决'),
                     ('changcheng','长城'),('mingtianshangban','明天上班'),('canjiamingtiandehuiyi','参加明天的会议')]:
        add('拼音边界保护',raw,want)
    rows=cases
if tag=='blind':
    rows=[]
    holdout=Path('src/holdout.tsv')
    print('Holdout SHA256',hashlib.sha256(holdout.read_bytes()).hexdigest())
    for line in holdout.read_text(encoding='utf-8-sig').splitlines():
        if not line or line.startswith('#'):continue
        raw,want=line.split('\t')
        rows.append(dict(group='盲测',raw=raw,want='' if want=='-' else want,kind='none' if want=='-' else 'top'))
    assert len(rows)==len(set(row['raw'] for row in rows))==40
dll=c.CDLL(str((out/'DuoType.dll').resolve()))
no_state=c.create_string_buffer(dll.StateBytes())
def native(raw,check):
    offset=0
    flat=c.create_unicode_buffer(2700)
    start=time.perf_counter_ns()
    n=dll.ListChoices(raw,flat,0,0)
    elapsed=round((time.perf_counter_ns()-start)/1000)
    assert 0<=n<=27
    opts=[flat[100*i:100*i+100].split('\0')[0] for i in range(n)]
    assert len(set(opts))==n and all(opts), (raw,opts)
    prefix=raw
    for i in ({0,n-1} if check and n else [0] if n else []):
        after=c.create_string_buffer(len(no_state))
        result=c.create_unicode_buffer(320)
        removed=dll.PlanChoice(no_state,after,raw,i,result,0)
        assert 0<removed<=len(raw) and result.value==opts[i], (raw,i,removed,opts[i],result.value)
        prefix=raw[:-removed]
        if check:
            undo=c.create_unicode_buffer(320)
            prior=c.create_string_buffer(len(no_state))
            size=dll.PlanEdit(after,prior,prefix+result.value,8,0,undo,0)
            assert size==len(result.value) and prefix+undo.value==raw,('undo',raw,opts[i])
    return [prefix,opts,elapsed]
inputs=[[x['raw'],x['kind'] not in ('typo','none')] for x in rows]
js=subprocess.run(['node','src/browser-audit.cjs'],input=json.dumps(inputs).encode(),stdout=subprocess.PIPE,check=True)
web=json.loads(js.stdout)
assert len(web)==len(rows)
def grade(row,observed):
    pre,choices,us=observed
    hits=[pre+s for s in choices]
    pos=hits.index(row['want'])+1 if row['want'] in hits else 0
    ok=row['kind']=='safe' or (not choices if row['kind']=='none' else pos==1)
    return dict(ok=ok,rank=pos,first=hits[0] if hits else '',total=len(hits),us=us)
for item,w,(raw,check) in zip(rows,web,inputs):
    d=native(raw,check)
    item.update(desktop=grade(item,d),browser=grade(item,w))
dest=out/('challenge-'+tag+'.json')
dest.write_text(json.dumps(rows,ensure_ascii=False,indent=1),encoding='utf-8')
print('Corpus',len(rows),hashlib.sha256(json.dumps(inputs).encode()).hexdigest()[:12])
for group in dict.fromkeys(x['group'] for x in rows):
    batch=[x for x in rows if x['group']==group]
    print(group,len(batch),*[f"{p}: first={sum(x[p]['ok'] for x in batch)}, top3={sum(0<x[p]['rank']<=3 for x in batch)}" for p in ('desktop','browser')])
for p in ['desktop','browser']:
    times=sorted(row[p]['us'] for row in rows if row['kind']!='safe')
    print(p,'warm lookup microseconds p50,p95,max',statistics.median(times),times[int(.95*len(times))],max(times))
print('Saved',dest)
