# M 原owner装配计划（尚未验收）

20:11–20:25源码核对补充：A冻结/client/plugins路径/不可变review与decision/current来源版本；root Gate新增固定review词汇、AND原Workspace review权限及前后重检，目标125项/完整API类型通过。最初1个目标失败来自替身在同一harness回滚后多次前置400审计的断言；分离各独立非法请求fixture后通过，未改产品期望。原M Task无法无Dispatch标dispatched（task_not_startable），保持ready；Linear明确总控工作中，不能伪造Dispatch。

## D原owner不可省略装配

- 现AiKnowledgeService/Question是唯一知识正文/问题owner，但genericWorkspace接口按共享授权。仅新业务路由加author过滤会被原通用入口旁路；需要在原知识owner增加applicationCode/applicationScopeId（旧行null，原合同保持），通用接口明确排除私有应用行。新企业资料同时限制own author+enterprise/workspace，禁止通用接口旁路。
- 原正文没有不可变历史。最小新增原owner内document revision及version表，由原owner同tx创建/更新/CAS/追加，旧更新逻辑不冒充历史。D候选updatedAt只能声明当前源版本，完整P1须补真实历史。
- 原知识问答直接AiModelExecutionService，其budget是原evaluation路径，不能直接当B7/B10 AiCenter累计32/1元已验证路径。本批问答必须继续原AiCenter Run/Job/Trace/Budget。知识Question保存原Run/Job关联，不能另造队列/账本。模型submit/read不得在外层Gate事务嵌套同Workspace advisory锁，需原知识owner三阶段：授权保存intent/evidence→事务外原AiCenter submit/read→同Gate+原owner再次授权和来源版本重检后提交答案。D port现阶段保持questionsEnabled=false，root在明确STOP后以composition wrapper适配，不并发修改D目录。
- 原来源当前性需要锁定所有保存citation doc版本，不只点开的引用；history/list/replay/read/export都复核；源变更409、源停用/删除/非本人404、企业/成员撤权403、会话失效401。原7天清理保留，不在application metadata留完整正文副本。问答本批不含向量检索。

## 运行/预算

原owner实读累计24/32，已用含预留0.089942元，其中历史未结预留0.028384；B11新增0/剩余8；硬1元/32不提高。脚本b11-model-accounting.mjs仅只读原计费/Trace并保存忽略证据，无第二账本。b11-resources.mjs已plan：只Aadmin唯一合成身份review；明确少量合成role的原knowledge.manage/query，无广泛review、无恢复/替换；尚未apply。执行前继续目标/容器/卷保护，变更在原AuditLog记录。
