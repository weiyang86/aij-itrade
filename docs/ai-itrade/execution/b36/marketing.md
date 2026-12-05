# IT-B36-A 渠道成果与预览界面优化

- IT-058-A；Task `task_150bd37612d6`，Dispatch `ctx_6559374a0db1`，Writer `term_cc517b70-e557-4b02-96be-b97c2202b796`。
- 注册子 Worktree `/Users/lei/orca/workspaces/aij-itrade/b36-marketing`，分支 `weiyang86/b36-marketing`，起始 SHA `739e8db4bec7899ea62029ee48a70af460bcb0ed`；开场干净。
- 根/Web AGENTS、B35 营销记录及来源已读。B36 合同不在候选基线，按总控回信只读访问原 dev 的 `docs/ai-itrade/execution/BATCH-20261205-B36.md`，没有写根工作区。
- 状态：目标验证通过的隔离候选；正式 `verify:task IT-058-A`、宿主接线和真实 HTTP/UI 属根 IT-058-M。不是负责人接收，也不是已通过真实应用验收。

## 差异与复用

1. 第四步四张卡变为真实按钮，打开 Ant Design Modal。可在弹窗内切换朋友圈、X、YouTube、Bilibili，支持原 Modal 的 Escape、焦点圈定及关闭后返回触发按钮。打开只读取保存历史/详情；切换仅改变排版，无保存、发布、外部发帖或模型执行。
2. 原 `createMarketingGenerationController` 增加可选 `currentResultOnly`。渠道只选当前企业/任务/源版本的最新成功、非 uncertain 生成记录及其最新结果版本；按原分页继续寻找，历史源不会冒充当前成果。原方案 API 接入时，继续经 `createPlanGenerationComposition` 的原来源/方案绑定 decoder 与不可变 binding key 校验，不新增结果或生成 owner。
3. 朋友圈保留完整配文与 1080×1350 海报；X 按每段 240 个 Unicode 字符做连续帖子，所有段拼回严格等于原文，不声称平台固定字数上限；YouTube 使用首行标题节选、完整说明及 1280×720 封面；Bilibili 使用标题节选、完整投稿简介及 1200×750 封面。各处标明派生排版、画面节选与非 AI 绘画，视频渠道明确没有生成视频/分镜。
4. 弹窗显示保存版本和完整原文入口。长文通过可键盘聚焦的滚动区域查看，下载文案保留全文，没有无提示截断。SVG 只使用原转义函数及固定图形，没有脚本、外链、foreignObject 或网络资源。
5. 所有复制/下载先调用原 `controller.exportSelected` → 原 `exportVersion`；验证保存正文、企业、任务、源版本、生成记录、Run、语言及结果版本。当前结果并发变更、原 binding 重绑、401/403、会话切换、关闭/卸载后的晚到响应均不能到达交付回调。导出权限独立于修改权限，未保存输入不进入成果。
6. 第三步原 `MarketingGenerationView` 先显示真实保存成果，再显示折叠的生成设置/历史刷新和编辑/版本记录。任务选择器在步骤 3/4 默认折叠；dirty、冲突、源状态、拒绝和 uncertain 仍有可见提示。完整文案下载成为成果区的紧凑主操作，未发布链接说明默认收起。沿用原字体、业务蓝 `#166bd2/#1976d8`、墨蓝 `#173b64/#244e78` 和浅蓝 `#edf5ff`，未改壳、导航或字体依赖。
7. 按总控后续真实发现，源版本与当前任务版本不同不再清空成果：完整保存文案与仅由该原文派生的海报仍可查看和授权下载，并醒目标记历史来源/当前版本。没有历史源 draft 的预览不会套用当前新简报或 outputMode，不伪造旧 HTML 页面；当前发布被禁，重新生成设置展开并指引回第二步保存当前方案。用户当前任务和所有原记录均不写入。
8. 原 JSON 导出、历史审阅/CAS、请求恢复、只读刷新、dirty 导航阻挡、Campaign/Publication 及精确版本公开链接保留。历史来源的已有公开链接仍按原元组匹配并明确标记历史，撤回不展示有效链接。

## 根精确接线

新可选类型（`MarketingChannelIntegration` 在 `marketing-experience/channel-workspace.tsx`；输出类型和 helper 从 `marketing-output` 导出）：

```ts
type MarketingChannelExport = Readonly<{
  kind: "channel";
  channel: "wechat" | "x" | "youtube" | "bilibili";
  representation: "text" | "poster";
  action: "download" | "copy";
}>;
type MarketingOutputRepresentation = "poster" | "html" | MarketingChannelExport;
type MarketingChannelIntegration = {
  api: Pick<MarketingGenerationApi, "list" | "detail" | "exportVersion">;
  onExport?: (snapshot: MarketingResultExport, request: MarketingChannelExport) => void | Promise<void>;
  copyAvailable?: boolean;
};
// MarketingTasksPanelProps 新增 channels?: MarketingChannelIntegration。
```

1. 原宿主已经传 `planGeneration={{ api: planGenerationApi }}`，候选自动复用该完整原 API 读取和授权下载，无新端点。必须传完整原 native plan API（含 `submitFromPlan` 标识），或已经经原 composition 校验的 read port，避免剥掉原方案绑定 decoder。没有该入口时回退原 generation API；没有保存成果则给第三步入口，不填样例。
2. 根若提供授权剪贴板，向原 `MarketingCustomerWorkspace` 追加 `channels={{ api: planGenerationApi, onExport: exportChannelMaterial, copyAvailable: true }}`，现有 props spread 会传到 TasksPanel。默认未接剪贴板时复制明确禁用；原授权文本/SVG 下载仍可用。
3. `exportChannelMaterial` 收到的必须是原 export 返回的同一个 snapshot 对象，不克隆 receipt。根共享下载/剪贴板 sink 用原 `SideEffectFence.deliver(snapshot, ...)` 一次性消费，调用同步 `marketingOutputFile(snapshot, { ...request, action: "download" })` 得到 `{ body, mime, extension }`。下载交原下载 sink，建议文件名附渠道/生成/结果版本；复制只允许 `representation === "text"`，在围栏核验后调用剪贴板并把完成 Promise 返回 controller。helper 对未经宿主处理的 `action: "copy"` 会直接拒绝，不会降级浏览器已有文本复制。
4. 根不能在同步 `fence.deliver` 回调中 await 转换、随后无检查地交付。若根另补异步 PNG 或 clipboard 准备，先捕获原 `fence.begin()` 代际，完成后 `fence.issue` 受控产物并再次 `deliver`；实际调用剪贴板/下载前必须再次核验当前代际。复制拒绝请归一化为固定码 `UI_CLIPBOARD_UNAVAILABLE`，原 controller 会显示“复制未完成…或下载渠道文案”，不会声称复制成功或误报模型不确定；不要泄露异常正文。
5. `marketing-plan-generation/panel.tsx` 不在本 Worker 写界，原组合仍把“文案依据” details 放在 `MarketingGenerationView` 前。根集成时将该既有 details 移到结果 View 后，保持原组件、选择/dirty/busy/来源和生命周期合同，即可让整个组合第三步首个主体也是成果；不要用跨范围 CSS 视觉重排掩盖 DOM 顺序。
6. 不需 runtime/schema/迁移/新权限/新 AI 调用；公开发布仍是原 `output.onPublish`。根完成正式 registry、队列、共享 sink、组合类型及真实页面/HTTP验收后，才进入集成卡完成节点。

## 验证与限制

独立运行 `pnpm install --frozen-lockfile --ignore-scripts`，没有共享或复制根 node_modules；只编译原 contracts/sdk 包的忽略产物以满足原契约测试。没有读取凭据、加载 .env、连数据库、启动 API/Web、调用模型或触碰收费额度。

```sh
node --test apps/web/app/ai-itrade/_components/marketing-experience/*.test.mjs apps/web/app/ai-itrade/_components/marketing-output/*.test.mjs apps/web/app/ai-itrade/_components/marketing-workbench/*.test.mjs apps/web/app/ai-itrade/_components/marketing-plan-generation/contract.test.mjs apps/web/app/ai-itrade/_components/marketing-result-compare/*.test.mjs
pnpm exec tsc --noEmit -p apps/web/app/ai-itrade/_components/marketing-workbench/tsconfig.json
pnpm exec eslint apps/web/app/ai-itrade/_components/marketing-experience/{channels.tsx,channel-workspace.tsx,channels.test.mjs} apps/web/app/ai-itrade/_components/marketing-output/{index.ts,preview.tsx,render.ts,layout-check.mjs} apps/web/app/ai-itrade/_components/marketing-workbench/{marketing-generation-panel.tsx,marketing-generation-state.ts,marketing-tasks-panel.tsx,marketing-tasks.test.mjs} --max-warnings=0
git diff --check
```

- 118 项测试通过，范围 TS 检查和目标 ESLint 零警告，diff 检查通过。新增测试覆盖四渠道全文和 SVG、安全转义、只读交互、跨页当前结果、旧/失败/unknown排除、权限与dirty/冲突、原 binding 重绑拒绝、结果并发漂移、晚到会话、剪贴板失败、历史来源保留及成果 DOM 顺序。
- 初轮原任务测试的手工遍历器调用了新增 Hook 组件，已按已有 Drawer/Conversation 方式在遍历器排除，再用真实 React SSR 与独立纯 view/controller 测试验证。首次方案契约测试缺少独立 SDK dist，编译原 contracts/sdk 后通过。Antd 已弃用焦点属性改用本机安装版本支持的 `focusable.focusTriggerAfterClose`。无跳过失败测试。
- 没运行候选基线尚未注册的 `verify:task IT-058-A`，也没有把静态素材或模拟 API 当成真实会话证据。没有全量重型构建、DB/API/日志合同改动；原 export 审计 owner 保留。PNG 为可选项，本候选没有添加，SVG 下载是真实文件生成能力。
- 使用 frontend-design、orca-cli、orchestration；写 UI 前读本 Worktree bundled Next use-client、CSS、client-side-data-fetching 文档。未从外部仓复制代码或新增依赖/锁文件变更。

静态证据位于本机 `/tmp/it-b36-marketing-layout/`：第三步、历史 source1/current5、四卡和四渠道，共 7 场景 × 1440/390 的 14 张截图及 HTML；全部明确标注合成静态布局。Orca 检查图像实际加载、页面 scrollWidth 不超过 viewport；已逐类查看，修复主按钮样式被父样式覆盖和横版封面节选靠近斜面的间距。临时只启动 `127.0.0.1:39736` 静态服务，交接前关闭；未启动 root Web/API。Modal 的实际打开/Escape/焦点返回、真实剪贴板/权限/网络/公开链接仍由根验收。

## 根人工验收与交接

1. 精确集成下列路径，接授权剪贴板与组合来源排序，执行正式 `verify:task IT-058-A` 和最终 Web 类型/适用检查。
2. 使用既有当前同源成功成果查看四渠道，核对实际保存正文和全部原文；开弹窗/切换无 submit/save/publish/外部平台请求。空任务给第三步指引；旧 source1/current5 成果仍完整展示且不能作为当前发布，用户版本不写回覆盖。
3. 有/无 export 权限、401/403、源撤回、结果新版本、跨企业/会话切换、导出中离开都测试原授权与 fence；复制完成前无成功提示，浏览器剪贴板拒绝可下载文本，旧 receipt 不能重放。
4. 原活动/公开链接/撤回不变，下载文本和 SVG 来源精确；1440/390 真页面检查焦点圈定、Escape、焦点返回及长文完整可读。全批默认零新增付费调用。

精确候选路径：

```text
apps/web/app/ai-itrade/_components/marketing-experience/channel-workspace.tsx
apps/web/app/ai-itrade/_components/marketing-experience/channels.test.mjs
apps/web/app/ai-itrade/_components/marketing-experience/channels.tsx
apps/web/app/ai-itrade/_components/marketing-experience/experience.module.css
apps/web/app/ai-itrade/_components/marketing-output/index.ts
apps/web/app/ai-itrade/_components/marketing-output/layout-check.mjs
apps/web/app/ai-itrade/_components/marketing-output/preview.module.css
apps/web/app/ai-itrade/_components/marketing-output/preview.tsx
apps/web/app/ai-itrade/_components/marketing-output/render.ts
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-panel.tsx
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-state.ts
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks-panel.tsx
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks.test.mjs
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.module.css
docs/ai-itrade/execution/b36/marketing.md
```

STOP：本卡一次本地候选提交后停止写入，不 push；候选 SHA 与 clean 回读随 worker_done 交总控。正式队列、registry、根集成提交/推送和负责人验收由总控完成。

根接续：候选`dcec196487d5e15cddd9fadd6355df0f82c9ddf2`已在STOP/clean后精确接收，补齐原宿主渠道API和授权剪贴板/下载围栏、组合DOM顺序及较长中文标题的SVG换行。IT-058-A正式`run-3zBfLV`、M `run-44dohU`通过；四个真实渠道弹窗/各三次原export、Escape/焦点返回、完整原文、SVG实际文字边界及历史source1/current5已验，20张最终真实桌面/手机页面逐张检查。本批0新付费模型调用，剪贴板测试捕获授权写入意图，未读取或改动用户OS剪贴板。根出口CODE_VERIFIED/OWNER_CHECK_PENDING，详见[B36批次记录](../BATCH-20261205-B36.md)。
