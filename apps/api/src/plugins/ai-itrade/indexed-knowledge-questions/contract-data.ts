/** Synthetic input data for producer and dependency-free adapter unit tests. Never registered. */
import { chunkId, digest } from "../knowledge-index/chunker";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { ChunkSource, IndexedQuestion, IndexSummary } from "./types";

export const sampleEnterpriseId = "enterprise-A", sampleQuestionId = "cindexedquestion000000001";
export const sampleContent = "合成产品📦交付周期为两周，实际订单需要人工复核。";
const stamp = "2026-12-02T00:00:00.000Z";
export function sampleIndex(): IndexSummary {
  return { id: "7415dc11-784d-40dc-9006-111111111111", source: { kind: "private", documentId: "cindexeddocument000000001", sourceRevision: 2, publicationId: null },
    title: "合成交付资料", contentDigest: digest(sampleContent), indexVersion: 1, chunkerVersion: "itrade-utf16/v1", state: "ready", active: true,
    chunkCount: 1, failureCode: null, createdAt: stamp, updatedAt: stamp };
}
export function sampleChunk(): ChunkSource {
  const i = sampleIndex(); return { id: chunkId(i.source, i.contentDigest, 0, sampleContent.length), indexId: i.id, indexVersion: i.indexVersion,
    source: i.source, title: i.title, ordinal: 1, start: 0, end: sampleContent.length, pages: [{ page: 1, start: 0, end: sampleContent.length }],
    paragraphs: [1], excerpt: sampleContent, content: sampleContent, contentDigest: i.contentDigest,
    fileId: "cindexedpdffile0000000001", fileChecksum: digest("synthetic-pdf"), parserVersion: "pdf-text/v1" };
}
export function sampleQuestion(status: IndexedQuestion["question"]["status"] = "answered"): IndexedQuestion {
  const c = sampleChunk();
  return { mode: "chunk-lexical/v1", index: sampleIndex(), inputChunks: [c], query: "产品交付周期?", question: { id: sampleQuestionId, status,
    answer: status === "answered" ? "资料说明交付周期为两周，实际订单需人工复核。" : null,
    citations: status === "refused" ? [] : [{ documentId: c.source.documentId, documentCode: "delivery-test", title: c.title, updatedAt: stamp,
      excerpt: c.content, evidenceCoverage: 1, locations: [{ start: c.start, end: c.end, text: c.content }] }],
    refusalCode: status === "refused" ? "INSUFFICIENT_EVIDENCE" : null, failureCode: status === "failed" ? "MODEL_FAILED" : null,
    idempotentReplay: false, createdAt: stamp, updatedAt: stamp,
    runtime: { runId: "original-run-001", status: status === "queued" ? "queued" : status === "running" ? "running" : status === "failed" ? "failed" : "succeeded",
      promptVersion: "original-knowledge/v1", traceId: "original-trace-001" } } };
}
export const sampleRequest = () => ({ client: { id: "member-A" }, clientClaims: { sub: "member-A", sessionId: "session-A", tokenVersion: 2 },
  correlationId: "cid-indexed-contract", headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" } }) as unknown as ClientRequest;
export const sampleSubmit = () => ({ enterpriseId: sampleEnterpriseId, indexId: sampleIndex().id, query: " 产品交付周期？ ", requestKey: "indexed-key-001" });
