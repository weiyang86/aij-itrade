# IT-B7-F Foundation显式Admin企业范围复用

865-185；Run run_ea85fb033593；实现task_22073e34f87c/ctx_db25342156ca，独立ITRADE-B7-ADMIN-ACCESS，起点b2d5073；候选201af69e662977c809dbeb367e9f3e610ae8ea1b已明确STOP，worker-release确认closed_agent_terminal/released。总控I-185 task_cd5a7f13418c，所有共享改动/数据库/dev由root独占。

## 定向复用与最小适配

固定只读Foundation源224a2d3735ca20579b1fe2603bfb228b07a51c16。AdminWorkspaceAccessService、AuditProjectContext及workspace-admin-policy.cjs三文件逐字节一致，SHA256分别cbe65573cdd475bc17cd76093f75cade0d8b12446d3e885d84d561227d7f1136、d34d68a728ad21bbe35d94f3667b954e4507e54b2eb15c021a8b9ede3f48b11c、10c86f2a3c5a0bc9427ee28a8740353e5186baf88ec59c0ae40738ed3ee53de8。原AuthService.assertSessionInTransaction方法及CJS声明定向原样迁入；WorkspaceContext仅原当前项目事务方法及Config依赖，因业务仓既有直接构造调用保留Optional注入，实际调用缺配置则503，不绕过项目校验。没有覆盖整份Auth/WorkspaceContext或丢失B3/B6修复。

第43增量迁移仅原Workspace组织资格字段、原AdminWorkspaceGrant表/约束及所需Prisma反向关系；不复制部门、会话空间选择、个人空间流程或授权管理UI。原Workspace ID、企业明确映射和成员关系保持；迁移不推断任何Admin grant。通过55440/ai_itrade_test身份/容器/卷保护部署并重复deploy，43条一致，Prisma validate/generate通过，未reset或复制真实库。

业务适配只委托唯一原scope/run/assertInTransaction：真实Admin会话及当前账号状态/实时RBAC AND部署namespace/project AND显式组织Workspace read grant AND业务查看码。SuperAdmin也必须有grant；不将SysUser当ClientMember。目录与读上下文按当前ITradeEnterprise明确映射，事务内多次复验企业、插件、grant和原时钟会话；回调结果与原AuditLog同事务，成功审计失败则回滚且无业务输出。配置型宿主通过ModuleRef延迟取得原Auth/RBAC/Workspace服务，不无条件装入新认证模块。

## 合同修正与明确范围

root早先冻结的`plugin.ai-itrade.marketing.ledger.view`、`trade.ledger.view`不符合原manifest的“模块＋动作”语法，首次运行装配被原校验拒绝，两个HTTP尝试在0检查时fetch failed。保留原校验，改用 **plugin.ai-itrade.marketing-ledger.view / plugin.ai-itrade.trade-ledger.view**（模块marketing-ledger/trade-ledger，动作view）。两条本批创建且未开放入口的旧权限经窄目标核对后停用、保留行和原审计修正记录，仅移除本批合成角色对应关系；未改无关授权或恢复停用数据。新声明与实际元数据同名/模块/动作/路径，重复apply零变更。候选报告中的旧合同保留历史，不反填通过。

合成准备仅新增原admin.workspace.read与两个台账功能码，明确授予原合成运营角色必要码；两个显式read grant分别给测试管理员的企业A、运营的企业B。未授权账号不增权，普通客户角色不变。准备入口`admin-ledger-resources.mjs plan|apply`带原项目身份及既有状态验证，遇停用/冲突拒绝，不自动修复。菜单尚未开放；menus-apply仅留给G实际通过后的总控操作。

为了独立验收前置而不提前装G台账，新增原保护链下只读访问合同API：`/api/plugins/ai-itrade/admin/access/{marketing|trade}/{enterprises|context}`，context仅返回可信项目/企业/Workspace与read，无业务正文/写/导出/文件下载。原PrivateGuard保存服务器固定Admin元数据，原ExceptionFilter委托本适配写原安全失败AuditLog，覆盖JWT/权限/插件/DTO在方法前拒绝；只在真实落库后标记去重。不将其交给ClientMember审计适配。

## 正式验收

`PATH=/opt/homebrew/opt/node@24/bin:$PATH AIJ_VERIFY_WRITER=IT-007-B pnpm verify:task IT-007-B` **run-PWuOXf PASS**：原39目标现用正常ts-node及完整类型执行，完整API源码/测试类型、定向lint全部通过；候选8个缺失共享类型已补齐，不再transpile-only冒充类型成功。

`B7-admin-scope-http.json` **43实际检查PASS**，36个范围请求在原ai-itrade-admin AuditLog各恰好一条：两企业与三个真实后台账号、明确read范围、真实Workspace映射、SuperAdmin无foreign grant404/撤grant空目录、普通无功能码403、匿名/ClientToken401、未知字段400、伪造企业404、namespace错配拒绝、原read及业务码撤销403、账号停用旧会话401、Workspace/企业停用404、项目停用503、原审计INSERT故障503零业务结果、原真实退出后旧会话401及重登恢复。临时负向状态均基于本批已核验有效合成行，finally精确恢复；真实退出不恢复旧会话，不清限流桶。

来源及许可仍PENDING_OWNER_DECISION/公开分发NOT_AUTHORIZED，不推定MIT。无Foundation运行资源写入，无push/部署。本卡仅原显式Admin范围复用CODE_VERIFIED，不代表G台账或127/156/113等父卡完成；G必须依赖I-185实际集成后再开放入口。批次出口仍OWNER_CHECK_PENDING。
