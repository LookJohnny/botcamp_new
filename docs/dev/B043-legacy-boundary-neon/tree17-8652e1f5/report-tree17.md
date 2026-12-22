# B04.3 第十七树（`8652e1f5`）C3c 查询期到期返回空串/原文/合法结果局部复验报告

## 1. 复验范围、基线核实与模型档可证程度

- **交接与裁定依据**：`msg-redacted`（第十七树 `8652e1f539de6fcba310c39f7a8b3c351b9940de` 局部复验，115 文件，较第十六树 `9a8a7278` 仅变 `src/revision.ts` 与 `tests/b043-recovery-upgrade.ts`，`+25/-7`，旧库迁移、复核产品与 `f13fd9e7` 独立审计三文件均未变）及 Lead 裁定 `msg-redacted`。
- **模型配置与可证程度**：派工会话配置明确声明 **`Configured model=gemini-4-neon effort=xhigh`**（**Gemini Neon XHigh**）；本机 Mac mini shell 无独立上游遥测接口可做二次反查，已如实注明、不做猜测。
- **隔离与非强制清理约束**：
  - 完整保留第十六树 `tree16-9a8a7278/` 及所有更早先验、日志、主仓 `HEAD 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0` 与 `42` 暂存文件零改动；
  - 所有新产出独占写入 `.evidence/B043-legacy-boundary-neon/tree17-8652e1f5/`，仅对自有 `mktemp -d` 目录使用普通 `rm -r` 清理（**无强制清理动作**）；
  - 实跑前先封存期望：`sealed-tree17-c3c-mid-expiry.json`（SHA-256 `250e3e8a4625b03f12e34b6097bfb1825f943fdd45a191b9644902d351caff68`，校验 `OK`）。

---

## 2. 执行命令、退出码与先红后绿总览

| 序号 | 目标树 | 命令（均先 `source $BOTCAMP_ENV && cd ../../../..`） | 退出码 | 结果摘要 | 脱敏证据 |
| --- | --- | --- | --- | --- | --- |
| 1 | **第十六树 `9a8a7278` 红例基线** | `bash .evidence/B043-legacy-boundary-neon/tree17-8652e1f5/run-tree17.sh 9a8a7278a9d6f45e18711897eee164c650307b3e tree16-red` | **`1`**（预期红例） | 查询期到期矩阵：**`3 / 5 PASS, 2 / 5 FAIL`**（`A-emptyString`、`A-sameExcerpt` 精准报红，`A-validResult`、`B`、`C` 绿）；复用 `C3c/C6`：**`2 / 2 PASS`** | `logs/tree16-red-mid-expiry.{log,json}`<br>`logs/tree16-red-reused-c3c-c6.{log,json}` |
| 2 | **第十七树 `8652e1f5` 复验** | `bash .evidence/B043-legacy-boundary-neon/tree17-8652e1f5/run-tree17.sh 8652e1f539de6fcba310c39f7a8b3c351b9940de tree17-green` | **`0`** | 查询期到期矩阵：**`5 / 5 PASS`**（2.37s）；复用 `C3c/C6`：**`2 / 2 PASS`**（0.43s）——**`7 / 7` 全绿！** | `logs/tree17-green-mid-expiry.{log,json}`<br>`logs/tree17-green-reused-c3c-c6.{log,json}` |

---

## 3. 逐项实测对照（第十六树红例 vs 第十七树转绿）

基准场景：单段 `session_digest` 旧空留位（`value_digest=''`），查询开始时有效（`expires = now + 120ms`），`lookup(callId)` 等待 `240ms` 使留位在查询期间过期；对照组 B 保持有效（`expires = now + 300_000ms`），对照组 C 无歧义 `old-b`。

| 场景与返回类型 | 第十六树 `9a8a7278` 实测（用户状态与表变化） | 第十七树 `8652e1f5` 实测（用户状态与表变化） | 调用计数、冷开重启与交付 |
| --- | --- | --- | --- |
| **A1 · 期间到期 + 歧义 B + 返回空串 `""`** | **RED**：返 `422 clarify`，`dbByteIdentical=false`，**抢先改写 `revision_jobs.state='failed'`**（冷开后仍为 `failed`） | **GREEN**：返 **`409 stale`（HTTP `Uncertain Preview`）**，**全表哈希逐字节不变**（`job.state` 保持 `'unknown'`、未续期、`expires` 未改、`value_digest=''`、单段未改、旧 B 未改） | `gen=0, look=1`；冷开后 `job.state` 仍 `'unknown'`，`coldGen=0, coldLook=0`；新键 C 预览确认交付 **V2** 并重放 `replayed=true`，单点审计 `exit 0` |
| **A2 · 期间到期 + 歧义 B + 返回相同原文** | **RED**：返 `200 readonly`，`dbByteIdentical=false`，**抢先改写 `job.state='failed'` 且 `plan.expires=0`** | **GREEN**：返 **`409 stale`（HTTP `Uncertain Preview`）**，**全表哈希逐字节不变**（`job.state` 保持 `'unknown'`、`plan.expires` 原值未置 `0` 未续期、旧 B 未改） | `gen=0, look=1`；冷开后 `job.state` 仍 `'unknown'`；新键 C 预览确认交付 **V2** 并重放 `replayed=true`，单点审计 `exit 0` |
| **A3 · 期间到期 + 歧义 B + 返回合法结果** | GREEN：返 `409 stale`（`Uncertain Preview`），全表零写入 | **GREEN**：返 **`409 stale`（HTTP `Uncertain Preview`）**，全表哈希逐字节不变（`job.state='unknown'`, `replacement=NULL`, 未续期） | `gen=0, look=1`；冷开后新键 C 交付 **V2** 并重放 `replayed=true`，单点审计 `exit 0` |
| **B · 对照：尚有效 + 歧义 B（三类返回）** | PASS：`422 clarify` / `200 readonly (expires=0)` / `200 preview` → 冷开 V2 重放 | **PASS**：`422 clarify (failed)` / `200 readonly (failed, expires=0)` / `200 preview` → 冷开 V2 重放（均 `gen=0, look=1`，旧 B 不变，审计 `exit 0`） | 正常路径无回归 |
| **C · 对照：期间到期但无歧义 B（三类返回）** | PASS：`422 clarify` / `200 readonly (expires=0)` / `200 preview (合法续期)` → 冷开 V2 重放 | **PASS**：`422 clarify (failed)` / `200 readonly (failed, expires=0)` / `200 preview (合法续期)` → 冷开 V2 重放（均 `gen=0, look=1`，审计 `exit 0`） | 普通无 B 路径无回归 |
| **复用原 `C3c` & `C6`** | PASS（`2 / 2`） | **PASS（`2 / 2`）**：过期旧空留位 `unknown`/`ready` 均 `409 Uncertain Preview`（`look=0`），首次签发后 C 取代时 `confirm`/`retry`/`status` 全 `409 stale`，审计 `exit 0` | 零回归 |

---

## 4. 复跑入口、未测项与清理核验

- **一键复跑入口（无强制清理）**：
  `bash .evidence/B043-legacy-boundary-neon/tree17-8652e1f5/run-tree17.sh 8652e1f539de6fcba310c39f7a8b3c351b9940de tree17-green`
- **未测项与已知待合并项**：
  1. 独立审计三文件在第十七树仍为 `f13fd9e7`（如第十六树 `T16-05` 所证，跨首签前后的两点增量审计待独立审计增量合并后复核）；
  2. 按交接不重复无关全量测试，未测 4/5 旧内置替换复算、原第 17 题、双屏 Chrome 与 QA 压测。
- **清理与完好性**：自有临时目录（`tmp-t17-*`）已随普通 `rm -r` 正常清理，无残留临时目录或后台进程；脱敏检查通过；全部 8 份封存先验 SHA-256 校验 `OK`；第十六树及更早所有证据、主仓 `HEAD 4a2460d3` 与 `42` 暂存零改动。
