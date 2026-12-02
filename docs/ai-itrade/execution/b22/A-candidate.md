# IT-B22-A 营销主流程与原型布局收口

状态：UNVERIFIED_PATCH / OWNER_CHECK_PENDING。Writer 在交接发出后明确 STOP；没有本地卡片提交、push、模型调用、DB 或原宿主写入。

起始与当前 HEAD：`b864da488df9103c6d5baf00625db55fe1eeaded`，已验证 B21 integration `task_c489d2da80ec`。本地注册工作区 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B22-A`，分支 `weiyang86/ITRADE-B22-A`，Task `task_174b75b2f73d`，Dispatch `ctx_6922690835b7`，Run `run_ea85fb033593`。开工时工作区干净，未接管其他差异。

## 最小接线合同

```ts
// marketing-workbench/marketing-tasks-panel.tsx
renderPublicationStage?: (task: SavedMarketingTask) => ReactNode;
// marketing-workbench/types.ts
publicationStage?: ReactNode;
```

这里 `SavedMarketingTask` 等价于已有 `MarketingTaskSnapshot["task"]`。已有 `MarketingTaskSnapshot` 是 JSON 导出信封，不能为导航伪造 exportedAt 或调用导出。类型差异已向 root 说明并获确认。

TasksPanel 仅在第四步且 task.enterpriseId 匹配当前已授权企业时调用 renderer，直接传 controller 的真实保存任务对象；不把未保存输入或当前浏览步骤伪装成保存版本。返回节点外有 sessionKey / enterpriseId / taskId / revision key，任一变化会重新挂载原活动 owner；缺少 renderer 或返回 null/false 时展示原活动入口指引，不显示假发布按钮或声称服务不存在。

root 在 `business-workspace-host.tsx` 原 marketing 挂载点注入原 CampaignWorkspaceContents / CampaignReviewPanel / CampaignPublicationPanel / LeadManagementPanel，沿用 campaigns 入口的 API、authenticated session、member、enterprise rights 和 SideEffectFence。由 root 实现并传 `initialTaskId={savedTask.id}` 的原活动 owner 准确任务范围；本补丁没有触碰该 owner 或宿主。不要把未保存 draft 当活动内容，也不在接线时自动生成、保存、审核或发布。

## 精确差异

- `marketing-workbench/types.ts`：添加 publicationStage 展示槽。
- `marketing-workbench/marketing-tasks-panel.tsx`：添加 renderer；任务选择器收紧为一行，保留合成验收标签；任务历史/快照与原独立文案分别显式展开。补上独立文案 dirty/pending 回传，阻止有未保存审阅时替换任务、输入或来源；不把自身 dirty/pending 反馈成自己的 sourceBusy。
- `marketing-workbench/marketing-workbench.tsx`：四步保留，方案/方案文案在稳定 hidden 槽中保持挂载，步骤切换不会丢选定方案或编辑器。主区域移除重复外层卡片与虚假的禁用发布动作；第三步的“发布与获客”仅导航，第四步使用原活动槽。来源与版本上下文保留，任务 UUID 改为展开查看。
- `marketing-workbench/marketing-generation-panel.tsx`：继续使用原 controller、人工版本、历史、对比和导出；历史与请求技术信息展开查看；增加可选 interaction 回传。
- `marketing-plan/panel.tsx`：继续原 source/controller/版本审阅，历史、来源编号、Run/Trace/SHA、成员改为展开查看；资料标题、来源性质和精确资料版本仍直接可见。
- `marketing-plan-generation/panel.tsx`：保存方案版本与资料标题/版本保持可见，任务/方案 UUID、发布编号、绑定摘要改为展开查看。原 composition、binding 校验、CAS、409 输入保留与导出 fence 均未改动。
- `marketing-workbench/marketing-workbench.module.css`：仅局部类，沿冻结原型蓝色与 shell-unit 间距；主区域单列结果、上下文侧栏、紧凑选择器、history disclosure，390 下按钮/summary 至少 44px、表单 16px；未改全局样式或公共外壳。
- 测试：更新 4 个原目标测试文件的实际布局/动作断言，新增 publication success/fallback/准确保存对象/隔离 key/无导航写入、稳定方案文案槽及 legacy dirty/pending guard 覆盖。

服务端/API/权限/审计日志/数据库影响：无新接口或 owner；不改 DTO、服务端权限、不可变版本、CAS、审计或导出 SideEffectFence。保持旧 standalone 文案/历史/导出能力，未提供图片后端或新发布后端。

## 实际验证与限制

- PASS：`git diff --check`。
- PASS：`node --check` 对 `marketing-workbench/{marketing-workbench,marketing-tasks,marketing-generation}.test.mjs` 和 `marketing-plan/contract.test.mjs` 四个修改后的 JavaScript 测试文件。
- UNAVAILABLE：五个目标组件测试已尝试同一 `node --test` 命令，五个文件均在加载阶段因 `Cannot find module 'ts-node'` 失败，0 个测试用例执行。不是组件通过证据。
- UNAVAILABLE：`pnpm exec tsc --noEmit --project apps/web/app/ai-itrade/_components/marketing-workbench/tsconfig.json` 返回 `Command "tsc" not found`。
- UNAVAILABLE：目标 `pnpm exec eslint .../marketing-workbench.tsx --max-warnings=0` 返回 `Command "eslint" not found`；其余目标 lint/type 检查因此未运行。
- 工作区没有独立 node_modules、Next 本地文档或 SDK dist；没有安装、借用其他工作区 node_modules 或复制凭据。没有运行 dev server、真实 HTTP、模型、DB、浏览器或 1440/390 截图。此工作区没有可声称已运行的访问地址。
- 正式 verify:task、注册与质量门禁由 root 串行处理；未将未验证补丁提交成 CODE_VERIFIED。

root 在已隔离安装的集成工作区运行：

```sh
node --test apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks.test.mjs apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation.test.mjs apps/web/app/ai-itrade/_components/marketing-plan/contract.test.mjs apps/web/app/ai-itrade/_components/marketing-plan-generation/contract.test.mjs
pnpm exec tsc --noEmit --project apps/web/app/ai-itrade/_components/marketing-workbench/tsconfig.json
pnpm exec tsc --noEmit --project apps/web/app/ai-itrade/_components/marketing-plan/tsconfig.json
pnpm exec tsc --noEmit --project apps/web/app/ai-itrade/_components/marketing-plan-generation/tsconfig.json
```

对补丁全部修改的 TS/TSX/MJS 做定向 eslint（无重型构建/费用套件），并执行适用原宿主/model-flow 回归及正式任务检查。

## 原生验收与后续依赖

1. root 在原认证营销入口加载服务器任务；检查保存、重开、草稿输入保留、只读和拒绝状态。打开第二步选择精确来源，第三步核对保存方案版本、文案版本、历史与导出。导航不增加保存、模型或发布调用。
2. 返回第二步再回第三步，方案选择、来源选择和文案编辑器仍在；dirty 时任务替换/源输入受阻。展开/收起独立文案不丢审阅；独立文案自己的保存不会被自身 sourceBusy 锁住。409 继续保留原输入。
3. 第四步确认原活动 owner 仅见当前保存任务；review/publication/leads 保持原服务端拒绝路径。renderer 缺失时显示原入口指引；无保存任务、跨企业、切换账号或任务版本不残留旧活动/下载。
4. root 按 1440/390 实页逐张目视并检查 console/overflow。`[aria-label="营销操作"]` 的“进入方案文案步骤”仍保留；UUID/SHA 现在在 disclosure 内，旧 B21 脚本如检查 innerText 中的 planId，必须先明确展开“待生成方案的任务与来源编号”或“当前文案的不可变来源绑定”，不能为测试重新默认展示技术信息。
5. 原活动任务范围接线、正式验证、集成提交和负责人验收仍是下游依赖；本卡不宣称已发布、可服务器访问或客户交付验收完成。

精确代码补丁（不含本交接）：`/tmp/IT-B22-A-b864da4.patch`。也可在本工作区按上述三个授权目录读取 `git diff --binary`；不含其他 Worker 差异。

STOP：此交接为最终候选，Writer 停止写入，等待 root 接收或新派工。
