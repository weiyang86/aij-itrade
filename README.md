# AIJ Foundation

AIJ 独立底座产品仓库。目标提供通用后台、身份权限、工程装配、运行时和系统插件；轻企业务由独立的 `qingqi-ai-consultant` 仓库维护。

**当前阶段：P1；AF-010 独立Initial Migration。** 负责人已接收AF-009。21模型/4枚举Schema不变；本库initial由Prisma6.19从空模型生成，新增受db:check目标/真实身份保护的db:migrate deploy/status。在自有55432/55433实例分别新建空验收库，首次deploy、二次无变更、status/零漂移和约束均通过；71项、validate/generate及根lint/typecheck均0。原aij_foundation_dev/test表/哨兵/凭据保持，未对其deploy；没有旧迁移/账本/数据复制。API未装配Prisma，Seed/账号、Auth/页面、文件/插件生命周期服务未实现。

正式发行完成条件见[发行配置](docs/current/RELEASE_PROFILES.md)。本轮只交付initial、迁移入口与新空验收库证据，不启用插件。**Trea待复核、人工待验**；历史记录保留，不接续下一任务。

## 从这里检查

| 文档 | 内容 |
| --- | --- |
| [AGENTS](AGENTS.md) | main 稳定 / dev 开发、One Issue / One Writer、负责人 Git 控制与交接 |
| [项目范围](PROJECT_BRIEF.md) | 两产品目标、F00 完成标准、迁出边界 |
| [当前架构与工程边界](docs/current/ARCHITECTURE.md) | 源库实际耦合、目标分层、数据 owner |
| [当前状态](docs/current/CURRENT_STATE.md) | F01 实际修改、两仓库保护证据、验证、未完成与交接 |
| [发行配置与验收边界](docs/current/RELEASE_PROFILES.md) | 三种发行配置、能力状态、许可/渠道/平台待定项与正式底座完成条件 |
| [AF-001 执行记录](docs/execution/AF-001.md) | 本轮实际基线、文档差异、校验、人工步骤和 Writer 交接 |
| [任务校验规范](scripts/verification/README.md) | verify:task 注册表、命令/前置/测试计数、证据和手工准备边界 |
| [AF-002 执行记录](docs/execution/AF-002.md) | 当前基线、自身测试、失败路径、证据与交接 |
| [项目配置契约](docs/development/PROJECT_CONFIGURATION.md) | 项目身份、APP_ENV、端口/origin、issuer/Cookie/存储隔离与条件凭据 |
| [AF-003 执行记录](docs/execution/AF-003.md) | 实际配置/构建/HTTP证据、人工步骤与本轮交接 |
| [数据库目标校验](docs/development/DATABASE_TARGET_CHECK.md) | db:check dev/test、精确白名单、去敏及配置/连接边界 |
| [AF-004 执行记录](docs/execution/AF-004.md) | 实际基线、成功/拒绝路径、命令退出码、证据与交接 |
| [独立数据库实例](docs/development/DATABASE_INSTANCES.md) | 实际地址、凭据位置、up/check/stop/cleanup与人工步骤 |
| [AF-005 执行记录](docs/execution/AF-005.md) | 实例/身份/端口占用/哨兵持久化证据与交接 |
| [RBAC Schema边界](docs/development/RBAC_SCHEMA.md) | 七模型owner、约束/删除策略、Prisma编译命令与未迁范围 |
| [AF-006 执行记录](docs/execution/AF-006.md) | 来源抽取、真实校验、影响与本轮交接 |
| [客户身份Schema](docs/development/CLIENT_IDENTITY_SCHEMA.md) | 五模型owner、会话/令牌/同意字段、身份隔离与未实现服务 |
| [AF-007 执行记录](docs/execution/AF-007.md) | 实际基线、44项断言、生成证据与人工交接 |
| [配置/引用/审计Schema](docs/development/CONFIGURATION_SCHEMA.md) | 六模型owner、版本/审计适配、归属与租户授权区别及未实现服务 |
| [AF-008 执行记录](docs/execution/AF-008.md) | 历史基线、68项断言、证据及人工交接 |
| [文件与插件状态Schema](docs/development/FILE_PLUGIN_SCHEMA.md) | 三模型owner、状态/历史关联、来源适配及运行时边界 |
| [AF-009 执行记录](docs/execution/AF-009.md) | 历史基线、85项断言与Schema交接 |
| [Initial Migration](docs/development/INITIAL_MIGRATION.md) | 目标保护、实际空验收库及deploy/status人工步骤 |
| [AF-010执行记录](docs/execution/AF-010.md) | 实际基线、71项校验、迁移证据与本轮交接 |
| [迁出清单](docs/governance/F00_MIGRATION_INVENTORY.md) | 源文件、能力、依赖、owner、目标、方式、验收 |
| [下一阶段任务](docs/current/ROADMAP.md) | 半天至一天的单任务闭环与依赖顺序 |
| [独立本地环境](docs/development/LOCAL_ENVIRONMENT.md) | 独立数据库、端口、凭据、Cookie 和运行隔离 |
| [代码来源与许可证](docs/governance/SOURCE_PROVENANCE.md) | 源 HEAD、声明、包现状与后续迁入记录规则 |
| [逐文件清单](docs/generated/SOURCE_FILE_INVENTORY.csv) | 定向核对文件、直接依赖、SHA-256、迁出决策 |
| [Prisma owner 清单](docs/generated/PRISMA_MODEL_OWNERSHIP.csv) | 所有源模型及关系类型、目标 owner 和处理方式 |
| [审计快照](docs/generated/F00_AUDIT.json) | 本地 Git 信息、源码完整性、端口预检和清单覆盖 |

## 运行与协作约定

- `main` 保存稳定版本，`dev` 用于日常开发。AF-010开始现场为 `dev@dbf4c97b43b7abf228225bfc63e8930baf5afebe`、工作区干净；该HEAD为前序已接收AF-009，本轮改动另计且未暂存、未提交。不回退到7cbaf80/8476541；未联网核对远端状态。
- 一个 Issue 同时只有一个 Writer；每次交付停止写入，由 Trea 与负责人检查。提交、推送和发布仍由负责人控制。
- AF-003历史实测Web `http://localhost:3655`、API `http://localhost:3656/api/health`与两个合成API，随后停止；AF-010没有启动Web/API。当前仅本库PostgreSQL55432/55433保持运行供人工验收，本轮仅新AF-010验收库有initial，无Seed。
- 启动器只解析本库根目录 `.env`（可选）；不执行 shell 环境文件、不读原库 .env。没有 .env 时使用经校验的 3655/3656 默认值；真实环境变量优先。F01 不使用 JWT 或数据库凭据。
- 本机 ExFAT 使用 `.npmrc` 的 hoisted/copy 布局；依赖由 pnpm 安装到新库，不链接原库 node_modules。锁文件以源 manifest 选定的版本重建，未复制原完整锁文件。

## F01 本地命令

使用 Node 24、pnpm 10，在本库根目录执行：

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm dev
```

`pnpm dev:api` / `pnpm dev:web` 可分别启动。API 使用 Nest CLI 的 TypeScript watch，Web 使用 Next webpack 与 bundled Watchpack，当前保留原生 watcher，没有凭猜测切到 polling。普通保存和原子 rename 保存的实际 HTTP 重载均已验证；历史 ENOENT/EACCES 与本轮诊断边界见 CURRENT_STATE。构建产物可用 `pnpm start:api` / `pnpm start:web` 启动，不能与同端口 dev 并行。

dev 已运行、且当前 Writer 独占时执行 `pnpm verify:dev`：先核对 3655/3656 的 PID、CWD 和 dev 命令，再临时修改两处探针并读取真实 HTTP，最后校验原文件还原。证据写到忽略的 `.artifacts/f01-closeout/dev-reload.json`。此命令会短暂重启 API，不能在只读 Review 或另一 Writer 工作时执行。

端口已占用时启动器失败退出，保留原始错误 cause；其他 socket 错误不误报占用。Ctrl+C/SIGTERM 只停止该启动器创建的进程组（F01 历史实测 API/Web 无残留），不按端口批量杀进程。启动前及手工停止前仍须核对进程归属。

当前Web实现仍为工程入口，预期API serviceId与地址来自项目配置；登录和后台壳属后续F03/F08。AF-003的构建/HTTP证据保留于其执行记录；AF-004实际执行配置CLI测试、lint/typecheck及原测试回归，未重跑应用构建，结果见CURRENT_STATE第11节。F01历史快照保留在 [LOCAL_ENVIRONMENT](docs/development/LOCAL_ENVIRONMENT.md)。

## 任务校验

```bash
node --test scripts/verification/runner.test.mjs
pnpm run verify:task -- AF-002
pnpm run verify:task -- AF-003
pnpm run verify:task -- AF-004
pnpm run verify:task -- AF-006
pnpm run verify:task -- AF-007
pnpm run verify:task -- AF-008
pnpm run verify:task -- AF-009
pnpm run verify:task -- AF-010
pnpm run verify:task -- AF-002 --prepare-manual
```

当前注册AF-002至AF-010。AF-004显式config-only，AF-005有真实数据库测试/准备命令；AF-009实际执行Prisma validate/generate、17文件插件+24配置审计+21身份+23核心共85项断言及生成类型检查，无数据库连接或准备钩子。完整21模型/4枚举由AF-009检查，前序按owner子集保留断言，业务禁入检查仍全局执行。证据在忽略的.artifacts/verification/，注册与准备边界见任务校验规范。

AF-005历史已执行普通校验和prepare-manual（PREPARED，未代替验收），本轮未重跑这些数据库操作。实例和合成哨兵保留，初始密码仅在.local-data/postgres/dev或test/postgres-password等本机忽略文件。Trea不运行准备模式。AF-010当前普通校验exit0，未知AF-011实测exit2；前序未知编号的证据仍在旧执行记录。

`pnpm run db:up -- both` 创建/复用本库实例；`pnpm run db:check -- dev` 和 `pnpm run db:check -- test` 默认真实认证并核对database/user/sessionUser。`--config-only` 才只返回CONFIG_VALID。停止用 `pnpm run db:stop -- both`，随后可用 `pnpm run db:cleanup -- both` 删除已停止的自有容器/网络，卷与凭据保留。具体环境优先级、归属保护与人工步骤见独立数据库实例文档。

AF-010普通verify会在两个自有实例新建随机空库、应用initial/独立账本并执行回滚的合成约束探针；53 CLI/目标回归+两组各9项=71项，非只读校验，不改源码或启停服务。原dev/test不deploy。入口与实际库名见Initial指南。

只读来源：`/Users/lei/Documents/余总合作/轻启AI/qingqi-ai-consultant`，AF-009核对HEAD仍为 `cd8d006ffd3f2830dd0bdb4e62d0288e059dd9eb`、工作区干净，Git index及定向Schema hash保持。AF-009历史从FileAsset/Plugin/PluginInstallLog定向抽取并明确适配，未迁业务关系、上传内容或旧插件记录，未连接原数据库；来源与许可见SOURCE_PROVENANCE第9节。

AF-010来源保护：原库HEAD/index/定向Schema hash保持；仅从本库目标Schema生成initial，没有读取或复制旧89份SQL/旧_prisma_migrations，也没有连接原数据库。来源与许可见SOURCE_PROVENANCE第10节。
