IT-B8-I 收件箱真实异步与HTTP验收工具

唯一Writer I，Linear865-194，Run run_ea85fb033593，起点8ff93eb480c20c3dd3e8660f93968e923bf4ee8b，截止2026-11-29 06:00；目标60–90分钟/最长2h。G STOP/released空位接续。只写scripts/verification/itrade/b8-in-app/新目录和docs/ai-itrade/execution/b8/I-candidate.md，不改registry/产品/环境/其他脚本。Worker不得DB/HTTP/模型/读取私有配置凭据，不共享node_modules，不push。

可只读E候选801e7b4：/Users/lei/orca/workspaces/aij-itrade/ITRADE-B8-INAPP-INBOX/apps/api/src/plugins/aij-notification/in-app/README.md与contract/Controller/Store，原helpers代码test-config/test-database/test-seed/enterprise-fixtures及既有HTTP脚本（rg --files定位）。E已STOP/released，root正在串行集成。ServiceAPI为/api/client/notifications/in-app：GET?page/pageSize/filter=all|unread|read；GET /:id仅空query；PATCH /:id/read空query+JSON{}；原Cookie ClientAuthGuard/Origin、本人project/recipient，private no-store。列表仅摘要，get纯文本body；markRead幂等不改变readAt。title固定“任务状态已更新”、body“你的任务状态已更新，请返回任务页面查看。”，不存业务正文/任意HTML或外链。

真实业务producer冻结：root将在贸易识别Service.review的原BusinessAccess scope.tx内调用唯一NotificationDeliveryService.requestDelivery，recipient=scope.memberId、channelType=in_app、contentType=text、title/body=原IN_APP_TASK_NOTICE；messageId与业务幂等键均itrade:recognition-reviewed:<recognitionId>，CID沿用原业务request。只有审核人工更正成功提交才出现原Outbox，失败回滚不投递。原Outbox→Job(notification:<eventId>)→真实E Provider→notification_in_app_message保持唯一路径；交付receipt providerMessageId是收件箱UUID。你不得直接insert消息或调用provider.deliver冒充该链。原Job仍唯一投递状态，收件箱只内容和readAt。源关联可用Outbox.payload.messageId/原业务识别表/原AuditLog CID及Job/receipt核验，不用新增公开任意producer接口。

交main.mjs --execute，root未来运行。复用withTestDatabase逐次核验55440/ai_itrade_test/身份/容器/卷，凭据运行时仅root读loadTestState/readSyntheticCredentials；不要执行模块顶层触发读取。优先复用B8-trade-recognition-http.json或原Outbox已成功源，尚无真实业务源则清楚NOT_READY/失败，不制造假事件；root会先完成G三类合成识别与人工更正。工具不发模型请求。会话尽量复用，一次每必要身份，遇429保留失败遵循原等待，不清桶/降低阈值。

正向：找到真实producer已提交event/recipient→等待原Job terminal succeeded→原Provider receipt与实际消息UUID/唯一幂等一致→本人列表/详情→未读筛选→markRead→重复markRead时间不变→已读筛选/刷新→真实重登恢复，CID/原投递审计与业务源关联。
负向：匿名401、Admin Token/错误项目身份拒绝、跨用户UUID403/404、未知/重复DTO键400、无效UUID400、Origin拒绝、停用/撤销原会话401（恢复账号不复活旧session）、原插件禁用拒绝；断言body/标题/Token不泄露。临时变更只本项目已核验合成行、finally精确恢复最初active/grant状态，不恢复原本停用项/旧session，不SQL清限流。跨项目验证必须如实区分真实错误项目Token、目标消息与纯SQL/目标替身，不能用不存在ID404冒充已存在跨项目资源拒绝。
审计故障注入仅目标消息read动作原AuditLog，检查read_at回滚/响应无body，失败路径保留；所有故障DDL/fixture SQL由root审查后运行，且必须短事务/try-finally恢复，不影响其他项目库。可以先交安全推荐实现而非擅自超范围；原其他脚本如有审计故障策略复用。若scope内无法安全做某条，标NOT_RUN，不改预期掩盖。

输出.artifacts/itrade-test/B8-in-app-http.json，仅安全test名/status/CID/Job/Event/消息/合成member IDs及计数，不打印原Cookie/Token/密码/完整headers、body全文、SQL错误堆栈。会话缓存若需本机忽略路径chmod600，不能进报告/Git/Linear。脚本check/lint及必要安全纯函数目标由你跑，禁止--execute/真实命令。候选正式标题本地提交，SHA/精确diff/纯目标/未测/明确STOP。工具实现通过不代表E模块实际验收通过，不关闭115父卡。

Placement: this machine (local), the user named it.
