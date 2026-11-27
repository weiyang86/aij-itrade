# IT-010-F 客户端个人附件管理与真实文件接口装配

Linear865-176，独立基础宿主，不是企业贸易文档。Run run_ea85fb033593，候选task_204c23931e0c/ctx_1736c65e0c7e，ITRADE-B5-PERSONAL-FILES起点04ffa363；e7b4a6ff89a68b79d54ba59a52a29097ca40f8b8仅personal-files目录12文件833行，明确STOP并释放。总控I-176 task_13d404eba39f从6fba4d8串行接收，原名本地提交，不push/部署。

## 实现与真实范围

组件选择/校验/上传、列表刷新/分页、状态、Blob下载、失败/重试和401/403清空。受控contextKey与异步版本检查丢弃旧身份迟到结果。总控增加/client/files基础宿主，复用原SDK的Cookie/响应信封/FormData和5MiB有界二进制读取；无第二套会话、文件归属或存储。焦点重验保持原生选文件框挂载，身份变化重挂载/失效清空。原ClientWorkspaceHome仅加一个个人附件链接，保留Foundation既有客户页结构和权限/会话实现；未重设计原后台或账号表单。

服务端完全沿用B4已实测ClientFilesController/Service、FileAsset及FileAccessAuditService：当前项目、本用户本人、非Workspace/非插件归属；5MiB与真实MIME/内容校验。个人附件不会自动成为企业贸易文档、知识库或AI输入。无schema/权限码/菜单/数据库元数据变更；实际测试仅创建本项目合成文件及既有审计，不操作其他项目目录。

## 验证与证据

- 候选32目标、14合成ReactDOM/390/1440/Enter、局部strict/lint PASS。合成组件测试不冒充真实API。
- 正式 `AIJ_VERIFY_WRITER=IT-010-F pnpm verify:task IT-010-F`：run-xFCO9z PASS；32目标、完整Web类型、定向lint、42真实HTTP与PG文件审计验证。成功上传/查询/下载字节一致；匿名401、无权限403、跨用户/跨project404、缺失404、无效媒体400、异源403，UUID与摘要关联审计。无未测项写成通过。
- 真实/client/files页面：本批实际注册/邮箱验证/登录的新客户最初为空；原生选纯合成txt→实际上传→列表出现→Enter刷新→原生下载落盘72字节与上传完全一致。1440/390无横向溢出。文件DB行确认owner为该真实会话客户、project ai-itrade、workspace_id/plugin_code均null；原AuditLog存在upload/download成功事件。B5-files-browser.json保存hash与安全结果，路径/凭据不展示给UI。
- 页面宿主身份失效清空与组件迟到结果由32目标覆盖；启停/旧会话、企业范围及双端最终回归在批末统一执行。没有为本组件重复重型构建或改原底座文件owner。

入口 http://127.0.0.1:4775/client/files；现有/client/workspaces顶栏“个人附件”可进入。未登录页要求登录，实际API401；页面外壳200不等于匿名能查询文件。测试数据和独立test环境标明。未接企业贸易文档、删除UI、消息/工作流或115完整范围，不关闭115及其业务依赖。

本片段 CODE_VERIFIED；最终截图及对应集成SHA见B5批末清单，出口OWNER_CHECK_PENDING。复现保持Node24/锁定pnpm、test-host.mjs start；文件target复验用上述正式门禁，独立存储.local-data/ai-itrade/test/storage。停止仅test-host.mjs stop的自有Web/API，保留存储、库和其他项目进程。
