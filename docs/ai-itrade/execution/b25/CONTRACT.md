# B25 AI分析决策原型布局

2026-12-02 15:46:17 CST开工，目标17:00前本地交付，客户服务器18:00由负责人部署。用户明确启动本轮AI分析决策UI/布局优化，非B24自动续批。基线干净本地dev `68394003d9c2b1bb80c60738ed594dae59bbd760`，B24集成 `task_f3b96e663c46` CODE_VERIFIED，负责人待接收保持。最多A/B/M三实现片段，默认4卡/12有效工程小时内，不新增其他模块。

## 实际派工

- A `task_f9adede9a19c` / `ctx_dcdc3c01392e` / 注册`ITRADE-B25-A`，只写新`analysis-cockpit/`，指标与图表展示。
- B `task_c7efa8e75519` / `ctx_4ad5ebef5410` / 注册`ITRADE-B25-B`，只写新`analysis-question-workspace/`，问数与历史展示。
- M `task_bea5a780b60a`，root独占dev、原shell/host/routes/registry及最终真实环境。254/256原席位下立即启用两个空席；不关闭其他项目或接管历史unverifiable任务。A/B起始SHA同基线，各自Writer明确STOP后才接收。

## 原型与真实数据

只读`baseline/AI-iTrade-Brain.html` CSS1756–2049、analysisView7364及相关图表/问数7260–7364；已实际打开原型analysis并目视1440PNG，索引在忽略B25-reference-screen.json。保持深色navy/cyan/violet、网格轨道hero、4x2指标、双图表、下方左问题库右答案布局。

原V2概览只有八项处理记录数量，没有可信逐日趋势、国家/市场、收入或成交指标。图1固定“各类业务处理记录”，显示原8项实际值；图2固定“业务记录构成”，仅营销任务/贸易文档/活动草稿/线索记录四类不同实体，合计明确为记录条目，不是去重客户。null/unavailable不能填假0或完整占比。接口没有的增长/趋势不伪造；不为展示改统计真值。

原8项定义、记录范围、[from,to)、asOf、Asia/Shanghai、synthetic保持，使用原`createBusinessOverviewControllerV2`和V2验证/分页/安全目标；7/30/90控制由服务器读取。五问仍用原`createBusinessQuestionsController`、冻结q1–q5与原DTO/Run/Trace/幂等/导出，打开页面仅载入历史，不自动执行模型。详情/范围/来源/原始运行与人工核实提示不可因新皮肤消失。问数的固定时间窗独立于上方概览范围，不能用日期选择伪造旧快照变化。

真实纯合成生产响应B25-producer-samples.json由root经原HTTP/55440目标保护读取：8指标、20条实际分页、6条问数历史及原详情。Worker不读凭据、不调用模型/写DB、不共享node_modules。样本只用于合同/SSR，生产页面只用原API。

## 装配合同与边界

A `AnalysisCockpit` props=`BusinessOverviewPropsV2 & {questions:ReactNode;onOpenRag?;onOpenLakehouse?}`。B `AnalysisQuestionWorkspace` props=`BusinessQuestionsProps & {onOpenSource?:(OverviewRecord)=>void;onOpenRag?;onOpenLakehouse?}`。M提供原fenced API、原enterprise/session/permissions和SideEffectFence导出、当前企业白名单导航。A/B不写公共宿主、认证/权限、原控制器、schema/迁移、依赖、Foundation或私有配置。

root仅为analysis启用对应深色main，将原企业选择控件复用到顶栏popover，其他页面原行为保持。新页面同屏挂载问数且保留其控制器状态，不能切页签抹掉输入/请求键。失败/readonly/unknown/空态/加载准确，身份/企业/权限变化清空并中止迟到结果；未授权源/导出继续由原服务端拒绝。

## 验证与交付

每Worker目标测试、适用类型/lint、精确patch/SHA256与明确STOP；root正式verify:task、适用完整Web类型、定向lint、必要真实HTTP/原生指标明细/历史/导出/刷新重登、1440/390截图逐张目视/console。无新API/schema，复用B24原会话/权限/数据库安全有效证据；不重复全套历史认证、付费套件或API重型构建。

Web4775/API4776/SMTP4777，数据库只用原127.0.0.1:55440/ai_itrade_test，不重建/seed/增权；模型本轮调用0、原50/68和1元硬限/unknown/预留保持。系统盘仅约6.1GiB，不做Docker镜像重建，不做依赖安装。只构建本项目Web并保留原未变API编译产物，最终从cleanHEAD启动、同SHA两宽PNG与READY后才给可访问结论。更新密封源码交付包，服务器由负责人原生架构构建，不push/部署/自动再开一轮。原完整父卡/blockedBy与负责人待接收不变。
