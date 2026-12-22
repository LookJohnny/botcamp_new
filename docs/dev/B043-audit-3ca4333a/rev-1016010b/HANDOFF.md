# B04.3 合并树 `1016010b` 独立审计增量修订交接文档

- **角色与实际模型档位**：Dev 独立审计唯一修订者 · Gemini Neon XHigh（运行时配置 `model=gemini-4-neon effort=xhigh`）
- **关联任务与补证消息**：`task-redacted` / `ctx-redacted`、`msg-redacted`（预览/作业计数）、`msg-redacted`（U23 纯标点事实与 U33/U44a/U44b/U45a 回归）、`msg-redacted`（`4642221b` U23 实测）、`msg-redacted`（否定谓词 vs 明确引用主语）
- **基线与隔离边界**：
  - 唯一项目根：`../../../..`
  - 增量基线树：`1016010b4ed9576b6da5d50c78851a8e034d8c29`（通过 `git archive` 导出至 `.evidence/B043-audit-3ca4333a/rev-1016010b/work/`）
  - 补充验证产品树：`4642221b61414a96c41fd4a8a062c6cf78f40950`（仅用临时目录 `git archive` 导出验真并已清理）
  - 原 `.evidence/B043-audit-3ca4333a/` 旧补丁与旧证据原样保留未动；主工作区、Git 索引、产品源码与未公开封存新题零触碰。
- **独立性声明**：3 个补丁文件零 `src/`/`packages/` 导入（`grep` 实核），先独立写定并封存先验预期 SHA-256 后再比对公开日志。

---

## 1. 相对 `1016010b` 的精确增量补丁与文件清单

- **增量补丁路径**：`.evidence/B043-audit-3ca4333a/rev-1016010b/audit-inc-1016010b.patch`
  - SHA-256：`4fa2f97611ba69a7bc373b4245192e1d504b309107dccee79095fed749bf8ea4`
  - 已在全新 `git archive 1016010b` 与全新 `git archive 4642221b` 导出上实测 `git apply --check`、`git apply` 与 `tsc --noEmit` 全部退出 `0`。

| 文件（增量补丁仅含此 3 项） | 修订要点 | SHA-256（应用后） |
| --- | --- | --- |
| `tests/b043-audit.ts` | ① `previewState` 关联 `revision_jobs` 与 `receipts(operation='revise')` 独立精确区分 `pending`/`generating`/`unknown`/`unchanged`/`failed`/`cancelled`/`superseded` 并拦截非法状态组合；② `jobLedger` 补齐空摘要分支校验；③ CLI 主入口 `isMain()` 改用 `realpathSync` 修复 macOS 符号链接路径静默空跑 | `b3d0687da902c69ee4b515e96ab17c8435a6f39fe329333f48be21296a8f0841` |
| `tests/b043-audit-semantics.ts` | ① 措辞属性词（`措辞/用词/表达/表述/写法/语气`，含可选 `的`）接入封闭措辞谓词（修 DW3e/DW4）；② `parseOpinion` 复用 `nonThinkLeadEnds`（含查证动词 + 完整 `一\s*下` / 守卫裸 `下`，修 110 组网格）；③ `parseFactOrRelease` 要求 `HAS_LEXICAL_RE = /[\p{L}\p{N}]/u`（修 U23 纯标点误报支持，保留纯标点措辞可评价）；④ `matchBareClaim` 拦截以中文否定语素结尾（`/(?:不|不再|没|没有|未|未曾|非|无)$/u`）的无引号裸主语（修 `没有`/`尚未`/`仍未`/`并不` 等，防 `还没有` 倒退，保留引号主语正例）；⑤ 首字索引表加速 `O(n)` 线性扫描 | `1aca586422e68337cc62d20f4b754f4e68616571777ef796e33be7d025403940` |
| `tests/b043-audit-semantics.test.ts` | 新增第一组（DW3e/DW4 及换主语/范围/残缺反例）、第二组（查证动词+措辞及裸 `下` 时间反例）、U23 纯标点事实拒判与支持植错、U33/U44a/U44b/U45a 回归、否定谓词 vs 引号主语正反例与支持植错、7 类预览/作业状态计数与 7 类隔离植错、8 类 8,000 字符长输入性能门禁 | `2ad4d6481304f681e5c85daaed5d0a219812425d4cb2b0d01a50d3899f4f6452` |

---

## 2. 先验预期封存记录

- `rev-1016010b/prior-expectations.md`：`3114e648713b217d64efe1956f2b0e9c096cd94acbaf5b8b08ad30e8a5bf5623`（UTC `2026-12-22T02:23:38Z`）
- `rev-1016010b/prior-expectations.json`：`a7044e59228662caf2cb065f79e70c00dd52847c10d1aab242ad1aef4966be28`（UTC `2026-12-22T02:23:38Z`）
- `rev-1016010b/prior-negation-expectations.json`：`91c7ab80bebd022965ef56247958adfbdd222e0b5257c420abc512cd4d090b8d`（UTC `2026-12-22T02:31:26Z`）

---

## 3. 修前红例 vs 修后绿证（命令、退出码与实际计数）

### 3.1 第一组（DW3e/DW4）与第二组（110 组网格）
| 验证项 | 修前（未改 `1016010b`） | 修后（新增量审计） | 证据文件 |
| --- | --- | --- | --- |
| 17 条先验预期（含反例） | 退出 `1`（6/17 失败：G1 3 条 + G2 3 条全误判 `uncertain`） | 退出 `0`（**17/17 通过**） | `logs/red-1016010b.json` → `logs/green-1016010b.json` |
| 第一组三端（HTTP/CLI/MCP × sel/whole × 重放 + 冷开双 PID） | `auditExit=1`（`line 96`，21 笔写入，DW3e/DW4 失败） | `auditExit=0`（21 笔写入全通过，DW3/DW3b/DW3d 保持 `uncertain`） | `logs/red-1016010b.json` → `logs/green-1016010b.json` |
| 第二组代表三端 + 110 组 HTTP 网格（11 原句 × 5 资料 × 2 问法） | `answerDiff=110/110`，`auditExit=1`（`line 96`） | **`answerDiff=0/110`**，`auditExit=0` | `logs/red-1016010b.json` → `logs/green-1016010b.json` |

### 3.2 预览与作业状态计数（`msg-redacted`）
| 场景 | 修前 `audit().previews` | 修后 `audit().previews` | 证据文件 |
| --- | --- | --- | --- |
| `ledger-status.mjs`（取代 + 未变化） | 退出 `1`（取代误报 `cancelled=1`；未变化误报 `generating=1`） | 退出 **`0`**（取代：`pending=1, cancelled=0, superseded=1`；未变化：`generating=0, unchanged=1, failed=0`） | `logs/green-ledger-status.log` |
| 显式取消 C0 → A 被 B 取代 → 取消 B → 冷开（双 PID 57041→57042） | A 混入 `cancelled`，取消 B 后 `cancelled=2` 无法区分 | 取代后：`pending=1, cancelled=1, superseded=1`；取消 B 并冷开后：C0/B 保持 `cancelled`、A 保持 `stale` 不复活，`pending=0, cancelled=2, superseded=1`，独立 CLI 退出 **`0`** | `logs/green-previews-cold.json` |
| 真正生成中（`processing`） / 结果未知（`unknown`） / 空输出失败（`clarify`） / 显式取消 A 再建 B | 空输出失败与 `unknown` 均混计 `generating=1` | 生成中：`generating=1`；未知：`unknown=1, generating=0`；空输出失败：`failed=1, generating=0, unchanged=0`；取消 A 再建 B：`pending=1, cancelled=1, superseded=0` | `logs/red-preview-facts*.json` → `logs/green-preview-facts*.json` |
| 真实父版旧库（schema 7 合法/历史错账） + 7 类预览/作业植错 | — | 合法旧库退出 `0`（7 项预览计数全 `0`），历史错账退出 `1`（`line 95`）；7/7 预览/作业隔离植错全部退出 **`1`** | `logs/green-previews-cold.json`、`logs/green-semantics-test.log` |

### 3.3 U23 纯标点事实误判 & U33/U44a/U44b/U45a 回归 & `4642221b` 实测（`msg-redacted`、`msg-redacted`）
| 验证项 | 修前 | 修后 | 证据文件 |
| --- | --- | --- | --- |
| `repro-5-remaining-failures.ts` @ `1016010b` | U23 双侧误报 `supported`（`auditExitCode=0`）；U33/U44a/U44b/U45a 审计正确拦截（`auditExitCode=1`） | **U23 审计精准拦截 `auditExitCode=1`（`line 95`）**；U33/U44a/U44b/U45a 保持正确拦截（不迎合 `1016010b` 产品缺陷） | `logs/red-repro5.json` → `logs/green-repro5.json` |
| `repro-5-remaining-failures.ts` @ 打补丁后 `4642221b` | — | **7/7 全绿，退出 `0`**（含 U23、U33、U44a sel/whole、U44b sel/whole、U45a） | `logs/verify-4642221b.json` |
| `4642221b` 真实 HTTP 新写 U23 + 措辞正例 + U23 篡改 `supported` 植错 | — | 原库 8 条（含 `——`/`？！` 事实拒判、`。`/`收集用户意见`/`——` 措辞、`G2`、`「还没有」上线了吗？`）独立 CLI 退出 **`0`**；隔离副本篡改 U23 为 `supported` 退出 **`1`**（`line 95`） | `logs/verify-4642221b.json` |

### 3.4 否定谓词 vs 明确引用主语（`msg-redacted`）
| 用例 | 独立先验预期 | 修前审计 | 修后审计 | `4642221b` 真实 HTTP 对照 |
| --- | --- | --- | --- | --- |
| ① `没有` / `没有上线吗？` / `上线记录：没有` | `unverified(uncertain)` | **误报 `supported`（红）** | **`unverified(uncertain)`（绿）** | `4642221b` 产品仍写 `supported`，新审计退出 **`1`**（`line 95`） |
| ② `尚未` / `这个功能尚未发布吗？` / `上线记录：尚未` | `unverified(uncertain)` | **误报 `supported`（红）** | **`unverified(uncertain)`（绿）** | `4642221b` 产品仍写 `supported`，新审计退出 **`1`**（`line 95`） |
| ③ `还没有` / `这句话还没有上线吗？` / `上线记录：还没有` | `unverified(uncertain)` | **原本正确 `uncertain`** | **保持 `uncertain`（无倒退）** | `4642221b` 产品仍写 `supported`，新审计退出 **`1`**（`line 95`） |
| 扩展反例 `仍未`/`并不` | `unverified(uncertain)` | 误报 `supported` | **`unverified(uncertain)`** | 已入单测回归 |
| 明确引号对照 `「还没有」上线了吗？` / `请问，「还没有」这句话属实吗？` / `「尚未」发布了吗？` | `supported` | `supported` | **`supported`** | `4642221b` 实测 `supported` 且审计退出 **`0`** |

### 3.5 全量回归与长输入门禁
- `tsc --noEmit` + 新导出 `1016010b` 打补丁验真：`0`（4/4 套件通过，8 类 8,000 字符输入合计 `15.5 ms`）。
- 全量 16 套 B04.3 无界面回归（`tests/b043-*.test.ts` + `tests/b043-confirm-upgrade.ts`）：见 `logs/all-b043-1016010b-final.log`（378/378 全通过，退出 `0`）。

---

## 4. 诚实局限与待合并提示

1. **预览单快照区分局限**：`revision_previews` 表的 `expires` 本身不入 `receipts` 摘要；在无 `before.json` 基线且较新预览 B 已过期清理或确认删除的孤立历史快照中，审计只能依据已落盘的 `value_digest === null && expires < 0` 识别取代、`expires >= 0` 识别显式取消，无法在无基线时证伪人工将合法取消记录直接篡改为负 `expires`；同理，`builtin` 改写未变化时不落 `revision_previews`/`revision_jobs` 行，单快照仅对落库记录计数。使用 `before.json`（含 `previews.hash`）时，任何事后篡改均可检出。
2. **产品侧待同步项**：在 `4642221b` 上，否定谓词 ① `没有上线吗？`、② `这个功能尚未发布吗？`、③ `这句话还没有上线吗？` 仍由产品侧写出 `supported`（已被新独立审计全部以退出码 `1` 拦截），待主写入成员在产品侧完成同类修复后再联测。
3. **停写与清理**：临时 `/tmp` 目录全部随脚本清理；主工作区与原 `.evidence/B043-audit-3ca4333a/` 旧文件未改动；无残留后台进程或端口；交付后即停写。
