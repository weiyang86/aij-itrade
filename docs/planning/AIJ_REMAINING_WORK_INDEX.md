# AIJ 剩余开发执行卡索引

更新时间：2026-11-01（Asia/Shanghai，对账基线 dbbc500）
用途：把当前 AIJ 队列整理成“当前入口、已交付待验、剩余工作量、依赖顺序和可复制恢复 Prompt”。图片附件只参考其索引结构与可复制 Prompt 的呈现方式；图中轻企业务节点不是 AIJ 任务，不导入本队列。

## 当前状态对账（2026-11-01）

以下事实优先于本文件后面的旧卡片路线与估时；机器状态以 CODING_QUEUE.json 和其执行记录为准。本次只整理状态，不启动业务开发。

- **NEXT-13 / G5-01…G5-04 / AF-083…AF-086：** 四卡代码校验、标题提交与推送均有执行记录；重复的批次摘要已合并。AF-085 较早的 Git pending 行作为历史快照保留，并标注被最终提交/推送记录取代。批次负责人统一检查仍待执行。
- **NEXT-11B / AF-075…AF-079：** 五卡代码校验及 Git 收尾完成；AF-076 集成验收报告记录 8/8。批次负责人统一检查仍待执行。AF-075 的队列 Git 状态按本卡提交及 AF-076 后续提交/远端回读证据校准。
- **AF-025-A：** 队列的 2026-10-30 ownerAcceptanceRecords 明确记为负责人已接收；旧执行文档/Prompt 中的待接收文字保留为历史冲突。AF-043、AF-058 浏览器观察仍为未执行，不表示观察通过。
- **NEXT-01：** PROPOSED_NOT_AUTHORIZED；单卡代码校验不等于批次授权或负责人接收。**NEXT-06：** 队列写有 owner check complete，但没有明确接收记录；不推断已接收。其他批次同样不得从代码、提交或推送推断负责人验收。
- **G19：** G19-00 决策已记录；G19 业务实现没有单独授权或正式 AF 编号。开始实现前仍需确定允许字段/敏感数据范围、脱敏与 Trace 保留、DeepSeek 数据处理与 SecretRef、10 元预算周期/超限动作，以及是否授权真实 Provider 调用。
- **Git 对账基线：** dev / HEAD dbbc500368742eb685a2090a475af5e6e43252c5。普通 .git/index 未恢复并保持原 SHA；本次使用独立 sidecar 索引。开工基线记录 origin/dev 与 HEAD 同 SHA；普通沙箱的 live SSH 查询返回 Operation not permitted，经已授权的本机权限路径提交前重读 exit 0，origin/dev 仍与 parent HEAD 相同。推送后回读结果见交付回执。

> 下方详细卡片路线、估时和 Prompt 是 2026-10-31 的规划快照，可能包含已完成卡片；仅供历史范围追溯，不作为当前入口或剩余工时。开始新任务前重新核对机器队列与执行记录。
## 历史入口快照（2026-10-31；以下路线及估时不作为当前入口）

**当前连续开发批次为 NEXT-12。** 负责人已明确授权按队列顺序持续执行 NEXT-12 至 NEXT-19；机器队列的 `continuousQueueRun` 保存了授权范围和冻结范围。G14-01/AF-080 已 `CODE_VERIFIED`、按队列标题提交并快进推送；当前卡为 G14-02/AF-081，AF-082 已分配。NEXT-13 至 NEXT-19 尚未分配正式 AF 编号，必须在各卡开始时重新检查注册表、确认空闲后登记。

**当前直接入口：G14-02/AF-081。** 每张卡真实校验、执行记录和队列状态更新通过后，按队列精确任务标题提交；仅在 `dev` 可安全快进且远端 SHA 可回读时推送。卡片提交或推送不代表负责人验收/接收。然后严格按队列顺序继续 NEXT-12 收尾及 NEXT-13、NEXT-14、NEXT-15A、NEXT-15B、NEXT-16、NEXT-17、NEXT-17B、NEXT-18A、NEXT-18B、NEXT-18C、NEXT-19。不能因为分支依赖看似独立而跳过队列顺序或失败的依赖。

NEXT-19 只含 G19-00 决策卡。负责人需要提供场景、用户/权限、数据边界、Provider/模型、成本上限和验收样本；G19-00 完成后停止。没有这些输入时如实记录决策阻塞，不生成 G19 业务实现。

## 本次基线与资料冲突

连续开发开始时记录的 Git 基线：`dev`，HEAD `6fffbd78988c81f637952fddec1614f2e1db57c2`；当时本地 `origin/dev` 跟踪引用相同。该快照保存在 `.artifacts/continuous/2026-10-31-to-G19/`。本次重新整理时没有读取远端，因此本文不宣称当前远端仍与本地同步。最近一次 `git diff --check` 退出码 0。工作区现有差异分为继承规划差异与 AF-080 本地进行中差异：

- 继承的已修改文件：`README.md`、`docs/current/CURRENT_STATE.md`、`docs/current/RELEASE_PROFILES.md`、`docs/planning/CODING_QUEUE.json`。
- 继承的未跟踪规划文件：`docs/planning/REMAINING_WORKLOAD.md`、`docs/planning/AIJ_REMAINING_WORK_INDEX.md`。
- AF-080 卡片差异：`scripts/verification/registry.mjs`，通知模板/Provider 合同、测试、校验前置脚本和 `docs/execution/AF-080.md`。最终注册校验及质量门禁已通过；卡片提交 `b35139d` 并快进推送，远端回读一致。
- 本次规划索引维护改动只涉及本索引和过期摘要提示。随后 AF-080 的独立执行更新另见 `docs/execution/AF-080.md`、`CURRENT_STATE.md` 和队列；不要把规划索引纳入 AF-080 卡片提交。

以队列的当前 `proposedBatches`、`activeRun`、`continuousQueueRun`、各卡执行记录和负责人最新指示为准。本次确认的主要冲突/注意事项：

1. AF-079/G13-04C 已完成，不能再作为下一卡。AF-080/G14-01 已 `CODE_VERIFIED`、提交并推送；队列当前卡为 G14-02/AF-081，NEXT-12 状态为 `AUTHORIZED_IN_PROGRESS`。
2. CURRENT_STATE 顶部、旧剩余工作量摘要和旧 Prompt 仍有 NEXT-11B 或“NEXT-12 未授权”的历史文字。保留其历史，不把它当当前状态；本索引覆盖过期规划摘要。
3. AF-025-A 的顶层负责人验收记录与 NEXT-03 嵌套历史摘要仍有冲突。本轮不裁决、不覆盖，保留负责人记录的原状态；不得从 NEXT-12 继续开发推断 AF-025-A 已接收。
4. 队列 `automationState.status` 仍为 `NOT_CONFIRMED`。连续开发授权与当前聊天可恢复，不等于后台定时执行器已经部署或运行。
5. 旧冻结快照记录的是此前截止在 NEXT-11B 的范围。当前队列已增加独立的 NEXT-12 至 NEXT-19 连续授权记录；保留旧快照作为历史，不重写过去的授权记录。
6. NEXT-12 的 AF-080 至 AF-082 已分配；其他批次的正式 AF 编号仍待开始时检查注册表并分配。`AUTHORIZED_WAITING_DEPENDENCY` 代表已纳入连续授权，不代表依赖已完成或代码已验证。

## 已交付但仍需负责人处理的事项

| 范围 | 队列状态 | 后续动作 |
| --- | --- | --- |
| UI-1 / AF-026–AF-029 | `OWNER_CHECK_PENDING` | 负责人统一验收；不重跑已验证开发卡。 |
| UI-2 / AF-030–AF-033 | `ACCEPTED` | 已接收；不重开，除非负责人另行提出优化卡。 |
| NEXT-01 / G6-01…04 / AF-035–AF-038 | 批次 `PROPOSED_NOT_AUTHORIZED`，卡片已代码验证 | 不将单卡校验误写成批次授权/接收；由负责人决定是否归档验收状态。 |
| NEXT-02 / AF-042–AF-044 | `ACCEPTED_BY_OWNER_2026-10-30` | 已接收；AF-043 浏览器/loopback 观察未执行，仍不是浏览器通过证据。 |
| NEXT-03 / AF-039–AF-041 | 整批统一检查待处理 | AF-039 仅代码交付被确认；批次/人工验收仍按队列处理。AF-025-A 状态另有上述冲突。 |
| NEXT-04 / AF-045–AF-048、NEXT-05 / AF-049–AF-052 | `CODE_VERIFIED_OWNER_CHECK_PENDING` | 负责人统一检查；不重复编码。 |
| NEXT-06 / AF-053–AF-056 | `CODE_VERIFIED_OWNER_CHECK_COMPLETE` | 队列只表示检查完成；没有据此推断正式接收。 |
| NEXT-07 / AF-057–AF-058 | `ACCEPTED_BY_OWNER_2026-10-30` | 已接收；AF-058 浏览器观察未执行，不等于观察通过。 |
| NEXT-08 / AF-059–AF-062、NEXT-09 / AF-063–AF-065、NEXT-09B / AF-066 | 代码已验证/已推送，统一负责人检查待处理 | 负责人统一检查；不重做兼容矩阵或包交付。 |
| NEXT-10 / AF-067–AF-070、NEXT-10B / AF-071–AF-072、NEXT-11A / AF-073–AF-074 | 代码已验证/已推送，负责人检查待处理 | 负责人统一检查；插件和项目生成能力已有代码交付。 |
| NEXT-11B / AF-075–AF-079 | `OWNER_CHECK_PENDING` | 五个正式任务号均已代码验证并推送，父级 AF-076 端到端验收也已 8/8；待负责人统一检查。 |

## 剩余开发卡（含进行中）

以下列表来自队列 `proposedBatches` 与 `REMAINING_TASK_PROMPTS.md`。NEXT-12 的 AF-080–AF-082 已分配；其余正式 AF 编号须在卡片开始时检查未占用后分配。估时合计 **73–96 有效工程小时**，包含 G19 场景决策卡，不含场景决定后的高级 AI 实现暂估 28–44 小时。估时是范围估算，不是工期承诺，也没有扣除当前 AF-080 已投入但未结项的时间。

| 顺序 | 批次 / 卡别名 | 估时 | 依赖 | 唯一 owner / 定向源码入口（需开卡复核） | 范围与状态 |
| --- | --- | ---: | --- | --- | --- |
| 1 | NEXT-12 / G14-01…03 / AF-080…082 | 8–10h | NEXT-05、NEXT-10B | `aij-notification`；只读源 `qingqi-ai-consultant/apps/api/src/plugins/aij-notification/**`；目标 `apps/api/src/plugins/aij-notification/**` + `apps/api/src/async-runtime/**` | Provider/SecretRef/安全模板；Outbox 幂等、重试、状态 owner；受控配置入口。`AUTHORIZED_IN_PROGRESS`；AF-080 已验证/推送，AF-081 当前 |
| 2 | NEXT-13 / G5-01…04 | 8–10h | NEXT-03、NEXT-12 | 客户身份 owner；只读源/目标 `apps/api/src/client-auth/**`；依赖 `apps/api/src/secret-center/**`、通知端口 | 注册、验证令牌、找回密码、旧会话失效和真实闭环。`AUTHORIZED_WAITING_DEPENDENCY` |
| 3 | NEXT-14 / G6-05…08 | 8–10h | NEXT-03、NEXT-13 | 客户管理 API 与 Web 页面 owner；只读候选 `qingqi-ai-consultant/apps/web/app/admin/assets/members/**`；目标按现有路由/菜单契约定向核实 | 客户列表/详情、会话与同意查看/撤销、权限和去敏验收。`AUTHORIZED_WAITING_DEPENDENCY` |
| 4 | NEXT-15A / G15-01…02 | 6–8h | NEXT-05、NEXT-10B | `aij-ai`；只读候选 `qingqi-ai-consultant/apps/api/src/ai/**`、`plugins/aij-ai/**`；目标组合 `apps/api/src/async-runtime/**`、`apps/api/src/secret-center/**` | Provider 合同、SecretRef/预算 fail-closed、异步执行状态。`AUTHORIZED_WAITING_DEPENDENCY` |
| 5 | NEXT-15B / G15-03…04 | 6–8h | NEXT-15A | `aij-ai` 的 Trace/Cost 唯一 owner；源/目标入口沿用 NEXT-15A 已核定目录 | Trace、Cost 真值、脱敏、失败/重试/幂等回归。`AUTHORIZED_WAITING_DEPENDENCY` |
| 6 | NEXT-16 / G16-01…04 | 10–12h | NEXT-15B | `aij-ai` 管理 API + Web；目标候选 `apps/api/src/plugins/aij-ai/**`、`apps/web/app/plugins/aij-ai/**` | AI 管理、Trace/Cost 查询、权限/预算/插件关闭组合门禁。`AUTHORIZED_WAITING_DEPENDENCY` |
| 7 | NEXT-17 / G17-01…03 | 10–12h | NEXT-05、NEXT-10B | Integration owner；只读源 `qingqi-ai-consultant/apps/api/src/integration-center/**`；目标 `apps/api/src/integration-center/**` + AsyncRuntime/SecretCenter | 通用 Integration、签名/时间窗/防重放/幂等和管理入口。`AUTHORIZED_WAITING_DEPENDENCY` |
| 8 | NEXT-17B / G17-04 | 2–4h | NEXT-17 | 沿用 Integration 与 SecretRef 唯一 owner；不得复制 Service | SecretRef 轮换、Connector 停用与进行中事件策略。`AUTHORIZED_WAITING_DEPENDENCY` |
| 9 | NEXT-18A / G18-01…02 | 6–8h | NEXT-05、NEXT-10B | `aij-payment`；只读源 `qingqi-ai-consultant/apps/api/src/plugins/aij-payment/**`；目标 `apps/api/src/plugins/aij-payment/**` | 支付合同、订单/尝试/交易唯一 owner、服务端金额和幂等。`AUTHORIZED_WAITING_DEPENDENCY` |
| 10 | NEXT-18B / G18-03…04 | 6–8h | NEXT-18A | 沿用 aij-payment 的回调/交易状态 owner；Web 路由需按现有权限目录核实 | 回调签名/重放、状态查询、人工退款申请入口。`AUTHORIZED_WAITING_DEPENDENCY` |
| 11 | NEXT-18C / G18-05 | 2–4h | NEXT-18B | 沿用 aij-payment 对账 owner；只读源仍为支付插件与 `payment-center` 测试 | 合成轨迹对账、差异处理和审计。`AUTHORIZED_WAITING_DEPENDENCY` |
| 12 | NEXT-19 / G19-00 | 1–2h | `OWNER_SCENARIO_DECISION` | 决策文档/负责人场景输入；不指定业务源码入口 | 只做高级 AI 场景、用户/数据边界、成本和验收集决策。`AUTHORIZED_WAITING_DEPENDENCY`；需负责人输入 |

估时口径：队列只给批次区间，没有可靠的逐卡时数拆分，因此本文不虚构单卡估时；每卡仍受根规则的4有效工程小时上限约束，超过先拆卡。详细成功/拒绝验收点直接沿用原 Prompt 清单。

源码入口是核查起点，不等于这些能力已迁入目标。新 API、包或页面只能归属于经审定的唯一 owner；轻企路径只读。每个批次都有可复制 Prompt，各卡详细范围/验收清单见 `REMAINING_TASK_PROMPTS.md` 对应标题。附件图中的“09–33”不是本队列编号或授权项。

### 依赖路线

```text
NEXT-12 通知 ──> NEXT-13 注册/找回 ──> NEXT-14 客户管理页

NEXT-15A AI 执行 ──> NEXT-15B Trace/Cost ──> NEXT-16 AI 管理

NEXT-17 Integration ──> NEXT-17B 凭据轮换

NEXT-18A 支付合同/订单 ──> NEXT-18B 回调/管理 ──> NEXT-18C 对账

负责人提供 G19 场景输入 ──> NEXT-19 决策卡 ──> 另行拆解、估时、授权 AI 实现
```

虽然 G15、G17、G18 在依赖图上是独立分支，本次持续授权要求严格按队列顺序推进，不自行调整优先级。通知 live、真实付费模型、真实支付/退款和第三方接入不能由自动校验代触发。

## 可复制的批次启动 Prompt

负责人已授权当前执行器按队列顺序持续推进 NEXT-12 至 NEXT-19。以下 Prompt 是**中断恢复/单批交接模板**，不能用来重复启动第二个 Writer；使用时先查当前活跃卡并只恢复下一张未完成卡。AF-080…082 已在队列登记；其余正式 AF 编号必须在各卡开始时检查未占用后分配。若队列、执行记录、依赖、owner 或 Git 现场冲突，先保留证据并停止，不覆盖历史。

### 当前连续续跑恢复 Prompt

```text
恢复当前 AIJ 连续开发任务。范围仅限 CODING_QUEUE.json 的 continuousQueueRun 快照所列 NEXT-12 至 NEXT-19，按队列顺序继续下一张未完成卡；不得创建并行 Writer 或重复自动化。先读取 AGENTS.md、队列、当前执行卡记录、CURRENT_STATE、实际 package.json 与 Git 基线。已完成卡不重跑，待验/已接收记录不推断、不改写。

逐卡核对依赖、owner 和正式 AF 编号；只在编号注册表确认未占用后分配。注册真实校验，运行真实成功/拒绝路径和适用 lint、typecheck、Prisma、DB/HTTP/队列/构建门禁；失败修复后重跑。每卡更新执行记录和队列；校验通过后按队列精确标题提交，仅隔离该卡差异，并在 dev 可快进且远端 SHA 可回读时推送。不强推、不改 main、不发布/部署，不连接轻企、不写共享/正式数据库、不清库、不停无关服务、不触发真实短信/付费模型/支付。

达到单卡4小时、单批4卡/12小时、owner/依赖/环境硬阻塞时停止并报告；不得跳卡。执行到 G19-00 后只整理场景决策，等负责人提供场景、用户/权限、数据边界、Provider/模型、成本和验收集；G19 业务实现需另行决策授权。负责人验收/接收保持其真实状态。
```

以下各批 Prompt 可用于单批恢复/交接；本聊天持续授权仍以 `continuousQueueRun` 为准。

### NEXT-12：通知插件与受控投递（G14-01 至 G14-03，8–10h）

```text
继续 AIJ 队列 NEXT-12，仅执行 G14-01、G14-02、G14-03。Codex 是唯一 Writer，不使用 Trea，不创建并行 Writer。开始前读取 AGENTS.md、CODING_QUEUE.json、REMAINING_TASK_PROMPTS.md、CURRENT_STATE、相关执行记录和实际 package.json；核对 dev/HEAD/status/diff 并保存基线。确认 NEXT-05、NEXT-10B 的实现依赖和通知数据 owner；核对并分配未占用的正式 AF 编号，不猜号。

按队列定义实现通知 Provider contract、SecretRef/模板校验和缺凭据 fail-closed；复用唯一 Outbox/队列与通知状态 owner，完成幂等、重试/退避和受控状态管理。运行注册的真实 verify、DB/队列/HTTP 成功及拒绝路径、lint/typecheck 和受影响构建；失败修复并重跑。Provider fixture 只证明协议，不证明真实送达；不得自动发短信、客户邮件或调用真实付费渠道。

每卡更新 docs/execution/AF-编号.md 和队列，未验证项目保持未完成；记录人工步骤、隔离和服务状态。所有必需校验通过后按队列精确标题逐卡本地提交；本授权同时允许仅在 dev 远端可快进时推送，并回读 origin/dev SHA。不强推、不改 main、不发布/部署，不把代码通过或 Git 同步写成负责人接收。整批完成或硬阻塞即停止，不接下一批。
```

### NEXT-13：客户注册、验证和找回（G5-01 至 G5-04，8–10h）

```text
继续 AIJ 队列 NEXT-13，仅执行 G5-01 至 G5-04。Codex 唯一 Writer，无 Trea/并行 Writer。开始先核对当前队列和 Git 基线、前置 owner、NEXT-03 与 NEXT-12 CODE_VERIFIED 证据；现场状态冲突就停止。确认正式 AF 编号空闲后登记，不预填号码。

实现匿名注册/DTO/身份去重、用途绑定且只存哈希的一次性验证令牌、限流、找回密码和旧会话失效；匿名请求不得赋予管理员或 Workspace 权限，响应不得暴露账号是否存在，错误/日志不得出现明文 token。真实隔离 DB/HTTP 覆盖重复身份、过期/重放/错用途、限流、验证后启用、找回及旧会话拒绝。短信/邮件只用离线 Provider fixture，不能声称 live 送达；真实发送留给负责人。

注册真实 verify，运行 lint/typecheck 和受影响 API/Web 构建，失败修复重跑。逐卡更新 docs/execution/AF-编号.md、队列及必要的 CURRENT_STATE；全部门禁通过后按精确标题本地提交，并仅在 dev 可快进时推送、回读 SHA。不强推、不改 main、不发布/部署、不推断负责人接收；完成或阻塞后停止。
```

### NEXT-14：客户基础管理页（G6-05 至 G6-08，8–10h）

```text
继续 AIJ 队列 NEXT-14，仅执行 G6-05 至 G6-08。Codex 唯一 Writer，不使用 Trea/并行 Writer。先核对队列、Git 基线、NEXT-03/NEXT-13 的 CODE_VERIFIED 依赖和现有 API/页面 owner；冲突或缺接口时停止，不复制第二份 Service。现场分配未占用 AF 编号。

只消费后端已存在的客户管理 API，实现客户列表、详情/状态、会话与同意记录视图及受控撤销。用真实管理员账号和浏览器/HTTP/DB 检查普通与高权限矩阵、分页、敏感字段去敏、会话撤销只影响本项目、同意可追溯；API 无权必须 403，隐藏按钮不能替代服务端授权。不要增加未批准的全量导出、账号删除或身份重置。

登记实际页面/HTTP/DB测试，运行 verify、lint/typecheck 与 Web/API 受影响构建；失败修复并重跑。逐卡写执行记录与队列；人工浏览器未实际操作就标待验。校验通过后按精确标题逐卡提交，只有本授权下远端可快进才推送并回读 SHA。不强推、不部署，不把代码结果写成负责人验收。整批完成或硬阻塞即停止。
```

### NEXT-15A：AI Provider 合同与异步执行（G15-01 至 G15-02，6–8h）

```text
继续 AIJ 队列 NEXT-15A，仅执行 G15-01、G15-02。Codex 唯一 Writer；先核对队列、Git 基线、NEXT-05/NEXT-10B 依赖和现有队列/插件/SecretRef owner，确认正式 AF 编号未占用再分配。

实现通用 AI Provider/模型合同、SecretRef、能力开关与预算 fail-closed，以及异步执行的幂等、取消、超时和状态机。复用现有 Runtime/Queue/插件生命周期 owner，不创建第二账本或平行 Service。离线 Provider fixture 只验协议，禁止配置或调用真实付费模型。真实 DB/队列覆盖合法执行、重复请求、取消、超时、预算/插件关闭/缺密钥拒绝和恢复。

为卡注册真实 verify 并运行 lint/typecheck、Prisma validate/generate（仅有 Schema 改动时）和受影响构建。失败修复后重跑；逐卡更新记录/队列，校验通过后按精确任务标题本地提交；本 prompt 授权 dev 可快进时推送并回读 SHA。不强推、不发布/部署、不声称真实模型接入或负责人验收。完成或硬阻塞停止。
```

### NEXT-15B：AI Trace、Cost 真值与失败回归（G15-03 至 G15-04，6–8h）

```text
继续 AIJ 队列 NEXT-15B，仅执行 G15-03、G15-04，前提 NEXT-15A 已 CODE_VERIFIED。Codex 唯一 Writer。开始核对实时队列、正式 AF 编号空闲、基线和 NEXT-15A 执行记录；owner 不明确则停止。

实现 Trace 关联、输入输出脱敏、失败分类及成本真值唯一 owner/幂等约束；成本不能从日志推算，也不能有第二套账本。使用 Provider 离线 fixture + 真实隔离 DB/队列，覆盖成功、失败、超时/重试、预算拒绝、Trace 关联、敏感字段去除和 Cost 幂等。不得调用真实付费模型。

登记并运行真实 verify、lint/typecheck、适用 Prisma 与 API/Web 构建；失败修复并完整重跑。更新执行记录和队列，全部通过才按精确标题本地提交，并仅在本 prompt 授权的 dev 快进条件满足时推送、回读 SHA。人工/真实 Provider 验收留待负责人，不强推、不发布或部署；完成后停止。
```

### NEXT-16：AI 管理与组合门禁（G16-01 至 G16-04，10–12h）

```text
继续 AIJ 队列 NEXT-16，仅执行 G16-01 至 G16-04，依赖 NEXT-15B CODE_VERIFIED。Codex 唯一 Writer。开始核实队列、Git 基线、AF 编号空闲、前置状态和唯一 Service/数据 owner。

实现 Provider/模型配置与权限管理、Trace/Cost 查询及组合验收。页面/API 只显示 SecretRef 与已配置状态，绝不回显密钥或模型 payload；API 本身强制 RBAC、预算和插件状态，停用后 fail-closed。用合成 Trace/Cost 和真实 DB/HTTP 覆盖分页过滤、普通角色 403、授权成功、审计去敏、撤权/停用即时生效、Provider 缺失/超预算/队列失败和恢复。禁止真实模型调用。

注册本卡真实验证，执行 lint/typecheck、适用 Prisma 与 API/Web build；失败修复后重跑。每卡更新执行记录与队列。通过后按精确标题逐卡本地提交；在本 prompt 授权且 dev 可快进时推送并回读 SHA。不强推、不部署、不把自动检查写成负责人接受。批次完成即停止。
```

### NEXT-17：通用 Integration（G17-01 至 G17-03，10–12h）

```text
继续 AIJ 队列 NEXT-17，仅执行 G17-01 至 G17-03。Codex 唯一 Writer。先读队列、Git 基线、NEXT-05/NEXT-10B 实际依赖、包/API owner 和正式 AF 编号注册表；缺项或冲突停止。

只实现通用 Integration contract：connector manifest/allowlist/scope/SecretRef、服务端 webhook 签名与时间窗验证、防重放、幂等入站记录、失败重试/操作查询和受控权限入口。不加入特定客户业务；密钥只经 SecretRef。真实隔离 DB/HTTP 覆盖错误签名、过期、重放、重复事件、合法合成回调、权限拒绝和审计去敏。外部 live URL/凭据缺失时记录待人工，不联系第三方。

逐卡登记 verify，运行 lint/typecheck、适用 Schema 校验与受影响构建；失败修复并重跑。执行记录/队列记录完整后按精确标题本地提交，并在本授权的 dev 可快进条件满足时推送、回读 SHA。不强推、不发布/部署；批末停止。
```

### NEXT-17B：Integration 凭据轮换与停用（G17-04，2–4h）

```text
继续 AIJ 队列 NEXT-17B，仅执行 G17-04，依赖 NEXT-17 CODE_VERIFIED。Codex 唯一 Writer。核对现场队列、AF 编号可用性、基线及 Integration/SecretRef 唯一 owner。

只用合成 SecretRef 验证轮换：下次处理读取新引用，历史明文不入库/日志；connector 停用对新请求 fail-closed，并明确 in-flight 事件完成/拒绝语义。真实隔离 DB/HTTP 覆盖轮换前后、缺引用、停用、恢复、权限拒绝及审计。不得连接第三方或使用真实凭据。

登记真实 verify 并执行 lint/typecheck、适用 Schema/build；失败修复重跑。更新执行记录和队列，全部通过后按精确标题本地提交；按本 prompt 明确授权且 dev 可快进时才推送/回读 SHA。不得强推、发布或部署，结束后停止。
```

### NEXT-18A：支付合同与订单创建（G18-01 至 G18-02，6–8h）

```text
继续 AIJ 队列 NEXT-18A，仅执行 G18-01、G18-02。Codex 唯一 Writer；开始先核对队列、基线、NEXT-05/NEXT-10B、数据库/支付状态 owner 和正式编号。

建立通用支付 Provider contract 及订单/支付尝试/交易的唯一 owner；创建请求金额、币种、身份和幂等键均由服务端校验，不接受客户端越权指定。使用离线 Provider fixture 只验证协议；禁止联系生产 Provider、真实付款或退款。真实隔离 DB/HTTP 覆盖合法订单、非法金额/身份、重复幂等请求、缺配置 fail-closed 和权限拒绝。

注册真实 verify；运行 lint/typecheck、适用 Prisma validate/generate、API/Web 构建；失败修复重跑。更新每卡执行记录和队列。通过后按精确标题本地提交；本 prompt 授权范围内仅当 dev 可快进才推送并回读 SHA。不得强推、发布、部署或宣称真实收单，完成即停止。
```

### NEXT-18B：支付回调、管理查询与人工退款入口（G18-03 至 G18-04，6–8h）

```text
继续 AIJ 队列 NEXT-18B，仅执行 G18-03、G18-04，依赖 NEXT-18A CODE_VERIFIED。Codex 唯一 Writer。先重核当前队列、AF 编号空闲、基线和唯一支付状态 owner。

实现回调验签/时间窗/防重放/幂等状态机、审计去敏及 RBAC 管理查询。退款入口只建立经授权的人工申请/状态，不自动触发资金操作。用合成 Provider fixture + 真实隔离 DB/HTTP 覆盖错误签名、过期、重复回调、合法状态跃迁、重复请求、普通角色拒绝和申请审计。禁止真实付款、退款和生产 Provider 连接。

注册并执行真实 verify、lint/typecheck、适用 Schema 与 API/Web build；失败修复后重跑。更新执行记录/队列；通过后按精确标题本地提交，并仅在 prompt 授权且 dev 可快进时推送回读 SHA。不强推、不部署，结束后停。
```

### NEXT-18C：支付对账与差异处理（G18-05，2–4h）

```text
在既有连续授权内继续 AIJ 队列 NEXT-18C，仅执行 G18-05；先确认 NEXT-18B 已 CODE_VERIFIED。Codex 唯一 Writer。核验 live 队列、正式编号空闲、基线与支付/对账唯一 owner。

只用合成 Provider 记录实现/验证匹配、缺失、重复、金额不符及状态不一致；对账结果由唯一 owner 管理，差异需授权人工处理且留下审计，不能用回调覆盖已核实交易真值。真实隔离 DB/HTTP 覆盖各类差异、幂等、普通角色拒绝和处理追踪。不得扣款、付款、退款或连接真实 Provider。

运行已注册真实 verify、lint/typecheck、适用 Prisma/build；失败修复重跑。记录每条命令退出码与证据，更新执行记录/队列。全部通过才按精确标题本地提交，并按本 prompt 授权且可快进时推送/回读 SHA；不强推、不发布/部署。完成后停止。
```

### NEXT-19：高级 AI 场景决策（G19-00，1–2h，仅决策）

```text
在既有连续授权内，且负责人场景输入齐备后执行 AIJ 队列 NEXT-19 的 G19-00 决策卡；仅整理产品范围，不实现 AI 业务或连接 Provider。Codex 唯一 Writer。开始读取队列、规划文档和当前 AI 能力边界；正式 AF 编号仅在确认空闲后登记。

请先由负责人提供/确认至少一个业务场景、目标用户和权限、允许输入输出与数据来源、是否涉及个人/客户敏感数据、候选 Provider/模型或明确暂不选型、成本/速率上限、必须人工确认的动作、质量评测样本与通过阈值、失败降级方式，以及是否属于 aij-ai-standard。缺少这些输入时列为决策阻塞，不虚构场景。交付场景决策说明、风险/待定项和经批准后才能拆出的实现卡；本卡不写实现、不调用模型、不发真实数据。

更新本卡执行记录和规划队列；只运行文档/配置适用的校验。负责人未明确授权前不实现后续 AI 场景、不发布。结束后停止。
```

## 共同执行规范

上面各 Prompt 应结合当前根 `AGENTS.md` 执行，并遵守以下持续有效的要求：

- One Issue / One Writer；只在负责人明确授权的批次内逐卡推进。单卡预计超过 4 有效工程小时先拆分；单批默认不超过 4 卡/12 小时。
- 开工时重新读队列、执行记录和 `package.json`，保存真实 Git 基线；保留全部继承差异。图片、旧规划摘要和旧自动化消息都不能替代当前队列证据。
- 每卡先核查正式 AF 编号空闲、依赖、唯一 owner，再实现和注册实际测试；真实 DB/HTTP/文件/队列场景必须实际运行。失败须修复重跑；缺凭据或环境时如实阻塞。
- 每卡更新 `docs/execution/AF-编号.md` 和 `CODING_QUEUE.json`；状态/契约变更时同步 `CURRENT_STATE.md` 或相应契约文档。未做的人工验收、第三方 live 和 owner 接收必须保持待执行。
- 校验全部通过后才按队列精确标题本地逐卡提交；只有该次负责人 Prompt 明确授权时才推送。推送需确认 `dev` 可快进并回读远端 SHA。不强推、不更改 `main`、不发布或部署。
- 原轻企仓库和数据库只读；本库数据库先做目标保护，只用隔离合成数据；不 reset/drop/down -v/清卷，不停止无关服务，不把真实凭据放进日志或执行记录。

## 本索引不做的事

本次只更新规划索引和旧摘要的过期提示；没有改 `CODING_QUEUE.json`、`CURRENT_STATE.md`、执行记录或源码，也没有运行服务、数据库或测试。本文不会改变任务授权、卡片依赖、负责人验收状态或自动化部署状态。发行许可、发布渠道和支持平台仍待负责人决定；本连续开发范围不包含 publish、部署、公开分发或许可证认定。

## 资料来源

- [机器可读队列](CODING_QUEUE.json)（本次现场基线：`dev@6fffbd78988c81f637952fddec1614f2e1db57c2`）
- [队列原始 Prompt 与范围](REMAINING_TASK_PROMPTS.md)
- [当前状态](../current/CURRENT_STATE.md)（存在早期摘要；按最新执行卡与队列核对）
- [NEXT-11B / AF-076 执行记录](../execution/AF-076.md)
- [NEXT-12 当前卡 / AF-080 执行记录](../execution/AF-080.md)
- [AF-077](../execution/AF-077.md)、[AF-078](../execution/AF-078.md)、[AF-079](../execution/AF-079.md)
