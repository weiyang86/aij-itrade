# IT-B11-A 企业营销版本独立审核闭环

状态：LOCAL_CANDIDATE_VERIFIED / ROOT_INTEGRATION_PENDING。本记录是候选交接，不代表真实联调、正式 `verify:task`、负责人验收或发布通过。Writer A 在本地候选提交及 worker_done 后明确 STOP，不再写入；root 接收后串行装配及验证。

- Linear865-210；Run `run_ea85fb033593`；Task `task_0f93d1dc5975`；Dispatch `ctx_2265447dc54f`。
- 注册工作区 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-CAMPAIGN-REVIEW`，分支 `weiyang86/ITRADE-B11-CAMPAIGN-REVIEW`。
- 起始及来源 SHA `29f5c7576ac38a953eef5c35276038c0809deeac`，前置 `task_448734872ff0`。候选提交 SHA 随 worker_done 精确交回。
- 冻结依据：主仓 `docs/ai-itrade/execution/b11/CONTRACT.md` 完整 C1；root 消息 `msg_5965d03e5b37` 确认 API 路径、current 来源规则及 Gate 装配责任。

## 本次差异及复用

仅新增 `apps/api/src/plugins/ai-itrade/campaign-review/**`、`apps/web/app/ai-itrade/_components/campaign-review/**` 及本文件。后端新增结构兼容端口、严格 DTO、Controller、业务 Service、SQL 建议、目标测试和局部 tsconfig；前端新增原 ClientApi/SideEffectFence 适配、受控状态、审核组件、局部样式、目标测试和局部 tsconfig。没有修改原 campaigns、BusinessAccess、认证/Workspace owner、公共路由/host/SDK、schema/migrations/registry、锁文件、环境、正式队列或 Foundation。

原 `campaigns` 的冻结来源已核对：`business-access.port.ts`、`campaigns.dto.ts`、`campaigns.controller.ts`、`campaigns.service.ts` 与原不可变草稿 migration。直接复用原 `ITRADE_BUSINESS_ACCESS` token、BusinessScope/tx、营销输入校验、ClientRequest、Guard、异常 filter、Origin 校验及 entry-audit metadata；原 Gate 仍唯一持有身份、父记录范围、会话、权限、事务和 AuditLog。UI 直接复用原 `PrivateCampaignTemplate` 的纯文本模板组件及原 ClientApi/SideEffectFence，不创建 Admin 外壳、通用审批引擎、身份系统或审计账本。

## 精确业务及数据库合同

原 `ai_itrade_campaign.status='draft'` 不变。申请不可变，唯一 `(campaign_id,campaign_revision)`；退回后须保存新的活动版本再申请，不覆盖旧申请或旧决定。申请绑定 campaign revision、source record、generation、source task revision、result revision、原创建者、提交者、synthetic、模板快照及哈希；决定独立不可变，一个申请最多一个，`decision_revision=1`。

SQL 仅是 `apps/api/src/plugins/ai-itrade/campaign-review/schema-proposal.sql`，**未执行**。root 审查后迁入正式 migration：

- `ai_itrade_campaign_review`：`id,project_id,enterprise_id,campaign_id,campaign_revision,source_record_id,generation_id,source_task_revision,result_revision,template_hash,template,synthetic,created_by_member_id,submitted_by_member_id,submitted_at,idempotency_key,request_hash`。
- `ai_itrade_campaign_review_decision`：`review_id` 主键，`project_id,enterprise_id,decision_revision,decision,reason,reviewer_member_id,decided_at,idempotency_key,request_hash`。
- 外键引用原 member、scoped record、campaign version、task version、result version；插入 trigger 核对绑定和当前源，决定 trigger 拒绝创建者/提交者自审；两表 UPDATE/DELETE/TRUNCATE 均拒绝。无需新身份/审计真值。
- `template_hash` 精确规范为 `SHA256(UTF8(JSON.stringify({heading:t.heading,body:t.body,ctaText:t.ctaText})))`，字段顺序固定，不使用 PostgreSQL jsonb 文本格式计算。Service 导出 `campaignTemplateHash`。JSON 值沿用原安全模板，不含 URL/HTML 字段；HTML 字符作为普通文本保留和转义。
- current 要求原 campaign revision、源绑定、synthetic/creator 和模板仍相同，当前 marketing task revision 等于 source_task_revision，绑定 generation 的当前 result_revision 等于 result_revision，generation 仍 succeeded。Service 写入前锁定 c/t/g 至事务结束，重复当前来源校验；版本/源改变返回 409。历史决定保留且 `current=false`，不能授权新发布。
- 提交幂等键按 project/enterprise/member/key 哈希绑定负载；决定幂等键同范围绑定 actor 和完整 CAS/decision/reason。相同键相同负载重试复用，异键重复申请、冲突负载、迟到/并发决定拒绝，永不改写已决定记录。

## root 装配及 B 精确接线

`CampaignReviewBusinessAccess` 使用原 `ITRADE_BUSINESS_ACCESS` token；`run(request,'view'|'operate',{enterpriseId,kind:'marketing-task',event,campaignId?},operation(scope))`。scope 为原 BusinessScope 加服务器解析的 `recordId`。事件固定为：

| 事件 | action | selection |
| --- | --- | --- |
| `marketing-task.campaign-review-submit` | operate | enterpriseId + campaignId |
| `marketing-task.campaign-review-list` | view | 仅 enterpriseId |
| `marketing-task.campaign-review-read` | view | enterpriseId + campaignId |
| `marketing-task.campaign-review-decide` | operate | enterpriseId + campaignId |

root 必须在原 Gate 的同一事务授权前后为 decide **额外 AND** 原 Workspace RBAC `plugin.ai-itrade.campaign.review`，不能从 operate 推导。review 权限不能扩大原父记录范围，列表 SQL 在分页前继续原 owner/assignment/enterprise 规则。模块内同时拒绝当前 ClientMember 等于申请原创建者或提交者。Controller metadata 指向原 entry audit；`:id` 是 reviewId，失败入口应从 body/query 的 `campaignId` 解析原父记录，不把 reviewId 当父记录。POST 审计 method/CID 和失败拒绝沿用原 owner，由 root 扩展固定词汇。

实际基址 `/client/plugins/ai-itrade/campaign-reviews`，Controller `CampaignReviewController`，Service `CampaignReviewService`：

| 请求 | 严格 DTO |
| --- | --- |
| POST 基址 | `{enterpriseId,campaignId,expectedRevision:1..1000,idempotencyKey:16..128}` |
| GET 基址 | `{enterpriseId,page:1..1000000=1,pageSize:1..100=20}` |
| GET `/:id` | `{enterpriseId,campaignId}` |
| POST `/:id/decision` | 提交 DTO 加 `{expectedDecisionRevision:0|1,decision:'approved'|'returned',reason:trimmed 1..2000}` |

仅分页 query 接受规范十进制字符串转换。写入 revision 必须 number；actor、reviewer、owner、workspace、权限、状态及模板/hash 等额外 HTTP 字段全部拒绝。写入口保留原 Origin 要求；四个响应均 `private, no-store`。

响应 `CampaignReview`：`id,enterpriseId,campaignId,campaignRevision,taskId,generationId,sourceTaskRevision,resultRevision,templateHash,template,synthetic,createdByMemberId,submittedByMemberId,submittedAt,status:'pending'|'approved'|'returned',decisionRevision:0|1,decision:null|{decision,reason,reviewerMemberId,decidedAt},current:boolean`。list 为 `{items,total,page,pageSize}`，不返回内部幂等键/请求哈希。

B 可注入同一 `CampaignReviewService` 并在其**原 Gate.run 的同一事务内**调用 `requireApprovedSnapshot(scope,reviewId,campaignId,expectedRevision)`。此方法重复可信父范围、锁定 c/t/g、核对完整不可变来源/模板/hash、当前版本及 approved 决定，返回准确安全快照；不能把 HTTP detail 或客户端 current 当作发布授权。B 后续发布/撤回和公开留资不在 A 范围，仍须其独立 owner 验证，不能开放 draft/returned/过期批准。

## UI 合同及行为

导出 `CampaignReviewPanel`，props 严格按 C1：`enterprise:{id,name,synthetic}|null`、`sessionKey`、`permissions:{view,operate,review}`、`api:CampaignReviewApi`。宿主用 `createCampaignReviewApi(existingClientApi,existingSideEffectFence,onDenied)` 创建适配。api 的 `draft` 直接读取原 campaign detail，其余映射上述接口；所有请求 no-store，沿用原 CSRF/CID/cookie，不自行读取凭据。

仅企业 ClientMember 切片：读取真实服务器草稿后提交其准确 revision，列表打开申请核对安全快照，独立 review+operate 才能决定。展示合成标记、源版本、hash、创建者/提交者、意见及历史失效状态。原生 label/input/form/fieldset/radio/button 支持键盘，390px 布局单列且 hash 换行。401/403/404 清除可见数据并等待宿主重新验证；409 保留意见/选择，显式重读后再提交；未知写入结果冻结原输入并使用原幂等键重试。session/enterprise/API/权限变化创建新 store，迟到成功和迟到 401 不可渲染或撤销新身份；列表刷新同步选中项的 current 状态，失效版本不能再决定。

## 本地验证结果

环境 Node `v24.21.0`、pnpm `10.0.0`。本工作区独立 `pnpm install --frozen-lockfile` 完成，未共享 node_modules，锁文件无差异。用未使用的假连接值只生成当前 schema 的本地 Prisma Client，工具明确跳过 env 加载，未连接 DB。

```sh
TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/campaign-review/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/campaign-review/campaign-review.test.ts
node --test apps/web/app/ai-itrade/_components/campaign-review/campaign-review.test.mjs
pnpm exec tsc -p apps/api/src/plugins/ai-itrade/campaign-review/tsconfig.json --noEmit
pnpm exec tsc -p apps/web/app/ai-itrade/_components/campaign-review/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/plugins/ai-itrade/campaign-review apps/web/app/ai-itrade/_components/campaign-review --max-warnings=0
git diff --cached --check
```

后端目标 14/14、前端目标 13/13、两项局部 strict、定向 lint 及差异检查全部通过。覆盖成功/退回、自审、Gate 拒绝/缺少可信父/跨范围 SQL、旧活动及源版本、绑定篡改、重复申请/决定、CAS、并发唯一赢家、审计失败不提交、B current-approved 内部端口、Origin/no-store、UI 409/未知结果/撤权/迟到身份/空加载失败/只读/表单事件。并发和审计回滚使用有提交/丢弃状态的事务替身；UI 键盘为原生结构与事件测试，**均不冒充真实 DB、RBAC、AuditLog 或浏览器联调**。

首次 strict 因全新依赖尚未生成 Prisma Client 失败，生成后通过；首次目标测试误用非 hoisted ts-node 路径未启动，修正为根 node_modules 后通过。底层 Git 对已有 AppleDouble `._pack-*.idx` 有 non-monotonic warning，但状态/diff/提交可正常读取；A 未改动共享 `.git`。

## 未测、依赖及人工验收

- root 负责原 Gate review 权限同事务前后检查、事件/entry-audit、Controller/Service provider、schema/migration、宿主路由/权限 UI 装配；候选目录单独存在不构成可运行产品。
- 未访问私有配置、凭据、真实 DB/模型/外部消息，未启动服务；无可宣称已运行的新页面或访问地址。SQL 建议未执行。正式 `verify:task`、真实 HTTP 成功/401/403/404/409、DB 并发/审计回滚、1440/390 实开及浏览器键盘由 root 完成。
- root 人工验收：在隔离库核验连接后应用审定迁移；ClientMember 创建者提交，独立且原父范围已授权的 reviewer 打开原快照批准/退回；创建者/提交者自审、仅 operate、无父范围/跨企业全部拒绝；重复键不新增，双方并发一个决定；模拟审计写失败后查库无新决定；推进活动/任务/结果版本后旧批准 current=false 且 B 拒绝发布；UI 409 保留意见，身份切换及迟到拒绝不带出旧数据。
- 下一依赖：root 完成 A 集成 Task 正式验证后，B 依赖真实集成 Task ID 再使用 current-approved 端口。A 不修改 Linear 状态、原父依赖、正式队列，不 push。

交接：仅候选允许路径，正式任务原名一次本地提交，SHA/精确 diff/验证摘要见 worker_done；Writer A 明确 STOP，root 唯一后续集成 Writer。
