# AIJ Foundation

AIJ 独立底座产品仓库。目标提供通用后台、身份权限、工程装配、运行时和系统插件；轻企业务由独立的 `qingqi-ai-consultant` 仓库维护。

**当前阶段：F01 验收与开发环境收尾；代码检查、构建及保存自动重载已实测，人工浏览器验收与负责人接收待完成。** 新库有自己的 pnpm workspace、锁文件、API/Web 与空插件装配。本轮保留普通 `pnpm dev` 运行；历史外置盘访问错误未复现、根因尚未确认，不能写成已修复。数据库、认证、管理模块、系统页面和实际底座包尚未迁入；health 仅证明进程响应。本轮不开始 F02。

## 从这里检查

| 文档 | 内容 |
| --- | --- |
| [AGENTS](AGENTS.md) | main 稳定 / dev 开发、One Issue / One Writer、负责人 Git 控制与交接 |
| [项目范围](PROJECT_BRIEF.md) | 两产品目标、F00 完成标准、迁出边界 |
| [当前架构与工程边界](docs/current/ARCHITECTURE.md) | 源库实际耦合、目标分层、数据 owner |
| [当前状态](docs/current/CURRENT_STATE.md) | F01 实际修改、两仓库保护证据、验证、未完成与交接 |
| [迁出清单](docs/governance/F00_MIGRATION_INVENTORY.md) | 源文件、能力、依赖、owner、目标、方式、验收 |
| [下一阶段任务](docs/current/ROADMAP.md) | 半天至一天的单任务闭环与依赖顺序 |
| [独立本地环境](docs/development/LOCAL_ENVIRONMENT.md) | 独立数据库、端口、凭据、Cookie 和运行隔离 |
| [代码来源与许可证](docs/governance/SOURCE_PROVENANCE.md) | 源 HEAD、声明、包现状与后续迁入记录规则 |
| [逐文件清单](docs/generated/SOURCE_FILE_INVENTORY.csv) | 定向核对文件、直接依赖、SHA-256、迁出决策 |
| [Prisma owner 清单](docs/generated/PRISMA_MODEL_OWNERSHIP.csv) | 所有源模型及关系类型、目标 owner 和处理方式 |
| [审计快照](docs/generated/F00_AUDIT.json) | 本地 Git 信息、源码完整性、端口预检和清单覆盖 |

## 运行与协作约定

- `main` 保存稳定版本，`dev` 用于日常开发。本轮开始为 `dev`、HEAD `8476541`，工作区干净；该提交包含 F00 文档与 F01 工程，不以 Git 状态替代人工验收。本轮改动未暂存、未提交。历史状态和 Trea 检查范围见 CURRENT_STATE。
- 一个 Issue 同时只有一个 Writer；每次交付停止写入，由 Trea 与负责人检查。提交、推送和发布仍由负责人控制。
- 本轮已真实启动 dev Web `http://localhost:3655`、API `http://localhost:3656/api/health`；只绑定本机 loopback，默认空插件集合。运行快照以 CURRENT_STATE 为准。开发/测试 PostgreSQL `55432/55433` 尚无实例，本轮没有创建、迁移或连接数据库。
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

端口已占用时启动器失败退出，保留原始错误 cause；其他 socket 错误不误报占用。Ctrl+C/SIGTERM 只停止该启动器创建的进程组（本轮已实测 API/Web 无残留），不按端口批量杀进程。启动前及手工停止前仍须核对进程归属。

当前 Web 是实时读取 AIJ API 进程健康的工程入口；登录和后台壳属后续 F03/F08。详细环境、手工检查和限制见 [LOCAL_ENVIRONMENT](docs/development/LOCAL_ENVIRONMENT.md)。

只读来源：`/Users/lei/Documents/余总合作/轻启AI/qingqi-ai-consultant`，本次核对 HEAD 为 `cd8d006ffd3f2830dd0bdb4e62d0288e059dd9eb`。后续复制仍需逐项核对版本、依赖、owner 与来源声明，不能以本清单替代实际测试。
