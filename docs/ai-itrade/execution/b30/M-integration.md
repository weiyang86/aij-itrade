# IT-B30-M 营销客户流程集成验收

Task `task_af7bb6b15df3`，root 单 Writer；Orca 容量256已满，无 Worker Dispatch/worktree 创建或未知 Writer 接管。实际来源95569bf，A9b67af4、Baf260ac、C3aabd17串行本地提交。B29 OWNER_CHECK_PENDING 不反填。

## 交付与操作

- 营销：[餐盒方案](http://127.0.0.1:4775/ai-itrade/marketing?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75&recordId=28d454e9-1045-468f-9231-dc0f6833bf5b)。已有准确任务v1/方案v1，可进入方案文案步骤读取真实文案v1。要生成另一份方案，展开来源、勾选1–3份资料；queued/running 时刷新原请求。M补充“已有方案可继续”的说明，避免把新方案按钮禁用误读为整个流程不能继续。
- 新生成引导：[棉麻任务](http://127.0.0.1:4775/ai-itrade/marketing?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75&recordId=516db87f-ea7f-489a-9073-0ef86cb49e92)。首次加载会明确说明缺少资料选择；选择本人资料后按钮可用。验证未点击生成，不浪费模型额度。
- 活动：[餐盒活动](http://127.0.0.1:4775/ai-itrade/campaigns?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75&campaignId=78248e22-2cd4-40a8-b949-9a64e57d4cf6)。提交与审核页展示实际企业权限队列流程图；不是指定审批人或通知系统。由非创建/提交者的原有权ClientMember处理，批准后手动发布。
- 线索：[演示采购线索](http://127.0.0.1:4775/ai-itrade/campaigns?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75&leadId=59461f9c-6fa1-4cf1-a372-45609385f444)。联系人/公司/需求全部虚构、邮箱使用保留.test域，不发消息。
- 协作：[餐盒任务分派](http://127.0.0.1:4775/ai-itrade/marketing-collaboration?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75&recordId=28d454e9-1045-468f-9231-dc0f6833bf5b)。读取原分派记录，不附赠操作、审核、导出或其他企业范围。

本地账号保留在忽略产物 `B30-LOCAL-ACCESS.txt`，不进Git/Linear。活动操作示例由Client1创建/提交、Client0审核；Client0自己创建的活动仍不能自审。不为了演示给Client1补授审核权限。

## 验证

正式 IT-052-A/B/C/M、完整Web/API类型及原编译通过。具体证据目录见忽略 final；A最终run-1en4DM、B最终run-x0AOZQ、C run-PyPDTf、M最终run-nrTdyT。真实原生页面：选择资料启用按钮、原模型生成方案/文案、原请求刷新、真实退出和邮箱重登恢复、审核队列图、线索与协作重读；匿名401、跨企业403、自审403。原DTO/状态测试覆盖unknown、幂等、来源变化、409、迟到响应、下载保护等，未重新大规模撤权/停用历史数据。原生操作和最终指引纯文案补充分别记录；最终截图必须来自干净已提交HEAD，逐张目视通过后才允许final PASS。

API/HTTP冻结期间仅使用已编译产物。构建已停止自有宿主；一次构建指纹失败源于未忽略的`.next-b30-customer`生成元数据，补精确ignore及构建输入排除后重新编译通过，不降低业务检查。旧页面/按钮工具定位失败不冒充业务失败；只有确认未发请求才重新定位。一旦intent记录存在，只刷新原请求，不重复扣费。

真实模型2次，1417输入/621输出tokens，原Run/Trace与来源、准确版本回链保存。内部新增0.007802元，累计含预留0.148514元；53/68，原预留0.028384元保留，供应商账单未报告。没有改预算cap、账本run_key、计价、历史或unknown。

## 运行与边界

Web4775/API4776；`node scripts/ai-itrade/test-host.mjs stop`只停止本项目自有宿主；`env AIJ_NEXT_DIST_DIR=.next-b30-customer node scripts/ai-itrade/test-host.mjs start --production`从原隔离配置启动。实际状态读取忽略runtime.json与`curl http://127.0.0.1:4776/api/ready`，必须success/data.status=ready/reason=READY；不用START_REQUESTED代替就绪。

数据库仅55440/ai_itrade_test，容器和卷沿用原target保护；无迁移/reset，未复制真实库或改授权。SMTP4777旧归属不可验证缺口沿用B29，不停止/替换该监听者，不宣称本批重验邮件链。原Foundation只读，未升级栈或改依赖。

审计/身份/成员/企业/版本与原真值owner保留。旧测试数据不删除；演示情境不代表真实客户、市场/认证/合规成果。发布仅本地可访问，不代表部署；完整父卡和负责人待验状态不变。本批是客户体验改进，未新增业务模块，不计算虚高完成率。

最终clean HEAD、运行sourceSha、截图及Linear回写以忽略`B30-final.json` PASS为准；未PASS前只表示候选已验证。出口OWNER_CHECK_PENDING。达到该出口后root STOP，不push、不部署、不自动续批。

最终目视发现：无方案历史的新任务仍被父步骤提示“载入历史”。M定向将该提示改为“先勾选资料生成；已有方案再载入”，不改按钮门禁或生成动作。c0c1494两宽检查结果作为修复前证据归档，重新编译并从新的干净HEAD重拍；最终final指向新SHA，旧截图不冒充最终。
