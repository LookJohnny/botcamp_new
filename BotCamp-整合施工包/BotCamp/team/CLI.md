# 只供 Bot 查阅的 CLI 示例

以下尖括号必须替换成实际值。只操作被明确选中的本机项目。先检查本机技能与帮助，确认运行环境和已安装的执行者。长消息用文件工具写好再用 --body-file 或 --spec-file。命令失败或回执不明时按错误给出的恢复指引操作，不擅自重新派发。

### 从 Lead 发一件事

```sh
orca bot list --json
orca orchestration send --to "bot:<Dev实际ID>" --type question --subject "B01 开发并回报" --body-file "<已填好项目路径与范围的工单文件>" --json
```

Dev 交付后回复原来的消息，再由 Lead 把准确的项目、提交和验收目标发给 QA。状态更新不会唤醒另一 Bot。已读、已发送和实际完成分开判断。

```sh
orca orchestration reply --id "<原消息ID>" --body-file "<结论与证据文件>" --json
```

### 三个 Bot 都可以按需调用

每次只选一条，普通任务零调用。先核实项目工作树、任务范围、基准和临时名额。已有工作区用精确的选择器，禁止误用 Bot 自己的主目录。已有执行者先联系对方，禁止在有写入冲突的工作树重复开工。

```sh
orca agent installed --json
orca orchestration worker-start --environment local --worktree "id:<已有工作树完整ID>" --agent codex --spec-file "<只读专项检查工单>" --json
```

需要隔离开发时只由 Dev 使用下例。已有 Git 提交且目标是 Orca 管理的 Git 仓库时才创建子工作树。确认实际基线及项目对应正确。新分支局部改动由 Dev 集成。

```sh
orca orchestration worker-start --environment local --worktree new-child --repo "id:<仓库ID>" --name "bc-b01-web" --base-branch "<提交基线或对应分支>" --agent antigravity --spec-file "<仅限Web目录的开发工单>" --json
```

选用当前实际可用的 codex 或 antigravity。处理 Bot 工作项时按本机协议附 --item 和对应编号，处理已领取的他人问题时按 CLI 帮助关联 --for 与原消息 ID。只读是本工单的限制，权限仍要通过实际沙箱与审批控制。工单最后一行按本机放置指南标明本机及原因。启动后按回执和技能等待 Orca 唤醒。子 Agent 使用注入的任务和派工编号按规定回传 worker_done，禁止拿普通消息替代。若执行方失联，先确认存活和已有结果，避免重复工作。

### 一份足够短的工单

```text
目标与项目绝对路径
基准提交和允许访问的最小输入
只读，或 Dev 明确交给你的可写目录
要验证的一个结果、一个反例和所需证据
只回派工方，不再派工，不外发、不发布
Placement: this machine (local), the BotCamp team is running locally.
```
