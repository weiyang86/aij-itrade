import { BadRequestException, Inject, Injectable, Optional, UnauthorizedException, ServiceUnavailableException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { ClientUploadFile } from "../../../files/client-files.dto";
import { KnowledgeCreateDto, KnowledgeDocumentsDto, KnowledgeEnterpriseDto, KnowledgeImportDto, KnowledgePageDto, KnowledgeQueryDto, KnowledgeSourceDto, KnowledgeSubmitDto, KnowledgeUpdateDto, knowledgeId, knowledgeInput } from "./enterprise-knowledge.dto";
import { ITRADE_KNOWLEDGE_ACCESS, ITRADE_ENTERPRISE_KNOWLEDGE_OWNER, type EnterpriseKnowledgeAccess, type EnterpriseKnowledgeOwner, type KnowledgeEvent, type KnowledgeOwnerContext } from "./owner.port";
import { EnterpriseKnowledgeRuntimeService } from "../enterprise-knowledge-runtime/enterprise-knowledge-runtime.service";
import type { AiKnowledgeApplicationOwner, KnowledgePublishedSource } from "../../aij-ai/knowledge-application";
import { ITRADE_KNOWLEDGE_SHARING_REPOSITORY, type KnowledgeSharingRepository } from "../knowledge-sharing/ports";

@Injectable()
export class EnterpriseKnowledgeService {
  constructor(@Inject(ITRADE_KNOWLEDGE_ACCESS) private readonly access: EnterpriseKnowledgeAccess,
    @Inject(ITRADE_ENTERPRISE_KNOWLEDGE_OWNER) private readonly owner: EnterpriseKnowledgeOwner,
    @Optional() private readonly runtime?: EnterpriseKnowledgeRuntimeService,
    @Optional() @Inject(ITRADE_KNOWLEDGE_SHARING_REPOSITORY) private readonly sharing?: KnowledgeSharingRepository) {}

  private async publications(c: KnowledgeOwnerContext): Promise<KnowledgePublishedSource[]> {
    if (!this.sharing) throw new ServiceUnavailableException("Knowledge sharing unavailable");
    const scope = { ...c, permissions: [] as string[] }, rows = await this.sharing.published(scope, 101);
    if (rows.length > 100) throw new BadRequestException("Knowledge scope exceeds current query limit");
    const refs: KnowledgePublishedSource[] = [];
    for (const p of rows) {
      const r = await this.sharing.request(scope, p.requestId);
      if (r) refs.push({ publicationId: p.id, documentId: p.documentId, revision: p.sourceRevision, sourceDigest: p.sourceDigest, authorMemberId: r.authorMemberId });
    }
    return refs;
  }
  queryUnified(request: ClientRequest, raw: unknown) {
    const d = knowledgeInput(KnowledgeQueryDto, raw), owner = this.owner as EnterpriseKnowledgeOwner & Pick<AiKnowledgeApplicationOwner, "queryUnified">;
    return this.run(request, d.enterpriseId, "query", async c => owner.queryUnified(c, d.query, await this.publications(c)));
  }
  submitUnified(request: ClientRequest, raw: unknown) {
    knowledgeInput(KnowledgeSubmitDto, raw);
    if (!this.runtime) throw new ServiceUnavailableException("Knowledge runtime unavailable");
    return this.runtime.submitUnified(request, raw, c => this.publications(c));
  }
  unifiedHistory(request: ClientRequest, raw: unknown) {
    const d = knowledgeInput(KnowledgePageDto, raw), owner = this.owner as EnterpriseKnowledgeOwner & Pick<AiKnowledgeApplicationOwner, "listUnifiedQuestions">;
    return this.run(request, d.enterpriseId, "question-list", c => owner.listUnifiedQuestions(c, { page: d.page, pageSize: d.pageSize }));
  }

  private run<T>(request: ClientRequest, enterpriseId: string, event: KnowledgeEvent, operation: (context: KnowledgeOwnerContext) => Promise<T>) {
    const identity = request.clientClaims;
    if (!identity || identity.sub !== request.client?.id) throw new UnauthorizedException("Knowledge session required");
    const claims = Object.freeze({ sub: identity.sub, sessionId: identity.sessionId, tokenVersion: identity.tokenVersion });
    return this.access.run(request, ["create", "import", "update", "question-submit"].includes(event) ? "operate" : "view",
      { enterpriseId, kind: "enterprise-knowledge", event: `enterprise-knowledge.${event}` }, scope => {
        if (scope.enterpriseId !== enterpriseId || scope.memberId !== claims.sub || !scope.workspaceId || !scope.projectId || !scope.tx) {
          throw new ServiceUnavailableException("Knowledge scope unavailable");
        }
        return operation({ ...scope, claims: { sub: claims.sub, sessionId: claims.sessionId, tokenVersion: claims.tokenVersion },
          correlationId: request.correlationId, visibility: "own" });
      });
  }
  list(request: ClientRequest, raw: unknown) {
    const d = knowledgeInput(KnowledgeDocumentsDto, raw);
    return this.run(request, d.enterpriseId, "list", c => this.owner.list(c, { page: d.page, pageSize: d.pageSize, status: d.status }));
  }
  create(request: ClientRequest, raw: unknown) {
    const d = knowledgeInput(KnowledgeCreateDto, raw);
    return this.run(request, d.enterpriseId, "create", c => this.owner.create(c, { documentCode: d.documentCode, title: d.title, content: d.content }));
  }
  importFile(request: ClientRequest, raw: unknown, file?: ClientUploadFile) {
    const d = knowledgeInput(KnowledgeImportDto, raw);
    if (!file || !Buffer.isBuffer(file.buffer) || file.size !== file.buffer.length || !file.size || file.size > 50 * 1024) {
      throw new BadRequestException("Knowledge import requires a UTF-8 text or CSV file up to 50KiB");
    }
    return this.run(request, d.enterpriseId, "import", c => this.owner.importFile(c, { documentCode: d.documentCode, title: d.title }, file));
  }
  read(request: ClientRequest, id: string, raw: unknown) {
    const d = knowledgeInput(KnowledgeEnterpriseDto, raw); knowledgeId(id);
    return this.run(request, d.enterpriseId, "read", c => this.owner.read(c, id));
  }
  update(request: ClientRequest, id: string, raw: unknown) {
    const d = knowledgeInput(KnowledgeUpdateDto, raw); knowledgeId(id);
    return this.run(request, d.enterpriseId, "update", c => this.owner.update(c, id, {
      expectedUpdatedAt: d.expectedUpdatedAt, ...(d.title === undefined ? {} : { title: d.title }),
      ...(d.content === undefined ? {} : { content: d.content }), ...(d.status === undefined ? {} : { status: d.status }),
    }));
  }
  query(request: ClientRequest, raw: unknown) {
    const d = knowledgeInput(KnowledgeQueryDto, raw);
    return this.run(request, d.enterpriseId, "query", c => this.owner.query(c, d.query));
  }
  source(request: ClientRequest, id: string, raw: unknown) {
    const d = knowledgeInput(KnowledgeSourceDto, raw); knowledgeId(id);
    return this.run(request, d.enterpriseId, "source", c => this.owner.source(c, id, d.expectedUpdatedAt, d.query));
  }
  submitQuestion(request: ClientRequest, raw: unknown) {
    if (this.runtime) return this.runtime.submit(request, raw);
    const d = knowledgeInput(KnowledgeSubmitDto, raw);
    return this.run(request, d.enterpriseId, "question-submit", c => this.owner.submitQuestion(c, { query: d.query, idempotencyKey: d.idempotencyKey }));
  }
  listQuestions(request: ClientRequest, raw: unknown) {
    const d = knowledgeInput(KnowledgePageDto, raw);
    return this.run(request, d.enterpriseId, "question-list", c => this.owner.listQuestions(c, { page: d.page, pageSize: d.pageSize }));
  }
  readQuestion(request: ClientRequest, id: string, raw: unknown) {
    if (this.runtime) return this.runtime.read(request, id, raw);
    const d = knowledgeInput(KnowledgeEnterpriseDto, raw); knowledgeId(id);
    return this.run(request, d.enterpriseId, "question-read", c => this.owner.readQuestion(c, id));
  }
  citation(request: ClientRequest, questionId: string, documentId: string, raw: unknown) {
    const d = knowledgeInput(KnowledgeEnterpriseDto, raw); knowledgeId(questionId); knowledgeId(documentId);
    return this.run(request, d.enterpriseId, "citation", c => this.owner.citation(c, questionId, documentId));
  }
  versions(request: ClientRequest, id: string, raw: unknown) {
    const d = knowledgeInput(KnowledgePageDto, raw); knowledgeId(id);
    const owner = this.owner as EnterpriseKnowledgeOwner & Pick<AiKnowledgeApplicationOwner, "documentVersions">;
    return this.run(request, d.enterpriseId, "versions", c => owner.documentVersions(c, id, { page: d.page, pageSize: d.pageSize }));
  }
  version(request: ClientRequest, id: string, revision: string, raw: unknown) {
    const d = knowledgeInput(KnowledgeEnterpriseDto, raw); knowledgeId(id);
    if (!/^[1-9]\d{0,8}$/.test(revision)) throw new BadRequestException("Knowledge version invalid");
    const owner = this.owner as EnterpriseKnowledgeOwner & Pick<AiKnowledgeApplicationOwner, "documentVersion">;
    return this.run(request, d.enterpriseId, "version-read", c => owner.documentVersion(c, id, Number(revision)));
  }
}
