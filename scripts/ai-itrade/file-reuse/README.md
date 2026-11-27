# B4/E 独立文件能力复用准备

正式任务 865-173：`[IT-B4/E] 验证独立文件存储与底座文件入口`。

本目录为候选交付：固定资源声明、纯 planner、经既有 `withTestDatabase` 的 plan/apply 入口，以及由总控在原 root 显式执行的真实 HTTP 验收脚本。候选目标测试通过不等于真实 PostgreSQL/存储/HTTP/UI 验收通过，不代表 115 或 112 下游完成。正式 `IT-002-C` 登记与执行由总控负责，出口为 OWNER_CHECK_PENDING。

## 已有能力与最小接口

业务起点 `579c9b8d34287222ba972056a412aaad5f861406` 已含以下实现。与 Foundation 只读来源 `224a2d3735ca20579b1fe2603bfb228b07a51c16` 的十个定向文件逐字比较一致，见 [PROVENANCE.md](PROVENANCE.md)。本任务没有再复制一套 Service、身份、归属、文件内容或审计 owner。

| 已有入口 | 实际能力与边界 | 运行前提/缺口 |
| --- | --- | --- |
| `POST /api/client/files` | 既有 ClientAuthGuard + 同源检查；multipart 字段 `file`；支持小型非空 UTF-8 `text/plain`；生成 UUID 对象键和 SHA-256；唯一 LocalStorageAdapter 写字节、FileAsset 写元数据 | 实际 clientAuth + storage + database 已装配；仅登录会员本人归属，不使用客户端自报 project/workspace |
| `GET /api/client/files`、`GET /api/client/files/:id` | 仅当前 project、ownerType=user、本人 ownerId、workspace/plugin=null；列表不返回路径/对象键/checksum；下载验证长度和 SHA-256 | 第二用户和跨项目 ID 为 404；匿名 401；missing/corrupt fail closed |
| `GET /api/admin/files`、`GET /api/admin/files/:id` | 既有 AdminAuthorizationGuard/RBAC，权限 `admin.file.read`；仅当前 project 的通用客户文件；使用同一个 FileContentService | auth + storage；未获权限 403，不自动赋权 |
| `/auth/files` | 原 AdminShell 权限 `admin.file.read`；AdminFiles 列表、分页、状态和查看/下载；菜单 availability 已有此路径，pluginCode=null | 缺少项目文件导航元数据；实际浏览器/下载由总控验收 |

AppModule 仅在 `clientAuth && storage` 装配 ClientFilesModule，在 `auth && storage` 装配 AdminFilesModule。菜单 availability 是静态页面目录，不能证明当时 storage 已启用。Worker 没有读取真实配置、连接数据库、启动服务或启用 storage。

文件 Service/Controller 当前没有独立上传/下载审计事件；本候选不增加另一套审计真值。HTTP 脚本验证现有真实登录与 RBAC 拒绝审计的关联和脱敏，并将 `fileOperationAudit=NOT_IMPLEMENTED_BY_EXISTING_OWNER` 写入结果，不能宣称文件操作审计已经实现。

## 固定元数据

仅一条既有权限：`scripts/file-policy.cjs` 的 `admin.file.read` / `AIJ 文件查看` / `read-files` / `/api/admin/files`，映射为原 Seed 的 `resourceType=api,module=core,status=active`。

仅一个顶层菜单：`id=itrade-base-files,title=附件管理,path=/auth/files,parentId=null,type=menu,permissionCode=admin.file.read,pluginCode=null,sortOrder=110,visible=true,status=active,icon=null`。不挂 `itrade-core-management-directory`；B 的固定 planner 拒绝外来子项。目标测试同时确认本顶层菜单存在时 B planner 仍然幂等为零。

planner 只返回 insertions。权限同码的 authority/status 必须一致；保留原 id/自定义显示名。菜单固定 id 与唯一 path 必须共同匹配，归属/parent/type/permission/status/visible/deletedAt 不匹配立即拒绝；不改回停用或软删、不挪挂、不覆盖。保留已有 title/icon/sortOrder 等本地显示选择。拒绝同码重复、id/path 分裂碰撞、文件菜单下的任意子项与超过既有 500 活跃菜单上限。声明被冻结，校验器拒绝额外资源、额外字段和角色嵌套。

```sh
# 下列三个命令只由总控在原 root 执行，不在无私有配置的 Worker 执行
node scripts/ai-itrade/file-reuse/main.mjs
node scripts/ai-itrade/file-reuse/main.mjs apply
node scripts/ai-itrade/file-reuse/main.mjs plan
```

零参数等同 plan；仅接受一个 `plan` 或 `apply` 参数，不接受 URL、外部 manifest、路径、seed 或赋权参数。导入无数据库/私有文件读取副作用。plan 在 `REPEATABLE READ READ ONLY` 事务内读完整 snapshot，不取写锁、不写行。apply 必须显式，在 `READ COMMITTED` 事务内复核同一 PG 连接的实际 identity，取得既有 `aij-admin-users-write` advisory transaction lock 与两张元数据表的 `SHARE ROW EXCLUSIVE` 锁后才读 snapshot，全部冲突校验完后参数化 insert，任一失败回滚。只写 sys_permission/sys_menu；不写角色/授权/既有行。

实际入口始终经现有 `test-database.mjs:withTestDatabase`，沿用 Docker Unix context、owner、container/volume labels、镜像、绑定和真实数据库身份保护，目标固定 `127.0.0.1:55440/ai_itrade_test`、用户/session_user=`ai_itrade_test`、服务端 5432、PostgreSQL16；拒绝 development DATABASE_URL。此处没有第二条连接、Prisma datasource 覆写或任意连接参数。

## 总控真实 HTTP 验收

```sh
# 无副作用，仅显示准备状态；Worker 已执行此命令
node scripts/ai-itrade/file-reuse/verify-http.mjs

# 原 root 已完成 test-config/withTestDatabase 保护、storage 配置及 host 重启后显式执行
node scripts/ai-itrade/file-reuse/verify-http.mjs --execute
```

执行严格使用当前 root 既有 `.local-data/ai-itrade/test/synthetic-accounts.json`，核对 repository/database/instance，使用第一个、第二个合成客户以及已有 super admin/未赋权 admin，通过真实登录取得 cookie/token，不伪造认证成功，不建账号、不更改密码/状态/角色或 grants。若既有合成账号已变更，脚本据实失败，交总控检查，不恢复权限或停用状态。

所有 HTTP 请求（含 GET、匿名和失败路径）都包在一次新的 `withTestDatabase` 内，重验实际 identity、instance、固定 4775/4776 URL、project/test、cookie prefix 和 auth/clientAuth/database/storage flags。每次直接 PG 合成写入、存储删除和本机证据写入也使用新 guard；直接 PG 写入有事务与既有测试写锁/行锁。服务内由请求触发的 PG/存储写入由其原 owner 执行。脚本不修改任何 runtime flag、不启动或停止 host。

覆盖步骤：

1. 匿名客户/管理员列表 401；真实客户两账号与两管理员登录。
2. 未授权 admin 列表/下载 403、文件菜单不可见；授权 admin 的文件菜单在根数组中（`MenusService.mine` 不输出 parentId）。
3. 客户真实上传小 `text/plain`；查询本次 FileAsset 确认归属，客户本人列表可见、第二用户列表不可见。
4. 客户本人和授权 admin 下载字节及 SHA-256 一致，检查 no-store/nosniff/附件 headers；第二用户 404，匿名下载 401；管理员列表隐藏内部字段。
5. 在同一隔离 test 库事务中创建带明确 `b4-e-synthetic-*` projectId 的新 FileAsset 行，仅元数据、无物理对象；两个真实认证主体访问均 404，列表不包含该 ID，原合成行仍 active。不会连第二项目库、不会拿他项目凭据。
6. 另行真实上传第二个本次样本，guard 下核对 ID/本次文件名/project/owner/uploader/local/null workspace/plugin/active、UUID 键、相对路径、checksum、无 symlink、单链接 regular file 与完整字节后，才删除这一个对象。随后客户/管理员均 404，元数据为 missing；不扫描或删目录，不动任何既有对象。
7. 每次响应检查 correlation header；查询真实登录/RBAC 拒绝审计，确认 action/status、`redacted=true` 与关联 ID 投影 `[REDACTED]`；响应和审计不得包含密码、token、路径、对象键或 bcrypt hash。上传返回 checksum 是既有合同，列表不返回 checksum。

成功或失败的去敏证据只写当前 root 忽略目录 `.local-data/ai-itrade/test/b4-files-<UUID>.json`，0600、独占新文件，含本次 run/步骤/本次 FileAsset IDs/字节 hash，无凭据、对象键或绝对路径。控制台只输出状态和计数。失败先保留部分 IDs；若 guard 本身失败，绝不绕过保护写证据。原有无关客户文件可以存在，脚本只断言本次 IDs 的可见性，不假定全库为空。

本次合成 active 文件、missing 行和 foreign 元数据保留供总控检查，无 reset、批量清理或既有行覆盖；重复执行会新建一组明确合成样本。直接删除对象与 PG 事务不能组成跨资源原子事务，若删除后异常，证据的 run/本次文件名和 IDs 用于总控定向检查，脚本不会擅自补写或修复。并发真实上传导致本次文件挤出最新 100 条列表时可能失败，应在 root 独占验收期间执行。

人工页面验收：在总控已运行的 `http://127.0.0.1:4775` 用既有授权合成管理员登录，确认顶层“附件管理”，打开 `/auth/files`，列表显示本次合成 text 文件，下载核对字节；missing 项不可下载。未授权管理员无菜单且直连 API 为 403；匿名 API 为 401。Worker 未实际运行此地址，HTTP 脚本也不替代浏览器 UI 验收。

## 本候选校验

Node `24.21.0`、pnpm `10.0.0`；本 WT 独立 `pnpm install --frozen-lockfile --offline --ignore-scripts` 成功，798 packages、零下载，不共享 node_modules、不改 manifest/lock、不生成客户端/运行 lifecycle。

```sh
node --test scripts/ai-itrade/file-reuse/*.test.mjs scripts/ai-itrade/core-management-resources/*.test.mjs
pnpm exec tsc -p scripts/ai-itrade/file-reuse/tsconfig.json
pnpm exec eslint scripts/ai-itrade/file-reuse --max-warnings=0
```

目标测试 16 项、本次连同 B 原有 17 项共 33 项通过。strict checkJs 覆盖声明、planner、事务 runner、实际 main 和 HTTP 纯边界函数；HTTP 编排脚本使用既有未声明类型的工具，仅定向 lint、语法与惰性/参数路径检查，尚未实际执行。内存事务替身证明控制流、冲突先于任何 insert、回滚和幂等，不能证明 PostgreSQL 锁/枚举/驱动参数绑定或 HTTP/权限/存储真实行为。

正式门禁、真实 plan/apply/重复 PG、完整 HTTP 与 UI 均待总控。无重型 build、无无关 AF、无 Foundation 环境/进程访问、无推送或 Linear Done。
