# IT-B18-D 贸易PDF证据包导出

Issue `865-264`；候选交付，未登记正式验证、未作 CODE_VERIFIED 或负责人接收。

- 本机注册 Worktree：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B18-PDF-EVIDENCE`；分支 `weiyang86/ITRADE-B18-PDF-EVIDENCE`；起始/当前 HEAD `af3a0bb72eb050cc6fd2636d03a192673ebac298`，开写前干净。
- Run `run_ea85fb033593`；Task `task_12dac4bf75f6`；Dispatch `ctx_4eb2b73f640c`；Writer `term_191cce20-b9a4-49df-a024-19eded7cef05`；单 Writer，未启动任何子代理。
- 已先读 `.artifacts/itrade-test/B18-common.md`、AGENTS、B17 A/B 生产合同与原 owner 源码。固定 B17 集成依赖 `task_e789b4511266`，OWNER_CHECK_PENDING 保留。
- **candidateSHA: noSHA**。原过滤器共享改动不在 Worker 写入授权内，B17 基线上的明确 422 集成断言仍失败；正式 registry/verify:task/队列归 root，不能把候选提交为已验证。完整精确补丁在本 worktree `.artifacts/b18-d/D-candidate.patch`，补丁 SHA256 由最终 worker_done 交回；root 也可精确接收下列两个新目录和本文。

## 实际差异与复用

只新增 `apps/api/src/plugins/ai-itrade/trade-pdf-evidence/**`、`apps/web/app/ai-itrade/_components/trade-pdf-evidence/**` 和本文。未写原报告/PDF/识别/文档 owner、Gate/host、schema、迁移、manifest/锁文件、权限、registry、正式队列或原 Foundation。没有新表、正文/文件副本、模型调用、付费请求或报告格式升级。

API 新目录：

| 文件 | 实际内容 |
| --- | --- |
| `types.ts`、`owner.port.ts` | 冻结唯一 root port `run(request,selectors,operation)` 与可信原 owner 输入，原事务/身份/文件/审计归原 owner |
| `canonical.ts` | UTF8 JSON：对象键递归按 JS UTF16 字典序排序，数组原顺序，JSON 标量拼写；拒绝 undefined、非有限数、函数、BigInt、Symbol、Date/非 JSON 原型、稀疏/额外属性数组、隐藏属性、getter 与循环 |
| `serializer.ts` | 复用原 `acceptedRecognition`、`parseDraft`、`serializeTradePdfDetail`，逐项比对不可变链，核验真实保存源文本/引文 occurrence/UTF16/页码，派生人工修改、稳定 SHA256 与安全 manifest |
| `trade-pdf-evidence.dto.ts` | 只收原 enterpriseId/recordId/reportId 和可选 pdfImportId；禁止 checksum/body/results/身份等输入；严格 ASCII ID |
| `trade-pdf-evidence.service.ts`、`controller.ts`、`index.ts` | manifest view 和 JSON export；原 Guard/Filter/入口审计元数据；manifest 与下载的成功响应头均在 port 提交后才写 |
| `test-fixture.ts`、`generate-contract-samples.ts`、`contract-samples.json` | 复用 B17 保存的真实合成 PDF 提取样本和原识别 parser，生产证据 serializer + 原 interceptor/filter 可重现 wire 样本；不是 DB/真实 HTTP 证据 |
| `trade-pdf-evidence.test.ts`、`tsconfig.scoped.json` | 15 项含明确共享过滤器集成断言与 strict 范围入口 |

Web 新目录：`types/model/api/state/panel/index` 及 scoped tsconfig；生产样本消费者 `contract.test.mjs`；组件级 React/原 SideEffectFence 浏览器 fixture/runner。复用原 SDK、SideEffectFence、原贸易 workbench CSS 和原下载 sink，未创建新身份/权限/会话真值或自有存储。受控 identityKey/enterpriseId/recordId/reportId/pdfImportId/权限改变同步 remount、abort、clear；API 变化取消旧请求；pagehide/隐藏时清空；不保留 Blob，不创建对象 URL，交付时消费原 fence 一次性 receipt。先显式读取摘要，再显式下载；服务失败保留受控选择，当前拒绝清理摘要，旧 401/403 不能使新身份失效。可用 `unsupportedMessage` 显示禁用态。

## 稳定输出与不可变链

schema `ai-itrade-trade-pdf-evidence/v1`，synthetic 固定 true；软件证据声明固定。只支持已保存原 JSON report formatVersion 2，v1/v3 明确 409 `PDF_EVIDENCE_UNSUPPORTED_REPORT`；文本源明确 422 `PDF_EVIDENCE_UNSUPPORTED_SOURCE`；关联错误 409 `PDF_EVIDENCE_BINDING_INVALID`。不改写任何原报告字节。

关键合同是 **PDF/sourceVersion=识别 sourceRevision，reviewedVersion=识别 reviewedRevision=sourceRevision+1，manualVersion=原报告 sourceRevision>=reviewedRevision**。已验证 1/2/2、1/2/3，绝不把报告保存版本强行等同 PDF 源版本。原报告 snapshot.recognition 必须等于精确 recognition ID 的原 acceptedRecognition 投影；不得替换为最新识别。原 sourceDraft/reviewedDraft 必须分别等于精确源/接受版本，手工保存版本 draft/actor/time/step 必须等于原 report snapshot.source。源文字须与 PDF metadata 的精确源版本正文、documentType、contentChecksum 一致。

bundle 包含原报告 ID/formatVersion/原 export 字节 SHA256；PDF import ID/metadata createdAt、原源版本 actor/time、原文/原文 checksum、原文件 ID/name/MIME/size/checksum、parser/pages；原识别 ID/run/trace/promptVersion/source/reviewed、字段原 quote/occurrence/start/end、UTF16 单位和实际重叠页数组；人工接受/报告保存版本与逐字段 suggested/reviewed/saved 修订。只保留 promptVersion，不返回模型 prompt/提供商内部体、请求完整 headers 或密钥。安全 manifest 只保留 ID、版本、数量、digest、下载名/字节数；不含原文/引文/人工字段值。

evidenceDigest 覆盖稳定 payload（含保存时不可变时间），排除 evidenceDigest 自身；没有响应生成时间或其他临时元数据。下载为 canonical UTF8 JSON 加单一换行，ASCII `evidence-<safe-report-id>.json`。固定合成 payload golden digest `6ae468720b9b0a8759f4bbd3b572a96763a29ddd5a0562ad17fa36449d9ff9e6`；原报告字节 hash `492ed6abda9d001337599a2fd7efb87a716391fe759e046004c9d751ee2a005d`，已用原 `TradeReportsService.export` 实际 serializer（仅 SQL/Access transport double）比对完全相同。

## root 精确装配建议

token `ITRADE_TRADE_PDF_EVIDENCE_OWNER`；注册 `TradePdfEvidenceService`、`TradePdfEvidenceController`，注入唯一 root bridge `TradePdfEvidenceOwner`。不提供 fallback owner。

冻结输入（已通过 `msg_b4050a81e32b` 交回，root `msg_3d2059d6d036` 认可）：

```ts
type TradePdfEvidenceInput = {
  report: { value: TradeReportDto; originalBytes: Uint8Array };
  pdf: TradePdfStoredSource;
  recognition: RecognitionSourceRow;
  sourceVersion: TradeVersionDto;
  reviewedVersion: TradeVersionDto;
  manualVersion: TradeVersionDto;
};
```

桥接顺序：

1. `access.run(request, selectors.action, {enterpriseId,kind:"trade-document",recordId,event})` 开一个原 BusinessAccess 事务。`view` 固定 `trade-document.pdf-evidence-read`，`export` 固定 `trade-document.pdf-evidence-export`；原 export 权限独立检查，不能以 view 代替。
2. `reports.readInScope(scope,recordId,reportId)`；原 `lockDocument/report/detail` 复用。先判断只支持 v2/file，再使用 **snapshot.recognition.id** 调用原 `reports.recognitionSourceInScope`，保持缺失/失败 Run/Trace/prompt/workspace/requester/source/review 验证。原 SQL 的完整 bindingValid 合同不能削弱；无回退为最新识别。
3. `pdfOwner.sourceForRecordInScope({...scope,correlationId:request.correlationId},recordId,recognition.sourceRevision,pdfImportId?)`；只接受唯一记录/源版本匹配（给定 ID 也须匹配），无 PDF/错误 ID/多行都拒绝；复用原 wire/FileAccessAuditService/文件资格和内容 checksum，不能借文件上传者身份使分配记录越权。
4. 原 `documents.versionInScope` 顺序取同 record 的 sourceRevision/reviewedRevision/report.sourceRevision；分别传到输入三个版本。只有这些**精确保存版本**，不能取最新 draft/text。
5. `report.originalBytes = Buffer.from(JSON.stringify(value,null,2)+"\n","utf8")`，与原 export 完全同一生产序列化；或原 owner 导出共用纯 serializer。严禁嵌套调用 public `reports.read/export`、PDF `source/read` 或会另开事务的版本服务。
6. `await operation(input)` 必须仍在同 tx 内；原业务成功审计及事务提交都成功后才返回结果。任一原文件/业务审计失败必须拒绝 manifest/byte，Controller 已确保无成功响应头/字节提前发送。

共享变更已通过 `msg_97ae14b0e015`、`msg_12988a3ac1f9` 明确交 root，Worker 未写：

- 原 Gate 事件固定新增上述两个 `trade-document.pdf-evidence-*`；入口失败审计明确把新路由 `query.recordId` 作为不可信 selector 交原 selectionFor 校验（原实现只从 params.recordId 取）。新路由报告 ID 是 params.reportId。
- 原 `ITradeExceptionFilter`：允许 422，409 只放行 `PDF_EVIDENCE_UNSUPPORTED_REPORT/PDF_EVIDENCE_BINDING_INVALID`，422 放行 `PDF_EVIDENCE_UNSUPPORTED_SOURCE`，503 放行 `PDF_EVIDENCE_OWNER_UNAVAILABLE`，保留安全通用 fallback。root `msg_23f9cbaff2c2`/`msg_6f38217ee7f5` 已确认其工作树实现；原 Gate safeError 已支持422，无须削弱拒绝策略。
- **原当前文件资格 before+after read**：B17 `ITradeBusinessFiles.readOwnForImport` 只有 asset→bytes；请 root 在同原 owner 最小增加读后 asset 当前资格再检，并比对 file id/status/MIME/size/checksum/namespace/project/workspace/member/uploader 等原绑定。或桥接使用原同等资格方法前后核对；复算 checksum 不能代替读后权限。原文件对象 FOR SHARE 继续保留，不能引入第二资格 owner。

HTTP 路由：`GET /api/client/ai-itrade/trade-pdf-evidence/:reportId?enterpriseId&recordId[&pdfImportId]` 返回原 `{success:true,data:<manifest>,message:"ok"}`；`GET /:reportId/download` 同 selectors，application/json，no-store/nosniff/ASCII attachment/准确 Content-Length（原 SDK binary 要求），禁止压缩改变传输字节。

UI：在实际 PDF/已保存报告 panel 内挂 `TradePdfEvidencePanel`，不要新建隔离产品页面。传当前 `identityKey`、选中 report 的 enterpriseId/recordId/reportId、原权限与 memoized api；selected report v1/v3/text 可给 disabled unsupportedMessage。API 装配：`createTradePdfEvidenceApi(clientApi, originalFence, downloadTradeFile, onDenied)`；它在 deliver 时消费**同一个**原 fence receipt 再调用原下载 sink，勿在 sink 外再重复 deliver。若从 existing record/report picker 挂载，必须在 identity/record/report 改变时换受控 props，不能复用旧 reportId。无需上传、模型调用或另外生成报告。

## 验证与诚实限制

Node `v24.21.0`、pnpm `10.0.0`；本 Worktree 独立 `pnpm install --frozen-lockfile --ignore-scripts`。原 `node scripts/prisma-schema.mjs generate` 仅编译、不读 env/连接数据库；只构建测试所需 contracts 小包。已读实际安装 Next 的 `dist/docs/.../use-client.md`，UI 仅用现有 Client Component/React 合同。

| 命令 | 实际结果 |
| --- | --- |
| `TS_NODE_PROJECT=apps/api/tsconfig.json node -r ts-node/register apps/api/src/plugins/ai-itrade/trade-pdf-evidence/generate-contract-samples.ts` | PASS，真实 serializer/interceptor/filter 样本生成；错误码部分仍真实反映旧共享 filter，必须 root 集成后重生 |
| `TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/trade-pdf-evidence/trade-pdf-evidence.test.ts` | **14 PASS / 1 FAIL**：唯一失败为明确 `root integration: original filter must preserve explicit evidence unsupported 422 and safe machine codes`，旧 filter 实际503而预期422；未跳过/弱化断言 |
| `node --test apps/web/app/ai-itrade/_components/trade-pdf-evidence/contract.test.mjs` | 8/8 PASS，生产样本→原 SDK envelope/binary→运行时 consumer；包含错误、scope、receipt、late Blob/denial、输入保留/安全文本 |
| `node --test apps/web/app/ai-itrade/_components/trade-pdf-evidence/browser.test.mjs` | 10/10 PASS（9子项+父项），实际 React StrictMode/原 fence；1440/390无溢出，原 focus 样式，原生 Tab/Shift+Tab/Enter 仅触发一次读 |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/trade-pdf-evidence/tsconfig.scoped.json` | strict PASS |
| `pnpm exec tsc -p apps/web/app/ai-itrade/_components/trade-pdf-evidence/tsconfig.json --noEmit` | strict PASS |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/trade-pdf-evidence apps/web/app/ai-itrade/_components/trade-pdf-evidence --max-warnings=0` | PASS |
| `git diff --check` / 精确补丁 whitespace check | PASS；没有暂存/提交其他范围 |

组件实际结果/截图：`.artifacts/b18-d/component-sepUpX/results.json`、`1440.png`、`390.png`；已视觉查看桌面与手机截图。它们是组件候选、合成传输 doubles，**不是**原会话/授权/DB/文件存储的产品验收；未对外提供运行地址。backend 文件/审计失败测试模拟 original port post-operation reject，仅证明 service/controller 不提前泄漏；原业务原子性须 root 真实验证。没有运行真实 DB/HTTP、原 B17 已保存 DB 记录下载、正式 verify:task、产品 host/native 或重型 build，均为 root 串行范围。未访问凭据、复制 .env、共享 node_modules/uploads、连接 DB 或调用任何付费模型。

root 接收后必须先重生 producer 样本，再跑全部上述 API/Web/strict/lint；422预期不得下调。用真实 B17 已保存合成 report/recognition/PDF 做 manifest 与下载、旧 report export 字节前后完全一致、1/2/2及1/2/3、v1/v3/text拒绝、选错enterprise/record/report/PDF拒绝、当前文件删除/跨本人/读期间撤权拒绝、export权限不足拒绝和 audit failure 零 manifest/零成功头/零bytes；不得为本卡追加模型 admission。再在实际原报告/PDF panel 验证切身份/报告、晚到下载、390/1440和键盘。

## STOP / 交接

本候选完整差异按限定新目录交付，已知共享过滤器失败明确保留。没有注册正式队列/verify、没有候选已验证提交或 push；后续 CODE_VERIFIED/OWNER_CHECK_PENDING 与正式提交仅由 root 集成流程产生。Writer 在 worker_done 发送后 **STOP，不再编辑**；下游依赖引用 root 的真实集成 Task ID，不能把本 Task 当已接收。

## 总控代码接收

root核对完整patch SHA256 `e8841edf3527822913555ffbf08541d52ca6458a97203b8cc781e9e51d3874cf`，Worker明确STOP且worker-release证明exited/released后精确接收。原共享filter白名单集成后重新生成生产合同样本，正式`verify:task IT-024-F` / `run-MBYAw8` PASS：API15/15、Web8/8、双strict、定向lint；没有降低422预期。root原同tx桥接和宿主另属M1，不混入本片提交。真实三PDF/原Run/页码/hash/历史原字节、1/2/2及1/2/3、权限/文件失效与审计失败的36次HTTP通过；首次工具错误预期另一成员403，原PDF owner正确防枚举404，按原合同修正且保留失败证据，不改变服务端。原生页面和最终同HEAD封口仍由M继续，尚不以候选关闭完整范围。
