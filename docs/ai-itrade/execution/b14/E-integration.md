# IT-B14-E 贸易人工版本对比与恢复为新版本

独立完整范围已CODE_VERIFIED；最终同SHA截图与服务/Linear状态见忽略B14-final.json，负责人OWNER_CHECK_PENDING保留，不自动关闭145/完整贸易父卡。

Linear865-240，Task task_31565778ba2d/ctx_49b87bb4712b；Orca注册ITRADE-B14-TRADE-COMPARE从91da158创建，候选2e877268→ada19ab；Writer明确STOP，Orca精确release已确认exited/released。原Foundation无修改，单片约20分钟交候选，未扩展第五功能主线。

独立组件使用原SavedTradeDocument/SavedTradeVersion、compareSavedText有界比较和原贸易CSS；不新增保存API/编辑器/文件/模型。root串行挂入原TradeDocumentsPanel，通过原session.restore/save、新增最终restoreBoundary/restoreSelected保护委托原写路径。载入仅人工未保存草稿，原保存用当前expectedRevision追加版本；没有恢复FileAsset或AI运行状态。

只读D两轮指出并复核宿主边界：版本DTO没有记录/企业ID，原restore仅查active/busy。root最终同步检查企业、记录、当前revision、generation、最新operate、dirty/busy/conflict和当前历史精确快照，原历史按钮也使用同一保护；卸载时operate ref置false。E boolean callback只有实际true才提示载入，false/异常明确拒绝且旧确认只能取消。成功载入后焦点移到原“保存人工复核”，不会把载入等同于保存。

原E内存组合测试基于91da158旧restore；接收时root调整其端口为先读取授权versions，再调用真实restoreSelected的boolean，而非无论结果强行return true。全部原断言保留并加强。14组件目标+19原TradeDocuments目标PASS；局部strict、完整Web类型与定向lintPASS。正式IT-022-E/run-zkZBzj PASS；总控四模块IT-004-N/run-ZFrBWb PASS，含完整Web/API/test类型与证据回读。

真实原API26请求：保存V1/V2→V1恢复为新V3、旧版本与V2报告字节不变、409、匿名401、跨企业/用户读写/报告拒绝、重登恢复及原CID审计。初次工具把报告export的完整DTO误当snapshot根对象，断言失败保留；核对原服务的真实JSON形状后修正为snapshot.source并复跑，未降低断言。

原生页面真实闭环：同一文档选保存版本2与1比较正文/人工字段→Modal取消/焦点返回→再次确认仅载入未保存V2→明确原保存新增V4→刷新→原邮箱表单退出重登→重读V4→选定V4生成原人工复核JSON报告→真实下载事件观察。B14-trade-versions-native.json PASS，下载文件trade-review-a8be3598-6be1-478a-b1af-62852c66e50a.json。首次工具JS选择器转义错误发生于读取文本阶段，未保存，失败保留；用函数源码构造修正工具后完整执行。

真实读回及分派20请求：V4内容等于原V2，V1/V2/V3完全保持，旧V2报告SHA256 c6c040cfc93d352494cddbd09bef460a9dfa7327f1a3a3c1af88154dd9d77a0e不变；V4报告来源准确且无伪AI信息。普通用户在原明确分派内将V1保存为新V5，分派不附赠导出；撤销后下一次历史读取/保存/报告拒绝，原CID审计存在。最终演示记录当前V5，V4原生成功证据不误称最终当前版本。原旧下载保护、迟到版本/identity/invalidate及409输入保留复用有效原目标，并由19目标/只读12端口检查覆盖；不冒称这些端口检查全是原生事件。

地址：`/ai-itrade/trade-documents?recordId=64861ac0-a398-446d-9b99-6ecf1fceeffc`。使用原“读取历史版本”，再在“人工版本比较与恢复”选择两版；比较/取消不写服务端，明确载入并原保存才新建。全部合成数据，模型新增0次。旧报告仍按其原准确来源版本读取/下载。

最终目视发现桌面元数据继承全局dl双列，导致保存时间挤成竖列；root在原Writer STOP/exited后，仅为本组件metadata明确单列网格和子项min-width，不改globals.css、业务保存或授权。正式IT-022-E/run-weTnVR再次PASS；1440/390实际PNG目视确认时间和成员可读、版本和正文对比保持。最终同SHA截图重新采集，不把此前有缺陷的截图标PASS。
