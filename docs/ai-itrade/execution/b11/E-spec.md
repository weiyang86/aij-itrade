IT-B11-E 企业来源问答原模型三阶段接线

Linear865-218，唯一Writer E；Run run_ea85fb033593；来源最新已验证dev8c81cf643ed33739a21aee02ac80a7aa44cabbf3，代码前置I-210 task_b4eeecab5888 CODE_VERIFIED。D c81203f、D2 92fa231157fc4873a887d8679888378149840588均已明确STOP，只有目标/strict通过，原owner真实集成仍root负责。你按冻结结构独立开发，不提前开放真实问答。目标60–90分钟最长2小时，截止2026-11-30 06:00。

仅允许新增 apps/api/src/plugins/ai-itrade/enterprise-knowledge-runtime/** 及 docs/ai-itrade/execution/b11/E-candidate.md。禁止修改D/D2目录、原AiKnowledgeService/aij-ai模型owner、原model-execution目录、Gate/权限/公共路由/host/schema/migration/registry/锁/env/队列。只新业务orchestrator/固定Agent投影类，不新模型网关/队列/账本/问题真值。root共享装配/配置/真实DB及模型，你不接DB/私有配置/凭据/真实HTTP/供应商/外部消息，不共享node_modules，不改Foundation，不push。

定向只读主仓b11/{D2-spec,M-owner-plan,CONTRACT}.md；D2工作区 /Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-KNOWLEDGE-OWNER 下 apps/api/src/plugins/aij-ai/knowledge-application 的owner/types和D2-candidate；D工作区 /Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-ENTERPRISE-KNOWLEDGE 下enterprise-knowledge/{owner.port,types,service,controller}，原文件名以rg --files定向定位。基线缺D/D2时本目录声明结构兼容port供root DI，不在本worktree偷接未验证候选或修改共享文件。

## 冻结协议

复用ITRADE_BUSINESS_ACCESS，kind enterprise-knowledge。root将扩展 question-submit/refresh/settle 为operate，question-read为view；所有operate及提交前都要求原knowledge.query、workspace.ai.execute/read和原企业operate；同tx原session/成员/企业/author/source校验。不能在Gate事务中调用另开同Workspace advisory事务的原AiCenter Service，更不能等网络。

原D2唯一owner方法（均接同tx+claims+visibility:'own' context）：submitQuestion(ctx,{query,idempotencyKey})只保存queued intent+真实词项evidence或refused空命中；prepareQuestion(ctx,id)返回{questionId,query,evidence:KnowledgeSearch,sources:[{documentId,revision,updatedAt}],aiRunId,runtimeJobId,promptVersion}；bindRun(ctx,id,{runId,jobId,promptVersion})一次绑定；settleQuestion(ctx,id,{runId,traceId,status:'answered'|'failed',answer?,failureCode?})前重检全部来源/原授权且不得覆盖已接受答案；readQuestion/list等原owner负责7天及当前来源。精确types以D2文件为准，root把owner构造进原AiKnowledgeService，不另存业务问答表。

交付业务orchestrator（root可委托D1 submit/read并新增POST refresh Controller，不要求你改D1/route）：
1. submit(request,input)用Gate+owner保存/重放intent，真实空资料refused不调用模型。
2. 授权prepare冻结证据，事务外原AiCenter fixed Agent submit（稳定key由project/enterprise/member/questionId绑定），然后再次Gate+owner.bindRun；实际已消耗但撤权阻止bind/settle时，原Run/预算保留，不能伪造零费用。
3. read/refresh先授权原Question和所有来源，再事务外读取**已绑定**Run；禁止GET历史为了方便新建收费请求。可以显式refresh一个pending intent，但新提交只能由明确POST/allowSubmit路径触发，不能读到null Run就自动收费。
4. succeeded严格解析后Gate+owner settle，failed/unknown保留原运行并可解释；queued/running保持原状态。读已接受答案只从原owner并重检来源，不反复调用模型。相同Run重复settle幂等，换Run/旧源409，source权限失效安全拒绝，失败不覆盖已接受结果。

可以新增本目录Controller提供POST /client/plugins/ai-itrade/enterprise-knowledge/questions/:id/refresh，复用原guards/Origin/CID/exception/private no-store；D1原create/read routes root以composition包装服务委托你，勿复制D1全部CRUD。根DI/Controller注册和UI调用root串行接收。

## 原模型桥接

沿用原model-execution/ITradeFixedAgentModelService、types/原AiCenterRunDriver，选固定Agent代码 itrade-enterprise-knowledge-v1、Prompt版本 itrade-enterprise-knowledge/v1；导出精确可信instructions/inputFields/maxLengths给root登记。仅 questionText/evidenceJson两个文本字段，各<=2000字符（B10真实上限），默认输出<=1500tokens。原预算32请求/1元不提高，真实调用root统一安排。

本目录可提供继承固定模型基类的窄业务投影，不修改原基类。root需要返回真实jobId供D2绑定：从原aiAgentRun按project/workspace/member/固定agentCode/runId校验，跟原submit/read结果准确绑定，不能由HTTP传jobId。可在窄模型类构造器保存只读原store用于这一步；Run/Job/Trace仍原owner。

provider输入只保存源evidence摘要，使用a..e等受控来源标签，不向外发业务身份/企业ID/来源文件ID/凭据；完整来源版本/位置留原owner。复用原redactAiExternalText，不另造脱敏器。证据投影有界，超过合同明确拒绝或以标明的摘录限额选取，不能静默更换原保存来源集合。

输出建议严格JSON {answer:string,citations:[{source:'a',quote:'exact supplied excerpt'}]}：answer长度/keys/来源标签/重复/引用quote必须校验，quote与**同一原脱敏后供应商输入**一致，拒绝模型虚构引用；保存答案仍绑定原完整evidence，原UI当前原文与位置来自D2，不把脱敏quote冒充未脱敏原文位置。模型内容不执行，不作为权限/法律/最新政策结论。严格格式失败保留原Run/Trace和成本，不能假成功或自动重复收费。

目标测试必须覆盖三阶段Gate内外顺序（模型调用时无活跃业务tx）、empty零调用、来源/身份失效时不submit/不settle、已消费后提交403保留Run、不靠旧客户端输入、幂等/并发/旧Run/unknown/严格结构引用/历史读零新增请求。替身明确非真实供应商。局部strict/定向lint、精确diff、SHA/未测/明确STOP，原名精确提交，不自行Done或改父依赖。尽早Orca报告最终port/固定Prompt供root并行配置。

Placement: this machine (local), the user named it.
