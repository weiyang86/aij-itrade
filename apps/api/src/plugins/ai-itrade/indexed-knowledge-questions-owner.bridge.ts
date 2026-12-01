import { ForbiddenException, NotFoundException } from "@nestjs/common";
import type { KnowledgeIndexedSource, KnowledgeOwnerContext } from "../aij-ai/knowledge-application";
import type { IndexedKnowledgeQuestionsOwner, IndexedQuestionContext } from "./indexed-knowledge-questions/owner.port";
import type { IndexedQuestionSubmit, PageInput } from "./indexed-knowledge-questions/types";
import type { KnowledgeIndexService } from "./knowledge-index/knowledge-index.service";
import type { ITradeKnowledgeOwnerBridge } from "./enterprise-knowledge-owner.bridge";
import type { EnterpriseKnowledgeRuntimeService } from "./enterprise-knowledge-runtime/enterprise-knowledge-runtime.service";
import type { BusinessAccessPort } from "./business-access/types";

/** Original-source and original-question composition only; no persistence/runtime copies. */
export class ITradeIndexedKnowledgeQuestionsOwner implements IndexedKnowledgeQuestionsOwner {
  constructor(private readonly access: BusinessAccessPort, private readonly indexes: KnowledgeIndexService,
    private readonly knowledge: ITradeKnowledgeOwnerBridge, private readonly runtime: EnterpriseKnowledgeRuntimeService) {}
  private run<T>(c: IndexedQuestionContext, operation: (scope: KnowledgeOwnerContext) => Promise<T>) {
    return this.access.run(c.request, "view", { enterpriseId: c.enterpriseId, kind: "enterprise-knowledge", event: "enterprise-knowledge.question-read" }, scope => {
      if (scope.memberId !== c.claims.sub || c.request.clientClaims?.sessionId !== c.claims.sessionId) throw new ForbiddenException("Knowledge scope changed");
      return operation({ ...scope, claims: c.claims, correlationId: c.correlationId, visibility: "own" });
    });
  }
  async resolve(c: KnowledgeOwnerContext, ref: KnowledgeIndexedSource) {
    const value = await this.indexes.resolveQuestionSource(c, ref), s = value.source;
    let source;
    if (s.source.kind === "private") {
      const meta = await this.knowledge.selectedSourceMetadata(c, s.source.documentId, s.source.sourceRevision);
      source = { documentId: meta.documentId, documentCode: meta.documentCode, sourceRevision: meta.revision, sourceDigest: s.contentDigest,
        authorMemberId: s.authorMemberId, title: s.title, content: s.content, savedAt: meta.updatedAt };
    } else {
      if (!s.source.publicationId) throw new NotFoundException("Knowledge publication unavailable");
      source = await this.knowledge.publishedVersion(c, { publicationId: s.source.publicationId, documentId: s.source.documentId,
        revision: s.source.sourceRevision, sourceDigest: s.contentDigest, authorMemberId: s.authorMemberId });
    }
    return { source, ranges: ref.chunks.map(({ start, end }) => ({ start, end })) };
  }
  async listIndexes(c: IndexedQuestionContext, page: PageInput) {
    return this.run(c, scope => this.indexes.questionIndexes(scope, page));
  }
  async submit(c: IndexedQuestionContext, input: IndexedQuestionSubmit) {
    const question = await this.runtime.submitIndexed(c.request, { enterpriseId: c.enterpriseId, query: input.query, idempotencyKey: input.requestKey },
      async scope => (await this.indexes.prepareQuestionSource(scope, input.indexId, input.query)).reference);
    return this.project(c, question.id, question);
  }
  async listQuestions(c: IndexedQuestionContext, page: PageInput) {
    return this.run(c, async scope => {
      const rows = await this.knowledge.listIndexedQuestions(scope, page), items = [];
      for (const q of rows.items) {
        const { reference, query } = await this.knowledge.indexedQuestionReference(scope, q.id);
        const { index } = await this.indexes.resolveQuestionSource(scope, reference);
        items.push({ mode: "chunk-lexical/v1" as const, index, query, question: { id: q.id, status: q.status, createdAt: q.createdAt, updatedAt: q.updatedAt } });
      }
      return { ...page, total: rows.total, items };
    });
  }
  async readQuestion(c: IndexedQuestionContext, id: string) {
    return this.project(c, id, await this.runtime.read(c.request, id, { enterpriseId: c.enterpriseId }));
  }
  private project(c: IndexedQuestionContext, id: string, question: Awaited<ReturnType<EnterpriseKnowledgeRuntimeService["read"]>>) {
    return this.run(c, async scope => {
      const { reference, query } = await this.knowledge.indexedQuestionReference(scope, id);
      const { index, inputChunks } = await this.indexes.resolveQuestionSource(scope, reference);
      return { mode: "chunk-lexical/v1" as const, index, inputChunks, query, question };
    });
  }
  citation(c: IndexedQuestionContext, questionId: string, chunkId: string) {
    return this.run(c, async scope => {
      const question = await this.knowledge.readQuestion(scope, questionId);
      if (question.status !== "answered") throw new NotFoundException("Knowledge answer unavailable");
      const { reference } = await this.knowledge.indexedQuestionReference(scope, questionId);
      const { index, inputChunks } = await this.indexes.resolveQuestionSource(scope, reference);
      const chunk = inputChunks.find(v => v.id === chunkId);
      if (!chunk) throw new NotFoundException("Knowledge citation unavailable");
      return { mode: "chunk-lexical/v1" as const, questionId, index, chunk };
    });
  }
}
