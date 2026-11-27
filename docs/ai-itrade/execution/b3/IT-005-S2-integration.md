# IT-005/S2 企业样例归属与幂等脚本接收

865-163，Run run_ea85fb033593，总控集成Task `task_f45173b0ae41`，前置候选 `task_72b0e045911c` 与存储片段 `task_f34e57fb23e5`。原Writer `ctx_90f65d29cb63` / ITRADE-B3-FIXTURES 从924a78d起，仅enterprise-fixtures目录8文件，候选 `1a6ce3345a49d0e5b5d8826806306a5a215e59ab` 已STOP并释放。总控从干净dev5733fce精确接收。

先审阅固定SQL标识白名单、值参数化、事务/锁、目标保护入口和计划器。新增B三账号凭据独立忽略文件，保留原四账号文件长度/身份/密码/状态；复用已有项目及两Workspace，显式建立两家纯合成业务企业、六个home、六条本人/分派/私有记录及来源。AIJ成员、角色、read权限仍单一owner；本波仅workspace.context.read，不注册operate/export。记录都是纯合成范围样例，不冒充营销/贸易流程已完成。

实际数据库动作全部在主dev受检55440/ai_itrade_test中串行：首次plan后seed真实新增35条、迁移3个已知legacy会员角色；重复seed新增0/迁移0；apply新增0。38项迁移沿用总控已核验结果，无reset或其他库连接。私密B文件0600且被Git忽略，未输出密码/hash/连接串。

正式 `AIJ_VERIFY_WRITER=IT-005-B pnpm verify:task IT-005-B` PASS，`.artifacts/verification/IT-005-B/run-46Ol9P/`：55项纯计划/SQL边界测试、局部strict类型，以及11项真实PG验收。真实检查包括原四账号密码仍匹配且重复后hash不变、两个连接并发seed无重复、归属apply幂等、owner/企业改派/重复来源/未知成员/跨项目拒绝且无残留、删除grant后seed不恢复、停用会员后seed拒绝且不激活。测试撤权/停用均在finally精确恢复。定向ESLint及diff检查通过。

本片段CODE_VERIFIED。128 domain候选173项已交回但尚待总控HTTP/UI验收；父111仍In Progress，不以样例脚本Done替代企业业务读路径通过。API成功/拒绝、撤权后读结果和浏览器两企三角色由128集成完成。OWNER_CHECK_PENDING，仅本地提交，未push/部署。
