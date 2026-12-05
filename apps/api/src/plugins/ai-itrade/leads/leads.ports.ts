import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessScope } from "../marketing-tasks/business-access.port";
export { ITRADE_BUSINESS_ACCESS } from "../marketing-tasks/business-access.port";
export const ITRADE_PUBLISHED_CAMPAIGN = "ITRADE_PUBLISHED_CAMPAIGN";
export const ITRADE_LEAD_RATE_LIMIT = "ITRADE_LEAD_RATE_LIMIT";
export type PublicLeadRequest = { method?: string; path?: string; correlationId?: string };
/** Structural B1 port. Root binds B's service, preserving its locks and transaction. */
export type PublishedCampaignScope = {
  tx: Prisma.TransactionClient; projectId: string; enterpriseId: string; workspaceId: string;
  publicationId: string; campaignId: string; sourceRecordId: string; sourceOwnerMemberId: string;
  synthetic: boolean; template: Readonly<{ heading: string; body: string; ctaText: string }>; publishedAt: string;
};
export interface PublishedCampaignPort {
  withPublished<T>(request: PublicLeadRequest, slug: string, operation: (scope: PublishedCampaignScope) => Promise<T>): Promise<T>;
}
/** Root supplies the existing rate-limit owner. No fallback or local limiter. */
export interface LeadRateLimitPort { assertAllowed(request: PublicLeadRequest): Promise<void> }
export type LeadScope = BusinessScope & { recordId?: string };
export type LeadSelection = { enterpriseId: string; kind: "marketing-task" } & (
  { event: "marketing-task.lead-list" | "marketing-task.lead-export" | "marketing-task.lead-create"; campaignId?: string; leadId?: never } |
  { event: "marketing-task.lead-read" | "marketing-task.lead-update"; leadId: string }
);
/** Root resolves lead -> publication -> source_record_id and ACL in the SAME tx.
 * All events retain original AuditLog; export must AND the existing export grant. */
export interface LeadBusinessAccess {
  run<T>(request: ClientRequest, action: "view" | "operate" | "export", selection: LeadSelection,
    operation: (scope: LeadScope) => Promise<T>): Promise<T>;
}
