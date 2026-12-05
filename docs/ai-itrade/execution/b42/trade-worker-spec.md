# IT-064-A 贸易文档报告与流程候选

你是唯一局部 Writer。基线必须是 0acedbf616e698588abaccb319a775bca60d5312。先读取 AGENTS.md 与 docs/ai-itrade/execution/b42/contract.md；若子 worktree 没有本批未提交文档，主工作区 `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/docs/ai-itrade/execution/b42/contract.md` 仅供只读。登记实际 Worktree/Task/Dispatch ID 与起始 SHA。使用 frontend-design 技能审视既有 UI，保持蓝色业务设计，不重做外壳。

用户问题：成功经营分析后，保存分析草稿与报告仍提示“选定来源还没有可保存的分析结果”。用户只想上传文件，得到经营分析和风险识别，再保存预览及下载 Word；请减少操作与技术说明。

只写：apps/web/app/ai-itrade/_components/trade-workbench/**，必要时原 apps/api/src/plugins/ai-itrade/trade-analysis/** 或 trade-reports/** 的最小缺陷修正及对应局部测试，本卡记录 docs/ai-itrade/execution/b42/trade-result.md。不写宿主、module、公共路由、registry、schema/迁移、锁文件、配置、数据库、依赖文件、其他区域。新依赖无需引入。不要触碰 RAG 和 PDF 独立导航；总控处理。

已知源码：reports-state.ts save() 只读取分析第一页，find succeeded 后 detail，对 analysis.source.draft 与 versions.draft 用 JSON.stringify 比较；load() 默认最新源版本，未接续用户正在查看的分析。须定向确认并修复根因：键序差异不能判成源不同；真正正文变化和跨企业/文档必须拒绝，不得静默借用历史源分析。完整考虑前20条不含有效结果、run成功但suggestion无效/缺失、原请求等待/失败与新付费请求的区别，不能无止境分页。

真实用户文档 8e25f848-c737-4883-95fa-a3727ca9bced 当前 revision1；分析02c427c5-784d-49dd-b62c-b0920a16a9db 已 succeeded、suggestion存在、reviewRevision1。原失败记录保留。你不得访问数据库或调用模型/改此文档；总控真实验收。优先使用结构等价比较的已存业务 helper，不新增第二套 owner。

UI：明确步骤当前位置和下一步；分析/风险用结果为主，复用原同一分析；报告页集中当前有效成果、保存报告与下载 Word，版本/历史/技术追溯折叠。保留真实权限、dirty 防护、同源版本/引文、不可变快照和原人工更正流程，不以跳过权限/假结果/自动新收费来简化。正常用户无需看到 Run/Trace/绑定/模型诊断。不要顺带重写所有文件。

验证：有意义的定向测试覆盖根因、真实源变化拒绝、分页找到有效结果、失败/待处理状态、会话迟到保护及主操作。独立依赖冻结安装，不共享 node_modules，不复制环境或凭据。目标测试/局部类型及 lint 可用范围通过；不重型 build，不数据库节点，不网络模型。记录失败和限制。

交回：一次候选本地提交，标题逐字 `IT-B42 贸易文档分析报告衔接与操作简化`，不 push；给总控 commit SHA、具体diff、验证命令/结果、未完事项，明确 STOP、git status 干净。达到4h停止拆分，不能伪报通过。用 worker_done 汇报，等待总控反馈；如需扩写边界先 ask。总控在明确STOP后精确集成并正式验证。
