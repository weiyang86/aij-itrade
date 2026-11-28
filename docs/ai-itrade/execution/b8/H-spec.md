IT-B8-H 原贸易报告AI来源快照与历史兼容

唯一Writer H，Linear865-193，Run run_ea85fb033593，起点8ff93eb480c20c3dd3e8660f93968e923bf4ee8b；B STOP/released接空位。F的原Report来源适配拆出独立片段，root没有修改report范围，直到你明确STOP前不并发写。60–90分钟/最长2有效工程小时，硬截止2026-11-29 06:00。

允许写：apps/api/src/plugins/ai-itrade/trade-reports/原目录；apps/web/app/ai-itrade/_components/trade-workbench/的reports-types.ts、reports-state.ts（先rg --files核对名称）、trade-reports-panel.tsx、trade-reports.test.mjs以及确需新reports-*辅助文件；docs/ai-itrade/execution/b8/H-candidate.md。禁止写原TradeDocuments、recognition-*、marketing、model-execution、schema/migration/module/registry/锁/环境/公共路由/全局样式；SQL/Prisma建议仅README。root串行改schema并执行DB，Worker不读.env/私有配置/凭据、不DB/HTTP/模型/外发，不共享node_modules，不push。

原TradeReports Service/Table/Controller/AuditLog/BusinessAccess仍唯一owner，接口和create DTO不变：POST /api/client/plugins/ai-itrade/trade-documents/:recordId/reports {enterpriseId,sourceRevision}；GET列表/详情、GET :reportId/export原授权JSON。旧formatVersion1、旧REPORT_TITLE及已有快照/导出字节完全保留，绝不回填/改写历史，不把新格式伪装旧格式。

只读A候选已STOP：/Users/lei/orca/workspaces/aij-itrade/ITRADE-B8-TRADE-RECOGNITION/apps/api/src/plugins/ai-itrade/trade-recognition/{README.md,recognition-output.ts,schema-proposal.sql,trade-recognition.service.ts}，候选024b508。root已部署44迁移，包括ai_itrade_trade_recognition，但你的worktree不读实际库。业务识别表关联source_revision、ai_run_id、trace_id、prompt_version、不可变suggestion JSON及独立review JSON、reviewed_revision、reviewer_member_id；原ScopeRecord/Assignment及原报告export门禁必须保留。认领归属只取当前project/enterprise/record scope，不接受客户端识别或snapshot ID覆盖。

冻结新v2合同（已给G实际HTTP脚本）：snapshot.title = "人工复核报告 / 含AI识别来源，未进行风险分析"；formatVersion=2。顶层snapshot其他enterprise/source/createdBy/createdAt结构沿用原报告，并增加recognition={id,runId,traceId,promptVersion,sourceRevision,reviewedRevision,appliesToSelectedRevision,suggestion,review}。suggestion原严格结构{documentType,summary,fields:[{id,label,value,quote,occurrence,start,end}]}（occurrence一基）；review独立{documentType,summary,fields:[{id,label,value}]}。请求sourceRevision是已保存文档版本（主链为刚review后的版本），appliesToSelectedRevision = reviewedRevision===sourceRevision。若后续人工版本，保留最近reviewedRevision<=sourceRevision的AI来源并标false，不能称其重新识别；AI解析失败/没有人工接受的建议不当已复核来源。旧人工版本无已接受AI来源则继续v1。

create在原短事务/锁顺序中读所选持久版本及明确归属的最近已复核识别来源，构成不可变快照并按原表保存/幂等。源/模型建议/人工结果分开，不能把复核内容改回LLM结果。来源SQL必须严格project/enterprise/record绑定、review/建议/Run/Trace引用校验，杜绝客户端伪造企业/原文/识别归属。不能存SecretRef、Provider原始headers/错误/完整private snapshot；只投影原业务识别允许字段。严格白名单投影存储JSON，不spread任意数据库对象；原v1返回键顺序、内容、格式、export文件名/JSON字节保持（加新v2只影响新快照）。

列表/详情返回实际存储formatVersion/title，不再硬编码所有为1；未知版本/非法来源要失败，不能降级伪v1。既有report唯一键(record_id,source_revision,format_version)及原不可变trigger保持，root需要把既有CHECK(format_version=1)最小放宽为IN(1,2)；提供精确SQL建议，不能更新旧行。真实旧v1hash兼容由root对原B7已保存报告复验，Worker不要声称通过。

Web更新原reports-types及原Panel/state支持v1/v2并安全展示source recognitionId/Run/Trace/Prompt、源版本/人工review版本、模型建议和人工值差异，appliesToSelectedRevision=false明确历史关联提示；只React安全文本。保留原会话/权限变化/迟到download保护、401/403、同身份未保存输入及现有样式隔离，未做风险/OCR不能更名暗示。菜单/宿主不改，API factory原接口无需另建。

目标：旧v1所有报告/下载/围栏回归；v2创建/列表/详情/导出JSON投影、最新已接受来源选择、旧人工版本v1、不跨项目/企业、不同snapshot版本不误读、模型/人工值分离、幂等/不可变、非法模型source拒绝、不接受任意payload。Worker跑API目标、Web原报告目标/局部strict/定向lint；只SQL/port替身及React目标，不冒充DB/原模型/真实HTTP/1440/390。新共享查询出现时正确维护原测试fixture（无AI时返回空），不改预期掩盖失败。10分钟内交核心合同/迁移建议后继续，完成SHA/精确diff/目标/strict/lint/未测及明确STOP，正式标题本地提交。

Placement: this machine (local), the user named it.
