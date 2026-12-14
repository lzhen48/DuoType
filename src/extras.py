"""Extra entries for personal DuoType. Keys prefixed by a symbol only ever participate in full-token lookup."""
from collections import defaultdict
import re

def extra(words,phrases,chars,syllable,add,priors,Path):
    initials=defaultdict(dict)
    def ab(k,w,score):
        if k.isascii() and k.isalpha() and len(k)>1:
            initials[k][w]=min(initials[k].get(w,100),score)
    aliases=defaultdict(dict)
    def alias(key,v,s):
        if len(key)<=30:
            aliases[key][v]=min(s,aliases[key].get(v,100))
    def fuzzy(parts,w,c):
        # Only mutate at a syllable boundary, never arbitrary English substrings.
        if len(parts)>5 or c>13.7:return
        for i,p in enumerate(parts):
            if p.startswith(('zh','sh','ch')): other=p[0]+p[2:]
            elif p.startswith(('z','s','c')):other=p[0]+'h'+p[1:]
            else: other=''
            for alt in [other,p[:-1] if p.endswith(('ing','eng','ang')) else p+'g' if p.endswith(('in','en','an')) else '']:
                if alt:
                    alias('@'+''.join(parts[:i]+[alt]+parts[i+1:]),w,c)
    for py,items in phrases.items():
        parts=list(map(syllable,py.split(',')))
        if not all(parts):continue
        key=''.join(parts)
        if key not in words:continue
        for w,_ in items[:6]:
            if w not in words[key]:continue
            c=words[key][w]
            ab(''.join(p[0] for p in parts),w,c-.8*(len(parts)-2))
            fuzzy(parts,w,c)
    for p in chars:
        key=syllable(p)
        if key and key in words:
            for w,c in list(words[key].items()):
                if len(w)==1:fuzzy([key],w,c)
    for row in '''
nh 你好 你会 你还 年后 女孩
wzd 我知道 我真的 我在等
ms 没事 马上 面试 模式 描述
wsm 为什么 我说明
nhm 你好吗
wy 我有 我要 我也
wyygwt 我有一个问题
bw 帮我 不完
xy 需要
hzy 很重要
zg 这个 中国
nkm 你看吗
kym 可以吗
ky 可以
wx 我想 微信
wxw 我想问
zk 再看
zt 昨天
jt 今天
mt 明天
mtj 明天见
xz 现在
xzwy 现在我要
zw 中文 中午
yw 英文 因为
zyw 中英文
wjd 我觉得
gyx 改一下
gzyx 关注一下
yx 一下 也许
wbd 我不懂
hy 会议 回忆 欢迎
kh 开会 客户
sj 时间 事件 世界 手机 设计
ss 试试 事实 实施
xx 谢谢 信息 学习
xxn 谢谢你
zj 再见 自己
mwt 没问题
my 没有
sm 什么
zmy 怎么样
zm 怎么
dbq 对不起
bhys 不好意思
hhd 好好的
hd 好的
hh 很好 哈哈
xw 希望 下午
sf 是否
dz 地址
mgb 没搞懂
rj 软件
wxt 我想听
xg 修改
zy 重要 注意
wj 文件 问卷
yj 邮件 意见
qr 确认
bz 帮助 备注
qw 请问
qbw 请帮我
zjs 这件事
yjs 一件事
zn 智能
srf 输入法
zdsr 自动输入
zdy 自定义
zdh 自动化
jsq 计算器
bj 北京 编辑
sh 上海 时候 生活
gz 工作 广州
ys 意思
zs 这是 知识 真实
nz 你在
py 拼音 朋友
pyq 朋友圈
jz 记住
wsy 我是要
ws 我是 晚上
wxy 我需要
gm 购买
wd 我的 文档
wf 无法
xzz 现在在
'''.strip().splitlines():
        k,*forms=row.split()
        for rank,w in enumerate(forms):
            if re.fullmatch('[一-鿿]+',w): ab(k,w,rank*.1)
    useful=sorted((k for k in initials if initials[k]),key=lambda k:min(initials[k].values()))[:11000]
    rows=[]
    for k in sorted(useful):
        vals=sorted(initials[k],key=initials[k].get)[:18]
        rows.append(k+' '+' '.join(vals))
        for w in vals:alias('~'+k,w,initials[k][w])
    Path('build/abbr.txt').write_text('\n'.join(rows),encoding='utf8')
    # Separate surname / given-name syllable tables so normal input is unaffected.
    family='赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜戚谢邹喻柏水窦章云苏潘葛奚范彭郎鲁韦昌马苗凤花方俞任袁柳唐罗薛伍余米贝姚孟顾尹江钟徐邱高林梁杜萧肖黄汪田董徐胡郭曾邓刘杨廖蔡范丁叶段莫宋程陆贾乔侯崔谭易包段石夏戴卢邵赖邢雷白黎毛万赖赖武郝孔熊龙康周安龚韦赖贺温姜严常文成倪汤金洪柯于廖傅顾钟许卓赖兰陈王'
    given='伟芳娜敏静丽强磊军洋勇艳杰娟涛明超秀霞平刚桂英华慧欣佳怡俊宇浩然子涵梓轩辰一诺博文雪雨欣思彤琳悦雅琪梦瑶晨阳小晓天美欣嘉豪凯瑞宁泽睿欣峰旭航志新辉鹏飞龙东楠玉成清妍云帆诗雅佳亮远雪若欣婷萌晨曦俊熙浩宇嘉怡佳宁雨晴慧颖可馨浩铭宇轩安然星辰紫涵妤欣怡文卓颖浩宇明伟勇静涛杰欣鹏雨晴鸿骏翔宇瑾浩辰晨雨泽楠景瑞晨茜雅涵嘉悦哲峻萌依思源悦佳舒翔晗蓝盈琳琪敏晨一凡奕然熙佳豪梓轩梓涵铭思涵逸轩璐靓荣建国芳晓彤耀强德庆海文平玉光婷妍钰琪妍安子昊博健志涵丽莎承宇涛'
    for p,vals in chars.items():
        k=syllable(p)
        if not k: continue
        freq={w for w,_ in vals}
        for prefix,order in [('#',family),('%',given)]:
            for rank,c in enumerate(order):
                if c in freq:alias(prefix+k,c,rank/100)
    for py,name in [('zeng','曾'),('shan','单'),('qiu','仇'),('ou','区'),('xie','解'),('zhai','翟'),('ouyang','欧阳'),('sima','司马'),('zhuge','诸葛'),('shangguan','上官')]:
        alias('#'+py,name,0)
    for key,vals in aliases.items():
        words[key]=dict(sorted(vals.items(),key=lambda pair:pair[1])[:27])
    print('Abbreviations:',len(rows),'other variants:',len(aliases)-len(rows))

