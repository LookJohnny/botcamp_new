# B04.3 第十树（`4782d3e7`）LB-08b 最小黑盒对照诊断与 `msg-redacted` 裁定红例基线报告

## 1. 任务范围、方法约束与模型档可证程度

- **工单与交接依据**：`task-redacted` / `ctx-redacted`（第十树 `LB-08b` 最小黑盒对照定性）及后续交接 `msg-redacted`（Lead 新裁定 `msg-redacted` 独立黑盒严格断言）。
- **配置与实际模型档可证程度**：当前常驻会话 `orca_session_id:ref-redacted` 启动时的 Orca 派工元数据明确声明 `Configured model=gemini-4-neon effort=xhigh`（**Gemini Neon XHigh**）；本轮追加派工前导文本未重复打印模型行，且本机 Mac mini shell 无独立上游模型遥测接口可做二次反查，已如实注明、不做猜测。
- **纯黑盒与保留旧证约束**：
  - 全程**未阅读任何产品源码或产品解析实现**，严格仅依据现行准则与书面规范（`AGENTS.md`、`team/Dev.md`、`team/当前任务.md`、`F52`、`S17`、`S03` 及 Lead 裁定）先独立封存预期，再对父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0` 与第十树 `4782d3e79b773593743d533e7a92618696c7562e` 的干净 `git archive` 导出运行黑盒 HTTP / CLI / stdio MCP 对照；
  - 原 `sealed-expectations.json`、`b043-legacy-boundary.test.ts` 与第十树 `9/10` 实跑日志全部原样保留、零修改；
  - 所有落盘日志与 JSON 指标均严格脱敏（不含凭据、原句、机密标记或替换正文）。

---

## 2. 实跑前封存先验与命令退出码

| 序号 | 测试集 | 先验封存文件与 SHA-256（实跑前封存） | 命令（均先 `source $BOTCAMP_ENV && cd ../../../..`） | 退出码 | 结果摘要 | 脱敏证据 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **第十树 LB-08b 最小诊断矩阵**（`M1..M4` 硬不变量对照 + `M5` 原断言不放宽见证） | `sealed-lb08b-matrix.json`<br>`860bb5178d34b692a020507663377ff283c6ff4bf7d5ceeed99c207555826eb2` | `bash .evidence/B043-legacy-boundary-neon/lb08b-4782d3e7/run-lb08b-matrix.sh 4782d3e79b773593743d533e7a92618696c7562e lb08b-4782d3e7` | `1`（预期：`M5` 保留原红例） | **`tests 5, pass 4, fail 1`**（3.53s）：`M1..M4` 全绿，`M5` 精确复现 `LB-08b` 原断言红差 | `logs/lb08b-4782d3e7.log`<br>`logs/lb08b-4782d3e7-metrics.json` |
| 2 | **Lead `msg-redacted` 独立裁定脚本（第十树红例基线）**（`R1..R7`） | `sealed-lb08b-ruling-379e6b6b.json`<br>`8546f53d86f5910a4c2c22e1e2333efc579f5e9a6b82533431d8dcf05677f3c7` | `bash .evidence/B043-legacy-boundary-neon/lb08b-4782d3e7/run-lb08b-ruling.sh 4782d3e79b773593743d533e7a92618696c7562e lb08b-ruling-4782d3e7 .evidence/B043-legacy-boundary-neon/lb08b-4782d3e7/logs` | `1`（预期红例基线） | **`tests 7, pass 5, fail 2`**（13.86s）：`R2..R6` 全绿，`R1` 与 `R7` 精准报红于未绑定态三类输入返回 `403` | `logs/lb08b-ruling-4782d3e7.log`<br>`logs/lb08b-ruling-4782d3e7-metrics.json` |

---

## 3. 逐项黑盒对照矩阵（第十树 `4782d3e7`）

基准对象：真实父版 v7 迁入、未交付、从未签发预览的未决改写作业 `reqA`（`instruction = CASUAL`，无 `phase`/`mode`/`previewId`；受托分支额外绑定原 `grantId = G1`，另签发覆盖完全相同 `reqA` 的第二张有效委托 `G2` 作对照）。合法恢复入口为 `{ ...reqA, phase: 'preview', mode: 'rewrite' }`（无 `previewId`）。

### 3.1 原断言、字段差异、本人 vs 受托授权覆盖与「绑定前 / 绑定后 / 原生 v8 新键」实际返回

| 用例 | 原 `LB-08b` 断言 | 相对 `reqA` 与合法预览缺失/改动的字段 | 授权覆盖差异（本人 `a` vs 受托 `writer`+`G1`） | 第十树：未绑定旧作业（明确预览之前） | 第十树：合法绑定后（明确预览之后） | 第十树：原生 v8 新键基线（`M3`） | 副作用与后续恢复 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **`changedInst`** | `409 conflict`（仅测本人） | 改 `instruction`（`DIFF_CASUAL`），带 `phase='preview', mode='rewrite'` | 本人 `a` 仍在任务授权内；受托 `G1` 精确绑定原 `instruction`，改指令**越出 `G1` 授权范围** | 本人 `a`：**`409 conflict`**<br>受托 `writer`：**`403 forbidden`** | 本人 `a`：**`409 conflict`**<br>受托 `writer`：**`403 forbidden`** | —（新键） | `gen=0, look=0`，全表哈希逐字节不变，受托零泄露 |
| **`wrongModeSameInst`**（原 `LB-08b` `wrongMode`） | `409 conflict` | 保持原 `instruction` 不变；将 `mode` 改为 `'replace'`（`phase='preview'`） | 本人 `a` 有效；`G1` 覆盖原 `instruction/selection/requestKey`（旧 v7 无 `mode` 字段），**两者均在有效授权范围内** | 本人 `a`：**`403 forbidden`**<br>受托 `writer`：**`403 forbidden`** | 本人 `a`：**`409 conflict`**<br>受托 `writer`：**`409 conflict`** | 本人 `a`：`422 clarify`<br>受托 `writer`：`422 clarify` | `gen=0, look=0`，全表哈希逐字节不变，三端 wire JSON 一致 |
| **`wrongModeLiteral`** | （补测） | 同时改 `instruction`（逐字新句）且 `mode='replace'`（`phase='preview'`） | 本人 `a` 仍在任务授权内；受托 `G1` 因 `instruction` 变更**越出授权范围** | 本人 `a`：**`403 forbidden`**<br>受托 `writer`：**`403 forbidden`** | 本人 `a`：**`409 conflict`**<br>受托 `writer`：**`403 forbidden`** | — | `gen=0, look=0`，全表哈希不变 |
| **`bareLegacy`** | `422 clarify` | 与 v7 原请求完全一致，**缺失 `phase` 与 `mode`** | 本人 `a` 与受托 `G1` 均在有效授权范围内 | 本人 `a`：**`403 forbidden`**<br>受托 `writer`：**`403 forbidden`** | 本人 `a`：**`422 clarify`**<br>受托 `writer`：**`422 clarify`** | 本人 `a`：`422 clarify`<br>受托 `writer`：`422 clarify` | `gen=0, look=0`，全表哈希不变，三端一致 |
| **`directConfirmNoId`** | （补缺编号对照） | `phase='confirm', mode='rewrite'`，**缺失 `previewId`** | 本人 `a` 与受托 `G1` 均在有效授权范围内 | 本人 `a`：**`403 forbidden`**<br>受托 `writer`：**`403 forbidden`** | 本人 `a`：**`422 clarify`**<br>受托 `writer`：**`422 clarify`** | 本人 `a`：`422 clarify`<br>受托 `writer`：`422 clarify` | `gen=0, look=0`，全表哈希不变，三端一致 |
| **`directConfirmFakeId`**（原 `LB-08b` `directConfirm`） | `422 clarify` | `phase='confirm', mode='rewrite'`，附格式合法但未签发的 UUIDv4 `previewId` | 本人 `a` 与受托 `G1` 均在有效授权范围内 | 本人 `a`：**`403 forbidden`**<br>受托 `writer`：**`403 forbidden`** | 本人 `a`：**`422 clarify`**<br>受托 `writer`：**`422 clarify`** | 本人 `a`：`422 clarify`<br>受托 `writer`：`422 clarify` | `gen=0, look=0`，全表哈希不变，三端一致 |
| **`previewWithFakeId`** | （补测） | `phase='preview', mode='rewrite'`，多带未签发 UUIDv4 `previewId` | 本人 `a` 与受托 `G1` 均在有效授权范围内 | 本人 `a`：**`403 forbidden`**<br>受托 `writer`：**`403 forbidden`** | 本人 `a`：**`422 clarify`**<br>受托 `writer`：**`422 clarify`** | 本人 `a`：`422 clarify`<br>受托 `writer`：`422 clarify` | `gen=0, look=0`，全表哈希不变 |
| **`unboundCancel`**（无编号 / 伪编号） | （安全对照） | `phase='cancel', mode='rewrite'`（无/带伪 `previewId`） | 作业尚未绑定当前会话，不得由未绑定取消作废 | 本人 `a`：**`403 forbidden`**<br>受托 `writer`：**`403 forbidden`** | —（绑定后取消属合法取消，不在此拒测） | — | `gen=0, look=0`，作业保持 `unknown` 未被取消/失败 |
| **`wrongGrantG2`**（受托换委托） | （授权边界对照） | `reqA` 其余字段全同，仅将 `grantId` 换为另一张同样覆盖 `reqA` 的有效 `G2` | `G2` 虽覆盖 `reqA`，但非原作业所绑 `G1` | 受托 `writer`：**`403 forbidden`**（全形态均 403） | 受托 `writer`：**`409 conflict`**（绑定后经 `G2` 现权核验命中同键不同 `grant_id` 冲突） | — | `gen=0, look=0`，全表哈希不变，零泄露 |
| **`malformed` 结构非法**（`R2`） | （补结构非法对照） | 非法 `phase='bogus'` / 非法 `mode='bogus'` / 非 UUID `previewId='not-a-uuid'` / 空 `requestKey` | 结构校验失败 | 本人 `a`：**`400 invalid`**<br>受托 `writer`：**`400 invalid`** | 本人 `a`：**`400 invalid`**<br>受托 `writer`：**`400 invalid`** | — | `gen=0, look=0`，全表哈希不变，三端一致 |
| **`staleHead`**（头版已推进） | `409 stale` | `phase='preview', mode='rewrite'`，但升级前/确认前头版已推进 | 本人 `a` 与受托 `G1` 现权仍有效（与撤权分列） | 本人 `a`：**`409 stale`**<br>受托 `writer`：**`409 stale`** | 本人 `a`（confirm）：**`409 stale`**<br>受托 `writer`（confirm）：**`409 stale`** | — | 未绑定 `gen=0, look=0`；**若同时撤权则优先 `403 forbidden`** |

### 3.2 拒绝无副作用与后续合法恢复实证
- 在 `M1`（本人）、`M2`（受托 `G1`）、`M4`（HTTP / CLI / stdio MCP 三端）及 `R1` 中：连续发送上述全部未绑定拒绝请求后，全库每张用户表的 SHA-256 哈希指纹与请求前**逐字节完全一致**，`generate=0`、`lookup=0`；随后发合法 `{ ...reqA, phase: 'preview', mode: 'rewrite' }` 一次恢复 `200 preview`（`generate=0, lookup=1`，受托响应不含 `replacement`/原文/机密标记）；再连续发送全部绑定后拒绝请求，全库哈希再次**逐字节完全一致**（活跃预览未被取消、取代或交付，`lookup` 保持 `1`），随后凭真实 `previewId` 确认一次交付 **V2**（`resultRevision=2`）。

---

## 4. 处理优先级、书面依据与独立定性

### 4.1 书面规范与裁定确立的处理优先级
依据 `S03` 第 05 节（步骤 1–2）、`S03-R07/R09/R13/R15–R20`、`S17-A2/A3`、`B04.3-Dev-额外退修-明确复核与确认改稿.md`、`B04.3-预览取代与并发裁定.md`、`msg-redacted` 及新裁定 `msg-redacted`：
1. **身份认证优先（`401 unauthenticated`）**：未登录或已注销会话第一时间拒绝，绝不泄露作业存在性；
2. **请求结构校验（`400 invalid`）**：非法枚举、非 UUID `previewId`、空键等结构非法直接返回 `400 invalid`；
3. **当前授权与最小范围优先（`403 forbidden`）**：他号 `b`、读助手、无 `grantId`、本人冒用受托 `G1`、受托越出 `G1` 范围（如改指令 `changedInst`）、已撤权、助手代次变更均在此层截断，**绝不能在无权或越权时返回 `409 conflict` / `422 clarify` / `409 stale`**（实测 `R5` 证撤权优先于 `stale`）；
4. **已交付回执按现权重放（`200 completed, replayed=true`）**：现权有效且已有历史回执时直接重放（含裸旧请求），不受头版推进阻断；
5. **会话归属与迁移来源硬门控（`403 forbidden`）**：原生 v8 丢失绑定、迁移 `expected IS NULL` 来源不可证、换委托 `G2`（未绑定旧作业）、跨会话接手已绑定预览、对未绑定旧作业发起 `cancel`，均必须返回 `403 forbidden` 且零副作用；
6. **已核实来源的未绑定旧作业 / 已绑定预览的同键协议分流**：
   - 同键改要求（仅限有效授权范围内，即本人 `a`）或同键 `preview` 换 `mode='replace'`（本人 `a` 与受托原 `G1`）→ **`409 conflict`**；
   - 裸旧请求（缺 `phase`/`mode`）或未签发预览直接 `confirm`（缺 `previewId` 或格式合法但未签发 UUIDv4）→ **`422 clarify`**；
   - 仅原样 `phase='preview', mode='rewrite'` 且无 `previewId` 可进入恢复；若头版已推进 → **`409 stale`**（零查询、零生成）。

### 4.2 独立判断：协议明确处 vs 原需裁定（现已由 `msg-redacted` 明确）处
- **原协议本就完全明确的部分（硬安全不变量，第十树已满足）**：
  1. 三类输入在任何情况下都不得认领、查询、生成、取消、取代或交付，拒绝前后全表零写入，且不阻碍后续合法恢复；
  2. 先鉴权后分流：受托 `writer` 持 `G1` 改指令（`changedInst`）必须为 `403 forbidden`（越出 `G1` 覆盖），绝不可与本人 `a` 一样返回 `409 conflict`；未登录 `401`、撤权/换代次/换委托/来源不可证/跨会话/未绑定取消全部 `403 forbidden`；
  3. 合法绑定之后三笔输入必须分别返回 `409 conflict`（`wrongMode`）、`422 clarify`（`bareLegacy`）、`422 clarify`（`directConfirm` 缺号与伪号），且与三端保持严格一致；
  4. 第十树在 `LB-08b` 中出现的前后不对称（绑定前本人 `changedInst` 返 `409 conflict`、而同属本人有效授权内的 `wrongMode`/`bareLegacy`/`directConfirm` 却在绑定前返 `403`、绑定后立刻翻转为 `409`/`422`）源于第十树将首次认领门控前置到 `403` 统一兜底。
- **原需 Lead 裁定并已由 `msg-redacted` 定案的部分**：
  - 针对已核实迁移来源、原主体、有效原授权、未变代次、原键和完整输入的未绑定旧未决作业，Lead `msg-redacted` 明确裁定：旧协议虽未存 `mode` 但真实迁入的改写作业可证明原操作，因此绑定前即应与绑定后口径一致——`preview` 换 `replace` 返 **`409 conflict`**、裸旧请求返 **`422 clarify`**、未签发预览直接 `confirm`（缺编号与格式合法未签发编号）返 **`422 clarify`**，同时继续把未绑定取消、换委托、来源不可证与跨会话接手严格守在 `403 forbidden`。
  - 另记录一项细粒度对照观察（供参考）：受托持另一张同样覆盖 `reqA` 的有效委托 `G2` 时，**绑定前**严格返 `403 forbidden`（符合 `msg-redacted`），**绑定后**因 `G2` 有效覆盖请求且碰撞已绑定预览的 `grant_id=G1` 而返 `409 conflict`（零副作用、零泄露）。

---

## 5. 复跑入口与清理核验

- **独立可复跑脚本**：
  - 第十树诊断矩阵：`bash .evidence/B043-legacy-boundary-neon/lb08b-4782d3e7/run-lb08b-matrix.sh <target-ref> [label]`
  - `msg-redacted` 严格裁定脚本：`bash .evidence/B043-legacy-boundary-neon/lb08b-4782d3e7/run-lb08b-ruling.sh <target-ref> [label] [out-dir]`
- **第十二树复测结论指针**：第十二树（`fc298eb7`）复测全过程与 7/7 全绿结果见 `../tree12-fc298eb7/report-tree12.md`。
- **清理状态**：所有临时导出目录（`tmp-lb08b-*`、`tmp-ruling-*`）均随 `trap cleanup EXIT` 自动清理，无残留临时目录与后台进程，既有先验、旧日志、主仓 `HEAD 4a2460d3` 及 `42` 暂存文件零改动。
