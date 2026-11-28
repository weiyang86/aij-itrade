# IT-B6-C 企业贸易文档管理与人工复核持久化闭环

候选 Writer C；Linear 865-181；Run `run_ea85fb033593`，Task `task_a2eda9e3b63b`，Dispatch `ctx_57e9a7006fd5`。注册 worktree `ITRADE-B6-TRADE-DOCUMENTS`，基线 `e6917136fd272e1f0ce043a5efdb0509a291f923`。仅本目录与 Web `trade-workbench/` 为写入边界。无数据库执行、宿主路由/权限/registry/环境修改，不关闭 TRD02/145 或其父卡前置。

## 精确迁移建议（仅供 root 审查，C 未执行）

基线源码：`apps/api/prisma/schema.prisma` 的 `ITradeScopedRecord`、`ITradeRecordAssignment`、`FileAsset`、`MemberUser`；全部沿用原真值。以下新增两张业务内容表，不新增身份、文件 owner 或授权表。Root 在独立测试库核验目标后自行建立正式 migration/schema；C 的 raw SQL 不依赖新 Prisma delegate。

```sql
CREATE TABLE ai_itrade_trade_document (
  record_id TEXT PRIMARY KEY REFERENCES ai_itrade_scoped_record(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  file_asset_id TEXT NULL REFERENCES file_asset(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  source_mode TEXT NOT NULL CHECK (source_mode IN ('text', 'file')),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  draft JSONB NOT NULL CHECK (jsonb_typeof(draft) = 'object'),
  step INTEGER NOT NULL CHECK (step BETWEEN 1 AND 5),
  updated_by TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ai_itrade_trade_document_source_file_check CHECK (
    (source_mode = 'file' AND file_asset_id IS NOT NULL) OR
    (source_mode = 'text' AND file_asset_id IS NULL)
  )
);
CREATE TABLE ai_itrade_trade_document_version (
  record_id TEXT NOT NULL REFERENCES ai_itrade_trade_document(record_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  draft JSONB NOT NULL CHECK (jsonb_typeof(draft) = 'object'),
  step INTEGER NOT NULL CHECK (step BETWEEN 1 AND 5),
  actor_member_id TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (record_id, revision)
);
```

文件关联在创建后不可修改。所有写入只经本服务；PATCH 白名单不含 sourceMode/fileAssetId/owner/企业迁移。企业、项目、owner、synthetic 只取 gate scope，ScopedRecord UUID 在服务端生成；source key/ref 为 `trade-document:<UUID>` / `urn:ai-itrade:trade-document:<UUID>`。数据库不复制 FileAsset 对象键或归属。root adapter 必须把 scope ProjectProfile UUID 可信映射到现有 FileAsset 的 `ai-itrade` slug。

## 集成合同

Root 在既有 runtime module 登记 `TradeDocumentsController`、`TradeDocumentsService`，提供唯一 `ITRADE_BUSINESS_ACCESS` 与 `ITRADE_BUSINESS_FILES`（结构在 `types.ts`），保留原客户端 Guard、插件开关、私有缓存和 Filter。本 Controller 已引用原 Guard/Filter 装饰器；不增加权限码。ConfigService 复用既有 `webUrl`，写入 origin 必须严格相等且不能 cross-site；校验放在 gate operation 内，使拒绝由 A 处理审计。

API 前缀 `/api/client/plugins/ai-itrade/trade-documents`：GET 列表（enterpriseId/page/pageSize）、POST 创建、GET `:id`、PATCH `:id`、GET `:id/versions`、GET `:id/file`。输入采用显式递归 DTO 白名单，未知键直接 400；字段只接受 manual、唯一 ID、非空名称/值及冻结长度。无 OCR/摘要/风险输入。文件可无 text，UI 明确未解析；文本模式原文不得为空。

事件严格为 `trade-document.create/list/read/update/versions/download`，动作依次 operate/view/view/operate/view/export。单条操作全部传 recordId；列表 SQL 自身强制当前 project/enterprise/kind/status/synthetic，并对 own-or-assigned 加 owner 或原 Assignment EXISTS；不能仅依赖前端过滤。锁顺序统一 ScopedRecord → document；创建/更新为 FOR UPDATE，读取/版本/下载为 FOR SHARE，与 A 的已有锁模式相同，避免两个只读事务相互升级行锁。创建 record/document/version、更新 revision/version 与 A 成功 AuditLog 同一 scope.tx；当前 revision 与 expectedRevision 不同返回 `409 VERSION_CONFLICT`，没有写入。Root 的 A/Filter 必须保留 409。版本恢复由前端把历史内容载入人工草稿，再以最新 expectedRevision 保存为新版本，绝不覆盖旧版本。

文件创建先调 inspectForAttach；只有底座当前本人 active/未删/可真实读取的文件才能关联。文件下载重新 gate/export/recordId → 锁定文档关联 → files.download，再等待 gate 完成审计/提交后才设置响应并发真实 bytes；文件缺失约定 `404 FILE_UNAVAILABLE`。文件元数据通过已授权文档关联读取，不代表可下载；下载 adapter 必须重新检查项目、record owner 与 creator 及真实 bytes/hash。底座个人文件 API 仍为本人范围。

## 验证与交接

独立 Node24.21.0/pnpm10.0.0 `pnpm install --offline --frozen-lockfile`（802 包，package-import-method=copy），没有锁文件变更、凭据复制、共享 node_modules。`node scripts/prisma-schema.mjs generate` 使用仓库安全编译路径，仅本工作区 node_modules 生成客户端、不读 .env、不连接数据库。

验证命令：

```sh
TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/trade-documents/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/trade-documents/trade-documents.test.ts
node --test apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs
pnpm exec tsc -p apps/api/src/plugins/ai-itrade/trade-documents/tsconfig.json --noEmit
pnpm exec tsc -p apps/web/app/ai-itrade/_components/trade-workbench/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/plugins/ai-itrade/trade-documents apps/web/app/ai-itrade/_components/trade-workbench --max-warnings=0
git diff --check
```

服务端 11 个目标测试：递归 DTO 白名单/manual/范围上限、不可更改关联、原文 SQL 参数绑定、scope 身份/UUID、文件拒绝零业务写入、普通用户 owner/Assignment SQL、详情/版本 Gate recordId、锁顺序及共享/更新模式、revision 409 零写入、版本追加、Origin 拒绝、export 下载关联及等待 Gate 提交/审计失败不发字节。Web 新增 12 个测试和 B5 原有 13 个测试：真实异步端口等待、失败无假保存、重复点击抑制、文件关联失败保留 ID 与重试、409 保留草稿/显式放弃重读、历史恢复新增版本、401/403 清空私有缓存、企业响应与迟到请求隔离、只读、未解析文件人工转录、禁用识别、下载错误、权限拒绝和 React SSR。

上述测试使用目标 service 的真实代码、Prisma 参数化 SQL 对象、内存事务/HTTP 端口替身与 React 渲染；不证明 PostgreSQL 约束/真实隔离、网络、存储 bytes/hash 或浏览器成功。Root 独占 verify:task、正式队列、真实 DB/HTTP/文件字节/跨企业/撤权和页面 1440/390 验收；C 未运行完整构建、DB、HTTP 或服务。本片段没有运行访问地址。

Root 人工复验：当前企业中粘贴文本→保存→刷新列表→打开→人工更正→保存→历史版本载入→再次保存；刷新/重新登录后从列表恢复。上传本人原文件→未解析空文本→保存关联→有 export 权限的被指派成员取回字节；核对上传成功后关联失败仍保留文件 ID。用另一会话先修改版本，再保存本页检查 409 与草稿保留；明确放弃草稿后重读。逐一拒绝跨企业、无 Assignment、错误 owner 文件、撤销权限、失效会话、错误 Origin、禁用插件和缺失原文件；拒绝均不能新增内容/版本或发出字节。比较成功业务与 AuditLog 提交、审计失败回滚。此候选不等于负责人验收，不自动关闭 145。

本地目标门禁结果：11 API + 25 Web 测试通过，两个局部 strict/noEmit 和定向 lint 零警告通过，差异检查通过；无新增依赖。Git 既有 AppleDouble `._pack-*.idx` non-monotonic index 警告未修复共享对象目录。仅作本卡原名本地候选提交，不 push、不修改正式队列；提交 SHA 由 worker_done 回交。候选提交完成后 Writer C 明确 STOP，交 root 精确接收与正式验证，批次出口仍为 OWNER_CHECK_PENDING。
