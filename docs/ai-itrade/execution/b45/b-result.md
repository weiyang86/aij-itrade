# IT-067-B 候选交接

原名：**IT-B45 经营分析与知识页面五语**。状态：本地候选完成，交接后 **STOP**；正式集成与负责人验收尚未执行，不标记为正式接收。

## 身份、基线与边界

- Task `task_a9cdbb99d22d`；Dispatch `ctx_9cc92e0ce68f`；唯一 Writer 为本 Worker，无子派工。
- 注册工作区 `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/b44-decision-web`，实际目录与注册路径一致。
- 起点工作区 clean；旧分支 `weiyang86/b44-decision-web` / `27942551554f60abeb09b1a9e2caa1dcf92392a6` 原样保留。
- 从精确基线 `aec7fd73b5a7b83ea0876fd3d3e5cd2a4dd85f69` 新建 `weiyang86/b45-business-locales`。候选完整 SHA 由本 Dispatch 的 `worker_done` 给出，亦可读取此分支；本文件随同该候选提交。
- origin 为 `https://github.com/weiyang86/aij-itrade.git`；Foundation push 仍为只读禁用地址。没有 reset、clean、远端操作、凭据复制或依赖安装。
- 两个 node_modules 均为本工作区实目录，realpath 未越出工作区。Node `24.21.0`、pnpm `10.0.0`、React/ReactDOM `19.2.6`、Next `16.4.5`、TypeScript `5.9.3`、ts-node `10.9.2`。
- 锁文件与基线 SHA-256 均为 `b676ffe83aee72eb922c7d947cea501f1eba467ba1d6dc662bcbf888e0c08d9d`。

## 本次差异

完成派工中的 29 个独占业务模块，复用原组件、控制器、授权与路由；每个模块独占 `messages.ts`，中文模板键对应 `[en, id, th, vi]`。经营概览、统计范围、AI 经营建议，以及分析报告、预设问数、知识管理/索引/共享/连续对话、湖仓、沟通、搜索、审核、资讯、PDF、企业范围和个人附件的明确界面文字均接入 `useBusinessText(messages)`。动态提示使用参数模板。

新增 `business-overview/metric-text.ts` 按稳定指标 ID 及已核对的原定义映射八项口径；不同或未知定义保持原文。来源是基线 API `business-overview/metrics.ts` 和 `business-overview-extension/metrics.ts`，未修改服务端。规则建议按固定规则 ID 和原数量组织界面文字，不翻译任意 `m.label`，也不新增模型建议。

`business-overview/ui-text.ts` 只处理已登记的界面消息、有限的动态状态模板及代码/CID 后缀，未知消息正文与参数保持原值。企业名、任务/文件名、模型回答/摘要/建议、知识原文和来源引用仍按原位置直接渲染。数值、状态 enum、ID、digest、请求键和保存快照不改写。

组件身份、控制器创建/销毁、请求和草稿 owner 沿用原实现；语言没有进入业务 key 或生命周期依赖。原元数据行的显示标签改为翻译后，行 key 使用稳定序号，避免标签变化引起重建。局部 CSS 仅放开长按钮、徽标和血缘层标题的换行，保持原布局。

部分旧局部测试曾直接在 React 外调用组件；增加真实 React SSR 上下文适配器后保留原身份键、事件和状态断言。新增 `operating-cockpit/locales.test.mjs`、只读本地源码测试加载器和统一局部 `locales.tsconfig.json`，不生成共享包构建产物。

## 冻结接缝

仅为本地编译/测试定向复制根 M 的两个冻结文件，哈希核对为：

- `business-locale/context.tsx`：`3fed35c6b269a5f7168f55733d56f58a816f4e67de6388456975dbeef3ed01e5`
- `business-locale/text.ts`：`d14acec5e432b2567cd8795687657cc6e45a517ecaf9418cc42bf4d8f3dcd326`

这两个文件没有修改或暂存；交接前移除本 Worker 的临时副本，最终工作区 clean。根 M 集成时须提供原冻结实现及 ITradeShell Provider。

**根 M 仍需处理的共享文案：** `apps/web/app/components/client-knowledge-citation.tsx` 中 `KnowledgeCitationDetails` 的“当前可用来源，不是历史原文快照”、不可变版本提示、标题/文档编号/更新时间/SHA-256、引用摘录/当前保存文本等文字。`enterprise-knowledge` 的来源详情继续复用该共享组件，本卡没有越界复制或修改。公共 `ai-progress` 同样由根 M 按合同处理。此接缝已记录到本 Task 的协调进度。

## 验证与已知限制

- `node --test apps/web/app/ai-itrade/_components/operating-cockpit/locales.test.mjs`：**9/9 通过**。覆盖五语关键标题/口径/提示、29 模块的 30 个页面入口真实 React SSR、嵌套目录/草稿/报告/治理说明、原文和参数保留、原控制器快照不变、没有额外读取、稳定身份键及未知消息保留。SSR 的单元输入和历史样本不充作本次真实 HTTP/页面验收。
- 原有 SSR/控制器等 22 个可直接运行目标测试文件，使用同一本地测试加载器：**226/226 通过，0 失败、0 跳过**。范围为 operating-cockpit/workspace、analysis-cockpit/reports/question-workspace/decision、knowledge-portal、system-knowledge、indexed-knowledge-questions、knowledge-sharing、lakehouse-cockpit、cross-border-communication、communication-center、enterprise-workspace、personal-files。
- 上一项只读复用了根 `.artifacts/itrade-test/B23-producer-samples.json`、`B25-producer-samples.json`、`B26-producer-samples.json`，分别通过原 `B23_PRODUCER_SAMPLE`、`B25_PRODUCER_SAMPLES`、`B26_PRODUCER_SAMPLES` 环境变量指定；没有复制或改动样本。B23 样本声明 `serverProduced: true`，来源 SHA `844e37664f6b07e97098935a62abb9c4f9120227`，仅作为历史证据。
- `pnpm exec tsc --noEmit --project apps/web/app/ai-itrade/_components/operating-cockpit/locales.tsconfig.json`：通过，包含全部本卡目标；已有的 24 个模块局部配置也分别通过。
- `pnpm exec eslint <本卡 78 个改动 .ts/.tsx/.mjs 文件> --max-warnings=0`：通过；`git diff --check`：通过。
- 曾直接展开 31 组旧测试：初次结果为 221 通过、12 失败、1 跳过。其中 3 个 React 外调用已修正并纳入上述通过集；1 个历史样本跳过已按根只读样本补齐。其余 9 组的独立冻结环境前置未就绪，**没有声明通过**：business-overview、business-overview-extension、business-questions、business-review-center、business-search、enterprise-knowledge、pdf-knowledge、shared-knowledge-questions、trade-news。具体为原 `@aij/ui`/`@aij/contracts` 源码 CJS/已构建入口、SDK dist、生产者 DTO 装饰器编译，或 `.prisma/client/default` 未生成；未为此构建共享包、生成 Prisma 或调整全局依赖。根须通过原正式 runner 复验这些组。
- 未运行正式 `verify:task`、全仓/生产构建、DB、服务启动、模型调用或真实浏览器/HTTP验收；这些属于根 M 的串行集成。无实际新运行访问地址，模型新增请求为 0。

## 根集成与人工验收

根 M 接收此 Worker 明确 STOP 后精确集成候选，并补齐共享 Provider/来源详情/AI 进度文字，执行正式任务验证、原生产构建与真实页面成功/拒绝路径；不得把本候选 Task 当作已完成集成 Task。下游依赖应引用根实际创建并完成的集成 Task ID。

依次切换 zh/en/id/th/vi，核对经营概览、统计范围和 AI 经营建议；展开指标口径、历史报告和来源详情。保留中文企业/任务/文件名、草稿、模型回答和原文，确认仅界面文字变化；已有选择、周期、分页、草稿和请求键持续保留，网络没有因切语言新增保存/生成。再检查知识共享审核、沟通模板语言与 UI 语言独立，以及 320px 窄屏长按钮可读。

API、DB、schema、权限、审计/日志、注册表、host/Shell、偏好持久化、营销/贸易工作流和行业目录没有写入。本次仅本地候选提交，不 push；正式批次仍由根汇总为 OWNER_CHECK_PENDING。

## 固定题目标题修复交接（2026-12-06）

- 实际 Task `task_12b19ffd8ff4`；Dispatch `ctx_d7867003e01b`；Terminal `term_e7cbe0befcfc2c87b64f48cb06d3d3ed`。仍为同一唯一 Writer，无子派工。
- 继续使用上述注册实目录与分支 `weiyang86/b45-business-locales`，起点 clean、HEAD `96e1e5e1e375ab2ef512ee4d958d61f433336b81`。根已明确接收该父候选并报告原 9 项 SSR、完整 Web typecheck 通过；本段只记本次新增验证，不冒充重复执行根门禁。
- `business-questions/title-text.ts` 复用现有 `questions` 定义，按 q1–q5 显示本地 UI 标题；`analysis-reports/title-text.ts` 按 d7/d30/d90 映射固定报告名和历史周期。只在保存详情、历史、运行信息和选题不一致提示的界面位置调用，未知 ID 保留原标题，不对任意业务标题调用猜测翻译。服务端固定来源仅只读核对 `business-questions/decision-types.ts`，无 API 改动。
- 三个产品模块为 `analysis-reports`、`analysis-question-workspace`、`business-questions`。额外只调整 `operating-cockpit/locales.test.mjs` 中原报告标题用例：此前要求自设固定报告标题仍显示原文的断言已不符合本次稳定 ID 合同，现改为固定界面标题并继续断言原模型正文、来源和保存对象不变；没有修改该模块产品代码或其余 8 个用例。根的共享 citation 适配未触碰。
- 新增 `analysis-reports/fixed-titles.test.mjs`：**9/9 通过**。实际 React SSR 覆盖五语下两套问数详情/历史的 q1–q5、运行信息及不一致提示、报告 d7/d30/d90 的保存标题/历史；深冻结输入证明保存原始标题、快照、模型正文与来源标题不改写，未知/原型名 ID 不猜译。相同控制器快照保持同一对象，渲染期间没有新增 list/detail/create/refresh/export/word；明确导出后仍交付原 JSON/Word 对象、原文件名和相同字节。Word 使用标明为合成的单元 Blob，不宣称真实 Word 生成验收。
- `node --test --test-name-pattern='^saved report headings' apps/web/app/ai-itrade/_components/operating-cockpit/locales.test.mjs`：**1/1 通过**，只执行已调整的报告用例，未重跑其余 29 模块。
- `B25_PRODUCER_SAMPLES=<根只读 B25-producer-samples.json> node --import ./apps/web/app/ai-itrade/_components/operating-cockpit/locales-runtime.mjs --test <analysis-reports/ssr.test.mjs、state.test.mjs、analysis-question-workspace/ssr.test.mjs、workspace.test.mjs>`：**23/23 通过，0 跳过**。历史样本路径沿用上节记录，没有复制或修改，未调用服务/模型。
- 三个目标各自的 `pnpm exec tsc --noEmit --project .../tsconfig.json` 全部通过；本次 8 个改动/新增 TS、TSX、MJS 的 `pnpm exec eslint ... --max-warnings=0` 通过；`git diff --check` 通过。
- 已知失败：原 `business-questions/questions.test.mjs` 用同一本地加载器单独执行，仍在导入原 `@aij/ui` 时出现 `ERR_REQUIRE_ESM`（旧文件自身再次注册 ts-node，未进入其测试）；属于上节已经记录的冻结依赖前置，未修改共享包或依赖来掩盖。新增真实组件 SSR 已覆盖其此次标题改动，根应以正式 runner 复验该旧组。Git 曾报告根共享对象目录中 `._pack-*.idx` 的 non-monotonic index 警告，但 diff 命令成功；未触碰根 Git 对象或隐藏此现象。
- 冻结 locale 两文件本次重新定向复制且 SHA 仍与上节完全相同，只用于目标验证，未修改/暂存；交接前移除本 Worker 的两个副本。锁文件 SHA 未变，无凭据、共享依赖、端口、API/DB/schema/权限/路由/host 写入，无新服务访问地址。累计工作仍在原 IT-067-B 的 3.5 有效工程小时上限内。
- 本次候选按原名 **IT-B45 经营分析与知识页面五语** 新增本地修复提交，完整 SHA 随本 Task 的 `worker_done` 给出。最终 **STOP / clean**，不 push；根须精确接收此父提交之后的单次修复，再运行其正式集成门禁，原模型内容和真实服务验收边界不变。

## 三份旧测试 React 上下文适配交接（2026-12-06）

- 实际 Task `task_976974e177e5`；Dispatch `ctx_1566d40f7de1`；Terminal `term_529a83517f1f1c4266dc7c8b67f755a3`。同一注册目录、同一唯一 Writer 和分支，起点 clean、HEAD `e75f6c1d0ac690ab13b0aa7e9701a348af7d3969`，无子派工。
- 仅修改三份目标测试和本交接：`business-review-center/business-review-center.test.mjs` 导入已经提供的 `business-overview/test-render.mjs`，将身份用例中的两处 `BusinessReviewCenter(props)` 换成 `renderWithHooks(BusinessReviewCenter, props)`；`business-overview/business-overview.test.mjs` 和 `business-questions/questions.test.mjs` 复用已有 import，将各自 `buttons` helper 内的一处直接组件调用换成同一 capture adapter。使用真实 React SSR dispatcher 捕获返回元素，所有 key、身份、事件、请求参数、分页、权限和 late-response 原断言保持原样；没有 Mock React，没有改动产品 hook、controller 或其他用例。
- 只读临时复制根 `scripts/verification/itrade/b45-test-runtime.mjs` 到本 Task 专属 `/tmp/task_976974e177e5/`，SHA-256 `a041c9ff8cb86e05809c5a3663cbdaa9470577fdc40e414f4da9c63298499e78`。它只适配当前工作区原源的 CJS/legacy-decorator 加载；另临时复制并核对上节原 SHA 的两个冻结 locale 端口。三份临时文件验证后移除，均未提交；未构建共享包、安装依赖或生成 Prisma，也未修改本机环境。
- `node --import /tmp/task_976974e177e5/b45-test-runtime.mjs --test apps/web/app/ai-itrade/_components/business-review-center/business-review-center.test.mjs apps/web/app/ai-itrade/_components/business-overview/business-overview.test.mjs apps/web/app/ai-itrade/_components/business-questions/questions.test.mjs`：**61/61 通过，0 失败、0 跳过**（审核 24、概览 18、问数 19）。原生产序列化器/DTO、真实按钮事件、参数、分页、身份/权限拒绝、迟到响应隔离、CAS、原请求恢复及内容转义断言均保留；这是原目标源码测试，不宣称真实 HTTP/DB/模型验收。
- 上述三个改动 MJS 的 `pnpm exec eslint ... --max-warnings=0` 和 `git diff --check` 通过。没有重跑无改动模块或新增产品类型检查；产品 TS/TSX 无差异。本次无未解决失败；上节九组加载前置已由根告知通过 M 专属适配解决，本次亲自复验三份有改动的测试，覆盖根追加完整日志所列 8 个同类失败，未冒充执行其余六组。
- 审核测试先产生本地候选 `84efb73d3b189959ea6b25073549528199e9a432`；尚未发出 `worker_done` 时收到根的同 Task 补充范围，因此保留该提交并追加两处 helper 修复。根须从上述 `e75f6c1d` 起精确接收本 Dispatch 的两次原名提交，最终完整 tip SHA 由本 Task 的 `worker_done` 给出；没有改写已有提交。
- 预算按 Worker 工作记录保守估算：B 卡累计约 **1 小时 45 分**，原 **3.5 小时**上限剩余约 **1 小时 45 分**，含本次完整测试修复与交接；根串行集成时间不计入 Worker 用时。最终 **STOP / clean**，不 push，余下为根接收候选并执行其正式集成门禁。

## 分析周期控件窄屏修复交接（2026-12-07）

- 实际 Task `task_91f34e33354f`；Dispatch `ctx_31d5ee2c3a93`；Terminal `term_6b45dd24969889a1130c2b5c34d110a5`。同一注册实目录、唯一 Writer 和 `weiyang86/b45-business-locales`，起点 clean、父 tip `585143c37234c30f33bbc7f01605c47c5da3a422`，无分支重建或历史改写。根已告知正式 B 的 401 项验证通过且已原名提交推送，此次只交局部增量。
- 仅修改 `analysis-cockpit/cockpit.module.css` 与本交接。原文件窄屏断点实际为 `max-width: 720px`，保持原断点及布局；在其中为 `.dateControl` 增加 `flex-wrap: wrap`、`max-width: 100%`，为标签 span 和 select 增加局部最小/最大宽度约束。长标签可完整换行，下拉可另起一行且保留原选择值和交互，没有全局或局部隐藏 overflow、裁剪文字或修改逻辑/types。
- 使用本工作区原依赖 `postcss.parse` 解析此 CSS：**语法通过，94 条规则，未生成输出文件**；`git diff --check` 通过。纯局部 CSS 无适用 TS/lint 改动；未增加镜像 CSS 测试，未重跑 401、构建或访问 DB/模型/host/env。未复制冻结端口或改动依赖。
- 根提供的修前真实证据为英语分析报告 390px 下 `clientWidth=390`、`scrollWidth=429`，唯一越界为周期 label/select。本 Worker 没有宣称实际页面已复验；根接收增量后统一构建，检查 390/1440 的英、泰标签完整、选择值可读/可操作、页面无横向越界，未变逻辑复用既有正式测试证据。
- 本次约 **5 分钟**，B Worker 累计有效工程时间保守估算约 **1 小时 50 分**，原 **3.5 小时**预算剩余约 **1 小时 40 分**；等待与根集成时间不计入。仅上述两个文件按原名 **IT-B45 经营分析与知识页面五语** 创建本地候选，完整 SHA 由本 Task 的 `worker_done` 给出；最终 **STOP / clean**，不 push，余下为根增量接收与真实页面验收。
