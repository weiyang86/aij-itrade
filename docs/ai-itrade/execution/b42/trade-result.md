# IT-064-A 贸易文档报告与流程候选

## 总控接收与真实验证

总控在 Writer 明确 STOP/clean 后精确接收候选 `7cb00201a3096f4f423e9384f15c13ba373acba5`，未将其他范围差异暂存到本卡。正式 `pnpm verify:task IT-064-A` **PASS**，证据 `.artifacts/verification/IT-064-A/run-0DL8bF`（隔离环境前置及 API、Web、真实报告证据三步）。状态 **CODE_VERIFIED / OWNER_CHECK_PENDING**，不冒充负责人正式接收。

真实 HTTP 直接复现：原文档版本 1 的分析源键序为 documentType/text/fields，版本源为 text/fields/documentType；结构等价但旧字符串比较失败。修复后由原 TradeReportsSession 与原 API 保存报告 `18f9fab3-7fea-412a-8d8a-9ed4cedeb1e3`，沿用原成功分析 `02c427c5-784d-49dd-b62c-b0920a16a9db` 和原人工版本 1；未重做分析、未追加人工版本、未改原文或旧失败结果。匿名 401、其他企业账号 403 通过。

真实生产页面原生步骤操作、保存报告与 Word 下载通过；再次保存复用同一不可变报告。桌面 1440 与手机 390 宽度各检查经营、风险、报告，共六张截图，无横向溢出或客户端异常。实际下载 Word 经原接口验证和 bundled renderer 渲染，逐页查看四页：封面、摘要、经营与风险、来源均可读，无截断。初次渲染缺中文字体未记通过，复用既有项目 fonts.conf 后完成最终四页检查，失败产物保留。原账号登录通过。访问本机 `http://127.0.0.1:4775/ai-itrade/trade-documents`；服务器未部署。

本卡复用原分析/report 服务、权限、审计、Word 渲染及文件 owner；API、schema、权限定义无新增。真实验收证据位于 `.artifacts/itrade-test/B42/report-{diagnostic,save,verify,word}.json`、`trade-ui.json`、`screens.json`、`word-review.json`。统一新批构建封存包含其他独立知识对话候选，后续知识侧修正不改变本卡已核验的 Web/报告 owner；总体 IT-064-M 仍需完成最终集成门禁。

人工验收：打开该文档，进入经营分析查看现有结果，核对风险后到保存/导出，点击“保存报告”和“下载 Word 报告”。源内容确实变化时，旧分析仍不能冒充新版本成果。

- Writer：本 Orca Worker，唯一局部写入者；不派生 helper。
- Worktree：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/b42-trade-report`。
- Task：`task_cb1d5643990c`；Dispatch：`ctx_33093808541d`；terminal：`term_d2c9a093-181f-40a4-9321-2bfb97f66fb2`。
- Orca 创建起点：`4fbb1d4630f7d3fba88772ef407a99d43c718f1f`，干净子分支 `weiyang86/b42-trade-report`。
- 实际开发起点：`0acedbf616e698588abaccb319a775bca60d5312`。总控通过 `msg_352eb2bf2cc9` 明确授权在本干净子分支执行 `git merge --ff-only`；已成功快进，未 reset、clean 或 checkout，未改根 dev。
- 合同：子工作区无未提交合同，已只读读取根工作区 `docs/ai-itrade/execution/b42/contract.md`；本卡 4h 上限。
- 已读根与 Web AGENTS、frontend-design、orchestration/orca-cli，以及独立安装 Next 的 CSS、私有目录与客户端组件文档。

## 定向审视与实施依据

既有 UI 沿用蓝色业务设计：蓝 `#1763bc`、深蓝 `#173b60`、辅助文字 `#54708e`、浅蓝 `#eaf4ff`、边线 `#dce8f4`、白色结果区；字体继续原系统中文/西文字体，标题、正文和数据沿用现有层级。步骤是真实五步业务序列；主区为分析/风险结果、报告预览与两个主动作，历史、来源、人工更正与技术追溯折叠。不会重做外壳、换字体或增加依赖。

源码确认：报告保存仅查第一页，按 `JSON.stringify` 比较完整 draft，可能将同一正文不同对象键序误判；报告默认最新源，没有接续正在查看的分析。既有模型层字段投影已消除对象键序影响，优先复用其业务字段比较方式；服务端 `parseDraft` 已规范化键序，无需新增后端 owner。

## 实际差异与边界

- `model.ts` 从原 `matchingTradeResults` 抽出并复用既有 `fieldSnapshot` 投影，提供 `sameTradeDraft`：正文、分类、字段 ID/标签/值/人工来源和数组顺序逐项精确比较，仅忽略对象键序，不 trim 或归一化正文。
- `trade-analysis/saved-result.ts` 在原分析 owner 的前端区域集中查找已存结果。每次查找最多 5 页/100 条摘要及 20 次详情；失败/等待条目不会遮住后面的有效结果，成功但无建议、建议/引文无效时继续有界查找，失权/服务失败和跨作用域响应直接拒绝。显式选择分析时只读该 ID，不回退借用别的结果。无 refresh、submit、模型执行或新账本。
- `reports-state.ts` 与原分析 controller 复用上述查找及比较。报告默认接续当前查看的分析与来源；无显式分析时只查当前已保存源。保存前重读详情，已有 review 直接复用；无 review 时仍经原 CAS review 接口保存一次草稿，再由原报告接口保存不可变快照。返回报告的源正文也必须一致。原六参数构造调用兼容，仅追加可选第七参数 `{ revision, selection }`，已向总控记录说明。
- 分析已有有效结果时主区展示结果，经营/风险保持同一 controller。`succeeded` 但尚无 suggestion 的“继续原分析请求”只读取原请求；只有明确“重新分析”动作才新建请求。新付费请求响应未确认时，报告保存保持阻止，不能静默退用旧成功结果。
- 报告主区集中当前成果预览、“保存报告”和“下载 Word”；版本、历史、原文、人工字段、原人工更正/版本入口、技术追溯、其他导出折叠；默认正常文本不显示 Run/Trace/Prompt/绑定/JSON。沿用原蓝色设计与 CSS，无外壳或样式系统重做。
- 报告会话在权限、身份、来源待处理状态变化时取消旧操作链；迟到的详情/review/create 不继续写或发布，迟到 Word 不进入下载 sink。401 清空新增分析缓存及原报告/版本缓存。原 dirty、来源引用、人工更正、原服务权限与 SideEffectFence 不被绕过。

仅修改 20 个 `trade-workbench/**` 局部源码/测试文件及本记录，未修改 API、公共宿主/路由/module、registry、正式队列、schema/迁移、依赖/锁文件、配置、RAG 或 PDF 独立导航。没有新增服务端接口、数据库结构、权限、审计或模型真值 owner；原 review/report 接口的请求次数仅来自用户明确保存，已有 review 不重复追加。

## 验证命令与结果

1. `pnpm install --frozen-lockfile --ignore-scripts`：通过，锁文件未改；当前物理 `node_modules` 位于本 Worktree，未链接共享目录，未复制环境或凭据。Node `v24.21.0`，未运行安装脚本。
2. `node --test --test-timeout=15000 apps/web/app/ai-itrade/_components/trade-workbench/{b42-report-link,trade-reports,b35-workflow,trade-workbench,trade-documents,recognition,document-introduction}.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/trade-analysis/analysis.test.mjs`：135/135 通过，日志 `/tmp/b42-target-final.txt`。其中新增 16 个 B42 定向测试覆盖真实键序形状、正文/字段/顺序变化拒绝、分页、无效/缺失 suggestion、待处理/失败/未知状态、跨企业/文档、上限、显式历史来源、CAS、服务失败、401 清缓存、各 await 阶段迟到保护和主操作门禁。
3. `pnpm exec tsc --noEmit -p apps/web/app/ai-itrade/_components/trade-workbench/tsconfig.source-check.json`：通过。
4. `pnpm exec eslint apps/web/app/ai-itrade/_components/trade-workbench --max-warnings=0`：通过。
5. `node --test --test-timeout=120000 apps/web/app/ai-itrade/_components/trade-workbench/b35.browser.test.mjs`：B42 主流程 1/1 通过，1440/390 宽度、步骤当前位置、同一分析结果、保存与 Word 主动作原生键盘操作、默认隐藏技术文案、无横向溢出。证据 `/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/itrade-b35-components-SA8QIX/evidence.json`；已人工查看桌面与手机截图。此测试下载字节为合成占位，仅证明原组件的操作链与 sink 调用，不代表真实 Word 内容验收。
6. `node --test --test-timeout=120000 apps/web/app/ai-itrade/_components/trade-workbench/workflow.browser.test.mjs`：14/14 通过（11 个 React 生命周期场景、2 个布局检查及父测试），日志 `/tmp/b42-workflow-final.txt`，证据 `/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/itrade-b22-workflow-zOZfVg/results.json`。覆盖新分析未确认禁止退用旧结果、真实 React 权限变化中止报告保存/Word 副作用、dirty 输入跨步骤保留、源版本 CAS、换身份迟到隔离、原文件与历史报告入口。
7. `git diff --check` 与文件范围检查：通过，21 个差异文件全部在派工范围，无依赖、凭据或其他 Writer 差异。

失败与修复记录：初跑的旧文案/默认历史回退预期、被折叠按钮的可见性和全局场景累计断言需要适配；已按新业务行为修正，未删除拒绝路径断言。旧浏览器脚本在 full-screenshot 后使用 selector 指针导航两轮仍停留第 2 步，等待超时；诊断无 JS 错误，单独 ref 点击可正常进入第 3 步，最终改用原生 focus/Enter 完整验证并通过，未将超时算通过。新增未确认分析场景后，一个 PDF 入口测试受先前场景的调用累计污染，改成调用增量断言后通过，产品 PDF 入口未改。

## 限制、人工验收与交接

无数据库访问、迁移/seed、模型或真实用户文档调用；未修改用户文档 `8e25f848-c737-4883-95fa-a3727ca9bced`、成功分析 `02c427c5-784d-49dd-b62c-b0920a16a9db` 或原失败记录。总控消息 `msg_f6b2630b28e9` 提供原 HTTP 只读证据：revision 1 / reviewRevision 1 存在且结构等价，旧 JSON.stringify 仅因键序失败，本 Worker 未自行访问该记录。

本卡没有启动 Web/API 业务服务，没有运行重型 build，也没有部署；浏览器仅打开临时 `file://` 合成组件页并已关闭。不能把这些合成结果当作真实 HTTP、模型、Word 文件或正式产品验收。原注册未含本卡正式 `verify:task`，按派工由 IT-064-M 总控完成注册、正式门禁与真实验收；本提交只是候选。

总控接收后需用原 4775/4776 隔离验收环境确认：打开真实 revision 1 文档，读取原成功分析（不新建模型请求），进入风险及报告页，点击保存，确认沿用原 analysis/reviewRevision 1，预览和真实 Word 一致；复检正文/跨企业拒绝、权限拒绝、dirty 提示和迟到下载隔离，并用桌面/手机真实指针操作复查步骤和主按钮。保留原失败历史与费用记录；RAG、重复 PDF 导航、公共装配仍由总控处理。

候选提交标题逐字为 `IT-B42 贸易文档分析报告衔接与操作简化`，不 push。实际提交 SHA 和提交后 `git status --porcelain` 空结果由 worker_done 交回。Writer 出口为 **STOP / OWNER_CHECK_PENDING**：完成候选提交后停止写入，未自动接续其他卡；总控可在明确 STOP 后精确集成并正式验证。
