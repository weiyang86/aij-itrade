# IT-B8-H 原贸易报告AI来源快照与历史兼容

候选b530f5a6fadb1f1fbac5e44eee8c1ec696dc6191，H明确STOP并释放，原Report owner的白名单v2快照与原Web报告组件定向接收。公共迁移46（format_version允许1/2）由M统一提交，无历史row改写。

正式`IT-024-C/run-eagwts` PASS，API20/Web18目标通过；完整API/Web类型和定向lint通过。G真实三类型选择已保存人工复核v2→报告创建幂等→列表详情→管理员/运营JSON下载字节一致、普通用户403、原审计故障零报告/零下载通过。

总控另运行`node scripts/verification/itrade/b8-report-compat.mjs --execute`：从已提交B7/8ff93eb读取原formatter，确认原parseDraft/DTO未变，对一份真实旧v1报告当前HTTP read/export逐字节比对；原预期与下载SHA256均15cea96e4fd1ddb2d62d300ddd28b7584acbf86d703d174cf1c9bd95304a1468，持久快照未改写，新增模型0。证据B8-report-v1-compat.json。此处运行原formatter只是预期字节，认证/授权/审计/下载来自真实当前HTTP。

记录新旧来源标题和formatVersion，不将人工报告冒充OCR、风险/合规结论；未来模型建议不会覆盖历史报告。页面与最终HEAD由M收取，145/147父卡完整范围和负责人验收保留。
