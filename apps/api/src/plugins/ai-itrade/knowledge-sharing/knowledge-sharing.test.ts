import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { HEADERS_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { KnowledgeSharingController } from "./knowledge-sharing.controller";
import { ApplySharingDto, DecideSharingDto, PublishSharingDto, SharingEnterpriseDto, SharingPageDto, SharingQueryDto, SharingRequestsDto, WithdrawSharingDto, sharingInput } from "./knowledge-sharing.dto";
import { KnowledgeSharingService } from "./knowledge-sharing.service";
import { SqlKnowledgeSharingRepository } from "./metadata.repository";
import { SHARING_PERMISSION as P, type KnowledgeSharingAccessPort, type KnowledgeSharingRepository, type OriginalKnowledgeSourcePort, type SharingContext, type SharingOperation, type SharingPublicationRecord, type SharingRequestRecord, type SharingScope, type SourceAuthority } from "./ports";
import type { SharingRequestDetail, SharingSource } from "./types";

const documentId = "cdocument00000000000000001";
const enterpriseId = "enterprise-A";
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const apply = (patch = {}) => ({ enterpriseId, documentId, sourceRevision: 1, purpose: "企业贸易作业知识共享", idempotencyKey: "apply-1", ...patch });
const decide = (patch = {}) => ({ enterpriseId, expectedRevision: 1, decision: "approve", reason: "已逐字复核准确保存版本", ...patch });
const publish = (patch = {}) => ({ enterpriseId, expectedRevision: 2, idempotencyKey: "publish-1", ...patch });
const request = (memberId = "client0") => ({ client: { id: memberId, nickname: memberId, email: null },
  clientClaims: { sub: memberId, sessionId: "real-session-" + memberId, tokenVersion: 0 }, correlationId: "test-correlation" }) as ClientRequest;
const source = (revision = 1): SharingSource => {
  const content = revision === 1 ? "出口贸易合同采用信用证付款。信用证付款应核对单据。" : "未发布私有草稿SECRET信用证付款内容";
  return { documentId, documentCode: "trade-manual", title: revision === 1 ? "信用证付款" : "私有SECRET标题", sourceRevision: revision,
    sourceDigest: sha(content), authorMemberId: "client0", savedAt: `2026-11-30T01:0${revision}:00.000Z`, content };
};
const clone = <T>(value: T): T => structuredClone(value);

/** Explicit unit-only substitutes. This proves state rules/rollback intent, never original Gate/PG/HTTP integration. */
function fixture() {
  let requests = new Map<string, SharingRequestRecord>(), publications = new Map<string, SharingPublicationRecord>(), operations = new Map<string, SharingOperation>();
  const grants = new Map<string, Set<string>>([
    ["client0", new Set([P.manage, P.operate, P.publish])], ["client1", new Set([P.operate, P.review])], ["client2", new Set([P.query])],
  ]);
  const versions = new Map<number, SharingSource>([[1, source()]]);
  const live = { active: true, deleted: false, currentRevision: 1, members: new Set(["client0", "client1", "client2"]),
    auditFail: false, denySource: false, corruptDigest: false, sourceError: null as Error | null,
    afterSource: null as (() => void) | null, afterWrite: null as (() => void) | null };
  const tx = {} as Prisma.TransactionClient;
  const sourceCalls: { context: SharingContext; authority: SourceAuthority | null; kind: string }[] = [];
  const locks: string[] = [], events: string[] = [];
  let commits = 0, activeTx = false, serial = Promise.resolve();
  const scopeCheck = (s: SharingScope) => { assert.equal(activeTx, true); assert.equal(s.tx, tx); };
  const inScope = (s: SharingScope, r: { projectId: string; enterpriseId: string; workspaceId: string }) => r.projectId === s.projectId && r.enterpriseId === s.enterpriseId && r.workspaceId === s.workspaceId;
  const gate: KnowledgeSharingAccessPort = { async run(r, action, selection, operation) {
    let release!: () => void;
    const previous = serial; serial = new Promise<void>(resolve => { release = resolve; }); await previous;
    const before = clone({ requests, publications, operations });
    const member = r.clientClaims!.sub;
    try {
      if (!live.members.has(member)) throw new ForbiddenException("Member inactive");
      if (selection.enterpriseId !== enterpriseId) throw new ForbiddenException("Foreign enterprise");
      activeTx = true; events.push(selection.event + ":" + action);
      const scope: SharingScope = { tx, projectId: "project-A", enterpriseId, workspaceId: "workspace-A", memberId: member, permissions: [...(grants.get(member) ?? [])] };
      const value = await operation(scope);
      if (!live.members.has(member)) throw new ForbiddenException("Member revoked before commit");
      if (live.auditFail) throw new ServiceUnavailableException("Original audit failed");
      commits++; return value;
    } catch (error) { requests = before.requests; publications = before.publications; operations = before.operations; throw error; }
    finally { activeTx = false; release(); }
  } };
  const read = (c: SharingContext, revision: number, authority: SourceAuthority | null, kind: string) => {
    scopeCheck(c); assert.equal(c.claims.sub, c.memberId); assert.equal(c.claims.sessionId, "real-session-" + c.memberId);
    assert.equal(c.projectId, "project-A"); assert.equal(c.enterpriseId, enterpriseId); assert.equal(c.workspaceId, "workspace-A");
    assert.equal("visibility" in c, false); sourceCalls.push({ context: c, authority, kind });
    if (live.sourceError) throw live.sourceError;
    if (!live.active || live.deleted || live.denySource) throw new NotFoundException("Original source unavailable");
    if (authority?.kind === "publication") {
      const p = publications.get(authority.publication.id);
      if (!p?.current || p.status !== "published" || requests.get(p.requestId)?.status !== "approved") throw new NotFoundException();
      assert.ok(c.permissions.includes(P.query));
    } else if (authority?.kind === "request" && authority.purpose === "review") {
      assert.notEqual(c.memberId, authority.request.authorMemberId); assert.notEqual(c.memberId, authority.request.applicantMemberId);
      assert.ok(c.permissions.includes(P.operate) && c.permissions.includes(P.review));
    } else { assert.equal(c.memberId, "client0"); assert.ok(c.permissions.includes(P.manage)); }
    const row = versions.get(revision); if (!row) throw new NotFoundException("Original version unavailable");
    const result = clone(row); if (live.corruptDigest) result.sourceDigest = "a".repeat(64);
    live.afterSource?.(); return result;
  };
  const owner: OriginalKnowledgeSourcePort = {
    async listManageable(c, q) {
      scopeCheck(c); if (c.memberId !== "client0") return { items: [], total: 0, ...q };
      const s = read(c, live.currentRevision, null, "list"); const { content: _content, ...metadata } = s; void _content;
      return { items: [metadata], total: 1, ...q };
    },
    async readCurrentForApply(c, input) {
      if (input.documentId !== documentId || input.sourceRevision !== live.currentRevision) throw new ConflictException("Not current saved version");
      return read(c, input.sourceRevision, null, "apply");
    },
    async readVersion(c, ref, authority) {
      if (ref.documentId !== documentId) throw new NotFoundException(); return read(c, ref.sourceRevision, authority, "version");
    },
  };
  const repository: KnowledgeSharingRepository = {
    async idempotencyLock(s, kind, key) { scopeCheck(s); locks.push("key:" + kind + ":" + key); },
    async documentLock(s, id) { scopeCheck(s); locks.push("document:" + id); },
    async request(s, id) { scopeCheck(s); const r = requests.get(id); return r && inScope(s, r) ? clone(r) : null; },
    async requestByKey(s, key) { scopeCheck(s); return clone([...requests.values()].find(r => inScope(s, r) && r.applicantMemberId === s.memberId && r.applyKey === key) ?? null); },
    async insertRequest(s, r) { scopeCheck(s); const old = await repository.requestByKey(s, r.applyKey); if (old) return old; requests.set(r.id, clone(r)); live.afterWrite?.(); return clone(r); },
    async requests(s, q) {
      scopeCheck(s); const rows = [...requests.values()].filter(r => inScope(s, r) && live.active && !live.deleted
        && (q.queue === "mine" ? r.authorMemberId === s.memberId || r.applicantMemberId === s.memberId : r.authorMemberId !== s.memberId && r.applicantMemberId !== s.memberId));
      return { items: clone(rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize)), total: rows.length, page: q.page, pageSize: q.pageSize };
    },
    async decide(s, r, d) {
      scopeCheck(s); const row = requests.get(r.id); if (!row || row.revision !== r.revision || row.status !== "pending") return false;
      row.decision = clone(d); row.status = d.decision === "approve" ? "approved" : "returned"; row.revision++; live.afterWrite?.(); return true;
    },
    async publicationForRequest(s, id) { scopeCheck(s); return clone([...publications.values()].find(p => inScope(s, p) && p.requestId === id) ?? null); },
    async publication(s, id) { scopeCheck(s); const p = publications.get(id); return p && inScope(s, p) ? clone(p) : null; },
    async published(s, limit) { scopeCheck(s); return clone([...publications.values()].filter(p => inScope(s, p) && p.current && p.status === "published" && live.active && !live.deleted && requests.get(p.requestId)?.status === "approved").slice(0, limit)); },
    async operation(s, kind, key) { scopeCheck(s); return clone(operations.get(s.memberId + kind + key) ?? null); },
    async publish(s, r, p, op) {
      scopeCheck(s); const row = requests.get(r.id); if (!row || row.revision !== r.revision) return false;
      row.revision++;
      for (const previous of publications.values()) if (inScope(s, previous) && previous.documentId === r.documentId && previous.current) { previous.current = false; previous.revision++; }
      publications.set(p.id, clone(p)); operations.set(s.memberId + op.kind + op.key, clone(op)); live.afterWrite?.(); return true;
    },
    async withdraw(s, r, p, reason, op) {
      scopeCheck(s); const row = requests.get(r.id), pub = publications.get(p.id); if (!row || !pub || row.revision !== r.revision || pub.revision !== p.revision) return false;
      row.revision++; pub.status = "withdrawn"; pub.current = false; pub.revision++; pub.withdrawnByMemberId = s.memberId;
      pub.withdrawnAt = new Date().toISOString(); pub.withdrawalReason = reason; operations.set(s.memberId + op.kind + op.key, clone(op)); live.afterWrite?.(); return true;
    },
  };
  const service = new KnowledgeSharingService(gate, owner, repository);
  const applied = () => service.apply(request(), apply());
  const approved = async () => { const a = await applied(); return service.decision(request("client1"), a.id, decide()); };
  const released = async () => { const a = await approved(); return service.publish(request(), a.id, publish()); };
  return { service, gate, owner, repository, tx, live, versions, grants, sourceCalls, locks, events, applied, approved, released,
    requests: () => requests, publications: () => publications, operations: () => operations, commits: () => commits };
}

test("strict DTOs reject caller authority, unknown fields/nulls, malformed cuid, body coercion and unsafe Unicode", () => {
  const cases = [[ApplySharingDto, apply()], [DecideSharingDto, decide()], [PublishSharingDto, publish()],
    [WithdrawSharingDto, { ...publish(), reason: "撤回" }]] as const;
  for (const [Dto, good] of cases) {
    assert.doesNotThrow(() => sharingInput<SharingEnterpriseDto>(Dto, good));
    for (const extra of ["authorMemberId", "applicantMemberId", "reviewerMemberId", "role", "projectId", "workspaceId", "content", "digest", "permissions"]) {
      assert.throws(() => sharingInput<SharingEnterpriseDto>(Dto, { ...good, [extra]: "forged" }), BadRequestException);
    }
    assert.throws(() => sharingInput<SharingEnterpriseDto>(Dto, { ...good, enterpriseId: null }), BadRequestException);
  }
  for (const sourceRevision of ["1", true, 0, 1.5, Number.MAX_SAFE_INTEGER]) assert.throws(() => sharingInput(ApplySharingDto, apply({ sourceRevision })), BadRequestException);
  for (const documentId of ["00000000-0000-4000-8000-000000000000", "../doc", "c\n"]) assert.throws(() => sharingInput(ApplySharingDto, apply({ documentId })), BadRequestException);
  for (const idempotencyKey of ["", "key\n", "a".repeat(129)]) assert.throws(() => sharingInput(ApplySharingDto, apply({ idempotencyKey })), BadRequestException);
  assert.throws(() => sharingInput(ApplySharingDto, apply({ purpose: "\ud800" })), BadRequestException);
  assert.equal(sharingInput(ApplySharingDto, apply({ idempotencyKey: "a".repeat(128) })).idempotencyKey.length, 128);
});
test("pagination only accepts decimal positive query strings; query keeps original 500 character/2000 byte bounds", () => {
  for (const page of ["1e2", "0x10", " 2", "1.0", true, [], "", "0", "10001"]) assert.throws(() => sharingInput(SharingPageDto, { enterpriseId, page }), BadRequestException);
  assert.equal(sharingInput(SharingPageDto, { enterpriseId, page: "2" }).page, 2);
  assert.throws(() => sharingInput(SharingRequestsDto, { enterpriseId, queue: "all" }), BadRequestException);
  assert.throws(() => sharingInput(SharingQueryDto, { enterpriseId, query: "a".repeat(501) }), BadRequestException);
  assert.equal(sharingInput(SharingQueryDto, { enterpriseId, query: " ＡＢＣ " }).query, "ABC");
});
test("sources return own saved current metadata without body", async () => {
  const f = fixture(), result = await f.service.sources(request(), { enterpriseId });
  assert.equal(result.items[0].sourceRevision, 1); assert.equal("content" in result.items[0], false);
  assert.deepEqual(f.events, ["enterprise-knowledge.sharing-sources:view"]);
});
test("sources output allowlist strips accidentally supplied content and refuses a foreign author", async () => {
  const f = fixture();
  f.owner.listManageable = async (_c, q) => ({ items: [source()], total: 1, ...q });
  const output = await f.service.sources(request(), { enterpriseId }); assert.equal("content" in output.items[0], false);
  f.owner.listManageable = async (_c, q) => ({ items: [{ ...source(), authorMemberId: "client1" }], total: 1, ...q });
  await assert.rejects(f.service.sources(request(), { enterpriseId }), ServiceUnavailableException);
});
test("missing provider, missing session and claims/principal mismatch fail closed", async () => {
  const f = fixture();
  await assert.rejects(new KnowledgeSharingService(f.gate, undefined as unknown as OriginalKnowledgeSourcePort, f.repository).apply(request(), apply()), ServiceUnavailableException);
  await assert.rejects(f.service.apply({} as ClientRequest, apply()), UnauthorizedException);
  const r = request(); r.clientClaims = { ...r.clientClaims!, sub: "other" };
  await assert.rejects(f.service.apply(r, apply()), UnauthorizedException); assert.equal(f.requests().size, 0);
});
test("apply stores scoped references/digest/purpose and returns exact original content only in detail", async () => {
  const f = fixture(), a = await f.applied(), stored = [...f.requests().values()][0];
  assert.equal(a.status, "pending"); assert.equal(a.revision, 1); assert.equal(a.publication, null);
  assert.equal(a.source.content, source().content); assert.equal(stored.sourceDigest, sha(a.source.content));
  assert.equal(stored.projectId, "project-A"); assert.equal(stored.applicantMemberId, "client0");
  assert.equal(JSON.stringify(stored).includes(source().content), false);
  const page = await f.service.requests(request(), { enterpriseId, queue: "mine" });
  assert.equal(page.total, 1); assert.equal("content" in page.items[0].source, false);
});
test("apply current-version mismatch/forged ownership and digest mismatch cannot create a request", async () => {
  const f = fixture(); await assert.rejects(f.service.apply(request(), apply({ sourceRevision: 2 })), ConflictException);
  f.versions.set(1, { ...source(), authorMemberId: "client1" }); await assert.rejects(f.applied(), NotFoundException);
  f.versions.set(1, source()); f.live.corruptDigest = true; await assert.rejects(f.applied(), ServiceUnavailableException);
  assert.equal(f.requests().size, 0);
});
test("application requires explicit enterprise operate in addition to original manage", async () => {
  const f = fixture(); f.grants.get("client0")!.delete(P.operate);
  await assert.rejects(f.applied(), ForbiddenException); assert.equal(f.requests().size, 0);
});
test("natural apply retry preserves decided state, even after a new private draft is saved", async () => {
  const f = fixture(), approved = await f.approved(); f.versions.set(2, source(2)); f.live.currentRevision = 2;
  const replay = await f.applied(); assert.equal(replay.id, approved.id); assert.equal(replay.status, "approved");
  assert.equal(replay.revision, 2); assert.equal(replay.source.sourceRevision, 1); assert.equal(f.requests().size, 1);
  await assert.rejects(f.service.apply(request(), apply({ purpose: "不同用途" })), ConflictException);
  await assert.rejects(f.service.apply(request(), apply({ sourceRevision: 2 })), ConflictException);
});
test("concurrent identical apply keys create one request; differing content conflicts", async () => {
  const f = fixture(); const [a, b] = await Promise.all([f.applied(), f.applied()]); assert.equal(a.id, b.id); assert.equal(f.requests().size, 1);
  const settled = await Promise.allSettled([f.applied(), f.service.apply(request(), apply({ purpose: "另一用途" }))]);
  assert.equal(settled[0].status, "fulfilled"); assert.equal(settled[1].status, "rejected");
});
test("author AND applicant self-review are rejected even with explicit review grant", async () => {
  const f = fixture(), a = await f.applied(); f.grants.get("client0")!.add(P.review);
  await assert.rejects(f.service.decision(request(), a.id, decide()), ForbiddenException);
  const row = f.requests().get(a.id)!; row.authorMemberId = "client1";
  await assert.rejects(f.service.decision(request("client1"), a.id, decide()), ForbiddenException);
  assert.equal(f.requests().get(a.id)!.status, "pending");
});
test("review queue/decision require explicit review AND enterprise operate; query grant is insufficient", async () => {
  const f = fixture(), a = await f.applied();
  for (const remove of [P.review, P.operate]) {
    const saved = new Set(f.grants.get("client1")!); f.grants.get("client1")!.delete(remove);
    await assert.rejects(f.service.requests(request("client1"), { enterpriseId, queue: "review" }), ForbiddenException);
    await assert.rejects(f.service.decision(request("client1"), a.id, decide()), ForbiddenException);
    f.grants.set("client1", saved);
  }
  await assert.rejects(f.service.read(request("client2"), a.id, { enterpriseId }), ForbiddenException);
  await assert.rejects(f.service.decision(request("client2"), a.id, decide()), ForbiddenException);
});
test("reviewer uses their own claims and exact immutable source version", async () => {
  const f = fixture(), a = await f.applied(); f.versions.set(2, source(2)); f.live.currentRevision = 2;
  const queue = await f.service.requests(request("client1"), { enterpriseId, queue: "review" }); assert.equal(queue.items.length, 1);
  const detail = await f.service.read(request("client1"), a.id, { enterpriseId }); assert.equal(detail.source.content, source().content);
  const result = await f.service.decision(request("client1"), a.id, decide()); assert.equal(result.source.sourceRevision, 1);
  assert.equal(result.decision!.reviewerMemberId, "client1");
  for (const call of f.sourceCalls.filter(call => call.authority?.kind === "request" && call.authority.purpose === "review")) {
    assert.equal(call.context.memberId, "client1"); assert.equal(call.context.claims.sub, "client1"); assert.equal(call.context.tx, f.tx);
  }
});
test("a source with internally valid digest but wrong immutable revision cannot be reviewed or published", async () => {
  const f = fixture(), a = await f.applied(); f.versions.set(1, source(2));
  await assert.rejects(f.service.decision(request("client1"), a.id, decide()), ConflictException);
  assert.equal(f.requests().get(a.id)!.status, "pending");
  f.versions.set(1, source()); await f.service.decision(request("client1"), a.id, decide());
  f.versions.set(1, { ...source(2), sourceRevision: 1 });
  await assert.rejects(f.service.publish(request(), a.id, publish()), ConflictException);
  assert.equal(f.publications().size, 0);
});
test("decision CAS supports identical natural retry and rejects different decision/reason/revision", async () => {
  const f = fixture(), a = await f.approved(); const replay = await f.service.decision(request("client1"), a.id, decide());
  assert.equal(replay.revision, 2);
  for (const patch of [{ decision: "return" }, { reason: "不同理由" }, { expectedRevision: 2 }]) await assert.rejects(f.service.decision(request("client1"), a.id, decide(patch)), ConflictException);
});
test("conflicting concurrent decisions have one winner; returned request cannot publish or query", async () => {
  const f = fixture(), a = await f.applied();
  const settled = await Promise.allSettled([f.service.decision(request("client1"), a.id, decide({ decision: "return" })), f.service.decision(request("client1"), a.id, decide())]);
  assert.equal(settled.filter(r => r.status === "fulfilled").length, 1); assert.equal(f.requests().get(a.id)!.status, "returned");
  await assert.rejects(f.service.publish(request(), a.id, publish()), ConflictException);
  assert.equal((await f.service.query(request("client2"), { enterpriseId, query: "信用证付款" })).result, "REFUSED");
});
test("pending/approved alone never become query candidates", async () => {
  const f = fixture(), a = await f.applied();
  assert.equal((await f.service.query(request("client2"), { enterpriseId, query: "信用证付款" })).citations.length, 0);
  await f.service.decision(request("client1"), a.id, decide());
  assert.equal((await f.service.published(request("client2"), { enterpriseId })).total, 0);
  assert.equal((await f.service.query(request("client2"), { enterpriseId, query: "信用证付款" })).citations.length, 0);
});
test("publisher must be author/applicant with operate+publish+original manage; query/reviewer grants do not publish", async () => {
  const f = fixture(), a = await f.approved();
  for (const permission of [P.operate, P.publish, P.manage]) {
    f.grants.get("client0")!.delete(permission); await assert.rejects(f.service.publish(request(), a.id, publish()), ForbiddenException); f.grants.get("client0")!.add(permission);
  }
  f.grants.set("client2", new Set(Object.values(P)));
  await assert.rejects(f.service.publish(request("client2"), a.id, publish()), ForbiddenException);
  assert.equal(f.publications().size, 0);
});
test("publish and withdraw use CAS and concurrent idempotency without resetting released state", async () => {
  const f = fixture(), a = await f.approved();
  const [first, replay] = await Promise.all([f.service.publish(request(), a.id, publish()), f.service.publish(request(), a.id, publish())]);
  assert.equal(first.publication!.id, replay.publication!.id); assert.equal(replay.revision, 3); assert.equal(f.publications().size, 1);
  await assert.rejects(f.service.publish(request(), a.id, publish({ expectedRevision: 3 })), ConflictException);
  await assert.rejects(f.service.publish(request(), a.id, publish({ idempotencyKey: "other-key" })), ConflictException);
  const body = { enterpriseId, expectedRevision: 3, idempotencyKey: "withdraw-1", reason: "资料暂停共享" };
  const results = await Promise.all([f.service.withdraw(request(), a.id, body), f.service.withdraw(request(), a.id, body)]);
  assert.equal(results[0].revision, 4); assert.equal(results[1].publication!.status, "withdrawn");
  const oldPublishRetry = await f.service.publish(request(), a.id, publish()); assert.equal(oldPublishRetry.publication!.status, "withdrawn");
  assert.equal((await f.service.query(request("client2"), { enterpriseId, query: "信用证付款" })).citations.length, 0);
  await assert.rejects(f.service.source(request("client2"), first.publication!.id, { enterpriseId, query: "信用证付款" }), NotFoundException);
  await assert.rejects(f.service.withdraw(request(), a.id, { ...body, reason: "变更理由" }), ConflictException);
});
test("a publish key reused for another request conflicts and preserves the prior current pointer", async () => {
  const f = fixture(), old = await f.released();
  const next = await f.service.apply(request(), apply({ idempotencyKey: "apply-another" })); await f.service.decision(request("client1"), next.id, decide());
  await assert.rejects(f.service.publish(request(), next.id, publish()), ConflictException);
  assert.equal(f.publications().size, 1); assert.equal(f.publications().get(old.publication!.id)!.current, true);
  assert.equal(f.requests().get(next.id)!.revision, 2);
});
test("withdraw requires own author/applicant plus explicit operate/publish/manage", async () => {
  const f = fixture(), a = await f.released(); const body = { enterpriseId, expectedRevision: 3, idempotencyKey: "withdraw", reason: "撤回" };
  for (const p of [P.operate, P.publish, P.manage]) {
    f.grants.get("client0")!.delete(p); await assert.rejects(f.service.withdraw(request(), a.id, body), ForbiddenException); f.grants.get("client0")!.add(p);
  }
  f.grants.set("client2", new Set(Object.values(P))); await assert.rejects(f.service.withdraw(request("client2"), a.id, body), ForbiddenException);
  assert.equal(f.publications().get(a.publication!.id)!.current, true);
});
test("published query and source use original evidence/UTF16 locations and no private draft body/title", async () => {
  const f = fixture(), a = await f.released(); f.versions.set(2, source(2)); f.live.currentRevision = 2;
  const q = await f.service.query(request("client2"), { enterpriseId, query: "信用证付款" });
  assert.equal(q.result, "EVIDENCE_FOUND"); assert.equal(q.citations[0].sourceRevision, 1); assert.equal(JSON.stringify(q).includes("SECRET"), false);
  const s = await f.service.source(request("client2"), a.publication!.id, { enterpriseId, query: "信用证付款" });
  assert.equal(s.content, source().content); assert.equal(s.sourceState, "PUBLISHED_VERSION");
  for (const l of s.locations) assert.equal(s.content.slice(l.start, l.end), l.text);
  assert.equal(f.sourceCalls.at(-1)!.context.claims.sub, "client2");
});
test("stale CAS or exact-version/source digest failure preserves the previous published v1", async () => {
  const f = fixture(), old = await f.released(); f.versions.set(2, source(2)); f.live.currentRevision = 2;
  const next = await f.service.apply(request(), apply({ sourceRevision: 2, idempotencyKey: "apply-v2" }));
  await f.service.decision(request("client1"), next.id, decide());
  await assert.rejects(f.service.publish(request(), next.id, publish({ expectedRevision: 1, idempotencyKey: "publish-v2" })), ConflictException);
  f.live.corruptDigest = true;
  await assert.rejects(f.service.publish(request(), next.id, publish({ idempotencyKey: "publish-v2" })), ServiceUnavailableException);
  assert.equal(f.publications().get(old.publication!.id)!.current, true); assert.equal(f.publications().size, 1);
  f.live.corruptDigest = false; f.versions.delete(2);
  await assert.rejects(f.service.publish(request(), next.id, publish({ idempotencyKey: "publish-v2" })), NotFoundException);
  assert.equal(f.publications().get(old.publication!.id)!.current, true);
});
test("successful v2 switch invalidates v1 source URL; old withdrawal never revives or withdraws v2", async () => {
  const f = fixture(), old = await f.released(); f.versions.set(2, source(2)); f.live.currentRevision = 2;
  const next = await f.service.apply(request(), apply({ sourceRevision: 2, idempotencyKey: "apply-v2" }));
  await f.service.decision(request("client1"), next.id, decide());
  const current = await f.service.publish(request(), next.id, publish({ idempotencyKey: "publish-v2" }));
  assert.equal(f.publications().get(old.publication!.id)!.current, false);
  await assert.rejects(f.service.source(request("client2"), old.publication!.id, { enterpriseId, query: "信用证付款" }), NotFoundException);
  await f.service.withdraw(request(), old.id, { enterpriseId, expectedRevision: 3, idempotencyKey: "withdraw-old", reason: "旧版归档" });
  assert.equal(f.publications().get(current.publication!.id)!.current, true);
});
test("source inactive/deleted immediately removes query/list visibility and rejects cached source/detail", async () => {
  for (const state of ["active", "deleted"] as const) {
    const f = fixture(), a = await f.released(); if (state === "active") f.live.active = false; else f.live.deleted = true;
    assert.equal((await f.service.query(request("client2"), { enterpriseId, query: "信用证付款" })).citations.length, 0);
    assert.equal((await f.service.published(request("client2"), { enterpriseId })).total, 0);
    await assert.rejects(f.service.source(request("client2"), a.publication!.id, { enterpriseId, query: "信用证付款" }), NotFoundException);
    await assert.rejects(f.service.read(request(), a.id, { enterpriseId }), NotFoundException);
  }
});
test("source port refusal/error fails closed on query/source/publish instead of returning stale content", async () => {
  const f = fixture(), a = await f.released(); f.live.denySource = true;
  await assert.rejects(f.service.query(request("client2"), { enterpriseId, query: "信用证付款" }), NotFoundException);
  await assert.rejects(f.service.source(request("client2"), a.publication!.id, { enterpriseId, query: "信用证付款" }), NotFoundException);
  await assert.rejects(f.service.publish(request(), a.id, publish()), NotFoundException);
  f.live.denySource = false; f.live.sourceError = new ForbiddenException();
  await assert.rejects(f.service.query(request("client2"), { enterpriseId, query: "信用证付款" }), ForbiddenException);
});
test("foreign enterprise, source scope mismatch and inactive members cannot read/write", async () => {
  const f = fixture(), a = await f.applied();
  await assert.rejects(f.service.apply(request(), apply({ enterpriseId: "enterprise-B" })), ForbiddenException);
  await assert.rejects(f.service.read(request(), a.id, { enterpriseId: "enterprise-B" }), ForbiddenException);
  f.requests().get(a.id)!.workspaceId = "workspace-B";
  await assert.rejects(f.service.read(request(), a.id, { enterpriseId }), NotFoundException);
  f.live.members.delete("client1"); await assert.rejects(f.service.decision(request("client1"), a.id, decide()), ForbiddenException);
});
test("revoked query/manage/publish grant does not inherit from role or previous release", async () => {
  const f = fixture(), a = await f.released(); f.grants.get("client2")!.delete(P.query);
  await assert.rejects(f.service.query(request("client2"), { enterpriseId, query: "信用证付款" }), ForbiddenException);
  await assert.rejects(f.service.source(request("client2"), a.publication!.id, { enterpriseId, query: "信用证付款" }), ForbiddenException);
  f.grants.get("client0")!.delete(P.manage); await assert.rejects(f.service.read(request(), a.id, { enterpriseId }), ForbiddenException);
});
test("original audit failure rolls back apply/decision/publication switch/withdraw and idempotency rows", async () => {
  const f = fixture(); f.live.auditFail = true; await assert.rejects(f.applied(), ServiceUnavailableException); assert.equal(f.requests().size, 0);
  f.live.auditFail = false; const a = await f.applied(); f.live.auditFail = true;
  await assert.rejects(f.service.decision(request("client1"), a.id, decide()), ServiceUnavailableException); assert.equal(f.requests().get(a.id)!.status, "pending");
  f.live.auditFail = false; await f.service.decision(request("client1"), a.id, decide());
  const released = await f.service.publish(request(), a.id, publish());
  f.versions.set(2, source(2)); f.live.currentRevision = 2;
  const next = await f.service.apply(request(), apply({ sourceRevision: 2, idempotencyKey: "apply-v2" })); await f.service.decision(request("client1"), next.id, decide());
  const operationsBefore = f.operations().size; f.live.auditFail = true;
  await assert.rejects(f.service.publish(request(), next.id, publish({ idempotencyKey: "publish-v2" })), ServiceUnavailableException);
  assert.equal(f.publications().size, 1); assert.equal(f.publications().get(released.publication!.id)!.current, true); assert.equal(f.operations().size, operationsBefore);
  await assert.rejects(f.service.withdraw(request(), a.id, { enterpriseId, expectedRevision: 3, idempotencyKey: "withdraw", reason: "撤回" }), ServiceUnavailableException);
  assert.equal(f.publications().get(released.publication!.id)!.status, "published"); assert.equal(f.requests().get(a.id)!.revision, 3);
});
test("membership invalidated during callback prevents commit and content return", async () => {
  const f = fixture(); f.live.afterWrite = () => f.live.members.delete("client0");
  await assert.rejects(f.applied(), ForbiddenException); assert.equal(f.requests().size, 0); assert.equal(f.commits(), 0);
});
test("publication pointer invalidated after source read is rechecked before returning content", async () => {
  const f = fixture(), a = await f.released(); f.live.afterSource = () => { f.publications().get(a.publication!.id)!.current = false; };
  await assert.rejects(f.service.source(request("client2"), a.publication!.id, { enterpriseId, query: "信用证付款" }), NotFoundException);
});
test("original audit failure prevents query/source content return after successful source validation", async () => {
  const f = fixture(), a = await f.released(); f.live.auditFail = true;
  await assert.rejects(f.service.query(request("client2"), { enterpriseId, query: "信用证付款" }), ServiceUnavailableException);
  await assert.rejects(f.service.source(request("client2"), a.publication!.id, { enterpriseId, query: "信用证付款" }), ServiceUnavailableException);
});
test("candidate overflow refuses with no body reads and asks repository for at most 501 release references", async () => {
  const f = fixture(), a = await f.released(), p = f.publications().get(a.publication!.id)!;
  let seenLimit: number | undefined;
  f.repository.published = async (_c, limit) => { seenLimit = limit; return Array.from({ length: 501 }, () => clone(p)); };
  const before = f.sourceCalls.length;
  const result = await f.service.query(request("client2"), { enterpriseId, query: "信用证付款" });
  assert.equal(result.result, "REFUSED"); assert.equal(seenLimit, 501); assert.equal(f.sourceCalls.length, before);
});
test("controller keeps frozen paths and no-store/nosniff headers", () => {
  assert.equal(Reflect.getMetadata(PATH_METADATA, KnowledgeSharingController), "client/plugins/ai-itrade/knowledge-sharing");
  const paths = { sources: "sources", requests: "requests", apply: "requests", read: "requests/:id", decision: "requests/:id/decision",
    publish: "requests/:id/publish", withdraw: "requests/:id/withdraw", published: "published", query: "query", source: "publications/:id/source" };
  for (const [method, path] of Object.entries(paths)) {
    const fn = KnowledgeSharingController.prototype[method as keyof KnowledgeSharingController];
    assert.equal(Reflect.getMetadata(PATH_METADATA, fn), path);
    assert.deepEqual(Reflect.getMetadata(HEADERS_METADATA, fn), [{ name: "Cache-Control", value: "private, no-store" }, { name: "X-Content-Type-Options", value: "nosniff" }]);
  }
});

type SqlCall = { text: string; values: unknown[]; kind: string };
function sqlFixture(replies: unknown[]) {
  const calls: SqlCall[] = [];
  const invoke = async (kind: string, input: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) => {
    const sql = Array.isArray(input) ? { sql: input.join("?"), values } : input as Prisma.Sql;
    calls.push({ kind, text: sql.sql, values: [...sql.values] });
    assert.ok(replies.length, "Unexpected SQL"); const reply = replies.shift(); if (reply instanceof Error) throw reply; return reply;
  };
  const s: SharingScope = { tx: { $queryRaw: (q: Prisma.Sql | TemplateStringsArray, ...v: unknown[]) => invoke("query", q, ...v),
    $executeRaw: (q: Prisma.Sql | TemplateStringsArray, ...v: unknown[]) => invoke("execute", q, ...v) } as unknown as Prisma.TransactionClient,
    projectId: "project-A", enterpriseId, workspaceId: "workspace-A", memberId: "client0", permissions: [] };
  return { repository: new SqlKnowledgeSharingRepository(), scope: s, calls };
}
test("SQL published candidates filter release and original live scope; private current revision is never used as equality", async () => {
  const f = sqlFixture([[]]); assert.deepEqual(await f.repository.published(f.scope, 501), []);
  const sql = f.calls[0].text;
  for (const fragment of ["application_code='ai-itrade'", "application_scope_id=r.enterprise_id", "d.status='active'", "d.deleted_at IS NULL", "v.revision=r.source_revision", "p.current=true", "r.decision='approve'", "r.reviewer_member_id<>r.author_member_id"]) assert.ok(sql.includes(fragment), fragment);
  assert.equal(sql.includes("d.revision="), false); assert.equal(sql.includes("d.content"), false); assert.equal(sql.includes("v.content"), false);
  assert.ok(sql.indexOf("p.current=true") < sql.indexOf("LIMIT")); assert.equal(f.calls[0].values.at(-1), 501);
});
test("SQL apply uses conflict-safe insert then key SELECT, with parameterized IDs and no body storage", async () => {
  const f = fixture(), detail = await f.applied(), row = f.requests().get(detail.id)!;
  const sql = sqlFixture([0, []]); await assert.rejects(sql.repository.insertRequest(sql.scope, row), ServiceUnavailableException);
  assert.ok(sql.calls[0].text.includes("ON CONFLICT (project_id,enterprise_id,workspace_id,applicant_member_id,apply_key) DO NOTHING"));
  assert.equal(sql.calls[0].values.includes(detail.source.content), false); assert.equal(sql.calls.length, 2);
});
test("SQL CAS miss leaves prior published pointer untouched; DB error is propagated without poisoned-tx reads", async () => {
  const f = fixture(), a = await f.released(), row = f.requests().get(a.id)!, p = f.publications().get(a.publication!.id)!;
  const op: SharingOperation = { requestId: a.id, actorMemberId: "client0", kind: "publish", key: "a".repeat(64), fingerprint: "b".repeat(64) };
  const miss = sqlFixture([0]); assert.equal(await miss.repository.publish(miss.scope, row, p, op), false); assert.equal(miss.calls.length, 1);
  const dbError = new Error("unique_violation"); const failed = sqlFixture([1, 1, dbError]);
  await assert.rejects(failed.repository.publish(failed.scope, row, p, op), error => error === dbError);
  assert.equal(failed.calls.length, 3); assert.equal(failed.calls.at(-1)!.kind, "execute");
});
test("SQL switch writes request CAS, old pointer, new reference, then operation in the supplied tx", async () => {
  const f = fixture(), a: SharingRequestDetail = await f.released(), row = f.requests().get(a.id)!, p = f.publications().get(a.publication!.id)!;
  const op: SharingOperation = { requestId: a.id, actorMemberId: "client0", kind: "publish", key: "a".repeat(64), fingerprint: "b".repeat(64) };
  const sql = sqlFixture([1, 1, 1, 1]); assert.equal(await sql.repository.publish(sql.scope, row, p, op), true);
  assert.ok(sql.calls[0].text.includes("revision=revision+1")); assert.ok(sql.calls[1].text.includes("SET current=false"));
  assert.ok(sql.calls[2].text.includes("INSERT INTO public.ai_itrade_knowledge_share_publication")); assert.ok(sql.calls[3].text.includes("share_operation"));
  assert.equal(sql.calls.some(c => /\b(content|answer|prompt|vector)\b/.test(c.text)), false);
});
