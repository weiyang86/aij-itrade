# B15 最小输入合同 C1

起点 `d85b6171f76ca3fe2c6b8536acea3ac362a34a3a`；B14 集成 `task_e54a24dea695` CODE_VERIFIED，负责人待接收不变。2026-11-30 19:26:54 开工，2026-12-01 01:26:54 CST 截止；最多8片/16有效小时，root预留6小时。当前终端254/256，仅A/B先发，STOP/exited后滚动C/D。不碰B3未知存活任务。

通用：原统一response envelope；列表data `{items,total,page,pageSize}`，pageSize20，ISO日期、字符串ID、明确null。400输入、401匿名/旧会话、403权限、404防枚举、409版本/幂等冲突、503能力未就绪。前端消费实际服务端序列化样本，真实空/非空/分页/详情/错误分别验。所有用户输入不作权限或归属真值。原审计、CID、身份变化/旧响应/下载保护保持。

C2运行路径纠正：原客户端Cookie Path为/api/client，B14原控制器均为client/plugins/ai-itrade；C1早期A/D漏client前缀是总控合同错误。A/D实际API统一/api/client/plugins/ai-itrade/{industry-catalog,personal-preferences}，SDK请求/client/plugins/...；D原Writer已获修改指令，A已STOP由root接收时串行修正。不得扩大CookiePath、持久化/复制Token或另造认证传输。Admin路径保持原/api/admin/plugins/...。

## A / 865-241 行业主题样例资料导入与版本溯源

唯一允许 `apps/api/src/plugins/ai-itrade/industry-catalog/`、`apps/web/app/ai-itrade/_components/industry-catalog/`、`docs/ai-itrade/execution/b15/A-candidate.md`；可在独立目录提交schema-proposal.sql。不得改原知识/CSV parser/公共Gate/路由/schema/锁/registry/env/DB。

最小服务：`/api/plugins/ai-itrade/industry-catalog`下directory、batches创建/列表/详情、sources读准确原版本。客户端宿主预期 `/ai-itrade/industry-catalog`，仅root装配。输入enterpriseId经原Gate可信映射，默认本人私有资料。三个合成行业sample-industry-1/2/3，正式行业名称待确认；三个主题compliance/overseas-market/trade-operations分别贸易合规/海外市场/贸易经营，不把标签当正式行业数据库。

导入选择CSV/文本内容入口，UTF8原50KiB更低上限优先，最多10数据行；CSV列documentCode/title/content，行业/主题为批次选择，不接受自报作者。root复用原`knowledge-csv-parser.ts`并最小导出结构行能力，旧parseKnowledgeCsv行为保持；A定义typed parse port，不能另造CSV parser或反解析格式化文本。文本按单行资料输入。原文件字节不由目录表保存，本切片不声称提供新FileAsset上传/下载；已有文字PDF从原资料版本关联或原页检索，不重存文件。

复用原EnterpriseKnowledgeAccess/KnowledgeOwnerContext、ITradeKnowledgeOwnerBridge、AiKnowledgeApplicationOwner：Gate仍enterprise-knowledge原事件；原create/import/read/query/documentVersion为唯一知识真值。批次/行仅存企业、Workspace、member、行业主题、原docID/revision/checksum、归一化摘要、行序/结果与幂等元数据，不能另存正文。原知识manage/query、企业view/operate分别验证。

幂等键绑定企业+本人+输入摘要；相同键/不同输入409，重复内容明确duplicate而不覆盖旧版。CSV语法整体非法400；字段非法行可记录invalid，合法行建原知识版本；数据库/owner/审计故障必须回滚而不能吞成部分成功。冻结批次状态成功/部分失败/失败/全部重复及逐行结果。唯一约束、同事务审计与并发由root审查SQL后执行。正文/来源每次重检当前原owner权限、停用/删除/当前成员。

Worker目标：DTO/typed owner ports、Service/repository元数据、Controller、受控UI/SDK、实际DTO序列化合同目标、去重/输入/失败/身份/分页测试，局部strict/lint。root实现公共owner bridge、注册、迁移和真实HTTP/1440/390。目标60–90分钟，最长2h，不调用模型/读凭据/写DB。

## B / 865-242 Admin授权企业与关联账号服务台账

唯一允许 `apps/api/src/plugins/ai-itrade/enterprise-ledger/`、`apps/web/app/admin/plugins/ai-itrade/_components/enterprise-ledger/`、`docs/ai-itrade/execution/b15/B-candidate.md`。原AdminShell/全局样式/权限码注册/schema/宿主/DB仅root。

API `/api/admin/plugins/ai-itrade/enterprise-ledger`：directory、enterprise详情、members分页。宿主预期 `/admin/plugins/ai-itrade/enterprise-ledger`。原SysUser cookie/CSRF/session/RBAC，不接受Client Token。明确新最小view权限建议`plugin.ai-itrade.enterprise-ledger.view`，root登记；原marketing/trade权限不等于成员查看。

原AdminBusinessAccess投影当前只允许营销/贸易，不能硬套该权限读取成员。B定义独立typed access port，root直接组合唯一Foundation AdminWorkspaceAccessService.run/assertInTransaction/scope及原PluginRuntimeAccess。仍只读原admin_workspace_grant的真实当前项目/namespace/Workspace授权，无第二套grant或身份真值。事务前后会话/插件/显式grant重检；超级管理员也不绕过显式企业grant。

企业由ai_itrade_enterprise.project_id/workspace_id与原ClientWorkspace验证；成员从原ClientWorkspaceMembership/MemberUser读取，无影子账号表。默认当前有效成员关联；保留账号active/disabled和成员状态分别展示，不把停用账号显示成已移除成员。字段最小化：memberId/displayName/username或安全账号编号、账号状态/成员状态/时间；不返回密码/token/手机号/不必要email。合成标签只能来自可信种子元数据/明确宿主合同，不凭角色名推断政府注册成果。

本批原workspace权限未发现可信独立export合同，先固定canExport=false并明确未开放；不临时增权，不提供假下载。只读grant不产生管理、导出或其他企业权限。原账号/营销/贸易/审计链接由宿主按各自权限传入，可为空；成员查看不保证目标页有权限。数量与同范围明细用同SQL快照/一致条件复算，删除/撤权后的读取拒绝。Foundation通用列表/筛选/状态/空态/错误页直接复用业务仓已有代码，保留来源SHA，不重做通用Admin。

Worker目标：types/DTO/Controller/Service/只读SQL与access port、原Admin组件适配/SDK/目标测试（真实producer→client合同），两企业grant/无权/分页/空/账号状态/敏感字段白名单。root绑定原access、注册最小权限及菜单、真实SysUser/HTTP/SQL复算/1440/390。60–90分钟，最长2h，不读env/执行DB/模型。

## C/D 下一波的冻结边界

C只新plugin-settings API/UI：原ScopedConfig/ConfigurationChange、PluginLifecycle/原管理权限owner。候选白名单projectDisplayName/defaultBusinessLanguage/implementedClientModuleVisibility，原配置CAS；环境/凭据/权限/审核策略不可编辑。菜单隐藏不等于API撤权；启停只有原生命周期真实可用才开放。Root公共context/菜单装配，不让Worker改Shell。

D只新personal-preferences API/UI/locale：先查原偏好owner，否则最小本人偏好关联。zh/en/id/th/vi，门户导航/顶栏/设置文案；默认业务语言仅新任务初始值，旧任务不变，用户输入不被迟到偏好覆盖。root装配ClientShell/营销默认值，不能localStorage冒充持久化或另造账号/会话。

C/D启动前root用实际原owner补齐typed合同、Linear/Task/写入路径，保持各≤2h及本批总额。A/B阻塞不应互相等待；未满足真实前置不提前开放路由。所有Worker候选后明确STOP；未知存活不接管。DB仅55440/ai_itrade_test，root每次写前核验身份/容器/卷，审查迁移并重复验证，无reset。模型默认新增0，保留39/44、1元硬限与unknown。无push/部署/自动续批。

C冻结补充：865-245/task_65eda8c94ad3/ctx_c1c45f89f894，注册ITRADE-B15-PLUGIN-SETTINGS，从d85b617。API/UI仅plugin-settings目录。原配置单键itrade.portal.settings，project/pluginCode=ai-itrade、string型JSON（白名单三个字段、原owner持久化版本审计），root加可信同事务session/lifecycle fence；生命周期只读canChangeLifecycle=false，避免未经验证的开关。displayName仅门户显示覆盖，语言仅新任务默认，hiddenClientModules只隐藏既有授权入口不增权。原ConfigurationService/ScopedConfig/ConfigurationChange唯一真值。

D冻结补充：865-246/task_ce7ecf690ca4/ctx_6bc8e4d12731，注册ITRADE-B15-PERSONAL-PREFERENCES，从d85b617。仅personal-preferences API/UI/词典，最小project+member偏好关联由root迁移，原身份/会话/项目/审计不复制。本人偏好不需要伪造企业/Workspace选择；原Auth/session/账号active/plugin前后重检同一事务。GET无个人行为revision0/UIzh/项目业务默认，PUT expectedRevision/zh|en|id|th|vi，CAS/审计原事务。优先级：旧任务/已改草稿>个人默认>项目默认>zh；词典只门户导航/顶栏/设置，不冒称全站专业本地化。

## C3 root公共接线与复核整改

C/D固定候选0b369c83→f146acd、9c0d7fa6→94fede2；原Writer均STOP/exited/released。C单键由原ConfigurationService内部共用CAS/audit/change原语保存，generic resolve/upsert明确禁止该键，通用256字符DTO不放宽。原ManagementAccess事务中项目、真实SysUser/session、admin.config.manage与插件前后重检；末尾最后一个await为原Auth真实时钟核验，不能在权限/plugin等待中跨过过期边界仍提交。当前配置必须有精确版本对应的原ConfigurationChange及成功Audit，损坏/停用/删除不退默认。无配置显示名使用适合该门户安全显示的原项目名，否则明确产品默认AI-iTrade并在UI说明；不截断、不改ProjectProfile真实身份。生命周期仅enabled时页面可用、只读，不开放启停。

本人配置消费由原ClientAuth/PluginRuntimeAccess和同一Prisma事务组合，GET /api/client/plugins/ai-itrade/portal-settings只回项目/本人/不透明UI key及三项白名单配置；prefs GET/PUT仍原C2路径。个人偏好不要求也不产生Workspace/企业权限，原项目/账号/会话/插件与原审计同事务，61项迁移经原保护入口及重复通过。显示过滤只作用于Shell已授权导航，完整后端授权目录保留作当前页准入，hidden不等于撤权。代码营销/贸易/知识模块ID与原nav ID由root明确映射。

五语只门户导航、顶栏、账号菜单、本人设置。顶栏语言入口统一打开原个人设置表单，复用唯一CAS/409显式处理，不另设即时保存者或自动换版本重试。原营销状态owner只给未修改的新任务将五语code映射为原中文语言标签；旧任务与手动草稿（含阿拉伯语等额外语言）数组/顺序保持，不把偏好revision加进Panel身份key。

同身份focus重验只隐藏/inert而保留正在读写的表单及草稿；真实身份变更或当前SDK401/403才清root session/fence/locale。个人revision单调接收；失败重验不被迟到onApplied误解除。设置首次挂表单前决定真实可选企业壳或独立个人布局，迟到壳不换根；身份key变化才卸载。以上在正式门禁后仍需真实HTTP/页面/短SQL锁下pending-save+focus、换号和1440/390，不能以源码复核替代。
