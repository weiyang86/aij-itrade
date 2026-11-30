# IT-B14-M 共享装配与串行集成验收

Task task_e54a24dea695 / Linear865-239，总控独占dev。**当前是A/C宿主候选检查点，B14尚未收口**。B13 OWNER_CHECK_PENDING保持，不push/部署/续批。原完整父卡未关闭。

## A/C 已实测范围（16:14）

A：新URL `/ai-itrade/shared-knowledge-questions`，原运营身份从已批准准确共享来源真实执行两个原AIJ模型Run；原问题/答案/引用/七天保留期仍唯一owner。来源V1真实回答→私有V2不覆盖→撤回后答案/原文/导出及原应用入口拒绝；V2拒答不发模型→V3替换后旧拒答拒绝；V3真实答复保留用于页面、历史和重登重读。完整API拒绝匿名、跨企业/跨用户、伪造归属、缺AI execute、查询撤权。原Workspace通用接口按真实header访问不能旁路。

原真实Run：`80e52928-d195-4588-b449-4cbba69f3922`/Trace`9c3fd0b3-e6c3-4f62-b010-b4f32156ae2a`；`8f15f224-11f6-4ddb-8b15-bdf577fb1080`/Trace`90a6e56a-aa1d-47eb-ba63-2ad659c7af38`。本批新增2请求，内部计提0.001988元；累计38/44槽、0.110944元含预留、0.028384元未结预留不清；供应商金额未报告，不能把内部计提当账单。后续PDF至多必要一次，仍按B14/累计预算保护。

C：URL `/ai-itrade/trade-collaboration`，49真实请求PASS。明确assign+operate+父范围的维护者→原成员候选→分派→普通成员读取/保存人工新版本/报告/重登→撤销后的文档/版本/识别/分析/报告/保存/导出拒绝；原CAS409、重复幂等、同目标并发唯一行、精确CID审计失败回滚均通过。分派不赠导出；有企业文档查看和导出权的运营成员也不能借上传者读取个人FileAsset，原文件owner下载字节一致。

共同安全补充31真实请求PASS：原成员disabled_at、查询撤权、来源停用/删除拒绝；只补偿精确测试前状态。账号停用后旧会话401，重新启用旧会话仍401，原密码新登录后已授权资料/文档恢复。原source API状态变更产生私有新版本，不误伤仍有效的批准V3。

证明：忽略`B14-{shared,trade-collaboration,security}-http.json`，模型accounting；原生交互与两宽截图继续记录，未完成前不冒称模块Done。

保留测试工具失败：旧通用接口请求最初漏`x-aij-workspace-id`得到400，按原合同修正header后404；恢复脚本首次用node-postgres本地时区解释无时区timestamp构造CAS token而409，改用原API序列化updatedAt继续。复用原已计费Run，未清历史或重跑前序供应商请求。所有失败日志保留，不降低拒绝预期。正式M1曾出现注册/Writer声明/类型错误，详M1记录，修正后正式PASS。

## 并行与下一步

A/C已STOP/exited/released，D工具c92723c→f95449b接收；D另只读复核cb0284a未发现确认缺陷，Task task_cdee52628f5c / Dispatch ctx_c9b85aa7389b明确STOP并释放，未读env/DB或执行HTTP，不代签负责人验收。

B已从cb0284a启动Task task_ad086c75fa1f / ctx_14be2b9af62e，注册`ITRADE-B14-PDF-KNOWLEDGE`，仅pdf-knowledge API/UI和候选。原owner typed合同已收，真实PDF parser/资源边界及Controller样本在独立树，尚待STOP接收、审阅迁移、root唯一文件/知识桥接、正式IT-008-J和真实HTTP/页面。D PDF合同NOT_RUN保持，工具不算业务模块。

A/C菜单只在三份真实HTTP证明PASS后，通过受目标保护b14-rollout定向打开test开关；后端当前权限决定入口，未向普通角色增权。贸易assign只给指定合成维护者本企业，b14-resources重复apply零新增、不修复历史撤权。原db/user/容器/卷每次写前保护。

当前正式IT-004-N仅覆盖当前A/C公共宿主候选的完整API/Web类型、定向lint及已有真实证据只读回验，不代表PDF、原生页面或最终环境验收。B接收后扩充适用门禁，最后从干净已提交HEAD启动/ready/原生1440与390、完整证据及Linear回写后才能收口。父卡、负责人状态和未接向量/OCR/短信保持。
# 17:11 三模块已接线检查点（批次仍执行）

A共享来源问答、B文字PDF、C贸易分派均有实际成功、持久重读、拒绝与原审计证据；A/C先前同干净SHA两宽截图已验收。B原生页面完成真实原文件上传、解析保存、原文查看、Enter/Escape焦点恢复与刷新；损坏PDF通过实际filter/header/SDK显示具体原因并保留输入。正式B IT-008-J/run-9oPdCT、D IT-004-O/run-DMCv59、M1 IT-008-H/run-PZYMg8及三模块总控IT-004-N/run-mA5pAp PASS，完整Web/API/test类型与定向lint通过。

原生PDF修复与模块记录3ef5e0d，公共owner323340e，D实际绑定a44d352；P2分页修复和公共宿主在本次精确M提交。真实HTTP：PDF核心50、安全17、实际client分页与原文件DELETE并发12；PDF真实模型1次，原Run d7f4d821-6714-4a3c-9b68-b095085dafbc，重登及第1/2页引用成立。D独立63项HTTP执行器仍NOT_RUN，工具数量不加入真实成功数量。

先前Node SDK错误丢失的缺口已在原安全header/有界SDK补齐，真实损坏文件页面确认原因。单连接池审计P2024及同范围分页竞态均已修复；不清限流、不扩池、不增权或改断言。全部失败证据保留。

下一步从本次干净提交HEAD重启、ready及真实页面就绪后补B1440/390目视截图；然后按剩余预算决定明确授权的贸易版本对比/恢复独立片段。集成Task task_e54a24dea695仍为批次总控活动任务，最终服务/同SHA截图与Linear实证回写未封口，不能将检查点冒充最终批次完成。
# B14 最终封口索引

四项独立范围共享问答/PDF/贸易协作/人工版本比较已通过相应门禁与真实接口/原生交互；最终干净HEAD、实际运行、同SHA10张目视截图及Linear回读由忽略`.artifacts/itrade-test/B14-final.json` PASS封口，出口OWNER_CHECK_PENDING。后续历史检查点保留，不将当时待办误作最终未测。B13负责人接收未反填。

E候选2e877268→ada19ab，root宿主/原子恢复保护4e6a249；正式IT-022-E/run-zkZBzj PASS（14+19目标、strict、lint），总控四模块IT-004-N/run-ZFrBWb PASS（完整Web/API/test类型、四模块真实HTTP/原生证据与lint）。E原API26、原生V4重登与报告下载、读回/普通用户分派恢复V5/撤销20请求通过，全部旧版本及旧V2报告字节保持，409与拒绝真实成立。B14-regression-http.json聚焦28请求PASS，原能力查询/范围/台账SQL复算与原模型记录不退回，无新推理。

模型本批3请求，输入862/输出191，计提新增0.003252元；累计39/44及0.112208元含预留，历史unknown/未结0.028384元保留，供应商账单未报告。Run/Trace分别80e52928-d195-4588-b449-4cbba69f3922/9c3fd0b3-e6c3-4f62-b010-b4f32156ae2a，8f15f224-11f6-4ddb-8b15-bdf577fb1080/90a6e56a-aa1d-47eb-ba63-2ad659c7af38，d7f4d821-6714-4a3c-9b68-b095085dafbc/9feff1b6-855a-4d49-bebd-e0d81b83b469。无新的模型/文件/审计真值。

所有B14 Worker均明确STOP/exited；E精确Orca release，初始不支持模型的两个退出资源也已release。D旧资源ownership_transferred保留回执，历史B3未知存活未接管。无push/部署/原Foundation写入；原test服务保留。详BATCH-20261130-B14.md的操作、提交、未测/缺口与服务停止方法。只对应独立卡Done，父卡和负责人验收不代签；没有扩展下一批。
