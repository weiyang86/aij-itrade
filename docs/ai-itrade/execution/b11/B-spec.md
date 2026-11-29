IT-B11-B 审核版本标准活动发布与撤回

Linear865-214，唯一Writer B，Run run_ea85fb033593。起点最新已验证业务dev b4e6c0bf523b7fd1b4bb2220fef7345da11ac977，代码前置task_7ff5d61fd112。A候选0268ef71e3efab4e342d3f7e05b8f22c0570fb3e已明确STOP/root --no-commit精确接收，正在真实集成；你按冻结合同独立实现，不把A worker完成当真实发布门禁。目标60–90分钟最长2小时，批次截止2026-11-30 06:00。

只允许新增 apps/api/src/plugins/ai-itrade/campaign-publication/**、apps/web/app/ai-itrade/_components/campaign-publication/** 及 docs/ai-itrade/execution/b11/B-candidate.md。不改A/原campaigns、Gate/共享types/认证/RBAC/原owner、公共路由/host/schema/migration/registry/锁/env/正式队列。SQL建议放本目录，root审查/执行。不DB/私有配置/凭据/真实模型/外部消息，不共享node_modules，Foundation只读，不push。候选标题逐字首行。

## B1 最小合同

先读主仓 docs/ai-itrade/execution/b11/CONTRACT.md 及主仓已接收的campaign-review/{business-access.port.ts,campaign-review.dto.ts,campaign-review.service.ts,schema-proposal.sql}，不要大范围盘点。你的基线不含A时只定向只读主仓；本目录声明结构兼容port，不修改基线或导入不存在A文件，root最终DI接线。

保护接口基址 /client/plugins/ai-itrade/campaign-publications：POST发布{enterpriseId,campaignId,reviewId,expectedRevision,idempotencyKey}；GET列表{enterpriseId,page,pageSize}；GET/:id?enterpriseId&campaignId；POST/:id/withdraw{enterpriseId,campaignId,expectedPublicationRevision,idempotencyKey}。root扩展原ITRADE_BUSINESS_ACCESS固定事件marketing-task.campaign-publication-publish/list/read/withdraw，publish/withdraw operate，list/read view；单项campaignId由原Gate解析真实parent，list企业collection且SQL自己按原父记录owner/assignment过滤，不新权限真值。

内部审批port token ITRADE_CAMPAIGN_PUBLICATION_REVIEW，结构 requireApprovedSnapshot(scope,reviewId,campaignId,expectedRevision):Promise<CampaignReview>，实际root绑定A service。只可在原Gate同tx调用。必须校验当前批准、准确campaign/source/result revision、安全模板hash/创建者/操作者，不以HTTP current或客户端传template作为发布授权。CampaignReview结构与A完全一致。

独立publication记录属于原campaign，保留draft状态合同。建议表ai_itrade_campaign_publication：id/project_id/enterprise_id/workspace_id/campaign_id/campaign_revision/review_id/source_record_id/template_hash/template/synthetic/published_by_member_id/public_slug/status published|withdrawn/revision/idempotency_key/request_hash/published_at/withdrawn_at。准确source及approved decision绑定由SQL/FK/trigger建议保护；template为经批准的不可变安全发布快照，不复制营销正文真值。每个review仅一个publication/public_slug；发布v1，撤回CAS v2，旧链接不复活，重新发布需新的活动版本和审核。idempotent同key同input返回同记录，换input409。

公开GET基址 /public/plugins/ai-itrade/campaigns/:slug，只投影{publicationId,heading,body,ctaText,synthetic,publishedAt}等最小安全字段，不返回enterprise/workspace/成员/内部审核reason/任务/Run/草稿。缺失、未批准、撤回、源版本变化/无效、项目/企业停用安全拒绝（统一404）。纯文本显示，无HTML执行/任意URL模板。原型一套模板，桌面/窄屏/键盘/空加载失败。

公开访问不能伪造ClientRequest。root提供 ITRADE_PUBLIC_CAMPAIGN_ACCESS port：run<T>(request: {method?:string;path?:string;correlationId?:string}, operation:(scope:{tx:Prisma.TransactionClient;projectId:string})=>Promise<T>):Promise<T>，使用原项目/插件生命周期、同tx及原AuditLog。你在callback内按project+slug锁定publication/enterprise/campaign/parent/task/generation/review/decision并验证准确current approved、公开字段安全。root还提供该port的assertActors(scope,{enterpriseId,workspaceId,publisherMemberId,reviewerMemberId,sourceRecordId}):Promise<void>，只用服务器存储的主体，校验原成员/RBAC及原父记录可见范围；不能用虚构全局admin scope兜底。public run不授予客户端权限。

对C导出同一service内部 withPublished<T>(request,slug,operation:(scope: PublishedCampaignScope)=>Promise<T>)：在上述原public tx验证/加锁后再callback。PublishedCampaignScope至少含tx/projectId/enterpriseId/workspaceId/publicationId/campaignId/sourceRecordId/sourceOwnerMemberId/synthetic和安全模板。C只能在这个回调中落访客线索，企业绝不从访客body读取。controller public/detail与你提供withPublished必须走同一验证，撤回/源变更与留资通过锁串行。

UI导出受控CampaignPublicationPanel({enterprise,sessionKey,permissions:{view,operate},api})及PublicCampaignTemplate({data,children?})（留资由C用children装配）；Api adapter复用ClientApi/原SideEffectFence/onDenied。只供root真实门禁后host装配，页面路由不在你范围。旧身份/企业迟到响应不可填回或发布/撤回；409保留输入；不使用localStorage/演示成功。

先冻结最终DTO/port/SQL字段并Orca报告root/C。目标测试覆盖未审核/自审记录拒绝、准确批准、stale source/revision、幂等/CAS/撤回、跨企业/父记录范围、public安全字段与404、同tx留资回调及审计失败、UI fence/表单/响应式。局部strict/定向lint、精确diff、SHA、未测和明确STOP。替身测试不算真实DB/HTTP；root正式验证后才Done。

Placement: this machine (local), the user named it.
