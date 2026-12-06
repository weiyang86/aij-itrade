# B46 AI分析决策视觉与阅读体验

负责人本次要求优化AI分析决策背景色、字体与间距；延续无人值守、正常提交推送dev授权，不部署服务器。单卡 IT-068，原名 `IT-B46 AI分析决策视觉与阅读体验优化`，根dev唯一Writer，2有效工程小时上限。开始HEAD/origin均为 `da2e7a67133b1f2a0f9de57b352f92388d1959b2`，worktree clean；无并行独立产品路径，不增加Worker或新工作区。

首轮原目标发现Shell旧浅层事件helper未接续B45新增locale Provider两层，四项既有事件用例在未触达真实Shell前失败；同一根Writer仅解开已有Provider和纯状态投影以调用原ReadyShell，不修改原断言/事件/权限或产品TSX。此单个旧测试helper适配加入验证边界，保留首轮失败；没有新写镜像CSS测试。

复用核对：原AnalysisCockpit及AnalysisReports已有完整报告、历史、下载、周期和权限实现。原客户ITradeShell对analysis模块应用单独analysisMain颜色；深色主题底与内部浅色报告混杂。只调整三个原CSS模块：analysis-cockpit/cockpit.module.css、analysis-reports/reports.module.css、shell/shell.module.css的analysisMain主题规则。原TSX/Controller/SDK/API/schema/模型/报表数据/字体依赖不改，Admin与原Foundation只读来源不触碰。报告原文与原Word沿原owner，不重生成。

采用frontend-design审计与实页复验。色板：背景#f3f6fb，纸面#ffffff，强调底#edf4fc，文字#20354d，次要文字#52667e，品牌蓝#1768d4。原系统中西文字体保留，标题650/正文400/准确数值原tabular字体分别承担层级。白色页头加单条蓝边呼应原报告页眉，代替深色大块；正文增加行距与段间/板块间留白，减少摘要粗重感。桌面报告与历史双栏，窄屏单栏；长语言允许换行，禁止通过隐藏全局溢出掩盖问题。

验证按CSS改动收敛：原PostCSS解析、原页面SSR、适用脚本lint/diff、独立Web生产构建、真实保存报告的1440/390与长语言页面。只使用原自有4775/4776/55440，留存开账模型预留与保存报告哈希，新增模型调用0；不新建报告或下载/发布副作用。原偏好按本轮开账值恢复，保留其他人的当前数据。门禁通过后原名提交、正常push并回读SHA，更新本机运行与最终源码一致。批末CODE_VERIFIED / OWNER_CHECK_PENDING，不自动下一批。
