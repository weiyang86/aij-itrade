# 本机 Base 开发后台

AF-134/AF-135（AF-130 子卡），2026-11-04。此实例独立于 AF-029 登录验收环境，使用持久数据库，当前 Web/API 已实际启动。四入口与字典读写权限已真实验证；负责人接收待执行。最终建号/授权/审计及普通账号工作台落点由 AF-130 继续验证。

- 登录：<http://127.0.0.1:3855/login>，账号 `aij-admin`。
- 初始密码：本机仓库 `.local-data/base-development/initial-admin.json` 的 `password` 字段。它仅保存首次初始化密码，后续手工改密不会改写此文件。不要粘贴到聊天、日志或 Git。
- API：`http://127.0.0.1:3856/api`；项目 `aij-base-dev`，环境 `development`。
- PostgreSQL 独立监听 `127.0.0.1:55434`，专属容器/持久卷；不复用 AF-029、宿主 dev/test 或其他项目。

从 `/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation` 执行：

```sh
# 下次开机：先启动本机 Docker，再执行。已实测 stop 后 start。
pnpm base:dev start
pnpm base:dev status

# 仅停止本实例，保留数据库、卷与凭据。
pnpm base:dev stop

# 本实例源码有变更时：
pnpm base:dev stop
pnpm base:dev start --build

# 首次部署或明确复验初始化时；已实测幂等，不重置密码/授权。
pnpm base:dev init
```

命令参数不加额外 `--` 分隔符。首次启动缺少产物会构建；正常重启直接复用已构建产物。API/Web 由持久 supervisor 运行，命令退出后继续服务；不依赖终端一直打开。资源归属或端口冲突时命令拒绝操作，先检查报错所指实例，不能按端口杀进程或删除卷。

以管理员登录后，首页应显示 4 个可用管理入口，左侧逐项点击：

| 菜单 | 页面 | 已实测业务 API |
| --- | --- | --- |
| 管理员用户 | `/auth/admin-users` | `GET /api/admin/users` 200 |
| 角色与权限 | `/auth/roles` | `GET /api/admin/roles`、`/api/admin/permissions/manage` 200 |
| 字典 | `/auth/dictionaries` | `GET /api/admin/dicts` 200 |
| 审计日志 | `/auth/audit-logs` | `GET /api/admin/logs` 200 |

四页已实际浏览器点击，使用同一管理员会话；`menus/my` 返回四条正式初始化的后端菜单，无硬编码侧栏。字典初始可为空，审计包含本机测试登录/操作；`AF-134 初始化保留校验` 角色和字典为幂等检查经正式 API 创建的合成数据，不授予任何用户超级权限。

自动报告：`.artifacts/verification/AF-134/run-c1Q1Zx/report.json`。复验：`pnpm run verify:task -- AF-134`，需要该 Base 已初始化且运行；只操作自己的持久开发库并保留服务。该命令会追加合成校验角色、授权、字典和审计数据，不应指向业务/生产环境。

字典只读角色只需 `admin.dict.read`，六类管理写入仍要求 `admin.dict.manage`；原manage角色通过明确的字典能力规则保留读取能力，原始角色授权不变。AF-135报告 `.artifacts/verification/AF-135/run-WDjoeb/report.json`，包含真实同会话/正确CSRF拒写与数据不变、管理员兼容和撤权验证。当前仅字典read账号的登录落点工作台还要求bootstrap标记，后续AF-130修复；可从左侧字典入口进入，不要给普通账号增加该标记。

这是本机开发后台的交付；仓库外制品、第二项目、业务扩展和备份恢复仍需后续独立验收。AF-131 本轮未启动。
