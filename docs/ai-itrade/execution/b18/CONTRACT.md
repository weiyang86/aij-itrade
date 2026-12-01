# B18 最小输入与写入合同

来源af3a0bb；原Foundation只读。A/B/C/D各自独立目录和One Writer，公共owner、权限、路由、宿主、DB、配置、registry由总控串行处理。冻结派工文件及真实启动回执保存在忽略目录`.artifacts/itrade-test/B18-*`。总控共享片865-265/task_d5a73c190284。

## C 搜索

当前企业营销任务/贸易文档两类，单kind请求，不强造合并total。关键词NFKC/trim、1–80字符、仅原ScopedRecord.title字面子串，参数化且转义%、_和反斜杠；默认20、最大50、页1–10000，updatedAt/id降序。同原项目/企业/active/synthetic/实体及本人或明确分派谓词，共享CTE统计与分页；原BusinessAccess每请求执行、原审计事务提交后返回。结果只含id/enterpriseId/kind/title/revision/updatedAt/synthetic，不搜索未授权正文/附件/联系人。原详情重授权；沿用ITradeShell.search props，URL选择器不可信，无搜索历史表/索引服务/模型。

## A/B 企业审计

固定四类marketing-task/trade-document/marketing-campaign/marketing-task-lead；原SysUser+admin.log.read+plugin.ai-itrade.business-audit.view+各类原功能权限+显式企业grant。每类静态路由和权限metadata，原globalGuard保持。可信企业/Workspace/project由服务器解析，原AuditLog唯一真值；原平台workspaceId:null默认不变。准确对象/CID、success/failed、默认7天最大90天[from,to)、分页≤50；业务对象关联需可信原表绑定，Workspace相同不等于同项目/企业。仅返回事件ID/ISO时间/module/action/status/必要actorID及可信身份类型/resourceType/resourceID/CID/安全source，无requestSummary/beforeafter/自由文本/联系方式/headers/Prompt/堆栈。来源正文另查原功能与范围。查询访问审计事务失败无结果，不递归查询本次访问事件。无可信审计导出合同不开放。

## D PDF证据包

只支持匹配已有PDF准确源和已接受识别/人工版本的原JSON v2报告；v1/v3不支持组合明确拒绝。原报告manual sourceRevision和PDF recognition sourceRevision可不同，按原不可变链验证，不伪造同版本。请求只提交enterpriseId/recordId/reportId/可选pdfImportId；单原BusinessAccess事务内复用原报告、PDF、文件资格、识别绑定和原审计，不嵌套事务/复制授权。返回前逐请求重检，审计提交成功后才附件头/字节。派生JSON不持久复制正文、文件、报告、运行。schema ai-itrade-trade-pdf-evidence/v1，application/json，安全ASCII文件名；递归对象键排序/保留数组序的canonical UTF8 SHA256，摘要排除self和响应动态时间。页码来自原提取页范围和准确quote UTF16位置。记录原报告字节hash并验证历史原字节不变。软件合成资料证据不表示法律/合规结论。原44请求/1元cap和所有历史/unknown/预留保持，新增调用0。

## 合同与验证

成功沿用原{success:true,data,message}，列表data={items,total,page,pageSize}；真实producer serializer样本驱动客户端契约，日期ISO、ID字符串、枚举/空值/错误和Content-Type明确。首次/刷新/空非空/分页/详情分别验，200不代表页面通过。原SideEffectFence/取消/身份企业清空/旧响应下载保护保持。目标测试/类型/lint先行，root正式verify:task、必要真实HTTP和1440/390目视PNG后完整独立范围才Done。
