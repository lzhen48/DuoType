"""Build the read-only vocabulary. Run from the parent of src/."""
import hashlib, json, math, struct, tarfile
from extras import extra
from pathlib import Path
from collections import defaultdict

archive = Path('pinyin.tar.gz')
english = Path('english.txt')
assert hashlib.sha256(archive.read_bytes()).hexdigest() == '83f76c19a389742523343452066af0facee7a5b878443d71b736f68679abcd56'
assert hashlib.sha256(english.read_bytes()).hexdigest() == '9c965d384526facc59260e94f8ccff1582633fa385004abe1455ed457062acbc'
with tarfile.open(archive) as src:
    def read(name):
        return json.load(src.extractfile('Pinyin2Hanzi-0.1.1/Pinyin2Hanzi/data/'+name+'.json'))
    chars = read('dag_char')
    phrases = read('dag_phrase')
    transitions = read('hmm_transition')['data']
    starts = read('hmm_start')['data']
    emission = read('hmm_emission')['data']

words = defaultdict(dict)
def add(key, word, cost):
    if len(key) > 30 or len(word)>9 or not key.isascii() or not key.isalpha() or not all(0x3400 <= ord(c) <= 0x9fff for c in word):
        return
    words[key][word] = min(words[key].get(word,100),cost)

def syllable(s):
    if s in ('jve','qve','xve','yve'): return s.replace('v','u')
    if (len(s) < 2 and s not in ('a','e','o')) or s in ('ch','zh','sh','null'): return ''
    return s

priors = {}
for py, values in chars.items():
    key = syllable(py)
    if not key: continue
    for c, value in values[:32]:
        p = max(2e-8,(value-.1)*.12,starts.get(c,0)*.48)
        cost = -math.log(p)
        priors[c] = min(priors.get(c,18),cost)
        add(key,c,cost - math.log(max(0.015,emission.get(c,{}).get(py,1))))

for py, values in phrases.items():
    parts = list(map(syllable,py.split(',')))
    if not all(parts): continue
    for word, value in values[:9]:
        if len(word)!=len(parts) or len(word)>9: continue
        cost = -math.log(max(1e-7,(value-.2)*.005)) + 1.8*(len(word)-2)
        add(''.join(parts),word,cost)

# Conversational vocabulary, common single-character choices and computing terms.
for item in '''
wo我 ni你 ta他 hao好 ma吗 ne呢 a啊 ba吧 le了 zhe这 na那 zai在 de的 shi是 you有 hen很
bu不 ye也 dou都 he和 jiu就 hai还 yao要 hui会 xiang想 shuo说 wen问 zai在 zuo做 dui对
yong用 ge个 na那 qu去 ya呀 wo我 zenme怎么 en嗯 mei没 ji几 jian见 deng等 keyi可以 yong用
'''.split():
    key=''.join(c for c in item if c.isascii())
    add(key,item[len(key):],min(5.0,priors.get(item[len(key)],8)-.35))
for item in '''
nihao你好 ninhao您好 xiexie谢谢 zaijian再见 meiwenti没问题 wending稳定 wanshanghao晚上好 zaoshanghao早上好
zhongwen中文 yingwen英文 zhongyingwen中英文 hunyong混用 hunhe混合 shuru输入 shurufa输入法 pinyin拼音
qiehuan切换 yuyan语言 zhongying中英 zhongguo中国 hanyu汉语 dianying电影 daima代码 yingyong应用
fasong发送 fage发个 wokan我看 yijianshi一件事 zhejianshi这件事 najianshi那件事
keyima可以吗 keyi可以 zenmeyang怎么样 weishenme为什么 woxiang我想 bangwo帮我 bangmang帮忙
mingtian明天 jintian今天 zuotian昨天 xianzai现在 jianmian见面 kaihui开会 huiyi会议 youkong有空
xiangyao想要 xuyao需要 youxie有些 shihou时候 youshihou有时候 shijian时间 chifan吃饭 xiaban下班
zaima在吗 haode好的 zhege这个 nage那个 yixia一下 dengyixia等一下 kanxia看下 kankan看看
zhongyao重要 henhao很好 taihao太好 shenme什么 zaishuo再说 gongzuo工作 xuexi学习 xihuan喜欢
qing请 qingwen请问 qingbang请帮 pengyou朋友 duibuqi对不起 buhaoyisi不好意思 shouji手机 diannao电脑 xiaoxi消息
wendang文档 wenjian文件 youjian邮件 lianjie链接 xiugai修改 xiangmu项目 ceshi测试 banben版本
shuju数据 wangzhan网站 chengxu程序 xiazai下载 sheji设计 xuqiu需求 wenti问题 gongneng功能
chuangjian创建 fanyi翻译 jieshi解释 gaosu告诉 yiqi一起 xiezuo写作 mingbai明白 rangwo让我
woyou我有 yige一个 yidian一点 nishuo你说 shiyong使用 zhineng智能 ziji自己
zidong自动 jiucuo纠错 cuowu错误 dazi打字 xianzai现在 bianji编辑 paiming排名 jiyi记忆
jintian今天 tianqi天气 bucuo不错 zhidao知道 meishi没事 dajia大家 changyong常用
changjing场景 xinwen新闻 xinxin信心 mingzi名字 wangshang网上 juede觉得 keyi可以
gaixia改下 gaiyixia改一下 shijian时间 queren确认 xiangfa想法 yiding一定
gaijin改进 wanquan完全 wancheng完成 zenmeban怎么办 keyima可以吗
jihua计划 xiawu下午 wangluo网络 shifou是否 bangmang帮忙 shuru输入
zaiyici再一次 yihou以后 yigege一个个 ganjue感觉 feichang非常 buhaoyong不好用
zheyang这样 zhongdian重点 kongge空格 jianpan键盘 wucuo无错 moshi模式
shezhi设置 yijian意见 shangban上班 nimen你们 huida回答
dagai大概 yaoshi要是 nengbuneng能不能 keyibukeyi可不可以
faxian发现 chuli处理 kefu客服 yuyan语言 yuyin语音 baocun保存
feichangchang非常长 henchang很长 changjuzi长句子 changju长句 feichangchangde非常长的
dayige打一个 dayihang打一行 shuruyige输入一个 duanluo段落 juzi句子
shibie识别 shibiebudao识别不到 shibiebuchulai识别不出来 buyao不要 bushiyong不使用
buyongkongge不用空格 bujiakongge不加空格 keyishibie可以识别 nengbunengshibie能不能识别
'''.lower().split():
    key=''.join(c for c in item if c.isascii())
    if len(key)<len(item): add(key,item[len(key):],7.1+(len(item)-len(key)-2)*2.5)

# Prefer established homophones over accidental character combinations.
for row in [
    'huiyi 会议 回忆 会意 悔意 会以 灰衣',
    'shijian 时间 事件 实践 世间 始建 试件 十件 识见 诗笺',
    'shijie 世界 时节 师姐 视界 石阶 使节 市街 世杰 十诫',
    'yijian 意见 一件 一间 一见 一键 异见 已见 臆见 一建',
    'shishi 实施 事实 试试 实时 适时 时时 时事 世事 事事',
    'jianyi 建议 简易 检疫 坚毅 谏议',
    'jiyi 记忆 技艺 机翼 几亿 极易',
    'yiqi 一起 仪器 一期 义气 一气 遗弃 一齐 意气',
    'jilu 记录 纪录 记路',
]:
    key,*forms=row.split()
    for rank,word in enumerate(forms):
        add(key,word,7.15+.21*rank)
protect=set(english.read_text().split())
protect.update(Path('src/english-extra.txt').read_text(encoding='utf-8').split())
protect.update('''app apps codex chatgpt openai ai api ok hi hey yo oh hmm um ha haha lol hehe haha yep yeah
gonna wanna gonna gotta nah wanna banana mango ping pong hang bing hehe mama papa email wifi sync ui ux
emoji github git yep gonna hello am me you he she i china chinese english mixed mixing pinyin typing multilingual
kelvin python java data desktop linux mac windows zoom teams slack notion chat doc docs demo online offline
canva can taiwan menu mine day link line idea piano ago nice login ping logo ding sing done money june sun
fine final late date time changelog changeme game fan die tie lie hung sang bang hang gang song man men long than
shanghai beijing hongkong india canada maine soon main lane mail go gaming shoe chai tea say mind nope
'''.split())
protect.difference_update('ni wo shi zai zhe hao zhong wen de ta dui yi ge ma ba le ne mei na en wo ye yao hen'.split())
for key in protect:
    if key.isascii() and key.isalpha(): words[key]

Path('build').mkdir(exist_ok=True)
extra(words,phrases,chars,syllable,add,priors,Path)
# Reusable word groups for verb complements, weekdays, time and place names.
for item in '''
woxiangba我想把 keyiba可以把 qingba请把 liaoyiliao聊一聊 shiyishi试一试
zaishi再试 zaishiyici再试一次 yijingshoudao已经收到 shoudaoni收到你
gaidao改到 juzili句子里 hekafei喝咖啡 hecha喝茶 haishicha还是茶
changchunshi长春市 nanjingshi南京市 changjiangdaqiao长江大桥
shijidian是几点 xingqiji星期几 shixingqiji是星期几 dazishi打字时
woxiangyong我想用 hunheshuru混合输入
'''.split():
    key=''.join(c for c in item if c.isascii())
    word=item[len(key):]
    add(key,word,6.6+1.55*(len(word)-2))
for phase,han in [('shangwu','上午'),('xiawu','下午'),('wanshang','晚上'),('zaoshang','早上'),('zhongwu','中午')]:
    for hour in 'yi一 liang两 san三 si四 wu五 liu六 qi七 ba八 jiu九 shi十 shiyi十一 shier十二'.split():
        key=''.join(c for c in hour if c.isascii())
        add(phase+key+'dian',han+hour[len(key):]+'点',9.1)
# Give the lattice whole words and high-confidence context pairs as well as
# the explicit final-token ranking used by the editors. A prefix or suffix
# can then be part of a much longer unbroken pinyin sentence.
readings={}
for k,table in words.items():
    if not k.isalpha():continue
    for w,c in table.items():
        if len(w)==1 and (w not in readings or c<readings[w][0]):readings[w]=(c,k)
special={'银行':'yinhang','工作':'gongzuo','音乐':'yinyue','这个':'zhege','那些':'naxie',
         '个':'ge','写个':'xiege','找个':'zhaoge','打到':'dadao','真的':'zhende','好':'hao',
         '觉得':'juede','真是':'zhenshi','长':'chang','看得':'kande','气得':'qide','练习':'lianxi'}
bundles=set()
for line in Path('src/slang.tsv').read_text(encoding='utf-8-sig').splitlines():
    if not line or line.startswith('#'):continue
    key,word,level,*hints=line.split('\t')
    if level!='0' and key!='yyds' and not key in protect:
        add(key,word,(7.25 if level=='2' else 9.4)+2.1*(len(word)-2))
    for clue in ' '.join(hints).split():
        if clue.isascii() or len(clue+word)>9 or key=='yyds':continue
        py=special.get(clue) or ''.join(readings.get(h,(0,''))[1] for h in clue)
        if not py or len(py+key)>30 or not all(h in readings for h in clue):continue
        add(py+key,clue+word,5.65+1.55*(len(clue+word)-2))
        bundles.add((py+key,clue+word))
for item in 'zhaogefan找个饭 zhaoge找个 lianxi练习 woxiang我想 henyou很有 chifandazi吃饭搭子 fandazi饭搭子'.split():
    spelling=''.join(c for c in item if c.isascii())
    add(spelling,item[len(spelling):],6.9+1.4*(len(item)-len(spelling)-2))
print('Added',len(bundles),'context pairs for continuous pinyin')
from lm_data import topics
import re
for item in Path('src/lm-phrases.txt').read_text(encoding='utf8').split():
    key,word=re.fullmatch(r'([a-z]+)([一-鿿]+)',item).groups()
    add(key,word,7.35+1.45*(len(word)-2))
for key,word,cues in topics():
    if word not in words[key]:add(key,word,11.1+1.6*(len(word)-2))
# The reading kuai is largely restricted to compounds such as 会计.
# Keep complete word edges intact and penalise only the isolated reading.
if '会' in words['kuai']:words['kuai']['会']+=4
for token in 'shi是 hui会 xiang想 ke可 hao好 yao要 neng能 gai该 xing行 dui对 gan敢 qu去 lai来'.split():
    add(token[:-1]+'bu'+token[:-1],token[-1]+'不'+token[-1],7.8)
for token in 'chang长 da大 hao好 xiao小 duo多 kuai快 man慢 gao高 yuan远 zhong重 nan难 duan短 xin新 jiu久'.split():
    add('hen'+token[:-1]+'de','很'+token[-1]+'的',8.1)
for token in 'hetang荷塘 gongyuan公园 xuexiao学校 chaoshi超市 loushang楼上 jiudian酒店 menkou门口 shudian书店'.split():
    add('zai'+token[:-2],'在'+token[-2:],8.7)
# Supplemental conversational trigrams and short collocations. Preserve
# short English words, established alternatives, and explicit overrides.
if Path('build/talk.tsv').exists():
    for line in Path('build/talk.tsv').read_text(encoding='utf8').splitlines():
        key,word,count=line.split('\t')
        if key in protect or key in words and word in words[key]:continue
        add(key,word,max(7.6,11.3-.88*math.log(int(count)/5))+2.35*(len(word)-2))
# Data is memory-mapped by Windows as part of the DLL so processes share pages.
index=bytearray()
payload=bytearray()
for key, group in sorted(words.items()):
    choices=sorted(group.items(),key=lambda p:p[1])
    index+=struct.pack('<I',len(payload))
    payload+=key.encode()+b'\0'+bytes([len(choices),int(key in protect)])
    for word,cost in choices:
        payload+=struct.pack('<Bhh',len(word),round(cost*256),round(priors.get(word[0],10)*256))
        payload+=word.encode('utf-16-le')
index+=struct.pack('<I',len(payload))
while len(payload)%4: payload.append(0)
pairs=bytearray()
for x,group in sorted(transitions.items()):
    for y,p in sorted(group.items()):
        if len(y)!=1 or len(x)!=1 or p<.00003 or max(ord(x),ord(y))>65535: continue
        pairs+=struct.pack('<IH',ord(x)*65536+ord(y),round(-math.log(p)*256))
data=struct.pack('<II',len(words),len(pairs)//6)+index+payload+pairs
Path('build').mkdir(exist_ok=True)
Path('build/words.bin').write_bytes(data)
print(len(words),sum(len(x) for x in words.values()),len(pairs)//6,len(data))



