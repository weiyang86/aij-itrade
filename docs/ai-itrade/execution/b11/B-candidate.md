IT-B11-B 审核版本标准活动发布与撤回

候选交接，非正式 Done / 非负责人接收。Writer B 已完成定向实现与自查，最终交接消息回读候选 SHA 后明确 STOP；总控接收前不得把本候选当作真实发布门禁。

## 本次边界与来源

- Linear865-214；Task `task_aa9daa873698`；Dispatch `ctx_430d1cd96b14`；Run `run_ea85fb033593`。
- 注册工作区 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-CAMPAIGN-PUBLICATION`；分支 `weiyang86/ITRADE-B11-CAMPAIGN-PUBLICATION`；起点 `b4e6c0bf523b7fd1b4bb2220fef7345da11ac977`；真实代码前置 `task_7ff5d61fd112`。
- 只定向读取主仓 B11 CONTRACT、A 已接收四文件（候选 `0268ef71e3efab4e342d3f7e05b8f22c0570fb3e`）。A 尚未在本候选基线中，故只在 B 目录复制准确结构合同，不导入不存在的 A 文件。
- 复用业务仓原 `ClientRequest`、BusinessScope/ITRADE_BUSINESS_ACCESS、marketingInput、CampaignTemplate、原 Guard/Filter/CSRF、ClientApi 与 SideEffectFence；无 Foundation 新复制、无通用后台或第二身份/权限/审计实现。
- 只新增 `apps/api/src/plugins/ai-itrade/campaign-publication/**`、`apps/web/app/ai-itrade/_components/campaign-publication/**` 和本文。无原 campaigns/A/Gate/host/registry/schema/migration/锁/env/正式队列改动；无 DB、凭据、私有配置、真实模型、外部消息、push、部署。离线安装独立 node_modules；Prisma generate 仅使用仓库既有无环境加载/端口1编译脚本。

## 冻结接口与接线

API 导出 `CampaignPublicationService`、`CampaignPublicationController`、`PublicCampaignController`。保护接口基址 `/client/plugins/ai-itrade/campaign-publications`：POST `{enterpriseId,campaignId,reviewId,expectedRevision,idempotencyKey}`；GET collection `{enterpriseId,page,pageSize}`；GET `/:id?enterpriseId&campaignId`；POST `/:id/withdraw` `{enterpriseId,campaignId,expectedPublicationRevision,idempotencyKey}`。DTO 拒绝客户端 template/actor/current/权限与未知字段；整数页码只接受正整数或规范十进制字符串。

root 只扩展原 Gate 固定事件 `marketing-task.campaign-publication-{publish,list,read,withdraw}`；publish/withdraw = operate，list/read = view；单项 campaignId 必须先解析真实原 parent，collection SQL 自行按原 owner/assignment 过滤。原 Gate 继续持有真实企业/父记录授权、事务及原 AuditLog；B 不写第二审计表。

DI token `ITRADE_CAMPAIGN_PUBLICATION_REVIEW` 绑定 A service；方法 `requireApprovedSnapshot(scope,reviewId,campaignId,expectedRevision)`，CampaignReview 与 A 完全同结构，严格在同一原 Gate tx 中调用。B 再校验准确 ID/版本/父记录/企业/合成标记/固定字段 hash、current approved、decisionRevision=1、禁止创建者或提交者自批；不使用 HTTP current 作为授权。新发布前也调用下述 assertActors，复核原存储主体当前资格。

DI token `ITRADE_PUBLIC_CAMPAIGN_ACCESS` 由 root 实现：

```ts
run<T>(request:{method?:string;path?:string;correlationId?:string},
  operation:(scope:{tx:Prisma.TransactionClient;projectId:string})=>Promise<T>):Promise<T>
assertActors(scope, {enterpriseId,workspaceId,publisherMemberId,reviewerMemberId,sourceRecordId}):Promise<void>
```

root adapter 使用原项目/组织/插件生命周期及原 AuditLog，审计失败必须拒绝并回滚 callback 写入；assertActors 使用真实存储主体，按原成员/Workspace RBAC 和原 parent 当前 owner/assignment 可见范围核验并保持锁至提交，不伪造 ClientRequest/admin scope。publish 的 assertActors 位于原 BusinessScope tx，public 的位于 public run tx；两者 scope 均为结构兼容的 `{tx,projectId}`。原生命周期/主体拒绝经 B 统一映射为 404，审计/基础设施失败保留错误而不伪装成功。

公开 GET `/public/plugins/ai-itrade/campaigns/:slug` 只投影 `{publicationId,heading,body,ctaText,synthetic,publishedAt}`；不投影企业、Workspace、成员、审批原因、任务、Run、草稿或源正文。32位 base64url 随机 slug，`Cache-Control: no-store`。root 负责实际注册与公开页面路由/访问地址。

`withPublished<T>(request,slug,operation)` 与 publicDetail 使用同一验证。按原 Gate 顺序先 share-lock enterprise、parent，再同 tx 锁定 publication/campaign/task/generation/review/decision，核验精确当前版本、result/run/prompt/source_text 绑定、approved 非自审决定、安全模板 hash、企业活动状态及当前主体资格，再调用 C。撤回的原 Gate parent 写锁与 publication FOR UPDATE、源编辑与这些 share locks 串行。

C 收到 `PublishedCampaignScope`：`tx/projectId/enterpriseId/workspaceId/publicationId/campaignId/sourceRecordId/sourceOwnerMemberId/synthetic/template/publishedAt`。template 是固定字段只读副本；C 只能在 callback 内写同 tx，企业与来源绝不来自访客 body。C 已回信确认结构一致，root 可将 C 的 `ITRADE_PUBLISHED_CAMPAIGN` 绑定到此 `withPublished`。

## SQL 建议与业务行为

`schema-proposal.sql` 仅建议，未执行。新增 publication 独立 owner，不改变原 campaign.status=draft。除派工列外增加准确 `generation_id/source_task_revision/result_revision` 和撤回 actor/key/hash，供 SQL 绑定与同键重试；review_id/public_slug 唯一；绑定原 review、campaign_version、scoped_record、task_version、result_version 的 FK，插入 trigger 检查精确批准/当前源/模板/创建者及合成标记。

发布 v1，同 key 同 input 返回同一记录（包括后来已撤回记录）；不同 input 或重复 review 的不同请求 409，不恢复旧状态。撤回限定 published v1→withdrawn v2 CAS，同撤回 key/input 返回原记录，其他重试/过期 revision 409。trigger 固定所有快照及 slug，禁止第二次状态变化和删除/TRUNCATE；重新发布需新活动版本和新审核。公开读与留资在撤回、来源变化或无效、未批准、企业停用、主体资格失效时拒绝。SQL 不复制营销源正文真值，只存已批准安全模板。

## UI 与宿主责任

导出受控 `CampaignPublicationPanel({enterprise:{id,name,synthetic}|null,sessionKey,permissions:{view,operate},api})`、`PublicCampaignTemplate({data,children?})`、`createCampaignPublicationApi(clientApi,fence,onDenied?)`。Panel 从原 A `/client/plugins/ai-itrade/campaign-reviews` 分页读取授权审批，仅可选择 current approved 活动版本；服务端再次验证。发布记录支持分页/重读/详情/撤回，未知提交结果按原 key 原 input 重试，409 保留选择且要求重读，缺权限只读或清空。sessionKey+enterpriseId key 重建 controller，dispose/权限变化取消旧 epoch 与 AbortSignal；原 fence 阻止迟到成功/拒绝回填和跨身份副作用。没有 localStorage 或演示成功。

模板只以 React 文本显示 heading/body/ctaText，C 通过 children 装配真实留资表单；无 HTML 执行、任意外链/样式/脚本模板。响应式沿用现有工作台的颜色、表单、栅格与 focus-visible。Panel 当前给出可选择复制的 slug，公开页面地址由 root 最终 host 路由装配；未假定未冻结的网页 URL。

## 已运行验证（2026-11-29，本候选工作区）

- `pnpm install --offline --frozen-lockfile --ignore-scripts`：通过，独立目录，802包，无锁文件变化。
- `pnpm --filter @aij/api prisma:generate`：通过；既有脚本明确 compilation only、无 .env 加载/无数据库连接。
- `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/campaign-publication/tsconfig.json`：通过，strict，含目标测试。
- `pnpm exec tsc -p apps/web/app/ai-itrade/_components/campaign-publication/tsconfig.json`：通过。
- `pnpm exec eslint apps/api/src/plugins/ai-itrade/campaign-publication apps/web/app/ai-itrade/_components/campaign-publication --max-warnings=0`：通过。首轮 no-control-regex 提示后改为字符码检测，未关闭规则。
- 在 apps/api：`node --test -r ts-node/register src/plugins/ai-itrade/campaign-publication/campaign-publication.test.ts`：9/9 通过。
- `node --test apps/web/app/ai-itrade/_components/campaign-publication/campaign-publication.test.mjs`：9/9 通过。
- `git diff --check` 及暂存差异范围检查：通过；最终 SHA 由交接消息回读。Git 持续出现既有 AppleDouble pack index 警告，命令成功；未修改共享 .git。

API 目标覆盖严格 DTO、准确批准/未批准/自审拒绝、stale port 拒绝、同键原记录重放/换 input 409、撤回 CAS/原 key 重试、collection 原 owner/assignment SQL约束、公开字段 allowlist/精确 current SQL与锁顺序、404/模板安全/主体拒绝、C 同 tx callback 和审计/插入失败传播。UI 目标覆盖 ClientApi 路径/DTO/Signal、原 fence 迟到拒绝、准确选择与响应绑定、409保留、未知结果同键重试、权限/卸载迟到、纯文本/children、表单及加载空失败语义/窄屏 CSS/focus-visible。

这些是替身事务与静态渲染/结构测试，不是 PostgreSQL trigger/锁/审计真实回滚、真实 HTTP 或真实浏览器验收。未运行正式 `verify:task`（root 拥有 registry/DB/正式队列）、完整 build、模型或服务启动；本 Worker 无已运行访问地址，无真正页面尺寸/键盘证据。

## root 接收与人工验收

1. 明确 STOP 后精确接收候选；只串行审查并执行建议 SQL，注册四个 Gate 事件、A adapter、public lifecycle/audit/assertActors adapter、两个 controller 及受控 host/public 页面；无需新增权限真值。
2. 在已核验隔离 DB 跑正式 verify:task 和真实 HTTP：两个不同真实成员提交/审核并发布，核对 publication v1、原 AuditLog、精确批准/来源；匿名读仅六个公开字段；未审核/自审/跨企业/不可见 parent/stale revision/source/result/停用项目企业插件/撤权主体应拒绝，公开统一404。
3. 真实同键重试及换 input 409、重复review 409、撤回 CAS v2、旧链接与留资拒绝；新版本新批准才可新 slug。并发 public C 写入/withdraw/source mutation 应串行；注入原审计失败应回滚 publication/lead，不能只以本地替身通过作为证据。
4. host 原生1440/390实开、键盘及表单；空/加载/失败/只读；切企业/旧身份迟到不可回填或继续发布撤回，409输入保留，公开文本转义/C真实留资。公开实际 URL 由 host 提供；此候选未声称可访问。

下一依赖为 root 正式 B 集成 Task 的真实 ID；C 可结构开发，但只有根集成验证后才能将 publication 当真实可用前置。无剩余 Worker 写入；STOP 以最终 worker_done 确认。
