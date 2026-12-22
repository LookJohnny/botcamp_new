# B04.3 第二十二树（`05389b7e`，合入 `556ddb44` 独立审计）`SKIP_AUDIT=0` 全套 8 组 50 项黑盒复验报告

## 1. 复验范围、基线核实与模型档可证程度

- **任务依据**：`task-redacted` / `ctx-redacted`（`orca_session_id:ref-redacted`），仅以第二十二树 `05389b7e629da7e92b81b8ecdc2584591c355d36`（115 项，父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，合入 `556ddb44` 的 `tests/b043-audit.ts` 与 `tests/b043-audit-semantics.test.ts`）实际成品做干净隔离导出验证，不叠补丁，开启同树 `SKIP_AUDIT=0` 完整复跑十八树全部 8 组 50 项。
- **配置与实际模型档可证程度**：派工会话配置明确声明 **`Configured model=gemini-4-neon effort=xhigh`**（**Gemini Neon XHigh**）；唯一直接核实依据为 Orca 派工配置元数据，本机 Mac mini shell 无独立上游遥测接口可做二次反查，已如实注明、不做猜测。
- **树基线与既有先验核实**（先 `source $BOTCAMP_ENV` 再进入 `../../../..`）：
  - 物理路径 `pwd -P`：`../../../..`
  - 主仓 `HEAD`：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（零改动），原 `42` 个暂存文件零改动；
  - 第二十二树：`05389b7e629da7e92b81b8ecdc2584591c355d36`（`git cat-file -t` = `tree`，`115` 项；较第十八树 `0eacbedb` 变动 6 文件 `+504/-48`，含 `tests/b043-audit.ts` 与 `tests/b043-audit-semantics.test.ts`）；
  - 全部 9 份既有封存先验及本轮新建封存 `sealed-tree22-expectations.json`（SHA-256 `d6fefe5e2bb83a7166acdb6384fc3e61c08ada5295c293dd5210ecbac9ceef92`）全部校验 **`OK`**；
  - 独占证据目录 `.evidence/B043-legacy-boundary-neon/tree22-05389b7e/`，统一脚本 `run-tree22-all.sh` 仅对自有 `mktemp -d` 使用普通 `rm -r` 正常清理（**无强制清理**），既有测试脚本与旧证据零改动。

---

## 2. 执行命令、退出码与 8 组 50 项分母总览

- **一键复跑入口**（先 `source $BOTCAMP_ENV && cd ../../../..`）：
  ```sh
  bash .evidence/B043-legacy-boundary-neon/tree22-05389b7e/run-tree22-all.sh 05389b7e629da7e92b81b8ecdc2584591c355d36
  ```
- **统一总退出码**：**`TREE22_ALL_EXIT=0`**（`SUMMARY: LB01_09=0 LB10=0 R1_7=0 T10_OLD=1 C1_7=0 T16=0 T17=0 S18=0`，总耗时 58s）

| 序号 | 套件（原样运行，`SKIP_AUDIT=0`） | 退出码 | 分母与通过数 | 第二十二树关键实测事实 | 脱敏证据 |
| --- | --- | --- | --- | --- | --- |
| 1 | **`LB-01..LB-09`**（`b043-legacy-boundary.test.ts`） | **`0`** | **`10 / 10 PASS`**（22.42s） | 本人及受托首次绑定、只读不认领、隐私零泄露、双会话与**真双 OS 进程 PID `99122`/`99155` WAL 争用**（`dualGenerateCalls=0, dualLookupCalls=2`）、查询中失权/注销/头版推进、旧拒绝正例（`LB-07`/`LB-08a`）、`LB-08b`、热/冷重放（`LB-09`）全通过；`LB-01..04` 与 `LB-09` 同树 `556ddb44` 审计全 `auditStatus=0` | `logs/tree22-lb01_09.{log,json}` |
| 2 | **`LB-10a..LB-10h`**（`b043-legacy-late-order.test.ts`） | **`0`** | **`8 / 8 PASS`**（1.58s） | 迁入 A 迟到查询、同槽位受理 B / 受理后取消 B / 提前取消 B、独立选区、跨会话防接手、同键异文 `409 conflict`、新键 C 交付全绿 | `logs/tree22-lb10.{log,json}` |
| 3 | **`R1..R7`**（`b043-lb08b-ruling.test.ts`） | **`0`** | **`7 / 7 PASS`**（12.41s） | HTTP / 真实 CLI / stdio MCP 三端严格一致、本人与受托绑定前后分流、缺号与伪号 `422`、非法结构 `400`、`401/403` 先鉴权、头版推进 `409 stale` 与撤权 `403` 分列且撤权优先、零误写、恢复与重放全绿 | `logs/tree22-r1_7.{log,json}` |
| 4 | **`T10-01..T10-04` 历史探针**（`b043-tree10-extra.test.ts`） | `1`（仅旧 `T10-02`） | **`3 / 4 PASS, 1 历史红例`**（3.34s） | `T10-01`（两类取消冷开表增量）、`T10-03`（真双 OS 进程 PID `808`/`818` 冷开与重放）、`T10-04`（受托 vs 本人同选区）全绿；**原 `T10-02` 历史红例单列保留**，已由下项 `C1..C7`（`msg-redacted`）接管 | `logs/tree22-t10_old.{log,json}` |
| 5 | **`C1..C7` 现行裁定 8 组**（`t10-02-ruling-2927de69.test.ts`） | **`0`** | **`8 / 8 PASS`**（5.30s） | 迁移明确未签发 A（本人/受托）首次预览冷开单次确认重放、缺行/空值不可证拒认领、有效旧空留位原会话通过与跨会话 `403`、过期 `C3c` 拒续期、四路可证受理 B 返 `409 stale`、已签发旧 A 遇歧义 B 三端 `409 Uncertain Preview` 零回填、`C6` 取代三接口全 `409 stale`、全守卫重验全绿，同树审计全 `exit 0` | `logs/tree22-c1_7.{log,json}` |
| 6 | **`T16-01..T16-05` 五项**（`tree16-extra.test.ts`） | **`0`** | **`5 / 5 PASS`**（2.39s） | **`T16-05` 确认 `singleSnapshotOk=true` 且 `twoPointOk=true`（`twoPointErr=""`）**；过期零续期、查询期到期不续期、首签保原首段追加两段且旧已签发不补、C 受理后 `status→confirm→retry` 全 `409 stale`、独立选区与跨会话隔离全绿 | `logs/tree22-t16_extra.{log,json}` |
| 7 | **`T17` 查询期到期三路 + 对照**（`tree17-c3c-mid-expiry.test.ts`） | **`0`** | **`5 / 5 PASS`**（5.10s） | 查询期到期遇歧义 B 返回空串、相同原文、合法结果三路全返 `409 stale`（`Uncertain Preview`），`gen=0, look=1`，全表哈希逐字节不变（未写 `failed`、未置 `expires=0`、未续期），冷开新键 C 交付 V2 重放、同树审计 `exit 0`；尚有效对照 B 与无 B 对照 C 全绿 | `logs/tree22-t17_mid.{log,json}` |
| 8 | **`S18-01..S18-03` 两点核账与 4 真实植错拒绝**（`tree18-strict-audit.test.ts`） | **`0`** | **`3 / 3 PASS`**（4.34s） | `S18-01`/`S18-02` 合法首签带 `before` 前后两点核账、原会话首段不变、`C6`、`C3c`、`T17` 及冷开重放全部真实退出 `0`；**`S18-03` 四组真实植错全被 `556ddb44` 审计拒绝**：(1) 篡改会话首段抛 `preview session binding changed`；(2) 旧已签发擅自追加后缀抛 `preview session binding changed`；(3) 空摘要并存就绪替换文 CLI `exit 1`（`line 783 audit_conflict`）；(4) 篡改 `revision_recovery.binding` CLI `exit 1`（`line 886 audit_conflict`） | `logs/tree22-s18_audit.{log,json}` |

**汇总**：共 **8 组 50 项**——现行有效契约、裁定、两点核账及四组真实植错拒绝 **46 / 46 全部通过（100%）**；单列历史旧探针套件 `T10` **3 / 4 通过**（仅保留已被 `msg-redacted` 替代的旧 `T10-02` 诊断红例 `1` 项，总计 `49 / 50`），**零新偏差**。

---

## 3. 未测边界与清理停写确认

- **未测边界（按分工排除）**：
  1. 旧版基线兼容与旧库见证（由原迁移成员另查）；
  2. `tests/b043-audit-semantics.test.ts`（复核语义及第 17 题）、4/5 旧内置替换复算专项（由其他成员核对）；
  3. 双屏 Chrome UI、全仓测试、千并发正式压测与 QA 独立验收（未触碰 QA 题与真实数据）。
- **清理与完好性确认**：自有临时目录（`tmp-t22-*`）已随普通 `rm -r` 正常清理，无强制清理动作，无残留临时目录或后台进程；脱敏扫描 `REDACTED_OK`；全部 10 份封存先验 SHA-256 校验 `OK`；主仓 `HEAD 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`、原 `42` 暂存文件及所有既有脚本和证据零改动，已停写。
