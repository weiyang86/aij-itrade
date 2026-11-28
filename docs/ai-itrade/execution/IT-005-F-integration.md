# IT-B7-G Admin营销与贸易记录台账

865-186；Run run_ea85fb033593；实现task_1d15dbf31cc2/ctx_5c0d6ecb9db4，独立ITRADE-B7-ADMIN-LEDGER，起点b2d5073，候选f56466d34b3a025535064ee62026a993e4eeca93已明确STOP，worker-release确认closed_agent_terminal/released。root I-186 task_dffa840d3d1f严格依赖已完成I-185 task_cd5a7f13418c（集成aa35ee8），此前未装用户台账入口。

## 实际交付与权限

- http://127.0.0.1:4775/admin/plugins/ai-itrade/records/marketing
- http://127.0.0.1:4775/admin/plugins/ai-itrade/records/trade

后端授权菜单→真实页面→服务端授权企业→真实列表→详情及已保存源版本/营销生成结果/人工报告元数据→原关联审计→刷新/重新登录恢复。明确只读，不提供后台保存、导出或文件下载；合成企业和每条数据有标识，不将受限记录数当全项目统计。SysUser不转换ClientMember；原Workspace显式read grant加对应业务查看码只允许该企业记录，不推断后台管理员天然拥有全部企业。普通客户端本人/分派规则保持在原客户端owner，不移作后台“本人”条件。

复用Foundation原AdminShell/useAdmin.request/会话/CSRF/权限/深蓝导航与PageHeading、Ant Design Table/Select/Descriptions等通用组件。新增实现仅业务插件目录；公共两个固定page、module、后端授权菜单与菜单可用路径由root串行装配。未改原Foundation文件或重做通用Admin外壳。源边界及只读授权合同见IT-007-B及G候选报告。

营销详情重验原源版本、生成请求、原AiAgentRun绑定及结果版本；trade重验原人工版本和报告引用。每个历史UNION按可信project/enterprise/workspace/kind/status过滤并有界分页。原AuditLog查询先验同范围记录，只返回CID/action/status/actor/time，不投影原请求、Secret、Cookie、IP、UA等。原审计成功提交后才交付，失败无业务结果。不复制文件、执行、成本、会话或审计真值。

## 接收发现与修复

候选G使用的action词表与冻结F不符，root收敛为原list/detail/audit-read，不放宽F白名单。两个候选旧三段业务权限改为原manifest合法的marketing-ledger.view/trade-ledger.view，历史保留于候选，详见185记录。插件原有iTrade入口例外仅新增这两个精确Admin路径，未开放任意前缀；未知子页/相邻路径/编码/query/其他插件均有拒绝目标证据。

首次真实HTTP在11检查发现全局whitelist Pipe先移除了未知workspaceId，模块严格校验未见原字段，实际返回200。原拒绝矩阵未降预期；Controller保留object原始query交模块DTO，转换前检查精确键，再validateSync严格校验。新增真实全局Pipe顺序目标，复跑确认400。原失败在B7-admin-ledger-http-first-fail.json保留。另截图发现原AuditLog的无时区UTC时间经JSON聚合后被误当本地时间，root明确AT TIME ZONE UTC投影，真实HTTP逐条与原PG epoch核对一致，不改审计源数据。

## 正式及实际验收

`AIJ_VERIFY_WRITER=IT-005-F pnpm verify:task IT-005-F` 最终 **run-qsvwQO PASS**，17 API目标、10原React/状态目标、完整API源码/测试类型及完整Web类型、定向lint。早一版run-qoZf3N PASS保留，但最终以包含UTC核验的qsvwQO为准。

`B7-admin-ledger-http.json` **50实际检查PASS**（43个业务请求各一条原Admin业务审计）：两企业三后台账号、原真实记录/版本/真实营销生成结果/人工报告元数据/关联审计；匿名401、无功能码403、跨企业/record/kind及伪造ID404、未知字段/分页400、撤grant后的列表/详情/审计拒绝、账号停用/旧会话401、记录停用404、撤功能码403、真实原Admin advisory锁上的等待请求在撤权提交后拒绝、原审计INSERT故障503零结果、真实退出重登恢复。无模型调用。

`B7-admin-pages.json` 最终本轮 **20组原生页面检查PASS、8张1440/390截图**：原登录、列表详情与已保存版本、原关联审计、真实导航后服务器重读、真实Tab/Enter打开及Escape关闭导航并返回焦点、真实200详情响应延迟并更换账号后旧记录不显示且未超时取消，重登恢复。早两次在6组时因Orca Retina窄屏ref-click坐标翻倍失败；实测按钮中心(31,27)却点击到HEADER(62,54)，未触发产品按钮。保留失败及诊断，改用真实键盘，不改原Frame或伪造DOM点击。鼠标引用坐标问题作为本机工具限制保留；页面与键盘实际结果不冒充该指针路径通过。

真实页面/API通过后才执行`admin-ledger-resources.mjs menus-plan/menus-apply`，重复apply零变更，仅两个原权限绑定叶子和原合成运营角色菜单关系，不给普通角色全部权限。`B7-admin-menus.json` **9真实检查PASS**：管理员/运营获得两入口、未授权后台账号均无入口；撤功能码只隐藏对应菜单，同一旧会话API403，精确恢复后重读。原生实际点击两个后端返回的菜单，分别进入对应URL并加载真实记录（营销当前19条），非静态导航fixture。

上述截图是aa35ee8加G工作区候选；最终干净提交重启后的SHA截图索引见B7收口。scope/F与G已STOP，root按已验收差异精确提交；本卡仅两类只读台账CODE_VERIFIED。127/156全范围、项目全局统计/配置保存、后台业务写/导出、营销发布、贸易识别风险等未据此Done，原blockedBy保持。无push/部署，负责人验收仍OWNER_CHECK_PENDING。
