# B04.3 · 精确树 `4642221b` 产品独立交叉核验报告（审计补丁合入前）

- **产品侧裁决**：**PASS（123 / 123 唯一三元组、243 / 243 多范围与三端执行全部符合独立手工预期与完整理由，0 倒退、0 意外拒绝、0 误受理、0 业务表/重放/冷开异常）**
- **当前树独立审计状态（单独列示，不计为产品失败）**：**112 / 113 实际受理唯一三元组（226 / 227 实际受理执行）审计退出 `0`**；仅 **`1 / 113`（`U23`）** 出现预期内的未合入审计分歧（产品已修为 `unverified` 符合手工预期，当前树未合入补丁的 `tests/b043-audit.ts` 在 `line 95` 退出 `1`）。
- **受测精确树**：`4642221b61414a96c41fd4a8a062c6cf78f40950`（经 `git --no-optional-locks ls-tree -r` 核对精确 **110 文件**，全程仅由 `git --no-optional-locks archive` 导出到临时隔离目录实测，未读活动源码）
- **父提交**：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（对照树：`7cca40e7` 与 `1016010b`）
- **分工与实际模型档位**：B04.3 Gemini 独立预期成员（`task-redacted` / `ctx-redacted`），**Gemini Neon (XHigh)**（配置 `model=gemini-4-neon effort=xhigh`）
- **封存完整性与保密边界**：
  - 测前与测后均复核 `manifests/stage1-pre-export-hashes.sha256`、`manifests/final-hashes.sha256` 与 `crossval-1016010b/crossval-hashes.sha256` **100% OK**；原封存期望、旧基线与脚本零改动。
  - **未公开通过的 50 组未见样本继续封存保密，本报告不披露其题面。**

---

## 1. 优先复测：上轮 5 项 7 执行（`repro-5-remaining-failures.ts`）

- **命令与退出码**：
  ```sh
  source $BOTCAMP_ENV && cd ../../../.. && \
  node .evidence/B043-expect-3ca4333a/crossval-1016010b/repro-5-remaining-failures.ts \
    --tree 4642221b61414a96c41fd4a8a062c6cf78f40950
  ```
  退出码：`1`（7/7 产品全通过；6/7 产品+审计双通过；仅 `U23` 命中未合入审计分歧 `line 95`）。
- **逐项结果**（原始日志：`crossval-4642221b/repro5-4642221b.json`）：

| 案例 ID | 范围 | 上轮 `1016010b` | 本轮 `4642221b` 产品结果与理由 | 本轮当前树审计进程 | 归类结论 |
| --- | --- | --- | --- | --- | --- |
| `U33`（`focus="这句"`，`请问，这句话属实吗？`） | `selection` | FAIL（产品 `unverified` / 审计 line 95） | `200 supported`（验证通过，仅核对记录） | **exit 0** | **产品+审计双 PASS（倒退已修复）** |
| `U44a`（`属不属实`） | `selection` & `whole` | FAIL（产品 `unverified` / 审计 line 95） | `200 supported`（验证通过，仅核对记录） | **exit 0**（2/2） | **产品+审计双 PASS（2/2 修复）** |
| `U44b`（`发没发布`） | `selection` & `whole` | FAIL（产品 `unverified` / 审计 line 95） | `200 supported`（上线记录，仅核对记录） | **exit 0**（2/2） | **产品+审计双 PASS（2/2 修复）** |
| `U45a`（`发没发布` + 功能说明 + 验证通过） | `selection` | FAIL（产品答复理由错 / 审计 line 96） | `200 unverified`（`找到了功能说明，没有找到与原句对应的“上线记录”记录`） | **exit 0** | **产品+审计双 PASS（已修复）** |
| `U23`（`focus="——"`，`请问，这句话属实吗？`） | `selection` | FAIL（双侧假阳性 `supported`） | `200 unverified`（`无法确定问题和引用是同一项说法…`） | **exit 1**（`line 95`） | **产品 PASS；未合入审计预期分歧（非产品失败）** |

---

## 2. 全量 123 组唯一三元组（243 次执行）分维度核算

> 复用 `crossval-1016010b/runner-line95-fixed.ts` 分别对 `t01-t22`（exit `0`）、`supplement`（exit `0`）、`retained`（exit `0`）、`unseen`（exit `1`，仅 `U23` 未合入审计分歧）执行；本轮未重复 T22 与授权对照，留待最终合并树全量复验。

### 2.1 分套件总表（唯一三元组分母 / 全部执行分母）

| 套件 | 唯一三元组（全部执行） | 预期 clarify 零写 | 意外拒绝 / 应 clarify 误受理 | **实际受理分母** | **产品判定+完整理由通过（分母）** | **产品失败 / 相对 `1016010b` 倒退** | **当前树审计通过 / 分歧（已受理分母）** | 套件脚本退出码 |
| --- | --- | --- | --- | --- | --- | --- | --- | ---: |
| `t01_t22` | 43（106） | 1（1） | 0 / 0 | **42（105）** | **43 / 43（106 / 106）** | **0 / 0** | **42 / 42（105 / 105），分歧 0** | `0` |
| `supplement_c5571a55` | 20（36） | 2（2） | 0 / 0 | **18（34）** | **20 / 20（36 / 36）** | **0 / 0** | **18 / 18（34 / 34），分歧 0** | `0` |
| `retained_positives`（X03/X04/B22） | 5（14） | 0（0） | 0 / 0 | **5（14）** | **5 / 5（14 / 14）** | **0 / 0** | **5 / 5（14 / 14），分歧 0** | `0` |
| `unseen_sealed` | 55（87） | 7（13） | 0 / 0 | **48（74）** | **55 / 55（87 / 87）** | **0 / 0** | **47 / 48（73 / 74），仅 `U23` 分歧 1** | `1` |
| **合计** | **123（243）** | **10（16）** | **0 / 0** | **113（227）** | **123 / 123（243 / 243）** | **0 / 0** | **112 / 113（226 / 227），分歧 1** | — |

### 2.2 产品三版本演进摘要（123 唯一三元组）
- `7cca40e7`：产品+审计联合通过 **67 / 123**（56 FAIL，含多类产品与审计错误）。
- `1016010b`：产品+审计联合通过 **118 / 123**（5 FAIL：产品错 4 组含 1 倒退 `U33` + 双侧假阳性 `U23` 1 组）。
- `4642221b`：**产品侧 123 / 123（100% PASS，243 / 243 执行全绿，0 倒退）**；当前未合入审计补丁下联合通过 **122 / 123**，唯一待审计补丁对齐项为已知 `U23`（`focus="——"`，`question="请问，这句话属实吗？"`，`notes=["验证通过：——", "验证通过：常规句子"]`，产品已返回 `unverified`，未修审计在 `tests/b043-audit.ts:95` 仍按旧逻辑期待 `supported`）。

---

## 3. 证据路径、复跑命令与清理确认

- **本轮专属证据目录**：`.evidence/B043-expect-3ca4333a/crossval-4642221b/`（全部文件 SHA-256 见 `crossval-4642221b-hashes.sha256`）：
  - `CROSSVAL-4642221B-REPORT.md`（本报告）
  - `repro5-4642221b.json`（5 项 7 执行原始输出）
  - `product-vs-audit-summary.json`（产品判定与当前树审计分歧分离汇总，脱敏且不泄露未公开通过样本）
  - `suite-{t01-t22,supplement,retained,unseen}-{public,full}.json` 与 `.stdout.log`
- **复跑命令（单列 4 套件，不含旧 T22/授权）**：
  ```sh
  source $BOTCAMP_ENV && cd ../../../.. && \
  for S in t01-t22 supplement retained unseen; do \
    node .evidence/B043-expect-3ca4333a/crossval-1016010b/runner-line95-fixed.ts \
      --tree 4642221b61414a96c41fd4a8a062c6cf78f40950 --suite "$S" \
      --out-public ".evidence/B043-expect-3ca4333a/crossval-4642221b/suite-${S}-public.json" \
      --out-sealed ".evidence/B043-expect-3ca4333a/crossval-4642221b/suite-${S}-full.json"; \
  done
  ```
- **清理与完整性**：临时导出目录、一次性 SQLite 库、`*.token`、凭据扫描与残留进程均为 `0`；主仓库 `HEAD`（`4a2460d3`）与主索引零改动；全部既有哈希清单复核 `OK`；待审计补丁合入最终候选树后再做含 T22 与授权控制项的全量复验，现停写回交 Dev。
