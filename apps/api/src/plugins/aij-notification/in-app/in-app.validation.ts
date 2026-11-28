import { BadRequestException } from "@nestjs/common";
import type { NotificationDeliveryContext } from "../notification-provider";
import { IN_APP_TASK_NOTICE } from "./in-app.contract";
import type { InAppQuery } from "./in-app.contract";

export const inAppKey = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value);
const bad = (): never => { throw new BadRequestException("Invalid notification request"); };
export function inAppObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return bad();
  return value as Record<string, unknown>;
}
export function emptyInAppDto(value: unknown): void {
  if (Object.keys(inAppObject(value)).length) bad();
}
export function parseInAppQuery(value: unknown): InAppQuery {
  const q = inAppObject(value);
  if (Object.keys(q).some(k => !["page", "pageSize", "filter"].includes(k))) return bad();
  const integer = (input: unknown, fallback: number, max: number) => {
    if (input === undefined) return fallback;
    if (typeof input !== "string" || !/^[1-9][0-9]*$/.test(input)) return bad();
    const n = Number(input);
    if (!Number.isSafeInteger(n) || n > max) return bad();
    return n;
  };
  if (q.filter !== undefined && q.filter !== "all" && q.filter !== "unread" && q.filter !== "read") return bad();
  return { page: integer(q.page, 1, 100_000), pageSize: integer(q.pageSize, 20, 100), filter: q.filter ?? "all" };
}
export function inAppId(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) return bad();
  return value;
}
export function validateInAppDelivery(context: NotificationDeliveryContext): void {
  if (!context || ![context.projectId, context.messageId, context.recipientId, context.idempotencyKey].every(inAppKey) ||
      context.correlationId !== undefined && !inAppKey(context.correlationId) ||
      !Number.isSafeInteger(context.attemptNo) || context.attemptNo < 1 || context.recipientAddress !== undefined ||
      context.contentType !== "text" || context.title !== IN_APP_TASK_NOTICE.title || context.body !== IN_APP_TASK_NOTICE.body) {
    // Safe fixed code: never propagate untrusted body / infrastructure errors to RuntimeJob.
    throw Object.assign(new Error("IN_APP_DELIVERY_DENIED"), { runtimeRetryable: false });
  }
}
