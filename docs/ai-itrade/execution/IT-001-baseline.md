# [IT-001] 确认 AIJ 底座基线和可用宿主能力

核验日期：2026-11-27（Asia/Shanghai）；HTTP / 配置快照：14:00–14:03。本卡是源码与运行基线审计，文档自查完成，等待总控接收；**AT-10 仅完成部分核验，不能判定冒烟通过或文档齐套**。API 4776 仅有进程存活能力，Web 4775 未运行，认证拒绝、角色授权及业务成功路径未验证。

## 1. 授权、归属与版本

| 项目 | 实际记录 |
| --- | --- |
| 任务 | 865-107 / IT-001；唯一 Writer：本派工 Codex |
| Run / Task / Dispatch | `run_ea85fb033593` / `task_7c4e72388d67` / `ctx_71227cf553e0` |
| Worker terminal | `term_a31f5a28-b731-4ce9-a557-d4b9f32712ef` |
| 业务主仓 | `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade` |
| 实际 Worktree | `/Users/lei/orca/workspaces/aij-itrade/ITRADE-IT001` |
| Orca Worktree ID | `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-IT001` |
| Instance / host | `ff7fe5c2-3746-48af-b9be-8b240c37a98f` / `local` |
| 分支 / 起始 HEAD | `weiyang86/ITRADE-IT001` / `4fbb1d4630f7d3fba88772ef407a99d43c718f1f` |
| 本地 dev | 与起始 HEAD 相同；负责人明确授权此本地基线，覆盖旧 Foundation 主仓 / origin 要求 |
| 起始状态 | `git status --short --branch` 仅显示分支行，工作树干净 |
| Git common dir | 业务主仓下 `.git`；不是原 Foundation 仓 |
| Foundation 只读快照 | `/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation`，HEAD `224a2d3735ca20579b1fe2603bfb228b07a51c16`；未将其视作本卡起点 |

`orca worktree current --json` 的 repoId、parentWorktreeId、lineage.taskId、orchestrationRunId 均与派工一致；其继承的 `projectId=github:weiyang86/aij-foundation` 只是 Orca 元数据，归属判断使用实际 repoId、路径与 Git common dir。

真实 Git 命令及结果：

```text
git rev-parse HEAD                       => 4fbb1d4630f7d3fba88772ef407a99d43c718f1f
git rev-parse dev                        => 同上
git remote                              => foundation（唯一 remote）
git remote get-url origin                => exit 2: No such remote 'origin'
git show-ref --verify refs/remotes/origin/dev
                                        => exit 128: not a valid ref
git config --get remote.foundation.pushurl
                                        => disabled://aij-foundation-read-only
git remote -v                           => foundation https://github.com/weiyang86/aij-foundation.git (fetch)
                                           foundation disabled://aij-foundation-read-only (push)
```

本地既无 origin remote，也无 origin/dev ref；不能把 foundation/dev 冒充业务 origin/dev。本卡未 fetch/push，也未尝试向 disabled push URL 写入。额外跨仓祖先比较失败：业务对象库不含上述 Foundation 当前 SHA，并报告 AppleDouble `._pack-*.idx` 的 `non-monotonic index`；未清理对象库，未据此推断两者祖先关系。

## 2. 四份需求 / 原型证据

四份材料从业务主仓 `docs/ai-itrade/baseline/` 只读取得；该目录在主仓为未跟踪文件，本 Worker 起点不含它们。`git -C <业务主仓> ls-files docs/ai-itrade/baseline` 输出为空；未复制进本提交。以下 SHA-256 固定本次审阅内容：

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `AI-iTrade-Brain.html` | 718584 | `df68b17bb2d54db6ec8eea1dede92c9d7cf4e24c287d208564dbe30d8393866f` |
| `AIJ-Foundation-AI-iTrade-Admin.html` | 644747 | `00b50d998a8ec0bb96fa0d007c8385bfe02bf86ab37854bd6ddb7c62010c5974` |
| `appendix-1-scope.md` | 5434 | `ce74d80baebd685de43ab3ed017b2396dc774f99346e26ef66d925522773ed0d` |
| `appendix-2-acceptance.md` | 7498 | `84f87e5c9ed59a427c37e08234445cd500bec80ee68f4bbcf7926b5ec11aa459` |

附件一 B-02、PLT-01～04 要求门户、三角色 RBAC、最小流程 / 消息 / 文件 / 配置 / 审计；AI-01 要求一个模型 API、调用状态、Token 和耗时。附件二 AT-10 要求按说明启动、冒烟及资料齐套，AT-01/02 分别承接角色与模型真实测试。B-04 的项目账号边界（一个组织、三角色、≤30账号）不等于附件二政府注册用户指标，后续需分别记录口径。

两份 HTML 均标明演示 / 模拟，含 localStorage 状态与内联脚本；文本扫描 `fetch(` 次数均为 0，localStorage 次数分别为 8、9。它们提供双端页面、操作和证据展示设计参考，**不证明持久化、后端权限、模型、通信平台或部署已实现**；本卡未进行原型浏览器视觉验收。附件二的底座知识产权 / 选择性源码边界继续保留，本卡不产生源码发布授权。

## 3. 技术版本与官方安全补丁

| 层级 | 源码 / 锁文件 | 实际读取 | 结论 |
| --- | --- | --- | --- |
| Node | 根及应用 engines `>=24.0.0 <25` | Worker `node --version`=`v24.21.0`；PID94677 映射 `/opt/homebrew/Cellar/node@24/24.22.3_2/bin/node`，该文件 `--version`=`v24.22.3` | 同为 Node24，但终端与运行进程补丁不同 |
| pnpm | `packageManager=pnpm@10.0.0`；engines `>=10.0.0 <11` | `pnpm --version`=`10.0.0` | 旧补丁存在已公布受影响范围 |
| Next | `apps/web/package.json` / lock=`16.4.1`；根 eslint-config-next=`16.4.1` | 业务主仓 `node_modules/next/package.json`=`16.4.1`；Worker 无 node_modules；4775 未监听 | 已安装不代表 Web 已运行 |
| 其他 | React/DOM `19.2.6`，Ant Design `6.3.7`，Nest `11.1.19`，Prisma `6.19.3` | manifest / lock 读取；未构建 | 不继承历史测试通过状态；未在本卡变更版本 |

官方核验时间为 2026-11-27；使用维护方公告与 GitHub 仓库 security-advisories API（Next 返回79条、pnpm返回34条），不以搜索摘要作补丁结论：

- Node 24.22.3 是 2026-11-11 的安全发布，涵盖 HTTP/2、TLS 等修复；运行 API 映射到该版本，终端 24.21.0 低于该安全版本。后续启动 / 检查应显式统一已修复的 Node24 路径，不能只核对主版本。[Node 发布说明](https://nodejs.org/en/blog/release/v24.22.3)、[官方安全公告](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases)。
- pnpm10.0.0 落在恶意补丁路径写删 `<10.34.0`、传递别名越界 `<10.34.0`、tarball manifest 名称越界 `<10.34.5` 的官方范围内；相应修复下限为10.34.0、10.34.0、10.34.5。[补丁路径公告](https://github.com/pnpm/pnpm/security/advisories/GHSA-rxhj-4m44-96r4)、[别名公告](https://github.com/pnpm/pnpm/security/advisories/GHSA-hwx4-2j3j-g496)、[tarball 公告](https://github.com/pnpm/pnpm/security/advisories/GHSA-vq4v-j7r6-jq4m)。建议独立安全卡统一 pnpm10 已修复补丁（至少10.34.5）；若采用 `@pnpm/exe`，其内嵌 Node 另需至少10.34.8；本次未确认采用 standalone 分发。[exe 公告](https://github.com/pnpm/pnpm/security/advisories/GHSA-w8f5-6m3h-r453)。
- Next16.4.1 已包含10月两项 RCE 与 Server Actions DoS 的修复，但仍在11月3日七项中危公告的范围内，相关16.x修复版均为16.4.5。[10月 RCE 之一](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw)、[缓存 RCE](https://github.com/vercel/next.js/security/advisories/GHSA-673q-mjm6-r5xr)、[Actions DoS](https://github.com/vercel/next.js/security/advisories/GHSA-p3m5-59mp-jv5r)。七项为 [响应转发](https://github.com/vercel/next.js/security/advisories/GHSA-pc58-hwjq-p385)、[二进制缓存参数](https://github.com/vercel/next.js/security/advisories/GHSA-rhh4-g77r-r9qj)、[fallback shell](https://github.com/vercel/next.js/security/advisories/GHSA-vvgp-ww4w-46vf)、[SVG 拒绝绕过](https://github.com/vercel/next.js/security/advisories/GHSA-7qx7-33qx-rqx2)、[unstable_cache](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h)、[嵌套缓存](https://github.com/vercel/next.js/security/advisories/GHSA-vc7v-qv4w-wrv8)、[Edge cookie](https://github.com/vercel/next.js/security/advisories/GHSA-f3mh-rxg3-f5g2)。应另卡同步 next / eslint-config-next / lock 至至少16.4.5并回归；具体可利用条件未在本卡复现，不能声称现网已遭利用。

本卡未安装、升级、audit 执行依赖、重型构建或运行攻击验证；版本补丁建议不是已实施修复，也不是最新版本或全依赖无漏洞保证。

## 4. 进程归属与脱敏隔离配置

`orca ports --all --json` 经只输出4775/4776筛选，4776监听地址 `127.0.0.1`、PID94677，owner 为业务主仓 repo440b3301、confidence=`cwd`；4775无记录。`ps -p 94677 -o pid=,ppid=,comm=,lstart=` 得到父PID94668、node、2026-11-27 11:07:21启动。`lsof -a -p 94677 -d cwd,txt -Fn` 显示 cwd=`<业务主仓>/apps/api`，Node与 Prisma engine 均来自业务仓/独立安装目录。

配置核验仅在内存解析 `ps eww` 的进程环境，再调用业务仓 `scripts/runtime-environment.cjs` 的同一配置加载器重建当前快照；只输出白名单字段，不输出原始命令环境、.env、凭据、指纹。重建快照不能证明启动后文件没有变化，但其身份 / DB状态与HTTP响应相符。可复验代码见[证据文档](IT-001-baseline-evidence.md)。

| 字段 | 脱敏结果 / 限制 |
| --- | --- |
| runtime profile / project / env | `project` / `ai-itrade` / `development` |
| process AIJ_PROJECT_ROOT | `<业务主仓>/.local-data/ai-itrade/development-4776`，不同于进程源码 cwd |
| namespace / service | `ai-itrade:development` / `ai-itrade-api` |
| Web / API origin | `http://127.0.0.1:4775` / `http://127.0.0.1:4776/api` |
| issuer / cookiePrefix | `urn:aij:ai-itrade:development:api` / `ai_itrade_development` |
| clientSessionCookie | `ai_itrade_development_client_session`（只是派生名称，当前无客户端会话） |
| auth / clientAuth / database / storage | 全部 `false` |
| enabledPlugins / asyncRuntime / documentExport | `[]` / `false` / `false` |
| DB URLs / target | DATABASE_URL、TEST_DATABASE_URL 未配置；databaseTarget=`null`；未建立连接、迁移或seed |
| 认证 / AI密钥 | 所查 JWT_SECRET、CLIENT_JWT_SECRET、CLIENT_AUTH_RATE_LIMIT_SECRET、CLIENT_AUTH_TOKEN_SECRET、AI_SECRET_ENCRYPTION_KEY 均未配置，不能声称密钥隔离或认证已验收 |
| storageRoot | `<业务主仓>/.local-data/ai-itrade/development-4776/.local-data/ai-itrade/development/storage`；路径当前不存在，storage关闭，未写文件验证 |
| 目录独立性 | 主仓 node_modules / .local-data 的 realpath 仍位于业务仓，无 Foundation / 轻企指向；Worker 无 node_modules，不复制/共享安装目录 |

当前 storageRoot 重复嵌套 `.local-data` 与 project ID，虽在业务目录内，但应由后续宿主卡统一启动根与相对存储路径。未检查不存在目录的实际读写隔离，未比较任何真实数据库或密钥。

## 5. HTTP真实结果：存活通过，其余不可冒充通过

全部为只读 GET，不带有效凭据；每次超时上限4秒，响应均带 `x-correlation-id`。API 全局前缀来自 `apps/api/src/bootstrap.ts` 的 `setGlobalPrefix("api")`。

| 请求 | 实际响应 | 判定 |
| --- | --- | --- |
| `GET http://127.0.0.1:4776/api/health` | 200；success=true，status=ok，service=ai-itrade-api，scope=process，database=not-configured，enabledPlugins=[] | 仅进程存活 PASS |
| `GET /api/ready` | 503；status=not-ready，reason=DATABASE_NOT_CONFIGURED | DB readiness 未通过（当前配置预期），不是数据库可用 |
| `GET /health` | 404 Cannot GET /health | 无前缀健康地址不可用 |
| `GET /api/auth/me`、`/api/client/auth/me` | 均404 | 认证模块未装配；未登录401拒绝路径 NOT_VERIFIED |
| `GET /api/admin/menus/my`、`/api/admin/plugins`、`/api/admin/logs`、`/api/admin/files` | 均404 | 管理端能力未运行 |
| `GET /api/client/files`、`/api/client/ai/agents`、`/api/client/ai/personal-workflows`、`/api/client/workflow-executions/capability` | 均404 | 客户端能力未运行；workflow capability 的 private,no-store header 不代表路由存在 |
| `GET /api/auth/me` 带固定无效测试 Bearer 值 | 404 | 未进入认证 guard，仍不能当作401验证 |
| `GET http://127.0.0.1:4775/` | 连接拒绝 Errno61；无监听 | Web NOT_RUNNING；无可访问双端页面 / 浏览器验收证据 |

首次health响应关联ID=`6c2657f1-cd1b-422a-8b5e-b81af74dcf7d`，time=`2026-11-27T06:00:35.609Z`；ready关联ID=`bfd81153-b222-474d-ad5c-be346c3d3e58`。`HealthController` 中 `enabledPlugins: []` 是源码固定值，即便未来启用插件也不能以该字段独自判断插件状态，应核验 runtime/catalog/lifecycle及受保护接口。

## 6. 可复用源码接点（不等于本环境已运行）

以下路径均相对本卡起始业务仓 SHA；`docs/current/CURRENT_STATE.md` 记录的是继承的 Foundation 历史，未据此将测试结果转记为 AI-iTrade 通过。

| 能力 | 实际源码 / 双端接点 | 复用条件 / 缺口 |
| --- | --- | --- |
| API宿主 | `apps/api/src/main.ts` → `bootstrap.ts` → `AppModule.forRoot`；`scripts/runtime-environment.cjs` 解析 project 隔离合同 | AppModule按 capabilities 和enabledPlugins条件导入；当前全部关闭 |
| Web双端宿主 | `apps/web/app/login/page.tsx`、`admin/page.tsx` / `components/admin-shell.tsx`；`client/login/page.tsx`、`client/page.tsx` / `components/client-ai-workbench.tsx` | AdminShell读取真实session、permissions、`/admin/menus/my`；客户端通过client-api、Workspace上下文显示能力；当前4775未运行，根page仍显示Foundation工程入口 |
| 插件注册 / 生命周期 | `plugin-runtime/trusted-plugins.ts` 单一白名单：aij-ai、aij-notification、aij-payment；各 `*-plugin.ts` 注册真实RuntimeModule；`plugin-runtime.module.ts`、`plugin-management.controller.ts`、`plugin-lifecycle.service.ts` | 非仅descriptor；启动白名单与数据库生命周期启用状态分别验证。`PluginRoute` / `PluginEnabledGuard`、`PluginRuntimeAccessService`提供请求/事务启用校验；当前无插件 |
| 管理身份 / RBAC | `auth/auth.controller.ts`、`auth.service.ts`、`common/guards/jwt-auth.guard.ts`、`rbac/rbac.module.ts`、`admin-authorization.guard.ts`、`permissions.guard.ts` | issuer/audience/project/env/tokenKind/session/tokenVersion验证；cookie写请求有origin/CSRF；全局admin guard在RbacModule注册；未实跑登录/三角色 |
| 客户身份 / Workspace RBAC | `client-auth/client-auth.guard.ts` / `client-auth.security.ts`；`client-workspaces/workspace-context.guard.ts` / `workspace-context.service.ts`；Prisma MemberUser / ClientWorkspace / Membership / Role / Permission | 客户cookie与admin分离；`x-aij-workspace-id`只是选择，服务端校验活动身份、空间、成员、角色、权限；写入另做事务校验。通用组织档案不代替Workspace；三类业务角色尚未形成运行配置证据 |
| 工作流 | `plugins/aij-ai/ai-personal-workflows.controller.ts`：`/client/ai/personal-workflows`；`ai-personal-workflow-execution.controller.ts`：`/client/workflow-executions`；`apps/web/app/client/workflows/page.tsx`、`components/client-workflow-library.tsx`；`packages/sdk/src/personal-workflows.ts` / `personal-workflow-execution.ts` | 有资产版本、发布与运行接点；`ai-personal-workflow-linear-contract.ts`执行只接start→单agent→end三节点两边，复杂图拒绝；不是已验证的通用业务审批引擎，PLT-03需冻结最小流程定义 |
| 文件 | `files/client-files.controller.ts` / service、`admin-files.controller.ts`、`local-storage.adapter.ts`、`file-content.service.ts`；客户端上传/列表/详情和管理查询接点 | 客户文件受身份/归属限制；通用存储不是贸易合同/单据/发票识别能力；当前storage关闭，未上传/下载 |
| 审计 | `audit-log/audit-query.controller.ts`：`/admin/logs`；service按用户/时间/动作等过滤并脱敏；认证/管理服务写审计，`AiExecutionTraceService`负责模型执行证据 | 查询显式 `workspaceId:null`；未证明业务Workspace审计在该列表可见；controller仅列表/详情，无导出接点，PLT-04导出与业务日志聚合需另补 |
| AI路由 | `ai-center-admin.controller.ts`：`/admin/ai/center/configuration`；`AiCenterConfigurationService`→project scopedConfig/AI_CENTER_CONFIG_KEY；`AiCenterRunService`→预算/Job/Trace/secretRef→`AiCenterProviderService`；SDK `createAiClient` → `/client/ai/agents/:code/runs` | 共享provider/model/agent/skill配置与执行真值，不能另建重复账本；直调需AI_CENTER_CLIENT_EXECUTION_ENABLED，live需允许的base URL及服务端开关。兼容路由有 `/chat/completions` / `/images/generations`，DeepSeek/阿里有专用约束；未见SEA-LION专用实现或成功调用证据 |
| 消息 / 系统配置 | aij-notification `NotificationDeliveryService`、`notification-management.controller.ts`；configuration / secret-center与管理页面 | channel枚举含in_app/wecom等，不证明都有可用provider；NotificationRuntimeModule目前只按环境注册WebhookProvider或空registry；Telegram/WhatsApp/企业微信端到端、站内收件箱均未在本环境验证 |

## 7. 总控 / 865-109 建议补丁与依赖

| 优先级 | 可执行补丁点 | 完成后必须补的真实证据 |
| --- | --- | --- |
| P0：宿主运行 | 在后续授权范围统一 `scripts/run-app.mjs` / project启动配置的AIJ_PROJECT_ROOT、4775/4776、Node路径及storage相对路径；为业务仓建立独立DB与独立认证秘密的配置方案，按授权启用auth/clientAuth/database/storage，启动前查占用 | 总控独占调度DB目标保护；本卡不授权migrate/seed/重启94677。启动Web后记录PID/cwd、两端登录、未登录401、无权限403、非法workspace拒绝和正常授权请求 |
| P0：安全补丁 | 独立卡同步pnpm10补丁、Next / eslint-config-next / lock，统一Node24已修复补丁；不在IT-001中改公共依赖 | 精确版本与锁文件一致，适用lint/typecheck/build、双端冒烟及本卡拒绝矩阵；不能沿用旧通过记录 |
| P1：产品宿主 | 865-109可从 `admin-shell.tsx` / `client-ai-workbench.tsx` / app入口组合AI-iTrade门户；业务菜单、三角色、≤30账号初始化方案和权限映射交总控串行集成 | 用管理员/运营/普通用户对照PLT-01/02，按钮与API一致；原型localStorage不得成为业务真值 |
| P1：插件 / AI | 使用现有trusted catalog + lifecycle + scopedConfig接入aij-ai，配置一个双方确认模型；SEA-LION先核对协议、base URL allowlist、secretRef、预算/限流/重试策略 | AT-02真实成功与拒绝/超时，模型、Token、耗时、状态、correlationId；当前只读核验不能替代付费调用授权 |
| P1：流程 / 文件 / 日志 | PLT-03先确认单Agent线性流是否满足，超出则给独立流程适配；PLT-04扩展Workspace可见审计与授权导出；贸易文件仅复用文件底座后另加识别业务 | 一次发起→状态→结果→文件归属→审计查询/导出；越权文件和跨空间访问被拒绝，不复制执行/成本账本 |
| P1：资料 / 验证器 | 总控登记四份未跟踪基线的版本与交付权利；为IT任务设计正式验证入口，原runner只收AF编号，不能拿无关AF卡代跑 | 可复验IT-001检查与清单进入正式队列；总控更新registry/队列（Worker禁止修改），给后续卡提供真实集成Task ID和接收SHA |

109可先据本报告做源码层组合设计；双端真实验收依赖独立配置/DB授权、Web运行和安全补丁。任何下游代码依赖必须由总控引用接收后的真实集成Task ID，本Worker Task不是已完成集成的替代品。

## 8. AT-10清单、检查结果与交接

| 检查 | 本次状态 | 复验 / 人工步骤 |
| --- | --- | --- |
| 版本、SHA、仓归属、remote边界 | 已核验 | 按§1/§3和证据文档命令读取 |
| 4776进程归属 / 存活 / 关联ID | 已核验，存活200 | `orca ports`、ps/lsof、GET `/api/health`，核对projectId |
| 隔离身份 / 端口 / 路径 | 已核验配置快照，数据隔离未运行 | 执行脱敏脚本；启用能力后重新验证，不输出.env |
| DB readiness / 认证拒绝 / 三角色 | 503 / 路由404 / NOT_RUN | 后续具备授权独立配置后，再验ready200、401/403与授权成功 |
| 管理/客户端Web | NOT_RUNNING | 4775连接拒绝；启动后人工从`/login`、`/client/login`进入真实页面 |
| 插件 / 文件 / 工作流 / AI成功链路 | 源码接点已核验；运行NOT_RUN | 依次准备生命周期、角色与模型后按§7留证 |
| 交付资料齐套 / Docker化 / AT-10完整冒烟 | NOT_RUN / NOT_VERIFIED | 本卡仅两份文档；不能把四份未跟踪需求材料或原型当作全套D-01～D-10 |
| 文档检查 | PASS | UTF-8、无冲突标记/凭据形态、内部源文件路径存在、精确差异范围、`git diff --cached --check` |
| 正式 `verify:task` | 不支持IT-001，exit2 | 实跑`node scripts/verification/runner.mjs IT-001`，输出`Usage: verify:task [--] AF-NNN [--prepare-manual]`；未产生通过报告，不修改registry |
| lint / typecheck / build / test | NOT_RUN | 纯文档卡、Worker无node_modules；按派工不安装或重型构建 |

文档检查具体命令和结果见证据文档。本卡只有 `IT-001-baseline.md` 与 `IT-001-baseline-evidence.md` 差异；无数据库、源码、接口行为、页面、权限、日志配置变更。HTTP只读取存活/就绪与不存在路由，未执行业务写请求、迁移/seed、进程控制、Linear或远端Git写入。

交接：本地候选提交标题逐字为 **[IT-001] 确认 AIJ 底座基线和可用宿主能力**，SHA由worker_done回执与`git log -1`给出（不在自身提交内循环填写）。这不是CODE_VERIFIED、负责人验收或AT-10全通过；总控接收后处理补丁范围与正式集成。**Writer STOP：候选提交完成后停止写入，仅交接本卡，不自行续下一卡。**
