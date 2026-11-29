IT-B11-V 营销发布留资真实验收工具

Linear865-217，唯一Writer V，来源已验证dev8c81cf643ed33739a21aee02ac80a7aa44cabbf3，前置I-210 task_b4eeecab5888 CODE_VERIFIED；Run run_ea85fb033593。目标45–60分钟最长90分钟，硬截止2026-11-30 06:00。仅允许新 scripts/ai-itrade/b11-publication-acceptance/** 及 docs/ai-itrade/execution/b11/V-candidate.md。不写产品/共享harness/registry/权限/schema/env/队列，不DB/真实HTTP/浏览器/私有配置/凭据/模型，不push。

B候选73247b5c79994e9db6f144596cdf9f177340c128与C候选c3becfa3b27cf5948806028c5ca49c0f07c1e6ef已明确STOP，正在root串行装配。定向只读B工作区 /Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-CAMPAIGN-PUBLICATION 的API/UI campaign-publication目录和C工作区 /Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-LEADS 的leads目录、交接。主仓b11/B-spec.md与C-spec.md可只读作合同。不得改其他Writer文件。

交付一个显式main(['--execute'])才加载私有test runtime/执行HTTP/DB的工具，可导入无副作用，CLI错误先拒绝。root会实际执行，你不能跑--execute，不能打开私有引用文件。复用 scripts/ai-itrade/b9-test-http.mjs 的createB9TestHttp/withTestDatabase、原账号cookie缓存/CID/Origin/目标保护，不另写认证/降限流/清桶/复制.env；语义测试不冒充真实验收。

root已有真实审核、当前保存文案与引用工具：b11-review-http.mjs写私有B11-campaign-review-reference.json，其中approved {campaign,review}；你可读脚本结构，不能读取实际私有数据。运行时root可复用该准确现有来源新建标准合成campaign→提交→有权且不同成员批准，避免调用模型或直接种成功状态。角色索引与原harness：0 Aadmin唯一reviewer，1 Aoperator，2 Auser无export，4 Boperator；fixture为原两合成企业。不要以mock完成发布或用浏览器内存造来源。

实际执行计划至少覆盖：
1. 原真实保存来源/批准版本→发布→公开GET安全字段→内部重读；同key同结果、改input409，未批准/returned/stale版本不能发布。
2. public GET只最小白名单；匿名可见有效发布，无效/撤回/源失效404，不能机械要求匿名401；原保护接口匿名401、无权/跨企业/普通用户其他父记录403或合同防枚举404。
3. 真表单contactName/email/consent、非法/伪造enterpriseId拒绝；同publication规范化email并发重复只一条，不覆盖followup，公开统一received:true不泄露去重/联系人详情。
4. 内部列表→详情→跟进→revision CAS/409→刷新→当前合法会话重读→授权CSV JSON导出，内容/转义/公式注入验证。普通用户无导出403、不增权。撤回后历史线索可授权读，但新留资和公开页拒绝。
5. 本人/分派来源：原父营销任务owner/assignment是唯一访问真值。运行时若需证明普通用户已分派成功/撤销拒绝，可以仅向本次纯合成parent插入一个**原表**ai_itrade_record_assignment（先核项目/企业/用户/parent有效且synthetic），存在的行绝不覆盖。只记录自己新插入ID/准确绑定，finally只删该精确新行；撤销后原用户详情/跟进/导出重检拒绝。表字段从已提交schema/原fixture脚本读取，不另造分派系统或恢复旧撤销行。
6. 用原SQL复算publication/lead/change行和CID原AuditLog；模型Run/原Budget reservation前后不增。派生enterprise/workspace/parent与publication完全一致，不依赖客户端自报。

写操作/补偿始终withTestDatabase核DB/身份/容器/卷，并在每个实际DML连接核验，不能先BEGIN后用h.sql另一连接假称同事务。原harness h.sql每次独立连接；需要真实transaction要用同一个withTestDatabase回调。临时故障如测试审计失败可以仅在指定CID作用，root独占实际执行；必须finally精确删自建触发器/函数，不影响其他请求，不留故障。超过范围宁列NOT_RUN，不创建第二项目库或降低断言。

工具输出忽略.artifacts/itrade-test/B11-publication-acceptance.json与必要私有引用，分开记录requests/checks/cleanup/PASS或FAIL/stage；不写密码、Cookie、Authorization或完整请求头。HTTP错误即失败，429停止并原样记录，不清限流或重试撞限。复用有效会话，登录次数提前预算。部分成功不输出整体PASS，cleanup失败不得输出PASS。入口先ready，全部root真HTTP期间源码冻结。

纯导入/显式执行边界、补偿计划等必要目标检查及lint；不为凑数量写镜像产品测试。交SHA/精确diff/目标结果/未测/明确STOP，原名精确提交，真实执行和verify:task由root。具体状态码以B/C原DTO/Controller实现为准，不修改产品预期制造通过，合同冲突用Orca ask。

Placement: this machine (local), the user named it.
