import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";

export type SafeCampaignTemplate = Readonly<{ heading: string; body: string; ctaText: string }>;
export type CampaignPublication = Readonly<{
  id: string; enterpriseId: string; campaignId: string; campaignRevision: number; reviewId: string | null; publicationMode: "reviewed" | "direct"; publicSlug: string;
  taskId: string; generationId: string; sourceTaskRevision: number; resultRevision: number;
  template: SafeCampaignTemplate; synthetic: boolean; status: "published" | "withdrawn"; revision: 1 | 2; publishedAt: string; withdrawnAt: string | null;
}>;
export type PublicationPage = Readonly<{ items: readonly CampaignPublication[]; total: number; page: number; pageSize: number }>;
export type ApprovedReviewCandidate = Readonly<{
  id: string; enterpriseId: string; campaignId: string; campaignRevision: number; template: SafeCampaignTemplate;
  synthetic: boolean; current: boolean; status: "pending" | "approved" | "returned";
}>;
export type ReviewCandidatePage = Readonly<{ items: readonly ApprovedReviewCandidate[]; total: number; page: number; pageSize: number }>;
export type PublishCampaignInput = Readonly<{ enterpriseId: string; campaignId: string; reviewId: string; expectedRevision: number; idempotencyKey: string }>;
export type DirectPublishCampaignInput = Omit<PublishCampaignInput,"reviewId">;
export type WithdrawCampaignInput = Readonly<{ enterpriseId: string; campaignId: string; expectedPublicationRevision: number; idempotencyKey: string }>;
export type PublicCampaignData = SafeCampaignTemplate & Readonly<{ publicationId: string; synthetic: boolean; publishedAt: string }>;
export interface CampaignPublicationApi {
  reviews(enterpriseId: string, page: number, signal?: AbortSignal): Promise<ReviewCandidatePage>;
  list(enterpriseId: string, page: number, signal?: AbortSignal): Promise<PublicationPage>;
  detail(enterpriseId: string, campaignId: string, id: string, signal?: AbortSignal): Promise<CampaignPublication>;
  publish(body: PublishCampaignInput, signal?: AbortSignal): Promise<CampaignPublication>;
  publishDirect(body: DirectPublishCampaignInput, signal?: AbortSignal): Promise<CampaignPublication>;
  withdraw(id: string, body: WithdrawCampaignInput, signal?: AbortSignal): Promise<CampaignPublication>;
}
/** Existing CSRF/session SDK + host fence are the only HTTP adapter; no local persistence. */
export function createCampaignPublicationApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): CampaignPublicationApi {
  const base = "/client/plugins/ai-itrade/campaign-publications";
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId }).toString();
  async function guarded<T extends object>(call: () => Promise<T>): Promise<T> {
    const generation = fence.begin();
    try { return fence.issue(await call(), generation); }
    catch (error) {
      fence.issue({}, generation);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) { fence.invalidate(); onDenied?.(); }
      throw error;
    }
  }
  return {
    reviews: (enterpriseId, page, signal) => guarded(() => api(`/client/plugins/ai-itrade/campaign-reviews?${query(enterpriseId)}&page=${page}&pageSize=20`, { signal })),
    list: (enterpriseId, page, signal) => guarded(() => api(`${base}?${query(enterpriseId)}&page=${page}&pageSize=20`, { signal })),
    detail: (enterpriseId, campaignId, id, signal) => guarded(() => api(`${base}/${encodeURIComponent(id)}?${new URLSearchParams({ enterpriseId, campaignId })}`, { signal })),
    publish: (body, signal) => guarded(() => api(base, { method: "POST", body: JSON.stringify(body), signal })),
    publishDirect: (body, signal) => guarded(() => api(`${base}/direct`, { method: "POST", body: JSON.stringify({ enterpriseId: body.enterpriseId,
      campaignId: body.campaignId,expectedRevision: body.expectedRevision,idempotencyKey: body.idempotencyKey }), signal })),
    withdraw: (id, body, signal) => guarded(() => api(`${base}/${encodeURIComponent(id)}/withdraw`, { method: "POST", body: JSON.stringify(body), signal })),
  };
}
