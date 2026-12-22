# B04.3 独立审计增量交接（相对 `d8e58dcf`，并经 `f3c11fe6` 实测验证）

- **分工与身份**：独立审计唯一修订者（`orca_session_id:ref-redacted`），工单 `task-redacted` / `ctx-redacted`，覆盖追加交接 `msg-redacted`（取消标记红例）与 `msg-redacted`（第五树 `f3c11fe6` 四组差异与反例复验）。
- **实际模型与推理档**：`model=gemini-4-neon effort=xhigh`（Gemini Neon XHigh）。
- **物理路径与隔离边界**：唯一根目录 `../../../..`，仅写新目录 `.evidence/B043-audit-3ca4333a/rev-d8e58dcf/`；未修改主工作区、Git 索引、产品代码或旧证据/旧补丁；未读取产品解析实现（`src/review.ts`、`packages/contracts/review.ts`）或任何封存新题；本机回环合成数据与独立随机端口，零外发、零真实模型、零付费、零提交推送部署。

## 1. 交付补丁与文件清单（SHA-256）

精确增量补丁（仅相对 `d8e58dcf44eedf8169dad8a92ba93b618aa63309`，零引入 `src/` 或 `packages/`，经 `git apply --check` 与 `git apply` 在全新 `d8e58dcf` 与 `f3c11fe6` 导出上均干净应用）：

| 文件 | SHA-256 | 说明 |
|---|---|---|
| `.evidence/B043-audit-3ca4333a/rev-d8e58dcf/audit-inc-d8e58dcf.patch` | `6c27d43c6ba281d142b6446c0d7b7411f5275eae98afcdb37afdf44f25c18d54` | 相对 `d8e58dcf` 增量补丁（3 文件，+618/-78） |
| `tests/b043-audit.ts`（修后副本） | `18df407812c7bb197772c6b1907223969ef40c88f7c576caeff80428b443d841` | 新增脱敏 `previewRecords` 与 `verifyPreviewHistory`（`audit` 与 `delta`/`reconcile` 双入口核验 + 旧基线兼容） |
| `tests/b043-audit-semantics.ts`（修后副本） | `5e90accd0eff43162ed4d523ab8642099319efb90a5af0a76129ab3a02f47c2c` | 完整原句尾字放行 vs 裸否定短语拦截；显式句尾问号 vs 普通陈述句与引号内标点区分 |
| `tests/b043-audit-semantics.test.ts`（修后副本） | `3fb23f18f5c336d186309cab01177408aa0c806a022ebeaa710acc8bb57a47a2` | 新增词尾/否定/问号/陈述/引号标点、长输入与基线预览终态逐键核验回归测试 |
| `.evidence/B043-audit-3ca4333a/audit.patch`（旧补丁，未触碰） | `1d5e2ab0924422d16e34065ee072cacdd1d948c7422d14b28c7277b59345fa31` | 保持原样 |
| `.evidence/B043-audit-3ca4333a/rev-1016010b/audit-inc-1016010b.patch`（旧补丁，未触碰） | `4fa2f97611ba69a7bc373b4245192e1d504b309107dccee79095fed749bf8ea4` | 保持原样 |

### 独立预写业务预期封存记录（早于读取本轮任何联合日志）
- 封存时间：`2026-12-22T02:45:14Z`（`.evidence/B043-audit-3ca4333a/rev-d8e58dcf/prior-expectations.sha256`）
- `prior-expectations.md`：`086d4e94b067e2ef20aa6c151d34882c607621311cdf6eddeb557458b374a69c`
- `prior-expectations.json`：`8616b8f532558ef1ced3102db0912dcf7905144105e7ad76fd5dfab9c42c9ac5`

## 2. 根因与最小通用修复摘要

1. **① 完整绑定原句尾字与裸否定谓词（`tests/b043-audit-semantics.ts`）**：
   - **根因**：旧版 `NEG_MODIFIER_RE = /(?:不|不再|没|没有|未|未曾|非|无)$/u` 仅凭尾字拦截无引号原句，导致 `本轮覆盖南非`、`界面初始值为无`、`南非`、`审批状态记为未`、`默认字段值为没有` 等完整原句或专名被误拒，同时漏掉 `不是`（`不是真的吗？`）。
   - **修复**：改为全串纯否定短语守卫 `BARE_NEGATION_CLAIM_RE`（长度上界 `<= 8`、`O(1)` 判定，不做任何地名特判），仅在原句整体为裸否定词/纯否定副词短语（如 `没有`、`尚未`、`还没有`、`不再`、`未曾`、`仍未`、`并不`、`不是`、`并非`、`没`、`不`、`目前还没有`）且未加引号时拒绝裸匹配；保留引号/指代正例与完整原句否定谓词/换主体/扩范围反例。
2. **② 明确问号问句与普通陈述句、正反问及引号内标点（`tests/b043-audit-semantics.ts`）**：
   - **根因**：此前 `matchesFactPredicate` / `matchesReleasePredicate` / `matchesOpinionPredicate` 要求显式语气词（`吗`/`呢`/`么`）而未识别谓词后句尾问号（`？`/`?`），导致 `这句话属实？`（`ARG10`）、`这个功能上线了？`、`这句话通顺？` 被判 `uncertain`；同时 `supportHeadEnds` 与 `EXIST_PREFIXES` 未拆分非疑问形态，导致普通陈述句 `资料支持这句话。`、`这句话有证据。`、`这个功能有上线记录。` 被误判为有效核对。
   - **修复**：在游标跳过分隔符前检查谓词后原始句尾片段 `QUESTION_TAIL_RE = /^[\s?？!！]*[?？][\s?？!！]*$/u`，保证引号内问号（`「支持离线使用？」这句话属实。`）和前置问号（`请问？这句话属实。`）绝不触发；将 5 态 DAG 扩为 8 态（仍占 1 字节 `Uint8Array`，保证线性 `O(n)`），区分固有疑问（`是否`/`能否`/`正反问`/`是否有`/`有没有`）与须带 `吗`/句尾问号的陈述形态，并加入无主语无前缀自回显保护（原句 `属实` 问 `属实？`、原句 `上线` 问 `上线？` 拒判 `uncertain`）。
3. **③ 带 `before.json` 基线的 `revision_previews` 终态逐键核验（`tests/b043-audit.ts`）**：
   - **根因**：`audit(file, before)`、`delta`、`reconcile` 均未比对 `before` 与 `after` 的预览记录，导致删除已取消行或将 `expires` 翻为 `-1`（伪装为 `superseded`）均退出 `0`。
   - **修复**：`previewState` 保持 `previews` 汇总结构不变，同时输出按 `(actor, keyHash)` 排序的脱敏 `previewRecords`（含 `idHash`、`actor`、`keyHash`、`taskId`、`grantIdHash`、`inputHash`、`epoch`、`mode`、`state`、`binding`、`valueHash`，无原始 `id`/`request_key`/`grant_id`/改稿正文），并在 `audit(file, before)` 与 `delta(before, after, ...)`（`reconcile` 调用）均执行 `verifyPreviewHistory`：
     - 对基线不可逆终态（`cancelled`、`superseded`）：逐 `(actor, keyHash)` 强制继续存在、未交付 `revise` 回执、状态不变、`idHash` 不变、`binding` 不变（删除、翻转状态、同总数换键/换主体、篡改绑定均检出失败）。
     - 对临时态（`pending`、`generating`、`unknown`、`unchanged`、`failed`）：允许合法迁移（含 `pending` 确认交付核对 `inputHash`、取消、取代、过期清理、过期后同键新 `id` 续期且 `valueHash`/`binding` 不变、`unchanged -> superseded`、新增预览等），拦截 `pending` 就地篡改 `valueHash`、非法倒退或失败态交付。
     - 旧快照兼容：若 `before.json` 无 `previewRecords` 但含 `previews.{cancelled,superseded}`，退回可证明范围的单调终态计数核验；更早期无 `superseded` 格式校验 `cancelled + superseded` 单调不减；schema-7 无 `previews` 基线平滑放行。

## 3. 红绿实测命令、退出码与证据路径

| 步骤 | 命令 / 脚本 | 退出码 | 实际结果 | 证据文件 |
|---|---|---|---|---|
| 1. 修前基线红例（`d8e58dcf` 原样） | `node .evidence/B043-audit-3ca4333a/rev-d8e58dcf/repro-d8e58dcf.ts .evidence/B043-audit-3ca4333a/rev-d8e58dcf/work` | `1` | 语义 `23/65` 失败（含 `LEX1`/`LEX3`/`LEX5`/`ARG10`/`NEG-BUSHI`/`STMT-SUPPORT`/`STMT-EXIST`）；7/7 基线预览篡改漏检（含删除取消行、翻转 `expires=-1`、同总数换键） | `logs/red-d8e58dcf.json` |
| 2. 修后同脚本绿例（`d8e58dcf` 副本） | 同上 | `0` | 语义 `65/65` 全通过；7/7 基线预览篡改全检出（退出 `1`）；冷开与 `pending -> confirm` 合法迁移退出 `0` | `logs/green-d8e58dcf.json` |
| 3. `marker-probe.mjs` 复测（`d8e58dcf` 副本） | `(cd rev-d8e58dcf/work && node .evidence/B043-joint-f4e0c81e/marker-probe.mjs)` | `0` | `2/2` 通过：`drop` 篡改副本退出 `1`（line 264），`flip` 篡改副本退出 `1`（line 266），原库均退出 `0` | `logs/green-marker-probe-d8e58dcf.log` |
| 4. 全新 `d8e58dcf` 导出干净应用 + 6 组核心套件 + 升级套件 | `git apply` + `npx tsc --noEmit` + `b043-{audit-semantics,audit-r2,extra-audit,job-ledger,recovery,cancel}.test.ts` & `b043-confirm-upgrade.ts` | `0` / `0` | `tsc` 退出 `0`；核心 6 组 `208/208` 通过；`b043-confirm-upgrade` `3/3` 通过（含 T22 真父版冷升级） | `logs/d8-clean-apply-suites.log`、`logs/d8-confirm-upgrade.log` |
| 5. 全新 `f3c11fe6` 导出干净应用 + `subject`/`intent`/`audit-semantics`/`marker-probe` + 4 组三端真实新写冷开 + 22 反例探测 + 终态换键 + 真父版旧库 | `node .evidence/B043-audit-3ca4333a/rev-d8e58dcf/verify-f3c11fe6.ts` | `0` | `git apply --check`/`git apply`/`tsc` 均退出 `0`；`subject`+`intent`+`audit-semantics` `23/23` 通过（三端 `176/176` `semantic deviations 0`、`audit exit 0`）；`marker-probe` `2/2` 通过；`LEX1`/`LEX3`/`LEX5`/`ARG10` HTTP/CLI/MCP 12/12 真实新写+重放+独立进程冷开+`delta`/`reconcile` 全 `0`，4/4 篡改退出 `1`（line 95）；终态冷开 `0`、同总数换键退出 `1`（line 264）、后续取代并确认 `reconcile` `0`；真父版 `4a2460d3` 合法旧账退出 `0`、历史错账退出 `1`（line 95） | `logs/verify-f3c11fe6.json` |
| 6. 全新 `f3c11fe6` 导出全部 16 组 B04.3 无头回归 | `git apply` + `npx tsc --noEmit` + `node --test tests/b043*.test.ts` | `0` | `391/391` 通过，`0` 失败（含 10×8,000 字长输入总耗时 `16.60 ms`） | `logs/all-b043-f3c11fe6.log` |

## 4. `f3c11fe6` 剩余产品侧差异（待主成员核验，审计未迎合）

在 `verify-f3c11fe6.ts` 的 22 组真实 HTTP 反例探测中，17 组双侧一致（`auditCliExit=0`），**5 组暴露了 `f3c11fe6` 产品侧仍误判 `supported` 的最小反例**（独立审计按预写语义全部以退出码 `1` at line 95 严格检出）：

1. `NEG-BUSHI`：原句 `不是`，问题 `不是真的吗？`，资料 `验证通过：不是` -> 产品 `supported`，独立审计 `uncertain / unverified`（退出 `1`）。
2. `NEG-MUQIAN-HAIMEIYOU`：原句 `目前还没有`，问题 `目前还没有上线吗？`，资料 `上线记录：目前还没有` -> 产品 `supported`，独立审计 `uncertain / unverified`（退出 `1`）。
3. `STMT-SUPPORT`：原句 `支持离线使用`，问题 `资料支持这句话。`，资料 `验证通过：支持离线使用` -> 产品 `supported`，独立审计 `uncertain / unverified`（退出 `1`）。
4. `STMT-EXIST`：原句 `支持离线使用`，问题 `这句话有证据。`，资料 `验证通过：支持离线使用` -> 产品 `supported`，独立审计 `uncertain / unverified`（退出 `1`）。
5. `STMT-EXIST-REL`：原句 `支持离线使用`，问题 `这个功能有上线记录。`，资料 `上线记录：支持离线使用` -> 产品 `supported`，独立审计 `uncertain / unverified`（退出 `1`）。

## 5. 能力边界与局限说明

- **单快照能力边界**：不带 `before.json` 的单快照模式只能证明当前数据库内的表结构、外键、作业与已交付回执自洽，**无法断言**此前存在但未关联作业的直接替换已取消行是否被物理删除，也不能区分单快照中 `expires` 符号是否曾被离线翻转；必须提供 `before.json` 基线（通过 `audit(db, before)`、`delta` 或 `reconcile`）才能逐 `(actor, keyHash)` 检出已取消/已取代行的丢失、状态翻转、身份替换或绑定篡改。
- **旧基线格式边界**：对于不含 `previewRecords` 的旧版 `before.json`，审计可检出终态总数回退（例如删除取消行或将取消翻转为取代导致 `cancelled` 计数下降），但无法检出“删除旧取消行同时伪造新取消行保持总数不变”的替换攻击；使用新版快照自带 `previewRecords` 即可逐主体逐键检出。
- **未测范围**：按分工边界未执行浏览器 GUI 实测、未接触 QA 封存题、未在 QA 库运行、未做正式千并发压测。

## 6. 清理与停写确认

- 临时 `mktemp -d` 导出目录（补丁生成、干净应用检验、`f3c11fe6` 实测与全套无头回归）均已在脚本结束时全部删除。
- 已核对 `ps aux` 确认零残留 `rev-d8e58dcf` / `b043-f3-verify` / `b041-gateway` 后台进程。
- 主工作区代码、Git 索引、旧补丁与旧证据零改动，现已停写交还主写入成员集成。
