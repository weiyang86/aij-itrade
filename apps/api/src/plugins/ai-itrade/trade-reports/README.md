# 人工复核报告

沿用原 TradeReports Service/Table/Controller、B6 原持久版本与受控文件引用、BusinessAccess 事务及 AuditLog。POST DTO、GET 路径、原 export 权限与 `trade-review-{id}.json` 文件名不变；不引入渲染器、文件存储或模型调用。

v1 标题仍为“人工复核报告 / 未进行AI识别或风险分析”，不更新历史行；列表与详情返回存储版本/标题，原 v1 导出投影与字节序保持。无已接受 AI 来源的人工版本仍创建 v1。

v2 标题为“人工复核报告 / 含AI识别来源，未进行风险分析”。原 snapshot 增加 `recognition={id,runId,traceId,promptVersion,sourceRevision,reviewedRevision,appliesToSelectedRevision,suggestion,review}`；suggestion 保留严格模型字段与原文位置，review 独立保存人工类型、摘要和字段。来源只选当前 project/enterprise/record 下最近 `reviewedRevision<=选定版本` 的已接受建议；后续人工版本标 `appliesToSelectedRevision=false`，不称其重新识别。

原 scoped_record → document 锁顺序不变；创建在原事务中读取指定持久版本、来源、原文及复核版本，并验证 Run/Trace 的 project/workspace/requester/agent/job/status/capability 引用。损坏的已接受来源失败关闭，未接受/解析失败建议不成为已复核来源。来源 JSON 严格白名单投影，不复制 private Run snapshot、SecretRef、headers 或原始错误；读取历史报告只依赖存储快照，不因模型内容过期重新识别或回填。

## root 迁移建议（Worker 未执行）

基线 `20261128041000_ai_itrade_trade_reports/migration.sql` 使用 PostgreSQL 默认 CHECK 名称。root 核对实际名称后串行新增以下迁移，不更新历史行，不改变既有唯一键和 UPDATE/DELETE/TRUNCATE 不可变 trigger：

```sql
ALTER TABLE ai_itrade_trade_document_report
  DROP CONSTRAINT ai_itrade_trade_document_report_format_version_check;
ALTER TABLE ai_itrade_trade_document_report
  ADD CONSTRAINT ai_itrade_trade_document_report_format_version_check
  CHECK (format_version IN (1, 2));
```

历史 B7 装配记录见 `docs/ai-itrade/execution/b7/C-candidate.md`，本次差异/目标验证/STOP 交接见 `docs/ai-itrade/execution/b8/H-candidate.md`。真实 B7 v1 hash、PG、HTTP、模型和 1440/390 页面由 root 验证，候选替身测试不代表真实通过。
