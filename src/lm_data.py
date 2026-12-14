"""Build-time validation shared by the desktop and browser packages."""
import struct,re
from pathlib import Path
def model():
    data=Path('build/local-lm.bin').read_bytes()
    magic,v,w,scale=struct.unpack_from('<4sIII',data)
    if magic!=b'DLM1' or w!=64 or not(1<v<=65535) or scale<1 or len(data)!=16+131072+128+v*(4+9*w):
        raise ValueError('Invalid model')
    if max(struct.unpack_from('<65536H',data,16))>=v:raise ValueError('Bad character index')
    return data

def topics():
    rows={}
    for line in Path('src/lm-topics.tsv').read_text(encoding='utf-8-sig').splitlines():
        if not line.strip() or line.startswith('#'):continue
        key,word,clues=line.strip().split('\t')
        if not re.fullmatch('[a-z]{2,30}',key) or not re.fullmatch('[一-鿿]{1,9}',word):raise ValueError(line)
        tokens=clues.split()
        if not all(re.fullmatch('[一-鿿]{1,10}',c) for c in tokens):raise ValueError(line)
        rows.setdefault((key,word),[]).extend(tokens)
    # Cues in this supplement are reusable semantic anchors, not full inputs.
    for k,w,cues in [('shijian','时间','会议 预约 约定 确认 商定 发车 航班 具体 到达 开始 结束 出发'),
                     ('youjian','右键','鼠标 点击 单击 光标 菜单 双击 触控板 按下 键盘'),
                     ('youjian','邮件','发送 发给 收到 未读 邮箱 查收 转发 附件 回复 收件箱'),
                     ('jingli','经理','公司 部门 主管 产品 餐饮 销售 大堂 客户 项目 店铺 人事 职位'),
                     ('jingli','经历','难忘 亲身 人生 亲历 求职 实习 过往 成长 个人 过去 一段'),
                     ('jingli','精力','耗费 耗尽 体力 充沛 有限 时间 集中 足够 耗时 分散')]:
        rows.setdefault((k,w),[]).extend(cues.split())
    return [(k,w,' '.join(dict.fromkeys(cs))) for (k,w),cs in sorted(rows.items())]
