# B10 五问数最小合同 Q1

来源411580a，B9集成task_06c18e92171f。A只business-questions API新目录，B只business-questions UI新目录；root拥有原Gate/原ScopedRecord归属扩展/Overview只读snapshot adapter/固定模型adapter/运行配置/路由与宿主/schema/审定迁移/registry/DB/模型实测/dev。未有席位不得宣称A/B已启动；少于约2小时不新铺双端。原154/153/155/112/113完整范围和blockedBy保持。

## 数据与问题

问题ID固定q1..q5：q1近7天业务处理记录概览（全部六指标）；q2近30天营销任务与已保存文案版本（marketing-tasks/marketing-results）；q3近30天贸易文档与有效识别（trade-documents/recognized-documents）；q4近30天已保存报告与活动草稿（review-reports/campaign-drafts）；q5近90天记录结构及后续人工核实建议（六指标）。客户端只能选ID，不自报days/数据/角色/问题文本。

QuestionSnapshot = {enterpriseId,asOf,from,to,timeZone:"Asia/Shanghai",days:7|30|90,recordVisibility:"enterprise"|"own-or-assigned",synthetic:boolean,metrics:OverviewMetric[],sources:(OverviewItem & {metricId:MetricId})[],sourceRecordIds:string[]}。OverviewMetric/OverviewItem/MetricId沿用B9原类型；sources最多10项、每项title最多160，记录完整可复算计数，不截断总数。sourceRecordIds是本次实际统计/引用用到的全部原父记录去重ID，最多500（超出明确拒绝，不能静默丢弃授权依据）。UTC[from,to)，所有选中来源必须ready；缺表拒绝不计费，真实空可保存empty且不调用模型。

root提供token ITRADE_QUESTION_SNAPSHOT：read(scope:BusinessScope,questionId:"q1"|...|"q5"):Promise<QuestionSnapshot>；assert(scope,snapshot):Promise<void>。read在原授权事务中复用B9指标与SHARE父/Assignment锁，返回真实SQL口径；assert在每次列表/详情/导出、模型提交前后重验全部sourceRecordIds的当前项目/企业/active/当前本人或分派可见性并持原锁，角色变窄、撤分派、停用/撤权失效则403。新增记录不使历史失效；源数据后续值变化不改写当时快照。快照读回不可因答案本人所有而绕过原来源授权。Snapshot持久内容不从HTTP接收。

问数是合法的新业务kind business-question，必须在原ai_itrade_scoped_record建立self-owned父记录，不伪装营销/文档；root扩展原Gate固定kind/event，不新建身份/权限/Assignment真值。历史本批只本人：A查询限定owner_member_id/member_id=scope.memberId，其他管理员或分派者也不因此获得他人答案。create/list/read/export与refresh/settle均走原BusinessAccess；create后原Gate校验真实self-owned父记录，refresh/settle还重验workspace.ai.execute/read。原父范围事件与统计六项不把问数计成营销/贸易。

## API / DTO

base /client/plugins/ai-itrade/business-questions。
POST base {enterpriseId,questionId,requestKey} -> QuestionDetail，201。原请求Key16–128 ASCII，按项目/企业/member/Key建立唯一hash并绑定问题ID；同键永远复用原快照/原Run，不用新asOf制造冲突，不自动重新收费。不同问题同键应409，不混用；同键绑定内容由服务器验证。
GET base?enterpriseId&page&pageSize -> {items:QuestionSummary[],total,page,pageSize}，只本人；返回条目亦重验保存来源，不泄露失效答案，存在失效来源可整体403并提示刷新范围，不以静默省略伪造总数。
GET /:id?enterpriseId -> QuestionDetail；POST /:id/refresh {enterpriseId} -> QuestionDetail（原Run，201，只有本人/当前operate+execute/read）；GET /:id/export?enterpriseId -> JSON下载（export权限，原Gate提交后才发送字节）。不做答案编辑，不自建报告/FileAsset；导出此业务JSON本身，沿用原fence/sink。
QuestionSummary = {id,enterpriseId,questionId,title,days,status:"queued"|"running"|"succeeded"|"failed"|"empty",runId:string|null,traceId:string|null,createdAt:string,updatedAt:string,errorCode:string|null}。
QuestionDetail = {question:QuestionSummary,snapshot:QuestionSnapshot,answer:QuestionAnswer|null}。
QuestionAnswer = {summary:string,observations:{metricId:MetricId,value:number,text:string}[],nextChecks:{metricId:MetricId,text:string}[]}。
answer严格白名单：summary<=600、1..6 observations且ID唯一/覆盖本问题选中指标/数值与快照完全相等、text<=300、nextChecks<=3且metricId存在/文本<=300。叙述字段禁止阿拉伯/全角数字，事实数值由应用从服务器快照独立渲染，模型叙述仅为待核实建议；禁止把数量解释为收入/增长/效率/法律结论。空数据无answer/statusempty，不冒充模型成功。原模型succeeded但JSON不合法记failed+parse error，原Run/Trace/成本保留不伪造零成本。

## 原模型与事务

token ITRADE_BUSINESS_QUESTION_MODEL，submit(context:原MarketingModelContext,{idempotencyKey,input:{questionId,questionText,snapshotJson}}):Promise<原MarketingModelResult>；read(context,runId)同原port。Agent itrade-business-questions-v1 / Prompt itrade-business-questions/v1；root固定adapter/原唯一AIJ owner。snapshotJson由A从root可信snapshot白名单投影生成，排除sourceRecordIds大数组（但保存在业务快照供来源重验）；只包含所选真实metrics和最多10条来源，不传身份/权限或客户凭据。questionId<=16/questionText<=200/snapshotJson<=7000 UTF8与UTF16，超长拒绝不截断事实。

A先在原Gate事务持久父记录+快照+唯一绑定，commit并释放锁后调用原模型；原结果提交前重新Gate与snapshot.assert；不持长事务/业务锁等待网络。Run unknown/outcomeUncertain沿用原MarketingModelResult，刷新不新建Key。实际付费但提交被拒保留原AI owner记录。A只建议最小Question持久表和不可变快照/绑定约束，root审SQL/Prisma/迁移并执行，Worker不DB/真实模型/私有配置。原ScopedRecord已是String kind且无DB kind CHECK，不需重造父归属表。

B导出 BusinessQuestionsPanel({api,enterprise:{id,name,synthetic?},sessionKey,permissions:{view,operate,export},executeAllowed,readRunAllowed,onExport?})；api方法对应上述，export返回JSON数据，不自行触发Blob；onExport交root原SideEffectFence sink。api adapter复用clientApi/fence/onDenied，与B9分析适配同取消语义。选题/发起/状态/原Run同步/历史分页/来源/JSON导出，空/加载/失败/只读/409/输入保留、旧身份企业清空、迟到结果不渲染不下载。纯文本，不新增依赖/localStorage/mock成功。root只在实际模块验收后装配授权入口。
## 实际接收补充（B10 M）

原固定q1..q5、7/30/90天、指标、本人历史与每次来源重验合同保持。实际标题使用中文天数，避免原脱敏器误改输入。原AIJ每字段2000字符限制不提高：模型投影只发送days/timeZone和全部选中metric的数值/定义/去重/时间字段，既不截断指标，也不发送绝对ISO日期、企业/成员/Workspace、记录ID或引用标题。完整asOf/from/to、synthetic、全部贡献父ID和最多十条原始引用继续不可变保存在服务端并由授权页面返回；只有合成scope可准入。新投影经原脱敏器后内容完全不变。

明确否定式免责声明不等于正向经营推断，按同句分隔与否定条件校验，正向/混合不支持结论及虚构时间断言继续拒绝。显式refresh可对原成功Run/Trace在当前授权下重新解析原输出；仅无既有answer的QUESTION_OUTPUT_INVALID允许首次接受同Run合法结果，既有接受答案与snapshot永不改，原失败/成本保留，不发新Run。见追加迁移51及真实同Run重验记录。导出一律按原enterprise.rights.export，普通user403与admin200分别验收，不能统一预期200或增权。
