# IT-B7-C 企业贸易文档人工复核报告与历史导出闭环

候选 Writer：Task `task_7b7f006141bb` / Dispatch `ctx_ee6062f9bb89` / Run `run_ea85fb033593`；正式独立卡865-184（依赖181），不表示145/146/147或AT-05完整通过。
注册 worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B7-TRADE-REPORTS`，branch `weiyang86/ITRADE-B7-TRADE-REPORTS`，基线 `e019fda911850b493007611dce27e122fbf95e6b`。

## 冻结宿主合同

复用基线 B6 `trade-documents/{types,dto,service,controller}` 与 `docs/ai-itrade/execution/IT-022-B-integration.md`，后者记录原文/人工复核版本/原文件真实闭环已通过。没有复刻外壳、身份、权限、审计或文件服务。

root 注册新 `TradeReportsController` / `TradeReportsService`，保持原 `ITRADE_BUSINESS_ACCESS` 注入。
四个固定事件 `trade-document.report-create/report-list/report-read/report-export` 分别 operate/view/view/export，全部提供原 recordId，不提供 create。报告请求审计沿用原 AuditLog；重复保存只复用同一报告行，不新增版本/账本，每次请求仍正常授权与安全审计。root 应确保 report-create 审计 method 为 POST（原 gate 仅识别 `.create`）。

API：`/client/plugins/ai-itrade/trade-documents/:recordId/reports`：

- POST `{enterpriseId,sourceRevision}`；仅此两字段，版本为1..2147483647整数。
- GET `?enterpriseId&page&pageSize`；B6白名单/分页限制。
- GET `/:reportId?enterpriseId`。
- GET `/:reportId/export?enterpriseId`；固定 `application/json`，`trade-review-<id>.json`。

Web `TradeDocumentsPanel` 增可选 `reports={{api,onExport}}`，类型在 `reports-types.ts`。`api.create(recordId,{enterpriseId,sourceRevision})`、`list(enterpriseId,recordId,page,pageSize)`、`read(enterpriseId,recordId,reportId)`、`export(enterpriseId,recordId,reportId)`。export 返回 `{blob,originalName}` 数据；root 以原 SDK 二进制响应（建议 `maxResponseBytes: 2 * 1024 * 1024`，覆盖B6最大合法原文/人工字段的UTF-8 JSON）、相同 SideEffectFence.issue 返回单次receipt，onExport 必须 `fence.deliver(file,downloadTradeFile)`，不得直接下载。401/403 由root同现有适配触发身份/权限重验；sessionKey变化/企业/记录切换卸载旧会话。可直接挂 `TradeReportsPanel`，另传原 documentsApi 的 versions port、已保存 document、permissions、sessionKey。不需要模型接线。

## 冻结SQL建议（仅建议，Worker未运行数据库）

仅一张业务表；record外键经原version表连到原ScopedRecord及其企业归属，无第二套project/owner/身份真值；操作者引用原member_user。快照只服务端从选定已保存版本与可信scope构造。原FileAsset不复制；文件快照仅 `{recordId,access:'original-document-file-endpoint',status:'requires-original-file-authorization'}`。该引用无下载资格/可用性承诺；原 `/:recordId/file` 每次重新核验真实关联、FileAsset资格、字节/hash及export权限。无对象键、无公开URL、无原文件字节。

```sql
CREATE TABLE ai_itrade_trade_document_report (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL,
  source_revision INTEGER NOT NULL CHECK (source_revision >= 1),
  format_version INTEGER NOT NULL CHECK (format_version = 1),
  format TEXT NOT NULL CHECK (format = 'json'),
  snapshot JSONB NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  created_by TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  created_at TIMESTAMPTZ NOT NULL,
  FOREIGN KEY (record_id, source_revision)
    REFERENCES ai_itrade_trade_document_version(record_id, revision)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE (record_id, source_revision, format_version)
);
CREATE INDEX ai_itrade_trade_document_report_history_idx
  ON ai_itrade_trade_document_report(record_id, created_at DESC, id ASC);
CREATE FUNCTION ai_itrade_trade_document_report_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Trade document reports are immutable' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER ai_itrade_trade_document_report_immutable
  BEFORE UPDATE OR DELETE ON ai_itrade_trade_document_report
  FOR EACH ROW EXECUTE FUNCTION ai_itrade_trade_document_report_immutable();
```

root控制迁移与Prisma模型；建议模型映射上述列，复合source version关系/createdBy关系按既有命名装配。不可变触发器也会拒绝未来member ID级联更新；member ID本来不可变，未来此类维护需独立审核，不能绕过覆盖报告。create锁顺序原ScopedRecord→原document，序列化同文档创建和更新；已存在(sourceRevision,formatVersion)直接返回原报告，旧版本不替换成当前版本。INSERT与原 gate 成功审计共用scope.tx；导出await gate提交后才设置response及bytes。

## 实际diff与影响

- API新目录 `apps/api/src/plugins/ai-itrade/trade-reports/`：Controller、Service、严格DTO、固定类型、目标测试、局部tsconfig、README共7文件。未修改原trade-documents或gate；原ScopedRecord行锁、源版本复合引用与一表INSERT/SELECT，不新增ScopedRecord或单独报告版本表。
- Web同一trade-workbench目录新增 `reports-types.ts` / `reports-model.ts` / `trade-reports-panel.tsx` / `trade-reports.test.mjs`；原 `documents-types.ts`仅增加可选reports类型，原 `trade-documents-panel.tsx`仅传入受控reports并在已保存文档下挂新面板。未改原草稿/上传/保存/版本/原文件下载行为或公共_host。
- 文档仅本记录。合计14文件。没有schema/迁移/registry/package/lock/env/globals/AdminShell或其他共享文件改动，没有push/dev集成。
- 权限：operate保存、view历史/详情、export下载，每次重验原门禁；普通用户SQL本人或明确分派，运营/admin须原授权企业且role/visibility一致。安全审计沿用固定事件与原摘要，不传原文/人工字段给审计，不新增身份/文件/审计真值。
- UI：真实保存等待、失败保留所选版本；保存成功但历史刷新失败会分别标明；只读/空/加载/错误，原生select/button可Tab/Enter操作；历史详情展示当时企业与服务器合成标记、原文/人工字段。重新挂载/重登后从服务器历史重开详情，无localStorage/sessionStorage或模拟报告。下载分离数据获取与sink并复用原围栏；迟到响应在session代际检查后不会调用sink。

## 已运行的候选验证

在本worktree独立 `pnpm install --frozen-lockfile --ignore-scripts`，实际node-linker=hoisted、package-import-method=copy，未共享node_modules；`node scripts/prisma-schema.mjs generate`仅编译本地client，脚本清理环境并固定端口1假编译连接串，未读env或连接DB。

| 命令 | 结果与边界 |
| --- | --- |
| `TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/trade-reports/trade-reports.test.ts` | PASS 13，DTO、指定旧版本、不可变快照、幂等/不同版本、固定事件/原记录、不存在版本/源拒绝、SQL范围、跨记录过滤、动态gate拒绝、受控文件引用、固定projection、审计失败回滚与提交前零headers/bytes；均为目标SQL/事务port替身 |
| `node --test apps/web/app/ai-itrade/_components/trade-workbench/trade-reports.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs` | PASS 30（新报告14、原B6文档16），真实异步等待/失败保留/重挂载恢复/迟到结果/一次性原SideEffectFence/SSR只读空加载错误/HTML转义；API替身与SSR，不是浏览器验收 |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/trade-reports/tsconfig.json --noEmit` | PASS，局部strict |
| `pnpm exec tsc -p apps/web/app/ai-itrade/_components/trade-workbench/tsconfig.json --noEmit` | PASS，局部strict |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/trade-reports/*.ts apps/web/app/ai-itrade/_components/trade-workbench/reports-types.ts apps/web/app/ai-itrade/_components/trade-workbench/reports-model.ts apps/web/app/ai-itrade/_components/trade-workbench/trade-reports-panel.tsx apps/web/app/ai-itrade/_components/trade-workbench/trade-reports.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/documents-types.ts apps/web/app/ai-itrade/_components/trade-workbench/trade-documents-panel.tsx --max-warnings=0` | PASS |
| `git diff --check` | PASS；Git输出既有AppleDouble pack index `non-monotonic index .../._pack-*.idx`诊断，未修改共享.git，状态/diff命令仍exit 0 |

首轮API测试命令误用非存在的apps/api/node_modules路径（本仓hoisted），MODULE_NOT_FOUND、未跑测试；改为root `-r ts-node/register` 后13项全部通过。初次读Next指南误用apps/web/node_modules路径，后在实际root node_modules读取 `next/dist/docs/01-app/03-api-reference/01-directives/use-client.md`；API/函数props仅在现有client宿主边界内组合。

## 未测与root接收门槛

未运行正式verify:task、真实PG/HTTP/模型/浏览器/服务，无当前可访问地址或截图；按派工全部留给root。局部检查通过不等于正式卡接收，候选为OWNER_CHECK_PENDING。

1. 审核SQL后由root装配迁移/Prisma模型/Controller/Service/四事件allowlist与API/SideEffectFence。真实PG验证复合FK、唯一键、UPDATE/DELETE拒绝、同文档并发幂等；实际audit failure应回滚报告INSERT，导出不得返回任何报告headers或报告bytes。
2. 两企业/普通用户本人、明确分派、未分派、运营仅授权企业；跨企业/记录/reportId/伪造revision、失效成员/会话、撤view/operate/export分别真实请求拒绝；历史存在不得豁免授权。
3. 选择已保存旧源版本创建→更改原文档新版本→旧报告详情/JSON字节仍保存旧原文与字段→不同源版本新报告→相同源版本返回同id/creator/time；刷新与重新登录从历史重开。报告文件无对象键、原文件bytes或公开URL。
4. 实际1440与390页面无外层溢出；Tab/Enter选择版本、保存、打开历史、下载选定JSON，观察等待/失败/只读；账号/企业切换时迟到响应和Blob下载为零。原B6文本保存、字段/历史、原文件上传/取回继续回归，文件资格仍走原endpoint。

## Writer交接

候选提交标题固定 `IT-B7-C 企业贸易文档人工复核报告与历史导出闭环`；本记录与同一候选提交一起交付，最终候选SHA由worker_done精确回传（记录本身不自引用其提交SHA）。所有本卡写入完毕，**STOP**，root可按候选精确接收；没有后续卡自动续跑。
