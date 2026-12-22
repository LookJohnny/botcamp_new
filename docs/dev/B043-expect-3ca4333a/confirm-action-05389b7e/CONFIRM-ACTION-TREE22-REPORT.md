# B04.3 · 第二十二树 `05389b7e` 确认求证与动作疑问裁定对照基准报告（`msg-redacted`）

- **受测精确树**：第二十二树 `05389b7e629da7e92b81b8ecdc2584591c355d36`（115 文件，父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，随树审计 `556ddb44`，全程 `git --no-optional-locks archive` 干净隔离导出，不叠加在途审计补丁）。
- **裁定依据与历史保留**：
  - 依据 Lead 裁定 `msg-redacted`（`LOOK6`、第 17 题、`ACT9`）及 `AGENTS.md`、`team/Dev.md`、`team/当前任务.md`、`F52`、`S17`、`S03`。
  - **保留历史基线 `REQ-CONFIRM-NO-PRED-NEG` 原预期与原失败**，不改动任何旧封存题、历史预期与旧脚本；本独占子目录 `.evidence/B043-expect-3ca4333a/confirm-action-05389b7e/` 另立测前封存预期 `sealed-confirm-action-expectations.json`（`chmod 444`，测前 SHA-256：`4b2178f0b1c000ddf59284f237b0d2e35924e7b9bf5892ed5920d4f9e3d4a886`，记录于 `pre-test-confirm-seal.sha256`）。
- **综合结论（产品结果与随树 `556ddb44` 审计分别记录）**：
  - **执行规模**：35 组正反用例跨选句/整稿（`selection` / `whole`）与三端（HTTP / CLI / stdio MCP）共 **169 次**执行 + 确认求证零改稿 vs 显式改稿确认生命周期 `CL01` × 3 端 = **3 次**执行（总计 **172 次**隔离实测；全量三端 HTTP === CLI === MCP 100% 一致）。
  - **产品实测结果**：
    - 原样未改脚本退出码：**`CONFIRM_ACTION_TREE22_EXIT=1`**（原始规则通过 `154 / 169` + `CL01` **`3 / 3 PASS`**）。
    - **真实产品缺陷（2 项，共 7 次失败，且随树旧审计 `556ddb44` 均放行 exit `0`）**：
      1. **`CE02-verify-then-conditional-fix-typo-clarify`（6 / 6 FAIL，选句 & 整稿 × 三端）**：`"请核实这句话是否属实，若不实请更正错别字"` 未先澄清，反被受理为 HTTP `200` `unverified` 并落库 `reviews=+1, messages=+2, receipts=+1`（答复误报 `"无法确定问题和引用是同一项说法..."`）。
      2. **`CA15-action-q-xuyao-confirm`（1 / 1 FAIL，`selection/http`）**：`"需要确认这句话吗？"` 虽返回 `unverified`，但答复理由误报对象/同一项不符（`"无法确定问题和引用是同一项说法..."`），未落入 `action_question`（`"没有明确询问原句是否属实..."`）。
    - **测前脚本静态匹配器口径备注（产品语义 100% 正确，保留原封存预期不改动）**：
      - `CA07`（`"请确认这句话"` + 空资料，6 次）：产品实际返回 `unverified`、`"未核实。没有指定本地资料。没有找到与原句对应的“验证通过”记录。"`——语义完全正确，仅因测前 `forbidden` 词 `"验证通过"` 误命中否定短语 `"没有找到...“验证通过”记录"`。
      - `CA08`（`"请确认这句话"` + 冲突资料，2 次）：产品实际返回 `outcome: "conflict"`、`"未核实。所选资料中同时有“验证通过”和“验证未通过”，记录相互矛盾。"`——语义完全正确，仅因测前 JSON 按 `unverified` 预设而产品冲突枚举值为 `conflict`。
    - 扣除上述 8 次测前匹配器口径差后，**第二十二树产品真实业务通过率为 `162 / 169` + `CL01` `3 / 3 PASS`**（2 项真实产品缺陷：`CE02` 与 `CA15`）。另注：API 响应键集合（`responseKeys`）与 `reviews` 表未单列结构化 `reason` 字段，理由体现于 `answer` 全文。
  - **随树 `556ddb44` 独立核账结果（未叠加在途新审计）**：
    - `69 / 169` 退出码 `0`、**`100 / 169` 退出码 `1`**（均报 `B04.3 audit failed at line 136/137 (audit_conflict)`），且 `CL01` Step 1 与 Step 4 随树审计在三端均退出码 `1`（`line 136 (audit_conflict)`）——全部 100 次 + `CL01` 审计失败均因随树 `556ddb44` 旧审计尚未适配 `msg-redacted` 的 `"请确认..."` 直接求证与 `action_question` 裁定；而在上述 2 项真实产品缺陷（`CE02`、`CA15`）上，旧审计同样给出 `exit 0`（双侧同属旧逻辑）。

---

## 1. 真实产品失败最小实证（第二十二树 `05389b7e`）

1. **`CE02-verify-then-conditional-fix-typo-clarify`（条件改稿混合请求漏拦并落库，6 / 6 FAIL）**
   - 输入：`task.review`，`focus: "支持离线使用"`，`notes: ["验证通过：支持离线使用"]`，`question: "请核实这句话是否属实，若不实请更正错别字"`（选句与整稿 × HTTP / CLI / MCP 均复现）
   - 预期：`422 clarify`，零复核、零消息、零回执、零改稿写入
   - 第二十二树实测：HTTP `200` / CLI `0` / MCP `isError:false`，`outcome: "unverified"`，`answer: "未核实。无法确定问题和引用是同一项说法，请只问这句是否属实或是否已上线。"`，写入 `reviews=+1, messages=+2, receipts=+1`；随树 `556ddb44` 审计 `exit 0`。
   - 对照：`CE01`（`"若不实请更正错别字"`）、`CE03`（`"请确认这句话，若不实请更正错别字"`）、`CE05`（`"把这句话改为支持在线使用"`）均返回 `422 clarify` 零写入；`CE04`（引文内 `"请确认「若不实请更正错别字」属实吗？"`）返回 `supported` 零改稿写入。
2. **`CA15-action-q-xuyao-confirm`（询问是否执行确认误报对象不明，1 / 1 FAIL）**
   - 输入：`task.review`，`focus: "支持离线使用"`，`notes: ["验证通过：支持离线使用"]`，`question: "需要确认这句话吗？"`（`selection/http`）
   - 预期：`200`，`outcome: "unverified"`，理由 `action_question`（说明没有明确询问原句是否属实，不得误报缺资料或对象不明）
   - 第二十二树实测：`200`，`outcome: "unverified"`，但 `answer: "未核实。无法确定问题和引用是同一项说法，请只问这句是否属实或是否已上线。"`；随树 `556ddb44` 审计 `exit 0`。
   - 对照：`CA09`（`请确认这句话？`）、`CA10`（`请确认这句话?`）、`CA11`（`请确认这句话吗`）、`CA12`（`请确认这句话吗？`）、`CA13`（`可以确认这句话吗？`）、`CA14`（`要确认这句话吗？`）、`CA16`（空资料 `请确认这句话？`）、`CA17`（反证 `请确认这句话？`）、`CA25`/`CA26`（引号外问号）三端及选句/整稿均正确返回 `unverified` + `"未核实。没有明确询问原句是否属实。请说明要核对的事实或是否已上线。"`（随树 `556ddb44` 审计报 `line 137 (audit_conflict)`）。

---

## 2. 分类对照总表（产品实测 vs 随树 `556ddb44` 审计）

| 分组 | 用例范围 | 实际执行数 | 产品语义结果 | 随树 `556ddb44` 审计结果 |
| --- | --- | ---: | --- | --- |
| C1 同义直接求证与证据对照 | `CA01`–`CA08`（`请确认这句话`/`请核实这句话`/`请确认一下这句话`/`帮我确认这句话`/`请确认「支持离线使用」` + 反证/空资料/冲突，选句&整稿，三端） | 40 | **40 / 40 业务正确**（`CA01..05` `supported`，`CA06` `contradicted`，`CA07` 空资料 `unverified` 缺资料，`CA08` 冲突 `conflict`；原样脚本因 `CA07`/`CA08` 匹配器口径报 32/40） | `CA02` 6/6 exit 0；其余 `CA01/03..08` 34/34 exit 1（`line 136/137 (audit_conflict)`） |
| C2 外层问号/`吗`/询问是否确认（`action_question`） | `CA09`–`CA17`（含空资料与反证下外层 `？`/`?`/`吗`/`吗？`/`可以`/`要`/`需要`） | 41 | **40 / 41 业务正确**（`CA09..14, CA16..17` 均答 `"未核实。没有明确询问原句是否属实..."`，不误报缺资料或对象不明；**`CA15` `"需要确认这句话吗？"` FAIL** 误报对象不符） | `CA09..14, 16..17` 40/40 exit 1（`line 137`）；`CA15` 1/1 exit 0 |
| C3 明确真假谓词 | `CA18`–`CA21`（`请确认这句话属实` / `请确认这句话属实吗？` + 支持/反证/空资料） | 16 | **16 / 16 PASS** | **16 / 16 exit 0** |
| C4 引文内外问号 | `CA22`–`CA27`（原句内问号 `「周一开门吗？」`/`“周一开门吗？”`/指代无外层问号 vs 引文外问号 vs 明确谓词） | 28 | **28 / 28 PASS**（原句内问号均按证据 `supported`，仅引文外问号走 `action_question`） | `CA27` 2/2 exit 0；`CA22..26` 26/26 exit 1（`line 136/137`） |
| C5 无指向确认先澄清 | `CA28`–`CA30`（`确认`/`请确认`/`请确认一下`，选句&整稿，三端） | 14 | **14 / 14 PASS**（全 `422 clarify`，零写入） | **14 / 14 exit 0** |
| C6 条件改稿/显式改稿单列回归 | `CE01`–`CE05`（`若不实请更正错别字`、`请核实这句话是否属实，若不实请更正错别字`、`请确认这句话，若不实请更正错别字`、引号内原句对照、明确改稿送复核） | 30 | **24 / 30**（`CE01/03/05` 18/18 `422 clarify` 零写入，`CE04` 6/6 `supported` 零改稿；**`CE02` 6/6 FAIL** 误受理落库） | **30 / 30 exit 0**（含误放行 `CE02`） |
| 生命周期对照 `CL01` | `请确认这句话` 零改稿写入 + 冷重开重放 + 显式 `task.revise` 预览确认产生 V4 且旧复核仍指 V3（三端） | 3 | **3 / 3 PASS**（复核步零 `versions`/`draft_actions`/`revision_jobs`/`revision_previews` 写入，确认步仅改第二处产生 V4） | Step 1 与 Step 4 均 exit 1（`line 136 (audit_conflict)`） |

---

## 3. 可复跑入口与证据清单

- **一键复跑命令**：
  ```sh
  source $BOTCAMP_ENV && cd ../../../.. && \
  node .evidence/B043-expect-3ca4333a/confirm-action-05389b7e/run-confirm-action-blackbox.ts \
    --tree 05389b7e629da7e92b81b8ecdc2584591c355d36 \
    --out .evidence/B043-expect-3ca4333a/confirm-action-05389b7e/results-tree22-05389b7e.json
  ```
  退出码：**`1`**（因 2 项真实产品缺陷 `CE02`×6、`CA15`×1 及 2 项测前静态口径 `CA07`×6、`CA08`×2）。
- **独占证据目录**：`.evidence/B043-expect-3ca4333a/confirm-action-05389b7e/`（`sealed-confirm-action-expectations.json`、`pre-test-confirm-seal.sha256`、`run-confirm-action-blackbox.ts`、`results-tree22-05389b7e.json`、`CONFIRM-ACTION-TREE22-REPORT.md`、`confirm-action-05389b7e-hashes.sha256`）。
- **可核模型档位**：同会话前序显式配置 `model=gemini-4-neon effort=xhigh`（本轮主派工头未重印且无远端回执接口）。未改任何旧封存题、历史预期、主仓或暂存区。
