import type { AiKnowledgeApplicationOwner } from "../../aij-ai/knowledge-application";
import type { KnowledgeOwnerContext } from "../enterprise-knowledge/owner.port";
import type { BatchSummary, CatalogBatch, CatalogPage, CatalogRow, Industry, Theme } from "./types";

export const ITRADE_INDUSTRY_CATALOG_OWNER = "ITRADE_INDUSTRY_CATALOG_OWNER";
export const ITRADE_INDUSTRY_CATALOG_PARSER = "ITRADE_INDUSTRY_CATALOG_PARSER";
export const ITRADE_INDUSTRY_CATALOG_REPOSITORY = "ITRADE_INDUSTRY_CATALOG_REPOSITORY";
export type SourceReference = { documentId: string; revision: number };
/** Root composes the EXISTING ITradeKnowledgeOwnerBridge, never a second knowledge store.
 * Every method uses context.tx and current original knowledge permissions/session/lifecycle.
 * findByChecksum hashes the original active own content (SHA256 UTF8); it must lock the
 * current source and return its real revision, including documents created by other entries.
 */
export interface IndustryCatalogOwner extends Pick<AiKnowledgeApplicationOwner,
  "list" | "create" | "read" | "documentVersion" | "query" | "source" | "assertQueryAccess" | "selectedSourceMetadata"> {
  findByChecksum(context: KnowledgeOwnerContext, checksum: string): Promise<SourceReference | null>;
}
/** Only root extracts this from the original strict CSV scanner. Original lower limits win. */
export interface IndustryCatalogParser {
  parseRows(input: string): { headers: readonly string[]; rows: readonly (readonly string[])[] };
}
export type CatalogList = { page: number; pageSize: 20; industry?: Industry; theme?: Theme };
export type CatalogRecord = CatalogBatch & { idempotencyKey: string };
export interface IndustryCatalogRepository {
  /** Serialize same scoped actor imports before idempotency/content lookup, in context.tx. */
  lock(context: KnowledgeOwnerContext): Promise<void>;
  byKey(context: KnowledgeOwnerContext, key: string): Promise<CatalogRecord | null>;
  save(context: KnowledgeOwnerContext, record: CatalogRecord): Promise<void>;
  list(context: KnowledgeOwnerContext, query: CatalogList): Promise<CatalogPage<BatchSummary>>;
  detail(context: KnowledgeOwnerContext, batchId: string): Promise<CatalogRecord | null>;
  row(context: KnowledgeOwnerContext, rowId: string): Promise<{ batchId: string; row: CatalogRow } | null>;
  /** Latest reference per revision; Service admits only the original owner's current revision. */
  references(context: KnowledgeOwnerContext, documentId: string, checksum: string): Promise<readonly { batchId: string; row: CatalogRow }[]>;
}
