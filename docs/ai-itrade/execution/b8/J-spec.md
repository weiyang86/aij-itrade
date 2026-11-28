IT-B8-J 活动草稿真实HTTP验收工具

唯一Writer J，Linear865-195，Run run_ea85fb033593，起点8ff93eb480c20c3dd3e8660f93968e923bf4ee8b，截止2026-11-29 06:00；60–90分钟/最长2h。H已STOP/released空位补接，只写scripts/verification/itrade/b8-campaigns/新目录和docs/ai-itrade/execution/b8/J-candidate.md，不改registry/产品/环境。Worker不执行DB/HTTP/模型、不读私有配置/凭据，不共享node_modules，不push。

可只读B候选8cc909c：/Users/lei/orca/workspaces/aij-itrade/ITRADE-B8-CAMPAIGN-DRAFTS/apps/api/src/plugins/ai-itrade/campaigns/README.md、Controller/service/DTO/SQL建议和Web组件，B已STOP/root已精确接入未装公共路由。可读本仓原scripts/ai-itrade/test-config/test-database/test-seed/enterprise-fixtures及scripts/verification/itrade现有HTTP工具代码（rg定位），不要执行它们读取私有文件的顶层入口。脚本main.mjs --execute仅未来root运行；目标node --check/纯安全目标/lint（缺工具如实未运行）由你执行。

模块只真实活动草稿管理，不审核/发布/公开留资；D188已BLOCKED，不能为了正向样本插入published/approved假状态。源只复用B7实际已保存营销任务/生成结果版本，不调用任何模型，前后原AiRun/Reservation计数应不增。可运行时读取B7-marketing-generation-http.json安全source ID，或从授权原API任务/生成/版本只读选择；凭据与Session仅运行时root使用原helpers，不进工具输出/报告。三角色与两企业使用已有fixture，别用membership UUID替代MemberUser/workspaceId。

精确API/两表以B README为准：/api/client/plugins/ai-itrade/campaigns GET列表/POST创建/GET :campaignId/PATCH :campaignId/GET :campaignId/versions，企业选择/原parentTask记录为唯一范围。root正补限定campaignId->原source_record_id同事务映射；scope.recordId关联原营销任务，审计action=marketing-task.campaign-create/list/read/update/versions，method POST/GET/PATCH；list为collection，单条resource_id为parentTask（不是campaignUUID）；早期401/无法可信映射时允许安全campaignId但不伪称已核验parent。具体create/update字段及版本返回从B DTO准确读取，不猜字段。

目标正向：选择真实保存文案版本→创建草稿→重复同key幂等/不同body409→列表/详情→更新保存v2→历史v1/v2保留→重读/真实重登恢复，源tuple/source_text不变、template固定安全文本、status始终draft。跨企业/用户/无Assignment、错误Task/Generation/resultRevision/未保存源、伪造scope/owner/status/HTML DTO键、未知字段/Origin、版本409、普通用户本人及明确分派范围；无权限的操作按实际原grant拒绝，不能自动向普通角色全赋权。临时grant/assignment/账号变更仅精确合成fixture，finally还原最初状态、不恢复停用记录/旧会话，不清限流。匿名401、已存在其他范围记录403/404要真的有该范围记录，不用随机404冒充。

所有HTTP（GET也有审计）/DB写入逐次withTestDatabase验证55440/ai_itrade_test/身份/容器/卷，本机URL固定4775/4776；任何目标不符停。登录次数预算化并复用有效Cookie（若本机忽略cache则chmod600，决不入报告），429保留失败按原规则不降阈值。审计故障DDL/临时角色fixture默认不开，提供root显式审查开关及严密finally/纯作用域，不能影响其他数据；无安全方法标NOT_RUN。原AuditLog同事务回滚应无活动/版本新增或敏感body，CID与原action/method/parent资源安全关联。

输出.artifacts/itrade-test/B8-campaigns-http.json，仅安全检查名/status/CID/合成record/campaign/version IDs和计数，不含Cookie/Token/密码/完整headers/正文/SQL原错。是否正式通过必须status PASS且必需用例无NOT_RUN；root可按风险运行故障开关后再正式门禁，不把默认跳过写成完整通过。工具不验证营销发布链、不关闭143父卡。

候选正式任务名本地提交，SHA/精确diff/check/纯目标/lint或缺失项/未执行真实验收/明确STOP。无需等待root接口可用，按固定合同完成工具候选；原Git sidecar对象警告不删对象修复。

Placement: this machine (local), the user named it.
