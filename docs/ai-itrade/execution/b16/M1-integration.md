# IT-B16-M1 原grant与审核门禁公共装配

状态 IMPLEMENTING，Writer root，Task task_673a37eb524b，起点99d5997。
Foundation只读来源224a2d3735ca20579b1fe2603bfb228b07a51c16：client-workspaces/admin-workspace-grants.service/helpers/dto/controller四个原文件定向复用；来源哈希在忽略B16-foundation-grants-provenance.json。非业务Admin未另造壳。

本仓AuditLog schema和Foundation源有差别：project/workspace关联写在原AuditLog requestSummary，沿用原module/actions/resource和canonical grant hash，不升级或复制审计真值。新增mandatory host policy阻断AI-iTrade映射Workspace的原直接新增/扩权/恢复；原CAS撤权保留。审核写原grant只允许受保护事务中的内部能力，不能通过HTTP伪造。其他Workspace原合同保持。

## 迁移审查（执行前）
20261201001500仅新增申请/决定过程元数据，引用原SysUser/AdminAuthSession/grant/enterprise，不新增权限真值。使用既有project+enterprise+workspace唯一映射复合FK；来源快照、session/transport/tokenVersion、原grant指纹仅内部保存，DTO不暴露。唯一幂等键、pending→单次approve/return不可变触发器、独立身份CHECK、严格形状和最大24h/原会话TTL。原表无reset/覆盖/恢复；历史授权或原审计存在即禁止当作新授权。SQL事务失败应回滚metadata/grant/原audit，真实故障验收待执行。每次写仅原保护入口验证55440/ai_itrade_test身份/容器/卷，执行和重复部署结果待回填。

原AdminWorkspaceAccess新增可选beforeCommit，原Auth新增参与会话批量最后clock_timestamp检查；旧调用行为保持。root桥接复用原Access/RBAC/plugin/grant locks，操作后、原成功audit后重新验证来源与当前scope，然后最终一次检查申请人和审核者有效会话；不混用SysUser和ClientMember。

客户端中心直接复用原CampaignReview/KnowledgeSharing列表和决定，无聚合数据库或第二套授权。knowledge队列需要operate+query+review；营销view和review分别授权。新入口仍由后端当前权限及私有验收开关控制，不以候选测试替真实页面验收。

当前完整API类型通过（源码+测试）；真实HTTP/DB/native/正式verify:task未验完，不Done。

## 本次代码集成检查点
IT-008-N/run-LgIF3p正式PASS：58项原grant/命名空间/最后时钟/精确路由目标检查、五语门户回归、完整API源码及测试类型、完整Web类型、原config-only实际宿主测试、定向lint。A首次真实create503发现原namespace包含冒号，root修正并增加ai-itrade:test完整create/approve回归，未降断言。

迁移20261201001500已由保护入口两次deploy，均MIGRATIONS_VERIFIED=62。原库、Foundation及其他项目无写入。新增合成maintainer初始化只能由root保护工具调用原grant writer的新测试专用入口；该入口复核实际DB/user、test项目、合成企业、两个固定非super身份及历史审计，未暴露Controller/Runtime facade。只创建两个本批新身份manage fixture；既有Admin0/1 read和历史grant完全保持。所有实际审核生效/撤销仍由原grant writer。种子重复执行changes=[]，从不reset密码、状态、撤销记录或其他身份权限。

真实HTTP核心：B16-D-live-core.json中的client-marketing/client-knowledge各PASS（不同原授权审核身份）；Admin首次transport前置失败保留，不算通过。冻结API后B16-D-admin-core.json admin-core PASS：原grant null→独立批准read→真实台账200/noexport→原CAS撤销→404；原直接read/manage扩权、旧决定/新申请恢复历史、匿名/自审/目标本人/无权均拒绝。两个D工具聚合仍明确INCOMPLETE，因为owner专项/native未运行；不把此处核心通过冒充批次完整验收。

仅在以上API通过后，本项目私有test flag开放客户端reviews导航，Admin菜单只登记给本批两个新合成maintainer角色。配置改动仅AI_ITRADE_BUSINESS_REVIEWS_ENABLED，DB/JWT/Cookie/SMTP/存储等保持。两条新宿主实际页面与所有专项安全验收由M继续，最终服务和同HEAD截图尚未封口；没有B16-final.json PASS不声明完整收口。
