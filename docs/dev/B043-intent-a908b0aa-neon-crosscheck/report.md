# B04.3 意图与正文分离调整 · 隔离反例与跨入口（真实 CLI / stdio MCP）核查报告

## 1. 环境、规则、分工与模型档核实

- **任务角色与成员**：B04.3 意图与正文分离调整 · 隔离反例与跨入口验证成员（`task-redacted` / `ctx-redacted` / `orca_session_id:ref-redacted`）。
- **直接核实的模型与推理档及依据**：
  - **模型与推理档**：**Gemini Neon (XHigh)**。
  - **直接依据**：Orca 派工会话运行时配置明确声明 `Configured model=gemini-4-neon effort=xhigh`，且会话设置元数据标注 `Model Selection: Gemini Neon (XHigh)`。
  - **核实边界说明**：本机终端环境变量及工作区文件不包含上游推理服务遥测接口，除上述 Orca 派工配置元数据外无额外本地探针可二次反查，已按实注明，不作猜测。
- **物理路径与 Git 基准核实**（已按要求先 `source $BOTCAMP_ENV`）：
  - 物理路径 `pwd -P`：`../../..`
  - Git 根 `git rev-parse --show-toplevel`：`../../..`
  - 主仓 `HEAD`：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（全程未修改、未重置、未提交）
  - 主仓暂存区：保留原 `42` 个暂存文件零变更
  - 只读受测原候选树：`7cca40e7a04d80a2472e488ae9d710d8327d8b0c`（`git --no-optional-locks cat-file -t` 确认类型为 `tree`；通过 `git --no-optional-locks archive` 导出至本目录隔离副本，零修改原仓及导出代码）
  - 本地运行环境：`node v24.23.0`（`$BOTCAMP_HOST/toolchain/bin/node`），仅使用本地已有依赖，无外部网络请求或外部模型调用
- **已有写入者与协作边界核对**：
  - 主工作区写入仅限 Codex `ctx-redacted`（取消与重试，观测到 `.evidence/B043-cancel-f4e0c81e/`）；
  - Codex `ctx-redacted` 隔离复现父版及原候选 D 系列、优先 HTTP（观测到 `.evidence/B043-intent-a908b0aa-codex/`）；
  - 本成员未触碰主仓产品代码，未读取或运行其他成员副本，未重复其 HTTP D01–D15 矩阵，未读任何 QA 资料，仅写入新建且无冲突的 `.evidence/B043-intent-a908b0aa-neon-crosscheck/`。
- **已读治理与方法文档**：`AGENTS.md`、`team/Dev.md`、`team/当前任务.md`、Lead 三份交接文档（`B04.3-Dev-额外退修-明确复核与确认改稿.md`、`B04.3-Dev-取消与重试一致性.md`、`B04.3-Gemini-意图根因与调整结论.md`），以及 `~/.agents/skills/tdd/SKILL.md`、`~/.agents/skills/diagnosing-bugs/SKILL.md`。

---

## 2. 证据路径、实跑命令与退出码

- **证据目录**：`../B043-intent-a908b0aa-neon-crosscheck/`
  - 本报告：`report.md`
  - 可复用 TDD 隔离回归测试：`repro/b043-neon-crosscheck.test.ts`（支持 `BOTCAMP_ROOT` 指向任意工作区或导出副本，通过真实 CLI `src/cli.ts`、真实 stdio MCP `src/mcp.ts` 与 HTTP 公共接缝执行）
  - 观测诊断脚本：`repro/run-crosscheck.ts`
  - 原始结构化结果：`logs/crosscheck-results.json`
  - 诊断运行日志：`logs/run-crosscheck.log`
  - 真实 stdio MCP `ListTools` 元数据快照：`logs/mcp-tools-meta.json`
  - TDD 红例基线日志（连续两轮确定性复现）：`logs/tdd-red-baseline.log`、`logs/tdd-red-run2.log`

### 执行命令与退出码记录

| 序号 | 用途 | 命令（均在 `source $BOTCAMP_ENV && cd ../../..` 下执行） | 退出码 | 结果摘要 |
| --- | --- | --- | --- | --- |
| 1 | 导出只读候选树 `7cca40e7` | `git --no-optional-locks archive 7cca40e7a04d80a2472e488ae9d710d8327d8b0c \| tar -x -C .evidence/B043-intent-a908b0aa-neon-crosscheck/candidate-7cca40e7` | `0` | 成功导出完整只读树至隔离副本；`.evidence/` 已由 `.gitignore` 忽略 |
| 2 | 17 项跨入口观测诊断（真实 CLI + stdio MCP + SQLite 表增量 + 模拟模型计数 + `b043-audit`） | `node .evidence/B043-intent-a908b0aa-neon-crosscheck/repro/run-crosscheck.ts` | `0` | 汇总：总计 17 项，**2 通过基线、12 业务缺陷、2 契约歧义、1 平台/会话边界行为** |
| 3 | 可复用 TDD 红例基线（第 1 轮） | `BOTCAMP_ROOT=.evidence/B043-intent-a908b0aa-neon-crosscheck/candidate-7cca40e7 BOTCAMP_TMP_DIR=.evidence/B043-intent-a908b0aa-neon-crosscheck/tmp-test node --test .evidence/B043-intent-a908b0aa-neon-crosscheck/repro/b043-neon-crosscheck.test.ts` | `1`（预期红例） | `tests 16, pass 5, fail 11`（耗时 4.56s）；正例基线全绿，11 项新缺陷稳定报红 |
| 4 | 可复用 TDD 红例基线（第 2 轮确定性复验） | 同命令 3 | `1`（预期红例） | `tests 16, pass 5, fail 11`（耗时 5.00s），与第 1 轮逐项完全一致 |

---

## 3. 最小正反对实测总表（真实 CLI / stdio MCP / 跨端状态）

所有样本均为本地隔离站点空账号从 V1 顺序构造至 V3（含个人定稿 V3、重复目标句第二处、emoji `🎬`/`☕` 与本地获准 `task.note` 资料；委托用例使用 `grant.issue` 有效授权 `writer`），挂载本地确定性模拟模型计数器（`options.model`）记录 `generate`/`lookup` 调用次数，核对用户可见输出（CLI stdout 与退出码、MCP `structuredContent`/`content[0].text`/`isError`）、确认前后版本号、正文逐字比对、回执与全表增量。

### 3.1 分类判定汇总

| 分类 | 编号 | 数量 | 说明 |
| --- | --- | --- | --- |
| **业务缺陷（BUSINESS_DEFECT）** | `NC-01`, `NC-02`, `NC-03`, `NC-06`, `NC-07`, `NC-08`, `NC-09`, `NC-10`, `NC-11`, `NC-13`, `NC-14`, `NC-16(b/c)` | 12 | 违反“引文与要求分界”“撤回/未决不误写不进预览”“口语与字面互斥”“要求变化旧预览服务端失效”等业务目标 |
| **契约歧义（CONTRACT_AMBIGUITY）** | `NC-00`, `NC-04` | 2 | MCP 工具描述缺失 `instruction` 前缀与引号语法说明；`task.revise` 对非法额外字段误返 `reselect` 而非 `invalid` |
| **平台/会话设计行为（PLATFORM_BEHAVIOR）** | `NC-15` | 1 | `session.open` 会话令牌与 CLI/MCP 静态令牌按 `session_digest` 隔离（安全属性，但跨会话新建预览同样不失效旧预览，需明确作用域） |
| **通过基线（PASS）** | `NC-05`, `NC-10a`, `NC-11a`, `NC-12`, `NC-16a` | 5（含子项） | 多行引号内字面问句跨端确认、合法口语改写 1 次生成/0 次重放调用、受限 MCP 不泄露正文、同键改要求 `conflict` 与取消失效、CLI/MCP UTF-16/emoji/换行/反斜杠保真均正常 |

### 3.2 五大维度最小正反对与实测差异明细

#### 维度一 · 引文与要求分界（`NC-01` ~ `NC-04`）

| 编号 | 最小正反对与入口 | 预期结果 | 候选 `7cca40e7` 实测结果（用户所见 / 模拟调用 / 版本 / 正文 / 回执与表增量） | 定性与源码定位 |
| --- | --- | --- | --- | --- |
| **NC-01** | `focus="支持离线发布功能"`，资料 `上线记录：支持离线发布功能`<br>**正**：`「支持离线发布功能」这个功能上线了吗？`<br>**反**：`「支持离线发布功能」我先留档`<br>入口：CLI & stdio MCP (`task.review`) | 正例：`supported` (+1 review)；<br>反例（非复核陈述）：`422 clarify`，CLI 退出码 `1`，MCP `isError=true`，0 review 写入，0 版本，0 模型调用 | 正例：CLI/MCP 均 `ok=true, outcome=supported` (+1 review)。<br>**反例异常**：CLI（退出码 `0`）与 MCP（`isError=false`）**双双受理**，返回 `status="reviewed", outcome="unverified"`，**各写入 +1 `reviews`、+2 `messages`、+1 `receipts`**；版本保持 V3；模型调用 `0`。且 `b043-audit.ts` 放行未报错（`integrity=ok, reviews=4`）。 | **业务缺陷**<br>`packages/contracts/review.ts:182` 兜底正则测原始 `value` 而非去引文后的 `words`，将绑定引文中的“发布”泄漏为复核意图。 |
| **NC-02** | `focus="点击发送按钮可修改备注"`，资料 `验证通过：点击发送按钮可修改备注`<br>**正A**：`「点击发送按钮可修改备注」属实吗？`<br>**正B**：`关于「点击发送按钮可修改备注」属实吗？`<br>**正C（整稿）**：`针对「点击发送按钮可修改备注」，这句话属实吗？`<br>入口：CLI & stdio MCP (`task.review`) | 正A/B/C 均应先剥离绑定引文，仅对引文外问句判定，返回 `reviewed/supported` | 正A：CLI/MCP 返回 `supported`。<br>**正B/C 异常**：CLI（退出码 `1`）与 MCP（`isError=true`）均误拒为 **`422 clarify`**（0 写入，0 模型调用）。 | **业务缺陷**<br>`packages/contracts/review.ts:34-89` `questionText()` 仅从句首顺序吞白名单 `address`，遇到“关于/针对”即中止扫描，**未剥离绑定引文**，导致引文内“发送/修改”命中 `L180 change.test(words)` 被误拦。 |
| **NC-03** | `focus="支持收集用户意见"`，资料 `验证通过：支持收集用户意见`<br>**正（真意见）**：`这句读起来通顺吗？`<br>**反（超范围事实问）**：`「支持收集用户意见」在海外也可用吗？`<br>入口：CLI & stdio MCP (`task.review`) | 真意见返回“仅看措辞...”；<br>超范围事实问返回 `unverified`（“无法确定问题和引用是同一项说法...”），**不能返“仅看措辞”** | 真意见：返回“仅看措辞...”。<br>**超范围事实问异常**：CLI 与 MCP 均返回 `outcome="unverified"` 但答复为 **`"仅看措辞，原句共 8 个字符。朗读时可结合上下文检查主语和停顿。事实未核实，原稿未改。"`**；且独立审计 `b043-audit.ts` **同步误判未报错**。 | **业务缺陷**<br>`packages/contracts/review.ts:174` `opinion.test(original)` 与 `tests/b043-audit.ts:57` 均测含引文的原始串，将引文内“意见”误判为措辞询问。 |
| **NC-00 / NC-04** | MCP `ListTools` 元数据核查 + `task.revise` 契约边界：<br>(a) 裸正文 `instruction="计划支持离线使用"` (MCP)<br>(b) 显式引原句 `把「支持离线使用」改为「计划支持离线使用」` (CLI)<br>(c) 多传非法字段 `replacement="计划支持离线使用"` (MCP)<br>(d) **正例**：`改为「计划支持离线使用」`（CLI 预览 → MCP 确认） | 正例跨端预览不增版、确认后仅改第二处生成 V4；<br>非法额外字段应返回 `400 invalid` 而非 `422 reselect`；<br>MCP 描述应说明 `instruction` 前缀与引号规则 | 正例 PASS：CLI 预览后 V3 不变，MCP 确认生成 V4，仅第二处替换、第一处未动、0 模型调用。<br>**契约问题**：<br>1. `ListTools` 中 `phase`/`mode` 未标 required，`descriptions['task.revise']` 未提及 `mode=replace` 需 `改为` 前缀或引号；<br>2. (a)(b) 均返 `clarify`；<br>3. (c) 多传 `replacement` 在 MCP 返回 **`error="reselect"`**（误导调用方以为选区失效！）。 | **契约歧义**<br>`src/mcp.ts:20` 描述缺前缀/引号说明；`src/revision.ts:285` 将全部 Zod 校验失败一律映射为 `reselect`（与 `src/service.ts:266-272` 区分 `invalid` vs `reselect` 不一致）。 |

#### 维度二 · 引号内字面问句（`NC-05` ~ `NC-06`）

| 编号 | 最小正反对与入口 | 预期结果 | 候选 `7cca40e7` 实测结果 | 定性与源码定位 |
| --- | --- | --- | --- | --- |
| **NC-05** | **正**：`改为「预约功能今天上线了吗？\n来 BotCamp 聊聊吧。」`（CLI 预览 → MCP 确认）<br>**反1**：`改为预约功能今天上线了吗？`（CLI & MCP）<br>**反2**：`改为「预约功能今天上线了吗？」顺便核实一下`（CLI & MCP） | 反1/反2 均 `422 clarify`、0 表增量；<br>正例预览逐字保留 `\n`、`？`、`吧`，确认前 V3、确认后 V4 逐字符一致，0 模型调用 | **全部符合预期（PASS）**：反1/反2 在 CLI/MCP 均 `clarify`、表增量 `0`；正例 CLI 预览 `replacement` 逐字一致，MCP 确认生成 V4（`mcpTextEqualsStructured=true`），V3 完整保留，模型调用 `0`。 | **通过基线（PASS）** |
| **NC-06** | **正A（非对称「」）**：`改为「点击「离线模式」后能用吗？」` (CLI)<br>**正B（异种""+''）**：`改为"点击'离线模式'后能用吗？"` (MCP)<br>**正C（对称""无问号）**：`改为"点击"离线模式"开关"` (MCP)<br>**冲突项（对称""含问号/逗号）**：`改为"点击"离线模式"后能用吗？"` (CLI & MCP) 与 `改为"点击"离线模式"，即可使用"` (MCP) | 同类嵌套引号内含字面问句或逗号的行为应与「」及单引号一致，或在契约中清晰界定 | 正A/正B/正C 均 `status="preview"`；<br>**冲突项异常**：对称 ASCII 双引号含问号或逗号在 CLI 与 MCP 均被误拒为 **`422 clarify`**（0 预览、0 写入）。 | **业务缺陷（与 NC-08 构成契约最小冲突对）**<br>`packages/contracts/review.ts:108` 在 `parts.length > 3` 时一刀切禁止中间任意段出现 `[，,；;。！？\n]`。 |

#### 维度三 · 嵌套引号和撤回（`NC-07` ~ `NC-09` & `NC-16c`）

| 编号 | 最小正反对与入口 | 预期结果 | 候选 `7cca40e7` 实测结果 | 定性与源码定位 |
| --- | --- | --- | --- | --- |
| **NC-07** | **正（引号开头+嵌套引号）**：`改为「离线模式」支持“静音播报”` (CLI & MCP) vs 对照 `改为新版「离线模式」支持“静音播报”` (MCP)<br>**反（嵌套引号外撤回/未闭合撤回）**：`改为「点击「离线模式」开关」，先不改了` / `…，不用了` / `改为「点击「离线模式」，先不改了` (CLI) | 两个正例均正常预览；<br>三条撤回反例均 `422 clarify`、0 写入 | 三条撤回反例均正常拦为 `clarify`；对照加“新版”正常 `preview`；<br>**正例异常**：`改为「离线模式」支持“静音播报”` 在 CLI 与 MCP 均被误拦为 **`422 clarify`**。 | **业务缺陷**<br>`packages/contracts/review.ts:152` 只要 `copy[0]` 为引号即短路进入 `quotedCopy()`，失败后不再回退 `statement()`。 |
| **NC-08** | **对照（`还是`）**：`改为"点击「离线模式」"还是"点击「在线模式」"` (CLI)<br>**反1（`或者`+嵌套引号）**：`改为"点击「离线模式」"或者"点击「在线模式」"`（MCP 预览 → CLI 确认）<br>**反2（短句`或者`）**：`改为"周六"或者"周日"` (CLI)<br>**反3（无引号`或者`、`NC-16c`）**：`改为周六或者周日` (MCP) | 选项未决无论用“还是”还是“或者”、有无引号，均须 `422 clarify`、0 预览、0 写入 | 对照“还是”拦为 `clarify`（表增量 0）；<br>**反1/2/3 全部穿透**：<br>- 反1 MCP 签发有效预览 `replacement="点击「离线模式」\"或者\"点击「在线模式」"`，**跨端 CLI 确认后直接写坏 V4！**<br>- 反2 CLI 进入 `preview`（`"周六\"或者\"周日"`）；<br>- 反3 MCP 进入 `preview`（`"周六或者周日"`）；模型调用 `0`。 | **业务缺陷**<br>`packages/contracts/review.ts:111-115` 对称引号间连接词过滤未拦截“或者/或”；`L128` 也缺失“还是/或者”。 |
| **NC-09** | `focus="点击「离线模式」开关"`，资料 `验证通过：点击「离线模式」开关`<br>**正**：`「点击「离线模式」开关」属实吗？` (MCP)<br>**反对照**：`「点击「离线模式」开关」属实吗？不用查了` (CLI)<br>**反1/2**：`「点击「离线模式」开关」属实吗？不用了` (CLI) 与 `…先搁置` (MCP) | 正例 `supported`；<br>全部撤回均 `422 clarify`、0 review 写入 | 正例 `supported`；“不用查了”拦为 `clarify`（表增量 0）；<br>**反1/2 异常**：“不用了”(CLI) 与“先搁置”(MCP) **均被受理并落库**，返回 `ok=true, outcome="unverified"`，各写入 **+1 `reviews`、+2 `messages`、+1 `receipts`**；且 `b043-audit.ts` 放行未报错。 | **业务缺陷**<br>`packages/contracts/review.ts:93` `withdrawn` 要求 `不用` 后必接动词，漏掉独立撤回语“不用了/先搁置/免了/保留原句”，且 `L182` 兜底命中“属实”。 |
| **NC-16c** | **对照（逗号）**：`改为周六，不用了` (CLI)<br>**反（空格）**：`改为周六 不用了` (CLI) 与 `改为周六 先搁置` (MCP) | 全部撤回均应 `422 clarify`、0 预览 | 逗号版 `clarify`；<br>**空格版穿透**：“改为周六 不用了”(CLI) 与“改为周六 先搁置”(MCP) **均进入 `status="preview"`**！且揭示逗号版仅靠过拟合 `L135` 白名单偶然拦住。 | **业务缺陷**<br>`packages/contracts/review.ts:125` 未以空格分句 + `L93` `withdrawn` 缺失独立撤回语。 |

#### 维度四 · 口语改写与逐字替换冲突（`NC-10` ~ `NC-11`）

| 编号 | 最小正反对与入口 | 预期结果 | 候选 `7cca40e7` 实测结果 | 定性与源码定位 |
| --- | --- | --- | --- | --- |
| **NC-10a** | `excerpt="BotCamp 能为你匹配具有互补技能的创作者。"`（启用模拟模型计数）<br>- `把这句改成口语一点` → `replace`(CLI) vs `rewrite`(CLI 预览 → MCP 重试预览 → MCP 错模式冲突 → CLI 确认 → MCP 原键重放 → MCP 错模式重放)<br>- `改为「口语一点」` → `rewrite`(MCP) vs `replace`(CLI 预览 → MCP 确认) | 互斥拦截；合法 `rewrite` 预览调模型 **1 次**，重试/确认/重放 **0 额外调用**（`0→1→1→1→1`）；错模式返 `409 conflict`；引号字面 `「口语一点」` 仅 `replace` 生效且 0 模型调用 | **全部符合预期（PASS）**：`calls` 严格 `0→1→1→1→1`；预览重试返回同一 `previewId`；确认写 V4 正文精确一致；重放返回同一 `receiptId` 且 `replayed=true`；错模式均 `409 conflict`；`改为「口语一点」` 0 模型调用写入字面 `"口语一点"`。 | **通过基线（PASS）** |
| **NC-10b** | 未加引号的自然口语改写变体：<br>- `把这句改成口语化`（CLI `replace` → MCP 确认；MCP `rewrite`）<br>- `把这句改成更口语`（CLI `replace`；MCP `rewrite`）<br>- `把这句改成口语风格`（CLI `replace`；MCP `rewrite`）<br>- `把这句改成口语一点儿`（CLI `replace`；MCP `rewrite`） | `replace` 模式下**绝不能**将“口语化/更口语/口语风格”预览或写入为字面正文；`rewrite` 应兼容常见口语变体（如“口语一点儿/口语化”） | **严重漏拦（原 R2-REV4-S4 同类缺陷仍在！）**：<br>- `把这句改成口语化`：`replace` **进入 `preview`（`replacement="口语化"`），跨端 MCP 确认后生成 V4，将正文覆写为字面 `"口语化"`！** 而 `rewrite` 返 `clarify`。<br>- `把这句改成更口语`：`replace` 进入 `preview`（`replacement="更口语"`）；`rewrite` 返 `clarify`。<br>- `把这句改成口语风格`：`replace` 进入 `preview`（`replacement="口语风格"`）；`rewrite` 返 `clarify`。<br>- `把这句改成口语一点儿`：两模式均 `clarify`（漏 `儿`）。 | **业务缺陷**<br>`packages/contracts/review.ts:94,96` 的 `rewrite` 与 `change` 中的口语模式均硬编码要求尾字 `点`，且漏 `儿`/无`点`变体，导致未带“点”的改写指令直接穿透 `statement()` 变成字面替换。 |
| **NC-11** | **正例（受托 MCP）**：本人 `grant.issue(permission='revise')` 授 `writer` 执行 `把这句改得口语一点`，`writer` 走 MCP 预览 → CLI 确认<br>**缺陷A（委托未绑 mode 放大泄漏）**：本人授权 `把这句改成口语化`，`writer` 以 `mode='replace'` 走 MCP 预览 → CLI 确认<br>**缺陷B（内置口语无变化）**：无外部模型时对 `支持离线使用` 走 MCP `rewrite` 预览 | 正例：受限 MCP 不返回 `replacement` 字段，调模型 1 次，CLI 确认 V4；<br>缺陷A：委托及解析不应允许口语指令按字面落盘；<br>缺陷B：无改写结果应可区分原因且不残留空摘要挂起预览行 | **正例 PASS**：MCP 预览无 `replacement` 泄漏，`calls=1→1`，CLI 确认 V4。<br>**缺陷A复现**：`writer` 用 `mode='replace'` 在 MCP 取得 `previewId`（`engine='direct'`、无正文可见），CLI 确认直接生成 V4 写入字面 `"口语化"`！<br>**缺陷B复现**：无变化时 MCP 仅返笼统 `clarify`，数据库中残留 **1 行 `revision_previews`（`value_digest=""`）** + 1 行 `revision_jobs`（`state="failed"`），同键切换 `replace` 返 `409 conflict`。 | **业务缺陷（A）+ 契约/状态瑕疵（B）**<br>`packages/contracts/index.ts:30` `selectionGrant` 未绑定 `mode` 且 `src/revision.ts:43-53` 签发时不校验 `parseEdit`；`src/revision.ts:305,321` 在内置无变化失败后未清理 `revision_previews` 的空摘要占位行。 |

#### 维度五 · 要求变化后旧预览有效性 & 原文保真（`NC-12` ~ `NC-16`）

| 编号 | 最小正反对与入口 | 预期结果 | 候选 `7cca40e7` 实测结果 | 定性与源码定位 |
| --- | --- | --- | --- | --- |
| **NC-12** | **正例（同 `requestKey` 变更与取消）**：CLI 预览 `K1`（`改为「方案甲」`）→ MCP 改 `instruction`（`方案乙` 或多 1 空格）尝试确认/重预览/取消 → MCP 原样取消 → CLI 迟到确认 | 同键改要求（含仅多 1 尾空格）均 `409 conflict` 且 0 表变更；原样取消后迟到确认 `422 clarify`，保持 V3 | **全部符合预期（PASS）**：改要求确认/尾空白确认/重预览/改要求取消均 `409 conflict`、表增量 `0`；MCP 原样取消 `cancelled` 后，CLI 迟到确认返 `clarify`，保持 V3。 | **通过基线（PASS）** |
| **NC-13** | **跨端换新 `requestKey` 变更要求**：<br>1. CLI 预览 `K1`（`改为「周六上午」`）→ 得 `P1`<br>2. MCP 在同任务同选区变更要求，预览 `K2`（`改为「周日下午」`）→ 得 `P2`<br>3. CLI 发送迟到 `confirm(P1)`<br>4. MCP 发送最新 `confirm(P2)` | 服务端在收到新要求预览 `P2` 时应使旧预览 `P1` 失效；迟到 `confirm(P1)` 应拒为 `clarify`，随后 `confirm(P2)` 成功生成 V4（`周日下午`） | **严重跨端缺陷**：预览 `P2` 后 `revision_previews` 中 **`P1` 与 `P2` 同时存活（2 条活跃记录）**；第 3 步 CLI 迟到确认旧 `P1` **成功提交（`completed`, V3→V4）并将已弃用的「周六上午」写入 V4**；第 4 步用户最新预览 `P2` 反被挤废为 **`409 stale`**！ | **业务缺陷（高危）**<br>旧预览失效目前仅依赖浏览器端 `web/SelectionReply.tsx` 主动发 `cancel`，服务端 `src/revision.ts:173-181,250-258` 从未在同主体同任务新预览时作废旧预览。 |
| **NC-14** | **改稿模式切换（`rewrite`→`replace`）**：<br>1. CLI 预览 `K1`（`mode='rewrite'`, `把这句改得口语一点`）→ `calls=1`, 得 `P1`<br>2. MCP 变更要求为 `K2`（`mode='replace'`, `改为「手工定稿句。」`）→ `calls=1`, 得 `P2`<br>3. CLI 迟到 `confirm(P1)` | 切换为 `replace` 预览 `P2` 后，服务端应作废旧 `rewrite` 预览 `P1` 及其 `revision_jobs` 缓存；迟到确认 `P1` 应 `clarify` | **严重跨端缺陷**：`P2` 签发后 `K1` 的 `revision_jobs` 仍保持 `state="ready"`；CLI 迟到确认旧 `P1` **成功提交生成 V4（写入已放弃的模拟模型改写结果）**，`P2` 随后失败为 `stale`！ | **业务缺陷（高危）**<br>同 `NC-13`，`src/revision.ts` 未联动清理被新预览取代的旧 `revision_previews` 与未完成 `revision_jobs`。 |
| **NC-15** | **跨会话令牌边界**：<br>1. HTTP 用 `session.open` 临时令牌 `T_web` 预览 `K1` 得 `P_web`<br>2. CLI 用静态令牌 `a.token` 尝试确认/取消 `P_web`<br>3. MCP 用静态令牌 `a.token` 预览新要求 `K2` 得 `P_mcp`<br>4. `T_web` 确认旧 `P_web` | 跨会话禁止代确认/代取消（`403 forbidden`，安全隔离）；跨会话新预览是否作废旧预览需服务端明确策略 | CLI 用静态令牌确认/取消 `P_web` 均返回 `403 forbidden`（会话隔离有效）；但 MCP 新建 `P_mcp` 后，`T_web` 的旧 `P_web` 仍成功确认写入 V4。 | **平台/会话设计行为（叠加 NC-13 策略选择）**<br>`src/revision.ts:204` 按 `session_digest` 隔离属预期安全设计；但跨会话变更要求后的旧预览作废边界建议按 `(actor, task)` 统一收口。 |
| **NC-16a / 16b** | `excerpt="🎬 「支持」\n\"离线\""`，`replacement="🚀 「已替换」\n\"完成\" \\ok"`<br>**16a（正例保真）**：CLI 预览 → MCP 确认 → CLI `task.read` → MCP `task.download` + `b043-audit`<br>**16b（`phase='ask'` 带引文）**：CLI 裸问 `这句话有多少字？` vs MCP 带引文 `「🎬 「支持」\n"离线"」有多少字？` | 16a：emoji、换行、嵌套引号、反斜杠跨 CLI/MCP 逐字节无损保真；<br>16b：带绑定引文问字数应与裸问一致返回 `readonly`（11 个字符） | **16a PASS**：CLI 预览、MCP 确认、CLI `task.read`、MCP `task.download` 逐字符 100% 一致，V3 未改，`b043-audit` 通过，模型调用 0。<br>**16b 缺陷**：裸问返回 `readonly`（11 字符），但带绑定引文在 MCP 被拒为 **`422 clarify`**。 | **16a PASS / 16b 业务缺陷**<br>`src/revision.ts:124-135` `answer()` 未复用绑定引文剥离，且未纳入共享契约 `packages/contracts/review.ts`。 |

---

## 4. 服务端设计建议与契约最小冲突对

在不新增对外 `replacement` 字段、保留现有 HTTP/CLI/MCP 请求形态与历史回执兼容的前提下，提出以下 4 项服务端设计调整建议：

### 4.1 共享契约内部四对象分离（`packages/contracts/review.ts`）
将解析显式拆为内部管道：`operation`（由调用方参数指定）→ `boundQuote`（先剥离绑定引文）→ `requirement`（仅对引文外剩余文本判撤回/未决/混合/意见/问法）→ `literalCopy`（仅逐字替换提取最终替换文本）：
1. **先剥离绑定引文，杜绝原始串污染（修复 `NC-01`/`NC-02`/`NC-03`/`NC-16b`）**：
   - 改造 `questionText(value, focus)`：不再仅依赖句首白名单 `address` 顺序消费，改为**先定位并剥离与 `normalizeClaim(focus)` 完整匹配的绑定引文片段**（支持外层配对引号与常见引导词 `关于/针对/对于`），将引文替换为指代占位符 `这句`；
   - **`reviewIntent()`（`L182`）与 `questionKind()`（`L174`）严禁再对未剥离引文的原始 `value` 运行正则**，全部只针对剥离后的 `requirement` 判定；
   - 同步修复 `tests/b043-audit.ts:57`（将 `opinion` 检测从原始 `question` 改为去引文后的 `frame`），避免审计与产品同源失明；
   - 将 `phase='ask'` 抽离至 `packages/contracts/review.ts` 导出为 `parseAsk(instruction, excerpt)`，复用同一引文剥离与撤回/混合护栏。
2. **统一撤回语、未决选项与空格分句，谨防删白名单引入回归（修复 `NC-08`/`NC-09`/`NC-16c`）**：
   - 在 `withdrawn` 补齐独立撤回语（`不用了`、`先搁置`、`免了`、`保留原句`、`保持原样`、`以原稿为准`、`回头再说`、`算了吧` 等），同时覆盖 `task.review`、`task.revise` 和 `parseAsk`；
   - 在未决选项检测补齐 `还是`、`或者`、`或`（覆盖无引号短语及对称引号间连接词）；
   - 在 `statement()` 中把空白符纳入次动作切分/检测；**特别警示**：实证显示当前 `改为周六，不用了` 仅靠过拟合的 `L135` 谓词白名单偶然拦住，删除 `L135` 时必须同步完成上述 `withdrawn` 补全，否则逗号撤回会回归漏放。
3. **引号开头句回退与对称引号最小冲突对（修复 `NC-06`/`NC-07`，交 Lead 协调 `NC-06` vs `NC-08`）**：
   - `parseEdit(..., 'replace')` 当 `copy[0]` 为引号但 `quotedCopy(copy)` 未匹配整句单引号时（如 `改为「离线模式」支持“静音播报”`），若引号成对闭合且引号外无撤回/混合动作，应回退到 `statement(copy)`（修复 `NC-07`）；
   - **提交 Lead 协调的最小契约冲突对（无外部 `replacement` 字段时的对称 ASCII 双引号歧义）**：
     - 正例：`改为"点击"离线模式"后能用吗？"`（1 句正文，内嵌双引号词+字面问句，`parts.length === 5`）
     - 反例：`改为"周六"或者"周日"` / `改为"周六"校验"上线记录"`（2 个并列选项或双指令，`parts.length === 5`）
     - **兼容设计建议**：在暂缓新增外部 `replacement` 字段期间，① 在三端说明与 `src/mcp.ts:20` 明确推荐**外层使用非对称引号 `「...」`/`『...』` 或异种引号（外 `""` 内 `''`/`「」`）**包裹含嵌套引号及问号/标点的复杂正文（零歧义）；② 对同种对称 `""` 内嵌单层短词，仍拒绝连接段中的未决词（`或者/或/还是`）及查证/撤回/变更词，同时放宽末段（引号内）句尾问号 `？` 而非一律禁止，降低 CLI/MCP 用户的 ASCII 双引号误杀。
4. **口语改写与逐字替换严格互斥（修复 `NC-10b`/`NC-11`）**：
   - `rewrite` 与 `change` 中的口语识别解除对尾字 `点` 的强依赖，统一拦截/识别 `口语化`、`更口语`、`口语一点儿?`、`改口语`、`口语风格`、`口语表达`、`大白话` 等改写指令；确保在 `mode='replace'` 下全拦 `clarify`，只有明确加引号的 `改为「口语化」` 才作为字面替换。
   - 内置 `colloquial()` 返回无变化时（`NC-11b`），服务端应清理或作废本次 `revision_previews` 的空摘要占位行（不留 `value_digest=''` 僵尸行），并在契约/UI 提示中将“无内置改写结果”与“语法错误”区分。

### 4.2 服务端强制使旧预览在要求变更后失效（核心跨端状态修复，针对 `NC-13`/`NC-14`/`NC-15`）
在 `src/revision.ts` 的 `advance()` 内，当 `d.phase === 'preview'` **已全部通过 `access`、`locate`、`parseEdit` 校验**且即将创建/生效新预览 `P2`（而非同 `requestKey` 的幂等重试）时，在同一 `BEGIN IMMEDIATE` 事务内原子执行：
1. **作废旧预览**：
   ```sql
   UPDATE revision_previews
      SET value_digest = NULL
    WHERE actor = ? AND task = ? AND request_key <> ? AND value_digest IS NOT NULL
   ```
2. **同步作废旧预览关联的未完成生成任务**：
   ```sql
   UPDATE revision_jobs
      SET state = 'failed', replacement = NULL
    WHERE actor = ? AND task = ? AND request_key <> ?
      AND state IN ('processing', 'unknown', 'ready')
      AND EXISTS (
        SELECT 1 FROM revision_previews p
         WHERE p.actor = revision_jobs.actor
           AND p.request_key = revision_jobs.request_key
           AND p.value_digest IS NULL
      )
   ```
3. **关键不变式保障**：
   - **权限与校验前置**：越权、选区失效或语法未通过的非法请求在进入上述语句前已回滚，绝不会误清合法旧预览；
   - **已提交回执零影响**：只作废 `revision_previews` 与未完成 `revision_jobs`，不影响 `receipts` 中已完成的丢响应重放；
   - **同键预览重试零重复调用**：`request_key <> ?` 保证同键重试命中既有预览与 `ready` job，保持 `NC-10a` 的 `1` 次模型调用不变式；
   - **作用域说明**：按 `(actor, task)` 作废可同时覆盖 CLI ↔ MCP 与 Web ↔ CLI 跨端变更（`NC-13`/`NC-14`/`NC-15`），同时保持 `owner` 与受托 `writer` 互不干扰，亦不破坏跨会话 `session_digest` 禁止代确认的安全属性。

### 4.3 跨入口契约与委托健壮性补齐（针对 `NC-00`/`NC-04`/`NC-11`）
1. **统一 Zod 校验错误码（`src/revision.ts:285`）**：参照 `src/service.ts:266-272`，仅当 `start`/`end`/`excerpt` 选区字段不合规时返 `reselect`（422），其余未知字段（如多传 `replacement`）、非法 `previewId`/`phase`/`mode` 返回 `invalid`（400）。
2. **补齐 `src/mcp.ts:20` 工具描述**：明确写明新请求必传 `phase` 与 `mode`（省略仅用于历史已提交旧键重放）、`mode=replace` 需 `改为/改成/替换成/换成` 前缀且复杂/含标点/问句/嵌套引号正文须用 `「...」`/`『...』` 括起、`ask` 仅限本人。
3. **收紧 `issueSelection`（`src/revision.ts:43-53`）**：签发 `revise`/`request` 委托前校验 `instruction` 可被合法 `replace` 或 `rewrite` 解析（防止把含撤回或风格歧义的指令固化为受限 MCP 委托）。

---

## 5. 可复用隔离回归用例使用说明

已按 `tdd` 技能（仅测公共接缝：真实 CLI、真实 stdio MCP、HTTP，零内部 mock，独立字面预期）输出 `.evidence/B043-intent-a908b0aa-neon-crosscheck/repro/b043-neon-crosscheck.test.ts`：
- **对原候选 `7cca40e7` 复现红例**：
  ```sh
  source $BOTCAMP_ENV
  cd ../../..
  BOTCAMP_ROOT=<隔离候选目录> node --test .evidence/B043-intent-a908b0aa-neon-crosscheck/repro/b043-neon-crosscheck.test.ts
  ```
- **集成验证（修复后切绿）**：Dev 修复集成后，可将 `BOTCAMP_ROOT` 指向集成工作区直接运行（或并入 `tests/` 目录直接 `node --test`），验证 16 项测试由当前 **5 绿 11 红** 转为 **16 绿 0 红**。

---

## 6. 未测范围（严格遵守分工边界）

- 未重复父版 `4a2460d3` 与候选 `7cca40e7` 的 HTTP D01–D15 矩阵（由 Codex `ctx-redacted` 独立负责）；
- 未修改或测试主工作区中取消与重试增量代码（由 Codex `ctx-redacted` 独立负责）；
- 未执行双屏（1440px / 375px）真实 Chrome UI、触控选区、离线恢复与前轮全量回归（待 Dev 集成修复后统一安排）；
- 未执行 SQLite WAL 升级/故障恢复、真实外部模型接入、正式 1,000 并发压测或独立 QA 验收；未读取任何 QA 资料。

---

## 7. 临时资源清理与现场核验

- **已清理临时资源**：
  - 删除只读导出副本目录 `.evidence/B043-intent-a908b0aa-neon-crosscheck/candidate-7cca40e7/`；
  - 删除临时运行站点目录 `tmp-runtime/` 与 `tmp-test/`（所有隔离 SQLite 站点、临时令牌与本地随机端口 HTTP/MCP 进程已关闭释放）；
  - 进程核验：`ps aux | grep 'B043-intent-a908b0aa-neon-crosscheck' | grep -v grep` 结果为空（`NONE`），无残留子进程。
- **保留证据清单（8 个文件，均位于 `.gitignore` 忽略目录内）**：
  - `.evidence/B043-intent-a908b0aa-neon-crosscheck/report.md`
  - `.evidence/B043-intent-a908b0aa-neon-crosscheck/repro/b043-neon-crosscheck.test.ts`
  - `.evidence/B043-intent-a908b0aa-neon-crosscheck/repro/run-crosscheck.ts`
  - `.evidence/B043-intent-a908b0aa-neon-crosscheck/logs/crosscheck-results.json`
  - `.evidence/B043-intent-a908b0aa-neon-crosscheck/logs/run-crosscheck.log`
  - `.evidence/B043-intent-a908b0aa-neon-crosscheck/logs/mcp-tools-meta.json`
  - `.evidence/B043-intent-a908b0aa-neon-crosscheck/logs/tdd-red-baseline.log`
  - `.evidence/B043-intent-a908b0aa-neon-crosscheck/logs/tdd-red-run2.log`
- **主工作区完好性核验**：
  - `git --no-optional-locks rev-parse HEAD` = `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（未变动）；
  - `git --no-optional-locks diff --cached --name-only | wc -l` = `42`（原 42 个暂存文件完整保留）；
  - 主仓产品代码、其他成员证据目录与索引零触碰，已全部停写。
