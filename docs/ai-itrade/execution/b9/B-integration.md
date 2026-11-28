# IT-B9-B 贸易分析页面与报告来源适配

起点6fcc009，候选26454840a5c5ecc5c38dac0ff06f021ab1e3b453，19文件+1016/-13，Writer task_f033d342d19a/ctx_11f5d04ff2ec/ITRADE-B9-ANALYSIS-UI明确STOP且已released。总控只接精确目录、可选analysis props、v1/v2/v3前端报告适配及新增纯API投影，不接公共路由/Host/原ReportService或schema。

正式IT-023-B/run-Vajnd2 PASS：66目标（新分析13/报告21/文档16/识别16）、完整Web类型和本卡定向lint；Worker另外已做API投影局部strict。目标覆盖服务器保存历史源、引文/原文定位、人工追加版本/CAS/历史、SDK与组件迟到fence、未知Run同key及原v1/v2兼容。当前不表示真实DB/模型/HTTP/原生页面通过，199保持In Progress，root M task_06c18e92171f后续装配验收。

报告桥必须从A在原Report事务readConfirmedInScope获得可信投影，剥离并核对其source后将精确白名单字段交buildAnalysisReportSnapshot；原owner负责授权、版本幂等、表与文件引用。原v1/v2历史字节待真实回归；v3不是合规结论。API adapter第四参数借原reports.create，未接则动作禁用。无新身份/模型/审计/FileAsset真值，无push/部署，OWNER_CHECK_PENDING。
