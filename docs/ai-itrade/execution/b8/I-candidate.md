# IT-B8-I 收件箱真实异步与HTTP验收工具 — 候选交接

状态：**候选工具静态验证完成，STOP / released，等待 root 集成和真实执行**。这不是 E 收件箱模块实际验收通过，不关闭 115 父卡，也不表示负责人已接收。

- Writer I；Linear865-194；Run `run_ea85fb033593`。
- Task `task_50f2fe4f6ca8`；Dispatch `ctx_d519b3b07012`；terminal `term_a613c718-f621-4c03-89bc-728ce5ed5c67`。
- 注册工作区 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B8-INAPP-HTTP`；分支 `weiyang86/ITRADE-B8-INAPP-HTTP`；起点 `8ff93eb480c20c3dd3e8660f93968e923bf4ee8b`。
- 本地候选提交标题逐字为 `IT-B8-I 收件箱真实异步与HTTP验收工具`；最终 SHA 由 worker_done 交接，不 push、不改队列或 registry。

## 复用核对与精确差异

只新增以下五个文件，无产品、schema、registry、锁文件或环境改动：

| 文件 | 用途 |
| --- | --- |
| `scripts/verification/itrade/b8-in-app/main.mjs` | root 专用真实异步链与 HTTP 验收，只有明确 `--execute` 后才加载原项目依赖、私有配置和凭据 |
| 同目录 `contract.mjs` | DTO/固定内容、原 Job 状态、报告安全投影、参数和最终状态的纯合同 |
| 同目录 `audit-fault.mjs` | 供 root 审查的精确原 AuditLog read 故障 SQL 计划，不自行执行 |
| 同目录 `contract.test.mjs` | 安全门禁、DTO、脱敏、审计限定和完整状态的 12 项纯目标 |
| 本文件 | 边界、验证和交接 |

只读核对 E 的 `in-app/{README,contract,controller,service,store}`，固定来源 `801e7b4b4124caa2c2a22f9cdd2efe6801f312d0`。复用本仓基线的 `test-config.mjs`、`test-database.mjs`、`test-seed.mjs`、enterprise-fixtures、原 `NotificationDeliveryService` / ClientAuth / AdminClientAccountStatus / PluginRuntimeAccess 与既有 B7 HTTP 脚本的合同，没有另起通知、认证或投递状态实现。

识别表及 producer 冻结来自 coordinator 邮件 `msg_7e1d0148ac7a` / `msg_6a1eba534d4b`，并只读 root 已接入的 `scripts/verification/itrade/b8-trade-recognition/main.mjs`。G 的安全报告 `records` 实际只有 `recordId/recognitionId/runId/traceId/reportId`；工具仅取 recognitionId 作排序提示，收件人、企业和项目均重新关联原数据库核验。未读任何私有配置、凭据、报告或 G 私有引用文件。

## 工具行为与真实前置

入口：`node scripts/verification/itrade/b8-in-app/main.mjs --execute`，**由 root 将来运行，Worker 未运行**。无参数、未知/重复参数均退出 2，导入模块也不触发原项目 imports/配置/DB/HTTP。

每次 SQL 和 HTTP 都复用 `withTestDatabase` 检查 55440 / `ai_itrade_test` / user / Docker 身份、容器和卷；短事务中的每条语句也重新核验。只接受 `127.0.0.1:4776/api` 与原 `127.0.0.1:4775` Origin。仅使用已存在、忽略路径、普通文件且权限 0600 的合成凭据；拒绝让 `readSyntheticCredentials` 在缺文件时创建新凭据。

工具从原 Outbox 查 `itrade:recognition-reviewed:<recognitionId>`，JOIN 已提交的人工 review、`reviewed_revision=source_revision+1`、reviewer、合成原 record、原成功 AiAgentRun/Trace，核验固定 title/body/text、scope、recipient 和原业务 CID。优先 G 安全报告涉及的真实源和已 processed 且未读源；没有真实源/表/新未读消息时为 **NOT_READY**，不插消息、不调用 provider、不创建 Outbox 或 Job、不请求模型、不重置 read_at。

只等待原 `notification:<eventId>` Job；原枚举只有 **completed** 映射为投递成功，pending/running/retry 继续等待，failed/dead/cancelled 失败，未知状态失败。核验唯一 Job、原 receipt `providerMessageId` UUID、唯一消息/幂等、Outbox processed、相同 payload/CID，以及原 `trade-document.recognition-review`（resourceId=recordId）与 `in_app_delivered` AuditLog。复用同源 G 故障 review 的原 failed AuditLog CID，检查该 CID 没有通知 Outbox/Job/交付；缺少该真实故障证据记 NOT_RUN。

正向覆盖本人精确列表/总数/DTO、纯文本详情、未读筛选、已读、重复已读 readAt 不变、read 刷新、原 logout 撤销和旧 Cookie 401、真实重新登录后原 readAt 恢复。负向覆盖匿名、真实 Admin Token 的 bearer/错误 client Cookie、真实另一合成用户访问**已存在** UUID、未知/重复 query 和非法 DTO、UUID、Origin 与 cross-site。错误响应检查 data=null/CID，并拒绝标题、正文、已知密码/Token/密钥、数据库 URL 或 SQL 异常内容。

成功列表会与原 project/recipient 的数据库列表和数量核对；不把只检查某个列表项缺席当完整隔离证据。正常 list/get/read 的原事务成功 AuditLog 核验 module/action/资源/安全 summary；首次 read changed=true，重复 changed=false。Guard/DTO 拒绝发生在 inbox 事务前，不强造不存在的成功或失败审计。

## root 显式审查开关与未覆盖

默认不会运行状态 fixture 或审计 DDL，相关项明确 NOT_RUN。root 审查后可在同一命令增加以下参数，不需要修改脚本或私有环境：

- `--reviewed-state-fixtures`：精确停用本项目原 notification 插件行，使用原 lifecycle advisory lock、原始 enabled 状态和时间戳比较；finally 精确恢复初始 status/disabled_at/updated_at，不启用原本停用项或覆盖并发变更。账号停用/启用走原 `/admin/clients/status`，真实管理员重认证，限定已核验合成 recipient，finally 只恢复原 active 状态并验证 tokenVersion 增量；**保留撤销和增量，不恢复旧 session**，验证旧 Cookie 继续 401 后重新登录。
- `--reviewed-audit-fault`：只对精确项目/recipient/消息 UUID/本次 CID 的原 `aij-notification/in_app_read` success AuditLog 故障，额外 EXISTS 验证原事件和合成 record。函数/trigger 创建与清理各为短事务，lock_timeout=1500ms / statement_timeout=4000ms；HTTP 不放在 DDL 事务里。503 必须无正文，read_at 仍 null，且无 success read 审计；finally 即使 CREATE/COMMIT 响应未知也按已证明不存在的随机名称检查和移除，残留或恢复失败记 CLEANUP_REQUIRED/FAIL。

**真实错误项目 Token 与真实已存在跨项目资源的 HTTP 拒绝均固定 NOT_RUN**：本工具没有真实第二项目发行方/会话/资源，不制造 JWT、SQL 替身或不存在 UUID 的 404 冒充。root 需另行提供真实证据或在后续明确授权范围补齐。因这两项属于强制矩阵，工具即使其他测试通过仍返回 **INCOMPLETE、exit 1**，不会把局部成功写成 PASS。缺少状态/审计开关或 G 故障源也保持不完整。

会话优先复用本工具私有 cache，并只读复用 G 的已存在会话 cache；每个必要身份只补一次登录，停用恢复/真实重登是必需例外。缓存与排他锁只在 `.local-data/ai-itrade/test/b8-in-app-*`，cache 原子写入 0600，不进报告/Git；锁存在时拒绝，不自动删他人/陈旧锁。一次运行登录总预算 6（含一次 Admin）。遇 429 保留 HTTP/CID 与安全 retryAfterSeconds 后停止，不清桶、不降低阈值、不自动重发；root 遵循原等待。

输出仅 `.artifacts/itrade-test/B8-in-app-http.json`（0600 原子写入），含安全 authored test/status/CID/Job/Event/消息/合成身份和原业务关联 ID、计数。不会输出 Cookie/Token/密码/完整 headers、正文、原始 SQL 错误或堆栈。失败请求和临时对象恢复状态保留；不为重跑删除历史业务/消息。重复验收若无新未读真实源会 NOT_READY，由 root 结合上次实际证据处理，不能 SQL 重置 read_at。

## Worker 实际验证

环境：Node `v24.21.0`，pnpm `10.0.0`。

- `node --check`：main、contract、audit-fault、contract.test 四个文件通过。
- `node --test scripts/verification/itrade/b8-in-app/contract.test.mjs`：12/12 通过。包含子进程拒绝参数验证和在本工作区无 node_modules 条件下的无副作用 import，全部安全纯目标；没有执行 `--execute`。
- `pnpm exec eslint scripts/verification/itrade/b8-in-app --max-warnings=0`：**未通过运行前置**，当前独立 worktree 无 node_modules，`Command "eslint" not found`。未共享其他工作区 node_modules，也未安装本仓依赖。
- 固定版本临时 lint：`pnpm --package=eslint@9.39.2 dlx eslint --no-config-lookup --global process --global Buffer --global console --global URL --global AbortSignal --global fetch --global setTimeout --rule 'no-unused-vars:error' --rule 'no-undef:error' scripts/verification/itrade/b8-in-app`：通过，只有这两条基础静态规则，**不冒充仓库完整 ESLint**；临时工具位于 pnpm cache，没有修改 manifest/lock/node_modules。
- `git diff --cached --check`：通过；精确新增文件见本节第一张表。

未运行 DB、Docker、HTTP、模型、迁移、故障 DDL、状态 fixture、浏览器或重型 build；本次没有已运行访问地址、生成的真实 HTTP 报告或数据库验收结论。`verify:task` 未运行：基线无本卡正式登记，且 Worker 禁止真实前置；root 按范围登记并串行执行原门禁，Worker 未改 registry/队列。

Git status/rev-parse 可用，但共用 Git object 库原有 `._pack-*.idx non-monotonic index` 提示；未改共用 object 库或其他 worktree。

## 接收与人工验收

root 接收候选后先核对五文件差异，完成 E/原 producer/schema 装配、隔离库目标保护及 G 三类真实合成识别和成功人工更正；审查本工具 DDL 与状态 fixture 后再执行一次需要的组合，避免多次消耗三条未读源。保持原异步 worker 运行，不通过本工具启动或修改服务。按真实结果修复失败后运行正式 verify:task/仓库 scoped lint，另补真实跨项目矩阵和原页面刷新/重登/1440/390/键盘证据。工具的 NOT_RUN/INCOMPLETE 不得改预期抹掉。

root 具有后续 dev 集成、DB/HTTP、registry 和队列唯一写入权；候选 Writer I 已 STOP / released，不继续产品装配或其他卡，不创建远端 Issue/PR，不 push，不关闭父卡。实际候选 SHA、检查结果及未测项通过一次 worker_done 交接。
