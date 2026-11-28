# IT-B6-A 邮箱业务路径权限门禁与真实操作范围验收

Linear865-179，Run run_ea85fb033593；候选Task task_fc9a8da2945a / Dispatch ctx_71c0fd8e384d，bf6b32907e73ff27ec10ae2ec105576d3d1333e1，Writer已明确STOP并释放。总控集成Task task_7000e5a49de4；起点e6917136fd272e1f0ce043a5efdb0509a291f923。

复用原ClientAuthService/WorkspaceContextService/PluginRuntimeAccessService与124规则、ScopedRecord/Assignment和AuditLog。新目录只是事务业务适配层，无第二套身份/权限/归属/审计。三角色均要求真实成员和明确grant，普通用户本人/明确分派，邮箱验证每次复检。operate直接FOR UPDATE，成功数据/版本/审计同事务；原会话执行后及审计后重检。安全文件404在总控接收后补充并回归，不回显路径/正文。

正式`pnpm verify:task IT-007-A`通过，证据`.artifacts/verification/IT-007-A/run-ffUFJj/`：100目标、完整API类型、定向lint通过。真实门禁并非allowed探针：总控已用B营销模块执行66项HTTP/PG检查（`.artifacts/itrade-test/B6-marketing-http.json`），包括两企业三角色实际创建、修改、版本、独立导出，匿名401、跨企业/用户403、失效成员/邮箱/停用、撤权后复检、撤权锁等待并发、更新一成功一409、审计故障时创建回滚和导出无数据。普通用户operate是本项目六个纯合成角色的最小显式测试授权，普通用户无export；未覆盖或恢复既有授权。

本卡提交只接收门禁与正式注册/记录；其宿主provider、业务路由及真实页面由紧随的865-180总控接线提交，I-179须等该集成SHA及回读后才完成，不把孤立目录提交当可运行模块。候选测试不能冒充真实HTTP；首次B跨Web源码测试导致API rootDir失败，已由B集成修复并完整类型复跑通过。原112/113父卡和blockedBy不变，B6独立邮箱业务路径不代表完整113或手机号渠道通过。

影响：新增业务事务适配；本卡不改数据库/共享路由/环境，业务请求产生原AuditLog固定安全摘要。人工复验：邮箱登录→营销真实模块→保存/版本/授权导出，换普通用户验证本人/分派范围和跨用户拒绝。批次出口仍OWNER_CHECK_PENDING，不push、不部署。
