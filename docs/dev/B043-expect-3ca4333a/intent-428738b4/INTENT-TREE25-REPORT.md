# B04.3 · 第二十五树 `428738b4` 控件位置与自动记录说明增量复跑报告

- **受测精确树**：第二十五树 `428738b4466f3d018a8e927713ea9f09fd125f4b`（117 文件，父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，较第二十四树 `ec17dc48` 仅变 `README.md`、`packages/contracts/edit.ts`、`tests/b043-intent.test.ts` 及新增 `tests/b043-success.ts`、`tests/b043-success.test.ts`；随树审计仍为 `556ddb44`，干净隔离导出，未重跑无关全量历史矩阵，保留第二十四树原件未动）。
- **复用测前封存先验**：原样复用 `.evidence/B043-expect-3ca4333a/intent-ec17dc48/sealed-tree24-delta-expectations.json`（SHA-256 `a1865416205c629c94f9c375995d833646e97ab76e4882cb24a79339e74dd9b4` 未改）与 `run-tree24-delta.ts`，实跑 14 组 × 3 端 = 42 次 + `L04` × 3 端 = 3 次（共 **45 次**，HTTP / CLI / stdio MCP 三端 100% 一致）。
- **红绿结论与相对第二十四树差异**：
  - **第二十五树 `428738b4`**：**33 / 45**（`DELTA_TREE25_EXIT=1`），**相对第二十四树 `ec17dc48`（33/45）在本组 45 次执行上为 0 差异**！
  - 通过项（33/45）：`D01a`、`D01b`（控件位置与能力说明）、`D01c`、`D01d`（真撤回与混合撤回）、`D02a`、`D02b`（系统自动动作并保存对应记录）、`D04b`、`D04c`（含逗号/选项删除或备选方案）、`D05a`、`D05b`、`D05c`（明确引号原文）三端均 PASS。
  - **仍失败项（12/45，三端一致复现）**：
    1. **`D03a`**（`mode: "replace"`, `改为自动门已检修并保存聊天记录`）→ 仍误生成直接预览 `自动门已检修并保存聊天记录`（预期 `422 clarify`）；
    2. **`D03b`**（`mode: "replace"`, `改成自动售货机补货完成并保存聊天记录`）→ 仍误生成直接预览 `自动售货机补货完成并保存聊天记录`（预期 `422 clarify`）；
    3. **`D04a`**（`mode: "replace"`, `改为系统会自动归档日志并保存对应记录并删除旧记录`）→ 仍误生成直接预览 `系统会自动归档日志并保存对应记录并删除旧记录`（预期 `422 clarify`）；
    4. **`L04`**（三端）：因 `D03a`/`D04a` 在 `mode: "replace"` 下被误受理生成新预览，**导致 `revision_previews` 增量、`revision_jobs` 变更，既存口语预览 A 被挤掉变为 `error: "stale"`，后续 `confirm(keyA)` 失败返回 `stale`**。
- **执行命令、退出码与独占证据**：
  - `node .evidence/B043-expect-3ca4333a/intent-ec17dc48/run-tree24-delta.ts --tree 428738b4466f3d018a8e927713ea9f09fd125f4b --out .evidence/B043-expect-3ca4333a/intent-428738b4/results-tree25-428738b4.json` → **`DELTA_TREE25_EXIT=1`**
  - 独占目录：`.evidence/B043-expect-3ca4333a/intent-428738b4/`（清单 `intent-428738b4-hashes.sha256`）。未改主仓、暂存区或既有封存证据。可核模型档位同会话前序显式配置 `model=gemini-4-neon effort=xhigh`。
