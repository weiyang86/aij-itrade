# IT-060-C 系统记录优先检索与知识问答优化

- 固定候选标题：`IT-B38-C 系统记录优先检索与知识问答优化`。
- 基线：`f562ee7004d562b8d2a069bd132eda5464d51508`。
- Writer：`/Users/lei/orca/workspaces/aij-itrade/b38-system-knowledge`，分支 `weiyang86/b38-system-knowledge`；Task `task_5f6c9c1d3985`，Dispatch `ctx_f9fa02b26e7e`。
- 根合同：`docs/ai-itrade/execution/BATCH-20261205-B38.md`（原 dev 只读合同）；4 有效小时上限内交候选，不 push。
- 本页所在的本地卡片提交即候选提交，精确 SHA 由 worker_done 回交。状态为候选目标检查通过、等待根装配及真实集成验证；不代表负责人接收。

## 差异与复用

新增 API 目录 `apps/api/src/plugins/ai-itrade/system-knowledge/`：`controller.ts`、`dto.ts`、`service.ts`、`sources.service.ts`、`record-query.ts`、`intent.ts`、`ports.ts`、`prompt.ts`、`types.ts`、`tsconfig.json`、`system-knowledge.test.ts`。

新增 Web 目录 `apps/web/app/ai-itrade/_components/system-knowledge/`：`panel.tsx`、`state.ts`、`api.ts`、`model.ts`、`types.ts`、`styles.module.css`、`index.ts`、`tsconfig.json`、`system-knowledge.test.mjs`。

另仅修改 `knowledge-portal/rag-knowledge-portal.tsx`、`knowledge-portal/types.ts`，提供默认关闭的 `systemKnowledgeEnabled` 文案开关；资料目录、分块入口保留，`unified-knowledge` 未改。没有修改模块、宿主、旧 service、全局 contracts/SDK、registry、锁文件、schema、环境或 pin。

全部原 owner 来源固定于上述业务基线，无 Foundation 新复制或新通用后台。继续使用原 `ClientAuth`、`ITradeBusinessAccessService.run`、客户端 SDK、`SideEffectFence`、原 AuditLog、原知识 owner 及原 FixedAgent/Run/Job/费用真值。`tradeDocumentVisibility`、`marketingTaskVisibility` 直接导入，文件关联元数据约束遵循原 TradeDocumentsService.fileJoin；未另建可见性或身份实现。

## 冻结的 API / DI 合同

路由 `client/plugins/ai-itrade/system-knowledge`：

- `POST /queries` 只接 `{ enterpriseId, query, requestKey }`；ID 1–128 个 `[A-Za-z0-9_-]`，query 非空、最多 500 字符且无 NUL，requestKey 8–128 个相同字符集。拒绝多余、数组及伪造 actor/model/agent/SQL/工具/URL 字段。原浏览器 Origin 检查及原客户端 Gate/audit 生效。
- `GET /runs/:runId?enterpriseId=...` 只读原 Run，不提交新付费请求。业务 Gate 内先按 project/workspace/member/fixed agent 和 enterprise 哈希 key 前缀过滤原 AiAgentRun，再在事务外调用原模型 read；拒绝其他 Run。返回 `systemStatus: not_rechecked`，明确本次没有重新查库。
- 响应 `SystemKnowledgeAnswer`（见 API `types.ts` 与 Web 同名类型）：`systemStatus = records | no_records | incomplete | not_rechecked`、服务器生成的 `answer/citations/coverage`、可选 `general`。每个 citation 有真实 source、标题、摘录、原业务 href、可用的 `savedAt/uploadedAt/operatedAt/revision/file`。模型只投影 text、Run 和状态到 `general`，固定标签为“一般知识，非本系统记录”；模型自报系统引用、文件与时间不生成卡片。

根注册：

1. Controller `SystemKnowledgeController`，构造 `(SystemKnowledgeService, ConfigService)`。
2. Provider `SystemKnowledgeSourcesService`，构造 `("ITRADE_BUSINESS_ACCESS": BusinessAccessPort, "ITRADE_SYSTEM_KNOWLEDGE_OWNERS": SystemKnowledgeOwners)`。
3. `SystemKnowledgeOwners` 必须引用原实例：`files.list`（ClientFilesService）、`campaigns.list/detail/versions`、`leads.list/detail`、`questions.list/detail`（BusinessQuestionsService）、`knowledge.queryUnified`（EnterpriseKnowledgeService）、`knowledgeOwner.listQueryableVersionSources/readAuthorizedVersion/assertQueryAccess`（ITradeKnowledgeOwnerBridge）。精确结构见 `ports.ts`，没有运行 Mock 兜底。
4. `SystemKnowledgeService`，构造 `(SystemKnowledgeSourcesService, "ITRADE_BUSINESS_ACCESS", 可选 "ITRADE_SYSTEM_KNOWLEDGE_MODEL": SystemKnowledgeModel)`。
5. 模型 provider 用原 `ITradeFixedAgentModelService<SystemKnowledgeModelInput>`，specification 使用 `prompt.ts` 导出的 `SYSTEM_KNOWLEDGE_SPECIFICATION`，固定 agent `itrade-system-knowledge-general`、prompt `itrade-system-knowledge-general/v1`、instructions 为导出的确定常量、inputFields 仅 `question`（max 500）。根完成原输入策略、catalog 发布/pin、权限/预算装配；HTTP 不能选择这些配置。

模型提交在所有业务 SQL 事务外；需要额外原 enterprise operate 和 AI.execute，读取继续由原 AI.read owner 校验。原请求 key 派生为 `sk_<scope+enterprise sha256 前32位>_<requestKey sha256>`，同 scope/key 重试交原 owner 防重复，改变问题由原请求 hash 冲突校验。不创建对话/知识/AI/费用/操作账本，不自动另起付费请求。

缺模型、预算/次数限制时保留实际已检索的无匹配事实，并显示一般补充不可用。兼容 `MODEL_REQUEST_LIMIT_REACHED`、`MODEL_BUDGET_EXHAUSTED`、`MODEL_RATE_LIMITED` 等安全码；权限/数据库/原检索故障直接拒绝，不伪装成无记录或转模型掩盖。

## 实际覆盖与边界

| 范围 | 原真值与读取方式 | 边界 |
| --- | --- | --- |
| 贸易文档 | 原可见性谓词；标题、原关联文件名、draft 字符串字段、保存版本；原 FileAsset 真实名称/格式/大小/状态/createdAt | 无附件二进制全文读取；无独立 AI 识别/分析/报告正文扫描 |
| 营销任务 | 原可见性谓词；标题、当前 draft 字符串字段、保存版本 | 无独立 AI 生成文案/方案结果正文扫描 |
| 本人文件 | 原 ClientFilesService.list，真实文件名和上传元数据 | 个人文件库范围；不把未导入附件当已读原文 |
| 活动 | 原 CampaignsService.list/detail/versions，当前草稿及保存版本 | 原父任务权限不变 |
| 线索 | 原 LeadsService.list/detail，留言/联系方式/跟进备注及变化版本 | 原父任务/活动权限不变，历史原 owner 最多 100 条 |
| 业务问答 | 原 BusinessQuestionsService.list/detail，已保存答案 | 原本人命名空间及来源重验，绝不 refresh/重新执行 |
| 知识 | 原 queryUnified 检索本人及有效共享；原 query-only listQueryableVersionSources/readAuthorizedVersion 读取本人当前有效原文与真实版本时间 | 不要求 knowledge.manage，不扫描知识旧版本、失效/撤回资料；本人意图不混入别人共享资料 |

每次响应均列实际选择的 domain 及限制，不称整个数据库已完整覆盖。贸易/营销是服务端原谓词全范围条件查询，最多返回 20 条；综合最多展示 12 条、最近意图 5 条。其他原服务枚举最多 5×20 条，版本同样受界限约束；跨页没有统一快照、超过 100 条、总数变化或原历史上限达到时标为 incomplete，不能据此宣称无记录或调用一般模型。全部 public owner 服务串行在其原短事务中执行，没有并行嵌套 tx。

“刚才我存储的贸易文档是什么文档”按本人原 owner/版本 actor 和真实时间检索；不把整句当标题。最近问题保留明确 `FOB`、合同条件或真实文件名等检索词，词项用 Intl.Segmenter/中英文分离及问句停用词处理，文件名先保护再分词；多词条件匹配完整条件。普通“请介绍FOB是什么”提取 FOB。今天/昨天/前天按北京时间自然日过滤，昨晚按昨天自然日；无明确日界的刚才/最近返回最近匹配记录及准确时间，不捏造“刚上传”的时间窗。

秘密、会话、其他企业、管理员安全审计均未查询。原 AuditLog 只记录原业务访问事件，不把其作为可检索资料。没有新表/迁移/DB/env 变更。

## Web 根接线

导出 `SystemKnowledgePanel` 与 `createSystemKnowledgeApi(clientApi, fence, onDenied)`。props：`{ api, enterprise, sessionKey, permissions: { view, query, operate, aiExecute, aiRead } }`。根使用当前同会话/企业、原权限和原 host fence，权限/身份/企业变化必须更换 sessionKey；新问答作为 `questionView`，完成装配后 `systemKnowledgeEnabled=true`。旧统一资料问答历史由根保留在高级入口。

同会话对话仅内存（最多保留 8 个已结束问题）；切企业/会话卸载即清除。blur/pagehide/隐藏清空私有问题、答案和来源，丢弃晚响应，仅保留同会话不透明原 key/Run 恢复凭据；没有 Run 的不确定请求须重新输入原问题并重试原 key，有 Run 只 GET。GET 自动同步最多 12 次、3–10 秒间隔，之后人工继续同步；无 AI.read 不发 GET。未知状态不允许自动开新 key，所有最终 UI 交付消费原 fence receipt。401/403 清除私有状态；旧会话晚拒绝不能废止新会话。

卡片把上传时间、资料保存时间、归属/操作时间分别标注为北京时间；缺字段不补造。原业务链接为实际现有路由，贸易/营销支持 recordId，活动/线索支持 campaignId/leadId；文件、知识和业务问答打开原业务入口，后两者原页面未提供文档/问题定位参数，因此不承诺直接打开详情。无匹配提供相应原列表入口。合成 fixture 明确显示“合成演练记录”，未作为真实运行证据。

## 验证与失败记录

独立 `pnpm install --frozen-lockfile`，没有共用 node_modules。`pnpm --filter @aij/api prisma:generate` 仅使用原编译脚本的无凭据/端口 1 占位，未加载 env 或连接数据库。轻量 workspace contracts/runtime-contracts/core/SDK 编译仅为本地类型/测试依赖；未执行 API/Web 重型构建。

最终目标命令：

```sh
pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/system-knowledge/system-knowledge.test.ts
pnpm --filter @aij/api exec tsc -p src/plugins/ai-itrade/system-knowledge/tsconfig.json --pretty false
pnpm --filter @aij/web exec tsc -p app/ai-itrade/_components/system-knowledge/tsconfig.json --noEmit --pretty false
pnpm --filter @aij/web exec tsc -p app/ai-itrade/_components/knowledge-portal/tsconfig.json --noEmit --pretty false
pnpm exec eslint apps/api/src/plugins/ai-itrade/system-knowledge apps/web/app/ai-itrade/_components/system-knowledge apps/web/app/ai-itrade/_components/knowledge-portal/rag-knowledge-portal.tsx apps/web/app/ai-itrade/_components/knowledge-portal/types.ts --max-warnings=0
node --test apps/web/app/ai-itrade/_components/system-knowledge/system-knowledge.test.mjs apps/web/app/ai-itrade/_components/knowledge-portal/knowledge-portal.test.mjs apps/web/app/ai-itrade/_components/knowledge-portal/portal-render.test.mjs
git diff --check
```

API 9/9，通过严格输入、最近本人文件/真实元数据、保留最近关键词/文件名、标题/字段/版本参数化 SQL 与原 ACL 条件、七域组合、query-only 知识 owner、实际 actor、无记录/故障/拒绝/incomplete、一般知识固定标签、同 key/Run、企业 key 绑定与模型输出白名单。SQL/owner/模型为定向测试 doubles，不是 DB 或付费验收证据。

Web 与受改 Portal 回归合计 23 通过、0 失败、1 原有条件跳过（需根 actual catalog serializer fixture）；新 Web 9/9。覆盖 SDK/fence、晚拒绝、blur 私有清理与原 key、transport unknown、只读查询权限、同 Run 恢复/异 Run 拒绝、企业切换、真实格式元数据/上传保存分列、一般知识及次数限额指引。范围 API/Web/Portal types 与 lint 通过。

过程中失败均已收敛：首次 API 全范围 tsc 因新工作区 workspace 包尚未编译报缺模块，编译上述轻量依赖后范围 types 通过；Portal 原渲染用例要求保留“分块词项检索”说明，补准确入口文案后通过；Intl 分词改动使旧的“整句词项”测试断言失效，改验每个实际词项均绑定到 SQL 后通过。未隐藏未验项。

## 根接收与真实验收待办

尚未启动本候选 API/Web，没有本卡实际访问地址；固定 HTTP 路由和业务页面链接仅为装配合同。未读取凭据、未操作 DB、未执行付费模型调用、未作重型 build、未 push。正式 registry/verify:task、原 dev 隔离库的真实成功/拒绝与 SQL 执行、HTTP/浏览器回归、catalog/prompt pin、预算与成本验证均归根 IT-060-M。

根装配后最低真实检查：本人最近已保存贸易文档和 PDF 的名字、createdAt 上传记录、保存版本 actor/time 与原列表一致；加入明确文件名/FOB 条件不能返回其他近期文件；跨账号、无权企业、已撤销分派/共享和来源变化拒绝；只读用户可查库但不能绕过 AI.execute/read；空个人记录不调用模型；检索失败/范围不完整不当无记录；一般问题无证据时只在已批准预算内原 Run 调用并明确一般知识，次数拒绝仍保留查库事实；重试、页面切换、blur、晚响应和同 Run GET 不产生第二次自动付费。

Writer 在本地候选提交和 clean 核对后 STOP；根可按精确候选提交接收，随后独占模块/宿主/原模型桥/配置与正式验证，不再等待本 Worker 继续写入。

## 根正式接收与必要装配

候选`2857d2eeb1787686d40ee3358fa6dff80b808561`在STOP/clean后接入。根补原模块/固定模型/host SDK fence和主问答接线，旧统一问答保留为高级历史入口。真实来源核对后新增`SystemKnowledgeOwners.fileProjectId()`，由服务端ConfigService提供FileAsset项目代码；原TradeDocumentsService.fileJoin抽为一套`tradeDocumentFileJoin`供两处复用。BusinessScope的档案ID仍用于业务记录，未混为文件代码或放宽归属。此共享修改由原dev根完成，未扩大Worker边界。

原owner支持100条单页，根将同一100条读取上限改为1×100，避免21条常规列表就永久阻断一般问答。超过100条/原历史上限仍incomplete且不进模型；新增21文件回归与真实全域无匹配查询通过。原七域、权限、同key/Run与错误不冒称无记录保持，最终系统API目标10/10、Web新目标9/9。原B23 catalog样本条件用例仍未提供当年样本，保留条件跳过，不当作新覆盖。

正式`pnpm verify:task IT-060-C`报告`run-dWH4Zi` PASS。真实保存PDF最近查询、准确文件名与上传/保存时间、明确文件名条件、查无个人记录及一般问题原次数拒绝、匿名401/外企403/错误agent Run404通过；RAG 6张最终1440/390截图逐张查看。新一般agent已按原catalog/pin装配，但累计68/68未增加，本批0新付费调用，未验证新的付费模型成功回答。CODE_VERIFIED / OWNER_CHECK_PENDING，当前完整结论以[B38根记录](../BATCH-20261205-B38.md)为准。
