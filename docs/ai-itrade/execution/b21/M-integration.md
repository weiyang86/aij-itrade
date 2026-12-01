# IT-B21-M 分块问答与方案文案共享装配及真实验收

Run `run_ea85fb033593`；总控Task `task_c489d2da80ec`。开工2026-12-02 03:53:32 CST，硬截止07:30。起点本地dev `e459d468457a0556fc4336b1405230d57bf96b1b`，B20集成`task_2761a0b34a88`的CODE_VERIFIED及OWNER_CHECK_PENDING保留。

## Writer与逐卡接收

实际仅两空席，先A/B，STOP并退出释放后滚动C/D；不是四席同时开发。每卡一个Writer、注册worktree、同一起点。四位最终均succeeded/exited/released，精确patch接收；没有伪造Worker提交或verify:task。

|线|Task / Dispatch|工作区后缀|精确patch SHA256|
|---|---|---|---|
|A / 865-274|task_2b577bb214ab / ctx_3d5fad53234d|ITRADE-B21-A|57503e7e21b2aa64745395ae69953323fd873ee4398a070570cb7781bfa4acdd|
|B / 865-275|task_00bd109caba1 / ctx_c17195127c5c|ITRADE-B21-B|b33743597323b57f03cdc77ddbd6b972812ec9436af0bdb0dd8568ffff4f6285|
|C / 无新Linear卡|task_ad6ac09029d7 / ctx_911ea1016118|ITRADE-B21-C|75447618a271203b7b31c03a45b38cca46e401346860607f7202b85a5f9655c1|
|D / 无新Linear卡|task_bc772ed6e016 / ctx_b9910eae1603|ITRADE-B21-D|c5a056272208f163844df42357c6d77fcb2bff598a1b12499a8251e7ffc0974e|

工作区根`/Users/lei/orca/workspaces/aij-itrade/`；最终STOP回读B21-workers-final.json。原历史unverifiable未接管、其他项目终端未关闭。正式本地提交标题逐字采用A/B/C/D/M登记名，逐卡SHA和最终dev SHA见B21-final.json；只精确暂存本卡，无push/部署/续批。

已接收本地卡片提交：A `264ae91`，B `51d1dca`，C `fb550e1`，D `395180b`；共享装配与本记录由随后同名M提交完成，完整SHA由最终git log读取。最后正式M验证`IT-004-Z/run-uDItNL`通过，包含所有原owner/宿主、完整类型、真实证据和本批代码/工具lint。

## 1. 持久分块实际驱动原问答

原KnowledgeIndexService读取真实持久词项命中，topK4、分块范围总长≤6000 UTF-16；原知识owner的application_context仅保存indexId/version/digest和chunkId/start/end。问题、答案、七天保留、Job/Run/Trace、引用及审计仍归原owner，无新问答表或答案副本。旧通用知识接口缺可信来源回调时拒绝，不能旁路。

原证据算法只在实际命中范围内复算引用，UTF-16 slice/PDF页码来自原保存数据，重叠命中有序且无重复。**原模型输入仍是有界引用摘录，不是整个分块或全文**；UI明确说明。没有向量/embedding或完整RAG验收承诺。

本人PDF问题`cmx55qob90016nfm6qlmimgwi`，资料`cmx316fa50008nfmbmaj9edgs`v1、索引`e2308c6f-b0cf-43d5-a684-af937b2749c0`v4；分块[0,163)，PDF页1[0,94)、页2[96,163)。真实原文弹窗核对Payment文本和两页位置。该问题的摘录未覆盖完整付款/交期事实，模型明确资料不足，不宣称事实覆盖率/风险准确率。重建v5后，旧v4问题及准确引用仍可读，不用当前索引覆盖历史。

共享问题`cmx55vhgu0030nfm6fxoarm66`，原申请`d435887f-2294-4f55-8f96-1c3e6958cd52`，不同合成ClientMember按原规则批准；原发布`49d30223-3c27-4089-b558-dbf815d709f0`，索引`f87883d7-f1bd-4893-8624-b0a038c7b4e1`v1。真实Payment问题使用原文摘录。共享不附赠作者文件权，shared chunk文件ID/checksum为null。随后通过原owner真实撤回该B21发布，旧答案/引用/历史拒绝，**不恢复撤回发布**。合成账号测试不冒充真实人员独立审批或负责人接收。

实际URL：`http://127.0.0.1:4775/ai-itrade/enterprise-knowledge?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75#indexed-knowledge-questions`。打开本人历史→答案/命中分块→“重新核验分块1原文”。实际邮箱退出重登、刷新、旧索引、PDF页码、Escape及焦点返回通过。

## 2. 方案驱动原文案

任务`53c88b10-1c8c-4098-a25b-eb85a567e11c`v1，原方案`9c80f443-21ca-4c6f-8a27-9241de236832`保存v5。服务器重新读取准确任务、方案及所有授权来源；固定原copy/v1 Agent保持，用既有goal字段的`saved-plan-goal-json/v1`传完整小型方案。超过原字段2000上限明确400，不能静默截断，不新建网关/队列/成本账本。

原生成`daa11e13-f695-4a9e-8ee8-53476c1dbe49`保存生成v1和原生人工v2。新最小表仅关联生成、方案版本和digest，文案/版本仍原owner；原任务保持v1，步骤导航不保存源任务或发推理。新旧list/detail/save/export均重检方案来源；来源失效后原通用入口同样拒绝，total在授权过滤后计算。任务分派不附赠私有资料权。

原生步骤2→步骤3→真实生成/准确来源绑定→人工保存v2→选定v2 JSON下载→真实重登/刷新恢复通过，旧v1不变。原幂等同key重读原记录、换方案版本409且槽数不增加。实际保存PATCH、刷新POST、导出GET原JSON v1；旧不带方案的结果和导出兼容。人工审阅不等于发布审批，不改活动/批准版本、不启图片能力。

原Admin台账对绑定私有来源的result-version只显示元数据及`contentRestricted:true`，无可信Admin私有知识读取合同就不返回推导正文。真实Admin HTTP核对两版本均无text，旧不绑定生成行为保持。

URL：`http://127.0.0.1:4775/ai-itrade/marketing?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75&recordId=53c88b10-1c8c-4098-a25b-eb85a567e11c`。方案步骤选择v5→“进入方案文案步骤”→原历史/版本/审阅/导出。

## 3. 企业业务审计脱敏CSV

使用原SysUser、原RBAC、admin.log.read、business-audit.view、**新增business-audit.export**、每类原台账功能权限和显式企业grant共同准入。仅向指定非super合成nativeTarget登记单一新功能role，不改企业grant/营销贸易权限。super有效功能权继续归原RBAC，不据身份推断企业范围；无导出权实际测试为精确撤销指定账号新权限，原查看仍200、导出403。

原AdminBusinessAccess同事务前后/审计后重检，成功原审计提交后返回原JSON envelope内CSV元数据，再由原SideEffectFence单次交付CSV Blob。没有提前写附件头/字节，没有影子审计表。原管理数据库包装保持，通过固定导出适配在原回滚后保留已知409/422的安全超限提示。

四类显式静态路由在原:id前，守卫有静态权限元数据，原平台workspaceId:null不变。同原AuditQueryService安全投影和筛选，50条分页，最多500，超限409不截断。仅8列id/createdAt/module/action/status/actorId/resourceId/correlationId，沿用原leadCsv公式/引号/换行转义，不泄露before/after、联系人、Prompt、请求头或自由正文。

nativeTarget原有活动和线索权，两类实际导出与原查询逐行、顺序、总数和CSV转义复算一致；营销/贸易无功能权403。匿名、ClientMember、无权、跨企业、伪造workspace、空CSV、撤销导出权/企业grant均验证。真实审计插入故障503且无内容/附件头；trigger/function精确清理后恢复。原生准确CID下载、刷新、SysUser退出重登再下载通过。

URL：`http://127.0.0.1:4775/admin/plugins/ai-itrade/business-audit`；指定合成SysUser→企业A/活动或线索→时间/CID→查询→“导出脱敏CSV”。准确验收URL保存在B21-native-audit.json和最终证据索引。

## 质量与真实失败

正式IT-014-C/run-zXtmB7、IT-019-C/run-51Q0TB、IT-044-D/run-Gft4AI、IT-004-Y/run-2wR1rn、M首轮IT-004-Z/run-2nzeVU通过；最后M回执为B21-formal-M-final.log。完整API/Web类型、原知识保留/引用、原营销结果、BusinessAccess/Admin范围、宿主和本批定向lint通过。无无关重型build或付费重跑。

B21-http.json证明实际生产合同/非空空列表/分页/详情/旧结果/下载、来源停用拒绝、同范围CSV和真实审计回滚；B21-safety-http.json证明原幂等409且槽数不变、查询权撤销、成员停用、真实共享撤回、纯索引重建不破坏历史、grant撤销。临时状态只精确恢复即时活动pretest，不恢复历史撤权。B21-native.json引用六份真实流程，观察器仅克隆实际API响应/读取真实下载Blob，未mock结果。模拟单元、真实故障注入、真实供应商分别记录。

早期失败保留：Lexar `._*`误枚举为测试后按原规则排除，不删除原对象；权限文件测试改用真正支持Unix权限的本机临时目录，未降断言。D头修正为原Guard的x-aij-workspace-id；原generic拒绝no-store与业务/专用citation的private,no-store分别核对，不弱化服务器。原模型完成后采集器按钮/Trace列错误只读恢复既有Run。首次pointer未派发，先实读44槽/无问题后Ctrl+Enter实际提交，无盲重试。原生历史采集的焦点重检/取消及静态标题早于数据的竞态保留失败，后续等实际按钮和内容；最终截图复用B20已核验read-control方法。

## DB、费用与偏差

第67迁移`20261202040000_ai_itrade_indexed_questions_plan_binding`首跑/重复执行通过，沿原TEXT ID、FK、归属、不可变摘要约束；问答复用原application_context。每次SQL经原保护入口核验127.0.0.1:55440/ai_itrade_test、身份、容器和卷，无reset/真实库复制/既有授权覆盖。私有配置仅总控，不source整份env，不给Worker或写Git/日志/截图/Linear。

原`application:2026-11`唯一账本保留，受控44→48，1元硬限不改，不换月份/Provider/账本或清unknown/预留。

|用途|Run / Trace|输入/输出tokens|
|---|---|---|
|本人PDF|99d7218d-590c-400d-b212-83995df8e057 / 2a1779a6-4ad7-4a0a-ba11-be42110af449|285/101|
|共享分块|cd30f5ce-e789-4d17-ac3b-253a717cee6a / 85056a0f-671c-4bd8-a92b-418c96ae22bf|260/64|
|方案文案|56ae657f-d89b-4b45-87c9-4496e2c1860c / 3e97c833-767a-49fa-89fd-6e4cd7ebcb8c|622/135|
|工具权限假设错误额外问答|dc02cef2-bf97-481b-9db8-fd7ff6cea4d5 / 2962fb0f-e006-4b8c-9e86-97522b152ef2|286/121|

第四次不是拒绝或必要重试：总控未先核对合成账号现存执行权，触发额外真实请求；已明确回报，保留问题`cmx56p23g006tnfmvnldcgzz4`和成本，原owner结算后随共享发布撤回停止读取。后续实际撤销execute、保留query验证403，没有第五次调用。4次/1874tokens，新增内部0.006274元，累计含预留0.132762元、旧未结0.028384元；开工原44槽/旧费用/预留复算保持。四Run/Trace succeeded/settled，供应商cost_source=unreported、金额null，不能称账单0元。现48/48，新生成需另获授权。

## 出口、截图与进度

最终dev SHA、逐卡提交、clean、runtime.sourceSha、READY和Linear末次回读由B21-final.json记录；它未PASS前不声称最终环境就绪。最终记录自身的dev HEAD由该证据回读，不嵌入自引用SHA。最终10张PNG在忽略产物：B21-indexed-question、indexed-source、plan-copy-binding、plan-copy-result、audit-export各1440/390。实际CSS视口和PNG宽分别记录，数据/字体就绪，只完成有限过渡、不等无限Spin、不隐藏错误；必须逐张打开目视、console通过后B21-screenshots.json才从CAPTURED转PASS。

A/B865-274/275最终完整出口后Done；C创建因Linear免费Issue上限400，requestId a634a8133fad7368，C/D/M使用真实Orca/本地记录及865-120独立证据，不伪造ID、不删旧卡/付费绕过、不关闭完整父卡或改变blockedBy。B20负责人接收未反填。

7片=四Worker+总控装配+最终验收+必要E修复，达到上限；工程保守上界=root实际墙钟+四Worker各75分钟，≤10h，root预留≥3h，工具/核验/修复均计入，不用等待算产量。产品工程粗估74%（72%–76%，冻结范围判断，非统计区间/负责人验收率），叶卡按实际parentId去重另算：开工169卡/19父/150叶/117Done，末次以B21-linear-final.json为准，工具/集成卡不计新模块。

## 最终冷启动必要修复E

M本地提交`fe91d0f3d9693330afd59804bb8e43a8db90c959`后的最终截图，首次已取得四张客户端桌面图；Admin新标签通过原SysUser表单登录恢复，未注入会话或修改TTL。后续知识页原资料、索引及分块问答三个面板同时初始化时出现503/HOST_UNAVAILABLE，而独立授权索引查询200/total6。没有证据将此轮错误确定归因为特定数据库错误，原失败日志保留。

05:35启动第7片root独占E，Task `task_794e3890eeac`、正式名`IT-B21-E 知识工作区按入口装配与冷启动修复`。仅在原business-workspace-host按明确hash挂载对应原组件，保留三个知识入口和原权限/上下文，不改API、数据库、4连接池、超时、模型或Foundation。原问答和B20索引继续有独立入口；分块问答直接入口不再发起另两类初始化请求。真实非空列表、hash导航及网络资源验证由`b21-knowledge-view-read.mjs --read-only`、正式`IT-014-D`记录；最终clean E提交后重启，全部十张PNG重新生成，旧M SHA截图不作最终交付。最终E回执及来源SHA见`B21-formal-E.log`和`B21-final.json`，未PASS不声明修复/批次最终通过。

E正式`IT-014-D/run-YX0FaM` PASS：三个直接入口均只有一个原面板挂载，成功读取实际非空记录、对应API资源和真实hash链接；原营销宿主目标回归、完整Web类型及本批lint通过。工具初次把信息Alert当错误、把CSS/JS误算业务API及Orca指针未派发链接的失败分别保留，修正工具分类并按B20既有方法触发观察到的只读链接；未改业务预期、权限或数据。E未发模型请求、未写数据库，05:45前完成实现和门禁，剩余仅提交后冷启动、截图、Linear与最终只读出口。

未完成/未扩展：向量/embedding、完整图文图片营销、SMS、外部通信、跨项目消息缺口、完整父卡及正式验收。新分块只接本批明确入口，不给旧问题补造引用。原贸易PDF/报告、营销/共享/审核发布留资、邮箱/企业范围复用未变证据并定向回归改动owner，不重跑历史付费套件。

## 服务状态、复现及停止

Node24.21.0、锁定pnpm、Next16.4.5保持。Web4775/API4776/SMTP4777，唯一DB127.0.0.1:55440/ai_itrade_test，无新增后台服务。原Foundation只读，未共享node_modules、凭据、上传目录或运行进程。

`node scripts/ai-itrade/test-host.mjs start`启动；`curl --fail http://127.0.0.1:4776/api/ready`与授权页面查就绪；`.artifacts/itrade-test/runtime.json`/host.log查归属状态。`node scripts/ai-itrade/test-host.mjs stop`只报STOP_REQUESTED，须确认自有PID/argv/birth/cwd及端口实际释放。早期Nest orphan仅在归属核验后对本项目单PID定向TERM/KILL，B21-owned-api-orphan-stop.json保留，不触碰其他项目。

SMTP `node scripts/ai-itrade/test-smtp.mjs status`应RUNNING/4777，启动/停止用同原工具。DB状态/停止先读原test-database.mjs帮助及本项目容器/卷绑定，禁止操作其他库。最终OWNER_CHECK_PENDING，保留可访问服务，不push、不部署、不自动续批。
