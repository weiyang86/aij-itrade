# IT-B14-A 企业共享知识来源问答闭环

Linear865-234；Run `run_ea85fb033593`；Task `task_3d8dba9f8d9e`；Dispatch `ctx_b983a37e516e`。唯一 Writer，注册 worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B14-SHARED-QUESTIONS`，分支 `weiyang86/ITRADE-B14-SHARED-QUESTIONS`，起点 `2ed4d8a8214a0cd7225258945bd554607d30498f`。B13 前置 `task_0a043fc1c4bf` CODE_VERIFIED，OWNER_CHECK_PENDING 保留。本文是候选交接，不是 root 集成、真实模块验收或负责人接收。

## 差异与复用

只新增 API `apps/api/src/plugins/ai-itrade/shared-knowledge-questions/`、Web `apps/web/app/ai-itrade/_components/shared-knowledge-questions/` 和本文。API 含 typed owner 端口、DTO、六入口 Controller/Service、白名单投影、测试及跨端合同样本；Web 含受控 Panel、API/fence 适配、响应校验、瞬态状态和局部样式/测试。没有正文/答案/队列/预算/审计的第二存储实现，没有 SQL 或 schema 变更。

复用来源固定为本业务起点 SHA：B13 `trade-news/{trade-news.controller.ts,trade-news.service.ts,projection.ts}` 的原 Guard/浏览器 Origin/no-store/投影/身份检查模式；Web `trade-news/{api.ts,state.ts,panel.tsx,styles.module.css}` 的三栏问答与历史布局、原 SDK/SideEffectFence/取消与幂等模式；原 `enterprise-knowledge/model.ts` 的状态名称/时间格式；B13 `knowledge-sharing/types.ts` 的 `SharingPage` 与 `SharingPublishedItem` 精确类型。没有 Admin 改动，未复制或写 Foundation 原仓，也未改底座来源/许可。

业务差异限共享 publication 选择、B13 当前发布元数据与原 question 组合、精确不可变发布版本/digest 校验和新导出格式。原 `KnowledgeCitationDetails` 固定显示“当前文本而非历史快照”，与本片 `PUBLISHED_VERSION` 不符；因此只在插件内投影版本标签/元数据/原文，不修改公共 renderer 或伪报 CURRENT。原引用位置结构、原运行/Trace 和答案仍来自原 owner。Web 引用已有 runtime wire 类型，不新增运行模型。

## S1 冻结合同与 root 接口

`owner.port.ts` 导出 `ITRADE_SHARED_KNOWLEDGE_QUESTIONS_OWNER` 与 `SharedKnowledgeQuestionsOwner`，六方法 `listSources/submit/listQuestions/readQuestion/source/exportQuestion`。缺失或不完整 owner 时所有服务入口返回 503；没有内存 fallback，也不注册合作者为 provider。root 提供唯一真实适配，所有授权和业务真值都在原 owner/Gate 内完成。

Base `/client/plugins/ai-itrade/shared-knowledge-questions`：

| 方法 | 输入与输出 |
| --- | --- |
| GET `/sources` | `enterpriseId,page,pageSize` → **`SharingPage<SharingPublishedItem>`**，不是数组；与 B13 published 目录逐字段相同，须 current/published |
| POST `/questions` | 仅 `{enterpriseId,publicationId,question,idempotencyKey}` → `{source:SharingPublishedItem,query,question:原KnowledgeRuntimeQuestion}` |
| GET `/questions` | `enterpriseId,page,pageSize` → `SharingPage<{source,query,question:{id,status,createdAt,updatedAt}}>` |
| GET `/questions/:id` | `enterpriseId` → 同 POST 响应（本人原 question） |
| GET `/questions/:id/source` | `enterpriseId` → `{source,original}`，original 沿原 KnowledgeSource 字段，但 `sourceState="PUBLISHED_VERSION"`，checksum 必须等于 publication.sourceDigest 且复算正文一致 |
| GET `/questions/:id/export` | `enterpriseId` → `format="ai-itrade-shared-knowledge-question/v1"`，沿原 questionId/question/status/answer/citations/createdAt + source/enterpriseId/exportedAt |

所有列表固定 `items/total/page/pageSize`，默认 20、最大 100；UI 始终传 20。DTO 保留原 cuid/uuid 值，不改 ID；question trim→NFKC→trim 后 1..500、禁 NUL，key ≤128；拒绝客户端正文、角色、范围、revision/digest 等附加字段。API 白名单投影拒绝错误企业、撤回/非 current publication、元数据版本/digest 不一致、异源 citation、非完成答案、校验和损坏、分页错配/重复/越界；过滤任意供应商/账本/范围字段。服务在 await 前后核对同一真实请求身份，不能替代原 Gate 的数据库实时授权。

**root 必须实现并验收**：query 原权限；生成额外原 model execute/read + business operate；export 单独原 export；真实当前会话/成员/Workspace/enterprise/plugin；提交前由原 owner 重新解析选定发布、审批、准确版本与正文。普通成员仅本人问答，不能借作者身份、`visibility=all` 或共享答案。准备、执行前、提交前再次核验，网络在事务外，失败/unknown 消耗保留原账本；幂等绑定 publication/version/digest/规范问题，冲突 409。替换/撤回、源停用/删除、撤权后提交、历史、引用、导出及原 generic 路由都拒绝；新私有草稿不误杀仍有效的旧发布。Worker 不能靠此端口实现或证明上述原 owner 数据库语义。

Controller 复用原客户端 Guard/插件 Guard/异常 envelope、Origin 校验与 no-store/nosniff；新审计事件为 `enterprise-knowledge.shared-question-view|operate|export`，operation 为 `sources/question-submit/question-list/question-read/source/export`。公共固定事件词汇、宿主路由、导航和权限装配留 root，不在本片改动。

## 跨端样本与 UI 接线

在开工后约 20 分钟内已将合同位置通知 root。`apps/api/src/plugins/ai-itrade/shared-knowledge-questions/contract-sample.ts::serializedContractSample()` 实际调用本服务六方法，经 DTO/投影后 JSON 往返，返回 `sources/sourcePage2/submitted/history/detail/original/exported`。它是**仅测试合作者**，没有 provider 注册、barrel 导出、数据库或模型；D 可导入消费实际服务分页样本。UI 目标测试直接消费该函数的非空成功页与第二页，不自造数组冒充分页成功。

Host 导入 `SharedKnowledgeQuestionsPanel` 与 `createSharedKnowledgeQuestionsApi`，传原 SDK、同一个真实 SideEffectFence、真实 enterprise/member/session 生命周期 key 和原权限结果；`api=null` 时全部动作禁用，不能放模拟 owner 上线。`onExport` 必须使用原 fence 对**同一个响应对象**执行 one-use receipt 消费后才创建 Blob；校验器不复制该对象，旧身份/迟到响应及下载不交付。

UI 支持真实发布选择、规范化问题、排队/运行/成功/拒答/失败、原运行与 Trace、原文位置、来源/本人历史分页与刷新、重建 controller 后从服务恢复历史、独立授权 JSON。unknown 保留输入与请求键；仅空白/全半角变化保留同一规范问题的键；409 清保护内容并要求重新载入/选择；401/403 清输入和保护数据，404/409/410 清结果/历史/原文。会话/企业变化 remount，取消并丢弃旧响应；pagehide/hidden 清私密状态。memo 只依赖稳定 api/callback/enterpriseId/权限值，未依赖整个 props 对象。

## 验证与失败修复

独立 `pnpm install --offline --frozen-lockfile` 成功，没有链接其他 worktree 的 node_modules，锁文件未变。Node24/pnpm10，Next16.4.5 沿既有锁；仅 `node scripts/prisma-schema.mjs generate` 编译生成本 worktree 类型，该既有入口剥离凭据并跳过环境文件、使用不可连接的端口1，不连接/写数据库。

| 命令 | 结果 |
| --- | --- |
| `pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/shared-knowledge-questions/shared-knowledge-questions.test.ts` | 10/10 PASS：实际序列化分页、DTO/Unicode/注入、owner503、真实 claims/own、await 身份、原拒绝传播、publication/版本绑定、白名单/citation/checksum、原 Guard/Origin/no-store/审计 metadata |
| `node --test apps/web/app/ai-itrade/_components/shared-knowledge-questions/shared-knowledge-questions.test.mjs` | 13/13 PASS：实际服务样本、六端点/fence、真实状态 wire、unknown/冲突、撤权清理、迟到下载、StrictMode、历史恢复/固定20、准确版本/位置/校验和、只读/无接线/转义 |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/shared-knowledge-questions/tsconfig.json --noEmit` | PASS，strict 包括测试与合作者 |
| `pnpm exec tsc -p apps/web/app/ai-itrade/_components/shared-knowledge-questions/tsconfig.json --noEmit` | PASS，strict |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/shared-knowledge-questions apps/web/app/ai-itrade/_components/shared-knowledge-questions --max-warnings=0` | PASS |
| `git diff --check` / 本片 staged diff 检查 | PASS（以交接时结果为准） |

保留的实际失败：独立安装后首轮 strict 缺 Prisma 生成类型；通过原安全 compile-only generate 解决。首轮投影查出两处生成时字段/format 误替换，已修复后 strict/目标通过。UI 首轮测试样本相对路径多两层而失败，改为正确 API 路径后 13 项通过；自查补 canonical 等价输入重试键和局部键盘焦点样式。没有把这些失败写成 root 真实模块通过。

Git 继承警告：读取状态时共享 Git objects 中的 AppleDouble `._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` 提示 non-monotonic index，命令仍退出0且基线/remote可读；未擅自修改共享 `.git` 或修复 pack。

Orca 静态 SSR 合同样本临时检查：1440×1000 CSS viewport，client/scroll 同为1425、两列980/320；390×844，client/scroll 同为375、单列343；实际查看两宽截图与390全页，未横向溢出，来源、问题、长 Run/Trace、引用和历史可读。样本明显标记“静态渲染/非真实模块验收”，无模型请求；临时服务器及 tab 交接前停止关闭。原生 Tab 从来源 select 到重新载入按钮；发现按钮焦点轮廓不足后增加局部 `:focus-visible`。未把 SSR 的按钮/快捷键/弹窗当成已 hydration 的交互通过；实际 Enter/Ctrl+Enter、Modal Escape/焦点返回和真实宿主两宽由 root/D 验收。

## 未测、人工验收与 STOP

本 worktree 未启动产品 Web/API，不提供真实可用模块地址；仅上述短暂静态检查地址不作交付。没有读凭据/真实 env、数据库写入、付费模型请求、push、部署、改 schema/迁移/registry/Gate/原 owner/runtime/host/权限码/B13目录。真实授权、事务/并发、预算保留、generic 知识入口封闭、真实 Run/Trace/审计、导出下载、会员撤权/重登和发布替换/撤回均**未测**，必须 root 接线后串行完成。

本起点 registry 没有 B14 正式卡，本片禁止编辑 registry；不以 B13 的 verify:task 成功冒充本片。上表是候选目标验证；root 注册并执行正式 `verify:task`、真实成功/拒绝矩阵后才可将集成标为 CODE_VERIFIED。候选本地提交按派工精确标题，仅含本片目录/记录，不作正式接收。

人工验收：真实普通 query 成员登录→选择有效共享发布→有额外模型/operate 权限时提问→等待/刷新同一原任务→查看绑定准确版本/原文位置/Run/Trace→本人历史翻页刷新重登恢复→单独 export 授权下载 JSON；另一普通成员不得读取前者答案。依次撤回/替换/停用/删除/撤权重试上述全部读取及 generic 路由，均拒绝；另新私有草稿确认旧有效发布仍可读。以1440/390与键盘验证空/非空/失败/只读/冲突、失败保输入、模态关闭焦点及迟到/旧下载拦截。

Writer 在候选交付后 **STOP**；不自动续片，不改 root 集成。后续依赖为 root 的唯一真实 owner 适配、公共 Gate/宿主接线、正式门禁与真实验收。候选 SHA 在 Worker 完成邮件中给出；OWNER_CHECK_PENDING 保留。
