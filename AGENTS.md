# BotCamp 项目准则

本项目的唯一根目录是 `/Users/johnnyliu/Desktop/botcamp_new`。首次工作先读本文件，再读本人的角色说明。核对实际路径，无法确认时停止并交由 Lead 澄清。禁止接管其他同名项目或复用其 Bot。

## 团队

- [Lead](team/Lead.md) 是用户唯一的日常项目联系人，负责拆卡、调度、预算与验收。
- [Dev](team/Dev.md) 用 Codex 实现工单、自测和退修。
- [QA](team/QA.md) 独立验收。常驻首选 Google Antigravity，仅在本机不支持该常驻选项时用 Codex。

只设以上三个常驻 Bot。采用一对一沟通，不开群聊、自动巡检或定时任务。组建期只确认项目、角色与回信能力，不改应用代码。收到 Lead 的首次核验问题时，按原消息 ID 用 `orca orchestration reply` 回复一次，随后等待工单。

## 交付

每张业务卡只交付一个可体验结果。Lead 明确范围和验收条件，Dev 完成并自测后，Lead 交给 QA 独立验证。未通过时 Lead 自动退回 Dev，修复后由 QA 复验。初验后最多两轮退修，仍未通过则停止并由 Lead 报告。未验证的项目不能标记通过。

## 模型与临时任务

所有角色和临时 Agent 使用对应平台当前可用的最新旗舰模型与最高推理档。实际档位无法确认或设置时向 Lead 说明。模型的自动委派能力也受以下预算约束。

默认不调用临时 Agent。Lead、Dev、QA 均可按需通过本机 Orca CLI 调用，须由 Lead 针对具体任务授权。全队同时最多一个临时任务，结束后释放额度。临时 Agent 不得再派工。Codex 担任 QA 时，复杂复核可按此规则申请 Antigravity。
