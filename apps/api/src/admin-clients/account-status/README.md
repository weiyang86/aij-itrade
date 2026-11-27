# IT-006/S2 私有事务 helper

入口：`changeClientAccountStatusInTransaction`，由本目录 `index.ts` 导出。

```ts
changeClientAccountStatusInTransaction(tx: Prisma.TransactionClient, {
  memberId: string,
  namespace: string,
  target: "active" | "disabled",
  operatorId: string,
  correlationId?: string,
}): Promise<{
  memberId: string,
  status: "active" | "disabled",
  changed: boolean,
  revokedSessions: number,
}>
```

此函数属于现有 AdminClientDirectory 能力，不创建认证、session、reauth、controller、DTO 或权限 owner。调用方须在 `ManagementAccessService.write` 内检查 `admin.client.read` 与总控新登记的 `admin.client.manage`，以现有 AuthService 在同一事务重新核验**当前管理员**密码，核验成功后传入可信 actor.id 和服务端 namespace。任何 helper 异常必须退出事务，由现有 ManagementAccess 处理回滚/安全响应。

输入校验先于 SQL；memberId/operatorId 沿用现有目录 DTO 的 CUID/UUID 格式，namespace 为 1–200 位安全标识字符，correlationId 沿用 core 的 8–128 位模式。输入在首次 await 前快照，随后参数化锁 `public.member_user` 真实行 `FOR UPDATE`，锁后读取状态及 scope。namespace 关联谓词逐项保持 `ensureScopedMember`：未删除的 authSessions / consentRecords namespace 或 authTokens 的两个指定 purpose；不额外要求关联会话仍 active，也不把 home/membership 当 namespace 的替代真值。未知、已删除或外国 namespace 为 404，pending_verification/未知当前状态为 409。

停用实际变更仅写 status 和一次 tokenVersion increment，同事务撤销当前 namespace 的所有未删除 active 会话（包括到期但仍标记 active 的会话），原因 `admin_account_disabled`。重复停用不重复写会员或会话，仍写安全幂等审计。启用仅写 status，要求真实邮箱存在且 emailVerifiedAt 非空；无邮箱旧身份、未验证身份不能通过此接口激活。重复启用也执行该验证。不会改验证、密码、手机号、home、角色、grant，不降低版本或恢复会话。

tokenVersion 是会员全局值：只将当前项目会话标记 revoked，但其他 namespace 的旧 token 也因版本不符失效；UI 文案已说明。与现有 login 的会员 UPDATE 获取同一行锁，实际 PG 并发/回滚与旧 token/新登录拒绝仍须总控验证。

审计仅现有 AuditLog：`client-auth` / `admin_account_disabled|admin_account_enabled` / success / member_auth，resourceId 为读取到的会员 ID；固定 PATCH `/api/admin/clients/status`，summary 仅 correlationId 与 `fields:["status"]`。没有密码、邮箱、IP、token、before/after 资料。总控需扩现有审计精确投影，并视展示要求把 `admin_account_disabled` 加入会话原因的安全展示列表；本候选未改共享文件。

测试与本次派工、命令、未测范围见 [EXECUTION.md](EXECUTION.md)。事务替身校验真实 helper 的查询参数、更新白名单、异常传播，不代表真实 PostgreSQL 的锁、提交或回滚证据。
