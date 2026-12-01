import { ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_KNOWLEDGE_ACCESS, type EnterpriseKnowledgeAccess, type KnowledgeOwnerContext } from "../enterprise-knowledge/owner.port";
import { CatalogEnterpriseDto, catalogId } from "../industry-catalog/industry-catalog.dto";
import { normalizeCatalogField as normalized, catalogFieldsValid } from "../industry-catalog/fields";
import { catalogDigest } from "../industry-catalog/industry-catalog.service";
import { ITRADE_INDUSTRY_CATALOG_OWNER, ITRADE_INDUSTRY_CATALOG_REPOSITORY, type IndustryCatalogOwner, type IndustryCatalogRepository } from "../industry-catalog/ports";
import { correctionDto } from "./catalog-corrections.dto";
import { ITRADE_CATALOG_CORRECTIONS_REPOSITORY, type CatalogCorrectionsRepository, type CorrectionRecord } from "./ports";
import type { CorrectionAttempt, CorrectionDetail, CorrectionResult, CorrectionSource } from "./types";

export function correctionAttemptWire(r: CorrectionRecord): CorrectionAttempt {
  return { id: r.id, attemptNumber: r.attemptNumber, inputDigest: r.inputDigest, status: r.status,
    documentId: r.documentId, revision: r.revision, checksum: r.checksum, errorCode: r.errorCode, createdAt: r.createdAt };
}
export function correctionWire(row: CorrectionDetail["row"], attempts: readonly CorrectionRecord[]): CorrectionDetail {
  return { row: { rowId: row.rowId, batchId: row.batchId, rowNumber: row.rowNumber, inputDigest: row.inputDigest,
    originalStatus: "invalid", errorCode: "INVALID_DOCUMENT_FIELDS" }, originalInputAvailable: false, maxAttempts: 3,
    resolved: attempts.some(a => a.status !== "failed"), attempts: attempts.map(correctionAttemptWire) };
}

@Injectable()
export class CatalogCorrectionsService {
  constructor(@Inject(ITRADE_KNOWLEDGE_ACCESS) private readonly access: EnterpriseKnowledgeAccess,
    @Inject(ITRADE_INDUSTRY_CATALOG_OWNER) private readonly owner: IndustryCatalogOwner,
    @Inject(ITRADE_INDUSTRY_CATALOG_REPOSITORY) private readonly catalog: IndustryCatalogRepository,
    @Inject(ITRADE_CATALOG_CORRECTIONS_REPOSITORY) private readonly repository: CatalogCorrectionsRepository) {}
  private run<T>(request: ClientRequest, enterpriseId: string, event: "read" | "import", operation: (c: KnowledgeOwnerContext) => Promise<T>) {
    const identity = request.clientClaims;
    if (!identity || identity.sub !== request.client?.id) throw new UnauthorizedException("Knowledge session required");
    const claims = { sub: identity.sub, sessionId: identity.sessionId, tokenVersion: identity.tokenVersion };
    return this.access.run(request, event === "import" ? "operate" : "view", { enterpriseId, kind: "enterprise-knowledge", event: `enterprise-knowledge.${event}` }, async scope => {
      if (scope.enterpriseId !== enterpriseId || scope.memberId !== claims.sub || !scope.tx || !scope.workspaceId || !scope.projectId) throw new ServiceUnavailableException("Catalog scope unavailable");
      const c: KnowledgeOwnerContext = { ...scope, claims, correlationId: request.correlationId, visibility: "own" };
      await this.owner.list(c, { page: 1, pageSize: 1, status: "all" });
      const result = await operation(c);
      await this.owner.list(c, { page: 1, pageSize: 1, status: "all" });
      return result;
    });
  }
  private async original(c: KnowledgeOwnerContext, rowId: string): Promise<CorrectionDetail["row"]> {
    const original = await this.catalog.row(c, rowId);
    if (!original) throw new NotFoundException("Catalog row unavailable");
    if (original.row.status !== "invalid") throw new ConflictException("Only original invalid rows can be corrected");
    return { rowId, batchId: original.batchId, rowNumber: original.row.rowNumber, inputDigest: original.row.inputDigest,
      originalStatus: "invalid", errorCode: "INVALID_DOCUMENT_FIELDS" };
  }
  private async sourceVersion(c: KnowledgeOwnerContext, a: CorrectionRecord) {
    if (!a.documentId || !a.revision || !a.checksum || a.status === "failed") throw new NotFoundException("Correction source unavailable");
    const current = await this.owner.read(c, a.documentId);
    if (current.status !== "active" || current.id !== a.documentId) throw new NotFoundException("Correction source unavailable");
    const version = await this.owner.documentVersion(c, a.documentId, a.revision);
    if (version.status !== "active" || version.documentId !== a.documentId || version.revision !== a.revision || catalogDigest(version.content) !== a.checksum) throw new ConflictException("Correction source version mismatch");
    return { current, version };
  }
  private async history(c: KnowledgeOwnerContext, rowId: string) {
    const attempts = await this.repository.list(c, rowId);
    if (attempts.length > 3 || attempts.some((a, i) => a.attemptNumber !== i + 1 || (i < attempts.length - 1 && a.status !== "failed"))) throw new ServiceUnavailableException("Correction history unavailable");
    // History and idempotent replays fail closed when the original source is no longer available.
    for (const attempt of attempts) if (attempt.status !== "failed") await this.sourceVersion(c, attempt);
    return attempts;
  }
  detail(request: ClientRequest, rowId: string, raw: unknown): Promise<CorrectionDetail> {
    const d = CatalogEnterpriseDto.parse(raw); catalogId(rowId);
    return this.run(request, d.enterpriseId, "read", async c => correctionWire(await this.original(c, rowId), await this.history(c, rowId)));
  }
  correct(request: ClientRequest, rowId: string, raw: unknown): Promise<CorrectionResult> {
    const d = correctionDto(raw); catalogId(rowId);
    const inputDigest = catalogDigest(JSON.stringify([d.documentCode, d.title, d.content]));
    return this.run(request, d.enterpriseId, "import", async c => {
      await this.catalog.lock(c);
      const row = await this.original(c, rowId), attempts = await this.history(c, rowId);
      const prior = attempts.find(a => a.idempotencyKey === d.idempotencyKey);
      if (prior) {
        if (prior.inputDigest !== inputDigest) throw new ConflictException("Correction idempotency input changed");
        return { ...correctionWire(row, attempts), idempotentReplay: true };
      }
      if (attempts.some(a => a.status !== "failed")) throw new ConflictException("Correction already resolved");
      if (d.expectedAttempt !== attempts.length) throw new ConflictException("Correction attempt changed");
      if (attempts.length >= 3) throw new ConflictException("Correction attempts exhausted");
      const [documentCode, title, content] = [d.documentCode, d.title, d.content].map(normalized);
      const base = { id: randomUUID(), idempotencyKey: d.idempotencyKey, attemptNumber: attempts.length + 1, inputDigest, createdAt: new Date().toISOString() };
      let record: CorrectionRecord;
      if (!catalogFieldsValid([documentCode, title, content])) {
        record = { ...base, status: "failed", documentId: null, revision: null, checksum: null, errorCode: "INVALID_DOCUMENT_FIELDS" };
      } else {
        const checksum = catalogDigest(content), duplicate = await this.owner.findByChecksum(c, checksum);
        const reference = duplicate ?? { documentId: (await this.owner.create(c, { documentCode, title, content })).id, revision: 1 };
        record = { ...base, status: duplicate ? "duplicate" : "imported", ...reference, checksum, errorCode: null };
        await this.sourceVersion(c, record);
      }
      // No catch or nested transaction: original owner, metadata and audit failures roll back together.
      await this.repository.save(c, rowId, record);
      return { ...correctionWire(row, [...attempts, record]), idempotentReplay: false };
    });
  }
  source(request: ClientRequest, rowId: string, attemptId: string, raw: unknown): Promise<CorrectionSource> {
    const d = CatalogEnterpriseDto.parse(raw); catalogId(rowId); catalogId(attemptId);
    return this.run(request, d.enterpriseId, "read", async c => {
      const row = await this.original(c, rowId), attempts = await this.history(c, rowId);
      const attempt = attempts.find(a => a.id === attemptId);
      if (!attempt) throw new NotFoundException("Correction attempt unavailable");
      const { current, version } = await this.sourceVersion(c, attempt);
      return { rowId, batchId: row.batchId, attemptId, documentId: current.id, documentCode: current.documentCode,
        revision: version.revision, checksum: attempt.checksum!, title: version.title, content: version.content,
        savedAt: version.createdAt, sourceState: "SAVED_VERSION" };
    });
  }
}
