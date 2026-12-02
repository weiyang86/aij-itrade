# IT-B26-B 工作台最近业务记录与原来源联动

用户授权经营工作台按原型布局及模块优化。来源已验证本地dev 4a419571ceccd7a3b01e3d56d5a38d074102b97f，前置 task_bea5a780b60a CODE_VERIFIED / owner pending。只写NEW apps/web/app/ai-itrade/_components/operating-recent/；不改API、原controller、宿主、壳、路由、schema、依赖、环境或registry。

目标15分钟交回，最迟17:28 STOP；总控17:40本地、客户18:00服务器。只读原型dashboardView4209–4289和recent CSS335–360，原operating-workspace/types、business-overview-extension/{types,model}和business-overview/model，root实际合成样本 .artifacts/itrade-test/B25-producer-samples.json。不要全仓盘点，不调用模型/DB、不安装或共享依赖。

导出 OperatingRecentRecords，准确props=Pick<OperatingWorkspaceProps,'api'|'enterprise'|'sessionKey'|'onOpenRecord'|'navigationItems'|'onNavigate'> & {snapshot:BusinessOverviewSnapshotV2}。root通过A recentRecords(snapshot)槽传入。三个并列浅色原型卡：最近的营销任务、最近的贸易文档、跨境沟通动态；三列→390堆叠。每卡只取相同父快照asOf/days/enterprise的原overview.details第一页pageSize20，分别marketing-tasks/trade-documents/lead-records，调用原validateDetailsV2返回校验后只展示前三条及真实total（不能把3当总数）。原PAGE_SIZE=20，不擅自请求3。保留原from/to/asOf/recordVisibility校验，不新建scope谓词或授权真值。

复用原safeRecordTargetV2，点击原行交onOpenRecord；不能改造lead原campaigns目标来绕开原权限。卡“查看全部”只来自host授权导航：营销原marketing、贸易原trade、沟通原communication。行标题、创建时间/状态与ID准确；明确“最近创建的记录”，别称最近更新。沟通卡显示“当前展示授权线索记录，外部渠道未接入”，不把线索创建当已发送/已回复消息，不伪造WeChat/WhatsApp/Facebook动态。

仅在该metric ready且存在原授权目标入口时请求；未知显示未接入/无权限说明，已接空才空态。三卡独立加载/失败/重试，不能一张失败清掉其他两张。AbortController+序列/identity/session/enterprise/synthetic/snapshot asOf完整reset键；变化同步卸载旧三卡数据，dispose后迟到结果不能回填或导航。外部API setter依原contract安全处理；成功envelope用实际原DTO，不用自己编造列表数组。失败保留安全CID，不泄露原异常对象。样例只测试，不导入生产。

原壳button继承颜色会盖单class文本色，CSS用 .recent .action 等明确作用域，primary对比度可靠；长ID/状态/非拉丁标题换行、键盘、只读、缺onOpen禁用。无新库、随机数或装饰性假趋势。

交精确patch/SHA256、文件清单、目标测试与未测、HANDOFF明确STOP。缺依赖则不安装，不伪称types/lint/SSR或正式verify通过；root独占真实HTTP、完整门禁与PNG。不要原地改A文件或修改注册表；超过预算先交回。
Placement: this machine (local), the user named this project.
