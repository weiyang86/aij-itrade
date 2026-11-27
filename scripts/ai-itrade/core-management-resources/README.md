# B4/B 核心管理资源候选

正式任务：865-170「[IT-B4/B] 装配底座核心管理菜单与可用能力」。本目录提供固定声明、纯计划/校验器和默认 plan、显式 apply 的项目测试库入口。它只登记已有权限定义和六类页面的导航元数据，继续使用既有 RBAC、页面、Controller、Service 和 MenusService.mine。

当前交付是候选，真实 PostgreSQL、HTTP 和页面验收待总控执行。源码存在、替身测试通过、返回计划均不能证明页面实际可用。没有启动任何访问地址。

## 快速复用清单与源码依据

以下均核对于业务起点 `260e8f3d137af3ecb134a70e81b67e3ee507bb82`。同名 `apps/web/app/auth/<页面>/page.tsx` 已接入 AdminShell，对应 `apps/web/app/components/` 组件已有实现；六条路径在 `apps/api/src/menus/menu-availability.service.ts` 的 core `MENU_PAGES` 中，pluginCode 均为 null。

| 页面 / 路径 | 原有入口权限 | 原有 Controller / 能力 | 需适配或缺少的验收条件 |
| --- | --- | --- | --- |
| admin-users `/auth/admin-users` | `admin.user.manage` | `admin/admin-users.controller.ts` → `/api/admin/users`：查询、新建、资料、状态、密码重置、归档 | 完整定义在 Seed 而非 policy 导出；精确适配 action `manage-admin-users`。角色选择还使用 roles API。真实保存/拒绝/审计未测。 |
| roles `/auth/roles` | `admin.role.manage` | `rbac/management.controller.ts` → `/api/admin/roles`，`/api/admin/permissions`：角色及定义管理 | PermissionPanel 使用 `admin.permission.manage`；权限分配另要求 super admin，保留原保留角色限制。不通过脚本赋权。 |
| clients `/auth/clients` | `admin.client.read` | `admin-clients/admin-client-directory.controller.ts` → `/api/admin/clients`：项目客户投影、会话/同意只读、账号启停 | 另需 clientAuth；启停需 `admin.client.manage`、重新认证及既有状态控制。当前页面没有撤销单会话入口，本批不登记 `admin.client.sessions.revoke`。 |
| dictionaries `/auth/dictionaries` | `admin.dict.read` | `dictionaries/dictionaries.controller.ts` → `/api/admin/dicts`、`/api/admin/dict-items`：分类、条目读写 | 写操作需 `admin.dict.manage`，保留插件 owner 限制；manage→read 仍由 `dictionaryEffectivePermissions` 处理。 |
| configuration `/auth/configuration` | `admin.config.manage` | `configuration/configuration.controller.ts`、`external-services.controller.ts`：项目/分层配置、版本、变更、外部服务状态 | 敏感引用另需 `admin.secret.manage`，且引用必须由现有 secret owner 配置；项目/组织 context 须存在并符合状态，部分操作需 super admin；不生成 secret。 |
| audit-logs `/auth/audit-logs` | `admin.log.read` | `audit-log/audit-query.controller.ts` → `/api/admin/logs`：查询和安全详情 | 现有 Service 限制 `workspaceId=null` 并执行脱敏，不是全租户日志查询。真实登录/写入/拒绝审计链由总控检验。 |

Controller 路径均相对于 `apps/api/src/`。另外核对了对应 Service、`rbac/{permissions,management-access,management}.service.ts`、`common/guards/{admin-authorization,permissions}.guard.ts`、`menus/menus.service.ts`、`menus/menu.dto.ts` 和 `apps/api/prisma/schema.prisma`。

权限 code/action/apiPath 来自原 `scripts/{admin,rbac,client-directory,dictionary,configuration,secret,audit}-policy.cjs`。`scripts/database/seed.mjs` 的 `registerDefinition` 及 `scripts/ai-itrade/test-seed.mjs` 确认资源类型是 `api`、module 是 `core`；管理员完整固定 literal 来自 `seed.mjs:171`。不运行该 Foundation Seed。四个原菜单标题/排序/权限来自 `scripts/base-policy.cjs`，仅为另外两个已有页面补导航标题/排序。`source.test.mjs` 固定检查这些字段及页面权限，源码漂移须先处理测试结果，不能猜测新语义。

AppModule 的实际装配条件：六类核心能力需要 `capabilities.auth`，运行时又要求 auth 必须有 database；客户 Controller 还要求 `capabilities.clientAuth`。`scripts/ai-itrade/test-config.mjs` 的初始化源码设定三者为 true、storage 为 false、enabledPlugins 为 ai-itrade。Worker 没有读取或复制实际环境/凭据，故这不是当前运行状态证据。脚本也不改变 runtime flags、插件安装或项目状态。

## 固定登记范围

`resources.mjs` 声明 10 个已有 permission definitions：

| permissionCode | action | apiPath |
| --- | --- | --- |
| admin.user.manage | manage-admin-users | /api/admin/users |
| admin.role.manage | manage-roles | /api/admin/roles |
| admin.permission.manage | manage-permissions | /api/admin/permissions |
| admin.client.read | read-client-directory | /api/admin/clients |
| admin.client.manage | change-client-account-status | /api/admin/clients/status |
| admin.dict.read | read-dictionaries | /api/admin/dicts |
| admin.dict.manage | manage-dictionaries | /api/admin/dicts |
| admin.config.manage | manage-configuration | /api/admin/scoped-configs |
| admin.secret.manage | manage-secret-references | /api/admin/secret-references |
| admin.log.read | read-audit-logs | /api/admin/logs |

所有新权限 status=active、resourceType=api、module=core。权限自然身份为 permissionCode，已有同码记录的 resourceType/module/action/apiPath/status 必须完全一致；保留已有 id 和自定义名称。SysPermission 当前没有 deletedAt 字段；权限停用会拒绝，绝不改回 active。

新目录 id=`itrade-core-management-directory`、存储 path=`/auth/core-management`、parentId=null、type=directory、permissionCode=null、pluginCode=null。SysMenu.path 是必填唯一字符串；该目录存储键没有新建页面。现有 MenusService.mine 输出 directory.path=null，且只有授权、available 的子节点存在时才保留目录。

六个 menu 的固定 id 是 `itrade-core-menu-<页面名>`，parentId 指向上述目录，path 仅允许表中六条；pluginCode=null、status=active、visible=true。以固定 id+path 为本批新身份：旧菜单若同路径但不同 id，或相同 id 占据别的路径，会完整拒绝，交由总控判断接收方案；本脚本不接管旧记录。已有目标的 parentId/type/permissionCode/pluginCode/status/visible/deletedAt 必须匹配，自定义 title/icon/sortOrder 保留。目录或页面下有外来子节点也拒绝；菜单总量遵循现有 500 条未软删记录限制。

全空替身快照的计划为 10 permission + 1 directory + 6 menu，即 17 次 create；真实库可能已有部分定义，以受保护 plan 为准。重复为 0 次 create。已有 AI-iTrade 插件菜单原样保留；不创建任何 role/user/client、grant、配置值、业务数据、审计日志或 migration。注册 active 定义会按现有 PermissionsService 规则增加 super admin 的 effectivePermissions，但不会改任何角色授权关联；普通角色仍由原 RBAC 解析。

## 总控使用入口

只在总控已核验的主工作区使用，其本地测试状态须已经由现有工具建立。Worker 不运行以下数据库命令，不复制 `.local-data` 或 `.env`。

```sh
# 默认只读计划，或显式 plan
node scripts/ai-itrade/core-management-resources/main.mjs
node scripts/ai-itrade/core-management-resources/main.mjs plan

# 仅明确的 apply 才写入
node scripts/ai-itrade/core-management-resources/main.mjs apply
```

CLI 仅接受零个参数或单个 plan/apply，不接受连接串、manifest、任意路径或 seed 参数。导入模块无数据库、凭据或文件读取副作用。`main()` 始终复用 `withTestDatabase`：它加载当前项目私有状态、检查 local Unix Docker 与仓库/项目/test/instance labels、容器镜像/端口和数据卷，并验证 `TEST_DATABASE_URL` 为 `127.0.0.1:55440/ai_itrade_test`、schema=public、用户 ai_itrade_test；拒绝 DATABASE_URL 与显式变量冲突。实际容器内 PostgreSQL 端口是 5432，外部端口是 55440。

入口创建独立 PrismaClient，并在交互事务内再次核对 current_database/current_user/session_user/server port/PG16 version 与已验证连接身份一致。plan 使用 RepeatableRead + `SET TRANSACTION READ ONLY`。apply 使用现有 `aij-admin-users-write` advisory lock，再锁定 `public.sys_permission,public.sys_menu IN SHARE ROW EXCLUSIVE MODE`；使用 ReadCommitted，使等待锁后读取到的资源快照包含先前已提交变更，并由表锁阻止校验至提交间的写入竞争。随后读取包括停用/软删在内的完整资源集合，全部计划通过才按权限→目录→菜单顺序 create；任何冲突、create 失败或事务超时完整回滚。事务 maxWait=3s、timeout=10s；不自动重试或重建环境。

`createRunner` 是同一入口实现的替身注入点，`planCoreResources(snapshot)` 和 `validateDeclaration(candidate)` 为纯函数。它们供目标测试/总控核验使用，不能拿注入替身当成已执行保护的真实数据库入口。CLI 错误只输出固定拒绝码，不打印原始 pg/Prisma/文件异常、SQL 值或连接串。

## 目标验证与总控接收

本工作区独立 frozen install，Node v24.21.0 / pnpm 10.0.0。PrismaClient 通过现有 compilation-only wrapper 生成，不连接数据库或加载环境。

```sh
node --test scripts/ai-itrade/core-management-resources/*.test.mjs
pnpm exec tsc -p scripts/ai-itrade/core-management-resources/tsconfig.json
pnpm exec eslint scripts/ai-itrade/core-management-resources --max-warnings=0
```

测试覆盖声明/path allowlist、重复、权限语义碰撞、停用/隐藏/软删拒绝、id/path 双碰撞、归属/层级拒绝、展示元数据保留、已有插件菜单和角色关联保留、先全验再插入、插入失败回滚、目标/实际身份拒绝、默认 plan/显式 apply 和 CLI 错误脱敏。内存事务替身证明执行顺序和错误传播，不验证 PG 事务、锁、schema constraints 或网络。

总控后续接收步骤：

1. 在正式新门禁 IT-002-B 中接收候选，复验目标测试/类型/lint；不得以旧 AF 门禁替代。
2. 在主工作区重验测试库实际身份、容器和卷，保存 role/user/menu grant 关联及 AI-iTrade 插件菜单基线；运行 plan，审阅实际增量后显式 apply，再次 apply 确认 0 变化与基线保留。
3. 在受控 PG 条件下验证停用/软删/身份或路径碰撞零写入，以及真实事务中途失败的完整回滚；测试数据变更/恢复由总控独占。
4. 使用现有主测试服务验证无会话 401、无权限 403、有效身份成功、六类菜单仅按授权出现、directory.path=null、已有 AI-iTrade 入口不动，逐页验证现有功能。字典/配置/管理员/角色使用专用合成数据保存后读回；客户启停沿用重新认证、状态转换和拒绝路径；检查相应真实 audit 的成功/拒绝、关联与脱敏。
5. 缺角色 grant、runtime flag、项目 context、secretRef 或已有菜单身份不兼容时记录精确条件，交对应 owner；不能通过本脚本自动修复授权、环境或归属。

本卡没有接线公共 API、路由、schema、policy、registry、正式 RUN；没有注册/运行正式门禁、运行重型 build、push 或更改 Linear 状态。候选交接后 Writer STOP，后续依赖总控 IT-002-B 的真实集成/验证 Task ID；当前不生成假的下游依赖或 CODE_VERIFIED 结论。
