import type { Prisma } from "@prisma/client";
import type { ClientClaims } from "../../../client-auth/client-auth.security";

export type InAppTransaction = Prisma.TransactionClient;
export interface InAppDatabase {
  $transaction<T>(work: (tx: InAppTransaction) => Promise<T>): Promise<T>;
}
export type InAppScope = Readonly<{ projectId: string; recipientId: string }>;

/** Host adapter MUST use original PluginRuntimeAccess / ClientAuth / MemberUser truth.
 * All methods run in the supplied transaction; none may start nested transactions.
 * See README for locks, namespace membership and the final original auth fence.
 */
export interface InAppAccessPort {
  project(tx: InAppTransaction, expectedProjectId?: string): Promise<string>;
  recipient(tx: InAppTransaction, scope: InAppScope): Promise<void>;
  client(tx: InAppTransaction, claims: ClientClaims): Promise<InAppScope>;
  recheckClient(tx: InAppTransaction, claims: ClientClaims, scope: InAppScope): Promise<void>;
}
export type InAppAuditEvent = Readonly<{
  action: "in_app_delivered" | "in_app_listed" | "in_app_opened" | "in_app_read";
  projectId: string;
  recipientId: string;
  resourceId?: string;
  correlationId?: string;
  changed?: boolean;
}>;
/** Writes original AuditLog in tx. Never store title/body, session/token or raw errors. */
export interface InAppAuditPort {
  record(tx: InAppTransaction, event: InAppAuditEvent): Promise<void>;
}
export const IN_APP_ACCESS = Symbol("AIJ_NOTIFICATION_IN_APP_ACCESS");
export const IN_APP_AUDIT = Symbol("AIJ_NOTIFICATION_IN_APP_AUDIT");

export type InAppFilter = "all" | "unread" | "read";
export type InAppQuery = Readonly<{ page: number; pageSize: number; filter: InAppFilter }>;
export type InAppSummary = Readonly<{ id: string; title: string; createdAt: Date; readAt: Date | null }>;
export type InAppMessage = InAppSummary & Readonly<{ body: string }>;
export type InAppPage = Readonly<{ items: readonly InAppSummary[]; total: number; page: number; pageSize: number }>;
export type InAppStoredMessage = InAppMessage & InAppScope & Readonly<{ messageId: string; idempotencyKey: string }>;

/** Deliberately fixed generic content. No enterprise input, model text, HTML or links. */
export const IN_APP_TASK_NOTICE = Object.freeze({
  title: "任务状态已更新",
  body: "你的任务状态已更新，请返回任务页面查看。"
});
