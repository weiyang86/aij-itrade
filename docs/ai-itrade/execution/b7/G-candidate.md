# IT-B7-G Admin营销与贸易记录台账 · 候选交接

候选目标层检查通过，**STOP / released / OWNER_CHECK_PENDING**；不是实际入口、F集成或正式卡Done。候选SHA由本报告所在本地提交及worker_done回执确定；提交标题逐字为“IT-B7-G Admin营销与贸易记录台账”，不push、不改dev或Linear。

## 身份、来源与边界

- Run `run_ea85fb033593`；正式卡865-186；Task `task_1d15dbf31cc2`；Dispatch `ctx_5c0d6ecb9db4`；Worker `term_6daba385-d5d3-4b08-a5b4-12b67efe0a59`。
- 注册Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B7-ADMIN-LEDGER`；分支 `weiyang86/ITRADE-B7-ADMIN-LEDGER`；起点 `b2d50738f35d35699ebe098712c7d9f2dd7f8374`，初始干净；origin为业务仓，foundation push disabled。
- 先读本仓AGENTS、RUN、b7/D-audit，以及冻结 `docs/ai-itrade/baseline/AIJ-Foundation-AI-iTrade-Admin.html:8242` 起业务记录布局。复用本基线B/C的ScopedRecord、营销任务/源版本/生成请求/结果版本、贸易文档/人工版本/报告表及其原保存引用，没有新schema、迁移或第二套账本。
- 非业务组件直接使用原 `@aij/ui` PageHeading、Ant Design Table/Select/Descriptions/Empty/Alert/Spin/Button/Tag，沿用 `admin-table-panel`；没有AdminShell、全局样式、身份/会话/ACL或通用审计实现。原 `useAdmin.request` 由宿主传入，组件不读Token/Cookie、不创建会话。
- F唯一owner固定来源仍为Foundation `224a2d3735ca20579b1fe2603bfb228b07a51c16`，本候选不复制F代码，也不导入尚不存在的F源码；只声明派工冻结的结构端口。没有访问原Foundation运行资源。
- 全部新增文件仅在两个允许的独立实现目录和本报告。未写公共路由/page/module/菜单/权限注册/schema/migrations/registry/锁/环境/认证或dev；没有凭据/共享node_modules/数据库/HTTP/模型/服务/浏览器操作。

## 精确差异

API目录 `apps/api/src/plugins/ai-itrade/admin-ledger/` 新增7文件：

| 文件 | 本次差异 |
| --- | --- |
| `access.port.ts` | 冻结 `ITRADE_ADMIN_BUSINESS_ACCESS`、AdminRequest和可信事务scope结构、两种kind与两个既定功能码 |
| `dto.ts` | enterpriseId、page/pageSize严格校验，拒绝未知字段/数组/非法编号/超界或指数式分页；目录拒绝任何query字段 |
| `queries.ts` | 参数化ScopedRecord/企业/Workspace范围、固定安全字段投影、原源版本/生成/结果版本/报告历史UNION |
| `admin-ledger.service.ts` | 目录委托F；真实列表；先验证并共享锁住记录后读历史/原AuditLog；不含任何写、下载或模型调用 |
| `admin-ledger.controller.ts` | 两个固定kind Controller，仅8个GET；复用原Private/Admin/PluginEnabled Guard、Permissions和ITradeExceptionFilter；暴露root失败前审计所需静态元数据 |
| `admin-ledger.test.ts` | 15项目标测试：真实Service/Controller/DTO配合受控事务/端口返回值；不连接PG |
| `tsconfig.json` | 局部strict，无全局配置修改 |

Web目录 `apps/web/app/admin/plugins/ai-itrade/_components/business-ledger/` 新增7文件：

| 文件 | 本次差异 |
| --- | --- |
| `types.ts` / `index.ts` | 导出固定BusinessLedger props与只读响应类型 |
| `state.ts` | 真实request调用、授权企业与kind筛选、列表/历史/审计分页、独立请求代际、身份卸载与关闭详情失效 |
| `business-ledger.tsx` | Foundation标题/原Ant表格与描述列表，真实空/加载/失败/只读、选中保存版本、原审计关联；无静态授权菜单或fixtures |
| `business-ledger.module.css` | 仅本组件的布局包裹、文本换行与窄屏筛选排列；表格内部横向滚动，不造表格风格 |
| `business-ledger.test.mjs` | 10项纯状态/实际React静态渲染测试，受控替身只在测试输入；实际Foundation PageHeading源码内存编译用于SSR，无伪实现 |
| `tsconfig.json` | 局部strict；本地类型检查定向解析原packages/ui源码，不改包与依赖 |

另新增本报告；数据库、权限登记和运行日志写入影响为零。装配后所有访问审计仍由F/原AuditLog负责。

## API与字段合同

根路径 `/plugins/ai-itrade/admin/ledger/{marketing|trade}`；两个Controller分别固定功能码 `plugin.ai-itrade.marketing.ledger.view` / `plugin.ai-itrade.trade.ledger.view`，无动态权限、clientToken或SuperAdmin全企业fallback。

| GET | 输入 | 输出 |
| --- | --- | --- |
| `/enterprises` | 无query | F原 `directory(request, permission)` 结果：`{projectId, enterprises:[{id,name,synthetic}]}` |
| 根路径 | `enterpriseId,page?,pageSize?` | `{items:[{id,title,enterpriseId,enterpriseName,ownerMemberId,synthetic,revision,createdAt,updatedAt}],total,page,pageSize}` |
| `/:recordId` | 同上，page/pageSize用于统一历史时间线 | `{record:上述单条元数据,history:{items,total,page,pageSize}}` |
| `/:recordId/audit` | 同上 | 分页 `{id,correlationId,action,status,actorId,createdAt}`；只读安全关联 |

page默认1、最大1000000；pageSize默认20、最大50，UI固定20。所有其他query字段拒绝。时间均ISO字符串。详情历史是单个按时间倒序、ID稳定排序的有界时间线，不截断后声称完整；翻页可读取更旧保存版本。

历史项 `{id,type,revision,sourceRevision,generationId,actorMemberId,createdAt,body}`：

- `source-version`：营销只投影原draft的product/markets/countries/languages/goal；贸易只投影documentType/text及字段id/label/value/provenance，不任意展开JSON。
- `generation`：原已保存请求的language/status/resultRevision/runId/promptVersion；`outcomeUncertain`只从原AiAgentRun派生，按runId/projectId/workspaceId/原requesterMemberId重验关联。不读模型凭据、提示词正文、成本或调用供应商，不建立新的执行真值；unknown展示“结果不确定”。
- `result-version`：原已保存text/origin/runId/promptVersion/language，保留原revision/sourceRevision，重验generation及原source revision、run/prompt绑定。
- `report`：只投影reportId/format/formatVersion，关联原保存sourceRevision与creator/time；不读报告snapshot正文或文件存储字段、不提供下载。

实际ScopedRecord没有workspace_id或deleted_at，因此使用 `r.project_id/enterprise_id/kind/status='active'` 并关联 `e.project_id/id/workspace_id/status='active'`；Workspace来自F可信scope。只读grant AND功能码允许该企业全部业务记录，不套用ClientMember本人/分派条件，不把SysUser当MemberUser。每个历史UNION分支独立重验范围；报告连回原保存文档版本。审计必须先查相同kind/企业的实际记录，随后只读原AuditLog中相同Workspace、record kind/id及requestSummary.projectId/enterpriseId；不输出原请求、summary对象、姓名/邮箱、IP/UA、path、errorMessage、before/after或Secret/Cookie。CID另按安全字符集校验。

## root必须串行接线的合同

1. 185/F实际集成和验证后，root才注册 `AdminLedgerService`、`MarketingLedgerController`、`TradeLedgerController`，将字符串token `ITRADE_ADMIN_BUSINESS_ACCESS` 绑定F服务。缺F即不装实际Controller/入口；不得临时绑定ClientMember gate或用超级管理员兜底。
2. F的 `run(request,{enterpriseId,permission,action,recordId?},operation)` 必须提供派工原结构：`{tx,projectId,workspaceId,enterpriseId,actorSysUserId,correlationId}`，在原显式grant/当前原Admin会话/RBAC/插件状态有效的同事务内执行，成功原审计提交后方可交付；本Service不承担认证/权限/事务/写审计。`directory`同样只能回当前明确grant企业。
3. `action`精确词表为 `admin-ledger.marketing.{list|read|audit}` / `admin-ledger.trade.{list|read|audit}`；目录方法的路由元数据另外为 `admin-ledger.{kind}.directory`，F.directory实际调用仍只有request/permission两个参数。
4. **失败前审计尚未装配**：两个Controller每个方法暴露静态 `ITRADE_ADMIN_LEDGER_ENTRY = 'itrade:admin-ledger-entry'` 元数据 `{kind,permission,action}`。root须在原PrivateGuard入口保存此描述，原Admin/插件Guard/DTO失败时由原F审计owner及原ITradeExceptionFilter完成安全失败审计、去重与失败闭环；不得把它交给ClientRequest专用 `ITRADE_ENTRY_AUDIT` / Client业务gate。当前基线共享Guard/Filter未识别本元数据，所以不能以本候选单独视为拒绝审计完成。
5. 现有业务审计 `module='ai-itrade-business'` 已可关联。若F的Admin记录访问也需在本页关联，使用 `module='ai-itrade-admin'`、`resourceType='marketing-task'|'trade-document'`、实际recordId/workspaceId及安全requestSummary `{projectId,enterpriseId,correlationId}`；其他module不因本页而扩大。目录/无可信record的拒绝审计不会进入记录关联列表。
6. root已告知采用两个后端授权菜单叶子 `/admin/plugins/ai-itrade/records/marketing` 与 `/admin/plugins/ai-itrade/records/trade`，原AdminShell分别绑定对应功能码；同组件传 `allowedKinds=[该kind]`，无需新总权限码/OR菜单。props仍为 `{request,identityKey,allowedKinds}`，request传原useAdmin.request；identityKey必须随实际会话身份变化（如原session user.id与csrfToken组合），组件不新增身份来源。原request函数定时更新会保留当前选择，identityKey/kind权限集合变化则立即重建空状态。
7. 注册正式verify:task与后端权限/菜单，不自动给任何角色/企业grant；B/C及185真实前置不删。root串行执行独立测试库/HTTP/浏览器/失败审计验收后才按正式卡范围Done。

## 已运行验证与失败记录

本机Node `v24.21.0`、pnpm `10.0.0`。在本worktree独立执行 `pnpm install --frozen-lockfile --ignore-scripts`（已有node-linker=hoisted、package-import-method=copy），无共享node_modules；`node scripts/prisma-schema.mjs generate`仅编译本地client，脚本清理环境、固定端口1的编译用连接串，不加载env、不连接数据库。

| 命令 | 结果 / 证据层级 |
| --- | --- |
| `TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/admin-ledger/admin-ledger.test.ts` | PASS 15/15；实际方法+受控F/SQL返回替身，验证SQL范围/字段、跨记录与kind空结果拒绝、DTO、审计先记录、原owner提交失败不返回数据、Controller固定权限/原Guard/GET |
| `node --test apps/web/app/admin/plugins/ai-itrade/_components/business-ledger/business-ledger.test.mjs` | PASS 10/10；纯状态/实际SSR，空/加载/失败、历史文本转义/unknown、企业/kind/身份失效、迟到list/detail/audit、翻页竞争、401/403清空、同身份request更新、原语义控件及窄屏CSS约束 |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/admin-ledger/tsconfig.json --noEmit` | PASS，局部strict |
| `pnpm exec tsc -p apps/web/app/admin/plugins/ai-itrade/_components/business-ledger/tsconfig.json --noEmit` | PASS，局部strict |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/admin-ledger/*.ts apps/web/app/admin/plugins/ai-itrade/_components/business-ledger/*.ts apps/web/app/admin/plugins/ai-itrade/_components/business-ledger/*.tsx apps/web/app/admin/plugins/ai-itrade/_components/business-ledger/*.mjs --max-warnings=0` | PASS |
| `git diff --check` / 提交前 `git diff --cached --check` | PASS；仅允许路径差异 |

首次API测试13/15，原因是两个测试把SQL返回对象写成单对象而非PG行数组，修正替身后15/15；没有掩盖产品失败。首次局部Web类型检查缺未构建的原 `@aij/ui` 包声明，定向paths到已有源码后通过；自查原useAdmin定时改变request会重置详情，修复为同身份更新请求函数并加回归；中途尝试ref转发被React lint拒绝，改为effect更新纯store原请求后lint通过。最后一轮25目标、两侧局部strict和全部目标lint均exit0。

Git读取持续出现基线已有AppleDouble `._pack-*.idx non-monotonic index`诊断，相关status/rev-parse仍exit0；没有改共享Git对象库。

## 未测、人工验收与STOP

**NOT_RUN**：正式verify:task、完整宿主typecheck/build、真实PG执行SQL/锁/迁移/种子、实际F及grant/RBAC撤权、HTTP与任何模型、Web服务/浏览器/1440与390实际页面/键盘操作。CSS与SSR检查不冒充真实响应式与键盘验收；没有当前可访问地址、截图或实际入口成功声明。权限/菜单和失败前审计未装，不开放入口。

root最小真实验收：显式grant+对应业务码账号读取授权企业（包括非本人业务记录）→列表→旧保存版本/营销结果历史或贸易人工版本及报告元数据→同record安全审计；缺grant、无功能码、SuperAdmin无grant、跨企业/kind/record、停用/撤权/旧会话均拒绝且无正文泄漏；替换query权限/Workspace等400；原审计写入故障不能返回成功。1440/390确认仅表格内部滚动、Tab/Enter选择与刷新、切会话/企业/kind时旧list/detail/audit迟到响应均不出现。检查原AuditLog只写安全范围、CID和actor，不存请求原文。

本Writer完成允许范围内候选与自查，于2026-11-28约14:04 Asia/Shanghai收束，早于14:55；候选提交后**STOP / released**，不继续写、不等待F、不启动新模块、不改正式队列/Linear/registry/dev、不push或部署。下一步由root接收该固定候选SHA，串行集成185与本卡，保留183/184/185真实依赖及批次OWNER_CHECK_PENDING；本候选不代签负责人验收。
