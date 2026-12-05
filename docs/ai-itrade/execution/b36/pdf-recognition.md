# IT-B36-B PDF解析与识别恢复优化

2026-12-05；Task `task_d6f62ebcecd1`，Dispatch `ctx_16f01d1b89bd`，批次 Run `run_b6bd3e0ef7b0`。唯一 Writer 在注册 worktree `/Users/lei/orca/workspaces/aij-itrade/b36-pdf`、分支 `weiyang86/b36-pdf`，起始干净 SHA `739e8db4bec7899ea62029ee48a70af460bcb0ed`。固定合同为根只读 `docs/ai-itrade/execution/BATCH-20261205-B36.md`；候选 SHA 以最终 Git / Worker 交接回读为准。此记录是候选自查，不是负责人接收或独立复核。

## 复用来源与实际差异

- 延续上述业务基线的原 `pdf-knowledge/PdfKnowledgeParser`、FileAsset 授权、不可变源版本、识别模型端口和原 Run owner，不复制 Foundation 或另建解析/AI/费用 owner。
- 原 manifest 与 lock 固定 `pdfjs-dist@6.5.438`，本工作区用 `pnpm install --frozen-lockfile --offline --ignore-scripts` 独立安装，无共享 node_modules、依赖升级或锁文件变化。依照安装源码 `legacy/build/pdf.mjs:14093,14273,22611`，v6 的 `NodeBinaryDataFactory` 以 `fs.readFile` 加载本地资源；`useWorkerFetch:false` 不走资源网络 fetch。官方 [PDF.js 参数文档](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html) 仅作辅助，精确版本源码为实现依据。
- `pdf-parser.ts` 只补同一安装包的 `cmaps/` 绝对路径及 `cMapPacked:true`，继续使用已有 `standard_fonts/`。模块版本校验、空环境、无 shell、拒绝 fetch、禁用系统字体/动态 eval、96MiB、10 秒超时、最大 2 个活动子进程且确认 close 后才释放、5MiB/20 页及两个 owner 的 UTF-16/UTF-8 上限、错误代码均保留；不截断正文。扫描/无文本仍拒绝 `PDF_NO_TEXT`，没有新增或宣称 OCR。
- 安装源码 SHA256：`legacy/build/pdf.mjs` = `2792b7c390ad6d5f4245d326b70deebbc990fa4bcac691412f6df886abb9e867`；`pdf.worker.mjs` = `8336aabf764cb08c818555a2fd2545e4fed10837146de927564875c93b3c4f83`。真实 CJK 测试使用打包的 `UniGB-UCS2-H.bcmap`（`9201569b402e81ad8860650bd86350c4fa28e5dd5971f05fcacaf40f51de18ed`）和 `Adobe-GB1-UCS2.bcmap`（`20507620260c0c935c35afc1e70e5888aa7125d5ec7ffc03cef1959feb2c1641`），没有嵌入字体或 ToUnicode。保留原包 Apache-2.0、`cmaps/LICENSE`、`standard_fonts/LICENSE_FOXIT` / `LICENSE_LIBERATION`，未复制这些资产或改变发布许可边界。
- `TradeRecognitionService.reconcile` 仅从 `HttpException.getResponse().code` 白名单读取 `MODEL_CONTEXT_LIMIT` / `MODEL_BUDGET_EXHAUSTED`，映射为 `TRADE_RECOGNITION_CONTEXT_LIMIT` / `TRADE_RECOGNITION_LIMIT_REACHED` 并保留原 HTTP status。不透传任意正文、嵌套 code、厂商信息或凭据，不保存伪失败/unknown 状态，也不推断零费用。旧通用拒绝仍维持原安全回退。
- `recognition-state.ts`：start/list/open 历史只读，绝不调用可提交的 refresh；选中记录后的主按钮始终恢复同记录/同 key/同 Run，包括成功、失败和 unknown。首次未确认提交保留内存 key；只有明确另建按钮才换 key。收到记录后立即保留其身份，后续读失败也不丢失已确认绑定；首次及后续刷新都核对 Run/prompt/源版本/请求成员。无 Run 的记录不进入自动等待，且脏原文/旧源版本不允许通过 refresh 入场；已绑定 Run 允许保留人工脏输入后读取。自动读取仍最多 12 次、间隔 2 秒。
- `recognition-status.ts` 与面板：仅本页 submit/refresh 正在等待已绑定 queued/running Run 且无错误时展示阶段进度；空闲、无绑定、额度/上下文拒绝、未知、失败或等待到期均显示静态状态和原请求动作。摘要/关键字段在前，原文证据、编辑、历史、新建及技术追溯渐进展开。新增 `recognition-panel.module.css` 只作用于此面板，沿用原蓝色样式/字体/token。保留 dirty、会话/企业 fence、服务端权限、v1/v2、原人工报告与原文审计边界。

## 验证与失败记录

准备：本地原 `prisma:generate` 仅编译 schema，使用脚本内隔离的端口 1 假连接且不加载 `.env`，未连接数据库；只构建五个原 workspace 包的类型/导出以满足全量类型解析，没有 API/Web 完整构建或启动服务。

| 命令 | 最终结果 / 证明范围 |
| --- | --- |
| `TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/pdf-knowledge/pdf-parser.test.ts apps/api/src/plugins/ai-itrade/trade-recognition/trade-recognition.test.ts` | 33/33，零跳过。真实 PDF.js 中文无 ToUnicode、60000 UTF-16 / 180000 UTF-8 全文及页范围、超 1 字拒绝、低限/21 页/未知 CMap 拒绝、原加密/无字/损坏、实际子进程超时与 close 席位；安全码/状态/正文脱敏、未绑定行原 key 恢复、只读历史不调用模型、审计/源版本/权限回归。服务 SQL/模型为单元 double，不冒充真实数据库/厂商验收。 |
| `node --test apps/web/app/ai-itrade/_components/trade-workbench/recognition.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/b35-workflow.test.mjs` | 33/33，零跳过。历史无提交、v1/v2 同请求恢复、空绑定/额度/失败/unknown 停止进度、全部 pending/status 渲染矩阵、首次 Run 替换拒绝、dirty/身份/权限与原报告流程。 |
| `pnpm --filter @aij/api typecheck`；`pnpm --filter @aij/web typecheck` | 通过，包含 API test 类型。 |
| `pnpm exec eslint <本卡九个 TS/TSX/MJS 文件> --max-warnings=0`；`git diff --check` | 通过。CSS 由 TypeScript 面板引用，命名空间独立；未扩展共享样式。 |
| `pnpm verify:task IT-058-B` | exit 2：`Unknown task: IT-058-B`，基线尚无 B36 注册。实际证据 `.artifacts/verification/IT-058-B/run-vEIaeH`；Worker 未越权修改 registry 或队列，正式门禁待根集成执行，不能将本地定向测试称为正式验收通过。 |

首次 CMap 拒绝测试预期 `PDF_DAMAGED`，实际固定版对未知 CMap 返回 `PDF_NO_TEXT`，已按原错误合同修正断言，没有改变生产错误。首次最大长度合成 PDF 字体尺寸使文本横向超出 MediaBox，实际 PDF.js 忽略页外字符；修正合成布局使全文位于页内后，60000 字/180000 字节逐字一致通过。首次全 API 类型检查因全新工作区尚未产出 workspace 包的 dist 类型而失败，独立编译原包后 API/Web 全部通过，未修改共享源码绕过错误。

## 影响、根集成前置与人工核验

无 schema/迁移、DB、环境、凭据、用户上传、预算或日志正文写入；业务接口仍走原权限与审计，仅新增固定安全业务错误码。没有触发任何客户文件外发、厂商网络或新增付费调用。根诊断的两条未绑定原识别记录、68/68 次数、1 元预算和未知预留均未由本 Worker 操作；这些事实引用根冻结合同，不冒称本 Worker 查询了真实库。

根必须按冻结合同完成共享适配：`AI_CONTEXT_CAPACITY_EXCEEDED` → `MODEL_CONTEXT_LIMIT`，原 `AiBudgetExceeded` → `MODEL_BUDGET_EXHAUSTED`，filter/SDK 只暴露这两个安全 code 和原 status；随后本卡业务层才能显示针对性提示。贸易 v2 专用模型 context 由原配置 owner 调整，营销/v1 历史 pin/snapshot 和原 compileAgent 保守算法不变。次数已满独立于上下文问题，不能通过本修复绕过准入；本卡没有扩大模型可处理量或新增一次付费识别。

本工作区没有启动可访问页面，真实 HTTP/页面和原孤立请求恢复仅由根在接收候选后串行执行，不能把静态渲染测试当作页面验收。建议根依次核验：

1. 用有权账号打开原文档/历史，网络仅 GET list/detail，未绑定记录显示“提交尚未完成”而无 0% 处理中；两个原行保留。
2. 点击主按钮恢复原请求，核对原识别 ID、源版本、key/Run 不替换；在 68/68 下显示固定额度提示且无新厂商调用、预算/次数不变。
3. 用合成无 ToUnicode 中文文字 PDF 走原文件/预览/提取入口，核对完整正文/页范围；扫描件和超限文件原样拒绝。
4. 读取已有 bound Run；queued/running 仅本页等待期间显示阶段，12 次等待到期或失败/unknown/拒绝立即停止动画，无自动另建或零费用结论。
5. 检查桌面/手机摘要与字段优先、证据/技术默认收起；未保存更正、源版本变化和授权重核不丢输入或越权写回。

候选交付只含本卡白名单差异；本地卡片提交按派工原名 `IT-B36-B PDF解析与识别恢复优化`，不 push。正式 registry、队列、根模型配置/安全码、集成 Task ID 和真实验收由总控接续；根 CODE_VERIFIED 后仍为 OWNER_CHECK_PENDING。Writer 在最终交接后明确 STOP，不再写入或续跑。

根接续：候选`82f99a046e91a7d116213f1581cfb2673d267dc4`已在STOP/clean后精确接收。原固定AI安全错误、专用256K文本模型和两个v2 pin通过原配置owner发布，原保守上下文公式/营销模型/v1/费用/次数/历史均保持。IT-058-B正式`run-x4BaMd`、M `run-44dohU`通过，真实双页中文CMap上传/提取/保存、原请求429不新增、成功旧Run摘要/字段优先和桌面/手机页面通过。本批0新付费调用，当前68/68用尽；没有以历史结果冒称新识别成功，没有扫描件OCR能力声明。根出口CODE_VERIFIED/OWNER_CHECK_PENDING，详见[B36批次记录](../BATCH-20261205-B36.md)。
