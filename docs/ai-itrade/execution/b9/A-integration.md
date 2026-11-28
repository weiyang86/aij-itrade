# IT-B9-A 贸易分析建议服务与人工版本

来源6fcc009；Worker task_22f9016b3e62/ctx_49d0914bbb1b/ITRADE-B9-TRADE-ANALYSIS候选1595819edbaaaa90bf69534cc8c736b2dca7f4bb，11新文件/1035行，明确STOP且root回读released/closed_agent_terminal后精确接收。原19目标、局部strict/lint通过；root审查两表SQL建议与原模型/报告port，不执行Worker SQL。

总控必要收紧：固定Prompt要求1–6个有原文依据的项目，原parser允许0项会把空分析当成功；模型建议及人工确认均改为至少1项，增加空结果拒绝目标。原纯测试中将空建议作为无关的长输入正向fixture，改为带真实x引文的正向fixture保留UTF8/总长度边界检查；不放宽预期来通过。首次IT-023-A/run-7vX9xh失败完整保留，随后IT-023-A/run-gOdqMW PASS：20目标/完整API类型/定向lint。

当前只代码候选与目标门禁通过，真实DB并发/触发器、三类供应商Run、HTTP成功/拒绝/审计回滚、页面两宽/重登、原Report v3与v1/v2字节兼容，均由root M task_06c18e92171f继续串行验收；在此之前198不Done。模型仅原AIJ owner，原运行和unknown/预留保留，无第二队列/成本/身份/授权真值。源码及SQL仅独立trade-analysis目录，原Foundation未修改，无push/部署。负责人接收保持OWNER_CHECK_PENDING。
