# IT-069-B 候选交接

- 任务原名：IT-B47 经营工作台风险与待办真实汇总。
- 基线：`ebbe54d0adc42e586c21df6a421412682a2dfb0b`，派工确认的已验证 `origin/dev`。
- Writer：Codex，Task `task_e7229fb3f4d2`，Dispatch `ctx_b19d335939a0`，Terminal `term_a471485b-839d-4e12-b013-d7dbd73f9dab`。
- 注册工作区：`/Users/lei/orca/workspaces/aij-itrade/b47-workspace`，分支 `weiyang86/b47-workspace`。开工 HEAD 与基线一致且工作区干净；没有继承其他任务差异。
- 状态：候选目标验证通过，交接后 STOP。正式 `verify:task`、原运行时装配、受保护数据库/原生 HTTP、桌面/手机截图、批次出口均由总控执行，本记录不代表负责人接收。

## 来源与最小差异

全部复用本业务仓基线源码，无 Foundation 原仓写入。已有八项概览没有分析核对项或当前文档分析状态，故补业务专属只读组合适配；原八指标定义、报表快照、生成/计费 owner 未改。

| 原 owner / 路径 | 本次复用 |
| --- | --- |
| `business-overview/business-overview.service.ts` 的 `detailsV2` | 原授权时间窗、服务端总数、最近 20 份文档和最近 20 条线索、原始父子链接 |
| `trade-analysis/trade-analysis.service.ts` 的 `list/detail` | 原保存建议的原文校验、当前版本标识、原 Run 状态、保存分析、源记录授权 |
| `leads/leads.service.ts` 的 `detail` | 当前保存跟进状态及原父/活动/发布绑定；联系人、留言、备注不进入汇总 |
| `business-overview/cohort.ts` 的 `lockCohort` 与原 `ITRADE_BUSINESS_ACCESS` | 返回前在最后一次原 Gate 内重锁所有授权父记录；分派撤销、企业/合成范围变化或最终提交拒绝均拒绝整次返回 |
| `business-overview/api.ts` 与宿主 `SideEffectFence` 的既有合同 | 同一原 SDK、同一会话 fence、401/403 失效处理、旧会话迟到拒绝不影响新身份 |
| 既有业务语言 provider、Cockpit 样式与原记录 opener | 中/英/印尼/泰/越界面；保存内容保持原文；只通过原安全父子链接打开记录 |

新增 `operating-summary.controller.ts`、`operating-summary/{types,operating-summary.service,operating-summary.test,tsconfig}`。前端新增 Cockpit 的 `summary-{types,api,state,panels}` 与目标测试，接续原工作台和旧 OperatingWorkspace 外壳；最近沟通卡说明改为实际授权线索及保存跟进状态，删除“外部渠道未接入”的静态结论，不声称已实时发送消息。

## 口径与边界

- 固定新入口：`GET /client/plugins/ai-itrade/operating-summary?enterpriseId=...&days=7|30|90`。只接收企业选择与时间范围，禁止客户端输入任意项目、成员、权限、合成模式、分页或 asOf。未提供 days 时沿用原概览默认 30 天。
- 服务端生成自己的 `from/to/asOf`，两类原概览明细严格共用该窗口。返回 `readAt` 表示本轮状态读取完成时间；分析/跟进使用读取时保存状态，不能把历史窗口截止解释成冻结历史权限或历史跟进状态。
- 最多载入该窗口内最新 20 份文档及最新 20 条线索；`total` 仍是原概览服务的窗口总数。界面明确展示“载入数 / 窗口总数”、时间窗、截止/读取时间、当前授权企业或本人及明确分派范围；列表只展示前 3 项入口，不冒充全量企业或今日新增。
- 每份文档最多读最近 20 次保存分析，取其中最新的当前版本尝试；最新失败/待处理时不回退到旧成功尝试。只有原 Run 成功、未报解析错误、原 `detail` 返回合法保存建议且带 traceId，才展示该建议中的 `data-gap/logistics-check`。这是保存分析的待人工核对项数量，不是确认风险数量，更不从文档数量推导风险。普通观察、背景、业务价值项不计入。
- 待分析文档：已载入且没有可用当前版本分析的文档；正在 queued/running 的文档单列，无法载入的更早历史单列为未知，均不强算待分析。若已载入历史不足以判断当前版本，显示“历史未载入”。
- 待继续跟进：已载入线索当前保存状态为 `new/contacted`，`qualified/closed` 不计入；同时显示 new/contacted 各自数量。
- 空授权数据是真实 0；任何来源错误、缺少建议、当前版本变化或授权拒绝都不会回退到 0/没有风险。401/403 清空汇总并隐藏工作台的旧指标/最近记录；会话、企业、合成模式、操作权限和窗口变化重建/取消相应私有状态，迟到成功/拒绝均被丢弃。
- 只使用原只读服务和原 cohort 锁，没有新增 SQL、模型调用、schema、migration、密钥、存储或依赖变更。API 读操作仍产生原 owner 的审计；新增路由复用合法的 `trade-document.overview-read` 事件与既有权限，审计路径区分新入口，无需新增通用权限/事件登记。

## 总控唯一装配点

本候选没有修改共享宿主、runtime module 或全局 registry。接收并确认 STOP 后串行装配：

1. 在 `apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts` 导入 `OperatingSummaryController`（`./operating-summary.controller`）并加入 `controllers`，导入 `OperatingSummaryService`（`./operating-summary/operating-summary.service`）并加入 `providers`。构造依赖依次为已有 `BusinessOverviewService`、`TradeAnalysisService`、`LeadsService` 和已有 `ITRADE_BUSINESS_ACCESS`；这些 owner 已在该 runtime 注册，不另建实例、模块或 access 实现。
2. `operating-cockpit/index.tsx` 已导出 `OperatingSummaryApi`、`OperatingSummary` 和 `createOperatingSummaryApi(request, fence, onDenied)`；用宿主原 `clientApi`、同一个 `fence`、同一个 `accessDenied` 创建 memoized adapter。新接口是 `summaryApi.read({ enterpriseId, days, signal })`，没有 asOf 或任意 scope 参数。
3. `PortalWorkspaceApis` 加 `summary: OperatingSummaryApi`（或宿主等价字段），宿主构建 API 集合时传入；dashboard 的 `<OperatingCockpit>` 加 `summaryApi={apis.summary}`。原 `api={apis.overview}` 和原 `onOpenRecord` 保持。旧 `<OperatingWorkspace>` 若被调用，也可接相同 `summaryApi`。
4. 缺少 adapter 时界面会明确显示读取失败/数量未知，不展示假 0；所以完成第 1–3 步后才可称真正运行已接通。

## 验证与实际结果

本工作区 Node `v24.21.0`、pnpm `10.0.0`，使用本工作区既有独立依赖。首次定向 API 类型检查因 Prisma client 尚未生成而报既有导出缺失；执行仓库原安全编译命令 `node scripts/prisma-schema.mjs generate` 后通过。该命令隔离环境、只生成本工作区 client、固定虚拟端口 1、不连接数据库、不加载凭据；没有更改 schema。

以下为候选目标检查，测试中的服务 fixture 只用于方法合同验证，不是实际 HTTP/DB 验收：

```sh
pnpm exec tsc -p apps/api/src/plugins/ai-itrade/operating-summary/tsconfig.json --noEmit
pnpm exec tsc -p apps/web/app/ai-itrade/_components/operating-cockpit/tsconfig.json --noEmit
TS_NODE_PROJECT=apps/api/tsconfig.test.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/operating-summary/operating-summary.test.ts
node --test apps/web/app/ai-itrade/_components/operating-cockpit/summary.test.mjs apps/web/app/ai-itrade/_components/operating-cockpit/locales.test.mjs apps/web/app/ai-itrade/_components/operating-workspace/operating-workspace.test.mjs
B26_PRODUCER_SAMPLES=apps/web/app/ai-itrade/_components/operating-workspace/producer-sample.json node --test apps/web/app/ai-itrade/_components/operating-cockpit/workspace.test.mjs
pnpm exec eslint apps/web/app/ai-itrade/_components/operating-cockpit apps/web/app/ai-itrade/_components/operating-recent apps/web/app/ai-itrade/_components/operating-workspace apps/api/src/plugins/ai-itrade/operating-summary apps/api/src/plugins/ai-itrade/operating-summary.controller.ts --max-warnings=0
git diff --check
```

结果：两项定向类型检查、ESLint、diff 检查通过；API 7 项、前端 24 项、历史真实生产者输入 SSR 2 项通过。历史生产者输入来自已提交 `operating-workspace/producer-sample.json`，没有伪造本次实时生产者证据；本机未存在默认 `.artifacts/itrade-test/B26-producer-samples.json`，因此显式使用此历史样本，只更新本次变化的展示断言，保留八指标、授权/上下文拒绝等原断言。

未运行：正式卡片 `verify:task`、全量 types/build、数据库与原生 HTTP/浏览器。没有启动/停止服务、占用端口、连接任何数据库、复制凭据或共享原 dev 的 node_modules；不声明任何访问地址已由本 Worker 运行。允许范围之外无写入。

## 总控验收与后续依赖

装配后在原受保护隔离库串行验证新 GET 的真实成功、空范围、未登录、禁用插件、跨企业、仅分派、只读、撤销授权及新旧上下文迟到响应路径；校对保存分析核对项来源、当前版本状态和线索 new/contacted/qualified/closed 口径。打开工作台核对窗口/截止时间、原文标题、原始文档/线索入口、20 条载入上限、错误重试及桌面/手机五语布局，再执行正式注册门禁。根宿主/API runtime 装配是本候选进入真实运行的必要下游依赖；账户改名、湖仓行业区块、沟通中心装配、Admin 与 DOCX 均归总控，不在本卡写入范围。

## 总控精确集成验收

候选 `63a8451152f1f4a5df3e27ae873679ff35f3e194` 明确 STOP 后按允许路径精确接收；共享 host/runtime 由 M 串行装配。同一应用输入摘要 `3826abd443024e8939c100e39f41dfd2bd1f9f387ad5bbe156681e4190811a0c` 的完整 API/Web 编译、types、真实 HTTP 与原生桌面/390px 页面已验证。正式 `pnpm verify:task -- IT-069-B` PASS，报告 `.artifacts/verification/IT-069-B/run-HO7RiE/report.json`。根验收/配置写入/数据保留边界详见同目录 m-result.md；CODE_VERIFIED / OWNER_CHECK_PENDING，不代表第三方通过或外部平台交付。
