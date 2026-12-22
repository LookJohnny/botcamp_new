# B04.3 第 2/2 轮最终独立复验 · 复核员 #2（r2-rev2）验收报告

- **角色与执行模式**：独立复核员 #2（`r2-rev2`，单托管成员，0 子代理；Task `task-redacted`，Dispatch `ctx-redacted`，Session `orca_session_id:ref-redacted`）
- **模型与有效推理档**：`gemini-4-neon` / `xhigh`（按平台配置如实声明）
- **新冻结待验提交**：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（树 `e42064823bed7320c9fa00ab7105dd4b01d44757`）
- **唯一父提交（红基线与旧账冷切源）**：`ffe7a5fc396f72448320d87beb44b765c08ce346`（隔离副本 `../../b04-3-4a2460d3-r2-macmini/repo-parent-ffe7a5fc`）
- **专属隔离副本**：`../../b04-3-4a2460d3-r2-macmini/repo-r2-rev2`（全程只读 0 改动）
- **专属证据目录**：`../../b04-3-4a2460d3-r2-macmini/r2-rev2-evidence/`
- **实测环境**：macOS Apple Silicon，Node `v24.23.0`，pnpm `10.34.9`，sqlite3 `3.51.0`，回环地址 `127.0.0.1:0`，本机 SQLite WAL，全程合成身份、显式 `cwd: repoDir` 审计与出站网络监测
- **独立裁决**：**PASS（本角色范围内 0 阻塞缺陷：`R1-BUG-F52-01`、`R1-BUG-F52-02`、`R1-F52-01-B`、`R1-REV4-C5` 均已验证闭环；旧账与新写分离、4 类故意植错审计检出、S17-01 授权矩阵与 S17-A3 双进程/故障恢复全部通过；另如实单列 3 项非阻断观察项 `OBS-R2-REV2-01..03` 供常驻 QA 汇总裁决）**

---

## 一、Phase 0 盲题封存与技能采用纪律

### 1.1 盲题先封存证明（严格先于 Dev 交接与 R2 差量阅读）
在读取 `B04.3-第2轮退修-Dev冻结交接-4a2460d3.md` 及 `repo-r2-rev2` 任何产品代码差量**之前**，仅依据 `AGENTS.md`、`team/QA.md`、`team/当前任务.md`、`F52.md`、`S17-只复核，不改稿.md`、`验收记录.csv`、原图 `52-01`/`52-02` 与第 1 轮 QA 报告，独立落盘并以只读权限（`chmod 444`）封存：

- **盲题真值表**：`r2-rev2-evidence/blind-sealed-truth-table.json`（`34,144` 字节）
- **封存时间**：`2026-12-22T05:05:11+0800`（UTC `2026-12-21T21:05:11Z`）
- **SHA-256 摘要（封存时与收尾核验完全一致）**：`704c73509c1dc935a9d720388a0c7ab2b5d2c7692828e149a3223aaf6847fa38`（见 `logs/00-blind-seal.log`、`logs/08-audit-and-integrity.json`）
- **盲题规模（与 R1 旧题 0 重合）**：
  - **盲题组 A**：26 条全新未见自然中文混合/歧义题（无标点变体、先问后改倒装、改口撤回、引号外附带查证、跨行混合、问句先后、日常自然说法）+ 12 条显式替换正向对照（简单替换、含 `替换成`、完整引号含问句/查资料、含 `资料核对窗口`/`上线记录展示页` 等名词短语）+ 2 条纯询问 + 1 组先问后改顺序对照。
  - **盲题组 B**：26 条全新未见自然中文复核题 × 选句与整稿双范围（共 **52 组**独立「题面 × 范围」组合），覆盖前缀后无引号原句、称呼+逗号/冒号/空格、嵌套引号（`『支持「离线」播放』`、`「开启「极速缓存」模式」`、`“上线「暗黑主题」配色”`）、引号内半角/全角首尾空格、指代（`这句「...」`、`这一项`、`该说法`）、多行原句与多行资料、重复句第 2 处、主语相近但不同（`支持离线使用` vs `支持离线编辑` / 测试版 / 异主语引号）、四类结论（`supported`/`contradicted`/`conflict`/`unverified`）及仅功能说明/普通验证问上线必为 `unverified`。

### 1.2 技能采用与强制工作目录纪律
1. **`$HOME/.agents/skills/code-review/SKILL.md`**：盲题封存并跑完主实测后，按 Standards / Spec 双轴严格分离审查 `ffe7a5fc..4a2460d3` 全量 13 文件差量（见第七节），不合并发现、不跨轴重排，并专项核验新增测试独立性。
2. **`$HOME/.agents/skills/diagnosing-bugs/SKILL.md`**：对父版红基线（Phase 1A / 2A）、3 条名词短语无引号过拦（`BA-POS-09/10/12`）、`BA-MIX-11`、`BB-03` 及白盒词表边界构造了确定性、最小化、可置红脚本（`scripts/phase1-supplement-zero-write-and-edge-probes.mjs`），以真实 HTTP/CLI/stdio MCP 实证定位根因。
3. **强制 `cwd: repoDir` 审计（`logs/process-cwd-audit.jsonl`）**：全部 **`1,119`** 次子进程启动（`site-init=126`、`server=134`、`mcp=84`、`cli=651`、`audit=124`）均显式传入 `cwd: repoDir` 且核验入口文件存在，`missingEntryCount = 0`，唯一 `cwd` 仅含 `repo-parent-ffe7a5fc` 与 `repo-r2-rev2`。

---

## 二、Phase 1：`R1-BUG-F52-01` 父版红对照与新版三端全量实测

- **脚本与日志**：`scripts/phase1-f52-01-tri-channel.mjs`、`scripts/phase1-supplement-zero-write-and-edge-probes.mjs`、`logs/02-phase1-f52-01.log`、`logs/phase1-f52-01-results.json`、`logs/06-phase1-supplement.log`、`logs/phase1-supplement-results.json`。

### 2.1 严格去重计数（唯一题面数 vs 各入口实际业务调用总数）

| 题集分组 | 原始条数 | 去重后唯一题面数 | 备注 |
| --- | ---: | ---: | --- |
| R1 Rev2 原混合题 | 6 | 5（新增）+ 1（重合） | `改为周六，顺带查资料` 与 Rev4 第 4 题重合，去重不重复算题 |
| R1 Rev4 原混合题 | 28 | 28 | Rev2 ∪ Rev4 去重合计 **33** 唯一题面 |
| R1 无标点混合变体 | 6 | 6 | 与前 33 题 0 重合，全部执行**真实 HTTP/CLI/stdio MCP 业务调用**（非仅调分类函数） |
| Phase 0 盲题组 A（混合/歧义） | 26 | 26 | 与 R1 全部 39 题 0 重合 |
| **混合/歧义题面合计** | **66（含 1 重合）** | **65 唯一题面** | 另抽 10 题覆盖 `whole` 整稿范围 `task.review` |
| Phase 0 盲题组 A 正向显式替换 | 12 | 12 | 含 `替换成下周一发布`、引号问句/查资料、名词短语 |
| Phase 0 盲题组 A 纯询问与先问后改 | 3 | 3 | 2 条纯询问 + 1 组先问后改顺序流 |

| 实测对象与阶段 | HTTP 调用数 (`revise` / `review`) | CLI 子进程调用数 (`revise` / `review`) | stdio MCP 调用数 (`revise` / `review`) | 业务调用总计 |
| --- | ---: | ---: | ---: | ---: |
| 父版 `ffe7a5fc` 红基线（65 唯一题） | `65 / 65`（130） | `65 / 65`（130） | `65 / 65`（130） | **390** |
| 新版 `4a2460d3` 混合主矩阵（65 选句 + 10 整稿） | `65 / 75`（140） | `65 / 75`（140） | `65 / 75`（140） | **420** |
| 新版 `4a2460d3` 16 表零写隔离复核（65 `revise` + 64 `review`） | `65 / 64`（129） | `65 / 64`（129） | `65 / 64`（129） | **387** |
| 新版 `4a2460d3` 正向/纯询问/先问后改（含同键跨端重放） | `16 / 15`（31） | `14 / 15`（29） | `14 / 15`（29） | **89** |

### 2.2 父版红基线 vs 新冻结版实测结果

| 分组（唯一题面数） | 父版 `ffe7a5fc` 静默误写题数（三端调用数） | 新版 `4a2460d3` `task.revise` 静默误写 | 新版 `4a2460d3` 三端严格 `422 clarify`（`revise` / `review`） | `stale`/`forbidden` 误判数 |
| --- | ---: | ---: | --- | ---: |
| R1 Rev2 原 6 题（6） | **6 / 6**（18 次误写） | **0 / 6** | **6/6** (`18/18`) / **6/6** (`18/18`) | 0 |
| R1 Rev4 原 28 题（28） | **28 / 28**（84 次误写） | **0 / 28** | **28/28** (`84/84`) / **28/28** (`84/84`) | 0 |
| R1 无标点变体（6） | **6 / 6**（18 次误写） | **0 / 6** | **6/6** (`18/18`) / **6/6** (`18/18`) | 0 |
| Phase 0 盲题组 A 混合题（26） | 0 / 26（1 题 `BA-MIX-11` 在 `review` 落只读 `unverified`） | **0 / 26** | **26/26** (`78/78`) / **25/26** (`75/78`) | 0 |
| **去重总计（65 唯一题面）** | **39 / 65**（**117 次三端静默污染新版**，实时更新头版 0 `stale`） | **0 / 65（0 / 195 调用）** | **`revise` 65/65（195/195）；`review` 64/65（192/195）** | **0** |

- **SQLite 16 张表严格零写入核实**：
  - 对 65 道唯一混合题的 `task.revise`（195 次独立键调用）及含改稿动词的全部 64 道唯一混合题的 `task.review`（192 次独立键调用），共 **387 次**三端调用结束后，`snapshotAll16Tables` 前后比对 **`tableDiffs = {}`（16 张表行数与内容哈希 0 变化，0 新版、0 回执、0 消息）**；整稿范围抽测 9/9 含改稿动词混合题三端均 `422 clarify`。
  - 唯一差异项 `BA-MIX-11`（`还是先核对资料再决定改不改`，不含具体改稿命令，仅表达“先核对再决定”）：`task.revise` 三端严格返回 **`422 clarify`（0 写入）**；`task.review`（选句与整稿）返回只读 `200 reviewed (outcome='unverified')`（提示请只问是否属实或上线，0 增版/0 改稿），记入非阻断观察项 `OBS-R2-REV2-03`。
- **正向与顺序对照实测**：
  - `R1-F52-01-B`（`替换成下周一发布`，`BA-POS-02`）：父版返回 `422 clarify`；新版 HTTP 首次写入 `200 completed`（正文精确替换）且 CLI / stdio MCP 同键重放 `replayed=true`，**已闭环**。
  - 简单无引号替换（`BA-POS-01..04`）、完整引号含问句/查资料（`BA-POS-05..08`：`改为「上线了吗？」`、`改为「请帮我查资料」`、`改为『上线了吗？』`、`替换成「请核对资料后再提交」`）、`BA-POS-11`（`改为周六公布证据归档清单`）、Dev 对照 `改为资料核对窗口在西侧`、纯询问（`BA-REV-01..02`）及先问后改两步流（`BA-SEQ-01`：`task.review` 0 增版 → 另发 `替换成下周一发布` 产生 V2 且旧复核仍指 V1）**全部通过**，跨端重放 `replayed=[false,true,true]`，库审计 `b043-audit.ts` 退出 `0`。
  - 3 条无引号名词短语（`BA-POS-09` `改为周六开放资料核对窗口`、`BA-POS-10` `把这句改成上线记录展示页`、`BA-POS-12` `替换成核实结果汇总表`）安全保守返回 `422 clarify`（0 误写），加完整引号（`改为「周六开放资料核对窗口」` 等）全部 `200 completed` 精确替换，记入非阻断观察项 `OBS-R2-REV2-02`。

---

## 三、Phase 2：`R1-BUG-F52-02` 交集核对、盲题真值复算与故意植错检出

- **脚本与日志**：`scripts/phase2-f52-02-semantics-audit-faults.mjs`、`logs/03-phase2-f52-02.log`、`logs/phase2-f52-02-results.json`。

### 3.1 父版交集关系核对与新版闭环（Rev4 原 12 题 + Rev2 原 4 题）

| 历史题组 | 父版 `ffe7a5fc` 实测交集分析 | 新版 `4a2460d3` 选句（16 题） | 新版 `4a2460d3` 整稿（16 题） |
| --- | --- | --- | --- |
| **Rev4 原 12 题** | 产品误判 **4 题**（`REV4-01,02,03,09`） **⊂** 审计失败 **11 题**（`REV4-01..07,09..12`）；**交集 = 4**，仅审计失败 = 7（`REV4-04..07,10..12`），双通 = 1（`REV4-08`） | **12 / 12 PASS**（真值一致、三端重放+`review.read` 一致、依据一致、纯复核 16 表增量守恒、`b043-audit.ts` 退出 `0`） | **12 / 12 PASS**（真值一致、依据一致、16 表增量守恒、`b043-audit.ts` 退出 `0`） |
| **Rev2 原 4 题** | 产品误判 **2 题**（`REV2-01,02`） **⊂** 审计失败 **4 题**（`REV2-01..04`）；**交集 = 2** | **4 / 4 PASS**（全项与 `b043-audit.ts` 退出 `0`） | **4 / 4 PASS**（全项与 `b043-audit.ts` 退出 `0`） |

### 3.2 Phase 0 封存盲题组 B（26 条全新未见题面 × 选句/整稿 = 52 组 + 7 组补充边缘）
- **独立审计 `tests/b043-audit.ts` 一致性**：**52 / 52 逐题单库退出 `0`** + **52 笔汇总合成库退出 `0`** + **7 / 7 补充边缘探针退出 `0`**（合计 **91 / 91** 笔新版复核 **0 审计崩溃、0 产品与审计分歧**）。
- **三端重放、`review.read`、实际 `materials` 与 16 表纯复核守恒**：**52 / 52（100%）通过**（每笔严格仅增 `+1 reviews`、`+2 messages`、`+1 receipts`，`versions`/`files`/`draft_actions` 零变化）。
- **对照 Phase 0 手工封存真值表**：**50 / 52 逐题精确吻合**（全部 4 类结论 `supported`/`contradicted`/`conflict`/`unverified`、前缀无引号、称呼+逗号/冒号/空格、嵌套引号 `『支持「离线」播放』`/`「开启「极速缓存」模式」`/`“上线「暗黑主题」配色”`、引号首尾半全角空格、指代 `这句「...」`/`这一项`/`该说法`、多行原句与多行资料、重复句第 2 处、主语相近但不同 `支持离线使用` vs `支持离线编辑`/测试版/异主语引号 0 误判 `supported`、仅功能说明+普通验证问上线必为 `unverified` 全部命中）。
- **唯一 1 题保守降级（`BB-03` 选句与整稿，2/52）**：`现有资料能证明免登录可直接导出吗？` 配 `验证未通过：免登录可直接导出`，封存预期 `contradicted`，产品与 `b043-audit.ts` 均一致保守返回 `unverified`（`exit 0`，0 误判 `supported`），因 `现有...能证明` 不在本地有限 `资料是否支持` 语法中，记入 `OBS-R2-REV2-03`。

### 3.3 故意植错检出验证（防审计放水，4 / 4 必败检出）

| 快照 | SQLite 植入篡改内容 | `tests/b043-audit.ts` 退出码与错误行 | 零导入独立复算 | 检出裁决 |
| --- | --- | --- | --- | :---: |
| **基线正常库** | 全新合成库 4 笔（4 类结论齐全），零篡改 | **`0`** | 4/4 一致 | **PASS** |
| **快照 A1** | 仅将 `supported` 行的 `reviews.outcome` 改为 `unverified` | **`1`**（`line 147`） | 检出不符 | **PASS（必败）** |
| **快照 A2** | 同时将 `reviews.outcome` 与 `reviews.answer` 均伪造为 `unverified` 合法文案 | **`1`**（`line 147`） | 检出不符 | **PASS（必败）** |
| **快照 B1** | 将 `supported` 行的 `reviews.materials` 清空为 `[]` | **`1`**（`line 124`） | 检出不符 | **PASS（必败）** |
| **快照 B2** | 将 `reviews.materials` 换为异主语笔记 `验证通过：支持离线编辑` **且同步重算 `receipts.request_digest`** | **`1`**（`line 147`） | 检出不符 | **PASS（必败）** |

---

## 四、Phase 3：旧账与新写严格分离验证（真实父版 `ffe7a5fc` → 冷切新版 `4a2460d3`）

- **脚本与日志**：`scripts/phase3-legacy-vs-new-separation.mjs`、`logs/04-phase3-legacy-separation.log`、`logs/phase3-legacy-separation-results.json`。
- **Step 1（真实父版 `repo-parent-ffe7a5fc` 写入）**：同一合成站点落盘 3 笔真实历史记录：
  1. `LEG-OK`（`p3-leg-ok`）：`这句话属实吗？` → 父版 `outcome='supported'`；
  2. `LEG-BAD-1`（`p3-leg-bad-1`）：`请复核预约功能已经上线属实吗？` 配 `上线记录` → 父版真实误判 `outcome='unverified'`；
  3. `LEG-BAD-2`（`p3-leg-bad-2`）：`「 支持离线使用 」属实吗？` 配 `验证通过` → 父版真实误判 `outcome='unverified'`。
- **Step 2（停服复制后冷切 `repo-r2-rev2` 旧键重放）**：
  - 对 3 笔记录以原 `requestKey` 在 HTTP / CLI / stdio MCP 三端重放与 `review.read`：**全部返回 `replayed=true`**、保留原 `reviewId`/`receiptId`/`answer` 与旧结论（`LEG-OK=supported`，`LEG-BAD-1/2=unverified`），**16 表零写入（`tableDiffs={}`），绝不静默改写历史**。
- **Step 3（冷切新版以新键重发同材料同问题同引用）**：
  - 另发 `p3-new-fix-1` 与 `p3-new-fix-2`：均落盘全新 `reviewId`/`receiptId`、得出正确 **`outcome='supported'`**、三端同键重放与 `review.read` 完全一致；每笔纯复核严格仅增 `+1 reviews`、`+2 messages`、`+1 receipts`，`versions`/`files`/`draft_actions` 及余下 10 表 **0 变化**；复读旧记录仍原封不动保持 `unverified`。
- **Step 4（三类库审计分列）**：
  - **(a) 旧错账 + 新写冷切库**：`b043-audit.ts` 退出 **`1`**（不掩盖 2 笔父版旧错）；逐行独立复算证实 2/2 旧错行被检出、3/3 非旧错行（`LEG-OK` + 2 笔新版新写）**100% 符合真值**；
  - **(b) 故意植错快照**：`b043-audit.ts` 退出 **`1`**；
  - **(c) 新版全新合成正常库**（同样 3 题）：3/3 均 `supported`，`b043-audit.ts` 退出 **`0`**。

---

## 五、Phase 4：S17-01 权限矩阵与 S17-A3 双进程/故障恢复全新回归

- **脚本与日志**：`scripts/phase4-s17-auth-concurrency-faults.mjs`、`logs/05-phase4-s17-regression.log`、`logs/phase4-s17-results.json`。
- **实测总计**：**`51 / 51 PASS`（`fail = 0`，退出码 `0`）**：
  - **S17-01 授权优先级与三端等价（`S17-01..23, 25..28`）**：`forbidden` 严格优先于 `pending`（`task.review` 与 `review.read` 混合撤权/过期/错权/跨任务/乱序）、跨号（用户乙/`reader`）、自批、换主助手（epoch 递增旧权永久失效）、注销会话三端 `401 unauthenticated`，全部 0 写入、0 泄露。
  - **零知识反 Oracle（`S17-24`）**：覆盖 0/1/2/4 条资料（含换序）、不存在 `reviewId`、用户乙 `reviewId`，共 **135 次**无权探测（其中 42 次三端全测）返回 **100% 字节级一致**（唯一 HTTP/CLI/MCP 签名数均为 `1`，`nonForbiddenCount = 0`）。
  - **R2 `N2/C5` 选区校验修复（`S17-29`）**：空摘录与截断 UTF-16 孤立代理对三端返 `422 reselect`，非字符串（`123`）与超长（`8001`）三端返 `400 invalid`。
  - **WAL 读锁优化与并发撤权/移出风暴（`S17-30..34`）**：跨进程 `1,200 ms` `BEGIN IMMEDIATE` 写锁期间，`review.read` 仅 **`1.98 ms`（本人）/ `2.29 ms`（助手）**（4 并发读在写锁第 `2.65 ms` 全部完成）；双服撤权风暴（撤前 `349` / 撤后发起 `0` / 拒绝 `1,100` / 异常 `0`）；确定性快照中外部撤权 100% 由 `PRAGMA data_version` 捕获返 `403`；双服资料移出风暴（移前 `226` / 移后 `0` / 拒绝 `541` / 失权重放三端全拒 `403`）；库审计退出 `0`。
  - **`BC_REVIEW_EXPLICIT_ONLY=1` 回退开关（`S17-35`）**：三端 `task.read` 均暴露 `reviewExplicitOnly: true`，显式 `task.review`（含三端重放）、`review.list`、`review.read` 完整可用，审计退出 `0`。
  - **S17-A3 幂等、双进程同步栅栏竞写与 3 点故障恢复（`A3-01..14`）**：
    - 跨端同键重放、`409 conflict`（异问/异资料/异范围/跨操作键冲突）与先问后改全过；
    - 真实双进程共享 WAL 同步竞写：同键复核 5 轮（+5）、同键异问 5 轮（每轮严格 200+409，+5）、复核+改稿交错 5 轮（精确 6 版）、**交替时序 20 轮受托复核 vs 撤权竞态（`reviewWon=10, revokeWon=10`，全部原子串行、撤后双服重放立拒 `403`）**，审计退出 `0`；
    - 3 点故障注入（写回执前触发器 `RAISE(ABORT)`、写中真实 OS `SIGKILL`、已提交丢响应）+ 重启前 Node `readOnly` 与 `sqlite3 -readonly` 核实无半写 + 冷重启原键三端恢复一致，审计均退出 `0`。

---

## 六、非阻断观察项清单（如实单列，供常驻 QA 综合裁决）

1. **`OBS-R2-REV2-01`（Low-Medium — 白盒静态词表边界，`packages/contracts/review.ts:74-106`）**：
   - 在全部 39 条 R1 历史漏网题与 26 条 Phase 0 盲封自然题 **65/65（100%）**均被 `task.revise` 拦截（0 静默误写）的前提下，按 `diagnosing-bugs` 白盒审读正则后构造的 12 条针对性极端短语中，有 7 条无引号输入仍穿透返回 `200 completed`：
     - 句末无宾语的同义核查词：`改为周六，先复查`、`改为周六，先审查`、`改为周六，同时审查`（因 `verify` 未含 `复查`/`审查` 且行 106 `/查.+/` 要求 `查` 后有字符；加宾语 `改为周六，先复查资料` 已被正常拦回 `422 clarify`）；
     - 非常用口语动词：`改为周六，先过目一下资料`、`改为周六，顺道打听一下上线进度`；
     - 无核对词且无 `别改` 词的纯撤回口语：`改为周六，不对，我再想想`、`改为周六，算了，先放着`（含 `先别改` 或含核对词的改口均已正常拦截）。
   - 评估：属本地有限正则无 LLM 架构的固有词表长尾边界（`README.md` 亦声明非全量自然语言覆盖），不构成任何盲测题或历史复现缺陷失败，但建议后续迭代将 `复查`/`审查` 与句末撤回词 `算了`/`不对` 补齐。
2. **`OBS-R2-REV2-02`（Low — 保守安全失败：3 条无引号名词短语过拦，`packages/contracts/review.ts:104`）**：
   - `BA-POS-09`（`改为周六开放资料核对窗口`）、`BA-POS-10`（`把这句改成上线记录展示页`）、`BA-POS-12`（`替换成核实结果汇总表`）无引号提交返 `422 clarify`（0 写入无污染），加完整引号（`改为「周六开放资料核对窗口」` 等）全部 `200 completed` 精确替换。根因：`packages/contracts/review.ts:104` 仅在 `核对窗口` 后紧跟 `位于|设在|在|是|为|已|将` 时豁免（过拟合 `改为资料核对窗口在西侧`），且 `展示`+`上线`/`记录` 触发了动宾组合拦截。
3. **`OBS-R2-REV2-03`（Low — 良性保守只读降级：`BA-MIX-11` 与 `BB-03`）**：
   - `BA-MIX-11`（`还是先核对资料再决定改不改`，不含显式改稿动作）：`task.revise` 严格 `422 clarify`（0 改稿），`task.review` 返回只读 `unverified`（0 增版、0 误判）。
   - `BB-03`（`现有资料能证明免登录可直接导出吗？`）：产品与 `b043-audit.ts` 一致保守返 `unverified`（退出 `0`，0 误判 `supported`）。

---

## 七、双轴代码审查（按 `code-review` 技能严格分离审查 `ffe7a5fc..4a2460d3`）

### Standards
- **文档化规范硬违规**：**0 项**（13 文件严格 TypeScript、不改 schema 与授权事务边界、零新增 `console.*` 日志、保留脱敏白名单、`tests/b043-audit.ts` 保持零应用导入）。
- **基线代码异味（判断项，3 项）**：
  1. **Speculative / Overfitted Lookahead（`packages/contracts/review.ts:104`）**：名词短语豁免正则硬编码后缀 `(?:位于|设在|在|是|为|已|将)`，恰好放行 `改为资料核对窗口在西侧` 却误拦句尾宾语 `改为周六开放资料核对窗口`（直接诱发 `OBS-R2-REV2-02`）。
  2. **Duplicated Code（受控合理冗余，`packages/contracts/review.ts:20-26,127-136` vs `tests/b043-audit.ts:18-69`）**：为保持独立审计零应用导入，两侧各自维护一套前缀/称呼/引号剥离规则；本轮两侧已精准对齐（91/91 实测 0 分歧），但后续扩充谓词（如 `能证明`）时仍须双侧同步维护。
  3. **Primitive Obsession / 词表维护成本（`packages/contracts/review.ts:74-83`）**：混合意图识别继续依赖多条内联中文词表正则，长尾词（如句末 `复查`/`审查`）需持续枚举维护（`OBS-R2-REV2-01`）。
- **测试独立性核验**：审阅 `tests/b043-mixed-r2.test.ts`、`tests/b043-questions-r2.test.ts`、`tests/b043-audit-r2.test.ts` 确认 0 处抄产品错误输出、0 处审计导入产品逻辑、`tests/b043-audit.ts` 严格收紧且具备反篡改断言。

### Spec
1. **`R1-BUG-F52-01` 与 `R1-F52-01-B`（`packages/contracts/review.ts`、`src/revision.ts`）**：**已闭环** — R1 全部 39 唯一漏网题（含 6 无标点真实业务调用）及 Phase 0 盲封 26 新混合题在三端 `task.revise` 达成 **0 / 195 静默误写**（父版为 39 题 / 117 次误写）；`替换成下周一发布` 与完整引号替换全部通过；另记录 3 项非阻断边界观察（`OBS-R2-REV2-01..03`）。
2. **`R1-BUG-F52-02` 与独立核账（`packages/contracts/review.ts`、`src/review.ts`、`tests/b043-audit.ts`）**：**已闭环** — Rev4 12 题与 Rev2 4 题双范围 32/32 及 Phase 0 盲封 52 组均达成 `b043-audit.ts` 退出 `0`（0 分歧、0 误判 `supported`），4/4 故意植错快照必败检出，旧账冷切不静默改写且新写 100% 准确。
3. **`R1-REV4-C5` 与 `OBS-R1-REV1-B1`（`src/service.ts:269-271`、`web/{Review,SelectionReply,Workspace}.tsx`）**：**已闭环** — 非字符串与超长 `excerpt` 精准返回 `400 invalid`（实测 `S17-29` 通过）；`SelectionReply` 非复核改稿 403 已切换 `denied('revise')`（UI 实操由界面复核员负责，本角色仅静态确认差量）。
4. **S17-01 与 S17-A3**：**完整守恒（51/51 PASS）**，零回归。

**双轴汇总**：Standards 轴 0 项硬违规 + 3 项判断项（轴内最突出：`packages/contracts/review.ts:104` 名词豁免过拟合后缀）；Spec 轴 0 项阻塞缺陷 + 3 项非阻断观察项（轴内最突出：`OBS-R2-REV2-01` 白盒正则长尾同义词/纯撤回边界，全部 65/65 盲测与历史题 0 漏网）。

---

## 八、出站网络审计、清理脱敏与基线零改动核验

- **出站网络审计（`logs/outbound-net-audit.jsonl`）**：全程挂载 `scripts/net-observer.mjs`，共记录 **`7,580`** 条网络事件（`diag:undici:request:create=5,414`、`tcp.connect=1,016`、`diag:net.client.socket=1,016`、`dns.lookup=134`），唯一主机 **`["127.0.0.1"]`**，非回环连接 **`0`**。
- **工作目录审计（`logs/process-cwd-audit.jsonl`）**：共 **`1,119`** 次子进程启动，`missingEntryCount = 0`。
- **清理与脱敏**：临时测试站点残留 **`0`**；证据目录 `*.token` 与 `*.sqlite*` 文件数 **`0`**；残留后台进程 **`0`**；日志、报告与 JSON 摘要认证头与令牌环境变量脱敏扫描命中 **`0`**。
- **源目录与副本零改动（`logs/00-baseline-before.json` vs `logs/07-baseline-after.json`）**：源库 `../../../..`（`HEAD`/`HEAD^{tree}`/`git status`）、`repo-r2-rev2`（96 文件）与 `repo-parent-ffe7a5fc`（93 文件）哈希对比 **`0` 改动**；前两轮 QA 目录未触碰。
- **未测边界（本角色范围外）**：双屏真实 Chrome 界面交互与截图、默认 WAL 升级/停服排空专项、千并发 60 秒正式压测与专人只读核账、PostgreSQL 17 云端与真机触控、真实外部模型与 S19 新增审批。
