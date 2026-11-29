# IT-B9-C 企业业务处理指标与明细 — C1 / C1.1 候选交接

- Issue：Linear865-200；Task `task_2dd6f6b364e5`；Dispatch `ctx_1a5d1bc89803`；代码前置 `task_514101b43922`。
- 注册工作区：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B9-BUSINESS-OVERVIEW-API`。
- 分支：`weiyang86/ITRADE-B9-BUSINESS-OVERVIEW-API`；起始 SHA `6fcc009168a861767fe5f922a244d3cc8abf7b03`。
- origin：`https://github.com/weiyang86/aij-itrade.git`；Foundation remote 仅只读来源，本卡未访问原仓。
- 只新增本目录；未修改公共 Gate、Controller、Host、路由、registry、schema、迁移、依赖清单或锁文件。
- 状态：目标纯检查通过，候选交回总控；不是 DEV_INTEGRATED / OWNER_ACCEPTED。候选 SHA 以交接邮件为准。

## 复用核对与实现差异

全部来源固定在上述业务 SHA：

| 现有 owner | 本次复用 |
| --- | --- |
| `business-access/{types,business-access.service}.ts` | 原 `BusinessAccessPort`、可信 `BusinessScope`、事务/身份/授权/提交前复验/审计 owner；不另建认证或事务 |
| `marketing-tasks/{business-access.port,marketing-tasks.service}.ts` | 原 DI token、project/enterprise/active/kind 与本人或明确分派谓词 |
| `trade-documents/{dto,trade-documents.service}.ts` | 原企业选择与 `parseDraft`；原 synthetic / active 语义 |
| `marketing-generation/marketing-generation.service.ts` | generation + immutable result-version 绑定与已保存版本定义 |
| `trade-recognition/{model.port,trade-recognition.service}.ts` | 固定原 Agent / Prompt、原 Run 项目/工作区/请求者绑定与 succeeded 状态 |
| `trade-reports/recognition-source.ts` | 直接调用 `projectSuggestion`，复用保存建议的字段、唯一 ID、长度、原文 quote/occurrence/UTF-16 start/end 严格校验 |
| `campaigns/campaigns.service.ts` | 原营销父记录范围、draft 状态、当前版本标题与 synthetic 绑定 |

新增只读指标投影是 AI-iTrade 业务差异；不存在 Admin/Fundation 通用后台重写。服务没有 Prisma/DB 独立实例，没有 `$executeRaw`、模型调用、文件或成本账本副本。

## 冻结接口与总控接线请求

导出 `BusinessOverviewService`，constructor 接收原 `ITRADE_BUSINESS_ACCESS`，方法：

```ts
overview(request: ClientRequest, input: unknown): Promise<BusinessOverview>
details(request: ClientRequest, metricId: string, input: unknown): Promise<BusinessOverviewDetails>
```

总控创建/装配 Controller：

- `GET /client/plugins/ai-itrade/business-overview` → `overview(request, query)`。
- `GET /client/plugins/ai-itrade/business-overview/:metricId` → `details(request, metricId, query)`。
- 复用原私有入口、企业客户端、PluginEnabled Guard 与入口拒绝审计，响应 `private, no-store`。
- 原 Gate 注册 collection 事件 `trade-document.overview-read`、`trade-document.overview-details`，均为 `view`、无 `recordId`；保留原当前 session/member/grant 和提交前复验。
- 无新增业务权限；全项目聚合未实现，所有查询都限定原 Gate 选定企业。
- 根宿主接收本地深链：营销 `/ai-itrade/marketing?recordId=...`；贸易 `/ai-itrade/trade-documents?recordId=...`；活动 `/ai-itrade/campaigns?campaignId=...&recordId=...`。ID 均经过 URL 编码；每次打开记录仍走原权限 owner。

query 严格允许 `enterpriseId`、`days`、`asOf`；明细另允许 `page`、`pageSize`。HTTP query 数值须为规范十进制字符串；默认 days=30、page=1、pageSize=20，上限 page=100000、pageSize=100；days 只允许 7/30/90。

`asOf` 须为 `Date.toISOString()` 同形的 UTC ISO（含三位毫秒），范围 `[serverNow-24h,serverNow]`；非法返回 400。默认 `to=asOf=serverNow`，`from=to-days*24h`，过滤统一 `[from,to)`，展示时区固定 Asia/Shanghai。明细与翻页应传原 overview.asOf；刷新或切窗重新取时间。此参数固定时间区间，不固定数据快照或旧权限。

缺少某指标所需的已安装关系时，概览为 `value:null,status:unavailable,reason:DATA_SOURCE_NOT_INSTALLED`；该指标明细返回 503，避免用空页/0 冒充已安装数据。已安装且可见 cohort 为空才为 ready/0；非缺表的 SQL 错误交原 Gate 安全归一化为 503，不伪装零值。

## 精确 SQL 定义

可执行参数化 SQL 真值在 `metrics.ts::metricRows`、`recognitions.ts::recognitionRows` 与 `cohort.ts::lockCohort`；统计和明细直接调用同一函数，禁止复制另一套谓词。SQL 仅为查询，本 Worker 未执行数据库 SQL。

共同 cohort：原 Gate 事务里，以 `r.project_id=scope.projectId`、`r.enterprise_id=scope.enterpriseId`、`r.status='active'`、`r.synthetic=scope.synthetic`、真实 kind in marketing-task/trade-document 过滤；企业级只在 `role!='user' AND recordVisibility='enterprise'` 时启用，否则 `owner_member_id=memberId OR EXISTS(同项目/企业/记录/成员的原 Assignment)`。父记录按 `r.id` 顺序 `FOR SHARE OF r`；窄范围再锁当前成员相应 Assignment，按 record_id 顺序 `FOR SHARE OF a`。若任何非本人 cohort 父记录已没有锁到的明确分派，整个响应 403；不将旧 cohort 继续返回。成功锁定后的撤权 DELETE 须等待 Gate 提交。锁顺序保持原 owner 的身份/权限→父记录→Assignment。

各查询还重复限定父项目、企业、active、synthetic 与对应真实 kind，只从 cohort 的父 ID 取数；不 JOIN 赋权表。五项 SQL `SELECT DISTINCT` 后用同一 `WITH visible` 同时 count 与取分页，按 createdAt DESC/id DESC 排序。

| metricId | 关系与附加条件 | 时间字段 `[from,to)` | 去重键 / 明细 ID |
| --- | --- | --- | --- |
| marketing-tasks | scoped_record JOIN 原 marketing_task | scoped_record.created_at | recordId / recordId |
| marketing-results | result_version JOIN generation，版本 ai_run_id/prompt 与 generation 一致；g.project/enterprise 与父一致，g.workspace=scope.workspace，g.status=succeeded，g.result_revision>=v.revision；JOIN 原 marketing_task | result_version.created_at | generationId+revision / `generationId:revision` |
| trade-documents | scoped_record JOIN 原 trade_document | scoped_record.created_at | recordId / recordId |
| recognized-documents | recognition JOIN 原 trade_document 和不可变 source version；原 Run 的 id/project/workspace/member/固定 agent 一致且 succeeded；g.workspace=scope.workspace、固定原 prompt、parse_error_code IS NULL、suggestion IS NOT NULL；再严格验证建议与 source draft 类型/原文一致 | recognition.created_at | recordId / 最新符合条件的 recognitionId |
| review-reports | report JOIN 原 trade_document；不限制 format/format_version，实际已安装 v1/v2/v3 全部计入 | report.created_at | reportId / reportId |
| campaign-drafts | campaign JOIN 原 marketing_task、当前 campaign_version；c.project/enterprise 与父一致、c.synthetic=scope.synthetic、c.status=draft | campaign.created_at | campaignId / campaignId |

识别查询先取窗口内原 Run 合格候选，在服务内用原 validator 校验，再按创建时间/ID 选每文档最新合格识别，之后计数、分页；后来的无效建议不会遮住窗口内先前有效记录。不能在严格校验前 LIMIT 或 DISTINCT ON。此项需要读取当前 cohort 窗口内全部候选及保存原文；未做大规模数据性能验收，原 Gate 10 秒超时仍生效，超时安全失败。所有返回 item 都显式只投影 id/recordId/kind/title/createdAt/href，不返回原文、建议、Run 私有信息。

## 验证与未运行项

环境 Node `v24.21.0`、pnpm `10.0.0`。本工作区独立 `pnpm install --frozen-lockfile --offline` 成功，依赖目录非符号链接；仅 `prisma generate --schema apps/api/prisma/schema.prisma` 生成本地客户端，无连接/迁移/seed；没有读取 `.env` 或私有配置。

最终命令均退出 0：

```sh
pnpm --filter @aij/api exec env TS_NODE_PROJECT=src/plugins/ai-itrade/business-overview/tsconfig.json node --test -r ts-node/register src/plugins/ai-itrade/business-overview/business-overview.test.ts
pnpm exec tsc -p apps/api/src/plugins/ai-itrade/business-overview/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/plugins/ai-itrade/business-overview --max-warnings=0
git diff --cached --check
```

目标测试 10/10：规范时间/24h 边界/分页拒绝；六项 SQL 项目企业/kind/synthetic 与 >=from/<to；赋权 EXISTS 与父→分派 SHARE 顺序；本人不要求分派、分派在锁间撤销拒绝、企业级/窄范围；严格识别无效引文/偏移/类型/重复字段与重复 JOIN 行；统计/明细同 SQL 同区间；校验后分页与末页外 total；整项/单项缺表 null 及已装空范围0；Gate 拒绝/提交前撤权/存储失败无结果。

测试使用纯事务 port double、SQL 文本/参数断言与真实原 validator，不代表 PostgreSQL 并发锁或 HTTP 验收。未运行：DB 查询/写入、迁移、seed、真实 HTTP/服务/模型、全量测试/构建、正式 verify:task、页面验收；原队列与 registry 由总控独占。

初次试运行失败已修：预加载误用不存在的 apps/api/node_modules/ts-node 路径（exit1），改用上述 API cwd/模块解析；lint 发现一个未用 type import（exit1），已移除。Git 持续打印原共享对象库 `._pack-*.idx non-monotonic index` 警告，但本卡读写命令退出码正常；未改原 Git 对象或清理文件。

## 总控剩余验收 / STOP

1. 接收候选后统一装配 Controller、Gate collection、导航/Host 深链，登记本卡正式 verify:task。
2. 在原 dev 已保护测试库，真实复算六项 SQL，包括一父多分派、多生成版本、多识别（后无效/前有效）、报告真实格式和 draft 活动；校验 from 包含/to 排除，以及相同 asOf 的概览/每项明细 total。
3. 真实用户本人/明确分派、其他企业/project/synthetic/kind/archived 拒绝；两个 PG 连接验证分派锁前删除安全拒绝、锁后删除等待提交，以及原会话/角色/授权撤销路径。页面只由 root/D 验收。
4. 正式检查/执行记录/队列/本地正式卡片提交与受权 dev 集成由总控完成。本 Worker 不 push，不启动后续卡。

完成本目录候选提交并发送一次 worker_done 后，Writer 明确 STOP，不再写入；后续修复须由总控新派或按原 Writer 回交。
