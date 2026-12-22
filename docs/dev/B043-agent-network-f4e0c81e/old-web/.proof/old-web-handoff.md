# B04.3 隔离浏览器回归

交付范围见 web-test-hashes.json 中的七个测试。原 base.browser.ts、b042-guards.browser.ts 未改。辅助夹具、只读观察工具与 network-site.ts 由其他分支提供，本次不交付。没有改动主工程或执行 Git 写操作。

## 复现与证据

先在独立工作副本中执行 `node node_modules/vite/bin/vite.js build`。每组以副本下独立 TMPDIR、BC_EVIDENCE 和本地 PORT=0 启动。测试运行结束后，Chrome 和服务由测试自行关闭。

- red.log 记录首批旧测试 1 项过、19 项失败。red-guard.log 记录 B04.3 旧测试 3 项过、40 项失败。red-r1.log 单独复现旧入口未获助手授权无法自动生成稿件。
- green.log 对应 `node --test --test-concurrency=2 tests/{base.browser,workspace.browser,b03.browser,b041.browser,b042.browser,b042-guards.browser,web-proposal.browser}.ts`，22 项通过，退出码 0。
- guards.log 对应 `node --test tests/b043-browser-guards.browser.ts`，4 项通过，退出码 0。
- r1-actions.log 对应 `node --test --test-name-pattern='S17-A6|private chat draft|cancel, change scope|late responses' tests/b043-r1.browser.ts`，29 项通过，退出码 0。
- r1-reviews.log 对应 `node --test --test-name-pattern='across retry states|explicit scope|synthetic CLI responses|word count and sending' tests/b043-r1.browser.ts`，10 项通过，退出码 0。两组 R1 用例标题去重共 39 项，复核观察器记录 38 次独立核账。
- tsc-web.log 和 tsc-r1-final.log 分别对应 `node_modules/.bin/tsc -p .proof/tsconfig-web.json` 与 `node_modules/.bin/tsc -p .proof/tsconfig-r1.json`，均为 0。旧副本全量 tsc-all.log 退出码 2，尚有 b042.test、b043-evidence.test、b043-questions-r2.test 导入已删除的语义模块，交由对应分支处理。
- green-evidence 与 r1-evidence 保留截图和相关业务证据。客户端使用 Chrome 159.0.8154.113，窄屏触摸由浏览器模拟。

## 断言口径

旧的自然语言识别、自动分流、改写质量及复核判断不归前端测试下结论。保留混合指令和独立原句样本，验证明确选择动作、字面文本、选区、原稿版本、授权资料、同键重试、断网和迟到响应、401 与 403、预览取消、回执与原件。助手由独立沙箱进程预置合成回复，按实际 stdin 和 SQLite 结果核账，不读取用户本机助手配置。未使用真实助手或付费接口，未做正式验收、压测或实机触摸测试。
