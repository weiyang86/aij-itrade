# IT-B11-C 活动留资与授权线索跟进导出

状态：CANDIDATE_READY / Writer C STOP（交回候选，不代表 CODE_VERIFIED、正式 Done 或负责人接收）。

- Linear865-215；Task `task_7f0669cc67d8`；Dispatch `ctx_b7f401cba5a9`；Run `run_ea85fb033593`；唯一 Writer C，无子 Worker。
- Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-LEADS`，分支 `weiyang86/ITRADE-B11-LEADS`，起始 SHA `b4e6c0bf523b7fd1b4bb2220fef7345da11ac977`；开发前置 `task_7ff5d61fd112`。
- 本地候选提交标题逐字为本文标题；最终 SHA 以 worker_done 回执为准。没有 push、改正式队列或父卡依赖。root 接收后执行正式 `verify:task` 与真实集成。
- 开工定向阅读主仓 B-spec/CONTRACT 与 B worktree 最新 `campaign-publication.ports.ts`、SQL、withPublished 锁顺序；未写 B/A/D、原 campaigns、Gate、共享类型、路由、host、schema/migration、registry、锁、env。

## 本次新增与复用

只新增本记录与 API `apps/api/src/plugins/ai-itrade/leads/**`、Web `apps/web/app/ai-itrade/_components/leads/**`，共 18 个文件。API：ports、严格 DTO、service、两个 Controller、CSV 编码、SQL 提案、局部 tsconfig、16 项测试；Web：types、原 SDK adapter、受控状态、两个组件、index、局部 metadata CSS、tsconfig、15 项测试。

沿用上述起始 SHA 已迁入的 `marketing-tasks/business-access.port.ts` token/BusinessScope、enterprise DTO/id 校验、原 ClientRequest、认证 Guard/插件 Guard、browser-origin 校验、ITradeExceptionFilter 与 entry-audit 元数据。Web 直接复用现有 `campaign-workbench.module.css` 外壳/表单/键盘焦点/窄屏布局，以及原 ClientApi 和 `_host/side-effect-fence.ts`；CID 使用原 `_host/adapters.ts` 的每请求 UUID/Header/错误关联模式。收到宿主 dl 样式提醒后，仅在 leads 局部 CSS 显式单列重置，不改 globals。现成 iTrade 导出为 JSON，定向查找未发现可复用 CSV 导出编码，因此仅补本业务 CSV 转义/公式中和函数。没有读写 Foundation 或新增通用后台/权限/会话/限流实现。

## root 精确装配合同

1. 注册 `LeadsService`、`LeadsController`、`PublicLeadsController`；没有候选 module 或路由装配。内部基址 `/client/plugins/ai-itrade/leads`；公开 POST `/public/plugins/ai-itrade/campaigns/:slug/leads`。
2. `ITRADE_PUBLISHED_CAMPAIGN` 绑定 B service 的 `withPublished(request,slug,operation)`，须保留 `this`（useExisting/工厂绑定）。本目录结构完全兼容 B 最新 PublishedCampaignScope：tx/projectId/enterpriseId/workspaceId/publicationId/campaignId/sourceRecordId/sourceOwnerMemberId/synthetic/template/publishedAt。C 不伪造 ClientRequest/ClientMember，不从访客读取归属，不自行开第二事务，INSERT 仅在 B 已校验/加锁的 callback 中执行。B 公开有效性与撤回串行检查继续归 B/root。
3. `ITRADE_LEAD_RATE_LIMIT` 必须提供原限流 owner 的 `assertAllowed(request):Promise<void>`；C service 在 B public access 前调用，没有内存 fallback。request 原对象原样传递，root 可读取真实 IP/headers；429 直接向上传递，没有自动 retry。
4. `ITRADE_BUSINESS_ACCESS` 同事务扩展 selector：`{enterpriseId,kind:'marketing-task',event:'marketing-task.lead-list'|'marketing-task.lead-export'}` 为 collection；`lead-read`/`lead-update` 必须有 `leadId`，不能接 browser parent/campaign/publication 字段。root 从真实 lead JOIN publication 解析 source_record_id，并按原 parent ACL 返回 `scope.recordId`；再保留原授权前后检查、锁、AuditLog 和会话时效检查。action 映射 list/read=view，update=operate，export=原 export。禁止为普通用户新增 export 权限或把 lead 当新 ScopedRecord/任务/分派真值。
5. 复用原失败审计元数据时，`leadId` 对应 Controller params `id`；root 扩展原选择器、事件词汇与解析。单项 service 也要求原 Gate 返回 parent，否则 503。所有 collection SQL JOIN 原 r.owner_member_id/ai_itrade_record_assignment 当前真值，按 project/enterprise/workspace 准确匹配，不保存旧 owner 绕权；已撤回 publication 的过去线索仍可在原 parent 授权下查询/更新。
6. SQL 提案需在 B publication 表之后由 root 审查并迁移。本 Worker 未执行 SQL。表 `ai_itrade_lead` 精确引用 publication/source_record/project/enterprise/workspace/campaign；不新增匿名 MemberUser 创建者。`ai_itrade_lead_change` 为 append-only，revision>=2，actor 为真实原 MemberUser；trigger 保护联系人/归属不可变与 head/history 一致性。没有向原 schema、migration 或 registry 写入。
7. Web 从本目录 index 导入 `LeadManagementPanel({enterprise,sessionKey,permissions:{view,operate,export},api,onExport})`、`PublicLeadForm({slug,api})`、`createLeadApi(existingClientApi,sameOriginalFence,onDenied)`、`createPublicLeadApi(existingPublicClientApi)`。公开表单作为 B 标准模板 children 放入已实际验证的公开页面；不读取草稿。内部 identity/enterprise key 变化卸载并清空数据、AbortSignal 取消迟到结果，真实 401/403 清空联系人与编辑器，旧拒绝不影响新 fence，409/不确定保存保留输入并要求显式重读再保存。
8. `onExport` 由 root 复用原 `fence.deliver(value, sink)` 一次性 receipt 后，用 `snapshot.csv` 创建 `Blob`，type=`snapshot.contentType`、filename=`snapshot.filename`，触发下载并 revokeObjectURL。组件/adapter 不自动下载、不重建响应对象、不消费 receipt；无权/旧身份/迟到/取消不调用 sink。保持原身份重验链，不另造下载权限。

## HTTP / 数据行为

- 公开 body 仅 `contactName`(1–100)、ASCII email(<=254)、`consent:true`，可选 company(<=160)/phone(<=40)/message(<=2000)。单行与多行纯文本分别校验；未知字段包括保留键 constructor/__proto__ 在转换前拒绝，optional null、字符串 boolean、超长、HTML/控制字符拒绝。phone 仅联系字段。所有示例联系人/邮箱为合成数据，没有外发。
- normalization v1：验证后 trim 并将整个 ASCII 邮箱小写，不去点、不折叠 plus tag；SQL 以 C collation 的 lower 对齐。唯一约束固定 `(project_id,publication_id,normalized_email)`；并发使用 ON CONFLICT DO NOTHING。不同 payload 的重复提交保留首条联系人/授权时间/跟进，不覆盖，统一 `{received:true}`；不返回 id、existence、联系人或去重状态。
- 公开提交在同 tx 原 AuditLog 写 `marketing-task.lead-submit`，不填匿名 userId；CID 内部关联。跟进另写最小 `lead-follow-up` 状态/revision 元数据，原 Gate 继续写入口审计；联系人、邮箱、留言、备注不写审计。任一原审计失败必须随原事务回滚。
- GET 列表 query `{enterpriseId,page=1,pageSize=20,status?}`，pageSize<=100；GET/:id query 仅 enterpriseId；PATCH/:id body `{enterpriseId,expectedRevision,status:new|contacted|qualified|closed,note}`（note 必须为字符串，可为空，<=2000），CAS 冲突 409。详情返回 `{lead,changes}`，历史只取最近 100 次，累计次数由 lead.revision-1 得到；没有伪保存。
- GET/export query 仅 enterpriseId，返回标准 JSON envelope 的 data=`{filename:'leads-<enterpriseId>.csv',contentType:'text/csv;charset=utf-8',csv,total,enterpriseId}`。不设置 Content-Disposition 或提前输出字节；原 export/audit 成功后才能返回。导出当前授权企业全部状态，和列表筛选独立；最多 2000 条，超过则 400 整体拒绝，绝不静默截断。CSV 为 BOM/CRLF、每格引号转义，保留合法格内换行；公式操作符（含前置空白）与 tab/newline 前缀加 apostrophe 中和。该 2000 条上限是本候选明确的资源限制，后续大批量导出需独立审定。
- 保护接口继续原 401/403/安全404；B 无效发布返回安全404；400/409/429/503 继续原 filter/envelope/CID。候选没有更改认证、权限、session、日志 owner 或现有响应过滤器。

## 已执行验证

Node v24.21.0 / pnpm 10.0.0；本 worktree 独立 `pnpm install --frozen-lockfile --ignore-scripts`，锁文件未改。`pnpm --filter @aij/api prisma:generate` 走原 compilation-only 脚本，固定不可连编译 URL、不加载私有 env、不连接数据库，仅生成本 worktree 忽略的 client。

```sh
TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/leads/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/leads/leads.test.ts
node --test apps/web/app/ai-itrade/_components/leads/leads.test.mjs
pnpm exec tsc -p apps/api/src/plugins/ai-itrade/leads/tsconfig.json --noEmit
pnpm exec tsc -p apps/web/app/ai-itrade/_components/leads/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/plugins/ai-itrade/leads apps/web/app/ai-itrade/_components/leads --max-warnings=0
git diff --cached --check
```

结果：API 16/16、Web 15/15；两处 strict、定向 lint、差异检查通过。测试是 SQL/transaction port 替身与状态控制器/SSR 测试，不能证明真实 DB 约束/锁/回滚、真实 HTTP 认证或实际浏览器布局。首轮两项测试写法错误已修正；没有隐藏失败。曾用不存在的 apps/api/node_modules/ts-node/register 路径启动测试而失败，改用当前 hoisted `ts-node/register` 后执行通过。Git 持续报告共享 objects/pack 下已有 AppleDouble `._pack-*.idx` 的 non-monotonic 警告，但 status/HEAD/diff/候选提交可以读取；未触碰或修复共享 Git objects。

## 未测、实际访问与总控待验

未启动 Web/API，未占用 3655/3656，未访问 DB/凭据/私有配置/模型/外部服务；没有可宣称已运行的访问地址。未执行 `verify:task`、全库构建或产品验收；正式装配与数据库写入仍由 root 独占，不将替身计为真实联调。

root 真实隔离库/HTTP 最短路径：批准准确活动并发布 -> 合成联系人 POST 留资 -> 大小写邮箱并发/不同 payload 重复仍只有首条 -> 内部同原 owner/assignment 查看 -> CAS 保存并刷新重登恢复 -> 旧 revision409 -> 普通用户 export403 无文件头/下载 -> 有原 export 权限者 CSV 下载与公式/换行核验。再验证匿名内部401、跨企业/跨用户403或安全404、撤回/版本失效新留资404、已撤回历史仍在 ACL 范围可读、撤回与留资锁串行、审计故障全部回滚。

实际宿主 1440/390：原标准模板 + children 表单键盘必填/consent/加载/失败/429；内部列表空/失败/只读/历史/409输入保留；身份/企业/权限变化迟到响应与已取得旧导出 receipt 不得下载；全局 dl 样式下 metadata 不挤列。必须用真实原 API/fence 做这些验收。

Writer C 在候选 SHA 交回后明确 STOP，不续跑、不自行 Done，不改父卡依赖；后续依赖只能引用 root 完成真实接收后的集成 Task ID，不能引用本 Worker 完成状态冒充已发布留资闭环。
