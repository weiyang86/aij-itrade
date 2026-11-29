# IT-B12-M 共享权限装配与串行集成验收：A/B代码接收

代码集成Task `task_c51a17346c0e`，最终总控Task `task_ae5bfa9b62fd`继续；独立实现片段仍原计划A/B/C/D与root共享/最终，不把登记I-Task计为新增功能。A/B明确STOP、Orca release成功后接收，来源/差异见各candidate；候选e109882→dev0cdcdad、1a72abf→dev0f71809。root独占共享修改，后继从本次提交回读SHA建立注册worktree，不从落后origin/dev创建。

## 已通过

- 正式A `IT-031-A/run-XeOrgl` PASS；B `IT-031-B/run-RgLckv` PASS；root代码门禁 `IT-004-L/run-IW1V6r` PASS，包含完整API/测试与Web类型、精确lint、原模型预算只读plan及真实HTTP证据回读。
- `.artifacts/itrade-test/B12-business-http.json` PASS：414真实HTTP、9组当前范围/时间窗。7/30/90天逐项遍历八项明细与总数；前六项与原v1同asOf一致，两个新增指标用独立原表SQL复算。没有声称本轮独立重写复算原六项公式，沿用B9/B10有效定义/原SQL与目标证据，未修改原六项或五问历史。
- 分派前普通用户任务403；分派同企业有效成员后原任务/派生活动/线索200、具有原操作权限的跟进真实保存；不附送导出/分派。退出重登仍可读，撤销后旧会话任务/活动/线索/旧导出403。真实两并发修改同集合revision一200一409，重复同目标自然幂等；非法/跨企业目标及无明确assign权限拒绝。
- 严格v=2分流，默认v1；重复/无效版本及额外权限字段400。失效成员及撤销原assign grant后逐请求拒绝；只恢复本次暂时变更前明确active状态，已原样清理原父空分派集合。原AuditLog同CID成功动作实际存在。新模型请求0。
- 产品源码52文件SHA256绑定验收；新提交只增加记录不改变该已验代码。原生1440已实际打开八项概览并目视，截图仅中间证据，不作为最终clean HEAD截图。

## 共享实现及必要修复

原Runtime注册协作Controller/Service；原Gate四固定事件/明确AND复用M1。服务端协作菜单需独立本地rollout开关、原operate和assign；未验收时尚未开放开关。新协作页复用业务壳、服务器任务列表和受控协作组件。八项宿主显式v2，旧六项请求与问数不变；发布/线索深链带真实campaign元数据，由原详情API重新授权，不把URL当权限。

真实验收发现原任务导出403残留静态Content-Disposition：改为在成功授权/审计提交后才设置原成功附件头，新增成功/拒绝目标测试。严格DTO补原始JSON字段白名单，防constructor/__proto__在class-transformer前被忽略。两者是本批必要缺陷修复，不扩大产品范围。

## 失败、未测和状态

首次HTTP保留键测试误命中旧进程：root新增泛型比较TS2367阻止watch重启，失败证据B12-business-http-first-fail.json保留。修正并完整类型通过、仅重启自有host后重跑。第二次原403附件头断言FAIL并精确清理，证据second-fail保留；修复时最初使用未安装的express声明导致类型失败，改复用node:http ServerResponse，无新增依赖，完整类型/目标/正式门禁重过。未清限流、未降低403或无附件头预期。

尚待：原生1440/390完整操作/键盘与精确跳转、协作菜单开放后的页面成功拒绝、账号停用旧会话、原审计故障回滚及必要边界数据。A/B Linear仍In Progress；I-AB仅CODE_VERIFIED代码前置，不等于对应产品Done或负责人验收。C/D可滚动启动，最终M保留OWNER_CHECK_PENDING出口及10:30硬截止。不push/部署/自动续批。
