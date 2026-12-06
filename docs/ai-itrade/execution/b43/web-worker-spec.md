# IT-065-B 营销任务连续操作与明确指引

唯一Web Writer，精确基线 `586927b0b7a3da54ac526461aa2fb37fec000679`。读 AGENTS、frontend-design 技能及根只读合同 `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/docs/ai-itrade/execution/b43/contract.md`。登记 Worktree/Task/Dispatch/SHA。若Orca新注册干净子目录位于目标SHA的旧祖先，已授权仅自身子分支 merge --ff-only到精确基线；失败停止ask，不reset/clean/checkout、不改根dev。沿用蓝色业务风格，不重做外壳或新增依赖。

目标：用户在2.4已生成方案却不能下一步；任务14与方案源12所有draft字段相同，仅步骤不同，界面错误称文案权限/环境未开放。简化为现有方案直接进入成果；真实内容变化给具体指引；步骤查看/no-op保存不再让任务凭空升级。

写入范围 apps/web/app/ai-itrade/_components/marketing-plan/**、marketing-plan-generation/**、marketing-workbench/**、marketing-experience/** 及本区域测试；本卡 docs/ai-itrade/execution/b43/web-result.md。不写API、宿主/全局路由/壳、通用权限、registry、锁/依赖/配置/数据库，不跑业务HTTP/付费模型/重型build。API Worker与之独立。

固定API合同：PlanSummary新增可选 `taskCompatibility?:{currentRevision:number;contentUnchanged:boolean}`。sourceIsCurrent保持物理版本精确含义，所以源12/当前14时false且taskCompatibility.currentRevision14/contentUnchanged true。后端每次授权/写入/模型前重新核验全业务内容和原资料来源。缺新字段的旧响应只按原严格规则，不默认允许。前端保留scope、保存版本、来源、Run、会话等校验；只在当前已保存task.revision与compat.currentRevision一致且contentUnchanged true时，将旧方案作为当前可用。抽一个局部可复用资格helper，覆盖plan view/controller/selection/2.4→3/journey，避免各处各自判断导致部分仍禁用。不要把sourceRevision/旧taskDigest改成当前14。

新文案generation来源版本是实际当前任务14，仍指向来源12的planId/planRevision和原plan.taskDigest。新binding.sourceRevision14匹配当前兼容方案的currentRevision14；旧binding12仅作历史原读，不能篡改它。matchesSelection、composition/context校验要衔接该合同；当前营销输入dirty、plan dirty/pending、失权/只读和迟到围栏保持。原文案模型goal完整上下文967字符，API不需要改长度。

任务步骤：changeStep只改变当前查看步骤，不因step!==saved.step把业务标dirty。draft无变化时点击save只提示已保存、零PATCH/创建，不要求多保存一次；原SavedTask.step仍是后端返回值，不伪造持久化。首次创建或业务内容真变化才经原API/CAS/+1；切任务/企业/身份/权限和未保存业务输入的保护完整保留。刷新后的进度展示使用原已有任务/方案/成果真值，不以浏览过页面冒充完成。

指引：2.4兼容成功显示可沿用现有方案并有明确主按钮“确认方案，进入成果预览”。仅在真实内容变化时提示到2.3准备新方案；未选/只读/AI权限缺失/未装配/等待/未保存分别明确原因，不再将历史selection或一般不可用归因账号环境未开放。source12历史真实信息可放追溯，客户不需理解底层绑定。

测试覆盖原方案兼容新字段、无字段保守、真正内容变化/过期compat拒绝、同源/跨域/身份迟到、零写步骤切换/no-op save、有效修改CAS保存、2.4→3主动作/成功与拒绝提示、旧generation历史和新14binding。可用独立纯合成React组件临时浏览器，不能冒充真实业务验收。独立冻结依赖，不共享node_modules/凭据；目标测试/局部tsc/lint/diff，不重型build或DB。记录失败。

候选commit标题逐字 `IT-B43 营销任务连续操作与明确指引`，不push；交SHA/实际diff/测试/限制，STOP clean后worker_done。3h上限；总控正式集成与真实数据库/模型/桌面手机验收。
