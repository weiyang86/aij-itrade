import { ConflictException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { BusinessAccessPort, BusinessScope } from "./business-access/types";
import type { KnowledgeOwnerContext } from "./enterprise-knowledge/owner.port";
import type { ITradeKnowledgeOwnerBridge } from "./enterprise-knowledge-owner.bridge";
import type { EnterpriseKnowledgeRuntimeService } from "./enterprise-knowledge-runtime/enterprise-knowledge-runtime.service";
import type { TradeNewsOwner, TradeNewsOwnerContext, TradeNewsPageInput, TradeNewsSubmit } from "./trade-news/owner.port";
import type { TradeNewsCategory, TradeNewsSource, TradeNewsSummary } from "./trade-news/types";

type Registration = { source_document_id: string; source_revision: number; category: TradeNewsCategory; sample_date: string };
type Ctx = TradeNewsOwnerContext;
type Page = TradeNewsPageInput;
/** Metadata only composition, original source/question/runtime and current identity remain the only truth. */
export class ITradeTradeNewsOwnerBridge implements TradeNewsOwner {
  constructor(private readonly access: BusinessAccessPort, private readonly owner: ITradeKnowledgeOwnerBridge,
    private readonly runtime: EnterpriseKnowledgeRuntimeService) {}
  private run<T>(c: Ctx, action: "view" | "operate" | "export", operation: (scope: KnowledgeOwnerContext) => Promise<T>) {
    if (c.request.clientClaims?.sub !== c.claims.sub || c.request.clientClaims.sessionId !== c.claims.sessionId ||
      c.request.clientClaims.tokenVersion !== c.claims.tokenVersion || c.request.client?.id !== c.claims.sub) throw new UnauthorizedException("Knowledge session changed");
    return this.access.run(c.request, action, { enterpriseId: c.enterpriseId, kind: "enterprise-knowledge",
      event: `enterprise-knowledge.news-${action}` }, scope => operation({ ...scope, claims: c.claims, visibility: "own", correlationId: c.correlationId }));
  }
  private scope(c: Pick<BusinessScope, "projectId" | "enterpriseId" | "workspaceId" | "memberId">, requireCurrent = true) {
    return Prisma.sql`s.project_id=${c.projectId} AND s.enterprise_id=${c.enterpriseId} AND s.workspace_id=${c.workspaceId} AND s.owner_member_id=${c.memberId}
      AND d.workspace_id=s.workspace_id AND d.application_code='ai-itrade' AND d.application_scope_id=s.enterprise_id
      AND d.created_by_member_id=s.owner_member_id AND d.deleted_at IS NULL AND d.status='active'
      ${requireCurrent ? Prisma.sql`AND d.revision=s.source_revision` : Prisma.empty}`;
  }
  private async sourceMetadata(c: KnowledgeOwnerContext, r: Registration): Promise<TradeNewsSource> {
    const source = await this.owner.selectedSourceMetadata(c, r.source_document_id, r.source_revision);
    return { sourceDocumentId: source.documentId, sourceRevision: source.revision, documentCode: source.documentCode, title: source.title,
      updatedAt: source.updatedAt, category: r.category, sampleDate: r.sample_date, synthetic: true };
  }
  private async registration(c: KnowledgeOwnerContext, documentId: string, revision: number) {
    const rows = await c.tx.$queryRaw<Registration[]>(Prisma.sql`SELECT s.source_document_id,s.source_revision,s.category,to_char(s.sample_date,'YYYY-MM-DD') AS sample_date
      FROM public.ai_itrade_trade_news_source s JOIN public.ai_knowledge_document d ON d.id=s.source_document_id
      WHERE ${this.scope(c, false)} AND s.source_document_id=${documentId} AND s.source_revision=${revision} FOR SHARE OF s,d`);
    if (rows.length !== 1) throw new NotFoundException("Trade news source unavailable");
    return this.sourceMetadata(c, rows[0]);
  }
  listSources(c: Ctx, input: Page & { category?: TradeNewsCategory }) {
    return this.run(c, "view", async scope => {
      const where = Prisma.sql`${this.scope(scope)} ${input.category ? Prisma.sql`AND s.category=${input.category}` : Prisma.empty}`;
      const [{ total }] = await scope.tx.$queryRaw<{ total: number }[]>(Prisma.sql`SELECT count(*)::int AS total FROM public.ai_itrade_trade_news_source s
        JOIN public.ai_knowledge_document d ON d.id=s.source_document_id WHERE ${where}`);
      const rows = await scope.tx.$queryRaw<Registration[]>(Prisma.sql`SELECT s.source_document_id,s.source_revision,s.category,to_char(s.sample_date,'YYYY-MM-DD') AS sample_date
        FROM public.ai_itrade_trade_news_source s JOIN public.ai_knowledge_document d ON d.id=s.source_document_id WHERE ${where}
        ORDER BY s.sample_date DESC,s.source_document_id OFFSET ${(input.page - 1) * input.pageSize} LIMIT ${input.pageSize} FOR SHARE OF s,d`);
      // Empty lists must still assert original knowledge.query, not merely enterprise admission.
      await this.owner.assertQueryAccess(scope);
      const items = [];
      for (const row of rows) items.push(await this.sourceMetadata(scope, row));
      return { items, total, page: input.page, pageSize: input.pageSize };
    });
  }
  async submit(c: Ctx, input: TradeNewsSubmit) {
    const intent = await this.run(c, "operate", async scope => {
      const source = await this.registration(scope, input.sourceDocumentId, input.sourceRevision);
      const question = await this.owner.submitSelectedQuestion(scope, { documentId: source.sourceDocumentId, revision: source.sourceRevision,
        query: input.question, idempotencyKey: "news:" + createHash("sha256").update(input.idempotencyKey).digest("hex") });
      const [previous] = await scope.tx.$queryRaw<{ source_document_id: string; source_revision: number }[]>`
        SELECT source_document_id,source_revision FROM public.ai_itrade_trade_news_question WHERE question_id=${question.id} FOR SHARE`;
      if (previous && (previous.source_document_id !== source.sourceDocumentId || previous.source_revision !== source.sourceRevision)) throw new ConflictException("Trade news source conflict");
      if (!previous) await scope.tx.$executeRaw`INSERT INTO public.ai_itrade_trade_news_question(question_id,source_document_id,source_revision)
        VALUES(${question.id},${source.sourceDocumentId},${source.sourceRevision})`;
      return { source, question };
    });
    // Original runtime performs model work OUTSIDE the admission transaction, then reauthorizes before result commit.
    const runtime = await this.runtime.submitSelected(c.request, { enterpriseId: c.enterpriseId, documentId: intent.source.sourceDocumentId,
      revision: intent.source.sourceRevision, query: input.question, idempotencyKey: "news:" + createHash("sha256").update(input.idempotencyKey).digest("hex") });
    const result = await this.readQuestion(c, intent.question.id);
    return runtime.id === result.question.id && runtime.runtime ? { ...result, question: { ...result.question, runtime: runtime.runtime } } : result;
  }
  private async binding(c: KnowledgeOwnerContext, id: string) {
    const [row] = await c.tx.$queryRaw<{ source_document_id: string; source_revision: number; query: string }[]>`
      SELECT n.source_document_id,n.source_revision,q.query FROM public.ai_itrade_trade_news_question n
      JOIN public.ai_knowledge_question q ON q.id=n.question_id
      WHERE n.question_id=${id} AND q.member_id=${c.memberId} AND q.workspace_id=${c.workspaceId}
        AND q.application_code='ai-itrade' AND q.application_scope_id=${c.enterpriseId} AND q.deleted_at IS NULL FOR SHARE OF n`;
    if (!row) throw new NotFoundException("Trade news question unavailable");
    return { source: await this.registration(c, row.source_document_id, row.source_revision), query: row.query };
  }
  async readQuestion(c: Ctx, id: string) {
    const first = await this.run(c, "view", async scope => ({ ...await this.binding(scope, id), question: await this.owner.readQuestion(scope, id) }));
    if (!["queued", "running"].includes(first.question.status)) return first;
    // GET can reconcile the existing original Run only. It never submits a missing/new model Run.
    const runtime = await this.runtime.read(c.request, id, { enterpriseId: c.enterpriseId });
    const result = await this.run(c, "view", async scope => ({ ...await this.binding(scope, id), question: await this.owner.readQuestion(scope, id) }));
    return runtime.id === result.question.id && runtime.runtime ? { ...result, question: { ...result.question, runtime: runtime.runtime } } : result;
  }
  listQuestions(c: Ctx, input: Page) {
    return this.run(c, "view", async scope => {
      await this.owner.assertQueryAccess(scope);
      const where = Prisma.sql`${this.scope(scope)} AND q.member_id=${scope.memberId} AND q.workspace_id=${scope.workspaceId}
        AND q.application_code='ai-itrade' AND q.application_scope_id=${scope.enterpriseId} AND q.deleted_at IS NULL
        AND q.content_purged_at IS NULL AND q.created_at>clock_timestamp()-interval '7 days'`;
      const from = Prisma.sql`FROM public.ai_itrade_trade_news_question n JOIN public.ai_knowledge_question q ON q.id=n.question_id
        JOIN public.ai_itrade_trade_news_source s ON s.source_document_id=n.source_document_id AND s.source_revision=n.source_revision
        JOIN public.ai_knowledge_document d ON d.id=s.source_document_id WHERE ${where}`;
      const [{ total }] = await scope.tx.$queryRaw<{ total: number }[]>(Prisma.sql`SELECT count(*)::int AS total ${from}`);
      const rows = await scope.tx.$queryRaw<{ id: string; query: string }[]>(Prisma.sql`SELECT q.id,q.query ${from}
        ORDER BY q.created_at DESC,q.id OFFSET ${(input.page - 1) * input.pageSize} LIMIT ${input.pageSize}`);
      const items: TradeNewsSummary[] = [];
      for (const row of rows) { const q = await this.owner.readQuestion(scope, row.id); items.push({ ...await this.binding(scope, row.id),
        question: { id: q.id, status: q.status, createdAt: q.createdAt, updatedAt: q.updatedAt } }); }
      return { items, total, page: input.page, pageSize: input.pageSize };
    });
  }
  source(c: Ctx, id: string) {
    return this.run(c, "view", async scope => { const b = await this.binding(scope, id);
      return { source: b.source, original: await this.owner.citation(scope, id, b.source.sourceDocumentId) }; });
  }
  exportQuestion(c: Ctx, id: string) {
    return this.run(c, "export", async scope => { const b = await this.binding(scope, id), q = await this.owner.readQuestion(scope, id);
      return { format: "ai-itrade-trade-news/v1" as const, enterpriseId: scope.enterpriseId, exportedAt: new Date().toISOString(),
        source: b.source, questionId: q.id, question: b.query, status: q.status, answer: q.answer, citations: q.citations, createdAt: q.createdAt }; });
  }
}
