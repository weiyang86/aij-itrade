# IT-065-A 总控接收与真实验收

CODE_VERIFIED / OWNER_CHECK_PENDING。候选 `65221c2324ee23ba883282a57588ecbbf5446936`，原 API Writer 明确 STOP/clean 后总控精确应用；正式 `pnpm verify:task IT-065-A` 通过 `run-fyHcQe`（59目标与原HTTP/数据库证据）。原候选证据及曾失败的依赖/测试见 [Worker记录](api-result.md)。总控集成 Task `task_22c866b33f6f`，依赖真实候选 `task_e80520f769f0`。

原真实 GET/list/export 返回 `sourceIsCurrent=false`、`taskCompatibility={currentRevision:14,contentUnchanged:true}`、canEdit=true。原任务版本14、方案来源12/保存版本1、全部旧任务版本和方案版本哈希保持；匿名401、跨企业403、过期expected13为409。文案结果 `0a8e6f8e-758a-49f2-b9c5-088004a4d16d` 已成功，source14、方案仍源12、原taskDigest保持；仅一次原营销文案Run `39dac00a-47cc-4f51-976e-acc0fe7d51d8`，零新增方案调用，原76条预算预留均保持、现77/1168，10元及账期不变。

真实验收补出原数据库 guard 的物理版本相等约束。原HTTP首次提交503且事务回滚，未生成Run/预留。Worker只读复核及总控实际函数确认后，总控最小新增迁移 `20261206030000_ai_itrade_plan_content_compatibility`，只替换原函数：完整业务draft JSONB相等才能跨保存版本绑定；项目/企业/Workspace/任务、成功方案、queued未执行generation、原请求身份、精确方案版本摘要和不可更新/删除规则全部保留。没有表/列变化、旧迁移修改或历史数据回填。

迁移只在原保护的隔离库55440执行，原74条迁移账本校验通过。真实PostgreSQL七例通过并全部ROLLBACK：12→14相同内容成功、同物理来源成功、真实内容不同拒绝、错误摘要拒绝、错误请求身份拒绝、绑定更新/删除拒绝。原HTTP沿用完全相同requestKey继续，第一次返回201被验收脚本误按200判失败；已按原记录GET恢复，无重建或重复付费请求。原API/Web生产构建与完整类型通过；无服务器部署。

API仅可选兼容字段和内部目标版本参数；日志/审计/成本仍由原owner管理。新迁移是部署前置。最终推送与回读后才完成本I-Task；提交不等于负责人接收。
