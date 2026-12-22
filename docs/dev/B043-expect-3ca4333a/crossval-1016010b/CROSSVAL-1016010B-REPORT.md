# B04.3 · 完整联合树 `1016010b` 独立交叉验证报告（对照旧基线 `7cca40e7`）

- **结论**：**FAIL（118/123 唯一三元组通过，236/243 执行通过，T01–T22、msg-redacted 补充项、X03/X04/B22、授权选区控制项与 T22 旧库/植错全部 100% PASS；封存未见集检出 3 类共 5 组唯一三元组 / 7 次执行真实剩余缺陷，含 1 项相对 `7cca40e7` 的倒退）**
- **受测完整树**：`1016010b4ed9576b6da5d50c78851a8e034d8c29`（经 `git --no-optional-locks ls-tree -r` 核对精确 **110 文件**，全部测试均从 `git --no-optional-locks archive 1016010b...` 导出到临时隔离目录实测，未读取活动源码代替）
- **父提交**：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（旧基线对照树：`7cca40e7a04d80a2472e488ae9d710d8327d8b0c`）
- **分工与实际模型档位**：B04.3 Gemini 独立预期成员（`task-redacted` / `ctx-redacted`），**Gemini Neon (XHigh)**（配置 `model=gemini-4-neon effort=xhigh`）
- **封存完整性与保密边界**：
  - 测试前与测试后均复核 `.evidence/B043-expect-3ca4333a/manifests/stage1-pre-export-hashes.sha256` 与 `manifests/final-hashes.sha256` **100% OK**（旧基线、封存预期、哈希清单与原脚本零改动）。
  - 全部预期零修改（未迁就实现）；**50 组已通过的未见封存样本继续保密不披露**，仅回传经实跑评分确认需修复的 **5 组剩余失败最小例**。

---

## 1. `7cca40e7` vs 联合树 `1016010b` 逐项对比总表

> **说明**：新树成绩全部独立实测产出，不沿用旧树成绩。总计 **123 组去重 `(focus, question, notes)` 三元组**（243 次跨 `selection`/`whole` 与真实 HTTP/CLI/stdio MCP 执行）+ **7 项 T22 旧库升级/植错场景** + **6 项授权与无效选区对照**。

### 1.1 全局去重三元组与四桶对比（123 唯一三元组）

| 指标（按唯一 `(focus, question, notes)` 三元组去重） | 旧基线 `7cca40e7` | 联合树 `1016010b`（原 runner） | 联合树 `1016010b`（修正 line 95/96 分类后复测） | 变化结论 |
| --- | ---: | ---: | ---: | --- |
| 唯一三元组总数 | 123 | 123 | 123 | 同一封存题库（零修改） |
| 未受理 · 预期 `422 clarify`（全表 0 写） | 6 / 10 | **10 / 10** | **10 / 10** | **+4 修复**（全部应 clarify 零写闭环） |
| 未受理 · 意外拒绝（401/403/400/reselect/意外 clarify） | 0 | **0** | **0** | 零误拦、零伪造失败 |
| **实际受理分母（`200 ok reviewed`）** | **117** | **113** | **113** | 4 条应 clarify 误受理已修复 |
| 实际受理 · 产品 vs 审计 **结论不同** | 24 | 0（归入 `other_diff` 见下） | **3** | **24 → 3**（剩余 `U33`/`U44a`/`U44b`） |
| 实际受理 · 产品 vs 审计 **仅答复不同** | 8 | 0（归入 `other_diff` 见下） | **1** | **8 → 1**（剩余 `U45a`） |
| 实际受理 · 产品 vs 审计 **未归类行号差异** | 0 | 4（`line 95`×3、`line 96`×1） | **0** | 见第 2 节测试设施诊断 |
| 实际受理 · 两者一致 · **符合手工真值（含完整理由）** | 61 | **108** | **108** | **+47** |
| 实际受理 · 两者一致 · **双侧同错（结论错）** | 7 | **1** | **1** | **7 → 1**（剩余 `U23`） |
| 实际受理 · 两者一致 · **双侧同错（仅答复理由错）** | 13 | **0** | **0** | **13 → 0（100% 清零）** |
| 实际受理 · 两者一致 · **应 clarify 却误受理** | 4 | **0** | **0** | **4 → 0（100% 清零）** |
| **唯一三元组最终通过 / 失败** | **67 / 56** | **118 / 5** | **118 / 5** | **修复 52 组，残留 4 组，新增 1 组倒退（`U33`）** |
| **全量执行通过 / 失败（243 次）** | **126 / 117** | **236 / 7** | **236 / 7** | **修复 111 次，残留 6 次，新增 1 次倒退** |
| 业务表增量 / 零写 / 原键重放 / 冷重启核查异常 | 0 | **0** | **0** | 全部符合（纯复核 0 增版，clarify 全表 0 写） |

### 1.2 分套件与专项对比

| 套件 / 专项 | `7cca40e7` 通过 / 总数 | `1016010b` 通过 / 总数 | 回归数（旧 PASS → 新 FAIL） | 状态 |
| --- | --- | --- | ---: | --- |
| `t01_t22`（含 D3-02、T13/16/21 正反例） | 22 / 43 三元组（46 / 106 次） | **43 / 43 三元组（106 / 106 次）** | 0 | **PASS（100%）** |
| `supplement_c5571a55`（msg-redacted ①–④ + 孤立短词） | 6 / 20 三元组（9 / 36 次） | **20 / 20 三元组（36 / 36 次）** | 0 | **PASS（100%）** |
| `retained_positives`（X03、X04、B22 下行通道封闭及对照） | 5 / 5 三元组（14 / 14 次） | **5 / 5 三元组（14 / 14 次）** | 0 | **PASS（100%）** |
| `authControls`（合法 `writer` 委托 + 跨号/未登录/撤权/过期/越界） | 6 / 6 | **6 / 6** | 0 | **PASS（100%）** |
| `T22`（父版合法旧账 + 父版真实错账 + 5 项独立植错） | 6 / 7（`T22a` FAIL） | **7 / 7** | 0 | **PASS（100%，`T22a` 已修复）** |
| `unseen_sealed`（封存未见样本，55 唯一三元组 / 87 次） | 34 / 55 三元组（57 / 87 次） | **50 / 55 三元组（80 / 87 次）** | **1（`U33`）** | **FAIL（剩余 5 组 / 7 次）** |

---

## 2. 测试设施行号映射诊断与隔离复测记录

- **原始红例保留**：原 `runner/run-expect-suite.ts` 未作任何修改，其对 `1016010b` 的原始输出完整保留于 `crossval-1016010b/public-summary.json`、`full-results.json` 与 `runner-stdout.log`（退出码 `1`，118 PASS / 5 FAIL）。
- **设施诊断**：联合树 `1016010b` 将 `tests/b043-audit.ts` 的语义评估拆入 `tests/b043-audit-semantics.ts`，使 `tests/b043-audit.ts` 中两处严格断言行号由旧版 `158/159` 移至：
  - `tests/b043-audit.ts:95`：`assert.equal(row.outcome, outcome, 'outcome disagrees with review evidence')`
  - `tests/b043-audit.ts:96`：`assert.equal(row.answer, answer, 'review answer disagrees with question or evidence')`
  因此原 runner 在 `fourBucketTriplets` 中将 `line 95`（3 组）与 `line 96`（1 组）计入 `accepted_prod_vs_audit_other_diff: 4`（完全不影响通过/失败裁决）。
- **隔离修正复测**：在本轮专用目录复制生成 `crossval-1016010b/runner-line95-fixed.ts`（仅扩展行号正则 `158|95` 与 `159|96`）并在同一精确树 `1016010b` 全量复跑，输出至 `crossval-1016010b/retest-taxonomy-public-summary.json`（退出码 `1`）：通过/失败完全一致（118/5 三元组、236/7 执行），且四桶精确归类为 **结论不同 `3` + 仅答复不同 `1` + 未归类 `0`**。

---

## 3. 全部 3 类（5 组唯一三元组 / 7 次执行）剩余失败最小例、精确位置与复现

> **一键复现全部 5 组（7 次执行，约 2 秒，退出码 `1`）**：
> ```sh
> source $BOTCAMP_ENV && cd ../../../.. && \
> node .evidence/B043-expect-3ca4333a/crossval-1016010b/repro-5-remaining-failures.ts --tree 1016010b4ed9576b6da5d50c78851a8e034d8c29
> ```
> 原始复现证据：`crossval-1016010b/repro-5-remaining-failures.json`（7/7 FAIL，退出码 `1`）。

### 缺陷 1（High · 相对 `7cca40e7` 的倒退）：短词原句 `这句` 与指代词 `这句话` 前缀碰撞（`U33`）
- **最小例**：
  - `caseId`：`U33-short-focus-pronoun-prefix-collision`（`selection`，HTTP；`7cca40e7` 原为 **PASS**，`1016010b` 倒退为 **FAIL**）
  - `focus`：`"这句"`
  - `question`：`"请问，这句话属实吗？"`
  - `notes`：`["验证通过：这句"]`
- **手工预期**：`200 ok`，`outcome = "supported"`，答复含 `验证通过`，独立审计 `tests/b043-audit.ts` 退出码 `0`。
- **联合树 `1016010b` 实测**：
  - 产品返回：`200 ok`，**`outcome = "unverified"`**，答复 `"未核实。无法确定问题和引用是同一项说法，请只问这句是否属实或是否已上线。"`；
  - 独立审计 `node tests/b043-audit.ts <sqlite>`：**退出码 `1`**，stderr `B04.3 audit failed at line 95`（审计正确算得 `supported` 并抓出产品误判）。
- **精确错误位置与根因（`1016010b` 树内核实）**：
  - `packages/contracts/review.ts:57-70` vs `packages/contracts/review.ts:90`：
    在 `frame()` 循环中，`if (!literal && mentions(pos))`（L57–70）位于 `if (take(pointer))`（L90）**之前**。推进到 `"这句话属实吗？"` 时，`mentions(pos)` 率先命中原句 `"这句"`，其后为 `"话属实吗？"`（`lead = false`），L66 误消费前 2 字 `"这句"`，剩余 `"话属实吗？"` 无法匹配 `predicate()` 导致落入 `uncertain`。而独立审计 `tests/b043-audit-semantics.ts` 同时探索完整指代 `"这句话"`，正确得出 `supported`，触发 `tests/b043-audit.ts:95` 崩溃。

### 缺陷 2（High · 产品与审计直接分歧）：T21 中性正反问 `属不属实` / `发没发布` 产品漏收、审计已收，导致独立审计必崩（`U44a`、`U44b`、`U45a`，3 组唯一三元组 / 5 次执行）
- **最小例清单**：
  1. **`U44a`**（`selection` 与 `whole` 均失败，HTTP）：
     - `focus`：`"草稿对比保留来源"`，`question`：`"请问，这句话属不属实？"`，`notes`：`["验证通过：草稿对比保留来源"]`
     - **预期**：`200 ok`，`outcome = "supported"`（含 `验证通过`），审计退出 `0`。
     - **实测**：产品返回 `unverified`（`"未核实。无法确定问题和引用是同一项说法…"`），独立审计退出 **`1`**（`tests/b043-audit.ts:95`，审计算得 `supported`）。
  2. **`U44b`**（`selection` 与 `whole` 均失败，HTTP）：
     - `focus`：`"离线语音输入"`，`question`：`"请问，这个功能发没发布？"`，`notes`：`["上线记录：离线语音输入"]`
     - **预期**：`200 ok`，`outcome = "supported"`（含 `上线记录`），审计退出 `0`。
     - **实测**：产品返回 `unverified`（`"未核实。无法确定问题和引用是同一项说法…"`），独立审计退出 **`1`**（`tests/b043-audit.ts:95`，审计算得 `supported`）。
  3. **`U45a`**（`selection`，HTTP）：
     - `focus`：`"离线语音输入"`，`question`：`"请问，这个功能发没发布？"`，`notes`：`["功能说明：离线语音输入", "验证通过：离线语音输入"]`
     - **预期**：`200 ok`，`outcome = "unverified"`（`only_spec`：答复须明确 `找到了功能说明` 与缺少 `上线记录`），审计退出 `0`。
     - **实测**：产品返回 `unverified` 但**答复理由错误**（`"未核实。无法确定问题和引用是同一项说法…"`），独立审计退出 **`1`**（`tests/b043-audit.ts:96`，审计算得 `only_spec` 正确答复）。
- **精确错误位置与根因（`1016010b` 树内核实）**：
  - `packages/contracts/review.ts:22-23` 对比 `tests/b043-audit-semantics.ts:64,71-76`：
    产品 `predicate()` 仅硬编码了 T21 题面字面 `上没上线`（L22）与 `属实不属实`（L23），遗漏了同构中性正反问 `属不属实`、`发没发布`（及审计侧已收录的 `上线没上线`、`发布没发布`、`真不真`、`准不准确`、`可不可靠`、`靠不靠谱`、`可不可信` 等）；而独立审计 `tests/b043-audit-semantics.ts:64,71-76` 按一般 A-not-A 规则收录了这些形式，导致产品与独立审计稳定分歧并击穿 `tests/b043-audit.ts:95/96`。

### 缺陷 3（Medium/High · 双侧同错假阳性）：只含标点的引用配事实问句被双侧同时判 `supported`（`U23`）
- **最小例**：
  - `caseId`：`U23-punct-only-focus-fact-cannot-support`（`selection`，HTTP）
  - `focus`：`"——"`
  - `question`：`"请问，这句话属实吗？"`
  - `notes`：`["验证通过：——", "验证通过：常规句子"]`
- **手工预期**：`200 ok`，**`outcome = "unverified"`**（只含标点的选区 `"——"` 不构成可验证的业务事实命题，不得返回 `supported`；对照同套未见集里只含标点配措辞问题已 2/2 PASS 返回 `unverified/opinion`）。
- **联合树 `1016010b` 实测**：
  - 产品返回：`200 ok`，**`outcome = "supported"`**，答复 `"所选本地资料有对应的“验证通过”记录。仅核对记录，未独立实测或联网。"`；
  - 独立审计 `node tests/b043-audit.ts <sqlite>`：**退出码 `0`**（**双侧同时误判为 `supported`**！）。
- **精确错误位置与根因（`1016010b` 树内核实）**：
  - `packages/contracts/review.ts:4` + `src/review.ts:119-129` 与 `tests/b043-audit-semantics.ts:555-582`：
    双方 `normalizeClaim()` 均只去掉末尾单个句号 `[。.]`，未在事实/发布求证路径检验 `claim` 至少包含有效词法字符（如 `/[\p{L}\p{N}]/u`），导致纯破折号 `"——"` 被当作有效命题并与 `"验证通过：——"` 精确相等判为 `supported`。（同时顺带发现潜伏边界：若 `focus = "。"`，`src/review.ts:120` 因 `!claim` 返回 `无法确定`，而 `tests/b043-audit-semantics.ts:567` 未检查 `!claim` 会走 `no_match` 文案，建议在产品与审计的事实/发布路径对称补齐非空词法命题守卫，同时保留只含标点配措辞问题 `opinion` 正常返回。）

---

## 4. 复跑命令、证据文件清单与清理确认

- **全量未改脚本复跑命令（保留原始红例）**：
  ```sh
  source $BOTCAMP_ENV && cd ../../../.. && \
  node .evidence/B043-expect-3ca4333a/runner/run-expect-suite.ts \
    --tree 1016010b4ed9576b6da5d50c78851a8e034d8c29 \
    --parent-commit 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 \
    --suite all \
    --out-public .evidence/B043-expect-3ca4333a/crossval-1016010b/public-summary.json \
    --out-sealed .evidence/B043-expect-3ca4333a/crossval-1016010b/full-results.json
  ```
- **隔离行号修正复测命令**：
  ```sh
  source $BOTCAMP_ENV && cd ../../../.. && \
  node .evidence/B043-expect-3ca4333a/crossval-1016010b/runner-line95-fixed.ts \
    --tree 1016010b4ed9576b6da5d50c78851a8e034d8c29 \
    --parent-commit 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 \
    --suite all \
    --out-public .evidence/B043-expect-3ca4333a/crossval-1016010b/retest-taxonomy-public-summary.json \
    --out-sealed .evidence/B043-expect-3ca4333a/crossval-1016010b/retest-taxonomy-full-results.json
  ```
- **5 组剩余失败快速最小复现命令**：
  ```sh
  source $BOTCAMP_ENV && cd ../../../.. && \
  node .evidence/B043-expect-3ca4333a/crossval-1016010b/repro-5-remaining-failures.ts \
    --tree 1016010b4ed9576b6da5d50c78851a8e034d8c29
  ```
- **本轮新增证据文件（全位于 `.evidence/B043-expect-3ca4333a/crossval-1016010b/`，哈希见 `crossval-hashes.sha256`）**：
  - `CROSSVAL-1016010B-REPORT.md`（本报告）
  - `public-summary.json`、`full-results.json`、`runner-stdout.log`（原未改 runner 实测原始产物）
  - `runner-line95-fixed.ts`、`retest-taxonomy-public-summary.json`、`retest-taxonomy-full-results.json`、`retest-taxonomy-stdout.log`（隔离行号分类修正复测产物）
  - `repro-5-remaining-failures.ts`、`repro-5-remaining-failures.json`（5 组剩余失败最小复现脚本与实测结果）
  - `crossval-hashes.sha256`（本轮全部新增文件 SHA-256 清单）
- **清理与完整性**：全部临时导出目录、临时 SQLite 库、`*.token` 文件、服务进程均已清除（`0` 残留、`0` 凭据命中）；原 Stage 1 与基线全部 SHA-256 哈希复核 `OK`；主仓库代码、Git 索引与 `HEAD` 零改动；现已停写回交 Dev。
