IT-B11-A 企业营销版本独立审核闭环

Linear865-210，唯一Writer A。Run run_ea85fb033593，来源29f5c7576ac38a953eef5c35276038c0809deeac；前置task_448734872ff0。B11开工20:01:26，硬截止2026-11-30 06:00；本片目标60–90分钟，最长2小时，超时缩小交回。你的目标是实现，不是重复B8只读核验：负责人已明确允许campaign专用ClientMember独立审核状态，原Foundation仅只读。

允许新增 apps/api/src/plugins/ai-itrade/campaign-review/**、apps/web/app/ai-itrade/_components/campaign-review/**，以及 docs/ai-itrade/execution/b11/A-candidate.md。仅这些路径。禁止原campaigns/BusinessAccess/认证/Workspace原owner、公共路由/host/SDK、schema/migrations/registry/lock/env/正式队列；SQL建议放允许新目录。root负责共享装配/权限/DB/真实HTTP。不得读复制凭据、接DB、真实模型/外部消息/私有运行配置；独立依赖，不共享node_modules。

先读主仓 /Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/docs/ai-itrade/execution/b11/CONTRACT.md 完整C1，这是冻结输入。重点：原campaign.status保留draft，绑定不可变版本+来源+hash的专用申请/决策；独立review permission不由operate推导；创建者/提交者均不可自审；原父记录范围不扩大；原tx/CAS/idempotency/AuditLog。原token结构兼容port，固定事件由root扩展。你写业务状态、DTO/Controller、最小受控审核组件和必要目标测试，不写新通用审批/身份/授权/审计真值。

参考原campaigns service/controller/DTO及营销组件的纯文本、clientApi、SideEffectFence、no-store、拒绝与Origin/CID风格。版本变更旧批准失效，迟到和身份变化不得渲染/提交旧结果；409保留输入。UI props按C1。尽早通过Orca报告表/port/DTO最终合同给root，B后续依赖它。

验收先目标测试、局部strict及定向lint（Node24/锁pnpm），覆盖成功/退回、自审、无权/跨范围、旧版本、重复提交、并发决策/审计回滚和UI状态/键盘。替身不算真实联调。目标未过交失败不伪报成功。候选按首行正式名称本地提交，仅精确允许diff，交SHA/测试/精确diff/未测/明确STOP；不改Linear状态/父依赖、不push。你收到dispatch后自主推进，合同冲突用Orca ask，未知不能擅改共享文件。

Placement: this machine (local), the user named it.
