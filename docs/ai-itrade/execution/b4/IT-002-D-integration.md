# 865-174 文件访问关联审计

Run run_ea85fb033593；Worker task_98b207ba4c1d / ctx_e026481298ab / ITRADE-B4-FILE-AUDIT，起点579c9b8，候选b97ed47明确STOP后总控release。集成task_295c5ab74a12，前置I-173 task_484a832286cb实际completed。B4第5实现片段，未扩大业务父卡前置。

唯一实现owner为FileAccessAuditService，复用本项目原Prisma AuditLog。上传、本人/管理员列表和下载在现有Controller await execute；下载审计完成后才发送头与bytes。可信actor来自原Guard、projectId来自Config；client不伪装成Admin userId。固定files模块、upload/list/download动作、success/failed和client_file类型；只存有限方法/路径模板、项目、身份标识、请求关联和固定失败分类。无文件内容、原名、对象键、磁盘路径、凭据或异常原文。

总控增加实际Controller接线、同一审计读取投影/查询及Admin审计页固定显示白名单。浏览器UUID关联ID保持原值；Foundation也支持的非UUID关联ID只存SHA-256摘要，精确过滤原关联ID时可匹配files摘要，不原样保存token样式调用方值。原有query workspace/权限/其他过滤不变，读取继续遮蔽关联值、actor补充数据及自报资源ID。

审计DI仅由数据库文件API模块引入。总控自查将其从通用FilesModule移至专用FileAccessAuditModule，保持原storage-only模块源码/依赖图不变，避免给独立存储能力新增数据库前置；未宣称重跑所有运行模式。未新增schema/迁移/权限/角色或第二审计账本。

正式 `IT-002-D/run-CEV8WY` PASS：184项目标（82 execute/摘要关联、3实际Controller先审计后bytes、12读取投影/查询、原87认证审计）、完整API源码/测试类型、完整Web类型、定向lint及42真实HTTP。此前run-9Cs294为DI调整前通过的历史，最终门禁覆盖调整后实际模块装配。

42真实HTTP包含原文件28项、无效媒体400、异源上传403、UUID请求及11类文件成功/失败事件的精确查询；真实PG核对actor、projectId、userId、固定方法/模板、字段白名单、UUID与摘要CID，拒绝/缺失均有对应files失败事件。守卫前匿名/无权限仍由原认证/RBAC拒绝，不伪造为已执行文件事件。所有请求和样例写入前重验55440隔离test目标。实际Admin `/auth/audit-logs` 输入非UUID关联ID精确过滤，返回唯一files/download/failed行、无错误；见B4-file-audit-ui.json。

保留真实限制：文件owner操作与审计并非同一事务。审计写失败返回固定503，不返回下载bytes，但上传等操作可能已发生，不能宣称全链路原子或可盲重试。80目标候选的标准API脚本因独立worktree缺已有包声明失败，根dev完整类型已实跑通过。UI首次报告解析误把结果数量当成不存在的checks字段，导致使用旧过滤值及等待失败，修正为实际results长度和当前关联ID后唯一行通过；未修改应用来迁就该测试。

本片段仅上传/查询/下载的访问事件；删除及完整业务文件流程未纳入，115未完成。真实邮件/SMS和手机绑定仍缺，112/113及126–129依赖保持。无push部署，CODE_VERIFIED仅本片段，批次OWNER_CHECK_PENDING。
