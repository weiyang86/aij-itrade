IT-B11-C 活动留资与授权线索跟进导出

Linear865-215，唯一Writer C，Run run_ea85fb033593。来源已验证本地dev b4e6c0bf523b7fd1b4bb2220fef7345da11ac977，开发前置task_7ff5d61fd112；B1合同已冻结，B当前task_aa9daa873698/ctx_430d1cd96b14写publication。A/D均已明确STOP，原审核实际集成由root继续。你与B按合同并行，不提前宣称发布留资联调。目标60–90分钟最长2小时，截止2026-11-30 06:00。

仅允许新增 apps/api/src/plugins/ai-itrade/leads/**、apps/web/app/ai-itrade/_components/leads/** 及 docs/ai-itrade/execution/b11/C-candidate.md。禁止改B/A/原campaigns、Gate/共享type/权限/认证/原owner、公共路由/host/schema/migration/registry/锁/env/队列。SQL建议在本目录。不得DB/凭据/私有运行配置/真实模型/外发，不共享node_modules，Foundation只读，不push。正式提交标题逐字首行。

先读主仓 docs/ai-itrade/execution/b11/B-spec.md 与CONTRACT.md，以及B worktree /Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-CAMPAIGN-PUBLICATION 下publication最新ports/types（仅定向只读，不能写B目录）。B已确认withPublished(request,slug,operation)的PublishedCampaignScope含同tx/projectId/enterpriseId/workspaceId/publicationId/campaignId/sourceRecordId/sourceOwnerMemberId/synthetic/template。B基址公开/public/plugins/ai-itrade/campaigns/:slug；留资POST/:slug/leads由你的Controller交root装配。

root通过 ITRADE_PUBLISHED_CAMPAIGN token提供B service的withPublished方法。public submit只能在该回调同tx内INSERT；不伪造ClientMember。企业、workspace、publication、父任务归属一律从该服务器scope解析，body不接受这些字段。撤回/版本失效/无效批准与留资通过原锁串行；B只返回published-safe字段，不能从公开表单读草稿。

表单必填contactName/email/consent:true，可选company/phone/message（都限定长度、纯文本校验；phone只是联系字段不是认证）；服务端严格DTO拒绝enterpriseId/workspaceId/owner等未知字段。合成邮箱/联系人，不外发。去重固定当前project+publicationId+规范化小写email，定义规范化v1并用唯一约束处理并发。payload不同的重复提交按明确规则保留原线索、不覆盖已有跟进，公开统一{received:true}回执，不泄露既有线索详情或是否存在；CID供内部关联。root提供 ITRADE_LEAD_RATE_LIMIT 的assertAllowed(request):Promise<void>接原限流owner，不新建内存limiter；在public访问前调用，429明确，不重试撞限。

内部基址/client/plugins/ai-itrade/leads：GET列表{enterpriseId,page,pageSize,status?}，GET/:id?enterpriseId，PATCH/:id{enterpriseId,expectedRevision,status:new|contacted|qualified|closed,note}，GET/export?enterpriseId。复用ITRADE_BUSINESS_ACCESS token，在本目录声明兼容port selection{enterpriseId,kind:marketing-task,event:marketing-task.lead-list|lead-read|lead-update|lead-export,leadId?}；read/update要求leadId，list/export为collection。root在Gate同tx解析lead->publication->原source_record_id后执行原父记录ACL，不由浏览器提供parent。list SQL也按原ScopedRecord owner/assignment过滤，enterprise admin/operator仅实际授权企业；不要把线索伪装新的营销任务或建另一套分派真值。

线索建议表ai_itrade_lead引用准确publication/source_record/project/enterprise/workspace，anonymous不是MemberUser创建者。原营销任务当前owner/assignment是访问真值，不用存储的旧owner绕过当前范围。联系人和跟进持久化；revision CAS、旧版本409保留输入；跟进历史可用最小append-only业务变更表，关键变更写原AuditLog同tx，审计失败回滚，审计不留全量联系人或正文。

export经原export权限后返回JSON标准envelope数据{filename,contentType:'text/csv;charset=utf-8',csv,total,enterpriseId}，root原SideEffectFence sink再交浏览器Blob下载；未授权不得带下载头或触发下载。优先复用现成CSV转义/导出实现，防公式注入/换行/引号，不能新增导出权限。普通用户当前无export则403，不增权制造成功。内部历史可查询已撤回活动过去线索，但所有内部读写继续原企业/父记录范围；公开新提交必须有效发布。

UI受控LeadManagementPanel({enterprise,sessionKey,permissions:{view,operate,export},api,onExport})，PublicLeadForm({slug,api})便于root放入B标准模板children。实际ClientApi/SideEffectFence/CID/拒绝和身份清空复用；不localStorage/假保存。表单键盘、加载/空/失败/只读、409输入保留、旧身份/迟到/下载保护。保护接口匿名401，跨企业/用户403或安全404，公开接口按发布合同和校验/限流。

先交精确port/DTO/表结构给root/B，再目标测试、局部strict/定向lint；替身不算真实HTTP。交SHA/精确diff/检查/未测/明确STOP，不自行Done或改父卡依赖。合同冲突Orca ask，常规实现自主推进。

Placement: this machine (local), the user named it.
