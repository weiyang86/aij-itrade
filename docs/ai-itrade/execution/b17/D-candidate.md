# IT-B17-D Admin活动与线索台账页面

- Linear865-257；Run `run_ea85fb033593`；Task `task_43e3447da025`；Dispatch `ctx_f20881dad1ea`。
- Sole Writer：本 Worker；注册本地 Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B17-ADMIN-CAMPAIGN-LEADS-UI`；分支 `weiyang86/ITRADE-B17-ADMIN-CAMPAIGN-LEADS-UI`。
- 开写前已核对 clean、remote、注册关系及精确本地 dev 基线 `ff0360e6624081508352d0d44870e4f47defe025`，未改用 origin/dev。
- **CANDIDATE_READY / STOP**：仅候选模块验证通过，不代表 integrated Done、CODE_VERIFIED 或负责人接收；正式 verify:task、队列/registry、dev 集成与卡片提交由 root 执行。本 Worker 未提交、push、PR、merge、部署，未移除任何父卡依赖。

## 精确差异与复用

仅新增 `apps/web/app/admin/plugins/ai-itrade/_components/admin-campaign-leads/` 的 12 个文件及本文：

| 文件 | 内容 |
| --- | --- |
| `types.ts` | C 原 wire 类型的定向转录及可信宿主 props/API/source callback 合同 |
| `api.ts` | 原 useAdmin.request 的只读 SDK，准确路由/query/反序列化 |
| `contract.ts` | 字段 allowlist、ISO/ID/枚举/nullable、分页/范围/版本匹配与固定掩码校验 |
| `state.ts` | 按功能独立目录、企业选择、列表/详情/审计页码与请求世代，身份销毁及晚到响应隔离 |
| `admin-campaign-leads.tsx` | 活动/线索台账、来源详情、安全审计元数据、空/加载/拒绝/错误及焦点恢复 |
| `admin-campaign-leads.module.css` | 复用已迁入 Foundation 台账 panel/type/token 和窄屏列表模式的局部适配 |
| `index.ts` | 宿主稳定导出 |
| `tsconfig.json` | 原 Web strict 配置的 scoped 检查 |
| `fixtures/producer-wire-samples.json` | C 真实 serializer 输出的冻结样本，含原 envelope |
| `producer-provenance.json` | 精确来源 hash、基线与证据分类 |
| `admin-campaign-leads.test.mjs` | 19 项目标测试，包含只读执行真实 producer serializer 的消费比较 |
| `browser-fixture.mjs` | 原组件/SDK/AntD/theme/CSS 的合成浏览器预览，不注册产品路由 |

复用已迁入业务基线的 `@aij/ui/PageHeading`、`admin-table-panel`、Admin theme 和 AntD `Table/Select/Descriptions/Modal/Pagination/Alert`；局部布局延续 `admin-access-review`、`enterprise-ledger`，不新建 AdminShell、导航、主题或认证/授权 owner。Next `use-client` 指南已从本工作树独立安装的实际版本读取。没有访问原 Foundation、其他产品、凭据/private .env、数据库、上传目录或共享 node_modules；使用 Node `v24.21.0` / pnpm `10.0.0` 独立 frozen 安装，manifest/lockfile 未变。

## 真实 producer → consumer

C Task `task_9f9f876f9b3c` 已 STOP，来源目录只读：
`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B17-ADMIN-CAMPAIGN-LEADS/apps/api/src/plugins/ai-itrade/admin-campaign-leads/`。
来源仍基于同一 `ff0360e6`，新增候选尚无独立 commit，故按文件 SHA256 冻结：

| 来源 | SHA256 |
| --- | --- |
| `contracts.ts` | `5382e0d6072f45cd3b479420aadae7f41e19405db9911824d82698ad3c120376` |
| `serializers.ts` | `1c093ce8a11179a402e518d8bce198722cd036ddf8e9a3833036ee491a701003` |
| `contract.samples.ts` | `23d2f178e25bbb6f9a3e8c1b7160cfde091b175fc390f537f178f7a0b0d7a0b6` |
| `.artifacts/producer-samples.json` | `971732ccf189b3242783f7bbf63fd64664e00f901c8e679c42658913c4431be5` |

目标测试实际执行 C `producerSamples()` 和 `auditMetadata()`，再比较冻结样本与消费解析。**这些是合成 SQL row 输入经过真实 producer serializer 的证据，非真实 DB 或 HTTP 成功证据。** 状态竞争测试和浏览器请求适配器是明确的 doubles。生产模块没有跨工作树 import，测试默认读取本仓 `apps/api/src/plugins/ai-itrade/admin-campaign-leads`；当前独立 D worktree 仅通过显式 `API_PRODUCER_ROOT` 指向 C 的只读源码。

合同差异已告 root：实际 `enterprises?kind=campaign|lead` 返回 `{projectId,enterprises:[{id,name,synthetic}]}`，不是分页目录；分别读取，绝不取两功能授权并集。列表与审计固定请求 `pageSize=20`，独立 `page/total/items`。原 request 已解包 data，SDK 不二次解包，也不改写 AuthException、RequestFailure 或普通 AbortError 为 401。

Campaign 显示当前任务版本与选定 task/generation/result/campaign 版本，原 review 的 `pending|approved|returned`，原 publication 的 ID、reviewId、campaignRevision、时间；`historicalState` 与 owner `currentValidity` 分开，unknown 明示未知。Lead 详情只接受 `{lead}`，严格只允许 `***`、`***@***`、null 联系人，保留原 campaign/publication/task 引用及跟进状态/操作者/时间，不请求或嵌入 parent 正文，不显示跟进 free text。所有内容由 React 作为文本渲染，无 wire URL 或任意 HTML。

## root 最小装配建议（候选未越界实施）

从模块 `index.ts` 导入 `AdminCampaignLeads`、`createAdminCampaignLeadsApi`、`ADMIN_CAMPAIGN_LEADS_PATH`；传入原 `useAdmin.request` 创建 SDK。原 request 负责 `/api`、envelope、CSRF/session/auth；组件必须由原 client AdminShell/useAdmin 宿主挂载。

```ts
type Props = {
  api?: CampaignLeadsApi;
  identityKey: string; // 原 SysUser + session + 全部有效权限版本；变化必须换 key
  allowedKinds: readonly ("campaign" | "lead")[];
  canViewCampaigns: boolean; // 原 can("plugin.ai-itrade.campaign-ledger.view")
  canViewLeads: boolean; // 原 can("plugin.ai-itrade.lead-ledger.view")
  initialKind?: "campaign" | "lead";
  initialEnterpriseId?: string;
  initialRecordId?: string;
  canOpenSource?: (source: SourceReference) => boolean;
  onOpenSource?: (source: SourceReference) => void;
};
```

root 计划两单 permission 路由 `/admin/plugins/ai-itrade/records/campaigns` 与 `/admin/plugins/ai-itrade/records/leads`，分别 `allowedKinds=["campaign"]` / `["lead"]` 与相同 initialKind，权限仍逐功能检查，不做 union guard。初始 enterprise/record 只在本功能目录验证后读取；两个功能同时允许时，企业选择和列表/审计页码独立。失败保留企业 ID 和列表页码，清除旧内容；401 清全部功能内容、403 清本功能内容，旧请求不可回填。身份/会话/有效权限或初始深链变化重新建立组件内存会话，兼容 React Strict effect replay。

`SourceReference={kind:"marketing-task"|"marketing-result"|"campaign-review"|"campaign-publication",enterpriseId,id,revision?}`；无 callback 时仅显示原稳定 ID。仅 `onOpenSource` 存在且 `canOpenSource(ref)===true` 才显示按钮；root 必须核对来源自己的实际权限，并通过同 host 白名单深链或可信回调导航，不能取 wire 任意 URL，也不能以 lead 权限跳取 campaign 正文。未接可信导出合同，导出按钮固定禁用，未伪造统计/全局总数/独立客户数。

## 验证结果与分类

```sh
pnpm install --frozen-lockfile
API_PRODUCER_ROOT=/Users/lei/orca/workspaces/aij-itrade/ITRADE-B17-ADMIN-CAMPAIGN-LEADS/apps/api/src/plugins/ai-itrade/admin-campaign-leads node --test apps/web/app/admin/plugins/ai-itrade/_components/admin-campaign-leads/admin-campaign-leads.test.mjs
pnpm exec tsc -p apps/web/app/admin/plugins/ai-itrade/_components/admin-campaign-leads/tsconfig.json
pnpm exec eslint apps/web/app/admin/plugins/ai-itrade/_components/admin-campaign-leads/*.{ts,tsx,mjs} --max-warnings=0
node apps/web/app/admin/plugins/ai-itrade/_components/admin-campaign-leads/browser-fixture.mjs --build-only
```

均通过：19/19 目标测试，scoped strict、scoped lint 零错误/警告，组件预览子集打包通过，未运行重型产品 build 或历史全套测试。独立安装仅复用包缓存并复制到本工作树；pnpm 默认跳过 Prisma/Nest 等依赖 build scripts，未执行数据库/引擎初始化。

曾对整个目录直接运行 eslint，误包含新生成 `.artifacts/app.js`/loader 而失败；改用上面的明确源码 glob 后通过，未修改全局 lint 忽略规则。预览截图需等待 AntD 动画结束；已丢弃动画中间帧。

Orca 原浏览器实看合成组件：1440×1000 列表、390×844 列表/活动详情/线索详情；128 字符 ID 换行，390 下 document scrollWidth=390，活动/线索 modal width=374、body scrollWidth=clientWidth，无横向溢出。键盘 Enter 打开详情、Tab、Escape 关闭并恢复可见触发按钮（2px outline），Select ArrowDown/Enter；非空/空、503、403 与单 lead 权限预览均核对，失败保留 enterprise ID 且旧记录不可见。单 lead 详情只发 lead 目录/list/detail/audit 请求，无 campaign parent 请求或来源动作。安全审计为空时隐藏分页，避免显示 1/0。

忽略证据位于模块 `.artifacts/`（测试输出、截图、浏览器日志、git stderr）；不纳入候选 diff。**预览地址 `http://127.0.0.1:3787` 曾真实启动，仅为合成组件预览，交接前停止；原 Admin 页面未在本工作树集成运行。**

## 未运行、边界与人工验收

- NOT_RUN：root 正式 `verify:task`、原 Admin route/guard/controller/request 全链路真实 HTTP、数据库查询、真实原 owner currentValidity、真实审计落库及成功/401/403/404/409/503 页面路径；由 root 串行集成后补齐。
- 未修改 routes/host/AdminShell/共享 styles、permissions/menu/registry、owner、schema/migration/SQL、manifest/lockfile、env、正式队列/dev；本候选无数据库、写 API、权限或日志行为新增。
- 集成后，用 campaign-only、lead-only、双权限账号核对两个独立目录与企业 grant；分别验证非空/空/详情/审计、历史发布仍为 published 但当前 unknown/invalid，lead 联系字段固定掩码、parent 正文单独拒绝；跨企业/身份/撤权时旧响应不出现。
- 在 1440/390 与键盘下核对长 ID、来源精确版本、深链 initialEnterpriseId/initialRecordId、原 source own-permission、Escape 焦点恢复和禁用导出；重载后必须从原 API 重新读取。
- 下一依赖为 C producer 精确接收及 root 两单权限路由/原来源回调装配；保留正式父卡 145/147/143/156/120 范围与 blockedBy。

Writer 已停止写入，候选交 root 接收；本地无已验证卡片提交，最终正式提交标题必须逐字为 **IT-B17-D Admin活动与线索台账页面**。

Root接收：Writer明确STOP/released，按12源码/fixture+本文共13文件白名单复制，未伪造Worker候选Git SHA。正式IT-039-C/run-OhlGYY PASS（19目标/strict/明确源码lint）。root原授权宿主、DB/HTTP/native仍由M执行，不提前Done。
