# B6-A 业务事务门禁候选

正式任务名：**IT-B6-A 邮箱业务路径权限门禁与真实操作范围验收**。
Linear865-179（113 子片段）；Run `run_ea85fb033593`；Task `task_fc9a8da2945a`；Dispatch `ctx_71c0fd8e384d`。事件与邮箱前置按总控消息 `msg_74c592702b9a` 更新。
注册工作区 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B6-BUSINESS-ACCESS`，分支 `weiyang86/ITRADE-B6-BUSINESS-ACCESS`，起点 `e6917136fd272e1f0ce043a5efdb0509a291f923`。

## 复用与范围

本目录是业务适配层。直接复用该起点的 `ClientAuthService.assertSessionInTransaction`、`WorkspaceContextService.assertWritePermissionInTransaction`、`PluginRuntimeAccessService.projectId/assertEnabledInTransaction` 和 124 `evaluateEnterpriseScope`。没有复制原 Foundation，也没有新增认证、会话、角色、归属、分派或审计 owner。

`enterprise-repository.ts` 的全量目录快照受 100 企业/1000 记录窗口限制，且其读取不包含写事务 fence；因此不把该快照作为业务操作前置。新增代码只定向读取当前 project、唯一 MemberHome、home/所选两家 Enterprise、原 Workspace 有效成员、当前 session 时间与所选 ScopedRecord/本人的 Assignment。权限与状态锁仍由原 owner 持有。

仅增加本目录的 service、结构类型、入口导出、目标测试、局部 tsconfig 与本记录。未修改 Guard、路由、权限码登记、schema/migration、registry、队列、环境或锁文件；未连接数据库，未启动 HTTP/页面。独立 worktree 使用 Node 24.22.3、pnpm 10.0.0，离线 frozen 安装；Prisma generate 使用既有无数据库、无环境文件加载的编译脚本。

## 冻结合同与业务调用责任

从 `index.ts` 导出 `ITradeBusinessAccessService`、`BusinessAction`、`BusinessSelection`、`BusinessScope`、`BusinessAccessPort`，完整保留派工的 `run(request, action, selection, operation)` 和 Scope 字段。

- action 对应原权限：view=`workspace.context.read`、operate=`plugin.ai-itrade.enterprise.operate`、export=`plugin.ai-itrade.enterprise.export`。目标企业仍必须存在真实有效 Workspace 成员及对应 grant；admin 没有天然项目全局授权。
- 三角色映射沿用 C1/124：唯一 home 的 `ai-itrade-admin/operator/user` 确定项目业务角色；目标成员角色也必须为这三个已有代码之一。admin 可选择明确授权企业，operator/user 限 home。目标企业同时要求 view；operate/export 互不隐含。
- collection view 对 user 返回 `recordVisibility="own-or-assigned"`。这是条件化的列表 SQL 合同；没有生成假 record，也没有将 124 的拒绝当成企业全记录授权。**B/C 必须在列表 SQL 同时限定 projectId、enterpriseId、kind、active，且 user 只取 `ownerMemberId=scope.memberId OR assignments.some(memberId=scope.memberId)`，不能先读全量再前端筛选。** 管理员/运营 scope 为 `enterprise`，仍限定目标企业。
- 单记录调用必须传真实 ScopedRecord.id；门禁检查 project/enterprise/kind/active 以及 user 的本人/明确分派。B/C 明细与版本只引用这一 id；不得用版本 id、文件 id 或业务自造 owner 代替。
- create 必须 `action="operate"`、`create=true` 且无 recordId，且拥有真实 operate grant。回调必须用 `scope.tx` 建立 ScopedRecord 与业务明细，owner 只用 `scope.memberId`，并返回具有顶层 `id: ScopedRecord.id` 的 DTO。回调后检查真实记录与本人 owner；仅返回假 DTO id 无法成功。
- 所有业务持久化、版本和成功 AuditLog 共享 `scope.tx`；回调不得另开事务、调用其他 Prisma 实例、写外部副作用、直接向 HTTP response 流式写 bytes，或接受 HTTP 自报 event/actor/owner/workspace。返回值（包括渲染 bytes）在 run 成功提交后才能交给 response。DTO 格式校验由 B/C 既有 DTO 层负责。

事件在服务端业务方法内固定。总控冻结的完整白名单为 `marketing-task.list/create/read/update/versions/export` 与 `trade-document.list/create/read/update/versions/download`（斜线表示分别展开的固定后缀）；create→operate，update→operate，export/download→export，其余→view。list 无 recordId；create 无 recordId 且 create=true；其余必须有 recordId。旧 `marketing.*`、`trade.*`、跨 kind 或未列出的事件均拒绝；不能透传客户端字符串。

## 事务、锁与审计

单个 ReadCommitted 事务，maxWait=5000ms、timeout=10000ms。顺序沿用现有 owner：插件生命周期 advisory → Project/Organization 与 Installation 行共享锁 → MemberHome 与按 id 排序的两家 Enterprise 行共享锁 → 按 workspaceId 排序的原 Workspace advisory/成员/角色/grant 锁 → 原 session/member 共享锁 → 业务 ScopedRecord（operate 用 FOR UPDATE；view/export 用 FOR SHARE）与本人 Assignment 共享锁。没有新锁命名或自造认证 SQL。

业务回调后完整重检当前 scope，拒绝角色/可见范围等变化；create 额外读取真实新记录。邮箱路径在原 session owner 持有 MemberUser 共享锁后，定向确认原 `MemberUser.emailVerifiedAt` 非空；不创建 Session auth-method 真值。原会话与邮箱前置在成功审计后再执行一次，覆盖执行过程中的过期/前置变化。状态、归属、分派、成员、role/grant 的行锁持有到业务提交，撤权/停用更新与提交串行；真实 PG 锁等待/撤权并发仍须 root 验证。撤销会话且同时失去企业关联时，使用原 session owner 复核并优先返回 401。

成功事件写原 AuditLog，resourceType=业务 kind，resourceId=所选/创建 ScopedRecord.id，userId=已核验 claims.sub，workspaceId=服务器解析的目标 Workspace。摘要仅包含格式受限 correlationId、enterpriseId、projectId；不存正文、凭据、邮件、JWT、sessionId、原始异常或客户端 actor。审计使用固定逻辑 path `/api/client/plugins/ai-itrade/business`，它不是新增或已运行的路由。失败在事务回滚后写同一 AuditLog 的安全状态码摘要；任一成功/失败审计故障均拒绝返回成功/bytes。

匿名/失效会话为 401；未验证邮箱、合法格式的伪造/无权企业或记录统一 `403 Enterprise access denied`；selection 格式/事件动作不匹配为 400；运行 owner/项目/插件缺失、数据库或审计故障为 503。B/C 合法 DTO/版本冲突的 400/409/422 保留，其他未知运行错误收敛为安全 503。

## root 最小装配建议

root 独占运行模块、路由、权限登记与 schema。使用工厂绑定 `ITRADE_BUSINESS_ACCESS`，避免 config-only host 因提前构造邮箱认证 owner 而要求未配置的 secrets。原运行模块已采用 `ModuleRef.get(..., { strict:false })` 查找按能力条件加载的身份模块，可沿用：

```ts
{
  provide: "ITRADE_BUSINESS_ACCESS",
  inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
  useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) =>
    new ITradeBusinessAccessService(prisma, {
      assertSessionInTransaction: (tx, claims) =>
        modules.get(ClientAuthService, { strict: false }).assertSessionInTransaction(tx, claims),
    }, {
      assertWritePermissionInTransaction: (tx, member, workspace, permission) =>
        modules.get(WorkspaceContextService, { strict: false })
          .assertWritePermissionInTransaction(tx, member, workspace, permission),
    }, plugins),
}
```

B/C 通过 `@Inject("ITRADE_BUSINESS_ACCESS")` 注入结构接口 `BusinessAccessPort`。入口继续原 ClientAuthGuard/配置保护；本目录不提供新 Guard、probe 路由或第二个会话实现。

## 候选验证与交接

本地命令（仓库根目录，先 `export PATH=/opt/homebrew/opt/node@24/bin:$PATH`）：

```sh
pnpm install --offline --frozen-lockfile
pnpm --filter @aij/api prisma:generate
TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/business-access/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/business-access/business-access.test.ts
pnpm exec tsc -p apps/api/src/plugins/ai-itrade/business-access/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/plugins/ai-itrade/business-access --max-warnings=0
git diff --check
```

最终候选结果（2026-11-28）：离线 frozen 安装与编译用 Prisma generate 通过；**目标测试 99/99 通过、0 fail/skip；局部 strict 与 lint 均 exit 0**。测试使用显式事务替身：两企业/三角色/三动作、user 集合过滤合同/本人/分派、伪造 project/企业/记录/kind、session/member/role/grant 失效与回调后重检、自建记录真实 owner、审计回滚与 bytes 不外泄、事件白名单/伪造 actor、邮箱验证非空及执行/审计后重检、锁查询形状与唯一事务。**这些通过只算目标测试，不是实际 PG、邮箱登录、HTTP、列表 SQL、生成文档或真实导出验收。** 初次测试入口路径错误、初次只读 facts.record 赋值 strict 错误、事件改名时测试权限常量误替换造成的失败均已修复，并按以上最终命令全部重跑通过；无遗留目标失败。

`verify:task` 没有本片段注册项，且 Worker 不得写 registry/队列或生成跨目录验收产物；由 root 接收后注册并运行正式门禁。root 后续必须用 B/C 实际接口执行真实 PG/HTTP 成功与拒绝矩阵，尤其 user 列表 SQL、撤权/停用并发与最终写提交、成功/失败审计故障、实际导出字节。人工验收沿邮箱真实会话登录 → A/B 三角色 → 创建/详情/更新/版本 → 导出成功/拒绝；不能用 allowed 规则返回或假 probe 替代。

本候选不改 Linear 父 112/113 或原 blockedBy，不宣称完整 113 通过。该目录本地候选提交仅供 root 精确接收；正式 registry/队列/真实验证、dev 集成及远端操作由 root 处理，批次出口仍为 OWNER_CHECK_PENDING。交接后 Writer A **STOP**，不继续写入；下游使用 root 接收后的真实集成 Task ID，不能以本候选 Task 冒充集成完成。Git 读取提示原仓既有 AppleDouble `._pack-*.idx` non-monotonic 警告，未修改原仓 `.git` 或其他目录以消除提示。
