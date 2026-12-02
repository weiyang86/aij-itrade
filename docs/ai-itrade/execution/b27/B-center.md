# B27 B · 原型跨境沟通收件箱与回复辅助

正式任务 `IT-B27-B 原型跨境沟通收件箱与回复辅助`，Orca `task_fbfca9970958`；起点d4d5305，后端已串行接收a7b3b7c。root单Writer，无新Dispatch/worktree，不占用或回收未知席位。

新communication-center独立组件采用Brain原型三栏、三统计卡、筛选/渠道/会话时间线、联系人/来源和辅助草稿布局。重用原CommunicationController、LeadApi与LeadChange/CAS；顶栏/企业切换沿用原ITradeShell浅色theme。PortalWorkspaceContent及原host只作接线，原旧组件/历史路径和权限不变。

真实统计为服务器当前状态范围total、本页载入与本页匹配，非未读/关注。三平台按后台展示开关读取，未连接页不伪造消息。后台模板纯文本载入原草稿，显著标注非AI；覆盖原草稿必须确认，确认绑定线索/版本/语言/模板/输入；保存通过原Lead owner，状态不自动变化。个人/项目默认业务语言继续由原owner提供，主动选择语言不会被迟到配置覆盖。身份/企业/权限变化重建原controller，配置使用同一SideEffectFence并abort/丢弃旧响应；读配置403会隐藏旧私人内容。

正式 `pnpm verify:task IT-016-D` PASS，证据`.artifacts/verification/IT-016-D/run-ema7n2`：实际生产合同、React、原controller/旧SSR共26目标测试、完整Web类型及精确lint。测试初期发现相对路径和未activate的测试Fence问题已修正；实现lint发现effect同步setState已改成绑定版本的确认key，不降低断言。

代码候选完成，root本卡STOP，交M执行编译、真实HTTP/原生保存、刷新/重登、最终1440/390目视。外部账号/收发/翻译/模型建议/未读/关注仍未接入，本候选不宣称全渠道沟通或负责人验收完成。无新模型/迁移/依赖/费用，不push/部署。
