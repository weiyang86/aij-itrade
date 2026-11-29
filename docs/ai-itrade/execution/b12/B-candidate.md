# IT-B12-B 当前企业八项真实业务处理概览 — 候选交接

- Issue `865-222`；Task `task_2fd22e73ae2c`；Dispatch `ctx_1a4bd5b07fc6`；B11 集成前置 `task_36bc2af87095`。
- 唯一 Writer / 注册工作区：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B12-EIGHT-METRICS`；分支 `weiyang86/ITRADE-B12-EIGHT-METRICS`。
- 起点 `7489ffa4670e1e5c35ab90e1b3e615f859a8fe90`；origin `https://github.com/weiyang86/aij-itrade.git`；初始工作区干净。
- 冻结依据：主业务仓只读 `docs/ai-itrade/execution/b12/CONTRACT.md` C1 B 节；未读取主仓其他活跃差异、凭据或私有配置。
- 状态：局部验证通过的候选，未做正式 `verify:task` 或真实产品验收，不是 Done / DEV_INTEGRATED / OWNER_ACCEPTED；候选 SHA 见交接邮件。

## 复用与精确差异

全部原 owner 来源固定为上述起点：

| 路径 | 本片差异 / 复用 |
| --- | --- |
| API `business-overview/business-overview.service.ts` | 新增 `overviewV2` / `detailsV2`；原 private installed 可接收 v2 所需表集合，默认仍原六项集合；六项读取直接调用原 `readMetric` |
| API `business-overview-extension/{types,metrics}.ts` | 独立 v2 八项类型、追加的两项定义、参数化只读行关系与同源 count/page CTE |
| API `business-overview-extension/business-overview-v2.test.ts` / `tsconfig.json` | 定向 SQL/port/兼容/分页/拒绝测试与局部 strict |
| UI 原 `business-overview/{controller.ts,presentation.tsx}` | 将原状态机和原 AntD/样式视图抽为本业务共用实现；v1/v2 注入各自 schema 与安全打开投影 |
| UI 原 `business-overview/{state.ts,business-overview.tsx,api.ts}` | 原导出合同保留，委托共用实现；原 SDK + SideEffectFence 只读 transport 支持显式 v2 选择 |
| UI `business-overview-extension/**` | 新受控八项 schema/组件/controller/API、合成 fixture/状态测试/真实浏览器组件测试 |
| 本文件 | 候选执行记录与 root 接收合同 |

未修改原 `METRIC_IDS`、v1 types/input/metrics/cohort/recognitions、`questionSnapshotInScope`、question-runtime、BusinessAccess、公共 Controller、host、schema、migration、registry、锁文件或 env；无 Foundation 写入。未新增认证、授权、审计或统计事实账本。

API v1 的方法、返回 wire、原六项时间/去重定义及旧五问的 sourceRecordIds/历史语义不变；v2 的前六项使用原定义对象和原 SQL/原识别 validator。前端复用原 CSS、PageHeading、AntD Alert/Empty、时间格式、错误文案、原 SDK 和原身份 fence；线索状态类型与允许值引用原 leads owner。

## v2 读取与 root 接线合同

原 `BusinessOverviewService` 增加：

```ts
overviewV2(request: ClientRequest, input: unknown): Promise<BusinessOverviewV2>
detailsV2(request: ClientRequest, metricId: string, input: unknown): Promise<BusinessOverviewDetailsV2>
```

constructor/DI token 不变；两方法继续原 `view` gate 与 `trade-document.overview-read` / `trade-document.overview-details` 事件。身份、成员有效性、事务、提交前授权复验与审计仍只有原 Gate 一个 owner。

root 在原两条 GET 路由严格接受单个字符串 `v=2`，验证后剥离 v 再交新方法；不带 v 仍调用旧方法。重复参数/数组、数字、`v=1`、其他版本不得隐式降级。服务自身仍严格接受原 query，直接带 v 调服务会 400，避免静默吞额外参数。服务没有新增 Controller 或未经批准的新路由。

v2 响应和明细显式 `schemaVersion: 2`，顺序是原六项后接 `publication-records`、`lead-records`。原 query 的 enterpriseId、7/30/90 days、最多 24 小时的规范 UTC asOf、page/pageSize 范围完全复用。窗口仍 `[from,to)`，asOf=to，显示时区 Asia/Shanghai；asOf 只固定时间，不固定授权或数据快照。

UI 导出 `BusinessOverviewV2`、`createBusinessOverviewApiV2`、`createBusinessOverviewControllerV2` 及独立 v2 类型（`business-overview-extension/index.ts`）。props 继续受控 api/enterprise/sessionKey/onOpenRecord；root 传原 SDK、同一个 SideEffectFence 和当前身份 key。前端 v2 adapter 始终在原 overview/details GET 添加 `v=2`；不会将旧六项或缺失 schemaVersion 的响应冒充八项。

原六项明细维持原 item 合同；两项新增记录只含 `id, recordId, kind, title, createdAt, href, campaignId, publicationId, status`，无联系人、邮箱、电话、留言、跟进备注、publicSlug、模板正文、Run 或私有字段。publication 的 createdAt 是 published_at 的统一展示别名，timeField 明确指出实际字段。

新增安全深链与受控打开回调：

- publication：`/ai-itrade/campaigns?publicationId=<encoded-id>&recordId=<encoded-parent>`；kind=`publication`。
- lead：`/ai-itrade/campaigns?leadId=<encoded-id>&recordId=<encoded-parent>`；kind=`lead`。
- 新 kind 的 onOpenRecord 回调额外携带已加载行的 campaignId/publicationId，供 root 复用原活动/发布/线索入口；原六项回调字段保持原样。
- 仅已加载行、当前 controller、精确 child+parent 本地链接可回调；拒绝改 ID、额外 query、重复 query、外域、hash、裸活动页。组件不自行导航，也不打开 publicSlug。
- 原宿主接收与目标原业务入口重验由 root 完成；本片没有宣称这些深链现已可在产品中打开。

## 两项 SQL 口径及权限边界

真值只在 `business-overview-extension/metrics.ts::extensionRows`；overview 和 details 直接调用同一关系，不复制 count 谓词。

| 指标 | ID / 时间 | 明确语义 |
| --- | --- | --- |
| publication-records | 原 publication.id / published_at | 首次发布于窗口内，published 与 withdrawn 都保留；撤回时间不改变原发布时间所属窗口；不是当前有效链接数 |
| lead-records | 原 lead.id / created_at | 沿用原 public 提交已落库的去重结果，全部 new/contacted/qualified/closed 跟进状态，含已撤回发布下的线索；不是唯一客户数或成交数 |

每请求先原 `lockCohort`：原当前企业/project/synthetic/active 营销或贸易父记录，以本人或明确分派为窄范围，授权企业角色才可宽范围；保持身份/grants → 父记录按 ID SHARE → 当前成员 Assignment 按父 ID SHARE 锁顺序。分派若在父选择与分派锁之间撤销，整个响应拒绝；提交前成员/会话失效继续交原 Gate 拒绝。没有将 asOf 当旧权限凭证。

新增行额外严格绑定 publication→原 scoped parent 的 id/project/enterprise、原 marketing_task、campaign id/project/enterprise/source_record_id，p.workspace_id=当前 scope.workspaceId；r/p/c synthetic 相同。线索另绑定原 publication id/project/enterprise/workspace/campaign/parent/synthetic。使用锁定 cohort ID 与营销父 kind，不 JOIN Assignment 放大统计，也不按 email 重新去重。

两项 `SELECT DISTINCT`，之后同一个 `WITH visible` statement 完成 count 与 createdAt DESC/id DESC 稳定分页；越过末页仍返回真实 total 和空 items。只统计可见原父下历史记录，不额外要求当前发布者、审核者或当前活动 revision 仍能形成有效公开链接；因此标题始终明确“发布记录数（含已撤回）”。

缺所需关系时概览该项 `null/unavailable/DATA_SOURCE_NOT_INSTALLED`，明细 503；已接数据源且原 cohort 真实为空才 `ready/0`。SQL/存储/授权故障向外失败，未做假 0 或固定数据兜底。

## 验证

Node `v24.21.0` / pnpm `10.0.0`；工作区独立执行 `pnpm install --frozen-lockfile --offline`，未共享其他 worktree node_modules。仅本地 `prisma generate --schema prisma/schema.prisma`（原 prisma.config 不加载 env/不连接）及 `pnpm --filter @aij/ui build` 生成 UI 测试必要的小包 dist；未做 API/Web 重型构建。

最终命令：

```sh
pnpm --filter @aij/api exec env TS_NODE_PROJECT=src/plugins/ai-itrade/business-overview-extension/tsconfig.json node --test -r ts-node/register src/plugins/ai-itrade/business-overview/business-overview.test.ts src/plugins/ai-itrade/business-overview-extension/business-overview-v2.test.ts src/plugins/ai-itrade/question-runtime/overview-snapshot.test.ts
node --test apps/web/app/ai-itrade/_components/business-overview/business-overview.test.mjs apps/web/app/ai-itrade/_components/business-overview-extension/business-overview-v2.test.mjs
node --test apps/web/app/ai-itrade/_components/business-overview/business-overview.browser.test.mjs
node --test apps/web/app/ai-itrade/_components/business-overview-extension/business-overview-v2.browser.test.mjs
pnpm exec tsc -p apps/api/src/plugins/ai-itrade/business-overview-extension/tsconfig.json --noEmit
pnpm exec tsc -p apps/web/app/ai-itrade/_components/business-overview-extension/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/plugins/ai-itrade/business-overview apps/api/src/plugins/ai-itrade/business-overview-extension apps/web/app/ai-itrade/_components/business-overview apps/web/app/ai-itrade/_components/business-overview-extension --max-warnings=0
git diff --cached --check
```

通过：API 24/24（原六项10、v2八项8、原五问快照6）；UI 25/25（原18、v2 7）；v1 浏览器13/13、v2 浏览器15/15；两个局部 strict 与局部 lint 均 exit0。八项覆盖每个 7/30/90 窗口的同源统计/明细、23条跨页遍历复算/末页外、缺表null/已接空0、锁间撤分派与 Gate/提交拒绝、原五问与历史快照。SQL 使用事务 port double 和文本/参数断言，**不是 PostgreSQL 执行或真实并发证明**。

UI 覆盖服务失败、过期范围、null/0、旧schema拒绝、安全新深链、同身份换企业/重新登录清空及迟到成功或拒绝不回灌。浏览器仅独立合成 ReactDOM 组件，非产品页面或真实 HTTP；1440/390 的八卡/长企业/长标题均无横向溢出，Tab/Shift+Tab/Enter 原生交互通过，CSS focus-visible 规则存在。后台 document 没有获得前台焦点，因此可见焦点环未人工观察；不将此项写为已视觉验收。

本地证据（不进 Git）：`.artifacts/business-overview-v2/dist/run-7AemMl/results.json` 及1440/390 PNG；原 v1 `.artifacts/business-overview/dist/run-AbD4wH/results.json`。已打开 v2 1440/390 PNG检查布局；最终若追加同一目标运行，以交接邮件的新 evidence 路径为准。

初次局部失败均已修：UI 未生成原 @aij/ui 的必要 dist（补小包本地生成）；测试把历史 scope 方法误在 Gate callback 外调用（修 test）；HTML“统计口径”文本总次数断言误计定义文本（改 summary 节点）；通用 controller 的 empty 泛型与新增打开 metadata 的联合类型 strict 报错（显式泛型/分支投影修复）。原共享 Git 对象库持续打印 `._pack-*.idx non-monotonic index`，命令正常退出；未删除或改动该对象库。

## 未运行、root 剩余与 STOP

未运行 DB 读写/迁移/seed、真实 API/HTTP、私有服务、模型或付费调用、全量构建/测试、正式 verify:task、正式产品页验收；未启动可访问的产品 URL，无对外部署或 push。未改队列或 registry。

root 接收候选后：

1. 原 Controller 严格 v=2 分流并移除该选择器，默认 v1；复用既有 provider/私有 no-store/入口拒绝审计；接受受控 v2 宿主与新 kind 深链，原目标 API仍重验当前权限。
2. 在原 dev 已保护测试库真实 SQL 复算八项 7/30/90、[from,to) 边界、published/withdrawn 和全部 lead 状态、原 public 去重、页间总数/末页外；增加异企业/project/workspace/错误parent 与 synthetic 拒绝数据。
3. 真实当前本人/分派读取，撤分派/失效成员/旧session后即使旧asOf也拒绝；真实双连接验证锁前撤分派拒绝与锁后撤销等待，确认审计与事务失败不泄露响应。
4. 原产品页真实 1440/390、键盘焦点可见、失效授权清空以及 publication/lead 精确跳转成功/拒绝；不修改旧五问 Prompt/历史快照。
5. 总控独占登记正式 verify:task、执行记录/队列、串行集成与正式验收；候选提交不意味着负责人接收。

本片提交与一次 worker_done 送达后，Writer 明确 **STOP**，不续卡、不再写入；后续修正须新派或回交原 Writer。
