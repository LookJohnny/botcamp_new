# B04.3 第四轮原样合并树 `1921e4d0` 独立核账复验报告

- **任务与派工**：`task-redacted` / `ctx-redacted` / worker `orca_session_id:ref-redacted`（单兵复验，无子代理或新增写入者）
- **配置模型与推理档依据**：`Configured model=gemini-4-neon effort=xhigh`（本机终端无供应商后台推理档查询接口，按派工实配置如实报告）
- **受测精确合并树（原样干净导出，未打补丁、未改代码）**：`1921e4d0b1dea46073bcf82791e8f6e00a3329e8`（父版 `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15`，父树 `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`）
- **独占新子目录**：`.evidence/B043-R4-audit/merge-1921e4d0/`（前序 `.evidence/B043-R4-audit/` 全部原版首败与补丁证据原样保留未动）

---

## 1. 治理、裁定与合并清单核对（01-manifest-check.log（本地附件），退出码 `0`）

- **治理与裁定 SHA-256**：
  - `AGENTS.md`：`5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d`
  - `team/Dev.md`：`031106185d0791e3d0bc41c01d62c7f1871ef600d210a0ac37b3d06a2874c8b2`
  - `team/当前任务.md`：`84966701a05d2a7f94f1be9d45b003cb0738c293e2610649f25a550190a772fb`（已复核查重记录：独立事实核账仅校验确定性事实，零语义判断器）
  - `B04.3-R3-联合复审与第四轮退修.md`：`cd4b0fb0c39e530506919eab15e644cbd31b0893bb4c392a20df0faf01016c7a`
  - `B04.3-R4-改写失效与重新预览.md`：`d25c0e81f1f8e74ce8626796b3cd50d7a33a55b9c629cd2c34aac7a883a98345`
- **合并树清单核对**：
  - `.evidence/B043-R4-integration/merge-854058e6/source.sha256`：6/6 OK（`tree`、`changes`、`manifest`、`increment`、`changes.patch`、`increment.patch`）
  - `manifest` SHA-256：`bd1dc25e739c00eaac5c720d979939ace47179ca71b8bb74ac0171388a5c7633`，与 `git ls-tree -r 1921e4d0b1dea46073bcf82791e8f6e00a3329e8` 逐字一致，共 `140` 件 `100644 blob`
  - 相对父版 `bb0c52de`（`d8bdefbe`）`changes`：精确 15 项（14 修改 + 1 新增 `tests/network-renew.test.ts`）
  - 相对 `3cac285f` `increment`：精确 3 项（`README.md`、`tests/b043-audit.ts`、`tests/b043-audit-semantics.test.ts`）
- **本组两份成品与 `2c9e209f` 补丁结果核对**：
  - `1921e4d0:tests/b043-audit.ts` SHA-256 = `8ba3931a2498f39372ffe263dc72486ade51f9c6e7fab55e6f078bf850ddcc53`（与 `2c9e209f` 补丁产物逐字节一致；零 `src/`/`packages/` 导入）
  - `1921e4d0:tests/b043-audit-semantics.test.ts` SHA-256 = `ef8e0c37d2eb62928a60ba97bd9648dcc07eef8f3b3a1f2e9fc2b1127b16a867`（与 `2c9e209f` 补丁产物逐字节一致）
  - `1921e4d0:README.md` 已准确同步四模式 CLI/API 入口对照表（单库、`--history-only`、默认严格增量、独立账本）、`--history-only` 误用 `witness_invalid` 边界及 `{"moved":...}` / `{"switched":...}` 客户端见证行格式，与 `tests/b043-audit.ts` 行为完全一致。

---

## 2. 命令退出码、测试成绩与业务/调用增量

| 步骤与命令（均在原样干净导出上直接运行，零补丁） | 退出码 | 结果摘要与证据文件 |
| --- | --- | --- |
| 1. 清单、哈希、零导入与 README 契约核对 | `0` | 140/140 blob 一致，source.sha256 6/6 OK，两文件与 `2c9e209f` 逐字节一致；01-manifest-check.log（本地附件） |
| 2. `npx tsc --noEmit` + 12 套内建测试（`b043-audit-semantics`、`b043-audit-r2`、`b043-extra-audit`、`b043-extra`、`b043-recovery`、`b043-success`、`b043-job-ledger`、`b043-questions-r2`、`b043-evidence`、`network-supersede`、`network-approval`、`network-renew`） | `0` | `tsc` 0 错误；**357/357 全绿（0 失败）**，其中 `b043-audit-semantics.test.ts` 23/23 全绿（含 R3-04a–d、OBS-05 四模式+非连续 rowid、R3-03 P1 与 Y11/Y12 回归）；02-tsc-and-12-suites.log（本地附件） |
| 3. 原样 `1921e4d0` 实服 R3-04a–d + OBS-05（23 条对照，含禁网 `sandbox-exec` 进程替身） | `0` | **ALL_22_POST_FIX_ASSERTIONS_PASSED**：15/15 R3-04 单库漏放全转 `1 (audit_conflict)`；R3-04a-3 单快照边界单库 `0`、基线 `1`；OBS-05 F-02（含移出再移回）与 F-03（含本人与受托换助手）在单库/`--history-only` 通过、严格增量/未见证账本严格拒绝 `1`、零新许可显式见证账本通过 `0`（新增 6 条未见证 `approvals` 的受托分支仍拒 `1`）、同代静默换助手及移动同时篡改笔记均拒 `1`，全部 CLI 与 API 100% 一致；03-live-r304-obs05.log（本地附件） / .json（本地附件） |
| 4. 原样 `1921e4d0` 实服 R3-03 P1（在途停用/就绪停用/受托已批停用/先取消/先拒绝/先取代/先交付 + 冷重启 + 9 项反例） | `0` | **ALL_VERBATIM_1921E4D0_P1_ASSERTIONS_PASSED**：4/4 真实停用作废行（`expires=9007199254740989`）精确识别为 `consent_revoked`；先取消/先拒绝保留 `9007199254740991`（`post_preview`、`422 clarify`/`cancelled`，不回填旧 `MAX`）；先取代保留负时间戳；先交付按现权重放；冷重启一致；`agent_approvals.expires` 原期限未变；**9/9 反例（含未知哨兵 `MAX-3 = 9007199254740988`、`MAX-2` 写到 `replace`/活动 `pending`/覆盖 `denied`/污染 `agent_approvals.expires`/与 `call=ready` 或已交付并存、双向翻转 `post_preview <-> consent_revoked`）全拒 `1 (audit_conflict)`**，CLI/API 100% 一致；04-live-p1.log（本地附件） / .json（本地附件） |

**业务与进程调用增量（实测记录）**：
- `03-live-r304-obs05` 站点 1（种子 → 净态全链路）：禁网替身进程调用 `+5`；表增量 `tasks:+2, versions:+4, files:+4, messages:+15, receipts:+9, progress:+5, draft_actions:+4, reviews:+2, grants:+3, approvals:+3, agent_grants:+1, agent_calls:+5`。
- `03-live-r304-obs05` 站点 2（合法 `message.move`）：进程调用 `+0`（全流程累计 `1`）；表增量 `receipts:+1, progress:+2`。
- `03-live-r304-obs05` 站点 2（受托复核 → `assistant.switch` → 受托复核）：进程调用 `+2`（全流程累计 `3`）；表增量 `messages:+4, receipts:+2, reviews:+2, assistants:+1, grants:+6, approvals:+6, agent_grants:+2, agent_calls:+2`。
- `04-live-p1`（7 任务 8 路改写实服含在途停用与冷重启）：禁网替身进程调用 `8` 次；仅 `k-p1-deliv-first` 产生 1 笔交付，其余 7 笔零交付。

---

## 3. 三阶段结果清晰区分与 X/Y 关联（QA 栏留空）

| 阶段 / 树 | R3-04a–d（15 项漏放） | OBS-05（F-02 / F-03） | R3-03 P1（`MAX-2` 与 `MAX-3` 哨兵带） | 12 套件 | QA 栏 |
| --- | --- | --- | --- | --- | --- |
| 前版父树 `bb0c52de`/`d8bdefbe`（原版封存 `first-failure-repro.json`） | 15/15 单库漏放 `0` | 历史基线误报 `1`（`messages`/`assistants`/`L166`/`L198`） | 无 P1（另见 `unmodified-1aab773f-p1.json` 误归 `legacy` 且 6/8 反例漏放） | — | |
| 隔离补丁 `2c9e209f` 叠加于 `d8bdefbe` / `1aab773f` / `3cac285f` | 15/15 转 `1 (audit_conflict)` | 4 模式全通、严格增量未放宽 | 4/4 `consent_revoked` + 9/9 反例全拒 | 357/357 全绿 | |
| **本次原样合并树 `1921e4d0`（零补丁、零改动直接实跑）** | **15/15 `1 (audit_conflict)` + 边界分列** | **4 模式 CLI/API 全通、严格增量与反例全拒** | **4/4 `consent_revoked` + 9/9 反例全拒 + 旧 `MAX`/Y11/Y12 不退化** | **357/357 全绿** | |

- **X/Y 关联**：覆盖本组 B043 职责内的 X05/X10–X12/X14/X18/X19、Y01–Y13（特别核验 Y11 `agent_calls.expires` 与 `-1` 取代不受 P1 污染、Y12 `P1->P2` 重签及取消/取代、`agent_approvals` 18 元组重签隔离、会话注销留行）及 R3-04a–d、OBS-05、R3-03 P1；**QA 栏留空**。
- **单列已中止项（未重启、未代作）**：`N9 Spec` 审查，以及平台已停的材料读取与分代核账任务 `ctx-redacted`（`b042-audit.ts`、`b03-audit.ts`）。
- **未测范围**：未运行浏览器双屏界面、真实本地 Claude CLI 认证/外网推理/付费、正式并发压测及 QA 独立盲题。

---

## 4. 进程、监听、导出清理与停写记录

- **临时导出清理**：唯一干净导出 `$TMPDIR/b043-r4-verbatim-1921e4d0.*` 已使用 `chmod -R u+w && rm -r` 彻底删除，核验 `$TMPDIR/b043-r4-*` 零残留（`ZERO_TMP_B043_R4_EXPORTS`）。
- **测试服务、pnpm 包装进程及监听清理**：本轮 4 个临时 `pnpm start` 服务端口（`60239`、`60246`、`60263`、`60268`）均已优雅 `SIGTERM` 停止且 `lsof` 核验 `portReleased: true`；`ps` 核验本组子进程、替身进程与 pnpm 包装进程归零（`ZERO_OWN_SERVER_OR_PNPM_PROCESSES`）。
- **主仓与停写**：未对主仓、暂存、治理、他人材料或既有证据作任何写操作（主目录当前 15 项未提交变更系集成人合并 `1921e4d0` 所留，本组未修改）；本子目录全部文件摘要见 SHA256SUMS（本地附件），现已停写。
