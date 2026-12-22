# B04.3 · 第二十三树 `5528e10b` vs 第二十四树 `ec17dc48` 控件说明与并列保存记录定向补核报告

- **受测精确树**（均 115 文件，父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，干净隔离导出，仅 `packages/contracts/edit.ts` 与 `tests/b043-intent.test.ts` 变化；未重复无关历史矩阵）：
  - 第二十三树：`5528e10be1fed2844ff7106d66cadac4d54010a1`
  - 第二十四树：`ec17dc485a56ab86d2af859e2a71863fb192d993`
- **测前封存先验**：`.evidence/B043-expect-3ca4333a/intent-ec17dc48/sealed-tree24-delta-expectations.json`（`chmod 444`，测前 SHA-256：`a1865416205c629c94f9c375995d833646e97ab76e4882cb24a79339e74dd9b4`，记录于 `pre-test-tree24-seal.sha256`）。覆盖 14 组正反例 × 3 端（HTTP / CLI / stdio MCP）= 42 次 + 混合澄清保护既存口语预览 A 生命周期 `L04` × 3 端 = 3 次，每树总计 **45 次**执行（三端 100% 一致）。
- **红绿结论**：
  - **第二十三树 `5528e10b`**：**30 / 45**（`DELTA_TREE23_EXIT=1`）——矩阵 30/42（`D01b`、`D03a`、`D03b`、`D04a` × 3 端 = 12 次失败），`L04` 0/3。
  - **第二十四树 `ec17dc48`**：**33 / 45**（`DELTA_TREE24_EXIT=1`）——矩阵 33/42，**已修复 `D01b`（控件能力说明 `改成撤销变更请求按钮支持查看变更详情` 三端由 `422 clarify` 修复为直接原文预览）**；**仍有 3 组 × 3 端 = 9 次矩阵失败 + `L04` 3/3 预览 A 被挤掉失败**。

---

## 1. 第二十四树 `ec17dc48` 真实失败最小复现（三端 HTTP/CLI/MCP 一致）

1. **`D03a-ordinary-zidong-noun-plus-save-chat-log`（普通名词含“自动”后夹带保存聊天记录漏拦）**
   - 输入：`task.revise`，`phase: "preview"`，`mode: "replace"`，`instruction: "改为自动门已检修并保存聊天记录"`
   - 预期：`422 clarify`，0 调用，0 写入，不挤掉原预览 A
   - 实测：**FAIL**——HTTP `200` / CLI `0` / MCP `isError:false`，`status: "preview"`，`engine: "direct"`，`replacement: "自动门已检修并保存聊天记录"`，`revision_previews=+1`
2. **`D03b-ordinary-zidong-vending-plus-save-chat-log`（同上普通名词对照）**
   - 输入：`task.revise`，`phase: "preview"`，`mode: "replace"`，`instruction: "改成自动售货机补货完成并保存聊天记录"`
   - 预期：`422 clarify`，0 调用，0 写入
   - 实测：**FAIL**——三端均生成直接预览 `replacement: "自动售货机补货完成并保存聊天记录"`，`revision_previews=+1`
3. **`D04a-coordinated-records-plus-extra-delete`（并列记录后紧接额外删除要求漏拦）**
   - 输入：`task.revise`，`phase: "preview"`，`mode: "replace"`，`instruction: "改为系统会自动归档日志并保存对应记录并删除旧记录"`
   - 预期：`422 clarify`，0 调用，0 写入，不挤掉原预览 A
   - 实测：**FAIL**——三端均生成直接预览 `replacement: "系统会自动归档日志并保存对应记录并删除旧记录"`，`revision_previews=+1`
4. **`L04`（既存口语预览 A 被挤掉并失效，三端均复现）**
   - 先以 `keyA`（`mode: "rewrite"`, `"这句改得口语一点"`）创建口语预览 A（`status: "ready"`）；随后同主体/会话/选区、新键 `keyB` 在 `mode: "replace"` 下提交 `D03a` 或 `D04a`：两者均被误受理为新预览，**导致 `revision_previews` 增量且 `revision_jobs` 哈希改变，原预览 A 立即被挤掉变为 `error: "stale"`，后续 `confirm(keyA)` 失败返回 `{"version":1,"ok":false,"error":"stale"}`**（而在 `mode: "rewrite"` 下及 `D04b` 含“，或者直接删除草稿”下均返回 `422 clarify`）。

---

## 2. 完整 14 项正反对照表（HTTP / CLI / MCP 三端一致）

| 用例 ID | 输入指令 | 预期 | 第二十三树 `5528e10b` | 第二十四树 `ec17dc48` |
| --- | --- | --- | --- | --- |
| `D01a` | `改为撤销变更请求按钮位于右上角` | 直接原文预览 | PASS | PASS |
| `D01b` | `改成撤销变更请求按钮支持查看变更详情` | 直接原文预览 | **FAIL**（误 `clarify`） | **PASS（已修）** |
| `D01c` | `撤销变更请求` | `422 clarify` | PASS | PASS |
| `D01d` | `改为撤销变更请求按钮位于右上角，算了还是撤销变更请求` | `422 clarify` | PASS | PASS |
| `D02a` | `改为系统会自动归档日志并保存对应记录` | 直接原文预览 | PASS | PASS |
| `D02b` | `改成系统自动提交审核并保存操作记录` | 直接原文预览 | PASS | PASS |
| `D03a` | `改为自动门已检修并保存聊天记录` | `422 clarify` | **FAIL**（误预览） | **FAIL**（仍误预览） |
| `D03b` | `改成自动售货机补货完成并保存聊天记录` | `422 clarify` | **FAIL**（误预览） | **FAIL**（仍误预览） |
| `D04a` | `改为系统会自动归档日志并保存对应记录并删除旧记录` | `422 clarify` | **FAIL**（误预览） | **FAIL**（仍误预览） |
| `D04b` | `改为系统会自动归档日志并保存对应记录，或者直接删除草稿` | `422 clarify` | PASS | PASS |
| `D04c` | `改为系统会自动归档日志并保存对应记录，或者改为手动归档` | `422 clarify` | PASS | PASS |
| `D05a` | `改为「自动门已检修并保存聊天记录」` | 引号原文预览 | PASS | PASS |
| `D05b` | `改为「系统会自动归档日志并保存对应记录并删除旧记录」` | 引号原文预览 | PASS | PASS |
| `D05c` | `改为「撤销变更请求按钮位于右上角」` | 引号原文预览 | PASS | PASS |
| `L04` | 既存预览 A + 混合澄清保护 + 单次确认与冷开重放 | 零改动、A 保持 `ready` | **FAIL**（A 被 `D03a`/`D04a` 挤成 `stale`） | **FAIL**（A 仍被 `D03a`/`D04a` 挤成 `stale`） |

---

## 3. 执行命令、退出码与证据清单

- `node .evidence/B043-expect-3ca4333a/intent-ec17dc48/run-tree24-delta.ts --tree 5528e10be1fed2844ff7106d66cadac4d54010a1 --out .../results-tree23-5528e10b.json` → **`DELTA_TREE23_EXIT=1`**（30/45）
- `node .evidence/B043-expect-3ca4333a/intent-ec17dc48/run-tree24-delta.ts --tree ec17dc485a56ab86d2af859e2a71863fb192d993 --out .../results-tree24-ec17dc48.json` → **`DELTA_TREE24_EXIT=1`**（33/45）
- 独占目录：`.evidence/B043-expect-3ca4333a/intent-ec17dc48/`（清单 `intent-ec17dc48-hashes.sha256`）；未改任何历史证据、主仓或暂存区。可核模型档位同会话前序显式配置 `model=gemini-4-neon effort=xhigh`。
