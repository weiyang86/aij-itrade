import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../../_host/side-effect-fence";
import type { TradeReportsApi } from "../reports-types";
import type { TradeAnalysisApi } from "./types";

/** Reuses the host's SDK, session boundary and report owner. No token, fetch or persistence owner. */
export function createTradeAnalysisApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void,
  reports?: Pick<TradeReportsApi, "create">): TradeAnalysisApi {
  const base = (recordId: string) => `/client/plugins/ai-itrade/trade-documents/${encodeURIComponent(recordId)}/analyses`;
  const item = (recordId: string, analysisId: string) => `${base(recordId)}/${encodeURIComponent(analysisId)}`;
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId }).toString();
  async function guarded<T extends object>(call: () => Promise<T>): Promise<T> {
    const generation = fence.begin();
    try { return fence.issue(await call(), generation); }
    catch (error) {
      fence.issue({}, generation);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); onDenied?.();
      }
      throw error;
    }
  }
  return {
    submit: (recordId, input, signal) => guarded(() => api(base(recordId), { method: "POST", body: JSON.stringify(input), signal })),
    list: (enterpriseId, recordId, page, pageSize, signal) => guarded(() => api(`${base(recordId)}?${query(enterpriseId)}&page=${page}&pageSize=${pageSize}`, { signal })),
    detail: (enterpriseId, recordId, id, signal) => guarded(() => api(`${item(recordId, id)}?${query(enterpriseId)}`, { signal })),
    refresh: (enterpriseId, recordId, id, signal) => guarded(() => api(`${item(recordId, id)}/refresh`, { method: "POST", body: JSON.stringify({ enterpriseId }), signal })),
    review: (recordId, id, input, signal) => guarded(() => api(`${item(recordId, id)}/review`, { method: "POST", body: JSON.stringify(input), signal })),
    reviews: (enterpriseId, recordId, id, page, pageSize, signal) => guarded(() => api(`${item(recordId, id)}/reviews?${query(enterpriseId)}&page=${page}&pageSize=${pageSize}`, { signal })),
    reviewVersion: (enterpriseId, recordId, id, revision, signal) => guarded(() => api(`${item(recordId, id)}/reviews/${revision}?${query(enterpriseId)}`, { signal })),
    ...(reports ? { createReport: (recordId, input) => guarded(() => reports.create(recordId, input)) } : {}),
  };
}
