# IT-B30-A 方案生成前置引导与可操作状态

Writer root；Task `task_270ba6f5967d`，无 Dispatch；dev 来源 95569bf。原页面复现：B18 任务 v2 自动载入旧 v1 queued 方案，资料折叠、刷新原请求按钮不可用，当前生成被旧状态阻挡。证据忽略 `/tmp/b30-before-loaded.json`（后续收录本项目产物）。

变更：统一 view/controller 的生成前置解释；常显三步指引及资料库入口；无结果时展开来源；所有禁用路径相邻给出具体原因。旧任务版本 queued/running 不阻挡用户明确发起当前版本的新请求；unknown、同版本活动请求、原幂等/权限/来源仍严格保护，旧记录不改动。

正式 `pnpm verify:task IT-052-A` PASS，22 个原 DTO/控制器目标检查，lint PASS；证据 `.artifacts/verification/IT-052-A/run-bJJ3a9`。全 Web 类型检查 PASS。DB/API/schema/权限无变更，未付费；编译与原生成功路径由 M/C 补齐，不将局部门禁冒充完整交付。root 本卡 STOP，交接总控集成；OWNER_CHECK_PENDING。
