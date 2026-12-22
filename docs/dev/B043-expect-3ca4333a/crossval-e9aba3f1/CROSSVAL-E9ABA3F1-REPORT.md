# B04.3 · 第七产品树 `e9aba3f1` 原封存独立预期复测报告（审计增量合入前）

- **综合裁决（原封存批次）**：**PASS（100% 全部通过，0 产品偏差、0 当前树审计偏差、0 双侧同错、0 相对第六树 `2927fb20` 回退）**
  - **123 / 123 唯一 `(focus, question, notes)` 三元组 PASS**（**243 / 243 三端双范围执行 PASS**：真实 HTTP 177 次、真实 CLI `src/cli.ts` 33 次、真实 stdio MCP `src/mcp.ts` 33 次；`selection` 189 次、`whole` 54 次）
  - **写入、重放与冷开**：原键幂等重放 **30 / 30 PASS**，冷重启复读 **17 / 17 PASS**，14 张业务表增量与纯复核 0 增版、clarify 与越权/越界全表 0 写入全部符合
  - **权限与选区控制（`authControls`）**：**6 / 6 PASS**（合法 `writer` 委托 `200 supported` + 审计 exit `0`，跨号 `b` `403`、未登录 `401`、撤权资料 `403`、过期委托 `403`、越界选区 `422 reselect` 全部 0 写入）
- **受测精确树**：`e9aba3f12aabb5c180dadff672cb25b2b07987db`（经 `git --no-optional-locks ls-tree -r` 核对精确 **110 文件**，全程仅由 `git --no-optional-locks archive` 导出到临时隔离目录实测，未读活动源码）
- **父提交**：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（第六树对照：`2927fb207b43fbbda004dca7f7c1aea02d2e4da6`）
- **分工与实际模型档位**：B04.3 Gemini 独立预期成员（`task-redacted` / `ctx-redacted`），**Gemini Neon (XHigh)**（配置 `model=gemini-4-neon effort=xhigh`）
- **独立边界与保密纪律**：
  - 测前与测后均复核全部 6 份既往 SHA-256 清单（`manifests/stage1-pre-export-hashes.sha256`、`manifests/final-hashes.sha256`、`crossval-1016010b/crossval-hashes.sha256`、`crossval-4642221b/crossval-4642221b-hashes.sha256`、`crossval-d8e58dcf/crossval-d8e58dcf-hashes.sha256`、`crossval-2927fb20/crossval-2927fb20-hashes.sha256`）**100% OK**；原预期、旧证据、主代码与主索引零改动。
  - **0 失败案例需要披露，全部 50 组未公开通过样本继续保持封存独立。**
  - 按分工未重复历史库 `T22` 套件，未重复审计成员单独处理的新公开六项。

---

## 1. 受理/零写澄清、产品与审计各自偏差、完整理由及相对第六树 `2927fb20` 对比

| 套件 | 唯一三元组（全部执行） | 预期 `422 clarify` 零写 | 意外拒绝 / 误受理 | **实际受理分母** | **产品判定+完整理由通过（偏差）** | **当前树审计通过（偏差）** | 双侧同错 | 相对 `2927fb20` 回退 | 套件退出码 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `t01_t22` | 43（106） | 1（1） | 0 / 0 | **42（105）** | **43 / 43（0）** | **42 / 42（0）** | 0 | 0 | `0` |
| `supplement_c5571a55` | 20（36） | 2（2） | 0 / 0 | **18（34）** | **20 / 20（0）** | **18 / 18（0）** | 0 | 0 | `0` |
| `retained_positives`（X03/X04/B22） | 5（14） | 0（0） | 0 / 0 | **5（14）** | **5 / 5（0）** | **5 / 5（0）** | 0 | 0 | `0` |
| `unseen_sealed` | 55（87） | 7（13） | 0 / 0 | **48（74）** | **55 / 55（0）** | **48 / 48（0）** | 0 | 0 | `0` |
| **123 三元组（243 执行）合计** | **123（243）** | **10（16）** | **0 / 0** | **113（227）** | **123 / 123（243 / 243，偏差 0）** | **113 / 113（227 / 227，偏差 0）** | **0** | **0** | **全 `0`** |
| `authControls`（6 项权限选区控制） | 6 项 | — | 0 / 0 | 1 合法委托 + 5 预期拒绝 | **6 / 6（0）** | **1 / 1（0）** | 0 | 0 | `0` |

- **243 次执行的完整结论与理由分布**：
  - `PASS_ALL_MATCH :: accepted_supported_audit0` = **`94`**
  - `PASS_ALL_MATCH :: accepted_contradicted_audit0` = **`21`**
  - `PASS_ALL_MATCH :: accepted_conflict_audit0` = **`11`**
  - `PASS_ALL_MATCH :: accepted_unverified_audit0` = **`101`**
  - `PASS_ALL_MATCH :: clarify_zero_write_pass` = **`16`**
- **当前树 `e9aba3f1:tests/b043-audit.ts` 断言行核实**：经 `git --no-optional-locks show` 确认 `line 51`（prompt/response）、`line 95`（outcome）、`line 96`（answer）、`line 98`（note receipt digest）与第六树一致；本批 123 组原封存三元组下未合入的审计增量未引起任何分歧（`auditDivergencesCount = 0`）。

---

## 2. 执行命令、退出码、未测范围与清理确认

- **执行命令与退出码**（均先 `source $BOTCAMP_ENV && cd ../../../..`）：
  ```sh
  for S in t01-t22 supplement retained unseen auth; do
    node .evidence/B043-expect-3ca4333a/crossval-1016010b/runner-line95-fixed.ts \
      --tree e9aba3f12aabb5c180dadff672cb25b2b07987db \
      --suite "$S" \
      --out-public ".evidence/B043-expect-3ca4333a/crossval-e9aba3f1/suite-${S}-public.json" \
      --out-sealed ".evidence/B043-expect-3ca4333a/crossval-e9aba3f1/suite-${S}-full.json" \
      > ".evidence/B043-expect-3ca4333a/crossval-e9aba3f1/suite-${S}.stdout.log"
    echo "SUITE_${S}_EXIT=$?"
  done
  ```
  实测退出码：`SUITE_t01-t22_EXIT=0`、`SUITE_supplement_EXIT=0`、`SUITE_retained_EXIT=0`、`SUITE_unseen_EXIT=0`、`SUITE_auth_EXIT=0`。
- **本轮专属证据目录**：`.evidence/B043-expect-3ca4333a/crossval-e9aba3f1/`（全部文件 SHA-256 见 `crossval-e9aba3f1-hashes.sha256`）：
  - `CROSSVAL-E9ABA3F1-REPORT.md`（本报告）
  - `product-vs-audit-summary.json`（脱敏汇总，不泄露未公开样本）
  - `suite-{t01-t22,supplement,retained,unseen,auth}-{public,full}.json` 与 `.stdout.log`
  - `crossval-e9aba3f1-hashes.sha256`
- **未测范围**：按分工跳过与本增量无关的 `T22` 历史库升级套件及审计成员负责的新公开六项；不含 Chrome UI、全仓构建、QA 独立封存题、正式千并发压测、PG/云端、真实模型、付费、外发、提交、推送或部署。
- **清理与完整性**：全部临时导出目录、临时 SQLite 库、`*.token` 文件、凭据扫描与残留进程均为 `0`；主仓库 `HEAD`（`4a2460d3`）与主索引零改动；全部 6 份既往 SHA-256 清单复核 `OK`；现已停写回交 Dev。
