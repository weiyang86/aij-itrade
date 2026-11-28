# B8 E 原通知 owner 内的本人收件箱候选

本目录承接业务基线 `8ff93eb480c20c3dd3e8660f93968e923bf4ee8b` 的原 `NotificationProvider`、`NotificationDeliveryContext`、原 `ClientAuthGuard/ClientRequest`；原 Foundation 只读来源为 `224a2d3735ca20579b1fe2603bfb228b07a51c16`。没有第二套 Outbox / Job / 身份 / 权限 / 投递状态。这里不注册 module、不执行 schema、不开放 producer HTTP 写入。

## root 需要装配的精确合同

导出入口 `./index.ts`：`InAppNotificationProvider`、`InAppInboxController`、`InAppInboxService`、`SqlInAppStore`、`IN_APP_TASK_NOTICE`，以及以下结构 ports（在 `in-app.contract.ts`）：

```ts
interface InAppDatabase {
  $transaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T>;
}
type InAppScope = { projectId: string; recipientId: string };
interface InAppAccessPort {
  project(tx: Prisma.TransactionClient, expectedProjectId?: string): Promise<string>;
  recipient(tx: Prisma.TransactionClient, scope: InAppScope): Promise<void>;
  client(tx: Prisma.TransactionClient, claims: ClientClaims): Promise<InAppScope>;
  recheckClient(tx: Prisma.TransactionClient, claims: ClientClaims, scope: InAppScope): Promise<void>;
}
interface InAppAuditPort {
  record(tx: Prisma.TransactionClient, event: InAppAuditEvent): Promise<void>;
}
```

`project` 必须调用原 `PluginRuntimeAccessService.projectId(tx)`，非空 expectedProjectId 不匹配则拒绝，并调用原 `assertEnabledInTransaction(tx, projectId, "aij-notification")`（沿用生命周期锁）。`recipient` 必须先锁原 MemberUser 行 `FOR SHARE`，然后按原 `admin-client-directory.service.ts.ensureScopedMember` 的 OR 核实当前可信 ConfigService.namespace 的 authSessions/consentRecords/authTokens（两个 purpose），且原 MemberUser active/deletedAt=null；不要求收件人保持在线，不创建身份字段。不满足时固定安全 403/404，不回传正文。

`client` 必须在同一 tx 调用原 `ClientAuthService.assertSessionInTransaction(tx, claims)`，解析并检查原 project/plugin；返回 `{projectId, recipientId:claims.sub}`。`recheckClient` 必须在审计后调用原 `assertActiveSessionInTransaction(tx, claims)`（建议再调用原实时钟 `assertSessionInTransaction`，防事务期间过期），且重新核对 project/plugin 与 scope；任何失败使同 tx 回滚。服务绝不 authenticate/续签/恢复旧 session。所有 port 调用都只能使用传入 tx，不嵌套事务，不调用外部 IO。

`record` 必须 `tx.auditLog.create` 写原 AuditLog：module=`aij-notification`，resourceType=`notification_in_app_message`，action 只允许 `in_app_delivered|in_app_listed|in_app_opened|in_app_read`，status=`success`，resourceId 可选消息 UUID，requestSummary 仅安全 projectId/recipientId/correlationId/changed；客户端路径由 action 严格映射。MemberUser 不填 SysUser.userId；不记 title/body、secret、token、session、文件路径或任意原始异常。provider 初次 insert 与交付审计同 tx，重复投递复用 UUID；list/get/read 同 tx 审计后复验，失败不发 body，read 回滚。

root 宿主 imports 原 ClientAuthModule（导出原 ClientAuthGuard、ClientAuthService）和 PluginRuntimeAccessModule，controller 添加 `InAppInboxController`。用 factory 注册 `InAppInboxService(prisma, access, audit)`；在原 registry bootstrap 注册 **一次** `new InAppNotificationProvider(prisma, access, audit)`，保留现有可选 Webhook / B5 SMTP 注册，不替换 registry 或改 email 实现。`IN_APP_ACCESS/IN_APP_AUDIT` 是可选 host DI token；本目录类直接接受结构 port。controller 不自行创建 provider/身份 service。

## root 审查后的 SQL 建议（Worker 未执行）

```sql
CREATE TABLE public.notification_in_app_message (
  id uuid PRIMARY KEY,
  project_id text NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  recipient_id text NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  message_id varchar(200) NOT NULL,
  idempotency_key varchar(200) NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  read_at timestamptz(3),
  CONSTRAINT notification_in_app_project_idempotency_uq UNIQUE(project_id, idempotency_key),
  CONSTRAINT notification_in_app_generic_content_ck CHECK (
    title = '任务状态已更新' AND body = '你的任务状态已更新，请返回任务页面查看。'
  )
);
CREATE INDEX notification_in_app_recipient_created_idx
  ON public.notification_in_app_message(project_id, recipient_id, created_at DESC, id DESC);
CREATE INDEX notification_in_app_unread_idx
  ON public.notification_in_app_message(project_id, recipient_id, created_at DESC, id DESC)
  WHERE read_at IS NULL;
```

对应 Prisma 建议：

```prisma
model NotificationInAppMessage {
  id String @id @db.Uuid
  projectId String @map("project_id")
  recipientId String @map("recipient_id")
  messageId String @map("message_id") @db.VarChar(200)
  idempotencyKey String @map("idempotency_key") @db.VarChar(200)
  title String
  body String
  createdAt DateTime @default(dbgenerated("clock_timestamp()")) @map("created_at") @db.Timestamptz(3)
  readAt DateTime? @map("read_at") @db.Timestamptz(3)
  project ProjectProfile @relation(fields: [projectId], references: [id], onDelete: Restrict, onUpdate: Cascade)
  recipient MemberUser @relation(fields: [recipientId], references: [id], onDelete: Restrict, onUpdate: Cascade)
  @@unique([projectId, idempotencyKey], map: "notification_in_app_project_idempotency_uq")
  @@index([projectId, recipientId, createdAt(sort: Desc), id(sort: Desc)], map: "notification_in_app_recipient_created_idx")
  @@map("notification_in_app_message")
}
```

root 需给原 ProjectProfile/MemberUser 各添加反向 relation；partial index/check 保留 SQL，不生成另一条状态账本。SQL store 使用参数化原 `$queryRaw`，不要求本 Worker 改 shared Prisma client。需要默认 READ COMMITTED（并发唯一键冲突后的第二个 SELECT 可见已提交 winner）；不得在 RepeatableRead 中忽略序列化错误。删除/归档不在本卡。

## HTTP DTO 与 producer

原 `/api` prefix 下：GET `/client/notifications/in-app?page=1&pageSize=20&filter=all|unread|read`；只接这三个键，正整数 page≤100000/pageSize≤100，重复键/数组/未知键400。列表只有 id/title/createdAt/readAt、total/page/pageSize，不读正文。GET `/:id` UUIDv4，query 必须空，返回 body 纯文本。PATCH `/:id/read` query 必须空、JSON body 必须 `{}`，沿用原 Client host `Origin === webUrl` 与拒绝 cross-site；返回 `{id,readAt}`，重复不改变 readAt。全部原 Guard、private no-store，401/403/404 不越权返回正文，不接 memberId/projectId/任意链接。

producer 在已授权的**原业务事务**调用原 `NotificationDeliveryService.requestDelivery(scope.tx, {channelType:"in_app", contentType:"text", recipientId:原MemberUser.id, messageId:稳定原任务消息键, ...IN_APP_TASK_NOTICE}, 稳定业务幂等键, 原correlationId)`；本候选 Provider 只接受固定 title/body，不存企业原文。原 Outbox→RuntimeJob→Provider 收件箱 UUID receipt；provider 的 idempotencyKey 是原 Job key，不能用直接 insert/手工 provider.deliver 冒充这条真实链路。没有外链，后续来源按钮必须由 root 固定映射并由目标业务页再次授权；营销发布仍禁用。

Worker 目标测试使用事务/port替身，只证明逻辑与SQL绑定，不证明数据库、HTTP、异步、页面验收。root 仍需目标保护迁移和真实 producer→outbox→job→inbox→read→refresh/relogin，故障重试唯一、跨人/项目、停用/撤销、Origin、审计故障回滚，以及1440/390/键盘。
