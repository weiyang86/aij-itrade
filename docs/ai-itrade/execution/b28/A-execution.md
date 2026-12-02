# IT-B28-A 原管理能力与授权菜单装配

来源业务dev `111015f2306315d7031d664d9b80c1a7916ec36c`，总控唯一Writer。Task `task_75ee06844275`；256终端席位已满，无Worker/Dispatch/新worktree，不接管unverifiable任务。

定向复用原Foundation授权概览、菜单管理、插件管理和只读操作预检；固定来源、路径和原内容摘要见SOURCE.json。保留原来源使用限制，不推定MIT或发布授权。菜单绑定采用仍与当前Schema兼容的305c096版本，插件面板采用fe19923版本，不全量覆盖新Foundation。

新增实际页面：/auth/overview、/auth/menus、/auth/plugins、/auth/tasks。原SysUser、RBAC、菜单CRUD/锁/审计、插件生命周期、Job/Outbox为唯一owner。授权概览在同一事务重新核验账号与角色两项权限，停用账号无有效权限；未接入的跨组织统计明确标注。运行面板只读取原安全元数据，重试/取消复用原owner并显式确认；本批环境验收不触发重试、Provider或模型。

服务端实际页面目录按原功能权限、运行能力、已启用插件发现尚未注册的真实页面；现有隐藏、停用、软删除节点继续压制发现，不写入或恢复菜单/授权。页面可见不产生API或企业grant。已有菜单配置仍使用原SysMenu，不创建影子菜单表。

验证：`pnpm verify:task IT-050-A` PASS（.artifacts/verification/IT-050-A/run-bNLK5J）；实际owner目标4项、API含测试完整类型、Web完整类型、定向lint通过。原manifest纯校验15项通过。目标数据库保护读检通过55440/ai_itrade_test；本卡没有数据库写入、迁移或新增费用。

候选代码验证不等于完整业务/负责人验收。原AdminShell请求AbortSignal、公共登记及最终真实HTTP/页面由M串行接收；环境就绪、持久保存/真实重登和1440/390在M记录。未实现：最新来源组织部门、资料范围策略、会话消息等尚缺原owner/Schema；不能以入口存在冒称已完成。

root结束本卡实现后滚动进入B/C与M；无其他Writer需要回收，最终root STOP由M统一记录。OWNER_CHECK_PENDING保留，不push、不部署。
