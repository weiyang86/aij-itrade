export const INDUSTRIES = [
  { id: "sample-industry-1", name: "合成行业样例一" },
  { id: "sample-industry-2", name: "合成行业样例二" },
  { id: "sample-industry-3", name: "合成行业样例三" },
] as const;
export const THEMES = [
  { id: "compliance", name: "贸易合规" }, { id: "overseas-market", name: "海外市场" },
  { id: "trade-operations", name: "贸易经营" },
] as const;
export type Industry = typeof INDUSTRIES[number]["id"];
export type Theme = typeof THEMES[number]["id"];
export type CatalogPage<T> = { items: readonly T[]; total: number; page: number; pageSize: 20 };
export type CatalogRow = Readonly<{
  id: string; rowNumber: number; inputDigest: string; status: "imported" | "duplicate" | "invalid";
  documentId: string | null; revision: number | null; checksum: string | null;
  errorCode: "INVALID_DOCUMENT_FIELDS" | null;
}>;
export type BatchSummary = Readonly<{
  id: string; industry: Industry; theme: Theme; format: "csv" | "text"; inputDigest: string;
  status: "succeeded" | "partial_failed" | "failed" | "all_duplicate";
  totalRows: number; importedRows: number; duplicateRows: number; invalidRows: number; createdAt: string;
}>;
export type CatalogBatch = BatchSummary & { rows: readonly CatalogRow[]; idempotentReplay: boolean };
export type CatalogSource = Readonly<{
  rowId: string; batchId: string; documentId: string; documentCode: string; revision: number;
  checksum: string; title: string; content: string; savedAt: string; sourceState: "SAVED_VERSION";
}>;
export type CatalogMatch = Readonly<{
  rowId: string; batchId: string; documentId: string; revision: number; checksum: string;
  title: string; excerpt: string; locations: readonly { start: number; end: number; text: string }[];
}>;
export type CatalogSearch = { items: readonly CatalogMatch[]; result: "EVIDENCE_FOUND" | "REFUSED" };
export type CatalogDirectory = { industries: typeof INDUSTRIES; themes: typeof THEMES; sampleOnly: true; maxBytes: number; maxRows: 10; pageSize: 20 };
