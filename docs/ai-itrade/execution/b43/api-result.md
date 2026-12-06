# IT-065-A API 候选交接

- 任务：IT-B43 营销方案内容等价复用；状态：API 候选验证完成，提交后 STOP，由总控集成验收。
- Task：`task_e80520f769f0`；Dispatch：`ctx_da223755b0a7`；Run：`run_8d9f462d11e5`。
- Worktree：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/b43-plan-content`；instance：`3d143da9-7a44-4321-85c0-baba05ad54ae`。
- 分支：`weiyang86/b43-plan-content`；起始 SHA：`586927b0b7a3da54ac526461aa2fb37fec000679`，与派工精确一致，初始干净，无需 fast-forward。
- 冻结合同：只读根 `docs/ai-itrade/execution/b43/contract.md`，不修改根 dev。

## 实际差异与合同

复用原 MarketingPlanService / Repository、原来源授权与交易审计、原 generation owner / binding。独立的经过 DTO 验证的内容投影覆盖企业、产品、市场/国家/语言及其顺序、目标、outputMode、完整 brief version/audience/sellingPoints/channels/conversation 及顺序，不包含任务保存步骤或元数据。

原方案先按原物理来源版本、原 taskDigest、全部知识来源授权和 bindingDigest 逐项校验，再独立读取当前 draft 计算可选 `taskCompatibility: { currentRevision, contentUnchanged }`。list/detail/export/save/refresh 使用同一投影，`sourceIsCurrent` 仍严格表示物理版本相同；缺第五参数的原 serializer 调用保持旧行为。原身份和 capabilities 围栏保留，兼容方案恢复用原 Run/原输入，不创建或重绑 Run。

`generationSource(..., current, targetRevision?)` 增加可选目标任务版本。新文案请求的目标须是当前实际版本且内容与原方案来源相同，历史读取使用原 generation 的精确 sourceRevision，并核验与原方案内容相同；bridge 的 sourceRevision 与原 v1 requestDigest tuple 任务版本使用目标版本，plan.taskDigest 仍为原来源值。原 12 绑定的公式/字节不变，不修改 schema 或建立关联账本。

## 验证与失败修复

- 独立 `pnpm install --frozen-lockfile --ignore-scripts` 首次 ENOSPC；随后 `pnpm install --frozen-lockfile --ignore-scripts --package-import-method=clone --filter @aij/api...` 成功（805 包）。使用本卡独立 node_modules，本机包缓存的文件克隆导入，没有共享其他工作区目录、符号链接依赖、凭据或环境文件，manifest/锁文件未变。
- `pnpm --filter @aij/contracts --filter @aij/core --filter @aij/runtime-contracts build`：三个本地依赖包编译通过，仅产生忽略的 dist；没有运行 API/Web 重型构建。
- `pnpm --filter @aij/api prisma:generate`：首次及一次 `schemaInvocation(["generate"])` 添加 `--no-engine` 的编译专用尝试均 ENOSPC；总控回复 `msg_b34d5377addf` 确认空间恢复后，原 `prisma:generate` 重试成功（6.19.3）。原编译脚本清除真实环境并使用端口1的无凭据编译地址，未加载 .env、未连接数据库或执行迁移。
- 首次目标测试因 Prisma 尚未生成而未能编译；修正两个测试替身的 readonly 属性赋值后，生成客户端并完成类型检查。第一轮运行 58/59，通过后发现唯一失败为合成 SQL 替身误把列表 SELECT 识别为详情，调整替身分支顺序后重跑通过；无对应产品代码缺陷。
- `TS_NODE_PROJECT=apps/api/tsconfig.test.json node --test -r ts-node/register apps/api/test/ai-itrade-marketing-plan.test.ts apps/api/src/plugins/ai-itrade/marketing-generation/marketing-generation.test.ts apps/api/src/plugins/ai-itrade/marketing-plan-generation/marketing-plan-generation.test.ts`：最终 **59/59**，零失败/跳过，退出0。新增8个 B43 测试覆盖同内容12→14、24种业务字段/数组/对话变更与无效 brief version、list/detail/export/save/refresh 同投影、原Run恢复与输入字节、旧12/新14绑定及哈希、原 generation 六操作、历史12导出、同键重试零模型调用、过期CAS/换语言冲突及模型I/O/保存前身份/作用域/业务/来源变化拒绝。
- `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/marketing-plan/tsconfig.json --noEmit`、`pnpm exec tsc -p apps/api/src/plugins/ai-itrade/marketing-generation/tsconfig.json --noEmit`：均退出0；包含本卡测试、桥与原 owner 依赖类型。
- `pnpm exec eslint apps/api/src/plugins/ai-itrade/marketing-plan/{marketing-plan.service,serializer,types,task-compatibility}.ts apps/api/src/plugins/ai-itrade/marketing-generation-plan.bridge.ts apps/api/test/ai-itrade-marketing-plan.test.ts --max-warnings=0`、`git diff --check`：均退出0。
- 只读 `git show` 对比精确基线的 `taskDigest`、`marketingPlanTaskJson`、`bindingsDigest` 函数片段：三个片段 byte-identical；原 generation service、prompt 与 schema 未改。

## 限制、真实验收与 Writer 交接

- 未运行数据库、网络模型、API/Web 重型构建或 HTTP/页面；未访问或修改原客户任务/方案/Run、原账号或私有配置。
- 数据库、schema、迁移、路由、权限、Task owner、通用 AI、前端均无改动；API 仅增加可选兼容字段与内部可选目标参数，审计仍由原 owner 执行。
- 基线 registry 不包含 IT-065-A（已只读核实 `registered:false`），依本卡合同不改 registry/正式队列。总控统一注册/运行正式 `verify:task IT-065-A`、集成质量门禁与真实数据库/HTTP/页面正反路径；本候选提交遵循 Worker 派工的局部验证合同，不表示正式 CODE_VERIFIED 或负责人接收。
- 未启动访问地址，合成测试不冒充真实模型/数据库/HTTP 证据。实际验收仍由总控在原隔离环境执行：读取原任务14与方案来源12/版本1确认历史哈希不变；核对所有方案读取/保存/恢复返回兼容字段且 sourceIsCurrent=false；按当前14继续原方案生成文案，回读/保存/导出核对 generation.sourceRevision=14、plan.taskDigest=原12，恢复零新增方案模型请求；使用独立合成记录验证真实内容变化、来源撤回/私有漂移、他人/跨企业、过期与迟到CAS的拒绝路径。
- API 导出：`MarketingPlanSummary.taskCompatibility?`（由原 index 导出类型继承），旧四参数 `serializeMarketingPlan` 继续可用，第五参数仅服务端原 owner 提供；`MarketingPlanService.generationSource` 的第六可选参数为目标任务物理版本。文案 v1 tuple 和 goal JSON 格式不变，未新增 route/table/owner。
- 原名本地候选提交：`IT-B43 营销方案内容等价复用`，SHA 由 worker_done 明示；不 push。提交后工作区应干净并 STOP，唯一 API Writer 交还总控；后续依赖为总控 IT-065-M 正式集成验收，批次出口 OWNER_CHECK_PENDING。
