# B48 业务迁移包合同

负责人要求制作本地业务迁移包，支持随 Git 交付工具、线上部署及数据测试，延续无人值守和正常 origin/dev 推送授权。基线 `ffc97a75efdccd526e65688daf4696d28895e66b`，原 dev 开账干净；Run `run_589b05caed99`，总控 terminal `term_723ff9e7-9d62-4565-80f1-5a2ec2a07801`。本批四卡上限12有效工程小时：C合同/加密2h，A授权导出3h，B导入恢复4h，M本地实包/CLI/验收3h。未满足真实前置不宣称完成。

| 卡片 | 精确标题 | 唯一写入范围 |
| --- | --- | --- |
| IT-070-C | IT-B48 业务迁移包合同与加密校验 | root，format.mjs/format.test.mjs、本合同、queue、注册器 |
| IT-070-A | IT-B48 业务资料授权导出 | 注册 child，仅 migration/export.mjs、export.test.mjs、a-result.md |
| IT-070-B | IT-B48 业务资料导入与断点核验 | 注册 child，仅 migration/import.mjs、import.test.mjs、b-result.md |
| IT-070-M | IT-B48 业务迁移实包与部署验收 | root，CLI/HTTP/private journal/profile、合成样例、实包、证据、文档、正式集成/推送 |

## 原 owner 与范围

只使用原客户端登录、enterprise-context、营销任务、贸易文档、client/files、企业知识、行业入库和历史结果读取 API。文件仍由原 FileAsset/client-files 管理，企业与会话/权限由原 Gate 校验；不新增通用 Admin、SQL 导入、schema/migration、授权、密钥或计费 owner。原 Foundation 只读。验证只由root使用原受保护本机测试配置串行进行；子工作区不复制凭据、node_modules或连接原数据库。

工具/公开合成例包入 Git；实际业务资料加密包与独立32字节密钥、登录配置和 journal 仅写忽略目录及0600文件。源导出为可见、可导出范围，不导出身份口令、会话、密钥、费用/额度或可执行 Run 状态。保留业务来源和历史结果归档，不将旧 AI 建议伪造成目标账号的新模型执行。

可编辑恢复：营销任务当前草稿、贸易文档当前原文/人工字段及已授权原文件、企业知识当前内容/状态、行业资料。目标用自己的账号、企业、角色与新文件ID；任务/文档起始步骤1，源进度和历史单独归档。营销方案/成果、活动/线索、文档识别/分析/报告、决策报告等历史可读 DTO 与下载文件保存在归档；没有原安全创建 API 的历史对象不复制底层表、不激活旧发布链接、不新调用AI或自动发帖。归档正文通过原知识 owner 分段入库，Word等不受上传白名单支持的附件保留在可提取包内。

合成源只导入服务端 enterprise-context 确认为synthetic的测试/预览企业；真实业务源进入正式企业还需显式生产执行参数和目标绑定计划。默认只有inspect/plan，不写业务。按包指纹+目标origin/enterprise/actor绑定journal；原无幂等create在请求前写intent，提交结果不确定时禁止自动重发，保留可读核对/人工映射恢复入口。保存成功后回读原 API 核验，重跑已确认项目不重复创建。

## 冻结文件格式

唯一合同为 `scripts/ai-itrade/migration/format.mjs`。`makeBundle`/`validateBundle`、`digest`/`canonical`、`assetKey`、`packageFingerprint`和AES-256-GCM+gzip `sealBundle/openBundle` 已导出。format为`ai-itrade-business-migration/v1`；packageId绑定source/records/assets/completeness且不含导出时间。限制128MiB、10000项、原文件5MiB与原上传MIME、归档附件16MiB。所有额外字段、原型/秘密键、错误计数/引用/校验和、混合来源企业、异常路径拒绝。

source必须包含projectId=ai-itrade、enterpriseId、workspaceId、actorId、synthetic(boolean)、apiOrigin(仅origin)、sourceSha(40hex)。records固定marketing/trade/knowledge/catalog/archives五个数组；公共项sourceId/sourceRevision(>=1)/createdAt/updatedAt/snapshot(object)。每种额外字段请定向读取format.mjs，不再复制合同。assets包含key/role(trade-original或archive)/originalName/mimeType/size/sha256/data(base64)，key由assetKey生成。completeness包含counts(五数组准确计数)、archivalOnly和notes两个字符串数组；任何局部失败不能写成完整成功包。

## A/B 的冻结纯适配器接口

client由root提供：`await client.json(method, path, body?)`返回原统一响应的data，非2xx抛带安全status/code的Error；`await client.bytes(path)`返回`{data:base64,size,sha256,mimeType,originalName}`；`await client.upload(asset)`沿原POST /client/files返回原文件DTO。固定API相对路径，不允许包自带URL或下载外部来源。client不自动重试写入，不打印cookie/口令/响应正文。

`target/source context`统一结构为`{actorId,enterprise:{id,workspaceId,synthetic,rights:{view,operate,export}},apiOrigin,environment}`，由root使用原me及enterprise-context规范化、且每次执行重新读取；原API仍对每个请求重新授权。

A导出：`export async function exportBusiness({client,context,selection,sourceSha,onProgress})`返回`{source,records,assets,completeness}`，供root makeBundle。selection为`{marketing:'all'|id[],trade:'all'|id[],knowledge:'all'|id[],catalog:'all'|batchId[],includeHistory:boolean,includeFiles:boolean,includeDecisions:boolean}`。源view+export必需，知识/行业原API权限照旧。全分页、去重ID、读取当前与选定历史、导出前后复核源revision/updatedAt与集合；失权/超限/不一致整体拒绝，不能静默截断或跳过。无法取得历史结果时明确归档状态而非调用refresh/生成。onProgress只输出category/done/total，无原文。

B导入：`export function planImport(bundle,target)`返回`{packageId,target:{actorId,enterpriseId,workspaceId,synthetic,apiOrigin,environment},planHash,counts,operations}`；`export async function executeImport(bundle,{client,target,journal,planHash,onProgress,allowProduction=false})`返回按类型数量、目标映射与状态。journal port提供`async read()`与`async write(state)`，root保证原子写和独占锁，初值null。operations为可序列化固定计划，不包含密码。为CLI恢复入口导出`reconcileImport(bundle,{client,target,journal,mappings,planHash})`，mappings仅对明确未知create指定`{operationKey:targetId}`，回读内容/归属匹配后记confirmed；不能擅自替换已确认映射。可以为必要只读检查扩展内部函数，但不能改变上述入/出入口名和核心合同，合同缺口向root ask。

恢复资料需按源与目标范围改写enterpriseId，不能复制源ownerMemberId；原文件重新上传并关联返回的新ID。知识/行业使用稳定迁移documentCode及原owner去重，冲突拒绝不覆盖。snapshot和历史结果分段归档到知识，正文明确历史来源/原状态而非新的AI执行结果；创建时间和源ID作为说明保留，目标创建时间由原owner生成。所有包/字段/文件校验和生产/合成边界在首个业务写入之前完成。

## Done

C先目标测试/注册verify并提交，A/B基于C已验证提交在注册Orca child独立写入；原dev仅root集成。Worker自有目标测试/窄lint、提交候选、明确STOP并交接来源SHA/写入边界/失败/验证，不push。root接收后执行正式verify:task、必要真实本机HTTP成功/拒绝/重复/恢复及旧数据保留检查，生成实际加密迁移包、工具交付包和说明，提交推送并回读远端。无需改变应用UI或重建未变应用，不以模拟方法测试冒充实际数据迁移。
