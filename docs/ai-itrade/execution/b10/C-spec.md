IT-B10-C Admin授权企业概览与报告台账

Linear865-204。Run run_ea85fb033593，起点411580aa71b415669c0847914bacf717be3730ed，B9前置task_06c18e92171f。实际B10开工北京时间2026-11-29 15:21:57，18:30硬截止。45–75分钟，最长90；常态两空席先C/D，root独占dev/DB/公共装配。正式提交标题逐字使用首行。先读AGENTS.md，仅需B9交接和本模块相关冻结原型；不全库盘点。

你是此卡唯一Writer。允许 apps/api/src/plugins/ai-itrade/admin-ledger/（原owner必要查询/DTO/目标适配）；apps/web/app/admin/plugins/ai-itrade/_components/business-overview/新目录；原_components/business-ledger/中必要的报告元数据/initialEnterpriseId与目标适配。允许本目录独立交接文档。禁止原AdminAccess/公共Runtime/Controller注册/权限码/schema/migrations/registry/锁/env/ProjectHost/AdminShell/globals/原admin-overview目录，不执行DB/HTTP/模型，不读私有配置。原Foundation只读，通用代码优先复用已迁入实现，不另造后台/授权/统计owner。

最小冻结合同C1：新增导出 AdminEnterpriseOverview({request,identityKey,allowedKinds,onOpenLedger})，request为原LedgerRequest，allowedKinds只含marketing/trade（root按原effectivePermissions输入），onOpenLedger({kind,enterpriseId})。可选onDenied只做通知。用原 /plugins/ai-itrade/admin/ledger/:kind/enterprises 读取各功能实际企业目录；选定企业后调原list?enterpriseId&page=1&pageSize=1的服务器total，展示两个“当前有效记录总量”，不新建统计表/全局数量，不假装近30天。两个功能分别验证目录/权限，不能用目录并集给另一功能授权；真实空才0，拒绝/未接入null及原因。权限/身份/企业/请求变化立即清空并丢弃迟到数据。原Admin grant和SysUser身份唯一真值，不使用ClientMember/ClientToken，不把restricted改project。

BusinessLedger与store可新增optional initialEnterpriseId：仅目录返回且匹配当前kind时选中，否则拒绝或显示明确无权，不能静默打开另一企业伪装跳转成功；root负责页面读取URL并传入，不改公共宿主。默认无参数行为保持兼容。优先保持原列表/详情/审计交互。

已核验 admin-ledger/queries.ts history贸易分支仅format_version=1；修复为实际v1/v2/v3报告元数据，逐支校验原父record/project/enterprise/workspace/有效状态及来源版本，只白名单输出reportId/format/formatVersion、适用原Run/Trace/Prompt/人工版本引用等可追溯元数据，禁止原JSON任意spread、文件字节/存储路径/导出链接。v1保持既有语义，v2/v3来源按已保存快照/关联读，不改写历史。Admin只读grant不增文件下载/导出/写入权。其他缺统计依据的栏目保持未接入，不将此卡当118/127完成。

交付两项数量→真实台账/详情/版本报告元数据→原关联审计；组件和后端同Writer。先目标API+组件测试、适用局部strict/定向lint（Node24，锁定pnpm10.0.0，独立安装依赖，不共享node_modules）。失败/未测如实交回，root做真实两企业/不同grant/匿名401/无权403/撤权停用/历史报告/刷新重登/1440与390/键盘。不得把替身当实测。完成交候选SHA、精确diff、命令结果、未测与明确STOP，不改正式队列/registry、不push。目标不超过75分钟，授权缺口20分钟内交回。不要等待root确认常规实现，合同冲突用Orca ask并停止依赖写入。

Placement: this machine (local), the user named it.
