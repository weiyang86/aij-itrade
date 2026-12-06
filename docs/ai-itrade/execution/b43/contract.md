# B43 营销任务内容等价复用与下一步指引

负责人要求直接修复步骤保存导致旧方案失效及误导权限提示。基线 `586927b0b7a3da54ac526461aa2fb37fec000679`，原 dev 干净并与 origin/dev 一致。Run `run_8d9f462d11e5`，总控 terminal `term_723ff9e7-9d62-4565-80f1-5a2ec2a07801`。延续无人值守和提交推送 dev 授权，不自动部署服务器。

## 有限卡与 Writer

| 卡 | 逐字提交名称 | 范围 | 上限 |
| --- | --- | --- | --- |
| IT-065-A | IT-B43 营销方案内容等价复用 | API Worker；原 marketing-plan 和必要原 generation plan bridge/局部测试 | 4h |
| IT-065-B | IT-B43 营销任务连续操作与明确指引 | Web Worker；营销 task/plan/plan-generation/experience 局部前端与测试 | 3h |
| IT-065-M | IT-B43 营销版本衔接集成验收 | 总控；共享装配、验证登记、实际数据库/HTTP/页面/模型验收与 dev 集成 | 3h |

两 Worker 不写全局 module/路由/权限/schema/迁移/registry/依赖/锁文件/凭据/数据库，不运行重型构建或真实模型。独立冻结依赖，不共享 node_modules。候选仅本地原名 commit，STOP/clean 后交回；总控精确接收、正式验证、原名提交、正常推送并回读 SHA，出口 OWNER_CHECK_PENDING。

实际派工：A `task_e80520f769f0` / `ctx_da223755b0a7` / `/Users/lei/orca/workspaces/aij-itrade/b43-plan-content`；B `task_167309b2b67e` / `ctx_122300f9905d` / `/Users/lei/orca/workspaces/aij-itrade/b43-marketing-flow`，两者精确起始 SHA 同上。总控集成 I-A `task_22c866b33f6f`、I-B `task_eeb4793c27a5`、I-M `task_110f6811fbb1`；依赖分别为真实候选 Task、最终依赖两个 I Task。独立依赖遇到 ENOSPC 后不清理用户文件；系统盘恢复约1.1GiB后串行局部验证，允许各自独立 Lexar TMPDIR，不共享依赖。

## 已核实问题

原任务 `48b0e54a-579f-476b-ad12-998d1ca0e6aa` 当前保存版本14/步骤2，方案 `4321784c-89fc-4462-ac6e-8fcfb51b67ce` 来源12/保存方案版本1。原 HTTP 对比来源12与当前14，所有 draft 字段一致，步骤不同。账号 operate/ai.execute/ai.read 均为 true；原宿主已装配 planGeneration。现代码把保存步骤也当作 task dirty，保存会新增版本；方案/后续文案又严格要求同一物理版本。历史选择 truthy 但不可用时错误落入“账号或环境未开放”默认文案。原方案文案 goal 完整 JSON 967字符，在原2000字符限制内，不需改模型或输入上限。

## 冻结合同

1. **不改历史身份。** 原 task revision、plan.sourceRevision/taskDigest/bindingDigest、Run、plan versions、已有 generation binding 不回填、重写或重建。旧 revision-sensitive taskDigest 公式字节保持；内容等价另以原 DTO 验证后所有营销业务字段的稳定投影判断，包含企业、产品、市场、国家、语言、目标、outputMode、brief/对话等。只忽略保存步骤和元数据；正文/字段/数组内容真正变化仍拒绝。保持原知识来源授权、精确版本/摘要、CAS、审计、幂等及身份围栏。
2. **新增可选线协议字段** `taskCompatibility?: { currentRevision: number; contentUnchanged: boolean }` 到营销 PlanSummary（API types 与 Web 对应 types），只由服务端原 owner 当前事务计算。`sourceIsCurrent` 仍表示来源与当前物理版本严格相同，不能改成假 true。真实 service 的 list/detail/export/save/refresh 一致返回兼容信息；旧缺字段响应按原严格规则处理。后端任何写入/模型调用前重核最新任务和来源，不能信客户端自报兼容。
3. **当前内容复用。** 旧方案来源12可对当前内容完全相同的任务14提供编辑/继续权限，实际 requester/operation 权限仍独立检查。原方案模型请求恢复仍用其原始来源和输入，不新建或改绑 Run。
4. **文案新请求绑定当前任务。** 新 generation 的 sourceRevision 仍是其实际输入任务物理版本14；选中的 planId/planRevision 仍指来源12的原方案，plan.taskDigest 保持12原值。原 generation-plan bridge 可让 generationSource 接收可选目标任务版本：current=true 时目标必须等于当前任务；历史 read 时目标必须是原 generation 的精确历史版本，且与原 plan 来源营销内容等价。requestDigest 保持 v1 tuple/公式，对新请求的任务版本用14；原绑定12的历史回读公式和结果不变，不另建绑定 owner、表或路由。前端 matchesSelection 对兼容方案的新 generation 比较服务端 currentRevision，不能假造 generation.sourceRevision。
5. **步骤是查看进度。** 前端 changeStep 不把仅步骤变化标成业务未保存；draft 未变时点保存只提示已保存，零 PATCH/新增版本。原 SavedTask.step 不在客户端伪写；首次创建或真实内容改变仍经原 API 保存、CAS及+1版本。切换任务/企业、未保存业务输入、待处理请求和迟到副作用保护保持。
6. **清楚指导。** 2.4 内容未变且方案可用时主按钮“确认方案，进入成果预览”，解释可沿用已保存方案。真实内容变更、未选方案、只读、缺 AI 权限、未装配、处理中分别给具体原因；历史方案不再误称权限未开放。历史来源12及版本仍可在追溯中核对。

### 真实验收发现后的必要合同增补

原 HTTP 兼容读/导出已通过，但首次14→12文案提交返回503、事务回滚且零Run/预留。API Worker只读源码复核及总控实际 `pg_get_functiondef` 一致确认旧 `ai_itrade_check_generation_plan_binding` 仍强制物理版本相等。根据负责人修复完整流程的授权，总控独占补一项必要迁移 `20261206030000_ai_itrade_plan_content_compatibility`，原函数改为完整保存draft JSONB相等；字段、数组顺序、缺失和null继续严格区别，步骤仍独立不比较。不改旧迁移，不增表/列/owner，不改任何原数据或身份/摘要，不弱化其他绑定条件。原“无迁移”限制据此最小增补；仅在已核验原隔离测试库串行部署与真实回滚正反例，服务器迁移仍未执行。已存生成意图保持同一requestKey重试，最多一次实际模型调用。

## 实际验收界限

原隔离验收环境 Web4775/API4776/PG55440、原账号和原私有配置。源12/任务14/方案版本1与原 Run 内容只读盘点并留原哈希。客户原任务不为测试修改内容、不重置权限、密码、额度/账期或失败历史。基于已有方案继续与恢复必须零新计划模型请求；真实文案成功最多一次新增模型请求，沿用原已批准模型和有限1168/10元配置，不自动新建失败请求。其余正/反例使用独立纯合成记录及原 API；总控串行操作原库并核对范围，禁止迁移、reset、复制生产库。

目标验证包括：原计划来源完整性、步骤/no-op复用与真实字段变化拒绝、旧/新生成绑定兼容、来源撤回/他人/跨租户、当前/迟到 CAS、真实页面从2.4进入3并取得结果、桌面/手机。最终正式 verify:task、类型/lint/必要原构建与远端回读后停止本批。
