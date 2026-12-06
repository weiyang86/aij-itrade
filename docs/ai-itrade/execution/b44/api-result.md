# IT-066-A API 候选交接

- 任务原名：IT-B44 授权业务综合分析与决策报告。
- Writer：本注册 Orca 子工作区唯一 API Writer；Task `task_0b779a0c4901`，Dispatch `ctx_9c0b67727e63`。
- 工作区 `/Users/lei/orca/workspaces/aij-itrade/b44-decision-api`，分支 `weiyang86/b44-decision-api`；起始 HEAD 精确 `afcacf9f28d9f83be8bf5c658f85e2d22cc624df`，起始干净。
- 已全文读取根工作区 `docs/ai-itrade/execution/b44/contract.md`。总控补充邮件 `msg_0d572059b20a` 明确允许定向修复原 V2 手工线索漏计，并允许 lead 的 publicationId 为 null。
- 状态：候选局部验证通过；候选原名本地提交后 STOP，SHA 由 worker_done 报告。未 push，未运行未注册的 verify:task，未声明正式 CODE_VERIFIED 或负责人接收。

## 实际差异与复用

1. `business-questions/decision-types.ts` 独立声明 d7/d30/d90 及八指标输出类型；原 `types.ts` 的五题定义、ID、标题和六指标类型字节未改。原 `BusinessQuestionsService` 共用保存、事务、来源断言、幂等、Run/Trace 绑定与恢复；没有第二存储或请求/答案/成本账本。
2. 新旧 list 在 SQL 内分别限定类型并独立计算 total；detail/refresh/JSON export/Word 不能跨题型访问。同账号同 requestKey 跨题型或改周期冲突，未知结果同键恢复读取原 Run；不新建模型 Run。网络在原 Gate 事务外，settle 重新核验身份、原快照、Run/Trace 及全部来源。
3. 原 `BusinessOverviewService.decisionSnapshotInScope` 在原可信 scope/tx 上复用 V2 原八条关系、时间字段、去重键和 cohort 锁。缺任一来源拒绝，安装且确实为空才保存 empty；每指标最多 500 明细，父记录并集最多 500，每项最多一个来源示例（总计最多八个），全部贡献父记录保存在 sourceRecordIds 供重核。
4. 原 `ITradeQuestionSnapshotService` 新增 decision read/assert；仅新决策允许真实企业。旧 read/assert 仍要求 synthetic。来源权限降低、撤回、身份改变均拒绝；历史事实不随浏览或下载回算。
5. 原 extension owner 修复 lead SQL：以原 lead 为基表，按同 campaign/source/project/enterprise/workspace/synthetic 关联，publication 左连接；manual 必须 publication_id IS NULL，landing-form 必须匹配原 publication（published/withdrawn），全部跟进状态均计数，不选联系人或备注。publication 类型仍要求非空 publicationId；lead 为 string 或 null。原六指标 SQL/定义、旧已保存快照没有回填。
6. 新业务 Controller/DTO 严格拒绝额外字段（含原始 prototype-shaped 键），创建仅接收数值 days 7/30/90；仍用原 kind `business-question`、create/list/read/refresh/export/settle、operate/view/export 及 Origin/原 Guard。POST 维持 Nest 默认 201，读取 200。
7. 新 agent adapter 继承原 `ITradeFixedAgentModelService`，复用原 AI 中心执行、队列、预算、权限、幂等及 pin 校验；旧 `business-question-model.service.ts` 字节未改。新输入只传固定题目与八项统计/定义，测试八值为 1–8 时完整投影为 1666 字符/2338 UTF-8 bytes，保留原 2000 字符/7000 UTF-8 bytes 上限，不截断。输出要求八个准确且有序观察、最多三个 metricId 绑定建议；拒绝额外键、重复 JSON 键、数值不符、叙事数字或未经支持的因果/财务/风险结论。
8. Word 复用已安装 docx 与原 `trade-reports/word-renderer.ts` 的字体、封面、原生标题/表头、分页、页眉页码及原 5 MiB 上限；仅成功/empty 的选定保存快照可导出。封面使用快照内企业标识、周期、截止时间和授权范围；未另取当前企业信息来拼接历史报告。空数据明确未调用 AI，下载不新增保存记录或模型调用。全部来源重核与原导出审计成功提交后 Controller 才设置 headers/发送 bytes。

## 总控装配接缝

| 位置 | 导出/构造与依赖 |
| --- | --- |
| `analysis-decisions/analysis-decisions.controller.ts` | `AnalysisDecisionsController(BusinessQuestionsService, ConfigService)`；加入原 runtime module controllers 即可，沿原 Guard/Filter/entry metadata owner。另导出 `decisionRequestPipe` 供严格 raw-key 验证测试。 |
| `analysis-decisions/analysis-decisions.dto.ts` | `CreateDecisionDto`、`decisionInput`；读/列表仍复用原 QuestionEnterpriseDto/QuestionListDto。 |
| `business-questions/decision-types.ts` | `DECISION_IDS`、`DECISIONS`、`DecisionId/DecisionSummary/DecisionSnapshot/DecisionAnswer/DecisionDetail/DecisionPage` 及内部共用 Saved 类型。 |
| `business-questions/ports.ts` | 新 token `ITRADE_ANALYSIS_DECISION_MODEL`、`DecisionModelPort/DecisionModelInput`、`DECISION_AGENT_CODE/DECISION_PROMPT_VERSION`；原 Snapshot port 扩展可选 `readDecision/assertDecision`（原 provider 实现已补齐）。 |
| `BusinessQuestionsService` | 原前三依赖保持，新增第四参数 `@Optional() @Inject(ITRADE_ANALYSIS_DECISION_MODEL) decisionModel`；原 module 自动 DI 时添加下述 token provider，不能遗漏 provider 后将非空 create 的 503 当验收成功。 |
| `model-execution/analysis-decision-model.service.ts` | `ITradeAnalysisDecisionModelService(store, runs, projects)`，与旧 question model factory 相同结构：store=PrismaService；runs.submit/read 委托原 AiCenterRunService；projects=PluginRuntimeAccessService。根可复用旧 factory 的同一适配形状，新建此业务固定 adapter 实例。 |
| 固定 agent 规范 | `ANALYSIS_DECISION_AGENT_SPEC`（agentCode、promptVersion、instructions、inputFields、maxLengths），另导出 `DECISION_INPUT_FIELDS/DECISION_INSTRUCTIONS`。Catalog agent.code=`itrade-analysis-decision-v1`；prompt=`itrade-analysis-decision/v1`；outputFormat=`text`，outputFields/skillCodes 均空；inputFields 精确为 questionId/questionText/snapshotJson。根负责原批准 text 模型、发布状态及严格 private pin，不能改变旧 agent/pin。 |
| Word | `renderDecisionWord`、`DECISION_WORD_MIME`；MIME=`application/vnd.openxmlformats-officedocument.wordprocessingml.document`，filename=`analysis-decision-<id>.docx`。 |

新增 API base `/client/plugins/ai-itrade/analysis-decisions`：POST `{enterpriseId,days,requestKey}`；GET `{enterpriseId,page,pageSize}`；GET `/:id?enterpriseId`；POST `/:id/refresh` `{enterpriseId}`；GET `/:id/word?enterpriseId`。返回冻结 `{question,snapshot,answer}` / `{items,total,page,pageSize}`，没有增加线协议字段或第二 report owner。

## 最小 SQL proposal（仅总控实施）

本卡没有改 schema/migrations/数据库。基线原建表 `20261129070000_ai_itrade_business_questions/migration.sql` 和现行函数 `20261129071000_ai_itrade_question_output_revalidation/migration.sql` 需要新增定向 migration：

- 将原 question_id 白名单扩为 q1–q5、d7、d30、d90。
- 替换原仅允许旧 prompt 的 CHECK，增加严格组合约束：q1–q5 只能 `itrade-business-questions/v1`，d7/d30/d90 只能 `itrade-analysis-decision/v1`，不能仅放宽成任意两个 prompt 的笛卡尔组合。
- 在现行 `ai_itrade_business_question_invariants()` 的原 Run 存在性校验中按 NEW.question_id 严格配对 agent：q1–q5 → `itrade-business-questions-v1`；d* → `itrade-analysis-decision-v1`。保留原 scoped parent、project/workspace/member、Run/Trace 外键、成功状态校验、唯一键、不可变快照、未知结果恢复及同 Run 输出重验规则，不改写历史迁移或回填旧行。
- SQL 拒绝验收需覆盖 d*+旧 prompt/agent、q*+新 prompt/agent、未知题型、伪 Run/Trace、跨身份、不可变绑定及旧输出重验，保留现有记录快照哈希。无需新增表、列、身份、权限或文件归属 owner。

## 局部验证

全部在本隔离工作区完成；未加载根凭据，未连数据库，未启动/停止产品进程或访问付费模型。

```sh
pnpm install --frozen-lockfile --offline --ignore-scripts --package-import-method=clone
pnpm --filter @aij/contracts build
pnpm --filter @aij/core build
pnpm --filter @aij/runtime-contracts build
node scripts/prisma-schema.mjs generate
pnpm exec tsc -p apps/api/src/plugins/ai-itrade/analysis-decisions/tsconfig.json --noEmit
TS_NODE_PROJECT=apps/api/tsconfig.test.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/analysis-decisions/*.test.ts apps/api/src/plugins/ai-itrade/business-questions/*.test.ts apps/api/src/plugins/ai-itrade/business-overview-extension/*.test.ts apps/api/src/plugins/ai-itrade/business-overview/*.test.ts apps/api/src/plugins/ai-itrade/question-runtime/*.test.ts apps/api/src/plugins/ai-itrade/model-execution/analysis-decision*.test.ts apps/api/src/plugins/ai-itrade/model-execution/business-question*.test.ts
pnpm exec eslint apps/api/src/plugins/ai-itrade/business-questions apps/api/src/plugins/ai-itrade/business-overview/business-overview.service.ts apps/api/src/plugins/ai-itrade/business-overview-extension apps/api/src/plugins/ai-itrade/question-runtime apps/api/src/plugins/ai-itrade/analysis-decisions apps/api/src/plugins/ai-itrade/model-execution/analysis-decision-model.service.ts apps/api/src/plugins/ai-itrade/model-execution/analysis-decision-model.test.ts --max-warnings=0
git diff --check
```

结果：依赖冻结成功，三个小包成功；Prisma 明确 compilation only、URL 为 port 1、跳过 env，成功生成隔离编译客户端；局部 tsc、67 个目标测试、lint 和 diff 检查通过。旧五题测试保留全部断言，仅抽出共享纯合成 test fixture 以测试新旧同 owner/同存储路径。依赖目录是本工作区实体目录，与根 typescript 文件 inode 不同且 link count 均为 1；没有共享或链接根 node_modules。

真实失败与修复：初次局部 tsc 暴露 Prepared 中新旧嵌套 union 未收敛、测试 fixture 原六 ID includes 类型及测试重复 at(-1) 不能缩窄，已修正且 tsc 通过；手工线索新增测试最初未固定 Date.now，触发原 asOf 24 小时拒绝，已用测试时钟修正而未放松原校验；lint 检出两个测试中独立条件表达式，改为 if/else 后通过。首次运行因这些局部编译问题失败的命令没有被列为通过，最终完整命令已重跑通过。

## 影响、未验收与后续

- 数据库：仅提出原表约束/函数定向扩展；无数据库写入与迁移执行。接口：增加业务新路径，旧五题服务与 JSON export 合同保持。页面：本卡没有改 Web。权限/日志：继续原 business-question 动作、当前成员自有报告及来源授权；沿原审计，新增固定 agent 仍由原 AI execute/read 单独控制。
- 局部测试使用纯合成 tx/Run driver，验证真实代码分支，不是运行产品或数据库通过证据。Word 已做 zip/XML 结构、八值、不可变快照、字体、标题/表头/分页、页眉页码、无外链、空数据及有界检查；尚未渲染逐页检查。
- 本卡没有运行访问地址。根原 Web 4775 / API 4776 / PG 55440 仅来自冻结合同，不能据此称本候选已运行。总控需装配 Controller/provider、原 agent catalog/private pin、迁移和正式 verify:task 后执行真实 HTTP/UI/Word 验收。
- 总控人工/真实验收：保留原数据与预留哈希；核手工和落地页线索与原 owner 的真实差额（不虚构数量）；只允许一次真实非空模型生成，随后同键/refresh 恢复原 Run；空数据零模型；真实拒绝及来源撤回走合成/回滚场景；下载同一已保存报告，核 MIME/文件名/headers 时序并逐页渲染中文 Word。新旧列表、周期切换和旧五题回归均需检查。
- 下游依赖：IT-066-M 根集成接收本候选及 Web 候选，根正式注册 verify:task、迁移/配置、产品构建/HTTP/UI/Word 证据、记录及逐卡提交推送后才可完成集成 Task；本 Worker 不执行这些全局写入。
- Writer 交接：候选提交后 STOP，工作区 clean，不 push，不继续其他任务；所有实现和交接文件仅属 IT-066-A。

## 真实原 Run 输出误拒绝定向修复

续派 Task `task_96f2d0a8c8e0` / Dispatch `ctx_da24d2fcf385`，从本候选 `8cfbb5488694e4102734469e957ecb4016044350` 的干净工作区继续；只改 question-validation.ts、新增局部合成测试及本交接。根告知原 Run 已成功，业务报告仅因验证失败；本 Worker 不操作根数据库、报告、Run、模型配置或进程。

只读根 `.artifacts/itrade-test/B44/failed-output.json`，逐字段/分句隔离原验证器，确认恰有三个实际拒绝子句：summary 中“八项计数记录”被中文业务数值拦截规则误判；summary 中“零计数亦不表示不存在风险”被无风险短语的全局拦截误判；nextChecks[2].text 中“避免误读为客户或成交数”缺少限制性提醒语法。原八个 observation 的 ID、顺序与数值全部精确吻合快照，summary 长度 266，观察八个、建议三个，没有其他实际拒绝。原只读证据 SHA-256 为 `ce95a7b3f4fafd30f99503547fe257db6986b8eabebe0bdba0a494a0c5487e4d`，修复后复读相同哈希。

修复仅作用于新决策：指标元数据数量必须与保存的 snapshot.metrics.length 相同，并紧跟“指标 / 统计指标 / 计数记录”名词；业务记录数、错误指标数量、阿拉伯数字或观察值不符继续拒绝。风险等受限表述移至分句验证，新增明确“不表示 / 不表明”和“避免误读 / 误解 / 误判为”及“不得误读为”等语法；否认前已有受限结论、同句转折/追加断言、否认本身被否定或跨标点借用否认均拒绝。旧五题仍走原叙事规则，未修改其行为、agent、输入或定义。未特判 Run、报告 ID 或整句业务文本，未剥除、替换或改写返回模型内容。

新增 `business-questions/decision-validation.test.ts` 五项合成测试，覆盖正确/错误元数据数量、业务数量和精确值拒绝，摘要/观察/建议三处明确否认，收入/成交/风险正向结论及转折/否认前夹带/双重否认，旧五题原有行为，以及模型原文保持不变的同一 Run 显式 refresh 恢复。局部命令：

```sh
pnpm exec tsc -p apps/api/src/plugins/ai-itrade/analysis-decisions/tsconfig.json --noEmit
TS_NODE_PROJECT=apps/api/tsconfig.test.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/business-questions/*.test.ts apps/api/src/plugins/ai-itrade/analysis-decisions/*.test.ts
pnpm exec eslint apps/api/src/plugins/ai-itrade/business-questions/question-validation.ts apps/api/src/plugins/ai-itrade/business-questions/decision-validation.test.ts --max-warnings=0
git diff --check
```

目标 37 项测试、局部 tsc/lint/diff 检查通过。额外用只读证据的原始 output 调用修复后的 decisionSnapshot/decisionAnswer，接受且与 JSON.parse(originalOutput) 深度全等；没有创建模型请求、改写原输出或保存快照。真实修复前失败为根网页原报告 QUESTION_OUTPUT_INVALID，以上三个误拒绝均已定位；本 Worker 没有执行真实 refresh 或声称原报告已恢复。总控接收本次原名提交后，应显式 refresh 报告 `51e182db-4534-4843-b11b-decca76131ef`，只读取其原 Run `6fa326b5-c510-4e2d-8160-2c92f2b6013c`，确认原快照、Run/Trace、输出与预算预留均未改，再继续正式验收。本 Writer 提交后 STOP / clean，不 push。
