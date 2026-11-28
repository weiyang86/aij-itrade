# IT-B8-M 客户端模块宿主与串行集成验收

Run `run_ea85fb033593`，总控集成Task `task_514101b43922`，Linear865-197。来源为业务dev8ff93eb，候选均由原Writer明确STOP后精确接入；本片从22:19计时，23:09正式`IT-004-D/run-TzHcSg` PASS。原Foundation只读224a2d3，非业务Admin未修改。批次出口为OWNER_CHECK_PENDING，CODE_VERIFIED不代替负责人正式接收。

本卡接收共享schema、44–47迁移、原RuntimeModule/AppModule和原通知in_app适配，原BusinessAccess的固定campaign事件/可信父记录选择、审计及提交前重检；原企业上下文返回实际导航；原BusinessWorkspaceHost装配识别、报告、活动、个人消息。保留原sessionKey、SideEffectFence、身份变化清空、旧响应及下载失效保护；不新建身份、权限、FileAsset、通知投递、模型或审计真值。私人运行配置不提交。

数据库仅127.0.0.1:55440/ai_itrade_test，user/session_user ai_itrade_test，ai-itrade-test-postgres容器及同名-data卷。审查最小SQL后原保护入口部署47份迁移并重复零新增；不reset，不覆盖原授权。Prisma生成6.19.3成功。新业务表使用原记录/企业/项目关联，报告只扩展formatVersion2，旧v1不改写。

正式门禁9步骤全部PASS：

- 原BusinessAccess/企业上下文目标（BusinessAccess107目标）、完整API及完整Web类型、全B8定向lint；Node24.22.3、pnpm10.0.0，Next16.4.5不变。
- 三类贸易真实HTTP900检查/79请求：原Run及quote/UTF16，人工新版本、报告下载、重读；401/403、跨企业/跨用户、失效成员、撤权/停用、重复/409、原审计故障回滚及CID，未新增模型调用。
- 活动真实HTTP223检查：来源必须已保存，草稿/模板/不可变版本、刷新/重登、原本人/分派、企业/记录权限及提交前重检、409/幂等、审计回滚；零模型新增，临时对象清理。
- 旧v1报告真实HTTP字节与B7冻结formatter一致，SHA256 `15cea96e4fd1ddb2d62d300ddd28b7584acbf86d703d174cf1c9bd95304a1468`，既有快照不变。
- 原生贸易10组及活动/消息/下载14组：1440/390、真实输入保存、人工版本2、只读历史、原生JSON下载、实际退出重登和状态恢复；键盘Tab/Escape及横向溢出检查通过。截图中全部合成数据，最终clean HEAD另取证。

补修与失败：首次撤execute仍refresh201，在F补原execute/read每请求和提交前校验后403；识别UI同步两权限。报告源版本列表随document.revision刷新，同时revision props可选保持旧宿主兼容。M首次Web类型失败保留；修复后完整类型通过。失效缓存/me401采用底座原AuthExceptionFilter安全响应，G工具此前误判；仅原auth/me和login允许固定安全格式，CID头仍检查，业务错误格式不放宽，6个工具目标通过。首次真实875检查、失效缓存24检查及各正式失败run完整保留，不改写为首次通过。

本卡实际集成范围只包含贸易文本识别完整切片、活动草稿完整切片和消息已测代码装配。**不代表**审核发布/留资、完整收件箱或任何父卡完成。189/194真实488检查/53请求中两项跨项目仍NOT_RUN，无FAIL、临时对象均REMOVED；L只读证据说明原保护入口与唯一授权库不支持第二项目验证，未新建范围外环境。188缺可信营销审核owner，审核/发布/撤回及公开留资禁用。

模型只用原AIJ owner。本批5次实际调用，4成功、1unknown；已报告输入1398/输出925tokens，原保守已计提+未结预留0.03858CNY（unknown预留0.028384），供应商账单UNREPORTED。原B7槽8保留，累计13/32，费用硬上限1元不变。真实不确定Run/Trace保留；超时/限流故障仅目标模拟，非供应商故障实测。所有正式重放未新付费调用。

最终访问、SHA、截图索引及服务PID以`.artifacts/itrade-test/B8-closeout.json`实际回读为准；先干净提交再仅重启自有test-host，`/api/ready`及实际页面就绪后声明可访问。复现与停止命令、完整逐卡交接和阻塞见[B8批次](../BATCH-20261128-B8.md)。不push、不部署、不自动续批。

23:14收口补记：正式原双端冒烟`IT-004/run-PJ9Gw8`19/19 PASS，原Admin授权菜单、真实客户端Cookie、匿名401/越权403和关联审计均通过；SMTP4777原服务RUNNING。截图目视发现活动desktop metadata受全局dl挤压，原B卡最小组件样式修复6309de8、正式IT-020-A/run-nLMu3u及补充原生16组通过；新增实际两宽值区域宽高检查，修复后截图可读。API未变化，复用先前真实900/223检查，不重复付费或全套历史认证。最终捕获入口`node scripts/ai-itrade/final-b8-capture.mjs --execute`要求Git干净且runtime.sourceSha等于HEAD，只用已有Run，前后核对原累计调用/槽不增，保存逐图实际SHA。
