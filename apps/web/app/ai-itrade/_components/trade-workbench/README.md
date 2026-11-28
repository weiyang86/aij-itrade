# TradeWorkbench · IT-022-A 候选片段

## B6-C 持久化扩展（当前候选）

正式任务 `IT-B6-C 企业贸易文档管理与人工复核持久化闭环`（865-181）；基线 `e6917136fd272e1f0ce043a5efdb0509a291f923`。Run `run_ea85fb033593`，Task `task_a2eda9e3b63b`，Dispatch `ctx_57e9a7006fd5`；独立 Writer C，注册 worktree `ITRADE-B6-TRADE-DOCUMENTS`。以下 B5 内容为历史基线；原 TradeWorkbench 默认行为保留，新增的 `persistence/sourceLocked` 只由真实文档面板启用。B6 仅接原文、人工复核、保存、版本和原文件取回；识别、经营分析、风险与报告生成仍禁用。没有 fake OCR、摘要、风险、默认提取字段或 localStorage。

`TradeDocumentsPanel` 直接复用 B5 TradeWorkbench、数据编辑模型、文件选择限制及 CSS。Root 在既有宿主 Client Component 内传入稳定 `api`、可选 `upload`、服务端企业选择 `enterprise`、后端权限结果 `permissions` 与登录会话隔离键 `sessionKey`；不从 Server Component 跨边界传普通函数。企业/账号切换会卸载旧面板、取消迟到响应并清空旧草稿；已保存内容从服务端列表/详情重新读取。未保存的本页人工草稿不会冒充服务端版本，刷新或重新登录后不会恢复未保存内容。

```tsx
import { TradeDocumentsPanel } from "./trade-workbench";
import type { TradeDocumentsApi, TradeFileDescriptor } from "./trade-workbench";

// These ports are implemented by the existing client host, not by this component.
// api must unwrap the real response envelope and reject with {status, code} on failure.
// upload must complete the existing /api/client/files multipart request and return FileAsset metadata.
// download must await real authenticated bytes, then perform the browser save before resolving.
declare const api: TradeDocumentsApi;
declare const upload: (file: File) => Promise<TradeFileDescriptor>;
// Root supplies server-authorized enterprise, sessionKey and permissions in its existing client host.
```

端口精确类型见 `documents-types.ts`：list(enterpriseId,page,pageSize)、create(body)、read(enterpriseId,id)、update(id,body)、versions(enterpriseId,id)、download(enterpriseId,id)。API 前缀 `/api/client/plugins/ai-itrade/trade-documents`；query/body、DTO 与 SQL 合同见 [API README](../../../../../api/src/plugins/ai-itrade/trade-documents/README.md)。Root 负责既有同源 cookie/CSRF 请求、上传和取回字节；面板没有另建会话、权限或文件 owner。无上传端口时选择禁用，文本仍可保存。

保存以 await 后的服务端响应更新已保存版本，等待中禁止重复写入；失败保留本页草稿。文件上传与企业关联分两步，上传成功后保留真实 fileId；关联失败显示“已上传但未关联”，可再次保存同一 ID，不自动重传文件。已保存记录与待关联文件不能切换原来源或替换 fileId；新建下一份前需先保存或明确放弃本页草稿。原文件不在浏览器解析；文件模式 text 可空并显示未解析，支持在“查看原文”内人工转录/更正。

409 保留本页内容并禁用继续保存，需明确“放弃本页草稿并读取最新版本”；401/403 清空本页私有缓存，提示重新登录或刷新授权。历史版本“载入草稿”不会写服务器，随后保存使用当前读取版本的 expectedRevision 并新增版本。保存后可刷新列表重读；页面/登录恢复靠服务端列表，不靠浏览器本地缓存。列表分页、详情、历史、文件与保存各有真实等待/失败状态，服务端权限仍是最终真值。

已读当前 `apps/web/AGENTS.md` 与本工作区 Next 16.4.5 本地文档 `use-client`、Server/Client Components、CSS；没有新包、锁或公共样式修改。B6 新增 12 个异步状态/React SSR 目标测试，原 B5 13 个测试保留；两侧局部 strict 与定向 lint，最终结果与完整命令见 API README。未运行服务/HTTP/浏览器/重型构建，root 独占真实 1440/390 页面、字节、权限与 DB 验收；本候选不关闭 TRD02/145。

---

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
