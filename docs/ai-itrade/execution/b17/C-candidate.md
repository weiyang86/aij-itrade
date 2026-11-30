# Admin活动与线索授权查询

- 卡片：IT-B17-C / Linear865-256；Run `run_ea85fb033593`；Task `task_9f9f876f9b3c`；Dispatch `ctx_9e3e79c9a814`。
- Sole Writer：本 Worker；注册工作树 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B17-ADMIN-CAMPAIGN-LEADS`；分支 `weiyang86/ITRADE-B17-ADMIN-CAMPAIGN-LEADS`。
- 开写前实核 HEAD `ff0360e6624081508352d0d44870e4f47defe025`，初始工作区 clean；采用派工精确本地 dev 基线，未改用 origin/dev。
- 状态：**CANDIDATE_READY / STOP**；仅候选代码与范围检查通过，未声称 integrated Done、CODE_VERIFIED 或负责人接收。正式 `verify:task`、registry/队列与 dev 提交由 root 独占；本候选未作“已验证卡片”提交、push、PR 或 merge。

## 本次差异与复用

全部代码只新增在 `apps/api/src/plugins/ai-itrade/admin-campaign-leads/`：

| 文件 | 差异 |
| --- | --- |
| `access.port.ts` | 原 `admin-ledger/access.port` 原样类型/DI token 复用；仅新增原发布 owner 的同事务只读 validity port |
| `contracts.ts` | C/D 导出分页、目录、活动、线索与审计 wire types，稳定原记录 ID、ISO UTC、明确 nullable/枚举 |
| `dto.ts` | 严格 server selection；拒绝权限、project/Workspace、actor、contacts/export 等自报字段及重复参数/非规范页码 |
| `queries.ts` | 原业务表和 AuditLog 的参数化只读最小投影、完整 project/enterprise/Workspace 绑定、同 CTE count/page 与稳定排序 |
| `serializers.ts` | 响应字段 allowlist；联系人固定掩码；准确版本内容与历史/当前发布状态分离 |
| `admin-campaign-leads.service.ts` | 每请求原 gate；分别 campaign/lead 权限；同 tx 原 validity owner；DB/commit 错误安全 503 |
| `admin-campaign-leads.controller.ts` | 六个固定 GET 与一个 kind 选择目录 GET；复用原 guard/filter/cache/audit metadata |
| `contract.samples.ts` | 合成输入经真实 serializer 的非空、空、详情与错误样本工厂 |
| `admin-campaign-leads.test.ts` | 16 项目标测试；原 JWT/Admin/Permissions Guard、ValidationPipe、ExceptionFilter 与模块实际代码 |
| `tsconfig.json` | 继承原 API strict 配置，只检查模块及其真实 import 图 |

另仅新增本候选文档；没有数据库、schema、migration、manifest、lockfile、公共 owner、host、routes registry、权限登记、样式、环境或 dev 修改。SQL 只在本模块，无 INSERT/UPDATE/DELETE；未新建影子数据或身份 owner。

复用来源均为已迁入业务基线 `ff0360e6624081508352d0d44870e4f47defe025`：`admin-ledger/{access.port,dto,queries,admin-ledger.controller,admin-ledger.service}.ts` 的原 gate、严格选择/参数化分页模式；`ai-itrade.guards.ts`、`admin-entry-audit.ts`、`ai-itrade-exception.filter.ts` 的原认证/权限/审计和响应机制；`campaigns/`、`campaign-review/`、`campaign-publication/`、`leads/` 的真实已保存版本、枚举、关联及原审计变体；`apps/api/prisma/schema.prisma` 的定向原表字段。没有访问或写入只读 Foundation 源仓，没有改写来源/许可声明；新增的是 iTrade 业务差异，不构建第二套通用后台。

## 冻结的 producer 合同

全局 `/api` 前缀下：

| GET | query | payload |
| --- | --- | --- |
| `/admin/plugins/ai-itrade/campaign-leads/enterprises` | `kind=campaign\|lead` | 原 `EnterpriseDirectory` |
| `/admin/plugins/ai-itrade/campaign-leads/campaigns` | `enterpriseId,page,pageSize,status?` | `Page<CampaignSummary>` |
| `/admin/plugins/ai-itrade/campaign-leads/campaigns/:id` | `enterpriseId` | `{campaign,template,sourceResult}` |
| `/admin/plugins/ai-itrade/campaign-leads/leads` | `enterpriseId,page,pageSize,campaignId?,status?` | `Page<LeadSummary>` |
| `/admin/plugins/ai-itrade/campaign-leads/leads/:id` | `enterpriseId` | `{lead}` |
| `/admin/plugins/ai-itrade/campaign-leads/:kind/:id/audit` | `enterpriseId,page,pageSize`，kind=`campaigns\|leads` | `Page<AuditMetadata>` |

分页默认 1/20，上限 page=1,000,000、pageSize=50。Campaign 原状态仅 `draft`，status 只接受它；Lead 原状态 `new|contacted|qualified|closed`。Review 原真实决策为 `pending|approved|returned`，初次草拟的 rejected 已在源码核对后纠正并通知 root，不引入新状态。成功 payload 由原全局 interceptor 包为 `{success:true,data,message:"ok"}`；错误原 filter 输出 400/401/403/404/409/503 安全 envelope。

Campaign 保留 current task revision 与选定 `sourceTaskRevision/generationId/resultRevision`；正文只读取原 campaign 当前版本的三个 template 字段与精确 saved result version text，绝不查询 prompt/private input。最新 review/publication 提供准确原 ID、campaignRevision、时间与 reviewer metadata；publication `historicalState` 和原 owner `currentValidity` 分离，未接 owner 时为 `unknown/unavailable`，历史 published 不等于当前有效。每页最多 50 次原 owner 调用，无本模块 parent SHARE 锁。

Lead 只投影稳定 ID、版本/状态/时间/synthetic、字段存在性布尔值和当前版本 followup actor/time；应用层从未接收原联系人值，输出固定 `maskedName="***"`、`maskedEmail="***@***"`、`maskedPhone="***"`，缺失则 null。无公司、留言、备注、dedup、IP、headers、public token 或任意外部 URL。Lead 响应不嵌 campaign 正文；读取正文必须另走 campaign 专属权限 API，Campaign 列表也不查询 Lead count/content。

实际 serializer 样本已生成到此工作树模块内忽略目录 `.artifacts/producer-samples.json`，并通过 root 转给 D；该文件是合成输入的 producer 结果加原 envelope 格式，不是数据库/HTTP 成功证据。`contract.samples.ts` 是可再生输入/调用，`contracts.ts` 为导出类型源；root/D 必须在集成后验证真实响应消费。

## root 最小装配建议（本候选未越界实施）

1. 注册 `AdminCampaignLeadsController`、`AdminCampaignLeadsDirectoryController` 与 providers `AdminCampaignLeadsService`、`CampaignLeadsDirectoryGuard`；提供原 `ITRADE_ADMIN_BUSINESS_ACCESS`。
2. 原 Admin gate 明确允许两个独立权限 `plugin.ai-itrade.campaign-ledger.view`、`plugin.ai-itrade.lead-ledger.view`，每请求复核 SysUser/session、显式 enterprise grant 与对应 permission；detail/audit selection.recordId 是真实 campaign/lead ID，原 owner 绑定 active marketing parent，无 ClientMember 借身、角色推断或项目全局放权。
3. 原 `rememberAdminEntry` 接受新 kind=`campaign|lead` 与对应 permission；固定 GET 复用原 metadata。单目录 URL 的 guard 为每请求创建独立权限 metadata handler 并调用**原 ITradeAdminGuard**，不变更共享 handler、不使用权限 union；无效目录参数也先经过原认证。
4. 原 AuditLog 写入保持当前 owner；campaign permission 的资源 type 建议 `marketing-campaign`，lead permission 用原 followup 已有 `marketing-task-lead`，resourceId=真实 child ID。C 已按此精确读取 admin 事件；原 business 事件另按 `marketing-task` parent+`request_summary.campaignId/leadId` 及已知 action 精确读。创建活动未存 child ID、公开 lead-submit 只存 publication ID 的历史事件不能可靠归因，故不展示；不以 CID 或共享 parent 猜归属。所有读取都另外约束原 workspace/project/enterprise，CID 只允许安全格式，绝不返回 requestSummary/before/after/IP/path。
5. 绑定 `ITRADE_ADMIN_PUBLICATION_VALIDITY.current(scope,{campaignId,publicationId})`：同 tx 调原 `CampaignPublicationService.withPublished` 抽出的唯一完整规则；端口返回 `valid|invalid` 与 `current|withdrawn|source-unavailable|source-changed|review-unavailable|actor-unavailable|unavailable` safe reason。不得复制新 SQL 有效性规则；保留原 member→parent 锁顺序。缺绑定 unknown；owner 查询/事务失败拒绝 503；矛盾 valid/withdrawn、未知 reason 也拒绝。
6. 公共权限/菜单/路由与 registry/正式 verify、DB/真实 HTTP/页面由 root 独占，不能把本候选通过证据替代真实集成；D 显示源链接时仍由目的 API 执行其独立权限。

## 验证与证据边界

| 命令/检查 | 结果 |
| --- | --- |
| `node -v` / `pnpm -v` | v24.21.0 / 10.0.0，未升级 |
| `pnpm install --frozen-lockfile --ignore-scripts` | exit 0；独立本工作树依赖，lockfile 未改 |
| `pnpm --filter @aij/api exec prisma generate --schema prisma/schema.prisma` | exit 0；原 prisma.config 无 dotenv/连接 hook，仅生成本工作树 Client 6.19.3，未执行 DB |
| `pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/admin-campaign-leads/admin-campaign-leads.test.ts` | exit 0，16/16 pass，0 skip/cancel/todo |
| `pnpm --filter @aij/api exec tsc -p src/plugins/ai-itrade/admin-campaign-leads/tsconfig.json --noEmit` | exit 0，strict |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/admin-campaign-leads --max-warnings=0` | exit 0，0 warnings |
| diff/路径检查 | 仅上述模块与本文；ignored `.artifacts/` 保留 git sidecar stderr 与合成样本，不进入交付 diff |

测试执行真实 Prisma.Sql 构造、严格 DTO、allowlist serializer、原 Guard/ValidationPipe/Filter。SQL 执行和 AdminBusinessAccess/validity/事务提交为 doubles，证明参数范围、逐请求回到 gate、功能权限分离、空页 total、稳定分页、联系人最小投影、失败不返回数据、无父正文借权与同 tx 端口调用。JWT 拒绝测试执行**原 JWT/Admin/Permissions Guard**及实际合成 JWT 签名/验证，匿名/ClientMember/其他产品声明在身份/权限查询之前 401；AuthService/PermissionsService 数据查询为 doubles，未把它称为真实 grant 或会话 DB 验收。原 Filter 实际覆盖 401/403/404/503 安全错误 envelope。

最初测试 harness 的 ExecutionContext 局部替身类型转换曾导致 TS2352；已修正并重跑目标测试、strict/lint 均通过，无未解决测试失败。没有运行全库历史测试、重型 build、DB query/migrate/seed、付费模型/网络调用、私有 `.env`、真实凭据或共享 uploads/node_modules；没有启动 API/Web，因此无可声称已运行的访问地址。

**NOT_RUN / 剩余 root 验收**：正式 `verify:task` 与 registry/队列状态；原 grant/permission/session DB 每请求及撤权真实路径；原 publication owner 真接线与锁序；实际 PostgreSQL SQL/分页/审计成功与拒绝；原 interceptor 的真实 HTTP envelope 与 D 消费、真实页面。未注册新卡或修改父依赖；原 parent blockedBy 不变。

人工验收需在 root 隔离测试环境：分别 campaign-only、lead-only 与显式 enterprise grant 的原 SysUser 验证七类 GET；跨 enterprise、无 grant、撤权、匿名、ClientMember 与异产品 token 均拒绝；查看选定旧 source/current revision、returned review、historical published/current invalid/unknown、withdrawn publication 下历史 lead 与空页；确认线索联系掩码和无备注/私有内容，lead 无 campaign 正文；查询失败/审计失败为 503；检查原 AuditLog 安全 metadata 以及 D 的真实生产响应消费。

Writer 交接：完成本文件最后差异检查后发送 worker_done，明确 **STOP**，不再写入或继续其他卡。Root 只有在收到 STOP 后才接收本候选；候选不能独立解除真实集成依赖。

Root接收：Writer明确STOP/released，保留未提交patch候选sha256 cba0f5f1815c36b3250a60a25635e47e4aae1238c2f7f03918d29deb971bac3f；未编造Worker候选Git SHA。精确应用11文件后正式IT-039-B/run-1evPaU PASS（16目标/strict/lint），root按正式全名本地提交；DB/HTTP/native由M1/M继续，独立卡仍不Done。
