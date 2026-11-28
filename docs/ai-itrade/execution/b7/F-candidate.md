# IT-B7-F Foundation显式Admin企业范围复用

候选状态：**离线目标逻辑完成，非 CODE_VERIFIED；局部 strict 未通过，等待 root 串行补原共享依赖。** 未开放 Admin 入口，不表示185、G或父卡 Done。候选提交 SHA 由最终 worker_done 回传，本文不自引用。

## 身份与边界

- Run `run_ea85fb033593`；Task `task_22073e34f87c`；Dispatch `ctx_db25342156ca`；正式卡865-185。
- Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B7-ADMIN-ACCESS`，instance `4e030419-412f-47b9-97dc-d042721ea1e6`，local；分支 `weiyang86/ITRADE-B7-ADMIN-ACCESS`。
- 实际起点 `b2d50738f35d35699ebe098712c7d9f2dd7f8374`，初始干净；origin 是业务仓，foundation push 为 disabled。未 fetch/push、切分支、改远端、改 Linear/registry/正式队列/dev。
- 已读 AGENTS.md、`RUN.md` 的B7段和 `b7/D-audit.md`；本子树没有 `BATCH-20261128-B7.md`，按派工使用 RUN/B7。全部早期 Writer 已按派工 STOP。
- 本卡只新增允许路径，无已存在共享文件修改。独立 offline 安装 downloaded0；没有共享 node_modules、复制 .env/凭据、读取源仓工作区文件、使用源仓环境/运行资源。

## 固定来源与精确 diff

原仓 `/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation` 只读；所有来源均通过 `git show 224a2d3735ca20579b1fe2603bfb228b07a51c16:<path>` 读取。以下三个原路径在业务起点均不存在，本卡逐字节迁入，没有重写原 owner：

| 新文件 | 固定源字节 SHA256 | 复用内容 |
| --- | --- | --- |
| `apps/api/src/client-workspaces/admin-workspace-access.service.ts` | `cbe65573cdd475bc17cd76093f75cade0d8b12446d3e885d84d561227d7f1136` | 原 scope/run/assertInTransaction；原 Admin 会话、RBAC、namespace/project、organization 与显式 grant AND；原 advisory/行锁和事务后会话检查 |
| `apps/api/src/audit-log/audit-project-context.ts` | `d34d68a728ad21bbe35d94f3667b954e4507e54b2eb15c021a8b9ede3f48b11c` | 原可信部署项目解析，与插件安装独立 |
| `scripts/workspace-admin-policy.cjs` | `10c86f2a3c5a0bc9427ee28a8740353e5186baf88ec59c0ae40738ed3ee53de8` | 原功能码常量与静态定义；没有登记、seed或创建授权 |

新增业务目录 `apps/api/src/plugins/ai-itrade/admin-access/` 只有 `admin-business-access.service.ts`、`types.ts`、`index.ts`、`tsconfig.json`、`admin-business-access.test.ts`。另新增本文；没有模块、controller、UI、schema、迁移、权限登记、锁文件或环境修改。

来源许可按同 SHA 的 `SOURCE_NOTICE.md` 保留：仅负责人控制下本机私有开发验证；`PENDING_OWNER_DECISION`、公开分发 `NOT_AUTHORIZED`，不推定 MIT。迁入三文件的原始注释完整保留；本报告为本卡定向来源记录，不改全局 SOURCE_PROVENANCE。

## 冻结调用合同与实际行为

`admin-access/index.ts` 导出类 `ITradeAdminBusinessAccess`，保持 G 的 run/directory 签名：

```ts
run<T>(request: AdminRequest,
  selection: { enterpriseId: string; permission: string; action: string; recordId?: string },
  operation: (scope: {
    tx: Prisma.TransactionClient; projectId: string; workspaceId: string; enterpriseId: string;
    actorSysUserId: string; correlationId: string;
  }) => Promise<T>): Promise<T>
directory(request: AdminRequest, permission: string): Promise<{
  projectId: string; enterprises: { id: string; name: string; synthetic: boolean }[];
}>
```

只允许 `plugin.ai-itrade.marketing.ledger.view` / `plugin.ai-itrade.trade.ledger.view`。action 常量是 `directory/list/detail/version/audit-read`；directory 仅由独立 directory 方法产生，run 接受 list（禁止 recordId）或 detail/version/audit-read（必须 recordId）。拒绝 write/export、任意功能码以及 workspace/owner/role 等额外 selection 字段。请求身份必须是匹配的 AdminRequest.user + adminSession，不接受 ClientMember 或客户端角色。

run 直接使用原 `AdminWorkspaceAccessService.run(claims, null, false, callback, [ledgerPermission])` 启动原受保护事务。null 只允许进入授权事务，不产生企业业务范围；回调先以原 owner 返回的可信 projectId 锁定现有有效 ITradeEnterprise，再以它的真实 workspaceId 调用原 `assertInTransaction`，检查显式 grant 后才调用业务 operation。全局管理员不豁免 grant。业务回调前、回调后、成功审计后都调用原授权 owner，并核对插件 enabled、企业有效状态/映射；保留原 run 最后的时钟会话复检，不另建 session/RBAC/grant owner。

directory 在同一个原 run/RBAC 事务内，用原 `scope(actor, project)` 查询有效显式 grants，仅选对应 workspaceId 的当前有效业务企业，再逐企业走同一个原 assertInTransaction。成功审计后再检；没有 grant 返回空目录，即使 SuperAdmin 也不会列 all。目录与 list 共用原 scope/原授权/同一 enterprise 映射来源。

recordId 的读取先按可信 projectId/enterpriseId/功能码对应 kind/active 查原 `ai_itrade_scoped_record`，FOR SHARE；同企业内成员所属记录可用于只读投影，无需把 SysUser 映射为成员。原 ownerMemberId、分派、数据和文件 owner 均不改变。回调只得到冻结可信 scope，必须用 scope.tx 并以 projectId/enterpriseId 限定每个查询，返回 G 审定的安全 DTO。端口没有输出正文白名单的替代实现；G 仍负责字段投影/关联版本与审计资源的 SQL 边界。**该端口不提供写入、导出、文件下载或流式响应授权；事务提交前不能发送响应/下载/执行外部副作用。**

## AuditLog 合同与前置失败缺口

复用原 `audit_log`，没有新表或审计真值。模块固定 `ai-itrade-admin`，动作 `ledger.directory/list/detail/version/audit-read`；无法验证 selection 的失败为 `ledger.rejected`。method GET，安全固定路径 `/api/admin/plugins/ai-itrade/ledgers`，resourceType 仅 marketing-task/trade-document/admin-business，resourceId 仅已校验 recordId。userId 使用原 SysUser claims.sub；成功摘要只有 CID、固定 permission、可信 projectId 和选择 enterpriseId，不保存名称、正文、快照、密钥、原始异常/URL/请求体/Token/IP/UA。缺失/非法 CID 生成服务端 UUID。

成功审计在原授权事务内；INSERT 失败拒绝503，原 run 回滚，不交付结果。事务失败后才通过原 Prisma AuditLog 追加安全 failed 事件，并调用现有 `markFailureAudited` 防止现有失败链重复；失败审计自身失败同样503。直接进入本适配方法的401/400及授权失败已覆盖。

**尚未覆盖：JWT/Origin/权限 Guard、DTO Pipe 在调用本方法之前抛出的401/403/400。** 当前 JwtAuthGuard 及 iTrade 客户端异常过滤器不等于 Admin ledger 前置审计装配，不能宣称这些失败已留审计。root/G须把服务器固定路由 descriptor 接到原审计/异常链：只记录安全 ledger动作/功能码/CID，未认证 userId 留空；认证成功但DTO失败才使用原 request.user.id，不能从 body/query补 actor。只在 failed 行真实落库后标记 failureAudited，已由本适配记录的失败不得双记；审计不可用仍须拒绝且不得输出业务数据。此装配与逐CID唯一性真实验证属于 root，不在本候选范围。G的审计读取还需按项目/企业/record关联及白名单投影，不能直接开放全局 audit_log 查询。

## Root 必须串行补的精确共享片段

以下全部来自同一固定 SHA，不复制整文件/未来体系，尤其不引入部门、个人空间选择流程或授权管理UI：

1. `apps/api/src/auth/auth.service.ts:70–81` 的原 `assertSessionInTransaction(tx,claims)`。业务基线已有原 private session；新方法先 await this.session，再锁 admin_auth_session，AND namespace/transport/revoked/issuedAt/expiresAt，并用 PG clock_timestamp 最后复检。不能改成一次 authenticate 或把 JS 时钟替代原事务后检查。
2. `apps/api/src/client-workspaces/workspace-context.service.ts:2,12–24`：ConfigService import/构造注入和原 `assertCurrentProjectInTransaction`。按可信 projectId-environment + environment，JOIN active project/organization 并 FOR SHARE OF p,o；不要整文件覆盖业务仓已验证的 ClientMember 锁/安全修复，更不要迁入源仓 personalPermissions 等后续功能。
3. `apps/api/prisma/schema.prisma:350–352` 的 ClientWorkspace.kind/personalOwnerMemberId/personalOwner，`:238` MemberUser.personalWorkspace；保持原 `ClientWorkspacePersonalOwner` 关系名和唯一键。只为原 owner 的 organization 资格依赖，不开启个人租户功能。
4. 同 schema `:491–507` 原 AdminWorkspaceGrant 完整模型；反向关系按源 `:88 SysUser.workspaceGrants`、`:365 ClientWorkspace.adminGrants`、`:651 ProjectProfile.adminWorkspaceGrants`，不新造授权 owner。root补schema/迁移后生成当前仓 Prisma。
5. 原 `scripts/workspace-admin-policy.d.cts` **全部4行**，本卡允许路径没有此文件，故未迁入：

```ts
export const WORKSPACE_ADMIN_READ: "admin.workspace.read";
export const WORKSPACE_ADMIN_MANAGE: "admin.workspace.manage";
export const WORKSPACE_ADMIN_GRANT_MANAGE: "admin.workspace.grant.manage";
export const WORKSPACE_ADMIN_DEFINITIONS: readonly Readonly<{code:string;name:string;action:string;path:string}>[];
```

6. 原 `apps/api/src/client-workspaces/admin-workspace-access.module.ts:1–8` 提供组合模式：AuthModule、RbacModule、原 AdminWorkspaceAccessService/WorkspaceContextService/AuditProjectContext，导出原 access。root按业务宿主最小装配，不用另造 owner；避免重复构造已有上下文单例。业务适配构造参数是 `(prisma: Pick<PrismaService,"auditLog">, access: Pick<AdminWorkspaceAccessService,"run"|"scope"|"assertInTransaction">, plugins: Pick<PluginRuntimeAccessService,"assertEnabledInTransaction">)`，用原模块 providers 的工厂注入。沿用 config-only宿主 lazy 规则，不能无条件引入 AuthModule 迫使未开启身份的宿主加载凭据。
7. 功能 RBAC 需原 `admin.workspace.read` AND 对应上述 ledger.view。常量迁入不代表权限已登记/账号已授权，root只登记这两项业务只读码及必要原 read 码。原 admin.workspace.manage/grant.manage 常量存在不表示本卡请求开放写权限或grant管理UI；所有 grant 仅由原 owner/负责人明确配置，不按邮箱/SuperAdmin推断回填。

## 最小 SQL 建议（仅交 root，未执行）

先经 root 的测试库目标保护，定向提取原 `20261121010000_client_workspace_selection/migration.sql:1–12`，以及 `20261121020000_workspace_departments/migration.sql:16–27`；前者不复制 active_workspace_id/session选择段，后者不复制 department 表/成员列。下面是这两段的最小合并建议，保持原约束/默认行为：

```sql
ALTER TABLE public.client_workspace
  ADD COLUMN kind TEXT NOT NULL DEFAULT 'organization',
  ADD COLUMN personal_owner_member_id TEXT;
CREATE UNIQUE INDEX client_workspace_personal_owner_key ON public.client_workspace(personal_owner_member_id);
ALTER TABLE public.client_workspace
  ADD CONSTRAINT client_workspace_personal_owner_fkey FOREIGN KEY (personal_owner_member_id)
    REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT client_workspace_kind_owner_check CHECK (
    (kind = 'organization' AND personal_owner_member_id IS NULL) OR
    (kind = 'personal' AND personal_owner_member_id IS NOT NULL AND created_by_member_id = personal_owner_member_id)
  );
CREATE TABLE public.admin_workspace_grant (
 id TEXT PRIMARY KEY, namespace TEXT NOT NULL, project_id TEXT NOT NULL, sys_user_id TEXT NOT NULL,
 workspace_id TEXT NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active',
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP(3) NOT NULL, deleted_at TIMESTAMP(3),
 CONSTRAINT admin_workspace_grant_mode_check CHECK(mode IN ('read','manage')),
 CONSTRAINT admin_workspace_grant_status_check CHECK(status IN ('active','suspended')),
 CONSTRAINT admin_workspace_grant_scope_key UNIQUE(namespace,project_id,sys_user_id,workspace_id),
 CONSTRAINT admin_workspace_grant_project_fk FOREIGN KEY(project_id) REFERENCES public.project_profile(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT admin_workspace_grant_user_fk FOREIGN KEY(sys_user_id) REFERENCES public.sys_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT admin_workspace_grant_workspace_fk FOREIGN KEY(workspace_id) REFERENCES public.client_workspace(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
```

已有 Workspace 保留ID与资源，仅原设计默认 organization；不创建租户、迁成员、回填Admin grant或映射企业。业务现有 ITradeEnterprise 的 project/workspace FK及 `(projectId,workspaceId)` 唯一键继续唯一映射；没有映射的企业必须拒绝，不能建虚拟workspace兜底。本候选没有任何DB写入、迁移执行或运行中日志影响。

## 实际验证与证据等级

Node `24.21.0` / pnpm `10.0.0` / Prisma `6.19.3`。命令在本注册工作区执行：

| 命令 | 实际结果 |
| --- | --- |
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | PASS，6.3秒，802包，downloaded0，独立目录，manifest/lock无变化 |
| `pnpm --filter @aij/api exec prisma generate --schema prisma/schema.prisma` | PASS；只生成当前业务基线 client，原 prisma.config.mjs 显式禁 dotenv，无迁移/seed/connection hook；没有加载环境文件/连库。此基线schema没有AdminWorkspaceGrant，生成不补模型 |
| `TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/admin-access/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/admin-access/admin-business-access.test.ts` | PASS，39/39，0 fail/skip/cancel；transpile-only 执行真实适配与原 owner 逻辑，非完整类型通过 |
| `pnpm exec eslint apps/api/src/client-workspaces/admin-workspace-access.service.ts apps/api/src/audit-log/audit-project-context.ts scripts/workspace-admin-policy.cjs apps/api/src/plugins/ai-itrade/admin-access --max-warnings=0` | PASS |
| `node --check scripts/workspace-admin-policy.cjs` | PASS |
| `pnpm --filter @aij/api exec tsc -p src/plugins/ai-itrade/admin-access/tsconfig.json --noEmit` | **FAIL，8项原共享依赖/推断错误，见下**；没有 any/伪模型/ts-ignore 强行消错 |
| 固定源与迁入三文件字节比较 | PASS，三项 BYTE_IDENTICAL，上表hash |
| `git diff --check` / `git diff --cached --check` / 精确新增范围检查 | PASS，仅9个允许的新文件；正式 verify:task 未登记/未运行，留 root 串行负责 |

最终 strict 的8项：原 owner `:4` 缺 workspace-admin-policy.d.cts；`:17` 缺 Prisma.AdminWorkspaceGrantWhereInput；`:23,:30` 缺 AuthService.assertSessionInTransaction（2处）；`:30` 缺 WorkspaceContextService.assertCurrentProjectInTransaction；`:39` 缺 tx.adminWorkspaceGrant；业务适配 `:95` 同缺 delegate，`:98` 因缺 delegate 导致 grant 回调参数无法推断。测试代码自身的可修正错误已修，当前不使用 ambient fake grant/model 或 any 伪装通过。

目标测试运行真实 Foundation AdminWorkspaceAccessService.scope/run/assertInTransaction、ManagementAccessService、PermissionsService、AuditProjectContext、PluginRuntimeAccessService 与业务适配；DB delegates/事务快照、缺失的会话事务方法与项目事务方法是显式端口替身。覆盖目录/list同源、无grant的SuperAdmin、read/manage区别、真实RBAC解析、grant撤销/删除/错误mode/project/namespace/actor、organization资格、无效企业、旧会话/账号/时钟/tokenVersion、跨企业/功能记录、非本人ClientMember记录只读、注入/写/导出拒绝、同事务后置撤权、成功及失败审计故障/安全元数据。测试中的状态突变证明后置重检逻辑，不证明真实PG锁竞争或原会话实现已迁入。

首次目标命令误用 `./apps/api/node_modules/ts-node/register`（仓库是hoisted linker）导致 MODULE_NOT_FOUND，改成 `-r ts-node/register` 后实际运行通过。首轮lint发现测试局部未使用变量，已修后通过；这些不是产品运行失败。Git持续报继承的AppleDouble `._pack-*.idx non-monotonic index`，Git操作仍成功，未修改共享.git。

**NOT_RUN**：DB/迁移/DML/真实锁等待、HTTP/Guard/DTO链、浏览器/页面、模型/供应商、凭据读取、服务启动、完整类型/build、正式verify:task。没有新运行URL或截图。共享依赖补齐后 root 须重跑strict/lint/目标测试并执行正式门禁；离线通过不可替代真实成功/拒绝验收。

## 接收与人工验收

root在 Writer STOP 后精确接收：补上述原共享方法/模型/声明/最小SQL，生成类型及原模块工厂；再登记两个业务只读码，准备两个已有真实Workspace映射的合成企业和明确Admin grant，不开放管理授权UI。完成Admin前置审计链后再交G接入口，G只按本端口读取两类台账并收敛字段投影。

最小真实矩阵：读grant+相应ledger.view目录/list/detail/version/audit-read成功，原SysUser/CID唯一安全审计；无grant SuperAdmin空目录且选择404；错误项目/企业/record/kind拒绝；旧会话/账号停用401；撤read或业务RBAC403；撤/suspend grant或停用workspace/enterprise下一请求无目录范围且不可选；等待中撤权按原admin/workspace锁串行，已提交撤权后旧会话不能读取。原成功audit INSERT故障必须503/回滚/无业务输出；前置匿名/DTO拒绝也须原审计链逐CID真实可见。只读端口不得授导出/写入/原文件下载，G不得按全局管理员绕过目录来源。

实质实现与离线复核于北京时间 `2026-11-28 13:55` 收束，早于14:50候选截止；余下仅本文与精确差异核对、本地候选提交和交回。

**STOP / released**：候选交接后本Writer不继续写共享代码，不接G，不push/部署/改dev或队列；185与完整台账Done仅由总控实际装配、正式门禁和负责人验收决定。
