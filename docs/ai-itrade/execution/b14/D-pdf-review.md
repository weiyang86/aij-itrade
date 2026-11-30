# IT-B14-D 共享问答PDF与贸易协作契约验收工具：PDF 接续与只读复核

状态：**TARGET_VERIFIED_CANDIDATE / STOP**。这是原 D 片段的 PDF 工具补齐和只读复核，不是新增业务片段、真实 DB/HTTP 验收或负责人接收；B13 OWNER_CHECK_PENDING 保留。root 后续修复和正式 verify:task 独占串行进行。

## 边界与来源

- Run `run_ea85fb033593`；Task `task_3c9de8bab8a2`；Dispatch `ctx_ea00af8397e4`；terminal `term_d6ae7f0c5f817452388ea21a69fd4cc8`。原注册 Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B14-CONTRACT-TOOLS`、分支 `weiyang86/ITRADE-B14-CONTRACT-TOOLS`，起点干净 `c92723c2d39f50c2eaa49a9678bb71877583bb54`。唯一 Writer，没有子 Agent。
- **只新增** `scripts/ai-itrade/b14-tools/pdf-binding.mjs` 和本文；未改原 contracts/http/registry、实现目录、共享依赖、schema/env/DB/dev。原正式名称用于本次精确本地候选提交，不 push；完整候选 SHA 以 worker_done / HEAD 回读为准。
- root 定向源码 `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade`；B `e2c2691` 已接收 `e84cf743676f1860c583c938839aaa09efc41c31`，解析器 P2 修复 `ac7fe1a` 已接收 `c701a68a27665e6b17bbea74351da7635be82f6e`。复核读取时 root HEAD 为 c701a68；桥接是 root 正在装配的工作文件，以下 SHA256 才是准确读取快照，不将其称为该 HEAD 已提交/已验证实现。
- 本树已有独立依赖提供 ts-node 编译器；显式 `--root` 加载 root 实际源码及其正常依赖解析，未建立 node_modules 链接、复制依赖、修改或安装 root 依赖。测试子进程仅白名单 PATH/HOME/TMP/语言/时区，未读取私有配置或凭据；原 parser 自身仍使用空 env 子进程。未启动 root 应用、DB/HTTP/模型或浏览器。

## 实际 PDF 绑定与目标结果

```sh
node scripts/ai-itrade/b14-tools/pdf-binding.mjs --root /Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade
node scripts/ai-itrade/b14-tools/contracts.mjs --root /Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade --pdf-binding scripts/ai-itrade/b14-tools/pdf-binding.mjs
pnpm exec eslint scripts/ai-itrade/b14-tools/pdf-binding.mjs --max-warnings=0
```

实际结果：**现有总入口 trade/shared/errors/pdf 全部 PASS，退出 0**；统一保持 `PORT_CONTRACT_ONLY, realHttp:false, database:false, modelRequests:0`。局部 lint PASS / 0 warning；纯 import 检查 PASS，不加载源、不发请求、不启动子进程。binding 显式运行时才进入隔离测试进程，避免原 contracts 多个 TS loader 污染 SDK ESM 分类，也不把 fetch 端口替换泄漏给调用方；SDK 相对 `.js`→实际 `.ts` 源码解析只在加载期间生效，随后恢复，没有复制 SDK 实现或重建错误 schema。

| 验证 | 实际执行与断言 |
| --- | --- |
| 原 producer | 原 `pdfKnowledgeContractSamples()`：实际 Controller/DTO/Service + PDFKit 字节 + 固定 PDF.js；仅 owner 端口替身。精确两页正文、版本和 DTO 拒绝状态，不手写成功响应 |
| parser 7 目标 | 原 `pdf-parser.test.ts` 按准确名称选择：合同/提单/发票；首尾/内部空页归一；CMap 中文/非 BMP UTF16；50000/64KiB 硬限；损坏/两种加密/无字；5MB/21 页/原 owner 更低限；真实子进程 10 秒虚拟计时后 kill、**close 确认**才释放席位。断言 TAP 恰有 7 个真实通过且记录名称，零匹配不能 PASS |
| 原 client | 实际 `createPdfKnowledgeApi` + `createPdfController` + model：非空/空/分页、精确 POST 白名单、详情/JSON source/页码回切；11 个从实际样本最小破坏的负样本；旧成功/旧 403 fence、迟到上传 disposed 丢弃 |
| 错误原因 | 12 类实际 PdfRejection/HttpException→原 ITradeExceptionFilter 的安全响应及 CID/header→**实际 SDK 源码 createClientApi**→实际 PDF adapter/model。有界 fetch 端口替身，没有网络；验证 PDF_* 原因码保存与准确提示，未把自行抛带 code 对象当整链证明 |
| 兼容 download 字段 | 原 BusinessFiles 跨 uploader/项目拒绝、原 ClientFilesController owner 拒绝/审计先于 bytes 两个目标；实际 SDK 二进制 reader 和原 SideEffectFence 接收/旧 bytes 拒绝。仅原文件 owner 的端口合同，不是实际文件访问或 HTTP 下载 |

**PDF 模块没有独立下载动作。** source 是原文 JSON 查看，binding 不增加 PDF `/download` 路由、假 PDF 下载或锚点。现有 contracts 的 `checks.download` 是兼容字段，其 true 由上述原 files owner 两个实际目标和 SDK/fence 断言计算，并在结果 `download.semantics` 与 limitations 明确解释；不表示 PDF source 被下载。其他检查同样来自具名实际目标/消费者断言，未用 true 常量替代解析。

编译产物测试会在 root node_modules 写临时目录，故本片明确**不选择**该 target；未重复 B 已有 compiled-adapter 证据。首次总入口发现多个 TS loader 将 SDK 源码重新当 ESM 拒绝，已将绑定置于隔离测试进程；修复后准确总入口通过，未改公共脚本。

绑定输出记录每个实际源的 SHA256。此次关键源：parser `00361a251b62c90a7258218be21052457d448d968c0ceef0ee519945e689140e`，样本 `2dadfd4dbe461de9642a37b62f4e76ab57e78c509b070797bc03888d44319fab`，SDK `b3ebf41048ab564d543c60823aee700a96508e8d46a83f726f0196e8114c592e`；完整消费者/filter/测试源码 hash 由每次运行实时返回。

## 只读复核发现：P2，原文件删除可使列表分页响应自相矛盾

快照文件 `apps/api/src/plugins/ai-itrade/pdf-knowledge-owner.bridge.ts` SHA256 **`6057ff0f049c9e99636cbc7a32ea2446116278833e978ef09d22d028fe6f2247`**。

- **位置**：该桥接 `list()` 第 **125–134 行**，count（130）与 rows（131–132）是两个独立语句。原 Gate 使用 `ReadCommitted`（`business-access/business-access.service.ts:182`）；eligible 中 FileAsset 仅 EXISTS 普通读，没有行锁。
- **触发**：本人有 1 条有效 PDF 导入；会话 A 的 count 得到 1；同一成员另一真实会话 B 通过原 `/client/files/:id` DELETE，在 rows 查询前使该文件 `status='deleting'` 或 `deleted`（`files/client-files.service.ts:135–156`）。原个人文件删除不获取业务 workspace advisory 锁；换一个会话也不会被 A 所持的同一个 session 行锁串行化。第二个 SQL 因 `f.status='active'` 已不成立而返回空集合。
- **结果**：桥接直接返回 HTTP 成功数据 `{page:1,pageSize:20,total:1,items:[]}`，没有行进入 wire() 再核验。实际客户端 `pdf-knowledge/model.ts:34` 要求 items 数等于 `min(pageSize,total-offset)`，因此抛 `PDF_CONTRACT_INVALID`，一条文件删除与刷新并发就可使真实历史页显示响应校验失败。这是分页一致性/可用性问题，未发现正文越权。
- **只读复现证据**：以实际 `ITradePdfKnowledgeOwner.list()`、原客户端 `validatePage()`，注入只读 tx 端口，第一条 SQL 返回 `[{total:1}]`、第二条返回 `[]`，实际返回上述矛盾数据且真实 validator 拒绝。输出 `READ_ONLY_PORT_REPRODUCTION, queries:2, actualClientRejects:true, realDatabase:false`。这是对代码路径及合法 READ COMMITTED 交错的复现，**没有运行真实 PG 并发或 HTTP**。
- **建议 root 最小修复**：沿已用过的单语句 count+page 快照组合，保留 wire 的当前资格二次核验；或以相同顺序锁定原文件资格直至分页和原文投影完成。补两个真实会话下删除/失效与列表交错的目标，不能靠放松客户端分页断言或隐藏错误修复。本片只报告，不改 root。

## 其余核对、已修复点与限制

- 同事务文件审计已看到总控消息 `msg_4a845ed2f615` 对应修复：桥接 **39–45 行**是 `new FileAccessAuditService(s.tx).execute(...)`，复用原实现和 Gate tx，不再在单连接池事务内另取全局 Prisma 连接。原审计源码 SHA256 `096780181688652820460052eae685cd6eaa8506d0f5090c11e5f82dc0660640`；没有本片改动。失败文件审计随业务 tx 回滚，原 Gate 事务外失败审计保留拒绝证据；真实连接池修复由 root 实测，不据静态源码代签。
- 资格：bridge 26–43、64–80 每次原 Gate/claims、真实本人 FileAsset、字节校验、原知识 author/workspace/application/准确不可变版本重新读取。`business-files.ts:15–21` 原 personal scope + uploader AND；原 `FileContentService.read:17–37` 实际 bytes 长度/SHA256；不借作者身份。相关 hash：BusinessFiles `f7e50b622f205e80e6dbbeb1462e0b1e364cacd60de8f0dfd7f18244aeb26b99`，FileContent `17eaed8c111fef19f54c8b06359918cd69ea96c27bc0720b52d47cc0733393ae`。
- 幂等/事务：bridge 85–119 按原 project/enterprise/workspace/member/key advisory 锁和指纹重读；prepare 结束 Gate 后解析，commit 再核同范围与当前原文件 SHA/类型/大小；原知识 importExtractedFile、metadata insert、原审计同 tx，metadata 不存正文。原知识 owner SHA256 `2095d1eb64f808d454bdb68bfd5ce825a49cc6783b1ce0218657b03ad10e7bf8`。本范围未发现第二个可确认的持久化/幂等越权缺陷。
- 原文页码：bridge 47–57、67–75 在原不可变版本正文上核 parserVersion、UTF16/字节/页数上限、单调范围及首尾覆盖，原 `sourceChecksum/sourceFilename` 必须对上当前本人文件；私有新草稿不替换该原版本正文。真实 DB 存储往返、损坏/停用/移动 FileAsset、原文档失效/成员撤权均仍由 root 验收，端口样本没有证明这些真实通过。
- 当前 list eligible（128–129）未包含 wire 的 FileAsset ownerType/ownerId/workspace/plugin 条件：若原文件被移转而仍保留 uploader，wire 会令整页拒绝，不会泄漏；本片不将这种 fail-closed 行为另报越权缺陷。root 如要求历史目录剔除所有失效资格，应与上述分页修复一并按真实原 scope 对齐，而非放宽 wire。
- 未运行正式 verify:task、DB、真实 HTTP/模型、原生页面、压力/RSS/外部资源攻击或生产环境；没有将进程隔离称为 OS RSS/网络沙箱。本片目标与 lint 通过只是工具候选，root 后续实际验收和负责人接收保持原边界。

交接：只暂存本次两个新增文件，候选标题逐字 `IT-B14-D 共享问答PDF与贸易协作契约验收工具`。候选提交后明确 **Writer STOP**；root 接收后以其真实集成 Task ID 作为下游依赖，不自动 push/改队列/续跑。

## Root接收补充（不改写复核时的结论）

候选38c5037→a44d352，明确STOP后接收。正式IT-004-O/run-DMCv59 PASS：实际三模块producer→client、filter→SDK安全原因及工具自测/定向lint。PDF绑定现已可由README命令显式运行；默认缺绑定仍NOT_RUN，不隐藏失败。原独立63项HTTP计划未按同一执行器整体运行，保持HTTP_PLAN_ONLY/NOT_RUN；root分别执行真实共享/贸易/安全/PDF的聚焦矩阵，不能将工具计划数量计成通过数量。

上述P2由root改为同一MATERIALIZED SQL count/items，并补原文件资格谓词；端口目标和12请求实际分页/原文件删除并发均PASS，严格client validator未改。原文档保存、三PDF解析/检索、17请求生命周期拒绝、真实UI上传及损坏原因、一次原模型来源问答分别记录在B-integration.md与忽略运行证据，不冒充本Worker执行。该工具卡不算第四个业务模块。
