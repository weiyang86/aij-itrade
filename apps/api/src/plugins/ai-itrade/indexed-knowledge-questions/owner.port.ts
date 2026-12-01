import type { ClientClaims, ClientRequest } from "../../../client-auth/client-auth.security";
import type { IndexedQuestion, IndexedQuestionCitation, IndexedQuestionSubmit, IndexedQuestionSummary, IndexSummary, Page, PageInput } from "./types";

export const ITRADE_INDEXED_KNOWLEDGE_QUESTIONS_OWNER = "ITRADE_INDEXED_KNOWLEDGE_QUESTIONS_OWNER";
export type IndexedQuestionContext = Readonly<{
  request: ClientRequest; claims: ClientClaims; enterpriseId: string; visibility: "own"; correlationId?: string;
}>;
/** Root implements ONLY over original knowledge/index/runtime owners, with no fallback.
 * All calls recheck real session, enterprise membership, original query/model rights and source binding.
 * Query/list/citation NEVER require knowledge.manage; submit additionally requires original model execution.
 * listIndexes returns authorized ready ACTIVE persisted indexes, filtered BEFORE pagination/count.
 * submit searches the selected persisted index (topK <= 4, total input <= 6000 UTF16), then persists
 * original question evidence and immutable chunk binding atomically; empty/invalid evidence rejects.
 * Run/Trace/idempotency/unknown/cost/7-day cleanup stay original; network runs outside transaction.
 * prepare/settle/history/citation reauthorize source/publication + execution privileges; no author impersonation.
 * An index rebuild alone MUST NOT invalidate old immutable citations; withdrawal/replacement/deletion does.
 * Original generic question/citation paths must enforce binding too; this facade cannot secure those paths.
 * Returned question.citations must be exact subsets of inputChunks, never older lexical retrieval output.
 * GET operations never create or submit model runs. requestKey binds index+normalized query (mismatch409).
 */
export interface IndexedKnowledgeQuestionsOwner {
  listIndexes(context: IndexedQuestionContext, input: PageInput): Promise<Page<IndexSummary>>;
  submit(context: IndexedQuestionContext, input: IndexedQuestionSubmit): Promise<IndexedQuestion>;
  listQuestions(context: IndexedQuestionContext, input: PageInput): Promise<Page<IndexedQuestionSummary>>;
  readQuestion(context: IndexedQuestionContext, id: string): Promise<IndexedQuestion>;
  citation(context: IndexedQuestionContext, questionId: string, chunkId: string): Promise<IndexedQuestionCitation>;
}
