# 贸易PDF提取与源版本服务

IT-B17-A / Linear865-254；候选交付，非真实集成 Done，负责人接收仍待定。

- Worktree：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B17-TRADE-PDF`；分支 `weiyang86/ITRADE-B17-TRADE-PDF`。
- 起始本地 dev SHA：`ff0360e6624081508352d0d44870e4f47defe025`，开写前工作区干净；没有采用 origin/dev，没有切换分支。
- Run `run_ea85fb033593`；Task `task_60e9674d9eaa`；Dispatch `ctx_52b383893c72`；Writer `term_054ca010-3562-4c6b-969b-b0abd58e8bc2`。本 Worker 独立完成，无子代理。
- 读取 root `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/docs/ai-itrade/execution/b17/CONTRACT.md`；早期端口/DTO/真实样本已通过 `msg_73bc31d1daa7` 冻结交 root。原 writer 同事务创建能力按 root `msg_db9207efaf98` 接续，不在候选重复实现。

## 实际差异及来源

只新增 `apps/api/src/plugins/ai-itrade/trade-pdf-import/` 和本文。

| 文件 | 差异 |
| --- | --- |
| `types.ts` / `owner.port.ts` | 原 FileAsset/贸易版本的结构合同，唯一 root owner 注入，无默认或 Mock provider |
| `trade-pdf-import.dto.ts` | 原文档五类型和稳定 ID；严格白名单、校验和/幂等键、查询分页 |
| `trade-pdf-import.service.ts` | 预览、重新读原字节提取后提交、分页/摘要/准确源读取；校验原字节 SHA256、可信 scope、原文 SHA256、完整 UTF-16 页范围 |
| `serializer.ts` | 明确响应字段白名单；原识别 6000 字符且 6000 UTF-8 字节下限；拒绝损坏元数据，不截断 |
| `trade-pdf-import.controller.ts` / `index.ts` | 五个冻结端点及导出；复用原 Guard、Origin、ExceptionFilter、入口审计描述；无自行包装 JSON envelope |
| `schema-proposal.sql` | metadata-only SQL 提议，严格原 project/enterprise/record/version/file FK；不可更新/删除/清空的映射及插入时原归属核对；未执行 |
| `trade-pdf-import.test.ts` / `tsconfig.scoped.json` | 15 项目标测试与本模块 strict 编译入口 |
| `generate-contract-samples.ts` / `contract-samples.json` | 合成文字 PDF 经真实共享解析器、真实 DTO/序列化器和原全局 envelope/错误 filter 的可复现非空、空、摘要、详情和错误样本 |

原实现直接引用基线的 `../pdf-knowledge/pdf-parser.ts`、`types.ts`、`pdf-error.ts`。解析器仍是 `PdfKnowledgeParser` / `pdfjs-dist@6.5.438` 单一 owner；没有复制解析器、创建 Knowledge 文档或持久化提取正文。原贸易文档类型来自 `../trade-documents/types.ts`，原 `TradeRecognitionService.assertSource` 的两个 6000 上限按源码及 root `msg_b84138270762` 保留。原 Foundation 和其他产品未写入。

## root 装配所需精确合同

token `ITRADE_TRADE_PDF_OWNER`，实现 `TradePdfOwner`；注册 `TradePdfImportController`、`TradePdfImportService` 并注入现有 `PdfKnowledgeParser` 单例。不要另建 parser provider。路由经过原 `/api` 全局前缀后为 `/api/client/ai-itrade/trade-pdf-imports`，候选不改宿主路由/registry。

- `prepare(request,input)`：通过是否存在 `expectedChecksum` 区分 create 与 preview；分别原 operate/view 授权和独立文件资格，返回 `input/identity/file/bytes/limits`，结束事务后才解析。`limits` 传原文件更低限制；模块另取 5 MiB / 20 页 / 6000 UTF-16 字符 / 6000 UTF-8 字节更低值。预览解析后再次调用 prepare 重检当前权利及原字节，才返回文字。
- `commit(request,prepared,extraction)`：同一原 BusinessAccess 事务中重检活会话、成员、企业、文件状态/归属、重新核对原字节 SHA256；锁幂等范围 `[projectId,enterpriseId,workspaceId,memberId,key]`，fingerprint 绑定 file/checksum/documentType。相同重放返回原 record/sourceRevision，改变输入 409。晚到解析结果不能跨撤权保存。
- 原 `TradeDocumentsService.createInTransaction(scope,input)` 使用 `sourceMode:'file'`、原 `fileAssetId`、`draft:{documentType,text:extraction.content,fields:[]}`、`step:1`。原三张贸易记录写入、metadata、文件审计与业务审计必须在同一个 `scope.tx`；禁止调用会再开 Gate 的 create。审计失败必须回滚全部。
- 必须在该事务内读回**准确** `trade_document_version(record_id,source_revision).draft.text`，验证 `validateTradePdfExtraction` 与 `contentChecksum` 后才 commit。候选在返回时也验证，返回时发现错误不能替代事务内回滚。
- `list/read/source` 内部返回 `TradePdfStoredSource`，包含原准确版本正文与保存时 metadata `contentChecksum`，供 service 检查；外部列表/read 只保留 `TradePdfSummary`。每次历史/重放/列表都先执行当前原 BusinessAccess 和独立 FileAsset 资格；不能因有 record view 权就泄漏已失效文件的名称或正文。正文不得取当前 draft.text、metadata 字段或另存副本。
- root 注册原入口事件 `trade-document.pdf-preview`（view）、`pdf-import`（operate）、`pdf-list`、`pdf-read`、`pdf-source`（view）。完整前缀均为 `trade-document.`；保留原 Origin/客户端会话及拒绝审计装配。
- root 串行审查/装配 SQL，登记正式 `verify:task`、迁移与集成验证；本文不改正式队列、不移除父卡 blockedBy。

## 验证证据

本机 Node `v24.21.0`、pnpm `10.0.0`。独立 `pnpm install --frozen-lockfile --ignore-scripts`，未共享 node_modules/uploads。为原类型依赖运行 `node scripts/prisma-schema.mjs generate`（原脚本只编译，清除凭据，目标固定 127.0.0.1:1，不加载 env/不连接数据库）；只构建测试所需的小包 `pnpm --filter @aij/contracts build`，没有重型应用构建。

| 命令 | 结果 |
| --- | --- |
| `TS_NODE_PROJECT=apps/api/tsconfig.json node -r ts-node/register apps/api/src/plugins/ai-itrade/trade-pdf-import/generate-contract-samples.ts` | exit 0，真实生产代码生成冻结 wire 样本 |
| `TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/trade-pdf-import/trade-pdf-import.test.ts` | 15/15 PASS |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/trade-pdf-import/tsconfig.scoped.json` | strict exit 0 |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/trade-pdf-import --max-warnings=0` | exit 0 |
| `git diff --check` | PASS；提交前检查实际候选暂存差异 |

真实部分：PDFKit 合成的真实文字/加密/空白/21页/多字节 PDF，真实 PDF.js 子进程、6000 UTF-8 字节拒绝、原 PDF_BUSY；真实 Service、DTO、serializer、原 TransformInterceptor 和 ITradeExceptionFilter。页码样本内容为 `Synthetic trade contract B17\n\nInvoice amount USD 1250`，UTF-16 范围 `[0,28)`、`[30,53)`；另有 emoji 边界/空页/覆盖校验。

替身部分：`TradePdfOwner` 单元替身模拟原当前授权/文件资格、原版本读取、幂等存储、审计拒绝；错误 serializer 的 response transport 也是替身。测试证明消费合同与候选失败闭合，**不证明真实 BusinessAccess/文件资格/数据库原子性**。JSONB 页码对象顺序不影响比较有专门回归。测试还覆盖客户端 text/actor/project/page 注入、变化 checksum/type、准确历史版本、源 hash/ranges 损坏、解析完成前撤权和原所有错误码。

忽略证据目录 `.artifacts/b17-a/` 保存测试、strict、lint、最小依赖编译日志；继承 AppleDouble Git stderr 统一附加到 `git-stderr.log`，没有 reset/clean/stash。样本 PDF 为合成数据，原文件和客户正文没有复制到仓库。

## 影响、未运行与接收步骤

候选 API/服务已实现，但没有启动访问地址；未运行真实 HTTP/页面、原 DB 成功/拒绝与审计回滚、迁移 SQL、正式 `verify:task`、集成/全历史套件和重型 build（均为 root 边界或本次明确不运行）。没有模型请求、付费或业务网络调用，没有新权限、owner 替换、schema/迁移落地、manifest/锁文件、样式、环境、host/dev 或公共文件修改。SQL 仍待 root 的数据库校验；候选本地验证不是独立 Review，也不是 CODE_VERIFIED/负责人正式接收。

接收时 root 精确接收本目录/本文，接通上述唯一原 owner，验证真实上传文字 PDF → preview → create → 原 record/revision/file → 原识别 draft.text；再手动改正文并确认 source 仍取导入准确版本。用相同 key 确认原记录重放、改变 file/checksum/type 确认 409，撤回文件/成员/企业资格确认每个读和重放拒绝，解析期间撤权不落库，令原审计失败确认原贸易行与 metadata 全部回滚。B 应直接消费 `contract-samples.json` 的 `envelopes`/`errors`，而非另写 wire 示例。

Writer 在 worker_done 明确 STOP 后不再写入；下游依赖应引用 root 的真实集成 Task ID，不能引用本候选充当接收。

Root接收：Writer明确STOP/released，精确候选5b2f52e仅本目录/记录应用；正式IT-022-F/run-pIuXWO PASS（15目标/strict/lint）。根运行装配、DB/HTTP/native仍由M1/M执行，独立卡暂不Done；root本地提交按正式全名IT-B17-A 贸易PDF提取与源版本服务。
