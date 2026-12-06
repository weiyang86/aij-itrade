# IT-065-A 营销方案内容等价复用

唯一 API Writer，基线精确 `586927b0b7a3da54ac526461aa2fb37fec000679`。读 AGENTS 和根只读合同 `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/docs/ai-itrade/execution/b43/contract.md`（未提交文档可能不在子目录）。登记实际 Task/Dispatch/Worktree/SHA。若 Orca 未按 base-branch 创建且新注册子目录干净、旧HEAD是该SHA祖先，已授权在自己的子分支 `git merge --ff-only` 到该SHA；失败停止 ask，不 reset/clean/checkout，不改根dev。

目标：任务营销内容未变，仅保存步骤导致物理版本12→14时，复用来源12的现有成功方案，能审阅/继续当前14的文案生成；真正业务内容变化仍失效。原方案/Run/来源历史绝不重写。完整合同以上述文件为准。

仅写 apps/api/src/plugins/ai-itrade/marketing-plan/**、marketing-generation-plan.bridge.ts 及其必要局部测试、必要原 marketing-generation/** 最小适配和对应测试；本卡 docs/ai-itrade/execution/b43/api-result.md。不要写Web、通用AI、Task owner、全局 module/路由/权限/schema/迁移/registry/依赖/锁/私有配置。若确需越界先 ask。没有数据库/网络模型/重型构建授权。

固定线协议：PlanSummary 新可选 `taskCompatibility?: {currentRevision:number;contentUnchanged:boolean}`，由原 owner 当前授权事务计算；sourceIsCurrent 保持物理版本精确含义。真实 plan list/detail/export/save/refresh 一致投影。旧 serialize 四参数/缺新字段调用向后兼容。不要修改现有 revision-sensitive taskDigest、bindingDigest、requestDigest/幂等/prompt 字节；另用全部已验证营销业务字段的稳定投影比较来源与最新任务，排除 step/元数据但包含完整brief/conversation、outputMode及数组内容/顺序。原旧绑定必须继续精确验证。

重点原代码：MarketingPlanService.authorized 当前要求 currentRevision==sourceRevision；需保留原source读取/digest/source授权验证，再独立读当前draft判断兼容。canEdit/canRefresh 等仅在同营销内容及原身份/权限满足时开放。恢复原方案 Run 使用原输入，不造新Run。

文案桥 ITradeGenerationPlanBindings.prepare 当前 expectedSourceRevision==plan.sourceRevision，因此仅修改方案资格不够。请增加 generationSource 的可选目标任务版本支持：新请求 current=true 必须是当前实际版本14，内容等价原plan12；返回该目标任务为 generation输入来源，保留原plan/source/digest。history read current=false 目标严格为原generation.sourceRevision，允许12或已创建的14，但均需对原plan源内容等价。桥返回sourceRevision/新requestDigest tuple任务版本使用目标14，plan.taskDigest维持原12，旧源12请求身份和历史binding不变。不要改表/schema，不新建第二套关联账本。

原客户任务/方案仅总控实际验收，你不能访问/修改：task48b0e54a-579f-476b-ad12-998d1ca0e6aa r14、plan4321784c-89fc-4462-ac6e-8fcfb51b67ce src12版本1。原完整文案goal967字符，不需放大2000字符模型边界。真实业务变化、withdrawn/private-version漂移、他人/跨企业、错误来源/版本/幂等绑定仍拒绝；同键原请求恢复不重复收费。

有意义目标测试：同内容不同保存步骤成功、任一业务字段/brief/conversation变化拒绝、来源/digest/作用域拒绝；新gen当前14+旧plan12绑定后回读/refresh/save/export；原gen12历史读与哈希原样；新提交expectedSourceRevision过期CAS拒绝；变化发生在模型I/O或保存前再核验。原通用生成能力不扩权。对原交易/模型服务用合成替身，不连接库。

独立 pnpm冻结依赖不共享node_modules、环境或凭据，目标测试/局部types/lint/diff，失败如实记录；不跑全API/Web重型build。候选一次原名commit `IT-B43 营销方案内容等价复用`，不push，给SHA/exports/验证/限制，STOP clean后worker_done。4h上限，超限拆卡报告。总控正式集成任务接收后统一真实验收。
