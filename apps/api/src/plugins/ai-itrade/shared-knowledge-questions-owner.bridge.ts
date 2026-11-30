import { NotFoundException, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import type { KnowledgeOwnerContext } from "../aij-ai/knowledge-application";
import type { WorkspaceContextService } from "../../client-workspaces/workspace-context.service";
import type { BusinessAccessPort } from "./business-access/types";
import type { ITradeKnowledgeOwnerBridge } from "./enterprise-knowledge-owner.bridge";
import type { EnterpriseKnowledgeRuntimeService } from "./enterprise-knowledge-runtime/enterprise-knowledge-runtime.service";
import type { KnowledgeSharingRepository } from "./knowledge-sharing/ports";
import type { KnowledgeSharingService } from "./knowledge-sharing/knowledge-sharing.service";
import type { SharedKnowledgeOwnerContext as Context, SharedKnowledgePageInput as Page, SharedKnowledgeQuestionsOwner, SharedKnowledgeSubmit } from "./shared-knowledge-questions/owner.port";
import type { SharedKnowledgeSource, SharedKnowledgeSummary } from "./shared-knowledge-questions/types";

const missing = () => new NotFoundException("Shared knowledge question unavailable");
/** Composition only: metadata references the original retained question and live
 * publication; no body/answer mirror, no transaction opener or model owner. */
export class ITradeSharedKnowledgeQuestionsOwner implements SharedKnowledgeQuestionsOwner {
  constructor(private readonly access: BusinessAccessPort, private readonly owner: ITradeKnowledgeOwnerBridge,
    private readonly runtime: EnterpriseKnowledgeRuntimeService, private readonly metadata: KnowledgeSharingRepository,
    private readonly sharing: KnowledgeSharingService,
    private readonly workspaces: Pick<WorkspaceContextService, "permissionsInTransaction">) {}
  private run<T>(c: Context, action: "view" | "operate" | "export", operation: (scope: KnowledgeOwnerContext) => Promise<T>) {
    const live = c.request.clientClaims;
    if (!live || live.sub !== c.claims.sub || live.sessionId !== c.claims.sessionId || live.tokenVersion !== c.claims.tokenVersion || c.request.client?.id !== live.sub)
      throw new UnauthorizedException("Knowledge session changed");
    return this.access.run(c.request, action, { enterpriseId: c.enterpriseId, kind: "enterprise-knowledge", event: `enterprise-knowledge.shared-${action}` },
      scope => operation({ ...scope, claims: c.claims, visibility: "own", correlationId: c.correlationId }));
  }
  private async publication(c: KnowledgeOwnerContext, publicationId: string) {
    const permissions = await this.workspaces.permissionsInTransaction(c.tx, c.memberId, c.workspaceId);
    const scope = { ...c, permissions };
    const p = await this.metadata.publication(scope, publicationId);
    if (!p || p.projectId !== c.projectId || p.enterpriseId !== c.enterpriseId || p.workspaceId !== c.workspaceId ||
        !p.current || p.status !== "published" || p.withdrawnAt !== null) throw missing();
    const r = await this.metadata.request(scope, p.requestId);
    if (!r) throw missing();
    const reference = { publicationId: p.id, documentId: p.documentId, revision: p.sourceRevision, sourceDigest: p.sourceDigest, authorMemberId: r.authorMemberId };
    const source = await this.owner.publishedVersion(c, reference);
    const item: SharedKnowledgeSource = { id: p.id, requestId: p.requestId, documentId: p.documentId, sourceRevision: p.sourceRevision,
      sourceDigest: p.sourceDigest, status: p.status, current: p.current, revision: p.revision, publishedByMemberId: p.publishedByMemberId,
      publishedAt: p.publishedAt, withdrawnByMemberId: p.withdrawnByMemberId, withdrawnAt: p.withdrawnAt, withdrawalReason: p.withdrawalReason,
      enterpriseId: c.enterpriseId, purpose: r.purpose, source: { documentId: source.documentId, documentCode: source.documentCode,
        title: source.title, sourceRevision: source.sourceRevision, sourceDigest: source.sourceDigest, authorMemberId: source.authorMemberId, savedAt: source.savedAt } };
    return { reference, item };
  }
  listSources(c: Context, q: Page) { return this.sharing.published(c.request, { enterpriseId: c.enterpriseId, ...q }); }
  async submit(c: Context, input: SharedKnowledgeSubmit) {
    const intent = await this.run(c, "operate", async scope => {
      const p = await this.publication(scope, input.publicationId);
      return this.owner.submitPublishedQuestion(scope, { query: input.question,
        idempotencyKey: "shared:" + createHash("sha256").update(input.idempotencyKey).digest("hex"), source: p.reference });
    });
    // The existing runtime prepares/rechecks the captured publication through the
    // original owner, executes outside the Gate tx, and checks it again at commit.
    const runtime = await this.runtime.refresh(c.request, intent.id, { enterpriseId: c.enterpriseId });
    const result = await this.readQuestion(c, intent.id);
    return runtime.runtime ? { ...result, question: { ...result.question, runtime: runtime.runtime } } : result;
  }
  private async binding(c: KnowledgeOwnerContext, id: string) {
    const [row] = await c.tx.$queryRaw<{ query: string; publicationId: string }[]>`
      SELECT query,application_context->'publishedSource'->>'publicationId' AS "publicationId"
      FROM public.ai_knowledge_question WHERE id=${id} AND workspace_id=${c.workspaceId} AND member_id=${c.memberId}
        AND application_code='ai-itrade' AND application_scope_id=${c.enterpriseId} AND deleted_at IS NULL
        AND application_context->>'projectId'=${c.projectId} AND application_context->'publishedSource' IS NOT NULL`;
    if (!row || !/^[a-f0-9-]{36}$/.test(row.publicationId)) throw missing();
    const { item: source } = await this.publication(c, row.publicationId);
    return { source, query: row.query };
  }
  async readQuestion(c: Context, id: string) {
    const first = await this.run(c, "view", async scope => ({ ...await this.binding(scope, id), question: await this.owner.readQuestion(scope, id) }));
    if (!["queued", "running"].includes(first.question.status)) return first;
    // GET only reconciles an existing run; it never submits a missing run.
    const runtime = await this.runtime.read(c.request, id, { enterpriseId: c.enterpriseId });
    const result = await this.run(c, "view", async scope => ({ ...await this.binding(scope, id), question: await this.owner.readQuestion(scope, id) }));
    return runtime.runtime ? { ...result, question: { ...result.question, runtime: runtime.runtime } } : result;
  }
  listQuestions(c: Context, q: Page) {
    return this.run(c, "view", async scope => {
      await this.owner.assertQueryAccess(scope);
      const from = Prisma.sql`FROM public.ai_knowledge_question q
        JOIN public.ai_itrade_knowledge_share_publication p ON p.id::text=q.application_context->'publishedSource'->>'publicationId'
        JOIN public.ai_itrade_knowledge_share_request r ON r.id=p.request_id
        JOIN public.ai_knowledge_document d ON d.id=p.document_id
        JOIN public.ai_knowledge_document_version v ON v.document_id=p.document_id AND v.revision=p.source_revision
        JOIN public.member_user u ON u.id=r.author_member_id
        JOIN public.client_workspace_membership m ON m.member_id=u.id AND m.workspace_id=p.workspace_id
        WHERE q.member_id=${scope.memberId} AND q.workspace_id=${scope.workspaceId} AND q.application_code='ai-itrade'
          AND q.application_scope_id=${scope.enterpriseId} AND q.deleted_at IS NULL AND q.content_purged_at IS NULL
          AND q.created_at>clock_timestamp()-interval '7 days' AND q.application_context->>'projectId'=${scope.projectId}
          AND p.project_id=${scope.projectId} AND p.enterprise_id=${scope.enterpriseId} AND p.workspace_id=${scope.workspaceId}
          AND p.current AND p.status='published' AND p.withdrawn_at IS NULL
          AND r.status='approved' AND r.decision='approve' AND r.reviewer_member_id<>r.author_member_id AND r.reviewer_member_id<>r.applicant_member_id
          AND d.application_code='ai-itrade' AND d.application_scope_id=${scope.enterpriseId} AND d.workspace_id=${scope.workspaceId}
          AND d.created_by_member_id=r.author_member_id AND d.status='active' AND d.deleted_at IS NULL AND v.status='active'
          AND u.status='active' AND u.deleted_at IS NULL AND m.status='active' AND m.deleted_at IS NULL AND m.disabled_at IS NULL AND m.removed_at IS NULL`;
      const [page] = await scope.tx.$queryRaw<{ total: number; items: { id: string }[] }[]>(Prisma.sql`WITH visible AS (SELECT q.id,q.created_at ${from})
        SELECT (SELECT count(*)::int FROM visible) AS total,(SELECT coalesce(jsonb_agg(x),'[]'::jsonb)
          FROM (SELECT id FROM visible ORDER BY created_at DESC,id LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) x) AS items`);
      const items: SharedKnowledgeSummary[] = [];
      for (const row of page.items) {
        const binding = await this.binding(scope, row.id), question = await this.owner.readQuestion(scope, row.id);
        items.push({ ...binding, question: { id: question.id, status: question.status, createdAt: question.createdAt, updatedAt: question.updatedAt } });
      }
      return { ...q, total: page.total, items };
    });
  }
  source(c: Context, id: string) {
    return this.run(c, "view", async scope => {
      const b = await this.binding(scope, id), source = await this.owner.citation(scope, id, b.source.documentId);
      return { source: b.source, original: { ...source, sourceState: "PUBLISHED_VERSION" as const } };
    });
  }
  exportQuestion(c: Context, id: string) {
    return this.run(c, "export", async scope => {
      const b = await this.binding(scope, id), question = await this.owner.readQuestion(scope, id);
      return { format: "ai-itrade-shared-knowledge-question/v1" as const, enterpriseId: scope.enterpriseId, exportedAt: new Date().toISOString(),
        source: b.source, questionId: id, question: b.query, status: question.status, answer: question.answer,
        citations: question.citations, createdAt: question.createdAt };
    });
  }
}
