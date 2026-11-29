import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { AdminRequest } from "../../../auth/auth.types";
import { ITRADE_ADMIN_BUSINESS_ACCESS, LEDGER_PERMISSION, type AdminBusinessAccess, type AdminBusinessScope, type LedgerKind } from "./access.port";
import { directoryQuery, ledgerKind, ledgerQuery, recordId } from "./dto";
import { detailJoin, enterpriseJoin, headProjection, history, recordKind, visible } from "./queries";
import { reportMetadata } from "./report-metadata";

type Head = { id: string; title: string; enterpriseId: string; enterpriseName: string; ownerMemberId: string;
  synthetic: boolean; revision: number; createdAt: Date | string; updatedAt: Date | string };
type History = { id: string; type: "source-version" | "generation" | "result-version" | "report"; revision: number | null;
  sourceRevision: number; generationId: string | null; actorMemberId: string; createdAt: Date | string; body: Record<string, unknown> };
type Page<T> = { total: number; items: T[] };
const iso = (value: string | Date) => new Date(value).toISOString();
const head = (row: Head) => ({ id: row.id, title: row.title, enterpriseId: row.enterpriseId, enterpriseName: row.enterpriseName,
  ownerMemberId: row.ownerMemberId, synthetic: row.synthetic, revision: row.revision, createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt) });
function pageResult<T>(rows: Page<T>[], page: number, pageSize: number) {
  if (rows.length !== 1 || !Array.isArray(rows[0].items) || !Number.isSafeInteger(rows[0].total) || rows[0].total < 0) {
    throw new ServiceUnavailableException("Ledger unavailable");
  }
  return { items: rows[0].items, total: rows[0].total, page, pageSize };
}

/** Read-only business projection. Authentication, grants, transaction and audit belong to B7-F/root. */
@Injectable()
export class AdminLedgerService {
  constructor(@Inject(ITRADE_ADMIN_BUSINESS_ACCESS) private readonly access: AdminBusinessAccess) {}
  directory(request: AdminRequest, kind: LedgerKind, input: unknown) {
    ledgerKind(kind); directoryQuery(input);
    return this.access.directory(request, LEDGER_PERMISSION[kind]);
  }
  list(request: AdminRequest, kind: LedgerKind, input: unknown) {
    ledgerKind(kind); const q = ledgerQuery(input);
    return this.access.run(request, { enterpriseId: q.enterpriseId, permission: LEDGER_PERMISSION[kind], action: "list" }, async scope => {
      const rows = await scope.tx.$queryRaw<Page<Head>[]>(Prisma.sql`WITH scoped AS (
        SELECT ${headProjection} FROM ai_itrade_scoped_record r ${enterpriseJoin} ${detailJoin(kind)} WHERE ${visible(scope, kind)})
        SELECT (SELECT count(*)::int FROM scoped) AS total, (SELECT COALESCE(jsonb_agg(p ORDER BY p."updatedAt" DESC, p.id), '[]'::jsonb)
          FROM (SELECT * FROM scoped ORDER BY "updatedAt" DESC, id LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) p) AS items`);
      const result = pageResult(rows, q.page, q.pageSize);
      return { ...result, items: result.items.map(head) };
    });
  }
  detail(request: AdminRequest, kind: LedgerKind, id: string, input: unknown) {
    ledgerKind(kind); recordId(id); const q = ledgerQuery(input);
    return this.access.run(request, { enterpriseId: q.enterpriseId, permission: LEDGER_PERMISSION[kind], action: "detail", recordId: id }, async scope => {
      const record = await this.record(scope, kind, id);
      const rows = await scope.tx.$queryRaw<Page<History>[]>(Prisma.sql`WITH history AS (${history(scope, kind, id)})
        SELECT (SELECT count(*)::int FROM history) AS total, (SELECT COALESCE(jsonb_agg(p ORDER BY p."createdAt" DESC, p.id), '[]'::jsonb)
          FROM (SELECT * FROM history ORDER BY "createdAt" DESC, id LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) p) AS items`);
      const result = pageResult(rows, q.page, q.pageSize);
      return { record: head(record), history: { ...result, items: result.items.map(row => ({ id: row.id, type: row.type,
        revision: row.revision, sourceRevision: row.sourceRevision, generationId: row.generationId,
        actorMemberId: row.actorMemberId, createdAt: iso(row.createdAt), body: row.type === "report" ? reportMetadata(row.body, row.sourceRevision) : row.body })) } };
    });
  }
  audit(request: AdminRequest, kind: LedgerKind, id: string, input: unknown) {
    ledgerKind(kind); recordId(id); const q = ledgerQuery(input);
    return this.access.run(request, { enterpriseId: q.enterpriseId, permission: LEDGER_PERMISSION[kind], action: "audit-read", recordId: id }, async scope => {
      await this.record(scope, kind, id); // Must precede every AuditLog query, including empty/unknown records.
      type Audit = { id: string; correlationId: string | null; action: string; status: string; actorId: string | null; createdAt: Date | string };
      const rows = await scope.tx.$queryRaw<Page<Audit>[]>(Prisma.sql`WITH linked AS (
        SELECT a.id, CASE WHEN a.request_summary->>'correlationId' ~ '^[A-Za-z0-9_-]{1,128}$'
          THEN a.request_summary->>'correlationId' ELSE NULL END AS "correlationId", a.action, a.status,
          a.user_id AS "actorId", a.created_at AT TIME ZONE 'UTC' AS "createdAt" FROM audit_log a
        WHERE a.module IN ('ai-itrade-business', 'ai-itrade-admin') AND a.workspace_id = ${scope.workspaceId}
          AND a.resource_type = ${recordKind(kind)} AND a.resource_id = ${id}
          AND a.request_summary->>'projectId' = ${scope.projectId} AND a.request_summary->>'enterpriseId' = ${scope.enterpriseId})
        SELECT (SELECT count(*)::int FROM linked) AS total, (SELECT COALESCE(jsonb_agg(p ORDER BY p."createdAt" DESC, p.id), '[]'::jsonb)
          FROM (SELECT * FROM linked ORDER BY "createdAt" DESC, id LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) p) AS items`);
      const result = pageResult(rows, q.page, q.pageSize);
      return { ...result, items: result.items.map(row => ({ id: row.id, correlationId: row.correlationId, action: row.action,
        status: row.status, actorId: row.actorId, createdAt: iso(row.createdAt) })) };
    });
  }
  private async record(scope: AdminBusinessScope, kind: LedgerKind, id: string) {
    const rows = await scope.tx.$queryRaw<Head[]>(Prisma.sql`SELECT ${headProjection}
      FROM ai_itrade_scoped_record r ${enterpriseJoin} ${detailJoin(kind)}
      WHERE ${visible(scope, kind)} AND r.id = ${id} FOR SHARE OF r, d`);
    if (rows.length !== 1) throw new NotFoundException();
    return rows[0];
  }
}
