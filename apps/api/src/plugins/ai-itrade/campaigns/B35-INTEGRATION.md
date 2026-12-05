# IT-B35-B 集成合同

任务 `task_a7ef08bf733a`，Dispatch `ctx_ee10642c9b98`，Writer 终端 `term_726e82df-6205-4a28-a8af-2270a794f929`。注册子工作区 `/Users/lei/orca/workspaces/aij-itrade/b35-activities`，分支 `weiyang86/b35-activities`，起始 SHA `db24d08285462be4e281662c16978fc4bd1af0f9`。原 Foundation 和其他工作区未写入；只复用此基线已迁入的 Campaign、CampaignPublication、Lead、MarketingTask、ScopedRecord、RecordAssignment、AuditLog、ClientApi 与 SideEffectFence。根冻结批次文件在子基线中不存在，本卡未创建或修改该文件。

## 根业务 Gate 与控制器

所有新增入口继续使用现有 Controller、现有私有会话/企业/插件 Guard、Origin 校验和 `ITRADE_BUSINESS_ACCESS`。无需新增 Nest module provider。以下事件必须由根加入同一个原业务 Gate 的事件/EntryAudit/HTTP 映射；未知事件继续拒绝，不使用本地权限旁路。

| 事件 | 方法、入口（`/api/client/plugins/ai-itrade` 下） | action 与原父记录解析 |
| --- | --- | --- |
| `marketing-task.campaign-publication-direct-publish` | POST `campaign-publications/direct` | operate；body.campaignId → Campaign.sourceRecordId；原企业 operate **并且**当前目标 workspace 的 `plugin.ai-itrade.campaign.publish` |
| `marketing-task.campaign-ensure` | POST `campaigns/for-generation` | operate；body.taskId → 原 recordId；用于旧成功结果的显式发布，不在 GET 调用 |
| `marketing-task.lead-create` | POST `leads` | operate；body.campaignId → Campaign.sourceRecordId |
| `marketing-task.lead-list` | GET `leads?enterpriseId=…&campaignId=…` | view；campaignId 可选，有值时解析原 Campaign 父记录；无值保留原集合 ACL |
| `marketing-task.lead-export` | GET `leads/export?enterpriseId=…&campaignId=…` | export；同上，仍 AND 原 export 权限 |
| `marketing-task.handover-read` | GET `marketing-tasks/:recordId/collaboration/handover` | view 及 operate；原 recordId 父 ACL |
| `marketing-task.handover-members` | GET 同上 `/members` | view 及 operate；原 recordId 父 ACL |
| `marketing-task.handover-confirm` | POST `marketing-tasks/:recordId/collaboration/handover` | operate；原 recordId 父 ACL |

交接三个事件不要套用旧 `collaboration-*` 的“只有管理员/操作员且必须 assign”规则。根在原事务内检验当前目标 workspace 的 `plugin.ai-itrade.marketing.assign`，将真实结果以 **scope.assignAuthorized?: boolean** 提供给 callback，最终 fence 再验；没有该权时为 false，不从请求接收。业务方法允许原创建人或当前负责人，或此明确 assign 权限，始终要求根的 operate。仅赋予普通记录 assignment 不足以再次交接。目标查询锁定原 home、有效已验证 member、membership、workspace、role、context.read 与 enterprise.operate grants，限定同企业同 workspace；不会创建任何 workspace 权限。

原 `MarketingCollaborationController` / `MarketingCollaborationService` 已承载交接方法，无新增 DI token。原 assign/revoke/read 方法保留兼容。交接提交只更新原 MarketingTask 责任字段，向原 RecordAssignment 幂等加接任成员；保留所有旧有效分派、原创建人查看范围、Run/文件/知识归属。AuditLog 的 `marketing-task.handover-confirm`、resourceType=`marketing-task-handover` 存 before/after/revision，历史从该 owner 读取。不要以原 scoped-record owner 随交接迁移。

原 Lead detail/update 的 leadId 父映射须改为 Lead → Campaign → ScopedRecord，不能再强制 INNER JOIN 非空 publication。落地页线索仍绑定原 CampaignPublication；手工线索 publication 为 null。更新 CAS、CSV、原父 ACL 和审计照旧。

## 成功生成结算挂点

在原营销生成结果成功结算事务内，成功持久化原 `MarketingGeneration(status=succeeded,result_revision)` 与不可变 `MarketingResultVersion` 之后、根最终权限 fence / AuditLog / commit 之前调用：

```ts
const activity = await campaignsService.ensureForGenerationInTransaction(scope, {
  taskId: scope.recordId,
  generationId: settledGenerationId,
  resultRevision: settledResultRevision,
});
```

`scope` 是原已授权的 CampaignScope / BusinessScope，含相同 tx、recordId、project/enterprise/workspace/member/role/visibility/synthetic。返回原 CampaignDetail，可由根向 A 的成功结果暴露 `activity.campaign.id`。此方法只接受真实已成功保存源，使用事务 advisory lock 按 project/enterprise/generation 串行 ensure；发现同一 task/generation/resultRevision 的原 Campaign 就返回已有版本，不覆盖人工编辑，不追加重复版本。新保存结果版本允许拥有独立不可变来源的活动，重放同一版本不会重复创建。首次创建使用原结果正文、首个非空行标题、`联系我们` CTA，并写原 AuditLog `marketing-task.activity-ensure`。不在 GET、预览、组件 effect、任务选择或导出时调用，不新建 task/activity 真值表。

原有已成功结果可在用户明确发布时 POST `campaigns/for-generation`，body 为 `enterpriseId/taskId/generationId/resultRevision`，无 template、无用户 idempotencyKey，以源元组自然幂等。原 CampaignsController 直接调用同一方法，Nest 使用现有 `CampaignsService` 类 provider，构造器仍是 `ITRADE_BUSINESS_ACCESS`，无需新增 token/provider。旧 create 接口的稳定 key 只能返回该 key 创建的 Campaign，不能自动发现已 ensure 的活动，不应以它代替 ensure。根应重新读取并核对返回的真实 template/活动版本与不可变来源，不能以 A callback template 覆盖已编辑的活动；根新预览若与已有活动内容不同，应明确显示实际待发布的保存版本。

## 发布、线索 wire 与 UI

直接发布 body 只含 `enterpriseId/campaignId/expectedRevision/idempotencyKey`；不接收 reviewId、template 或 authority。原 reviewed POST 仍按原 DTO 和真实批准快照工作。直接发布记录 `publicationMode=direct, reviewId=null`，旧记录 `publicationMode=reviewed`。同一直接发布活动版本最多一个记录，撤回后重放只返回原已撤回记录，不复活 slug；新发布需新保存版本。公开访问与表单仍为原 `/ai-itrade/public/campaigns/:slug` 和原 public API；实时重验发布者 publish+operate、原项目/企业/插件/父记录及当前 source/version，reviewed 记录仍实时重验原审核者。

私有 CampaignPublication DTO 追加真实不可变 `taskId/generationId/sourceTaskRevision/resultRevision`，配合 `campaignId/campaignRevision/publicSlug` 供根精确校验 A 的来源 tuple 后回填链接。匿名 PublicCampaign DTO 仍严格原 allowlist，不返回任务、生成或结果内部编号。

手工录入 body：`enterpriseId/campaignId/idempotencyKey/contactName/email/company?/phone?/message?`。来源由服务端固定 `manual`，录入人由 scope.memberId 固定；`publicationId/consent/consentAt` 均 null。公开提交来源固定 `landing-form`，保持原 consent=true、真实 consentAt、rate-limit 与 first-payload-wins。Lead wire 新增 `source/recordedByMemberId/recordedByName`，publicationId、consent、consentAt 变为 nullable；CSV 添加来源和录入人并继续防公式注入。

原 `createCampaignPublicationApi` 新增 `publishDirect`，原 `createLeadApi` 新增 `createManual`，list/export 追加可选 campaignId；原 `createMarketingCollaborationApi` 新增 handoverRead/Members/Confirm。共享 ClientApi/CSRF/CID/fence 不变，晚到的旧会话响应无法写入状态。

根向 `MarketingPublicationStage.publication.permissions` 添加真实 `publish` 布尔值（目标企业当前 `plugin.ai-itrade.campaign.publish`），不可用 operate 或审核权替代；缺失时直接发布按钮拒绝。该权限需根目录/当前 workspace RBAC 显式登记与授予，不做 broad grant。Stage 默认活动列表 → 单活动线索，另有活动内容与发布渠道页，无审核步骤。原 reviewed API/read/revoke UI owner 保留。根从 A 的可选 host callback 打开活动发布时，传 `MarketingPublicationStage.initialCampaignId`（并以该值重新挂载 Stage）；A 无需修改本卡 API。未收到回调时活动列表仍独立可用。宿主 identity/session/enterprise 改变必须重新挂载 Stage 与原业务面板。

根导航原 marketing-collaboration 改名“营销任务交接”，在原开关和当前企业 operate 下展示，导航 permission 保留 workspace.context.read。本卡已修改其原 host/panel，不依赖旧 assign-only UI 判定。

## Schema 与集成前置

精确 SQL 提案为同目录 `b35-additive-proposal.sql`，只供根在已核验隔离测试库审查/执行；Worker 没有操作 DB。Prisma 同步字段：CampaignPublication.reviewId nullable、publicationMode 默认 reviewed；Lead.publicationId/consent/consentAt nullable 与 source 默认 landing-form、recordedByMemberId/idempotencyKey/requestHash nullable；MarketingTask.responsibleMemberId nullable、responsibilityRevision 默认 1、responsibilityUpdatedBy/At nullable。relation 名称由根遵循原 schema 命名规则补齐，不替换 owner。

SQL 保留原 immutable publication、withdraw、publicSlug、FK、Lead follow-up head 和 retain triggers；替换原 binding 函数以区分真实 direct/reviewed 与 manual/landing-form。历史 lead 由新增 source 默认值保留 landing-form。责任默认 null、revision=1，从原 ScopedRecord.ownerMemberId 推导，不回写创建人；责任 CAS 不增加内容 revision，不导致原活动/Run 失效。增加同事务原 AuditLog 的 deferred 责任审计约束。

本卡引入 nullable Lead wire 后，共享 `apps/web/app/ai-itrade/_components/communication-center/panel.tsx:78` 的 landingLead 调用必须由根仅对非空 publicationId（落地页线索）显示；手工线索不可传 null 作为公开发布。该文件不在 Worker 写入范围，本卡未修改。独立类型门禁不依赖该共享 consumer。

## 验证和交接

执行记录、目标测试与限制见同目录 `B35-EXECUTION.md`。本卡只交候选，不代表根 verify:task、真实 DB/HTTP/浏览器、负责人验收或正式接收。根需注册 IT-057-B 并在 schema/Gate/host/catalog 装配后执行真实成功/拒绝、回滚和幂等闭环；Worker 没有启动服务、读取凭据/DB/上传、调用付费模型、push 或部署。
