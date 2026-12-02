# IT-B28-B AI模型管理原能力分区装配

Task `task_8d15f517ec8d`，root唯一Writer，继承业务dev111015f原AdminAiCenter/AI配置版本服务，不新增配置、运行或成本真值。供应商、模型、Skill、Agent与模型绑定、AI设置与预算分别成为真实独立页面，使用同一个原配置owner；原配置总览、用量与Trace继续可用。保存仍要求原配置+密钥权限、expectedVersion/CAS及原审计，不调用Provider。

`pnpm verify:task IT-050-B` PASS（.artifacts/verification/IT-050-B/run-cAXDwS）：完整Web类型及定向lint。真实API读回、分页/详情、原生页面和只读/拒绝验证由M执行，候选不冒称完整环境验收。B28真实模型和外部请求0，不修改费用或请求上限。

精确边界：本仓原Agent仅绑定单个模型，未迁入新版主备路由Schema/执行策略；没有把Agent编辑冒称主备路由。最新来源会话消息、MCP、媒体与完整编排后台未具备可信原owner/Schema，不创建死链接或以runtime.read读取私有正文。保留原后台按实际功能权限开放。

无Worker/Dispatch、新worktree或DB写入，根Writer串行交M。OWNER_CHECK_PENDING，不push/部署。
