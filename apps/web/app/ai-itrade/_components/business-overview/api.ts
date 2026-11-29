import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { BusinessOverviewApi, OverviewQuery, MetricId, BusinessOverviewSnapshot, OverviewDetails } from "./types";

/** The host supplies its original authenticated SDK and SAME session lifecycle fence. */
export function createBusinessOverviewApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): BusinessOverviewApi {
  return createOverviewReadTransport<MetricId, BusinessOverviewSnapshot, OverviewDetails>(api, fence, onDenied);
}

/** Same authenticated transport and identity fence for both versioned read projections. */
export function createOverviewReadTransport<M extends string, S extends object, D extends object>(
  api: ClientApi, fence: SideEffectFence, onDenied?: () => void, version?: 2,
) {
  const base = "/client/plugins/ai-itrade/business-overview";
  const query = (q: OverviewQuery) => {
    const params = new URLSearchParams({ enterpriseId: q.enterpriseId, days: String(q.days) });
    if (q.asOf !== undefined) params.set("asOf", q.asOf);
    if (version === 2) params.set("v", "2");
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
    overview: (q: OverviewQuery) => guarded<S>(() => api(`${base}?${query(q)}`, { signal: q.signal })),
    details: (q: OverviewQuery & { metricId: M; page: number; pageSize: number }) => {
      const params = query(q); params.set("page", String(q.page)); params.set("pageSize", String(q.pageSize));
      return guarded<D>(() => api(`${base}/${encodeURIComponent(q.metricId)}?${params}`, { signal: q.signal }));
    },
  };
}
