# IT-B7-A 营销模型桥接

业务专属适配器，复用本仓 `aij-ai` 的 `AiCenterRunService.submit/read`，基线 `e019fda911850b493007611dce27e122fbf95e6b`。不提供 Controller、执行器、队列、轮询进程、预算表、Trace 写入或另一套认证。原 owner 的来源与许可继续沿用仓库 `SOURCE_PROVENANCE`；本候选未访问原 Foundation 或任何真实环境文件。

## 冻结端口与装配

`index.ts` 导出字符串 token `ITRADE_MARKETING_MODEL`、`MarketingModelPort` 与 `ITradeMarketingModelService`。业务 B 可直接沿派工的结构合同使用自己的端口声明，不必并改本文件。签名：

```ts
submit(context: { projectId: string; workspaceId: string; memberId: string; correlationId?: string },
  input: { idempotencyKey: string; input: { product: string; markets: string; countries: string; language: string; goal: string } });
read(context, runId: string);
```

实例构造为 `new ITradeMarketingModelService(prisma, runs, plugins)`；分别传原 `PrismaService`、原 `AiCenterRunService` 的结构端口、原 `PluginRuntimeAccessService`。`AiRuntimeModule` 已 exports `AiCenterRunService`。root 在现有 iTrade runtime module 中注册这个 token 的 factory，公开 Controller/Guard/路由继续由 root/B 装配。如果需要保留未启用 aij-ai 的配置宿主启动能力，可在 factory 的 driver 方法中通过原 `ModuleRef.get(AiCenterRunService, { strict: false })` 延迟解析，未装配时本服务把调用失败安全映射为 503；不要创建新的 AIJ owner 实例。

**context 只能从业务门禁已提交的可信 scope 投影。** 不接收请求 DTO 的项目/用户/Workspace 自报值，不把 `scope.tx` 传入。调用顺序为业务门禁前检并提交 → 本桥接 submit/read → 业务门禁后检及原业务记录关联/版本/审计事务提交 → 返回。不要在业务事务中等本桥接：原 admission 有独立事务，原 Prisma 连接池也有自己的限制。本桥接自己的短事务仅解析当前项目及 submit 的目录前检，调用原 submit/read、读取 Trace 均在该事务外。营销 task 与 Run 的关联、expectedRevision、相同用户其他营销记录的隔离、会话/企业/资格前后重检、成功/拒绝审计由业务门禁与 B 负责。

幂等键原样交给 AIJ，须匹配 `[A-Za-z0-9_-]{8,128}`；业务方应为已保存任务/生成意图生成稳定键。原 AIJ 按 project/workspace/member/key 唯一并比较固定 Agent + 输入内容 hash；同键同输入重放、同键异输入409，不另起业务执行账本。进程/HTTP 超时后重试原键，不能自动换键重发。

## 固定目录与运行前置

root 通过原 `AiCenterConfigurationService`/Admin 配置合同登记项目 `aij-ai / ai.center.catalog`，使用 `types.ts` 中 **原样** `MARKETING_INSTRUCTIONS`，Agent code `itrade-marketing-copy-v1`，`inputFields` 为五项冻结字段，`outputFormat='text'`、`outputFields=[]`、`skillCodes=[]`。模型为 text，Agent.modelCode → Model.providerCode → Provider.code 必须一致。原 revision 可以按 owner 合法自增；`promptVersion='itrade-marketing-copy/v1'` 由经核验的实际 prompt 合同确定，不伪造原 owner 不存在的 promptVersion 字段。快照不得含 personal/workflow/document 的 `source` 或附加 skill。submit 先检查原目录，随后复核原创建/重放快照；read 前后核对原 Run 的 id、project、workspace、member、固定 Agent、jobId 与 snapshot。

原 AIJ 必需项：项目有效且 `aij-ai` 已启用；原有效 member/Workspace membership 和 `workspace.ai.execute`（submit）、`workspace.ai.read`（read）；异步 runtime 启用；provider/model/agent 启用并 published；原 SecretRef 已配置。DeepSeek 使用 `vendor='deepseek'`、`baseUrl='https://api.deepseek.com/v1'`、`tokenParameter='max_tokens'`，并保持 `AI_CENTER_LIVE_ENABLED=true`、`AI_DEEPSEEK_UPSTREAM_CONFIRMED=true`、`AI_DEEPSEEK_LIVE_ENABLED=true`、`AI_DEEPSEEK_DATA_CLASS=synthetic-or-deidentified`。`AI_CENTER_CLIENT_EXECUTION_ENABLED` 可以保持 false；这个内部桥接不绕过原 admission，但也不需要开放通用 AI Controller 执行入口。

目录前检与原 admission 是两个事务；如果可信管理员并发更改同名 Agent，原 admission 可能已经排队后才被桥接快照后检拒绝。本候选不声称这两个事务原子；root 应将 v1 prompt 作为冻结目录合同维护。若要求连这种配置竞争也必须在排队前拒绝，需由原 owner 在 admission 配置锁内增加 expected-prompt 合同约束，不能用外层持锁事务包住原 submit。

## 实际结果映射

| 业务字段 | 原 owner 真值及规则 |
| --- | --- |
| runId/status | 原 publicRun.id/status；queued/running/succeeded/failed 原样，unknown 映射 failed 并显式 `MODEL_OUTCOME_UNKNOWN`，不表示已确认上游未执行 |
| text | 仅 succeeded 且原 output 是非空≤64000字节字符串；再次调用原 `redactAiExternalText`；失败/运行中无 text |
| modelCode/providerCode | 原 scoped Run.snapshot 的模型/Provider code，核对其关联；不回传 snapshot、instructions、input 或 credentialRef |
| traceId | 原 aiExecutionTrace；按该 Run.jobId + project + text.generate + model/provider，取最新 attempt；缺失则省略 |
| usage tokens | 仅 run/trace 均 succeeded 时从原 Trace.promptTokens/completionTokens 取有效非负整数；没有则省略 |
| usage cost | 仅原 Trace.costSource=provider_reported、非负 costAmountNanos 与有效三位币种一起返回；BigInt 转字符串；原 estimatedCostNanos/预算预留均不冒充实付 |
| errorCode | failed 固定 MODEL_EXECUTION_FAILED；unknown 固定 MODEL_OUTCOME_UNKNOWN；忽略原 failureCode 全文 |

原 `AiCenterProviderService` 当前只报告 token，不报告金额，因此当前实际调用即使成功也通常没有 `costAmountNanos/costCurrency`。普通异常统一为固定安全 HttpException：400/401/403/404/409/410/429 各对应 MODEL_INPUT_INVALID/SESSION_REQUIRED/ACCESS_DENIED/RUN_UNAVAILABLE/CONFLICT/CONTENT_EXPIRED/RATE_LIMITED（均带 `MODEL_` 前缀），其余为503 MODEL_UNAVAILABLE；不传播供应商/Prisma/SecretRef错误正文或 cause。当前 iTrade 共享 Filter 不保留410/429和MODEL码，root/B 可选择延续通用503或串行扩充固定安全映射，HTTP 表现需真实验收。

## 原 owner 控制点与官方证据

2026-11-28 只读核验：[官方模型价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)、[Chat Completions 协议](https://api-docs.deepseek.com/api/create-chat-completion/)、[思考模式](https://api-docs.deepseek.com/guides/thinking_mode/)。官方建议模型名 `deepseek-flash`；旧 `deepseek-v4-flash` 仍可调用但已路由到新版。请求支持 `thinking.type=disabled` 和 `max_tokens`，不传 response_format 为文本；原 `ai-vendor-profiles.ts` 与 Provider 已实现这些参数。当前 Flash 人民币百万 token 峰值输入缓存未命中2元、输出8元，空闲为一半；项目使用何种账单币种/实际模型回包仍由 root 实测，不从环境键推断。

- `AiCenterRunService.read → reconcile → finishFailure` 已检查 Job 状态：未过期且非 dead/failed/cancelled 的 Job 不结算失败，无需候选修复。目标测试直接执行这些原方法并验证 pending/running 零状态/预算写入。
- 原模型 `maxOutputTokens` 是请求与响应上限；root 设1500。原预算 `AiCenterBudgetService.reserve` 持同一 project advisory lock，执行原项目/Workspace 金额上限；基线无20次硬限制。root 已告知由原 owner 增加可选 cap20，按原 reservation 计数，本 worktree 没有修改或验收那一改动。
- 原 RuntimeWorker 每进程 activePoll 防重入、claim1并 await execute，单进程并发1；这能满足单宿主≤2，不能当作多宿主全局并发≤2的证明。
- 原 Job `maxAttempts=1`、timeout180秒，Provider 170秒并合并 Job abort，网络在事务外；上游已尝试但结果不确定保留 unknown，不据此自动退款或重试。
- root 已告知会用原 owner 的私有 Agent 拒绝名单封住 readLegacy/recoverLegacy 等通用端口，本候选调用内部 read；该共享改动不在此候选，需 root 验收。

## 目标检查（全部模拟，不能替代真实调用）

独立 `pnpm install --offline --frozen-lockfile`；当前工作区自有 node_modules，未共享依赖/凭据。Node24.22.3、pnpm10.0.0。仅生成本地 Prisma Client 和两个既有 contracts 声明，不连数据库。

```sh
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm --filter @aij/contracts build
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm --filter @aij/runtime-contracts build
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec prisma generate --schema apps/api/prisma/schema.prisma
PATH=/opt/homebrew/opt/node@24/bin:$PATH TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/model-execution/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/model-execution/marketing-model.test.ts
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec tsc --noEmit --project apps/api/src/plugins/ai-itrade/model-execution/tsconfig.json
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec eslint apps/api/src/plugins/ai-itrade/model-execution --max-warnings=0
git diff --check
```

最终16目标测试/局部strict/定向lint通过。用例包括真实原 owner 方法配合模拟DB/队列的幂等一次入队与一次预留、异输入409、权限重检、活跃Job读取不变、终止Job已尝试unknown与未尝试失败的原结算，以及错Agent/身份/Workspace/项目、快照/返回注入、失败/超时/限流、固定字段脱敏和真实Trace字段映射。首次14项中1项失败因模拟configuration漏配approvedBases；补齐夹具后14通过，随后扩为16通过。没有用mock测试声称实际DB/模型成功。

未运行：正式 verify:task、真实PG并发/回滚、HTTP/Controller/Filter、业务关联及前后门禁、页面、SecretRef配置、收费调用、实际模型名称/finish_reason/usage、真实限流/超时/预算上限/并发；无新已运行访问地址。root 接收后按其隔离 test 与预算授权串行执行，候选不等同正式接收。
