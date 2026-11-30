import { Prisma } from "@prisma/client";
import type { KnowledgeOwnerContext } from "../enterprise-knowledge/owner.port";
import type { CatalogList, CatalogRecord, IndustryCatalogRepository } from "./ports";
import type { BatchSummary, CatalogPage, CatalogRow } from "./types";

const batchColumns = Prisma.sql`b.id::text, b.industry, b.theme, b.format, b.input_digest AS "inputDigest", b.status,
  b.total_rows AS "totalRows", b.imported_rows AS "importedRows", b.duplicate_rows AS "duplicateRows",
  b.invalid_rows AS "invalidRows", b.created_at AS "createdAt"`;
const rowColumns = Prisma.sql`r.id::text, r.row_number AS "rowNumber", r.input_digest AS "inputDigest", r.status,
  r.document_id AS "documentId", r.revision, r.checksum, r.error_code AS "errorCode"`;
const scope = (c: KnowledgeOwnerContext) => Prisma.sql`b.project_id=${c.projectId} AND b.enterprise_id=${c.enterpriseId}
  AND b.workspace_id=${c.workspaceId} AND b.member_id=${c.memberId}`;
type BatchDb = Omit<BatchSummary, "createdAt"> & { createdAt: Date | string; idempotencyKey: string };
const summary = (r: BatchDb): BatchSummary => ({ id: r.id, industry: r.industry, theme: r.theme, format: r.format,
  inputDigest: r.inputDigest, status: r.status, totalRows: r.totalRows, importedRows: r.importedRows,
  duplicateRows: r.duplicateRows, invalidRows: r.invalidRows, createdAt: new Date(r.createdAt).toISOString() });

/** No connection/transaction opener: root's original Gate owns transaction and audit commit. */
export class SqlIndustryCatalogRepository implements IndustryCatalogRepository {
  async lock(c: KnowledgeOwnerContext) {
    // Project an integer, because Prisma raw results cannot deserialize PostgreSQL void.
    await c.tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["industry-catalog", c.projectId, c.enterpriseId, c.workspaceId, c.memberId])},0))`;
  }
  async byKey(c: KnowledgeOwnerContext, key: string) {
    const rows = await c.tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT b.id::text FROM public.ai_itrade_industry_batch b WHERE ${scope(c)} AND b.idempotency_key=${key}`);
    return rows.length ? this.detail(c, rows[0].id) : null;
  }
  async save(c: KnowledgeOwnerContext, b: CatalogRecord) {
    await c.tx.$executeRaw`INSERT INTO public.ai_itrade_industry_batch
      (id,project_id,enterprise_id,workspace_id,member_id,industry,theme,format,idempotency_key,input_digest,status,total_rows,imported_rows,duplicate_rows,invalid_rows,created_at)
      VALUES (${b.id}::uuid,${c.projectId},${c.enterpriseId},${c.workspaceId},${c.memberId},${b.industry},${b.theme},${b.format},${b.idempotencyKey},${b.inputDigest},${b.status},${b.totalRows},${b.importedRows},${b.duplicateRows},${b.invalidRows},${b.createdAt}::timestamptz)`;
    for (const r of b.rows) await c.tx.$executeRaw`INSERT INTO public.ai_itrade_industry_row
      (id,batch_id,row_number,input_digest,status,document_id,revision,checksum,error_code)
      VALUES (${r.id}::uuid,${b.id}::uuid,${r.rowNumber},${r.inputDigest},${r.status},${r.documentId},${r.revision},${r.checksum},${r.errorCode})`;
    await c.tx.auditLog.create({ data: { module: "ai-itrade", action: "industry_catalog_batch_imported", userId: c.memberId,
      workspaceId: c.workspaceId, method: "POST", path: "/api/client/plugins/ai-itrade/industry-catalog/batches", status: "success",
      resourceType: "ai_itrade_industry_batch", resourceId: b.id, requestSummary: { correlationId: c.correlationId || "unavailable" },
      afterData: { enterpriseId: c.enterpriseId, inputDigest: b.inputDigest, status: b.status, totalRows: b.totalRows,
        importedRows: b.importedRows, duplicateRows: b.duplicateRows, invalidRows: b.invalidRows } } });
  }
  async list(c: KnowledgeOwnerContext, q: CatalogList): Promise<CatalogPage<BatchSummary>> {
    const where = Prisma.sql`${scope(c)} ${q.industry ? Prisma.sql`AND b.industry=${q.industry}` : Prisma.empty} ${q.theme ? Prisma.sql`AND b.theme=${q.theme}` : Prisma.empty}`;
    // One SQL snapshot for count and page, including an empty page beyond the last result.
    const [r] = await c.tx.$queryRaw<{ total: number; items: BatchDb[] }[]>(Prisma.sql`
      SELECT (SELECT count(*)::int FROM public.ai_itrade_industry_batch b WHERE ${where}) AS total,
      COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p."createdAt" DESC,p.id ASC) FROM (SELECT ${batchColumns} FROM public.ai_itrade_industry_batch b
        WHERE ${where} ORDER BY b.created_at DESC,b.id ASC LIMIT 20 OFFSET ${(q.page - 1) * 20}) p),'[]'::jsonb) AS items`);
    if (!r) throw new Error("Catalog metadata snapshot unavailable");
    return { items: r.items.map(summary), total: r.total, page: q.page, pageSize: 20 };
  }
  async detail(c: KnowledgeOwnerContext, id: string): Promise<CatalogRecord | null> {
    const [b] = await c.tx.$queryRaw<BatchDb[]>(Prisma.sql`SELECT ${batchColumns},b.idempotency_key AS "idempotencyKey"
      FROM public.ai_itrade_industry_batch b WHERE ${scope(c)} AND b.id::text=${id}`);
    if (!b) return null;
    const rows = await c.tx.$queryRaw<CatalogRow[]>(Prisma.sql`SELECT ${rowColumns} FROM public.ai_itrade_industry_row r
      JOIN public.ai_itrade_industry_batch b ON b.id=r.batch_id WHERE ${scope(c)} AND b.id::text=${id} ORDER BY r.row_number ASC`);
    return { ...summary(b), rows, idempotencyKey: b.idempotencyKey, idempotentReplay: false };
  }
  async row(c: KnowledgeOwnerContext, id: string) {
    const [r] = await c.tx.$queryRaw<(CatalogRow & { batchId: string })[]>(Prisma.sql`SELECT ${rowColumns},b.id::text AS "batchId"
      FROM public.ai_itrade_industry_row r JOIN public.ai_itrade_industry_batch b ON b.id=r.batch_id WHERE ${scope(c)} AND r.id::text=${id}`);
    return r ? { batchId: r.batchId, row: r } : null;
  }
  async references(c: KnowledgeOwnerContext, documentId: string, checksum: string) {
    const rows = await c.tx.$queryRaw<(CatalogRow & { batchId: string })[]>(Prisma.sql`SELECT DISTINCT ON (r.revision) ${rowColumns},b.id::text AS "batchId"
      FROM public.ai_itrade_industry_row r JOIN public.ai_itrade_industry_batch b ON b.id=r.batch_id
      WHERE ${scope(c)} AND r.document_id=${documentId} AND r.checksum=${checksum} AND r.status IN ('imported','duplicate')
      ORDER BY r.revision DESC,b.created_at DESC,b.id ASC,r.row_number ASC`);
    // Keep one reference per revision so an older same-checksum row cannot hide the
    // current revision. Only the original query owner can admit that exact revision.
    return rows.map(r => ({ batchId: r.batchId, row: r }));
  }
}
