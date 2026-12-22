# B04.3 · 第二十三树 `5528e10b` 控件误拦回归修复、确认裁定对照与全量封存回归报告

- **受测精确树**：第二十三树 `5528e10be1fed2844ff7106d66cadac4d54010a1`（115 文件，父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，随树审计仍为 `556ddb44`，全程 `git --no-optional-locks archive` 干净隔离导出，不叠加在途审计补丁；第二十二树原件全部保留未动）。
  - 相对第二十二树 `05389b7e` 仅改 6 项：`packages/contracts/edit.ts`、`packages/contracts/review.ts`、`tests/b043-cancel.browser.ts`、`tests/b043-intent.test.ts`、`tests/b043-subject.test.ts`、`web/SelectionReply.tsx`；三份审计文件零变化。
- **综合裁决**：
  1. **改稿撤回与控件描述两组（54 + 27 = 81 执行，三端 HTTP/CLI/MCP）**：**全部 100% PASS**（`INTENT_PRIMARY_5528E10B_EXIT=0` **54 / 54**，`INTENT_SUPPLEMENT_5528E10B_EXIT=0` **27 / 27**）。第二十一至二十二树退化的两项控件描述 **`S02a`（`改为撤销变更请求按钮已恢复`）与 `S02b`（`改成撤销变更请求入口已重新启用`）已在三端全部修复为直接原文预览**；真实撤回 `S01a..d`（12/12）均 `422 clarify` 零调用零写入；`L03`（3/3）验证真实撤回不挤掉原口语预览 A、逐表字节零改动、原 A 保持 `ready`、原键合法确认一次且冷开重放不增写、`556ddb44` 审计全 `exit 0`。
  2. **按 `msg-redacted` 新封存的确认组（35 组 169 执行 + `CL01` 3 执行）**：
     - **已修复（较第二十二树）**：`CE02`（`"请核实这句话是否属实，若不实请更正错别字"`）**6 / 6 全部修复**（选句 & 整稿 × 三端均返回 `422 clarify`，零复核/零改稿写入，`556ddb44` 审计 `exit 0`）。
     - **剩余 1 项真实产品缺陷（`CA15`）**：`CA15-action-q-xuyao-confirm`（`"需要确认这句话吗？"`，`selection/http`）仍返回 `200 unverified`，但答复理由误报对象/同一项不符（`"未核实。无法确定问题和引用是同一项说法，请只问这句是否属实或是否已上线。"`），未落入 `action_question`（随树旧审计亦放行 `exit 0`）。
     - **测前静态匹配器口径备注（原封存预期保持未改）**：`CA07`（6 次，空资料）与 `CA08`（2 次，冲突枚举 `conflict`）产品业务语义均 100% 正确。扣除该 8 次口径差后，**第二十三树产品真实业务通过率为 `168 / 169` + `CL01` `3 / 3 PASS`**（原样脚本 `160 / 169`，`CONFIRM_ACTION_5528E10B_EXIT=1`）。
     - **随树 `556ddb44` 旧审计单独记账**：`69 / 169` `exit 0`、`100 / 169` + `CL01` Step1/Step4 均 `exit 1`（`line 136/137 (audit_conflict)`，纯属未适配 `msg-redacted` 的旧审计差异）。
  3. **原封存全量回归对照第二十二树 `05389b7e`**：**0 业务差异、100% PASS**——123 三元组 / 243 执行（`RAW_FULL_CROSSVAL_5528E10B_EXIT=0`，逐笔与第二十二树 `0` 差异，含 30 重放、17 冷开、`556ddb44` 审计 243/243 `exit 0`）、7 次回归（`REPRO5_5528E10B_EXIT=0`，7/7）、7 个 T22（7/7）、6 个授权选区（6/6）；5 项单表语义断言原样旧位探针保持红灯（`RAW_SEMANTIC_5528E10B_EXIT=1`，0/5）、严格映射（`92/136/137/139 (audit_conflict)`）**5 / 5 PASS（`MAPPED_SEMANTIC_5528E10B_EXIT=0`）**。50 组通过的隐藏题继续保密。

---

## 1. 剩余唯一产品失败最小复现（第二十三树 `5528e10b`）

- **用例 `CA15-action-q-xuyao-confirm`**：
  - 输入：`task.review`，`scope: selection`，`focus: "支持离线使用"`，`notes: ["验证通过：支持离线使用"]`，`question: "需要确认这句话吗？"`
  - 预期：`200`，`outcome: "unverified"`，理由 `action_question`（说明没有明确询问原句是否属实，不误报对象不明或缺资料）
  - 第二十三树实测：`200`，`outcome: "unverified"`，但 `answer: "未核实。无法确定问题和引用是同一项说法，请只问这句是否属实或是否已上线。"`（随树旧审计 `exit 0`）。
  - 复现命令：`node .evidence/B043-expect-3ca4333a/confirm-action-05389b7e/run-confirm-action-blackbox.ts --tree 5528e10be1fed2844ff7106d66cadac4d54010a1`

---

## 2. 执行命令、退出码与对比汇总

| 套件 | 精确命令（均先 `source env.sh && cd botcamp_new`） | 退出码 | 第二十三树实测 | 相对第二十二树 `05389b7e` |
| --- | --- | ---: | --- | --- |
| 改稿撤回主批 | `node .../intent-749fd619/run-edit-intent-blackbox.ts --tree 5528e10b...` | **`0`** | **54 / 54 PASS** | 持平（全绿） |
| 改稿撤回补充批 | `node .../intent-749fd619/run-tree21-supplement.ts --tree 5528e10b...` | **`0`** | **27 / 27 PASS**（`S02a`/`S02b`×3 + `L03`×3 全绿） | **21/27 → 27/27（控件误拦全修）** |
| 确认求证与动作疑问 | `node .../confirm-action-05389b7e/run-confirm-action-blackbox.ts --tree 5528e10b...` | **`1`** | 产品业务 **168 / 169** + `CL01` **3 / 3**（原始规则 160/169；旧审计 69/169 `exit 0`、100/169 `exit 1`） | **`CE02` 6/6 全修；仅余 `CA15` 1 项** |
| 原 7 次回归 | `node .../crossval-1016010b/repro-5-remaining-failures.ts --tree 5528e10b...` | **`0`** | **7 / 7 PASS** | 0 差异 |
| 原封存 123/243 + T22 + 授权 | `node .../crossval-1016010b/runner-line95-fixed.ts --tree 5528e10b... --suite all` | **`0`** | **123/123（243/243）、7/7 T22、6/6 授权 PASS** | **逐笔 0 差异** |
| 5 项语义断言（原样 / 映射） | `verify-t22c-semantic-lines-{raw,mapped}.ts` | **`1` / `0`** | 原样 0/5（保留旧位探针）；严格映射 **5 / 5 PASS** | 0 差异（同 `556ddb44` 行号） |

- **独占证据目录**：`.evidence/B043-expect-3ca4333a/crossval-5528e10b/`（校验清单见 `crossval-5528e10b-hashes.sha256`）。
- **可核模型档位**：同会话前序显式配置 `model=gemini-4-neon effort=xhigh`（本轮主派工头未重印且无远端回执接口）。
- **未测边界与清理**：不含 `web/SelectionReply.tsx` 浏览器 UI、`tests/b043-cancel.browser.ts`、全仓构建、QA 题、千并发压测或真实模型；主仓、暂存区与全部既往封存证据零改动。
