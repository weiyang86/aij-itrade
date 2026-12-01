# IT-B18-A 企业业务审计授权查询

Issue `865-261`；候选实现，未作真实集成验收，不是 CODE_VERIFIED，负责人状态仍为 OWNER_CHECK_PENDING。

- Run `run_ea85fb033593`；Task `task_4706ad11166c`；Dispatch `ctx_275409e098fd`；Writer `term_127e591f-c8c6-4c27-b6b5-fe730d527bcf`，独立完成，无子代理。
- Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B18-AUDIT-API`；分支 `weiyang86/ITRADE-B18-AUDIT-API`；起点 `af3a0bb72eb050cc6fd2636d03a192673ebac298`，开写前干净；未切换分支、未改 dev。
- 先读 root `.artifacts/itrade-test/B18-common.md`、本仓 AGENTS、B17 A/CONTRACT 和本次原 owner 源码；接到总控 `msg_2475c6c6547b` 后保持 shared 写入独占。
- 候选 `noSHA`：正式 registry/verify:task、队列和最终 Git 提交属于 root，本候选没有自行把未集成卡提交成已验证。精确可应用 patch 位于 `/tmp/itrade-b18-a-candidate.patch`，仅包含下述新目录及本文；root 也可直接精确接收本 worktree 这两处新增文件。

## 实际差异与来源

只新增 `apps/api/src/plugins/ai-itrade/enterprise-business-audit/` 和本文。原 owner 文件、权限声明、宿主/路由登记、schema/迁移、registry、队列、manifest/lock、环境与正式 RUN 均未修改。

| 文件 | 实际能力 |
| --- | --- |
| `contracts.ts` / `owner.port.ts` | 固定四 kind → 原 AdminBusinessAccess domain permission；唯一 root 注入端口，没有默认 provider、身份/授权/审计实现 |
| `dto.ts` | 输入键白名单、准确 ID/CID、success/failed、显式时区、UTC 规范化、[from,to)、默认7天/最多90天、page1..10000/pageSize1..50 |
| `queries.ts` | 给**原 AuditQueryService**执行的纯参数化 SQL，固定事件/资源类型/原表映射；列表和详情相同 eligible CTE |
| `serializer.ts` | 安全 row/page/directory 投射，复验 kind/enterprise/time/status/object/CID/事件白名单；无原文 JSON 扩散 |
| `enterprise-business-audit.service.ts` | 校验、原 owner 事务回调和安全序列化；不自行查库、开事务、写审计或返回流 |
| `enterprise-business-audit.controller.ts` / `index.ts` | 12个静态端点，原 Guard/filter/权限 metadata；不自行包 envelope |
| `generate-contract-samples.ts` / `contract-samples.json` | 实际 DTO/serializer/原 TransformInterceptor/原异常 filter 生成的四kind非空、空、越页、详情、failed详情及错误样本 |
| `enterprise-business-audit.test.ts` / `tsconfig.json` | 13项目标检查及 strict 入口 |

定向复用基线原 `audit-log/audit-query.service.ts`（原平台默认 null workspace）、`admin-ledger/{access.port,queries,admin-ledger.service}.ts`、`admin-campaign-leads/{queries,contracts}.ts`、`admin-access/{types,admin-business-access.service}.ts`、`business-access/business-access.service.ts`、`leads/leads.service.ts`。会话、SysUser、RBAC、企业 grant、当前企业/对象、AuditLog 都仍是原 owner；未读写 Foundation 原仓，未复制账本或日志。

## 冻结 wire 合同

Base `/api/admin/plugins/ai-itrade/business-audit`。四种字面路径分别是 `marketing-task`、`trade-document`、`marketing-campaign`、`marketing-task-lead`，每种有 `GET /<kind>/enterprises`、`GET /<kind>`、`GET /<kind>/:id`；没有动态 kind 路由或 export。

- 全部静态 handler 通过 class `@Permissions('admin.log.read','plugin.ai-itrade.business-audit.view')` 与 handler 对应的**唯一**原 domain `@Permissions(...)` 合取。原 global AdminAuthorizationGuard/PermissionsGuard 合并 class+handler metadata；没有 AuthenticatedAdmin 逃逸。
- Directory 不接收查询参数，返回 `{projectId,enterprises:[{id,name,synthetic}]}`。
- List/detail 使用同一查询参数：必填 enterpriseId，可选 resourceId、correlationId、status、from、to、page、pageSize。详情 `:id` 是 **AuditLog.id**；额外同范围过滤不匹配必须404。默认页1/20；时间默认 `[to-7天,to)`，未传to用当前时间。
- `resourceId` 精确匹配**原 AuditLog.resourceId**；不转换为 source.recordId，不做 CID 关联、模糊匹配或并集。活动的原 resourceId 可能为 task ID，而 source.recordId 是经过原表与原 metadata 关联后的 campaign ID。UI 应显式区分两者。
- List `{items,total,page,pageSize,scope:{enterpriseId,kind,from,to}}`，详情直接返回相同安全 row。row 字段严格为 `id,createdAt,module,action,status,actor,resourceType,resourceId,correlationId,source`；actor `{id,identityType}`；source `{kind,recordId,enterpriseId,available}`。当前 SQL 仅返回当前真实映射存在的 source，故 available=true；找不到映射的事件不返回。
- `actor.identityType` 当前全部 `unclassified`；历史 AuditLog.userId 混合 owner，严禁按邮箱、名字、ID格式或两个身份表碰巧存在推定。无效 actor ID 置 null，不返回 username/email。
- 无 `requestSummary`、before/after、message、headers、contacts、stack、rawPrompt、原自由文本或文件内容。metadata 只在 SQL 内用于 project/enterprise/CID/准确对象关联，未选择到 wire。
- 原全局成功 envelope `{success:true,data:<payload>,message:'ok'}`；失败使用原 ITradeExceptionFilter（400/401/403/404/503安全码）。缺失详情的原404安全码仍是 PLUGIN_DISABLED，没有擅改全局错误合同。

早期 producer 通知 `msg_a25f4183a2ea` 已发 root 供 B 消费；样本入口 `byKind[kind].{list,empty,paged,detail,failedDetail,envelopes}`、`envelopes.directory`、`errors`。样本为合成安全数据经实际生产代码生成，**不是 DB/HTTP 验收证据**。本候选 wire 冻结后没有再改形状。

## 准确事件范围

原 `audit_log.created_at` 为 TIMESTAMP(3)，SQL 用 `AT TIME ZONE 'UTC'` 转为绝对时间，与 bound `::timestamptz` 作 `[from,to)` 比较。每条事件必须同时满足：module=ai-itrade-business、原 Workspace、原 project/enterprise metadata、success/failed、该 kind 固定 actions/resourceTypes，以及原记录 → 企业 → Workspace 的真实映射。缺少这些原 writers 已提供的 metadata 的历史行不纳入，不能退化到 workspace-only。

| kind | 允许资源/动作和原 authority |
| --- | --- |
| marketing-task | 仅原 marketing-task resourceId → active ScopedRecord → MarketingTask；create/read/update/versions/export、generation/result、collaboration固定后缀 |
| trade-document | 仅原 trade-document resourceId → active ScopedRecord → TradeDocument；create/read/update/versions/download、report/recognition/analysis、精确pdf-read/pdf-source、collaboration固定后缀 |
| marketing-campaign | 原 marketing-task resourceId 与原 campaign.source_record_id 一致，且原 metadata.campaignId=原 campaign.id，限定 campaign/read/update/version/review/publication item动作；另原 campaign-publication resourceId → 原 publication → 原 campaign 的 lead-submit事件 |
| marketing-task-lead | 原 marketing-task resourceId=原 lead.source_record_id 且 metadata.leadId=原 lead.id 的 lead-read/update；或 resourceType=marketing-task-lead 且resourceId=原lead.id的lead-follow-up；全部再核对原campaign/publication/parent/enterprise/Workspace关系 |

准确数组以 `BUSINESS_AUDIT_ACTIONS` / `BUSINESS_AUDIT_RESOURCE_TYPES` 为准，新增 writer 必须显式补映射与测试。未把 campaign/lead 事件并入 task kind；未把同 publication 或同 CID 的 lead-submit 推断到任意 lead（原 submit 日志没有准确 leadId）。没有准确对象关系的 list、campaign-create、pdf-preview/list 等集合事件不纳入；无来源证明的 related child ID 不伪造。Admin ledger/access-review/本查询访问事件及公共访问事件全部不在 eligible 模块/动作内，故本次审计写入不会递归混入列表或改变其 total。

## Root 共享修改建议（未写入）

1. 注册唯一 `ITRADE_ENTERPRISE_BUSINESS_AUDIT_OWNER`、`EnterpriseBusinessAuditService` 和 Controller；开启原 plugin 宿主，加入一个新 plugin permission `plugin.ai-itrade.business-audit.view`，保留已有 `admin.log.read` 和四 domain permissions 的原 owner。权限/菜单不制造通配或 union 语义；目录选择同样要求全部权限和显式企业授权。
2. 在**原 ITradeAdminBusinessAccess**内部给现有实现增加仅 root 可选的 businessAudit 检查模式，默认关闭，不改变原 run/directory 行为。该模式在原入口、每次 assertScope、原审计写入后/返回前和 directory 空结果路径都通过原 `PermissionsService.authorizeInTransaction(tx,actorSysUserId,[admin.log.read,plugin.ai-itrade.business-audit.view])` 断言两项；原 domain permission 和 enterprise grant 检查完整保留。不要把两项审计权限仅放外部独立事务，不传客户端权限数组，不嵌套原 Gate。Directory 当前不提供回调，必须在原 directory transaction 内补这对固定权限的入口/出口检查，不能在 await directory 前后另开事务冒充 same-tx。
3. runtime port `run(request,{kind,enterpriseId,action},callback)` 选择 `BUSINESS_AUDIT_KINDS[kind].permission`，调用上述原 Access 的受保护事务并把原 scope 传给 callback。调用原 selection 时使用 collection `action:'list'`，**不把 AuditLog.id 作为业务 recordId**；实际业务对象归属由下面固定 SQL 限定。端口 action=detail 是审计读语义，不要求造一条 ScopedRecord。
4. **原 AuditQueryService**增加 `listEnterpriseInTransaction(scope,kind,q)` / `detailEnterpriseInTransaction(scope,kind,q,id)`；只接受本卡 typed scope/query，不接受任意 where/workspace/operators。原权限服务同 tx 再核对两 audit permissions，执行 `scope.tx.$queryRaw<AuditOwnerPage[]>(businessAuditListSql(...))` 或 `scope.tx.$queryRaw<AuditOwnerRow[]>(businessAuditDetailSql(...))`，返回前重验。List 必须恰一 page 行；detail 0行→null、1行→该行、多行→503。Query SQL 和 serializer 均不写库。**原平台 list/detail 及 workspaceId:null 默认不得修改**。
5. runtime port `listInTransaction/detailInTransaction` 只转发上述原 Query owner 方法；directory调用原 Access 的 audit 模式。Service 在 callback 内序列化，直到原 Access 的权限/会话最终重验与成功审计 commit 完成才 resolve；任何审计写入/失败审计失败均不得带业务 DTO 返回。Guard/DTO拒绝沿原入口审计记失败；当前静态 entry metadata 复用原 ownerKind/domain permission/action:list，不增加自己的 audit writer。
6. source.available 只表示原 authority 映射现存且本次审计查询已授权。跳回原任务/贸易/活动/线索 API 必须重新验证该目标原 permission、enterprise grant与当前对象，不能信任这个布尔值作为 target API 授权，也不能借 lead permission 取 campaign body。
7. root 登记正式 verify:task，串行真实成功/拒绝验证、队列更新、正式原名本地提交及接收。下游依赖引用真实集成 Task ID，不引用本候选作为完成。

## 验证与限制

本机 Node `v24.21.0` / pnpm `10.0.0`，独立 `pnpm install --frozen-lockfile --ignore-scripts`，未共享 node_modules/uploads。执行原 `node scripts/prisma-schema.mjs generate`，只编译 schema，脚本清除凭据且固定127.0.0.1:1、不加载 env、不连接数据库；仅构建测试所需 `pnpm --filter @aij/contracts build`。

| 命令 | 结果 |
| --- | --- |
| `TS_NODE_PROJECT=apps/api/tsconfig.json node -r ts-node/register apps/api/src/plugins/ai-itrade/enterprise-business-audit/generate-contract-samples.ts` | PASS；实际生成冻结JSON |
| `TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/enterprise-business-audit/enterprise-business-audit.test.ts` | 13/13 PASS |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/enterprise-business-audit/tsconfig.json` | strict PASS |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/enterprise-business-audit --max-warnings=0` | PASS |
| 精确新增差异 whitespace/`git diff --check` | PASS |

真实使用生产 DTO/SQL builder/serializer/service、原 global AdminAuthorizationGuard/PermissionsGuard 的 metadata合取和拒绝流程、原 AuditQueryService平台null过滤、原 envelope/error filter。原 Jwt 与 PermissionsService transport/DB、端口内会话/grant/permission重验/审计commit为单元替身；SQL scope检查为语句和值结构断言，没有执行SQL，**不证明真实数据库归属、并发撤权或原子性**。测试覆盖四kind共同scope、精确对象/CID、同企业不同对象、任意where/workspace注入拒绝、90天/7天边界、元数据投射白名单、actor不猜邮箱、失败关闭、empty/越页/详情和producer JSON可再生。

初次 preload 误用了不存在的 `./apps/api/node_modules/ts-node/register` 失败后，按本仓实际 hoisted `-r ts-node/register` 修正；lint首次检出 control-regex，改为字符码检查后通过。Git继承 AppleDouble `._pack-*.idx non-monotonic index` stderr，未修改/删除共享Git对象；状态/HEAD/remote成功可读。没有掩盖失败或清理他人文件。

NOT_RUN：正式 verify:task、真实HTTP/DB、真实拒绝审计/并发撤权/事务失败、页面/浏览器、全仓历史测试与重型build。未启动访问地址，没有新数据表/迁移/数据库写入，没有模型/付费/外部业务调用、Foundation写入、push/发布。

Root人工接收应验证：按四kind分别授权三permission+grant读取目录/列表/详情；独立撤掉每项审计权、domain权、enterprise grant、禁用会话都拒绝；同Workspace的另一enterprise/另一project/CID/对象不泄漏，详情不能绕过列表时间/status/object/CID；from包含/to排除与90天边界；force原成功审计/失败审计失败无业务响应；本请求访问审计不会混入total；点击source走原目标API重验。不存在当前source映射的历史事件应继续不返回，不能改成workspace-only兜底。

Writer：发送 worker_done 后明确 **STOP / released**，不再写入；共享桥接、真实校验和正式提交交 root。

## Root精确接收

2026-12-01：已核对明确STOP、进程退出及席位释放，按独立目录接收精确patch（SHA256 e74e285cfa88098ad5acc25c910cc34753dea816db0cde3919a7181fb4d65f47）。正式IT-044-B `run-e5hMT6` PASS：13项原全局守卫/查询/生产样本检查、局部strict、定向lint。原owner桥接仍由M1卡独占。真实HTTP `B18-audit-http.json` 63请求PASS，四类型SQL复算、平台null-workspace隔离、独立撤权及审计写失败不返回DTO。原生页面及最终同HEAD服务由M卡验收，当前不冒称负责人正式接收。共享registry两条登记与owner装配留M1精确提交，不混入此候选卡。
