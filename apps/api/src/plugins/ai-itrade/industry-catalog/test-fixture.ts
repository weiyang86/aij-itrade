import "reflect-metadata";
import assert from "node:assert/strict";
import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { EnterpriseKnowledgeAccess, KnowledgeOwnerContext } from "../enterprise-knowledge/owner.port";
import type { KnowledgeDocument, KnowledgeDocumentVersion, KnowledgeSearch } from "../../aij-ai/knowledge-application";
import { IndustryCatalogService, catalogDigest } from "./industry-catalog.service";
import type { CatalogRecord, IndustryCatalogOwner, IndustryCatalogParser, IndustryCatalogRepository } from "./ports";

export const importInput = () => ({ enterpriseId: "enterprise-A", industry: "sample-industry-1", theme: "compliance", format: "text", documentCode: "sample-01", title: "合成贸易资料", content: "售后响应为两个工作日。", idempotencyKey: "key-1" });
const request = { client: { id: "member-A" }, clientClaims: { sub: "member-A", sessionId: "session-A", tokenVersion: 1 }, correlationId: "test-cid" } as ClientRequest;
type Saved = { document: KnowledgeDocument; versions: KnowledgeDocumentVersion[] };
/** Transactional test double only. Real original-owner/Gate/SQL tests belong to root integration. */
export function fixture() {
  let documents = new Map<string, Saved>(), batches = new Map<string, CatalogRecord>();
  let creates = 0, ownerFailure = false, metadataFailure = false, denied = false;
  let evidence: KnowledgeSearch = { result: "REFUSED", refusalCode: "INSUFFICIENT_EVIDENCE", evidenceCoverage: 0, citations: [] };
  const seen: { action: string; selection: object; context?: KnowledgeOwnerContext }[] = [];
  const access: EnterpriseKnowledgeAccess = { async run(_request, action, selection, operation) {
    if (denied) throw new ForbiddenException();
    const beforeDocs = structuredClone(documents), beforeBatches = structuredClone(batches);
    seen.push({ action, selection });
    try { return await operation({ tx: {} as KnowledgeOwnerContext["tx"], projectId: "project-A", enterpriseId: selection.enterpriseId, workspaceId: "workspace-A", memberId: "member-A" }); }
    catch (error) { documents = beforeDocs; batches = beforeBatches; throw error; }
  } };
  const authorize = (c: KnowledgeOwnerContext) => { assert.equal(c.visibility, "own"); assert.equal(c.claims.sub, c.memberId); seen.push({ action: "owner", selection: {}, context: c }); if (denied) throw new ForbiddenException(); };
  const original = (c: KnowledgeOwnerContext, id: string) => { authorize(c); const d = documents.get(id); if (!d) throw new NotFoundException(); return d; };
  const owner: IndustryCatalogOwner = {
    async list(c, q) { authorize(c); return { items: [...documents.values()].map(x => x.document).slice(0, q.pageSize), total: documents.size, ...q }; },
    async create(c, input) {
      authorize(c); creates++;
      if (ownerFailure && creates === 2) throw new Error("Original audit failed");
      const id = `cdocument${String(creates).padStart(16, "0")}`, at = "2026-11-30T12:00:00.000Z";
      const document: KnowledgeDocument = { id, ...input, workspaceId: c.workspaceId, status: "active", createdAt: at, updatedAt: at };
      const version: KnowledgeDocumentVersion = { documentId: id, revision: 1, title: input.title, content: input.content, status: "active", sourceFilename: null, sourceChecksum: null, actorMemberId: c.memberId, createdAt: at };
      documents.set(id, { document, versions: [version] }); return document;
    },
    async read(c, id) { return original(c, id).document; },
    async documentVersion(c, id, revision) { const v = original(c, id).versions.find(v => v.revision === revision); if (!v) throw new NotFoundException(); return v; },
    async findByChecksum(c, checksum) { authorize(c); const found = [...documents.values()].find(x => x.document.status === "active" && catalogDigest(x.document.content) === checksum); return found ? { documentId: found.document.id, revision: found.versions.at(-1)!.revision } : null; },
    async assertQueryAccess(c) { authorize(c); },
    async selectedSourceMetadata(c, id, revision) {
      const saved = original(c, id), current = saved.versions.at(-1)!;
      if (saved.document.status !== "active") throw new NotFoundException();
      if (current.revision !== revision) throw new ConflictException("SOURCE_CHANGED");
      return { documentId: id, revision, documentCode: saved.document.documentCode, title: saved.document.title, updatedAt: saved.document.updatedAt };
    },
    async query(c) { authorize(c); return evidence; },
    async source(c, id) { const { document: d } = original(c, id); return { documentId: id, documentCode: d.documentCode, title: d.title,
      content: d.content, excerpt: d.content, updatedAt: d.updatedAt, checksum: catalogDigest(d.content), sourceState: "CURRENT", locations: [{ start: 0, end: d.content.length, text: d.content }] }; },
  };
  const lookupRow = (id: string) => { for (const b of batches.values()) { const row = b.rows.find(r => r.id === id); if (row) return { row, batchId: b.id }; } return null; };
  const repository: IndustryCatalogRepository = {
    async lock() {},
    async byKey(_c, key) { return [...batches.values()].find(b => b.idempotencyKey === key) ?? null; },
    async save(_c, b) { batches.set(b.id, b); if (metadataFailure) throw new Error("Metadata audit unavailable"); },
    async list(_c, q) { return { items: [...batches.values()].slice((q.page - 1) * 20, q.page * 20), total: batches.size, page: q.page, pageSize: 20 }; },
    async detail(_c, id) { return batches.get(id) ?? null; },
    async row(_c, id) { return lookupRow(id); },
    async references(_c, documentId, checksum) {
      const rows = [...batches.values()].reverse().flatMap(b => b.rows.filter(r => r.documentId === documentId && r.checksum === checksum).map(row => ({ batchId: b.id, row })));
      return rows.filter((r, i) => rows.findIndex(other => other.row.revision === r.row.revision) === i);
    },
  };
  let csvRows: readonly (readonly string[])[] = [["sample-01", "合成资料", "原资料正文"]];
  let parserFailure: Error | null = null;
  const parser: IndustryCatalogParser = { parseRows() { if (parserFailure) throw parserFailure; return { headers: ["documentCode", "title", "content"], rows: csvRows }; } };
  const service = new IndustryCatalogService(access, owner, parser, repository);
  return { service, owner, request, seen, repository, documents: () => documents, batches: () => batches, creates: () => creates,
    reviseTitle(id: string, title: string) {
      const saved = documents.get(id)!, prior = saved.versions.at(-1)!, at = "2026-11-30T12:01:00.000Z";
      saved.document = { ...saved.document, title, updatedAt: at };
      saved.versions.push({ ...prior, title, revision: prior.revision + 1, createdAt: at });
    },
    searchable(id: string) { const d = documents.get(id)!.document; evidence = { result: "EVIDENCE_FOUND", refusalCode: null, evidenceCoverage: 1,
      citations: [{ documentId: id, documentCode: d.documentCode, title: d.title, excerpt: d.content, updatedAt: d.updatedAt, evidenceCoverage: 1, locations: [{ start: 0, end: d.content.length, text: d.content }] }] }; },
    setRows(rows: readonly (readonly string[])[]) { csvRows = rows; }, failOwner() { ownerFailure = true; }, failMetadata() { metadataFailure = true; }, deny() { denied = true; }, failParser(e: Error) { parserFailure = e; } };
}
