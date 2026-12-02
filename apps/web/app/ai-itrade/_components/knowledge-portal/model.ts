import type { Batch, BatchSummary, Page as CatalogPage, Row } from "../industry-catalog/types";
import type { IndexDetail } from "../knowledge-index/types";

/** A reference is only established by the saved private version AND its digest.
 * Shared publications have a different owner binding and are never inferred from a catalog row. */
export function referencedIndexes(row: Row, indexes: readonly IndexDetail[]): readonly IndexDetail[] {
  if (row.status === "invalid" || !row.documentId || row.revision === null || !row.checksum) return [];
  return indexes.filter(index => index.source.kind === "private" && index.source.publicationId === null
    && index.source.documentId === row.documentId && index.source.sourceRevision === row.revision
    && index.contentDigest === row.checksum);
}

/** These sums describe this loaded page, never all batches or the whole enterprise. */
export function loadedBatchRows(page: CatalogPage<BatchSummary> | null) {
  return (page?.items ?? []).reduce((sum, batch) => ({ total: sum.total + batch.totalRows,
    imported: sum.imported + batch.importedRows, duplicate: sum.duplicate + batch.duplicateRows,
    invalid: sum.invalid + batch.invalidRows }), { total: 0, imported: 0, duplicate: 0, invalid: 0 });
}

export function loadedLineage(batch: Batch, indexes: readonly IndexDetail[]) {
  return batch.rows.map(row => ({ row, indexes: referencedIndexes(row, indexes) }));
}

export function contextKey(sessionKey: string, enterpriseId: string, permissions?: readonly boolean[]) {
  return JSON.stringify([sessionKey, enterpriseId, ...(permissions ?? [])]);
}

export function adjacentTab<T extends string>(tabs: readonly T[], active: T, key: string): T | null {
  const current = tabs.indexOf(active);
  if (key === "Home") return tabs[0] ?? null;
  if (key === "End") return tabs.at(-1) ?? null;
  if (key === "ArrowRight") return tabs[(current + 1) % tabs.length] ?? null;
  if (key === "ArrowLeft") return tabs[(current - 1 + tabs.length) % tabs.length] ?? null;
  return null;
}
