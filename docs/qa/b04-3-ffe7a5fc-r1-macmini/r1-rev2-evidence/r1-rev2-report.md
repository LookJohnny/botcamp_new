# B04.3 第 1 轮独立复验 · 复核员 #2（r1-rev2）验收报告

- **角色与模式**：独立复核员 #2（`r1-rev2`，单托管成员，0 子代理；Task `task-redacted`，Dispatch `ctx-redacted`，Session `orca_session_id:ref-redacted`）
- **模型与有效推理档**：`gemini-4-neon` / `xhigh`（按平台配置如实声明）
- **冻结待验提交**：`ffe7a5fc396f72448320d87beb44b765c08ce346`（树 `10b19eee20d260b39cfc7387c2245332f3df9049`，唯一父提交 `2a256e1760c9abe80fab19e6372631c710c1886b`）
- **专属隔离副本**：`../../b04-3-ffe7a5fc-r1-macmini/repo-r1-rev2`（只读未改动）
- **专属证据目录**：`../../b04-3-ffe7a5fc-r1-macmini/r1-rev2-evidence/`
- **实测环境**：macOS Apple Silicon，Node `v24.23.0`，pnpm `10.34.9`，sqlite3 `3.51.0`，回环地址 `127.0.0.1:0`，本机 SQLite WAL，全程合成身份与出站网络监测
- **独立裁决**：**FAIL（S17-01 与 S17-A3 及 `SPEC-C8` 读锁优化完全通过；检出 2 项残余高危缺陷 `R1-F52-01-A`、`R1-F52-02-A` 与 1 项中低危正向对照缺口 `R1-F52-01-B`、1 项多记录笔记契约边界观察 `R1-F52-02-B`，供常驻 QA 汇总裁决）**

---

## 一、技能采用与执行纪律

1. **先固化独立预期再读交接与代码**：按要求先通读 `AGENTS.md`、`team/QA.md`、`team/当前任务.md`、`F52.md`、`S17-只复核，不改稿.md`、原图 `52-01`/`52-02`、`验收记录.csv` 与初验报告/`rev2-summary.json`/`repro-c1..c345.json`，将全部 4 大矩阵的手工预计算真值表固化在 `pre-execution-expectations.md`，随后才只读对照 Dev 交接 `B04.3-第1轮退修-Dev冻结交接-ffe7a5f.md` 及新提交源码差量。
2. **`$HOME/.agents/skills/code-review/SKILL.md`**：因本次派工要求单成员独立执行不派生子代理，按该技能的双轴（`Standards` 与 `Spec`）严格分离框架，由本成员内联独立完成 `2a256e17..ffe7a5fc` 全量差量审查（见第六节），不合并、不跨轴重排结论。
3. **`$HOME/.agents/skills/diagnosing-bugs/SKILL.md`**：执行 Phase 1–3，针对矩阵 2 与矩阵 3 发现的新缺陷各自构造了独立、快速、100% 可复现的最小红灯脚本（`scripts/repro-r1-f52-01-shundai.mjs`、`scripts/repro-r1-f52-02-audit-divergence.mjs`），在隔离合成站点实跑确认退出码 `1`，定位到精确源码行与根因假设。

---

## 二、四大矩阵实测结果总览

| 矩阵 | 覆盖范围 | 实测脚本 | 退出码 | 通过 / 总计 | 裁决 | 核心结论 |
| --- | --- | --- | --- | --- | --- | --- |
| **矩阵 1** | `BUG-B043-S17-01` 三端混合权限优先级、零知识反 Oracle、`SPEC-C8` 读锁与撤权并发 | `scripts/matrix1-s17-01-auth-oracle-readlock.mjs` | `0` | **71 / 71** | **PASS** | 48 项三端混合拒/跨主/自批/换助手/401 全通过；**291 次**跨 0/1/2/4 条资料、换序、不存在/他人的无权探测返回 **100% 字节级一致** HTTP/CLI/MCP 403 签名；1,200 ms 外部写锁下 `review.read` 仅 **1.96–2.22 ms**；双服并发撤权/移出与快照中撤权均 0 泄露 |
| **矩阵 2** | `BUG-B043-F52-01` 三端混合意图拦截与正常改稿反向对照（选句+整稿） | `scripts/matrix2-f52-01-mixed-intent.mjs` + `scripts/repro-r1-f52-01-shundai.mjs` | `1` / `1` | **26 / 33**（含 6 项静默污染 + 1 项安全拒改） | **FAIL** | 初验 4 例与 11 项 `先/再/顺便/同时` 及整稿混合全修复；但 **`R1-F52-01-A`**（6 例带 `顺带`/`一起` 的无引号混合指令）绕过拦截在三端 `task.revise` 静默增版并污染正文；另 **`R1-F52-01-B`** 无引号 `替换成下周一发布` 被安全拒为 `422 clarify` |
| **矩阵 3** | `BUG-B043-F52-02` 独立真值表、审计一致、旧复核不可变、代理对/空选区 | `scripts/matrix3-f52-02-semantics-audit.mjs` + `scripts/repro-r1-f52-02-audit-divergence.mjs` | `1` / `1` | **115 / 123**（主表 107/107 审计退出 0；4 项多记录笔记观察 + 4 项审计分歧崩溃） | **FAIL** | 含“上线”原句/尾句号/无引号（50/50）、含 `发送`/`字数` 原句（6/6）、跨行原句（10/10）、观点+反证（8/8）、残句不误判（6/6）、自然问法三端等价（22/22）、107 条旧复核在 V4 改稿+冷重启后 0 漂移、孤立代理对/空选区全回 `422 reselect`（7/7）；但 **`R1-F52-02-A`** 4 组自然合法问句致 `src/review.ts` 与 `tests/b043-audit.ts` 分歧并使审计退出码 `1` |
| **矩阵 4** | S17-A3 跨端重放、409 冲突、先问后改、双进程栅栏竞写、3 点故障注入恢复 | `scripts/matrix4-s17-a3-races-faults.mjs` + `scripts/matrix4-supplement-revoke-race.mjs` | `0` / `0` | **14 / 14** + **20 / 20** 补充竞态 | **PASS** | 跨端同键重放与 409 冲突、先问后改各自幂等、真实双进程 4 类竞写（含 20 轮撤权竞态实测复核胜 10 / 撤权胜 10）、3 点故障注入（回执前 ABORT、写中真实 `SIGKILL`、已提交丢响应）+ 重启前只读 SQLite 无半写 + 冷重启原键恢复全部通过 |

---

## 三、新检出缺陷与观察项清单（含最小复现）

### 1. `R1-F52-01-A`【High / 残余阻塞缺陷：`BUG-B043-F52-01` 未完全封口，违反 F52-A1、S17-A1】
- **位置**：`packages/contracts/review.ts:7-9`（`checkRequest`、`secondRequest`）及共用该函数的 `src/revision.ts:118`、`web/SelectionReply.tsx:197`。
- **现象与实测证据**：
  无引号混合“改稿 + 查证/核对”指令使用高频中文词 **`顺带`**（矩阵 2 明确要求覆盖 `先/再/顺便/同时/顺带`）或 **`一起`** 时，绕过 `replacementCommand()` 的混合意图拦截，返回非空替换串，在 HTTP / 真实 CLI / 真实 stdio MCP 三端 `task.revise` 均**返回 `200 completed` 静默生成新版本（V2–V7），并把复核提问文本直接写入稿件正文**：
  1. `改为周六，顺带查资料` → V2 正文被污染为 `2. 周六，顺带查资料。`
  2. `改为周六顺带找一下依据` → V3 正文被污染为 `2. 周六顺带找一下依据。`
  3. `改为周六，顺带对比一下资料` → V4 正文被污染为 `2. 周六，顺带对比一下资料。`
  4. `把这句改成下周一顺带评估一下` → V5 正文被污染为 `2. 下周一顺带评估一下。`
  5. `改为周六，顺带说一下依据` → V6 正文被污染为 `2. 周六，顺带说一下依据。`
  6. `改为周六，一起查资料` → V7 正文被污染为 `2. 周六，一起查资料。`
  （注：同批指令发往 `task.review` 均返回 `422 clarify`，但因为 `SelectionReply.tsx:197` 同样依赖 `replacementCommand()` 路由，前端与后端都会放行至改稿写库。）
- **根因**：`checkRequest` 收录了 `顺便`、`比对|对照`、`查一下|查下|查证|查查|查一查|查清|请查`，但遗漏了 `顺带`、`对比`、`查资料/查依据`；`secondRequest` 收录了 `顺手`，但遗漏了 `顺带`、`一起`。
- **最小独立复现命令与退出码**：
  `source $BOTCAMP_ENV && node ../../b04-3-ffe7a5fc-r1-macmini/r1-rev2-evidence/scripts/repro-r1-f52-01-shundai.mjs` → 退出码 **`1`**（6/6 静默增版污染正文，证据 `logs/repro-r1-f52-01.json`、`logs/repro-r1-f52-01.log`）。

### 2. `R1-F52-02-A`【High / 残余阻塞缺陷：`src/review.ts` 与 `tests/b043-audit.ts` 判定分歧致审计退出 1，违反 F52-A2 及核账一致性】
- **位置**：`packages/contracts/review.ts:44`（`questionText`）与 `src/review.ts:108-121` vs `tests/b043-audit.ts:24-31`。
- **现象与实测证据**：
  4 类自然合法的中文复核提问经 `task.review` 正常落库（`200 reviewed`）后，运行独立审计脚本 `tests/b043-audit.ts` 均**退出码 `1`（`B04.3 audit failed at line 120`）**，且双向分歧均存在：
  | 编号 | 选句 (`focus`) | 提问 (`question`) | 授权资料 | 独立预期 | 产品实际 (`src/review.ts`) | 审计脚本预期 (`b043-audit.ts`) | `b043-audit.ts` 退出码 |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | `DIV-1` | `预约功能已经上线` | `请复核预约功能已经上线属实吗？` | `上线记录：预约功能已经上线` | `supported` | **`unverified`**（误判） | `supported` | **`1`** |
  | `DIV-2` | `预约功能已经上线` | `资料是否支持预约功能已经上线？` | `上线记录：预约功能已经上线` | `supported` | **`unverified`**（误判） | `supported` | **`1`** |
  | `DIV-3` | `匹配成功后会自动建群` | `请问主助手，帮我查一下，这个功能上线了吗？` | `上线记录：匹配成功后会自动建群` | `supported` | `supported` | **`unverified`**（审计误判） | **`1`** |
  | `DIV-4` | `支持离线使用` | `请问，帮我查一下这句话属实吗？` | `验证通过：支持离线使用` | `supported` | `supported` | **`unverified`**（审计误判） | **`1`** |
- **根因**：
  - `DIV-1/2`：`questionText()` 仅检查 `question.startsWith(claim)`，未剥离前置动词（`请复核`/`资料是否支持`）后的无引号原句，导致 `src/review.ts` 残留原句文本、误落 `unverified`；而 `b043-audit.ts` 先剥离前置短语再匹配 `claim`，判为 `supported`。
  - `DIV-3/4`：`src/review.ts:110` 先清全部标点再匹配前缀，`请问主助手，帮我查一下…` / `请问，帮我查一下…` 正常判 `supported`；而 `tests/b043-audit.ts:25` 在主语与 `帮我` 之间仅允许 `\s*` 未允许中文逗号 `，`，导致 `帮我` 未剥离、预期 `unverified`。
- **最小独立复现命令与退出码**：
  `source $BOTCAMP_ENV && node ../../b04-3-ffe7a5fc-r1-macmini/r1-rev2-evidence/scripts/repro-r1-f52-02-audit-divergence.mjs` → 退出码 **`1`**（4/4 复现，证据 `logs/repro-r1-f52-02.json`、`logs/repro-r1-f52-02.log`）。

### 3. `R1-F52-01-B`【Medium-Low / 非阻断，安全失败无污染】
- **位置**：`packages/contracts/review.ts:3`（`edit` 正则）。
- **现象**：矩阵 2 显式要求的无引号纯替换反向对照 `替换成下周一发布` 在 HTTP / CLI / stdio MCP 均返回 `422 clarify`（0 写入，无污染）；而 `替换为下周一发布`、`改为周六见`、`把这句改成支持本地缓存`、`换成周五下午` 均正常写入新版本。原因在于 `edit` 正则写作 `(?:改为|改成|替换为|换成)`，漏列 `替换成`（但 `editVerb` 已含 `替换`）。

### 4. `R1-F52-02-B`【Low / 多记录笔记契约边界观察项，无误判且审计一致】
- **位置**：`src/review.ts:143`、`tests/b043-audit.ts:45-49`、`README.md:399`。
- **现象**：
  - 单标签跨行原句（如 `验证通过：东门 8 点开放\n西门 9 点开放`、`上线记录：预约功能\n已经上线`）**10/10 全部通过**（`supported`/`contradicted`/`conflict` 均正确且审计退出 0）。
  - 但当单条资料笔记内用 `\n` 拼接**多条不同标签记录**（`M3-3m1..3m4`：`功能说明：支持离线草稿保存\n验证通过：支持离线草稿保存`、`背景说明：草稿模块\n验证未通过：支持离线草稿保存`、`功能说明：预约功能已经上线\n上线记录：预约功能已经上线`、`上线记录：预约功能已经上线\n未上线记录：预约功能已经上线`）时，产品与审计脚本均将其视为“单条含额外行限定条件的记录”而统一保守返回 `unverified`（0 误判 `supported`，`b043-audit.ts` 退出 0），与 `M3-3m5`（`验证通过：支持离线草稿保存\n仅限内测白名单账号` → `unverified`）一致，并符合 README「每条资料只写一项记录…原句可跨行」的声明。需向常驻 QA 说明：若用户把多条记录写在同一条多行笔记里（含第 2 行是反证），当前规则不会拆分逐行识别。

---

## 四、四大矩阵分项详细证据

### 4.1 矩阵 1：`BUG-B043-S17-01` 三端授权、零知识反 Oracle 与 `SPEC-C8` 读锁（71 / 71 PASS）
- **日志与结果**：`logs/matrix1.log`、`logs/matrix1-results.json`。
- **混合待批与必拒裁决（`M1A-01..48`，全部 HTTP/CLI/stdio MCP 等价，0 写入、0 泄露）**：
  - `task.review`：`pending action` 配 revoked/missing/bogus/expired/wrong-perm/moved-out draft/source、`pending draft` 配 revoked/missing/bogus/expired/moved-out source 与 revoked/bogus action、`[pending src0, revoked/bogus/missing/expired/cross-task/moved-out src1]` 及反转顺序 `[revoked/bogus/moved-out src0, pending src1]`、跨任务 `materialId`、跨主体（`b`/`reader`/`none`）、自批 `grant.decide`、换主助手再换回（epoch 递增使旧权失效）全部返回 `403 forbidden`；注销会话在三端 `task.review`/`review.read`/`review.list` 均返回 `401 unauthenticated`。
  - `review.read`：`pending history` 配缺失/撤权/过期/错权限 draft 或撤权/过期 src1、`revoked history + pending draft`、`pending draft + revoked src1`、`[pending src0, revoked src1]` 与反转顺序、过期 history、跨主体均返回 `403 forbidden`。
- **零知识反 Oracle 矩阵（`M1B-01` + `M1B-pos-*`）**：
  - 构造私密复核覆盖 **0 条、1 条、2 条（`[0,1]` 与 `[1,0]`）、4 条（`[0,1,2,3]` 与 `[3,2,1,0]`）** 资料，另加**不存在的 `reviewId`** 与**用户乙的 `reviewId`**（共 9 个目标）。
  - 覆盖 7 类无权/未完整授权画像（已批 `review_history` + 待批 `review_draft` + 0 份 `sourceGrantIds`；0 权限；伪造授权；0–5 份伪造及真实资料授权；对本人私密复核使用待批 `review_history`；已批历史+草稿配待批资料授权；仅持 1 份资料授权；数量不匹配或换序），共执行 **291 次无权探测（其中 45 次三端全测）**：
    - 唯一 HTTP 响应签名数：**`1`**（状态 `403`，正文 `{"version":1,"ok":false,"error":"forbidden"}`，响应头 `cache-control: no-store`、`content-security-policy: default-src 'self'; frame-ancestors 'none'; base-uri 'none'`、`content-type: application/json; charset=utf-8`、`transfer-encoding: chunked`、`x-content-type-options: nosniff` 逐字节一致）；
    - 唯一 CLI 签名数：**`1`**（退出码 `1`，同 JSON）；唯一 stdio MCP 签名数：**`1`**（`isError: true`，同 JSON）；`nonForbiddenCount = 0`。
  - 正向对照：持有全部完整且同序已批授权时，0/1/2/2换序/4/4换序共 6 条私密复核三端均成功返回正确 `sources` 条数。
- **正向合法待批与撤权/移出重放（`M1C-01..09`）**：
  - `task.review` 合法 `pending action`/`pending draft`/`pending src1` 三端均返回 `200 status=pending`（0 写入）；`review.read` 原提交助手持 `pending review_history` + 原已批 draft/sources 三端返回 `200 status=pending`；批准后三端等价成功；移出引用资料后 `review.read` 与 `task.review` 重放三端立拒 `403 forbidden`，移回恢复。
- **读锁优化与并发安全（`SPEC-C8`，`M1D-01..04`）**：
  - **1,200 ms 外部 `BEGIN IMMEDIATE` 写锁期间实测延迟**：`task.read` **`1.39 ms`**、`review.list` **`1.91 ms`**、本人 `review.read` **`1.96 ms`**、受托 `review.read` **`2.22 ms`**，4 个并发读在写锁持有第 **`2.54 ms`** 即全部完成（完全消除初验 1,278 ms 阻塞）。
  - **双服务进程并发 `grant.revoke` 风暴**：撤权前成功 `454` 笔，撤权提交后发起的请求成功 **`0`** 笔，拒绝 `1,631` 笔，非预期错误 **`0`**，撤权后双服+CLI+MCP 立拒 `403`。
  - **快照中外部撤权确定性注入（`PRAGMA data_version` 校验）**：第二连接在只读快照 `COMMIT` 前提交撤权（`injected=1`），`execute()` 检测到 `data_version` 变化后丢弃旧读结果并重走写锁鉴权，首次与后续均返回 `403 forbidden`。
  - **双服务进程并发资料移出 + 失权重放**：移出前成功 `408` 笔，移出提交后成功 **`0`** 笔，拒绝 `1,475` 笔，非预期错误 **`0`**，移出后 `task.review` 原键重放三端全拒 `403`。

### 4.2 矩阵 2：`BUG-B043-F52-01` 混合意图与反向对照（26 / 33，检出 `R1-F52-01-A`、`R1-F52-01-B`）
- **日志与结果**：`logs/matrix2.log`、`logs/matrix2-results.json`、`logs/repro-r1-f52-01.json`。
- 初验 4 例（`M2A-01..04`）、7 例 `先/再/顺便/同时` 及正反语序非示例（`M2A-05..11`）、4 例整稿混合（`M2W-01..04`）全部在 HTTP / CLI / stdio MCP 返回 `422 clarify`、0 增版。
- 6 例带 `顺带`/`一起` 的选句混合指令（`M2A-12..17`）在三端 `task.revise` 静默增版并污染正文（见 `R1-F52-01-A`）。
- 4 例带引号含 `资料`/`证据`/`上线`/`确认`/`字数` 正文替换（`M2P-Q1..Q4`）、4 例无引号纯替换（`改为周六见`、`替换为下周一发布`、`把这句改成支持本地缓存`、`换成周五下午`）、2 例纯复核提问（`M2P-R1..R2`）三端 100% 通过；唯 `替换成下周一发布`（`M2P-U2`）返回 `422 clarify`（见 `R1-F52-01-B`）。

### 4.3 矩阵 3：`BUG-B043-F52-02` 独立语义、审计、不可变性与代理对（115 / 123，检出 `R1-F52-02-A`、`R1-F52-02-B`）
- **日志与结果**：`logs/matrix3.log`、`logs/matrix3-results.json`、`logs/repro-r1-f52-02.json`。
- **全量预计算矩阵通过项**：
  - 含“上线”原句（引号/尾句号/无引号 × 5 类资料 × 选句/整稿）：**50 / 50 PASS**。
  - 含 `发送`/`字数` 非示例原句（选句/整稿、三端）：**6 / 6 PASS**。
  - 跨行原句笔记（单标签多行内容 × 选句/整稿）：**10 / 10 PASS**。
  - 观点词 `可靠`/`真的` + `验证未通过` 反证：**8 / 8 PASS**（均正确判 `contradicted`，无资料判 `unverified`）。
  - 残句/缺主语（`请复核这句话有没有`、`请复核这句话吗`、`这个`、整稿无匹配 `属实吗`）：**6 / 6 PASS**（0 误判 `supported`；另绑定选句 `支持离线使用` + `属实吗` 返回 `supported`）。
  - 自然中文问法三端等价明细（全部选句 + 整稿、HTTP / CLI / stdio MCP 100% 等价）：
    - `请主助手查一下，这个功能上线了吗？`：上线记录→`supported`、功能说明→`unverified`、未上线记录→`contradicted`（6/6 PASS）
    - `这句话对不对？`：验证通过→`supported`、验证未通过→`contradicted`（4/4 PASS）
    - `这项功能上线了吗？`：上线记录→`supported`、功能说明→`unverified`（4/4 PASS）
    - `资料是否支持这句话？`：验证通过→`supported`、验证未通过→`contradicted`（4/4 PASS）
    - `有上线记录吗？`：上线记录→`supported`、功能说明→`unverified`（4/4 PASS）
  - 主表全部 107 条落库复核经 `tests/b043-audit.ts` 校验退出码 **`0`**（改稿前与改稿后各跑一次均退出 `0`）。
  - 显式改稿生成 V4 并冷重启服务后，重读全部 **107 条**旧复核（含三端抽核），`outcome`/`answer`/`versionId`/`focus`/`scope`/`sources` **0 变更（100% 不可变）**。
  - 截断 UTF-16 孤立高/低代理对与空选区（`task.review` 5 例 + `task.revise` 2 例，三端）：**7 / 7 返回 `422 reselect`**（不再报 `400 invalid`）。
- **检出项**：4 例合法自然问句触发 `src/review.ts` vs `tests/b043-audit.ts` 双向分歧并致审计退出码 `1`（见 `R1-F52-02-A`）；单条笔记内 `\n` 拼接多标签记录保守落 `unverified`（见 `R1-F52-02-B`）。

### 4.4 矩阵 4：S17-A3 幂等、双进程栅栏竞写与 3 点故障恢复（14 / 14 + 20 / 20 PASS）
- **日志与结果**：`logs/matrix4.log`、`logs/matrix4-results.json`、`logs/matrix4-supplement.log`、`logs/matrix4-supplement-revoke-race.json`。
- **Part 4A（跨端重放与先问后改，6/6 PASS）**：HTTP→CLI→MCP 同键重放 `replayed=[false,true,true]` 且结果一致、版本保持 V3；同键改问题/改资料/改选区（含选句换整稿）三端均 `409 conflict`；先问 V3 后改 V4 各自跨端幂等、跨操作键碰撞 `409`、V4 后重放旧复核仍指 V3；`b043-audit.ts` 退出 `0`。
- **Part 4B（双真实进程共享 WAL 库同步栅栏竞写，5/5 + 20/20 PASS）**：
  - 同键同参复核（5 轮）：每轮严格 1 新写 + 1 重放、同 `reviewId`/`receiptId`，库增 +5。
  - 同键异问复核（5 轮）：每轮严格 1 胜 `200` + 1 负 `409 conflict`，库增 +5。
  - 复核 + 显式改稿交错（5 轮）：复核均停留在当期基线版、改稿严格递增至 V8，0 锁错/500。
  - 受托复核 + `grant.revoke` 竞态（初轮 10 轮 `reviewWon=10` + 补充交替时序 20 轮 **`reviewWon=10, revokeWon=10`**）：所有 30 轮原子串行化，复核先胜者撤权后双服重放立拒 `403`，撤权先胜者复核立拒 `403` 且库增 `0`；`b043-audit.ts` 退出 `0`。
- **Part 4C（3 点故障注入 + 重启前独立只读核库 + 冷重启原键恢复，3/3 PASS）**：
  1. **写回执前触发器 `RAISE(ABORT)`**：服务端返回 `503 unavailable`；重启前 Node `readOnly` 与 `sqlite3 -readonly` 均核实 `wal / ok / fk=0 / reviews=0 / receipts=0 / review_msgs=0`；移除触发器冷重启后原键三端恢复 `replayed=[false,true,true]`，库为 1/1/1，`b043-audit.ts` 退出 `0`。
  2. **写中真实 OS `SIGKILL`**（`fault-sigkill-midwrite.mjs` 在 `INSERT INTO reviews` 之后、`INSERT INTO receipts` 之前强杀服务端进程，`signal=SIGKILL`）：重启前 Node `readOnly` 与 `sqlite3 -readonly` 核实事务完整回滚（`wal / ok / fk=0 / reviews=0 / receipts=0 / review_msgs=0`，0 半写）；冷重启后原键三端恢复 `replayed=[false,true,true]`，库为 1/1/1，`b043-audit.ts` 退出 `0`。
  3. **已提交丢响应**（`fault-drop-after-commit.mjs` 在 WAL 事务提交后、`writeHead` 刷出前销毁套接字）：重启前 Node `readOnly` 与 `sqlite3 -readonly` 核实已完整落库 `1/1/1`（`wal / ok / fk=0`）；冷重启后原键跨 HTTP/CLI/MCP 均返回 `200`、`replayed=true` 且与重启前落库的 `reviewId`/`receiptId` 完全一致，库仍严格 `1/1/1`，`b043-audit.ts` 退出 `0`。

---

## 五、事后对照 Dev 交接（`B04.3-第1轮退修-Dev冻结交接-ffe7a5f.md`）

- **吻合项**：S17-01 授权拒绝优先级与零知识反 Oracle、`SPEC-C8` WAL 读快照 + `PRAGMA data_version` 撤权防护、孤立 UTF-16 代理对/空选区回 `422 reselect`、初验 4 例混合意图、自然问法（如 `请主助手查一下，这个功能上线了吗？`、`这句话对不对？`、`这项功能上线了吗？`）、跨行原句、S17-A3 双进程与 3 点故障恢复，均与 Dev 交接实测吻合。
- **差异原因**：
  1. Dev 的 `tests/b043-meaning.test.ts` 覆盖了 `顺便`/`顺手`/`同时`/`然后`/`接着`/`并且` 等 21 条混合样本，但未测试高频同义词 **`顺带`** 与 **`一起`**（`R1-F52-01-A`），也未测试无引号 **`替换成`**（`R1-F52-01-B`）。
  2. Dev 的独立核账器与产品 `src/review.ts` 各自维护一套前置词和标点清洗正则，但测试集未覆盖「前置动词后接无引号原句」（`DIV-1/2`）和「`请问`/`请问主助手` 后带中文逗号再接 `帮我`」（`DIV-3/4`），因而漏过了导致 `tests/b043-audit.ts` 退出码 `1` 的双向分歧（`R1-F52-02-A`）。

---

## 六、双轴代码审查（按 `code-review` 技能分离报告 `2a256e17..ffe7a5fc`）

### Standards
- **文档规范硬违规**：**0**（严格 TypeScript、共享 `packages/contracts` 契约层、不改 schema、保持单事务写回执、未修改受保护治理文件）。
- **基线代码异味（判断项，3 项）**：
  1. **Duplicated Code（逻辑漂移风险）** — `packages/contracts/review.ts:34-45` + `src/review.ts:108-121` vs `tests/b043-audit.ts:18-50`：独立核账不复用产品代码符合审计原则，但两侧手工维护的中文前缀/标点清洗正则顺序与字符集不一致（`questionText` 仅在索引 0 剥离无引号 `claim`，`b043-audit.ts:25` 漏掉 `帮我` 前逗号），直接引发 `R1-F52-02-A`。
  2. **Primitive Obsession / 脆弱内联词表** — `packages/contracts/review.ts:3-10`：`edit`/`checkRequest`/`secondRequest` 将中文近义动词与连接词硬编码在多条分散正则中（有 `顺便`/`顺手` 缺 `顺带`，有 `替换为`/`换成` 缺 `替换成`，有 `比对`/`对照` 缺 `对比`），导致 `R1-F52-01-A` 与 `R1-F52-01-B`。
  3. **Divergent Change** — `src/service.ts:242-249, 271-275`：通用 `execute()` 事务外层内联了 `review.read` 专属的 `PRAGMA data_version` 双检逻辑和 `task.review` 专属的 Zod 路径嗅探逻辑，后续新增只读或选区操作时需反复修改通用入口。

### Spec
1. **S17-01 与 `SPEC-C8`（`src/review.ts:81-106, 172-191`、`src/service.ts:242-249`）**：**完整达标** — 明确拒绝严格优先于待批，彻底封堵私密历史 0/1/2/4 条资料及顺序/存在性 Oracle，只读 `review.read` 解除 1.2s 写锁阻塞且保持跨连接撤权一致性。
2. **F52-01（`packages/contracts/review.ts:3-25`）**：**部分实现 / 存在缺口** — 对应 `team/当前任务.md` 验收条件 1（"只问意见、真假或资料与明确改稿各自独立受理，歧义先澄清"）及本轮退修要求（"无引号、无标点、改稿与核对混合…都不得静默改稿"），6 例 `顺带`/`一起` 混合指令仍穿透拦截静默增版并污染正文（`R1-F52-01-A`）；另无引号 `替换成` 被误拒（`R1-F52-01-B`）。
3. **F52-02（`packages/contracts/review.ts:34-45`、`src/review.ts:108-151`、`tests/b043-audit.ts:18-50`）**：**部分实现 / 存在分歧** — 对应 `team/当前任务.md` 验收条件 2 及退修要求（"独立区分引用内容与实际问题…核对三端与历史、重放、独立账本"），核心初验 5 类缺陷均已修复，但 `DIV-1/2`（前缀动词后无引号原句误落 `unverified`）与 `DIV-3/4`（逗号接 `帮我` 致审计预期 `unverified`）使 `tests/b043-audit.ts` 在合法落库数据上以退出码 `1` 失败（`R1-F52-02-A`）。
4. **S17-A3**：**完整达标** — 跨端同键幂等、异参 `409`、双进程竞写与 3 点故障恢复全部符合规范。

**双轴汇总**：Standards 轴共 0 项硬违规 + 3 项判断项（最突出：`packages/contracts/review.ts` 与 `tests/b043-audit.ts` 分散正则漂移/漏词）；Spec 轴共 2 项阻断级残余缺陷 + 1 项非阻断正向缺口 + 1 项边界观察（最突出：`R1-F52-01-A` 带 `顺带`/`一起` 混合指令静默改稿污染正文，以及 `R1-F52-02-A` 4 类合法问句致 `b043-audit.ts` 退出 1）。

---

## 七、出站网络审计、资源清理与基线零改动核验

- **出站网络审计（`logs/outbound-net-audit.jsonl`）**：全程对所有服务端、CLI、stdio MCP 与驱动进程挂载 `scripts/net-observer.mjs`，共采集 **`6,260`** 条事件（`tcp.connect=318`、`dns.lookup=29`、`diag:net.client.socket=318`、`diag:undici:request:create=5,595`），唯一目标主机 **`["127.0.0.1"]`**，非回环连接数 **`0`**。
- **清理与脱敏**：临时测试站点 **`0`** 残留；证据目录内 `*.token` 与 `*.sqlite*` 文件数 **`0`**；关联残留进程 **`0`**；日志、报告与 JSON 摘要脱敏扫描（Authorization 凭据头字面串及令牌环境变量名）命中 **`0`**。
- **副本与源库零改动**：`repo-r1-rev2` 全部 93 个非依赖文件前后 SHA-256 校验 `diff` 为空（`REPO_R1_REV2_UNCHANGED=true`）；源库 `../../../..` 的 `HEAD`/`HEAD^{tree}`/`HEAD^` 与 `git status --porcelain` 前后 `diff` 为空（`SOURCE_REPO_UNCHANGED=true`）。
- **未测边界（本角色范围外）**：双屏真实 Chrome GUI 交互与 `BUG-B043-F52-03`、默认 WAL 建站/升级/`BUG-B043-WAL-01` 停服排空、千并发 60s 正式压测与专人逐笔核账、PostgreSQL 17 云端及真机触控、真实外部模型与 S19 新增审批。
