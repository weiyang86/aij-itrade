# W26 当前生成结果比较与明确应用契约

负责人指令：按照本计划继续开发，持续用最快的方式进行开发。目标为完整商业化底座，MBTI业务与联调排除。本批复用W25已验证提交6f5067fe76f650361bb977ebb9a6a3f9efd23c89；最新核验origin/dev为8ba3d30271db8862798665fd81480cc6f573e696。既有OWNER_CHECK_PENDING及全40目标验收保持，不把继续开发当作历史接收。无新push/main/发布/远端部署或真实付费厂商调用。

## 预算与单写者

AF234治理1.5h（已完成只读规划.60h、root<=.90h）；AF235控制器3.5h（Worker<=1.25h）；AF236叶面板3.25h（Worker<=1.0h）；AF237验收场景与总控收口3.75h（Worker<=1.25h）。合计4卡12h，每卡含实现/修复/自查/总控集成且不超4h；超出先保留成果、失败和NOT_RUN并拆卡。三候选并行，root I235→I236→I237串行验证和精确提交；DB/重型构建/Linux/native各1，含root最大4活跃Agent。实际Task/Dispatch/起始SHA登记后才派工。

## 只读审计后的工程决策

直接调用原sections.draft(output)会由syncGeneration销毁当前来源，随后busy/comparison还会相互阻塞。本批将生成结果的临时比较/确认状态保留在**原generation控制器**，不另建bridge、文档草稿、比较算法、Run、journal或保存owner。实际章节拼接只调用已公开的composePersonalDocumentSectionDraft；原手工sections流程保持。明确确认后由root将原生proposal交入唯一manager全文草稿；PATCH只来自原save。

新叶面板只显示只读比较及确认；原全文编辑器、保存/冲突/未知恢复、历史、导出store全部复用。root需复用/提取原applySectionDraft的共享接收校验，不能复制另一套全文写入或让外部传入任意body绕过来源。

## AF235：扩展唯一原generation控制器

GenerationBindings增加可选application端口；不提供时旧所有方法/状态保持可用、应用动作禁用。端口精确如下：

```ts
type SectionDraft = Readonly<{documentId:string;expectedRevision:number;sourceSha256:string;sectionId:string;body:string;changed:boolean}>;
type ApplicationProposal = SectionDraft & AuthPin & Readonly<{runId:string;origin:DocumentGenerationRef;outputSha256:string;expiresAt:string}>;
type ApplicationPort = Readonly<{
 composeDraft:(input:Readonly<{document:PersonalDocument;index:PersonalDocumentSectionIndex;sectionId:string;replacement:string}>)=>Promise<SectionDraft>;
 gate:()=>Readonly<{blocked:boolean;reason:string}>;
 onDraftReady:(proposal:ApplicationProposal)=>boolean;
}>;
```

现有ScopePort.verifySource新增apply模式；required=原READ三权限+documents.manage，**不要求ai.execute**。现有read/preview/execute规则不削减。application.gate仅报告原manager/restore/export/手工sections的外部冲突，不能包含自己的generation.busy，否则自锁；root回调仅为同一已核验proposal提供窄同步接收，不普遍绕过canMutate。

GenerationPanelState增加application字段，值精确为null或：

```ts
Readonly<{runId:string;createdAt:string;expiresAt:string;origin:DocumentGenerationRef;outputSha256:string;
 comparison:SectionDraft;confirmation:boolean}>
```

GenerationAction增加`compare-result`、`confirm-application`、`apply-result`。view增加compareResult():Promise<void>、requestApplyConfirmation():Promise<void>、cancelApplyConfirmation():void、applyComparedResult():Promise<void>。

compareResult只接受用户已经主动readResult得到的当前succeeded/settled、未过期、documentCurrent不为false的文本输出。先快照完整SourcePin/AuthPin、runId/createdAt/expiresAt/完整origin/原样output与对应原journal key/digest/runId；使用原journal.load实际读取持久条目并逐字段匹配。条目缺失/损坏/unconfirmed/unknown/queued/running或未绑定run不得交接，要求用户先显式recover安全终态再read；匹配succeeded条目的recoveryPending=true本身允许比较，绝不自动ack/删除或建立新key。

比较、请求应用确认、最终应用三次都通过同一原scope/API重新核验：verifySource(read或apply)→原api.read同run→verifySource同mode，所有Auth/源Pin/全文与章节hash/范围、完整origin、run创建/到期/输出hash完全匹配首次显示的值，禁止新读延长到期或静默换输出。旧run结果读取不重新调用preview/submit；Api.read负责服务端当前Agent/来源授权，客户端不自签安全。每次await与WebCrypto、compose和父回调前检查epoch、bindings、active、AbortSignal、gate、now<原expiresAt；沿原有界ignored-abort race，不新增poll。

只调用原composeDraft；正文不trim、不补标题/换行、不截断/Unicode归一化。空/纯空白输出拒绝；原64000 UTF16输出与65536 UTF8全文上限、控制符/代理对、非末章换行边界仍由原SDK严格验证。应用确认和最终应用均重新compose并逐字段核对原comparison。changed=false显示无需应用，不显示确认/不回调parent/不保存/不ack。

requestApplyConfirmation与最终apply需要documents.manage。cancelApplyConfirmation撤销确认并围栏在途操作，保留同源比较；父回调成功后清私有生成/比较/确认状态，不清持久journal。回调可能同步清scope/卸载，尾部不得复活旧状态。source/Agent/指令/context/bindings变化、manual mutation、blur/hidden/pagehide/storage/suspend/dispose都清application及私有结果；只保留原journal元数据。只读角色可以compare，不能确认应用；apply不花费新模型预算。

## AF236：注入式叶面板

新增ClientDocumentGenerationApplicationPanel({contextKey,view})，只React/AntD/原adminTheme和公开SDK types。不得导入未来AF235文件，结构声明与本契约完全一致；useSyncExternalStore读取原view。view结构getSnapshot/subscribe/上述四方法/suspend；snapshot至少包含contextKey,busy,allowed,issue,notice,application。context不匹配/为null，render立即隐藏全部私有内容/Modal；持有旧事件也重新读snapshot和allowed。

固定按钮：`按当前结果比较章节替换`、`核对并确认应用到全文草稿`。Modal标题`确认应用生成结果到全文草稿`，ok`确认应用到草稿`、cancel`取消，保留比较`。只读展示runId、原始到期时间、完整origin/文档修订/章节范围/hash、outputSha256、comparison.body；不得显示AuthPin/session/validationKey，不另持正文状态。显著说明“仅应用到全文草稿，仍需在原编辑器明确保存；不会重新生成或自动保存。”changed=false禁止应用。

保留原AntD样式、390px换行、Modal内部滚动和底部按钮可达。真实React行为测试验证props遮罩、同scope当前方法、旧回调、只读/忙/同文、取消和卸载清理；SSR不代替root真实浏览器或native。

## AF237：独立可注入验收场景

新增runGenerationApplicationScenarios(driver)，只调用注入driver，不创建fixture/服务器/数据库/browser，不导入未来A/B源码。root在唯一旧fixture、公共SDK、真实生产页面和原native上执行同一场景模块。其独立mock-driver测试只证明编排/断言协议，不能计作真实验收。

driver冻结接口：prepare(kind):Promise<FixtureView>，act(action):Promise<void>，observe():Promise<Observation>，holdCurrentReadAndMutate(kind,action):Promise<void>，makeUnknown(kind):Promise<void>，conceal(kind):Promise<void>。所有driver行为由root真实实现，禁止用伪DOM事件、方法注入或计数自签替代实际路径。

FixtureView={document:{id,name,body,revision},section:{start,end},output:string,before:Observation}。Observation={document:{id,name,body,revision},view:{comparison:boolean,confirmation:boolean,draft:string|null,privateCleared:boolean,recovery:boolean,conflict:boolean},counts:{generationPosts:number,documentPatches:number,runs:number,jobs:number,traces:number,providerCalls:number,versions:number},historyDigest:string,exportsDigest:string}。

prepare kinds：success、same、stale-source、stale-agent、stale-role、stale-session、unknown-export、unknown-restore、unknown-save、privacy-blur、privacy-hidden、privacy-unmount、lost-save、cas-conflict。prepare复用同一fixture按需建立独立文档/基线；所有准备写入不计入动作增量。act枚举generate-recover-read、compare、request-apply、cancel-apply、apply、save、ack-save、load-current。holdCurrentReadAndMutate kinds=source/agent/role/session，action=compare/request-apply/apply；makeUnknown kinds=export/restore/save；conceal kinds=blur/hidden/unmount。可通过driver.step(name,fn)包裹六组场景；如未提供直接await。不得假定页面的方法有返回值。

六组必须明确断言：
1. 当前成功生成，比较/取消/确认仅入草稿均0PATCH；原save恰1PATCH、1新revision/version，未选字节和旧history/导出不变；比较应用保存不增加Run/Job/Trace/provider。
2. 同文changed=false/不能确认应用，明确save也短路0PATCH/0版本；root另补非法输出/中间章节缺换行/UTF8边界的原SDK真实拒绝。
3. hold真实当前read响应后分别改source/Agent/同权限role/session，释放后无草稿、0PATCH、私有内容清除或拒绝；hold是响应后屏障，不宣称保存提交前事务原子性。
4. 原导出/恢复/保存未知锁均阻止新应用，conceal/reopen不解锁；正常同run succeeded/settled的journal待确认不得当unknown，本次不自动ack。
5. 新比较/确认/全文草稿分别经历真实blur/hidden/页内卸载，DOM与RAM私有内容清除、无自动生成/保存，旧回应不能复活。
6. 丢已提交save回复只1PATCH和1版本，原GET+明确ack恢复不重发；CAS冲突仅原409、不覆盖远端、保留冲突草稿到明确重读。

success用末章接受原合成无尾换行输出；same用无标题单节正文恰为WORKFLOW_SYNTHETIC_OUTPUT，禁止修改原upstream或静默拼接换行凑通过。

## root独占与最终证据

root只在候选STOP后修改manager、原generation panel挂载点、fixture精确AF卡admission、正式registry/队列/记录和真实acceptance/proof wrappers。原sections手工分支和唯一exportStore保留。manager新增窄applyGeneratedDraft，以原scope/保存视图/cachedSource和原generation.application精确核对proposal（含同run/origin/hash/期限），所有原恢复/导出/保存未知锁和dirty/history/delete均拒绝；只在这一同步回调允许自己的application busy。相同name/body的原save应零PATCH短路，双击仍沿原busy围栏。

实际证据须原API/Auth/PG/SDK/Run/Job/预算/Trace和计数loopback、生产desktop/390/native；新鲜build与最终输入hash绑定，六组真实成功/拒绝及原W25回归，不借旧收据。不新增Schema/migration/权限/模型调用/支付事实。PASS后按原CLI保护刷新3955实例并核对原15表/凭据/3文档；只在真实检查后声称新界面已运行。正式verify:task及适用门禁通过才记录CODE_VERIFIED，负责人接收仍PENDING。
