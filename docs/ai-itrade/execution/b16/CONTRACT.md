# B16 最小输入合同 C1

Run run_ea85fb033593；起始干净dev99d5997ad5c3b5b9e982abb84627c84ef18df5ca，B15 task_8c9452adb02b CODE_VERIFIED/负责人OWNER_CHECK_PENDING保持。实际开工2026-11-30 23:31:01 CST，硬截止2026-12-01 05:31:01 CST。≤8实现片/18有效小时，root≥6小时；两模块优先，不扩第五线。

A865-247/task_28e45b695c0e/ctx_8b678aab18ac，注册ITRADE-B16-ADMIN-ACCESS-REVIEW，唯一Writer；只写API admin-access-review/**与A-candidate。原SysUser同身份空间：当前有管理范围者申请从未授权目标的企业read grant；不同且非目标/申请人的原SysUser批准/退回；原grant实际生效。原RBAC+显式enterprise↔Workspace manage grant双重校验，不附赠业务功能/operate/export/review权，不恢复历史撤权。原即时撤权保留，所有纳入范围直接扩权入口由原owner统一审核策略封闭。

已核验可复用原Foundation HEAD224a2d3735ca20579b1fe2603bfb228b07a51c16且目标文件已提交：client-workspaces/admin-workspace-grants.{service,helpers,dto,controller}.ts。业务仓缺少这四文件。root定向复用，不重造grant表/owner，不修改原仓。原admin_workspace_grant_scope_key四元组namespace/project/SysUser/Workspace为唯一真实范围；原helper SHA256全部原grant字段作CAS，原撤销使用suspended、保留历史。原writer允许扩权/恢复，本项目root新增策略禁止未审核扩权/历史恢复，原即时revoke与非本项目原合同保持。

A typed ports：Access.directory与Access.run(request,event,{enterpriseId,requestId?},callback)；scope原project/namespace/SysUser/session/真实权限/CID/同一Prisma事务，显式Workspace manage grant，原授权fingerprint。GrantPort.targets/snapshot/assertApplicantCurrent/applyRead均使用scope.tx；snapshot保留原target状态和完整grant历史，当前行用原helper版本；approve/return/replay均当前申请人原身份/会话/权限重检。原Admin会话有效期900秒，申请期限须准确反映原会话限制，不把24h申请TTL当有效授权期限。新metadata只申请/决定关联和精确版本，不保存另一套授权。原grant apply/决定/审计同一事务；重放不能重复apply或复活撤销。

A真实wire：base /api/admin/plugins/ai-itrade/admin-access-review；GET enterprises/targets/requests/detail，POST requests与/:id/decision（最终Controller精确路径以A实际DTO为准）。Page={items,total,page,pageSize:20}，ISO时间，安全SysUser displayName/id，无Session/Token/权限完整内部值。Create只enterpriseId/targetSysUserId/reason/idempotencyKey；decision expectedRevision/idempotencyKey/approve|return/reason；拒绝自报actor/project/namespace/mode。DTO序列化样本早交B/D，前端不虚构响应。

C865-248/task_7a92e921b78f/ctx_94cbf07b6af5，注册ITRADE-B16-BUSINESS-REVIEWS，唯一Writer。仅新business-review-center独立适配/组件与C-candidate；原B11CampaignReview/B13KnowledgeSharing保持唯一申请/决定/审计owner，无需新聚合真值。ClientMember身份，原Host供identity(project/member/sessionKey)、当前企业、实际权限能力与原clientApi/SideEffectFence。原API前缀必须/client/plugins/ai-itrade，Cookie Path不改。

Cprops BusinessReviewCenter({identity,enterprise,capabilities:{marketing:{read,operate,review},knowledge:{read,operate,review}},api})；factory createBusinessReviewApi(clientApi,SideEffectFence,onDenied)。营销原campaign-reviews：列表/详情、决定approved|returned及campaignId/expectedRevision/expectedDecisionRevision/reason/idempotencyKey；知识原knowledge-sharing/requests queue=review，决定approve|return/reason/expectedRevision（不得加未支持idempotencyKey）。知识review队列需operate+knowledge-sharing.review与原source准入，不用普通query权限冒充审核读取。

两类原分页独立；pending仅业务状态，能否决定由原owner按当前权限与源版本判断。作者/申请人不可自审；原知识准确v1不能仅因私有v2草稿更新失效；源停用/删除、成员/权限/共享状态依原合同重检。批准不等于发布；不自动发布/撤回/通知，不产生AI请求。409保留理由、显式核对；身份/企业变化与原SDK401/403清空旧fence，普通取消不伪造401。

B865-250 Admin页面、D865-249契约工具尚待席位，未声称已启动；有明确STOP后滚动。root M1 865-251/task_673a37eb524b，M865-252/task_40bebe06c411，独占dev/原owner/Host/路由/菜单/权限/schema迁移/registry/依赖/env/DB/native。DB只55440/ai_itrade_test，原guard每次写前身份/容器/卷保护，SQL审查和重复。无模型收费/新渠道；B15额度/unknown不动。原完整父114/113/138/136依赖与范围保留。

成功、拒绝、CAS/并发、当前会话/权限/源版本、原审计回滚、两宽/键盘、刷新/重登均真实验收后才独立Done。原型与通用Admin严格复用，不以预览/Mock/纯工具数量计功能。Worker候选必须SHA/精确diff/目标测试strict lint/未测及明确STOP；未知存活不接管，不控制其他Worker终端。
