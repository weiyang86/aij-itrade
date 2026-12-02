# B28 实际后台能力与原型差项

依据固定原型AIJ-Foundation-AI-iTrade-Admin.html及来源Foundation提交224a2d3735ca20579b1fe2603bfb228b07a51c16。这里只说明实际装配，不把原型模拟数据当产品真值。

| 区域 | 本项目实际入口/owner | 状态与范围 |
| --- | --- | --- |
| 登录与管理壳 | /login、/admin；原SysUser会话、CSRF、RBAC | AI-iTrade品牌；服务端当前菜单分组，手机抽屉、键盘与焦点 |
| 权限管理 | /auth/overview、admin-users、roles、menus、audit-logs | 授权概览、账号/角色/权限、菜单CRUD、安全审计；企业grant仍另验 |
| 业务账号 | /auth/clients | 原ClientMember目录与原状态/会话owner；不改成SysUser |
| AI模型与能力 | /auth/ai/center、providers、models、skills、agents、settings | 原配置版本/锁/CAS/审计；Agent单模型绑定。无新增模型调用 |
| AI运行治理 | /auth/ai/usage、traces；/auth/tasks | 原用量、内部计提/预留、Trace、Job/Outbox元数据；不复制运行账本 |
| 基础配置 | /auth/configuration、dictionaries、files、secrets | 原项目配置/字典/文件资格/密钥引用，不输出密钥值 |
| 扩展管理 | /auth/plugins | 可信声明、依赖预检、原生命周期；不热加载，本批不改实际启停 |
| AI-iTrade项目 | /admin/plugins/ai-itrade及11栏目 | 原企业、配置、范围复核、运行、渠道、营销/贸易/活动/线索、业务审计；仅实际授权栏目可见 |
| 企业概览 | 原AdminEnterpriseOverview | 营销/贸易分别取显式grant与原台账总数；不伪装完整经营数据 |

当前合成系统管理员实际菜单返回32个不同页面；这不是新增32个模块，也不代表所有正式需求通过。普通无权SysUser真实返回空菜单，各API独立403；ClientMember调用Admin API为401。

以下差项明确保留：

- 新Foundation的组织部门、资料数据范围与权限核查依赖当前尚未迁入的Schema/owner。业务企业与Workspace仍为可信映射的不同模型，不能改名代替。
- AI会话/消息管理依赖新的对话持久模型与专用权限；当前不借runtime.read读取私有问答正文。MCP、完整工作流/媒体后台和主备路由不以Agent编辑器冒充。
- 知识、行业目录、RAG、湖仓治理已有ClientMember门户；跨身份Admin正文/行业成果/验收测量维护没有可信SysUser合同，不嵌入客户端Token或借作者查询。
- /auth/integrations的原页面/API代码已在本仓，admin.integration.manage定义当前尚未登记；按现有owner保留拒绝，不临时增权、运行通用seed或恢复历史授权。原页面还保留旧项目默认值，需在受控权限登记后按原项目owner适配，不开放死入口。
- /auth/payments仅在aij-payment实际装载、数据库启用及原权限都具备时显示；本环境不为露出入口擅自启用支付或其他收费通道。
- 三平台真实收发仍缺外部账号；渠道展示/回复模板保存不代表连接或外发成功。通用插件管理不代表已迁入所有新Foundation模块。

后续应按这些具体owner/Schema前置迁入并验收；不能靠静态目录、假0或模拟审核将其标Done。原完整父卡及负责人待验状态保持。
