# IT-060-B 贸易文件简介与识别梗概候选交接

- 固定提交标题：`IT-B38-B 贸易文件简介与识别梗概优化`。
- 基线：`f562ee7004d562b8d2a069bd132eda5464d51508`；分支 `weiyang86/b38-document-intro`。
- Worktree：`/Users/lei/orca/workspaces/aij-itrade/b38-document-intro`；Task `task_918343285057`；Dispatch `ctx_dc91c6d383b2`。
- 状态：候选范围验证通过，等待根集成与正式验证；非负责人接收。仅本地候选提交，不 push。

## 本次差异与复用依据

复用本基线的 `SavedTradeDocument` / `TradeFileDescriptor`、`RecognitionDetail`、原 `RecognitionResult`、`displayFileName` 和现有识别 / PDF 提取装配。识别页首先展示文件简介，再显示完整内容梗概，关键字段及其原文依据随后；未扩展现有宿主 props、API 或数据模型。

| 路径（相对仓库） | 本次差异 |
| --- | --- |
| `apps/web/app/ai-itrade/_components/trade-workbench/document-introduction.tsx` | 纯视图 helper，复用原名显示兼容；MIME 格式、资料首次保存时间、已保存分类、成功 AI 分类、已保存人工复核分类与各自版本；完整摘要 / 原文预览二选一 |
| `apps/web/app/ai-itrade/_components/trade-workbench/recognition-panel.tsx` | 原结果视图抽到 helper 并保留原导出，接入简介；controller、原请求、人工编辑与保存条件保持原实现 |
| `apps/web/app/ai-itrade/_components/trade-workbench/recognition-panel.module.css` | 沿用业务蓝、系统字体、局部 CSS；文件名换行、移动端单列、预览滚动与键盘焦点 |
| `apps/web/app/ai-itrade/_components/trade-workbench/trade-documents-panel.tsx` | 未提取文字 PDF 分支也展示文件简介，继续使用原提取 / 保存动作 |
| `apps/web/app/ai-itrade/_components/trade-workbench/recognition.test.mjs` | 原结果标题断言适配“内容梗概” |
| `apps/web/app/ai-itrade/_components/trade-workbench/document-introduction.test.mjs` | 6 项合成回归：真实字段映射、无推断分类、完整摘要、成功状态限制、历史 / 冲突 / 人工版本、未保存关联、原文截取与转义、原工作流无额外 I/O |
| `apps/web/app/ai-itrade/_components/trade-workbench/document-introduction.browser.test.mjs` | 合成静态视图在 1440 / 390 宽度检查长文件名、未识别预览、当前 / 历史完整梗概、无横向溢出；原文 Tab 与依据 Enter 键盘操作 |
| `docs/ai-itrade/execution/b38/document-introduction.md` | 本候选交接 |

`document.createdAt` 只称“资料首次保存时间”，格式化为明确的北京时间；没有上传时间字段，不宣称上传时间。默认 `other` 只显示“其他文档（尚未细分）”及“已保存资料分类”，不声称人工已确认或 AI 已判断；AI 分类只来自成功识别建议，人工复核分类只来自已保存 review 并标注版本。

仅 `recognition.status === succeeded` 且存在保存的 suggestion 时显示完整原始摘要，不截断、不重新生成、不从文件名或原文推断主题。源版本不一致、`sourceIsCurrent === false` 或原版本冲突时，在梗概前明确展示历史源版本 / 当前版本；人工复核分类也保留实际复核版本。

没有可展示成功摘要时显示“原文预览 · 尚未 AI 概括”，明确说明预览不是生成梗概；最多展示已保存原文前 600 个 Unicode 字符，另标截取范围与完整原文入口。未关联文件没有伪造保存时间，无原文 PDF 继续提示原提取动作。

## 验证与证据

已读 Web `AGENTS.md` 与随包 Next `use-client` / CSS 指南，应用 frontend-design。此仓采用 hoisted linker，指南解析到独立安装的根 `node_modules/next/dist/docs/`。

| 验证 | 结果 |
| --- | --- |
| `pnpm install --frozen-lockfile --ignore-scripts` | 通过；本 worktree 独立依赖，无锁文件差异、无凭据 / 环境复制 |
| `pnpm --filter @aij/contracts build` → `pnpm --filter @aij/sdk build` | 通过；仅必要包产物，均被忽略 |
| `node --test apps/web/app/ai-itrade/_components/trade-workbench/{document-introduction,recognition,trade-documents,trade-workbench,b35-workflow}.test.mjs` | 83 / 83 通过，零跳过；原上传 0 / 37 / 100、确认响应、关联 / 提取失败恢复、原 key / Run、dirty、人工更正、CAS、授权及历史版本覆盖保留 |
| `node --test apps/web/app/ai-itrade/_components/trade-workbench/b35.browser.test.mjs` | 1 / 1 通过；原真实组件合成工作流 1440 / 390、步骤 2–5，未产生 AI 提交 |
| `node --test apps/web/app/ai-itrade/_components/trade-workbench/document-introduction.browser.test.mjs` | 1 / 1 通过；3 场景 × 2 宽度、键盘、无横向溢出；截图已目视检查 |
| `pnpm exec tsc --project apps/web/app/ai-itrade/_components/trade-workbench/tsconfig.json --noEmit` | 通过 |
| `pnpm exec eslint apps/web/app/ai-itrade/_components/trade-workbench/{document-introduction.tsx,document-introduction.test.mjs,document-introduction.browser.test.mjs,recognition-panel.tsx,recognition.test.mjs,trade-documents-panel.tsx} --max-warnings=0` | 通过 |
| `git diff --check` | 通过 |

首次新增测试夹具的 SSR 属性大小写、session 构造参数和 Orca 布尔返回字符串断言已修正，最终全部通过；无未解决测试失败。

本机可检查的临时证据（明确为合成资料，不代表真实模型成功）：

- 原工作流：`/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/itrade-b35-components-5k9ufJ/evidence.json`，同目录 `1440-step2.png` / `390-step2.png` 等。
- 新纯视图：`/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/itrade-b38-introduction-nGuzgU/evidence.json`，同目录 `preview-*` / `historical-*` / `current-*` 六张截图。

## 影响、限制与根适配

- 页面影响仅客户贸易识别 / 尚未提取 PDF 的简介和摘要阅读顺序。无 DB、接口、权限合同、审计或日志变化；未读真实客户内容或真实文件。
- 未修改 `recognition-state` / `same-request`、上传 / 关联 / 提取 owner、API / DTO / 文档模型 / 识别服务 / prompt / model port / 预算 / 共享宿主 / registry / 依赖。原请求恢复、人工采用与版本、dirty、授权继续由原 owner 控制。
- 原摘要逐字展示；老摘要若未说明文件类型 / 主题，本视图不补编。根后续适配原 prompt 的“首句说明文件类型 / 主题”；现有识别数据和类型校验不变。
- 未启动 API / Web，无产品访问地址；只打开本机临时 `file://` 合成静态证据并关闭创建的浏览页。无 `.env`、DB、付费调用、原 API / Web、全量或 Next 重型 build。
- 本基线尚无 `IT-060-B` 的正式 `verify:task` 注册；候选不写 registry。根负责正式注册 / 运行、真实识别成功与拒绝路径、模块集成和负责人验收。

根人工验收：打开已有授权 PDF 的识别步骤，核对文件名、MIME、首次保存时间与保存分类；成功结果应先看到完整梗概再看到字段和依据。打开旧识别历史应在梗概前看到源 / 当前版本，不能写回当前文档；未识别或未提取文件应只展示明确标识的原文预览 / 无文本提示。另核对手机换行、Tab 进入原文 / 原文依据、Enter 展开依据，以及原人工编辑 / 保存、dirty 与原请求恢复。

交接边界：候选本地提交完成、工作区 clean 后 Writer 明确 STOP；不再写入、不 push。根接收候选 SHA 后负责集成，下一依赖为根 IT-060-M 的正式验证和验收。

## 根正式接收结果

候选`b756342ad4d8245f238a2e0d6073c70f177f7da3`已在STOP/clean后接入；补充派工明确终止且无差异。正式`pnpm verify:task IT-060-B`报告`run-5rBwHf` PASS。根当前生产页面已核对新合成PDF的真实文件名/格式/首次保存时间和未识别预览、原成功AI摘要全文/字段及源1/current2历史提示；6张1440/390真实截图逐张查看。原请求次数429的提示与停止进度由M接入，原key/Run未新建付费调用。

候选提出的prompt首句建议在根核对后采用保持原v2指令与快照的实现：原真实摘要已描述文件内容，视图显示完整梗概与真实分类；直接修改v2会破坏原fixed agent读取的精确指令绑定，因此未追改老Run。没有声称本批生成了新摘要。CODE_VERIFIED / OWNER_CHECK_PENDING，完整边界见[B38根记录](../BATCH-20261205-B38.md)。
