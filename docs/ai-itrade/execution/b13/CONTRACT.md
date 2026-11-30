# B13 最小合同 C1（2026-11-30）

来源已验证dev2063b08e8d94d5f7b36f7a348b16bbc299962be5，B12集成task_ae5bfa9b62fd。只取本片原型/owner区域，不重做历史。C/D只写独立目录，root独占共享；A/B待席位释放从最新已验证本地SHA登记worktree。实际开工09:35:01/截止15:35:01 CST。

## C 贸易资讯

固定类别newspaper/industry/policy，对应读报/行业动态/政策合成资料样例；明确sampleDate、原来源编号/版本，非实时法规或行情，不伪造政府URL。base `/client/plugins/ai-itrade/trade-news`：GET sources、POST/GET questions、GET questions/:id、GET questions/:id/source、GET questions/:id/export（JSON）。列表enterpriseId+page/pageSize，sources可category。POST只收enterpriseId/sourceDocumentId/sourceRevision/question/idempotencyKey；类别和日期从已登记来源解析，正文/归属/答案不能客户端自报。原知识ID不是统一UUID；问题500字符，幂等沿原128界限。成功/失败响应原envelope/CID/no-store，原ClientAuth及BusinessAccess/知识权限逐请求重检。

Worker定义ITRADE_TRADE_NEWS_OWNER合同及独立API/UI；root真实适配。资料正文/不可变版本、问题答案、Job、Run/Trace/预算和审计仅原owner保存；新资讯关联只引用source版本/category/date/questionId/actor/企业/幂等。root原知识owner增加可信单源准确版本选择，避免从全库取数据后前端过滤。先本人来源闭环，不等待共享；模型等待在业务事务外，提交前源版本/成员/会话/权限复检。7天原问答保留期和失效历史拒绝不绕过。不用营销任务充当资讯归属。

## D Admin模型运行

优先复用原Foundation已迁入AdminAiUsage、AdminAiTraces、AdminAuditLogs及useAdmin/AdminShell，来源2063b08。原路由/auth/ai/usage、/auth/ai/traces，原admin.runtime.read及当前项目/aij-ai lifecycle；不装模型配置编辑器。独立base `/plugins/ai-itrade/admin/model-operations`：GET runs（page/pageSize/status/modelCode/startAt/endAt）、GET runs/:id、GET runs/:id/export。Worker typed ITRADE_ADMIN_MODEL_OPERATIONS_OWNER，root真实原owner适配，无镜像统计表/运行账本。

只读Run/Trace元数据白名单：状态、预算/失败、模型/版本、Token/耗时、计提/预留、供应商报告或UNREPORTED、原审计安全引用。禁止原始Prompt/输出/请求头/密钥/SecretRef值/无关账号资料。原Trace隐私合同不自行放宽。进入企业业务来源必须原AdminBusinessAccess显式企业grant+对应功能权限；无可信映射返回null及原因，不暴露标题/正文或拼任意URL。SysUser不借ClientMember/客户端Token。运行元数据导出不附赠业务导出权限。

## A/B 企业知识共享（后继输入冻结）

仅本企业；原资料/不可变版本为唯一正文真值，新申请/决定/发布只引用原version及purpose/scope/digest/actor/time。ClientMember同身份空间独立业务复核，reviewer持本企业显式review权限且非资料作者/申请人，角色名不代替权限，不影响SysUser原独立合同。只给指定合成身份最小grant，普通角色不附赠query/operate/export。原父136/135/132完整硬前置保持，本批非向量共享切片不关闭KB01。

接口base `/client/plugins/ai-itrade/knowledge-sharing`：GET sources（原本人可申请版本元数据）；GET requests?queue=mine|review&page&pageSize；POST requests {enterpriseId,documentId,sourceRevision,purpose,idempotencyKey}；GET requests/:id；POST requests/:id/decision {enterpriseId,expectedRevision,decision:approve|return,reason}；POST requests/:id/publish、POST requests/:id/withdraw（enterpriseId/expectedRevision/idempotencyKey，撤回reason）；GET published；POST query {enterpriseId,query}；GET publications/:id/source?enterpriseId&query（原准确版本与位置）。全部原envelope/no-store/CID。

申请status=pending/approved/returned，publication单独是否published/withdrawn，approved不等于已检索发布；旧发布指针只在准确已批准版本可被原检索owner读取成功后事务切换。私有新草稿不覆盖旧发布，失败/并发CAS保旧有效发布，停用/删除源或撤回即时拒绝。原检索词项函数与引用/版本owner复用，不称向量。shared query/read不能借作者身份或把visibility改成all；root按实际申请/发布锁和显式权限为原owner增加准确版本读取适配，原私有旁路继续封闭。若共享问答接入，原question/citation历史和提交前均重验release/version，不另存答案绕过原保留期。

A在独立knowledge-sharing服务/Repository/port目录提交SQL建议及目标；B只写独立knowledge-sharing受控UI目录。共享schema/迁移/原owner/公共Gate/权限/路由/host root接收。首片最长2h，确需第二片须按原批准上限在实施前明确边界；不临交付拆卡凑数。接口变化先ask冻结后适配。

## 验收/预算

每模块真实保存/刷新/重登/来源与历史、401/403或原404、跨企业跨用户/伪造归属/失效成员/撤权停用、幂等/CAS/审计失败回滚/CID及旧响应下载保护。1440/390原生开页，内容/CSS真正就绪、读回CSS视口并打开PNG目视。Worker仅目标/局部strict/定向lint，root正式verify:task+适用完整类型/DB/HTTP/模型；有效未变证据复用，不重复付费或重型构建。真实HTTP冻结API源码、先ready、不清限流。数据库仅55440/ai_itrade_test，写前原目标保护。最多8新增模型/0.15元新计提预留/累计1元，原unknown不清、cap受控≤44。出口OWNER_CHECK_PENDING，不push部署续批。

## 接收后的合同细化

三模块仍沿C1边界。资讯question按原owner NFKC/trim归一；拒答也绑定selectedSource并受当前来源/版本和七天保留期约束；原Run pending读取仅重读/reconcile原运行，不新起调用。Admin分页count+items、详情Run+Trace分别单SQL快照，仍每请求复核当前SysUser、项目与原权限；供应商金额未报告保持null。共享manage用于本人版本/申请/发布，query用于共享目录/检索，独立review仍明确operate+review+原来源读取合同；普通query成员无需额外operate。真实停用/撤回/删除及旧私有接口不能旁路。共享LLM尚未装配，仅交词项证据，未将条件功能冒充完成。实际代码修复、失败证据、门禁与未测见M-integration。
