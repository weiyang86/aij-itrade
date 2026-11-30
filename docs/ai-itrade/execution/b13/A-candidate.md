# B13-A 企业知识共享复核与发布服务候选

正式标题：**IT-B13-A 企业知识共享复核与发布服务**；Linear865-232；Run `run_ea85fb033593`；Task `task_1f462d0f7311`；Dispatch `ctx_5d81397c9fcd`。

唯一 Writer 位于 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B13-KNOWLEDGE-SHARING`，分支 `weiyang86/ITRADE-B13-KNOWLEDGE-SHARING`，起始 SHA `2063b08e8d94d5f7b36f7a348b16bbc299962be5`。前置 `task_ae5bfa9b62fd` CODE_VERIFIED。只读 root `docs/ai-itrade/execution/b13/CONTRACT.md` C1（2026-11-30）；未写原 dev/Foundation。

## 本片差异与复用

仅新增 `apps/api/src/plugins/ai-itrade/knowledge-sharing/` 和本记录。目录包含精确 wire types、access/source/repository ports、DTO、Service、Controller、SQL metadata adapter、SQL proposal、局部 tsconfig/index 和目标测试。未改原 knowledge owner、原 Gate、公共认证/菜单/权限/路由装配、schema/迁移、registry、锁文件或环境。

直接引用基线原 `knowledge-application/evidence.ts` 的 `applicationEvidence/knowledgeLocations`、原 `AI_KNOWLEDGE_RETRIEVAL_POLICY` 和原 ClientAuth guards、browser-origin、exception filter、entry audit/no-store 合同；没有复制正文/版本、身份/会话/权限/审计、模型/向量/问答 owner。

metadata SQL adapter 只使用 Gate 提供的 `scope.tx`，保存原 document/version 引用、SHA256(UTF8 content)、用途、项目/企业/Workspace、作者/申请人/审核者/操作者、时间、决定、独立发布状态及哈希幂等记录。无正文、答案、检索块、Token/Job/Run/cost 表或第二套数据库客户端。`schema-proposal.sql` 仅建议，未执行。

## 冻结 wire 与状态

2026-11-30 已通过 `msg_ec07b28f2f10` 向 root 发送 `types.ts/ports.ts`，请转 B；主要路由保持 C1/派工原样，base 为 `/client/plugins/ai-itrade/knowledge-sharing`。

| 接口 | 输入 | data 类型 |
| --- | --- | --- |
| GET sources | enterpriseId/page/pageSize | SharingPage&lt;SharingSourceMetadata&gt; |
| GET requests | enterpriseId/queue=mine或review/page/pageSize | SharingPage&lt;SharingRequest&gt; |
| POST requests | enterpriseId/documentId/sourceRevision/purpose/idempotencyKey | SharingRequestDetail |
| GET requests/:id | enterpriseId | SharingRequestDetail |
| POST requests/:id/decision | enterpriseId/expectedRevision/decision=approve或return/reason | SharingRequestDetail |
| POST requests/:id/publish | enterpriseId/expectedRevision/idempotencyKey | SharingRequestDetail |
| POST requests/:id/withdraw | enterpriseId/expectedRevision/idempotencyKey/reason | SharingRequestDetail |
| GET published | enterpriseId/page/pageSize | SharingPage&lt;SharingPublishedItem&gt; |
| POST query | enterpriseId/query | SharingSearch（词项证据，无答案） |
| GET publications/:id/source | enterpriseId/query | SharingPublishedSource |

原 success envelope/CID 由 host 提供，Controller 保持 `private, no-store`、`nosniff`；POST 均重用原 browser-origin 校验。未知字段、客户端作者/角色/project/Workspace/正文/digest/reviewer 全部拒绝。原资料 ID 接受基线 cuid 格式，业务申请/发布 ID 为 UUID。page 默认 1、pageSize 默认 20（最大 100），query 最大 500 字符/2000 字节，purpose/reason 最大 1000 字符/4000 字节，幂等 key 沿原 1–128 字符合同。

申请初始 `pending/revision=1`；一次决定变 `approved` 或 `returned/revision=2`；首次发布变 request revision=3；撤回变 4。`expectedRevision` 始终指申请 revision。相同 reviewer+expectedRevision=1+decision+reason 自然重放返回当前申请，其他陈旧/不同决定 409。退回申请需新 key 重新申请。

publication 独立：首次 `published/current=true/revision=1`，替换旧发布只将旧 publication `current=false/revision+1`，保留旧准确引用；撤回 `withdrawn/current=false/revision+1`。批准不等于发布成功。一个 request 最多发布一次，撤回后重新共享须新申请；旧申请撤回不影响新发布指针，也不恢复更旧发布。

同 apply key 异 payload 409，同 key 重放不重置决定/发布/撤回状态；原新私有 v2 不妨碍 v1 自然重放或已发布版本读取。发布/撤回 key 在 actor/项目/企业/Workspace/动作内唯一，异申请或异 revision/reason 409；双提交先按 key、document 串行，再按申请 CAS。旧发布仅在准确已批准版本成功读取和 digest 核验后切换；任何状态写入/原审计异常均由同一 Gate tx 回滚。

## root 必须实现的端口与锁

- `ITRADE_KNOWLEDGE_SHARING_ACCESS`：适配原 BusinessAccess，固定 `enterprise-knowledge.sharing-{sources,apply,mine,review,read,decision,publish,withdraw,published,query,source}`。现有成功/失败审计、真实 session/member/grant、project/双插件 lifecycle 及企业/Workspace 归属均在同一原事务前后和提交前重检；不建立假 ScopedRecord 或第二个 Gate。列表路由的入口拒绝审计 descriptor 固定 `sharing-mine`，成功业务事件由 Service 根据严格 queue 固定为 `sharing-mine` 或 `sharing-review`，root 核对原入口拒绝白名单。
- scope 提供服务器解析的 `projectId/enterpriseId/workspaceId/memberId/permissions` 和原 tx；Service 只使用当前实际 claims，不借作者身份。权限为原 `workspace.knowledge.manage/query` 与显式 `plugin.ai-itrade.enterprise.operate`、新建议 `plugin.ai-itrade.knowledge-sharing.review/publish`。角色名不授权。sources/mine/本人明细需 manage；申请需 operate+manage；review queue/审核者明细/决定需 operate+review 且非作者/申请人；publish/withdraw 需 operate+publish+manage 且本人为作者或申请人；published/query/source 需 query。
- `ITRADE_ORIGINAL_KNOWLEDGE_SOURCE`：原 owner 的同事务适配，完整签名在 `ports.ts`。`listManageable` 只列本人原 manage 下可申请的当前保存元数据；`readCurrentForApply` 要求本人当前 revision，active/not-deleted；`readVersion` 按 request-review 或 live-publication 的明确准入读取准确不可变版本，重验原 app/enterprise/Workspace/author 和当前源状态。返回原 title/content/digest/savedAt，不能调用原 public 方法另开事务，也不能使用 `visibility=all`。已发布 v1 不要求原 currentRevision 仍为 1，私有 v2 不泄漏；停用/删除/撤回/旧指针 URL 均失效。
- 绑定 `ITRADE_KNOWLEDGE_SHARING_REPOSITORY` 为本片 `SqlKnowledgeSharingRepository`（或满足同一严格合同的真实 adapter）。缺任一 provider 不可启用，不提供生产 memory/default allow。
- 锁顺序：原 lifecycle/enterprise/member/session/RBAC/source → mutation idempotency advisory → document advisory → request/publication。root 从 request/publication 解析真实 document 后先锁原来源，再进入业务锁；多来源按 document ID 排序。sourcePort 在 document advisory 前只读 metadata 准入，不得提前保留 metadata `FOR SHARE` 行锁造成升级死锁。Service 在 document advisory 后重读申请/发布指针，锁持有到 Gate 审计/提交。
- SQL candidates 先过滤本 scope、approved/current/published、原 application/enterprise/Workspace/作者、active/not-deleted 和准确 version FK，再用 501 metadata sentinel 检测溢出；超过 500 直接拒答且不读正文，否则最多读 500 原版本后调用原证据函数。published 分页只读取本页正文做原 owner 重验，输出仍仅元数据。原私有资料不占共享候选窗口。

## 验证与实际影响

独立本 Worktree `pnpm install --offline --frozen-lockfile --ignore-scripts`，没有共享 node_modules；Node 24.21.0、pnpm 10.0.0。`node scripts/prisma-schema.mjs generate` 为既有编译命令，代码显式清除凭据/不读 env，用端口 1 占位 URL，不连接数据库。

最终目标命令（仓库根）：

```sh
TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/knowledge-sharing/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/knowledge-sharing/knowledge-sharing.test.ts
pnpm exec tsc -p apps/api/src/plugins/ai-itrade/knowledge-sharing/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/plugins/ai-itrade/knowledge-sharing --max-warnings=0
git diff --check
```

目标测试覆盖 DTO/字段越权/真实 cuid、来源元数据白名单、缺 provider、作者/申请人自审、review+operate AND、无权限/跨企业/失效成员、claims/tx 不切换、自然幂等/重复并发/CAS、准确 version/digest、未批/仅批准不可 query、私有 v2 保旧 v1、失败发布回滚、撤回/停用/删除/原 source 拒绝、原审计失败回滚及内容不返回、500 窗口、原真实 UTF16 locations、Controller route/cache header 和 SQL 参数/顺序/不在 poisoned tx 恢复。测试使用显式事务替身，不证明 PostgreSQL 锁行为或真实 owner 联调。

最终 **目标测试 38/38 通过、0 fail/skip；局部 strict 与定向 lint 均 exit 0**。首次测试命令预加载路径误用 `apps/api/node_modules`（本仓 hoisted 安装在根目录），已改原 `ts-node/register`；strict 首次发现 output 联合类型及测试 DTO 泛型推断问题，已修复。不得将早期失败或单元替身表述为正式验收。

继承的共享 Git object DB 在 status/diff 输出 `._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx non-monotonic index` 诊断，命令仍 exit 0、HEAD 正常读回；未修改/修复原 object DB，候选提交 SHA 以最终交接回读为准。

未执行数据库、HTTP、模型、页面或重型构建，未读取私有凭据；原 Foundation 未写入。当前无新增可访问服务地址，Controller 未注册。未运行 `verify:task`：本片 Worker 禁止写 registry/正式队列，root 注册后执行正式验收。

## 接收与人工验收

root 审查 SQL 建议后接管 schema/迁移/原知识 owner 安全版本读取/原 Gate/DI/公共接线/权限登记；只给合成 client0（申请发布）、client1（独立复核）、client2（query）最小真实 grants。使用隔离目标保护后的真实测试库，串行验证原审计故障、双提交/锁等待/撤权、同 key 冲突、私有源旁路及旧发布指针；不可用这些 unit substitutes 冒充联调。

人工路径：client0 保存原 v1→申请→刷新/重登；client1 在准确 v1 明细独立复核；client2 在发布前不可检索；client0 发布后 client2 获取原证据/位置；保存私有 v2 保持 v1；验证 v2 未批/发布失败仍保 v1、成功切换旧 URL 失效、撤回或原源停用/删除即时拒绝。再测每端点 401/403/404、跨企业/自审/撤权/失效成员、no-store/CID、成功/拒绝审计及实际页面（由 B/root）。

未实现完整共享问答、原 question 保留期/发布引用复检接线、向量索引/KB01 或原父136/135/132完成承诺；root 若接共享问答，必须在原 owner 保留答案/Job/Run/Trace/cost及七天保留期，提交前与历史每次读取重验 release/version。本片不改变这些硬前置。

候选交接后明确 **STOP**，仅候选交付，等待 root 接收/真实验证和负责人 OWNER_CHECK_PENDING；不改 Linear Done/正式队列、不 push、不自动续片。
