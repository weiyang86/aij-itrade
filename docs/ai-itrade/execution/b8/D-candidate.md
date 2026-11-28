# IT-B8-D 营销审核流程底座复用与独立范围适配

状态：**BLOCKED / READ_ONLY_EVIDENCE / STOP**。本候选仅交付源码核验与缺口记录，不是 CODE_VERIFIED 营销审核模块，不是审核能力验收通过。

## 派工与基线

- 唯一 Writer：D；Linear：865-188；Run：`run_ea85fb033593`。
- Task：`task_6cf1adce3acf`；Dispatch：`ctx_3c034d5a90a3`；Terminal：`term_e8000b9a-779e-43e6-8bb9-af3132b85580`。
- 注册工作区：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B8-CAMPAIGN-REVIEW`；分支：`weiyang86/ITRADE-B8-CAMPAIGN-REVIEW`。
- 起始业务 HEAD：`8ff93eb480c20c3dd3e8660f93968e923bf4ee8b`；开始工作区干净，无继承差异。
- Foundation 只读来源：`/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation`，核验 HEAD 与指定来源均为 `224a2d3735ca20579b1fe2603bfb228b07a51c16`；源码通过该提交的 `git grep` / `git show` 读取。
- B8 起点为 2026-11-28 20:16:28 Asia/Shanghai；本候选在首个 30 分钟核验窗口内停止，不继续等待其他卡。
- `origin` 为业务仓；`foundation` push URL 为 `disabled://aij-foundation-read-only`。未 fetch、push、修改远端 Issue/PR/Linear 或父卡依赖。

## 核验结论

在本仓业务实现及固定 Foundation 提交的 API、schema、相关 packages 中，没有找到可直接承接营销内容版本申请、独立 SysUser 复核、批准/退回与版本失效的可信业务审核 owner。存在的授权、会话、审计 owner 必须继续复用，但不能把授权事务包装器本身当成业务审核状态机。

B7 Admin 端口明确只读；Foundation 原组织维护权限也没有声明营销审核含义。因此不能在允许的新目录中安全完成本卡，不能把新增菜单、启用配置、通用 Job 或个人 AI 工作流发布当成补齐审核合同。营销发布保持现有禁用状态。

| 已有 owner / 源码证据 | 实际合同与判断 |
| --- | --- |
| 本仓 `apps/api/src/client-workspaces/admin-workspace-access.service.ts:17–44`；Foundation 同路径同 blob `609056d665ea779062d5d948b22a398d2c9021c3` | 原 SysUser 会话、当前项目、namespace、RBAC、显式 active/nondeleted 组织 Workspace grant。`scope` 只接受 `read/manage`；write 需 `manage` AND `admin.workspace.manage`。它是可信授权 owner，但未定义营销 review scope、审核申请或决定。不得将 `manage` 或 SuperAdmin 自动等同审核范围。 |
| 本仓 `apps/api/src/plugins/ai-itrade/admin-access/types.ts:4–25`、`admin-business-access.service.ts:69–92,105–130,146–169` | 仅 `marketing-ledger.view` / `trade-ledger.view`，动作只有 directory/list/detail/version/audit-read；合同明确不授予 mutation/export/file bytes。回调前后与审计后均重验原 owner，审计动作为 GET ledger 读取。不能在 read 回调里增加批准写入。 |
| 本仓 `apps/api/src/plugins/ai-itrade/admin-ledger/admin-ledger.controller.ts:15–32`、`ai-itrade-runtime.module.ts:36–54` | 已装配营销台账 Controller 与原 AdminWorkspaceAccessService，实际只有 GET 入口；不是漏接一个已有审核 Controller。 |
| 本仓 `apps/api/src/plugins/ai-itrade/business-access/types.ts:4–25`、`business-access.service.ts:16–32` | ClientRequest/MemberUser 的 view/operate/export，营销事件是任务/生成/结果保存与导出；没有审核事件。不能以 ClientMember Token 替代 SysUser，也不能让客户端 operate 自批。 |
| 本仓 `apps/api/prisma/schema.prisma:591–655`、`marketing-generation/marketing-generation.controller.ts:16–56`、`marketing-generation.service.ts:19–20,109–120` | 已保存任务版本 `(recordId, revision)` 与正文版本 `(generationId, revision)`，有来源/结果冲突保护；现有 POST 是生成申请，PATCH 是正文保存。生成成功和人工编辑不等于提交审核或批准，没有审核申请/复核状态及其原 owner 关联。 |
| Foundation `apps/api/src/plugins/aij-ai/ai-personal-workflows-graph.ts:6,90`、`ai-personal-workflow-linear-contract.ts:8–22` | 图语法接受 `human-approval`，但可执行发布合同严格限定三节点两边 start→单 Agent→end，其余抛 `Unsupported workflow publication graph`。语法节点不提供人审暂停、独立审核者、批准/退回或营销版本绑定。 |
| Foundation `apps/api/src/plugins/aij-ai/ai-personal-workflows.controller.ts:20–46`、`ai-personal-workflow-execution.controller.ts:34–66` | `/client/ai/personal-workflows` 和 `/client/workflow-executions` 属于 ClientRequest/Workspace 的个人 AI 资产与发布执行；使用 `workspace.ai.workflows.publish/execute`。不是 SysUser 营销业务审核入口。 |
| Foundation `apps/api/src/plugins/aij-payment/payment-reconciliation.service.ts:217–235`、`payment-reconciliation.controller.ts:15–35`、`apps/api/prisma/schema.prisma:69–73,819–880` | 确有支付对账差异人工处置 owner：`admin.payment.reconciliation.review`，PATCH `/admin/payments/reconciliations/:runId/discrepancies/:id/review`，project/payment discrepancy 锁、open→acknowledged/escalated、原事务审计。该表关系固定为 PaymentReconciliationRun/PaymentOrder/PaymentTransaction，没有营销内容版本、企业审核范围或申请人与被授权目标隔离合同；不能改造为通用审批或借用支付账本承载营销。 |
| 本仓 `trade-reports/trade-reports.service.ts:68–95` | 贸易“人工复核报告”是 Client 侧保存指定文档版本快照，不是独立 SysUser 审批状态机，不能以名称中的复核替代合同。 |

原 Admin 授权文件与 Foundation 的 blob 一致；没有复制或修改原源码，没有新增许可或源码公开分发授权。

## 实际命令与可复核结果

以下均为已执行的只读命令；路径相对本工作区，Foundation 命令固定来源提交。

```sh
git status --short --branch
git rev-parse HEAD
git remote -v
git -C '/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation' rev-parse HEAD
git -C '/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation' grep -n -i -E 'approval|approver|reviewer|审核|审批' 224a2d3735ca20579b1fe2603bfb228b07a51c16 -- apps/api/src apps/api/prisma/schema.prisma
git -C '/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation' show 224a2d3735ca20579b1fe2603bfb228b07a51c16:apps/api/src/plugins/aij-ai/ai-personal-workflow-linear-contract.ts
git -C '/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation' show 224a2d3735ca20579b1fe2603bfb228b07a51c16:apps/api/src/plugins/aij-payment/payment-reconciliation.service.ts
git -C '/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation' show 224a2d3735ca20579b1fe2603bfb228b07a51c16:apps/api/src/plugins/aij-payment/payment-reconciliation.controller.ts
git -C '/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation' show 224a2d3735ca20579b1fe2603bfb228b07a51c16:apps/api/prisma/schema.prisma
git -C '/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation' rev-parse 224a2d3735ca20579b1fe2603bfb228b07a51c16:apps/api/src/client-workspaces/admin-workspace-access.service.ts
git hash-object apps/api/src/client-workspaces/admin-workspace-access.service.ts
rg -n 'review|approval|permission' apps/api/src/plugins/ai-itrade/admin-access/types.ts apps/api/src/plugins/ai-itrade/admin-access/admin-business-access.service.ts apps/api/src/client-workspaces/admin-workspace-access.service.ts apps/api/prisma/schema.prisma
rg -n 'human-approval|marketing|campaign' apps/api/prisma/schema.prisma
rg -n '发布服务与审核流程|发布活动|disabled' apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.tsx
```

核心搜索命中：Foundation 审核词在 API/schema 中仅为 schema 的 PaymentReconciliationReviewer 两处、支付 service 的 reviewer 投影一处、个人 workflow 图的 human-approval 两处。另以 `ls-tree` 搜文件名并检索相关 packages：个人 workflow SDK 也只有 human-approval 图合同；扩大 approve/review 搜索还出现 approved URL/image 与 preview 等非业务审批词，定向核验后的有效候选如上表。固定 schema 中相关模型为支付对账与个人 workflow/RuntimeJob，没有营销审核 owner；这是限定源码范围内的缺口证据，不是运行测试。

开始与写文档前的 status 均 exit 0、工作区干净、HEAD 符合派工；Git 同时输出继承对象目录 `._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` 的 `non-monotonic index` 告警。本卡未清理或修改共享 Git 对象；来源 show/grep/hash 仍可读。少量首次定位使用了不存在的猜测路径和未匹配 shell glob，返回路径错误后改用 `rg --files` 定向定位，未将这些失败作为不存在审核能力的证据。

## 阻塞合同与下一步边界

1. 需要原可信审核 owner 明确提供“保存内容版本→申请→独立复核→批准/退回→变更失效”的持久状态、差异与版本冲突合同；当前没有可供业务适配挂接的 owner/port。
2. 需要原 AdminWorkspaceAccessService/B7 owner 的经审定审核范围语义：原 SysUser session AND RBAC AND 当前 project/namespace AND 显式企业审核范围；read/manage 不自动转换，普通角色不获得全企业，停用/撤销 grant 不恢复。不得在本新目录另建身份或 grant 真值。
3. 需要跨 MemberUser 申请人与 SysUser 复核者、被授权目标的可信关联与独立性规则，不能比较两个不同身份空间的字符串后宣称已防自批。
4. 原 owner 应在同一事务锁定来源/申请、重验撤权/停用/会话与范围、CAS 防重复/并发批准、对旧版本返回 409、内容变更重新审核，并用原 AuditLog 同事务写决定；审计失败全部回滚。上述均未被本卡实现或测试。
5. SQL 建议：**当前无可安全提交的 DDL/DML**。不能给 `admin_workspace_grant.mode` 偷加 review、把 manage 解释为 review、批量授予普通角色、恢复 inactive grant，或新建通用 Approval 表兜底。应先由 root 冻结原 owner 与最小合同，再决定经审定的业务版本关联/唯一性约束；本卡不输出可执行迁移，不操作数据库。

父 114/115/142/138 及 143 的完整 blockedBy 保持；本切片不关闭权限变更、共享知识或其他父卡。root 可接收本审计后释放 D 席位，另行安排原 owner 的最小合同工作；没有批准的安全合同不续写营销审核实现。

## 差异、验证与交接

- 精确差异：仅新增本 `docs/ai-itrade/execution/b8/D-candidate.md`；未创建 API/Web campaign-review 目录或任何产品占位实现。
- 产品影响：schema/migration、接口/Controller、module/route/registry、权限/会话/CSRF/审计真值、页面/AdminShell/全局样式均无变化。Foundation 文件、环境和进程均未写入。
- 发布围栏：`marketing-workbench.tsx:117–132` 仍提示审核与发布未接入，发布按钮仍为原生 disabled，未添加真实授权动作。
- 运行条件仅作源码核验：原身份模块、当前 project/namespace、active 组织/grant、匹配 RBAC 和 enabled 插件仍是必要前置；没有读取实际配置或验证其运行就绪。未读任何 `.env`/凭据/其他项目配置，未连 DB、启动/停止服务、付费调用或对外通知。
- 工具版本只读回显：Node `v24.21.0`、pnpm `10.0.0`；未安装/共享 node_modules。未运行目标单测、strict、lint、重型构建、`verify:task`、HTTP/数据库或浏览器；纯证据文档的 `git diff --cached --check` exit 0，暂存 diff 核验仅 1 文件新增 80 行。已有 B7 测试仅阅读其合同，不重报本卡通过。
- 访问地址：本卡未运行任何地址；不以既有宿主在线推断审核能力可用。
- 人工复核：按固定 SHA 重放上述命令，对照 owner 表与缺口；确认 Admin 仍只读、发布仍禁用即可复核本审计，不是批准/退回产品验收。
- 候选按正式任务名作一次本地文档提交，无 push；提交 SHA 随 worker_done 交付，不能把该文档提交标成审核代码验收通过。
- **STOP：Writer D 停止写入，仅交回只读缺口候选；root 正式验证、真实合成双身份流程、独立代码 Review 与负责人接收均未发生。**
