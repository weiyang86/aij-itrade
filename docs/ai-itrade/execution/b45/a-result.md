# IT-067-A 候选交接

- 原名 / 本地提交标题：`IT-B45 三行业新版样例资料`。
- Task `task_8ab2af8948fb`，Dispatch `ctx_a9e782e2ad57`；唯一 Writer 为本派工 Codex，无子 Worker。
- 已注册工作区：`/Users/lei/orca/workspaces/aij-itrade/b44-decision-api`；根合同已全文读取，沿用已确认 STOP 的前 Writer 工作区。
- 起始状态 clean；旧分支 `weiyang86/b44-decision-api` 及其 `bf5cd3448daad7e0532b673d503ceffab26898a4` 原样保留。
- 新分支 `weiyang86/b45-industry-samples`，精确起始 SHA `aec7fd73b5a7b83ea0876fd3d3e5cd2a4dd85f69`。
- 首次候选 SHA：`967ab248888015c9b341941fe1398140456d398b`，已由根精确接收并复跑 API 13 / Web 16；后续修正候选另见下文，不改写首次候选历史。
- remote 核对：origin 为 `https://github.com/weiyang86/aij-itrade.git`；foundation push 为 `disabled://aij-foundation-read-only`；未操作远端。
- lock SHA-256 `b676ffe83aee72eb922c7d947cea501f1eba467ba1d6dc662bcbf888e0c08d9d`，与精确基线一致；Node `v24.21.0` / pnpm `10.0.0`。根及 apps/api、apps/web 的 node_modules 均为本工作区实目录，运行工具从本工作区独立冻结依赖解析，未安装或借用别处依赖。

## 本次差异与复用

1. API 只调整 `industry-catalog/types.ts` 的三个展示名称，固定 ID、主题、DTO、Service、原 owner、schema/迁移、幂等、权限与来源合同不变；增加目录目标测试。
2. 新增 `fixtures/ai-itrade/industry-samples-v2026-12/samples.json` 单一正文真值及消费 README：新能源与便携储能 / 3C 消费电子 / 汽车零配件各三篇，覆盖三主题，九个稳定独立 documentCode，逐篇携带 datasetVersion 与合成演练/人工核对声明。产品、目标客户、营销、报价、付款、交付物流、核验风险均为原创合成数据；无伪法规、真实客户或凭据。正文小于原 CSV 单元格上限，数值口径见包内表格。
3. Web `samples.ts` 直接读取该 JSON，不复制资料正文。原 controller 仅增加 `loadSample()`，按当前行业/主题填原草稿，保持当前 text/CSV 方式，不请求 API、不 submit；有绑定、pending、权限拒绝、挂起或 host 未启用时不改草稿。明确按钮为 `type=button`，提醒载入会替换未绑定草稿，需自行保留原输入；保存仍使用原明确导入入口。提供当前篇原文 CSV 下载，固定三列及原语法。
4. `messages.ts` 独占 zh/en/id/th/vi 目录文案，复用冻结 `useBusinessText`。只翻译明确 UI 与固定行业/主题/状态标签；企业名、原输入、标题正文、证据、编号、版本、digest 与请求绑定保留原值。没有 locale 业务 key、异步翻译、偏好保存或模型请求。
5. 仅为局部类型与测试复制根冻结端口：`business-locale/context.tsx` SHA-256 `3fed35c6b269a5f7168f55733d56f58a816f4e67de6388456975dbeef3ed01e5`，`text.ts` SHA-256 `d14acec5e432b2567cd8795687657cc6e45a517ecaf9418cc42bf4d8f3dcd326`。内容未改、未暂存；验证后移除本 Worker 创建的临时副本，以便 clean 交接。根 M 必须先装配这两个冻结端口再消费本候选。

## 验证与失败

| 命令（根目录，另有标注除外） | 结果 |
| --- | --- |
| `node --test -r ts-node/register src/plugins/ai-itrade/industry-catalog/industry-catalog.test.ts`（cwd apps/api） | 13/13 通过，包括原目标及九篇 UTF-8、字段、原 CSV 限制、独立内容、旧来源保留与 checksum 去重 |
| `node --test apps/web/app/ai-itrade/_components/industry-catalog/industry-catalog.test.mjs` | 16/16 通过，包括三行业三主题 × text/CSV 载入不提交、已绑定/拒绝/pending 不覆盖、五语标签与插值、原输入/查询/证据/请求绑定保留、原文 CSV 下载及原目标 |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/industry-catalog/tsconfig.json --noEmit` | 通过 |
| `pnpm exec tsc -p apps/web/app/ai-itrade/_components/industry-catalog/tsconfig.json --noEmit` | 通过（使用上述冻结端口） |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/industry-catalog/types.ts apps/api/src/plugins/ai-itrade/industry-catalog/industry-catalog.test.ts apps/web/app/ai-itrade/_components/industry-catalog --max-warnings=0` | 通过 |
| `git diff --check` / 暂存后 `git diff --cached --check` | 通过 |

首轮新增 Web 测试 14/16：两项直接匹配英文按钮文本时未考虑 React 将撇号转义为 HTML 实体；修正测试为按 HTML 转义后的文本检查，随后 16/16。产品代码不因该断言失败作回避性改动。无剩余局部失败。

内存 owner fixture 与 SSR 是本卡范围证据，不代表真实 DB、HTTP 或浏览器成功。未运行正式 `verify:task`、全仓构建、服务进程、HTTP 写入、数据库或模型；模型请求新增 0。无实际运行访问地址，无部署。无权限、会话、日志或审计 owner 改动；未来实际导入仍由原 API 写原知识/目录与原审计，不在本 Worker 执行。

## 根 M 剩余工作与人工验收

1. 根 M 接收冻结 locale 上下文与本候选，正式登记/验证/构建及生产入口集成；本候选仅为局部通过，非正式接收或部署。
2. 用原已核验本机合成企业及原会话/CSRF HTTP 流程，按 fixtures README 显式映射九个 text 请求，不把 datasetVersion/synthetic 当作额外 DTO 字段；回读九篇准确原版本、checksum 与查询来源，验证未授权/失效来源等拒绝路径。保留旧资料、旧批次及其来源，不 reset/删除/覆盖。
3. 在真实页面逐一选择三行业与主题，点击“载入本行业样例”后确认仅草稿变化、无导入请求，再用原按钮明确保存；自由 text/CSV 手工输入仍能保存；失败/未知结果绑定期间切语种和点击载入都不能改动绑定输入或请求键。
4. 实际切换 zh/en/id/th/vi 检查标题、说明、主题、行业、状态、按钮、来源提示；检查原草稿标题正文、CSV、检索原词、企业名、证据原文及历史来源仍保持原语言，且不会重挂载或新增业务/模型保存请求。实际 Modal 与窄屏排版由根验收。

Writer STOP：候选提交后停止本卡写入，不 push。最终 `worker_done` 回执携带候选完整 SHA、STOP 与 `git status --porcelain` 为空的 clean 证据；根可立即串行接收，无需等待其他候选。

## 同卡补充：失败行修正页五语

- 新 Task `task_118e1450f22e` / Dispatch `ctx_e864bfdbd52a`，接续同一 IT-067-A 原 2h 剩余预算，未扩批、无子 Worker。开始时分支仍为 `weiyang86/b45-industry-samples`，HEAD 精确为首次候选 `967ab248888015c9b341941fe1398140456d398b`，status clean，lock/remote/独立冻结依赖核对无变化。
- 根明确增补 `apps/web/app/ai-itrade/_components/catalog-corrections/**` 写入边界。仅修改该目录 `panel.tsx`、原目标测试，新增独占 `messages.ts`，以及本交接记录；原 controller/state、API/decoder/types、权限、字段、请求键、expectedAttempt、三次限制、原批次与失败行计数、来源版本逻辑均未改动。
- 页面标题、表单/无权限/未开放/空态、尝试次数、历史状态与日期展示、确认弹窗、来源提示、固定错误/notice 接入原冻结 `useBusinessText`，完成 zh/en/id/th/vi。只插值企业名、行号、计数、版本和 digest，不翻译原字段/业务标题正文；未加入 locale 业务 key 或异步调用。
- 再次临时复制并核对原 SHA 的 locale 两端口供验证（与上文完全一致），验证后移除本 Worker 副本，均未修改或提交。

| 增补验证命令 | 结果 |
| --- | --- |
| `node --test apps/web/app/ai-itrade/_components/catalog-corrections/catalog-corrections.test.mjs` | 12/12（原 7 + 新增 5）通过；五语静态界面/历史/状态/占位符、原企业名及输入/digest 保留、确认状态/绑定键/CAS 保留且不自动请求、第三次后拒绝、只读/未选择/权限拒绝及已知错误提示 |
| `node --test -r ts-node/register src/plugins/ai-itrade/catalog-corrections/catalog-corrections.test.ts`（cwd apps/api） | 原 API 目标 10/10 通过，包括第三次/第四次拒绝、幂等与原历史/来源 |
| `pnpm exec tsc -p apps/web/app/ai-itrade/_components/catalog-corrections/tsconfig.json --noEmit` | 通过 |
| `pnpm exec eslint apps/web/app/ai-itrade/_components/catalog-corrections --max-warnings=0` | 通过 |
| `git diff --check` / 暂存后 `git diff --cached --check` | 通过 |

本轮无测试/类型/lint 失败。SSR 覆盖确认状态时 Ant Design 提示 Portal 仅支持客户端，符合该原 Modal 的 SSR 限制；不把 SSR 视作真实弹窗验收。只读差异检查曾输出共享 Git objects 下 AppleDouble `._pack-615357d7ed30164b84a117c17643bdc90041cc61.idx` 的 `non-monotonic index` 提示，相关命令仍退出 0；本 Worker 未触碰共享 `.git` 或执行修复。

修正候选仍按原名 `IT-B45 三行业新版样例资料` 作一笔追加本地提交，父提交为首次候选；根只需接收这笔增量。完整修正 SHA 随新 Task 的最终 `worker_done` 回执交接（本记录与该提交同一笔）。Writer STOP / clean，以最终 `git status --porcelain` 空输出为证；不 push，无 DB/模型/env/服务/host/Shell/全局依赖写入。

根剩余：正式验证/构建与原九篇实际导入，并从目录和湖仓两个既有入口检查修正页五语及客户端确认/来源 Modal；切语种不得清空草稿、确认状态、绑定请求或改变三次尝试规则，原标题正文/历史标识须保留。原卡预算内本补充已完成，无未实现文案范围。

## 同卡补充：泰语窄屏 Select 宽度约束

- Task `task_cb9080b252de` / Dispatch `ctx_5ba6e2b8eb83`，继续原 A 卡剩余预算；开始时原分支 HEAD `d16b70c96b54f54787bf1a86090d4857d0085a43`，status clean，remote 与工作区无变化，未扩卡或派子 Worker。
- 根最新验收反馈：正式 A51、九篇原 HTTP 导入/版本/检索/拒绝已 PASS，本轮直接复用这些未变范围证据。泰语真实 390 页面 `clientWidth=390`、`innerWidth=scrollWidth=397`，唯一越界元素为行业 AntD 6 Select，left `84.07`、width `313.67`、right `397.74`；选中长名称为“พลังงานใหม่และระบบกักเก็บพลังงานแบบพกพา”。这是根提供的实页证据，本 Worker 未接触根凭据或复跑业务逻辑。
- 仅对 `industry-catalog/styles.module.css` 作三行局部变化：原 form/columns label 增加 `max-width:100%`，其直接 Select 增加 `min-width:0; width:100%; max-width:100%`，局部 AntD 6 `.ant-select-content` 增加 `min-width:0; max-width:100%`。沿用原 minmax 网格及 AntD 6 已有单选值省略/悬浮 title 行为；本地冻结包 `antd/es/select/style/select-input.js` 确认值容器为 content，不针对旧 selection-item。
- 所有新规则均以本 CSS Module 的 `.form` / `.columns` 限定；没有增加全局 overflow 隐藏、改动原资料/按钮样式或修改 TS/属性。完整 title、原 aria-label、实际选项与业务正文保持原实现。
- 用既有 PostCSS `8.5.23` 对该 CSS 做语法解析，通过（13 个顶层节点）；`git diff --check` 及暂存后 `git diff --cached --check` 通过。仅 CSS/记录差异，不重复类型、业务测试或重型构建；未装依赖、未启动服务、未复制 locale 端口、未访问 DB/env/模型。
- 按原名 `IT-B45 三行业新版样例资料` 追加一笔仅 CSS + 本记录的本地候选，父提交为上述 `d16b70c9`；完整 SHA 随本 Task 最终 `worker_done` 交接。Writer STOP / clean，以提交后 `git status --porcelain` 空输出为证；不 push。
- 剩余由根接收增量、实际生产重构建并同源复验泰语 390 与 1440：页面无横向溢出，Select 右边界不超视口，完整选中值 title 与 aria-label 保留，原资料与按钮展示不受影响。本 Worker 的 CSS 语法/差异检查不冒充实页布局通过。
