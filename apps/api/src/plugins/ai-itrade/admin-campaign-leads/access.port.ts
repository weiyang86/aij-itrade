import type { AdminBusinessScope } from "../admin-ledger/access.port";
export { ITRADE_ADMIN_BUSINESS_ACCESS } from "../admin-ledger/access.port";
export type { AdminBusinessAccess, AdminBusinessScope } from "../admin-ledger/access.port";

export const ITRADE_ADMIN_PUBLICATION_VALIDITY = "ITRADE_ADMIN_PUBLICATION_VALIDITY";
export const PUBLICATION_VALIDITY_REASONS = ["current", "withdrawn", "source-unavailable", "source-changed", "review-unavailable", "actor-unavailable", "unavailable"] as const;
export type PublicationValidityReason = typeof PUBLICATION_VALIDITY_REASONS[number];
/** Root binds the original publication owner, on this same tx; C never replicates its rules. */
export interface AdminPublicationValidity {
  current(scope: AdminBusinessScope, selection: { campaignId: string; publicationId: string }): Promise<{
    currentValidity: "valid" | "invalid"; reason: PublicationValidityReason;
  }>;
}
