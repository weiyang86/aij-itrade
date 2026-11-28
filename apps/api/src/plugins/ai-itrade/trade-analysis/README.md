# IT-B9-A 贸易分析建议服务与人工版本

Writer: task_22f9016b3e62 / ctx_49d0914bbb1b，工作区 ITRADE-B9-TRADE-ANALYSIS；起始 SHA `6fcc009168a861767fe5f922a244d3cc8abf7b03`。只新增本目录；原 trade-recognition、model-execution、trade-reports 只读。复用原 BusinessAccess、TradeDraft/parseDraft、MarketingModelContext/Result 和 recognition 的严格基础校验；分析建议/人工历史是本卡业务差异。

冻结接口：`model.port.ts` 的 `ITRADE_TRADE_ANALYSIS_MODEL` / `TradeAnalysisModelPort` 使用固定 Agent `itrade-trade-analysis-v1`、Prompt `itrade-trade-analysis/v1`；`types.ts` 导出响应与 `ConfirmedAnalysisProjection`。`TradeAnalysisService.readConfirmedInScope(scope,recordId,analysisId,reviewRevision)` 在原 Report owner 已授权的同一事务内重验原 Run/Trace、不可变保存源、建议和指定人工版本，返回固定投影，不建立报告、文件、模型或成本 owner。

`submit.expectedRevision` 选择真实已保存版本（允许历史）；同一客户端幂等 key 不可改绑来源。fieldsJson 为服务器对保存的 manual fields 的 JSON.stringify，不接受客户端原文/字段/身份。text 与 fieldsJson 同时约束 UTF-16/UTF-8 6000/4000，总输入三个字段 UTF-8 ≤9000，超限 400，不截断。建议仅接受原文 quote/occurrence，服务器精确计算 UTF-16 `[start,end)`；最多六项，拒绝模型自报偏移、额外可信风险/合规字段和虚构引文。data-gap 与 logistics-check 的所有展示必须标“待核实”，无可信法律/风险结论；固定 Agent 指令由 root 原装配 owner 配置。

人工内容只允许 summary/title/detail 编辑；完整 item id/kind 集合必须与保存建议一致，不能改 quote、偏移或建议。每次以 expectedReviewRevision（首次 0）CAS 后单独追加 revision 1、2…，保留 confirmedBy/confirmedAt；历史确认可继续，文档不改写。refresh 仅原 requester，绑定 Run 后只 read 原 Run，failed/unknown 不新建收费请求。模型等待不占业务事务，request/refresh/settle 分别重验原 Gate，迟到结果仅属于不可变原版本。

Root 接线边界：登记 controller/provider；原 BusinessAccess 接收 analysis-{request,list,read,refresh,settle,review,reviews,review-read}；list/read/reviews/review-read 为 view，其余 operate，request/refresh/settle 额外重验 workspace.ai.execute/read。入口拒绝审计的 recordId 从 params.id 读取；无新授权 owner。`migration-proposal.sql` 仅建议，root 审查并迁入公共 schema/migration 后执行；本 Worker 不运行 DB、服务或真实模型。Root ReportService 校验请求 sourceRevision 与投影 sourceRevision 一致，再调用 B 的纯快照投影；v3 幂等/旧格式触发器由 root 维护。

验证与 STOP 见本目录 `HANDOFF.md`。单元测试的内存 SQL/Gate/模型替身只验证局部合同，不等于真实数据库、HTTP 或模型验收；本地候选不代表负责人接收。
