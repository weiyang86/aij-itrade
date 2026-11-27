# B3 企业上下文输入与持久化边界 C1.1（冻结）
Run run_ea85fb033593；起始已验证dev 924a78d16852847f8299ebbeaa18f2b7398326ad。截止2026-11-28 00:00 Asia/Shanghai；23:15冻结扩展。已有107/108/109/110/122～125完成，禁止重复开发。总控独占shared contracts/schema/migration/public routes/guards/registry/DB/集成。每个Writer仅其派工目录，≤2有效工程小时，候选目标检查后本地提交原名+STOP，不push/Linear/dev。使用Node24.22.3 /opt/homebrew/opt/node@24/bin和pnpm10.0.0；独立安装node_modules，不复制凭据或共享依赖。原Foundation只读。

## 单一信任来源
真实AIJ ClientAuthGuard负责Cookie会话；每请求重新校验真实session/member。ClientWorkspaceMembership/Role/RolePermission/Permission仍是唯一成员/角色/动作授权来源。业务企业显式映射到project+Workspace，不把Workspace直接称作企业。新MemberHome仅保存业务归属，不存角色或授权。读取的home会员Role.code精确映射 ai-itrade-admin→admin、ai-itrade-operator→operator、ai-itrade-user→user；未知code拒绝。项目管理员跨企业也须目标Workspace真实有效会员与授权；运营/普通用户仅home企业。普通用户记录仅本人/明确分派。复用已验收enterprise-scope/evaluateEnterpriseScope。

本波只读链：view来自现有workspace.context.read；operate/export只能来自未来总控明确登记的plugin.ai-itrade.enterprise.operate / plugin.ai-itrade.enterprise.export，缺失均false，不能从role推断。此处名称是冻结映射，不代表本波已注册/已实现写导出。最小read nav仍只有overview工作区概览。

## JSON合同（Worker可在自己目录定义局部类型；总控统一到共享contracts）
EnterpriseSummary = {id:string;code:string;name:string;workspaceId:string;role:'admin'|'operator'|'user';rights:{view:boolean;operate:boolean;export:boolean};synthetic:boolean}
EnterpriseDirectory = {project:{id:string;name:string};identity:{id:string;displayName:string};homeEnterpriseId:string|null;enterprises:EnterpriseSummary[];correlationId:string|null}
EnterpriseRecordSummary = {id:string;enterpriseId:string;kind:string;title:string;sourceRef:string;synthetic:boolean;access:'own'|'assigned'|'enterprise'}
EnterpriseContext = {host:ITradeHostContext;enterprise:EnterpriseSummary;records:EnterpriseRecordSummary[];correlationId:string|null}
host为现有contracts中的ITradeHostContext，currentScope必须是映射后真实Workspace，identity真实会话，navigationItems仅overview，href /ai-itrade；permissions为真实权限；plugin字段由受保护宿主启用门禁保证，不能由客户端自报。

GET /api/client/plugins/ai-itrade/enterprises → EnterpriseDirectory。
GET /api/client/plugins/ai-itrade/enterprise-context?enterpriseId=<id> → EnterpriseContext。
只请求enterpriseId作为选择，不相信传入projectId/role/workspaceId/owner。Controller/ClientAuth-only+PluginEnabledGuard+private filter由总控装配；新目录接口不要求客户端先自报Workspace。anonymous401、缺选择400、无权/伪造/归属失效403、禁用插件404、配置/DB故障503。原context旧接口保留兼容。

## API Worker A 的纯domain输入端口
导出 resolveEnterpriseDirectory(snapshot,now,correlationId) 和 resolveEnterpriseContext(snapshot,enterpriseId,now,correlationId)。now为Unix毫秒；纯函数可用Nest标准BadRequest/Forbidden异常，数据库/Controller由总控装配。
snapshot = {
 project:{id,name}, identity:{id,displayName},
 session:{active:boolean,validFrom:number,expiresAt:number},
 homeEnterpriseId:string|null,
 enterprises:[{id,projectId,workspaceId,workspaceName,code,name,active:boolean,synthetic:boolean}],
 memberships:[{enterpriseId,workspaceId,memberId,roleCode,permissions:string[],active:boolean}],
 records:[{id,projectId,enterpriseId,kind,title,sourceRef,synthetic:boolean,active:boolean,ownerSubjectId:string,assigneeSubjectIds:string[]}]
}
Repository由总控每请求用真实DB读取：session和member当前状态、home映射、真实Workspace/service.resolve得出的活跃会员/role/permissions，以及归属记录和分派。无效角色/Workspace/成员应在domain再次拒绝。重复/矛盾映射不合并、不first兜底。identity/session不可信或过期整个拒绝。home必须唯一有效且实际home会员；directory可为空但不得用target冒充home。管理员列出真实获权企业；运营/普通仅home。选择必须在目录授权范围；user metadata可读，但records逐条通过124 owner/assignee规则过滤。拒绝不能返回其他企业或记录。domain不能fetch/Prisma/I/O。

## 总控负责的新最小存储模型/SQL表名
1. ITradeEnterprise / ai_itrade_enterprise: id,project_id,workspace_id,code,name,status(active/disabled),synthetic,created_at,updated_at；unique(project_id,code)、unique(project_id,workspace_id)、unique(project_id,id)，真实FK ProjectProfile/ClientWorkspace。
2. ITradeMemberHome / ai_itrade_member_home: project_id,member_id,home_enterprise_id,created_at；PK(project_id,member_id)，FK member_user及企业(project_id,id)。只存业务home，不存role或权限。
3. ITradeScopedRecord / ai_itrade_scoped_record: id,project_id,enterprise_id,source_key,kind,title,source_ref,owner_member_id,synthetic,status,created_at,updated_at；unique(project_id,source_key)，unique(project_id,enterprise_id,id)，FK企业及member_user。是本产品最小记录/归属，不复制Foundation审计或模型账本；本波记录全部合成并标记。
4. ITradeRecordAssignment / ai_itrade_record_assignment: project_id,enterprise_id,record_id,member_id,created_at；PK(record_id,member_id)，复合FK记录(project_id,enterprise_id,id)及member_user。
id/source_key由受保护种子稳定生成并记录，禁止覆盖已有冲突/改派。总控先审查schema与SQL，核验TEST_DATABASE_URL，仅55440/ai_itrade_test执行。Worker不能连接DB。不得修改现有37项迁移。

## 种子/归属 Worker B 约定
路径仅scripts/ai-itrade/enterprise-fixtures/**。base readSyntheticCredentials()已有projectId、workspaceIds[A,B]、clients[0 adminA,1 operatorA,2 userA,3 outsiderB]，保留base credentials数组长度4与账户ID/密码/状态，不能直接改它。生成独立忽略enterprise-accounts.json保存3个新增B账号（adminB/operatorB/userB），仅本机root执行时写秘密。
复用base项目与两个Workspace，新建显式企业A/B；为base0～2在A配置专用ai-itrade-*核心WorkspaceRole/会员，只有这些已知合成旧test-role可在首次转为新角色，未知角色/停用状态冲突拒绝，不重置密码/状态。adminA额外加入B并获context.read，以证明显式跨企；B新增三角色各有真实会员；原outsider3不增加home，仍应拒绝产品企业路径。其他既有grant保持原样。
本波角色只授权workspace.context.read，不创建/授予operate/export。目标保护前不得任何写入。直接导入现有test-config/test-database/test-seed复用目标核验与privateJson，新增凭据路径只能在已受检目录。每次变更在事务/锁内，重复执行0新增且不重置密码或撤权结果；实际DB由总控串行跑。
至少每企3条可核验样例：user本人、operator拥有但明确分派给user、仅operator私有；source_key/source_ref明确合成来源。实现可审查的归属plan/apply，未知企业/member、重复或冲突source_key、跨项目、既有改派一律拒绝；pure计划目标测试先跑。种子模块导出main可被总控调用，CLI seed/plan具体入口写README，日志不含秘密。

## UI Worker C 约定
路径仅apps/web/app/ai-itrade/_components/enterprise-workspace/**。组件纯受控：props {directory:ITradeLoadState<EnterpriseDirectory>;context:ITradeLoadState<EnterpriseContext>;selectedEnterpriseId:string|null;onSelect?:(id:string)=>void;onRetry?:()=>void}。分别export EnterpriseSelector和EnterpriseWorkspace（或清晰对应名称）。Selector放主壳scopeControl，Workspace放children；不另做侧栏/顶栏，不fetch/storage/auth/public route。只显示directory获权企业，选择仅回调等待宿主；loading/error/新selected与旧context不匹配时清掉旧记录，不乐观授权。缺home/空列表不选第一家。
按冻结Brain现有蓝灰工作台风格紧凑展示当前企业/角色/只读权限、本人或分派记录、来源与合成标记、空/403/503/重试。受保护数据不能残留到新账户、project或切换中；两状态identity/project/current enterprise不一致拒绝。键盘原生select，窄屏局部无溢出；未实现操作/导出禁用解释。测试受控切换、state竞争/旧数据、空/无权、callback一次/无callback禁用、长名、合成标记与权限输出。
