# IT-B11-E 企业来源问答原模型三阶段接线

候选交付，明确 **STOP**；不是正式接收、真实供应商验收或父卡 Done。Linear865-218，唯一 Writer E；Run `run_ea85fb033593`，Task `task_1a3e0191a93a`，Dispatch `ctx_7764eb2467ac`。注册 Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-KNOWLEDGE-RUNTIME`，分支 `weiyang86/ITRADE-B11-KNOWLEDGE-RUNTIME`，起点 `8c81cf643ed33739a21aee02ac80a7aa44cabbf3`，代码前置 I-210 `task_b4eeecab5888` CODE_VERIFIED。候选 SHA 以本次原名本地提交回读及 Orca worker_done 为准；不 push。

冻结输入为主仓 `b11/{D2-spec,M-owner-plan,CONTRACT}.md`，已 STOP 的 D `c81203f6a2846094b1628ad1f5901a002c2c5abc` 的 owner/types/service/controller，以及 D2 `92fa231157fc4873a887d8679888378149840588` 的中立 types、owner 和候选交接。基线未包含 D/D2，实现只声明结构兼容的 port，没有引用其他工作区代码或偷接候选。原固定模型基类、AiCenter driver/store、原脱敏器、原 guards/Origin/exception filter 均从本业务基线直接复用；未改 Foundation、旧 owner、旧模型目录或共享装配。

## 精确差异和影响

仅新增 `apps/api/src/plugins/ai-itrade/enterprise-knowledge-runtime/` 和本交接：

- `types.ts/index.ts`：导出 D2 同形的 KnowledgeRuntimeOwner（submit/read/prepare/bind/settle）、同 Gate 的 KnowledgeRuntimeAccess、模型 port 和 wire 类型；不建立问题、证据、身份或运行持久化。
- `enterprise-knowledge-runtime.service.ts`：`EnterpriseKnowledgeRuntimeService` 提供 `submit/submitQuestion(request, raw)`、`read/readQuestion(request, id, raw)`、`refresh(request, id, raw)`。提交只接受 `{enterpriseId,query,idempotencyKey}`；read/refresh 只接受 `{enterpriseId}`。query 保留 D1 的 500 字符/2000 UTF-8 bytes；questionId 保留 D1 CUID 格式。HTTP 不能选择 Run/Job/Agent/Prompt/claims/evidence 或 allowSubmit。
- `enterprise-knowledge-model.service.ts`：`ITradeEnterpriseKnowledgeModelService` 继承原 `ITradeFixedAgentModelService`；原 AiCenter admission/Run/Job/Trace/预算继续唯一 owner。窄类只额外读取原 store，按 project/workspace/member/固定 Agent/runId 核对真实 Run、原 idempotencyKey/input 和真实 jobId。读取在 reconciliation 前先验证 intent 输入，返回后再核对 Job；有 Trace 时验证同 project/Job/capability/model/provider，成功 Run 不能接收 failed Trace。
- `prompt.ts/projection.ts`：固定可信 Prompt、完整来源集合的有界脱敏投影、严格 JSON 答案验证；没有第二模型网关或脱敏器。
- `enterprise-knowledge-runtime.controller.ts`：仅声明 `POST /client/plugins/ai-itrade/enterprise-knowledge/questions/:id/refresh`，使用原三个 guards、Plugin metadata、Origin、CID request、异常过滤、private no-store/nosniff 和 entry audit。没有复制 D1 CRUD。
- `runtime.test.ts/model.test.ts/tsconfig.json`：31 项目标测试和局部 strict 入口，全部替身明确为非真实数据库/供应商。

没有 schema/migration、数据库/文件写入、公共路由或 host 注册、权限/registry/lock/env/队列/UI 变更。模型 Run/Job/Trace、预算和审计仍由原能力生成；事务内知识审计由原 D2 owner，外层业务审计由原 Gate。没有启动可访问的新接口或页面，问答仍须 root 保持关闭。

## 三阶段合同

1. `question-submit` operate Gate 内由原 owner 保存或重放 intent，并 prepare 原保存 query/evidence/source versions；空资料 refused 直接返回，零模型调用。只带安全 claims、visibility own 和相同 tx 调 owner；返回值剥离 tx，复制冻结证据及可信 scope。
2. Gate 完成后才调用原 fixed Agent submit/read。稳定 key 是固定 Agent + project/workspace/enterprise/member/questionId 的 SHA-256，不使用客户端 key 作为模型身份。submit 返回后重新 `question-refresh` operate Gate，prepare 并复核全部证据/来源和可信 scope，再 bind 原 Run/真实 Job/固定 Prompt。撤权或来源失效会拒绝 bind；已经消耗的原 Run/预算保留，既不伪造零费用也不自动重试。
3. 有准确已绑定 Run 的 read/refresh 才事务外调用原 read；最终再次 Gate + owner prepare/read，重检来源、原会话、scope、Run/Job/Prompt，并由原 owner settle。settle 使用 `question-settle` operate。成功结构无效而有 Trace 时写 failed/`KNOWLEDGE_MODEL_FORMAT_INVALID`；失败/unknown 分别保留原运行并记录 `MODEL_EXECUTION_FAILED`/`MODEL_OUTCOME_UNKNOWN`。没有真实 Trace 时保留原问题 pending，返回安全 runtime 状态解释，不伪造 Trace 或答案。

普通 GET 遇到 unbound intent 只返回 queued，**不会新建收费请求**；显式 submit 或 refresh POST 才允许提交 pending intent。已接受/失败/拒答的历史结果只从原 owner 读取并重检来源，零额外模型请求。相同 Run 并发归原 AiCenter key 和 D2 锁/CAS 幂等；已有答案优先，迟到失败不覆盖，换 Run/Job/Prompt 或旧来源 409。所有操作使用本次捕获的原会话；中途身份或 scope 变化安全拒绝。

pending 响应可以带 `runtime:{runId,status,promptVersion,traceId?,errorCode?}`，供 root/UI 解释 unknown 或缺 Trace；它不是第二运行真值，没有伪造 usage/cost。接受答案只持久化已验证 answer 字符串，完整原 citations/source versions/位置继续由 D2 保存。模型引用的脱敏 quote 只用于校验，不冒充原文位置；UI 原文/位置仍由原 owner 的 current source/citation 提供。

## root 精确接线

```ts
new ITradeEnterpriseKnowledgeModelService(rootPrisma, originalAiCenterRunDriver, originalAiProjectScope)
new EnterpriseKnowledgeRuntimeService(existingBusinessAccess, originalKnowledgeBridge, model)
```

Nest token：access=`ITRADE_BUSINESS_ACCESS`（原 token），owner=`ITRADE_KNOWLEDGE_RUNTIME_OWNER`，model=`ITRADE_KNOWLEDGE_RUNTIME_MODEL`。owner 须由原 AiKnowledgeService 委托 D2 后提供五个同 tx 方法，不能调用开新事务的 public legacy knowledge 方法。原 RunDriver 不能使用拒绝 private Agent 的 legacy public driver。

root 接收 D/D2 后，定向把 D1 submitQuestion/readQuestion 委托 runtime，保留 D1 listQuestions/citation/资料 CRUD。仅注册新的 refresh Controller，不重复注册 D1 路由。root 扩展原 Gate 固定事件 `question-submit/question-refresh/question-settle`=operate、`question-read`=view；operate/提交前 AND 原 `knowledge.query`、`workspace.ai.execute/read` 与企业 operate，原 session/成员/企业/author/source 在同 tx 前后重检。**不得在 Gate 事务中调用原 AiCenter Service 或等待网络。**

固定 catalog 配置精确导出在 `prompt.ts`，已提前通过 Orca `msg_02cea8f79ae5` 通报 root：

| 配置 | 固定值 |
| --- | --- |
| agentCode | `itrade-enterprise-knowledge-v1` |
| promptVersion | `itrade-enterprise-knowledge/v1` |
| instructions | `ENTERPRISE_KNOWLEDGE_INSTRUCTIONS`，必须逐字复用 |
| inputFields | `questionText,evidenceJson`，各最大 2000 字符 |
| outputFormat / outputFields / skillCodes | `text` / `[]` / `[]` |
| maxOutputTokens | 默认并硬上限 1500，不提高原 32 请求/1 元预算 |

root 仍负责 catalog/private Agent snapshot hash/原模型配置/剩余预算及真实运行检查。窄类在提交前核对 catalog 模型输出上限，并在原 Run snapshot 再核对；原 compileAgent 上下文/字段/预算拒绝仍有效，不保证所有有界输入都能通过任意模型上下文配置。

供应商只收到原 `redactAiExternalText` 后的 questionText，以及 `evidenceJson={excerptLimit,sources:[{source:'a'..'e',excerpt}]}`。不添加业务身份、企业 ID、原文档 ID、标题/文件名/位置或凭据 metadata。全部保存来源必须保留，最多五项；每项选择已明示 excerptLimit 的前缀，按 UTF-16 长度上限 300、保留完整 codepoint，必要时等量降至不低于 64，以含转义 JSON 字符总长不超过 2000。不能适配则明确拒绝，不静默丢来源。要求整体和各字段脱敏为固定点，保证 original admission/compileAgent 再脱敏后的供应商输入与引用校验一致。

输出必须严格为 `{answer:string,citations:[{source,quote}]}`，不接受 Markdown、额外/重复 keys、尾随内容、超长/空 answer、空 citations、未知/重复 source、虚构/部分/脱敏前 quote。quote 必须等于同一供应商输入中该 source 的完整 excerpt；不把模型内容执行为代码或外部行动。

## 验证与失败记录

本工作区独立 `pnpm install --offline --frozen-lockfile --ignore-scripts` PASS；未共享 node_modules。通过原 compilation-only `prisma:generate`（dummy compile URL、不加载私有 env、不连接 DB）和三项 workspace package 声明构建补足本地依赖，无 manifest/lock/source 差异。

截至 2026-11-29 21:27 Asia/Shanghai：

| 命令 | 结果 |
| --- | --- |
| `pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/enterprise-knowledge-runtime/runtime.test.ts src/plugins/ai-itrade/enterprise-knowledge-runtime/model.test.ts` | 31/31 PASS，无 skip/todo |
| `pnpm --filter @aij/api exec tsc -p src/plugins/ai-itrade/enterprise-knowledge-runtime/tsconfig.json --noEmit` | PASS，strict，无 any/ts-ignore |
| `pnpm --filter @aij/api exec tsc --noEmit` | 完整 API 源码 PASS |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/enterprise-knowledge-runtime --max-warnings=0` | PASS |
| `git diff --check` / 提交前暂存差异检查 | PASS |

目标覆盖三阶段事务边界（AsyncLocalStorage 校验本请求无活跃业务 tx）、空资料零调用、授权/来源/原会话/身份/scope 失效、消费后 403 保留 Run、原保存输入优先、同 key 并发/重复读取、旧 Run/Job/Prompt/来源、unknown/缺 Trace、严格引用和历史零新增、精确 Prompt/2000 字段/1500 输出上限、原 Trace/费用投影、Origin/guards/private metadata。

首轮并发替身没有模拟原 Workspace 事务锁，导致两个假事务同时提交；已在测试替身加入原合同要求的锁串行，并用 AsyncLocalStorage 区分本请求与其他请求的事务，没有新增产品锁/队列或降低断言。模型测试初稿的 inputFields 字面量数组过窄造成 TS2345，已修正测试 catalog 的 string[] 类型。其余自查补足 Trace 一致性和 JSON 非法空白/重复 key 拒绝后，最终全目标/局部 strict/lint 通过。

Git 仍输出主仓既存 AppleDouble `._pack-*.idx non-monotonic index` 提示，status/rev-parse/diff 正常成功；没有删除或修复共享 Git 文件。

## 未测与接收边界

替身不是 PostgreSQL 并发/事务/审计或真实供应商证据。本 Worker 没有访问真实 DB、私有配置/凭据、真实 HTTP、供应商或外部消息，没有修改 D/D2、原 AiKnowledgeService、原模型目录、Gate/权限、schema/migration/registry、host、锁、env、队列或父依赖。E 无正式 runner 注册，未运行或伪称 `verify:task`；按派工由 root 串行完成注册、正式验证及真实成功/拒绝路径。

root 人工/真实验收：先确认 D/D2 原 owner 装配和私有旧入口隔离，保持 questionsEnabled=false；再核对固定 Prompt/private snapshot/原剩余预算，少量合成有证据与空资料提交；核对原 Run/Job/Trace/真实费用、GET pending 零新增、刷新完成/原文当前位置、历史读取不收费、来源变更 409、停用/非本人 404、撤权 403、会话失效 401、格式失败不重试/不覆盖。全部完成后由 root 决定开放和父卡状态，E 本地候选不表示接收。

Writer E 在原名本地提交并回读 SHA 后停止写入，交 root 精确集成和真实验收；不自行 Done、不改父依赖、不 push、不续卡。


## root正式接收补记（2026-11-29）

原Writer已明确STOP且Orca回读exited/released，总控精确接收并作必要合同修复。正式 IT-011-D/run-n9qYnz PASS；真实证据、边界、来源与未测见[M3-integration.md](M3-integration.md)。本地集成SHA及Task以总控回读为准，候选历史未测记录保留、不冒充当时已通过，父卡和负责人接收保持。
