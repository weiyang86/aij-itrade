import type { ReactNode } from "react";

/** Mirrors A's production types/projection. Original owner IDs remain bounded strings, not UUIDs. */
export type SourceSelector = Readonly<{ kind: "private" | "shared"; documentId: string; sourceRevision: number; publicationId: string | null }>;
export type PageRange = Readonly<{ page: number; start: number; end: number }>;
export type Page<T> = Readonly<{ items: readonly T[]; total: number; page: number; pageSize: number }>;
export type SourceSummary = Readonly<{ source: SourceSelector; title: string; contentDigest: string; authorMemberId: string;
  fileId: string | null; fileChecksum: string | null; parserVersion: string | null; pages: readonly PageRange[] }>;
/** Root's post-A handoff repair: authorized current-source CAS metadata, never source permission. */
export type SelectableSourceSummary = SourceSummary & Readonly<{ latestIndexVersion: number | null }>;
export type IndexDetail = Readonly<{ id: string; source: SourceSelector; title: string; contentDigest: string; indexVersion: number;
  chunkerVersion: "itrade-utf16/v1"; state: "building" | "ready" | "failed"; active: boolean; chunkCount: number;
  failureCode: string | null; createdAt: string; updatedAt: string; capabilities: { query: true; rebuild: boolean } }>;
export type BuildResult = IndexDetail & Readonly<{ idempotentReplay: boolean }>;
export type ChunkView = Readonly<{ id: string; indexId: string; indexVersion: number; source: SourceSelector; title: string;
  ordinal: number; start: number; end: number; pages: readonly PageRange[]; paragraphs: readonly number[]; excerpt: string }>;
export type SearchHit = ChunkView & Readonly<{ matchingTerms: readonly string[]; evidenceCoverage: number }>;
export type ChunkSource = ChunkView & Readonly<{ content: string; contentDigest: string; fileId: string | null; fileChecksum: string | null; parserVersion: string | null }>;
export type BuildInput = Readonly<{ source: SourceSelector; requestKey: string; expectedIndexVersion: number | null }>;
export type KnowledgeIndexPermissions = Readonly<{ view: boolean; operate: boolean; manage: boolean; query: boolean }>;
export interface KnowledgeIndexApi {
  sources(enterpriseId: string, page: number, pageSize: number, purpose: "query" | "manage", signal?: AbortSignal): Promise<Page<SelectableSourceSummary>>;
  indexes(enterpriseId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<Page<IndexDetail>>;
  build(enterpriseId: string, input: BuildInput, signal?: AbortSignal): Promise<BuildResult>;
  read(enterpriseId: string, indexId: string, signal?: AbortSignal): Promise<IndexDetail>;
  chunks(enterpriseId: string, indexId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<Page<ChunkView>>;
  search(enterpriseId: string, query: string, page: number, pageSize: number, signal?: AbortSignal): Promise<Page<SearchHit>>;
  source(enterpriseId: string, indexId: string, chunkId: string, signal?: AbortSignal): Promise<ChunkSource>;
}
export type KnowledgeIndexProps = Readonly<{ api?: KnowledgeIndexApi; enterprise: { id: string; name: string } | null;
  sessionKey: string; permissions: KnowledgeIndexPermissions; questionView?: ReactNode }>;
