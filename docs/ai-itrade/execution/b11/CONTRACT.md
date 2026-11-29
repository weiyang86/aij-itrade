# B11 最小合同 C1

开工2026-11-29 20:01:26 Asia/Shanghai，硬截止2026-11-30 06:00。Run run_ea85fb033593；来源29f5c7576ac38a953eef5c35276038c0809deeac，代码前置task_448734872ff0 CODE_VERIFIED，负责人接收保留。≤12实现片段/28有效工程小时，≥8小时用于总控集成验证。254/256两空位先A/D，B/C候补。原B3两个unverifiable不接管。

## 公共边界

root唯一dev Writer，Linear865-212。公共Gate/认证/Workspace权限、路由/菜单、schema/migration、registry、锁、环境、DB、模型和宿主由root处理。Worker只允许派工新目录/自身交接，不改正式队列或共享文件。独立node_modules，不读私有配置/真实DB、不真实模型请求、不push/部署、不改Foundation。Node24/pnpm10.0.0/现有Next。每卡目标/局部strict/lint/候选SHA/精确diff/未测/明确STOP；总控随后正式verify:task和真实成功拒绝验证。原父卡依赖不改。

## A 营销审核

原campaign仍是草稿owner，已有ai_itrade_campaign及不可变campaign_version和来源MarketingResultVersion。新增专用业务审核申请/决策属于campaign，不建通用Approval引擎。**不修改原campaign.status='draft'合同**；审核独立绑定campaignId/revision/sourceTaskRevision/resultRevision/安全模板快照hash，当前版本变化使旧批准不能用于新发布；旧决定不可改写。发布另由B维护关联及状态。

复用ITRADE_BUSINESS_ACCESS token和原BusinessScope/tx。A在本目录声明结构兼容的port，固定事件 marketing-task.campaign-review-submit/list/read/decide；单项选择enterpriseId+campaignId，collection list只enterpriseId。root扩展原Gate固定词汇和父记录解析。submit/decide为operate，list/read为view；**decide另AND原Workspace RBAC plugin.ai-itrade.campaign.review**，root在同事务授权前后检查。普通operate不产生review。目录只返回当前原父记录可见范围；审核者须本来有父记录范围，不能因review得到全企业。创建者/提交者同ClientMember空间均禁止自批。原Gate原AuditLog同事务写入，审计失败回滚。

API建议基址/client/ai-itrade/campaign-reviews：POST提交{enterpriseId,campaignId,expectedRevision,idempotencyKey}；GET列表{enterpriseId,page,pageSize}；GET/:id详情（明确campaignId或服务器解析）；POST/:id/decision{enterpriseId,campaignId,expectedRevision,expectedDecisionRevision,decision:'approved'|'returned',reason,idempotencyKey}。最终固定DTO由A随候选交回供root/B精确接线，不从HTTP信任actor/reviewer/owner/权限。source revision变更409；决策CAS/并发/重复键/失败保留输入。建议SQL单独存于本目录，root审查后执行。

A UI受控props：enterprise{id,name,synthetic}、sessionKey、permissions{view,operate,review}、api；仅客户端真实企业审核切片，不冒充Admin SysUser审核。新目录campaign-review，host由root接。

## D 企业资料

原AiKnowledgeService/原AiKnowledgeDocument/Question/Job/Run/引用继续唯一owner。企业->Workspace从原可信映射读取，兼具BusinessAccess和原knowledge.manage/query。原owner共享/私有策略必须源码确认；没有可信企业共享合同先本人。关系/版本metadata可提最小SQL建议，但不另存知识/文件/运行真值。原文更新用原expectedUpdatedAt冲突规则；历史若原owner缺失，提精确最小owner补丁而不伪称已有。

先装配资料导入/列表/原文/版本/词项检索/引用，再接原模型问答/本人历史（原7天保留期保留）。三主题合成小CSV/文本样例，按原解析支持格式；不冒充PDF/OCR/向量。管理与问答入口复用原UI/API合同，业务fence/适配为独立目录；原owner确需事务内授权/来源重检/历史列表扩展，提交明确OWNER-PATCH建议由root实施。不能把前后HTTP检查当作提交时原子授权。

D声明结构化知识owner port由root接到原AiKnowledgeService，不能自己调用模型；模型等待在原Job中，原owner提交前必须重验会话/成员/企业/当前来源。原引用重读验证当前来源及版本；删除/停用/撤权不得读回旧答案来源。D先冻结精确port，出现影响root的合同问题立即Orca ask。

## B/C 预留

B publication绑定A批准的准确campaign revision，公开只安全模板字段/合成标记，draft/returned/withdrawn/过期批准拒绝。来源current revision不等则拒绝发布及留资。C从有效publication解析企业，不接HTTP企业自报；原限流、幂等、原审计、CSV公式安全、内部本人/分派和导出权限。B/C独立目录，不改A/原campaign文件。A/D候选STOP后补位，不提前开放发布。

## 运行与验收

已读DB check：55440/ai_itrade_test，user/sessionUser ai_itrade_test，server5432/PG16.14；每次写前仍重新检查容器与卷。API /api/ready 200。test-host只有start/serve/stop，无status；status失败仅记环境探测，不当功能失败。私有配置仅root定向读取。

原累计模型24/32为参考；root实读后本批新增≤8（含retry），累计≤32/硬1元，不清历史或unknown。模型字段2000字符上限及原脱敏沿用B10经验。1440/390原生实开/键盘/空加载失败只读/旧身份迟到与下载fence。03:30冻结扩展，04:30仅必要修复，05:20STOP，05:40干净已提交HEAD重启，06:00 OWNER_CHECK_PENDING。
