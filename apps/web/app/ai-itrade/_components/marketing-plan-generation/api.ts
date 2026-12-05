import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import { deliverMarketingResultExport } from "../marketing-workbench/marketing-generation-api";
import type { MarketingPlanGenerationApi, PlanGenerationExport } from "./types";

/** Original SDK owns envelopes/session/no-store. Original fence owns late responses and one-use downloads. */
export function createMarketingPlanGenerationApi(request: ClientApi, fence: SideEffectFence,
  onExportSink?: (value: PlanGenerationExport) => void, onDenied?: () => void): MarketingPlanGenerationApi {
  const base = (recordId: string) => `/client/plugins/ai-itrade/marketing-tasks/${encodeURIComponent(recordId)}/plan-generations`;
  const item = (recordId: string, id: string) => `${base(recordId)}/${encodeURIComponent(id)}`;
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId }).toString();
  async function guarded<T extends object>(signal: AbortSignal | undefined, call: () => Promise<T>): Promise<T> {
    const generation = fence.begin();
    const check = () => {
      if (signal?.aborted) throw Object.assign(new Error("Marketing plan generation cancelled"), { name: "AbortError" });
      fence.issue({}, generation);
    };
    try { check(); const value = await call(); check(); return fence.issue(value, generation); }
    catch (error) {
      check();
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) { fence.invalidate(); onDenied?.(); }
      throw error;
    }
  }
  return {
    list: (enterpriseId, recordId, page, signal) => guarded(signal, () => request(`${base(recordId)}?${query(enterpriseId)}&page=${page}&pageSize=20`, { signal })),
    detail: (enterpriseId, recordId, id, signal) => guarded(signal, () => request(`${item(recordId, id)}?${query(enterpriseId)}`, { signal })),
    submitFromPlan: (recordId, body, signal) => guarded(signal, () => request(base(recordId), { method: "POST", body: JSON.stringify(body), signal })),
    refresh: (enterpriseId, recordId, id, signal) => guarded(signal, () => request(`${item(recordId, id)}/refresh`, { method: "POST", body: JSON.stringify({ enterpriseId }), signal })),
    save: (recordId, id, body, signal) => guarded(signal, () => request(`${item(recordId, id)}/result`, { method: "PATCH", body: JSON.stringify(body), signal })),
    exportVersion: (enterpriseId, recordId, id, revision, signal) => guarded(signal, () => request(`${item(recordId, id)}/versions/${revision}/export?${query(enterpriseId)}`, { signal })),
    deliverExport: (value: PlanGenerationExport) => onExportSink ? fence.deliver(value, onExportSink) : deliverMarketingResultExport(fence, value),
    deliverOutputExport: (value, representation) => deliverMarketingResultExport(fence, value, representation),
  };
}
