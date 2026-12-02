# IT-B22-B 贸易处理主流程与原型布局收口

候选交付，Root 正式验证待运行；不是正式队列 CODE_VERIFIED 或负责人接收。Writer 在候选提交和补丁交付后 **STOP**，无后续写入。Root 可精确接收本分支候选提交，或使用同目录 `B22-candidate.patch`；补丁文件是交付副本，不需要纳入产品提交。

## 本次差异与来源

- 起始 SHA：`b864da488df9103c6d5baf00625db55fe1eeaded`，已验证 B21 集成 `task_c489d2da80ec`。
- Worktree：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B22-B`；分支 `weiyang86/ITRADE-B22-B`；初始工作区干净。
- Run `run_ea85fb033593` / Task `task_0f5fceb636bd` / Dispatch `ctx_2a9faade94a5`；本地单 Writer，无 helper。
- 复用当前 `TradeWorkbench` 五步、原文/字段编辑器、`TradeRecognitionPanel`、`SavedSourceAnalysisPanel`、`TradeReportsPanel`、`TradeVersionCompare` 和 PDF 原宿主合同。选择性核对冻结 `AI-iTrade-Brain.html` 的 `tradeUploadView`、`tradeRiskView`、`tradeView` 与 stage-card CSS；沿用原蓝灰白卡、系统字体与主区/来源侧栏，没有复制演示数据或整个 HTML。
- 已读 `apps/web/AGENTS.md` 与本地 Next 的 use-client、Server/Client Components、CSS Modules 指南。无 Foundation、通用 Admin 外壳或其他 owner 实现变化。

`TradeDocumentsPanel` 用原五步展示导入、识别复核、经营分析、合规物流核对、报告。记录列表改为可展开真实分页列表；右侧显示当前来源、企业、读取版本、保存状态、原文摘录和原文件入口。顶部显示下一动作，ID、Run、Trace、Prompt 与 PDF checksum 放在原生 details 追溯区。

原识别、分析、报告与证据槽在隐藏步骤内保持挂载。第 3/4 步共享同一个分析控制器、源版本选择和完整人工编辑器：第 3 步显示 observation/data-gap，第 4 步显示 logistics-check；隐藏条目仍在原编辑状态，保存继续提交全部原条目。第 4 步不会另起模型请求，也不伪造风险等级或合规结论。

新增只读浏览回调交给原 `session.browse`，因此切换步骤、原文或结果页签不把浏览标成未保存源修改，不发送新请求。识别或分析区 dirty/in-flight 时禁用换记录、新建和载入旧版本；仍可切换步骤返回保存/放弃。同身份撤销 operate 保留输入，身份或企业变更仍由原 keyed 边界清空并拒绝迟到响应。恢复旧版仍只是人工草稿，显式保存才追加新版本。

## 精确适配合同

唯一需要 Root 装配的新增 `TradeDocumentsPanelProps`：

```tsx
onOpenPdfImport?: () => void;
```

Root 已确认由原 Client Host 打开原 PDF 路由。回调仅打开入口，不上传、不提取、不创建记录；仅在 operate、无 busy/dirty、无固定 active/pendingFile 来源且无子编辑器活动时可用。未装配时按钮禁用并说明原因。PDF 原字节、页码、识别证据与文本人工输入保持各自原合同。

组件内部新增 `TradeWorkbenchProps.onBrowse` 和 `workflow` 展示槽，默认独立工作台行为保留；调用者不需要另建五步状态。识别/分析内部可选 `onActivityChange({dirty,busy})` 仅保护面板挂载；分析可选 `view: "business" | "risk"` 只控制显示。原 API、服务权限、CAS/409、不可变快照、审计、SideEffectFence、识别/分析解析器和模型 admission 均未改动。

## 验证

本 worktree 独立 `pnpm install --offline --frozen-lockfile --ignore-scripts` 成功，805 包、0 下载；使用仓库的 copy/hoisted 配置，无凭据、环境文件或共享 node_modules，锁文件无 diff。

```sh
node --test --test-reporter=dot \
  apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.test.mjs \
  apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs \
  apps/web/app/ai-itrade/_components/trade-workbench/trade-reports.test.mjs \
  apps/web/app/ai-itrade/_components/trade-workbench/recognition.test.mjs \
  apps/web/app/ai-itrade/_components/trade-workbench/trade-analysis/analysis.test.mjs \
  apps/web/app/ai-itrade/_components/trade-pdf-import/contract.test.mjs
node --test apps/web/app/ai-itrade/_components/trade-workbench/workflow.browser.test.mjs
pnpm exec tsc -p apps/web/app/ai-itrade/_components/trade-workbench/tsconfig.source-check.json --noEmit
pnpm exec tsc -p apps/web/app/ai-itrade/_components/trade-pdf-import/tsconfig.json --noEmit
pnpm exec eslint apps/web/app/ai-itrade/_components/trade-workbench apps/web/app/ai-itrade/_components/trade-pdf-import/panel.tsx apps/web/app/ai-itrade/_components/trade-pdf-import/recognition-evidence.tsx --max-warnings=0
git diff --check
```

- 原目标回归 **92/92 PASS**，覆盖版本恢复、409 输入保留、只读和拒绝、来源绑定、v1/v2/v3 报告、原 JSON 下载与 fence、B17 精确页码与证据。
- 新组件检查 **11/11 PASS**：8 个真实 ReactDOM/StrictMode 生命周期场景、1440/390 两种布局和父测试。覆盖五步无请求/不 dirty、识别 dirty/409、共享分析实例与完整编辑器、在途请求不卸载、PDF 入口四类保护、撤写权限与身份/企业切换迟到响应、主原文 409、旧源报告和原证据插槽往返同实例。
- 组件检查仅用明确合成 doubles 和组件小 bundle；没有真实身份、数据库、HTTP、上传服务或模型调用，也不当作原生键盘/真实产品验收。检查 loader 隔离各 CSS Module，避免裸类名碰撞；窄屏只允许原步骤栏局部滚动。
- 原工作台 `tsconfig.json` 直接运行时报 `recognition-api.ts: Cannot find module '@aij/sdk'`：独立安装未构建该工作区包。未写 SDK 产物；新增局部 `tsconfig.source-check.json` 只把 SDK/contracts 映射到本仓源码，两组 strict/noEmit 与定向 lint PASS。不是声称原命令通过。
- 最终组件证据：`/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/itrade-b22-workflow-onxuhH/results.json`，同目录 `1440.png`、`390.png` 已目视检查。没有启动访问地址或常驻服务；临时 file 预览已关闭。

## Root 接收与剩余验证

本候选没有数据库、接口、审计、权限、schema、迁移、API client、原文件 owner、环境、公共 Shell/CSS、依赖/锁、registry 或队列修改，没有真实模型/费用测试，没有重型构建或正式 `verify:task`。本地提交仅为 Worker 候选；正式队列、集成提交、push、部署和负责人接收仍归 Root。

1. 在原 Client Host 传入 `onOpenPdfImport`，保持原 PDF 导入后 `initialRecordId` 返回原记录；核验 readonly/busy/dirty/source-lock 拒绝。其余 ports 不变。
2. 真实账号选企业、翻页选旧文本/PDF记录；核对来源、版本和保存状态。编辑原文/字段、步骤往返、409 保留输入；旧版载入后只新增人工版本。
3. 用真实已保存源版本明确执行原识别/分析；检查请求/权限/审计仍归原 owner，第 3/4 步不另起模型请求，人工编辑和在途结果不丢。日志与技术 ID 从展开追溯区回查。
4. 旧 v1/v2/v3 报告、旧源选择、B18 原证据与原 JSON 字节保持合同；真实导出成功/401/403、账户或企业切换及迟到下载继续由原 fence 控制。
5. Root 运行正式注册任务门禁和真实 HTTP/DB/模型/原生页面/键盘验收。本 Worker 不把合成浏览器检查冒充这些证据。

**STOP：候选交付后 Writer 停止；没有自动续卡、push 或 Root/dev 写入。**
