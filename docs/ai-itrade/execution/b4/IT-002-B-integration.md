# 865-170 底座核心管理菜单与可用能力

Run run_ea85fb033593；Writer task_bb52f1a08d54 / ctx_30896d73a7bd；注册 worktree ITRADE-B4-CORE-MENUS，从260e8f3交回aec90c6，明确STOP并释放。总控集成 task_490473057258，从5383f34串行接收；无push、部署、Foundation写入。

## 实际交付

核对现有Controller、页面及权限后，登记核心管理目录和六页：管理员账号 `/auth/admin-users`、角色与权限 `/auth/roles`、客户账号 `/auth/clients`、字典 `/auth/dictionaries`、配置 `/auth/configuration`、审计 `/auth/audit-logs`。端口Web4775/API4776，仅本项目test环境。菜单来自后端授权，未静态伪造原型全部栏目。

复用现有账号、会话、RBAC、CSRF、审计与服务；新增受目标保护的固定菜单/权限元数据入口，不新增身份或审计真值。首次需12条定义，重复执行0新增；不分配角色权限、不恢复停用/软删、不覆盖既有授权和AI-iTrade菜单。文件、异步运行条件仍缺；密钥引用只沿用已有引用配置，不读取/复制其他项目秘密。

真实页面发现Ant Design延迟挂载Modal中的Form在首次编辑时丢失预填值。总控修复管理员、角色/权限、字典/条目、配置四个组件的挂载后初始化，关闭仍清除敏感输入；未改变认证/权限判断。最初仅initialValues与clearOnDestroy的尝试在开发StrictMode中仍丢值，已撤掉该尝试并用实际页面保存重读验证最终修复。

## 验证与边界

- 正式 `IT-002-B/run-BO1VG3` PASS：17项目标测试、strict/checkJs、完整Web typecheck、4项真实PG检查、61项真实HTTP；定向lint与diff检查通过。前次run-2lpWDw在UI整改前通过，不替代最终门禁。
- PG写前重验127.0.0.1:55440 / ai_itrade_test、连接身份、所属容器和卷。事务内仅临时处理自有新叶节点，验证插入后实际SQL除零回滚、停用/软删冲突拒绝；原角色grant、roleMenu与插件菜单不变，无reset或迁移。
- HTTP覆盖六类授权菜单/列表、匿名401、无权限403、合成管理员/角色/字典创建修改读回、只读角色写入403、配置版本冲突409与越scope403、恢复原配置、撤权后重检、停用旧会话401、启用不恢复旧会话、四类关联审计及脱敏。所有合成账号凭据仅本机忽略配置。
- 真实浏览器：字典、角色、管理员资料分别编辑、保存、整页刷新后读回；项目配置30→32→刷新32→恢复30→刷新30，保留原disabled状态与版本历史。客户账号7条查询与审计20条查询均正常，无错误提示。
- 独立浏览器匿名直接访问字典页进入登录；无权限合成管理员登录后直接打开同页显示“你没有访问此页面的权限”，0条记录、0个核心导航链接。
- 页面PATCH200与重读GET200已观察；浏览器CORS未暴露关联ID响应头，服务端关联审计另由HTTP/PG验证。既有CoreManagementAccess审计method/path为空，不宣称这些字段完整。

保留失败事实：中文路径CLI测试最初因URL.pathname百分号编码失败，改fileURLToPath后通过；PG验证首次最终比较因Date/JSON表达不一致失败，保留原结果并规范化比较重跑4项通过；HTTP最初对既有错误信封的错误假设失败，修正为实际success:false/no-store合同后61项通过。没有更改401/403保护来迁就测试。

证据：`.artifacts/verification/IT-002-B/run-BO1VG3/`、`.artifacts/itrade-test/B4-core-resources-before.json`、`B4-core-resources-plan.json`、`B4-core-management-http-first-pass.json`、当前PG/HTTP报告及失败副本。截图随外壳接收后另记实际SHA，不将旧壳截图冒充新版。

此卡仅独立宿主核心管理装配CODE_VERIFIED。112认证渠道仍阻塞，113/115/126/127/129等业务父卡保留完整前置，不由本卡解锁。批次OWNER_CHECK_PENDING。
