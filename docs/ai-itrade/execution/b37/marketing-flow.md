# IT-059-A / IT-B37-A 营销任务纵向流程与按钮优化

- 候选 Writer：当前注册 Orca Worktree `/Users/lei/orca/workspaces/aij-itrade/b37-marketing-flow`，分支 `weiyang86/b37-marketing-flow`，单 Writer，无子 Worker。
- Task `task_db228efffcdf`；Dispatch `ctx_60a193bd4e67`；起点 `61bc282d2c6f76331ab73f2ead41a39b858b9457`，开始时工作区干净。
- 根合同：只读 `docs/ai-itrade/execution/BATCH-20261205-B37.md`，从主工作区定向读取；本卡不改根合同、队列、registry 或 dev，不 push。
- 状态：候选完成，正式 `verify:task`、真实应用与集成接收由总控执行；候选提交 SHA 及最终 clean 证明随 worker_done 回传。本记录不代表负责人接收或独立复核。

## 复用与本次差异

写入前已读本工作区 Web `AGENTS.md`、随当前安装 Next 16.4.5 提供的 `use-client.md`、`server-and-client-boundary.md` 和 CSS 指南。应用 `frontend-design`，沿用业务蓝 `#166bd2`、深蓝 `#173b64`、辅助文字 `#56718e`、浅蓝 `#edf5ff`、原边框与白底；字号分工明确，继续继承原壳字体，不加载新字体或依赖。流程编号是实际操作顺序，无浏览完成标记。

已核对并接续本仓 Conversation、Workbench、Plan、PlanGeneration、Output、Channels；不需要 Foundation 新能力。方案样式真实文件为 `marketing-plan/plan.module.css`，本卡不改该文件，也不创建不存在的 `panel.module.css` 代替原 owner。新增的 `marketing-experience/flow-heading.tsx` 与 `flow.module.css` 只提供营销步骤标题，无状态、请求或权限 owner。

精确产品差异路径，前缀均为 `apps/web/app/ai-itrade/_components/`：

| 路径 | 差异 |
| --- | --- |
| `marketing-experience/conversation.tsx` | 2.1 原四问与问题序号；2.2 全宽下方简报、保存与返回修改；保存提示取实际 saved/ready/saving |
| `marketing-experience/experience.module.css` | 单列简报流、摘要内部响应式、主蓝按钮白字与 44px 操作区、手机换行 |
| `marketing-experience/flow-heading.tsx` | 复用的营销序号、标题、说明、真实状态展示 |
| `marketing-experience/flow.module.css` | 对应编号与标题局部样式 |
| `marketing-experience/channels.tsx` | 4.1 选渠道查看成果 → 4.2 复制/下载后前往渠道发布，仍使用原预览回调 |
| `marketing-workbench/marketing-workbench.tsx` | 横向 1–4 保持；1.1 信息 → 1.2 保存并继续；内容后展示主操作与下一步；接入流程只保留一个明确继续入口，消除不可用方案旁另一个通用“下一步” |
| `marketing-workbench/marketing-workbench.module.css` | 操作区分层、返回/调整/继续主次、44px 控件与摘要、3px 焦点、390px 换行 |
| `marketing-workbench/marketing-workbench.test.mjs` | 验证不能通过重复 footer 下一步绕过不可用方案，继续回调只导航 |
| `marketing-plan/panel.tsx` | 2.3 资料选择及明确生成 → 2.4 核对并保存方案；历史移到结果之后使 DOM/键盘顺序一致；可用提示排除 dirty/busy/conflict/拒绝/待切换/非当前来源 |
| `marketing-plan/contract.test.mjs` | 更新业务文案断言，覆盖真实可用状态、dirty/busy/历史状态与只读展示不执行写入/AI |
| `marketing-plan-generation/panel.tsx` | 未有保存成果时给出简短 3.1 提示，已有成果继续优先显示原成果预览 |
| `marketing-output/preview.tsx` | 3.1 核对保存成果 → 3.2 在预览内容之后下载或明确发布，保留所有原围栏 |
| `marketing-output/preview.module.css` | 成果下方操作区及手机纵向按钮 |
| `marketing-output/output.test.mjs` | 简报状态只能来自已保存输入，保存中/缺需求不得宣称已保存，查看不保存 |

本执行记录为第 15 个差异文件。未改任何 Controller、状态机、API、DTO、宿主、schema、registry、依赖或锁文件，也未写贸易导入路径。没有数据库、接口、权限合同或日志变更；原脏输入、CAS/版本、权限、晚到响应、历史 source1/current5、同源公开链接规则继续由原 owner 执行。页面和按钮布局有变更；查看、切换、选资料或渠道仍不隐含保存、AI 或发布。

## 候选验证

所有命令均在本候选工作区执行，未加载 `.env`，未连接 DB，未启动 API/Next Web，未调用付费模型。

1. `pnpm install --frozen-lockfile --ignore-scripts` 通过；本工作区独立依赖，不复制/共享 `node_modules` 或凭据。
2. `pnpm --filter @aij/contracts build` 与 `pnpm --filter @aij/sdk build` 通过，仅生成已忽略产物，供原契约测试消费。
3. 下列原范围回归最终 **121/121 通过**（初次 117/118，唯一失败为旧标题“方案已保存，确认后继续生成文案”和旧入口文案断言；已按实际纵向 UI 更新，并增加状态/继续入口行为验证）：

   ```sh
   node --test apps/web/app/ai-itrade/_components/marketing-workbench/*.test.mjs apps/web/app/ai-itrade/_components/marketing-plan/*.test.mjs apps/web/app/ai-itrade/_components/marketing-plan-generation/*.test.mjs apps/web/app/ai-itrade/_components/marketing-output/*.test.mjs apps/web/app/ai-itrade/_components/marketing-experience/*.test.mjs
   ```

   包括原任务保存恢复、方案/文案精确绑定与显式生成、渠道导出权限、拒绝与晚到、历史全文/海报、source1/current5 以及公开链接/发布围栏回归。完整输出在本机 `/tmp/b37-a-tests.log`。
4. `pnpm exec tsc --noEmit -p` 分别指向 `marketing-workbench/tsconfig.json`、`marketing-plan/tsconfig.json`、`marketing-plan-generation/tsconfig.json`，全部通过；依赖导入覆盖本卡 Conversation、Channels、FlowHeading、Output。
5. 对全部变更 TSX 和 MJS 运行 `pnpm exec eslint <精确变更文件> --max-warnings=0` 通过；PostCSS 解析本卡 4 个 CSS module 通过；`git diff --check` 通过。

## 合成静态视觉证据与限制

使用实际 React 业务组件及实际局部 CSS，SSR 合成任务/方案/文案到 `/tmp/b37-a-layout/`，经仅本机静态 HTTP `127.0.0.1:4857` 和 Orca CLI 浏览器检查。fixture 每页均明显标记“合成静态排版，不支持保存、生成、下载或发布”，不含真实会话，也不作为真实接口/付费调用/发布成功证据。临时服务器交付前停止。

- 1360px 桌面第 2 步全图：`/tmp/b37-a-layout/step2-desktop.png`；已保存简报在问答下方，2.3 → 2.4 顺序明确，顶部横向 1–4 保持。
- 390px 第 2 步全图：`/tmp/b37-a-layout/step2-mobile.png`；宽度/scrollWidth 均为 390，2.1 → 2.2 → 2.3 → 2.4；主按钮为 `rgb(22,107,210)` 白字，未发现可见 button/summary 高度小于 44px；不可用时仅一个禁用“下一步：成果预览”，无通用下一步旁路。
- 390px 第 3/4 步全图：`/tmp/b37-a-layout/step3-mobile.png`、`step4-mobile.png`；第 1/3/4 步均宽度/scrollWidth 为 390、可见按钮至少 44px；第 3 步保存海报/全文优先，3.2 操作在内容下方，生成设置/历史编辑保持折叠；第 4 步原渠道预览入口保留。
- Orca 后台页面 `document.hasFocus() === false`，虽 Tab 可移动 activeElement，`:focus-visible` 的真实窗口键盘呈现未能由此次后台静态检查证明；已提供 3px 焦点 CSS，总控需在真实页面确认键盘焦点。没有把该检查表述为真实应用交互验收。

## 总控接收与人工验收

无需根宿主接线或适配；原 MarketingTasksPanel 已提供同一 saved/dirty/busy、方案选择与继续回调。总控精确接收候选后登记/运行正式 `verify:task`、完成必要集成构建和新版页面刷新；本卡没有重型全量 build，也未进行真实 HTTP/页面验收。

在根已核验的隔离验收环境，仅使用合成任务或原已保存测试成果：

1. 检查顶部 1–4 与 390px 适配；第一步填写后显式保存，再进入对话，导航不能发起 AI。
2. 在第二步回答四问，确认简报位于下方；修改后不能继续显示已保存，保存中按钮锁定。2.3 选资料不执行模型；原权限、来源限制和显式生成入口保持。为遵守本批 0 新付费调用，真实成功成果复用已有授权保存结果。
3. 加载已保存当前方案可继续；审阅 dirty/busy/版本冲突/历史来源不显示当前可用提示且不能从 footer 旁路。上一步、横向导航及历史查看不隐含保存或生成，原输入与控制器保留。
4. 第三步核对已保存海报/全文或落地页，再下载/发布；原历史 source1/current5 不混用当前简报，权限拒绝/晚到不产生下载或发布，公开链接仍以原活动 owner 为准。第四步选渠道只开预览，复制/下载继续使用原导出权限。
5. 用真实窗口键盘核对焦点与全部控件顺序；无需为本卡引入新模型调用、DB owner 或配置。

候选 Writer 在一次固定标题本地提交及 clean 核对后 STOP，由总控集成 Task 登记正式证据及最终 origin/dev 推送。未实现项仅为明确交给根的真实应用/集成验收，无根代码接线需求、无已知功能阻塞。

根接续：STOP/clean后精确接收候选`dd432400a77490cf454c8dc03eb424225c4b59dc`；IT-059-A `run-ILO37Y`、M `run-M0P0KM`正式PASS，最终Web生产构建与真实18张桌面/手机页面自查通过。原已保存测试成果、四问本地输入、dirty继续禁用、GET-only导航及真实窗口Tab/3px焦点和44px按钮已验证，没有付费调用或原任务写回。根CODE_VERIFIED/OWNER_CHECK_PENDING，详见[B37记录](../BATCH-20261205-B37.md)。
