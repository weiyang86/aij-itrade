# 865-128 / IT-005 企业上下文 domain 候选

本目录提供 C1.1 的两个实际纯函数入口，状态为局部验证后的候选，**不表示 865-128 真实数据库、HTTP、工作台或完整 AT-01 验收完成**。本 Writer 仅写本目录；没有接数据库、启动服务、写正式 dev、push、Linear、registry、正式队列或共享 contracts。

## 派工与基线

| 项目 | 实读值 |
| --- | --- |
| Issue / Run | 865-128 / `run_ea85fb033593` |
| Task / Dispatch | `task_2dd9885e4e52` / `ctx_943ab63e6ce6` |
| Terminal | `term_97db4f4e-cf0d-403e-9d52-5ba06d6e9871` |
| Worktree | `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B3-ENTERPRISE` |
| Worktree ID | `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B3-ENTERPRISE` |
| Branch | `weiyang86/ITRADE-B3-ENTERPRISE` |
| Initial HEAD / authorized verified dev | `924a78d16852847f8299ebbeaa18f2b7398326ad` |
| 起始状态 | 无继承修改；唯一 Writer，无 helper/subagent |
| origin fetch/push | `https://github.com/weiyang86/aij-itrade.git` |
| foundation fetch / push | `https://github.com/weiyang86/aij-foundation.git` / `disabled://aij-foundation-read-only`；未访问原 Foundation |
| 时限 | 用户批准 B3 至 2026-11-28 00:00 Asia/Shanghai；本 Worker ≤2 有效工程小时 |

已读仓根 AGENTS、四份冻结材料的相关角色/企业/记录语义、两附件、manifest、验收映射、B2 记录及已集成 enterprise-scope 的实现与交接。四原件 SHA-256 / 字节数均与 `AIIT-IT003-20261127-v1` manifest 匹配（4/4 MATCH），没有改冻结原件。相关原型位置为客户端 `tradeAccountAccess`、`canReadRecord`、`activeEnterprise` 以及后台企业范围说明；本次使用冻结 C1 的可信会员映射与显式授权规则，没有搬入浏览器原型的自动全权和首企业兜底。

**C1.1 合同确认**：总控答复 `msg_b4e7f18c5721` 批准 `snapshot.enterprises[]` 增加必填 `workspaceName:string`，由总控 repository 从真实 `ClientWorkspace.name` 读取；`host.currentScope.name` 使用该名称。公共 JSON 输出合同保持 C1。总控另以 `msg_cdf97065ed5d` 确认其 repository 已按 C1.1 对接；这只是集成接点信息，不是本 Worker 的数据库验证证据。

## 导出与可信输入接点

从 `enterprise-context.ts` 导入：

```ts
resolveEnterpriseDirectory(snapshot, now, correlationId)
resolveEnterpriseContext(snapshot, enterpriseId, now, correlationId)
```

局部 `EnterpriseSnapshot` 和 JSON 输出类型见 `types.ts`；共享 `ITradeHostContext` 通过 `@aij/contracts` 复用。`tsconfig.json` 只服务本目录严格测试，将现有宿主类型映射到其源码，避免为局部测试构建共享包；生产 API 使用正常包导入。本目录没有另建身份、角色、成员或授权存储。

| 输入 | 总控必须提供的来源 |
| --- | --- |
| `project` / `identity` | 本产品实际项目与真实 Cookie 会话会员；不取客户端自报 project/subject |
| `session` | 每请求重读的真实 session/member 状态和 Unix 毫秒时间窗 |
| `homeEnterpriseId` | 业务 MemberHome 唯一归属；不从所选 target 或第一条会员推断 |
| `enterprises` | 同项目业务企业到真实 Workspace 的唯一显式映射、真实 Workspace 名、当前状态 |
| `memberships` | 本次 identity 在所映射 Workspace 的真实会员/Role.code/有效权限；须重读状态，不从 home 存储授权 |
| `records` | 同项目记录与真实 owner/明确分派；仅业务元数据，不是 Foundation 审计或模型账本 |
| `enterpriseId` | 客户端唯一可提供的选择，不携带 role/workspace/project/owner 授权 |
| `now` / `correlationId` | 服务端 Unix 毫秒安全整数 / 请求关联 ID 或 null；函数不读系统时间 |

纯函数不能验签、验证数据库读取来源或证明一个被伪造但结构合法的 snapshot 可信。总控须先通过真实 `ClientAuthGuard`、每请求 session/member 核验、配置可用及 `PluginEnabledGuard`，再调用端口；返回的 `plugin.configured/enabled/installation` 表示该受保护宿主前置已成立。不能将公开请求正文传作 snapshot，也不能缓存旧决定后用于新请求。

## 决策与错误行为

- 整份快照重新检查运行时形态、非稀疏列表、有效会话及半开时间窗 `validFrom <= now < expiresAt`。跨项目、其他主体会员、未知角色、未知企业引用、Workspace 不匹配、重复或矛盾企业 ID/code/Workspace/会员/记录 ID 均拒绝；不合并、不用第一条覆盖、不修复输入。权限和分派数组重复也拒绝。
- 业务角色精确读取 **home 会员** `Role.code`：`ai-itrade-admin → admin`、`ai-itrade-operator → operator`、`ai-itrade-user → user`。目标会员同样必须是已知真实角色；管理员跨企时 summary 仍为 home 业务角色，host 的 `currentScope.role` 则保留目标 Workspace 的真实 roleCode。
- 已配置 home 必须是唯一、有效业务企业且有本人有效真实会员，否则整份 403；home 为 null 时目录为空、`homeEnterpriseId:null`，上下文选择一律 403。有效 home 缺 read 时不列入目录；管理员仍可访问另一个显式获 read 的目标，不能从管理员角色推导权限。
- 管理员仅列出自己在目标 Workspace 有有效会员及显式 read 的企业；运营/普通用户仅列 home。`view` 只来自 `workspace.context.read`，`operate/export` 只来自 C1 冻结的两条精确权限码；通配符、项目管理权限、角色或其他动作不推导。两条写/导出码在此只是映射，本目录没有注册或实现写入/导出。
- 普通用户可以读取授权企业元数据，即使无记录；这项 C1 元数据入口不伪造 record，也不将三角色 policy 改成全企记录授权。**每条实际记录**均交给 `../enterprise-scope/evaluateEnterpriseScope` 用 view 动作校验。user 仅本人/明确分派；管理员/运营也要求记录项目和所选企业一致。停用记录不输出。
- record `access` 优先 `own`，其次 `assigned`，其余获准记录为 `enterprise`。输出仅白名单 JSON 字段；不输出 owner、assignee、会员、未授权企业/记录、额外 adapter 字段。所有输出对象和数组与输入分离，allow/deny 都不修改输入。
- `host.currentScope` 使用目标真实 Workspace ID/名称/roleCode/permissions；`host.permissions` 保留目标真实权限，导航仅 `overview / 工作区概览 / /ai-itrade`。不会把企业 ID 作为 Workspace，或把企业名称当成 Workspace 名称。

本目录抛 Nest 标准异常：缺失/非字符串/空白选择为 400；无权选择、无效/过期/撤权/矛盾快照为 403，错误只含通用文本，不附输入或其他数据。匿名 401、插件停用 404、配置/DB 503、响应包装及私有异常过滤由总控路由/Guard/repository 装配。本目录不捕获数据库错误，也没有网络、Prisma、fetch、I/O 或导入期副作用。

在向 124 policy 适配时，会员/企业/grant 的 active 来自本次实时快照；其时间窗使用本次 session 窗口。C1 没有独立会员/grant 过期字段，因此这些不是额外持久授权或可复用的授权期限，repository 必须每请求重新解析有效状态与权限。

## 实际验证

执行环境为本 Worktree、Node **24.22.3**（`/opt/homebrew/opt/node@24/bin`）、pnpm **10.0.0**。起始无 node_modules；实际执行 `env PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm install --offline --frozen-lockfile --ignore-scripts` 成功，798 包来自本机缓存，零下载、不运行生命周期脚本。根 `node_modules` 是本工作区真实目录，未复制凭据、未共享其他 Worktree 安装目录，manifest / lock 未修改。

仓根实际执行：

```sh
env PATH=/opt/homebrew/opt/node@24/bin:$PATH TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/enterprise-context/tsconfig.json node --test --test-reporter=dot -r ts-node/register apps/api/src/plugins/ai-itrade/enterprise-context/enterprise-context.test.ts

env PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec tsc -p apps/api/src/plugins/ai-itrade/enterprise-context/tsconfig.json --noEmit

env PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec eslint apps/api/src/plugins/ai-itrade/enterprise-context --max-warnings=0

git diff --cached --check
```

| 实测项 | 结果 |
| --- | --- |
| 最终目标 node:test | **173 tests / 173 pass**，dot reporter 173 个通过点，exit 0 |
| 局部 strict TypeScript（实现/类型/目标测试及真实导入） | PASS，exit 0 |
| 本目录 ESLint | PASS，exit 0，0 warnings |
| 冻结材料 hash/字节核对 | 4/4 MATCH |
| 精确暂存 whitespace / scope 检查 | PASS，exit 0；仅本目录 5 个新增文件 |

目标测试覆盖三角色、8 种动作权限组合、home 实际会员、管理员显式跨企、运营/普通本企、空目录/缺选择、user 无记录元数据、owner/明确分派/他人私有记录、synthetic/sourceRef、异常快照/过期/跨项目/映射冲突、伪造选择、权限撤销/角色降级/home 切换的新 snapshot、账号/项目切换旧输入、错误和成功输出不泄漏、深冻结不修改及输出引用隔离。预期授权结果是需求中的固定案例，没有以实现函数生成测试 oracle。

首轮 `-r ./apps/api/node_modules/ts-node/register` 因本次安装将 ts-node 放在根目录而 MODULE_NOT_FOUND；改为正常 `-r ts-node/register`。随后严格编译发现测试 fixture 的 `satisfies` 把 active 推断为 true 字面量，已将 fixture 返回类型明确为局部输入的可变测试类型。修复后先 172/172 PASS，再补角色降级/home 切换场景、改为包类型导入与局部配置，最终 173/173 PASS。首轮失败没有反填通过。

全仓 typecheck/build、正式 `verify:task`、DB/迁移/seed、真实 HTTP、页面与审计验证均 **NOT_RUN by this Worker**；按派工由总控独占装配和验收。本目录没有运行地址，未启动/停止任何服务或访问现有服务。

Git 共享对象库既有 AppleDouble `objects/pack/._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` 读取时报告 `non-monotonic index`；本 Writer 未清理共享对象库。状态、HEAD、remote 已实读，候选提交结果以交接 SHA 回读为准。

## 交付与 STOP

实际 diff 仅本目录：局部 `types.ts`、两个入口的 `enterprise-context.ts`、目标测试、局部测试 `tsconfig.json`、本文档。数据库/公开接口/页面/权限注册/运行日志没有本 Worker 的变更；唯一授权效果是 domain 对可信快照作确定性读取决策。

总控接收后从 `enterprise-context.ts` 导入两个入口，将其 C1.1 repository 每请求输出送入函数；共享输出类型可作结构兼容检查。依赖已接收 124 范围规则，不重复开发；后续必须串行执行真实三角色登录、企业切换、撤权、禁用与错误码/审计验证，并完成正式 verifier/记录/队列。人工复核可先运行上列局部命令，再确认所有提交路径仅本目录，核查“admin 获权 B 可见、operator/user 获权 B 仍拒绝、user 只返回 own/assigned、home=null 不选第一家”四组。

本地候选提交标题逐字为 **[IT-005/验收] 接入 AIJ 企业成员关系并验收工作台企业范围**。候选不表示标题中的整卡真实验收已完成；仅按派工保留原名。候选 SHA 在 worker_done 交接，不在自身提交中循环自引用。精确提交、回读 SHA 后 **Writer STOP**，停止本目录写入，等待总控正式接收；不 push、不自动续卡。
