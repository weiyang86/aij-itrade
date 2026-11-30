import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { BusinessReviewApi } from "./types";

/** Original SDK owns cookie/CSRF/envelope/CID. No token, member or source body is accepted here. */
export function createBusinessReviewApi(request: ClientApi, fence: SideEffectFence, onDenied?: () => void): BusinessReviewApi {
  const campaign = "/client/plugins/ai-itrade/campaign-reviews";
  const knowledge = "/client/plugins/ai-itrade/knowledge-sharing/requests";
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId });
  async function call<T extends object>(path: string, init: Parameters<ClientApi>[1] = {}): Promise<T> {
    const ticket = fence.begin();
    try {
      init.signal?.throwIfAborted();
      const result = await request<T>(path, { ...init, cache: "no-store" });
      init.signal?.throwIfAborted();
      const receipt = fence.issue(result, ticket);
      return new Promise<T>(resolve => fence.deliver(receipt, resolve));
    } catch (error) {
      init.signal?.throwIfAborted();
      // Verify the generation BEFORE processing a late old-identity denial.
      fence.issue({}, ticket);
      const cancelled = error && typeof error === "object" && ("name" in error && error.name === "AbortError" || "code" in error && error.code === "UI_RESPONSE_STALE");
      if (!cancelled && error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate();
        try { onDenied?.(); } catch { /* Preserve the original denial. */ }
      }
      throw error;
    }
  }
  const post = <T extends object>(path: string, body: object, signal?: AbortSignal) => call<T>(path, { method: "POST", body: JSON.stringify(body), signal });
  return {
    marketing: {
      list(enterpriseId, page, signal) {
        const q = query(enterpriseId); q.set("page", String(page)); q.set("pageSize", "20");
        return call(`${campaign}?${q}`, { signal });
      },
      detail(enterpriseId, campaignId, id, signal) {
        const q = query(enterpriseId); q.set("campaignId", campaignId);
        return call(`${campaign}/${encodeURIComponent(id)}?${q}`, { signal });
      },
      decide: (id, b, signal) => post(`${campaign}/${encodeURIComponent(id)}/decision`, {
        enterpriseId: b.enterpriseId, campaignId: b.campaignId, expectedRevision: b.expectedRevision,
        expectedDecisionRevision: b.expectedDecisionRevision, decision: b.decision, reason: b.reason, idempotencyKey: b.idempotencyKey,
      }, signal),
    },
    knowledge: {
      requests(enterpriseId, queue, page, signal) {
        const q = query(enterpriseId); q.set("queue", queue); q.set("page", String(page)); q.set("pageSize", "20");
        return call(`${knowledge}?${q}`, { signal });
      },
      read: (enterpriseId, id, signal) => call(`${knowledge}/${encodeURIComponent(id)}?${query(enterpriseId)}`, { signal }),
      decide: (id, b, signal) => post(`${knowledge}/${encodeURIComponent(id)}/decision`, {
        enterpriseId: b.enterpriseId, expectedRevision: b.expectedRevision, decision: b.decision, reason: b.reason,
      }, signal),
    },
  };
}
