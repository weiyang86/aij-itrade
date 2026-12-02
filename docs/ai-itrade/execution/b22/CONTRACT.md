# B22 客户交付收口合同

实际开工2026-12-02 08:38:32 CST，本地工作上限6h至14:38:32；客户已明确同日18:00需服务器版，争取14:30冻结候选、15:00前交部署材料，留约3h给用户部署与验收。服务器/Compose/Postgres/域名HTTPS已准备，具体版本/架构及首次安装或升级尚待补充，不阻塞本地UI线。源码b864da488df9103c6d5baf00625db55fe1eeaded，工作区起点干净，B21 task_c489d2da80ec CODE_VERIFIED/OWNER_CHECK_PENDING保留。

本轮用户明确要求今天客户版本、功能流程与原版布局对齐，并确认现场新模型生成费用可用、由用户随后服务器部署。自主推进本地接线、验收及可复现部署材料；不push，不实际登录/写入服务器，不自动续批。默认最多4张实现卡/12有效工程小时：A营销、B贸易、C知识、M总控外壳/预算/部署准备/最终验收；3开发Writer，真实仅254/256两空席，先A/B，明确STOP释放后补C。若额外空席仅安排短只读审阅，不扩功能卡。Worker目标60–90min、最长120min；root最多6h+3Worker各最多2h上界12h。

冻结基线为docs/ai-itrade/baseline/AI-iTrade-Brain.html，Admin继续复用Foundation，不新造通用后台。统一目标：主要业务按步骤呈现，实际原文/结果突出；UUID、SHA、Run/Trace保留在可展开追溯区，不能删除权限错误/合成标签/必要来源信息。首次加载、空态、失败、只读、长ID、1440/390与键盘均覆盖。不是像素级全站重设计，不新增向量、图像、SMS或外部通信。

A只写marketing-workbench、marketing-plan、marketing-plan-generation业务UI与相关局部测试/CSS。B只写trade-workbench及trade-pdf-import业务UI与局部测试/CSS。C只写enterprise-knowledge、knowledge-index、indexed-knowledge-questions业务UI与局部测试/CSS。都不改API clients/DTO/server/state授权算法；非布局所需state变动先给root精确建议。公共business-workspace-host、shell/nav、原campaign桥接、模型预算、manifest/registry/lockfile由root M串行独占。

A新增可选renderPublicationStage(task: SavedMarketingTask): ReactNode给root注入真实原活动链，MarketingWorkbench新增publicationStage?:ReactNode。缺port时保留诚实不可用，不假发布。B保留原documents/recognition/analysis/reports合同，按TradeWorkbench step组织原面板，不复制owner；新增PDF入口用可选renderPdfImport或onOpenPdfImport，由root注入。C保持B21三个hash入口与按需挂载合同，不改检索方式/保留期/授权，折叠技术追溯信息但保留准确来源及版本可见。

模型：用户已明确费用授权；root选择保守新增最多20次、cap从实际占用48到68，原累计1元硬限保留，本轮验收最多4次，其余留现场演示。通过原预算受控入口操作，保留原历史/unknown/未结预留，不换账本或清计数。不新增其他收费渠道。Worker零请求、零凭据。客户服务器采用原owner独立环境配置，禁止复制本机测试库/密钥/合成身份授权去充正式初始化。

唯一可写DB仍127.0.0.1:55440/ai_itrade_test，通过本项目TEST_DATABASE_URL和原目标保护，每次SQL核验身份/容器/卷；本轮原则无schema。Foundation只读，独立依赖/上传/进程。服务4775/4776/4777保持。

候选返回即串行接收，真实API envelope不变，不把组件/截图当业务完成。完整客户范围验收后本地按正式名提交，干净HEAD启动、runtime.sourceSha一致、READY、同SHA截图目视、console及部署材料验证；未测服务器单列，不能冒称已上线。预留最后至少90min验收/构建/交付材料，T+4h冻结扩展。Linear新Issue已知免费额度阻塞不重复创建、不删旧卡或改父卡blockedBy，改用真实Orca及本地记录。
