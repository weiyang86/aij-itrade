import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { BusinessOverviewApi, OverviewQuery } from "./types";

/** The host supplies its original authenticated SDK and SAME session lifecycle fence. */
export function createBusinessOverviewApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): BusinessOverviewApi {
  const base = "/client/plugins/ai-itrade/business-overview";
  const query = (q: OverviewQuery) => {
    const params = new URLSearchParams({ enterpriseId: q.enterpriseId, days: String(q.days) });
    if (q.asOf !== undefined) params.set("asOf", q.asOf);
    return params;
  };
  async function guarded<T extends object>(call: () => Promise<T>): Promise<T> {
    const generation = fence.begin();
    try { return fence.issue(await call(), generation); }
    catch (error) {
      // An old denial must never invalidate a newer identity's fence.
      fence.issue({}, generation);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); onDenied?.();
      }
      throw error;
    }
  }
  return {
    overview: q => guarded(() => api(`${base}?${query(q)}`, { signal: q.signal })),
    details: q => {
      const params = query(q); params.set("page", String(q.page)); params.set("pageSize", String(q.pageSize));
      return guarded(() => api(`${base}/${encodeURIComponent(q.metricId)}?${params}`, { signal: q.signal }));
    },
  };
}
