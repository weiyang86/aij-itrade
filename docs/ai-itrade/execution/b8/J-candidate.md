# IT-B8-J 活动草稿真实HTTP验收工具

状态：候选工具完成，真实验收 NOT_RUN，Writer J STOP / released；总控审阅接入后执行正式门禁，不能视为产品 CODE_VERIFIED 或负责人接收。

- Linear：865-195；Run：`run_ea85fb033593`；Task：`task_fa5c0997cb84`；Dispatch：`ctx_751103acc389`。
- 注册 Worktree：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B8-CAMPAIGNS-HTTP`；分支：`weiyang86/ITRADE-B8-CAMPAIGNS-HTTP`；起点：`8ff93eb480c20c3dd3e8660f93968e923bf4ee8b`。
- 唯一 Writer：J，本机独立完成，无 helper Worker、无共享依赖。候选提交标题逐字为本文件标题，候选 SHA 以总控 worker_done 的实际 `git rev-parse HEAD` 回执为准。
- 只读来源：B 已 STOP 候选 `8cc909cf2a7edb5a6cc85d9a954415cb19853cee` 中 campaigns README / DTO / Controller / Service；当前基线原 `test-config`、`test-database`、`test-seed`、`enterprise-fixtures`、B7 generation / trade-report HTTP 工具。沿用 SOURCE_PROVENANCE，不修改 Foundation。

本次精确差异仅新增 `scripts/verification/itrade/b8-campaigns/{README.md,contract.mjs,contract.test.mjs,main.mjs,runtime.mjs,scenarios.mjs}` 和本记录。main 的无参数/plan 路径不导入原私有运行 helper；显式 --execute 才读取原私有合成 fixture 并使用原 sessions。工具复用原数据库目标保护逐次围住所有 HTTP / SQL，固定 4775/4776 和 55440 测试身份/容器/卷，输出严格白名单证据；不改 registry、产品代码、路由、权限、schema、迁移、环境、锁文件或正式队列。

用例与 root 前置详见同目录工具 README：真实已保存 B7 版本→draft 创建→同 key/并发重试/换 body 与源 409→列表/详情→PATCH v2→v1/v2、源 tuple/source_text 保留→真实退出重登；覆盖三角色、两企业、真实已存在其他范围记录、普通用户本人及显式分派、实际 grant 拒绝、错误源/DTO/Origin、匿名和版本冲突。只调用原 source 只读接口；原 AiRun / Reservation 前后计数不增。默认关闭临时 assignment/grant/membership 与审计故障 DDL，两类开关显式且 finally 只恢复本次精确标记，保留最初停用/撤权记录和会话真值、不清限流。没有真正未保存 generation 时 `unsaved-source=NOT_RUN`，不制造审核/发布样本；D188 BLOCKED 与 143 父卡保持原状。

已执行验证（Node v24.21.0）：

- `node --test scripts/verification/itrade/b8-campaigns/contract.test.mjs`：9/9 PASS；只用纯合成内存值，目标拒绝、禁止模型/发布写入、强制显式开关、NOT_RUN 不得升为 PASS、证据白名单、旧保存版本 lineage、源 tuple / 文本、审计 actor/method/parent，以及 Node 文件权限仅开放新工具目录的 plan。
- `node --check`：contract.mjs、contract.test.mjs、main.mjs、runtime.mjs、scenarios.mjs 全部 PASS。
- `git diff --check` / 暂存差异检查：PASS（最终回执附精确 diff）。
- `pnpm exec eslint scripts/verification/itrade/b8-campaigns --max-warnings=0`：NOT_RUN / 工具缺失，退出 254，`Command "eslint" not found`；本 worktree 无 node_modules，没有安装、链接或借用其他工作区依赖。
- `verify:task`：未运行；Worker 不可写 registry，候选尚未注册正式 runner。由总控在接入后注册并执行正式任务门禁。
- 真实 HTTP / DB / 模型 / 浏览器：全部未运行；未读取私有配置或凭据，未启动端口、未更改数据库、未创建验收 artifact。不声明 4775/4776 此刻已运行。

接口/页面/数据库/权限/日志影响：本候选没有产品运行变更；仅未来 root 显式执行会创建保留的纯合成 draft/version、原审计和登录会话，且可选择短暂 scoped fixture / 审计故障 DDL。日志/报告仅检查名、状态、CID、合成 record/campaign/version ID 与计数，不输出正文或原始异常；私有 cookie cache 固定 ignored 路径并 chmod 600。原 Git sidecar `.idx` non-monotonic 警告已观察，未删除或修复对象。

下一步与人工验收：总控先审查原 gate 的同事务 parent 映射、B8 两表/路由装配与 source 前置，再审查 scenarios.mjs 的 opt-in DDL/fixture 范围和精确清理，独占原 dev 隔离测试库执行 README 命令。必须安全 artifact `status=PASS` 且必需项无 NOT_RUN，定向 lint 与注册 verify:task 通过后才可正式门禁；浏览器真实刷新/重登、原有布局与成功/拒绝路径由总控另验，不以本静态候选代替。停止写入后交候选 SHA 给总控精确接收，本 Worker 不 push、不更新正式队列、不关闭父卡。
