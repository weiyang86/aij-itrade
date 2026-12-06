# B44 AI分析决策与决策报告

负责人要求实际优化AI分析决策：与经营工作台区分，以系统业务统计为依据给分析和AI建议，提供报告下载。延续无人值守、必要判断与逐卡提交推送dev授权；不部署服务器。基线 `afcacf9f28d9f83be8bf5c658f85e2d22cc624df`，dev与origin/dev一致且干净。Run `run_9bd4531783af`，总控terminal `term_723ff9e7-9d62-4565-80f1-5a2ec2a07801`。

## 有限卡和写入边界

| 卡 | 逐字提交名称 | Writer/范围 | 上限 |
| --- | --- | --- | --- |
| IT-066-A | IT-B44 授权业务综合分析与决策报告 | API Worker，原overview/question/model owner的业务专属扩展与Word输出 | 4h |
| IT-066-B | IT-B44 AI分析决策成果优先界面 | Web Worker，analysis-cockpit及局部analysis-reports组件/状态/类型/测试 | 3h |
| IT-066-M | IT-B44 分析决策集成验收 | 总控，宿主装配/迁移/模型配置/registry/真实验收与dev集成 | 3h |

独立注册子Worktree、One Writer、精确基线、独立冻结依赖。Worker不写根dev、全局module/guard/registry/schema/migrations/依赖锁文件/env/DB，不做付费模型/重型构建。候选局部类型/测试/lint通过原名本地提交，STOP/clean后交总控。总控串行原隔离DB/正式verify:task/原生产构建/真HTTP/UI/Word逐页，按原名提交推送回读；出口OWNER_CHECK_PENDING。无冲突批内接续不逐次确认。

实际A `task_0b779a0c4901` / `ctx_9c0b67727e63` / `/Users/lei/orca/workspaces/aij-itrade/b44-decision-api`；B `task_9ebbffdef313` / `ctx_6d39419f063b` / `/Users/lei/orca/workspaces/aij-itrade/b44-decision-web`。I-A `task_0211585b5584`、I-B `task_10a592a8167f`分别依赖真实候选；I-M `task_f7bbe688ae15`依赖两个集成Task。

源码追加必要统计缺口：原`lead-records`内连接publication，漏掉原leads owner中`publication_id=NULL`的手工线索。A额外允许修改原business-overview-extension的metrics/types/tests，复用原leads同活动/父任务/Workspace/合成状态和可见性口径计入manual/landing-form全部跟进状态，不读联系内容；旧保存快照不回算。根定向适配原Web V2来源类型/解码，lead publicationId可null、publication仍必需精确id。统计owner保持唯一，不另写一套决策聚合。

## 已确认复用证据

- 当前analysis路由用 `AnalysisCockpit`，与`OperatingCockpit`同消费原V2统计，当前以八个数量卡/条形图为主；旧`analysis-decision`Tab壳并非当前入口。
- 原 `BusinessOverviewService.overviewV2`/`detailsV2`与`lockCohort`已有八类事实口径，按当前授权企业和本人/分派范围。原`BusinessQuestionsService`拥有保存快照、幂等、Run恢复、来源重核和审计；原`ITradeBusinessQuestionModelService`复用固定agent owner，但旧五题仅六指标且snapshot service限制synthetic。
- 原Word实现 `trade-reports/word-renderer.ts` 与已装 `docx` 可复用版式/安全规范；不得另建通用报告引擎或身份/预算/Run账本。
- 原问题表guard白名单q1-q5和固定旧agent；总控需要最小迁移扩展新决策类型和严格类型→agent/prompt对，不改旧记录/迁移。

## 冻结业务与线协议

1. **范围与事实**：当前企业、当前账号有权记录，7/30/90天；八项原V2指标：marketing-tasks/marketing-results/trade-documents/recognized-documents/review-reports/campaign-drafts/publication-records/lead-records。沿用全部原时间、去重、合成/真实分隔、可见性和来源锁；不得加总父子记录为经营总量、用异实体计算转化/收入/增长/风险分数、从缺模块推零。页面说明覆盖范围，不声称跨企业全库。新决策允许真实enterprise，旧五题合成限制保持。
2. **原问题owner扩展**：新增内部固定题型 `d7`/`d30`/`d90` 对应7/30/90天，复用原scoped parent、原business_question表、原gate动作create/list/read/refresh/export/settle。不得复制request/answer/Run/成本owner。旧q1-q5定义、输入与旧agent/prompt字节保持；旧列表不得让新类型破坏原五题客户端。新决策列表只新类型；新旧detail/refresh/export路径须明确区分，不能靠客户端过滤。新快照依旧保存准确授权来源和原八指标定义/时间/去重；统计不随浏览器自报。
3. **新决策API**（由总控注册Controller）：base `/client/plugins/ai-itrade/analysis-decisions`。POST body `{enterpriseId,days:7|30|90,requestKey}`；GET query `{enterpriseId,page,pageSize}`；GET `/:id?enterpriseId`；POST `/:id/refresh` body `{enterpriseId}`；GET `/:id/word?enterpriseId`。create/refresh原Nest201，读取200。DTO拒绝其他键，包括用户facts/answer/scope/agent。原权限operate/view/export及AI execute/read独立核验，不新建权限owner。
4. **JSON响应**：DecisionDetail `{question,snapshot,answer}`，沿原QuestionDetail字段；question.questionId为d7/d30/d90，days匹配，title中文业务综合分析报告，status queued/running/succeeded/failed/empty。snapshot沿原QuestionSnapshot字段（enterpriseId/asOf/from/to/timeZone/days/recordVisibility/synthetic/metrics/sources/sourceRecordIds），metrics允许准确八类V2；sources允许原V2扩展来源必要campaignId/publicationId/status字段，保持显式验证。answer仍 `{summary,observations:[{metricId,value,text}],nextChecks:[{metricId,text}]}`，八条准确观察、最多三条证据相关行动建议；旧六指标验证不放宽。列表 `{items,total,page,pageSize}`沿原summary，只有新题型。
5. **模型**：新固定agent `itrade-analysis-decision-v1`、prompt `itrade-analysis-decision/v1`；沿原AIJ fixed-agent/原批准text模型/原预算、计费、身份、幂等与I/O外事务执行。输入字段仍questionId/questionText/snapshotJson，仅传准确统计和定义，不传联系人、明文文件或秘密。新prompt提供综合分析/优先建议、每条建议绑定事实metricId，禁止编造数字/因果/收入/成交/合规结论；保存后验证精确value与id，失败保留原Run可恢复。旧agent和历史pin不改。Worker交出export的agent规范，模型catalog/private pin由总控配置。max字符沿原2000上限，原八指标完整投影若超限先报告最小字段方案，禁止截断/扩全局限额。
6. **报告**：Word MIME `application/vnd.openxmlformats-officedocument.wordprocessingml.document`、filename `analysis-decision-<id>.docx`，有封面、企业/周期/截止时间、摘要、准确指标表、重点发现、行动建议、统计口径与来源。复用已安装docx和原业务Word规范，最大5MiB，中文可读，页眉页码/表头/标题自然分页。只导出已保存成功或empty快照；空数据明确未调用AI，失败/处理中不冒充结果。权限和每个旧来源在下载前重核，审计提交后才发headers/bytes。页面预览与该选定保存报告同源；禁止客户端拼接历史答案与当前事实。下载不新增模型调用或保存记录。
7. **Web**：沿品牌深蓝/蓝色，阅读面白底，系统中文字体/数据等宽数字；以报告摘要→重点发现→优先行动为视觉核心，统计压缩为证据区，记录明细/口径折叠或弹窗。主动作“生成分析报告”，成功后“下载Word报告”，历史与处理中恢复易找；旧五题可留在次要折叠入口，不默认占大半页。当前统计与已保存报告分别标截止，周期不一致不能悄悄混用。企业/账号/周期切换、迟到副作用、dirty/pending、403清空、焦点/移动端、原SideEffectFence保持；浏览/切Tab不调用AI。不可用说明原因，不显示假结果。
8. **Web接缝**：保留原AnalysisCockpitProps，新增可选 `decisions?: DecisionApi`、`decisionPermissions?: {operate:boolean;export:boolean;execute:boolean;readRun:boolean}`、`onDecisionDownload?: (file:DecisionWord)=>void`。Worker导出 `DecisionApi`（create(input,signal?),list(enterpriseId,page,pageSize,signal?),detail(enterpriseId,id,signal?),refresh(enterpriseId,id,signal?),word(enterpriseId,id,signal?)），`DecisionWord={blob:Blob,originalName:string}`；create input同POST。原宿主原SDK+SideEffectFence adapter及一次性Blob sink总控装配；局部状态先完成精确binding校验后才交download，不能直接new URL绕围栏。

## 根实际验收界限

继续使用原Web4775/API4776/PG55440与账号、凭据、上传目录。先保存原业务数据、Run快照和全部预留哈希。新决策真实模型最多一次，零重复自动生成；空数据/权限/CAS/来源撤回等其他场景使用纯合成目标测试及原隔离回滚/HTTP拒绝，不能对客户任务做破坏性试验。额度1168/10元、账期、旧未知预留不重置，旧失败不覆盖。实际Word下载逐页渲染检查；真实桌面1440/手机390页面及实际空/成功/拒绝入口。需新迁移时总控先核原函数/约束再定向扩展，原数据不可回填。最终CODE_VERIFIED后停止本批，负责人验收；未实施的部分明确记录。
