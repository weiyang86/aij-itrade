import { Inject, Injectable, Optional, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_SHARED_KNOWLEDGE_QUESTIONS_OWNER, type SharedKnowledgeQuestionsOwner, type SharedKnowledgeOwnerContext } from "./owner.port";
import { projectExport, projectOriginal, projectPage, projectQuestion, projectSource, projectSummary } from "./projection";
import { SharedKnowledgeEnterpriseDto, SharedKnowledgePageDto, SharedKnowledgeSubmitDto, sharedKnowledgeId, sharedKnowledgeInput } from "./shared-knowledge-questions.dto";

@Injectable()
export class SharedKnowledgeQuestionsService {
  constructor(@Optional() @Inject(ITRADE_SHARED_KNOWLEDGE_QUESTIONS_OWNER) private readonly owner?: SharedKnowledgeQuestionsOwner) {}
  private async run<T>(request: ClientRequest, enterpriseId: string, operation: (context: SharedKnowledgeOwnerContext) => Promise<T>): Promise<T> {
    if (!this.owner || ["listSources", "submit", "listQuestions", "readQuestion", "source", "exportQuestion"].some(k => typeof this.owner![k as keyof SharedKnowledgeQuestionsOwner] !== "function")) {
      throw new ServiceUnavailableException({ code: "ITRADE_SHARED_KNOWLEDGE_QUESTIONS_OWNER_NOT_CONFIGURED" });
    }
    const c = request.clientClaims;
    if (!c || c.sub !== request.client?.id || !/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(c.sub) || !/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(c.sessionId)
      || !Number.isSafeInteger(c.tokenVersion) || c.tokenVersion < 0) throw new UnauthorizedException({ code: "SHARED_KNOWLEDGE_SESSION_REQUIRED" });
    const claims = Object.freeze({ sub: c.sub, sessionId: c.sessionId, tokenVersion: c.tokenVersion });
    const value = await operation(Object.freeze({ request, claims, enterpriseId, visibility: "own", correlationId: request.correlationId }));
    const live = request.clientClaims;
    if (request.client?.id !== claims.sub || live?.sub !== claims.sub || live?.sessionId !== claims.sessionId || live?.tokenVersion !== claims.tokenVersion) {
      throw new UnauthorizedException({ code: "SHARED_KNOWLEDGE_SESSION_CHANGED" });
    }
    return value;
  }
  async sources(r: ClientRequest, raw: unknown) {
    const d = sharedKnowledgeInput(SharedKnowledgePageDto, raw), input = { page: d.page, pageSize: d.pageSize };
    return projectPage(await this.run(r, d.enterpriseId, c => this.owner!.listSources(c, input)), input,
      row => projectSource(row, d.enterpriseId), row => row.id);
  }
  async submit(r: ClientRequest, raw: unknown) {
    const d = sharedKnowledgeInput(SharedKnowledgeSubmitDto, raw);
    const value = projectQuestion(await this.run(r, d.enterpriseId, c => this.owner!.submit(c, {
      publicationId: d.publicationId, question: d.question, idempotencyKey: d.idempotencyKey,
    })), undefined, d.enterpriseId);
    if (value.source.id !== d.publicationId || value.query !== d.question) throw new ServiceUnavailableException({ code: "SHARED_KNOWLEDGE_OWNER_SUBMISSION_MISMATCH" });
    return value;
  }
  async list(r: ClientRequest, raw: unknown) {
    const d = sharedKnowledgeInput(SharedKnowledgePageDto, raw), input = { page: d.page, pageSize: d.pageSize };
    return projectPage(await this.run(r, d.enterpriseId, c => this.owner!.listQuestions(c, input)), input,
      row => projectSummary(row, d.enterpriseId), row => row.question.id);
  }
  async read(r: ClientRequest, rawId: string, raw: unknown) {
    const d = sharedKnowledgeInput(SharedKnowledgeEnterpriseDto, raw), id = sharedKnowledgeId(rawId);
    return projectQuestion(await this.run(r, d.enterpriseId, c => this.owner!.readQuestion(c, id)), id, d.enterpriseId);
  }
  async source(r: ClientRequest, rawId: string, raw: unknown) {
    const d = sharedKnowledgeInput(SharedKnowledgeEnterpriseDto, raw), id = sharedKnowledgeId(rawId);
    return projectOriginal(await this.run(r, d.enterpriseId, c => this.owner!.source(c, id)), id, d.enterpriseId);
  }
  async export(r: ClientRequest, rawId: string, raw: unknown) {
    const d = sharedKnowledgeInput(SharedKnowledgeEnterpriseDto, raw), id = sharedKnowledgeId(rawId);
    return projectExport(await this.run(r, d.enterpriseId, c => this.owner!.exportQuestion(c, id)), d.enterpriseId, id);
  }
}
