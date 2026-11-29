IT-B9-E 双模块真实HTTP与拒绝验收工具
Linear 865-203；起点最新已验证业务dev424e898（实际完整SHA请自身核验），B9截止10:30，45分钟目标最长60分钟，第6实现片段，是root共享验收的必要拆分，不增加产品模块。原root owns all live checks/DB/config/model/dev。只允许 scripts/verification/itrade/b9-modules/ 新目录（main.mjs/contract tests/README）；不得改product/API/Web/registry/通用helpers/private配置，不执行DB/HTTP/真实模型或读取.env/忽略凭据。原源码/原验收脚本只读定向复用。Placement本地见末行。

你准备可由root在真实环境运行的 --execute 工具；import和node --test必须纯，不加载配置/DB/凭据。明确缺refs则INCOMPLETE，不能假通过。新增model request默认且本工具恒为0，不提供付费live参数。执行时动态import ../../../ai-itrade/b9-test-http.mjs 的 createB9TestHttp()（root文件当前未提交，但主工作区只读可看helper；你的新WT无该文件是预期，不要复制）。该helper提供：
{root,directory,owner,projectId,fixture,requests,invocation,login(index,force=false),client(index,name,path,expected,{method?,body?,headers?,bytes?}),admin(name,path,expected,opts),anonymous(name,path,expected,opts),sql(statement,parameters),actor(index)->{id,username},persist(name,data)}。
client/anonymous结果{data,response,correlationId}，bytes=true则buffer；每HTTP/SQL均经原55440目标保护，参数/responsebody不进artifact。登录原Cookie只在root忽略cache，最多6次，429立即停止不清桶。root可在必要时新增 helper setActorStatus(index,target,name) 通过原AdminAPI带复核密码、你不能读取密码也不直接改Member状态。

重点工具根运行合同：
1. 从ignored目录 B9-analysis-reference.json读取root已产生的真实来源，校验instanceId/projectId匹配owner；结构{instanceId,projectId,slots:[{type,recordId,enterpriseId,sourceRevision,member,idempotencyKey,analysisId,runId,traceId,reviewRevision,reportId}]}。固定3类contract/packing-list/invoice，member依次1/2/0（2企业/三角色既有真实合成账号）。root会先真实模型并保存人工版本/报告；你的工具重复使用，不POST新key。可POST同key重复并核对原Run/Reservation前后零增长；绑定变化/409、历史源/原quote、人工review版本1和2/CAS冲突、原Report v3保存同分析版本幂等、旧人工版本重读/授权取回、模型Run/Trace/CID原审计。
2. analyses路径和dto按已保存主工作区 docs/ai-itrade/execution/b9/CONTRACT.md。A实际types/service已集成主工作区424e898。原Report API扩展{enterpriseId,sourceRevision,analysisId,analysisRevision}，root接入v3，B纯projection白名单。原报告v1/v2不能改写。不要覆盖root引用的人工版本；如追加第2版，保证已保存第1版快照重读不变，记录工具添加版本ID。
3. overview路径GET /client/plugins/ai-itrade/business-overview?enterpriseId&days&asOf；details /:metricId同query加page/pageSize。读取 root只读C候选 /Users/lei/orca/workspaces/aij-itrade/ITRADE-B9-BUSINESS-OVERVIEW-API/apps/api/src/plugins/ai-itrade/business-overview，C已STOP候选a1eeff0e33e15abc2ac1c6531c43bd3eb5230617。按真实表SQL独立复算6指标+分页明细一致+去重+7/30/90窗口，普通user仅own/assigned。asOf固定UTC/from=to-days*24h，每请求当前权限；禁止把clientrole/enterprise当事实。
4. 成功/匿名401/无权403/伪造企业/跨企业与跨用户/失效成员/撤权后重验/账户停用旧会话（若helper提供原setActorStatus）/原审计CID与事务失败回滚。可参考B8 G/J的目标保护、membership/grant/assignment可恢复合成fixture及按唯一CID审计故障trigger模式，root运行时才允许有精确finally恢复的合成变更；不能覆盖其他数据、恢复停用授权或reset。temporaryObjects每项REMOVED，否则FAIL。
5. 优先交付不依赖变更fixture的成功/拒绝/统计复算核心；额外有破坏性fixture时用显式 --enable-fixture-mutations/--enable-audit-fault，默认省略必须明确NOT_RUN不能写完整PASS。借鉴B8工具的safeRow白名单，不输出任何正文、字段、邮件、Token、headers/SQL错误/密码；仅ID/状态/计数/短作者标签与CID。其他未具备项返回INCOMPLETE，不能跳过后报PASS。
6. root正式schema固定 names ai_itrade_trade_analysis / ai_itrade_trade_analysis_review（analysis_id,revision,content,confirmed_by,confirmed_at），原Report新增nullable analysis_id/analysis_revision；格式1/2保留原幂等，v3按record/source/analysis/review幂等。不要依赖未冻结的Prisma新增客户端，使用root helper sql静态语句+参数。
7. 目标测试检查CLI/import纯、输出白名单/metadata contracts、复算/分页去重/DTO，不写仅镜像实现的空测试。不安装共享依赖，不启动服务。完成精确diff/候选SHA/目标测试/定向lint/缺项和明确STOP。候选完成不代表真实用例通过。

Placement: this machine (local), the user named it.
