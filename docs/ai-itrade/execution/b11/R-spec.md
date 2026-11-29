IT-B11-R 企业资料与来源问答真实验收工具

Run run_ea85fb033593，唯一Writer R，来源8c81cf643ed33739a21aee02ac80a7aa44cabbf3，代码前置task_b4eeecab5888。B11第12个且最后一个实现片段，目标60分钟最长90分钟，硬截止2026-11-30 06:00。只写新的 scripts/ai-itrade/b11-knowledge-acceptance/** 与docs/ai-itrade/execution/b11/R-candidate.md。禁止产品/公共harness/registry/schema/env/正式状态、DB、真实HTTP、私有配置、凭据、模型和浏览器。不得运行有效--execute；root统一执行。只读准备独立验证工具，不冒充真实模块通过。

定向只读已经明确STOP的D1工作区 /Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-ENTERPRISE-KNOWLEDGE 的 enterprise-knowledge API/UI、D-candidate；D2工作区 /Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-KNOWLEDGE-OWNER 的 apps/api/src/plugins/aij-ai/knowledge-application/** 及D2-candidate；E正在独立 enterprise-knowledge-runtime目录实现，不可修改，prompt/types/controller合同已冻结可只读。主仓b11/CONTRACT.md,D2-spec,E-spec和原b9-test-http工具可读。不要读取任何实际.local-data/.env/.artifacts私有引用内容。main(['--execute'])明确授权才动态加载原createB9TestHttp/原withTestDatabase，纯导入及错误参数无副作用。复用原账号会话缓存、CID、Origin、目标保护、原模型计数，不另造登录/权限/成本。

原D1 base /client/plugins/ai-itrade/enterprise-knowledge，documents CRUD/import/source，POST query，questions POST/GET/list/citations；E新增POST questions/:id/refresh body{enterpriseId}。root稍后补documents/:id/versions和versions/:revision原owner历史路由；工具先检测/明确列未接项，不能把无接口写成通过。D2为原AiKnowledgeDocument/Question owner私有应用分区：applicationCode=ai-itrade，enterpriseId+workspace+author均必须一致，admin也不天然读他人私有文档。原generic /client/ai/knowledge 路由必须不能读/搜/改这些私有应用行。确切路由从原Controller核验，不猜。

交付分开的main --execute与可选 --questions（root明确带此标志才发送真实问答，默认0付费请求）。实际工具限最多3个真实问题，三类明确合成文本：贸易合规、海外市场、贸易经营。不要宣称最新法规、真行情、向量/OCR、行业数据库或10GB导入通过。沿用原词项检索，支持TXT/MD/CSV按原parser，文本粘贴不是PDF。用不同合成账号/企业验证私有权限，账号0 Aadmin、1 Aoperator、2 Auser(query但无manage)、4 Boperator；原fixture来源b9-test-http。合成资料管理尽量由1 Aoperator创建，0不能自动读其私有资料。

真实执行计划：创建/导入→列表/原文→保存更新expectedRevision→历史与旧原文重读→非空检索含真实原文位置/空检索；非法/伪造enterprise及当前原owner权限拒绝，匿名401、跨用户/企业403或防枚举404。若测试删除/撤权后历史失效，只改本次新建合成文档的status inactive，或精确撤销本次新建临时授权再补偿；绝不能删除/重置原资料、恢复既有停用或改原授权兜底。版本冲突409、状态/错误和CID/audit。

--questions只在root原AiCenter/Agent/预算已配置就绪才执行。先用原计数读剩余额度，不变更32累计及1CNY硬上限、不清unknown。三主题各一次稳定idempotencyKey，空检索问题应0模型请求；submit可能返回queued，GET历史不得创建Run，显式refresh按原同一个Run推进，必须有界等待，不忙循环HTTP，不能用重发POST产生多次收费。已成功Run复用做引用/历史/重读/引用位置校验；真实Run/Trace/job、原Question、应用上下文来源版本一致。源资料本次更新/停用后旧问题和全部引用拒绝，不能只查点击的一个来源。历史保留期7天，过期测试只用本次新问题的原授权清理合同或列NOT_RUN，不能改旧生产/真实数据。真实退出重登由root安排次数，工具复用有效会话，不清登录限流。

只输出脱敏忽略 .artifacts/itrade-test/B11-knowledge-acceptance.json及问题/来源ID，正文/模型输出只在忽略证据需最小范围，禁止Token/Cookie/邮件/完整请求头。分开CRUD已通过、问答NOT_RUN、未接API、模拟故障和真实供应商结果；部分失败/补偿失败不能overallPASS。429立即停，不清桶撞限。工具不得另建模型ledger或放宽预期。所有实际DML及必要补偿只原withTestDatabase同一checked callback/同一connection，真实执行root独占。

必要纯导入/执行边界/请求数上限等工具目标检查和定向lint；不要重复镜像产品实现。SHA/精确diff/目标结果/未测项/明确STOP，本地提交逐字本任务标题，不push。root完成正式verify:task及真实HTTP/页面后才判断模块Done；任何合同疑问Orca ask，不让工具猜测接口并误判通过。

Placement: this machine (local), the user named it.
