# IT-056-C / IT-B34-C 贸易文档与PDF处理优化

## 候选边界

- 基线：`79047f0a6950f9b750f564483292d62f31ff12ba`；注册子工作区 `/Users/lei/orca/workspaces/aij-itrade/b34-trade`，分支 `weiyang86/b34-trade`。
- Task `task_8c1c0d2ed3a6`；Dispatch `ctx_5bea8abb2628`；Writer 为本候选 Codex，无辅助 Worker。
- Worktree ID `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/b34-trade`；instance `02e73632-e94f-428c-a995-e23e1f978944`；Run `run_3fccc1bea104`，Orca show 已核对 parent 为原业务主工作区。
- 状态：候选定向验证通过，等待 root 精确接收与正式 `verify:task`、真实数据库/HTTP/UI 验证；不是业务全链路 CODE_VERIFIED 或负责人接收。
- 复用核对：延续基线 `TradeDocumentsService` 的 ScopedRecord、文档头与不可变版本，`ITradeTradePdfOwner` 的原文件授权/文件审计/校验和/幂等映射，原识别/分析与固定 Agent adapter。未复制 Foundation、未改 Admin 外壳、未新建删除账本。
- 本地依赖按锁文件安装；只编译 contracts/core/runtime-contracts/sdk/ui 基础包并生成本地 Prisma Client。未读取凭据、环境文件、用户上传；未连接 DB、重启常驻运行时、付费调用、push 或部署。

## 实际差异

1. `trade-documents/text-limits.ts` 统一贸易模型正文 `60000 UTF-16 / 180000 UTF-8 bytes`；识别源、分析源及两固定模型 adapter 使用该合同，拒绝超长、NUL 和孤立 surrogate，不截断。分析人工字段 JSON 仍同时最多 4000 字符/字节，总模型输入最多 184032 字节。前端分析提交前检查同步。
2. PDF owner 提供相同目标限额；预览、保存后来源 serializer、前端 page range/content 校验同步到 60000/180000。文件 5 MiB、20 页、文本 PDF、无 OCR，完整页范围、surrogate 边界与原校验和继续校验。基线普通文档 DTO 的 100000 字符上限保留，避免把旧记录读取变成拒绝；模型仍独立检查 60000/180000。
3. 原 `TradeDocumentsController` 增加 DELETE，原 service 在 Gate operate 事务中锁 ScopedRecord 再锁 document，核对 expectedRevision，仅将原 record.status 改成 archived。历史版本、文档内容、PDF mapping、FileAsset 与字节均不写。PDF 列表/来源查询按原 record.active 过滤；幂等旧映射查询保留 archived 行，随后原来源资格校验拒绝，避免复活或唯一键冲突。新文件/同文件重新导入需新请求 key。
4. 文档库逐条确认删除；未保存主草稿、未保存/进行中的识别分析、只读账号均阻止操作。成功回包后才移除可选项，删除当前记录时清空当前来源，不自动打开其他文档；取消/409/403/503/迟到响应不伪造删除成功。当前上传可移除并重新选择，文案说明原上传仍保留。
5. PDF 页以原蓝色产品样式，收紧三阶段条，文件/分类/当前上传和主要提取动作在同一卡片，原文位置与详细限制折叠。蓝色动作条使用现有 system/PingFang 字体与 `#1763bc / #1976d8 / #edf5ff / #d7e5f5 / #304760`；移动端输入纵排、动作满宽。已固定文件的工作台隐藏重复上传大框与不可用独立导入入口，只显示当前文件与原流程继续动作。

## 限制矩阵与 root 必须补齐的装配

| 层 | 基线 | 本候选 | root 接收必需项 |
| --- | --- | --- | --- |
| 文件/页/类型 | 5 MiB、20 页、文字 PDF | 不变 | 真字节超限/加密/扫描件/页数拒绝回归 |
| 共享 parser 默认 | 50000 UTF16、65536 bytes | 未改共享 owner | 新增 `extractTrade(bytes: Uint8Array, ownerLimits?: Partial<PdfLimits>): Promise<PdfExtraction>`；默认 extract/effectivePdfLimits 保持原知识限制 |
| 贸易 parser 调用 | extract | 保留基线调用，按总控明确要求 | 接收后将 TradePdfImportService.extract 内 `this.parser.extract(...)` 精确改到 `extractTrade(...)`，再跑真实长中文 PDF |
| PDF scope/serializer/browser | 6000 字符且6000 bytes | 60000 字符且180000 bytes，较低 owner 限制仍有效 | 与共享 parser 组合验证，不把候选 port double 当真实长 PDF 解析 |
| 保存 draft/immutable source | 文档 DTO 100000 字符；映射触发器6000 bytes | 原 DTO 不降限；引用原版本，不新增正文存储 | additive 替换实际触发器长度条件，见下节 |
| HTTP 文档正文 | trade prefix 默认100kb | 未改 bootstrap | 仅 `/api/client/plugins/ai-itrade/trade-documents` prefix 接收512kb JSON；默认100kb保持；180000中文 bytes及最坏 JSON 转义须实测 |
| 识别源/固定 adapter | 6000/6000 | 60000/180000 | 原 AiCenter trusted 固定 Agent 输入入口装配 |
| 分析源/固定 adapter/browser | text6000/6000、fields4000/4000、total9000 | text60000/180000、fields4000/4000、total184032 | 同上；documentType 也计入 total |
| 原 AiCenter input | 每字段2000字符 | 未改全局 owner | 仅两个固定贸易 Agent 的可信入口特例；不放宽通用2000，不接受客户端任意 agent/长度声明 |
| 原模型上下文/预算 | `compileAgent` 按完整 JSON 消息UTF8+1024，对比 contextTokens-maxOutputTokens | 保持；真实 compileAgent 合成测试证明65536上下文拒绝180KB中文、262144可编译 | 不提升全局预算或上下文配置；当前模型不足时明确拒绝；不拆付费调用 |
| 删除 | 无接口 | DELETE controller/service/客户确认/内存选择状态 | 原 BusinessAccess 与 web host 接线，见下节；真实测试仅合成记录 |

## 删除 API 与审计合同

`DELETE /api/client/plugins/ai-itrade/trade-documents/:id`

请求仅 `{ "enterpriseId": "授权企业选择", "expectedRevision": 1 }`，禁止自报 owner/project/workspace/status/file。成功经原统一 envelope 返回 `{ id, enterpriseId, revision, status: "archived" }`。revision 是删除前锁定版本，删除不追加内容版本。跨 origin 拒绝，版本过期409，已归档/不可访问404，权限/会话按原 owner 401/403；重复 DELETE 不声称幂等成功，刷新列表核对。

- 已提供原三 Guard、`ITRADE_ENTRY_AUDIT={ kind:"trade-document", action:"operate", event:"trade-document.delete" }` 元数据，原 Gate 的 recordId、project/enterprise/synthetic 与本人/分派可见性检查。
- root 在 `business-access.service.ts` 的 **trade-document childEvents** 登记 `delete: "operate"`，不要加入所有 kind 共用 events；保持删除权限复用企业 operate。
- root 的 `auditData` 将 `.delete` 记录为 DELETE；`auditEntryRejection` 对本事件读取 `params.id`，保证入口 Guard 失败也记录正确原 record。审计失败必须整笔回滚 archive。
- root 在 `_host/trade-documents-api.ts` 增加 `delete: (id,input) => call(() => clientApi(path+"/"+encodeURIComponent(id), { method:"DELETE", body:JSON.stringify(input) }))`。可选端口缺失时按钮禁用。
- Controller 已在原模块注册，不需新模块、新路由 owner、新 Guard、新存储或删除文件接口。

## additive 迁移精确要求

实际生效来源是 `20261201072500_ai_itrade_trade_pdf_project_scope/migration.sql` 的 `public.ai_itrade_trade_pdf_import_guard()`；历史 `20261201070000` 与候选 `schema-proposal.sql / project-scope-fix.sql` 不回写。

root 在新迁移中 `CREATE OR REPLACE FUNCTION` 保留该函数所有 project/enterprise/workspace/member/file/version、5 MiB、active 状态与不可变 UPDATE/DELETE/TRUNCATE 保护，只将插入来源长度条件替换为：

```sql
AND length(btrim(v.draft->>'text')) > 0
AND octet_length(v.draft->>'text') <= 180000
AND char_length(v.draft->>'text') + (
  SELECT count(*) FROM regexp_split_to_table(v.draft->>'text', '') AS units(symbol)
  WHERE ascii(symbol) > 65535
) <= 60000
```

PostgreSQL char_length 数 Unicode codepoint，补充非 BMP codepoint 计数才能等价 UTF-16；不能仅把6000换成60000。SQL 片段未在本工作区执行，root 须验证 UTF8 数据库与中/astral边界。无需 Prisma 新字段或删除迁移，不更新既有 immutable rows，不级联删除任何版本、报告或文件。

## 验证与失败记录

- `pnpm install --frozen-lockfile --ignore-scripts`；本地5基础包 build、Prisma generate 完成，非全量生产 build。已按 `apps/web/AGENTS.md` 读取锁定 Next 16.4.5 捆绑 Server/Client 与 CSS 文档。
- API 六目标文件：`trade-pdf-import/trade-pdf-import.test.ts`、`trade-documents/trade-documents.test.ts`、`trade-recognition/trade-recognition.test.ts`、`trade-analysis/trade-analysis.test.ts`、`model-execution/{trade-model,trade-analysis-model}.test.ts`。从 apps/api 执行 `node --test -r ts-node/register <以上六文件>`，76 PASS、0 skip。长中文提取后的保存端口/来源读回使用明确 SQL/owner double；真实 PDF parser 仅验证旧合成样本及损坏/加密/扫描/超页/较低字节拒绝。
- Web `node --test` 四目标 `trade-pdf-import/contract.test.mjs`、`trade-workbench/{trade-documents,trade-workbench}.test.mjs`、`trade-workbench/trade-analysis/analysis.test.mjs`：62 PASS、0 skip。
- `pnpm --filter @aij/api typecheck`（含 test tsconfig）与 `pnpm --filter @aij/web typecheck` PASS；对本卡 API 目录、两个固定 model 文件/测试与 Web PDF/workbench 目录的 eslint `--max-warnings=0` PASS；`git diff --check` PASS。
- PDF 真实 React/Orca 浏览器组件测试13 PASS，1440/390、原页码、身份切换、403、409、取消/同key重试、原记录入口、键盘通过。证据 `.artifacts/trade-pdf-import/preview-MSWuX4/results.json` 与两 PNG，已检查截图。
- 原工作流真实 React/Orca 组件测试12 PASS（9场景+2布局+父项），包括删除确认打开0请求、取消0请求、确认恰1次带expectedRevision、当前选择清空；原文/识别/分析/报告、CAS和脏输入跨步骤保持。证据 `/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/itrade-b22-workflow-KfjIYV/results.json` 与截图。仅组件 synthetic/doubles，无真实客户/HTTP/DB；临时浏览器标签已关闭。
- 初轮 API typecheck 与 PDF测试因缺少本地底座 dist 失败，补齐本工作区产物后通过；旧6000断言共4 API/1 Web失败，随合同更新后通过。新增删除 SQL断言因测试 helper 未展开嵌套 Sql 失败，改为显式 Prisma.sql 执行后通过。新增 compileAgent 测试初次 snapshot测试类型转换失败，修正为明确 test double转换后通过。
- PDF浏览器初次3失败（旧“已提取，待核对”文案断言、对隐藏历史页签按钮做键盘定位、父项），修正定位与文案后13 PASS。原工作流浏览器初次6失败（旧“保存人工复核”按钮、旧details库定位、已固定来源入口断言、父项），更新到实际页签/保存流程并加入删除场景后12 PASS。失败未冒充产品通过。

## 总控验收与停止交接

root 按上表接线后，在自有隔离测试库仅创建合成文字 PDF/贸易记录：60000中文字符整份导入/保存/来源读回，60001拒绝；混合 astral/重复引文跨页定位，旧6000来源/历史/报告兼容；识别/分析只使用合成 driver，验证上下文不足拒绝且0付费调用。删除至少覆盖本人/分派/企业管理员、跨企业/本人无分派/会话撤销拒绝、409并发更新、审计回滚、删除后列表与PDF来源不可再选、原版本/报告/FileAsset/checksum保持、同字节新key重新上传导入。

本候选未启动产品访问地址；组件预览不是产品上线。root 正式注册、迁移/HTTP/UI、candidate接收和 OWNER_CHECK_PENDING 由总控处理。候选按原名本地提交后 STOP 写入，交回准确 SHA；不 push/deploy，不继续其他任务。

## 总控正式接收

候选 `86ed30bde39e60e761baaf983298472306da7ff8` 明确 STOP 且 clean 后精确接收。总控补齐本卡依赖的共享 parser 专用入口、调用、512kb贸易JSON入口、Gate固定delete事件/DELETE审计/params.id以及host DELETE。删除的事务末尾只对该原事件复检 archived父记录，入口和其他操作始终active；权限、会话、企业和审计仍在原Gate复检。新增原文件不变的 additive迁移 `20261205010000_ai_itrade_trade_pdf_text_limits`，经既有容器/卷/连接/用户目标保护部署在 127.0.0.1:55440/ai_itrade_test，69个迁移账本校验通过，没有执行生产迁移。可信固定Agent策略与最后runtime装配由根集成负责。

`pnpm run verify:task -- IT-056-C` PASS，报告 `.artifacts/verification/IT-056-C/run-KGaxVA/report.json`。真实HTTP 23次通过：60000个中文字符/180000字节的实际PDF.js提取、保存、源版本读回及重复请求；超过360KB的JSON转义更新；60001拒绝；跨页astral原文位置；删除401/403/版本409/审计503回滚；归档后来源不可选，原文件checksum/版本/mapping保持；相同文件新key重新导入成功。归档记录的普通文档入口沿原Gate返回403，原PDF来源404，未为凑404放宽父记录访问。另以原隔离SQL只读验证30000/30001个astral字符分别计60000/60002个UTF16单位，保持上限语义。

本批所有文件和记录均新建合成数据，无读取/删除真实客户上传内容，无新付费模型调用。原模型context/预算准入未放宽，正文保存容量不代表当前模型必定能一次处理。实际2页合成PDF在新页面上传并提取，桌面和手机布局均逐张查看。首次HTTP工具用中文关联ID被原helper本地拒绝，未发送上传；修正后主流程通过，末尾误将清理记录当函数导致进程exit1，原精确清理此前已成功。修正工具后只读核对零遗留故障对象及归档/新导入状态，exit0通过，没有重放创建/删除。失败证据保留，未以主流程PASS隐藏清理错误。正式组合依赖 `task_b36700174c17` 与最终head，状态 CODE_VERIFIED / OWNER_CHECK_PENDING。
