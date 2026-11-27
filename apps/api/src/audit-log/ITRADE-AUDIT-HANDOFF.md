# 865-166 [IT-006/S1] 账号与企业审计安全投影

本文件仅交接审计读取投影片段，不代表 865-112 账号或 865-115 权限整体完成，不替代负责人验收。状态：87 项目标测试、定向 strict/lint/diff 通过；按当前派工产出本地候选提交，正式门禁入口仍待总控登记与串行验证，不宣称正式 CODE_VERIFIED。

## 身份与起点

- Run：`run_ea85fb033593`；Task：`task_1a26fd644ba4`；Dispatch：`ctx_1e0d9f3f8cec`。
- Worktree：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B3-AUDIT-S1`，instance `c20dc913-d1ea-470c-b66f-4e85676ed49e`，本机 local，Orca 已登记为本 Run 子工作区。
- 分支：`weiyang86/ITRADE-B3-AUDIT-S1`；实际起点 HEAD：`01b216668636d04c7a458f402c5643a1170df39e`，与派工已验证 dev 起点相同；开始时工作区干净，无继承差异。
- 实际 origin fetch/push：`https://github.com/weiyang86/aij-itrade.git`；foundation fetch：`https://github.com/weiyang86/aij-foundation.git`，push：`disabled://aij-foundation-read-only`。未 fetch/push、未修改 remote、未读取或修改原 Foundation 工作区。
- Git 读命令及 diff 均成功，但 stderr 反复报告共享对象库 `objects/pack/._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` 的 `non-monotonic index`。未修理或删除该共享元数据，交总控留意。

已读根 `AGENTS.md`、`docs/ai-itrade/execution/RUN.md`、`b3/IT-005-parent-integration.md`、冻结 manifest/映射，以及四份冻结原件相关区域：scope B-02/B-04/PLT-02/PLT-04、acceptance AT-01/D-08、客户端 `auditEvent` 与账号界面、后台 `auditSettings`。复用 111/128/164 已验企业归属/只读工作台事实；未重开发企业或认证能力，原生 select popup 的 Orca 键盘限制保持原记录。

## 实际 diff 与安全边界

只写以下三个允许文件：

1. `audit-redaction.ts`：补精确 `client-auth` 动作及新增固定路径；新路径按 owner/action 匹配。补 `ai-itrade-enterprise` 的 `directory.read`、`context.read`，路径逐动作绑定且限定 GET。`client_consent` 仅 consent owner/action 可见，`plugin-enterprise` 仅匹配的企业 GET 投影可见；均未加到全局 resourceType 集合。
2. `itrade-auth-audit.test.ts`：87 项实际调用 `projectAudit`/`redactText` 的离线单元测试，包含全部当前 ClientAuth 审计动作、企业固定路径、成功/失败、query/fragment 剥离、近似路径与跨 owner 拒绝、历史脱敏断言。
3. 本交接文件。

没有全局放开模块或 URL 前缀；既有 `success/failed/error` status、错误码、字段名/权限码白名单未扩大。未知动作/路径/类型、未知 summary 内容、嵌套 PII/token、自由快照、用户名/IP/UA 均继续默认隐藏。企业 `resourceId` 来自客户端 query，故非 null 时无条件隐藏，UUID/CUID 形状也不作为可信依据；企业 summary 的所有 ID 数组值也隐藏，`enterpriseId/projectId/workspaceId/ownerMemberId` 等未列名字段丢弃，关联 ID 继续隐藏。真实会话 actor `userId` 沿用既有服务端标识符策略，无关 owner 的既有 ID/权限历史投影保持原行为。

数据库/schema/migration/seed、接口路由/响应合同、页面、认证/授权真值、权限码和写审计 owner 均无修改；只影响既有 AuditLog 查询返回中的安全元数据。没有启动/停止服务、触碰其他项目进程、连接数据库或复制凭据。

## 从真实 controller/service 核验的新增事件

基线源码：`apps/api/src/client-auth/client-auth.controller.ts` 第 18/23/28/73/86 行，以及 `client-auth.service.ts` 第 34–36 行和各真实 audit 调用。

| owner/action | 固定路径 | 实际 Controller method | resourceType |
| --- | --- | --- | --- |
| client-auth / registration_requested、registration_rate_limited | `/api/client/auth/register` | POST | member_auth |
| client-auth / verification_requested、verification_rate_limited | `/api/client/auth/email/verification/request` | POST | member_auth |
| client-auth / verification_rate_limited、verification_failed、email_verified | `/api/client/auth/email/verification/confirm` | POST | member_auth |
| client-auth / password_changed、password_change_failed、password_change_rate_limited | `/api/client/auth/password` | PATCH | member_auth |
| client-auth / consent_changed、consent_withdrawn | `/api/client/auth/consents` | PATCH | client_consent |
| ai-itrade-enterprise / directory.read | `/api/client/plugins/ai-itrade/enterprises` | GET | plugin-enterprise |
| ai-itrade-enterprise / context.read | `/api/client/plugins/ai-itrade/enterprise-context` | GET | plugin-enterprise |

企业依据：`apps/api/src/plugins/ai-itrade/ai-itrade.controller.ts` 第 45–55 行、`enterprise-service.ts` 第 11–28 行、`enterprise-repository.ts` 第 52–59 行。没有把宿主旧 `context` 路径、Admin 路径或其他插件前缀作为企业读路径开放。

## 命令与实测结果

以下均在本工作区，以 `PATH=/opt/homebrew/opt/node@24/bin:$PATH` 执行：Node **24.22.3**，pnpm **10.0.0**，Next **16.4.5**；依赖/锁文件未改。

| 命令 | 实测结果 |
| --- | --- |
| `pnpm install --frozen-lockfile --ignore-scripts` | exit 0；独立本工作区 node_modules，798 包；不共享其他工作区安装目录 |
| `pnpm --filter @aij/api prisma:generate` | exit 0；只生成本工作区 Prisma Client 6.19.3；仓内 schema 编译器清除凭据、禁用 dotenv 并使用 port 1 的编译占位连接串，无 DB 查询 |
| `pnpm --filter @aij/api exec node --test --test-reporter=tap -r ts-node/register src/audit-log/itrade-auth-audit.test.ts` | exit 0；**87 tests / 87 pass / 0 fail / 0 cancelled / 0 skipped / 0 todo** |
| `pnpm --filter @aij/api exec tsc --noEmit --strict --esModuleInterop --skipLibCheck --module commonjs --moduleResolution node --target ES2022 --types node src/audit-log/audit-redaction.ts src/audit-log/itrade-auth-audit.test.ts` | exit 0；实际投影与测试定向 strict |
| `pnpm exec eslint apps/api/src/audit-log/audit-redaction.ts apps/api/src/audit-log/itrade-auth-audit.test.ts --max-warnings=0` | exit 0 |
| `git diff --check` | exit 0；提交前对三个精确暂存文件另执行 `git diff --cached --check` |
| `pnpm verify:task IT-006-A` | **exit 2，Unknown task: IT-006-A**；当前 registry 没有 IT-006 片段，本地未修改 registry；结果 `.artifacts/verification/IT-006-A/run-K4qksA/report.json` |

保留所有既有测试文件，离线测试沿用 AF-024 的嵌套/数组/无标签脱敏、safe metadata、标识符/关联 ID、正文与 PEM/redactText 断言，以及当前 client reset 的投影约束。未运行 `scripts/verification/audit-logs.test.mjs`、`client-password-reset.test.mjs`、`runtime-readiness.test.mjs`：它们会执行 DB/迁移/服务操作，本卡明确禁止；87 项不是这些真实 HTTP/PG 用例的替代通过证明。未跑全仓 build/API typecheck、浏览器或真实投递；未宣称真实访问地址已由本卡运行。本轮是同一 Writer 自查，无独立复核冒名。

## 总控必须修正的共享 writer（本卡未修改）

1. `apps/api/src/client-auth/client-auth.service.ts` 第 36 行仅 consent 使用 PATCH，其余默认 POST；但 Controller 的 `@Patch("password")` 是 PATCH。总控应让 `password_changed/password_change_failed/password_change_rate_limited` 也写 **PATCH**，保持其他 POST 与 consent PATCH 不变。投影如实保留旧行 POST，不篡改存量审计；测试同时覆盖旧行与未来正确 PATCH。
2. `apps/api/src/plugins/ai-itrade/enterprise-service.ts` 第 15 行和 `enterprise-repository.ts` 第 52/58 行当前写/接受 `denied`。总控应在企业 writer 边界将拒绝映射为既有 **failed** 并一致更新签名/对应共享测试，不扩大查询 DTO 或投影 status 白名单。当前旧 denied 行仍为 `[REDACTED]`；离线测试明确证明现状与归一后的 failed，未在本片段冒充 writer 已修正。
3. 正式门禁入口由总控登记并在原 dev 串行执行；注册表/正式队列不属本 Worker 写范围。

总控接收后可按表逐项通过现有授权管理员日志入口检查动作/固定路径/状态与关联请求，不展示 raw query、企业 query ID、token、consent 正文或个人信息，并用普通角色验证原读取权限拒绝。真实接口/数据库验证仍由总控独占，本卡没有打开页面或编造访问成功。

门禁决策已问总控（`msg_2be7a64f30e1`）；Orca 回信 `msg_74b691b12791` 表示总控退出未答、没有 Worker 处理该问题，要求本 Worker 自行决定并在交付时说明。依当前派工明确的“目标测试/适用 strict/定向 lint/diff 通过才按正式任务原名本地精确提交”，本 Worker 选择仅产出本地候选提交，完整保留 `Unknown task` 失败证据，正式注册门禁/队列仍交总控，不把候选提交冒充正式验证接收。

候选提交标题为 `[IT-006/S1] 账号与企业审计安全投影`，只包含本文件及两个实现/测试文件；实际完整 SHA 由提交后 `git rev-parse HEAD` 回读并通过 worker_done 交总控（本提交不写自身 SHA）。本 Worker 在精确提交、回读状态与交接后 **STOP / RELEASED**，不再写入或自动接续112/115及其他任务；无 push/部署。总控可在明确接收 STOP 后串行处理共享 writer 修正、正式门禁与队列更新，本片段出口仍为 OWNER_CHECK_PENDING。
