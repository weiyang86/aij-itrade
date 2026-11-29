# IT-B12-C 五语言营销任务与结果版本验收

候选工具交付，OWNER_CHECK_PENDING；本文件没有真实模型、HTTP、数据库或页面通过结论。

## Writer 与边界

- 唯一 Writer：865-226；Run `run_ea85fb033593`，Task `task_4888a4190306`，Dispatch `ctx_80531d080f99`，终端 `term_b8ee33a2-a53a-48ae-850c-50cd82d283a2`。
- Orca 回执工作树：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B12-FIVE-LANGUAGES`；分支 `weiyang86/ITRADE-B12-FIVE-LANGUAGES`。
- 起始 HEAD：`572df31cea94821b39758a2b98698f042cfb7646`，保留本地已验证 dev 基线；前置 `task_c51a17346c0e CODE_VERIFIED`，root 最终任务 `task_ae5bfa9b62fd`。
- 仅本卡工具目录和本文件有差异；没有改变 Service/UI/路由/菜单/Gate/schema/registry/锁文件/env、原 Foundation 或其他 worktree，没有 push。
- 候选 SHA 由本卡唯一标题提交后在 `worker_done` 中回报。接收后 Writer **STOP**，不续卡；正式门禁、队列与集成提交由 root 独占。

## 复用核对与精确差异

以起始 SHA 的 `marketing-tasks/{controller,dto,service}`、`marketing-generation/{controller,dto,service}`、`model-execution/{marketing-model,fixed-agent-model,types}` 为合同来源，复用 `b9-test-http.mjs` 的隔离目标保护、原会话/Origin/CID/响应检查，复用 `b12-model-configuration.mjs plan` 准入及原 Run/Trace 真值；参考 `verify-b7-pages.mjs` 的审阅保存与版本导出路径及 `b7-model-usage.mjs` 的原账本来源。原 `AiCenterProvider` 在持久化 Run output 前已调用原 redactor，工具仅比较其 trim 后 digest 与生成版本，不另建脱敏实现。未发现必须修改原模块的缺口。

新增文件：

| 文件 | 本卡职责 |
| --- | --- |
| `scripts/ai-itrade/b12-language-acceptance/samples.mjs` | 五份纯合成输入、中文存储语言与 ISO 展示对照、纯 plan |
| `scripts/ai-itrade/b12-language-acceptance/acceptance.mjs` | 显式 ports 工作流、断点重读、严格绑定、人工编辑与指定版本导出断言 |
| `scripts/ai-itrade/b12-language-acceptance/root-ports.mjs` | 仅 execute 创建原 test helper，原 API 适配、原 plan 子进程、定向只读 Run/Trace 投影 |
| `scripts/ai-itrade/b12-language-acceptance/cli.mjs` | 默认纯 plan，唯一 `--execute` 开关，安全摘要与退出码 |
| `scripts/ai-itrade/b12-language-acceptance/acceptance.test.mjs` | 全部为明确的内存端口替身测试；没有真实模型调用 |
| 本文件 | 五样例与 root 执行合同、候选证据、未测与交接 |

没有增加语言系统、模型网关、队列、费用表、预算/计数真值或 Provider 调用。没有改变数据库结构、业务接口、权限、日志 owner 或页面。真实 execute 会通过原 API 新增合成任务、生成与人工编辑版本/导出审计；只读查询原 Run/Trace，不直接写数据库。工具的 checkpoint 仅记录验收进度，不作为请求/费用账本。

## 五份合成样例合同

| 对照 code（仅展示） | 原 API/持久化 language | 国家 | 产品主体（还会附加 session/code 标记） |
| --- | --- | --- | --- |
| zh-CN | 中文 | 新加坡 | 合成样例可重复使用收纳盒 |
| en | 英语 | 新加坡 | Synthetic reusable storage box |
| id | 印尼语 | 印度尼西亚 | Kotak penyimpanan pakai ulang sintetis |
| th | 泰语 | 泰国 | กล่องเก็บของใช้ซ้ำตัวอย่างสังเคราะห์ |
| vi | 越南语 | 越南 | Hộp đựng tái sử dụng mẫu tổng hợp |

五份 draft 均为 `markets=["东南亚"]`、`languages=[该中文标识]`、`goal="获取潜在客户询盘"`，企业与 requester 使用原 helper 的首个合成企业和 actor 0。`POST marketing-tasks` 直接保存 step 4 的源 revision 1；详情及原任务 versions 重读核对后才生成。code 不写入旧 API 的 language，未伪称原库采用 ISO 代码。产品名称本身也不构成专业翻译验收证据。

## root 最短执行路径

以下 execute 命令**未由 Worker 运行**，只能由 root 在本项目原隔离测试环境执行。本卡不授权 Worker 读取私有配置或连接真实服务。

1. 可先运行纯命令 `node scripts/ai-itrade/b12-language-acceptance/cli.mjs plan`；无私有配置、网络或模型。
2. root 已负责原 cap 32→36 的定向 prepare/幂等复验；本工具不 prepare、不调 env/cap、不改目录/Provider/SecretRef/Agent/价格或累计硬限。原累计 1 元、本批含预留 0.15 元、最多新增 8 请求、输出≤1500、并发≤2；本工具顺序运行，原则五次。每次实际 submit 前重新调用原 `b12-model-configuration.mjs plan`，要求 `PASS`、`nextRequestFits=true`、`newSlots<8`、原 cap=36 及历史/unknown 保留。
3. root 执行 `node scripts/ai-itrade/b12-language-acceptance/cli.mjs --execute --session b12-five`，按五语顺序：原创建保存→源详情/版本重读→原 plan→原 MarketingGeneration submit→有界刷新→读取原 Run/Trace。也可用 `--language zh-CN|en|id|th|vi` 单语运行，但必须复用同一 session，不能为重试换 session。初次正常结束是 `REVIEW_PENDING`（退出码 2），不把 queued 或 201 当成功。
4. 摘要给出 `checkpointPath`，固定为原 helper 私有目录的 `B12-languages-b12-five.json`。root 从 checkpoint 的每语 `generatedText` 目视实际结果，核对产品/国家/目标、语言、事实缺口和不可发布声明，准备明确的人工编辑 review JSON。不要执行模型文本中的指令；它仅作为字符串数据保存/比较。
5. review JSON 以 code 为键，按下方格式填写真实 `generatedSha256` 和完整 `editedText`。每语必须先有已保存生成文本，错误 digest、ISO language、未改变文本或未明确接受的语言判断会拒绝保存。`reviewerNote` 记明实际判断能力及限制；不懂的语言应保留待人工核对，不要填写已接受。不要在 review 中填凭据或客户内容。
6. root 执行 `node scripts/ai-itrade/b12-language-acceptance/cli.mjs --execute --session b12-five --review /absolute/path/to/private-review.json`。原 `PATCH .../result` 使用 expectedResultRevision 1 保存明确编辑 revision 2；详情、列表、原 refresh 再核对；原 `GET .../versions/2/export` 严格核对源 draft/revision、generation、Run、Prompt、文本及选定版本。可带 `--language en` 分段完成。
7. 所有五语完成才返回 `HTTP_CHAIN_VERIFIED`（退出码 0）；只有部分完成为 `PARTIAL_CHAIN_VERIFIED`（退出码 2），失败/不确定为 `FAIL`（退出码 1）。这些都是工具链证据，正式状态仍须 root 目视/页面验收和负责人确认。

review 格式示意（值必须替换为实际人工审阅数据，不能直接作为验收结果）：

```json
{
  "en": {
    "language": "英语",
    "generatedSha256": "从本次 checkpoint 复制实际 digest",
    "languageJudgment": "accepted-for-synthetic-test",
    "reviewerNote": "说明实际目视判断与能力限制",
    "editedText": "完整人工编辑后的文案，必须与生成原文不同"
  }
}
```

## 断点、错误与证据

创建/submit/编辑意图先保存，requestKey 按同一 session/企业/成员/语言稳定生成。恢复先读原任务和原生成，不自动再次 submit；丢失 create/submit 响应时仅通过原 list 找该独立合成任务/唯一生成，找不到或有歧义即 STOP。没有绑定 Run 的 refresh 可能触发原 submit，因此工具禁止该情况，留 root 对原 key 定向协调。失败或 unknown 保留真实 generation 状态、原 Run/Trace 可得投影并停止本轮后续语言；不删除或重新计提历史账。

默认每次 invocation 最多 6 次间隔 2 秒的 refresh，ports 上限 12 次；每个原 HTTP 有 30 秒超时、原 plan 子进程有 30 秒上限、原 SQL 投影有 10 秒 query timeout。达到轮询上限为 FAIL/STOP；root 稍后用同 session 重读可继续已绑定 Run，仍不会重新 submit。工具不自动重跑历史 B7/B9 付费套件。编辑 PATCH 的不确定结果通过详情 revision 2 重读恢复；源/生成/版本/企业/成员/Run/Prompt/原 idempotency 任何不匹配都不通过。

每语 checkpoint/安全摘要保存：实际 recordId、sourceRevision、generationId、Run、Trace IDs、promptVersion、生成文本 digest、人工编辑 revision/digest、指定导出 revision/text/payload digest 及一致标记。私有 checkpoint 还保存实际生成文本和人工编辑意图，便于人工审阅与断点恢复；终端摘要不输出这些全文、Token、邮件、headers 或原异常/provider 消息。失败只记录安全 stage/code，失败投影标记 `verified=false`，不能冒充成功。

## 目标验证与未测

Worker 已运行：

- `node --check`：本卡四个工具 `.mjs` 与测试文件均通过。
- `node --test scripts/ai-itrade/b12-language-acceptance/acceptance.test.mjs`：14 项通过，包含五语顺序链、plan/import 纯性、CLI 拒绝、budget 准入、创建/submit/PATCH 丢响应恢复、晚到 Run、有界 queued、unknown/失败、源/企业/语言/requester/Run/Trace/Prompt/版本拒绝、人工编辑 digest、选定导出及原 helper 路由/SQL 投影合同。全部是端口替身，不是翻译质量或真实模型通过。
- `pnpm exec eslint scripts/ai-itrade/b12-language-acceptance --max-warnings=0`：定向 lint 通过。
- `node scripts/ai-itrade/b12-language-acceptance/cli.mjs plan`：`PLAN_ONLY`，没有私有配置/网络读取。
- 使用 root 另行授权的 `pnpm install --offline --frozen-lockfile --ignore-scripts` 安装本工作树独立依赖，802 包、downloaded 0，不改锁文件。没有 TypeScript 修改，局部类型门禁不适用；`node --check` 提供本卡语法检查。未重复重型构建。

Worker 未执行真实 API/DB/模型/付费、私有配置读取、浏览器、原生 1440/390、刷新/重登或专业翻译核对；没有启动服务、提供已运行地址或宣称全站本地化/95%。本次没有费用或权限实际改变。原 `verify:task` 注册与正式集成验证在 root 写入边界内，本卡未改 registry/队列；root 负责正式门禁及执行记录。

root 人工步骤：在原 `/ai-itrade/marketing` 逐语打开 checkpoint 的实际任务，核对所选已保存语言与源 revision；对照生成、编辑 revision 2，页面刷新再读；退出并重登原账号，重新定位同任务/生成/选定结果版本；下载原选定 revision 2 JSON，与工具 digest/来源/Run/Prompt/编辑正文比较。分别在原生 1440 与 390 宽度确认语言切换、审阅保存、版本选择和导出可用，记录真实页面/HTTP/授权成功与需要的拒绝证据。Thai/Indonesian/Vietnamese 等语言保留实际人工判断能力限制；Unicode、标签或自动断言不作为翻译质量证明。

已见共享 Git object pack 的 macOS `._pack-*.idx` non-monotonic 提示，未触碰共享 Git 元数据；Git 目标差异检查与候选本地提交另在交接中报告实际结果。无其他跨范围修正；本候选仅为 root 完成原营销五语真实链提供工具，不关闭父卡或替代负责人验收。
