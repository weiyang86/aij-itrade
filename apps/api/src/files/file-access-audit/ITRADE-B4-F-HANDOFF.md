# 865-174 [IT-B4/F] 补齐底座文件访问关联审计

状态：本地候选，80 项目标测试、定向 strict 和 lint 通过；**OWNER_CHECK_PENDING**。本候选未装配 Controller/Module，尚无文件 HTTP 审计完成的声明；正式门禁 **IT-002-D** 由总控登记并串行执行。当前派工授权候选提交，未修改正式队列或 Linear 状态。

## 身份、范围与来源

- Run `run_ea85fb033593`；Task `task_98b207ba4c1d`；Dispatch `ctx_e026481298ab`；本机 local。
- 已注册 Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B4-FILE-AUDIT`，instance `c345234a-8cee-4d5f-9aee-277a454cf3bb`。
- 分支 `weiyang86/ITRADE-B4-FILE-AUDIT`；起点 `579c9b8d34287222ba972056a412aaad5f861406`，与本次派工一致，开始时无已有差异。实际 remote：origin fetch/push `https://github.com/weiyang86/aij-itrade.git`；foundation fetch `https://github.com/weiyang86/aij-foundation.git`、push `disabled://aij-foundation-read-only`。未 fetch/push 或修改 remote。
- 已读根 `AGENTS.md`、`docs/ai-itrade/execution/b4/CONTRACT.md`；F 的允许目录、入口与门禁依当前派工，B4 合同早期 A/B/C/D 清单未被本 Worker 改写。
- 所有实现是本卡新增代码，只定向依据本项目起点中的 `apps/api/prisma/schema.prisma` 的 `AuditLog`、`apps/api/src/prisma/prisma.service.ts` 的唯一 Prisma owner、`files/{files.module,client-files.controller,admin-files.controller,client-files.service,admin-files.service}.ts` 的既有路径/返回值/文件 owner，以及 `packages/core/src/index.ts` 的 correlation 事实、`scripts/runtime-environment.cjs` 的 projectId 格式。未复制来源 Foundation 代码；Foundation `224a2d3735ca20579b1fe2603bfb228b07a51c16` 保持只读且未访问其工作区、环境或存储。既有许可证声明未改，本记录不构成分发授权。

精确新增文件全部位于 `apps/api/src/files/file-access-audit/`：

| 文件 | 实际差异 |
| --- | --- |
| `file-audit-input.ts` | 冻结的只读 `FileAuditInput` 六项输入，无 namespace/path/query/body |
| `file-audit-record.ts` | 输入快照、固定 method/path、有限摘要、安全 UUID 资源标识与固定错误分类的纯 helper |
| `file-access-audit.service.ts` | 真实 `execute<T>`、现有 PrismaService DI token、最小 auditLog.create port、审计失败固定 503 |
| `index.ts` | 导出 Service、输入类型与最小测试 port |
| `file-access-audit.test.ts` | 80 项真实调用 execute/helper 的离线目标测试，替身仅代替审计持久化 |
| `tsconfig.json` | 继承 API strict 的定向无输出配置 |
| 本文件 | 执行证据、限制、总控装配与 STOP 交接 |

不改 Controller/Module、公共审计读取投影、registry、schema、锁文件、环境或其他源码。未连接数据库、调用真实 API、读写文件存储、访问浏览器或秘密；没有启动、停止或占用服务。没有新审计账本、身份、租户、文件归属或权限决策。唯一运行时数据写入口是现有 `prisma.auditLog.create`，没有事务、FileAsset 或 storage 调用。

## 执行合同与安全策略

```ts
execute<T>(input: FileAuditInput, operation: () => Promise<T>): Promise<T>
```

input 必须由总控 Controller 依可信 Guard principal 和 ConfigService 构造：`action: upload|list|download`、`actorKind: client|admin`、`actorId`、`projectId`，可选 `correlationId/resourceId`。actorId 仅 CUID/UUID，projectId 仅现有格式的最长 48 位小写项目标识；无效的可信上下文返回固定 503，且不调用 operation。这只是审计上下文验证，不替代认证/授权。

输入在 operation 之前快照并冻结；额外 caller 字段不读取、不透传。固定 `module=files`、`resourceType=client_file`、`status=success|failed`、`action=upload|list|download`、`workspaceId=null`。Admin `userId=actorId`；client `userId=null`，真实 client actor 仅在摘要的 actorKind/actorId 中记录，绝不冒用 Admin。

| kind | action | method | 固定 path |
| --- | --- | --- | --- |
| client | upload / list | POST / GET | `/api/client/files` |
| client | download | GET | `/api/client/files/:id` |
| admin | upload / list | POST / GET | `/api/admin/files` |
| admin | download | GET | `/api/admin/files/:id` |

Admin upload 只是冻结输入的模板映射，并不新建该接口或允许 Admin 上传。download 路径永不插入实际 ID。list 不记录单个 resourceId；download/失败操作仅记录显式安全 UUID。upload 成功只提取实际返回对象自有数据属性 `id` 中的安全 UUID，不读取 getter、继承属性或嵌套内容，不以 caller 的预设 ID 替代返回真值。非法资源 ID 变 null，原 Service 仍决定拒绝结果。

requestSummary 仅 `correlationId/projectId/actorKind/actorId/method/path`，失败再加有限 `httpStatus`。core 允许任意 8–128 位 opaque correlation header，可能形似 token/hash；本 writer **仅保留 UUID correlation，其余为固定 unavailable**，避免复制任意 header。总控需要逐请求关联时使用服务器生成/核验的 UUID；不应把凭据塞入 correlation。未改 core 或冻结输入。

异常仅识别 Nest HttpException 的允许状态：400/401/403/404/405/406/408/409/410/413/415/422/429/500/502/503/504；对应固定 `invalid_request/access_denied/file_not_found/request_timeout/file_conflict/rate_limited/file_operation_failed/file_service_unavailable`。其余状态、普通错误、primitive 及状态 accessor 异常统一 500/file_operation_failed。不读取 error message/response/cause/stack 或普通对象的 status，不记录原名、内容、路径、objectKey、URL、密码、hash、token 或 SQL 消息。

operation 成功后等待成功审计，再原样返回同一结果引用；operation 拒绝后等待 failed 审计，再原样抛出同一个错误。任一审计持久化失败只抛 `ServiceUnavailableException("File access audit is unavailable")`（固定 503、无 cause），不返回成功、不重试 owner、不二次记审计。**文件操作可能已经发生，审计失败不回滚既有落盘/metadata，更不宣称它们与审计同事务。**

## 实测命令与结果

本工作区 Node **24.21.0**、pnpm **10.0.0**、TypeScript **5.9.3**、ESLint **9.39.2**；无版本/manifest/锁文件更改。独立本工作区 node_modules，依 `.npmrc` copy/hoisted 安装，未链接其他工作区 node_modules 或复制凭据。

| 命令 | 结果 |
| --- | --- |
| `pnpm install --frozen-lockfile --offline --ignore-scripts` | exit 0，798 包，downloaded 0；独立安装，无生命周期脚本 |
| `pnpm --filter @aij/api prisma:generate` | exit 0，Prisma Client 6.19.3；仓内编译包装器清除凭据/禁用 dotenv，port 1 编译占位串，无 DB 连接 |
| `pnpm --filter @aij/api exec node --test --test-reporter=spec -r ts-node/register src/files/file-access-audit/file-access-audit.test.ts` | exit 0，**80 tests / 80 pass / 0 fail / 0 cancelled / 0 skipped / 0 todo** |
| `pnpm --filter @aij/api exec tsc -p src/files/file-access-audit/tsconfig.json --noEmit` | exit 0，实际 Service/helper/测试/Prisma DI port 定向 strict |
| `pnpm exec eslint apps/api/src/files/file-access-audit --max-warnings=0` | exit 0 |
| `pnpm --filter @aij/api typecheck` | **exit 2**；独立 frozen 安装后缺 `@aij/contracts`、`@aij/core`、`@aij/runtime-contracts` 的构建声明，并有依赖它们的 async-runtime/file/plugin unknown、implicit-any 等连带错误；首个 tsc 未通过，后续 tsconfig.test 检查未运行；本目录无报错 |
| `git diff --check` / 提交前 `git diff --cached --check` | exit 0 |

首轮 TAP 目标测试为 8 pass/72 fail：本 Writer 的模拟 CUID 错写为 26 位，导致上下文按预期拒绝；已将测试 fixture 改为有效 25 位 CUID，未放宽生产校验，随后上述 80 项全通过。定向 strict/lint 在最终文件上重跑通过。全 API 声明问题未通过越界构建/修改来掩盖；未运行全仓 build、跨库 AF 验收、PG/真实 HTTP/浏览器测试，未读取 root 私有 env。IT-002-D 由总控独占，本 Worker 未执行或替换成未知/无关门禁，未产生正式 CODE_VERIFIED 声明。

80 项覆盖 client/admin × 三动作的真实成功/失败、结果与原始错误引用、固定摘要和路径、禁止字段、恶意异常及允许/未知状态、非法资源与 opaque correlation 脱敏、上传返回 UUID、getter/proxy/继承 ID、防止泄漏列表项、同步/异步审计失败 503、无重试/无二次审计、成功/失败审计等待、bytes 不提前交付、输入快照、已发生上传不伪造回滚。替身测试证明执行顺序与数据投影，**不冒充 PG、文件存储或 HTTP 验收**。本轮为同一 Writer 自查，不冒称独立复核。

Git 的 status/diff/提交命令反复提示共享对象库 `objects/pack/._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` 的 non-monotonic index；本 Worker 未修复、删除或改动共享 Git 元数据。命令各自实际 exit code 如上。

## 总控接收与人工验收

1. 收到本 Worker 的明确 STOP 后，精确接收本目录候选；在既有 FilesModule providers/exports 加入 `FileAccessAuditService`，复用已有全局 PrismaService，绝不新增第二个 Prisma client/账本。
2. upload/list/download Controller 仅用 Guard principal 的真实 actorId、ConfigService 的 projectId、请求已核验的关联 UUID 和显式 id 构造输入。保留既有 origin/权限/文件 owner 操作，并把原操作作为 callback。下载必须 `const file = await audit.execute(input, () => files.download(...))` 完成后才能设置返回内容/`response.end(file.bytes)`；upload/list 同样 await/return execute。已有 delete 不属本次冻结动作，不自增能力。
3. 本 Service 只能审计进入 execute 的操作；Guard/pipe/interceptor 在 Controller 前拒绝的请求不具备此执行入口，不能据本单元测试宣称它们已经被覆盖。Controller 内需要覆盖的拒绝应由总控在保持真实 principal 的边界内放入 operation，不信任客户端 actor/namespace。
4. 总控审查公共审计安全投影是否需要精确支持本模块/动作/资源/固定模板；当前基线投影尚未放行 files，本 Worker 未越界修改，所以现有管理日志可能只显示脱敏占位，不能声称文件事件已可见。
5. root 独占串行运行真实文件 HTTP/DB、菜单登记及 IT-002-D；本派工所述已有 28 个 HTTP PASS 是总控既有证据，**不是本候选已接线后的通过证明**。确认成功/拒绝事件的 module/action/status、Admin/client 区别与 project/correlation，查日志无禁止内容；模拟审计持久化失败应收到固定 503，下载 bytes 为零，并核验操作可能已经发生的事实。

本 Worker 没有运行访问地址。数据库/schema、接口路由、页面、权限和存储行为在此候选中均无已装配变化；总控接线后唯一新增影响是上述 AuditLog 事件与审计失败时的 fail-closed 503。后续依赖为总控共享装配、公共读取投影审查、真实串行验收和正式门禁/队列记录，未宣称 865-174/父任务已接收或 Done。

提交标题逐字采用 `[IT-B4/F] 补齐底座文件访问关联审计`，仅暂存本目录七个新增文件；完整候选 SHA 在提交后回读并随 worker_done 交回，不写自身 SHA 到提交内。完成候选提交及交接后，本 Writer **STOP / RELEASED**，不再写入、不续跑、不 push，由总控接管共享集成。
