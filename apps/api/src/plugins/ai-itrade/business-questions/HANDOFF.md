# IT-B10-A 五个预设问数服务与持久快照

- Linear865-207；Task `task_d6013b72f60c` / Dispatch `ctx_37ff49032b30`；唯一 Writer，已 STOP。
- 注册工作区 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B10-BUSINESS-QUESTIONS-API`，分支 `weiyang86/ITRADE-B10-BUSINESS-QUESTIONS-API`。
- 起点 `411580aa71b415669c0847914bacf717be3730ed`，B9 前置 `task_06c18e92171f`；候选 SHA 由同次 worker_done 回执给出。
- 全部受版本控制的新增文件均在本目录；没有修改原 Gate、原 Overview、question-runtime、model-execution、RuntimeModule、公共 schema/migration、registry、队列、锁文件和 env；不 push。

## 本次差异与复用来源

| 文件 | 变化 |
| --- | --- |
| `types.ts` | 固定 q1..q5 与 7/30/90 天、对应六指标子集、Summary/Detail/Answer/Snapshot/Page 合同 |
| `ports.ts` | 原 BusinessAccess token 上的结构兼容问数 selection；快照 token；原模型 Context/Result 的兼容桥接 |
| `business-questions.dto.ts` | 严格 enterpriseId/问题 ID/16–128 可打印 ASCII 请求键及分页；拒绝额外字段、换行和原型形状键 |
| `question-validation.ts` | ready/完整指标与来源上限校验、可信 JSON 白名单投影、严格答案/去重 JSON 键/精确数值/禁止数字与收入增长效率法律解释词 |
| `business-questions.service.ts` | 原父记录 + 单子表、不可变首次快照、同键绑定、本人历史、原 Run 刷新与来源重验、提交后模型 I/O、业务 JSON 导出 bytes |
| `business-questions.controller.ts` | 五个 HTTP 入口声明，原 Guards/ExceptionFilter/EntryAudit/Origin，导出在 Gate 提交后发送 |
| `schema-proposal.sql` | 单子表、外键/唯一键、不可变快照与终态约束建议，未执行 |
| `business-questions.test.ts` / `tsconfig.json` | 目标替身测试与局部 strict 配置 |

复用均来自指定业务提交 `411580a`：`marketing-generation` 的 Context/Result/token、`business-access/types.ts` 的原 Scope、`business-overview/types.ts` 的原指标与来源类型，以及 B9 Controller 的 Guards/Filter/Origin 和 `trade-reports` 的提交后下载发送方式。
答案重复 JSON 键检查为本提交 B9 `trade-analysis/analysis-output.ts` 的定向最小适配；未读取或写入原 Foundation 运行资源。

## 总控集成合同

1. 注册 `BusinessQuestionsController`、`BusinessQuestionsService`；注入原 `ITRADE_BUSINESS_ACCESS`，并为 `ITRADE_QUESTION_SNAPSHOT` / `ITRADE_BUSINESS_QUESTION_MODEL` 提供结构兼容适配。
2. 原 Gate/原 `ITradeEntryAudit` 必须识别真实 kind `business-question`；固定事件为 `create/list/read/export/refresh/settle`。动作分别为 operate/view/view/export/operate/operate，只有 create 带 `create:true`，read/export/refresh/settle 带父 `recordId`。
3. create 的事务结果使用内部 `Prepared.id` 供原 Gate 真实 self-owned 父记录 post-check；对 HTTP 仍只返回冻结的 QuestionDetail。Gate 的 create/refresh/settle 重验原 execute/read；不是建立另一套授权。
4. 逐次保存/列表/详情/导出/模型提交前后都会调用 `snapshot.assert`；原适配必须用原 tx 对全部最多 500 个 `sourceRecordIds` 重验当前项目/企业/active/本人或分派可见性并持原父/Assignment 锁。历史只有本人，A 的 SQL 同时限定 `q.member_id` 与 `r.owner_member_id`，管理员或 Assignment 不自动拥有他人答案。
5. 快照 `asOf===to`、UTC `[from,to)` 为完整固定天数；仅本题指标且全部 ready，最多十条来源，来源标题最多一百六十字符。B9 文案版本来源 ID 允许 `generationId:revision`。适配应返回 ISO UTC 字符串及合同中精确字段，来源计数不能截断。
6. 模型固定 Agent `itrade-business-questions-v1`、Prompt `itrade-business-questions/v1`；输入仅 `questionId/questionText/snapshotJson`，后者同时限制 UTF-16 长度与 UTF-8 字节各不超过 7000，不截断事实；排除 enterprise/成员/Workspace/权限/sourceRecordIds 与链接 ID，保留时间窗口、全部选中指标及最多十条来源的标题/类型/时间/指标。
7. 原固定模型把 unknown 映射为 `failed + errorCode:MODEL_OUTCOME_UNKNOWN` 的返回可直接使用；也兼容显式 `status:unknown` / `outcomeUncertain:true`。业务投影为 failed/MODEL_OUTCOME_UNCERTAIN，刷新仍只读取原 Run；不复制成本。queued/running/unknown 的早期尝试 Trace 只验证，不固定；最终绑定真实终态 Trace，合法原成功 Run 的非法 JSON 存 failed/QUESTION_OUTPUT_INVALID，并保留原 Run/Trace。
8. 原模型调用发生在 Gate commit 之后；settle 再进 Gate，核对上下文、请求绑定、保存快照、原 Run Agent/成员/Workspace/成功状态及 Trace job/项目/能力/成功状态。parse 失败为业务失败，原 AI 成功/成本真值保持不变。
9. 总控审定 `schema-proposal.sql` 后纳入正式 Prisma/migration 并串行部署，A 没有连接数据库；问数父 kind 不应进入原六项营销/贸易统计。
10. 原错误 Filter 默认仍会把新的 `QUESTION_*` HTTP 错误码映射为既有安全通用码（409 为 VERSION_CONFLICT、503 为 HOST_UNAVAILABLE）；如需显示“来源超上限/输入超长/缺表”专用提示，由总控在原白名单扩展，不在 A 创建新 Filter。

## 验证与实际边界

通过命令（在工作区根目录）：

```sh
pnpm --filter @aij/api exec env TS_NODE_PROJECT=src/plugins/ai-itrade/business-questions/tsconfig.json node --test -r ts-node/register src/plugins/ai-itrade/business-questions/business-questions.test.ts
pnpm exec tsc --noEmit -p apps/api/src/plugins/ai-itrade/business-questions/tsconfig.json --pretty false
pnpm exec eslint apps/api/src/plugins/ai-itrade/business-questions --max-warnings=0
git diff --cached --check
```

目标测试 **15/15**，覆盖五题完整选择、同键首次快照/原 Run、同键不同题 409、空数据不调用模型、本人历史及管理员隔离、逐读来源撤权、网络后撤权拒绝、严格数值/数字叙述/非法 JSON、原 unknown 投影、非终态 Trace、审计/提交回滚、模型错误去私密、Origin 与导出提交后才发字节。
**SQL、授权锁、审计回滚、模型与 HTTP 相关场景均为替身或 Controller 直接调用，不能作为真实数据库/HTTP/供应商/页面证据。** 没有服务监听地址，没有页面变更，没有模型付费，没有私有配置读取。

准备仅执行独立工作区离线 frozen 安装（ignore-scripts）、三项本地 workspace 合同包编译、原 `prisma-schema.mjs generate`（固定端口一的编译占位 URL，脚本不读 env、不连接数据库）；未共享 node_modules。
初次全 API tsc 在合同包未编译时因缺少本地 `dist` 失败，随后补齐本地依赖产物；该全库命令不列为通过。局部检查中曾出现测试数组断言收窄、测试缺 Origin、泛型构造器比较三个问题，均已修正，最终目标测试/strict/lint 结果见上。
Git 持续打印原对象库 `._pack-*.idx` non-monotonic 警告；基线/状态/提交读取可用，没有清理或改动原对象库。

## 留给总控的验收与停止状态

- 注册和正式 `verify:task` 由总控执行；A 起点没有本卡注册，未冒充运行通过。
- 在核验隔离测试库部署后，验收实际 SQL 唯一键并发、父子/FK/不可变约束、真实 self-owned 父 post-check、同键不新增快照/原 Run、同键换题 409。
- 对原授权成功/匿名 401/无 operate 或 execute/read 403、跨企业/成员/管理员读他人失败、源停用/撤分派/角色变窄/网络等待后撤权均验证 HTTP 与审计；含 invalid-source 列表整页拒绝。
- 验收六项计数与原 B9 同口径、五题 selected metrics、真实空数据 empty 无原 Run/成本、缺表与超过五百来源明确拒绝；来源新增不改旧快照。
- 经总控原 AIJ 模型/Trace/成本查询验收合法 JSON、非法 JSON 的业务 failed 与实际成本保留、queued/running/unknown 原 Run 刷新；导出经原 fence/sink，事务/audit 失败无字节。
- 自查完成；候选仅表示代码候选。**STOP：交接后不继续写入，不改正式队列/registry，不 push；OWNER_CHECK_PENDING 由总控批次出口确认。**
