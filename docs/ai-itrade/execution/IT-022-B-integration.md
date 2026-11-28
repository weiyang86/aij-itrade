# IT-B6-C 企业贸易文档管理与人工复核持久化闭环

Linear865-181，Run run_ea85fb033593；Writer C Task task_a2eda9e3b63b / Dispatch ctx_57e9a7006fd5 / worktree ITRADE-B6-TRADE-DOCUMENTS，从e691713起，候选0e8260df0ef78d7951037376bb74bd427add90d1已明确STOP并释放。总控I-181 task_ffcc257821b5，业务门禁实际集成I-179 task_7000e5a49de4。原145/TRD02完整范围和父卡blockedBy保持。

真实模块：文本粘贴或原底座文件上传→企业归属→原文与人工字段→保存→列表/详情/历史→刷新/重登重读→按权限取回原文件。FileAsset继续唯一文件真值，ScopedRecord/Assignment继续唯一业务归属；新增两张detail/version表只引用它们。总控审查SQL、FK、来源约束与兼容性后，通过专用55440目标保护部署并重复运行，40迁移验证；无reset、真实库复制或原授权覆盖。上传复用/client/files，关联核对当前项目slug/本人creator/active/未删/真实bytes；下载按真实record关联/原creator重验并复用唯一FileContentService大小和hash校验，审计提交后才发bytes。文件元数据不跟随移到其他项目/owner或删除的FileAsset。

正式`AIJ_VERIFY_WRITER=IT-022-B pnpm verify:task IT-022-B`最终PASS，证据`.artifacts/verification/IT-022-B/run-tX8dj1/`：11 API目标、29 Web目标、完整API/Web类型、定向lint及73真实HTTP/PG。初次新增user角色防御与原测试“仅visibility即可enterprise-wide”断言冲突，改测试证明user不得凭冲突flag扩大范围、operator需两者一致；两次宿主render-ref lint与控制字符regex失败均已改为生命周期EventTarget信号/安全字符逐个处理，最终正式重跑全部通过，未降级门禁。

真实HTTP包含两企业三角色的创建、修改、不可变历史/409、本人/分派、撤权和重登；真实PDF上传关联、管理员可按企业授权取回另一creator原文件且字节一致；匿名401、跨企业/用户403、无导出403、跨项目/删除/对象缺失/hash损坏拒绝；元数据跨项目/删除后隐藏；原AuditLog关联摘要，临时本run审计故障时业务回滚且下载无文件bytes，触发器/函数finally清除。证据`.artifacts/itrade-test/B6-trade-documents-http.json`。

实际页面`http://127.0.0.1:4775/ai-itrade/trade-documents`：普通用户粘贴“B6 页面合成合同原文…”、添加人工金额100 USD、保存版本2，reload后从服务器列表重开，实际字段值恢复；历史与原文可读。1440/390打开，窄屏document宽390、字段恢复检查true，无外层横向溢出。截图在忽略证据目录，提交后按最终SHA复拍。文件未解析/模型识别未接入始终明确，无假OCR/摘要/风险。

独立只读D定位迟到下载与inert窗口后，总控将取回数据和浏览器sink分开；C session代际检查后才调用受控sink，宿主复用B修复的下载围栏。真实401清空；单独operate 403保留同账号草稿并触发宿主重验，真实丢失view/身份会卸载清空。内部重验取消用独立AbortError/UI_RESPONSE_STALE，保留同会话人工输入。相关16持久化目标和共享2围栏目标均通过。

总控`scripts/ai-itrade/verify-business-pages.mjs --execute`实际7项PASS，`.artifacts/itrade-test/B6-business-pages.json`：真实登录，原生PDF上传→企业关联保存→原生下载磁盘字节一致；营销与文档真实200响应均在页面延迟后切换为另一实际邮箱会话，旧UI隐藏、旧Blob下载0，且请求未超时取消（约3.6秒）。不是伪造HTTP成功或固定模型结果。首轮仅自动化误选“导入资料”步骤按钮作上传目标失败，已记录B6-business-pages-selector-failure.json，修复为准确原生文件控件后全流程重跑通过。

本卡不表示模型贸易分析、企业报告导出或145完整父卡已验收；不push/部署。两模块已具备完整独立功能，第三模块模型缺运行配置/授权额度，站内消息无成熟客户收件箱owner，不另造消息真值；余下仅原能力回归、最终服务/截图SHA与负责人待验交接。
