# B19 恢复后最小合同 C1

开工2026-12-01 15:46:07 CST，硬截止21:46:07不顺延。19:58原卷恢复，基线仍a05226ec61df6af56022a08a4881e4d2081acd2a。存储中断后已过T+4，不启动知识索引/营销方案大实现；只尝试30分钟导入修正候选与定向工具，不能完整验收则保留未完成。

## 唯一业务切片：原失败行修正

- 865-267 D：新`apps/api/src/plugins/ai-itrade/catalog-corrections/`及`apps/web/app/ai-itrade/_components/catalog-corrections/`；不改任何原文件。865-269 Q：仅` scripts/ai-itrade/b19-correction-*`工具。865-268 root：原owner/事务/宿主/迁移/正式门禁与最终验收。
- 原失败行只存inputDigest、行号、错误，没有原输入正文。界面明确需重新填写，不虚构原值。原batch/row及原计数永不修改，修正尝试单列。
- 仅当前本人导入的invalid行，原企业Gate及knowledge.manage有效；POST还须business operate。沿原`enterprise-knowledge.read/import`事件，不新增授权真值。原IndustryCatalogOwner、SqlIndustryCatalogRepository为原资料/行/锁owner；新表只存不可变尝试关联，不复制正文。
- 基础路径`/client/plugins/ai-itrade/catalog-corrections/rows/:rowId`。GET query `{enterpriseId}`；POST body `{enterpriseId,idempotencyKey,expectedAttempt,documentCode,title,content}`。禁止其他字段。expectedAttempt是已有尝试数量，0起；每行最多3次。key规则沿原catalog，UTF8/归一化/编号标题正文上限沿原实现。
- GET生产DTO：`{row:{rowId,batchId,rowNumber,inputDigest,originalStatus:'invalid',errorCode:'INVALID_DOCUMENT_FIELDS'},originalInputAvailable:false,maxAttempts:3,resolved:boolean,attempts:CorrectionAttempt[]}`。attempt为`{id,attemptNumber,inputDigest,status:'imported'|'duplicate'|'failed',documentId:string|null,revision:number|null,checksum:string|null,errorCode:string|null,createdAt:ISO}`。无secret/idempotencyKey/作者范围列。POST同DTO另加`idempotentReplay:boolean`。数组有界至3，不伪造全局统计/分页。
- 原repository.lock先串行化本人导入/修正，再查本人原row、key与expectedAttempt。相同key同原始输入可重放，相同key不同输入409；成功后新key409，不覆盖成功行。先查幂等再resolved/CAS。文档去重/创建和准确版本校验复用原owner，不能借作者身份或恢复停用记录。
- DTO传输非法400；字段业务校验失败可保存failed尝试且不创建资料；原owner/审计/基础设施异常原事务整体回滚，不伪称已记录失败。尝试、原owner写入及原审计在原Gate同一tx内。无嵌套事务、模型、DB写入或凭据进入Worker。
- 成功引用原文档/准确版本；GET/重放/来源读取都重新验证当前原权限及源资料状态，删除/撤权后不得泄漏原资料。源正文通过原owner读取，不存在新正文表。原错误inputDigest/行状态及批次数量保持不变。
- 成功来源GET `/rows/:rowId/attempts/:attemptId/source?enterpriseId=`返回沿原CatalogSource形状，加attemptId；按同一原owner资格准确读版本。
- 原industry-catalog面板的invalid行按钮和宿主装配root做。受控CorrectionPanel接收现有sessionKey/enterprise/permissions/api，外部传rowId；身份/企业变化重建清空，原SideEffectFence/AbortSignal，迟到不得回填；失败保留输入，明确确认后POST，不能自动重试写。
- 原统一envelope、CID、401/403/404/409保持。生产序列化器样本必须被客户端解码目标测试消费。Worker不得以Mock测试冒充真实HTTP。

## 时间与证据

D约20:35前候选STOP；Q约20:25前STOP。root先恢复安全服务和审查唯一最小尝试表。21:16起仅修复/回归/截图记录，21:31前全部STOP，21:41前干净HEAD启动，21:46:07收口。原B18负责人接收及父卡blockedBy保持。本批新增模型调用0。
