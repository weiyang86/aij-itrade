export const CHUNKER_VERSION = "itrade-utf16/v1" as const;
export type SourceSelector = Readonly<{
  kind: "private" | "shared"; documentId: string; sourceRevision: number; publicationId: string | null;
}>;
export type PageRange = Readonly<{ page: number; start: number; end: number }>;
export type SourceSummary = Readonly<{
  source: SourceSelector; title: string; contentDigest: string; authorMemberId: string;
  fileId: string | null; fileChecksum: string | null; parserVersion: string | null; pages: readonly PageRange[];
}>;
export type ResolvedSource = SourceSummary & Readonly<{ content: string }>;
/** Current authorized source selector plus safe CAS metadata across its prior source revisions. */
export type SelectableSourceSummary = SourceSummary & Readonly<{ latestIndexVersion: number | null }>;
export type PageInput = Readonly<{ page: number; pageSize: number }>;
export type Page<T> = PageInput & Readonly<{ items: readonly T[]; total: number }>;
export type IndexState = "building" | "ready" | "failed";
export type IndexSummary = Readonly<{
  id: string; source: SourceSelector; title: string; contentDigest: string; indexVersion: number;
  chunkerVersion: typeof CHUNKER_VERSION; state: IndexState; active: boolean; chunkCount: number;
  failureCode: string | null; createdAt: string; updatedAt: string;
}>;
export type IndexDetail = IndexSummary & Readonly<{ capabilities: { query: true; rebuild: boolean } }>;
export type BuildResult = IndexDetail & Readonly<{ idempotentReplay: boolean }>;
export type ChunkPosition = Readonly<{
  id: string; ordinal: number; start: number; end: number; pages: readonly PageRange[];
  paragraphs: readonly number[];
}>;
export type ChunkView = ChunkPosition & Readonly<{
  indexId: string; indexVersion: number; source: SourceSelector; title: string; excerpt: string;
}>;
export type SearchHit = ChunkView & Readonly<{ matchingTerms: readonly string[]; evidenceCoverage: number }>;
export type ChunkSource = ChunkView & Readonly<{
  content: string; contentDigest: string; fileId: string | null; fileChecksum: string | null; parserVersion: string | null;
}>;
/** Derived metadata only: chunk text is ALWAYS sliced from the reauthorized original version. */
export type StoredChunk = ChunkPosition & Readonly<{ terms: readonly string[] }>;
export type IndexRecord = IndexSummary & Readonly<{
  projectId: string; enterpriseId: string; workspaceId: string; actorMemberId: string;
  requestKey: string; fingerprint: string; sourceKey: string;
}>;
export type BuildInput = Readonly<{
  enterpriseId: string; source: SourceSelector; requestKey: string; expectedIndexVersion: number | null;
}>;
