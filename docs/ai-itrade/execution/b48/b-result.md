# IT-070-B 导入与断点核验候选

精确标题：IT-B48 业务资料导入与断点核验。基线 `cf14729dc0edb2cc92d1c44d894f23d9841a1c48`，注册 child `/Users/lei/orca/workspaces/aij-itrade/b48-import`，分支 `weiyang86/b48-import`，Task `task_98d9a0d2621a`，Dispatch `ctx_c14250e48fca`。唯一 Writer 为本 Worker，无子派工；只改 `scripts/ai-itrade/migration/import.mjs`、`import.test.mjs` 和本记录，不 push，不修改正式队列或 registry。

状态：候选端口代码与目标检查通过，等待 root 集成及真实本机验收；不是实际迁移完成、正式 verify:task 通过或负责人接收。完成本地候选提交后 **STOP，停止写入并交接**；候选 SHA 由 worker_done 回报。

## 实际差异与来源

新增冻结入口 `planImport`、`executeImport`、`reconcileImport`。复用已提交 `format.mjs` 的 `validateBundle/digest/canonical`，没有新建业务持久化 owner。定向读取同一基线下 marketing-tasks 的 DTO/controller/service、trade-documents 的 dto/types/controller/service/text-limits、enterprise-knowledge 的 DTO/types/controller/service/owner.port、industry-catalog 的 DTO/types/controller/service/fields，以及 client-files 的 DTO/controller/service；为核对知识编码唯一性、正文 trim、私有范围、manage 权限与 CAS，仅追读实际原 owner `aij-ai/knowledge-application/owner.ts`。Foundation 未访问或修改。

计划为纯函数，完整校验包、所有原文件字节/媒体签名/文件名、所有 DTO 可知约束和历史分段后才允许业务写入。源合成包必须以原服务端 context 的 `enterprise.synthetic === true` 为目标，环境标签及 `allowProduction` 不能绕过；真实源进入非合成且 `environment === 'production'` 的目标需 `allowProduction === true`。目标 `view/operate` 必需，原 API 继续逐请求检查会话、origin、企业和角色授权；知识列表及行业 directory 预检沿用原 `workspace.knowledge.manage` owner，不自建权限推断或授权接口。

营销和贸易只 POST 原 create、目标企业/当前 actor 自动归属、步骤固定 1；不发送源 owner、源文件 ID、源时间、source_key/source_ref 或执行状态。贸易原文件先用原 client.upload 重传，以新 ID 关联，再回读原 GET 与个人文件 bytes 验证。知识当前内容沿原 documents create；inactive 仅在本 journal 有创建意图/回执的记录上用原 expectedUpdatedAt CAS 改状态，不改已有记录的标题或正文。原 owner 会 trim 或 catalog 会 NFC/换行规范化的非规范输入在预检拒绝，避免静默改变资料。

知识和行业 documentCode、行业 idempotencyKey 为 `migration-` 加 56 位 SHA256；绑定源 context、目标 origin/enterprise/workspace/actor、类别、sourceId、sourceRevision 和分段序号。目标命名空间防止原知识工作区级唯一约束与其他私有账号/企业导入冲突。行业保留原 checksum 去重行为，可引用本次已恢复的当前知识；同时核对实际 saved source 和 current document 的完整 title/content，冲突拒绝、不覆盖。全部知识分页只在本次执行预检完整读取，后续创建仍由原唯一约束拒绝并发冲突，没有逐分段重新全表读取。

五类记录均生成可在现有企业知识 UI 查看和检索的历史归档；每条完整源 row（含 snapshot、原时间、原步骤和来源）作为 canonical JSON 片段，加明确“历史来源，非新 AI 执行”的说明写入原知识 API。片段不切断 Unicode surrogate，每段最多 12000 UTF16 单元，生成后的 title/content 再检查原 160/50000 字符及 64KiB 正文限制。按照分段序号拼接 BEGIN/END 之间的 JSON 片段可还原完整行。归档 DOCX 等附件只留在加密包内，不尝试上传，不激活活动或旧公开链接，也不调用生成/refresh/模型/计费/身份接口。

## Journal 与结果合同

root 提供原子、独占、私有的 `read/write` port；adapter 不读写磁盘或凭据。可序列化状态为：

```json
{
  "version": "ai-itrade-import-journal/v1",
  "binding": {
    "packageId": "<64 hex>",
    "target": {
      "actorId": "...", "enterpriseId": "...", "workspaceId": "...",
      "synthetic": true, "apiOrigin": "https://...", "environment": "test"
    },
    "planHash": "<64 hex>"
  },
  "entries": {
    "marketing:source-id": { "status": "CONFIRMED", "targetId": "target-id" }
  }
}
```

`planHash = digest({packageId,target,counts,operations})`。包正文、actor、origin、企业、workspace、synthetic、environment 或计划变化均拒绝复用旧 journal。条目只有 `status/targetId` 及可选安全 `errorCode`、知识 CAS 的 `expectedUpdatedAt`、知识创建证明 `createdHere`；不存原文、cookie、响应正文或原始异常。操作 key 为 `upload:<assetKey>`、`marketing:<sourceId>`、`trade:<sourceId>`、`knowledge:<sourceId>`、`catalog:<sourceId>` 和 `archive:<源类别>:<sourceId>:<0-based 分段序号>`。

所有 create/upload 请求前先 durable `INFLIGHT/targetId:null`，收到合法 ID 后立即保存 `CREATED/targetId`，原 GET 完整核验后才保存 `CONFIRMED`。营销、贸易、文件上传在重启遇到任何非 CONFIRMED 意图都规范为 UNKNOWN；失败或 429 不在本次执行自动重试，不盲目重复非幂等请求。全部 CONFIRMED 项在下一次新增写入前重新回读，内容/范围变化则停止。无跨请求全局事务或回滚承诺，先前成功数据保留。

`executeImport/reconcileImport` 返回 `{packageId,planHash,status,counts,mappings,unknown,pending,error?,message?}`：`counts` 是 uploads/marketing/trade/knowledge/catalog/archives 六类已确认数量；`mappings` 只列已确认 operationKey→目标 ID。`COMPLETE` 表示全部已确认，`UNKNOWN` 表示存在不确定写入，`PARTIAL` 表示剩余待办或本次校验/进度错误；校验失败时即使已有 CONFIRMED 映射也以 error 和非 COMPLETE 状态为准。非法包、计划、context、journal 或全量预检失败直接抛错，且不会继续业务写入。运行异常只返回 adapter 安全 code、operationKey 及可用 HTTP status，不返回异常正文。onProgress 只有 category/done/total。

知识丢失响应在下一次显式 execute 时按稳定 documentCode 读回核对；行业按原 idempotencyKey 安全读取/重放，均不隐藏覆盖。`reconcileImport` 只接收未知营销/贸易/上传的显式 `{operationKey:targetId}`；先核对所有指定 ID 的原范围、actor、synthetic、STEP1/revision1、完整草稿或文件字节，再一次性写 journal；不写业务 API，不替换已确认映射、不更换已知回执 ID，也不允许两个非幂等操作认领同一 ID。之后重新 execute 处理剩余项。

## 验证、失败和限制

`node --test scripts/ai-itrade/migration/import.test.mjs`：28/28 PASS，0 失败、0 跳过。覆盖 dry plan 零写、篡改/末尾字段/坏附件预检零写、合成与生产边界、context/actor/plan 变化、只读及原 grant 拒绝、目标重映射与正文/标题/文件保真、长归档、知识/行业冲突与重复、inactive CAS、完整分页、重复 journal 零重复创建、部分成功、提交后响应丢失、持久化回执失败、INFLIGHT/CREATED 重启、显式核对拒绝/成功、429 停止，以及禁用发布/AI/身份/计费调用。

`pnpm exec eslint scripts/ai-itrade/migration/import.mjs scripts/ai-itrade/migration/import.test.mjs --max-warnings=0`：PASS。`git diff --cached --check`：提交前执行并通过。目标测试与 lint 没有观察到失败；自查发现并修正目标私有命名空间、逐段全量读取成本、已存在 inactive 记录的并发状态改写风险，以及上传 metadata 校验前需先保存已知 ID，并补回归测试。

这些是纯 port 测试，不冒充原 HTTP、数据库或实际加密包迁移证据。没有连接任何数据库、访问 live HTTP、安装/复制依赖或凭据、运行模型、启动页面/服务、修改 app/backend/schema/config/锁文件/registry/正式队列；无实际运行访问地址。当前基线仅注册 IT-070-C，IT-070-B 正式 verify:task 与队列状态更新由 root 集成串行处理，本 Worker 不越界修改注册器，不宣称正式门禁已通过。

安全限制：原 API 之间没有全局读写快照，预检后并发变化依赖原唯一约束、CAS 和回读拒绝；若外部并发修改或授权变化，可能保留清晰的部分完成结果。未知请求确未创建任何目标时，不会以“查不到”自动重发，需 root/负责人核验并处理私有 journal 的后续方案；本入口仅认领明确存在的目标。原 owner 不接受的非规范文本/文件名会预检拒绝，原文仍保留包内；归档附件提取和生产标签来源由 root CLI 负责，不能把用户任意填写的标签当服务端环境证据。

root 后续依赖：精确接收本候选提交，注册并运行 IT-070-B 正式目标门禁；M 使用新读取的原登录/enterprise-context、独立受保护本机测试环境及私有 journal 验收成功/拒绝、重复、未知恢复、旧记录保留、inactive 与行业实际去重。人工可在原营销/贸易 UI 确认 STEP1 与新文件归属，在原知识 UI 查看当前资料和按“历史归档”标题检索历史；不得把旧报告当作新 AI 执行。数据库、原业务权限、应用日志/API 行为本卡未变，真实调用的授权、文件及审计仍由原 owner 产生。

Root 已接收明确 STOP 的 `9668ae1fa5a726fa3783ecdf9a50655b896985c9`，精确三路径集成；正式 `pnpm verify:task IT-070-B` PASS，证据 `.artifacts/verification/IT-070-B/run-rFnVP2/report.json`。I-B 为 `task_d316a188f338`，队列与注册由 root 串行维护；实际 HTTP、文件、重复迁移及原数据保留由 IT-070-M 验证。未改应用或数据库。
