# IT-B35-A 对话式营销与内容落地页预览

- 任务：IT-057-A / IT-B35-A；Task `task_0003a3126049`，Dispatch `ctx_a2bbfadcd59b`，Writer `term_db00a4fa-7957-4564-9f4f-3997fa5eb534`。
- 本机注册 Orca 子 Worktree：`/Users/lei/orca/workspaces/aij-itrade/b35-marketing`；分支 `weiyang86/b35-marketing`；instance `4b7958b7-d338-4087-85f5-b3135a949fda`。
- 起始 SHA：`db24d08285462be4e281662c16978fc4bd1af0f9`，开始时工作区干净。只读核对根 `docs/ai-itrade/execution/BATCH-20261205-B35.md`，不改根文件、正式队列或 registry。
- 状态：目标自查通过的隔离候选，等待总控精确集成、正式 `verify:task` 和真实 HTTP/UI 验收；不等于负责人接收。

## 产品差异

1. 第二步增加真实可操作的引导问答，整理客户对象、卖点、渠道及 `content | landing-page` 成果形式。产品、国家、语言和营销目标从第一步原任务带入，简报提供返回修改入口。回答与简报均进入原任务版本，离开后的恢复、历史、冲突与权限继续由原任务 owner 管理。
2. 引导区域明确标注“表单问答 · 非 AI 回复”。输入、记录回答、选择模式、切换步骤均不提交模型；“确认简报并保存”只保存原任务。用户仍在原方案/文案生成按钮确认后提交原固定 AIJ 执行器，没有新增聊天模型、Agent 选择器或预算真值。
3. 原方案 `taskJson` 接收已保存简报的对象、卖点、渠道和模式，原独立文案 `goal` 接收同一简报。方案驱动文案继续使用原保存方案上下文。没有修改 v1 prompt、Agent code、catalog 或 pin；它们已有的固定输入字段不变，新增内容是已有不可信业务数据字段的值。
4. 第三步成果优先。内容模式显示真实 SVG 营销海报及完整保存文案；海报为 1080×1350、文字节选，准确标注为文案排版海报，不冒称 AI 绘画。落地页模式显示真实、完整的 HTML 文档，带排版、完整文案和页内 CTA，可下载部署。
5. HTML 使用固定结构化模板，所有业务文本转义；iframe 空 sandbox、无 referrer，文档 CSP 禁止脚本、网络、表单和嵌套 frame。SVG 只有固定图形和转义文本，不含 script、foreignObject、外链图片或请求。不可显示的异常保存内容给出编辑指引，不让成果渲染错误破坏原编辑区。
6. 海报/HTML 下载先走原结果版本导出接口，保留原权限、审计、选定版本校验、一次性 SideEffectFence 和 Blob 回收；不从本地未保存文案直接下载。既有 JSON 导出保持原行为。
7. 公开链接仅显示宿主提供的已发布记录，匹配企业、任务、任务版本、生成记录和结果版本；撤回、版本不匹配及不安全 URL 均不显示链接。明确点击发布才调用 typed host callback，预览、下载及切换模式不发布，不制造 publicSlug。
8. 第四步仅保留微信朋友圈、X、YouTube、Bilibili 的简洁渠道/部署建议，无营销审核步骤，不声称存在平台自动发帖集成或固定字数上限。旧 `renderPublicationStage` 类型为宿主编译兼容而保留，任务主流程不再调用它；发布入口由第三步的新 `output` 合同承接。
9. 原生成历史、文案编辑、方案来源、CAS、失败/unknown 记录、有限自动刷新及原请求幂等继续保留。任务历史界面去掉任务/成员原始编号，保留产品、保存版本和可读时间。

## 保存合同与兼容

仍写原 `ai_itrade_marketing_task.draft` 和 `ai_itrade_marketing_task_version.draft` JSON，不新增表或列：

```ts
type MarketingDraftExtension = {
  outputMode?: "content" | "landing-page";
  brief?: {
    version: "marketing-brief/v1";
    audience: string;
    sellingPoints: string;
    channels: ("wechat" | "x" | "youtube" | "bilibili")[];
    conversation: { field: "audience" | "sellingPoints" | "channels" | "outputMode"; text: string }[];
  };
};
```

- 旧记录缺少扩展时仍读回，成果显示默认 content；显式 null、未知模式、损坏简报、额外权限/Agent 字段不作为旧合同回退。
- 对象最多 240 UTF-16 单元、卖点 600、最多 4 渠道、最多 4 个按 field 唯一的用户回答；每条回答最多 600。回答是用户输入记录，不持久化伪造的 assistant 消息。
- 新简报可随原任务保存未完成输入；新生成提交要求对象/卖点/渠道/模式完整。原 taskJson 4000 和 copy goal 2000 上限保持不变，超限在写生成记录和模型 I/O 前拒绝，不截断。
- 任务 dirty 比较包括扩展，深拷贝防止外部修改别名；保存响应若丢失字段或步骤会拒绝接收成功。旧方案 digest 元组逐字保持原算法；只有存在新扩展才追加确定顺序的扩展元组。JSONB 键重排不影响摘要，源版本/对话改变仍会使原绑定失效。
- 原任务/结果导出 format 仍为 v1 的 additive JSON；brief 自带固定业务版本。没有重新解释或改写历史快照。

## 总控精确接线

候选没有修改 `business-workspace-host.tsx`、runtime module、共享 SDK/schema/迁移/guard、B 的活动/发布/线索/协作或公共页面。

1. 根宿主保留原 `MarketingTasksPanel`、原 plan/planGeneration API 和会话 fence，停止依赖其旧第四步 `renderPublicationStage`。传入新的 `output?: MarketingOutputIntegration`，类型可从 `_components/marketing-output` 导入：

```ts
type MarketingOutputIntegration = {
  canPublish: boolean;
  publishing?: boolean;
  publication?: {
    enterpriseId: string;
    taskId: string;
    sourceRevision: number;
    generationId: string;
    resultRevision: number;
    status: "published" | "withdrawn";
    publicUrl?: string;
  };
  onPublish?: (output: MarketingOutputRequest) => void | Promise<void>;
};
type MarketingOutputRequest = {
  enterpriseId: string;
  taskId: string;
  sourceRevision: number;
  generationId: string;
  resultRevision: number;
  language: string;
  outputMode: "content" | "landing-page";
  template: { heading: string; body: string; ctaText: string };
};
```

2. `onPublish` 是明确发布意图。宿主须用当前真实会话/企业/发布权限及 B 的原 Campaign/Publication owner 重新核验这些原始 ID/版本，从服务器保存结果取得真值；不能把浏览器 template 当授权或来源证明。template 是原 CampaignTemplate 三字段兼容的展示适配，heading ≤120、body ≤20000、ctaText ≤80，不要求 B 等待新的共享包。
3. 总控按冻结合同，在原成功营销结果 settlement 的同一事务接入 B 的幂等 Campaign ensure。Worker 未新增活动表，也未在 GET/页面挂载/refresh 中偷偷创建活动。重放、重复刷新及已有成功结果必须由原 ensure 保证不重复物化。
4. 发布成功后用原 publication 的真实 publicSlug/URL 及精确源映射回填 `publication`；撤回同步 withdrawn。根宿主负责防止旧会话回调落入新会话，并处理发布失败/冲突反馈。`canPublish` 来自原发布权限，B 继续做服务端授权和版本 CAS。
5. 公开页继续由 B 负责表单、consent、限流和撤回。要让它与本地 HTML 风格一致，根可用现有 CampaignTemplate 调用候选的纯 `renderMarketingHtml(template, language)` 作为 presentation adapter；该函数不接受脚本或表单 URL，不能用任意生成 HTML 替换模板。当前下载的静态 HTML 无留资表单，界面已有明确说明。
6. 主流程 `createMarketingPlanGenerationApi` 已自动增加 `deliverOutputExport`，不需新 SDK 路由。旧文案抽屉若也要下载图片/HTML，根在原 `generation` integration 追加 `onOutputExport: (value, representation) => deliverMarketingResultExport(fence, value, representation)`；不能绕过原 export API 或克隆一次性 receipt。
7. A 不需要新 runtime provider、固定 prompt/pin/catalog 或数据库迁移。全局 SDK 若另有独立 draft 类型，按上面 optional extension 追加，不给 HTTP 增加 agent/model selector。

## 来源与设计

直接接续起始 SHA 的原业务实现，没有复制 Foundation 或其他产品仓文件：

- `marketing-tasks/{dto,service}`、Web `marketing-tasks-state.ts`：原任务、版本、授权事务、CAS 和恢复。
- `marketing-plan/{marketing-plan.service,repository,source-binding}`：原资料 owner、逐来源授权、方案保存和固定模型投影。
- `marketing-plan-generation/{api,composition,panel}`：原保存方案绑定、源校验和组合状态机。
- `marketing-workbench/{marketing-generation-state,marketing-generation-refresh,marketing-generation-api}`：原请求键、unknown 保留、只读刷新、导出及会话 fence。
- `model-execution/{marketing-model,marketing-plan-model,fixed-agent-model}`：只复用原 executor，没有新增执行真值。
- 只读核对原 `campaigns` 的 CampaignTemplate 160/20000/80 限制，候选适配为其子集；没有修改 B owner。

使用 frontend-design、orca-cli、orchestration 技能。UI 写入前阅读本 Worktree `node_modules/next/dist/docs/` 的 use-client、CSS、client-side-data-fetching 文档。沿用原 Shell 和字体，蓝色 `#166bd2/#1976d8`、墨蓝 `#173b64/#244e78`、浅蓝 `#edf5ff`；签名是实时整理的营销简报和可直接查看的蓝色成果画面，未新建 Admin 外壳或字体依赖。

## 验证与限制

Worktree 独立 `pnpm install --frozen-lockfile --ignore-scripts`；只编译原 contracts/core/runtime-contracts/sdk/ui 包，并运行原 `prisma:generate` 编译命令。该命令移除凭据环境、不加载 .env、数据库 URL 固定端口 1，不连接数据库。依赖和锁文件无差异，未做生产全量 build。

```sh
node --test apps/web/app/ai-itrade/_components/marketing-workbench/*.test.mjs apps/web/app/ai-itrade/_components/marketing-plan/contract.test.mjs apps/web/app/ai-itrade/_components/marketing-plan-generation/contract.test.mjs apps/web/app/ai-itrade/_components/marketing-result-compare/*.test.mjs apps/web/app/ai-itrade/_components/marketing-output/*.test.mjs
TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/marketing-tasks/marketing-tasks.test.ts apps/api/src/plugins/ai-itrade/marketing-generation/marketing-generation.test.ts apps/api/src/plugins/ai-itrade/marketing-plan-generation/marketing-plan-generation.test.ts apps/api/src/plugins/ai-itrade/model-execution/marketing-model.test.ts apps/api/test/ai-itrade-marketing-plan.test.ts
pnpm --filter @aij/web typecheck
pnpm --filter @aij/api typecheck
git diff --name-only -- '*.ts' '*.tsx' '*.mjs'
git ls-files --others --exclude-standard -- '*.ts' '*.tsx' '*.mjs'
git diff --check
```

- Web 目标回归 131 项通过，API 78 项通过；Web/API/测试类型检查通过；所有本卡 TS/TSX/MJS 目标 ESLint 零警告，diff 检查通过。测试使用确定性模拟 owner/store，未接数据库或 provider，不能充当真实 HTTP 验收。
- 覆盖旧任务/历史、模式选择零模型调用、原 CAS/dirty/会话隔离、源/响应漂移拒绝、最大输入拒绝、JSONB 摘要稳定、原刷新终态不重复提交、unknown/failed 保留、权限拒绝、HTML/SVG 转义、公开链接精确版本、一次性导出及 Blob 回收。
- 首轮发现旧第四步/下载文件名测试预期及测试遍历器直接执行 Hook 的问题，已修复测试适配并保持 JSON 文件名兼容；新边界测试发现空数组可通过 Nested DTO，已加 IsObject 后复跑通过。ESLint 首轮不接受 control-regex，改为按 Unicode code point 过滤非法 XML 字符后通过。没有跳过失败项。
- 未运行 `verify:task IT-057-A`：本基线尚无本卡注册，Worker 不改正式 registry，也不加载运行凭据。总控须在根注册后执行正式门禁。
- 数据库/schema/迁移、认证、CSRF、RBAC、存储、运行配置、固定 Agent/预算、活动/发布/线索及审核后端均无本卡改动。审计继续使用原 task/plan/generation/result-export 事件，没有新增独立日志账本。

`marketing-output/layout-check.mjs` 用生产组件和显式合成输入输出静态布局证据，所有变更/下载/发布 callback 拒绝执行。Orca 内置浏览器检查 brief/content/landing/channels 各 1440×1000 与 390×844，scrollWidth 不超过 viewport；8 张截图逐张查看，正文/海报可读，HTML iframe 真实显示完整页面。检查后仅调整海报正文与蓝色斜面的间距，并重新检查两种尺寸。

证据位于本机 `/tmp/it-b35-marketing-layout/`：四场景 HTML、8 张 `{scenario}-{desktop|mobile}.png`、`landing-output.html` 和 `content-poster.svg`。只临时提供过 127.0.0.1:39735 静态服务，结束前关闭；没有启动或变更 root Web/API。截图是布局证据，不能替代真实会话、授权下载或公开发布。

## 总控人工验收与交接

1. 精确集成本卡路径，执行正式 `verify:task IT-057-A`；A 的 `marketing-generation.service.ts` 同时是根接 settlement ensure 的位置，按本卡差异精确接续，勿覆盖 B/根内容。
2. 当前真实会话保存简报，刷新恢复对象/卖点/渠道/模式/回答；切换模式及记录回答时网络无新模型 submit；任务版本改变后旧方案仍可查看但不能冒充当前方案。
3. 在原预算准入内按需确认生成，复用原请求恢复 queued/running；验证结果、旧失败/unknown 历史、任务/源变更拒绝和重复 refresh 无新 Run/Trace/费用/活动。
4. 用真实 export 权限下载 SVG、HTML 和原 JSON；验证保存版本一致、未保存编辑不进入成果、匿名/无权限/会话撤销无下载。真实 1440/390 页面检查来源/历史/编辑仍可操作。
5. 接 B 的明确发布回调，核对原 Campaign ensure 幂等、真实 publicSlug、公开页面、留资、撤回和跨企业拒绝；第三步显示对应版本真实链接，第四步只有渠道与部署建议。
6. 按负责人规则更新正式队列/执行记录与根集成状态。候选本地提交不表示正式验收，无 push/deploy。

## 精确候选路径

```text
apps/api/src/plugins/ai-itrade/marketing-generation/marketing-generation.service.ts
apps/api/src/plugins/ai-itrade/marketing-generation/marketing-generation.test.ts
apps/api/src/plugins/ai-itrade/marketing-plan/marketing-plan.service.ts
apps/api/src/plugins/ai-itrade/marketing-tasks/marketing-tasks.dto.ts
apps/api/src/plugins/ai-itrade/marketing-tasks/marketing-tasks.test.ts
apps/api/test/ai-itrade-marketing-plan.test.ts
apps/web/app/ai-itrade/_components/marketing-experience/brief.ts
apps/web/app/ai-itrade/_components/marketing-experience/channels.tsx
apps/web/app/ai-itrade/_components/marketing-experience/conversation.tsx
apps/web/app/ai-itrade/_components/marketing-experience/experience.module.css
apps/web/app/ai-itrade/_components/marketing-output/index.ts
apps/web/app/ai-itrade/_components/marketing-output/layout-check.mjs
apps/web/app/ai-itrade/_components/marketing-output/output.test.mjs
apps/web/app/ai-itrade/_components/marketing-output/preview.module.css
apps/web/app/ai-itrade/_components/marketing-output/preview.tsx
apps/web/app/ai-itrade/_components/marketing-output/render.ts
apps/web/app/ai-itrade/_components/marketing-plan-generation/api.ts
apps/web/app/ai-itrade/_components/marketing-plan-generation/composition.ts
apps/web/app/ai-itrade/_components/marketing-plan-generation/panel.tsx
apps/web/app/ai-itrade/_components/marketing-plan-generation/types.ts
apps/web/app/ai-itrade/_components/marketing-workbench/index.ts
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-api.ts
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-panel.tsx
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-state.ts
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks-panel.tsx
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks-state.ts
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks.test.mjs
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs
apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.tsx
apps/web/app/ai-itrade/_components/marketing-workbench/model.ts
apps/web/app/ai-itrade/_components/marketing-workbench/types.ts
docs/ai-itrade/execution/b35/marketing.md
```

STOP：本卡完成后 Writer 停止写入；候选提交 SHA、精确路径和门禁结果以本次 worker_done 回执交总控，等待精确接收，不自动续跑。

## 根正式接收

候选`ddfa06bb4b4c9b1db03b078a287a7dc93bf60ced`明确STOP并回读clean后精确接收。根补接原授权导出、Campaign/Publication宿主、公开链接恢复与安全下载围栏；原generation service的B活动结算差异隔离归B，不混入A候选暂存。`pnpm verify:task IT-057-A` PASS，报告`.artifacts/verification/IT-057-A/run-3xTW72`；最终组合API/Web真实编译、完整类型/lint及M通过。实际模型方案+文案、HTML/SVG导出、有效公开链接和1440/390真实页面已验证，未自动发外部媒体。问答是明确标示的表单对话，海报是SVG系统排版。失败方案、一次明确重试及费用保持，根全批实际新增6调用，没有把静态候选证据当真实运行。最终源码摘要、模型预算和Git同步以[B35执行记录](../BATCH-20261205-B35.md)为准。CODE_VERIFIED / OWNER_CHECK_PENDING。
