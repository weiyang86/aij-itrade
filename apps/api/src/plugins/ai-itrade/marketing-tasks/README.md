# IT-B6-B 营销任务创建保存版本与重登恢复闭环

候选实现，未装配、未开放 HTTP。Linear 865-180（141 独立功能卡）；基线 `e6917136fd272e1f0ce043a5efdb0509a291f923`。仅本目录和 Web `marketing-workbench/` 写入；未修改 Foundation、共享 guards、schema、migration、registry、环境或数据库。

## 冻结合同与 root 的迁移建议

下列为 **root 审定执行的建议 SQL**，Worker 没有创建或运行迁移。基础归属表/成员表沿用现有 owner；没有在任务表复制 project、enterprise、owner、assignment 或角色。

```sql
CREATE TABLE ai_itrade_marketing_task (
  record_id TEXT PRIMARY KEY REFERENCES ai_itrade_scoped_record(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  draft JSONB NOT NULL CHECK (jsonb_typeof(draft) = 'object'),
  step INTEGER NOT NULL CHECK (step BETWEEN 1 AND 4),
  updated_by TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE ai_itrade_marketing_task_version (
  record_id TEXT NOT NULL REFERENCES ai_itrade_marketing_task(record_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  draft JSONB NOT NULL CHECK (jsonb_typeof(draft) = 'object'),
  step INTEGER NOT NULL CHECK (step BETWEEN 1 AND 4),
  actor_member_id TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (record_id, revision)
);
```

版本表 PK 可支持指定 record 倒序读取；列表复用已有 ScopedRecord scope/status 索引和 task PK，root 应按真实数据评估额外索引，无需预先新增泛用索引。版本只插入、不修改；创建时 revision=1，初始任务与第一个版本同事务。版本超过 1000 条时接口明确 503，不截断冒充完整历史；若业务规模需要，后续独立增加版本分页。

`business-access.port.ts` 仅声明冻结结构端口 `@Inject('ITRADE_BUSINESS_ACCESS')`，root 将 A 的唯一 gate 绑定到此 token。`run` 必须先验证身份、已验收邮箱、企业、操作/导出与记录范围，再调用 callback，并在 **同一个 scope.tx 中成功持久化现有 AuditLog、提交后才 resolve**。B 不复制角色或审计实现。

锁顺序：A 的身份/成员/授权锁 → ScopedRecord → task；更新先用范围与 owner/assignment 谓词锁 ScopedRecord，再 `UPDATE task ... WHERE revision=expectedRevision RETURNING revision`（获得 task 行锁），零行即 409；成功一行才插版本并改原记录 title。其他涉及同一记录的实现也必须遵守此顺序；A 对 operate 记录应直接 FOR UPDATE，不能先 FOR SHARE 再在 callback 升级，以免并发锁升级死锁（root 已回信确认 A 实现符合）。更新不更改 enterprise、owner、source 或 assignment。新增 UUID、source_key/source_ref、project/enterprise/member/synthetic 均来自服务端。所有 SQL 使用 tagged 参数，没有客户端 SQL 拼接或未生成 delegate。

列表在单条 SQL 中计算 total/page，普通 user 即使收到 enterprise visibility 也强制 owner/既有 RecordAssignment 过滤。详情、更新、版本、导出均调用 gate 并带 recordId，SQL 同样复核原记录范围。成功审计事件为 `marketing-task.list/create/read/update/versions/export`。

## API 与装配

root 在现有 RuntimeModule 注册 `MarketingTasksController`、`MarketingTasksService` 与 A gate provider，复用当前配置、认证/插件 guards。现有 `ITradeExceptionFilter` 尚不允许 409：root 需在共享 filter 串行补上固定安全的冲突码和 correlationId，不能将 revision 冲突映射成 503。其余错误继续使用现有统一信封；不要记录/回显 draft 正文。

路径 `client/plugins/ai-itrade/marketing-tasks`（部署 `/api` 前缀后 Cookie `/api/client` 可用）：

| 方法 | 参数 | 结果 data |
| --- | --- | --- |
| GET | enterpriseId, page=1, pageSize=20（上限100） | `{items,total,page,pageSize}` |
| POST | `{enterpriseId,draft,step}` | task（revision=1） |
| GET :id | enterpriseId | task |
| PATCH :id | `{enterpriseId,expectedRevision,draft,step}` | task（revision+1），过时409 |
| GET :id/versions | enterpriseId | 保存版本倒序数组 |
| GET :id/export | enterpriseId | `{format:'ai-itrade-marketing-task/v1',exportedAt,task}` |

Task 包含 `{id,enterpriseId,ownerMemberId,revision,draft,step,createdAt,updatedAt,synthetic}`。Version 包含 `{revision,draft,step,actorMemberId,createdAt}`。所有详情元数据来自 ScopedRecord JOIN。导出是已保存输入快照，不是模型产物；Controller 在 gate 事务/audit 完成后由原响应流程发送 JSON 信封，无提前 `response.end` 或 stream。

Controller 复用 strict ValidationPipe（whitelist/forbidNonWhitelisted/transform）与 `requireBrowserOrigin`，POST/PATCH 必须 Origin 精确等于 config.webUrl 且非 cross-site。Service 再校验直接调用，拒绝多余字段、企业不一致、无效/重复/超量选项、非法步骤/revision。选项等价复用 B5 冻结值，产品 trim 后 1–70 字；语言顺序保留。没有开放业务模型生成、发布、线索或图像能力。

## 验收与交接

独立依赖 `pnpm install --offline --frozen-lockfile` 通过，Node 24.22.3 / pnpm 10.0.0；仅针对当前 schema 生成本地 Prisma Client，没有连接数据库。目标 API 11 项、Web 22 项（B5 9 项+B6 13 项）、两处局部 strict、定向 eslint 与 diff 检查通过。API 单元测试记录实际 tagged SQL 调用与参数、锁/写入顺序、rowCount 和409、服务端验证、owner/assignment 谓词及导出等待 gate commit；它们不执行 PostgreSQL，也不能代替真实事务回滚/并发证据。

```sh
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm install --offline --frozen-lockfile
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec prisma generate --schema apps/api/prisma/schema.prisma
PATH=/opt/homebrew/opt/node@24/bin:$PATH TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/marketing-tasks/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/marketing-tasks/marketing-tasks.test.ts
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec tsc --noEmit --project apps/api/src/plugins/ai-itrade/marketing-tasks/tsconfig.json
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec tsc --noEmit --project apps/web/app/ai-itrade/_components/marketing-workbench/tsconfig.json
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec eslint apps/api/src/plugins/ai-itrade/marketing-tasks apps/web/app/ai-itrade/_components/marketing-workbench --max-warnings=0
git diff --check
```

真实 PG/事务回滚与并发、HTTP 信封/Origin/401/403/409、1440/390 页面/键盘、正式 `verify:task` 由 root 串行执行；Worker 未启动服务、没有已运行访问地址。手工需覆盖创建→刷新/重登→列表选中→恢复输入/步骤→修改保存 revision+1→检查历史未变；过时409保留输入；无 operate/跨企业/未指派 user 拒绝，独立 export 权限拒绝与允许，AuditLog 写失败时无成功数据/导出。Worker 没有运行 migrate、seed、DB check 或复制凭据，也没有 lint/build 全库。

Git 读取/提交持续报告共享 pack 的 AppleDouble `._pack-*.idx` non-monotonic index 警告，Worker 未修复共享 .git；工作区隔离与候选提交回读需核对命令真实退出码。精确候选 SHA 通过最终 Orca worker_done 交付，不在提交中自引用。

Writer：Run `run_ea85fb033593`，Task `task_97bf4f67fbbd`，Dispatch `ctx_75f7804dde46`；注册目录 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B6-MARKETING-TASKS`，分支 `weiyang86/ITRADE-B6-MARKETING-TASKS`。候选不代表正式接收，最终交接后明确 STOP，root 按卡接收装配。
