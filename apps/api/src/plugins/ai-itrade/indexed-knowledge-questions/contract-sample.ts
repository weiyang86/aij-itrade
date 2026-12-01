/** TEST ONLY: actual DTO -> facade -> producer projection -> JSON, never a live fallback. */
import "reflect-metadata";
import type { IndexedKnowledgeQuestionsOwner } from "./owner.port";
import { IndexedKnowledgeQuestionsService } from "./indexed-knowledge-questions.service";
import { sampleChunk, sampleEnterpriseId, sampleIndex, sampleQuestion, sampleQuestionId, sampleRequest, sampleSubmit } from "./contract-data";
export * from "./contract-data";

export function sampleService(patch: Partial<IndexedKnowledgeQuestionsOwner> = {}) {
  const owner: IndexedKnowledgeQuestionsOwner = {
    async listIndexes(_c, p) { return { ...p, total: 1, items: p.page === 1 ? [sampleIndex()] : [] }; },
    async submit() { return sampleQuestion(); },
    async listQuestions(_c, p) { const q = sampleQuestion(); return { ...p, total: 1, items: p.page === 1 ? [q] : [] }; },
    async readQuestion() { return sampleQuestion(); },
    async citation(_c, id) { return { mode: "chunk-lexical/v1", questionId: id, index: sampleIndex(), chunk: sampleChunk() }; }, ...patch,
  };
  return new IndexedKnowledgeQuestionsService(owner);
}
export async function serializedContractSample() {
  const s = sampleService(), r = sampleRequest(), e = { enterpriseId: sampleEnterpriseId };
  return JSON.parse(JSON.stringify({ indexes: await s.indexes(r, e), indexPage2: await s.indexes(r, { ...e, page: "2" }),
    submitted: await s.submit(r, sampleSubmit()), history: await s.list(r, e), detail: await s.read(r, sampleQuestionId, e),
    citation: await s.citation(r, sampleQuestionId, sampleChunk().id, e) }));
}
