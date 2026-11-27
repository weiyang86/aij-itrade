# IT-002 候选：装配 AI-iTrade 插件与两个入口

日期：2026-11-27。状态：**CANDIDATE / OWNER_CHECK_PENDING；不是 CODE_VERIFIED**。真实身份、数据库、生命周期和菜单完整成功路径仍待总控接续；本地候选提交不等于正式接收。

## 归属与权限

- Issue `865-109`；Run `run_ea85fb033593`；Task `task_6c1243998642`；Dispatch `ctx_f26a73ac9c3c`；唯一源码 Writer，无辅助 Worker。
- 注册 Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-IT002`；instance `3df7fafc-1443-405a-8684-1041887870b9`；分支 `weiyang86/ITRADE-IT002`；起始 HEAD `c020febed70d09b22c38d5963a1a19e06357e986`，初始工作区干净。
- `orca worktree current --json` 核对 repoId、local、parent 为业务仓 `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade`；继承的 Foundation project label 不改变业务仓归属。remote 仅 `foundation`，fetch `https://github.com/weiyang86/aij-foundation.git`，push `disabled://aij-foundation-read-only`；没有改 remote、push 或写 Foundation。
- 前置真实集成 Task：IT-001 `task_ea1058b0cfa3`，IT-003 `task_2d9db36ab0d5`。已读 AGENTS、四份冻结原件、manifest/map 及 IT-001 核验；原型只用于语义对照，没有嵌 HTML 或复制浏览器演示账号。
- 总控邮件 `msg_e04864fa3d90` 批准额外的 `apps/api/src/menus/menu-availability.service.ts` 单一路由白名单映射。邮件 `msg_7aba0afb2629` 批准额外的 `apps/api/src/plugin-runtime/plugin-lifecycle.service.ts` 原子资源注册及回归。**更正早期误判：基线不存在 registerResources；本候选新增该方法，不能将其表述成原有能力。**
- Git 持续提示外盘 AppleDouble `._pack-…idx` 的 `non-monotonic index`；status/diff/show/commit 仍可执行，未删除或修改共享 Git 对象。

## 实际差异及影响

| 范围 | 实际行为 |
| --- | --- |
| `apps/api/src/plugins/ai-itrade/**` | 实际 `ITradeRuntimeModule`、manifest、服务、控制器、配置门禁及安全错误响应。模块可在无 DB、无身份秘密时启动；配置缺失返回明确 503，具备配置后委托真实 AIJ JWT/RBAC/Workspace guard。 |
| trusted catalog / launch policy | 单一受信目录注册 `ai-itrade`；`ENABLED_PLUGINS` 启动白名单允许该代码，未装载时路由真实 404。未修改其他插件启动要求。 |
| manifest route validator | 仅 `ai-itrade` 精确增加 `/admin/plugins/ai-itrade`、`/ai-itrade`；其他插件、子路径、查询、穿越规则保持拒绝。 |
| lifecycle owner | install 在原 `ManagementAccessService.write` 事务内注册 manifest 声明的 `SysPermission`、`SysMenu`。固定全局 `plugin-resources:v1` advisory xact lock 串行资源唯一键；同资源重复安装幂等；名称/权限/path/parent/owner 字段冲突、停用/已删除/隐藏资源拒绝；不覆盖、不复活、不发角色或菜单关联授权，保留既有 lifecycle operation/audit。 |
| 菜单与权限 | 管理权限为 `plugin.ai-itrade.project.view`；默认菜单 `/admin/plugins/ai-itrade` 由 manifest 和生命周期单一 owner 创建，菜单可用性表增加精确映射。现有菜单服务仍按真实权限、安装状态和启动状态过滤。客户端复用现有 `workspace.context.read`，未新增第二套权限账本。 |
| `apps/web/app/admin/plugins/ai-itrade/**` | Next 真实路由组合 `AdminShell`，复用 session/菜单/RBAC 与 request；项目概览只表示项目配置、启用、当前项目范围和接口。`admin-shell.tsx` 仅增加当前路由标题映射，无自建菜单或会话。 |
| `apps/web/app/ai-itrade/page.tsx`、`_host/**` | Next 真实客户端入口，复用 `clientApi` 的 HttpOnly cookie、真实 me/Workspace 列表与服务端范围确认；切换后重取 context；空/错误/未配置可见。未进入后续四组件目录，没有经营指标 fixture。 |
| contracts | 单一 export 输出 JSON 类型；身份 displayName、project id/name、currentScope id/name/role/permissions、已授权 navigationItems、configured/enabled、loading/error/correlationId。 |
| health | 原 `/api/health.enabledPlugins` 反映启动装载声明；不是持久化安装状态。新增插件 health 明确 `ready:false`、`lifecycle:not-checked`，只报告配置，不冒充 DB/session readiness。 |

没有 schema/migration、依赖/lock、全局 CSS、正式队列/registry、Linear、后续三业务闭环或 Foundation 差异。没有执行 migrate/seed/创建数据库或复制凭据。GET context 无新增写审计；拒绝沿用真实身份/RBAC 的既有审计，插件错误返回安全 code 和 correlationId，生命周期沿用原 operation/audit 真值。

## 接口合同

| 方法/路径 | 身份与语义 |
| --- | --- |
| GET `/api/plugins/ai-itrade/health` | 无敏感信息的启动配置探针；`configured` 仅表示 auth/clientAuth/database 声明齐全，永远不凭配置声称 ready 或已安装。 |
| GET `/api/plugins/ai-itrade/admin/context` | 原 `JwtAuthGuard` → 原 `PermissionsGuard` → 原 `PluginEnabledGuard`；服务再读取真实项目、当前有效权限、已获准管理菜单。 |
| GET `/api/client/plugins/ai-itrade/context` | 原 `WorkspaceContextGuard`（先 ClientAuth，再验证成员/空间/角色/权限）→ PluginEnabledGuard；`X-AIJ-Workspace-Id` 只是待验证输入。位于 `/api/client` 以匹配原 cookie Path。 |

插件未装载时无 context 路由；装载但 auth 未配置时分别为 `ADMIN_AUTH_NOT_CONFIGURED` / `CLIENT_AUTH_NOT_CONFIGURED`（503）；配置后坏/缺/过期/跨产品会话 401；真实无权限 403、缺范围 400 和持久化未启用 404 继续由既有 owner 判定。context 及错误 `private, no-store`；错误安全 code 与响应 header 保留相同关联 ID。客户端 context 适配器主动发送关联 ID，并在 SDK 丢弃错误 body 时保留该请求 ID。

`currentScope.kind=project` 是后台项目归属，`kind=workspace` 是客户成员空间；没有业务企业档案或企业↔Workspace 映射的证据，故页面明确显示映射尚未配置，不能将两种模型混称成真实企业授权。

## 供 865-122～125 的冻结输入

唯一合同在 `packages/contracts/src/ai-itrade.ts`。ReactNode/回调在各叶子组件内声明，不放入 JSON 服务合同；页面宿主是后续唯一接线点。

| 卡片 | 建议函数/props | 接线位置与边界 |
| --- | --- | --- |
| 122 主壳 | `ITradeShell(props: ITradeShellProps & { children; enterpriseScope; onNavigate(href); onSignOut() })`；`data.navigationItems/identity.displayName/currentScope`、`activeHref/loading/error` | `_host/client-host.tsx` 当前 main/nav 替换为该组件；nav 只能使用服务端授权项。退出继续调原 clientApi logout。 |
| 123 经营概览 | `OperatingOverview(props: ITradeOperatingOverviewProps & { onAction; onOpenMetric; onOpenRecord })` | `_host/client-host.tsx` 当前 Card 的位置；宿主目前无经营数据，传空/未配置，后续指标服务不得编造 8 项数值。后台 `ProjectOverview()` 保持独立，数据投影用 `ITradeProjectOverview`，不混入经营 KPI。 |
| 124 范围 | `EnterpriseScopeSummary` / `EnterpriseChooser(props: ITradeAccessScopeProps & { onSelectScope(id); onRetry() })` | `_host/client-host.tsx` 的 Select 与当前范围；列表来自真实 Workspace membership，选中后 `loadITradeClientContext(id)` 必须重新服务端验证；未证实的其他空间 permissions 不填造。业务企业映射缺口单列。 |
| 125 登录 | `ITradeLoginForm(props: ITradeLoginFormProps & { onMethodChange; onSubmit(input: ITradeLoginInput): Promise<ITradeLoginResult> })` | 宿主注入 `_host/adapters.ts` 的 `loginITradeClient`；复用 `/client/auth/login`，不保存密码/会话/角色到 localStorage。当前 `supportedMethods=[email]`。方法类型支持 phone，但真实 `ClientLoginDto` 只有 email/username，所以 phone 明确返回 `LOGIN_METHOD_NOT_CONFIGURED`；未配置服务返回 `CLIENT_AUTH_NOT_CONFIGURED`。 |

下游代码依赖应引用总控接收 IT-002 的真实集成 Task/提交，本候选 Worker Task 不能代替集成完成。

## 实跑命令与证据

Node `24.21.0`；pnpm `10.0.0`。本 Worktree 独立 `pnpm install --frozen-lockfile` 成功，800 packages；未共享/符号链接其他仓 node_modules。Prisma 的安装脚本按现有策略被忽略，随后只执行 `node scripts/prisma-schema.mjs generate`：编译生成客户端，显式端口 1、无数据库操作/环境文件加载。定向构建 contracts/runtime-contracts/core/sdk/ui 用于解析现有工作区包，不是全仓应用 build。

| 命令/检查 | 实际结果 |
| --- | --- |
| `pnpm --filter @aij/api typecheck` | PASS，源码与 test tsconfig 均通过。 |
| `pnpm --filter @aij/web typecheck` | PASS。 |
| 定向 `pnpm exec eslint <本卡 API/Web/共享文件/host*.mjs> --max-warnings=0` | PASS；首次发现 effect setState、ref cleanup 与未用参数，已修复后重跑。 |
| `cd apps/api && node --test -r ts-node/register test/ai-itrade-host.test.ts` | 3/3 PASS；真实 Nest listen(0)，无 DB host health/ready/config 503、未装载路由404，以及真实身份 guard 的 12 项会话拒绝/安全失败矩阵。每个 app finally close；没有 fixture 权限认证成功路径。 |
| `node --test scripts/verification/itrade/host*.test.mjs scripts/verification/plugin-manifest.test.mjs` | 21/21 PASS，零跳过；6 项适配器/资源模型测试和15项现有 manifest 回归。资源模型证明调用顺序、幂等、碰撞、回滚意图及不发 grants，**不证明真实 PG 事务/锁已验收**。 |
| `node scripts/verification/itrade/host-web-smoke.mjs` | PASS exit0；真实 Next 与 Nest 均 listen(0)，最终 Web `56367` / API `56368`；两条路由200。测试结束已关闭，只关闭本测试进程。Next 临时改动 tsconfig 已恢复；此脚本今后也保留并恢复自己生成的配置变化。 |
| Orca 浏览器实测 | 第二次临时 Web `54889` / API `54890`；两个页面渲染，配置缺口、错误、重试可见；客户端只有真实 AIJ 登录链接；console 无 error。测试浏览器已关闭，进程已退出。截图 `.artifacts/itrade-host/{admin,client}-unconfigured.png`，仅说明未配置状态。 |
| `pnpm verify:task IT-002` | **FAIL exit2: Unknown task: IT-002**；报告 `.artifacts/verification/IT-002/run-Uk7r3c/report.json`。注册表属总控，未越权修改或借其他卡冒充通过。 |
| `git diff --check` | PASS。 |

首次 Web smoke 被本机 Next 安全升级提示中断（两路由当时已200，不能计作完整 exit0），相同命令重跑和最后自动退出 smoke 成功。当前 Next/eslint-config-next 保持 `16.4.1`，运行时已提示已知安全漏洞；按派工由总控在 Writer STOP 后串行升级至 `16.4.5` 并改 lock，再验证，不在本 Worker 改依赖。

保留的已有 API `4776` / PID `94677` 未停止、重启或更改；末次只读 health 仍为200、projectId `ai-itrade`、enabledPlugins 空、database not-configured。**4775 尚未由本卡启动为长期服务**，上面的临时 URL 均已关闭；不能把候选源码说成已在主仓4775/4776上线。

## 总控接续参数与人工验收

接收候选后由总控串行启动/重启。无 DB 的可打开入口最小参数（均为非秘密）为：`RUNTIME_PROFILE=project`、`AIJ_PROJECT_ROOT=<接收后的业务仓根>`、`PROJECT_ID=ai-itrade`、`APP_ENV=development`、`WEB_PORT=4775`、`API_PORT=4776`、`WEB_URL=http://127.0.0.1:4775`、`NEXT_PUBLIC_API_URL=http://127.0.0.1:4776/api`、`JWT_ISSUER=urn:aij:ai-itrade:development:api`、`COOKIE_PREFIX=ai_itrade_development`、`LOCAL_STORAGE_ROOT=.local-data/ai-itrade/development/storage`、`ENABLED_PLUGINS=ai-itrade`；auth/clientAuth/database/storage/asyncRuntime 保持 false，先按现有启动脚本启动 Web/API。勿照此覆盖已有真实配置；完整身份启用需要另行获准独立 DB 与秘密。

1. 总控补安全依赖、注册 IT-002 正式 verifier，运行本卡目标检查；首次打开 `/admin/plugins/ai-itrade`、`/ai-itrade`，核对配置失败信息和原有宿主壳。
2. 在已获准的隔离 DB/身份环境按原底座流程配置管理员和客户端；安装/启用 `ai-itrade`，显式授予本卡权限并配置真实 Workspace membership。不得使用本测试生成的签名或任何 fixture 作为成功会话。
3. 实测三角色菜单、直接 URL/API、按钮/API 一致；合法 context 的 displayName、project、scope、permissions 来自真实服务；缺/坏/过期/跨产品会话、无权限和伪造 workspace 被拒绝；correlationId header/body一致。
4. 真实 PG 测重复安装、不同项目并发安装相同资源、同 code/path 冲突、停用/删除/隐藏资源不复活、parent 冲突与事务回滚；确认无新增角色/菜单关联授权。持久化 disable 后 context拒绝、菜单隐藏；startup排除另测404。
5. 123/124/125 按冻结合同接入；企业模型映射、手机号服务、经营指标与三业务闭环均需后续正式范围和真实数据。

当前阻塞：未配置独立 DB/认证、没有合法测试账号/成员关系/生命周期安装证据；正式 IT-002 verifier 未登记；安全依赖待总控补丁。因此真实授权成功、403/非法范围/持久化 disable、PG 并发/回滚、三角色菜单、完整 AT-01/AT-10 **NOT_RUN / NOT_VERIFIED**，不得声称 CODE_VERIFIED。

交接：本地候选提交标题逐字为 **[IT-002] 装配 AI-iTrade 插件与两个入口**，SHA 见 worker_done 与 git log。只包含本卡源码/测试/本文档；无正式队列状态写入。**Writer STOP：候选提交完成后停止全部写入，交总控精确接收，不自行续卡。**
