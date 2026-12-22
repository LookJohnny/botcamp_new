# B04.3 独立审计实现与红绿证据交接文档

- **角色与实际模型档位**：Dev 独立审计实现成员 · Gemini Neon XHigh（运行时配置 `model=gemini-4-neon effort=xhigh`）
- **工单与补证消息**：`msg-redacted`、`msg-redacted`（Lead `msg-redacted`）、`msg-redacted`（NC-03）、`msg-redacted`（NC-02）
- **物理根目录与基线**：
  - 项目根：`../../..`
  - 父提交（parent）：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`
  - 固定候选树（tree）：`7cca40e7a04d80a2472e488ae9d710d8327d8b0c`（通过 `git archive` 导出至 `.evidence/B043-audit-3ca4333a/work/`，未从活动源码复制，未修改主索引、主工作区、产品代码或其他成员文件）
- **独立性声明**：零导入 `src/` 或 `packages/`（已 `grep` 验证），未读取产品解析实现（`packages/contracts/review.ts`/`src/review.ts`），未读取独立手工预期成员新题，未以任何产品输出作为预期。

---

## 1. 精确补丁与文件清单（代码与证据分离）

- **补丁路径**：`.evidence/B043-audit-3ca4333a/audit.patch`
  - SHA-256：`1d5e2ab0924422d16e34065ee072cacdd1d948c7422d14b28c7277b59345fa31`
  - 可直接 `git apply --check` / `git apply` 零冲突应用于固定候选树 `7cca40e7a04d80a2472e488ae9d710d8327d8b0c`（已在全新 `git archive` 导出上实测通过并跑过 `tsc --noEmit` 与回归测试）。

| 文件（补丁内仅此 3 项） | 变更类型 | 职责 | SHA-256（应用后） |
| --- | --- | --- | --- |
| `tests/b043-audit.ts` | 修改 | 独立 SQLite 只读观察与核账入口（`audit`/`delta`/`reconcile`/CLI），接入独立语义模块并重导出 `expectedOutcome`；完整保留全部严格核验，新增 `scope` 键集合与 UTF-16 代理对边界校验 | `6a6043828573c503ddac5d953ba756d9e7f3d84fc9ecd2dc4ec66c9a1e4519c8` |
| `tests/b043-audit-semantics.ts` | 新增 | 零产品导入的独立左→右 `O(n)` 有限状态语义解析与客观四类结论/完整答复裁决模块（`normalizeClaim`/`classifyReviewQuestion`/`evaluateReview`/`expectedOutcome`） | `a233c660ffc7277719a644b7e224818d8cbc12f6651943a38ceafcbccde0113e` |
| `tests/b043-audit-semantics.test.ts` | 新增 | 独立审计专属回归测试（零 `src/`/`packages/` 导入）：87 条全字段语义矩阵、schema-7/8 独立 CLI 核账、合法旧账与历史错账、12 类隔离植错、7 类 8,000 字符长输入性能门禁 | `72b585f944bf4d35bb830260ff24d6465c73680adbd46b797b26c2c38be8c4d4` |

---

## 2. 先验手工预期封存记录与书面语义要点

先按 F52/S17 独立写定判据与手工预期，**先封存时间戳与 SHA-256 后再运行红例、读取已公开 NC-03/NC-02 原始题面或实跑候选**：

- `handcrafted-spec-and-expectations.md`：`4d89aed0427cd9bc7847dbb015889a49bdc3f8c6c7b6b47b4d77dec50b199a71`（封存于 `2026-12-22T02:05:43Z`）
- `handcrafted-spec-and-expectations.json`：`8ca85a604aaab39fcb0fe25d2a3f5dda48c742dcd2e53f350186eb2134ae113e`（封存于 `2026-12-22T02:05:43Z`）
- 补录公开题面（不改原封存文件）：`nc03-addendum.json`、`nc02-addendum.json`（哈希见 `addenda.sha256`）

### 核心语义设计（严格对应 Gemini 方案 A 与书面起点）
1. **左→右单遍 `O(n)` 有限状态机**：预计算 `nextSep`/`nextSpace` 表并用 `(pos, state)` 访问位图，禁止全局删标点，禁止 `indexOf`/`lastIndexOf` 挖词。
2. **保留全部既有正例**：`D3-02`（`资料是否支持，这，句话？`）、`X03`（`请，问。`）、`X04`（`主。助！手。`）、`B22`（`请查下行通道封闭属实吗？`）、`FN-08`（`请查下周开放属实吗？`）、嵌套引号、跨行空白与重复指代。
3. **`一下` vs 裸 `下` 与时间限定区分**：完整 `一\s*下`（允许动词与 `一下` 间 `SEP`，但不允许 `一，下` 跨逗号合并）无条件视为口语停顿（修复 `M1`/`T04`/`T05`/`T06`/`T16`/补证② `请核实一下\n周一开门属实吗？`）；裸 `下` 仅在无紧邻时间/序次词头或有分隔符/引号时剥离，严守 `请核实下周一开门属实吗？`、`请问下周一开门属实吗？`、`请核实，下周一开门属实吗？`、`请核实一，下周一开门属实吗？`、`请查下下周开放属实吗？` 一律判 `unverified(uncertain)`。
4. **动词首字与原句重叠（补证①）**：`请查，查资料不收费属实吗？` 通过状态分支完整绑定裸原句 `查资料不收费`，换主体 `请查，查资料收费属实吗？` 判 `uncertain`。
5. **T13 / T16 / T21（按书面起点实现并实测相反例，未发现与 F52/S17 冲突）**：
   - **T13**：`资料是否支持，请查一下这句话？` 允许 `SupportHead` 后插入礼貌/查证请求，但强制其后存在唯一绑定主语且末尾仅允许 `吗|呢|么`；换主体（`「支持在线使用」`）、缺主体（`资料是否支持，请查一下？`）均 `uncertain`。
   - **T16**：`请核实，一下，这句话属实吗？` 按本句求证，与 `请核实，一下，下周一开门属实吗？`、`请核实下周一开门属实吗？` 严格区分。
   - **T21**：对称覆盖事实正反问（`属实不属实` 等）与发布正反问（`上没上线` 等），并排除所有否定问句（`不属实吗`/`没上线吗`/`不支持`）；变更主体判 `uncertain`，仅有 `功能说明`/`验证通过` 判 `unverified(only_spec)`。
6. **对象/范围不符绝不降级为措辞（M6、补证③④、NC-03）**：`opinion` 解析采用同一左→右主语绑定状态机，不再在原始 `question` 上跑无锚点正则。`你觉得「支持在线使用」属实吗？`、`你觉得这句话在海外也属实吗？`、`「收集用户意见」在海外也属实吗？`、`「支持收集用户意见」在海外也可用吗？`、`关于/针对「支持收集用户意见」，在海外也可用吗？` 一律返回 `unverified(uncertain)`（`无法确定问题和引用是同一项说法...`），绝不降级为 `仅看措辞`。
7. **`关于`/`针对`/`对于` 引导引文（NC-02/NC-03）**：要求紧接精确绑定主语且引号外存在明确求证或措辞问句；引文内动作词（`点击发送按钮可修改备注`）不污染外部判定，换主体、扩范围、无谓词陈述一律 `uncertain`。
8. **只含标点的引用配措辞/事实问题**：
   - `focus='。'` / `'？！'` 配 `你觉得这句通顺吗？` 或 `你觉得「。」通顺吗？` → `opinion`（`仅看措辞，原句共 1/2 个字符...`）。
   - `focus='。'` 配 `这句话属实吗？` → `claim=''` 无可核事实命题 → `uncertain`（不匹配空笔记、不误报无指定资料）。
   - `focus='支持离线使用'` 配 `你觉得「。」通顺吗？` → 异引文换主体 → `uncertain`（绝不降级为措辞）。
9. **孤立短词防护与短词原句不互相劫持**：`资料`/`上线`/`属实`/`支持` 既在原句又在问题且有明确指代或引号时按对应证据家族求证；孤立短词（`资料`、`上线`、`属实`）及缺主语 `资料是否支持？` 一律 `uncertain`，短词笔记 `验证通过：支持` 永不推完整句 `支持离线使用`。

---

## 3. 先红后绿命令、退出码与实测结果

### 3.1 改造前（固定基线 `7cca40e7` 未改审计）红例实测
| 项目 | 命令 | 退出码 | 结果摘要 | 证据文件 |
| --- | --- | --- | --- | --- |
| 84 条先验手工预期 + 5 条假阴性错账 | `node .evidence/B043-audit-3ca4333a/red-repro.ts` | `1` | 84 条中 **44 条失败**（含 M1/T04–T07、补证②、补证③④、M2 短词 T09–T12、T13、T21、NC-03/NC-02、只含标点引用、孤立短词）；且 **5/5 错账（NC-03/SUP-3/SUP-4A 误存措辞、孤立词 `资料`/`上线` 误存 `supported`）被旧审计错误放行退出 0** | `logs/red-baseline.json` |
| 真实父版 `4a2460d3` 合法旧账 | `node .evidence/B043-audit-3ca4333a/work/tests/b043-audit.ts .evidence/B043-audit-3ca4333a/data/legacy-parent-legal/site.sqlite` | `1` | `B04.3 audit failed at line 158`（旧审计因 M1 误杀合法旧账 `请查一下「周一开门」属实吗？`） | `logs/red-legacy-dbs.json` |
| 真实父版 `4a2460d3` 历史错账 | `node .evidence/B043-audit-3ca4333a/work/tests/b043-audit.ts .evidence/B043-audit-3ca4333a/data/legacy-parent-faulty/site.sqlite` | `1` | `B04.3 audit failed at line 158`（检出父版错判 `请帮我看看，这句话属实吗？→unverified`） | `logs/red-legacy-dbs.json` |

### 3.2 改造后（新独立审计）全绿与独立进程核账实测
| 项目 | 命令 | 退出码 | 结果摘要 | 证据文件 |
| --- | --- | --- | --- | --- |
| TypeScript 严格检查 | `(cd .evidence/B043-audit-3ca4333a/work && ./node_modules/.bin/tsc --noEmit)` | `0` | 零类型错误 | 本交接及运行日志 |
| 84 条先验预期 + 5 条错账反测 | `node .evidence/B043-audit-3ca4333a/red-repro.ts` | `0` | **84/84 全部通过**，且 **5/5 错账全部被独立审计进程拦截退出 1** | `logs/green-repro.json` |
| 专属独立审计回归套件 | `(cd .evidence/B043-audit-3ca4333a/work && node --test tests/b043-audit-semantics.test.ts)` | `0` | **3/3 通过**（87 条全字段语义矩阵 + schema-7/8 合法/历史错账 + 12 类隔离植错全退出 1 + 7 类 8,000 字符长输入） | `logs/audit-semantics-test.log` |
| 全量 14 套 B04.3 无界面回归（含升级/恢复/账本） | `(cd .evidence/B043-audit-3ca4333a/work && GIT_DIR=.../.git GIT_WORK_TREE=.../work node --test tests/b043-*.test.ts tests/b043-confirm-upgrade.ts)` | `0` | **351/351 全部通过**，0 失败，耗时 23.8s | `logs/all-b043-tests-final.log` |
| 真实父版合法旧账（升至 v8、HTTP/CLI/MCP 重放、冷开、独立核账） | `node .evidence/B043-audit-3ca4333a/verify-real-entries.ts` | `0` | 原旧库保留字节不变（SHA-256 `3c87ac26...`）；升级前退出 `0`，跨三端 6 次重放与冷开（双 PID 39780→39784）后独立核账退出 **`0`** | `logs/real-entries-verification.json` |
| 真实父版历史错账（升至 v8、三端重放、冷开、独立核账） | 同上 | `0`（流程） / 审计 **`1`** | 原错账保留不变（SHA-256 `c1bfab2c...`），三端重放维持原 `unverified`，冷开后独立审计仍精准检出退出 **`1`**（`line 95`） | `logs/real-entries-verification.json` |
| 代表例三端新写 + 重放 + 冷开 + `before.json`/`success.jsonl` 逐笔对账 | 同上 | `0` | 9 条跨 HTTP/CLI/MCP、selection/whole 新写 + 重放 + 冷开（PID 39798→39811），独立 `node tests/b043-audit.ts <db> before.json success.jsonl` 退出 **`0`** | `logs/real-entries-verification.json` |
| 8,000 字符长输入性能实测 | 同上 | `0` | 7 类极端输入（4,008–8,000 字符）单次耗时 **`0.129 – 6.127 ms`**（`J1=0.644ms`, `J2=0.582ms`, `J3=6.127ms`, `J4=1.799ms`, `J5=4.821ms`, `J6=2.755ms`, `J7=0.129ms`） | `logs/real-entries-summary.json` |
| 全新导出 `7cca40e7` 打补丁验真 | `git archive 7cca40e7 \| tar ... && git apply --check audit.patch && git apply audit.patch && tsc --noEmit && node --test tests/b043-audit-semantics.test.ts` | `0` | 零冲突应用，`tsc` 通过，`3/3` 全绿 | 终端实测输出 |

---

## 4. 原候选 `7cca40e7` 真实入口黑盒对照与待合并核验项（审计不迎合原候选错误）

按 `(focus, question, notes)` 三元组严格去重（合计 **96** 个唯一三元组），对未改产品的固定候选 `7cca40e7` 真实 HTTP `task.review` 实跑并独立比对：

- **总去重三元组**：`96`
- **未受理（`not_accepted`）**：`13`（均不计入受理分母）
- **实际受理分母（`acceptedDenominator`）**：**`83`**
  - **两者完全一致（`both_agree`）**：`51 / 83`
  - **结论不同（`outcome_diff`）**：`16 / 83`
  - **仅答复/理由不同（`answer_only_diff`）**：`16 / 83`

### 需主写入成员在产品侧对齐的待合并核验项（详细逐例见 `logs/real-entries-verification.json`）
1. **NC-02 未受理（13 项，12 项需产品放行，1 项无谓词陈述维持澄清）**：
   - `关于「点击发送按钮可修改备注」属实吗？`、`针对「点击发送按钮可修改备注」，这句话属实吗？`、`关于「点击发送按钮可修改备注」，资料是否支持？` 等 12 例在 `7cca40e7` 被误拒为 `422 clarify`（引文内“发送/修改”泄漏至意图拦截）；仅无谓词 `关于「点击发送按钮可修改备注」` 维持澄清零写入符合预期。
2. **结论不同（16 项，均为 `7cca40e7` 产品解析缺陷）**：
   - 补证①：`请查，查资料不收费属实吗？`（`7cca40e7` 误判 `unverified`，应为 `supported`）。
   - 时间粘连漏放：`focus='下周开放'` + `请查下下周开放属实吗？`（`7cca40e7` 误判 `supported`，应为 `unverified(uncertain)`）。
   - 孤立短词误推证据：`资料`、`上线`、`属实`（`7cca40e7` 受理并误判 `supported`，产品侧应澄清拒绝或 `unverified(uncertain)`，绝不能判 `supported`）。
   - `M2` 短词原句截胡：`T11`（`资料是否支持「资料」？`）、`T11-POINTER`（`focus='资料'` + `请问，资料是否支持这句话？`）、`T12`（`focus='属实'` + `请问，这句话属实吗？`）在 `7cca40e7` 误判 `unverified`。
   - `M4`/`M5`/`T16`：`T14`（`这句话，资料是否支持「支持离线使用」？`）、`T15`（`「支持离线使用 。」属实吗？`）、`T15b`（`这，句「支持离线使用」属实吗？`）、`T16`（`请核实，一下，这句话属实吗？`）在 `7cca40e7` 误判 `unverified`。
   - `T21`：`请问，这句话属实不属实？`、`这个功能上没上线？` 在 `7cca40e7` 误判 `unverified`。
   - `关于` 引导事实问：`关于「收集用户意见」/「支持收集用户意见」，这句话属实吗？` 在 `7cca40e7` 误降级为措辞 `unverified`。
3. **仅答复/理由不同（16 项，均为 `7cca40e7` 产品误降级措辞或未识别原因）**：
   - 补证③：`你觉得「支持在线使用」属实吗？` / `通顺吗？`（`7cca40e7` 误答 `仅看措辞`，应答 `无法确定问题和引用是同一项说法...`）。
   - 补证④ & M6 & NC-03：`你觉得这句话/「支持离线使用」/「支持在线使用」在海外也属实吗？`、`「收集用户意见」在海外也属实吗？`、`「支持收集用户意见」在海外也可用吗？` 及 `关于`/`针对` 同类扩展范围（`7cca40e7` 均误答 `仅看措辞`，应明确对象/范围不符）。
   - 只含标点的异引文：`focus='支持离线使用'` + `你觉得「。」通顺吗？`（`7cca40e7` 误答 `仅看措辞`，应判对象不符；注：`focus='。'` 配 `你觉得这句通顺吗？` 两者已一致为 `仅看措辞，原句共 1 个字符...`）。
   - 空资料/仅功能说明原因：`请查，查资料不收费属实吗？`（空资料）与 `这个功能上没上线？`（仅功能说明+验证通过）在 `7cca40e7` 分别误答 `无法确定...`，应答 `没有指定本地资料` / `找到了功能说明...`。

---

## 5. 数据格式说明、残余风险与停写清理说明

### 数据格式与导出接口说明
- `tests/b043-audit.ts` CLI 用法、退出码（`0`/`1`）、`before.json` 快照字段、`success.jsonl` 逐笔日志格式、脱敏 stderr（`B04.3 audit failed at line N`）及导出函数 `audit`、`delta`、`reconcile`、`expectedOutcome` 与原候选 `7cca40e7` **100% 兼容**。
- `tests/b043-audit-semantics.ts` 为独立审计辅助模块，仅导出纯函数与类型，零产品依赖，禁止任何 `src/` 或 `packages/` 文件导入。

### 残余风险
1. 独立审计与产品解析必须在合并集成时由主写入成员对齐上述 32 项（16 结论不同 + 16 仅答复不同）及 NC-02 的 12 项未受理场景，再以独立测试与双侧无产品互导的盲题/差分验证收口。
2. `focus` 若仅含非句号标点（如 `？！`）并配事实问法 `这句话属实吗？` 时，按既有 `plain()` 规则保留为非空字符串；当前已明确 `focus='。'`（`plain===''`）在事实问法下返回 `uncertain`、在措辞问法下返回 `opinion`，需集成时与产品确认该边界完全一致。
3. 本轮未触碰正式压测、浏览端、主目录源码或独立手工预期成员新题，合并后的全量回归与千并发核账由集成方及独立 QA 负责。

### 证据位置与停写清理说明
- 全部产物位于 `.evidence/B043-audit-3ca4333a/`（已被 `.gitignore` 忽略，主工作区与 Git 索引零改动）：
  - `audit.patch`、`patch-files.sha256`
  - `handcrafted-spec-and-expectations.md`、`handcrafted-spec-and-expectations.json`、`handcrafted-spec.sha256`、`nc02-addendum.json`、`nc03-addendum.json`、`addenda.sha256`
  - `data/legacy-parent-legal/`（保留真实父版合法旧账原库及 manifest）、`data/legacy-parent-faulty/`（保留真实父版历史错账原库及 manifest）
  - `logs/red-baseline.json`、`logs/red-legacy-dbs.json`、`logs/green-repro.json`、`logs/green-legacy-legal.json`、`logs/green-legacy-faulty.stderr`、`logs/audit-semantics-test.log`、`logs/all-b043-tests-final.log`、`logs/real-entries-verification.json`、`logs/real-entries-summary.json`
  - `work/`（基于 `7cca40e7` 的只读归档隔离副本及补丁落地代码）
- **停写与清理**：临时 `/tmp` 目录全部随脚本结束清理；无残留后台服务、测试进程或临时端口占用；交付后即停止一切写入。
