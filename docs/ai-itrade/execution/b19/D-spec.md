# IT-B19-D 导入异常修正与受控重试

Issue865-267；基线a05226ec61df6af56022a08a4881e4d2081acd2a；依赖B18 task_5db5fbbec3be CODE_VERIFIED。root终端term_71652d4e-7835-4244-aaee-a872807d0213。本批硬截止21:46:07 CST，恢复存储后只剩约100分钟。请用30分钟交可接候选，最晚20:35明确STOP，超时缩小/交回不能持续扩展。

任务：实现附带CONTRACT C1定义的本人失败行修正完整独立API/UI，原批次不变、新尝试保留、去重/原knowledge owner保存、历史与来源。读取根工作区`docs/ai-itrade/execution/b19/CONTRACT.md`（未提交；可从绝对主仓路径只读获取），以此为冻结合同。原失败row没有原输入正文，UI必须明示重填。不要盘点全库。

只写新目录`apps/api/src/plugins/ai-itrade/catalog-corrections/`、`apps/web/app/ai-itrade/_components/catalog-corrections/`。同一Writer负责服务/DTO/repository/controller及受控组件/SDK/目标测试。原catalog owner/repo tokens可直接复用；新repository仅尝试元数据。提供schema-proposal.sql，由root审查/迁移。原Gate的read/import事件、manage probe、事务/锁/审计必须复用，不另建权限算法。共享owner/路由/Runtime/宿主/注册表/manifest/依赖/schema/迁移/DB/配置完全禁止写。

root会将invalid行选择装到原面板，注入api和props；请导出CatalogCorrectionsPanel，API factory和严格DTO decoder；明确最少props合同并尽快message root。生产wire函数至少导出一份实际样本供前端测试消费。API base `/client/plugins/ai-itrade/catalog-corrections/rows/:rowId`，详C1。UI用原AntD和业务样式，失败输入保留、身份变更清空/迟到丢弃，不另建壳。maxAttempts3，原failed行只能本人修正；原成功行409，resolved新key409、同key重放、expectedAttempt409；知识及审计同tx。来源失效历史fail closed。

不要读.env/凭据，不执行DB/模型，不共享node_modules。可在本worktree运行仓锁pnpm install --frozen-lockfile --ignore-scripts（独立node_modules）；若安装拖慢直接交精确patch/root跑门禁。基线如有._AppleDouble Git报错先报root，不删除真实对象。

候选交正式名、SHA或精确patch、diff、目标检查/局部strict/lint结果、未测及明确STOP。无正式registry时不伪造verify:task通过或已验证提交，交patch即可root接收。只有本人独立目录差异。不要等真实DB/页面/模型联调，root独占验收。若合同实现明显超过30分钟，先说明缺口并交回，不扩大范围。结束用Orca worker_done并明确STOP。
Placement: this machine (local), the user named it.
