# B04.3 · 第二十七树 `3b01d918` 封存确认组定向复验报告

- **受测精确树**：第二十七树 `3b01d9180194b04e5dcfc8c5530cdd6585389d38`（117 文件，父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，三份审计文件 `tests/b043-audit*.ts` 仍与第二十二树 `556ddb44` 一致；干净隔离导出，不叠加在途审计补丁，未重复未改的改稿组或全量历史矩阵）。
- **复用测前封存先验**：原样复用 `.evidence/B043-expect-3ca4333a/confirm-action-05389b7e/sealed-confirm-action-expectations.json`（`chmod 444`，SHA-256 `4b2178f0b1c000ddf59284f237b0d2e35924e7b9bf5892ed5920d4f9e3d4a886` 未改）与 `run-confirm-action-blackbox.ts`，实跑 35 组（选句 & 整稿 × 三端）= **169 次** + `CL01` 零改稿写入与显式改稿确认对照 = **3 次**（共 **172 次**，三端 HTTP === CLI === MCP 100% 一致）。

---

## 1. 分列裁决：产品业务实测 vs 原静态匹配器口径 vs 随树旧审计

| 分类 | 第二十二树 `05389b7e` | 第二十三树 `5528e10b` | 第二十七树 `3b01d918` | 说明 |
| --- | --- | --- | --- | --- |
| **`CA15`（`需要确认这句话吗？`）** | FAIL（误报对象不符，旧审计 `exit 0`） | FAIL（误报对象不符，旧审计 `exit 0`） | **PASS（已修复！）** | 实测 `200 unverified`，答复 `"未核实。没有明确询问原句是否属实。请说明要核对的事实或是否已上线。"`（精确 `action_question`）；随树旧审计 `exit 1`（`line 137 audit_conflict`） |
| **`CE02`（`请核实这句话是否属实，若不实请更正错别字`）** | FAIL 0/6（误受理落库） | PASS 6/6 | **PASS 6/6** | 选句 & 整稿 × 三端均 `422 clarify`、零复核零改稿写入；随树旧审计 `exit 0` |
| **原静态匹配器口径差（`CA07`×6、`CA08`×2）** | 产品业务正确（脚本口径标红） | 产品业务正确（脚本口径标红） | **产品业务 100% 正确（保留原封存先验未改）** | `CA07`（空资料）实答 `"未核实。没有指定本地资料。没有找到与原句对应的“验证通过”记录。"`（旧 `forbidden` 词 `"验证通过"` 误击中否定短语）；`CA08`（冲突资料）实返 `outcome: "conflict"` 及 `"未核实。所选资料中同时有“验证通过”和“验证未通过”，记录相互矛盾。"`（旧先验预设 `unverified`） |
| **产品业务实测总计（扣除静态口径）** | 162 / 169 + `CL01` 3/3 | 168 / 169 + `CL01` 3/3 | **169 / 169 + `CL01` 3/3（100% PASS，0 产品缺陷）** | 原样未改脚本退出码 `CONFIRM_ACTION_TREE27_EXIT=1`（原始计数 `161 / 169` + `CL01` `3 / 3`，8 次全为上述 `CA07`/`CA08` 静态口径） |
| **随树 `556ddb44` 旧审计单独记账** | `69/169` `exit 0`、`100/169` + `CL01` `exit 1` | `69/169` `exit 0`、`100/169` + `CL01` `exit 1` | **`68/169` `exit 0`、`101/169` + `CL01` `exit 1`** | `CA15` 产品修为 `action_question` 后，旧审计按预期新增 1 笔 `line 137 (audit_conflict)` 拒绝（`PROD_PASS__AUDIT_FAIL_STALE_AUDIT` 从 92 升至 93，另含 `CA07`/`CA08` 8 笔共 101 笔，全部属未适配 `msg-redacted` 的旧审计差异） |

---

## 2. 执行命令、退出码与证据清单

- **一键复跑命令**：
  ```sh
  source $BOTCAMP_ENV && cd ../../../.. && \
  node .evidence/B043-expect-3ca4333a/confirm-action-05389b7e/run-confirm-action-blackbox.ts \
    --tree 3b01d9180194b04e5dcfc8c5530cdd6585389d38 \
    --out .evidence/B043-expect-3ca4333a/confirm-action-3b01d918/results-tree27-3b01d918.json
  ```
  退出码：**`1`**（原始 161/169 + CL01 3/3；仅余 `CA07`×6 与 `CA08`×2 测前静态匹配器口径差，真实产品缺陷已清零为 **0**）。
- **独占证据目录**：`.evidence/B043-expect-3ca4333a/confirm-action-3b01d918/`（`results-tree27-3b01d918.json`、`CONFIRM-ACTION-TREE27-REPORT.md`、`confirm-action-3b01d918-hashes.sha256`）。未改旧先验、主仓或暂存区。可核模型档位同会话前序显式配置 `model=gemini-4-neon effort=xhigh`。
