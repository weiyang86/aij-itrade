# IT-B9-D 当前企业业务处理工作台

Linear `865-201`；Writer Task `task_a92aa6b3fb58`；Dispatch `ctx_6818bc40f0f8`；注册工作区 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B9-BUSINESS-OVERVIEW-UI`；分支 `weiyang86/ITRADE-B9-BUSINESS-OVERVIEW-UI`；起始 SHA `6fcc009168a861767fe5f922a244d3cc8abf7b03`。前置按派工 `task_514101b43922`。范围仅本目录，候选不代表正式接收。

## 复用核对与实际差异

- 定向核对本基线 `git ls-files '*Overview*' '*overview*'` 和 `rg 'OperatingOverview|ITradeOperatingOverview'`：只有 `packages/contracts/src/ai-itrade.ts` 的 `ITradeOperatingOverviewProps` 类型、IT-002 历史组件规划；没有可导入的 OperatingOverview 函数实现。原 Admin 项目概览不是客户端企业业务概览，不以后台项目统计替代本卡。
- 直接复用 `@aij/ui` 的真实 `PageHeading`、已有 `antd` 的 `Alert/Empty`、原 `_host/side-effect-fence.ts` 与 SDK `ClientApi`；沿用 campaign-workbench 的局部蓝灰配色、原生按钮/焦点、`useSyncExternalStore` 控制器与身份 keyed 重挂载模式。没有新通用外壳、新依赖、全局样式或重复认证 owner。
- 新增 C1/C1.1 完整只读 API 类型和 SDK adapter、严格响应投影检查、内存控制器、六项真实统计卡与口径、7/30/90 天范围、Asia/Shanghai 时间、服务端总数和 20 条分页明细。0 是可点的已接入数值，null 明确未接入并展示原因，不造八卡或完整经营 KPI。
- 刷新/切窗同步清空旧统计、明细与 asOf；指标/翻页沿用原概览 asOf。sessionKey、enterprise.id、synthetic 改变立即重挂载空视图；取消旧请求并丢弃迟到成功/拒绝；当前 401/403 清空私有数据且等待宿主重验或重登。数据和身份均不进 localStorage。
- 记录打开只把已加载行的 `{kind,recordId,id,href}` 交给 `onOpenRecord`，不自行路由。白名单仅 `/ai-itrade/marketing`、`/ai-itrade/trade-documents`、`/ai-itrade/campaigns`，可附与父 recordId 精确匹配的单一 `recordId` 参数；外域、协议、hash、额外 query、错误父记录均拒绝。宿主仍必须从真实 recordId 重新授权。
- 生产源码仅 `types.ts/api.ts/model.ts/state.ts/business-overview.tsx/business-overview.module.css/index.ts`；其余为定向配置、合成测试夹具和本记录。测试夹具不由产品入口导入。

## 宿主接线合同（由总控接收）

```tsx
import { BusinessOverview, createBusinessOverviewApi } from "./_components/business-overview";

// clientApi 和 fence 采用原宿主实例；onDenied 触发原会话/企业重验。
const api = createBusinessOverviewApi(clientApi, fence, onDenied);
<BusinessOverview api={api} enterprise={enterprise} sessionKey={sessionKey}
  onOpenRecord={onOpenAuthorizedRecord} />;
```

`enterprise` 为 `{id,name,synthetic?}` 或 null；`sessionKey` 必填，无企业/空 sessionKey 不发送请求。宿主每次可信身份改变、退出、重新授权须清空上下文或更新 key，继续使用同一个真实 SideEffectFence；名称和客户端 key 不构成服务器授权。

`api.overview({enterpriseId,days,asOf?,signal?})` 请求 `GET /client/plugins/ai-itrade/business-overview`；`api.details({enterpriseId,days,asOf?,metricId,page,pageSize,signal?})` 请求 `GET /client/plugins/ai-itrade/business-overview/:metricId`。详情请求总是带当前概览原 asOf；刷新/切窗不带 asOf。每次请求仍需原 Gate/父记录 ACL；asOf 只固定时间窗，不固定权限。

响应完整字段在 `types.ts`，含 canonical UTC ISO `[from,to)`、`asOf=to`、`from=to-days*24h`、时区/可见范围/合成标记、六项 `{id,label,value,status,reason?,definition,timeField,dedupKey}` 和明细 `{metricId,items,total,page,pageSize}`。客户端校验企业、synthetic（若宿主给定）、固定指标、数值、窗口、明细行 kind/父目标，跨范围或 malformed 数据不渲染。服务器不返回用户可见数据时应明确 unavailable/null，禁止用 0 填空。

## 实际验证

本工作区独立 `pnpm install --frozen-lockfile --ignore-scripts`，Node `24.21.0`、pnpm `10.0.0`，802 个已有锁定包；未改 manifest/锁文件。定向构建原 `@aij/ui` 包仅产生忽略的 `packages/ui/dist/` 以执行真实共享组件测试，没有 Web/API 重型构建或服务启动。已读安装版本 Next 16.4.5 的 CSS/私有目录指南。

| 命令 | 结果 |
| --- | --- |
| `pnpm --filter @aij/ui build` | PASS，原共享 PageHeading 实包，产物不纳入候选 |
| `node --test apps/web/app/ai-itrade/_components/business-overview/business-overview.test.mjs` | PASS 17/17，0 skip；真实 React render/按钮 handler、SDK/fence、时间窗/分页、错误/空/null/0、跨范围 malformed、身份/迟到/取消/StrictMode、受控打开/转义 |
| `pnpm exec tsc --project apps/web/app/ai-itrade/_components/business-overview/tsconfig.json` | PASS，strict 局部及实际 SDK/contracts/ui 源码依赖，无增量文件 |
| `pnpm exec eslint apps/web/app/ai-itrade/_components/business-overview --max-warnings=0` | PASS，0 warning |
| `node --test apps/web/app/ai-itrade/_components/business-overview/business-overview.browser.test.mjs` | PASS 13/13，0 skip；9 个合成 ReactDOM 真实交互场景、1440/390 无横向溢出、Tab/Shift+Tab 返回刷新并 Enter 恰一次请求、浏览器 CSSOM 解析 focus-visible；含父测试，无服务/DB/模型 |
| `git diff --check` | PASS |

浏览器失败历史保留：首轮夹具误给新企业旧显示名，已修正；键盘动作本身生效，但焦点样式断言失败，后续 keydown 内采样确认 Orca 后台页 `document.hasFocus()=false`、`:focus=false`，不能以此判定真实前台可见轮廓。撤回未获证实的 CSS fallback，最终检查真实 Tab/Enter 行为及 CSSOM 内原 focus-visible 规则；可见轮廓明确 `NOT_RUN_BACKGROUND_DOCUMENT`。Node 首轮 16/17 的失败来自恢复用例误恢复到原503夹具，修正夹具后 17/17。没有把历史失败写成产品接收通过。

最终浏览器证据 `.artifacts/business-overview/dist/run-rfrPTW/results.json`，同目录 `1440.png`、`390.png` 已实际目视检查：六项卡、范围说明、长企业名/明细和底部分页均正常，双宽无横向溢出；文件页测试结束已关闭。先前失败记录保留在 `.artifacts/business-overview/dist/run-E3cUoy`、`run-wapCpS`、`run-wsedFB`、`run-BMF4DP`，其测试状态以命令退出码为准（早期夹具固定 keyboard 字段曾错误写 PASS，最终版本改为实际布尔结果和明确 NOT_RUN）。这些忽略的本地证据不是候选源码或真实数据。

## 影响、未测与人工验收

数据库/schema/迁移、权限真值、日志/审计、API 服务端、原 Host/公共 Gate、路由/registry、C/A/B 和旧概览均无修改；API 影响仅本目录新增只读 adapter。没有复制私有配置、凭据、依赖目录或上传目录，也没有启动真实访问地址。

未运行：正式 `verify:task`（总控专属注册/集成）、真实 HTTP/PG 复算和并发撤权、真实模型、原宿主深链/导航授权/重登联调、前台可见焦点轮廓、Web/API 全量构建。浏览器文件页仅合成组件验收，不替代以上证据。Git 持续提示原共享 object pack 的 `._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` non-monotonic index，正常对象读取和差异检查仍成功，未修改共享 Git 元数据。

总控接线后人工检查：在 1440/390 及键盘下切换三个窗口并对照后端范围；点统计、翻页始终带原 asOf，刷新重取新范围；0 可点/空列表，null 有原因且禁用；服务失败可刷新，400 提示范围失效，401/403 清空并重验；更换企业/重登当次提交立即无旧统计/记录，迟到结果不回填；打开记录只一次受控回调并按真实 recordId 授权。下游依赖本候选及 C 的业务概览服务，由总控装配 `/ai-itrade/business-overview`。

**Writer STOP：候选提交后停止本卡所有写入，交总控精确集成；不更新正式队列/registry/Linear/dev，不 push、不接续其他卡；复验失败交回原 Writer。**
