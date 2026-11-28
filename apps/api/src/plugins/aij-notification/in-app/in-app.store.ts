import { ConflictException, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { NotificationDeliveryContext } from "../notification-provider";
import type { InAppMessage, InAppPage, InAppQuery, InAppScope, InAppStoredMessage, InAppSummary, InAppTransaction } from "./in-app.contract";

export interface InAppStore {
  put(tx: InAppTransaction, context: NotificationDeliveryContext): Promise<{ id: string; created: boolean }>;
  list(tx: InAppTransaction, scope: InAppScope, query: InAppQuery): Promise<InAppPage>;
  get(tx: InAppTransaction, scope: InAppScope, id: string): Promise<InAppMessage>;
  markRead(tx: InAppTransaction, scope: InAppScope, id: string): Promise<{ id: string; readAt: Date; changed: boolean }>;
}

/** SQL is parameterized; the host owns schema migration, never this runtime class. */
export class SqlInAppStore implements InAppStore {
  async put(tx: InAppTransaction, c: NotificationDeliveryContext) {
    const inserted = await tx.$queryRaw<{ id: string }[]>`INSERT INTO public.notification_in_app_message
      (id, project_id, recipient_id, message_id, idempotency_key, title, body)
      VALUES (${randomUUID()}::uuid, ${c.projectId}, ${c.recipientId}, ${c.messageId}, ${c.idempotencyKey}, ${c.title}, ${c.body})
      ON CONFLICT (project_id, idempotency_key) DO NOTHING RETURNING id`;
    if (inserted.length) return { id: inserted[0].id, created: true };
    // Separate statement sees the winner after a concurrent insert at READ COMMITTED.
    const [row] = await tx.$queryRaw<Pick<InAppStoredMessage, "id" | "projectId" | "recipientId" | "messageId" | "idempotencyKey" | "title" | "body">[]>`SELECT id, project_id AS "projectId", recipient_id AS "recipientId",
      message_id AS "messageId", idempotency_key AS "idempotencyKey", title, body
      FROM public.notification_in_app_message WHERE project_id=${c.projectId} AND idempotency_key=${c.idempotencyKey}`;
    if (!row || row.recipientId !== c.recipientId || row.messageId !== c.messageId || row.title !== c.title || row.body !== c.body) {
      throw new ConflictException("Notification idempotency conflict");
    }
    return { id: row.id, created: false };
  }
  async list(tx: InAppTransaction, scope: InAppScope, q: InAppQuery): Promise<InAppPage> {
    // One statement snapshot for both count and page, including an empty last page.
    const [result] = await tx.$queryRaw<{ items: { id: string; title: string; createdAt: string; readAt: string | null }[]; total: number }[]>`
      WITH visible AS (
        SELECT id, title, created_at AS "createdAt", read_at AS "readAt" FROM public.notification_in_app_message
        WHERE project_id=${scope.projectId} AND recipient_id=${scope.recipientId}
          AND (${q.filter}='all' OR (${q.filter}='unread' AND read_at IS NULL) OR (${q.filter}='read' AND read_at IS NOT NULL))
      ), page_rows AS (SELECT * FROM visible ORDER BY "createdAt" DESC, id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize})
      SELECT COALESCE((SELECT jsonb_agg(p ORDER BY p."createdAt" DESC, p.id DESC) FROM page_rows p), '[]'::jsonb) AS items,
        (SELECT COUNT(*)::int FROM visible) AS total`;
    const items: InAppSummary[] = result.items.map(row => ({ ...row, createdAt: new Date(row.createdAt), readAt: row.readAt === null ? null : new Date(row.readAt) }));
    return { items, total: result.total, page: q.page, pageSize: q.pageSize };
  }
  async get(tx: InAppTransaction, s: InAppScope, id: string): Promise<InAppMessage> {
    const [row] = await tx.$queryRaw<InAppMessage[]>`SELECT id, title, body, created_at AS "createdAt", read_at AS "readAt"
      FROM public.notification_in_app_message WHERE id=${id}::uuid AND project_id=${s.projectId} AND recipient_id=${s.recipientId}`;
    if (!row) throw new NotFoundException("Notification not found");
    return row;
  }
  async markRead(tx: InAppTransaction, s: InAppScope, id: string) {
    const [previous] = await tx.$queryRaw<{ readAt: Date | null }[]>`SELECT read_at AS "readAt" FROM public.notification_in_app_message
      WHERE id=${id}::uuid AND project_id=${s.projectId} AND recipient_id=${s.recipientId} FOR UPDATE`;
    if (!previous) throw new NotFoundException("Notification not found");
    if (previous.readAt) return { id, readAt: previous.readAt, changed: false };
    const [row] = await tx.$queryRaw<{ readAt: Date }[]>`UPDATE public.notification_in_app_message SET read_at=clock_timestamp()
      WHERE id=${id}::uuid AND project_id=${s.projectId} AND recipient_id=${s.recipientId} AND read_at IS NULL RETURNING read_at AS "readAt"`;
    return { id, readAt: row.readAt, changed: true };
  }
}
