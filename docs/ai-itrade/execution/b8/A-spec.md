IT-B8-A 贸易文本识别与人工更正版本闭环

你是唯一Writer A，Linear865-187，Run run_ea85fb033593。起始必须为业务dev 8ff93eb480c20c3dd3e8660f93968e923bf4ee8b，独立注册worktree。B8北京时间2026-11-28 20:16:28开工，2026-11-29 06:00硬截止。目标60–90分钟、最长2有效工程小时；先在10分钟内通过orchestration send交回最小合同/SQL建议，候选完成交SHA、精确diff、目标测试/局部strict/lint、未测/阻塞和明确STOP。候选不是总控集成或真实模型成功。

允许写：apps/api/src/plugins/ai-itrade/trade-recognition/（新目录）；apps/web/app/ai-itrade/_components/trade-workbench/下新recognition-*文件及为接入所需的trade-documents-panel.tsx、documents-types.ts（先核对现有名称）；docs/ai-itrade/execution/b8/A-candidate.md。SQL建议放新目录README/独立建议文件。禁止修改schema/迁移/registry/锁文件/公共路由/module/Guard/模型owner/环境；禁止数据库或真实HTTP/模型请求，禁止其他目录。root负责共享装配、schema迁移、模型桥接、正式verify:task和真实运行验收。不可读/复制.env.local或私有test配置，不共享node_modules/上传目录，不push。

固定复用：原BusinessAccess原会话/企业/ScopeRecord/本人或Assignment范围；原TradeDocuments和trade_version、TradeReports、FileAsset、AuditLog。参考同目录兄弟marketing-generation的短准入→模型→短结果提交模式，model-execution为原AiCenter owner的桥接，不要另建执行/队列/账本。

冻结模型port：注入ITRADE_TRADE_MODEL，submit(context,{idempotencyKey,input:{documentType,text}})、read(context,runId)。context={projectId,workspaceId,memberId,correlationId?}来自原BusinessScope；documentType仅contract/invoice/packing-list（UI单据映射packing-list），text取当前服务端已保存源版本，不接受客户端原文。返回结构沿用MarketingModelResult的runId/status/text?/traceId?/modelCode?/providerCode?/usage?/errorCode?，promptVersion固定itrade-trade-recognition/v1。root实现port并配置固定Agent itrade-trade-recognition-v1；Worker不持有密钥或直连Provider。

输出为严格JSON：{documentType,summary,fields:[{id,label,value,quote,occurrence?}]}，拒绝未知键/不支持类型/畸形JSON/无原文证据/过长数量。quote必须在本次保存源text精确出现；服务器计算UTF-16 start/end，重复quote用明确occurrence定位，不能信任模型自报offset。建议summary<=2000字符、fields<=16，字段label/value/quote合理上限；不把Markdown代码块/额外解释默默当成功。模型建议与人工值、原文版本、Run/Trace/Prompt版本明确分开。

目标外部API前缀/api/client/plugins/ai-itrade/trade-documents/:id/recognitions，enterpriseId为原受校验选择；POST{enterpriseId,expectedRevision,idempotencyKey}从已保存源创建识别，GET列表/单条原运行状态，POST :recognitionId/review保存人工更正及原文档新版本。细节10分钟内回报后冻结，不自行扩大。普通用户仅本人/明确分派记录；每次读取/重试/结果保存/人工更正重验；账号或成员失效/跨企业拒绝、同Origin/CSRF复用现有规则、403/404/409解释清楚。

存储仅业务识别与原run/源版本关联、解析过的不可变建议/复核来源，不建立第二套运行状态真值。模型等待不进长DB事务/不持行锁。结果提交前及保存后原access重验；解析失败留原Run真实消耗但不假写成功。识别结果不能覆盖已保存新版本或同身份未保存草稿。expectedRevision不符409保留输入。识别采用要写回原文档版本，请优先提出复用原TradeDocuments的短事务写入port（scope.tx内原owner追加版本，review事务与识别关联/审计原子）；不要嵌套调用另起access事务造成锁等待，也不要复制第二套文档owner。如必须最小共享方法，交root建议，不越界写文件。

Web是现有受控真实文档面板新增独立识别Panel，保留原人工报告与历史不改写。展示分类/摘要/引用、真实运行状态、失败/受控重试、人工更正、保存新版本；缺模型权限/源text为空明确拒绝（文件未提取不能假OCR）。只接受宿主受控api/permissions/sessionKey，身份/企业变化清空并丢弃旧响应；同身份权限变化保留输入、无权动作禁用；401/403按原围栏处理，取消不伪造401。模型建议安全文本展示，不能注入HTML。保存通过原文档owner追加版本后可用原人工报告功能，必须明确人工复核与AI识别来源，两者不可混称风险报告。

Worker只跑目标API/Web测试、局部strict和定向lint，Node24/锁定pnpm，独立依赖可offline --frozen-lockfile/非共享安装；记录对测试替身的模拟范围，不声称DB/供应商/页面通过。不得重复重型构建或全套历史认证。交候选以正式标题本地提交，保留用户差异和原licenses。原Git AppleDouble索引警告不要删除对象修复。父145/147/130依赖不变，仅独立卡候选，不能自己Done。

验收目标：三类约定合成文本，严格解析/证据位置；真实源版本读取/幂等/409；原ScopeRecord/Assignment与匿名401/403/跨企业/用户/撤权/停用；模型准入/提交两次门禁、审计失败不输出；迟到模型不覆盖更正；源版本/识别/人工新版本/原报告重读与下载链。实际供应商与1440/390由root执行。

Placement: this machine (local), the user named it.
