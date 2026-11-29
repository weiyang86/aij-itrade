# IT-B10-C Admin授权企业概览与报告台账

候选交接，未作正式集成验收。Linear 865-204；Run `run_ea85fb033593`；Task `task_f1ba3cb76964`；Dispatch `ctx_2d4ee05b9bc7`；唯一 Writer 工作区 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B10-ADMIN-OVERVIEW`，分支 `weiyang86/ITRADE-B10-ADMIN-OVERVIEW`，起点 `411580aa71b415669c0847914bacf717be3730ed`，B9 前置 `task_06c18e92171f`。候选 SHA 由最终 worker_done 回传；本文件随候选提交定位。

## 复用与本次差异

- 复用当前业务仓的 `business-ledger` 请求、目录、列表/详情/审计接口，以及 Foundation 已迁入的 `@aij/ui` PageHeading、Ant Design 控件和 `admin-table-panel` 样式；无 Foundation 写入或通用后台新 owner。
- 冻结原型只读参考 `docs/ai-itrade/baseline/AIJ-Foundation-AI-iTrade-Admin.html:5760`，B9 交接参考 `docs/ai-itrade/execution/BATCH-20261129-B9.md`。本卡只装配有真实来源的两项业务记录总量，其他统计明确未接入，不代表 118/127 完成。
- 新 `business-overview/` 导出 `AdminEnterpriseOverview({ request, identityKey, allowedKinds, onOpenLedger, onDenied? })`。`request` 使用原 `LedgerRequest`；`allowedKinds` 只接受 marketing/trade；回调目标为 `{ kind, enterpriseId }`；`onDenied?: () => void` 仅通知。
- 两个功能分别 GET 原 `/plugins/ai-itrade/admin/ledger/:kind/enterprises`，仅该功能目录含所选企业才 GET 原列表 `?enterpriseId=...&page=1&pageSize=1`，使用服务器 `total`。企业选项并集不授予另一功能权限；没有调用全局统计或新 API。两卡文案均为“当前有效记录总量”，无近 30 天推断。
- 真实空列表才显示 0；无权限、目录不含企业、未接入、错误及加载期间均为 null/“—”及原因。401 清除全部 scope，403 清除拒绝功能的目录和数量；不呈现服务端原始错误。
- 身份/权限变化重建会话组件，request 引用变化在 render 中创建空 store；企业切换/重新验证同步清除旧数值，用目录/数量 ticket 丢弃迟到成功和拒绝响应。`onOpenLedger` 仅能取当前功能已验证目录及已成功 total 的目标。
- 原 `business-ledger` 新 optional `initialEnterpriseId`（store 第三个参数）。只在当前 kind 的原目录精确匹配才初选；目标不存在时不发列表请求、不自动选另一企业，并显示明确无权信息。默认未传行为兼容；目标 prop 变化重建会话。保留列表、详情、历史分页及关联审计交互。
- 后端 `admin-ledger/queries.ts` 的贸易 history 从原 v1 报告扩展为独立 v1/v2/v3 分支。每支重绑原 parent record、project、enterprise、Workspace、企业及记录 active、所保存 source version；v1 SQL 语义和输出字段保持。
- v2 按保存快照 recognition ID/Run/Trace/Prompt/源版本/人工复核版本读取原 recognition、原源/复核版本，并验证原 Run/Trace 归属及成功状态。v3 按报告保存的 `analysis_id/analysis_revision` 和快照读取原 analysis 及确切人工版本；不取最新人工版本替代历史，可带同样验证的 recognition 引用。不存在/不匹配的来源不进入报告历史。
- SQL 只构建 reportId/format/formatVersion 与适用 recognition/analysis 引用；Service 再固定白名单投影，拒绝不合法引用。无原 JSON spread、文件字节/存储路径/导出 URL。UI 仅展示这些元数据；报告 body 中未知 text 不渲染。

## 接收合同

Root 在公共宿主输入原 `effectivePermissions` 派生的 allowedKinds 与真实 SysUser session identityKey/原 request，不改变 restricted/project 语义。概览 `onOpenLedger` 由 root 导航到原 `/admin/plugins/ai-itrade/records/:kind` 并携带企业参数；root 从 URL 校验读取后把 `initialEnterpriseId` 传入原 BusinessLedger，本卡未改任何页面/公共宿主。

报告 body 的附加白名单如下；外层 HistoryItem.sourceRevision 仍为报告选定的原源版本。

```ts
recognition?: { id, sourceRevision, reviewedRevision, runId, traceId, promptVersion }
analysis?: { id, revision, sourceRevision, runId, traceId, promptVersion, confirmedBy }
```

这里的成员 ID 仅是原保存业务来源引用，不是新的 Admin 认证或授权真值。Admin 始终只经原 SysUser/grant owner 读取；无下载/导出/编辑权扩张，无新文件 endpoint。

## 本地验证

Node `v24.21.0`、锁定 pnpm `10.0.0`；本工作区独立 `pnpm install --frozen-lockfile --ignore-scripts` PASS（802 包），未共享 node_modules。`node scripts/prisma-schema.mjs generate` PASS：只在本工作区生成 Prisma Client，使用脚本固定的不可连接编译地址，不读 env、不连接数据库。

| 命令（从仓根执行，注明例外） | 实际结果 |
| --- | --- |
| `cd apps/api && node --test -r ts-node/register src/plugins/ai-itrade/admin-ledger/admin-ledger.test.ts src/plugins/ai-itrade/admin-ledger/plugin-routes.test.ts` | PASS，19/19 |
| `node --test apps/web/app/admin/plugins/ai-itrade/_components/business-ledger/business-ledger.test.mjs apps/web/app/admin/plugins/ai-itrade/_components/business-overview/business-overview.test.mjs` | PASS，20/20 |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/admin-ledger/tsconfig.json --noEmit` | PASS |
| `pnpm exec tsc -p apps/web/app/admin/plugins/ai-itrade/_components/business-ledger/tsconfig.json --noEmit` | PASS |
| `pnpm exec tsc -p apps/web/app/admin/plugins/ai-itrade/_components/business-overview/tsconfig.json --noEmit` | PASS |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/admin-ledger apps/web/app/admin/plugins/ai-itrade/_components/business-ledger apps/web/app/admin/plugins/ai-itrade/_components/business-overview --max-warnings=0` | PASS |
| `git diff --check` | PASS |

测试覆盖异目录/不同功能权限、真实空与未接入/拒绝区分、旧目录/企业/total 响应丢弃、401/403、精确目标企业及默认兼容、元数据白名单/不合法来源、原 source/detail/audit 交互。API 测试采用原 access-port fixture 并检查生成 SQL，不是实际 PostgreSQL 执行；组件测试为 store 与真实组件静态渲染，不是浏览器实测。

Git 命令持续输出原共享对象目录 AppleDouble `._pack-...idx` 的 non-monotonic index 警告，命令 exit 0，未修复/删除原对象或改动其他 Writer 范围。未观察到目标测试、strict 或 lint 失败。

## 未测、影响与 STOP

没有执行 DB、HTTP、模型、运行主机或任何真实收费请求，没有读取私有配置；本工作区没有启动可访问的新页面。数据库/schema/迁移、Controller 注册、权限码、AdminAccess、公共 Runtime、registry、锁/env、AdminShell/ProjectHost/globals、原 admin-overview、正式队列均未改动；不 push。

Root 尚需精确接收并运行正式 `verify:task` 与真实验收：两企业/不同 grant、目录与 total SQL 复算、匿名 401/无权 403/撤权停用、v1/v2/v3 旧报告及后续新人工版本、确切企业深链失败/成功、原关联审计、刷新/重登、request/身份/权限变化、1440/390 与键盘。特别需要在 PostgreSQL 执行新增 UNION/LATERAL 查询后才能宣称报告历史真实通过。

人工顺序：进入 Admin 企业概览→逐企业核对两项总量→打开对应功能台账并核对企业初选→打开记录→选 v1/v2/v3 报告核对原 Run/Trace/Prompt/人工版本引用→读取原关联审计；移除目标功能 grant 或停用后重新请求应拒绝并清空，不显示另一企业伪装成功。

Writer 在候选交付后明确 STOP；无后续写入、无额外任务、无独立复核声明。候选状态等待 root 正式集成和负责人检查，未宣称卡片/父卡验收完成。
