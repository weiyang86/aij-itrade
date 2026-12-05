import { ServiceUnavailableException } from "@nestjs/common";
import type { AuditMetadata, CampaignDetail, CampaignSummary, CurrentValidity, LeadSummary, PublicationReference, ReviewReference } from "./contracts";

type Time = Date | string;
export type CampaignRow = Omit<CampaignSummary, "createdAt" | "updatedAt" | "review" | "publication"> & {
  createdAt: Time; updatedAt: Time;
  review: (Omit<ReviewReference, "submittedAt" | "decidedAt"> & { submittedAt: Time; decidedAt: Time | null }) | null;
  publication: (Omit<PublicationReference, "currentValidity" | "reason" | "publishedAt" | "withdrawnAt"> & { publishedAt: Time; withdrawnAt: Time | null }) | null;
};
export type CampaignDetailRow = CampaignRow & { template: CampaignDetail["template"]; sourceResultText: string };
export type LeadRow = Omit<LeadSummary, "createdAt" | "updatedAt" | "maskedName" | "maskedEmail" | "maskedPhone" | "followup"> & {
  createdAt: Time; updatedAt: Time; hasName: boolean; hasEmail: boolean; hasPhone: boolean;
  followupActorMemberId: string | null; followupChangedAt: Time | null;
};
export type AuditRow = Omit<AuditMetadata, "createdAt"> & { createdAt: Time };
export const UNKNOWN_VALIDITY: CurrentValidity = { currentValidity: "unknown", reason: "unavailable" };
export const unavailable = () => new ServiceUnavailableException("Campaign and lead ledger unavailable");
function iso(value: Time): string {
  if (!(value instanceof Date) && typeof value !== "string") throw unavailable();
  const date = new Date(value); if (!Number.isFinite(date.getTime())) throw unavailable(); return date.toISOString();
}
function text(value: string, max: number): string {
  if (typeof value !== "string" || value.length > max) throw unavailable(); return value;
}
function positive(value: number): number { if (!Number.isSafeInteger(value) || value < 1) throw unavailable(); return value; }
function id(value: string) { if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw unavailable(); return value; }
function flag(value: boolean) { if (typeof value !== "boolean") throw unavailable(); return value; }
export function campaignSummary(row: CampaignRow, validity: CurrentValidity = UNKNOWN_VALIDITY): CampaignSummary {
  if (row.status !== "draft") throw unavailable();
  const review = row.review;
  if (review && !["pending", "approved", "returned"].includes(review.decision)) throw unavailable();
  const publication = row.publication;
  if (publication && !["published", "withdrawn"].includes(publication.historicalState)) throw unavailable();
  return {
    id: id(row.id), enterpriseId: id(row.enterpriseId), marketingTaskId: id(row.marketingTaskId),
    taskCurrentRevision: positive(row.taskCurrentRevision), sourceTaskRevision: positive(row.sourceTaskRevision),
    generationId: id(row.generationId), resultRevision: positive(row.resultRevision), revision: positive(row.revision),
    status: row.status, heading: text(row.heading, 160), synthetic: flag(row.synthetic), createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt),
    review: review ? { id: id(review.id), campaignRevision: positive(review.campaignRevision), decision: review.decision,
      submittedAt: iso(review.submittedAt), decidedAt: review.decidedAt === null ? null : iso(review.decidedAt),
      reviewerMemberId: review.reviewerMemberId === null ? null : id(review.reviewerMemberId) } : null,
    publication: publication ? { id: id(publication.id), campaignRevision: positive(publication.campaignRevision), reviewId: publication.reviewId === null ? null : id(publication.reviewId),
      historicalState: publication.historicalState, publishedAt: iso(publication.publishedAt),
      withdrawnAt: publication.withdrawnAt === null ? null : iso(publication.withdrawnAt), currentValidity: validity.currentValidity, reason: validity.reason } : null,
  };
}
export function campaignDetail(row: CampaignDetailRow, validity: CurrentValidity = UNKNOWN_VALIDITY): CampaignDetail {
  if (!row.template || typeof row.template !== "object") throw unavailable();
  return { campaign: campaignSummary(row, validity), template: {
    heading: text(row.template.heading, 160), body: text(row.template.body, 20000), ctaText: text(row.template.ctaText, 80),
  }, sourceResult: { generationId: id(row.generationId), resultRevision: positive(row.resultRevision), text: text(row.sourceResultText, 20000) } };
}
export function leadSummary(row: LeadRow): LeadSummary {
  if (!["new", "contacted", "qualified", "closed"].includes(row.status)) throw unavailable();
  return { id: id(row.id), enterpriseId: id(row.enterpriseId), campaignId: id(row.campaignId), publicationId: row.publicationId === null ? null : id(row.publicationId),
    marketingTaskId: id(row.marketingTaskId), synthetic: flag(row.synthetic), status: row.status, revision: positive(row.revision),
    createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt), maskedName: flag(row.hasName) ? "***" : null,
    maskedEmail: flag(row.hasEmail) ? "***@***" : null, maskedPhone: flag(row.hasPhone) ? "***" : null,
    followup: { state: row.status, actorMemberId: row.followupActorMemberId === null ? null : id(row.followupActorMemberId),
      changedAt: row.followupChangedAt === null ? null : iso(row.followupChangedAt) } };
}
export function auditMetadata(row: AuditRow): AuditMetadata {
  return { id: id(row.id), action: text(row.action, 160), status: text(row.status, 40),
    correlationId: row.correlationId && /^[A-Za-z0-9_-]{1,128}$/.test(row.correlationId) ? row.correlationId : null,
    actorId: row.actorId === null ? null : id(row.actorId), createdAt: iso(row.createdAt) };
}
