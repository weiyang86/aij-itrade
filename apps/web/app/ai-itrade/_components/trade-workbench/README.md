# TradeWorkbench · IT-022-A 候选片段

正式任务：IT-022-A AI 贸易文档工作台受控组件与交互验收（865-177，145独立子片段）。仅在当前目录实现受控视图，不安装业务路由、菜单或权限，不改变 145 前置。候选不是正式集成通过或负责人接收。

## 来源与边界

- 注册 worktree：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B5-TRADE`，分支 `weiyang86/ITRADE-B5-TRADE`；起始 SHA `04ffa363da91ed8240ae8be224f2c983f729a7a6`。
- Run `run_ea85fb033593`，Task `task_2d38c8a60e3b`，Dispatch `ctx_a838bea6ccd6`；独立 Writer，无 helper。
- 只读来源：本仓冻结 `docs/ai-itrade/baseline/AI-iTrade-Brain.html` 的贸易五步骤、`tradeView` 最终分阶段布局、来源/本次处理侧栏、C430–529/C1474–1542，以及既有 `shell/shell.module.css` 的 `--shell-unit`、蓝灰色、白卡和字体。未复制原型的演示解析、默认风险、模拟失败、存储或模型调用。
- 已读 `apps/web/AGENTS.md`；hoisted 安装后本地 Next 文档实际位于根 `node_modules/next/dist/docs/`，核对 `use-client.md`、Server/Client Components、CSS Modules 指南。仅新增依赖既有 React 的 client component 和局部 CSS，没有新增包。

## 最小宿主装配

在宿主 Client Component 中管理状态；`TradeWorkbench` 不持有业务状态或进行 I/O。Root 可在既有 `/ai-itrade/preview` 合成画廊中装配，不需新增路由。

```tsx
"use client";
import { useState } from "react";
import { TradeWorkbench, createEmptyTradeWorkbenchValue } from "../_components/trade-workbench";

export function TradeGallery() {
  const [value, setValue] = useState(createEmptyTradeWorkbenchValue);
  return <TradeWorkbench value={value} onChange={setValue} />;
}
```

入口导出 `TradeWorkbench`、`createEmptyTradeWorkbenchValue`、`validateTradeFiles` 以及所有 props/value/document/draft/field/result/step/type/rejection 类型。`value` 中的 `step` 为 1–5，`inputMode` 为 document/text，`resultTab` 为 fields/summary/original。`documents` 的每份 `draft` 和 `textDraft` 各自保留类型、原文与字段，选择或返回不会重置内容。字段名/值变更自动将该字段标记为 `manual`，显示“人工录入 / 更正 · 未保存”；添加字段从空值开始。

宿主可传入 `onFilesSelected(files)`：只收到选中的 File 引用；宿主负责授权、唯一文档 ID、更新 `documents`、实际上传和解析。未提供该回调则选择控件禁用；无回调时仍可粘贴文本。支持原型声明的 PDF/Office/CSV/TXT/图片扩展名，单文件 0 < size ≤ 20 MB，混合无效批次整体拒绝；校验不是安全上传扫描。`onFilesRejected` 收到拒绝原因，宿主可把它保存在 `fileRejections` 以持久显示；组件也使用原生文件控件校验提示，允许重选同名文件。文件字节从未读取。

`results` 必须由宿主提供并带 `inputMode/sourceId/sourceText/documentType/fieldsSnapshot/sourceLabel`；与当前草稿不匹配时不显示旧摘要、经营分析或风险。`sourceId` 为文档 ID，粘贴文本为 `text`，模式也必须一致。`fieldsSnapshot` 为处理时字段快照；更改人工字段、原文或文档类型后旧结果失效。该匹配是防止陈旧展示，服务端授权、租户与企业范围验证仍由宿主负责。`provided` 字段只表示宿主提供，附来源标签，不会被组件称为 OCR 成功。

`readOnly` 或缺少 `onChange` 时禁止编辑；readOnly 且有 onChange 仍可浏览资料、步骤与原文。`status.kind` 为 loading/error 时隐藏原有资料并展示状态，error 的 `onRetry` 由宿主提供。所有按钮为原生 button、输入有 label、原文用转义纯文本、焦点可见；移动端卡片单列且步骤可横向滚动，没有自动动画或自定义键盘陷阱。

识别、经营分析、风险分析、保存、导出在此候选中固定禁用，按钮下与 title 都给出缺接口原因。步骤仅用于查看，不宣称处理已完成；没有任务编号、假 OCR、默认摘要、默认字段或默认风险。没有 fetch、持久存储、文件解析、外部请求、数据库或审计写入。

## 目标验证与交接

Node 24（`PATH=/opt/homebrew/opt/node@24/bin:$PATH`），pnpm 10.0.0。本 worktree 独立执行 `pnpm install --offline --frozen-lockfile --ignore-scripts` 成功，798 包，无锁文件变化、无凭据复制或共享 node_modules。

```sh
node --test apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.test.mjs
pnpm exec tsc -p apps/web/app/ai-itrade/_components/trade-workbench/tsconfig.json --noEmit
pnpm exec eslint apps/web/app/ai-itrade/_components/trade-workbench --max-warnings=0
git diff --check
```

13 个目标测试覆盖空白/文件/字段/类型校验、步骤与资料往返保持、人工来源、只读、缺回调、加载失败、来源匹配及陈旧结果失效、原文转义与无 I/O 边界；使用真实 React 服务端渲染和受控事件回调。局部 strict/noEmit 与定向 lint 通过。未运行全库构建、正式 verify:task、服务启动、真实 HTTP、浏览器/页面及真实键盘验收；这些由 root 独占，不把本测试当成真实集成验收。

Root 人工复验：在合成画廊粘贴文本、指定类型、下一步添加并更正人工字段，来回切换步骤/文档/粘贴模式，检查原文和草稿保持；依次查看无摘要/分析/风险/报告的空态及禁用原因，再检查 readOnly/loading/error、窄屏布局和键盘 Tab/Enter/Space。合成宿主结果须明确标记合成并提供匹配快照，改字段后应消失。无常驻访问地址；本片段未启动服务器。

已观察既有 Git 对共享 object pack 的 `._pack-*.idx` 输出 non-monotonic index 警告；没有修复或写入共享对象目录。git status/diff/commit 的实际出口与候选 SHA 由 worker_done 回交。仅当前目录为候选 diff；环境、数据库、接口、认证、权限、schema、registry、队列、公共样式、锁文件均无改动。Writer 完成候选提交后 STOP，等待 root 精确接收、正式门禁及真实页面验收。
