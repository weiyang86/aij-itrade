import type { CampaignReview, CampaignReviewApi } from "../campaign-review/campaign-review-api";
import type { KnowledgeSharingApi, SharingRequest, SharingRequestDetail } from "../knowledge-sharing/types";

export type ReviewKind = "marketing" | "knowledge";
/** Explicit, live host grants. These are UI capabilities, never request authority. */
export type ReviewCapability = Readonly<{ read: boolean; operate: boolean; review: boolean }>;
export type ReviewCapabilities = Readonly<Record<ReviewKind, ReviewCapability>>;
export type ReviewIdentity = Readonly<{ projectId: string; memberId: string; sessionKey: string }>;
export type ReviewEnterprise = Readonly<{ id: string; name: string; synthetic?: boolean }>;
export type BusinessReviewApi = Readonly<{
  marketing: Pick<CampaignReviewApi, "list" | "detail" | "decide">;
  knowledge: Pick<KnowledgeSharingApi, "requests" | "read" | "decide">;
}>;
export type ReviewRow = Readonly<{ kind: "marketing"; value: CampaignReview } | { kind: "knowledge"; value: SharingRequest }>;
export type ReviewDetail = Readonly<{ kind: "marketing"; value: CampaignReview } | { kind: "knowledge"; value: SharingRequestDetail }>;
export type ReviewPage = Readonly<{ items: readonly ReviewRow[]; total: number; page: number; pageSize: 20 }>;
export type BusinessReviewCenterProps = Readonly<{
  identity: ReviewIdentity | null;
  enterprise: ReviewEnterprise | null;
  /** knowledge.read means operate+sharing.review+original source query/admission, never knowledge.query alone. */
  capabilities: ReviewCapabilities | null;
  /** Host owns clientApi, SideEffectFence, live revalidation, logout and denial recovery. */
  api: BusinessReviewApi | null;
}>;
