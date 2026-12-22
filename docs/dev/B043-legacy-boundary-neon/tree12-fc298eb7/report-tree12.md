# B04.3 第十二树（`fc298eb7`）LB-08b 裁定黑盒严格复验报告

## 1. 复验范围、树基线与模型档可证程度

- **交接与裁定依据**：`msg-redacted`（第十二树 LB-08b 黑盒裁定对照复跑）、Lead 裁定 `msg-redacted`（`msg-redacted`）及既有裁定 `msg-redacted` / `msg-redacted`。
- **模型配置与可证程度**：当前常驻会话 `orca_session_id:ref-redacted` 启动时的 Orca 派工配置元数据声明 `Configured model=gemini-4-neon effort=xhigh`（**Gemini Neon XHigh**）；本轮追加派工未重印模型行且本机无独立上游模型遥测接口，已如实注明。
- **精确树核实**（先 `source $BOTCAMP_ENV` 再进入 `../../../..`）：
  - 主仓 `HEAD`：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（真实 schema v7 父版，零改动），原 `42` 个暂存文件零改动；
  - 第十二树：`fc298eb7eb36837ae750c4a9e191157777ff36d7`（`git cat-file -t` = `tree`，`112` 文件；独立审计三文件仍为旧版）；
  - 全程仅用干净 `git archive` 导出与本机合成样本进行纯黑盒复验，**未读产品源码或解析实现**，保留全部既有先验（SHA-256 校验通过）、第八/九/十树日志及未改动原 `LB-08b` 断言。

---

## 2. 执行命令、退出码与红绿演进总览

| 序号 | 复验项 | 命令（均在 `source $BOTCAMP_ENV && cd ../../../..` 下执行） | 退出码 | 第十树 `4782d3e7` 基线 | 第十二树 `fc298eb7` 实测 | 证据路径 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **`msg-redacted` 独立严格裁定脚本（`R1..R7`，含三端）** | `bash .evidence/B043-legacy-boundary-neon/lb08b-4782d3e7/run-lb08b-ruling.sh fc298eb7eb36837ae750c4a9e191157777ff36d7 tree12-ruling .evidence/B043-legacy-boundary-neon/tree12-fc298eb7/logs` | **`0`** | `exit 1`（`5/7`，`R1`/`R7` RED） | **`exit 0`（`7/7 PASS`，11.01s）全绿！** | `logs/tree12-ruling.log`<br>`logs/tree12-ruling-metrics.json` |
| 2 | **未改原断言回归集 · 纯产品（`SKIP_AUDIT=1`，`LB-01..09` + `LB-10a..h`）** | `SKIP_AUDIT=1 bash .evidence/B043-legacy-boundary-neon/tree9-67b32f69/rerun-all.sh fc298eb7eb36837ae750c4a9e191157777ff36d7 tree12-product-only .evidence/B043-legacy-boundary-neon/tree12-fc298eb7/logs` | 主集 **`0`**<br>`LB-10` **`0`** | 主集 `9/10`（`LB-08b` RED）<br>`LB-10` `8/8` | **主集 `10/10 PASS`（4.00s，`LB-08b` 转绿！）**<br>**`LB-10` `8/8 PASS`（0.43s）** | `logs/tree12-product-only-main.{log,json}`<br>`logs/tree12-product-only-lb10.{log,json}` |
| 3 | **未改原断言回归集 · 含旧审计对照（`SKIP_AUDIT=0`）** | `bash .evidence/B043-legacy-boundary-neon/tree9-67b32f69/rerun-all.sh fc298eb7eb36837ae750c4a9e191157777ff36d7 tree12-with-old-audit .evidence/B043-legacy-boundary-neon/tree12-fc298eb7/logs` | 主集 `1`（已知旧审计）<br>`LB-10` **`0`** | 主集 `5/10`（旧审计 4 + `LB-08b` 1）<br>`LB-10` `8/8` | 主集 `6/10`（**`LB-08b` 转绿**，`LB-09` 旧审计 `exit 0`，仅 `LB-01..04` 在旧 `b043-audit.ts line 161` 报红）<br>`LB-10` **`8/8 PASS`** | `logs/tree12-with-old-audit-main.{log,json}`<br>`logs/tree12-with-old-audit-lb10.{log,json}` |

**总判定**：第十二树（`fc298eb7`）完整落地了 Lead `msg-redacted` 裁定——独立严格裁定套件 `R1..R7` **7/7 全绿**（`exit 0`），且未改一字的既有主回归集 `LB-01..LB-09` + 迟到/两类取消补核集 `LB-10a..LB-10h` 纯产品侧实现 **18/18 全部通过**（`exit 0`），无任何回归。

---

## 3. 分项严格断言实测核对（第十二树 `fc298eb7`）

| 组别 | 核验内容（对应 `msg-redacted` & `msg-redacted`） | 本人 `a` 实测 | 受托 `writer`（`G1`）实测 | 副作用、泄露与恢复核验 |
| --- | --- | --- | --- | --- |
| **R1 绑定前已核实旧作业分流** | `wrongMode` (`preview replace`)、`bareLegacy` (缺 `phase`/`mode`)、`directConfirmNoId` (缺 `previewId`)、`directConfirmFakeId` (合法 UUIDv4 但未签发)、`changedInst` | `409 conflict`<br>`422 clarify`<br>`422 clarify`<br>`422 clarify`<br>`409 conflict` | `409 conflict`<br>`422 clarify`<br>`422 clarify`<br>`422 clarify`<br>**`403 forbidden`**（越出 `G1` 范围） | 拒绝期间全表哈希逐字节不变，`gen=0, look=0`；受托零泄露；随后原样 `preview rewrite` 恢复并确认交付 **V2**（`gen=0, look=1`） |
| **R2 请求结构非法对照** | 非法 `phase='bogus'`、非法 `mode='bogus'`、非 UUID `previewId='not-a-uuid'`、空 `requestKey`（绑定前 & 绑定后） | 全 **`400 invalid`** | 全 **`400 invalid`** | 绑定前/后均全表哈希不变，`gen=0`，绑定前 `look=0`、绑定后 `look=1` 零新增 |
| **R3 先鉴权 `401` 与严格 `403` 隔离** | 未登录 `401`；他号 `b` / `reader` / 本人持 `G1` / 无 `grantId` / 受托越界 / 换委托 `G2`（4 形态）/ `assistant.switch` 代次变更（切 `reader` 再切回 `writer`）/ 来源不明（`expected IS NULL` 与原生 v8 删 `revision_previews`）/ 本人及受托未绑定取消（无号与伪号）/ 跨会话 `T2` 接手 | 全严格 **`401` / `403`** | 全严格 **`401` / `403`** | 不透露作业是否存在，全表哈希逐字节不变，`gen=0, look=0`，受托零泄露，旧作业未被取消或改写 |
| **R4 绑定后三笔严格断言** | 仅原样 `preview rewrite` 无预览号进入恢复后：`wrongMode`、`bareLegacy`、`directConfirmNoId`、`directConfirmFakeId` | `409 conflict`<br>`422 clarify`<br>`422 clarify`<br>`422 clarify` | `409 conflict`<br>`422 clarify`<br>`422 clarify`<br>`422 clarify` | 全表哈希不变，活跃预览保持 `ready` 未被取消或取代，随后确认交付 **V2**（`gen=0, look=1`） |
| **R5 头版已推进与撤权分列** | 头版推进（未绑定 `preview` + 绑定后 `confirm`）vs 撤权（未绑定 + 绑定后 + **撤权叠加头版推进**） | 头版推进均 **`409 stale`** | 头版推进均 **`409 stale`**；撤权及**撤权+头版推进**全 **`403 forbidden`** | 撤权严格优先于 `stale` / `conflict` / `clarify`；零额外查询/生成，受托零泄露 |
| **R6 已交付按现权重放** | 交付 V2 并推进头版至 V3 后，以 `bareLegacy` 与匹配 `confirm` 重放；随后撤权/注销 | 两次均 `200 replayed=true`（原 `receiptId`）；注销后 **`401`** | 两次均 `200 replayed=true`（原 `receiptId`，零泄露）；撤权后 **`403`** | `gen=0, look=1`（重放零调用） |
| **R7 三端严格一致性** | HTTP、真实 CLI（`src/cli.ts`）、真实 stdio MCP（`src/mcp.ts`）覆盖绑定前 & 绑定后 `wrongMode`/`bareLegacy`/`directConfirmNoId`/`directConfirmFakeId`/`malformedPreviewId` | 三端 100% 逐字段一致（CLI `exit 1`，MCP `isError=true`），MCP 恢复预览 + CLI 确认 **V2** | 三端 100% 逐字段一致（CLI `exit 1`，MCP `isError=true`），MCP 恢复预览（省略 `replacement`、零泄露）+ CLI 确认 **V2** | 绑定前/后拒绝期间全表哈希逐字节不变，`gen=0, look=1` |
| **原集 `LB-01..09` + `LB-10a..h`** | 原封存黑盒回归（含双 OS 进程 PID `66858`/`66861` 竞争、查询中途失权、冷开重放、迟到与两类取消） | **18/18 产品全绿** | **18/18 产品全绿** | `LB-08b` 原始断言原样转绿：`changedInst='conflict', wrongMode='conflict', bareLegacy='clarify', directConfirm='clarify', staleHead='stale', gen=0, look=0` |

---

## 4. 已知差异、未测项与清理核验

- **已知原审计差异（单独列示）**：第十二树未更新三份独立审计文件，`SKIP_AUDIT=0` 时 `LB-01..04` 仍仅在旧 `tests/b043-audit.ts line 161` 因未识别可选表 `revision_recovery` 报红（无未决旧作业的 `LB-09` 原审计 `exit 0`）；待新独立审计合入后可用既有 `rerun-all.sh` 一键复测 `SKIP_AUDIT=0`。
- **明确未测项**：
  1. 新独立审计合并后的 `SKIP_AUDIT=0` 全绿验收；
  2. 原 Codex 负责的旧 v8 单段 `session_digest` 物理编码专项核对；
  3. 双屏 Chrome UI、全仓测试、千并发正式压测与 QA 独立验收（未触碰 QA 资料）。
- **临时资源清理与主仓完好性**：所有脚本临时目录（`tmp-ruling-*`、`tmp-rerun-*`）已自动删除，无残留临时文件或后台进程；主仓 `HEAD` 保持 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`、原 `42` 暂存文件及既有证据零改动。
