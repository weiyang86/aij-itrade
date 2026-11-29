import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { CampaignDetail, CampaignTemplate } from "../campaign-workbench/campaign-api";

export type CampaignReview = Readonly<{
  id: string; enterpriseId: string; campaignId: string; campaignRevision: number; taskId: string; generationId: string;
  sourceTaskRevision: number; resultRevision: number; templateHash: string; template: CampaignTemplate; synthetic: boolean;
  createdByMemberId: string; submittedByMemberId: string; submittedAt: string; status: "pending" | "approved" | "returned";
  decisionRevision: 0 | 1; decision: null | { decision: "approved" | "returned"; reason: string; reviewerMemberId: string; decidedAt: string }; current: boolean;
}>;
export type ReviewSubmit = Readonly<{ enterpriseId: string; campaignId: string; expectedRevision: number; idempotencyKey: string }>;
export type ReviewDecide = ReviewSubmit & Readonly<{ expectedDecisionRevision: 0 | 1; decision: "approved" | "returned"; reason: string }>;
export type ReviewPage = Readonly<{ items: readonly CampaignReview[]; total: number; page: number; pageSize: number }>;
export interface CampaignReviewApi {
  draft(enterpriseId: string, campaignId: string, signal?: AbortSignal): Promise<CampaignDetail>;
  submit(body: ReviewSubmit, signal?: AbortSignal): Promise<CampaignReview>;
  list(enterpriseId: string, page: number, signal?: AbortSignal): Promise<ReviewPage>;
  detail(enterpriseId: string, campaignId: string, id: string, signal?: AbortSignal): Promise<CampaignReview>;
  decide(id: string, body: ReviewDecide, signal?: AbortSignal): Promise<CampaignReview>;
}

/** Host supplies existing ClientApi (cookie/CSRF/CID), fence and denial revalidation. */
export function createCampaignReviewApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): CampaignReviewApi {
  const base = "/client/plugins/ai-itrade/campaign-reviews";
  const query = (enterpriseId: string, campaignId?: string) => new URLSearchParams({ enterpriseId, ...(campaignId ? { campaignId } : {}) });
  async function guarded<T extends object>(call: () => Promise<T>): Promise<T> {
    const generation = fence.begin();
    try { return fence.issue(await call(), generation); }
    catch (error) {
      // Test generation first: late 401/403 must never revoke a new identity's fence.
      fence.issue({}, generation);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) { fence.invalidate(); onDenied?.(); }
      throw error;
    }
  }
  return {
    draft: (e, c, signal) => guarded(() => api(`/client/plugins/ai-itrade/campaigns/${encodeURIComponent(c)}?${query(e)}`, { cache: "no-store", signal })),
    submit: (body, signal) => guarded(() => api(base, { method: "POST", cache: "no-store", body: JSON.stringify(body), signal })),
    list: (e, page, signal) => guarded(() => api(`${base}?${query(e)}&page=${page}&pageSize=20`, { cache: "no-store", signal })),
    detail: (e, c, id, signal) => guarded(() => api(`${base}/${encodeURIComponent(id)}?${query(e, c)}`, { cache: "no-store", signal })),
    decide: (id, body, signal) => guarded(() => api(`${base}/${encodeURIComponent(id)}/decision`, { method: "POST", cache: "no-store", body: JSON.stringify(body), signal })),
  };
}
