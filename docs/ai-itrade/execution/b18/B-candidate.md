# IT-B18-B 企业业务审计查询页面 / 865-262

状态：候选已完成定向检查，等待 root 精确集成与真实验收；不是正式 Done，批次保持 OWNER_CHECK_PENDING。

- Writer Task `task_af9091d800a5`，Dispatch `ctx_9f6aa8294682`，Run `run_ea85fb033593`，terminal `term_b330474f-a1f7-4dbf-bd6c-62facbcf1d21`。
- 注册 worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B18-AUDIT-UI`，branch `weiyang86/ITRADE-B18-AUDIT-UI`，起始 HEAD `af3a0bb72eb050cc6fd2636d03a192673ebac298`，起始 clean。
- 候选 **noSHA**：正式 registry / `verify:task`、执行队列及最终卡片提交归 root；本候选未以缺失正式验证的本地提交冒充已验证卡。精确 add-only 补丁 `/tmp/itrade-b18-b-candidate.patch`，仅含本记录与下述新组件目录；也可精确接收 worktree 中这两处新增内容。没有 push / PR / 远端操作。

## 实际差异与复用来源

只新增 `apps/web/app/components/ai-itrade/enterprise-business-audit/`：

| 文件 | 差异 |
| --- | --- |
| `types.ts` | 冻结四类 DTO、各自功能权限、原 SDK 端口和宿主合同 |
| `contract.ts` | 与 A DTO 一致的 ID、时间、90 天、分页和安全投影校验；原台账固定路径 |
| `api.ts` | 原 SDK 已解包端口适配；四类静态目录、列表、详情 GET，真实 AbortSignal |
| `state.ts` | 按身份生命周期取消/丢弃迟到结果、服务端授权企业选择、筛选/分页/详情/来源状态 |
| `panel.tsx` | PageHeading / AntD Form、Table、Modal、Descriptions、Pagination；桌面表格及窄屏条目 |
| `styles.module.css` | 仅组件局部换行、窄屏与 focus-visible；无外壳/主题/全局样式修改 |
| `index.ts` | 提供给原 Admin 宿主的导出 |
| `tsconfig.json` | 仅本目录 strict 检查，沿原仓编译设置 |
| `contract.test.mjs` | 消费实际 A producer，经原 SDK 校验；定向状态和安全呈现检查 |

先核对并直接接续业务仓基线 `af3a0bb` 的原 Foundation 实现：`app/components/admin-audit-logs.tsx` 的 PageHeading、垂直 Form、Table、安全详情 Modal/Descriptions、错误与总数模式；原 `admin-shell.tsx` 的身份/权限上下文；原 `admin-api.ts` 的已有 transport 能力；`packages/sdk/src/index.ts` 的 `createClientApi` / `ClientRequestFailure` / envelope parser。状态生命周期参考已迁入 `admin-campaign-leads` 的 keyed subtree、受控来源、取消/迟到丢弃；没有另建 shell、认证、授权、通用审计、通用目录或台账 owner。原平台 AuditLogs 不能直接挂载替代业务查询：其固定平台资源/动作白名单、平台 `/admin/logs` 路径与脱敏字段不同，本次只补业务筛选和投影差异。来源及仓库原许可限制保留，未写 Foundation 源仓、未新增许可推定。

没有修改公共 host/route/menu/AuthShell、permissions、schema、迁移、API owner、manifest、lockfile、registry、队列或环境文件。独立 Node `v24.21.0` / pnpm `10.0.0`，执行 `pnpm install --frozen-lockfile --ignore-scripts` 成功；没有共享其他 worktree 的 node_modules、凭据、上传目录或数据库。

## 实际 producer 证据

root 首次提供 A worktree 下 `apps/api/src/plugins/ai-itrade/enterprise-business-audit/contract-samples.json`，消息 `msg_7af5f3e58bfd`；之后 `msg_e48efad1d65a` 确认 A STOP 并已接收至业务主仓同路径。B 仅只读这些来源，没有复制 A owner 实现或自造前端样本代替 producer。

- A worktree 当时 HEAD 同为基线 `af3a0bb`、候选 noSHA；producer JSON SHA256 `c47b7bd8382c8a78f8c10e2ba2209d554f25163a9b06667158ea9b3fb5942756`；serializer SHA256 `f8431503c7458889d8a5a9a584ea0b88fa2ba2ab7a6f529b6a086ad194f7f950`。
- 测试直接读取真实 producer JSON，并在隔离子进程只读 require 实际 `generate-contract-samples.ts`，调用 `generateBusinessAuditSamples()` 与文件完全比对；不是运行其会写文件的 CLI main。真实 DTO / serializer / 原 TransformInterceptor / 原异常 filter 都参与生成。
- 样本是合成原 owner 安全投影输入，**不是 DB / HTTP 证据**。fetch stub、状态 API doubles 和 source unavailable 测试变体均仅为明确的客户端单元测试，不冒充实际 producer 或已运行产品。
- 四 kind 的 list / empty / paged / detail / failedDetail 和原错误 envelopes 均经原 SDK 实际 parser；未将分页对象当数组，未二次解包。活动 `resourceId` 是原审计任务资源，来源 `source.recordId` 是活动记录，保持两者区别。当前 producer actor 均为 `unclassified`，没有身份猜测。

## 冻结宿主合同与最小装配建议（root 独占写入）

原路由 `/admin/plugins/ai-itrade/business-audit` 的 server page 读取 `searchParams`，传入 `initialSelectors`，组件自己再次验证。数组、非法 kind/ID/时间/页码不成为可信选择；企业必须存在于该 kind 的实际服务端目录。没有全企业联合目录、没有 q 授权、没有 localStorage。

```tsx
import {
  EnterpriseBusinessAudit, createEnterpriseBusinessAuditApi,
  AUDIT_KINDS, AUDIT_KIND_PERMISSIONS, sourceLedgerHref,
} from "../../../../components/ai-itrade/enterprise-business-audit";

// 原 AdminShell 内，用原 useAdmin() 获得 session / permissions / can / refresh。
// api 必须由原 SDK createClientApi 的稳定只读 transport 创建，保留真实 AbortSignal。
<EnterpriseBusinessAudit
  api={auditApi}
  identityKey={JSON.stringify([session.user.id, session.csrfToken,
    [...permissions.effectivePermissions].sort()])}
  canReadAudit={can("admin.log.read")}
  canViewBusinessAudit={can("plugin.ai-itrade.business-audit.view")}
  allowedKinds={AUDIT_KINDS.filter(k => can(AUDIT_KIND_PERMISSIONS[k]))}
  initialSelectors={initialSelectors}
  onSelectionChange={q => router.replace("/admin/plugins/ai-itrade/business-audit?" + q, { scroll: false })}
  onAccessRejected={() => { void refresh(); }}
  canOpenSource={canOpenOriginalLedger}
  onOpenSource={reauthorizeOriginalSourceAndNavigate}
/>
```

以上是装配示意，函数 props 只能在原 client host 内传递。原 `useAdmin.request(path,method,body)` 当前不接受 signal，不能以强制类型转换传作本 API；使用原 `createClientApi(() => process.env.NEXT_PUBLIC_API_URL)`，以原 Admin 会话/权限 key 管理生命周期，GET transport 如需 header 由 host 附加原 CSRF token。B 没有自定义 fetch / cookie / JWT / CSRF / 登录实现。`onAccessRejected` 只会由当前未取消请求触发；原 `refresh` 管理会话失效与登录跳转。

`initialSelectors` 是入口初值，普通 `onSelectionChange` 的 URL replace 不应把它再用作 subtree key，否则会循环重建并重复请求；保留 URL 以便刷新/重新访问原路由后重放已验证查询。若 host 扩展浏览器前进/后退同步，应显式区分用户导航和本组件的 URL replace，不能在每个 render 中重新灌入初值。当前组件无浏览器历史监听。

API base（原 SDK 配置已含 `/api`）是 `/admin/plugins/ai-itrade/business-audit`，每个 kind 固定 `/enterprises`、base list、`/:auditId` detail；list 与 detail 都提交同一 `enterpriseId/resourceId?/correlationId?/status?/from/to/page/pageSize` 选择，只有目录不带任何 q。时间 canonical UTC，范围 `[from,to)`，默认 7 天、上限 90 天；page ≤ 10000，pageSize ≤ 50。修改输入立即清掉旧 rows / detail；查询失败保留 draft，401/403 清空目录与私有结果，允许重新验证。越页空结果按实际 total 回到最后一页，总数和显示范围均由真实分页结果计算。

原来源入口只允许下表。`canOpenOriginalLedger` 必须同时检查对应原功能权限及原 menus 中的目标路径，不从 URL 或 `available` 推断权限；`available:false` 原 reason 或未接入/无权限原因将直接禁用按钮。`reauthorizeOriginalSourceAndNavigate(source,signal)` 先请求原详情 API，确认返回原企业/原记录 ID，再检查 signal 及当前身份，最后 `router.push(sourceLedgerHref(source))`；拒绝直接抛原 SDK 错误供 B 精确显示，未确认前不得先跳转。

| kind | 原详情 GET（均另带 enterpriseId） | 固定原台账 URL |
| --- | --- | --- |
| marketing-task | `/plugins/ai-itrade/admin/ledger/marketing/:recordId?page=1&pageSize=20&enterpriseId=…` | `/admin/plugins/ai-itrade/records/marketing?enterpriseId=…&recordId=…` |
| trade-document | `/plugins/ai-itrade/admin/ledger/trade/:recordId?page=1&pageSize=20&enterpriseId=…` | `/admin/plugins/ai-itrade/records/trade?enterpriseId=…&recordId=…` |
| marketing-campaign | `/admin/plugins/ai-itrade/campaign-leads/campaigns/:recordId?enterpriseId=…` | `/admin/plugins/ai-itrade/records/campaigns?enterpriseId=…&recordId=…` |
| marketing-task-lead | `/admin/plugins/ai-itrade/campaign-leads/leads/:recordId?enterpriseId=…` | `/admin/plugins/ai-itrade/records/leads?enterpriseId=…&recordId=…` |

来源参数严格使用 `source.enterpriseId`、`source.recordId`，不是审计 ID 或 row.resourceId。`sourceLedgerHref` 只生成这四个静态路径及精确两参数，不消费任意 href。禁止在 host 中加入第二套 owner 验证规则；以上请求应调用既有 API 的授权实现。

## 验证

```sh
API_PRODUCER_ROOT=/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade node --test apps/web/app/components/ai-itrade/enterprise-business-audit/contract.test.mjs
pnpm exec tsc -p apps/web/app/components/ai-itrade/enterprise-business-audit/tsconfig.json --noEmit
pnpm exec eslint apps/web/app/components/ai-itrade/enterprise-business-audit --max-warnings=0
git diff --check
```

- 实际 A worktree producer 的定向测试 **15/15 PASS**；最终改以 root 已接收主仓 producer 再核对，**15/15 PASS**。
- strict TypeScript **PASS**；限定目录 ESLint **PASS，零 warning**；差异空白检查 **PASS**。
- 测试覆盖四类独立目录与 API、实际 envelope/error status/code、空/非空/越页/详情/failed、时间与分页边界、未知字段/原始文本拒绝、异企业/异CID拒绝、URL不扩权、原资源/来源区别、失败保留输入、取消与迟到success/401/403丢弃、身份生命周期 dispose、当前拒绝清空、安全 SSR 与窄屏/键盘实现意图。
- 首轮 14/15 失败项是同进程 ts-node experimental resolver 与 Nest 原生 ESM 加载冲突；已改隔离只读 producer 进程后通过，没有改 A 或替换 producer 数据。底层 ts-node 的 DEP0180 提示不影响测试结果。

数据库 / API 实现 / 权限 / 日志 / 模型调用：B **无写入**。无导出入口，没有 requestSummary / prompt / contact / headers / notes / 原始请求 / 快照展示。

**NOT_RUN / root 必须完成**：正式 `verify:task`、真实 SysUser/企业 grant/单域 permission HTTP 成功和 401/403/404 路径、访问审计同事务与拒绝关闭、实际来源 API 复核/台账跳转、真实 1440/390 页面和长 ID/长企业名布局、Modal Escape / Enter / 焦点返回、账号切换和撤权后的真实界面。SSR 和 CSS/源码意图断言不是浏览器验收；没有启动产品 Web/API，没有声称任何 URL 已运行；未重复重型构建或历史付费套件。

人工接收：原 Admin 进入目标路由 → 确认仅出现当前已授权业务类型 → 按其服务端目录选企业 → 默认 7 天查询并核对总数/翻页 → 精确对象/CID/结果和边界时间 → 详情安全字段及原来源 recordId → 来源拒绝、禁用原因及授权后原台账精确定位 → URL 刷新/重新访问恢复选择 → 切换身份/业务范围时旧 rows/detail 清空 → 1440/390 长 ID 换行、键盘 Enter 查询、Escape 关闭及返回触发按钮。

下游依赖：root 的正式集成 Task 必须引用本 Writer 候选 Task `task_af9091d800a5` 和 A 的实际集成依赖 ID；B 不创建或修改下游任务/registry。共享建议仅限本记录，root 完成授权装配、真实验收、正式记录和按队列原名提交。

Writer 交接：发送 worker_done 后明确 **STOP / released**，不再写入；真实页面/HTTP与公共宿主由 root 串行接续。

## Root精确接收与页面修正

2026-12-01：明确STOP、退出及释放后接收精确patch（SHA256 39991f699a29e3b7d5b7b873632af6b1f0088b0f5c17b2453559d685cf7a9caf）。实际原生页面发现React effect重放清除URL初选企业，root在交接后修复activate仅重新验证原URL选择器，绝不恢复旧结果/来源，并补迟到详情隔离回归；加载Spin容器改为合法div，消除p/div警告。正式IT-044-C `run-BiAZWz` PASS：16项实际A producer/SDK/状态检查、strict及lint。原生页面已读取真实212条活动审计；最终键盘、来源、1440/390及同HEAD证据归M卡，负责人状态仍OWNER_CHECK_PENDING。共享registry与公共宿主由M1独占提交。
