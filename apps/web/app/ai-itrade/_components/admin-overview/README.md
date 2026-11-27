# Admin 项目概览组件

## B4 当前候选：865-171

总控宿主接收补充：`visibility: "unresolved"`表示尚无业务数据授权结论，安全隐藏业务数值并显示“业务数据授权待接入”，不宣称所有管理员均只有受限范围。底座链接同时匹配当前后端菜单和权限快照；目标URL由宿主固定白名单选择，不接受组件输入任意URL。新增两项目标覆盖此语义与实际宿主适配，正式门禁共29项。

`[IT-B4/C] 还原项目概览布局并保持真实授权`：新增顶层 `layout?: "full" | "auto"`，省略等同 `auto`，保留原有受限范围视图。`full` 同时展示主环境四卡、业务记录五项、最近操作、数据资源、底座能力和当前账号访问范围/授权企业表；它不改变 `visibility` 或数据授权。

受限时 `model.stats/businessCounts` 仍为空数组，`recentOperations` 仍为 null；完整卡片只使用固定标签与 null，显示“未接入”，传入受保护数值或操作数组不会进入 model/DOM。只有项目 scope 加当前宿主明确的 `visibility: "project"` 才显示已授权业务数据；角色名称及 `layout` 均不构成此授权。加载、错误、上下文不匹配与身份 revision 切换仍清除旧显示与 grant。

完整受限视图允许底座组逐项检查当前 `hostFilteredActions` 和 `onAction`；这只授权入口，不授权业务统计。新增 `base-clients`（客户账号）、`base-dictionaries`（数据字典）、`base-configuration`（系统配置），保留原五项底座入口。其他原本被受限范围拒绝的业务动作仍 disabled；原 `governance/workflow` 继续要求独立 grant。无 grant、缺回调、宿主拒绝、过期上下文均不能激活；只回调固定 id，不发请求或决定 URL。未知 id 丢弃，相同 grant 合并，重复 grant 中的拒绝优先，不接受输入自定义标签。

真实宿主可在下方已有示例添加 `layout="full"`；继续由宿主提供真实服务端菜单/权限过滤后的 grant 与回调。合成 `preview` 仍单独导入，禁止合并到真实页面。13 栏目中仅概览装配，其他 12 项继续 disabled 并有未装配说明。

本批执行信息、精确文件范围、27 项目标测试、严格局部/Web 源码类型检查、定向 lint、1440/390 组件浏览器证据及标准 Web 脚本限制见 [B4_EXECUTION.md](./B4_EXECUTION.md)。`IT-038-A` 由总控登记并正式接收；候选不表示 Linear Done 或 CODE_VERIFIED，出口 OWNER_CHECK_PENDING。

## IT-038/S1 原始交付记录（历史）

候选交付，待总控集成与 OWNER_CHECK_PENDING。仅提供 AIJ AdminShell 内部的项目概览，不包含客户端经营工作台，也不表示其他 12 个业务栏目完成。

## 范围与来源

- Issue `865-123`；Run `run_ea85fb033593`；Writer Task `task_e776c3ad3519`；Dispatch `ctx_b339eee4ddf1`；Terminal `term_a08d48a8-5be3-4a94-9ede-ae21308be2ab`。
- 注册 Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-IT038-S1`；分支 `weiyang86/ITRADE-IT038-S1`。初始干净 `8be9d2450ec45bd29c048f4cecc2b22aa5688d90`，按派工 `git merge --ff-only dea100ccb458b7e9c7d467dc6d9af76e032a048e` 后开始开发；未 fetch/push、未修改 dev。
- 真实前置 I-109 `task_65f3e6d3ecb8` completed；总控后续邮件确认 IT-004 `task_a28f4e97d71e` completed、19 项及真实浏览器双端合成登录 PASS。本候选保持指定起点，未 rebase。
- 冻结版本 `AIIT-IT003-20261127-v1`；读取四原件、manifest、映射及总控 IT-002/IT-003 裁定。Admin 原件 `docs/ai-itrade/baseline/AIJ-Foundation-AI-iTrade-Admin.html` A5760–5795 为实现主体；A5809–5833 为身份和 13 栏目参考；A7/19/626/630/637–640/655–658/662–674/681–682/718/748 为蓝灰 token、白卡、细线、间距、响应及身份布局来源。未迁移原型账号库、授权脚本或浏览器存储。
- `AI-iTrade-Brain.html` 为客户端参考，其八张经营指标卡不属于本卡；附件一 B-04 与附件二注册用户统计口径保留在概览提示中，样例数不作达标证明。
- 已读 `apps/web/AGENTS.md` 和独立安装 Next 16.4.5 bundled `01-app/01-getting-started/{11-css,02-project-structure}.md`。采用私有目录与 CSS Modules，无全局选择器泄漏。

## 文件与 API

`index.ts` 导出 `ITradeAdminOverview`、`buildAdminOverviewModel`、`overviewContextKey` 和本地类型；`preview.ts` 单独导出 `syntheticAdminOverviewFixture`、`syntheticAdminOverviewPreviewModel`、`syntheticAdminOverviewPreviewProps`。组件运行入口不导入 fixture。

```tsx
import { ITradeAdminOverview, overviewContextKey } from "./_components/admin-overview";
import { syntheticAdminOverviewPreviewProps } from "./_components/admin-overview/preview";

// 合成预览：由总控置于现有 AdminShell 内，不需要另开路由。
<ITradeAdminOverview {...syntheticAdminOverviewPreviewProps} />;

// 真实宿主：data 是 ITradeProjectOverview，state 是其 ITradeLoadState。
// contextRevision 为当前身份/请求/授权快照的无秘密版本标识，切换时立即变更。
// display 只能组合当前请求的服务端获准数据；不把 fixture 合入真实数据。
<ITradeAdminOverview
  {...state}
  contextRevision={contextRevision}
  correlationId={correlationId}
  display={state.data ? {
    contextKey: overviewContextKey(state.data, contextRevision),
    provenance: "host",
    visibility: serverAuthorizedVisibility,
    identityDisplay,
    environmentLabel,
    authorizedEnterpriseRows,
    // 无业务服务数据时省略 stats/businessCounts/recentOperations，保持未接入。
    hostFilteredActions,
  } : null}
  onAction={onAuthorizedAction}
/>;
```

| 输入 | 含义与约束 |
| --- | --- |
| `layout` | 可选 `full/auto`，默认 auto。full 仅补齐卡片结构与范围表，受限统计固定 null；不会改 visibility。完整布局的底座入口逐项按宿主 grant/回调启用。 |
| `loading/data/error` | 使用 contracts 的 `ITradeLoadState<ITradeProjectOverview>`。error 优先，loading 次之；两者都不渲染旧 data/display。null data、插件未启用/配置不完整也不渲染受保护内容。 |
| `contextRevision` | 必填。宿主每次身份、权限或请求快照切换时更换，清空旧 display；可使用当前请求关联标识。不是 Token，不放凭据。组件不复制/保存 session 或角色，不负责认证。 |
| `display.contextKey` | 用 `overviewContextKey(data, revision)` 绑定项目、scope kind/id、permissions 快照和插件状态；不匹配即舍弃整个补充显示快照。 |
| `visibility` | 宿主明确给定 `project` 或 `restricted`；缺少有效 display 默认 restricted，workspace 范围始终 restricted。scope.kind 为 project 本身不证明有全局业务统计权限。真实服务尚无此决定时保留受限视图，不能从权限数组长度推断统计或企业。 |
| `provenance` | `host` 或 `synthetic-preview`。后者展示“测试数据预览，不代表真实授权或统计”，每张统计/每个业务计数及企业行均标测试，操作也标测试。 |
| `identityDisplay/environmentLabel` | 纯显示文本，缺失分别显示身份/环境名称未接入。React 文本转义，长名称可换行；不从复制的 role 或演示账号库构建身份。 |
| `stats` | 固定四项：`enabledAccounts/enterpriseSamples/pendingReviews/enabledChannels`。每项非负安全整数或 null；确认 0 显示 0，缺失/负数/NaN/小数显示未接入。渠道确认值按原型展示 `n / 3`，分母是约定渠道数量。 |
| `businessCounts` | 固定五项：`marketingTasks/campaignLeads/tradeDocuments/analysisRuns/channelEvents`，同上 null/0 语义。不替代 ANA-01 经营指标。 |
| `authorizedEnterpriseRows` | 仅宿主已过滤的真实业务企业 `{id,name,view,operate,export}`；null 表示未接入、空数组表示暂无授权企业。Workspace 数量绝不作为企业数量。 |
| `recentOperations` | 宿主过滤并按时间排好序的 `{id,event,actor,occurredAtLabel,status,tone}`，最多展示前 5 条。时间标签由宿主确定时区；null 为未接入、空数组为暂无记录；未自行制造日志。 |
| `hostFilteredActions/onAction` | 宿主先过滤 `{id,disabledReason?}`，组件再按固定 ID 白名单及受限模式过滤、去重。只有获准且有回调、无禁用原因的按钮可用；一次点击只调用一次 `onAction(id)`。不接收 href，不自行路由或访问接口；后端仍需校验授权。 |
| `correlationId` | 可选当前请求关联 ID；错误优先显示 error 自带关联 ID。无旧请求回退、不记录日志。 |

动作白名单：`config/records/audit/industry/governance/rag/enterprises/measurements/base-accounts/base-roles/base-clients/base-dictionaries/base-configuration/base-model-routing/base-files/base-logs/workflow`。默认 auto 受限视图只保留 `governance/workflow`，全局四项统计、五项业务计数、最近操作、资源与底座面板均不输出；full 的受限空卡与底座 grant 规则见上方 B4 说明。13 栏目导航仅当前概览为 active，其余 12 项一直禁用，不调用业务回调。资源快捷入口的回调代表宿主已经装配的真实能力，不代表本卡实现其他业务栏目。

## 实际验证

独立 node_modules 由 `PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm install --frozen-lockfile --ignore-scripts --offline` 安装：Node **24.22.3**，pnpm **10.0.0**，Next **16.4.5**；798 个已有锁定包从缓存复制，无下载、依赖/锁文件修改或共享 node_modules。无凭据复制、DB、服务启动或重型 build。

以下命令均从仓根执行，统一先设置 `export PATH=/opt/homebrew/opt/node@24/bin:$PATH`：

| 命令 | 实际结果 |
| --- | --- |
| `node --test apps/web/app/ai-itrade/_components/admin-overview/admin-overview.test.mjs` | **17/17 PASS**，0 skip；正常/真实 null/确认 0/受限/workspace/空企业与记录/加载/403/503/插件不可用/上下文切换/长名称/转义/预览标记/导航过滤/缺回调/一次回调。实际 React server render 与实际按钮 handler，非字符串成功占位。 |
| `pnpm exec tsc --project apps/web/app/ai-itrade/_components/admin-overview/tsconfig.json` | **PASS**，严格局部类型检查（包括真实 contracts 源码）；无输出和增量文件。首次因未生成 next-env 的 CSS 声明缺失失败，配置显式采用已安装 Next global 类型后复跑通过。 |
| `pnpm exec eslint apps/web/app/ai-itrade/_components/admin-overview --max-warnings=0` | **PASS**，0 warning。 |
| `node scripts/verification/itrade/freeze-check.mjs` | **PASS**，四原件 hash、70 行追踪、11 客户端页面、32 Admin catalog、4 内嵌脚本语法；functionalAcceptance 仍 NOT_RUN。 |
| CSS 检查（并入 17 项目标测试） | 实际 PostCSS 解析通过；确认局部选择器、550px 双栏与统计单列、480px 表格 min-width 与容器 overflow-x:auto。浏览器布局与截图 **未运行**，交总控复验。 |
| `pnpm verify:task IT-038` | **未通过，exit 2**：`Unknown task: IT-038`。证据 `.artifacts/verification/IT-038/run-MwCgbJ`；当前注册表仅 IT-001/002/003，Worker 无 registry 写权限，不能宣称正式门禁已通过。按本次派工交纯组件候选，由总控注册/接收。 |
| `git diff --check` / staged path 检查 | 无空白错误；仅本目录新增文件。 |

Git 命令持续报告共享 objects/pack 中既有 `._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` non-monotonic index 错误；真实对象读取、指定 SHA 快进与检查成功，未清理或修改共享 Git 元数据。

## 影响、人工复验与待接入

- 实际 diff：本目录受控 TSX、CSS Modules、本地 types/model、独立合成 fixture、node:test、局部 typecheck 配置与本交接记录。数据库、接口、宿主路由、AdminShell、contracts、registry、权限来源和日志均无变更。
- Worker 未启动任何访问地址；没有本卡已运行页面、浏览器截图或正式部署的声明。总控应在现有 AIJ AdminShell 下分别装配 preview 与真实 context，不能把两者混合。
- 真实 context 仅项目/插件/scope/接口资料，不包含业务统计、企业档案、操作记录或全局业务可见性决定；这些待服务端与宿主后续接入。缺数值严格 null/未接入，缺全局可见性决定保留受限视图。
- 人工复验：预览确认四项/五项及测试标记；真实视图检查未接入；切至受限确认仅获准企业表；加载/403/503 后不能残留指标、企业或操作；桌面/550/480/375 宽度检查单列与表格局部滚动、长名称和键盘焦点；灰色按钮应有原因，未授权/缺回调不触发操作，已授权入口一次点击一次回调；12 个其他栏目始终不可切换。
- 目标测试是同一 Writer 自查，不冒充独立评审、真实权限联调、UAT、指标达标或负责人接收。总控集成仍需正式门禁、真实浏览器及授权拒绝路径证据；IT-004 完成通知已收到，但本候选本身尚未接收。

**Writer STOP：本目录候选提交后停止写入，交总控精确集成；不改正式队列/Linear/dev，不 fetch/push，不接续其他卡。若复验失败，交回原 Writer。**
