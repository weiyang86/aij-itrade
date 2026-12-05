# IT-060-A 营销方案分步 Tab 与生成指引

状态：候选范围校验通过，待根集成及 OWNER_CHECK_PENDING；不代表正式接收。

- 固定提交标题：`IT-B38-A 营销方案分步Tab与生成指引优化`。
- 基线：`f562ee7004d562b8d2a069bd132eda5464d51508`。
- Worktree：`/Users/lei/orca/workspaces/aij-itrade/b38-marketing-tabs`；分支 `weiyang86/b38-marketing-tabs`。
- Task：`task_ea961a4d78d3`；Dispatch：`ctx_fda6fff07c1f`。
- 只读根合同：`/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/docs/ai-itrade/execution/BATCH-20261205-B38.md`。
- Writer：本 Orca worker，独立完成，无子 Worker。提交 SHA 随交接回报，候选提交后 STOP，不 push。

## 实际差异与复用

沿用基线的 Conversation、Plan、GenerationView、TasksSession 与全部原控制器/API。新增业务局部 `marketing-experience/plan-tabs.tsx`，复用既有 `knowledge-portal/model.ts` 的 `adjacentTab`，沿既有 RetainedTabs 的 roving focus、左右方向键、Home/End 与 ARIA 关系组织导航；未复制通用后台、状态机或另建方案 owner。

| 路径（均在 `apps/web/app/ai-itrade/_components/` 下） | 差异 |
| --- | --- |
| `marketing-experience/plan-tabs.tsx` | 四个 Tab、稳定 panel ID、上一项/下一项、切换后的焦点恢复；导航不保存或执行模型 |
| `marketing-experience/{conversation.tsx,experience.module.css}` | 原问答和简报各在一个 panel；完成第四问可查看简报，保存后明确去选择资料；隐藏时继续挂载 |
| `marketing-plan/{panel.tsx,types.ts,plan.module.css}` | 一个原 PlanSession 包含资料与审阅两个 panel；生成后明确“查看已生成方案”，历史仍在审阅页 |
| `marketing-workbench/{marketing-tasks-panel.tsx,marketing-workbench.tsx,types.ts,marketing-workbench.module.css}` | 局部 Tab 状态保留于原 TasksSession，按会话/企业/任务隔离；原总步骤 1–4 保留，390px 也为一行；确认方案后显示全局续步入口 |
| `marketing-plan-generation/{panel.tsx,types.ts}` | 先基于原始 props 区分只读、执行权限、busy、任务/方案 dirty、缺当前保存方案，再传精确说明；新增可选 `onReturnToPlan` |
| `marketing-workbench/marketing-generation-panel.tsx` | 接收 `generationBlockReason` 和导航 action；提示放在生成入口附近，已有保存成果在折叠生成设置前展示 |
| `marketing-experience/{plan-tabs.test.mjs,b38.browser-fixture.mjs}` | 局部导航/原 controller 保留回归，以及明确标识的合成浏览器夹具 |
| `marketing-workbench/{marketing-generation.test.mjs,marketing-tasks.test.mjs,marketing-workbench.test.mjs}`、`marketing-plan-generation/contract.test.mjs` | 原权限断言、回到方案、续步可见性、精确拒绝与成果顺序回归 |

局部导航状态不含任务 revision，因此保存简报后仍停留当前局部页；原 Conversation key、Plan binding 和 GenerationSession 的会话/企业/任务/revision 身份隔离保持原合同，实际换版本仍走原 owner 生命周期。局部 Tab 切换不更换 key、不卸载 Conversation/Plan，也不调用它们的保存、生成或发布方法。

## 生成指引及影响

- 缺失、历史或无效的保存方案：回第 2 步的 2.4 选择当前任务可用保存版本。
- 任务/简报 dirty：回 2.2 保存；方案 dirty：回 2.4 保存；有文案 dirty/pending/conflict 时不提供绕过原约束的返回动作。
- busy：等待当前任务或方案操作完成；缺 AI 执行权限：联系企业管理员；readOnly：说明只读及有权操作成员。
- 不确定、当前运行、历史版本、来源精确绑定、late/session fence、保存 CAS、导出和发布权限继续由原 controller/composition 判定。原 `executeAllowed` 合成门禁保持原表达式，未以 UI 放开权限；显式原因仅可进一步禁用按钮。
- 返回方案回调已在白名单内的 TasksView 接线；无根宿主新 props、路由、全局类型、registry、环境或依赖接线需求。
- 数据库/schema/API/AI 预算/认证/服务端权限/运行日志无修改；没有数据库、模型、真实导出或发布调用。保存与 AI 仍必须明确点击原按钮。

## 校验

已读取 `apps/web/AGENTS.md` 及独立安装后实际 `node_modules/next/dist/docs/01-app/03-api-reference/01-directives/use-client.md`、相关 forms 指南。应用 frontend-design，保持原蓝色、字体和按钮，未改 Admin 外壳。

1. `pnpm install --frozen-lockfile --ignore-scripts` 通过；本工作区独立 `node_modules`，未复制/共享根依赖或凭据；锁文件无差异。
2. `pnpm --filter @aij/contracts build && pnpm --filter @aij/sdk build` 通过，仅生成被忽略的原包产物。
3. 下列原回归及局部回归合计 **128/128 通过**，最后一次输出位于 `.artifacts/b38-marketing-tabs/target-tests.log`：

```sh
node --test apps/web/app/ai-itrade/_components/marketing-workbench/*.test.mjs apps/web/app/ai-itrade/_components/marketing-plan/contract.test.mjs apps/web/app/ai-itrade/_components/marketing-plan-generation/contract.test.mjs apps/web/app/ai-itrade/_components/marketing-experience/*.test.mjs apps/web/app/ai-itrade/_components/marketing-output/output.test.mjs
```

4. `pnpm exec tsc --noEmit -p` 分别运行 `marketing-workbench/tsconfig.json`、`marketing-plan/tsconfig.json`、`marketing-plan-generation/tsconfig.json`，三项均通过，包含新 UI 的导入闭包。
5. `pnpm exec eslint ... --max-warnings=0` 对本卡全部新增/修改 TS/TSX/MJS（含三份原回归、Generation contract、新 fixture）通过；`git diff --check` 通过。
6. `node apps/web/app/ai-itrade/_components/marketing-experience/b38.browser-fixture.mjs` 通过；仅对原 UI 做小范围合成打包，不运行 Next/API、DB 或模型，不代表真实应用验收。

合成浏览器证据（Orca browser）：390×844 四个局部 Tab 均仅一个可见 panel、焦点落在所选 Tab、`scrollWidth=390`，总 1–4 同一行；1366×900 的 `scrollWidth=1351`，无全页横溢。左右方向键/Home/End 可切换，上一项/下一项和问答前进后输入、活动问题、已选资料、dirty 方案编辑均保留。往返操作调用计数始终只有首次 `list/sources/detail`，没有 save/generate/export/publish。

第三步合成页面已有保存成果、没有当前方案选择时，`营销成果预览` 存在，生成设置默认折叠，具体缺方案说明位于成果后，未出现旧泛化警报；390px 无横溢。截图已人工查看，保存在被忽略的 `.artifacts/b38-marketing-tabs/`：`mobile-{answers,brief,sources,review,results}.png`、`desktop-review.png`。生成 HTML 的可访问路径为本地 `.artifacts/b38-marketing-tabs/index.html`（成果场景加 `?scenario=results`）；页首明确“合成布局与交互证据”，不是产品访问地址。

## 修复过的校验失败及限制

- 第一轮 121 项原回归有 1 项失败：独立 Conversation 的旧“上方需求”文案断言。保留独立视图提示兼容，Tab 视图使用准确的新定位；最终全部通过。
- 扩充合成成果场景时，直接浏览器打包 API producer serializer 引入 server-only Nest/Node 依赖，首次构建失败；改在 Node 序列化生产 sample 后再供浏览器。随后独立浏览器缺 Next 环境常量，已在夹具定义空业务环境；没有读取 `.env`。
- 初次成果夹具缺 version.runId，被原成果 tuple 守卫正确拒绝；仅补齐合成版本元组，未改守卫。一次资料定位使用了未存在的 aria-label 选择器，改用浏览器实际 checkbox 引用后完成校验。最终夹具构建和截图均通过。
- 未运行重型产品 build、根 `verify:task`、真实 HTTP/登录/数据库/付费模型/下载或发布验收。根按合同独占正式任务注册校验、真实应用成功/拒绝路径和 dev 集成；此处不以合成数据替代。

## 根验收与交接

1. 精确接收本候选后，在原已隔离应用进入营销第二步，验证四个 Tab 单块展示、键盘焦点、390px、来源选择与未保存编辑往返保留；导航网络不得出现保存、模型生成或发布写入。
2. 完成四问→确认简报→明确保存→选择资料→明确生成→查看方案；确认方案后再进入成果，沿原 owner 核验真实版本与来源。
3. 第三步分别验缺方案、source/plan dirty、busy、缺 AI 权限和只读；已有真实结果优先显示；无权、历史、不确定、late 与 CAS 原拒绝仍应成立。
4. 无根新增接线、无未实现 UI 项、无候选硬阻塞。正式 `verify:task`、真实应用校验、队列状态、dev/push 均留根处理；本 Worker 按派工只作本地候选提交并 STOP，后续不再写。

## 根正式接收结果

候选`04153456434481456aba886400320511185b312b`在STOP/clean后精确接入原dev。正式`pnpm verify:task IT-060-A`报告`run-9iUMQf` PASS；当前生产应用1440/390四Tab各单panel、输入保持、原结果优先、精确提示及实际Home键3px焦点通过，网络只有读取，无自动保存/生成/发布。10张本卡真实截图逐张查看，批次产品摘要及完整门禁见[B38根记录](../BATCH-20261205-B38.md)。CODE_VERIFIED / OWNER_CHECK_PENDING，候选静态图不替代这些真实证据。
