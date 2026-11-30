# IT-B13-C 贸易资讯与有来源问答闭环

Linear865-228；唯一 Writer 本 Worker；Run `run_ea85fb033593`；Task `task_605ec36eed48` / Dispatch `ctx_c69bd6be524a`；注册 worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B13-TRADE-NEWS`，分支 `weiyang86/ITRADE-B13-TRADE-NEWS`，起始已验证业务 SHA `2063b08e8d94d5f7b36f7a348b16bbc299962be5`。代码前置 `task_ae5bfa9b62fd` CODE_VERIFIED；B12 OWNER_CHECK_PENDING 保持。候选 SHA 以最终交接消息/Git 回读为准。

## 范围与来源

只新增 API `apps/api/src/plugins/ai-itrade/trade-news/**`、UI `apps/web/app/ai-itrade/_components/trade-news/**` 及本记录。API 为 `types.ts`、`owner.port.ts`、严格 DTO、白名单 projection、Service、Controller、目标测试、局部 tsconfig 和未执行 `proposal.sql`；UI 为精确类型、原 SDK/fence adapter、状态控制器、Panel、局部 CSS、目标测试和局部 tsconfig。

定向核对本基线原 enterprise-knowledge DTO/Controller/owner/types/Service、enterprise-knowledge-runtime types/三阶段 Service、原 ClientRequest/ClientAuth Guard、entry audit/filter、UI knowledge model/source checksum/citation/SideEffectFence，及 B11/M3 和 B12 交接。只读原业务仓 B13 C1，来源原型 `docs/ai-itrade/baseline/AI-iTrade-Brain.html` 的 `tradeNews`/`tradeNewsView` 区域。遵守 `apps/web/AGENTS.md`，独立安装后按 hoisted 实际解析读取 `node_modules/next/dist/docs/01-app/03-api-reference/01-directives/use-client.md`；组件继续由已有 Client host 传函数端口，不跨 RSC 序列化函数。

复用现有 ClientAuth、ITradePrivateGuard/ITradeEnterpriseClientGuard/PluginEnabledGuard、Origin 检查、异常过滤与标准 success envelope 宿主、原知识类型/验证/source checksum/纯文本 CitationDetails、AntD、ClientApi、单一 SideEffectFence。未另建身份、权限、会话、队列、模型网关、成本或审计真值。原型 `forex` 未迁入；按本片正式合同固定 `newspaper`（读报样例）、`industry`（行业动态样例）、`policy`（政策资料样例）。没有政府 URL、实时采集或法规/行情真实性宣称。保留业务仓原来源/许可规则，本卡不新增公开分发授权。

## HTTP 与 owner 精确接线

base `/client/plugins/ai-itrade/trade-news`，全部原 envelope/no-store/nosniff，无下载头；Controller 不在本片登记到公共 Module/route。

| 方法 | 路径与输入 | 输出 |
| --- | --- | --- |
| GET | `sources?enterpriseId&category?&page&pageSize` | `KnowledgePage<TradeNewsSource>` |
| POST | `questions`，仅 `{enterpriseId,sourceDocumentId,sourceRevision,question,idempotencyKey}` | `TradeNewsQuestion` |
| GET | `questions?enterpriseId&page&pageSize` | `KnowledgePage<TradeNewsSummary>` |
| GET | `questions/:id?enterpriseId` | `TradeNewsQuestion` |
| GET | `questions/:id/source?enterpriseId` | `{source,original:KnowledgeSource}` |
| GET | `questions/:id/export?enterpriseId` | `TradeNewsExport` JSON 数据 |

sources 的 category 按 C1 可省略；UI 三入口始终显式传 category。页缺省1/20，上限10000/100；仅 URL 页字段转换，不把布尔/数组/指数等强制转数字。所有 DTO 拒绝额外键、null、自定义 prototype、伪造身份/归属/正文/答案/类别日期。原知识 CUID 20–32 小写字母数字，不假定 UUID；revision 为真正 JSON 正整数；问题最多500 UTF-16单位/2000 UTF-8 bytes且拒绝 NUL/空白，幂等键严格原128边界。POST 先原浏览器 Origin 检查，业务输入先原始键白名单再 transform/validate。

root 必需注册 `ITRADE_TRADE_NEWS_OWNER`（字符串同名），类型见 `trade-news/owner.port.ts`。Service 注入缺失或缺任一方法时构造即抛 `ITRADE_TRADE_NEWS_OWNER_NOT_CONFIGURED`，不提供默认允许/内存成功实现。

`TradeNewsOwnerContext = {request: ClientRequest, claims: immutable ClientClaims, enterpriseId, visibility:'own', correlationId?}`。Service 校验原 request 的 member/claims，委派后再次核对会话字段；context 不使用客户端 workspace/project/member，也不自建 Gate。**每个 owner 方法内部必须走原 BusinessAccess + 原知识权限 + 可信成员/企业映射，真实会话/当前权限/作者/原资料与版本/保留期均每次重验**。

| owner 方法 | 额外参数 | Promise 结果 |
| --- | --- | --- |
| `listSources` | `{category?:TradeNewsCategory,page,pageSize}` | `KnowledgePage<TradeNewsSource>` |
| `submit` | `{sourceDocumentId,sourceRevision,question,idempotencyKey}` | `TradeNewsQuestion` |
| `listQuestions` | `{page,pageSize}` | `KnowledgePage<TradeNewsSummary>` |
| `readQuestion` | `id` | `TradeNewsQuestion` |
| `source` | `id` | `TradeNewsOriginal` |
| `exportQuestion` | `id` | `TradeNewsExport` |

`TradeNewsSource = {sourceDocumentId,sourceRevision,category,sampleDate:'YYYY-MM-DD',documentCode,title,updatedAt:ISO毫秒Z,synthetic:true}`，全部从服务端登记和原版本解析。`TradeNewsQuestion = {source,query,question:原KnowledgeRuntimeQuestion}`，Summary 的 question 仅 `id/status/createdAt/updatedAt`。Original 包裹原 `KnowledgeSource`（必须含该 questionId、CURRENT、精确位置与原 SHA-256）。Export 是 `{format:'ai-itrade-trade-news/v1',enterpriseId,exportedAt,source,questionId,question:string,status,answer,citations,createdAt}`；不返回原文/费用/provider payload，不创建导出账本。

Service 的输出白名单不会带回任意 owner 原始字段；检查 source/revision/query 绑定、单源引用、时间/状态/位置，原文另核 SHA-256。pending/failed 的原证据可展示但不充作答案；answered 必须有非空答案和本源证据，refused 为资料不足且不带答案/引用。runtime 只投影 runId/status/promptVersion/traceId/errorCode，不根据 Run succeeded 虚构已接受答案。

root 已通过 Orca 告知其原 owner/runtime 增加 `submitSelectedQuestion` / `submitSelected`；本片只调用上述新端口，由 root 做 `question -> query`、`sourceDocumentId -> documentId`、`sourceRevision -> revision` 适配。须准确单源保存版本，三阶段 submit→原运行→提交前重新授权；模型等待不能在 Gate 事务内，GET 不能创建缺失 Run。原 query/idempotency/source版本指纹同源复用，同 key 换来源/版本/文本409。列表只能列当前可访问且准确版本来源；历史先本人范围，过期/源删除停用/版本变化/成员或查询权限撤销均拒绝 read/source/export，list 先过滤再分页。

Controller entry metadata 新 kind `trade-news`，事件 `trade-news.sources`、`question-submit`、`question-list`、`question-read`、`source`、`export`，action 分别 view/operate/export。**root 必须先扩展原固定 Gate/entry-audit 词汇与原权限映射，再装 Controller/Service 和真实 owner provider**。本片未修改共享类型/原 Gate；当前不装路由是明确装配边界。

## UI 与生命周期

导出 `TradeNewsPanel`、`createTradeNewsApi` 和精确 types。props 为 `api`、可信 `enterprise:{id,name,synthetic}|null`、`sessionKey`、`memberId`、`permissions:{view,operate,export}`，可选 `onExport` 仅交原 host 下载 sink。adapter 使用原 ClientApi Cookie/CSRF/CID/envelope 和同一个 SideEffectFence，不读取凭据、不造第二会话。root 必须在原客户端宿主创建端口，不能从 Server Component 传函数。

界面接续原型三入口→目录/样例日期/编号/版本→问题/原排队运行失败→答复与引用→本人七天历史→原文位置/授权 JSON。空/加载/只读/资料不足/失败/过期有明确状态。所有内容纯文本，引用复用原 CitationDetails；不 localStorage，不生成 fixture 成功。来源/历史分页为20。普通表单按钮 Enter、Ctrl/⌘+Enter 提问、来源 select 键盘、原 AntD Modal Escape/焦点语义，CSS 在800px以下为单列，覆盖390布局意图，桌面两列覆盖1440意图。

身份/sessionKey/memberId/企业/权限变化 key 立即换空 store，api 或导出 sink 变化也换 store并中止旧请求；请求有 AbortSignal+epoch保护，旧成功/旧403不显示，不保存、不下载。原 fence 对迟到成功/拒绝再次拒绝，export 严格校验并保留原响应对象 identity，`onExport` 必须 `existingFence.deliver(data,sink)` 后才能 Blob。没有 sink 时导出按钮禁用。未知503保留输入且同内容复用幂等键；409清旧结果/来源/历史、保留问题，必须重新加载并明确选择来源；401/403清全部私人数据和输入；404/410清失效结果/来源/历史。页面隐藏/卸载清空、取消。修正了 StrictMode dispose→start 后旧启动异步尾部可能发起 history 的竞态，并加入目标回归。

## SQL、数据库与 owner 归属

`trade-news/proposal.sql` **仅建议，未执行**。优先复用原 `AiKnowledgeQuestion.application_context` 保存服务端业务关联/准确单源版本/归属和幂等 namespace，原 row 保留 question/answer/query/Run/清理真值。可选独立 source metadata registry 的 SQL 只存原 source version FK、category/sampleDate、可信 actor/project/enterprise/workspace/record owner，不复制正文/答案/运行。root 自行审查是否需要新表、不可变保护、迁移和原隔离目标；本片没有 SQL 连接/迁移/seed/reset/真实配置读取。原知识文档/不可变版本、7天清理、AiCenter Job/Run/Trace/Budget、AuditLog owner 不变。只验收本人资料，不预先开放共享来源。

## 实际验证与失败记录

Node24.22.3、pnpm10.0.0。依赖是本 worktree `pnpm install --offline --frozen-lockfile --ignore-scripts`，未共享 node_modules，锁文件无改动。`node scripts/prisma-schema.mjs generate` 仅本地客户端编译，原脚本剥离环境/禁止加载.env、只设127.0.0.1:1编译占位地址，无 DB 连接。为 SSR 目标只构建原 `@aij/contracts`、`@aij/sdk`（ignored dist），无全库 build。

- `TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/trade-news/trade-news.test.ts`：**8/8 PASS**，严格边界/额外键、缺真实 owner、六方法委派、会话变化、原403/404/409/410传播、输出白名单/错源/假答案/哈希拒绝、原 Guard/Origin/no-store/entry metadata。
- `node --test apps/web/app/ai-itrade/_components/trade-news/trade-news.test.mjs`：**11/11 PASS**，六端点真实 adapter形状、旧身份成功/拒绝、pending/refused/失败、单版本、幂等未知重试、409、404/403/410清空、迟到source/export、StrictMode启动、SHA/位置、原一次性导出receipt、只读/无身份和纯文本SSR。
- `node node_modules/typescript/bin/tsc -p apps/api/src/plugins/ai-itrade/trade-news/tsconfig.json --noEmit`：**PASS（strict，含本目录目标测试及实际引用源码）**。
- `node node_modules/typescript/bin/tsc -p apps/web/app/ai-itrade/_components/trade-news/tsconfig.json --noEmit`：**PASS（strict）**。
- `node node_modules/eslint/bin/eslint.js apps/api/src/plugins/ai-itrade/trade-news apps/web/app/ai-itrade/_components/trade-news --max-warnings=0`：**PASS**。
- `git diff --check`：**PASS**；最终暂存差异检查和本地提交由交接回读。

上述均为**端口替身/目标测试与 SSR，不是原 Gate/owner、数据库、HTTP、真实模型或浏览器联调通过**。最初局部API类型因未生成独立 Prisma Client 失败，按原无数据库编译脚本生成后通过；最初API测试只读数组赋值编译失败，修正测试构造；最初UI目标缺原SDK dist、首次单独SDK构建缺contracts dist，按依赖顺序只构建两包后通过。没有修改共享源码来掩盖失败。Git 每次读取报告现有原库 `._pack-*.idx` non-monotonic index 警告，status/HEAD/差异仍可读；本片未动原 `.git`/pack 文件。

## 未测、总控后继与 STOP

本片未启动访问地址，未做 DB/真实 HTTP/真实模型/付费请求、正式 `verify:task` 登记、完整宿主类型/受保护 Module 启动或1440/390原生截图/键盘事件验收。公共 schema/迁移、Gate权限词汇、entry-audit、Module/公共路由菜单、原 owner/runtime/model、registry/队列、锁/env/凭据、原 Foundation 均未写；未更改 Linear，不push。

root 后继：审查/装配上述端口与精确单源原owner/注册源；原 view/operate/export+知识query权限 AND 映射、本人资料 author/企业映射；标准 envelope/原审计成功拒绝与回滚；原 export 权限和原7天保留；匿名/跨用户企业/伪造归属/成员失效/撤权停用/源删除版本变化/幂等/CID；刷新重登/历史/原文位置；原 fence JSON sink；真实队列/Run/Trace/成本、事务外模型等待及提交前重新授权；1440/390原生 CSS/PNG目视和键盘；注册正式 verify:task 及适用完整门禁。无新来源与模型预算授权扩大。

候选仅本卡独立范围，不等于完整865-144、KB01或负责人验收，最终批次保持 OWNER_CHECK_PENDING。**本 Writer 在交接候选提交后明确 STOP，不继续写入；由 root 精确接收并完成 I-* 集成。**
