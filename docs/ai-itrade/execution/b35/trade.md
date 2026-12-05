# IT-B35-C 文档识别分析与Word成果

状态：候选完成，STOP；正式 verify:task、共享装配和真实环境验收由总控接收后执行，不代表负责人接收。

- Task：`task_bcbbc33e2a95`，Dispatch：`ctx_e6175e442c0c`。
- Writer：本机注册 Orca 子工作区 `/Users/lei/orca/workspaces/aij-itrade/b35-trade`，分支 `weiyang86/b35-trade`。
- 起始 SHA：`db24d08285462be4e281662c16978fc4bd1af0f9`，开场 clean，无继承修改；冻结合同从主工作区 `docs/ai-itrade/execution/BATCH-20261205-B35.md` 只读读取。
- 未操作数据库、真实环境/凭据、客户上传、付费模型、服务重启、远端、锁文件、共享注册表或 schema。

## 本次差异与来源

全部接续业务仓上述 SHA 的原 owner，没有迁入 Foundation 原仓新版代码：

| 来源 | 本次接续 |
| --- | --- |
| `packages/sdk/src/client-upload.ts`、原宿主 `uploadTrade/uploadPdf`、`trade-documents-api.ts` | 已逐段核对 XHR 字节回调与 signal 转发，未发现全局 SDK 缺口。FileUploadProgress 初始 null/0 显示 0%，正数字节但总量未知保持不可计算；100% 明确仅传输完成、等待服务端保存。 |
| `trade-workbench/documents-model.ts`、`trade-pdf-import` 原 preview/create | 已上传且缺文字的 PDF 在第 1/2 步明确提取并保存，不重复上传、不启动 AI、不重分类 other。原校验和与幂等键在不确定保存后保留；既有记录不改写，完整文字通过原保存桥进入不可变新来源。 |
| `trade-recognition`、`trade-analysis`、`model-execution/fixed-agent-model.service.ts` | 原 SQL/权限/租户/请求人/源版本/CAS/Trace 不变量保留。新增两个固定 v2 适配器，原 v1 文件、指令和 pins 未修改；新请求支持五种真实类型。 |
| `trade-analysis/analysis-output.ts` | v2 保持原 JSON 基本形状，3–6 项且恰好一项 business-background、一项 business-value，另含原 observation/data-gap/logistics-check；每项精确引用保存原文。v1 仍只接受旧类型和旧分类。 |
| `trade-workbench` 原控制器 | 初次读取自动打开对应保存结果；最多 12 次、每次间隔 2 秒读取同一原请求，queued/running/未绑定状态可恢复，failed/unknown 停止自动等待；首次绑定以后不能换 Run。身份/API/权限变化取消等待并保留同身份未保存编辑。风险和经营步骤共享一个控制器和一次结果。 |
| `trade-reports` 原 JSON 快照与导出 | 原 JSON 历史和下载保留，formatVersion 仍为 1/2/3。v3 内部分析 promptVersion 支持 v1/v2，新快照白名单增加来源文件名。第 5 步一次明确操作调用原 analysis review（仅缺少保存版本时）和原 report create，源/版本绑定严格，未另建模型请求。 |
| `apps/api/src/documents/document-renderer.ts`、已有 docx 9.15.2 | 已核对成熟纯文本渲染器，只有名称/纯文本输入，缺封面、业务分节和字段表。本次复用既有 docx 依赖及原最大输出常量，在报告 owner 内补结构化 Word 表示；未新增通用文档或文件 owner。 |

新增 `GET /client/plugins/ai-itrade/trade-documents/:recordId/reports/:reportId/word?enterpriseId=...`，沿原 `trade-document.report-export` 元数据、当前 export 权限和审计。原事务及审计成功提交后才构建 Word 并发出响应头/字节；拒绝和审计失败均零字节。MIME 为 `application/vnd.openxmlformats-officedocument.wordprocessingml.document`，文件名 `trade-review-ID.docx`。

页面将人工编辑、版本和技术追溯收进可展开区，优先展示摘要/字段、交易背景/商业价值、风险事实/问题/建议；预览从同一已保存报告读取，并按保存内容显示，保留原模型差异追溯。AI 显示完成阶段 0/33/66/100%，标签说明请求接收、结果返回、校验保存，不表示 token 或耗时完成率。保存动作和 Word 都明确 AI 草稿待核实，不宣称事实或合规已验证。

## 验证与证据

仅工作区本地 `pnpm install --frozen-lockfile --ignore-scripts`；已编译本地 contracts/core/runtime-contracts/sdk 前置，并执行 `node scripts/prisma-schema.mjs generate`（工具强制端口 1 的编译目标，未加载环境或连接 DB）。已读安装包 `next/dist/docs/01-app/03-api-reference/01-directives/use-client.md` 与 `01-getting-started/05-server-and-client-components.md`。

| 检查 | 结果 |
| --- | --- |
| `TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register`，recognition、analysis、reports、word-renderer、trade-model-v2、原 trade-model、原 trade-analysis-model 七组目标 | 74/74 PASS；原 v1 固定提示/路由、五类型、精确来源/引用、越权/身份/版本/CAS/审计、Word ZIP/内容与 commit-before-bytes 拒绝路径。日志 `/tmp/b35-c-api-final.txt`。 |
| `node --test`，trade-documents、trade-reports、recognition、trade-analysis/analysis、b35-workflow 五组 | 85/85 PASS；包含真实回调转状态、100% 等保存、PDF 同键重试、同请求有界恢复/unknown、不重复提交、身份失效和第 5 步 CAS/保存。日志 `/tmp/b35-c-web-final.txt`。 |
| `pnpm exec tsc -p apps/api/tsconfig.json --noEmit` | PASS。 |
| `pnpm exec tsc -p apps/web/app/ai-itrade/_components/trade-workbench/tsconfig.source-check.json --noEmit` | PASS。 |
| 授权 API 目录、三个新增 model-execution 文件及 Web ai-progress/trade-workbench 定向 ESLint，`--max-warnings=0` | PASS。 |
| `node --test .../b35.browser.test.mjs` | PASS；当前真实组件、合成端口，1440/390 的第 2/3/4/5 步共 8 张图，页面无横向溢出，手机步骤条局部滚动。证据 `/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/itrade-b35-components-dZgfGM/evidence.json`。已目视检查桌面经营、手机识别/风险/报告图。 |
| `node --test .../workflow.browser.test.mjs` | 12/12 PASS；原生命周期、dirty、迟到结果、权限变化、业务/风险同控制器、409、删除、历史报告等回归。证据 `/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/itrade-b22-workflow-iHqT3Q/results.json`。 |
| `git diff --check` | PASS。 |

浏览器证据严格为组件验证，不冒充真实会话、HTTP、数据库或模型结果。没有启动本卡服务地址，没有执行生产构建。

### 实际 DOCX 与逐页渲染

- 合成最终 Word：`/tmp/b35-c-word/synthetic-trade-report.docx`，SHA256 `b8c108ded045703c050020d0ba9820097390c16395a3cec87011619f426de49c`。
- 最终三页 PNG 与 PDF：`/tmp/b35-c-word/final-reviewed/`。每页以完整图像检查，中文、封面、字段表、标题、原文引用、分页和页码通过，无裁切/重叠/孤立末页。
- 原技能 bundled Python：`/Users/lei/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python`；renderer：`/Users/lei/.codex/plugins/cache/openai-primary-runtime/documents/26.1203.11240/skills/documents/render_docx.py`。使用 `FONTCONFIG_FILE=/tmp/b35-c-word/fonts.conf` 指向仓内 NotoSansCJKsc 字体和 bundled 字体，未安装全局字体或改系统环境。
- 可复现生成：`TS_NODE_PROJECT=apps/api/tsconfig.json node -r ts-node/register apps/api/src/plugins/ai-itrade/trade-reports/word-sample.ts /tmp/b35-c-word/synthetic-trade-report.docx`；再用上述 bundled Python 运行 renderer，带 `--output_dir <新目录> --emit_pdf`。
- 首轮默认 renderer 缺 CJK 字形，已拒收并用任务级 fontconfig 修复；首轮品牌封面行高过大造成声明另起一页，也已修复。最终目录是 `final-reviewed`，不要把旧试渲染目录当最终证据。

## 总控集成合同与未运行项

1. 在原 runtime/module 下给 `ITRADE_TRADE_MODEL` 注入 `ITradeTradeDocumentModelService`，给 `ITRADE_TRADE_ANALYSIS_MODEL` 注入 `ITradeAnalysisDocumentModelService`。端口分别为 `submit(context,input,version?: RecognitionPromptVersion|AnalysisPromptVersion)` 和 `read(context,runId,version?: 对应版本)`；业务 owner 总是传保存行的 promptVersion，非 HTTP selector。
2. 原 driver/input policy/catalog/pins 追加 `itrade-trade-recognition-v2`、`itrade-trade-analysis-v2`，读取 `trade-model-v2.service.ts` 的 `TRADE_V2_*` 与 `trade-analysis-model-v2.service.ts` 的 `TRADE_ANALYSIS_V2_*` 固定导出，保持 v1 pins/指令与原预算不变。两个数据表 prompt_version CHECK 需 additive 扩展至各自 v1/v2；总控邮件表示已经装配迁移，本 Worker 未写或验 DB。
3. 原报告宿主增加可选 `word(enterpriseId,recordId,reportId)` 适配，原 SideEffectFence、MIME、attachment、ZIP 头校验及下载 sink 继续使用。总控邮件表示已完成；本候选未编辑共享宿主。Controller 方法沿原报告 owner，原事件不新增通用文件能力。
4. 总控接收后运行注册 `verify:task`、必要真实 HTTP 成功/身份与权限拒绝/CAS/审计失败、真实 1440/390 页及从真实授权导出取得的 Word 检查；本卡没有执行这些正式集成验收。自动读取最多约 24 秒，未结束时给出继续读取同请求动作；第 5 步只从最近 20 条分析中选精确源版本，找不到时明确要求先完成对应分析，不静默保存不含分析的报告。
5. 人工路径：上传文字 PDF（含 other）→第 1/2 步提取保存→明确识别→核对摘要字段，可保存字段→第 3 步明确经营分析→第 4 步同结果风险提示→第 5 步一次保存草稿和报告→同源页内预览、授权 Word 与原 JSON 下载。扫描件无 OCR、模型容量不足、权限或校验失败都保留真实限制。

候选提交采用原名 `IT-B35-C 文档识别分析与Word成果`，准确提交 SHA 由 worker_done 给出。提交后 Writer STOP，不继续修改共享边界或自动接下一任务。

## 根正式接收

候选`99b05bd3daa2d7ebd9bbc6c69322be2a92124ca7`明确STOP并回读clean后精确接收。原runtime/policy/catalog追加v2固定agent，020000及050000迁移通过原目标保护；v1历史和原费用准入保留。根修正原FileAsset产品code查询、Word条目保持同页，真实识别/经营与风险通过，原触发器结算503已从同一成功Run恢复，未重发识别。`pnpm verify:task IT-057-C` PASS，报告`.artifacts/verification/IT-057-C/run-Jloqv4`；最终完整类型/lint、API/Web生产构建与M通过。原生浏览器XHR实际观察到0%及100%待确认，无计时递增。实际授权下载报告`7783cff2-7e84-4324-a333-3f0017bd5ca9`的Word，5页逐页渲染目视通过，旧报告未覆盖。正式摘要/原Run保留/预算/服务器限制见[B35执行记录](../BATCH-20261205-B35.md)，CODE_VERIFIED / OWNER_CHECK_PENDING。
