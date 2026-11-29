# B12 最小合同 C1

开工2026-11-30 06:29:50 CST，硬截止10:30，不顺延。Run run_ea85fb033593/root term_71652d4e-7835-4244-aaee-a872807d0213；来源dev7489ffa4670e1e5c35ab90e1b3e615f859a8fe90，B11 Task task_36bc2af87095 CODE_VERIFIED，负责人接收保持。≤8片/12有效工程小时，≥4小时留总控；A/B优先，稳定后C/D滚动；无push/部署/续批。Node24/pnpm10.0.0/Next16.4.5；Foundation只读，非业务Admin强制复用。

每卡唯一Writer/Orca注册worktree，Worker仅允许派工路径，不读私有配置、不执行DB/真实HTTP/模型；目标/局部strict/lint后按正式任务名交候选SHA、精确diff、未测与明确STOP。root独占dev、共享Gate/原owner/路由/菜单/权限/schema/迁移/registry/锁/env/DB/模型/正式真实验收。DB只有127.0.0.1:55440/ai_itrade_test，每次写前原保护核验身份容器卷，无reset/旧授权复活。

## A 营销任务协作（865-224）

仅新API `apps/api/src/plugins/ai-itrade/marketing-collaboration/**`、UI `_components/marketing-collaboration/**` 和A交接。原BusinessAccess token及BusinessScope/tx复用，kind marketing-task+recordId。root接收固定事件 collaboration-read/members 为view，collaboration-assign/revoke为operate；四事件均额外AND原目标Workspace的plugin.ai-itrade.enterprise.operate与新plugin.ai-itrade.marketing.assign。根Gate在前后两次原授权重检，并用原parent record锁/原成员锁顺序，不另建权限真值。

Controller冻结base `/client/plugins/ai-itrade/marketing-tasks/:recordId/collaboration`：GET获取当前分派及内容摘要；GET /members列候选；PUT /members/:memberId分派、DELETE /members/:memberId撤销。GET query enterpriseId；PUT/DELETE body enterpriseId+expectedRevision（当前分派集合的SHA256），严格输入/Origin/私有cache及原EntryAudit。任务范围含派生活动及线索明确提示。自然set式幂等，当前目标已在期望状态可返回当前快照/未变，不附送权限；其他CAS冲突409。可选择等价安全wire但实现前先ask，不偷偷改合同。

当前表ai_itrade_record_assignment是唯一真值，PK(record_id,member_id)，无状态/revision列；用原成员ID和创建时间稳定排序计算集合revision，INSERT ON CONFLICT/DELETE精确当前父scope，不新分派表。任务、企业、Workspace、当前ClientMember、成员状态/角色/可用企业上下文均来自原owner，目标候选只当前企业有效身份（普通用户须可进入该企业），排除无关账号/PII、不活跃身份/自己/任务所有者。UI受控api/enterprise/sessionKey/task/permissions，父任务原href可受校验URL recordId输入，宿主和API adapter root接收。success含recordId/revision/assignees（memberId/displayName/createdAt），不返回跨企业成员或凭据。审计由原AuditLog同tx，事务故障不得提交分派。撤销后所有派生读取/操作/下载重检，额外操作/审核/导出权不自动获得。

## B 八项业务处理概览（865-222）

仅原API business-overview/**、原UI _components/business-overview/**、新独立business-overview-extension/**及B交接。原六项保持，不修改question-runtime/BusinessAccess/host/controller/sharedschema。root接收DI/宿主/原五问兼容。

已核验当前有效发布需复杂实时主体重验，故按负责人允许在实施前冻结可复算的“发布记录数（含已撤回）”，不称当前有效链接。新增v2指标 publication-records（按原publication.id，时间published_at，[from,to)，status published/withdrawn均保留）、lead-records（按原lead.id，原public去重已写入，时间created_at，[from,to)，包含原各跟进状态，不当唯一客户/成交数）。只读原表与原父ScopedRecord/当前本人分派；所有join绑定project/enterprise/workspace/parent，分页count与明细完全同条件。明细只必要元数据不泄露联系人。kind可扩publication/lead并给受校验的campaigns?publicationId/leadId链接，宿主跳转root接收。

原v1 METRIC_IDS六项/旧overview wire及questionSnapshotInScope保持原合同；建议新增overviewV2/detailsV2服务和独立v2类型、UI受控八项schema，root在原公共GET通过严格v=2选择，默认不带v仍原v1六项。v2响应显式schemaVersion:2；问题历史/Prompt/原sourceRecordIds及五问只使用旧六项，不改历史语义。若新路由更合适先ask确认再做。时间窗仍7/30/90天/AsiaShanghai；asOf只冻结时间不冻结授权，原cohort锁/逐次父范围重检保留。null=未接，0=已接真实空。no额外模型调用。

## 验收与后继

A目标：明确权限AND/严格DTO、同企业有效目标、同父范围、自然幂等/CAS、并发/审计回滚，UI失败保留/身份fence；root用两企业/三角色真实分派→本人读取跟进→撤销403/旧下载拒绝。
B目标：八项定义/7-30-90/同源聚合分页/本人分派重检，v1六指标与旧五问快照不变，UI1440/390键盘/失败空/旧企业响应清空；root真实SQL复算及跳转。
父卡112/113/138/141/153/155等范围/blockedBy保持。完整独立卡仅正式verify:task+真实HTTP/页面成功拒绝后Done，不把端口/组件/工具/Mock计模块。09:15冻结扩展、09:40仅修复取证、10:00全STOP、10:15clean HEAD启动，10:30 OWNER_CHECK_PENDING保留自有服务。
