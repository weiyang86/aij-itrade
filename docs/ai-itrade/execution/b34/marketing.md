# IT-B34-B 营销流程简化与等待状态修复

- 候选任务：IT-056-B / IT-B34-B。
- Task：`task_1b39a4e86c64`；Dispatch：`ctx_ae657084b931`；Writer：`term_f7c9e183-4a9e-4436-886b-905c5c490f30`。
- Orca 注册 Worktree：`/Users/lei/orca/workspaces/aij-itrade/b34-marketing`；分支：`weiyang86/b34-marketing`。
- 起始业务 SHA：`79047f0a6950f9b750f564483292d62f31ff12ba`，开始时工作区干净。
- 交付状态：候选自查完成，等待总控集成与正式验证；不代表负责人接收。未操作原 dev、远端、真实库或付费模型。

## 本次差异与来源

直接接续起始 SHA 内的营销页面、业务状态机与原 AIJ 生命周期，不迁入新的通用实现，不改 Admin 外壳。

1. 步骤 2：方案重点优先展示；资料选择、完整编辑与历史可展开。客户视图去掉方案、资料、成员的原始编号、Run、Trace、Prompt、内容摘要和 UTF-16 偏移，保留资料名称、保存版本与引用页码。下一步明确为“预览文案”。
2. 步骤 3：方案依据默认折叠，保留任务、方案及来源版本；文案结果置于历史前方，时间按北京时间简洁显示。停止把生成记录、不可变绑定、哈希和执行元数据作为客户操作步骤。任务信息移入可展开区，营销主内容占据现有蓝色产品布局的全宽。
3. 步骤 4：选择文案、编辑、审核、发布的展示去掉原始编号，保留业务标题、版本和真实权限状态；审核面板从宿主带入活动时显示活动名称，独立入口仍可使用原有编号输入。独立审核、自审拒绝、准确版本批准、明确发布和撤回全部继续调用原 owner。
4. 文案控制器新增同请求状态监控。页面恢复或提交后，仅对已绑定执行记录、当前任务版本、本人发起且有操作/读取权限的 queued/running 记录调用原 `refresh`。查看已有执行结果不依赖新调用执行开关；不会自动调用 `submit`。资料/方案忙或有未保存修改、权限失效、冲突、未知、终态、错误、隐藏页面及卸载均停止自动读取。
5. 自动读取最多 12 次、间隔从 3 秒逐步到 10 秒；达到上限只暂停查看，保留真实 queued/running 状态，提供人工查看路径。它不会把等待时长转换为失败，不修改预算或重新执行。结果不确定时禁止另开生成；已确认失败仍可由用户明确发起新生成，界面提示费用。
6. 刷新响应补充原任务版本、语言、请求者及已绑定执行记录一致性校验，拒绝异步响应改绑；410/429 提供安全提示。编辑区也遵守源任务未保存/忙状态。

复用及核对路径：

- `apps/web/app/ai-itrade/_components/marketing-plan/state.ts` / `panel.tsx`：B32 的已绑定记录自动刷新资格、有限次数和可见性处理模式。
- `apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-state.ts`：原请求键重试、会话清理、历史、CAS 保存、导出；本次继续作为唯一文案状态机。
- `apps/web/app/ai-itrade/_components/marketing-plan-generation/composition.ts`：原保存方案绑定校验及原控制器组合，未修改。
- `apps/api/src/plugins/ai-itrade/marketing-generation/marketing-generation.service.ts`：原 `refresh → reconcile → model.read`，源、身份、作用域和审计前后核验，终态持久化与版本追加；未修改实现。
- `apps/api/src/plugins/ai-itrade/model-execution/{marketing-model.service.ts,fixed-agent-model.service.ts}`：固定 Agent、原 run 的前后作用域核验及原 AIJ read；仅阅读。
- `apps/api/src/plugins/aij-ai/ai-center-run.service.ts`：原提交入队、原执行和 Job 终态协调；仅阅读。
- `apps/api/src/async-runtime/{runtime-worker.service.ts,job.service.ts}`：原注册 Job、claim/execute、租约与有限重试；仅阅读。

使用 frontend-design 技能，沿用 `#1976d8 / #166bd2 / #244e78 / #edf5ff / #dce8f6` 及产品原字体、控件、焦点样式，不更换外壳。UI 修改前已阅读本 Worktree `node_modules/next/dist/docs/` 的 `use-client`、CSS 和 client-side-data-fetching 文档。

## 根因与总控边界

总控邮件已确认：原 run succeeded、Job completed、已有一条 trace，但业务 generation 仍 queued；先前 failed 记录与 unknown 预算预留需要保留。该事实由总控只读诊断提供，Worker 没有读取真实库、调用原请求或付费服务。

源码吻合此根因：业务 `detail/list` 只读已保存投影；原文案控制器没有自动状态协调，只有手动 `refresh` 才会调用已绑定 run 的 read 并保存成功文案。本次修复是实际缺失的恢复/刷新链路，配合真实后端协调合同，不是显示超时。

本请求不需要另建执行器、补发 Job 或修改共享 fixed-agent / aij-ai runtime。共享源码的 read 已负责权限及终态协调，完成的原 run 应由现有营销 refresh 投影回来。若总控真实验证发现 read 失败，应根据原错误和作用域证据修共享 owner；不要用新 submit、预算清零或重复 paid 请求兜底。

额外展示范围已经总控逐项授权：

- `apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace-contents.tsx`
- `apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace.module.css`
- `apps/web/app/ai-itrade/_host/b8-client-modules/marketing-publication-stage.tsx`
- `apps/web/app/ai-itrade/_components/campaign-review/campaign-review.tsx`
- 对应相邻目标测试；没有改这些模块的 controller/state/API 合同。

## 精确代码与测试路径

```text
apps/api/src/plugins/ai-itrade/marketing-generation/marketing-generation.test.ts
apps/web/app/ai-itrade/_components/campaign-publication/campaign-publication-panel.tsx
apps/web/app/ai-itrade/_components/campaign-review/campaign-review.tsx
apps/web/app/ai-itrade/_components/campaign-review/campaign-review.test.mjs
apps/web/app/ai-itrade/_components/campaign-workbench/campaign-workbench.tsx
apps/web/app/ai-itrade/_components/campaign-workbench/campaign-workbench.test.mjs
apps/web/app/ai-itrade/_components/marketing-plan-generation/panel.tsx
apps/web/app/ai-itrade/_components/marketing-plan-generation/contract.test.mjs
apps/web/app/ai-itrade/_components/marketing-plan-generation/layout-check.mjs
apps/web/app/ai-itrade/_components/marketing-plan/panel.tsx
apps/web/app/ai-itrade/_components/marketing-plan/contract.test.mjs
apps/web/app/ai-itrade/_components/marketing-result-compare/marketing-result-compare.tsx
apps/web/app/ai-itrade/_components/marketing-result-compare/marketing-result-compare.test.mjs
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-display.ts
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-refresh.ts
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-state.ts
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-panel.tsx
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation.test.mjs
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.tsx
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.module.css
apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace-contents.tsx
apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace.module.css
apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace.test.mjs
apps/web/app/ai-itrade/_host/b8-client-modules/marketing-publication-stage.tsx
docs/ai-itrade/execution/b34/marketing.md
```

## 验证与影响

Worktree 独立执行 `pnpm install --frozen-lockfile --ignore-scripts`，无依赖或锁文件差异。为校验准备了现有 contracts/sdk/ui/core/runtime-contracts 包的本地 dist，并执行既有 `prisma:generate` 编译命令；该脚本固定端口 1、清除凭据环境且不加载 .env，不连接数据库。未运行生产全量构建。

通过：

```sh
node --test apps/web/app/ai-itrade/_components/marketing-workbench/*.test.mjs apps/web/app/ai-itrade/_components/marketing-plan/contract.test.mjs apps/web/app/ai-itrade/_components/marketing-plan-generation/contract.test.mjs apps/web/app/ai-itrade/_components/campaign-workbench/*.test.mjs apps/web/app/ai-itrade/_components/campaign-publication/*.test.mjs apps/web/app/ai-itrade/_components/campaign-review/*.test.mjs apps/web/app/ai-itrade/_components/marketing-result-compare/*.test.mjs apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace.test.mjs
TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/marketing-generation/marketing-generation.test.ts apps/api/src/plugins/ai-itrade/marketing-plan-generation/marketing-plan-generation.test.ts apps/api/src/plugins/ai-itrade/model-execution/marketing-model.test.ts
pnpm --filter @aij/web typecheck
pnpm --filter @aij/api typecheck
git diff --name-only -- '*.ts' '*.tsx' '*.mjs' | xargs pnpm exec eslint --max-warnings=0
pnpm exec eslint apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-refresh.ts apps/web/app/ai-itrade/_components/marketing-workbench/marketing-display.ts --max-warnings=0
git diff --check
```

- Web/宿主目标回归：180 项通过。包括执行开关关闭时恢复已成功的原 run、queued/running/failed/unknown、原失败历史保留、12 次暂停、页面更新不推迟既有读取、页面隐藏/卸载、未绑定禁止自动恢复提交、权限/源版本/输入保护、绑定漂移拒绝，以及原导出/自审拒绝/发布合同。
- API/原模型 owner 回归：42 项通过。新增已绑定 queued 投影恢复成功及终态刷新无提交、无重写证据；既有真实 AIJ 方法配合模拟数据库测试仍通过，包含原预算及入队幂等。测试没有真实数据库或 provider 调用。
- Web、API 和 API 测试类型检查通过；目标 ESLint 零警告通过；diff 检查通过。
- 初次 Web 类型检查因未准备工作区包 dist 失败，准备既有包后重跑通过；初次模型测试同理缺 runtime-contracts dist，准备后通过。展示文案变化引起的旧断言已同步为客户可读信息及隐藏原始编号断言，没有跳过测试。
- 数据库/schema/migration、共享 SDK、依赖、锁、原模型执行、预算与发布实现均无差异。API 请求、原 IDs、CSRF、会话、RBAC、企业 scope、幂等键和审计 owner 不变。
- 自动刷新会沿用原 generation-refresh / generation-settle 审计动作，增加有限的同请求状态检查；不产生新的付费执行、模型成本真值或独立日志账本。

## 布局证据与真实限制

`layout-check.mjs` 使用生产 view/controller 与合成合同输入生成静态页面，并模拟 CSS Modules 独立命名空间，支持 `queued/succeeded/unknown/plan/publication`。静态接口拒绝任何变更/付费动作。Orca 内置浏览器检查 1440×1000 与 390×844；五个场景的 document scrollWidth 均不超过 viewport。实际查看过文案手机、方案桌面、发布手机和未知结果手机截图。

证据保存在当前机器 `/tmp/it-b34-marketing-layout/`，包括 `content-{desktop,mobile}.png`、`plan-{desktop,mobile}.png`、`queued-{desktop,mobile}.png`、`unknown-{desktop,mobile}.png`、`publication-{desktop,mobile}.png` 及 HTML。重新生成示例：

```sh
node apps/web/app/ai-itrade/_components/marketing-plan-generation/layout-check.mjs /tmp/it-b34-content.html succeeded
```

仅用独立临时端口 39734 提供过静态文件，结束前关闭临时服务及 Worker 浏览器页；没有启动或变更 root Web/API。截图是布局证据，不能替代真实会话、HTTP、自动计时、独立审核或公开发布验收。

总控接收后需要：

1. 精确接收上述差异及两个新增 helper，执行正式 `verify:task` 与注册质量门禁；本基线未包含 IT-B34-B 的正式登记，Worker 不改 registry/队列。
2. 在总控原会话进入指定营销任务并恢复当前 queued 文案，确认仅请求原 `/requests/:id/refresh`，出现已保存文案与对应方案来源，没有新 submit/Job/trace/预算重置，先前 failed/unknown 历史仍在。
3. 验证真实无权限、源版本变更、会话撤销路径；审核通过仍要求不同成员，且批准后仍需显式发布。公开页、留资和发布必须由总控按原真实前置验证。
4. 按负责人流程登记、集成、正式卡片提交和必要推送。Worker 的本地提交仅为目标自查通过候选，未声称真实请求或公开发布已验证。

STOP：Writer 交付自查后的隔离候选并停止写入，等待总控接收；没有自动续跑其他任务。

## 总控正式接收

封口 follow-up Task `task_66244e02e77e` / Dispatch `ctx_1a7a45adfdd6` 仅将上述25路径按原名提交为 `1df2027161215120596edff4f26e9553d4ac8d44`，工作区 clean 并再次 STOP 后总控精确接收。`pnpm run verify:task -- IT-056-B` 为 PASS，报告 `.artifacts/verification/IT-056-B/run-NjjsUN/report.json`。总控已通过原 refresh 接口恢复截图同一个成功 Run 为结果版本1，随后实际新编译 API读回成功与原失败历史，匿名401/跨企业403、原活动/审核目录通过；Run/Job/Trace未增加，预算槽仍61，历史 unknown预留保持。原独立审核/发布后端零修改，复用原真实验收及本次目标回归，不冒称本批新增公开发布。

真实 Orca 页面确认当前方案、396字符文案、发布来源选择可读；桌面1440与手机390截图逐张检查，无横向溢出，无原始UUID/Run/Trace/Prompt和客户不需要的执行记录。来源选择仅在内存操作，没有新创建或公开发布活动。正式组合依赖根集成 `task_b36700174c17` 与批次最终 head，状态 CODE_VERIFIED / OWNER_CHECK_PENDING，仍待负责人接收。

## 候选本地提交交接

根据总控后续派工 `task_66244e02e77e` / `ctx_1a7a45adfdd6`，仅精确暂存上列 25 个候选路径并作本地候选提交，标题逐字为 `IT-B34-B 营销流程简化与等待状态修复`；没有继续修改产品代码、推送或操作原 dev。

本次是目标自查通过候选，不是正式验收或负责人接收。根工作区的正式 `verify:task`、真实 HTTP/UI、独立审核与发布验收，以及最终接收仍待总控完成。

STOP：完成候选本地提交后停止写入，将完整 SHA 与干净工作区状态交回总控精确集成。
