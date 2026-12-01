import { BadRequestException, ConflictException, HttpException, Inject, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { KnowledgeIndexedSource } from "../../aij-ai/knowledge-application";
import { randomUUID } from "node:crypto";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { AI_KNOWLEDGE_RETRIEVAL_POLICY, knowledgeTerms, retrieveKnowledgeEvidence } from "../../aij-ai/ai-knowledge-retrieval";
import { ChunkInputError, chunkSource, digest, INDEX_LIMITS, sourceKey } from "./chunker";
import { buildInput, enterpriseInput, indexId, pageInput, searchInput, sourcesInput } from "./knowledge-index.dto";
import { ITRADE_KNOWLEDGE_INDEX_ACCESS, ITRADE_KNOWLEDGE_INDEX_REPOSITORY, ITRADE_KNOWLEDGE_INDEX_SOURCES,
  type IndexAccess, type IndexContext, type KnowledgeIndexRepository, type KnowledgeIndexSourcePort, type SourcePurpose } from "./ports";
import { projectChunk, projectChunkSource, projectIndex, projectPage, projectSource, resolvedSource } from "./projection";
import { CHUNKER_VERSION, type BuildResult, type IndexRecord, type ResolvedSource, type SearchHit, type SourceSelector, type StoredChunk } from "./types";

type Event = "sources" | "build" | "list" | "read" | "chunks" | "search" | "source";
const unavailable = (): never => { throw new ServiceUnavailableException({ code: "KNOWLEDGE_INDEX_UNAVAILABLE" }); };
const conflict = (): never => { throw new ConflictException({ code: "KNOWLEDGE_INDEX_VERSION_CONFLICT" }); };
const hidden = (error: unknown) => error instanceof HttpException && [403, 404, 409].includes(error.getStatus());
const now = () => new Date().toISOString();

@Injectable()
export class KnowledgeIndexService {
  constructor(@Inject(ITRADE_KNOWLEDGE_INDEX_ACCESS) private readonly access: IndexAccess,
    @Inject(ITRADE_KNOWLEDGE_INDEX_SOURCES) private readonly sourcesPort: KnowledgeIndexSourcePort,
    @Inject(ITRADE_KNOWLEDGE_INDEX_REPOSITORY) private readonly repository: KnowledgeIndexRepository) {}

  private run<T>(request: ClientRequest, enterpriseId: string, event: Event, purpose: SourcePurpose, operation: (c: IndexContext) => Promise<T>): Promise<T> {
    const identity = request.clientClaims;
    if (!identity || identity.sub !== request.client?.id) throw new UnauthorizedException("Knowledge index session required");
    const claims = { sub: identity.sub, sessionId: identity.sessionId, tokenVersion: identity.tokenVersion };
    return this.access.run(request, event === "build" ? "operate" : "view",
      { enterpriseId, kind: "enterprise-knowledge", event: `enterprise-knowledge.index-${event}` }, async scope => {
        if (!scope.tx || !scope.projectId || !scope.workspaceId || scope.enterpriseId !== enterpriseId || scope.memberId !== claims.sub) return unavailable();
        const c: IndexContext = { ...scope, claims, correlationId: request.correlationId, visibility: "own" };
        await this.sourcesPort.assertAccess(c, purpose);
        return operation(c);
      });
  }
  private async resolveSource(c: IndexContext, selector: SourceSelector, purpose: SourcePurpose) {
    return resolvedSource(await this.sourcesPort.read(c, selector, purpose), selector);
  }
  private async bound(c: IndexContext, row: IndexRecord, purpose: SourcePurpose = "query") {
    if (row.projectId !== c.projectId || row.enterpriseId !== c.enterpriseId || row.workspaceId !== c.workspaceId) return unavailable();
    const source = await this.resolveSource(c, row.source, purpose);
    if (source.contentDigest !== row.contentDigest || source.title !== row.title) return conflict();
    return source;
  }
  private async row(c: IndexContext, id: string) {
    const row = await this.repository.byId(c, id);
    if (!row) throw new NotFoundException("Knowledge index unavailable");
    return row;
  }
  private async chunksFor(c: IndexContext, row: IndexRecord) {
    if (row.state !== "ready") return conflict();
    const chunks = await this.repository.chunks(c, row.id);
    if (chunks.length !== row.chunkCount || !chunks.length || chunks.length > INDEX_LIMITS.maxChunks
      || chunks.some((v, n) => v.ordinal !== n + 1) || new Set(chunks.map(v => v.id)).size !== chunks.length) return unavailable();
    return chunks;
  }
  async sources(request: ClientRequest, raw: unknown) {
    const d = sourcesInput(raw);
    return this.run(request, d.enterpriseId, "sources", d.purpose, async c => {
      const result = await this.sourcesPort.list(c, d.purpose, { page: d.page, pageSize: d.pageSize });
      if (!result || result.page !== d.page || result.pageSize !== d.pageSize || !Number.isSafeInteger(result.total) || result.total < 0
        || !Array.isArray(result.items) || result.items.length > Math.min(d.pageSize, Math.max(0, result.total - (d.page - 1) * d.pageSize))) return unavailable();
      // List metadata also gets exact current-source authorization; never trust a bridge list cache.
      const items = [];
      for (const s of result.items) {
        const source = projectSource(await this.resolveSource(c, s.source, d.purpose));
        // Authorize the CURRENT selected version before exposing only the prior attempt counter.
        // Old private bodies/index rows remain hidden after a source update; no guessed CAS required.
        const prior = await this.repository.latest(c, sourceKey(source.source));
        items.push({ ...source, latestIndexVersion: prior?.indexVersion ?? null });
      }
      if (new Set(items.map(s => JSON.stringify(s.source))).size !== items.length) return unavailable();
      return { items, total: result.total, page: d.page, pageSize: d.pageSize };
    });
  }
  async build(request: ClientRequest, raw: unknown): Promise<BuildResult> {
    const d = buildInput(raw);
    const fingerprint = digest(JSON.stringify([d.source, d.expectedIndexVersion, CHUNKER_VERSION]));
    const prepared = await this.run(request, d.enterpriseId, "build", "manage", async c => {
      const source = await this.resolveSource(c, d.source, "manage");
      await this.repository.lockRequest(c, d.requestKey);
      const replay = await this.repository.byKey(c, d.requestKey);
      if (replay) {
        if (replay.fingerprint !== fingerprint || replay.contentDigest !== source.contentDigest) return conflict();
        await this.bound(c, replay, "manage");
        return { replay: true as const, row: replay, source };
      }
      const key = sourceKey(d.source);
      await this.repository.lockSource(c, key);
      const latest = await this.repository.latest(c, key);
      if ((latest?.indexVersion ?? null) !== d.expectedIndexVersion) return conflict();
      const stamp = now();
      const row: IndexRecord = { id: randomUUID(), projectId: c.projectId, enterpriseId: c.enterpriseId, workspaceId: c.workspaceId,
        actorMemberId: c.memberId, sourceKey: key, requestKey: d.requestKey, fingerprint, source: source.source, title: source.title,
        contentDigest: source.contentDigest, indexVersion: (latest?.indexVersion ?? 0) + 1, chunkerVersion: CHUNKER_VERSION,
        state: "building", active: false, chunkCount: 0, failureCode: null, createdAt: stamp, updatedAt: stamp };
      await this.repository.insert(c, row);
      return { replay: false as const, row, source };
    });
    if (prepared.replay) return { ...projectIndex(prepared.row, true), idempotentReplay: true };

    // Pure CPU after preparation transaction commits; no long source/advisory lock while splitting/tokenizing.
    let chunks: readonly StoredChunk[];
    try { chunks = chunkSource(prepared.source.content, prepared.source.source, prepared.source.contentDigest, prepared.source.pages); }
    catch (error) {
      await this.markFailed(request, d.enterpriseId, prepared.row, error instanceof ChunkInputError ? error.code : "BUILD_FAILED");
      return this.buildResult(request, d.enterpriseId, prepared.row.id);
    }
    try {
      return await this.run(request, d.enterpriseId, "build", "manage", async c => {
        const current = await this.bound(c, prepared.row, "manage");
        if (JSON.stringify(current.pages) !== JSON.stringify(prepared.source.pages)) return conflict();
        await this.repository.lockRequest(c, d.requestKey);
        await this.repository.lockSource(c, prepared.row.sourceKey);
        const latest = await this.repository.latest(c, prepared.row.sourceKey);
        if (latest?.id !== prepared.row.id || latest.state !== "building") return conflict();
        const stamp = now();
        if (!await this.repository.complete(c, prepared.row, chunks, stamp)) return conflict();
        const ready: IndexRecord = { ...prepared.row, state: "ready", active: true, chunkCount: chunks.length, updatedAt: stamp };
        return { ...projectIndex(ready, true), idempotentReplay: false };
      });
    } catch (error) {
      // Separate authorized transaction preserves a failure marker even if final source recheck/CAS/insert/audit rolled back.
      // If the original Gate/session itself is no longer valid, it correctly forbids this write too.
      await this.markFailed(request, d.enterpriseId, prepared.row, hidden(error) ? "SOURCE_CHANGED" : "BUILD_FAILED");
      throw error;
    }
  }
  private markFailed(request: ClientRequest, enterpriseId: string, row: IndexRecord, code: string) {
    return this.run(request, enterpriseId, "build", "manage", async c => {
      await this.repository.lockRequest(c, row.requestKey);
      await this.repository.lockSource(c, row.sourceKey);
      const own = await this.repository.byKey(c, row.requestKey);
      if (!own || own.id !== row.id || own.fingerprint !== row.fingerprint) return conflict();
      await this.repository.fail(c, own, code, now());
    });
  }
  private buildResult(request: ClientRequest, enterpriseId: string, id: string): Promise<BuildResult> {
    return this.run(request, enterpriseId, "build", "manage", async c => {
      const row = await this.row(c, id); await this.bound(c, row, "manage");
      return { ...projectIndex(row, true), idempotentReplay: false };
    });
  }
  private async candidates(c: IndexContext, activeOnly: boolean) {
    const rows = await this.repository.candidates(c, activeOnly, INDEX_LIMITS.maxIndexes + 1);
    if (rows.length > INDEX_LIMITS.maxIndexes) throw new ServiceUnavailableException({ code: "KNOWLEDGE_INDEX_CANDIDATE_LIMIT" });
    return rows;
  }
  async list(request: ClientRequest, raw: unknown) {
    const d = pageInput(raw);
    return this.run(request, d.enterpriseId, "list", "query", async c => {
      const rebuild = await this.sourcesPort.canManage(c), items = [];
      for (const row of await this.candidates(c, false)) {
        try { await this.bound(c, row); items.push(projectIndex(row, rebuild)); } catch (error) { if (!hidden(error)) throw error; }
      }
      return projectPage(items, d);
    });
  }
  async read(request: ClientRequest, id: string, raw: unknown) {
    const d = enterpriseInput(raw); indexId(id);
    return this.run(request, d.enterpriseId, "read", "query", async c => {
      const row = await this.row(c, id); await this.bound(c, row);
      return projectIndex(row, await this.sourcesPort.canManage(c));
    });
  }
  async chunks(request: ClientRequest, id: string, raw: unknown) {
    const d = pageInput(raw); indexId(id);
    return this.run(request, d.enterpriseId, "chunks", "query", async c => {
      const row = await this.row(c, id), source = await this.bound(c, row);
      return projectPage((await this.chunksFor(c, row)).map(chunk => projectChunk(chunk, row, source)), d);
    });
  }
  async source(request: ClientRequest, id: string, chunkId: string, raw: unknown) {
    const d = enterpriseInput(raw); indexId(id); indexId(chunkId);
    return this.run(request, d.enterpriseId, "source", "query", async c => {
      const row = await this.row(c, id), source = await this.bound(c, row);
      const chunk = (await this.chunksFor(c, row)).find(chunk => chunk.id === chunkId);
      if (!chunk) throw new NotFoundException("Knowledge chunk unavailable");
      return projectChunkSource(chunk, row, source);
    });
  }
  async search(request: ClientRequest, raw: unknown) {
    const d = searchInput(raw);
    return this.run(request, d.enterpriseId, "search", "query", async c => {
      const terms = knowledgeTerms(d.query);
      // Reuse original refusal boundaries, actual normalizer and evidence/excerpt policy.
      if (terms.length < AI_KNOWLEDGE_RETRIEVAL_POLICY.minimumMatchedTerms || terms.length > AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumQueryTerms) return projectPage<SearchHit>([], d);
      const items: SearchHit[] = [];
      for (const row of await this.candidates(c, true)) {
        let source: ResolvedSource;
        try { source = await this.bound(c, row); } catch (error) { if (hidden(error)) continue; throw error; }
        items.push(...this.matchingChunks(row, source, await this.chunksFor(c, row), d.query));
        if (items.length > AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumCandidates) throw new ServiceUnavailableException({ code: "KNOWLEDGE_INDEX_SEARCH_LIMIT" });
      }
      items.sort((a, b) => b.evidenceCoverage - a.evidenceCoverage || b.matchingTerms.length - a.matchingTerms.length
        || a.source.documentId.localeCompare(b.source.documentId) || a.indexId.localeCompare(b.indexId) || a.ordinal - b.ordinal);
      return projectPage(items, d);
    });
  }
  private matchingChunks(row: IndexRecord, source: ResolvedSource, chunks: readonly StoredChunk[], query: string): SearchHit[] {
    const terms = knowledgeTerms(query);
    if (terms.length < AI_KNOWLEDGE_RETRIEVAL_POLICY.minimumMatchedTerms || terms.length > AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumQueryTerms) return [];
    const items: SearchHit[] = [];
    for (const chunk of chunks) {
      const view = projectChunk(chunk, row, source);
      if (!terms.some(t => chunk.terms.join("\0").includes(t))) continue;
      const content = source.content.slice(chunk.start, chunk.end);
      const evidence = retrieveKnowledgeEvidence(query, [{ id: chunk.id, documentCode: row.source.documentId, title: source.title, content }]);
      if (evidence.result !== "EVIDENCE_FOUND") continue;
      const normalized = content.normalize("NFKC").toLowerCase();
      items.push({ ...view, excerpt: evidence.citations[0].excerpt, matchingTerms: terms.filter(t => normalized.includes(t)), evidenceCoverage: evidence.evidenceCoverage });
    }
    return items.sort((a, b) => b.evidenceCoverage - a.evidenceCoverage || b.matchingTerms.length - a.matchingTerms.length || a.ordinal - b.ordinal);
  }
  /** Internal original transaction composition. No public source/body trust or nested transaction. */
  async questionIndexes(c: IndexContext, page: { page: number; pageSize: number }) {
    await this.sourcesPort.assertAccess(c, "query");
    const items = [];
    for (const row of await this.candidates(c, true)) {
      if (row.state !== "ready" || !row.active) continue;
      try { await this.bound(c, row); items.push(projectIndex(row, false)); }
      catch (error) { if (!hidden(error)) throw error; }
    }
    return projectPage(items, page);
  }
  async prepareQuestionSource(c: IndexContext, id: string, query: string) {
    indexId(id); await this.sourcesPort.assertAccess(c, "query");
    const row = await this.row(c, id), source = await this.bound(c, row), chunks = await this.chunksFor(c, row);
    if (!row.active) throw new ConflictException("KNOWLEDGE_INDEX_NOT_ACTIVE");
    const hits = this.matchingChunks(row, source, chunks, query).slice(0, 4);
    if (!hits.length) throw new BadRequestException({ code: "INSUFFICIENT_EVIDENCE" });
    const reference: KnowledgeIndexedSource = { mode: "chunk-lexical/v1", indexId: row.id, indexVersion: row.indexVersion, sourceDigest: row.contentDigest,
      chunks: hits.map(h => ({ id: h.id, start: h.start, end: h.end })) };
    return { reference, ...await this.resolveQuestionSource(c, reference) };
  }
  async resolveQuestionSource(c: IndexContext, reference: KnowledgeIndexedSource) {
    await this.sourcesPort.assertAccess(c, "query");
    const row = await this.row(c, reference.indexId), source = await this.bound(c, row), chunks = await this.chunksFor(c, row);
    if (row.indexVersion !== reference.indexVersion || row.contentDigest !== reference.sourceDigest) return conflict();
    const selected = reference.chunks.map(ref => {
      const chunk = chunks.find(v => v.id === ref.id && v.start === ref.start && v.end === ref.end);
      if (!chunk) throw new NotFoundException("Knowledge input chunk unavailable");
      return chunk;
    });
    return { index: projectIndex(row, false), source, inputChunks: selected.map(chunk => projectChunkSource(chunk, row, source)) };
  }
}
