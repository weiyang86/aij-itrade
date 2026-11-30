import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { KnowledgeSharingRepository, SharingOperation, SharingPublicationRecord, SharingRequestRecord, SharingScope } from "./ports";
import type { SharingDecision } from "./types";

const requestColumns = Prisma.sql`r.id,r.project_id AS "projectId",r.enterprise_id AS "enterpriseId",r.workspace_id AS "workspaceId",
  r.document_id AS "documentId",r.source_revision AS "sourceRevision",r.source_digest AS "sourceDigest",r.purpose,
  r.author_member_id AS "authorMemberId",r.applicant_member_id AS "applicantMemberId",r.status,r.revision,
  r.created_at AS "createdAt",r.decision AS "decisionKind",r.decision_reason AS "decisionReason",
  r.reviewer_member_id AS "reviewerMemberId",r.decided_at AS "decidedAt",r.apply_key AS "applyKey",r.apply_fingerprint AS "applyFingerprint"`;
const publicationColumns = Prisma.sql`p.id,p.request_id AS "requestId",p.project_id AS "projectId",p.enterprise_id AS "enterpriseId",
  p.workspace_id AS "workspaceId",p.document_id AS "documentId",p.source_revision AS "sourceRevision",p.source_digest AS "sourceDigest",
  p.status,p.current,p.revision,p.published_by_member_id AS "publishedByMemberId",p.published_at AS "publishedAt",
  p.withdrawn_by_member_id AS "withdrawnByMemberId",p.withdrawn_at AS "withdrawnAt",p.withdrawal_reason AS "withdrawalReason"`;
type DbRequest = Omit<SharingRequestRecord, "createdAt" | "decision"> & {
  createdAt: Date | string; decisionKind: SharingDecision["decision"] | null; decisionReason: string | null;
  reviewerMemberId: string | null; decidedAt: Date | string | null;
};
type DbPublication = Omit<SharingPublicationRecord, "publishedAt" | "withdrawnAt"> & { publishedAt: Date | string; withdrawnAt: Date | string | null };
const iso = (date: Date | string) => new Date(date).toISOString();
function requestWire(row: DbRequest): SharingRequestRecord {
  const { decisionKind, decisionReason, reviewerMemberId, decidedAt, ...rest } = row;
  if (decisionKind && (!reviewerMemberId || decisionReason === null || !decidedAt)) throw new ServiceUnavailableException("Sharing decision unavailable");
  return { ...rest, createdAt: iso(row.createdAt), decision: decisionKind ? {
    decision: decisionKind, reason: decisionReason!, reviewerMemberId: reviewerMemberId!, decidedAt: iso(decidedAt!),
  } : null };
}
const publicationWire = (row: DbPublication): SharingPublicationRecord => ({ ...row, publishedAt: iso(row.publishedAt), withdrawnAt: row.withdrawnAt ? iso(row.withdrawnAt) : null });
const requestScope = (s: SharingScope) => Prisma.sql`r.project_id=${s.projectId} AND r.enterprise_id=${s.enterpriseId} AND r.workspace_id=${s.workspaceId}`;
const publicationScope = (s: SharingScope) => Prisma.sql`p.project_id=${s.projectId} AND p.enterprise_id=${s.enterpriseId} AND p.workspace_id=${s.workspaceId}`;
const sourceJoin = Prisma.sql`JOIN public.ai_knowledge_document d ON d.id=r.document_id AND d.workspace_id=r.workspace_id
  AND d.application_code='ai-itrade' AND d.application_scope_id=r.enterprise_id AND d.created_by_member_id=r.author_member_id
  AND d.status='active' AND d.deleted_at IS NULL
  JOIN public.member_user source_author ON source_author.id=d.created_by_member_id AND source_author.status='active' AND source_author.deleted_at IS NULL
  JOIN public.client_workspace_membership source_membership ON source_membership.member_id=source_author.id AND source_membership.workspace_id=d.workspace_id
    AND source_membership.status='active' AND source_membership.deleted_at IS NULL AND source_membership.disabled_at IS NULL AND source_membership.removed_at IS NULL
  JOIN public.ai_knowledge_document_version v ON v.document_id=r.document_id AND v.revision=r.source_revision AND v.status='active'`;

/** Stateless SQL metadata adapter. It neither opens transactions nor reads/stores original content. */
@Injectable()
export class SqlKnowledgeSharingRepository implements KnowledgeSharingRepository {
  async idempotencyLock(s: SharingScope, kind: "apply" | "publish" | "withdraw", key: string) {
    await s.tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["ai-itrade.knowledge-sharing.idempotency", s.projectId, s.enterpriseId, s.workspaceId, s.memberId, kind, key])},0))`;
  }
  async documentLock(s: SharingScope, documentId: string) {
    // Root already holds original enterprise/member/source locks. One namespace and stable per-document lock for ALL transitions/read pointers.
    await s.tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["ai-itrade.knowledge-sharing", s.projectId, s.enterpriseId, s.workspaceId, documentId])},0))`;
  }
  async request(s: SharingScope, id: string, lock = false) {
    const rows = await s.tx.$queryRaw<DbRequest[]>(Prisma.sql`SELECT ${requestColumns} FROM public.ai_itrade_knowledge_share_request r
      WHERE ${requestScope(s)} AND r.id=${id}::uuid ${lock ? Prisma.sql`FOR UPDATE OF r` : Prisma.empty}`);
    return rows.length === 1 ? requestWire(rows[0]) : null;
  }
  async requestByKey(s: SharingScope, key: string) {
    const rows = await s.tx.$queryRaw<DbRequest[]>(Prisma.sql`SELECT ${requestColumns} FROM public.ai_itrade_knowledge_share_request r
      WHERE ${requestScope(s)} AND r.applicant_member_id=${s.memberId} AND r.apply_key=${key}`);
    return rows.length === 1 ? requestWire(rows[0]) : null;
  }
  async insertRequest(s: SharingScope, r: SharingRequestRecord) {
    await s.tx.$executeRaw`INSERT INTO public.ai_itrade_knowledge_share_request
      (id,project_id,enterprise_id,workspace_id,document_id,source_revision,source_digest,purpose,author_member_id,applicant_member_id,apply_key,apply_fingerprint,created_at)
      VALUES (${r.id}::uuid,${s.projectId},${s.enterpriseId},${s.workspaceId},${r.documentId},${r.sourceRevision},${r.sourceDigest},${r.purpose},
        ${r.authorMemberId},${s.memberId},${r.applyKey},${r.applyFingerprint},${new Date(r.createdAt)})
      ON CONFLICT (project_id,enterprise_id,workspace_id,applicant_member_id,apply_key) DO NOTHING`;
    const row = await this.requestByKey(s, r.applyKey); if (!row) throw new ServiceUnavailableException("Sharing request unavailable"); return row;
  }
  async requests(s: SharingScope, q: { queue: "mine" | "review"; page: number; pageSize: number }) {
    const actor = q.queue === "mine" ? Prisma.sql`(r.author_member_id=${s.memberId} OR r.applicant_member_id=${s.memberId})`
      : Prisma.sql`r.author_member_id<>${s.memberId} AND r.applicant_member_id<>${s.memberId}`;
    // One statement keeps page and count consistent. Only metadata is aggregated; original d/v content is never selected.
    const [result] = await s.tx.$queryRaw<{ total: number; items: DbRequest[] }[]>(Prisma.sql`WITH visible AS (
      SELECT ${requestColumns} FROM public.ai_itrade_knowledge_share_request r ${sourceJoin} WHERE ${requestScope(s)} AND ${actor})
      SELECT (SELECT count(*)::int FROM visible) AS total,
        (SELECT COALESCE(jsonb_agg(x ORDER BY x."createdAt" DESC,x.id DESC),'[]'::jsonb)
          FROM (SELECT * FROM visible ORDER BY "createdAt" DESC,id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) x) AS items`);
    if (!result || !Array.isArray(result.items)) throw new ServiceUnavailableException("Sharing list unavailable");
    return { items: result.items.map(requestWire), total: result.total, page: q.page, pageSize: q.pageSize };
  }
  async decide(s: SharingScope, r: SharingRequestRecord, d: SharingDecision) {
    const n = await s.tx.$executeRaw`UPDATE public.ai_itrade_knowledge_share_request SET status=${d.decision === "approve" ? "approved" : "returned"},
      revision=revision+1,decision=${d.decision},decision_reason=${d.reason},reviewer_member_id=${s.memberId},decided_at=${new Date(d.decidedAt)}
      WHERE id=${r.id}::uuid AND project_id=${s.projectId} AND enterprise_id=${s.enterpriseId} AND workspace_id=${s.workspaceId}
        AND revision=${r.revision} AND revision=1 AND status='pending' AND decision IS NULL
        AND author_member_id<>${s.memberId} AND applicant_member_id<>${s.memberId}`;
    return n === 1;
  }
  async publicationForRequest(s: SharingScope, requestId: string) {
    const rows = await s.tx.$queryRaw<DbPublication[]>(Prisma.sql`SELECT ${publicationColumns} FROM public.ai_itrade_knowledge_share_publication p
      WHERE ${publicationScope(s)} AND p.request_id=${requestId}::uuid`);
    return rows.length === 1 ? publicationWire(rows[0]) : null;
  }
  async publication(s: SharingScope, id: string) {
    const rows = await s.tx.$queryRaw<DbPublication[]>(Prisma.sql`SELECT ${publicationColumns} FROM public.ai_itrade_knowledge_share_publication p
      WHERE ${publicationScope(s)} AND p.id=${id}::uuid`);
    return rows.length === 1 ? publicationWire(rows[0]) : null;
  }
  async published(s: SharingScope, limit?: number) {
    if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 501)) throw new ServiceUnavailableException("Sharing candidate limit unavailable");
    const rows = await s.tx.$queryRaw<DbPublication[]>(Prisma.sql`SELECT ${publicationColumns} FROM public.ai_itrade_knowledge_share_publication p
      JOIN public.ai_itrade_knowledge_share_request r ON r.id=p.request_id AND r.project_id=p.project_id AND r.enterprise_id=p.enterprise_id
        AND r.workspace_id=p.workspace_id AND r.document_id=p.document_id AND r.source_revision=p.source_revision AND r.source_digest=p.source_digest
      ${sourceJoin} WHERE ${publicationScope(s)} AND p.current=true AND p.status='published' AND p.withdrawn_at IS NULL
        AND r.status='approved' AND r.decision='approve' AND r.reviewer_member_id<>r.author_member_id AND r.reviewer_member_id<>r.applicant_member_id
      ORDER BY p.document_id,p.id ${limit === undefined ? Prisma.empty : Prisma.sql`LIMIT ${limit}`}`);
    return rows.map(publicationWire);
  }
  async operation(s: SharingScope, kind: SharingOperation["kind"], key: string) {
    const rows = await s.tx.$queryRaw<SharingOperation[]>`SELECT request_id AS "requestId",actor_member_id AS "actorMemberId",kind,key,fingerprint
      FROM public.ai_itrade_knowledge_share_operation WHERE project_id=${s.projectId} AND enterprise_id=${s.enterpriseId} AND workspace_id=${s.workspaceId}
        AND actor_member_id=${s.memberId} AND kind=${kind} AND key=${key}`;
    return rows.length === 1 ? rows[0] : null;
  }
  private async insertOperation(s: SharingScope, op: SharingOperation) {
    // A unique-key collision aborts the whole transaction; no catch/read in the poisoned transaction.
    await s.tx.$executeRaw`INSERT INTO public.ai_itrade_knowledge_share_operation
      (project_id,enterprise_id,workspace_id,actor_member_id,kind,key,fingerprint,request_id)
      VALUES (${s.projectId},${s.enterpriseId},${s.workspaceId},${s.memberId},${op.kind},${op.key},${op.fingerprint},${op.requestId}::uuid)`;
  }
  async publish(s: SharingScope, r: SharingRequestRecord, p: SharingPublicationRecord, op: SharingOperation) {
    const n = await s.tx.$executeRaw`UPDATE public.ai_itrade_knowledge_share_request SET revision=revision+1
      WHERE id=${r.id}::uuid AND project_id=${s.projectId} AND enterprise_id=${s.enterpriseId} AND workspace_id=${s.workspaceId}
        AND revision=${r.revision} AND status='approved' AND decision='approve'
        AND (author_member_id=${s.memberId} OR applicant_member_id=${s.memberId})`;
    if (n !== 1) return false;
    await s.tx.$executeRaw`UPDATE public.ai_itrade_knowledge_share_publication SET current=false,revision=revision+1
      WHERE project_id=${s.projectId} AND enterprise_id=${s.enterpriseId} AND workspace_id=${s.workspaceId} AND document_id=${r.documentId} AND current=true`;
    await s.tx.$executeRaw`INSERT INTO public.ai_itrade_knowledge_share_publication
      (id,request_id,project_id,enterprise_id,workspace_id,document_id,source_revision,source_digest,published_by_member_id,published_at)
      VALUES (${p.id}::uuid,${r.id}::uuid,${s.projectId},${s.enterpriseId},${s.workspaceId},${r.documentId},${r.sourceRevision},${r.sourceDigest},${s.memberId},${new Date(p.publishedAt)})`;
    await this.insertOperation(s, op); return true;
  }
  async withdraw(s: SharingScope, r: SharingRequestRecord, p: SharingPublicationRecord, reason: string, op: SharingOperation) {
    const n = await s.tx.$executeRaw`UPDATE public.ai_itrade_knowledge_share_request SET revision=revision+1
      WHERE id=${r.id}::uuid AND project_id=${s.projectId} AND enterprise_id=${s.enterpriseId} AND workspace_id=${s.workspaceId}
        AND revision=${r.revision} AND status='approved' AND (author_member_id=${s.memberId} OR applicant_member_id=${s.memberId})`;
    if (n !== 1) return false;
    const changed = await s.tx.$executeRaw`UPDATE public.ai_itrade_knowledge_share_publication SET current=false,status='withdrawn',revision=revision+1,
      withdrawn_by_member_id=${s.memberId},withdrawn_at=CURRENT_TIMESTAMP,withdrawal_reason=${reason}
      WHERE id=${p.id}::uuid AND request_id=${r.id}::uuid AND project_id=${s.projectId} AND enterprise_id=${s.enterpriseId}
        AND workspace_id=${s.workspaceId} AND status='published' AND revision=${p.revision}`;
    if (changed !== 1) throw new ServiceUnavailableException("Sharing withdrawal unavailable");
    await this.insertOperation(s, op); return true;
  }
}
