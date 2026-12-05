import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessScope } from "../marketing-tasks/business-access.port";
import type { CampaignTemplate } from "../campaigns/campaigns.dto";

export { ITRADE_BUSINESS_ACCESS } from "../marketing-tasks/business-access.port";
export const ITRADE_CAMPAIGN_PUBLICATION_REVIEW = "ITRADE_CAMPAIGN_PUBLICATION_REVIEW";
export const ITRADE_PUBLIC_CAMPAIGN_ACCESS = "ITRADE_PUBLIC_CAMPAIGN_ACCESS";
export type CampaignPublicationScope = BusinessScope & { recordId?: string };
export type CampaignPublicationEvent = "campaign-publication-publish" | "campaign-publication-direct-publish" | "campaign-publication-list" | "campaign-publication-read" | "campaign-publication-withdraw";
export interface CampaignPublicationBusinessAccess {
  run<T>(request: ClientRequest, action: "view" | "operate", selection: {
    enterpriseId: string; kind: "marketing-task"; event: `marketing-task.${CampaignPublicationEvent}`; campaignId?: string;
  }, operation: (scope: CampaignPublicationScope) => Promise<T>): Promise<T>;
}
/** Exact structural copy of A's approved CampaignReview contract (0268ef71). No runtime import of A. */
export type CampaignReview = {
  id: string; enterpriseId: string; campaignId: string; campaignRevision: number; taskId: string; generationId: string;
  sourceTaskRevision: number; resultRevision: number; templateHash: string; template: CampaignTemplate; synthetic: boolean;
  createdByMemberId: string; submittedByMemberId: string; submittedAt: string; status: "pending" | "approved" | "returned";
  decisionRevision: 0 | 1; decision: null | { decision: "approved" | "returned"; reason: string; reviewerMemberId: string; decidedAt: string };
  current: boolean;
};
export interface CampaignPublicationReview {
  /** Only inside the original gate's campaign/parent-authorized transaction. */
  requireApprovedSnapshot(scope: CampaignPublicationScope, reviewId: string, campaignId: string, expectedRevision: number): Promise<CampaignReview>;
}
export type PublicCampaignRequest = { method?: string; path?: string; correlationId?: string };
export type PublicCampaignAccessScope = { tx: Prisma.TransactionClient; projectId: string };
export interface PublicCampaignAccess {
  /** Root owns real project/plugin lifecycle + AuditLog; audit failure must roll back callback writes. */
  run<T>(request: PublicCampaignRequest, operation: (scope: PublicCampaignAccessScope) => Promise<T>): Promise<T>;
  /** Stored actors only: root checks original current member/RBAC and original parent visibility in this tx. */
  assertActors(scope: PublicCampaignAccessScope, actors: {
    enterpriseId: string; workspaceId: string; publisherMemberId: string; reviewerMemberId: string | null; sourceRecordId: string; publicationMode?: "direct";
  }): Promise<void>;
}
export type PublishedCampaignScope = PublicCampaignAccessScope & {
  enterpriseId: string; workspaceId: string; publicationId: string; campaignId: string; sourceRecordId: string;
  sourceOwnerMemberId: string; synthetic: boolean; template: Readonly<CampaignTemplate>; publishedAt: string;
};
