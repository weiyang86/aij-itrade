import { campaignDetail, campaignSummary, leadSummary, type CampaignDetailRow, type LeadRow } from "./serializers";

/** Synthetic inputs exercised by the actual serializers; not DB/HTTP evidence. */
export const sampleCampaignRow: CampaignDetailRow = {
  id: "campaign-sample", enterpriseId: "enterprise-sample", marketingTaskId: "task-sample", taskCurrentRevision: 3,
  sourceTaskRevision: 2, generationId: "generation-sample", resultRevision: 2, revision: 1, status: "draft",
  heading: "Sample campaign", synthetic: true, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
  review: { id: "review-sample", campaignRevision: 1, decision: "approved", submittedAt: "2026-12-01T00:00:00.000Z",
    decidedAt: "2026-12-01T00:01:00.000Z", reviewerMemberId: "member-reviewer-sample" },
  publication: { id: "publication-sample", campaignRevision: 1, reviewId: "review-sample", historicalState: "published",
    publishedAt: "2026-12-01T00:02:00.000Z", withdrawnAt: null },
  template: { heading: "Sample campaign", body: "Saved campaign version body", ctaText: "Contact" }, sourceResultText: "Saved selected result version",
};
export const sampleLeadRow: LeadRow = {
  id: "lead-sample", enterpriseId: "enterprise-sample", campaignId: "campaign-sample", publicationId: "publication-sample",
  marketingTaskId: "task-sample", synthetic: true, status: "contacted", revision: 2, createdAt: "2026-12-01T00:03:00.000Z",
  updatedAt: "2026-12-01T00:04:00.000Z", hasName: true, hasEmail: true, hasPhone: false,
  followupActorMemberId: "member-sample", followupChangedAt: "2026-12-01T00:04:00.000Z",
};
export function producerSamples() {
  const campaign = campaignSummary(sampleCampaignRow), lead = leadSummary(sampleLeadRow);
  return {
    directory: { projectId: "project-sample", enterprises: [{ id: "enterprise-sample", name: "Sample enterprise", synthetic: true }] },
    campaigns: { items: [campaign], total: 1, page: 1, pageSize: 20 },
    campaignsEmpty: { items: [], total: 0, page: 1, pageSize: 20 }, campaignDetail: campaignDetail(sampleCampaignRow),
    leads: { items: [lead], total: 1, page: 1, pageSize: 20 }, leadsEmpty: { items: [], total: 0, page: 1, pageSize: 20 },
    leadDetail: { lead }, audit: { items: [], total: 0, page: 1, pageSize: 20 },
    unavailable: { success: false, data: null, message: "HOST_UNAVAILABLE", error: { code: "HOST_UNAVAILABLE", message: "HOST_UNAVAILABLE", correlationId: "cid-sample" } },
  };
}
