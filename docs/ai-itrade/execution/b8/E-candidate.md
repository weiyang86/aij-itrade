# IT-B8-E 站内消息投递与本人收件箱闭环 — 候选交接

状态：TARGET_VERIFIED_CANDIDATE，待总控装配与正式真实验收；不等于 CODE_VERIFIED / OWNER 接收。唯一 Writer E；Linear865-189；Run `run_ea85fb033593`；Task `task_73e1f9b79a98`；Dispatch `ctx_6ac6e9f93749`；注册 Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B8-INAPP-INBOX`；分支 `weiyang86/ITRADE-B8-INAPP-INBOX`。起点业务 `8ff93eb480c20c3dd3e8660f93968e923bf4ee8b`，Foundation 只读来源 `224a2d3735ca20579b1fe2603bfb228b07a51c16`。本地候选提交标题逐字使用本卡派工名，实际 SHA 由交接消息与 `git log -1` 回读；不 push。

## 本次差异和复用依据

仅增加 `apps/api/src/plugins/aij-notification/in-app/`、`apps/web/app/components/client-inbox/` 和本记录。先核对原 `notification-provider.ts`、`notification-delivery.service.ts`、`notification-runtime.module.ts`、B5 `smtp/`、原 ClientAuthGuard/ClientRequest、原事务会话复验、PluginRuntimeAccessService，以及 admin-clients 的原 namespace OR 归属合同。原 in_app 没有实现；最小补充仍归原 aij-notification owner。

API目录包含原 NotificationProvider 实现（channelType=in_app / requiresSecretRef=false）、参数化 SQL 收件箱 store、结构 access/audit ports、本人收件箱 controller/service、strict手动DTO、27目标测试与共享建议 README。消息只允许固定泛化任务文案 `IN_APP_TASK_NOTICE`；无企业原文、模型正文、SecretRef、Token、文件路径、HTML或通知链接。receipt 是收件箱 UUID；同 project/job idempotencyKey 校验 messageId/recipient/title/body，重试复用同 UUID；不复制 RuntimeJob status/attempts/deliveredAt，不创建另一套队列或投递真值。

Client GET list 仅 summary/分页，GET detail 纯文本，PATCH read 显式空JSON；原 Guard、Origin/cross-site fence，每次可信claims交原access port事务复验，WHERE project/recipient限定。read 首次时间锁定且幂等；原AuditLog port同事务，审计后最终原会话/插件复验；失败回滚且仅固定安全错误。ports 的真实原owner adapter、共享 module/schema/route/业务 producer 均留总控串行装配，精确签名/SQL/Prisma/权限与 producer 建议见 [API README](../../../../apps/api/src/plugins/aij-notification/in-app/README.md)。无匿名/任意producer写入endpoint。

Web目录包含受控 ClientInbox（原 api / identityKey / readOnly）、列表/筛选/详情/标已读/刷新/分页/空/失败、身份key重建、取消与旧响应围栏、8秒超时非伪401、局部CSS、17目标测试与README。复用原 API_URL 包含 `/api` 的 SDK合同，组件路径为 `/client/notifications/in-app`。纯React文本节点，无HTML/外链/自动跳转。未写公共导航、全局样式或宿主页面；只读不写，成功按服务器 readAt显示，不乐观假成功。

## 验证命令与实际结果

独立本 Worktree Node `v24.21.0`、pnpm `10.0.0`；`pnpm install --frozen-lockfile --ignore-scripts` 成功（独立node_modules，无manifest/锁变化），`pnpm --filter @aij/api exec prisma generate --schema prisma/schema.prisma` 只生成本地client；原 prisma.config.mjs明确无dotenv/连接钩子，未读私密env。原 Next16.4.5本地 `use-client`/Server and Client Components 指南已读，组件在Client宿主传函数props。

```sh
env TS_NODE_PROJECT=apps/api/src/plugins/aij-notification/in-app/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/aij-notification/in-app/in-app.test.ts
# PASS 27 / fail 0 / skip 0
node --test apps/web/app/components/client-inbox/client-inbox.test.mjs
# PASS 17 / fail 0 / skip 0
pnpm exec tsc -p apps/api/src/plugins/aij-notification/in-app/tsconfig.json --noEmit
pnpm exec tsc -p apps/web/app/components/client-inbox/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/plugins/aij-notification/in-app apps/web/app/components/client-inbox --max-warnings=0
git diff --cached --check
# 最终各 exit 0；首次lint发现测试局部unused，修复后通过。
```

API目标证明Provider注册/固定输入拒绝、幂等与输入一致性、交付审计失败/最终recipient失败回滚、list/get/read审计后复验、read幂等、strictDTO、原Guard装饰登记/Origin、SQL值绑定/限定project与recipient/读写锁与NULL readAt。事务和身份port是替身：不把测试中的“撤销/跨项目”断言冒充原数据库权限/原认证真实通过。Web测试实际React19.2.6 SSR与实际View事件，证明模型请求和显示状态、只读、文本转义、错误/空态、旧响应/旧401/旧read receipt丢弃与取消/超时不伪401；不是浏览器或HTTP证据。

没有运行 `verify:task`（正式registry及DB/真实链路属总控），没有重型构建/全套认证重跑。B5 SMTP、原Webhook和原RuntimeJob未改，未重复无风险门禁。没有DB连接/迁移/seed、真实HTTP、模型/付费请求、任何外发；未复制读取.env.local/私有test配置/凭据，未共享原node_modules，未动Foundation，未push/PR/merge/发布。

## 总控剩余与真实验收入口

总控审查唯一表SQL/Prisma、反向relation与索引/check并经目标保护迁移；按README封装原ClientAuth/namespace recipient/PluginRuntimeAccess/AuditLog ports，注册原provider registry（保留B5 SMTP/Webhook）与controller，固定Client宿主/导航。本人收件箱无需新Workspace权限或自报project/memberId，root可按现有Client能力登记固定入口；enabled plugin和本人范围仍后端每次验证。

在一条已授权原业务任务事务内调用原 `requestDelivery(scope.tx, ...IN_APP_TASK_NOTICE)` 并带原correlationId，实际消费Outbox→RuntimeJob→此Provider后，本人登录看到消息→打开（不自动已读）→显式标read→刷新/重登保留原readAt。故障重试验证同UUID/无重复，收件人停用、跨人/项目、插件停用、旧会话撤销、匿名/Origin/未知DTO拒绝，以及原AuditLog故障回滚/无body；确认该链路没有直接insert或直接Provider调用代替原异步生产。

root实际1440/390/键盘验收：筛选/翻页/详情/已读/刷新/空/失败/只读，身份切换旧响应不污染新用户，取消不清宿主草稿，所有焦点可见。Worker没有启动任何访问地址，不能提供“已运行页面”承诺。此独立通知能力不代表人审工作流/营销发布或父115完成；营销因缺可信审核owner继续禁用。

STOP / released：本候选目标验证和本地提交完成后唯一Writer E停止写入，交付给总控精确接收；下游必须依赖总控真实集成Task，不能把本WorkerTask完成当正式集成。候选交接无产品运行硬阻塞，剩余均为明确总控装配与真实验收；Git命令出现共享对象目录macOS `._pack*.idx non-monotonic index`提示但均正常exit0，未擅自删除/修复共享Git对象。
