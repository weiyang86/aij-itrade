# IT-B13-D Admin模型运行与关联审计工作台

状态：CANDIDATE_PORT_COMPONENT_VERIFIED；ROOT_INTEGRATION_REQUIRED；STOP。候选不代表父卡 140/120 完成或负责人接收。

- 唯一 Writer：Linear865-229；Task `task_c864d44fc865`；Dispatch `ctx_1557e04a7a84`；Run `run_ea85fb033593`。
- Worktree：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B13-ADMIN-MODEL`；分支 `weiyang86/ITRADE-B13-ADMIN-MODEL`。
- 起始已验证业务 SHA：`2063b08e8d94d5f7b36f7a348b16bbc299962be5`；前置 `task_ae5bfa9b62fd CODE_VERIFIED`，B12 负责人接收保持。
- 本地候选提交标题逐字采用本标题；接收方以该提交的实际 SHA 为准。无 push、远端 Issue/PR、正式 registry/队列修改。

## 实际差异与写入边界

仅新增以下三处范围，共 15 个文件；既有文件无改动。

| 范围 | 新增文件 | 作用 |
| --- | --- | --- |
| `apps/api/src/plugins/ai-itrade/admin-model-operations/` | `owner.port.ts`, `dto.ts`, `projection.ts`, `admin-model-operations.service.ts`, `admin-model-operations.controller.ts`, `admin-model-operations.test.ts`, `tsconfig.json` | 强制原 owner 端口、严格查询校验、响应白名单、三个只读 GET、端口与拒绝传播测试 |
| `apps/web/app/admin/plugins/ai-itrade/_components/model-operations/` | `index.ts`, `types.ts`, `state.ts`, `model-operations.tsx`, `model-operations.module.css`, `model-operations.test.mjs`, `tsconfig.json` | 受控运行检查器、原组件组合、会话/响应/下载失效保护、局部样式和测试 |
| 本文 | `docs/ai-itrade/execution/b13/D-candidate.md` | 候选证据、root 装配合同和未验范围 |

数据库/schema/迁移、原 AI/成本/审计 owner、AdminShell/globals、认证、权限与菜单登记、生命周期 registry、锁文件、env 均无变更。无运行镜像表、统计表、内存运行账本、模型调用、业务正文下载或配置编辑器。测试中的合成对象只用于测试，没有进入产品组件或运行接口。

## 强制定向复用核对

固定来源均为业务仓已迁入 Foundation 的 `2063b08e8d94d5f7b36f7a348b16bbc299962be5`，本次没有写入或同步原 Foundation。

| 源码路径 | Git blob | 本次复用方式与真实边界 |
| --- | --- | --- |
| `apps/web/app/components/admin-ai-usage.tsx` | `77cf39698e1dc011f73e4b38b98f737275c51627` | 直接导入 `AdminAiUsage`，原入口 `/auth/ai/usage`；API `/admin/ai/center/usage` 只有最近 50 Run 摘要，不作为完整分页证据 |
| `apps/web/app/components/admin-ai-traces.tsx` | `1701f9c346fb77a55dbd9f8b5000cfc890b61f3f` | 直接导入 `AdminAiTraces`，原入口 `/auth/ai/traces`；原筛选和脱敏 shape 保持，不显示输入/输出正文或 CID |
| `apps/web/app/components/admin-audit-logs.tsx` | `08db71d27e579f39fe4884fbd03b87eba120aa80` | 有原审计权限时直接组合 `AdminAuditLogs`；没有新增审计表/通用日志 UI |
| `apps/web/app/components/admin-shell.tsx` | `48bae222262602ae08e6b03426df9cae6ed0c0e9` | root 继续使用原 `AdminShell/useAdmin`；本组件不新建认证上下文或主题 |
| `apps/api/src/plugins/aij-ai/ai-center-usage.service.ts` | `7d7469b41a04236c8169d55afc67db3f71dc00f7` | 复核原 `AiAgentRun` 摘要字段、内部纳金额与最近 50 条边界；无详情/导出实现 |
| `apps/api/src/plugins/aij-ai/ai-trace-query.service.ts` | `0d0ad82ce2ed58362fd6364815d8c29f84567664` | 复核项目/lifecycle/权限、原字段白名单、代码规则、shape bucket、供应商报告/null 合同 |

补充只读核对：`AiAgentRun` 的原 `jobId` 与 `AiExecutionTrace.jobId` 可用于可信关联；Trace 原项目、原时间、原 token/报告金额可用。`AiCenterRunService` 的 ClientMember 读取链会涉及 `reconcile`/失败结算，不能挪作 Admin 只读详情入口。引用原组件和 `PageHeading`，没有复制或重写其实现，来源/许可声明保持原状，不推定发布许可。

已读 `apps/web/AGENTS.md`。独立安装后的 Next 16.4.5 包没有 `node_modules/next/dist/docs/`，因此核对官方 [use client](https://nextjs.org/docs/app/api-reference/directives/use-client) 与 [CSS Modules](https://nextjs.org/docs/app/getting-started/css) 文档；交互组件由原 AdminShell 的客户端宿主传函数 props，未新增服务端跨边界函数 props。安装使用本 worktree 自有依赖，没有共享其他工作区 node_modules。

## 冻结端口与 root 必要装配

1. 在原 AI owner 侧实现并绑定 `ITRADE_ADMIN_MODEL_OPERATIONS_OWNER`，接口是 `list(AdminRequest, ModelRunsQuery)`、`read(AdminRequest, runId)`、`export(AdminRequest, runId)`，详见 `owner.port.ts`；无默认允许实现。root 在原模块注册本候选 Service/Controller/provider。未绑定 provider 时不能启用宿主。
2. 每次调用重新验证原 SysUser 活跃会话、`admin.runtime.read`、当前项目、`ai-itrade` 与 `aij-ai` lifecycle；查询必须固定可信 projectId。原 Admin Guard 是 `ITradeAdminGuard → JwtAuthGuard + PermissionsGuard`，不能传 ClientMember/client token。
3. `GET /plugins/ai-itrade/admin/model-operations/runs?page&pageSize&status&modelCode&startAt&endAt`：原数据库 count + findMany，固定 `(createdAt desc,id desc)` 排序，服务端分页；不能对 usage 最近 50 条内存分页。模型筛选应通过原 Run→job→Trace，或经原 owner 审查的不可变 snapshot 模型代码引用；不返回 snapshot。所有显式 scope/未知参数拒绝，状态包括 `unknown`，ISO 时间必须含时区，pageSize 最大 100。
4. `GET .../runs/:id`：原 Run/project 精确读取，按原 jobId+projectId 取原 Trace，使用与 `AiTraceQueryService` 相同安全 select/projection；不得直接返回 Prisma 整行。Run `id` 映射为 `runId`，原内部 `estimatedCostNanos` 仍是内部计提/预留，不改称供应商账单。可安全抽取 prompt 版本引用，否则 null；duration 只能从可信 attempted/completed 时间计算，否则 null。不要调用有 reconcile 写入副作用的 ClientMember read/recover。
5. `GET .../runs/:id/export`：必须再次授权运行查看与导出，返回原 success envelope 的 data `{format:"ai-itrade.run-metadata.v1",redacted:true,run:<同一白名单详情>}`。本候选提出最小 `plugin.ai-itrade.model-operations.export`；当前尚未登记，由 root 审查原 permission 后最小登记/按原角色授权，未完成时 `canExport=false` 并保持拒绝。只读企业 grant 不授予业务导出权限。
6. 全部成功读取和导出通过原审计 owner 写安全审计，数据库/授权/审计提交失败不能返回空成功。原 Guard 的拒绝审计仍归原 owner；若本批要求业务自定义入口拒绝事件，由 root 在原入口审计合同中最小接入，不能冒用只支持 marketing/trade 的 `ITRADE_ADMIN_LEDGER_ENTRY`。
7. `source=null,sourceStatus="unmapped"` 直到原 owner 证明 Run→原保存业务记录映射。映射存在也必须再经 `AdminBusinessAccess` 的显式 enterprise grant + 对应 ledger 功能权限；未授权返回 null/unauthorized，绝不返回企业/成员信息或业务标题正文。唯一可接收 URL 是 `/admin/plugins/ai-itrade/records/{marketing|trade}?enterpriseId=<可信ID>`，root 生成，客户端只消费已返回的完整相对 URL；目前跳转到该企业的既有台账，不新增深链语义。无法证明映射时不要启用跳转。
8. `auditIds` 只能来自原审计 owner 已额外授权的非敏感 ID；无可信关联或无 `admin.log.read` 返回 `[]`。当前 UI 原审计标签复用原查询页，不声称这些 ID 已被自动检索；不泄漏 CID。
9. 公共路由/菜单/原角色授权由 root 注册；不要挂 `admin-ai-center` 配置编辑器。宿主在原 `AdminShell permission="admin.runtime.read"` 内调用以下组件。真实接口未接入时省略 api，产品会禁用查询/下载并说明原因。

```tsx
const { request, session, can, refresh } = useAdmin();
<ModelOperations
  api={request}
  sessionKey={session.user.id + ":" + session.csrfToken}
  canRead={can("admin.runtime.read")}
  canExport={can("plugin.ai-itrade.model-operations.export")}
  canReadAudit={can("admin.log.read")}
  revalidate={refresh}
/>
```

宿主必须位于客户端组件；sessionKey 必须绑定真实登录会话，不能用固定值。原 Usage/Trace/Audit 标签在此原上下文中直接工作。本组件 key 同时包括会话、权限和接口是否存在；失权/重登立即换实例，旧 store 清空并废弃旧响应。筛选/换页/刷新/切换 Run/关闭详情/重新验证均撤销待完成导出；导出每次重新 GET 授权，不缓存文件，临时 Blob URL 点击后立即撤销。

## 验证证据

以下均在本 worktree、Node v24.21.0 执行成功；只跑目标范围，没有完整类型检查、重型构建、DB、真实 HTTP 或模型。

| 命令 | 结果 |
| --- | --- |
| `pnpm install --frozen-lockfile --ignore-scripts --offline` | PASS，自有依赖，锁文件无变化 |
| `pnpm --filter @aij/api prisma:generate` | PASS，仅仓库 schema 编译入口，剥离真实凭据、端口 1 占位、不读 env、不连接数据库 |
| `TS_NODE_PROJECT=apps/api/tsconfig.test.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/admin-model-operations/admin-model-operations.test.ts` | PASS，7/7 |
| `node --test apps/web/app/admin/plugins/ai-itrade/_components/model-operations/model-operations.test.mjs` | PASS，8/8 |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/admin-model-operations/tsconfig.json --noEmit` | PASS，局部 strict，包含候选测试 |
| `pnpm exec tsc -p apps/web/app/admin/plugins/ai-itrade/_components/model-operations/tsconfig.json --noEmit` | PASS，局部 strict |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/admin-model-operations apps/web/app/admin/plugins/ai-itrade/_components/model-operations --max-warnings=0` | PASS |
| `git diff --cached --check` | 提交前确认 PASS |

API 测试验证严格分页/时间/额外 scope 拒绝、每次原 request→owner 调用、成功白名单、401/403/404/503 与审计错误传播、unknown/failed 和 null 成本、Trace 原隐私合同、来源 URL 限制、详情/导出错 Run 拒绝及 GET/原 Guard/权限元数据。它们使用可执行测试端口，不冒充原 owner 的真实授权验证。前端测试验证真实路径/筛选参数、无 API/无权禁用、加载/空/错误、旧列表/详情/下载丢弃、会话清空、失权和重登提示、未报告/null 保真、安全来源、可键盘聚焦滚动容器、StrictMode 重启。SSR 验证不等于浏览器 1440/390 验收。

未运行 `verify:task`：本派工标识 `IT-B13-D` 不在当前正式 task registry，且 runner 只接受已登记的数字 IT/AF 卡；本 Writer 禁止改正式 registry。候选目标门禁通过；root 集成后登记并执行正式门禁、真实成功/拒绝路径和负责人验收。

## root 验收与交接

- 访问地址尚未运行：本候选没有公共宿主路由、API 模块注册或真实 owner provider。没有宣称页面/接口真实可用。
- root 独占核验隔离测试数据库、进程和端口后，验证活跃 SysUser→筛选持久化 Run→Run 详情→Trace/Token/耗时/内部预留与供应商未报告→原审计/有权来源→刷新/重登→新授权脱敏 JSON。
- 必测拒绝：未登录/client token、撤销/停用会话、无 runtime/export 权限、跨项目 Run、两个 lifecycle 关闭、无显式 enterprise grant/无功能权限、无可信业务映射、原 owner/审计失败；不得以假数据或 fixture 代替。
- 页面在 1440/390 核验真实布局、横向滚动、键盘操作、加载/空/错误/无权、会话切换中的旧响应/旧下载作废。局部 CSS 与 AntD scroll 容器已实现，浏览器验收未执行。
- Git 读取持续出现既有 AppleDouble pack 索引诊断 `._pack-...idx non-monotonic index`，命令仍成功；未修改共享 `.git` 或原 pack 文件。提交前将核对退出码和隔离暂存。
- 本 Writer 自查，不冒充独立 Review。候选提交交 root 精确接收；此后明确 **STOP**，不再写入或继续其他卡。
