# IT-B9-B 贸易分析页面与报告来源适配

候选范围：Linear865-199 / task_f033d342d19a / ctx_11f5d04ff2ec。
起始业务 SHA：`6fcc009168a861767fe5f922a244d3cc8abf7b03`。
来源为此 SHA 已提交的文档、识别、报告及 SideEffectFence 实现；未复制原 Foundation 代码，未变更许可声明。

## 本次差异

- 新目录导出 `AnalysisPanel`、`createTradeAnalysisApi` 和 C1 类型；界面复用现有 workbench 样式，只增加本目录 CSS Module。
- 原 `TradeDocumentsPanel` / `documents-types.ts` 增加可选 `analysis` 配置；无配置不启用动作。原文档 owner 读取的历史版本可被选为分析输入，不把未保存草稿当作服务器版本。
- 服务器 `AnalysisDetail.source` 是详情与引文校验的唯一源；不能用当前文档替换历史源。原模型建议、Run、引用及已保存人工版本分别展示，所有观察/资料缺口/物流条目都显示待核实。
- 人工编辑只提交摘要、固定 ID/kind 的标题与说明；每次显式确认按 `expectedReviewRevision` 追加。409 保留输入，显式读取最新分析后继续确认；读取历史人工版本不会替换编辑草稿。
- list/detail/submit/refresh/review/reviews/reviewVersion/report 均受控制器生命周期 fence 保护；原 SDK adapter 复用 SideEffectFence、AbortSignal 和原拒绝回调。不存储身份、原文或编辑内容到浏览器持久存储。
- 未确定请求复用同幂等键，另建请求需要显式操作；refresh 只读取原 Run。输入检查覆盖 UTF-8/UTF-16 和合计上限，不截断原文。
- 原 reports-types/source/state 与详情组件增加 v3 读取；原 v1/v2 标题、创建输入、下载 owner 与 fixture 保留。未使用的原 reports-model 未改动。
- API 唯一新文件为 `apps/api/src/plugins/ai-itrade/trade-reports/analysis-snapshot.ts`；只有纯投影，没有 Controller、Service、存储或授权 owner。

## 总控接入合同

`createTradeAnalysisApi(clientApi, originalFence, onDenied?, originalReportsApi?)` 接收原 SDK。
前三个参数与原 recognition adapter 一致；可选第四参数只借用原报告 owner 的 `create`。
未提供第四参数时分析报告保存按钮禁用。它调用原 `/reports`，提交：

```ts
{ enterpriseId, sourceRevision, analysisId, analysisRevision }
```

`AnalysisPanel` props 与 C1 一致。`api.createReport?` 是借用原报告 owner 的可选桥，不是新增分析报告 API；其余七种方法按 C1 原路由发起。
原 `TradeDocumentsPanel.analysis` 接收 `{ api, executeAllowed, readRunAllowed, onReportCreated? }`。
报告创建成功仅在 identity fence 仍有效时触发 `onReportCreated`；原报告历史可显式刷新并独立授权下载。

总控原 ReportService 调用 `buildAnalysisReportSnapshot(base, analysisProjection)`：

- `base` 为原 owner 的 enterprise/source/createdBy/createdAt/format 内容，可带原 recognition。导出的 `AnalysisReportBase` 为结构类型，不反向依赖原 Snapshot union，方便原 types 接受 v3。
- `analysisProjection` 精确包含 `{ id, sourceRevision, runId, traceId, promptVersion, suggestion, review }`，`review` 包括 revision/confirmedBy/confirmedAt。应从 A 的 `readConfirmedInScope` 在原报告事务内取得，先由原 owner 做 scope/记录/源/人工版本绑定。
- 纯函数再次校验源版本、支持文档类型、UTF-16 精确引文/出现次数、固定人工条目和长度，输出白名单 v3；不会读取模型、文件、数据库或执行授权。无效投影抛 `TRADE_REPORT_ANALYSIS_SOURCE_INVALID` 409。
- 原 recognition 继续调用原 `projectRecognition`。v1/v2 base 与输入均不修改；v3 不包含原文件字节或可下载 URL，只保留原独立授权引用。
- 原 ReportService/DTO/types、v3 幂等唯一性和不可变约束仍由总控接入，本候选未修改。

## 验证结果

Node `v24.21.0` / pnpm `10.0.0`；本 Worktree 独立执行 frozen install，未共享 node_modules。
构建 contracts/sdk/ui 的本地声明与运行输出后验证；产物未纳入候选。
使用仓库 `node scripts/prisma-schema.mjs generate` 只生成类型：该脚本使用端口 1 的编译占位地址、跳过环境文件，未连接数据库或改动 schema。

```sh
node --test apps/web/app/ai-itrade/_components/trade-workbench/trade-analysis/analysis.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/trade-reports.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/recognition.test.mjs
pnpm exec tsc --noEmit --incremental false -p apps/web/tsconfig.json
pnpm exec tsc --noEmit --incremental false --strict --skipLibCheck --esModuleInterop --target ES2022 --module commonjs --moduleResolution node apps/api/src/plugins/ai-itrade/trade-reports/analysis-snapshot.ts
```

结果：66/66 通过（新增分析目标 13、原报告含 v3 21、文档 16、识别 16）；Web 全量 strict 类型与 API 新文件定向 strict 通过。
全部本卡 TS/TSX/MJS 文件定向 ESLint `--max-warnings=0` 通过，`git diff --check` 通过。
目标测试为异步 API substitute、纯函数和 SSR，覆盖服务器历史 source、人工版本追加/历史、409、全部迟到响应、撤权/重登、SDK fence、未知/失败 Run、原 v1/v2 与混合 v3 历史/导出及转义。
本地 CSS 有 390 宽度规则、原生标签与显式 aria-label/focus 样式；这不替代浏览器两宽和真实键盘验收。

## 影响、未测与 STOP

没有数据库、迁移、schema、环境、全局依赖/样式、registry、路由、父 Host、原 ReportService/DTO/types 或公共 Gate 修改；未增加独立日志/审计 owner。
没有启动 API/Web 服务，没有可声明已运行的访问地址；没有 DB、真实 HTTP/模型、浏览器 1440/390、键盘或真实文件下载验收。
未执行总控独占的正式 `verify:task`，候选不代表 CODE_VERIFIED 集成或负责人接收。

总控接收候选后：接入 A/原 Report owner/Host/Gate，执行正式注册验证与真实成功/拒绝路径；选择历史源、同步原 Run、连续保存两个人工版本、409 保留输入、旧人工版本 v3 报告、混合旧报告下载、企业切换与重登，并检查 1440/390 与键盘。
本 Writer 交回精确候选后 STOP，不改正式队列、不推送、不继续联调或数据库操作。
