# 角色与权限管理 API（AF-016）

AF-017当前增量：统一admin APP_GUARD复用JWT/权限Guard，替代重复局部UseGuards，既有DTO/Service/权限声明与CRUD契约保持；原人工API已核验停止并保留库/凭据。当前AF-017人工地址/账号/权限与停止命令见[RBAC指南](RBAC_AUTHORIZATION.md)当前节，下文旧PID/库按历史阅读。

负责人已裁定AF-016沿用本聊天的角色与权限管理API并接收；Trea独立门禁263项+2宿主PASS，原报告范围冲突由负责人裁定、不改写原报告。会话撤销/HttpOnly/Secure/SameSite/CSRF另行编号且未实现，**人工待验**。当前恢复记录见[执行记录第7节](../execution/AF-016.md)。

唯一实现为apps/api/src/rbac/management.{controller,dto,service}.ts，RbacModule导出并由现有宿主消费。JWT/PermissionsGuard/PermissionsService/Prisma复用；AF-015写事务、去敏错误和成功审计抽到同模块ManagementAccessService，管理员与RBAC写操作取得同一数据库局部事务锁，锁后重查操作者。模型、initial、认证核心和依赖版本不变。

## 1. 实际入口

角色入口均要求active `admin.role.manage`，权限管理入口均要求active `admin.permission.manage`，先JWT再RBAC。无身份401、无权限403、输入错误400、重复/受保护或引用冲突409、目标缺失/角色已软删404、数据库或迁移异常503。统一响应data及no-store，错误不回显输入或SQL。

| 方法/地址 | 输入和行为 |
| --- | --- |
| GET /api/admin/roles | page默认1、上限10000；pageSize默认20、上限100；q至多64字符匹配code/name；status仅active/disabled。200分页items/total/page/pageSize，排除软删 |
| GET /api/admin/roles/:id | 200安全角色资料及permissionIds；dataScope仅现有元数据，不提供租户或行级授权 |
| POST /api/admin/roles | roleCode为3–64小写字母开头的字母/数字/_；roleName为1–64非全空白字符，可选remark（最多256，可null）。201/id，创建active空角色，不自动绑定用户/权限 |
| PATCH /api/admin/roles/:id | roleName/remark至少一项，remark可null；200/id，不能改code、dataScope、状态或授权 |
| PATCH /api/admin/roles/:id/status | enabled必须JSON boolean；200/id；停用后现有JWT的该角色授权立即失效 |
| PUT /api/admin/roles/:id/permissions | 完整替换permissionIds（唯一有效ID，至多100项，全部必须active），[]清空；仅当前DB超级管理员。200/id；校验/清旧/建新/audit在同一事务，不跳过坏ID后部分成功 |
| DELETE /api/admin/roles/:id | 软删：disabled/deletedAt，并在同一事务解除该角色的权限关联；保留角色/用户名关联/代码唯一占位，历史菜单关联保持但不宣称菜单运行时。200/id/deleted=true |
| GET /api/admin/permissions/manage | 管理列表，含id/status及停用项；同角色有界分页、q匹配code/name、status筛选 |
| GET /api/admin/permissions/:id | 200权限定义安全字段 |
| POST /api/admin/permissions | permissionCode仅custom.*（最多128，小写字母/数字及._-分段）、permissionName非空最多64、resourceType仅menu/button/api/data、action小写字母开头最多64；apiPath可null或最多256的/api路径，不接受外部URL/query。module由服务端固定custom，201/id |
| PATCH /api/admin/permissions/:id | permissionName/apiPath至少一项；apiPath可null。code/module/action/resourceType不可改，200/id |
| PATCH /api/admin/permissions/:id/status | enabled boolean；200/id。停用自定义定义会立即从有效权限中移除 |
| DELETE /api/admin/permissions/:id | 仅自定义且没有任何角色关联、菜单permissionCode字符串引用时硬删除；200/id/deleted=true，再读404。有引用409，不级联清空他人角色/菜单 |

既有GET /api/admin/permissions保留aij.bootstrap.admin限定只读目录和原数组契约，GET /api/admin/permissions/my保留JWT身份自查。管理列表单列/manage，不能用旧bootstrap标识写管理接口；apiPath只是元数据，不会为同名路由自动授权。静态/my、/manage在动态/:id前注册，实测不被吞掉。

普通获权账号只能修改未分配且无权限关联的角色，已分配/有授权角色即403；不能通过改角色给自己或他人提权。只有当前DB isSuperAdmin才可绑定权限或修改这类角色，Token/header/query/名为super_admin的角色不提供该标志。aij_*及super_admin为保留角色，API禁止创建/修改/停用/删除（400/409）；非custom或module非custom的代码owner权限不能改名/停用/删除（409），含既有bootstrap与三个管理定义。真正超级管理员自身安全仍由AF-015保护，不照搬源角色名旁路。

所有成功写入与最小rbac-management audit同事务，记录固定action、操作者/目标ID、关联ID和字段名，不记录提交的名字/备注/路径/密码/hash/JWT。Guard拒绝沿用RBAC最小审计；DTO/无身份/DB故障/事务内晚期拒绝不宣称全量持久审计。没有菜单/按钮/页面、插件权限挂载、客户Workspace或行级授权、通用审计及JWT刷新/撤销；改密仍不撤销既有15分钟JWT。

## 2. 显式Seed与隔离

```bash
pnpm run db:seed -- test --acceptance ID --rbac-management
# 新目标如需管理员管理定义/首次随机凭据，再显式加 --admin-users / --generate-credentials
```

ID必须来自本机已记录的允许任务验收库；普通dev/test未deploy，上例不是已向它们写入的证据。每次先验证目标/资源/身份/迁移checksum；只注册admin.role.manage与admin.permission.manage的api/core定义，不加角色授权或修复撤销；已有status/资料/密码/角色保留，元数据冲突整笔回滚。默认Seed仍七行；只带rbac标志首次九行，另带admin-users为十行。没有默认开启插件或迁业务权限。AF-016只在自身新逻辑测试库建立合成fixture，另运行显式已注册前序回归，不触碰原产品库。

## 3. 本机人工观察（待执行）

Codex实际准备状态见.artifacts/af-016/manual.json，PID 73178、库 `aij_foundation_af016_test_d17029a1b81aa94d`，API仅loopback3656。Web3655未启动，没有角色/权限页面。

| 入口/账号 | 实际用途/预期 |
| --- | --- |
| http://localhost:3656/api/health、/api/ready | 进程/真实DB及迁移各200 |
| POST http://localhost:3656/api/auth/login | JSON username/password，成功Bearer仅留本机安全客户端/内存 |
| http://localhost:3656/api/admin/roles | 角色列表，root/manager/reader分别200/200/403，无Bearer401 |
| http://localhost:3656/api/admin/permissions/manage | 权限管理列表，同样200/200/403 |
| aij-admin | DB超级管理员；初始密码在.local-data/seed/test/aij_foundation_af016_test_d17029a1b81aa94d/initial-admin.json |
| af016-manager | 两个管理权限；初始密码在.local-data/seed/test/aij_foundation_af016_test_d17029a1b81aa94d/rbac-management-accounts.json对应username |
| af016-reader | 仅bootstrap只读目录，管理403；同一rbac-management-accounts.json对应username |

绝对仓库根 `/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation`。DB无密码地址 `postgresql://aij_foundation_test@127.0.0.1:55433/aij_foundation_af016_test_d17029a1b81aa94d`，DB密码单独在.local-data/postgres/test/postgres-password。负责人只在本机读初始密码/安全客户端输入，不放命令参数、聊天或报告；JWT key在忽略auth目录，客户端无需读取。已有账号/密码不重置，初始文件不是人工改密后当前密码保证；ExFAT不作为POSIX权限隔离证明。

1. Trea已提供独立复核门禁结果，原报告保留；负责人继续人工观察health/ready200，无Bearer管理401，再用三账号登录；角色与管理定义列表200/200/403。旧只读目录root/manager/reader分别200/403/200，/my三者均200。
2. 用manager创建唯一合成roleCode（如af016_human_时间戳），读详情、分页查到；PATCH名字/清空remark，再停用/启用后重读状态匹配。重复code409、未知字段dataScope/permissionIds/非法status400，修改自身已分配manager角色403。
3. 用manager创建唯一custom.af016human.*定义，读/改名/清空apiPath、停用/启用；创建core代码或伪造module400，修改/停用/删除core定义409；元数据apiPath不授予管理员API访问权。
4. manager PUT角色权限403；root用上一步真实ID绑定成功，非法/重复/停用ID400且原关联不变。用root通过AF-015创建独立合成账号并绑定该角色，给角色加入现有admin.user.manage后该账号可管理管理员；同JWT清空授权或停用角色后403，恢复后200。只修改新建合成角色/账号，不修改三观察账号。
5. 有关联权限DELETE409；root删除新角色后详情404、角色码仍占位409、用户关联保留而权限关联清除。权限现在无其他引用可DELETE200，再读404；检查最小audit含对应固定action/关联ID而无提交值/秘密。
6. 自动测试已做并发重复、第二Seed定义冲突回滚、真断自身逻辑库/恢复和关闭零池；人工无需停PostgreSQL或连接原15435。观察不是全量管理面或客户租户验收。

自动三账号脚本与PREPARED不替负责人操作；本轮未调用浏览器，不宣称工具策略或页面通过。CORS不是管理员授权。

## 4. 安全停止与复跑

```bash
node scripts/verification/rbac-management-manual.mjs stop
# 仅指定Writer，且3656已释放：
pnpm run verify:task -- AF-016
pnpm run verify:task -- AF-016 --prepare-manual
```

stop核对任务/库、PID/PPID/CWD/完整命令/birth后只SIGTERM记录的自有API，等真实零池；不按端口kill。复用唯一生命周期，已有密码/角色不静默重置。保留库/卷/凭据，不reset/drop/down -v。完整命令/退出码与保护记录见[AF-016执行记录](../execution/AF-016.md)。**负责人已接收角色权限交付，人工待验。**
