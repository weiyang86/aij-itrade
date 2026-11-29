IT-B9-A 贸易分析建议服务与人工版本
Linear865-198。起始SHA 6fcc009168a861767fe5f922a244d3cc8abf7b03。预算45–75min最长90min。只实现上述C1 A后端范围，原trade-recognition/model-execution/trade-reports只读复用参考。target: node --test -r ts-node/register src/plugins/ai-itrade/trade-analysis/*.test.ts（精确实际文件，不含._）；局部strict/定向lint。允许目录内migration-proposal.sql但不执行。先冻结导出类型/readConfirmedInScope与模型port，按合同实现。公共schema/DB/registry/原Gate和models配置root。完成交精确diff/候选SHA/测试/未测/STOP；若有合同缺口及时Orca ask但继续独立已知部分。

# B9 最小冻结合同 C1（2026-11-29 07:05:28开工，10:30截止）
来源dev 6fcc009168a861767fe5f922a244d3cc8abf7b03。代码前置 task_514101b43922。原父卡/负责人验收保持。10实现工程小时/6片上限，首波A/B/C/D+rootM计5片。总控独占DB、私有配置、原模型装配、公共Gate/路由/Host/registry/schema/migrations。原Foundation只读，不共享依赖/上传/凭据。Worker Node24、pnpm10.0.0，各自独立安装，目标检查为主，完成精确候选+测试+STOP，不跑DB/真实模型/服务或改全局环境。

## A/B：贸易分析 C1
A独占 apps/api/src/plugins/ai-itrade/trade-analysis/（含SQL建议，仅不执行）。B独占 apps/web/app/ai-itrade/_components/trade-workbench/trade-analysis/ 新目录；允许修改原trade-documents-panel.tsx/documents-types.ts的可选analysis props，以及现有reports-{types,source,model,state}.ts、trade-reports-panel.tsx、trade-reports.test.mjs以兼容v3；API只允许新增 trade-reports/analysis-snapshot.ts 纯投影文件。原API ReportService/DTO/types与公共装配root独占，B不改。A不得改B目录；B不得改A目录。除范围内必要交接文档，其余公共文件禁止。输入来源只读原已提交实现，不能借读.env。

固定Agent itrade-trade-analysis-v1 / Prompt itrade-trade-analysis/v1；A模型port ITRADE_TRADE_ANALYSIS_MODEL，类型复用原MarketingModelContext/Result；submit(context,{idempotencyKey,input:{documentType,text,fieldsJson}})，read(context,runId)。fieldsJson为服务器保存人工字段JSON字符串，原text<=6000 UTF8/UTF16，fieldsJson<=4000 UTF8/UTF16，总体UTF8<=9000，否则400不截断；无供应商密钥/运行队列/成本账本。Root提供固定Agent adapter。

建议结构：
{documentType:"contract"|"packing-list"|"invoice",summary:string,
 items:[{id,kind:"observation"|"data-gap"|"logistics-check",title,detail,quote,occurrence,start,end}]}
最多6项，summary<=1200/title<=120/detail<=500/quote<=500。模型仅输出quote/occurrence，UTF16 start/end由服务器按原文精确计算；不可虚构引文或法律结论。所有data-gap/logistics均显示待核实，不作可信风险判定。
人工内容 {summary,items:[{id,kind,title,detail}]}：id/kind必须与已保存建议一致，建议及quote不可修改；人工版本单独append且带操作者/时间。每次确认可形成reviewRevision1、2...，CAS冲突409，保留模型原结果。

基础路由 /client/plugins/ai-itrade/trade-documents/:id/analyses：
POST {enterpriseId,expectedRevision,idempotencyKey} -> AnalysisDetail
GET ?enterpriseId&page&pageSize -> {items:AnalysisSummary[],total,page,pageSize}
GET /:analysisId?enterpriseId -> AnalysisDetail
POST /:analysisId/refresh {enterpriseId} -> AnalysisDetail（同原Run，不自动新key或新收费）
POST /:analysisId/review {enterpriseId,expectedReviewRevision,review} -> AnalysisDetail（0表示首次）
GET /:analysisId/reviews?enterpriseId&page&pageSize -> 保存人工版本页
GET /:analysisId/reviews/:revision?enterpriseId -> 保存人工版本。
AnalysisSummary {id,recordId,enterpriseId,sourceRevision,sourceIsCurrent,requestedByCurrentMember,runId,status,promptVersion,parseErrorCode,reviewRevision,createdAt,updatedAt}
AnalysisDetail {analysis:AnalysisSummary,source:{revision,draft:TradeDraft},suggestion:Suggestion|null,review:ReviewVersion|null,traceId?}
ReviewVersion {revision,summary,items,confirmedBy,confirmedAt}。
source允许选择真实已保存历史版本，必须绑定不可变源；迟到结果只属于该源，不覆盖当前文档或人工版本。refresh只允许原requester，记录view/list仍走原本人/分派/企业范围；每请求和提交前重验。原Run unknown/failed保持、不自动再收费。

BusinessAccess固定事件 trade-document.analysis-{request,list,read,refresh,settle,review,reviews,review-read}；list/read/reviews/review-read=view，其余operate。request/refresh/settle还复验原workspace.ai.execute与workspace.ai.read，由root原Gate接收。模型等待无长DB事务，提交前重验。
A公开 readConfirmedInScope(scope,recordId,analysisId,reviewRevision) 方法给原Report owner在同事务读取可信分析投影（含source/run/trace/prompt/suggestion/人工版本），不要另建报告或文件存储owner。

报告继续原 /trade-documents/:recordId/reports API：
create输入扩展 {enterpriseId,sourceRevision,analysisId?,analysisRevision?}；两字段同有才生成v3，原v1/v2不变。v3 title="贸易分析建议报告 / 待人工核实，不构成合规结论"。
snapshot保留原enterprise/source/createdBy/createdAt/format，formatVersion3，analysis:{id,sourceRevision,runId,traceId,promptVersion,suggestion,review:ReviewVersion}；可保留适用的原recognition投影。原文件仍走原独立授权。
B新增纯函数 buildAnalysisReportSnapshot(base,analysisProjection)，root调原ReportService接入，不能复制Report owner。
v3 Summary在原字段外可带analysisId/analysisRevision。Root审查最小迁移：v1/v2旧唯一性/不可变触发保持，v3按record/source/analysisId/reviewRevision幂等，不覆盖旧报告。

B AnalysisPanel受控props：
{api,enterprise:{id,name},document:{id,revision,draft,synthetic?}|null,permissions:{view,operate,export},sessionKey,executeAllowed,readRunAllowed,onReportCreated?}。
api submit/list/detail/refresh/review/reviews/reviewVersion与以上合同同形；真实Api adapter复用clientApi+SideEffectFence（root提供或B独立新文件），不持久化身份/原文到localStorage。原TradeDocumentsPanel新增可选analysis配置，root宿主接线。未就绪不启用真实动作。v1/v2兼容、历史/并发/撤权/输入保留/键盘两宽为目标。

## C/D：业务处理概览 C1
C独占 apps/api/src/plugins/ai-itrade/business-overview/。D独占 apps/web/app/ai-itrade/_components/business-overview/，原OperatingOverview只读复用；不修改旧overview/globalCSS/公共Host/路由。

GET /client/plugins/ai-itrade/business-overview?enterpriseId&days=7|30|90
-> {enterpriseId,asOf,from,to,timeZone:"Asia/Shanghai",days,recordVisibility,synthetic,metrics:[{id,label,value:number|null,status:"ready"|"unavailable",reason?,definition,timeField,dedupKey}]}
GET /business-overview/:metricId?enterpriseId&days&page&pageSize
-> 同范围/时间窗元数据 + {metricId,items:[{id,recordId,kind:"marketing"|"trade"|"campaign",title,createdAt,href}],total,page,pageSize}。
同一响应明确UTC ISO [from,to)，asOf=to，from=to减days*24小时，展示时区Asia/Shanghai；统计与明细相同SQL条件。客户端不自算总数。

六项固定ID/含义：
marketing-tasks：active营销任务记录数，created_at，按recordId；
marketing-results：已保存文案结果版本数，版本created_at，generationId+revision；
trade-documents：active贸易文档记录数，created_at，recordId；
recognized-documents：该窗口内有原succeeded Run且严格建议有效的识别记录所对应文档去重数，识别created_at，recordId；
review-reports：已保存报告快照数，报告created_at，reportId（包含真实已装格式）；
campaign-drafts：当前draft活动数，活动created_at，campaignId。
都只统计当前项目/企业、active父业务记录及与scope.synthetic一致的数据；user按原本人/明确分派，其他角色只按原授权企业，不作全项目。报告/生成/活动按原父recordId范围。recognized明细选每文档最新符合条件识别，不因JOIN/赋权行重复膨胀。未装数据null，不凭空造0。
C可以优先保4项而将未稳定项明确unavailable，但不可错误计数；任何缩小先报root，已显示为ready必须可复算。

Root原Gate新增 collection事件 trade-document.overview-read / overview-details，action=view，不要求recordId；scope来自原BusinessAccess，内部查询同时限定真实kind/父ACL。Root权限/入口统一串行接收。
D props {api,enterprise:{id,name,synthetic?},sessionKey,onOpenRecord({kind,recordId,id,href})}；api.overview({enterpriseId,days,signal?}) / details({enterpriseId,days,metricId,page,pageSize,signal?})。原真实SDK、取消/身份fence与企业切换清空，目标1440/390/键盘/重登。
Root链接宿主 /ai-itrade/business-overview，后端授权导航；href只为已知本地营销/贸易/活动详情目标，root接收真实recordId深链，不信任客户端字段为授权。D不得把概览叫完整经营指标或用假数据填满原型八卡。

## 接收与时间
07:05:28实际开工；09:15不开>30min、09:30冻结、09:50只修复验证、10:10STOP、10:20最终clean HEAD、10:30 OWNER_CHECK_PENDING。模型/DBroot独占、每卡目标测试+适用strict/lint、root正式verify:task与真实HTTP/页面。超过90min交回，未知不当STOP。候选提交只精确本卡差异，标题正式任务名。第三模块仅两主线实测通过且09:00前可控再评估，第6片不自动启动。

Placement: this machine (local), the user named it.
