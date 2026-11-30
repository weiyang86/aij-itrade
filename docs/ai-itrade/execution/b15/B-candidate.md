# IT-B15-B Admin授权企业与关联账号服务台账 — 候选交接

状态：候选目标校验通过；root 正式接线、`verify:task`、真实 SysUser HTTP/SQL 复算及原生页面验收未运行。B14 `task_e54a24dea695` CODE_VERIFIED / 负责人待接收保持。Writer 在本候选提交后 **STOP**，不修改公共文件、不接续其他卡。

- Linear：865-242（父119相关独立范围，完整前置不删）；Run `run_ea85fb033593`。
- Task `task_f760352d0566`；Dispatch `ctx_fdda32431e55`；terminal `term_a62b7e39-ec83-4954-b208-9f0b3a050f61`。
- 注册 worktree：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B15-ENTERPRISE-LEDGER`。
- 起始 HEAD `d85b6171f76ca3fe2c6b8536acea3ac362a34a3a`，分支 `weiyang86/ITRADE-B15-ENTERPRISE-LEDGER`，初始工作区干净；未切换/回退 `origin/dev`。候选 SHA 见 worker_done，未 push。
- C1 只读来源：主仓 `docs/ai-itrade/execution/b15/CONTRACT.md`。本片仅新增两个允许目录与本记录。

## 实际差异与复用

API `apps/api/src/plugins/ai-itrade/enterprise-ledger/`：独立 typed access port、Foundation 组合适配器、只读 repository/DTO/service/controller、定向测试及局部 strict 配置。没有 schema、影子企业/账号/grant、DB 写入、权限登记或公共 module/route 改动。

Web `apps/web/app/admin/plugins/ai-itrade/_components/enterprise-ledger/`：受控 `EnterpriseLedger` 组件、实际 DTO 校验器、只读请求状态、响应过期保护、组件局部样式和测试。复用原 `PageHeading`、Ant Design Table/Descriptions/Button/Tag/Empty/Alert、`admin-table-panel` 和原 `useAdmin.request` 约定；宿主/Shell/导航/全局 CSS 未改。

复用证据与来源（不表示公开分发授权）：

| 能力 | 本仓源码 | 实际来源 SHA |
| --- | --- | --- |
| 唯一 grant / session / namespace / project / RBAC 准入 | `client-workspaces/admin-workspace-access.service.ts` | `aa35ee88becb9654d74cb6902edc426a39be016e`；Foundation 原来源 `224a2d3735ca20579b1fe2603bfb228b07a51c16` |
| Admin 账号状态、表格与详情约定 | `apps/web/app/components/admin-client-directory.tsx` | `a4747f4430efce3dcb7c732886addbd1bf16294d` |
| Admin 业务台账、分页、空态、身份变化处理 | `apps/web/app/admin/plugins/ai-itrade/_components/business-ledger/` | `2233c1ce78b5376acdb928277fcdce76b1496341` |
| 实际只读字段与统一 envelope | 基线 Prisma schema、`common/interceptors/transform.interceptor.ts`、`packages/contracts/src/index.ts` | 本片基线 `d85b6171f76ca3fe2c6b8536acea3ac362a34a3a` |

## 冻结接口与数据语义

基于原全局 `/api` 前缀，三个 GET：

- `/api/admin/plugins/ai-itrade/enterprise-ledger/directory?page=1&pageSize=20`
- `/api/admin/plugins/ai-itrade/enterprise-ledger/enterprises/:enterpriseId`
- `/api/admin/plugins/ai-itrade/enterprise-ledger/enterprises/:enterpriseId/members?page=1&pageSize=20`

返回原统一成功 envelope，目录/成员 data 均 `{items,total,page,pageSize}`，固定20/页；详情 data 为单个企业。未知输入字段/无效 ID/其他分页大小 400；原 session 401、独立权限403、无明确企业grant/停用插件/未知企业404、数据库/审计故障503。响应 `private, no-store`；未增加409写入场景。

企业 DTO：`id/projectId/workspaceId/code/name/workspaceName/synthetic/status/currentMemberCount/canExport/createdAt/updatedAt`。成员 DTO：`memberId/displayName/accountCode/accountStatus/membershipStatus/synthetic/joinedAt/accountCreatedAt/lastLoginAt`。`accountCode=原memberId`，避免 username 内含手机号/邮箱；不返回 username/email/mobile/password/token/role。成员 `synthetic=null`（未核验），企业仅用原 `e.synthetic`，不作政府注册成果推断。`lastLoginAt=null` 明确保留，日期均 ISO。

默认当前有效关联定义为 `m.status='active' AND m.disabled_at IS NULL AND m.removed_at IS NULL AND m.deleted_at IS NULL AND u.deleted_at IS NULL`；原账号 active/disabled/pending 状态均独立呈现。suspended/removed 关联不列为当前有效，不通过账号停用推断成员移除。

目录只查询原 owner `scope` 得出的 Workspace ID；数量为当前授权范围，绝不宣称全项目。目录总数/成员总数与各自分页明细为同 SQL CTE 快照，企业数量子查询与成员列表共用 `currentMembers` 条件；目录锁 e/w，成员列表锁 m/u。详情/成员独立请求的快照可以随合法变动不同，详情 UI 的当前计数显示成员列表实际 `total` 并标明列表快照。

Foundation 适配器只调用原 `run/assertInTransaction/scope` 和原插件 owner：SysUser session 与 `request.user.id` 必须匹配；无 Member 身份转换。新权限固定 `plugin.ai-itrade.enterprise-ledger.view`，原营销/贸易权限不代替。SuperAdmin 仍需显式grant；原 `run` 事务锁、原 Workspace 成员锁与 grant 规则保持。操作前、返回前及成功审计后重检原 session/权限/grant/插件/企业映射，成功 AuditLog 同事务；失败回滚后沿原 AuditLog 记录安全拒绝信息。Entry guard + 继承原 exception filter 适配本卡 guard/DTO 拒绝审计，不扩张原 marketing/trade audit 类型。

`canExport=false` 固定，UI 显示“导出未开放”，没有 export/download 方法或请求。原账号/营销/贸易/审计链接仅接受宿主按独立权限给出的 `href|null`，默认均为空；刷新、切企业、身份/权限变化、401/403/404/503 或合同异常清除旧详情与链接，迟到响应丢弃。

## root 最小接线

1. 在原 runtime module 的 controllers 注册 `EnterpriseLedgerController`；providers 加 `EnterpriseLedgerService`、`EnterpriseLedgerEntryGuard`、`EnterpriseLedgerExceptionFilter`。保留原 Admin guard / PluginEnabledGuard / 全局 TransformInterceptor。
2. 绑定 token `ITRADE_ENTERPRISE_LEDGER_ACCESS`：`new FoundationEnterpriseLedgerAccess(prisma, originalAdminWorkspaceAccess, originalPluginRuntimeAccess)`。参数要求原 owner 的 bound `run/scope/assertInTransaction`；可复用既有 `ITRADE_ADMIN_BUSINESS_ACCESS` 工厂里的 lazy 原 owner 装配方式，保持 config-only 宿主按请求取原能力。不要把 `ITRADE_ADMIN_BUSINESS_ACCESS` 本身绑定过来，它只允许 marketing/trade。
3. root 登记独立最小 `plugin.ai-itrade.enterprise-ledger.view` 权限与当前账号所需原 `admin.workspace.read`；合成测试身份只给必要权限和明确 Workspace grants，不给全企业权限。
4. 宿主 `/admin/plugins/ai-itrade/enterprise-ledger` 继续原 `AdminShell permission={新权限}`。在同一 Client host 内传 `request={useAdmin.request}`、`allowed={can(新权限)}`，`identityKey` 至少由原 `session.user.id + session.csrfToken + 有效权限签名` 派生；原账号重登/权限变化要同步改变 key。
5. `links(selection)` 接收 `{enterpriseId,memberId:null|string}`，返回四个必有字段 `{accountHref,marketingHref,tradeHref,auditHref}`，每个 `string|null`。按目标原权限分别构造准确路径；不存在可信详情路由就传 null，不能伪造账号详情/下载。不要将函数从 Server Component 跨序列化边界传入，在已有 `useAdmin` Client host 内构造。
6. root 独占更新 registry/任务队列、运行正式 `verify:task`，完成真实HTTP/SQL/原生1440/390后再判 CODE_VERIFIED。候选测试不等于负责人接收。

## 校验命令与实际结果

- `pnpm install --frozen-lockfile --ignore-scripts`：通过，805包；独立本地 node_modules，无跨工作区共享，无锁差异。
- `pnpm --filter @aij/api exec prisma generate --schema prisma/schema.prisma`：通过，6.19.3；原 `prisma.config.mjs` 无 dotenv/连接 hook，只生成本 worktree client，未连接数据库。
- `TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/enterprise-ledger/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/enterprise-ledger/enterprise-ledger.test.ts`：11/11通过。
- `node --test apps/web/app/admin/plugins/ai-itrade/_components/enterprise-ledger/enterprise-ledger.test.mjs`：11/11通过。
- `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/enterprise-ledger/tsconfig.json`：通过，strict。
- `pnpm exec tsc -p apps/web/app/admin/plugins/ai-itrade/_components/enterprise-ledger/tsconfig.json`：通过，strict。
- `pnpm exec eslint apps/api/src/plugins/ai-itrade/enterprise-ledger apps/web/app/admin/plugins/ai-itrade/_components/enterprise-ledger --max-warnings=0`：通过。
- `git diff --cached --check`：通过；暂存只含两个允许目录与本记录。

目标覆盖：两企业、实际原 Foundation `scope/run/assert` 方法、无 grant、SuperAdmin显式grant、独立 view 拒绝、Client/混合身份拒绝、撤权/过期/插件停用/映射变化后回滚、成功审计失败、失败审计故障、空/非空/21条第二页、账号停用与成员状态分离、字段白名单、日期/null、真实 service→原 TransformInterceptor/createSuccessEnvelope→JSON→client validator、企业/分页/刷新/关闭/身份改变的迟到响应保护、无下载控制、长ID/XSS及原表格静态渲染。DB/外部 owner 依赖使用测试替身，不能当作真实DB/HTTP验收。

修复后通过的首轮问题：安全 href 正则触发 `no-control-regex`，改用字符码检查后 lint 通过。Git 偶发输出原共享 objects/pack 的 `._pack-*.idx non-monotonic index` AppleDouble 提示；未修改共享 Git 元数据，HEAD/差异/候选提交以实际成功结果为准。

## root 真实成功/拒绝矩阵与 SQL 复算

仅在 root 已核验隔离库串行完成，不复制本 worker 凭据：

| 前置/动作 | 预期 |
| --- | --- |
| 原SysUser有效session、新view+admin.workspace.read、grant A/B | directory只含A/B，详情映射原Workspace，原AuditLog成功 |
| 同身份21条当前有效关联（含停用账号） | members page1=20/page2=1，total=21；停用账号仍列停用，成员有效 |
| 无grant/SuperAdmin无grant/其他项目namespace grant/只有marketing或trade权限 | 目录不扩大；详情无grant404、新view缺失403；无成员泄露 |
| 匿名、Client Token、旧SysUser session/注销重登旧请求 | 401，页面旧内容/链接清除 |
| 成员 suspended/removed/deleted、账号deleted | 数量与明细按同条件排除；账号disabled单独保留 |
| grant撤销、企业停用/映射失效、插件停用、权限撤销 | 下一请求404/403；事务中变化拒绝或被原锁串行化；无成功审计残留 |
| DB/成功审计写失败 | 503，无成功payload/假空页，事务回滚 |
| 1440/390原生页面 | 长ID换行、表格内横滚、目录/分页/详情/真实空/错误/切企业、刷新重登及有权链接；导出未开放 |

成员列表同范围复算 SQL（参数来自服务器解析的 project/enterprise/workspace，禁止使用客户端自报真值）：

```sql
SELECT count(*)::int
FROM public.ai_itrade_enterprise e
JOIN public.client_workspace w ON w.id=e.workspace_id
JOIN public.client_workspace_membership m ON m.workspace_id=w.id
JOIN public.member_user u ON u.id=m.member_id
WHERE e.project_id=$1 AND e.id=$2 AND e.workspace_id=$3 AND e.status='active'
  AND w.kind='organization' AND w.status='active' AND w.deleted_at IS NULL
  AND w.personal_owner_member_id IS NULL
  AND m.status='active' AND m.disabled_at IS NULL AND m.removed_at IS NULL
  AND m.deleted_at IS NULL AND u.deleted_at IS NULL;
```

先通过原 grant scope 得到授权workspace集合，再按相同 e/w 条件复算目录 count；不要绕开原scope自建授权predicate。成员分页复算保持 `ORDER BY m.joined_at,u.id LIMIT 20 OFFSET ...`，在同一受保护事务/一致快照比对 total/明细。根任务仍需登记实测SQL数量与真实HTTP CID/AuditLog证据。

## 未运行/边界与交接

未读取 `.env`、未复制凭据、未写DB/迁移、未启动API/Web、未请求真实账号HTTP、未调用模型、未修改 Foundation/公共 owner/registry/权限/菜单/Shell/env/锁文件。访问地址未实际启动；不存在可宣称已上线的候选页面。没有全库 build 或历史认证回归。

尚待 root：上述公共接线和最小授权；真实SysUser成功/拒绝/SQL复算/同事务审计故障及原生1440/390；正式 `verify:task`、执行队列和集成任务真实ID。大量grant目录会沿原5秒事务逐Workspace重检，需真实规模下观测，不用放松grant或会话校验换性能。独立export与账号合成元数据没有可信合同，维持未开放/未核验。

本候选不提升 B14/批次接收状态。候选提交后 B Writer **STOP**，等待明确修复派工；root 精确接收后再集成。
