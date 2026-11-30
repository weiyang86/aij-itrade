/** TEST ONLY. No provider registration; no database, model request or production fallback.
 * Consumers exercise actual service/DTO/projection serialization, never a handwritten UI page.
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { SharedKnowledgeQuestionsOwner } from "./owner.port";
import { SharedKnowledgeQuestionsService } from "./shared-knowledge-questions.service";
import type { SharedKnowledgeQuestion, SharedKnowledgeSource } from "./types";

export const sampleEnterpriseId = "enterprise-A", sampleQuestionId = "csharedquestion0000000001";
export const sampleContent = "合成企业知识：交付周期需要人工核实。";
const stamp = "2026-11-30T00:00:00.000Z", did = "cshareddocument0000000001";
export function sampleSource(): SharedKnowledgeSource {
  const sourceDigest = createHash("sha256").update(sampleContent).digest("hex");
  return { id: "7415dc11-784d-40dc-9006-111111111111", requestId: "7415dc11-784d-40dc-9006-222222222222",
    enterpriseId: sampleEnterpriseId, purpose: "企业内部产品资料问答", documentId: did, sourceRevision: 2, sourceDigest,
    status: "published", current: true, revision: 1, publishedByMemberId: "author-A", publishedAt: stamp,
    withdrawnAt: null, withdrawnByMemberId: null, withdrawalReason: null,
    source: { documentId: did, documentCode: "shared-test-001", title: "合成企业交付资料", sourceRevision: 2, sourceDigest,
      authorMemberId: "author-A", savedAt: stamp } };
}
export const sampleEvidence = () => ({ documentId: did, documentCode: sampleSource().source.documentCode, title: sampleSource().source.title,
  updatedAt: stamp, excerpt: sampleContent, evidenceCoverage: 1, locations: [{ start: 0, end: sampleContent.length, text: sampleContent }] });
export function sampleQuestion(status: SharedKnowledgeQuestion["question"]["status"] = "answered"): SharedKnowledgeQuestion {
  return { source: sampleSource(), query: "需要核实什么?", question: { id: sampleQuestionId, status,
    answer: status === "answered" ? "请核实交付周期。" : null, citations: status === "refused" ? [] : [sampleEvidence()],
    refusalCode: status === "refused" ? "INSUFFICIENT_EVIDENCE" : null, failureCode: status === "failed" ? "MODEL_FAILED" : null,
    idempotentReplay: false, createdAt: stamp, updatedAt: stamp,
    runtime: { runId: "original-run-001", status: status === "queued" ? "queued" : status === "running" ? "running" : status === "failed" ? "failed" : "succeeded",
      promptVersion: "original-knowledge/v1", traceId: "original-trace-001" } } };
}
export const sampleRequest = () => ({ client: { id: "member-A" }, clientClaims: { sub: "member-A", sessionId: "session-A", tokenVersion: 2 },
  correlationId: "cid-contract-sample", headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" } }) as unknown as ClientRequest;
export const sampleSubmit = () => ({ enterpriseId: sampleEnterpriseId, publicationId: sampleSource().id, question: " 需要核实什么？ ", idempotencyKey: "shared-key-001" });
export function sampleService(patch: Partial<SharedKnowledgeQuestionsOwner> = {}) {
  const owner: SharedKnowledgeQuestionsOwner = {
    async listSources(_c, p) { return { ...p, items: p.page === 1 ? [sampleSource()] : [], total: 1 }; },
    async submit() { return sampleQuestion(); },
    async listQuestions(_c, p) { const q = sampleQuestion(); return { ...p, items: p.page === 1 ? [{ source: q.source, query: q.query, question: q.question }] : [], total: 1 }; },
    async readQuestion() { return sampleQuestion(); },
    async source() { const s = sampleSource(); return { source: s, original: { ...sampleEvidence(), questionId: sampleQuestionId,
      content: sampleContent, checksum: s.sourceDigest, sourceState: "PUBLISHED_VERSION" } }; },
    async exportQuestion() { const q = sampleQuestion(); return { format: "ai-itrade-shared-knowledge-question/v1", enterpriseId: sampleEnterpriseId,
      exportedAt: stamp, source: q.source, questionId: sampleQuestionId, question: q.query, status: q.question.status,
      answer: q.question.answer, citations: q.question.citations, createdAt: stamp }; }, ...patch,
  };
  return new SharedKnowledgeQuestionsService(owner);
}
/** JSON parse round-trip is the HTTP data payload after the existing success envelope unwrap. */
export async function serializedContractSample() {
  const service = sampleService(), r = sampleRequest(), e = { enterpriseId: sampleEnterpriseId };
  return JSON.parse(JSON.stringify({
    sources: await service.sources(r, { ...e, page: "1", pageSize: "20" }),
    sourcePage2: await service.sources(r, { ...e, page: "2", pageSize: "20" }),
    submitted: await service.submit(r, sampleSubmit()), history: await service.list(r, { ...e, page: "1", pageSize: "20" }),
    detail: await service.read(r, sampleQuestionId, e), original: await service.source(r, sampleQuestionId, e),
    exported: await service.export(r, sampleQuestionId, e),
  }));
}
