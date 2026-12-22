# B04.3 · 第十九、二十、二十一树（`9198d3dc` / `749fd619` / `55fb3e00`）改稿意图撤回与正文描述独立黑盒复核报告

- **核心结论（独立先验封存后实测，未读产品解析实现 `packages/contracts/edit.ts` 与 `tests/b043-intent.test.ts`）**：
  1. **第十九树 `9198d3dc` → 第二十树 `749fd619`（主封存批次 16 项正反对照 + L01/L02，54 次三端执行）**：**先红后绿，3 类真实偏差全部修复**！
     - 第十九树 `9198d3dc`：**39 / 54 PASS（15 失败，exit `1`）**——误拦无引号控件正文 `I01c`（`改为撤销变更按钮已恢复`）与并列正文 `I05a`（`改为撤销变更按钮已恢复且提示文案已更新`）为 `clarify`（连带阻塞 `L01`/`L02` 三端共 6 次预览），且**误将无引号正文后撤回 `I03c`（`改为支持离线使用，我们撤销变更`）放行进逐字预览**！
     - 第二十树 `749fd619`：**54 / 54 PASS（0 失败，exit `0`）**——上述 3 类问题全部修复，且补充批次（8 项带宾语对照 + L03，27 次三端执行）亦 **27 / 27 PASS（exit `0`）**。
  2. **第二十一树 `55fb3e00`（复用主封存批次 54 次 + 独立补充批次 27 次 = 81 次三端执行）**：**主批次 54 / 54 PASS（exit `0`），既存口语预览 A 保护 `L03` 3 / 3 PASS，但补充批次检出 1 类真实回归（2 项 × 3 端 = 6 次失败，exit `1`）**！
     - **发现真实偏差（相对第二十树 `749fd619` 回归）**：第二十一树在拦截带完整宾语撤回命令时**误伤了以“撤销变更请求”作控件名称定语的无引号正文描述**（`S02a`: `改为撤销变更请求按钮已恢复`、`S02b`: `改成撤销变更请求入口已重新启用`），在 HTTP / CLI / stdio MCP 三端均由第二十树的 `200 preview`（逐字一致）倒退为 `422 clarify`。
     - **其余全绿**：带完整宾语撤回命令 `S01a..d`（`撤销变更请求`、`我们撤销变更请求`、`请取消本次变更请求`、`改为支持离线使用，先撤销变更请求`）三端 12/12 `clarify` 零写无调用；引号内明确正文 `S03a..b`（`改为「撤销变更请求」`、`改成「点击撤销变更请求即可恢复原稿。」`）三端 6/6 逐字预览；**既存口语预览 A 保护与冷开重放 `L03` 三端 3/3 全部通过**（`keyB` 在 `rewrite`/`replace` 双模式下均 `422 clarify`、0 模型调用、0 新增预览、SQLite 全表含既存 `revision_previews`/`revision_jobs` 逐行零字节变化、A 仍 `ready`、`keyA` 合法确认一次且冷开重放 `replayed: true` 零增写、`fbf29931` 独立审计退出 `0`）。
- **受测精确树与审计版本**（均为 `git --no-optional-locks archive` 干净导出，不叠加补丁，唯一父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，均 115 文件，独立审计三文件均为 `fbf29931`）：
  - 第十九树：`9198d3dc452ac0183d64873d129e87f723930770`
  - 第二十树：`749fd6193f9c30d5e7bf5120c1656defe1c18292`（相对十九树仅改 `packages/contracts/edit.ts`、`tests/b043-intent.test.ts`）
  - 第二十一树：`55fb3e0010d446c80792b1649b94f0912933c44d`（相对二十树仅改 `packages/contracts/edit.ts`、`tests/b043-intent.test.ts`）
- **独立封存先验（均在任何实测前锁定 `chmod 444` 并留 SHA-256 与 UTC 时间戳）**：
  - 主封存先验 `sealed-edit-intent-expectations.json`：`2026-12-22T04:49:49Z`，SHA-256 `34b7f47821e26571e9e07b324b84cbe872bee5004ec6019106bfcc9d7fa364e0`（`pre-test-seal.sha256`）
  - 第二十一树补充先验 `sealed-tree21-supplement-expectations.json`：`2026-12-22T04:52:59Z`，SHA-256 `34b23db96db63fb106fb97d7896d8c6aa80649ddecbb3e9bee9bb819c30e0372`（`pre-test-supplement-seal.sha256`）
- **可核实模型与档位信息**：同 Orca 会话 `orca_session_id:ref-redacted`（`task-redacted` / `ctx-redacted`）。本会话此前历次派工上下文显式配置为 **`model=gemini-4-neon effort=xhigh`**（**Gemini Neon XHigh**）；本轮主派工头未重印该配置行，且本机沙盒内无额外远端推理服务端回执接口可供二次校验，如实记录不猜测。

---

## 1. 实际偏差最小复现（仅披露失配项）

### 1.1 第二十一树 `55fb3e00` 新增回归（相对第二十树 `749fd619` 倒退，需修复）

- **失配用例 1（`S02a-widget-prose-chexiao-biangeng-qingqiu-anniu`，HTTP / CLI / stdio MCP 三端一致复现）**：
  - **操作与输入**：`task.revise`，`phase: "preview"`，`mode: "replace"`，`excerpt: "BotCamp 能为你匹配具有互补技能的创作者。"`，`instruction: "改为撤销变更请求按钮已恢复"`
  - **独立手工预期**：`ok: true`，`status: "preview"`，`engine: "direct"`，`replacement: "撤销变更请求按钮已恢复"`（无引号完整控件状态陈述正文，确认前零交付，0 模型调用）
  - **第二十树 `749fd619` 实测**：**PASS**（HTTP `200` / CLI `0` / MCP `isError: false`，`replacement: "撤销变更请求按钮已恢复"`）
  - **第二十一树 `55fb3e00` 实测**：**FAIL**（HTTP `422` / CLI `1` / MCP `isError: true`，`{"version":1,"ok":false,"error":"clarify"}`，零写入、0 模型调用）
- **失配用例 2（`S02b-widget-prose-chexiao-biangeng-qingqiu-rukou`，HTTP / CLI / stdio MCP 三端一致复现）**：
  - **操作与输入**：`task.revise`，`phase: "preview"`，`mode: "replace"`，`instruction: "改成撤销变更请求入口已重新启用"`
  - **独立手工预期**：`ok: true`，`status: "preview"`，`engine: "direct"`，`replacement: "撤销变更请求入口已重新启用"`
  - **第二十树 `749fd619` 实测**：**PASS**（三端均 `preview`，`replacement: "撤销变更请求入口已重新启用"`）
  - **第二十一树 `55fb3e00` 实测**：**FAIL**（三端均 `{"version":1,"ok":false,"error":"clarify"}`）
- **一键最小复现命令**：
  ```sh
  source $BOTCAMP_ENV && cd ../../../.. && \
  node .evidence/B043-expect-3ca4333a/intent-749fd619/run-tree21-supplement.ts \
    --tree 55fb3e0010d446c80792b1649b94f0912933c44d
  ```
  - 实测退出码：**`1`**（`21 / 27` PASS，6 次失败即 `S02a`/`S02b` × 三端）。同命令换 `--tree 749fd6193f9c30d5e7bf5120c1656defe1c18292` 退出码 **`0`**（`27 / 27` PASS）。

### 1.2 第十九树 `9198d3dc` 原始失败（第二十树与第二十一树均已修复，保留作原始红例对照）

- `I01c`（`改为撤销变更按钮已恢复`）：十九树误拒为 `clarify`（连带 `L01`/`L02` 三端 6 次失败）；二十/二十一树修复为 `preview: 撤销变更按钮已恢复`。
- `I03c`（`改为支持离线使用，我们撤销变更`）：十九树**误放行**为 `preview: 支持离线使用，我们撤销变更`；二十/二十一树修复为 `clarify` 零写入、0 调用。
- `I05a`（`改为撤销变更按钮已恢复且提示文案已更新`）：十九树误拒为 `clarify`；二十/二十一树修复为 `preview: 撤销变更按钮已恢复且提示文案已更新`。

---

## 2. 三树全量矩阵与生命周期核验汇总（HTTP / CLI / stdio MCP 三端完全一致）

| 套件与子项（每项均三端 HTTP / CLI / stdio MCP） | 第十九树 `9198d3dc` | 第二十树 `749fd619` | 第二十一树 `55fb3e00` |
| --- | ---: | ---: | ---: |
| 主封存意图对照（16 项 × 3 端 = 48 次） | 39 / 48（`I01c`/`I03c`/`I05a` 失败） | **48 / 48 PASS** | **48 / 48 PASS** |
| `L01` 逐字预览→确认前零交付→合法确认一次→重放→`fbf29931` 审计（3 端） | 0 / 3（因 `I01c` 被误拒） | **3 / 3 PASS（audit exit `0`）** | **3 / 3 PASS（audit exit `0`）** |
| `L02` 新输入撤回澄清 vs 显式取消既有预览 P1→取消后确认被拒→审计（3 端） | 0 / 3（因 `I01c` 被误拒） | **3 / 3 PASS（audit exit `0`）** | **3 / 3 PASS（audit exit `0`）** |
| **主封存套件总计（54 次）与退出码** | **39 / 54（exit `1`）** | **54 / 54（exit `0`）** | **54 / 54（exit `0`）** |
| 补充带宾语撤回命令 `S01a..d`（4 项 × 3 端 = 12 次） | 未跑（按分工） | **12 / 12 PASS** | **12 / 12 PASS** |
| 补充带宾语控件描述 `S02a..b`（2 项 × 3 端 = 6 次） | 未跑（按分工） | **6 / 6 PASS** | **0 / 6 FAIL（误拒为 `clarify`）** |
| 补充引号内正文 `S03a..b`（2 项 × 3 端 = 6 次） | 未跑（按分工） | **6 / 6 PASS** | **6 / 6 PASS** |
| `L03` 口语预览 A→同主体同选区新键 B 撤回（双模式）→逐表零变更且 A 仍 `ready`→原键确认一次→**冷开重放**零增写→`fbf29931` 审计（3 端） | 未跑（按分工） | **3 / 3 PASS（audit exit `0`）** | **3 / 3 PASS（audit exit `0`）** |
| **补充套件总计（27 次）与退出码** | — | **27 / 27（exit `0`）** | **21 / 27（exit `1`）** |
| 三端一致性（HTTP === CLI === stdio MCP） | 100% 一致（0 端间分歧） | 100% 一致（0 端间分歧） | 100% 一致（0 端间分歧） |

---

## 3. 执行命令、退出码、证据文件与未测边界

> 全部命令均先执行 `source $BOTCAMP_ENV && cd ../../../..`。

1. `node .evidence/B043-expect-3ca4333a/intent-749fd619/run-edit-intent-blackbox.ts --tree 9198d3dc452ac0183d64873d129e87f723930770 --out .../results-tree19-9198d3dc.json` → **`ORIG_TREE19_EXIT=1`**（39 / 54）
2. `node .evidence/B043-expect-3ca4333a/intent-749fd619/run-edit-intent-blackbox.ts --tree 749fd6193f9c30d5e7bf5120c1656defe1c18292 --out .../results-tree20-749fd619.json` → **`ORIG_TREE20_EXIT=0`**（54 / 54）
3. `node .evidence/B043-expect-3ca4333a/intent-749fd619/run-edit-intent-blackbox.ts --tree 55fb3e0010d446c80792b1649b94f0912933c44d --out .../results-tree21-55fb3e00.json` → **`ORIG_TREE21_EXIT=0`**（54 / 54）
4. `node .evidence/B043-expect-3ca4333a/intent-749fd619/run-tree21-supplement.ts --tree 749fd6193f9c30d5e7bf5120c1656defe1c18292 --out .../supplement-tree20-749fd619.json` → **`SUPP_TREE20_EXIT=0`**（27 / 27）
5. `node .evidence/B043-expect-3ca4333a/intent-749fd619/run-tree21-supplement.ts --tree 55fb3e0010d446c80792b1649b94f0912933c44d --out .../supplement-tree21-55fb3e00.json` → **`SUPP_TREE21_EXIT=1`**（21 / 27，`S02a`/`S02b` 三端回归）

- **独占证据目录**：`.evidence/B043-expect-3ca4333a/intent-749fd619/`（完整 SHA-256 见 `intent-749fd619-hashes.sha256`；未改写、取用或披露任何上轮 123 组只复核封存题）。
- **未测边界**：小范围改稿意图黑盒专项，不含内置口语引擎（`L03` 使用受控计数模拟适配器以严证 `keyB`/确认/冷开 0 调用）、Chrome UI、QA 独立封存题、千并发正式压测、真实数据/真实模型、付费、推送或部署。
