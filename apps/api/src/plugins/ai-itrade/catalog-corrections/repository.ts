import { Prisma } from "@prisma/client";
import type { KnowledgeOwnerContext } from "../enterprise-knowledge/owner.port";
import type { CatalogCorrectionsRepository, CorrectionRecord } from "./ports";

const scope = (c: KnowledgeOwnerContext) => Prisma.sql`b.project_id=${c.projectId} AND b.enterprise_id=${c.enterpriseId}
  AND b.workspace_id=${c.workspaceId} AND b.member_id=${c.memberId}`;
type DbRecord = Omit<CorrectionRecord, "createdAt"> & { createdAt: Date | string };
/** Uses only the original Gate tx. No body storage, connection, lock or permission owner. */
export class SqlCatalogCorrectionsRepository implements CatalogCorrectionsRepository {
  async list(c: KnowledgeOwnerContext, rowId: string): Promise<readonly CorrectionRecord[]> {
    const rows = await c.tx.$queryRaw<DbRecord[]>(Prisma.sql`SELECT a.id::text, a.attempt_number AS "attemptNumber",
      a.idempotency_key AS "idempotencyKey",a.input_digest AS "inputDigest",a.status,a.document_id AS "documentId",
      a.revision,a.checksum,a.error_code AS "errorCode",a.created_at AS "createdAt"
      FROM public.ai_itrade_catalog_correction_attempt a JOIN public.ai_itrade_industry_row r ON r.id=a.row_id
      JOIN public.ai_itrade_industry_batch b ON b.id=r.batch_id
      WHERE ${scope(c)} AND r.id::text=${rowId} ORDER BY a.attempt_number ASC LIMIT 4`);
    return rows.map(a => ({ ...a, createdAt: new Date(a.createdAt).toISOString() }));
  }
  async save(c: KnowledgeOwnerContext, rowId: string, a: CorrectionRecord): Promise<void> {
    const count = await c.tx.$executeRaw(Prisma.sql`INSERT INTO public.ai_itrade_catalog_correction_attempt
      (id,row_id,attempt_number,idempotency_key,input_digest,status,document_id,revision,checksum,error_code,created_at)
      SELECT ${a.id}::uuid,r.id,${a.attemptNumber},${a.idempotencyKey},${a.inputDigest},${a.status},${a.documentId},${a.revision},${a.checksum},${a.errorCode},${a.createdAt}::timestamptz
      FROM public.ai_itrade_industry_row r JOIN public.ai_itrade_industry_batch b ON b.id=r.batch_id
      WHERE ${scope(c)} AND r.id::text=${rowId} AND r.status='invalid'`);
    if (count !== 1) throw new Error("Correction original row unavailable");
    await c.tx.auditLog.create({ data: { module: "ai-itrade", action: "catalog_correction_attempted", userId: c.memberId,
      workspaceId: c.workspaceId, method: "POST", path: `/api/client/plugins/ai-itrade/catalog-corrections/rows/${rowId}`, status: "success",
      resourceType: "ai_itrade_catalog_correction_attempt", resourceId: a.id, requestSummary: { correlationId: c.correlationId || "unavailable" },
      afterData: { enterpriseId: c.enterpriseId, rowId, attemptNumber: a.attemptNumber, inputDigest: a.inputDigest, status: a.status,
        documentId: a.documentId, revision: a.revision, checksum: a.checksum, errorCode: a.errorCode } } });
  }
}
