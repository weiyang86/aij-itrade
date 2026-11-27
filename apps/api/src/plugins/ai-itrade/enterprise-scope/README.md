# [IT-005/S1] 企业范围规则和单测

本目录交付供后续 IT-005 / 865-128 消费的纯 TypeScript 企业范围规则。状态为**已完成局部自测的候选，待总控接收与负责人确认**；不代表真实 AIJ 企业映射接入、完整 AT-01 或业务验收通过。

## 派工与起点

| 项 | 实际值 |
| --- | --- |
| Issue / Run | 865-124（S1） / `run_ea85fb033593` |
| Task / Dispatch | `task_bf94222d65f3` / `ctx_26982b1a93d1` |
| Terminal | `term_6c007684-4e6f-44c8-a623-9340aeaa75f6` |
| Worktree | `/Users/lei/orca/workspaces/aij-itrade/ITRADE-IT005-S1` |
| Worktree ID | `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-IT005-S1` |
| Orca instance | `a4f01932-f7e4-4ba9-b952-896c85c4994b`，本机 local，Orca 已创建的独立子工作区 |
| Branch / initial HEAD | `weiyang86/ITRADE-IT005-S1` / `7c91b8625c3cf3d02fb8133ecbae928f5c53198e` |
| 起始检查 | `git status --short --branch` 无继承修改；branch、HEAD、remote 均实读；仅本 Writer，无辅助 Worker |
| origin | fetch/push `https://github.com/weiyang86/aij-itrade.git`，未 fetch/push 或修改 remote |
| foundation | fetch `https://github.com/weiyang86/aij-foundation.git` / push `disabled://aij-foundation-read-only`，未访问或写入 |
| 前置集成 | IT-002 I-109 `task_65f3e6d3ecb8`、IT-004 `task_a28f4e97d71e`，派工确认 completed |

本次以派工明确授权的已验证 dev SHA 为基线。工作区本地 `origin/dev` 缓存为 `8be9d2450ec45bd29c048f4cecc2b22aa5688d90`，没有把该缓存误报为起点或自行切换正式 dev。已读 AGENTS、四份冻结原件及其 manifest / 验收映射、IT-002 candidate/integration 与 IT-004 integration；四原件字节数及 SHA-256 均与 `AIIT-IT003-20261127-v1` manifest 一致。

原型语义证据：客户端 `AI-iTrade-Brain.html:3474` 的 `tradeAccountAccess`、`:4518` 的 `canReadRecord`、`:6848`～`:6995` 的企业切换与操作/导出；后台 `AIJ-Foundation-AI-iTrade-Admin.html:1544` 的 `tradeAccountAccess` 和 `:5694` 的企业范围说明；附件一 B-04 / PLT-02、附件二 AT-01。原型的浏览器账号、admin/allEnterprises 自动全权、非 admin 默认全权、actorId 等同分派和 `companies[0]` 兜底均未搬入。

## 局部输入合同与信任边界

调用 `evaluateEnterpriseScope(facts, selection, now)`，类型见 `types.ts`。调用方从服务器可信来源构造 `ServerVerifiedEnterpriseContext`，客户端仅能提供 `EnterpriseScopeRequest` 中的所求范围。

| 输入 | 来源与约束 |
| --- | --- |
| `facts.projectId` | 服务端实际配置的本项目 ID，不能取请求正文的 projectId |
| `facts.session` | 宿主已经验签、校验本产品/项目会话后的 `subjectId/projectId/role/active/validFrom/expiresAt`；已撤销/失效会话须反映到 active/时间窗或直接在入口拒绝 |
| `facts.membership` | 服务端从真实业务企业成员关系解析出的**唯一当前/归属企业成员**：subjectId、projectId、enterpriseId、active、时间窗；所有角色均要求该事实有效 |
| `facts.enterprises` | 同项目真实企业事实：enterpriseId、projectId、active、时间窗；必须包含当前成员企业及 grant 引用的企业；相同 enterpriseId 即使内容相同也拒绝 |
| `facts.grants` | 服务端真实授权事实：subjectId、projectId、enterpriseId、active、时间窗、独立的 actions；同企业最多一份，不合并重复、不最后一条覆盖、不自动补全；空列表/空 actions 不授予权限 |
| `facts.record`（可选） | 服务端为所求记录加载的 recordId、projectId、enterpriseId、ownerSubjectId / assigneeSubjectIds；分派须有真实明确来源，不能用操作者字段猜测 |
| `selection` | 所求 projectId、enterpriseId、action、可选 recordId；这些标识只是选择，均与服务端事实比较；客户端 role、owner、assignee、enterpriseAccess、allEnterprises 或 workspaceId 等额外字段不参与授权 |
| `now` | 必传非负安全整数，Unix epoch 毫秒；所有事实均使用半开区间 `validFrom <= now < expiresAt`，不读系统时间 |

`admin/operator/user` 是本目录沿用三角色语义的局部值；`view/operate/export` 是局部动作，拒绝原因是局部诊断值。没有新增 AIJ 角色、权限码、共享合同或数据库表。未来服务端适配器必须根据现有 RBAC 与真实业务关系显式归一这些值；未知角色或动作拒绝。

单一 membership 是本卡的保守局部约束，用来明确运营/普通用户的“本企业”，不是新建身份模型。上游若返回多份候选或矛盾成员关系，必须拒绝或在可信服务端消除歧义，不能选择数组第一条；直接传成员数组会被拒绝。管理员当前成员企业和成员本身必须有效，但目标企业可以不同，仍须目标企业显式授权。运营、普通用户的目标必须等于该真实成员企业。

**此函数不能证明输入来源，不能验签或替代认证 Guard。** 把 `req.body`、浏览器角色状态或 Workspace membership 填到 facts 会违反合同；类型断言或 `active: true` 不能使客户端材料成为可信事实。Workspace 与 enterprise 的实际映射在当前宿主尚未提供，本目录不建立或伪造该映射，也不声称已获得真实企业事实。

## 规则与输出

| 角色 | 已授权本企业 | 已授权其他企业 | 未授权企业 | 记录范围 |
| --- | --- | --- | --- | --- |
| 项目管理员 | 按显式动作 | 目标企业有效时按显式动作 | 拒绝 | 可企业级；提供记录请求时仍须服务端绑定记录 ID/项目/企业 |
| 运营人员 | 有效真实成员 + 显式动作 | 拒绝 | 拒绝 | 可本企业级；提供记录请求时同样绑定记录范围 |
| 普通用户 | 有效真实成员 + 显式动作 + 本人/明确分派 | 拒绝 | 拒绝 | 必须逐条提供真实记录；他人、无 owner/assignee、缺记录一律拒绝 |

三个动作完全独立。view 不隐含 operate/export；operate/export 也不隐含 view。本卡普通用户无记录范围的企业级列表、创建、统计、批量导出均不放行；未来如需这些能力须明确定义服务端记录范围，不能将单条 allow 当成全企业数据授权。

所有角色均拒绝无效/停用/过期/尚未生效的会话、成员、当前成员企业、目标企业及目标 grant。未选择的其他企业/授权可以处于停用状态，但不授予任何权限；其结构、项目/主体一致性和唯一性仍严格校验。空/缺范围返回 `SCOPE_REQUIRED`，空授权返回 `ENTERPRISE_NOT_GRANTED`，不回退第一家企业。错项目/主体、未知或伪造企业、未知动作/角色、无效时间窗、稀疏列表、空 ID 和重复矛盾输入均拒绝；不修补坏输入。

若 selection.recordId 或 facts.record 有任一项，另一项必须存在且 ID/项目/企业匹配。普通用户进一步要求 ownerSubjectId 为本人或 assigneeSubjectIds 明确包含本人；重复/空/未知形态的分派列表拒绝。授权与记录归属同时成立才放行，不能互相替代。

- allow 仅返回 `{ allowed: true, scope: { projectId, enterpriseId, action, recordId? } }`，创建独立 scope 对象。
- deny 仅返回 `{ allowed: false, reason }`，无企业名称、授权列表、其他企业 ID、成员或记录数据；由未来宿主将原因映射为可解释提示。
- 函数无导入期启动、I/O、全局可变状态或输入写入。决定仅适用于本次 now 和事实快照；调用方须防止授权撤销/数据变化后的过时决定被复用，业务读写/导出仍须在服务器执行同一范围限制。

## 文件与实际校验

新增四文件均在授权目录内：`types.ts`（局部合同）、`enterprise-scope.ts`（纯规则）、`enterprise-scope.test.ts`（需求矩阵）、本文档。未修改已有 controller/service/guard、共享 contract、registry/队列、schema/migration/seed、manifest 或锁文件。

执行环境：2026-11-27，本子 Worktree，Node **24.22.3**（`/opt/homebrew/opt/node@24/bin`）、pnpm **10.0.0**、ts-node **10.9.2**、TypeScript **5.9.3**、ESLint **9.39.2**。开始时没有 node_modules，执行 `env PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm install --offline --frozen-lockfile --ignore-scripts` 成功，798 包仅本地缓存复制、零下载、不执行生命周期脚本。根 node_modules 为本工作区真实目录而非符号链接；未复制凭据或共享其他工作区 node_modules，manifest/lock 无差异。

在仓根复现（不启动任何服务）：

```sh
env PATH=/opt/homebrew/opt/node@24/bin:$PATH TS_NODE_PROJECT=apps/api/tsconfig.test.json node --test --test-reporter=spec -r ts-node/register apps/api/src/plugins/ai-itrade/enterprise-scope/enterprise-scope.test.ts

env PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec tsc --noEmit --strict --target ES2022 --module commonjs --moduleResolution node --esModuleInterop --skipLibCheck --types node apps/api/src/plugins/ai-itrade/enterprise-scope/types.ts apps/api/src/plugins/ai-itrade/enterprise-scope/enterprise-scope.ts apps/api/src/plugins/ai-itrade/enterprise-scope/enterprise-scope.test.ts

env PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec eslint apps/api/src/plugins/ai-itrade/enterprise-scope --max-warnings=0

git diff --cached --check
```

| 实测项目 | 结果 |
| --- | --- |
| 上列 node:test + ts-node | **291 tests / 291 pass / 0 fail / 0 skipped / 0 todo**，exit 0 |
| 局部 strict tsc（显式三文件，noEmit） | PASS，exit 0，不导入应用或生成 Prisma 客户端 |
| 目录定向 ESLint | PASS，exit 0，0 warnings |
| 四冻结原件 hash/字节核对 | 4/4 MATCH，未改原件 |
| 本卡暂存 diff whitespace | PASS；提交前精确暂存本目录四文件检查 |

测试从需求列出三角色的 owner/assignee/他人/无记录矩阵、8 种动作授权组合、管理员显式获权跨企业与未获权、运营/普通用户跨企业拒绝、伪造 ID/Workspace/客户端身份字段、所有身份/项目绑定、会话/成员/企业/grant 失效及起止边界、重复相同/矛盾事实与倒序、错误形态/空/稀疏输入、记录绑定、深冻结输入不可变、重复调用确定性和拒绝数据最小化。预期 allow/deny 为需求表中的常量，没有复制实现算法作为测试 oracle。

首轮为 289/291：undefined 请求被测试辅助函数的默认参数替换、空对象请求原因断言不一致；已移除辅助函数请求默认值，并将缺企业的解释性提示限于其余选择字段有效的请求。完整复跑得到上列最终结果，首轮失败不反填为通过。全仓 typecheck/build、数据库验收、HTTP/页面/日志及 `verify:task IT-005` **NOT_RUN**：本卡只做局部门禁，正式 verifier 注册/接收由总控负责，未借其他任务门禁冒充本卡通过。

Git 在共享对象库 AppleDouble 文件 `objects/pack/._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` 持续报告 `non-monotonic index`；未删除或修复共享文件。起点/状态/remote 读取与本卡精确 diff 检查可完成；候选提交 SHA 以交接邮件及 `git log -1` 实际回读为准。

## 影响、后续验收与 Writer 交接

数据库、真实接口、页面、已注册权限和运行审计均无变化；没有数据库或服务连接，没有启动/停止进程，没有本卡运行地址。现有总控宿主是否在线不作为本卡证据。未改正式 dev、远端 Issue/PR、Linear、registry/队列，不 push、不发布、不部署。

人工复核步骤：在本目录读取合同和角色表，运行上列命令，检查 node:test 291 项全部通过；检查三文件仅有局部依赖，并确认全提交路径均位于本目录。对照“view-only 普通 owner 导出拒绝、管理员授权 B 允许/C 拒绝、运营已授权 B 仍因成员企业 A 拒绝、空当前企业不选 A”这四组测试核实预期。真实三角色登录/企业切换/拒绝审计仍需后续真实适配器与服务取证。

IT-005 后续 / 865-128 前必须由唯一宿主 Writer 补齐真实 AIJ 会话/RBAC、业务企业成员及状态、企业授权/操作授权、记录 owner/分派来源的可信适配，并重新验证本项目绑定和权限撤销。总控接收本候选后注册正式 verify:task，串行执行适用门禁、更新执行记录与队列；下游依赖引用总控真实集成 Task ID，不能以本候选 Task 代替已接收状态。本目录不声称这部分已实现。

本地候选提交标题逐字为 **[IT-005/S1] 企业范围规则和单测**，只包含上述四文件。提交成功及 HEAD 回读后，**Writer STOP**，交总控精确接收；无后续自行续卡权限。最终候选 SHA 随 worker_done 交接，避免在自身提交内循环填写。
