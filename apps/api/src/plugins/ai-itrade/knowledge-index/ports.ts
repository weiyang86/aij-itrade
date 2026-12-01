import type { KnowledgeOwnerContext } from "../../aij-ai/knowledge-application";
import type { BusinessAccessPort } from "../business-access/types";
import type { IndexRecord, Page, PageInput, ResolvedSource, SourceSelector, SourceSummary, StoredChunk } from "./types";

export const ITRADE_KNOWLEDGE_INDEX_SOURCES = "ITRADE_KNOWLEDGE_INDEX_SOURCES";
export const ITRADE_KNOWLEDGE_INDEX_REPOSITORY = "ITRADE_KNOWLEDGE_INDEX_REPOSITORY";
export const ITRADE_KNOWLEDGE_INDEX_ACCESS = "ITRADE_BUSINESS_ACCESS";
export type IndexAccess = BusinessAccessPort;
export type IndexContext = KnowledgeOwnerContext;
export type SourcePurpose = "query" | "manage";
/** Root alone implements this over original knowledge + publication/PDF owners.
 * Every method uses c.tx and REAL c.claims/c.memberId, visibility stays own.
 * query permits current private query sources + exact live approved shared publications
 * WITHOUT knowledge.manage. manage is required for build and build-source selection.
 * read locks original source/publication through result transaction; private is currentOnly,
 * shared binds exact publication version (never draft.updatedAt). No file download implied.
 */
export interface KnowledgeIndexSourcePort {
  assertAccess(c: IndexContext, purpose: SourcePurpose): Promise<void>;
  list(c: IndexContext, purpose: SourcePurpose, page: PageInput): Promise<Page<SourceSummary>>;
  read(c: IndexContext, selector: SourceSelector, purpose: SourcePurpose): Promise<ResolvedSource>;
  canManage(c: IndexContext): Promise<boolean>;
}
export interface KnowledgeIndexRepository {
  lockRequest(c: IndexContext, key: string): Promise<void>;
  lockSource(c: IndexContext, sourceKey: string): Promise<void>;
  byKey(c: IndexContext, key: string): Promise<IndexRecord | null>;
  byId(c: IndexContext, id: string): Promise<IndexRecord | null>;
  latest(c: IndexContext, sourceKey: string): Promise<IndexRecord | null>;
  active(c: IndexContext, sourceKey: string): Promise<IndexRecord | null>;
  insert(c: IndexContext, record: IndexRecord): Promise<void>;
  complete(c: IndexContext, record: IndexRecord, chunks: readonly StoredChunk[], at: string): Promise<boolean>;
  fail(c: IndexContext, record: IndexRecord, code: string, at: string): Promise<boolean>;
  /** Bounded metadata enumeration; service filters each original source BEFORE pagination/count. */
  candidates(c: IndexContext, activeOnly: boolean, limit: number): Promise<readonly IndexRecord[]>;
  chunks(c: IndexContext, id: string): Promise<readonly StoredChunk[]>;
}
