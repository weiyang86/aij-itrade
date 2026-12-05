# IT-064-B 授权知识库连续对话候选

## 总控正式接收（2026-12-06）

状态 **CODE_VERIFIED / OWNER_CHECK_PENDING**。候选 `68d966dda1378911a8f9b471ec26271fbae5559b` 及原 Writer 的连续增量 `de911b8e384cc298acd39a00111ae1211caccb15`、`128afaaceacad81902d55addbf4b5897eefd1a72`、`19b7e9c61572b1170ce466fafe75c1518e5caabe` 均在明确 STOP/clean 后逐一精确应用，未并发改同一范围。

正式 `pnpm verify:task IT-064-B` **PASS**：`.artifacts/verification/IT-064-B/run-00bvmL`。总体 `IT-064-M` **PASS**：`run-wiqd9Y`，包含完整 API/测试与 Web 类型、全部本批源码 lint/差异和真实双流程证据。总控构造原 FixedAgent 模型与固定输入策略，并使用已批准的文档模型，不改通用 Agent 上限。必要装配与策略随本卡交付，共享登记/导航/验收脚本由 M 串行维护。

真实原生页面第一问总结甘孜数智化方案建设目标/商业价值，Run `71bc53b2-463e-4067-92cb-a7870e27bd0c`；第二问以“这份方案”追问三项待确认风险，Run `09d553c5-adb7-43b5-a476-1a40ec20377e`。两者 succeeded，答案和已授权原文引用一致；第二轮历史及祖先 Run 与第一轮精确衔接。第一个已付费结果通过 GET 恢复，未复制或改写旧 Run、输入、输出、快照，也未重建它。新格式模型引用使用稳定字母别名；结构编码仅用于内部标识/摘要/固定链接，正文和个人信息继续走原脱敏。

真实原知识 owner 的文件名列举成功；不存在的指定文件自然说明未找到，均为零模型调用。匿名 401、跨企业账号 403 通过。真实 UI 显示两轮答案，普通焦点变化保留对话；来源使用实际原生指针展开。桌面/手机回答和来源四张最终截图已查看，无横向溢出或客户端异常。完整证据 `.artifacts/itrade-test/B42/{knowledge,knowledge-metadata,knowledge-ui,model-verify,screens}.json`。

本批只执行上述两次知识模型请求，原 1168 次/10 元预算配置未重置或扩大。开场 72 条预留后另有一条独立 `itrade-business-questions-v1` 使用，本批两条后共 75 条；不能把独立请求算成本批测试。原 72 条预留与原账本保持。原留存任务按到期策略清除了两条旧的独立 Run 内容（900ff86c…、fe9a3ffc…），已核对 expiresAt ≤ contentPurgedAt；没有恢复或覆盖到期内容，原文档及两次原分析失败记录保持。

真实发现且已解决的失败包括：原文档/报告分页只接收字符串；通用模型入口默认输入长度不足（改用原固定输入策略）；原短上下文模型不足（绑定既有获批文档模型，未扩大它）；脱敏损坏冻结 UUID（版本化内部格式及原 Run 哈希严格恢复）；“列出”误留作正文词项。前述入场拒绝没有新 Run 或模型执行，只有两条真实成功 Run。局部截图 selector 点击首次未展开，改为读取原 summary 位置的真实指针操作后通过，未注入应用方法或伪造回答。

仍保留本记录中的检索容量/词项召回边界，不是向量语义索引，也不承诺未导入附件或无权限数据库的全量正文。新旧 prompt 字节保持；无 schema/迁移、无新成本或身份 owner。原账号、源文件与生产库未复制或重置。访问本机 `/ai-itrade/rag`；服务器未部署。总控原名提交并推送、远端回读后才能完成 I-064-B；最终 Git SHA 见批次交付回执。

日期：2026-12-05。状态：局部候选完成，待总控装配与正式验收；不是 CODE_VERIFIED 或负责人接收。唯一 Writer 为本 Dispatch，未创建子 Agent。

## 工作区与授权

- Worktree：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/b42-knowledge-chat`；实例 `20c5daed-cc81-41bb-bb57-bfa7945ccb98`。
- 分支：`weiyang86/b42-knowledge-chat`；Task `task_bebeeec21c47`；Dispatch `ctx_67b2d1440636`；Run `run_552470f10aed`。
- Orca 创建起点为 `4fbb1d4630f7d3fba88772ef407a99d43c718f1f`，与合同不符且缺少本区域代码。当时工作区干净，未写入；通过问题 `msg_db8c589fa994` 报告。
- 总控回复 `msg_f447ccdd3236` 明确授权在干净子分支执行 `git merge --ff-only 0acedbf616e698588abaccb319a775bca60d5312`；已快进并复核。**实际开发起点**为 `0acedbf616e698588abaccb319a775bca60d5312`。未 reset、clean、checkout 或修改主目录。
- 本卡只改 system-knowledge API/Web、knowledge-portal 的 `rag-knowledge-portal.tsx` 与本执行记录。未改全局 module、宿主、SDK、model bridge、路由、registry、正式队列、schema、迁移、锁文件、依赖、数据库或凭据；未 push。

## 实际改动

API 新增 `chat-prompt.ts`、`chat-context.ts`、`chat.test.ts`；修改局部 ports/types/DTO、intent、record-query、sources、service 及旧区域测试。正文问题现在提交授权正文片段与有限历史，让原 FixedAgent owner 执行模型；元数据问题仍可直接准确回答。旧 general prompt 文件完整 SHA-256 保持 `67dcda1a6cd042dd6d954c9975e5a1270fe0d152537c2d2b69563b8ed02cb8a9`，旧 agent、运行读取及响应投影保留。

检索不再要求所有自然语言词项 AND 同时命中；普通正文检索采用 OR 召回、词项覆盖排序、多个相关片段。SQL 保留原 `tradeDocumentVisibility` / `marketingTaskVisibility`、绑定参数及独立 FileAsset 项目代码；元数据问题仍保留精确文件名和本人/时间约束。知识优先调用原 queryUnified，并通过原 query 权限读取私有当前版本及有效共享已发布版本；不要求 knowledge.manage，不借用共享作者身份。额外通过原 TradeDocumentsService / TradeReportsService 的 list/read 纳入已保存报告正文（含报告已有的识别、分析与复核内容），不触发重新分析。

每个新 Run 的原 input 保存服务端冻结正文、来源授权引用、范围说明和请求指纹。相同问题/幂等键重试先定位原 Run，再 GET/read，不重搜后重新 submit；改变问题或历史会冲突。正文、客户端历史均为不可信资料。新输出严格只接受 `{answer:string,citationIds:string[]}`，引用只能是本轮服务端上下文子集；额外字段、未知引用、错 Run / promptVersion 被拒绝。公共响应不返回内部授权 references。

轮询、恢复及模型 I/O 前后重新核验所有被冻结来源，而非只检查模型选中的引用：私有版本、digest、作者、标题、片段与元数据需吻合；共享继续走原 publishedVersion 的当前发布与撤回校验；业务来源重新由原 owner/原 ACL 读取并精确比较。Run 读取前后核对原项目、Workspace、会员、企业绑定幂等前缀与旧/新 agent。最近三个祖先 Run 的来源也会重新校验，避免把已撤回历史作为新回答依据。模型 I/O 始终在业务数据库事务之外。

Web 保留蓝色、原字体与 SideEffectFence，主区显示回答，来源默认折叠，实际引用单独标记。可直接输入追问，普通失焦或同会话 fence 取消不再清空整段对话；企业/账号/会话/权限变化、撤回读拒绝和卸载仍清理并阻断迟到结果。历史只在内存，最多展示八轮，发送最近三轮/六条历史；没有浏览器持久存储。每次用户明确发送才创建幂等键；自动更新只读原 Run，最多十二次，未知请求不自动改键重提。提供显式“新对话”，未确认请求不能被其丢弃。无关新话题按新词项检索，指代追问保留之前选择来源。

资料目录、原私有检索、分块索引及原高级问答入口未删除。RAG 入口只简化文案，没有新增路由。

## 精确装配合同

| 项 | 导出/约束 |
| --- | --- |
| 新规格 | `system-knowledge/chat-prompt.ts` 导出 `SYSTEM_KNOWLEDGE_CHAT_SPECIFICATION` |
| agentCode / promptVersion | `itrade-system-knowledge-chat` / `itrade-system-knowledge-chat/v1` |
| 输入 | `inputFields = ["question", "contextJson", "historyJson"]`，maxLengths 分别 `500 / 48000 / 12000` |
| 注入 token | `system-knowledge/ports.ts` 导出 `ITRADE_SYSTEM_KNOWLEDGE_CHAT_MODEL`，值同名 |
| model port | `SystemKnowledgeChatModel`；submit `(MarketingModelContext, SystemKnowledgeChatModelInput) => Promise<MarketingModelResult>`；read `(MarketingModelContext, runId: string) => Promise<MarketingModelResult>` |
| submit input | `SystemKnowledgeChatModelInput = FixedAgentInput & {input: Readonly<{question:string;contextJson:string;historyJson:string}>}` |
| 兼容注入 | `SystemKnowledgeService(sources, access, oldGeneralModel?, newChatModel?)`；新旧 token 均 Optional，缺新装配明确返回 `chat.status=unavailable / MODEL_NOT_CONFIGURED`，不会调用盲 general 模型冒充正文回答 |
| 来源装配 | Sources 保留原前两个依赖，另 Optional 注入现有 `ITRADE_KNOWLEDGE_SHARING_REPOSITORY`、`TradeDocumentsService`、`TradeReportsService`；原 knowledgeOwner bridge 的既有 `publishedVersion` 被声明为 optional 能力；缺来源明确 limited |

总控需新增新 token provider，构造原 `ITradeFixedAgentModelService<SystemKnowledgeChatModelInput>`，复用原 store/runs/projects；保持旧 general provider 和原配置。随后按新规格原样发布/绑定新 agent（text 输出、无 skills、无任意工具）。本 Writer 未写全局 provider 或模型配置。

原 POST `.../system-knowledge/queries` 仍接受 `{enterpriseId,query,requestKey}`；可选 `history` 最多六条 user/assistant，每条最多 3000 字符，序列化总长最多 12000；可选 `continuation:{runId?,sources?:[{domain,id}]}`，sources 最多十二个，只作为检索线索并重新授权。现有 GET `.../runs/:runId?enterpriseId=...` 不变。新增响应 `chat` 包含 status/runId/basis/code/citationIds；basis 为 sources 或 general，后者由 UI 标为“一般知识，非本系统记录”。

## 覆盖与限制

- 私有当前正文最多本地扫描 100 份；有效共享原文最多 100 份；原 queryUnified 另按词项搜索其最多 500 个候选，每次最多五个依据，本层最多四个词项组合。达到原 owner 上限时标 limited，不把容量拒绝转换成全库无记录。
- 文档/任务 SQL 匹配后最多二十条；报告额外扫描最多二十份可读文档、每份五份报告。文件、活动、线索、业务问答及版本保持原分页上限；超过上限或缺 owner 均说明搜索不完整。
- 最终最多十二个相关来源，每个片段最多 2400 字符；元数据 recent 最多五个。来源数截断会写入 coverage，返回的是相关片段。附件未导入为业务/知识正文的，仍只检索文件元数据；未保存 AI 输出不进入正文来源。
- 这是有界词项检索与正文生成，不是向量语义索引，也没有声称逐字读取所有数据。来源变化、退出、失权、过期或超出可验证页范围时会保守拒绝原回答，需要重新明确提问。没有自动创建失败请求。
- 对模型的事实约束来自固定提示、当前正文与合法引用集合；局部替身测试不能证明真实模型回答质量，需总控真实验收。

## 验证证据

独立依赖准备：`pnpm install --frozen-lockfile --ignore-scripts` 通过，锁文件未改；本工作区独立 node_modules，无主工作区 node_modules/凭据链接。执行 `pnpm --filter @aij/api exec prisma generate` 仅生成本地 Client，配置明确跳过 env 加载，未连接数据库；构建五个轻量 workspace packages 的类型/模块导出供校验使用，未运行 API/Web 重型构建。

| 命令 | 结果 |
| --- | --- |
| `TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/system-knowledge/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/system-knowledge/*.test.ts` | 29/29 通过；纯替身/合成数据，无数据库或付费调用 |
| `node --test apps/web/app/ai-itrade/_components/system-knowledge/system-knowledge.test.mjs apps/web/app/ai-itrade/_components/knowledge-portal/*.test.mjs` | 29 通过、0 失败、1 原有跳过；跳过项为缺少总控真实 catalog payload 的原 serializer fixture，非本卡新增测试 |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/system-knowledge/tsconfig.json --noEmit` | 通过 |
| `pnpm exec tsc -p apps/web/app/ai-itrade/_components/system-knowledge/tsconfig.json --noEmit` | 通过 |
| `pnpm exec tsc -p apps/web/app/ai-itrade/_components/knowledge-portal/tsconfig.json --noEmit` | 通过 |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/system-knowledge apps/web/app/ai-itrade/_components/system-knowledge apps/web/app/ai-itrade/_components/knowledge-portal/rag-knowledge-portal.tsx --max-warnings=0` | 通过 |
| `git diff --check` | 通过 |
| `pnpm verify:task IT-064-B` | **未通过**：exit 2，`Unknown task: IT-064-B`；本卡禁止写 registry，正式注册与门禁交总控。证据 `.artifacts/verification/IT-064-B/run-8qbomK` |

初次类型检查发生在 Prisma Client 生成完成前，报 Client/工作区类型产物缺失；准备独立类型产物后局部类型检查已通过。新增测试曾发现替身缺少 campaignId，已修正；旧测试中盲 general fallback 与 blur 清空的预期按新合同更新。没有掩盖失败或把跳过记为通过。

数据库：无 schema/数据变更、迁移、seed 或连接。接口：原路径加可选字段；权限：复用原 owner/RBAC，没有新增权限或扩大可见范围。日志：不另建执行、成本或审计账本；检索继续走原 owner 审计，正文保留在原 Run input，沿用原 Run 的留存/清除规则，不输出凭据或客户正文到本执行记录。

## 总控验收与交接

本 Worker 未启动 Web/API，未声明任何访问地址实际运行；`/ai-itrade/rag` 为既有目标页面。未运行数据库/HTTP 集成、真实模型、桌面/移动浏览器截图、全量重型构建或正式卡片门禁。下游依赖为本候选提交后的总控集成 Task 的真实 ID，由总控登记，不能用此候选 Task 冒充已集成依赖。

建议总控在既定最多两次真实模型预算内：第一问选择已有授权正文提问并核对答案及引用；第二问用“它/这份资料”追问并核对历史续接。其余用原 Run GET、权限切换、共享撤回/跨企业拒绝、focus/blur 与幂等重试验证，不新增模型请求。核对来源展开、私有目录/索引入口保留、未知请求不会改键、账号/企业切换后的迟到响应不回填，再完成正式 verify:task 与批次收口。

候选提交标题逐字为 `IT-B42 授权知识库连续对话`，SHA 由 worker_done 回报。提交后 Writer **STOP**，工作区须 clean，由总控精确集成；本卡不 push、不修改主目录或正式队列。

## 分页合同修复增量

本次恢复为 Task `task_0902fdc9e97b` / Dispatch `ctx_a6679048fa69`，仍在上述已登记 Worktree，唯一 Writer；实际起点 `68d966dda1378911a8f9b471ec26271fbae5559b`，启动时 clean。总控反馈候选已精确集成、整体 types 与局部 API/Web 通过，但真实首问在模型前 HTTP 400 `SCOPE_REQUIRED`，无新 chat Run；本 Worker 没有执行该真实 HTTP 或模型调用。

根因为新增报告来源调用给原 TradeDocumentsService.list / TradeReportsService.list 传了数字分页，而前者 `trade-documents/dto.ts` 的 `parseQuery` 只接受字符串，后者 `parseReportQuery` 直接复用同一解析器。先前替身忽略入参，因此未发现适配错误。本增量仅把 sources 中两处新增调用改为 `page: "1", pageSize: "20"` 与 `page: "1", pageSize: "5"`，不改原 DTO、公共代码、接口、权限、导出合同或数据库。

局部回归直接调用原 `parseQuery` / `parseReportQuery`：确认数字仍被原合同拒绝，字符串解析为既定数字；报告来源替身的 list/read 先执行这些原解析器，再验证 source.search、source.revalidate 和 query 的正文结果。直接 search/revalidate 不调用模型。修复前该回归实际失败为 HTTP 400 `TRADE_DOCUMENT_INPUT_INVALID`，堆栈定位 sources → tradeDocuments.list → 原 parseQuery；改动后通过。

同时核对其余来源分页：ClientFilesService.list 使用数字 DTO；CampaignListDto（含 versions）与 LeadListDto 接受数字；QuestionListDto / KnowledgePageDto 将数值解析为数字；knowledgeOwner.listQueryableVersionSources 要求数字且 pageSize 最大 100；sharing.published 的整数 sentinel 101 在最大 501 内。上述原调用不需要改成字符串，详情读取仍只传 enterpriseId。没有发现其他分页类型不匹配；没有改动这些 owner。

增量验证：原命令执行 system-knowledge API 测试 **30/30 通过**；局部 API `tsc --noEmit`、sources/chat.test 两文件 scoped eslint、`git diff --check` 均通过。Web、完整工程与正式门禁未重跑，未改 Web；复用总控本次给出的整体 types/局部 API-Web 通过证据。未连接数据库、未启动服务、未使用真实 Run/模型，也不声称真实首问已恢复。

交接为仅 sources、局部测试与本记录三文件的增量候选提交，标题沿用 `IT-B42 授权知识库连续对话`，SHA 由本 Dispatch 的 worker_done 回报；总控继续真实 HTTP/模型验收。增量提交后 Writer **STOP**，工作区 clean，不 push。

## 原脱敏往返与已付费 Run 恢复增量

恢复 Task `task_20c6eee0a27a` / Dispatch `ctx_d2eaaf61f998`，唯一 Writer，仍为原已登记 Worktree，实际起点 `de911b8e384cc298acd39a00111ae1211caccb15`，启动时 clean。总控已补齐原 submitFixedAgent 策略并绑定原获批文档模型，报告真实 Run `71bc53b2-463e-4067-92cb-a7870e27bd0c` succeeded、仅一次 chat 执行，但 GET 在解析冻结上下文时 503；原 owner 对 input 每个字符串执行 `redactAiExternalText`，使 UUID 的长数字片段成为 `[NUMBER]`。总控补充旧 context 为八个键、七域、十二引用、references/ancestors 为空、业务 requestHash 有效，输出为 535 字符 JSON 文本。这些是总控的只读诊断，本 Worker 没有连接数据库或读取真实 Run。

仅改 system-knowledge 的 chat-context/service、局部测试与本记录。原 `deepseek-provider.ts` 脱敏函数、全局 owner/policy/model 装配、数据库与旧 Run input/output/snapshot 均不改。两个 prompt/规格文件字节不变：旧 general SHA-256 仍为 `67dcda1a6cd042dd6d954c9975e5a1270fe0d152537c2d2b69563b8ed02cb8a9`，已真实运行的 chat v1 SHA-256 仍为 `1c0119d90c26f4aef1545a19d6fc97e08418ffd121e0689bfd0b5f315eae811b`，均有测试固定。

**新输入格式 v2** 仍放在原三个字符串中，context 顶层仍八个键。只对企业/来源/祖先 Run 标识、版本标识、摘要及仅由固定业务路径和服务端标识组成的引用链接采用纯字母编码；模型 citationId 改用不含数字的稳定来源别名。正文、标题、文件名、问题、历史等不编码，直接复用原 `redactAiExternalText`。数值数据以可脱敏的引号字符串表示，先逐值脱敏再序列化，并验证完整 JSON 经原 owner 再脱敏后逐字不变，防止长数字或凭据匹配损坏 JSON。长度上限仍为 500/48000/12000，超限在模型提交前拒绝；agent/prompt/ports/输出 JSON 合同未变。

新格式读取先由原 Gate 验证项目、Workspace、会员、企业和幂等前缀，再通过原来源 owner 有界重搜，核对当前来源的脱敏投影和原授权引用。来源实际 ID、日期和链接由这些当前 owner 结果投影给前端，绝不直接把编码或损坏的存储字段当公开链接。模型只可返回冻结别名；未知、重复或歧义引用拒绝，合法别名映射回原公开 citationId。原前后授权/来源校验及最多三个祖先 Run 的核验继续执行，模型 I/O 仍在数据库事务之外。

**旧格式 v1 恢复** 是只读路径：对相同检索问题执行一次有界来源重搜，逐个寻找与原冻结内容经原脱敏后完全等价的当前授权来源，要求唯一。保留旧 JSON 字段顺序，在内存重建原始 context；重建后的整串必须再次脱敏为原存储串，同时用原 owner 的 `[agentCode, sorted input entries]` SHA-256 公式匹配 `ai_agent_run.request_hash`。此列通过原 scoped locate 只读 select，区别于 contextJson 内的业务请求指纹。由此即使 PII 变化后看似同一 `[EMAIL]`，原输入哈希不等也拒绝。少数初始问题的业务指纹自身被遮罩时，仅尝试用原问题/有限历史重建候选，仍必须通过完整 owner 哈希，不放宽校验。

原模型输出继续严格按 JSON answer/citationIds 解析；旧输出中含 `[NUMBER]` 的引用只可从原冻结脱敏引用唯一映射到上述当前来源。GET 和同键恢复只调用原 model.read，不 submit、不创建新 Run、不修改旧 Run，也不猜测或删除 Markdown 包裹。找不到全部来源、失权/撤回、正文或元数据变化、缺少哈希、原输入不能精确重建、未知或歧义引用均保守拒绝，不自动新建付费请求。

新增直接调用原 `redactAiExternalText` 的测试，覆盖 UUID/日期/邮箱/长数字/凭据、数字 JSON 安全、版本/digest 保留、公开 ID/链接回投、八键七域十二引用原顺序、原格式恢复、PII-only 变化也拒绝、歧义拒绝、失权/撤回拒绝、冻结输入哈希变化拒绝，以及已付费合成旧 Run 的 GET/同键恢复零 submit 和零 Run 写入。新 UUID 企业与 PII 历史的提交/读取/同键恢复也完整经过原脱敏函数。

验证：`TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/system-knowledge/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/system-knowledge/*.test.ts` **39/39 通过**；局部 API `tsc --noEmit`、system-knowledge scoped eslint、`git diff --check` 通过。新增旧 Run 集成替身最初暴露业务指纹也可能被遮罩，补充仅在完整原 owner 哈希仍相等时恢复该初始指纹后通过。测试均为合成数据与替身，没有数据库、真实 HTTP、真实模型或重型构建；未改 Web，未重跑其未变验收。

真实 Run 尚需总控集成后 **只 GET 原 Run** 验证恢复，不能重建或改写该已付费 Run；第 2 次真实 chat 额度仍留给用户明确追问。本增量不声称真实 503 已恢复。精确原输入在现有有界来源中无法重建时会拒绝，既不扩大来源权限/检索上限，也不降低脱敏或完整性要求。候选提交后 Writer **STOP**、工作区 clean、不 push；SHA 由本 Dispatch 的 worker_done 回报。

## 自然列举停用词小增量

Task `task_1b050f984f30` / Dispatch `ctx_f365b174c13a`，仍由原注册 Worktree 唯一 Writer 执行，起点 `128afaaceacad81902d55addbf4b5897eefd1a72`，启动时 clean。总控已报告原 71bc Run GET 恢复并在真实 UI 显示两个有效原文引用、无重复调用；第 2 个追问由总控处理。本 Worker 不执行数据库/HTTP/模型。

总控发现“请列出知识资料文件名”已被判为 metadata，但初始停用词未去除“列出”，导致原来源按操作词过滤成零结果。本增量生产代码仅在 intent 的初始停用词替换中加入“列出”；不改 prompt、装配或其他源码。新增两项局部回归：自然列举语句清空操作词但保留具体文件名/主题词；原 queryUnified 与 query-only list/read 来源收到正确查询并返回真实来源投影，元数据路径零 AI submit。修复前两项回归实际失败，分别残留 terms=[列出] 及原 owner query=列出；修复后 **API 41/41 通过**，局部 API types、两文件 scoped lint、diff check 通过。

仅 intent、局部测试、本记录三个文件；不修改现有 Run、预算、提示或公共合同。按原卡标题本地提交后 **STOP / clean**，不 push，SHA 由本 Dispatch 的 worker_done 回传，真实集成由总控精确应用。
