# IT-B9-C 企业业务处理指标与明细

起点6fcc009，候选a1eeff0e33e15abc2ac1c6531c43bd3eb5230617，仅business-overview新目录9文件608行。Worker task_2dd6f6b364e5/ctx_1a5d1bc89803明确STOP并released后精确接收。正式IT-025-A/run-3nlIaC PASS：10目标、局部strict、定向lint；原Gate新增collection事件在root M接收，完整API类型目前通过。没有DB/模型/身份新owner。

六项真值定义见目录交接与metrics.ts；聚合/明细同asOf窗口、同cohort，普通用户本人/分派，父记录与Assignment稳定顺序SHARE锁，锁间撤销拒绝，不用asOf保留旧授权。未装来源null，已装实际空才0。识别严格校验后去重再分页；原版本/报告/活动从原父归属计数，不复制统计表。真实SQL复算、锁等待/撤权、HTTP和D原生页面尚待M，200未Done。

只读R task_ea27958162a3/ctx_b019491743e2已STOP/released：发现C活动href携带campaignId+recordId、D安全目标仅接受单recordId的P1拼接问题，root将在D明确STOP交接后最小修复并补实际C投影目标，不放宽任意URL/query。未改Foundation或公共Admin，无push/部署，OWNER_CHECK_PENDING。
