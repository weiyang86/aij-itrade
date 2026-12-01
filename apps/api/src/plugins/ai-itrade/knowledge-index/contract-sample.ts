/** TEST ONLY. Real service + production DTO/projection serialization, isolated memory transaction fixture.
 * Never registered in Nest; no production fallback, DB, credentials, files or model calls. */
import "reflect-metadata";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessScope } from "../business-access/types";
import { digest } from "./chunker";
import { KnowledgeIndexService } from "./knowledge-index.service";
import type { IndexAccess, IndexContext, KnowledgeIndexRepository, KnowledgeIndexSourcePort } from "./ports";
import { projectSource, sameSource } from "./projection";
import type { IndexRecord, ResolvedSource, StoredChunk } from "./types";

export const sampleEnterpriseId = "enterprise-A";
export const sampleDocumentId = "cknowledgeindexsource00001";
export const samplePublicationId = "24681357-2468-4468-8468-246813579abc";
export const sampleContent = "合成售后资料：退款期限为30天，退款申请需要订单号。\n\n" + "交付周期需要人工核实。".repeat(100);
export const sampleRequest = () => ({ client: { id: "member-A" }, clientClaims: { sub: "member-A", sessionId: "session-A", tokenVersion: 2 },
  correlationId: "cid-index-fixture", headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" } }) as unknown as ClientRequest;
export function sampleSource(shared = false): ResolvedSource {
  return { source: { kind: shared ? "shared" : "private", documentId: sampleDocumentId, sourceRevision: 1, publicationId: shared ? samplePublicationId : null },
    title: "合成退款与交付资料", content: sampleContent, contentDigest: digest(sampleContent), authorMemberId: shared ? "member-B" : "member-A",
    fileId: null, fileChecksum: null, parserVersion: null, pages: [] };
}
export class MemoryIndexRepository implements KnowledgeIndexRepository {
  rows = new Map<string, IndexRecord>();
  positions = new Map<string, readonly StoredChunk[]>();
  failComplete = false;
  beforeComplete?: (row: IndexRecord) => void;
  async lockRequest() {}
  async lockSource() {}
  private scoped(c: IndexContext, row: IndexRecord) { return row.projectId === c.projectId && row.enterpriseId === c.enterpriseId && row.workspaceId === c.workspaceId; }
  async byKey(c: IndexContext, key: string) { return [...this.rows.values()].find(r => this.scoped(c, r) && r.actorMemberId === c.memberId && r.requestKey === key) ?? null; }
  async byId(c: IndexContext, id: string) { const row = this.rows.get(id); return row && this.scoped(c, row) ? row : null; }
  async latest(c: IndexContext, key: string) { return [...this.rows.values()].filter(r => this.scoped(c, r) && r.sourceKey === key).sort((a, b) => b.indexVersion - a.indexVersion)[0] ?? null; }
  async active(c: IndexContext, key: string) { return [...this.rows.values()].find(r => this.scoped(c, r) && r.sourceKey === key && r.active) ?? null; }
  async insert(_c: IndexContext, row: IndexRecord) { this.rows.set(row.id, structuredClone(row)); }
  async complete(c: IndexContext, row: IndexRecord, chunks: readonly StoredChunk[], at: string) {
    this.beforeComplete?.(row);
    if ((await this.latest(c, row.sourceKey))?.id !== row.id || this.rows.get(row.id)?.state !== "building") return false;
    this.positions.set(row.id, structuredClone(chunks));
    if (this.failComplete) throw new Error("Synthetic chunk insert failure");
    for (const [id, r] of this.rows) if (this.scoped(c, r) && r.sourceKey === row.sourceKey && r.active) this.rows.set(id, { ...r, active: false });
    this.rows.set(row.id, { ...row, state: "ready", active: true, chunkCount: chunks.length, updatedAt: at }); return true;
  }
  async fail(c: IndexContext, row: IndexRecord, failureCode: string, at: string) {
    const current = await this.byId(c, row.id);
    if (!current || current.actorMemberId !== c.memberId || current.state !== "building") return false;
    this.rows.set(row.id, { ...current, state: "failed", failureCode, updatedAt: at }); return true;
  }
  async candidates(c: IndexContext, activeOnly: boolean, limit: number) {
    const rows: IndexRecord[] = [];
    for (const row of this.rows.values()) if (this.scoped(c, row) && (activeOnly ? row.active && row.state === "ready" : row.active || (await this.latest(c, row.sourceKey))?.id === row.id)) rows.push(row);
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)).slice(0, limit);
  }
  async chunks(c: IndexContext, id: string) { return await this.byId(c, id) ? this.positions.get(id) ?? [] : []; }
}
export function createIndexFixture(shared = false) {
  const repository = new MemoryIndexRepository();
  const state = { source: { ...sampleSource(shared) }, query: true, manage: true, withdrawn: false, failAuditOn: 0, calls: 0, reads: 0,
    sourceReadHook: undefined as (() => void) | undefined };
  const seen: { event: string; action: string; tx: unknown }[] = [];
  const tx = {} as IndexContext["tx"];
  const access: IndexAccess = { async run(request, action, selection, operation) {
    state.calls++;
    if (selection.enterpriseId !== sampleEnterpriseId || request.clientClaims?.sub !== "member-A") throw new ForbiddenException();
    const snapshot = structuredClone({ rows: repository.rows, positions: repository.positions });
    const scope: BusinessScope = { tx, projectId: "project-A", enterpriseId: sampleEnterpriseId, workspaceId: "workspace-A", memberId: "member-A", role: "operator", recordVisibility: "own-or-assigned", synthetic: true };
    seen.push({ event: selection.event, action, tx });
    try {
      const result = await operation(scope);
      if (state.failAuditOn === state.calls) throw new Error("Synthetic original audit failure");
      return result;
    } catch (error) { repository.rows = snapshot.rows; repository.positions = snapshot.positions; throw error; }
  } };
  const check = (c: IndexContext, purpose: "query" | "manage") => {
    if (c.tx !== tx || c.visibility !== "own" || c.claims.sub !== "member-A" || c.memberId !== "member-A" || !(purpose === "query" ? state.query : state.manage)) throw new ForbiddenException();
  };
  const sources: KnowledgeIndexSourcePort = {
    async assertAccess(c, purpose) { check(c, purpose); },
    async canManage(c) { check(c, "query"); return state.manage; },
    async list(c, purpose, page) { check(c, purpose); const source = projectSource(state.source);
      return { ...page, items: page.page === 1 && !state.withdrawn ? [source] : [], total: state.withdrawn ? 0 : 1 }; },
    async read(c, selector, purpose) {
      check(c, purpose); state.reads++; state.sourceReadHook?.();
      if (state.withdrawn || !sameSource(selector, state.source.source)) throw new NotFoundException();
      return structuredClone(state.source);
    },
  };
  return { service: new KnowledgeIndexService(access, sources, repository), repository, state, seen, sources,
    request: sampleRequest(), input: (requestKey = "index-build-001", expectedIndexVersion: number | null = null) => ({ enterpriseId: sampleEnterpriseId, source: state.source.source, requestKey, expectedIndexVersion }) };
}
/** Production payloads after the host's existing success-envelope unwrap. B imports this function. */
export async function serializedContractSample() {
  const f = createIndexFixture(), e = { enterpriseId: sampleEnterpriseId }, p = { ...e, page: "1", pageSize: "20" };
  const built = await f.service.build(f.request, f.input());
  const chunks = await f.service.chunks(f.request, built.id, p);
  const oversized = createIndexFixture(); oversized.state.source.content = "x".repeat(50001); oversized.state.source.contentDigest = digest(oversized.state.source.content);
  const shared = createIndexFixture(true); await shared.service.build(shared.request, shared.input()); shared.state.manage = false;
  const result = { sources: await f.service.sources(f.request, p), built, replay: await f.service.build(f.request, f.input()),
    indexes: await f.service.list(f.request, p), detail: await f.service.read(f.request, built.id, e), chunks,
    chunkSource: await f.service.source(f.request, built.id, chunks.items[0].id, e),
    search: await f.service.search(f.request, { ...p, query: "退款期限是多少" }),
    emptySearch: await f.service.search(f.request, { ...p, query: "量子传送原理" }),
    indexPage2: await f.service.list(f.request, { ...p, page: "2" }),
    failedBuild: await oversized.service.build(oversized.request, oversized.input()),
    sharedQueryOnly: { sources: await shared.service.sources(shared.request, p), indexes: await shared.service.list(shared.request, p),
      search: await shared.service.search(shared.request, { ...p, query: "退款期限是多少" }) } };
  return JSON.parse(JSON.stringify(result)) as typeof result;
}
