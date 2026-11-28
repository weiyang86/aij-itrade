IT-B8-E 站内消息投递与本人收件箱闭环

唯一Writer E，Linear865-189，Run run_ea85fb033593，起点业务8ff93eb480c20c3dd3e8660f93968e923bf4ee8b；原Foundation只读224a2d3735ca20579b1fe2603bfb228b07a51c16。B8截止2026-11-29 06:00，目标60–90分钟/最长2有效工程小时。D明确STOP/released后替补P2，不是扩大P1发布；营销因缺可信审核owner仍禁用。

root已核对源码：NotificationDeliveryService.requestDelivery在producer的scope.tx写原Outbox，consumeRequest→原RuntimeJob，status以原Job为唯一投递真值；channel支持in_app，但NotificationRuntimeModule目前只注册可选Webhook，项目宿主另加SMTP。in_app没有Provider、没有持久收件箱/未读已读模型；NotificationManagementService的available声明不证明实际投递。允许在唯一原aij-notification owner内补这个最小缺口，不新建通知投递队列/状态账本/第二套通知owner。

允许写：apps/api/src/plugins/aij-notification/in-app/新目录；apps/web/app/components/client-inbox/新目录；docs/ai-itrade/execution/b8/E-candidate.md。可在目录README给精确SQL/Prisma及module/route/permission建议。禁止改shared schema/migration/module/registry/锁/认证/公共导航/全局样式，root串行装配；禁止DB/真实HTTP/付费请求/任何外发。不要读复制.env.local或私有test配置/凭据，不共享node_modules，不push。依赖独立Node24/pnpm10.0.0。

Provider实现原NotificationProvider，channelType='in_app'/requiresSecretRef=false。输入仅可信NotificationDeliveryContext，不新增任意producer公共写入口。持久收件箱在原通知plugin内，保留project_id、原MemberUser recipient_id、message_id、原投递idempotency_key、title/body纯text、created_at/read_at；按(project_id,idempotency_key)幂等和输入一致性；receipt.providerMessageId引用收件箱UUID。不要复制RuntimeJob状态/attempts/deliveredAt作为第二truth，投递状态仍原Job。只保存合成/泛化任务通知，不存企业原文、模型正文、SecretRef/Token/文件路径或任意HTML。recipient必须原有效MemberUser/当前namespace，project从原PluginRuntimeAccess/可信scope核对；跨项目/停用目标拒绝，安全错误不给敏感body。

Client API目标/api/client/notifications/in-app：GET?page/pageSize&filter=all|unread|read，GET /:id及PATCH /:id/read；按原ClientAuthGuard/ClientRequest可信Member/session/namespace/project，每次重验账号状态、原插件enabled，WHERE project/recipient无客户端自报memberId/projectId。返回已读时间可重读，markRead幂等且不能恢复旧会话；严格DTO未知键400/匿名401/跨用户项目404或403，不越权返回body。写请求Origin/CSRF沿用原Client host，成功与原AuditLog同事务且审计后重验，审计失败不标read/不发body。可使用root提供结构access/audit port，不自己新增身份真值；10分钟内发最小依赖/共享建议。

UI为独立受控ClientInbox组件（api/identityKey等），真实加载/列表/筛选/打开/标已读/刷新/分页/失败/空/只读，身份切换清空与旧响应丢弃；请求取消不能伪401清草稿。文本安全显示，通知内不接受任意可执行外链；来源链接由root业务宿主严格映射并由目标业务页重新授权。Worker不改公共client导航/页面路由，root可接/client/notifications或批准的固定宿主。没有真实消息时显示空，不预置fixture成功。

验收目标：原NotificationDelivery request→Outbox→RuntimeJob→真实in_app Provider→本人可见→标read→刷新/重登；一条原业务任务合成通知及原Correlation/Audit；原Job故障/重试幂等不重复消息；recipient状态/插件停用/账号撤销/跨用户项目拒绝；审计失败回滚；1440/390/键盘由root实际验收。独立通知能力不宣称人审工作流或父115全部通过。

Worker只目标API/Web测试、局部strict/lint，保持owner合同及B5 SMTP无回退；不重复重型构建/全套认证。SQL与可执行迁移都由root审查后目标保护执行。候选交SHA/精确diff/目标/strict/lint/未测/明确STOP，正式任务名本地提交；不把测试替身当DB/异步/HTTP/页面通过。若发现原owner不能承接，20分钟内具体证据STOP，不造第二套通知。

Placement: this machine (local), the user named it.
