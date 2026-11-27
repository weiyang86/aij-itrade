# IT-005/S1 企业范围规则接收

865-124，Run `run_ea85fb033593`，总控集成 Task `task_76159d2ed382`，真实前置候选 `task_bf94222d65f3` / IT004 `task_a28f4e97d71e`。Worker Dispatch `ctx_26982b1a93d1`，注册worktree `ITRADE-IT005-S1`，起点 `7c91b86`，候选 `1c618959a0eadd6b89c34354bc82e962a685da77`，仅enterprise-scope四文件，STOP且已释放。总控从干净dev `e753df892678f779e19dbc981fb7fa65f3102623` 精确接收。

纯函数 `evaluateEnterpriseScope(facts, selection, now)` 使用宿主已验证会话、唯一真实企业成员、企业状态、显式独立动作grant及可信记录归属/分派。项目管理员也只能访问显式授权企业；运营仅本企业；普通用户限本人或明确分派记录。读、写、导出互不推导。会话/成员/企业/grant失效、错项目/主体、伪造范围、未知角色动作、重复或矛盾事实均拒绝；无当前企业不选第一家兜底，拒绝不泄漏企业数据。必传now保证确定性，运行时检查不依赖TS类型断言。

总控审查合同与真实实现，保留保守单一membership约束；这不是新建身份模型或真实AIJ企业成员适配。函数不能验签或证明facts来源，禁止把req.body或Workspace成员填成可信企业事实。未接入guard/controller/service，不会改变现有HTTP权限结果。具体输入及291项矩阵见目录README和类型文件。

正式 `AIJ_VERIFY_WRITER=IT-005 pnpm verify:task IT-005` PASS；`.artifacts/verification/IT-005/run-vNfCP5/`，291/291真实node:test+ts-node、实际API源码与测试全量typecheck均通过。定向ESLint与diff检查通过。无DB/服务连接，无迁移/权限码/共享contracts/锁文件变化；无本卡新增访问地址或审计记录，不以纯规则测试冒充真实三角色联调。

本卡CODE_VERIFIED，真实会话/RBAC到企业成员/授权/记录的可信适配、撤权与并发业务读写和完整AT-01按865-128前置执行，父卡不关闭。下游引用本集成Task `task_76159d2ed382`，不以Worker候选完成代替接收。批次OWNER_CHECK_PENDING，仅本地提交，无push或部署。
