IT-B8-G 贸易识别真实HTTP验收工具

唯一Writer G，Linear865-192，Run run_ea85fb033593，起点8ff93eb480c20c3dd3e8660f93968e923bf4ee8b，B8截止2026-11-29 06:00；60–90分钟/最长2h。本片只交真实验收工具，Worker不执行任何DB/HTTP/付费模型、不读.env/私有配置或凭据。允许scripts/verification/itrade/b8-trade-recognition/新目录和docs/ai-itrade/execution/b8/G-candidate.md；其他路径禁止，root负责正式registry、DB目标及运行。

请定向只读候选：/Users/lei/orca/workspaces/aij-itrade/ITRADE-B8-TRADE-RECOGNITION/apps/api/src/plugins/ai-itrade/trade-recognition/README.md及service/controller/DTO/schema-proposal（已024b508fdc2b058fa3bd69e989f2ea3752ff269d，A明确STOP）。root正在接收，不改这些文件。可读本仓既有scripts/verification/itrade/marketing-generation-http.mjs、trade-reports-http.mjs、enterprise-fixtures/test-seed/test-database/test-config等代码（先rg --files定位，不猜路径），不读取它们运行时的私有文件。脚本将来由root在业务仓执行，可正常导入其接口，但Worker不能执行读取私有配置的模块顶层代码。

交可运行main.mjs --execute [--live-models]。所有真实写入/请求操作由withTestDatabase逐次验证55440/ai_itrade_test身份/容器/卷，复用loadTestState与readSyntheticCredentials、实际enterprise fixture的member/workspace ID，不误用membership ID。默认模式仅复用已有成功识别与报告证据/只读或幂等行为；第一次发起模型必须root显式--live-models，最多3个新原Run（合同/单据packing-list/发票各1），含所有重试。后续正式门禁重跑复用持久化参考文件和原idempotency键，不重复收费、不清原Run/预算/限流。

输出仅安全状态/测试名/CID/记录或Run/Trace ID/计数；禁止原始Cookie、Token、密码、完整headers、邮件原文、密钥/原错误堆栈。测试只合成文本。证据.artifacts/itrade-test/B8-trade-recognition-http.json，私有会话若需复用只能忽略本机文件chmod600，不进报告/Linear。若未就绪/额度不足，失败命令与安全结果交回，不偷偷Mock。

主线：三类小文本创建原trade-document（已有API），POST /trade-documents/:id/recognitions{enterpriseId,expectedRevision,idempotencyKey}，原Run queued/running通过POST :recognitionId/refresh{enterpriseId}读取/绑定，真正succeeded且parsed suggestion/sourceIsCurrent后核对精确quote/UTF-16位置、原sourceRevision/Agent/Prompt/Trace；同key幂等，不同源版本重用key409。不要在轮询中另建新key或自动新paid请求。新review POST {enterpriseId,expectedRevision,review:{documentType,summary,fields:[{id,label,value}]}}，由原owner追加文档版本；人工summary与modelsummary分开保存；刷新/列表/详情/原document versions重读。

注意A模型输出occurrence是一基，summary非空<=2000、1–16fields、匹配已保存documentType、exact quotes，root桥接本片文本上限将限制6000字符以匹配8192 context，不把100k源字数直接送供应商。新AI复核报告来源格式由root后续原Report owner最小适配，当前可暂将报告链置单独验收步骤/NOT_RUN，10分钟内回报所需合同，不靠硬编码旧人工“未进行AI识别”标题判成功。

拒绝矩阵优先不触发模型：匿名401、他企业/他用户/无分派记录403/404、伪造enterprise/source/Run/Prompt/无效源版本/未知DTO键、Origin、409、普通用户本人及明确Assignment（基于已创建原记录/原fixture，不能伪造FK）、执行grant撤销403且原Run数不变、失效成员/停用/旧session拒绝；目标数据均只本项目合成账号，SQL故障或grant临时变更需finally精确还原最初状态（不恢复原本停用项），撤销旧会话不可复活。审计CID对应唯一原业务动作，审计失败不得写建议/人工版本/报告或发数据。PG查询依据原实际表，不创建第二套身份/权限/运行账本。

不要把限流/供应商超时等模拟目标当真实故障注入；工具本地仅node --check、定向lint、安全纯函数目标，禁止调用main的--execute。合成账号登录次数预算化、复用当前有效会话，遇429等待原规则不清桶不降门禁。root真实运行以后才187 Done；本工具卡只按工具实现范围候选。

交SHA/精确diff/本地检查/未执行的真实步骤/明确STOP，正式标题本地提交无push；不并发写registry/共享脚本。不要空等root运行，脚本可按上述冻结API完成。

Placement: this machine (local), the user named it.
