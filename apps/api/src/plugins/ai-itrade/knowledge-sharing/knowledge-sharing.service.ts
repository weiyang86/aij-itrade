import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { applicationEvidence, knowledgeLocations } from "../../aij-ai/knowledge-application/evidence";
import { AI_KNOWLEDGE_RETRIEVAL_POLICY } from "../../aij-ai/ai-knowledge-retrieval";
import { ApplySharingDto, DecideSharingDto, PublishSharingDto, SharingEnterpriseDto, SharingPageDto, SharingQueryDto, SharingRequestsDto, WithdrawSharingDto, sharingBusinessId, sharingInput } from "./knowledge-sharing.dto";
import { ITRADE_KNOWLEDGE_SHARING_ACCESS, ITRADE_KNOWLEDGE_SHARING_REPOSITORY, ITRADE_ORIGINAL_KNOWLEDGE_SOURCE, SHARING_PERMISSION, type KnowledgeSharingAccessPort, type KnowledgeSharingRepository, type OriginalKnowledgeSourcePort, type SharingContext, type SharingEvent, type SharingOperation, type SharingPublicationRecord, type SharingRequestRecord, type SharingSelection, type SourceAuthority } from "./ports";
import type { SharingPage, SharingPublishedItem, SharingPublishedSource, SharingRequest, SharingRequestDetail, SharingSearch, SharingSource, SharingSourceMetadata } from "./types";

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const contentHash = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
const missing = () => new NotFoundException("Knowledge sharing unavailable");
const unavailable = () => new ServiceUnavailableException("Knowledge sharing provider unavailable");
const conflict = () => new ConflictException("KNOWLEDGE_SHARING_CHANGED");
const keyConflict = () => new ConflictException("KNOWLEDGE_SHARING_KEY_CONFLICT");
const refusal = (): SharingSearch => ({ result: "REFUSED", refusalCode: "INSUFFICIENT_EVIDENCE", evidenceCoverage: 0, citations: [] });
const own = (c: SharingContext, r: SharingRequestRecord) => r.authorMemberId === c.memberId || r.applicantMemberId === c.memberId;
type LiveSource = { publication: SharingPublicationRecord; request: SharingRequestRecord; source: SharingSource };

/** Business state only. Original Gate owns the transaction, live identity/permissions and success/failure audit. */
@Injectable()
export class KnowledgeSharingService {
  constructor(
    @Inject(ITRADE_KNOWLEDGE_SHARING_ACCESS) private readonly access: KnowledgeSharingAccessPort,
    @Inject(ITRADE_ORIGINAL_KNOWLEDGE_SOURCE) private readonly sourcesOwner: OriginalKnowledgeSourcePort,
    @Inject(ITRADE_KNOWLEDGE_SHARING_REPOSITORY) private readonly repository: KnowledgeSharingRepository,
  ) {}

  private run<T>(r: ClientRequest, enterpriseId: string, event: SharingEvent, bindings: Pick<SharingSelection, "documentId" | "requestId" | "publicationId">,
    operation: (c: SharingContext) => Promise<T>): Promise<T> {
    const identity = r.clientClaims;
    if (!identity || identity.sub !== r.client?.id || !identity.sessionId || !Number.isSafeInteger(identity.tokenVersion) || identity.tokenVersion < 0) {
      return Promise.reject(new UnauthorizedException("Knowledge sharing session required"));
    }
    if (!this.access || !this.sourcesOwner || !this.repository) return Promise.reject(unavailable());
    const claims = Object.freeze({ sub: identity.sub, sessionId: identity.sessionId, tokenVersion: identity.tokenVersion });
    const action = ["apply", "review", "decision", "publish", "withdraw"].includes(event) ? "operate" : "view";
    return this.access.run(r, action, { enterpriseId, kind: "enterprise-knowledge", event: `enterprise-knowledge.sharing-${event}`, ...bindings }, scope => {
      if (!scope.tx || !scope.projectId || !scope.workspaceId || scope.enterpriseId !== enterpriseId || scope.memberId !== claims.sub || !Array.isArray(scope.permissions)) throw unavailable();
      const c: SharingContext = { ...scope, permissions: Object.freeze([...scope.permissions]), claims, event, correlationId: r.correlationId };
      if (["sources", "apply", "mine"].includes(event)) this.require(c, SHARING_PERMISSION.manage);
      if (event === "apply") this.require(c, SHARING_PERMISSION.operate);
      if (["review", "decision"].includes(event)) this.require(c, SHARING_PERMISSION.operate, SHARING_PERMISSION.review);
      if (["publish", "withdraw"].includes(event)) this.require(c, SHARING_PERMISSION.operate, SHARING_PERMISSION.publish, SHARING_PERMISSION.manage);
      if (["published", "query", "source"].includes(event)) this.require(c, SHARING_PERMISSION.query);
      return operation(c);
    });
  }
  private require(c: SharingContext, ...permissions: string[]) {
    if (permissions.some(p => !c.permissions.includes(p))) throw new ForbiddenException("Knowledge sharing permission required");
  }
  private bound(c: SharingContext, row: SharingRequestRecord | null): SharingRequestRecord {
    if (!row || row.projectId !== c.projectId || row.enterpriseId !== c.enterpriseId || row.workspaceId !== c.workspaceId) throw missing();
    return row;
  }
  private approved(r: SharingRequestRecord) {
    if (r.status !== "approved" || r.decision?.decision !== "approve" || r.decision.reviewerMemberId === r.authorMemberId
      || r.decision.reviewerMemberId === r.applicantMemberId) throw conflict();
  }
  private authority(c: SharingContext, row: SharingRequestRecord, purpose?: "publish" | "withdraw"): SourceAuthority {
    if (own(c, row)) {
      this.require(c, SHARING_PERMISSION.manage);
      return { kind: "request", request: row, purpose: purpose ?? "manage" };
    }
    if (purpose) throw new ForbiddenException("Only source author or applicant may publish or withdraw");
    this.require(c, SHARING_PERMISSION.operate, SHARING_PERMISSION.review);
    return { kind: "request", request: row, purpose: "review" };
  }
  private reviewer(c: SharingContext, row: SharingRequestRecord) {
    this.require(c, SHARING_PERMISSION.operate, SHARING_PERMISSION.review);
    if (own(c, row)) throw new ForbiddenException("Source author and applicant cannot review their own request");
  }
  private validateSource(source: SharingSource, ref?: Pick<SharingRequestRecord, "documentId" | "sourceRevision" | "sourceDigest" | "authorMemberId">): SharingSource {
    if (!source || typeof source.content !== "string" || typeof source.title !== "string" || typeof source.documentCode !== "string"
      || !Number.isSafeInteger(source.sourceRevision) || source.sourceRevision < 1 || !source.authorMemberId
      || !/^[a-z0-9]{20,32}$/.test(source.documentId) || !/^[a-f0-9]{64}$/.test(source.sourceDigest)
      || source.sourceDigest !== contentHash(source.content) || !Number.isFinite(Date.parse(source.savedAt))) throw unavailable();
    if (ref && (source.documentId !== ref.documentId || source.sourceRevision !== ref.sourceRevision || source.sourceDigest !== ref.sourceDigest
      || source.authorMemberId !== ref.authorMemberId)) throw conflict();
    return source;
  }
  private async version(c: SharingContext, row: SharingRequestRecord, authority: SourceAuthority) {
    return this.validateSource(await this.sourcesOwner.readVersion(c, row, authority), row);
  }
  private sameBinding(a: SharingRequestRecord, b: SharingRequestRecord) {
    if (a.id !== b.id || a.documentId !== b.documentId || a.sourceRevision !== b.sourceRevision || a.sourceDigest !== b.sourceDigest
      || a.authorMemberId !== b.authorMemberId || a.applicantMemberId !== b.applicantMemberId || a.purpose !== b.purpose) throw conflict();
  }
  private async locked(c: SharingContext, before: SharingRequestRecord) {
    await this.repository.documentLock(c, before.documentId);
    const row = this.bound(c, await this.repository.request(c, before.id, true)); this.sameBinding(before, row); return row;
  }
  private metadata(s: SharingSourceMetadata): SharingSourceMetadata {
    return { documentId: s.documentId, documentCode: s.documentCode, title: s.title, sourceRevision: s.sourceRevision,
      sourceDigest: s.sourceDigest, authorMemberId: s.authorMemberId, savedAt: s.savedAt };
  }
  private async output(c: SharingContext, row: SharingRequestRecord, source: SharingSource, detail: true): Promise<SharingRequestDetail>;
  private async output(c: SharingContext, row: SharingRequestRecord, source: SharingSource, detail?: false): Promise<SharingRequest>;
  private async output(c: SharingContext, row: SharingRequestRecord, source: SharingSource, detail = false): Promise<SharingRequest | SharingRequestDetail> {
    const p = await this.repository.publicationForRequest(c, row.id);
    const result: SharingRequest = { id: row.id, enterpriseId: row.enterpriseId, documentId: row.documentId, sourceRevision: row.sourceRevision,
      sourceDigest: row.sourceDigest, purpose: row.purpose, scope: "enterprise", authorMemberId: row.authorMemberId,
      applicantMemberId: row.applicantMemberId, status: row.status, revision: row.revision, createdAt: row.createdAt,
      decision: row.decision ? { ...row.decision } : null, publication: p ? this.publicationWire(p) : null, source: this.metadata(source) };
    return detail ? { ...result, source: { ...result.source, content: source.content } } : result;
  }
  private publicationWire(p: SharingPublicationRecord) {
    return { id: p.id, requestId: p.requestId, documentId: p.documentId, sourceRevision: p.sourceRevision, sourceDigest: p.sourceDigest,
      status: p.status, current: p.current, revision: p.revision, publishedByMemberId: p.publishedByMemberId, publishedAt: p.publishedAt,
      withdrawnByMemberId: p.withdrawnByMemberId, withdrawnAt: p.withdrawnAt, withdrawalReason: p.withdrawalReason };
  }

  sources(r: ClientRequest, raw: unknown) {
    const q = sharingInput(SharingPageDto, raw);
    return this.run(r, q.enterpriseId, "sources", {}, async c => {
      const result = await this.sourcesOwner.listManageable(c, { page: q.page, pageSize: q.pageSize });
      if (!result || !Array.isArray(result.items) || result.items.length > q.pageSize || !Number.isSafeInteger(result.total) || result.total < 0) throw unavailable();
      return { items: result.items.map(s => {
        if (typeof s.title !== "string" || typeof s.documentCode !== "string" || s.authorMemberId !== c.memberId || !/^[a-z0-9]{20,32}$/.test(s.documentId) || !Number.isSafeInteger(s.sourceRevision)
          || s.sourceRevision < 1 || !/^[a-f0-9]{64}$/.test(s.sourceDigest) || !Number.isFinite(Date.parse(s.savedAt))) throw unavailable();
        return this.metadata(s);
      }), total: result.total, page: q.page, pageSize: q.pageSize };
    });
  }
  apply(r: ClientRequest, raw: unknown): Promise<SharingRequestDetail> {
    const b = sharingInput(ApplySharingDto, raw);
    return this.run(r, b.enterpriseId, "apply", { documentId: b.documentId }, async c => {
      const key = hash([c.projectId, c.enterpriseId, c.workspaceId, c.memberId, b.idempotencyKey]);
      const fingerprint = hash([c.projectId, c.enterpriseId, c.workspaceId, c.memberId, b.documentId, b.sourceRevision, b.purpose]);
      const replay = async (row: SharingRequestRecord) => {
        this.bound(c, row); if (row.applyFingerprint !== fingerprint) throw keyConflict();
        const source = await this.version(c, row, this.authority(c, row));
        return this.output(c, await this.locked(c, row), source, true);
      };
      const previous = await this.repository.requestByKey(c, key); if (previous) return replay(previous);
      const source = this.validateSource(await this.sourcesOwner.readCurrentForApply(c, { documentId: b.documentId, sourceRevision: b.sourceRevision }));
      if (source.documentId !== b.documentId || source.sourceRevision !== b.sourceRevision || source.authorMemberId !== c.memberId) throw missing();
      await this.repository.idempotencyLock(c, "apply", key);
      await this.repository.documentLock(c, b.documentId);
      const concurrent = await this.repository.requestByKey(c, key);
      if (concurrent) {
        this.bound(c, concurrent); if (concurrent.applyFingerprint !== fingerprint) throw keyConflict();
        this.validateSource(source, concurrent);
        return this.output(c, concurrent, source, true);
      }
      const row = await this.repository.insertRequest(c, { id: randomUUID(), projectId: c.projectId, enterpriseId: c.enterpriseId,
        workspaceId: c.workspaceId, documentId: b.documentId, sourceRevision: b.sourceRevision, sourceDigest: source.sourceDigest,
        purpose: b.purpose, authorMemberId: source.authorMemberId, applicantMemberId: c.memberId, status: "pending", revision: 1,
        createdAt: new Date().toISOString(), decision: null, applyKey: key, applyFingerprint: fingerprint });
      if (row.applyFingerprint !== fingerprint) throw keyConflict(); this.bound(c, row);
      this.validateSource(source, row);
      return this.output(c, row, source, true);
    });
  }
  requests(r: ClientRequest, raw: unknown): Promise<SharingPage<SharingRequest>> {
    const q = sharingInput(SharingRequestsDto, raw);
    return this.run(r, q.enterpriseId, q.queue === "review" ? "review" : "mine", {}, async c => {
      const page = await this.repository.requests(c, q);
      const items: SharingRequest[] = [];
      // Stable source lock order even if the repository's display order is newest-first.
      const sources = new Map<string, SharingSource>();
      for (const row of [...page.items].sort((a, b) => a.documentId.localeCompare(b.documentId) || a.id.localeCompare(b.id))) {
        this.bound(c, row); if (q.queue === "review") this.reviewer(c, row); else if (!own(c, row)) throw missing();
        sources.set(row.id, await this.version(c, row, this.authority(c, row)));
      }
      for (const row of page.items) items.push(await this.output(c, row, sources.get(row.id)!));
      return { ...page, items };
    });
  }
  read(r: ClientRequest, id: string, raw: unknown): Promise<SharingRequestDetail> {
    sharingBusinessId(id); const q = sharingInput(SharingEnterpriseDto, raw);
    return this.run(r, q.enterpriseId, "read", { requestId: id }, async c => {
      const before = this.bound(c, await this.repository.request(c, id));
      const source = await this.version(c, before, this.authority(c, before));
      return this.output(c, await this.locked(c, before), source, true);
    });
  }
  decision(r: ClientRequest, id: string, raw: unknown): Promise<SharingRequestDetail> {
    sharingBusinessId(id); const b = sharingInput(DecideSharingDto, raw);
    return this.run(r, b.enterpriseId, "decision", { requestId: id }, async c => {
      const before = this.bound(c, await this.repository.request(c, id)); this.reviewer(c, before);
      const source = await this.version(c, before, { kind: "request", request: before, purpose: "review" });
      const row = await this.locked(c, before); this.reviewer(c, row);
      if (row.decision) {
        if (b.expectedRevision !== 1 || row.decision.decision !== b.decision || row.decision.reason !== b.reason || row.decision.reviewerMemberId !== c.memberId) throw conflict();
        return this.output(c, row, source, true);
      }
      if (row.revision !== b.expectedRevision || row.status !== "pending" || row.revision !== 1) throw conflict();
      if (!await this.repository.decide(c, row, { decision: b.decision, reason: b.reason, reviewerMemberId: c.memberId, decidedAt: new Date().toISOString() })) throw conflict();
      return this.output(c, this.bound(c, await this.repository.request(c, id)), source, true);
    });
  }
  private operation(c: SharingContext, id: string, b: PublishSharingDto, kind: "publish" | "withdraw", reason?: string): SharingOperation {
    return { requestId: id, actorMemberId: c.memberId, kind,
      key: hash([c.projectId, c.enterpriseId, c.workspaceId, c.memberId, kind, b.idempotencyKey]),
      fingerprint: hash([id, b.expectedRevision, ...(kind === "withdraw" ? [reason] : [])]) };
  }
  private async replayOperation(c: SharingContext, op: SharingOperation) {
    const previous = await this.repository.operation(c, op.kind, op.key);
    if (!previous) return false;
    if (previous.requestId !== op.requestId || previous.actorMemberId !== c.memberId || previous.fingerprint !== op.fingerprint) throw keyConflict();
    return true;
  }
  publish(r: ClientRequest, id: string, raw: unknown): Promise<SharingRequestDetail> {
    sharingBusinessId(id); const b = sharingInput(PublishSharingDto, raw);
    return this.run(r, b.enterpriseId, "publish", { requestId: id }, async c => {
      const before = this.bound(c, await this.repository.request(c, id)); this.approved(before);
      const source = await this.version(c, before, this.authority(c, before, "publish"));
      const op = this.operation(c, id, b, "publish");
      await this.repository.idempotencyLock(c, "publish", op.key);
      const row = await this.locked(c, before); this.approved(row);
      if (await this.replayOperation(c, op)) return this.output(c, row, source, true);
      if (row.revision !== b.expectedRevision || await this.repository.publicationForRequest(c, id)) throw conflict();
      const p: SharingPublicationRecord = { id: randomUUID(), requestId: id, projectId: c.projectId, enterpriseId: c.enterpriseId,
        workspaceId: c.workspaceId, documentId: row.documentId, sourceRevision: row.sourceRevision, sourceDigest: row.sourceDigest,
        status: "published", current: true, revision: 1, publishedByMemberId: c.memberId, publishedAt: new Date().toISOString(),
        withdrawnByMemberId: null, withdrawnAt: null, withdrawalReason: null };
      if (!await this.repository.publish(c, row, p, op)) throw conflict();
      return this.output(c, this.bound(c, await this.repository.request(c, id)), source, true);
    });
  }
  withdraw(r: ClientRequest, id: string, raw: unknown): Promise<SharingRequestDetail> {
    sharingBusinessId(id); const b = sharingInput(WithdrawSharingDto, raw);
    return this.run(r, b.enterpriseId, "withdraw", { requestId: id }, async c => {
      const before = this.bound(c, await this.repository.request(c, id)); this.approved(before);
      const source = await this.version(c, before, this.authority(c, before, "withdraw"));
      const op = this.operation(c, id, b, "withdraw", b.reason);
      await this.repository.idempotencyLock(c, "withdraw", op.key);
      const row = await this.locked(c, before); this.approved(row);
      if (await this.replayOperation(c, op)) return this.output(c, row, source, true);
      const p = await this.repository.publicationForRequest(c, id);
      if (!p || p.status !== "published" || row.revision !== b.expectedRevision) throw conflict();
      if (!await this.repository.withdraw(c, row, p, b.reason, op)) throw conflict();
      return this.output(c, this.bound(c, await this.repository.request(c, id)), source, true);
    });
  }

  private async live(c: SharingContext, publications: SharingPublicationRecord[]): Promise<LiveSource[]> {
    const result: LiveSource[] = [];
    // Original source locks precede business locks; all multi-source reads use the same document order.
    for (const p of [...publications].sort((a, b) => a.documentId.localeCompare(b.documentId))) {
      const row = this.bound(c, await this.repository.request(c, p.requestId)); this.approved(row);
      if (p.projectId !== c.projectId || p.enterpriseId !== c.enterpriseId || p.workspaceId !== c.workspaceId || p.status !== "published"
        || !p.current || p.withdrawnAt !== null || p.documentId !== row.documentId || p.sourceRevision !== row.sourceRevision || p.sourceDigest !== row.sourceDigest) throw missing();
      const source = await this.version(c, row, { kind: "publication", request: row, publication: p });
      result.push({ publication: p, request: row, source });
    }
    for (const item of result) {
      await this.repository.documentLock(c, item.source.documentId);
      const p = await this.repository.publication(c, item.publication.id);
      const row = this.bound(c, await this.repository.request(c, item.request.id)); this.approved(row); this.sameBinding(item.request, row);
      if (!p || !p.current || p.status !== "published" || p.withdrawnAt !== null || p.revision !== item.publication.revision
        || p.requestId !== row.id || p.documentId !== row.documentId || p.sourceRevision !== row.sourceRevision || p.sourceDigest !== row.sourceDigest) throw missing();
    }
    return result;
  }
  published(r: ClientRequest, raw: unknown): Promise<SharingPage<SharingPublishedItem>> {
    const q = sharingInput(SharingPageDto, raw);
    return this.run(r, q.enterpriseId, "published", {}, async c => {
      const candidates = (await this.repository.published(c)).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id));
      const page = candidates.slice((q.page - 1) * q.pageSize, q.page * q.pageSize);
      const live = await this.live(c, page);
      const byId = new Map(live.map(item => [item.publication.id, item]));
      const items = page.map(p => byId.get(p.id)!).map(item => ({ ...this.publicationWire(item.publication), enterpriseId: c.enterpriseId,
          purpose: item.request.purpose, source: this.metadata(item.source) }));
      return { items, total: candidates.length, page: q.page, pageSize: q.pageSize };
    });
  }
  query(r: ClientRequest, raw: unknown): Promise<SharingSearch> {
    const b = sharingInput(SharingQueryDto, raw);
    return this.run(r, b.enterpriseId, "query", {}, async c => {
      // SQL filters current approved releases + original live source scope under the real query Gate BEFORE this cap.
      // Overflow is a refusal with no source body read; private documents never consume the candidate window.
      const candidates = await this.repository.published(c, AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumCandidates + 1);
      if (candidates.length > AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumCandidates) return refusal();
      const live = await this.live(c, candidates);
      const evidence = applicationEvidence(b.query, live.map(({ source: s }) => ({ id: s.documentId, documentCode: s.documentCode,
        title: s.title, content: s.content, updatedAt: new Date(s.savedAt) })));
      const byId = new Map(live.map(item => [item.source.documentId, item]));
      return { ...evidence, citations: evidence.citations.map(citation => {
        const item = byId.get(citation.documentId)!;
        return { ...this.metadata(item.source), publicationId: item.publication.id, requestId: item.request.id, excerpt: citation.excerpt,
          evidenceCoverage: citation.evidenceCoverage, locations: citation.locations.map(location => ({ ...location })) };
      }) };
    });
  }
  source(r: ClientRequest, id: string, raw: unknown): Promise<SharingPublishedSource> {
    sharingBusinessId(id); const q = sharingInput(SharingQueryDto, raw);
    return this.run(r, q.enterpriseId, "source", { publicationId: id }, async c => {
      const p = await this.repository.publication(c, id); if (!p) throw missing();
      const [item] = await this.live(c, [p]);
      const citation = applicationEvidence(q.query, [{ id: item.source.documentId, documentCode: item.source.documentCode,
        title: item.source.title, content: item.source.content, updatedAt: new Date(item.source.savedAt) }]).citations[0];
      // A caller may inspect an authorized published source even if the query has insufficient evidence.
      const locations = citation?.locations ?? knowledgeLocations(item.source.content, q.query);
      return { ...this.metadata(item.source), content: item.source.content, publicationId: p.id, requestId: p.requestId,
        excerpt: citation?.excerpt ?? locations.map(l => l.text).join(" "), locations: locations.map(l => ({ ...l })), sourceState: "PUBLISHED_VERSION" };
    });
  }
}
