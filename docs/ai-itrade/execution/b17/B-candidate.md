# IT-B17-B 贸易PDF到识别复核报告页面

状态：候选代码已验证，交回 root 装配；不是正式集成 Done，不代表负责人接收。Writer：`task_aa47f45d6778` / Dispatch `ctx_a8b6cb971175`，Run `run_ea85fb033593`。本地注册工作树：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B17-TRADE-PDF-UI`，分支 `weiyang86/ITRADE-B17-TRADE-PDF-UI`，起始精确 HEAD `ff0360e6624081508352d0d44870e4f47defe025`；初始 clean，未使用 origin/dev 替代。

## 实际差异与复用证据

- 只新增 `apps/web/app/ai-itrade/_components/trade-pdf-import/{types.ts,model.ts,api.ts,state.ts,panel.tsx,index.ts,tsconfig.json,contract.test.mjs,browser-fixture.mjs,browser.test.mjs}` 与本记录。没有公共路由、host、styles、权限、owner、schema、迁移、registry、manifest、锁文件或环境修改。
- 直接复用已迁入原 `trade-workbench/trade-workbench.module.css`，原 `TradeFileDescriptor` 和原 `_host/side-effect-fence.ts`；`index.ts` 重新导出原 `SideEffectFence`。上传只有轻量文件选择入口，调用宿主传入的原 `/client/files` 上传函数，不建新文件存储、上传平台、编辑器或 PDF reader。
- 只读消费 A 候选 `5b2f52e552f72c891812c7244d5240bd436f57fa` 下 `apps/api/src/plugins/ai-itrade/trade-pdf-import/{types.ts,serializer.ts,trade-pdf-import.dto.ts,trade-pdf-import.controller.ts,contract-samples.json}`，未复制 A 模块或写 A 工作树。样本源是实际共享 PDF parser、合成 PDFKit 两页原字节、实际 serializer、原 interceptor / exception filter；owner、DB、真实 HTTP 仍未集成，不能称真实业务记录。
- 沿原 `@aij/sdk` 的 `createClientApi` 成功 envelope 解包和失败状态/可信机器码读取，运行时校验 enterprise、ID、file/checksum、分类、版本、ISO 日期、页数、分页和精确 UTF-16 页范围。源码确认有效下限为 5MB / 20 页 / **6000 UTF-16 字符且 6000 UTF-8 字节**，超限拒绝、不截断、不扫描 OCR。
- `uploaded` 只确认原文件上传，`extracted` 只确认预览；用户明确点击确认后才 POST file/checksum/type/key，服务端重新解析，不提交或信任 raw text。`imported` 只来自返回的原 recordId，`recognized / reviewed / reportSaved` 均显示待原记录流程确认，不从导入结果推断。
- 原识别、更正、版本历史和报告继续由原 `TradeDocumentsPanel` 及其既有 recognition/reports 组件负责。B 只以已校验原 recordId 调用受控 `onOpenRecord`，缺少回调时入口禁用。
- identityKey + enterprise + 权限的 keyed subtree 同步隔离旧状态；异步请求有独立 AbortController 和 epoch；迟到 success / 401 / 403 与取消不会失效新会话，当前 401/403 清空私有状态。403、404、409、503 等显示固定安全文案，不展示服务端任意 error body。导入409保留原文件、分类和绑定请求，重新提取后相同校验和保留同幂等键；不确定失败与取消可明确同键重试。来源重新加载保留本次导入输入，精确校验 read/source 指向同一不可变源版本；来源读取409可独立重试，不把只读账号永久锁入导入冲突。重复提取已导入文件也保持原记录状态，不误报尚未导入。

## 冻结宿主合同与 root 最小装配

从本模块导入 `TradePdfImportPanel`、`createTradePdfImportApi`，不新增其他业务实现：

```tsx
const pdfApi = createTradePdfImportApi(clientApi, originalFence, invalidateCurrentIdentity);
<TradePdfImportPanel
  enterprise={authorizedEnterprise}
  identityKey={currentIdentityKey}
  permissions={{ view: tradeViewAllowed, operate: tradeOperateAllowed }}
  api={pdfApi}
  upload={originalFencedUploadBusinessFile}
  onOpenRecord={openOriginalTradeDocumentByTrustedRecordId}
/>
```

可选 `existingFiles?: readonly TradeFileDescriptor[]` 只展示原本人 active PDF 元数据，服务端每次仍重新验证资格。root 拥有 `/ai-itrade/trade-pdf` 私有宿主与指向既有 `/ai-itrade/trade-documents?recordId=...` 的可信深链；宿主应提供稳定的 API/upload 端口及账号/企业隔离 key，沿原身份重检生命周期 activate/invalidate 同一个原 fence。组件须放在原 client boundary 内，函数 props 不穿 Server Component 序列化边界。

SDK 使用前缀 `/client/ai-itrade/trade-pdf-imports`，原 API base 已含 `/api`：

- POST `/preview`：`{enterpriseId,fileAssetId,documentType}` → A `TradePdfPreview`。
- POST base：`{enterpriseId,fileAssetId,documentType,expectedChecksum,idempotencyKey}` → A `TradePdfSummary`，没有正文或自报 recordId/revision/memberId。
- GET base：`enterpriseId/page/pageSize` → `items/total/page/pageSize`；GET `/:id` → summary；GET `/:id/source` → 带 content 的不可变 detail。

## 验证命令与证据

工具链 `node v24.21.0` / `pnpm 10.0.0`，本工作树独立 `pnpm install --frozen-lockfile --ignore-scripts`，成功；没有链接其他工作树 node_modules/上传目录，无版本或锁变更。

```sh
API_PRODUCER_ROOT=/Users/lei/orca/workspaces/aij-itrade/ITRADE-B17-TRADE-PDF node --test apps/web/app/ai-itrade/_components/trade-pdf-import/contract.test.mjs
API_PRODUCER_ROOT=/Users/lei/orca/workspaces/aij-itrade/ITRADE-B17-TRADE-PDF node --test apps/web/app/ai-itrade/_components/trade-pdf-import/browser.test.mjs
pnpm exec tsc -p apps/web/app/ai-itrade/_components/trade-pdf-import/tsconfig.json --noEmit
pnpm exec eslint apps/web/app/ai-itrade/_components/trade-pdf-import --max-warnings=0
git diff --check
```

- 定向 contract 测试 **8/8 PASS**：A 实际 producer → 原 SDK → B validators，非空/空分页、实际错误 envelope/status/code、请求字段白名单、精确页码/空页/emoji边界、字节限制、显式确认、稳定幂等重试、409恢复、身份/企业/取消栅栏、只读/失败/安全文本。此处 fetch stub 与 owner/控制器 doubles 分类明确，不冒充真实网络。
- Orca 浏览器真实 ReactDOM / StrictMode 组件测试 **13/13 PASS**：9 组交互、1440/390 两种布局和原生 Tab/Shift+Tab/Enter。API 为明确 doubles，样本由 A producer 注入；原 styles 的长企业名/长文件名/checksum/原文无横向溢出，focus-visible 规则实际被浏览器解析。截图已目视检查。浏览器测试第一次因 runner 对纯字符串重复 JSON.parse 失败，已修复 runner 后全部通过，无产品故障隐瞒。
- strict TypeScript、scoped ESLint（零 warning）和 diff whitespace 检查 PASS；未运行重型 build 或全历史套件。
- 组件证据：本工作树 `.artifacts/trade-pdf-import/preview-lCRpP6/{results.json,1440.png,390.png,index.html}`。页面明确标注“组件候选预览、合成 PDF / 交互 doubles、无真实会话/数据库/模型调用”。是 `file://` 组件预览，不是已运行的产品访问地址；测试结束关闭所属预览 tab。
- git stderr 只写 ignored `.artifacts/trade-pdf-import/git-stderr.log`（最初核对使用 `/tmp/itrade-b17-b-git-stderr.log`），没有删除继承 AppleDouble 或其他文件。

## 影响、NOT_RUN 与接收步骤

数据库、接口实现、权限、文件 owner、审计/运行日志：B **无修改或写入**；前端只消费原合同。模型/收费网络调用 **0**，没有读取私有 .env/凭据或访问数据库。原 Foundation 未写入。没有创建远端 Issue/PR、push、部署或发布。

NOT_RUN：正式 `verify:task`（root 拥有 registry/集成调度）、真实授权 HTTP 成功/拒绝路径、真实 PDF 上传与独立文件资格、数据库持久化/同事务、原 recordId 深链、原 AI 识别/人工更正/报告保存的完整真实闭环。以上须 root 精确集成 A+B 后串行执行；未集成不能称 Done。集成后不设 `API_PRODUCER_ROOT`，两个测试默认读取本业务仓已落地实际 A producer；缺 producer 即失败，不退回前端自造样本。

人工接收：在原宿主选授权企业 → 上传本人文字 PDF → 提取并按两页逐页核对（此时无贸易记录）→ 明确确认导入 → 用返回原 recordId 打开原贸易记录 → 在原识别/复核/历史/报告流程分别确认保存真值；切换账号/企业与当前拒绝时检查旧正文清空，409检查文件/分类保留并需重新核验。只读账号应能读取已有来源，不能上传、提取或确认导入；缺宿主接口/回调须明确不可用。

Writer 完成候选后以唯一 `worker_done` 明确 **STOP**；总控接收后才可写入公共 host/路由及执行正式集成。父任务145/147/143/156/120依赖未删除、未改动，候选不替代真实集成 Task ID。提交标题逐字为 **IT-B17-B 贸易PDF到识别复核报告页面**，只含上述允许差异；代码提交不等于负责人接收。

Root接收：Writer明确STOP/released，候选adecefd按11文件白名单应用；正式IT-022-H/run-6ckpOR PASS（实际A producer→SDK/consumer8项、strict/lint）。Worker组件13项/两宽证据复用，根真实页面与DB/HTTP仍待M，不提前Done。
