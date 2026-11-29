# IT-B11-D2 原知识owner企业私有资料与版本桥接

候选交付，明确 **STOP**；不是正式接收、完整真实验收或父卡 Done。Linear865-216，唯一 Writer D2；Run `run_ea85fb033593`，Task `task_460ae1a2e0d5`，Dispatch `ctx_1e9335ada290`。注册 Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-KNOWLEDGE-OWNER`，分支 `weiyang86/ITRADE-B11-KNOWLEDGE-OWNER`，起点 `b4e6c0bf523b7fd1b4bb2220fef7345da11ac977`，代码前置 `task_7ff5d61fd112`。候选 SHA 以本次原名本地提交后的回读及 Orca worker_done 为准；不 push。

冻结输入为本基线的 `CONTRACT.md`、`M-owner-plan.md` 及已 STOP 原 D 候选 `c81203f6a2846094b1628ad1f5901a002c2c5abc` 工作区的 `owner.port.ts/types.ts/OWNER-PATCH.md`。仅定向读取原 AiKnowledgeService、检索/引用/CSV 及其原授权服务合同；不改业务 D、原 owner、runtime、Gate、认证/RBAC、schema/migration、registry、锁、环境或队列。

## 精确差异

所有实现均在 `apps/api/src/plugins/aij-ai/knowledge-application/`：

- `owner.ts`：`AiKnowledgeApplicationOwner` 是原 AiKnowledgeService 构造并委托的事务内 helper；不注入 PrismaService、不打开事务、不创建 Job、不调用模型/网络。导出与 D1 结构兼容的 list/create/importFile/read/update/query/source/submitQuestion/listQuestions/readQuestion/citation，以及版本与问答三阶段方法。
- `types.ts/index.ts`：中立原 owner 类型和导出，无业务插件运行时依赖；D1 文档/问题/检索/来源的 ISO wire 与 UTF-16 locations 保持原形状。
- `evidence.ts`：调用原 `retrieveKnowledgeEvidence/knowledgeTerms`，按原句子选择与 400 codepoint 截断生成多个精确 UTF-16 切片；不把拼接 excerpt 冒称连续子串。CSV 位置落在原解析后的 Row N 文本。候选 SQL 先限本人/Workspace/application/enterprise，再原词项 ILIKE 过滤、排序及 501 哨兵；超过 500 匹配候选沿用拒答。
- `owner-schema.proposal.sql`：仅供 root 审查的原 owner 字段、version PK/FK、禁止 UPDATE/DELETE/TRUNCATE 的触发器和范围索引建议。没有执行迁移，没有自动补写普通 Workspace 历史，没有新知识库正文/问题/运行表。
- `owner.test.ts/tsconfig.json`：17 项目标测试及独立 strict 入口；替身校验同 tx、原权限、会话与参数化 SQL 范围，不作为真实 DB/模型/Gate 证明。

原 ORM create 保持原 CUID 和约束，随后在同 tx 参数化写私有元数据与版本；更新锁原行，同时 CAS expectedUpdatedAt + revision，每次 revision+1，updatedAt 至少+1ms，原 AuditLog 同 tx。版本详情/列表先授权并锁定原私有当前文档；普通 applicationCode=null 行不暴露虚构历史。重复 documentCode 保留原 Workspace 唯一约束并报 409。

## root 精确构造和方法

```ts
new AiKnowledgeApplicationOwner(clientAuth, workspaceContext, pluginAccess, parseImport)
```

前三项分别为原服务，使用 `ClientAuthService.assertSessionInTransaction`（获取锁后重检实际时钟）、原 `assertWritePermissionInTransaction`、原 `projectId/assertEnabledInTransaction`；每次调用前后均复核，projectId 必须等于 context.projectId。`parseImport(file)` 为同步、无外部 IO 的 `{content,sourceFilename,sourceChecksum}` port，root 从原 importDocument 抽取同一校验/CSV 实现提供。不得另写解析器或传入调用原 public 方法再开事务的函数。

全部方法的 context 与 D1 KnowledgeOwnerContext 同形，使用外层 Gate 的 **同一个** tx；visibility 只允许 own，claims.sub 必须等于 memberId。每次读写原 document/question 同时约束 Workspace、`applicationCode='ai-itrade'`、`applicationScopeId=enterpriseId`、作者/问题成员，无管理员读取他人分支。外层 Gate 仍由 root 在同 tx 前后复核可信企业归属。

```ts
documentVersions(ctx, documentId, {page, pageSize}): Promise<KnowledgePage<KnowledgeDocumentVersion>>
documentVersion(ctx, documentId, revision): Promise<KnowledgeDocumentVersion>
// Version: {documentId, revision, title, content, status, sourceFilename,
//           sourceChecksum, actorMemberId, createdAt: ISO}

submitQuestion(ctx, {query, idempotencyKey}): Promise<KnowledgeQuestion>
// 仅 queued intent（已有原 citations 字段保存完整 evidence）或空来源 refused；没有 Job。
prepareQuestion(ctx, questionId): Promise<{
  questionId: string; query: string; evidence: KnowledgeSearch;
  sources: readonly {documentId: string; revision: number; updatedAt: string}[];
  aiRunId: string|null; runtimeJobId: string|null; promptVersion: string|null;
}>
bindRun(ctx, questionId, {runId, jobId, promptVersion}): Promise<KnowledgeQuestion>
settleQuestion(ctx, questionId, {
  runId, traceId, status: 'answered'|'failed', answer?, failureCode?
}): Promise<KnowledgeQuestion>
purgeExpiredQuestions(ctx): Promise<number>
```

bindRun 只允许 queued 首次绑定，完全相同的 Run/Job/promptVersion 幂等重放，其余 409；不会覆盖已接受答案。settleQuestion 要求已绑定准确 Run，answered 必须非空且 ≤8000 UTF-8 bytes，failed 必须安全 failureCode；两种终态都只接受完全相同的幂等重放，失败/迟到结果不能覆盖答案。既有 Run/Job/Trace/成本均保留；无伪造零消耗或第二账本。

submit 的 hash 包含 Workspace + applicationCode + enterprise + member + key；不同本人/企业/Workspace 不命中他人结果。applicationContext 仅 `schemaVersion/projectId/enterpriseId/claims{sub,sessionId,tokenVersion}/sources[{documentId,revision,updatedAt,locations[{start,end}]}]/promptVersion`，不含 Token、原文、excerpt、答案或提示词副本；完整 evidence 仍在原 citations 字段，query/answer/trace 仍原字段。

read/list/replay/citation/prepare/bind/settle 会锁并复核 **每一个保存来源** 的本人/范围/active/notdeleted/revision/精确 updatedAt，重新用原算法验证保存引用及位置。版本改变 409；停用/删除/非本人/跨应用范围 404；过期或已 purge 410；原会话失效 401、原权限拒绝 403。失效时不返回旧 query/answer/excerpt。prepare/bind/settle 还复核 intent 捕获的原会话，不能以新会话替代已撤销的模型执行会话。

原 7 天边界保留；列表仅未过期问题，原全局 cleanup 仍可直接清理所有原 Question 的 query/answer/citations，metadata 无正文残留。额外 scoped purge 供 root 按需委托；不得在同 tx 先 purge 再抛 410，否则会回滚清理。

## 验证与已知边界

本 worktree 独立安装依赖，`pnpm install --offline --frozen-lockfile --ignore-scripts` 通过；无锁文件差异，无共享 node_modules。原 schema 的 Prisma client generate 与三项 workspace package 本地声明构建通过。首次完整 strict 因新工作区缺本地 package dist 失败，生成原声明后通过；未修改共享源码。

截至 2026-11-29 21:04 Asia/Shanghai：

| 命令 | 结果 |
| --- | --- |
| `pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/aij-ai/knowledge-application/owner.test.ts` | 17/17 PASS，无 skip/todo；首轮 2 个测试写错权限码，已修正测试为原 `workspace.knowledge.manage/query` 后通过 |
| `pnpm --filter @aij/api exec tsc -p src/plugins/aij-ai/knowledge-application/tsconfig.json --noEmit` | PASS，strict，无 any/ts-ignore |
| `pnpm --filter @aij/api exec tsc --noEmit` | 完整 API 源码 PASS |
| `pnpm exec eslint apps/api/src/plugins/aij-ai/knowledge-application --max-warnings=0` | PASS |
| `git diff --check`（提交前含暂存差异再次检查） | PASS |

目标含 author/app/Workspace 边界、原权限/会话/插件/project、最终撤权回滚、版本 CAS/单调时间/追加及历史、原词项/500 候选边界/emoji/CSV 精确位置、全部来源在所有读取和结果提交阶段失效、范围幂等、7天与 purge、Run/Job/prompt 写一次、失败不覆盖、原 AuditLog 失败回滚。SQL建议的 PK/FK/不可变仅静态检查；替身不是 PostgreSQL 语义、并发锁或真实事务验收。

Git 命令会出现主仓既存 AppleDouble `._pack-*.idx non-monotonic index` 提示，实际 status/rev-parse/diff 返回成功；没有修复或删除主仓文件。

## root 接收与未测项

1. 审查并在受保护测试库实施原 owner schema/migration，更新 Prisma 模型和唯一关系；SQL提案不是已执行迁移。再构造 helper 并让原 AiKnowledgeService 委托，接 D1 port/版本接口/受控 UI。
2. 所有通用旧知识接口、内部 question executor/evaluation/source/citation 必须显式排除 applicationCode 非 null 的私有行；不能仅在新业务路由或 UI 限 author。原全局 expiry cleanup 继续覆盖私有 Question。
3. root 在 Gate 事务外调用固定原 AiCenter Agent，验证原 Run 的 project/workspace/member/agent/input、Job 归属及 Run.jobId，再同 Gate tx 调 bindRun；读取权威结果与 Trace 后同 Gate tx 调 settleQuestion。helper 信任 root 传入的 Run/Job/Trace 授权证明，未自行查验它们，不执行 provider IO。
4. `questionsEnabled=false` 保持关闭，直到 root 完成原32槽/1元预算、真实 Job/Run/Trace、来源失效、撤权/会话、全部拒绝路径与真实来源/历史页面验收。无数据库/凭据/外部数据/真实模型请求；本候选没有启动可访问的新接口或页面。
5. 正式 `verify:task`、registry/队列/父依赖及数据库/HTTP/页面验收由 root 串行处理。本工作区没有 D2 正式 runner 注册，未自行注册或标 Done；本地候选提交仅表示此限定实现和检查已交回。

Writer D2 在候选原名提交并回读 SHA 后停止写入，等待 root 精确接收；不修改父卡依赖，不自动续卡。


## root正式接收补记（2026-11-29）

原Writer已明确STOP且Orca回读exited/released，总控精确接收并作必要合同修复。正式 IT-024-E/run-f5veu2 PASS；真实证据、边界、来源与未测见[M3-integration.md](M3-integration.md)。本地集成SHA及Task以总控回读为准，候选历史未测记录保留、不冒充当时已通过，父卡和负责人接收保持。
