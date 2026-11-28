# IT-B8-G 贸易识别真实HTTP验收工具候选

状态：TOOL_CANDIDATE / ROOT_REAL_ACCEPTANCE_NOT_RUN。Writer G 已完成本片实现与允许的本地检查，交接后明确 STOP；本地候选提交不代表 IT-187 Done、CODE_VERIFIED、负责人接收或正式运行通过。

## 边界与来源

- Linear865-192；Task `task_2f49ef16690e`；Dispatch `ctx_cb462baa2ea0`；Run `run_ea85fb033593`。
- Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B8-TRADE-HTTP`；分支 `weiyang86/ITRADE-B8-TRADE-HTTP`；起点 `8ff93eb480c20c3dd3e8660f93968e923bf4ee8b`。
- A 只读候选来源 `024b508fdc2b058fa3bd69e989f2ea3752ff269d`：`trade-recognition/{README.md,recognition.dto.ts,recognition-output.ts,trade-recognition.service.ts,trade-recognition.controller.ts,schema-proposal.sql}`。未修改 A 工作区或任何产品文件。
- 复用本仓既有 `test-config.mjs` 的 `loadTestState`、`test-database.mjs` 的 `withTestDatabase`、`test-seed.mjs` 的 `readSyntheticCredentials`，以及 enterprise fixture 的真实成员、Workspace、Enterprise 与 Role 归属；未另建身份、权限、会话、Run、Trace 或预算账本。
- 参考既有 `marketing-generation-http.mjs`、`b7-trade-reports-http.mjs` 的真实 HTTP/SQL 验收约定。报告 v2 合同来自总控消息 `msg_451c81834b80`，不沿用旧“未进行AI识别”标题作成功条件。

## 精确差异

仅新增以下四个文件，无 registry、schema、锁文件、共享脚本或产品改动：

| 文件 | 内容 |
| --- | --- |
| `scripts/verification/itrade/b8-trade-recognition/main.mjs` | 总控执行入口；真实 HTTP/PG/原模型/人工版本/原报告/拒绝与审计原子性验收 |
| `scripts/verification/itrade/b8-trade-recognition/contract.mjs` | 无配置和 IO 的参数、固定合成资料、引用绑定、精确 quote/UTF-16 与人工复核断言 |
| `scripts/verification/itrade/b8-trade-recognition/contract.test.mjs` | 无私有读取的导入/拒绝入口、严格参数、UTF-16、输出及固定三 key 安全目标 |
| `docs/ai-itrade/execution/b8/G-candidate.md` | 本交接 |

## 总控运行合同

只在已核验的业务宿主运行，下列两条均 **未由 Worker 执行**：

```sh
node scripts/verification/itrade/b8-trade-recognition/main.mjs --execute --live-models
node scripts/verification/itrade/b8-trade-recognition/main.mjs --execute
```

第一条才允许首次创建三类纯合成 text trade-document、模型 admission 与人工 review。三类为 contract / packing-list / invoice，分别由 A 运营、A 普通用户、跨 B 企业的既有 A 管理员创建；每份约数百字符，硬限 6000 UTF-16，实际输入为原持久化版本。执行前须具备 A 集成、总控的 6000 字桥接、原 Agent `itrade-trade-recognition-v1`、Prompt `itrade-trade-recognition/v1`、原执行配置/额度/授权、识别表和原 Report v2 适配。脚本不安装、seed、migrate、启动服务或补授权。

每条 SQL 和每次 HTTP（含 GET、会话探测、登录、下载及故障清理）均重新经过 `withTestDatabase` 校验 55440、`ai_itrade_test` 数据库和账号、16 系版本、原身份标签、本地容器和卷。HTTP 仅 `127.0.0.1:4776/api`，Origin 仅 `127.0.0.1:4775`；禁止重定向。缺私有凭据直接拒绝，调用已有读取接口前先确认文件存在、忽略、600 权限及非符号链接，避免接口隐式生成账号。

持久引用在忽略本机文件 `.local-data/ai-itrade/test/b8-trade-recognition-reference.json`；会话仅在同目录 `b8-trade-recognition-sessions.json`；均原子替换并 chmod 600。三 key 从实例和类型稳定派生，先写 intent 再请求；不更换 key、不另建第四个原 Run，不清 Run、预算、限流或源历史。若响应丢失，从原合成版本、识别幂等绑定及原 Run 的 scope/key 交叉恢复，不假设 HTTP 失败等于未收费。独占锁 `b8-trade-recognition.lock` 不自动移除陈旧项，需总控核实无存活运行后处理。

默认 `--execute` 先要求三份已 succeeded、已解析、已 review 的原证据；未具备则失败，不用 refresh 绑定未绑定请求，也不轮询 queued/running 原 Run。默认使用原成功 Run 的只读 refresh、原 key 冲突验证与原报告版本幂等 POST，并重读持久化 CID 证据；新 review/新报告/新模型均不得偷偷补齐。所有首次和不确定重试都只能由显式 `--live-models` 继续，仍使用同一原 key。每次最多四次合成登录，先探测并复用有效会话；429 即安全失败，记录 Retry-After 秒数（供应商/限流不作模拟故障），由总控按原规则等待后重跑，不清桶、不立即自动登录重试。

## 实际检查内容（真实层全部 NOT_RUN）

1. 创建原三类 text 文档，以固定 source revision / key 提交 recognition；只通过原识别 refresh 读取/绑定同一 Run，不在轮询中新建 key。仅 succeeded + parsed suggestion 通过；验证 summary、1–16 唯一 fields、保存的 documentType、精确 quote、一基 occurrence（含重叠）及 UTF-16 `[start,end)`，再核对原 Run scope/Agent/Input/Prompt snapshot 与原 Trace/真实 token 计数。
2. 同 key/same source 返回同一 Recognition/Run；人工 POST review 用独立 summary，原 Document owner 追加版本，模型 suggestion/quote 与人工 review 各自保留。重读文档、原 versions、recognition detail/list/refresh；同 key/新源版本、重复 review 必须 409。正式重跑保留第一次同 key 成功的原 CID，并回查其原审计证据。
3. 原 Report POST 输入仍 `{enterpriseId,sourceRevision:reviewedRevision}`。检查 formatVersion 2、总控冻结的 AI 来源标题、snapshot.recognition 的 id/run/trace/prompt/sourceRevision/reviewedRevision/appliesToSelectedRevision=true，以及独立 suggestion/review；原报告创建幂等，列表/详情/原 export 读回，管理员/运营下载 JSON 字节与选定快照完全一致，普通用户 export 403。若 v2 尚未装配即失败，不把旧 v1 当通过。
4. 优先在首次模型前测试匿名、跨企业/用户、无分派、伪造 enterprise/record/source/Run/Prompt、未知 DTO 键、无效 revision、Origin、cross-site；后续测试不存在/错源 recognition、非原请求人 refresh、明确 Assignment 的读权限及精确撤销、执行 grant 撤销 403 且原 Run 数不变、失效 Membership、停用的原本人账号、logout 后旧会话拒绝。Assignment 只插入已创建原 record 与 fixture 的 member ID，绝不混用 membership ID 或伪造 FK。
5. 审计故障只用本次唯一 CID/合成 record/project/enterprise 的临时 AuditLog trigger：首次 settlement 失败不得提交建议/绑定（原 Run 仍真实存在，随后同 key 恢复），review 失败不得提交人工版本，report-create 失败不得提交报告，read/export 失败不得发 suggestion 或报告字节。触发器和函数在 finally 查询实际安装状态后逐一删除；临时 Assignment、Membership、grant、账号状态均 finally 用原值和本次 marker 精确还原，并重读核对，不启用原本停用项，不恢复已撤销 session。
6. 每次拒绝比较原 Run/识别/版本/报告计数及内存中的识别 binding/suggestion/review，禁止业务写入。最终批量查询原 AuditLog：每 CID 的每个原业务 action 唯一、method 正确、拒绝含 failed 审计；成功 submit/refresh 必须同时有 request/refresh 与 settle 两个不同 action。CID 不是另一个审计 owner，不能错误断言两阶段只能有一行。

输出证据只在 `.artifacts/itrade-test/B8-trade-recognition-http.json`（600）；stdout 仅安全状态、测试名、CID 与计数，证据另含原 record/recognition/Run/Trace/report ID。无 Cookie、Token、密码、完整 headers、原邮件、模型/源文本、原 SQL 参数、原异常或堆栈。HTTP 未就绪、额度不足或其他失败，报告保留 authored failedTest 和实际状态，不伪造 Mock 通过；未跑不会生成真实证据文件。浏览器和人工产品验收由总控单独完成，无已运行地址承诺。

## 本地检查

已执行（Node 24.21.0）：

```sh
node --check scripts/verification/itrade/b8-trade-recognition/main.mjs
node --check scripts/verification/itrade/b8-trade-recognition/contract.mjs
node --test scripts/verification/itrade/b8-trade-recognition/contract.test.mjs
git diff --check
```

结果：语法与 diff 检查通过；5 个纯目标全部通过。导入与无参数入口测试在 Node 文件权限沙箱中仅允许读取本新目录，未允许私有目录、项目依赖或文件写入；未调用 main 的 `--execute`，未触发任何 DB/HTTP/模型或读取私有配置/凭据。

以下定向 lint 已尝试但未运行：

```sh
pnpm exec eslint scripts/verification/itrade/b8-trade-recognition --max-warnings=0
```

退出 254：`Command "eslint" not found`。本子工作区没有 node_modules，未安装依赖或借用其他工作区依赖；总控在独立已装配宿主补跑该定向 lint。未执行正式 `verify:task`、任何数据库门禁、HTTP、付费模型或浏览器验收；正式 registry 和真实运行归总控。

## 集成注意与 STOP

- 已向总控报告：起点 BusinessAccess catch 的 failed `auditData` 未传 selection.recordId，失败审计 resource_id 为空；工具要求首次故障 review/settle/report 的原 record 关联。总控的 route params.id 修复还应覆盖这个失败审计关联，不能通过放松断言掩盖。
- A 的 submit/refresh 是两个短 BusinessAccess 阶段，同 CID 的 request/refresh 与 settle 各对应原 action；拒绝审计不得重复同 action 或漏记模型权限拒绝。六个识别事件、四个 POST mutation method、原执行 grant 重新验证、6000 字桥接与报告 v2 均由总控集成。
- 临时还原失败或进程中断可能留下需要总控检查的状态；报告 `temporaryObjects` 明示 CLEANUP_REQUIRED，独占锁不以超时视为已退出，不自动清理他人状态。不得以删历史/降门禁来让重跑通过。
- Git 原对象目录存在 `._pack-…idx` 的 non-monotonic index 提示；本片未修改原 Git 对象或其他任务文件。各读命令仍能返回预期基线；若本地提交受阻，应交总控处理，不擅自清理共享 Git 对象。
- 本片没有产品页面/API/数据库结构/日志 owner 改动；只有总控未来显式执行时才产生合成数据、原审计与最多三原 Run，并临时变更上述合成账号授权状态。旧原 Report/Run/预算/限流均保留。
- 接收后总控精确集成本候选，在正式业务宿主补定向 lint、registry/verify:task、真实 DB/HTTP/模型和报告链，再做页面及负责人验收；工具候选自身不宣布 187 Done。

Writer G：STOP，未 push，未修改共享 registry；下一 Writer 为接收后的总控。
