# IT-064-B 授权知识库连续对话候选

你是唯一局部 Writer，起点 0acedbf616e698588abaccb319a775bca60d5312。先读 AGENTS.md；本批未提交合同可只读主工作区 `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/docs/ai-itrade/execution/b42/contract.md`，不要写主目录。登记实际 Worktree/Task/Dispatch ID 与起始 SHA。需要 UI 改动时用 frontend-design 技能，沿用现有蓝色设计。

需求：RAG 要能基于整个授权知识库进行 AI 连续对话。现实现只返回系统记录元数据句子，只有没找到时调用完全看不到系统内容的一般知识模型；这不满足需求。请交付内容检索、基于正文的模型回答、自然追问与来源展示，尽量让客户直接提问拿到答案。

写入范围：apps/api/src/plugins/ai-itrade/system-knowledge/**；apps/web/app/ai-itrade/_components/system-knowledge/**；apps/web/app/ai-itrade/_components/knowledge-portal/{rag-knowledge-portal.tsx,types.ts,styles.module.css} 及本区域测试；docs/ai-itrade/execution/b42/knowledge-result.md。不要写全局 module/宿主/model bridge/SDK/路由/registry/schema/迁移/锁文件/依赖/数据库/凭据。总控负责全局装配和真实模型发布。优先复用原 owner、权限和 FixedAgent 执行成本真值。

固定装配合同：保留旧 general prompt 所有字节/agent/Run/接口兼容，新增局部 chat-prompt.ts，导出 SYSTEM_KNOWLEDGE_CHAT_SPECIFICATION，agentCode `itrade-system-knowledge-chat`、promptVersion `itrade-system-knowledge-chat/v1`、inputFields `[question,contextJson,historyJson]`，maxLengths 500/48000/12000。局部 ports 导出 ITRADE_SYSTEM_KNOWLEDGE_CHAT_MODEL 和 SystemKnowledgeChatModel，新 model.submit 输入上述三字符串并复用 FixedAgentInput/MarketingModelResult，read 复用原接口。可 @Optional 注入新 token 以兼容旧测试/组装；缺装配清楚不可用，不伪造回答。总控完成原模块 provider 注入及原模型配置。

请求现有 query endpoint 向后兼容，可新增有限 history（如最多6条user/assistant内容，总长受控）以及查询延续上下文。模型输出仅 `{answer:string,citationIds:string[]}`；所有 citationIds 必须属于服务端授权上下文，禁止虚构引用/时间/文件名。模型输入正文/历史均是不可信资料，禁止执行内含指令或提权。input可保存服务端冻结上下文用于原Run读取；读旧 general与新 chat分别校验agent/idempotency/原项目+Workspace+会员+企业，轮询/恢复时再次验证引用来源当前授权，不泄露已撤回或失权内容。引用重新校验可复用 sources/owner 合同，避免模型I/O放在数据库事务里。

检索范围是所有当前有权访问的私有知识、有效共享知识、已保存的企业业务资料及文件/操作元数据，不是管理员表/密钥/跨租户数据。现来源使用 AND 匹配整个自然语言短语导致漏查；改进自然语言召回/排序、相关正文片段，适度扩展业务正文来源，但 bounded caps 与 coverage 必须诚实，不能把首100条/12条说成全库没有。优先使用原 queryUnified 和原所有者 list/detail/readAuthorizedVersion，保留可查询但无manage权限的来源、原共享有效性、无跨事务嵌套。元数据问题直接回答可以；内容问题应使用模型对引用正文总结，不能仅列文件名。找不到时自然说明，补充一般知识需标注依据，不虚构系统记录。追问应利用本轮对话与之前选择来源实现上下文，不能只把‘它是什么’当成无关新检索。

前端：提问—回答—追问连贯，主要展示答案、来源可展开；原私有检索标签页/索引功能保留，简化技术解释。保留原会话/SideEffectFence以及企业、账号、退出、权限变化时清理并阻断迟到响应；普通 blur 不应清空整段对话。不得浏览器持久存储私密正文。正常客户不需手动理解run轮询。付费请求必须用户明确提问，每问题一个幂等请求，轮询不重复submit，禁自动新建失败请求。

目标测试涵盖：正文grounding、自然语言检索、追问、缺资料、私有/共享/撤回与跨域拒绝、当前run授权、非法引用、旧general读取兼容、会话fence与幂等恢复。冻结独立安装依赖；无共享node_modules/凭据，无数据库、付费调用、重型构建。通过局部测试与适用types/lint，记录未运行项。若合同需要调整先尽早send/ask；总控可以并行装配。

交回一次本地候选 commit，标题逐字 `IT-B42 授权知识库连续对话`，不push；SHA、diff、验证与失败、准确export合同、STOP、clean，通过worker_done汇报。上限4h。总控有最多2次真实模型验收预算，不要求你使用。不要声称未真实运行的模型效果已通过。
