# IT-B20-M 知识索引与营销方案共享装配及真实验收

总控task_2761a0b34a88，唯一dev/shared/DB/模型Writer。B19前置task_aee755d028ab CODE_VERIFIED及OWNER_CHECK_PENDING保留。实际开工2026-12-01 22:56:15 CST，硬截止2026-12-02 04:56:15；允许提前完成收口，不顺延、不续批、无push/部署。

四卡全部从最新已验证本地447e79a注册worktree。两空席先A/C，明确STOP及guarded release后分别滚动B/D，未占满只读Agent、未关闭其他项目。实际候选和STOP/exited/released证据见B20-worker-final.json；逐卡SHA：A d0056a2、B fa1c1e5、C 6b4e3f7、D 7dcb9fa。每卡一Writer，公共目录仅root串行接收，候选精确patch及摘要见各integration。初始派工回报约14分钟，未冒称满足10分钟SLA。

## 原owner与数据库实际变化

- 在原AiKnowledgeApplicationOwner增加query-only本人源元数据方法，复用原documentScope/会话/Workspace/RBAC；私有/共享准确源版本及PDF页码桥接保留原owner唯一真值。共享文本不附赠个人FileAsset读取资格。
- 原BusinessAccess登记固定index/plan事件，操作、查询、AI执行和导出分别校验；原审核发布、身份、企业、记录范围与审计不复制。原Nest runtime组合独立controllers/ports；没有新身份或权限算法。
- 审定迁移20261201235000_ai_itrade_knowledge_index_marketing_plan仅四张最小派生/业务版本表、原复合FK、CAS/不可变/Run来源约束。索引不复制正文，方案正文为新的业务产物；原文件/原资料/原Run/审计不另建真值。
- 每次SQL经原withTestDatabase核验127.0.0.1:55440/ai_itrade_test、连接身份/容器/卷；66迁移首次及重复执行通过，旧数据兼容。Worker没有DB写入。真实故障仅精确CID/项目/成员/请求key；临时函数/触发器精确移除，权限/成员恢复到同次测试的精确前状态，不恢复历史撤权或停用资料。
- 原AIJ唯一执行链登记业务Agent/Prompt；原累计请求上限跨自然月仍使用原application:2026-11 ledger，多ledger歧义拒绝、原更低费用限保留。真实事务回滚证明没有新月账本/持久预留或Provider调用；原原子预算/unknown保持。原SDK仅增受限CID header字段，不读拒绝正文，CORS仅暴露该CID。
- 原营销步骤2接入真实方案，既有任务、文案、活动审批不改写；原知识页加入真实索引区域/页内入口，无新客户端壳。对加载态HTML和过长选择列表作必要修复，有界滚动不隐藏资料、错误或操作。

## 正式验证与真实证据

|正式卡|结果|
|---|---|
|IT-013-A|run-Zp7cJj PASS，23索引目标/局部strict|
|IT-014-B|run-vicWpL PASS，33生产合同/组件目标|
|IT-019-A|run-M1jZv1 PASS，20方案目标/局部strict|
|IT-019-B|run-jCLIfk PASS，20生产合同/状态/栅栏目标|
|IT-004-X|初次run-rRlYc9 PASS；P2024补修后run-x6LEl7 PASS，原owner/Gate、SDK、原工作台、完整API/Web类型、真实证据及精确lint|

原知识27、累计预算7、BusinessAccess144、SDK9、原营销工作台25均通过。组件transport和供应商故障fixture明确为模拟，不能替代以下真实HTTP/原生证据。

- B20-index-http.json：三主题各两份准确有效源，实际SQL持久索引/分块/词项、命中/空命中、UTF-16和PDF页码；重建幂等/CAS/并发；匿名、跨企业/作者、query-only、当前撤权；新源版本、停用失效；HTTP重登及原审计CID。沿用前两组有效证据，不为夹具大小写错误重跑整套。旧400夹具与早期JSONB503保留并明确修复。
- B20-index-lifecycle-http.json：35真实请求，独立审核发布的准确共享版本、query-only实际命中、新私有草稿不覆盖旧发布、替换/撤回旧片段拒绝；真实审计/分块写入失败零部分分块、保旧和恢复；真实成员临时失效拒绝，精确清理通过。
- B20-plan-preflight.json：15真实请求，准确任务/私有源及拒绝预检，零付费探针。
- B20-plan-http.json：36真实请求，原终态请求重放不收费、同key不同绑定409、分页/空页、私有源/跨用户/跨企业/匿名拒绝、query/export撤权、失效成员、quote伪造400、真实审计保存回滚及导出无附件、并发版本一成功一409和原历史不变。
- B20-native.json：原生第一次校验失败可见、第二次真实生成；人工键盘保存v2，真实并发v3/v4引发原生409保留输入；旧v1/新v2原生下载、刷新与原邮箱表单退出/重登恢复v4。索引真实文字PDF重建、分块→原文/页码、命中/空命中、分页、Escape及焦点、刷新/重登后重读。PDF、文本和CSV来源均是合成资料。
- in-flight供应商回调前撤权、unknown、超长/重复键等不收费故障只在服务目标测试模拟，未冒称额外真实供应商测试。没有新索引问答/向量验收，也不声称原RAG已改用新索引。

开发期出现首次加载间歇503，单次重启后通过不足以认定解决；最终冷启动再次捕获后，以仅错误类型/code诊断确认原Prisma P2024：原单连接池及2秒取连接窗口不足以承载多块独立授权查询。总控在本业务仓将原PrismaService连接池有界调整为4，原URL/目标/身份、连接及pool超时、授权/锁/审计保持，原Foundation仓未改。诊断已移除。B20-pool-cold.json中一组7个真实页面查询并发全部200（3821ms），加真实索引及方案双请求并发各201/409，15请求零新模型消耗，原v1不变，方案追加v5。此为必要缺陷片，不做压力测试或增权。原生脚本修正refs、准确分页文案及有限Modal动画等待；相关失败日志保留。正式SDK build在停掉自有host后执行，避免dist替换干扰活页面。

补修正式run-hZwY8R曾因截图工具一个未使用url变量lint失败；未将失败记为通过。删除该工具变量后run-x6LEl7完整通过；原失败report保留。新capture页只建about:blank，再依次真实导航，避免验收器自身重复导航增加无谓请求，实际并发行为仍由上述七请求组单独验证。

反复停止/重启开发host后，复用浏览器页还观察到无HTTP响应的TypeError: Failed to fetch；这与已确认的Prisma P2024分别记录，不推断是同一原因。原工作台已有可见“重新加载”恢复动作。最终工具最多执行一次原只读重试并记录recoveredBootstrap，不把恢复成功冒称首次尝试成功；若重试仍失败则不收口。最终截图在每张PNG前重新设置并读回1440/390，详情动作后不能沿用旧视口。最终截图只打开真实可见/可用/非inert的只读控件，键盘/指针完整流程证据另在B20-native中；不修改业务数据或隐藏错误。console保留Next开发info/log，要求error/warning为0，临时诊断全部移除。

## 模型实际用量

原ledger cmwzwrzze000ynfitpf2fji4k，42→44/44，费用硬限1元不变。新增两请求、1004输入/670输出tokens，内部保守计提合计0.007368元；累计含预留0.126488元，未结预留0.028384元，原unknown/历史保留。供应商金额UNREPORTED，不能把内部计提称为账单。

- Run 191d573d-d04c-4362-ba54-cfb4d3b8a678 / Trace 9548bf3d-067d-4ca9-8f21-a1ad09bc9d57：供应商成功，但extra note违反严格schema；业务failed/MODEL_OUTPUT_INVALID、版本0，成本保留。
- Run e93e498f-cd6f-4136-bdbd-58669d28a720 / Trace a957981e-1a3d-41b4-b9fe-2494d03f310a：相同严格合同的最后一次受控重试成功，保存生成v1及人工新版本，quote由服务器定位。

实际模型总量与原预留历史见B20-model-accounting.json，拒绝为截图/重复套件增加调用。请求槽已用完，下批如需真实新推理必须另行明确授权可行额度；本批不调整cap、不换run_key、不清预留。方案用量不宣称译文/经营/风险准确率。

## 真实操作入口与复现

1. 原合成邮箱登录后选企业A，打开 http://127.0.0.1:4775/ai-itrade/enterprise-knowledge?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75#knowledge-index 。选准确来源→构建/重建→索引分块→核验原文；检索如“b14 synthetic”→定位已保存PDF页码。三主题其余样例见HTTP证据，不需收费模型。
2. 打开 http://127.0.0.1:4775/ai-itrade/marketing?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75&recordId=53c88b10-1c8c-4098-a25b-eb85a567e11c 。原步骤2查看已保存方案、原文quote、Run/Trace，审阅保存新版本，切换v1/v2/v4并授权导出。生成按钮原预算会拒绝超出44槽的新请求；已有历史/审阅/导出不调用模型。
3. API分别为/client/plugins/ai-itrade/knowledge-index和/client/plugins/ai-itrade/marketing-tasks/:recordId/plans，前缀/api；准确DTO、envelope、分页/拒绝码见CONTRACT及生产serializer。新建表为必要持久化，搜索仍调用原词项策略；无新外部服务。

保持Node24.21.0、锁pnpm10.0.0、Next16.4.5，不升级栈。先 node scripts/ai-itrade/test-database.mjs check 核对唯一55440目标；已有本项目库停机时经原up入口恢复，禁止reset。SMTP用 node scripts/ai-itrade/test-smtp.mjs status；需启动才start，停止用stop，只触及本项目4777实例。

Web/API用 node scripts/ai-itrade/test-host.mjs start 启动，STOP_REQUESTED后须确认自有进程/端口真正释放再start。真实就绪查 curl --fail http://127.0.0.1:4776/api/ready 和原授权页面；状态记录.artifacts/itrade-test/runtime.json，停止用同工具stop（归属校验）。测试库状态/停止按原test-database帮助及容器归属，不停止别的项目。没有新增自有业务服务，也没有公网外发。

最终提交/干净HEAD启动/真实READY/1440与390逐张目视/console和Linear末次回读，均以忽略B20-final.json、B20-screenshots.json、B20-linear-final.json PASS为准。文档不自引用提交SHA。没有最后PASS不得宣布最终服务可访问或完整模块收口。最终出口OWNER_CHECK_PENDING，不代负责人接收。

## 进展与下一步边界

本批两个业务功能，四实现片段+共享装配+最终验收+P2024必要缺陷+末次目视发现的方案历史列拉伸布局修复，共8片，达到片段上限，不再扩展。最后布局仅让历史列按内容对齐，保留所有真实历史按钮，不更改业务或权限。保守工程上界为root实际墙钟+四位Worker各2h上界，低于18h；root预留6h保持。实际开始/结束与预算复算见final，不能把等待当工程产量。

本批减少知识持久分块/索引来源定位、营销有来源文本方案两个完整切片缺口。产品工程完成度在B19约70%的冻结范围粗估上，约72%（70%–74%，非统计置信区间/负责人验收率）；未重新全库盘点，待正式范围矩阵校准。Linear按167条实际parentId去重，当前形成19个父节点/148叶节点；四卡终验后预期117完成叶卡，最后实际状态/比率以末次完整回读为准，工具/集成卡率不代表产品完成度。

向量embedding/RAG实际接线、全图文营销/图片、SMS、外部三平台及正式行业成果/完整政府指标仍保留原缺口；不删blockedBy，不自动关闭112/113/131/132/135/136/139/141/142等父卡。既有模型额度将限制下一批真实推理。非业务Admin和客户端通用能力继续原Foundation复用，Foundation源码/环境/库/依赖/运行目录本批均只读。下一批需新的有限授权，不自动继续。
