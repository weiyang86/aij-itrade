# B26 经营工作台原型装配合同

2026-12-02 17:09:11 CST开工，来源干净dev `4a419571ceccd7a3b01e3d56d5a38d074102b97f`，B25前置 `task_bea5a780b60a` CODE_VERIFIED且负责人待验保持。用户明确新指派经营工作台按AI-iTrade-Brain.html UI/布局/模块与现有功能优化。目标17:40本地交付，为18:00服务器留出时间。仅有限Web改造，不新增模型、API、权限、数据库、依赖或第五条功能线。

原计划A `task_e589059a9633` / `ctx_bf76cf1ee818` 与B `task_bcce2b0ed22a` / `ctx_82108fe95cbb`，都在worktree_create因本机256/256终端上限失败，Writer未启动；保留失败状态和注册空worktree，不伪称并行完成或STOP。原B15两个已确认stopped/exited资源经Orca释放，仅processAction:none；没有回收实际席位。本Run reclaimable为空，B25 retained/unverifiable不接管/复用/关闭。按失败回执核对后不盲目重试、不关闭其他项目终端，总控M `task_fd467649127d`成为唯一Writer完成新目录和共享装配。无其他并发Writer写入本轮路径。

原型只读dashboardView4209–4289、CSS270–360/955–1045；实际打开新原型页并目视工作台PNG。浅色蓝白网格Hero、原授权快捷操作、当前企业与RAG/湖仓行、四列八指标、中间建议/风险/待办三卡、下方最近营销/贸易/沟通三卡。390两列指标、各卡堆叠与紧凑企业选择。字体/图标/壳/表单复用原实现。

`OperatingCockpit`复用原OperatingWorkspaceController和原V2概览；7/30/90、asOf/[from,to)/AsiaShanghai/recordVisibility/synthetic和八口径保留。接口无今日指标，标题用经营概览，明确不是当日新增、收入或成交。AI经营建议为原ruleGuidance，明确规则指引/没有新增模型分析。风险与待办没有可靠汇总合同，显示未接入及有权原业务入口，不填假0、待办数或假完成状态。

`OperatingRecentRecords`三卡分别marketing-tasks/trade-documents/lead-records。每卡复用原createBusinessOverviewControllerV2，将实际已验证父快照作为只读overview输入，原details实际按相同asOf/企业/days/第一页PAGE_SIZE20读取，原DTO验证后仅显示前三条及真实total。三卡独立失败/重试；原safeRecordTargetV2及open、scope、abort、denial均归原controller，不另造范围算法。身份/session/企业/synthetic/asOf/days/打开能力变化通过key同步卸载旧controller。线索不是消息，沟通卡准确标注外部渠道未接入，原行打开campaigns父链。

快捷操作来自host授权导航且按实际资源类型命名，不按数组下标猜类型。有权操作且原trade-pdf入口存在时，上传直接到现有文字PDF页；否则保留原贸易入口。只读名称为查看，不附赠操作权。原宿主/导航/SideEffectFence、API/认证/授权/审计、底座与父卡blockedBy保持不变。

原型角色Enter首次被浏览器“未响应，未发送”拒绝，构建结束后原生click成功，未用注入脚本替代原型交互。生产页面实际HTTP、原生三卡/明细/切企业/来源及1440/390截图独立验收，不以原型样例或SSR冒充真实数据。模型新增0，原50/68、1元费用硬限/预留不变。最终仅干净已提交HEAD、runtime.sourceSha一致、API READY和目视PNG通过时封口，结果见忽略B26-final.json。服务器构建/部署由负责人完成，不push、不部署、不自动续批。
