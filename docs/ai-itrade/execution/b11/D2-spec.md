IT-B11-D2 原知识owner企业私有资料与版本桥接

Linear865-216，唯一Writer D2；Run run_ea85fb033593。来源已验证dev b4e6c0bf523b7fd1b4bb2220fef7345da11ac977，代码前置task_7ff5d61fd112。原D已STOP候选c81203f6a2846094b1628ad1f5901a002c2c5abc，原D不是完整真实验收。本片目标60–90分钟最长2小时，截止2026-11-30 06:00。

仅允许新增 apps/api/src/plugins/aij-ai/knowledge-application/** 和 docs/ai-itrade/execution/b11/D2-candidate.md。禁止修改既有AiKnowledgeService/Controller/知识工具、aij-ai runtime、业务D目录、Gate/认证/RBAC/schema/migration/registry/锁/env/队列。SQL建议放允许目录；root负责共享接线/迁移/真实验收。不DB/凭据/真实模型/外部数据/新队列，不共享node_modules，不改Foundation，不push。

你实现原aij-ai知识owner的独立应用范围helper，原AiKnowledgeService由root构造并委托该helper；同一ai_knowledge_document/ai_knowledge_question/原版本/审计真值，不新建第二知识库Service/认证/权限体系。不要重复只读核验，缺口已明确。

冻结输入：主仓 docs/ai-itrade/execution/b11/{CONTRACT,M-owner-plan}.md；只读原D worktree /Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-ENTERPRISE-KNOWLEDGE/apps/api/src/plugins/ai-itrade/enterprise-knowledge/{owner.port.ts,types.ts,OWNER-PATCH.md}，这三份是精确D1结构。原AiKnowledgeService/ai-knowledge-retrieval/knowledge-csv-parser/knowledge-citation只定向读取。

## 唯一owner与持久化合同

root将给原AiKnowledgeDocument新增applicationCode/applicationScopeId/revision(default1)，旧行applicationCode=null保留通用Workspace合同。新企业资料固定applicationCode='ai-itrade'、applicationScopeId=context.enterpriseId、createdByMemberId=context.memberId；全操作同时限制workspace+应用scope+作者，不让管理员天然读取他人。通用旧接口由root排除applicationCode非null私有行，不能由UI隐藏兜底。

原owner新增最小ai_knowledge_document_version：document_id/revision/title/content/status/source_filename/source_checksum/actor_member_id/created_at，PK(document_id,revision)，原doc FK/不可变由SQL建议root接收。原文历史属于原owner，不是另一套知识正文真值。create/update同tx追加，CAS expectedUpdatedAt+revision。updatedAt须严格单调（快更新也至少+1ms），每次version递增。已有普通Workspace行不冒称自动具有历史。

原AiKnowledgeQuestion新增applicationCode/applicationScopeId/applicationContext(Json)/aiRunId可空。applicationContext只保存安全会话claim标识（sessionId/tokenVersion/sub，非Token）、project/enterprise及原文源版本/位置引用元数据；不要再存一份完整原文/答案/提示词。query/answer/citations仍原字段，保留原7天过期/purge。私有问题generic旧接口由root排除；幂等hash至少workspace+applicationScope+member+key，不能其他成员命中别人的结果。

## Helper与事务

导出 AiKnowledgeApplicationOwner（或同义唯一类）及自身中立结构types，不从业务插件导入运行时owner。构造注入原ClientAuthService/WorkspaceContextService/PluginRuntimeAccessService及parseImport函数port。parseImport(file)返回{content,sourceFilename,sourceChecksum}，root从原importDocument提取同一校验/CSV实现提供，不复制解析器。helper方法均接D1 KnowledgeOwnerContext（同tx、claims、visibility:'own'），必须复用原session/knowledge.manage/query+启用aij-ai；企业原Gate在外层同tx前后校验，不能开嵌套tx或网络IO。

实现D1 owner port的list/create/importFile/read/update/query/source/listQuestions/readQuestion/citation，ISO wire与位置类型完全一致；另外提供documentVersions和documentVersion便于root补真实历史页面。原Prisma基线没有新字段时，用原ORM创建基础行后同tx参数化SQL设置private元数据并写版本，或结构化rawSQL；不可any/ts-ignore假通过。用现有原CUID生成器/原ORM create，保持原知识ID格式，不另建身份。

query复用retrieveKnowledgeEvidence/knowledgeTerms规则，先限制own/application范围再排序分页/检索，不查共享资料后内存过滤。输出精确updatedAt和UTF-16 locations[{start,end,text}]，每项content.slice(start,end)必须===text；原excerpt可能拼接多个句子，不能当成一个连续子串；CSV位置指解析Row N文本，不是CSV原文件字节。

source精确当前版本+active+notdeleted，非本人/停用/删除404，版本变化409；相同原文换title等也准确当前性。问答列表/重读/引用必须先重检所有保存来源，不能仅当前点击引用；源版本变化409、私有来源失效404、过期410。不得暴露失效行旧query/answer/excerpt。

## 问答仅原owner状态方法，模型执行由root

你不调用原legacy AiModelExecution（其预算不等于已验证AiCenter32槽/1元），不enqueue新Job、不建模型网关。实现submitQuestion(context,{query,idempotencyKey})只在原Question保存queued intent+原evidence/captured source版本或refused(empty)，不能伪称已有Job运行。root随后在Gate事务外调用原AiCenter fixed Agent，再用以下方法同tx绑定/提交：
- prepareQuestion(context,questionId)：返回已授权query、保存的完整evidence/source版本及是否已有aiRunId；无provider IO。
- bindRun(context,questionId,{runId,jobId,promptVersion})：原Run/Job范围归属由root验证，写一次绑定，重复相同幂等，换Run409，不改已接受答案。
- settleQuestion(context,questionId,{runId,traceId,status:'answered'|'failed',answer?,failureCode?})：提交前所有当前授权和精确源版本复核；仅准确Run，answered后不可覆盖，实际调用失败留原Run不伪造零消耗。答案/citations/trace仍原Question owner。

这些新增方法的最终精确结构尽早Orca报root。root的runtime orchestrator负责原AiCenter submit/read、严格模型结构和Run/Trace/Budget、上下文recheck，D1问题默认关闭直到全链真实通过。不要在helper事务中等待模型或调用新嵌套事务。

先目标测试（用原tx/权限的明确替身，非真实DB）覆盖author/app/Workspace边界、原权限/会话、CAS/单调时间/append版本、真实原词项算法/精确位置、全部来源版本/历史/幂等/7天清理/Run写一次/失败不覆盖；局部strict/定向lint，SQL建议可审查。交候选SHA、精确diff、检查/未测/明确STOP，原名精确提交，不自行Done或改父依赖。

Placement: this machine (local), the user named it.
