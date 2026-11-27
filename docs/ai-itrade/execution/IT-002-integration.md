# IT-002 总控候选接收与运行阻塞

> 下列阻塞为上一轮历史记录。2026-11-27 本批负责人明确授权独立本地测试数据库后，已按文末补充记录解除；当前本卡为 CODE_VERIFIED，负责人批次验收仍待确认。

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

## 本批授权后的运行验收与交接（2026-11-27）

总控接续 `8be9d2450ec45bd29c048f4cecc2b22aa5688d90`，原 Worker 已 STOP。负责人仅解除本项目独立本地 test 库的数据库禁令；未接触 Foundation、其他项目、共享或正式数据库。新增项目级 `scripts/ai-itrade/test-{config,database,seed,host}.mjs`，迁移仍复用本仓 Prisma 配置、审定迁移及校验账本。写入前校验本机 Unix Docker、容器/卷归属、镜像、loopback 端口，并实际查询 database/current_user/session_user。拒绝 DATABASE_URL、非 test 和非本项目目标；仅在受检 Prisma 子进程内映射 TEST_DATABASE_URL。

实际目标为 `127.0.0.1:55440/ai_itrade_test`，数据库/连接/会话身份均 `ai_itrade_test`，PostgreSQL 16.14；自有容器 `ai-itrade-test-postgres`、卷 `ai-itrade-test-postgres-data`。37 项迁移成功，重复 deploy 成功；幂等种子首次新增 24 条，第二次新增 0，未重置密码。合成管理员、普通管理员、拒绝账户与两组隔离 Workspace 均由本项目生成。私密配置、随机凭据只保存在忽略目录 `.local-data/ai-itrade/test/`，不进入提交或工单。Workspace 不冒充业务企业档案。

| 检查 | 实测结果 |
| --- | --- |
| `AIJ_VERIFY_WRITER=IT-002 pnpm verify:task IT-002`，Node 24.22.3 / pnpm 10.0.0 | PASS；`.artifacts/verification/IT-002/run-2am8Ow/report.json`，保留原 21 回归、临时 Nest 与真实 Next 检查，增加下列真实库门禁 |
| `test-target.test.mjs` | 4/4 PASS，错误项目/环境/数据库/身份/端口和越界路径连接前拒绝 |
| `real-acceptance.mjs` | 33/33 PASS：真实 Admin 菜单与显式角色授权、客户端 Cookie 会话、合法范围、匿名 401、无权 403、跨产品 Token 拒绝、启停后菜单隐藏及关联审计 |
| `pg-resources.mjs` | 9/9 PASS：7 类资源冲突/停用删除隐藏拒绝、迟到冲突原生事务回滚、两个独立 PG 连接跨项目并发安装仅一份资源且不自动授权。首次测试夹具 module 不匹配被 manifest 正确拒绝；修正夹具后复验通过，失败记录不冒充通过 |
| `entry-live-check.mjs` | 7/7 PASS；原有 3 项未满足全部解除。两页 200，health 200、ready 200；两个 context 匿名均 401 SESSION_REQUIRED，private,no-store，响应关联 ID 一致 |
| API/Web typecheck、定向 ESLint、diff whitespace | PASS；无栈升级或新依赖 |

当前持续运行入口：Admin `http://127.0.0.1:4775/admin/plugins/ai-itrade`；客户端 `http://127.0.0.1:4775/ai-itrade`；API `http://127.0.0.1:4776/api`。实际启用数据库、Admin 和客户端认证。宿主由本项目 daemon 管理，忽略证据目录 `.artifacts/itrade-test/` 内有 runtime、HTTP/PG报告及脱敏日志。原未配置宿主已核验 args/cwd 后停止并释放自己的终端，未停止其他项目服务。

复现顺序（均在仓根使用 Node24 PATH）：`node scripts/ai-itrade/test-database.mjs up` → `migrate` → `node scripts/ai-itrade/test-seed.mjs seed` → `node scripts/ai-itrade/test-host.mjs start`（已运行时拒绝重复启动）→ 正式 IT-002 门禁。测试安装先登记资源，再显式授权合成运营角色；安装本身不授予角色。仅停止自有 manager 可用 `test-host.mjs stop`，它校验 PID/出生时间/args/cwd。

本卡仅完成真实宿主、权限菜单和会话能力；当前 UI 仍为骨架，原型主壳与 Admin 概览分别由 865-122/123 开发，业务统计尚未接入。下一步立即派两组件，保留真实 Linear 前置；总控独占 865-110 双端冒烟，110 通过后才串行接收候选。当前本地提交按本卡原名，未 push；批次出口 OWNER_CHECK_PENDING。
