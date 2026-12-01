export type Industry = "sample-industry-1" | "sample-industry-2" | "sample-industry-3";
export type Theme = "compliance" | "overseas-market" | "trade-operations";
export type Directory = { industries: readonly { id: Industry; name: string }[]; themes: readonly { id: Theme; name: string }[]; sampleOnly: true; maxBytes: number; maxRows: 10; pageSize: 20 };
export type Page<T> = { items: readonly T[]; total: number; page: number; pageSize: 20 };
export type Row = { id: string; rowNumber: number; inputDigest: string; status: "imported" | "duplicate" | "invalid";
  documentId: string | null; revision: number | null; checksum: string | null; errorCode: "INVALID_DOCUMENT_FIELDS" | null };
export type BatchSummary = { id: string; industry: Industry; theme: Theme; format: "csv" | "text"; inputDigest: string;
  status: "succeeded" | "partial_failed" | "failed" | "all_duplicate"; totalRows: number; importedRows: number; duplicateRows: number; invalidRows: number; createdAt: string };
export type Batch = BatchSummary & { rows: readonly Row[]; idempotentReplay: boolean };
export type Source = { rowId: string; batchId: string; documentId: string; documentCode: string; revision: number; checksum: string; title: string; content: string; savedAt: string; sourceState: "SAVED_VERSION" };
export type Match = { rowId: string; batchId: string; documentId: string; revision: number; checksum: string; title: string; excerpt: string; locations: readonly { start: number; end: number; text: string }[] };
export type Search = { items: readonly Match[]; result: "EVIDENCE_FOUND" | "REFUSED" };
export type ImportInput = { industry: Industry; theme: Theme } & ({ format: "csv"; csv: string } | { format: "text"; documentCode: string; title: string; content: string });
export interface IndustryCatalogApi {
  directory(enterpriseId: string, signal?: AbortSignal): Promise<Directory>;
  list(enterpriseId: string, page: number, filters?: { industry?: Industry; theme?: Theme }, signal?: AbortSignal): Promise<Page<BatchSummary>>;
  import(enterpriseId: string, input: ImportInput, key: string, signal?: AbortSignal): Promise<Batch>;
  detail(enterpriseId: string, batchId: string, signal?: AbortSignal): Promise<Batch>;
  source(enterpriseId: string, rowId: string, signal?: AbortSignal): Promise<Source>;
  query(enterpriseId: string, query: string, signal?: AbortSignal): Promise<Search>;
}
export type IndustryCatalogProps = {
  api: IndustryCatalogApi; enterprise: { id: string; name: string; synthetic?: boolean } | null;
  sessionKey: string; permissions: { view: boolean; operate: boolean; manage: boolean; query: boolean };
  /** Host opens only after bridge, migration, Gate and HTTP checks. Closed by default. */
  enabled?: boolean;
  /** Root composes the independently authorized correction owner for invalid rows only. */
  onCorrectionRow?: (rowId: string) => void;
};
