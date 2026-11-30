# B14 最小合同 S1/T1（15:28冻结）

来源2ed4d8a，B13 CODE_VERIFIED task_0a043fc1c4bf；开工15:13:16/截止21:13:16 CST。原身份、企业映射、RBAC、FileAsset、知识/问题/Run/Trace/审计owner不复制。原envelope、private/no-store、CID；ID保持原cuid/UUID；拒绝401、403或原防枚举404，版本冲突409。Worker独立目录，root公共接线。

## A S1

Base `/client/plugins/ai-itrade/shared-knowledge-questions`。GET sources、GET questions列表均`enterpriseId/page/pageSize`并返回`{items,total,page,pageSize}`，默认20/最大100；POST questions只收`enterpriseId/publicationId/question/idempotencyKey`；GET questions/:id、/source、/export均enterpriseId。question NFKC/trim后1～500字符，key沿原128界限；下载JSON format `ai-itrade-shared-knowledge-question/v1`。Controller/DTO投影的真实样本须供客户端合同检查，不用前端自造数组。

真实问题/答案/引用和7天保留期仅原知识owner。持久上下文绑定准确publication/source revision/digest及原Run/Prompt；业务关联只引用。原owner可信context回调在当前真实成员下按发布状态与原不可变版本读取；无可信共享授权的旧通用路由不得旁路。私有新草稿不影响仍有效发布；撤回、替换、源停用删除、成员失效/撤权后准入、提交、历史、引用、下载均拒绝。query不附赠模型execute/read、operate或export；问答默认本人，不共享答案范围。

模型等待事务外：准入→原执行→提交前复检，实际消耗未提交仍保留原成本/unknown。幂等与409、失败输入保留、身份切换清空、迟到响应/旧下载保护。Worker定义typed owner port，root实现真实原owner桥接；缺owner503不冒称可用。

## C T1

Base `/client/plugins/ai-itrade/trade-documents/:recordId/collaboration`。GET snapshot、GET /members；PUT /members/:memberId、DELETE同URL/body `{enterpriseId,expectedRevision}`。snapshot `{recordId,enterpriseId,revision,document:{title,revision},changed,assignees:[{memberId,displayName,available,createdAt}]}`；候选`{recordId,enterpriseId,members:[{memberId,displayName}]}`不包分页。assignment revision原全行hash，与文档revision分开。

原Gate事件trade-document.collaboration-read/members/assign/revoke。读取view，写入operate+明确`plugin.ai-itrade.trade-document.assign`+父记录范围；角色名不替代授权。候选当前项目/企业可信Workspace有效同home成员，原验证/停用/成员合同保持。普通用户拒自授权转授；分派不附赠operate/export/file/审核等权限。原ai_itrade_scoped_record/record_assignment唯一真值，不新增分派表。

父文档分派影响人工复核、识别、分析、报告原范围，逐请求重检；FileAsset资格额外独立验证，不借上传者身份/公开URL。撤销后旧页面保存/报告/导出拒绝。原Gate事务/锁/审计，幂等、CAS/并发及失败回滚。Worker独立目录，root原owner/Gate/权限/宿主接收。

## B/D与验证

B解析合同待席位后15分钟内按原owner冻结，真实PDF≤原更低限制且硬≤5MB/20页/5万字符，实际页码与UTF-16位置；扫描/加密/损坏/超时/超限明确拒绝，不OCR冒称。原文件与知识唯一owner，依赖root审查官方版本/许可证后串行接收。

D消费实际服务端DTO/序列化样本，覆盖非空/空/分页/详情/错误/下载，先HTTP成功再独立验证页面成功。仅工具非模块。最终共同门禁真实持久化/刷新/重登、跨企业跨用户/撤权停用、审计/CID/事务、1440/390目视、键盘与状态，不复跑无关付费历史套件。原父卡和负责人待接收保留。

## B1 实际接收与公共接线合同

B候选e2c2691、解析进程必要修复ac7fe1a（均明确STOP）；原FileAsset项目代码`ai-itrade`与业务ProjectProfile UUID分别验证，不能互换。`/client/plugins/ai-itrade/pdf-knowledge/imports` GET返回`items/total/page/pageSize`，POST仅enterpriseId/fileAssetId/documentCode/title/idempotencyKey；GET `/:id`、`/:id/source`同enterpriseId。导入记录含原文件校验值、知识ID/准确revision、解析器版本、页数、UTF-16区间及操作者时间，不复制正文或字节。source从原知识不可变版本读取。

原Gate的pdf-list/read/source需view+原knowledge.manage，pdf-import需operate+manage；始终本人原文件资格，不增加共享文件权限。准入事务读取原文件→事务外真实PDF.js→提交事务重新验证同一会话、企业、成员、文件/checksum→原知识importExtractedFile+版本+关联元数据+原审计同事务。原文件审计实现使用当前事务，避免隔离运行时单连接池内再取连接；失败事务由原Gate留下拒绝审计。元数据append-only，key同scope唯一并绑定文件、checksum、编号和标题；重放也重检当前文件和原知识资格。

PDF.js6.5.438硬限5MB/20页/50000 UTF-16字符/原知识64KiB UTF-8，10秒子进程截止、最多2并发；SIGKILL请求不视为退出，close或确证spawn失败前继续占槽。仅文字提取，不OCR。安全错误码由原filter白名单写入`X-AIJ-Error-Code`并CORS暴露，原SDK只保留有界机器码，不展示错误正文或配置值。
