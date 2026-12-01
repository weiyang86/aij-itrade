# IT-B19-D 导入异常修正与受控重试

Issue865-267；Task `task_fc3bc6d78081`；Dispatch `ctx_058149a25921`。
基线 `a05226ec61df6af56022a08a4881e4d2081acd2a`；分支 `weiyang86/ITRADE-B19-CATALOG-CORRECTIONS`。
冻结依据：原主仓未提交 `docs/ai-itrade/execution/b19/CONTRACT.md` C1。

候选为未提交精确 patch：`/tmp/IT-B19-D-catalog-corrections.patch`，只增加 API/Web 的两个 `catalog-corrections/` 目录。
未修改旧 owner、宿主、路由装配、registry、manifest、锁文件、schema、迁移、DB、配置。
无本地卡片提交：本 worktree 基线没有本卡正式 registry/执行记录；root 负责 IT-012-B 正式门禁与提交。

## 实现与接入

- API 导出 `CatalogCorrectionsController`、`CatalogCorrectionsService`、`SqlCatalogCorrectionsRepository` 和 `ITRADE_CATALOG_CORRECTIONS_REPOSITORY`。root 将 repository token 绑定 SQL 实现并注册 service/controller；其他注入直接复用原 `ITRADE_KNOWLEDGE_ACCESS`、`ITRADE_INDUSTRY_CATALOG_OWNER`、`ITRADE_INDUSTRY_CATALOG_REPOSITORY`。
- GET `/client/plugins/ai-itrade/catalog-corrections/rows/:rowId?enterpriseId=`；POST 同路径仅接收 C1 的六字段；GET `/rows/:rowId/attempts/:attemptId/source?enterpriseId=`。沿原 envelope/过滤器/guard/origin 与 read/import 事件；没有新权限 Gate。
- 原 repository.lock 之后读本人 row 和历史、先幂等后 resolved/CAS/max3；原成功行 409。原 row/batch 不写回，原知识 owner 去重/创建/版本校验、尝试与审计共用 Gate tx；异常整体回滚。
- schema-proposal.sql 仅建议一个无正文的尝试表，含原行 FK、原知识准确版本 FK、每行尝试号/key 唯一和成功行部分唯一索引。没有 DB 执行。
- 当前 service 精确沿用原 CRLF/trim/NFC 和字段校验，运输使用原 importDto。root 已通知会将原 owner 新提取的 fields.ts 同一纯校验接入此候选；本候选不读取/改写该共享文件。
- `correctionWire`/`correctionAttemptWire` 为生产显式白名单序列化器；`test-fixture.ts` 的 `correctionProducerSample` 生成真实 DTO→service→wire JSON，已被前端目标测试直接消费。

Web index 导出 `CatalogCorrectionsPanel`、`createCatalogCorrectionsApi(request, fence, onDenied?)`、三个严格 decoder 和类型。

```ts
type CatalogCorrectionsProps = {
  rowId: string | null;
  enterprise: { id: string; name: string; synthetic?: boolean } | null;
  sessionKey: string;
  permissions: { view: boolean; manage: boolean; operate: boolean };
  api: CatalogCorrectionsApi;
  enabled?: boolean; // 必须明确 true 才读取或写入
};
// API: detail(enterpriseId,rowId,signal?)
// correct(enterpriseId,rowId,{documentCode,title,content},key,expectedAttempt,signal?)
// source(enterpriseId,rowId,attemptId,signal?)
```

宿主负责原 invalid 行选择和传入 props。面板明示原输入正文未保存、需要重填；每次提交有确认对话框，失败保留输入，结果未知保留同输入/key/CAS，仅手动重放。重新核验历史后才能编辑新的尝试。session/enterprise/row/permission/enabled 变化重新挂载清空；原 SideEffectFence、AbortSignal、epoch 丢弃迟到响应；blur/隐藏清空私有内容。当前来源失效时服务端历史、重放与来源一律 fail closed。

## 已运行检查

2026-12-01 20:23 CST，在本 worktree 独立 node_modules：

- `pnpm install --frozen-lockfile --ignore-scripts` 完成，未改变 manifest/锁文件。
- `node scripts/prisma-schema.mjs generate` 成功；此仓脚本使用端口 1 的合成连接字符串，仅生成编译类型、不加载 env 文件、不连接数据库。
- `TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/catalog-corrections/catalog-corrections.test.ts`：10/10 通过。
- `node --test apps/web/app/ai-itrade/_components/catalog-corrections/catalog-corrections.test.mjs`：7/7 通过。
- `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/catalog-corrections/tsconfig.json --noEmit`：通过。
- `pnpm exec tsc -p apps/web/app/ai-itrade/_components/catalog-corrections/tsconfig.json --noEmit`：通过。
- `pnpm exec eslint apps/api/src/plugins/ai-itrade/catalog-corrections apps/web/app/ai-itrade/_components/catalog-corrections --max-warnings=0`：通过。
- tracked diff 检查通过；新增文件 patch 另做 `git apply --check`。

测试覆盖运输拒绝、原行/计数不变、锁顺序、幂等/改字节/成功后新键/CAS/三次上限、原 owner 去重、原 current/version inactive/删除/错 checksum/错 revision/错 ID 的拒绝、本人范围与 manage 拒绝、元数据/原 owner 异常回滚、历史准确版本、真实生产 serializer JSON 解码、UI 显式确认、保留输入/绑定、身份清空/迟到丢弃和 fence 过期拒绝。
测试使用明确标记的事务 doubles，没有把它们当成真实 HTTP/DB 通过。

## 未运行与 root 接收步骤

1. 审查 patch 和 schema proposal，接原 fields.ts 单一校验；注册服务并装配宿主。
2. root 独占运行正式 IT-012-B、迁移、真实 Gate/SQL 同 tx 审计与并发成功/拒绝路径。
3. 真实 HTTP：本人 invalid 修正/来源/同 key 重放；其他成员/企业拒绝；原成功/新键/过期 CAS/第四次拒绝；撤权、源停用及准确版本不符时 history/replay/source 拒绝；回读原批次数量与行状态不变。
4. 真实 1440/390 页面：失败行选择→明示重填→确认提交→历史来源；失败保留、网络未知手动同键重放、身份/企业切换清空、迟到结果丢弃。
5. root 更新正式执行记录与队列，按正式任务名提交。负责人接收仍待定。

没有启动 Web/API，没有访问地址运行证据，没有 DB/模型调用，没有读取 env/凭据；模型调用新增 0。
Writer 在交付本 patch 后明确 **STOP**，不继续写入；root 可精确接收。
