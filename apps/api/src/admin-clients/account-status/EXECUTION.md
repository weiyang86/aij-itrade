# 865-168 / IT-006/S2 候选执行记录

Run `run_ea85fb033593`；Task `task_a1bd3d959900`；Dispatch `ctx_594dd08ce25c`；唯一 Writer，未派 helper。

注册 Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B3-ACCOUNT-S2`；分支 `weiyang86/ITRADE-B3-ACCOUNT-S2`；起始已验证 SHA `01b216668636d04c7a458f402c5643a1170df39e`。写前确认 branch/HEAD/status/remotes 与 Orca lineage，工作区初始干净。origin 为业务仓、foundation push 为 disabled，只读原 Foundation。Git 既有 `._pack-….idx` non-monotonic 提示保留，未改共享 Git 对象库。

2026-11-27 Asia/Shanghai，21:00 左右开始，预算 ≤2 有效工程小时；候选完成后 STOP，不续写、不 push。111 范围已 CODE_VERIFIED；112 仍 InProgress，113 与手机号可信验证/真实邮件/SMS 渠道未因本片段完成。读过 AGENTS、Web AGENTS、RUN、IT-005-parent-integration 及四份冻结材料账号相关区；Node24.22.3 `/opt/homebrew/opt/node@24/bin`，pnpm10.0.0，Next16.4.5，React19.2.6。按 Web AGENTS 阅读实际安装 `node_modules/next/dist/docs/01-app/01-getting-started/{05-server-and-client-components,11-css}.md`。

## 实际差异与接点

仅新增两个派工目录：API 私有事务 helper / 类型 / 目标测试 / 本地 strict 配置 / 说明与本记录；Web 独立受控组件 / 模型 / CSS Module / 类型 / React SSR及事件测试 / 本地 strict 配置 / 说明。没有 controller/service/route/shared DTO/contracts、权限码/registry、锁文件、正式队列、Linear、DB/migration/seed、运行服务、凭据或 push 改动。

数据库影响仅在总控装配调用后发生：会员 status、停用一次 tokenVersion、自有 namespace 未删除 active 会话与一条既有 AuditLog。候选没有执行数据库操作。接口拟由总控装配 PATCH `/api/admin/clients/status`；helper 与 UI API 见两目录 README。公共装配必须含权限 read+manage、当前管理员密码复核、响应适配、审计精确投影，保留原 AuthService owner。

## 验证记录

所有命令在仓库根目录，PATH 前缀 `/opt/homebrew/opt/node@24/bin:$PATH`。依赖独立安装 `pnpm install --frozen-lockfile --ignore-scripts` PASS（798 包，未共享 node_modules）；`node scripts/prisma-schema.mjs generate` PASS，仅编译本地 schema，脚本隔离环境且连接串指向端口 1，不读 .env、不连 DB。

首轮后端测试/strict 因测试替身经 assert.deepEqual 收窄类型后读取 tokenVersion，TS2339 失败；将是否增量的值在断言前读取后重跑通过。UI 首轮 17 项 PASS；后端随后 25 项 PASS；两端目标 strict 与定向 ESLint PASS。自查额外增加 await 锁期间输入快照用例，并对齐既有 core correlation 模式；最终结果下述命令回读后确认。

```sh
TS_NODE_PROJECT=apps/api/src/admin-clients/account-status/tsconfig.json node --test -r ts-node/register apps/api/src/admin-clients/account-status/change-client-account-status.test.ts
node --test apps/web/app/components/client-account-status/client-account-status.test.mjs
pnpm exec tsc -p apps/api/src/admin-clients/account-status/tsconfig.json --noEmit
pnpm exec tsc -p apps/web/app/components/client-account-status/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/admin-clients/account-status apps/web/app/components/client-account-status --max-warnings=0
node scripts/verification/itrade/freeze-check.mjs
git diff --cached --check
```

最终结果（21:10 回读）：后端 **26/26 PASS**，UI **17/17 PASS**；API/Web 两份目标 strict 均 exit 0；定向 ESLint exit 0；冻结检查 PASS（4 原件 hash、70 追踪行不变）。精确暂存仅两目录 15 个新增文件，`git diff --cached --check` exit 0，源码 diff 自查通过。本卡只执行已知目标命令，未跑未知 verify:task 或改 registry；拟 IT-006-B 正式登记和正式验收归总控。

## 未测、人工验收与交接

后端是事务替身，验证真正 helper 的 SQL/谓词/白名单更新/审计/异常传播，不冒充真实 PG 并发、事务回滚或提交。Web 是实际 React SSR 与视图事件/模型生命周期测试，没有浏览器挂载或 CSS 布局验收。本候选未启动服务，未声明任何新增访问地址已运行。没有独立 Review，本次为同一 Writer 自查。

总控接收 Writer STOP 后精确集成：登记正式任务/扩审计投影；在 ManagementAccess.write 中核验 read+manage 与 AuthService 当前管理员密码；装配 status route 和目录 UI；onSubmit 的外部 pending 应锁住客户选择/关闭入口，异步刷新也要按 memberId 守卫。然后独占真实 test PG/HTTP/UI：合法停用、重复停用版本仅增一次、旧 token/新登录即时拒绝、启用要求真实邮箱验证且不恢复旧会话/权限、pending/外国namespace/删除404或409、密码错误/无权限拒绝、DB/审计异常整事务回滚、与 login 行锁串行，以及 UI 原样密码/UTF-8/清空/迟到结果/布局。用户名无邮箱旧身份的激活限制保留，不借本接口完成验证。

交接状态：候选目标检查完成后本地按原名精确提交，SHA 通过 worker_done 回交；STOP 后全部写权限归总控接收流程。候选不是正式 CODE_VERIFIED/负责人接收，不推进112/113或手机号渠道。
