import { createHash, randomUUID } from "node:crypto";
import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, Optional } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { createRequest, decisionRequest, enterpriseQuery, entityId, page, pageQuery, scopedPageQuery, targetItem, unavailable } from "./dto";
import { ADMIN_ACCESS_REVIEW_ACCESS, ADMIN_ACCESS_REVIEW_GRANTS, type AdminAccessReviewAccessPort,
  type AdminAccessReviewGrantPort, type ReviewScope, type TargetGrantSnapshot } from "./ports";
import { requestItem } from "./projector";
import { ADMIN_ACCESS_REVIEW_REPOSITORY, ReviewRepository, type RequestRecord, type ReviewRepositoryPort } from "./repository";

export const REQUEST_LIFETIME_MS = 24 * 60 * 60 * 1000;
const hash = (values: unknown[]) => createHash("sha256").update(JSON.stringify(values)).digest("hex");
const conflict = () => new ConflictException("Access request state changed");
const fingerprint = (input: unknown): input is string => typeof input === "string" && /^[a-f0-9]{64}$/.test(input);

@Injectable()
export class AdminAccessReviewService {
  private readonly repository: ReviewRepositoryPort;
  constructor(@Optional() @Inject(ADMIN_ACCESS_REVIEW_ACCESS) private readonly access?: AdminAccessReviewAccessPort,
    @Optional() @Inject(ADMIN_ACCESS_REVIEW_GRANTS) private readonly grants?: AdminAccessReviewGrantPort,
    @Optional() @Inject(ADMIN_ACCESS_REVIEW_REPOSITORY) repository?: ReviewRepositoryPort) {
    this.repository = repository ?? new ReviewRepository();
  }
  directory(request: AdminRequest, input: unknown) {
    const query = pageQuery(input);
    return this.owner().directory(request, scope => this.repository.directory(scope, query));
  }
  targets(request: AdminRequest, input: unknown) {
    const { enterpriseId, ...query } = scopedPageQuery(input);
    return this.owner().run(request, "targets", { enterpriseId }, async scope => {
      this.scope(scope, enterpriseId);
      const result = await this.grantOwner().targets(scope, query);
      if (result.page !== query.page || result.pageSize !== 20 || result.items.some(target => target.sysUserId === scope.actorSysUserId)) throw unavailable();
      return page(result.items, result.total, query, targetItem);
    });
  }
  list(request: AdminRequest, input: unknown) {
    const { enterpriseId, ...query } = scopedPageQuery(input);
    return this.owner().run(request, "list", { enterpriseId }, async scope => {
      this.scope(scope, enterpriseId);
      const result = await this.repository.list(scope, query);
      return page(result.items, result.total, query, row => { this.recordScope(scope, row); return requestItem(row); });
    });
  }
  detail(request: AdminRequest, id: string, input: unknown) {
    entityId(id); const { enterpriseId } = enterpriseQuery(input);
    return this.owner().run(request, "detail", { enterpriseId, requestId: id }, async scope => {
      this.scope(scope, enterpriseId); return requestItem(await this.find(scope, id, false));
    });
  }
  create(request: AdminRequest, input: unknown) {
    const dto = createRequest(input);
    return this.owner().run(request, "create", { enterpriseId: dto.enterpriseId }, async scope => {
      this.scope(scope, dto.enterpriseId);
      if (dto.targetSysUserId === scope.actorSysUserId) throw new ForbiddenException("Cannot request own access");
      const requestHash = hash([1, scope.namespace, scope.projectId, scope.enterpriseId, scope.workspaceId,
        scope.actorSysUserId, dto.targetSysUserId, "read", dto.reason]);
      await this.repository.lockCreateKey(scope, dto.idempotencyKey);
      const existing = await this.repository.findByCreateKey(scope, dto.idempotencyKey);
      if (existing) {
        if (existing.requestHash !== requestHash) throw conflict();
        this.recordScope(scope, existing);
        await this.current(scope, existing);
        scope.registerFinalCheck(() => this.current(scope, existing));
        if (existing.state === "pending") this.unexpired(existing);
        return requestItem(existing);
      }
      const snapshot = await this.snapshot(scope, dto.targetSysUserId);
      // Any original row, including revoked/disabled/soft-deleted, blocks a new request.
      if (snapshot.grant.kind !== "never-granted" || snapshot.grantFingerprint !== null) throw conflict();
      const now = new Date();
      const r = { id: randomUUID(), namespace: scope.namespace, projectId: scope.projectId, enterpriseId: scope.enterpriseId,
        workspaceId: scope.workspaceId, applicantSysUserId: scope.actorSysUserId, targetSysUserId: dto.targetSysUserId,
        applicantSessionId: scope.actorSession.sessionId, applicantTokenVersion: scope.actorSession.tokenVersion,
        applicantTransport: scope.actorSession.transport, applicantAuthorityFingerprint: scope.actorAuthorityFingerprint,
        targetFingerprint: snapshot.targetFingerprint, beforeGrantFingerprint: snapshot.grantFingerprint,
        requestKey: dto.idempotencyKey, requestHash, schemaVersion: 1 as const, reason: dto.reason, state: "pending" as const,
        revision: 1, createdAt: now, expiresAt: new Date(Math.min(now.getTime() + REQUEST_LIFETIME_MS, scope.actorSessionExpiresAt.getTime())),
        reviewerSysUserId: null, decision: null, decisionReason: null, decisionKey: null, decisionHash: null,
        decidedAt: null, grantId: null, grantFingerprint: null };
      this.unexpired(r);
      await this.repository.create(scope, r);
      const created = await this.find(scope, r.id, false);
      scope.registerFinalCheck(async () => { this.unexpired(created); await this.current(scope, created); });
      return requestItem(created);
    });
  }
  decide(request: AdminRequest, id: string, query: unknown, input: unknown) {
    entityId(id); const { enterpriseId } = enterpriseQuery(query), dto = decisionRequest(input);
    return this.owner().run(request, "decision", { enterpriseId, requestId: id }, async scope => {
      this.scope(scope, enterpriseId);
      const r = await this.find(scope, id, true);
      if (scope.actorSysUserId === r.applicantSysUserId || scope.actorSysUserId === r.targetSysUserId) {
        throw new ForbiddenException("Independent reviewer required");
      }
      const decisionHash = hash([1, id, scope.actorSysUserId, dto.expectedRevision, dto.decision, dto.reason]);
      if (r.state !== "pending") {
        if (r.reviewerSysUserId !== scope.actorSysUserId || r.decisionKey !== dto.idempotencyKey || r.decisionHash !== decisionHash) throw conflict();
        await this.current(scope, r); scope.registerFinalCheck(() => this.current(scope, r)); return requestItem(r);
      }
      if (r.revision !== dto.expectedRevision) throw conflict();
      this.unexpired(r);
      await this.current(scope, r);
      await this.repository.assertDecisionKeyAvailable(scope, dto.idempotencyKey, id);
      const grant = dto.decision === "approve" ? await this.grantOwner().applyRead(scope, r.targetSysUserId,
        { targetFingerprint: r.targetFingerprint, grantFingerprint: r.beforeGrantFingerprint }) : null;
      if (grant && (!fingerprint(grant.fingerprint) || !this.validId(grant.grantId))) throw unavailable();
      await this.repository.decide(scope, id, dto.expectedRevision, { state: dto.decision === "approve" ? "approved" : "returned",
        reviewerSysUserId: scope.actorSysUserId, decision: dto.decision, decisionReason: dto.reason,
        decisionKey: dto.idempotencyKey, decisionHash, decidedAt: new Date(), grantId: grant?.grantId ?? null,
        grantFingerprint: grant?.fingerprint ?? null });
      const decided = await this.find(scope, id, false);
      // Catch source mutation inside applyRead or persistence before the original postchecks/audit.
      await this.current(scope, decided);
      scope.registerFinalCheck(() => this.current(scope, decided));
      return requestItem(decided);
    });
  }
  private owner(): AdminAccessReviewAccessPort {
    if (!this.access || typeof this.access.run !== "function" || typeof this.access.directory !== "function") throw unavailable();
    return this.access;
  }
  private grantOwner(): AdminAccessReviewGrantPort {
    if (!this.grants || typeof this.grants.snapshot !== "function" || typeof this.grants.assertApplicantCurrent !== "function"
      || typeof this.grants.applyRead !== "function" || typeof this.grants.targets !== "function") throw unavailable();
    return this.grants;
  }
  private validId(input: unknown): input is string { try { entityId(input); return true; } catch { return false; } }
  private scope(scope: ReviewScope, enterpriseId: string): void {
    // Original Runtime namespaces are project:environment (e.g. ai-itrade:test),
    // not entity IDs. Their trusted value comes from the original access owner.
    if (!scope || !scope.tx || scope.enterpriseId !== enterpriseId || !this.validId(scope.projectId)
      || typeof scope.namespace !== "string" || !/^[A-Za-z0-9_:-]{1,128}$/.test(scope.namespace)
      || !this.validId(scope.workspaceId) || !this.validId(scope.actorSysUserId) || scope.actorSession?.sub !== scope.actorSysUserId
      || !this.validId(scope.actorSession.sessionId) || !Number.isSafeInteger(scope.actorSession.tokenVersion) || scope.actorSession.tokenVersion < 0
      || !["cookie", "bearer"].includes(scope.actorSession.transport) || !fingerprint(scope.actorAuthorityFingerprint)
      || !(scope.actorSessionExpiresAt instanceof Date) || !Number.isFinite(scope.actorSessionExpiresAt.getTime())
      || typeof scope.registerFinalCheck !== "function") throw unavailable();
  }
  private recordScope(scope: ReviewScope, r: RequestRecord): void {
    if (r.namespace !== scope.namespace || r.projectId !== scope.projectId || r.enterpriseId !== scope.enterpriseId || r.workspaceId !== scope.workspaceId) throw conflict();
  }
  private async find(scope: ReviewScope, id: string, lock: boolean): Promise<RequestRecord> {
    const r = await this.repository.find(scope, id, lock);
    if (!r) throw new NotFoundException("Access request unavailable");
    this.recordScope(scope, r); return r;
  }
  private unexpired(r: Pick<RequestRecord, "expiresAt">): void {
    const expires = new Date(r.expiresAt).getTime();
    if (!Number.isFinite(expires) || Date.now() >= expires) throw conflict();
  }
  private async snapshot(scope: ReviewScope, targetId: string): Promise<TargetGrantSnapshot> {
    const s = await this.grantOwner().snapshot(scope, targetId);
    if (!s || s.target?.sysUserId !== targetId || !fingerprint(s.targetFingerprint)
      || (s.grantFingerprint !== null && !fingerprint(s.grantFingerprint)) || !s.grant
      || !["never-granted", "existing"].includes(s.grant.kind)) throw unavailable();
    targetItem(s.target); return s;
  }
  private async current(scope: ReviewScope, r: RequestRecord): Promise<void> {
    if (r.schemaVersion !== 1) throw conflict();
    const s = await this.snapshot(scope, r.targetSysUserId);
    if (s.targetFingerprint !== r.targetFingerprint) throw conflict();
    if (r.state === "approved") {
      if (!r.grantId || !r.grantFingerprint || s.grant.kind !== "existing" || s.grant.id !== r.grantId || s.grant.mode !== "read"
        || s.grant.status !== "active" || s.grant.deleted || s.grantFingerprint !== r.grantFingerprint) throw conflict();
    } else if (s.grant.kind !== "never-granted" || s.grantFingerprint !== r.beforeGrantFingerprint || r.beforeGrantFingerprint !== null) throw conflict();
    // Last await in each registered source check is original applicant authority/session auth.
    await this.grantOwner().assertApplicantCurrent(scope, { sysUserId: r.applicantSysUserId, sessionId: r.applicantSessionId,
      tokenVersion: r.applicantTokenVersion, transport: r.applicantTransport, authorityFingerprint: r.applicantAuthorityFingerprint });
  }
}
