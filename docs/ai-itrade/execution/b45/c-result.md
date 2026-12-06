# IT-067-C 候选交接：IT-B45 营销贸易流程五语

状态：本卡授权范围内实现及本地验证完成；根 M 正式验收与集成待办。本报告随原名候选提交交付，最终提交 SHA 由 `worker_done` 回报。不 push。

## Writer 与冻结基线

- Task：`task_cee98a11aefd`；Dispatch：`ctx_f2c9ff83ec45`；terminal：`term_b4f93908-ab5d-4aaa-9e67-66ce2220e42c`。
- 注册实工作区：`/Users/lei/orca/workspaces/aij-itrade/b43-marketing-flow`。负责人派工已确认前 Writer STOP；接续前 status 干净。
- 接续前分支 `weiyang86/b43-marketing-flow` / HEAD `577a7f5a4d9c90edaa79e6a40df9a51fefc335fe` 原样保留。
- 新分支 `weiyang86/b45-flow-locales`，从精确 `aec7fd73b5a7b83ea0876fd3d3e5cd2a4dd85f69` 建立；没有 reset、clean、远端操作或跨卡写入。
- origin：`https://github.com/weiyang86/aij-itrade.git`；Foundation push 仍是 `disabled://aij-foundation-read-only`。
- Node `24.21.0`，pnpm `10.0.0`，TypeScript `5.9.3`，React `19.2.6`，Next `16.4.5`，ESLint `9.39.2`。
- 锁文件 SHA256 `b676ffe83aee72eb922c7d947cea501f1eba467ba1d6dc662bcbf888e0c08d9d` 与基线相同；根及 Web 的 node_modules、实际 React/Next/TypeScript 均为本工作区实目录，没有共享或安装依赖。
- 全文读取根 `docs/ai-itrade/execution/b45/contract.md`。复用本业务基线现有组件、原 controller/Service 合同及原五语枚举；没有创建另一套偏好或翻译服务。

局部编译仅定向复制根 M 的两个冻结端口，未修改、未暂存，交接前移除本工作区临时副本：

| 文件 | SHA256 |
| --- | --- |
| business-locale/context.tsx | `3fed35c6b269a5f7168f55733d56f58a816f4e67de6388456975dbeef3ed01e5` |
| business-locale/text.ts | `d14acec5e432b2567cd8795687657cc6e45a517ecaf9418cc42bf4d8f3dcd326` |

## 实际差异与覆盖

- 35 个授权 TSX 显示文件接入冻结的 `useBusinessText`；16 个组件消息文件及两个独占 host 消息文件，2016 个明确 UI 模板提供 en/id/th/vi，zh 保留原 source。
- 营销 1–4 步、2.1–2.4、引导问答与简报、方案来源/详情/历史/编辑、生成入口与状态、任务恢复、版本对比、四渠道弹窗的结构标签、说明、空态、下载/复制提示。
- 活动草稿、审核队列说明、发布/撤回、活动列表与线索录入/跟进、任务分派与交接。
- 贸易文档五步、文件简介、PDF 提取与页码、AI 识别/人工复核、经营分析/风险、保存版本、报告预览与下载入口、进度提示和已知错误。
- `marketing-customer-workspace.tsx` 的已知发布错误和 `marketing-publication-stage.tsx` 的独占步骤/导航文案。
- 原状态 owner 返回的含版本号/关联编号 UI 提示，在六个本卡消息文件中按完整、锚定的已知模板显示并插值；没有更改 controller、状态数据或错误合同。未知内容保持原值，不扫描 DOM 或业务正文。
- 局部 CSS 仅为现有按钮、标题、说明补换行与宽度约束，保留原蓝色结构。
- 旧 UI 测试直接调用函数组件的部分，改为在真实 React SSR hook 边界捕获元素；原事件/权限/拒绝/幂等断言保留。

企业/任务/文件名、原文、人工草稿与回答、模型正文/摘要/建议、引用、HTML/SVG 产物、ID/Run/Trace/版本/digest 保留。只翻界面标签和固定 UI 模板。营销目标/语言等选项只翻显示标签，`value` 仍用原合同值。

## 验证与证据

本机临时证据目录：`/tmp/task_cee98a11aefd`。这里的 fixture 使用原组件和内存端口，不是真实登录、服务、数据库或模型验收。

| 检查 | 结果 |
| --- | --- |
| 授权组件原目标测试 + 新五语 SSR/动态提示测试（排除 browser 文件） | **446/446 PASS**，`final-tests.log` |
| `node --test apps/web/app/ai-itrade/_components/marketing-experience/b45-locales.test.mjs` | 包含五语关键步骤、方案/渠道/PDF 详情、贸易五步、线索/审核/发布/交接、停止态；消息四语非空且占位符一致；原文/引文保留 |
| `node --test apps/web/app/ai-itrade/_components/marketing-experience/b45-lifecycle.browser.test.mjs` | **1/1 PASS**，原 MarketingTasksPanel 与 TradeDocumentsPanel 实际挂载，内存端口；`final-lifecycle.log` |
| 同一挂载树先填两个未保存草稿，再在 1440px/390px 各切 en/id/th/vi/zh | 两草稿及输入 DOM 节点始终相同，原 API 调用记录完全一致；额外读取、业务写入、模型、上传及 HTTP 均为 **0** |
| 1440px/390px 长译文 | 五语均无页面横向溢出；贸易步骤条保留原内部横向滚动；已查看 390px 泰语截图 |
| 局部 TS：包含全部授权组件及两个独占 host 的临时配置，`tsc --noEmit -p /tmp/task_cee98a11aefd/tsconfig.json` | PASS；`final-types.log`。仅补入本机 Next 的既有 CSS 类型声明，无生成产物 |
| ESLint：授权组件目录、两个 host 和两份 host 消息，`--max-warnings=0` | PASS；`final-lint.log` |
| 原/新源码 AST 边界比较 | 35 个 TSX 的所有 key、原生事件处理、hook 依赖和原 controller 调用一致；`boundary-audit.cjs` |
| `git diff --check`；锁文件/manifest/API/contracts/匿名 public-lead-form 差异核对 | PASS；这些合同及匿名公开表单没有修改 |

目标测试具体清单由 `/tmp/task_cee98a11aefd/final-checks.cjs tests` 枚举本卡 16 个组件目录的 `*.test.mjs`，排除包含 `browser` 的文件。可复现的新增测试与生命周期 fixture 已随代码提交。生命周期 fixture 只进行目标 Webpack 组件打包，未运行全仓构建、业务服务、HTTP 写、DB 或模型。浏览器页面为临时 `file://` 合成组件页；本次没有启动或宣称业务访问地址已运行。

## 根 M 接缝与未覆盖

1. **初始候选的成果预览接缝已由本卡补充派工闭环。** 初次候选时 `_components/marketing-output/preview.tsx` 不在 C 可写清单，未越界修改；根在接收 `a7376dc4` 后通过下述新 Task 明确增补给原 C 唯一 Writer，现已补齐 3.1/3.2 五语，见末尾补丁记录。`render.ts` 中保存/导出的 HTML/SVG 原值继续按合同保留。
2. **其他公共 host 交根 M**，尤其 `_host/b8-client-modules/campaign-workspace-contents.tsx` 的来源选择、步骤/版本标签；没有编辑该文件或其共享测试。上述范围外接缝已记录到任务进度。
3. 根 M 串行装配同 SHA 的冻结 locale Provider、registry/正式 `verify:task`、原生产构建与真实页面/成功拒绝路径、隔离库导入和正式提交推送。C 的局部检查不替代这些验收。
4. 没有读取或改变 DB、schema、权限、Run/cost 真值、预算、凭据、端口、原有运行进程、远端分支。没有复制 env、共享 node_modules、上传目录或源仓运行资源。

## 接收步骤与 STOP

根 M 精确接收本候选及下述成果预览补丁；保留其冻结 locale 文件和全局 Provider。在同一账号/企业/任务下填营销和贸易草稿，依次切五语，核对步骤、方案/成果/渠道/PDF/报告说明及草稿保留；用当前权限核对允许/拒绝路径。其他公共 host 仍由根 M 装配并运行正式验收。

候选只包含本卡路径及本报告，按原名本地提交。提交后本 Writer 停写并以 clean 状态交接；无 push，等待根 M 接收，后续依赖引用根 M 的真实集成 Task。

## 原卡补充：3.1/3.2 成果预览五语

- 新 Task `task_6ad1924372eb`；Dispatch `ctx_d47b954d5e85`；terminal `term_9e57b86ce048130e70c69f62f7d1e678`。
- 根已精确接收初始候选 `a7376dc4c33723c18ecf4aab105f2c208055b320`，明确确认原 C STOP，并将 `marketing-output/preview.tsx`、独占 messages 和适用测试增补给原 C 唯一 Writer；根不写这些路径。
- 写前同分支 `weiyang86/b45-flow-locales`，HEAD 为上述初始候选且 clean；remote、Node/pnpm、锁文件 SHA 和本工作区独立实依赖与上文一致。沿原 3.5 小时剩余预算完成，没有扩批、push、模型、DB 或业务服务。
- 只改成果预览 UI：3.1/3.2 标题、历史/脏稿/发布状态、画布说明、下载与发布按钮、公开链接提示、iframe title、图片 alt 模板；新增独占 `marketing-output/messages.ts`，38 个模板各提供 en/id/th/vi，默认 zh 兼容。
- `template.heading` 只以 `{heading}` 参数插值。即使业务标题恰好等于“下载完整文案”等 UI key，alt 中仍保留原业务标题；保存文案、HTML/SVG 字节、文件名、原链接、引用、version、source、Run、权限判断、key、事件和发布 request 未改。`marketing-output/render.ts` 与 CSS、公共 host/共享源均无差异。
- 适用旧测试改用既有真实 React SSR 捕获辅助：`marketing-output/output.test.mjs` 的直接组件调用，以及 `marketing-experience/channels.test.mjs` 中唯一一处直接调用预览的语句；未修改共享测试辅助或放宽原断言。

| 补丁验证 | 结果 |
| --- | --- |
| `node --test .../marketing-output/{output,preview-locales}.test.mjs .../marketing-experience/channels.test.mjs .../marketing-workbench/marketing-generation.test.mjs`（均为 `apps/web/app/ai-itrade/_components/` 下路径） | **65/65 PASS**；`/tmp/task_6ad1924372eb/regression.log` |
| 其中新成果预览五语 SSR 与原 output 测试 | **25/25 PASS**；覆盖海报/HTML/历史/脏稿/发布中/撤回/拒绝；各语言 HTML/SVG 字节和原链接完全一致，alt 参数原值保留，原权限与事件载荷不变 |
| `tsc --noEmit -p apps/web/app/ai-itrade/_components/marketing-workbench/tsconfig.json` | PASS（原依赖图包含 preview/messages） |
| `eslint apps/web/app/ai-itrade/_components/marketing-output --max-warnings=0`、补丁相关渠道测试 lint、`git diff --check` | PASS |
| `/tmp/task_6ad1924372eb/boundary-audit.cjs` 对比 `a7376dc4` 与补丁 | PASS：原 request/source/publication 绑定、权限条件、key、点击事件、HTML/SVG props、href 均一致；render.ts 未变 |

局部编译继续使用同 SHA 的两份冻结端口临时副本，未编辑或暂存，交接前移除。此补丁按同一原名 `IT-B45 营销贸易流程五语` 本地提交，最终 SHA 见本次 `worker_done`；提交后 STOP/clean，无 push。剩余接缝仅为根 M 的公共 host 装配和正式验收，C 的 3.1/3.2 成果 UI 不再留待根 M 翻译。

## 原卡补充：顶部四步状态 badge

- Task `task_7c9c9e274fde`；Dispatch `ctx_ec6921612c47`；terminal `term_d4f5ce6e12473f7bfa9edfaf00f9d84b`。根正式 C471 PASS 后实页发现英语顶部 badge 仍中文，明确交回原 C 唯一 Writer，本轮根不写此范围。
- 沿用原注册工作区及分支 `weiyang86/b45-flow-locales`；写前 clean，父 SHA `f7a27267dfd9cb6c99fcc17bcc9f9df760067571`。remote、锁文件、Node/pnpm 和独立依赖与前述记录一致。
- 核对原渲染后确认 `marketing-workbench.tsx` 已有 `t(props.stepStatuses[index])`，缺口为其独占消息表没有 journey 的 badge 模板。因此仅在 `marketing-workbench/messages.ts` 补齐原投影全部 8 种 UI 状态的 en/id/th/vi：信息已保存/待保存、方案已保存/待确认、成果已保存/待核对/待生成、发布建议；复用既有营销体验译文，zh 仍为原 source。原渲染文件无需修改。
- 在原 `marketing-workbench.test.mjs` 增加 5 项五语 SSR 断言，以原 `marketingJourney` 的 4 组真实投影覆盖 8 种 badge。比较实际四步 badge 的完整文本，并验证原投影仍为中文、输入未变化、渲染零回调。修复前 zh 通过而 en/id/th/vi 全部复现失败；补齐模板后全部通过。

| 本轮针对性验证 | 结果 |
| --- | --- |
| `node --test apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs` | **18/18 PASS**，含新增 5 项；`/tmp/task_7c9c9e274fde/target-tests.log` |
| `node node_modules/typescript/bin/tsc --noEmit -p apps/web/app/ai-itrade/_components/marketing-workbench/tsconfig.json` | PASS；`/tmp/task_7c9c9e274fde/types.log` |
| `eslint` 两个本轮 TS/测试文件，`--max-warnings=0`；`git diff --check` | PASS；`/tmp/task_7c9c9e274fde/lint.log` |
| 原渲染文件、tasks panel、journey、model、types 与父 SHA 差异核对 | 均无差异；条件、key、请求、权限及业务状态投影不变，没有把译文写入接口或保存数据 |

本轮不超过 8 分钟；原卡累计保守估算约 **2 小时 20 分钟 / 3 小时 30 分钟**（首次阶段按 112 分钟、成果补丁按 20 分钟、本轮按 8 分钟包络，不计 STOP 后根集成等待），没有扩卡。仅运行上述针对性检查，没有重跑全组、构建、host、DB、模型或业务服务。相同 SHA 冻结端口仅作临时编译，未编辑/暂存，交接前移除；按原名本地提交后 STOP/clean、不 push，根接收增量后统一重构建和实页验证，最终候选 SHA 见本轮 `worker_done`。

## 原卡补充：贸易底部下一步与步骤提示

- Task `task_3c1f08d63996`；Dispatch `ctx_902e12230887`；terminal `term_ea77bd162303de6ca75b38c8b5a33de3`。根派工告知正式 C476 PASS，泰语实页仍有底部“下一步：风险核对”中文，交回原 Writer 修复；未变范围复用根既有验收。
- 原注册工作区、原分支 `weiyang86/b45-flow-locales`；写前 clean，父 SHA `e90c1d76e8d25baf95ee21465849113ad0ba6999`。Node/pnpm、remote、独立依赖及锁文件 SHA 与前述一致，没有冲突或扩卡。
- 仅调整 `trade-workbench.tsx` 三处显示表达式：footer 的固定 UI `workflow.nextLabel`、`workflow.nextReason` 在原 nullish 回退之后统一交给现有 `t`；导航 title 插入的原静态 `tradeSteps.title` 先翻译再插值。全部模板已在独占 messages 中完整存在，因此没有改消息表或新增业务投影。事件、条件、禁用状态、key、原回退与空字符串语义保持不变。
- 原 `trade-workbench.test.mjs` 新增 5 项五语 SSR，覆盖 10 组 footer 输入（四个后续步骤、保存、PDF 提取、undefined 和空字符串回退），三种固定 reason 及五个步骤 title；泰语风险按钮明确断言为“ต่อไป: ตรวจความเสี่ยง”。故意令文件名等于中文 UI key，确认其仍保留原值，并核对原文、输入未变、渲染零回调和明确点击原 onNext。修复前四种非中文语言复现失败，zh 保持兼容。

| 本轮必要检查 | 结果 |
| --- | --- |
| `node --test apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.test.mjs` | **18/18 PASS**；`/tmp/task_3c1f08d63996/target-tests.log` |
| `node node_modules/typescript/bin/tsc --noEmit -p apps/web/app/ai-itrade/_components/trade-workbench/tsconfig.json` | PASS；`/tmp/task_3c1f08d63996/types.log` |
| ESLint 本轮渲染与原目标测试，`--max-warnings=0`；`git diff --check` | PASS；`/tmp/task_3c1f08d63996/lint.log` |
| TS AST 对比父 SHA：全部原事件/key/disabled 属性、if 与三元条件 | 完全一致；`/tmp/task_3c1f08d63996/boundaries.log`。model/types/trade-documents-panel/messages 未改，无请求或投影差异 |

本轮按不超过 8 分钟保守计入，原卡累计约 **2 小时 28 分钟 / 3 小时 30 分钟**，不计 STOP 等待。只写本次渲染、原目标测试和本报告；无 host、构建、DB、模型、服务或 push。冻结端口两份相同 SHA 临时副本未修改/暂存，交接前移除；按原名本地提交后 STOP/clean，根仅需接收增量、统一最终构建与实页验证，最终 SHA 见本轮 `worker_done`。
