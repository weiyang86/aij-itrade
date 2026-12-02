# IT-B26-A 原型经营工作台布局与真实概览

用户刚明确要求经营工作台按baseline/AI-iTrade-Brain.html UI、布局和模块优化并结合现有功能。起点本地已验证dev 4a419571ceccd7a3b01e3d56d5a38d074102b97f，前置 task_bea5a780b60a CODE_VERIFIED/owner pending保持。新注册Orca worktree。一位Writer只写NEW apps/web/app/ai-itrade/_components/operating-cockpit/；不写旧operating-workspace、共享壳/宿主/路由/owner/registry/schema/依赖/环境。总控独占dev与共享装配。

时间紧：目标15～20分钟交精确候选，最迟17:30停止实现并交回；总控17:40本地交付、客户18:00服务器。先完成真实布局，勿长篇盘点/测试平台。原型只读CSS270–360、955–1045及dashboardView4209–4289。只读原operating-workspace、business-overview-extension、ShellIcon以及实际生产样本 .artifacts/itrade-test/B25-producer-samples.json（root绝对路径可读；只有合成响应无凭据）。不调用模型/DB、不安装或借node_modules。

导出 OperatingCockpit。准确props=OperatingWorkspaceProps & { operateAllowed:boolean; recentRecords:(snapshot:BusinessOverviewSnapshotV2)=>ReactNode }，原类型从../operating-workspace/types与../business-overview-extension/types导入。复用唯一createOperatingWorkspaceController及生命周期/start/dispose/setApi/setOnOpenRecord、identity/enterprise/synthetic键；不复制授权/控制器。Root提供原fenced API、安全导航及B最近记录槽。首次加载就保留原型模块布局，overview失败也有错误与受控入口。

样式严格采用原型浅色经营台：你好姓名的蓝白网格Hero、右侧营销/上传贸易/AI分析快捷按钮；当前企业/RAG/湖仓入口行；四列两行八指标；中部三列（经营建议1.56fr/风险1fr/待办.9fr）；底部recentRecords槽。根padding=0复用壳。1440/390四→二指标、三卡堆叠、可靠对比度/键盘/focus。CSS作用域用 .workspace .primary 等足够优先级，原shell button color:inherit会覆盖单class颜色；不要重犯B25低对比度问题。使用现有ShellIcon不新增依赖。

保留原八项数量/定义/[from,to)/asOf/时区/recordVisibility/synthetic、7/30/90；接口不支持今日计数，概览标题用“经营概览”，明确选定窗口，不能标“今日新增”。不画虚构sparkline/增长。指标可点原明细（原controller，真实分页/打开，native modal或受控区域），口径可查看，不把底部三个最近卡替换成一个tab。

三中卡都展示：①“AI经营建议”明确badge“规则指引”，内容复用原ruleGuidance，无真实AI调用不要称新模型分析完成，链接原analysis。②“贸易风险提醒”明确“汇总未接入”，不推断识别数=风险数、不填假0，授权trade入口查看原分析依据。③“今日待办”明确“待办汇总未接入”，展示有权review-center/communication入口，不创造待办数/checkbox完成状态。快捷/链接仅来自host.navigationItems，严格原白名单。operateAllowed只影响发起/查看文案，不附赠权限。当前企业/RAG/湖仓都复用已有授权导航，不能静态死链接。

候选只交目录精确patch+SHA256、文件清单、目标检查/未测、明确STOP与HANDOFF。无依赖则明确未测，root补types/lint/React/正式verify与原生HTTP/PNG，不伪造提交或CODE_VERIFIED。不要修改registry/正式队列或worker终端。超过范围缩小交回，不等确认。
Placement: this machine (local), the user named this project.
