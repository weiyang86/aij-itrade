# IT-002 总控候选接收与运行阻塞

2026-11-27；Run `run_ea85fb033593`；集成Task `task_65f3e6d3ecb8`；来源候选 `bf777435e7836c35230c9f1d70800360aab67379`，Worker `task_6c1243998642` / `ctx_f26a73ac9c3c` 已STOP。起点 `dev@c020febed70d09b22c38d5963a1a19e06357e986`，无继承未提交修改。

**状态：本地候选接收、源码与失败关闭模式检查通过；运行验收BLOCKED，非CODE_VERIFIED，865-109保持In Progress。** 正式门禁的PASS仅覆盖其显式登记范围，不替代真实数据库、合法身份、菜单授权及生命周期验收；I-865-109不得completed，110及122～125未解锁。

## 差异和边界

精确接收Worker的26文件：真实RuntimeModule、受信与启动catalog、manifest/菜单白名单、生命周期事务资源登记、AIJ JWT/RBAC/Workspace委托、两端Next宿主和共享JSON合同及目标测试。无第二套身份、菜单授权或审计账本。安装仅登记缺失资源，不授予角色；尚未用真实PG验证锁、幂等和回滚。

总控串行补充：Next与eslint-config-next从16.4.1同步到16.4.5及锁文件；新增IT-002正式注册、依赖检查、长期宿主启动器及严格live检查；Admin未装载身份服务时将误导性的“记录不存在”改为明确配置提示，并结束菜单加载提示；tsconfig只增加本批隔离Next类型目录。pnpm保持仓库锁定10.0.0，启动统一Node24.22.3。

补丁依据：[官方2026年11月安全发布](https://nextjs.org/blog/november-2026-security-release)、[16.4.5发行说明](https://github.com/vercel/next.js/releases/tag/v16.4.5)。最初npm下载多次ETIMEDOUT/EHOSTUNREACH；锁文件完成后以低并发、优先缓存及冻结锁重试成功，实际安装两包均16.4.5。没有改系统网络设置或改用其他registry。

数据库：未创建、迁移、seed或连接真实库。原Foundation仅只读；未停止任何外项目进程。原业务API launcher94667经args/cwd核对后SIGTERM，只为接收本卡启动配置；当前本批Orca终端为 `term_71ae6b47-94ed-4a3f-aa11-18efeb3e2ab9`，两服务由同一自有manager管理，运行状态在忽略目录 `.artifacts/itrade-host/runtime.json`。

## 实测结果

| 检查 | 实际结果 | 边界 |
| --- | --- | --- |
| `pnpm verify:task IT-002`（Node24.22.3，`AIJ_VERIFY_WRITER=IT-002`） | PASS；`.artifacts/verification/IT-002/run-NqiX4I/report.json` | 21回归零跳过；3项真实临时Nest HTTP测试（含12条会话矩阵）；修复版Next/Nest临时两页200并关闭；身份成功/PG未测 |
| `pnpm --filter @aij/api typecheck` | PASS | 源码与测试tsconfig |
| `pnpm --filter @aij/web typecheck` | PASS | 稳定启动后重跑；首次与Next重启生成类型目录存在竞态而失败，保留本机日志，不反填为首次通过 |
| 本卡定向ESLint、`git diff --check` | PASS | 包括总控启动/验证器、额外共享改动；未执行全仓build或整库测试 |
| Admin `http://127.0.0.1:4775/admin/plugins/ai-itrade` | 200，Orca浏览器真实渲染AIJ AdminShell与配置缺失提示 | 当前尚无获准业务菜单/合法登录，不等同插件业务概览成功 |
| 客户端 `http://127.0.0.1:4775/ai-itrade` | 200，浏览器渲染AI-iTrade、AIJ登录链接及配置缺失提示 | 未登录成功，无业务数据 |
| API `/api/health`、`/api/plugins/ai-itrade/health` | 200；enabledPlugins包含ai-itrade，startupLoaded=true | ready=false、lifecycle=not-checked、configured=false |
| API `/api/ready` | 503 `DATABASE_NOT_CONFIGURED` | 未达到数据库就绪200 |
| 运行环境两context匿名请求 | 均503，分别ADMIN_AUTH_NOT_CONFIGURED / CLIENT_AUTH_NOT_CONFIGURED；private,no-store；header/body关联ID一致 | 不冒充真实环境匿名401；临时真实guard测试中的401另列，不能替代此运行结果 |
| `node scripts/verification/itrade/entry-live-check.mjs` | exit1，INCOMPLETE（4项通过、3项未满足） | `.artifacts/itrade-host/live-report.json` 保存URL、状态和安全响应 |

首次未配置宿主使用缓存Next16.4.1完成两页200。依赖替换时旧进程短暂500；完成补丁并重启后于07:36:56Z实测恢复两页200。最终浏览器截图为 `.artifacts/itrade-host/admin-unconfigured.png` 与 `client-unconfigured.png`，已视觉检查，内容是未配置状态。运行日志/截图均忽略，不进入Git。

## 复现与人工检查

1. 已有服务保持运行，直接打开上列两入口；若需重新启动，先核对runtime.json中的manager PID、args、cwd和端口，只停止本批拥有的进程，再运行 `env PATH=/opt/homebrew/opt/node@24/bin:$PATH node scripts/ai-itrade/host.mjs --unconfigured`。已有占用会拒绝，启动器不会停止他人服务。
2. 执行正式门禁命令；它只启动/关闭自己的临时loopback服务，不操作DB。严格live检查当前预期INCOMPLETE，不以修改期望状态掩盖缺口。
3. 原件与合同仍在baseline和 `packages/contracts/src/ai-itrade.ts`；865-123须按正式卡做**Admin项目概览**，不采用Worker表中误写的客户端经营概览建议；项目归属、Workspace与业务企业档案明确区分。

## 阻塞、待办和交接

本仓AGENTS明确“本次禁止数据库节点”。总控已发出具体授权问题：是否仅为本业务仓创建独立本地测试库、迁移本仓schema并生成合成测试账号，或提供已有隔离配置；未收到答复，不能将沉默视为授权。也没有复制原Foundation凭据或读取其数据库兜底。

获准后总控独占DB节点：先核验项目/端口/目录/用户/数据库目标，再按本仓迁移、独立秘密与合成账号配置真实认证和membership；实测安装/启用ai-itrade、显式授权后的Admin菜单、合法context、匿名401、越权403、跨产品Token、非法Workspace和PG重复/并发/回滚。上述全部通过才完成I-865-109和Linear Done；随后总控做865-110、按就绪条件派122～125，110通过后逐个接收组件。

代码/门禁/运行说明作为**未完成运行验收的本地候选提交**保留到dev，不标已验证接收、不push、不部署。批次为OWNER_CHECK_PENDING且运行阻塞待负责人输入；当前无符合前置的独立下游卡可启动。
