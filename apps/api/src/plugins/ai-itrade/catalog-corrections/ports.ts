import type { KnowledgeOwnerContext } from "../enterprise-knowledge/owner.port";
import type { CorrectionAttempt } from "./types";

export const ITRADE_CATALOG_CORRECTIONS_REPOSITORY = "ITRADE_CATALOG_CORRECTIONS_REPOSITORY";
export type CorrectionRecord = CorrectionAttempt & { idempotencyKey: string };
/** Metadata only; original catalog repository owns row authorization and the import lock. */
export interface CatalogCorrectionsRepository {
  list(context: KnowledgeOwnerContext, rowId: string): Promise<readonly CorrectionRecord[]>;
  save(context: KnowledgeOwnerContext, rowId: string, record: CorrectionRecord): Promise<void>;
}
