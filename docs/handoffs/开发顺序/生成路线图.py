"""从原卡、查重清单和验收交接生成排期。只读输入，不修改开发工程。"""
import csv, hashlib, json, re
from pathlib import Path
from collections import defaultdict
from functools import cache
from graphlib import TopologicalSorter
from itertools import combinations

OUT = Path(__file__).resolve().parent
LEAD = OUT.parent
import os
PACK = OUT.parents[2] / 'BotCamp-整合施工包'
def portable(p): return os.path.relpath(p, OUT)
FULL = LEAD / '全切片去重-生效施工清单.csv'
BASE = PACK / '切片排期.csv'
REQ = PACK / '需求追踪.csv'
ASK = PACK / '待决事项.csv'
NAME = 'BotCamp-开发顺序'
ASOF = '2026-12-22'
# 只对同样满足前置的工作排序。阶段用于阅读，不增加整组依赖。
tracks = [
 ('接入电脑上的助手','先核对原站点和私稿，再让用户从设置或聊天接入同一台电脑。暂停后停止新派发，接入不自动授权读文件。',[1,2,3,5,7,9,14,18]),
 ('按任务授权','用一次不外发的业务事件打通回执、重试和断线补读，再让本人决定助手可读哪些资料、能用多少额度。',[6,10,11,12,13,19]),
 ('分工与断线恢复','沿用已有文字稿。让起草和核对各有负责人，恢复时只补未完成的步骤。',[15,16,17,20,21]),
 ('邀请、群聊与交稿','先有双向拉黑与邀请边界，再建群、发送指定版本、点名或私下起草，按共同工作找回搭档。',[22,23,24,25,31,27,28,46]),
 ('消息整理与私人记忆','从置顶、收藏和找回原消息，到按本人意愿保留可撤销的偏好与资料。',[26,29,30,32,33]),
 ('专属助手与定时任务','用选定成果创建专属助手。先私下试跑，另行授权外发，支持停止和补做。',[34,35,36,37,38,39,40]),
 ('发布、作品与联系人','发布后先能举报和复核，再开放指定稿件、主页、联系、分享副本及跨页查找。',[41,47,42,43,44,45,48,49]),
 ('设备、找人与推荐','先核实设备权限和资料来源，再由本人发起寻找。按可见范围推荐、解释和调整结果。',[4,67,68,50,51,8,52,53,54,55]),
 ('代聊与双方同意','本人可接手并决定披露范围。双方同意才建群，能暂停、结束或重新寻找。',[56,57,58,59,60,61,63,64,65,66,62]),
 ('个人版验收','核验本地安装、备份恢复、五条用户旅程与跨账号结果，按个人版范围签收。',[76]),
 ('云端验证与试点','依次验证可逆迁移、管理权限、多节点切换、容量与恢复。最后按承诺范围决定能否试点。',[74,75,77,78,79])
]
# 锚定在已排好的具体卡之后。分支没有固定路径序号。
special = {
 70:(46,'仅在独立项目另行评估或跨区需要时复核。自由协作由 S76 验，不要求创建双人项目。'),
 72:(77,'仅承诺跨区域时安排。先核 S70，再于 S78 前完成跨区验证。'),
 73:(78,'仅承诺系统分享、深链或离线壳等平台能力时，在 S79 前验证相应真机。S50 手动粘贴仍必验。'),
 80:(79,'S79 后出现可测的消费、重放、积压或隔离瓶颈才评估，不预先引入 Kafka 或拆服务。')
}
archive={69:'仅保留圈子与圈规的历史兼容。',71:'仅保留历史商务记录的只读兼容。'}
evidence={
 1:('先核旧证','B00 已验证本机安装、启动与重开。沿用原证据，核对当前入口和环境差额。'),
 2:('先核旧证','B01 已验证本地私稿与许可。核对多入口与存量站点的覆盖范围。'),
 3:('先核旧证','B03 已验本机选句改稿和回执。核对后续预览确认改动及分环境证据。'),
 5:('优先补缺','基线核对后优先完成设备暂停。暂停、取消在途、解绑三者独立。'),
 7:('局部线索','从一次操作重试中串联两次尝试和唯一结果，只保留必要的脱敏信息。'),
 14:('先核旧证','B01、B02 已验文字路径。只补附件、任务归属与纠正等未覆盖部分。'),
 15:('先核旧证','B01、B04.1 已有文字稿、下载和个人定稿证据。核实附件和完整交付边界。'),
 16:('先核旧证','B04.2 已验文字版本对比。补足其他载体和适用环境的差额。'),
 17:('当前部分在修','B04.3 正在修复本机文字路径。签收后沿用同范围证据，新资料审批与 S19 联验。'),
 18:('局部线索','已有单机助手配置线索。核实获准客户端、同一设备从设置或私聊接入，以及取消后保留原话。'),
 19:('局部线索','已有文字资料许可线索。核对设备、用途、文件清单、额度、有效期和撤销。'),
 20:('已排期','B05 首条体验在这里覆盖 F46。F42 仍需按 S20 的完整条件单独留证。')
}
def read(path):
 with path.open(encoding='utf-8-sig',newline='') as f:
  return list(csv.DictReader(f))
def ids(s,letter='S'):
 return re.findall(letter+r'\d{2}',s)
def sid(i):
 return f'S{i:02d}'
def norm(s):
 return '' if s in ['—','无',''] else s
def join(seq):
 return '、'.join(seq) or '无'
def sha(p):
 return hashlib.sha256(p.read_bytes()).hexdigest()
raw,cur,req,dec=map(read,[BASE,FULL,REQ,ASK])
assert len(raw)==len(cur)==80 and len(req)==82 and len(dec)==7
source={r['切片']:r for r in raw}
by={r['编号']:r for r in cur}
assert set(source)==set(by)==set(map(sid,range(1,81)))
deps={s:ids(source[s]['前置']) for s in by}
assert sum(map(len,deps.values()))==175
assert all(set(v)==set(ids(by[s]['直接前置'])) and len(v)==len(set(v)) and set(v)<=by.keys() for s,v in deps.items())
assert len(list(TopologicalSorter(deps).static_order()))==80
@cache
def closure(s):
 return {s}.union(*(closure(p) for p in deps[s]))
@cache
def layer(s):
 return 1+max((layer(k) for k in deps[s]),default=0)
fx=[(f,s) for s,r in by.items() for f in ids(r['主责F'],'F')]
assert len(fx)==82 and set(f for f,s in fx)=={f'F{i:02d}' for i in range(1,83)}
assert sorted(fx)==sorted((r['需求'],r['主责切片']) for r in req)
assert all(set(ids(source[s]['主责需求'],'F'))==set(ids(by[s]['主责F'],'F')) for s in by)
fixed=[sid(i) for _,_,batch in tracks for i in batch]
rank={s:n for n,s in enumerate(fixed,1)}
assert len(fixed)==len(rank)==74 and set(fixed)==closure('S79')
assert set(fixed[:69])==closure('S76')==set(map(sid,range(1,69)))|{'S76'}
assert {s for s in source if source[s]['施工状态']=='已归档'}==set(map(sid,archive))
assert {s for s in source if source[s]['施工状态']=='待判定'}==set(map(sid,special))
for dest,n in [(18,8),(19,14),(21,19),(76,69),(77,27),(78,34),(79,74)]:
 assert len(closure(sid(dest)))==n
 if dest in [18,19,21,76,79]:assert set(fixed[:n])==closure(sid(dest))
for s,cnt,nf in [('S76',53,82),('S77',11,16),('S78',16,25),('S79',53,82)]:
 linked=[(f,k) for f,k in fx if k in closure(s)]
 assert len(linked)==nf and len(set(k for f,k in linked))==cnt
seq=[]
for s in fixed:
 seq.append(s)
 seq.extend(sid(i) for i,(a,_) in special.items() if sid(a)==s)
seq.extend(map(sid,archive))
assert len(seq)==80 and set(seq)==by.keys()
for child,ps in deps.items():
 for p in ps:assert seq.index(p)<seq.index(child),(p,child)
# 验证可选项的每一种触发组合。跨区自动纳入 S70。
for n in range(5):
 for flags in combinations(special,n):
  active=set(fixed).union(*(closure(sid(i)) for i in flags))
  seen=set()
  for s in seq:
   if s in active:
    assert set(deps[s])<=seen
    seen.add(s)
  assert active==seen
  if 72 in flags:assert 'S70' in seen and seq.index('S72')<seq.index('S78')
  if 73 in flags:assert seq.index('S73')<seq.index('S79')
assert seq.index('S79')<seq.index('S80')
phases=[];stage={}
for num,(title,goal,batch) in enumerate(tracks,1):
 keys=list(map(sid,batch))
 phases.append(dict(name=title,goal=goal,keys=keys,span=f'{rank[keys[0]]:02d}'+(f'–{rank[keys[-1]]:02d}' if len(keys)>1 else '')))
 for s in keys:stage[s]=num
decision=defaultdict(list)
for d in dec:decision[d['主责卡']].append(d)
assert all(set(ids(by[s]['未决主项'],'D'))=={d['编号'] for d in decision[s]} for s in seq)
assert sum(int(c['验收条数']) for c in cur)==818
links={}
cards=[]
def tidy(t):
 return t.replace('；','。').replace('：','，').replace('。 ','。').strip('。')
for s in seq:
 i=int(s[1:]);src=source[s];x=by[s]
 kind='主线' if s in rank else ('条件' if i in special else '归档')
 step=f'{rank[s]:02d}' if s in rank else '—'
 pos='主线 '+step if s in rank else '不派工'
 status,note=evidence.get(i,('计划验收' if src['类别']=='放行验收' else '已排期',''))
 if i in special:
  anchor,txt=special[i];pos='S'+f'{anchor:02d} 后';status,note='按条件',txt
 if i in archive:status,note='不派工',archive[i]
 checks=[norm(x['联验与范围']),norm(x['跨卡复验'])]
 ops='。'.join(f'{d["编号"]} {d["待决事项"]}。{d["确认前的验收边界"]}' for d in decision[s])
 item=next((PACK/'执行卡').glob(s+'-*.md'))
 links[s]=item
 cards.append(dict(id=s,title=x['卡名'],step=step,slot=pos,kind=kind,phase=stage.get(s,0),type=src['类别'],status=status,note=note,
    deps=deps[s],need=sorted(closure(s)-{s},key=seq.index),enables=[k for k in seq if s in deps[k]],level=layer(s),
    f=norm(x['主责F']),b=norm(x['里程碑B']),flag=ops,env=x['原包适用范围'],target=tidy(x['平台必保职责']),
    reuse=tidy(norm(x['获准助手复用'])),avoid=tidy(norm(x['剔除或禁建'])),verify=tidy(norm(x['核验要点'])),cross=tidy('。'.join(k for k in checks if k))))
def write_csv():
 with (OUT/(NAME+'.csv')).open('w',encoding='utf-8-sig',newline='') as f:
  w=csv.writer(f)
  w.writerow('主线序号 路径 排入位置 阶段 工单 交付目标 类型 核对状态 已有范围或工作提示 直接前置 前置序号或位置 全部前置数 依赖层 直接后续 主责需求 关联里程碑 环境 站点职责 获准助手复用 不自研或限制 核验要点 联验范围 待决定及临时边界 原执行卡'.split())
  for r in cards:
   w.writerow([rank.get(r['id'],''),r['kind'],r['slot'],phases[r['phase']-1]['name'] if r['phase'] else r['kind'],r['id'],r['title'],r['type'],r['status'],r['note'],join(r['deps']),join([f'{k}（{rank[k]:02d}）' if k in rank else k+'（条件）' for k in r['deps']]),len(r['need']),r['level'],join(r['enables']),r['f'],r['b'],r['env'],r['target'],r['reuse'],r['avoid'],r['verify'],r['cross'],r['flag'],portable(links[r['id']])])
 assert len(read(OUT/(NAME+'.csv')))==80
write_csv()
def make_md():
 body=[f'# BotCamp 开发顺序 · {ASOF}','','> 进度更新　B04.3 和 S05 已签收，S07 在研。以下保留排期制定时的历史状态，详见[验收索引](../../qa/README.md)。','',
 '排期时 **B04.3 引用复核与确认改稿** 正在第五轮退修，尚未签收。已覆盖的范围只补差额。实时状态以 [当前任务]('+portable(PACK.parent/'team/当前任务.md')+') 和 Orca 事项为准。','',
 '**下一步**　B04.3 功能、查重和同版压力核账通过后，先核对 S01、S02、S03 在目标环境已有的证据。前置满足时，优先交付 **S05 设备暂停**。机主暂停设备后，站点立即停止派新任务，界面区分站点已受理与设备已确认。若基线有影响交付的缺口，按依赖先补对应项。','',
 '[交互版](BotCamp-开发顺序.html) · [逐卡清单](BotCamp-开发顺序.csv) · [复用与删除边界](../全切片去重-生效施工清单.md)','',
 '## 排序方法','',
 '保留 S01–S80 的原始编号。序号 01–74 是固定依赖下建议的串行核对及开发顺序。卡号是标识，编号相邻不构成依赖。任务同样可开工时，优先选能接通本机助手、让人交付成果和与他人协作的路径。阶段仅供阅读。','',
 '每次只开一个业务切片。按序核对现有交付，满足的范围跳过，证据不足先补证。依赖未满足时不得越过它签收后续整卡。若受外部条件阻塞，记录原因后从其余前置已满足的卡中按本表序号选取，条件恢复后回到最早的缺口。','',
 '派工前对照当时实际可用的 Agent CLI，复用已有能力。BotCamp 负责连接、授权、跨主体交接、明确确认、可追溯交付和恢复。锁定一个可体验结果和通过条件。每次新冻结提交由独立 QA 按原约验收，含默认 WAL 真实业务 1,000 并发至少 60 秒和逐笔核账。非阻塞优化另记。','',
 '## 先走到 B05','',
 '| 主线序号 | 依次核对和实施 | 为什么排在这里 |','|---|---|---|',
 '| 01–08 | S01 → S02 → S03 → S05 → S07 → S09 → S14 → **S18** | S05 管设备，S07、S09 支撑附件与任务归属。S05 和 S14 齐备后，从设置或聊天接入同一台电脑。连接不等于授权。 |',
 '| 09–14 | S06 → S10 → S11 → S12 → S13 → **S19** | S06 只先落实发布与回执的一致性。S10 用无外发的索引任务验证事件。S11 和 S12 都满足后，S13 才能可靠管额度与停止，再与 S18 汇合做按任务审批。 |',
 '| 15–19 | S15 → S16 → S17 → **S20 → S21** | 原定稿、对比、复核只补差额。S17 与 S19 汇合后，分开记录起草与核对，断线只补缺少的步骤。 |','',
 '这三段分别覆盖 S18、S19、S21 的全部固定前置及自身，没有插入无关卡。它们合计 19 张，包含已有成果。B05 首条体验覆盖 F43–F47，S20 的 F42 仍按原卡核实。首次后台外发须先具备持久任务、去重、重试和对账。','',
 '## 里程碑证据边界','',
 '| 已有结果 | 原卡 | 后续处理 |','|---|---|---|',
 '| [B00 启动与 B01 首稿](../B01-已验收-原任务.md) | S01、S02、S14、S15 | 对应本机基线与首稿子场景，旧版规则整理已经废止。 |',
 '| [B02 同名任务找回](../B02-已验收-原任务.md)、[B03 选句改稿](../B03-已验收-原任务.md) | S14、S03 | 文字路径有验收记录，跨环境差额另列。 |',
 '| [B04.1 定稿与下载](../B04.1-已验收-原任务.md)、[B04.2 版本对比](../B04.2-已验收-原任务.md) | S15、S16 | 在原版本范围复用证据，附件、云端和真机按实际范围核实。 |',
 '| B04.3 引用复核 | S17，联动 S03 | 当前只做本机文字路径。已有许可的复核留在本卡，新增授权与 S19 联验。 |',
 '| B05 接入到恢复 | S18–S21 | 尚待开发及核证。仅有助手配置或模拟调用不能证明真实认证、语义质量、收费或按原调用查回。 |','',
 '## 全部主线','',
 '点击 S 编号打开原执行卡。原文内与 Agent Network 复用要求冲突的实现方式，以现行查重清单为准。','']
 for m in phases:
  body.extend([f'### {m["span"]}　{m["name"]}', '', m['goal'],'','| 序 | 原卡 | 目标 | 直接前置 | 交付重点 |','|---:|---|---|---|---|'])
  for s in m['keys']:
   r=next(x for x in cards if x['id']==s)
   focus=r['note'] or r['target']
   if decision[s]:focus=focus.rstrip('。')+'。待决 '+join([d['编号'] for d in decision[s]])
   body.append(f'| {rank[s]:02d} | [{s}]({portable(links[s])}) | {r["title"]} | {join(deps[s])} | {focus} |')
  body.append('')
 body.extend(['## 条件卡与归档卡','',
 '| 卡号 | 目标 | 直接前置 | 排入位置 | 触发与边界 |','|---|---|---|---|---|'])
 for r in cards:
  if r['kind']!='主线':body.append(f'| [{r["id"]}]({portable(links[r["id"]])}) | {r["title"]} | {join(r["deps"])} | {r["slot"]} | {r["note"]} |')
 body.extend(['','## 需要一起复核的结果','',
 '这些是同一需求的跨卡复核，不增加主线卡数，也不倒置前置关系。','',
 '- S25 的完整操作菜单随 S26、S28、S29 核对。S39 的首次添加副本随 S48 核对。',
 '- S52、S53 的推荐依据在 S61 真实先聊路径和 S78 容量验证中再核。S68 复用 S33 的记忆与授权边界。',
 '- S76 汇总 53 张产品卡与 82 项主责需求，复核 S26、S31、S44 的五个跨账号用例，以及 S50 手动粘贴、自由协作和无交易门槛。个人版不能代签云服务。',
 '- S77 需要云端多节点实际证据。S78 还依赖 S52，S79 需 S76 和 S78 同时通过。真实部署、外发、付费和不可逆操作另依用户授权。','',
 '## 待决事项','',
 '在相应卡开工时核对最新决定。没有明确授权时按右栏收敛，不把测试参数当作产品默认。','',
 '| 事项 | 主责 | 需要明确 | 当前边界 |','|---|---|---|---|'])
 for d in sorted(dec,key=lambda z:rank[z['主责卡']]):
  body.append(f'| {d["编号"]} | {d["主责卡"]} | {d["待决事项"]} | {d["确认前的验收边界"]} |')
 body.extend(['','## 校验与来源','',
 '核对 80 个唯一编号、175 条直接依赖和 82 项唯一主责需求。个人版 S76 覆盖 69 张固定卡，S79 覆盖 74 张，均含自身。主线与条件组合均已核对，无前置倒置。序号仅表示排期，不能据此计算完成率。','',
 ' · '.join(f'[{p.stem}]({portable(p)})' for p in [BASE,REQ,ASK,PACK/'BotCamp-施工指南.md',PACK/'BotCamp/team/首轮.md',PACK/'审查/发布依赖.md',FULL]),'',
 '数据校验详见[排期校验记录](排期校验记录.json)。若依赖或主责发生变化，先重排并复核，再从本目录运行 python3 生成路线图.py。'])
 (OUT/(NAME+'.md')).write_text('\n'.join(body)+'\n',encoding='utf8')
make_md()
report={'生成基准日':ASOF,'排期校验':'通过','卡片':len(seq),'主线':len(rank),'条件':list(map(sid,special)),'归档':list(map(sid,archive)),'依赖总数':sum(map(len,deps.values())),'最大依赖层数':max(map(layer,seq)),'逆序边':[],'主责需求':len(fx),'可选组合数':16,'待决主项':len(dec),'各目标含自身的固定卡号':{k:sorted(closure(k),key=seq.index) for k in ['S18','S19','S21','S76','S77','S78','S79']},'数据来源SHA256':{p.name:sha(p) for p in [BASE,REQ,ASK,FULL,PACK/'审查/发布依赖.md',PACK/'BotCamp/team/首轮.md']}}
(OUT/'排期校验记录.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
template=OUT/'模板.html'
if template.is_file():
 rawhtml=template.read_text(encoding='utf8')
 assert rawhtml.count('/*DATA*/')==1
 data=json.dumps({'cards':cards,'phases':phases,'date':ASOF},ensure_ascii=False,separators=(',',':')).replace('</','<\\/')
 result=rawhtml.replace('/*DATA*/',data)
 assert len(result.encode())<512*1024
 (OUT/(NAME+'.html')).write_text(result,encoding='utf8')
print(f'已按序核验 {len(seq)} 张卡、{sum(map(len,deps.values()))} 条依赖和 {len(fx)} 项主责需求。')
