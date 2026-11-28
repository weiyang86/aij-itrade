IT-B8-D 营销审核流程底座复用与独立范围适配

唯一Writer D，Linear865-188，Run run_ea85fb033593，起点业务8ff93eb480c20c3dd3e8660f93968e923bf4ee8b；Foundation只读来源已提交224a2d3735ca20579b1fe2603bfb228b07a51c16（实际HEAD仍相同）。B8 20:16:28开工，2026-11-29 06:00硬截止。先限时30分钟核验，不能用AI Agent工作流发布或一般Job运行冒充业务审核。

允许写：apps/api/src/plugins/ai-itrade/campaign-review/（新目录）；apps/web/app/admin/plugins/ai-itrade/_components/campaign-review/（新目录）；docs/ai-itrade/execution/b8/D-candidate.md。可只读整个本仓已有工程/明确的Foundation已提交源码，禁止读取.env/凭据/其他项目配置，禁止改Foundation任何内容/环境/进程。禁止写schema/migration/module/public route/registry/锁/公共AdminShell及全局样式/身份RBAC真值，数据库/真实服务测试仅root。

任务：核对本仓及Foundation既有可信审核/业务流程owner，查源码、schema、来源SHA、命令路径、权限、运行条件。父114/115/142/138及143完整blockedBy保持；本批只允许明确的营销审核独立切片，不能宣称权限变更/共享知识全范围已Done。不把isSuperAdmin推成全部企业，也不把ClientMember Token用于SysUser。当前Admin可信范围owner为原AdminWorkspaceAccessService + B7 admin-access，客户端为原BusinessAccess。

若确有现成可信owner：10分钟内先回报port/source/必要shared最小适配和SQL建议；定向复用，保留来源/许可，非业务Admin组件直接复用原代码。营销业务适配应将已保存营销内容版本的审核申请、差异/状态、批准/退回关联原owner；申请人与被授权目标不能批准，独立复核者需原SysUser会话/RBAC AND当前项目/namespace AND显式企业审核范围。内容变更/旧版本冲突必须重新审核；撤权/停用/无范围/重复提交/并发批准重检；审计原owner同事务。不能另造通用Approval/身份/权限/审计真值，不能给普通角色全权或恢复停用grant。

若找不到可复用可信owner，或B7范围仅read不具备review而原owner无安全审核合同：明确BLOCKED，给实际rg/git show命令、命中文件/源码证据及缺失合同，30分钟内候选审计文档+明确STOP交回，不扩成自建审批大模块，不继续占席等待。此时营销发布必须保持关闭。不要把只读核验通过写成审核能力通过。root将释放席位继续已就绪模块。

若能实现，目标60–90分钟、最长2有效工程小时，仅新独立目录实现+目标测试/局部strict/lint，公共接线/数据库/root正式verify:task与真实合成双身份流程留总控。Web原AdminShell/useAdmin/权限/会话/CSRF复用；不会发生真实授权动作的占位按钮保持禁用。独立范围/撤权/停用/申请人与目标拒绝、批准/退回/重复和旧申请409、审计失败回滚、session切换旧结果丢弃均目标测试。合成不同身份业务测试不冒充独立代码Review或负责人接收。

不要碰.env.local、不要付费调用/对外通知/操作DB。独立Node24/pnpm10.0.0，不共享node_modules。交候选SHA、精确diff、目标测试、strict/lint、来源/未测/阻塞及明确STOP；只按正式任务名本地候选提交，无push，无父卡Done。若纯核验缺口文档，候选性质必须标只读证据，不伪装CODE_VERIFIED模块。

Placement: this machine (local), the user named it.
