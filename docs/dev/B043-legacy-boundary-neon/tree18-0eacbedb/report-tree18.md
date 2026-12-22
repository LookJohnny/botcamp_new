# B04.3 第十八树（`0eacbedb`，合入 `fbf29931` 增量独立审计）`SKIP_AUDIT=0` 全套黑盒与两点核账复验报告

## 1. 复验范围、基线核实与模型档可证程度

- **任务依据**：`task-redacted` / `ctx-redacted`（`orca_session_id:ref-redacted`），仅验证第十八树 `0eacbedbc7ef30ae682165b937c00ebee226f6cc` 实际成品（不叠加任何补丁），对同树已合入的 `fbf29931` 独立审计开启 `SKIP_AUDIT=0`，完整复跑全部既有套件及新增严格两点核账与故障库非零拒绝校验。
- **配置与实际模型档可证程度**：派工会话配置明确声明 **`Configured model=gemini-4-neon effort=xhigh`**（**Gemini Neon XHigh**）；唯一直接核实依据为 Orca 派工配置元数据，本机 Mac mini shell 无独立上游遥测接口可做二次反查，已如实注明、不做猜测。
- **树号、文件与既有封存先验核实**（先 `source $BOTCAMP_ENV` 再进入 `../../../..`）：
  - 物理路径 `pwd -P`：`../../../..`
  - 主仓 `HEAD`：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（零改动），原 `42` 个暂存文件零改动；
  - 第十八树：`0eacbedbc7ef30ae682165b937c00ebee226f6cc`（`git cat-file -t` = `tree`，`115` 项；较第十七树 `8652e1f5` 仅变更 `README.md` 与 `tests/b043-audit*.ts` 共 4 文件 `+1249/-59`）；
  - 全部 8 份既有封存先验 SHA-256 及本轮新建封存 `sealed-tree18-expectations.json`（SHA-256 `de030769cd20178df884e35b8eebdf5e183d970ff45df336e034bbfff49e43ff`）均校验 **`OK`**；
  - 独占证据目录 `.evidence/B043-legacy-boundary-neon/tree18-0eacbedb/`，统一复跑脚本 `run-tree18-all.sh` 仅对自有 `mktemp -d` 目录使用普通 `rm -r` 正常清理，**未执行任何旧包装脚本的强制清理动作**，所有既有测试源、脚本、失败记录和日志均零改动保留。

---

## 2. 执行命令、退出码与分项分母总览（三类明确区分）

- **统一一键复跑入口**（先 `source $BOTCAMP_ENV && cd ../../../..`）：
  ```sh
  bash .evidence/B043-legacy-boundary-neon/tree18-0eacbedb/run-tree18-all.sh 0eacbedbc7ef30ae682165b937c00ebee226f6cc
  ```
- **统一总退出码**：**`TREE18_ALL_EXIT=0`**（`SUMMARY: LB01_09=0 LB10=0 R1_7=0 T10_OLD=1 C1_7=0 T16=0 T17=0 S18=0`）

### 2.1 一类：原样复跑既有黑盒套件（`SKIP_AUDIT=0`，同树 `fbf29931` 审计）

| 序号 | 既有原样套件 | 退出码 | 分母与通过数 | 关键核验事实 | 证据文件 |
| --- | --- | --- | --- | --- | --- |
| 1 | **`LB-01..LB-09`**（`b043-legacy-boundary.test.ts`，`SKIP_AUDIT=0`） | **`0`** | **`10 / 10 PASS`**（14.38s） | 本人及受托迁入首次绑定、只读不认领、隐私零泄露、双会话及**真双 OS 进程 PID `55222`/`55244` WAL 竞态**、查询途中失权/注销/头版推进、旧拒绝正例（`LB-07`/`LB-08a`）、`LB-08b` 及 `LB-09` 冷开重放全部通过；`LB-01..04` 与 `LB-09` 实际调用 `fbf29931` 审计均 `auditStatus=0` | `logs/tree18-lb01_09.{log,json}` |
| 2 | **`LB-10a..LB-10h`**（`b043-legacy-late-order.test.ts`） | **`0`** | **`8 / 8 PASS`**（2.60s） | 迁入 A 迟到查询、同槽位已受理 B / 受理后取消 B / 仅提前取消 B、独立选区、跨会话防接手、同键异文 `409 conflict`、新键 C 交付全绿 | `logs/tree18-lb10.{log,json}` |
| 3 | **`R1..R7`**（`b043-lb08b-ruling.test.ts`，`msg-redacted`） | **`0`** | **`7 / 7 PASS`**（11.47s） | HTTP / 真实 CLI / stdio MCP 三端严格一致、本人与受托绑定前后分流、缺号/伪号 `422`、非法结构 `400`、`401/403` 先鉴权、头版推进 `409 stale` 与撤权 `403` 分列且撤权优先、零误写、恢复与重放全绿 | `logs/tree18-r1_7.{log,json}` |
| 4 | **`T10-01..T10-04` 历史探针**（`b043-tree10-extra.test.ts`，原断言保留） | `1`（仅旧探针 `T10-02`） | **`3 / 4 PASS, 1 / 4 历史红例`**（2.22s） | `T10-01`（两类取消与冷开表增量）、`T10-03`（双 OS 进程 PID `56097`/`56106` 冷开与重放）、`T10-04`（受托 vs 本人同选区）全绿；**单列保留旧 `T10-02`**（原按第十树预期 `409`，已被 Lead `msg-redacted` 裁定由下表 `C1..C7` 接管） | `logs/tree18-t10_old.{log,json}` |

### 2.2 二类：按 Lead 裁定 `msg-redacted` 及后续回归的严格对照（全部 `exit 0`）

| 序号 | 裁定与专项套件 | 退出码 | 分母与通过数 | 关键核验事实 | 证据文件 |
| --- | --- | --- | --- | --- | --- |
| 5 | **`C1..C7` 裁定 8 组**（`t10-02-ruling-2927de69.test.ts`） | **`0`** | **`8 / 8 PASS`**（3.12s） | 迁移明确未签发 A（本人 & 受托）首次预览/冷开/单次确认/重放、缺行与空值不可证拒认领、有效旧空留位原会话通过与跨会话 `403`、过期 `C3c` 拒续期、四路可证受理 B 返 `409 stale`、已签发旧 A 遇歧义 B 三端 `409 Uncertain Preview` 零回填、`C6` 取代三接口全 `409 stale`、全守卫重验全绿，同树审计全 `exit 0` | `logs/tree18-c1_7.{log,json}` |
| 6 | **`T16-01..T16-05` 五项**（`tree16-extra.test.ts`） | **`0`** | **`5 / 5 PASS`**（1.69s） | **`T16-05` 关键转绿**：`singleSnapshotOk=true` 且 **`twoPointOk=true`**（`twoPointErr=""`，较第十六树 `false` 彻底转绿！）；`T16-01` 过期零续期、`T16-02` 查询期到期不续期、`T16-03` 两段追加保首段且 `status→confirm→retry` 全 `409 stale`、`T16-04` 独立选区与跨会话全绿 | `logs/tree18-t16_extra.{log,json}` |
| 7 | **`T17` 查询期到期三路 + 对照**（`tree17-c3c-mid-expiry.test.ts`） | **`0`** | **`5 / 5 PASS`**（2.68s） | 期间到期遇歧义 B 时返回空串、相同原文、合法结果三路全返 **`409 stale`（`Uncertain Preview`）**、`gen=0, look=1`、全表哈希逐字节不变（未写 `failed`、未置 `expires=0`、未续期）、冷开后新键 C 交付 V2 重放、审计 `exit 0`；尚有效对照 B 与无 B 对照 C 全绿 | `logs/tree18-t17_mid.{log,json}` |
| 8 | **`S18-01..S18-02` 两点核账严格断言**（`tree18-strict-audit.test.ts`） | **`0`** | **`2 / 2 PASS`** | **严格断言 `audit(file, before)` 不抛错且 CLI `exit 0`**：完整串联单段旧空留位首签前后（保留原会话首段）、`C6` 取代先查状态再确认重试全 `409 stale`、过期 `C3c` 与 `T17` 三路、冷开新键 C 交付与重放的两次两点增量核账全绿 | `logs/tree18-s18_audit.{log,json}` |

### 2.3 三类：实际故障库非零拒绝控制（`S18-03`，证实 `fbf29931` 审计严格拒篡改）

| 故障库样本 | 构造篡改 | `fbf29931` 实际结果 | 核验结论 |
| --- | --- | --- | --- |
| **Fault 1 · 会话首段篡改** | 单段空留位在 `before -> after` 间被换为他会话 `tok2` 首段 + 合法 64-hex 选区段 + 真实头版段 | 两点 `audit(file, before)` **抛错拒绝**：`preview session binding changed` | 严格拦截跨会话劫持 |
| **Fault 2 · 旧已签发擅自追加后缀** | 已签发旧单段预览（`value_digest` 非空）在 `before -> after` 间保留原首段并追加合法 64-hex 选区与真实头版段 | 两点 `audit(file, before)` **抛错拒绝**：`preview session binding changed` | 严格落实“旧已签发不补” |
| **Fault 3 · 空摘要与就绪替换文冲突** | 合成对抗库 `value_digest=''` 并存 `revision_jobs.state='ready'` 与非空 `replacement`（同 `T16-01(ready)`） | CLI `tests/b043-audit.ts` 退出码 **`1`**：`B04.3 audit failed at line 748 (audit_conflict)` | 严格拦截空摘要/就绪冲突 |
| **Fault 4 · 篡改迁移来源哈希** | 篡改迁入 v7 作业 `revision_recovery.binding` 摘要 | CLI `tests/b043-audit.ts` 退出码 **`1`**：`B04.3 audit failed at line 851 (audit_conflict)` | 严格拦截来源哈希伪造 |

**全量分母汇总**：共执行 **8 组 50 项测试**——现行有效契约、裁定、两点审计及故障拒绝控制 **46 / 46 全部通过（100%）**，历史探针套件 `T10` **3 / 4 通过**（仅保留已被 `msg-redacted` 替代的旧 `T10-02` 诊断红例 `1` 项，总计 `49 / 50`）。

---

## 3. 误差、未测边界与清理核验

- **偏差与误差**：无任何新产品或审计缺陷。唯一非零退出为单列保留的历史旧探针 `T10-02`（原因已由 Lead `msg-redacted` 裁定并由 `C1..C7` 8/8 全绿覆盖）以及刻意注入的故障库控制组 `S18-03`（预期非零拒绝，全部命中）。
- **未测边界（按分工排除）**：
  1. `tests/b043-audit-semantics.test.ts` 与 `tests/b043-completed-upgrade.ts`（4/5 旧内置替换复算）及原第 17 题（“请复核这句话吗”）由同仓其他专项成员复核，本轮未重复；
  2. 双屏 Chrome UI、全仓构建回归、千并发正式压测与 QA 独立验收（未触碰 QA 题与真实数据）。
- **清理与完好性核验**：所有自有临时目录（`tmp-t18-*`、`tmp-s18-*`）均随普通 `rm -r` 正常清理完毕，无强制清理、无残留临时目录或后台进程；脱敏检查通过；全部 9 份封存先验 SHA-256 均校验 `OK`；主仓 `HEAD 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`、原 `42` 个暂存文件及所有既有脚本/日志零改动。
