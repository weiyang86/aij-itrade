import { Inject, Injectable, Optional, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_INDEXED_KNOWLEDGE_QUESTIONS_OWNER, type IndexedKnowledgeQuestionsOwner, type IndexedQuestionContext } from "./owner.port";
import { enterpriseInput, indexedId, originalId, pageInput, submitInput } from "./indexed-knowledge-questions.dto";
import { projectCitation, projectIndex, projectPage, projectQuestion, projectSummary } from "./projection";

@Injectable()
export class IndexedKnowledgeQuestionsService {
  constructor(@Optional() @Inject(ITRADE_INDEXED_KNOWLEDGE_QUESTIONS_OWNER) private readonly owner?: IndexedKnowledgeQuestionsOwner) {}
  private async run<T>(request: ClientRequest, enterpriseId: string, operation: (c: IndexedQuestionContext) => Promise<T>): Promise<T> {
    if (!this.owner || ["listIndexes", "submit", "listQuestions", "readQuestion", "citation"].some(k => typeof this.owner![k as keyof IndexedKnowledgeQuestionsOwner] !== "function")) {
      throw new ServiceUnavailableException({ code: "ITRADE_INDEXED_KNOWLEDGE_QUESTIONS_OWNER_NOT_CONFIGURED" });
    }
    const c = request.clientClaims, valid = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(v);
    if (!c || c.sub !== request.client?.id || !valid(c.sub) || !valid(c.sessionId) || !Number.isSafeInteger(c.tokenVersion) || c.tokenVersion < 0) {
      throw new UnauthorizedException({ code: "INDEXED_KNOWLEDGE_SESSION_REQUIRED" });
    }
    const claims = Object.freeze({ sub: c.sub, sessionId: c.sessionId, tokenVersion: c.tokenVersion });
    const result = await operation(Object.freeze({ request, claims, enterpriseId, visibility: "own", correlationId: request.correlationId }));
    const live = request.clientClaims;
    if (request.client?.id !== claims.sub || live?.sub !== claims.sub || live.sessionId !== claims.sessionId || live.tokenVersion !== claims.tokenVersion) {
      throw new UnauthorizedException({ code: "INDEXED_KNOWLEDGE_SESSION_CHANGED" });
    }
    return result;
  }
  async indexes(r: ClientRequest, raw: unknown) {
    const d = pageInput(raw), p = { page: d.page, pageSize: d.pageSize };
    return projectPage(await this.run(r, d.enterpriseId, c => this.owner!.listIndexes(c, p)), p, row => projectIndex(row, true), row => row.id);
  }
  async submit(r: ClientRequest, raw: unknown) {
    const d = submitInput(raw), value = projectQuestion(await this.run(r, d.enterpriseId, c => this.owner!.submit(c, { indexId: d.indexId, query: d.query, requestKey: d.requestKey })));
    if (value.index.id !== d.indexId || value.query !== d.query) throw new ServiceUnavailableException({ code: "INDEXED_KNOWLEDGE_SUBMISSION_MISMATCH" });
    return value;
  }
  async list(r: ClientRequest, raw: unknown) {
    const d = pageInput(raw), p = { page: d.page, pageSize: d.pageSize };
    return projectPage(await this.run(r, d.enterpriseId, c => this.owner!.listQuestions(c, p)), p, projectSummary, row => row.question.id);
  }
  async read(r: ClientRequest, rawId: string, raw: unknown) {
    const d = enterpriseInput(raw), id = originalId(rawId);
    return projectQuestion(await this.run(r, d.enterpriseId, c => this.owner!.readQuestion(c, id)), id);
  }
  async citation(r: ClientRequest, rawId: string, rawChunkId: string, raw: unknown) {
    const d = enterpriseInput(raw), id = originalId(rawId), chunkId = indexedId(rawChunkId);
    return projectCitation(await this.run(r, d.enterpriseId, c => this.owner!.citation(c, id, chunkId)), id, chunkId);
  }
}
