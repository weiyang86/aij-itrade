# IT-B15-A 行业主题样例资料导入与版本溯源 — A 候选交接

状态：**P2 修复候选目标校验通过，STOP**。本记录不代表正式 `verify:task`、CODE_VERIFIED、负责人接收或产品发布；B14 `task_e54a24dea695` CODE_VERIFIED、负责人待接收保持不变。下文保留原 A 候选来源与通过证据；当前接线以 C2 `/client/plugins/...` 与文末 P2 修复记录为准。

- Linear：865-241；父 131 仅相关范围，完整前置未删。
- Run：`run_ea85fb033593`；Task：`task_8da26dc74871`；Dispatch：`ctx_fea6036052f6`。
- Writer：A 唯一 Writer；无 helper/subagent。
- 注册 Worktree：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B15-INDUSTRY-CATALOG`。
- 分支：`weiyang86/ITRADE-B15-INDUSTRY-CATALOG`；起点：`d85b6171f76ca3fe2c6b8536acea3ac362a34a3a`；初始 clean，未回退 `origin/dev`。
- 输入合同：只读主仓 `docs/ai-itrade/execution/b15/CONTRACT.md` C1；候选 SHA 以最终 Orca worker_done 的实际提交 SHA 为准。

## 实际差异与来源

仅新增两个独立目录与本记录：

- `apps/api/src/plugins/ai-itrade/industry-catalog/`：types、严格原始输入 DTO、typed ports、Service、Controller、仅元数据 SQL repository、`schema-proposal.sql`、局部 strict 配置、测试与事务 test double。
- `apps/web/app/ai-itrade/_components/industry-catalog/`：受控 Panel/View、SDK、响应 validator、内存状态 controller、局部样式、strict 配置与目标测试。

从起点原实现定向复用：`enterprise-knowledge/{owner.port.ts,types.ts,enterprise-knowledge.service.ts}` 的 Gate/context/own 合同与运行方式，`enterprise-knowledge-owner.bridge.ts` 的原知识转发，`aij-ai/knowledge-application` 的原 create/read/documentVersion/query/source 真值，以及 `business-access` 原事件。Controller 沿用原私有入口 Guard、异常 filter、origin、entry audit 与 cache headers；UI 复用现有 business-overview 容器样式、`@aij/ui` PageHeading、Ant Design 与宿主 SideEffectFence，无新 Shell/身份/权限 owner。

未修改原 owner、CSV parser、Gate、schema、迁移、公共 page/module/route/menu、manifest、锁文件、registry、环境或正式队列；未读 `.env`、复制凭据、执行 DB 写入、真实账号 HTTP 或模型。独立执行 frozen 安装，未共享其他 Worktree 的 node_modules；本地 Prisma client 生成输出提示 config 跳过环境加载，仅生成客户端，无连接/迁移。

Git 每次读取会输出既存 `._pack-*.idx non-monotonic index` 警告；HEAD/status 正常返回，未修理或删除共享 Git 对象。

## Root 接线合同

从 API `industry-catalog/index.ts` 导出 Controller、Service、SqlIndustryCatalogRepository 与三个 token。保持原统一 response envelope、全局 `/api` 前缀；不要另包一层 data。

```ts
ITRADE_KNOWLEDGE_ACCESS                 // 原 ITradeBusinessAccessService
ITRADE_INDUSTRY_CATALOG_OWNER           // 原 ITradeKnowledgeOwnerBridge
ITRADE_INDUSTRY_CATALOG_PARSER           // { parseRows: parseKnowledgeCsvRows }
ITRADE_INDUSTRY_CATALOG_REPOSITORY       // new SqlIndustryCatalogRepository()
```

准确签名见 `ports.ts`。Owner 为原 `list/create/read/documentVersion/query/source/assertQueryAccess/selectedSourceMetadata` 加 `findByChecksum(context, checksum): Promise<{documentId, revision} | null>`。所有方法使用同一 `context.tx`、原 manage/query 权限、原会话与生命周期、own/当前企业/Workspace；findByChecksum 只查 active 的原资料真实 UTF-8 SHA-256 与准确 revision，包括其他原入口已创建的本人资料。A 不直接查询原知识表、不重存正文。

Parser `parseRows(string)` 返回 `{headers: readonly string[], rows: readonly (readonly string[])[]}`。只由 root 从原唯一 scanner 抽取，原字节/列/单元格/生成内容更低限制优先；A 仅校验三列顺序和 1–10 数据行，未实现 CSV scanner 或反解析旧 Row N 文本。Root Orca 回信 `msg_f6447f124508` 报告原 `parseKnowledgeCsvRows`、findByChecksum/bridge 转发及其 30 项目标/lint 已通过；此为 root 报告，未计入 A 本地门禁。

Root 审查并迁移 SQL 建议后注册 providers/Controller。Repository 不创建连接或嵌套事务，仅用 Gate 提供的 tx；同 scope actor advisory lock 串行化导入，scope+key 唯一约束兜底，原版本 FK 阻止悬空引用。SQL 尚未在数据库执行。

Web 导出 `IndustryCatalogPanel`、`createIndustryCatalogApi`、`createIndustryCatalogController`。宿主预期 `/ai-itrade/industry-catalog`；用原 SDK 与当前 SideEffectFence 创建 API，传入当前已授权 enterprise、opaque sessionKey、原 view/operate/manage/query，以及验收后才置 `enabled: true`（默认关闭）。sessionKey 必须随登录身份/角色/作用域变化；入口由后端授权结果装配。A 未新增公共 page/menu，也未启动页面或服务；当前不存在由本候选实际运行的访问地址。

## 业务行为、数据与审计影响

当前 C2 API 基址 `/api/client/plugins/ai-itrade/industry-catalog`（SDK 路径不重复全局 `/api`）：

| 路径 | 原企业 Gate 事件 / 原知识权限 | 结果 |
| --- | --- | --- |
| GET directory | list/view + manage | 三个合成行业、三主题与上限 |
| POST batches | import/operate + manage | CSV/文本批次与逐行结果 |
| GET batches | list/view + manage | `{items,total,page,pageSize:20}`，行业/主题筛选 |
| GET batches/:id | read/view + manage | 本人批次详情 |
| GET sources/:rowId | version-read/view + manage | 当前权限下准确历史版本正文 |
| POST query | query/view + query | 原词项检索映射到 checksum 与原 owner 当前准确 revision 均一致的目录来源 |

文本为单文档；CSV 固定 documentCode/title/content，最多 50KiB/10 行，原 scanner 更低上限优先。输入只视为数据。归一化为 trim/NFC/CRLF→LF 后交给原 create；摘要绑定原始输入与选择，相同 key/相同输入返回同一批次，改变任一输入字节或选择返回 409。内容去重以实际保存文本 SHA-256 为准；原非规范化历史正文仍保持原字节真值，不做模糊去重或自动改写。

逐行 `imported/duplicate/invalid`；批次 `succeeded/partial_failed/failed/all_duplicate`。invalid 只用于字段校验；原 DB/owner/audit 故障直接抛出并由原 Gate tx 回滚所有文档、版本、批次/行、审计，不把基础设施故障伪装成部分成功。相同内容在不同批次可引用同一原版本，不能通过修改标题或编号覆盖旧版。

目录表仅 scope、行业主题、原版本指针、checksum、摘要、行序、状态/错误码、幂等与时间，无正文/标题/文件字节。批次审计写入原 AuditLog、CID 与摘要/数量，原知识 create/version 审计仍由原 owner。只读列表/详情前后重验原 manage；检索前后重验 query；source 重读当前 active 原资料和准确不可变版本并验证 revision/checksum，删除/停用拒绝。原资料后续修订后仍可按当前权限读取历史版本；词项检索只定位当前仍一致的版本，历史批次继续保留。

UI 复用冻结风格并补单列 390 CSS；包括合成标识、输入/绑定重试、筛选分页、逐行结果、准确原文/摘要、空/加载/错误/只读。身份键变化 remount，失焦/隐藏/卸载清空私有资料与草稿并中止请求，迟到响应不入状态；无 localStorage/新身份或共享扩权。

## 本地验证

以下命令退出 0：

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm --filter @aij/api exec prisma generate --schema prisma/schema.prisma
pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/industry-catalog/industry-catalog.test.ts
node --test apps/web/app/ai-itrade/_components/industry-catalog/industry-catalog.test.mjs
pnpm --filter @aij/api exec tsc -p src/plugins/ai-itrade/industry-catalog/tsconfig.json --noEmit
pnpm --filter @aij/web exec tsc -p app/ai-itrade/_components/industry-catalog/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/plugins/ai-itrade/industry-catalog apps/web/app/ai-itrade/_components/industry-catalog --max-warnings=0
git diff --cached --check
```

API 9/9，Web 9/9。覆盖原始输入/字节/Unicode/跨格式/越权字段、Gate 事件、same-key replay/409、归一化/重复/invalid、parser 故障、owner/元数据审计故障传播与事务 test double 回滚、准确旧版/停用/删除/checksum、空/非空/分页、非空原检索映射。Web 直接消费 API 真实 DTO→Service→serializer 的 JSON（owner/repository 为显式测试替身），验证 directory/list/detail/source/search producer→consumer 合同；同时覆盖重试绑定、筛选/分页/pending、权限拒绝清空、迟到响应、SDK fence、默认关闭、只读、SSR 文本转义。

中间发现并修复：lint 的 control-regex 写法；页码字符串 10000 边界；SQL CHECK 对 NULL 的三值逻辑漏洞；显式 source revision 校验；列表 serializer 白名单；一次测试替身 rollback 后引用旧 Map 对象的断言错误。最终均复跑相关目标通过，未掩盖失败。

Next 安装包未包含 AGENTS 提示的 `next/dist/docs`，无法读取该本地指南；本片仅既有 use-client/React/Ant 组件，无 Next 路由新 API。未运行重型 build/全量历史套件。SSR 不生成 Modal portal；未做真实 SQL/并发/FK、原 Gate/账号/权限、HTTP envelope 或 1440/390 原生浏览器验收，也未运行正式 `verify:task`；这些由 root 接线后完成，不把 test double 当真实产品闭环。

## Root 正式成功/拒绝矩阵与人工验收

1. 在已核验隔离测试库审查/迁移 schema；原 owner/parser/Guard/envelope 接线、最小授权入口装配；固定正式任务依赖为 root 集成 Task，不能引用本候选为 CODE_VERIFIED。
2. 两个企业、不同本人账号：文本/含 BOM、引号、CRLF、嵌入换行 CSV 成功；跨企业/跨作者 source 与 batch 404/403；无企业 view/operate、无原 manage/query 分别 403；匿名/旧 session/跨产品 token 401；未就绪能力 503。
3. 错列/列数/非法引号/UTF-8/超字节/11 行 400；字段非法行 invalid；同键同输入同 batch/row ID，换输入或选择 409；同内容跨行/批次/原入口 duplicate、原 revision 不增；并发同键同输入仅一个 batch，不同输入一个冲突；并发不同键同内容仅一次原 create。
4. 注入原 create/version、DB、原审计及批次审计错误，确认所有 owner 数据/目录元数据/审计同 tx 回滚；不是部分成功。重查真实 counts 与分页/过滤条件一致，空页 total 不丢失；SQL 唯一/FK 生效。
5. 修改原正文后旧批次仍定位旧 revision/checksum；原来源停用/删除/成员移除/撤权后读取拒绝。检索仅返回原 query owner 授权、checksum 一致来源；核对文内位置与准确版本正文。不存在 OCR/向量/模型/新 FileAsset 上传下载。
6. 原宿主在 1440/390 查看空/加载/错误、只读、合成行业/主题选择、文本与 CSV 输入、逐行结果、筛选和第 2 页、原版本 Modal；刷新、重新登录后从服务端读取已保存批次。切企业/账号/角色/失焦后不展示旧正文，迟到成功/拒绝不能污染新身份。

本 Writer 完成候选本地提交后**停止写入（STOP）**，不 push、不改 dev/正式队列、不继续下一卡。Root 精确接收、正式 verify:task/DB/HTTP/页面自查后决定集成；负责人接收状态仍由负责人控制。

## P2 必要修复片段（B15 第 7 预留片段）

- Task `task_e785cc1713e1` / Dispatch `ctx_cdf618e46bef`；基线与提交 parent 为原 A 已 STOP 候选 `9421be05d2e53d8c9e4821aa6345ff88ce669ef5`，初始 clean，原注册 Worktree/唯一 Writer 接续；没有切回 origin/dev。
- 复核来源：独立只读 `task_2c2a34615fdf` / `ctx_e8d725106b09`。旧 query 只按正文 checksum 找目录引用，却把当前 citation.title 与旧 row.revision 组合；只改标题得到 v2 时，旧命中会显示 v2 标题 + v1 revision，打开 source 则是正确 v1 旧标题。
- 实际修复仅 8 个文件：API `ports.ts`、`industry-catalog.service.ts`、`repository.ts`、`industry-catalog.controller.ts`、`test-fixture.ts`、`industry-catalog.test.ts`，Web `api.ts`、`industry-catalog.test.mjs`，另更新本交接记录（共 9 个文件）。无 root/shared/schema/环境/数据库变更。
- typed Owner Pick 增加已有 `selectedSourceMetadata(context,id,revision)`；原 owner 源码约 234–240 行与原 bridge 已核对，方法使用原 knowledgeQuery/own/current active source 和同 tx，返回真实 documentId/revision/title/updatedAt，无新增授权实现。
- 每个同 checksum 的目录引用必须经该原方法核验当前准确 revision，命中 title/revision 使用原方法结果。只将 `ConflictException` 且 message 精确为 `SOURCE_CHANGED` 视为旧引用不匹配；权限、DB、审计、其他 409，以及普通 Error 同名消息均原样抛出，原 Gate 事务可整体回滚。
- Repository 每个 revision 保留一个引用，不再先按时间 `LIMIT 1`；旧行时间较晚或同毫秒排序不能遮蔽已关联的当前 v2。最终只有原 owner 确认的当前版本进入检索。原批次与 source 的不可变 v1 读取保持准确。
- Controller、SDK 与批次 AuditLog path 一并改为 C2 `/client/plugins/ai-itrade/industry-catalog`，匹配原 Cookie 路径；未扩 Cookie、未加入 Token 存储。SDK 目标断言所有请求均带该前缀。

先补回归目标，在修复 query 前真实复现 11 项中原 9 项通过、新 2 项失败：v2 标题 + v1 revision 仍被输出，以及 current-version admission 未调用导致错误没有传播。编写目标中一次 readonly 测试数据赋值编译错误已改为替换 Map 值，未修改产品可变性。修复后再次执行本记录原目标命令：API **11/11**、Web **10/10**、API/Web 局部 strict、两目录定向 lint 均退出 0；diff check 通过。

新增目标覆盖仅改标题且正文不变：旧引用检索为空、source 仍返回 v1 原标题；同正文重新关联原当前 v2 后，检索与 source 的 title/revision 一致；较晚 v1 批次不遮蔽 v2；权限/审计/DB/无关冲突不被当作空结果。Web validator 消费这些实际 Service 序列化 JSON，包含旧版与 v2 完整 producer→consumer 合同。

本片没有执行 DB、模型、真实 HTTP 或原生浏览器；上述 repository SQL 的真实执行、Cookie/HTTP 路径与权限拒绝由 root 在其已保留接线中正式验证。Root 应补验“标题单改 v2、正文相同、旧 v1 引用排除、新 v2 引用一致”及 SQL DISTINCT/排序的真实快照；除此不续下一卡。新候选按正式原名本地提交，实际 SHA 见本次 worker_done；Writer **STOP**。
