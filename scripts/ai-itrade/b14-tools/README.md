# B14 目标合同与 root HTTP 验收

这里是测试工具，不是业务模块、认证实现或父卡 Done 证据。`contracts.mjs` 是 **PORT_CONTRACT_ONLY**：实际服务端序列化结果经过真实前端 API/validator/state，底层 owner/ClientApi 为明确的测试端口替身；不会连接 DB、发送 HTTP 或调用模型。`http.mjs` 默认只输出 **HTTP_PLAN_ONLY / NOT_RUN**，导入两个模块均无配置读取、绑定导入、认证或网络行为。

## 本地合同

先使用本 worktree 独立依赖，不共享其他 worktree 的 node_modules：

```sh
pnpm install --frozen-lockfile --ignore-scripts
node scripts/prisma-schema.mjs generate
node scripts/ai-itrade/b14-tools/contracts.mjs
node --test scripts/ai-itrade/b14-tools/tools.test.mjs
pnpm exec eslint scripts/ai-itrade/b14-tools --max-warnings=0
```

Prisma generate 仅按已有脚本生成编译类型，跳过 env、剥离凭据、端口 1，无数据库连接/迁移。A 尚未集成时，仅可显式定向读取同 Run 注册的 A 源码：

```sh
node scripts/ai-itrade/b14-tools/contracts.mjs --shared-root /Users/lei/orca/workspaces/aij-itrade/ITRADE-B14-SHARED-QUESTIONS
```

默认 `--root` 是工具所在业务仓；root 接收 A 后用默认目录即可，不保留 Worker 绝对路径依赖。A 消费其 `serializedContractSample()`，该函数调用真实 Service、严格 DTO、projection，但其 owner 是样本端口。检查 sources/history 的非空与第 2 空页、submit/read/source/export、原文 SHA/UTF16 位置、原 fence 下载接收；负样本从真实响应最小破坏，含数组与分页错配、版本/企业/内容破坏。A 的 validator 来自原 `model.ts`，不在这里重建 schema。

C 消费原 `tradeCollaborationContractSamples` 前，必须运行 C 现有 `T1 serialized success samples` 测试，确认该样本等于真实 Controller + Service 投影；用 TAP 的实际 1 项通过断言防止测试名失配静默零测试。然后调用真实 `createTradeCollaborationApi` 和公开 `createTradeCollaborationController`（内部 validator 未导出），检查 read/members/assign/revoke、空候选、真实 SHA revision、路由/动词/请求体，以及分页误投、数组、错误 document shape 的拒绝。不复制 C 的 SQL fixture 或第二套业务实现。

错误样本由原 `ITradeExceptionFilter` 对 400/401/403/404/409/410/429/503 真实序列化；消费原 A/C adapter 的错误/身份 fence 行为。注入 ClientApi rejection 的 `status` 与原 SDK failure 合同一致，不代表实际认证或真实 HTTP。

## B PDF 实际合同接入

B14已接收真实PDF绑定 `pdf-binding.mjs`，显式运行下列命令可检查实际B producer/parser及client/filter/SDK。未传绑定仍保留 **NOT_RUN/2**，不能静默跳过；这不是HTTP或数据库证据。原文件下载合同与PDF原文JSON查看分别说明，详见D-pdf-review.md。

```sh
node scripts/ai-itrade/b14-tools/contracts.mjs --pdf-binding scripts/ai-itrade/b14-tools/pdf-binding.mjs
```

root 接收 B 后，在 root 专属模块导出 `runPdfContracts({root})`，通过 `--pdf-binding /absolute/root-module.mjs` 接入。该函数必须消费 B 实际服务端序列化/解析样本和实际客户端 adapter/validator，成功返回：

```js
{
  status: 'PASS',
  producerSource: 'B实际源码路径与已接收SHA',
  consumerSource: 'B实际客户端路径与已接收SHA',
  checks: { text: true, utf16Pages: true, damaged: true, noText: true,
    overLimit: true, clientAdapter: true, download: true }
}
```

每个标记必须对应已执行的真实断言：实际文本 PDF；带非 BMP 字符的 UTF16 start/end 与页码；损坏/无文字/真实边界超限拒绝且无残留写入；实际客户端接收及下载。该返回对象是 root 验证结果摘要，不是测试输入。工具不预设 B DTO、页码结构、解析器或限额。无实际模块/导出或验收工具时，保持 NOT_RUN 并报告缺口。

## HTTP 计划与显式执行

```sh
node scripts/ai-itrade/b14-tools/http.mjs
node scripts/ai-itrade/b14-tools/http.mjs --group trade
# 只有原 dev 总控可运行；此命令会请求原 API，含明确生命周期/分派写操作。
node scripts/ai-itrade/b14-tools/http.mjs --execute --group trade --bindings /absolute/root-owned-bindings.mjs
```

可选 group 为 shared/pdf/trade/all。未传 `--execute` 时即使给了 bindings 路径也不导入它。绑定缺任何必需 case 或证据函数时，在认证和业务请求前返回 NOT_RUN/2；不会跳过缺项把余项写成总体 PASS。默认不重试、不启进程、不改权限、不准备数据库或凭据，不清限流。

root 绑定导出 `async createBindings()`。接口如下：

| 字段/函数 | 必须提供的真实内容 |
| --- | --- |
| transport/apiBaseUrl/sourceSha/fixtureProvenance | `real-http`、原本地测试 API 基址（含 `/api`）、实际当前运行源码 SHA、已通过原测试库目标保护的合成 fixture 来源；不是端口替身声明。real-http 模式还要求原 fetch Response.url 与实际请求 URL 精确一致且未重定向，拒绝 `new Response()` 伪造网络结果 |
| caseIds | 从 `httpPlan(group).cases` 读取完整本组 ID；不得减少集合绕过缺项 |
| verifyIdentity({actors}) | 使用原真实认证登录/现有会话，返回 `status:PASS, actors:{角色:{memberId,enterpriseId}}`；author/reviewer 必须是不同实际成员，两企业不同。执行器另亲自通过 request 调原 `/client/auth/me` 核对每个当前会话 id |
| verifyPermissions({actors,cases}) | 从原权限/成员 owner 证明 fixture 的准确 grant，返回 PASS 与 `queryOnlyNoExecuteOperateExport:true`；queryOnly 只有 query/read，无 execute/operate/export。普通/无权/作者/审核者/manager/collaborator/企业 B 的现有权限逐项绑定，不使用角色名替代授权 |
| resolveCase(case,context) | 返回真实 `path,expected,body?,headers?,bytes?,assertResult`；路径须匹配源 Controller 路由。expected 选本 case 允许范围中的一个精确状态；不接受 503 充当业务拒绝。context 是此前实际结果 Map，可取最新服务器 revision/CAS、publication/question/report id。写 body 取实际 DTO，不从这里复制业务实现 |
| request(spec) | 真实发送 spec.actor/method/path/body/expected/id/correlationId，返回**未经消费的原始 Response**，或实际 B9 helper 的原返回对象加 `validatedBy:'b9-test-http/v1'`；不重建 Response，不生成认证成功，不用 Mock |
| assertResult(result,context) | 本 case 实际前端 validator/adapter、预期合成内容/版本、空页总数/排除旧问题、拒绝无写入/Run 不增加等断言全部成功才返回 true；禁止无条件 true。可在 root 使用已接收的同一实际模块 |
| verifyAudit({case,correlationId,status,identity}) | 只读原 AuditLog，按当前 CID/project/实际 actor/企业/resource/event/status 精确核对，返回 `status:PASS,originalOwner:true,correlationId,ids:[实际审计ID]`；不能仅检查有历史行，匿名拒绝也需原入口审计证据 |
| verifyLedger({phase,before?}) | before 返回原账本 snapshot；after 精确比较原 Run/Job/Trace/成本/预算，返回 PASS 与 `newModelRequests:0`；不能把缺账本视为 0 |

real-http 模式会自动加载 root 当前已集成的 A/C 真实客户端消费者（可用 `repositoryRoot` 指定同一 root 源码目录）。A 实际 HTTP 的列表/分页/详情/原文/导出再经原 adapter/model，C 实际 read/members/assign/revoke 经原 adapter/公开状态控制器；负状态由执行器核对原安全 envelope。`createHttpPayloadValidator()` 只把已经取得的真实响应注入 ClientApi 校验，不二次发送请求。root 的 assertResult 继续负责预期内容、版本和原 owner 无副作用断言；不能用工具类型检查替代这些业务断言。A 查询字符串应采用原 adapter 生成的 `enterpriseId,page,pageSize` 顺序和参数，保证实际接口/客户端路由完全一致。缺实际客户端模块直接 NOT_RUN，不创建替代 schema。

导入 `createB9Request(h, actorIndexes, coreRequest)` 可复用 root **已经创建且真实登录**的 `createB9TestHttp()` helper；该 factory 自身不读配置或登录。actors 映射由 root 实际 fixture 提供。B9 helper 自己生成 CID，工具逐次核验原 response header、唯一性与对应审计。普通 raw Response 则必须使用工具提供的 CID。

原 `/client/files/:id` 和 `/client/ai/knowledge/...` 的安全错误形状来自原 owner（如 FileAsset 的 AuthExceptionFilter、citation 专用 filter），与插件 error.correlationId 形状不同。B9 helper 当前对部分此类路径有更窄的错误假定，因此 factory 对这些路径强制调用 root 注入的 `coreRequest(spec)`，返回真实未消费 Response；不修改公共 helper，也不放松插件 CID。core 错误要求原 `{success:false,data:null,message}` 与 CID header；插件错误还要求 error.correlationId。不得把 `/client/files/:id/download` 当实际路由。

PDF HTTP 的成功/损坏/无文字/超限状态在计划中是空数组，明确未冻结。root 必须在接收 B 后从实际 B Controller/测试来源提供 `pdfContract:{producerSource,cases:{'pdf-text':{statuses:[实际状态]},...},validatePayload}`；validatePayload 使用实际 B 客户端消费者，返回 true 之前完成本 case 的实际合同断言。通过真实 fixture 请求逐项断言，缺项 NOT_RUN；不是在工具里猜一个 400 或虚构 PDF 结构。既有导入/原文路由来自当前原 Controller，B 若实际改变路径须回报精确合同差异后适配本工具。

## root 准备和人工验收顺序

1. root 核验独立测试库目标、运行 SHA/ready 和原权限/合成来源；在允许预算内另行生成所需真实既有问答、analysis/report。此工具只读已有模型结果，不发成功模型提交/重试，真实付费链仍由 root 独立控制。
2. shared：企业 A 作者/不同审核者/普通 query-only/无权成员与企业 B、匿名。已有 V1 发布与本人问答→真实列表/第 2 空页/详情/准确原文/JSON 导出→独立批准 V2 后 replace→旧 V1 history/source/export 及插件/通用 owner/citation 旁路拒绝→withdraw V2→其对应既有问答同样拒绝。两阶段绑定各自的真实 publication/question 版本；不能反复检查同一个早已失效 ID 冒充撤回效果。审核者只因审核身份不获得作者历史。query 不附赠 execute/operate/export。
3. pdf：接收 B 后用 B 的真实文本/非 BMP/多页/损坏/无文字/超限文件走原上传解析保存和客户端读取；验证准确页码/UTF16 切片、真实拒绝无残留，以及跨企业/独立 FileAsset 拒绝。PDF 合同/工具缺口保持 NOT_RUN。
4. trade：同一真实 session 在未分派时拒绝→manager 精确 candidates/current SHA→assign→collaborator 依其**另有**原 operate/export grant 操作原父文档、读既有 analysis/report/下载→原 FileAsset 仍独立拒绝→revoke→同 session 逐次读/写/analysis/report/export/file 拒绝。另验跨企业、普通无 assign、无权、匿名与 query-only 写/导出拒绝。父记录/模型/报告不能通过另一 owner 创建替代副本。
5. 原 CID、审计、原账本由每步真实证据核对；失败保留已完成行及 failedCase，不返回 PASS。生命周期和分派写入追加原版本/审计，工具不自动回滚，root 仅按精确合成 fixture 做授权的收尾，不能覆盖历史撤权或清理未知数据。

原生页面 1440/390、键盘/身份迟到响应、模型成功链、并发/审计故障回滚、正式 verify:task 及最终产品验收由 root 沿已冻结范围串行执行。工具自测的合成 Response 与身份端口只证明工具会拒绝错误证据，永远标记 PORT_TEST_ONLY，不是真实 HTTP 通过。B13 OWNER_CHECK_PENDING 保留。
