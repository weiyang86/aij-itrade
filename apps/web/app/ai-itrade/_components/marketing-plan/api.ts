import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { MarketingPlanApi, PlanExport } from "./types";

/** Original SDK owns cookies, no-store and envelopes; original server owns CSRF; root owns the Blob sink. */
export function createMarketingPlanApi(request: ClientApi, fence: SideEffectFence,
  onExportSink?: (value: PlanExport) => void, onDenied?: () => void): MarketingPlanApi {
  const base = (recordId: string) => `/client/plugins/ai-itrade/marketing-tasks/${encodeURIComponent(recordId)}/plans`;
  const plan = (recordId: string, planId: string) => `${base(recordId)}/${encodeURIComponent(planId)}`;
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId }).toString();
  async function guarded<T extends object>(signal: AbortSignal | undefined, call: () => Promise<T>): Promise<T> {
    const generation = fence.begin();
    const check = () => {
      if (signal?.aborted) throw Object.assign(new Error("Marketing plan operation cancelled"), { name: "AbortError" });
      fence.issue({}, generation);
    };
    try { check(); const value = await call(); check(); return fence.issue(value, generation); }
    catch (error) {
      check(); // Old/aborted 401/403 is cancellation and cannot revoke the next session.
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) { fence.invalidate(); onDenied?.(); }
      throw error;
    }
  }
  return {
    sourceCandidates: (enterpriseId, recordId, page, signal) => guarded(signal, () => request(`${base(recordId)}/sources?${query(enterpriseId)}&page=${page}&pageSize=20`, { signal })),
    list: (enterpriseId, recordId, page, signal) => guarded(signal, () => request(`${base(recordId)}?${query(enterpriseId)}&page=${page}&pageSize=20`, { signal })),
    detail: (enterpriseId, recordId, id, signal) => guarded(signal, () => request(`${plan(recordId, id)}?${query(enterpriseId)}`, { signal })),
    submit: (recordId, body, signal) => guarded(signal, () => request(base(recordId), { method: "POST", body: JSON.stringify(body), signal })),
    refresh: (enterpriseId, recordId, id, signal) => guarded(signal, () => request(`${plan(recordId, id)}/refresh`, { method: "POST", body: JSON.stringify({ enterpriseId }), signal })),
    save: (recordId, id, body, signal) => guarded(signal, () => request(`${plan(recordId, id)}/versions`, { method: "POST", body: JSON.stringify(body), signal })),
    exportVersion: (enterpriseId, recordId, id, revision, signal) => guarded(signal, () => request(`${plan(recordId, id)}/versions/${revision}/export?${query(enterpriseId)}`, { signal })),
    ...(onExportSink ? { deliverExport: (value: PlanExport) => fence.deliver(value, onExportSink) } : {}),
  };
}
